#!/bin/sh
# shellcheck shell=busybox
set -euo pipefail

nats_cli() {
  nats --server nats://nats:4222 --nkey /tmp/bootstrap/nats_admin --timeout 5s "$@"
}

for config in /tmp/bootstrap/streams/*.json; do
  name=$(jq -er .name "$config")
  action=CREATE
  if nats_cli stream info "$name" >/dev/null 2>&1; then
    action=UPDATE
  fi
  response=$(nats_cli request --raw "\$JS.API.STREAM.$action.$name" "$(cat "$config")")
  if ! printf '%s\n' "$response" | jq -e --arg name "$name" '.error == null and .config.name == $name' >/dev/null; then
    printf 'JetStream rejected configuration for %s\n' "$name" >&2
    exit 1
  fi
done
for config in /tmp/bootstrap/consumers/*.json; do
  nats_cli consumer add EVENTS --defaults --config "$config" >/dev/null
  nats_cli consumer info EVENTS "$(jq -er .name "$config")" >/dev/null
done
