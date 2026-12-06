"""Settings > System: restart the home services and report drive health.
Only the services named in SERVICES can be touched, only through `systemctl --user`, and every change needs the household PIN."""
import os, shutil, subprocess, threading, time

SERVICES = [  # (unit, label, what it is, what restarting does)
    ("homedrop", "HomeDrop", "This page: files, calendar, lists, photos", "Reloads this page's server. The page reconnects in a few seconds."),
    ("homedrop-mdns", "homedrop.local name", "Lets devices find this computer as homedrop.local", "Re-announces the name on the network."),
    ("projectmap", "Project Map", "The Projects tab (Gantt chart)", "Restarts the Project Map server."),
    ("ironcrusade", "Iron Crusade", "The strategy game on port 8090", "Ends any running game and clears the room. Use this if the room says it is full."),
    ("gamenight", "Game Night", "Party games and Track & Field on port 8091", "Ends every game room. Players have to rejoin."),
]
UNITS = {u for u, *_ in SERVICES}
GROUPS = {"games": ["ironcrusade", "gamenight"]}
HOME = os.path.expanduser("~")
_cache = {"t": 0, "v": None}
_lock = threading.Lock()


def _ctl(*args, timeout=8):
    env = dict(os.environ); env.setdefault("XDG_RUNTIME_DIR", "/run/user/%d" % os.getuid())
    return subprocess.run(["systemctl", "--user", *args], capture_output=True, text=True, timeout=timeout, env=env)


def service_status():
    out = []
    for unit, label, what, effect in SERVICES:
        row = {"unit": unit, "label": label, "what": what, "effect": effect, "state": "unknown", "since": None}
        try:
            r = _ctl("show", unit + ".service", "-p", "ActiveState,SubState,ActiveEnterTimestampMonotonic,NRestarts,MemoryCurrent")
            kv = dict(l.split("=", 1) for l in r.stdout.splitlines() if "=" in l)
            row["state"] = kv.get("ActiveState", "unknown"); row["sub"] = kv.get("SubState", "")
            mono = int(kv.get("ActiveEnterTimestampMonotonic") or 0)
            if row["state"] == "active" and mono:
                row["since"] = int(time.time() - (time.clock_gettime(time.CLOCK_MONOTONIC) - mono / 1e6))
            mem = kv.get("MemoryCurrent", "")
            row["mem"] = int(mem) if mem.isdigit() else None
        except Exception:
            pass
        out.append(row)
    return out


def restart(name):
    """name is a unit or a group. Returns the list restarted. The restart is detached so HomeDrop can restart itself and still answer."""
    units = GROUPS.get(name) or ([name] if name in UNITS else None)
    if not units:
        raise KeyError(name)
    # restart others first, HomeDrop last and delayed, so the reply is sent before this process is stopped
    later = [u for u in units if u == "homedrop"]
    now = [u for u in units if u != "homedrop"]
    for u in now:
        r = _ctl("restart", u + ".service", timeout=30)
        if r.returncode:
            raise RuntimeError((r.stderr or "restart failed").strip()[:200])
    if later:
        def go():
            time.sleep(0.8); _ctl("restart", "homedrop.service", timeout=30)
        threading.Thread(target=go, daemon=True).start()
    return units


def _du(path, limit=25):
    try:
        r = subprocess.run(["du", "-sb", "--", path], capture_output=True, text=True, timeout=limit)
        return int(r.stdout.split()[0])
    except Exception:
        return None


def _newest(path, n):
    try:
        ents = [e for e in os.scandir(path) if e.is_dir(follow_symlinks=False) and not e.name.startswith(".")]
    except OSError:
        return []
    ents.sort(key=lambda e: e.stat().st_mtime, reverse=True)
    return [(e.name, e.path, e.stat().st_mtime) for e in ents[:n]]


def health(data, force=False):
    with _lock:
        if not force and _cache["v"] and time.time() - _cache["t"] < 300:
            return _cache["v"]
        disks, seen = [], set()
        for label, p in (("Home drive", HOME), ("System drive", "/"), ("HomeDrop data", data)):
            try:
                u = shutil.disk_usage(p); dev = (u.total, u.used // 1000000)
                if dev in seen:
                    continue
                seen.add(dev)
                disks.append({"label": label, "path": p, "total": u.total, "used": u.used, "free": u.free})
            except OSError:
                pass
        mine = []
        for name in sorted(os.listdir(data)) if os.path.isdir(data) else []:
            fp = os.path.join(data, name)
            if os.path.isdir(fp):
                mine.append({"name": name, "bytes": _du(fp)})
        recent = []
        for name, fp, mt in _newest(os.path.join(HOME, "Work"), 8):
            recent.append({"name": name, "bytes": _du(fp), "mtime": mt})
        v = {"disks": disks, "data": mine, "recent": recent, "at": time.time(), "dataPath": data}
        _cache["t"] = time.time(); _cache["v"] = v
        return v
