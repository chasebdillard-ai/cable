#!/bin/sh
# Cable 5.0.2: selection / focus-routing tests in the brs interpreter. tools/test/bundle_route.py copies the channel's own
# key, focus and selection functions (Prism.brs, Nav.brs, MainScene.brs, P5Look.brs) into one program with
# tools/test/test_route.brs (mocks + a simulated remote); the real P5Item / P5Content components load from the brs root.
# Needs: npm i brs (BRS=path to the brs binary). Exit 1 on any failure.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
mkdir -p "$T/components" "$T/source"
cp components/P5Item.xml components/P5Item.brs components/P5Look.brs components/P5Content.xml "$T/components/"
python3 tools/test/bundle_route.py "$T/source/main.brs"
OUT=$(cd "$T" && HOME=/tmp ${BRS:-brs} --root "$T" source/main.brs 2>&1) || { echo "$OUT"; exit 1; }
echo "$OUT"
echo "$OUT" | grep -q "ROUTE TESTS FAILED" && exit 1
echo "$OUT" | grep -q "route tests:" || exit 1
