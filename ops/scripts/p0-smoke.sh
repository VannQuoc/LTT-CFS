#!/usr/bin/env bash
set -euo pipefail

probe_write() {
  docker exec "$(task_container sample)" node --input-type=module -e '
    import { readFileSync } from "node:fs";
    const token = readFileSync("/run/secrets/operator_token", "utf8").trim();
    const response = await fetch("http://127.0.0.1:3000/internal/v1/records/" + process.argv[1], {
      method: "PUT",
      headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
      body: JSON.stringify({label: "P0 operations smoke"}),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) process.exitCode = 1;
  ' "$1"
}

probe_query() {
  docker exec -u postgres "$(task_container postgres)" psql -XAtqw -v ON_ERROR_STOP=1 -d sample -c "$1"
}

probe_projected() {
  [[ $(probe_query "SELECT EXISTS(SELECT FROM record_projection WHERE id = '$1')") == t ]]
}

probe_wait() {
  local deadline=$((SECONDS + 60))
  until "$@"; do
    (( SECONDS < deadline )) || fail 'Timed out waiting for the P0 probe.'
    sleep 1
  done
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  here=$(cd -- "$(dirname -- "$0")" && pwd)
  # shellcheck source=ops/hosts/linux/common.sh
  source "$here/../hosts/linux/common.sh"
  # shellcheck source=ops/scripts/swarm-common.sh
  source "$here/swarm-common.sh"
  require_root
  probe_id=$(</proc/sys/kernel/random/uuid)
  probe_write "$probe_id"
  probe_wait probe_projected "$probe_id"
  printf '%s\n' 'P0 sample write and JetStream projection passed.'
fi
