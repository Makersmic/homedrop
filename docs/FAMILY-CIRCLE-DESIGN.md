# Family Circle: design note

Status: **approved to build, phase 1 (pairing + messages)**. Written 2026-11-29. Later phases (recipes, shared photos) are described so phase 1 does not paint them into a corner.

## 1. What we are building

Several households, each with its own HomeDrop, can be **paired** into a *family circle* and then send each other things. Phase 1: pairing and messages. Phase 2: recipes. Phase 3: shared photo galleries.

Each home stays the owner of its own data. Nothing is merged, mirrored or edited remotely.

**Not goals**: syncing calendars, chores, shopping, notes or settings between homes (merging edits from two homes corrupts data, and most families do not want those shared); a cloud service run by us; reaching your own HomeDrop from outside (separate feature); end-to-end encryption on top of the tunnel (see 4).

## 2. Shape of the solution

```
 Home A (HomeDrop)  <== Tailscale (WireGuard tunnel) ==>  Home B (HomeDrop)
   /circle/v1/*  <---- token-authenticated HTTP ---->  /circle/v1/*
```

* **Transport**: a private network joins the *host computers* (not phones). Tailscale is the default; any VPN that gives each host a reachable address works.
* **Application**: HomeDrop's own server talks to the peer's HomeDrop over a small fixed API, `/circle/v1/*`. Peers authenticate with a per-peer secret token.
* **Delivery**: messages are written to an outbox and delivered in the background, with retries, so a switched-off home simply gets them later.

## 3. Threat model and the rules that follow

