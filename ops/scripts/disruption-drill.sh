#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ops=$(cd -- "$here/.." && pwd)
# shellcheck source=ops/hosts/linux/common.sh
source "$ops/hosts/linux/common.sh"
# shellcheck source=ops/scripts/swarm-common.sh
source "$here/swarm-common.sh"
# shellcheck source=ops/scripts/bootstrap-functions.sh
source "$here/bootstrap-functions.sh"
# shellcheck source=ops/scripts/backup-functions.sh
source "$here/backup-functions.sh"
# shellcheck source=ops/scripts/p0-smoke.sh
source "$here/p0-smoke.sh"
require_root
require_tailnet_ssh

state=/var/lib/ltt
secrets=/etc/ltt/bootstrap-secrets
require_trusted_file "$state/bootstrap-mode"
[[ $(<"$state/bootstrap-mode") == drill ]] || fail 'Use a disposable VPS initialized in drill mode.'
[[ $(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_cloudflared) == 0 ]] ||
  fail 'Disable cloudflared before running an isolated drill.'
exec 9<>"$state/operation.lock"
flock 9

kind=${1:?Use b2 or nats.}
[[ $kind == b2 || $kind == nats ]] || fail 'Unknown disruption drill.'
install -d -m 0700 "$state/drills"
start=$(date +%s)
log="$state/drills/$kind-$start.log"
record() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" | tee -a "$log"; }
cleanup=:
finish() {
  local result=$?
  "$cleanup" || result=1
  record "drill=$kind status=$result duration_seconds=$(($(date +%s) - start))"
  exit "$result"
}
trap finish EXIT

drill_b2() {
  local cid segment deadline
  cid=$(task_container postgres)
  [[ -n $cid ]] || fail 'No healthy PostgreSQL.'
  [[ $(docker exec "$cid" printenv B2_REPO_PATH) == /ltt/drill ]] || fail 'Use the synthetic B2 repository.'
  b2_pid=$(docker inspect -f '{{.State.Pid}}' "$cid")
  firewall() { nsenter --target "$b2_pid" --net "$@"; }
  unblock() {
    local family
    for family in iptables ip6tables; do
      if firewall "$family" -C OUTPUT -p tcp --dport 443 -m comment --comment ltt-b2-drill -j REJECT 2>/dev/null; then
        firewall "$family" -D OUTPUT -p tcp --dport 443 -m comment --comment ltt-b2-drill -j REJECT || return
      fi
    done
  }
  cleanup=unblock
  # PostgreSQL is the only task in this namespace. Block its HTTPS on both families.
  firewall iptables -I OUTPUT 1 -p tcp --dport 443 -m comment --comment ltt-b2-drill -j REJECT
  firewall ip6tables -I OUTPUT 1 -p tcp --dport 443 -m comment --comment ltt-b2-drill -j REJECT
  record 'stage=b2-blocked'
  probe_write "$(</proc/sys/kernel/random/uuid)"
  segment=$(docker exec -u postgres "$cid" psql -XAtqw -v ON_ERROR_STOP=1 -c \
    'SELECT pg_walfile_name(pg_switch_wal())')
  [[ $segment =~ ^[0-9A-F]{24}$ ]] || fail 'Could not identify the WAL segment.'
  docker exec -u postgres "$cid" sh -ec 'test -f "$PGDATA/pg_wal/archive_status/$1.ready"' sh "$segment"
  record 'stage=wal-pending'
  deadline=$((SECONDS + 780))
  while (( SECONDS < deadline )); do
    docker exec -u postgres "$cid" sh -ec 'test -f "$PGDATA/pg_wal/$1" &&
      test -f "$PGDATA/pg_wal/archive_status/$1.ready"' sh "$segment" ||
      fail 'Expected WAL must remain queued locally until B2 returns.'
    sleep 15
  done
  read -r -p 'Type alert-received after verifying the Grafana WAL alert in Telegram: ' received
  [[ $received == alert-received ]] || fail 'WAL alert was not verified.'
  record 'stage=telegram-alert-confirmed'
  unblock
  cleanup=:
  record 'stage=b2-unblocked'
  deadline=$((SECONDS + 300))
  until docker exec -u postgres "$cid" sh -ec 'test -f "$PGDATA/pg_wal/archive_status/$1.done"' sh "$segment"; do
    (( SECONDS < deadline )) || fail 'Queued WAL was not archived after restoring B2.'
    sleep 2
  done
  docker exec -u postgres "$cid" sh -ec '
    target=$(mktemp -d)
    trap '\''rm -f "$target/wal"; rmdir "$target"'\'' EXIT
    ltt-pgbackrest --no-archive-async archive-get "$1" "$target/wal"
    test -s "$target/wal"
  ' sh "$segment"
  record 'stage=queued-wal-retrievable-from-b2'
  bash "$here/backup.sh" bootstrap
  record 'stage=full-backup-and-check-passed'
}

drill_nats() {
  local id replacement
  id=$(</proc/sys/kernel/random/uuid)
  replacement="ltt-nats-drill-$start"
  admin() { tar -cf - -C "$secrets" nats_admin | nats_batch "$@"; }
  resume() { admin consumer resume EVENTS sample-records -f >/dev/null; }
  pending() {
    [[ $(probe_query "SELECT EXISTS(SELECT FROM outbox WHERE published_at IS NOT NULL AND envelope::text LIKE '%$1%')") == t ]]
  }
  admin consumer pause EVENTS sample-records "$(date -u -d '+30 minutes' '+%F %T')" -f >/dev/null
  cleanup=resume
  probe_write "$id"
  probe_wait pending "$id"
  if probe_projected "$id"; then fail 'Drill requires an acknowledged event waiting for consumption.'; fi
  record 'stage=event-acknowledged-but-not-projected'
  docker service scale --detach=false ltt_sample=0 ltt_settings=0 ltt_identity=0 ltt_gateway=0 >/dev/null
  [[ -z $(docker ps -q --filter label=com.docker.swarm.service.name=ltt_sample) &&
     -z $(docker ps -q --filter label=com.docker.swarm.service.name=ltt_settings) &&
     -z $(docker ps -q --filter label=com.docker.swarm.service.name=ltt_identity) &&
     -z $(docker ps -q --filter label=com.docker.swarm.service.name=ltt_gateway) ]] ||
    fail 'Stop applications before replacing NATS storage.'
  docker volume create "$replacement" >/dev/null
  docker service update --detach=false --mount-rm /data \
    --mount-add "type=volume,source=$replacement,target=/data" ltt_nats >/dev/null
  cleanup=:
  wait_healthy nats
  nats_provision
  publish_public_keys /etc/ltt/public-keys.json
  reset_outbox '7 days'
  docker service scale --detach=false ltt_sample=1 ltt_settings=1 ltt_identity=1 ltt_gateway=1 >/dev/null
  wait_healthy sample settings identity gateway
  probe_wait probe_projected "$id"
  [[ $(probe_query "SELECT count(*) FROM record_projection WHERE id = '$id'") == 1 ]] ||
    fail 'The replayed test record should be projected once.'
  record 'stage=outbox-replay-projected'
}

case "$kind" in
  b2) drill_b2 ;;
  nats) drill_nats ;;
  *) fail 'Unknown disruption drill.' ;;
esac
