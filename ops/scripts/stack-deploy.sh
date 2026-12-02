#!/usr/bin/env bash

deploy_stack_file() {
  local stack=$1 rendered
  rendered=$(docker stack config -c "$stack") || return
  if grep -Eq '^[[:space:]]*ports:' <<< "$rendered"; then
    fail 'Stack configuration publishes ports.'
  fi
  docker stack deploy --resolve-image never --with-registry-auth -c "$stack" ltt >/dev/null
}
