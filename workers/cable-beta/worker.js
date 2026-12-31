// Cloudflare Worker "cable-beta" (account 6b4b77a1384887b1f8d9639169296604, https://cable-beta.cable-tv.workers.dev/).
// Cable Roku Beta Project sign-ups. 2026-12-24 (Chase): PAID, $10 one-time per spot, 20 spots, first come first served,
// open to everyone. Card only (Square checkout; Cash App Pay / Afterpay turned off on every link).
// Public page https://watch.cable-tv.workers.dev/roku-beta/ (repo roku-beta/index.html); owner list /roku-beta/list/.
//
// How a spot is bought (no webhooks, and this Worker never stores the Square token):
//   1. POST /signup -> a PENDING hold. The hold counts toward the cap for HOLD_MS (30 min to pay, as the page says) plus
//      GRACE_MS (so a payment made in the last minute is still matched by the next sync before the spot is given away).
//      The hold gets its own Square payment link from a pool of pre-made links. Each pool link is an order-based Square
//      payment link whose order reference_id, payment note and redirect URL carry the hold's ref ("RB-xxxxxxxx"), so the
//      payment is matched to the hold exactly. If the pool is empty the hold gets the one general link
//      (square/links.json "roku_beta") and is matched by the email typed at Square checkout (case-insensitive).
//   2. Every 5 min the GitHub Action perks-square.yml POSTs /square-sync with its repo secret SQUARE_ACCESS_TOKEN in
//      the X-Square-Token header. The Worker uses that token only for the length of the request: checks it opens the
//      Cable Square location, lists the location's recent payments, keeps the Roku Beta ones, matches them, tops the
//      pool back up and deletes payment links that must no longer take money (paid or expired holds). Nothing it
//      receives is written to storage or logs except the payment facts (id, amount, email, status). A forged sync is
//      impossible: payments are read from Square by the Worker itself.
//   3. Matched + paid -> PAID with the lowest free spot number. A payment for a hold that expired is still confirmed when
//      a spot is free; when all spots are taken it is flagged "needs_refund" for Chase (never auto-refunded). Paying twice,
//      or a Roku Beta payment that matches nothing, is also flagged for Chase. More than `cap` spots are never confirmed.
//
// Public:
//   GET  /status                 -> {taken, paid, holds, cap, open, left, price_cents, hold_minutes}
//   POST /signup  JSON           -> 200 {ok, ref, token, checkout_url, hold_until, email} | 409 {error:"duplicate"|"pending"|"full"} | 400 | 429
//        {name, roku_email, device, device_other?, freq, cable_email?, notes?, agree:true, website:"", token?}
//   GET  /me?t=<token> | ?r=<ref> -> {status, spot?, hold_until?, checkout_url? (token only), email (token only)}
//   POST /lookup {email}         -> {status, spot?}  (latest sign-up for that Roku email; no personal details)
//   POST /square-sync            -> X-Square-Token: <Square production token>   (the GitHub Action)
// Owner (Cable owner session "Authorization: Bearer cas_..." via cable-accounts /owner/me, or "X-Admin-Key"/?k= admin key):
//   GET  /list [?format=csv]     -> {..status, entries:[...], payments:[...], pool}
//   POST /owner/confirm {ref|email, payment_id?, amount_cents?, note?}  -> marks a hold paid by hand (cash-free, e.g. Chase
//        checked Square himself); same cap rules as a real payment
//   POST /owner/test-payment {payment:{id, amount_cents, note?, reference_id?, order_id?, email?, created_at?}}
//        -> runs the matching on a fake payment record (QA; recorded with test:1)
//   POST /owner/refunded {payment_id} -> marks a flagged payment as refunded (Chase refunded it in Square)
//   POST /owner/remove {ref|email} -> removes a sign-up (frees its spot; the row is kept as "removed")
//   POST /owner/pool-add {links:[{link_id,url,order_id,ref}]}  -> adds pre-made payment links to the pool
//   POST /owner/cap {cap} | /owner/reset {confirm:"RESET"} | /owner/clear-limits | /owner/purge-test | /owner/test-age {ref, minutes} (QA, @example.com only)
//   POST /owner/grant-run         -> pushes Cable+ gifts now (normally runs after every sync / confirm)
// CORS: only https://watch.cable-tv.workers.dev. Admin key = Worker secret ADMIN_KEY (never committed).
//
// Cable+ gift (2026-12-24, Chase): every PAID spot gets 2 months (60 days) of Cable+ free, the $10 price unchanged.
// After each sync / owner confirm, paid spots whose gift isn't on an account yet are pushed to cable-play POST /svc/grant
// (service binding PLAY, header X-Grant-Key = secret GRANT_KEY shared with cable-play) as grant "rokubeta:<ref>" with
// the sign-up's Cable email, Roku email and Square checkout email. cable-play puts it on the Cable account with one of
// those emails (extending any Cable+ it already has) or keeps it until that email signs in to Cable. The 60 days run
// from payment confirmation (grant_start; spots already paid before the gift existed: from when this version first ran).
// needs_refund / pending / expired / removed spots never get it. Each grant applies once, however often it is pushed.
//
// Roku Cable+ code (2026-12-24, Chase): the Roku app (Perks.brs, 4.0.x) unlocks Cable+ only with a code whose cyrb53 hash is in
// perks.json. Every paid spot gets one code ("RBP-XXXX-XXXX", 40 random bits, made once when the spot becomes paid; spots paid
// before this version are backfilled), valid until grant_start + 60 days, the same 60 days as the account gift.
// Delivery: /square-sync returns roku_codes [{h, until}] (hashes only, paid non-test spots); the GitHub Action perks-square.yml
// hands them to scripts/rokubeta_codes.py, which keeps them in perks.json codes90 (the Roku/web list for 92-day codes) plus
// "rokubeta" {hash: until ms}, and drops each code from codes90 once its date passes (or its spot is no longer paid), which
// switches it off on Roku the next time the app loads perks.json (the web clears it the same way).
// Perks codes can't carry their own expiry on Roku and aren't single-use (any Roku can enter a valid code; nothing is
// checked server-side), so the end date is enforced by that removal. The Roku day counter shows up to 92 days.
// The member sees the code on the paid page: GET /me?t=<token> (the token is the spot's private key: kept on the device that
// signed up, and in the private link /roku-beta/?k=<token> shown on the page and on the owner list), or POST /retrieve
// {email, ref} (the sign-up's Roku/checkout/Cable email + its RB- reference; returns the token). /me?r= and /lookup never show it.
// Roku beta install code: shown on the paid page only while the owner setting install_on is on (POST /owner/install {on}).
//
// No paying once the spots are gone (2026-12-24, Chase):
//   * full (paid + live holds >= cap): /signup refuses (409 full) and the page shows only "All N spots are taken" (no pay link).
//     Each sync while full deletes the unused pool links (taken out of the pool at plan time so no sign-up can get one) and the
//     general fallback link (kv general_link; first one square.link/u/yNqKBTlc). When a spot frees up, the next sync makes a
//     new general link (new URL, stored in kv) and refills the pool. While the general link is being deleted / not yet
//     re-made and the pool is empty, /signup answers 503 "try again in a few minutes" instead of handing out a dead link.
//   * a live hold keeps its spot and its own link until hold_until; the first sync after hold_until deletes that link (the
//     payment-matching grace of GRACE_MS still applies to payments made before the end).
//   * a payment that still lands when all spots are taken (needs_refund:full) is refunded automatically by /square-sync with
//     Square's Refunds API when the sync token has PAYMENTS_WRITE (checked each run with /oauth2/token/status); without it
//     the owner flag stays. Paid-twice / unmatched / removed-spot payments stay owner-flagged (never auto-refunded).

