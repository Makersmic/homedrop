#!/usr/bin/env python3
"""Local mock of HomeDrop: serves www/ and runs the real cgi-bin/api with
/mnt/data redirected to mock/data. Usage: python3 mock/serve.py [port]"""
import os, subprocess, sys, tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW, DATA = os.path.join(ROOT, "www"), os.path.join(ROOT, "mock", "data")
os.makedirs(os.path.join(DATA, "share"), exist_ok=True)
os.makedirs(os.path.join(DATA, "appdata"), exist_ok=True)
SCRIPT = os.path.join(tempfile.mkdtemp(), "api")
with open(os.path.join(WWW, "cgi-bin", "api")) as f:
    open(SCRIPT, "w").write(f.read().replace("/mnt/data", DATA))
os.chmod(SCRIPT, 0o755)
TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png"}

class H(BaseHTTPRequestHandler):
    def do_GET(self): self.go()
    def do_POST(self): self.go()
    def go(self):
        u = urlsplit(self.path); p = unquote(u.path)
        if p.startswith("/cgi-bin/api"):
            n = int(self.headers.get("Content-Length") or 0)
            env = dict(os.environ, REQUEST_METHOD=self.command, QUERY_STRING=u.query, CONTENT_LENGTH=str(n))
            if self.headers.get("X-Requested-With"): env["HTTP_X_REQUESTED_WITH"] = self.headers["X-Requested-With"]
            if self.headers.get("X-Pin"): env["HTTP_X_PIN"] = self.headers["X-Pin"]
            pr = subprocess.Popen(["sh", SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
            body, left = b"", n
            while left > 0:
                c = self.rfile.read(min(65536, left)); left -= len(c)
                try: pr.stdin.write(c)
                except BrokenPipeError: break
            try: pr.stdin.close()
            except BrokenPipeError: pass
            out = pr.stdout.read(); pr.wait()
            head, _, body = out.partition(b"\r\n\r\n")
            lines = head.decode().split("\r\n")
            code = 200
            hdrs = []
            for l in lines:
                if l.startswith("Status:"): code = int(l.split()[1])
                elif l: hdrs.append(l.split(": ", 1))
            self.send_response(code)
            for k, v in hdrs: self.send_header(k, v)
            self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
            return
        if p.startswith("/files/"):
            f = os.path.join(DATA, "share", os.path.basename(p))
        elif p.startswith("/thumbs/"):
            f = os.path.join(DATA, "thumbs", os.path.basename(p))
        elif p.startswith("/photos/"):
            f = os.path.join(DATA, "photos", os.path.basename(p))
        else:
            f = os.path.join(WWW, "index.html" if p == "/" else os.path.basename(p))
        if not os.path.isfile(f): self.send_error(404); return
        d = open(f, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(os.path.splitext(f)[1], "application/octet-stream"))
        self.send_header("Content-Length", str(len(d))); self.end_headers(); self.wfile.write(d)
    def log_message(self, *a): pass

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
host = sys.argv[2] if len(sys.argv) > 2 else "127.0.0.1"   # pass 0.0.0.0 to allow your phone (anyone on the LAN can upload/delete!)
print(f"HomeDrop mock listening on {host}:{port}  (data in mock/data)")
ThreadingHTTPServer((host, port), H).serve_forever()
