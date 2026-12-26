#!/bin/sh
# Deploy worker.js + trivia.js + collect.js + shoutouts.js + fantasy.js + points.js to cable-play with the Cloudflare API (script upload, same as `npx wrangler deploy`).
# Keeps the GRANT_KEY, SCHED_KEY, GH_TOKEN and COUNTS_KEY secrets (COUNTS_KEY = cable-counts RKEY, Fantasy scoring; set with the secrets API or `npx wrangler secret put NAME`).
# Needs a Workers-edit API token in CLOUDFLARE_API_TOKEN (or an auth gateway that adds it).
# First deploy only: MIGRATE=1 ./deploy.sh  (creates the SQLite Durable Object class Play, migration tag v1).
set -e
cd "$(dirname "$0")"
A=6b4b77a1384887b1f8d9639169296604
NAME=${NAME:-cable-play}   # QA: NAME=cable-play-qa-fn ./deploy.sh (a throwaway copy with its own Durable Object)
AUTH=""; [ -n "$CLOUDFLARE_API_TOKEN" ] && AUTH="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
MIG=""; [ "$MIGRATE" = "1" ] && MIG=',"migrations":{"new_tag":"v1","new_sqlite_classes":["Play"]}'
curl -sf -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/$NAME" ${AUTH:+-H "$AUTH"} \
  -F "metadata={\"main_module\":\"worker.js\",\"compatibility_date\":\"2026-12-01\",\"bindings\":[{\"type\":\"durable_object_namespace\",\"name\":\"PLAY\",\"class_name\":\"Play\"},{\"type\":\"service\",\"name\":\"ACCOUNTS\",\"service\":\"cable-accounts\"},{\"type\":\"service\",\"name\":\"COUNTS\",\"service\":\"cable-counts\"}],\"keep_bindings\":[\"secret_text\"]$MIG};type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module" \
  -F "trivia.js=@trivia.js;type=application/javascript+module" \
  -F "collect.js=@collect.js;type=application/javascript+module" \
  -F "shoutouts.js=@shoutouts.js;type=application/javascript+module" \
  -F "fantasy.js=@fantasy.js;type=application/javascript+module" \
  -F "points.js=@points.js;type=application/javascript+module" | python3 -c "import json,sys;r=json.load(sys.stdin);print('ok' if r['success'] else r['errors'], (r.get('result') or {}).get('etag',''))"
# enable the workers.dev route (first deploy)
curl -sf -X POST "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/$NAME/subdomain" ${AUTH:+-H "$AUTH"} -H "Content-Type: application/json" -d '{"enabled":true}' >/dev/null || true
