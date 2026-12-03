#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=ops/scripts/swarm-common.sh
source "$here/swarm-common.sh"
# shellcheck source=ops/hosts/linux/common.sh
source "$here/../hosts/linux/common.sh"
require_root

type=${1:?Use full, diff, or bootstrap}
case "$type" in
  full|diff)
    exec 9<>/var/lib/ltt/operation.lock
    if ! flock -w 7200 9; then
      date +%s > /var/lib/ltt/observability/backup-lock-failed
      fail 'Backup could not acquire the shared operation lock in two hours.'
    fi
    ;;
  bootstrap)
    # Called by bootstrap with its existing lock inherited as fd 9.
    [[ /proc/$$/fd/9 -ef /var/lib/ltt/operation.lock ]] || fail 'Bootstrap must supply the operation lock.'
    flock -n 9 || fail 'Bootstrap must hold the operation lock.'
    ;;
  *) fail 'Unknown backup type.' ;;
esac
metrics=/var/lib/ltt/observability
install -d -m 0755 "$metrics"
result=1
record_result() {
  local temporary
  temporary=$(mktemp "$metrics/.backup.XXXXXX")
  printf 'ltt_backup_last_run_timestamp_seconds %s\nltt_backup_failure %s\n' "$(date +%s)" "$result" > "$temporary"
  chmod 0644 "$temporary"
  mv -f "$temporary" "$metrics/backup.prom"
}
trap record_result EXIT
cid=$(task_container postgres)
[[ -n $cid ]] || fail 'No healthy PostgreSQL task.'
pgbackrest() { docker exec -u postgres "$cid" /usr/local/bin/ltt-pgbackrest "$@"; }
if [[ $type == bootstrap ]]; then
  # Khi archive_mode bật mà stanza chưa có, archive-push bất đồng bộ cứ thử lại và giữ
  # khoá archive vài giây mỗi lần; stanza-create cần đúng khoá đó nên thử lại khi gặp [050].
  attempt=0
  until output=$(pgbackrest stanza-create 2>&1); do
    attempt=$((attempt + 1))
    if [[ $output != *'[050]'* ]] || (( attempt >= 30 )); then
      printf '%s\n' "$output" >&2
      fail 'pgBackRest stanza-create failed.'
    fi
    sleep 5
  done
  type=full
fi
pgbackrest --type="$type" backup
pgbackrest check
rm -f "$metrics/backup-lock-failed"
result=0
