#!/bin/bash
# Tests for the updater (server/updater.py): who may update, what an update file may contain, what is never overwritten, undo.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'kill $SP 2>/dev/null; rm -rf "$T"' EXIT
V0=$(tr -d "[:space:]" < VERSION)
mkdir -p "$T/app/gantt" "$T/src"; cp -r www server VERSION "$T/app/"; echo "MY PRIVATE PROJECTS" > "$T/app/gantt/data.js"
PORT=$((20000 + RANDOM % 20000)); B=http://127.0.0.1:$PORT; H='X-Requested-With: t'; J='Content-Type: application/json'
python3 "$T/app/server/homedrop-server.py" --port "$PORT" --host 127.0.0.1 --data "$T/d" --gantt 127.0.0.1:1 >/dev/null 2>&1 & SP=$!
for _ in $(seq 30); do curl -s -o /dev/null "$B/" && break; sleep 0.2; done
pass=0; fail=0; eq() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "  FAIL: $1 (expected '$3', got '$2')"; fi; }
js() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
# make update files: a good v99.0.0 wrapped in one folder (like GitHub's), and several bad ones
python3 - "$T" <<'PY'
import sys, tarfile, io, os, zipfile
T = sys.argv[1]; app = T + "/app"
def good(path, ver, extra=()):
    with tarfile.open(path, "w:gz") as t:
        def add(name, data, mode=0o644):
            i = tarfile.TarInfo("homedrop-" + ver + "/" + name); i.size = len(data); i.mode = mode; t.addfile(i, io.BytesIO(data))
        add("VERSION", (ver + "\n").encode())
        add("www/index.html", b"<!doctype html><title>NEW " + ver.encode() + b"</title>")
        add("server/homedrop-server.py", open(app + "/server/homedrop-server.py", "rb").read(), 0o755)
        add("server/updater.py", open(app + "/server/updater.py", "rb").read())
        add("gantt/data.js", b"OVERWRITTEN BY THE UPDATE (must not happen)")
        add("Ghant Inspiration/x.txt", b"ignored")
        for n, d in extra: add(n, d)
good(T + "/src/good.tar.gz", "99.0.0")
# zip version
with zipfile.ZipFile(T + "/src/good.zip", "w") as z:
    z.writestr("VERSION", "1.2.0\n"); z.writestr("www/index.html", "zip"); z.writestr("server/homedrop-server.py", open(app + "/server/homedrop-server.py").read()); z.writestr("server/updater.py", open(app + "/server/updater.py").read())
with tarfile.open(T + "/src/evil.tar.gz", "w:gz") as t:
    for n in ("VERSION", "../../evil.txt", "www/index.html", "server/homedrop-server.py"):
        d = b"1.3.0\n" if n == "VERSION" else b"x"; i = tarfile.TarInfo(n); i.size = len(d); t.addfile(i, io.BytesIO(d))
with tarfile.open(T + "/src/link.tar.gz", "w:gz") as t:
    for n in ("VERSION", "www/index.html", "server/homedrop-server.py"):
        d = b"1.3.0\n"; i = tarfile.TarInfo(n); i.size = len(d); t.addfile(i, io.BytesIO(d))
    l = tarfile.TarInfo("www/link"); l.type = tarfile.SYMTYPE; l.linkname = "/etc/passwd"; t.addfile(l)
with tarfile.open(T + "/src/nover.tar.gz", "w:gz") as t:
    for n, d in (("VERSION", b"banana\n"), ("www/index.html", b"x"), ("server/homedrop-server.py", b"x")):
        i = tarfile.TarInfo(n); i.size = len(d); t.addfile(i, io.BytesIO(d))
with tarfile.open(T + "/src/partial.tar.gz", "w:gz") as t:
    i = tarfile.TarInfo("VERSION"); i.size = 6; t.addfile(i, io.BytesIO(b"1.4.0\n"))
