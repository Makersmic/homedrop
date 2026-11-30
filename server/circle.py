"""Family circle: pair HomeDrop homes and send each other messages (design: docs/FAMILY-CIRCLE-DESIGN.md).

Everything a peer can do is in peer_*(); everything the owner can do is in local_action(). Tokens never leave this
module except to the peer they belong to.
"""
import base64, hashlib, hmac, ipaddress, json, os, re, secrets, shutil, subprocess, threading, time, urllib.error, urllib.parse, urllib.request

TAILNET = [ipaddress.ip_network("100.64.0.0/10"), ipaddress.ip_network("fd7a:115c:a1e0::/48")]
MAX_TEXT = 2000
MAX_INBOX = 500
MAX_RECIPES = 50
MAX_PHOTO = 500_000
MAX_OFFER = 1 << 30            # 1 GiB per shared gallery
MAX_OFFER_FILES = 200
MAX_OFFERS_IN = 30
OFFER_LIFE = 30 * 86400
MEDIA = re.compile(r"\.(jpe?g|png|gif|webp|heic|heif|avif|bmp|mp4|m4v|mov|webm|ogv)$", re.I)
STORE_UPDATE = None            # set by the server: read-change-write one appdata store with the shared lock
_pulling = set()
MAX_SENT = 200
RATE = 30                      # messages per minute per peer
INVITE_LIFE = 30 * 60
GIVE_UP = 14 * 86400
SCALE = float(os.environ.get("HOMEDROP_CIRCLE_SCALE", "1"))      # tests shrink the waits
BACKOFF = tuple(x * SCALE for x in (20, 60, 300, 1800))
lock = threading.RLock()
_hits = {}                     # peer id -> [timestamps]
_pair_fail = []                # timestamps of failed pairing attempts


class CircleError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.code = code


# ---------- files ----------
def _p(data, name):
    return os.path.join(data, "appdata", name)


def _load(data, name, default):
    try:
        with open(_p(data, name)) as f:
            v = json.load(f)
            return v if isinstance(v, type(default)) else default
    except (OSError, ValueError):
        return default


def _save(data, name, obj):
    os.makedirs(os.path.join(data, "appdata"), exist_ok=True)
    tmp = _p(data, name) + ".tmp"
    with open(tmp, "w") as f:
        json.dump(obj, f)
    os.chmod(tmp, 0o600)
    os.replace(tmp, _p(data, name))


def state(data):
    s = _load(data, "circle.json", {})
    s.setdefault("self", {})
    if not s["self"].get("id"):
        s["self"]["id"] = "h-" + secrets.token_hex(6)
        s["self"].setdefault("name", "")
        s["self"].setdefault("url", "")
        _save(data, "circle.json", {**s, "peers": s.get("peers", []), "invites": s.get("invites", [])})   # the id must stay the same from now on
    s.setdefault("peers", [])
    s.setdefault("invites", [])
    return s


def msgs(data):
    m = _load(data, "circle-messages.json", {})
    m.setdefault("inbox", [])
    m.setdefault("sent", [])
    return m


def recipes_in(data):
    r = _load(data, "circle-recipes.json", {})
    r.setdefault("items", [])
    return r


def offers_out(data):
    o = _load(data, "circle-offers.json", {})
    o.setdefault("items", [])
    return o


def offers_in(data):
    o = _load(data, "circle-offers-in.json", {})
    o.setdefault("items", [])
    return o


def _safe_name(n):
    n = os.path.basename(str(n or "")).strip().replace("\x00", "")
    return n if n and n[0] != "." and len(n) <= 120 and not re.search(r"[\\/]", n) and MEDIA.search(n) else None


def allowed(p, kind):
    return (p.get("allow") or {}).get(kind, True)


