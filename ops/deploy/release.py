"""Verify signed release manifests and apply them on a single-node Swarm."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import time

LEGACY_APPS = ("sample", "settings", "identity")
PREINSTALLED_APPS = ("community", "moderation", "notification", "media", "campus", "messaging")
OPTIONAL_APPS = ("content", *PREINSTALLED_APPS)
APPS = (*LEGACY_APPS, *OPTIONAL_APPS)
OPTIONAL_STATELESS = ("realtime",)
ROLLOUT_SERVICES = (*APPS, *OPTIONAL_STATELESS, "gateway", "web")
IMAGES = (*ROLLOUT_SERVICES, "postgres")
REQUIRED_IMAGES = set(IMAGES) - set((*OPTIONAL_APPS, *OPTIONAL_STATELESS))
TAG = r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)"
DIGEST = r"[0-9a-f]{64}"
OID = r"[0-9a-f]{40}"
EMPTY = hashlib.sha256(b"").hexdigest()


class Refused(Exception):
    pass


class RolloutFailed(Refused):
    pass


def run(*args, capture=True, input_text=None, timeout=120):
    result = subprocess.run(
        args, stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, input=input_text, text=True, timeout=timeout,
    )
    if result.returncode:
        raise Refused(f"{args[0]} {args[1]} failed (exit {result.returncode})")
    return result.stdout.strip() if capture else None


def version(tag):
    match = re.fullmatch(TAG, tag)
    if not match:
        raise Refused("Expected release tag vX.Y.Z")
    return tuple(map(int, match.groups()))


def schema_hash(rows):
    return hashlib.sha256(rows.encode("ascii")).hexdigest()


def migration_schema(directory):
    rows = []
    for file in sorted(directory.iterdir()):
        if re.fullmatch(r"\d{4}_[a-z_]+\.sql", file.name):
            rows.append(f"{file.name}:{hashlib.sha256(file.read_bytes()).hexdigest()}")
    if not rows:
        raise Refused(f"No migrations in {directory}")
    return schema_hash("\n".join(rows))


def schema_map(data, apps):
    if not isinstance(data, dict) or set(data) != set(apps) or any(
        not isinstance(value, str) or not re.fullmatch(DIGEST, value)
        for value in data.values()
    ):
        raise Refused("Invalid schema fingerprints")


def validate(data, registry):
    if not isinstance(data, dict) or set(data) != {
        "source_commit", "images", "source_schema", "target_schema", "migrations"
    }:
        raise Refused("Invalid release manifest fields")
    if not isinstance(data["source_commit"], str) or not re.fullmatch(OID, data["source_commit"]):
        raise Refused("Invalid source commit")
    images = data["images"]
    if not isinstance(images, dict) or not REQUIRED_IMAGES <= images.keys() <= set(IMAGES):
        raise Refused("Invalid release image inventory")
    apps = [name for name in APPS if name in images]
    for service in images:
        prefix = re.escape(f"{registry}-{service}@sha256:")
        if not isinstance(images[service], str) or not re.fullmatch(prefix + DIGEST, images[service]):
            raise Refused(f"Unapproved image repository or digest for {service}")
    source, target = data["source_schema"], data["target_schema"]
    schema_map(source, apps)
    schema_map(target, apps)
    if data["migrations"] != [name for name in apps if source[name] != target[name]]:
        raise Refused("Migration list must match source and target schemas")
    return data


class Repository:
    def __init__(self, path, signers, registry):
        self.path, self.signers, self.registry = path, signers, registry

    def git(self, *args):
        try:
            return run("git", "-C", str(self.path), *args)
        except Refused as error:
            raise Refused(f"Git {args[0]} failed") from error

    def fetch(self):
        # Mirror only main and version-looking tags. Never check out fetched files.
        self.git("fetch", "--no-tags", "--prune", "origin",
                 "+refs/heads/main:refs/remotes/origin/main",
                 "+refs/tags/v*:refs/ltt/incoming/v*")

    def tags(self):
        refs = self.git("for-each-ref", "--format=%(refname:strip=3) %(objectname)", "refs/ltt/incoming")
        tags = [line.split() for line in refs.splitlines()]
        return sorted((pair for pair in tags if re.fullmatch(TAG, pair[0])),
                      key=lambda pair: version(pair[0]), reverse=True)

    def verified(self, tag, oid):
        version(tag)
        if not re.fullmatch(OID, oid):
            raise Refused("Invalid tag object ID")
        if self.git("cat-file", "-t", oid) != "tag":
            raise Refused(f"{tag}: annotated SSH-signed tag required")
        tag_object = self.git("cat-file", "-p", oid)
        if "\n-----BEGIN SSH SIGNATURE-----\n" not in tag_object:
            raise Refused(f"{tag}: tag signature is missing or untrusted")
        try:
            self.git("-c", "gpg.format=ssh", "-c", "gpg.ssh.program=ssh-keygen",
                     "-c", f"gpg.ssh.allowedSignersFile={self.signers}",
                     "verify-tag", oid)
        except Refused as error:
            raise Refused(f"{tag}: tag signature is missing or untrusted") from error
        headers = tag_object.splitlines()[:3]
        if len(headers) != 3 or headers[1:] != ["type commit", f"tag {tag}"]:
            raise Refused(f"{tag}: signed tag name or target does not match")
        commit = self.git("rev-parse", f"{oid}^{{commit}}")
        self.git("merge-base", "--is-ancestor", commit, "refs/remotes/origin/main")
        data = validate(json.loads(self.git("show", f"{commit}:ops/releases/{tag}.json")),
                        self.registry)
        self.git("merge-base", "--is-ancestor", data["source_commit"], commit)
        return {"tag": tag, "oid": oid, "manifest": data}

    def keep(self, release):
        # Keep verified objects reachable across a fetch/prune or a Git GC.
        self.git("update-ref", f"refs/ltt/approved/{release['oid']}", release["oid"])


class Swarm:
    media_enabled = None
    campus_enabled = None
    messaging_enabled = None

    def __init__(self, reserve_percent, wait_seconds):
        self.reserve_percent = reserve_percent
        self.wait_seconds = wait_seconds

    def inspect(self, service):
        return json.loads(run("docker", "service", "inspect", f"ltt_{service}"))[0]

    def image(self, service):
        return self.inspect(service)["Spec"]["TaskTemplate"]["ContainerSpec"]["Image"]

    def psql(self, database, query):
        containers = self.containers("postgres")
        if len(containers) != 1:
            raise Refused("Expected one healthy PostgreSQL task")
        try:
            return run("docker", "exec", "-u", "postgres", containers[0], "psql",
                       "-XAtqw", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", query, timeout=15)
        except (Refused, subprocess.TimeoutExpired) as error:
            raise Refused(f"PostgreSQL query failed for {database}") from error

    def schema(self, service):
        exists = self.psql(service, "SELECT to_regclass('ltt_migrations.applied') IS NOT NULL")
        if exists == "f":
            return EMPTY
        if exists != "t":
            raise Refused(f"Could not determine schema of {service}")
        return schema_hash(self.psql(service,
            "SELECT name || ':' || checksum FROM ltt_migrations.applied ORDER BY name"))

    def containers(self, service):
        return run("docker", "ps", "--filter", f"label=com.docker.swarm.service.name=ltt_{service}",
                   "--filter", "health=healthy", "--format", "{{.ID}}").splitlines()

    def ready(self, service, image):
        deadline = time.monotonic() + self.wait_seconds
        while time.monotonic() < deadline:
            service_info = self.inspect(service)
            spec = service_info["Spec"]
            update = service_info.get("UpdateStatus", {}).get("State")
            configured = spec["TaskTemplate"]["ContainerSpec"]["Image"]
            if configured != image or update in ("paused", "rollback_started", "rollback_paused"):
                raise Refused(f"{service}: Swarm did not retain the requested digest")
            replicas = spec["Mode"]["Replicated"]["Replicas"]
            containers = self.containers(service)
            if replicas > 0 and len(containers) == replicas and update not in ("updating",):
                actual = run("docker", "inspect", "--format", "{{.Config.Image}}", *containers).splitlines()
                if actual == [image] * replicas:
                    return
            time.sleep(2)
        raise Refused(f"{service}: readiness deadline exceeded")

    def check_capacity(self, service):
        spec = self.inspect(service)["Spec"]
        if spec["UpdateConfig"]["Order"] != "start-first":
            raise Refused(f"{service}: expected a start-first Swarm service")
        task = spec["TaskTemplate"]
        limit = task["Resources"]["Limits"]["MemoryBytes"]
        if limit <= 0:
            raise Refused(f"{service}: missing RAM limit")
        memory = {}
        for line in Path("/proc/meminfo").read_text().splitlines():
            name, value = line.split(":", 1)
            if name in ("MemTotal", "MemAvailable"):
                memory[name] = int(value.split()[0]) * 1024
        available = memory["MemAvailable"]
        required = limit + memory["MemTotal"] * self.reserve_percent // 100
        if available < required:
            raise Refused(f"{service}: insufficient RAM ({available} available, {required} bytes required)")
        if service not in APPS:
            return
        pools = [item.partition("=")[2] for item in task["ContainerSpec"]["Env"]
                 if item.startswith("DB_POOL_MAX=")]
        if len(pools) != 1 or not pools[0].isdigit() or int(pools[0]) < 1:
            raise Refused(f"{service}: missing or invalid DB pool limit")
        pool = int(pools[0])
        # Count all client backends, including this probe. Exclude reserved PostgreSQL slots.
        slots = self.psql(service, """
            SELECT CASE WHEN has_database_privilege(current_database() || '_app', current_database(), 'CONNECT')
                THEN current_setting('max_connections')::int
                 - current_setting('superuser_reserved_connections')::int
                 - current_setting('reserved_connections')::int
                 - count(*) FILTER (WHERE backend_type = 'client backend')
                ELSE 0 END
            FROM pg_stat_activity
        """)
        if int(slots) < pool:
            raise Refused(f"{service}: insufficient PostgreSQL connections ({slots} free, {pool} required)")

    def pull(self, image):
        try:
            run("docker", "pull", image, capture=False, timeout=self.wait_seconds)
        except (Refused, subprocess.TimeoutExpired) as error:
            raise Refused(f"Unable to pull approved digest {image}") from error

    def migrate(self, service, image, source, target, *, resources=None):
        # A local foreground container can attach to ltt_data but cannot consume
        # Swarm secrets. Use a Swarm task and remove it before releasing the host lock.
        job = f"ltt_release_migrate_{service}"
        if resources is None:
            spec = self.inspect(service)["Spec"]["TaskTemplate"]
            limit = spec["Resources"]["Limits"]["MemoryBytes"]
            if limit <= 0:
                raise Refused(f"{service}: missing migration RAM limit")
            node = [value for value in spec["ContainerSpec"]["Env"] if value.startswith("NODE_OPTIONS=")]
            if len(node) != 1:
                raise Refused(f"{service}: missing migration Node heap limit")
            resources = (str(limit), node[0])
        limit, node = resources
        if job in run("docker", "service", "ls", "--format", "{{.Name}}").splitlines():
            self.remove_migration(job)
        try:
            run("docker", "service", "create", "--detach", "--name", job, "--network", "ltt_data",
                "--restart-condition", "none", "--with-registry-auth", "--no-resolve-image",
                "--limit-memory", limit, "--env", node,
                "--secret", f"source={service}_migrate_url,target=database_url",
                "--env", f"LTT_MIGRATION_SOURCE={source}", "--env", f"LTT_MIGRATION_TARGET={target}",
                image, "node", "migrate.mjs")
            deadline = time.monotonic() + self.wait_seconds
            while time.monotonic() < deadline:
                tasks = run("docker", "service", "ps", "-q", "--no-trunc", job).splitlines()
                if tasks:
                    status = run("docker", "inspect", "--type", "task", tasks[0], "--format", "{{.Status.State}}")
                    if status == "complete":
                        return
                    if status in ("failed", "rejected", "orphaned", "shutdown"):
                        raise Refused(f"{service}: migration task {status}")
                time.sleep(2)
            raise Refused(f"{service}: migration deadline exceeded")
        finally:
            if job in run("docker", "service", "ls", "--format", "{{.Name}}").splitlines():
                self.remove_migration(job)

    def remove_migration(self, job):
        run("docker", "service", "rm", job)
        deadline = time.monotonic() + self.wait_seconds
        while time.monotonic() < deadline:
            if not run("docker", "ps", "-q", "--filter", f"label=com.docker.swarm.service.name={job}"):
                return
            time.sleep(2)
        raise Refused(f"{job}: the migration container did not stop")

    def update(self, service, image):
        if service == "media":
            self.update("media-worker", image)
        participant_flags = []
        if service == "identity" and any(flag is not None for flag in (
            self.media_enabled, self.campus_enabled, self.messaging_enabled,
        )):
            env = self.inspect(service)["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"]
            for key, enabled in (("MEDIA_ERASURE_ENABLED", self.media_enabled),
                                 ("CAMPUS_ENABLED", self.campus_enabled),
                                 ("MESSAGING_ENABLED", self.messaging_enabled)):
                desired = key + ("=1" if enabled else "=0")
                if enabled is not None and desired not in env and (enabled or key + "=1" in env):
                    participant_flags.extend(["--env-add", desired])
        changed = self.image(service) != image or bool(participant_flags)
        activate = service in (*OPTIONAL_APPS, *OPTIONAL_STATELESS, "media-worker") and self.replicas(service) == 0
        if changed or activate:
            if service != "media-worker":
                self.check_capacity(service)
            print(f"Updating {service} to {image}", flush=True)
        try:
            if changed or activate:
                extra = ["--replicas", "1"] if activate else []
                extra.extend(participant_flags)
                if service == "gateway":
                    env = self.inspect(service)["Spec"]["TaskTemplate"]["ContainerSpec"]["Env"]
                    prefix = "REVOCATION_DURABLE=gateway-revocations-"
                    slots = [value.removeprefix(prefix) for value in env if value.startswith(prefix)]
                    if slots not in (["a"], ["b"]):
                        raise Refused("gateway: missing or invalid revocation consumer slot")
                    next_slot = "b" if slots == ["a"] else "a"
                    extra = ["--env-add", prefix + next_slot]
                order = "stop-first" if service == "media-worker" else "start-first"
                run("docker", "service", "update", "--detach=false", "--update-order", order,
                    "--no-resolve-image", "--with-registry-auth", "--image", image, *extra,
                    f"ltt_{service}", capture=False, timeout=self.wait_seconds)
            self.ready(service, image)
        except (Refused, subprocess.TimeoutExpired) as error:
            raise RolloutFailed(f"{service}: update or readiness check failed") from error

    def replicas(self, service):
        return self.inspect(service)["Spec"]["Mode"]["Replicated"]["Replicas"]

    def stop_content(self):
        if self.replicas("content"):
            run("docker", "service", "scale", "--detach=false", "ltt_content=0",
                capture=False, timeout=self.wait_seconds)

    def stop_community(self):
        if self.replicas("community"):
            run("docker", "service", "scale", "--detach=false", "ltt_community=0",
                capture=False, timeout=self.wait_seconds)

    def stop_campus(self):
        if self.replicas("campus"):
            run("docker", "service", "scale", "--detach=false", "ltt_campus=0",
                capture=False, timeout=self.wait_seconds)

    def stop_realtime(self):
        if self.replicas("realtime"):
            run("docker", "service", "scale", "--detach=false", "ltt_realtime=0",
                capture=False, timeout=self.wait_seconds)

    def stop_messaging(self):
        if self.replicas("messaging"):
            run("docker", "service", "scale", "--detach=false", "ltt_messaging=0",
                capture=False, timeout=self.wait_seconds)

    def stop_moderation(self):
        if self.replicas("moderation"):
            run("docker", "service", "scale", "--detach=false", "ltt_moderation=0",
                capture=False, timeout=self.wait_seconds)

    def stop_notification(self):
        if self.replicas("notification"):
            run("docker", "service", "scale", "--detach=false", "ltt_notification=0",
                capture=False, timeout=self.wait_seconds)

    def stop_media(self):
        for service in ("media", "media-worker"):
            if self.replicas(service):
                run("docker", "service", "scale", "--detach=false", f"ltt_{service}=0",
                    capture=False, timeout=self.wait_seconds)

    def smoke(self, images):
        for service in images:
            self.ready(service, images[service])
        if "media" in images:
            self.ready("media-worker", images["media"])
        self.ready("nats", self.image("nats"))
        self.ready("valkey", self.image("valkey"))
        caddy = self.containers("caddy")
        settings = self.containers("settings")
        if not caddy or not settings:
            raise Refused("Smoke: Caddy or settings has no healthy task")
        run("docker", "exec", caddy[0], "wget", "-qO", "/dev/null", "http://127.0.0.1:8080/healthz")
        run("docker", "exec", caddy[0], "wget", "-qO", "/dev/null", "http://127.0.0.1:8080/")
        run("docker", "exec", settings[0], "node", "--input-type=module", "-e", """
            import { readFileSync } from 'node:fs';
            const token = readFileSync('/run/secrets/operator_token', 'utf8').trim();
            const res = await fetch(
              'http://127.0.0.1:3000/internal/v1/settings/platform/auth.passwordPolicy.minLength/history',
              {headers: {Authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(10000)}
            );
            if (!res.ok || !Array.isArray(await res.json())) process.exitCode = 1;
        """, capture=False, timeout=15)


class Deployment:
    def __init__(self, path, swarm):
        self.path, self.swarm = path, swarm
        self.state = json.loads(path.read_text()) if path.exists() else {}

    def save(self):
        temp = self.path.with_suffix(".tmp")
        with temp.open("w") as out:
            json.dump(self.state, out, indent=2)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
        temp.replace(self.path)
        if os.name == "posix":
            directory = os.open(self.path.parent, os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)

    def bootstrap_schema(self, release):
        if self.state:
            raise Refused("Bootstrap migration requires an uninitialized release agent")
        data = release["manifest"]
        if any(value != EMPTY for value in data["source_schema"].values()):
            raise Refused("Bootstrap migration requires empty source schemas")
        actual = {service: self.swarm.schema(service) for service in data["target_schema"]}
        for service in actual:
            if actual[service] not in (EMPTY, data["target_schema"][service]):
                raise Refused(f"{service}: schema mismatch during initial bootstrap")
        for service in data["migrations"]:
            if actual[service] == EMPTY:
                image = data["images"][service]
                self.swarm.pull(image)
                self.swarm.migrate(service, image, EMPTY, data["target_schema"][service])
        self.require_schema(data["target_schema"])

    def provision_community_schema(self, release, profile):
        self.provision_optional_schema("community", release, profile)

    def provision_optional_schema(self, service, release, profile):
        if service not in PREINSTALLED_APPS:
            raise Refused(f"{service}: unsupported preinstallation")
        if self.state.get("pending"):
            raise Refused(f"Finish the pending signed release before provisioning {service.title()}")
        data = release["manifest"]
        if service not in data["images"]:
            raise Refused(f"Signed release has no {service.title()} image")
        source = data["source_schema"][service]
        target = data["target_schema"][service]
        actual = self.swarm.schema(service)
        if actual == target:
            return
        if source != EMPTY or actual != source:
            raise Refused(f"First {service.title()} installation requires an empty source schema")
        profile_file = Path(__file__).resolve().parents[1] / "env" / f"profile-{profile}.env"
        settings = dict(line.split("=", 1) for line in profile_file.read_text().splitlines() if line)
        resources = (
            settings[f"{service.upper()}_MEMORY"],
            f"NODE_OPTIONS=--max-old-space-size={settings['APP_NODE_HEAP']}",
        )
        image = data["images"][service]
        self.swarm.pull(image)
        self.swarm.migrate(service, image, source, target, resources=resources)
        self.require_schema({service: target})

    def seed(self, release):
        if self.state:
            if self.state.get("active") == release and "pending" not in self.state:
                return
            raise Refused("Release state already exists")
        data = release["manifest"]
        self.require_schema(data["target_schema"])
        self.swarm.smoke(data["images"])
        self.state = {"active": release, "highest": release["tag"]}
        self.save()

    def require_schema(self, expected, in_flight=None, target=None):
        for service in expected:
            actual = self.swarm.schema(service)
            if actual != expected[service] and not (service == in_flight and actual == target[service]):
                raise Refused(f"{service}: schema mismatch ({actual}, expected {expected[service]})")

    def apply(self, release):
        if "active" not in self.state:
            raise Refused("First install requires a verified bootstrap and seed")
        data = release["manifest"]
        active_images = self.state["active"]["manifest"]["images"]
        postgres = active_images["postgres"]
        images = data["images"]
        for service in (*OPTIONAL_APPS, *OPTIONAL_STATELESS):
            if service in active_images and service not in images:
                raise Refused(f"A forward release cannot remove {service.title()}")
        rollout = [service for service in ROLLOUT_SERVICES if service in images]
        if data["images"]["postgres"] != postgres or self.swarm.image("postgres") != postgres:
            raise Refused("PostgreSQL digest change requires a maintenance window")
        if self.state.get("pending"):
            pending = self.state["pending"]
            if pending["release"] != release:
                raise Refused("Finish the pending signed release before starting another")
            if pending["phase"] == "rollback":
                self.rollback()
                raise Refused(f"{release['tag']}: rolled back")
        else:
            if version(release["tag"]) <= version(self.state["highest"]):
                raise Refused("Release version already consumed; use a new signed version")
            expected = dict(data["source_schema"])
            preinstalled = {
                service for service in PREINSTALLED_APPS
                if service in images and service not in active_images and self.swarm.replicas(service) == 1
            }
            for service in PREINSTALLED_APPS:
                if service not in preinstalled:
                    continue
                if self.swarm.image(service) != images[service]:
                    raise Refused(f"{service}: provisioned digest differs from the signed release")
                expected[service] = data["target_schema"][service]
            self.require_schema(expected)
            for service in rollout:
                if service in preinstalled:
                    continue
                if service not in active_images:
                    if self.swarm.replicas(service) != 0:
                        raise Refused(f"{service}: new topology must be provisioned with zero replicas")
                    continue
                if self.swarm.image(service) != active_images[service]:
                    raise Refused(f"{service}: running digest differs from the active signed release")
            for service in rollout:
                self.swarm.pull(data["images"][service])
            pending = {"release": release, "phase": "deploy",
                       "migrated": [service for service in data["migrations"] if service in preinstalled],
                       "in_flight": None}
            self.state["pending"] = pending
            self.save()

        expected = dict(data["source_schema"])
        for service in pending["migrated"]:
            expected[service] = data["target_schema"][service]
        self.require_schema(expected, pending["in_flight"], data["target_schema"])
        for service in data["migrations"]:
            if service not in pending["migrated"]:
                pending["in_flight"] = service
                self.save()
                if self.swarm.schema(service) != data["target_schema"][service]:
                    self.swarm.migrate(service, data["images"][service],
                                       data["source_schema"][service], data["target_schema"][service])
                if self.swarm.schema(service) != data["target_schema"][service]:
                    raise Refused(f"{service}: migration did not reach target schema")
                pending["migrated"].append(service)
                pending["in_flight"] = None
                self.save()
        self.require_schema(data["target_schema"])
        self.swarm.media_enabled = "media" in images
        self.swarm.campus_enabled = "campus" in images
        self.swarm.messaging_enabled = "messaging" in images
        try:
            for service in rollout:
                self.swarm.update(service, data["images"][service])
        except RolloutFailed as error:
            self.restore_after_failure(release, pending, "rollout failed", error)
        try:
            self.swarm.smoke(data["images"])
        except (Refused, subprocess.TimeoutExpired) as error:
            self.restore_after_failure(release, pending, "smoke failed", error)
        self.state.update(previous=self.state["active"], active=release, highest=release["tag"])
        del self.state["pending"]
        self.save()
        notice(f"{release['tag']}: deployed", error=False)

    def restore_after_failure(self, release, pending, reason, error):
        pending["phase"] = "rollback"
        self.save()
        print(f"{release['tag']}: {reason}; restoring previous release", file=sys.stderr, flush=True)
        self.rollback()
        raise Refused(f"{release['tag']}: {reason} and previous release was restored") from error

    def rollback(self, manual=False):
        pending = self.state.get("pending")
        if manual:
            if pending is None:
                if "previous" not in self.state:
                    raise Refused("No previous successful release")
                pending = {"release": self.state["active"], "phase": "rollback", "manual": True}
                self.state["pending"] = pending
                self.save()
            elif pending["phase"] != "rollback":
                # Operator may abandon a partially updated release; expansion stays.
                pending["phase"] = "rollback"
                self.save()
        if pending is None or pending["phase"] != "rollback":
            raise Refused("No pending rollback")
        target = self.state["previous" if pending.get("manual") else "active"]
        images = target["manifest"]["images"]
        if self.swarm.image("postgres") != images["postgres"]:
            raise Refused("PostgreSQL digest differs from the rollback manifest")
        self.swarm.media_enabled = "media" in images
        self.swarm.campus_enabled = "campus" in images
        self.swarm.messaging_enabled = "messaging" in images
        for service in reversed(ROLLOUT_SERVICES):
            if service not in images:
                if service in pending["release"]["manifest"]["images"]:
                    if service == "media":
                        self.swarm.stop_media()
                    elif service == "campus":
                        self.swarm.stop_campus()
                    elif service == "realtime":
                        self.swarm.stop_realtime()
                    elif service == "messaging":
                        self.swarm.stop_messaging()
                    elif service == "notification":
                        self.swarm.stop_notification()
                    elif service == "moderation":
                        self.swarm.stop_moderation()
                    elif service == "community":
                        self.swarm.stop_community()
                    else:
                        self.swarm.stop_content()
                continue
            if self.swarm.image(service) != images[service]:
                self.swarm.pull(images[service])
            self.swarm.update(service, images[service])
        self.swarm.smoke(images)
        if pending.get("manual"):
            self.state["active"] = target
            del self.state["previous"]
        self.state["highest"] = max(self.state["highest"], pending["release"]["tag"], key=version)
        del self.state["pending"]
        self.save()
        notice(f"Restored {target['tag']}", error=False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("poll", "verify", "verify-schema", "bootstrap-schema", "provision-community-schema", "provision-moderation-schema", "provision-notification-schema", "provision-media-schema", "provision-campus-schema", "provision-messaging-schema", "seed", "deploy", "rollback", "status"))
    parser.add_argument("tag", nargs="?")
    parser.add_argument("--print-oid", action="store_true")
    parser.add_argument("--repo", type=Path, default=Path("/var/lib/ltt/release/repo.git"))
    parser.add_argument("--signers", type=Path, default=Path("/etc/ltt/allowed_signers"))
    parser.add_argument("--state", type=Path, default=Path("/var/lib/ltt/release/state.json"))
    parser.add_argument("--registry", default="ghcr.io/vannquoc/ltt-cfs")
    parser.add_argument("--reserve-percent", type=int, default=os.environ.get("LTT_DEPLOY_RESERVE_PERCENT", "15"))
    parser.add_argument("--wait-seconds", type=int, default=os.environ.get("LTT_DEPLOY_WAIT_SECONDS", "180"))
    parser.add_argument("--community-profile", choices=("m", "l"))
    parser.add_argument("--moderation-profile", choices=("m", "l"))
    parser.add_argument("--notification-profile", choices=("m", "l"))
    parser.add_argument("--media-profile", choices=("m", "l"))
    parser.add_argument("--campus-profile", choices=("m", "l"))
    parser.add_argument("--messaging-profile", choices=("m", "l"))
    args = parser.parse_args()
    if (args.action in ("verify", "verify-schema", "bootstrap-schema", "provision-community-schema", "provision-moderation-schema", "provision-notification-schema", "provision-media-schema", "provision-campus-schema",
                        "provision-messaging-schema", "seed", "deploy")) != bool(args.tag):
        parser.error(f"Unexpected number of release tags for {args.action}")
    if args.print_oid and args.action != "verify":
        parser.error("--print-oid requires verify")
    if (args.action == "provision-community-schema") != bool(args.community_profile):
        parser.error("provision-community-schema requires --community-profile m|l")
    if (args.action == "provision-moderation-schema") != bool(args.moderation_profile):
        parser.error("provision-moderation-schema requires --moderation-profile m|l")
    if (args.action == "provision-campus-schema") != bool(args.campus_profile):
        parser.error("provision-campus-schema requires --campus-profile m|l")
    if (args.action == "provision-messaging-schema") != bool(args.messaging_profile):
        parser.error("provision-messaging-schema requires --messaging-profile m|l")
    if (args.action == "provision-media-schema") != bool(args.media_profile):
        parser.error("provision-media-schema requires --media-profile m|l")
    if (args.action == "provision-notification-schema") != bool(args.notification_profile):
        parser.error("provision-notification-schema requires --notification-profile m|l")
    if not (0 <= args.reserve_percent < 100 and args.wait_seconds > 0):
        parser.error("Invalid RAM reserve or wait timeout")

    if args.action not in ("rollback", "status"):
        signers = args.signers.lstat()
        if not stat.S_ISREG(signers.st_mode) or signers.st_uid != 0 or signers.st_mode & 0o022:
            raise Refused("Expected a root-owned allowed_signers file writable only by root")
    repo = Repository(args.repo, args.signers.absolute(), args.registry)
    deployment = Deployment(args.state, Swarm(args.reserve_percent, args.wait_seconds))
    if args.action == "status":
        apps = list(LEGACY_APPS)
        services = run("docker", "service", "ls", "--format", "{{.Name}}").splitlines()
        apps.extend(service for service in OPTIONAL_APPS if f"ltt_{service}" in services)
        print(json.dumps({
            "active": deployment.state.get("active", {}).get("tag"),
            "pending": deployment.state.get("pending"),
            "source_schema": {name: deployment.swarm.schema(name) for name in apps},
        }, indent=2))
        return
    if args.action == "rollback":
        deployment.rollback(manual=True)
        return
    pending = deployment.state.get("pending")
    if args.action == "poll" and pending:
        if pending["phase"] == "rollback":
            deployment.rollback()
        else:
            deployment.apply(repo.verified(pending["release"]["tag"], pending["release"]["oid"]))
        return
    repo.fetch()
    tags = repo.tags()
    if args.tag:
        version(args.tag)
        for tag, oid in tags:
            if tag == args.tag:
                release = repo.verified(tag, oid)
                break
        else:
            raise Refused(f"Tag {args.tag} was not found on origin")
        if args.action == "verify":
            print(release["oid"] if args.print_oid else json.dumps(release["manifest"]))
            return
        if args.action == "verify-schema":
            deployment.require_schema(release["manifest"]["target_schema"])
            return
        if args.action == "provision-community-schema":
            deployment.provision_community_schema(release, args.community_profile)
            return
        if args.action == "provision-moderation-schema":
            deployment.provision_optional_schema("moderation", release, args.moderation_profile)
            return
        if args.action == "provision-campus-schema":
            deployment.provision_optional_schema("campus", release, args.campus_profile)
            return
        if args.action == "provision-messaging-schema":
            deployment.provision_optional_schema("messaging", release, args.messaging_profile)
            return
        if args.action == "provision-media-schema":
            deployment.provision_optional_schema("media", release, args.media_profile)
            return 0
        if args.action == "provision-notification-schema":
            deployment.provision_optional_schema("notification", release, args.notification_profile)
            return
        repo.keep(release)
        if args.action == "seed":
            deployment.seed(release)
        elif args.action == "bootstrap-schema":
            deployment.bootstrap_schema(release)
        else:
            deployment.apply(release)
        return
    if "highest" not in deployment.state:
        raise Refused("Release agent is waiting for verified bootstrap")
    for tag, oid in tags:
        if version(tag) <= version(deployment.state["highest"]):
            break
        try:
            release = repo.verified(tag, oid)
        except (Refused, ValueError, KeyError) as error:
            notice(f"Rejected {tag}: {error}")
            continue
        repo.keep(release)
        deployment.apply(release)
        return


def notice(message, error=True):
    print(message, file=sys.stderr if error else sys.stdout, flush=True)
    handler = Path("/etc/ltt/deploy-notify")
    try:
        info = handler.lstat()
    except OSError:
        return
    if stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022:
        try:
            run(str(handler), "error" if error else "ok", input_text=message + "\n",
                capture=False, timeout=15)
        except (Refused, OSError, subprocess.TimeoutExpired):
            print("Release notification hook failed", file=sys.stderr)


def stop(_signum, _frame):
    raise InterruptedError("Deployment was interrupted")


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, stop)
    try:
        main()
    except (Refused, OSError, subprocess.TimeoutExpired, ValueError, KeyError) as error:
        notice(f"Release stopped: {error}")
        sys.exit(1)
