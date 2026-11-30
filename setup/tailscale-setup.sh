#!/bin/bash
# Connect this computer's HomeDrop to your family's private network (Tailscale), as hands-off as possible.
#   ./setup/tailscale-setup.sh                         first computer: prints ONE login link to open
#   ./setup/tailscale-setup.sh --authkey tskey-...     a relative's computer: no login at all (key from the owner)
# Options: --port 8080 (HomeDrop's port)  --name homedrop-grandma (this machine's name on the network)  --dry-run (show, do nothing)
# It: installs Tailscale, starts it, joins the network, lets HomeDrop read its status, opens HomeDrop's port ONLY on the
# Tailscale interface, then sets this home's address in HomeDrop. Needs sudo for the system steps.
set -uo pipefail
PORT=8080; NAME=""; KEY="${TS_AUTHKEY:-}"; DRY=0
while [ $# -gt 0 ]; do case "$1" in
  --port) PORT="$2"; shift 2 ;; --name) NAME="$2"; shift 2 ;; --authkey) KEY="$2"; shift 2 ;; --dry-run) DRY=1; shift ;;
  -h|--help) sed -n 2,9p "$0"; exit 0 ;; *) echo "Unknown option $1 (try --help)"; exit 1 ;; esac; done
[[ "$PORT" =~ ^[0-9]+$ ]] || { echo "--port must be a number"; exit 1; }
[ -n "$NAME" ] || NAME="homedrop-$(hostname -s | tr -c 'a-zA-Z0-9\n' '-' | tr 'A-Z' 'a-z')"
[[ "$NAME" =~ ^[a-z0-9-]{1,40}$ ]] || { echo "--name may only use lowercase letters, digits and dashes"; exit 1; }
run() { echo "  \$ $*" | sed 's/tskey-[A-Za-z0-9-]*/tskey-…/'; [ $DRY -eq 1 ] || "$@"; }
step() { echo; echo "== $* =="; }

step "1. Tailscale program"
if command -v tailscale >/dev/null; then echo "  already installed ($(tailscale version 2>/dev/null | head -1))"
elif command -v pacman >/dev/null; then run sudo pacman -S --needed --noconfirm tailscale
elif command -v apt-get >/dev/null || command -v dnf >/dev/null; then
  echo "  Using Tailscale's official installer (https://tailscale.com/install.sh)."; [ $DRY -eq 1 ] && echo "  \$ curl -fsSL https://tailscale.com/install.sh | sh" || { curl -fsSL https://tailscale.com/install.sh | sh; }
else echo "  Install Tailscale yourself (https://tailscale.com/download), then run this again."; exit 1; fi

step "2. Start the Tailscale service"
run sudo systemctl enable --now tailscaled

step "3. Join the family network"
ARGS=(up --operator="$USER" --hostname="$NAME")
[ -n "$KEY" ] && ARGS+=(--authkey="$KEY")
if [ -z "$KEY" ]; then echo "  No key given: Tailscale will print ONE link below. Open it in a browser and sign in."; fi
run sudo tailscale "${ARGS[@]}"
if [ $DRY -eq 0 ]; then
  for _ in $(seq 20); do [ "$(tailscale status --json 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin).get("BackendState",""))' 2>/dev/null)" = Running ] && break; sleep 1; done
fi

step "4. Let family homes in (only on the Tailscale side)"
if command -v ufw >/dev/null && sudo -n true 2>/dev/null || [ $DRY -eq 1 ]; then
  if [ $DRY -eq 1 ] || sudo ufw status 2>/dev/null | grep -q "Status: active"; then run sudo ufw allow in on tailscale0 to any port "$PORT" proto tcp comment 'HomeDrop family circle'; else echo "  firewall is off: nothing to open"; fi
else echo "  no firewall found (or no sudo): nothing to open"; fi
echo "  (HomeDrop only answers family homes' /circle/v1/ requests on that side; everything else is refused.)"

step "5. Tell HomeDrop this home's address"
if [ $DRY -eq 1 ]; then echo "  would read this machine's name from Tailscale and call /api/circle {seturl}"; echo; echo "Dry run finished: nothing was changed."; exit 0; fi
DNS="$(tailscale status --json | python3 -c 'import sys,json;print(json.load(sys.stdin).get("Self",{}).get("DNSName","").rstrip("."))')"
[ -n "$DNS" ] || { echo "  Tailscale is not connected yet. Finish the sign-in, then run this script again."; exit 1; }
URL="http://$DNS"; [ "$PORT" = 80 ] || URL="$URL:$PORT"
echo "  this home's address: $URL"
R="$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-Requested-With: setup' ${HOMEDROP_PIN:+-H "X-Pin: $HOMEDROP_PIN"} -H 'Content-Type: application/json' --data "{\"action\":\"seturl\",\"url\":\"$URL\"}" "http://127.0.0.1:$PORT/api/circle")"
case "$R" in 200) echo "  saved in HomeDrop." ;; 401) echo "  HomeDrop has a PIN: open the Family tab and press 'Use this address'  (or run again with HOMEDROP_PIN=yourpin)." ;; *) echo "  HomeDrop did not answer on port $PORT (code $R). Open the Family tab and press 'Use this address'." ;; esac
echo; echo "Done. Next: open HomeDrop > Family, give this home a name, and add a home."
