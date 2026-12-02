#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$*" >&2; exit 1; }

require_root() {
  [[ $EUID -eq 0 ]] || fail 'Run as root via sudo from your administrator session.'
}

require_tailnet_ssh() {
  local client client_port server server_port
  read -r client client_port server server_port <<< "${SSH_CONNECTION:-}"
  [[ -n $client && -n $client_port && -n $server && $server_port == 22 &&
     -n ${SUDO_USER:-} && $SUDO_USER != root ]] ||
    fail 'Reconnect to port 22 over Tailscale as the administrator. Preserve SSH_CONNECTION with sudo --preserve-env=SSH_CONNECTION.'
  if ! { tailscale ip -4 || true; tailscale ip -6 || true; } | grep -Fx "$server" >/dev/null; then
    fail 'Reconnect to the Tailscale IP of this server before closing public SSH.'
  fi
  tailscale whois "$client" >/dev/null 2>&1 ||
    fail 'The SSH client address must belong to this tailnet.'
  ss -Htn state established "( sport = :22 and dst $client and dport = :$client_port )" | grep -q . ||
    fail 'No matching established SSH session was found.'
}
