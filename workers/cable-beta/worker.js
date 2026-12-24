// Cloudflare Worker "cable-beta" (account 6b4b77a1384887b1f8d9639169296604, https://cable-beta.cable-tv.workers.dev/).
// Cable Roku Beta sign-ups (2026-12-24, Chase): first come, first served, 20 spots (cap is changeable by the owner).
// The public page is https://watch.cable-tv.workers.dev/roku-beta/ (repo roku-beta/index.html); the owner's list is
// /roku-beta/list/ (repo roku-beta/list/index.html).
//
// One SQLite-backed Durable Object (class Beta, one instance "main") holds every sign-up, so spots are handed out
// atomically: a Durable Object runs one request at a time, so two people can never get the same spot or go past the cap.
//
// Public:
//   GET  /status                -> {taken, cap, open, left}
//   POST /signup  JSON body     -> 200 {ok, spot, cap, email} | 409 {error:"duplicate"|"full"} | 400 {error, msg} | 429
//        {name, roku_email, device, device_other?, freq, cable_email?, notes?, agree:true, website:""}  (website = honeypot)
// Owner only (a Cable session of an OWNERS account, checked by cable-accounts /owner/me through the ACCOUNTS service
// binding, sent as "Authorization: Bearer cas_..."; or the admin key as "X-Admin-Key: <key>" or ?k=<key>):
//   GET  /list                  -> {taken, cap, open, entries:[...]}      ?format=csv -> CSV download
//   POST /owner/remove {email}  -> removes one sign-up by its Roku email (frees that spot)
//   POST /owner/cap    {cap}    -> sets the number of spots (1-1000)
//   POST /owner/reset  {confirm:"RESET"} -> removes every sign-up
//   POST /owner/clear-limits    -> clears the per-IP sign-up rate limit (6 tries per IP per 10 min)
// The admin key is the Worker secret ADMIN_KEY (never committed): `wrangler secret put ADMIN_KEY`.
// CORS: only https://watch.cable-tv.workers.dev.

const ORIGINS = new Set(["https://watch.cable-tv.workers.dev"]);
const DEFAULT_CAP = 20;
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/;
const DEVICES = ["Roku Express", "Roku Express 4K+", "Roku Streaming Stick", "Roku Streaming Stick 4K", "Roku Ultra", "Roku TV (built-in)", "Other"];
const FREQS = ["Every day", "A few times a week", "About once a week", "Now and then", "I'm new to Cable"];
const LIMITS = { signupIp: [6, 10 * 60000], ownerIp: [120, 10 * 60000] }; // [max, window ms]

