#!/bin/bash
# Tests for www/cgi-bin/api. Runs the real CGI against a throw-away data folder.
#   ./tests/run.sh      (runs this plus JS syntax checks)
cd "$(dirname "$0")/.." || exit 1
API="$PWD/www/cgi-bin/api"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export HOMEDROP_ROOT="$T/data"
pass=0; fail=0
ok()   { pass=$((pass+1)); }
no()   { fail=$((fail+1)); echo "  FAIL: $1"; }
eq()   { [ "$2" = "$3" ] && ok || no "$1 (expected '$3', got '$2')"; }
has()  { case "$2" in *"$3"*) ok ;; *) no "$1 (expected to contain '$3', got '$2')" ;; esac; }
hasnt(){ case "$2" in *"$3"*) no "$1 (must not contain '$3', got '$2')" ;; *) ok ;; esac; }

# call METHOD "query" [body-file|-] [extra env as VAR=val ...]  -> sets $OUT (full response)
call() {
  local m="$1" q="$2" body="$3"; shift 3
  local len=0; [ -n "$body" ] && len=$(stat -c %s "$body")
  if [ -n "$body" ]; then
    OUT=$(env REQUEST_METHOD="$m" QUERY_STRING="$q" CONTENT_LENGTH="$len" HTTP_X_REQUESTED_WITH=t "$@" sh "$API" < "$body")
  else
    OUT=$(env REQUEST_METHOD="$m" QUERY_STRING="$q" CONTENT_LENGTH=0 HTTP_X_REQUESTED_WITH=t "$@" sh "$API" < /dev/null)
  fi
}
post() { call POST "$@"; }
get()  { call GET "$1" "" "${@:2}"; }
body() { printf '%s' "$OUT" | sed '1,/^\r\{0,1\}$/d'; }   # response body only
hdr()  { printf '%s' "$OUT" | tr -d '\r' | sed -n "s/^$1: //p"; }
status(){ printf '%s' "$OUT" | tr -d '\r' | sed -n 's/^Status: //p'; }
F() { printf '%s' "$2" > "$T/$1"; echo "$T/$1"; }

echo "files"
post "a=upload&name=a%20b.txt" "$(F f1 hello)"; has "upload ok" "$(body)" '"name":"a b.txt"'
post "a=upload&name=a%20b.txt" "$(F f1 hello)"; has "no overwrite -> (2)" "$(body)" 'a b (2).txt'
post "a=upload&name=..%2Fx"     "$(F f1 hello)"; eq "traversal rejected" "$(status)" "400 Bad Request"
post "a=upload&name=.hidden"    "$(F f1 hello)"; eq "dotfile rejected" "$(status)" "400 Bad Request"
call GET "a=upload&name=x" "" ; eq "GET upload rejected" "$(status)" "400 Bad Request"
post "a=upload" "$(F j $'\xff\xd8\xff\xe0xxxx')"; has "auto-name jpg" "$(body)" 'upload-'; has "auto-name ext" "$(body)" '.jpg'
printf '\x00\x00\x00\x18ftypheic\x00\x00' > "$T/h"; post "a=upload" "$T/h"; has "sniff heic" "$(body)" '.heic'
get "a=list"; has "list has file" "$(body)" '"name":"a b.txt"'

echo "trash"
post "a=delete&name=a%20b.txt" ""; has "delete ok" "$(body)" '"ok":true'
ID=$(body | sed 's/.*"id":"\([^"]*\)".*/\1/')
has "id has original name" "$ID" '__a b.txt'
get "a=list"; hasnt "gone from list" "$(body)" '"name":"a b.txt"'
get "a=trash"; has "in trash" "$(body)" '"name":"a b.txt"'
post "a=restore&id=$(printf %s "$ID" | sed 's/ /%20/g')" ""; has "restore ok" "$(body)" '"ok":true'
get "a=list"; has "restored" "$(body)" '"name":"a b.txt"'
post "a=restore&id=nope" ""; eq "restore missing -> 404" "$(status)" "404 Not Found"
post "a=delete&name=a%20b.txt" ""; ID=$(body | sed 's/.*"id":"\([^"]*\)".*/\1/')
post "a=purge&id=$(printf %s "$ID" | sed 's/ /%20/g')" ""; get "a=trash"; hasnt "purged" "$(body)" '"name":"a b.txt"'
post "a=delete&name=upload-x" ""; eq "delete missing -> 404" "$(status)" "404 Not Found"
post "a=emptytrash" ""; get "a=trash"; eq "trash empty" "$(body)" '{"items":[]}'
# old items auto-expire
mkdir -p "$T/data/trash"; echo x > "$T/data/trash/1__old.txt"; touch -d '40 days ago' "$T/data/trash/1__old.txt"
get "a=trash"; eq "30-day expiry" "$(body)" '{"items":[]}'