open(T + "/src/notarchive.tar.gz", "w").write("hello")
PY
st() { curl -s -H "$H" $B/api/update/status | js "$1"; }
eq "starts at the current version" "$(st "d['version']")" "$V0"
eq "no PIN: cannot update" "$(st "d['canUpdate']")" False
eq "no PIN: upload refused" "$(code -X POST -H "$H" --data-binary @"$T/src/good.tar.gz" $B/api/update/upload)" 403
eq "status needs header" "$(code $B/api/update/status)" 400
eq "bad PIN rejected" "$(code -X POST -H "$H" -H "$J" --data '{"new":"ab"}' $B/api/pin)" 400
eq "set PIN" "$(curl -s -X POST -H "$H" -H "$J" --data '{"new":"4821"}' $B/api/pin | js "d['pinSet']")" True
eq "can update with PIN set" "$(st "d['canUpdate']")" True
eq "changing PIN needs the old one" "$(code -X POST -H "$H" -H "$J" --data '{"new":"9999"}' $B/api/pin)" 401
P="X-Pin: 4821"
eq "upload needs PIN" "$(code -X POST -H "$H" --data-binary @"$T/src/good.tar.gz" $B/api/update/upload)" 401
eq "apply needs PIN" "$(code -X POST -H "$H" -H "$J" --data '{"source":"upload"}' $B/api/update/apply)" 401
for bad in evil link nover partial notarchive; do
  eq "refuses $bad file" "$(code -X POST -H "$H" -H "$P" --data-binary @"$T/src/$bad.tar.gz" $B/api/update/upload)" 400
done
eq "evil file wrote nothing" "$(ls "$T/evil.txt" "$T/../evil.txt" 2>/dev/null | wc -l)" 0
eq "apply without upload refused" "$(code -X POST -H "$H" -H "$P" -H "$J" --data '{"source":"upload"}' $B/api/update/apply)" 400
R=$(curl -s -X POST -H "$H" -H "$P" --data-binary @"$T/src/good.tar.gz" $B/api/update/upload)
eq "good file read" "$(echo "$R" | js "d['version'],d['newer']")" "99.0.0 True"
eq "good file not installed yet" "$(st "d['version']")" "$V0"
eq "apply works" "$(curl -s -X POST -H "$H" -H "$P" -H "$J" --data '{"source":"upload"}' $B/api/update/apply | js "d['ok'],d['version']")" "True 99.0.0"
sleep 3; for _ in $(seq 30); do curl -s -o /dev/null "$B/" && break; sleep 0.3; done
eq "server came back on 99.0.0" "$(st "d['version']")" 99.0.0
eq "new page is served" "$(curl -s $B/ | grep -c 'NEW 99.0.0')" 1
eq "private gantt/data.js untouched" "$(cat "$T/app/gantt/data.js")" "MY PRIVATE PROJECTS"
eq "unlisted folders ignored" "$(ls "$T/app" | grep -c Ghant)" 0
eq "no stray temp files" "$(find "$T/app" -name '*.hd-new' | wc -l)" 0
eq "previous version saved" "$(st "d['previous']")" "$V0"
eq "zip works too" "$(curl -s -X POST -H "$H" -H "$P" --data-binary @"$T/src/good.zip" $B/api/update/upload | js "d['version']")" 1.2.0
eq "undo to previous" "$(curl -s -X POST -H "$H" -H "$P" -H "$J" --data '{"source":"previous"}' $B/api/update/apply | js "d['version']")" "$V0"
sleep 3; for _ in $(seq 30); do curl -s -o /dev/null "$B/" && break; sleep 0.3; done
eq "back on the first version" "$(st "d['version']")" "$V0"
eq "old page is back" "$(curl -s $B/ | grep -c 'NEW 99.0.0')" 0
eq "auto-update on" "$(curl -s -X POST -H "$H" -H "$P" -H "$J" --data '{"on":true}' $B/api/update/auto | js "d['auto']")" True
eq "removing the PIN turns auto off" "$(curl -s -X POST -H "$H" -H "$P" -H "$J" --data '{"new":""}' $B/api/pin >/dev/null; st "d['auto'],d['canUpdate']")" "False False"
curl -s -X POST -H "$H" -H "$J" --data '{"new":"4821"}' $B/api/pin >/dev/null
touch "$T/app/.dev-copy"
eq "dev copy never updates" "$(st "d['canUpdate'],d['dev']")" "False True"
eq "dev copy refuses upload" "$(code -X POST -H "$H" -H "$P" --data-binary @"$T/src/good.tar.gz" $B/api/update/upload)" 403
echo "update tests: $pass passed, $fail failed"; [ $fail -eq 0 ]
