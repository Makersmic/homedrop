# HomeDrop (MR3020 home file drop + family board)

Plug the MR3020 into your home router by Ethernet. It joins the LAN, broadcasts a
password-protected Wi-Fi network bridged onto it, and serves a web page at
`http://homedrop/` (or its IP) with:

- **Today**: home screen with weather, today's events, chores, shopping and dinner; one tap
  to a **wall display** for an old tablet
- **Files**: drag/drop upload (any size the drive holds), download, delete
- **Trash + Undo**: deleted files wait 30 days; deleted events/items/notes have an Undo button
- **Photos**: thumbnail gallery of every image on the drive, full-screen viewer with swipe,
  download and delete. Thumbnails are made once by the first phone/browser that opens the
  tab (the router is too small to resize images itself)
- **Calendar**: shared month view with **multiple colour-coded calendars** (Family, kids, work…),
  recurring events, and **subscribe feeds** so it shows in your phone's own calendar app
- **Weather**: 7-day forecast from the free Open-Meteo service (no account/key). Your browser
  fetches it, so the phone needs internet (it has it through your home router); the last
    forecast is cached so it still shows offline
- **Recipes**: pin a web page (title + link) or write your own with a photo; searchable
- **Shopping / Chores / Notes**: shared lists, **rotating weekly chores**, a message board; recipes
  add their ingredients to the list or plan a meal on the calendar
- **Info**: guest Wi-Fi **QR code** and a household/emergency card you can print for the fridge
- **Photo frame** slideshow, optional **household PIN**, nightly data backups

Everything is stored on the USB drive (`/mnt/data/share`, `/mnt/data/appdata/*.json`).
No internet is needed once installed.

## Heads-up: this is not the PirateBox firmware
The original PirateBox image is gone with your lost drive, and it was built to
be an open, isolated, anonymous box: the opposite of what you want. We start from
plain OpenWrt instead. **Official OpenWrt support for the MR3020 v1 stopped at
19.07.10** (4 MB flash / 32 MB RAM), so the router uses that release, with the USB
drive as its extra system storage ("extroot").

Consequence: the drive set up in step 1 is part of the router. Another drive can
act as the *data* drive (any ext4 partition labelled `HOMEDATA`), but if the
system drive is removed the router falls back to bare flash and the web app
disappears until it's plugged back in. Prepare a spare drive with step 1 if you
want a backup.

Check your hardware revision first (label on the underside): v1.x is the 4 MB
model this targets. A v2 (different SoC/flash) needs a different image.

## Steps
1. **Prep the drive** (on your desktop, destroys the drive's contents):
   `sudo ./setup/1-prep-usb.sh /dev/sdX`
   Gives a 1 GiB system partition and a data partition using the rest. Works with
   your 16 GB DataTraveler G3s, or any larger drive.
2. **Flash OpenWrt 19.07.10** for the TL-MR3020 v1 from
   https://downloads.openwrt.org/releases/19.07.10/targets/ath79/tiny/
   (or `ar71xx/tiny` if ath79 doesn't list it). Use the `factory` image from the stock TP-Link
   web UI, or `sysupgrade` from an existing OpenWrt/PirateBox. Verify the checksum.
3. **Extroot**: plug the drive in, give the router internet (connect its Ethernet
   to your home router; it will get DHCP on the default 192.168.1.x or its
   DHCP address, then `ssh root@<ip>`), copy `setup/2-extroot.sh` over
   (`scp`), run `sh 2-extroot.sh`. It reboots.
   Verify: `df -h /overlay` shows the big drive and `df -h /mnt/data` the data partition.
4. **Configure**: `sh 3-configure.sh "HomeDrop" "your-wifi-password"`, after
   `passwd` to set a root password. It reboots into AP mode.
5. **Install the app** (from this folder on your desktop; use the router's new IP):
   `./setup/deploy.sh <router-ip>` runs the tests, copies everything, sets permissions and the
   `files`/`photos`/`thumbs` links.
6. Open `http://<router-ip>/` from a phone.

Give the router a **DHCP reservation** in your home router so its address never changes.
`http://homedrop/` works only if your home router registers DHCP hostnames in DNS
(many do); otherwise use the IP.

## iPhone: dropping photos cleanly
- **In the page:** tap **＋ Add photos & files**. iOS offers Photo Library, Take Photo or
  Video, or Choose File. Uploads start immediately with progress and a "✓ uploaded" toast.
  Tick **Shrink photos first** to resize and convert HEIC to JPEG (setting is remembered).
- **Put it on the Home Screen:** Safari, Share, *Add to Home Screen*. It opens full-screen
  like an app, with its own icon.
- **From the Photos app's Share Sheet (no browser at all), make a Shortcut once:**
  1. Shortcuts app, **+**, name it `Send to HomeDrop`.
  2. Tap the info (i) button, turn on **Show in Share Sheet**, and set accepted types to
     Images, Media (and Files if you like).
  3. Add the action **Get Contents of URL**:
     - URL: `http://<router-ip>/cgi-bin/api?a=upload` (no `name`: the server names it
       `upload-YYYYMMDD-HHMMSS.jpg/.heic/.mov` itself)
     - Method: **POST**
     - Headers: `X-Requested-With` = `homedrop`
     - Request Body: **File**, and choose **Shortcut Input**
  4. (Optional) add **Show Notification** "Sent to HomeDrop".
  Now in Photos: select photos, Share, **Send to HomeDrop**. It works only while the phone
  is on the HomeDrop network or your home Wi-Fi.
- Notes: keep the screen on during very large video uploads (iOS pauses background tabs);
  plain HTTP is fine for file pickers and the camera; and HEIC/MOV files show fine on Apple
  devices but not every PC, which is another reason to use the Shrink switch for photos.

## Keeping it safe and healthy
See **OPERATIONS.md**: backups (`setup/backup.sh`), restore and recovery, the household PIN
(`setup/set-pin.sh`), the security checklist and how to use every extra feature.
`bash tests/run.sh` runs the automated checks.

## Security notes (read these)
- Anyone on your home LAN, wired or Wi-Fi, can upload and delete. The Wi-Fi
  password only gates the MR3020's own network; other LAN devices need no password.
  If that's too open, say so and I'll add a shared PIN.
- The app is plain HTTP. Fine for a home LAN, not for the internet. **Never
  port-forward it.**
- The CGI rejects `/`, leading dots and `..` in file names, never overwrites
  (adds ` (2)`), checks free space, and requires an `X-Requested-With` header on
  changes so random web pages can't trigger deletes from a visitor's browser.
- Uploaded files are served as-is. Don't open unknown files just because a
  guest dropped them.
- Set a root password (step 4) and keep ssh on the LAN only.

## Untested
I haven't run this on hardware. Things most likely to need a tweak on the
real device: the 19.07 download path, `ath79` vs `ar71xx` naming, the radio name
(`radio0`), and whether `kmod-fs-exfat` exists if you want exFAT data drives
(ext4 is the tested-in-theory default). Send me any error text and I'll fix the scripts.

## Possible upgrades
Shared PIN login, photo thumbnails, per-person colours on the calendar,
iCal export so phones can subscribe, mDNS (`homedrop.local`), a nightly
backup of `appdata/`.
