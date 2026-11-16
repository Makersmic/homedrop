#!/bin/sh
# Run ON THE ROUTER. Sets (or removes) the optional household PIN.
#   sh set-pin.sh 4821     # require this PIN for every change (uploads, deletes, edits)
#   sh set-pin.sh          # remove the PIN
# The PIN stops guests and accidents; it does not hide what's on the page (reads stay open).
F=/mnt/data/appdata/.pin
mkdir -p /mnt/data/appdata
if [ -z "$1" ]; then rm -f "$F"; echo "PIN removed: anyone on the network can change things."; exit 0; fi
case "$1" in *[!A-Za-z0-9]*) echo "Use letters/digits only."; exit 1 ;; esac
[ ${#1} -ge 4 ] || { echo "Use at least 4 characters."; exit 1; }
printf '%s\n' "$1" > "$F" && chmod 600 "$F" && echo "PIN set. Each phone is asked once, then remembers it."
