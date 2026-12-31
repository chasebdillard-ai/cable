// Cloudflare Worker "cable-accounts" (account 6b4b77a1384887b1f8d9639169296604, https://cable-accounts.cable-tv.workers.dev/).
// Cable viewer accounts (sign-in), moved off Supabase Auth on 2026-12-23. One SQLite-backed Durable Object (class Accounts,
// name "all") holds users, sessions and rate-limit counters. Source of truth: workers/cable-accounts/ in the Cable repo.
//
// Viewer endpoints (JSON; CORS limited to Cable's origins; replies mimic Supabase Auth so the client changes stay small):
//   POST /signup   {email, password, data:{display_name, phone, signup_site}}  -> session
//   POST /login    {email, password}                                         -> session   (rate limited)
//   POST /logout   Authorization: Bearer <access_token>                      -> {ok}
//   GET  /session  Authorization: Bearer <access_token>                      -> {user}  | 401
//        A pre-move Supabase JWT gets 401 {error_code:"legacy_session", migrated:true|false} so the app can ask the viewer
//        to sign in again (migrated = that account was imported, so the old password works here).
//   POST /password Authorization: Bearer  {password, current_password}       -> {ok}  (other sessions are signed out)
//                  or {password, reset_token} once password-reset email exists (see sendResetEmail)
//   POST /recover  {email}  -> 501 reset_unavailable until a mail sender is configured (HOOK: sendResetEmail below)
//   session = {access_token, token_type:"bearer", expires_in, expires_at, refresh_token, user:{id, email, user_metadata, created_at}}
//   errors  = {code:<http status>, error_code, msg}
//
// Admin (header X-Admin-Key: <Worker secret ADMIN_KEY>, never committed):
//   POST   /admin/import {users:[auth.users rows], profiles:[public.profiles rows]}  upsert by id, keeps Supabase UUIDs + bcrypt
//   GET    /admin/count                                                           users / sources / sessions
//   DELETE /admin/test                                                            removes accounts whose email starts "test-"
//   POST   /admin/qa-session {email}  a 1-hour session for that account, for end-to-end checks of owner-only tools (2026-12-23);
//                                      sign it out with /logout afterwards
//
// Owner tools (2026-12-23, Chase's private ratings apps at /studio/live/ and /studio/od/): only the accounts in OWNERS.
//   GET  /owner/me      Authorization: Bearer  -> {owner:true|false, email, name}   (cable-counts asks this to guard its ratings)
//   POST /owner/users   Authorization: Bearer (owner) {ids:[account ids]} -> {users:{id:{email, name}}}   401/403 otherwise
//
// Small per-account app data (2026-12-24, Cable's "Watch Later" list, synced between a viewer's devices):
//   GET  /data/<name>  Authorization: Bearer        -> {v: <saved JSON or null>, t: <ms of the last save, 0 if none>}
//   POST /data/<name>  Authorization: Bearer  {v}   -> {ok, t}
//   name = [a-z0-9_-]{1,40} (the web app uses "wl-<profile id>", e.g. "wl-p1"); v = any JSON up to 32 KB; up to 20 names per
//   account; writes rate limited per account. The client merges (newest change per item wins) before it saves.
//
// Roku sign-in with a link code (2026-12-24, Cable for Roku 4.1.0; no passwords typed with the remote):
//   POST /tv/start  {dev}                      -> {code, poll, expires_in:600, interval:5, url, qr_url, qr:{n, rows:["0101..."]}}
//        The Roku shows `code` + `url` + the QR (qr_url = url?c=<code>) and keeps `poll` (secret, only its SHA-256 is stored).
//   POST /tv/poll   {poll}                     -> {status:"pending"} | {status:"ok", access_token, expires_at, user} (once) |
//                                                 410 {status:"expired"}
//   GET  /tv/check?code=XXXXXX                 -> {ok:true, dev} | 404   (the phone/PC page link/ finds the Roku by its code)
//   POST /tv/approve Authorization: Bearer {code} -> {ok, dev, name}  the signed-in viewer (web session) approves the code; a NEW
//        session is minted for the Roku (its own token, so signing out on the Roku never signs the phone out). The Roku's token
//        waits in the row (10 minutes at most) until the Roku polls it, then the row is deleted.
//   GET  /tv/qr?u=join|link                    -> {qr:{n, rows}, url}  QR matrices the Roku draws (Cable+ checkout = /join)
//   Roku keeps the token in its registry, checks it with GET /session, and signs out with POST /logout.
//
// Passwords: imported Supabase users keep their bcrypt hash ($2a$10$...) and sign in with their old password; on the first
// successful sign-in the hash is upgraded to PBKDF2-SHA256 (100k iterations, 16-byte salt, Web Crypto). New users get PBKDF2.
// Session tokens are 32 random bytes ("cas_" + base64url); only their SHA-256 is stored. Sessions last 400 days, sliding.
import bcrypt from "./bcrypt.js";
import qrcode from "./qrcode.js";

