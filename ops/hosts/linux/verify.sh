#!/usr/bin/env bash
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=ops/hosts/linux/common.sh
source "$here/common.sh"
require_root
require_tailnet_ssh

for unit in docker tailscaled chrony ltt-security-reboot.timer; do
  systemctl is-active --quiet "$unit" || fail "Unit is inactive: $unit"
done
docker compose version >/dev/null
docker buildx version >/dev/null
[[ $(docker info --format '{{.Swarm.LocalNodeState}}/{{.Swarm.ControlAvailable}}/{{.Swarm.Nodes}}') == active/true/1 ]] ||
  fail 'Expected a single-node Swarm manager.'
[[ $(docker node inspect self --format '{{.Status.Addr}}') == "$(tailscale ip -4)" ]] ||
  fail 'The Swarm manager address must be on Tailscale.'
[[ $(docker info --format '{{.LoggingDriver}}') == local ]] || fail 'Expected Docker local logging.'
[[ $(systemctl show -p LimitNOFILE --value docker.service) -ge 65536 ]] || fail 'Docker NOFILE limit too low.'

read -r client _ server _ <<< "$SSH_CONNECTION"
sshd_effective=$(sshd -T -C "user=$SUDO_USER,host=$client,addr=$client,laddr=$server,lport=22")
for setting in 'permitrootlogin no' 'passwordauthentication no' 'kbdinteractiveauthentication no' 'authenticationmethods publickey'; do
  grep -Fxq "$setting" <<< "$sshd_effective" || fail "Missing effective SSH setting: $setting"
done
LC_ALL=C ufw status verbose | grep -Fq 'Default: deny (incoming), allow (outgoing), deny (routed)' ||
  fail 'UFW must be active with deny inbound and routed.'
ufw_rules=$(LC_ALL=C ufw status)
grep -Eq '^22/tcp on tailscale0[[:space:]]+ALLOW' <<< "$ufw_rules" || fail 'Missing Tailscale SSH allow rule.'
if awk '
  {
    sub(/[[:space:]]+#.*$/, "")
    if (match($0, /[[:space:]]+(ALLOW|LIMIT)([[:space:]]+(IN|OUT|FWD))?[[:space:]]+/)) {
      target=substr($0, 1, RSTART - 1)
      action=substr($0, RSTART, RLENGTH)
      if (target !~ / on tailscale0( \(v6\))?$/ || action ~ / (OUT|FWD) /) found=1
    }
  }
  END {exit !found}' <<< "$ufw_rules"; then
  fail 'Remove UFW allow or limit rules outside tailscale0.'
fi
while IFS= read -r service; do
  [[ -z $service || $(docker service inspect "$service" --format '{{json .Endpoint.Ports}}') =~ ^(null|\[\])$ ]] ||
    fail 'A Swarm service publishes a port.'
done < <(docker service ls -q)
if docker ps --format '{{.Ports}}' | grep -- '->' >/dev/null; then
  fail 'A container publishes a port.'
fi
[[ $(timedatectl show -p Timezone --value) == UTC ]] || fail 'Host timezone must be UTC.'
chronyc waitsync 10 0 0 1 >/dev/null || fail 'Chrony has not synchronized.'
swapon --noheadings --raw --output NAME | grep -Fxq /swapfile || fail 'The 2 GiB swap file must be active.'
[[ $(sysctl -n vm.swappiness) == 10 ]] || fail 'Expected vm.swappiness=10.'
printf '%s\n' 'Linux host verified.'
