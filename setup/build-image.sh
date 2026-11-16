#!/bin/bash
# Build the HomeDrop firmware for the TP-Link TL-MR3020 v1 (LEDE/OpenWrt 17.01.7, the last
# official release for this router). Run on your DESKTOP; needs internet; takes a minute or two.
#
#   ./setup/build-image.sh
#
# Why a custom image: the router has only 4 MB of flash. Stock firmware has no room left to add
# the USB-storage drivers afterwards, so we build one WITHOUT the LuCI web admin (about 1 MB)
# and WITH: USB storage, ext4 + FAT, automatic mounting, the HomeDrop app and its first-boot
# configuration (home-network DHCP client + Wi-Fi access point). After flashing you just plug
# it into your home router; no computer needs to be connected.
#
# Questions are asked interactively; set HD_SSID HD_WIFI_PASS HD_ROOT_PASS [HD_COUNTRY]
# [HD_HOSTNAME] [HD_SSH_PUBKEY=path] to skip them.
#
# The output contains your Wi-Fi password and root-password hash: keep firmware/ private
# (it is git-ignored).
set -euo pipefail
cd "$(dirname "$0")/.."

REL=17.01.7
BASE=https://downloads.openwrt.org/releases/$REL/targets/ar71xx/generic
IBFILE=lede-imagebuilder-$REL-ar71xx-generic.Linux-x86_64.tar.xz
PROFILE=tl-mr3020-v1
OUT=firmware/out
WORK=firmware/build
LIMIT=3997696   # bytes available for the firmware on the router's 4 MB flash
PKGS="-luci -luci-ssl -luci-app-firewall -luci-mod-admin-full -luci-theme-bootstrap -luci-proto-ppp -luci-proto-ipv6 \
-ppp -ppp-mod-pppoe -kmod-ppp -kmod-pppoe -kmod-pppox -kmod-slhc \
uhttpd kmod-usb-storage kmod-fs-ext4 kmod-fs-vfat kmod-nls-cp437 kmod-nls-iso8859-1 kmod-nls-utf8 block-mount"

for t in make curl openssl tar xz sha256sum gawk unzip bzip2 perl python3 git file; do command -v "$t" >/dev/null || { echo "missing tool: $t (install it with your package manager)"; exit 1; }; done
command -v wget >/dev/null || { echo "missing tool: wget (the Image Builder downloads packages with it)."; echo "  Arch/Omarchy:  sudo pacman -S wget      Debian/Ubuntu:  sudo apt install wget"; exit 1; }
# The Image Builder insists on a *static* zlib (libz.a) to compile its own helper tools. Those tools
# ship prebuilt inside it, and some distros (Arch) no longer ship libz.a. Its "FORCE=1" hint does not
# work, so in that case we remove just that one check from our private copy of the Image Builder (below).
NEED_ZLIB_PATCH=
if ! echo 'int main(void){return 0;}' | gcc -x c -static -o /dev/null - -lz 2>/dev/null; then
  NEED_ZLIB_PATCH=1
  echo "note: no static zlib (libz.a) on this computer; the Image Builder's check for it will be skipped (its tools are prebuilt)."
fi

# ---- 1. settings ---------------------------------------------------------------------------
ask() { local v="$1" prompt="$2" def="${3:-}" secret="${4:-}"; local cur="${!v:-}"
  if [ -z "$cur" ]; then
    if [ -n "$secret" ]; then read -rsp "$prompt: " cur; echo; else read -rp "$prompt${def:+ [$def]}: " cur; fi
    cur="${cur:-$def}"
  fi
  [ -n "$cur" ] || { echo "$v is required"; exit 1; }
  printf -v "$v" '%s' "$cur"; }
REUSE=
if [ "${1:-}" = "--reuse" ]; then
  [ -f "$WORK/files/etc/homedrop.conf" ] || { echo "--reuse: no earlier build found in $WORK/files"; exit 1; }
  . "$WORK/files/etc/homedrop.conf"        # the private settings file the previous run wrote
  HD_WIFI_PASS="$HD_PASS"; REUSE=1
  echo "Reusing the settings from your last build (Wi-Fi name: $HD_SSID, hostname: $HD_HOSTNAME)."
