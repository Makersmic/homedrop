#!/bin/bash
# The one thing that needs your password. Run:   sudo ./server/setup-network.sh
#  1. opens the firewall for your home network (ports 80 and 8080 only)
#  2. lets the HomeDrop service use port 80, so the address is simply http://homedrop.local/
#  3. restarts HomeDrop on port 80
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo:  sudo $0"; exit 1; }
USER_NAME="${SUDO_USER:?run it with sudo from your own login}"
SUBNET="${1:-$(ip -4 route | awk '/proto kernel/ && /scope link/ && $3 !~ /docker|br-|tailscale|veth|virbr/ {print $1; exit}')}"
[ -n "$SUBNET" ] || { echo "Could not work out your home network. Run:  sudo $0 192.168.1.0/24   (use your own range)"; exit 1; }
echo "Home network: $SUBNET"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if command -v ufw >/dev/null; then
  ufw allow from "$SUBNET" to any port 80 proto tcp
  ufw allow from "$SUBNET" to any port 8080 proto tcp
fi
echo "net.ipv4.ip_unprivileged_port_start=80" > /etc/sysctl.d/99-homedrop.conf
sysctl -q -p /etc/sysctl.d/99-homedrop.conf
UID_N=$(id -u "$USER_NAME")
sudo -u "$USER_NAME" env XDG_RUNTIME_DIR="/run/user/$UID_N" "$ROOT/server/install-home-server.sh" 80
echo
echo "Done. Open http://homedrop.local/ on a phone on the same Wi-Fi."
