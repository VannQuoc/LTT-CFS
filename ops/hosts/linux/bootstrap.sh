#!/usr/bin/env bash
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=ops/hosts/linux/common.sh
source "$here/common.sh"
require_root
admin=${1:?Usage: bootstrap.sh ADMIN PUBLIC_KEY_FILE [DOCKER_DISK_UUID]}
key=${2:?Specify an SSH public key file}
disk_uuid=${3:-}
[[ $admin =~ ^[a-z_][a-z0-9_-]*$ && $admin != root && -f $key ]] || fail 'Invalid administrator or public key path.'
ssh-keygen -lf "$key" >/dev/null || fail 'Invalid SSH public key.'
[[ $(awk 'NF {n++} END {print n+0}' "$key") == 1 ]] || fail 'Provide exactly one administrator public key.'

# shellcheck disable=SC1091
source /etc/os-release
[[ $ID == ubuntu && ( $VERSION_ID == 24.04 || $VERSION_ID == 26.04 ) ]] || fail 'Ubuntu Server 24.04 or 26.04 is required.'
case "$(systemd-detect-virt)" in
  kvm|vmware|xen|microsoft|qemu) ;;
  *) fail 'Use a supported full-virtualization VPS.' ;;
esac
[[ $(nproc) -ge 2 ]] || fail 'The VPS requires at least two CPUs.'
[[ $(awk '/^MemTotal:/ {print $2}' /proc/meminfo) -ge 3800000 ]] || fail 'The VPS requires at least 4 GB RAM.'
# Ngưỡng đĩa là tham số của hồ sơ máy (ops/env/profile-*.env), không để cứng ở đây.
profile=${LTT_PROFILE:-m}
[[ $profile == m || $profile == l ]] || fail 'Set LTT_PROFILE to m or l.'
min_disk_gb=$(sed -n 's/^HOST_MIN_DISK_GB=\([0-9][0-9]*\)$/\1/p' "$here/../../env/profile-$profile.env")
[[ -n $min_disk_gb ]] || fail "HOST_MIN_DISK_GB is missing from profile-$profile.env."
[[ $(df -B1G --output=size / | tail -n 1 | tr -d ' ') -ge $min_disk_gb ]] ||
  fail "The root filesystem must be an SSD of at least $min_disk_gb GB for profile $profile."
export DEBIAN_FRONTEND=noninteractive

if ! id "$admin" >/dev/null 2>&1; then
  adduser --disabled-password --gecos '' "$admin"
  printf 'Set a local sudo password for %s with passwd before reconnecting.\n' "$admin"
fi
usermod -aG sudo "$admin"
admin_home=$(getent passwd "$admin" | cut -d: -f6)
admin_group=$(id -gn "$admin")
install -d -m 0700 -o "$admin" -g "$admin_group" "$admin_home/.ssh"
authorized="$admin_home/.ssh/authorized_keys"
[[ ! -L $authorized ]] || fail 'Replace the authorized_keys symlink before bootstrap.'
touch "$authorized"
pubkey=$(<"$key")
grep -Fxq "$pubkey" "$authorized" || printf '\n%s\n' "$pubkey" >> "$authorized"
chown "$admin:$admin_group" "$authorized"
chmod 0600 "$authorized"

if [[ -n $disk_uuid ]]; then
  [[ $disk_uuid =~ ^[[:xdigit:]-]+$ ]] || fail 'Specify the UUID of a preformatted ext4 data volume.'
  target=/var/lib/docker
  device=$(blkid -U "$disk_uuid")
  [[ $(blkid -s TYPE -o value "$device") == ext4 ]] || fail 'The data volume must already be formatted ext4.'
  if mountpoint -q "$target"; then
    [[ $(findmnt -n -o UUID --mountpoint "$target") == "$disk_uuid" ]] || fail 'A different data volume is mounted.'
  else
    first_entry=$(find "$target" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null || true)
    [[ -z $first_entry ]] || fail 'Docker data already exists. Mount the disk before installation or migrate it with the provider console.'
    if systemctl is-active --quiet docker; then systemctl stop docker.socket docker.service; fi
    install -d "$target"
    mount "$device" "$target"
  fi
  if ! awk -v source="UUID=$disk_uuid" '$1==source && $2=="/var/lib/docker" {ok=1} END {exit !ok}' /etc/fstab; then
    awk '$2=="/var/lib/docker" {found=1} END {exit found}' /etc/fstab || fail 'A different fstab entry already owns /var/lib/docker.'
    printf 'UUID=%s /var/lib/docker ext4 defaults 0 2\n' "$disk_uuid" >> /etc/fstab
  fi
