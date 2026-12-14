#!/usr/bin/env bash
# The caller sets ops and secrets to the stack and secret directories.
# shellcheck disable=SC2154

secret_exists() { docker secret inspect "$1" >/dev/null 2>&1; }

secret_file() {
  require_trusted_file "$secrets/$1"
  (( (8#$(stat -c %a "$secrets/$1") & 0077) == 0 )) || fail "Use mode 0600 for $1."
  [[ -s $secrets/$1 ]] || fail "Empty bootstrap secret file: $1"
}

hex_password() {
  secret_file "$1"
  grep -Eqx '[0-9a-f]{64}' "$secrets/$1" && [[ $(wc -l < "$secrets/$1") -le 1 ]] ||
    fail "Expected 64 lowercase hex characters in $1."
}

database_url() {
  local name=$1 role=$2
  hex_password "$name"
  local target="${name}_url" expected temporary
  expected=$(printf 'postgresql://%s:%s@postgres:5432/%s' "${name%_*}_$role" "$(<"$secrets/$name")" "${name%_*}")
  if [[ ! -e $secrets/$target && ! -L $secrets/$target ]]; then
    temporary=$(mktemp "$secrets/.url.XXXXXX")
    printf '%s' "$expected" > "$temporary"
    mv -T -- "$temporary" "$secrets/$target"
  fi
  secret_file "$target"
  [[ $(<"$secrets/$target") == "$expected" ]] || fail "$target does not match its password file."
}

valkey_acl() {
  local service hash
  printf 'user default off\n'
  for service in sample settings gateway realtime; do
    hash=$(printf '%s' "$(<"$secrets/valkey_$service")" | sha256sum)
    if [[ $service == gateway ]]; then
      printf 'user gateway on #%s ~gateway:ratelimit:* -@all +ping +hello +client|setname +client|setinfo +info +eval +time +get +set\n' "${hash%% *}"
    elif [[ $service == realtime ]]; then
      printf 'user realtime on #%s ~realtime:* -@all +ping +hello +info +client|setname +client|setinfo +getdel +set +multi +exec +zadd +zcount +zremrangebyscore +pexpire\n' "${hash%% *}"
    else
      printf 'user %s on #%s ~%s:* -@all +ping +hello +client|setname +client|setinfo\n' "$service" "${hash%% *}" "$service"
    fi
  done
}

grafana_basic_header() {
  python3 -B - "$secrets/grafana_otlp_auth" <<'PY'
import base64
import binascii
from pathlib import Path
import sys

encoded = Path(sys.argv[1]).read_bytes().strip().removeprefix(b'Basic ')
try:
    instance, separator, token = base64.b64decode(encoded, validate=True).partition(b':')
except binascii.Error:
    raise SystemExit("grafana_otlp_auth must contain base64(instance:token)")
if not instance.isdigit() or not separator or not token or any(value < 33 or value > 126 for value in token):
    raise SystemExit("grafana_otlp_auth must contain base64(instance:token)")
sys.stdout.buffer.write(b'Basic ' + encoded)
PY
}

install_content_secrets() {
  local name
  database_url content_database app
  database_url content_migrate migrate
  for name in content_database_url content_migrate_url nats_content content_cursor_key content_signing_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_community_secrets() {
  local name
  database_url community_database app
  database_url community_migrate migrate
  for name in community_database_url community_migrate_url nats_community; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_campus_secrets() {
  local name
  database_url campus_database app
  database_url campus_migrate migrate
  for name in campus_database_url campus_migrate_url nats_campus campus_signing_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_realtime_secrets() {
  local name
  for name in nats_realtime realtime_signing_key valkey_realtime; do
    secret_file "$name"
    secret_exists "$name" || docker secret create "$name" "$secrets/$name" >/dev/null
  done
}

install_messaging_secrets() {
  local name
  database_url messaging_database app
  database_url messaging_migrate migrate
  for name in messaging_database_url messaging_migrate_url nats_messaging messaging_signing_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_moderation_secrets() {
  local name
  database_url moderation_database app
  database_url moderation_migrate migrate
  for name in moderation_database_url moderation_migrate_url nats_moderation moderation_signing_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_notification_secrets() {
  local name
  database_url notification_database app
  database_url notification_migrate migrate
  for name in notification_database_url notification_migrate_url nats_notification notification_signing_key notification_vapid_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_media_secrets() {
  local name
  database_url media_database app
  database_url media_migrate migrate
  for name in media_database_url media_migrate_url nats_media r2_access_key_id r2_secret_access_key cloudflare_media_token; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

load_erasure_ledger_env() {
  local name value
  local -A seen=()
  require_trusted_file "$1"
  while IFS='=' read -r name value || [[ -n $name ]]; do
    case "$name" in
      ERASURE_LEDGER_ENDPOINT|ERASURE_LEDGER_REGION|ERASURE_LEDGER_BUCKET)
        [[ ! -v seen[$name] ]] || fail "Duplicate bootstrap.env key: $name"
        seen[$name]=1
        export "$name=$value"
        ;;
    esac
  done < "$1"
  [[ ${ERASURE_LEDGER_REGION:-} =~ ^[a-z0-9]+(-[a-z0-9]+)+$ &&
     ${ERASURE_LEDGER_REGION} != replace-region &&
     ${ERASURE_LEDGER_ENDPOINT:-} == "https://s3.${ERASURE_LEDGER_REGION}.backblazeb2.com" &&
     ${ERASURE_LEDGER_BUCKET:-} =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] ||
    fail 'Điền endpoint, region và bucket B2 cho nhật ký xoá trong bootstrap.env.'
}

install_erasure_ledger_secrets() {
  local name
  for name in erasure_ledger_key_id erasure_ledger_app_key; do
    secret_file "$name"
    if ! secret_exists "$name"; then
      docker secret create "$name" - < "$secrets/$name" >/dev/null
    fi
  done
}

install_secrets() {
  local name service
  hex_password pg_admin
  for service in sample settings gateway realtime; do
    hex_password "valkey_$service"
  done
  for service in sample settings identity; do
    database_url "${service}_database" app
    database_url "${service}_migrate" migrate
  done
  install_content_secrets
  install_community_secrets
  install_moderation_secrets
  install_campus_secrets
  install_messaging_secrets
  install_realtime_secrets
  install_notification_secrets
  install_erasure_ledger_secrets
  for name in identity_turnstile identity_google_client_secret identity_resend_api_key identity_resend_webhook_secret; do
    if [[ ! -e $secrets/$name && ! -L $secrets/$name ]]; then
      printf '%s\n' disabled > "$secrets/$name"
      chmod 0600 "$secrets/$name"
    fi
  done
  if [[ ! -e $secrets/valkey_acl && ! -L $secrets/valkey_acl ]]; then
    local temporary
    temporary=$(mktemp "$secrets/.acl.XXXXXX")
    valkey_acl > "$temporary"
    mv -T -- "$temporary" "$secrets/valkey_acl"
  fi
  while IFS= read -r name; do
    [[ $name == \#* || -z $name ]] && continue
    [[ $name == erasure_ledger_key_id || $name == erasure_ledger_app_key ]] && continue
    [[ $name =~ ^[a-z0-9_]+$ ]] || fail 'Invalid secret manifest entry.'
    # R2 là tuỳ chọn; URL database của Media do install_media_secrets tạo sau, khi bật Media.
    if [[ ( $name == r2_* || $name == media_database_url || $name == media_migrate_url ) &&
          ! -e $secrets/$name && ! -L $secrets/$name ]]; then continue; fi
    secret_file "$name"
    if ! secret_exists "$name"; then
      if [[ $name == grafana_otlp_auth ]]; then
        local header
        header=$(grafana_basic_header) || fail 'Invalid Grafana OTLP secret format.'
        printf '%s' "$header" | docker secret create "$name" - >/dev/null
      else
        docker secret create "$name" - < "$secrets/$name" >/dev/null
      fi
    fi
  done < "$ops/secrets.manifest"
  if [[ ! -s $secrets/r2_access_key_id || ! -s $secrets/r2_secret_access_key ]]; then
    printf '%s\n' 'R2 credentials are optional in P0. Missing R2 secrets were skipped.' >&2
  fi
}

nats_batch() {
  docker run --rm -i --network ltt_data --entrypoint /bin/sh natsio/nats-box:0.19.2 \
    -eu -c 'umask 077; mkdir /tmp/bootstrap; tar -xf - -C /tmp/bootstrap;
      if [ "$1" = provision ]; then exec sh /tmp/bootstrap/apply.sh; fi
      if [ "$1" = kv ] && [ "$2" = put ]; then exec </tmp/bootstrap/public-keys.json; fi
      exec nats --server nats://nats:4222 --nkey /tmp/bootstrap/nats_admin --timeout 5s "$@"' sh "$@"
}

nats_provision() {
  secret_file nats_admin
  tar -cf - -C "$ops/nats" apply.sh streams consumers -C "$secrets" nats_admin |
    nats_batch provision
}

psql_login() {
  local container=$1 database=$2 role=$3 password_file=$4
  printf '127.0.0.1:5432:*:%s:%s\n' "$role" "$(<"$password_file")" |
    docker exec -i "$container" sh -eu -c '
    umask 077
    pass=$(mktemp /dev/shm/pgpass.XXXXXX)
    trap '\''rm -f "$pass"'\'' EXIT
    cat > "$pass"
    PGPASSFILE="$pass" psql -Xq -w -h 127.0.0.1 -d "$1" -U "$2" -c "SELECT 1"
  ' sh "$database" "$role" >/dev/null 2>&1
}

provision_database() {
  local service=$1 container
  container=$(task_container postgres)
  [[ -n $container ]] || fail 'No healthy PostgreSQL task.'
  hex_password "${service}_database"
  hex_password "${service}_migrate"
  if ! {
    printf '\\set db_name %s\n\\set app_role %s_app\n\\set migration_role %s_migrate\n' "$service" "$service" "$service"
    printf '\\set app_password %s\n\\set migration_password %s\n' \
      "$(<"$secrets/${service}_database")" "$(<"$secrets/${service}_migrate")"
    cat "$ops/postgres/provision.sql"
  } | docker exec -i -u postgres "$container" psql -Xq -v ON_ERROR_STOP=1 >/dev/null 2>&1; then
    fail "Database/role provisioning failed for $service."
  fi
  if [[ $service == campus ]]; then
    docker exec -u postgres "$container" psql -Xq -v ON_ERROR_STOP=1 -d campus \
      -c 'CREATE SCHEMA IF NOT EXISTS postgis;
          CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA postgis;
          GRANT USAGE ON SCHEMA postgis TO campus_app, campus_migrate;
          ALTER ROLE campus_app IN DATABASE campus SET search_path TO public, postgis;
          ALTER ROLE campus_migrate IN DATABASE campus SET search_path TO public, postgis;' >/dev/null ||
      fail 'Không cài được PostGIS trong database Campus.'
  fi
}

verify_database_access() {
  local service=$1 container role other password_file
  container=$(task_container postgres)
  [[ -n $container ]] || fail 'No healthy PostgreSQL task.'
  for role in app migrate; do
    password_file="$secrets/${service}_migrate"
    if [[ $role == app ]]; then password_file="$secrets/${service}_database"; fi
    psql_login "$container" "$service" "${service}_$role" "$password_file" || fail "PostgreSQL login failed for ${service}_$role."
    for other in sample settings identity content community moderation notification media campus messaging; do
      [[ $service != "$other" ]] || continue
      if psql_login "$container" "$other" "${service}_$role" "$password_file"; then
        fail "Role ${service}_$role can connect to another database."
      fi
    done
  done
}

provision_databases() {
  local container service
  container=$(task_container postgres)
  [[ -n $container ]] || fail 'No healthy PostgreSQL task.'
  # Chỉ postgres được mở các database bảo trì.
  docker exec -u postgres "$container" psql -Xq -v ON_ERROR_STOP=1 -c \
    'REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC' >/dev/null
  for service in sample settings identity content community moderation notification media; do
    provision_database "$service"
  done
  for service in sample settings identity content community moderation notification media; do
    verify_database_access "$service"
  done
}

publish_public_keys() {
  local file="$1" tmp
  require_trusted_file "$file"
  python3 - "$file" <<'PY'
import json
from pathlib import Path
import sys

jwks = json.loads(Path(sys.argv[1]).read_text())
keys = jwks.get('keys', [])
allowed = {'kty', 'crv', 'x', 'y', 'n', 'e', 'kid', 'use', 'alg', 'key_ops'}
if set(jwks) != {'keys'} or len(keys) < 4 or any(
    not isinstance(key, dict) or set(key) - allowed or
    not all(key.get(field) for field in ('kty', 'kid')) or
    key['kty'] not in ('OKP', 'EC', 'RSA') for key in keys
):
    raise SystemExit('Expected public bootstrap signing keys.')
if len({key['kid'] for key in keys}) != len(keys):
    raise SystemExit('Duplicate public key IDs.')
PY
  secret_file nats_admin
  tmp=$(mktemp -d /var/lib/ltt/jwks.XXXXXX)
  (
    trap 'rm -f -- "$tmp/public-keys.json"; rmdir "$tmp"' EXIT
    install -m 0600 "$file" "$tmp/public-keys.json"
    tar -cf - -C "$secrets" nats_admin -C "$tmp" public-keys.json |
      nats_batch kv put keys signing >/dev/null
  )
  tar -cf - -C "$secrets" nats_admin | nats_batch kv get keys signing >/dev/null
}
