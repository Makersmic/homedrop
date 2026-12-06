# HomeDrop user manual

HomeDrop is a small web app for your home network. Everyone in the house opens the same page on their phone, tablet or computer and shares:

- **Files, photos and videos**: drop them in from any device, view them in a gallery, download them again.
- **A family board**: shared calendar, shopping list, chores that rotate between people, notes, recipes, weather.
- **A wall display**: put it on an old tablet or a TV and it becomes a family dashboard.
- **A Project Map** (optional): a Gantt-style chart of your own projects, with checklists, notes and files for each item.

Everything is stored on the computer that runs it. There is no account, no cloud and no internet needed (only the weather uses the internet).

![Today](images/today.png)

> **Honest status.** HomeDrop is a hobby project, built and tested on one Linux computer (Arch Linux, Python 3.14, Chromium). The web app, the server and the tests are exercised there. The Raspberry Pi and router installers in `setup/` are written but have **not** been run on real hardware. macOS and Windows are untested. See [Platform support](#2-what-you-need).

---

## Contents

1. [Getting around](#1-getting-around)
2. [What you need](#2-what-you-need)
3. [Install](#3-install)
4. [Open it from your phone](#4-open-it-from-your-phone)
5. [The tabs](#5-the-tabs)
6. [Themes, backgrounds and fonts](#6-themes-backgrounds-and-fonts)
7. [Wall display and photo frame](#7-wall-display-and-photo-frame)
8. [The Project Map](#8-the-project-map)
9. [Safety: the PIN and who can see what](#9-safety-the-pin-and-who-can-see-what)
10. [Your data, backups and updates](#10-your-data-backups-and-updates)
11. [Troubleshooting](#11-troubleshooting)
12. [Reference](#12-reference)
13. [Credits](#13-credits)

---

## 1. Getting around

**On a computer or tablet** there is a rail down the left side: Today, Calendar, Gallery, Weather, Shopping, Chores, Recipes, Notes, Babysitter, Projects and **Settings**. Choosing Settings slides out a second rail with **Theme, View, WiFi, Photos, Files and Info**.

**On a phone** the same things sit in a bar along the bottom: Today, Calendar, Gallery, Shopping and **More**. More opens a sheet with the rest. Settings shows its four pages as a strip across the top of the screen.

![Phone](images/phone-today.png) ![Phone settings](images/phone-settings.png)

The four coloured tiles at the top (Files, Today, Buy, Chores) are live counts and also shortcuts: tap one to jump to that page.

Handy habits:

- Almost everything you delete can be **undone** with the button that appears at the bottom of the screen for a few seconds.
- Press **Esc** to close pop-ups and full-screen viewers.
- Every page has an address you can bookmark, for example `http://homedrop.local/#calendar`. See [Reference](#12-reference).

---

## 2. What you need

| You need | Notes |
|---|---|
| A computer that is on whenever you want to use HomeDrop | Linux with **systemd** (a normal desktop or a small server). It is the "server": the data lives on it. |
| `python3`, `bash`, `curl` | Almost certainly installed already. |
| `avahi-utils` (optional) | Lets phones use the name `homedrop.local` instead of an IP address. |
| `ufw` (optional) | If you use a firewall, the network script below opens the right port. |
| `node` (optional) | Only used by the automated tests. |
| A home network | Phones and the server must be on the same Wi-Fi or network. |

**Platform support.** Tested: Arch Linux with a Chromium browser. Not tested: macOS, Windows (WSL might work), Raspberry Pi OS, OpenWrt routers. The installers for a Raspberry Pi (`setup/pi/`) and an MR3020 router (`setup/`, `README.md`) are in the repository but unproven. If you try one and something fails, please open an issue with the error text.

**Browsers.** Any recent Chrome, Edge, Firefox or Safari. Photos from iPhones (HEIC) show on Apple devices but not in every PC browser; the "Shrink photos" switch converts them to JPEG as they upload.

---

## 3. Install

```bash
git clone https://github.com/Makersmic/homedrop.git
cd homedrop
./server/install-home-server.sh
```

That sets HomeDrop up as a background service that starts when the computer starts. It does not need `sudo`. When it finishes it prints the addresses to use. By default:

- The page is at `http://localhost:8080/` on that computer.
- Your data is in `~/homedrop-data` (change it with `./server/install-home-server.sh 8080 /path/to/data`).
- A nightly copy of your calendar, lists, notes and theme is kept in `~/homedrop-data/backups`.

**Make it reachable from phones (one command that needs your password):**

```bash
sudo ./server/setup-network.sh
```

This opens the firewall for **your home network only** (it works out your network range for you; pass one yourself if it guesses wrong, for example `sudo ./server/setup-network.sh 10.0.0.0/24`), lets the service use port 80, and restarts HomeDrop there. Afterwards the address is simply **`http://homedrop.local/`**.

Without that command everything still works on the server itself, and phones can reach `http://<server-address>:8080/` if your firewall allows it.

**Check it is running**

```bash
systemctl --user status homedrop        # the web app
journalctl --user -u homedrop           # its log
```

**Give the server a fixed address.** In your home router's settings, reserve an address for the server (a "DHCP reservation"), so a phone bookmark never goes stale.

> **Never forward a port from your internet router to HomeDrop.** It is plain HTTP with an optional PIN, designed for a home network, not for the internet. See [Safety](#9-safety-the-pin-and-who-can-see-what).

---

## 4. Open it from your phone

1. Join the same Wi-Fi as the server.
2. Open `http://homedrop.local/` (or the address the installer printed).
3. **Add it to the home screen** for an app-like icon and a full-screen page:
   - iPhone: Share button, then **Add to Home Screen**.
   - Android: browser menu, then **Add to Home screen** or **Install app**.

Some older Android versions cannot find `.local` names; use the numeric address instead.

**Send photos straight from an iPhone** without opening the page: see the *iPhone: dropping photos cleanly* section in `README.md` for the Shortcuts recipe.

---

## 5. The tabs

### Today

The home screen: any **messages** someone posted for the family (see Notes), the date and clock, today's weather, **dinner tonight** (from the Meals calendar), today's and tomorrow's events, this week's chores and the shopping list. Tick a chore or a shopping item right here.

**Wall display** (the link in the top tile) turns this page into a big read-only dashboard. See [section 7](#7-wall-display-and-photo-frame).

### Calendar

![Calendar](images/calendar.png)

A shared month calendar. **Days that have events get an orange border** (and a small coloured square for each calendar).

- Tap a day to see its events below the month; add one with **Add event** (title, time, which calendar, who it is for, and optionally repeat daily, weekly, monthly or yearly).
- **Several calendars**, each with its own colour: Family, Kids, Work, Meals, whatever you like. The chips above the month show or hide each one.
- Deleting a repeating event deletes the whole series.
- **Phone calendar:** *Show these in your phone's calendar app → Subscribe* gives a link your phone's own calendar app can subscribe to, one for everything or one per calendar. It updates about hourly.

### Gallery

![Gallery](images/gallery.png)

Every photo and video in HomeDrop, newest first. Filter with **All / Photos / Videos**.

- Tap a tile for the full-screen viewer. Swipe (or use the arrow keys) to move on. Videos play with the normal controls.
- **Slideshow** shuffles your photos full screen, nine seconds each.
- In the viewer, **Set as background** makes that photo or video the background for every screen (see [section 6](#6-themes-backgrounds-and-fonts)). A message with **Undo** appears.
- **Download** saves the original file.
- The Gallery is for looking. To delete, use **Settings → Photos** or **Settings → Files**.

Videos from some phones (for example iPhone HEVC `.mov`) may not play in every desktop browser. Download them if the viewer says it cannot play them.

### Weather

A seven-day forecast. Search for your town the first time. It uses the free Open-Meteo service from the **browser**, so the phone or computer needs internet; the last forecast stays on screen if the connection drops.

### Shopping

One shared list. Add items, tick them off as you shop, delete with Undo. Recipes can add their ingredients here.

### Chores

Chores that **rotate**. Add a chore, choose daily or weekly, and list the people (for example `Sam, Mia, Dad`). Whose turn it is changes on its own, and the tick resets each day or week.

![Chores](images/chores.png)

### Recipes

Two kinds of recipe: **pin a web page** (title and link), or **write your own** with a photo. Search them. On a recipe you can **add its ingredients to the shopping list** (items already listed are skipped) or **plan the meal** on the Meals calendar, which then shows as "Dinner tonight" on Today.

### Notes

A message board for the house. Newest first; delete with Undo.

![Notes](images/notes.png)

**Post a note on the Today page.** When you write a note, the box beside **Post** lets you also show it on the Today page for **1 day** or **1 week**. A message stays up for at least a full day (24 hours from when you post it) and then drops off Today by itself; the note stays on the Notes page. The wall display shows messages in large type, so it works as a family noticeboard.

On any older note you can use **Post on Today · 1 day** or **· 1 week**. A note that is already up shows "On Today until …", and a 1-day message has **Make it 1 week**. To take a message down early, delete the note (use Undo if you change your mind).

### Babysitter

![Babysitter](images/sitter.png)

One page with everything a sitter needs. You fill it in once and update it each time.

- **This visit**: when, where you are, when you will be back, anything else tonight.
- **Tonight's checklist**: things for the sitter to tick off (dinner eaten, bath done, medicine given, kids in bed). Big tick boxes; each tick records the time. **Clear all ticks for a new evening** resets it.
- **Sitter link**: a separate web address for the sitter (see below).
- **Emergency and contact numbers**: each number is a tap-to-call link on a phone. Quick chips (Mom, Dad, Poison control…) fill in the name, and **Copy household info from the WiFi tab** brings in the numbers you already keep there.
- **The kids**: name, age, bedtime, **allergies and medicine** (shown in a red-edged box so it stands out) and notes such as routines and comfort items.
- **Instructions**: house rules and routine, as a numbered list you can reorder with the arrows.
- **Schedule**: times and what happens then (bath at 7, lights out at 8).
- **Meal plan**: what the kids can eat. **Add today's and the next two days' meals from the Meals calendar** copies your planned dinners in as ordinary lines you can edit.
- **Anything else**: pets, Wi-Fi, the TV rules, where the torch is.

Switch **Edit / Sitter view** at the top. **Sitter view** hides every edit control and uses larger text, so you can hand over the phone. **Print for the sitter** prints that read-only version on one sheet for the fridge or the counter.

![Sitter view](images/sitter-view.jpg)

Removing a line has an **Undo**. Everything is saved on the server as you go, so any phone in the house shows the same page.

#### The sitter link

In Edit mode, **Sitter link → Create sitter link** makes a private web address such as `http://homedrop.local/s/<a long secret>/`. Pick how long it works (12 hours, 24 hours, 3 days, 1 week, or until you turn it off). Then **Copy** it to text the sitter, or show the **QR code** for them to scan.

![What the sitter sees on the link](images/sitter-link.jpg)

What the sitter gets: only the Babysitter page, with no menu and no other part of HomeDrop, and they can **tick the checklist** (you see the ticks and times on your own page). The page refreshes by itself when you change something. They can print it.

What the link does and does not protect:

- The link can show and change only the Babysitter page and the checklist ticks. It cannot reach your files, calendar, notes or settings through the link.
- **Turn off** or **New link (old one stops)** kills the old address immediately; a timed link stops by itself.
- Anyone who has the link can use it, so send it only to the sitter and turn it off afterwards.
- It does **not** hide the rest of HomeDrop from someone on your home Wi-Fi: they can still open the main address. If that matters, put sitters on a guest Wi-Fi network.
- If you have a household PIN, creating or turning off the link asks for it. The sitter never needs the PIN.

### Projects

Shows the **Project Map**, if you installed it. See [section 8](#8-the-project-map). If the `gantt/` folder is not there, this item simply does not appear.

### Apps

A shelf of small tools that run inside HomeDrop. Pick one to open it; **◀ Apps** brings you back to the shelf. You can hide the tab in Settings > View.

**Hull Designer** is a web version of *Hulls* by Gregg Carlson (Carlson Design), a classic free program for designing hard-chine plywood boats. It opens and saves his `.hul` files, so your library of designs works as it is.

- **Four stages, in the order you work** (the bar under the title): **1 Shape** (draw the hull lines), **2 Build** (skin, seams and joinery), **3 Float** (weights, trim and water), **4 Output** (cut sheets and files). Each stage shows only its own views and controls, so nothing is in the way. The title bar keeps the file actions (New, Open, Saved designs, Save) and the **Full size / Scale model** switch.
- **Layout:** on a wide screen the drawing fills the window and the controls for the stage hover over its right edge; **Controls ▸** folds them away. On a phone they sit below the drawing.
- **Four linked views** at the top: Section (looking from behind), Profile (side), Plan (from above) and 3D. Drag any square to move that point; the other views follow. In Section view, pick which bulkhead to work on. Scroll (or pinch on a phone) to zoom and drag the background to pan. Arrow keys nudge the selected point (Shift = 1 in, Alt = 1/16 in); in 3D they turn the boat.
- **Hull card**: number of chines (2 to 10), the station (distance from the stem) of each bulkhead, a lock for fore/aft moves, and **Length overall**, which rescales the whole boat. Show numbers as decimal inches, inches and eighths, or millimetres. You can type `5-4` (5 1/2) or `5-0+` (5 1/16).
- **Water and stability**: it finds how deep the boat floats from the weights, or you can give a waterline height. Heel and pitch show the righting arm. It assumes the hull weight is spread evenly through its volume, so treat it as a design estimate.
- **Weights on board**: see how the boat sits with an engine, tank, battery, person or cooler aboard. Drag one from the **Weights on board** card onto the drawing (plan, profile, section or 3D), or tap it to add it in its usual place. Each has a simple shape in proportion to the boat: an outboard hangs on the transom with its leg in the water, an inboard sits on the bottom, a person sits on a seat. Then:
  - while you drag one in from the shelf, a see-through ghost of the model follows the pointer over the drawing (in every view), snapped to where it would sit, and the boat stays exactly where it is; it settles only when you let go. The same holds while you drag a placed weight around;
  - drag it around in the plan, profile or 3D view (arrow keys nudge it, Delete removes it), or pick a place from its list: centre of the boat, bow, forward, aft, stern, on the transom, port side, starboard side, or on the centreline; **Exact position** gives numbers;
  - type its weight (pounds, or kilograms in millimetre mode);
  - tick **Let the boat settle** and the boat floats where its centre of buoyancy (**B**) sits straight under its centre of gravity (**G**): you see the heel, the trim (bow up or down), the draft at each end and the lowest freeboard, and in 3D the boat tips into a level water surface. If the weights are too far to one side for the hull to balance, it says it capsizes and to which side.
  - **Boat weight** is the empty hull and fixed gear. The first guess comes from the panel area (plywood, framing and epoxy); put in your own figure. Its centre of gravity is assumed to be at the middle of the hull's volume.
  - Weights and their places are saved with the design in HomeDrop and kept in the browser's draft, but they are not part of the `.hul` file.
- **Scale model mode** (**Full size / Scale model** at the top): for radio-controlled and scale boats. The design is the model, so lengths and weights are shown in millimetres and grams by default (each mode remembers its own units, and you can mix: lengths in inches, centimetres or millimetres; weights in pounds, ounces, kilograms or grams). The parts shelf switches to real radio-control parts at their real size and weight, which do not shrink with the hull: LiPo 2S, 3S and 4S packs and a NiMH pack, ESCs (30, 60 and 120 A), brushed and brushless motors with their shafts, standard and micro servos, a receiver, lead ballast, a crew figure, a scale outboard and an "other part". Place them like any weight.
  - Set **Scale 1 : N** and the readouts add the full-size boat it stands for: length, beam, displacement, and hull speed for the model and the full-size boat (speed scales with the square root of N, weight with the cube).
  - The empty model's weight comes from the Build stage (skin material, thickness and panel area): press **Use as the boat weight** there, then put in your own figure once you have weighed the hull.
  - Type the real boat's **prototype displacement** and it tells you what the model should weigh to sit on the same lines, and how much ballast to add (or how much too heavy it is).
  - **Shrink hull to 1:N** turns a full-size design (and its weights, by the cube of the ratio) into the model in one step; **Enlarge** reverses it. Real parts keep their own weight. **New** in scale mode starts a 1:N starter skiff.
- **Build (stage 2)**: how the boat is made.
  - **Skin and bulkheads**: material (plywood, balsa, PVC foam, MDF, ABS, glass and epoxy, 3D print), skin thickness, bulkhead thickness and where a bulkhead sits on its station (centred, or with its forward or aft face on it). The hull lines are taken as the **outside** of the skin: the 3D view shows the real thickness, bulkheads are cut to the **inside** of the skin, and the skin weight comes from area × thickness × density (**Use as the boat weight** sends it to the Float stage).
  - **Seams and joinery**: one choice per seam: the keel line, each chine, stem and transom, and the bulkheads. Seams can be **stitch and glue** (holes), **finger joint** (interlocking fingers, for a laser-cut model; needs a keel panel on the keel line), **butt joint with a backing strip** (the strips are listed as parts), or **glue only**. Bulkheads can be **tabs through slots** in the skin (slots are as wide as the bulkhead is thick plus a clearance for the laser's kerf) or glue only.
  - **Stitch holes**: pattern (single row, staggered, double row, or pairs for a wire loop), hole diameter, spacing along the seam, distance in from the edge, how far to keep clear of the ends, the path (follow the edge exactly, or smoothed), and closer spacing near the ends where the panels curve most. The two panels of a seam get holes at the same distances along it, so they line up.
  - **Tabs, fingers and strips**: tab width and spacing, slot clearance, finger length, backing strip width.
  - **Bulkheads**: choose the design's own stations (BH 2 to 4 and the extra frames) or **my own list**: add a bulkhead (it goes in the biggest gap), or **Space evenly** to drop in any number (1 to 60) between the stem and transom, and edit each one's station. Each bulkhead is a **solid plate**, a **closed ring (O)** (a rib round the edge with a top bar and the middle cut away) or an **open ring (U)** (the same rib with no top bar), with a rib width you set; you can override the shape per bulkhead. Rings that are too small for a rib stay solid and say so in Panels. Bulkheads are cut to the inside of the skin, so the number you add is the number of parts in Panels, Sheets and the cutting files.
  - **Runners and notches**: strips of wood that run the length of the boat along the inside of the skin, for strength or as rails to mount things on later: a keel runner, a runner along any chine, a sheer clamp, or a runner part-way across any panel (set its position in %). Give each a width and depth; every bulkhead is notched so the strip passes through (a corner pocket at a chine, a straight notch on a panel). The strips are listed in Panels and the cut list as stock strips with their length, and are not laid out on sheets.
  - **Construction view** (next to 3D): the cut bulkheads, runners and end plates assembled in 3D, so you can see the skeleton before you cut anything. Turn the **skin Off**, **See-through** or **Solid**, and switch the runners, the stem and transom plates and the labels on or off. Rotate and zoom like the 3D view.
  - **Panels** shows every part flattened with its holes, slots, tabs and fingers, its thickness and how each edge is joined (click a part to enlarge it). In **Scale model** mode the starting values are 1.5 mm ply, 3 mm bulkheads, 1 mm holes and bulkhead tabs; at full size 6 mm ply, 12 mm bulkheads and 3 mm holes every 100 mm.
- **Float (stage 3)**: the Weights on board, Water and stability, and Scale model cards described above.
- **Output (stage 4)**: **Sheets** is a rough lay-out on sheets of any size (default 4 × 8 ft, or 600 × 300 mm in scale mode); pieces longer than a sheet are cut into parts that overlap for a scarf joint. **Export** has the files: the design (.hul), the 3D model (STEP, DXF), **cutting files for a laser or CNC** (DXF layers CUT, HOLES, SLOTS, MARKS and SHEET, or one SVG per sheet), a cut list (CSV) and an offsets list for hand marking.
- **3D lighting**: in the 3D view tick **Lighting** for a light you can aim (direction and height), with brightness, ambient light, shine and a warm tint. A small dial in the corner shows where the light comes from.
- **Export STEP** (Output > Export): saves the hull as a `.stp` file for CAD programs such as FreeCAD or Fusion: a closed solid of flat panels, in millimetres, stem at the origin with X along the length, Y to starboard and Z up. Designs with a pinched bow or stern can come out as an open surface that needs repair in CAD (you are told when that happens).
- **History**: who made the original program and where it came from.
- **Data table** (Shape stage): a table of every point of the five main bulkheads.
- **Files**: **Download .hul** (Output > Export) saves a file the original program can open. **Open .hul file** reads one or many (pick a whole folder of designs; choose one from the list). **Save to HomeDrop** keeps the design on your server for everyone at home; **Saved designs** lists and reopens them. Your work in progress is also kept in this browser, so closing the tab does not lose it.

Not carried over from the original: nesting by hand, plotter files, the people figures, VRML output, and the sail-rig and ballast fields (they are read and written back unchanged, but cannot be edited yet).

### Settings

Settings has four pages on its own rail.

**Theme** is described in [section 6](#6-themes-backgrounds-and-fonts).

**WiFi** has two cards. *Guest Wi-Fi code*: type your Wi-Fi name and password and it draws a QR code guests can scan to join. *Household info*: numbers and notes a babysitter or guest might need (doctor, neighbour, poison control). **Print fridge sheet** prints just those two on one page. The Wi-Fi password is stored on the server and visible to anyone who can open this page, so use it for a guest network.

![WiFi](images/info.png)

### Theme: where it applies, and corners

- **Use these settings on**: *Every screen* means one theme for the whole household, TV included (it is kept on the server). *This device only* gives just this phone or computer its own colours, background and corners; nobody else sees them. If a picture you chose does not show on another phone, you probably previewed it without pressing **Apply**, or that phone is set to This device only.
- **Corners**: turn on *Rounded corners* and slide to choose from 0 to 32 px. Panels get the full amount; buttons and boxes a gentler one. Saved themes remember the corners.

### Your own fonts

In **Theme > Your fonts** press **＋ Add a font…** and choose a `.woff2`, `.woff`, `.ttf` or `.otf` file (up to 3 MB). It is saved in Files and appears in the **Titles** and **Regular text** lists under *Your fonts*. Pick it, then press **Apply**. Remove a font with its **Remove** button (anything using it goes back to the standard font). Up to 12 fonts. Only add fonts you are licensed to use. A font file does not travel inside a downloaded theme file, and the Babysitter link page uses a standard font.

### View: choose your tabs

**Settings > View** lists every tab with a switch. Switch one off and it disappears from the rails and the phone bar (and its card disappears from Today). Nothing is deleted; switch it back on any time. Today, Settings, Theme, View and Info always stay. Like the theme, you can apply it to *Every screen* or *This device only*, so you can tidy your wife's phone without touching yours.

### Your own galleries

In **Gallery**, the chips along the top are *All, Photos, Videos* and then your galleries. Press **＋ New gallery**, give it a name, then **＋ Add photos and videos** and tick the ones you want (pick as many as you like, then Done). Inside a gallery you can **Rename** it, **Delete gallery** (the photos stay; there is an Undo) or start a **Slideshow** of just that gallery. Opening any photo shows an **Add to gallery** menu; inside a gallery it also shows **Remove from gallery**. One photo can be in several galleries.

### Family: connect homes and send messages

The **Family** tab joins your HomeDrop to relatives' HomeDrops. Each home keeps its own photos, calendar and lists; homes send each other **messages, recipes and photo galleries**. The design, including the security rules, is in `docs/FAMILY-CIRCLE-DESIGN.md`.

**1. Connect the computers (once per computer).** Homes talk over a private network called Tailscale, so nothing is opened to the internet. Run `./setup/tailscale-setup.sh` in the HomeDrop folder. It installs Tailscale, joins the network, opens HomeDrop's port only on the Tailscale side, and puts this home's address into HomeDrop. The first computer prints one login link. For a relative's computer, create a **tagged, one-time, expiring auth key** in the Tailscale admin console (tag it `tag:homedrop`) and have them run `./setup/tailscale-setup.sh --authkey tskey-...`: no login needed. Send the key privately. (`--dry-run` shows what it would do.)

**2. Name the home.** In Family, type a name ("Fisher home") and press Save. If the address box is empty, press *Use …ts.net…* to fill in this computer's Tailscale address.

**3. Pair.** On one home press **Invite a home**: you get a code (and a QR). Send it to the other home privately. On the other home press **I have a code**, paste it and press Join. The code works once and expires after 30 minutes. Both homes then show each other as *online*. **Remove** on either side unpairs both.

**4. Message.** Type in the Messages box and Send (to all homes, or pick some). A home that is switched off gets the message when it is back; the list shows *delivered* or *waiting*. New messages appear on the other home's **Today** page and as a number on the Family tab until marked read.

**5. Share a recipe.** Open any recipe and press **Send to a home**, choose who, and Send. They get a copy (with the photo if it is under 500 KB) in a *Recipes from the family* box at the top of their Recipes tab, and a note on Today. They press **Save to my recipes** to keep it or **Not now** to delete it. Your own recipe is never changed, and nothing is added to their recipes until they say so.

**6. Share a gallery.** In **Gallery**, open one of your own galleries and press **Share with a home**. The other home sees it under *Photos from the family* in its Family tab (and on Today) and chooses **Copy to my HomeDrop**. Nothing is copied until they say yes. The files arrive in their Files folder, named `fam-…`, and become a gallery called "Home name: Gallery name" with a progress count while copying; a home that is off can try again later (finished files are kept). A shared gallery can hold up to 200 files and 1 GB, and stays available for 30 days. **Galleries you are sharing** lists what is on offer, with **Stop sharing**. Only the files in that gallery can be fetched, only by the homes you chose.

**7. Choose what each home may send you.** In the Homes list, press **May send me** under a home and untick Messages, Recipes or Photo galleries. That home's attempts then show "could not deliver" on its side.

**8. If a home's address changes** (you move the computer, rename it, join a new network), change it in *This home's address* and Save. Other homes are told automatically and only accept the new address once it answers, so a mistyped address does not cut you off.

**Safety.** Other homes can only send messages, recipes and galleries you offered; a Tailscale address can reach nothing else on your HomeDrop, so a relative's computer cannot browse your photos or notes. If you also want to open your own HomeDrop from your phone over Tailscale, switch on *Let my own Tailscale devices open HomeDrop normally* in Family. That works only for devices signed in as you and not tagged, so give family computers a tagged key. Recommended Tailscale access rule: allow family computers to reach each other only on port 8080. Messages are encrypted by the Tailscale tunnel; HomeDrop warns if the address is not a Tailscale one.

### Info: version and updates

**Settings > Info** shows which version you run and whether it is the newest. *Check now* asks GitHub; a newer version shows what changed.

- **Update now** downloads and installs the newest release. HomeDrop restarts for a few seconds and the page reloads.
- **Update automatically** checks once a day and installs a newer version between 2 and 5 in the morning.
- **Update from a file**: download the update (`.tar.gz` or `.zip`) from the releases page and drop it on the box (or tap it to choose a file). HomeDrop reads it first and tells you its version, then you press Install. GitHub's own "Source code" files work too.
- **Go back**: HomeDrop keeps a copy of the version it replaced; *Go back to x.y.z* puts it back.

What an update touches: only HomeDrop's program files. Your photos, files, calendar, lists, notes, theme, galleries and the Project Map's `data.js` / `notes.json` are never changed. Update files are checked before anything is copied (no links, nothing outside HomeDrop's folders), and if copying fails the old version is put back.

**A PIN is required.** An update replaces the program that runs on your computer, so HomeDrop refuses to update until a household PIN exists, and asks for it every time. Set or change it in the *Household PIN* card on the same page. A copy marked as a development copy (a file named `.dev-copy` in the HomeDrop folder) never updates itself.

If HomeDrop does not come back after an update: stop it, unpack `~/homedrop-data/backups/code-previous.tgz` over the HomeDrop folder (`tar -xzf ... -C <homedrop folder>`), and start it again.

**For whoever publishes HomeDrop**: put the new number in `VERSION`, run `setup/make-update.sh` (it runs the tests and builds `dist/homedrop-<version>.tar.gz`), then publish a GitHub release tagged `v<version>` and attach that file. The release is what *Check now* and *Update now* read.


**Photos** shows only the pictures, as thumbnails, with the viewer and a **Delete** button. (Thumbnails are made once, by the first browser that opens this page, so the first visit with many photos is slower.)

![Photos](images/photos.png)

**Files** is where you add things.

![Files](images/files.png)

- **＋ Add photos & files** opens your device's picker. On an iPhone you can choose Photo Library, take a photo or choose a file.
- On a computer you can also **drag files onto the page**.
- Tick **Shrink photos first** to resize photos and turn iPhone HEIC into JPEG before they upload. It remembers your choice.
- Each upload shows its progress. Files are never overwritten: a second file with the same name becomes `name (2).ext`.
- Click a file to download it. **Delete** moves it to the **Trash**, where it stays for 30 days; from there you can **Restore**, delete for good, or empty the Trash.
- The free space on the drive is shown at the top.

---

## 6. Themes, backgrounds and fonts

**Settings → Theme** controls how HomeDrop looks.

![Theme](images/theme.png)

**Look** chooses **Match device**, **Night** or **Day**. This is remembered per browser (so the TV can stay dark while a phone is light).

**Theme** is a gallery of colour themes: HomeDrop's own look plus 23 more (Pistachio Panic, Cold Boot, Neon Swapfile and so on). Tap one to **preview** it across the whole app. Nothing is kept until you press **Apply**; **Revert** undoes the preview. Applying saves the theme **on the server for everyone**, including the wall display. Each theme has a night version and a day version.

**Text** sets a text colour (with a warning if it is hard to read) and two typefaces: one for **titles** and one for **regular text**. Sixteen typefaces are included and work offline. The "poster" faces are only offered for titles.

**Background picture or video.** Pick a photo or video from your files (or **＋ Add a picture…** to upload one), then choose:

- **How it is shown:** fill the screen (crops the edges), fit the whole picture, stretch, actual size, or tile (pictures only).
- **Panel opacity:** from 100% down to 30%. Lower it to let the background show through the panels; keep it high where you need to read.

![Background](images/theme-background.png)

A **video** background plays silently on a loop behind everything. It uses the browser's video decoder, so a very large video on a weak device can feel heavy; a short, small clip is best. If your computer is set to "reduce motion", the video is shown as a still frame.

**Tweak colours** opens twelve colour pickers for the look you are on. Any change turns the theme into "your own colours".

**Save and share** saves what you see as a named theme (kept on the server), **downloads** it as a file, or **loads** a theme file someone gave you. A theme file carries the colours, fonts and how to show the background, but not the picture itself.

---

## 7. Wall display and photo frame

**Wall display.** On Today, choose **⛶ Wall display**, or open `http://homedrop.local/#kiosk` on the screen you want to use. It shows a big clock, weather, events, chores and shopping and refreshes every minute. Click the **✕** in the corner (or press Esc) to leave. In a portrait window it re-arranges into two columns.

**Photo frame.** Open `http://homedrop.local/#frame`, or use **Slideshow** in the Gallery. A tablet's screen will still go to sleep: set its auto-lock to Never.

**A TV.** The simplest way is to open the wall-display address in the TV's own browser, or to plug a small computer into the TV that opens it full screen. The repository contains an installer for a Raspberry Pi that does exactly this (`setup/pi/`, with notes in `setup/pi/README-PI.md`); it is **untested on real hardware**. The TV display is **read only**; add events and chores from a phone.

![Wall display on a portrait screen](images/wall-display-portrait.png)

---

## 8. The Project Map

The Project Map is an optional extra for people who juggle several projects. It lives in the `gantt/` folder and appears in HomeDrop as the **Projects** tab. It is also a normal web page at `/gantt/`.

![Project Map](images/map-chart.png)

### What you see

- One row for each task, grouped under project names. **Every row has a number** down the left.
- A bar for each task. The colour says its **status**: Done, Built (made but not yet proven in real use), Active, Blocked, Planned, Parked or Idea.
- A dotted red line from a task's last activity to today means it has **gone quiet** (nothing for 10 days). A teal dotted line means built and **waiting for proof**.
- The tiles at the top count tasks by status; click one to filter. Click a project or group name to fold it.
- Click any bar or name to open its **report** on the right.

### The report for an item

![Report](images/map-report.png)

A poster-style header, three rings (Built, Proven, Checklists), a timeline, what the item comes after and what it unblocks, and then everything you can edit:

- **Next steps, Waiting on and Proof checks**: three checklists. Click any text to edit it (Enter saves, Esc cancels), tick items off, remove with ×, add your own at the bottom. The coloured chip says who owns each one; click it to change owner.
- **Files**: drag files onto the box. They are saved in `attachments/<item-id>/` next to the project's own folder, and listed under the item and under "All files for this project". The × only removes a file from the list; the file stays on disk.
- **Notes & thoughts**: dated notes.
- **Session log**: entries tagged **Worked, Didn't work, Pitfall** or **Lesson**. This is the raw material for looking back over a year.
- **Edit this item**: rename it, change its status or dates, **move it to a position number**, or remove it (items you added).
- The summary line at the top of a report is also editable.
- The expand button makes the report full width.

### Adding and ordering items

Click **＋ Add item** (top left). Give it a name, a status and dates.

**Where it goes** is decided by the **Position #** field. Rows are numbered down the left of the chart; type a number and the new item is placed **just before that row, in that row's project and group**. Leave the field empty to choose a project and group yourself and add it at the end of that group (you can make a new group). The same number works for existing items: open an item, use **Move to position #**, and it goes there.

Numbers are recalculated whenever something is added or moved, so always check the number you can see on screen.

### Where the data lives

- `gantt/data.js` is **yours**: one `T(...)` line per task, written in plain JavaScript. The installer starts you from `gantt/data.example.js`. Edit it by hand, or let a person or an assistant keep it up to date. `owners: ["Me", "Partner"]` near the bottom sets who can own a task.
- `gantt/notes.json` holds everything you do on the page: ticks, notes, files, session log, and items you add, move or edit. It sits on top of `data.js`, so the two never overwrite each other.
- Neither file is published if you share the project: both are in `.gitignore`.

Add a session-log entry from the command line (useful for scripts or assistants):

```bash
python3 gantt/pmnote.py list [project-id]                       # items and their ids
python3 gantt/pmnote.py log <item-id> worked|failed|pitfall|lesson "What happened"
python3 gantt/pmnote.py note <item-id> "A note"
python3 gantt/pmnote.py add <project-id> "<group>" "<name>" [--status planned] [--start 2026-12-01] [--end 2026-12-07] [--before <item-id>] [--note "text"]
```

`add` puts a new item at the end of the group you name (a new group name creates the group), or just before `--before <item-id>` in that item's project and group. It prints the new item's id. Dates default to today and a week later.

**Safety.** Anyone who can open HomeDrop can read the Project Map. Changes need the household PIN if you have set one ([section 9](#9-safety-the-pin-and-who-can-see-what)).

---

## 9. Safety: the PIN and who can see what

- **Who can use it:** anyone who can reach the server on your network can read everything and, unless you set a PIN, add, change and delete things. The Wi-Fi password only protects the Wi-Fi itself.
- **The household PIN** (optional) is required for every change: uploads, deletes, edits. Reading stays open. Each phone is asked for it once and remembers it. To set it:

  ```bash
  echo 4821 > ~/homedrop-data/appdata/.pin        # choose your own
  chmod 600 ~/homedrop-data/appdata/.pin
  ```

  To remove it, delete that file. Use letters and digits, at least four.
- **Download links are not protected:** the PIN guards changes, not reading. Anyone on the network who knows a file's address can download it.
- **Uploaded web pages never run.** Files guests upload are served as downloads inside a sandbox, so a stray `.html` file cannot do anything to the app.
- **Plain HTTP.** Fine on a home network. Do not expose HomeDrop to the internet. If you want to reach it away from home, use a private network tool such as Tailscale rather than opening a port.
- The WiFi tab can hold your guest Wi-Fi password; anyone who can open the page can see it.

---

## 10. Your data, backups and updates

**Where things are** (with the default install):

| What | Where |
|---|---|
| Files you shared | `~/homedrop-data/share/` |
| Recipe photos | `~/homedrop-data/photos/` |
| Thumbnails | `~/homedrop-data/thumbs/` |
| Trash | `~/homedrop-data/trash/` |
| Calendar, lists, notes, babysitter page, recipes, theme | `~/homedrop-data/appdata/*.json` |
| The current sitter link (secret and expiry) | `~/homedrop-data/appdata/sitterlink.json` |
| Nightly copies (7 days) of `appdata` | `~/homedrop-data/backups/appdata-Mon.tgz` … |
| Project Map data and edits | `gantt/data.js`, `gantt/notes.json` |

**Back up.** The nightly copy protects against one corrupted file, not against the disk dying. Copy the whole folder somewhere else regularly, for example:

```bash
rsync -a ~/homedrop-data/ /path/to/another/disk/homedrop-data/
```

To restore, stop the service (`systemctl --user stop homedrop`), put the folder back, and start it again. Treat HomeDrop as a **drop box, not an archive**: irreplaceable photos should also live somewhere else.

**Update.**

```bash
cd homedrop
git pull
./server/install-home-server.sh        # safe to run again; it keeps your data
```

**Run the tests** (optional): `bash tests/run.sh`.

**Uninstall.**

```bash
systemctl --user disable --now homedrop projectmap homedrop-mdns homedrop-backup.timer
rm ~/.config/systemd/user/homedrop*.service ~/.config/systemd/user/homedrop-backup.timer ~/.config/systemd/user/projectmap.service
```

Your data folder is left alone; delete it yourself if you want it gone.

---

## 11. Troubleshooting

| Problem | Try |
|---|---|
| The page does not open on a phone | Is the phone on the same Wi-Fi? Did you run `sudo ./server/setup-network.sh` (firewall)? Try the numeric address from the installer instead of the name. |
| `homedrop.local` does not work | Install `avahi-utils` on the server and run the installer again. Some older Android versions cannot resolve `.local`; use the IP address. |
| "storage not mounted" or errors saving | Check `journalctl --user -u homedrop`. Make sure the data folder exists and you own it. |
| Changes are refused ("pin required") | A PIN is set. Open the page on that device and enter it when asked, or remove the file in section 9. |
| A video does not play | The browser cannot decode that format (common with iPhone HEVC on a PC). Download it, or re-save as MP4 (H.264). |
| Photos show grey squares | Thumbnails are being made; give it a moment. HEIC photos may not preview on non-Apple devices. |
| The weather says unavailable | The viewing device has no internet. The last forecast is shown when it has one saved. |
| The Projects tab says the service is not running | `systemctl --user status projectmap`, then `systemctl --user restart projectmap`. |
| The background is slow or jerky | Use a smaller picture, or a short, low-resolution video. Or lower the panel opacity less. |
| I need to start over with the look | Settings → Theme → Save and share → **Back to HomeDrop's own look**, then Apply. |

If something is broken, `journalctl --user -u homedrop -n 50` and the browser's developer console are where the error text is.

---

## 12. Reference

**Ports and names**

| | |
|---|---|
| Web app | port 80 after `setup-network.sh`, otherwise 8080 |
| Project Map service | port 8077 on the server only (HomeDrop passes requests to it) |
| Name | `homedrop.local` (announced by `homedrop-mdns.service`) |

**Services** (all `systemctl --user …`): `homedrop`, `projectmap`, `homedrop-mdns`, and the timer `homedrop-backup.timer`.

**Page addresses** (add to the end of the web address)

`#today`, `#calendar`, `#gallery`, `#weather`, `#shopping`, `#chores`, `#recipes`, `#notes`, `#family`, `#sitter`, `#projects`, `#apps` (and `#apps/hulls` opens the Hull Designer), `#theme`, `#view`, `#wifi`, `#info`, `#photos`, `#files`, `#kiosk` (wall display), `#frame` (photo frame).

**Folders in the project**

| | |
|---|---|
| `www/` | the web app (plain HTML, CSS and JavaScript; no build step) |
| `www/cgi-bin/api` | the one server-side script (bash) |
| `server/` | the home-computer server and its installers |
| `gantt/` | the Project Map |
| `setup/` | the older router and Raspberry Pi installers, backup and PIN scripts |
| `tests/` | automated tests (`bash tests/run.sh`) |
| `docs/` | this manual |

---

## 13. Credits

- Typefaces are bundled unmodified from [Fontsource](https://fontsource.org/) under the SIL Open Font License 1.1; the licence texts are in `www/fonts/LICENSES.txt`.
- The colour themes come from Rhino Studio by Makersmic.
- Weather data comes from [Open-Meteo](https://open-meteo.com/).
- The Hull Designer app is a new implementation of the ideas and file format of *Hulls* by Gregg Carlson (Carlson Design), whose published `.hul` format description makes this possible. No code from the original is used.
