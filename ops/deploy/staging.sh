#!/usr/bin/env bash
set -euo pipefail
umask 077

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ops=$(cd -- "$here/.." && pwd)
# shellcheck source=ops/hosts/linux/common.sh
source "$ops/hosts/linux/common.sh"
# shellcheck source=ops/scripts/swarm-common.sh
source "$ops/scripts/swarm-common.sh"
# shellcheck source=ops/scripts/bootstrap-functions.sh
source "$ops/scripts/bootstrap-functions.sh"
# shellcheck source=ops/scripts/stack-deploy.sh
source "$ops/scripts/stack-deploy.sh"
require_root
[[ $(docker info --format '{{.Swarm.LocalNodeState}}') == inactive ]] ||
  fail 'Staging requires a fresh Docker daemon with no Swarm.'
selection=${1:?Pass the validated staging selection}
work=$(mktemp -d)
secrets="$work/secrets"
mkdir "$secrets"
cleanup() {
  docker rm -f ltt-staging-availability >/dev/null 2>&1 || true
  docker swarm leave --force >/dev/null 2>&1 || true
  rm -rf -- "$work"
}
trap cleanup EXIT
export LTT_OPERATION_LOCK="$work/operation.lock"
touch "$LTT_OPERATION_LOCK"

node "$here/staging-fixtures.mjs" "$secrets"
set -a
# shellcheck source=ops/env/staging.env
source "$ops/env/staging.env"
# shellcheck source=ops/env/profile-m.env
source "$ops/env/profile-m.env"
export OPERATOR_ID=01900000-0000-7000-8000-000000000001
keys=$(python3 -B "$ops/scripts/bootstrap-keys.py" "$secrets" "$work/public-keys.json")
read -r NATS_ADMIN_PUB NATS_SAMPLE_PUB NATS_SETTINGS_PUB NATS_GATEWAY_PUB NATS_IDENTITY_PUB NATS_CONTENT_PUB NATS_COMMUNITY_PUB NATS_MODERATION_PUB NATS_NOTIFICATION_PUB NATS_MEDIA_PUB NATS_CAMPUS_PUB NATS_MESSAGING_PUB NATS_REALTIME_PUB <<< "${keys//$'\n'/ }"
export NATS_ADMIN_PUB NATS_SAMPLE_PUB NATS_SETTINGS_PUB NATS_GATEWAY_PUB NATS_IDENTITY_PUB NATS_CONTENT_PUB NATS_COMMUNITY_PUB NATS_MODERATION_PUB NATS_NOTIFICATION_PUB NATS_MEDIA_PUB NATS_CAMPUS_PUB NATS_MESSAGING_PUB NATS_REALTIME_PUB
export R2_ENDPOINT=https://r2.example.invalid
export MEDIA_PUBLIC_ORIGIN=https://media.example.invalid
export MEDIA_PUBLIC_BUCKET=media-public
export MEDIA_PRIVATE_BUCKET=media-private
export CLOUDFLARE_MEDIA_ZONE=00000000000000000000000000000000
set +a

python3 -B "$here/staging.py" fixtures "$selection" "$work"
# Use the same agent entry point and real Git SSH signatures, with disposable credentials.
agent() {
  bash "$here/deploy.sh" "$@" --repo "$work/repo.git" --signers "$work/allowed_signers" \
    --state "$work/state.json" --registry "ghcr.io/${GITHUB_REPOSITORY,,}"
}

expect_refusal() {
  local expected=$1 log
  shift
  if log=$(agent "$@" 2>&1); then fail "Unexpected success: $*"; fi
  grep -F -- "$expected" <<< "$log" || fail "Wrong refusal: $log"
}

