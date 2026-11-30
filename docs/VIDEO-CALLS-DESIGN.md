# Video calls between homes: design note

Status: **decisions recorded (section 0); nothing is built.** Written 2026-11-29, updated after Mike's answers. It extends `FAMILY-CIRCLE-DESIGN.md` (pairing, tokens, the tailnet rule) and assumes you have read it.

Facts below that depend on browser or Tailscale behaviour are marked **(verify)**. They are the reason the first step is a small experiment, not code (section 11).

## 0. Decisions so far (Mike, 2026-11-29)

1. **Group size:** up to **4 people** in the first release (direct browser-to-browser). A bigger-room server (LiveKit) stays a later phase.
2. **Desktop only.** No phone and no tablet support. The call buttons and ringing are hidden on touch devices and the call page explains "Calls are for computers". This removes the hardest problems in this note (phone browser quirks, the Tailscale app on phones, no push notifications). Sections 3 and 8 are written with that in mind.
3. **HTTPS certificates through Tailscale:** yes. Accepted: the machine and network names appear in public certificate logs.
4. **TV:** the TV is expected to be a Raspberry Pi (or similar) with a **keyboard and mouse**, so it can answer like any computer: a simple on-screen prompt, no remote-control page needed. It needs Tailscale installed and a browser that may play the ring (section 8c).
5. **Ring tones:** users can choose them (section 8c).
6. **Screen sharing is in the first release**, because families will browse pages together (section 8d).
7. **Features:** basic ones only, taken from what people expect of similar apps (section 8b); everything else is already covered by other parts of HomeDrop (messages, files, galleries).
8. **Still assumed, not yet confirmed:** public STUN servers stay **off** (private default; the experiment tells us whether anything is lost).

## 1. What we are building

A call button in the Family tab. Press it, pick homes (or everyone), and a call page opens with everyone's video and sound. Other homes see a ringing banner and press Join. It must work for **three or more people**, in a household that has no cloud account and no company server in the middle.

Goals: private (nothing leaves the family network except what the browsers need to find each other), no extra accounts, free, works on a computer and, as far as possible, a phone.

Non-goals for the first versions: phones and tablets, recording, chat inside the call beyond sending a link (use Family messages), calls with people who are not paired homes, virtual backgrounds, anything that needs a cloud service.

## 2. The three hard problems

1. **Browsers only allow the camera and microphone on a secure page** (https, or `localhost`). HomeDrop is plain `http://homedrop.local`, so the camera is blocked today.
2. **Video must travel between homes**: each home is behind its own router.
3. **More than two people**: every extra person multiplies the traffic, unless a server mixes it.

## 3. Problem 1: HTTPS

Tailscale can issue a real certificate for a machine's name (`tailscale cert omarchy.tail1234.ts.net`) once *MagicDNS* and *HTTPS Certificates* are switched on in the Tailscale admin console. The certificate is free and browsers trust it.

Decisions:

* **HomeDrop terminates TLS itself** on a second port (8443), using the certificate files from `tailscale cert`. We do **not** put `tailscale serve` in front, because then every request arrives from `127.0.0.1` and the tailnet rule in `FAMILY-CIRCLE-DESIGN.md` section 3 (judging by the source address) would see everyone as local and open the whole app to the family network. Keeping our own TLS keeps real source addresses.
* The plain-http port stays for ordinary use (files, calendar). Only the call page *needs* https.
* A renewal job re-runs `tailscale cert` (certificates last about 90 days) and HomeDrop reloads the files without a restart. `setup/tailscale-setup.sh` gains a `--https` step.
* The call page and its signalling are served only on the https port, only to your own devices, and only the existing `/circle/v1/*` surface is reachable from other homes.

Consequences to accept:

* **Certificate names are published.** Public certificate logs list `machine.tailnet.ts.net`. The tailnet name and machine name become public, though not the contents. Pick neutral machine names.
* **A device must be able to resolve and reach the `ts.net` name.** That name only resolves inside the tailnet, so **every computer that makes calls needs Tailscale installed** (free; the HomeDrop host already has it). Phones are out of scope (decision 2), which removes the awkward case of a phone on home Wi-Fi.
* **The HomeDrop computer itself needs no certificate at all.** `http://localhost:8080` counts as a secure page, so calls made from a browser on the host work on plain http. That makes the first working version simpler (host-only calls), with HTTPS added for *other* computers and the Raspberry Pi TV (build order, section 11).

## 4. Problem 2: getting video between homes

WebRTC sends video **directly between the browsers** (encrypted end to end between the two browsers with DTLS-SRTP), after a short "signalling" exchange that sets up the path. For the path, browsers try a list of candidate addresses.

