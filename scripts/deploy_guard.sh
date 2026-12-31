#!/bin/sh
# Cable deploy guard. Runs as wrangler.jsonc "build.command", so every `wrangler deploy`
# (Cloudflare Workers Builds included) runs it first; a non-zero exit fails the build and
# the last good deployment stays live. Added 2026-12-30 after commit d44effc replaced the
# repo with an old partial folder and Workers Builds deployed it (5:32-5:39 PM ET outage).
# Bypass for a deliberate restructure: CABLE_GUARD_SKIP=1 (build env var), never by default.
set -u
cd "$(dirname "$0")/.." || exit 1
[ "${CABLE_GUARD_SKIP:-0}" = "1" ] && { echo "deploy_guard: skipped by CABLE_GUARD_SKIP=1"; exit 0; }

fail=0
bad() { echo "deploy_guard: FAIL: $*" >&2; fail=1; }

for p in wrangler.jsonc workers/watch/worker.js version.js livesync.js index.html classic/index.html \
         preview/app.js data/live-core.json roku/v2/guide.json; do
  [ -s "$p" ] || bad "missing or empty $p"
done

# 2026-12-31 launch: index.html = the Prism app (small page that loads preview/*), classic/index.html = the old app (big page)
if [ -f classic/index.html ]; then
  sz=$(wc -c < classic/index.html | tr -d ' ')
  [ "$sz" -gt 40000 ] || bad "classic/index.html is only $sz bytes (expected > 40000)"
fi
if [ -f index.html ]; then
  rs=$(wc -c < index.html | tr -d ' ')
  [ "$rs" -gt 5000 ] || bad "index.html is only $rs bytes (expected > 5000)"
  grep -q 'preview/app.js' index.html || bad "index.html does not load the Prism app (preview/app.js)"
fi

# JSON checks: node is always there (wrangler needs it); python3 as a fallback.
if command -v node >/dev/null 2>&1; then
  node -e '
    const fs=require("fs"); let bad=0;
    try { JSON.parse(fs.readFileSync("data/live-core.json","utf8")); }
    catch(e){ console.error("deploy_guard: FAIL: data/live-core.json is not valid JSON: "+e.message); bad=1; }
    try { const g=JSON.parse(fs.readFileSync("roku/v2/guide.json","utf8"));
          const n=Array.isArray(g.ch)?g.ch.length:0;
          if(n<400){ console.error("deploy_guard: FAIL: roku/v2/guide.json has "+n+" channels (expected >= 400)"); bad=1; } }
    catch(e){ console.error("deploy_guard: FAIL: roku/v2/guide.json is not valid JSON: "+e.message); bad=1; }
    process.exit(bad);' 2>&1 || fail=1
elif command -v python3 >/dev/null 2>&1; then
  python3 - <<'PY' || fail=1
import json, sys
bad = 0
try: json.load(open("data/live-core.json"))
except Exception as e: print("deploy_guard: FAIL: data/live-core.json is not valid JSON:", e); bad = 1
try:
    n = len(json.load(open("roku/v2/guide.json")).get("ch", []))
    if n < 400: print("deploy_guard: FAIL: roku/v2/guide.json has", n, "channels (expected >= 400)"); bad = 1
except Exception as e: print("deploy_guard: FAIL: roku/v2/guide.json is not valid JSON:", e); bad = 1
sys.exit(bad)
PY
else
  bad "neither node nor python3 available to validate JSON"
fi

# File count: tracked files when .git is there, else files on disk.
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  n=$(git ls-files | wc -l | tr -d ' ')
else
  n=$(find . -path ./.git -prune -o -path ./node_modules -prune -o -path ./.wrangler -prune -o -type f -print | wc -l | tr -d ' ')
fi
[ "$n" -gt 8000 ] || bad "only $n files in the tree (expected > 8000)"

if [ "$fail" -ne 0 ]; then
  echo "deploy_guard: refusing to deploy this tree; the live site keeps its last good version." >&2
  exit 1
fi
echo "deploy_guard: OK ($n files, index.html ${rs:-?} bytes, classic/index.html ${sz:-?} bytes)"
exit 0