Today HomeDrop trusts everyone on the home Wi-Fi: reads are open, writes need an optional PIN. A tailnet is a bigger room (every relative's host). So:

| Risk | Rule |
|---|---|
| A relative's machine (or anything else on the tailnet) browses your HomeDrop and reads notes, Wi-Fi password, photos | **Tailnet source addresses can reach `/circle/v1/*` and nothing else.** Requests from `100.64.0.0/10` or `fd7a:115c:a1e0::/48` get a 403 on every other path. The home LAN is unchanged. |
| A peer does more than send messages | A peer token authorises only the fixed circle endpoints (ping, message, unpair, and later recipe/photo offers). It never reaches stores, files, settings or the update system. |
| Someone guesses a token | 32 random bytes per direction, constant-time compare, per-peer rate limit, failed attempts are slowed. |
| An invite code is leaked | A code is single-use, expires in 30 minutes, and only creates a pairing the owner then sees in the Homes list and can remove. |
| Anyone on the LAN creates invites or sends as your home | Every local circle action needs the household PIN when one is set (same rule as the sitter link and updates). |
| The server is tricked into calling internal addresses (SSRF) | Peer addresses must be http/https with a host; link-local (169.254.x.x) and unspecified addresses are refused; only fixed paths with fixed JSON are ever sent; no redirects are followed. |
| Message flooding or huge bodies | 2000 characters per message, 20 KB request body, 30 messages a minute per peer, 500 messages kept. |
| Text from a peer is shown as HTML | Never. Messages are inserted as text only. |
| Tokens leak through the UI, backups or logs | Tokens live only in `appdata/circle.json` (not in the readable store list), are never returned by any API, and are not logged. The nightly appdata backup does contain them: treat backups as private. |
| Impersonation | A message is attributed to the *peer the token belongs to*, never to a name the sender supplies. |

**What encryption we rely on**: the Tailscale tunnel (WireGuard) encrypts traffic between hosts, so circle traffic is plain HTTP *inside* it. If a different transport is used without encryption, tokens and messages travel in the clear. The UI says so when the address is not a tailnet address.

**Limitation**: the tailnet rule above also stops *you* opening your own HomeDrop UI from your phone over Tailscale. That is a separate "remote access for me" feature and needs its own login; not in phase 1.

## 4. Identity and data

`appdata/circle.json` (managed only by the server, never exposed by the generic API):

```json
{ "self": {"id": "h-…", "name": "Fisher home", "url": "http://omarchy.tail1234.ts.net:8080"},
  "peers": [ {"id":"h-…", "name":"Grandma's house", "url":"http://…", "state":"active|pending",
              "myToken":"…",      // what THEY must present to me
              "theirToken":"…",   // what I present to THEM
              "added": 0, "lastSeen": 0} ],
  "invites": [ {"secret":"…", "expires": 0} ] }
```

`appdata/circle-messages.json`:

```json
{ "inbox": [ {"id","peer","text","ts","read"} ],
  "sent":  [ {"id","text","ts","to":[{"peer","state":"waiting|delivered|failed","at","tries"}]} ] }
```

Both files are written atomically (write temp, rename) under one lock.

## 5. Pairing protocol

Home **A** invites, home **B** joins. Both need an address first (Section 7).

1. A: *Add a home* creates an invite: random 16-byte secret, 30-minute life. The **invite code** is `HD1.` + base64url of `{u: A's address, s: secret, n: A's name}`. It is shown as text and as a QR code.
2. B: pastes the code. B generates `tokenB` (what A must present to B) and stores A as a **pending** peer. B then sends `POST A/circle/v1/pair {secret, id, name, url, token: tokenB}`.
3. A: checks the secret (exists, unexpired) and **consumes it**. A generates `tokenA`, then **calls B back** (`POST B/circle/v1/ping` with `tokenB`) to prove B's address works. If the callback fails the pairing is refused and nothing is stored. Otherwise A stores B as active and replies `{id, name, token: tokenA}`.
4. B stores A as active with `theirToken = tokenA`.

Result: each side holds two tokens and knows the other's address. Removing a home on either side deletes the record and tells the other side (best effort) via `POST /circle/v1/unpair`. Re-pairing is always possible.

## 6. The peer API (`/circle/v1/*`, JSON, `Authorization: Bearer <token>`)

| Endpoint | Auth | Does |
|---|---|---|
| `POST pair` | invite secret | Section 5 |
| `GET/POST ping` | peer token (pending allowed) | returns `{id, name}`; updates *last seen* |
| `POST message` | active peer token | `{id, text, ts}` → inbox. **Idempotent** on `id`, so a retry never duplicates |
| `POST unpair` | active peer token | removes that peer |

Everything else under `/circle/v1/` is 404. Phase 2 adds `recipe`, phase 3 `photo-offer` and a pull endpoint for the files, each on the same pattern.

## 7. Local API and UI

`/api/circle` (needs `X-Requested-With`; changes need the PIN): status (self, peers *without tokens*, inbox, sent, Tailscale state), and actions: `setname`, `seturl`, `invite`, `join`, `unpair`, `send`, `read`, `delete`, `ping`.

**Family tab**: home name and address; the *Homes* list (name, online or last seen, Remove); *Add a home* (create code, or paste a code); the *Messages* feed with a send box (to all homes or chosen homes) and delivery state per recipient (waiting, delivered). New messages also appear on **Today** until marked read. The tab can be hidden in Settings > View.

## 8. Delivery

A background thread wakes every 20 seconds. For each `sent` item with a `waiting` recipient it `POST`s to that peer; success marks it delivered, failure backs off (20 s, 1 min, 5 min, then every 30 min) and gives up after 14 days (`failed`, with a Resend button). A message the peer already has is accepted again harmlessly (idempotent).

## 9. Tailscale automation

`setup/tailscale-setup.sh` does everything it can without a browser:

1. installs Tailscale (package manager first; the official installer as a fallback),
2. enables the `tailscaled` service,
3. joins the tailnet: `--authkey tskey-…` makes a relative's setup **one command with no login**; without a key it prints the one login link,
4. sets `--operator` so HomeDrop may read Tailscale's status (no root needed afterwards),
5. opens the HomeDrop port **only on the tailscale0 interface** if the firewall (ufw) is on,
6. finds this machine's tailnet name and sets it as the home's address in HomeDrop.

What cannot be automated: creating the Tailscale account, and generating the auth key in Tailscale's admin console (you do that once, then send the key to a relative over a private channel; use a **one-time, expiring, tagged** key). Recommended tailnet policy (document in the manual): tag family hosts `tag:homedrop` and allow only `tcp:8080` between them, so a relative's host cannot reach anything else of yours. Tailscale's current free-plan user and device limits should be checked before inviting several families.

The Family tab shows Tailscale's state (not installed / needs login / connected) and a *Use this address* button, so the script is only needed once per machine.

## 10. Failure modes

* **Peer off or unreachable**: messages wait in the outbox; the Homes list shows "last seen …".
* **Address changes** (machine renamed, new tailnet): pairing still holds but delivery fails; the owner changes the address, and the peer must be re-paired. (A later version can send the new address inside an authenticated call.)
* **Clock wrong**: only used for display and invite expiry on the *inviting* machine.
* **Token lost / peer removed on one side**: the other side's calls get 401 and it marks the peer "needs re-pairing".
* **Server restarts mid-delivery**: the outbox is on disk; nothing is lost; duplicates are impossible because of idempotent ids.

## 11. Testing plan

Automated (two real servers on loopback in one test): full pairing; single-use and expired invites; wrong secret; unreachable-callback refusal; message delivery both ways; idempotent retry; outbox delivery after the peer was down; unpair on one side removes both; peer token cannot reach `/cgi-bin/api` or `/files`; tailnet source rule (the range is configurable for tests); size and rate limits; local actions need the PIN; no API ever returns a token. Manual: two real machines over Tailscale (not yet done).

## 12. Phases

1. **Pairing, messages, Tailscale helper** (this build).
2. Recipes (built): "Send to a home" on a recipe. It is queued like a message and arrives in a *Recipes from the family* list that the receiver accepts or dismisses; nothing touches their recipes until they accept. Only title, link (http/https), ingredients, steps and a photo under 500 KB are sent; the photo's type is checked by its first bytes and stored under a generated name; 50 waiting recipes at most.
3. Shared galleries (built): an offer lists file names and sizes (images and videos only, 200 files / 1 GB, 30 days). Nothing moves until the receiver presses Copy; the receiver's server then pulls each file with `POST /circle/v1/photo`, which serves only files named in that offer to the peers it was made for (the path comes from the offer record, never from the request). Files arrive in Files as `fam-<id>-<name>` through a temporary `.part` file, are length-checked, need 200 MB of free space beyond their size, and become a gallery. Resumable: finished files are kept.
4. Built: address-change announcements (a new address is believed only after it answers our token), per-home permissions (messages / recipes / galleries), and "my own Tailscale devices" access. Still later: end-to-end encryption on top of the tunnel; video calls (see the separate note when written).

## 13. Open questions for Mike

* Should received messages also show on the **TV/wall display**? (Default in phase 1: Today page only.)
* Is *one tailnet that you own, with relatives' hosts added* acceptable, or must each family keep its own Tailscale account? (Own accounts need Tailscale's node-sharing, which has more manual steps.)