echo "stores / versions / conflicts"
get "a=get&n=calendar"; eq "empty store" "$(body)" '[]'; eq "version of missing" "$(hdr X-Version)" "0"
post "a=put&n=calendar&base=0" "$(F s1 '[{"id":"1"}]')"; has "put ok" "$(body)" '"ok":true'
V1=$(get "a=get&n=calendar"; hdr X-Version); get "a=get&n=calendar"; V1=$(hdr X-Version)
[ "$V1" != "0" ] && ok || no "version changes after write"
post "a=put&n=calendar&base=$V1" "$(F s2 '[{"id":"2"}]')"; has "put with fresh base ok" "$(body)" '"ok":true'
post "a=put&n=calendar&base=$V1" "$(F s3 '[{"id":"3"}]')"; eq "stale base -> 409" "$(status)" "409 Conflict"
get "a=get&n=calendar"; eq "conflict did not overwrite" "$(body)" '[{"id":"2"}]'
post "a=put&n=calendar" "$(F s4 'not json')"; eq "non-array rejected" "$(status)" "400 Bad Request"
post "a=put&n=evil" "$(F s4 '[]')"; eq "unknown store" "$(status)" "400 Bad Request"
get "a=get&n=../etc"; eq "store traversal" "$(status)" "400 Bad Request"
[ -z "$(ls -A "$T/data/appdata" | grep '^\.lock')" ] && ok || no "locks released"
for s in calendars shopping chores notes recipes weather info; do post "a=put&n=$s" "$(F st '[]')"; has "store $s" "$(body)" '"ok":true'; done

echo "summary"
post "a=put&n=shopping" "$(F st '[{"id":"a","text":"milk"}]')"
get "a=summary"; has "summary files" "$(body)" '"files":'; has "summary shopping" "$(body)" '"shopping":[{"id":"a","text":"milk"}]'; has "summary trash" "$(body)" '"trash":0'

echo "calendar feed"
get "a=ics&cal=all"; has "ics content-type" "$(hdr Content-Type)" "text/calendar"; has "empty feed valid" "$OUT" "BEGIN:VCALENDAR"
printf 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n' > "$T/c.ics"
post "a=putics&cal=all" "$T/c.ics"; has "putics ok" "$(body)" '"ok":true'
post "a=putics&cal=x" "$(F bad 'hello')"; eq "putics rejects non-ics" "$(status)" "400 Bad Request"
post "a=putics&cal=..%2Fx" "$T/c.ics"; eq "putics id validated" "$(status)" "400 Bad Request"
get "a=ics&cal=all"; has "feed served" "$OUT" "VERSION:2.0"

echo "photos / thumbs"
post "a=photo" "$(F p $'\xff\xd8\xff\xe0jpg')"; PN=$(body | sed 's/.*"name":"\([^"]*\)".*/\1/'); has "photo saved" "$PN" ".jpg"
post "a=photo" "$(F p2 'png!')"; eq "non-jpeg photo rejected" "$(status)" "400 Bad Request"
post "a=delphoto&name=$PN" ""; has "delphoto" "$(body)" '"ok":true'
post "a=delphoto&name=..%2F..%2Fx.jpg" ""; eq "delphoto traversal" "$(status)" "400 Bad Request"
post "a=thumb&name=nope.png" "$(F t $'\xff\xd8\xff\xe0x')"; eq "thumb for missing file" "$(status)" "404 Not Found"

echo "PIN"
echo 4821 > "$T/data/appdata/.pin"
post "a=put&n=notes" "$(F n '[]')"; eq "no pin -> 401" "$(status)" "401 Unauthorized"
post "a=put&n=notes" "$(F n '[]')" HTTP_X_PIN=0000; eq "wrong pin -> 401" "$(status)" "401 Unauthorized"
post "a=put&n=notes" "$(F n '[]')" HTTP_X_PIN=4821; has "right pin ok" "$(body)" '"ok":true'
post "a=delete&name=x" "" ; eq "delete needs pin" "$(status)" "401 Unauthorized"
get "a=get&n=notes"; has "reads stay open" "$(body)" '[]'
rm "$T/data/appdata/.pin"
post "a=put&n=notes" "$(F n '[]')"; has "pin removed -> open" "$(body)" '"ok":true'

echo; echo "api tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
