#!/usr/bin/env bash
set -euo pipefail

task_container() {
  docker ps --filter "label=com.docker.swarm.service.name=ltt_$1" \
    --filter health=healthy --format '{{.ID}}' | sed -n '1p'
}

wait_healthy() {
  local service cid
  local deadline=$((SECONDS + 180))
  for service in "$@"; do
    until cid=$(task_container "$service") && [[ -n $cid ]]; do
      (( SECONDS < deadline )) || fail "Service $service is not healthy. Inspect its Swarm task status."
      sleep 2
    done
  done
}

require_trusted_file() {
  local file=$1
  [[ -f $file && ! -L $file && $(stat -c %u "$file") == 0 ]] ||
    fail "Expected a root-owned regular file at $file"
  (( (8#$(stat -c %a "$file") & 0022) == 0 )) || fail "File must only be writable by root: $file"
}