const ORIGINS = new Set(["https://watch.cable-tv.workers.dev", "https://chasebdillard-ai.github.io"]);
const SESSION_MS = 400 * 86400000, PBKDF2_ITER = 100000;
const LIMITS = { // [max attempts, window ms]
  loginIp: [60, 10 * 60000], loginEmail: [8, 15 * 60000], signupIp: [20, 60 * 60000], pwUser: [8, 15 * 60000], recoverIp: [5, 60 * 60000], dataUser: [300, 10 * 60000],
  tvStartIp: [40, 10 * 60000], tvPollIp: [900, 10 * 60000], tvCheckIp: [40, 10 * 60000], tvApprove: [20, 10 * 60000] };
const DUMMY_HASH = "$2a$10$XQq0VtQFvQHRnt/g2rPKg.kLg49.lf8M7or6417WZzaAqAZcvumYe"; // bcrypt of a random string: unknown emails cost the same as wrong passwords
const OWNERS = new Set(["chasebdillard@icloud.com", "officialcable@protonmail.com"]);
const SITE = "https://watch.cable-tv.workers.dev", TV_MS = 600000, TV_A = "ACDEFGHJKLMNPQRTUVWXY34679"; // Roku link codes: no 0/O, 1/I, B/8, S/5
const QR_URLS = { join: SITE + "/join", link: SITE + "/link/" };
function qrOf(text) { // module matrix as rows of "0"/"1" (the Roku draws runs of dark modules as rectangles)
  const q = qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(), rows = [];
  for (let r = 0; r < n; r++) { let x = ""; for (let c = 0; c < n; c++) x += q.isDark(r, c) ? "1" : "0"; rows.push(x); }
  return { n, rows };
}
function tvCode() { const b = crypto.getRandomValues(new Uint8Array(6)); let s = ""; for (const x of b) s += TV_A[x % TV_A.length]; return s; }
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/, UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function cors(origin) {
  const h = { "Vary": "Origin" };
  if (origin && ORIGINS.has(origin)) Object.assign(h, { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400" });
  return h;
}
const J = (o, st, origin) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(origin) } });
const E = (st, code, msg, origin, extra) => J({ code: st, error_code: code, msg, ...(extra || {}) }, st, origin);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") return new Response(null, { status: ORIGINS.has(origin) ? 204 : 403, headers: cors(origin) });
    if (origin && !ORIGINS.has(origin)) return E(403, "origin_not_allowed", "Not allowed from this site.", "");
    if (url.pathname === "/" && req.method === "GET") return J({ ok: true, service: "cable-accounts" }, 200, origin);
    const id = env.ACCOUNTS.idFromName("all"), stub = env.ACCOUNTS.get(id);
    const h = new Headers(req.headers); h.set("X-Client-IP", req.headers.get("CF-Connecting-IP") || "0");
    return stub.fetch(new Request(req.url, { method: req.method, headers: h, body: req.method === "GET" || req.method === "HEAD" ? null : req.body }));
  }
};

// ---------- crypto helpers ----------
const enc = new TextEncoder();
function b64u(bytes) { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function ub64u(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const r = atob(s); return Uint8Array.from(r, (c) => c.charCodeAt(0)); }
async function sha256(s) { return b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)))); }
function eq(a, b) { // constant-time string compare
  const x = enc.encode(String(a)), y = enc.encode(String(b)); let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i % (x.length || 1)] || 0) ^ (y[i % (y.length || 1)] || 0);
  return d === 0 && x.length === y.length;
}
async function pbkdf2(pw, salt, iter) {
  const k = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, k, 256));
}
async function hashPw(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)); return `pbkdf2$sha256$${PBKDF2_ITER}$${b64u(salt)}$${b64u(await pbkdf2(pw, salt, PBKDF2_ITER))}`; }
async function checkPw(pw, stored) {
  if (!stored) return false;
  if (/^\$2[abxy]\$\d\d\$/.test(stored)) { try { return await bcrypt.compare(pw, stored); } catch (e) { return false; } }
  const p = stored.split("$"); if (p[0] !== "pbkdf2" || p.length !== 5) return false;
  return eq(b64u(await pbkdf2(pw, ub64u(p[3]), +p[2])), p[4]);
}
function newToken() { return "cas_" + b64u(crypto.getRandomValues(new Uint8Array(32))); }
function jwtSub(t) { try { const p = String(t).split("."); if (p.length !== 3) return ""; const j = JSON.parse(new TextDecoder().decode(ub64u(p[1]))); return String(j.sub || ""); } catch (e) { return ""; } }

