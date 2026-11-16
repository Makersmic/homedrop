#!/bin/sh
# Run ON THE ROUTER after extroot works (df -h /overlay shows the USB size).
# Turns the MR3020 into a "dumb AP": Ethernet = DHCP client on your home LAN,
# Wi-Fi bridged onto it, web app served from /www.
# Usage: sh 3-configure.sh "SSID" "wifi-password"
set -e
SSID="${1:?usage: $0 SSID PASSWORD}"
PASS="${2:?usage: $0 SSID PASSWORD}"
[ ${#PASS} -ge 8 ] || { echo "password must be >= 8 chars"; exit 1; }
mountpoint -q /mnt/data 2>/dev/null || grep -q ' /mnt/data ' /proc/mounts || { echo "/mnt/data not mounted"; exit 1; }

mkdir -p /mnt/data/share /mnt/data/appdata /mnt/data/photos /mnt/data/thumbs /mnt/data/trash /mnt/data/backups

# --- network: one port, DHCP client, no routing, no DHCP server ---
uci -q delete network.wan  || true
uci -q delete network.wan6 || true
uci -q delete network.globals.ula_prefix || true
uci set network.lan.proto=dhcp
uci -q delete network.lan.ipaddr   || true
uci -q delete network.lan.netmask  || true
uci -q delete network.lan.ip6assign || true
uci set network.lan.hostname=homedrop
uci commit network

uci set dhcp.lan.ignore=1
uci -q delete dhcp.lan.dhcpv6 || true
uci -q delete dhcp.lan.ra || true
uci commit dhcp
/etc/init.d/odhcpd disable 2>/dev/null || true

uci set system.@system[0].hostname=homedrop
uci commit system

# --- Wi-Fi AP (WPA2-PSK, bridged into lan) ---
uci set wireless.radio0.disabled=0
uci set wireless.radio0.country=US
uci set wireless.radio0.channel=auto
uci set wireless.default_radio0.network=lan
uci set wireless.default_radio0.mode=ap
uci set wireless.default_radio0.ssid="$SSID"
uci set wireless.default_radio0.encryption=psk2+ccmp
uci set wireless.default_radio0.key="$PASS"
uci commit wireless

# --- web: copy app, link downloads folder, uhttpd tweaks ---
# (www/ files are copied separately by README step 5)
ln -sfn /mnt/data/share /www/files
ln -sfn /mnt/data/photos /www/photos
ln -sfn /mnt/data/thumbs /www/thumbs
uci set uhttpd.main.no_dirlist=1
uci set uhttpd.main.max_requests=6
uci set uhttpd.main.script_timeout=3600
uci set uhttpd.main.network_timeout=300
uci commit uhttpd
/etc/init.d/uhttpd enable

# Don't expose LuCI/ssh admin over Wi-Fi guesses: ssh stays, set a root password yourself (passwd).
# --- nightly housekeeping (cron) ---
#  03:30 empty Trash items older than 30 days
#  03:45 keep a rolling 7-day backup of the calendar/lists/notes data (small; protects against a corrupted file)
CRON=/etc/crontabs/root
touch "$CRON"
grep -q 'homedrop-trash' "$CRON" || echo '30 3 * * * find /mnt/data/trash -type f -mtime +30 -exec rm -f {} + # homedrop-trash' >> "$CRON"
grep -q 'homedrop-appdata' "$CRON" || echo '45 3 * * * tar -czf /mnt/data/backups/appdata-$(date +\%a).tgz -C /mnt/data appdata # homedrop-appdata' >> "$CRON"
/etc/init.d/cron enable 2>/dev/null || true

echo "Config written. Rebooting; the router will take its address from your home router's DHCP."
reboot
