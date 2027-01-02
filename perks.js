/* Cable+ (2026-12-12, Chase). $10 donation tier, unlocked with a code Chase hands out after proof of donation.
   2026-12-24 (Chase): Cable+ is card only (Square checkout, unlocks automatically via perks-square.yml). No Cash App /
   Venmo "send proof, get a code" path any more; Cash App / Venmo stay as plain tips with no code. Issued codes still work.
   When card checkout is down the screens say "try again later" (no manual path). After Dark (AD- codes) is unchanged.
   2026-12-19: NEW Cable+ Lounge (lounge.js) and Badges & Streaks (badges.js); the member's top badges show beside their name on the Donors tab.
   Cable+: member themes, On Demand playback was members-only Dec 14-20 2026 and is FREE for everyone again since Dec 20 2026; channel-type filter, 6-picture Multiview, Start Over, Pause & Rewind Live, Catch Up TV, Watch Party (host), Cable Wrapped, Cable Geeks stats overlay, one Build-Your-Own 24/7 channel (ch 9999), voting, program requests,
   priority support, and the viewer's name / X username on the Donors tab.
   Codes: only cyrb53 hashes live in perks.json (public repo). scripts/perks_codes.py makes new codes. A code unlocks one device
   for 31 days from when it's entered. Static site = honor-system locking (a determined user could bypass it).
   Exposes window.CABLE_PERKS { on, nag, open, close, isOpen, addOwn, own }. Loaded BEFORE app.js (addOwn hooks the lineup). */
