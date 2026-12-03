#!/usr/bin/env bash
set -euo pipefail

# Chỉ chọn container của task Swarm còn muốn chạy. Ngay sau khi cập nhật stack, container
# cũ (task đã chuyển sang shutdown) có thể vẫn healthy vài giây; chọn nó thì lệnh kế tiếp
# chạy trong container sắp bị tắt và dừng giữa chừng.
task_container() {
  local task id
  for task in $(docker service ps --no-trunc --filter desired-state=running \
    --format '{{.ID}}' "ltt_$1" 2>/dev/null || true); do
    id=$(docker ps --filter "label=com.docker.swarm.task.id=$task" \
      --filter health=healthy --format '{{.ID}}' | sed -n '1p')
    if [[ -n $id ]]; then
      printf '%s\n' "$id"
      return 0
    fi
  done
}

# In trạng thái task và log gần nhất ra stderr để lỗi trên CI hoặc VPS tự giải thích.
# Log service không chứa bí mật (Plan 3 §13.1), nên in ra được.
dump_service() {
  local name="ltt_$1"
  {
    echo "--- docker service ps $name ---"
    docker service ps --no-trunc --format '{{.Name}} {{.CurrentState}} {{.Error}}' "$name" || true
    echo "--- docker service logs --tail 60 $name ---"
    docker service logs --no-task-ids --tail 60 "$name" 2>&1 || true
    echo "--- end $name ---"
  } >&2
}

wait_healthy() {
  local service cid
  local deadline=$((SECONDS + 180))
  for service in "$@"; do
    until cid=$(task_container "$service") && [[ -n $cid ]]; do
      if (( SECONDS >= deadline )); then
        dump_service "$service"
        fail "Service $service is not healthy. Inspect its Swarm task status."
      fi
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
