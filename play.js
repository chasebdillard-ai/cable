/* Cable Play (2026-12-24, Chase: "Let's add all of those"). Plain ES5 (old Fire TV / TV WebViews). Loaded deferred after app.js.
   FREE:  Cable Points v2 + Points & Shop (2026-12-25): daily login, finished On Demand episodes/movies (90%+), every 30 live minutes (automatic;
          "Still watching?" idle check every ~6 h), 7-day streak, Pick 'Em, Bingo, Trivia; 500 pts = 1 week of Cable+, 1,800 = 1 month; daily cap 60/30;
          a Rewards Shop (looks, game boosts, Collectibles, on-air rewards with owner approval, passes). Rules live in the worker (points.js).
          Pick 'Em (predict winners before big events; picks lock at start; owner sets results; season / event leaderboards),
          Cable Bingo (5x5 card of show moments during flagged live shows, first BINGOs go on the airing's winners list),
          Share a Moment (On Demand player: a link that opens the title at the exact second; QR code on TVs),
          Trivia Break (now and then during reruns on Cable-programmed channels; Settings > Trivia Break turns it off).
   CABLE+: Request Line, First Look (owner marks a channel/feature; members get it now, others see "Opens to everyone <date>"),
          Premiere Night (schedule a premiere on your own channel 9999/9998/9997; anyone with the link watches together),
          Pick 'Em Pro (one double-points pick per event, private leagues by 6-letter code, trophy badge for event winners).
          (Avatar & Profile Pack lives in profiles.js.)
   Server: Cloudflare Worker cable-play (workers/cable-play, Durable Object ledger). Earning and redeeming need a signed-in Cable
   account (Authorization: Bearer <cable-accounts session>); signed-out devices see a sign-in prompt. Members-only actions are
   checked again by the worker. After Dark (ch 900, "#ad" links) is never part of any of this. Kids profiles: no Bingo and no
   Request Line / Premiere Night; Pick 'Em, Points and Trivia stay.
   Entry points: a "Cable Play" row on Home, a Cable Points card at the top of My Stuff, "Cable Play" in the remote menu,
   Settings rows (Cable Play, Trivia Break), the Share button in the On Demand player bar.
   window.CABLE_PLAY = { open(view), me(), firstLook(id), bingoNow(), share(), _api } */
