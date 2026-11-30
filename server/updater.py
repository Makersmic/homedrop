"""HomeDrop updates: see whether a newer release exists, install it, or install from a downloaded file.

Safety rules (the server only calls this after checking the household PIN):
  * only these folders and files are ever replaced: www server gantt setup docs tests VERSION README LICENSE ...
  * your data (the data folder), gantt/data.js, gantt/notes.json and gantt/files are never touched
  * an update file is read member by member; absolute paths, "..", links and odd file types are refused
  * the current code is copied to <data>/backups/code-previous.tgz first, and put back if the copy fails
  * a copy of HomeDrop marked as a development copy (file .dev-copy) never updates itself
"""
import json, os, re, sys, tarfile, threading, time, urllib.error, urllib.parse, urllib.request, zipfile

REPO = "Makersmic/homedrop"                  # releases are read from github.com/<REPO>
HOSTS = {"api.github.com", "codeload.github.com", "github.com"}
TOP_DIRS = {"www", "server", "gantt", "setup", "docs", "tests"}
TOP_FILES = {"VERSION", "README.md", "LICENSE", "OPERATIONS.md", "CHANGELOG.md"}
PROTECT = ("gantt/data.js", "gantt/notes.json", "gantt/files", "www/files", "www/photos", "www/thumbs")
MUST_HAVE = ("VERSION", "www/index.html", "server/homedrop-server.py")
MAX_ARCHIVE = 80 * 1024 * 1024
MAX_UNPACKED = 250 * 1024 * 1024
MAX_FILES = 4000
SEMVER = re.compile(r"^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$")
lock = threading.Lock()


class UpdateError(Exception):
    pass


def parse(v):
    m = SEMVER.match((v or "").strip())
    return tuple(int(x) for x in m.groups()) if m else None


def current(root):
    try:
        with open(os.path.join(root, "VERSION")) as f:
            v = f.read().strip()
        return v if parse(v) else "0.0.0"
    except OSError:
        return "0.0.0"


def _state_path(data):
    return os.path.join(data, "appdata", "update.json")


def read_state(data):
    try:
        with open(_state_path(data)) as f:
            s = json.load(f)
            return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def write_state(data, **changes):
    s = read_state(data)
    s.update(changes)
    p = _state_path(data)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    with open(tmp, "w") as f:
        json.dump(s, f)
    os.replace(tmp, p)
    return s


def pin_set(data):
    try:
        return bool(open(os.path.join(data, "appdata", ".pin")).read().strip())
    except OSError:
        return False


def blocked(root, data):
    """Why this copy of HomeDrop must not install updates, or None."""
    if os.path.exists(os.path.join(root, ".dev-copy")):
        return "This is a development copy of HomeDrop (it has a .dev-copy file), so it never updates itself."
    if not pin_set(data):
        return "Set a household PIN first. An update replaces HomeDrop's own program files, so only someone with the PIN may do it."
    for d in ("www", "server"):
        if not os.access(os.path.join(root, d), os.W_OK):
            return "HomeDrop's program folder is read-only for the service. Run server/install-home-server.sh again to allow updates."
    return None


# ---------- looking for a newer version ----------
def _get(url, limit=MAX_ARCHIVE, accept=None):
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or u.hostname not in HOSTS:
        raise UpdateError("Refusing to download from " + str(u.hostname))
    req = urllib.request.Request(url, headers={"User-Agent": "HomeDrop-updater", "Accept": accept or "*/*"})
    with urllib.request.urlopen(req, timeout=15) as r:
        host = urllib.parse.urlsplit(r.geturl()).hostname
        if host not in HOSTS:
            raise UpdateError("The download was redirected somewhere unexpected.")
        out = bytearray()
        while True:
            b = r.read(1 << 16)
            if not b:
                break
            out += b
            if len(out) > limit:
                raise UpdateError("The download is larger than HomeDrop allows.")
        return bytes(out)


def check(root, data):
    """Ask GitHub for the newest release. Always returns the saved state; sets 'error' when it could not ask."""
    now = int(time.time())
    try:
        j = json.loads(_get(f"https://api.github.com/repos/{REPO}/releases/latest", 1 << 20, "application/vnd.github+json"))
        tag = str(j.get("tag_name", ""))
        if not parse(tag):
            raise UpdateError("The newest release has a name HomeDrop cannot read (" + tag[:20] + ").")
        latest = {"version": ".".join(str(x) for x in parse(tag)), "notes": str(j.get("body") or "")[:3000],
                  "tarball": str(j.get("tarball_url") or ""), "page": str(j.get("html_url") or ""), "published": str(j.get("published_at") or "")}
        return write_state(data, latest=latest, checked=now, error=None)
    except urllib.error.HTTPError as e:
        msg = "No release has been published yet." if e.code == 404 else f"GitHub answered {e.code}."
    except UpdateError as e:
        msg = str(e)
    except (urllib.error.URLError, OSError, ValueError):
        msg = "Could not reach GitHub. Is this computer online?"
    return write_state(data, checked=now, error=msg)


