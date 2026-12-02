#!/usr/bin/env bash
set -euo pipefail
image=${1:?Provide the P0 PostgreSQL image.}
name="ltt-pgbackrest-check-$$"
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" --network none \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e B2_BUCKET=fixture -e B2_REGION=fixture \
  -e B2_ENDPOINT=unused.invalid -e B2_REPO_PATH=/unused \
  -e LTT_BACKUP_SECRET_DIR=/tmp/fixture --entrypoint sh "$image" -ec '
    install -d -o postgres -g postgres -m 0700 /tmp/fixture /tmp/repository
    for name in b2_key_id b2_application_key backup_cipher_pass; do
      printf "disposable-ci-fixture" > "/tmp/fixture/$name"
      chown postgres:postgres "/tmp/fixture/$name"
      chmod 0400 "/tmp/fixture/$name"
    done
    exec docker-entrypoint.sh postgres -c archive_mode=on \
      -c "archive_command=ltt-pgbackrest --repo1-type=posix --repo1-path=/tmp/repository archive-push %p"
  ' >/dev/null

run() { docker exec -u postgres "$name" "$@"; }
backrest() { run ltt-pgbackrest --repo1-type=posix --repo1-path=/tmp/repository "$@"; }
for ((attempt=0; attempt<60; attempt++)); do
  if run pg_isready -q -h 127.0.0.1; then break; fi
  sleep 1
done
(( attempt < 60 ))
run psql -Xq -v ON_ERROR_STOP=1 -c 'CREATE TABLE restore_probe (value integer NOT NULL)'
backrest stanza-create
backrest --type=full --start-fast backup
run psql -Xq -v ON_ERROR_STOP=1 -c 'INSERT INTO restore_probe VALUES (42)'
backrest check
run mkdir -m 0700 /tmp/restored
backrest --pg1-path=/tmp/restored --spool-path=/tmp/restore-spool \
  --recovery-option='restore_command=ltt-pgbackrest --repo1-type=posix --repo1-path=/tmp/repository --no-archive-async archive-get %f "%p"' restore
run pg_ctl -D /tmp/restored -l /tmp/restored.log -o '-p 5544 -c listen_addresses= -c archive_mode=off' -w start
for ((attempt=0; attempt<60; attempt++)); do
  if [[ $(run psql -XAtqw -p 5544 -c 'SELECT value FROM restore_probe' 2>/dev/null || true) == 42 ]]; then
    exit 0
  fi
  sleep 1
done
echo 'Restored PostgreSQL did not recover the row committed after the full backup.' >&2
exit 1
