#!/bin/bash
# Tests for gantt/pmnote.py (log, note, add, list) run in a throw-away copy so your own notes.json is never touched.
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cp gantt/pmnote.py "$T/"; cp gantt/data.example.js "$T/data.js"
pass=0; fail=0; eq() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "  FAIL: $1 (expected '$3', got '$2')"; fi; }
P="python3 $T/pmnote.py"
eq "list shows sample items" "$($P list | grep -c .)" 7
ID=$($P add home "In progress" "Paint the garage" --status active --note "Two coats")
eq "add prints an id" "${ID:0:2}" "u-"
eq "added item is listed" "$($P list home | grep -c 'Paint the garage')" 1
B=$($P add side "Brand new group" "Robot arm" --before s-app)
eq "--before joins the target's group" "$($P list side | grep "$B" | cut -f3)" "Software"
eq "log accepted" "$($P log "$ID" worked "Primer done" | cut -d' ' -f1-2)" "added log"
eq "note accepted" "$($P note "$B" "Order servos" | cut -d' ' -f1-2)" "added note"
eq "unknown project refused" "$($P add nope g n 2>&1 | grep -c 'unknown project')" 1
eq "bad status refused" "$($P add home g n --status weird 2>&1 | grep -c 'status must be')" 1
eq "unknown id refused" "$($P log zzz worked x 2>&1 | grep -c 'unknown item id')" 1
eq "notes.json is valid JSON" "$(python3 -c "import json;json.load(open('$T/notes.json'));print('ok')")" ok
echo "pmnote tests: $pass passed, $fail failed"; [ $fail -eq 0 ]
