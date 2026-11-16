#!/bin/bash
# Run everything: server tests, shell syntax, JavaScript syntax.
cd "$(dirname "$0")/.." || exit 1
rc=0
echo "== server tests (router-like command set) =="; bash tests/api.test.sh || rc=1
echo "== first-boot script tests =="; bash tests/firstboot.test.sh || rc=1
echo "== shell syntax =="
for f in www/cgi-bin/api setup/image-files/etc/uci-defaults/99-homedrop setup/*.sh tests/*.sh; do
  case "$f" in setup/*.sh|tests/*) bash -n "$f" ;; *) sh -n "$f" ;; esac && echo "  ok  $f" || { echo "  BAD $f"; rc=1; }
done
echo "== javascript syntax =="
if command -v node >/dev/null; then
  for f in www/*.js; do [ "$f" = www/qr.js ] && continue; node --check "$f" && echo "  ok  $f" || { echo "  BAD $f"; rc=1; }; done
else echo "  (node not installed, skipped)"; fi
[ $rc -eq 0 ] && echo "ALL GOOD" || echo "FAILURES"
exit $rc
