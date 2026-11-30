#!/bin/bash
# Run on your DESKTOP: copy the app to the Pi over SSH and install it (or update it later).
#   ./setup/pi/push-to-pi.sh pi@homedrop.local            # first install + TV display
#   KIOSK=no ./setup/pi/push-to-pi.sh pi@192.168.1.60     # web server only, no TV display
#   ROTATE=270 ./setup/pi/push-to-pi.sh pi@homedrop.local # TV turned the other way
# Runs the tests first. Asks for the Pi user's sudo password on the Pi.
set -euo pipefail
target="${1:?usage: $0 <user>@<pi-address>}"
cd "$(dirname "$0")/../.."
bash tests/run.sh
echo "Copying to $target ..."
tar -cf - www setup/pi | ssh "$target" 'rm -rf ~/homedrop-install && mkdir -p ~/homedrop-install && tar -xf - -C ~/homedrop-install'
ssh -t "$target" "sudo env ROTATE='${ROTATE:-90}' KIOSK='${KIOSK:-yes}' HD_HOSTNAME='${HD_HOSTNAME:-homedrop}' bash ~/homedrop-install/setup/pi/install-pi.sh"