def _photo_ext(b):
    if b[:3] == b"\xff\xd8\xff":
        return "jpg"
    if b[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if b[:4] == b"RIFF" and b[8:12] == b"WEBP":
        return "webp"
    return None


def _recipe_out(data, rec):
    """The recipe as sent: only these fields, sizes limited, photo (if small enough) as base64 read from the photos folder."""
    out = {"title": str(rec.get("title", ""))[:100], "url": str(rec.get("url", ""))[:500], "ingredients": str(rec.get("ingredients", ""))[:4000], "steps": str(rec.get("steps", ""))[:8000]}
    if not re.match(r"^https?://", out["url"]):
        out["url"] = ""
    name = os.path.basename(str(rec.get("photo") or ""))
    if name:
        try:
            with open(os.path.join(data, "photos", name), "rb") as f:
                b = f.read(MAX_PHOTO + 1)
            if len(b) <= MAX_PHOTO and _photo_ext(b):
                out["photo_b64"] = base64.b64encode(b).decode()
        except OSError:
            pass
    return out


def from_tailnet(ip, extra=None):
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
        if a.version == 6 and a.ipv4_mapped:
            a = a.ipv4_mapped
    except ValueError:
        return False
    return any(a in n for n in (extra if extra is not None else TAILNET))


_own = {}


def own_device(data, ip):
    """Is this tailnet address one of THIS owner's own devices (same Tailscale user, not a tagged machine)?
    Only when the owner switched 'my own devices may open HomeDrop' on. Family homes' machines should be tagged, so they never match."""
    if not state(data)["self"].get("ownDevices"):
        return False
    hit = _own.get(ip)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    ok = False
    exe = shutil.which("tailscale")
    try:
        if exe:
            me = json.loads(subprocess.run([exe, "status", "--json"], capture_output=True, text=True, timeout=5).stdout)["Self"]["UserID"]
            w = json.loads(subprocess.run([exe, "whois", "--json", ip], capture_output=True, text=True, timeout=5).stdout)
            ok = bool(me) and not (w.get("Node") or {}).get("Tags") and (w.get("UserProfile") or {}).get("ID") == me
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        ok = False
    _own[ip] = (time.time(), ok)
    return ok


# ---------- addresses ----------
def clean_url(u):
    u = (u or "").strip().rstrip("/")
    p = urllib.parse.urlsplit(u)
    if p.scheme not in ("http", "https") or not p.hostname or p.path not in ("", "/") or p.query or p.username:
        raise CircleError("Use an address like http://name.your-tailnet.ts.net:8080")
    try:
        a = ipaddress.ip_address(p.hostname)
        if a.is_link_local or a.is_unspecified or a.is_multicast:
            raise CircleError("That address cannot be used.")
    except ValueError:
        pass
    return f"{p.scheme}://{p.netloc}"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


_opener = urllib.request.build_opener(_NoRedirect)


def call(url, path, token, body=None, timeout=6):
    """POST fixed JSON to a peer. Returns (status, json)."""
    req = urllib.request.Request(url + path, data=json.dumps(body or {}).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer " + (token or ""), "User-Agent": "HomeDrop-circle"})
    try:
        with _opener.open(req, timeout=timeout) as r:
            return r.status, json.loads(r.read(100_000) or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read(10_000) or b"{}")
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, OSError, ValueError):
        return 0, {}


# ---------- what the owner can see and do ----------
_ts = [0, None]


def tailscale():
    if time.time() - _ts[0] < 8 and _ts[1]:
        return _ts[1]
    _ts[1] = _tailscale()
    _ts[0] = time.time()
    return _ts[1]


def _tailscale():
    exe = shutil.which("tailscale")
    if not exe:
        return {"installed": False, "state": "not installed"}
    try:
        r = subprocess.run([exe, "status", "--json"], capture_output=True, text=True, timeout=5)
        j = json.loads(r.stdout or "{}")
    except (OSError, ValueError, subprocess.SubprocessError):
        return {"installed": True, "state": "unknown"}
    st = j.get("BackendState") or "unknown"
    me = j.get("Self") or {}
    return {"installed": True, "state": st, "dns": (me.get("DNSName") or "").rstrip("."), "ip": (me.get("TailscaleIPs") or [""])[0]}


def public_status(data, port):
    s, m = state(data), msgs(data)
    peers = [{"id": p["id"], "name": p["name"], "allow": {k: allowed(p, k) for k in ("messages", "recipes", "photos")}, "url": p["url"], "state": p["state"], "lastSeen": p.get("lastSeen", 0), "added": p.get("added", 0)} for p in s["peers"] if p["state"] == "active"]
    ts = tailscale()
    suggest = (f"http://{ts['dns']}" + ("" if port == 80 else f":{port}")) if ts.get("dns") else None
    names = {p["id"]: p["name"] for p in s["peers"]}
    inbox = [dict(x, from_name=names.get(x["peer"], "A home you removed")) for x in sorted(m["inbox"], key=lambda x: -x["ts"])]
    sent = []
    for x in sorted(m["sent"], key=lambda x: -x["ts"]):
        sent.append({"id": x["id"], "kind": x.get("kind", "message"), "text": ("Recipe: " + x["text"]) if x.get("kind") == "recipe" else x["text"], "ts": x["ts"], "to": [{"peer": t["peer"], "name": names.get(t["peer"], "removed home"), "state": t["state"]} for t in x["to"]]})
    rin = [{"id": x["id"], "from_name": names.get(x["peer"], "A home you removed"), "ts": x["ts"], "recipe": x["recipe"]} for x in sorted(recipes_in(data)["items"], key=lambda x: -x["ts"])]
    oin = [{"id": x["id"], "from_name": names.get(x["peer"], "A home you removed"), "ts": x["ts"], "name": x["name"], "count": len(x["files"]), "size": sum(f["size"] for f in x["files"]),
            "state": x["state"], "got": sum(1 for f in x["files"] if f.get("saved")), "error": x.get("error")} for x in sorted(offers_in(data)["items"], key=lambda x: -x["ts"])]
    oout = [{"id": x["id"], "name": x["name"], "count": len(x["files"]), "size": sum(f["size"] for f in x["files"]), "to": [names.get(i, "removed home") for i in x["to"]], "created": x["created"]}
            for x in offers_out(data)["items"] if x["created"] + OFFER_LIFE * 1000 > time.time() * 1000]
    return {"offers_in": oin, "offers_out": oout, "recipes": rin, "self": {"id": s["self"]["id"], "name": s["self"].get("name", ""), "url": s["self"].get("url", "")}, "peers": peers, "inbox": inbox,
            "ownDevices": bool(s["self"].get("ownDevices")), "unread": sum(1 for x in m["inbox"] if not x.get("read")) + len(rin) + sum(1 for x in oin if x["state"] == "offered"), "sent": sent, "tailscale": ts, "suggest": suggest,
            "encrypted": bool(s["self"].get("url")) and (s["self"]["url"].startswith("https://") or _is_tailnet_host(s["self"]["url"]))}


def _is_tailnet_host(url):
    h = urllib.parse.urlsplit(url).hostname or ""
    return h.endswith(".ts.net") or from_tailnet(h)


def _name(v, what="name"):
    v = " ".join(str(v or "").split())[:40]
    if not v:
        raise CircleError(f"Give this home a {what}.")
    return v


def local_action(data, body, port):
    a = body.get("action")
    if a == "join":                                           # these two call other homes: never while holding the lock
        return _join(data, str(body.get("code") or ""))
    if a == "ping":
        return _ping_all(data, port)
    with lock:
        s = state(data)
        if a == "setname":
            s["self"]["name"] = _name(body.get("name"))
        elif a == "seturl":
            new = clean_url(body.get("url"))
            if s["self"].get("url") and s["self"]["url"] != new:
                for p in s["peers"]:
                    if p["state"] == "active":
                        p["announce"] = True                      # tell each home the new address (retried until it works)
                wake.set()
            s["self"]["url"] = new
        elif a == "owndevices":
            s["self"]["ownDevices"] = bool(body.get("on"))
            _own.clear()
        elif a == "invite":
            if not s["self"].get("name"):
                raise CircleError("Give this home a name first.")
            if not s["self"].get("url"):
                raise CircleError("Set this home's address first (the Tailscale address other homes use to reach you).")
            s["invites"] = [i for i in s["invites"] if i["expires"] > time.time()][-4:]
            inv = {"secret": secrets.token_urlsafe(16), "expires": time.time() + INVITE_LIFE}
            s["invites"].append(inv)
            _save(data, "circle.json", s)
            code = "HD1." + base64.urlsafe_b64encode(json.dumps({"u": s["self"]["url"], "s": inv["secret"], "n": s["self"]["name"]}, separators=(",", ":")).encode()).decode().rstrip("=")
            return {"code": code, "expires": int(inv["expires"] * 1000)}
        elif a == "unpair":
            p = next((x for x in s["peers"] if x["id"] == body.get("id")), None)
            if not p:
                raise CircleError("No such home.", 404)
            s["peers"] = [x for x in s["peers"] if x["id"] != p["id"]]
            _save(data, "circle.json", s)
            threading.Thread(target=call, args=(p["url"], "/circle/v1/unpair", p["theirToken"], {}), daemon=True).start()
            return public_status(data, port)
        elif a == "send":
            text = str(body.get("text") or "").strip()
            if not text:
                raise CircleError("Write a message first.")
            if len(text) > MAX_TEXT:
                raise CircleError(f"Messages can be up to {MAX_TEXT} characters.")
            active = [p for p in s["peers"] if p["state"] == "active"]
            want = body.get("to")
            to = [p for p in active if not isinstance(want, list) or p["id"] in want]
            if not to:
                raise CircleError("There is no home to send to yet. Add one first.")
            m = msgs(data)
            m["sent"].append({"id": secrets.token_hex(8), "text": text, "ts": int(time.time() * 1000), "to": [{"peer": p["id"], "state": "waiting", "tries": 0, "next": 0} for p in to]})
            m["sent"] = m["sent"][-MAX_SENT:]
            _save(data, "circle-messages.json", m)
            wake.set()
            return public_status(data, port)
        elif a == "allow":
            p = next((x for x in s["peers"] if x["id"] == body.get("id")), None)
            if not p or body.get("kind") not in ("messages", "recipes", "photos"):
                raise CircleError("No such home.", 404)
            p.setdefault("allow", {})[body["kind"]] = bool(body.get("on"))
        elif a == "shareoffer":
            alb = next((x for x in _load(data, "albums.json", []) if isinstance(x, dict) and x.get("id") == body.get("album")), None)
            if not alb:
                raise CircleError("That gallery was not found.", 404)
            want = body.get("to")
            to = [p for p in s["peers"] if p["state"] == "active" and isinstance(want, list) and p["id"] in want]
            if not to:
                raise CircleError("Choose a home to share with.")
            files, total = [], 0
            for n in alb.get("items", []):
                nm = _safe_name(n)
                try:
                    st = os.stat(os.path.join(data, "share", nm)) if nm else None
                except OSError:
                    st = None
                if st and os.path.isfile(os.path.join(data, "share", nm)):
                    files.append({"name": nm, "size": st.st_size})
                    total += st.st_size
            if not files:
                raise CircleError("That gallery has no photos or videos yet.")
            if len(files) > MAX_OFFER_FILES or total > MAX_OFFER:
                raise CircleError(f"A shared gallery can hold up to {MAX_OFFER_FILES} files and {MAX_OFFER >> 20} MB. This one is bigger.")
            oid = secrets.token_hex(8)
            o = offers_out(data)
            o["items"] = [x for x in o["items"] if x["created"] + OFFER_LIFE * 1000 > time.time() * 1000][-50:] + [{"id": oid, "name": str(alb.get("name", "Gallery"))[:60], "files": files, "to": [p["id"] for p in to], "created": int(time.time() * 1000)}]
            _save(data, "circle-offers.json", o)
            m = msgs(data)
            m["sent"].append({"id": oid, "kind": "offer", "text": str(alb.get("name", "Gallery"))[:60], "offer": {"name": str(alb.get("name", "Gallery"))[:60], "files": files}, "ts": int(time.time() * 1000),
                              "to": [{"peer": p["id"], "state": "waiting", "tries": 0, "next": 0} for p in to]})
            m["sent"] = m["sent"][-MAX_SENT:]
            _save(data, "circle-messages.json", m)
            wake.set()
            return public_status(data, port)
        elif a == "offer_stop":
            o = offers_out(data)
            o["items"] = [x for x in o["items"] if x["id"] != body.get("id")]
            _save(data, "circle-offers.json", o)
            return public_status(data, port)
        elif a == "offer_get":
            o = offers_in(data)
            it = next((x for x in o["items"] if x["id"] == body.get("id")), None)
            if not it:
                raise CircleError("That offer is gone.", 404)
            if it["id"] in _pulling:
                return public_status(data, port)
            it["state"], it["error"] = "fetching", None
            _save(data, "circle-offers-in.json", o)
            _pulling.add(it["id"])
            threading.Thread(target=_pull, args=(data, it["id"]), daemon=True).start()
            return public_status(data, port)
        elif a == "offer_dismiss":
            o = offers_in(data)
            o["items"] = [x for x in o["items"] if x["id"] != body.get("id") or x["id"] in _pulling]
            _save(data, "circle-offers-in.json", o)
            return public_status(data, port)
        elif a == "sendrecipe":
            rec = next((r for r in _load(data, "recipes.json", []) if isinstance(r, dict) and r.get("id") == body.get("id")), None)
            if not rec or not str(rec.get("title", "")).strip():
                raise CircleError("That recipe was not found.", 404)
            active = [p for p in s["peers"] if p["state"] == "active"]
            want = body.get("to")
            to = [p for p in active if isinstance(want, list) and p["id"] in want]
            if not to:
                raise CircleError("Choose a home to send it to.")
            m = msgs(data)
            m["sent"].append({"id": secrets.token_hex(8), "kind": "recipe", "text": str(rec["title"])[:100], "recipe": {k: rec.get(k, "") for k in ("title", "url", "ingredients", "steps", "photo")}, "ts": int(time.time() * 1000),
                              "to": [{"peer": p["id"], "state": "waiting", "tries": 0, "next": 0} for p in to]})
            m["sent"] = m["sent"][-MAX_SENT:]
            _save(data, "circle-messages.json", m)
            wake.set()
            return public_status(data, port)
        elif a in ("recipe_keep", "recipe_dismiss"):
            r = recipes_in(data)
            gone = [x for x in r["items"] if x["id"] == body.get("id")]
            r["items"] = [x for x in r["items"] if x["id"] != body.get("id")]
            _save(data, "circle-recipes.json", r)
            if a == "recipe_dismiss":
                for x in gone:
                    ph = os.path.basename(str((x["recipe"] or {}).get("photo") or ""))
                    if ph.startswith("rcp-"):
                        try:
                            os.remove(os.path.join(data, "photos", ph))
                        except OSError:
                            pass
            return public_status(data, port)
        elif a in ("read", "delete", "resend", "clearsent"):
            m = msgs(data)
            if a == "read":
                for x in m["inbox"]:
                    if body.get("id") in (None, "all", x["id"]):
                        x["read"] = True
            elif a == "delete":
                m["inbox"] = [x for x in m["inbox"] if x["id"] != body.get("id")]
            elif a == "resend":
                for x in m["sent"]:
                    if x["id"] == body.get("id"):
                        for t in x["to"]:
                            if t["state"] == "failed":
                                t.update(state="waiting", tries=0, next=0)
                wake.set()
            elif a == "clearsent":
                m["sent"] = [x for x in m["sent"] if x["id"] != body.get("id")]
            _save(data, "circle-messages.json", m)
            return public_status(data, port)
        else:
            raise CircleError("Unknown action.")
        _save(data, "circle.json", s)
        return public_status(data, port)


def _ping_all(data, port):
    with lock:
        peers = [dict(p) for p in state(data)["peers"] if p["state"] == "active"]
    res = {}
    for p in peers:
        code, _ = call(p["url"], "/circle/v1/ping", p["theirToken"])
        res[p["id"]] = ("ok" if code == 200 else "needs re-pairing" if code in (401, 403) else "unreachable", code == 200)
    with lock:
        s = state(data)
        for p in s["peers"]:
            if p["id"] in res and res[p["id"]][1]:
                p["lastSeen"] = int(time.time() * 1000)
        _save(data, "circle.json", s)
        out = public_status(data, port)
    for o in out["peers"]:
        o["reach"] = res.get(o["id"], (None,))[0]
    return out


def _join(data, code):
    with lock:
        s = state(data)
    if not s["self"].get("name") or not s["self"].get("url"):
        raise CircleError("Give this home a name and set its address first.")
    try:
        if not code.startswith("HD1."):
            raise ValueError
        raw = code[4:].strip()
        d = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)))
        url, secret, name = clean_url(d["u"]), str(d["s"]), _name(d.get("n"), "name")
    except (ValueError, KeyError, TypeError, CircleError):
        raise CircleError("That is not a valid invite code. Copy the whole code from the other home.")
    if url == s["self"]["url"]:
        raise CircleError("That code is from this very home.")
    mine = secrets.token_urlsafe(32)
    pending = {"id": "", "name": name, "url": url, "state": "pending", "myToken": mine, "theirToken": "", "added": int(time.time() * 1000), "lastSeen": 0}
    with lock:
        s = state(data)
        s["peers"] = [p for p in s["peers"] if p["state"] != "pending"] + [pending]
        _save(data, "circle.json", s)                     # stored first: the other home calls back to check our address
    code_, j = call(url, "/circle/v1/pair", None, {"secret": secret, "id": s["self"]["id"], "name": s["self"]["name"], "url": s["self"]["url"], "token": mine}, timeout=12)
    with lock:
        s = state(data)
        s["peers"] = [p for p in s["peers"] if p["myToken"] != mine]
        if code_ != 200 or not j.get("token") or not j.get("id"):
            _save(data, "circle.json", s)
            why = {0: "Could not reach that home. Is it switched on, and is Tailscale connected on both?", 403: "That invite is used up or has expired. Ask for a new one.",
                   409: "That home could not reach YOU at " + s["self"]["url"] + ". Check this home's address."}.get(code_, j.get("error") or "The other home refused.")
            raise CircleError(why)
        s["peers"] = [p for p in s["peers"] if p["id"] != j["id"]] + [{"id": str(j["id"])[:40], "name": _name(j.get("name") or name), "url": url, "state": "active", "myToken": mine,
                                                                       "theirToken": str(j["token"]), "added": int(time.time() * 1000), "lastSeen": int(time.time() * 1000)}]
        _save(data, "circle.json", s)
    return {"joined": name}


