#!/bin/bash
# Family circle: two real servers pair and message each other; invites, tokens, outbox, limits, tailnet rule, PIN.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'kill $PA $PB $PC 2>/dev/null; rm -rf "$T"' EXIT
export HOMEDROP_CIRCLE_SCALE=0.05
QA=$((20000 + RANDOM % 9000)); QB=$((QA + 1)); QC=$((QA + 2)); A=http://127.0.0.1:$QA; B=http://127.0.0.1:$QB; C=http://127.0.0.1:$QC
start() { python3 server/homedrop-server.py --port "$2" --host 127.0.0.1 --data "$T/$1" --gantt 127.0.0.1:1 $3 >/dev/null 2>&1 & eval "P$4=$!"; for _ in $(seq 30); do curl -s -o /dev/null "http://127.0.0.1:$2/" && break; sleep 0.2; done; }
start a $QA "" A; start b $QB "" B
H='X-Requested-With: t'; J='Content-Type: application/json'
pass=0; fail=0; eq() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "  FAIL: $1 (expected '$3', got '$2')"; fi; }
js() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
act() { curl -s -X POST -H "$H" -H "$J" ${PINH:+-H "$PINH"} --data "$2" "$1/api/circle"; }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
st() { curl -s -H "$H" "$1/api/circle"; }
eq "status has an id" "$(st $A | js "d['self']['id'][:2]")" h-
eq "status needs header" "$(code $A/api/circle)" 400
eq "invite needs a name" "$(code -X POST -H "$H" -H "$J" --data '{"action":"invite"}' $A/api/circle)" 400
act $A '{"action":"setname","name":"Home A"}' >/dev/null; act $B '{"action":"setname","name":"Home B"}' >/dev/null
eq "invite needs an address" "$(code -X POST -H "$H" -H "$J" --data '{"action":"invite"}' $A/api/circle)" 400
eq "ftp address refused" "$(code -X POST -H "$H" -H "$J" --data '{"action":"seturl","url":"ftp://x"}' $A/api/circle)" 400
eq "metadata address refused" "$(code -X POST -H "$H" -H "$J" --data '{"action":"seturl","url":"http://169.254.169.254"}' $A/api/circle)" 400
act $A "{\"action\":\"seturl\",\"url\":\"$A/\"}" >/dev/null; act $B "{\"action\":\"seturl\",\"url\":\"$B\"}" >/dev/null
eq "id is stable" "$(st $A | js "d['self']['id']")" "$(st $A | js "d['self']['id']")"
CODE=$(act $A '{"action":"invite"}' | js "d['code']")
eq "code looks right" "${CODE:0:4}" HD1.
eq "bad code refused" "$(code -X POST -H "$H" -H "$J" --data '{"action":"join","code":"nonsense"}' $B/api/circle)" 400
eq "join works" "$(act $B "{\"action\":\"join\",\"code\":\"$CODE\"}" | js "d['joined']")" "Home A"
eq "A lists B" "$(st $A | js "[p['name'] for p in d['peers']]")" "['Home B']"
eq "B lists A" "$(st $B | js "[p['name'] for p in d['peers']]")" "['Home A']"
eq "no token in status" "$(st $A | grep -ci 'token')" 0
eq "invite is single use" "$(act $B "{\"action\":\"join\",\"code\":\"$CODE\"}" | js "d['error'][:20]")" "That invite is used "
eq "still one peer" "$(st $B | js "len(d['peers'])")" 1
# expired invite
CODE2=$(act $A '{"action":"invite"}' | js "d['code']")
python3 - "$T/a/appdata/circle.json" <<'PY'
import json,sys; p=sys.argv[1]; s=json.load(open(p)); [i.update(expires=1) for i in s["invites"]]; json.dump(s,open(p,"w"))
PY
eq "expired invite refused" "$(act $B "{\"action\":\"join\",\"code\":\"$CODE2\"}" | js "'expired' in d['error']")" True
# messages
act $B '{"action":"send","text":"Hi from B <b>bold</b>"}' >/dev/null; sleep 1.5
eq "A got the message" "$(st $A | js "d['inbox'][0]['text'],d['inbox'][0]['from_name'],d['unread']")" "Hi from B <b>bold</b> Home B 1"
eq "B sees delivered" "$(st $B | js "d['sent'][0]['to'][0]['state']")" delivered
act $A '{"action":"send","text":"Reply from A"}' >/dev/null; sleep 1.5
eq "B got the reply" "$(st $B | js "d['inbox'][0]['text']")" "Reply from A"
eq "empty message refused" "$(code -X POST -H "$H" -H "$J" --data '{"action":"send","text":"  "}' $A/api/circle)" 400
eq "long message refused" "$(python3 -c "import json;print(json.dumps({'action':'send','text':'x'*2001}))" | curl -s -o /dev/null -w '%{http_code}' -X POST -H "$H" -H "$J" --data @- $A/api/circle)" 400
act $A '{"action":"read","id":"all"}' >/dev/null
eq "mark read" "$(st $A | js "d['unread']")" 0
# peer API: tokens and limits
TOKB=$(python3 -c "import json;print(json.load(open('$T/b/appdata/circle.json'))['peers'][0]['theirToken'])")   # what B presents to A
eq "no token refused" "$(code -X POST -H "$J" --data '{"id":"abcd1234","text":"x"}' $A/circle/v1/message)" 401
eq "wrong token refused" "$(code -X POST -H "$J" -H 'Authorization: Bearer nope' --data '{"id":"abcd1234","text":"x"}' $A/circle/v1/message)" 401
eq "unknown endpoint" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{}' $A/circle/v1/cgi-bin)" 404
eq "peer token does not open the api" "$(code -H "Authorization: Bearer $TOKB" "$A/cgi-bin/api?a=get&n=notes")" 200
for i in 1 2; do curl -s -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"dup-0001","text":"once"}' $A/circle/v1/message >/dev/null; done
eq "retry never duplicates" "$(st $A | js "sum(1 for m in d['inbox'] if m['id']=='dup-0001')")" 1
# recipes
mkdir -p "$T/b/photos"; python3 -c "
import base64,sys;open('$T/b/photos/p.png','wb').write(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))"
curl -s -X POST -H "$H" --data '[{"id":"r1","title":"Pancakes","url":"https://example.com/p","ingredients":"flour\nmilk","steps":"mix\nfry","photo":"p.png","ts":1}]' "$B/cgi-bin/api?a=put&n=recipes" >/dev/null
PIDA=$(st $B | js "d['peers'][0]['id']")
eq "unknown recipe" "$(code -X POST -H "$H" -H "$J" --data "{\"action\":\"sendrecipe\",\"id\":\"nope\",\"to\":[\"$PIDA\"]}" $B/api/circle)" 404
eq "needs a recipient" "$(code -X POST -H "$H" -H "$J" --data '{"action":"sendrecipe","id":"r1","to":[]}' $B/api/circle)" 400
act $B "{\"action\":\"sendrecipe\",\"id\":\"r1\",\"to\":[\"$PIDA\"]}" >/dev/null; sleep 2
eq "recipe arrives" "$(st $A | js "len(d['recipes']),d['recipes'][0]['recipe']['title'],d['recipes'][0]['from_name']")" "1 Pancakes Home B"
PH=$(st $A | js "d['recipes'][0]['recipe']['photo']")
eq "photo stored with a safe name" "${PH:0:4}" rcp-
eq "photo is served" "$(code $A/photos/$PH)" 200
eq "recipe counts as unread (plus the 1 message)" "$(st $A | js "d['unread']")" 2
eq "sender sees it delivered" "$(st $B | js "d['sent'][0]['kind'],d['sent'][0]['to'][0]['state']")" "recipe delivered"
RID=$(st $A | js "d['recipes'][0]['id']")
curl -s -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data "{\"id\":\"$RID\",\"recipe\":{\"title\":\"Pancakes\"}}" $A/circle/v1/recipe >/dev/null
eq "recipe retry never duplicates" "$(st $A | js "len(d['recipes'])")" 1
curl -s -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"evil-0001","recipe":{"title":"<b>Evil</b>","url":"javascript:alert(1)","photo_b64":"aGVsbG8="}}' $A/circle/v1/recipe >/dev/null
eq "bad url and fake photo are dropped" "$(st $A | js "[(r['recipe']['url'],r['recipe']['photo']) for r in d['recipes'] if r['id']=='evil-0001']")" "[('', '')]"
eq "recipe without title refused" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"empty-001","recipe":{"title":" "}}' $A/circle/v1/recipe)" 400
eq "huge recipe refused" "$(python3 -c "print('{\"id\":\"big-00001\",\"recipe\":{\"title\":\"x\",\"photo_b64\":\"'+'A'*800000+'\"}}')" | curl -s -o /dev/null -w '%{http_code}' -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data @- $A/circle/v1/recipe)" 413
eq "recipe needs a peer token" "$(code -X POST -H "$J" --data '{"id":"x1234","recipe":{"title":"x"}}' $A/circle/v1/recipe)" 401
act $A "{\"action\":\"recipe_dismiss\",\"id\":\"evil-0001\"}" >/dev/null
act $A "{\"action\":\"recipe_keep\",\"id\":\"$RID\"}" >/dev/null
eq "keep leaves the inbox" "$(st $A | js "len(d['recipes'])")" 0
eq "kept photo stays" "$(code $A/photos/$PH)" 200
# permissions
PIDB=$(st $A | js "d['peers'][0]['id']")
act $A "{\"action\":\"allow\",\"id\":\"$PIDB\",\"kind\":\"messages\",\"on\":false}" >/dev/null
act $B '{"action":"send","text":"perm test"}' >/dev/null; sleep 1.5
eq "refused message is marked failed" "$(st $B | js "d['sent'][0]['to'][0]['state']")" failed
eq "A has no 'perm test'" "$(st $A | js "sum(1 for m in d['inbox'] if m['text']=='perm test')")" 0
act $A "{\"action\":\"allow\",\"id\":\"$PIDB\",\"kind\":\"messages\",\"on\":true}" >/dev/null
act $B "{\"action\":\"resend\",\"id\":\"$(st $B | js "d['sent'][0]['id']")\"}" >/dev/null; sleep 1.5
eq "resend works once allowed" "$(st $B | js "d['sent'][0]['to'][0]['state']")" delivered
act $A "{\"action\":\"allow\",\"id\":\"$PIDB\",\"kind\":\"photos\",\"on\":false}" >/dev/null
eq "permission shows in status" "$(st $A | js "d['peers'][0]['allow']")" "{'messages': True, 'recipes': True, 'photos': False}"
act $A "{\"action\":\"allow\",\"id\":\"$PIDB\",\"kind\":\"photos\",\"on\":true}" >/dev/null
# shared galleries
mkdir -p "$T/b/share"; cp "$T/b/photos/p.png" "$T/b/share/a.png"; (printf '\xff\xd8\xff'; head -c 3000 /dev/urandom) > "$T/b/share/b.jpg"
curl -s -X POST -H "$H" --data '[{"id":"al1","name":"Beach day","items":["a.png","b.jpg","missing.png"]}]' "$B/cgi-bin/api?a=put&n=albums" >/dev/null
eq "share needs a recipient" "$(code -X POST -H "$H" -H "$J" --data '{"action":"shareoffer","album":"al1","to":[]}' $B/api/circle)" 400
eq "unknown gallery" "$(code -X POST -H "$H" -H "$J" --data "{\"action\":\"shareoffer\",\"album\":\"nope\",\"to\":[\"$PIDA\"]}" $B/api/circle)" 404
act $B "{\"action\":\"shareoffer\",\"album\":\"al1\",\"to\":[\"$PIDA\"]}" >/dev/null; sleep 2
eq "offer arrives (missing file skipped)" "$(st $A | js "len(d['offers_in']),d['offers_in'][0]['name'],d['offers_in'][0]['count'],d['offers_in'][0]['state']")" "1 Beach day 2 offered"
OID=$(st $A | js "d['offers_in'][0]['id']")
TOKA=$(python3 -c "import json;print(json.load(open('$T/a/appdata/circle.json'))['peers'][0]['theirToken'])")
eq "nothing is copied before you say yes" "$(ls "$T/a/share" | grep -c '^fam-')" 0
eq "photo needs a token" "$(code -X POST -H "$J" --data "{\"offer\":\"$OID\",\"i\":0}" $B/circle/v1/photo)" 401
eq "photo out of range" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKA" --data "{\"offer\":\"$OID\",\"i\":9}" $B/circle/v1/photo)" 404
eq "photo wrong offer" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKA" --data '{"offer":"zzz","i":0}' $B/circle/v1/photo)" 404
eq "photo path tricks refused" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKA" --data "{\"offer\":\"$OID\",\"i\":\"../../x\"}" $B/circle/v1/photo)" 404
act $A "{\"action\":\"offer_get\",\"id\":\"$OID\"}" >/dev/null
for _ in $(seq 40); do [ "$(st $A | js "d['offers_in'][0]['state']")" = done ] && break; sleep 0.3; done
eq "gallery copied" "$(st $A | js "d['offers_in'][0]['state'],d['offers_in'][0]['got']")" "done 2"
eq "files are tagged with their origin" "$(ls "$T/a/share" | grep -c '^fam-')" 2
eq "copy is identical" "$(cmp "$T/a/share/$(ls "$T/a/share" | grep 'a.png$')" "$T/b/share/a.png" && echo same)" same
eq "gallery made on A" "$(curl -s "$A/cgi-bin/api?a=get&n=albums" | js "d[0]['name'],len(d[0]['items'])")" "Home B: Beach day 2"
act $B "{\"action\":\"offer_stop\",\"id\":\"$OID\"}" >/dev/null
eq "stopped offer cannot be pulled" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKA" --data "{\"offer\":\"$OID\",\"i\":0}" $B/circle/v1/photo)" 404
eq "script file refused in an offer" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"off-00001","name":"x","files":[{"name":"evil.sh","size":3}]}' $A/circle/v1/offer)" 400
eq "negative size refused" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"off-00002","name":"x","files":[{"name":"a.png","size":-5}]}' $A/circle/v1/offer)" 400
eq "oversize offer refused" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"off-00003","name":"x","files":[{"name":"a.png","size":2000000000}]}' $A/circle/v1/offer)" 400
eq "offer needs a token" "$(code -X POST -H "$J" --data '{"id":"off-00004","name":"x","files":[{"name":"a.png","size":3}]}' $A/circle/v1/offer)" 401
act $A "{\"action\":\"offer_dismiss\",\"id\":\"$OID\"}" >/dev/null
eq "dismissed offer is gone" "$(st $A | js "len(d['offers_in'])")" 0
# a home changes its address: peers are told, but only believe a new address that answers
act $A "{\"action\":\"seturl\",\"url\":\"http://localhost:$QA\"}" >/dev/null; sleep 1.5
eq "peer learns the new address" "$(st $B | js "d['peers'][0]['url']")" "http://localhost:$QA"
act $A '{"action":"seturl","url":"http://127.0.0.1:1"}' >/dev/null; sleep 1.5
eq "an address that does not answer is not believed" "$(st $B | js "d['peers'][0]['url']")" "http://localhost:$QA"
act $A "{\"action\":\"seturl\",\"url\":\"$A\"}" >/dev/null; sleep 2
eq "address back to normal" "$(st $B | js "d['peers'][0]['url']")" "$A"
eq "messages still flow" "$(act $B '{"action":"send","text":"after move"}' >/dev/null; sleep 1.5; st $A | js "sum(1 for m in d['inbox'] if m['text']=='after move')")" 1
# PIN
echo 4321 > "$T/a/appdata/.pin"
eq "send needs PIN" "$(code -X POST -H "$H" -H "$J" --data '{"action":"send","text":"x"}' $A/api/circle)" 401
eq "invite needs PIN" "$(code -X POST -H "$H" -H "$J" --data '{"action":"invite"}' $A/api/circle)" 401
PINH='X-Pin: 4321'; eq "PIN works" "$(code -X POST -H "$H" -H "$J" -H "$PINH" --data '{"action":"read","id":"all"}' $A/api/circle)" 200
eq "peer message does not need the PIN" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"nopin-001","text":"y"}' $A/circle/v1/message)" 200
last=0; for i in $(seq 35); do last=$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data "{\"id\":\"rate-$i-xx\",\"text\":\"r\"}" $A/circle/v1/message); done
eq "rate limit" "$last" 429
# outbox: B is down, A sends, B comes back
kill $PB; sleep 0.5
act $A '{"action":"send","text":"While you were out"}' >/dev/null; sleep 1
eq "waiting while peer is down" "$(st $A | js "d['sent'][0]['to'][0]['state']")" waiting
start b $QB "" B; sleep 3
eq "delivered after peer came back" "$(st $A | js "d['sent'][0]['to'][0]['state']")" delivered
eq "peer has it" "$(st $B | js "d['inbox'][0]['text']")" "While you were out"
# ping
eq "ping reaches" "$(act $A '{"action":"ping"}' | js "d['peers'][0]['reach']")" ok
# unpair on A removes B's record too
act $A "{\"action\":\"unpair\",\"id\":\"$(st $A | js "d['peers'][0]['id']")\"}" >/dev/null; sleep 1
eq "A has no peers" "$(st $A | js "len(d['peers'])")" 0
eq "B has no peers" "$(st $B | js "len(d['peers'])")" 0
eq "removed home's token is refused" "$(code -X POST -H "$J" -H "Authorization: Bearer $TOKB" --data '{"id":"gone-0001","text":"z"}' $A/circle/v1/message)" 401
# tailnet rule: a server that sees loopback as "the tailnet"
start c $QC "--tailnet-net 127.0.0.0/8" C
eq "tailnet: page blocked" "$(code $C/)" 403
eq "tailnet: api blocked" "$(code "$C/cgi-bin/api?a=get&n=notes")" 403
eq "tailnet: files blocked" "$(code $C/files/x)" 403
eq "tailnet: local circle api blocked" "$(code -H "$H" $C/api/circle)" 403
eq "tailnet: traversal gets nothing" "$(code --path-as-is "$C/circle/v1/../cgi-bin/api?a=get&n=notes")" 404
eq "tailnet: circle reachable" "$(code -X POST -H "$J" --data '{}' $C/circle/v1/ping)" 401
echo "circle tests: $pass passed, $fail failed"; [ $fail -eq 0 ]
