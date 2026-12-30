#!/bin/sh
# Deploy cable-paypal with the Cloudflare API (same as `npx wrangler deploy`). Needs a Workers-edit token in
# CLOUDFLARE_API_TOKEN (or Hark's auth gateway). WH_LIVE / WH_SANDBOX are the PayPal webhook ids (not secret; PayPal puts
# them in every signature). MIGRATE=1 only on the very first deploy (creates the SQLite Durable Object class Pay).
set -e
cd "$(dirname "$0")"
A=6b4b77a1384887b1f8d9639169296604; N=${NAME:-cable-paypal}
WL=$(cat webhooks.json 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('live',''))" 2>/dev/null || true)
WS=$(cat webhooks.json 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('sandbox',''))" 2>/dev/null || true)
MIG=""; [ "$MIGRATE" = "1" ] && MIG=',"migrations":{"new_tag":"v1","new_sqlite_classes":["Pay"]}'
AUTH=""; [ -n "$CLOUDFLARE_API_TOKEN" ] && AUTH="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
curl -s -X PUT "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/$N" ${AUTH:+-H "$AUTH"} \
  -F "metadata={\"main_module\":\"worker.js\",\"compatibility_date\":\"2026-12-01\",\"bindings\":[{\"type\":\"durable_object_namespace\",\"name\":\"PAY\",\"class_name\":\"Pay\"},{\"type\":\"service\",\"name\":\"ACCOUNTS\",\"service\":\"cable-accounts\"},{\"type\":\"service\",\"name\":\"CRON\",\"service\":\"cable-cron\"},{\"type\":\"plain_text\",\"name\":\"WH_LIVE\",\"text\":\"$WL\"},{\"type\":\"plain_text\",\"name\":\"WH_SANDBOX\",\"text\":\"$WS\"}]$MIG};type=application/json" \
  -F "worker.js=@worker.js;type=application/javascript+module" | python3 -c "import json,sys;r=json.load(sys.stdin);print('ok' if r['success'] else r['errors'], (r.get('result') or {}).get('etag',''))"
curl -s -X POST "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/$N/subdomain" ${AUTH:+-H "$AUTH"} -H "Content-Type: application/json" -d '{"enabled":true}' >/dev/null || true