# ---------- what a peer can do (authenticated by token, nothing else) ----------
def _peer_for(s, token, allow_pending=False):
    if not token:
        return None
    for p in s["peers"]:
        if hmac.compare_digest(p["myToken"], token) and (p["state"] == "active" or (allow_pending and p["state"] == "pending")):
            return p
    return None


def _pair(data, body):
    now = time.time()
    with lock:
        _pair_fail[:] = [t for t in _pair_fail if now - t < 60]
        if len(_pair_fail) >= 8:
            return 429, {"error": "slow down"}
        s = state(data)
        sec = str(body.get("secret") or "")
        inv = next((i for i in s["invites"] if hmac.compare_digest(i["secret"], sec) and i["expires"] > now), None)
        if not inv:
            _pair_fail.append(now)
            return 403, {"error": "invite used up or expired"}
        s["invites"] = [i for i in s["invites"] if i is not inv]          # single use, consumed before anything else
        _save(data, "circle.json", s)
    try:
        url, pid, name, theirs = clean_url(body.get("url")), str(body.get("id") or "")[:40], _name(body.get("name")), str(body.get("token") or "")
        if not pid or len(theirs) < 20:
            raise CircleError("bad request")
    except CircleError as e:
        return 400, {"error": str(e)}
    code, _ = call(url, "/circle/v1/ping", theirs)                        # prove their address works (they stored us as pending); no lock held
    if code != 200:
        return 409, {"error": "could not reach you"}
    mine = secrets.token_urlsafe(32)
    with lock:
        s = state(data)
        s["peers"] = [p for p in s["peers"] if p["id"] != pid] + [{"id": pid, "name": name, "url": url, "state": "active", "myToken": mine, "theirToken": theirs,
                                                                     "added": int(now * 1000), "lastSeen": int(now * 1000)}]
        _save(data, "circle.json", s)
        return 200, {"id": s["self"]["id"], "name": s["self"].get("name", ""), "token": mine}


