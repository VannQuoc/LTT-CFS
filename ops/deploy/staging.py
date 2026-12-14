"""Create isolated SSH-signed fixtures and check applied Swarm resources."""

import copy
import json
from decimal import Decimal
from pathlib import Path
import sys

from release import APPS, EMPTY, IMAGES, ROLLOUT_SERVICES, Refused, Swarm, run


def fixtures(selection, work):
    candidate = selection["candidate"]
    baseline = copy.deepcopy(selection["previous"] or candidate)
    baseline["source_schema"] = dict.fromkeys(baseline["target_schema"], EMPTY)
    baseline["migrations"] = list(baseline["target_schema"])
    if not selection["previous"] or baseline["images"]["gateway"] == candidate["images"]["gateway"]:
        # If the real baseline and candidate are identical, rehearse a real
        # start-first/update/rollback using the runnable variant from GHCR.
        baseline["images"]["gateway"] = selection["probe_image"]
    wrong_schema = copy.deepcopy(candidate)
    wrong_schema["source_schema"]["sample"] = "0" * 64
    wrong_schema["migrations"] = [name for name in APPS
                                 if name in wrong_schema["source_schema"]
                                 and wrong_schema["source_schema"][name] != wrong_schema["target_schema"][name]]
    wrong_digest = copy.deepcopy(candidate)
    wrong_digest["images"]["gateway"] = selection["probe_alias"]
    rolling = copy.deepcopy(candidate)
    if not selection["previous"]:
        # Rehearse initial migration against the exact first release. Once
        # initialized, the roll-forward probe starts at that same schema.
        rolling["source_schema"] = candidate["target_schema"]
        rolling["migrations"] = []

    repo = work / "origin"
    repo.mkdir()
    git = lambda *args: run("git", "-C", str(repo), *args)
    git("init", "-b", "main")
    git("config", "user.name", "LTT staging")
    git("config", "user.email", "staging@example.invalid")
    key = work / "signing"
    run("ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key))
    (work / "allowed_signers").write_text("staging@example.invalid " + key.with_suffix(".pub").read_text())
    git("config", "gpg.format", "ssh")
    git("config", "user.signingkey", str(key))
    git("commit", "--allow-empty", "-m", "Staging fixture source")
    source = git("rev-parse", "HEAD")
    manifests = repo / "ops/releases"
    manifests.mkdir(parents=True)
    for n, data, signed in [(1, baseline, True), (2, wrong_schema, True),
                            (3, candidate, False), (4, wrong_digest, True),
                            (5, rolling, True), (6, candidate, True)]:
        tag = f"v0.0.{n}"
        item = dict(data, source_commit=source)
        (manifests / f"{tag}.json").write_text(json.dumps(item))
        git("add", "ops/releases")
        git("commit", "-m", f"Staging fixture {tag}")
        git("tag", "-s" if signed else "-a", "-m", tag, tag)
    run("git", "clone", "--bare", str(repo), str(work / "repo.git"))


def check(manifest, profile):
    swarm = Swarm(15, 180)
    settings = dict(line.split("=", 1) for line in profile.read_text().splitlines() if line)
    services = {"postgres": "PG", "nats": "NATS", "valkey": "VALKEY", "caddy": "CADDY",
                "cloudflared": "TUNNEL", "alloy": "ALLOY", "sample": "SAMPLE",
                "settings": "SETTINGS", "identity": "IDENTITY", "gateway": "GATEWAY", "web": "WEB"}
    if "content" in manifest["images"]:
        services["content"] = "CONTENT"
    if "community" in manifest["images"]:
        services["community"] = "COMMUNITY"
    if "moderation" in manifest["images"]:
        services["moderation"] = "MODERATION"
    if "notification" in manifest["images"]:
        services["notification"] = "NOTIFICATION"
    if "campus" in manifest["images"]:
        services["campus"] = "CAMPUS"
    if "messaging" in manifest["images"]:
        services["messaging"] = "MESSAGING"
    if "media" in manifest["images"]:
        services.update({"media": "MEDIA", "media-worker": "MEDIA_WORKER"})
    edge_networks = {"caddy": {"ltt_edge", "ltt_tunnel", "ltt_api-proxy"},
                     "gateway": {"ltt_api-proxy", "ltt_app", "ltt_data"},
                     "identity": {"ltt_app", "ltt_data"}, "content": {"ltt_app", "ltt_data"},
                     "community": {"ltt_app", "ltt_data"}, "moderation": {"ltt_app", "ltt_data"},
                     "notification": {"ltt_app", "ltt_data"}, "media": {"ltt_app", "ltt_data"},
                     "media-worker": {"ltt_app", "ltt_data"}, "campus": {"ltt_app", "ltt_data"},
                     "messaging": {"ltt_app", "ltt_data"}, "web": {"ltt_edge"}}
    for service, prefix in services.items():
        info = swarm.inspect(service)
        spec = info["Spec"]
        task = spec["TaskTemplate"]
        resources = task["Resources"]["Limits"]
        memory = settings[f"{prefix}_MEMORY"]
        assert memory.endswith("M")
        assert resources["MemoryBytes"] == int(memory[:-1]) * 1024 * 1024, service
        assert resources["NanoCPUs"] == int(Decimal(settings[f"{prefix}_CPU"]) * 10**9), service
        # Alloy giữ WAL trong volume riêng nên cũng dừng bản cũ trước (khối stateful của stack).
        order = "stop-first" if service in ("postgres", "nats", "valkey", "alloy", "media-worker") else "start-first"
        assert spec["UpdateConfig"]["Order"] == order and spec["UpdateConfig"]["Parallelism"] == 1, service
        assert task["ContainerSpec"]["Healthcheck"]["Test"], service
        assert not info.get("Endpoint", {}).get("Ports"), service
        assert spec["Mode"]["Replicated"]["Replicas"] == (0 if service == "cloudflared" else 1), service
        if service == "media-worker":
            swarm.ready(service, manifest["images"]["media"])
        if service in IMAGES:
            swarm.ready(service, manifest["images"][service])
        if service in ROLLOUT_SERVICES:
            assert "APP_ENV=staging" in task["ContainerSpec"]["Env"], service
        if service == "identity":
            container = task["ContainerSpec"]
            for env_name, secret_name in (("KEY_ID", "erasure_ledger_key_id"),
                                          ("APP_KEY", "erasure_ledger_app_key")):
                assert f"ERASURE_LEDGER_{env_name}_FILE=/run/secrets/{secret_name}" in container["Env"]
                assert any(secret["SecretName"] == secret_name and secret["File"]["Name"] == secret_name
                           for secret in container["Secrets"])
            for env_name in ("ENDPOINT", "REGION", "BUCKET"):
                assert not any(entry.startswith(f"ERASURE_LEDGER_{env_name}=")
                               and not entry.endswith("=") for entry in container["Env"])
        if service == "content":
            container = task["ContainerSpec"]
            assert "CONTENT_CURSOR_KEY_FILE=/run/secrets/content_cursor_key" in container["Env"]
            assert "SERVICE_SIGNING_KEY_FILE=/run/secrets/content_signing_key" in container["Env"]
            assert any(secret["SecretName"] == "content_signing_key"
                       and secret["File"]["Name"] == "content_signing_key"
                       for secret in container["Secrets"])
            assert any(secret["SecretName"] == "content_cursor_key"
                       and secret["File"]["Name"] == "content_cursor_key"
                       for secret in container["Secrets"])
        if service == "community":
            container = task["ContainerSpec"]
            assert "DATABASE_URL_FILE=/run/secrets/database_url" in container["Env"]
            assert "NATS_CREDS_FILE=/run/secrets/nats_creds" in container["Env"]
            assert {(secret["SecretName"], secret["File"]["Name"]) for secret in container["Secrets"]} == {
                ("community_database_url", "database_url"), ("nats_community", "nats_creds")}
        if service == "moderation":
            container = task["ContainerSpec"]
            assert {"DATABASE_URL_FILE=/run/secrets/database_url",
                    "NATS_CREDS_FILE=/run/secrets/nats_creds",
                    "SERVICE_SIGNING_KEY_FILE=/run/secrets/moderation_signing_key",
                    "IDENTITY_ORIGIN=http://identity:3000",
                    "CONTENT_ORIGIN=http://content:3000",
                    "COMMUNITY_ORIGIN=http://community:3000"} <= set(container["Env"])
            assert {(secret["SecretName"], secret["File"]["Name"]) for secret in container["Secrets"]} == {
                ("moderation_database_url", "database_url"), ("nats_moderation", "nats_creds"),
                ("moderation_signing_key", "moderation_signing_key")}
        if service == "campus":
            container = task["ContainerSpec"]
            assert {"DB_POOL_MAX=2", "EXPORT_STORE_FILE=/run/secrets/campus_export_store",
                    "SERVICE_SIGNING_KEY_FILE=/run/secrets/campus_signing_key"} <= set(container["Env"])
            assert {(secret["SecretName"], secret["File"]["Name"]) for secret in container["Secrets"]} == {
                ("campus_database_url", "database_url"), ("nats_campus", "nats_creds"),
                ("campus_signing_key", "campus_signing_key"), ("campus_export_store", "campus_export_store")}
        if service == "notification":
            container = task["ContainerSpec"]
            assert {"DATABASE_URL_FILE=/run/secrets/database_url",
                    "NATS_CREDS_FILE=/run/secrets/nats_creds",
                    "SERVICE_SIGNING_KEY_FILE=/run/secrets/notification_signing_key",
                    "MODERATION_ORIGIN=http://moderation:3000",
                    "COMMUNITY_ORIGIN=http://community:3000"} <= set(container["Env"])
            assert {(secret["SecretName"], secret["File"]["Name"]) for secret in container["Secrets"]} == {
                ("notification_database_url", "database_url"), ("nats_notification", "nats_creds"),
                ("notification_signing_key", "notification_signing_key"), ("notification_vapid_key", "notification_vapid_key")}
        if service != "cloudflared":
            containers = swarm.containers(service)
            assert len(containers) == 1, service
            if service in edge_networks:
                networks = run("docker", "inspect", "--format", "{{json .NetworkSettings.Networks}}", containers[0])
                assert set(json.loads(networks)) == edge_networks[service], service
            limit = resources["MemoryBytes"]
            pid = run("docker", "inspect", "--format", "{{.State.Pid}}", containers[0])
            path = next(line[3:] for line in Path(f"/proc/{pid}/cgroup").read_text().splitlines()
                        if line.startswith("0::"))
            peak = int((Path("/sys/fs/cgroup") / path.lstrip("/") / "memory.peak").read_text())
            print(f"{service}: cgroup memory.peak {peak}/{limit} bytes", flush=True)
            if peak >= limit:
                raise Refused(f"{service} reached its cgroup memory budget")


if __name__ == "__main__":
    action, path, other = sys.argv[1:]
    value = json.loads(Path(path).read_text())
    if action == "fixtures":
        fixtures(value, Path(other))
    else:
        check(value["candidate"], Path(other))
