"""Expose bounded-cardinality host, cgroup, Swarm and WAL metrics to Alloy."""
import json
import os
from collections import Counter
from pathlib import Path
import subprocess
import time

METRICS = Path("/var/lib/ltt/observability")
SERVICES = ("postgres", "nats", "valkey", "sample", "settings", "gateway", "web", "caddy", "alloy", "cloudflared")


def docker(*args):
    result = subprocess.run(
        ["docker", *args], text=True, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, timeout=8,
    )
    if result.returncode:
        raise ValueError("Docker metric probe failed")
    return result.stdout.strip()


def memory_and_disk():
    memory = dict(line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines())
    total, available = (int(memory[key].split()[0]) for key in ("MemTotal", "MemAvailable"))
    yield f"ltt_host_memory_ratio {(total - available) / total:.6f}"
    for label, mount in (("root", "/"), ("data", "/var/lib/docker")):
        disk = os.statvfs(mount)
        yield f'ltt_host_disk_ratio{{mount="{label}"}} {1 - disk.f_bavail / disk.f_blocks:.6f}'


def tasks(service):
    ids = docker("ps", "-q", "--filter", f"label=com.docker.swarm.service.name=ltt_{service}").split()
    if not ids:
        return []
    rows = docker("inspect", "--format", "{{json .State}} {{.Id}}", *ids)
    return [json.loads(row.rsplit(" ", 1)[0]) | {"id": row.rsplit(" ", 1)[1]} for row in rows.splitlines()]


def memory_cgroup(pid):
    try:
        path = Path(f"/proc/{pid}/cgroup")
        group = next(line[3:].lstrip("/") for line in path.read_text().splitlines() if line.startswith("0::"))
        return int((Path("/sys/fs/cgroup") / group / "memory.current").read_text())
    except (OSError, StopIteration, ValueError):
        return 0


def wal(cid):
    sql = """
        SELECT a.failed_count,
               COALESCE(EXTRACT(epoch FROM a.last_archived_time)::bigint,0),
               COALESCE(EXTRACT(epoch FROM a.last_failed_time)::bigint,0),
               COALESCE((SELECT sum(size) FROM pg_ls_waldir()),0),
               pending.count,
               COALESCE(EXTRACT(epoch FROM pending.oldest)::bigint,0)
        FROM pg_stat_archiver a
        CROSS JOIN (
            SELECT count(*) AS count, min(modification) AS oldest
            FROM pg_ls_archive_statusdir()
            WHERE right(name,6) = '.ready'
        ) pending
    """
    values = docker("exec", "-u", "postgres", cid, "psql", "-XAtq", "-w", "-c", sql).split("|")
    for name, value in zip(("failed_total", "last_success_timestamp_seconds",
                            "last_failure_timestamp_seconds", "bytes", "pending",
                            "oldest_pending_timestamp_seconds"), values, strict=True):
        # Export cumulative failures as a gauge to retain _total across OTLP translation.
        yield f"ltt_wal_{name} {int(value)}"


def swarm():
    declared = {}
    for row in docker("service", "ls", "--format", "{{.Name}} {{.Replicas}}").splitlines():
        name, replicas = row.split(maxsplit=1)
        if name.startswith("ltt_"):
            declared[name.removeprefix("ltt_")] = int(replicas.split()[0].split("/")[1])
    for service in SERVICES:
        desired = max(declared.get(service, 0), int(service != "cloudflared"))
        states = tasks(service) if service in declared else []
        healthy = [state for state in states if state.get("Health", {}).get("Status") == "healthy"]
        labels = f'{{service="{service}"}}'
        yield f"ltt_swarm_desired{labels} {desired}"
        yield f"ltt_swarm_healthy{labels} {len(healthy)}"
        memory_bytes = sum(memory_cgroup(task["Pid"]) for task in states)
        yield f"ltt_swarm_memory_bytes{labels} {memory_bytes}"
        if service == "postgres" and healthy:
            yield from wal(healthy[0]["id"])


def container_incidents(now):
    rows = docker(
        "events", "--since", str(now - 300), "--until", str(now),
        "--filter", "type=container", "--filter", "event=oom", "--filter", "event=die",
        "--filter", "label=com.docker.swarm.service.name", "--format", "{{json .}}",
    )
    counts = Counter()
    for row in rows.splitlines():
        event = json.loads(row)
        attributes = event["Actor"]["Attributes"]
        name = attributes.get("com.docker.swarm.service.name", "")
        if name.startswith("ltt_") and (service := name[4:]) in SERVICES:
            if event["Action"] == "oom":
                counts[service, "oom"] += 1
            elif attributes.get("exitCode", "0") not in ("0", "143"):
                counts[service, "failed_exit"] += 1
    for service in SERVICES:
        for kind in ("oom", "failed_exit"):
            yield f'ltt_swarm_container_incidents{{service="{service}",kind="{kind}"}} {counts[service, kind]}'


def main():
    now = int(time.time())
    rows = list(memory_and_disk())
    rows.extend(swarm())
    rows.extend(container_incidents(now))
    rows.append(f"ltt_probe_timestamp_seconds {now}")
    rows.append(f"ltt_backup_lock_timeout {int((METRICS / 'backup-lock-failed').exists())}")
    deploy_failed = subprocess.run(
        ["systemctl", "--quiet", "is-failed", "ltt-deploy.service"],
        timeout=8, check=False,
    ).returncode == 0
    rows.append(f"ltt_deploy_unit_failed {int(deploy_failed)}")
    temporary = METRICS / ".operations.tmp"
    temporary.write_text("\n".join(rows) + "\n")
    temporary.replace(METRICS / "operations.prom")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.TimeoutExpired):
        raise SystemExit("Could not collect LTT operation metrics")
