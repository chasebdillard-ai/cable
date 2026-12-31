#!/bin/sh
# Cable 5.0.3: theme tests in the brs interpreter (tools/test/test_themes.brs + the real theme functions, bundled by
# tools/test/bundle_themes.py), then every art file a theme names must be in the package, and the 4.x pick (pset.theme)
# must never be read. Needs: npm i brs (BRS=path to the brs binary). Exit 1 on any failure.
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
mkdir -p "$T/source"
cp -r data images fonts "$T/"
python3 tools/test/bundle_themes.py "$T/source/main.brs"
OUT=$(cd "$T" && HOME=/tmp ${BRS:-brs} --root "$T" source/main.brs 2>&1) || { echo "$OUT"; exit 1; }
echo "$OUT" | grep -v "^URI " || true
echo "$OUT" | grep -q "THEME TESTS FAILED" && exit 1
echo "$OUT" | grep -q "theme tests:" || exit 1
MISS=0
for u in $(echo "$OUT" | grep "^URI " | sed 's#^URI pkg:/##' | sort -u); do
  [ -f "$u" ] || { echo "missing art: $u"; MISS=1; }
done
[ $MISS = 0 ] || exit 1
echo "art files: $(echo "$OUT" | grep "^URI " | sort -u | wc -l) present"
if grep -n "pset\.theme\b" components/*.brs | grep -v "^[^:]*:[0-9]*:[[:space:]]*'"; then echo "pset.theme is still read"; exit 1; fi
echo "no reads of the 4.x pick (pset.theme)"
