#!/bin/bash
# Tests setup/image-files/etc/uci-defaults/99-homedrop with a fake `uci` that records its commands.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
pass=0; fail=0
ok(){ pass=$((pass+1)); }; no(){ fail=$((fail+1)); echo "  FAIL: $1"; }
has(){ grep -qxF -- "$2" "$T/uci.log" && ok || no "$1 (missing: $2)"; }
hasnt(){ grep -qF -- "$2" "$T/uci.log" && no "$1 (unexpected: $2)" || ok; }

mkdir -p "$T/etc/config" "$T/etc/init.d" "$T/bin"
cat > "$T/bin/uci" <<'STUB'
#!/bin/sh
# records every call, one per line, args joined by a single space; "get" on fstab global fails (fresh image)
echo "$*" | sed 's/^-q //' >> "$UCI_LOG"
case "$*" in *"get fstab"*) exit 1 ;; esac
exit 0
STUB
chmod +x "$T/bin/uci"
for s in odhcpd cron; do printf '#!/bin/sh\necho "%s $1" >> "$UCI_LOG"\n' $s > "$T/etc/init.d/$s"; chmod +x "$T/etc/init.d/$s"; done
printf 'root:*:0:0:99999:7:::\ndaemon:*:1:1:99999:7:::\n' > "$T/etc/shadow"
cat > "$T/etc/homedrop.conf" <<'CONF'
HD_SSID='Smith'"'"'s "Home" Wi-Fi'
HD_PASS='pa$$ w0rd&"x'
HD_HOSTNAME='homedrop'
HD_COUNTRY='US'
HD_ROOTHASH='$6$salt$abc/DEF.123'
CONF
export UCI_LOG="$T/uci.log"; : > "$UCI_LOG"
ETC="$T/etc" PATH="$T/bin:$PATH" sh setup/image-files/etc/uci-defaults/99-homedrop; rc=$?

[ $rc -eq 0 ] && ok || no "exits 0 so OpenWrt deletes it (rc=$rc)"
has "hostname"            "set system.@system[0].hostname=homedrop"
has "lan is DHCP client"  "set network.lan.proto=dhcp"
has "lan is a bridge"     "set network.lan.type=bridge"
has "wan removed"         "delete network.wan"
has "no DHCP server"      "set dhcp.lan.ignore=1"
has "radio on"            "set wireless.radio0.disabled=0"
has "country"             "set wireless.radio0.country=US"
has "AP mode (version-proof section name)" "set wireless.@wifi-iface[0].mode=ap"
has "bridged to lan"      "set wireless.@wifi-iface[0].network=lan"
has "SSID kept intact"    "set wireless.@wifi-iface[0].ssid=Smith's \"Home\" Wi-Fi"
has "password kept intact" "set wireless.@wifi-iface[0].key=pa\$\$ w0rd&\"x"
has "WPA2"                "set wireless.@wifi-iface[0].encryption=psk2+ccmp"
has "uploads can be long" "set uhttpd.main.script_timeout=3600"
has "mount by label"      "set fstab.homedata.label=HOMEDATA"
has "mount point"         "set fstab.homedata.target=/mnt/data"
has "fstab global created" "add fstab global"
has "committed"           "commit"
has "cron enabled"        "cron enable"
has "odhcpd disabled"     "odhcpd disable"
grep -q '^root:\$6\$salt\$abc/DEF.123:' "$T/etc/shadow" && ok || no "root password hash installed"
grep -q '^daemon:\*:' "$T/etc/shadow" && ok || no "other accounts untouched"
[ ! -e "$T/etc/homedrop.conf" ] && ok || no "secrets file removed after use"
echo; echo "first-boot tests: $pass passed, $fail failed"; [ $fail -eq 0 ]