def status(root, data):
    s = read_state(data)
    cur, lat = current(root), (s.get("latest") or {})
    newer = bool(lat.get("version") and parse(lat["version"]) and parse(lat["version"]) > parse(cur))
    why = blocked(root, data)
    prev = backup_version(data)
    return {"version": cur, "latest": lat.get("version"), "notes": lat.get("notes", ""), "page": lat.get("page", ""), "published": lat.get("published", ""),
            "newer": newer, "checked": s.get("checked"), "error": s.get("error"), "auto": bool(s.get("auto")) and why is None,
            "canUpdate": why is None, "why": why, "pinSet": pin_set(data), "dev": os.path.exists(os.path.join(root, ".dev-copy")),
            "previous": prev, "repo": REPO, "last": s.get("last")}


# ---------- reading an update file ----------
def _norm(name):
    name = name.replace("\\", "/")
    if name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise UpdateError("The file holds an absolute path, so it is not a HomeDrop update.")
    parts = [p for p in name.split("/") if p not in ("", ".")]
    if ".." in parts:
        raise UpdateError("The file holds a path that climbs out of its folder, so it was refused.")
    return parts


def _open(path):
    if zipfile.is_zipfile(path):
        z = zipfile.ZipFile(path)
        items = []
        for i in z.infolist():
            mode = (i.external_attr >> 16) & 0o170000
            if mode and mode not in (0o100000, 0o040000):
                raise UpdateError("The file holds a link or special file, so it was refused.")
            items.append((i.filename, i.is_dir(), i.file_size, bool((i.external_attr >> 16) & 0o111), i))
        return z, items
    try:
        t = tarfile.open(path, "r:*")
    except (tarfile.TarError, OSError, EOFError):
        raise UpdateError("That is not a .tar.gz or .zip file.")
    items = []
    for m in t:
        if m.isdir():
            items.append((m.name, True, 0, False, m))
        elif m.isreg():
            items.append((m.name, False, m.size, bool(m.mode & 0o111), m))
        else:
            raise UpdateError("The file holds a link or special file, so it was refused.")
    return t, items


def inspect(path):
    """Read an update file without installing it. Returns {version, files:[(arcname, rel, exec, handle)], archive}."""
    if os.path.getsize(path) > MAX_ARCHIVE:
        raise UpdateError("That file is too big to be a HomeDrop update.")
    arc, items = _open(path)
    if len(items) > MAX_FILES * 3:
        raise UpdateError("That file holds far too many files.")
    names = [(_norm(n), d, s, x, h) for n, d, s, x, h in items]
    top = {p[0] for p, *_ in names if p}
    strip = 0
    if len(top) == 1 and not any(p == ["VERSION"] for p, *_ in names):   # GitHub's "Source code" files wrap everything in one folder
        strip = 1
    chosen, total = [], 0
    for parts, isdir, size, exe, h in names:
        parts = parts[strip:]
        if isdir or not parts:
            continue
        rel = "/".join(parts)
        if not ((len(parts) == 1 and parts[0] in TOP_FILES) or (len(parts) > 1 and parts[0] in TOP_DIRS)):
            continue
        if "__pycache__" in parts or any(rel == p or rel.startswith(p + "/") for p in PROTECT):
            continue
        total += size
        if total > MAX_UNPACKED or len(chosen) >= MAX_FILES:
            raise UpdateError("That file unpacks to more than HomeDrop allows.")
        chosen.append((rel, exe, h))
    rels = {c[0] for c in chosen}
    for need in MUST_HAVE:
        if need not in rels:
            raise UpdateError(f"That file is not a HomeDrop update (it has no {need}).")
    vh = next(h for r, e, h in chosen if r == "VERSION")
    raw = (arc.read(vh) if isinstance(arc, zipfile.ZipFile) else arc.extractfile(vh).read(64)).decode("utf-8", "replace").strip()
    v = parse(raw)
    if not v:
        raise UpdateError("The update's VERSION file is not a version number.")
    return {"version": ".".join(map(str, v)), "files": chosen, "archive": arc, "count": len(chosen)}


