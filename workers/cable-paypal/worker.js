// cable-paypal (2026-12-25, Chase): Cable+ subscriptions paid with PayPal (for buyers outside the US whose cards never
// reach Square), plus the /join checkout funnel by country. No PayPal credentials live here: PayPal calls /hook/<env> with
// a webhook, and every webhook is checked offline against PayPal's own signing certificate (CRC32 + RSA-SHA256, PayPal's
// documented "verify the signature yourself" method), so nothing can fake a payment.
//
//   POST /hook/live | /hook/sandbox   PayPal webhooks (BILLING.SUBSCRIPTION.* and PAYMENT.SALE.*)
//   GET  /perks?env=live              {ok, t, n, subs:{<member-code hash>: [until ms, list]}}  read by scripts/perks_square.py
//                                     (GitHub Action perks-square.yml, every 5 min) and merged into perks.json subs + codes
//                                     lists, exactly like Square members. Hashes only (the same cyrb53 hashes perks.json shows).
//   GET  /sub/<I-...>?env=live        {found, status, active, until, list, code}  /join polls it right after PayPal approval;
//                                     code (the buyer's CPS member code, from the PayPal email) only while active.
//   POST /f  {e, pay, src, plan}      checkout funnel counter (+ answers {cc}); country from Cloudflare, nothing personal kept
//   GET  /geo                         {cc}
//   GET  /owner/funnel?days=14        Authorization: Bearer <Cable session>  owner only (cable-accounts /owner/me)
//
// Member codes (same as scripts/perks_square.py / perks.js / join.html):
//   email code = CPS code from sha256("cable-perks-email:" + email lowercased); hash = cyrb53("cableperks:" + code w/o dashes)
//   custom_id  = the subs hash of the signed-in Cable account's email code, set by /join when the subscription is created, so a
//                Cable account unlocks even if the PayPal email is different. Only a hex hash is accepted.
// Access: paid (first payment seen) -> until = next_billing_time (or payment time + period) + 2 days slack. Cancelled,
// suspended or expired subscriptions keep access to the end of the period already paid. Refund / reversal ends it now.
// After Dark is never sold or unlocked here.
const PERIOD = { m: 31, q: 92, y: 366 }, LIST = { m: "codes", q: "codes90", y: "codes365" }, DAY = 864e5, SLACK = 0; // 2026-12-27: no grace past the paid period
const PLANS = {
  live: { "P-8B631773FY5684026NMXUCIA": "m", "P-0FU12619X7869784BNMXUCIA": "q", "P-4CR12099XW190680DNMXUCIA": "y" },
  sandbox: { "P-5L6303618L072291MNMXUCGY": "m", "P-40281070JW438870CNMXUCGY": "q", "P-2D214036E7171951JNMXUCHA": "y" },
};
const EVS = ["view", "click_sq", "click_pp", "pp_approved", "pp_cancel", "pp_error", "done_sq", "done_pp", "app_view", "app_click_sq", "app_click_pp", "tv_qr", "paid_pp"];
const A32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization", "Access-Control-Max-Age": "86400" };
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS, ...h } });

function cyrb53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
const norm = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const hashOf = (code) => cyrb53("cableperks:" + norm(code));
const normEmail = (e) => { e = String(e || "").trim().toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ""; };
async function emailCode(e) {
  e = normEmail(e); if (!e) return "";
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cable-perks-email:" + e)));
  let s = ""; for (let i = 0; i < 12; i++) s += A32[b[i] % 32];
  return "CPS-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
}

