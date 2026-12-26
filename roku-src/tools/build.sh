#!/bin/sh
# Cable Roku 4.2.0: static checks, BrighterScript compile (0 errors required), then zip with files at the root.
# bsc: npm i brighterscript (the build machine has it in /workspace/work/roku30/node_modules).
set -e
cd "$(dirname "$0")/.."
python3 tools/check.py
if [ -n "$BSC" ]; then
  $BSC --rootDir . --files manifest "source/**/*" "components/**/*" "images/**/*" "fonts/**/*" "data/**/*" --createPackage false --stagingDir /tmp/bsstage > /tmp/bsc.log 2>&1 || { cat /tmp/bsc.log; exit 1; }
  grep -q "Found [1-9][0-9]* error" /tmp/bsc.log && { cat /tmp/bsc.log; exit 1; } || true
fi
# 4.2.0 (Points & Shop) is a beta build: it is NOT copied to roku-app/cable-roku.zip (the stable download, 4.0.4) until Chase confirms it on
# his Roku. Promote it then with: cp ../roku-app/cable-roku-4.2.0.zip ../roku-app/cable-roku.zip
OUT=../roku-app/cable-roku-4.2.0.zip
rm -f "$OUT"
zip -q -r -X -9 "$OUT" manifest source components images fonts data -x '*.DS_Store'

ls -l "$OUT"
