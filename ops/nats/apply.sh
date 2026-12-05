#!/bin/sh
# shellcheck shell=busybox
set -euo pipefail

nats_cli() {
  nats --server nats://nats:4222 --nkey /tmp/bootstrap/nats_admin --timeout 5s "$@"
}

for config in /tmp/bootstrap/streams/*.json; do
  name=$(jq -er .name "$config")
  action=CREATE
  current=$(nats_cli request --raw "\$JS.API.STREAM.INFO.$name" '{}')
  if printf '%s\n' "$current" | jq -e '.error == null' >/dev/null; then
    if printf '%s\n' "$current" | jq -e --slurpfile wanted "$config" '
      .config as $actual | $wanted[0] | to_entries | all(.value == $actual[.key])
    ' >/dev/null; then
      continue
    fi
    action=UPDATE
  fi
  response=$(nats_cli request --raw "\$JS.API.STREAM.$action.$name" "$(cat "$config")")
  if ! printf '%s\n' "$response" | jq -e --arg name "$name" '.error == null and .config.name == $name' >/dev/null; then
    printf 'JetStream rejected configuration for %s\n' "$name" >&2
    exit 1
  fi
done
for config in /tmp/bootstrap/consumers/*.json; do
  name=$(jq -er .name "$config")
  # API create-or-update giữ nguyên vị trí đọc khi cấu hình giống nhau.
  request=$(jq -c '{stream_name: "EVENTS", config: .}' "$config")
  response=$(nats_cli request --raw "\$JS.API.CONSUMER.CREATE.EVENTS.$name" "$request")
  if ! printf '%s\n' "$response" | jq -e --arg name "$name" '.error == null and .name == $name' >/dev/null; then
    printf 'JetStream rejected configuration for %s\n' "$name" >&2
    exit 1
  fi
done
