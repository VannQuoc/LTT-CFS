#!/usr/bin/env bash
set -euo pipefail
umask 077
action=${1:?Use start, mark, or finish.}
if [[ $action == start ]]; then date +%s; exit 0; fi
start=${2:?Pass the epoch recorded when the owner decided to replace the VPS.}
[[ $start =~ ^[0-9]{10}$ ]] || exit 2
now=$(date +%s)
(( now >= start )) || exit 2
elapsed=$((now - start))
stamp=$(date -u +%FT%TZ)
log=${3:?Pass the local report path.}
case "$action" in
  mark)
    milestone=${4:?Pass a milestone label.}
    printf '%s elapsed=%ss milestone=%s\n' "$stamp" "$elapsed" "$milestone" | tee -a "$log"
    ;;
  finish)
    here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
    # shellcheck source=ops/env/production.env
    source "$here/../env/production.env"
    [[ ${4:-} == p0-smoke-passed ]] || exit 2
    curl --fail --silent --show-error --max-time 15 "https://$PUBLIC_HOST/healthz" >/dev/null
    end=$(date +%s)
    elapsed=$((end - start))
    status=achieved
    if (( elapsed > 14400 )); then status=exceeded; fi
    printf '%s elapsed=%ss target=14400s rto=%s\n' "$(date -u +%FT%TZ)" "$elapsed" "$status" | tee -a "$log"
    [[ $status == achieved ]]
    ;;
  *) exit 2 ;;
esac
