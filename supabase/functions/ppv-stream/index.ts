// Supabase Edge Function: ppv-stream
// Verifies JWT + paid entitlement + max concurrent devices, then mints a short-lived
// RS256 signed Cloudflare Stream playback URL (or Mux / direct fallback).
// Stream URLs NEVER appear in live.json or browser code!
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResp } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CF_KEY_ID = Deno.env.get("CF_STREAM_SIGNING_KEY_ID") || "";
const CF_JWK_B64 = Deno.env.get("CF_STREAM_SIGNING_JWK_B64") || ""; // Base64-encoded RSA private JWK from Cloudflare Stream

function b64url(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function mintCloudflareSignedToken(videoUid: string, ttlSeconds: number): Promise<string> {
  if (!CF_KEY_ID || !CF_JWK_B64) {
    throw new Error("Cloudflare Stream signing keys not configured on server.");
  }
  const jwk = JSON.parse(atob(CF_JWK_B64));
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", kid: CF_KEY_ID }));
  const payload = b64url(
    JSON.stringify({
      sub: videoUid,
      kid: CF_KEY_ID,
      exp: now + ttlSeconds,
      nbf: now - 30,
      downloadable: false,
      accessRules: [{ type: "any", action: "allow" }],
    })
  );
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${payload}`)
  );
  return `${header}.${payload}.${b64url(new Uint8Array(sig))}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResp(req, 405, { error: "Method not allowed" });
  }

  try {
    const auth = req.headers.get("authorization") || "";
    const jwt = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!jwt) return jsonResp(req, 401, { error: "Sign in required." });

    const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
    const { data: userData, error: authErr } = await sb.auth.getUser(jwt);
    if (authErr || !userData?.user) {
      return jsonResp(req, 401, { error: "Session expired — please sign in again." });
    }
    const user = userData.user;

    const body = await req.json().catch(() => ({}));
    const slug = String(body.slug || "").trim().toLowerCase();
    const deviceId = String(body.device_id || "").trim().slice(0, 64);
    const deviceLabel = String(body.device_label || "Cable Device").trim().slice(0, 60);
    if (!slug || !deviceId) {
      return jsonResp(req, 400, { error: "Missing event slug or device_id." });
    }

    // 1. Fetch event + private stream record
    const { data: ev } = await sb
      .from("ppv_events")
      .select("id, slug, title, status, max_devices, starts_at, replay_until")
      .eq("slug", slug)
      .single();

    if (!ev) return jsonResp(req, 404, { error: "Event not found." });

    // 2. Verify active paid entitlement (NOT refunded/disputed/expired)
    const { data: ent } = await sb
      .from("ppv_entitlements")
      .select("id, status, expires_at")
      .eq("user_id", user.id)
      .eq("event_id", ev.id)
      .eq("status", "paid")
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();

    if (!ent) {
      return jsonResp(req, 403, { error: "No active PPV pass found for this account.", owned: false });
    }

    // 3. Concurrent stream limit enforcement (active within last 90 seconds)
    const cutoff = new Date(Date.now() - 90_000).toISOString();
    const { data: active } = await sb
      .from("ppv_sessions")
      .select("device_id, device_label")
      .eq("user_id", user.id)
      .eq("event_id", ev.id)
      .gt("last_seen", cutoff);

    const others = (active || []).filter((s) => s.device_id !== deviceId);
    if (others.length >= (ev.max_devices || 2)) {
      return jsonResp(req, 409, {
        error: `This PPV pass is already streaming on ${ev.max_devices || 2} other devices. Stop playback on another device and retry.`,
        code: "MAX_DEVICES",
      });
    }

    await sb.from("ppv_sessions").upsert(
      {
        user_id: user.id,
        event_id: ev.id,
        device_id: deviceId,
        device_label: deviceLabel,
        last_seen: new Date().toISOString(),
      },
      { onConflict: "user_id,event_id,device_id" }
    );

    // 4. Read strictly private stream config & mint short-lived signed playback URL (2 hours)
    const { data: stream } = await sb
      .from("ppv_streams")
      .select("provider, stream_uid, customer_subdomain")
      .eq("event_id", ev.id)
      .single();

    if (!stream?.stream_uid) {
      return jsonResp(req, 503, { error: "Broadcast feed is standing by — stream starts shortly before showtime." });
    }

    const ttl = 7200; // 2 hours
    let hlsUrl = "";
    if (stream.provider === "cloudflare_stream") {
      const token = await mintCloudflareSignedToken(stream.stream_uid, ttl);
      const host = stream.customer_subdomain
        ? `${stream.customer_subdomain}.cloudflarestream.com`
        : "videodelivery.net";
      hlsUrl = `https://${host}/${token}/manifest/video.m3u8`;
    } else if (stream.provider === "direct_hls") {
      hlsUrl = stream.stream_uid;
    } else {
      return jsonResp(req, 501, { error: `Unsupported stream provider: ${stream.provider}` });
    }

    // Subtle forensic watermark tag (short hash of user_id)
    const wmBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wm:${user.id}:${ev.id}`));
    const wmCode = Array.from(new Uint8Array(wmBuf))
      .slice(0, 4)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();

    return jsonResp(req, 200, {
      hls_url: hlsUrl,
      expires_in: ttl,
      watermark: `CBL-${wmCode}`,
      title: ev.title,
      heartbeat_sec: 45,
    });
  } catch (err) {
    console.error("ppv-stream fatal:", err);
    return jsonResp(req, 500, { error: "Could not authorize playback right now." });
  }
});
