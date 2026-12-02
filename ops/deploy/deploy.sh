#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
lock=${LTT_OPERATION_LOCK:-/var/lib/ltt/operation.lock}
# Open the existing inode without truncating it. Bootstrap and backup use this same file.
exec 9<>"$lock"
if ! flock -n 9; then
  printf 'Operation lock busy; waiting for the active deploy, backup or migration.\n' >&2
  flock 9
fi
exec python3 "$here/release.py" "$@"