expect_refusal 'tag signature is missing or untrusted' deploy v0.0.3
expect_refusal 'Unapproved image repository or digest' verify v0.0.4
agent verify v0.0.1 > "$work/baseline.json"
read -r POSTGRES_IMAGE SAMPLE_IMAGE SETTINGS_IMAGE IDENTITY_IMAGE GATEWAY_IMAGE WEB_IMAGE CONTENT_IMAGE COMMUNITY_IMAGE MODERATION_IMAGE NOTIFICATION_IMAGE MEDIA_IMAGE CAMPUS_IMAGE MESSAGING_IMAGE REALTIME_IMAGE < <(python3 -c '
import json, sys
data = json.load(open(sys.argv[1]))["images"]
print(*(data.get(name, "-") for name in ("postgres", "sample", "settings", "identity", "gateway", "web", "content", "community", "moderation", "notification", "media", "campus", "messaging", "realtime")))
' "$work/baseline.json")
CONTENT_IMAGE=${CONTENT_IMAGE#-}
COMMUNITY_IMAGE=${COMMUNITY_IMAGE#-}
MODERATION_IMAGE=${MODERATION_IMAGE#-}
NOTIFICATION_IMAGE=${NOTIFICATION_IMAGE#-}
MEDIA_IMAGE=${MEDIA_IMAGE#-}
CAMPUS_IMAGE=${CAMPUS_IMAGE#-}
MESSAGING_IMAGE=${MESSAGING_IMAGE#-}
REALTIME_IMAGE=${REALTIME_IMAGE#-}
if [[ -n $MESSAGING_IMAGE ]]; then export MESSAGING_ENABLED=1; fi
if [[ -n $CAMPUS_IMAGE ]]; then export CAMPUS_ENABLED=1; fi
if [[ -n $MEDIA_IMAGE ]]; then export MEDIA_ERASURE_ENABLED=1; fi
export POSTGRES_IMAGE SAMPLE_IMAGE SETTINGS_IMAGE IDENTITY_IMAGE GATEWAY_IMAGE WEB_IMAGE CONTENT_IMAGE COMMUNITY_IMAGE MODERATION_IMAGE NOTIFICATION_IMAGE MEDIA_IMAGE CAMPUS_IMAGE MESSAGING_IMAGE REALTIME_IMAGE

install -d -m 0755 /var/lib/ltt/observability
docker swarm init >/dev/null
install_secrets
ALLOY_REPLICAS=0 CADDY_REPLICAS=0 SAMPLE_REPLICAS=0 SETTINGS_REPLICAS=0 IDENTITY_REPLICAS=0 GATEWAY_REPLICAS=0 WEB_REPLICAS=0 \
  deploy_stack_file "$ops/stack/docker-stack.yml"
wait_healthy postgres nats valkey
nats_provision
publish_public_keys "$work/public-keys.json"
provision_databases
install_media_secrets
if [[ -n $CONTENT_IMAGE ]]; then
  CONTENT_REPLICAS=0 deploy_stack_file "$ops/stack/content.yml"
fi
if [[ -n $COMMUNITY_IMAGE ]]; then
  COMMUNITY_REPLICAS=0 deploy_stack_file "$ops/stack/community.yml"
fi
if [[ -n $MODERATION_IMAGE ]]; then
  MODERATION_REPLICAS=0 deploy_stack_file "$ops/stack/moderation.yml"
fi
if [[ -n $NOTIFICATION_IMAGE ]]; then
  NOTIFICATION_REPLICAS=0 deploy_stack_file "$ops/stack/notification.yml"
fi
if [[ -n $MEDIA_IMAGE ]]; then
  MEDIA_REPLICAS=0 deploy_stack_file "$ops/stack/media.yml"
fi
stage_campus() {
  if ! secret_exists campus_export_store; then
    printf '%s' '{"endpoint":"https://export.example.invalid","region":"test","bucket":"test","accessKeyId":"test-only","secretAccessKey":"test-only"}' |
      docker secret create campus_export_store - >/dev/null
  fi
  provision_database campus
  verify_database_access campus
}
if [[ -n $CAMPUS_IMAGE ]]; then
  stage_campus
  CAMPUS_REPLICAS=0 deploy_stack_file "$ops/stack/campus.yml"
fi
stage_messaging() {
  if ! secret_exists messaging_export_store; then
    printf '%s' '{"endpoint":"https://export.example.invalid","region":"test","bucket":"test","accessKeyId":"test-only","secretAccessKey":"test-only"}' |
      docker secret create messaging_export_store - >/dev/null
  fi
  provision_database messaging
  verify_database_access messaging
}
if [[ -n $REALTIME_IMAGE ]]; then
  REALTIME_REPLICAS=0 deploy_stack_file "$ops/stack/realtime.yml"
fi
if [[ -n $MESSAGING_IMAGE ]]; then
  stage_messaging
  MESSAGING_REPLICAS=0 deploy_stack_file "$ops/stack/messaging.yml"
fi
agent bootstrap-schema v0.0.1
deploy_stack_file "$ops/stack/docker-stack.yml"
wait_healthy postgres nats valkey alloy caddy sample settings identity gateway web
if [[ -n $CONTENT_IMAGE ]]; then
  deploy_stack_file "$ops/stack/content.yml"
  wait_healthy content
else
  candidate_content=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("content", ""))')
  if [[ -n $candidate_content ]]; then
    CONTENT_IMAGE="$candidate_content" CONTENT_REPLICAS=0 deploy_stack_file "$ops/stack/content.yml"
  fi
fi
if [[ -n $COMMUNITY_IMAGE ]]; then
  deploy_stack_file "$ops/stack/community.yml"
  wait_healthy community
fi
if [[ -n $MODERATION_IMAGE ]]; then
  deploy_stack_file "$ops/stack/moderation.yml"
  wait_healthy moderation
fi
if [[ -n $NOTIFICATION_IMAGE ]]; then
  deploy_stack_file "$ops/stack/notification.yml"
  wait_healthy notification
fi
if [[ -n $MEDIA_IMAGE ]]; then
  deploy_stack_file "$ops/stack/media.yml"
  wait_healthy media
  wait_healthy media-worker
else
  candidate_media=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("media", ""))')
  if [[ -n $candidate_media ]]; then
    agent provision-media-schema v0.0.5 --media-profile m
    MEDIA_IMAGE="$candidate_media" deploy_stack_file "$ops/stack/media.yml"
    wait_healthy media
    wait_healthy media-worker
  fi
fi
if [[ -n $CAMPUS_IMAGE ]]; then
  deploy_stack_file "$ops/stack/campus.yml"
  wait_healthy campus
fi
# Seed kiểm tra mọi image của bản nền, nên bật Realtime và Messaging trước khi seed.
if [[ -n $REALTIME_IMAGE ]]; then
  deploy_stack_file "$ops/stack/realtime.yml"
  wait_healthy realtime
fi
if [[ -n $MESSAGING_IMAGE ]]; then
  deploy_stack_file "$ops/stack/messaging.yml"
  wait_healthy messaging
fi
agent seed v0.0.1
agent seed v0.0.1
if [[ -z $CAMPUS_IMAGE ]]; then
  candidate_campus=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("campus", ""))')
  if [[ -n $candidate_campus ]]; then
    stage_campus
    agent provision-campus-schema v0.0.5 --campus-profile m
    CAMPUS_IMAGE="$candidate_campus" deploy_stack_file "$ops/stack/campus.yml"
    wait_healthy campus
  fi
fi
if [[ -z $COMMUNITY_IMAGE ]]; then
  candidate_community=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("community", ""))')
  if [[ -n $candidate_community ]]; then
    agent provision-community-schema v0.0.5 --community-profile m
    COMMUNITY_IMAGE="$candidate_community" deploy_stack_file "$ops/stack/community.yml"
    wait_healthy community
  fi
fi
if [[ -z $MODERATION_IMAGE ]]; then
  candidate_moderation=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("moderation", ""))')
  if [[ -n $candidate_moderation ]]; then
    agent provision-moderation-schema v0.0.5 --moderation-profile m
    MODERATION_IMAGE="$candidate_moderation" deploy_stack_file "$ops/stack/moderation.yml"
    wait_healthy moderation
  fi
fi
if [[ -z $NOTIFICATION_IMAGE ]]; then
  candidate_notification=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("notification", ""))')
  if [[ -n $candidate_notification ]]; then
    agent provision-notification-schema v0.0.5 --notification-profile m
    NOTIFICATION_IMAGE="$candidate_notification" deploy_stack_file "$ops/stack/notification.yml"
    wait_healthy notification
  fi
fi
if [[ -z $MESSAGING_IMAGE ]]; then
  candidate_messaging=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("messaging", ""))')
  if [[ -n $candidate_messaging ]]; then
    stage_messaging
    agent provision-messaging-schema v0.0.5 --messaging-profile m
    MESSAGING_IMAGE="$candidate_messaging" deploy_stack_file "$ops/stack/messaging.yml"
    wait_healthy messaging
  fi
fi
# Realtime không có database; giống provision-realtime, tạo service với 0 replica để agent rollout.
if [[ -z $REALTIME_IMAGE ]]; then
  candidate_realtime=$(agent verify v0.0.5 | python3 -c 'import json,sys; print(json.load(sys.stdin)["images"].get("realtime", ""))')
  if [[ -n $candidate_realtime ]]; then
    REALTIME_IMAGE="$candidate_realtime" REALTIME_REPLICAS=0 deploy_stack_file "$ops/stack/realtime.yml"
  fi
fi

# Exercise the current P0 write path through PostgreSQL, outbox and JetStream.
record=01900000-0000-7000-8000-000000000002
docker exec "$(task_container sample)" node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const token = readFileSync("/run/secrets/operator_token", "utf8").trim();
  const response = await fetch("http://127.0.0.1:3000/internal/v1/records/" + process.argv[1], {
    method: "PUT",
    headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
    body: JSON.stringify({label: "staging fixture"}),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) process.exitCode = 1;
' "$record"
deadline=$((SECONDS + 30))
until [[ $(docker exec -u postgres "$(task_container postgres)" psql -XAtqw -d sample \
    -c "SELECT label FROM record_projection WHERE id = '$record'") == 'staging fixture' ]]; do
  (( SECONDS < deadline )) || fail 'P0 record was not projected through JetStream.'
  sleep 1
done

expect_refusal 'schema mismatch' deploy v0.0.2
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_sample)" = "$SAMPLE_IMAGE"

# The candidate's original tag was actually overwritten on GHCR by release-images.
read -r alias overwritten < <(python3 -c '
import json, sys
data = json.load(open(sys.argv[1]))
print(data["probe_alias"], data["probe_image"])
' "$selection")
docker pull "$alias" >/dev/null
docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$alias" | grep -Fx "$overwritten"
# Kiểm tra sửa lệch env trên service nền. NODE_OPTIONS có thể bỏ trong lúc thử
# mà service vẫn khởi động. Runner không có SSH Tailscale nên gọi đúng lõi Python
# sau khi agent đã xác minh chữ ký; wrapper production giữ yêu cầu SSH và flock.
agent verify v0.0.5 >/dev/null
touch "$work/upgrade-bootstrap.env"
docker service update --detach=false --env-rm NODE_OPTIONS ltt_sample >/dev/null
upgrade_core=(python3 -B "$here/upgrade_core.py"
  --stack "$ops/stack/docker-stack.yml" --stack "$ops/stack/content.yml"
  --bootstrap "$work/upgrade-bootstrap.env")
if upgrade_log=$("${upgrade_core[@]}" --check 2>&1); then
  fail 'upgrade-core chưa phát hiện NODE_OPTIONS bị thiếu trên Sample.'
fi
grep -F 'sample: thiếu env NODE_OPTIONS.' <<< "$upgrade_log" >/dev/null ||
  fail 'upgrade-core từ chối vì nguyên nhân khác thiếu NODE_OPTIONS.'
"${upgrade_core[@]}"
"${upgrade_core[@]}" --check
docker run -d --name ltt-staging-availability --network ltt_data "$SAMPLE_IMAGE" \
  node --input-type=module -e '
    import { setTimeout } from "node:timers/promises";
    for (;;) {
      for (const name of ["sample", "settings"]) {
        const response = await fetch("http://" + name + ":3000/health/ready",
          {signal: AbortSignal.timeout(3000)});
        if (!response.ok) throw new Error(name + " health returned " + response.status);
        await response.arrayBuffer();
      }
      await setTimeout(250);
    }
  ' >/dev/null
agent deploy v0.0.5
docker service inspect -f '{{range .Spec.TaskTemplate.ContainerSpec.Env}}{{println .}}{{end}}' ltt_gateway |
  grep -Fx 'REVOCATION_DURABLE=gateway-revocations-b' >/dev/null
# Caddy separates edge web traffic from the authenticated Tunnel path.
docker exec "$(task_container gateway)" node --input-type=module -e '
  import assert from "node:assert/strict";
  for (const host of ["gateway", "identity"]) {
    for (const probe of ["live", "ready"]) {
      const response = await fetch("http://" + host + ":3000/health/" + probe, {signal: AbortSignal.timeout(5000)});
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {ok: true});
    }
  }
'
docker exec "$(task_container web)" node --input-type=module -e '
  import assert from "node:assert/strict";
  const get = (url) => fetch(url, {signal: AbortSignal.timeout(5000)});
  const caddy = "http://caddy:8080";
  const web = "http://web:3000";
  const denied = await fetch(caddy + "/api/v1/auth/login", {method: "POST", headers: {"cf-connecting-ip": "192.0.2.7"}});
  assert.equal(denied.status, 403);
  const health = await get(caddy + "/healthz");
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "");
  const ready = await get(caddy + "/health/ready");
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), {ok: true});
  const page = await get(caddy);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /^text\/html/);
  const asset = (await page.text()).match(/href="(\/_next\/static\/[^"]+\.css)"/)?.[1];
  assert.ok(asset, "Expected a stylesheet in the web page");
  assert.equal((await get(caddy + asset)).status, 200);
  const internal = "/internal/v1/staging-probe";
  const missing = await get(caddy + internal);
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("content-type"), (await get(web + internal)).headers.get("content-type"));
'
auth_smoke() {
  docker run --rm -i --network ltt_tunnel "$IDENTITY_IMAGE" node --input-type=module - < "$here/staging-auth.mjs"
}
auth_smoke
if [[ -n ${candidate_content:-$CONTENT_IMAGE} ]]; then
  wait_healthy content
  docker run --rm -i --network ltt_tunnel "$IDENTITY_IMAGE" node --input-type=module - p1 < "$here/staging-auth.mjs"
