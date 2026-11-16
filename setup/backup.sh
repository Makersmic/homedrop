#!/bin/bash
# Run on your DESKTOP. Pulls a dated snapshot of everything important off the router:
#   shared files, recipe photos, calendar/lists/notes data, and the router's own settings.
# Uses rsync with hard-links when available (cheap daily snapshots); otherwise tar over ssh.
#   ./setup/backup.sh <router-ip> [dest-dir]      e.g. ./setup/backup.sh 192.168.1.50 ~/homedrop-backups
# Run it from cron or a systemd timer for set-and-forget (see OPERATIONS.md).
set -euo pipefail
host="${1:?usage: $0 <router-ip> [dest-dir]}"
dest="${2:-$HOME/homedrop-backups}"
keep="${KEEP:-14}"
stamp="$(date +%F-%H%M)"
snap="$dest/$stamp"
# the router's SSH server is very old: allow the legacy algorithms it speaks
ssh_opts=(-o BatchMode=yes -o ConnectTimeout=8 -o HostKeyAlgorithms=+ssh-rsa -o KexAlgorithms=+diffie-hellman-group14-sha1)
mkdir -p "$snap"
echo "Backing up root@$host -> $snap"

if command -v rsync >/dev/null && ssh "${ssh_opts[@]}" "root@$host" 'command -v rsync' >/dev/null 2>&1; then
  for d in appdata photos share thumbs; do
    mkdir -p "$snap/$d"
    ld=(); [ -d "$dest/latest/$d" ] && ld=(--link-dest="$(readlink -f "$dest/latest")/$d")
    rsync -a ${ld[@]+"${ld[@]}"} -e "ssh ${ssh_opts[*]}" "root@$host:/mnt/data/$d/" "$snap/$d/"
  done
else
  echo "(rsync not available on both ends; using tar over ssh, a full copy each time)"
  ssh "${ssh_opts[@]}" "root@$host" 'tar -C /mnt/data -cf - appdata photos share thumbs' | tar -C "$snap" -xf -
fi

# the router's own settings (Wi-Fi, network, hostname...) so a replacement box can be restored quickly
ssh "${ssh_opts[@]}" "root@$host" 'sysupgrade -b /tmp/cfg.tgz >/dev/null 2>&1 && cat /tmp/cfg.tgz && rm -f /tmp/cfg.tgz' > "$snap/router-config.tgz" || { echo "(could not save router config)"; rm -f "$snap/router-config.tgz"; }

ln -sfn "$stamp" "$dest/latest"
# keep only the newest $keep snapshots
ls -1d "$dest"/20??-??-??-???? 2>/dev/null | sort | head -n -"$keep" | while read -r old; do rm -rf -- "$old"; done
echo "Done: $(du -sh "$snap" | cut -f1) in $snap  (kept up to $keep snapshots)"
