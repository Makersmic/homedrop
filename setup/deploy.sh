#!/bin/bash
# Run on your DESKTOP: copy the web app to the router and fix permissions/links.
#   ./setup/deploy.sh <router-ip>
# Runs the test suite first and refuses to deploy if anything fails.
set -euo pipefail
host="${1:?usage: $0 <router-ip>}"
cd "$(dirname "$0")/.."
bash tests/run.sh
echo "Deploying to root@$host ..."
scp -O -r www/* "root@$host:/www/"
ssh "root@$host" 'chmod +x /www/cgi-bin/api
  mkdir -p /mnt/data/share /mnt/data/appdata /mnt/data/photos /mnt/data/thumbs /mnt/data/trash
  ln -sfn /mnt/data/share /www/files; ln -sfn /mnt/data/photos /www/photos; ln -sfn /mnt/data/thumbs /www/thumbs
  /www/cgi-bin/api < /dev/null >/dev/null 2>&1 || true'
echo "Done. Open http://$host/"
