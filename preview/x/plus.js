/* Cable Prism: Cable+ (2026-12-31, parity port; Chase: every old feature native in Prism before launch).
   Gating engine = the shared perks.js (loaded before app.js, exactly as the old app does): the same storage keys
   (cable_perks, cable_ad, cable_perks_own, cable_perks_lineup, cable_perks_votes, cable_perks_name, cable_perks_pend), the same
   perks.json checks (31/92/365-day codes, founder codes, revocations, Square / PayPal subs by account email, Cable Points
   grants), so every existing member is simply on here with no re-activation. Its screens (join, card / PayPal, code entry,
   Already subscribed, Donors, vote, request, support, Donors-wall name, welcome name, lineup, After Dark code) open as
   overlays re-skinned by x/plus.css with the active theme's variables.
   Native here: the Cable+ page (#/plus), Settings rows, My Channels editor (#/plus/mych, 9999/9998/9997, same
   cable_perks_own format), locked channels in the Prism guide (After Dark 900, First Look, My Channels) with the old rules:
     After Dark = its own $3 add-on (cable_ad) + the 18+ year-of-birth check (cable_18) and never on Kids profiles;
     First Look = members-only until its date (play.json, CABLE_PLAY.firstLook); My Channels = Cable+ only.
   Runtime for the shared Cable+ modules (badges.js, lounge.js, play.js Points / Shop, shoutouts.js, fantasy.js, all on ext.js CX
   modals): window.CABLE (the few fields they read: channel list, what is playing, tune, account screen) mapped to Prism, #toast,
   their Settings rows (CX.row / CX.act) listed under Settings > Cable+ extras, and their remote-menu entries as tiles here.
   ES5 for old TV browsers. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X) return;
  function LS() { return X.LS || W.localStorage; }
  function rd(k) { try { return JSON.parse(LS().getItem(k) || "null"); } catch (e) { return null; } }
  function wr(k, v) { try { v == null ? LS().removeItem(k) : LS().setItem(k, JSON.stringify(v)); } catch (e) {} }
  function PK() { return W.CABLE_PERKS || null; }
  function plus() { var p = PK(); return !!(p && p.on && p.on()); }
  function adOn() { var p = PK(); return !!(p && p.adOn && p.adOn()); }
  function kids() { var c = X.pfCur && X.pfCur(); return !!(c && c.kids); }
  function esc(s) { return X.esc(s); }
  function open(v) { var p = PK(); if (p) p.open(v); else X.toast("Cable+ is still loading. Try again in a moment."); }

  /* ---------- runtime for the shared modules ---------- */
  /* toast element the shared modules write to (#toast) */
  var T = D.getElementById("toast");
  if (!T) { T = D.createElement("div"); T.id = "toast"; T.className = "cx5-toast"; T.setAttribute("role", "status"); T.setAttribute("aria-live", "polite"); T.hidden = true; D.body.appendChild(T); }
  /* logos inside the shared overlays: the Prism logo never changes (old cable-logo*.png / cableplus-logo.png are swapped) */
  var LOGO = X.U5("brand/cableplus-logo-prism.png"), CLOGO = X.U5("../brand/cable-prism.svg");
  function swapImgs(root) {
    if (!root || !root.querySelectorAll) return;
    [].forEach.call(root.querySelectorAll("img"), function (im) {
      var s = im.getAttribute("src") || "";
      if (/(^|\/)cableplus-logo\.png/.test(s)) im.src = LOGO;
      else if (/(^|\/)cable-logo(-[a-z0-9]+)?\.png/.test(s)) { im.src = CLOGO; im.style.filter = "none"; }
    });
  }
  if (W.MutationObserver) new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1 && (n.id === "cable-perks" || /\bcx-ov\b/.test(n.className || "") || n.querySelector)) swapImgs(n); }); }); }).observe(D.body, { childList: true, subtree: true });
  if (!W.CABLE_KIDS) W.CABLE_KIDS = { on: kids };
  if (!W.CABLE_PROFILES) W.CABLE_PROFILES = { cur: function () { return X.pfCur(); }, sfx: function () { var c = X.pfCur(); return !c || c.id === "p1" ? "" : "~" + c.id; } };
  /* window.CABLE: what the shared modules read from the old app, answered from Prism */
  var NOW = { live: null, vod: null, started: false };
  W.addEventListener("p5:play", function (e) {
    var d = e.detail || {}; NOW.started = true;
    if (d.kind === "live") { NOW.live = d.chId; NOW.vod = null; } else { NOW.vod = { title: d.title || "", ci: d.ci }; NOW.live = null; }
    var p = X.player && X.player(); if (p && p.v && !D.getElementById("hls")) p.v.id = "hls";   /* badges / points read the playing <video id="hls"> */
    /* on-air layer the shared modules draw into (#screen: shoutout lower-thirds, Lounge pill, Bingo chip) */
    if (p && p.el && !D.getElementById("screen")) { var sc = D.createElement("div"); sc.id = "screen"; sc.className = "scr5"; p.el.appendChild(sc); }
  });
  W.addEventListener("p5:close", function () { NOW.live = null; NOW.vod = null; });
  function chList() { return (X.S && X.S.ch) || []; }
  function chIdx(id) { var l = chList(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return i; return -1; }
  function vodSrc() { var p = X.player && X.player(); return p && p.srcs && p.srcs.length ? p.srcs[p.srcs.length - 1] : ""; }
  var C = W.CABLE = W.CABLE || {};
  var S5 = {};
  Object.defineProperty(S5, "ch", { get: function () { var id = NOW.live || LS().getItem("cable_chid"); return Math.max(0, chIdx(id)); } });
  Object.defineProperty(S5, "mode", { get: function () { var p = X.player && X.player(); if (p) return p.live ? "tv" : "od"; return /^#\/settings/.test(location.hash) ? "settings" : /^#\/live/.test(location.hash) ? "guide" : "home"; } });
  Object.defineProperty(S5, "started", { get: function () { return NOW.started || X.ready; } });
  Object.defineProperty(S5, "playing", { get: function () { var p = X.player && X.player(); return p && p.live && NOW.live ? NOW.live : ""; } });
  Object.defineProperty(S5, "vod", { get: function () { var p = X.player && X.player(); return p && !p.live && NOW.vod ? { i: 0, t: NOW.vod.title } : null; } });
  S5.asleep = false; S5.mvOn = false;
  if (!C.S) C.S = S5;
  if (!C.CH) Object.defineProperty(C, "CH", { configurable: true, get: chList });
  C.tune = C.tune || function (i) { var l = chList(), c = l[((i % l.length) + l.length) % l.length]; if (c) location.hash = "#/play/ch/" + c.id; };
  C.goLive = C.goLive || function () { var id = NOW.live || LS().getItem("cable_chid") || (chList()[0] || {}).id; if (id) location.hash = "#/play/ch/" + id; };
  C.G = C.G || function (i) { return i === 0 && NOW.vod ? [vodSrc(), NOW.vod.title] : null; };
  C.V = C.V || function (i) { return i === 0 && NOW.vod ? { t: NOW.vod.title, sh: -1 } : null; };
  C.shows = C.shows || function () { return []; };
  C.dlg = C.dlg || function () { return false; };
  C.setRe = C.setRe || function () { if (X.renderSettings) X.renderSettings(); };
  C.screens = C.screens || {}; C.screens.accountScreen = C.screens.accountScreen || function () { return "#/account"; };
  C.openOD = C.openOD || function (s) { if (typeof s === "string" && s.charAt(0) === "#") location.hash = s; };
  C.backTop = C.backTop || function () { return false; };

  /* ---------- My Channels (9999 / 9998 / 9997) ---------- */
  function parseSrc(s) {   /* = perks.js parseSrc */
    s = String(s || "").trim(); var m;
    if (/\.m3u8(\?|$)/i.test(s) && /^https:\/\//i.test(s)) return { hls: [s] };
    if ((m = /[?&]list=([A-Za-z0-9_-]{10,})/.exec(s)) || (m = /^((?:PL|UU|OL|FL|LL)[A-Za-z0-9_-]{10,})$/.exec(s))) return { web: "https://www.youtube.com/embed/videoseries?list=" + m[1] + "&autoplay=1&loop=1" };
    if ((m = /(?:channel\/)?(UC[A-Za-z0-9_-]{22})/.exec(s))) return { web: "https://www.youtube.com/embed/videoseries?list=UU" + m[1].slice(2) + "&autoplay=1&loop=1" };
    return null;
  }
  function owns() { var p = PK(); if (p && p.owns) return p.owns(); var o = rd("cable_perks_own"); return !o ? [] : Array.isArray(o) ? o : [o]; }
  function isMine(c) { return /^mychannel\d?$/.test(c.id); }
  /* guide: After Dark stays in the lineup (locked); perks.js adds My Channels and applies Pick Your Lineup (same as the old lineup hook) */
  /* 2027-01-02 (Chase): Cable After Dark ends Mon 2027-02-01 12:00 AM ET (guide.json sun); from then it is in no list, page or row */
  var AD_END = 1801458000;
  function adGone() { return X.now() >= AD_END; }
  X.keepCh.push(function (c) { return c.id === "afterdark" && !adGone(); });
  X.addCh.push(function (list) {
    var p = PK(); if (p && p.addOwn) p.addOwn(list);
    list.forEach(function (c) { if (isMine(c)) { c.k = c.web ? "web" : "hls"; c.cat = []; if (!c.logo) c.logo = ""; } });
  });
  X.chSrc.mychannel = X.chSrc.mychannel2 = X.chSrc.mychannel3 = function (id) { return { hls: (X.S.chById[id] || {}).hls || [] }; };
  /* membership changed while open: add / drop My Channels without a reload */
  function relist() {
    var S = X.S; if (!S || !S.ch) return;
    S.ch = S.ch.filter(function (c) { return !isMine(c); }); var p = PK(); if (p && p.addOwn) p.addOwn(S.ch);
    S.ch.forEach(function (c) { if (isMine(c)) { c.k = c.web ? "web" : "hls"; c.cat = []; } });
    if (kids()) S.ch = S.ch.filter(function (c) { return !isMine(c) && c.id !== "afterdark"; });
    S.chById = {}; S.ch.forEach(function (c) { S.chById[c.id] = c; });
  }
  W.addEventListener("cable-perks", function () { relist(); rerender(); });
  W.addEventListener("cable-afterdark", rerender);
  function fl(id) { try { return W.CABLE_PLAY && W.CABLE_PLAY.firstLook ? W.CABLE_PLAY.firstLook(id) : null; } catch (e) { return null; } }
  function adLocked() { return !(adOn() && LS().getItem("cable_18") === "1"); }
  var LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  X.chTag = function (c) {
    if (c.id === "afterdark") return adLocked() ? '<span class="lk5" title="Locked: 18+ add-on">' + LOCK + "18+</span>" : '<span class="lk5 on">18+</span>';
    if (isMine(c)) return '<span class="lk5 pl">Mine</span>';
    var f = fl(c.id); if (f && f.locked) return '<span class="lk5 pl" title="Cable+ First Look">' + LOCK + "Cable+</span>";
    return "";
  };
  /* guide rows of locked channels show the channel name + "Locked", never the programs (old guide) */
  X.chLock = function (c) { if (c.id === "afterdark" || c.adult) return kids() || adLocked(); var f = fl(c.id); return !!(f && f.locked); };
  /* channel up/down hops over channels that would stop at a lock (old First Look behavior) */
  X.skipCh = function (c) { if (c.id === "afterdark") return adLocked(); var f = fl(c.id); return !!(f && f.locked); };
  X.gates.push(function (c) {
    NOW.tuneId = c.id;
    if (c.id === "afterdark" || c.adult) {
      if (kids()) { X.toast(c.name + " isn\u2019t available on Kids profiles"); return true; }
      if (!adOn()) { X.toast(c.name + " is a $3 add-on"); open("adunlock"); return true; }
      if (LS().getItem("cable_18") !== "1") { age(c); return true; }
      return false;
    }
    if (isMine(c)) {
      if (!plus()) { var p = PK(); if (p) p.nag("Your own channel"); return true; }
      if (c.web) { webCh(c); return true; }
      return false;
    }
    var f = fl(c.id);
    if (f && f.locked) { X.toast("\u2726 " + (f.label || c.name) + " is a First Look for Cable+ members. Opens to everyone " + fdate(f.opens) + "."); var q = PK(); if (q) q.nag(f.label || c.name); return true; }
    return false;
  });
  function fdate(ms) { try { return new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); } catch (e) { return ""; } }
  /* 18+ check: year of birth on the PIN pad (old app: "Adults only · 18+ … Enter the year you were born.") */
  function age(c) {
    X.pinPad({ title: "Adults only \u00b7 18+", sub: c.name + " has nudity and strong sexual content. Enter the year you were born.", check: function () { return true; },
      done: function (y) {
        var yr = +y, now = new Date().getFullYear();
        if (yr > 1900 && now - yr >= 18) { LS().setItem("cable_18", "1"); X.toast("Confirmed 18+ on this device"); setTimeout(function () { location.hash = "#/play/ch/" + c.id; }, 250); rerender(); }
        else X.toast("Sorry, " + c.name + " is for adults 18 and older");
      } });
  }
  /* a My Channel made from a playlist link plays in a full-screen frame (the old app's web player); Back closes it */
  function webCh(c) {
    var L = X.layer("mych5-web", '<div class="mych5-w"><iframe src="' + esc(c.web) + '" allow="autoplay; encrypted-media; fullscreen" allowfullscreen title="' + esc(c.name) + '"></iframe>' +
      '<div class="mych5-bar"><b>' + esc(c.n + "  " + c.name) + '</b><button type="button" class="btn sec" data-x data-first>Close</button></div></div>', { back: function () { L.close(); } });
    X.$("[data-x]", L.el).onclick = function () { L.close(); };
    X.focusFirst(L.el);
    LS().setItem("cable_chid", c.id);
  }
  function viewMych() {
    var a = owns(), on = plus();
    var html = '<div class="page plus5"><div class="page-h"><div><h1>My Channels</h1><p>Up to three 24/7 channels of your own, on 9999, 9998 and 9997. Paste a playlist or channel link, or an https .m3u8 stream.</p></div></div>' +
      (on ? "" : '<div class="plus5-lockn"><p>My Channels are part of Cable+.</p><div class="btns"><button type="button" class="btn pri" data-pk="join" data-first>Join Cable+</button><button type="button" class="btn sec" data-pk="unlock">Enter code</button></div></div>') +
      '<div class="mych5">' + [0, 1, 2].map(function (k) {
        var o = a[k] || {};
        return '<form class="mych5-s acc5-form" data-s="' + k + '" onsubmit="return false"><h2 class="acc5-h2">Channel ' + (9999 - k) + "</h2>" +
          '<label class="acc5-f"><span>Name</span><input name="nm" maxlength="28" value="' + esc(o.name || "") + '" placeholder="My Channel"' + (on ? "" : " disabled") + "></label>" +
          '<label class="acc5-f"><span>Link or stream</span><input name="src" value="' + esc(o.src || "") + '" placeholder="Playlist / channel link or https://\u2026m3u8" autocapitalize="none" spellcheck="false"' + (on ? "" : " disabled") + "></label>" +
          '<div class="btns"><button type="button" class="btn pri" data-sv' + (on ? (k ? "" : " data-first") : " disabled") + ">Save</button>" + (o.src ? '<button type="button" class="btn sec" data-play-mine="' + k + '">Watch ' + (9999 - k) + '</button><button type="button" class="btn sec" data-rm>Remove</button>' : "") +
          '</div><p class="acc5-msg" aria-live="polite"></p></form>';
      }).join("") + "</div></div>";
    X.setView(html, "plus");
    X.$$(".mych5-s").forEach(function (f) {
      var k = +f.getAttribute("data-s"), m = X.$(".acc5-msg", f);
      f.addEventListener("click", function (e) {
        if (e.target.closest("[data-sv]")) {
          if (!plus()) return open("join");
          var src = f.src.value.trim(), nm = f.nm.value.trim() || "My Channel";
          if (!parseSrc(src)) { m.textContent = "That link won\u2019t work. Use a playlist link, a channel link, or an https .m3u8 stream."; return; }
          var all = owns().slice(0, 3); all[k] = { name: nm.slice(0, 28), src: src, at: Date.now() }; for (var z = 0; z < 3; z++) if (!all[z]) all[z] = null;
          wr("cable_perks_own", all); relist(); X.toast("Saved. Channel " + (9999 - k) + " is in your guide."); viewMych();
        } else if (e.target.closest("[data-rm]")) {
          var al = owns().slice(0, 3); al[k] = null; wr("cable_perks_own", al.some(Boolean) ? al : null); relist(); X.toast("Your channel was removed."); viewMych();
        } else if (e.target.closest("[data-play-mine]")) { location.hash = "#/play/ch/" + (k ? "mychannel" + (k + 1) : "mychannel"); }
      });
      f.addEventListener("keydown", function (e) { var x = e.target; if (x.tagName === "INPUT" && (e.keyCode === 13 || e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); if (x.name === "nm") f.src.focus(); else { var b = X.$("[data-sv]", f); if (b) b.focus(); } } });
    });
    bindPk(); first();
  }

  /* ---------- the Cable+ page ---------- */
  var SV = {tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/></svg>',num: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/></svg>',vote: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l5 5L20 6"/></svg>',film: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/></svg>',bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/></svg>',pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13 7 4 4"/></svg>',wave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V6a2 2 0 0 1 4 0v5M11 10V4a2 2 0 0 1 4 0v7M15 9a2 2 0 0 1 4 0v4a8 8 0 0 1-8 8h-1a7 7 0 0 1-6-4l-2-4a2 2 0 0 1 3.4-2L7 13"/></svg>',palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/></svg>',game: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="16" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/></svg>',medal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="15" r="5"/><path d="M8 2l2 8M16 2l-2 8M12 13v4"/></svg>',chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>',mega: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10v4h4l7 5V5L7 10z"/><path d="M18 8a5 5 0 0 1 0 8"/></svg>',trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8"/></svg>',moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',hat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19h18M6 19c1-5 2-9 6-15 1 4 3 7 6 15"/></svg>'};
  function status() {
    var p = PK(); if (!p) return { t: "Loading\u2026", on: false };
    if (!p.on()) return { t: "Not a member yet", on: false };
    var st = rd("cable_perks") || {}, d = p.daysLeft ? p.daysLeft() : 0;
    if (st.life || d > 36500) return { t: "Cable+ Founder \u00b7 Lifetime", on: true };
    if (st.sub) return { t: "Cable+ Member \u00b7 renews automatically", on: true };
    if (st.pts) return { t: "Cable+ from your Cable Points \u00b7 " + d + " day" + (d === 1 ? "" : "s") + " left", on: true };
    return { t: "Cable+ Member \u00b7 " + d + " day" + (d === 1 ? "" : "s") + " left", on: true };
  }
  function tile(o) {
    var lock = o.plus && !plus();
    return '<button type="button" class="plus5-t' + (lock ? " lk" : "") + '"' + (o.pk ? ' data-pk="' + o.pk + '"' : "") + (o.go ? ' data-go="' + o.go + '"' : "") + (o.mod ? ' data-mod="' + o.mod + '"' : "") + ">" +
      '<span class="plus5-i" aria-hidden="true">' + o.i + '</span><span class="plus5-m"><b>' + esc(o.t) + "</b><small>" + esc(o.d) + "</small></span>" + (lock ? '<em class="plus5-b">Cable+</em>' : o.badge ? '<em class="plus5-b on">' + esc(o.badge) + "</em>" : "") + "</button>";
  }
  function viewPlus() {
    var s = status(), on = s.on, acct = X.account && X.account.signedIn(), kd = kids();
    var adTxt = adOn() ? (PK().adDaysLeft ? PK().adDaysLeft() + " days left" : "On") : "$3 add-on \u00b7 31 days";
    var perks = [
      { i: SV.tv, t: "My Channels", d: "Your own 24/7 channels on 9999, 9998, 9997", go: "#/plus/mych", plus: 1 },
      { i: SV.num, t: "Pick Your Lineup", d: "Give any channel your own number", pk: "lineup", plus: 1 },
      { i: SV.vote, t: "Vote", d: "Help pick what Cable adds next", pk: "vote", plus: 1 },
      { i: SV.film, t: "Request a program", d: "Tell us what you want on Cable", pk: "req", plus: 1 },
      { i: SV.bolt, t: "Front-of-the-line support", d: "Members go to the top of the list", pk: "sup", plus: 1 },
      { i: SV.heart, t: "Donors", d: "Everyone keeping Cable on the air", pk: "home" },
      { i: SV.pen, t: "Your name on the Donors tab", d: "Your name or X username", pk: "wall", plus: 1 },
      { i: SV.wave, t: "Welcome screen", d: "Cable says hi to you by name", pk: "welcome", plus: 1 },
      { i: SV.palette, t: "Member themes", d: "10 extra looks, Make Your Own", go: "#/themes" }
    ];
    var extra = [
      { i: SV.game, t: "Cable Play & Points Shop", d: "Earn Cable Points, Rewards Shop, Pick \u2019Em, Bingo, Trivia", mod: "play" },
      { i: SV.medal, t: "Badges & Streaks", d: "Watch streaks, finishes, Night Owl and more", mod: "badges" },
      { i: SV.chat, t: "Cable+ Lounge", d: "Live chat for what\u2019s on (members post)", mod: "lounge" },
      { i: SV.mega, t: "On-Air Shoutouts", d: "Your message on screen, for an occasion", mod: "so", plus: 1 },
      { i: SV.trophy, t: "Fantasy Network", d: "Draft channels and shows, score real audiences", mod: "fantasy", plus: 1 }
    ].filter(function (o) { return !kd || o.mod === "play" || o.mod === "badges"; });
    var wiz = W.P5WIZ && W.P5WIZ.active() ? [{ i: SV.hat, t: "Wizarding: House", d: W.P5WIZ.label(), mod: "wiz" }] : [];
    var html = '<div class="page plus5"><section class="plus5-hero"><img class="plus5-logo" src="' + LOGO + '" alt="Cable+" width="960" height="257">' +
      '<p class="plus5-st' + (on ? " on" : "") + '">' + esc(s.t) + "</p>" +
      '<div class="btns">' + (on ? '<button type="button" class="btn sec" data-pk="home" data-first>Membership & Donors</button><button type="button" class="btn sec" data-pk="unlock">Enter another code</button>'
        : '<button type="button" class="btn pri" data-pk="card" data-first>Join Cable+</button><button type="button" class="btn sec" data-pk="unlock">Enter code</button><button type="button" class="btn sec" data-pk="cardfind">Already subscribed</button>') +
      (acct ? "" : '<a class="btn sec" href="#/account">Sign in</a>') + "</div>" +
      (on ? "" : saleNote() + '<p class="plus5-note">Monthly, every 3 months or yearly. Member themes, Multiview, Start Over, Pause & Rewind, Catch Up, Watch Party hosting, your own channels, voting and more. Signed in, your membership follows your account to every device.</p>') + "</section>" +
      (kd ? "" : '<section class="plus5-s"><h2>Member perks</h2><div class="plus5-g">' + perks.map(tile).join("") + "</div></section>") +
      '<section class="plus5-s"><h2>Community & games</h2><div class="plus5-g">' + extra.concat(wiz).map(tile).join("") + "</div></section>" +
      (kd || adGone() ? "" : '<section class="plus5-s"><h2>Add-ons</h2><div class="plus5-g">' + tile({ i: SV.moon, t: "Cable After Dark \u00b7 ch 900", d: "Adults only, 18+. Anyone can add it, no Cable+ needed.", pk: adOn() ? "" : "adunlock", go: adOn() ? "#/play/ch/afterdark" : "", badge: adTxt }) + "</div></section>") +
      "</div>";
    X.setView(html, "plus"); SIG = sig();
    bindPk(); first();
  }
  // 2027-01-01 sale banner: root perks.js card.promo (shows only until card.promo.ends, so it goes away by itself)
  function saleNote() { var pr = W.CABLE_PERKS && W.CABLE_PERKS.promo && W.CABLE_PERKS.promo(); if (!pr || !pr.unit || !pr.was) return "";
    return '<p class="plus5-note plus5-sale">' + esc(pr.emoji || "") + ' <b>' + esc(pr.label || "Sale") + '</b>' + (pr.ends_txt ? ' \u00b7 ' + esc(pr.ends_txt) : '') + '<br><b>' + esc(pr.price + " for your " + (pr.per || "first year") + ", then renews at " + pr.was + pr.unit) + '</b></p>'; }
  function lib(src, test) { return new Promise(function (res, rej) { if (test()) return res(); var s = D.createElement("script"); s.src = X.U5(src); s.onload = function () { test() ? res() : rej(); }; s.onerror = rej; D.head.appendChild(s); }); }
  var MOD = {
    play: function () { if (W.CABLE_PLAY) W.CABLE_PLAY.open("hub"); else X.toast("Cable Play is still loading."); },
    badges: function () { if (W.CABLE_BADGES) W.CABLE_BADGES.open(); else X.toast("Badges are still loading."); },
    lounge: function () { if (!W.CABLE_LOUNGE) return X.toast("The Lounge is still loading."); lib("../supabase.min.js", function () { return !!(W.supabase && W.supabase.createClient); }).then(function () { W.CABLE_LOUNGE.open(); }, function () { W.CABLE_LOUNGE.open(); }); },
    so: function () { if (W.CABLE_SO) W.CABLE_SO.open("new"); else X.toast("Shoutouts are still loading."); },
    fantasy: function () { if (W.CABLE_FANTASY) W.CABLE_FANTASY.open("hub"); else X.toast("Fantasy Network is still loading."); },
    wiz: function () { if (W.P5WIZ) W.P5WIZ.sort(true); }
  };
  function bindPk() {
    X.$$(".view [data-pk], .view [data-mod], .view [data-go]").forEach(function (b) {
      b.addEventListener("click", function () {
        var pk = b.getAttribute("data-pk"), md = b.getAttribute("data-mod"), go = b.getAttribute("data-go");
        if (pk) return open(pk); if (md && MOD[md]) return MOD[md](); if (go) location.hash = go;
      });
    });
  }
  function first() { var f = X.$(".view [data-first]") || X.$(".view .btn"); if (f && X.IS_TV) try { f.focus({ preventScroll: true }); } catch (e) {} }
  /* re-draw after a membership change, only when something shown changed, keeping the focused control (TV remotes) */
  var SIG = "";
  function sig() { return [status().t, adOn(), adGone(), owns().filter(Boolean).length, kids(), !!(X.account && X.account.signedIn()), saleNote()].join("|"); }
  function rerender() {
    var g = sig(); if (g === SIG) return; SIG = g;
    var a = D.activeElement, key = null;
    if (a && a !== D.body) ["data-pk", "data-mod", "data-go", "href", "id"].some(function (k) { var v = a.getAttribute && a.getAttribute(k); if (v) { key = "[" + k + '="' + v.replace(/"/g, '\\"') + '"]'; return true; } return false; });
    if (/^#\/plus\/mych/.test(location.hash) && !X.$(".mych5-s input:focus")) viewMych();
    else if (/^#\/plus\/?$/.test(location.hash)) viewPlus();
    else if (X.renderSettings && !X.$(".set5-r:focus")) X.renderSettings();
    var f = key && X.$(".view " + key); if (f) try { f.focus({ preventScroll: true }); } catch (e) {}
  }
  X.routes.plus = function (seg) { if (seg[1] === "mych") viewMych(); else viewPlus(); };
  W.addEventListener("cable-perks-ui", rerender);
  /* perks.js re-checks perks.json and the account a moment after start: refresh the page once it has */
  setTimeout(rerender, 2500);
  setInterval(rerender, 30000); /* picks up the After Dark sunset on an open Cable+ page / Settings (sig() changes) */

  /* ---------- Settings: Cable+ section + the shared modules' own rows ---------- */
  X.settings.push({ id: "plus", title: "Cable+", order: 8, rows: function () {
    var s = status(), r = [{ label: "Cable+", sub: s.t, href: "#/plus", id: "set-plus" }];
    if (!s.on) r.push({ label: "Enter a Cable+ code", act: function () { open("unlock"); } }, { label: "Already subscribed by card or PayPal", act: function () { open("cardfind"); } });
    if (!kids()) r.push({ label: "My Channels", sub: "9999, 9998, 9997", value: s.on ? String(owns().filter(Boolean).length) + " of 3" : "Cable+", href: "#/plus/mych" });
    if (!kids() && !adGone()) r.push({ label: "Cable After Dark (ch 900)", sub: "Adults only, 18+ add-on", value: adOn() ? "On" : "Off", act: function () { if (adOn()) location.hash = "#/play/ch/afterdark"; else open("adunlock"); } });
    return r;
  } });
  X.settings.push({ id: "plusx", title: "Cable+ extras", order: 9, rows: function () {
    var out = []; if (!W.cbRows) return out;
    W.cbRows().forEach(function (r) { if (r && r[0]) out.push({ label: r[1], value: r[2] == null ? "" : String(r[2]), act: function () { if (W.cbAct) W.cbAct(r[0]); setTimeout(function () { if (X.renderSettings) X.renderSettings(); }, 150); } }); });
    return out;
  } });
  X.meButtons.push({ label: "Cable+", href: "#/plus" });
  /* QR codes on TVs (perks / play / tvlogin check window.qrcode first): warm it up quietly */
  if (X.IS_TV) setTimeout(function () { lib("../qrcode.js", function () { return !!W.qrcode; })["catch"](function () {}); }, 6000);
  X.plus = { on: plus, adOn: adOn, open: open, status: status, relist: relist };
})();
