#!/bin/sh
# Deploy worker.js to cable-counts with the Cloudflare API (same as `npx wrangler deploy` here). Needs a Workers-edit
# API token in CLOUDFLARE_API_TOKEN (or an auth gateway that adds it). Keeps the RKEY secret binding. Prints the new version.
# ACCOUNTS = service binding to cable-accounts (owner sign-in check for the Studio apps, 2026-12-23).
set -e
cd "$(dirname "$0")"
A=6b4b77a1384887b1f8d9639169296604
AUTH=""; [ -n "$CLOUDFLARE_API_TOKEN" ] && AUTH="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
curl -sf -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/cable-counts" ${AUTH:+-H "$AUTH"} \
  -F 'metadata={"main_module":"worker.js","compatibility_date":"2026-12-01","bindings":[{"type":"durable_object_namespace","name":"COUNTER","class_name":"Counter"},{"type":"service","name":"ACCOUNTS","service":"cable-accounts"}],"keep_bindings":["secret_text"]};type=application/json' \
  -F "worker.js=@worker.js;type=application/javascript+module" | python3 -c "import json,sys;r=json.load(sys.stdin);print('ok' if r['success'] else r['errors'], (r.get('result') or {}).get('deployment_id',''), (r.get('result') or {}).get('etag',''))"
