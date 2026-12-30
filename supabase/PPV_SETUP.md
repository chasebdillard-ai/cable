# Cable PPV — 5-Minute Bank-Grade Deployment Guide (Option A)

Everything in the Cable frontend (**Ch. 500 Cable PPV**, **Ch. 501 Cable PPV 2**, **`ppv.html`**, and **`ppv/buy.html`**) is already wired to your existing Supabase project (`cubbuiahnhgfpdeubldu.supabase.co`) and shared member login (`hvplus_session`).

Complete these 4 quick backend steps to start accepting live **Apple Pay, Google Pay, Credit/Debit Cards, and Cash App Pay** via **Stripe Checkout**:

---

## Step 1 — Run the Zero-Trust SQL Schema in Supabase
1. Open your Supabase Dashboard → **SQL Editor**.
2. Paste and run [`supabase/migrations/20261208_ppv_schema.sql`](migrations/20261208_ppv_schema.sql).
3. Verify under **Table Editor** that `ppv_events`, `ppv_streams`, `ppv_entitlements`, `ppv_sessions`, and `ppv_audit_log` all show **RLS Enabled**.

---

## Step 2 — Set Your Server Secrets (Never Committed to Git!)
In your local terminal (logged in with `supabase login`):

```bash
supabase link --project-ref cubbuiahnhgfpdeubldu

# 1. Stripe API secret key (from Stripe Dashboard -> Developers -> API keys)
supabase secrets set STRIPE_SECRET_KEY="sk_live_..."

# 2. Stripe Webhook signing secret (created in Step 4 below)
supabase secrets set STRIPE_WEBHOOK_SECRET="whsec_..."

# 3. Cloudflare Stream RS256 Signing Key (from Cloudflare Stream -> API / Signing Keys)
#    This ensures every buyer gets a private, expiring HLS URL that cannot be shared!
supabase secrets set CF_STREAM_SIGNING_KEY_ID="<your-cf-key-id>"
supabase secrets set CF_STREAM_SIGNING_JWK_B64="<base64-private-jwk>"
```

---

## Step 3 — Deploy the 4 Edge Functions
```bash
supabase functions deploy ppv-checkout --no-verify-jwt
supabase functions deploy ppv-webhook  --no-verify-jwt
supabase functions deploy ppv-stream   --no-verify-jwt
supabase functions deploy ppv-status   --no-verify-jwt
```
*(Note: `--no-verify-jwt` lets `ppv-webhook` accept Stripe POSTs and lets our functions return clean JSON errors; `ppv-checkout`, `ppv-stream`, and `ppv-status` all verify the user's Supabase JWT cryptographically via `sb.auth.getUser(jwt)`.)*

---

## Step 4 — Connect the Stripe Webhook
1. Open **Stripe Dashboard → Developers → Webhooks → Add endpoint**.
2. Endpoint URL:
   `https://cubbuiahnhgfpdeubldu.supabase.co/functions/v1/ppv-webhook`
3. Select these 3 events:
   - `checkout.session.completed` *(unlocks PPV instantly across Web, Mobile & Fire TV)*
   - `charge.refunded` *(automatically revokes access on refund)*
   - `charge.dispute.created` *(automatically revokes access on chargeback)*
4. Copy the `whsec_...` Signing Secret and save it via `supabase secrets set STRIPE_WEBHOOK_SECRET="whsec_..."`.
5. In **Stripe Dashboard → Settings → Payment methods**, make sure **Apple Pay**, **Google Pay**, **Cards**, and **Cash App Pay** are turned on.

---

## How to Launch a New Live PPV Event (30 Seconds)
1. In **Cloudflare Stream → Live Inputs**, create a live input, enable **"Require Signed URLs"**, and stream to it from OBS via RTMP.
2. Insert the public event row into `ppv_events` (`status = 'upcoming'` or `'live'`, `channel_num = 500` or `501`, `price_cents = 1499`).
3. Insert the private Cloudflare Stream UID into `ppv_streams` (`provider = 'cloudflare_stream'`, `stream_uid = '<uid>'`, `customer_subdomain = 'customer-xxxx'`).
4. Done! Ch. 500 / Ch. 501 inside Cable updates automatically with the new event card, countdown, Stripe Checkout, and Fire TV QR code!