// ---- PayPal webhook signature, verified offline ----
let CRC_T = null;
function crc32(bytes) {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = CRC_T[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function tlv(b, i) {
  let len = b[i + 1], off = i + 2;
  if (len & 0x80) { const n = len & 0x7f; len = 0; for (let k = 0; k < n; k++) len = len * 256 + b[off + k]; off += n; }
  return { tag: b[i], start: i, hdr: off, end: off + len };
}
function spkiOf(der) { // Certificate -> tbsCertificate -> subjectPublicKeyInfo
  const cert = tlv(der, 0), tbs = tlv(der, cert.hdr); let p = tbs.hdr, el = tlv(der, p);
  if (el.tag === 0xa0) p = el.end; // [0] version
  for (let k = 0; k < 5; k++) p = tlv(der, p).end; // serial, signature alg, issuer, validity, subject
  const s = tlv(der, p); return der.slice(s.start, s.end);
}
const CERTS = new Map();
async function certKey(url) {
  if (CERTS.has(url)) return CERTS.get(url);
  const r = await fetch(url, { cf: { cacheTtl: 86400 } }); if (!r.ok) throw new Error("cert " + r.status);
  const pem = await r.text(), m = pem.match(/-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/); if (!m) throw new Error("cert pem");
  const der = Uint8Array.from(atob(m[1].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("spki", spkiOf(der), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  CERTS.set(url, key); return key;
}
async function verifyHook(req, raw, webhookId, env) {
  const g = (n) => req.headers.get(n) || "";
  const tid = g("paypal-transmission-id"), tt = g("paypal-transmission-time"), sig = g("paypal-transmission-sig"), cu = g("paypal-cert-url"), algo = g("paypal-auth-algo");
  if (!tid || !tt || !sig || !cu || !webhookId) return "missing headers";
  if (algo && !/SHA256withRSA/i.test(algo)) return "algo";
  let u; try { u = new URL(cu); } catch (e) { return "cert url"; }
  const okHost = env === "live" ? /^api(-m)?\.paypal\.com$/ : /^api(-m)?\.sandbox\.paypal\.com$/;
  if (u.protocol !== "https:" || !okHost.test(u.hostname)) return "cert host";
  const msg = tid + "|" + tt + "|" + webhookId + "|" + crc32(raw);
  try {
    const key = await certKey(u.href), s = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
    return (await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, s, new TextEncoder().encode(msg))) ? "" : "bad signature";
  } catch (e) { return "verify error"; }
}

async function owner(env, req) {
  const a = req.headers.get("Authorization") || ""; if (!/^Bearer cas_/.test(a)) return false;
  try { const r = await env.ACCOUNTS.fetch("https://cable-accounts/owner/me", { headers: { Authorization: a } }); if (!r.ok) return false; return !!(await r.json()).owner; } catch (e) { return false; }
}

export class Pay {
  constructor(state, env) {
    this.env = env; this.sql = state.storage.sql; this.hits = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS subs (env TEXT, id TEXT, plan TEXT, status TEXT, email_h TEXT, code TEXT, custom_h TEXT,
      until INTEGER DEFAULT 0, paid INTEGER DEFAULT 0, sale_t INTEGER DEFAULT 0, cc TEXT, created INTEGER, updated INTEGER, PRIMARY KEY (env, id))`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS evs (id TEXT PRIMARY KEY, t INTEGER)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS hooklog (t INTEGER, env TEXT, type TEXT, verdict TEXT)"); // last webhook verdicts, no payload
    this.sql.exec("CREATE TABLE IF NOT EXISTS funnel (day TEXT, cc TEXT, ev TEXT, n INTEGER DEFAULT 0, PRIMARY KEY (day, cc, ev))");
  }
  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r[0] || null; }
  day(t) { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t || Date.now())); }
  count(cc, ev, n = 1) { this.sql.exec("INSERT INTO funnel (day,cc,ev,n) VALUES (?,?,?,?) ON CONFLICT(day,cc,ev) DO UPDATE SET n=n+excluded.n", this.day(), cc || "ZZ", ev, n); }
  async fetch(req) {
    const u = new URL(req.url), p = u.pathname;
    if (p.startsWith("/hook/")) return this.hook(req, p.slice(6));
    if (p === "/perks") return this.perks(u.searchParams.get("env") === "sandbox" ? "sandbox" : "live");
    if (p.startsWith("/sub/")) return this.sub(u.searchParams.get("env") === "sandbox" ? "sandbox" : "live", decodeURIComponent(p.slice(5)));
    if (p === "/f") return this.funnel(req);
    if (p === "/hooks") return this.hooks(u.searchParams.get("env") === "sandbox" ? "sandbox" : "live"); // verdicts only (time, event type, ok/why)
    if (p === "/owner/funnel") return this.ownerFunnel(req, u);
    return J({ error: "not_found" }, 404);
  }
  async hook(req, env) {
    if (req.method !== "POST" || (env !== "live" && env !== "sandbox")) return J({ error: "not_found" }, 404);
    const raw = new Uint8Array(await req.arrayBuffer());
    const why = await verifyHook(req, raw, env === "live" ? this.env.WH_LIVE : this.env.WH_SANDBOX, env);
    let ev; try { ev = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { ev = {}; }
    this.logHook(env, String(ev.event_type || "?"), why || "ok");
    if (why) { console.log("hook rejected", env, why); return J({ error: "unverified", why }, 400); }
    const eid = String(ev.id || ""); if (eid && this.one("SELECT id FROM evs WHERE id=?", eid)) return J({ ok: true, dup: true });
    const r = ev.resource || {}, type = String(ev.event_type || ""), now = Date.now();
    let kick = false;
    if (type.startsWith("BILLING.SUBSCRIPTION.")) {
      const plan = PLANS[env][r.plan_id]; if (!plan || !r.id) { console.log("ignored plan", r.plan_id); return J({ ok: true, ignored: "plan" }); }
      const row = this.one("SELECT * FROM subs WHERE env=? AND id=?", env, r.id) || { until: 0, paid: 0, sale_t: 0, created: now };
      const code = await emailCode(r.subscriber && r.subscriber.email_address);
      const cust = /^[0-9a-f]{6,16}$/.test(String(r.custom_id || "")) ? String(r.custom_id) : row.custom_h || "";
      const bi = r.billing_info || {}, lp = bi.last_payment && Date.parse(bi.last_payment.time || ""), nb = Date.parse(bi.next_billing_time || "");
      let paid = row.paid || (lp > 0 ? 1 : 0) || (row.sale_t > 0 ? 1 : 0), until = row.until || 0;
      const status = String(r.status || type.split(".").pop());
      // 2026-12-27 (Chase): Cable+ is never unlocked for a failed or unpaid payment. Access runs only to the end of the
      // period a completed payment covers (next_billing_time is a schedule, not a payment, so it no longer extends access),
      // and a failed renewal, suspension or payment-failure event ends it now. Cancelling keeps the period already paid.
      if (paid) {
        const base = Math.max(lp || 0, row.sale_t || 0);
        if (base) { let end = base + PERIOD[plan] * DAY + SLACK; if (nb > base && nb < end) end = nb; until = Math.max(until, end); }
      }
      const owed = Number((bi.outstanding_balance && bi.outstanding_balance.value) || 0);
      if (type === "BILLING.SUBSCRIPTION.PAYMENT.FAILED" || status === "SUSPENDED" || Number(bi.failed_payments_count || 0) > 0 || owed > 0)
        until = Math.min(until, now);
      const cc = (r.subscriber && r.subscriber.shipping_address && r.subscriber.shipping_address.address && r.subscriber.shipping_address.address.country_code) || row.cc || "";
      if (type === "BILLING.SUBSCRIPTION.ACTIVATED" && !row.id) this.count(cc || "ZZ", "paid_pp");
      this.sql.exec(`INSERT INTO subs (env,id,plan,status,email_h,code,custom_h,until,paid,sale_t,cc,created,updated) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(env,id) DO UPDATE SET plan=excluded.plan,status=excluded.status,email_h=excluded.email_h,code=excluded.code,custom_h=excluded.custom_h,until=excluded.until,paid=excluded.paid,cc=excluded.cc,updated=excluded.updated`,
        env, r.id, plan, status, code ? hashOf(code) : row.email_h || "", code || row.code || "", cust, until, paid, row.sale_t || 0, cc, row.created || now, now);
      kick = paid > 0;
    } else if (type === "PAYMENT.SALE.COMPLETED" && r.billing_agreement_id) {
      const t = Date.parse(r.create_time || "") || now, row = this.one("SELECT * FROM subs WHERE env=? AND id=?", env, r.billing_agreement_id);
      if (row) {
        const until = Math.max(row.until || 0, t + PERIOD[row.plan] * DAY + SLACK);
        this.sql.exec("UPDATE subs SET paid=1, sale_t=MAX(sale_t,?), until=?, updated=? WHERE env=? AND id=?", t, until, now, env, row.id);
      } else this.sql.exec("INSERT INTO subs (env,id,plan,status,paid,sale_t,created,updated) VALUES (?,?,?,?,1,?,?,?)", env, r.billing_agreement_id, "m", "PENDING", t, now, now);
      kick = true;
    } else if ((type === "PAYMENT.SALE.REVERSED" || type === "PAYMENT.SALE.REFUNDED" || type === "PAYMENT.SALE.DENIED") && r.billing_agreement_id) {
      this.sql.exec("UPDATE subs SET until=MIN(until,?), status=?, updated=? WHERE env=? AND id=?", now, type.split(".").pop(), now, env, r.billing_agreement_id);
      kick = true;
    }
    if (eid) { this.sql.exec("INSERT OR IGNORE INTO evs (id,t) VALUES (?,?)", eid, now); this.sql.exec("DELETE FROM evs WHERE t < ?", now - 30 * DAY); }
    if (kick && env === "live" && this.env.CRON) try { await this.env.CRON.fetch("https://cable-cron/kick", { method: "POST" }); } catch (e) {}
    return J({ ok: true });
  }
  logHook(env, type, verdict) { const t = Date.now(); this.sql.exec("INSERT INTO hooklog (t,env,type,verdict) VALUES (?,?,?,?)", t, env, type.slice(0, 60), verdict.slice(0, 40)); this.sql.exec("DELETE FROM hooklog WHERE t < ?", t - 7 * DAY); }
  hooks(env) { return J({ env, last: this.sql.exec("SELECT t,type,verdict FROM hooklog WHERE env=? ORDER BY t DESC LIMIT 20", env).toArray() }); }
  perks(env) {
    const now = Date.now(), out = {}; let n = 0;
    for (const r of this.sql.exec("SELECT plan,email_h,custom_h,until FROM subs WHERE env=? AND paid=1 AND until>?", env, now).toArray()) {
      n++;
      for (const h of [r.email_h, r.custom_h]) if (h && (!out[h] || out[h][0] < r.until)) out[h] = [r.until, LIST[r.plan] || "codes"];
    }
    return J({ ok: true, env, t: now, n, subs: out });
  }
  sub(env, id) {
    if (!/^I-[A-Z0-9]{6,20}$/.test(id)) return J({ found: false }, 400);
    const r = this.one("SELECT plan,status,code,until,paid FROM subs WHERE env=? AND id=?", env, id);
    if (!r) return J({ found: false });
    const active = !!(r.paid && r.until > Date.now());
    return J({ found: true, status: r.status, active, until: active ? r.until : 0, list: LIST[r.plan], plan: r.plan, code: active ? r.code || "" : "" });
  }
  async funnel(req) {
    const cc = String((req.cf && req.cf.country) || req.headers.get("cf-ipcountry") || "ZZ").toUpperCase().slice(0, 2);
    if (req.method !== "POST") return J({ cc });
    let b = {}; try { b = await req.json(); } catch (e) {}
    const ev = String(b.e || ""); if (!EVS.includes(ev) || ev === "paid_pp") return J({ cc, ok: false });
    const ip = req.headers.get("cf-connecting-ip") || "", k = ip + "|" + ev, t = Date.now(), last = this.hits.get(k) || 0;
    if (t - last > 3000) { this.hits.set(k, t); this.count(cc, ev); if (this.hits.size > 5000) this.hits.clear(); } // one count per visitor per event per 3 s
    return J({ cc, ok: true });
  }
  async ownerFunnel(req, u) {
    if (!(await owner(this.env, req))) return J({ error: "private" }, req.headers.get("Authorization") ? 403 : 401);
    const days = Math.min(90, Math.max(1, +u.searchParams.get("days") || 14)), from = this.day(Date.now() - (days - 1) * DAY);
    const rows = this.sql.exec("SELECT day,cc,ev,n FROM funnel WHERE day>=? ORDER BY day", from).toArray();
    const subs = this.sql.exec("SELECT plan,status,paid,until,cc FROM subs WHERE env='live'").toArray().map((r) => ({ plan: r.plan, status: r.status, active: !!(r.paid && r.until > Date.now()), cc: r.cc || "" }));
    return J({ ok: true, from, days, rows, paypal: subs });
  }
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url);
    if (u.pathname === "/geo") return J({ cc: String((req.cf && req.cf.country) || "ZZ").toUpperCase() });
    if (u.pathname === "/" || u.pathname === "/health") return J({ ok: true, svc: "cable-paypal", hooks: { live: !!env.WH_LIVE, sandbox: !!env.WH_SANDBOX } });
    const stub = env.PAY.get(env.PAY.idFromName("main"));
    // the DO doesn't get req.cf, so the country rides along in a header
    const h = new Headers(req.headers); h.set("cf-ipcountry", String((req.cf && req.cf.country) || "ZZ"));
    return stub.fetch(new Request(req.url, { method: req.method, headers: h, body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.arrayBuffer() }));
  },
};