fi

apt-get update
apt-get install -y ca-certificates curl ufw unattended-upgrades chrony
if ! grep -Eqs '^(deb[[:space:]].*|URIs:[[:space:]]+)https://download\.docker\.com/linux/ubuntu' \
  /etc/apt/sources.list /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod 0644 /etc/apt/keyrings/docker.asc
  arch=$(dpkg --print-architecture)
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $VERSION_CODENAME
Components: stable
Architectures: $arch
Signed-By: /etc/apt/keyrings/docker.asc
EOF
fi
[[ ! -x /snap/bin/docker ]] || fail 'Migrate or remove the Docker snap before bootstrap.'
conflicts=()
for pkg in docker.io docker-compose docker-compose-v2 docker-doc podman-docker containerd runc; do
  if dpkg-query -W -f='${db:Status-Status}' "$pkg" 2>/dev/null | grep -Fxq installed; then
    conflicts+=("$pkg")
  fi
done
if (( ${#conflicts[@]} )); then apt-get remove -y "${conflicts[@]}"; fi
apt-get update
apt-get install -y --no-upgrade docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

if ! command -v tailscale >/dev/null; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/$VERSION_CODENAME.noarmor.gpg" \
    -o /etc/apt/keyrings/tailscale.gpg
  printf 'deb [signed-by=/etc/apt/keyrings/tailscale.gpg] https://pkgs.tailscale.com/stable/ubuntu %s main\n' \
    "$VERSION_CODENAME" > /etc/apt/sources.list.d/tailscale.list
  apt-get update
  apt-get install -y tailscale
fi
systemctl enable --now tailscaled
if ! tail_ip=$(tailscale ip -4 2>/dev/null) || [[ -z $tail_ip ]]; then
  fail "Run 'sudo tailscale up' interactively, authenticate this VPS, and reconnect as $admin over its Tailscale IP. Public SSH rules are still in place."
fi
require_tailnet_ssh
[[ $SUDO_USER == "$admin" ]] || fail 'Reconnect as the specified administrator to verify its SSH key and sudo access.'

install -d /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/00-ltt.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
AuthenticationMethods publickey
PubkeyAuthentication yes
EOF
sshd -t
systemctl reload ssh.service

sed -i 's/^IPV6=.*/IPV6=yes/' /etc/default/ufw
ufw default deny incoming
ufw default deny routed
ufw default allow outgoing
ufw allow in on tailscale0 to any port 22 proto tcp
ufw --force enable
# Delete by descending rule number so IPv4 and IPv6 entries are both removed.
require_tailnet_ssh
ssh_rules=$(LC_ALL=C ufw status numbered | awk '
  /^\[[[:space:]]*[0-9]+\][[:space:]]+(22(\/tcp)?|OpenSSH)[[:space:]]+(\(v6\)[[:space:]]+)?(ALLOW|LIMIT)([[:space:]]+IN)?[[:space:]]+Anywhere([[:space:]]+\(v6\))?([[:space:]]+#.*)?[[:space:]]*$/ {
    sub(/^\[[[:space:]]*/, ""); sub(/\].*$/, ""); print
  }' | sort -nr)
while IFS= read -r rule; do
  [[ -z $rule ]] || ufw --force delete "$rule" >/dev/null
done <<< "$ssh_rules"

cat > /etc/apt/apt.conf.d/52-ltt-security <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Automatic-Reboot "false";
EOF
cat > /etc/systemd/system/ltt-security-reboot.service <<'EOF'
[Unit]
Description=Apply a pending security reboot during LTT maintenance
ConditionPathExists=/run/reboot-required
[Service]
Type=oneshot
ExecStart=/usr/bin/systemctl --no-block reboot
EOF
cat > /etc/systemd/system/ltt-security-reboot.timer <<'EOF'
[Unit]
Description=LTT weekly security maintenance (Sunday 03:00 ICT)
[Timer]
OnCalendar=Sun *-*-* 03:00:00 Asia/Ho_Chi_Minh
AccuracySec=1min
Persistent=false
[Install]
WantedBy=timers.target
EOF

timedatectl set-timezone UTC
systemctl enable --now chrony
swapfile=/swapfile
if [[ ! -e $swapfile ]]; then
  (
    temporary_swap=$(mktemp /swapfile.ltt.XXXXXX)
    trap 'rm -f -- "$temporary_swap"' EXIT
    dd if=/dev/zero of="$temporary_swap" bs=1M count=2048 status=none
    mkswap "$temporary_swap" >/dev/null
    mv -T -- "$temporary_swap" "$swapfile"
  )
fi
[[ $(stat -c %s "$swapfile") == 2147483648 ]] || fail '/swapfile exists with a size other than 2 GiB.'
[[ $(blkid -p -s TYPE -o value "$swapfile") == swap ]] || fail '/swapfile exists without a swap signature.'
chmod 0600 "$swapfile"
swapon --noheadings --raw --output NAME | grep -Fxq "$swapfile" || swapon "$swapfile"
awk '$1 == "/swapfile" && $3 == "swap" {found=1} END {exit !found}' /etc/fstab ||
  printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
cat > /etc/sysctl.d/90-ltt.conf <<'EOF'
vm.swappiness = 10
net.core.somaxconn = 4096
net.ipv4.ip_local_port_range = 15000 60999
EOF
sysctl -p /etc/sysctl.d/90-ltt.conf

install -d /etc/systemd/journald.conf.d /etc/systemd/system/docker.service.d /etc/docker
cat > /etc/systemd/journald.conf.d/90-ltt.conf <<'EOF'
[Journal]
SystemMaxUse=500M
RuntimeMaxUse=500M
EOF
systemctl restart systemd-journald
cat > /etc/systemd/system/docker.service.d/90-ltt.conf <<'EOF'
[Unit]
RequiresMountsFor=/var/lib/docker

[Service]
LimitNOFILE=65536
EOF
# Preserve unrelated daemon settings. Restart only when the running settings differ.
daemon_changed=$(python3 - <<'PY'
import json
from pathlib import Path

path = Path('/etc/docker/daemon.json')
config = json.loads(path.read_text()) if path.exists() else {}
if config.get('data-root', '/var/lib/docker') != '/var/lib/docker':
    raise SystemExit('Bootstrap requires the standard /var/lib/docker data directory.')
merged = {**config, 'log-driver': 'local',
          'log-opts': {**config.get('log-opts', {}), 'max-size': '10m', 'max-file': '3'},
          'default-ulimits': {**config.get('default-ulimits', {}), 'nofile': {
              'Name': 'nofile', 'Soft': 65536, 'Hard': 65536}}}
if merged != config:
    temp = path.with_suffix('.ltt-new')
    temp.write_text(json.dumps(merged, indent=2) + '\n')
    temp.chmod(0o600)
    temp.replace(path)
    print('yes')
PY
)


systemctl daemon-reload
systemctl enable --now ltt-security-reboot.timer apt-daily.timer apt-daily-upgrade.timer docker.service
docker_pid=$(systemctl show --property MainPID --value docker.service)
running_nofile=$(awk '/^Max open files/ {print $4}' "/proc/$docker_pid/limits")
if [[ $daemon_changed == yes || $(docker info --format '{{.LoggingDriver}}') != local || $running_nofile != 65536 ]]; then
  [[ -z $(docker ps -q) ]] || fail 'Docker must restart to apply daemon settings. Schedule a maintenance window and restart manually.'
  systemctl restart docker
fi
if [[ $(docker info --format '{{.Swarm.LocalNodeState}}') == inactive ]]; then
  docker swarm init --advertise-addr "$tail_ip" --listen-addr "$tail_ip:2377" --data-path-addr "$tail_ip" >/dev/null
fi
bash "$here/verify.sh"
