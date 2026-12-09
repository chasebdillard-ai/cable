// Supabase Edge Function: ppv-status
// Returns the signed-in member's active paid PPV event slugs (used by TV QR polling & My Passes).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResp } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const auth = req.headers.get("authorization") || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!jwt) return jsonResp(req, 401, { error: "Unauthorized" });

  const sb = createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
  const { data: userData, error: authErr } = await sb.auth.getUser(jwt);
  if (authErr || !userData?.user) return jsonResp(req, 401, { error: "Session expired" });

  const { data: rows } = await sb
    .from("ppv_entitlements")
    .select("event_id, status, purchased_at, expires_at, ppv_events(slug, channel_num, title, status)")
    .eq("user_id", userData.user.id)
    .eq("status", "paid")
    .gt("expires_at", new Date().toISOString());

  return jsonResp(req, 200, {
    user_id: userData.user.id,
    passes: rows || [],
  });
});
