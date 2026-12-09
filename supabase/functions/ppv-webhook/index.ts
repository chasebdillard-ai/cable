// Supabase Edge Function: ppv-webhook
// Cryptographically verifies Stripe-Signature (HMAC-SHA256 + 5-min replay protection).
// Grants PPV entitlements on `checkout.session.completed` and auto-revokes on refund/dispute.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyStripeSignature(rawBody: string, sigHeader: string, secret: string): Promise<boolean> {
  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const idx = kv.indexOf("=");
      return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ["", ""];
    })
  );
  const ts = Number(parts.t || 0);
  const sig = parts.v1 || "";
  if (!ts || !sig) return false;

  // Replay attack protection: reject signatures older than 5 minutes
  const ageSec = Math.abs(Math.floor(Date.now() / 1000) - ts);
  if (ageSec > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${rawBody}`));
  const expected = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return timingSafeEqual(expected, sig);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const sigHeader = req.headers.get("stripe-signature") || "";
  const rawBody = await req.text();

  const valid = await verifyStripeSignature(rawBody, sigHeader, STRIPE_WEBHOOK_SECRET);
  if (!valid) {
    console.warn("Rejected invalid Stripe webhook signature");
    return new Response("Invalid signature", { status: 400 });
  }

  const event = JSON.parse(rawBody);
  const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });

  try {
    if (event.type === "checkout.session.completed") {
      const sess = event.data.object;
      if (sess.payment_status !== "paid") {
        return new Response("Awaiting settlement", { status: 200 });
      }
      const userId = sess.metadata?.user_id || sess.client_reference_id;
      const eventId = sess.metadata?.event_id;
      if (!userId || !eventId) {
        return new Response("Missing metadata", { status: 200 });
      }

      const { data: ev } = await sb
        .from("ppv_events")
        .select("replay_until")
        .eq("id", eventId)
        .single();

      const expiresAt = ev?.replay_until || new Date(Date.now() + 72 * 3600 * 1000).toISOString();

      await sb.from("ppv_entitlements").upsert(
        {
          user_id: userId,
          event_id: eventId,
          stripe_checkout_session_id: sess.id,
          stripe_payment_intent_id: sess.payment_intent || null,
          amount_cents: sess.amount_total || 0,
          currency: sess.currency || "usd",
          status: "paid",
          expires_at: expiresAt,
        },
        { onConflict: "user_id,event_id" }
      );

      await sb.from("ppv_audit_log").insert({
        event_type: "purchase_completed",
        user_id: userId,
        event_id: eventId,
        stripe_ref: sess.id,
        meta: { amount_total: sess.amount_total, payment_intent: sess.payment_intent },
      });
    } else if (event.type === "charge.refunded" || event.type === "charge.dispute.created") {
      const obj = event.data.object;
      const pi = obj.payment_intent;
      if (pi) {
        const newStatus = event.type === "charge.refunded" ? "refunded" : "disputed";
        await sb
          .from("ppv_entitlements")
          .update({ status: newStatus })
          .eq("stripe_payment_intent_id", pi);

        await sb.from("ppv_audit_log").insert({
          event_type: newStatus,
          stripe_ref: pi,
          meta: { stripe_event_id: event.id },
        });
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("ppv-webhook error:", err);
    return new Response("Webhook processing error", { status: 500 });
  }
});