fi
if [[ -n ${candidate_community:-$COMMUNITY_IMAGE} ]]; then
  wait_healthy community
  community_memory() {
    local pid path
    pid=$(docker inspect --format '{{.State.Pid}}' "$(task_container community)")
    path=$(sed -n 's/^0:://p' "/proc/$pid/cgroup")
    printf 'community %s: current %s, peak %s\n' "$1" \
      "$(<"/sys/fs/cgroup$path/memory.current")" "$(<"/sys/fs/cgroup$path/memory.peak")" >&2
  }
  # seed-cli chạy chung cgroup với Community: giới hạn heap để không đẩy service chạm trần RAM.
  community_seed() {
    docker exec -e NODE_OPTIONS=--max-old-space-size=48 "$(task_container community)" node dist/seed-cli.js \
      --school-name 'Trường staging' --school-handle staging_school --confession-handle staging_cfs
  }
  community_memory 'before seed'
  [[ $(community_seed) == 'Đã tạo: 5, đã có: 0.' ]]
  [[ $(community_seed) == 'Đã tạo: 0, đã có: 5.' ]]
  community_memory 'after seed'
fi
docker run --rm --network ltt_data --mount "type=bind,src=$here/staging-k6.js,dst=/staging-k6.js,readonly" \
  grafana/k6:1.4.2 run /staging-k6.js
