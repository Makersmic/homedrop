#!/bin/bash
# Build the update file people can drop into Settings > Info:  ./setup/make-update.sh  ->  dist/homedrop-<version>.tar.gz
# Put the same file on a GitHub release (tag v<version>); HomeDrop's "Update now" reads that release.
# Release steps: 1) put the new number in VERSION  2) run the tests  3) run this  4) tag + publish the release.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
V="$(tr -d '[:space:]' < VERSION)"
[[ "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "VERSION must look like 1.2.3 (it says '$V')"; exit 1; }
[ -n "${SKIP_TESTS:-}" ] || bash tests/run.sh >/dev/null || { echo "Tests failed: run tests/run.sh"; exit 1; }   # CI sets SKIP_TESTS=1 (tests were run before tagging)
mkdir -p dist
OUT="dist/homedrop-$V.tar.gz"
tar -czf "$OUT" --transform "s,^,homedrop-$V/," \
  --exclude='__pycache__' --exclude='gantt/data.js' --exclude='gantt/notes.json' --exclude='gantt/files' --exclude='gantt/.notes-*' \
  VERSION README.md LICENSE OPERATIONS.md www server gantt setup docs tests
echo "Built $OUT ($(du -h "$OUT" | cut -f1)). Anyone can drop it on Settings > Info > Update from a file."