def _address(data, bearer, body):
    """A home says its address changed. We only believe it after the new address answers with our token."""
    with lock:
        p = _peer_for(state(data), bearer)
        if not p:
            return 401, {"error": "unknown or removed home"}
        pid, theirs = p["id"], p["theirToken"]
    try:
        url = clean_url(body.get("url"))
    except CircleError as e:
        return 400, {"error": str(e)}
    code, _ = call(url, "/circle/v1/ping", theirs)
    if code != 200:
        return 409, {"error": "the new address did not answer"}
    with lock:
        s = state(data)
        for x in s["peers"]:
            if x["id"] == pid:
                x["url"] = url
        _save(data, "circle.json", s)
    return 200, {"ok": True}


def photo_file(data, bearer, body):
    """A home that was offered a gallery asks for one file. Returns (status, path, size); the path comes only from our own offer record."""
    with lock:
        p = _peer_for(state(data), bearer)
        if not p:
            return 401, None, 0
        o = next((x for x in offers_out(data)["items"] if x["id"] == str(body.get("offer") or "")), None)
        i = body.get("i")
        if not o or p["id"] not in o["to"] or o["created"] + OFFER_LIFE * 1000 < time.time() * 1000 or not isinstance(i, int) or isinstance(i, bool) or not 0 <= i < len(o["files"]):
            return 404, None, 0
        f = o["files"][i]
    path = os.path.join(data, "share", f["name"])
    try:
        if not os.path.isfile(path) or os.path.getsize(path) != f["size"]:
            return 404, None, 0
    except OSError:
        return 404, None, 0
    return 200, path, f["size"]


