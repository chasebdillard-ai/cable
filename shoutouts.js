/* On-Air Shoutouts (Cable+ exclusive, 2026-12-25, Chase). Plain ES5 (old Fire TV / TV WebViews). Loaded deferred after play.js.
   A Cable+ member picks an occasion (birthday, anniversary, graduation, game day, congrats, holiday, in memory, just because),
   writes who it's for + a short message (+ optional sign-off), chooses a channel and an ET time window, and sends it for
   approval. Once Cable's owner approves it (one click on /studio/play/), it pops up as an animated lower-third on that channel
   for everyone watching during the window: themed per occasion, "Shoutout from <first name>", dismissible (X, or Back on a
   TV remote), never over the corner bug, gone by itself after a few seconds, at most a few times per screen.
   Viewers can turn shoutouts off: Settings > On-Air Shoutouts. Never on After Dark / adult channels. Server: cable-play worker
   (workers/cable-play/shoutouts.js). Status of your own shoutouts: My Account > My Shoutouts (and Cable Play > Shoutouts).
   window.CABLE_SO = { open(view), show(item), live(), _t } */
(function (W, D) {
  "use strict";
  if (W.CABLE_SO || !W.CX) return;
  var CX = W.CX, API = "https://cable-play.cable-tv.workers.dev", MIN = 6e4, HOUR = 36e5, DAY = 864e5, Q = 15 * MIN;
  var OCC = [
    { id: "birthday", e: "\ud83c\udf82", label: "Birthday", kick: "Birthday Shoutout", head: "Happy Birthday, {to}!", sug: ["Hope your day is as awesome as you are!", "Another trip around the sun. Have the best day!", "Make a wish! We love you."] },
    { id: "anniversary", e: "\ud83d\udc8d", label: "Anniversary", kick: "Anniversary Shoutout", head: "Happy Anniversary, {to}!", sug: ["Here\u2019s to many more years together.", "Still our favorite love story.", "Cheers to you two!"] },
    { id: "graduation", e: "\ud83c\udf93", label: "Graduation", kick: "Graduation Shoutout", head: "Congratulations, {to}!", sug: ["You did it, grad! So proud of you.", "Caps off to you. The future is yours!", "All that hard work paid off!"] },
    { id: "gameday", e: "\ud83c\udfc8", label: "Game Day", kick: "Game Day Shoutout", head: "Game Day: Go {to}!", sug: ["Leave it all on the field tonight!", "We\u2019re cheering loud from home!", "Bring home the W!"] },
    { id: "congrats", e: "\ud83c\udf89", label: "Congrats", kick: "Congrats Shoutout", head: "Congratulations, {to}!", sug: ["You earned this. So proud of you!", "Big news deserves a big shoutout!", "Way to go!"] },
    { id: "holiday", e: "\u2744\ufe0f", label: "Holiday", kick: "Holiday Shoutout", head: "Happy Holidays, {to}!", sug: ["Wishing you warmth and joy this season.", "Peace, love and plenty of cocoa.", "Happy New Year from all of us!"] },
    { id: "memory", e: "\ud83d\udd4a\ufe0f", label: "In Memory", kick: "Remembering", head: "In Loving Memory of {to}", sug: ["Forever in our hearts.", "Always loved, never forgotten.", "We miss you every day."] },
    { id: "justbecause", e: "\ud83d\udc9b", label: "Just Because", kick: "Shoutout", head: "A Shoutout for {to}!", sug: ["Just because you\u2019re awesome.", "Thinking of you today!", "You make every day better."] }
  ];
  var OBY = {}; OCC.forEach(function (o) { OBY[o.id] = o; });
  var POP = ["nbc", "cbs", "abc", "fox", "cw", "mynetworktv", "upn", "thewb", "wrestlingnet", "cablesports", "espn"];

  /* ---------- helpers ---------- */
  function esc(s) { return CX.esc(s); }
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lss(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function C() { return W.CABLE; }
  function isTV() { return CX.isTV(); }
  function now() { return W.__cableNow ? W.__cableNow() : Date.now(); }
  function kids() { try { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); } catch (e) { return false; } }
  function plusLocal() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function toast(m, ms) { CX.toast(m, ms || 3200); }
  function sess() { var s = lsg("hvplus_session", null); return s && typeof s.access_token === "string" && s.access_token.indexOf("cas_") === 0 && s.user ? s : null; }
  function tok() { var s = sess(); return s ? s.access_token : ""; }
  function ph() { var p = lsg("cable_perks", null); return p && typeof p.h === "string" && /^[0-9a-f]{6,16}$/.test(p.h) && p.until > Date.now() ? p.h : ""; }
  function devId() { var d = lsg("cable_play_dev", ""); if (!/^[A-Za-z0-9_-]{8,40}$/.test(d)) { d = "d" + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); lss("cable_play_dev", d); } return d; }
  function on() { return lsg("cable_so_on", 1) !== 0; }
  function api(method, path, body, cb) {
    try {
      var r = new XMLHttpRequest(); r.open(method, API + path, true);
      var t = tok(); if (t) r.setRequestHeader("Authorization", "Bearer " + t);
      if (body) r.setRequestHeader("Content-Type", "application/json");
      r.timeout = 15000;
      r.onload = function () { var j = null; try { j = JSON.parse(r.responseText); } catch (e) {} if (r.status >= 200 && r.status < 300 && j) cb(null, j); else cb((j && j.msg) || "Couldn\u2019t reach Cable. Try again.", j, r.status); };
      r.onerror = r.ontimeout = function () { cb("Couldn\u2019t reach Cable. Check your connection.", null, 0); };
      r.send(body ? JSON.stringify(body) : null);
    } catch (e) { cb("Couldn\u2019t reach Cable.", null, 0); }
  }
  // Eastern time without Intl time zones (old TV WebViews): US DST = 2nd Sunday of March 2:00 to 1st Sunday of November 2:00
  function nthSun(y, m, n) { var d = new Date(Date.UTC(y, m, 1)); return 1 + (7 - d.getUTCDay()) % 7 + (n - 1) * 7; }
  function etOff(ms) { var y = new Date(ms).getUTCFullYear(), s = Date.UTC(y, 2, nthSun(y, 2, 2), 7), e = Date.UTC(y, 10, nthSun(y, 10, 1), 6); return ms >= s && ms < e ? -4 : -5; }
  function et(ms) { return new Date(ms + etOff(ms) * HOUR); } // read with getUTC*
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function hm(ms) { var d = et(ms), h = d.getUTCHours(), m = d.getUTCMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
  function day(ms) { var d = et(ms), t = et(now()); var same = d.getUTCFullYear() === t.getUTCFullYear() && d.getUTCMonth() === t.getUTCMonth() && d.getUTCDate() === t.getUTCDate();
    var tm = et(now() + DAY), tom = d.getUTCFullYear() === tm.getUTCFullYear() && d.getUTCMonth() === tm.getUTCMonth() && d.getUTCDate() === tm.getUTCDate();
    return same ? "Today" : tom ? "Tomorrow" : WD[d.getUTCDay()] + ", " + MON[d.getUTCMonth()] + " " + d.getUTCDate(); }
  function win(a, b) { return day(a) + " \u00b7 " + hm(a) + "\u2013" + hm(b) + " ET"; }
  function first(n) { return (String(n || "").replace(/^\s+/, "").split(/\s+/)[0] || "").slice(0, 20); }
  function fill(t, to) { return String(t).replace("{to}", to || "\u2026"); }

  /* ---------- the on-air lower-third ---------- */
  var LIVE = { items: [], at: 0, show_sec: 14, repeat_min: 20, max_shows: 3, busy: 0 }, SHOW = null, seenK = "cable_so_seen";
  function fx(occ) { // decorative particles per occasion (CSS animates them)
    var n = { birthday: 16, anniversary: 9, graduation: 7, gameday: 3, congrats: 14, holiday: 14, memory: 0, justbecause: 10 }[occ] || 0, h = "";
    if (D.documentElement.className.indexOf("cx-lowfx") >= 0) n = Math.min(n, 5);
    for (var i = 0; i < n; i++) h += '<i style="left:' + Math.round((i * 61 + 7) % 100) + "%;animation-delay:" + ((i * 0.37) % 2.6).toFixed(2) + "s;animation-duration:" + (2.4 + (i % 4) * 0.45).toFixed(2) + 's"></i>';
    return '<div class="so-fx" aria-hidden="true">' + h + "</div>";
  }
  function cardHTML(x, preview) {
    var o = OBY[x.occ] || OBY.justbecause, by = x.occ === "memory" ? "Shared by " : "Shoutout from ";
    return '<div class="so-lt so-' + esc(o.id) + (preview ? " so-pv" : "") + '" data-id="' + esc(x.id || "") + '" role="status" aria-live="polite" aria-label="' + esc(fill(o.head, x.to) + ". " + (x.msg || "") + " " + by + (x.from || "")) + '">' + fx(o.id) +
      '<div class="so-ic" aria-hidden="true"><span>' + o.e + '</span></div><div class="so-tx"><div class="so-k">\ud83d\udce3 On-Air ' + esc(o.kick) + '</div><div class="so-h">' + esc(fill(o.head, x.to)) + "</div>" +
      (x.msg ? '<div class="so-m">' + esc(x.msg) + "</div>" : "") + '<div class="so-f"><b>' + by + esc(x.from || "a Cable+ member") + "</b>" + (x.sign ? " \u00b7 " + esc(x.sign) : "") + "</div></div>" +
      (preview ? "" : '<button type="button" class="so-x" aria-label="Dismiss shoutout">\u2715</button><div class="so-bar" aria-hidden="true"><i></i></div>') + "</div>";
  }
  function screenEl() { return D.getElementById("screen"); }
  function size(el) { // type scales with the picture so it reads the same on a phone, a laptop and a TV
    var s = screenEl(); if (!s || !el) return; var w = s.clientWidth || W.innerWidth, h = s.clientHeight || W.innerHeight, base = Math.min(w, h * 16 / 9);
    var fs = base < 560 ? Math.max(8.5, base / 42) : Math.max(11, Math.min(26, base / 74));
    el.style.fontSize = fs.toFixed(1) + "px"; el.className = el.className.replace(/\s*so-narrow/, "") + (base < 560 ? " so-narrow" : "");
  }
  function canShow() {
    var c = C(); if (!c || !c.S || !c.S.started || D.hidden || c.S.asleep || c.S.mode !== "tv" || c.S.vod || c.S.mvOn) return null;
    if (CX.top && CX.top()) return null; try { if (c.dlg && c.dlg()) return null; } catch (e) {}
    var ch = c.CH[c.S.ch]; if (!ch || ch.adult || ch.id === "afterdark" || !c.S.playing || /^lock:/.test(c.S.playing)) return null;
    return ch;
  }
  function pick(ch) {
    var t = now(), seen = lsg(seenK, {}), best = null;
    for (var i = 0; i < LIVE.items.length; i++) {
      var x = LIVE.items[i]; if (x.ch !== ch.id || x.start > t || x.end <= t) continue;
      var s = seen[x.id] || [0, 0, 0]; // [times shown, last shown, dismissed]
      if (s[2] || s[0] >= LIVE.max_shows || (s[1] && t - s[1] < LIVE.repeat_min * MIN)) continue;
      if (!best || (seen[best.id] || [0])[0] > s[0] || x.start < best.start) best = x;
    }
    return best;
  }
  function mark(id, dismissed) {
    var seen = lsg(seenK, {}), s = seen[id] || [0, 0, 0], t = now(), k;
    if (dismissed) s[2] = 1; else { s[0]++; s[1] = t; }
    seen[id] = s; for (k in seen) if (t - (seen[k][1] || t) > 3 * DAY) delete seen[k];
    lss(seenK, seen);
  }
  function show(x, opts) {
    hide(true); var s = screenEl(); if (!s || !x) return null;
    var wrap = D.createElement("div"); wrap.className = "so-wrap"; wrap.innerHTML = cardHTML(x);
    var el = wrap.firstChild; s.appendChild(el); size(el);
    var secs = (opts && opts.secs) || LIVE.show_sec || 14, bar = el.querySelector(".so-bar i");
    if (bar) bar.style.animationDuration = secs + "s";
    SHOW = { x: x, el: el, t: setTimeout(function () { hide(); }, secs * 1000) };
    el.querySelector(".so-x").addEventListener("click", function (e) { e.stopPropagation(); e.preventDefault(); dismiss(); });
    setTimeout(function () { if (SHOW && SHOW.el === el) el.className += " in"; }, 30);
    if (!(opts && opts.preview)) { mark(x.id); if (!x.test) api("POST", "/so/seen", { id: x.id, dev: devId() }, function () {}); }
    return el;
  }
  function hide(now0) {
    if (!SHOW) return; var el = SHOW.el; clearTimeout(SHOW.t); SHOW = null;
    if (now0 || !el.parentNode) { if (el.parentNode) el.parentNode.removeChild(el); return; }
    el.className = el.className.replace(/\s*\bin\b/, "") + " out";
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 650);
  }
  function dismiss() { if (!SHOW) return false; mark(SHOW.x.id, true); hide(); return true; }
  function tick() {
    try {
      if (SHOW) { var ch0 = canShow(); if (!ch0 || ch0.id !== SHOW.x.ch || now() >= SHOW.x.end) hide(true); else size(SHOW.el); return; }
      if (!on() || !LIVE.items.length) return;
      var ch = canShow(); if (!ch) return;
      var x = pick(ch); if (x) show(x);
    } catch (e) {}
  }
  function load(force) {
    if (LIVE.busy || (!force && Date.now() - LIVE.at < 3 * MIN) || D.hidden) return;
    LIVE.busy = 1;
    api("GET", "/so/live" + (lsg("cable_so_qa", 0) ? "?qa=1" : ""), null, function (err, j) {
      LIVE.busy = 0; LIVE.at = Date.now(); if (err || !j) return;
      LIVE.items = (j.items || []).filter(function (x) { return x && x.ch !== "afterdark" && OBY[x.occ]; });
      if (+j.show_sec > 0) LIVE.show_sec = +j.show_sec; if (+j.repeat_min > 0) LIVE.repeat_min = +j.repeat_min; if (+j.max_shows > 0) LIVE.max_shows = +j.max_shows;
    });
  }
  // TV remotes: Back closes a shoutout first (before the app's own Back), like any overlay
  W.addEventListener("keydown", function (ev) {
    if (!SHOW) return; var k = CX.keyOf ? CX.keyOf(ev, false) : (ev.keyCode === 27 ? "back" : "");
    if (k === "back") { ev.preventDefault(); ev.stopImmediatePropagation(); dismiss(); }
  }, true);
  function hookBack() {
    var cb = W.__cableBack;
    if (cb && !cb.__so) { var nf = function () { if (dismiss()) return "handled"; return cb.apply(this, arguments); }; nf.__so = 1; nf.__cx = cb.__cx; W.__cableBack = nf; }
    var c = C();
    if (c && c.backTop && !c.backTop.__so) { var bt = c.backTop, nb = function () { if (dismiss()) return "handled"; return bt.apply(this, arguments); }; nb.__so = 1; nb.__cx = bt.__cx; c.backTop = nb; }
  }
  W.addEventListener("resize", function () { if (SHOW) size(SHOW.el); });

  /* ---------- the member's side: send a shoutout, see its status ---------- */
  var M = null, ME = null, meAt = 0, H = null;
  function meLoad(cb) {
    if (!tok()) { ME = null; return cb && cb(); }
    api("GET", "/so/mine" + (ph() ? "?ph=" + ph() : ""), null, function (err, j) { if (!err && j) { ME = j; meAt = Date.now(); } else if (j && j.error_code === "signin") ME = null; if (cb) cb(err); });
  }
  function open(view, arg) {
    if (!H || !H.m.open) {
      meAt = 0; // fresh status every time it opens
      H = { st: [], m: CX.modal({ cls: "cx-wide so-ov", label: "On-Air Shoutouts", back: back, onClose: function () { H = null; }, digits: digits }) };
      H.m.box.addEventListener("click", click);
      H.m.box.addEventListener("input", function (e) { var t = e.target, k = t && t.getAttribute("data-in"); if (k && F) { F[k] = t.value; count(k); } });
    }
    go(view || "new", arg);
  }
  function go(v, a) { H.st.push({ v: v, a: a }); paint(); }
  function back() { if (!H) return; H.st.pop(); if (!H.st.length) return H.m.close(); paint(); }
  function cur() { return H && H.st[H.st.length - 1]; }
  function paint(focus) {
    if (!H) return; var v = cur(); if (!v) return;
    var keep = H.m.cur && H.m.cur.getAttribute && H.m.cur.getAttribute("data-so"), sc = H.m.box.scrollTop;
    if (H.pv !== v || keep === "close" || keep === "back") keep = null; // a new view (or the first real paint after Loading) starts on its first control
    H.pv = v;
    var top = '<button type="button" class="cx-x cx-f" data-so="close" aria-label="Close">\u2715</button>' + (H.st.length > 1 ? '<button type="button" class="cx-f so-bk" data-so="back">\u2039 Back</button>' : "");
    H.m.render(top + (V[v.v] ? V[v.v](v.a) : ""), focus || (keep ? '[data-so="' + keep.replace(/"/g, "") + '"]' : null) || ".cx-f.cx-auto, .so-body .cx-f");
    if (keep && !focus) H.m.box.scrollTop = sc;
  }
  function busy(t) { return '<div class="so-busy"><span class="so-spin"></span>' + esc(t || "Loading\u2026") + "</div>"; }
  var F = null; // the shoutout being written
  function fresh() {
    var c = C(), ch = c && c.S && c.CH ? c.CH[c.S.ch] : null; if (ch && (ch.adult || ch.id === "afterdark")) ch = null;
    var lead = ((ME && ME.cfg && ME.cfg.min_lead_min) || 20) * MIN, s = Math.ceil((now() + lead) / HOUR) * HOUR;
    return { occ: "birthday", to: "", msg: "", sign: "", ch: ch ? ch.id : "nbc", start: s, dur: 60 };
  }
  function chInfo(id) { var c = C(); if (c && c.CH) for (var i = 0; i < c.CH.length; i++) if (c.CH[i].id === id) return c.CH[i]; return { id: id, n: "", name: id }; }
  function progAt(id, ms) { try { var p = W.__cableProgAt && W.__cableProgAt(id, ms / 1000); return p && p.t ? String(p.t).split(" - ")[0] : ""; } catch (e) { return ""; } }
  function lim(k) { var c = (ME && ME.cfg) || {}; return { to: c.max_to || 30, msg: c.max_msg || 120, sign: c.max_sign || 40 }[k]; }
  function count(k) { var el = H && H.m.box.querySelector('[data-cnt="' + k + '"]'); if (el && F) { var n = (F[k] || "").length; el.textContent = n + "/" + lim(k); el.className = "so-cnt" + (n > lim(k) ? " bad" : ""); } }
  function field(k, label, ph0, opt) {
    var v = F[k] || "", n = lim(k);
    var h = '<h3>' + esc(label) + (opt ? ' <small>optional</small>' : "") + ' <span class="so-cnt" data-cnt="' + k + '">' + v.length + "/" + n + "</span></h3>";
    if (isTV()) return h + '<button type="button" class="cx-f cx-b so-wide" data-so="kb:' + k + '">' + (v ? esc(v) + " \u270e" : '<span class="so-ph">\u270e ' + esc(ph0) + "</span>") + "</button>";
    return h + '<input class="cx-in cx-f so-in" data-in="' + k + '" maxlength="' + (n + 20) + '" placeholder="' + esc(ph0) + '" value="' + esc(v) + '" autocomplete="off">';
  }
  function gate() { // sign-in / Cable+ / Kids gates, or "" when the member can send
    if (kids()) return '<div class="so-err">On-Air Shoutouts aren\u2019t available on Kids profiles.</div>';
    if (!tok()) return '<div class="so-gate"><b>Sign in to send a shoutout</b><span>Shoutouts are a Cable+ feature tied to your Cable account.' + (isTV() ? " On a TV you sign in with your phone." : "") + '</span><button type="button" class="cx-f cx-b pri cx-auto" data-so="signin">\ud83d\udc64 Sign in</button></div>';
    if (!ME) return null;
    if (!ME.plus && !plusLocal()) return '<div class="so-gate"><b>\u2726 On-Air Shoutouts are a Cable+ feature</b><span>Members put a birthday, anniversary, game-day or just-because shoutout on the air for everyone watching.</span><button type="button" class="cx-f cx-b pri cx-auto" data-so="join">\ud83d\udd11 Join Cable+</button></div>';
    if (ME.cfg && ME.cfg.enabled === false && !ME.owner) return '<div class="so-err">Shoutouts are paused right now. Check back soon.</div>';
    return "";
  }
  var V = {};
  V["new"] = function () {
    var h = '<div class="cx-h">\ud83d\udce3 On-Air Shoutout <span class="so-plus">\u2726 Cable+</span></div><div class="cx-sub">Your shoutout pops up on the channel you pick for everyone watching. Every shoutout is reviewed before it airs.</div>';
    if (tok() && (!ME || Date.now() - meAt > 60000) && !V.ld) { V.ld = 1; meLoad(function () { V.ld = 0; if (H && cur() && cur().v === "new") paint(); }); }
    var g = gate(); if (g === null) return h + busy(); if (g) return h + g;
    if (!F) F = fresh();
    var q = ME.quota || {}, o = OBY[F.occ] || OBY.birthday, ci = chInfo(F.ch), durs = (ME.cfg && ME.cfg.durations) || [30, 60, 120, 180];
    var paid = !!(cur() && cur().a && cur().a.paid); // Points Shop: a shoutout paid with Cable Points (outside the monthly limit)
    if (paid) h += '<div class="so-q">\ud83e\ude99 Paid with ' + (cur().a.cost || 300) + ' Cable Points \u00b7 outside your monthly shoutouts \u00b7 refunded if it isn\u2019t approved</div>'; else
    h += '<div class="so-q">' + (ME.owner ? "Owner: no monthly limit" : (q.left > 0 ? q.left + " of " + q.per_month + " shoutouts left this month" : "You\u2019ve used this month\u2019s shoutouts" + (q.resets ? " \u00b7 next one opens " + esc(day(q.resets)) : ""))) + '<button type="button" class="cx-f so-lnk" data-so="mine">My shoutouts \u203a</button></div>';
    h += '<div class="so-body"><h3>Occasion</h3><div class="so-occs">' + OCC.map(function (x, i) {
      return '<button type="button" class="cx-f so-occ so-o-' + x.id + (F.occ === x.id ? " on" : "") + (i === 0 ? " cx-auto" : "") + '" data-so="occ:' + x.id + '"><i>' + x.e + "</i><b>" + esc(x.label) + "</b></button>";
    }).join("") + "</div>";
    h += field("to", x0(F.occ === "memory" ? "In memory of" : "Who\u2019s it for?"), F.occ === "gameday" ? "Team or player, e.g. Wildcats" : "First name, e.g. Maya");
    h += field("msg", "Message", "Write a short message, or tap one below");
    h += '<div class="so-sug">' + o.sug.map(function (s, i) { return '<button type="button" class="cx-f so-chip' + (F.msg === s ? " on" : "") + '" data-so="sug:' + i + '">' + esc(s) + "</button>"; }).join("") + "</div>";
    h += field("sign", "Sign-off", "e.g. Love, Mom & Dad", 1);
    h += '<h3>Channel</h3><button type="button" class="cx-f cx-b so-wide" data-so="chpick">\ud83d\udcfa ' + esc((ci.n ? ci.n + " \u00b7 " : "") + (ci.name || F.ch)) + ' <span class="so-ph">Change \u203a</span></button>';
    var pa = progAt(F.ch, F.start);
    h += '<h3>When <small>Eastern Time</small></h3><div class="so-when"><button type="button" class="cx-f cx-b" data-so="t:-1440">\u2039 Day</button><b>' + esc(win(F.start, F.start + F.dur * MIN)) + '</b><button type="button" class="cx-f cx-b" data-so="t:1440">Day \u203a</button></div>' +
      '<div class="so-when"><button type="button" class="cx-f cx-b" data-so="t:-60">\u2212 1 hr</button><button type="button" class="cx-f cx-b" data-so="t:-15">\u2212 15 min</button><button type="button" class="cx-f cx-b" data-so="t:15">+ 15 min</button><button type="button" class="cx-f cx-b" data-so="t:60">+ 1 hr</button></div>' +
      '<div class="so-when">' + durs.map(function (d) { return '<button type="button" class="cx-f cx-b so-dur' + (F.dur === d ? " pri" : "") + '" data-so="dur:' + d + '">' + (d < 60 ? d + " min" : d / 60 + (d === 60 ? " hour" : " hours")) + "</button>"; }).join("") + "</div>" +
      (pa ? '<div class="so-note">On ' + esc(ci.name || F.ch) + " then: <b>" + esc(pa) + "</b></div>" : "") +
      '<div class="so-note">It pops up for a few seconds, a few times during your window, for everyone watching ' + esc(ci.name || "that channel") + ".</div>";
    h += '<h3>Preview</h3><div class="so-pvbox">' + cardHTML({ occ: F.occ, to: F.to || "Maya", msg: F.msg || o.sug[0], sign: F.sign, from: ME.first || first((sess().user.user_metadata || {}).display_name) || "You" }, true) + "</div>";
    h += '<div class="cx-row so-send"><button type="button" class="cx-f cx-b pri" data-so="send">\ud83d\udce3 Send for approval</button><button type="button" class="cx-f cx-b" data-so="pvplay">\u25b6 Preview on screen</button></div>';
    return h + "</div>";
  };
  function x0(s) { return s; }
  var ST = { pending: ["\u23f3", "Waiting for approval"], approved: ["\u2714", "Approved"], live: ["\ud83d\udd34", "On air now"], aired: ["\ud83d\udce3", "Aired"], rejected: ["\u2716", "Not approved"], cancelled: ["\u2013", "Cancelled"], pulled: ["\u2716", "Taken off the air"], expired: ["\u231b", "Not reviewed in time"] };
  V.mine = function () {
    var h = '<div class="cx-h">\ud83d\udce3 My Shoutouts</div>';
    if (!tok()) return h + gate();
    if (!ME || Date.now() - meAt > 15000) { if (!V.ld) { V.ld = 1; meLoad(function () { V.ld = 0; if (H && cur() && cur().v === "mine") paint(); }); } if (!ME) return h + busy(); }
    var L = ME.items || [], q = ME.quota || {};
    h += '<div class="cx-sub">' + (ME.owner ? "Owner account." : q.per_month ? q.left + " of " + q.per_month + " left this month." : "") + " Times are Eastern.</div><div class=\"so-body\">";
    if (ME.plus || plusLocal()) h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-so="newone">\ud83d\udce3 New shoutout</button></div>';
    if (!L.length) h += '<div class="so-empty">No shoutouts yet.</div>';
    h += L.map(function (x, i) {
      var o = OBY[x.occ] || OBY.justbecause, s = ST[x.state] || ["", x.state], can = x.state === "pending" || x.state === "approved";
      var sub = (x.chnum ? x.chnum + " \u00b7 " : "") + x.chname + " \u00b7 " + win(x.start, x.end);
      var st = s[1] + (x.state === "approved" ? " \u00b7 airs " + day(x.start) + " " + hm(x.start) + " ET" : x.state === "aired" || x.state === "live" ? (x.seen ? " \u00b7 seen on " + x.seen + (x.seen === 1 ? " screen" : " screens") : "") : "");
      return '<div class="so-item"><div class="so-ii">' + o.e + '</div><div class="so-it"><b>' + esc(fill(o.head, x.to)) + "</b><small>" + esc(sub) + '</small><span class="so-st so-st-' + esc(x.state) + '">' + s[0] + " " + esc(st) + "</span>" + (x.note ? '<small class="so-nt">Note from Cable: ' + esc(x.note) + "</small>" : "") +
        '</div><div class="so-ia"><button type="button" class="cx-f cx-b' + (i === 0 && !(ME.plus || plusLocal()) ? " cx-auto" : "") + '" data-so="pv:' + esc(x.id) + '">Preview</button>' + (can ? '<button type="button" class="cx-f cx-b" data-so="cancel:' + esc(x.id) + '">Cancel</button>' : "") + "</div></div>";
    }).join("");
    return h + "</div>";
  };
  V.ch = function () { // channel picker: the one you're watching + popular first, then the whole lineup (type a number on a remote)
    var c = C(), L = (c && c.CH) || [], f = (H.chq || "").toLowerCase(), cur0 = c && c.S ? c.CH[c.S.ch] : null, seen = {}, rows = [];
    function ok(ch) { return ch && !ch.adult && ch.id !== "afterdark" && !(ch.g && /radio/i.test(String(ch.g))); }
    function add(ch, tag) { if (!ok(ch) || seen[ch.id]) return; if (f && (ch.name + " " + ch.n + " " + (ch.call || "")).toLowerCase().indexOf(f) < 0) return; seen[ch.id] = 1; rows.push([ch, tag]); }
    if (!f) { add(cur0, "Watching now"); POP.forEach(function (id) { add(chInfo(id).n ? chInfo(id) : null, "Popular"); }); }
    L.forEach(function (ch) { add(ch, ""); });
    var h = '<div class="cx-h">\ud83d\udcfa Pick a channel</div><div class="cx-sub">' + (isTV() ? "Type a channel number on your remote to jump to it." : "Search by name or number.") + "</div>";
    if (!isTV()) h += '<input class="cx-in cx-f so-in" data-chq="1" placeholder="Search channels" value="' + esc(H.chq || "") + '" autocomplete="off">';
    h += '<div class="so-body so-chl">' + rows.slice(0, isTV() ? 700 : 300).map(function (r, i) {
      return '<button type="button" class="cx-f so-chr' + (r[0].id === F.ch ? " on" : "") + (i === 0 && isTV() ? " cx-auto" : "") + '" data-so="ch:' + esc(r[0].id) + '" data-n="' + esc(r[0].n) + '"><b>' + esc(r[0].n) + "</b><span>" + esc(r[0].name) + "</span>" + (r[1] ? "<small>" + esc(r[1]) + "</small>" : "") + "</button>";
    }).join("") + (rows.length ? "" : '<div class="so-empty">No channels match.</div>') + "</div>";
    return h;
  };
  var KB = "ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890".split("").concat(["'", "!", ".", ",", "&", "-", "?"]);
  V.kb = function (k) { // TV on-screen keyboard for one field
    var v = F[k] || "", lb = { to: "Who\u2019s it for?", msg: "Message", sign: "Sign-off" }[k];
    var h = '<div class="cx-h">\u270e ' + esc(lb) + '</div><div class="so-kv">' + (v ? esc(v) : '<span class="ph">Start typing\u2026</span>') + '<span class="so-car"></span></div><div class="so-cnt' + (v.length > lim(k) ? " bad" : "") + '">' + v.length + "/" + lim(k) + '</div><div class="so-keys">';
    var shift = H.kbs !== false;
    h += KB.map(function (c, i) { var t = /[A-Z]/.test(c) ? (shift ? c : c.toLowerCase()) : c; return '<button type="button" class="cx-f so-key' + (i === 0 ? " cx-auto" : "") + '" data-so="k:' + esc(t) + '">' + esc(t) + "</button>"; }).join("");
    h += '<button type="button" class="cx-f so-key wide" data-so="k: ">Space</button><button type="button" class="cx-f so-key" data-so="kshift">\u21e7</button><button type="button" class="cx-f so-key" data-so="kdel">\u232b</button><button type="button" class="cx-f so-key" data-so="kclr">Clear</button><button type="button" class="cx-f so-key wide pri" data-so="kdone">Done</button></div>';
    return h;
  };
  function digits(d) { // a remote's number keys in the channel picker: jump to that channel
    var v = cur(); if (!v || v.v !== "ch") return;
    H.dg = ((H.dgT && Date.now() - H.dgT < 1500 ? H.dg : "") + d).slice(-4); H.dgT = Date.now();
    var b = H.m.box.querySelector('.so-chr[data-n="' + H.dg + '"]');
    if (b) { paint('.so-chr[data-n="' + H.dg + '"]'); try { b = H.m.box.querySelector('.so-chr[data-n="' + H.dg + '"]'); b.scrollIntoView({ block: "center" }); } catch (e) {} }
    toast("Channel " + H.dg, 1200);
  }
  function click(e) {
    var b = e.target.closest && e.target.closest("[data-so]"); if (!b || !H) return;
    var a = b.getAttribute("data-so"), i = a.indexOf(":"), k = i < 0 ? a : a.slice(0, i), v = i < 0 ? "" : a.slice(i + 1);
    if (k === "close") return H.m.close();
    if (k === "back") return back();
    if (k === "signin") { H.m.close(); setTimeout(function () { var c = C(); if (c && c.openOD && c.screens && c.screens.accountScreen) c.openOD(c.screens.accountScreen()); else toast("Sign in from Settings \u203a Account"); }, 60); return; }
    if (k === "join") { H.m.close(); return CX.nag("On-Air Shoutouts"); }
    if (k === "mine") return go("mine");
    if (k === "newone") { F = null; return go("new"); }
    if (k === "occ") { readIn(); F.occ = v; return paint('[data-so="occ:' + v + '"]'); }
    if (k === "sug") { readIn(); F.msg = OBY[F.occ].sug[+v] || ""; return paint('[data-so="sug:' + v + '"]'); }
    if (k === "t") { readIn(); var t = F.start + (+v) * MIN, lo = Math.ceil((now() + ((ME && ME.cfg && ME.cfg.min_lead_min) || 20) * MIN) / Q) * Q, hi = now() + ((ME && ME.cfg && ME.cfg.max_ahead_days) || 60) * DAY; F.start = Math.max(lo, Math.min(hi - hi % Q, t)); return paint('[data-so="t:' + v + '"]'); }
    if (k === "dur") { readIn(); F.dur = +v; return paint('[data-so="dur:' + v + '"]'); }
    if (k === "chpick") { readIn(); H.chq = ""; return go("ch"); }
    if (k === "ch") { F.ch = v; back(); return paint('[data-so="chpick"]'); }
    if (k === "kb") { H.kbs = true; return go("kb", v); }
    if (k === "k" || k === "kdel" || k === "kclr" || k === "kshift") {
      var fk = cur().a, s = F[fk] || "";
      if (k === "k") { s += v; if (H.kbs !== false && s.length === 1) H.kbs = false; } else if (k === "kdel") s = s.slice(0, -1); else if (k === "kclr") s = ""; else H.kbs = H.kbs === false;
      F[fk] = s.slice(0, lim(fk) + 10); return paint('[data-so="' + a.replace(/"/g, "") + '"]');
    }
    if (k === "kdone") { back(); return; }
    if (k === "pvplay") { readIn(); return previewOnScreen({ occ: F.occ, to: F.to || "Maya", msg: F.msg || OBY[F.occ].sug[0], sign: F.sign, from: (ME && ME.first) || "You" }); }
    if (k === "pv") { var it = null; ((ME && ME.items) || []).forEach(function (x) { if (x.id === v) it = x; }); if (it) previewOnScreen(it); return; }
    if (k === "cancel") return cancel(v);
    if (k === "send") return send();
  }
  function readIn() { if (!H || !F) return; [].forEach.call(H.m.box.querySelectorAll("[data-in]"), function (x) { F[x.getAttribute("data-in")] = x.value; }); }
  function trim(s) { return String(s || "").replace(/^\s+|\s+$/g, "").replace(/\s+/g, " "); }
  function send() {
    readIn(); F.to = trim(F.to); F.msg = trim(F.msg); F.sign = trim(F.sign);
    if (!F.to) return toast(F.occ === "memory" ? "Who is it in memory of?" : "Who is the shoutout for?");
    if (F.to.length > lim("to")) return toast("Keep the name to " + lim("to") + " characters.");
    if (F.msg.length < 2) return toast("Add a short message, or tap one of the suggestions.");
    if (F.msg.length > lim("msg")) return toast("Keep the message to " + lim("msg") + " characters.");
    if (F.sign.length > lim("sign")) return toast("Keep the sign-off to " + lim("sign") + " characters.");
    if (/https?:|www\.|@\w/.test(F.to + F.msg + F.sign)) return toast("Links and @handles can\u2019t go on screen.", 4000);
    var b = H.m.box.querySelector('[data-so="send"]'); if (b) { b.disabled = true; b.textContent = "Sending\u2026"; }
    var ci = chInfo(F.ch), pd = cur() && cur().a && cur().a.paid;
    if (pd) return api("POST", "/shop/buy", { item: "shoutout", ph: ph(), kids: kids() ? 1 : 0, so: { occ: F.occ, to: F.to, msg: F.msg, sign: F.sign, ch: F.ch, chname: ci.name, chnum: String(ci.n || ""), start: F.start, dur: F.dur } }, function (err, j) {
      if (err) { if (b) { b.disabled = false; b.innerHTML = "\ud83d\udce3 Send for approval"; } toast(err, 5000); return; }
      F = null; try { W.CABLE_PLAY && W.CABLE_PLAY.refresh(); } catch (x) {} meLoad(function () { if (!H) return; H.st = [{ v: "mine" }]; paint(); });
      toast("\ud83d\udce3 Sent with points! It\u2019s waiting for approval. Not approved = points back.", 5000);
    });
    api("POST", "/so/new", { occ: F.occ, to: F.to, msg: F.msg, sign: F.sign, ch: F.ch, chname: ci.name, chnum: String(ci.n || ""), start: F.start, dur: F.dur, ph: ph() }, function (err, j) {
      if (err) { if (b) { b.disabled = false; b.innerHTML = "\ud83d\udce3 Send for approval"; } var f = j && j.field; toast(err, 5000); if (f && !isTV()) { var el = H && H.m.box.querySelector('[data-in="' + f + '"]'); if (el) try { el.focus(); } catch (x) {} } return; }
      F = null; meLoad(function () { if (!H) return; H.st = [{ v: "mine" }]; paint(); });
      toast("\ud83d\udce3 Sent! You\u2019ll see it here once it\u2019s approved.", 4500);
    });
  }
  function cancel(id) {
    api("POST", "/so/cancel", { id: id }, function (err) { if (err) return toast(err, 4000); toast("Shoutout cancelled."); meLoad(function () { paint(); }); });
  }
  function previewOnScreen(x) { // close the form and play it on the picture right now (only you see it)
    var c = C(); if (H) H.m.close();
    var it = { id: "pv", occ: x.occ, to: x.to, msg: x.msg, sign: x.sign, from: x.from || (ME && ME.first) || "You", ch: "", end: now() + HOUR };
    setTimeout(function () {
      try { if (c && c.S && c.S.mode !== "tv" && c.goLive) c.goLive(); } catch (e) {}
      setTimeout(function () { var el = show(it, { preview: 1, secs: 10 }); if (el) { SHOW.x = { id: "pv", ch: (c.CH[c.S.ch] || {}).id, end: now() + HOUR, preview: 1 }; toast("Preview \u00b7 only you see this", 2500); } }, 450);
    }, 80);
  }

  /* ---------- entry points ---------- */
  CX.row(function () { return ["so-send", "On-Air Shoutouts \u00b7 send one (Cable+)", tok() ? "Open" : "Sign in"]; });
  CX.act("so-send", function () { open("new"); });
  CX.row(function () { return ["so-on", "Show On-Air Shoutouts on screen", on() ? "On" : "Off"]; });
  CX.act("so-on", function () { lss("cable_so_on", on() ? 0 : 1); if (!on()) hide(true); toast("On-Air Shoutouts " + (on() ? "will show" : "are hidden") + " on this device."); CX.settingsRe("so-on"); });
  CX.remote("shoutout", "Shoutout", "\ud83d\udce3", function () { open("new"); });
  // My Account: "My Shoutouts" just above Sign Out (edited in place so other features' hooks still run)
  CX.on("odItems", function (items) {
    try {
      if (!items || !items.length || !tok()) return;
      var so = -1, has = false;
      for (var i = 0; i < items.length; i++) { var it = items[i]; if (!it) continue; if (it.cxso) has = true; if (it.label === "Sign Out" && typeof it.go === "function") so = i; }
      if (so < 0 || has || !/^Signed in as /.test((items[0] && items[0].label) || "")) return;
      items.splice(so, 0, { cxso: 1, label: "\ud83d\udce3 My Shoutouts", ic: "&#9733;", go: function () { open("mine"); }, info: "<h3>My Shoutouts</h3><p>Cable+ members put birthday, anniversary, game-day and other shoutouts on the air. See if yours is waiting, approved or has aired, or send a new one.</p>" });
    } catch (e) {}
  });
  // Cable Play hub: a Shoutouts tile next to the other games (play.js stays untouched)
  function hubTile() {
    var t = D.querySelector(".cp-ov .cp-tiles"); if (!t || t.querySelector("[data-sot]")) return;
    var b = D.createElement("button"); b.type = "button"; b.className = "cx-f cp-tile" + (plusLocal() || (ME && ME.plus) ? "" : " lk"); b.setAttribute("data-sot", "1");
    b.innerHTML = "<i>\ud83d\udce3</i><b>On-Air Shoutouts</b><small>" + (plusLocal() || (ME && ME.plus) ? "Put a shoutout on the air" : "\u2726 Cable+") + "</small>";
    t.appendChild(b);
  }
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-sot]") : null; if (!b) return;
    e.preventDefault(); e.stopPropagation(); var ov = D.querySelector(".cp-ov"); try { if (W.CABLE_PLAY && ov) { var x = ov.querySelector('[data-cp="close"]'); if (x) x.click(); } } catch (x) {}
    setTimeout(function () { open("new"); }, 60);
  }, true);
  if (W.MutationObserver) new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (t && t.nodeType === 1 && (t === D.body || (t.closest && t.closest(".cp-ov")))) { if (D.querySelector(".cp-ov .cp-tiles")) setTimeout(hubTile, 0); return; } }
  }).observe(D.body || D.documentElement, { childList: true, subtree: true });
  function deep() {
    var m = /[?&]shoutout=(new|mine|1)\b/.exec(location.search); if (!m) return;
    var t = 0, iv = setInterval(function () { var c = C(); if ((c && c.S && c.S.started) || ++t > 40) { clearInterval(iv); open(m[1] === "mine" ? "mine" : "new"); } }, 500);
  }

  /* ---------- styles ---------- */
  (function css() {
    var st = D.createElement("style");
    st.textContent =
      /* lower-third: sits bottom-left inside the picture, above the scrub/caption zone, clear of the corner bug (bottom-right) */
      "#screen .so-lt{position:absolute;z-index:6;left:3.2%;bottom:11%;width:min(50%,42em);display:flex;align-items:stretch;gap:0;border-radius:1.1em;overflow:visible;color:#fff;font-family:var(--ui,Lato,Inter,system-ui,sans-serif);" +
      "box-shadow:0 .9em 2.6em rgba(0,0,0,.55),0 0 0 1px rgba(255,255,255,.14) inset;background:linear-gradient(120deg,var(--a),var(--b));transform:translateX(-112%) scale(.96);opacity:0;transition:transform .7s cubic-bezier(.2,1.2,.3,1),opacity .5s ease;pointer-events:auto;line-height:1.25;text-align:left}" +
      "#screen .so-lt.in{transform:none;opacity:1}#screen .so-lt.out{transform:translateY(40%);opacity:0;transition:transform .55s ease-in,opacity .5s ease-in}" +
      "#screen .so-lt.so-narrow{width:auto;right:3.2%;bottom:14%}#screen .so-narrow .so-ic{width:3.6em}#screen .so-narrow .so-ic span{font-size:2em}" +
      ".so-lt::after{content:'';position:absolute;inset:0;border-radius:inherit;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);background-size:250% 100%;animation:sosh 3.2s ease-in-out .5s 2;pointer-events:none}" +
      "@keyframes sosh{0%{background-position:120% 0}100%{background-position:-120% 0}}" +
      ".so-ic{flex:none;width:4.6em;display:flex;align-items:center;justify-content:center;border-radius:1.1em 0 0 1.1em;background:rgba(0,0,0,.22);position:relative}" +
      ".so-ic span{font-size:2.5em;line-height:1;animation:sopop .9s cubic-bezier(.3,1.6,.4,1) .35s both,sobob 2.6s ease-in-out 1.3s infinite}" +
      "@keyframes sopop{0%{transform:scale(0) rotate(-25deg)}100%{transform:none}}@keyframes sobob{50%{transform:translateY(-.08em) rotate(-4deg)}}" +
      ".so-tx{flex:1;min-width:0;padding:.72em 2.4em .78em 1em;position:relative;z-index:1}" +
      ".so-k{font-size:.68em;font-weight:800;letter-spacing:.14em;text-transform:uppercase;opacity:.92;color:var(--k,#fff)}" +
      ".so-h{font-size:1.38em;font-weight:900;letter-spacing:-.01em;margin:.08em 0 .12em;text-shadow:0 .06em .2em rgba(0,0,0,.35);overflow-wrap:anywhere}" +
      ".so-m{font-size:.98em;opacity:.97;overflow-wrap:anywhere}.so-f{font-size:.74em;margin-top:.35em;opacity:.9}.so-f b{font-weight:800}" +
      ".so-x{position:absolute;top:.45em;right:.5em;z-index:3;width:1.9em;height:1.9em;border-radius:50%;border:0;background:rgba(0,0,0,.28);color:#fff;font:inherit;font-size:.82em;cursor:pointer;line-height:1.9em;padding:0}" +
      ".so-x:hover,.so-x:focus{background:rgba(0,0,0,.5)}html.tv .so-x,.cx-tv .so-x{display:none}" +
      ".so-bar{position:absolute;left:1.1em;right:1.1em;bottom:.28em;height:.18em;border-radius:1em;background:rgba(255,255,255,.18);overflow:hidden}.so-bar i{display:block;height:100%;background:rgba(255,255,255,.75);transform-origin:left;animation:sobar linear 14s forwards}" +
      "@keyframes sobar{from{transform:scaleX(1)}to{transform:scaleX(0)}}" +
      ".so-fx{position:absolute;inset:-1.6em 0 0 0;overflow:hidden;pointer-events:none;border-radius:1.1em;z-index:0}.so-fx i{position:absolute;top:-1em;display:block}" +
      /* occasion themes */
      ".so-birthday{--a:#ff2f7e;--b:#ff9a1f;--k:#fff4c2}.so-birthday .so-fx i{width:.42em;height:.7em;background:#fff;animation:sofall linear infinite}.so-birthday .so-fx i:nth-child(3n){background:#ffe14d}.so-birthday .so-fx i:nth-child(3n+1){background:#5ee7ff}.so-birthday .so-fx i:nth-child(4n){border-radius:50%;width:.5em;height:.5em}" +
      ".so-anniversary{--a:#8e0e3c;--b:#d8577e;--k:#ffd9a8}.so-anniversary .so-fx i:before{content:'\\2665';color:rgba(255,214,226,.85);font-size:1.1em}.so-anniversary .so-fx i{top:auto;bottom:-1.2em;animation:sorise ease-in infinite}" +
      ".so-graduation{--a:#0f1f57;--b:#2d4fb3;--k:#ffd34d}.so-graduation .so-fx i:before{content:'\\1F393';font-size:1.05em}.so-graduation .so-fx i{top:auto;bottom:-1.2em;animation:sotoss ease-out infinite}.so-graduation .so-ic{background:rgba(255,211,77,.18)}" +
      ".so-gameday{--a:#0b4d2c;--b:#178a4c;--k:#fff}.so-gameday .so-tx{background:repeating-linear-gradient(90deg,transparent 0 2.9em,rgba(255,255,255,.07) 2.9em 3em)}.so-gameday .so-fx i{top:-30%;width:2.2em;height:160%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent);transform:skewX(-18deg);animation:solight ease-in-out infinite}.so-gameday .so-ic{background:rgba(0,0,0,.35)}" +
      ".so-congrats{--a:#5b21d6;--b:#11b5a4;--k:#fff1a8}.so-congrats .so-fx i{width:.45em;height:.45em;border-radius:50%;background:#fff3a0;top:50%;animation:soburst ease-out infinite}.so-congrats .so-fx i:nth-child(2n){background:#ff8ad8}" +
      ".so-holiday{--a:#0b5a37;--b:#b3122e;--k:#ffe9a8}.so-holiday .so-fx i:before{content:'\\2744';color:rgba(255,255,255,.9);font-size:.9em}.so-holiday .so-fx i{animation:sosnow linear infinite}" +
      ".so-memory{--a:#23262e;--b:#4a505c;--k:#d7dbe3}.so-memory .so-ic span{animation:sopop .9s ease .35s both,soglow 3s ease-in-out 1.2s infinite;filter:drop-shadow(0 0 .25em rgba(255,236,190,.55))}.so-memory::after{animation:none}.so-memory .so-h{font-weight:700;letter-spacing:.01em}" +
      ".so-justbecause{--a:#ff6a4d;--b:#ffb21f;--k:#fff}.so-justbecause .so-fx i:before{content:'\\2726';color:rgba(255,255,255,.95);font-size:.8em}.so-justbecause .so-fx i{top:auto;bottom:10%;animation:sotwinkle ease-in-out infinite}" +
      "@keyframes sofall{0%{transform:translateY(-1em) rotate(0);opacity:0}10%{opacity:1}100%{transform:translateY(9em) rotate(540deg);opacity:0}}" +
      "@keyframes sorise{0%{transform:translateY(0) scale(.6);opacity:0}20%{opacity:1}100%{transform:translateY(-7em) scale(1.1);opacity:0}}" +
      "@keyframes sotoss{0%{transform:translateY(0) rotate(0);opacity:0}15%{opacity:1}55%{transform:translateY(-6em) rotate(200deg);opacity:1}100%{transform:translateY(-3em) rotate(360deg);opacity:0}}" +
      "@keyframes solight{0%{transform:translateX(-4em) skewX(-18deg);opacity:0}30%{opacity:1}100%{transform:translateX(40em) skewX(-18deg);opacity:0}}" +
      "@keyframes soburst{0%{transform:translate(0,0) scale(.2);opacity:0}15%{opacity:1}100%{transform:translate(var(--dx,2em),-4em) scale(1);opacity:0}}" +
      ".so-congrats .so-fx i:nth-child(odd){--dx:-2.5em}.so-congrats .so-fx i:nth-child(3n){--dx:3.5em}" +
      "@keyframes sosnow{0%{transform:translate(0,-1em);opacity:0}15%{opacity:1}100%{transform:translate(1.2em,8em);opacity:0}}" +
      "@keyframes soglow{50%{filter:drop-shadow(0 0 .6em rgba(255,236,190,.9))}}" +
      "@keyframes sotwinkle{0%,100%{transform:scale(.2);opacity:0}50%{transform:scale(1.2) translateY(-2em);opacity:1}}" +
      "@media (prefers-reduced-motion:reduce){.so-lt,.so-lt *{animation:none!important;transition:opacity .3s!important}.so-fx{display:none}}" +
      /* preview inside the form */
      ".so-pvbox{position:relative;border-radius:14px;padding:1.4rem 1rem;background:#0b0f19 linear-gradient(135deg,#1a2238,#0b0f19);font-size:clamp(11px,1.6vw,17px);overflow:hidden}" +
      ".so-pvbox .so-lt{position:relative;left:auto;bottom:auto;width:auto;max-width:44em;transform:none;opacity:1;display:flex;border-radius:1.1em;color:#fff;font-family:var(--ui,Lato,Inter,system-ui,sans-serif);background:linear-gradient(120deg,var(--a),var(--b));box-shadow:0 .9em 2.6em rgba(0,0,0,.55);line-height:1.25;text-align:left}" +
      ".so-pvbox .so-tx{padding-right:1em}.so-pv .so-ic span{animation:sobob 2.6s ease-in-out infinite}" +
      /* the form */
      ".so-ov .cx-box{width:min(820px,100%)}.so-ov h3{font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;opacity:.65;margin:1.05rem 0 .45rem;display:flex;gap:.5rem;align-items:baseline}.so-ov h3 small{text-transform:none;letter-spacing:0;font-weight:400}" +
      ".so-ov .cx-h{margin-top:1.4rem}.so-plus{display:inline-block;font-size:.7rem;font-weight:800;letter-spacing:.1em;padding:.25rem .6rem;border-radius:999px;background:linear-gradient(90deg,#d4af5a,#f5d77a);color:#111;vertical-align:middle;margin-left:.4rem}" +
      ".so-bk{position:absolute;top:.9rem;left:1rem;background:none;border:0;color:inherit;font:inherit;font-weight:700;opacity:.75;padding:.3rem .5rem;border-radius:8px;cursor:pointer}" +
      ".so-q{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;background:rgba(124,196,255,.13);border-radius:10px;padding:.55rem .8rem;margin:.6rem 0 .2rem;font-weight:700;font-size:.92rem}.so-lnk{background:none;border:0;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;padding:.2rem .3rem;border-radius:6px}" +
      ".so-occs{display:grid;grid-template-columns:repeat(4,1fr);gap:.45rem}.so-occ{display:flex;flex-direction:column;align-items:center;gap:.15rem;padding:.6rem .3rem;border-radius:12px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.08);color:inherit;font:inherit;cursor:pointer}.so-occ i{font-style:normal;font-size:1.6rem;line-height:1}.so-occ b{font-size:.85rem}" +
      ".so-occ.on{border-color:transparent;color:#fff;background:linear-gradient(120deg,var(--a),var(--b))}.so-o-birthday{--a:#ff2f7e;--b:#ff9a1f}.so-o-anniversary{--a:#8e0e3c;--b:#d8577e}.so-o-graduation{--a:#0f1f57;--b:#2d4fb3}.so-o-gameday{--a:#0b4d2c;--b:#178a4c}.so-o-congrats{--a:#5b21d6;--b:#11b5a4}.so-o-holiday{--a:#0b5a37;--b:#b3122e}.so-o-memory{--a:#23262e;--b:#4a505c}.so-o-justbecause{--a:#ff6a4d;--b:#ffb21f}" +
      ".so-in{width:100%;box-sizing:border-box}.so-wide{width:100%;text-align:left}.so-ph{opacity:.55;font-weight:400}.so-cnt{margin-left:auto;font-weight:400;letter-spacing:0;font-size:.78rem;opacity:.7}.so-cnt.bad{color:#e8173f;opacity:1;font-weight:700}" +
      ".so-sug{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.45rem}.so-chip{font:inherit;font-size:.85rem;color:inherit;padding:.4rem .75rem;border-radius:999px;border:1px solid rgba(128,128,128,.35);background:rgba(128,128,128,.08);cursor:pointer;text-align:left}.so-chip.on{background:#e8173f;border-color:#e8173f;color:#fff}" +
      ".so-when{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap;margin:.35rem 0}.so-when b{min-width:15em;text-align:center}.so-note{font-size:.85rem;opacity:.75;margin:.3rem 0}.so-send{margin-top:1rem}" +
      ".so-ov .cx-on,.so-occ.cx-on,.so-chip.cx-on,.so-chr.cx-on,.so-key.cx-on,.so-lnk.cx-on,.so-bk.cx-on{box-shadow:0 0 0 3px #7cc4ff;outline:none}" +
      ".so-gate{display:flex;flex-direction:column;gap:.45rem;align-items:flex-start;border-radius:14px;padding:.9rem 1.1rem;border:1px dashed rgba(128,128,128,.45);margin:.8rem 0}.so-gate span{opacity:.8;font-size:.92rem;line-height:1.4}" +
      ".so-err{background:rgba(232,23,63,.14);border-radius:10px;padding:.7rem .9rem;margin:.6rem 0}.so-empty{opacity:.7;padding:.8rem 0}.so-busy{display:flex;gap:.6rem;align-items:center;opacity:.75;padding:1rem 0}.so-spin{width:18px;height:18px;border-radius:50%;border:3px solid rgba(128,128,128,.3);border-top-color:currentColor;animation:sosp 1s linear infinite}@keyframes sosp{to{transform:rotate(360deg)}}" +
      ".so-item{display:flex;gap:.8rem;align-items:center;padding:.7rem .2rem;border-bottom:1px solid rgba(128,128,128,.18)}.so-ii{font-size:1.8rem}.so-it{flex:1;display:flex;flex-direction:column;gap:.12rem;min-width:0}.so-it small{opacity:.7}.so-ia{display:flex;gap:.35rem;flex-wrap:wrap;justify-content:flex-end}" +
      ".so-st{font-weight:800;font-size:.85rem}.so-st-pending{color:#b7791f}.so-st-approved,.so-st-aired{color:#11843f}.so-st-live{color:#e8173f}.so-st-rejected,.so-st-pulled{color:#c0392b}.so-st-cancelled,.so-st-expired{opacity:.6}.so-nt{font-style:italic}" +
      ".so-chl{display:flex;flex-direction:column;gap:.25rem;max-height:60vh;overflow:auto;margin-top:.5rem}.so-chr{display:flex;gap:.8rem;align-items:center;text-align:left;padding:.55rem .75rem;border-radius:10px;border:0;background:rgba(128,128,128,.08);color:inherit;font:inherit;cursor:pointer}.so-chr b{min-width:3em;opacity:.8}.so-chr span{flex:1}.so-chr small{opacity:.6;font-size:.75rem}.so-chr.on{background:rgba(232,23,63,.18)}" +
      ".so-kv{font-size:1.5rem;font-weight:700;min-height:2.2rem;padding:.4rem .7rem;border-radius:10px;background:rgba(128,128,128,.12);margin:.4rem 0 .3rem;overflow-wrap:anywhere}.so-kv .ph{opacity:.45;font-weight:400}.so-car{display:inline-block;width:2px;height:1.2em;background:currentColor;vertical-align:-3px;margin-left:2px;animation:sobl 1s steps(2) infinite}@keyframes sobl{50%{opacity:0}}" +
      ".so-keys{display:grid;grid-template-columns:repeat(11,1fr);gap:.3rem;margin-top:.5rem}.so-key{font:inherit;font-weight:700;color:inherit;padding:.55rem 0;border-radius:8px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.1);cursor:pointer}.so-key.wide{grid-column:span 3}.so-key.pri{background:#e8173f;border-color:#e8173f;color:#fff}" +
      "html.tv .so-ov .cx-box{font-size:1.1rem}@media (max-width:520px){.so-occs{grid-template-columns:repeat(4,1fr)}.so-occ b{font-size:.72rem}.so-when b{min-width:0;flex:1 1 100%;order:-1;text-align:left}.so-item{flex-wrap:wrap}.so-ia{width:100%;justify-content:flex-start;padding-left:2.6rem}}";
    (D.head || D.documentElement).appendChild(st);
  })();

  /* ---------- boot ---------- */
  function boot() {
    var c = C(); if (!c || !c.S) return setTimeout(boot, 600);
    hookBack(); setInterval(hookBack, 2000);
    setTimeout(function () { load(true); }, 4000);
    setInterval(function () { load(false); }, 30000);
    setInterval(tick, 2000);
    D.addEventListener("visibilitychange", function () { if (!D.hidden) load(false); else hide(true); });
    deep();
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();

  W.CABLE_SO = { open: open, show: function (x, o) { return show(x, o || { preview: 1 }); }, hide: hide, live: function () { return LIVE; }, _t: { load: load, tick: tick, pick: pick, et: et, etOff: etOff, win: win, OCC: OCC, cardHTML: cardHTML, me: function () { return ME; } } };
})(window, document);
