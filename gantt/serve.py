#!/usr/bin/env python3
"""Project Map server: serves this folder and saves your edits to notes.json.

    python3 serve.py              # http://localhost:8077/  (this PC only)
    python3 serve.py --host 0.0.0.0 --port 8077   # also reachable from your phone on the home network

No libraries needed. Without this server the page still works from file://, but edits are
kept in the browser only. notes.json is plain JSON so Claude agents can read it too.
Writes are atomic, and a save based on an out-of-date copy is refused (409) so the page and
an agent editing notes.json at the same time cannot silently overwrite each other.
"""
import argparse, hashlib, http.server, json, mimetypes, os, re, tempfile, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(ROOT, "notes.json")
EMPTY = {"v": 1, "chk": {}, "tasks": {}}
WORK = os.path.dirname(os.path.dirname(ROOT))
# Where each project's dropped files live: <folder>/attachments/<task-id>/<file>
PROJ_DIRS = {"rhino": "rhino", "tt": "ToolingTracker", "hd": "homedrop", "other": "other-builds", "home": "home-property", "idea": "ideas"}
MAX_UPLOAD = 300 * 1024 * 1024
INLINE = {"image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "text/plain", "video/mp4", "audio/mpeg"}


def task_proj():
    txt = open(os.path.join(ROOT, "data.js"), encoding="utf-8").read()
    return dict(re.findall(r'\bT\("([^"]+)",\s*"([^"]+)"', txt))


def file_dir(proj, task):
    return os.path.join(WORK, PROJ_DIRS.get(proj, proj), "attachments", task)


def clean_name(n):
    n = os.path.basename(urllib.parse.unquote(n)).strip().replace("\x00", "")
    n = re.sub(r"[\\/:*?\"<>|\r\n]", "_", n).lstrip(".") or "file"
    return n[:150]


def unique(d, n):
    base, ext = os.path.splitext(n)
    i, out = 1, n
    while os.path.exists(os.path.join(d, out)):
        i += 1
        out = f"{base} ({i}){ext}"
    return out


def read_state():
    try:
        with open(FILE, "rb") as f:
            raw = f.read()
        return hashlib.sha1(raw).hexdigest(), json.loads(raw or b"{}")
    except FileNotFoundError:
        return "none", json.loads(json.dumps(EMPTY))


def write_state(state):
    raw = json.dumps(state, indent=1, ensure_ascii=False, sort_keys=True).encode()
    fd, tmp = tempfile.mkstemp(dir=ROOT, prefix=".notes-", suffix=".tmp")
    with os.fdopen(fd, "wb") as f:
        f.write(raw)
    os.replace(tmp, FILE)
    return hashlib.sha1(raw).hexdigest()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path.startswith("/files/"):
            return self._file()
        if self.path.split("?")[0] == "/api/state":
            rev, state = read_state()
            return self._json(200, {"rev": rev, "state": state})
        return super().do_GET()

    def _file(self):
        parts = [urllib.parse.unquote(p) for p in self.path.split("?")[0].split("/")[2:]]
        tp = task_proj()
        if len(parts) != 2 or parts[0] not in tp:
            return self._json(404, {"error": "not found"})
        name = clean_name(parts[1])
        path = os.path.join(file_dir(tp[parts[0]], parts[0]), name)
        if not os.path.isfile(path):
            return self._json(404, {"error": "not found"})
        ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
        size = os.path.getsize(path)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Disposition", ("inline" if ctype in INLINE else "attachment") + "; filename*=UTF-8''" + urllib.parse.quote(name))
        self.end_headers()
        with open(path, "rb") as f:
            while chunk := f.read(1 << 20):
                self.wfile.write(chunk)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        if u.path != "/api/upload" or self.headers.get("X-PM") != "1":
            return self._json(404, {"error": "not found"})
        q = urllib.parse.parse_qs(u.query)
        task, name = (q.get("task") or [""])[0], clean_name((q.get("name") or ["file"])[0])
        tp = task_proj()
        if task not in tp:
            return self._json(400, {"error": "unknown task"})
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_UPLOAD:
            return self._json(413, {"error": "file too big (limit 300 MB) or empty"})
        d = file_dir(tp[task], task)
        os.makedirs(d, exist_ok=True)
        name = unique(d, name)
        tmp = os.path.join(d, ".upload-" + hashlib.sha1(os.urandom(8)).hexdigest()[:8])
        try:
            with open(tmp, "wb") as f:
                left = n
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        raise IOError("short upload")
                    f.write(chunk)
                    left -= len(chunk)
            os.replace(tmp, os.path.join(d, name))
        except Exception:
            if os.path.exists(tmp):
                os.remove(tmp)
            return self._json(400, {"error": "upload failed"})
        return self._json(200, {"name": name, "size": n, "dir": os.path.relpath(d, WORK)})

    def do_PUT(self):
        if self.path.split("?")[0] != "/api/state":
            return self._json(404, {"error": "not found"})
        # JSON content type forces a CORS preflight, which we never answer: other websites cannot write here.
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            return self._json(415, {"error": "json only"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > 5_000_000:
                return self._json(413, {"error": "too big"})
            body = json.loads(self.rfile.read(n))
            state = body["state"]
            assert isinstance(state, dict)
        except Exception:
            return self._json(400, {"error": "bad body"})
        rev, current = read_state()
        if body.get("rev") != rev:
            return self._json(409, {"rev": rev, "state": current})
        return self._json(200, {"rev": write_state(state)})

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            return
        super().log_message(fmt, *args)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8077)
    a = ap.parse_args()
    srv = http.server.ThreadingHTTPServer((a.host, a.port), Handler)
    print(f"Project Map on http://{'localhost' if a.host == '127.0.0.1' else a.host}:{a.port}/  (saving to {FILE})")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
