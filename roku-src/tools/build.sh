#!/bin/sh
# Cable Roku 5.0.1 (Prism): static checks, BrighterScript compile (0 errors required), then zip with files at the root.
# Bundles offline fallbacks: data/whats_new.json (Roku notes, roku/v5/whats_new.json) and data/v5_home.json (Home feed).
# bsc: npm i brighterscript (the build machine has it in /workspace/work/roku30/node_modules).
set -e
cd "$(dirname "$0")/.."
cp ../roku/v5/whats_new.json data/whats_new.json
cp ../roku/v5/home.json data/v5_home.json
python3 tools/check.py
if [ -n "$BSC" ]; then
  $BSC --rootDir . --files manifest "source/**/*" "components/**/*" "images/**/*" "fonts/**/*" "data/**/*" --createPackage false --stagingDir "${BSSTAGE:-/tmp/bsstage}" > "${BSLOG:-/tmp/bsc.log}" 2>&1 || { cat "${BSLOG:-/tmp/bsc.log}"; exit 1; }
  grep -q "Found [1-9][0-9]* error" "${BSLOG:-/tmp/bsc.log}" && { cat "${BSLOG:-/tmp/bsc.log}"; exit 1; } || true
fi
# 5.0.0 is sideloaded / packaged by Chase: it is NOT copied to roku-app/cable-roku.zip, and 4.3.0 stays as the rollback
# (roku-app/cable-roku-4.3.0.zip). Promote it after his device test with: cp ../roku-app/cable-roku-5.0.1.zip ../roku-app/cable-roku.zip
OUT=../roku-app/cable-roku-5.0.1.zip
rm -f "$OUT"
zip -q -r -X -9 "$OUT" manifest source components images fonts data -x '*.DS_Store'

ls -l "$OUT"