def fetch_file(url, token, body, dest, size, timeout=30):
    """Stream one file from a peer into dest. True on success."""
    req = urllib.request.Request(url + "/circle/v1/photo", data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer " + token, "User-Agent": "HomeDrop-circle"})
    try:
        with _opener.open(req, timeout=timeout) as r, open(dest, "wb") as f:
            if r.status != 200 or int(r.headers.get("Content-Length") or -1) != size:
                return False
            got = 0
            while True:
                b = r.read(1 << 20)
                if not b:
                    break
                got += len(b)
                if got > size:
                    return False
                f.write(b)
            return got == size
    except (urllib.error.URLError, OSError, ValueError):
        return False


def _pull(data, oid):
    """Download every file of an accepted offer into the Files folder, then make a gallery out of them."""
    try:
        with lock:
            o = offers_in(data)
            it = next((x for x in o["items"] if x["id"] == oid), None)
            p = next((x for x in state(data)["peers"] if it and x["id"] == it["peer"] and x["state"] == "active"), None)
            if not it or not p:
                if it:
                    it.update(state="failed", error="That home is no longer paired.")
                    _save(data, "circle-offers-in.json", o)
                return
            url, tok, files, name, pname = p["url"], p["theirToken"], [dict(f) for f in it["files"]], it["name"], p["name"]
        share = os.path.join(data, "share")
        os.makedirs(share, exist_ok=True)
        error = None
        for i, f in enumerate(files):
            if f.get("saved"):
                continue
            if shutil.disk_usage(share).free < f["size"] + (200 << 20):
                error = "Not enough free space for these files."
                break
            final = f"fam-{oid[:6]}-{f['name']}"
            part = os.path.join(share, f".{final}.part")
            if not fetch_file(url, tok, {"offer": oid, "i": i}, part, f["size"]):
                try:
                    os.remove(part)
                except OSError:
                    pass
                error = "Could not fetch " + f["name"] + ". The other home may be off; try again."
                break
            os.replace(part, os.path.join(share, final))
            f["saved"] = final
            with lock:
                o = offers_in(data)
                it = next((x for x in o["items"] if x["id"] == oid), None)
                if it:
                    it["files"][i]["saved"] = final
                    _save(data, "circle-offers-in.json", o)
        with lock:
            o = offers_in(data)
            it = next((x for x in o["items"] if x["id"] == oid), None)
            if not it:
                return
            if error:
                it.update(state="failed", error=error)
            else:
                it.update(state="done", error=None)
            _save(data, "circle-offers-in.json", o)
        if not error and STORE_UPDATE:
            saved = [f["saved"] for f in files]
            STORE_UPDATE("albums", lambda a: (a if isinstance(a, list) else []) + [{"id": "f" + oid, "name": (pname + ": " + name)[:40], "items": saved}])
    finally:
        _pulling.discard(oid)


def peer_request(data, path, bearer, body):
    """Handle /circle/v1/<path>. Returns (status, json)."""
    if path == "pair":
        return _pair(data, body)
    if path == "address":
        return _address(data, bearer, body)
    with lock:
        s = state(data)
        p = _peer_for(s, bearer, allow_pending=(path == "ping"))
        if not p:
            return 401, {"error": "unknown or removed home"}
        if path == "ping":
            p["lastSeen"] = int(time.time() * 1000)
            _save(data, "circle.json", s)
            return 200, {"id": s["self"]["id"], "name": s["self"].get("name", "")}
        if path == "unpair":
            s["peers"] = [x for x in s["peers"] if x["id"] != p["id"]]
            _save(data, "circle.json", s)
            return 200, {"ok": True}
        if path in ("message", "recipe", "offer") and not allowed(p, {"message": "messages", "recipe": "recipes", "offer": "photos"}[path]):
            return 403, {"error": "this home does not accept that"}
        if path == "offer":
            now = time.time()
            h = _hits.setdefault(p["id"], [])
            h[:] = [t for t in h if now - t < 60]
            if len(h) >= RATE:
                return 429, {"error": "slow down"}
            h.append(now)
            oid, name, fl = str(body.get("id") or ""), " ".join(str(body.get("name") or "Photos").split())[:60], body.get("files")
            if not (4 <= len(oid) <= 40) or not isinstance(fl, list) or not 0 < len(fl) <= MAX_OFFER_FILES:
                return 400, {"error": "bad offer"}
            files, total = [], 0
            for f in fl:
                nm = _safe_name(f.get("name") if isinstance(f, dict) else None)
                sz = f.get("size") if isinstance(f, dict) else None
                if not nm or not isinstance(sz, int) or isinstance(sz, bool) or sz < 0:
                    return 400, {"error": "bad file in offer"}
                total += sz
                files.append({"name": nm, "size": sz})
            if total > MAX_OFFER:
                return 400, {"error": "offer too big"}
            o = offers_in(data)
            if any(x["id"] == oid and x["peer"] == p["id"] for x in o["items"]):
                return 200, {"ok": True}
            if len(o["items"]) >= MAX_OFFERS_IN:
                return 429, {"error": "too many waiting offers"}
            o["items"].append({"id": oid, "peer": p["id"], "ts": int(now * 1000), "name": name, "files": files, "state": "offered"})
            _save(data, "circle-offers-in.json", o)
            p["lastSeen"] = int(now * 1000)
            _save(data, "circle.json", s)
            return 200, {"ok": True}
        if path == "recipe":
            now = time.time()
            h = _hits.setdefault(p["id"], [])
            h[:] = [t for t in h if now - t < 60]
            if len(h) >= RATE:
                return 429, {"error": "slow down"}
            h.append(now)
            rid, rc = str(body.get("id") or ""), body.get("recipe")
            if not (4 <= len(rid) <= 40) or not isinstance(rc, dict) or not str(rc.get("title", "")).strip():
                return 400, {"error": "bad recipe"}
            r = recipes_in(data)
            if any(x["id"] == rid and x["peer"] == p["id"] for x in r["items"]):
                return 200, {"ok": True}                                         # a retry: already have it
            if len(r["items"]) >= MAX_RECIPES:
                return 429, {"error": "too many waiting recipes"}
            url = str(rc.get("url", ""))[:500]
            clean = {"title": " ".join(str(rc["title"]).split())[:100], "url": url if re.match(r"^https?://", url) else "", "ingredients": str(rc.get("ingredients", ""))[:4000], "steps": str(rc.get("steps", ""))[:8000], "photo": ""}
            b64 = rc.get("photo_b64")
            if isinstance(b64, str) and b64:
                try:
                    raw = base64.b64decode(b64, validate=True)
                    ext = _photo_ext(raw) if len(raw) <= MAX_PHOTO else None
                    if ext:
                        os.makedirs(os.path.join(data, "photos"), exist_ok=True)
                        clean["photo"] = "rcp-" + hashlib.sha1(raw).hexdigest()[:12] + "." + ext
                        with open(os.path.join(data, "photos", clean["photo"]), "wb") as f:
                            f.write(raw)
                except (ValueError, OSError):
                    clean["photo"] = ""
            r["items"].append({"id": rid, "peer": p["id"], "ts": int(now * 1000), "recipe": clean})
            _save(data, "circle-recipes.json", r)
            p["lastSeen"] = int(now * 1000)
            _save(data, "circle.json", s)
            return 200, {"ok": True}
        if path == "message":
            now = time.time()
            h = _hits.setdefault(p["id"], [])
            h[:] = [t for t in h if now - t < 60]
            if len(h) >= RATE:
                return 429, {"error": "slow down"}
            h.append(now)
            mid, text = str(body.get("id") or ""), str(body.get("text") or "").strip()
            if not (4 <= len(mid) <= 40) or not text or len(text) > MAX_TEXT:
                return 400, {"error": "bad message"}
            m = msgs(data)
            if not any(x["id"] == mid and x["peer"] == p["id"] for x in m["inbox"]):         # a retry is accepted again, never stored twice
                m["inbox"].append({"id": mid, "peer": p["id"], "text": text, "ts": int(now * 1000), "read": False})
                m["inbox"] = m["inbox"][-MAX_INBOX:]
                _save(data, "circle-messages.json", m)
            p["lastSeen"] = int(now * 1000)
            _save(data, "circle.json", s)
            return 200, {"ok": True}
    return 404, {"error": "not found"}


# ---------- delivery ----------
wake = threading.Event()


def deliver_once(data):
    """Try every waiting message once. Returns how many are still waiting."""
    with lock:
        s, m = state(data), msgs(data)
        peers = {p["id"]: p for p in s["peers"] if p["state"] == "active"}
        work = []
        now = time.time()
        for x in m["sent"]:
            for t in x["to"]:
                if t["state"] == "waiting" and t.get("next", 0) <= now:
                    work.append((x["id"], x.get("kind", "message"), x["text"], x.get("recipe") or x.get("offer"), t["peer"]))
    with lock:
        s0 = state(data)
        mine = s0["self"].get("url", "")
        ann = [(p["id"], p["url"], p["theirToken"]) for p in s0["peers"] if p["state"] == "active" and p.get("announce")]
    for pid, purl, ptok in ann:                                   # tell homes our new address
        code, _ = call(purl, "/circle/v1/address", ptok, {"url": mine})
        if code in (200, 400, 401, 403):                          # done, or the other home refused: stop asking. 409/unreachable: try again later
            with lock:
                s1 = state(data)
                for p in s1["peers"]:
                    if p["id"] == pid:
                        p["announce"] = False
                _save(data, "circle.json", s1)
    results = []
    for mid, kind, text, rec, pid in work:                        # network calls happen outside the lock
        p = peers.get(pid)
        if not p:
            code = -1
        elif kind == "offer":
            code, _ = call(p["url"], "/circle/v1/offer", p["theirToken"], {"id": mid, "name": (rec or {}).get("name", text), "files": (rec or {}).get("files", [])})
        elif kind == "recipe":
            code, _ = call(p["url"], "/circle/v1/recipe", p["theirToken"], {"id": mid, "recipe": _recipe_out(data, rec or {})}, timeout=20)
        else:
            code, _ = call(p["url"], "/circle/v1/message", p["theirToken"], {"id": mid, "text": text})
        results.append((mid, pid, code))
    with lock:
        m = msgs(data)
        s = state(data)
        now = time.time()
        for mid, pid, code in results:
            x = next((y for y in m["sent"] if y["id"] == mid), None)
            t = next((y for y in (x["to"] if x else []) if y["peer"] == pid), None)
            if not t:
                continue
            if code == 200:
                t.update(state="delivered", at=int(now * 1000))
                for p in s["peers"]:
                    if p["id"] == pid:
                        p["lastSeen"] = int(now * 1000)
            elif code in (-1, 401, 403) or now - x["ts"] / 1000 > GIVE_UP:
                t.update(state="failed", at=int(now * 1000))
            else:
                t["tries"] = t.get("tries", 0) + 1
                t["next"] = now + BACKOFF[min(t["tries"] - 1, len(BACKOFF) - 1)]
        _save(data, "circle-messages.json", m)
        _save(data, "circle.json", s)
        return sum(1 for x in m["sent"] for t in x["to"] if t["state"] == "waiting")


def start_delivery(data):
    def run():
        while True:
            wake.wait(20 * SCALE)
            wake.clear()
            try:
                deliver_once(data)
            except Exception:
                pass
    threading.Thread(target=run, daemon=True).start()
