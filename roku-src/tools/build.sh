#!/bin/sh
# Cable Roku 4.3.0: What's New pop-up (data/whats_new.json = a copy of the site's whats_new.json); static checks, BrighterScript compile (0 errors required), then zip with files at the root.
# bsc: npm i brighterscript (the build machine has it in /workspace/work/roku30/node_modules).
set -e
cd "$(dirname "$0")/.."
cp ../whats_new.json data/whats_new.json
python3 tools/check.py
if [ -n "$BSC" ]; then
  $BSC --rootDir . --files manifest "source/**/*" "components/**/*" "images/**/*" "fonts/**/*" "data/**/*" --createPackage false --stagingDir "${BSSTAGE:-/tmp/bsstage}" > "${BSLOG:-/tmp/bsc.log}" 2>&1 || { cat "${BSLOG:-/tmp/bsc.log}"; exit 1; }
  grep -q "Found [1-9][0-9]* error" "${BSLOG:-/tmp/bsc.log}" && { cat "${BSLOG:-/tmp/bsc.log}"; exit 1; } || true
fi
# 4.3.0 is a beta build (Roku beta channel 906008): it is NOT copied to roku-app/cable-roku.zip (the stable download, 4.0.4) until Chase confirms it on
# his Roku. Promote it then with: cp ../roku-app/cable-roku-4.3.0.zip ../roku-app/cable-roku.zip
OUT=../roku-app/cable-roku-4.3.0.zip
rm -f "$OUT"
zip -q -r -X -9 "$OUT" manifest source components images fonts data -x '*.DS_Store'

ls -l "$OUT"