python3 -B "$here/staging.py" check "$selection" "$ops/env/profile-m.env"
agent rollback
if [[ -n ${candidate_content:-} ]]; then
  test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_content)" = 0
fi
if [[ -n ${candidate_community:-} ]]; then
  test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_community)" = 0
fi
if [[ -n ${candidate_moderation:-} ]]; then
  test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_moderation)" = 0
fi
if [[ -n ${candidate_campus:-} ]]; then
  test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_campus)" = 0
fi
if [[ -n ${candidate_notification:-} ]]; then
  test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' ltt_notification)" = 0
fi
docker service inspect -f '{{range .Spec.TaskTemplate.ContainerSpec.Env}}{{println .}}{{end}}' ltt_gateway |
  grep -Fx 'REVOCATION_DURABLE=gateway-revocations-a' >/dev/null
auth_smoke
if [[ $(docker inspect -f '{{.State.Running}}' ltt-staging-availability) != true ]]; then
  docker logs ltt-staging-availability
  fail 'An application stopped serving during rollout or rollback.'
fi
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_sample)" = "$SAMPLE_IMAGE"
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_settings)" = "$SETTINGS_IMAGE"
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_identity)" = "$IDENTITY_IMAGE"
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_gateway)" = "$GATEWAY_IMAGE"
test "$(docker service inspect -f '{{.Spec.TaskTemplate.ContainerSpec.Image}}' ltt_web)" = "$WEB_IMAGE"
if [[ -n ${candidate_media:-} ]]; then
  for service in media media-worker; do
    test "$(docker service inspect -f '{{.Spec.Mode.Replicated.Replicas}}' "ltt_$service")" = 0
  done
fi