fi
if [ -z "$REUSE" ]; then
ask HD_SSID      "Wi-Fi network name for the HomeDrop access point" "HomeDrop"
ask HD_WIFI_PASS "Wi-Fi password (8-63 characters)" "" secret
[ ${#HD_WIFI_PASS} -ge 8 ] && [ ${#HD_WIFI_PASS} -le 63 ] || { echo "Wi-Fi password must be 8-63 characters"; exit 1; }
ask HD_ROOT_PASS "Admin (root) password for logging in to the router" "" secret
[ ${#HD_ROOT_PASS} -ge 8 ] || { echo "Use at least 8 characters for the admin password"; exit 1; }
ask HD_COUNTRY   "Country code for Wi-Fi rules" "US"
ask HD_HOSTNAME  "Name on your network (http://NAME/)" "homedrop"
HD_ROOTHASH=$(printf '%s' "$HD_ROOT_PASS" | openssl passwd -6 -stdin)
fi

# ---- 2. Image Builder (OpenWrt's official tool), verified against their published checksum --
mkdir -p "$WORK" "$OUT"
if [ ! -f "$WORK/$IBFILE" ]; then echo "Downloading Image Builder (~100 MB)..."; curl -fL --progress-bar -o "$WORK/$IBFILE" "$BASE/$IBFILE"; fi
want=$(curl -fsL "$BASE/sha256sums" | grep -F "$IBFILE" | cut -d' ' -f1)
have=$(sha256sum "$WORK/$IBFILE" | cut -d' ' -f1)
[ -n "$want" ] && [ "$want" = "$have" ] || { echo "Image Builder checksum mismatch; deleting and stopping."; rm -f "$WORK/$IBFILE"; exit 1; }
echo "Image Builder checksum OK"
IB="$WORK/ib"
if [ ! -d "$IB" ]; then mkdir -p "$IB"; tar -C "$IB" --strip-components=1 -xf "$WORK/$IBFILE"; fi
if [ -n "$NEED_ZLIB_PATCH" ]; then
  python3 - "$IB/include/prereq-build.mk" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read()
pat = re.compile(r"(\$\(eval \$\(call TestHostCommand,zlib, \\\n\tPlease install a static zlib\. \(Missing libz\.a or zlib\.h\), \\\n)(.*?zlib_link_flags\)\)\))", re.S)
if pat.search(s):
    open(p, "w").write(pat.sub(lambda m: m.group(1) + "\ttrue))", s, count=1))
    print("patched: static-zlib check skipped in", p)
PY
fi

# ---- 3. the files that get baked into the firmware ------------------------------------------
STAGE="$PWD/$WORK/files"; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -a setup/image-files/. "$STAGE/"
mkdir -p "$STAGE/www"; cp -a www/. "$STAGE/www/"
chmod +x "$STAGE/www/cgi-bin/api" "$STAGE/etc/uci-defaults/99-homedrop"
ln -s /mnt/data/share "$STAGE/www/files"; ln -s /mnt/data/photos "$STAGE/www/photos"; ln -s /mnt/data/thumbs "$STAGE/www/thumbs"
sq() { local v="${1//\'/\'\\\'\'}"; printf "'%s'" "$v"; }      # POSIX single-quote escaping: it'\''s
{ for k in SSID PASS HOSTNAME COUNTRY ROOTHASH; do
    case $k in PASS) v="$HD_WIFI_PASS" ;; *) n="HD_$k"; v="${!n}" ;; esac
    printf 'HD_%s=%s\n' "$k" "$(sq "$v")"
  done; } > "$STAGE/etc/homedrop.conf"
chmod 600 "$STAGE/etc/homedrop.conf"
if [ -n "${HD_SSH_PUBKEY:-}" ]; then   # note: this router's SSH server is old; use an ECDSA key (ssh-keygen -t ecdsa)
  mkdir -p "$STAGE/etc/dropbear"; cp "$HD_SSH_PUBKEY" "$STAGE/etc/dropbear/authorized_keys"; chmod 600 "$STAGE/etc/dropbear/authorized_keys"
fi

# ---- 4. build -------------------------------------------------------------------------------
find "$OUT" -maxdepth 1 -name "*.bin" -delete 2>/dev/null || true
make -C "$IB" image PROFILE="$PROFILE" PACKAGES="$PKGS" FILES="$STAGE" BIN_DIR="$PWD/$OUT" 2>&1 | tail -25

fac=$(ls "$OUT"/*tl-mr3020-v1*factory.bin 2>/dev/null | head -1); sys=$(ls "$OUT"/*tl-mr3020-v1*sysupgrade.bin 2>/dev/null | head -1)
[ -n "$fac" ] && [ -n "$sys" ] || { echo "Build failed: no images produced (see the messages above)."; exit 1; }
cp "$fac" firmware/homedrop-mr3020-factory.bin; cp "$sys" firmware/homedrop-mr3020-sysupgrade.bin
manifest=$(ls "$OUT"/*tl-mr3020-v1.manifest 2>/dev/null | head -1)
[ -n "$manifest" ] || { echo "Build problem: no package manifest found."; exit 1; }
for pkg in uhttpd dropbear dnsmasq block-mount kmod-usb-storage kmod-fs-ext4 kmod-ath9k wpad-mini uci; do
  grep -q "^$pkg " "$manifest" || { echo "BUILD INCOMPLETE: '$pkg' is not in the image. Not using it."; rm -f firmware/homedrop-mr3020-*.bin; exit 1; }
done
echo "Package check OK (web server, USB storage, ext4, Wi-Fi all present)."
size=$(wc -c < "$sys")
echo
echo "Built:"; ls -l firmware/homedrop-mr3020-*.bin | awk '{print "  "$5" bytes  "$9}'
sha256sum firmware/homedrop-mr3020-*.bin | tee firmware/homedrop-SHA256SUMS
echo "Flash space: image uses $size of $LIMIT bytes; about $(( (LIMIT - size) / 1024 )) KB left over for settings."
echo "Next: README step 2 (flash it), then plug the router's Ethernet into your home router."