* **Both devices on the tailnet** (computers, and phones with the Tailscale app): the candidates include their `100.x.x.x` Tailscale addresses, which are directly reachable, so the call goes straight over Tailscale. No STUN or TURN server is needed. (verify: that browsers offer the Tailscale interface as a candidate, especially Safari and Chrome on iPhone, where the VPN interface may be hidden. This is the single most important thing the first experiment must settle.)
* **If a direct path is not possible**: fall back to a **relay**. Options in order of preference: a small TURN server (`coturn`) on one home's computer, reachable over the tailnet, with short-lived credentials HomeDrop mints; or public STUN servers, which tell their operator (for example Google) that your IP address is making a call. The default will be **no public STUN**; it becomes an explicit setting with a plain-language warning.

## 5. Problem 3: more than two people

| | **Mesh** (every browser talks to every other) | **SFU** (one server forwards streams) |
|---|---|---|
| How | Each person sends their video N-1 times | Each person sends once to the server; the server forwards |
| Works well up to | about **4 people** | 8 to 15 or more |
| Needs | nothing new | a server program on one home's computer, and every participant able to reach it |
| Privacy | end to end between browsers | the server home can see the media (it decrypts and forwards) |
| Cost to build | low | medium (install, tokens, TLS, firewall) |

Rough numbers for mesh at 720p: about 1.5 Mbps up per other person, so 4 people is about 4.5 Mbps up per home, fine on most connections; 6 people would be 7.5 and the CPU load of encoding several streams becomes the limit on old laptops and phones.

**Recommendation: build mesh first (up to 4), design the room and signalling layer so the media side can be swapped, and add an SFU as phase 2 when someone needs 5+.** The candidate SFU is **LiveKit** (open source, one program, has a browser SDK, uses signed tokens that HomeDrop can mint). (verify its licence and its default ports at the time.) Jitsi is heavier (several components, Java) and mediasoup needs a Node service we would have to write; LiveKit is the least work. An SFU adds: a download/installer step, a shared key stored in HomeDrop, TLS for its websocket (the same certificate), and ports opened on the tailnet interface only.

