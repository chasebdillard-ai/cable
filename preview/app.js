/* Cable v5 preview (Phase 1, 2026-12-31). Private preview of the new Cable front end.
   On Demand first: Movies / TV Shows homes, normalized genres (config/taxonomy.json), brand hubs (config/hubs.json),
   title pages, and a clean Live TV guide. Data is read straight from the feeds the Roku app already uses, so it stays
   current with no extra pipeline: roku/v2/odx (On Demand index, series files; never YouTube, never After Dark),
   roku/v2/od3/i (episode/movie sources), roku/v2/guide.json + roku/v2/ch/<id>.json (live lineup + schedule),
   roku/v2/od3/soon/<hour>.json + data/epg/<6h block>.json (guide now/next). preview/art.json = posters/backdrops/ratings
   (scripts/preview_art.py). Playback keeps the live rules: /mx/ proxy first with the direct archive.org URL as fallback,
   1 s stall watchdog (3 s nudge, 6 s reload at the live position, 2 reloads in 2 min -> next URL, all failed -> retry
   3/6/9 s up to 30 s), schedule-locked live position, program-boundary retune, never YouTube on live channels.
   ES5 on purpose (older TV browsers). */
(function () {
  "use strict";
  var D = document, W = window, H = D.documentElement;
  /* 2026-12-31: base URL of this build (the folder app.js is served from), so the same files work at /preview/ and at the site root */
  var P5B = (function () { try { var c = D.currentScript && D.currentScript.src; if (c) return c.replace(/[?#].*$/, "").replace(/[^\/]*$/, ""); } catch (e) {} return ""; })();
  function U5(u) { return !u || /^(https?:|data:|blob:|\/)/.test(u) ? u : P5B + u; }
  var RV = U5("../roku/v2/"), DATA = U5("../data/"), TVM = "https://static.tvmaze.com/uploads/images/";
  var LS = (function () { try { var s = W.localStorage; s.setItem("_t", "1"); s.removeItem("_t"); return s; } catch (e) { var m = {}; return { getItem: function (k) { return m[k] == null ? null : m[k]; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; } }; } })();
  var IS_TV = H.classList.contains("tv");
  var S = { tl: {}, ready: false, shows: [], movies: [], all: {}, hubs: [], tax: null, gen: { tv: [], movies: [] }, ch: [], chById: {}, art: { s: {}, m: {} }, idx: null };

  /* ---------- helpers ---------- */
  function $(s, r) { return (r || D).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || D).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function J(u) { u = U5(u); return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  /* preview QA only: ?simnow=<unix seconds> runs the app's clock from that moment (to check a live special) */
  var SIM = (function () { var m = location.search.match(/[?&]simnow=(\d{9,11})/); return m ? +m[1] - Date.now() / 1000 : 0; })();
  function now() { return Date.now() / 1000 + SIM; }
  /* viewer-facing text never names where files are hosted */
  function clean(s) { s = String(s || "").replace(/\s+/g, " ").trim(); if (!s) return ""; return (s.match(/[^.!?]+[.!?]*/g) || [s]).filter(function (x) { return !/internet archive|archive\.org|youtube|rumble|google drive|drive\.google|streaming on cable on demand/i.test(x); }).join("").trim(); }
  function norm(s) { return String(s || "").toLowerCase().replace(/&/g, "and").replace(/^the\s+/, "").replace(/[^a-z0-9]+/g, ""); }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return h >>> 0; }
  /* Cable runs on Eastern time everywhere (same as the current app's ETD()) */
  var ETF = null; try { ETF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true }); } catch (e) {}
  function clock(t) { if (ETF) return ETF.format(new Date(t * 1000)).replace(/\u202f/g, " "); var d = new Date(t * 1000), h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
  /* program titles from file names: drop codec / release tags */
  function ctitle(s) { return String(s || "").replace(/[\s._-]+(EAC3|E?AC-?3|DDP?\s?\d|AAC\d?|x\.?26[45]|H\.?26[45]|HEVC|10bit|\d{3,4}p|WEB[- .]?(DL|Rip)?|BluRay|BRRip|DVDRip|HDTV|XviD|AMZN|NF)\b.*$/i, "").replace(/\s+\d\s\d\s*-\w+$/, "").replace(/^(.{3,}?) - \1\b\s*/, "$1 ").trim(); }
  function hm(sec) { sec = Math.max(0, Math.round(sec)); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (s < 10 ? "0" : "") + s; }
  function dur(sec) { var m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + "h" + (m % 60 ? " " + m % 60 + "m" : "") : m + "m"; }
  function jget(k, d) { try { var v = JSON.parse(LS.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { LS.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function toast(msg) { var t = D.createElement("div"); t.className = "toast"; t.textContent = msg; fsHost().appendChild(t); setTimeout(function () { t.remove(); }, 2600); }
  /* while the player is full screen (desktop: requestFullscreen on #player-root) only that element is drawn, so dialogs, sheets and toasts go inside it */
  function fsHost() { var f = D.fullscreenElement || D.webkitFullscreenElement || D.mozFullScreenElement; return f && f !== D.documentElement && f !== D.body && f.appendChild && f.tagName !== "VIDEO" ? f : D.body; }
  /* 2026-12-31 extension API: feature modules (x/*.js, loaded after this file) register routes, Settings sections and
     player hooks here and get the app's helpers. Events on window: p5:play {kind:"live"|"vod", chId, ci, title}, p5:prog
     {chId, title, s, e} (live program change), p5:close, p5:ready. */
  var X = W.P5 = { routes: {}, settings: [], meButtons: [], guideCats: [], chFix: [], guideFix: [], schedWait: [], keepCh: [], addCh: [], gates: [], chSrc: {}, chTag: null, chLock: null, skipCh: null, ready: false, emit: function (n, d) { try { W.dispatchEvent(new CustomEvent(n, { detail: d || {} })); } catch (e) {} } };
  X.S = S; X.J = J; X.U5 = U5; X.base = P5B; X.$ = $; X.$$ = $$; X.esc = esc; X.toast = toast; X.LS = LS; X.now = now; X.jget = jget; X.jset = jset; X.IS_TV = IS_TV;
  X.setView = setView; X.layer = layer; X.pinPad = pinPad; X.focusFirst = focusFirst; X.pfCur = pfCur; X.player = function () { return P; };
  /* 2026-12-31 player features (x/player.js, x/timeshift.js, x/dvr.js, x/multiview.js ...): schedule + player internals.
     P.shift = seconds behind live (Pause & Rewind / Start Over / Catch Up replay what aired then, schedule-locked);
     X.livePause(P) may take over Pause on live; X.pkeys = [fn(k, e) -> true when handled]; X.srcHook(u, st) -> u;
     X.vodSrc(url) -> (promise of) a local copy to try first (Downloads); playVod opts.src plays a URL that is not in On Demand. */
  X.whatsOn = whatsOn; X.chJson = chJson; X.progAt = progAt; X.guideData = guideData; X.clock = clock; X.hm = hm; X.mx = mx; X.hlsLib = hlsLib; X.ctitle = ctitle; X.icon = function () { return ICON; }; X.S = S;
  X.playChannel = function (id) { var h = "#/play/ch/" + id; if (location.hash === h) playChannel(id); else location.hash = h; }; X.tune = function (reload) { tuneProgram(!!reload); }; X.closePlayer = closePlayer; X.goBack = goBack; X.playVod = playVod; X.itemRow = itemRow;
  X.wake = wake; X.msg = msg; X.setPP = setPP; X.move2 = move2; X.visible = visible; X.pfSfx = pfSfx; X.acct = acct; X.favChannels = function () { return favChannels(); }; X.focusEl = focusEl; X.pkeys = [];
  /* 2026-12-31 (services modules): X.pkey("rem") = the old app's per-account/profile key "cable_rem_<acct><~profile>"; X.gate(kind "ch"|"vod", obj, st, go)
     runs once the player is open (parental lock screen, Kids lineup PIN, web channel) and returns true when it took over. */
  X.rail = rail; X.hourFile = hourFile; X.needParent = needParent; X.pf = function () { return PF; };
  X.pkey = function (n) { return "cable_" + n + "_" + acct() + pfSfx(); };
  function seeded(arr, seed) { var a = arr.slice(), s = seed || 1; for (var i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; var j = Math.floor(s / 233280 * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  var DAY = Math.floor((now() - 5 * 3600) / 86400);
  var ICON = {
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4.2" height="16" rx="1.2"/><rect x="13.8" y="4" width="4.2" height="16" rx="1.2"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
    rw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>',
    ff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/><text x="12" y="15.5" font-size="7" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none">10</text></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 15 6-6 6 6"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 5.5v13a1 1 0 0 0 1.55.83L16 13v5a1 1 0 0 0 2 0V6a1 1 0 0 0-2 0v5L6.55 4.67A1 1 0 0 0 5 5.5z"/></svg>',
    guide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11M14 14h4"/></svg>'
  };

  /* ---------- data ---------- */
  function artUrl(s) {
    if (!s) return "";
    var i = s.indexOf("|");
    if (i === 1 && S.idx) { var n = +s.charAt(0); if (S.idx.pre[n] != null) return S.idx.pre[n] + s.slice(2); }
    return /^https?:/.test(s) ? s : U5("../" + s.replace(/^\/+/, ""));
  }
  function tv(p) { return p ? (/^https?:/.test(p) ? p : TVM + p) : ""; }
  /* replacement artwork (art.json x, scripts/preview_posters): designed or official key art served from art/p + art/b; WebP where the browser can encode-test it, JPEG otherwise */
  var WEBP = (function () { try { return D.createElement("canvas").toDataURL("image/webp").indexOf("data:image/webp") === 0; } catch (e) { return false; } })();
  function xart(it, k) {
    var x = S.art.x && S.art.x[k]; if (!x) return;
    it.poster = P5B + "art/p/" + x[0] + (WEBP ? ".webp" : ".jpg");
    if (x[1] & 2) { it.tvm = 0; it.r = 0; it.bg = ""; it.wt = ""; }
    if (x[1] & 1) it.xc = it.bg = P5B + "art/b/" + x[0] + (WEBP ? ".webp" : "-s.jpg"); /* titled 16:9 card */
    if (x[1] & 4) it.bg = P5B + "art/b/" + x[0] + "-c" + (WEBP ? ".webp" : "-s.jpg"); /* same art without type: hero / detail / featured, where the app sets the title */
    if (x[1] & 8) it.xe = x[0]; /* per-episode cards art/e/<slug>/<episode id>.jpg */
  }
  /* clean white wordmarks for hub tiles (brand/hubs/<id>.png, from Wikimedia Commons, made mono). Others use typography. */
  var HUBLOGO = {"abc": 2.52, "ae": 1.93, "bet": 1.0, "boomerang": 1.45, "cartoon": 1.91, "cbs": 3.64, "comedycentral": 2.9, "dc": 1.0, "disney": 2.29, "foxkids": 1.14, "fx": 1.68, "g4": 1.6, "hbo": 2.42, "lifetime": 3.29, "marvel": 2.79, "mtv": 1.66, "nbc": 1.01, "nick": 6.77, "powerrangers": 5.6, "spike": 1.76, "syfy": 4.07, "thewb": 0.89, "upn": 1.02, "vh1": 1.93}; /* id -> aspect, for optical sizing */
  /* title-logo art (art/titles.json: TVmaze id -> aspect) */
  function titleArt(it) { var a = it && it.tvm && S.tl[it.tvm]; return a ? { src: P5B + "art/titles/" + it.tvm + ".png", ar: a } : null; }
  function titleHtml(it, cls) {
    var a = titleArt(it);
    if (a) return '<h1 class="' + cls + ' tlogo"><img alt="' + esc(it.n) + '" src="' + a.src + '" style="aspect-ratio:' + a.ar + '" class="' + (a.ar > 4 ? "wide" : a.ar < 1.8 ? "tall" : "") + '"></h1>';
    var n = it.n, len = n.length;
    return '<h1 class="' + cls + (len > 26 ? " long" : len < 9 ? " short" : "") + '">' + esc(n) + "</h1>";
  }
  /* per-title lists from config (generated by scripts/preview_taxonomy.py): exc wins, then inc, then the rule; only = inc list alone */
  function tkey(it) { return it.tk || (it.tk = it.t === "m" ? "m:" + norm(it.n) + ":" + it.y : "s:" + norm(it.n)); }
  function inList(a, k) { if (!a) return false; if (!a._m) { a._m = {}; for (var i = 0; i < a.length; i++) a._m[a[i]] = 1; } return a._m[k] === 1; }
  function matchRule(r, it) {
    var k = tkey(it);
    if (inList(r.exc, k)) return false;
    if (inList(r.inc, k)) return true;
    if (r.only) return false;
    var g = it.g, top = g.slice(0, r.top || 2), i;
    if (r.kidflag === 1 && !it.kid) return false;
    if (r.kids === 1 && !it.kidt) return false;
    if (r.kids === 0 && it.kidt) return false;
    if (r.ymax && !(it.y && it.y <= r.ymax && it.y >= (r.ymin || 0))) return false;
    var has = !r.any && !r.anyTop && !r.nets;
    if (r.any) for (i = 0; i < r.any.length && !has; i++) if (g.indexOf(r.any[i]) >= 0) has = true;
    if (r.anyTop) for (i = 0; i < r.anyTop.length && !has; i++) if (top.indexOf(r.anyTop[i]) >= 0) has = true;
    if (!has && r.nets && r.nets.indexOf(it.net) >= 0) has = true;
    if (!has) return false;
    if (r.none) for (i = 0; i < r.none.length; i++) if (g.indexOf(r.none[i]) >= 0) return false;
    if (r.noneFirst && r.noneFirst.indexOf(g[0]) >= 0) return false;
    if (r.notNets && r.notNets.indexOf(it.net) >= 0) return false;
    return true;
  }
  function build(idx, tax, hubs, art, guide) {
    S.idx = idx; S.tax = tax; S.art = art || { s: {}, m: {} };
    var ft = {}; (idx.ft || []).forEach(function (k, i) { ft[k] = i + 1; });
    var seen = {};
    idx.sh.forEach(function (r, k) {
      var a = S.art.s[r[0]] || null, key = "s:" + norm(r[0]);
      if (seen[key]) return; seen[key] = 1;
      var it = { t: "s", k: k, id: "s" + k, n: r[0], net: r[1] >= 0 ? idx.net[r[1]] : "", g: (r[2] || []).map(function (i) { return idx.g[i]; }), y: r[3] || 0,
        img: artUrl(r[4]), eps: r[5] || 0, kid: r[6] === 1, add: String(r[7] || ""), ns: r[8] || 0, ft: ft[k] || 0 };
      if (a) { it.tvm = a[0]; it.r = a[1] || 0; it.bg = tv(a[2]); it.po = tv(a[3]); }
      if (!it.eps) return;
      it.poster = it.img || it.po || "";
      xart(it, "s|" + r[0]);
      it.pop = (it.r || 6.4) + Math.log(it.eps + 1) / Math.LN10 * .8 + (it.ft ? 3 - it.ft / 40 : 0) + (it.poster ? .5 : -2) + (it.bg ? .4 : 0);
      S.shows.push(it); S.all[it.id] = it;
    });
    var mseen = {};
    idx.mv.forEach(function (r) {
      var key = norm(r[1]) + "|" + r[2], a = S.art.m[r[1] + "|" + r[2]];
      var it = { t: "m", ci: r[0], id: "m" + r[0], n: r[1], y: r[2] || 0, g: (r[3] || []).map(function (i) { return idx.g[i]; }), net: r[4] >= 0 ? idx.net[r[4]] : "",
        img: artUrl(r[5]), kid: r[6] === 1, len: r[7] || 0, add: String(r[8] || "") };
      if (a) { it.poster = a[0]; it.wt = a[1] || ""; }
      xart(it, "m|" + r[1] + "|" + r[2]);
      var prev = mseen[key] || mseen[norm(r[1]) + "|" + (r[2] - 1)] || mseen[norm(r[1]) + "|" + (r[2] + 1)] || (r[2] ? mseen[norm(r[1]) + "|0"] : null);
      if (prev) { if (!prev.poster && it.poster) { prev.poster = it.poster; prev.wt = it.wt; } return; }
      mseen[key] = it;
      it.pop = (it.poster ? 7.5 : 5) + (it.y >= 1980 && it.y < 2016 ? 1 : 0) + (it.g.length > 2 ? .2 : 0) + (hash(it.n + DAY) % 100) / 400;
      S.movies.push(it); S.all[it.id] = it;
    });
    // normalized genres
    ["tv", "movies"].forEach(function (ty) {
      var list = ty === "tv" ? S.shows : S.movies;
      var kr = tax[ty].filter(function (r) { return r.id === "kids"; })[0];
      list.forEach(function (it) { it.kidt = !!(kr && matchRule(kr, it)); });
      S.gen[ty] = tax[ty].map(function (r) {
        var items = list.filter(function (it) { return matchRule(r, it); }).sort(byPop);
        return { id: r.id, t: r.t, ty: ty, items: items };
      }).filter(function (g) { return g.items.length >= 4; });
      list.forEach(function (it) { it.gen = []; });
      S.gen[ty].forEach(function (g) { g.items.forEach(function (it) { it.gen.push(g); }); });
    });
    // channels
    /* radio channels (k web + radio, played from ch/<id>.json like any live feed) and web channels (c.web, x/radio.js) are in the lineup too */
    S.ch = (guide && guide.ch || []).filter(function (c) { if (c.rokuOnly) return false; if (c.sun && now() >= c.sun) return false; /* 2027-01-02 channel sunset (guide.json sun) */ /* Roku-only temporary channels (preview/config/roku-channels.json) */ return (!c.lock && (c.k !== "web" || c.radio || c.web)) || X.keepCh.some(function (f) { try { return f(c); } catch (e) { return false; } }); });
    /* 2026-12-31 extension hooks: keepCh (lineup channels a module shows, e.g. locked After Dark), addCh (a module edits the list: My Channels, Pick Your Lineup) */
    X.addCh.forEach(function (f) { try { f(S.ch); } catch (e) {} });
    S.chAll = {}; S.ch.forEach(function (c) { S.chById[c.id] = c; S.chAll[c.id] = c; });
    S.alias = (guide && guide.alias) || {};
    // hubs
    S.hubs = hubs.hubs.map(function (h) {
      var gl = h.genres || [];
      var items = S.shows.concat(S.movies).filter(function (it) {
        if (inList(h.exc, tkey(it))) return false;
        if (inList(h.inc, tkey(it)) || h.nets.indexOf(it.net) >= 0) return true;
        for (var i = 0; i < gl.length; i++) if (it.g.indexOf(gl[i]) >= 0) return true;
        return false;
      }).sort(byPop);
      var c = h.ch && S.chById[h.ch];
      return { id: h.id, t: h.t, tag: h.tag || "", c: h.c || ["#222", "#444"], ch: c ? h.ch : "", logo: h.logo || (c && c.logo) || "", mono: HUBLOGO[h.id] ? P5B + "brand/hubs/" + h.id + ".png" : "", lh: HUBLOGO[h.id] ? Math.min(44, 50 / Math.sqrt(HUBLOGO[h.id])).toFixed(1) : 0, items: items, nets: h.nets };
    }).filter(function (h) { return h.items.length >= (hubs.min || 8); });
    if (KIDS) kidsOnly();
    S.ready = true;
  }
  function byPop(a, b) { return (b.pop || 0) - (a.pop || 0); }
  function byNew(a, b) { return a.add < b.add ? 1 : a.add > b.add ? -1 : byPop(a, b); }

  var CHUNK = {};
  function itemRow(ci) {
    var k = Math.floor(ci / 1000);
    if (!CHUNK[k]) CHUNK[k] = J(RV + "od3/i/" + k + ".json")["catch"](function (e) { delete CHUNK[k]; throw e; });
    return CHUNK[k].then(function (a) { return a[ci % 1000]; });
  }
  var SER = {};
  function series(k) { if (!SER[k]) SER[k] = J(RV + "odx/s/" + k + ".json")["catch"](function (e) { delete SER[k]; throw e; }); return SER[k]; }

  /* ---------- profiles + per-profile data: the SAME storage the current app uses ----------
     cable_profiles = { list: [{ id, name, av, col, kids, img, ax, c, avi, lock }], act, pin, n }   (profiles.js, pfsync.js)
       av = emoji (web) or 0-19 index (Roku); pin = Kids parent PIN (FNV "cable-kpin:", ext.js hpin, same on Roku).
       New, ignored by the current app: avi = avatar id from config/avatars.json; lock = per-profile 4-digit PIN as
       SHA-256 hex of "cable-pin:" + profileId + ":" + pin (same scheme as Roku 5.0). Never stored plain.
     Per-profile keys = the current app's: suffix "" for p1, "~p2"...; account part = hvplus_session user id or "guest".
       Continue Watching  cable_resume_<acct><sfx>   { programUrl: [pos, dur, unixSec] }   (cwsync.js relay reads this)
       My List            cable_wl<sfx>              { v:1, e: { "s:<show>" | "m:<url>": [ms, title, removed] } }
       Favorites          cable_fav_<acct><sfx>      { ch: [...], sh: [...] }  (read: Live TV "Favorites")
       Last channel       cable_chid, swapped per profile on a switch (cable_pf_snap_<id>), like the current app.
     URL <-> title: cable_v5_rmeta<sfx> (what this app played) + rx/<hash byte>.json (tools/build_rx.py) for items the
     current app saved. Up to 8 profiles here (the current app shows the first 6 free / 10 with Cable+). */
  var PF_MAX = 8;
  var PF_AV = ["\ud83d\ude00", "\ud83d\ude0e", "\ud83e\udd20", "\ud83e\uddb8", "\ud83e\uddd9", "\ud83d\udc7d", "\ud83e\udd16", "\ud83d\udc36", "\ud83d\udc31", "\ud83e\udd8a", "\ud83d\udc3c", "\ud83e\udd81", "\ud83d\udc38", "\ud83e\udd84", "\ud83d\udc19", "\u26bd", "\ud83c\udfae", "\ud83c\udfb8", "\ud83c\udf55", "\u2b50"];
  var PF_COL = ["#e8173f", "#f5b841", "#3ddc97", "#7cc4ff", "#a66bff", "#ff7ac6", "#ff8a3d", "#2a3149"];
  var PF_PK = ["cable_set", "cable_theme", "cable_v5_theme", "cable_theme_custom", "cable_cc", "cable_chid", "cable_ticker_mode", "cable_ambi", "cable_bgaudio", "cable_pip_pos", "cable_a11y", "cable_guidef"];
  function pfLoad() {
    var s = jget("cable_profiles", null);
    if (!s || !s.list || !s.list.length) { var nm = jget("cable_perks_name", "") || "Main"; s = { list: [{ id: "p1", name: String(nm).slice(0, 20), av: PF_AV[0], col: PF_COL[0] }], act: "p1", pin: "", n: 1 }; }
    if (!s.list.some(function (p) { return p.id === s.act; })) s.act = s.list[0].id;
    return s;
  }
  var PF = pfLoad();
  var KIDS = !!(pfGet(PF.act) || {}).kids;
  function pfSave() { jset("cable_profiles", PF); }
  function pfGet(id) { for (var i = 0; i < PF.list.length; i++) if (PF.list[i].id === id) return PF.list[i]; return null; }
  function pfCur() { return pfGet(PF.act) || PF.list[0]; }
  function pfSfx() { return PF.act === "p1" ? "" : "~" + PF.act; }
  function acct() { var s = jget("hvplus_session", null); return s && s.user && s.user.id ? String(s.user.id) : "guest"; }
  function kpin(p) { return hash("cable-kpin:" + p).toString(36); }   /* = ext.js hpin (Kids parent PIN) */
  function lockHash(id, p) { return sha256("cable-pin:" + id + ":" + p); }

  /* SHA-256 (hex) of a string's UTF-8 bytes. Plain ES5 so older TV browsers work without crypto.subtle. */
  function sha256(str) {
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var u = unescape(encodeURIComponent(str)), b = [], i, j;
    for (i = 0; i < u.length; i++) b.push(u.charCodeAt(i));
    var l = b.length * 8; b.push(0x80); while (b.length % 64 !== 56) b.push(0);
    for (i = 7; i >= 0; i--) b.push(i > 3 ? 0 : (l >>> (i * 8)) & 255);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Array(64);
    function r(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (i = 0; i < b.length; i += 64) {
      for (j = 0; j < 16; j++) w[j] = (b[i + j * 4] << 24) | (b[i + j * 4 + 1] << 16) | (b[i + j * 4 + 2] << 8) | b[i + j * 4 + 3];
      for (j = 16; j < 64; j++) { var s0 = r(w[j - 15], 7) ^ r(w[j - 15], 18) ^ (w[j - 15] >>> 3), s1 = r(w[j - 2], 17) ^ r(w[j - 2], 19) ^ (w[j - 2] >>> 10); w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0; }
      var a = h[0], c = h[1], d = h[2], e = h[3], f = h[4], g = h[5], k = h[6], m = h[7];
      for (j = 0; j < 64; j++) {
        var t1 = (m + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & k)) + K[j] + w[j]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
        m = k; k = g; g = f; f = (e + t1) | 0; e = d; d = c; c = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + c) | 0; h[2] = (h[2] + d) | 0; h[3] = (h[3] + e) | 0; h[4] = (h[4] + f) | 0; h[5] = (h[5] + g) | 0; h[6] = (h[6] + k) | 0; h[7] = (h[7] + m) | 0;
    }
    return h.map(function (x) { return ("0000000" + (x >>> 0).toString(16)).slice(-8); }).join("");
  }

  /* resume + my list on the current app's keys */
  var RX = { u2c: {}, c2u: {} };   /* program URL -> [ci, series k or -1, "S1 E2: title"]; ci -> URL */
  function rkey() { return "cable_resume_" + acct() + pfSfx(); }
  function mkey() { return "cable_v5_rmeta" + pfSfx(); }
  function wlKey() { return "cable_wl" + pfSfx(); }
  function liveRes() { var r = jget(rkey(), {}); return r && typeof r === "object" ? r : {}; }
  function u2c(u) { return RX.u2c[u] || null; }
  function resumes() {
    var L = liveRes(), M = jget(mkey(), {}), out = {};
    Object.keys(L).forEach(function (u) {
      var v = L[u]; if (!v || !(v[0] >= 0)) return;
      var m = M[u], e = u2c(u), ci = m ? m.ci : e ? e[0] : null; if (ci == null) return;
      var k = m ? m.k : e[1] >= 0 ? "s" : "m", ref = m ? m.ref : e[1] >= 0 ? e[1] : ci;
      var it = k === "s" ? S.all["s" + ref] : S.all["m" + ci]; if (!it) return;   /* Kids profiles only see Kids-safe titles */
      out[ci] = { p: v[0], d: v[1] || 0, t: v[2] || 0, k: k, ref: ref, ti: (m && m.ti) || it.n, su: m ? m.su || "" : e ? e[2] : "", u: u };
      RX.c2u[ci] = u;
    });
    return out;
  }
  function saveResume(ci, pos, d, meta) {
    var u = (meta && meta.u) || RX.c2u[ci]; if (!u) return;
    var L = liveRes(), M = jget(mkey(), {});
    if (pos < 30 || (d && (pos > 0.95 * d || d - pos < 60))) delete L[u];
    else { L[u] = [Math.round(pos), Math.round(d || 0), Math.round(now())]; if (meta && meta.k) M[u] = { ci: ci, k: meta.k, ref: meta.ref, ti: meta.ti, su: meta.su || "" }; }
    Object.keys(L).sort(function (a, b) { return (L[b][2] || 0) - (L[a][2] || 0); }).slice(40).forEach(function (k) { delete L[k]; });
    var mk = Object.keys(M); if (mk.length > 400) mk.slice(0, mk.length - 400).forEach(function (k) { if (!L[k]) delete M[k]; });
    jset(rkey(), L); jset(mkey(), M); RX.c2u[ci] = u; RX.u2c[u] = [ci, M[u] && M[u].k === "s" ? M[u].ref : -1, M[u] ? M[u].su : ""];
  }
  function wlDoc() { var d = jget(wlKey(), null); if (!d || typeof d !== "object" || !d.e || typeof d.e !== "object") d = { v: 1, e: {} }; return d; }
  var BYNAME = null;
  function showByName(n) {
    if (!BYNAME) { BYNAME = {}; S.shows.forEach(function (it) { BYNAME[it.n] = it; var k = "~" + norm(it.n); if (!BYNAME[k]) BYNAME[k] = it; }); }
    return BYNAME[n] || BYNAME["~" + norm(n)] || null;
  }
  function myList() {
    var d = wlDoc(), M = jget(mkey(), {}), seen = {};
    return Object.keys(d.e).filter(function (k) { return d.e[k] && !d.e[k][2]; }).sort(function (a, b) { return d.e[b][0] - d.e[a][0]; }).map(function (k) {
      if (k.indexOf("s:") === 0) { var it = showByName(k.slice(2)); return it ? it.id : null; }
      var u = k.slice(2), m = M[u], e = u2c(u), ci = m ? m.ci : e && e[1] < 0 ? e[0] : null;
      return ci != null && S.all["m" + ci] ? "m" + ci : null;
    }).filter(function (id) { if (!id || seen[id]) return false; seen[id] = 1; return true; });
  }
  function toggleList(id) {
    var it = S.all[id]; if (!it) return false;
    var on = myList().indexOf(id) < 0;
    function put(key) { var d = wlDoc(); d.e[key] = [Date.now(), String(it.n).slice(0, 160), on ? 0 : 1]; jset(wlKey(), d); }
    if (it.t === "s") put("s:" + it.n);
    else if (RX.c2u[it.ci]) put("m:" + RX.c2u[it.ci]);
    else itemRow(it.ci).then(function (r) {
      if (!r || !/^https?:/.test(r[0])) return;
      var M = jget(mkey(), {}); M[r[0]] = { ci: it.ci, k: "m", ref: it.ci, ti: it.n, su: "" }; jset(mkey(), M);
      RX.c2u[it.ci] = r[0]; RX.u2c[r[0]] = [it.ci, -1, ""]; put("m:" + r[0]);
    });
    return on;
  }
  /* resolve program URLs the current app saved (Continue Watching, Watch Later movies) to titles; boot waits <= 2.5 s */
  function hydrate() {
    var M = jget(mkey(), {}), need = {}, L = liveRes(), d = wlDoc();
    Object.keys(M).forEach(function (u) { var m = M[u]; if (m && m.ci != null) { RX.u2c[u] = [m.ci, m.k === "s" ? m.ref : -1, m.su || ""]; RX.c2u[m.ci] = u; } });
    Object.keys(L).forEach(function (u) { if (!RX.u2c[u] && /^https?:/.test(u)) need[u] = 1; });
    Object.keys(d.e).forEach(function (k) { var u = k.slice(2); if (k.indexOf("m:") === 0 && !RX.u2c[u] && /^https?:/.test(u)) need[u] = 1; });
    var sh = {};
    Object.keys(need).forEach(function (u) { var h = hash(u), b = ("0" + (h & 255).toString(16)).slice(-2); (sh[b] = sh[b] || []).push([u, h.toString(36)]); });
    var all = Promise.all(Object.keys(sh).map(function (b) {
      return J("rx/" + b + ".json").then(function (m) { sh[b].forEach(function (x) { var e = m[x[1]]; if (e) { RX.u2c[x[0]] = e; RX.c2u[e[0]] = x[0]; } }); })["catch"](function () {});
    }));
    return Promise.race([all, new Promise(function (r) { setTimeout(r, 2500); })]);
  }
  /* the preview's own lists from before profiles (cable_v5_list / cable_v5_resume) move into the active profile once */
  function migrateOld() {
    if (LS.getItem("cable_v5_mig")) return; LS.setItem("cable_v5_mig", "1");
    var ol = jget("cable_v5_list", []), have = myList();
    (ol || []).slice().reverse().forEach(function (id) { if (S.all[id] && have.indexOf(id) < 0) toggleList(id); });
    var orr = jget("cable_v5_resume", {}) || {};
    Object.keys(orr).forEach(function (ci) { var e = orr[ci]; itemRow(+ci).then(function (r) { if (r && /^https?:/.test(r[0]) && !liveRes()[r[0]]) saveResume(+ci, e.p, e.d, { u: r[0], k: e.k, ref: e.ref, ti: e.ti, su: e.su }); }); });
  }
  function favChannels() {
    var f = jget("cable_fav_" + acct() + pfSfx(), null), al = S.alias || {}, out = [];
    ((f && f.ch) || []).forEach(function (id) { id = al[id] || id; if (S.chById[id] && out.indexOf(id) < 0) out.push(id); });
    return out;
  }
  /* Kids profile: only Kids & Family titles (taxonomy allow-list), kid-friendly hubs and channels (kids.js channel rule) */
  function kidsCh(c) {
    if (c.kids === 1) return true; if (c.kids === 0) return false;
    var g = c.g || []; function has(l) { for (var i = 0; i < l.length; i++) if (g.indexOf(l[i]) >= 0) return true; return false; }
    if (has(["Horror", "True Crime", "Crime", "MMA", "Combat", "Wrestling", "Boxing", "PPV", "Cult", "Adult"])) return false;
    if (has(["Kids", "Children", "Cartoons", "Cartoon"])) return true;
    return g.indexOf("Family") >= 0 && !has(["Reality", "Comedy", "Drama", "Talk Show", "Talk"]);
  }
  function kidsOnly() {
    function ok(it) { return it.kidt; }
    S.shows = S.shows.filter(ok); S.movies = S.movies.filter(ok);
    S.all = {}; S.shows.concat(S.movies).forEach(function (it) { S.all[it.id] = it; it.gen = []; });
    ["tv", "movies"].forEach(function (ty) {
      S.gen[ty] = S.gen[ty].map(function (g) { return { id: g.id, t: g.t, ty: g.ty, items: g.items.filter(ok) }; }).filter(function (g) { return g.items.length >= 4; });
      S.gen[ty].forEach(function (g) { g.items.forEach(function (it) { it.gen.push(g); }); });
    });
    S.ch = S.ch.filter(kidsCh); S.chById = {}; S.ch.forEach(function (c) { S.chById[c.id] = c; });
    S.hubs = S.hubs.map(function (h) { h.items = h.items.filter(ok); if (h.ch && !S.chById[h.ch]) h.ch = ""; return h; }).filter(function (h) { return h.items.length >= 4; });
  }

  /* ---------- avatars (config/avatars.json: [{pack, title, items: [{id, name, src, src_small}]}]) ---------- */
  var AVA = { packs: [], map: {} };
  function loadAvatars() {
    return J("config/avatars.json").then(function (a) {
      AVA.packs = (Array.isArray(a) ? a : (a && a.packs) || []).filter(function (p) { return p && p.items && p.items.length; });
      AVA.packs.forEach(function (p) { p.items.forEach(function (x) { if (x && x.id && x.src) { ["src", "src_small", "webp", "webp_small"].forEach(function (k) { if (x[k]) x[k] = U5(x[k]); }); AVA.map[x.id] = x; } }); });
    })["catch"](function () { AVA.packs = []; });
  }
  function initials(n) { var w = String(n || "?").trim().split(/\s+/); return ((w[0] || "?").charAt(0) + (w[1] ? w[1].charAt(0) : "")).toUpperCase(); }
  function pfFace(p, big) {
    if (p.img && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(p.img) && p.img.length < 40000) return '<img alt="" src="' + p.img + '">';
    if (p.avi) { var a = AVA.map[p.avi]; return a ? '<img alt="" src="' + esc(big ? a.src : a.src_small || a.src) + '">' : '<span class="pf-ini">' + esc(initials(p.name)) + "</span>"; }
    var av = typeof p.av === "number" ? PF_AV[p.av] : p.av;
    return av ? '<span class="pf-emo">' + esc(av) + "</span>" : '<span class="pf-ini">' + esc(initials(p.name)) + "</span>";
  }
  var PFI = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></svg>',
    del: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M14 8 8 14m0-6 6 6"/><path d="M8 4h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H8l-6-8z"/></svg>'
  };
  function avHtml(p, cls, big) {
    return '<span class="pf-av ' + (cls || "") + '" style="--c:' + esc(/^#[0-9a-fA-F]{3,8}$/.test(p.col || "") ? p.col : PF_COL[0]) + '">' + pfFace(p, big) +
      (p.lock ? '<i class="pf-lk" aria-label="PIN locked">' + PFI.lock + "</i>" : "") + (p.kids ? '<b class="pf-kid">KIDS</b>' : "") + "</span>";
  }

  /* ---------- overlay layers (picker / editor / PIN pad / menu): touch, mouse, keyboard and TV remote ---------- */
  var LAYERS = [];
  function layer(cls, html, opts) {
    opts = opts || {};
    var el = D.createElement("div"); el.className = "pfl " + cls; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = html; fsHost().appendChild(el); D.body.classList.add("noscroll");
    var L = { el: el, back: opts.back, keys: opts.keys, close: function () { var i = LAYERS.indexOf(L); if (i >= 0) LAYERS.splice(i, 1); el.classList.add("out"); setTimeout(function () { el.remove(); }, 200); if (!LAYERS.length && !P) D.body.classList.remove("noscroll"); var t = LAYERS[LAYERS.length - 1]; if (t) focusFirst(t.el); else if (IS_TV) { var f = $(".view .btn, .view .card, .view .grow"); if (f) focusEl(f, true); } } };
    /* remember the last control that had focus in this layer: when focus is lost (a text field that blurred itself as the Android
       TV keyboard failed to open, a redraw), the next D-pad press resumes from there instead of jumping to the first button (Back) */
    el.addEventListener("focusin", function (e) { if (e.target && e.target !== el) L.lastF = e.target; });
    LAYERS.push(L); requestAnimationFrame(function () { el.classList.add("in"); });
    return L;
  }
  function focusFirst(el, sel) { var f = (sel && $(sel, el)) || $("[data-first]", el) || $("button, input", el); if (f) try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
  D.addEventListener("keydown", function (e) {
    var L = LAYERS[LAYERS.length - 1]; if (!L) return;
    var k = KEYS[e.keyCode], inInput = D.activeElement && D.activeElement.tagName === "INPUT";
    if (L.keys && L.keys(e)) { e.preventDefault(); e.stopPropagation(); return; }
    if (k === "back" && !(inInput && e.keyCode === 8)) { e.preventDefault(); e.stopPropagation(); if (L.back) L.back(); return; }
    if (/^(left|right|up|down)$/.test(k || "")) {
      if (inInput && (k === "left" || k === "right")) return;
      e.preventDefault(); e.stopPropagation();
      var all = $$("button:not([disabled]), input", L.el).filter(visible);
      if (all.indexOf(D.activeElement) < 0) {
        /* focus left the layer: resume at the last focused control (a text field resumes at the control after it, so a field
           whose keyboard cannot open never traps the remote); only a layer that never had focus starts at the first control */
        var lf = L.lastF, li = lf ? all.indexOf(lf) : -1, to = li >= 0 ? (lf.tagName === "INPUT" ? all[li + 1] || lf : lf) : all[0];
        if (to) try { to.focus({ preventScroll: true }); } catch (er) { to.focus(); }
        return;
      }
      move2(all, k); var a = D.activeElement, row = a && a.closest(".pf-arow"); if (row) { var rr = row.getBoundingClientRect(), ar = a.getBoundingClientRect(); if (ar.left < rr.left || ar.right > rr.right) row.scrollBy({ left: ar.left - rr.left - rr.width / 3, behavior: IS_TV ? "auto" : "smooth" }); }
      a.scrollIntoView && a.closest(".pf-scroll") && a.scrollIntoView({ block: "nearest" });
      return;
    }
    if (k === "ok" && !inInput && D.activeElement && L.el.contains(D.activeElement)) { e.preventDefault(); e.stopPropagation(); D.activeElement.click(); }
    else e.stopPropagation();
  }, true);

  /* PIN pad: 4 digits by touch, mouse, number keys or the remote's arrows + OK. mode "set" asks twice. */
  function pinPad(o) {
    var val = "", first = null;
    var L = layer("pf-pin", '<div class="pf-pbox"><h2>' + esc(o.title) + '</h2><p class="pf-psub">' + esc(o.sub || "") + '</p><div class="pf-dots" aria-live="polite"><i></i><i></i><i></i><i></i></div><p class="pf-perr" aria-live="assertive"></p>' +
      '<div class="pf-keys">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '"' + (n === 5 ? " data-first" : "") + ">" + n + "</button>"; }).join("") +
      '<button type="button" data-k="x" class="pf-kc" aria-label="Cancel">Cancel</button><button type="button" data-k="0">0</button><button type="button" data-k="b" class="pf-kc" aria-label="Delete">' + PFI.del + "</button></div></div>",
      { back: function () { L.close(); if (o.cancel) o.cancel(); }, keys: function (e) { var c = e.keyCode; if (c >= 48 && c <= 57) { press(String(c - 48)); return true; } if (c >= 96 && c <= 105) { press(String(c - 96)); return true; } if (c === 8 || c === 46) { press("b"); return true; } return false; } });
    function draw(err) { $$(".pf-dots i", L.el).forEach(function (d, i) { d.classList.toggle("on", i < val.length); }); $(".pf-perr", L.el).textContent = err || ""; }
    function press(k) {
      if (k === "x") { L.close(); if (o.cancel) o.cancel(); return; }
      if (k === "b") { val = val.slice(0, -1); return draw(); }
      if (val.length >= 4) return;
      val += k; draw();
      if (val.length < 4) return;
      setTimeout(function () {
        if (o.set) {
          if (first == null) { first = val; val = ""; $("h2", L.el).textContent = "Confirm PIN"; $(".pf-psub", L.el).textContent = "Enter the same 4 digits again."; return draw(); }
          if (first !== val) { first = null; val = ""; $("h2", L.el).textContent = o.title; $(".pf-psub", L.el).textContent = o.sub || ""; L.el.classList.add("shake"); setTimeout(function () { L.el.classList.remove("shake"); }, 400); return draw("PINs didn’t match. Try again."); }
          L.close(); return o.done(val);
        }
        if (o.check(val)) { L.close(); return o.done(val); }
        val = ""; L.el.classList.add("shake"); setTimeout(function () { L.el.classList.remove("shake"); }, 400); draw("Wrong PIN. Try again.");
      }, 120);
    }
    L.el.addEventListener("click", function (e) { var b = e.target.closest("[data-k]"); if (b) press(b.getAttribute("data-k")); });
    focusFirst(L.el);
    return L;
  }
  function needParent(why, fn, cancel) {
    if (!PF.pin) return fn();
    pinPad({ title: "Parent PIN", sub: why, check: function (p) { return kpin(p) === PF.pin; }, done: fn, cancel: cancel });
  }
  function needLock(p, fn, cancel) {
    if (!p.lock) return fn();
    pinPad({ title: "Enter " + p.name + "’s PIN", sub: "This profile is locked.", check: function (v) { return lockHash(p.id, v) === p.lock; }, done: fn, cancel: cancel });
  }

  /* "Who's watching?" */
  var PICK = null;
  function pickerHtml(manage) {
    var list = PF.list.map(function (p) {
      return '<button type="button" class="pf-tile' + (p.id === PF.act ? " cur" : "") + '" data-pf="' + esc(p.id) + '"' + (p.id === PF.act ? " data-first" : "") + ' aria-label="' + esc(p.name) + (p.kids ? ", Kids" : "") + (p.lock ? ", locked" : "") + (manage ? ", edit" : "") + '">' +
        avHtml(p, "", true).replace("</span>", (manage ? '<span class="pf-edit">' + PFI.pen + "</span>" : "") + "</span>") + '<span class="pf-nm">' + esc(p.name) + "</span></button>";
    }).join("");
    if (PF.list.length < PF_MAX) list += '<button type="button" class="pf-tile add" data-pfadd aria-label="Add profile"><span class="pf-av pf-addav">' + ICON.plus + '</span><span class="pf-nm">Add Profile</span></button>';
    return '<div class="pf-scr' + (manage ? " manage" : "") + '"><div class="pf-brand logo" aria-hidden="true"></div><h1>' + (manage ? "Manage Profiles" : "Who’s watching?") + '</h1><div class="pf-grid">' + list + "</div>" +
      '<div class="pf-foot"><button type="button" class="pf-man" data-pfman>' + (manage ? "Done" : PFI.pen + "Manage Profiles") + "</button>" + (PICK && !PICK.must && !manage ? '<button type="button" class="pf-man ghost" data-pfclose>Close</button>' : "") + "</div>" +
      '<p class="pf-note">' + PF.list.length + " of " + PF_MAX + " profiles</p></div>";
  }
  function openPicker(opts) {
    opts = opts || {};
    if (PICK) { PICK.layer.close(); PICK = null; }
    PICK = { must: !!opts.must, manage: !!opts.manage };
    var L = layer("pf-pick", "", { back: function () { if (PICK.manage && !opts.manage) { PICK.manage = false; draw(); } else if (!PICK.must) { L.close(); PICK = null; } } });
    PICK.layer = L;
    function draw(sel) { L.el.innerHTML = pickerHtml(PICK.manage); focusFirst(L.el, sel); }
    PICK.draw = draw;
    L.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pf], [data-pfadd], [data-pfman], [data-pfclose]"); if (!b) return;
      if (b.hasAttribute("data-pfclose")) { L.close(); PICK = null; return; }
      if (b.hasAttribute("data-pfman")) { if (!PICK.manage && pfCur().kids) return needParent("Managing profiles needs the parent PIN.", function () { PICK.manage = true; draw(); }); PICK.manage = !PICK.manage; return draw(); }
      if (b.hasAttribute("data-pfadd")) { var go = function () { editor(null); }; return pfCur().kids ? needParent("Adding a profile needs the parent PIN.", go) : go(); }
      var p = pfGet(b.getAttribute("data-pf")); if (!p) return;
      if (PICK.manage) return editGuard(p);
      choose(p);
    });
    draw();
  }
  function choose(p) {
    var cur = pfCur(), go = function () { needLock(p, function () { pfSwitch(p.id); }); };
    if (p.id !== cur.id && cur.kids && !p.kids) return needParent("Leaving a Kids profile needs the parent PIN.", go);
    go();
  }
  function editGuard(p) {
    var go = function () { needLock(p, function () { editor(p); }); };
    if (pfCur().kids) return needParent("Editing profiles needs the parent PIN.", go);
    go();
  }
  function pfSwitch(id) {
    try { W.sessionStorage.setItem("cable_pf_ok", "1"); } catch (e) {}
    LS.setItem("cable_v5_pf_seen", "1");
    if (id === PF.act) { if (PICK) { PICK.layer.close(); PICK = null; } return; }
    var o = {}; PF_PK.forEach(function (k) { o[k] = LS.getItem(k); }); jset("cable_pf_snap_" + PF.act, o);
    var n = jget("cable_pf_snap_" + id, null) || {}; PF_PK.forEach(function (k) { if (n[k] == null) LS.removeItem(k); else LS.setItem(k, n[k]); });
    PF.act = id; pfSave();
    D.body.classList.add("pf-switching");
    setTimeout(function () { location.replace(location.pathname + location.search); }, 220);
  }

  /* add / edit: name, avatar packs (rows), classic emoji, color, Kids, PIN lock, delete */
  function editor(p) {
    var isNew = !p, d = p ? JSON.parse(JSON.stringify(p)) : { id: "", name: "", av: PF_AV[(PF.list.length * 3) % PF_AV.length], col: PF_COL[PF.list.length % PF_COL.length], kids: false };
    var pinOp = null;   /* {set: hash} | {clear: true}, applied on Save */
    var L = layer("pf-editor", "", { back: function () { L.close(); } });
    function lockState() { return pinOp ? (pinOp.clear ? "" : pinOp.set) : d.lock || ""; }
    function packs() {
      var h = AVA.packs.filter(function (pk) { return !d.kids || pk.kids !== false; }).map(function (pk) {
        return '<section class="pf-pack"><h3>' + esc(pk.title || pk.pack) + '</h3><div class="pf-arow">' + pk.items.filter(function (x) { return x && x.id && x.src; }).map(function (x) {
          return '<button type="button" class="pf-ao' + (d.avi === x.id ? " sel" : "") + '" data-avi="' + esc(x.id) + '" aria-label="' + esc(x.name || x.id) + '"><img loading="lazy" alt="" src="' + esc(x.src_small || x.src) + '"></button>';
        }).join("") + "</div></section>";
      }).join("");
      h += '<section class="pf-pack"><h3>Classic</h3><div class="pf-arow">' + PF_AV.map(function (a, i) { return '<button type="button" class="pf-ao emo' + (!d.avi && !d.img && (d.av === a || d.av === i) ? " sel" : "") + '" data-emo="' + i + '" aria-label="Emoji avatar ' + (i + 1) + '">' + a + "</button>"; }).join("") +
        '<button type="button" class="pf-ao ini' + (!d.avi && !d.img && !d.av ? " sel" : "") + '" data-ini aria-label="Initials">' + esc(initials(d.name || "?")) + "</button></div></section>";
      h += '<section class="pf-pack"><h3>Color</h3><div class="pf-arow">' + PF_COL.map(function (c) { return '<button type="button" class="pf-ao col' + (d.col === c ? " sel" : "") + '" data-col="' + c + '" style="background:' + c + '" aria-label="Color ' + c + '"></button>'; }).join("") + "</div></section>";
      return h;
    }
    function draw(sel) {
      var lk = lockState();
      L.el.innerHTML = '<div class="pf-escr pf-scroll"><div class="pf-ehead"><button type="button" class="backbtn pf-eback" data-e="cancel" aria-label="Back">' + ICON.back + "</button><h1>" + (isNew ? "Add Profile" : "Edit Profile") + "</h1></div>" +
        '<div class="pf-etop">' + avHtml(d, "big", true) + '<div class="pf-ef"><label class="pf-lbl" for="pf-name">Name</label>' + nameField() +
        '<div class="pf-opts"><button type="button" class="pf-sw' + (d.kids ? " on" : "") + '" data-e="kids" role="switch" aria-checked="' + (d.kids ? "true" : "false") + '"><i></i><span><b>Kids profile</b><small>Only Kids &amp; Family titles and channels</small></span></button>' +
        '<div class="pf-lockrow"><span class="pf-lki">' + PFI.lock + "</span><span><b>Profile lock</b><small>" + (lk ? "4-digit PIN to open this profile" : "Off") + "</small></span>" +
        (lk ? '<button type="button" class="pf-mini" data-e="pinchg">Change PIN</button><button type="button" class="pf-mini" data-e="pinrm">Remove</button>' : '<button type="button" class="pf-mini" data-e="pinset">Set PIN</button>') + "</div></div></div></div>" +
        '<h2 class="pf-ch">Choose an avatar</h2>' + (AVA.packs.length ? "" : '<p class="pf-note left">More avatar packs are on the way.</p>') + packs() +
        '<div class="pf-ebtn"><button type="button" class="btn pri" data-e="save"' + (isNew ? "" : " data-first") + '>Save</button><button type="button" class="btn sec" data-e="cancel">Cancel</button>' +
        (!isNew && d.id !== "p1" ? '<button type="button" class="btn sec warn" data-e="del">Delete Profile</button>' : "") + "</div>" +
        (!isNew && d.id === "p1" ? '<p class="pf-note left">This is the main profile. It holds this device’s original favorites and history, so it can’t be deleted.</p>' : "") + "</div>";
      focusFirst(L.el, sel);
    }
    function keepName() { var i = $("#pf-name", L.el); if (i && i.tagName === "INPUT") d.name = i.value; }
    /* TVs (html.tv): the name is a button that opens the on-screen keyboard (x/tvkb.js). A live <input> here broke on the Cable
       Android app (onn 4K Plus / Google TV, 2027-01-01): focusing it switched the app into typing mode and asked for the Android
       keyboard, which did not open; the field dropped focus at once and the next remote press jumped to Back, so NAME flickered
       between Back and the field and could not be edited. Phones / computers keep the normal field. */
    var TVKB = IS_TV && !!X.tvKeyboard;
    function nameField() {
      if (!TVKB) return '<input id="pf-name" maxlength="20" autocomplete="off" placeholder="Name" value="' + esc(d.name) + '"' + (isNew ? " data-first" : "") + ">";
      return '<button type="button" id="pf-name" class="pf-namebtn" data-e="name" aria-label="Name: ' + esc(d.name || "none") + '. Press OK to type"' + (isNew ? " data-first" : "") + "><span>" + esc(d.name || "Name") + "</span><small>OK to type</small></button>";
    }
    function typeName() {
      X.tvKeyboard({ title: isNew ? "Name the profile" : "Profile name", value: d.name || "", max: 20, placeholder: "Name",
        hint: "Pick letters with the arrows and OK, or type on your phone. Done when finished, Back to cancel.",
        done: function (v) { d.name = String(v || "").replace(/[<>]/g, "").trim().slice(0, 20) || d.name; re('[data-e="save"]'); if (d.name) toast("Name: " + d.name + ". Press Save to keep it."); },
        cancel: function () { focusFirst(L.el, '[data-e="name"]'); } });
    }
    function re(sel) { keepName(); var y = $(".pf-escr", L.el), st = y ? y.scrollTop : 0, rows = $$(".pf-arow", L.el).map(function (r) { return r.scrollLeft; }); draw(sel); y = $(".pf-escr", L.el); if (y) y.scrollTop = st; $$(".pf-arow", L.el).forEach(function (r, i) { r.scrollLeft = rows[i] || 0; }); }
    L.el.addEventListener("input", function (e) { if (e.target.id === "pf-name") { d.name = e.target.value; if (!d.avi && !d.img && !d.av) { var a = $(".pf-etop .pf-ini", L.el); if (a) a.textContent = initials(d.name); } } });
    L.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-avi], [data-emo], [data-ini], [data-col], [data-e]"); if (!b) return;
      if (b.hasAttribute("data-avi")) { d.avi = b.getAttribute("data-avi"); d.img = ""; d.ax = ""; return re('[data-avi="' + d.avi + '"]'); }
      if (b.hasAttribute("data-emo")) { d.av = PF_AV[+b.getAttribute("data-emo")]; d.avi = ""; d.img = ""; d.ax = ""; return re('[data-emo="' + b.getAttribute("data-emo") + '"]'); }
      if (b.hasAttribute("data-ini")) { d.av = ""; d.avi = ""; d.img = ""; d.ax = ""; return re("[data-ini]"); }
      if (b.hasAttribute("data-col")) { d.col = b.getAttribute("data-col"); return re('[data-col="' + d.col + '"]'); }
      var a = b.getAttribute("data-e"); keepName();
      if (a === "name") return typeName();
      if (a === "cancel") return L.close();
      if (a === "kids") {
        var flip = function () { d.kids = !d.kids; re('[data-e="kids"]'); };
        if (!PF.pin) return pinPad({ title: "Choose a parent PIN", sub: "4 digits. Needed to leave a Kids profile or manage profiles from it.", set: true, done: function (v) { PF.pin = kpin(v); pfSave(); toast("Parent PIN set"); flip(); } });
        return needParent(d.kids ? "Turning off Kids needs the parent PIN." : "Making a Kids profile needs the parent PIN.", flip);
      }
      if (a === "pinset" || a === "pinchg") {
        var setNew = function () { pinPad({ title: "Choose a PIN for " + (d.name || "this profile"), sub: "4 digits. Asked whenever someone opens this profile.", set: true, done: function (v) { pinOp = { pending: v }; pinOp.set = "pending"; pinOp.pin = v; re('[data-e="pinchg"]'); } }); };
        return a === "pinchg" && d.lock && !(pinOp && pinOp.pin) ? needLock(d, setNew) : setNew();
      }
      if (a === "pinrm") { var rm = function () { pinOp = { clear: true }; re('[data-e="pinset"]'); }; return d.lock && !(pinOp && pinOp.pin) ? needLock(d, rm) : rm(); }
      if (a === "save") {
        d.name = String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 20);
        if (!d.name) { toast("Give the profile a name."); return focusFirst(L.el, "#pf-name"); }
        if (isNew) { if (PF.list.length >= PF_MAX) { toast("Up to " + PF_MAX + " profiles"); return; } PF.n = Math.max(PF.n || 1, PF.list.reduce(function (m, q) { return Math.max(m, +String(q.id).slice(1) || 1); }, 1)) + 1; d.id = "p" + PF.n; }
        if (pinOp && pinOp.pin) d.lock = lockHash(d.id, pinOp.pin); else if (pinOp && pinOp.clear) delete d.lock;
        if (!d.avi) delete d.avi;
        if (isNew) PF.list.push(d); else { var o = pfGet(d.id); for (var k in d) o[k] = d[k]; if (!d.lock) delete o.lock; if (!d.avi) delete o.avi; }
        pfSave(); L.close(); toast(isNew ? "Profile added: " + d.name : "Saved");
        if (!isNew && d.id === PF.act && !!d.kids !== KIDS) { pfSwitchReload(); return; }
        topAvatar(); if (PICK) PICK.draw('[data-pf="' + d.id + '"]'); if (MENU) closeMenu();
        return;
      }
      if (a === "del") {
        var C = layer("pf-pin pf-conf", '<div class="pf-pbox"><h2>Delete ' + esc(d.name) + '?</h2><p class="pf-psub">Their My List, Continue Watching, favorites and settings on this device are removed. This can’t be undone.</p><div class="pf-ebtn center"><button type="button" class="btn sec warn" data-y="1">Delete</button><button type="button" class="btn sec" data-y="0" data-first>Keep</button></div></div>', { back: function () { C.close(); } });
        C.el.addEventListener("click", function (ev) { var y = ev.target.closest("[data-y]"); if (!y) return; C.close(); if (y.getAttribute("data-y") === "1") { L.close(); pfRemove(d.id); } });
        focusFirst(C.el);
      }
    });
    draw();
  }
  function pfSwitchReload() { setTimeout(function () { location.replace(location.pathname + location.search); }, 200); }
  function pfRemove(id) {
    if (id === "p1") return;
    var end = "~" + id, kill = [];
    try { var ls = W.localStorage; for (var i = 0; i < ls.length; i++) { var k = ls.key(i); if (k && k.indexOf("cable") === 0 && (k.slice(-end.length) === end || k === "cable_pf_snap_" + id || k === "cable_wr_" + id)) kill.push(k); } } catch (e) {}
    kill.forEach(function (k) { LS.removeItem(k); });
    var was = PF.act === id;
    PF.list = PF.list.filter(function (p) { return p.id !== id; });
    if (was) { PF.act = "p1"; var n = jget("cable_pf_snap_p1", null) || {}; PF_PK.forEach(function (k) { if (n[k] == null) LS.removeItem(k); else LS.setItem(k, n[k]); }); pfSave(); toast("Profile deleted"); return pfSwitchReload(); }
    pfSave(); toast("Profile deleted"); if (PICK) PICK.draw();
  }

  /* top-right avatar: profile menu (switch, edit, manage) */
  var MENU = null;
  function topAvatar() {
    var a = $("#avatar"); if (!a) return; var p = pfCur();
    a.innerHTML = pfFace(p, false); a.style.background = /^#[0-9a-fA-F]{3,8}$/.test(p.col || "") ? p.col : ""; a.classList.add("pfa");
    a.setAttribute("aria-label", "Profile: " + p.name + ". Switch profile"); a.setAttribute("aria-haspopup", "dialog");
  }
  function closeMenu() { if (MENU) { MENU.close(); MENU = null; } }
  function openMenu() {
    if (MENU) return closeMenu();
    var cur = pfCur(), others = PF.list.filter(function (p) { return p.id !== cur.id; });
    MENU = layer("pf-menu", '<div class="pf-mbox"><div class="pf-mcur">' + avHtml(cur, "sm") + '<div><b>' + esc(cur.name) + "</b><small>" + (cur.kids ? "Kids profile" : "Watching now") + '</small></div><button type="button" class="pf-mini" data-m="edit" data-first>' + PFI.pen + "Edit</button></div>" +
      (others.length ? '<div class="pf-mlist">' + others.map(function (p) { return '<button type="button" class="pf-mi" data-m="sw" data-id="' + esc(p.id) + '">' + avHtml(p, "sm") + "<span>" + esc(p.name) + "</span>" + (p.lock ? '<i class="pf-mlk">' + PFI.lock + "</i>" : "") + "</button>"; }).join("") + "</div>" : "") +
      '<div class="pf-mact">' + (PF.list.length < PF_MAX ? '<button type="button" class="pf-mi" data-m="add"><span class="pf-av sm pf-addav">' + ICON.plus + "</span><span>Add Profile</span></button>" : "") +
      '<button type="button" class="pf-mi" data-m="manage"><span class="pf-av sm pf-addav">' + PFI.pen + "</span><span>Manage Profiles</span></button></div>" +
      /* 2027-01-01: the avatar opens this menu instead of the Me page (#/me), which left My DVR, Downloads, Account, Watch Party ... with no
         way in from the top bar; link them here */
      '<div class="pf-mact"><button type="button" class="pf-mi" data-m="go" data-href="#/dvr"><span class="pf-av sm pf-addav"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/></svg></span><span>My DVR</span></button>' +
      '<button type="button" class="pf-mi" data-m="go" data-href="#/me"><span class="pf-av sm pf-addav"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h10"/></svg></span><span>Downloads, Account &amp; more</span></button></div></div>',
      { back: closeMenu });
    MENU.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-m]"); if (!b) { if (!e.target.closest(".pf-mbox")) closeMenu(); return; }
      var m = b.getAttribute("data-m"); closeMenu();
      if (m === "edit") editGuard(cur);
      else if (m === "sw") choose(pfGet(b.getAttribute("data-id")));
      else if (m === "add") { var go = function () { editor(null); }; return cur.kids ? needParent("Adding a profile needs the parent PIN.", go) : go(); }
      else if (m === "go") location.hash = b.getAttribute("data-href");
      else if (m === "manage") { if (cur.kids) return needParent("Managing profiles needs the parent PIN.", function () { openPicker({ manage: true }); }); openPicker({ manage: true }); }
    });
    focusFirst(MENU.el);
  }
  D.addEventListener("click", function (e) { var a = e.target.closest("#avatar"); if (!a) return; e.preventDefault(); openMenu(); });
  /* launch: "Who's watching?" when there is more than one profile, the profile is locked, or the first time here */
  function pfLaunch() {
    topAvatar();
    var ok = false; try { ok = W.sessionStorage.getItem("cable_pf_ok") === "1"; } catch (e) {}
    if (/[?&]nopf=1/.test(location.search)) return;
    if (!ok && (PF.list.length > 1 || pfCur().lock || !LS.getItem("cable_v5_pf_seen"))) openPicker({ must: true });
  }

  /* ---------- cards ---------- */
  var TCG = [["#2b1d4e", "#120c24"], ["#13324a", "#0a1622"], ["#3d1a28", "#1a0b11"], ["#1d3a2c", "#0b1812"], ["#3b2a12", "#191006"], ["#232a40", "#0d1019"], ["#3a1d3d", "#170b18"], ["#18343a", "#0a1619"]];
  function tcard(it) {
    var g = TCG[hash(it.n) % TCG.length];
    var sub = it.t === "m" ? (it.y || "Movie") : (it.net || "Series");
    return '<div class="tcard" style="--tc:linear-gradient(160deg,' + g[0] + "," + g[1] + ')"><i class="mk"></i><b>' + esc(it.n) + "</b><small>" + esc(sub) + "</small></div>";
  }
  function poster(it, extra) {
    var src = it.poster;
    return '<a class="card" data-id="' + it.id + '" href="#/title/' + it.t + "/" + (it.t === "s" ? it.k : it.ci) + '" aria-label="' + esc(it.n) + '">' +
      (src ? '<img loading="lazy" decoding="async" alt="" src="' + esc(src) + '">' : tcard(it)) +
      (extra || "") + '<div class="cap">' + esc(it.n) + "</div></a>";
  }
  function top10(it, i) {
    return '<a class="card top10" data-id="' + it.id + '" href="#/title/' + it.t + "/" + (it.t === "s" ? it.k : it.ci) + '" aria-label="' + (i + 1) + ". " + esc(it.n) + '"><span class="num">' + (i + 1) + '</span><span class="pp">' +
      (it.poster ? '<img loading="lazy" decoding="async" alt="" src="' + esc(it.poster) + '">' : tcard(it)) + "</span></a>";
  }
  function hubTile(h) {
    return '<a class="hub" href="#/hub/' + h.id + '" style="--c1:' + h.c[0] + ";--c2:" + h.c[1] + '" aria-label="' + esc(h.t) + '">' +
      (h.mono ? '<img alt="" loading="lazy" decoding="async" src="' + h.mono + '" style="height:' + h.lh + '%">' : '<span class="ht">' + esc(h.t) + "</span>") + '<i class="sheen"></i></a>';
  }
  function metaLine(it) {
    var m = [];
    if (it.y) m.push(it.y);
    if (it.t === "s") m.push(it.ns > 1 ? it.ns + " Seasons" : it.eps === 1 ? "1 Episode" : it.eps + " Episodes"); else if (it.len) m.push(dur(it.len));
    var g = (it.gen && it.gen[0]) ? it.gen[0].t : (it.g[0] || ""); if (g) m.push(g);
    return m.join(" · ");
  }
  function feat(it) {
    return '<a class="card feat" data-id="' + it.id + '" href="#/title/' + it.t + "/" + (it.t === "s" ? it.k : it.ci) + '" aria-label="' + esc(it.n) + '">' +
      '<img loading="lazy" decoding="async" alt="" src="' + esc(it.bg || it.poster) + '"' + (it.bg ? "" : ' class="pz"') + '>' +
      '<div class="fx"><b>' + esc(it.n) + "</b><small>" + esc((it.net ? it.net + " · " : "") + metaLine(it)) + "</small></div></a>";
  }
  function rail(title, html, more, cls) {
    if (!html) return "";
    return '<section class="rail ' + (cls || "") + '"><div class="rail-h"><h2>' + esc(title) + "</h2>" + (more ? '<a href="' + more + '">See all ' + ICON.chev + "</a>" : "") + '</div><div class="row">' + html + "</div></section>";
  }
  function posters(items, n) { return items.slice(0, n || 24).map(function (it) { return poster(it); }).join(""); }
  function withPosters(items) { return items.filter(function (it) { return it.poster; }); }
  function uniq(items) { var s = {}; return items.filter(function (it) { if (s[it.id]) return false; s[it.id] = 1; return true; }); }

  /* ---------- hero ---------- */
  var heroTimer = 0;
  /* ---------- time-gated promo slides (config/featured-live.json "promos") ----------
     A promo is a stream that is not a channel (never in the guide): { id, title, sub, kicker, art, src (https HLS), from, until (epoch s) }.
     It shows on the Home billboard (first slide, LIVE badge) only while from <= now < until, then drops off by itself. */
  function promosNow() { var c = (LH && LH.cfg) || {}, t = now(); return (c.promos || []).filter(function (p) { return p && p.src && /^https:/.test(p.src) && +p.from <= t && t < +p.until && !p.off; }); }
  function promoSlide(p, on, cls) {
    return '<div class="hero-slide promo' + (cls || "") + (on ? " on" : "") + '" data-until="' + (+p.until) + '">' +
      '<div class="hero-bg" style="background-image:url(\'' + esc(U5(p.art || "")) + '\')"></div>' +
      '<div class="hero-copy"><div class="onair"><i></i>' + esc(p.kicker || "LIVE") + "</div>" +
      '<h1 class="hero-title' + (String(p.title).length > 26 ? " long" : "") + '">' + esc(p.title) + "</h1>" +
      (p.sub ? '<div class="lv-sub">' + esc(p.sub) + "</div>" : "") + (p.desc ? '<div class="hero-sum lv-d">' + esc(p.desc) + "</div>" : "") +
      '<div class="btns"><button class="btn pri" data-promo="' + esc(p.id) + '"><span class="ldot"></span>Watch Live</button></div></div></div>';
  }
  function playPromo(id) {
    var p = promosNow().filter(function (x) { return x.id === id; })[0];
    if (!p) { toast("This live event has ended"); return; }
    X.playVod("promo-" + p.id, { src: p.src, ti: p.title, su: p.sub || "", k: "live", ref: "promo-" + p.id });
    var st = P; if (!st || st.live) return;
    st.el.classList.add("promo-live");
    $$('[data-pa="rw"],[data-pa="ff"]', st.el).forEach(function (b) { b.remove(); });
    var bot = $(".p-bot", st.el); if (bot) bot.innerHTML = '<div class="p-live"><div class="nowt"><span class="live">LIVE</span><b>' + esc(p.title) + "</b><small>" + esc(p.sub || "") + "</small></div></div>";
    st.timers.push(setTimeout(function () { if (P === st) goBack(); }, Math.max(60, (+p.until + 900 - now())) * 1000));
  }
  function promoExpire() {   /* drop promo slides whose window has passed (page left open past the end) */
    var h = $("#hero"); if (!h) return;
    var t = now(), gone = $$(".hero-slide.promo", h).filter(function (s) { return +s.getAttribute("data-until") <= t; });
    if (!gone.length) return;
    var norm = $(".hero-norm", h), wasOn = false;
    gone.forEach(function (s) { if (s.classList.contains("on")) wasOn = true; var inNorm = norm && norm.contains(s), k = inNorm ? $$(".hero-slide", norm).indexOf(s) : -1; s.remove(); if (k >= 0) { var d = $$(".hero-dots button", norm)[k]; if (d) d.remove(); } });
    if (norm) {
      var sl = $$(".hero-slide", norm), ds = $$(".hero-dots button", norm);
      sl.forEach(function (s, i) { s.setAttribute("data-i", i); if (wasOn) s.classList.toggle("on", !i); });
      ds.forEach(function (d, i) { d.setAttribute("data-hdot", i); d.setAttribute("aria-label", "Slide " + (i + 1) + " of " + ds.length); if (wasOn) { d.classList.toggle("on", !i); d.setAttribute("aria-selected", i ? "false" : "true"); } });
      if (sl.length < 2) $$(".hero-dots,.harr", norm).forEach(function (e) { e.remove(); });
      if (!h.classList.contains("on-air")) heroStart();
    }
    var box = $("#hero-live", h); if (box && !$(".hero-slide.on", box)) { var f = $(".hero-slide", box); if (f) f.classList.add("on"); }
  }
  function heroHtml(items, kick) {
    var pr = kick === "" ? promosNow() : [];
    var slides = pr.map(function (p, i) { return promoSlide(p, !i); }).join("") + items.map(function (it, j) { var i = j + pr.length;
      var bg = it.bg, isP = !bg;
      var meta = [];
      if (it.r) meta.push('<span class="mchip star">★ ' + it.r.toFixed(1) + "</span>");
      if (it.y) meta.push('<span class="mchip">' + it.y + "</span>");
      if (it.t === "s") meta.push('<span class="mchip">' + (it.ns > 1 ? it.ns + " Seasons" : it.eps === 1 ? "1 Episode" : it.eps + " Episodes") + "</span>");
      else if (it.len) meta.push('<span class="mchip">' + dur(it.len) + "</span>");
      (it.gen || []).slice(0, 2).forEach(function (g) { meta.push('<span class="mchip g">' + esc(g.t) + "</span>"); });
      if (!(it.gen || []).length && it.g[0]) meta.push('<span class="mchip g">' + esc(it.g[0]) + "</span>");
      var href = "#/title/" + it.t + "/" + (it.t === "s" ? it.k : it.ci);
      return '<div class="hero-slide' + (i ? "" : " on") + '" data-i="' + i + '">' +
        '<div class="hero-bg' + (isP ? " poster" : "") + '" style="background-image:url(\'' + esc(bg || it.poster) + '\')"></div>' +
        (isP && it.poster ? '<div class="hero-poster" style="background-image:url(\'' + esc(it.poster) + '\')"></div>' : "") +
        '<div class="hero-copy"><div class="kicker">' + esc(kick || (it.t === "m" ? "Movie" : "Series")) + (it.net ? ' <span class="net">· ' + esc(it.net) + "</span>" : "") + "</div>" +
        titleHtml(it, "hero-title") +
        '<div class="hero-meta">' + meta.join("") + "</div>" +
        '<div class="hero-sum" data-sum="' + it.id + '"></div>' +
        '<div class="btns"><button class="btn pri" data-play="' + it.id + '">' + ICON.play + "Play</button>" +
        '<a class="btn sec" href="' + href + '">' + ICON.info + "More Info</a></div></div></div>";
    }).join("");
    var all = pr.concat(items), n = all.length;
    var dots = n > 1 ? '<div class="hero-dots" role="tablist" aria-label="Featured">' + all.map(function (_, i) { return '<button type="button" tabindex="-1" role="tab" class="hnav' + (i ? "" : " on") + '" data-hdot="' + i + '" aria-selected="' + (i ? "false" : "true") + '" aria-label="Slide ' + (i + 1) + " of " + n + '"><i></i></button>'; }).join("") + "</div>" +
      '<button type="button" tabindex="-1" class="hnav harr prev" data-hstep="-1" aria-label="Previous">' + ICON.chev + '</button><button type="button" tabindex="-1" class="hnav harr next" data-hstep="1" aria-label="Next">' + ICON.chev + "</button>" : "";
    return '<section class="hero" id="hero"><div class="hero-norm' + (n > 1 ? " swipe" : "") + '">' + slides + dots + '</div><div class="hero-live" id="hero-live" hidden></div></section>';
  }
  /* Billboard carousel. Auto-rotates every 7 s (crossfade). Touch / pen / mouse: the slide follows the finger
     (pointer events; only mostly-horizontal drags are taken, touch-action: pan-y keeps vertical page scroll native)
     and springs to the next / previous slide past 30% of the width or on a flick, else back. Loops at both ends.
     Dots and hover arrows jump; arrow keys / D-pad change slides from the hero. Rotation pauses while touching and
     for 8 s after any manual change. Reduced motion: no drag motion, the slide switches instantly on release. */
  var HERO = null;
  function heroStart() {
    clearTimeout(heroTimer); HERO = null;
    var h = $("#hero"); if (!h) return;
    var norm = $(".hero-norm", h), sl = $$(".hero-slide", norm), dots = $$(".hero-dots button", norm), n = sl.length, i = 0, drag = null, fin = null, swallow = 0, L = [];
    for (var q = 0; q < n; q++) if (sl[q].classList.contains("on")) i = q;
    fillSum(sl[i]);
    if (n < 2) return;
    if (norm._off) norm._off();   /* restarted after a live event ended: drop the old gesture listeners */
    function on(t, f, c) { norm.addEventListener(t, f, c); L.push([t, f, c]); }
    norm._off = function () { L.forEach(function (x) { norm.removeEventListener(x[0], x[1], x[2]); }); L = []; };
    var ROT = 7000, HOLD = 8000, DUR = 440;
    var RM = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
    var CAN = !!(W.CSS && CSS.supports && CSS.supports("translate", "1px 0"));
    function still() { return !CAN || !!(RM && RM.matches) || H.classList.contains("lite"); }
    function wrap(j) { return ((j % n) + n) % n; }
    function width() { return h.clientWidth || W.innerWidth; }
    function arm(ms, hold) { clearTimeout(heroTimer); h.classList.toggle("held", !!hold); heroTimer = setTimeout(tick, ms); }
    function tick() {
      if (!D.body.contains(h)) return;
      if (h.classList.contains("held")) return arm(ROT, false);  /* hold over: the dot starts filling again */
      if (D.hidden || drag || fin || h.classList.contains("on-air") || (IS_TV && h.contains(D.activeElement))) return arm(ROT, false);
      setOn(i + 1); arm(ROT, false);
    }
    function setOn(j) {
      var o = i; i = wrap(j); if (o === i) return;
      sl[o].classList.remove("on"); sl[i].classList.add("on");
      dots[o].classList.remove("on"); dots[o].setAttribute("aria-selected", "false");
      dots[i].classList.add("on"); dots[i].setAttribute("aria-selected", "true");
      fillSum(sl[i]);
      var ae = D.activeElement;   /* keep TV / keyboard focus on the same button of the new slide */
      if (ae && sl[o].contains(ae)) { var bs = $$(".btn", sl[o]), k = bs.indexOf(ae), nb = $$(".btn", sl[i])[k < 0 ? 0 : k]; if (nb) focusEl(nb, true); }
    }
    function pos(s, x) { s.style.setProperty("--dx", Math.round(x) + "px"); }
    function lift(s) { if (s.style.opacity !== "1") { s.style.transition = "none"; s.style.opacity = "1"; } }
    function reset(list) {  /* drop inline drag state without letting the 1 s opacity crossfade run */
      list.forEach(function (s) { s.classList.remove("anim"); s.style.transition = "none"; s.style.opacity = s === sl[i] ? "1" : "0"; s.style.removeProperty("--dx"); });
      void h.offsetWidth;
      list.forEach(function (s) { s.style.opacity = ""; s.style.transition = ""; });
    }
    function touched() { return sl.filter(function (s) { return s.style.opacity || s.style.getPropertyValue("--dx"); }); }
    function follow(dx) {
      var w = width(), nb = sl[wrap(i + (dx < 0 ? 1 : -1))];
      sl.forEach(function (s) { if (s !== sl[i] && s !== nb && s.style.opacity) { s.style.opacity = "0"; s.style.removeProperty("--dx"); } });
      lift(sl[i]); pos(sl[i], dx);
      if (nb !== sl[i]) { lift(nb); pos(nb, dx + (dx < 0 ? w : -w)); }
    }
    /* animate to slide j, coming in from the side `dir` (+1 = from the right); dir 0 = spring back */
    function go(j, dir, fromDrag) {
      finish();
      j = wrap(j);
      if (still() || (!dir && !fromDrag)) { reset(touched()); setOn(j); return; }
      var w = width(), cur = sl[i], nb = dir ? sl[j] : null;
      if (dir && j === i) { reset(touched()); return; }
      if (!fromDrag) { reset(touched()); lift(cur); pos(cur, 0); lift(nb); pos(nb, dir * w); void h.offsetWidth; }
      var moving = touched();
      moving.forEach(function (s) { s.classList.add("anim"); });
      if (dir) { pos(cur, -dir * w); pos(nb, 0); moving.forEach(function (s) { if (s !== cur && s !== nb) pos(s, s.style.getPropertyValue("--dx").charAt(0) === "-" ? -w : w); }); }
      else moving.forEach(function (s) { pos(s, s === cur ? 0 : (parseFloat(s.style.getPropertyValue("--dx")) < 0 ? -w : w)); });
      var t = setTimeout(function () { finish(); }, DUR + 40);
      fin = function () { clearTimeout(t); fin = null; if (dir) setOn(j); reset(moving); };
    }
    function finish() { if (fin) fin(); }
    function manual(j, dir) { go(j, dir); arm(HOLD, true); }
    /* pointer gestures */
    on("pointerdown", function (e) {
      if ((e.pointerType === "mouse" && e.button !== 0) || h.classList.contains("on-air") || e.target.closest(".hnav")) return;
      finish();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, lock: 0, pts: [[e.timeStamp, e.clientX]], mouse: e.pointerType === "mouse" };
      clearTimeout(heroTimer); h.classList.add("held");
    });
    on("pointermove", function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) { drag.lock = 1; h.classList.add("dragging"); try { norm.setPointerCapture(e.pointerId); } catch (x) {} }
        else { drag.lock = -1; return; }  /* vertical: the browser scrolls the page */
      }
      if (drag.lock !== 1) return;
      if (e.cancelable) e.preventDefault();
      drag.dx = dx; drag.pts.push([e.timeStamp, e.clientX]); if (drag.pts.length > 8) drag.pts.shift();
      if (!still()) follow(dx);
    });
    function up(e, cancel) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag; drag = null; h.classList.remove("dragging");
      try { norm.releasePointerCapture(e.pointerId); } catch (x) {}
      arm(HOLD, true);
      if (d.lock !== 1) return;
      swallow = Date.now();   /* a drag that started on a button or link must not click it */
      var w = width(), last = d.pts[d.pts.length - 1], p0 = d.pts[0];
      for (var k = d.pts.length - 1; k >= 0; k--) { if (last[0] - d.pts[k][0] > 100) break; p0 = d.pts[k]; }
      var v = (last[1] - p0[1]) / Math.max(16, last[0] - p0[0]), dx = d.dx, dir = 0;  /* v in px/ms */
      if (!cancel) {
        if (Math.abs(v) > 0.3 && Math.abs(dx) > 16) dir = v < 0 ? 1 : -1;
        else if (Math.abs(dx) > w * 0.3) dir = dx < 0 ? 1 : -1;
        if (dir && (dx < 0 ? 1 : -1) !== dir) dir = 0;   /* flicked back against the drag */
      }
      go(dir ? i + dir : i, dir, !still());
    }
    on("pointerup", function (e) { up(e, false); });
    on("pointercancel", function (e) { up(e, true); });
    on("click", function (e) {
      if (Date.now() - swallow < 450) { e.preventDefault(); e.stopPropagation(); return; }
      var b = e.target.closest(".hnav"); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      if (b.hasAttribute("data-hdot")) { var j = +b.getAttribute("data-hdot"); if (j !== i) manual(j, j > i ? 1 : -1); else arm(HOLD, true); }
      else { var st = +b.getAttribute("data-hstep"); manual(i + st, st); }
    }, true);
    on("dragstart", function (e) { e.preventDefault(); });
    HERO = {
      /* arrow keys / D-pad: from the hero's edge buttons (TV focus) or with nothing focused while the hero is on screen */
      key: function (k) {
        if (!D.body.contains(h) || h.classList.contains("on-air")) return false;
        var ae = D.activeElement, st = k === "left" ? -1 : 1;
        if (ae && sl[i].contains(ae)) {
          var bs = $$(".btn", sl[i]), at = bs.indexOf(ae);
          if (!(st < 0 ? at === 0 : at === bs.length - 1)) return false;
        } else if (ae && ae !== D.body && !(ae.closest && ae.closest(".hero-norm"))) return false;
        else if (h.getBoundingClientRect().bottom < W.innerHeight * 0.45) return false;
        manual(i + st, st); return true;
      }
    };
    arm(ROT, false);
  }
  function fillSum(slide) {
    var el = slide && $("[data-sum]", slide); if (!el || el.textContent) return;
    var it = S.all[el.getAttribute("data-sum")]; if (!it) return;
    synopsis(it).then(function (t) { el.textContent = t || ""; });
  }
  var SYN = {};
  function synopsis(it) {
    if (SYN[it.id]) return SYN[it.id];
    var p;
    if (it.t === "s") p = series(it.k).then(function (s) { var d = clean(s.d); if (d || !it.tvm) return d; return J("https://api.tvmaze.com/shows/" + it.tvm).then(function (x) { return clean(String(x.summary || "").replace(/<[^>]+>/g, "")); }); });
    else if (it.wt) p = J("https://en.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(it.wt.replace(/ /g, "_"))).then(function (j) { return j.extract || ""; });
    else p = Promise.resolve("");
    SYN[it.id] = p.then(clean)["catch"](function () { return ""; });
    return SYN[it.id];
  }

  /* ---------- views ---------- */
  var V = $("#view");
  function setView(html, cls) {
    clearTimeout(heroTimer); HERO = null;
    V.innerHTML = '<div class="view v-' + (cls || "x") + '">' + html + "</div>";
    H.classList.toggle("v5-live", cls === "live");   /* x/guide.css: solid top bar over the guide */
    W.scrollTo(0, 0);
    heroStart();
    revealRails();
    X.emit("p5:view", { cls: cls || "x" });
    if (IS_TV && !NAV.back) setTimeout(function () { if (LAYERS.length) return; var f = $(".view .btn, .view .chip, .view .card, .view .grow, .view .hub, .view .set5-r, .view .th5-t, .view [data-tvf]"); if (f) focusEl(f, true); }, 60);
  }
  /* staggered rail entrance (first ~8 cards of each rail), driven by IntersectionObserver */
  var RIO = null;
  function revealRails() {
    var rs = $$(".view .rail");
    if (!("IntersectionObserver" in W) || H.classList.contains("lite")) { rs.forEach(function (r) { r.classList.add("in"); }); return; }
    if (RIO) RIO.disconnect();
    RIO = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); RIO.unobserve(e.target); } }); }, { rootMargin: "0px 0px -6% 0px" });
    rs.forEach(function (r, i) { $$(".row > *", r).slice(0, 8).forEach(function (c, j) { c.style.setProperty("--i", j); }); r.classList.add("rv"); RIO.observe(r); });
  }
  function skeleton() {
    var r = ""; for (var i = 0; i < 3; i++) { r += '<div class="sk sk-line"></div><div class="row">'; for (var j = 0; j < 8; j++) r += '<div class="card sk"></div>'; r += "</div>"; }
    V.innerHTML = '<div class="sk sk-hero"></div><div class="rails">' + r + "</div>";
  }
  function cwRail() {
    var r = resumes(), keys = Object.keys(r).sort(function (a, b) { return r[b].t - r[a].t; });
    if (!keys.length) return "";
    var html = keys.slice(0, 16).map(function (ci) {
      var e = r[ci], it = e.k === "s" ? S.all["s" + e.ref] : S.all["m" + ci];
      if (!it) return "";
      var pct = e.d ? Math.min(100, e.p / e.d * 100) : 0;
      return '<button class="card" data-resume="' + ci + '" aria-label="Resume ' + esc(it.n) + '">' + (it.poster ? '<img loading="lazy" alt="" src="' + esc(it.poster) + '">' : tcard(it)) +
        '<div class="cap">' + esc(e.su || it.n) + '</div><div class="prog"><i style="width:' + pct.toFixed(1) + '%"></i></div></button>';
    }).join("");
    return rail("Continue Watching", html);
  }
  function listRail() { var l = myList().map(function (id) { return S.all[id]; }).filter(Boolean); return l.length ? rail("My List", posters(l)) : ""; }
  function genRail(ty, id, title) {
    var g = S.gen[ty].filter(function (x) { return x.id === id; })[0];
    return g ? rail(title || g.t, posters(withPosters(g.items).concat(g.items.filter(function (x) { return !x.poster; })).slice(0, 24)), "#/genre/" + ty + "/" + id) : "";
  }
  function decadeRail(ty) {
    var html = S.tax.decades.map(function (d) {
      var list = (ty === "tv" ? S.shows : S.movies).filter(function (it) { return it.y >= d && it.y < d + 10; });
      if (list.length < 6) return "";
      var p = withPosters(list.sort(byPop)).slice(0, 3);
      return '<a class="card land" href="#/decade/' + ty + "/" + d + '" aria-label="The ' + d + 's"><div class="tcard" style="--tc:linear-gradient(135deg,var(--card-2),var(--bg-2))">' +
        '<div style="position:absolute;inset:0;display:flex;justify-content:flex-end;gap:6px;padding:10px;opacity:.55">' + p.map(function (x) { return '<img loading="lazy" alt="" src="' + esc(x.poster) + '" style="height:100%;aspect-ratio:2/3;border-radius:8px;object-fit:cover;opacity:1">'; }).join("") + "</div>" +
        '<b style="font-size:clamp(26px,2.6vw,40px)">' + (d % 100 === 0 && d >= 2000 ? d : "'" + String(d).slice(2)) + "s</b><small>" + list.length + " titles</small></div></a>";
    }).join("");
    return rail("Browse by Decade", html);
  }
  function chipsGenres(ty) {
    return '<div class="chips">' + S.gen[ty].map(function (g) { return '<a class="chip" href="#/genre/' + ty + "/" + g.id + '">' + esc(g.t) + "</a>"; }).join("") + "</div>";
  }
  function heroPick(list, n, seed) {
    var c = list.filter(function (it) { return it.bg && (it.t !== "s" || it.ft || it.r >= 7.4) && (KIDS || !it.kidt); }).slice(0, 30);
    if (c.length < (n || 5)) c = c.concat(list.filter(function (it) { return it.bg && c.indexOf(it) < 0; })).slice(0, 30);
    var pick = seeded(c, seed || DAY).slice(0, n || 5);
    return pick.length ? pick : withPosters(list).slice(0, n || 5);
  }
  function liveRail() {
    return '<section class="rail" id="live-rail"><div class="rail-h"><h2><span class="live" style="vertical-align:4px;margin-right:8px">LIVE</span>On Now</h2><a href="#/live">Full guide ' + ICON.chev + '</a></div><div class="row" id="live-row">' +
      new Array(7).join('<div class="lcard sk" style="height:220px"></div>') + "</div></section>";
  }
  var LIVE_PICKS = ["nbc", "fox", "cbs", "abc", "hbo", "cn", "classicnick", "mtv", "comedycentral", "wwf", "fx", "tnt", "spike", "lifetime", "ae", "usa", "disneyxd", "cw"];
  function fillLiveRail() {
    var row = $("#live-row"); if (!row) return;
    guideData(now()).then(function () {
      var t = now();
      var html = LIVE_PICKS.map(function (id) {
        var c = S.chById[id]; if (!c) return "";
        var p = progAt(id, t);
        var pct = p && p.s ? Math.min(100, (t - p.s) / (p.e - p.s) * 100) : 0;
        return '<button class="lcard" data-ch="' + c.id + '" aria-label="Watch ' + esc(c.name) + ' live"><div class="lt"><span class="live">LIVE</span>' + (c.logo ? '<img alt="" loading="lazy" src="' + esc(c.logo) + '">' : "<b>" + esc(c.name) + "</b>") +
          '</div><div class="lb"><b>' + esc(p ? p.ti : c.name) + "</b><small>" + c.n + " · " + esc(c.name) + (p && p.e ? " · until " + clock(p.e) : "") + "</small>" + (p && p.s ? '<div class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>' : "") + "</div></button>";
      }).join("");
      if (D.body.contains(row)) row.innerHTML = html;
    })["catch"](function () { var r = $("#live-rail"); if (r) r.remove(); });
  }

  function viewHome() {
    var heroItems = uniq(heroPick(S.shows.slice().sort(byPop).slice(0, 60), 3, DAY).concat(heroPick(withPosters(S.movies).slice(0, 40), 2, DAY + 7)));
    var trendShows = S.shows.filter(function (it) { return it.ft; }).sort(function (a, b) { return a.ft - b.ft; });
    var popMovies = seeded(withPosters(S.movies).slice(0, 120), DAY).slice(0, 24);
    var newOn = withPosters(S.shows.concat(S.movies)).sort(byNew).slice(0, 24);
    var kids = withPosters(S.shows.concat(S.movies).filter(function (it) { return it.kidt; })).sort(byPop);
    var classics = withPosters(S.shows.concat(S.movies).filter(function (it) { return it.y && it.y < 1980; })).sort(byPop);
    var html = heroHtml(heroItems, "") + '<div class="rails">' +
      cwRail() +
      rail("Featured on Cable", featPick().map(feat).join(""), "", "feat-rail") +
      rail("Top 10 Shows on Cable", trendShows.slice(0, 10).map(top10).join(""), "", "top10-rail") +
      liveRail() +
      rail("Hubs", S.hubs.slice(0, 16).map(hubTile).join(""), "#/hubs") +
      rail("Popular Movies", posters(popMovies), "#/movies") +
      rail("New on Cable", posters(newOn)) +
      listRail() +
      rail("Trending Shows", posters(withPosters(trendShows.slice(10)).concat(withPosters(S.shows).slice(0, 10))), "#/tv") +
      genRail("tv", "comedy", "Comedy Series") +
      genRail("movies", "action", "Action Movies") +
      genRail("tv", "crime", "Crime & Mystery") +
      rail("Kids & Family", posters(kids)) +
      genRail("tv", "reality") +
      genRail("movies", "horror", "Horror Movies") +
      genRail("tv", "wrestling") +
      rail("Classics", posters(classics)) +
      genRail("tv", "animation") +
      genRail("movies", "comedy", "Comedy Movies") +
      "</div>";
    setView(html, "home");
    fillLiveRail();
    liveHeroStart();
  }
  function featPick() {
    var hi = {}; $$("#hero [data-sum]").forEach(function (e) { hi[e.getAttribute("data-sum")] = 1; });
    var l = S.shows.filter(function (it) { return it.bg && (KIDS || !it.kidt) && !hi[it.id] && (it.ft || it.r >= 7.6); }).sort(byPop).slice(0, 40);
    return seeded(l, DAY + 3).slice(0, 12);
  }
  function viewType(ty) {
    var list = ty === "tv" ? S.shows : S.movies;
    var sorted = list.slice().sort(byPop);
    var heroItems = ty === "tv" ? heroPick(sorted.slice(0, 80), 5, DAY + 3) : heroPick(withPosters(sorted).slice(0, 60), 5, DAY + 5);
    var html = heroHtml(heroItems, ty === "tv" ? "Series" : "Movie") + '<div class="rails">' + chipsGenres(ty);
    if (ty === "tv") {
      var trend = S.shows.filter(function (it) { return it.ft; }).sort(function (a, b) { return a.ft - b.ft; });
      html += rail("Top 10 Shows on Cable", trend.slice(0, 10).map(top10).join("")) + rail("Trending Now", posters(withPosters(trend.slice(10))));
    } else {
      html += rail("Popular Movies", posters(seeded(withPosters(sorted).slice(0, 120), DAY).slice(0, 24)));
    }
    html += rail("New on Cable", posters(withPosters(list).sort(byNew).slice(0, 24)));
    html += rail("Hubs", S.hubs.filter(function (h) { return h.items.some(function (it) { return it.t === (ty === "tv" ? "s" : "m"); }); }).map(hubTile).join(""), "#/hubs");
    S.gen[ty].forEach(function (g, i) {
      html += genRail(ty, g.id);
      if (i === 3) html += decadeRail(ty);
    });
    html += "</div>";
    setView(html, ty);
  }
  function viewHubs() {
    setView('<div class="page"><div class="page-h"><h1>Hubs</h1><p>Every network and brand on Cable, in one place.</p></div><div class="hubgrid">' + S.hubs.map(hubTile).join("") + "</div></div>", "hubs");
  }
  function viewHub(id) {
    var h = S.hubs.filter(function (x) { return x.id === id; })[0];
    if (!h) return viewHubs();
    var bgIt = h.items.filter(function (it) { return it.bg; })[0] || h.items.filter(function (it) { return it.poster; })[0];
    var sh = h.items.filter(function (it) { return it.t === "s"; }), mv = h.items.filter(function (it) { return it.t === "m"; });
    var html = '<section class="hubhero" style="--c1:' + h.c[0] + ";--c2:" + h.c[1] + '">' + (bgIt ? '<div class="bgx" style="background-image:url(\'' + esc(bgIt.bg || bgIt.poster) + "')" + (bgIt.bg ? "" : ";filter:blur(30px);transform:scale(1.2)") + '"></div>' : "") +
      '<div class="wash"></div><div class="in">' + (h.mono ? '<img class="hl" alt="' + esc(h.t) + '" src="' + h.mono + '">' : '<h1 class="hn">' + esc(h.t) + "</h1>") +
      "<p>" + esc(h.tag) + " " + (sh.length ? sh.length + " series" : "") + (sh.length && mv.length ? " · " : "") + (mv.length ? mv.length + " movies" : "") + "</p>" +
      '<div class="btns">' + (h.items[0] ? '<button class="btn pri" data-play="' + h.items[0].id + '">' + ICON.play + "Play " + esc(h.items[0].n) + "</button>" : "") +
      (h.ch ? '<button class="btn sec" data-ch="' + h.ch + '"><span class="live">LIVE</span>Watch ' + esc(S.chById[h.ch].name) + "</button>" : "") + "</div></div></section>";
    html += '<div class="rails" style="margin-top:0">';
    html += rail("Popular on " + h.t, posters(withPosters(h.items).slice(0, 20)));
    if (sh.length && mv.length) { html += rail("Series", posters(sh)) + rail("Movies", posters(mv)); }
    if (h.nets.length > 1) h.nets.forEach(function (n) { var l = h.items.filter(function (it) { return it.net === n; }); if (l.length >= 3) html += rail(n, posters(l)); });
    var gs = {};
    h.items.forEach(function (it) { (it.gen || []).forEach(function (g) { var k = g.t; (gs[k] = gs[k] || []).push(it); }); });
    Object.keys(gs).sort(function (a, b) { return gs[b].length - gs[a].length; }).slice(0, 6).forEach(function (k) { if (gs[k].length >= 4 && gs[k].length < h.items.length) html += rail(k, posters(gs[k])); });
    html += rail("New on " + h.t, posters(h.items.slice().sort(byNew).slice(0, 20)));
    html += '<section class="rail"><div class="rail-h"><h2>All of ' + esc(h.t) + ' <span class="count">' + h.items.length + '</span></h2></div><div class="grid">' + h.items.slice().sort(function (a, b) { return a.n.localeCompare(b.n); }).map(function (it) { return poster(it); }).join("") + "</div></section>";
    html += "</div>";
    setView(html, "hub");
  }
  function gridPage(title, sub, items, ty, extraChips) {
    var sort = (location.hash.match(/[?&]sort=(\w+)/) || [])[1] || "pop";
    var l = items.slice();
    if (sort === "new") l.sort(byNew); else if (sort === "az") l.sort(function (a, b) { return a.n.localeCompare(b.n); }); else if (sort === "year") l.sort(function (a, b) { return (b.y || 0) - (a.y || 0); }); else l.sort(byPop);
    var base = location.hash.split("?")[0];
    var sc = [["pop", "Popular"], ["new", "Newest on Cable"], ["year", "Release year"], ["az", "A–Z"]].map(function (s) { return '<a class="chip' + (s[0] === sort ? " on" : "") + '" href="' + base + "?sort=" + s[0] + '">' + s[1] + "</a>"; }).join("");
    setView('<div class="page"><div class="page-h"><div><h1>' + esc(title) + '</h1><p>' + esc(sub) + ' <span class="count">· ' + l.length + " titles</span></p></div></div>" + (extraChips || "") + '<div class="chips">' + sc + '</div><div class="grid">' + l.map(function (it) { return poster(it); }).join("") + "</div></div>", "grid");
  }
  function viewGenre(ty, id) {
    var g = S.gen[ty].filter(function (x) { return x.id === id; })[0];
    if (!g) return viewType(ty);
    var chips = '<div class="chips">' + S.gen[ty].map(function (x) { return '<a class="chip' + (x.id === id ? " on" : "") + '" href="#/genre/' + ty + "/" + x.id + '">' + esc(x.t) + "</a>"; }).join("") + "</div>";
    gridPage(g.t, ty === "tv" ? "TV Shows" : "Movies", g.items, ty, chips);
  }
  function viewDecade(ty, d) {
    d = +d;
    var l = (ty === "tv" ? S.shows : S.movies).filter(function (it) { return it.y >= d && it.y < d + 10; });
    gridPage("The " + d + "s", ty === "tv" ? "TV Shows" : "Movies", l, ty);
  }

  /* ---------- title page ---------- */
  function viewTitle(t, ref) {
    var it = S.all[t + ref];
    if (!it) { setView('<div class="page"><div class="page-h"><h1>Not found</h1><p>This title isn’t on Cable right now.</p></div></div>'); return; }
    var bg = it.bg || it.poster || "";
    var meta = [];
    if (it.r) meta.push('<span class="pill star">★ ' + it.r.toFixed(1) + "</span>");
    if (it.y) meta.push("<span>" + it.y + "</span>");
    if (it.t === "s") meta.push("<span>" + (it.ns > 1 ? it.ns + " Seasons · " : it.ns === 1 && it.eps <= 30 ? "1 Season · " : "") + it.eps + (it.eps === 1 ? " Episode" : " Episodes") + "</span>");
    else if (it.len) meta.push("<span>" + dur(it.len) + "</span>");
    if (it.kidt) meta.push('<span class="pill">Kids</span>');
    if (it.net) meta.push("<span>" + esc(it.net) + "</span>");
    var gens = (it.gen || []).map(function (g) { return '<a href="#/genre/' + g.ty + "/" + g.id + '">' + esc(g.t) + "</a>"; }).join("");
    var mh = S.hubs.filter(function (h) { return h.items.indexOf(it) >= 0; }), hub = mh.filter(function (h) { return h.nets.indexOf(it.net) >= 0; })[0] || mh[0];
    if (hub) gens = '<a href="#/hub/' + hub.id + '" style="background:var(--accent-grad);color:var(--on-accent);opacity:1;font-weight:700">' + esc(hub.t) + " Hub</a>" + gens;
    var inList = myList().indexOf(it.id) >= 0;
    /* no real backdrop: the poster becomes the art (sharp, framed) over an ambient wash sampled from it, never a full-screen smear */
    var bgHtml = it.bg ? '<div class="d-bg" style="background-image:url(\'' + esc(bg) + '\')"></div>' :
      '<div class="d-bg pz">' + (it.poster ? '<div class="d-amb" style="background-image:url(\'' + esc(it.poster) + '\')"></div><div class="d-pbig" style="background-image:url(\'' + esc(it.poster) + '\')"></div>' : '<div class="d-amb wash"></div>') + "</div>";
    var html = '<div class="detail' + (it.bg ? "" : " nobg") + '">' + bgHtml + '<div class="d-in">' +
      '<div class="d-head"><div class="d-post">' + (it.poster ? '<img alt="" src="' + esc(it.poster) + '">' : tcard(it)) + "</div><div>" +
      '<div class="kicker">' + (it.t === "s" ? "Series" : "Movie") + "</div>" +
      titleHtml(it, "d-title") +
      '<div class="hero-meta">' + meta.join('<i class="sep"></i>') + "</div>" +
      '<p class="d-sum" id="d-sum"></p>' +
      '<div class="btns"><button class="btn pri" id="d-play" data-play="' + it.id + '">' + ICON.play + '<span>Play</span></button>' +
      '<button class="btn sec" id="d-list" data-list="' + it.id + '">' + (inList ? ICON.check : ICON.plus) + "My List</button></div>" +
      '<div class="d-gen">' + gens + "</div></div></div>" +
      (it.t === "s" ? '<div class="seasons" id="seasons"><div class="sk sk-line" style="margin:0 0 14px"></div></div>' : '<div id="cast"></div>') +
      "</div></div>";
    var more = uniq(((it.gen && it.gen[0]) ? it.gen[0].items : []).filter(function (x) { return x.id !== it.id && x.poster; })).slice(0, 20);
    if (more.length) html += '<div class="rails" style="position:relative;z-index:2;margin:0">' + rail("More Like This", posters(more)) + "</div>";
    setView(html, "title");
    watchTitleFit();
    synopsis(it).then(function (s) { var e = $("#d-sum"); if (s && !/[.!?"”)]$/.test(s)) s += "…"; if (e) { e.textContent = s || [it.y || "", (it.gen || []).map(function (g) { return g.t; }).join(", ")].filter(Boolean).join(" · "); sumMore(); fitTitle(); } });
    var r = resumes(), best = null;
    Object.keys(r).forEach(function (ci) { var e = r[ci]; if ((it.t === "s" && e.k === "s" && e.ref === it.k) || (it.t === "m" && +ci === it.ci)) if (!best || e.t > best.t) { best = e; best.ci = +ci; } });
    if (best) { var pb = $("#d-play span"); if (pb) pb.textContent = "Resume" + (it.t === "s" && best.su ? " " + best.su.split(":")[0] : ""); }
    if (it.t === "s") series(it.k).then(function (sd) { renderSeasons(it, sd, best); })["catch"](function () { var s = $("#seasons"); if (s) s.innerHTML = '<p class="count">Episodes are loading slowly. Try again in a moment.</p>'; });
    else J(RV + "odx/mc/" + (it.ci % 32) + ".json").then(function (mc) { var c = mc[it.ci]; var e = $("#cast"); if (c && e) e.innerHTML = '<p class="d-sum" style="margin-top:28px"><b style="color:var(--text)">Starring</b> ' + esc(c.slice(0, 8).join(", ")) + "</p>"; })["catch"](function () {});
  }
  /* TV title pages (2027-01-01): the action buttons must be fully on screen without scrolling. app.css sizes the header to the screen
     height; if the buttons still end below the fold (long titles, 2 button rows, Large text, overscan-trimmed WebViews) add .fit1..fit4
     one at a time (shorter synopsis, smaller title, tighter padding, slimmer buttons). Re-run as the synopsis / Record / Download arrive. */
  var FITN = 4;
  function fitTitle(reset) {
    if (!IS_TV || W.innerWidth <= 760) return;
    var d = $(".view .detail"), bs = d && $(".d-head .btns", d); if (!d || !bs) return;
    if (reset) for (var i = 1; i <= FITN; i++) d.classList.remove("fit" + i);
    if ($("#d-sum.open")) return;
    function low() { var m = 0; $$(".btn", bs).forEach(function (b) { if (b.hidden || !b.offsetParent) return; var r = b.getBoundingClientRect(); if (r.height) m = Math.max(m, r.bottom + W.scrollY); }); return m; }
    var lim = W.innerHeight - Math.max(14, W.innerHeight * .035), n = 0;
    while (n < FITN && d.classList.contains("fit" + (n + 1))) n++;
    while (low() > lim && n < FITN) { n++; d.classList.add("fit" + n); }
    sumMore();
    var a = D.activeElement; if (a && a !== D.body && a.closest && a.closest(".d-head")) focusEl(a, true);
  }
  X.fitTitle = fitTitle;
  function watchTitleFit() {
    if (!IS_TV) return;
    [0, 250, 900, 2500].forEach(function (t) { setTimeout(function () { fitTitle(); }, t); });
    var h = $(".view .d-head");
    if (h && W.ResizeObserver) { var ro = new ResizeObserver(function () { if (!D.body.contains(h)) return ro.disconnect(); clearTimeout(fitTitle.t); fitTitle.t = setTimeout(function () { fitTitle(); }, 60); }); ro.observe($(".btns", h) || h); }
  }
  W.addEventListener("resize", function () { clearTimeout(fitTitle.r); fitTitle.r = setTimeout(function () { fitTitle(true); }, 150); });
  /* synopsis clamps to a few lines; "More" opens it when it is actually cut off (re-checked on resize / fold) */
  function sumMore() {
    var e = $("#d-sum"); if (!e) return;
    var b = $("#d-more");
    if (!b) { b = D.createElement("button"); b.type = "button"; b.id = "d-more"; b.className = "d-more"; b.setAttribute("aria-controls", "d-sum");
      b.onclick = function () { var o = e.classList.toggle("open"); b.textContent = o ? "Less" : "More"; b.setAttribute("aria-expanded", o ? "true" : "false"); };
      e.parentNode.insertBefore(b, e.nextSibling); }
    var open = e.classList.contains("open");
    b.textContent = open ? "Less" : "More"; b.setAttribute("aria-expanded", open ? "true" : "false");
    b.hidden = !open && e.scrollHeight <= e.clientHeight + 2;
  }
  W.addEventListener("resize", function () { clearTimeout(sumMore.t); sumMore.t = setTimeout(sumMore, 120); });
  function renderSeasons(it, sd, best) {
    var box = $("#seasons"); if (!box) return;
    var eps = sd.e || [], bySeason = {};
    eps.forEach(function (e) { var s = e[1] || 0; (bySeason[s] = bySeason[s] || []).push(e); });
    var seasons = Object.keys(bySeason).map(Number).sort(function (a, b) { return (a || 999) - (b || 999); });
    var cur = best ? (eps.filter(function (e) { return e[0] === best.ci; })[0] || [0, seasons[0]])[1] : seasons[0];
    if (seasons.indexOf(cur) < 0) cur = seasons[0];
    var r = resumes(), thumb = it.xc || it.bg || it.poster || "", stills = {};
    if (it.tvm) epStills(it.tvm).then(function (m) { stills = m; $$(".ep[data-se]", box).forEach(function (el) { var u = m[el.getAttribute("data-se")]; if (u && !$(".et img", el)) { var t = $(".et", el); t.insertAdjacentHTML("afterbegin", '<img loading="lazy" decoding="async" alt="" src="' + esc(u) + '">'); t.classList.add("still"); } }); });
    function draw(s) {
      var list = bySeason[s] || [];
      box.innerHTML = (seasons.length > 1 ? '<div class="chips">' + seasons.map(function (x) { return '<button class="chip' + (x === s ? " on" : "") + '" data-season="' + x + '">' + (x ? "Season " + x : "Specials") + "</button>"; }).join("") + "</div>" : '<div class="rail-h" style="padding:0;margin-bottom:14px"><h2>Episodes</h2></div>') +
        '<div class="eps">' + list.map(function (e) {
          var rr = r[e[0]], pct = rr && rr.d ? Math.min(100, rr.p / rr.d * 100) : 0;
          var se = (e[1] || 0) + "x" + (e[2] || 0), still = stills[se] || (it.xe ? P5B + "art/e/" + it.xe + "/" + e[0] + ".jpg" : "");
          return '<button class="ep" data-ep="' + e[0] + '" data-show="' + it.k + '" data-se="' + se + '"><div class="et' + (still ? " still" : "") + '" style="background-image:url(\'' + esc(thumb) + '\')">' + (still ? '<img loading="lazy" decoding="async" alt="" src="' + esc(still) + '">' : "") + ICON.play + (pct ? '<div class="prog"><i style="width:' + pct + '%"></i></div>' : "") + "</div><div class=\"eb\">" +
            '<div class="en">' + (e[2] ? "EPISODE " + e[2] : "SPECIAL") + "</div><b>" + esc(e[3] || it.n) + "</b><small>" + (e[4] ? dur(e[4]) : "") + "</small></div></button>";
        }).join("") + "</div>";
    }
    draw(cur);
    box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-season]"); if (b) { draw(+b.getAttribute("data-season")); var f = $(".chip.on", box); if (f && IS_TV) f.focus(); } });
  }

  /* episode stills from TVmaze (one request per show, cached) */
  var STILL = {};
  function epStills(tvm) {
    if (!STILL[tvm]) STILL[tvm] = J("https://api.tvmaze.com/shows/" + tvm + "/episodes?specials=1").then(function (l) {
      var m = {}; (l || []).forEach(function (e) { if (e.image && (e.image.medium || e.image.original)) m[(e.season || 0) + "x" + (e.number || 0)] = e.image.original || e.image.medium; }); return m;
    })["catch"](function () { return {}; });
    return STILL[tvm];
  }

  /* ---------- search ---------- */
  function viewSearch() {
    setView('<div class="page"><div class="sbox"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="Shows, movies, networks, channels" autocomplete="off" data-f></div><div id="sres"></div></div>', "search");
    var q = $("#q"), out = $("#sres"), t = 0;
    function run() {
      var s = norm(q.value);
      if (s.length < 2) { out.innerHTML = rail("Browse Hubs", S.hubs.map(hubTile).join("")) + genRail("tv", "comedy") + genRail("movies", "action"); return; }
      var score = function (it) { var n = norm(it.n); return n === s ? 3 : n.indexOf(s) === 0 ? 2 : n.indexOf(s) >= 0 ? 1 : 0; };
      var res = S.shows.concat(S.movies).map(function (it) { return [score(it), it]; }).filter(function (x) { return x[0]; }).sort(function (a, b) { return b[0] - a[0] || byPop(a[1], b[1]); }).map(function (x) { return x[1]; });
      var hubs = S.hubs.filter(function (h) { return norm(h.t).indexOf(s) >= 0; });
      var chs = S.ch.filter(function (c) { return norm(c.name).indexOf(s) >= 0 || String(c.n) === q.value.trim(); }).slice(0, 12);
      out.innerHTML = (hubs.length ? rail("Hubs", hubs.map(hubTile).join("")) : "") +
        (chs.length ? rail("Live Channels", chs.map(function (c) { return '<button class="lcard" data-ch="' + c.id + '"><div class="lt">' + (c.logo ? '<img alt="" src="' + esc(c.logo) + '">' : "") + '</div><div class="lb"><b>' + esc(c.name) + "</b><small>Channel " + c.n + "</small></div></button>"; }).join("")) : "") +
        (res.length ? '<div class="rail-h"><h2>Titles <span class="count">' + res.length + '</span></h2></div><div class="grid">' + res.slice(0, 60).map(function (it) { return poster(it); }).join("") + "</div>" : '<p class="gempty">Nothing on Cable matches “' + esc(q.value) + "”.</p>");
    }
    var st0 = hstate(); if (st0 && st0.q) q.value = st0.q;
    q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(run, 120); setState({ q: q.value }); });
    run();
    if (!IS_TV && !NAV.back) setTimeout(function () { q.focus({ preventScroll: true }); }, 50);
  }
  function viewMe() {
    var cur = pfCur();
    setView('<div class="page"><div class="page-h"><div><h1>' + esc(cur.name) + '</h1><p>' + (cur.kids ? "Kids profile · " : "") + PF.list.length + " of " + PF_MAX + ' profiles on this device. My List and Continue Watching are kept per profile.</p></div></div>' +
      '<div class="btns" style="padding:0 var(--pad) 24px"><button class="btn pri" id="me-sw">Switch Profile</button><button class="btn sec" id="me-ed">Edit Profile</button><a class="btn sec" href="#/settings" id="me-set">Settings</a>' + X.meButtons.map(function (b) { return '<a class="btn sec" href="' + esc(b.href) + '">' + esc(b.label) + "</a>"; }).join("") + '</div>' +
      listRail() + cwRail() +
      '<section class="about" aria-label="About Cable" style="padding:28px var(--pad) 40px;text-align:center"><img src="' + P5B + 'brand/cable-is-able.png" alt="Cable is Able" width="1200" height="140" style="display:block;margin:0 auto 10px;width:min(420px,86%);height:auto"><p style="margin:0;opacity:.6;font-size:13px">Free TV, the way it used to be.</p></section>' + "</div>", "me");
    $("#me-sw").onclick = function () { openPicker({}); };
    $("#me-ed").onclick = function () { editGuard(pfCur()); };
  }
  /* 2026-12-31: Settings > Profiles (the old app's Settings had Switch / Manage profiles; Prism kept them only on the profile page) */
  X.settings.push({ id: "profiles", title: "Profiles", order: 6, rows: function () {
    var cur = pfCur();
    return [{ label: "Switch Profile", sub: "Watching as " + cur.name + (cur.kids ? " (Kids)" : ""), value: PF.list.length + " of " + PF_MAX, id: "set-pfsw", act: function () { openPicker({}); } },
      { label: "Edit Profile", sub: "Name, picture, Kids and PIN lock for " + cur.name, id: "set-pfed", act: function () { editGuard(pfCur()); } }];
  } });


  /* ---------- live guide ---------- */
  var GD = { soon: {}, epg: {} };
  function hourFile(h) { if (!GD.soon[h]) GD.soon[h] = J(RV + "od3/soon/" + h + ".json").then(function (j) { return j.c || {}; })["catch"](function () { return {}; }); return GD.soon[h]; }
  function epgFile(b) { if (!GD.epg[b]) GD.epg[b] = J(DATA + "epg/" + b + ".json").then(function (j) { return j.p || {}; })["catch"](function () { return {}; }); return GD.epg[b]; }
  var GLOADED = {};
  function guideData(t) {
    var h = Math.floor(t / 3600) * 3600, b = Math.floor(t / 21600) * 21600;
    var hs = [h - 3600, h, h + 3600, h + 7200], bs = [b - 21600, b, b + 21600];
    return Promise.all(hs.map(hourFile).concat(bs.map(epgFile))).then(function (all) { return schedReady().then(function () { return all; }); }).then(function (all) {
      var map = {};
      all.forEach(function (c, i) {
        Object.keys(c).forEach(function (id) {
          var l = map[id] = map[id] || [];
          c[id].forEach(function (p) { var soon = i < hs.length; l.push({ s: p[0], e: p[1], ti: ctitle(p[2]), sub: soon ? (typeof p[6] === "string" ? p[6] : "") : (p[3] || ""), de: soon ? (typeof p[5] === "string" ? p[5] : "") : (typeof p[4] === "string" ? p[4] : ""), ad: soon && (p[2] === "Up Next" || /\/ads\//.test(p[3] || "")) }); });
        });
      });
      Object.keys(map).forEach(function (id) {
        var l = map[id].filter(function (p) { return !p.ad && p.e > p.s; }).sort(function (a, b) { return a.s - b.s; }), o = [];
        l.forEach(function (p) { var q = o[o.length - 1]; if (!q || p.s >= q.e - 1) o.push(p); else if (Math.abs(p.s - q.s) < 120) { if (!q.sub && p.sub) q.sub = p.sub; if (!q.de && p.de) q.de = p.de; } });   /* same airing in the hour file and the EPG: keep the EPG's episode name + description */
        GLOADED[id] = o;
      });
      for (var gi = 0; gi < X.guideFix.length; gi++) { try { X.guideFix[gi](GLOADED); } catch (e) {} }   /* x/mfp.js */
      return GLOADED;
    });
  }
  function progAt(id, t) { var l = GLOADED[id]; if (!l) return null; for (var i = 0; i < l.length; i++) if (l[i].s <= t && t < l[i].e) return l[i]; return null; }
  function progAfter(id, t) { var l = GLOADED[id]; if (!l) return null; for (var i = 0; i < l.length; i++) if (l[i].s >= t) return l[i]; return null; }
  var GCAT = [["all", "All"], ["news", "News"], ["sports", "Sports"], ["movies", "Movies"], ["comedy", "Comedy"], ["kids", "Kids"], ["reality", "Reality"], ["crime", "Crime"], ["classic", "Classic TV"], ["docs", "Docs"], ["wrestling", "Wrestling"], ["music", "Music"], ["radio", "Radio"], ["spanish", "Español"]];
  var guideTimer = 0;
  function viewLive() {
    var q = location.hash.split("?")[1] || "", cat = (q.match(/cat=(\w+)/) || [])[1] || "all", at = +((q.match(/at=(\d+)/) || [])[1] || 0);
    var t0 = now(), slot = Math.floor(t0 / 1800) * 1800;
    var times = '<button class="chip now' + (at ? "" : " on") + '" data-at="0">Now</button>';
    for (var i = 1; i <= 8; i++) { var ts = slot + i * 1800; times += '<button class="chip' + (at === ts ? " on" : "") + '" data-at="' + ts + '">' + clock(ts).replace(":00", "") + "</button>"; }
    var html = '<div class="page" style="padding-bottom:0"><div class="page-h"><h1>Live TV</h1></div>' +
      '<div class="guide-top"><div class="chips">' + (favChannels().length ? [GCAT[0], ["fav", "★ Favorites"]].concat(GCAT.slice(1)) : GCAT).concat(X.guideCats.map(function (g) { return [g.id, g.label]; })).map(function (c) { return '<button class="chip' + (c[0] === cat ? " on" : "") + '" data-cat="' + c[0] + '">' + c[1] + "</button>"; }).join("") + "</div>" +
      '<div class="timebar"><span class="gclock" id="gclock">' + clock(t0) + "</span>" + times + "</div></div>" +
      '<div class="grows" id="grows">' + new Array(10).join('<div class="grow"><div class="gch"><span class="sk" style="width:50px;height:22px;border-radius:6px"></span></div><div class="gnow"><div class="sk" style="height:18px;width:60%;border-radius:6px"></div></div><div class="gnext"></div></div>') + "</div></div>";
    setView(html, "live");
    var fv = favChannels();
    var xc = X.guideCats.filter(function (g) { return g.id === cat; })[0];   /* module chips (x/smartdial.js "My Locals") */
    var list = xc ? xc.ids().map(function (id) { return S.chById[id]; }).filter(Boolean) : cat === "fav" ? fv.map(function (id) { return S.chById[id]; }) : S.ch.filter(function (c) { return cat === "all" || (c.cat || []).indexOf(cat) >= 0; });
    var T = at || t0;
    guideData(T).then(function () { drawGuide(list, T, !at); });
    clearInterval(guideTimer);
    guideTimer = setInterval(function () {
      if (!$("#grows")) return clearInterval(guideTimer);
      var c = $("#gclock"); if (c) c.textContent = clock(now());
      if (!at) guideData(now()).then(function () { updateBars(now()); });
    }, 30000);
  }
  /* 2026-12-31 guide details: split "Show S3 E8: Episode" / "Show - S02E01 Episode" / "Show: Season 1, Episode 11" into the show
     title and an episode line; EPG rows bring their own episode name (p.sub) and description (p.de). */
  function gSplit(ti) {
    var t = String(ti || ""), m, ep = "";
    if ((m = t.match(/^(.+?)[\s:,\-–]+S(\d{1,2})\s*E(\d{1,3})\b[\s:\-–.]*(.*)$/i)) || (m = t.match(/^(.+?)[\s:,\-–]+Season\s*(\d{1,2}),?\s*Episode\s*(\d{1,3})\b[\s:\-–.]*(.*)$/i))) {
      t = m[1].replace(/[\s:\-–]+$/, ""); ep = "S" + (+m[2]) + " E" + (+m[3]) + (m[4] ? " \u00b7 " + m[4] : "");
      var k = t.split(/\s+-\s+/), nz = function (x) { return x.toLowerCase().replace(/[^a-z0-9]/g, ""); };
      if (k.length === 2 && nz(k[1]) && nz(k[0]).indexOf(nz(k[1])) === 0) t = k[0];
    }
    return { t: t || String(ti || ""), ep: ep };
  }
  function gRange(s, e) { var a = clock(s), b = clock(e), ma = a.slice(-2), mb = b.slice(-2); return (ma === mb && /[AP]M$/.test(ma) ? a.slice(0, -3) : a) + " \u2013 " + b; }
  function gLeft(p, t) { var m = Math.max(1, Math.ceil((p.e - t) / 60)); return (m >= 60 ? Math.floor(m / 60) + " hr" + (m % 60 ? " " + m % 60 + " min" : "") : m + " min") + " left"; }
  function gEp(p, sp) { var x = sp.ep; if (p.sub && (!x || x.toLowerCase().indexOf(p.sub.toLowerCase()) < 0)) x = x ? x + " \u00b7 " + p.sub : p.sub; return x; }
  function drawGuide(list, T, live) {
    var box = $("#grows"); if (!box) return;
    if (!list.length) { box.innerHTML = '<p class="gempty">No channels in this category.</p>'; return; }
    var fvs = favChannels();   /* small star after the channel number on favorite channels (x/favs.js adds / removes them) */
    box.innerHTML = list.map(function (c) {
      var p = progAt(c.id, T), nx = p ? progAfter(c.id, p.e - 1) : progAfter(c.id, T);
      if (nx && p && nx.s < p.e - 1) nx = null;
      var lk = X.chLock && X.chLock(c); if (lk) { p = null; nx = null; }   /* locked channel (x/plus.js): name + "Locked", no programs */
      var sp = p ? gSplit(p.ti) : { t: c.k === "hls" ? c.name + " Live" : c.name, ep: "" }, ep = p ? gEp(p, sp) : "";
      var nowT = sp.t, tm = lk ? "Locked" : p ? gRange(p.s, p.e) : (c.tag || "").replace(/^Live:\s*/, "");
      var on = p && live && p.s <= T && T < p.e, pct = on ? Math.max(0, Math.min(100, (T - p.s) / (p.e - p.s) * 100)) : 0;
      var ns = nx ? gSplit(nx.ti) : null, nep = nx ? gEp(nx, ns) : "";
      return '<button class="grow" data-ch="' + c.id + '" aria-label="Channel ' + c.n + " " + esc(c.name) + ", " + (live ? "now " : "at " + clock(T) + " ") + esc(nowT) + (ep ? ", " + esc(ep) : "") + (p ? ", " + esc(gRange(p.s, p.e)) : "") + (nx ? ", next " + esc(ns.t) + " at " + clock(nx.s) : "") + '">' +
        '<div class="gch"><span class="gn">' + c.n + (fvs.indexOf(c.id) >= 0 ? '<i class="gfav" aria-hidden="true">\u2605</i>' : "") + '</span><span class="gl">' + (c.logo ? '<img alt="" loading="lazy" src="' + esc(c.logo) + '" data-fb="' + esc(c.call || c.name) + '">' : '<span class="gt">' + esc(c.call || c.name) + "</span>") + "</span>" + (X.chTag ? X.chTag(c) : "") + "</div>" +
        '<div class="gnow"><div class="gk">' + (live ? "On now" : "At " + clock(T)) + "</div><b>" + esc(nowT) + "</b>" + (ep ? '<span class="gep">' + esc(ep) + "</span>" : "") +
        "<small>" + esc(tm) + (on ? ' <span class="gleft" data-e="' + p.e + '">\u00b7 ' + gLeft(p, T) + "</span>" : "") + "</small>" +
        (p && p.de ? '<p class="gde">' + esc(p.de) + "</p>" : "") +
        (on ? '<div class="bar" data-s="' + p.s + '" data-e="' + p.e + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' : "") +
        (nx ? '<div class="nx">Next: <span class="nxt">' + esc(ns.t) + "</span> at " + clock(nx.s) + "</div>" : "") + "</div>" +
        '<div class="gnext"><div class="gk">' + (nx ? "Next \u00b7 " + clock(nx.s) : "&nbsp;") + "</div><b>" + (nx ? esc(ns.t) : "") + "</b>" + (nep ? '<span class="gep">' + esc(nep) + "</span>" : "") + (nx ? "<small>" + esc(gRange(nx.s, nx.e)) + "</small>" : "") + (nx && nx.de ? '<p class="gde">' + esc(nx.de) + "</p>" : "") + "</div></button>";
    }).join("");
    if (IS_TV) { var f = $(".grow", box); if (f) focusEl(f, true); }
  }
  X.gSplit = gSplit;
  function updateBars(t) {
    $$("#grows .bar").forEach(function (b) { var s = +b.getAttribute("data-s"), e = +b.getAttribute("data-e"); b.firstChild.style.width = Math.max(0, Math.min(100, (t - s) / (e - s) * 100)).toFixed(1) + "%"; });
    $$("#grows .gleft").forEach(function (g) { var e = +g.getAttribute("data-e"); g.textContent = t < e ? "\u00b7 " + gLeft({ e: e }, t) : "\u00b7 ended"; });
  }

  /* ---------- player ---------- */
  var P = null;
  function mx(urls) {
    var o = [];
    urls.forEach(function (u) {
      if (typeof u !== "string" || !u) return;
      var m = u.match(/^https:\/\/watch\.cable-tv\.workers\.dev\/mx\/(archive\.org\/download\/.+)$/);
      if (m) { o.push(u); o.push("https://" + m[1]); return; }
      if (/^https:\/\/archive\.org\/download\/[^\/#?]+\/[^#?]/.test(u) && LS.getItem("cbmx") !== "0") o.push("https://watch.cable-tv.workers.dev/mx/" + u.slice(8));
      o.push(u);
    });
    return o.filter(function (u, i) { return o.indexOf(u) === i; });
  }
  /* 2026-12-31 Android TV fix: play .m3u8 natively only where the browser really does HLS (Apple, or no MSE), the old app's
     cbNatHls rule. Android WebView / Chrome answer "maybe" for HLS, and their native path (Android MediaPlayer) gave Fire TV and
     Google TV sound with a black picture on live channels; hls.js over MSE is what the old app always used there.
     ?nathls=1 forces the native path (testing only). */
  function natHls(v) {
    if (/[?&]nathls=1/.test(location.search)) return true;
    var a = navigator.userAgent || "", ap = /iPhone|iPad|iPod/.test(a) || /^((?!chrome|chromium|crios|android|edg).)*safari/i.test(a);
    try { return !!v.canPlayType("application/vnd.apple.mpegurl") && (ap || !(W.MediaSource || W.ManagedMediaSource)); } catch (e) { return false; }
  }
  X.natHls = natHls;
  function hlsLib() {
    if (W.Hls) return Promise.resolve(W.Hls);
    if (hlsLib.p) return hlsLib.p;
    hlsLib.p = new Promise(function (res, rej) { var s = D.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.6.19/dist/hls.min.js"; s.onload = function () { res(W.Hls); }; s.onerror = function () { hlsLib.p = null; rej(new Error("hls.js")); }; D.head.appendChild(s); });
    return hlsLib.p;
  }
  /* 2026-12-31 Fire TV "audio, no picture after a few channels": TV-class screens (html.tv or html.p5-flatvid: Fire TV, Google TV /
     Android TV, Shield, the Cable Android app) keep ONE <video> for the whole visit, like the old app's single video#hls. Prism made a
     new <video> (and a new hls.js + MediaSource) every time the player opened, e.g. each channel picked from the guide; Android TV
     WebViews give each element its own hardware decoder + video surface and free them late, so after ~3 guide picks the picture
     came out partial, then not at all. Every switch now releases the decoder fully (hls.js stopLoad/detachMedia/destroy, pause,
     src removed, load()) before the next source attaches to the same element. ?onevid=0 / ?onevid=1 force it off / on (testing). */
  var ONEV = /[?&]onevid=1/.test(location.search) || (!/[?&]onevid=0/.test(location.search) && (IS_TV || H.classList.contains("p5-flatvid"))), TVV = null;
  function relMedia(v, h) {
    if (h) { try { h.stopLoad(); } catch (e) {} try { h.detachMedia(); } catch (e) {} try { h.destroy(); } catch (e) {} }
    if (!v) return;
    try { v.pause(); } catch (e) {}
    try { if (v.srcObject) v.srcObject = null; } catch (e) {}
    var s = ""; try { s = v.getAttribute("src") || ""; } catch (e) {}
    try { v.removeAttribute("src"); v.load(); } catch (e) {}
    if (/^blob:/.test(s)) { try { URL.revokeObjectURL(s); } catch (e) {} }
  }
  function tvVideo() {
    if (!TVV) { TVV = D.createElement("video"); TVV.setAttribute("playsinline", ""); TVV.setAttribute("webkit-playsinline", ""); TVV.preload = "auto"; }
    else { relMedia(TVV, null); try { TVV.muted = false; TVV.playbackRate = 1; TVV.onerror = null; TVV.removeAttribute("style"); TVV.className = ""; } catch (e) {} }
    return TVV;
  }
  X.oneVideo = function () { return ONEV ? TVV : null; };
  function playerShell(live) {
    var root = $("#player-root");
    root.innerHTML = '<div class="player" id="pl">' + (ONEV ? "" : '<video playsinline webkit-playsinline preload="auto"></video>') + '<div class="slate" id="pslate" hidden></div><div class="p-msg" id="pmsg"><div class="spin"></div></div>' +
      '<div class="p-ui"><div class="p-top"><button class="iconbtn" data-pa="back" aria-label="Back">' + ICON.back + '</button><img class="chlogo" id="plogo" alt="" hidden><div class="t"><b id="pt"></b><small id="ps"></small></div><div class="sp" style="flex:1"></div><div class="p-xb" id="pxb"></div>' +
      (live ? '<button class="iconbtn" data-pa="guide" aria-label="Guide">' + ICON.guide + "</button>" : "") + "</div>" +
      '<div class="p-mid">' + (live ? '<button class="iconbtn" data-pa="chdn" aria-label="Channel down">' + ICON.down + "</button>" : '<button class="iconbtn" data-pa="rw" aria-label="Back 10 seconds">' + ICON.rw + "</button>") +
      '<button class="iconbtn big" data-pa="pp" aria-label="Play or pause" id="ppb">' + ICON.pause + "</button>" +
      (live ? '<button class="iconbtn" data-pa="chup" aria-label="Channel up">' + ICON.up + "</button>" : '<button class="iconbtn" data-pa="ff" aria-label="Forward 10 seconds">' + ICON.ff + "</button>") + "</div>" +
      '<div class="p-bot">' + (live ? '<div class="p-live"><div class="nowt"><span class="live">LIVE</span><b id="pnow"></b><small id="pnext"></small><div class="bar"><i id="pbar"></i></div></div></div>' :
        '<div class="scrub" id="scrub" tabindex="0" role="slider" aria-label="Seek"><div class="tr"><div class="bf" id="pbf"></div><div class="pl" id="ppl"></div><div class="kn" id="pkn"></div></div></div><div class="p-row"><span id="pcur">0:00</span><span class="sp"></span><button class="btn sec" data-pa="next" id="pnextep" hidden style="height:38px;padding:0 16px;font-size:14px">' + ICON.next + 'Next Episode</button><span id="pdur"></span></div>') +
      "</div></div></div>";
    D.body.classList.add("noscroll");
    var el = $("#pl"), v = ONEV ? tvVideo() : $("video", el);
    if (ONEV) el.insertBefore(v, el.firstChild);
    var st = { el: el, v: v, live: live, srcs: [], si: 0, hls: null, last: -1, stall: 0, reloads: [], bufEnd: 0, fails: 0, user: false, timers: [], idle: 0, gen: 0, vh: [] };
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pa]");
      wake();
      if (!b) { if (e.target === v || e.target.closest(".p-ui") === e.target || e.target.classList.contains("p-ui")) { if (!el.classList.contains("idle") && !IS_TV) togglePause(); } return; }
      act(b.getAttribute("data-pa"));
    });
    el.addEventListener("mousemove", wake);
    el.addEventListener("touchstart", wake, { passive: true });
    /* listeners are kept in st.vh so closePlayer takes them off the shared TV <video> */
    function vOn(n, f) { v.addEventListener(n, f); st.vh.push([n, f]); }
    vOn("error", function () { if (P === st && (v.getAttribute("src") || st.hls)) nextSrc("error"); });
    vOn("playing", function () { if (P !== st) return; msg(""); st.fails = 0; setPP(); });
    vOn("pause", function () { if (P === st) setPP(); });
    vOn("waiting", function () { if (P === st) msg("spin"); });
    vOn("ended", function () { if (P === st && st.onEnded) st.onEnded(); });
    vOn("timeupdate", function () { if (P === st && st.onTime) st.onTime(); });
    var sc = $("#scrub", el);
    if (sc) sc.addEventListener("click", function (e) { var r = sc.getBoundingClientRect(); seekTo((e.clientX - r.left) / r.width * (v.duration || st.dur || 0)); });
    st.wd = setInterval(function () { watchdog(st); }, 1000);
    P = st;
    wake();
    return st;
  }
  function wake() { if (!P) return; P.el.classList.remove("idle"); clearTimeout(P.idle); P.idle = setTimeout(function () { if (P && !P.v.paused) P.el.classList.add("idle"); }, IS_TV ? 4000 : 3200); }
  function msg(m) { var e = P && $("#pmsg", P.el); if (!e) return; if (!m) { e.innerHTML = ""; return; } e.innerHTML = m === "spin" ? '<div class="spin"></div>' : esc(m); }
  function setPP() { var b = P && $("#ppb", P.el); if (b) b.innerHTML = P.v.paused ? ICON.play : ICON.pause; }
  function togglePause() { if (!P) return; if (P.live && X.livePause && X.livePause(P)) { setPP(); return; } P.user = !P.v.paused; if (P.v.paused) { if (P.live) { tuneProgram(true); } else P.v.play(); } else P.v.pause(); setPP(); }
  function seekTo(t) { if (!P || P.live) return; var d = P.v.duration || P.dur || 0; P.v.currentTime = Math.max(0, Math.min(d ? d - 2 : t, t)); wake(); }
  function act(a) {
    if (a === "back") return goBack();
    if (a === "pp") return togglePause();
    if (a === "rw") return seekTo(P.v.currentTime - 10);
    if (a === "ff") return seekTo(P.v.currentTime + 10);
    if (a === "next" && P.nextEp) return P.nextEp();
    if (a === "chup" || a === "chdn") return chStep(a === "chup" ? 1 : -1);
    if (a === "guide") { closePlayer(); location.hash = "#/live"; }
  }
  function teardown() {
    if (!P) return;
    P.gen = (P.gen || 0) + 1;   /* a pending hls.js load for the old source sees this and stops */
    var h = P.hls; P.hls = null;
    P.timers.forEach(clearTimeout); P.timers = [];
    relMedia(P.v, h);
  }
  function closePlayer() {
    if (!P) return;
    if (P.onTime) P.onTime(true);
    teardown(); clearInterval(P.wd); clearTimeout(P.idle);
    var v = P.v; (P.vh || []).forEach(function (x) { try { v.removeEventListener(x[0], x[1]); } catch (e) {} }); P.vh = [];
    if (ONEV && v && v.parentNode) { try { v.parentNode.removeChild(v); } catch (e) {} }
    P = null; $("#player-root").innerHTML = ""; D.body.classList.remove("noscroll");
    X.emit("p5:close", {});
  }
  /* load source si at position pos() (a function so a reload lands on the live position) */
  function loadSrc(st) {
    teardown(); if (P !== st) return;
    var u = st.srcs[st.si]; if (!u) return allFailed(st);
    if (X.srcHook) { try { u = X.srcHook(u, st) || u; } catch (e) {} }
    st.last = -1; st.stall = 0; st.bufEnd = 0;
    var v = st.v, at = Math.max(0, st.pos()), isH = /\.m3u8(\?|$)/i.test(u);
    msg("spin");
    var xo = X.hlsOpts ? X.hlsOpts(u) : null;   /* e.g. My DVR live recordings: hls.js with a loader that reads this device's copy */
    var g = st.gen;
    if (isH && (xo || !natHls(v))) {
      hlsLib().then(function (Hls) {
        if (P !== st || st.gen !== g || st.hls) return;
        if (!Hls.isSupported()) { v.src = u; return; }
        /* back buffer 30 s like the old app (hls.js keeps everything played otherwise); TV-class screens also keep less ahead,
           less in memory, and never fetch a level bigger than the picture (low-memory Fire TV / Android TV sticks) */
        var hc = { startPosition: at > 1 ? Math.max(0, st.pos()) : -1, maxBufferLength: 30, backBufferLength: 30, enableWorker: true, lowLatencyMode: false };
        if (ONEV) { hc.maxBufferLength = 20; hc.maxMaxBufferLength = 30; hc.backBufferLength = 10; hc.maxBufferSize = 30 * 1000 * 1000; hc.capLevelToPlayerSize = true; }
        if (xo) for (var xk in xo) hc[xk] = xo[xk];
        var h = st.hls = new Hls(hc), mr = 0;
        h.on(Hls.Events.FRAG_BUFFERED, function () { mr = 0; });
        /* a fatal media error gets one recoverMediaError until a fragment buffers again (each recovery opens a new MediaSource +
           decoder; Prism retried without limit), then the next source */
        h.on(Hls.Events.ERROR, function (_, d) { if (d && d.fatal && P === st && st.hls === h) { if (d.type === "mediaError" && !mr) { mr = 1; try { h.recoverMediaError(); return; } catch (e) {} } nextSrc("hls fatal"); } });
        h.loadSource(u); h.attachMedia(v); X.emit("p5:hls", { h: h, live: st.live });
        h.on(Hls.Events.MANIFEST_PARSED, function () { v.play()["catch"](function () {}); });
      })["catch"](function () { nextSrc("hls.js"); });
    } else {
      v.src = u;
      if (at > 1) v.addEventListener("loadedmetadata", function f() { v.removeEventListener("loadedmetadata", f); try { v.currentTime = Math.max(0, st.pos()); } catch (e) {} }, false);
      var p = v.play(); if (p && p["catch"]) p["catch"](function () { msg("Tap ▶ to start"); setPP(); });
    }
  }
  function nextSrc(why) { var st = P; if (!st) return; st.si++; st.reloads = []; if (st.si < st.srcs.length) loadSrc(st); else allFailed(st); }
  function allFailed(st) {
    st.fails++;
    var wait = Math.min(30, 3 * st.fails);
    msg("Reconnecting…");
    st.timers.push(setTimeout(function () { if (P !== st) return; st.si = 0; if (st.live) tuneProgram(true); else loadSrc(st); }, wait * 1000));
  }
  /* 1 s stall watchdog (mirrors the live web player, 67bdcf1) */
  function watchdog(st) {
    if (P !== st || st.user || st.slate || st.ext) return;
    var v = st.v, t = v.currentTime;
    if (v.paused && !st.live) return;
    if (t > st.last + 0.05 && !v.paused) { st.last = t; st.stall = 0; return; }
    if (!v.src && !st.hls) return;
    var be = 0; try { be = v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0; } catch (e) {}
    var growing = be > st.bufEnd + 0.25; st.bufEnd = Math.max(st.bufEnd, be);
    if (!st.hls && growing && st.stall < 20 && v.readyState < 3) { st.stall++; return; } /* MP4 still filling: wait */
    st.stall++;
    if (st.stall === 3) { try { if (st.hls) st.hls.startLoad(); v.currentTime = v.currentTime + 0.1; v.play()["catch"](function () {}); } catch (e) {} }
    if (st.stall >= 6) {
      var n = now(); st.reloads = st.reloads.filter(function (x) { return n - x < 120; });
      if (st.reloads.length >= 2) { nextSrc("stalls"); return; }
      st.reloads.push(n); st.stall = 0;
      if (st.live) tuneProgram(true); else { var keep = v.currentTime; st.pos = function () { return keep; }; loadSrc(st); }
    }
  }

  /* --- VOD --- */
  function playVod(ci, opts) {
    opts = opts || {};
    if (X.gate && X.gate("vod", { ci: ci, opts: opts }, null, function () { playVod(ci, opts); })) return;
    var st = P && !P.live ? P : (closePlayer(), playerShell(false));
    st.onTime = null; st.onEnded = null; st.nextEp = null; st.user = false; st.slate = false; st.fails = 0;
    hideEoe(st); st.eoeOff = false;
    $("#pt", st.el).textContent = opts.ti || "Loading…"; $("#ps", st.el).textContent = opts.su || "";
    (opts.src ? Promise.resolve([opts.src, opts.ti, opts.dur || 0]) : itemRow(ci)).then(function (r) {
      if (P !== st) return;
      if (!r || !/^https?:/.test(r[0]) || r[14] === 1) { msg("This title isn’t available right now."); return; }
      if (!opts.src) RX.c2u[ci] = r[0];
      return Promise.resolve(X.vodSrc ? X.vodSrc(r[0]) : null)["catch"](function () { return null; }).then(function (loc) { if (P === st) vodGo(r, loc); });
    })["catch"](function () { msg("Couldn’t reach On Demand. Retrying…"); setTimeout(function () { if (P === st) playVod(ci, opts); }, 3000); });
    function vodGo(r, loc) {
      var res = resumes()[ci], start = opts.from != null ? opts.from : (res ? res.p : 0);
      st.srcs = (loc ? [loc] : []).concat(mx([r[0]])); st.si = 0; st.dur = r[2] || 0;
      st.pos = function () { return start; };
      var title = opts.ti || r[1], sub = opts.su || "";
      $("#pt", st.el).textContent = title; $("#ps", st.el).textContent = sub;
      X.emit("p5:play", { kind: "vod", ci: ci, title: title, su: sub, k: opts.k || "m", ref: opts.ref == null ? ci : opts.ref, dur: st.dur || 0, src: r[0], local: !!loc });  /* one On Demand p5:play (src: x/dvr.js, su/k/ref/dur: services) */
      var lastSave = 0;
      st.onTime = function (force) {
        var v = st.v, d = v.duration || st.dur, t = v.currentTime;
        var pl = $("#ppl", st.el), kn = $("#pkn", st.el), bf = $("#pbf", st.el);
        if (pl && d) { var pc = t / d * 100; pl.style.width = pc + "%"; kn.style.left = pc + "%"; try { bf.style.width = (v.buffered.length ? v.buffered.end(v.buffered.length - 1) / d * 100 : 0) + "%"; } catch (e) {} }
        var c = $("#pcur", st.el); if (c) c.textContent = hm(t); var dd = $("#pdur", st.el); if (dd) dd.textContent = "-" + hm(Math.max(0, d - t));
        if (t > 1 && !opts.src && (force === true || now() - lastSave > 10)) { lastSave = now(); saveResume(ci, t, d, { u: r[0], k: opts.k || "m", ref: opts.ref == null ? ci : opts.ref, ti: title, su: sub }); }
        var ne = $("#pnextep", st.el); if (ne) ne.hidden = !!st.eoe || !(st.nextEp && d && d - t < 120);
        if (d > 240 && t > 0) { if (!st.eoe && !st.eoeOff && d - t <= EOE_AT) showEoe(st, ci, opts, title); else if (st.eoe && !st.eoe.ended && d - t > EOE_AT + 5) hideEoe(st); }
      };
      if (opts.next) { st.nextEp = function () { saveResume(ci, st.dur, st.dur, {}); opts.next(); }; }
      st.onEnded = function () {
        saveResume(ci, 0, 0, {});
        if (st.eoe) { st.eoe.ended = true; return; }                 /* the end card keeps counting / waiting */
        if ((st.dur || 0) > 240 && !st.eoeOff) { showEoe(st, ci, opts, title); if (st.eoe) st.eoe.ended = true; return; }
        if (st.nextEp) st.nextEp(); else goBack();
      };
      loadSrc(st);
    }
  }
  /* ---------- end of an episode / film ----------
     From the last 30 s (EOE_AT; no credit markers in the catalog, so a fixed point) an end card slides in:
     - Episode with a next one (crosses seasons): "Next Episode" card with a 30 s countdown ring that plays it at 0;
       Play Now / Cancel. Last episode of the series: no autoplay.
     - Film: recommendations only, UNLESS config/franchises.json links it to the next film of the same continuity
       (exact title + year chains) - then the same 30 s countdown into that film.
     - "You might also like": one similar title (same normalized genre / hub, not started, Kids-safe in Kids profiles).
     Cancel or Back stops autoplay and returns to the title page. Seeking back out of the last 30 s hides the card. */
  var EOE_AT = 30, EOE_N = +((location.search.match(/[?&]eoecd=(\d{1,2})/) || [])[1]) || 30, FR = null;   /* ?eoecd= QA only */
  function franchises() { if (!FR) FR = J("config/franchises.json")["catch"](function () { return {}; }); return FR; }
  function similar(it) {
    if (!it) return null;
    var res = resumes(), seen = {}; Object.keys(res).forEach(function (ci) { var e = res[ci]; seen[e.k === "s" ? "s" + e.ref : "m" + ci] = 1; });
    var pool = [], add = function (x) { if (x && x !== it && !seen[x.id] && (x.bg || x.poster) && pool.indexOf(x) < 0) pool.push(x); };
    (it.gen || []).slice(0, 2).forEach(function (g) { g.items.slice(0, 40).forEach(add); });
    S.hubs.forEach(function (h) { if (h.items.indexOf(it) >= 0) h.items.slice(0, 30).forEach(add); });
    var same = pool.filter(function (x) { return x.t === it.t; }), list = same.length ? same : pool;
    if (!list.length) return null;
    return list[hash(it.id + DAY) % Math.min(6, list.length)];
  }
  function ring(n) { var c = 2 * Math.PI * 26; return '<svg class="eoe-ring" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="26" class="tr"/><circle cx="30" cy="30" r="26" class="pr" style="stroke-dasharray:' + c.toFixed(1) + ';stroke-dashoffset:0"/></svg><b class="eoe-n">' + n + "</b>"; }
  function showEoe(st, ci, opts, title) {
    var it = opts.k === "s" ? S.all["s" + opts.ref] : S.all["m" + ci];
    var E = st.eoe = { left: EOE_N, timer: 0, next: null, ended: false };
    function draw(next) {
      E.next = next;
      var rec = similar(it), box = D.createElement("div"); box.className = "eoe"; box.id = "eoe";
      var art = next && (next.img || (it && (it.bg || it.poster))) || "";
      box.innerHTML = (next ? '<div class="eoe-card eoe-next"><div class="eoe-k">' + esc(next.label) + '</div><div class="eoe-art" style="background-image:url(\'' + esc(art) + '\')"><span class="eoe-cd">' + ring(E.left) + "</span></div>" +
          '<div class="eoe-t"><b>' + esc(next.ti) + "</b>" + (next.su ? "<small>" + esc(next.su) + "</small>" : "") + "</div>" +
          '<div class="eoe-b"><button type="button" class="btn pri sm" data-eoe="play">' + ICON.play + 'Play Now</button><button type="button" class="btn sec sm" data-eoe="cancel">Cancel</button></div></div>' : "") +
        (rec ? '<div class="eoe-card eoe-rec"><div class="eoe-k">You might also like</div><button type="button" class="eoe-art rec" data-eoe="rec" data-id="' + rec.id + '" style="background-image:url(\'' + esc(rec.bg || rec.poster) + '\')" aria-label="Play ' + esc(rec.n) + '"><span class="eoe-pl">' + ICON.play + "</span></button>" +
          '<div class="eoe-t"><b>' + esc(rec.n) + "</b><small>" + esc(metaLine(rec)) + "</small></div>" + (next ? "" : '<div class="eoe-b"><button type="button" class="btn pri sm" data-eoe="rec" data-id="' + rec.id + '">' + ICON.play + 'Play</button><button type="button" class="btn sec sm" data-eoe="cancel">Back to ' + esc(it ? it.t === "s" ? "Show" : "Movie" : "Title") + "</button></div>") + "</div>" : "") +
        (!next && !rec ? '<div class="eoe-card"><div class="eoe-k">The end</div><div class="eoe-b"><button type="button" class="btn sec sm" data-eoe="cancel">Back</button></div></div>' : "");
      var old = $("#eoe", st.el); if (old) old.remove();
      st.el.appendChild(box); st.el.classList.add("has-eoe");
      requestAnimationFrame(function () { box.classList.add("in"); });
      box.addEventListener("click", function (e) { var b = e.target.closest("[data-eoe]"); if (b) eoeAct(b.getAttribute("data-eoe"), b.getAttribute("data-id")); });
      var f = $('[data-eoe="play"]', box) || $('[data-eoe="rec"].btn', box) || $("[data-eoe]", box); if (f && (IS_TV || !("ontouchstart" in W))) try { f.focus({ preventScroll: true }); } catch (x) {}
      if (next) { clearInterval(E.timer); E.timer = setInterval(tick, 1000); tick(true); }
    }
    function tick(first) {
      if (P !== st || st.eoe !== E) return clearInterval(E.timer);
      if (!first && !(st.v.paused && !E.ended && !st.v.ended && st.user)) E.left--;
      var n = $(".eoe-n", st.el), pr = $(".eoe-ring .pr", st.el);
      if (n) n.textContent = Math.max(0, E.left);
      if (pr) pr.style.strokeDashoffset = ((1 - E.left / EOE_N) * 2 * Math.PI * 26).toFixed(1);
      if (E.left <= 0) { clearInterval(E.timer); eoeAct("play"); }
    }
    if (opts.k === "s") {
      var ni = opts.nextInfo;
      draw(ni && st.nextEp ? { label: ni.season ? "Next · Season " + ni.season : "Next Episode", ti: it ? it.n : title, su: ni.su, img: "", go: function () { st.nextEp(); } } : null);
      if (ni && it && it.tvm) epStills(it.tvm).then(function (m) { var u = m[ni.se], a = $(".eoe-next .eoe-art", st.el); if (u && a && st.eoe === E) a.style.backgroundImage = "url('" + u + "')"; })["catch"](function () {});
    } else {
      draw(null);
      franchises().then(function (fr) {
        var n = fr && fr.next && fr.next[String(ci)], nit = n != null && S.all["m" + n];
        if (!nit || P !== st || st.eoe !== E) return;
        draw({ label: "Next in the series", ti: nit.n, su: metaLine(nit), img: nit.bg || nit.poster, go: function () { saveResume(ci, st.dur, st.dur, {}); NAV.rep = true; location.replace("#/play/m/" + nit.ci); } });
      });
    }
  }
  function hideEoe(st) { if (!st.eoe) return; clearInterval(st.eoe.timer); st.eoe = null; var b = $("#eoe", st.el); if (b) b.remove(); st.el.classList.remove("has-eoe"); }
  function eoeAct(a, id) {
    var st = P; if (!st || !st.eoe) return; var E = st.eoe;
    if (a === "play" && E.next) { hideEoe(st); st.eoeOff = true; return E.next.go(); }
    if (a === "rec") { var x = S.all[id]; hideEoe(st); st.eoeOff = true; NAV.rep = true; return location.replace(x.t === "s" ? "#/play/s/" + x.k : "#/play/m/" + x.ci); }
    if (a === "cancel") {
      hideEoe(st); st.eoeOff = true;
      var h = location.hash, m = h.match(/#\/play\/(s|m)\/(\d+)/), tt = m ? "#/title/" + m[1] + "/" + m[2] : "";
      if (tt && NAV.depth > 0 && NAV.stack[NAV.depth - 1] === tt) return history.back();
      NAV.rep = true; location.replace(tt || parentOf(h));
    }
  }
  function eoeKey(k, e) {
    var box = $("#eoe", P.el); if (!box) return false;
    if (k === "back") { e.preventDefault(); eoeAct("cancel"); return true; }
    if (/^(left|right|up|down)$/.test(k)) {
      var all = $$("#eoe button", P.el); if (all.indexOf(D.activeElement) < 0) { if (all[0]) all[0].focus(); e.preventDefault(); return true; }
      if (k === "up" || k === "down") { var x = D.activeElement; move2(all, k); if (D.activeElement === x) return false; } else move2(all, k);
      e.preventDefault(); return true;
    }
    if (k === "ok" && box.contains(D.activeElement)) { e.preventDefault(); D.activeElement.click(); return true; }
    return false;
  }
  function playShow(k, ci) {
    var it = S.all["s" + k];
    series(k).then(function (sd) {
      var eps = sd.e || [];
      if (!eps.length) return toast("No episodes yet");
      var r = resumes(), idx = -1;
      if (ci != null) eps.forEach(function (e, i) { if (e[0] === ci) idx = i; });
      if (idx < 0) { var best = null; eps.forEach(function (e, i) { var x = r[e[0]]; if (x && (!best || x.t > best.t)) { best = x; idx = i; } }); }
      if (idx < 0) idx = 0;
      (function go(i) {
        var e = eps[i]; if (!e) return history.back();
        var su = (e[1] ? "S" + e[1] + " " : "") + (e[2] ? "E" + e[2] : "") + (e[3] ? ": " + e[3] : "");
        var nx = eps[i + 1], nsu = nx ? ((nx[1] ? "S" + nx[1] + " " : "") + (nx[2] ? "E" + nx[2] : "") + (nx[3] ? ": " + nx[3] : "")).trim() : "";
        playVod(e[0], { k: "s", ref: k, ti: it ? it.n : sd.n, su: su.trim(), from: i === idx && ci == null ? undefined : (r[e[0]] ? r[e[0]].p : 0), next: nx ? function () { go(i + 1); } : null,
          nextInfo: nx ? { ci: nx[0], su: nsu, season: nx[1] !== e[1] && nx[1] ? nx[1] : 0, tvm: it && it.tvm, se: (nx[1] || 0) + "x" + (nx[2] || 0) } : null });
      })(idx);
    })["catch"](function () { toast("Couldn’t load episodes"); });
  }

  /* --- live (schedule-locked; same rules as roku-src Util.brs cbWhatsOn) --- */
  var CHJ = {};
  function chJsonRaw(id) {
    if (X.chSrc[id]) return Promise.resolve(X.chSrc[id](id));
    var c = CHJ[id];
    if (c && now() - c.at < 1800) return c.p;
    var p = J(RV + "ch/" + id + ".json");
    CHJ[id] = { at: now(), p: p["catch"](function (e) { delete CHJ[id]; throw e; }) };
    return CHJ[id].p;
  }
  /* 2026-12-31 X.chFix = [fn(id, j) -> j' or null]: per-viewer schedule changes (x/mfp.js Members-First Premieres); a fix returns a
     new object and never edits the cached feed */
  /* X.schedWait = [promise]: schedule fixes that must be in place before the first lookup (x/mfp.js list, <= 2 s) */
  function schedReady() { return X.schedWait.length ? Promise.all(X.schedWait)["catch"](function () {}) : Promise.resolve(); }
  function chJson(id) { return schedReady().then(function () { return chJsonRaw(id); }).then(function (j) { for (var i = 0; i < X.chFix.length; i++) { try { j = X.chFix[i](id, j) || j; } catch (e) {} } return j; }); }
  function findSt(st, n) { var lo = 0, hi = st.length - 1; if (hi < 0) return 0; if (n < st[0]) return hi; while (lo < hi) { var md = (lo + hi + 1) >> 1; if (st[md] <= n) lo = md; else hi = md - 1; } return lo; }
  /* the ads of the break after loop slot k ([[url, secs], ...]); k = -1: post-show break. Same pick as Roku Util3 cbAdList
     and classic app.js cbAL: x = (k*k*31 + k*17 + salt) % 997, idx = floor(x*n/997) (Jan 1 2027) */
  function adList(j, k) {
    var a = j && j.ad; if (!a || !a.url || !(+a.secs > 0)) return [];
    if (a.seq && a.seq.length) return a.seq;
    if (a.pool && a.pool.length) { var n = a.pool.length, q = +k > 0 ? Math.floor(+k) : 0, x = (q * q * 31 + q * 17 + (+a.salt || 0)) % 997, ix = Math.floor(x * n / 997); return [a.pool[Math.max(0, Math.min(n - 1, ix))]]; }
    return [[a.url, +a.secs]];
  }
  /* which ad of the break plays gapOff seconds in; an ad that is not the last may end up to 1 s early (file a little shorter) */
  function adPick(L, gapOff) {
    var a0 = 0, aj = 0, aT = 0; L.forEach(function (x) { aT += +x[1] || 0; });
    while (aj < L.length - 1 && gapOff >= a0 + (+L[aj][1] || 0) - 1) { a0 += +L[aj][1] || 0; aj++; }
    if (!L.length || gapOff >= aT - 1) return null;
    return { url: L[aj][0], off: Math.max(0, gapOff - a0), end: aj < L.length - 1 ? a0 + (+L[aj][1] || 0) : aT };
  }
  function whatsOn(j, t) {
    var res = { mode: "none", src: "", title: "", off: 0, endAt: t + 600, nextTitle: "", nextAt: 0 }, nextOv = 0, nextOvT = "";
    (j.ov || []).forEach(function (o) {
      if (!o || o.length < 5 || res.mode !== "none") return;
      var s = +o[0], e = +o[1];
      if (s <= t && t < e) {
        res.kind = o[2]; res.src = o[3]; res.title = o[4]; res.endAt = e; res.off = t - s + (+o[5] || 0); res.mode = o[2] === "slate" ? "slate" : "play"; res.bug = (o[6] && o[6][4] && typeof o[6][4].b === "string") ? o[6][4].b : ""; res.promo = (o[6] && o[6][4] && o[6][4].pm && typeof o[6][4].pm === "object") ? o[6][4].pm : null;
        var pe = +o[7] || 0;
        if (res.mode === "play" && j.ad && pe >= s && pe < e - 0.5 && o.length > 8) {
          if (t < pe) res.endAt = pe;
          else { res.mode = "gap"; res.gapOff = t - pe; res.ads = adList(j, +o[8]); res.gapAt = pe; }
        }
      }
      else if (s > t && (!nextOv || s < nextOv)) { nextOv = s; nextOvT = o[4]; }
    });
    if (res.mode !== "none") { var nx = (j.ov || []).filter(function (o) { return +o[0] >= res.endAt; }).sort(function (a, b) { return a[0] - b[0]; })[0]; if (nx) { res.nextTitle = nx[4]; res.nextAt = +nx[0]; } return res; }
    var lp = j.loop;
    if (lp && lp.items && lp.items.length && lp.st) {
      var TP = +lp.T; if (lp.items.length === 1 && !(+lp.items[0][2] > 0)) TP = 0;
      if (TP > 0) {
        var n = ((t - lp.ep) % TP + TP) % TP, i = findSt(lp.st, n), it = lp.items[i], st = +lp.st[i], d = +it[2];
        var ni = i + 1, nAt = ni >= lp.items.length ? (ni = 0, t + (TP - n) + (+lp.st[0])) : t + (lp.st[ni] - n);
        if (n - st < d) { res.mode = "play"; res.src = it[0]; res.title = ctitle(it[1]); res.off = n - st + (+it[3] || 0); res.endAt = t + (st + d - n); }
        else { res.mode = "gap"; res.gapOff = n - st - d; res.endAt = nAt; res.ads = adList(j, i); res.gapAt = t - res.gapOff; }
        var nt = lp.items[ni][1], k2 = ni;
        for (var q = 0; q < 3 && /^up next$/i.test(String(nt)); q++) { k2 = (k2 + 1) % lp.items.length; nt = lp.items[k2][1]; }
        res.nextTitle = ctitle(nt); res.nextAt = nAt;
        if (nextOv && nextOv < res.endAt) res.endAt = nextOv;
        if (nextOv && nextOv <= res.nextAt) { res.nextAt = nextOv; res.nextTitle = nextOvT; }
        return res;
      }
    }
    if (j.hls && j.hls.length) { res.mode = "live"; res.srcs = j.hls; res.title = ""; res.endAt = nextOv || t + 86400; if (nextOv) { res.nextAt = nextOv; res.nextTitle = nextOvT; } return res; }
    if (nextOv) { res.mode = "slate"; res.endAt = res.nextAt = nextOv; res.nextTitle = nextOvT; }
    return res;
  }
  /* 2027-01-02 channel sunset (Chase: Cable After Dark 900 ends Mon 2027-02-01 12:00 AM ET): a channel whose guide.json "sun" has passed
     leaves an open app too: out of the lineup, a viewer on it goes to channel 1, an open guide redraws. No banner. */
  setInterval(function () { try {
    if (!S.ch || !S.ch.some(function (c) { return c.sun && now() >= c.sun; })) return;
    var gone = {}; S.ch = S.ch.filter(function (c) { if (c.sun && now() >= c.sun) { gone[c.id] = 1; return false; } return true; });
    Object.keys(gone).forEach(function (id) { delete S.chById[id]; if (S.chAll) delete S.chAll[id]; });
    if (P && P.live && gone[P.chId]) { var c1 = S.ch.filter(function (c) { return String(c.n) === "1"; })[0] || S.ch[0]; if (c1) location.replace("#/play/ch/" + c1.id); }
    lastView = ""; if (!P) route(); /* redraw the screen underneath (guide, Home, Cable+ page) now, or when the player closes */
  } catch (e) {} }, 30000);
  function playChannel(id) {
    var c = S.chById[id] || (S.chAll || {})[id]; if (!c) return toast("Channel not found");
    /* gates (x/plus.js: After Dark, My Channels, First Look): a gate that returns true has taken over (lock screen / unlock) */
    for (var gi = 0; gi < X.gates.length; gi++) { var gr = false; try { gr = X.gates[gi](c); } catch (e) {} if (gr) { if (!P) goBack(); return; } }
    var st = P && P.live ? P : (closePlayer(), playerShell(true));
    st.chId = id; st.user = false; st.fails = 0; st.ext = false;
    X.emit("p5:play", { kind: "live", chId: id, title: c.name, n: c.n });
    LS.setItem("cable_chid", id);
    var lg = $("#plogo", st.el); if (c.logo) { lg.src = c.logo; lg.hidden = false; } else lg.hidden = true;
    $("#pt", st.el).textContent = c.name; $("#ps", st.el).textContent = "Channel " + c.n;
    $("#pnow", st.el).textContent = ""; $("#pnext", st.el).textContent = "";
    if (X.gate && X.gate("ch", c, st, function () { if (P === st && st.chId === id) { st.ext = false; st.slate = false; tuneProgram(true); } })) { st.ext = true; st.timers.forEach(clearTimeout); st.timers = []; teardown(); st.srcs = []; msg(""); return; }
    tuneProgram(false);
  }
  function tuneProgram(reload) {
    var st = P; if (!st || !st.live || st.ext) return;
    var id = st.chId;
    chJson(id).then(function (j) {
      if (P !== st || st.chId !== id) return;
      var t = now() - (st.shift || 0), w = whatsOn(j, t), c = S.chById[id];
      st.timers.forEach(clearTimeout); st.timers = [];
      var slate = $("#pslate", st.el);
      st.slate = false; slate.hidden = true;
      var srcs = [], title = w.title, posFn;
      var at = now();
      if (w.mode === "play" && /^https?:/.test(w.src)) { srcs = mx([w.src]); posFn = function () { return w.off + (now() - at); }; }
      else if (w.mode === "live") { srcs = w.srcs.slice(); posFn = function () { return 0; }; title = progAt(id, t) ? progAt(id, t).ti : c.name + " Live"; }
      else if (w.mode === "gap" && w.ads && (w.adP = adPick(w.ads, w.gapOff))) {
        /* unlisted ad break (pool pick / seq): retune when this ad ends so a multi-ad break plays every ad */
        srcs = [w.adP.url]; title = "Up next: " + (w.nextTitle || ""); var ao = w.adP.off; posFn = function () { return ao + (now() - at); };
        if (w.gapAt + w.adP.end < w.endAt) w.endAt = w.gapAt + w.adP.end;
      }
      else if (w.mode === "gap" && !w.ads && j.ad && j.ad.url && w.gapOff < (+j.ad.secs || 0) - 2) { srcs = [j.ad.url]; title = "Up next: " + (w.nextTitle || ""); posFn = function () { return w.gapOff + (now() - at); }; }
      if (!srcs.length) {
        /* slate: program gap, or an item we never play on live channels (YouTube) */
        st.slate = true; teardown(); msg("");
        slate.hidden = false;
        slate.innerHTML = '<div><div class="logo"></div><h3>' + esc(w.nextTitle ? "Up next: " + w.nextTitle : c.name) + "</h3><p>" + (w.nextAt ? "Starts at " + clock(w.nextAt) : "We’ll be right back") + "</p></div>";
      } else if (reload || srcs.join() !== (st.srcs || []).join() || !st.v.src && !st.hls) {
        st.srcs = srcs; st.si = 0; st.pos = posFn; loadSrc(st);
      } else { st.pos = posFn; }
      st.prog = { s: t - (w.mode === "play" ? w.off : 0), e: w.endAt };
      X.emit("p5:prog", { chId: id, title: title || c.name, s: st.prog.s, e: st.prog.e, mode: w.mode, src: srcs[0] || "", off: w.off || 0, kind: w.kind || "", bug: w.bug || "", promo: w.promo || null });
      $("#pnow", st.el).textContent = title || c.name;
      $("#pnext", st.el).textContent = (w.endAt && w.mode !== "live" ? "Until " + clock(w.endAt) : "") + (w.nextTitle ? "  ·  Next: " + w.nextTitle : "");
      var pb = $("#pbar", st.el); if (pb) { var p = progAt(id, t); var s = w.mode === "play" ? t - w.off : (p ? p.s : 0), e = w.mode === "play" ? w.endAt : (p ? p.e : 0); pb.parentNode.style.visibility = s && e ? "visible" : "hidden"; if (s && e) pb.style.width = Math.min(100, (t - s) / (e - s) * 100) + "%"; }
      /* retune exactly at the program boundary (schedule-locked; never a page reload) */
      var wait = Math.max(1, Math.min(w.endAt - t, 6 * 3600));
      st.timers.push(setTimeout(function () { if (P === st) tuneProgram(false); }, wait * 1000 + 300));
    })["catch"](function () { msg("Couldn’t load this channel. Retrying…"); st.timers.push(setTimeout(function () { if (P === st) tuneProgram(true); }, 4000)); });
  }
  function chStep(d) {
    if (!P || !P.live) return;
    var i = S.ch.map(function (c) { return c.id; }).indexOf(P.chId);
    var c = S.ch[(i + d + S.ch.length) % S.ch.length];
    for (var sk = 0, L = S.ch.length; X.skipCh && sk < L && X.skipCh(c); sk++) { i += d; c = S.ch[((i + d) % L + L) % L]; }
    NAV.rep = true; location.replace("#/play/ch/" + c.id);
  }

  /* ---------- router + history ----------
     Every screen is its own history entry (hash navigation pushes one), so browser / OS back, iOS edge-swipe,
     the Android back button and TV Back / Return keys all land on the exact previous screen. history.state carries
     { d: depth, k: key }; a snapshot of the page scroll, each rail's scrollLeft and the TV focus is saved per key
     when the screen is left and put back when it is returned to. Deep links have depth 0: Back then goes to the
     logical parent (title -> its tab, play -> its title / guide) instead of leaving Cable. */
  var lastView = "", curTab = "home";
  var NAV = { depth: 0, key: "", stack: [], init: false, rep: false, back: false };
  var SNAP = {};
  try { if ("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch (e) {}
  try { SNAP = JSON.parse(W.sessionStorage.getItem("cable_v5_snap") || "{}") || {}; NAV.stack = JSON.parse(W.sessionStorage.getItem("cable_v5_stack") || "[]") || []; } catch (e) {}
  function persist() { try { var ks = Object.keys(SNAP); if (ks.length > 60) ks.slice(0, ks.length - 60).forEach(function (k) { delete SNAP[k]; }); W.sessionStorage.setItem("cable_v5_snap", JSON.stringify(SNAP)); W.sessionStorage.setItem("cable_v5_stack", JSON.stringify(NAV.stack)); } catch (e) {} }
  function hstate() { var s = history.state; return s && s.cv5 ? s : null; }
  function setState(o) { try { var s = {}, c = hstate() || {}, k; for (k in c) s[k] = c[k]; for (k in o) s[k] = o[k]; s.cv5 = 1; history.replaceState(s, "", location.href); } catch (e) {} }
  var ROOTS = { "": "home", "/": "home", "/movies": "movies", "/tv": "tv", "/hubs": "hubs", "/live": "live" };
  function rootTab(hash) { var p = String(hash || "").replace(/^#/, "").split("?")[0]; return ROOTS.hasOwnProperty(p) ? ROOTS[p] : null; }
  var SCROLLERS = ".view .row, .view .chips, .view .timebar, .view .gscroll";
  function snapshot() {
    if (!NAV.key || P || !lastView) return;
    var f = -1, ae = D.activeElement, all;
    if (IS_TV && ae && ae !== D.body) { all = $$(FSEL); f = all.indexOf(ae); }
    SNAP[NAV.key] = { y: Math.round(W.scrollY), rows: $$(SCROLLERS).map(function (r) { return Math.round(r.scrollLeft); }), f: f, v: lastView };
    persist();
  }
  function restore() {
    var sn = SNAP[NAV.key]; if (!sn) return;
    var n = 0;
    (function put() {
      $$(SCROLLERS).forEach(function (r, i) { if (sn.rows[i]) r.scrollLeft = sn.rows[i]; });
      if (IS_TV && sn.f >= 0) { var el = $$(FSEL)[sn.f]; if (el) try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
      W.scrollTo(0, sn.y);
      /* rails that fill in late (live rail, seasons) can still be short: try again a few times */
      if (++n < 6 && Math.abs(W.scrollY - sn.y) > 2) setTimeout(put, n * 90);
    })();
  }
  function track() {
    var st = hstate(), h = location.hash || "#/";
    if (st && st.k) { NAV.depth = st.d || 0; NAV.key = st.k; NAV.stack[NAV.depth] = h; NAV.init = true; NAV.rep = false; persist(); return true; }
    var d = !NAV.init ? 0 : NAV.rep ? NAV.depth : NAV.depth + 1;
    NAV.init = true; NAV.rep = false;
    NAV.depth = d; NAV.key = "k" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
    NAV.stack.length = d; NAV.stack[d] = h;
    setState({ d: d, k: NAV.key }); persist();
    return false;
  }
  function parentOf(hash) {
    var seg = String(hash || "").replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean);
    if (seg[0] === "play") return seg[1] === "ch" ? "#/live" : seg[1] === "s" || seg[1] === "m" ? "#/title/" + seg[1] + "/" + seg[2] : "#/";
    if (seg[0] === "title") return seg[1] === "s" ? "#/tv" : "#/movies";
    if (seg[0] === "genre" || seg[0] === "decade") return seg[1] === "tv" ? "#/tv" : "#/movies";
    if (seg[0] === "hub") return "#/hubs";
    return "#/";
  }
  function goBack() {
    if (NAV.depth > 0) return history.back();
    if (rootTab(location.hash) === "home") return;
    NAV.rep = true; location.replace(parentOf(location.hash));
  }
  function setNav(r) { curTab = r; $$("#nav a, #tabs a").forEach(function (a) { a.classList.toggle("on", a.getAttribute("data-r") === r); }); }
  function setBack(show) { var b = $("#backbtn"); if (b) b.hidden = !show; H.classList.toggle("pushed", !!show); }
  function route() {
    var wasPlayer = !!P;
    if (!wasPlayer) snapshot();
    var back = track();
    var h = location.hash.replace(/^#/, "") || "/", path = h.split("?")[0], seg = path.split("/").filter(Boolean);
    if (seg[0] === "play") {
      if (!lastView) { lastView = "/"; renderView(["home"]); }
      if (seg[1] === "ch") playChannel(seg[2]);
      else if (seg[1] === "m") playVod(+seg[2], { k: "m", ref: +seg[2], ti: (S.all["m" + seg[2]] || {}).n });
      else if (seg[1] === "s") playShow(+seg[2], seg[3] != null ? +seg[3] : null);
      else if (seg[1] === "r") { var r = resumes()[seg[2]]; if (r && r.k === "s") playShow(r.ref, +seg[2]); else playVod(+seg[2], { k: "m", ref: +seg[2], ti: r && r.ti }); }
      return;
    }
    if (P) closePlayer();
    setBack(!rootTab("#" + h));
    if (h === lastView) return;   /* back from the player: the screen underneath is still there, untouched */
    lastView = h;
    NAV.back = back && !!SNAP[NAV.key];
    renderView(seg);
    if (NAV.back) restore();
    NAV.back = false;
  }
  /* the tab a pushed screen belongs to = the tab root it was opened from (falls back to its content type) */
  function originTab() { for (var d = NAV.depth - 1; d >= 0; d--) { var t = rootTab(NAV.stack[d]); if (t) return t; } return null; }
  function renderView(seg) {
    var s0 = seg[0] || "home", own = ROOTS.hasOwnProperty("/" + (seg[0] || "")) ? (s0 === "home" ? "home" : s0) : null;
    setNav(own || originTab() || (s0 === "title" || s0 === "genre" || s0 === "decade" ? (seg[1] === "s" || seg[1] === "tv" ? "tv" : "movies") : s0 === "hub" ? "hubs" : s0));
    if (s0 === "home") viewHome();
    else if (s0 === "movies") viewType("movies");
    else if (s0 === "tv") viewType("tv");
    else if (s0 === "hubs") viewHubs();
    else if (s0 === "hub") viewHub(seg[1]);
    else if (s0 === "genre") viewGenre(seg[1], seg[2]);
    else if (s0 === "decade") viewDecade(seg[1], seg[2]);
    else if (s0 === "title") viewTitle(seg[1], seg[2]);
    else if (s0 === "live") viewLive();
    else if (s0 === "search") viewSearch();
    else if (s0 === "me") viewMe();
    else if (X.routes[s0]) X.routes[s0](seg);
    else viewHome();
  }
  /* back button (top-left) + tapping the current tab again pops to that tab's root (or scrolls it to the top) */
  D.addEventListener("click", function (e) {
    if (e.target.closest("#backbtn")) { e.preventDefault(); return goBack(); }
    var a = e.target.closest("#nav a[data-r], #tabs a[data-r]"); if (!a) return;
    var r = a.getAttribute("data-r"), root = a.getAttribute("href");
    if (r !== curTab || P) return;   /* another tab: a normal push */
    e.preventDefault();
    if (rootTab(location.hash) === r) { W.scrollTo({ top: 0, behavior: "smooth" }); $$(SCROLLERS).forEach(function (x) { if (x.scrollLeft) x.scrollTo({ left: 0, behavior: "smooth" }); }); return; }
    for (var d = NAV.depth - 1; d >= 0; d--) if (rootTab(NAV.stack[d]) === r) return history.go(d - NAV.depth);
    location.hash = root;
  });

  /* ---------- global events ---------- */
  D.addEventListener("click", function (e) {
    var pb = e.target.closest && e.target.closest("[data-promo]"); if (pb) { e.preventDefault(); playPromo(pb.getAttribute("data-promo")); return; }
    var b = e.target.closest("[data-play],[data-ch],[data-ep],[data-resume],[data-list],[data-cat],[data-at],#devopen");
    if (!b || b.closest("#pl")) return;
    if (b.id === "devopen") return devPicker(true);
    var a;
    if ((a = b.getAttribute("data-play"))) { var it = S.all[a]; if (it) location.hash = "#/play/" + it.t + "/" + (it.t === "s" ? it.k : it.ci); }
    else if ((a = b.getAttribute("data-ch"))) location.hash = "#/play/ch/" + a;
    else if ((a = b.getAttribute("data-ep"))) location.hash = "#/play/s/" + b.getAttribute("data-show") + "/" + a;
    else if ((a = b.getAttribute("data-resume"))) location.hash = "#/play/r/" + a;
    else if ((a = b.getAttribute("data-list"))) { var on = toggleList(a); b.innerHTML = (on ? ICON.check : ICON.plus) + "My List"; toast(on ? "Added to My List" : "Removed from My List"); }
    else if ((a = b.getAttribute("data-cat"))) { NAV.rep = true; location.replace("#/live?cat=" + a); }
    else if (b.hasAttribute("data-at")) { var cat = (location.hash.match(/cat=(\w+)/) || [])[1] || "all"; var at = b.getAttribute("data-at"); NAV.rep = true; location.replace("#/live?cat=" + cat + (at !== "0" ? "&at=" + at : "")); }
  });
  D.addEventListener("load", function (e) { var t = e.target; if (t.tagName === "IMG") t.classList.add("ok"); }, true);
  D.addEventListener("error", function (e) {
    var t = e.target; if (t.tagName !== "IMG") return;
    var fb = t.getAttribute("data-fb");
    if (fb) { var sp = D.createElement("span"); sp.className = t.classList.contains("hl") ? "hn" : "ht"; sp.textContent = fb; if (t.classList.contains("hl")) { sp.style.cssText = "display:block;font:800 clamp(40px,6vw,80px) var(--display);margin-bottom:10px"; } t.replaceWith(sp); return; }
    var card = t.closest(".card"); if (!card) { t.style.visibility = "hidden"; return; }
    var href = card.getAttribute("href") || "", m = href.match(/#\/title\/(s|m)\/(\d+)/), it = m && S.all[m[1] + m[2]];
    if (it) { it.poster = ""; var w = D.createElement("div"); w.innerHTML = tcard(it); t.replaceWith(w.firstChild); }
  }, true);
  var top = $("#top");
  W.addEventListener("scroll", function () { top.classList.toggle("solid", W.scrollY > 30); }, { passive: true });
  W.addEventListener("hashchange", route);

  /* ---------- D-pad / arrow-key spatial navigation (TV + desktop keyboard) ---------- */
  var FSEL = ".view a[href], .view button:not(.hnav), .view [data-f], #top [data-f], #top .nav a, .view input, .xf:not([hidden]) button";   /* .xf = floating feature boxes (corner PiP, Mixer pill) */
  function visible(el) { if (!el.offsetParent && el.tagName !== "BODY") return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  function focusEl(el, quiet) {
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    var row = el.closest(".row, .chips, .timebar");
    if (row) { var rr = row.getBoundingClientRect(), er = el.getBoundingClientRect(); if (er.left < rr.left + 40 || er.right > rr.right - 40) row.scrollBy({ left: er.left - rr.left - (rr.width - er.width) / 2.6, behavior: IS_TV ? "auto" : "smooth" }); }
    if (el.closest("#top")) return;
    /* pages that fit their key controls on the first screen (TV sign-in): scroll only as far as needed, back to the top when it fits */
    if (el.closest("[data-fscroll=near]") && X.nearScroll) { X.nearScroll(el); return; }
    var r = el.getBoundingClientRect(), vh = W.innerHeight;
    if (el.closest(".hero, .hubhero") || (el.closest(".d-head"))) {
      /* title-page header: keep it at the top, but never leave the focused control (Play / My List / Record / Download / genres) under the
         fold; scroll just far enough to show it with padding (2027-01-01, Shield: buttons were cut off and DOWN seemed to skip them) */
      var y0 = W.scrollY + r.bottom - (vh - Math.max(24, vh * .06)), y = el.closest(".d-head") && y0 > 0 ? Math.min(y0, W.scrollY + r.top - 20) : 0;
      W.scrollTo({ top: Math.max(0, y), behavior: quiet || IS_TV ? "auto" : "smooth" }); return; }
    /* tall items (posters at Large text on a 540-px TV) get less top offset so their bottom edge stays on screen too */
    if (r.top < vh * 0.22 || r.bottom > vh * 0.85) W.scrollTo({ top: W.scrollY + r.top - Math.max(Math.min(vh * 0.36, vh - r.height - 24), 0), behavior: IS_TV ? "auto" : "smooth" });
  }
  function move(dir) {
    var cur = D.activeElement;
    var all = $$(FSEL).filter(visible);
    if (!cur || cur === D.body || all.indexOf(cur) < 0) { var f = all.filter(function (e) { return !e.closest("#top"); })[0] || all[0]; if (f) focusEl(f); return; }
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bd = 1e9;
    all.forEach(function (el) {
      if (el === cur) return;
      var b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2, dx = bx - ax, dy = by - ay, d;
      if (dir === "right") { if (b.left < a.right - 8 || dx <= 0) return; d = dx + Math.abs(dy) * 3; }
      else if (dir === "left") { if (b.right > a.left + 8 || dx >= 0) return; d = -dx + Math.abs(dy) * 3; }
      else if (dir === "down") { if (b.top < a.bottom - 6 || dy <= 0) return; d = dy + Math.abs(dx) * (Math.abs(dy) < 30 ? 3 : 0.35); }
      else { if (b.bottom > a.top + 6 || dy >= 0) return; d = -dy + Math.abs(dx) * (Math.abs(dy) < 30 ? 3 : 0.35); }
      if (d < bd) { bd = d; best = el; }
    });
    if (best) focusEl(best);
    else if (dir === "up" && !cur.closest("#top")) { var n = $("#top .nav a.on") || $("#top .nav a"); if (n && visible(n)) focusEl(n); }
  }
  var KEYS = { 37: "left", 38: "up", 39: "right", 40: "down", 13: "ok", 27: "back", 8: "back", 10009: "back", 461: "back", 166: "back", 4: "back", 33: "chup", 34: "chdn", 427: "chup", 428: "chdn", 415: "pp", 19: "pp", 179: "pp", 32: "space", 412: "rw", 417: "ff",
    /* Xbox (Edge on Xbox) controller keys, when the browser sends them as key presses: A, B, D-pad, left stick */
    195: "ok", 196: "back", 203: "up", 204: "down", 205: "left", 206: "right", 211: "up", 212: "down", 213: "right", 214: "left" };
  D.addEventListener("keydown", function (e) {
    var k = KEYS[e.keyCode]; if (!k) return;
    var inInput = /^(INPUT|TEXTAREA)$/.test(D.activeElement && D.activeElement.tagName);
    if (inInput && (k === "left" || k === "right" || k === "space" || (k === "back" && e.keyCode === 8))) return;
    if (P) {
      if (P.eoe && eoeKey(k, e)) return;
      for (var xi = 0; xi < X.pkeys.length; xi++) { try { if (X.pkeys[xi](k, e)) { e.preventDefault(); wake(); return; } } catch (er) {} }
      wake();
      if (k === "back") { e.preventDefault(); return goBack(); }
      if (k === "pp" || k === "space") { e.preventDefault(); return togglePause(); }
      /* 2026-12-31: TV remotes / Xbox / the Android app: LEFT while watching live TV opens the guide, like the old app (its LEFT opened the
         channel list). Only when the player controls are not in use (hidden, or no control focused); on a control LEFT still moves along
         the controls. On Demand keeps LEFT = back 10 s, and behind-live time-shift keeps LEFT = back 30 s (X.pkeys above). */
      if (P.live && IS_TV && k === "left" && (P.el.classList.contains("idle") || !D.activeElement.closest(".p-ui"))) { e.preventDefault(); return act("guide"); }
      if (P.live && (k === "chup" || k === "up") && !D.activeElement.closest(".p-ui")) { e.preventDefault(); return chStep(1); }
      if (P.live && (k === "chdn" || k === "down") && !D.activeElement.closest(".p-ui")) { e.preventDefault(); return chStep(-1); }
      if (!P.live && (k === "left" || k === "rw") && (!D.activeElement.closest(".p-ui") || D.activeElement.id === "scrub")) { e.preventDefault(); return seekTo(P.v.currentTime - 10); }
      if (!P.live && (k === "right" || k === "ff") && (!D.activeElement.closest(".p-ui") || D.activeElement.id === "scrub")) { e.preventDefault(); return seekTo(P.v.currentTime + 10); }
      if (k === "ok" && !D.activeElement.closest(".p-ui")) { e.preventDefault(); return togglePause(); }
      if (/^(left|right|up|down)$/.test(k)) { e.preventDefault(); var all = $$("#pl .p-ui button, #pl #scrub").filter(visible); if (all.indexOf(D.activeElement) < 0) { if (all[0]) all[0].focus(); return; } move2(all, k); }
      return;
    }
    if (k === "back") { if (inInput) return; if (NAV.depth > 0 || !rootTab(location.hash)) { e.preventDefault(); goBack(); } return; }
    if ((k === "left" || k === "right") && !inInput && HERO && HERO.key(k)) { e.preventDefault(); return; }
    if (/^(left|right|up|down)$/.test(k)) { e.preventDefault(); move(k); }
    else if (k === "ok" && D.activeElement && D.activeElement !== D.body && !inInput) { e.preventDefault(); D.activeElement.click(); }
  });
  function move2(all, dir) { var c = D.activeElement, a = c.getBoundingClientRect(), best = null, bd = 1e9; all.forEach(function (el) { if (el === c) return; var b = el.getBoundingClientRect(), dx = (b.left + b.width / 2) - (a.left + a.width / 2), dy = (b.top + b.height / 2) - (a.top + a.height / 2), d; if (dir === "right" && dx > 4) d = dx + Math.abs(dy) * 2; else if (dir === "left" && dx < -4) d = -dx + Math.abs(dy) * 2; else if (dir === "down" && dy > 4) d = dy + Math.abs(dx) * .5; else if (dir === "up" && dy < -4) d = -dy + Math.abs(dx) * .5; else return; if (d < bd) { bd = d; best = el; } }); if (best) best.focus(); }

  /* ---------- preview-only look picker (?dev=1, or tap the logo 5 times) ---------- */
  var PAL = [["5", "Prism", "#0B0912", "linear-gradient(110deg,#FF8A3D,#FF2E7E,#7B4DFF)"], ["1", "Obsidian & Gold", "#0A0A0F", "#F2C14E"], ["2", "Midnight & Cyan", "#070B14", "#22D3EE"], ["3", "Graphite & Crimson", "#0C0C0D", "#E11D48"], ["4", "Ink & Ember", "#0B0A12", "linear-gradient(135deg,#FF6A3D,#FF2E7E)"]];
  function devPicker(open) {
    var old = $("#dev"); if (old) old.remove(); var ob = $("#devbtn"); if (ob) ob.remove();
    if (LS.getItem("cable_v5_dev") !== "1" && !open) return;
    LS.setItem("cable_v5_dev", "1");
    var p = H.getAttribute("data-palette"), l = H.getAttribute("data-logo");
    var el = D.createElement("div"); el.className = "dev"; el.id = "dev";
    el.innerHTML = '<button class="x" id="devx" aria-label="Hide">×</button><h4>Palette</h4><div class="sw">' + PAL.map(function (x) { return '<button title="' + x[1] + '" data-pal="' + x[0] + '" class="' + (x[0] === p ? "on" : "") + '" style="background:' + (x[3].indexOf("gradient") >= 0 ? "linear-gradient(135deg," + x[2] + " 45%,transparent 45%)," + x[3] : "linear-gradient(135deg," + x[2] + " 45%," + x[3] + " 45%)") + '"></button>'; }).join("") + "</div>" +
      '<h4>Logo</h4><div class="sw lg">' + ["3", "1", "2", "4"].map(function (x) { return '<button data-logo="' + x + '" class="' + (x === l ? "on" : "") + '" style="background-image:url(brand/logos/' + x + '/logo.svg)" title="Concept ' + x + (x === "3" ? " · Prism" : "") + '"></button>'; }).join("") + "</div>" +
      '<div style="color:var(--faint);font-size:11.5px">Preview only. ' + PAL.filter(function (x) { return x[0] === p; })[0][1] + " · logo " + l + "</div>";
    D.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      if (b.id === "devx") { el.remove(); var t = D.createElement("button"); t.className = "devbtn"; t.id = "devbtn"; t.textContent = "◐"; t.setAttribute("aria-label", "Look picker"); t.onclick = function () { devPicker(true); }; D.body.appendChild(t); return; }
      if (b.hasAttribute("data-pal")) { LS.setItem("cable_v5b_palette", b.getAttribute("data-pal")); H.setAttribute("data-palette", b.getAttribute("data-pal")); }
      if (b.hasAttribute("data-logo")) { LS.setItem("cable_v5b_logo", b.getAttribute("data-logo")); H.setAttribute("data-logo", b.getAttribute("data-logo")); }
      devPicker(true);
    });
  }
  (function () { var n = 0, t = 0; $("#top .logo").addEventListener("click", function () { n = Date.now() - t < 600 ? n + 1 : 1; t = Date.now(); if (n >= 5) { n = 0; devPicker(true); } }); })();


  /* ---------- live event hero: a titled special that is ON THE AIR right now takes over the Home billboard ----------
     Source: the same Starting Soon files the guide reads (roku/v2/od3/soon/<hour>.json: [start, end, title, src, manual]).
     A program qualifies while it is on the air when config/featured-live.json pins it ("events"), or it is a manual
     special of at least auto.minMinutes whose title matches auto.match. It drops out by itself when it ends.
     No upcoming / countdown state on purpose. */
  var LH = { timer: 0, key: "", cfgP: null };
  function liveCfg() { if (!LH.cfgP) LH.cfgP = J("config/featured-live.json")["catch"](function () { return {}; }); return LH.cfgP; }
  function liveHeroStart() { clearInterval(LH.timer); LH.key = ""; liveHeroCheck(); LH.timer = setInterval(liveHeroCheck, 15000); }
  function rx(s) { try { return new RegExp(s, "i"); } catch (e) { return null; } }
  function splitTitle(t) { var m = String(t).match(/^(.+?)\s+(?:\||·|—|–)\s+(.+)$/); return m ? [m[1], m[2]] : [t, ""]; }
  function findSpecial(cfg, files, t) {
    var auto = cfg.auto || {}, minS = (auto.minMinutes || 75) * 60, am = (auto.match || []).map(rx).filter(Boolean), evs = cfg.events || [], seen = {}, best = null;
    files.forEach(function (c) {
      Object.keys(c || {}).forEach(function (id) {
        if (!S.chById[id]) return;
        (c[id] || []).forEach(function (p) {
          if (!(p[0] <= t && t < p[1]) || seen[id + p[0]]) return; seen[id + p[0]] = 1;  /* pinned channel files come first, so their description wins */
          var title = ctitle(p[2]), ev = null;
          for (var i = 0; i < evs.length; i++) { var e = evs[i], r = rx(e.match || "^$"); if (r && r.test(title) && (!e.ch || e.ch === id)) { ev = e; break; } }
          if (ev && ev.hide) return;
          if (!ev) {
            if (auto.off || p[1] - p[0] < minS || (auto.manualOnly !== false && p[4] !== 1)) return;
            if (!am.some(function (r) { return r.test(title); })) return;
            ev = {};
          }
          var c2 = { ch: id, s: p[0], e: p[1], raw: title, d: p[5] || "", ev: ev, pri: ev.priority || (ev.match ? 2 : 1) };
          if (!best || c2.pri > best.pri || (c2.pri === best.pri && c2.s > best.s)) best = c2;
        });
      });
    });
    return best;
  }
  function findItem(names) {
    for (var i = 0; i < names.length; i++) { var n = norm(names[i]); if (!n) continue; for (var k in S.all) if (norm(S.all[k].n) === n) return S.all[k]; }
    return null;
  }
  function localET(t) {
    var et = clock(t), loc = "";
    try { loc = new Date(t * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " "); } catch (e) {}
    return !loc || loc === et ? et + " ET" : loc + " (" + et + " ET)";
  }
  function left(sec) { var m = Math.max(1, Math.round(sec / 60)); return (m >= 60 ? Math.floor(m / 60) + "h " + (m % 60 < 10 ? "0" : "") + m % 60 + "m" : m + " min") + " left"; }
  function liveHeroCheck() {
    var h = $("#hero"); if (!h || !D.body.contains(h)) { clearInterval(LH.timer); return; }
    promoExpire();
    var t = now(), hr = Math.floor(t / 3600) * 3600;
    liveCfg().then(function (cfg) {
      /* pinned events on a named channel read that channel's own schedule, so a long special is found for its whole run */
      var chs = {}; (cfg.events || []).forEach(function (e) { if (e.ch && !e.hide && S.chById[e.ch]) chs[e.ch] = 1; });
      var pins = Object.keys(chs).map(function (id) {
        return chJson(id).then(function (j) { var o = {}; o[id] = (j.ov || []).filter(function (r) { return r && r[0] <= t && t < r[1] && r[2] !== "slate"; }).map(function (r) { var m = r[6] || []; return [r[0], r[1], r[4] || m[0] || "", r[3], 1, (m[4] && m[4].d) || ""]; }); return o; })["catch"](function () { return {}; });
      });
      return Promise.all(pins.concat([hr - 10800, hr - 7200, hr - 3600, hr].map(hourFile))).then(function (a) {
        if (!D.body.contains(h)) return;
        renderLiveHero(h, findSpecial(cfg, a, now()));
      });
    });
  }
  function renderLiveHero(h, x) {
    var box = $("#hero-live", h);
    if (!x) { if (LH.key) { LH.key = ""; clearInterval(LH.rot); h.classList.remove("on-air"); box.hidden = true; box.innerHTML = ""; heroStart(); } return; }
    var t = now(), pct = Math.min(100, Math.max(0, (t - x.s) / (x.e - x.s) * 100)), key = x.ch + x.s;
    var info = left(x.e - t) + " · ends " + localET(x.e);
    if (LH.key === key) { var b = $(".lv-prog i", box), tx = $(".lv-prog span", box); if (b) b.style.width = pct.toFixed(2) + "%"; if (tx) tx.textContent = info; return; }
    LH.key = key;
    var c = S.chById[x.ch], ev = x.ev || {}, sp = splitTitle(x.raw);
    var main = ev.title || sp[0], sub = ev.title ? (ev.showNow === false ? "" : x.raw) : [sp[1], ev.label].filter(Boolean).join(" · ");
    var it = findItem([ev.ref, x.raw, sp[0], sp[0].replace(/\s*\(\d{4}\)$/, ""), sp[0].replace(/^WWE\s+/i, "")]);
    var art = ev.art || (it && (it.bg || it.poster)) || "", isP = !ev.art && it && !it.bg && it.poster;
    var logo = (c && (c.bug || c.logo)) || "";
    box.innerHTML = '<div class="hero-slide on lv">' +
      (art ? '<div class="hero-bg' + (isP ? " poster" : "") + '" style="background-image:url(\'' + esc(art) + '\')"></div>' : '<div class="hero-bg lv-wash"></div>') +
      (isP ? '<div class="hero-poster" style="background-image:url(\'' + esc(it.poster) + '\')"></div>' : (!art && logo ? '<img class="lv-biglogo" alt="" src="' + esc(logo) + '">' : "")) +
      '<div class="hero-copy"><div class="onair"><i></i>ON THE AIR</div>' +
      '<div class="lv-ch">' + (logo ? '<img alt="" src="' + esc(logo) + '">' : "") + "<span>Now on " + esc(c ? c.name : x.ch) + (c ? " · Ch " + c.n : "") + "</span></div>" +
      '<h1 class="hero-title' + (main.length > 26 ? " long" : "") + '">' + esc(main) + "</h1>" +
      (sub ? '<div class="lv-sub">' + esc(sub) + "</div>" : "") + (x.d ? '<div class="hero-sum lv-d">' + esc(x.d) + "</div>" : "") +
      '<div class="lv-prog"><div class="bar"><i style="width:' + pct.toFixed(2) + '%"></i></div><span>' + esc(info) + "</span></div>" +
      '<div class="btns"><button class="btn pri" data-ch="' + esc(x.ch) + '"><span class="ldot"></span>Watch Live</button><a class="btn sec" href="#/live">' + ICON.guide + "Full Guide</a></div></div></div>";
    /* a promo (e.g. a live event that is not a channel) that is on now rotates with the on-air special instead of hiding */
    var pr = promosNow(); clearInterval(LH.rot);
    if (pr.length) {
      var cur = $(".hero-slide", box); cur.classList.remove("on");
      box.insertAdjacentHTML("afterbegin", pr.map(function (p, i) { return promoSlide(p, !i, " lv"); }).join(""));
      LH.rot = setInterval(function () {
        if (!D.body.contains(box)) return clearInterval(LH.rot);
        if (D.hidden || (IS_TV && box.contains(D.activeElement))) return;
        var ss = $$(".hero-slide", box); if (ss.length < 2) return;
        var k = 0; ss.forEach(function (s, i) { if (s.classList.contains("on")) k = i; });
        ss[k].classList.remove("on"); ss[(k + 1) % ss.length].classList.add("on");
      }, 8000);
    }
    box.hidden = false; h.classList.add("on-air"); clearTimeout(heroTimer);
  }

  /* ---------- desktop: expanded info card on hover (mouse only, never on TV / touch) ---------- */
  (function () {
    if (IS_TV || !W.matchMedia || !W.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    var pop = null, tm = 0, cur = null;
    function close() { clearTimeout(tm); cur = null; if (pop) { var p = pop; pop = null; p.classList.remove("on"); setTimeout(function () { p.remove(); }, 220); } }
    function open(card) {
      var it = S.all[card.getAttribute("data-id")]; if (!it || W.innerWidth < 900) return;
      var r = card.getBoundingClientRect(), w = Math.max(r.width * 1.55, 340), x = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), W.innerWidth - w - 12);
      var href = "#/title/" + it.t + "/" + (it.t === "s" ? it.k : it.ci), a = titleArt(it), inL = myList().indexOf(it.id) >= 0;
      pop = D.createElement("div"); pop.className = "ipop"; pop.style.cssText = "left:" + x + "px;top:" + Math.max(70, r.top - 30) + "px;width:" + w + "px";
      pop.innerHTML = '<a class="ib" href="' + href + '" style="background-image:url(\'' + esc(it.bg || it.poster || "") + '\')' + (it.bg ? "" : ";background-position:center 25%") + '">' + (a ? '<img alt="" src="' + a.src + '">' : "") + "</a>" +
        '<div class="ic"><b>' + esc(it.n) + '</b><div class="im">' + (it.r ? '<span class="mchip star">★ ' + it.r.toFixed(1) + "</span>" : "") + "<span>" + esc(metaLine(it)) + '</span></div><p class="isum"></p>' +
        '<div class="ibt"><button class="btn pri sm" data-play="' + it.id + '">' + ICON.play + 'Play</button><button class="btn sec sm" data-list="' + it.id + '">' + (inL ? ICON.check : ICON.plus) + 'My List</button><a class="btn sec sm ic-i" href="' + href + '" aria-label="More info">' + ICON.info + "</a></div></div>";
      D.body.appendChild(pop);
      pop.addEventListener("mouseleave", close);
      synopsis(it).then(function (s) { var e = pop && $(".isum", pop); if (e) e.textContent = s; });
      requestAnimationFrame(function () { if (pop) pop.classList.add("on"); });
    }
    D.addEventListener("mouseover", function (e) {
      var c = e.target.closest && e.target.closest(".card[data-id]");
      if (pop && (e.target.closest(".ipop"))) return;
      if (c === cur) return;
      close(); if (!c) return; cur = c;
      tm = setTimeout(function () { if (cur === c && D.body.contains(c)) open(c); }, 520);
    });
    W.addEventListener("scroll", close, { passive: true });
    W.addEventListener("hashchange", close);
  })();

  /* ---------- boot ---------- */
  skeleton();
  Promise.all([
    J(RV + "odx/idx.json"), J("config/taxonomy.json"), J("config/hubs.json"),
    J("art.json")["catch"](function () { return { s: {}, m: {} }; }),
    J(RV + "guide.json")["catch"](function () { return { ch: [] }; }),
    J("art/titles.json")["catch"](function () { return { t: {} }; }),
    loadAvatars(),
    liveCfg().then(function (c) { LH.cfg = c || {}; })
  ]).then(function (r) {
    S.tl = r[5].t || {};
    build(r[0], r[1], r[2], r[3], r[4]);
    W.__cable5 = { S: S, whatsOn: whatsOn, P: function () { return P && { srcs: P.srcs, si: P.si, pos: P.pos && P.pos(), t: P.v.currentTime, rs: P.v.readyState, err: P.v.error && P.v.error.code, slate: P.slate }; } };
    devPicker(false);
    var api = { $: $, $$: $$, esc: esc, J: J, U5: U5, base: P5B, now: now, clock: clock, hm: hm, toast: toast, jget: jget, jset: jset, LS: LS, IS_TV: IS_TV, natHls: natHls, S: S,
      setView: setView, layer: layer, pinPad: pinPad, focusFirst: focusFirst, pfCur: pfCur, pf: function () { return PF; }, sfx: function () { return pfSfx ? pfSfx() : ""; },
      player: function () { return P; }, playChannel: X.playChannel, chJson: chJson, whatsOn: whatsOn, mx: mx, hlsLib: hlsLib, act: function (a) { if (P) act(a); }, route: route, ICON: ICON,
      guideData: guideData, progAt: progAt, progAfter: progAfter, goBack: function () { goBack(); } };
    for (var ak in api) X[ak] = api[ak];
    return hydrate().then(function () { X.ready = true; X.emit("p5:ready", {}); route(); pfLaunch(); migrateOld(); });
  })["catch"](function (e) {
    if (W.console) console.error(e);
    V.innerHTML = '<div class="page"><div class="page-h"><div><h1>Cable is warming up</h1><p>We couldn’t load the library just now. Retrying…</p></div></div></div>';
    setTimeout(function () { location.reload(); }, 5000);
  });
})();
