#!/bin/sh
# Cable 5.0: run the feed-parsing tests (tools/test/test_p5.brs + components/P5Parse.brs) in the brs interpreter
# against roku/v5 (local copy by default, or the live site with LIVE=1). Needs: npm i brs (BRS=path to the brs binary).
set -e
cd "$(dirname "$0")/.."
T=$(mktemp -d)
mkdir -p "$T/feeds/now"
if [ "${LIVE:-0}" = "1" ]; then
  B=https://watch.cable-tv.workers.dev/roku/v5
  for f in $(cd ../roku/v5 && ls *.json hub/*.json g/*.json); do mkdir -p "$T/feeds/$(dirname $f)"; curl -sf "$B/$f" -o "$T/feeds/$f" || echo "missing live $f"; done
  for f in $(cd ../roku/v5/now && ls *.json); do curl -sf "$B/now/$f" -o "$T/feeds/now/$f" || true; done
else
  cp -r ../roku/v5/*.json ../roku/v5/hub ../roku/v5/g "$T/feeds/"
  cp ../roku/v5/now/*.json "$T/feeds/now/"
fi
(cd "$T/feeds" && ls *.json hub/*.json g/*.json | grep -v whats_new) > "$T/files.txt"
(cd "$T/feeds/now" && ls *.json) > "$T/now.txt"
cp tools/test/test_p5.brs components/P5Parse.brs "$T/"
cd "$T" && HOME=/tmp ${BRS:-brs} --root "$T" test_p5.brs P5Parse.brs