(function (W, D) {
  "use strict";
  if (W.CABLE_PLAY || !W.CX) return;
  var CX = W.CX, API = "https://cable-play.cable-tv.workers.dev", SITE = "https://watch.cable-tv.workers.dev", DAY = 864e5;
  var CFG = { bingo: { channels: [], squares: [] }, trivia: { every_min: 20, first_min: 6 } }, ME = null, FL = [], meAt = 0, subs = [];

  /* ---------------- helpers ---------------- */
  function esc(s) { return CX.esc(s); }
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lss(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function C() { return W.CABLE; }
  function isTV() { return CX.isTV(); }
  function kids() { try { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); } catch (e) { return false; } }
  function plus() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function toast(m, ms) { CX.toast(m, ms || 3000); }
  function now() { return W.__cableNow ? W.__cableNow() : Date.now(); }
  function sess() { var s = lsg("hvplus_session", null); return s && typeof s.access_token === "string" && s.access_token.indexOf("cas_") === 0 && s.user ? s : null; }
  function tok() { var s = sess(); return s ? s.access_token : ""; }
  function ph() { var p = lsg("cable_perks", null); return p && typeof p.h === "string" && /^[0-9a-f]{6,16}$/.test(p.h) && p.until > Date.now() ? p.h : ""; }
  function fmtN(n) { n = Math.round(+n || 0); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function hm(d) { var h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
  function fdate(ms, withTime) { var d = new Date(ms); return WD[d.getDay()] + ", " + MON[d.getMonth()] + " " + d.getDate() + (withTime ? " \u00b7 " + hm(d) : ""); }
  function left(ms) { var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return d ? d + "d " + h + "h " + m + "m" : (h ? h + ":" + (m < 10 ? "0" : "") + m : m) + ":" + (x < 10 ? "0" : "") + x; }
  function devId() { var d = lsg("cable_play_dev", ""); if (!/^[A-Za-z0-9_-]{8,40}$/.test(d)) { d = "d" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); lss("cable_play_dev", d); } return d; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return h >>> 0; }

  function api(method, path, body, cb) {
    try {
      var r = new XMLHttpRequest(); r.open(method, API + path, true);
      var t = tok(); if (t) r.setRequestHeader("Authorization", "Bearer " + t);
      if (body) r.setRequestHeader("Content-Type", "application/json");
      r.timeout = 15000;
      r.onload = function () { var j = null; try { j = JSON.parse(r.responseText); } catch (e) {} if (r.status >= 200 && r.status < 300 && j) cb(null, j); else cb((j && j.msg) || "Couldn\u2019t reach Cable Play. Try again.", j, r.status); };
      r.onerror = r.ontimeout = function () { cb("Couldn\u2019t reach Cable Play. Check your connection.", null, 0); };
      r.send(body ? JSON.stringify(body) : null);
    } catch (e) { cb("Couldn\u2019t reach Cable Play.", null, 0); }
  }
  function cfgLoad() {
    try {
      var r = new XMLHttpRequest(); r.open("GET", "play.json?" + Math.floor(Date.now() / 6e5), true);
      r.onload = function () { try { var j = JSON.parse(r.responseText); if (j && typeof j === "object") { for (var k in j) CFG[k] = j[k]; fire(); } } catch (e) {} };
      r.send();
    } catch (e) {}
  }
  function fire() { for (var i = 0; i < subs.length; i++) try { subs[i](); } catch (e) {} }

  /* ---------------- Cable Points ---------------- */
  function meLoad(cb) {
    if (!tok()) { ME = null; fire(); return cb && cb(null); }
    api("POST", "/me", { ph: ph() }, function (err, j) {
      if (!err && j) { ME = j; meAt = Date.now(); applyPlus(); trophies(); entSave(); try { W.dispatchEvent(new Event("cable-play-ent")); } catch (e) {} }
      else if (j && j.error_code === "signin") ME = null;
      fire(); if (cb) cb(ME);
    });
  }
  // a Points redemption turns Cable+ on for this account on every device it signs in to (perks.js keeps it like any membership)
  function applyPlus() {
    var P = W.CABLE_PERKS; if (!P || !P._ptsSet || !ME) return;
    try { if (ME.founder) P._ptsSet(Date.UTC(2100, 0, 1), ME.u && ME.u.id, "founder"); // founder grant: lifetime Cable+ on the account
      else P._ptsSet(+ME.plus_until || 0, ME.u && ME.u.id, ME.gift && ME.gift.until > Date.now() ? ME.gift.src : ""); } catch (e) {}
  }
  function trophies() {
    if (!ME || !ME.trophies || !ME.trophies.length) return;
    var B = W.CABLE_BADGES; if (!B || !B.trophy) return setTimeout(trophies, 5000);
    ME.trophies.forEach(function (x) { try { B.trophy(x.eid); } catch (e) {} });
  }
  function checkin() {
    if (!tok()) return;
    var k = "cable_play_ci", d = new Date(), key = d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate() + "|" + (sess().user.id || "");
    if (lsg(k, "") === key) return;
    api("POST", "/checkin", {}, function (err, j) {
      if (err) return; lss(k, key);
      if (j.got) toast("\ud83d\udd25 Day " + j.streak + " streak \u00b7 +" + j.got + " Cable Points", 3500);
      meLoad();
    });
  }
  // watch minutes: one ping per 5 minutes of real watching (live or On Demand, page visible); never After Dark
  var wsec = 0;
  function watching() {
    var c = C(); if (!c || !c.S || !c.S.started || D.hidden || c.S.asleep) return false;
    var S = c.S;
    if (S.vod) { if (S.vod.lr) return true; try { var r = c.G(S.vod.i); return !!(r && !/#ad$/.test(r[0] || "")); } catch (e) { return false; } }
    if (!S.playing || /^lock:/.test(S.playing) || S.mode === "settings") return false;
    var ch = c.CH[S.ch]; return !!(ch && ch.id !== "afterdark" && !ch.adult);
  }
  // Live TV earns every 30 minutes by itself (the worker counts the minutes, daily cap applies). "Still watching?" is only the idle
  // check: about once every 6 hours of continuous live viewing (Dec 26 2026). A worker that answers auto:1 decides when to ask;
  // an older worker asks every 30 minutes, so then the app taps for the viewer until its own 6 h clock runs out.
  var STILL_MS = 6 * 3600000, liveOk = 0, liveLast = 0, askSnooze = 0;
  function liveGot(j) { if (j && j.got > 0) { toast("\ud83d\udcfa +" + j.got + " Cable Points for watching live", 3000); if (ME) { ME.pts = j.pts; if (j.today != null) ME.today = j.today; } fire(); } }
  function liveTap(quiet) {
    api("POST", "/earn/live", { tap: 1, ph: ph() }, function (err, j) { if (err || !j) return; if (j.got) liveGot(j); else if (j.capped && !quiet) toast("Daily points cap reached. More tomorrow!", 3000); });
  }
  setInterval(function () { // Points v2: live minutes only (On Demand earns per finished title, see odTick)
    var c = C(); if (!tok() || !watching() || (c && c.S && c.S.vod)) return;
    var now = Date.now(); if (!liveLast || now - liveLast > 12 * 60000) liveOk = now; liveLast = now; // a 12+ minute break starts a new session
    wsec += 30;
    if (wsec >= 300) { wsec = 0; api("POST", "/watch", { m: 5, ph: ph() }, function (err, j) {
      if (err || !j) return; liveGot(j);
      if (!j.ask) return;
      if (!j.auto && Date.now() - liveOk < STILL_MS) { liveTap(true); return; } // older worker: credit the 30 minutes without asking
      if (Date.now() >= askSnooze) stillAsk();
    }); }
  }, 30000);

  /* ---------------- modal shell (one modal, a stack of views) ---------------- */
  var H = null;
  function open(view, arg) {
    if (!H || !H.m.open) {
      H = { st: [], m: CX.modal({ cls: "cx-wide cp-ov", label: "Cable Play", back: back, onClose: function () { H = null; } }) };
      H.m.box.addEventListener("click", click);
      H.m.box.addEventListener("input", function (e) { var t = e.target; if (t && t.getAttribute("data-in")) { H.form = H.form || {}; H.form[t.getAttribute("data-in")] = t.value; } });
    }
    go(view || "hub", arg);
  }
  function go(view, arg, replace) { if (!H) return open(view, arg); if (replace) H.st.pop(); H.st.push({ v: view, a: arg }); H.form = {}; paint(); }
  function back() { if (!H) return; H.st.pop(); if (!H.st.length) return H.m.close(); H.form = {}; paint(); }
  function cur() { return H && H.st[H.st.length - 1]; }
  var seq = 0;
  function paint(focus) {
    if (!H) return; var v = cur(); if (!v) return;
    var my = ++seq, html = V[v.v] ? V[v.v](v.a, function () { if (my === seq && H && cur() === v) paint(); }) : "";
    var top = '<button type="button" class="cx-x cx-f" data-cp="close" aria-label="Close">\u2715</button>' + (H.st.length > 1 ? '<button type="button" class="cx-f cp-bk" data-cp="back">\u2039 Back</button>' : "");
    var keep = H.m.cur && H.m.cur.getAttribute && (H.m.cur.getAttribute("data-cp") || "");
    var sc = H.m.box.scrollTop;
    H.m.render(top + html, focus || (keep ? '[data-cp="' + keep.replace(/"/g, "") + '"]' : null) || ".cx-f.cx-auto, .cp-body .cx-f");
    if (keep) H.m.box.scrollTop = sc;
  }
  function busy(t) { return '<div class="cp-busy"><span class="cp-spin"></span>' + esc(t || "Loading\u2026") + "</div>"; }
  function signBox(what) {
    return '<div class="cp-sign"><b>Sign in to ' + esc(what) + '</b><span>Cable Points, Pick \u2019Em picks and Bingo wins are kept on your free Cable account, so they follow you to every device.' + (isTV() ? " On a TV you sign in with your phone." : "") + '</span><button type="button" class="cx-f cx-b pri" data-cp="signin">\ud83d\udc64 Sign in or create an account</button></div>';
  }
  function plusLock(what, why) {
    return '<div class="cp-lock"><b>\u2726 ' + esc(what) + ' is a Cable+ feature</b><span>' + esc(why) + '</span><button type="button" class="cx-f cx-b pri" data-cp="join">\ud83d\udd11 Join Cable+</button></div>';
  }
  function signIn() {
    if (H) H.m.close();
    setTimeout(function () { var c = C(); if (c && c.openOD && c.screens && c.screens.accountScreen) c.openOD(c.screens.accountScreen()); else toast("Sign in from Settings \u203a Account"); }, 60);
  }
  function errBox(e) { return '<div class="cp-err">' + esc(e) + "</div>"; }

  /* ---------------- views ---------------- */
  var V = {}, cache = {};
  function get(key, path, done, maxAge) { // cached GET for views; done() repaints
    var c = cache[key];
    if (c && !c.busy && Date.now() - c.t < (maxAge || 20000)) return c;
    if (!c || !c.busy) { cache[key] = c = c || {}; c.busy = 1; api("GET", path, null, function (err, j) { c.busy = 0; c.t = Date.now(); c.err = err; c.j = err ? c.j : j; done(); }); }
    return c;
  }
  function bust(prefix) { for (var k in cache) if (k.indexOf(prefix) === 0) delete cache[k]; }

  V.hub = function (a, done) {
    if (tok() && !ME && Date.now() - meAt > 15000) { meAt = Date.now(); meLoad(done); }
    var h = '<div class="cx-h">\ud83c\udfae Cable Play</div><div class="cx-sub">Free games and rewards while you watch.</div>';
    h += pointsCard(true);
    var bn = bingoNow(), next = nextEvent();
    h += '<div class="cp-tiles cp-body">';
    h += tile("pickem", "\ud83c\udfc6", "Pick \u2019Em", next ? (next.locked ? "Live now: " : "Next: ") + next.title : "Predict the winners of big events", true);
    if (W.CABLE_FANTASY) h += W.CABLE_FANTASY.tile(); // Fantasy Network (fantasy.js)
    if (!kids()) h += tile("bingo", "\ud83c\udfaf", "Cable Bingo", bn ? "LIVE: " + bn.title : "During wrestling and other live shows");
    h += tile("trivia", "\u2753", "Trivia Break", trivOn() ? "On \u00b7 during reruns" : "Off");
    h += tile("points", "\ud83e\ude99", "Points & Shop", ME ? fmtN(ME.pts) + " points \u00b7 Shop" : "Earn points, get rewards");
    if (!kids()) {
      h += tile("req", "\ud83d\udcde", "Request Line", plus() ? "Ask for a show or channel" : "\u2726 Cable+", false, !plus());
      h += tile("prem", "\ud83c\udfac", "Premiere Night", plus() ? "Premiere on your channel" : "\u2726 Cable+", false, !plus());
    }
    if (FL.length) h += tile("fl", "\u2726", "First Look", FL.length + (FL.length === 1 ? " new arrival" : " new arrivals"));
    h += "</div>";
    return h;
  };
  function tile(k, ic, t, s, auto, lock) {
    return '<button type="button" class="cx-f cp-tile' + (auto ? " cx-auto" : "") + (lock ? " lk" : "") + '" data-cp="go:' + k + '"><i>' + ic + "</i><b>" + esc(t) + "</b><small>" + esc(s) + "</small></button>";
  }
  function pointsCard(small) {
    if (!tok()) return signBox("earn Cable Points");
    if (!ME) return busy("Loading your points\u2026");
    if (ME.v === 2) return progressCard();
    var r = (ME.redeem || [])[0], pct = r ? Math.min(100, Math.round(ME.pts / r.cost * 100)) : 0;
    return '<div class="cp-pts"><div class="cp-bal"><b>' + fmtN(ME.pts) + '</b><span>Cable Points</span></div><div class="cp-st"><span>\ud83d\udd25 ' + (ME.streak || 0) + "-day streak</span>" +
      (r ? '<div class="cp-bar"><i style="width:' + pct + '%"></i></div><small>' + (ME.pts >= r.cost ? "You can redeem " + esc(r.label) + "!" : fmtN(r.cost - ME.pts) + " to go for " + esc(r.label)) + "</small>" : "") + "</div>" +
      (small ? "" : "") + "</div>";
  }

  /* ---------------- Points & Shop (Cable Points v2, 2026-12-25, Chase approved; worker points.js enforces every rule) ----------------
     500 pts = 1 week of Cable+, 1,800 = 1 month. Free viewers earn about half. Daily cap 60 (Cable+) / 30 (free). Same On Demand title
     earns once a day. Points expire after 90 days without signing in. One Cable+ time redemption a month. On-air items wait for the
     owner's approval and come back as points if declined. Kids profiles: no on-air items. After Dark is never sold or counted. */
  var ENT = lsg("cable_play_ent", null); // last known unlocks/boosts for this account, so themes/avatars/passes apply before /me answers
  function entSave() { if (!ME || !ME.u) return; ENT = { uid: ME.u.id, unlocks: ME.unlocks || {}, inv: ME.inv || {}, t: Date.now() }; lss("cable_play_ent", ENT); }
  function ent() { var s = sess(); if (ME && ME.unlocks) return { unlocks: ME.unlocks, inv: ME.inv || {} }; if (ENT && s && s.user && ENT.uid === String(s.user.id).toLowerCase()) return ENT; return { unlocks: {}, inv: {} }; }
  function hasU(k) { var u = ent().unlocks[k]; if (!u) return false; if (typeof u === "object" && u.until) return u.until > Date.now(); return true; }
  function invN(k) { return +(ent().inv[k] || 0); }
  function passUntil(k) { var u = ent().unlocks[k]; return u && u.until > Date.now() ? u.until : 0; }
  var CAT = [["plus", "\u2726 Cable+ time"], ["games", "\ud83c\udfae Game boosts"], ["look", "\ud83c\udfa8 Look & feel"], ["collect", "\ud83c\udccf Collectibles"], ["onair", "\ud83d\udcfa On air"], ["early", "\ud83c\udf9f Early & exclusive"], ["drop", "\ud83c\udf81 Monthly drop"]];
  var EARN = [["login", "Open Cable each day (daily login)"], ["od_ep", "Watch a full On Demand episode (90%+)"], ["od_movie", "Watch a full On Demand movie (90%+)"], ["live30", "Every 30 minutes of live TV (a \u201cStill watching?\u201d check every 6 hours)"],
    ["streak7", "7-day login streak bonus (doesn\u2019t count toward the daily cap)"], ["pick", "Each right Pick \u2019Em pick"], ["bingo", "A Cable Bingo line"], ["trivia", "A Trivia Break win"]];
  function shopItems() {
    var L = (ME && ME.shop && ME.shop.items) || [], k = kids();
    return L.filter(function (it) { return !(k && !it.kids); });
  }
  function itemState(it) { // -> {ok, why}
    if (!ME) return { ok: false, why: "" };
    var pl = ME.tier === "plus";
    if (it.who === "plus" && !pl) return { ok: false, why: "\u2726 Cable+ members", lock: 1 };
    if (it.who === "free" && pl) return { ok: false, why: "Included with Cable+", have: 1 };
    if (it.kind === "plustime" && ME.plus_month_used) return { ok: false, why: "One Cable+ redemption a month \u00b7 again on the 1st" };
    if (it.kind === "plustime" && ME.founder) return { ok: false, why: "You have lifetime Cable+", have: 1 };
    if (it.id === "flpass" && pl) return { ok: false, why: "Included with Cable+", have: 1 };
    if (it.kind === "unlock" && it.need !== "theme" && hasU(it.id)) return { ok: false, why: "\u2714 Yours", have: 1 };
    if ((it.kind === "use" || it.kind === "stack") && it.max && invN(it.id) >= it.max) return { ok: false, why: "You have the most you can hold (" + it.max + ")", have: 1 };
    if (it.kind === "drop" && it.stock && it.sold >= it.stock) return { ok: false, why: "Sold out" };
    if (ME.pts < it.cost) return { ok: false, why: fmtN(it.cost - ME.pts) + " more points", short: 1 };
    return { ok: true, why: "" };
  }
  function progressCard() {
    if (!tok()) return signBox("earn Cable Points");
    if (!ME) return busy("Loading your points\u2026");
    var cap = ME.cap || 0, td = Math.min(cap, ME.today || 0), pct = cap ? Math.round(td / cap * 100) : 0, wk = 500, toWk = Math.max(0, wk - ME.pts);
    var exp = ME.expires ? '<small class="cp-exp">Points stay as long as you sign in at least every ' + (ME.expire_days || 90) + " days (next: by " + esc(fdate(ME.expires)) + ").</small>" : "";
    return '<div class="cp-pts"><div class="cp-bal"><b>' + fmtN(ME.pts) + '</b><span>Cable Points</span></div><div class="cp-st"><span>\ud83d\udd25 ' + (ME.streak || 0) + "-day streak \u00b7 " + (ME.tier === "plus" ? "\u2726 Cable+ rates" : "Free rates (Cable+ earns double)") + "</span>" +
      '<div class="cp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + cap + '" aria-valuenow="' + td + '"><i style="width:' + pct + '%"></i></div><small>Today: ' + fmtN(td) + " of " + fmtN(cap) + " points" + (td >= cap ? " \u00b7 daily cap reached, back tomorrow" : "") + "</small>" +
      "<small>" + (toWk ? fmtN(toWk) + " to go for a free week of Cable+" : "You have enough for a free week of Cable+!") + "</small>" + exp + "</div></div>";
  }
  V.points = function (a, done) {
    var h = '<div class="cx-h">\ud83e\ude99 Points &amp; Shop</div>';
    if (!tok()) return h + '<div class="cx-sub">Earn points while you watch and trade them for Cable+ time, themes, game boosts and more.</div>' + signBox("earn Cable Points");
    if (!ME || Date.now() - meAt > 20000) { if (!V.points.ld) { V.points.ld = 1; meLoad(function () { V.points.ld = 0; done(); }); } if (!ME) return h + busy(); }
    if (ME.v !== 2) return h + progressCard() + errBox("The Points Shop is updating. Check back in a few minutes.");
    var tab = (H.form && H.form.tab) || a || "shop";
    h += progressCard();
    h += '<div class="cx-row cp-tabs" role="tablist">' + [["shop", "\ud83d\udecd Shop"], ["earn", "\u2795 How to earn"], ["mine", "\ud83d\udce6 My rewards"]].map(function (x, i) {
      return '<button type="button" role="tab" aria-selected="' + (tab === x[0]) + '" class="cx-f cx-b' + (tab === x[0] ? " pri" : "") + (tab === x[0] ? " cx-auto" : "") + '" data-cp="ptab:' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div>";
    h += '<div class="cp-body">';
    if (tab === "earn") {
      var R = ME.rates || {}, RB = ME.rates_both || {};
      h += '<ul class="cp-ways">' + EARN.map(function (e) { var b = RB[e[0]] || [R[e[0]], R[e[0]]]; return "<li><b>+" + fmtN(R[e[0]] || 0) + "</b> " + esc(e[1]) + (ME.tier === "plus" ? "" : ' <small>(Cable+: +' + fmtN(b[0]) + ")</small>") + "</li>"; }).join("") + "</ul>";
      h += '<div class="cp-tip">Up to <b>' + fmtN(ME.cap) + "</b> points a day" + (ME.tier === "plus" ? "" : " (Cable+ members: " + fmtN((ME.cap_both || [60])[0]) + ")") + ". Each On Demand title earns once a day. Points expire after " + (ME.expire_days || 90) + " days without signing in.</div>";
      if (ME.conv) h += '<div class="cx-sub">Your balance moved to the new scale on ' + esc(fdate(ME.conv.t)) + ": " + fmtN(ME.conv.before) + " \u2192 " + fmtN(ME.conv.after) + " (500 points now = 1 week of Cable+, same value as before).</div>";
      if (ME.recent && ME.recent.length) h += "<h3>Recent</h3><div class=\"cp-list\">" + ME.recent.map(function (x) {
        return '<div class="cp-li cx-f" tabindex="0"><span>' + esc(x.note || x.k) + "<small>" + esc(fdate(x.t, true)) + '</small></span><b class="' + (x.d < 0 ? "neg" : "") + '">' + (x.d > 0 ? "+" : "") + (x.d ? fmtN(x.d) : "\u2022") + "</b></div>"; }).join("") + "</div>";
      return h + "</div>";
    }
    if (tab === "mine") {
      var inv = ent().inv, un = ent().unlocks, L2 = [];
      [["mulligan", "Pick \u2019Em mulligans"], ["bingofree", "Bingo free squares"], ["lifeline", "Trivia lifelines"], ["faswap", "Fantasy free-agent swaps"], ["streaksaver", "Streak savers"], ["showcase", "Extra badge slots"]].forEach(function (x) { if (inv[x[0]]) L2.push([x[1], "\u00d7" + inv[x[0]]]); });
      for (var k in un) { var u = un[k];
        if (k.indexOf("theme:") === 0) L2.push(["Theme: " + themeLabel(k.slice(6)), "Yours"]);
        else if (k === "frame") L2.push(["Animated avatars & profile frame", "Yours"]); else if (k === "namecolor") L2.push(["Lounge name color", '<i class="cp-sw" style="background:' + esc(String(u)) + '"></i>']);
        else if (k === "bugpack") L2.push(["Retro channel bug pack", "Yours"]); else if (k === "badge:premseat") L2.push(["\ud83c\udf9f Premiere Night VIP badge", "Yours"]);
        else if (k === "pass:flpass" && u.until) L2.push(["First Look pass", "until " + fdate(u.until)]); else if (k === "pass:tmpass" && u.until) L2.push(["Time Machine \u201995 day pass", "until " + fdate(u.until, true)]); }
      h += L2.length ? '<div class="cp-list">' + L2.map(function (x, i) { return '<div class="cp-li cx-f' + (i === 0 ? " cx-auto" : "") + '" tabindex="0"><span>' + esc(x[0]) + "</span><b>" + (x[1].charAt(0) === "<" ? x[1] : esc(x[1])) + "</b></div>"; }).join("") + "</div>" : '<div class="cp-empty">Nothing yet. Rewards you get in the shop show up here.</div>';
      if (un.namecolor) h += '<h3>Lounge name color</h3><div class="cx-row">' + ((ME.shop && ME.shop.colors) || []).map(function (c) { return '<button type="button" class="cx-f cp-swb' + (String(un.namecolor) === c ? " on" : "") + '" data-cp="setcolor:' + c + '" aria-label="Color ' + c + '" style="background:' + c + '"></button>'; }).join("") + "</div>";
      var O = ME.orders || [];
      if (O.length) h += "<h3>Orders</h3><div class=\"cp-list\">" + O.map(function (o) {
        var st = { pending: "Waiting for approval", approved: "\u2714 Approved", done: "\u2714 Done", declined: "Declined", refunded: "Refunded", cancelled: "Cancelled" }[o.status] || o.status;
        return '<div class="cp-lg"><div class="cp-li cx-f" tabindex="0" style="flex:1"><span>' + esc(o.label) + "<small>" + esc(fdate(o.created)) + " \u00b7 " + fmtN(o.cost) + " pts" + (o.note ? " \u00b7 \u201c" + esc(o.note) + "\u201d" : "") + (o.status === "refunded" ? " \u00b7 points returned" : "") + '</small></span><b class="cp-s ' + esc(o.status) + '">' + esc(st) + "</b></div>" +
          (o.status === "pending" ? '<button type="button" class="cx-f cx-b" data-cp="ocancel:' + esc(o.id) + '">Cancel</button>' : "") + "</div>"; }).join("") + "</div>";
      return h + "</div>";
    }
    // shop
    var cat = (H.form && H.form.cat) || "plus", items = shopItems(), cats = CAT.filter(function (c) { return items.some(function (x) { return x.cat === c[0]; }); });
    if (!cats.some(function (c) { return c[0] === cat; }) && cats.length) cat = cats[0][0];
    h += '<div class="cx-row cp-cats">' + cats.map(function (c) { return '<button type="button" class="cx-f cp-chip' + (c[0] === cat ? " on" : "") + '" data-cp="pcat:' + c[0] + '">' + c[1] + "</button>"; }).join("") + "</div>";
    h += '<div class="cp-items">' + items.filter(function (x) { return x.cat === cat; }).map(function (it) {
      var s = itemState(it), have = it.kind === "use" || it.kind === "stack" ? invN(it.id) : 0;
      return '<button type="button" class="cx-f cp-item' + (s.ok ? "" : " dim") + '" data-cp="item:' + esc(it.id) + '"><span class="cp-it"><b>' + esc(it.label) + (it.who === "plus" ? ' <em class="cp-pl">\u2726 Cable+</em>' : "") + (have ? ' <em class="cp-hv">\u00d7' + have + "</em>" : "") + "</b><small>" + esc(it.desc || "") + "</small>" +
        (s.why ? '<small class="cp-why">' + esc(s.why) + "</small>" : "") + '</span><span class="cp-cost">' + fmtN(it.cost) + "<small>pts</small></span></button>";
    }).join("") + "</div>";
    if (cat === "onair") h += '<div class="cx-sub">On-air rewards are reviewed by Cable before they air. If one isn\u2019t approved, your points come back.</div>';
    if (cat === "plus") h += '<div class="cx-sub">One Cable+ time redemption per month. Days add on to any Cable+ you already have.</div>';
    return h + "</div>";
  };
  function themeLabel(id) { try { var T = (W.CABLE_THEME && W.CABLE_THEME.THEMES) || []; for (var i = 0; i < T.length; i++) if (T[i].id === id) return T[i].label; } catch (e) {} return id; }
  function itemOf(id) { var r = null; shopItems().forEach(function (x) { if (x.id === id) r = x; }); return r; }
  var CARDM = null;
  function cardsMeta(cb) { if (CARDM) return cb(CARDM); var r = new XMLHttpRequest(); r.open("GET", "collect/cards.json?v=1", true); r.onload = function () { try { CARDM = JSON.parse(r.responseText); } catch (e) { CARDM = { cards: [] }; } cb(CARDM); }; r.onerror = function () { cb({ cards: [] }); }; r.send(); }
  function dayAdd(n) { var d = new Date(Date.now() + n * DAY); return d.getFullYear() + "-" + (d.getMonth() < 9 ? "0" : "") + (d.getMonth() + 1) + "-" + (d.getDate() < 10 ? "0" : "") + d.getDate(); }
  function dayTxt(s) { var p = s.split("-"); return fdate(new Date(+p[0], p[1] - 1, +p[2], 12).getTime()); }
  V.buy = function (id, done) {
    var it = itemOf(id); if (!it || !ME) return errBox("That isn\u2019t in the shop anymore.");
    var f = H.form, s = itemState(it), h = '<div class="cx-h">' + esc(it.label) + '</div><div class="cx-sub">' + esc(it.desc || "") + " \u00b7 <b>" + fmtN(it.cost) + " points</b> (you have " + fmtN(ME.pts) + ")</div><div class=\"cp-body\">";
    if (!s.ok && !(it.need === "theme" && !s.short && !s.lock)) { h += '<div class="cp-tip">' + esc(s.why || "Not available right now.") + "</div>"; if (s.lock) h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cp="join">\ud83d\udd11 Join Cable+</button></div>'; return h + "</div>"; }
    var n = it.need, rows = "";
    if (n === "theme") { var T = (ME.shop && ME.shop.themes) || []; if (!f.theme) f.theme = (T.filter(function (t) { return !hasU("theme:" + t); })[0]) || ""; rows += "<h3>Pick a theme</h3><div class=\"cx-row\">" + T.map(function (t, i) { var o = hasU("theme:" + t); return '<button type="button" class="cx-f cx-b' + (f.theme === t ? " pri" : "") + (i === 0 ? " cx-auto" : "") + '" data-cp="' + (o ? "noop" : "fset:theme:" + t) + '"' + (o ? ' aria-disabled="true"' : "") + ">" + esc(themeLabel(t)) + (o ? " \u2714" : "") + "</button>"; }).join("") + "</div>"; }
    if (n === "color") { var CL = (ME.shop && ME.shop.colors) || []; if (!f.color) f.color = CL[0]; rows += "<h3>Pick a color</h3><div class=\"cx-row\">" + CL.map(function (c, i) { return '<button type="button" class="cx-f cp-swb' + (f.color === c ? " on" : "") + (i === 0 ? " cx-auto" : "") + '" data-cp="fset:color:' + c + '" aria-label="Color ' + c + '" style="background:' + c + '"></button>'; }).join("") + '</div><div class="cx-sub">Shows on your name when you post in the Members Lounge.</div>'; }
    if (n === "card" || n === "trade") {
      if (!CARDM) { cardsMeta(done); return h + busy() + "</div>"; }
      var cm = get("cardsme", "/cards/me" + (ph() ? "?ph=" + ph() : ""), done, 30000); if (!cm.j) return h + (cm.err ? errBox(cm.err) : busy()) + "</div>";
      var own = cm.j.owned || {}, C2 = CARDM.cards || [], nm = function (c) { return c.title + " \u00b7 " + c.character; };
      if (n === "card") rows += "<h3>Pick a card</h3><div class=\"cp-cards\">" + C2.map(function (c, i) { return '<button type="button" class="cx-f cp-cd' + (f.card === c.id ? " on" : "") + (i === 0 ? " cx-auto" : "") + '" data-cp="fset:card:' + c.id + '"><b>#' + c.no + " " + esc(c.rarity) + "</b>" + esc(nm(c)) + (own[c.id] ? " <small>(have " + own[c.id] + ")</small>" : "") + "</button>"; }).join("") + "</div>";
      else { var dup = C2.filter(function (c) { return own[c.id] >= 2; }), miss = C2.filter(function (c) { return !own[c.id]; });
        if (!dup.length) rows += '<div class="cp-tip">You need a duplicate card to trade. Open more packs first.</div>';
        else if (!miss.length) rows += '<div class="cp-tip">You have every card. Nice!</div>';
        else rows += "<h3>Give (a duplicate)</h3><div class=\"cp-cards\">" + dup.map(function (c, i) { return '<button type="button" class="cx-f cp-cd' + (f.give === c.id ? " on" : "") + (i === 0 ? " cx-auto" : "") + '" data-cp="fset:give:' + c.id + '"><b>#' + c.no + " " + esc(c.rarity) + " \u00d7" + own[c.id] + "</b>" + esc(nm(c)) + "</button>"; }).join("") + "</div>" +
          "<h3>Get (one you\u2019re missing)</h3><div class=\"cp-cards\">" + miss.map(function (c) { return '<button type="button" class="cx-f cp-cd' + (f.want === c.id ? " on" : "") + '" data-cp="fset:want:' + c.id + '"><b>#' + c.no + " " + esc(c.rarity) + "</b>" + esc(nm(c)) + "</button>"; }).join("") + '</div><div class="cx-sub">Epic cards trade only for epic cards.</div>'; }
    }
    if (n === "movie" || n === "movienight") {
      if (!f.date) f.date = dayAdd(n === "movienight" ? 3 : 7);
      rows += '<h3>Movie</h3><button type="button" class="cx-f cx-b cp-wide cx-auto" data-cp="ftext:title:Which movie (from On Demand)?:120">' + (f.title ? esc(f.title) + " \u270e" : "\u270e Type the movie title") + "</button>";
      if (n === "movienight") { var MC = (ME.shop && ME.shop.movie_channels) || {}; if (!f.ch) f.ch = Object.keys(MC)[0]; rows += "<h3>Channel</h3><div class=\"cx-row\">" + Object.keys(MC).map(function (k) { return '<button type="button" class="cx-f cx-b' + (f.ch === k ? " pri" : "") + '" data-cp="fset:ch:' + k + '">' + esc(MC[k]) + "</button>"; }).join("") + "</div>"; }
      rows += '<h3>Night</h3><div class="cp-when"><button type="button" class="cx-f cx-b" data-cp="fday:-1">\u2039 Day</button><b>' + esc(dayTxt(f.date)) + '</b><button type="button" class="cx-f cx-b" data-cp="fday:1">Day \u203a</button></div>' +
        '<div class="cx-sub">' + (id === "nbcprime" ? "Airs on NBC at 8 PM ET that night once Cable approves it." : id === "guidename" ? "The guide will say \u201cTonight\u2019s movie picked by " + esc((ME.u && ME.u.name) || "you") + "\u201d." : "One member pick per channel each week.") + " Cable confirms the exact slot.</div>";
    }
    if (n === "request") { if (!f.kind) f.kind = "show"; rows += '<div class="cx-row"><button type="button" class="cx-f cx-b' + (f.kind === "show" ? " pri" : "") + ' cx-auto" data-cp="fset:kind:show">A show or movie</button><button type="button" class="cx-f cx-b' + (f.kind === "channel" ? " pri" : "") + '" data-cp="fset:kind:channel">A channel</button></div>' +
      '<button type="button" class="cx-f cx-b cp-wide" data-cp="ftext:text:What should Cable add?:200">' + (f.text ? esc(f.text) + " \u270e" : "\u270e Write your request") + "</button>"; }
    if (n === "party") { if (!f.when) { var d0 = new Date(Date.now() + 2 * 3600000); d0.setMinutes(0, 0, 0); f.when = d0.getTime(); }
      rows += '<h3>What you\u2019re watching</h3><button type="button" class="cx-f cx-b cp-wide cx-auto" data-cp="ftext:title:Watch Party title:80">' + (f.title ? esc(f.title) + " \u270e" : "\u270e Name your Watch Party") + "</button>" +
        '<h3>Starts</h3><div class="cp-when"><button type="button" class="cx-f cx-b" data-cp="fwhen:-60">\u2039 Hour</button><b>' + esc(fdate(f.when, true)) + '</b><button type="button" class="cx-f cx-b" data-cp="fwhen:60">Hour \u203a</button></div>'; }
    if (n === "trophy") rows += '<h3>Trophy name</h3><button type="button" class="cx-f cx-b cp-wide cx-auto" data-cp="ftext:title:Name the trophy:40">' + (f.title ? esc(f.title) + " \u270e" : "\u270e e.g. The Remote Control Cup") + "</button>";
    if (n === "text") rows += '<button type="button" class="cx-f cx-b cp-wide cx-auto" data-cp="ftext:text:Your details:120">' + (f.text ? esc(f.text) + " \u270e" : "\u270e Add the details") + "</button>";
    if (n === "shoutout") rows += '<div class="cp-tip">Write your shoutout next. It\u2019s reviewed like every shoutout, and the points come back if it isn\u2019t approved.</div>';
    if (n === "premiere") { rows += '<div class="cp-tip">Open a Premiere Night link from a friend and press <b>Reserve a seat</b> on its countdown.</div>'; return h + rows + "</div>"; }
    h += rows + '<div class="cx-row"><button type="button" class="cx-f cx-b pri' + (rows ? "" : " cx-auto") + '" data-cp="dobuy:' + esc(id) + '">' + (n === "shoutout" ? "\u270e Write my shoutout" : "Get it \u00b7 " + fmtN(it.cost) + " pts") + "</button></div>";
    return h + "</div>";
  };
  function doBuy(id) {
    var it = itemOf(id), f = H.form || {}; if (!it) return;
    if (it.need === "shoutout") { if (!W.CABLE_SO) return toast("Shoutouts aren\u2019t ready yet. Try again in a moment."); H.m.close(); return W.CABLE_SO.open("new", { paid: 1, cost: it.cost }); }
    var b = { item: id, ph: ph(), kids: kids() ? 1 : 0 };
    if (it.need === "theme") { if (!f.theme) return toast("Pick a theme."); b.theme = f.theme; }
    if (it.need === "color") b.color = f.color;
    if (it.need === "card") { if (!f.card) return toast("Pick a card."); b.card = f.card; }
    if (it.need === "trade") { if (!f.give || !f.want) return toast("Pick a card to give and one to get."); b.give = f.give; b.want = f.want; }
    if (it.need === "movie" || it.need === "movienight") { if (!f.title) return toast("Type the movie title first."); b.title = f.title; b.date = f.date; if (it.need === "movienight") b.ch = f.ch; }
    if (it.need === "request") { if (!f.text) return toast("Write your request first."); b.text = f.text; b.kind = f.kind; }
    if (it.need === "party") { if (!f.title) return toast("Name your Watch Party first."); b.title = f.title; b.when = f.when; }
    if (it.need === "trophy") { if (!f.title) return toast("Name the trophy first."); b.title = f.title; }
    if (it.need === "text") { if (!f.text) return toast("Add the details first."); b.text = f.text; }
    var after = it.kind === "order" ? "It\u2019s waiting for approval. Not approved = points back." : it.kind === "plustime" ? "Cable+ turns on for your account on every device you\u2019re signed in to." : "It\u2019s yours right away.";
    confirmBox("Spend " + fmtN(it.cost) + " points on " + it.label + "?", after, "Spend " + fmtN(it.cost), function () {
      api("POST", "/shop/buy", b, function (err, j) {
        if (err) return toast(err, 4500);
        ME.pts = j.pts; if (j.inv) ME.inv = j.inv; if (j.unlocks) ME.unlocks = j.unlocks; if (j.plus_until) { ME.plus_until = j.plus_until; applyPlus(); }
        entSave(); bust("cardsme"); meLoad(); fire();
        if (j.pack && W.CABLE_CARDS && W.CABLE_CARDS._t && W.CABLE_CARDS._t.meLoad) try { W.CABLE_CARDS._t.meLoad(); } catch (e) {}
        toast(it.kind === "plustime" ? "\u2726 Cable+ is on until " + fdate(j.plus_until, true) + ". Enjoy!" : it.kind === "order" ? "\u2714 Sent for approval. Track it in My rewards." : j.pack ? "\ud83c\udccf Your pack is ready. Open it in Collectibles." : "\u2714 " + it.label + " is yours!", 5000);
        try { if (it.need === "theme" && W.CABLE_THEME) W.CABLE_THEME.set(b.theme); } catch (e) {}
        H.st = [{ v: "hub" }, { v: "points" }]; H.form = { tab: "mine" }; paint();
      });
    });
  }
  /* "Still watching?" about once every 6 hours of continuous live TV: the idle check (live points keep coming every 30 minutes) */
  var ASK = null, askWait = 0;
  function stillAsk() {
    if (ASK || !tok()) return;
    if (CX.top() || H) { askWait = Date.now(); return; }
    var answered = false;
    var m = ASK = CX.modal({ cls: "cp-still", label: "Still watching?", onClose: function () { ASK = null; clearTimeout(t); if (!answered) askSnooze = Date.now() + 30 * 60000; } });
    m.render('<div class="cx-h">\ud83d\udcfa Still watching?</div><div class="cx-sub">You\u2019ve been watching live TV for a while. Tap to keep earning Cable Points.</div><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-y="1">\u2714 Yes, still watching</button><button type="button" class="cx-f cx-b" data-y="0">Not now</button></div>');
    var t = setTimeout(function () { m.close(); }, 90000); // no answer in 90 s: nobody is watching, ask again in 30 minutes
    m.box.addEventListener("click", function (e) { var b = e.target.closest("[data-y]"); if (!b) return; var y = b.getAttribute("data-y") === "1"; answered = y; m.close(); if (!y) return;
      liveOk = Date.now(); askSnooze = 0; liveTap(false); });
  }
  /* On Demand: a title earns once it is 90% watched (the worker checks the time it really took, from this start) */
  var OD = { tid: "", sent: 0, done: 0, at: 0 };
  function odTick() {
    var c = C(); if (!tok() || !c || !c.S || !c.S.vod || c.S.vod.lr || !(c.S.vod.i >= 0)) { OD.tid = ""; return; }
    var r = null; try { r = c.G(c.S.vod.i); } catch (e) {} if (!r || !r[0] || /#ad$/.test(r[0])) return;
    var v = D.getElementById("hls"); if (!v || !isFinite(v.duration) || !(v.duration > 60)) return;
    var tid = odCode(r[0]).slice(0, 120);
    if (tid !== OD.tid) {
      var o = null; try { o = c.V(c.S.vod.i); } catch (e) {}
      var isEp = !!(o && o.sh >= 0), tt = ""; try { var sh = isEp && c.shows ? c.shows()[o.sh] : null; tt = sh ? sh.n + " \u2013 " + o.t : (o && o.t) || r[1]; } catch (e) { tt = r[1]; }
      OD = { tid: tid, sent: 0, done: 0, at: Date.now(), kind: isEp ? "ep" : "movie", dur: Math.round(v.duration), title: String(tt || "").slice(0, 80) };
      api("POST", "/earn/od/start", { tid: tid, kind: OD.kind, dur: OD.dur, pos: Math.floor(v.currentTime || 0), title: OD.title }, function (err, j) { if (!err) { OD.sent = 1; if (j && j.done_today) OD.done = 1; } });
      return;
    }
    if (!OD.sent || OD.done || v.currentTime < v.duration * 0.9) return;
    OD.done = 1;
    api("POST", "/earn/od/done", { tid: tid, pos: Math.floor(v.currentTime), title: OD.title, ph: ph() }, function (err, j) {
      if (err || !j) return;
      if (j.got) { toast("\ud83c\udfac +" + j.got + " Cable Points \u00b7 " + (OD.kind === "movie" ? "movie" : "episode") + " finished", 3500); if (ME) { ME.pts = j.pts; ME.today = j.today; } fire(); }
      else if (j.capped) toast("Daily points cap reached. More tomorrow!", 3000);
    });
  }
  setInterval(function () { try { odTick(); if (askWait && !CX.top() && !H) { askWait = 0; stillAsk(); } } catch (e) {} }, 5000);
  function redeem(id) {
    var r = null; ((ME && ME.redeem) || []).forEach(function (x) { if (x.id === id) r = x; });
    if (!r) return;
    if (ME.pts < r.cost) return toast("You need " + fmtN(r.cost) + " points for " + r.label + ".");
    confirmBox("Redeem " + fmtN(r.cost) + " points for " + r.label + "?", "Cable+ turns on for your account on every device you\u2019re signed in to.", "Redeem", function () {
      api("POST", "/redeem", { id: id }, function (err, j) {
        if (err) return toast(err, 4000);
        ME.pts = j.pts; ME.plus_until = j.plus_until; applyPlus(); meLoad(); toast("\u2726 Cable+ is on until " + fdate(j.plus_until, true) + ". Enjoy!", 5000); paint();
      });
    });
  }
  function confirmBox(title, sub, yes, fn) {
    var m = CX.modal({ cls: "cp-conf", label: title });
    m.render('<div class="cx-h">' + esc(title) + '</div><div class="cx-sub">' + esc(sub) + '</div><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-y="1">' + esc(yes) + '</button><button type="button" class="cx-f cx-b" data-y="0">Cancel</button></div>');
    m.box.addEventListener("click", function (e) { var b = e.target.closest("[data-y]"); if (!b) return; m.close(); if (b.getAttribute("data-y") === "1") fn(); });
  }

  /* ---------- Pick 'Em ---------- */
  function pk(done) { return get("pk", "/pickem" + (ph() ? "?ph=" + ph() : ""), done, 15000); }
  function nextEvent() { var c = cache.pk && cache.pk.j; if (!c) return null; var e = null; (c.events || []).forEach(function (x) { if (x.status !== "final" && (!e || x.starts < e.starts)) e = x; }); return e; }
  V.pickem = function (a, done) {
    var c = pk(done), h = '<div class="cx-h">\ud83c\udfc6 Pick \u2019Em</div><div class="cx-sub">Pick the winners before the show starts. Picks lock when it begins. ' + esc((c.j && c.j.season) || "") + "</div>";
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var L = c.j.events || [], open = L.filter(function (e) { return e.status !== "final"; }), fin = L.filter(function (e) { return e.status === "final"; }).reverse();
    if (!tok()) h += signBox("make picks");
    h += '<div class="cp-body"><div class="cx-row"><button type="button" class="cx-f cx-b" data-cp="board:season">\ud83d\udcca Season leaderboard</button><button type="button" class="cx-f cx-b" data-cp="go:leagues">\ud83d\udc65 Leagues' + (plus() ? "" : " \u2726") + "</button></div>";
    if (!open.length && !fin.length) h += '<div class="cp-empty">No Pick \u2019Em events yet. The next big show will show up here.</div>';
    open.forEach(function (e, i) { h += evRow(e, c.j.mine && c.j.mine[e.id], i === 0); });
    if (fin.length) h += "<h3>Final results</h3>" + fin.slice(0, 8).map(function (e) { return evRow(e, c.j.mine && c.j.mine[e.id]); }).join("");
    return h + "</div>";
  };
  function evRow(e, mine, auto) {
    var n = 0; if (mine && mine.m) for (var k in mine.m) n++;
    var st = e.status === "final" ? "Final" : e.locked ? "Locked \u00b7 live now" : "Picks lock " + fdate(e.starts, true);
    return '<button type="button" class="cx-f cp-ev' + (auto ? " cx-auto" : "") + '" data-cp="ev:' + esc(e.id) + '"><b>' + esc(e.title) + "</b><small>" + esc(st) + (e.sub ? " \u00b7 " + esc(e.sub) : "") + "</small><em>" + (n ? n + "/" + e.matches.length + " picked" : e.locked ? "" : "Make your picks") + "</em></button>";
  }
  V.ev = function (id, done) {
    var c = pk(done), e = null;
    if (c.j) (c.j.events || []).forEach(function (x) { if (x.id === id) e = x; });
    if (!e) return c.j ? errBox("That event is gone.") : busy();
    var mine = (H.draft && H.draft.e === id) ? H.draft : null;
    if (!mine) { var sv = c.j.mine && c.j.mine[id]; mine = H.draft = { e: id, m: sv && sv.m ? JSON.parse(JSON.stringify(sv.m)) : {}, dbl: (sv && sv.dbl) || "", dirty: 0 }; }
    var lock = e.locked || e.status === "final", pro = plus() && !kids();
    var h = '<div class="cx-h">' + esc(e.title) + '</div><div class="cx-sub">' + esc(e.sub || "") + (e.sub ? " \u00b7 " : "") + (e.status === "final" ? "Final results" : lock ? "Picks are locked. Results come in as it happens." : "Picks lock " + esc(fdate(e.starts, true)) + " (" + left(e.starts - Date.now()) + ")") + "</div>";
    if (!tok() && !lock) h += signBox("make picks");
    h += '<div class="cp-body">';
    if (!lock && tok()) h += '<div class="cp-tip">' + (pro ? "\u2726 Pick \u2019Em Pro: press \u2605 on one match to make it your double-points pick." : "\u2726 Cable+ members get one double-points pick per event.") + "</div>";
    e.matches.forEach(function (m, mi) {
      var my = mine.m[m.id];
      h += '<div class="cp-m"><div class="cp-q">' + esc(m.q) + (mine.dbl === m.id ? ' <span class="cp-x2">\u2605 2x</span>' : "") + '</div><div class="cp-opts">' + m.opts.map(function (o, oi) {
        var cls = "cx-f cp-opt" + (my === oi ? " on" : "") + (m.w === oi ? " win" : "") + (m.w != null && my === oi && m.w !== oi ? " lose" : "") + (!lock && mi === 0 && oi === 0 ? " cx-auto" : "");
        var mo = lock && H.mull && H.mull.e === e.id && H.mull.mi === mi && m.w == null && my !== oi; // choosing the mulligan pick
        return '<button type="button" class="' + cls + (mo ? " mo" : "") + '" data-cp="' + (mo ? "mopt:" + mi + ":" + oi : lock || !tok() ? "noop" : "opt:" + mi + ":" + oi) + '"' + ((lock && !mo) || !tok() ? ' aria-disabled="true"' : "") + ">" + (m.w === oi ? "\u2714 " : "") + esc(o) + "</button>";
      }).join("") + (lock && e.status !== "final" && tok() && m.w == null && invN("mulligan") > 0 && !(H.mull && H.mull.e === e.id && H.mull.mi === mi) ? '<button type="button" class="cx-f cp-opt cp-mul" data-cp="mull:' + mi + '">\u21ba Mulligan (' + invN("mulligan") + ")</button>" : "") + (!lock && tok() ? '<button type="button" class="cx-f cp-opt cp-dbl' + (mine.dbl === m.id ? " on" : "") + '" data-cp="dbl:' + mi + '" aria-label="Double points">\u2605</button>' : "") + "</div></div>";
    });
    h += '<div class="cx-row">' + (!lock && tok() ? '<button type="button" class="cx-f cx-b pri" data-cp="save">' + (mine.dirty ? "Save my picks" : "\u2714 Picks saved") + "</button>" : "") +
      '<button type="button" class="cx-f cx-b' + (lock ? " cx-auto" : "") + '" data-cp="board:' + esc(e.id) + '">\ud83d\udcca Leaderboard</button></div>';
    return h + "</div>";
  };
  function optTap(mi, oi) {
    var e = evOf(H.draft.e); if (!e) return; var m = e.matches[mi]; if (!m) return;
    H.draft.m[m.id] = oi; H.draft.dirty = 1; paint('[data-cp="opt:' + mi + ":" + oi + '"]');
  }
  function dblTap(mi) {
    if (!plus()) { toast("Double-points picks are a Cable+ feature."); return; }
    var e = evOf(H.draft.e); if (!e) return; var m = e.matches[mi];
    if (H.draft.m[m.id] == null) return toast("Pick a winner for this match first.");
    H.draft.dbl = H.draft.dbl === m.id ? "" : m.id; H.draft.dirty = 1; paint('[data-cp="dbl:' + mi + '"]');
  }
  function evOf(id) { var c = cache.pk && cache.pk.j, e = null; if (c) (c.events || []).forEach(function (x) { if (x.id === id) e = x; }); return e; }
  function savePicks() {
    var d = H.draft; if (!d) return;
    api("POST", "/pickem/pick", { e: d.e, m: d.m, dbl: d.dbl, ph: ph() }, function (err, j) {
      if (err) return toast(err, 4000);
      d.dirty = 0; var c = cache.pk && cache.pk.j; if (c) { c.mine = c.mine || {}; c.mine[d.e] = j.mine; }
      toast("\u2714 Picks saved. Good luck!"); paint('[data-cp="save"]');
    });
  }
  V.board = function (a, done) {
    var p = String(a || "season").split("|"), e = p[0], l = p[1] || "", c = get("bd:" + a, "/pickem/board?e=" + encodeURIComponent(e) + (l ? "&l=" + l : ""), done, 15000);
    var ev = e === "season" ? null : evOf(e), lg = null; if (l && cache.pk && cache.pk.j) (cache.pk.j.leagues || []).forEach(function (x) { if (x.code === l) lg = x; });
    var h = '<div class="cx-h">\ud83d\udcca ' + esc(lg ? lg.name : ev ? ev.title : "Season leaderboard") + '</div><div class="cx-sub">' + (lg ? "League " + esc(l) + " \u00b7 " : "") + (ev ? "This event" : esc((cache.pk && cache.pk.j && cache.pk.j.season) || "All events this season")) + "</div>";
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    h += '<div class="cp-body">';
    if (c.j.me) h += '<div class="cp-tip">You\u2019re #' + c.j.me.r + " of " + c.j.total + " with " + fmtN(c.j.me.s) + " points.</div>";
    if (!c.j.rows.length) h += '<div class="cp-empty">No picks scored yet.</div>';
    h += '<div class="cp-list">' + c.j.rows.map(function (r, i) {
      return '<div class="cp-li cx-f' + (r.me ? " me" : "") + (i === 0 ? " cx-auto" : "") + '" tabindex="0"><span><i class="cp-rk">' + r.r + "</i>" + esc(r.n) + (r.tr ? " \ud83e\udd47" : "") + "<small>" + r.right + " right</small></span><b>" + fmtN(r.s) + "</b></div>";
    }).join("") + "</div>";
    return h + "</div>";
  };
  V.leagues = function (a, done) {
    var c = pk(done), h = '<div class="cx-h">\ud83d\udc65 Private leagues</div><div class="cx-sub">Play Pick \u2019Em against friends. Cable+ members start a league; anyone signed in can join with its 6-letter code.</div>';
    if (!tok()) return h + signBox("join a league");
    if (!c.j) return h + busy();
    var L = c.j.leagues || [];
    h += '<div class="cp-body"><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cp="ljoin">Join with a code</button>' + (plus() ? '<button type="button" class="cx-f cx-b" data-cp="lnew">\u2726 Start a league</button>' : '<button type="button" class="cx-f cx-b" data-cp="join">\u2726 Start a league (Cable+)</button>') + "</div>";
    if (!L.length) h += '<div class="cp-empty">You\u2019re not in a league yet.</div>';
    L.forEach(function (x) {
      h += '<div class="cp-lg"><button type="button" class="cx-f cp-ev" data-cp="board:season|' + esc(x.code) + '"><b>' + esc(x.name) + "</b><small>Code " + esc(x.code) + " \u00b7 " + x.n + (x.n === 1 ? " player" : " players") + (x.mine ? " \u00b7 yours" : "") + "</small><em>Standings</em></button>" +
        (x.mine ? '<button type="button" class="cx-f cx-b" data-cp="lshare:' + esc(x.code) + '">Invite</button>' : "") + '<button type="button" class="cx-f cx-b" data-cp="lleave:' + esc(x.code) + '">Leave</button></div>';
    });
    return h + "</div>";
  };
  function leagueAct(kind, code) {
    if (kind === "new") return textIn("Name your league", "", 40, "Friday Night Picks", function (v) {
      api("POST", "/league/create", { name: v, ph: ph() }, function (err, j) { if (err) return toast(err, 4000); cache.pk && cache.pk.j && (cache.pk.j.leagues = j.leagues); toast("League started. Code " + j.code); paint(); });
    });
    if (kind === "join") return textIn("League code", "", 6, "6 letters", function (v) {
      api("POST", "/league/join", { code: v }, function (err, j) { if (err) return toast(err, 4000); cache.pk && cache.pk.j && (cache.pk.j.leagues = j.leagues); toast("You joined league " + j.code + "."); paint(); });
    }, "ABCDEFGHJKLMNPQRSTUVWXYZ");
    if (kind === "leave") return confirmBox("Leave league " + code + "?", "You can join again with the code.", "Leave", function () {
      api("POST", "/league/leave", { code: code }, function (err, j) { if (err) return toast(err); cache.pk && cache.pk.j && (cache.pk.j.leagues = j.leagues); paint(); });
    });
    if (kind === "share") return shareBox("Join my Cable Pick \u2019Em league", "Open Cable \u203a Cable Play \u203a Pick \u2019Em \u203a Leagues and enter code " + code + ".", SITE + "/?play=leagues&league=" + code, code);
  }

  /* ---------- text entry (on-screen keyboard on TVs, a normal field elsewhere) ---------- */
  function textIn(title, val, max, ph0, cb, chars) {
    var v = String(val || ""), A = (chars || "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789").split("");
    var m = CX.modal({ cls: "cp-kbd", label: title });
    function draw(focus) {
      var h = '<div class="cx-h">' + esc(title) + "</div>";
      if (isTV()) {
        h += '<div class="cp-kv">' + (v ? esc(v) : '<span class="ph">' + esc(ph0 || "") + "</span>") + '<i class="cp-car"></i></div><div class="cp-keys">' +
          A.map(function (c) { return '<button type="button" class="cx-f cp-key" data-k="' + c + '">' + c + "</button>"; }).join("") +
          (chars ? "" : '<button type="button" class="cx-f cp-key wide" data-k=" ">Space</button>') + '<button type="button" class="cx-f cp-key wide" data-k="del">\u232b Delete</button></div>';
      } else h += '<input class="cx-in cx-f" id="cp-tin" maxlength="' + max + '" value="' + esc(v) + '" placeholder="' + esc(ph0 || "") + '" autocomplete="off"' + (chars ? ' autocapitalize="characters"' : "") + ">";
      h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri" data-k="ok">OK</button><button type="button" class="cx-f cx-b" data-k="x">Cancel</button></div>';
      m.render(h, focus || (isTV() ? ".cp-key" : "#cp-tin"));
      if (!isTV()) setTimeout(function () { var i = m.box.querySelector("#cp-tin"); if (i) try { i.focus(); } catch (e) {} }, 50);
    }
    draw();
    m.box.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target && e.target.id === "cp-tin") { e.preventDefault(); done(); } });
    function done() { var i = m.box.querySelector("#cp-tin"); if (i) v = i.value; v = v.replace(/^\s+|\s+$/g, ""); if (chars) v = v.toUpperCase(); if (!v) return toast("Type something first."); m.close(); cb(v); }
    m.box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-k]"); if (!b) return; var k = b.getAttribute("data-k");
      if (k === "ok") return done(); if (k === "x") return m.close();
      if (k === "del") v = v.slice(0, -1); else if (v.length < max) v += (chars ? k : (v && v.slice(-1) !== " " ? k.toLowerCase() : k));
      draw('[data-k="' + (k === " " ? " " : k) + '"]');
    });
  }

  /* ---------- Request Line (Cable+) ---------- */
  V.req = function (a, done) {
    var h = '<div class="cx-h">\ud83d\udcde Request Line</div><div class="cx-sub">Ask for a show or a channel. You\u2019ll hear back here within 48 hours.</div>';
    if (kids()) return h + errBox("The Request Line isn\u2019t available on Kids profiles.");
    if (!plus()) return h + plusLock("The Request Line", "Members ask for the shows and channels they want on Cable, and get an answer within 48 hours.");
    if (!tok()) return h + signBox("use the Request Line");
    var c = get("req", "/req", done, 30000), k = (H.form && H.form.kind) || "show";
    h += '<div class="cp-body"><div class="cx-row"><button type="button" class="cx-f cx-b' + (k === "show" ? " pri" : "") + '" data-cp="rk:show">A show or movie</button><button type="button" class="cx-f cx-b' + (k === "channel" ? " pri" : "") + '" data-cp="rk:channel">A channel</button></div>';
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cp="rsend">\u270e Write my request</button></div>';
    if (!c.j) return h + (c.err ? errBox(c.err) : busy()) + "</div>";
    if (c.j.items.length) h += "<h3>Your requests</h3>";
    h += '<div class="cp-list">' + c.j.items.map(function (x) {
      return '<div class="cp-li cx-f" tabindex="0"><span>' + esc(x.text) + "<small>" + (x.kind === "channel" ? "Channel" : "Show") + " \u00b7 sent " + esc(fdate(x.t)) + (x.note ? " \u00b7 \u201c" + esc(x.note) + "\u201d" : "") + '</small></span><b class="cp-s ' + esc(x.status) + '">' + (x.status === "received" ? "Received" : x.status === "approved" ? "Approved" : "Declined") + "</b></div>";
    }).join("") + "</div>";
    return h + "</div>";
  };
  function reqSend() {
    var k = (H.form && H.form.kind) || "show";
    textIn(k === "channel" ? "Which channel?" : "Which show or movie?", "", 200, k === "channel" ? "e.g. Nickelodeon in the 90s" : "e.g. The Fresh Prince of Bel-Air", function (v) {
      api("POST", "/req", { kind: k, text: v, ph: ph() }, function (err, j) {
        if (err) return toast(err, 4500);
        cache.req = { t: Date.now(), j: { items: j.items } }; toast("\u2714 Request sent. We\u2019ll answer within 48 hours."); paint();
      });
    });
  }

  /* ---------- First Look ---------- */
  function flLoad() {
    var c = lsg("cable_play_fl", null); if (c && c.items) FL = c.items;
    api("GET", "/firstlook", null, function (err, j) { if (!err && j && j.items) { FL = j.items.filter(function (x) { return x.id !== "afterdark"; }); lss("cable_play_fl", { items: FL, t: Date.now() }); fire(); } });
  }
  function firstLook(id) { // -> {opens, label, locked} while not yet open to everyone, else null
    for (var i = 0; i < FL.length; i++) if (FL[i].id === id && id !== "afterdark" && FL[i].opens > now()) return { opens: FL[i].opens, label: FL[i].label, kind: FL[i].kind, locked: !plus() && !hasU("pass:flpass") };
    return null;
  }
  function flCard(x) {
    var m = CX.modal({ cls: "cp-flc", label: "First Look" });
    m.render('<div class="cp-fl"><span class="cp-flb">\u2726 FIRST LOOK</span><div class="cx-h">' + esc(x.label || "New on Cable") + '</div><div class="cx-sub">Cable+ members are watching this now. <b>Opens to everyone ' + esc(fdate(x.opens)) + '</b>.</div><div class="cx-row" style="justify-content:center"><button type="button" class="cx-f cx-b pri cx-auto" data-f="join">\ud83d\udd11 Join Cable+</button><button type="button" class="cx-f cx-b" data-f="x">OK</button></div></div>');
    m.box.addEventListener("click", function (e) { var b = e.target.closest("[data-f]"); if (!b) return; m.close(); if (b.getAttribute("data-f") === "join") CX.nag("First Look"); });
  }
  V.fl = function () {
    var h = '<div class="cx-h">\u2726 First Look</div><div class="cx-sub">New arrivals Cable+ members get first.</div><div class="cp-body">';
    if (!FL.length) return h + '<div class="cp-empty">Nothing in First Look right now.</div></div>';
    return h + '<div class="cp-list">' + FL.map(function (x, i) {
      var open = x.opens <= now();
      return '<div class="cp-li cx-f' + (i === 0 ? " cx-auto" : "") + '" tabindex="0"><span>' + esc(x.label || x.id) + "<small>" + (x.kind === "feature" ? "Feature" : "Channel") + '</small></span><b>' + (open ? "Open to everyone" : plus() || hasU("pass:flpass") ? "\u2726 Yours now" : "Opens " + esc(fdate(x.opens))) + "</b></div>";
    }).join("") + "</div>" + (plus() ? "" : '<div class="cx-row"><button type="button" class="cx-f cx-b pri" data-cp="join">\ud83d\udd11 Join Cable+</button></div>') + "</div>";
  };
  // channel gate: a First Look channel opens for members only until its date (never After Dark)
  function hookTune() {
    if (!CX.on) return;
    CX.on("tune", function (e, o, b) {
      try {
        if (!b || !b.length) return; var i = ((+e % b.length) + b.length) % b.length, ch = b[i]; if (!ch || ch.id === "afterdark") return;
        var f = firstLook(ch.id); if (!f || !f.locked) return;
        var c = C(), from = c && c.S ? c.S.ch : -1, step = i === (from + 1) % b.length ? 1 : i === (from - 1 + b.length) % b.length ? -1 : 0;
        if (step && c && c.S && c.S.started) { // channel up/down: hop over it
          toast("\u2726 " + (f.label || ch.name) + " is a First Look for Cable+ members. Opens to everyone " + fdate(f.opens) + ".", 4000);
          setTimeout(function () { try { c.tune(i + step); } catch (x) {} }, 30); return true;
        }
        if (!c || !c.S || !c.S.started || !c.S.playing) setTimeout(function () { try { if (!c.S.playing) c.tune(0); } catch (x) {} }, 400);
        flCard({ label: f.label || ch.name, opens: f.opens }); return true;
      } catch (x) {}
    });
  }

  /* ---------- Premiere Night (Cable+) ---------- */
  function owns() { try { return (W.CABLE_PERKS && W.CABLE_PERKS.owns && W.CABLE_PERKS.owns()) || []; } catch (e) { return []; } }
  function premDefault() { var d = new Date(Date.now() + 3600000); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d.getTime(); }
  V.prem = function (a, done) {
    var h = '<div class="cx-h">\ud83c\udfac Premiere Night</div><div class="cx-sub">Schedule a premiere on your own channel. Friends open your link, see the countdown, and everyone watches together when it starts.</div>';
    if (kids()) return h + errBox("Premiere Night isn\u2019t available on Kids profiles.");
    if (!plus()) return h + plusLock("Premiere Night", "Members premiere something on their own channel and watch it live with friends.");
    if (!tok()) return h + signBox("schedule a premiere");
    var f = H.form, O = owns(), c = get("pm", "/premieres", done, 30000);
    if (f.slot == null) { f.slot = O.length ? 0 : -1; f.start = premDefault(); f.title = f.title || ""; }
    h += '<div class="cp-body">';
    if (!O.length && isTV()) h += errBox("Set up your own channel first: Cable+ \u203a My Channels.");
    h += '<h3>Channel</h3><div class="cx-row">' + O.map(function (o, i) { return i > 2 ? "" : '<button type="button" class="cx-f cx-b' + (f.slot === i ? " pri" : "") + (i === 0 ? " cx-auto" : "") + '" data-cp="pslot:' + i + '">' + (9999 - i) + " \u00b7 " + esc(o.name || "My Channel") + "</button>"; }).join("") +
      (isTV() ? "" : '<button type="button" class="cx-f cx-b' + (f.slot === -1 ? " pri" : "") + '" data-cp="pslot:-1">A video link</button>') + "</div>";
    if (f.slot === -1 && !isTV()) h += '<input class="cx-in cx-f" data-in="src" placeholder="https://\u2026 (.m3u8, .mp4 or a YouTube link)" value="' + esc(f.src || "") + '" autocomplete="off">';
    h += '<h3>Title</h3><button type="button" class="cx-f cx-b cp-wide" data-cp="ptitle">' + (f.title ? esc(f.title) + " \u270e" : "\u270e Name your premiere") + "</button>";
    h += '<h3>Starts</h3><div class="cp-when"><button type="button" class="cx-f cx-b" data-cp="pt:-1440">\u2039 Day</button><b>' + esc(fdate(f.start, true)) + '</b><button type="button" class="cx-f cx-b" data-cp="pt:1440">Day \u203a</button></div><div class="cp-when"><button type="button" class="cx-f cx-b" data-cp="pt:-60">\u2212 1 hr</button><button type="button" class="cx-f cx-b" data-cp="pt:-15">\u2212 15 min</button><button type="button" class="cx-f cx-b" data-cp="pt:15">+ 15 min</button><button type="button" class="cx-f cx-b" data-cp="pt:60">+ 1 hr</button></div>';
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri" data-cp="psave">\ud83c\udfac Schedule premiere</button></div>';
    if (c.j && c.j.mine && c.j.mine.length) h += "<h3>Your premieres</h3>" + c.j.mine.map(function (p) {
      return '<div class="cp-lg"><button type="button" class="cx-f cp-ev" data-cp="pview:' + esc(p.id) + '"><b>' + esc(p.title) + "</b><small>" + esc(fdate(p.start, true)) + (p.chname ? " \u00b7 " + esc(p.chname) : "") + "</small><em>" + (p.start > Date.now() ? "in " + left(p.start - Date.now()) : "On now") + '</em></button><button type="button" class="cx-f cx-b" data-cp="pshare:' + esc(p.id) + '">Share</button><button type="button" class="cx-f cx-b" data-cp="pcancel:' + esc(p.id) + '">Cancel</button></div>';
    }).join("");
    return h + "</div>";
  };
  function premSave() {
    var f = H.form, O = owns(), src = "", nm = "";
    if (f.slot >= 0) { var o = O[f.slot]; if (!o) return toast("Pick a channel."); src = String(o.src || ""); nm = o.name || "My Channel"; }
    else { var i = H.m.box.querySelector('[data-in="src"]'); src = (i ? i.value : f.src || "").replace(/^\s+|\s+$/g, ""); nm = "Video link"; }
    if (!/^https:\/\//i.test(src)) { if (/^(PL|UU|UC)[A-Za-z0-9_-]{10,}$/.test(src)) src = "https://www.youtube.com/playlist?list=" + (src.indexOf("UC") === 0 ? "UU" + src.slice(2) : src); else return toast("That channel needs a video link that starts with https://", 4000); }
    if (!f.title) return toast("Give your premiere a title first.");
    api("POST", "/premiere", { title: f.title, start: f.start, slot: f.slot >= 0 ? String(9999 - f.slot) : "", chname: nm, src: src, ph: ph() }, function (err, j) {
      if (err) return toast(err, 4500);
      cache.pm = { t: Date.now(), j: { mine: j.mine } }; remember(j.id); toast("\ud83c\udfac Premiere scheduled!"); H.form = {}; premShare(j.id);
    });
  }
  function premLink(id) { return SITE + "/?premiere=" + id; }
  function premShare(id) {
    var p = null; ((cache.pm && cache.pm.j && cache.pm.j.mine) || []).forEach(function (x) { if (x.id === id) p = x; });
    shareBox("Share your premiere", (p ? p.title + " \u00b7 " + fdate(p.start, true) + ". " : "") + "Anyone with the link can watch with you, no Cable+ needed.", premLink(id), "");
  }
  function remember(id) { var L = lsg("cable_play_prem", []); if (L.indexOf(id) < 0) L.unshift(id); lss("cable_play_prem", L.slice(0, 10)); }
  // the countdown card everyone sees (?premiere=<id>), then the premiere itself, in sync
  var PC = null;
  function premOpen(id) {
    api("GET", "/premiere/" + encodeURIComponent(id), null, function (err, p) {
      if (err) return toast(err, 4000);
      remember(id); var skew = p.now ? p.now - Date.now() : 0;
      if (Date.now() + skew >= p.start) return premPlay(p, skew);
      if (PC && PC.open) PC.close();
      var m = PC = CX.modal({ cls: "cp-pc", label: "Premiere Night", onClose: function () { clearInterval(t); PC = null; } });
      function draw() {
        var ms = p.start - (Date.now() + skew);
        if (ms <= 0) { m.close(); return premPlay(p, skew); }
        var el = m.box.querySelector(".cp-cd"); if (el) { el.textContent = left(ms); return; }
        m.render('<div class="cp-pcb"><span class="cp-flb">\ud83c\udfac PREMIERE NIGHT</span><div class="cx-h">' + esc(p.title) + '</div><div class="cx-sub">Hosted by ' + esc(p.host) + (p.chname ? " on " + esc(p.chname) : "") + " \u00b7 " + esc(fdate(p.start, true)) + '</div><div class="cp-cdl">Starts in</div><div class="cp-cd">' + left(ms) + '</div><div class="cx-sub">Keep this open and it starts by itself for everyone at the same moment.</div>' + (p.seats && p.seats.length ? '<div class="cx-sub cp-seats">\ud83c\udf9f Reserved seats: ' + p.seats.map(esc).join(", ") + "</div>" : "") + '<div class="cx-row" style="justify-content:center"><button type="button" class="cx-f cx-b pri cx-auto" data-q="share">Share</button>' + (tok() && !kids() ? '<button type="button" class="cx-f cx-b" data-q="seat">\ud83c\udf9f Reserve a seat \u00b7 250 pts</button>' : "") + '<button type="button" class="cx-f cx-b" data-q="x">Close</button></div></div>');
      }
      var t = setInterval(draw, 1000); draw();
      m.box.addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (!b) return; if (b.getAttribute("data-q") === "seat") return seatBuy(p, m); if (b.getAttribute("data-q") === "x") m.close(); else shareBox("Share this premiere", p.title + " \u00b7 " + fdate(p.start, true), premLink(p.id), ""); });
    });
  }
  function seatBuy(p, m) { // Points Shop: a reserved seat with your name on this premiere + the VIP badge
    var it = itemOf("premseat"), cost = it ? it.cost : 250;
    confirmBox("Reserve a seat for " + fmtN(cost) + " points?", "Your name shows on this premiere\u2019s countdown, and you get the Premiere Night VIP badge.", "Reserve \u00b7 " + fmtN(cost), function () {
      api("POST", "/shop/buy", { item: "premseat", premiere: p.id, ph: ph() }, function (err, j) {
        if (err) return toast(err, 4500);
        if (ME) { ME.pts = j.pts; ME.unlocks = j.unlocks; entSave(); } toast("\ud83c\udf9f Seat reserved! See you at the premiere.", 4000);
        try { m.close(); } catch (e) {} premOpen(p.id); fire();
      });
    });
  }
  function srcOf(s, off) {
    s = String(s || ""); var m, o = Math.max(0, Math.floor(off || 0));
    if (/\.m3u8(\?|$)/i.test(s)) return { hls: s };
    if (/\.(mp4|m4v|webm)(\?|#|$)/i.test(s) || /archive\.org\/download\//i.test(s)) return { mp4: s };
    if ((m = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(s))) return { web: "https://www.youtube.com/embed/videoseries?list=" + m[1] + "&autoplay=1&start=" + o };
    if ((m = /(?:channel\/)(UC[A-Za-z0-9_-]{22})/.exec(s))) return { web: "https://www.youtube.com/embed/videoseries?list=UU" + m[1].slice(2) + "&autoplay=1&start=" + o };
    if ((m = /(?:youtu\.be\/|[?&]v=|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(s))) return { web: "https://www.youtube.com/embed/" + m[1] + "?autoplay=1&start=" + o };
    return null;
  }
  function premPlay(p, skew) {
    var off = (Date.now() + (skew || 0) - p.start) / 1000, s = srcOf(p.src, off);
    if (!s) return toast("This premiere\u2019s video can\u2019t play here.", 4000);
    var c = C(); try { if (c && c.sleepPic) c.sleepPic(); } catch (e) {}
    var m = CX.modal({ cls: "cx-ts cp-pp", label: p.title, sticky: true, onClose: function () { try { if (hl) hl.destroy(); } catch (e) {} try { var c2 = C(); if (c2 && c2.wake) c2.wake(); } catch (e) {} } }), hl = null;
    m.render('<div class="cp-ppv">' + (s.web ? '<iframe src="' + esc(s.web) + '" allow="autoplay; fullscreen; encrypted-media" allowfullscreen></iframe>' : '<video playsinline autoplay controls></video>') +
      '<div class="cp-ppt"><b>\ud83c\udfac ' + esc(p.title) + "</b> \u00b7 Premiere Night with " + esc(p.host) + '</div><button type="button" class="cx-f cx-b cp-ppx cx-auto" data-q="x">\u2715 Leave premiere</button></div>');
    m.box.addEventListener("click", function (e) { if (e.target.closest("[data-q]")) m.close(); });
    var v = m.box.querySelector("video"); if (!v) return;
    function seek() { try { var o2 = (Date.now() + (skew || 0) - p.start) / 1000; if (isFinite(v.duration) && v.duration > 0 && o2 > 2 && o2 < v.duration - 5) v.currentTime = o2; } catch (e) {} }
    v.addEventListener("loadedmetadata", seek);
    if (s.mp4) { v.src = s.mp4; v.play && v.play().catch(function () {}); return; }
    if (v.canPlayType("application/vnd.apple.mpegurl")) { v.src = s.hls; v.play && v.play().catch(function () {}); return; }
    hlsLib(function () { try { hl = new W.Hls(); hl.loadSource(s.hls); hl.attachMedia(v); hl.on(W.Hls.Events.MANIFEST_PARSED, function () { v.play().catch(function () {}); }); } catch (e) { toast("This premiere can\u2019t play here."); } });
  }
  function hlsLib(cb) { if (W.Hls) return cb(); var s = D.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.6.19/dist/hls.min.js"; s.onload = cb; s.onerror = function () { toast("Couldn\u2019t load the player."); }; D.head.appendChild(s); }

  /* ---------- share box (link + QR) ---------- */
  function qrLib(cb) { if (W.qrcode) return cb(); var s = D.createElement("script"); s.src = "qrcode.js?v=1"; s.onload = cb; s.onerror = function () {}; D.head.appendChild(s); }
  function shareBox(title, text, url, code) {
    if (!isTV() && navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ title: title, text: text, url: url }).catch(function () {}); return; }
    var m = CX.modal({ cls: "cp-share", label: title });
    m.render('<div class="cx-h">' + esc(title) + '</div><div class="cx-sub">' + esc(text) + '</div><div class="cp-shr"><div class="cp-qr"></div><div class="cp-url">' + esc(url) + (code ? "<br><b>" + esc(code) + "</b>" : "") + "</div></div>" +
      '<div class="cx-row">' + (isTV() ? "" : '<button type="button" class="cx-f cx-b pri cx-auto" data-s="copy">Copy link</button>') + '<button type="button" class="cx-f cx-b' + (isTV() ? " cx-auto" : "") + '" data-s="x">Done</button></div>');
    qrLib(function () { try { var q = W.qrcode(0, "M"); q.addData(url); q.make(); var el = m.box.querySelector(".cp-qr"); if (el) el.innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) {} });
    m.box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-s]"); if (!b) return;
      if (b.getAttribute("data-s") === "x") return m.close();
      copy(url);
    });
  }
  function copy(t) {
    try { navigator.clipboard.writeText(t).then(function () { toast("Link copied"); }, function () { toast(t, 6000); }); }
    catch (e) { toast(t, 6000); }
  }

  /* ---------- Share a Moment (On Demand player) ---------- */
  function vodNow() {
    var c = C(); if (!c || !c.S || !c.S.vod || c.S.vod.lr || !(c.S.vod.i >= 0)) return null;
    var r = null; try { r = c.G(c.S.vod.i); } catch (e) {} if (!r || !r[0] || /#ad$/.test(r[0]) || !/^https?:/i.test(r[0])) return null;
    var v = D.getElementById("hls"), t = v && isFinite(v.currentTime) ? Math.floor(v.currentTime) : 0, tt = "";
    try { var o = c.V(c.S.vod.i), sh = o && o.sh >= 0 && c.shows ? c.shows()[o.sh] : null; tt = sh ? sh.n + " \u2013 " + o.t : (o && o.t) || r[1]; } catch (e) { tt = r[1]; }
    return { url: r[0], t: t, title: String(tt || "On Demand").replace(/\s*\((19|20)\d\d\)$/, "") };
  }
  function odCode(u) { return u.indexOf("https://archive.org/download/") === 0 ? "ia:" + u.slice(29) : u; }
  function odUrl(c) { return c.indexOf("ia:") === 0 ? "https://archive.org/download/" + c.slice(3) : c; }
  function stamp(t) { var h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }
  function share() {
    var x = vodNow(); if (!x) return toast("Play an On Demand title to share a moment.");
    var url = SITE + "/?od=" + encodeURIComponent(odCode(x.url)) + "&t=" + x.t;
    shareBox("Share this moment", x.title + " at " + stamp(x.t) + ". The link opens it right here.", url, "");
  }
  function vodBtn() {
    var bar = D.getElementById("vodbar"); if (!bar) return;
    var btns = bar.querySelector(".vb-btns"); if (!btns) return;
    var b = btns.querySelector(".cp-shb"), ok = !!vodNow();
    if (!b) { b = D.createElement("button"); b.type = "button"; b.className = "fbtn cp-shb"; b.innerHTML = "\u2197 Share"; b.setAttribute("aria-label", "Share this moment");
      var cc = btns.querySelector('[data-v="cc"]'); btns.insertBefore(b, cc || null);
      b.addEventListener("click", function (e) { e.stopPropagation(); share(); }); }
    b.hidden = !ok; b.style.display = ok ? "" : "none";
  }
  function deepLinks() {
    var q = location.search, m = /[?&]od=([^&]+)/.exec(q), t = /[?&]t=(\d+)/.exec(q), pm = /[?&]premiere=([a-z0-9]{6,10})/.exec(q), pl = /[?&]play=(\w+)/.exec(q), lg = /[?&]league=([A-Za-z]{6})/.exec(q);
    if (!m && !pm && !pl) return;
    try { history.replaceState(null, "", location.pathname + q.replace(/[?&](od|t|premiere|play|league)=[^&]*/g, "").replace(/^&/, "?")); } catch (e) {}
    var n = 0, iv = setInterval(function () {
      var c = C(); if (++n > 400) return clearInterval(iv);
      if (!c || !c.S || !c.S.started || D.querySelector(".cx-who")) return;
      clearInterval(iv);
      if (pm) return premOpen(pm[1]);
      if (pl) { open(pl[1] === "leagues" ? "pickem" : pl[1]); if (pl[1] === "leagues") { go("leagues"); if (lg) setTimeout(function () { api("POST", "/league/join", { code: lg[1].toUpperCase() }, function (err, j) { if (err) return toast(err, 4000); cache.pk && cache.pk.j && (cache.pk.j.leagues = j.leagues); toast("You joined league " + j.code + "."); paint(); }); }, 300); } return; }
      openMoment(odUrl(decodeURIComponent(m[1])), t ? +t[1] : 0);
    }, 300);
  }
  function openMoment(url, sec) {
    if (/#ad$/.test(url)) return;
    var c = C(); if (!c) return;
    toast("Opening the shared moment\u2026", 2500);
    (c.odLoad ? c.odLoad() : Promise.resolve()).then(go2, go2);
    function go2() {
      var i = c.VIDX ? c.VIDX[url] : null;
      if (typeof i !== "number") return toast("That title isn\u2019t on Cable anymore.", 4000);
      try { c.Vi(i, null); } catch (e) { return; }
      if (!(sec > 0)) return;
      var tries = 0, iv = setInterval(function () {
        var v = D.getElementById("hls"); if (++tries > 60) return clearInterval(iv);
        if (!v || !(v.readyState >= 1) || !isFinite(v.duration) || !v.duration) return;
        clearInterval(iv); try { v.currentTime = Math.min(sec, Math.max(0, v.duration - 3)); toast("\u25b6 From " + stamp(sec), 2000); } catch (e) {}
      }, 500);
    }
  }

  /* ---------- Trivia Break ---------- */
  var TB = { shows: null, last: lsg("cable_play_tq", 0), start: Date.now(), asked: lsg("cable_play_tqx", []), box: null, prog: "", progAt: 0 };
  function trivOn() { return lsg("cable_trivia", 1) !== 0; }
  function trivShows() { if (TB.shows || TB.sl) return; TB.sl = 1; api("GET", "/trivia/shows", null, function (err, j) { TB.sl = 0; if (!err && j.shows) TB.shows = j.shows; }); }
  function showOf(title) {
    if (!TB.shows || !title) return ""; var t = String(title).toLowerCase();
    for (var i = 0; i < TB.shows.length; i++) { var s = TB.shows[i].toLowerCase(); if (t.indexOf(s) === 0 && !/[a-z0-9]/.test(t.charAt(s.length))) return TB.shows[i]; }
    return "";
  }
  function trivTick() {
    if (!trivOn() || TB.box || H || CX.top()) return;
    var c = C(); if (!c || !c.S || !c.S.started || c.S.mode !== "tv" || c.S.vod || c.S.asleep || D.hidden || !c.S.playing) return;
    var ch = c.CH[c.S.ch]; if (!ch || !ch.seq || (ch.hls && ch.hls.length) || ch.web || ch.adult || ch.id === "afterdark") return;
    var every = (+CFG.trivia.every_min || 20) * 6e4, first = (+CFG.trivia.first_min || 6) * 6e4;
    if (Date.now() - TB.start < first || Date.now() - TB.last < every) return;
    if (!TB.shows) return trivShows();
    var p = null; try { p = W.__cableProgAt && W.__cableProgAt(ch.id, now() / 1000); } catch (e) {}
    if (!p || p.ov) return;
    var key = ch.id + ":" + p.start; if (TB.prog !== key) { TB.prog = key; TB.progAt = Date.now(); return; }
    if (Date.now() - TB.progAt < 3 * 6e4 || p.end - now() / 1000 < 120) return; // give the show a few minutes; not in its last 2
    var s = showOf(p.t); if (!s) return;
    TB.last = Date.now(); lss("cable_play_tq", TB.last);
    api("GET", "/trivia/q?s=" + encodeURIComponent(s) + "&x=" + TB.asked.slice(-30).join(","), null, function (err, q) { if (!err && q && q.id) trivShow(q); });
  }
  function trivShow(q) {
    TB.asked.push(q.id); TB.asked = TB.asked.slice(-60); lss("cable_play_tqx", TB.asked);
    var html = '<div class="cp-tqh">\u2753 Trivia Break \u00b7 ' + esc(q.s) + '</div><div class="cp-tqq">' + esc(q.q) + '</div><div class="cp-tqa">' + q.a.map(function (a, i) { return '<button type="button" class="cx-f cp-tqb' + (i === 0 ? " cx-auto" : "") + '" data-ta="' + i + '">' + esc(a) + "</button>"; }).join("") +
      '</div><div class="cp-tqf">' + (tok() && invN("lifeline") > 0 ? '<button type="button" class="cx-f cp-tql" data-ta="ll">\ud83d\udedf Lifeline (' + invN("lifeline") + ")</button>" : "") + '<button type="button" class="cx-f cp-tql" data-ta="x">Not now</button><button type="button" class="cx-f cp-tql" data-ta="off">Turn off trivia</button>' + (tok() ? "" : '<span>Sign in to earn points for right answers</span>') + "</div>";
    var box, closeIt, m = null;
    if (isTV()) { m = CX.modal({ cls: "cp-tqm", label: "Trivia Break", onClose: function () { TB.box = null; clearTimeout(auto); } }); m.render(html); box = m.box; closeIt = function () { m.close(); }; }
    else { box = D.createElement("div"); box.className = "cp-tq"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Trivia Break"); box.innerHTML = html; D.body.appendChild(box); closeIt = function () { if (box.parentNode) box.parentNode.removeChild(box); TB.box = null; clearTimeout(auto); }; }
    TB.box = box;
    var auto = setTimeout(closeIt, 30000), done = 0;
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-ta]"); if (!b) return; e.stopPropagation();
      var a = b.getAttribute("data-ta");
      if (a === "x") return closeIt();
      if (a === "ll") { if (done) return; b.disabled = true; return api("POST", "/trivia/lifeline", { id: q.id }, function (err, j) { if (err) return toast(err, 3500); (j.hide || []).forEach(function (i) { var x = box.querySelectorAll(".cp-tqb")[i]; if (x) { x.className += " gone"; x.disabled = true; x.setAttribute("aria-disabled", "true"); } }); if (ME && ME.inv) { ME.inv.lifeline = j.left; entSave(); } b.parentNode && b.parentNode.removeChild(b); var f0 = box.querySelector('.cp-tqb:not(.gone)'); try { if (f0 && CX.isTV()) f0.focus(); } catch (x2) {} }); }
      if (a === "off") { lss("cable_trivia", 0); toast("Trivia Break is off. Turn it back on in Settings."); try { CX.settingsRe("trivia"); } catch (x) {} return closeIt(); }
      if (done) return; done = 1; clearTimeout(auto);
      api("POST", "/trivia/a", { id: q.id, c: +a }, function (err, j) {
        if (err) { toast(err); return closeIt(); }
        [].forEach.call(box.querySelectorAll(".cp-tqb"), function (x, i) { if (i === j.c) x.className += " win"; else if (i === +a) x.className += " lose"; });
        var f = box.querySelector(".cp-tqf"); if (f) f.innerHTML = '<span class="cp-tqr">' + (j.ok ? "\u2714 Right!" + (j.got ? " +" + j.got + " Cable Points" : "") : "\u2716 Not quite.") + "</span>";
        if (j.ok && j.got && ME) { ME.pts = j.pts; fire(); }
        auto = setTimeout(closeIt, 4000);
      });
    });
  }
  setInterval(function () { try { trivTick(); } catch (e) {} }, 20000);

  /* ---------- Cable Bingo ---------- */
  function bingoNow() {
    if (kids()) return null;
    var c = C(); if (!c || !c.S || !c.S.started || c.S.vod) return null;
    var ch = c.CH[c.S.ch]; if (!ch || ch.id === "afterdark" || ch.adult) return null;
    var rule = null; ((CFG.bingo && CFG.bingo.channels) || []).forEach(function (x) { if (x.ch === ch.id) rule = x; }); if (!rule) return null;
    var p = null; try { p = W.__cableProgAt && W.__cableProgAt(ch.id, now() / 1000); } catch (e) {} if (!p || !p.start) return null;
    if (rule.match) { try { if (!new RegExp(rule.match, "i").test(p.t || "")) return null; } catch (e) { return null; } }
    var title = String(p.t || ch.name).split(" - ")[0];
    return { ch: ch.id, chname: ch.name, num: ch.n, title: title, full: p.t, start: Math.floor(p.start), end: p.end, air: ch.id + ":" + Math.floor(p.start) };
  }
  function card(air) {
    var L = (CFG.bingo && CFG.bingo.squares) || [], seed = hash(air + "|" + devId()), a = L.slice(), out = [];
    for (var i = a.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) >>> 0; var j = seed % (i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    for (var k = 0; k < 24 && k < a.length; k++) out.push(a[k]);
    out.splice(12, 0, "FREE");
    return out;
  }
  function lines(mk) {
    var s = {}; mk.forEach(function (x) { s[x] = 1; }); s[12] = 1; var r = false, i, j;
    for (i = 0; i < 5; i++) { var a = true, b = true; for (j = 0; j < 5; j++) { if (!s[i * 5 + j]) a = false; if (!s[j * 5 + i]) b = false; } if (a || b) r = true; }
    if ([0, 6, 12, 18, 24].every(function (x) { return s[x]; }) || [4, 8, 12, 16, 20].every(function (x) { return s[x]; })) r = true;
    return r;
  }
  function bstate(air) { var S = lsg("cable_bingo", {}); return S[air] || { mk: [], won: 0 }; }
  function bsave(air, st) { var S = lsg("cable_bingo", {}), k, n = 0; S[air] = st; for (k in S) n++; if (n > 12) { var ks = Object.keys(S).sort(function (x, y) { return (S[x].t || 0) - (S[y].t || 0); }); delete S[ks[0]]; } st.t = Date.now(); lss("cable_bingo", S); }
  V.bingo = function (a, done) {
    var h = '<div class="cx-h">\ud83c\udfaf Cable Bingo</div>';
    if (kids()) return h + errBox("Cable Bingo isn\u2019t on Kids profiles.");
    var b = bingoNow();
    if (!b) {
      var L = ((CFG.bingo && CFG.bingo.channels) || []).map(function (x) { var c = C(), n = ""; if (c) for (var i = 0; i < c.CH.length; i++) if (c.CH[i].id === x.ch) n = c.CH[i].n + " " + c.CH[i].name; return n; }).filter(Boolean);
      return h + '<div class="cx-sub">Bingo cards come out during live wrestling and other big shows. Tune to one and open Cable Bingo.</div><div class="cp-body"><h3>Bingo channels</h3><div class="cx-row">' + L.map(function (n, i) { return '<span class="cp-chip cx-f' + (i === 0 ? " cx-auto" : "") + '" tabindex="0">' + esc(n) + "</span>"; }).join("") + "</div></div>";
    }
    if (!(CFG.bingo.squares || []).length) return h + busy();
    var cd = card(b.air), st = bstate(b.air), bingo = lines(st.mk), w = get("bw:" + b.air, "/bingo/winners?air=" + encodeURIComponent(b.air), done, 20000);
    h += '<div class="cx-sub">' + esc(b.title) + " on " + esc(b.num + " " + b.chname) + ". Tap a square when it happens. Five in a row wins.</div><div class=\"cp-body\"><div class=\"cp-bg\">" + cd.map(function (s, i) {
      var on = i === 12 || st.mk.indexOf(i) >= 0;
      return '<button type="button" class="cx-f cp-sq' + (on ? " on" : "") + (i === 12 ? " free" : "") + (st.fs === i ? " fs" : "") + (i === 6 ? " cx-auto" : "") + '" data-cp="' + (i === 12 ? "noop" : "sq:" + i) + '">' + esc(s) + "</button>";
    }).join("") + "</div>";
    h += '<div class="cx-row">' + (st.won ? '<span class="cp-chip win">\ud83c\udf89 You got BINGO' + (st.place ? " \u00b7 #" + st.place : "") + "</span>" : bingo ? '<button type="button" class="cx-f cx-b pri cp-big" data-cp="bingo">\ud83c\udf89 BINGO!</button>' : '<span class="cp-chip">Mark five in a row to win</span>') + '' + (!st.won && tok() && invN("bingofree") > 0 && typeof st.fs !== "number" ? '<button type="button" class="cx-f cx-b" data-cp="bfree">\u2b50 Free square (' + invN("bingofree") + ")</button>" : "") + '<button type="button" class="cx-f cx-b" data-cp="bclear">New card marks</button></div>';
    var WL = w.j ? w.j.winners : [];
    h += "<h3>Winners this airing</h3>" + (WL.length ? '<ol class="cp-win">' + WL.slice(0, 20).map(function (x) { return "<li>" + esc(x.name) + "</li>"; }).join("") + "</ol>" : '<div class="cp-empty">No BINGOs yet. Be first!</div>');
    if (!tok()) h += '<div class="cx-sub">Sign in to get Cable Points for a win. Signed out, you play as a guest.</div>';
    return h + "</div>";
  };
  function sqTap(i) {
    var b = bingoNow(); if (!b) return paint();
    var st = bstate(b.air); if (st.won) return;
    if (H && H.form && H.form.bfree) { H.form.bfree = 0; if (st.mk.indexOf(i) < 0) st.mk.push(i); st.fs = i; bsave(b.air, st); paint('[data-cp="sq:' + i + '"]'); if (lines(st.mk)) toast("\ud83c\udf89 You have a BINGO! Press BINGO to claim it.", 3000); return; }
    if (st.fs === i) { delete st.fs; }
    var k = st.mk.indexOf(i); if (k >= 0) st.mk.splice(k, 1); else st.mk.push(i);
    bsave(b.air, st); paint('[data-cp="sq:' + i + '"]');
    if (lines(st.mk) && k < 0) toast("\ud83c\udf89 You have a BINGO! Press BINGO to claim it.", 3000);
  }
  function claim() {
    var b = bingoNow(); if (!b) return;
    var st = bstate(b.air); if (!lines(st.mk)) return;
    api("POST", "/bingo/win", { ch: b.ch, start: b.start, title: b.full || b.title, dev: devId(), marks: st.mk, fs: typeof st.fs === "number" ? st.fs : undefined, ph: ph() }, function (err, j) {
      if (err) return toast(err, 4000);
      st.won = 1; st.place = j.place || 0; bsave(b.air, st);
      if (cache["bw:" + b.air]) cache["bw:" + b.air].j = { winners: j.winners };
      toast(j.dup ? "You already won this airing." : "\ud83c\udf89 BINGO! You\u2019re #" + j.place + " this airing" + (j.got ? " \u00b7 +" + j.got + " Cable Points" : ""), 5000);
      if (j.got && ME) { ME.pts = j.pts; fire(); }
      paint();
    });
  }
  // a small "Bingo is on" chip over live TV on phones and computers; TVs get a toast and the remote menu
  var chip = null, chipAir = "";
  function bingoChip() {
    var b = bingoNow(), c = C(), show = !!(b && c && c.S && c.S.mode === "tv" && !H);
    if (b && b.air !== chipAir) { chipAir = b.air; if (isTV() && c && c.S && c.S.mode === "tv") toast("\ud83c\udfaf Cable Bingo is on for " + b.title + "! Open the menu \u203a Cable Play.", 5000); }
    if (isTV()) return;
    if (!chip) { chip = D.createElement("button"); chip.type = "button"; chip.className = "cp-chipb"; chip.innerHTML = "\ud83c\udfaf Bingo"; chip.setAttribute("aria-label", "Play Cable Bingo"); chip.addEventListener("click", function (e) { e.stopPropagation(); open("bingo"); }); (D.getElementById("screen") || D.body).appendChild(chip); }
    chip.hidden = !show;
  }

  /* ---------- clicks inside the Cable Play modal ---------- */
  function click(e) {
    var b = e.target.closest && e.target.closest("[data-cp]"); if (!b || !H) return;
    var a = b.getAttribute("data-cp"), k = a.split(":"), x = k[0], y = k.slice(1).join(":");
    if (x === "close") return H.m.close();
    if (x === "back") return back();
    if (x === "noop") return;
    if (x === "go") return go(y);
    if (x === "signin") return signIn();
    if (x === "join") { H.m.close(); return CX.nag("That"); }
    if (x === "fantasy") { H.m.close(); return W.CABLE_FANTASY && W.CABLE_FANTASY.open(); }
    if (x === "redeem") return redeem(y);
    if (x === "ptab") { H.form = { tab: y }; return paint('[data-cp="ptab:' + y + '"]'); }
    if (x === "pcat") { H.form.cat = y; return paint('[data-cp="pcat:' + y + '"]'); }
    if (x === "item") return go("buy", y);
    if (x === "dobuy") return doBuy(y);
    if (x === "fset") { var kv = y.split(":"); H.form[kv[0]] = kv.slice(1).join(":"); return paint('[data-cp="fset:' + y + '"]'); }
    if (x === "ftext") { var tp = y.split(":"); return textIn(tp[1], H.form[tp[0]] || "", +tp[2] || 80, "", function (v) { H.form[tp[0]] = v; paint('[data-cp="' + a.replace(/"/g, "") + '"]'); }); }
    if (x === "fday") { var nd = new Date(Date.parse(H.form.date + "T12:00:00") + (+y) * DAY), ds = nd.getFullYear() + "-" + (nd.getMonth() < 9 ? "0" : "") + (nd.getMonth() + 1) + "-" + (nd.getDate() < 10 ? "0" : "") + nd.getDate(); if (ds < dayAdd(1) || ds > dayAdd(60)) return toast("Pick a night from tomorrow up to 60 days out."); H.form.date = ds; return paint('[data-cp="fday:' + y + '"]'); }
    if (x === "fwhen") { var nw = H.form.when + (+y) * 6e4; if (nw < Date.now() + 30 * 6e4 || nw > Date.now() + 30 * DAY) return toast("From 30 minutes to 30 days out."); H.form.when = nw; return paint('[data-cp="fwhen:' + y + '"]'); }
    if (x === "setcolor") return api("POST", "/shop/set", { color: y }, function (err, j) { if (err) return toast(err); ME.unlocks = j.unlocks; entSave(); toast("Lounge name color saved."); paint('[data-cp="setcolor:' + y + '"]'); });
    if (x === "ocancel") return confirmBox("Cancel this order?", "Your points come back right away.", "Cancel order", function () { api("POST", "/shop/cancel", { id: y }, function (err, j) { if (err) return toast(err, 4000); toast("Order cancelled. Points returned."); meLoad(function () { paint(); }); }); });
    if (x === "mull") { H.mull = { e: H.draft && H.draft.e, mi: +y }; toast("Pick the new winner for this match. That uses one mulligan."); return paint('[data-cp="mull:' + y + '"]'); }
    if (x === "mopt") { var ev0 = evOf(H.mull && H.mull.e), mm = ev0 && ev0.matches[+k[1]]; if (!mm) return; var body = { e: ev0.id, m: {}, mull: mm.id, ph: ph() }; body.m[mm.id] = +k[2];
      return api("POST", "/pickem/pick", body, function (err, j) { if (err) return toast(err, 4000); var c0 = cache.pk && cache.pk.j; if (c0) { c0.mine = c0.mine || {}; c0.mine[ev0.id] = j.mine; } H.mull = null; H.draft = null; if (ME && ME.inv) { ME.inv.mulligan = Math.max(0, (ME.inv.mulligan || 1) - 1); entSave(); } toast("\u21ba Pick changed with a mulligan."); meLoad(); paint(); }); }
    if (x === "ev") { H.draft = null; return go("ev", y); }
    if (x === "opt") return optTap(+k[1], +k[2]);
    if (x === "dbl") return dblTap(+y);
    if (x === "save") return savePicks();
    if (x === "board") return go("board", y);
    if (x === "lnew") return leagueAct("new");
    if (x === "ljoin") return leagueAct("join");
    if (x === "lleave") return leagueAct("leave", y);
    if (x === "lshare") return leagueAct("share", y);
    if (x === "rk") { H.form.kind = y; return paint(); }
    if (x === "rsend") return reqSend();
    if (x === "sq") return sqTap(+y);
    if (x === "bfree") { H.form.bfree = 1; return toast("\u2b50 Tap any square to mark it free. It\u2019s used when you claim a BINGO.", 3500); }
    if (x === "bingo") return claim();
    if (x === "bclear") { var bn = bingoNow(); if (bn) { var st = bstate(bn.air); if (!st.won) { st.mk = []; delete st.fs; bsave(bn.air, st); } } return paint(); }
    if (x === "pslot") { H.form.slot = +y; return paint(); }
    if (x === "ptitle") return textIn("Premiere title", H.form.title || "", 80, "Movie night: \u2026", function (v) { H.form.title = v; paint(); });
    if (x === "pt") { var f = H.form, t = f.start + (+y) * 6e4; if (t < Date.now() + 5 * 6e4) t = premDefault(); if (t > Date.now() + 30 * DAY) return toast("Up to a month ahead."); f.start = t; return paint('[data-cp="pt:' + y + '"]'); }
    if (x === "psave") return premSave();
    if (x === "pshare") return premShare(y);
    if (x === "pview") { H.m.close(); return premOpen(y); }
    if (x === "pcancel") return confirmBox("Cancel this premiere?", "Anyone with the link will see it\u2019s off.", "Cancel premiere", function () { api("POST", "/premiere/cancel", { id: y }, function (err, j) { if (err) return toast(err); cache.pm = { t: Date.now(), j: { mine: j.mine } }; paint(); }); });
  }

  /* ---------- Home row ("Cable Play"), My Stuff card, Settings rows, remote menu ---------- */
  var homeBusy = 0;
  function homeCards() {
    var out = [], b = bingoNow(), e = nextEvent(), P = lsg("cable_play_prem", []);
    function cd(k, ic, t, s, cls) { out.push('<button type="button" class="card f cp-card' + (cls ? " " + cls : "") + '" data-cpo="' + k + '"><span class="cp-ci">' + ic + '</span><span class="cp-ct">' + esc(t) + '</span><span class="cp-cs">' + esc(s) + "</span></button>"); }
    if (b) cd("bingo", "\ud83c\udfaf", "Bingo is live", b.title + " \u00b7 " + b.chname, "hot");
    cd("pickem", "\ud83c\udfc6", "Pick \u2019Em", e ? (e.locked ? "Live now: " : "Pick now: ") + e.title : "Predict the winners");
    if (W.CABLE_FANTASY) out.push(W.CABLE_FANTASY.card()); // Fantasy Network (fantasy.js)
    cd("points", "\ud83e\ude99", "Points & Shop", ME ? fmtN(ME.pts) + " pts \u00b7 \ud83d\udd25 " + (ME.streak || 0) : tok() ? "Your points" : "Sign in to earn");
    if (!kids()) cd("prem", "\ud83c\udfac", "Premiere Night", P.length ? "Your premieres" : plus() ? "Premiere on your channel" : "\u2726 Cable+");
    if (!kids()) cd("req", "\ud83d\udcde", "Request Line", plus() ? "Ask for a show" : "\u2726 Cable+");
    cd("trivia", "\u2753", "Trivia Break", trivOn() ? "On during reruns" : "Off");
    return out.join("");
  }
  function homeRow() {
    var hr = D.getElementById("hrows"), c = C(); if (!hr || homeBusy || !c || !c.S || !c.S.started || c.S.mode !== "home") return;
    var inner = '<h2>Cable Play <small>free games &amp; rewards</small></h2><div class="rail">' + homeCards() + "</div>", old = hr.querySelector(".cp-row");
    homeBusy = 1;
    try {
      if (old) { if (old.getAttribute("data-h") !== inner) { var f = c.tvnav && c.tvnav.cur(), fk = f && old.contains(f) ? f.getAttribute("data-cpo") : ""; var rl = old.querySelector(".rail"), sl = rl ? rl.scrollLeft : 0; old.innerHTML = inner; old.setAttribute("data-h", inner); var nr = old.querySelector(".rail"); if (nr) nr.scrollLeft = sl; if (fk) { var nf = old.querySelector('[data-cpo="' + fk + '"]'); if (nf) try { c.tvnav.focus(nf, D.getElementById("home")); } catch (e) {} } } return; }
      var kids0 = hr.children; if (!kids0.length || (kids0[0].className || "").indexOf("hmore") >= 0) return;
      var el = D.createElement("div"); el.className = "row cp-row"; el.innerHTML = inner; el.setAttribute("data-h", inner);
      var at = kids0[1] || null; // second row: after Continue Watching (or whatever Home opens with)
      while (at && /\b(bx-wlrow|bx-dlrow|cx-wlhome)\b/.test(at.className || "")) at = at.nextSibling;
      hr.insertBefore(el, at);
    } finally { homeBusy = 0; }
  }
  function mineCard() {
    var mn = D.getElementById("mine"), c = C(); if (!mn || !c || !c.S || c.S.mode !== "mine") return;
    var html = '<span class="cp-mi">\ud83e\ude99</span><span class="cp-mt"><b>' + (ME ? fmtN(ME.pts) + " Cable Points" : tok() ? "Cable Points" : "Cable Points \u00b7 sign in to earn") + "</b><small>" + (ME ? "\ud83d\udd25 " + (ME.streak || 0) + "-day streak \u00b7 Pick \u2019Em, Bingo, Trivia and rewards" : "Free games and rewards in Cable Play") + "</small></span><span class=\"cp-mg\">Open \u203a</span>";
    var el = mn.querySelector(".cp-mine");
    if (el) { if (el.getAttribute("data-h") !== html) { el.innerHTML = html; el.setAttribute("data-h", html); } return; }
    var h1 = mn.querySelector("h1"), host = h1 ? h1.parentNode : mn;
    el = D.createElement("button"); el.type = "button"; el.className = "li f cp-mine"; el.setAttribute("data-cpo", "points"); el.innerHTML = html; el.setAttribute("data-h", html);
    if (h1 && h1.nextSibling) host.insertBefore(el, h1.nextSibling); else mn.insertBefore(el, mn.firstChild);
  }
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-cpo]") : null; if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var k = b.getAttribute("data-cpo");
    open("hub"); if (k !== "hub") go(k);
  }, true);
  function watch() {
    var hr = D.getElementById("hrows"), mn = D.getElementById("mine");
    if (!hr || !mn || !W.MutationObserver) return false;
    new MutationObserver(function () { if (!homeBusy && !hr.querySelector(".cp-row")) setTimeout(homeRow, 0); }).observe(hr, { childList: true });
    new MutationObserver(function () { if (!mn.querySelector(".cp-mine")) setTimeout(mineCard, 0); }).observe(mn, { childList: true });
    return true;
  }
  subs.push(function () { try { homeRow(); mineCard(); if (H && cur() && /^(hub|points)$/.test(cur().v)) paint(); } catch (e) {} });

  CX.row(function () { return ["cplay", "Cable Play \u00b7 Points & games", ME ? fmtN(ME.pts) + " points" : tok() ? "Open" : "Sign in to earn points"]; });
  CX.act("cplay", function () { open("hub"); });
  CX.row(function () { return ["trivia", "Trivia Break (quick questions during reruns)", trivOn() ? "On" : "Off"]; });
  CX.act("trivia", function () { lss("cable_trivia", trivOn() ? 0 : 1); toast("Trivia Break is " + (trivOn() ? "on" : "off") + "."); CX.settingsRe("trivia"); fire(); });
  CX.remote("cplay", "Cable Play", "\ud83c\udfae", function () { open("hub"); });
  V.trivia = function () {
    return '<div class="cx-h">\u2753 Trivia Break</div><div class="cx-sub">Now and then during reruns on Cable\u2019s own channels, a quick question about the show that\u2019s on. At most one every ' + (+CFG.trivia.every_min || 20) + " minutes. Right answers earn Cable Points when you\u2019re signed in.</div>" +
      '<div class="cp-body"><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cp="tvt">' + (trivOn() ? "Turn Trivia Break off" : "Turn Trivia Break on") + "</button></div></div>";
  };
  var oc = click; click = function (e) { var b = e.target.closest && e.target.closest('[data-cp="tvt"]'); if (b) { lss("cable_trivia", trivOn() ? 0 : 1); toast("Trivia Break is " + (trivOn() ? "on" : "off") + "."); fire(); return paint('[data-cp="tvt"]'); } return oc(e); };

  /* ---------- styles ---------- */
  (function css() {
    var st = D.createElement("style");
    st.textContent =
      ".cp-ov .cx-box{width:min(860px,100%)}.cp-ov h3{font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;opacity:.65;margin:1.1rem 0 .45rem}" +
      ".cp-bk{position:absolute;top:.9rem;left:1rem;background:none;border:0;color:inherit;font:inherit;font-weight:700;opacity:.75;padding:.3rem .5rem;border-radius:8px;cursor:pointer}.cp-bk.cx-on{opacity:1;box-shadow:0 0 0 3px #7cc4ff}" +
      ".cp-ov .cx-h{margin-top:1.4rem}" +
      ".cp-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:.6rem;margin-top:.8rem}" +
      ".cp-tile{display:flex;flex-direction:column;align-items:flex-start;gap:.2rem;text-align:left;padding:.9rem;border-radius:14px;border:1px solid rgba(128,128,128,.25);background:rgba(128,128,128,.1);color:inherit;font:inherit;cursor:pointer;min-height:110px}" +
      ".cp-tile i{font-style:normal;font-size:1.7rem}.cp-tile b{font-size:1.05rem}.cp-tile small{opacity:.7;font-size:.82rem;line-height:1.3}.cp-tile.lk{opacity:.7}.cp-tile.cx-on,.cp-ev.cx-on,.cp-opt.cx-on,.cp-sq.cx-on,.cp-li.cx-on,.cp-key.cx-on,.cp-chip.cx-on,.cp-tqb.cx-on,.cp-tql.cx-on,.cp-item.cx-on,.cp-cd.cx-on,.cp-swb.cx-on,.cp-chip:focus-visible,.cp-item:focus-visible{box-shadow:0 0 0 3px #7cc4ff;outline:none}" +
      ".cp-pts{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;background:linear-gradient(135deg,rgba(245,184,65,.22),rgba(232,23,63,.14));border:1px solid rgba(245,184,65,.45);border-radius:14px;padding:.9rem 1.1rem}" +
      ".cp-bal b{display:block;font-size:2.4rem;line-height:1;font-weight:800}.cp-bal span{font-size:.8rem;letter-spacing:.1em;text-transform:uppercase;opacity:.75}.cp-st{flex:1;min-width:180px;display:flex;flex-direction:column;gap:.3rem;font-weight:700}.cp-st small{font-weight:400;opacity:.8}" +
      ".cp-bar{height:8px;border-radius:8px;background:rgba(128,128,128,.25);overflow:hidden}.cp-bar i{display:block;height:100%;background:linear-gradient(90deg,#f5b841,#e8173f)}" +
      ".cp-sign,.cp-lock{display:flex;flex-direction:column;gap:.45rem;align-items:flex-start;border-radius:14px;padding:.9rem 1.1rem;border:1px dashed rgba(128,128,128,.45);margin:.6rem 0}.cp-sign span,.cp-lock span{opacity:.8;font-size:.92rem;line-height:1.4}" +
      ".cp-busy{display:flex;gap:.6rem;align-items:center;opacity:.75;padding:1rem 0}.cp-spin{width:18px;height:18px;border-radius:50%;border:3px solid rgba(128,128,128,.3);border-top-color:currentColor;animation:cpsp 1s linear infinite}@keyframes cpsp{to{transform:rotate(360deg)}}" +
      ".cp-err{background:rgba(232,23,63,.14);border-radius:10px;padding:.7rem .9rem;margin:.6rem 0}.cp-empty{opacity:.7;padding:.8rem 0}.cp-tip{background:rgba(124,196,255,.14);border-radius:10px;padding:.6rem .8rem;margin:.4rem 0 .6rem;font-size:.92rem}" +
      ".cp-ways{margin:0;padding-left:1.1rem;line-height:1.7}.cp-list{display:flex;flex-direction:column;gap:.3rem}.cp-li{display:flex;justify-content:space-between;align-items:center;gap:.8rem;padding:.55rem .75rem;border-radius:10px;background:rgba(128,128,128,.1)}.cp-li span{display:flex;flex-direction:column}.cp-li small{opacity:.65;font-size:.78rem}.cp-li b{white-space:nowrap}.cp-li b.neg{color:#e8173f}.cp-li.me{background:rgba(245,184,65,.25)}" +
      ".cp-rk{font-style:normal;display:inline-block;min-width:1.8em;opacity:.7}.cp-chip{display:inline-flex;padding:.35rem .7rem;border-radius:999px;background:rgba(128,128,128,.15);font-weight:700;font-size:.9rem}.cp-chip.win{background:rgba(61,220,132,.25)}" +
      ".cp-ev{display:grid;grid-template-columns:1fr auto;gap:.1rem .8rem;width:100%;text-align:left;padding:.8rem 1rem;border-radius:12px;border:1px solid rgba(128,128,128,.25);background:rgba(128,128,128,.08);color:inherit;font:inherit;cursor:pointer;margin:.3rem 0}.cp-ev b{font-size:1.05rem}.cp-ev small{grid-column:1;opacity:.7}.cp-ev em{grid-row:1/3;grid-column:2;align-self:center;font-style:normal;font-weight:700;color:#e8173f;font-size:.9rem}" +
      ".cp-lg{display:flex;gap:.4rem;align-items:center}.cp-lg .cp-ev{flex:1}" +
      ".cp-m{padding:.6rem 0;border-bottom:1px solid rgba(128,128,128,.18)}.cp-q{font-weight:700;margin-bottom:.4rem}.cp-x2{color:#f5b841;font-size:.85rem}.cp-opts{display:flex;flex-wrap:wrap;gap:.4rem}" +
      ".cp-opt{font:inherit;color:inherit;padding:.55rem .95rem;border-radius:10px;border:1px solid rgba(128,128,128,.35);background:rgba(128,128,128,.08);cursor:pointer}.cp-opt.on{background:#e8173f;border-color:#e8173f;color:#fff}.cp-opt.win{border-color:#3ddc84;box-shadow:inset 0 0 0 2px #3ddc84}.cp-opt.lose{opacity:.55;text-decoration:line-through}.cp-dbl{color:#f5b841}.cp-dbl.on{background:#f5b841;border-color:#f5b841;color:#111}" +
      ".cp-bg{display:grid;grid-template-columns:repeat(5,1fr);gap:.35rem;max-width:620px}.cp-sq{aspect-ratio:1/1;font:inherit;font-size:.74rem;line-height:1.15;color:inherit;padding:.3rem;border-radius:10px;border:1px solid rgba(128,128,128,.35);background:rgba(128,128,128,.08);cursor:pointer;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center}" +
      ".cp-sq.on{background:#e8173f;border-color:#e8173f;color:#fff;font-weight:700}.cp-sq.free{background:#f5b841;color:#111;font-weight:800;font-size:1rem}.cx-noar .cp-sq{height:88px}.cp-big{font-size:1.3rem;padding:.8rem 1.6rem}.cp-win{margin:0;padding-left:1.4rem;columns:2}" +
      ".cp-when{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap;margin:.35rem 0}.cp-when b{min-width:14em;text-align:center}.cp-wide{width:100%;text-align:left}" +
      ".cp-shr{display:flex;gap:1rem;align-items:center;flex-wrap:wrap}.cp-qr{width:180px;height:180px;background:#fff;border-radius:10px;padding:6px;box-sizing:border-box}.cp-qr svg{width:100%;height:100%}.cp-url{word-break:break-all;flex:1;min-width:200px;font-size:.92rem}" +
      ".cp-kv{font-size:1.5rem;font-weight:700;min-height:2.2rem;padding:.4rem .7rem;border-radius:10px;background:rgba(128,128,128,.12);margin:.4rem 0 .7rem}.cp-kv .ph{opacity:.45;font-weight:400}.cp-car{display:inline-block;width:2px;height:1.2em;background:currentColor;vertical-align:-3px;margin-left:2px;animation:cpbl 1s steps(2) infinite}@keyframes cpbl{50%{opacity:0}}" +
      ".cp-keys{display:grid;grid-template-columns:repeat(10,1fr);gap:.3rem}.cp-key{font:inherit;font-weight:700;color:inherit;padding:.55rem 0;border-radius:8px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.1);cursor:pointer}.cp-key.wide{grid-column:span 3}" +
      ".cp-fl,.cp-pcb{text-align:center}.cp-flb{display:inline-block;font-size:.75rem;font-weight:800;letter-spacing:.16em;padding:.3rem .7rem;border-radius:999px;background:linear-gradient(90deg,#d4af5a,#f5d77a);color:#111;margin-top:.4rem}" +
      ".cp-cdl{margin-top:1rem;opacity:.7;text-transform:uppercase;letter-spacing:.14em;font-size:.8rem}.cp-cd{font-size:clamp(2.6rem,8vw,4.4rem);font-weight:800;font-variant-numeric:tabular-nums;margin:.2rem 0 .6rem}" +
      ".cp-pp .cx-box{width:100%;height:100%;max-height:none;border-radius:0;background:#000;padding:0}.cp-ppv{position:relative;width:100%;height:100%}.cp-ppv video,.cp-ppv iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}" +
      ".cp-ppt{position:absolute;left:1rem;top:1rem;background:rgba(0,0,0,.6);color:#fff;padding:.45rem .8rem;border-radius:10px;font-size:.9rem}.cp-ppx{position:absolute;right:1rem;top:1rem}" +
      ".cp-tq{position:fixed;right:max(1rem,env(safe-area-inset-right,0px));bottom:max(5.5rem,calc(env(safe-area-inset-bottom,0px) + 5rem));z-index:2147481000;width:min(380px,calc(100vw - 2rem));background:#10131c;color:#f3f5fa;border:1px solid rgba(245,184,65,.5);border-radius:16px;padding:.9rem 1rem;box-shadow:0 1rem 3rem rgba(0,0,0,.5);font-family:var(--ui,Lato,Inter,system-ui,sans-serif)}" +
      ".cp-tqh{font-size:.78rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#f5b841}.cp-tqq{font-weight:700;font-size:1.05rem;margin:.35rem 0 .6rem;line-height:1.35}.cp-tqa{display:grid;grid-template-columns:1fr 1fr;gap:.35rem}" +
      ".cp-tqb{font:inherit;font-size:.9rem;color:inherit;padding:.55rem .5rem;border-radius:10px;border:1px solid rgba(128,128,128,.4);background:rgba(128,128,128,.12);cursor:pointer;text-align:center}.cp-tqb.win{background:#11843f;border-color:#3ddc84;color:#fff}.cp-tqb.lose{background:#8a1328;color:#fff}" +
      ".cp-tqf{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin-top:.55rem;font-size:.8rem;opacity:.85}.cp-tql{font:inherit;background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer;padding:.2rem}.cp-tqr{font-weight:800;font-size:1rem}" +
      ".cp-tqm .cx-box{width:min(720px,100%)}.cp-tqm .cp-tqq{font-size:1.5rem}.cp-tqm .cp-tqb{font-size:1.15rem;padding:.8rem}" +
      ".cp-chipb{position:absolute;left:1rem;bottom:5.2rem;z-index:30;border:0;border-radius:999px;padding:.55rem 1rem;font:inherit;font-weight:800;background:#e8173f;color:#fff;box-shadow:0 .4rem 1.4rem rgba(0,0,0,.45);cursor:pointer}" +
      "#tv:not([data-mode=tv]) .cp-chipb{display:none}" +
      ".cp-card{width:15rem;min-height:7.2rem;flex:none;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:.15rem;text-align:left;padding:.9rem 1rem;border-radius:14px;color:#fff;background:linear-gradient(135deg,#1d2a55,#0a0f22);border:0;font:inherit;cursor:pointer}" +
      ".cp-card.hot{background:linear-gradient(135deg,#e8173f,#5a1d26)}.cp-ci{font-size:1.7rem;line-height:1}.cp-ct{font-weight:800;font-size:1.05rem}.cp-cs{font-size:.8rem;opacity:.8;line-height:1.25;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".cp-mine{display:flex;align-items:center;gap:.9rem;width:100%;text-align:left;margin:.2rem 0 .8rem;padding:.8rem 1rem;border-radius:14px;background:linear-gradient(135deg,rgba(245,184,65,.22),rgba(232,23,63,.12));border:1px solid rgba(245,184,65,.4);color:inherit;font:inherit;cursor:pointer}" +
      ".cp-mi{font-size:1.8rem}.cp-mt{flex:1;display:flex;flex-direction:column}.cp-mt small{opacity:.75}.cp-mg{font-weight:700;opacity:.8}" +
      ".cp-tabs{margin:.8rem 0 .2rem}.cp-cats{gap:.4rem;margin:.2rem 0 .6rem;flex-wrap:wrap}.cp-cats .cp-chip{border:0;color:inherit;font:inherit;font-weight:700;cursor:pointer}.cp-chip.on{background:#e8173f;color:#fff}" +
      ".cp-items{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.5rem}.cp-item{display:flex;justify-content:space-between;align-items:center;gap:.8rem;text-align:left;padding:.75rem .9rem;border-radius:12px;border:1px solid rgba(128,128,128,.28);background:rgba(128,128,128,.09);color:inherit;font:inherit;cursor:pointer;min-height:84px}" +
      ".cp-item.dim{opacity:.78}.cp-it{display:flex;flex-direction:column;gap:.15rem;min-width:0}.cp-it b{font-size:1rem}.cp-it small{opacity:.75;font-size:.8rem;line-height:1.3}.cp-it .cp-why{opacity:1;color:inherit;font-weight:700;background:rgba(245,184,65,.28);border-radius:6px;padding:.05rem .4rem;align-self:flex-start}" +
      ".cp-pl,.cp-hv{font-style:normal;font-size:.72rem;font-weight:800;padding:.1rem .4rem;border-radius:999px;background:linear-gradient(90deg,#d4af5a,#f5d77a);color:#111;margin-left:.3rem;white-space:nowrap}.cp-hv{background:rgba(124,196,255,.3);color:inherit}" +
      ".cp-cost{font-weight:800;font-size:1.3rem;white-space:nowrap;text-align:right}.cp-cost small{display:block;font-size:.7rem;opacity:.7;letter-spacing:.08em;text-transform:uppercase}" +
      ".cp-sw{display:inline-block;width:1.1em;height:1.1em;border-radius:50%;vertical-align:middle}.cp-swb{width:2.6rem;height:2.6rem;border-radius:50%;border:3px solid transparent;cursor:pointer}.cp-swb.on{border-color:currentColor}" +
      ".cp-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:.35rem;max-height:46vh;overflow:auto;padding:.2rem}.cp-cd{text-align:left;font:inherit;font-size:.85rem;color:inherit;padding:.5rem .6rem;border-radius:10px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.08);cursor:pointer}.cp-cd b{display:block;font-size:.72rem;text-transform:uppercase;opacity:.7}.cp-cd.on{background:#e8173f;border-color:#e8173f;color:#fff}" +
      ".cp-exp{opacity:.7;font-weight:400}.cp-tqb.gone{opacity:.25;text-decoration:line-through}.cp-sq.fs{background:#f5b841;border-color:#f5b841;color:#111}.cp-opt.mo{border-color:#f5b841;border-style:dashed}.cp-mul{color:#f5b841;border-color:#f5b841}.cp-seats{margin-top:.4rem}" +
      ".cp-s.pending{color:#f5b841}.cp-s.approved,.cp-s.done{color:#3ddc84}.cp-s.refunded,.cp-s.declined,.cp-s.cancelled{opacity:.7}" +
      "html.tv .cp-items{grid-template-columns:repeat(3,1fr)}@media (max-width:520px){.cp-items{grid-template-columns:1fr}.cp-cost{font-size:1.1rem}.cp-tabs .cx-b{flex:1;padding-left:.4rem;padding-right:.4rem}}" +
      "html.tv .cp-ov .cx-box{font-size:1.1rem}html.tv .cp-tiles{grid-template-columns:repeat(4,1fr)}@media (max-width:520px){.cp-sq{font-size:.62rem;padding:.15rem}.cp-tiles{grid-template-columns:1fr 1fr}.cp-tile{min-height:96px}.cp-win{columns:1}}";
    (D.head || D.documentElement).appendChild(st);
  })();

  /* ---------- boot ---------- */
  function boot() {
    if (!watch()) return setTimeout(boot, 500);
    hookTune(); cfgLoad(); flLoad(); deepLinks();
    var lastTok = "";
    setInterval(function () { var t = tok(); if (t !== lastTok) { lastTok = t; ME = null; bust(""); if (t) { meLoad(); checkin(); } else fire(); } }, 4000);
    setTimeout(function () { var t = tok(); lastTok = t; if (t) { meLoad(); checkin(); } trivShows(); pk(function () { fire(); }); }, 2500);
    setInterval(function () { try { vodBtn(); bingoChip(); } catch (e) {} }, 1500);
    setInterval(function () { if (tok() && !D.hidden) meLoad(); if (!D.hidden) pk(function () { fire(); }); }, 10 * 6e4);
    W.addEventListener("cable-perks", function () { fire(); });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();

  W.CABLE_PLAY = { owns: hasU, invN: invN, passUntil: passUntil, refresh: function () { meLoad(); }, shop: function () { open("hub"); go("points"); }, open: open, me: function () { return ME; }, firstLook: firstLook, bingoNow: bingoNow, share: share, premiere: premOpen, _api: api, _cfg: CFG, _fnRefresh: function () { fire(); }, _t: { trivShow: trivShow, openMoment: openMoment, TB: TB, flCard: flCard, bingoNow: bingoNow, paint: paint, cache: cache } };
})(window, document);