const ORIGINS = new Set(["https://watch.cable-tv.workers.dev"]);
const DEFAULT_CAP = 20;
const PRICE = 1000, CUR = "USD";
const ITEM = "Cable Roku Beta Project \u2014 1 spot";
const HOLD_MS = 30 * 60000, GRACE_MS = 12 * 60000;
const POOL_TARGET = 8, POOL_MAX_CREATE = 6;
const LOCATION = "LS259Q4EWA3ER";
const SQ = "https://connect.squareup.com/v2/", SQV = "2025-10-16";
const PAGE = "https://watch.cable-tv.workers.dev/roku-beta/";
// The general link (fallback when the pool is empty; matched by checkout email). square/links.json "roku_beta".
const GENERAL_LINK = "https://square.link/u/yNqKBTlc", GENERAL_ID = "GRBZW2FEKMF3COY7"; // the first general link; later ones live in kv general_link
const EMAIL_RE = /^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$/;
const DEVICES = ["Roku Express", "Roku Express 4K+", "Roku Streaming Stick", "Roku Streaming Stick 4K", "Roku Ultra", "Roku TV (built-in)", "Other"];
const FREQS = ["Every day", "A few times a week", "About once a week", "Now and then", "I'm new to Cable"];
const GIFT_DAYS = 60, GIFT_LABEL = "Roku Beta Project: 2 months of Cable+";
const LIMITS = { signupIp: [6, 10 * 60000], lookupIp: [40, 10 * 60000], retrieveIp: [12, 10 * 60000] };
const ROKU_DAYS = 60, INSTALL = { code: "KN6LMT5", url: "https://my.roku.com/account/add/KN6LMT5" };
// same cyrb53("cableperks:" + code) as perks.js / Perks.brs / scripts/perks_codes.py
function cyrb53(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
const perksHash = (code) => cyrb53("cableperks:" + String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""));
const newRokuCode = () => "RBP-" + rnd(4) + "-" + rnd(4);
// Is a code hash live in the published perks.json yet? (cached per isolate for 60 s)
let PJ = { t: 0, set: null };
async function publishedHashes() {
  if (PJ.set && Date.now() - PJ.t < 60000) return PJ.set;
  for (const url of ["https://watch.cable-tv.workers.dev/perks.json", "https://raw.githubusercontent.com/chasebdillard-ai/cable/main/perks.json"]) {
    try { const r = await fetch(url, { cf: { cacheTtl: 30 } }); if (!r.ok) continue; const j = await r.json(); if (!Array.isArray(j.codes90)) continue;
      PJ = { t: Date.now(), set: new Set(j.codes90) }; return PJ.set; } catch (e) {}
  }
  return null;
}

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
function rnd(n, abc) { abc = abc || "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const b = crypto.getRandomValues(new Uint8Array(n)); let s = ""; for (const x of b) s += abc[x % abc.length]; return s; }
const newRef = () => "RB-" + rnd(8);
const newToken = () => "rbt_" + rnd(32, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
const REF_RE = /RB-[A-Z2-9]{8}/;

const OWN = new Map();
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

// ---- Square (token only lives in this request) ----
async function sq(tok, method, path, body) {
  const r = await fetch(SQ + path, { method, headers: { "Authorization": "Bearer " + tok, "Square-Version": SQV, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, ok: r.ok, j };
}
function linkBody(ref) {
  return {
    idempotency_key: "cable-roku-beta-" + ref,
    description: "Cable Roku Beta Project: one tester spot (" + ref + "). One-time $10. Card only.",
    order: { location_id: LOCATION, reference_id: ref,
      line_items: [{ name: ITEM, quantity: "1", base_price_money: { amount: PRICE, currency: CUR }, note: ref }] },
    payment_note: "Cable Roku Beta " + ref,
    checkout_options: { redirect_url: PAGE + "?paid=1&r=" + ref, ask_for_shipping_address: false, allow_tipping: false, enable_coupon: false,
      enable_loyalty: false, accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: false, afterpay_clearpay: false, bank_account: false } }
  };
}
function generalBody() {
  return {
    idempotency_key: "cable-roku-beta-general-" + rnd(12),
    description: "Cable Roku Beta Project: one tester spot. One-time $10. Card only.",
    order: { location_id: LOCATION, line_items: [{ name: ITEM, quantity: "1", base_price_money: { amount: PRICE, currency: CUR } }] },
    payment_note: "Cable Roku Beta (general link)",
    checkout_options: { redirect_url: PAGE + "?paid=1", ask_for_shipping_address: false, allow_tipping: false, enable_coupon: false,
      enable_loyalty: false, accepted_payment_methods: { apple_pay: true, google_pay: true, cash_app_pay: false, afterpay_clearpay: false, bank_account: false } }
  };
}
async function hasScope(tok, scope) { // the token's own scopes (never logged)
  try {
    const r = await fetch("https://connect.squareup.com/oauth2/token/status", { method: "POST", headers: { "Authorization": "Bearer " + tok, "Square-Version": SQV, "Content-Type": "application/json" }, body: "{}" });
    if (!r.ok) return null; const j = await r.json(); return Array.isArray(j.scopes) ? j.scopes.includes(scope) : null;
  } catch (e) { return null; }
}
// needs_refund:full payments -> Square Refunds API (idempotent per payment); returns a summary for the sync answer
async function autoRefund(tok, stub) {
  const plan = await (await stub.fetch("https://beta/refund-plan", { method: "POST", body: "{}" })).json();
  const scope = await hasScope(tok, "PAYMENTS_WRITE"); // reported every run so a missing scope shows up before it matters
  if (!plan.refunds || !plan.refunds.length) return { pending: 0, payments_write: scope };
  if (scope !== true) return { pending: plan.refunds.length, scope: scope === false ? "missing PAYMENTS_WRITE" : "unknown", refunded: 0 };
  const results = [];
  for (const x of plan.refunds.slice(0, 10)) {
    const r = await sq(tok, "POST", "refunds", { idempotency_key: ("rbr-" + x.id).slice(0, 45), payment_id: x.id,
      amount_money: { amount: x.amount_cents, currency: CUR }, reason: "Cable Roku Beta: all spots were taken" });
    const rf = r.j.refund || {};
    results.push(r.ok && rf.id ? { id: x.id, state: String(rf.status || "PENDING").toLowerCase(), refund_id: rf.id }
      : { id: x.id, state: "failed", err: String(r.status) + " " + clean(((r.j.errors || [])[0] || {}).code, 40) });
  }
  await stub.fetch("https://beta/refund-result", { method: "POST", body: JSON.stringify({ results }) });
  return { pending: plan.refunds.length, payments_write: true, refunded: results.filter((x) => x.state !== "failed").length, failed: results.filter((x) => x.state === "failed").map((x) => x.err) };
}
async function squareSync(tok, stub) {
  const loc = await sq(tok, "GET", "locations/" + LOCATION);
  if (!loc.ok || !loc.j.location || loc.j.location.id !== LOCATION) return { st: 401, out: { error: "bad_token" } };
  const planR = await stub.fetch("https://beta/sync-plan", { method: "POST", body: "{}" }); const plan = await planR.json();
  // payments in the last 8 days (holds live 42 min; 8 days covers a slow refund review and Action outages)
  const begin = new Date(Date.now() - 8 * 86400000).toISOString(), pays = [];
  let cursor = "", pages = 0;
  do {
    const r = await sq(tok, "GET", "payments?location_id=" + LOCATION + "&begin_time=" + encodeURIComponent(begin) + "&sort_order=DESC&limit=100" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""));
    if (!r.ok) return { st: 502, out: { error: "square_payments", status: r.status } };
    for (const p of r.j.payments || []) if (p.amount_money && p.amount_money.amount === PRICE && p.amount_money.currency === CUR) pays.push(p);
    cursor = r.j.cursor || ""; pages++;
  } while (cursor && pages < 6);
  // read the orders of the $10 payments to tell Roku Beta from Cable+ Monthly ($10 too)
  const orders = {}; const oids = [...new Set(pays.map((p) => p.order_id).filter(Boolean))];
  for (let i = 0; i < oids.length; i += 100) {
    const r = await sq(tok, "POST", "orders/batch-retrieve", { location_id: LOCATION, order_ids: oids.slice(i, i + 100) });
    if (r.ok) for (const o of r.j.orders || []) orders[o.id] = o;
  }
  const beta = [];
  for (const p of pays) {
    const o = orders[p.order_id] || {}, names = (o.line_items || []).map((li) => (li.name || "") + " " + (li.note || "")).join(" ");
    const isBeta = /Cable Roku Beta/i.test(p.note || "") || REF_RE.test(o.reference_id || "") || /Roku Beta/i.test(names) || (plan.order_ids || []).includes(p.order_id);
    if (!isBeta) continue;
    const ref = (String(o.reference_id || "").match(REF_RE) || String(p.note || "").match(REF_RE) || names.match(REF_RE) || [""])[0];
    beta.push({ id: p.id, status: p.status, amount_cents: p.amount_money.amount, refunded_cents: (p.refunded_money || {}).amount || 0,
      note: clean(p.note, 120), ref, order_id: p.order_id || "", email: normEmail(p.buyer_email_address), created_at: p.created_at || "" });
  }
  // top the pool up, delete links that must not take money any more
  const made = [], deleted = [], errs = []; let general = null;
  const need = plan.full ? 0 : Math.min(POOL_MAX_CREATE, Math.max(0, POOL_TARGET - (plan.pool || 0)));
  for (let i = 0; i < need; i++) {
    const ref = newRef(), r = await sq(tok, "POST", "online-checkout/payment-links", linkBody(ref));
    if (r.ok && r.j.payment_link) made.push({ link_id: r.j.payment_link.id, url: r.j.payment_link.url, order_id: r.j.payment_link.order_id || "", ref });
    else { errs.push("create " + r.status); break; }
  }
  for (const id of (plan.delete || []).slice(0, 40)) {
    const r = await sq(tok, "DELETE", "online-checkout/payment-links/" + encodeURIComponent(id));
    if (r.ok || r.status === 404) deleted.push(id); else errs.push("delete " + r.status);
  }
  if (plan.general_create) { // a spot is open again and the general fallback link was deleted: make a new one
    const r = await sq(tok, "POST", "online-checkout/payment-links", generalBody());
    if (r.ok && r.j.payment_link) general = { id: r.j.payment_link.id, url: r.j.payment_link.url, order_id: r.j.payment_link.order_id || "" };
    else errs.push("general " + r.status);
  }
  const ar = await stub.fetch("https://beta/sync-apply", { method: "POST", body: JSON.stringify({ payments: beta, made, deleted, general }) });
  const out = await ar.json(); out.square_payments_10 = pays.length; out.beta_payments = beta.length; out.made = made.length; out.deleted = deleted.length;
  out.full = !!plan.full; out.general = general ? "re-made" : plan.general_delete ? (deleted.includes(plan.general_delete) ? "deleted" : "delete failed") : out.general_state;
  try { out.auto_refund = await autoRefund(tok, stub); } catch (e) { out.auto_refund = { error: String(e && e.message || e).slice(0, 80) }; }
  if (errs.length) out.errors = errs;
  return { st: 200, out };
}

// Cable+ gifts: push paid spots without a gift on an account to cable-play; record what it says.
async function grantRun(env, stub) {
  if (!env.PLAY || !env.GRANT_KEY) return { skipped: "no PLAY binding / GRANT_KEY" };
  const plan = await (await stub.fetch("https://beta/grant-plan", { method: "POST", body: "{}" })).json();
  if (!plan.grants || !plan.grants.length) return { pushed: 0 };
  const r = await env.PLAY.fetch("https://cable-play/svc/grant", { method: "POST", headers: { "Content-Type": "application/json", "X-Grant-Key": env.GRANT_KEY },
    body: JSON.stringify({ grants: plan.grants.map((g) => ({ id: "rokubeta:" + g.ref, src: "rokubeta", label: GIFT_LABEL, days: GIFT_DAYS, start: g.start, emails: g.emails, test: g.test })) }) });
  if (!r.ok) return { error: "play " + r.status };
  const j = await r.json();
  const results = (j.grants || []).map((g) => ({ ref: String(g.id || "").replace(/^rokubeta:/, ""), state: g.state, until: g.until || 0, ends: g.ends_if_pending || 0, extended: !!g.extended }));
  await stub.fetch("https://beta/grant-result", { method: "POST", body: JSON.stringify({ results }) });
  return { pushed: results.length, granted: results.filter((x) => x.state === "granted").length, pending: results.filter((x) => x.state === "pending").length };
}

// ---- Resend email delivery (2026-12-24, Chase): requires Worker secrets RESEND_API_KEY and MAIL_FROM ----
const DEFAULT_REPLY_TO = "OfficialCable@protonmail.com";
const escHtml = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function fmtDayET(t) {
  try { return new Date(t).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "long", day: "numeric", year: "numeric" }); }
  catch (e) { return t ? new Date(t).toISOString().slice(0, 10) : ""; }
}
async function sendResend(env, { to, subject, html, text, idempotencyKey }) {
  const key = String(env.RESEND_API_KEY || "").trim(), from = String(env.MAIL_FROM || "").trim();
  if (!key || !from) return { ok: false, skipped: true, err: "missing RESEND_API_KEY or MAIL_FROM" };
  const addrs = [...new Set((Array.isArray(to) ? to : [to]).map(normEmail).filter((e) => EMAIL_RE.test(e)))];
  if (!addrs.length) return { ok: false, err: "no valid recipient email" };
  const headers = { "Authorization": "Bearer " + key, "Content-Type": "application/json" };
  if (idempotencyKey) headers["Idempotency-Key"] = String(idempotencyKey).slice(0, 250);
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers,
      body: JSON.stringify({ from, to: addrs, reply_to: String(env.MAIL_REPLY_TO || DEFAULT_REPLY_TO).trim(), subject, html: prismMail(env, html), text })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, err: clean((j && (j.message || j.name)) || ("http " + r.status), 120) };
    return { ok: true, id: j.id || "", to: addrs };
  } catch (e) {
    return { ok: false, err: clean(e && e.message || "network error", 120) };
  }
}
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
function betaEmailContent(s, installOn) {
  const link = PAGE + "?k=" + encodeURIComponent(s.token);
  const until = fmtDayET(s.roku_until || ((s.grant_start || Date.now()) + ROKU_DAYS * 86400000));
  const giftEmails = [...new Set([s.cable_email, s.roku_email, s.checkout_email].map(normEmail).filter((e) => EMAIL_RE.test(e)))];
  const subject = "You’re in! Cable Roku Beta Spot #" + s.spot + " (" + s.ref + ")";
  const installText = installOn
    ? "INSTALL THE CABLE ROKU BETA APP\nSigned in to your Roku account, open:\n" + INSTALL.url + "\nOr add a channel with access code: " + INSTALL.code + "\nThen check Settings -> System -> Check for updates on your Roku.\n\n"
    : "ROKU BETA INSTALL LINK\nThe beta build install link isn't open yet. As soon as Chase switches it on, it will appear automatically on your private page below — bookmark it!\n\n";
  const installHtml = installOn
    ? `<div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#eef4ff;border:1px solid #bfdbfe;">
         <div style="font-weight:700;color:#1e3a8a;margin-bottom:6px;">Install the Cable Roku Beta</div>
         <p style="margin:0 0 10px;color:#1e293b;font-size:14px;line-height:1.45;">While signed in to your Roku account, add the channel with access code <strong style="font-family:monospace;font-size:15px;">${escHtml(INSTALL.code)}</strong>:</p>
         <a href="${escHtml(INSTALL.url)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#2557d6;color:#fff;text-decoration:none;font-weight:700;font-size:14px;">Add Cable Roku Beta</a>
         <p style="margin:10px 0 0;color:#475569;font-size:13px;">It shows up on your Roku home screen within a day, or check <strong>Settings → System → Check for updates</strong>.</p>
       </div>`
    : `<div style="margin:20px 0;padding:14px 16px;border-radius:12px;background:#f8fafc;border:1px solid #e2e8f0;color:#334155;font-size:14px;line-height:1.45;">
         <strong>Roku beta install link:</strong> Not switched on yet — bookmark your private page below and the install link will appear there automatically as soon as it opens.
       </div>`;
  const text = [
    "Hi " + (s.name || "there") + ",",
    "",
    "Thanks for joining the Cable Roku Beta Project! Your payment is confirmed.",
    "Spot: #" + s.spot + "  |  Reference: " + s.ref,
    "",
    "YOUR PRIVATE PAGE (bookmark this, do not share):",
    link,
    "",
    installText.trim(),
    "",
    "YOUR 60-DAY ROKU CABLE+ CODE (good until " + until + "):",
    s.roku_code,
    "In the Cable Roku app, go to Cable+ -> Enter code and type it in.",
    "(Allow up to 30 minutes after payment for a brand-new code to turn live.)",
    "",
    "2 MONTHS OF CABLE+ ON WEB / FIRE TV / ANDROID TV:",
    "Sign in at https://watch.cable-tv.workers.dev with " + (giftEmails.join(" or ") || "the email you used") + " and it unlocks automatically until " + until + ".",
    "",
    "Questions? Reply to this email or write to " + DEFAULT_REPLY_TO + "."
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f4f1;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1b1d21;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e3df;border-radius:18px;padding:28px 24px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#2557d6;">Cable Roku Beta Project</div>
      <h1 style="margin:8px 0 6px;font-size:24px;line-height:1.2;">You’re in, ${escHtml(s.name || "there")}!</h1>
      <p style="margin:0 0 18px;color:#3c3f45;font-size:15px;">Spot <strong>#${escHtml(s.spot)}</strong> confirmed · Reference <span style="font-family:monospace;">${escHtml(s.ref)}</span></p>
      <a href="${escHtml(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#1b1d21;color:#fff;text-decoration:none;font-weight:700;font-size:15px;">Open my private beta page</a>
      <p style="margin:8px 0 0;color:#64748b;font-size:12.5px;">Bookmark that link (don’t share it) to come back anytime.</p>
      ${installHtml}
      <div style="margin:20px 0;padding:16px 18px;border-radius:12px;background:#1b1d21;color:#f8fafc;">
        <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#cbd5e1;">60-Day Roku Cable+ Code</div>
        <div style="margin:8px 0 6px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:24px;font-weight:800;letter-spacing:.08em;color:#7dff4a;">${escHtml(s.roku_code)}</div>
        <div style="font-size:13px;color:#cbd5e1;">Valid until ${escHtml(until)}. In the Cable Roku app: <strong>Cable+ › Enter code</strong>.<br>Brand-new codes usually turn live within 30 minutes of payment.</div>
      </div>
      <p style="margin:0 0 14px;color:#334155;font-size:14px;line-height:1.45;"><strong>Web / Fire TV / Android TV:</strong> Sign in at <a href="https://watch.cable-tv.workers.dev" style="color:#2557d6;">watch.cable-tv.workers.dev</a> with <strong>${escHtml(giftEmails.join(" or ") || "your sign-up email")}</strong> for 2 months of Cable+ free.</p>
      <hr style="border:0;border-top:1px solid #ecece8;margin:20px 0;">
      <p style="margin:0;color:#64748b;font-size:12.5px;">Questions? Reply to this email or contact <a href="mailto:${escHtml(DEFAULT_REPLY_TO)}" style="color:#2557d6;">${escHtml(DEFAULT_REPLY_TO)}</a>.</p>
    </div></body></html>`;
  return { subject, html, text };
}
async function emailRun(env, stub, opts) {
  opts = opts || {};
  if (!String(env.RESEND_API_KEY || "").trim() || !String(env.MAIL_FROM || "").trim()) {
    return { skipped: "no RESEND_API_KEY / MAIL_FROM", sent: 0 };
  }
  const plan = await (await stub.fetch("https://beta/email-plan", { method: "POST", body: JSON.stringify({ ref: opts.ref || "", force: !!opts.force }) })).json();
  const rows = plan.entries || [];
  if (!rows.length) return { sent: 0, failed: 0 };
  const results = [];
  for (const s of rows) {
    const to = [...new Set([s.roku_email, s.checkout_email].map(normEmail).filter((e) => EMAIL_RE.test(e)))];
    const msg = betaEmailContent(s, !!plan.install_on);
    const ik = opts.force ? "" : ("cable-rokubeta-paid-" + s.ref + "-" + (s.roku_code || ""));
    const r = await sendResend(env, { to, subject: msg.subject, html: msg.html, text: msg.text, idempotencyKey: ik });
    results.push({ ref: s.ref, ok: r.ok, to: (r.to || to).join(", "), err: r.err || "", at: r.ok ? Date.now() : 0 });
  }
  await stub.fetch("https://beta/email-result", { method: "POST", body: JSON.stringify({ results }) });
  return { sent: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok).length, results };
}

export default {
  async fetch(req, env) {
    // a paid member's code: say whether it is in the published perks.json yet (Roku reads that file); never send the hash out
    const withLive = async (r) => {
      if (!r.ok) return r;
      const j = await r.json(), rk = j.roku;
      if (rk && rk.h) {
        if (!rk.live) { const set = await publishedHashes(); if (set && set.has(rk.h)) { rk.live = true; try { await stub().fetch("https://beta/code-live", { method: "POST", body: JSON.stringify({ h: rk.h }) }); } catch (e) {} } }
        delete rk.h;
      }
      return J(j, r.status, origin);
    };
    const origin = req.headers.get("Origin") || "", u = new URL(req.url), p = u.pathname.replace(/\/+$/, "") || "/";
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    if (origin && !ORIGINS.has(origin) && req.method === "POST" && (p === "/signup" || p === "/lookup")) return J({ error: "forbidden", msg: "Sign up at watch.cable-tv.workers.dev/roku-beta/." }, 403, origin);
    const stub = () => env.BETA.get(env.BETA.idFromName("main"));
    const ip = req.headers.get("CF-Connecting-IP") || "0.0.0.0";
    const fwd = (path, body, extra) => stub().fetch("https://beta" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-IP": ip, "X-Origin": origin, ...(extra || {}) }, body: JSON.stringify(body || {}) });
    try {
      if (p === "/") return J({ service: "cable-beta", page: PAGE }, 200, origin);
      if (req.method === "GET" && p === "/status") return await fwd("/status");
      if (req.method === "GET" && p === "/me") return await withLive(await fwd("/me", { t: clean(u.searchParams.get("t"), 80), r: clean(u.searchParams.get("r"), 20) }));
      if (req.method === "POST" && p === "/retrieve") {
        if (origin && !ORIGINS.has(origin)) return J({ error: "forbidden" }, 403, origin);
        let b; try { b = await req.json(); } catch (e) { return J({ error: "bad_request", msg: "Something went wrong. Try again." }, 400, origin); }
        return await withLive(await fwd("/retrieve", b));
      }
      if (req.method === "POST" && (p === "/signup" || p === "/lookup")) {
        let b; try { b = await req.json(); } catch (e) { return J({ error: "bad_request", msg: "Something went wrong. Try again." }, 400, origin); }
        return await fwd(p, b, { "X-UA": clean(req.headers.get("User-Agent"), 200) });
      }
      if (req.method === "POST" && p === "/square-sync") {
        const tok = req.headers.get("X-Square-Token") || "";
        if (!/^[A-Za-z0-9_\-]{20,200}$/.test(tok)) return J({ error: "unauthorized" }, 401, origin);
        const r = await squareSync(tok, stub());
        if (r.st === 200) {
          try { r.out.cable_plus = await grantRun(env, stub()); } catch (e) { r.out.cable_plus = { error: String(e && e.message || e).slice(0, 80) }; }
          try { r.out.email = await emailRun(env, stub()); } catch (e) { r.out.email = { error: String(e && e.message || e).slice(0, 80) }; }
        }
        return J(r.out, r.st, origin);
      }
      if (p === "/list" || p.startsWith("/owner/")) {
        const st = await isOwner(req, env, u);
        if (st !== 200) return J({ error: st === 403 ? "private" : st === 503 ? "unavailable" : "unauthorized" }, st, origin);
        if (req.method === "GET" && p === "/list") {
          const r = await fwd("/list"); const j = await r.json();
          j.email_configured = !!(String(env.RESEND_API_KEY || "").trim() && String(env.MAIL_FROM || "").trim());
          const notLive = j.entries.filter((e) => e.status === "paid" && e.roku_hash && !e.roku_live);
          if (notLive.length) { const set = await publishedHashes(); if (set) for (const e of notLive) if (set.has(e.roku_hash)) { e.roku_live = 1; await stub().fetch("https://beta/code-live", { method: "POST", body: JSON.stringify({ h: e.roku_hash }) }); } }
          if (u.searchParams.get("format") === "csv") {
            const cols = ["spot", "status", "name", "roku_email", "device", "device_other", "freq", "cable_email", "notes", "amount", "payment_id", "checkout_email", "paid_at", "created_at", "ref", "flag", "cable_plus", "roku_code", "roku_code_until", "private_link"];
            const q = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
            const day = (t) => t ? new Date(t).toISOString().slice(0, 10) : "";
            const rows = j.entries.map((e) => ({ ...e, amount: e.amount_cents ? (e.amount_cents / 100).toFixed(2) : "",
              cable_plus: e.status !== "paid" ? "" : e.grant_state === "granted" ? "2 months granted until " + day(e.grant_until) + (e.grant_ext ? " (extended)" : "")
                : e.grant_state === "expired" ? "expired before claimed" : "pending account (until " + day(e.grant_ends || (e.grant_start + GIFT_DAYS * 86400000)) + " once claimed)",
              roku_code_until: e.roku_until ? day(e.roku_until) : "", private_link: e.status === "paid" && e.token ? PAGE + "?k=" + e.token : "" }));
            const csv = [cols.join(",")].concat(rows.map((e) => cols.map((c) => q(e[c])).join(","))).join("\r\n") + "\r\n";
            return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="cable-roku-beta.csv"', "Cache-Control": "no-store", ...cors(origin) } });
          }
          return J(j, 200, origin);
        }
        if (req.method === "POST" && p === "/owner/grant-run") return J(await grantRun(env, stub()), 200, origin);
        if (req.method === "POST" && p === "/owner/email-run") return J(await emailRun(env, stub()), 200, origin);
        if (req.method === "POST" && p === "/owner/email") {
          let b = {}; try { b = await req.json(); } catch (e) {}
          const ref = String(b.ref || "").trim().toUpperCase();
          if (!REF_RE.test(ref)) return J({ error: "bad_ref", msg: "Missing spot reference." }, 400, origin);
          return J(await emailRun(env, stub(), { ref, force: true }), 200, origin);
        }
        if (req.method === "POST") {
          let b = {}; try { b = await req.json(); } catch (e) {}
          const r = await fwd(p, b);
          if (r.ok && (p === "/owner/confirm" || p === "/owner/test-payment")) {
            const j = await r.json();
            try { j.cable_plus = await grantRun(env, stub()); } catch (e) {}
            if (p === "/owner/confirm") { try { j.email = await emailRun(env, stub()); } catch (e) {} }
            return J(j, 200, origin);
          }
          if (r.ok && p === "/owner/purge-test" && env.PLAY && env.GRANT_KEY) {
            const j = await r.json();
            try { const q = await env.PLAY.fetch("https://cable-play/svc/purge-test", { method: "POST", headers: { "Content-Type": "application/json", "X-Grant-Key": env.GRANT_KEY }, body: "{}" }); j.cable_plus = await q.json(); } catch (e) { j.cable_plus = { error: "play" }; }
            return J(j, 200, origin);
          }
          return r;
        }
      }
      return J({ error: "not_found" }, 404, origin);
    } catch (e) {
      console.error("worker", e && e.message);
      return J({ error: "server_error", msg: "Something went wrong. Try again." }, 500, origin);
    }
  }
};

export class Beta {
  constructor(state, env) {
    this.state = state; this.sql = state.storage.sql;
    // v1 table "entries" (free sign-ups) is left in place, unused (it was empty when payments started).
    this.sql.exec(`CREATE TABLE IF NOT EXISTS signups (ref TEXT PRIMARY KEY, token TEXT UNIQUE, status TEXT NOT NULL, spot INTEGER,
      roku_email TEXT NOT NULL, name TEXT, device TEXT, device_other TEXT, freq TEXT, cable_email TEXT, notes TEXT,
      link_id TEXT, link_url TEXT, order_id TEXT, pooled INTEGER DEFAULT 0, hold_until INTEGER, created_at TEXT,
      payment_id TEXT, amount_cents INTEGER, checkout_email TEXT, paid_at TEXT, flag TEXT, link_dead INTEGER DEFAULT 0,
      test INTEGER DEFAULT 0, ip TEXT, ua TEXT)`);
    this.sql.exec("CREATE INDEX IF NOT EXISTS signups_email ON signups (roku_email)");
    this.sql.exec(`CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, ref TEXT, status TEXT, amount_cents INTEGER, refunded_cents INTEGER,
      email TEXT, order_id TEXT, note TEXT, created_at TEXT, seen_at TEXT, outcome TEXT, test INTEGER DEFAULT 0)`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS pool (link_id TEXT PRIMARY KEY, url TEXT, order_id TEXT, ref TEXT UNIQUE, created_at TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS hits (k TEXT, t INTEGER)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS hits_k ON hits (k, t)");
    // Cable+ gift columns (2026-12-24). grant_start = when the 60 days start (payment confirmation). Spots already paid when
    // these columns were added start now.
    const cols = new Set(this.sql.exec("PRAGMA table_info(signups)").toArray().map((r) => r.name));
    if (!cols.has("grant_start")) {
      this.sql.exec("ALTER TABLE signups ADD COLUMN grant_start INTEGER DEFAULT 0");
      this.sql.exec("UPDATE signups SET grant_start=? WHERE status='paid'", Date.now());
    }
    for (const [c, t] of [["grant_state", "TEXT DEFAULT ''"], ["grant_until", "INTEGER DEFAULT 0"], ["grant_ends", "INTEGER DEFAULT 0"], ["grant_ext", "INTEGER DEFAULT 0"], ["grant_at", "INTEGER DEFAULT 0"]])
      if (!cols.has(c)) this.sql.exec("ALTER TABLE signups ADD COLUMN " + c + " " + t);
    // Roku Cable+ code columns (2026-12-24)
    for (const [c, t] of [["roku_code", "TEXT DEFAULT ''"], ["roku_hash", "TEXT DEFAULT ''"], ["roku_until", "INTEGER DEFAULT 0"], ["roku_live", "INTEGER DEFAULT 0"]])
      if (!cols.has(c)) this.sql.exec("ALTER TABLE signups ADD COLUMN " + c + " " + t);
    // Email delivery tracking columns (2026-12-24, Resend)
    for (const [c, t] of [["email_sent_at", "INTEGER DEFAULT 0"], ["email_to", "TEXT DEFAULT ''"], ["email_err", "TEXT DEFAULT ''"]])
      if (!cols.has(c)) this.sql.exec("ALTER TABLE signups ADD COLUMN " + c + " " + t);
    const pcols = new Set(this.sql.exec("PRAGMA table_info(payments)").toArray().map((r) => r.name));
    for (const [c, t] of [["refund_state", "TEXT DEFAULT ''"], ["refund_id", "TEXT DEFAULT ''"], ["refund_tries", "INTEGER DEFAULT 0"], ["refund_err", "TEXT DEFAULT ''"]])
      if (!pcols.has(c)) this.sql.exec("ALTER TABLE payments ADD COLUMN " + c + " " + t);
    this.ensureCodes(); // backfill spots paid before codes existed
  }
  // One Roku Cable+ code per paid spot, made once (idempotent): valid until grant_start + 60 days.
  ensureCodes() {
    const rows = this.sql.exec("SELECT ref, grant_start, paid_at FROM signups WHERE status='paid' AND (roku_code IS NULL OR roku_code='')").toArray();
    for (const r of rows) {
      let code, h, n = 0;
      do { code = newRokuCode(); h = perksHash(code); n++; } while (n < 5 && this.sql.exec("SELECT COUNT(*) AS n FROM signups WHERE roku_hash=?", h).one().n);
      const start = r.grant_start || Date.parse(r.paid_at || "") || Date.now();
      this.sql.exec("UPDATE signups SET roku_code=?, roku_hash=?, roku_until=?, roku_live=0 WHERE ref=? AND (roku_code IS NULL OR roku_code='')", code, h, start + ROKU_DAYS * 86400000, r.ref);
    }
    return rows.length;
  }
  rokuCodes(withTest) { // what perks.json should hold: hashes only
    return this.sql.exec("SELECT roku_hash, roku_until FROM signups WHERE status='paid' AND roku_hash!=''" + (withTest ? "" : " AND test=0") + " ORDER BY spot").toArray()
      .map((r) => ({ h: r.roku_hash, until: r.roku_until }));
  }
  // The paid member's own view (only with the spot's token): code, Cable+ gift, install code when the owner turned it on.
  member(s) {
    const o = this.pub(s, true);
    if (s && s.status === "paid") {
      this.ensureCodes(); s = this.sql.exec("SELECT * FROM signups WHERE ref=?", s.ref).toArray()[0];
      o.ref = s.ref; o.token = s.token;
      if (s.roku_code) o.roku = { code: s.roku_code, until: s.roku_until, live: !!s.roku_live, h: s.roku_hash };
      const start = s.grant_start || Date.parse(s.paid_at || "") || Date.now();
      o.cable_plus = { state: s.grant_state || "pending", until: s.grant_state === "granted" && s.grant_until ? s.grant_until : start + GIFT_DAYS * 86400000,
        emails: [...new Set([s.cable_email, s.roku_email, s.checkout_email].map(normEmail).filter((e) => EMAIL_RE.test(e)))] };
      if (this.kv("install_on") === "1") o.install = INSTALL;
    }
    return o;
  }
  kv(k, v) { if (v === undefined) { const r = this.sql.exec("SELECT v FROM kv WHERE k=?", k).toArray()[0]; return r ? r.v : null; } this.sql.exec("INSERT INTO kv (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, String(v)); }
  cap() { const n = parseInt(this.kv("cap") || "", 10); return n > 0 ? n : DEFAULT_CAP; }
  // general fallback link: {id, url, state: live|deleting|dead}
  general() { try { const g = JSON.parse(this.kv("general_link") || "null"); if (g && g.id) return g; } catch (e) {} return { id: GENERAL_ID, url: GENERAL_LINK, state: "live" }; }
  setGeneral(g) { this.kv("general_link", JSON.stringify(g)); }
  sweep() { this.sql.exec("UPDATE signups SET status='expired' WHERE status='pending' AND hold_until < ?", Date.now() - GRACE_MS); }
  status() {
    this.sweep();
    const cap = this.cap(), paid = this.sql.exec("SELECT COUNT(*) AS n FROM signups WHERE status='paid'").one().n;
    const holds = this.sql.exec("SELECT COUNT(*) AS n FROM signups WHERE status='pending'").one().n, taken = paid + holds;
    return { taken, paid, holds, cap, open: taken < cap, left: Math.max(0, cap - taken), price_cents: PRICE, hold_minutes: HOLD_MS / 60000, last_sync: this.kv("last_sync") };
  }
  hit(kind, key) {
    const [max, win] = LIMITS[kind], now = Date.now(), k = kind + ":" + key;
    this.sql.exec("DELETE FROM hits WHERE t < ?", now - 3600000);
    const n = this.sql.exec("SELECT COUNT(*) AS n FROM hits WHERE k=? AND t>?", k, now - win).one().n;
    if (n >= max) return true;
    this.sql.exec("INSERT INTO hits (k,t) VALUES (?,?)", k, now); return false;
  }
  freeSpot() { const used = new Set(this.sql.exec("SELECT spot FROM signups WHERE status='paid'").toArray().map((r) => r.spot)); let s = 1; while (used.has(s)) s++; return s; }
  pub(s, full) {
    if (!s) return { status: "none" };
    const o = { status: s.status === "removed" ? "none" : s.status === "expired" && /refunded/.test(s.flag || "") ? "refunded" : s.status, ref: s.ref };
    if (s.status === "paid") o.spot = s.spot;
    if (s.status === "pending") o.hold_until = s.hold_until;
    if (full) { o.email = s.roku_email; if (s.status === "pending" && s.hold_until > Date.now()) o.checkout_url = s.link_url; }
    o.cap = this.cap(); return o;
  }
  async fetch(req) { try { return await this.fetch2(req); } catch (e) { console.error("beta", e && e.message); return J({ error: "server_error", msg: "Something went wrong. Try again." }, 500, req.headers.get("X-Origin") || ""); } }
  async fetch2(req) {
    const u = new URL(req.url), p = u.pathname, origin = req.headers.get("X-Origin") || "", ip = req.headers.get("X-IP") || "";
    const b = await req.json().catch(() => ({}));
    if (p === "/status") return J(this.status(), 200, origin);
    if (p === "/signup") return this.signup(b, ip, clean(req.headers.get("X-UA"), 200), origin);
    if (p === "/me") {
      this.sweep();
      if (b.t) { const s = this.sql.exec("SELECT * FROM signups WHERE token=?", b.t).toArray()[0]; return J(this.member(s), 200, origin); }
      if (REF_RE.test(b.r || "")) { const s = this.sql.exec("SELECT * FROM signups WHERE ref=?", b.r).toArray()[0]; return J(this.pub(s, false), 200, origin); }
      return J({ status: "none" }, 200, origin);
    }
    if (p === "/lookup") {
      if (this.hit("lookupIp", ip)) return J({ error: "rate_limited", msg: "Too many lookups. Wait a few minutes." }, 429, origin);
      this.sweep(); const em = normEmail(b.email);
      if (!EMAIL_RE.test(em)) return J({ error: "invalid", msg: "Enter the Roku email you signed up with." }, 400, origin);
      const rows = this.sql.exec("SELECT * FROM signups WHERE (roku_email=? OR checkout_email=?) AND status!='removed' ORDER BY (status='paid') DESC, created_at DESC", em, em).toArray();
      const o = this.pub(rows[0], false); delete o.ref; // the ref is half of the /retrieve key; never hand it out by email alone
      return J(o, 200, origin);
    }
    if (p === "/retrieve") { // email + RB- reference -> the member view (incl. token, so the page remembers this device)
      if (this.hit("retrieveIp", ip)) return J({ error: "rate_limited", msg: "Too many tries. Wait a few minutes." }, 429, origin);
      const em = normEmail(b.email), ref = String(b.ref || "").trim().toUpperCase();
      const no = J({ error: "no_match", msg: "We couldn\u2019t find a paid spot with that email and reference. Check both and try again." }, 404, origin);
      if (!EMAIL_RE.test(em) || !/^RB-[A-Z2-9]{8}$/.test(ref)) return no;
      const s = this.sql.exec("SELECT * FROM signups WHERE ref=? AND status='paid' AND (roku_email=? OR checkout_email=? OR cable_email=?)", ref, em, em, em).toArray()[0];
      if (!s) return no;
      return J(this.member(s), 200, origin);
    }
    if (p === "/refund-plan") { // payments for a spot past the cap, not yet refunded (live and test; the worker skips Square for test ones)
      const rows = this.sql.exec("SELECT id, amount_cents, refunded_cents, test FROM payments WHERE outcome LIKE 'needs_refund:full%' AND refund_state IN ('','failed') AND refund_tries<3 ORDER BY created_at LIMIT 20").toArray();
      return J({ refunds: rows.filter((r) => !r.test && !(r.refunded_cents >= r.amount_cents)).map((r) => ({ id: r.id, amount_cents: r.amount_cents })), test: rows.filter((r) => r.test).map((r) => r.id) });
    }
    if (p === "/refund-result") {
      for (const x of b.results || []) this.refundMark(x);
      return J({ ok: true });
    }
    if (p === "/owner/refund-test") { // QA: runs the auto-refund bookkeeping on TEST needs_refund:full payments (no Square call)
      const ids = this.sql.exec("SELECT id FROM payments WHERE test=1 AND outcome LIKE 'needs_refund:full%' AND refund_state IN ('','failed')").toArray().map((r) => r.id);
      for (const id of ids) this.refundMark({ id, state: "completed", refund_id: "test-refund-" + id });
      return J({ ok: true, refunded: ids.length }, 200, origin);
    }
    if (p === "/code-live") { if (/^[0-9a-f]{6,16}$/.test(b.h || "")) this.sql.exec("UPDATE signups SET roku_live=1 WHERE roku_hash=?", b.h); return J({ ok: true }); }
    if (p === "/owner/install") {
      if (typeof b.on === "boolean") this.kv("install_on", b.on ? "1" : "0");
      return J({ ok: true, install_on: this.kv("install_on") === "1", install: INSTALL }, 200, origin);
    }
    if (p === "/owner/roku-codes") return J({ roku_codes: this.rokuCodes(true) }, 200, origin); // QA: incl. test spots
    if (p === "/sync-plan") {
      this.sweep();
      const pool = this.sql.exec("SELECT COUNT(*) AS n FROM pool").one().n;
      // links to delete: holds that are paid, expired, flagged or removed and whose link still exists (pool links only)
      // ... and holds whose 30 minutes are over (still 'pending' during the matching grace): no late payment on that link
      const del = this.sql.exec("SELECT link_id FROM signups WHERE pooled=1 AND link_dead=0 AND link_id!='' AND (status IN ('paid','expired','needs_refund','removed') OR (status='pending' AND hold_until<?)) LIMIT 20", Date.now()).toArray().map((r) => r.link_id);
      const oids = this.sql.exec("SELECT order_id FROM signups WHERE order_id!='' UNION SELECT order_id FROM pool WHERE order_id!=''").toArray().map((r) => r.order_id);
      const st = this.status(), full = !st.open, g = this.general(), out = { pool, delete: del, order_ids: oids, full };
      if (full) {
        // no spot left: take every unused pool link out (so no sign-up can get one) and delete it; delete the general link
        const pl = this.sql.exec("SELECT link_id FROM pool").toArray().map((r) => r.link_id);
        this.sql.exec("DELETE FROM pool"); out.pool = 0; out.delete = del.concat(pl);
        if (g.state !== "dead") { g.state = "deleting"; this.setGeneral(g); out.general_delete = g.id; out.delete.push(g.id); }
      } else if (g.state === "deleting") { out.general_delete = g.id; out.delete.push(g.id); } // finish deleting it; a new one next sync
      else if (g.state === "dead") out.general_create = true;
      return J(out);
    }
    if (p === "/sync-apply") {
      const res = { matched: 0, new: 0, outcomes: [] };
      for (const pay of b.payments || []) { const o = this.applyPayment(pay, false); if (o) { res.new++; res.outcomes.push(o); } }
      for (const l of b.made || []) this.poolAdd(l);
      for (const id of b.deleted || []) { this.sql.exec("UPDATE signups SET link_dead=1 WHERE link_id=?", id); this.sql.exec("DELETE FROM pool WHERE link_id=?", id); }
      const g = this.general();
      if (g.state === "deleting" && (b.deleted || []).includes(g.id)) { g.state = "dead"; this.setGeneral(g); }
      if (b.general && b.general.id && /^https:\/\/(square\.link|checkout\.square\.site)\//.test(b.general.url || "")) this.setGeneral({ id: clean(b.general.id, 40), url: b.general.url, order_id: clean(b.general.order_id, 80), state: "live", made_at: new Date().toISOString() });
      this.kv("last_sync", new Date().toISOString());
      this.ensureCodes();
      return J({ ...res, ...this.status(), pool: this.sql.exec("SELECT COUNT(*) AS n FROM pool").one().n, roku_codes_ok: true, roku_codes: this.rokuCodes(false), general_state: this.general().state });
    }
    if (p === "/grant-plan") { // paid spots whose Cable+ gift isn't on an account yet
      const rows = this.sql.exec("SELECT ref, roku_email, cable_email, checkout_email, grant_start, paid_at, test FROM signups WHERE status='paid' AND grant_state NOT IN ('granted','expired') ORDER BY spot LIMIT 100").toArray();
      return J({ grants: rows.map((r) => ({ ref: r.ref, start: r.grant_start || Date.parse(r.paid_at || "") || Date.now(), test: r.test ? 1 : 0,
        emails: [r.cable_email, r.roku_email, r.checkout_email].map(normEmail).filter((e) => EMAIL_RE.test(e)) })) });
    }
    if (p === "/grant-result") {
      for (const x of b.results || []) if (REF_RE.test(x.ref || "") && ["granted", "pending", "expired"].includes(x.state))
        this.sql.exec("UPDATE signups SET grant_state=?, grant_until=?, grant_ends=?, grant_ext=?, grant_at=CASE WHEN grant_state=? THEN grant_at ELSE ? END WHERE ref=? AND status='paid'",
          x.state, +x.until || 0, +x.ends || 0, x.extended ? 1 : 0, x.state, Date.now(), x.ref);
      return J({ ok: true });
    }
    if (p === "/email-plan") {
      this.ensureCodes();
      const ref = REF_RE.test(b.ref || "") ? b.ref : "";
      const entries = ref
        ? this.sql.exec("SELECT ref, token, spot, name, roku_email, cable_email, checkout_email, grant_start, roku_code, roku_until FROM signups WHERE status='paid' AND ref=? LIMIT 1", ref).toArray()
        : this.sql.exec("SELECT ref, token, spot, name, roku_email, cable_email, checkout_email, grant_start, roku_code, roku_until FROM signups WHERE status='paid' AND test=0 AND (email_sent_at IS NULL OR email_sent_at=0) ORDER BY spot LIMIT 20").toArray();
      return J({ install_on: this.kv("install_on") === "1", entries });
    }
    if (p === "/email-result") {
      for (const x of b.results || []) {
        if (!REF_RE.test(x.ref || "")) continue;
        if (x.ok) this.sql.exec("UPDATE signups SET email_sent_at=?, email_to=?, email_err='' WHERE ref=?", +x.at || Date.now(), clean(x.to, 200), x.ref);
        else this.sql.exec("UPDATE signups SET email_err=? WHERE ref=?", clean(x.err, 120), x.ref);
      }
      return J({ ok: true });
    }
    if (p === "/list") {
      this.sweep(); this.ensureCodes();
      const entries = this.sql.exec(`SELECT ref, status, spot, name, roku_email, device, device_other, freq, cable_email, notes, created_at, hold_until,
        payment_id, amount_cents, checkout_email, paid_at, flag, pooled, test, grant_start, grant_state, grant_until, grant_ends, grant_ext,
        roku_code, roku_hash, roku_until, roku_live, email_sent_at, email_to, email_err, CASE WHEN status='paid' THEN token ELSE '' END AS token FROM signups WHERE status!='removed'
        ORDER BY CASE status WHEN 'paid' THEN 0 WHEN 'needs_refund' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END, spot, created_at DESC`).toArray();
      const payments = this.sql.exec("SELECT * FROM payments ORDER BY created_at DESC LIMIT 200").toArray();
      return J({ ...this.status(), entries, payments, pool: this.sql.exec("SELECT COUNT(*) AS n FROM pool").one().n, general_link: this.general().url, general_state: this.general().state,
        install_on: this.kv("install_on") === "1", install: INSTALL, page: PAGE }, 200, origin);
    }
    if (p === "/owner/pool-add") { let n = 0; for (const l of b.links || []) if (this.poolAdd(l)) n++; return J({ ok: true, added: n, pool: this.sql.exec("SELECT COUNT(*) AS n FROM pool").one().n }, 200, origin); }
    if (p === "/owner/confirm") {
      const s = this.find(b); if (!s) return J({ error: "not_found", msg: "No sign-up with that ref or email." }, 404, origin);
      const pay = { id: clean(b.payment_id, 80) || ("manual-" + s.ref), status: "COMPLETED", amount_cents: parseInt(b.amount_cents, 10) || PRICE, ref: s.ref, email: s.roku_email, note: clean(b.note || "Confirmed by owner", 120), created_at: new Date().toISOString() };
      const o = this.applyPayment(pay, !!b.test); return J({ ok: true, outcome: o, signup: this.pub(this.sql.exec("SELECT * FROM signups WHERE ref=?", s.ref).toArray()[0]) }, 200, origin);
    }
    if (p === "/owner/test-payment") {
      const x = b.payment || {}; if (!x.id) return J({ error: "id" }, 400, origin);
      const o = this.applyPayment({ id: "test-" + clean(x.id, 60), status: x.status || "COMPLETED", amount_cents: parseInt(x.amount_cents, 10) || PRICE, ref: (String(x.reference_id || x.note || "").match(REF_RE) || [""])[0],
        order_id: clean(x.order_id, 80), email: normEmail(x.email), note: clean(x.note, 120), created_at: x.created_at || new Date().toISOString() }, true);
      return J({ ok: true, outcome: o, ...this.status() }, 200, origin);
    }
    if (p === "/owner/refunded") {
      const id = clean(b.payment_id, 80); const pr = this.sql.exec("SELECT * FROM payments WHERE id=?", id).toArray()[0];
      if (!pr) return J({ error: "not_found" }, 404, origin);
      this.sql.exec("UPDATE payments SET outcome='refunded' WHERE id=?", id);
      this.sql.exec("UPDATE signups SET status='expired', flag='refunded' WHERE payment_id=? AND status='needs_refund'", id);
      return J({ ok: true }, 200, origin);
    }
    if (p === "/owner/remove") {
      const s = this.find(b); if (!s) return J({ error: "not_found", msg: "No sign-up with that ref or email." }, 404, origin);
      this.sql.exec("UPDATE signups SET status='removed', spot=NULL WHERE ref=?", s.ref);
      return J({ ok: true, removed: s.roku_email, ...this.status() }, 200, origin);
    }
    if (p === "/owner/cap") {
      const n = parseInt(b.cap, 10);
      if (!(n >= 1 && n <= 1000)) return J({ error: "bad_cap", msg: "Cap must be 1-1000." }, 400, origin);
      this.kv("cap", n); return J({ ok: true, ...this.status() }, 200, origin);
    }
    if (p === "/owner/clear-limits") { this.sql.exec("DELETE FROM hits"); return J({ ok: true }, 200, origin); }
    if (p === "/owner/purge-test") {
      // QA clean-up: deletes rows whose Roku email ends in @example.com or that were made with test payments.
      // Returns the pool links those rows used, so the caller can delete them at Square.
      const links = this.sql.exec("SELECT link_id FROM signups WHERE (roku_email LIKE '%@example.com' OR test=1) AND pooled=1 AND link_dead=0").toArray().map((r) => r.link_id);
      const a = this.sql.exec("DELETE FROM signups WHERE roku_email LIKE '%@example.com' OR test=1").rowsWritten;
      const c = this.sql.exec("DELETE FROM payments WHERE test=1 OR email LIKE '%@example.com'").rowsWritten;
      this.sql.exec("DELETE FROM hits");
      return J({ ok: true, signups: a, payments: c, links_to_delete: links, ...this.status() }, 200, origin);
    }
    if (p === "/owner/test-age") { // QA only: moves a test hold (@example.com) back in time so expiry can be tested
      const s = this.sql.exec("SELECT * FROM signups WHERE ref=? AND roku_email LIKE '%@example.com'", b.ref || "").toArray()[0];
      if (!s) return J({ error: "not_found" }, 404, origin);
      this.sql.exec("UPDATE signups SET hold_until=hold_until-? WHERE ref=?", (parseInt(b.minutes, 10) || 0) * 60000, s.ref);
      return J({ ok: true, ...this.status() }, 200, origin);
    }
    if (p === "/owner/pool-take") { // QA clean-up: empties the pool, returning its links for deletion at Square
      const links = this.sql.exec("SELECT link_id FROM pool").toArray().map((r) => r.link_id); this.sql.exec("DELETE FROM pool"); return J({ ok: true, links }, 200, origin);
    }
    if (p === "/owner/reset") {
      if (b.confirm !== "RESET") return J({ error: "confirm", msg: 'Send {"confirm":"RESET"}.' }, 400, origin);
      this.sql.exec("DELETE FROM signups"); this.sql.exec("DELETE FROM payments"); this.sql.exec("DELETE FROM hits");
      return J({ ok: true, ...this.status() }, 200, origin);
    }
    return J({ error: "not_found" }, 404, origin);
  }
  refundMark(x) {
    const pr = this.sql.exec("SELECT * FROM payments WHERE id=?", x.id || "").toArray()[0]; if (!pr) return;
    if (x.state === "failed") { this.sql.exec("UPDATE payments SET refund_state='failed', refund_tries=refund_tries+1, refund_err=? WHERE id=?", clean(x.err, 80), pr.id); return; }
    this.sql.exec("UPDATE payments SET refund_state=?, refund_id=?, outcome='refunded (auto, all spots taken)' WHERE id=?", clean(x.state, 20), clean(x.refund_id, 80), pr.id);
    this.sql.exec("UPDATE signups SET status='expired', flag='auto-refunded: paid after all spots were taken' WHERE payment_id=? AND status='needs_refund'", pr.id);
  }
  find(b) {
    if (REF_RE.test(b.ref || "")) return this.sql.exec("SELECT * FROM signups WHERE ref=?", b.ref).toArray()[0];
    const em = normEmail(b.email); if (!em) return null;
    return this.sql.exec("SELECT * FROM signups WHERE roku_email=? AND status!='removed' ORDER BY (status='paid') DESC, created_at DESC", em).toArray()[0];
  }
  poolAdd(l) {
    if (!l || !/^[A-Z0-9]{6,40}$/.test(l.link_id || "") || !/^https:\/\/(square\.link|checkout\.square\.site)\//.test(l.url || "") || !REF_RE.test(l.ref || "")) return false;
    this.sql.exec("INSERT OR IGNORE INTO pool (link_id,url,order_id,ref,created_at) VALUES (?,?,?,?,?)", l.link_id, l.url, clean(l.order_id, 80), l.ref, new Date().toISOString());
    return true;
  }
  // Match one Square payment (or a test/manual record) to a sign-up. Returns the outcome for new payments, null if seen.
  applyPayment(pay, test) {
    if (!pay || !pay.id) return null;
    const seen = this.sql.exec("SELECT outcome FROM payments WHERE id=?", pay.id).toArray()[0];
    if (seen) { // keep refund info fresh
      if (pay.refunded_cents) this.sql.exec("UPDATE payments SET refunded_cents=? WHERE id=?", pay.refunded_cents, pay.id);
      return null;
    }
    const st = String(pay.status || "").toUpperCase();
    if (st !== "COMPLETED") return null; // APPROVED/PENDING: wait for the next sync; FAILED/CANCELED: ignore
    this.sweep();
    const now = new Date().toISOString(), email = normEmail(pay.email);
    let s = null, how = "";
    if (pay.ref) { s = this.sql.exec("SELECT * FROM signups WHERE ref=?", pay.ref).toArray()[0]; how = "ref"; }
    if (!s && pay.order_id) { s = this.sql.exec("SELECT * FROM signups WHERE order_id=?", pay.order_id).toArray()[0]; how = "order"; }
    if (!s && email) { // general link: the email typed at Square checkout = the Roku email given on the form
      s = this.sql.exec("SELECT * FROM signups WHERE roku_email=? AND status IN ('pending','expired') ORDER BY (status='pending') DESC, created_at DESC", email).toArray()[0]; how = "email";
      if (!s) { s = this.sql.exec("SELECT * FROM signups WHERE roku_email=? AND status='paid'", email).toArray()[0]; how = "email"; }
    }
    let outcome;
    if (!s) outcome = "needs_refund:unmatched";
    else if (s.status === "paid" || s.status === "needs_refund") outcome = "needs_refund:paid_twice";
    else if (s.status === "removed") outcome = "needs_refund:removed";
    else {
      const paidN = this.sql.exec("SELECT COUNT(*) AS n FROM signups WHERE status='paid'").one().n;
      const otherHolds = this.sql.exec("SELECT COUNT(*) AS n FROM signups WHERE status='pending' AND ref!=?", s.ref).one().n;
      const ownHold = s.status === "pending"; // still reserved (within 30 min + grace)
      const fits = ownHold ? paidN < this.cap() : paidN + otherHolds < this.cap();
      if (fits) {
        const spot = this.freeSpot();
        this.sql.exec("UPDATE signups SET status='paid', spot=?, payment_id=?, amount_cents=?, checkout_email=?, paid_at=?, flag=?, grant_start=?, grant_state='', test=CASE WHEN ? THEN 1 ELSE test END WHERE ref=?",
          spot, pay.id, pay.amount_cents || PRICE, email, now, ownHold ? "" : "paid after hold expired (spot was free)", Date.parse(now), test ? 1 : 0, s.ref);
        outcome = "paid:spot" + spot; this.ensureCodes();
      } else {
        this.sql.exec("UPDATE signups SET status='needs_refund', payment_id=?, amount_cents=?, checkout_email=?, paid_at=?, flag='paid after hold expired; all spots taken', test=CASE WHEN ? THEN 1 ELSE test END WHERE ref=?",
          pay.id, pay.amount_cents || PRICE, email, now, test ? 1 : 0, s.ref);
        outcome = "needs_refund:full";
      }
    }
    this.sql.exec("INSERT INTO payments (id,ref,status,amount_cents,refunded_cents,email,order_id,note,created_at,seen_at,outcome,test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
      pay.id, s ? s.ref : (pay.ref || ""), st, pay.amount_cents || 0, pay.refunded_cents || 0, email, pay.order_id || "", pay.note || "", pay.created_at || now, now, outcome + (s ? " (" + how + ")" : ""), test ? 1 : 0);
    return { payment_id: pay.id, ref: s ? s.ref : "", outcome, matched_by: s ? how : "" };
  }
  signup(b, ip, ua, origin) {
    const bad = (msg, field) => J({ error: "invalid", msg, field }, 400, origin);
    if (!b || typeof b !== "object") return bad("Something went wrong. Try again.");
    if (clean(b.website, 200)) return J({ error: "rejected", msg: "We couldn't take that sign-up." }, 400, origin);
    // the paid page always sends "token" (maybe ""); an old cached copy of the free page does not
    if (!("token" in b)) return J({ error: "reload", msg: "The Roku Beta page has been updated. Please reload this page to continue." }, 400, origin);
    if (this.hit("signupIp", ip)) return J({ error: "rate_limited", msg: "Too many tries from here. Wait a few minutes and try again." }, 429, origin);
    const name = clean(b.name, 80), email = normEmail(b.roku_email), device = clean(b.device, 40), other = clean(b.device_other, 60);
    const freq = clean(b.freq, 40), cable = normEmail(b.cable_email), notes = cleanML(b.notes, 500);
    if (name.length < 2) return bad("Enter your full name.", "name");
    if (!EMAIL_RE.test(email) || email.length > 254) return bad("Enter the email of your Roku account.", "roku_email");
    if (!DEVICES.includes(device)) return bad("Pick your Roku device.", "device");
    if (!FREQS.includes(freq)) return bad("Pick how often you watch Cable.", "freq");
    if (cable && (!EMAIL_RE.test(cable) || cable.length > 254)) return bad("That Cable account email doesn't look right (or leave it blank).", "cable_email");
    if (String(b.notes || "").length > 600) return bad("Keep the note to 500 characters.", "notes");
    if (b.agree !== true) return bad("Please agree to report bugs and keep beta builds private.", "agree");
    const st = this.status(); // sweeps expired holds
    const prev = this.sql.exec("SELECT * FROM signups WHERE roku_email=? AND status IN ('paid','pending','needs_refund') ORDER BY created_at DESC", email).toArray()[0];
    if (prev && prev.status === "paid") return J({ error: "duplicate", msg: "That Roku email already has a paid spot (#" + prev.spot + "). No need to sign up again." }, 409, origin);
    if (prev && prev.status === "needs_refund") return J({ error: "duplicate", msg: "We already have a payment for that Roku email. Chase will be in touch." }, 409, origin);
    if (prev && prev.status === "pending") {
      if (b.token && eqConst(b.token, prev.token) && prev.hold_until > Date.now())
        return J({ ok: true, resumed: true, ref: prev.ref, token: prev.token, checkout_url: prev.link_url, hold_until: prev.hold_until, email, ...this.status() }, 200, origin);
      const mins = Math.max(1, Math.ceil((prev.hold_until + GRACE_MS - Date.now()) / 60000));
      return J({ error: "pending", msg: "A spot is already on hold for that Roku email. Finish checkout on the device you started on, or try again in about " + mins + " minutes." }, 409, origin);
    }
    if (!st.open) return J({ error: "full", msg: `All ${st.cap} spots are taken.`, ...st }, 409, origin);
    const pl = this.sql.exec("SELECT * FROM pool ORDER BY created_at LIMIT 1").toArray()[0];
    const g = this.general();
    if (!pl && g.state !== "live") return J({ error: "busy", msg: "Checkout is being set up again. Please try again in a few minutes." }, 503, origin);
    let ref, link_id = "", link_url = g.url, order_id = "", pooled = 0;
    if (pl) { this.sql.exec("DELETE FROM pool WHERE link_id=?", pl.link_id); ref = pl.ref; link_id = pl.link_id; link_url = pl.url; order_id = pl.order_id || ""; pooled = 1; }
    else ref = newRef();
    const token = newToken(), hold = Date.now() + HOLD_MS;
    this.sql.exec(`INSERT INTO signups (ref, token, status, roku_email, name, device, device_other, freq, cable_email, notes, link_id, link_url, order_id, pooled, hold_until, created_at, ip, ua)
      VALUES (?,?,'pending',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, ref, token, email, name, device, other, freq, cable, notes, link_id, link_url, order_id, pooled, hold, new Date().toISOString(), ip, ua);
    return J({ ok: true, ref, token, checkout_url: link_url, matched_by: pooled ? "ref" : "email", hold_until: hold, email, ...this.status() }, 200, origin);
  }
}
