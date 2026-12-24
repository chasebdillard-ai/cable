/* Cable BETA core (2026-12-21, Chase). Loaded only for opt-in beta devices (?beta=1), deferred after app.js.
   - Personal profiles: accent colour from the profile, "Good evening, <name>" on Home, watch history per profile
     (localStorage cable_bxh<profile>), "Because you watched ..." and top-genre rows, favorite channels pinned first
     in the guide (All Channels).
   - Shared helpers for the new On Demand and Search (beta/od.js, beta/search.js), which load lazily on first use.
   - Data: search/odx.json (built by scripts/build_odx.py from catalog.json), fetched once, lazily.
   Kids profiles: everything goes through CABLE_KIDS.kidVod / kidCh; After Dark and YouTube are never in odx.json.
   Plain ES5. Never touches playback; plays through CABLE.Vi and tunes through CABLE.tune like the rest of the app. */
(function (W, D) {
  "use strict";
  if (W.CABLE_BX || !W.__cbeta) return;
  var CX = W.CX, PF = W.CABLE_PROFILES, BETA = W.__cbeta;
  var BX = W.CABLE_BX = { v: 1 };
  function C() { return W.CABLE; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function $(s, r) { return (r || D).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || D).querySelectorAll(s)); }
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lss(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function sfx() { try { return PF ? PF.sfx() : ""; } catch (e) { return ""; } }
  function prof() { try { return PF ? PF.cur() : null; } catch (e) { return null; } }
  function kids() { try { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on()); } catch (e) { return false; } }
  function isTV() { return D.documentElement.classList.contains("tv"); }
  BX.esc = esc; BX.$ = $; BX.$$ = $$; BX.lsg = lsg; BX.lss = lss; BX.sfx = sfx; BX.prof = prof; BX.kids = kids; BX.isTV = isTV;
  BX.t0 = W.performance && performance.now ? performance.now() : 0;

  /* ---------- lazy modules ---------- */
  var mods = {};
  BX.load = function (name) {
    if (mods[name]) return mods[name];
    var src = BETA[name];
    mods[name] = new Promise(function (ok, no) {
      if (!src) return no(new Error("no beta module " + name));
      var s = D.createElement("script"); s.src = src; s.async = true;
      s.onload = function () { ok(); }; s.onerror = function () { mods[name] = null; no(new Error("load " + name)); };
      D.head.appendChild(s);
    });
    return mods[name];
  };

  /* ---------- data ---------- */
  var dataP = null;
  function catHash() { var m = $('meta[name="cable-cat"]'); var x = m && /v=([0-9a-f]+)/.exec(m.content || ""); return x ? x[1] : String(Date.now()).slice(0, 7); }
  function xhr(u) {
    return new Promise(function (ok, no) {
      var r = new XMLHttpRequest(); r.open("GET", u, true);
      r.onload = function () { if (r.status >= 200 && r.status < 300) { try { ok(JSON.parse(r.responseText)); } catch (e) { no(e); } } else no(new Error(u + " " + r.status)); };
      r.onerror = function () { no(new Error(u)); }; r.send();
    });
  }
  function odLoaded() {
    // a known On Demand-only row turns from 0 into an array once cat-od.json is in
    var c = C(); if (!c || !c.G || !BX.d) return false;
    var s = BX.d.series[0]; if (!s) return true;
    var g = c.G(s.v[0]); return !!(g && g.length);
  }
  // 2026-12-22: BETA.x (index.html) carries odx.json's own hash, so new cast / genre data reaches devices
  BX.data = function () {
    if (dataP) return dataP;
    dataP = xhr(BETA.x || ("search/odx.json?v=" + catHash())).then(function (d) {
      var c = C(), i, k;
      if (c && c.G && d.n && c.genres) { /* index must match this catalog build */ }
      d.vs = {};          // vid -> series index
      d.mv = {};          // vid -> movie row
      d.byG = [];         // genre -> {s:[series], m:[movie vids]}
      for (i = 0; i < d.genres.length; i++) d.byG.push({ s: [], m: [] });
      d.series.forEach(function (s, j) { s.k = j; for (k = 0; k < s.v.length; k++) d.vs[s.v[k]] = j; (s.g || []).forEach(function (g) { d.byG[g].s.push(j); }); });
      d.movies.forEach(function (m) { d.mv[m[0]] = m; (m[1] || []).forEach(function (g) { d.byG[g].m.push(m[0]); }); });
      d.gi = {}; d.genres.forEach(function (g, j) { d.gi[g] = j; });
      BX.d = d;
      return d;
    }).catch(function (e) { dataP = null; throw e; });
    return dataP;
  };
  BX.ready = function () { return BX.data().then(function (d) { kickOD(); return waitOD().then(function () { return d; }); }); };
  // all of On Demand (data/cat-od.json) in, for pages that list every episode / title (show, genre, network, decade,
  // person). Same file and loader as before (app.js cbOdLoad); only the main page can open before it (od0 above).
  BX.full = function () {
    var c = C(); if (!c || !c.odDone || !c.odLoad) return BX.ready();
    return BX.data().then(function (d) { return c.odDone() ? d : c.odLoad().then(function () { return d; }); });
  };
  function kickOD() {
    // cat-od.json: app.js loads it on Search / On Demand / ~6 s idle; opening search data early is fine (same file)
    try { var c = C(); if (c && c.search && !odLoaded()) c.search("zz"); } catch (e) {}
  }
  function waitOD() {
    return new Promise(function (ok) { var n = 0; (function chk() { if (odLoaded() || ++n > 150) return ok(); setTimeout(chk, 100); })(); });
  }

  /* ---------- catalog helpers ---------- */
  BX.item = function (i) { var c = C(), t = c && c.G ? c.G(i) : null; return t && t.length ? t : null; };
  BX.okVid = function (i) {
    // 2026-12-22 faster On Demand: while only data/cat-od0.json is in (BX.part, set by beta/od.js), a row that isn't
    // loaded yet is noted (BX.miss) so the main page waits for the whole On Demand file instead of guessing
    if (BX.part) { var c0 = C(); if (c0 && c0.odKnown && !c0.odKnown(i)) { BX.miss = 1; return false; } }
    var t = BX.item(i); if (!t) return false;
    var u = t[0]; if (typeof u !== "string" || !/^https?:/i.test(u) || /youtube|youtu\.be/i.test(u) || /#ad$/.test(u)) return false;
    // 2026-12-22: titles the nightly dead-source check found taken down (dead.json via heal.js) are hidden like in the
    // classic menus; before, the new pages offered them and Play only said "This program is unavailable"
    try { if (W.CABLE_HEAL && W.CABLE_HEAL.isDead(u)) return false; } catch (e) {}
    if (kids()) { try { return W.CABLE_KIDS.kidVod(i); } catch (e) { return false; } }
    return true;
  };
  BX.okSeries = function (s) { if (!s || !s.v || !s.v.length) return false; if (BX.okVid(s.v[0])) return true; for (var i = 1; i < s.v.length && i < 40; i++) if (BX.okVid(s.v[i])) return true; return false; };
  BX.thumb = function (u) {
    if (!u) return "cable-logo.png";
    if (!/^https?:/.test(u)) return "https://i.ytimg.com/vi/" + u + "/mqdefault.jpg";
    var a = W.__cth && W.__cth[u]; if (a) return a;
    var m = String(u).match(/archive\.org\/download\/([^\/]+)/);
    return m ? "https://archive.org/services/img/" + m[1] : "cable-logo.png";
  };
  BX.personItems = function (p) {
    var d = BX.d;
    // 2026-12-22 speed: person -> titles lookup built once per index (Search lists up to 18 people per keystroke)
    if (!d.pS) {
      var pS = {}, pM = {};
      d.series.forEach(function (s) { var c = s.c || [], u = {}; for (var j = 0; j < c.length; j++) if (!u[c[j]]) { u[c[j]] = 1; (pS[c[j]] = pS[c[j]] || []).push(s); } });
      d.movies.forEach(function (m) { var c = m[2] || [], u = {}; for (var j = 0; j < c.length; j++) if (!u[c[j]]) { u[c[j]] = 1; (pM[c[j]] = pM[c[j]] || []).push(m); } });
      d.pS = pS; d.pM = pM;
    }
    var ss = (d.pS[p] || []).filter(function (s) { return BX.okSeries(s); });
    var seen = {};   // the same movie from two libraries shows once
    var ms = (d.pM[p] || []).filter(function (m) { if (!BX.okVid(m[0])) return false; var t = BX.item(m[0]), k = String(t[1]).toLowerCase() + "|" + (t[8] || ""); if (seen[k]) return false; seen[k] = 1; return true; }).map(function (m) { return m[0]; });
    return { s: ss, m: ms };
  };
  // network / channel a series came from; blank when the source is just the show itself ("Friends" on Friends)
  function nn(x) { return String(x || "").toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9]/g, ""); }
  BX.netOf = function (s) { var n = String((BX.d && BX.d.src || [])[s.s] || "").replace(/\s*\([^)]*\)$/, ""); if (/^Cable On Demand$/i.test(n)) n = ""; return n && nn(n) !== nn(s.n) && nn(s.n).indexOf(nn(n)) !== 0 ? n : ""; };
  BX.seriesArt = function (s) { return s.i || BX.thumb((BX.item(s.v[0]) || [])[0]); };
  BX.dur = function (sec) { sec = +sec || 0; var h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return h ? h + "h " + (m ? m + "m" : "") : m + "m"; };
  BX.play = function (i, ctx) { var c = C(); if (c && c.Vi) c.Vi(i, ctx || null); };
  BX.open = function (kind, arg) {   // kind: show | movie | genre | person | net | home
    return BX.load("od").then(function () { return W.CABLE_ODX && W.CABLE_ODX.open(kind, arg); });
  };


  /* ---------- Back, one screen at a time (2026-12-22, Chase: "you can't just hit a back button to the previous screen") ----------
     Every screen of the new look (On Demand pages, Search, Home, the player) goes back through app.js's own back
     (CABLE.backTop: dialogs, overlays, the On Demand page stack, then the screen you came from).
     Phones and computers: each screen you open adds a browser history entry, so the Android back gesture, the iPhone
     swipe and the browser's Back button go one screen back inside Cable instead of leaving it; at Home (nothing left to
     go back to) they leave Cable as before. Escape / Backspace (keyboard, gamepad B) go through the same history so the
     two never drift apart. TVs and the Cable Android/Fire TV app keep their remote handling (app.js: Escape, Backspace,
     webOS 461, Tizen 10009, Android key 4) untouched. */
  var NAV = BX.nav = { depth: 0 };
  function navRoot() {
    var c = C(); if (!c || !c.S) return true;
    var S = c.S, mini = $("#mini");
    if (!S.started) return true;
    return S.mode === "home" && !(S.hist && S.hist.length) && !(c.dlg && c.dlg()) && !S.navF && (!mini || mini.hidden);
  }
  function navSig() {
    var c = C(); if (!c || !c.S) return "";
    var S = c.S, cr = S.mode === "od" ? (($(".od-crumb") || {}).textContent || "") : "";
    return S.mode + "|" + cr + "|" + (S.hist ? S.hist.length : 0) + "|" + (c.dlg && c.dlg() ? 1 : 0);
  }
  var HS = !!(W.history && history.pushState) && !isTV() && !/CableApp/.test(navigator.userAgent || "") && !/[?&]nohist=1/.test(location.search);
  var navIgnore = 0, navPend = null, navBusy = 0;
  function navPush() { try { history.pushState({ cbx: ++NAV.depth }, ""); } catch (e) { NAV.depth--; } }
  function navDrop() { if (!NAV.depth) return; var n = NAV.depth; NAV.depth = 0; navIgnore++; try { history.go(-n); } catch (e) { navIgnore--; } }
  function navWatch(ev) {
    if (!HS || navBusy) return;
    var t = ev && ev.target; if (t && t.closest && t.closest(".bx-back,[data-o=\"back\"]")) return;
    var before = navSig(), tok = {}; navPend = tok;
    [80, 500, 1500, 3200].forEach(function (ms) {
      setTimeout(function () {
        if (navPend !== tok || navBusy) return;
        var now = navSig(); if (now === before) return;
        navPend = null;
        if (navRoot()) navDrop(); else navPush();
      }, ms);
    });
  }
  NAV.back = function () {
    if (HS && NAV.depth > 0) { try { history.back(); return; } catch (e) {} }
    var c = C(); if (c && c.backTop) c.backTop();
  };
  if (HS) {
    D.addEventListener("click", navWatch, true);
    W.addEventListener("keydown", function (e) {
      var k = e.key, a = D.activeElement, typing = a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
      var back = k === "Escape" || k === "Backspace" || k === "BrowserBack" || k === "GoBack";
      if (back && !typing && NAV.depth > 0 && !e.repeat) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); NAV.back(); return; }
      if (k === "Enter" || k === " " || /^[a-zA-Z\/]$/.test(k || "")) navWatch(e);
    }, true);
    W.addEventListener("popstate", function () {
      if (navIgnore) { navIgnore--; return; }
      if (NAV.depth > 0) NAV.depth--;
      navPend = null;
      var c = C(); if (!c || !c.backTop) return;
      navBusy = 1; var r = "";
      try { r = c.backTop(); } catch (e) {}
      setTimeout(function () { navBusy = 0; if (navRoot()) navDrop(); }, 120);
      if (r === "root") navDrop();
    });
  }

  /* ---------- per-profile watch history ---------- */
  function hk() { return "cable_bxh" + sfx(); }
  BX.hist = function () { return lsg(hk(), []); };
  if (CX && CX.on) {
    CX.on("vod", function (e) {
      try {
        var t = BX.item(e); if (!t) return;
        var h = BX.hist().filter(function (x) { return x.v !== t[0]; });
        h.unshift({ v: t[0], t: Date.now() }); lss(hk(), h.slice(0, 80));
      } catch (x) {}
    });
    // 2026-12-22 faster On Demand: opening On Demand before all of it is loaded goes straight to the new main page as
    // soon as the index (odx.json) and the small first part (data/cat-od0.json) are in; beta/od.js falls back to the
    // old wait (app.js cbOdW) when that isn't possible (offline, older page, a needed row not in the first part ...)
    CX.on("odFast", function () {
      var c = C();
      if (BX.noFast || W.__bxClassic || !c || !c.od0 || navigator.onLine === false || !D.querySelector('meta[name="cable-od0"]')) return;
      var tt = setTimeout(function () { try { if (CX.toast) CX.toast("Loading On Demand\u2026", 4000); } catch (e) {} }, 300);
      function slow() { clearTimeout(tt); BX.noFast = 1; try { c.openOD(); } finally { BX.noFast = 0; } }
      BX.load("od").then(function () { return W.CABLE_ODX.fast(); }).then(function (ok) { clearTimeout(tt); if (!ok) slow(); }, slow);
      return true;
    });
    // the classic On Demand main menu, kept for the "Classic menus" button
    CX.on("odItems", function (items) {
      try { if (items && items.some(function (x) { return x && /^Live TV & Channel Guide/.test(x.label || ""); })) BX.classic = items; } catch (x) {}
    });
    // Guide: favorite channels pinned first in All Channels (the Kids lineup hook runs before this one)
    CX.on("kidL", function (L, b) {
      try {
        var c = C(); if (!c || !b || !L || L.length < b.length * 0.6) return;
        var f = lsg("cable_fav_" + favKey(), null); if (!f || !f.ch || !f.ch.length) return;
        var pos = {}, top = [], rest = [], i;
        f.ch.forEach(function (id, j) { pos[id] = j + 1; });
        for (i = 0; i < L.length; i++) { var ch = b[L[i]]; (ch && pos[ch.id] ? top : rest).push(L[i]); }
        if (!top.length) return;
        top.sort(function (x, y) { return pos[b[x].id] - pos[b[y].id]; });
        return top.concat(rest);
      } catch (x) {}
    });
  }
  function favKey() {
    // app.js keys per-user data with Cn(): "<signed-in user id or guest><profile suffix>" (session in hvplus_session)
    var acc = "guest", s = lsg("hvplus_session", null);
    if (s && s.user && s.user.id) acc = s.user.id;
    return acc + sfx();
  }

  /* ---------- accent colour per profile ---------- */
  function accent() {
    var p = prof(); if (!p || !p.col) return;
    var r = D.documentElement.style; r.setProperty("--pf", lighten(p.col)); r.setProperty("--pf2", p.col);
  }
  function lighten(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return hex;
    var n = parseInt(m[1], 16), R = n >> 16, G = (n >> 8) & 255, B = n & 255, f = 0.35;
    R = Math.round(R + (255 - R) * f); G = Math.round(G + (255 - G) * f); B = Math.round(B + (255 - B) * f);
    return "rgb(" + R + "," + G + "," + B + ")";
  }
  accent();

  /* ---------- personal Home ---------- */
  function greet() {
    var h = new Date().getHours();
    return h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  }
  function hello() {
    var home = $("#home"); if (!home) return;
    var p = prof() || { name: "Viewer", col: "#6b4dff" };
    var el = $(".bx-hello", home);
    if (!el) { el = D.createElement("div"); el.className = "bx-hello"; home.insertBefore(el, home.firstChild); }
    var face = W.CABLE_PFFACE ? W.CABLE_PFFACE(p) : esc(p.av || "");
    var sub = kids() ? "Your shows, cartoons and movies" : (BX.hist().length ? "Pick up where you left off, or find something new" : "Here's what's on for you");
    var html = '<span class="bx-av" style="background:' + esc(p.col || "#6b4dff") + '">' + face + '</span><span class="bx-hx"><b>' + esc(greet()) + ", " + esc(p.name || "Viewer") + '</b><small>' + esc(sub) + "</small></span>";
    if (el.getAttribute("data-h") !== html) { el.innerHTML = html; el.setAttribute("data-h", html); }
  }

  function card(kind, id, art, title, sub, poster) {
    return '<button type="button" class="card f bx-card' + (poster ? " poster" : "") + '" data-bx="' + kind + ":" + id + '"><div class="art"><img class="th" loading="lazy" decoding="async" alt="" src="' + esc(art) + '">' + wlBadge(kind, id) + '</div><div class="ct">' + esc(title) + '</div><div class="cs">' + esc(sub || "") + "</div></button>";
  }
  BX.card = card;
  BX.seriesCard = function (s, sub) { return card("sh", s.k, BX.seriesArt(s), s.n, sub || [BX.netOf(s), s.y || ""].filter(Boolean).join(" · "), true); };
  BX.movieCard = function (i, sub) { var t = BX.item(i); if (!t) return ""; return card("mv", i, BX.thumb(t[0]), String(t[1]).replace(/\s*\((19|20)\d\d\)$/, ""), sub || ((t[8] ? t[8] + " · " : "") + BX.dur(t[2])), true); };
  /* ---------- Watch Later (2026-12-24, Chase; store + account sync in watchlater.js / CABLE_WL) ----------
     A + on every show and movie card (one tap / click; TVs: Up from the highlighted card, then OK), "+ Watch Later" on show
     and movie pages (beta/od.js), and a "Watch Later" row on Home and in On Demand, newest first, hidden when empty. */
  function WL() { return W.CABLE_WL; }
  BX.wlKey = function (kind, id) {
    var x = WL(); if (!x || !BX.d) return "";
    if (kind === "sh") { var s = BX.d.series[+id]; return s && s.n ? x.showKey(s.n) : ""; }
    if (kind === "mv") { var t = BX.item(+id); return t && x.ok(t[0]) ? x.movieKey(t[0]) : ""; }
    return "";
  };
  BX.wlTitle = function (kind, id) {
    if (kind === "sh") { var s = BX.d && BX.d.series[+id]; return s ? s.n : ""; }
    var t = BX.item(+id); return t ? String(t[1]).replace(/\s*\((19|20)\d\d\)$/, "") : "";
  };
  function wlBadge(kind, id) {
    if (kind !== "sh" && kind !== "mv") return "";
    var k = BX.wlKey(kind, id); if (!k) return "";
    var on = WL().has(k);
    return '<span class="f bx-wlb' + (on ? " on" : "") + '" role="button" data-wl="' + kind + ":" + id + '" aria-label="' + (on ? "In Watch Later. Press to remove" : "Add to Watch Later") + '" title="' + (on ? "In Watch Later" : "Watch Later") + '">' + (on ? "&#10003;" : "+") + "</span>";
  }
  BX.wlBtn = function (kind, id) {
    var k = BX.wlKey(kind, id); if (!k) return "";
    var on = WL().has(k);
    return '<button type="button" class="btn f bx-wlbtn' + (on ? " on" : "") + '" data-wl="' + kind + ":" + id + '">' + (on ? "&#10003; Watch Later" : "+ Watch Later") + "</button>";
  };
  // every badge / button for this title, wherever it is on screen
  BX.wlPaint = function () {
    var x = WL(); if (!x) return;
    $$("[data-wl]").forEach(function (b) {
      var a = (b.getAttribute("data-wl") || "").split(":"), k = BX.wlKey(a[0], a[1]); if (!k) return;
      var on = x.has(k), big = b.className.indexOf("bx-wlbtn") >= 0;
      var h = big ? (on ? "&#10003; Watch Later" : "+ Watch Later") : (on ? "&#10003;" : "+");
      if (b.__h !== h) { b.innerHTML = h; b.__h = h; }
      b.classList.toggle("on", on);
      if (!big) { b.setAttribute("aria-label", on ? "In Watch Later. Press to remove" : "Add to Watch Later"); b.title = on ? "In Watch Later" : "Watch Later"; }
    });
  };
  function wlTap(b) {
    var a = (b.getAttribute("data-wl") || "").split(":"), k = BX.wlKey(a[0], a[1]); if (!k) return;
    WL().toggle(k, BX.wlTitle(a[0], a[1]));
    BX.wlPaint();
  }
  // capture: before Home / On Demand / Search open the card the badge sits on
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest && e.target.closest("[data-wl]"); if (!b || !W.CABLE_WL || !b.closest(".bx-card,.bx-det,.odx,#home,#search")) return;
    e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    wlTap(b);
  }, true);
  // Watch Later cards: series / movie cards, newest saved first (kids profiles: only what Kids allows)
  BX.wlCards = function (max) {
    var x = WL(), d = BX.d, c = C(); if (!x || !d || !c || !c.VIDX) return "";
    var byName = BX.__wlN; if (!byName || byName.d !== d) { byName = BX.__wlN = { d: d, m: {} }; d.series.forEach(function (s) { if (!(s.n in byName.m)) byName.m[s.n] = s.k; }); }
    var out = [];
    x.list().forEach(function (it) {
      if (out.length >= (max || 24)) return;
      if (it.k.charAt(0) === "s") { var k = byName.m[it.k.slice(2)], s = k != null ? d.series[k] : null; if (s && BX.okSeries(s)) out.push(BX.seriesCard(s)); }
      else { var i = c.VIDX[it.k.slice(2)]; if (i != null && BX.okVid(i)) out.push(BX.movieCard(i)); }
    });
    return out.join("");
  };
  function homeWL() {
    var hr = $("#hrows"); if (!hr || !WL()) return;
    var old = $(".bx-wlrow", hr), html = BX.d ? BX.wlCards(24) : null;
    if (html === null) return;
    if (!html) { if (old) old.parentNode.removeChild(old); return; }
    var inner = '<h2>Watch Later <small>Saved for later</small></h2><div class="rail">' + html + "</div>";
    if (old) {
      if (old.getAttribute("data-h") !== inner) { var r0 = $(".rail", old), sl = r0 ? r0.scrollLeft : 0, f = C() && C().tvnav.cur(), fk = f && old.contains(f) ? f.getAttribute("data-bx") || f.getAttribute("data-wl") : null; old.innerHTML = inner; old.setAttribute("data-h", inner); var r1 = $(".rail", old); if (r1) r1.scrollLeft = sl; if (fk) { var nf = old.querySelector('[data-bx="' + fk + '"]') || old.querySelector(".bx-card"); if (nf) C().tvnav.focus(nf, $("#home")); } }
      return;
    }
    var el = D.createElement("div"); el.className = "row bx-row bx-wlrow"; el.innerHTML = inner; el.setAttribute("data-h", inner);
    homeBusy = 1;
    var first = hr.firstElementChild;
    var after = first && /^Continue Watching/.test((first.querySelector("h2") || {}).textContent || "") ? first.nextSibling : first;
    hr.insertBefore(el, after || null);
    homeBusy = 0;
  }
  BX.homeWL = homeWL;
  function row(title, small, html) { return html ? '<div class="row bx-row"><h2>' + esc(title) + (small ? " <small>" + esc(small) + "</small>" : "") + '</h2><div class="rail">' + html + "</div></div>" : ""; }
  BX.row = row;

  function daySeed() { var d = new Date(); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); }
  function shuffle(a, seed) { a = a.slice(); var s = seed || 1; for (var i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; var j = Math.floor(s / 233280 * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  BX.shuffle = shuffle; BX.daySeed = daySeed;

  // what this profile watched, as series / movies with genres
  BX.taste = function () {
    var d = BX.d, c = C(); if (!d || !c || !c.VIDX) return null;
    var h = BX.hist(), gs = {}, seen = {}, lastS = null, lastM = null, n = 0;
    h.forEach(function (x, j) {
      var i = c.VIDX[x.v]; if (i == null) return;
      var w = Math.max(1, 8 - j * 0.15);
      var sk = d.vs[i];
      if (sk != null) { var s = d.series[sk]; seen["s" + sk] = 1; if (lastS == null) lastS = sk; (s.g || []).forEach(function (g) { gs[g] = (gs[g] || 0) + w; }); n++; }
      else if (d.mv[i]) { seen["m" + i] = 1; if (lastM == null) lastM = i; (d.mv[i][1] || []).forEach(function (g) { gs[g] = (gs[g] || 0) + w; }); n++; }
    });
    var top = Object.keys(gs).map(Number).sort(function (a, b) { return gs[b] - gs[a]; });
    return { top: top, seen: seen, lastS: lastS, lastM: lastM, n: n };
  };
  BX.similar = function (sk, max) {
    var d = BX.d, s = d.series[sk], sc = [], gset = {};
    (s.g || []).forEach(function (g, j) { gset[g] = 3 - Math.min(2, j); });
    d.series.forEach(function (o) {
      if (o.k === sk || !o.g || !BX.okSeries(o)) return;
      var v = 0; o.g.forEach(function (g) { v += gset[g] || 0; });
      if (!v) return;
      if (o.s === s.s) v += 1.5;
      if (o.y && s.y && Math.abs(o.y - s.y) < 8) v += 1;
      v += Math.min(1.5, o.v.length / 60);
      sc.push([o.k, v]);
    });
    sc.sort(function (a, b) { return b[1] - a[1]; });
    return sc.slice(0, max || 18).map(function (x) { return x[0]; });
  };

  function personalRows() {
    var d = BX.d, t = BX.taste(); if (!d || !t) return "";
    var p = prof() || {}, out = "", sd = daySeed();
    if (t.lastS != null) {
      var sim = BX.similar(t.lastS, 18).filter(function (k) { return !t.seen["s" + k]; });
      out += row("Because you watched " + d.series[t.lastS].n, "", sim.map(function (k) { return BX.seriesCard(d.series[k]); }).join(""));
    }
    var tops = t.top.slice(0, 2);
    if (!tops.length) tops = kids() ? [d.gi.Kids, d.gi.Animation] : [d.gi.Comedy, d.gi.Drama];
    tops.forEach(function (g, j) {
      if (g == null) return;
      var bucket = d.byG[g], items = [];
      shuffle(bucket.s, sd + j).forEach(function (k) { var s = d.series[k]; if (items.length < 10 && !t.seen["s" + k] && BX.okSeries(s)) items.push(BX.seriesCard(s)); });
      shuffle(bucket.m, sd + 7 + j).forEach(function (i) { if (items.length < 18 && !t.seen["m" + i] && BX.okVid(i)) items.push(BX.movieCard(i)); });
      out += row(t.n ? (j ? "More " + d.genres[g] : "Top picks for " + (p.name || "you") + ": " + d.genres[g]) : (j ? d.genres[g] + " to start with" : "Picked for " + (p.name || "you") + ": " + d.genres[g]), "", items.join(""));
    });
    return out;
  }
  var homeBusy = 0;

  /* ---------- Downloads row on Home (2026-12-22): what this profile saved for Offline Mode, first when offline ---------- */
  function dlCards(max) {
    var DL = W.CABLE_DL; if (!DL) return "";
    var L = DL.list().filter(function (x) { return x.done || DL.state(x.u).busy; }).slice(0, max || 20);
    return L.map(function (x) {
      var st = DL.state(x.u), sub = st.busy ? "Downloading " + Math.round(st.p * 100) + "%" : DL.mb(x.sz || 0) + " \u00b7 plays offline";
      return '<button type="button" class="card f bx-card bx-dlcard" data-bx="dlp:' + esc(x.u) + '"><div class="art"><img class="th" loading="lazy" decoding="async" alt="" src="' + esc(BX.thumb(x.u)) + '" onerror="this.style.visibility=\'hidden\'"><span class="bx-dlok">' + (st.busy ? "&#8595;" : "&#10003;") + '</span></div><div class="ct">' + esc(String(x.t || "Program").replace(/\s*\((19|20)\d\d\)$/, "")) + '</div><div class="cs">' + esc(sub) + "</div></button>";
    }).join("");
  }
  BX.dlCards = dlCards;
  function homeDL() {
    var hr = $("#hrows"); if (!hr || !W.CABLE_DL) return;
    var html = dlCards(20), old = $(".bx-dlrow", hr);
    if (!html) { if (old) old.parentNode.removeChild(old); return; }
    var off = navigator.onLine === false;
    var inner = '<h2>Downloads <small>' + (off ? "You're offline \u00b7 these play without a connection" : "Saved on this device for Offline Mode") + '</small> <button type="button" class="bx-more f" data-bx="dls:">See all</button></h2><div class="rail">' + html + "</div>";
    if (old) { if (old.getAttribute("data-h") !== inner) { old.innerHTML = inner; old.setAttribute("data-h", inner); } return; }
    var el = D.createElement("div"); el.className = "row bx-row bx-dlrow"; el.innerHTML = inner; el.setAttribute("data-h", inner);
    homeBusy = 1;
    var first = hr.firstElementChild;
    var after = !off && first && /^Continue Watching/.test((first.querySelector("h2") || {}).textContent || "") ? first.nextSibling : first;
    if (!off && after && after.className && after.className.indexOf("bx-wlrow") >= 0) after = after.nextSibling;
    hr.insertBefore(el, after || null);
    homeBusy = 0;
  }
  function homeRows() {
    var hr = $("#hrows"); if (!hr || homeBusy) return;
    if ($(".bx-row:not(.bx-dlrow):not(.bx-wlrow)", hr) || !BX.d) return;
    var html = personalRows(); if (!html) return;
    homeBusy = 1;
    var first = hr.firstElementChild, wrap = D.createElement("div"); wrap.innerHTML = html;
    var after = first && /^Continue Watching/.test((first.querySelector("h2") || {}).textContent || "") ? first.nextSibling : first;
    while (after && after.className && /\b(bx-wlrow|bx-dlrow)\b/.test(after.className)) after = after.nextSibling;
    while (wrap.firstChild) hr.insertBefore(wrap.firstChild, after);
    homeBusy = 0;
  }
  function onHome() {
    hello();
    try { homeDL(); } catch (e) {}
    if (BX.d && odLoaded()) { try { homeWL(); } catch (e) {} homeRows(); }
    else BX.ready().then(function () { if ((C() && C().S.mode) === "home") { try { homeWL(); } catch (e) {} homeRows(); } }).catch(function () {});
  }
  function watchHome() {
    var hr = $("#hrows"); if (!hr || !W.MutationObserver) return;
    new MutationObserver(function () { if (!homeBusy && !$(".bx-row:not(.bx-dlrow):not(.bx-wlrow)", hr) && $(".hmore", hr) !== null) onHome(); }).observe(hr, { childList: true });
    if (W.CABLE_WL) W.CABLE_WL.onChange(function () { BX.wlPaint(); if ((C() && C().S.mode) === "home" && BX.d) { try { homeWL(); } catch (e) {} } });
    if (W.CABLE_DL && W.CABLE_DL.onChange) { var dlT = 0; W.CABLE_DL.onChange(function () { clearTimeout(dlT); dlT = setTimeout(function () { if ((C() && C().S.mode) === "home") homeDL(); }, 300); }); }
    W.addEventListener("online", function () { if ((C() && C().S.mode) === "home") homeDL(); });
    W.addEventListener("offline", function () { if ((C() && C().S.mode) === "home") homeDL(); });
    var home = $("#home");
    home.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-bx]"); if (!b) return;
      e.stopPropagation(); BX.act(b.getAttribute("data-bx"));
    }, true);
  }
  BX.act = function (a) {
    var k = a.split(":"), kind = k[0], id = k.slice(1).join(":");
    if (kind === "sh") return BX.open("show", +id);
    if (kind === "mv") return BX.open("movie", +id);
    if (kind === "vi") return BX.play(+id);
    if (kind === "pp") return BX.open("person", +id);
    if (kind === "g") return BX.open("genre", id);
    if (kind === "dlp") { if (W.CABLE_DL) W.CABLE_DL.play(id); return; }
    if (kind === "dls") return BX.open("downloads");
  };

  /* ---------- On Demand + Search take-over (lazy) ---------- */
  function watchOD() {
    var list = $("#odlist"); if (!list || !W.MutationObserver) return;
    new MutationObserver(function () {
      var crumb = (($(".od-crumb") || {}).textContent || "").trim();
      if (crumb === "Main Menu" && !list.querySelector(".odx")) {
        D.documentElement.classList.add("odx-wait");
        BX.load("od").then(function () { W.CABLE_ODX.takeover(); }).catch(function () { D.documentElement.classList.remove("odx-wait"); });
      }
    }).observe(list, { childList: true });
  }
  function watchSearch() {
    var s = $("#search"); if (!s || !W.MutationObserver) return;
    new MutationObserver(function () {
      if ($("#srq", s) && !$(".bxs", s)) BX.load("search").then(function () { W.CABLE_BXS && W.CABLE_BXS.attach(); }).catch(function () {});
    }).observe(s, { childList: true });
  }

  /* 2026-12-22 Marble look (white): channel logos. The guide/banner/search use the "-d" logo variant, which is drawn for dark
     screens (white ION etc.); on marble they swap to the regular variant, and any logo that is still mostly white is marked
     .cb-lw (beta.css shows it as a graphite silhouette). Only <img> inside .lg / .bxs-lg spans, never the corner bug on video. */
  function marbleLogos() {
    var de = D.documentElement, RX = /(logos\/[^\/?#]+?)-d\.(webp|png)/, lum = {};
    function on() { return !de.hasAttribute("data-theme"); }
    function isLogo(im) { var p = im.parentNode; return !!(p && p.className && /(^|\s)(lg|bxs-lg)(\s|$)/.test(p.className)); }
    function check(im) {
      var u = im.currentSrc || im.src;
      if (!u || !im.naturalWidth) return;
      if (lum[u] === undefined) {
        lum[u] = false;
        try {
          var c = D.createElement("canvas"), n = 24; c.width = n; c.height = n;
          var x = c.getContext("2d"); x.drawImage(im, 0, 0, n, n);
          var d = x.getImageData(0, 0, n, n).data, a = 0, l = 0;
          for (var i = 0; i < d.length; i += 4) { var w = d[i + 3] / 255; if (w < 0.25) continue; a += w; l += w * (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); }
          lum[u] = a > 8 && l / a > 225;
        } catch (e) {}
      }
      if (lum[u]) im.classList.add("cb-lw"); else im.classList.remove("cb-lw");
    }
    function fix(im) {
      if (!on() || !isLogo(im)) return;
      var s = im.getAttribute("src") || "", m = RX.exec(s);
      if (m && im.getAttribute("data-cbd") !== "x") { im.setAttribute("data-cbd", s); im.setAttribute("src", s.replace(RX, "$1.$2")); return; }
      if (im.complete) check(im);
    }
    function scan(n) {
      if (!n || n.nodeType !== 1) return;
      if (n.tagName === "IMG") return fix(n);
      if (n.getElementsByTagName) { var l = n.getElementsByTagName("img"); for (var i = 0; i < l.length; i++) fix(l[i]); }
    }
    D.addEventListener("error", function (e) { var t = e.target, o = t && t.getAttribute && t.getAttribute("data-cbd"); if (o && o !== "x") { t.setAttribute("data-cbd", "x"); t.setAttribute("src", o); } }, true);
    D.addEventListener("load", function (e) { var t = e.target; if (t && t.tagName === "IMG" && on() && isLogo(t)) check(t); }, true);
    var root = D.getElementById("tv") || D.body;
    scan(root);
    if (W.MutationObserver) new MutationObserver(function (recs) {
      if (!on()) return;
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        if (r.type === "attributes") fix(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) scan(r.addedNodes[j]);
      }
    }).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  }

  function boot() {
    var c = C();
    if (!c || !c.S) return setTimeout(boot, 200);
    watchHome(); watchOD(); watchSearch();
    try { marbleLogos(); } catch (e) {}
    if (c.S.mode === "home") onHome();
    // warm the On Demand modules when the device is idle (not on start)
    var idle = W.requestIdleCallback || function (f) { return setTimeout(f, 1); };
    setTimeout(function () { idle(function () { BX.data().then(function () { if (c.S.mode === "home") onHome(); }).catch(function () {}); }); }, 3500);
    // 2026-12-22: Search and On Demand code ready before the first tap (typing right away used to hit the old search)
    setTimeout(function () { idle(function () { BX.load("search").catch(function () {}); BX.load("od").catch(function () {}); }); }, 5000);
    W.addEventListener("cable-profiles-synced", function () { accent(); hello(); });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})(window, document);
