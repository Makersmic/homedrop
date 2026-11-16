#!/bin/bash
# Run on your DESKTOP (not the router). Prepares a USB drive as the HomeDrop data drive:
#   one partition, ext4 (default) or FAT32, labelled HOMEDATA. The router mounts any drive with that label.
# ext4 is recommended (safer after power cuts, no 4 GB file limit). FAT32 also works.
# DESTROYS everything on the target device.
#   sudo ./setup/1-prep-usb.sh /dev/sdX [ext4|vfat]
set -euo pipefail
dev="${1:-}"; fs="${2:-ext4}"
[[ -b "$dev" ]] || { echo "usage: sudo $0 /dev/sdX [ext4|vfat]   (whole device, e.g. /dev/sdb)"; lsblk -dpno NAME,SIZE,MODEL,TRAN | grep usb || true; exit 1; }
[[ "$(lsblk -dno TRAN "$dev")" == "usb" ]] || { echo "$dev is not a USB device; refusing."; exit 1; }
case "$fs" in ext4|vfat) ;; *) echo "filesystem must be ext4 or vfat"; exit 1 ;; esac
lsblk "$dev"
read -rp "ERASE ALL DATA on $dev and format it as $fs? type YES: " ok
[[ "$ok" == "YES" ]] || exit 1
umount "${dev}"?* 2>/dev/null || true
parted -s "$dev" mklabel msdos mkpart primary "$([ "$fs" = vfat ] && echo fat32 || echo ext4)" 1MiB 100%
partprobe "$dev"; sleep 2
p1="${dev}1"; [[ -b "$p1" ]] || p1="${dev}p1"
if [ "$fs" = ext4 ]; then mkfs.ext4 -F -L HOMEDATA "$p1"; else mkfs.vfat -F 32 -n HOMEDATA "$p1"; fi
echo "Done: $p1 is ready (label HOMEDATA). Plug it into the router's USB port."
