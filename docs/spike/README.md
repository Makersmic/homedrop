# Call test: two computers, directly over Tailscale

Throwaway test for `docs/VIDEO-CALLS-DESIGN.md` (step 0, part B). It answers one question: **can two computers on your Tailscale network open a video call directly, with no outside servers?** It also tries screen sharing.

Nothing is installed and nothing is uploaded. You copy two short codes between the computers yourself. Needs Chrome or Edge (Firefox works but is not the target) on **two desktop computers that are both signed in to Tailscale**: your HomeDrop computer ("A") and another one ("B").

## 0. Before you start (2 minutes)

1. On both: Tailscale is connected. `tailscale status` on A should list B (on Windows: the Tailscale tray icon says Connected).
2. **On A (your HomeDrop computer) open the firewall for the test**, because `ufw` blocks incoming traffic by default and a video call arrives on random UDP ports:
   ```
   sudo ufw allow in on tailscale0 proto udp comment 'call test'
   ```
   (Undo it afterwards, see the last step.) On B (Windows), if a firewall prompt appears for Chrome or Edge, choose **Allow**, including on "public" networks (Tailscale counts as public).
3. Get the page onto B. It is one self-contained file, `docs/spike/webrtc-test.html` (on A: `/home/dad/Work/homedrop/docs/spike/webrtc-test.html`). Any of these:
   * Taildrop: `tailscale file cp /home/dad/Work/homedrop/docs/spike/webrtc-test.html NAME-OF-B:` then accept it on B (it lands in Downloads);
   * email it, or a USB stick, or copy it from HomeDrop's Files page.

## 1. Open the page on both computers

The page must be opened as `localhost` (browsers allow the camera there without a certificate).

* **Linux/Mac:** in the folder that holds the file: `python3 -m http.server 8099 --bind 127.0.0.1`
* **Windows:** in the folder (Shift+right-click > Open in Terminal): `py -m http.server 8099 --bind 127.0.0.1`

Then open **http://localhost:8099/webrtc-test.html** in Chrome or Edge on each computer. (No Python? Try opening the file directly; if the camera button works, that is fine too.)

## 2. Check the page itself (30 seconds)

On each computer press **Run a self-test on this computer**. Expect green **PASS**. If not, copy the report (step 5) and send it; do not continue.

## 3. The real test

Keep **"Use only Tailscale addresses"** ticked on both.

1. On both: press **Start my camera** and allow the camera and microphone.
2. **A:** press **Make the call code**. A long code appears. Copy all of it and send it to B (chat or email).
3. **B:** paste A's code into the **left-hand box under "Computer B"**, press **Make the reply code**, copy the reply and send it to A.
4. **A:** paste B's reply into the box under "Then paste B's reply here" and press **Connect**.
5. Within a few seconds both pages show **PASS: connected directly over Tailscale and video is arriving**, and you each see the other's camera.

If it says FAIL or stays on "Connecting", that is a useful result: note it and go to step 5.

## 4. Screen sharing

On either computer press **Share a tab or screen**, pick a **browser tab** (tick "Also share tab audio" if offered), and see whether the other computer shows it under "What the other computer is sharing". Open a page with a video or scrolling text in the shared tab and judge how sharp and smooth it is. Press **Stop sharing**.

Optional: untick "only Tailscale addresses", repeat steps 3 to 4 and see what a normal home-network call looks like.

## 5. Send me the reports

On **both** computers press **Copy report** and paste the two reports to me. They contain the browser, the connection type and the addresses used. Please also tell me:
* roughly how good the picture and sound were, and how long it took to connect;
* whether A and B are on the same home network, or in different places.

## 6. Clean up

* On A: `sudo ufw delete allow in on tailscale0 proto udp comment 'call test'` (or `sudo ufw status numbered` and delete the "call test" rule).
* Stop the `http.server` windows with Ctrl+C. Delete the downloaded file if you like.