You said you expect calls of more than two people. Mesh up to 4 covers most family calls (two grandparents, two kids' homes). If you expect 5 and up regularly, tell me and I will move the SFU earlier.

## 6. Signalling: how the call is set up

Browsers cannot find each other alone; they exchange small messages (an *offer*, an *answer* and *ICE candidates*). We carry them over the pairing we already have.

```
 Your browser --(https, your own server)--> your HomeDrop --(circle API, token)--> their HomeDrop --(server-sent events)--> their browser
```

* Browser to its **own** server: a normal request to send, and **server-sent events** (a one-way stream) to receive. This needs no library (Python's standard server handles a few such streams, one thread each) and is enough for a family.
* Server to server: a new peer endpoint `POST /circle/v1/call` on the same pattern as messages: peer token, rate limit, size limit, `allow` permission (a new "may call me" toggle under *May send me*), idempotent ids.
* A call has an id and a list of participants (device + home). A device's messages go to its home server, which forwards to the home of the addressed participant. Two devices in the same home talk through their shared server.
* **Ringing** is a call-invite signal. Any open HomeDrop page of the called home shows a banner: *"Grandma's house is calling. Join / Decline"*. It also sends a Family message "Missed call from …" if nobody joins within 60 seconds.

## 7. Security rules

| Risk | Rule |
|---|---|
| Strangers ring you | Only paired, active homes with *may call me* on can start a call; a peer token reaches only the circle endpoints. |
| Joining a call you were not invited to | A call has a random id; joining needs the id **and** being an invited, paired home. |
| Camera or microphone switched on without you knowing | Browsers ask permission and show an indicator. HomeDrop **never auto-answers** and never turns on a camera because a call came in. The wall display (TV) shows a ring but cannot answer by itself. |
| Eavesdropping | Mesh: DTLS-SRTP end to end between browsers. SFU: encrypted to the server, which is a home you trust; the call page says which mode a call is in. |
| Address leak | No public STUN by default (section 4). Candidates only contain tailnet addresses unless you turn a fallback on. |
| Abuse and floods | One active call per home, 4 participants (mesh), call invites limited per minute, invites time out. |
| The tailnet rule | Unchanged: other homes reach `/circle/v1/*` only. The call page is served to your own devices and is never reachable by a relative's machine. |
| Certificate or key theft | The certificate key file is private to the HomeDrop user (mode 600), never in a backup of `appdata`, never served. |
| Logs | Calls are not recorded or logged beyond "who called whom, when, for how long" in the Family list. |

## 8. What the user sees (overview; details in 8b to 8d)

* **Family tab:** *Start a call* next to each home and *Call everyone*. A small status per home: online and able to call (tailnet reachable) or not.
* **Call page** (`/call.html`, https only): a grid of faces, mute, camera off, leave, and a clear label *"Private: direct between your devices"*. Later: screen share, switch camera on phones.
* **Ringing:** a banner on any open HomeDrop page, a sound (only after the user has interacted with the page once, because browsers block sound otherwise), and a missed-call message.
* **Limit to state plainly:** HomeDrop has no push notifications, so a computer that does not have a HomeDrop page open will **not** ring. The caller can also send a message ("calling now"). The TV/Raspberry Pi display keeps a HomeDrop page open all day, so it rings.
* **Raspberry Pi TV:** rings and shows the answer prompt like any computer; it is answered with the mouse or keyboard.

## 8b. Basic features (from what similar apps offer)

I compared what people expect from FaceTime, Google Meet, Zoom, Jitsi and WhatsApp desktop calls, and kept the small core.

**In the first release**
* **Before joining ("check your camera"):** a preview with camera, microphone and speaker pickers, a mic level meter, and *Join with camera off* / *Join muted*.
* **In the call:** mute, camera on/off, leave, a **call timer**, a **tile per person** with their home's name, a "muted" mark and a **highlight on whoever is speaking**, and a **connection-quality dot** per person.
* **Layouts:** automatic grid; **pin** one person large (the others become a strip); **full screen**; when someone shares their screen it becomes the large view with faces in a strip.
* **Add a home mid-call:** a button rings another paired home into the same call (up to 4 people).
* **Reconnect:** if a person's connection drops, they are shown as "reconnecting" and rejoin without a new ring.
* **Do not disturb:** per device; calls then go straight to a "missed call" message instead of ringing. Optional quiet hours.
* **Missed call and call history:** a Family message "Missed call from Grandma", and a short list of recent calls (who, when, how long).
* **Audio only** (the quality fallback and a choice at the prompt).
* **Browser noise handling:** echo cancellation, noise suppression and automatic gain are switched on through the browser's own settings (no extra software).
* **Share a link:** a button that sends the link you paste to everyone in the call as a Family message (cheap, since messages exist).

**Left out on purpose (later, or already covered elsewhere)**: recording, virtual or blurred backgrounds, reactions and raise-hand, in-call chat (Family messages do this), captions, whiteboard, breakout rooms, scheduling (Calendar does this), remote control of someone else's screen (a security risk, never planned).

## 8c. Ring tones and the answer prompt

* **Built-in tones** made by the page itself with the browser's audio engine (no sound files, so no copyright or download): *Classic ring, Soft chime, Marimba, Retro bell, Gentle rise, Doorbell*, and **Silent (visual only)**. Each has a Preview button.
* **Your own tone:** pick an audio file (`.mp3`, `.ogg`, `.wav`, `.m4a`) already in Files, the same way fonts and backgrounds work.
* **Per device, not per household:** the kitchen Pi and an office computer can differ. Stored in the browser; **volume** and **ring for 15 / 30 / 45 / 60 seconds** are per device too.
* **Per caller (optional):** a different tone for each paired home, so you know it is Grandma before you look.
* **The prompt:** a clear banner on whatever page is open: *"Grandma's house is calling"* with **Answer**, **Answer with camera off**, and **Decline**, usable by mouse or keyboard (Enter = Answer, Esc = Decline). Nothing opens the camera until you press Answer. If nobody answers in time, the caller gets "No answer" and the home gets a missed-call message.
* **Browser rule to plan for:** browsers refuse to play sound on a page nobody has touched. On normal computers that is solved once ("Enable call sounds" button in Family, remembered). On a Raspberry Pi kiosk the setup script launches the browser with the flag that allows autoplay (`--autoplay-policy=no-user-gesture-required`), so it rings after a reboot with nobody present.

## 8d. Screen sharing

* A **Share screen** button in the call. The browser asks what to share: a whole screen, a window, or a **browser tab** (best for "browsing pages together": a tab can include its sound, such as a video playing in it, and nothing else on the desktop leaks).
* **One presenter at a time.** Starting a share asks the current presenter to stop first. Everyone sees *"Grandma's house is sharing"*, with the shared view large and faces in a strip. The presenter sees a clear "You are sharing" bar and a **Stop sharing** button (the browser also shows its own stop control).
* **Tuned for reading pages:** high resolution, low frame rate (text stays sharp without saturating a home upload); for a video the presenter can choose "optimise for motion".
* **Warning before the first share (shown once):** "Everything in the window or screen you pick is visible to the call, including notifications. Sharing a single tab is safest."
* **Bandwidth:** with direct connections, a share is sent separately to each other person; a presenter with 3 viewers uploads roughly 3 times a single share. Fine for pages; the page limits video when the connection is weak and says so.
* **No remote control**, no recording, no automatic start.
* Needs a secure page like the camera does (so the same host-localhost or https rule applies). Desktop browsers only; this is why desktop-only is a good fit.

## 9. Failure modes

* **Camera blocked or no https:** the call page says exactly why and what to do (install Tailscale on this phone; open the https address).
* **No path between two devices:** shows "Could not connect directly", offers the relay setting if configured.
* **Someone's computer is off:** the home shows offline; calling it only sends a "missed call" message.
* **Certificate expired:** the Family tab shows a warning two weeks before expiry and the setup script renews it.
* **Weak connection or slow machine:** the page lowers video quality automatically and offers *audio only*.
* **Browser quirks:** desktop Chrome, Edge and Firefox are the tested set; Safari on a Mac is best-effort (stricter autoplay and screen-share prompts). Phones and tablets are not supported and the buttons are hidden there.

## 10. Testing plan

Automated:
* **Signalling relay** between two real servers on loopback (as in the circle tests): offer, answer and ICE candidates arrive in order, only for invited homes, with the PIN, token, size, rate and permission rules, idempotent retries, unpair mid-call.
* **A real call between two headless Chromium pages** on loopback using Chromium's fake camera and microphone (`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`). `localhost` counts as secure, so this runs in the test suite with no certificate and proves the page, the signalling and the media actually connect (and that a received track has frames).
* Certificate loader and renewal job with a throwaway self-made certificate.

Manual, once, before release: two real computers on a real tailnet; three and four people; a Raspberry Pi TV ringing after a reboot; a screen share of a tab with sound; a call with one home behind a strict router.

## 10b. Firewall and findings from the spike so far

* **A video call arrives on random UDP ports**, so a host firewall (ufw is on here) blocks it by default. Opening *all* inbound traffic on the Tailscale interface would also expose every other service on the computer (SSH and so on) to the whole family network, which we do not want. The plan: tell Chrome/Edge to use a **fixed UDP port range** (the browser policy `WebRtcUdpPortRange`, for example 50000-50100) and open only that range, **UDP only, on `tailscale0` only**. The setup script does both. For the first experiment, a temporary "UDP on tailscale0" rule is used and then removed.
* **Self-test on this computer (done):** two peers inside one page connected over this machine's Tailscale address with no STUN, and both a camera line and a shared-screen line delivered video. (This does not cross a firewall or a second machine; that is what the two-computer test is for.)
* **Build lesson from writing the test page:** the *answering* side must reuse the lines (media sections) the offer created and attach its camera and microphone to them. If it adds its own lines first, browsers pair them wrongly and the screen-share line silently carries nothing. The real call code does it the same way.

## 11. Build order

0. **Spike (throwaway code).** *Part A is done:* on this computer, Chromium with no STUN server offered ICE candidates for the Tailscale interface (`100.87.8.73` and the `fd7a:115c:a1e0::` IPv6 address), so direct paths over Tailscale are available to desktop Chrome. *Part B (needs a second computer on your tailnet):* open the same test page on both (each on its own `localhost`, no certificate needed) and confirm the two actually connect and exchange video. This also tells us if a relay (coturn) is needed.
1. **Signalling and a 1:1 call from the host computer** (plain `localhost`, no HTTPS yet): peer endpoint, event stream, call page, ringing prompt, ring tones, the pre-join check.
2. **Mesh to 4:** tiles, speaking highlight, pin, quality dot, audio only, add-a-home, reconnect, missed calls and history, do-not-disturb.
3. **Screen sharing** (tab, window, screen), presenter layout, warning, bandwidth limits.
4. **HTTPS in HomeDrop** (port 8443, certificate fetch and renewal, setup step) so **other computers and the Raspberry Pi TV** can call; Pi kiosk script with autoplay.
5. **Relay (coturn)** only if the spike or real use shows it is needed.
6. **SFU (LiveKit) for 5+**, behind the same room and invite layer.
7. The automated two-browser test runs from step 1 onward and grows with each step.

## 12. Open questions that remain

1. **Public STUN:** I am assuming **off**. Say so if you would rather allow it as a fallback.
2. **Second computer for the experiment:** which machine on your tailnet can I ask you to run the test page on? (Your Windows laptop `dadslaptop` shows offline.) Any desktop with Chrome or Edge works.
3. **Names of the ring tones:** are the six built-in ones enough to start, or do you want a different mood (more modern, more old-phone)?
4. **How many Raspberry Pi TVs** do you expect per home, and does the Pi run its own HomeDrop or just a browser pointed at the desktop's HomeDrop? (It matters for the certificate: a browser-only Pi needs Tailscale installed on the Pi.)

## 13. What happens next

With your answers, step 0 part B is the only thing waiting on you: run the test page on a second computer on your tailnet. I can write that page and the three-line instructions, and it runs without HTTPS. Then I build steps 1 to 4 in order, with the automated two-browser test from the first step.