// Cable password-reset email sender via Resend (2026-12-24). Needs Worker secrets RESEND_API_KEY and MAIL_FROM;
// until both are set this returns false so /recover keeps returning 501 reset_unavailable.
// 2026-12-31 Prism brand for this email, OFF until launch. Launch: set the Worker variable BRAND_V5 = "1"
// (Cloudflare dashboard > Worker > Settings > Variables, or wrangler.jsonc "vars"). Presentation only: same text, links and
// codes; it recolours the inline styles to the Prism palette and adds the Prism logo (PNG, mail clients drop SVG).
const PRISM_MAP = [
  ["background:#f4f4f1", "background:#0B0912"], ["background:#ffffff;border:1px solid #e3e3df", "background:#17131F;border:1px solid #2C2438"],
  ["background:#fff;border:1px solid #e3e3df", "background:#17131F;border:1px solid #2C2438"], ["color:#1b1d21", "color:#F7F5FA"],
  ["color:#3c3f45", "color:#B4ADC4"], ["color:#334155", "color:#B4ADC4"], ["color:#1e293b", "color:#B4ADC4"], ["color:#64748b", "color:#8C85A0"],
  ["color:#475569", "color:#8C85A0"], ["color:#cbd5e1", "color:#B4ADC4"], ["color:#f8fafc", "color:#F7F5FA"], ["color:#1e3a8a", "color:#F7F5FA"],
  ["background:#2557d6;color:#fff", "background:#FF2E7E;background-image:linear-gradient(110deg,#FF8A3D,#FF2E7E 45%,#7B4DFF);color:#fff"],
  ["background:#1b1d21;color:#fff", "background:#FF2E7E;background-image:linear-gradient(110deg,#FF8A3D,#FF2E7E 45%,#7B4DFF);color:#fff"],
  ["background:#1b1d21", "background:#201A2B"], ["color:#2557d6", "color:#FF6FA3"], ["color:#7dff4a", "color:#FF8A3D"],
  ["border-top:1px solid #ecece8", "border-top:1px solid #2C2438"], ["background:#eef4ff;border:1px solid #bfdbfe", "background:#201A2B;border:1px solid #3A2F52"],
  ["background:#f8fafc;border:1px solid #e2e8f0", "background:#201A2B;border:1px solid #2C2438"]
];
function prismMail(env, html) {
  if (!/^(1|true|on|yes)$/i.test(String((env && env.BRAND_V5) || "").trim()) || !html) return html;
  for (const [a, b] of PRISM_MAP) html = html.split(a).join(b);
  html = html.replace(/(<body[^>]*>\s*<div[^>]*>)/, "$1<img src=\"https://watch.cable-tv.workers.dev/brand/cable-prism-email.png\" width=\"150\" height=\"31\" alt=\"Cable\" style=\"display:block;border:0;margin:0 0 18px;\">");
  html = html.replace(/<\/div>\s*<\/body>/, "<img src=\"https://watch.cable-tv.workers.dev/brand/cable-is-able-email.png\" width=\"200\" alt=\"\" style=\"display:block;border:0;margin:24px auto 0;\"></div></body>");
  return html.replace("<body style=\"", "<body bgcolor=\"#0B0912\" style=\"");
}
async function sendResetEmail(env, email, link) {
  const key = String(env.RESEND_API_KEY || "").trim(), from = String(env.MAIL_FROM || "").trim();
  if (!key || !from) return false;
  if (!email || !link) return true; // non-existent email path: avoid leaking which emails exist
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const replyTo = String(env.MAIL_REPLY_TO || "OfficialCable@protonmail.com").trim();
  const text = "Reset your Cable password\n\nOpen this link within 1 hour to choose a new password:\n" + link + "\n\nIf you didn't ask for this, you can safely ignore this email.\n\nQuestions? " + replyTo;
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f4f1;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1b1d21;">
    <div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e3e3df;border-radius:18px;padding:28px 24px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#2557d6;">Cable Account</div>
      <h1 style="margin:8px 0 10px;font-size:24px;line-height:1.2;">Reset your password</h1>
      <p style="margin:0 0 18px;color:#3c3f45;font-size:15px;line-height:1.45;">Click below within <strong>1 hour</strong> to set a new password for your Cable account.</p>
      <a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#2557d6;color:#fff;text-decoration:none;font-weight:700;font-size:15px;">Reset password</a>
      <p style="margin:18px 0 0;color:#64748b;font-size:12.5px;line-height:1.45;">If you didn’t ask to reset your password, ignore this email — your account is safe.</p>
    </div></body></html>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], reply_to: replyTo, subject: "Reset your Cable password", html: prismMail(env, html), text })
    });
    return r.ok;
  } catch (e) {
    return false;
  }
}

