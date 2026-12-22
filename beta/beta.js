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
  BX.data = function () {
    if (dataP) return dataP;
    dataP = xhr("search/odx.json?v=" + catHash()).then(function (d) {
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
    var t = BX.item(i); if (!t) return false;
    var u = t[0]; if (typeof u !== "string" || !/^https?:/i.test(u) || /youtube|youtu\.be/i.test(u) || /#ad$/.test(u)) return false;
    if (kids()) { try { return W.CABLE_KIDS.kidVod(i); } catch (e) { return false; } }
    return true;
  };
  BX.okSeries = function (s) { return !!(s && s.v && s.v.length && BX.okVid(s.v[0])); };
  BX.thumb = function (u) {
    if (!u) return "cable-logo.png";
    if (!/^https?:/.test(u)) return "https://i.ytimg.com/vi/" + u + "/mqdefault.jpg";
    var a = W.__cth && W.__cth[u]; if (a) return a;
    var m = String(u).match(/archive\.org\/download\/([^\/]+)/);
    return m ? "https://archive.org/services/img/" + m[1] : "cable-logo.png";
  };
  BX.personItems = function (p) {
    var d = BX.d;
    var ss = d.series.filter(function (s) { return (s.c || []).indexOf(p) >= 0 && BX.okSeries(s); });
    var ms = d.movies.filter(function (m) { return (m[2] || []).indexOf(p) >= 0 && BX.okVid(m[0]); }).map(function (m) { return m[0]; });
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
    return '<button type="button" class="card f bx-card' + (poster ? " poster" : "") + '" data-bx="' + kind + ":" + id + '"><div class="art"><img class="th" loading="lazy" decoding="async" alt="" src="' + esc(art) + '"></div><div class="ct">' + esc(title) + '</div><div class="cs">' + esc(sub || "") + "</div></button>";
  }
  BX.card = card;
  BX.seriesCard = function (s, sub) { return card("sh", s.k, BX.seriesArt(s), s.n, sub || [BX.netOf(s), s.y || ""].filter(Boolean).join(" · "), true); };
  BX.movieCard = function (i, sub) { var t = BX.item(i); if (!t) return ""; return card("mv", i, BX.thumb(t[0]), String(t[1]).replace(/\s*\((19|20)\d\d\)$/, ""), sub || ((t[8] ? t[8] + " · " : "") + BX.dur(t[2])), true); };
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
  function homeRows() {
    var hr = $("#hrows"); if (!hr || homeBusy) return;
    if ($(".bx-row", hr) || !BX.d) return;
    var html = personalRows(); if (!html) return;
    homeBusy = 1;
    var first = hr.firstElementChild, wrap = D.createElement("div"); wrap.innerHTML = html;
    var after = first && /^Continue Watching/.test((first.querySelector("h2") || {}).textContent || "") ? first.nextSibling : first;
    while (wrap.firstChild) hr.insertBefore(wrap.firstChild, after);
    homeBusy = 0;
  }
  function onHome() {
    hello();
    if (BX.d && odLoaded()) homeRows();
    else BX.ready().then(function () { if ((C() && C().S.mode) === "home") homeRows(); }).catch(function () {});
  }
  function watchHome() {
    var hr = $("#hrows"); if (!hr || !W.MutationObserver) return;
    new MutationObserver(function () { if (!homeBusy && !$(".bx-row", hr) && $(".hmore", hr) !== null) onHome(); }).observe(hr, { childList: true });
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

  function boot() {
    var c = C();
    if (!c || !c.S) return setTimeout(boot, 200);
    watchHome(); watchOD(); watchSearch();
    if (c.S.mode === "home") onHome();
    // warm the On Demand modules when the device is idle (not on start)
    var idle = W.requestIdleCallback || function (f) { return setTimeout(f, 1); };
    setTimeout(function () { idle(function () { BX.data().then(function () { if (c.S.mode === "home") onHome(); }).catch(function () {}); }); }, 3500);
    W.addEventListener("cable-profiles-synced", function () { accent(); hello(); });
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})(window, document);
