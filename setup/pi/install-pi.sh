#!/bin/bash
# Run ON the Raspberry Pi (Raspberry Pi OS Lite, 64-bit, Bookworm), as root:   sudo ./install-pi.sh
# Normally you do not run this by hand: ./setup/pi/push-to-pi.sh <user>@<pi> copies the app over and runs it.
# Installs: web server (lighttpd) + the HomeDrop app, the HOMEDATA drive mount, nightly housekeeping,
# the name homedrop.local, and (unless KIOSK=no) the full-screen TV display.
#   ROTATE=90|270|0|180  (default 90)   KIOSK=yes|no (default yes)   HD_HOSTNAME=homedrop
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo."; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd); SRC=$(cd "$HERE/../.." && pwd)
[ -f "$SRC/www/cgi-bin/api" ] || { echo "Cannot find www/cgi-bin/api next to this script."; exit 1; }
ROTATE=${ROTATE:-90}; KIOSK=${KIOSK:-yes}; HD_HOSTNAME=${HD_HOSTNAME:-homedrop}
say() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

say "Packages"
apt-get update
apt-get install -y lighttpd avahi-daemon cron curl e2fsprogs
if [ "$KIOSK" = yes ]; then
  apt-get install -y cage fonts-noto-color-emoji fonts-dejavu-core cec-utils
  apt-get install -y chromium || apt-get install -y chromium-browser
fi

say "Name: $HD_HOSTNAME (reachable as $HD_HOSTNAME.local)"
hostnamectl set-hostname "$HD_HOSTNAME"
sed -i "s/^127\.0\.1\.1.*/127.0.1.1\t$HD_HOSTNAME/" /etc/hosts
systemctl enable --now avahi-daemon

say "The app"
install -d /var/www/homedrop
rm -rf /var/www/homedrop/*
cp -a "$SRC/www/." /var/www/homedrop/
# The API uses printf %b with \xHH escapes, which Debian's dash does not understand: run it with bash.
sed -i '1s|.*|#!/bin/bash|' /var/www/homedrop/cgi-bin/api
chmod 755 /var/www/homedrop/cgi-bin/api
for d in share:files photos:photos thumbs:thumbs; do ln -sfn "/mnt/data/${d%%:*}" "/var/www/homedrop/${d##*:}"; done
chown -R root:root /var/www/homedrop

say "Data drive (label HOMEDATA -> /mnt/data)"
install -d /mnt/data
DEV=$(blkid -L HOMEDATA 2>/dev/null || true)
FS=ext4; [ -n "$DEV" ] && FS=$(blkid -s TYPE -o value "$DEV")
[ -n "$DEV" ] || echo "  No drive labelled HOMEDATA is plugged in. Assuming ext4. Plug it in and reboot when it is ready."
sed -i '/# homedrop-data/d' /etc/fstab
if [ "$FS" = vfat ]; then
  echo "LABEL=HOMEDATA /mnt/data vfat defaults,noatime,nofail,x-systemd.device-timeout=15,uid=www-data,gid=www-data,umask=0002 0 0 # homedrop-data" >> /etc/fstab
else
  echo "LABEL=HOMEDATA /mnt/data $FS defaults,noatime,nofail,x-systemd.device-timeout=15 0 2 # homedrop-data" >> /etc/fstab
fi
systemctl daemon-reload
install -m 755 "$HERE/homedrop-prepare-data" /usr/local/bin/homedrop-prepare-data
install -m 644 "$HERE/homedrop-data.service" /etc/systemd/system/homedrop-data.service
systemctl enable homedrop-data.service
mount /mnt/data 2>/dev/null || echo "  (not mounted yet)"
/usr/local/bin/homedrop-prepare-data || true

say "Web server"
install -m 644 "$HERE/lighttpd-homedrop.conf" /etc/lighttpd/conf-available/90-homedrop.conf
lighttpd-enable-mod homedrop || true
lighttpd-disable-mod accesslog 2>/dev/null || true       # no per-request log writes to the SD card
lighttpd -tt -f /etc/lighttpd/lighttpd.conf
systemctl enable lighttpd
systemctl restart lighttpd

say "Nightly housekeeping"
install -m 644 "$HERE/homedrop.cron" /etc/cron.d/homedrop
systemctl enable --now cron

if [ "$KIOSK" = yes ]; then
  say "TV display (rotate $ROTATE)"
  id kiosk >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/homedrop-kiosk --shell /usr/sbin/nologin kiosk
  usermod -aG video,render,input,audio kiosk
  install -d -m 755 /etc/homedrop
  [ -f /etc/homedrop/kiosk.conf ] || { install -m 644 "$HERE/kiosk.conf" /etc/homedrop/kiosk.conf; sed -i "s/^ROTATE=[0-9]*/ROTATE=$ROTATE/" /etc/homedrop/kiosk.conf; }
  install -m 755 "$HERE/homedrop-kiosk" /usr/local/bin/homedrop-kiosk
  install -m 755 "$HERE/homedrop-session" /usr/local/bin/homedrop-session
  install -m 644 "$HERE/pam-homedrop-kiosk" /etc/pam.d/homedrop-kiosk
  install -m 644 "$HERE/homedrop-kiosk.service" /etc/systemd/system/homedrop-kiosk.service
  # keep the TV from blanking the console
  for f in /boot/firmware/cmdline.txt /boot/cmdline.txt; do
    [ -f "$f" ] && ! grep -q consoleblank "$f" && sed -i '1s/$/ consoleblank=0/' "$f" && break
  done
  systemctl daemon-reload
  systemctl set-default graphical.target
  systemctl enable homedrop-kiosk.service
fi

say "Done"
echo "Open http://$HD_HOSTNAME.local/ from a phone or computer on the same network."
[ "$KIOSK" = yes ] && echo "Reboot now (sudo reboot): the TV will show HomeDrop full screen."
exit 0
