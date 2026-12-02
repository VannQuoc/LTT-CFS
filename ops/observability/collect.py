"""Expose bounded-cardinality host, cgroup, Swarm and WAL metrics to Alloy."""
import json
import os
from pathlib import Path
import subprocess
import time

METRICS = Path("/var/lib/ltt/observability")
SERVICES = ("postgres", "nats", "valkey", "sample", "settings", "caddy", "alloy", "cloudflared")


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
               (SELECT count(*) FROM pg_ls_dir('pg_wal/archive_status') AS f(name)
                WHERE right(name,6) = '.ready')
        FROM pg_stat_archiver a
    """
    values = docker("exec", "-u", "postgres", cid, "psql", "-XAtq", "-w", "-c", sql).split("|")
    for name, value in zip(("failed_total", "last_success_timestamp_seconds",
                            "last_failure_timestamp_seconds", "bytes", "pending"), values, strict=True):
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


def main():
    rows = list(memory_and_disk())
    rows.extend(swarm())
    rows.append(f"ltt_probe_timestamp_seconds {int(time.time())}")
    rows.append(f"ltt_backup_lock_timeout {int((METRICS / 'backup-lock-failed').exists())}")
    temporary = METRICS / ".operations.tmp"
    temporary.write_text("\n".join(rows) + "\n")
    temporary.replace(METRICS / "operations.prom")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.TimeoutExpired):
        raise SystemExit("Could not collect LTT operation metrics")