// ---------- Durable Object ----------
export class Accounts {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, meta TEXT NOT NULL DEFAULT '{}',
      profile TEXT, phone TEXT, src TEXT NOT NULL DEFAULT 'cf', test INTEGER NOT NULL DEFAULT 0, created_at TEXT, last_sign_in_at TEXT, email_confirmed_at TEXT, updated_at INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, uid TEXT NOT NULL, created INTEGER, expires INTEGER, seen INTEGER)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS sessions_uid ON sessions(uid)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER, reset INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS resets (h TEXT PRIMARY KEY, uid TEXT NOT NULL, expires INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tvlinks (code TEXT PRIMARY KEY, ph TEXT NOT NULL UNIQUE, dev TEXT, created INTEGER, expires INTEGER, uid TEXT, tok TEXT, approved INTEGER)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS udata (uid TEXT NOT NULL, k TEXT NOT NULL, v TEXT NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (uid, k))`);
  }
  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r[0] || null; }

  // rate limit: returns true when over the limit (counts this attempt)
  hit(kind, key, count = true) {
    const [max, win] = LIMITS[kind], k = kind + ":" + key, now = Date.now(); let r = this.one("SELECT n, reset FROM rl WHERE k=?", k);
    if (!r || r.reset <= now) { r = { n: 0, reset: now + win }; }
    if (r.n >= max) return true;
    if (count) this.sql.exec("INSERT INTO rl (k,n,reset) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n, reset=excluded.reset", k, r.n + 1, r.reset);
    return false;
  }
  clear(kind, key) { this.sql.exec("DELETE FROM rl WHERE k=?", kind + ":" + key); }
  async alarm() { const now = Date.now(); this.sql.exec("DELETE FROM rl WHERE reset<=?", now); this.sql.exec("DELETE FROM sessions WHERE expires<=?", now); this.sql.exec("DELETE FROM resets WHERE expires<=?", now); this.sql.exec("DELETE FROM tvlinks WHERE expires<=?", now); }

  userOut(u) {
    let md = {}; try { md = JSON.parse(u.meta || "{}"); } catch (e) {}
    return { id: u.id, email: u.email, user_metadata: { display_name: md.display_name || "", phone: md.phone || u.phone || "", signup_site: md.signup_site || "" }, created_at: u.created_at };
  }
  async startSession(u, origin) {
    const t = newToken(), now = Date.now();
    this.sql.exec("INSERT INTO sessions (h,uid,created,expires,seen) VALUES (?,?,?,?,?)", await sha256(t), u.id, now, now + SESSION_MS, now);
    const cur = await this.ctx.storage.getAlarm(); if (!cur) await this.ctx.storage.setAlarm(now + 86400000);
    return J({ access_token: t, token_type: "bearer", expires_in: SESSION_MS / 1000, expires_at: Math.floor((now + SESSION_MS) / 1000), refresh_token: t, user: this.userOut(u) }, 200, origin);
  }
  async sessionOf(req) {
    const a = req.headers.get("Authorization") || "", t = a.replace(/^Bearer\s+/i, "").trim();
    if (!t.startsWith("cas_")) return { t, s: null };
    const h = await sha256(t), s = this.one("SELECT h, uid, expires FROM sessions WHERE h=?", h);
    if (!s || s.expires <= Date.now()) return { t, s: null };
    return { t, s };
  }

  async fetch(req) {
    const url = new URL(req.url), p = url.pathname.replace(/\/+$/, "") || "/", origin = req.headers.get("Origin") || "", ip = req.headers.get("X-Client-IP") || "0";
    let body = {};
    if (req.method === "POST") { try { const tx = await req.text(); body = tx ? JSON.parse(tx) : {}; } catch (e) { return E(400, "bad_json", "Bad request.", origin); } }
    try {
      if (p.startsWith("/admin/")) return await this.admin(req, p, body);
      if (req.method === "POST" && (p === "/signup")) return await this.signup(body, ip, origin);
      if (req.method === "POST" && (p === "/login" || p === "/token")) return await this.login(body, ip, origin);
      if (req.method === "POST" && p === "/logout") { const { s } = await this.sessionOf(req); if (s) this.sql.exec("DELETE FROM sessions WHERE h=?", s.h); return J({ ok: true }, 200, origin); }
      if ((req.method === "GET" || req.method === "POST") && (p === "/session" || p === "/user")) return await this.session(req, origin);
      if (req.method === "POST" && p === "/password") return await this.password(req, body, ip, origin);
      if (req.method === "POST" && p === "/recover") return await this.recover(body, ip, origin);
      if (p === "/owner/me" || p === "/owner/users") return await this.owner(req, p, body, origin);
      if (p.startsWith("/data/")) return await this.data(req, p, body, origin);
      if (p.startsWith("/tv/")) return await this.tv(req, url, p, body, ip, origin);
      return E(404, "not_found", "Not found.", origin);
    } catch (e) {
      return E(500, "server_error", "Something went wrong. Try again.", origin);
    }
  }

  async signup(b, ip, origin) {
    const email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || ""), d = b.data && typeof b.data === "object" ? b.data : {};
    if (!EMAIL_RE.test(email) || email.length > 254) return E(400, "validation_failed", "Enter a valid email address.", origin);
    if (pw.length < 6 || pw.length > 128) return E(422, "weak_password", "Password should be at least 6 characters.", origin);
    if (this.hit("signupIp", ip)) return E(429, "over_request_rate_limit", "Too many new accounts from here. Try again later.", origin);
    if (this.one("SELECT id FROM users WHERE email=?", email)) return E(422, "user_already_exists", "User already registered", origin);
    const s = (v, n) => String(v || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
    const meta = { display_name: s(d.display_name, 60) || email.split("@")[0], signup_site: s(d.signup_site, 24) || "cable" };
    if (d.phone) meta.phone = s(d.phone, 20);
    const now = new Date().toISOString(), u = { id: crypto.randomUUID(), email, created_at: now, meta: JSON.stringify(meta), phone: meta.phone || null };
    this.sql.exec("INSERT INTO users (id,email,pw,meta,phone,src,test,created_at,last_sign_in_at,email_confirmed_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      u.id, email, await hashPw(pw), u.meta, u.phone, "cf", email.startsWith("test-") ? 1 : 0, now, now, null, Date.now());
    return this.startSession(u, origin);
  }

  async login(b, ip, origin) {
    const email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
    if (!email || !pw) return E(400, "validation_failed", "Enter your email/phone and password.", origin);
    if (this.hit("loginIp", ip) || this.hit("loginEmail", email, false))
      return E(429, "over_request_rate_limit", "Too many sign-in attempts. Wait a few minutes and try again.", origin);
    const u = this.one("SELECT * FROM users WHERE email=?", email);
    const ok = u ? await checkPw(pw, u.pw) : (await checkPw(pw, DUMMY_HASH), false); // same work either way
    if (!ok) { this.hit("loginEmail", email); return E(400, "invalid_credentials", "Invalid login credentials", origin); }
    this.clear("loginEmail", email);
    const now = new Date().toISOString(), up = u.pw.startsWith("$2") ? await hashPw(pw) : u.pw; // upgrade imported bcrypt to PBKDF2
    this.sql.exec("UPDATE users SET pw=?, last_sign_in_at=?, updated_at=? WHERE id=?", up, now, Date.now(), u.id);
    return this.startSession(u, origin);
  }

  async session(req, origin) {
    const { t, s } = await this.sessionOf(req);
    if (s) {
      const u = this.one("SELECT * FROM users WHERE id=?", s.uid); if (!u) return E(401, "session_not_found", "Please sign in again.", origin);
      const now = Date.now(); if (now - (s.seen || 0) > 86400000) this.sql.exec("UPDATE sessions SET seen=?, expires=? WHERE h=?", now, now + SESSION_MS, s.h);
      return J({ user: this.userOut(u) }, 200, origin);
    }
    const sub = jwtSub(t);
    if (sub) return E(401, "legacy_session", "Cable accounts moved. Please sign in again.", origin, { migrated: UUID_RE.test(sub) && !!this.one("SELECT id FROM users WHERE id=?", sub) });
    return E(401, "session_not_found", "Please sign in again.", origin);
  }

  // per-account app data (see the header): one JSON value per name
  async data(req, p, b, origin) {
    const name = p.slice(6);
    if (!/^[a-z0-9_-]{1,40}$/.test(name)) return E(404, "not_found", "Not found.", origin);
    const { s } = await this.sessionOf(req); if (!s) return E(401, "session_not_found", "Please sign in again.", origin);
    if (req.method === "GET") {
      const r = this.one("SELECT v, t FROM udata WHERE uid=? AND k=?", s.uid, name); let v = null;
      if (r) { try { v = JSON.parse(r.v); } catch (e) { v = null; } }
      return J({ v, t: r ? r.t : 0 }, 200, origin);
    }
    if (req.method !== "POST") return E(405, "method_not_allowed", "Not allowed.", origin);
    if (!b || typeof b !== "object" || !("v" in b)) return E(400, "validation_failed", "Nothing to save.", origin);
    const tx = JSON.stringify(b.v === undefined ? null : b.v);
    if (tx.length > 32768) return E(413, "too_large", "That's too much to save.", origin);
    if (this.hit("dataUser", s.uid)) return E(429, "over_request_rate_limit", "Too many saves. Try again in a few minutes.", origin);
    if (!this.one("SELECT k FROM udata WHERE uid=? AND k=?", s.uid, name) && this.one("SELECT COUNT(*) n FROM udata WHERE uid=?", s.uid).n >= 20)
      return E(400, "too_many", "Too many saved lists on this account.", origin);
    const t = Date.now();
    this.sql.exec("INSERT INTO udata (uid,k,v,t) VALUES (?,?,?,?) ON CONFLICT(uid,k) DO UPDATE SET v=excluded.v, t=excluded.t", s.uid, name, tx, t);
    return J({ ok: true, t }, 200, origin);
  }

  async password(req, b, ip, origin) {
    const pw = String(b.password || "");
    if (pw.length < 6 || pw.length > 128) return E(422, "weak_password", "Password should be at least 6 characters.", origin);
    let uid = "", keep = "";
    if (b.reset_token) {
      const h = await sha256(String(b.reset_token)), r = this.one("SELECT uid, expires FROM resets WHERE h=?", h);
      if (!r || r.expires <= Date.now()) return E(400, "otp_expired", "That reset link has expired. Ask for a new one.", origin);
      this.sql.exec("DELETE FROM resets WHERE h=?", h); uid = r.uid;
    } else {
      const { s } = await this.sessionOf(req); if (!s) return E(401, "session_not_found", "Please sign in again.", origin);
      if (this.hit("pwUser", s.uid)) return E(429, "over_request_rate_limit", "Too many tries. Wait a few minutes and try again.", origin);
      const u = this.one("SELECT pw FROM users WHERE id=?", s.uid);
      if (!u || !(await checkPw(String(b.current_password || ""), u.pw))) return E(400, "invalid_credentials", "Your current password isn't right.", origin);
      this.clear("pwUser", s.uid); uid = s.uid; keep = s.h;
    }
    this.sql.exec("UPDATE users SET pw=?, updated_at=? WHERE id=?", await hashPw(pw), Date.now(), uid);
    this.sql.exec("DELETE FROM sessions WHERE uid=? AND h<>?", uid, keep); // sign out other devices
    return J({ ok: true }, 200, origin);
  }

  async owner(req, p, b, origin) {
    const { s } = await this.sessionOf(req); if (!s) return E(401, "session_not_found", "Please sign in again.", origin);
    const u = this.one("SELECT id, email, meta FROM users WHERE id=?", s.uid); if (!u) return E(401, "session_not_found", "Please sign in again.", origin);
    const isOwner = OWNERS.has(String(u.email).toLowerCase());
    if (p === "/owner/me") return J({ owner: isOwner, email: u.email, name: this.userOut(u).user_metadata.display_name }, 200, origin);
    if (!isOwner) return E(403, "private", "Private.", origin);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map((x) => String(x).toLowerCase()).filter((x) => UUID_RE.test(x)).slice(0, 2000), users = {};
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90);
      for (const r of this.sql.exec(`SELECT id, email, meta FROM users WHERE id IN (${part.map(() => "?").join(",")})`, ...part).toArray())
        users[r.id] = { email: r.email, name: this.userOut(r).user_metadata.display_name };
    }
    return J({ users }, 200, origin);
  }

  async recover(b, ip, origin) {
    const email = String(b.email || "").trim().toLowerCase();
    if (this.hit("recoverIp", ip)) return E(429, "over_request_rate_limit", "Too many requests. Try again later.", origin);
    const u = EMAIL_RE.test(email) ? this.one("SELECT id FROM users WHERE email=?", email) : null;
    const t = "car_" + b64u(crypto.getRandomValues(new Uint8Array(32)));
    const link = "https://watch.cable-tv.workers.dev/reset.html#reset_token=" + t;
    if (u) {
      this.sql.exec("INSERT INTO resets (h,uid,expires) VALUES (?,?,?)", await sha256(t), u.id, Date.now() + 3600000);
      if (await sendResetEmail(this.env, email, link)) return J({ ok: true }, 200, origin);
      this.sql.exec("DELETE FROM resets WHERE h=?", await sha256(t));
    } else if (await sendResetEmail(this.env, "", "")) return J({ ok: true }, 200, origin); // don't reveal which emails exist
    return E(501, "reset_unavailable", "Password reset by email isn\u2019t available right now. Email OfficialCable@protonmail.com from your account email and we\u2019ll reset it.", origin);
  }

  // Roku link-code sign-in (see the header)
  async tv(req, url, p, b, ip, origin) {
    const now = Date.now();
    if (p === "/tv/qr" && req.method === "GET") {
      const u = QR_URLS[url.searchParams.get("u") || ""]; if (!u) return E(404, "not_found", "Not found.", origin);
      return new Response(JSON.stringify({ url: u, qr: qrOf(u) }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400", ...cors(origin) } });
    }
    if (p === "/tv/start" && req.method === "POST") {
      if (this.hit("tvStartIp", ip)) return E(429, "over_request_rate_limit", "Too many codes from here. Try again in a few minutes.", origin);
      this.sql.exec("DELETE FROM tvlinks WHERE expires<=?", now);
      let code = ""; for (let i = 0; i < 8 && !code; i++) { const c = tvCode(); if (!this.one("SELECT code FROM tvlinks WHERE code=?", c)) code = c; }
      if (!code) return E(503, "busy", "Try again.", origin);
      const poll = "tvp_" + b64u(crypto.getRandomValues(new Uint8Array(24))), dev = String(b.dev || "Roku").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || "Roku";
      this.sql.exec("INSERT INTO tvlinks (code,ph,dev,created,expires) VALUES (?,?,?,?,?)", code, await sha256(poll), dev, now, now + TV_MS);
      const cur = await this.ctx.storage.getAlarm(); if (!cur) await this.ctx.storage.setAlarm(now + 86400000);
      const qu = QR_URLS.link + "?c=" + code;
      return J({ code, poll, expires_in: TV_MS / 1000, interval: 5, url: QR_URLS.link.replace(/^https:\/\//, "").replace(/\/$/, ""), qr_url: qu, qr: qrOf(qu) }, 200, origin);
    }
    if (p === "/tv/poll" && req.method === "POST") {
      if (this.hit("tvPollIp", ip)) return E(429, "over_request_rate_limit", "Slow down.", origin);
      const r = this.one("SELECT * FROM tvlinks WHERE ph=?", await sha256(String(b.poll || "")));
      if (!r || r.expires <= now) { if (r) this.sql.exec("DELETE FROM tvlinks WHERE code=?", r.code); return J({ status: "expired" }, 410, origin); }
      if (!r.tok) return J({ status: "pending" }, 200, origin);
      const u = this.one("SELECT * FROM users WHERE id=?", r.uid);
      this.sql.exec("DELETE FROM tvlinks WHERE code=?", r.code);
      if (!u) return J({ status: "expired" }, 410, origin);
      return J({ status: "ok", access_token: r.tok, token_type: "bearer", expires_at: Math.floor((now + SESSION_MS) / 1000), user: this.userOut(u) }, 200, origin);
    }
    if (p === "/tv/check" && req.method === "GET") {
      if (this.hit("tvCheckIp", ip)) return E(429, "over_request_rate_limit", "Too many tries. Wait a few minutes and try again.", origin);
      const code = String(url.searchParams.get("code") || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const r = code.length === 6 ? this.one("SELECT dev, expires, tok FROM tvlinks WHERE code=?", code) : null;
      if (!r || r.expires <= now || r.tok) return E(404, "not_found", "No TV with that code.", origin);
      this.clear("tvCheckIp", ip);
      return J({ ok: true, dev: r.dev }, 200, origin);
    }
    if (p === "/tv/approve" && req.method === "POST") {
      const { s } = await this.sessionOf(req); if (!s) return E(401, "session_not_found", "Please sign in again.", origin);
      if (this.hit("tvApprove", s.uid)) return E(429, "over_request_rate_limit", "Too many tries. Wait a few minutes and try again.", origin);
      const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), r = code.length === 6 ? this.one("SELECT * FROM tvlinks WHERE code=?", code) : null;
      if (!r || r.expires <= now || r.tok) return E(404, "not_found", "That code has expired. Check the code on your TV.", origin);
      const u = this.one("SELECT * FROM users WHERE id=?", s.uid); if (!u) return E(401, "session_not_found", "Please sign in again.", origin);
      const t = newToken();
      this.sql.exec("INSERT INTO sessions (h,uid,created,expires,seen) VALUES (?,?,?,?,?)", await sha256(t), u.id, now, now + SESSION_MS, now);
      this.sql.exec("UPDATE tvlinks SET uid=?, tok=?, approved=? WHERE code=?", u.id, t, now, code);
      return J({ ok: true, dev: r.dev, name: this.userOut(u).user_metadata.display_name, email: u.email }, 200, origin);
    }
    return E(404, "not_found", "Not found.", origin);
  }

  async admin(req, p, b) {
    const key = req.headers.get("X-Admin-Key") || "";
    if (!this.env.ADMIN_KEY || !eq(key, this.env.ADMIN_KEY)) return E(401, "unauthorized", "Unauthorized.", "");
    if (p === "/admin/count" && req.method === "GET") {
      const c = (q) => this.one(q).n;
      return J({ users: c("SELECT COUNT(*) n FROM users"), supabase: c("SELECT COUNT(*) n FROM users WHERE src='supabase'"), cf: c("SELECT COUNT(*) n FROM users WHERE src='cf'"),
        test: c("SELECT COUNT(*) n FROM users WHERE test=1"), bcrypt_left: c("SELECT COUNT(*) n FROM users WHERE pw LIKE '$2%'"), sessions: c("SELECT COUNT(*) n FROM sessions") });
    }
    if (p === "/admin/test" && req.method === "DELETE") {
      const ids = this.sql.exec("SELECT id FROM users WHERE test=1 OR email LIKE 'test-%'").toArray().map((r) => r.id);
      for (const id of ids) { this.sql.exec("DELETE FROM sessions WHERE uid=?", id); this.sql.exec("DELETE FROM udata WHERE uid=?", id); this.sql.exec("DELETE FROM tvlinks WHERE uid=?", id); this.sql.exec("DELETE FROM users WHERE id=?", id); }
      return J({ removed: ids.length });
    }
    if (p === "/admin/qa-session" && req.method === "POST") {
      const u = this.one("SELECT * FROM users WHERE email=?", String(b.email || "").trim().toLowerCase()); if (!u) return E(404, "not_found", "No such account.", "");
      const t = newToken(), now = Date.now();
      this.sql.exec("INSERT INTO sessions (h,uid,created,expires,seen) VALUES (?,?,?,?,?)", await sha256(t), u.id, now, now + 3600000, now);
      return J({ access_token: t, expires_in: 3600, user: this.userOut(u) });
    }
    if (p === "/admin/import" && req.method === "POST") {
      const users = Array.isArray(b.users) ? b.users : [], prof = {}; for (const r of (Array.isArray(b.profiles) ? b.profiles : [])) if (r && r.id) prof[String(r.id).toLowerCase()] = r;
      const out = { received: users.length, inserted: 0, updated: 0, skipped: [] };
      for (const r of users) {
        const id = String(r.id || "").toLowerCase(), email = String(r.email || "").trim().toLowerCase(), pw = String(r.encrypted_password || "");
        if (!UUID_RE.test(id) || !/^[^@\s]+@[^@\s]+$/.test(email) || email.length > 254 || !/^\$2[abxy]\$\d\d\$.{53}$/.test(pw)) { out.skipped.push({ id, why: "invalid id/email/hash" }); continue; }
        const other = this.one("SELECT id FROM users WHERE email=? AND id<>?", email, id); if (other) { out.skipped.push({ id, why: "email already used by another account" }); continue; }
        let md = r.raw_user_meta_data; if (typeof md === "string") { try { md = JSON.parse(md); } catch (e) { md = {}; } } md = md && typeof md === "object" ? md : {};
        const pr = prof[id] || null, meta = { display_name: String((pr && pr.display_name) || md.display_name || "").slice(0, 60) || email.split("@")[0], signup_site: String(md.signup_site || "").slice(0, 24) };
        const ph = String(md.phone || (pr && pr.phone) || r.phone || "").slice(0, 20); if (ph) meta.phone = ph;
        const profile = pr ? JSON.stringify({ display_name: pr.display_name ?? null, phone: pr.phone ?? null, card_number: pr.card_number ?? null, stars: pr.stars ?? null, created_at: pr.created_at ?? null }) : null;
        const ex = this.one("SELECT pw FROM users WHERE id=?", id);
        if (ex) {
          // keep a password that was already changed/upgraded here; refresh everything else
          this.sql.exec("UPDATE users SET email=?, meta=?, profile=?, phone=?, created_at=?, email_confirmed_at=?, pw=CASE WHEN pw LIKE '$2%' THEN ? ELSE pw END, updated_at=? WHERE id=?",
            email, JSON.stringify(meta), profile, ph || null, r.created_at || null, r.email_confirmed_at || null, pw, Date.now(), id);
          out.updated++;
        } else {
          this.sql.exec("INSERT INTO users (id,email,pw,meta,profile,phone,src,test,created_at,last_sign_in_at,email_confirmed_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
            id, email, pw, JSON.stringify(meta), profile, ph || null, "supabase", 0, r.created_at || null, r.last_sign_in_at || null, r.email_confirmed_at || null, Date.now());
          out.inserted++;
        }
      }
      out.total = this.one("SELECT COUNT(*) n FROM users").n;
      return J(out);
    }
    return E(404, "not_found", "Not found.", "");
  }
}
