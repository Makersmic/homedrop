#!/bin/bash
# Run on your DESKTOP: push app updates to a router that is already running HomeDrop.
#   ./setup/deploy.sh <router-ip>
# (A freshly flashed image already contains the app; use this after you change the code.)
# Runs the tests first and refuses to deploy if anything fails. Uses tar over ssh because the
# router's SSH server (dropbear 2017) has no sftp.
set -euo pipefail
host="${1:?usage: $0 <router-ip>}"
cd "$(dirname "$0")/.."
bash tests/run.sh
# very old SSH server: allow the legacy algorithms it speaks (harmless on a home LAN)
SSH=(ssh -o HostKeyAlgorithms=+ssh-rsa -o KexAlgorithms=+diffie-hellman-group14-sha1 "root@$host")
echo "Deploying to root@$host ..."
tar -C www -cf - . | "${SSH[@]}" 'tar -C /www -xf - && chmod +x /www/cgi-bin/api
  ln -sfn /mnt/data/share /www/files; ln -sfn /mnt/data/photos /www/photos; ln -sfn /mnt/data/thumbs /www/thumbs'
echo "Done. Open http://$host/"