def _read(arc, h):
    if isinstance(arc, zipfile.ZipFile):
        return arc.read(h)
    return arc.extractfile(h).read()


# ---------- installing ----------
def backup_path(data):
    return os.path.join(data, "backups", "code-previous.tgz")


def backup_version(data):
    p = backup_path(data)
    if not os.path.exists(p):
        return None
    try:
        with tarfile.open(p) as t:
            return t.extractfile("VERSION").read(64).decode().strip()
    except (OSError, KeyError, tarfile.TarError):
        return None


def _backup(root, data):
    os.makedirs(os.path.join(data, "backups"), exist_ok=True)
    tmp = backup_path(data) + ".tmp"
    with tarfile.open(tmp, "w:gz") as t:
        for name in sorted(TOP_DIRS | TOP_FILES):
            p = os.path.join(root, name)
            if os.path.exists(p):
                t.add(p, arcname=name, filter=lambda ti: None if ("__pycache__" in ti.name or ti.name in PROTECT or any(ti.name.startswith(x + "/") for x in PROTECT)) else ti)
    os.replace(tmp, backup_path(data))


def _put(root, rel, blob, exe):
    dst = os.path.join(root, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".hd-new"
    with open(tmp, "wb") as f:
        f.write(blob)
    os.chmod(tmp, 0o755 if exe else 0o644)
    os.replace(tmp, dst)


def install(root, data, path, keep_backup=True):
    """Install an update file. Returns the new version. Raises UpdateError."""
    why = blocked(root, data)
    if why:
        raise UpdateError(why)
    if not lock.acquire(blocking=False):
        raise UpdateError("An update is already running.")
    try:
        info = inspect(path)
        arc, files = info["archive"], info["files"]
        blobs = [(rel, _read(arc, h), exe) for rel, exe, h in files if rel != "VERSION"]          # read everything before touching anything
        vblob = next(_read(arc, h) for rel, exe, h in files if rel == "VERSION")
        old = current(root)
        if keep_backup:
            _backup(root, data)
        try:
            for rel, blob, exe in blobs:
                _put(root, rel, blob, exe)
            _put(root, "VERSION", vblob, False)                                                     # last, so a half install still says the old version
        except Exception as e:
            if keep_backup:
                _restore_backup(root, data)
            raise UpdateError("The update could not be copied in, so the old version was put back. (" + str(e)[:120] + ")")
        write_state(data, last={"from": old, "to": info["version"], "at": int(time.time())})
        return info["version"]
    finally:
        lock.release()


def _restore_backup(root, data):
    with tarfile.open(backup_path(data)) as t:
        for m in t:
            if m.isreg():
                parts = _norm(m.name)
                rel = "/".join(parts)
                if (len(parts) == 1 and parts[0] in TOP_FILES) or (len(parts) > 1 and parts[0] in TOP_DIRS):
                    _put(root, rel, t.extractfile(m).read(), bool(m.mode & 0o111))


def download_latest(data):
    s = read_state(data)
    url = (s.get("latest") or {}).get("tarball")
    if not url:
        raise UpdateError("Check for updates first.")
    blob = _get(url)
    d = os.path.join(data, "update")
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "latest.tar.gz")
    with open(p, "wb") as f:
        f.write(blob)
    return p


def restart_soon(root):
    """Start again in place so the new code runs."""
    def go():
        time.sleep(1.5)
        try:
            os.execv(sys.executable, [sys.executable] + sys.argv)     # same process id, so systemd keeps watching it
        except OSError:
            os._exit(0)                                               # the unit has Restart=always
    threading.Thread(target=go, daemon=True).start()


def auto_loop(root, data):
    """If 'update automatically' is on: look once a day, and install a newer release between 2 and 5 in the morning."""
    def run():
        while True:
            time.sleep(1800)
            try:
                s = read_state(data)
                if not s.get("auto") or blocked(root, data):
                    continue
                if not (2 <= time.localtime().tm_hour < 5) or (s.get("checked") and time.time() - s["checked"] < 20 * 3600):
                    continue
                check(root, data)
                st = status(root, data)
                if st["newer"]:
                    v = install(root, data, download_latest(data))
                    write_state(data, autoDone=v)
                    restart_soon(root)
            except Exception as e:                        # never let the loop die
                try:
                    write_state(data, error="Automatic update failed: " + str(e)[:150])
                except OSError:
                    pass
    threading.Thread(target=run, daemon=True).start()

