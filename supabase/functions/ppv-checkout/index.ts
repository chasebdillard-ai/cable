// Supabase Edge Function: ppv-checkout
// Creates a PCI-compliant Stripe Checkout Session (Apple Pay, Google Pay, Cards, Cash App Pay)
// for a verified Cable member (`hvplus_session`). Never touches raw card data.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResp } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const STRIPE_SECRET = Deno.env.get("STRIPE_SECRET_KEY")!;
const CABLE_BASE_URL = (Deno.env.get("CABLE_BASE_URL") || "https://chasebdillard-ai.github.io/cable").replace(/\/+$/, "");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResp(req, 405, { error: "Method not allowed" });
  }

  try {
    // 1. Verify caller JWT server-side (never trust client-supplied user_id!)
    const auth = req.headers.get("authorization") || "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!jwt) return jsonResp(req, 401, { error: "Please sign in to order PPV events." });

    const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: authErr } = await sb.auth.getUser(jwt);
    if (authErr || !userData?.user) {
      return jsonResp(req, 401, { error: "Session expired — please sign in again." });
    }
    const user = userData.user;

    // 2. Load requested event & verify it is purchasable
    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || "").trim().toLowerCase();
    const returnMode = body.mode === "phone" ? "phone" : "cable";
    if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
      return jsonResp(req, 400, { error: "Invalid event slug." });
    }

    const { data: ev, error: evErr } = await sb
      .from("ppv_events")
      .select("id, slug, channel_num, title, subtitle, poster_url, price_cents, currency, status, replay_until")
      .eq("slug", slug)
      .in("status", ["upcoming", "live", "replay"])
      .single();

    if (evErr || !ev) {
      return jsonResp(req, 404, { error: "This PPV event is not currently available for purchase." });
    }

    // 3. Prevent accidental double-purchase!
    const { data: existing } = await sb
      .from("ppv_entitlements")
      .select("id, status, expires_at")
      .eq("user_id", user.id)
      .eq("event_id", ev.id)
      .eq("status", "paid")
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (existing) {
      return jsonResp(req, 200, { already_owned: true, slug: ev.slug });
    }

    // 4. Create official Stripe Checkout Session via Stripe REST API
    const successUrl =
      returnMode === "phone"
        ? `${CABLE_BASE_URL}/ppv/buy.html?event=${encodeURIComponent(ev.slug)}&paid=1&session_id={CHECKOUT_SESSION_ID}`
        : `${CABLE_BASE_URL}/ppv.html?ch=${ev.channel_num}&event=${encodeURIComponent(ev.slug)}&paid=1&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl =
      returnMode === "phone"
        ? `${CABLE_BASE_URL}/ppv/buy.html?event=${encodeURIComponent(ev.slug)}&canceled=1`
        : `${CABLE_BASE_URL}/ppv.html?ch=${ev.channel_num}&event=${encodeURIComponent(ev.slug)}&canceled=1`;

    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("success_url", successUrl);
    form.set("cancel_url", cancelUrl);
    form.set("client_reference_id", user.id);
    if (user.email && !user.email.endsWith("@phone.blockbuster-plus.app")) {
      form.set("customer_email", user.email);
    }
    // Enable Cards (Apple Pay / Google Pay automatic) + Cash App Pay!
    form.set("payment_method_types[0]", "card");
    form.set("payment_method_types[1]", "cashapp");
    form.set("line_items[0][quantity]", "1");
    form.set("line_items[0][price_data][currency]", ev.currency || "usd");
    form.set("line_items[0][price_data][unit_amount]", String(ev.price_cents));
    form.set("line_items[0][price_data][product_data][name]", `Cable PPV · ${ev.title}`);
    form.set(
      "line_items[0][price_data][product_data][description]",
      ev.subtitle || "Live HD Broadcast + On Demand Replay on Cable"
    );
    if (ev.poster_url && ev.poster_url.startsWith("https://")) {
      form.set("line_items[0][price_data][product_data][images][0]", ev.poster_url);
    }
    form.set("metadata[user_id]", user.id);
    form.set("metadata[event_id]", ev.id);
    form.set("metadata[slug]", ev.slug);
    form.set("payment_intent_data[metadata][user_id]", user.id);
    form.set("payment_intent_data[metadata][event_id]", ev.id);
    form.set("payment_intent_data[metadata][slug]", ev.slug);

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${STRIPE_SECRET}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const session = await stripeRes.json();
    if (!stripeRes.ok || !session?.url) {
      console.error("Stripe Checkout error:", session);
      return jsonResp(req, 502, { error: session?.error?.message || "Payment gateway unavailable. Please try again." });
    }

    return jsonResp(req, 200, { checkout_url: session.url, session_id: session.id });
  } catch (err) {
    console.error("ppv-checkout fatal:", err);
    return jsonResp(req, 500, { error: "Unexpected checkout error." });
  }
});