(function (W, D) {
  "use strict";
  if (W.CABLE_PERKS) return;
  var LS = "cable_perks", LS_OWN = "cable_perks_own", LS_LINE = "cable_perks_lineup", LIST = null, SLOT = 0, LS_VOTE = "cable_perks_votes", LS_NAME = "cable_perks_name", DAY = 864e5, TERM = 31 * DAY;
  var cfg = { codes: [], revoked: [], donors: [], polls: [], contact: {}, price: "$8", cashtag: "$cableOfficial", venmo: "@OfficialCable" };
  var st = read(LS) || {}, box = null, fi = 0, view = "home";
  // Cable After Dark (ch 900): a separate $3 / 31-day add-on anyone can buy (no Cable+ needed). AD- codes, hashes in perks.json codes_ad.
  var LS_AD = "cable_ad", ad = read(LS_AD) || {};
  function adOn() { return !!(ad && ad.h && ad.until > Date.now()); }
  // 2027-01-02 (Chase): Cable After Dark ends Mon 2027-02-01 12:00 AM ET; from then the add-on is never offered (no banner)
  var AD_END = 1801458000e3;
  function adGone() { var t = W.__cableNow ? W.__cableNow() : (W.P5 && W.P5.now ? W.P5.now() * 1e3 : Date.now()); return t >= AD_END; }
  function adUnlock(code) {
    var h = hashOf(code);
    if (!norm(code)) return "Type your code first.";
    if ((cfg.revoked || []).indexOf(h) >= 0) return "That code has been turned off.";
    var adLife = (cfg.forever_ad || []).indexOf(h) >= 0; // founder: never expires
    if (!adLife && (cfg.codes_ad || []).indexOf(h) < 0) return "That isn't a Cable After Dark code. Check it and try again.";
    var keep = adLife ? 8.64e15 : ad && ad.h === h && ad.until > Date.now() ? ad.until : Date.now() + 31 * DAY;
    ad = { h: h, until: keep, at: Date.now() }; write(LS_AD, ad);
    try { W.dispatchEvent(new CustomEvent("cable-afterdark", { detail: { on: true } })); } catch (e) {}
    return "";
  }

  function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function write(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function norm(c) { return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  function cyrb53(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  function hashOf(code) { return cyrb53("cableperks:" + norm(code)); }
  function on() { return !!(st && st.h && st.until > Date.now()); }
  function isLife() { return !!(st && st.h && ((cfg.forever || []).indexOf(st.h) >= 0 || (st.life && on()))); }
  function daysLeft() { return on() ? Math.ceil((st.until - Date.now()) / DAY) : 0; }
  // ---- 2026-12-23 card subscriptions (Square payment links, renew until cancelled; moved from Stripe the same day).
  // scripts/perks_square.py writes perks.json "subs" {hash: until ms} (+ the hash in codes/codes90/codes365 for Roku) for
  // member codes derived from the email and phone the buyer gave at Square checkout (emailCode / phoneCode below);
  // "card" holds the plans and the sync heartbeat "ok". Card checkout shows only while ok is < 48 h old. Signed in, the
  // account email's code goes in LS_PEND until the sync lists it, then Cable+ turns on by itself.
  var LS_PEND = "cable_perks_pend", CODE_A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", JOIN = "https://watch.cable-tv.workers.dev/join", pollT = 0;
  function subsOf(h) { var s = cfg.subs; return s && typeof s === "object" && +s[h] > 0 ? +s[h] : 0; }
  function cardOn() { var c = cfg.card, t = c && c.ok ? Date.parse(c.ok) : 0; return !!(c && c.plans && c.plans.length && t > 0 && Date.now() - t < 48 * 36e5); }
  function cardEmail() { return (cfg.card && cfg.card.email) || (cfg.contact && cfg.contact.email) || "officialcable@protonmail.com"; }
  var CARDONLY = "Pay by card (Apple Pay and Google Pay too) or with PayPal. Cable+ unlocks automatically from your checkout, so Cash App and Venmo can't be used for Cable+.";
  var LATER = '<p>Card checkout isn\u2019t available right now. PayPal still works.</p><p class="pk-note">' + CARDONLY.replace("'", "&#39;") + '</p>';
  // ---- 2026-12-25 PayPal (Chase): international buyers' cards never reached Square, so every subscribe screen also offers
  // "Pay with PayPal - works worldwide" (checkout on /join?pay=paypal, worker cable-paypal, unlock like Square via perks.json
  // subs). Outside the US (Cloudflare country from cable-paypal /f, else the browser's region) PayPal comes first. TV: QR to /join.
  var PPAPI = "https://cable-paypal.cable-tv.workers.dev", PPCC = "", ppAsked = 0, US_CC = { US: 1, PR: 1, GU: 1, VI: 1, AS: 1, MP: 1, UM: 1 };
  function ppTrack(e) { // checkout funnel by country: the event name only, nothing personal
    var b = JSON.stringify({ e: e });
    try { if (navigator.sendBeacon && navigator.sendBeacon(PPAPI + "/f", new Blob([b], { type: "text/plain" }))) return; } catch (x) {}
    try { fetch(PPAPI + "/f", { method: "POST", body: b, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(function () {}); } catch (x) {}
  }
  function ppGuess() {
    var l = (navigator.languages && navigator.languages[0]) || navigator.language || "", m = /[-_]([A-Za-z]{2})\b/.exec(l);
    if (m) return m[1].toUpperCase();
    try { var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; if (/^America\/|^Pacific\/Honolulu|^US\//.test(tz)) return "US"; if (tz) return "ZZ"; } catch (e) {}
    return "US";
  }
  function ppIntl() { var o = /[?&]cc=([A-Za-z]{2})/.exec(location.search); return !US_CC[(o ? o[1] : PPCC || ppGuess()).toUpperCase()]; }
  function ppView() { // opening the subscribe screen: count it and learn the country once (re-draws if the answer changes the order)
    if (ppAsked) return ppTrack("app_view");
    ppAsked = 1; var was = ppIntl();
    try { fetch(PPAPI + "/f", { method: "POST", body: JSON.stringify({ e: "app_view" }), headers: { "Content-Type": "text/plain" } }).then(function (r) { return r.json(); }).then(function (j) {
      PPCC = String(j.cc || "").toUpperCase(); if (ppIntl() !== was && box && view === "card") render();
    }).catch(function () {}); } catch (e) {}
  }
  function ppBtn(sec) { return '<button type="button" class="pk-b pk-f pk-pp' + (sec ? ' sec' : '') + '" data-pk="paypal">Pay with <i><em>Pay</em><span>Pal</span></i> \u2014 works worldwide \ud83c\udf0d</button>'; }
  function renewTxt() { return "Renews automatically. To cancel, email " + cardEmail() + "."; }
  // 2026-12-25 card sale (Chase): perks.json card.promo {plan, price, per, tag, ends (ISO), ends_txt, url} swaps that plan's
  // price, wording and Square link until "ends", then the regular plan is back by itself. Checked on every render, so an
  // app left open flips at the cutoff with no reload or push. scripts/perks_square.py deletes the link + card.promo later.
  function promo() { var p = cfg.card && cfg.card.promo, e = p && Date.parse(p.ends || ""); return p && p.url && p.price && e > Date.now() ? p : null; }
  function cardPlans() {
    var pr = promo();
    return ((cfg.card && cfg.card.plans) || []).map(function (x) { return pr && x.id === pr.plan ? { id: x.id, label: x.label, list: x.list, price: pr.price, per: pr.per, url: pr.url, was: x.price, sale: 1 } : x; });
  }
  // 2027-01-01: promo.unit + promo.was -> "\ud83c\udf89 Label \u00b7 $40/yr, was <s>$55</s> \u00b7 ends Sun 11:59 PM ET" (older promos keep "Label: tag (ends)")
  function saleHTML() { var pr = promo(); if (!pr) return ''; var em = esc(pr.emoji || "\ud83c\udf84") + ' ';
    if (pr.unit && pr.was) return '<div class="pk-status pk-sale">' + em + '<b>' + esc(pr.label || "Sale") + '</b>' + (pr.ends_txt ? ' \u00b7 ' + esc(pr.ends_txt) : '') + '<br><b>' + esc(firstTxt(pr)) + '</b></div>';
    return '<div class="pk-status pk-sale">' + em + '<b>' + esc(pr.label || "Sale") + ':</b> ' + esc(pr.tag || (pr.price + " / " + pr.per)) + (pr.ends_txt ? ' (' + esc(pr.ends_txt) + ')' : '') + '</div>'; }
  // 2027-01-01 (Chase): say the sale plainly ("$40 for your first year, then renews at $55/yr") and warn that Square's
  // checkout may call the one-phase sale subscription "expires" (continue_sales() keeps it going at the regular price).
  // Both read card.promo, so they disappear with the sale.
  function firstTxt(pr) { return pr.price + " for your " + (pr.per || "first year") + ", then renews at " + pr.was + (pr.unit || ""); }
  function sqNote(pr) { return pr && pr.unit && pr.was ? '<p class="pk-note pk-sqnote">Heads up: Square\u2019s checkout page may say this subscription \u201cexpires.\u201d Cable+ continues at ' + esc(pr.was + pr.unit) + ' unless you cancel.</p>' : ''; }
  function planOf(id) { var r = null; cardPlans().forEach(function (p) { if (p.id === id) r = p; }); return r; }
  function newCode() {
    var b = new Uint8Array(12), s = "";
    try { (W.crypto || W.msCrypto).getRandomValues(b); } catch (e) { for (var j = 0; j < 12; j++) b[j] = Math.floor(Math.random() * 256); }
    for (var i = 0; i < 12; i++) s += CODE_A.charAt(b[i] % 32);
    return "CPS-" + s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
  }
  // Cable accounts (Supabase Auth; app.js keeps the session in localStorage "hvplus_session", TV signs in with the phone QR).
  // A card subscription is found by the email used at Square checkout: the account email's member code (emailCode) is
  // checked on every device signed in to the account, so they all unlock by themselves. The older account-id code
  // (cable-perks-acct:<id>) is still checked too.
  var SKEY = "hvplus_session", ACC = null, accRaw = null;
  function sess() { var x = read(SKEY), id = x && x.user && x.user.id; return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? x : null; }
  function jwtEmail(t) { try { var j = JSON.parse(atob(String(t).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); return j.email && j.email.indexOf("@") > 0 ? j.email : ""; } catch (e) { return ""; } }
  function codeFrom(seed) {
    var sub = W.crypto && W.crypto.subtle; if (!sub || !W.TextEncoder) return Promise.resolve("");
    return sub.digest("SHA-256", new TextEncoder().encode(seed)).then(function (buf) {
      var b = new Uint8Array(buf), x = ""; for (var i = 0; i < 12; i++) x += CODE_A.charAt(b[i] % 32);
      return "CPS-" + x.slice(0, 4) + "-" + x.slice(4, 8) + "-" + x.slice(8);
    }, function () { return ""; });
  }
  function normEmail(e) { e = String(e || "").trim().toLowerCase(); return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : ""; }
  function normPhone(p) { var d = String(p || "").replace(/\D/g, ""); if (d.length === 11 && d.charAt(0) === "1") d = d.slice(1); return d.length >= 10 ? d.slice(-10) : ""; }
  function emailCode(e) { e = normEmail(e); return e ? codeFrom("cable-perks-email:" + e) : Promise.resolve(""); }
  function phoneCode(p) { p = normPhone(p); return p ? codeFrom("cable-perks-phone:" + p) : Promise.resolve(""); }
  // "Already subscribed by card?": the email or phone typed here finds the Square subscription (scripts/perks_square.py)
  function cardFind(v) {
    v = String(v || "").trim();
    var isMail = v.indexOf("@") > 0;
    if (isMail ? !normEmail(v) : !normPhone(v)) return Promise.resolve("Type the email or phone number you used at checkout.");
    return (isMail ? emailCode(v) : phoneCode(v)).then(function (c) {
      if (!c) return "This device can't check that. Try another browser.";
      var h = hashOf(c), u = subsOf(h);
      if (!u) return "No active card subscription found for that " + (isMail ? "email" : "phone number") + " yet. It can take up to 15 minutes after you pay.";
      st = { h: h, until: u, at: Date.now(), sub: 1, code: c }; write(LS, st); write(LS_PEND, null);
      try { W.dispatchEvent(new CustomEvent("cable-perks", { detail: { on: true } })); } catch (e) {}
      return "";
    });
  }
  function acctRefresh() {
    var x = sess(); try { accRaw = localStorage.getItem(SKEY); } catch (e) {}
    if (!x) { ACC = null; return Promise.resolve(null); }
    var id = x.user.id.toLowerCase();
    if (ACC && ACC.id === id) return Promise.resolve(ACC);
    var em = x.user.email || jwtEmail(x.access_token);
    return Promise.all([codeFrom("cable-perks-acct:" + id), emailCode(em)]).then(function (r) {
      var c = r[0], ec = r[1];
      ACC = c ? { id: id, code: c, h: hashOf(c), ecode: ec, eh: ec ? hashOf(ec) : "", email: em, name: (x.user.user_metadata || {}).display_name || "" } : null;
      return ACC;
    });
  }
  function acctApply() {
    var sx = sess(); if (st && st.pts && (!sx || sx.user.id.toLowerCase() !== st.uid)) { st = {}; write(LS, null); } // Cable Points unlock: that account only
    var a = ACC, ue = a && a.eh ? subsOf(a.eh) : 0, ua = a ? subsOf(a.h) : 0, u = ue || ua, was = on();
    var mh = a ? (ue ? a.eh : a.h) : "", mc = a ? (ue ? a.ecode : a.code) : "";
    if (a && u) {
      if (st && st.pts && st.until > u && sx && st.uid === sx.user.id.toLowerCase()) { /* a longer Points / gift Cable+ runs on this account: keep it */ }
      else if (!(st && st.h === mh && st.until === u && st.acct)) {
        st = { h: mh, until: u, at: Date.now(), sub: 1, acct: 1, code: mc }; write(LS, st);
        try { W.dispatchEvent(new CustomEvent("cable-perks", { detail: { on: true } })); } catch (e) {}
        if (!was) toast("\u2714 Cable+ is on for your account. Thank you!", 4500);
      }
      var p = pend(); if (p && (p.code === a.code || p.code === a.ecode)) write(LS_PEND, null);
    } else if (st && st.acct && (!a || (st.h !== a.h && st.h !== a.eh))) { st = {}; write(LS, null); } // signed out or another account: off here
    if (box) render();
  }
  function acctCheck() { return acctRefresh().then(acctApply); }
  // 2026-12-24 Cable Points (play.js): redeeming points turns Cable+ on for the signed-in account until "until"; the worker
  // cable-play keeps the real ledger and play.js re-reads it on every start, so this follows the account to each device.
  // why = "rokubeta": the Roku Beta Project's 2 months of Cable+ (cable-play grant, 2026-12-24), same mechanism.
  // why = "founder": an owner-set founder (forever) grant on the account (2026-12-24): lifetime Cable+, shown as Cable+ Founder.
  function ptsSet(until, uid, why) {
    uid = String(uid || "").toLowerCase(); var was = on(), x = sess();
    if (until > Date.now() && uid && x && x.user.id.toLowerCase() === uid) {
      if (was && !st.pts && st.until >= until) return; // a longer membership already runs here
      if (st && st.pts && st.until === until && st.uid === uid && !st.life === (why !== "founder")) return;
      st = { h: "pts:" + uid.slice(0, 8), until: until, at: Date.now(), pts: 1, uid: uid }; if (why === "founder") st.life = 1; write(LS, st);
      try { W.dispatchEvent(new CustomEvent("cable-perks", { detail: { on: true } })); } catch (e) {}
      if (!was) toast(why === "founder" ? "\u2726 Cable+ Founder: lifetime Cable+ is on for your account. Thank you!" : why === "rokubeta" ? "\u2726 Cable+ is on: 2 months free with the Roku Beta Project. Thank you!" : "\u2726 Cable+ is on from your Cable Points.", 5000);
    } else if (st && st.pts && (!(until > Date.now()) || !x || x.user.id.toLowerCase() !== st.uid)) { st = {}; write(LS, null); }
    if (box) render();
  }
  setInterval(function () { var r = null; try { r = localStorage.getItem(SKEY); } catch (e) {} if (r !== accRaw) acctCheck(); }, 4000);
  function pend() { var p = read(LS_PEND); return p && p.code && Date.now() - (+p.at || 0) < 7 * DAY ? p : null; }
  function setPend(code, plan) { var p = { code: code, plan: plan, at: Date.now() }; write(LS_PEND, p); return p; }
  function pendCode(plan) { var p = pend(); return p ? (p.plan !== plan ? setPend(p.code, plan) : p).code : setPend(newCode(), plan).code; }
  function checkPend() {
    var p = pend(); clearTimeout(pollT);
    if (!p) return;
    if (subsOf(hashOf(p.code))) {
      write(LS_PEND, null);
      if (!unlock(p.code)) { toast("\u2714 Cable+ is on. Thank you!", 4500); if (box) render(); }
      return;
    }
    pollT = setTimeout(loadCfg, Date.now() - (+p.at || 0) < DAY ? 3e4 : 6e5); // keep checking while a payment may be on its way
  }
  function toast(msg, ms) {
    var t = D.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800);
  }
  function isTV() { return D.documentElement.classList.contains("tv"); }

  // ---- config (perks.json) ----
  function loadCfg() {
    return fetch("perks.json?" + Math.floor(Date.now() / 6e4), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j) return;
      for (var k in j) cfg[k] = j[k];
      // 2026-12-21 sales: perks.json "sale": {"price":"$5","was":"$10","until":"<ISO time>","label":"..."} changes the 31-day
      // price until that moment, then the regular price comes back on its own (no second push needed).
      var sl = cfg.sale;
      if (sl && sl.price && Date.now() < Date.parse(sl.until || "")) {
        cfg.price = sl.price;
        if (cfg.plans && cfg.plans[0]) { cfg.plans = cfg.plans.slice(); cfg.plans[0] = { price: sl.price + " (" + (sl.label || "sale") + ", was " + (sl.was || cfg.plans[0].price) + ")", label: cfg.plans[0].label }; }
      }
      if (st && st.h && !st.pts && ((termOf(st.h) < 0 && (cfg.forever || []).indexOf(st.h) < 0) || cfg.revoked.indexOf(st.h) >= 0)) { st = {}; write(LS, null); }
      if (ad && ad.h && (cfg.codes_ad || []).indexOf(ad.h) < 0 && (cfg.forever_ad || []).indexOf(ad.h) < 0 && (cfg.codes_ad || []).length) { ad = {}; write(LS_AD, null); }
      if (ad && ad.h && (cfg.revoked || []).indexOf(ad.h) >= 0) { ad = {}; write(LS_AD, null); }
      if (st && st.h && subsOf(st.h) && (st.until !== subsOf(st.h) || !st.sub)) { st.until = subsOf(st.h); st.sub = 1; write(LS, st); } // renewals move the end date
      checkPend();
      acctCheck();
      if (box) render();
    }).catch(function () {});
  }

  // 2026-12-19 plans: codes = 31 days, codes90 = 3 months (92 days), codes365 = 1 year (365 days)
  function termOf(h) {
    if ((cfg.codes || []).indexOf(h) >= 0) return 31;
    if ((cfg.codes90 || []).indexOf(h) >= 0) return 92;
    if ((cfg.codes365 || []).indexOf(h) >= 0) return 365;
    return -1;
  }
  function plansTxt() {
    var pr = promo();
    var pi = pr ? ["m", "q", "y"].indexOf(pr.plan || "m") : -1;
    return cfg.plans ? cfg.plans.map(function (x, i) { return pr && i === pi && cardOn() ? (pr.unit && pr.was ? pr.price + " for " + x.label + " (" + (pr.label || "sale") + ", was " + pr.was + ")" : pr.tag || (pr.price + " " + pr.per)) : x.price + " for " + x.label; }).join(" \u00b7 ") : cfg.price + " a month";
  }
  function unlock(code) {
    var h = hashOf(code);
    if (!norm(code)) return "Type your code first.";
    if (cfg.revoked.indexOf(h) >= 0) return "That code has been turned off.";
    var life = (cfg.forever || []).indexOf(h) >= 0;
    var term = termOf(h);
    if (!life && term < 0) return "That code didn't work. Check it and try again.";
    var keep = life ? 8.64e15 : st && st.h === h && st.until > Date.now() ? st.until : Date.now() + term * DAY;
    st = { h: h, until: keep, at: Date.now() };
    if (!life && subsOf(h)) { st.until = subsOf(h); st.sub = 1; st.code = norm(code).replace(/^(CPS)(\w{4})(\w{4})(\w{4})$/, "$1-$2-$3-$4"); }
    write(LS, st);
    try { W.dispatchEvent(new CustomEvent("cable-perks", { detail: { on: true } })); } catch (e) {}
    return "";
  }

  // ---- Build Your Own Channel ----
  function parseSrc(s) {
    s = String(s || "").trim(); var m;
    if (/\.m3u8(\?|$)/i.test(s) && /^https:\/\//i.test(s)) return { hls: [s] };
    if ((m = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(s)) || (m = /^((?:PL|UU|OL|FL|LL)[A-Za-z0-9_-]{10,})$/.exec(s)))
      return { web: "https://www.youtube.com/embed/videoseries?list=" + m[1] + "&autoplay=1&loop=1" };
    if ((m = /(?:channel\/)?(UC[A-Za-z0-9_-]{22})/.exec(s)))
      return { web: "https://www.youtube.com/embed/videoseries?list=UU" + m[1].slice(2) + "&autoplay=1&loop=1" };
    return null;
  }
  // My Channels: up to 3 slots (9999, 9998, 9997). Old single-object saves still load as slot 1.
  function owns() { var o = read(LS_OWN); if (!o) return []; return Array.isArray(o) ? o : [o]; }
  function own() { return owns()[0] || null; }
  function lineup() { return read(LS_LINE) || {}; }
  function addOwn(list, live) {
    try {
      if (!list || !list.push) return; LIST = list;
      list.forEach(function (c) { if (c._n0 == null) c._n0 = c.n; });
      if (!on()) return;
      owns().forEach(function (o, k) {
        if (!o || k > 2) return; var p = parseSrc(o.src); if (!p) return;
        var id = k ? "mychannel" + (k + 1) : "mychannel";
        for (var i = 0; i < list.length; i++) if (list[i].id === id) return;
        list.push({ n: 9999 - k, _n0: 9999 - k, id: id, name: String(o.name || "My Channel").slice(0, 28), call: "MINE", tag: "Your own 24/7 channel (Cable+)",
          g: ["My Channel"], sty: ["#fff", "#c8102e", "sans"], hls: p.hls || [], web: p.web || undefined, sched: "" });
      });
      // Pick Your Lineup: member's own channel numbers, guide sorted by them
      var L = lineup(), any = false;
      list.forEach(function (c) { if (L[c.id] != null) { c.n = +L[c.id]; any = true; } });
      if (any) { list.forEach(function (c, i) { c._i = i; }); list.sort(function (a, b) { return a.n - b.n || a._i - b._i; }); }
      mf(live);
    } catch (e) {}
  }
  // Members-First Premieres: an ov with "mfp" (unix time) plays early for members, ending before the public airing
  function mf(live) {
    try {
      if (!on() || !live || !live.ov || !live.ov.length || live.ov.some(function (x) { return x.mf; })) return;
      {
        var early = [];
        live.ov.forEach(function (o) {
          if (!o.mfp || o.mfp >= o.start) return;
          var c = {}; for (var k in o) c[k] = o[k];
          c.start = o.mfp; c.end = Math.min(o.mfp + (o.end - o.start), o.start); c.mf = 1;
          c.title = "MEMBERS-FIRST: " + o.title; delete c.countdown_from; delete c.mfp;
          delete o.countdown_from; early.push(c);
        });
        if (early.length) live.ov = early.concat(live.ov);
      }
    } catch (e) {}
  }
  function findN(n) { var r = null; (LIST || []).forEach(function (c) { if (!r && +c.n === +n) r = c; }); return r; }

  // ---- messages to Chase (votes, requests, support, donor wall) ----
  function contactUrl(subject, body) {
    var c = cfg.contact || {};
    if (c.email) return "mailto:" + c.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    if (c.url) return c.url;
    return "";
  }
  function memberTag() { return on() ? "Member code #" + st.h.slice(-6) : "Not a member yet"; }
  function send(subject, body, done) {
    var full = body + "\n\n(" + memberTag() + ")";
    var u = contactUrl("[Cable+] " + subject, full);
    if (!u) { toast("Messages to Cable open soon."); return; }
    if (isTV()) return showQR(u, subject);
    if (/^mailto:/.test(u)) location.href = u; else { try { W.open(u, "_blank"); } catch (e) { location.href = u; } }
    if (done) toast(done);
  }
  function qrLib(cb) {
    if (W.qrcode) return cb();
    var s = D.createElement("script"); s.src = "qrcode.js?v=1"; s.onload = cb; s.onerror = function () { toast("Couldn't load the QR code."); };
    D.head.appendChild(s);
  }
  function showQR(u, subject) {
    qrLib(function () {
      var q = W.qrcode(0, "L"); q.addData(u); q.make();
      view = "qr"; render('<h2>' + esc(subject) + '</h2><p>Scan with your phone to send it.</p><div class="pk-qr">' + q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) + '</div>' + backBtn());
    });
  }


  // ---- TV on-screen keyboard + type-on-phone (2026-12-13). Fire TV's WebView won't raise its own keyboard from the remote. ----
  var KB = null, KROWS = [["1","2","3","4","5","6","7","8","9","0"],["Q","W","E","R","T","Y","U","I","O","P"],["A","S","D","F","G","H","J","K","L","-"],["Z","X","C","V","B","N","M",".","@","/",":"],["abc","Space","\u232b","Clear","\ud83d\udcf1 Phone","Done"]];
  var TYPAL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function kbOpen(inp) {
    kbStopPhone(); KB = { el: inp, r: 1, c: 0, low: false, es: null };
    kbDraw();
  }
  function kbDraw(extra) {
    if (!KB || !box) return; var host = box.querySelector(".pk-kb");
    if (!host) { host = D.createElement("div"); host.className = "pk-kb"; KB.el.closest("label").insertAdjacentElement("afterend", host); }
    KB.el.classList.add("pk-typing");
    host.innerHTML = extra || KROWS.map(function (row, r) {
      return '<div class="pk-kr">' + row.map(function (k, c) {
        var t = (k.length === 1 && KB.low) ? k.toLowerCase() : (k === "abc" && KB.low ? "ABC" : k);
        return '<span class="pk-k' + (k.length > 1 ? ' w' : '') + (r === KB.r && c === KB.c ? ' on' : '') + '" data-r="' + r + '" data-c="' + c + '">' + esc(t) + '</span>';
      }).join("") + '</div>';
    }).join("");
    [].forEach.call(host.querySelectorAll(".pk-k"), function (s) { s.onclick = function () { KB.r = +s.dataset.r; KB.c = +s.dataset.c; kbPress(); }; });
    try { host.scrollIntoView({ block: "nearest" }); } catch (e) {}
  }
  function kbClose() {
    kbStopPhone(); if (!KB) return; var h = box && box.querySelector(".pk-kb"); if (h) h.parentNode.removeChild(h);
    KB.el.classList.remove("pk-typing"); KB = null; focus();
  }
  function kbPress() {
    var k = KROWS[KB.r][KB.c], el = KB.el;
    if (k === "Done") { fi = items().indexOf(el) + 1; return kbClose(); }
    if (k === "abc") { KB.low = !KB.low; return kbDraw(); }
    if (k === "\ud83d\udcf1 Phone") return kbPhone();
    if (k === "\u232b") el.value = el.value.slice(0, -1);
    else if (k === "Clear") el.value = "";
    else if (k === "Space") el.value += " ";
    else el.value += KB.low ? k.toLowerCase() : k;
  }
  function kbMove(dr, dc) {
    if (dr) { KB.r = (KB.r + dr + KROWS.length) % KROWS.length; KB.c = Math.min(KB.c, KROWS[KB.r].length - 1); }
    if (dc) KB.c = (KB.c + dc + KROWS[KB.r].length) % KROWS[KB.r].length;
    kbDraw();
  }
  function kbStopPhone() { if (KB && KB.es) { try { KB.es.close(); } catch (e) {} KB.es = null; } if (KB) KB.phone = false; }
  function kbPhone() {
    if (!W.WebSocket || !W.TextEncoder || !W.TextDecoder) { toast("This TV can't do phone typing. Use the keyboard."); return; }
    var r = new Uint8Array(6), code = "", i; (W.crypto || W.msCrypto).getRandomValues(r);
    for (i = 0; i < 6; i++) code += TYPAL.charAt(r[i] % TYPAL.length);
    var topic = "cable-typ/" + cyrb53("cabletype:" + code), url = location.origin + location.pathname.replace(/[^\/]*$/, "") + "link/type.html#" + code; /* 2026-12-24: was /cable/link/ */
    KB.phone = true;
    qrLib(function () {
      if (!KB) return; var q = W.qrcode(0, "M"); q.addData(url); q.make();
      kbDraw('<div class="pk-ph"><div class="pk-qr sm">' + q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) + '</div><div><p><b>Scan with your phone</b>, or go to <b>' + esc(location.host + location.pathname.replace(/[^\/]*$/, "")) + 'link/type.html</b> and enter</p><div class="pk-code">' + code + '</div><p>Type it on your phone and tap Send. Press Back to use the keyboard.</p></div></div>');
      var enc = new TextEncoder(), dec = new TextDecoder(), sockets = [];
      function cat(a) { var n = 0, j; for (j = 0; j < a.length; j++) n += a[j].length; var o = new Uint8Array(n), p = 0; for (j = 0; j < a.length; j++) { o.set(a[j], p); p += a[j].length; } return o; }
      function eStr(s) { var b = enc.encode(s), o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
      function eLen(n) { var o = []; do { var d = n & 127; n >>= 7; if (n) d |= 128; o.push(d); } while (n); return new Uint8Array(o); }
      function pkt(t, p) { return cat([new Uint8Array([t]), eLen(p.length), p]); }
      ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"].forEach(function (u) {
        try {
          var ws = new WebSocket(u, ["mqtt"]), buf = new Uint8Array(0); ws.binaryType = "arraybuffer"; sockets.push(ws);
          ws.onopen = function () { ws.send(pkt(0x10, cat([eStr("MQTT"), new Uint8Array([4, 2, 0, 30]), eStr("cblpt-" + Math.random().toString(36).slice(2, 12))]))); };
          ws.onmessage = function (ev) {
            buf = cat([buf, new Uint8Array(ev.data)]);
            while (buf.length >= 2) {
              var idx = 1, mult = 1, len = 0, b;
              do { if (idx >= buf.length) return; b = buf[idx++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
              if (buf.length < idx + len) return;
              var fr = buf.subarray(0, idx + len); buf = buf.subarray(idx + len);
              var ft = fr[0] & 0xF0;
              if (ft === 0x20 && fr[3] === 0) ws.send(pkt(0x82, cat([new Uint8Array([0, 1]), eStr(topic), new Uint8Array([0])])));
              else if (ft === 0x30) {
                var k = 1, x; do { x = fr[k++]; } while (x & 128);
                var tl = (fr[k] << 8) | fr[k + 1]; k += 2 + tl; if (fr[0] & 6) k += 2;
                try { var m = JSON.parse(dec.decode(fr.subarray(k))); if (!KB || m.t !== "txt") return; KB.el.value = String(m.v || "").slice(0, 300); toast("\u2714 Got it from your phone."); fi = items().indexOf(KB.el) + 1; kbClose(); } catch (e) {}
              }
            }
          };
        } catch (e) {}
      });
      KB.es = { close: function () { sockets.forEach(function (w) { try { w.close(); } catch (e) {} }); } };
    });
  }

  // ---- UI ----
  function backBtn() { return '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="home">\u25c0 Back</button></div>'; }
  var PERKS = [
    ["\ud83d\udcac", "Cable+ Lounge", "Live chat and reactions on every channel, with specials highlighted: SmackDown, premieres and more. Cable+ members post; everyone can read", 1],
    ["\ud83c\udfc5", "Badges & Streaks", "Earn badges for watch streaks, finishing a series, catching specials live, hosting a party, Night Owl and more. Your top badges show on the Donors tab", 1],
    ["\ud83c\udfa8", "Member themes", "Liquid Glass, iRed XR, Cableflix, Cable-ubi, Home for the Holidays, Cable City VI, CableStation 2, Cable Boy COLOR and Cable and the Sorcerer's Theme"],
    ["\ud83d\udcfa", "6 at once", "Multiview with six pictures"],
    ["\u23ee", "Start Over", "Restart a show that's already on"],
    ["\ud83e\udd13", "Cable Geeks", "Stats for nerds: source, resolution, bitrate, buffer, dropped frames, plus Report problem"],
    ["\ud83c\udf81", "Cable Wrapped", "Your own recap: top channels, shows, hours watched, longest binge (fills in as you watch)"],
    ["\ud83c\udf89", "Watch Party", "Start a party with a share code: synced channel, live chat and reactions (friends join free)"],
    ["\u23ea", "Catch Up TV", "Replay anything from the last 24 hours on Cable-programmed channels"],
    ["\u23f8", "Pause & Rewind Live", "Pause, back 30 s, forward 30 s and Back to Live on Cable-programmed channels"],
    ["\ud83d\udd00", "Channel types", "Show only Cable-programmed channels or only live channels in the guide"],
    ["\u2b50", "3 of your own 24/7 channels", "Built from your playlists or streams"],
    ["\ud83d\udd22", "Pick Your Lineup", "Your own channel numbers and guide order"],
    ["\ud83c\udfa8", "Make Your Own theme", "Pick your colors and font"],
    ["\ud83c\udf9f", "Members-First Premieres", "New specials early, before everyone else"],
    ["\ud83d\uddf3", "Vote", "Pick the next ideas and channels"],
    ["\ud83c\udfac", "Request a program", "Ask for something to air this month"],
    ["\ud83d\ude80", "Front-of-the-line support", ""],
    ["\ud83d\udc4b", "Welcome screen", "Cable greets you by name every time it opens"],
    ["\ud83d\ude4c", "Your name on the Donors tab", "Name and/or X username"]
  ];
  // perks.json "new_perks": [[icon, name, description], ...] adds NEW perks without a code change (shown first, tagged NEW)
  function perkList() {
    var extra = [], have = {}; PERKS.forEach(function (p) { have[p[1]] = 1; });
    (cfg.new_perks || []).forEach(function (p) { if (p && p[1] && !have[p[1]]) extra.push([esc(p[0] || "\u2728"), esc(p[1]), esc(p[2] || ""), 1]); });
    return extra.concat(PERKS);
  }
  // Badges & Streaks (badges.js): the member's top badges beside their name; perks.json donors can also list "badges": ["streak7", ...]
  function bdg(ids) { var B = W.CABLE_BADGES; return B && ids && ids.length ? '<span class="pk-bdg">' + B.icons(ids) + '</span>' : ""; }
  function homeHTML() {
    var d = cfg.donors || [], B = W.CABLE_BADGES, mine = on() && B ? B.top(3) : [], me = String(read(LS_NAME) || "").toLowerCase().trim(), hit = false;
    var wall = d.length ? d.map(function (x) {
      var nm = typeof x === "string" ? x : (x.name || "");
      var xu = typeof x === "string" ? "" : (x.x || "");
      if (xu && xu.charAt(0) !== "@") xu = "@" + xu;
      var isMe = mine.length && me && (nm.toLowerCase() === me || xu.toLowerCase() === (me.charAt(0) === "@" ? me : "@" + me));
      if (isMe) hit = true;
      var ids = isMe ? mine : (typeof x === "object" && x.badges) || [];
      return '<div class="pk-donor' + (isMe ? ' me' : '') + '"><b>' + esc(nm || xu) + bdg(ids) + '</b>' + (nm && xu ? '<span>' + esc(xu) + '</span>' : '') + '</div>';
    }).join("") : '<div class="pk-empty">Be the first name on the wall.</div>';
    if (mine.length && !hit) wall = '<div class="pk-donor me"><b>' + esc(read(LS_NAME) || "You") + bdg(mine) + '</b><span>You \u00b7 Cable+ member</span></div>' + (d.length ? wall : "");
    var pd = !on() && pend();
    var status = pd ? '<div class="pk-status">\u23f3 Waiting for your card payment \u00b7 turns on by itself</div>' : on() && st.sub ? '<div class="pk-status on">\u2714 Cable+ member \u00b7 ' + (st.acct ? 'on your account' : 'card subscription') + '</div>' : on()
      ? (isLife() ? '<div class="pk-status on">\u2714 Cable+ Founder \u00b7 Lifetime access</div>' : '<div class="pk-status on">\u2714 Cable+ member \u00b7 ' + daysLeft() + ' day' + (daysLeft() === 1 ? "" : "s") + ' left</div>')
      : '<div class="pk-status">' + esc(plansTxt()) + ' unlocks everything below</div>';
    var acts = on()
      ? '<div class="pk-row">' +
          '<button type="button" class="pk-b pk-f pri" data-pk="lounge">\ud83d\udcac Lounge</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="badges">\ud83c\udfc5 Badges</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="mych">\u2b50 My Channels</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="lineup">\ud83d\udd22 My Lineup</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="mytheme">\ud83c\udfa8 My Theme</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="welcome">\ud83d\udc4b Welcome</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="wrapped">\ud83c\udf81 Wrapped</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="vote">\ud83d\uddf3 Vote</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="req">\ud83c\udfac Request</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="sup">\ud83d\ude80 Support</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="wall">\ud83d\ude4c Add my name</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 Code</button>' +
        '</div>' + (st.sub ? '<p class="pk-note">' + (st.acct ? 'On your Cable account: it unlocks on every device you sign in to. Roku code: <b>' + esc(st.code) + '</b>. ' : st.code ? 'Your member code: <b>' + esc(st.code) + '</b> (this device has it; enter it on Roku or another device). ' : '') + esc(renewTxt()) + '</p>' : '')
      : cardOn()
      ? '<div class="pk-row">' +
          '<button type="button" class="pk-b pk-f pri" data-pk="card">\ud83d\udcb3 Subscribe (card or PayPal)</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 Enter code</button>' +
        '</div><p class="pk-note">' + esc(CARDONLY) + ' ' + esc(renewTxt()) + '</p>'
      : '<div class="pk-row">' + ppBtn() +
          '<button type="button" class="pk-b pk-f pri" data-pk="unlock">\ud83d\udd11 Enter code</button>' +
          '<button type="button" class="pk-b pk-f" data-pk="join">\ud83d\udcb3 How to join</button>' +
        '</div>';
    return '<div class="pk-hd"><div><h2>Donors</h2><p>Thank you to everyone keeping Cable on the air.</p></div>' +
      '<button type="button" class="pk-b pk-f" data-pk="close">Done</button></div>' +
      '<div class="pk-cols"><div class="pk-wall">' + wall + '</div>' +
      '<div class="pk-side"><h3 class="pk-brand"><img src="cableplus-logo.png" alt="Cable+" width="960" height="257"></h3>' + status +
      '<ul class="pk-list">' + perkList().map(function (p) { return '<li' + (p[3] ? ' class="new"' : '') + '><i>' + p[0] + '</i><span><b>' + p[1] + (p[3] ? ' <em class="pk-new">NEW</em>' : '') + '</b>' + (p[2] ? '<small>' + p[2] + '</small>' : '') + '</span></li>'; }).join("") + '</ul>' +
      acts + '</div></div>';
  }
  function cardHTML() {
    var pl = cardPlans(), p = pend();
    var world = ppIntl();
    if (!cardOn()) return '<h2>Subscribe to Cable+</h2>' + LATER + '<div class="pk-row">' + ppBtn() + '</div>' + backBtn();
    return '<h2>Subscribe to Cable+</h2><p>Pick a plan. You\u2019re charged now and again each period, so it renews by itself. ' +
      (isTV() ? 'You pay on your phone: card (secure checkout by Square) or PayPal.' : 'Card (secure checkout by Square, Apple Pay, Google Pay) or PayPal.') + '</p>' +
      (world ? '<div class="pk-status pk-intl">\ud83c\udf0d <b>Outside the US? PayPal is the easiest way to pay.</b> Prices are in US dollars; PayPal shows your currency.</div><div class="pk-row">' + ppBtn() + '</div>' : '') + saleHTML() +
      (p ? '<div class="pk-status">\u23f3 No confirmed card payment yet. If you just paid, Cable+ turns on automatically within 15 minutes. If you didn\u2019t finish checking out, pick a plan below or clear this notice.</div>' : '') +
      (ACC ? '<p class="pk-note">\u2714 Signed in' + (ACC.email ? ' as <b>' + esc(ACC.email) + '</b>. Use that same email at checkout and your membership unlocks on every device you sign in to.' : ACC.name ? ' as <b>' + esc(ACC.name) + '</b>. After you pay, enter the email you used at checkout under \u201cAlready subscribed\u201d.' : '.') + '</p>'
        : '<p class="pk-note">Sign in to your Cable account first and use the same email at checkout: your membership then unlocks on every device you sign in to (TV: sign in with your phone). Not signed in? After you pay, enter the email or phone you used at checkout under \u201cAlready subscribed\u201d.</p>' +
          '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="acct">\ud83d\udc64 Sign in / Create account</button></div>') +
      (world ? '<p class="pk-note">\ud83d\udcb3 Or pay by card:</p>' : '') +
      '<div class="pk-row pk-plans">' + pl.map(function (x, i) {
        return '<button type="button" class="pk-b pk-f' + (i || world ? '' : ' pri') + '" data-pk="buy" data-plan="' + esc(x.id) + '"><b>' + esc(x.price) + '</b>' + (x.sale && x.was ? ' <s>' + esc(x.was) + '</s>' : '') + ' / ' + esc(x.per) + '</button>';
      }).join("") + '</div>' + sqNote(promo()) + (world ? '' : '<div class="pk-row">' + ppBtn(1) + '</div>') +
      '<p class="pk-note">' + esc(CARDONLY) + ' ' + esc(renewTxt()) + '</p>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="cardfind">\u2714 Already subscribed</button>' +
      (p ? '<button type="button" class="pk-b pk-f" data-pk="unpend">Clear waiting payment</button>' : '') + '</div>' + backBtn();
  }
  function acctScreen() { close(); setTimeout(function () { var C = W.CABLE; if (C && C.openOD && C.screens && C.screens.accountScreen) C.openOD(C.screens.accountScreen()); else toast("Sign in from Settings \u203a Account."); }, 60); }
  function buy(id) {
    var pl = planOf(id); if (!pl || !cardOn()) return toast("Card checkout isn't available right now.");
    if (sess() && (!ACC || ACC.id !== sess().user.id.toLowerCase())) return acctRefresh().then(function () { buy(id); });
    var a = ACC;
    ppTrack("app_click_sq");
    if (a && a.ecode) setPend(a.ecode, pl.id);
    if (isTV()) {
      var u = pl.url; // the plan's Square payment link
      checkPend();
      return qrLib(function () {
        var q = W.qrcode(0, "M"); q.addData(u); q.make();
        view = "cardqr";
        render('<h2>' + esc(pl.price) + ' / ' + esc(pl.per) + ' \u00b7 scan to subscribe</h2><div class="pk-ph"><div class="pk-qr sm">' + q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) + '</div>' +
          '<div><p>Scan with your phone camera to pay by card (secure card checkout by Square).</p>' +
          (a && a.email ? '<p>Use <b>' + esc(a.email) + '</b> at checkout and this TV turns on Cable+ by itself a few minutes after you pay.</p>'
            : '<p>After you pay, choose \u201cAlready subscribed\u201d here and enter the email or phone you used at checkout, or the member code shown on your phone.</p>') +
          '</div></div>' + (pl.sale && promo() && promo().unit ? '<p class="pk-note"><b>' + esc(firstTxt(promo())) + '</b></p>' + sqNote(promo()) : '') + '<p class="pk-note">' + esc(renewTxt()) + '</p>' +
          '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="cardfind">\u2714 Already subscribed</button><button type="button" class="pk-b pk-f" data-pk="card">\u25c0 Plans</button></div>');
      });
    }
    location.href = pl.url;
  }
  function joinHTML() {
    return '<h2>Join Cable+</h2><p>' + esc(CARDONLY) + '</p>' +
      (cardOn() ? saleHTML() + '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="card">\ud83d\udcb3 Subscribe: card or PayPal (renews automatically)</button></div><p class="pk-note">' + esc(renewTxt()) + '</p>'
        : '<p>Card checkout isn\u2019t available right now. PayPal still works.</p><div class="pk-row">' + ppBtn() + '</div>') +
      '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 I have a code</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="cash">\ud83d\udcb5 Tip Cable</button></div>' +
      '<p class="pk-note">Tips on Cash App or Venmo are thank-yous only: they don\u2019t unlock Cable+ and no code is sent.</p>' + backBtn();
  }
  function formHTML(title, sub, fields, act, label) {
    return '<h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') +
      fields.map(function (f) {
        return '<label class="pk-l">' + f[1] + (f[2] === "area"
          ? '<textarea class="pk-in pk-f" rows="3" data-fld="' + f[0] + '" placeholder="' + esc(f[3] || "") + '">' + esc(f[4] || "") + '</textarea>'
          : '<input class="pk-in pk-f" data-fld="' + f[0] + '" placeholder="' + esc(f[3] || "") + '" value="' + esc(f[4] || "") + '" autocomplete="off" autocapitalize="' + (f[0] === "code" ? "characters" : f[0] === "em" ? "none" : "words") + '"' + (f[0] === "em" ? ' inputmode="email" spellcheck="false"' : '') + '>') + '</label>';
      }).join("") + '<div class="pk-msg" aria-live="polite"></div>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="' + act + '">' + label + '</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="home">\u25c0 Back</button></div>';
  }
  function voteHTML() {
    var p = cfg.polls || [], mine = read(LS_VOTE) || {};
    if (!p.length) return '<h2>Vote</h2><p>No votes open right now. Check back soon.</p>' + backBtn();
    return '<h2>Vote</h2>' + p.map(function (q, qi) {
      return '<div class="pk-poll"><h3>' + esc(q.q) + '</h3><div class="pk-row">' + (q.opts || []).map(function (o, oi) {
        var sel = mine[q.id] === o ? " on" : "";
        return '<button type="button" class="pk-b pk-f' + sel + '" data-pk="pick" data-q="' + qi + '" data-o="' + oi + '">' + esc(o) + '</button>';
      }).join("") + '</div></div>';
    }).join("") + backBtn();
  }
  function mychHTML() {
    var a = owns();
    return '<h2>My Channels</h2><p>Up to three 24/7 channels of your own, on 9999, 9998 and 9997.</p><div class="pk-row" style="flex-direction:column">' +
      [0, 1, 2].map(function (k) { var o = a[k];
        return '<button type="button" class="pk-b pk-f' + (k ? '' : ' pri') + '" data-pk="slot" data-s="' + k + '">' + (9999 - k) + ' \u00b7 ' + (o && o.src ? esc(o.name || "My Channel") : "Empty \u2013 set it up") + '</button>';
      }).join("") + '</div>' + backBtn();
  }
  function lineupHTML() {
    var L = lineup(), ids = Object.keys(L);
    var rows = ids.map(function (id) {
      var c = null; (LIST || []).forEach(function (x) { if (x.id === id) c = x; });
      return c ? '<button type="button" class="pk-b pk-f" data-pk="unline" data-id="' + esc(id) + '">' + esc(c.name) + ': ' + c._n0 + ' \u2192 ' + L[id] + ' \u00b7 Undo</button>' : "";
    }).join("");
    return formHTML("Pick Your Lineup", "Give any channel your own number. The guide reorders to match. If the new number is taken, the two channels swap.",
      [["from", "Channel number now", "", "e.g. 79"], ["to", "New number", "", "e.g. 2"]], "setline", "Save number") +
      (rows ? '<div class="pk-row" style="flex-direction:column">' + rows + '<button type="button" class="pk-b pk-f" data-pk="resetline">Reset to the normal lineup</button></div>' : "");
  }
  function lockedHTML(what) {
    return '<h2>' + esc(what) + '</h2><p>This is part of Cable+.</p>' +
      '<div class="pk-row"><button type="button" class="pk-b pk-f pri" data-pk="card">\ud83d\udcb3 Subscribe (card or PayPal)</button><button type="button" class="pk-b pk-f" data-pk="unlock">\ud83d\udd11 Enter code</button>' +
      '<button type="button" class="pk-b pk-f" data-pk="join">\ud83d\udcb3 How to join</button></div>' + backBtn();
  }
  function viewHTML(v) {
    var o = owns()[SLOT] || {};
    var memberOnly = { welcome: 1, lineup: 1, slot: 1, mych: 1, vote: 1, req: 1, sup: 1, wall: 1 };
    if (memberOnly[v] && !on()) return lockedHTML("Cable+");
    switch (v) {
      case "join": return joinHTML();
      case "card": ppView(); return cardHTML();
      case "cardfind": return formHTML("Already subscribed?", "Enter the email or phone number you used at checkout (your PayPal email if you paid with PayPal). Cable+ turns on here, and you get a member code for Roku or other devices.", [["em", "Email or phone", "", "you@example.com"]], "docardfind", "Find my subscription");
      case "unlock": return formHTML("Enter your Cable+ code", "", [["code", "Code", "", "CP-XXXX-XXXX or CPS-XXXX-XXXX-XXXX"]], "dounlock", "Unlock");
      case "adunlock": return formHTML("Cable After Dark \u00b7 18+", "Channel 900 is a $3 add-on for 31 days, and anyone can get it (no Cable+ membership needed). Send $3 to Cash App " + esc(cfg.cashtag) + (cfg.venmo ? " or Venmo " + esc(cfg.venmo) : "") + " with the note \u201cAfter Dark\u201d, and you'll get an AD- code. Enter it here, then confirm you're 18 or older.", [["code", "After Dark code", "", "AD-XXXX-XXXX"]], "doadunlock", "Unlock After Dark");
      case "mych": return mychHTML();
      case "lineup": return lineupHTML();
      case "slot": return formHTML("My Channel " + (SLOT + 1), "Paste a playlist link, a channel link, or an https .m3u8 stream. It plays 24/7 on channel " + (9999 - SLOT) + ".",
        [["name", "Channel name", "", "My Channel", o.name || ""], ["src", "Playlist, channel or stream link", "", "Playlist / channel link or https://\u2026m3u8", o.src || ""]], "saveown", "Save channel") +
        '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="mybug">\ud83c\udfa8 Logo &amp; corner bug</button>' + (o.src ? '<button type="button" class="pk-b pk-f" data-pk="delown">Remove this channel</button>' : "") + '</div>';
      case "welcome": return formHTML("Your welcome screen", "Each time Cable opens, it says hi to you by name.", [["nm", "Your name", "", "First name or nickname", read(LS_NAME) || ""]], "savename", "Save name");
      case "vote": return voteHTML();
      case "req": return formHTML("Request a program", "Tell us what you want to see on Cable this month.", [["show", "Program", "", "Show, movie, event or match"], ["when", "When you'd like it (optional)", "", "Any night this month"]], "sendreq", "Send request");
      case "sup": return formHTML("Front-of-the-line support", "Members go to the top of the list.", [["issue", "What's going on?", "area", "Channel number, device, and what you see"]], "sendsup", "Send");
      case "wall": return formHTML("Add your name to the Donors tab", "Use your name, your X username, or both.", [["nm", "Name", "", "Your name"], ["xu", "X username", "", "@username"]], "sendwall", "Send");
    }
    return homeHTML();
  }

  function render(html) {
    if (!box) return;
    if (KB) { kbStopPhone(); KB = null; }
    box.querySelector(".pk-box").innerHTML = html || viewHTML(view);
    box.querySelector(".pk-box").className = "pk-box v-" + view;
    fi = 0; focus();
  }
  function items() { return box ? [].slice.call(box.querySelectorAll(".pk-f")) : []; }
  function focus() {
    var a = items(); if (!a.length) return;
    fi = Math.max(0, Math.min(fi, a.length - 1));
    a.forEach(function (el, i) { el.classList.toggle("focus", i === fi); });
    var el = a[fi];
    if (!/INPUT|TEXTAREA/.test(el.tagName) || !isTV()) { try { el.focus({ preventScroll: false }); } catch (e) { el.focus(); } }
    try { el.scrollIntoView({ block: "nearest" }); } catch (e) {}
  }
  function msg(t) { var m = box && box.querySelector(".pk-msg"); if (m) m.textContent = t; }
  function val(k) { var el = box && box.querySelector('[data-fld="' + k + '"]'); return el ? el.value.trim() : ""; }
  function go(v) { view = v; render(); }

  function act(a, el) {
    switch (a) {
      case "close": return close();
      case "wrapped": close(); if (W.CABLE_WRAPPED) setTimeout(W.CABLE_WRAPPED.open, 50); return;
      case "lounge": close(); if (W.CABLE_LOUNGE) setTimeout(W.CABLE_LOUNGE.open, 50); else toast("The Cable+ Lounge is still loading. Try again in a moment."); return;
      case "badges": close(); if (W.CABLE_BADGES) setTimeout(W.CABLE_BADGES.open, 50); else toast("Badges are still loading. Try again in a moment."); return;
      case "mytheme": close(); if (W.CABLE_THEME && W.CABLE_THEME.customize) setTimeout(W.CABLE_THEME.customize, 50); return;
      case "slot": SLOT = Math.max(0, Math.min(2, +(el && el.dataset.s) || 0)); return go("slot");
      case "mybug": close(); if (W.CableMyBug) { var mbS = SLOT; setTimeout(function () { W.CableMyBug.open(mbS); }, 50); } return;
      case "setline":
        var f = val("from").replace(/\D/g, ""), t = val("to").replace(/\D/g, "");
        if (!f || !t) return msg("Type both numbers.");
        var c1 = findN(f); if (!c1) return msg("There's no channel " + f + ".");
        if (+t < 1 || +t > 99999) return msg("Pick a number from 1 to 99999.");
        var Ln = lineup(), c2 = findN(t);
        Ln[c1.id] = +t; if (c2 && c2 !== c1) Ln[c2.id] = +f;
        [c1, c2].forEach(function (c) { if (c && Ln[c.id] === c._n0) delete Ln[c.id]; });
        write(LS_LINE, Ln);
        toast(c1.name + " is now channel " + t + (c2 && c2 !== c1 ? "; " + c2.name + " moved to " + f : "") + ".", 3000);
        return setTimeout(function () { location.reload(); }, 1200);
      case "unline": var Lu = lineup(); delete Lu[el.dataset.id]; write(LS_LINE, Lu); toast("Undone."); return setTimeout(function () { location.reload(); }, 900);
      case "resetline": write(LS_LINE, null); toast("Back to the normal lineup."); return setTimeout(function () { location.reload(); }, 900);
      case "buy": return buy(el && el.dataset.plan);
      case "paypal":
        ppTrack("app_click_pp");
        if (isTV()) return qrLib(function () {
          var u = JOIN + "?pay=paypal" + (ACC && ACC.eh ? "&a=" + ACC.eh : ""), qq = W.qrcode(0, "M"); qq.addData(u); qq.make(); view = "cardqr"; ppTrack("tv_qr");
          render('<h2>Pay with PayPal \u00b7 works worldwide \ud83c\udf0d</h2><div class="pk-ph"><div class="pk-qr sm">' + qq.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) + '</div>' +
            '<div><p>Scan with your phone camera to pay with PayPal (PayPal checkout can\u2019t run with a TV remote). Or go to <b>watch.cable-tv.workers.dev/join</b>.</p>' +
            (ACC && ACC.email ? '<p>This code is linked to <b>' + esc(ACC.email) + '</b>: pay on your phone and this TV turns on Cable+ by itself a few minutes later, whatever email your PayPal uses.</p>'
              : '<p>After you pay, choose \u201cAlready subscribed\u201d here and enter your PayPal email, or the member code shown on your phone.</p>') +
            '</div></div><p class="pk-note">Renews automatically. Cancel anytime in PayPal.</p>' +
            '<div class="pk-row"><button type="button" class="pk-b pk-f" data-pk="cardfind">\u2714 Already subscribed</button><button type="button" class="pk-b pk-f" data-pk="card">\u25c0 Plans</button></div>');
        });
        location.href = JOIN + "?pay=paypal"; return;
      case "acct": return acctScreen();
      case "cardfind": return go("cardfind");
      case "docardfind": msg("Checking\u2026"); return cardFind(val("em")).then(function (e2) { if (e2) return msg(e2); toast("\u2714 Cable+ is on. Thank you!", 4000); go("home"); });
      case "unpend": write(LS_PEND, null); clearTimeout(pollT); toast("Cleared."); return go("card");
      case "welcome": case "lineup": case "home": case "join": case "card": case "unlock": case "mych": case "vote": case "req": case "sup": case "wall": return go(a);
      case "cash": if (W.HKDonate) { if (isTV()) W.HKDonate.open(); else W.HKDonate.go(); } return;
      case "doadunlock": var ea = adUnlock(val("code")); if (ea) return msg(ea); toast("\u2714 Cable After Dark unlocked for 31 days. Tune to 900.", 4000); close(); return;
      case "dounlock": var e = unlock(val("code")); if (e) return msg(e); if (pend() && hashOf(pend().code) === st.h) write(LS_PEND, null); toast("\u2714 Cable+ unlocked. Thank you!", 3500); return go(read(LS_NAME) ? "home" : "welcome");
      case "savename":
        var wn = val("nm").replace(/\s+/g, " ").slice(0, 24); write(LS_NAME, wn || null);
        toast(wn ? "\ud83d\udc4b Saved. See you next time, " + wn + "!" : "Name cleared.", 3000); close(); if (wn) setTimeout(function () { welcome(true); }, 300); return;
      case "saveown":
        var src = val("src"), nm = val("name") || "My Channel";
        if (!parseSrc(src)) return msg("That link won't work. Use a playlist link, a channel link, or an https .m3u8 stream.");
        var all = owns(); all[SLOT] = { name: nm.slice(0, 28), src: src, at: Date.now() };
        for (var z = 0; z < 3; z++) if (!all[z]) all[z] = null;
        write(LS_OWN, all.slice(0, 3));
        toast("Saved. Channel " + (9999 - SLOT) + " is loading\u2026", 2500); return setTimeout(function () { location.reload(); }, 900);
      case "delown": var al = owns(); al[SLOT] = null; write(LS_OWN, al.some(Boolean) ? al : null); toast("Your channel was removed."); return setTimeout(function () { location.reload(); }, 900);
      case "pick":
        var q = cfg.polls[+el.dataset.q], o = q && q.opts[+el.dataset.o]; if (!q) return;
        var mine = read(LS_VOTE) || {}; mine[q.id] = o; write(LS_VOTE, mine);
        return send("Vote: " + q.q, "My vote: " + o, "Vote sent. Thanks!");
      case "sendreq": if (!val("show")) return msg("Tell us the program first.");
        return send("Program request", "Please air: " + val("show") + (val("when") ? "\nWhen: " + val("when") : ""), "Request sent.");
      case "sendsup": if (!val("issue")) return msg("Tell us what's going on first.");
        return send("PRIORITY support", val("issue") + "\n\nDevice: " + navigator.userAgent, "Sent. You're at the front of the line.");
      case "sendwall": if (!val("nm") && !val("xu")) return msg("Add a name or an X username.");
        return send("Donors tab", "Name: " + (val("nm") || "-") + "\nX: " + (val("xu") || "-"), "Sent. You'll be on the wall soon.");
    }
  }

  function open(v) {
    if (v === "adunlock" && adGone()) return;
    if (!box) {
      box = D.createElement("div"); box.id = "cable-perks"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
      box.innerHTML = '<div class="pk-box"></div>';
      box.addEventListener("click", function (ev) {
        if (ev.target === box) return close();
        var ti = ev.target.closest(".pk-in"); if (ti && isTV()) { ev.preventDefault(); fi = items().indexOf(ti); focus(); kbOpen(ti); return; }
        var b = ev.target.closest("[data-pk]"); if (!b) return;
        ev.preventDefault(); fi = items().indexOf(b); act(b.dataset.pk, b);
      });
      D.body.appendChild(box);
      loadCfg();
    }
    view = v || "home"; render();
  }
  function close() { if (KB) { kbStopPhone(); KB = null; } if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
  function nag(what) {
    toast((what || "That") + " is a Cable+ feature.", 3000);
    open(on() ? "home" : cardOn() ? "card" : "join");
    return false;
  }

  W.addEventListener("keydown", function (ev) {
    if (!box) return;
    if (KB) {
      var kk = ev.key, kcc = ev.keyCode;
      var bk = kk === "Escape" || kk === "GoBack" || kk === "BrowserBack" || kcc === 4 || kcc === 461 || kcc === 10009 || kcc === 27;
      ev.preventDefault(); ev.stopImmediatePropagation();
      if (bk) { if (KB.phone) { kbStopPhone(); kbDraw(); } else kbClose(); return; }
      if (KB.phone) return;
      if (kk === "ArrowUp") kbMove(-1, 0); else if (kk === "ArrowDown") kbMove(1, 0);
      else if (kk === "ArrowLeft") kbMove(0, -1); else if (kk === "ArrowRight") kbMove(0, 1);
      else if (kk === "Enter" || kcc === 13 || kcc === 23) kbPress();
      else if (kk === "Backspace") { KB.el.value = KB.el.value.slice(0, -1); }
      else if (kk && kk.length === 1) { KB.el.value += kk; }
      return;
    }
    var k = ev.key, kc = ev.keyCode, a = items(), cur = a[fi], typing = cur && /INPUT|TEXTAREA/.test(cur.tagName) && D.activeElement === cur;
    var back = k === "Escape" || k === "GoBack" || k === "BrowserBack" || kc === 4 || kc === 461 || kc === 10009 || kc === 27 || (k === "Backspace" && !typing);
    if (typing && !/^(ArrowUp|ArrowDown|Enter|Escape)$/.test(k) && !back) { ev.stopImmediatePropagation(); return; }
    if (typing && k === "Enter" && cur.tagName === "TEXTAREA") { ev.stopImmediatePropagation(); return; }
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (back) { if (view === "home") close(); else go("home"); return; }
    if (k === "ArrowDown" || k === "ArrowRight") { fi = (fi + 1) % a.length; focus(); }
    else if (k === "ArrowUp" || k === "ArrowLeft") { fi = (fi - 1 + a.length) % a.length; focus(); }
    else if (k === "Enter" || k === " " || kc === 13 || kc === 23) {
      if (!cur) return;
      if (/INPUT|TEXTAREA/.test(cur.tagName)) { if (typing) { fi++; focus(); } else if (isTV()) kbOpen(cur); else cur.focus(); return; }
      act(cur.dataset.pk, cur);
    }
  }, true);

  function hookBack() {
    var cb = W.__cableBack;
    if (cb && !cb.__pk) { W.__cableBack = function () { if (box) { if (view === "home") close(); else go("home"); return "handled"; } return cb.apply(this, arguments); }; W.__cableBack.__pk = 1; }
    var C = W.CABLE;
    if (C && C.backTop && !C.backTop.__pk) { var bt = C.backTop; C.backTop = function () { if (box) { if (view === "home") close(); else go("home"); return "handled"; } return bt.apply(this, arguments); }; C.backTop.__pk = 1; }
  }
  // ---- Member welcome screen (shown once each time Cable opens) ----
  function welcome(force) {
    if (!on()) return;
    try { if (!force && sessionStorage.getItem("cable_welcomed")) return; sessionStorage.setItem("cable_welcomed", "1"); } catch (e) {}
    var nm = read(LS_NAME) || "", ov = D.createElement("div"), tv = isTV();
    var sub = isLife() ? "Cable+ Founder \u00b7 Lifetime" : st.sub ? "Cable+ Member" : "Cable+ Member \u00b7 " + daysLeft() + " day" + (daysLeft() === 1 ? "" : "s") + " left";
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Welcome");
    /* 2026-12-22: on the marble default look (redesign, no era theme) the welcome screen is white marble with the marble logo */
    var mb = /(^|\s)cbeta(\s|$)/.test(D.documentElement.className) && !D.documentElement.hasAttribute("data-theme");
    ov.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.2vh;text-align:center;" + (mb ? "color:#1b1d21;background:#f7f7f5 url(beta/marble.jpg) center/cover no-repeat;" : "color:#fff;background:radial-gradient(ellipse at 50% 40%,#1d2a55 0%,#0a0f22 55%,#03050c 100%);") + "font-family:Lato,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;opacity:0;transition:opacity .5s ease;cursor:pointer";
    ov.innerHTML = '<img src="' + (mb ? "cable-logo-marble.png" : "cable-logo.png") + '" alt="Cable" style="width:' + (tv ? "22vw" : "min(52vw,300px)") + ';height:auto;filter:drop-shadow(0 6px 18px rgba(0,0,0,' + (mb ? ".18" : ".6") + '));transform:scale(.92);transition:transform 1.4s ease">' +
      '<div style="font-size:' + (tv ? "3vw" : "min(6vw,30px)") + ';font-weight:400;opacity:.85;margin-top:1vh">Welcome back,</div>' +
      '<div style="font-size:' + (tv ? "6.5vw" : "min(12vw,64px)") + ';font-weight:800;letter-spacing:.01em;line-height:1.05;padding:0 6vw;text-shadow:' + (mb ? "none" : "0 0 28px rgba(110,170,255,.55)") + '">' + esc(nm || "Member") + '</div>' +
      '<div style="margin-top:1.4vh;font-size:' + (tv ? "1.6vw" : "min(3.6vw,16px)") + ';font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:' + (mb ? "#8a6414" : "#d4af5a") + '">' + esc(sub) + '</div>';
    var done = false;
    function bye() { if (done) return; done = true; D.removeEventListener("keydown", key, true); ov.style.opacity = "0"; setTimeout(function () { if (ov.parentNode) ov.parentNode.removeChild(ov); }, 550); }
    function key(ev) { ev.preventDefault(); ev.stopImmediatePropagation(); bye(); }
    ov.addEventListener("click", bye);
    D.addEventListener("keydown", key, true);
    (D.body || D.documentElement).appendChild(ov);
    requestAnimationFrame(function () { ov.style.opacity = "1"; var im = ov.querySelector("img"); if (im) im.style.transform = "scale(1)"; });
    setTimeout(bye, 3400);
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { welcome(); }); else welcome();

  setInterval(hookBack, 700);
  loadCfg();
  // ?perks=home|card|join|unlock opens Cable+ on that screen (join.html's "Open Cable" after a card checkout)
  try { var qv = /[?&]perks=(home|card|join|unlock)(&|$)/.exec(location.search); if (qv) { var qo = function () { setTimeout(function () { if (!box) open(qv[1]); }, 1500); }; if (D.readyState === "complete") qo(); else W.addEventListener("load", qo); } } catch (e) {}

  W.CABLE_PERKS = { promo: function () { try { return promo(); } catch (e) { return null; } }, welcome: welcome, adOn: adOn, adGone: adGone, adDaysLeft: function () { return adOn() ? Math.ceil((ad.until - Date.now()) / DAY) : 0; }, on: on, nag: nag, open: open, close: close, isOpen: function () { return !!box; }, addOwn: addOwn, mf: mf, own: own, owns: owns, lineup: lineup, daysLeft: daysLeft, _hash: hashOf, cardOn: cardOn, _subsOf: subsOf, _reload: loadCfg, _acct: function () { return ACC; }, _ptsSet: ptsSet };
})(window, document);
