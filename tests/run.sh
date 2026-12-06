#!/bin/bash
# Run everything: server tests, shell syntax, JavaScript syntax.
cd "$(dirname "$0")/.." || exit 1
rc=0
echo "== server tests (router-like command set) =="; bash tests/api.test.sh || rc=1
echo "== home server tests =="; bash tests/server.test.sh || rc=1
echo "== update tests =="; bash tests/update.test.sh || rc=1
echo "== family circle tests =="; bash tests/circle.test.sh || rc=1
echo "== pmnote tests =="; bash tests/pmnote.test.sh || rc=1
echo "== first-boot script tests =="; bash tests/firstboot.test.sh || rc=1
echo "== hull designer maths =="; if command -v node >/dev/null; then node tests/hulls.test.js | grep -v "^  ok" || rc=1; [ "${PIPESTATUS[0]}" = 0 ] || rc=1; else echo "  (node not installed, skipped)"; fi
echo "== shell syntax =="
for f in www/cgi-bin/api setup/image-files/etc/uci-defaults/99-homedrop setup/*.sh setup/pi/*.sh server/*.sh setup/pi/homedrop-kiosk setup/pi/homedrop-session setup/pi/homedrop-prepare-data tests/*.sh; do
  case "$f" in setup/*|tests/*) bash -n "$f" ;; *) sh -n "$f" ;; esac && echo "  ok  $f" || { echo "  BAD $f"; rc=1; }
done
echo "== javascript syntax =="
if command -v node >/dev/null; then
  for f in www/*.js www/apps/*.js; do [ "$f" = www/qr.js ] && continue; node --check "$f" && echo "  ok  $f" || { echo "  BAD $f"; rc=1; }; done
else echo "  (node not installed, skipped)"; fi
[ $rc -eq 0 ] && echo "ALL GOOD" || echo "FAILURES"
exit $rc
