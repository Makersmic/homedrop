#!/bin/bash
# Set HomeDrop up to run in the background on THIS computer (no sudo needed), starting at login/boot.
#   ./server/install-home-server.sh [port] [data-folder]
# Also announces the name homedrop.local. Port 80 needs `sudo ./server/setup-network.sh` once; until then it uses 8080.
set -euo pipefail
DEFAULT_PORT=8080; [ "$(cat /proc/sys/net/ipv4/ip_unprivileged_port_start 2>/dev/null || echo 1024)" -le 80 ] && DEFAULT_PORT=80
PORT="${1:-$DEFAULT_PORT}"; DATA="${2:-$HOME/homedrop-data}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
bash "$ROOT/tests/run.sh" >/dev/null || { echo "Tests failed: run tests/run.sh to see why."; exit 1; }
mkdir -p "$HOME/.config/systemd/user" "$DATA"
# the Project Map shows the data in gantt/data.js (yours, not in git); start from the sample the first time
[ -f "$ROOT/gantt/data.js" ] || { [ -f "$ROOT/gantt/data.example.js" ] && cp "$ROOT/gantt/data.example.js" "$ROOT/gantt/data.js" && echo "Created gantt/data.js from the sample: edit it to describe your own projects."; }
cat > "$HOME/.config/systemd/user/homedrop.service" <<UNIT
[Unit]
Description=HomeDrop home file drop and family board
After=network-online.target

[Service]
ExecStart=/usr/bin/python3 $ROOT/server/homedrop-server.py --port $PORT --host 0.0.0.0 --data $DATA
Restart=always
RestartSec=3
# the server is a normal user process: it cannot touch anything outside your home folder
ProtectSystem=strict
ReadWritePaths=$DATA $ROOT
PrivateTmp=yes
NoNewPrivileges=yes

[Install]
WantedBy=default.target
UNIT
cat > "$HOME/.config/systemd/user/homedrop-mdns.service" <<UNIT
[Unit]
Description=Announce homedrop.local for HomeDrop
After=network-online.target avahi-daemon.service

[Service]
ExecStart=$ROOT/server/homedrop-mdns homedrop.local
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
UNIT
if [ -f "$ROOT/gantt/serve.py" ]; then   # the Project Map's own small server (loopback only); HomeDrop shows it at /gantt/
cat > "$HOME/.config/systemd/user/projectmap.service" <<UNIT
[Unit]
Description=Project Map (Gantt chart) server for HomeDrop

[Service]
ExecStart=/usr/bin/python3 $ROOT/gantt/serve.py --host 127.0.0.1 --port 8077
Restart=always
RestartSec=3

[Install]
WantedBy=default.target
UNIT
fi
# nightly rolling 7-day copy of the calendar, lists, notes and theme (appdata), kept in <data>/backups
cat > "$HOME/.config/systemd/user/homedrop-backup.service" <<UNIT
[Unit]
Description=HomeDrop nightly copy of calendar, lists, notes and theme

[Service]
Type=oneshot
ExecStart=/bin/bash -c 'mkdir -p "$DATA/backups" && tar -cf - -C "$DATA" appdata | gzip > "$DATA/backups/appdata-\$(date +%%a).tgz"'
UNIT
cat > "$HOME/.config/systemd/user/homedrop-backup.timer" <<UNIT
[Unit]
Description=HomeDrop nightly backup

[Timer]
OnCalendar=*-*-* 03:45:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now homedrop-backup.timer
[ -f "$HOME/.config/systemd/user/projectmap.service" ] && systemctl --user enable projectmap.service && systemctl --user restart projectmap.service
if command -v avahi-publish >/dev/null; then
  systemctl --user enable homedrop-mdns.service
  systemctl --user restart homedrop-mdns.service
else
  echo "Note: avahi-publish not found, so the name homedrop.local is not announced. Install avahi (avahi-utils) and run this again, or use the address instead."
fi
systemctl --user enable homedrop.service
systemctl --user restart homedrop.service
loginctl enable-linger "$USER" 2>/dev/null && echo "Starts at boot (linger on)." || echo "Note: could not enable linger; it starts when you log in."
for _ in $(seq 20); do curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null && ok=1 && break; sleep 0.5; done
[ "${ok:-}" = 1 ] && echo "HomeDrop is running: http://localhost:$PORT/" || { echo "Not answering; see: journalctl --user -u homedrop"; exit 1; }
ip -4 -o addr show scope global | awk -v p="$PORT" '{split($4,a,"/"); print "From a phone on your Wi-Fi: http://" a[1] ":" p "/"}'
[ "$PORT" = 80 ] && U="http://homedrop.local/" || U="http://homedrop.local:$PORT/"
echo "Name: $U   (the same page, by name)"
[ "$PORT" = 80 ] || echo "To drop the :$PORT and open the firewall, run once:  sudo ./server/setup-network.sh"
