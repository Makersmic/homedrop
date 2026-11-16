# HomeDrop operations guide

Everything you need to keep the box healthy, recover it, and use the extras.

## 1. The safety nets (what protects what)

| Risk | Protection | Where |
|---|---|---|
| Deleted a file by accident | **Trash**: deletes are moves; kept 30 days; Undo toast | Files tab → Trash |
| Deleted an event / list item / note | **Undo toast** right after | everywhere |
| Two phones edit at once | **Versioned saves**: a stale save is refused and retried automatically | built in |
| A data file gets corrupted | **Nightly rolling 7-day copy** of calendar/lists/notes | router: `/mnt/data/backups/appdata-Mon.tgz` … |
| USB stick dies / box dies | **Desktop snapshots** (photos, files, data, router settings) | `setup/backup.sh` |
| Guest or kid wipes things | Optional **household PIN** for every change | `setup/set-pin.sh` |
| Need to rebuild the router | Settings saved in each snapshot (`router-config.tgz`) | `setup/backup.sh` |

**Rule of thumb:** this box is a *drop box*, not your archive. Anything irreplaceable (photos!)
should also live on your computer. Run the backup script regularly.

## 2. Backups

```
./setup/backup.sh 192.168.1.50                 # to ~/homedrop-backups
./setup/backup.sh 192.168.1.50 /mnt/nas/hd     # somewhere else
KEEP=30 ./setup/backup.sh 192.168.1.50         # keep 30 snapshots (default 14)
```
Needs SSH access to the router (use an SSH key so it can run unattended). With `rsync`
installed on both ends (`opkg install rsync` on the router) each snapshot only stores what
changed (hard links); otherwise it falls back to a full `tar` copy.

**Automate it** (desktop, systemd user timer):
```
# ~/.config/systemd/user/homedrop-backup.service
[Service]
ExecStart=%h/Work/homedrop/setup/backup.sh 192.168.1.50
# ~/.config/systemd/user/homedrop-backup.timer
[Timer]
OnCalendar=daily
Persistent=true
[Install]
WantedBy=timers.target
```
then `systemctl --user enable --now homedrop-backup.timer`.

**Restore** (to the same or a replacement router with the drive set up as in README):
```
rsync -a ~/homedrop-backups/latest/ root@192.168.1.50:/mnt/data/     # files, photos, data
# or, without rsync:  tar -C ~/homedrop-backups/latest -cf - appdata photos share thumbs | ssh root@HOST 'tar -C /mnt/data -xf -'
scp ~/homedrop-backups/latest/router-config.tgz root@192.168.1.50:/tmp/ && ssh root@192.168.1.50 'sysupgrade -r /tmp/router-config.tgz && reboot'
```
Restore a single calendar/list file from the router's own rolling copies:
`tar -xzf /mnt/data/backups/appdata-Tue.tgz -C /tmp appdata/calendar.json`

## 3. If the router or its drive dies

1. Keep a **spare prepared drive** (README step 1) and the **OpenWrt 19.07.10 image + checksum**
   saved somewhere safe. Official downloads for this old router will not stay up forever.
2. Flash, run steps 2–4 of the README, `./setup/deploy.sh <ip>`, then restore from the latest snapshot.
3. The drive holds the router's system files (extroot). If the system drive is unplugged the
   router boots into bare flash and the web app is gone until the drive returns. Nothing is lost.
4. Unclean power-offs can leave the ext4 drive needing a check. On a PC: `sudo fsck.ext4 -f /dev/sdX1`
   and `/dev/sdX2`.

## 4. Security checklist (do these once)

- [ ] `passwd` on the router (root password) and switch SSH to keys only
- [ ] Never forward a port from your internet router to HomeDrop (plain HTTP, no real login)
- [ ] Wi-Fi uses WPA2 with a long password; consider a **guest** network for visitors' phones
- [ ] Optional household PIN: `scp setup/set-pin.sh root@IP:/tmp/ && ssh root@IP 'sh /tmp/set-pin.sh 4821'`
  (remove with no argument). It guards *changes*; anyone on your network can still *read*, and
  file download links themselves are not password-protected.
- [ ] iOS Shortcut: if you set a PIN, add header `X-Pin` = your PIN to the "Get Contents of URL" action
- [ ] The Info tab can hold the Wi-Fi password: it's stored on the drive and visible to anyone on the network

## 5. Using the extras

- **Calendar on your phone:** Calendar tab → *Show these in your phone's calendar app* → Subscribe.
  One feed for everything or one per calendar (kids, work…). Updates arrive about hourly.
  (Feeds regenerate whenever someone edits an event, and once per visit to the Calendar tab.)
- **Recurring events:** pick Daily/Weekly/Monthly/Yearly when adding. Deleting a repeating
  event deletes the whole series. (A monthly event on the 31st skips shorter months.)
- **Chores that rotate:** Add chore → Weekly → "Sam, Mia, Dad". Whose turn it is changes every
  Monday; the tick resets each week (or each day for Daily).
- **Recipe → shopping:** open a recipe → *To shopping list* (skips what's already listed) or
  *Plan meal* (adds it to a "Meals" calendar; Today shows "Dinner tonight").
- **Wall display:** Today → *Wall display*, or open `http://<router>/#kiosk` on an old tablet.
  Big clock, weather, events, chores; refreshes every minute. Tap the corner ✕ to exit.
  (iPhone Safari can't go truly full-screen; Add to Home Screen gives a clean full-screen view.)
- **Photo frame:** Photos → *Slideshow*, or `http://<router>/#frame`. Shuffles every photo, 9 seconds each.
  Web pages can't stop a tablet sleeping over plain HTTP, so set the tablet's auto-lock to Never.
- **Fridge sheet:** Info tab → Print. Prints just the Wi-Fi QR code and household info.
- **Weather** needs internet on the viewing device (it calls the free Open-Meteo service);
  the last forecast stays on screen if the connection drops.

## 6. Developing

```
bash tests/run.sh          # server tests (58) + shell and JavaScript syntax checks
python3 mock/serve.py      # run the whole app locally on http://localhost:8080 (data in mock/data)
./setup/deploy.sh IP       # tests, then copy to the router
```
Layout: `www/cgi-bin/api` (server), `www/app.js` (core UI), `www/features.js` (calendar feeds,
Today, slideshow, Info…), `www/boot.js` (start-up), `www/style.css`, `www/qr.js` (third-party,
MIT-licensed "qrcode-generator" 1.4.4, used offline for the Wi-Fi QR code).
