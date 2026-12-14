"""Publish build artifacts on main and check their promotion to a release PR."""

import argparse
import io
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

from release import APPS, EMPTY, IMAGES, Refused, TAG, migration_schema, run, validate, version

ROOT = Path.cwd()
REPO = os.environ.get("GITHUB_REPOSITORY", "VannQuoc/LTT-CFS")
REGISTRY = f"ghcr.io/{REPO.lower()}"
WORKFLOW = "release-images.yml"


def git(*args):
    return run("git", *args)


def api(path, **fields):
    args = [arg for pair in fields.items() for arg in ("-f", f"{pair[0]}={pair[1]}")]
    return json.loads(run("gh", "api", "--method", "GET", f"repos/{REPO}/{path}", *args))


def artifact(commit=None, required=True):
    query = dict(branch="main", event="push", status="success", per_page=50)
    if commit:
        git("merge-base", "--is-ancestor", commit, "origin/main")
        query["head_sha"] = commit
    builds = api(f"actions/workflows/{WORKFLOW}/runs", **query)["workflow_runs"]
    for build in builds:
        files = api(f"actions/runs/{build['id']}/artifacts", name="release-manifest")["artifacts"]
        for entry in files:
            if entry["expired"] or entry["name"] != "release-manifest":
                continue
            response = subprocess.check_output(["gh", "api",
                f"repos/{REPO}/actions/artifacts/{entry['id']}/zip"], timeout=60)
            with zipfile.ZipFile(io.BytesIO(response)) as archive:
                metadata = json.loads(archive.read("release-manifest.json"))
            if not required and set(metadata["inputs"]) != set(IMAGES):
                # Older artifacts predate one or more images in the current stack.
                continue
            data = validate(metadata["manifest"], REGISTRY)
            if data["source_commit"] != build["head_sha"]:
                raise Refused("Build artifact source does not match the workflow run")
            return metadata
    if required:
        raise Refused(f"No successful main build with a current artifact for {commit or 'main'}")
    return None


def prior_releases(ref):
    paths = git("ls-tree", "-r", "--name-only", ref, "--", "ops/releases").splitlines()
    tags = [Path(path).stem for path in paths if re.fullmatch(rf"ops/releases/{TAG}\.json", path)]
    for tag in sorted(tags, key=version, reverse=True):
        data = validate(json.loads(git("show", f"{ref}:ops/releases/{tag}.json")), REGISTRY)
        yield tag, data


def manifest(commit, images, source):
    target = {app: migration_schema(ROOT / "services" / app / "src/db/migrations") for app in APPS}
    return validate({
        "source_commit": commit, "images": images, "source_schema": source, "target_schema": target,
        "migrations": [app for app in APPS if source[app] != target[app]],
    }, REGISTRY)


def push(tag):
    output = run("docker", "push", tag, timeout=600)
    result = re.findall(r"\bdigest: (sha256:[0-9a-f]{64})\b", output)
    if len(result) != 1:
        raise Refused("Docker push did not report exactly one manifest digest")
    return result[0]


def scan(image):
    subprocess.run(["docker", "run", "--rm", "-v", "/var/run/docker.sock:/var/run/docker.sock",
                    "aquasec/trivy:0.69.3", "image", "--image-src", "docker",
                    "--severity", "HIGH,CRITICAL", "--ignore-unfixed",
                    "--exit-code", "1", image], check=True, timeout=480)


