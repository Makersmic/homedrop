#!/bin/sh
# Run ON THE ROUTER (OpenWrt 19.07.10), with the prepared USB drive plugged in
# and the router temporarily reachable from the internet (opkg needs it).
# Moves the writable system layer onto /dev/sda1 (label HDROOT) because the
# MR3020 only has 4 MB of flash. Reboots at the end.
set -e
opkg update
opkg install block-mount kmod-usb-storage kmod-usb2 kmod-fs-ext4 e2fsprogs

[ -b /dev/sda1 ] || { echo "/dev/sda1 not found - is the drive plugged in?"; exit 1; }

block detect > /etc/config/fstab
UUID=$(block info /dev/sda1 | grep -o -e 'UUID="[^"]*"' | cut -d'"' -f2)
[ -n "$UUID" ] || { echo "could not read UUID"; exit 1; }

# system layer -> sda1
uci -q delete fstab.extroot || true
uci set fstab.extroot=mount
uci set fstab.extroot.uuid="$UUID"
uci set fstab.extroot.target=/overlay
uci set fstab.extroot.enabled=1

# data partition, found by LABEL so any drive labelled HOMEDATA works
uci -q delete fstab.homedata || true
uci set fstab.homedata=mount
uci set fstab.homedata.label=HOMEDATA
uci set fstab.homedata.target=/mnt/data
uci set fstab.homedata.enabled=1
uci commit fstab

mount /dev/sda1 /mnt
tar -C /overlay -cf - . | tar -C /mnt -xf -
umount /mnt
echo "Extroot ready. Rebooting; afterwards run: df -h /overlay   (should show the USB size)"
reboot
