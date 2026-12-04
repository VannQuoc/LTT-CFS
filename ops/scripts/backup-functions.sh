#!/usr/bin/env bash
# The caller sets secrets, selects the verified POSTGRES_IMAGE and loads the B2 environment.
# shellcheck disable=SC2154

restore_container() {
  local mode=$1 volume=$2
  shift 2
  local -a args=(--rm --entrypoint /usr/local/bin/ltt-restore
    --memory 512m --cpus 1
    --mount "type=volume,src=$volume,dst=/var/lib/postgresql"
    --tmpfs /run/secrets
    -e B2_BUCKET -e B2_ENDPOINT -e B2_REGION -e B2_REPO_PATH)
  local name
  for name in b2_key_id b2_application_key backup_cipher_pass; do
    secret_file "$name"
    args+=(--mount "type=bind,src=$secrets/$name,dst=/bootstrap-secrets/$name,readonly")
  done
  # No published port or application network. Only the default bridge for B2.
  docker run "${args[@]}" "$@" "$POSTGRES_IMAGE" "$mode"
}

reset_outbox() {
  local since=$1 cid service
  shift
  [[ $since =~ ^[1-7]\ days$ ]] || fail 'Use a replay window from 1 to 7 days.'
  cid=$(task_container postgres)
  [[ -n $cid ]] || fail 'No healthy PostgreSQL task for outbox replay.'
  for service in sample settings identity "$@"; do
    docker exec -u postgres "$cid" psql -Xq -v ON_ERROR_STOP=1 -d "$service" -c \
      "UPDATE outbox SET published_at = NULL, retry_after = NULL WHERE published_at >= now() - interval '$since';" >/dev/null
  done
}
