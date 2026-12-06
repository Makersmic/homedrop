#!/usr/bin/env python3
"""HomeDrop server for a normal computer (Linux). Serves www/ and runs the real cgi-bin/api.

    python3 server/homedrop-server.py [--port 8080] [--host 0.0.0.0] [--data ~/homedrop-data]

Data (files, photos, calendar, lists...) lives in --data. No libraries needed. Uploads stream to disk,
downloads support Range (iPhone video/photos), and nothing a guest uploads is ever run by the browser:
every file under /files is served as a download in a sandbox.
"""
import argparse, hmac, http.client, json, mimetypes, os, secrets, shutil, subprocess, sys, time, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import updater, circle, sysctl

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "www")
API = os.path.join(WWW, "cgi-bin", "api")
SAFE_INLINE = {"image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4", "video/quicktime", "audio/mpeg", "application/pdf", "text/plain"}
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")
DATA = None
# files the separate sitter link (/s/<secret>/) may fetch from www/: nothing else of HomeDrop is reachable through it
SITTER_ASSETS = {"style.css", "theme-boot.js", "fonts.css", "sitter-view.js", "sitter-page.js", "icon-180.png"}
TAILNET_NETS = circle.TAILNET   # requests from these networks may only use /circle/v1/ (tests change it)
GANTT = ('127.0.0.1', 8077)      # the Project Map's own small server (gantt/serve.py), reached through /gantt/
HOP = {'connection', 'keep-alive', 'transfer-encoding', 'proxy-authenticate', 'upgrade', 'te', 'trailer'}


def inside(base, path):
    base = os.path.realpath(base)
    p = os.path.realpath(path)
    return p == base or p.startswith(base + os.sep)


