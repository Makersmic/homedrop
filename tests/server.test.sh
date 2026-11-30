#!/bin/bash
# Smoke test for server/homedrop-server.py (the home-computer server): upload, download, Range, sandboxing, traversal, CSRF.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'kill $SP 2>/dev/null; rm -rf "$T"' EXIT
PORT=$((20000 + RANDOM % 20000)); B=http://127.0.0.1:$PORT
python3 server/homedrop-server.py --port "$PORT" --host 127.0.0.1 --data "$T/d" --gantt 127.0.0.1:1 >/dev/null 2>&1 & SP=$!
for _ in $(seq 30); do curl -s -o /dev/null "$B/" && break; sleep 0.2; done
pass=0; fail=0; eq() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "  FAIL: $1 (expected '$3', got '$2')"; fi; }
head -c 1500000 /dev/urandom > "$T/big.bin"; printf '<script>1</script>' > "$T/x.html"
H='X-Requested-With: t'
eq "index" "$(curl -s -o /dev/null -w '%{http_code}' $B/)" 200
eq "upload" "$(curl -s -X POST -H "$H" --data-binary @"$T/big.bin" "$B/cgi-bin/api?a=upload&name=big%20file.bin" | grep -c '"ok":true')" 1
eq "download identical" "$(curl -s "$B/files/big%20file.bin" | cmp - "$T/big.bin" && echo same)" same
eq "range" "$(curl -s -o /dev/null -w '%{http_code}' -r 10-19 "$B/files/big%20file.bin")" 206
curl -s -X POST -H "$H" --data-binary @"$T/x.html" "$B/cgi-bin/api?a=upload&name=x.html" >/dev/null
eq "html is a download" "$(curl -sI "$B/files/x.html" | tr -d '\r' | grep -ci 'content-disposition: attachment')" 1
eq "html is sandboxed" "$(curl -sI "$B/files/x.html" | tr -d '\r' | grep -ci 'content-security-policy: sandbox')" 1
eq "traversal 1" "$(curl -s --path-as-is -o /dev/null -w '%{http_code}' "$B/files/../../../../etc/passwd")" 404
eq "traversal 2" "$(curl -s -o /dev/null -w '%{http_code}' "$B/files/%2e%2e%2fappdata%2fnotes.json")" 404
eq "post needs header" "$(curl -s -X POST --data-binary x "$B/cgi-bin/api?a=upload&name=z" | grep -c 'X-Requested-With')" 1
eq "store round trip" "$(curl -s -X POST -H "$H" --data '[{"a":1}]' "$B/cgi-bin/api?a=put&n=theme" >/dev/null; curl -s "$B/cgi-bin/api?a=get&n=theme")" '[{"a":1}]'
eq "gantt redirect" "$(curl -s -o /dev/null -w '%{http_code}' $B/gantt)" 301
eq "gantt down -> 502" "$(curl -s -o /dev/null -w '%{http_code}' $B/gantt/)" 502
# --- the separate sitter link ---
J='Content-Type: application/json'
eq "link needs the header" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" --data '{"action":"create"}' $B/api/sitterlink)" 400
curl -s -X POST -H "$H" --data '[{"checks":[{"id":"c1","text":"Bath","done":false},{"id":"c2","text":"Medicine","done":false}],"kids":[{"id":"k1","name":"Mia"}]}]' "$B/cgi-bin/api?a=put&n=sitter" >/dev/null
TOK=$(curl -s -X POST -H "$H" -H "$J" --data '{"action":"create"}' $B/api/sitterlink | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
eq "token looks right" "${#TOK}" 22
eq "sitter page opens" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$TOK/)" 200
eq "sitter asset opens" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$TOK/sitter-view.js)" 200
eq "other files are NOT reachable" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$TOK/app.js)" 404
eq "api script is NOT reachable" "$(curl -s -o /dev/null -w '%{http_code}' "$B/s/$TOK/cgi-bin/api?a=get&n=notes")" 404
eq "traversal is NOT reachable" "$(curl -s --path-as-is -o /dev/null -w '%{http_code}' "$B/s/$TOK/fonts/../app.js")" 404
eq "wrong token refused" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/not-the-token/)" 404
eq "sitter data readable" "$(curl -s "$B/s/$TOK/api?a=sitter" | python3 -c "import sys,json;print(json.load(sys.stdin)['sitter']['kids'][0]['name'])")" Mia
eq "tick needs the header" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" --data '{"id":"c1","done":true}' "$B/s/$TOK/api?a=tick")" 400
eq "tick works" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$H" -H "$J" --data '{"id":"c1","done":true}' "$B/s/$TOK/api?a=tick")" 200
eq "tick is saved" "$(curl -s "$B/cgi-bin/api?a=get&n=sitter" | python3 -c "import sys,json;c=json.load(sys.stdin)[0]['checks'];print(c[0]['done'],c[1]['done'],bool(c[0]['doneAt']))")" "True False True"
eq "unknown tick refused" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$H" -H "$J" --data '{"id":"zz","done":true}' "$B/s/$TOK/api?a=tick")" 404
eq "sitter cannot write other stores" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$H" -H "$J" --data '[]' "$B/s/$TOK/api?a=put&n=notes")" 400
curl -s -X POST -H "$H" -H "$J" --data '{"action":"revoke"}' $B/api/sitterlink >/dev/null
eq "revoked link stops working" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$TOK/)" 404
T2=$(curl -s -X POST -H "$H" -H "$J" --data '{"action":"create","hours":0.0004}' $B/api/sitterlink | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
eq "timed link works at first" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$T2/)" 200
sleep 2
eq "timed link expires" "$(curl -s -o /dev/null -w '%{http_code}' $B/s/$T2/)" 404
mkdir -p "$T/d/appdata"; echo 4321 > "$T/d/appdata/.pin"
eq "gantt change needs PIN" "$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'Content-Type: application/json' --data '{}' $B/gantt/api/state)" 401
eq "link needs the PIN too" "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H "$H" -H "$J" --data '{"action":"create"}' $B/api/sitterlink)" 401
eq "gantt change with PIN reaches proxy" "$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'X-Pin: 4321' -H 'Content-Type: application/json' --data '{}' $B/gantt/api/state)" 502
echo "server tests: $pass passed, $fail failed"; [ $fail -eq 0 ]