def publish(output):
    commit = git("rev-parse", "HEAD")
    previous = artifact(required=False)
    _, old = next(prior_releases(commit), (None, None))
    fingerprints = {}
    images = {}
    for service in IMAGES:
        is_db = service == "postgres"
        is_backend = service in (*APPS, "gateway", "realtime")
        dockerfile = f"ops/images/{'service' if is_backend else service}.dockerfile"
        paths = [dockerfile, ".dockerignore"]
        if is_db:
            paths += ["ops/images/ltt-pgbackrest", "ops/images/pgbackrest.conf", "ops/images/ltt-restore"]
        elif is_backend:
            paths += ["ops/images/migrate.mjs", "packages", f"services/{service}",
                      "package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", "turbo.json", "tsconfig.base.json"]
        else:
            paths += ["apps/web", "packages", "package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml",
                      "tsconfig.base.json"]
        fingerprint = git("ls-tree", commit, "--", *paths)
        fingerprints[service] = fingerprint
        if previous and previous["inputs"].get(service) == fingerprint:
            images[service] = previous["manifest"]["images"][service]
            continue
        if is_db and old and git("ls-tree", old["source_commit"], "--", *paths) == fingerprint:
            images[service] = old["images"][service]
            continue
        name = f"{REGISTRY}-{service}"
        tag = f"{name}:{commit}"
        args = ["--build-arg", f"SERVICE={service}"] if is_backend else []
        subprocess.run(["docker", "build", "-f", dockerfile, "--build-arg", f"REVISION={commit}",
                        "--label", f"org.opencontainers.image.source=https://github.com/{REPO}",
                        *args, "-t", tag, "."], check=True, timeout=900)
        scan(tag)
        images[service] = f"{name}@{push(tag)}"

    source = dict.fromkeys(APPS, EMPTY)
    if old:
        source.update(old["target_schema"])
    candidate = manifest(commit, images, source)

    # A unique, disposable alias is deliberately overwritten in GHCR. Its two
    # images are both runnable Gateway builds; the second differs only by label.
    name = f"{REGISTRY}-gateway"
    alias = f"{name}:staging-overwrite-{os.environ['GITHUB_RUN_ID']}-{os.environ['GITHUB_RUN_ATTEMPT']}"
    approved = images["gateway"]
    run("docker", "buildx", "imagetools", "create", "--prefer-index=false", "-t", alias, approved)
    summary = run("docker", "buildx", "imagetools", "inspect", alias)
    digests = re.findall(r"^Digest:\s+(sha256:[0-9a-f]{64})$", summary, re.MULTILINE)
    if len(digests) != 1:
        raise Refused("Unable to verify the initial registry alias digest")
    first = digests[0]
    if approved != f"{name}@{first}":
        raise Refused("Registry overwrite probe did not start at the approved digest")
    subprocess.run(["docker", "build", "-t", alias, "-f", "-", "."],
                   input=f"FROM {approved}\nLABEL dev.ltt.staging.overwrite=true\n", text=True, check=True)
    overwritten = push(alias)
    if overwritten == first:
        raise Refused("Registry overwrite probe did not change the digest")
    output.write_text(json.dumps({
        "manifest": candidate, "inputs": fingerprints, "probe_alias": alias,
        "probe_image": f"{name}@{overwritten}",
    }, indent=2) + "\n")


def select(event, output):
    base = "origin/main"
    history = list(prior_releases(base))
    if event == "pull_request":
        changed = git("diff", "--name-status", f"{base}...HEAD", "--", "ops/releases").splitlines()
        additions = [line.split("\t") for line in changed if line.endswith(".json")]
        if len(additions) != 1 or additions[0][0] != "A" or not re.fullmatch(
            rf"ops/releases/{TAG}\.json", additions[0][1]
        ):
            raise Refused("A release PR must add exactly one vX.Y.Z.json manifest")
        candidate = validate(json.loads(Path(additions[0][1]).read_text()), REGISTRY)
        metadata = artifact(candidate["source_commit"])
        fields = ("source_commit", "images", "target_schema")
        if any(candidate[field] != metadata["manifest"][field] for field in fields):
            raise Refused("Release image digests or build schema differ from the main build artifact")
        tag = Path(additions[0][1]).stem
        if any(version(tag) <= version(prior_tag) for prior_tag, _ in history):
            raise Refused("Release version must increase")
    else:
        metadata = artifact(git("rev-parse", "HEAD"))
        candidate = metadata["manifest"]
    previous = next((data for _, data in history
                     if (dict.fromkeys(candidate["source_schema"], EMPTY) | data["target_schema"])
                     == candidate["source_schema"]), None)
    if previous is None and candidate["source_schema"] != dict.fromkeys(candidate["source_schema"], EMPTY):
        raise Refused("No baseline release matches candidate source_schema")
    if previous is None and history and event == "pull_request":
        raise Refused("A later release needs a committed source schema baseline")
    if previous and previous["images"]["postgres"] != candidate["images"]["postgres"]:
        raise Refused("PostgreSQL digest change requires a maintenance-specific staging rehearsal")
    output.write_text(json.dumps({
        "candidate": candidate, "previous": previous, "probe_alias": metadata["probe_alias"],
        "probe_image": metadata["probe_image"],
    }, indent=2) + "\n")


if __name__ == "__main__":
    import sys

    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("publish", "pull_request", "schedule", "workflow_dispatch"))
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    try:
        if args.action == "publish":
            publish(args.output)
        else:
            select(args.action, args.output)
    except (Refused, OSError, subprocess.SubprocessError, ValueError, KeyError) as error:
        print(f"Release check failed: {error}", file=sys.stderr)
        sys.exit(1)