def store_update(name, fn):
    """Read-change-write one appdata store, taking the same lock directory the shell API uses."""
    d = os.path.join(DATA, "appdata")
    lock = os.path.join(d, ".lock." + name)
    for _ in range(100):
        try:
            os.mkdir(lock)
            break
        except FileExistsError:
            time.sleep(0.05)
    else:
        raise TimeoutError
    try:
        path = os.path.join(d, name + ".json")
        try:
            with open(path) as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = []
        out = fn(data)
        tmp = "%s.tmp.%d" % (path, os.getpid())
        with open(tmp, "w") as f:
            json.dump(out, f)
        os.replace(tmp, path)
    finally:
        os.rmdir(lock)


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "HomeDrop"

    def log_message(self, *a):
        pass

    def do_GET(self): self.route()
    def do_HEAD(self): self.route()
    def do_POST(self): self.route()
    def do_PUT(self): self.route()

    # ---- routing ----
    def route(self):
        u = urllib.parse.urlsplit(self.path)
        p = urllib.parse.unquote(u.path)
        if TAILNET_NETS is not None and circle.from_tailnet(self.client_address[0], TAILNET_NETS) and not p.startswith("/circle/v1/") and not circle.own_device(DATA, self.client_address[0]):
            return self.simple(403, b"Family homes can only use /circle/v1/")   # a relative's machine on the tailnet sees nothing else
        if p == "/cgi-bin/api":
            return self.api(u.query)
        if p.startswith("/circle/v1/"):
            return self.circle_peer(p[len("/circle/v1/"):])
        if p == "/api/circle":
            return self.circle_local()
        if p.startswith("/api/update/") or p == "/api/pin":
            return self.update_route(p, u.query)
        if p.startswith("/api/system/"):
            return self.system_route(p[len("/api/system/"):], u.query)
        if p == "/api/sitterlink":
            return self.sitterlink()
        if p.startswith("/s/"):
            return self.sitter_route(p, u.query)
        if p == "/gantt":
            self.send_response(301); self.send_header("Location", "/gantt/"); self.send_header("Content-Length", "0"); self.end_headers(); return
        if p.startswith("/gantt/"):
            return self.proxy_gantt(self.path[len("/gantt"):])
        if self.command in ("POST", "PUT"):
            return self.simple(405, b"POST only goes to the API")
        for prefix, folder in (("/files/", "share"), ("/photos/", "photos"), ("/thumbs/", "thumbs")):
            if p.startswith(prefix):
                return self.send_file(os.path.join(DATA, folder, p[len(prefix):]), os.path.join(DATA, folder), user=True)
        if p == "/":
            p = "/index.html"
        return self.send_file(os.path.join(WWW, p.lstrip("/")), WWW, cache=True)

    def simple(self, code, body, ctype="text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        self.close_connection = True

    # ---- the separate sitter link: /s/<secret>/ shows the Babysitter page and lets the sitter tick the checklist, nothing more ----
    def link_file(self):
        return os.path.join(DATA, "appdata", "sitterlink.json")

    def read_link(self):
        try:
            with open(self.link_file()) as f:
                return json.load(f)
        except (OSError, ValueError):
            return None

    def link_ok(self, token):
        l = self.read_link()
        if not l or not isinstance(l.get("token"), str) or not hmac.compare_digest(l["token"], token):
            return None
        if l.get("expires") and l["expires"] < time.time() * 1000:
            return None
        return l

    def json_body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > 100_000:
            raise ValueError
        return json.loads(self.rfile.read(n) or b"{}")

    def sitterlink(self):
        """Parents manage the link here (needs the household PIN when one is set)."""
        if not self.headers.get("X-Requested-With"):
            return self.simple(400, b'{"error":"X-Requested-With required"}', "application/json")
        if not self.pin_ok():
            return self.simple(401, b'{"error":"pin required"}', "application/json")
        if self.command in ("GET", "HEAD"):
            l = self.read_link()
            live = l and (not l.get("expires") or l["expires"] > time.time() * 1000)
            return self.json_reply(200, {"active": bool(live), "token": l["token"] if live else None, "expires": l.get("expires") if live else None})
        try:
            body = self.json_body()
        except ValueError:
            return self.json_reply(400, {"error": "bad body"})
        os.makedirs(os.path.join(DATA, "appdata"), exist_ok=True)
        if body.get("action") == "revoke":
            try:
                os.remove(self.link_file())
            except FileNotFoundError:
                pass
            return self.json_reply(200, {"active": False})
        if body.get("action") == "create":
            hours = body.get("hours")
            if hours is not None and not (isinstance(hours, (int, float)) and 0 < hours <= 24 * 90):
                return self.json_reply(400, {"error": "hours must be between 0 and 2160, or empty"})
            link = {"token": secrets.token_urlsafe(16), "created": int(time.time() * 1000), "expires": int(time.time() * 1000 + hours * 3600_000) if hours else None}
            tmp = self.link_file() + ".tmp"
            with open(tmp, "w") as f:
                json.dump(link, f)
            os.replace(tmp, self.link_file())
            return self.json_reply(200, {"active": True, "token": link["token"], "expires": link["expires"]})
        return self.json_reply(400, {"error": "unknown action"})

    def json_reply(self, code, obj):
        return self.simple(code, json.dumps(obj).encode(), "application/json")

    def sitter_route(self, p, query):
        parts = p.split("/")                      # ['', 's', token, rest...]
        if len(parts) < 3 or not self.link_ok(parts[2]):
            return self.simple(404, b"This link is not valid or has expired.")
        rest = "/".join(parts[3:])
        if len(parts) == 3:
            self.send_response(301); self.send_header("Location", p + "/"); self.send_header("Content-Length", "0"); self.end_headers(); return
        if rest in ("", "index.html"):
            return self.send_file(os.path.join(WWW, "sitter.html"), WWW)
        if rest == "api":
            return self.sitter_api(urllib.parse.parse_qs(query))
        if rest in SITTER_ASSETS or (rest.startswith("fonts/") and "/" not in rest[6:] and ".." not in rest):
            return self.send_file(os.path.join(WWW, rest), WWW, cache=True)
        return self.simple(404, b"Not found")

    def store_json(self, name):
        try:
            with open(os.path.join(DATA, "appdata", name + ".json")) as f:
                return json.load(f)
        except (OSError, ValueError):
            return []

    def sitter_api(self, q):
        action = (q.get("a") or [""])[0]
        if self.command in ("GET", "HEAD") and action == "sitter":
            sit, theme = self.store_json("sitter"), self.store_json("theme")
            return self.json_reply(200, {"sitter": sit[0] if sit else {}, "theme": theme[0] if theme else None})
        if self.command == "POST" and action == "tick" and self.headers.get("X-Requested-With"):
            try:
                body = self.json_body(); cid, done = str(body["id"])[:40], bool(body["done"])
            except (ValueError, KeyError):
                return self.json_reply(400, {"error": "bad body"})
            found = []

            def change(data):
                if not data or not isinstance(data[0], dict):
                    return data
                for c in data[0].get("checks", []):
                    if c.get("id") == cid:
                        c["done"] = done
                        c["doneAt"] = int(time.time() * 1000) if done else None
                        found.append(1)
                return data
            try:
                self.update_store("sitter", change)
            except TimeoutError:
                return self.json_reply(503, {"error": "busy, try again"})
            return self.json_reply(200, {"ok": True}) if found else self.json_reply(404, {"error": "no such item"})
        return self.json_reply(400, {"error": "unknown action"})

    def update_store(self, name, fn):
        return store_update(name, fn)

    # ---- family circle: other homes (token) and the owner (PIN) ----
    def circle_peer(self, path):
        if path not in ("pair", "ping", "message", "recipe", "offer", "address", "photo", "unpair") or self.command not in ("POST", "GET"):
            return self.json_reply(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n > (700_000 if path == "recipe" else 20_000):
                return self.json_reply(413, {"error": "too big"})
            body = json.loads(self.rfile.read(n) or b"{}") if n else {}
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.json_reply(400, {"error": "bad body"})
        auth = self.headers.get("Authorization", "")
        if path == "photo":                                        # one file of a gallery that was offered to this peer
            code, fp, size = circle.photo_file(DATA, auth[7:] if auth.startswith("Bearer ") else "", body)
            if code != 200:
                return self.json_reply(code, {"error": "not available"})
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(size))
            self.end_headers()
            try:
                with open(fp, "rb") as f:
                    while True:
                        b = f.read(1 << 20)
                        if not b:
                            break
                        self.wfile.write(b)
            except (OSError, BrokenPipeError, ConnectionResetError):
                self.close_connection = True
            return
        code, out = circle.peer_request(DATA, path, auth[7:] if auth.startswith("Bearer ") else "", body)
        return self.json_reply(code, out)

    def circle_local(self):
        if not self.headers.get("X-Requested-With"):
            return self.json_reply(400, {"error": "X-Requested-With required"})
        port = self.server.server_address[1]
        try:
            if self.command == "GET":
                return self.json_reply(200, circle.public_status(DATA, port))
            if self.command != "POST":
                return self.json_reply(405, {"error": "POST only"})
            if not self.pin_ok():
                return self.json_reply(401, {"error": "pin required"})
            return self.json_reply(200, circle.local_action(DATA, self.json_body(), port))
        except circle.CircleError as e:
            return self.json_reply(e.code, {"error": str(e)})
        except ValueError:
            return self.json_reply(400, {"error": "bad body"})

    # ---- updates and the household PIN (Settings > Info). Everything that changes something needs a PIN to exist and to match ----
    def update_route(self, p, query):
        if not self.headers.get("X-Requested-With"):
            return self.json_reply(400, {"error": "X-Requested-With required"})
        q = urllib.parse.parse_qs(query)
        a = p[len("/api/update/"):] if p.startswith("/api/update/") else "pin"
        if self.command == "GET" and a == "status":
            return self.json_reply(200, updater.status(ROOT, DATA))
        if self.command != "POST":
            return self.json_reply(405, {"error": "POST only"})
        if a == "check":
            s = updater.read_state(DATA)
            if time.time() - (s.get("checked") or 0) > 15:            # no hammering GitHub
                updater.check(ROOT, DATA)
            return self.json_reply(200, updater.status(ROOT, DATA))
        if not self.pin_ok():
            return self.json_reply(401, {"error": "pin required"})
        try:
            if a == "pin":
                body = self.json_body()
                new = str(body.get("new", ""))
                if new and not (4 <= len(new) <= 32 and new.isalnum() and new.isascii()):
                    return self.json_reply(400, {"error": "Use 4 to 32 letters or digits."})
                f = os.path.join(DATA, "appdata", ".pin")
                if not new:
                    try: os.remove(f)
                    except FileNotFoundError: pass
                    updater.write_state(DATA, auto=False)
                else:
                    with open(f + ".tmp", "w") as h: h.write(new + "\n")
                    os.chmod(f + ".tmp", 0o600); os.replace(f + ".tmp", f)
                return self.json_reply(200, {"pinSet": bool(new)})
            if not updater.pin_set(DATA):
                return self.json_reply(403, {"error": updater.blocked(ROOT, DATA)})
            if a == "auto":
                why = updater.blocked(ROOT, DATA)
                on = bool(self.json_body().get("on"))
                if on and why:
                    return self.json_reply(403, {"error": why})
                updater.write_state(DATA, auto=on)
                return self.json_reply(200, updater.status(ROOT, DATA))
            if a == "upload":
                why = updater.blocked(ROOT, DATA)
                if why:
                    return self.json_reply(403, {"error": why})
                n = int(self.headers.get("Content-Length") or 0)
                if n <= 0 or n > updater.MAX_ARCHIVE:
                    return self.json_reply(413, {"error": "That file is empty or too big to be a HomeDrop update."})
                d = os.path.join(DATA, "update"); os.makedirs(d, exist_ok=True)
                dest = os.path.join(d, "incoming.bin")
                with open(dest + ".part", "wb") as f:
                    left = n
                    while left > 0:
                        c = self.rfile.read(min(1 << 20, left))
                        if not c:
                            break
                        f.write(c); left -= len(c)
                if left > 0:
                    os.remove(dest + ".part"); self.close_connection = True
                    return
                os.replace(dest + ".part", dest)
                try:
                    info = updater.inspect(dest)
                except updater.UpdateError:
                    os.remove(dest); raise
                cur = updater.current(ROOT)
                return self.json_reply(200, {"version": info["version"], "current": cur, "files": info["count"], "newer": updater.parse(info["version"]) > updater.parse(cur), "same": info["version"] == cur})
            if a == "apply":
                src = self.json_body().get("source")
                d = os.path.join(DATA, "update"); os.makedirs(d, exist_ok=True)
                if src == "latest":
                    updater.check(ROOT, DATA)                      # never trust an old check: ask GitHub again right now
                    if not updater.status(ROOT, DATA)["newer"]:
                        raise updater.UpdateError("You already have the newest version.")
                    path = updater.download_latest(DATA)
                elif src == "upload":
                    path = os.path.join(d, "incoming.bin")
                    if not os.path.exists(path):
                        raise updater.UpdateError("Drop an update file first.")
                elif src == "previous":
                    if not os.path.exists(updater.backup_path(DATA)):
                        raise updater.UpdateError("There is no earlier version saved.")
                    path = os.path.join(d, "restore.tgz"); shutil.copyfile(updater.backup_path(DATA), path)
                else:
                    return self.json_reply(400, {"error": "unknown source"})
                v = updater.install(ROOT, DATA, path)
                for f in os.listdir(d):
                    try: os.remove(os.path.join(d, f))
                    except OSError: pass
                self.json_reply(200, {"ok": True, "version": v, "restarting": True})
                updater.restart_soon(ROOT)
                return
        except updater.UpdateError as e:
            return self.json_reply(400, {"error": str(e)})
        except (ValueError, OSError) as e:
            return self.json_reply(400, {"error": "Could not do that: " + str(e)[:120]})
        return self.json_reply(404, {"error": "unknown"})

    # ---- Settings > System: service restarts and drive health ----
    def system_route(self, a, query):
        if not self.headers.get("X-Requested-With"):
            return self.json_reply(400, {"error": "X-Requested-With required"})
        q = urllib.parse.parse_qs(query)
        if a == "status" and self.command == "GET":
            return self.json_reply(200, {"services": sysctl.service_status(), "groups": list(sysctl.GROUPS)})
        if a == "health" and self.command == "GET":
            return self.json_reply(200, sysctl.health(DATA, force=q.get("force") == ["1"]))
        if a == "restart" and self.command == "POST":
            if not self.pin_ok():
                return self.json_reply(401, {"error": "pin required"})
            try:
                done = sysctl.restart((q.get("name") or [""])[0])
            except KeyError:
                return self.json_reply(404, {"error": "unknown service"})
            except Exception as e:
                return self.json_reply(500, {"error": str(e)})
            return self.json_reply(200, {"restarted": done})
        return self.json_reply(404, {"error": "unknown"})

    # ---- Project Map: forwarded to gantt/serve.py (loopback only). Changes need the household PIN when one is set ----
    def pin_ok(self):
        try:
            pin = open(os.path.join(DATA, "appdata", ".pin")).read().strip()
        except OSError:
            return True
        return not pin or self.headers.get("X-Pin", "") == pin

    def proxy_gantt(self, rest):
        if not os.path.isdir(os.path.join(ROOT, "gantt")):      # the Project Map is optional: no folder = no Projects tab
            return self.simple(404, b"Project Map is not installed")
        n = int(self.headers.get("Content-Length") or 0)
        if self.command not in ("GET", "HEAD") and not self.pin_ok():
            return self.simple(401, b'{"error":"pin required"}', "application/json")
        try:
            conn = http.client.HTTPConnection(*GANTT, timeout=600)
            conn.putrequest(self.command, rest, skip_host=True, skip_accept_encoding=True)
            conn.putheader("Host", "%s:%d" % GANTT)
            for k in ("Content-Type", "Range", "X-PM", "If-None-Match"):
                if self.headers.get(k):
                    conn.putheader(k, self.headers[k])
            if self.command in ("POST", "PUT"):
                conn.putheader("Content-Length", str(n))
            conn.endheaders()
            left = n
            while left > 0:
                chunk = self.rfile.read(min(1 << 20, left))
                if not chunk:
                    break
                conn.send(chunk)
                left -= len(chunk)
            r = conn.getresponse()
        except (OSError, http.client.HTTPException):
            return self.simple(502, b"The Project Map service is not running (systemctl --user status projectmap)")
        self.send_response(r.status)
        length = None
        for k, v in r.getheaders():
            if k.lower() in HOP or k.lower() in ("server", "date"):
                continue
            if k.lower() == "content-length":
                length = int(v)
            self.send_header(k, v)
        if length is None:
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        if self.command != "HEAD":
            try:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError):
                self.close_connection = True
        conn.close()

    # ---- the API (a shell script) ----
    def api(self, query):
        n = int(self.headers.get("Content-Length") or 0)
        env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOMEDROP_ROOT": DATA, "REQUEST_METHOD": self.command,
               "QUERY_STRING": query, "CONTENT_LENGTH": str(n), "LC_ALL": "C.UTF-8"}
        for h, v in (("X-Requested-With", "HTTP_X_REQUESTED_WITH"), ("X-Pin", "HTTP_X_PIN")):
            if self.headers.get(h):
                env[v] = self.headers[h]
        pr = subprocess.Popen(["/bin/bash", API], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
        left = n
        try:
            while left > 0:
                chunk = self.rfile.read(min(1 << 20, left))
                if not chunk:
                    break
                left -= len(chunk)
                try:
                    pr.stdin.write(chunk)
                except BrokenPipeError:
                    break
        finally:
            try:
                pr.stdin.close()
            except BrokenPipeError:
                pass
        out = pr.stdout.read()
        pr.wait()
        if left > 0:                      # client hung up mid-upload: drop the connection
            self.close_connection = True
            return
        head, _, body = out.partition(b"\r\n\r\n")
        code, headers = 200, []
        for line in head.decode("utf-8", "replace").split("\r\n"):
            if line.startswith("Status:"):
                code = int(line.split()[1])
            elif ": " in line:
                headers.append(tuple(line.split(": ", 1)))
        self.send_response(code)
        for k, v in headers:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    # ---- files, with Range ----
    def send_file(self, path, base, user=False, cache=False):
        if not inside(base, path) or not os.path.isfile(path):
            return self.simple(404, b"Not found")
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        size = os.path.getsize(path)
        start, end, code = 0, size - 1, 200
        rng = self.headers.get("Range", "")
        if rng.startswith("bytes=") and size:
            a, _, b = rng[6:].split(",")[0].partition("-")
            try:
                if a == "":
                    start = max(0, size - int(b))
                else:
                    start = int(a)
                    end = min(size - 1, int(b)) if b else size - 1
                if start > end or start >= size:
                    raise ValueError
                code = 206
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(end - start + 1 if size else 0))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if user:
            # anything a guest uploaded: show known-safe types, download the rest, never run it
            self.send_header("Content-Security-Policy", "sandbox; default-src 'none'")
            name = os.path.basename(path)
            self.send_header("Content-Disposition", ("inline" if ctype in SAFE_INLINE else "attachment") + "; filename*=UTF-8''" + urllib.parse.quote(name))
            self.send_header("Cache-Control", "private, max-age=3600")
        else:
            self.send_header("Cache-Control", "no-cache" if cache else "no-store")
        self.end_headers()
        if self.command == "HEAD" or not size:
            return
        try:
            with open(path, "rb") as f:
                f.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = f.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True


def main():
    global DATA
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8080)
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--data", default=os.path.expanduser("~/homedrop-data"))
    ap.add_argument("--gantt", default="127.0.0.1:8077", help="where the Project Map's server listens")
    ap.add_argument("--tailnet-net", default=None, help="networks treated as the tailnet (default: Tailscale's 100.64.0.0/10); for tests")
    a = ap.parse_args()
    global GANTT, TAILNET_NETS
    if a.tailnet_net:
        import ipaddress
        TAILNET_NETS = [ipaddress.ip_network(x) for x in a.tailnet_net.split(",")]
    GANTT = (a.gantt.rsplit(":", 1)[0], int(a.gantt.rsplit(":", 1)[1]))
    DATA = os.path.abspath(os.path.expanduser(a.data))
    for d in ("share", "appdata", "photos", "thumbs", "trash", "backups"):
        os.makedirs(os.path.join(DATA, d), exist_ok=True)
    updater.auto_loop(ROOT, DATA)
    circle.STORE_UPDATE = store_update
    circle.start_delivery(DATA)
    print(f"HomeDrop on http://{a.host}:{a.port}/  (data in {DATA})", flush=True)
    srv = ThreadingHTTPServer((a.host, a.port), H)
    srv.daemon_threads = True
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
