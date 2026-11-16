#!/bin/bash
# Run on your DESKTOP (not the router). Partitions a USB drive for HomeDrop:
#   part 1: 1 GiB ext4, label HDROOT   (router system/extroot, holds installed packages)
#   part 2: rest, ext4, label HOMEDATA (shared files + calendar/list data)
# DESTROYS everything on the target device.
set -euo pipefail
dev="${1:-}"
[[ -b "$dev" ]] || { echo "usage: sudo $0 /dev/sdX   (whole device, e.g. /dev/sdb)"; lsblk -dpno NAME,SIZE,MODEL,TRAN | grep usb || true; exit 1; }
[[ "$(lsblk -dno TRAN "$dev")" == "usb" ]] || { echo "$dev is not a USB device; refusing."; exit 1; }
lsblk "$dev"
read -rp "ERASE ALL DATA on $dev? type YES: " ok
[[ "$ok" == "YES" ]] || exit 1
umount "${dev}"?* 2>/dev/null || true
parted -s "$dev" mklabel msdos mkpart primary ext4 1MiB 1GiB mkpart primary ext4 1GiB 100%
partprobe "$dev"; sleep 2
p1="${dev}1"; p2="${dev}2"
[[ -b "$p1" ]] || { p1="${dev}p1"; p2="${dev}p2"; }
mkfs.ext4 -F -L HDROOT "$p1"
mkfs.ext4 -F -L HOMEDATA "$p2"
echo "Done. Plug it into the MR3020 and continue with README step 3."