function cors(origin) {
  const h = { "Vary": "Origin" };
  if (origin && ORIGINS.has(origin)) Object.assign(h, { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Admin-Key", "Access-Control-Max-Age": "86400" });
  return h;
}
const J = (o, st, origin) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(origin) } });
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const cleanML = (v, n) => String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, n);
const normEmail = (v) => String(v == null ? "" : v).trim().toLowerCase();
function eqConst(a, b) { a = String(a || ""); b = String(b || ""); if (!a || !b || a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }

const OWN = new Map(); // token hash -> {ok, exp}: owner checks cached briefly per isolate
async function sha(s) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
async function isOwner(req, env, u) {
  const key = req.headers.get("X-Admin-Key") || u.searchParams.get("k") || "";
  if (key && env.ADMIN_KEY && eqConst(key, env.ADMIN_KEY)) return 200;
  const auth = req.headers.get("Authorization") || "";
  if (!/^Bearer cas_[A-Za-z0-9_-]{20,}$/.test(auth)) return 401;
  const h = await sha(auth), now = Date.now(), c = OWN.get(h);
  if (c && c.exp > now) return c.st;
  let st = 401;
  try {
    const r = await env.ACCOUNTS.fetch("https://cable-accounts/owner/me", { headers: { Authorization: auth } });
    if (r.ok) { const j = await r.json(); st = j && j.owner === true ? 200 : 403; } else if (r.status >= 500) return 503;
  } catch (e) { return 503; }
  if (OWN.size > 200) OWN.clear(); OWN.set(h, { st, exp: now + (st === 200 ? 300000 : 60000) }); return st;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "", u = new URL(req.url), p = u.pathname.replace(/\/+$/, "") || "/";
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (origin && !ORIGINS.has(origin) && req.method === "POST" && p === "/signup") return J({ error: "forbidden", msg: "Sign up at watch.cable-tv.workers.dev/roku-beta/." }, 403, origin);
    const stub = () => env.BETA.get(env.BETA.idFromName("main"));
    const ip = req.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const fwd = (path, body, extra) => stub().fetch("https://beta" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-IP": ip, "X-Origin": origin, ...(extra || {}) }, body: JSON.stringify(body || {}) });
    try {
      if (p === "/" ) return J({ service: "cable-beta", page: "https://watch.cable-tv.workers.dev/roku-beta/" }, 200, origin);
      if (req.method === "GET" && p === "/status") return await fwd("/status");
      if (req.method === "POST" && p === "/signup") {
        let b; try { b = await req.json(); } catch (e) { return J({ error: "bad_request", msg: "Something went wrong. Try again." }, 400, origin); }
        return await fwd("/signup", b, { "X-UA": clean(req.headers.get("User-Agent"), 200) });
      }
      if (p === "/list" || p.startsWith("/owner/")) {
        const st = await isOwner(req, env, u);
        if (st !== 200) return J({ error: st === 403 ? "private" : st === 503 ? "unavailable" : "unauthorized" }, st, origin);
        if (req.method === "GET" && p === "/list") {
          const r = await fwd("/list"); const j = await r.json();
          if (u.searchParams.get("format") === "csv") {
            const cols = ["spot", "name", "roku_email", "device", "device_other", "freq", "cable_email", "notes", "created_at"];
            const q = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
            const csv = [cols.join(",")].concat(j.entries.map((e) => cols.map((c) => q(e[c])).join(","))).join("\r\n") + "\r\n";
            return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="cable-roku-beta.csv"', "Cache-Control": "no-store", ...cors(origin) } });
          }
          return J(j, 200, origin);
        }
        if (req.method === "POST" && (p === "/owner/remove" || p === "/owner/cap" || p === "/owner/reset" || p === "/owner/clear-limits")) {
          let b = {}; try { b = await req.json(); } catch (e) {}
          return await fwd(p, b);
        }
      }
      return J({ error: "not_found" }, 404, origin);
    } catch (e) {
      return J({ error: "server_error", msg: "Something went wrong. Try again." }, 500, origin);
    }
  }
};

export class Beta {
  constructor(state, env) {
    this.state = state; this.sql = state.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS entries (spot INTEGER NOT NULL, roku_email TEXT PRIMARY KEY, name TEXT, device TEXT, device_other TEXT,
      freq TEXT, cable_email TEXT, notes TEXT, ip TEXT, ua TEXT, created_at TEXT)`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS hits (k TEXT, t INTEGER)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS hits_k ON hits (k, t)");
  }
  cap() { const r = this.sql.exec("SELECT v FROM kv WHERE k='cap'").toArray()[0]; const n = r ? parseInt(r.v, 10) : DEFAULT_CAP; return n > 0 ? n : DEFAULT_CAP; }
  taken() { return this.sql.exec("SELECT COUNT(*) AS n FROM entries").one().n; }
  status() { const cap = this.cap(), taken = this.taken(); return { taken, cap, open: taken < cap, left: Math.max(0, cap - taken) }; }
  hit(kind, key) { // true when over the limit; records the attempt
    const [max, win] = LIMITS[kind], now = Date.now(), k = kind + ":" + key;
    this.sql.exec("DELETE FROM hits WHERE t < ?", now - 3600000);
    const n = this.sql.exec("SELECT COUNT(*) AS n FROM hits WHERE k=? AND t>?", k, now - win).one().n;
    if (n >= max) return true;
    this.sql.exec("INSERT INTO hits (k,t) VALUES (?,?)", k, now); return false;
  }
  async fetch(req) { try { return await this.fetch2(req); } catch (e) { console.error("beta", e && e.stack || e); return J({ error: "server_error", msg: "Something went wrong. Try again." }, 500, req.headers.get("X-Origin") || ""); } }
  async fetch2(req) {
    const u = new URL(req.url), p = u.pathname, origin = req.headers.get("X-Origin") || "", ip = req.headers.get("X-IP") || "";
    const b = await req.json().catch(() => ({}));
    if (p === "/status") return J(this.status(), 200, origin);
    if (p === "/signup") return this.signup(b, ip, clean(req.headers.get("X-UA"), 200), origin);
    if (p === "/list") {
      const entries = this.sql.exec("SELECT spot, name, roku_email, device, device_other, freq, cable_email, notes, created_at FROM entries ORDER BY spot").toArray();
      return J({ ...this.status(), entries }, 200, origin);
    }
    if (p === "/owner/remove") {
      const email = normEmail(b.email);
      const had = this.sql.exec("SELECT spot FROM entries WHERE roku_email=?", email).toArray()[0];
      if (!had) return J({ error: "not_found", msg: "No sign-up with that Roku email." }, 404, origin);
      this.sql.exec("DELETE FROM entries WHERE roku_email=?", email);
      return J({ ok: true, removed: email, spot: had.spot, ...this.status() }, 200, origin);
    }
    if (p === "/owner/cap") {
      const n = parseInt(b.cap, 10);
      if (!(n >= 1 && n <= 1000)) return J({ error: "bad_cap", msg: "Cap must be 1-1000." }, 400, origin);
      this.sql.exec("INSERT INTO kv (k,v) VALUES ('cap',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", String(n));
      return J({ ok: true, ...this.status() }, 200, origin);
    }
    if (p === "/owner/clear-limits") { this.sql.exec("DELETE FROM hits"); return J({ ok: true }, 200, origin); }
    if (p === "/owner/reset") {
      if (b.confirm !== "RESET") return J({ error: "confirm", msg: 'Send {"confirm":"RESET"}.' }, 400, origin);
      this.sql.exec("DELETE FROM entries"); this.sql.exec("DELETE FROM hits");
      return J({ ok: true, ...this.status() }, 200, origin);
    }
    return J({ error: "not_found" }, 404, origin);
  }
  signup(b, ip, ua, origin) {
    const bad = (msg, field) => J({ error: "invalid", msg, field }, 400, origin);
    if (!b || typeof b !== "object") return bad("Something went wrong. Try again.");
    if (clean(b.website, 200)) return J({ error: "rejected", msg: "We couldn't take that sign-up." }, 400, origin); // honeypot filled = bot
    if (this.hit("signupIp", ip)) return J({ error: "rate_limited", msg: "Too many tries from here. Wait a few minutes and try again." }, 429, origin);
    const st = this.status();
    if (!st.open) return J({ error: "full", msg: `All ${st.cap} Roku Beta spots are taken.`, ...st }, 409, origin);
    const name = clean(b.name, 80), email = normEmail(b.roku_email), device = clean(b.device, 40), other = clean(b.device_other, 60);
    const freq = clean(b.freq, 40), cable = normEmail(b.cable_email), notes = cleanML(b.notes, 500);
    if (name.length < 2) return bad("Enter your full name.", "name");
    if (!EMAIL_RE.test(email) || email.length > 254) return bad("Enter the email of your Roku account.", "roku_email");
    if (!DEVICES.includes(device)) return bad("Pick your Roku device.", "device");
    if (!FREQS.includes(freq)) return bad("Pick how often you watch Cable.", "freq");
    if (cable && (!EMAIL_RE.test(cable) || cable.length > 254)) return bad("That Cable account email doesn't look right (or leave it blank).", "cable_email");
    if (String(b.notes || "").length > 600) return bad("Keep the note to 500 characters.", "notes");
    if (b.agree !== true) return bad("Please agree to report bugs and keep beta builds private.", "agree");
    if (this.sql.exec("SELECT 1 FROM entries WHERE roku_email=?", email).toArray().length)
      return J({ error: "duplicate", msg: "That Roku email is already signed up. You're on the list — no need to sign up again." }, 409, origin);
    const used = new Set(this.sql.exec("SELECT spot FROM entries").toArray().map((r) => r.spot));
    let spot = 1; while (used.has(spot)) spot++; // lowest free spot number (a removed sign-up frees its number)
    this.sql.exec("INSERT INTO entries (spot, roku_email, name, device, device_other, freq, cable_email, notes, ip, ua, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      spot, email, name, device, other, freq, cable, notes, ip, ua, new Date().toISOString());
    return J({ ok: true, spot, email, ...this.status() }, 200, origin);
  }
}
