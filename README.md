# HomeDrop (home file drop + family board)

**New here? Read the [User manual](docs/USER-MANUAL.md)**: install, every tab, themes and backgrounds, the Project Map, safety and troubleshooting, with screenshots.

> **Now hosted on a normal computer** (the MR3020 and Raspberry Pi routes below still work but are parked).
> `./server/install-home-server.sh` sets it up as a background service on this machine (no sudo): web page at
> `http://localhost:8080/`, data in `~/homedrop-data`, starts at boot. Phones use `http://<this-computer>:8080/`; open the
> port to your home network once with `sudo ufw allow from 192.168.1.0/24 to any port 8080 proto tcp`.
> Check it with `systemctl --user status homedrop`; logs `journalctl --user -u homedrop`.
> Name: **http://homedrop.local:8080/** works now (announced by `homedrop-mdns.service`). `sudo ./server/setup-network.sh` once (opens the firewall, frees port 80) makes it just **http://homedrop.local/**.
> **Phone:** narrow screens get a bottom tab bar with a More sheet. **Projects tab:** the Project Map (`gantt/`) shown inside HomeDrop at `/gantt/`, in the same theme; it is served by its own small loopback service (`projectmap.service`) and its changes need the household PIN when one is set.
> **Apps tab:** small tools inside HomeDrop. The first is the **Hull Designer** (boat hulls: drag chines in four views, patterns, sheets, `.hul` files).
> **Notes** can be posted on the Today page for 1 day or 1 week; the **Babysitter** page holds instructions, kids' details, numbers, schedule, meal plan and a tick-off checklist (view-only Sitter view, print, and a private **sitter link** that shows only that page).
> **Settings** (Theme, View, WiFi, Photos, Files, Info) opens a second rail; **Gallery** shows every photo and video; Theme also sets a background picture, how it is shown and panel opacity. Calendar days with events have an orange border.
> **Theme tab:** the 23 Rhino Studio colour themes, day/night, text colour and typefaces. Apply keeps a theme for everyone, including the TV.

# (original MR3020 notes follow)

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
- **WiFi**: guest Wi-Fi **QR code** and a household/emergency card you can print for the fridge
- **Photo frame** slideshow, optional **household PIN**, nightly data backups

Everything is stored on the USB drive (`/mnt/data/share`, `/mnt/data/appdata/*.json`).
No internet is needed once installed.

## Heads-up: what's different from the old PirateBox
The original PirateBox image is gone with your lost drive, and it was built to be an open,
isolated, anonymous box: the opposite of what you want. HomeDrop is its own firmware.

**Why a custom firmware image:** the MR3020 v1 has only **4 MB of flash**. Official OpenWrt
stopped building for it after **LEDE 17.01.7** (2019), and that stock image leaves about 320 KB free,
too little to add the USB-storage drivers afterwards (they need about 360 KB). So
`setup/build-image.sh` builds a trimmed 17.01.7 image: **no LuCI web admin** (saves ~1 MB),
**with** USB storage + ext4/FAT drivers, the HomeDrop app, and a first-boot script that configures the
network and Wi-Fi for you. Flash it, plug the router into your home router, done.

- The system lives in the router's flash; the USB drive is **just storage** (any ext4 or FAT32
  drive labelled `HOMEDATA`; swap it any time).
- 17.01.7 is old and gets no security updates. That's acceptable for a box that never faces the
  internet (never forward a port to it), but it's one more reason to keep it on your home network only.
- Admin is by SSH (`ssh root@homedrop`) with the password you choose at build time. There is no web admin.
- If a bad setting ever locks you out: hold the reset button while it boots (OpenWrt "failsafe").

Check your hardware revision first (label on the underside): **v1.x** is the 4 MB model this
targets. A v2 (different chip/flash) needs a different image.

## Steps
1. **Prep the drive** (on your desktop; erases the drive): `sudo ./setup/1-prep-usb.sh /dev/sdX`
   (ext4, labelled HOMEDATA; `... /dev/sdX vfat` for FAT32). Works with your 16 GB DataTraveler G3s.
2. **Build the firmware** (desktop, needs internet, a couple of minutes): `./setup/build-image.sh`
   Asks for the Wi-Fi name and password, an admin password, and your country code. It downloads
   OpenWrt's official Image Builder, **verifies its checksum**, and writes
   `firmware/homedrop-mr3020-factory.bin` and `-sysupgrade.bin` (keep these private: they contain
   your Wi-Fi password).
3. **Flash it** (see "Flashing" below).
4. **Plug in**: put the prepared drive in the router's USB port and connect its Ethernet port to your
   home router. After about two minutes the **HomeDrop** Wi-Fi network appears and
   `http://homedrop/` (or the address your home router shows for "homedrop") opens the app.
   Give it a **DHCP reservation** in your home router so the address never changes.

### Flashing
- **Currently running PirateBox / OpenWrt** (what you said it had): from a computer on its network,
  `scp -O firmware/homedrop-mr3020-sysupgrade.bin root@192.168.1.1:/tmp/` then
  `ssh root@192.168.1.1 'sysupgrade -n /tmp/homedrop-mr3020-sysupgrade.bin'`
  (or LuCI's *System, Backup / Flash Firmware*, untick "Keep settings"). Use the **sysupgrade** file.
- **Still on TP-Link's original firmware:** log in to its web page (usually `192.168.0.254`),
  *System Tools, Firmware Upgrade*, and choose the **factory** file.
- Use a **wired connection** to the router while flashing, and **do not unplug it** until it has
  rebooted by itself (3 minutes). While flashing, this router's own IP is `192.168.1.1` (or
  `192.168.0.254`), which clashes with a typical home network: **disconnect it from your home
  router and connect only your computer to it**, then plug it into your home router afterwards.

Updating the app later (no re-flash needed): `./setup/deploy.sh <router-ip>`.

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

## Untested (not yet run on the real router)
The server script was tested against the router's actual command set (read from the firmware image
itself), and the first-boot script was tested with a recording stand-in for `uci`, but nothing has run
on real hardware yet. Most likely to need a tweak: the Wi-Fi radio name (`radio0`), the automount of the
`HOMEDATA` label, and the image size. Send me any error text and I'll fix the scripts.
## Possible upgrades
Shared PIN login, photo thumbnails, per-person colours on the calendar,
iCal export so phones can subscribe, mDNS (`homedrop.local`), a nightly
backup of `appdata/`.

> **Updates**: Settings > Info shows your version and updates HomeDrop from GitHub releases or from a dropped file (a household PIN is required). Your own galleries live in Gallery; Settings > View chooses which tabs show; Theme can be for every screen or this device only, with adjustable rounded corners.

> **Family**: pair your HomeDrop with relatives' homes over Tailscale and send each other messages (`setup/tailscale-setup.sh` automates the Tailscale side). See `docs/FAMILY-CIRCLE-DESIGN.md`.
