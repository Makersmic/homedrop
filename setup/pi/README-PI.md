# HomeDrop on a Raspberry Pi 3B (with a portrait TV display)

Status: written Nov 29 2026 and **not yet run on a real Pi**. Only the shell syntax and the API tests were run.
If something fails, copy the error text; the steps below are small so a failure is easy to find.

What you get: `http://homedrop.local/` for phones and computers on your home network, and the Pi's HDMI output
showing the HomeDrop **wall display** full screen, turned to portrait. Data lives on a USB drive labelled HOMEDATA.
The Pi connects by **Ethernet** (no Wi-Fi hotspot).

## 1. Flash the Pi
Raspberry Pi Imager on your desktop: **Raspberry Pi OS Lite (64-bit)**. In the settings (gear / "Edit settings"):
hostname `homedrop`, enable SSH (password or your key), set a username and password, set your country and timezone.
Plug in Ethernet and the USB drive (below), power on, wait about two minutes.

## 2. Prepare the data drive (desktop)
`sudo ./setup/1-prep-usb.sh /dev/sdX` (erases the drive; ext4, label HOMEDATA). Plug it into the Pi.
A drive from the MR3020 plan works too; the Pi takes ownership of its folders on boot.

## 3. Install (desktop)
```
./setup/pi/push-to-pi.sh <your-pi-user>@homedrop.local
```
It runs the tests, copies the app over SSH, then installs on the Pi (asks for the Pi user's password for sudo).
Options (put before the command): `ROTATE=270` (TV turned the other way), `KIOSK=no` (no TV display),
`HD_HOSTNAME=name`. Run it again any time to update the app; your data and kiosk settings are kept.

Then `ssh <user>@homedrop.local sudo reboot` and plug HDMI into the TV.

## 4. The TV
- Boot goes straight to a full-screen browser on the wall display (Today: date, weather, calendar, chores, shopping).
- Settings: `/etc/homedrop/kiosk.conf` on the Pi. `ROTATE` (90 or 270), `SCALE` (text size), `URL`
  (`http://localhost/#frame` shows the photo-frame slideshow instead), `CEC_WAKE`. After editing:
  `sudo systemctl restart homedrop-kiosk`.
- The TV is **display only**: use a phone to add events, chores and photos. Ticking a chore on the TV needs a
  USB mouse or keyboard plugged into the Pi.
- The browser restarts every night at 04:15 so a 1 GB Pi never slowly runs out of memory.
- TV shows the edges cut off? Set the TV's picture size to "Screen fit" / "Just scan" / "1:1".

## 5. Day to day
- Backups: `./setup/backup.sh homedrop.local` as in OPERATIONS.md (SSH user `root` there means: use your Pi user
  and `sudo`; see "Known gaps").
- Logs: `journalctl -u homedrop-kiosk`, `journalctl -u lighttpd`.
- Set a household PIN with `setup/set-pin.sh` (it writes `/mnt/data/appdata/.pin`).

## Known gaps
- Not run on real hardware yet (see top).
- `setup/backup.sh` and `set-pin.sh` were written for the router's root login; they may need small changes for the Pi.
- The wall display's "Exit wall display" button still shows on the TV.
- The Pi 3B has 1 GB RAM: Chromium works but is not fast. If the TV display feels slow, try `SCALE=1` and close nothing else; a Pi 4 is better.
