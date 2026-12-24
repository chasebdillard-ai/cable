#!/bin/sh
# Deploy worker.js to cable-beta with the Cloudflare API (script upload, same as `npx wrangler deploy`).
# Needs a Workers-edit API token in CLOUDFLARE_API_TOKEN (or an auth gateway that adds it). Keeps the ADMIN_KEY and GRANT_KEY secrets.
# First deploy only: MIGRATE=1 ./deploy.sh  (creates the SQLite Durable Object class Beta, migration tag v1).
set -e
cd "$(dirname "$0")"
A=6b4b77a1384887b1f8d9639169296604
AUTH=""; [ -n "$CLOUDFLARE_API_TOKEN" ] && AUTH="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
MIG=""; [ "$MIGRATE" = "1" ] && MIG=',"migrations":{"new_tag":"v1","new_sqlite_classes":["Beta"]}'
curl -s -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/cable-beta" ${AUTH:+-H "$AUTH"} \
  -F "metadata={\"main_module\":\"worker.js\",\"compatibility_date\":\"2026-12-01\",\"bindings\":[{\"type\":\"durable_object_namespace\",\"name\":\"BETA\",\"class_name\":\"Beta\"},{\"type\":\"service\",\"name\":\"ACCOUNTS\",\"service\":\"cable-accounts\",\"environment\":\"production\"},{\"type\":\"service\",\"name\":\"PLAY\",\"service\":\"cable-play\",\"environment\":\"production\"}],\"keep_bindings\":[\"secret_text\"]$MIG};type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module" | python3 -c "import json,sys;r=json.load(sys.stdin);print('ok' if r['success'] else r['errors'], (r.get('result') or {}).get('etag',''))"
