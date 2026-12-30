/* Cable Collectibles (2026-12-25, Chase). Plain ES5 (old Fire TV / TV WebViews). Loaded deferred after app.js and play.js.
   Cable+ members: now and then while they watch (a live channel or On Demand), a pop-up offers a digital pack of trading
   cards. Each card is a character from a show or movie in Cable's On Demand. The pack opens with a reveal (tear, flip,
   rarity glow); cards live on the viewer's Cable account (worker cable-play, collect.js) and show in My Collection
   (Settings row + a card in My Stuff): owned cards, counts, set completion.
   GOLDEN CABLE CARD (1 in 50 packs): a free month of Cable+ on the account, and the winner picks any On Demand movie to air
   on NBC at 8 PM ET; Chase approves it on /studio/play/, then it is booked in the next open NBC 8 PM slot automatically.
   Everything that decides anything (when a pack drops, what is in it, the Golden card, its month) happens on the server.
   Phones/computers: tap. TVs (Fire TV remote): arrows move, OK opens/flips, Back closes (CX modal keys).
   Never on Kids profiles, never After Dark. window.CABLE_CARDS = { open(), binder(), me(), _t } */
(function (W, D) {
  "use strict";
  if (W.CABLE_CARDS || !W.CX) return;
  var CX = W.CX, DAY = 864e5;
  var API = "https://cable-play.cable-tv.workers.dev";
  try { var qa = localStorage.getItem("cable_cards_api"); if (qa && /^https:\/\/cable-play-qa[\w-]*\.cable-tv\.workers\.dev$/.test(qa)) API = qa; } catch (e) {} // QA copies only
  var BASE = "collect/", META = null, BYID = {}, ME = null, meAt = 0, M = null, wsec = 0, pauseTill = 0, popBox = null;

  /* ---------- helpers ---------- */
  function esc(s) { return CX.esc(s); }
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lss(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function C() { return W.CABLE; }
  function isTV() { return CX.isTV(); }
  function kids() { try { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); } catch (e) { return false; } }
  function sess() { var s = lsg("hvplus_session", null); return s && typeof s.access_token === "string" && s.access_token.indexOf("cas_") === 0 && s.user ? s : null; }
  function tok() { var s = sess(); return s ? s.access_token : ""; }
  function ph() { var p = lsg("cable_perks", null); return p && typeof p.h === "string" && /^[0-9a-f]{6,16}$/.test(p.h) && p.until > Date.now() ? p.h : ""; }
  function toast(m, ms) { CX.toast(m, ms || 3200); }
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
  function xget(url, cb) { try { var r = new XMLHttpRequest(); r.open("GET", url, true); r.onload = function () { var j = null; try { j = JSON.parse(r.responseText); } catch (e) {} cb(j); }; r.onerror = function () { cb(null); }; r.send(); } catch (e) { cb(null); } }
  function meta(cb) {
    if (META) return cb(META);
    xget(BASE + "cards.json?v=1", function (j) { if (j && j.cards) { META = j; j.cards.forEach(function (c) { BYID[c.id] = c; }); BYID.golden = j.golden; } cb(META); });
  }
  function img(id) { return BASE + "c/" + id + ".webp"; }
  function thumb(id) { return BASE + "t/" + id + ".webp"; }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function etParts(sec) { // a Date whose local fields read as Eastern time (old WebViews without Intl time zones: US DST rule)
    var ms = sec * 1000, off;
    try { var p = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date(ms)), q = {};
      p.forEach(function (a) { q[a.type] = +a.value; }); return { y: q.year, mo: q.month - 1, d: q.day, h: q.hour % 24, mi: q.minute, wd: new Date(Date.UTC(q.year, q.month - 1, q.day)).getUTCDay() };
    } catch (e) { var dd = new Date(ms), y = dd.getUTCFullYear(), a = new Date(Date.UTC(y, 2, 8)), b = new Date(Date.UTC(y, 10, 1)), s = Date.UTC(y, 2, 8 + (7 - a.getUTCDay()) % 7, 7), f = Date.UTC(y, 10, 1 + (7 - b.getUTCDay()) % 7, 6);
      off = (ms >= s && ms < f ? -4 : -5) * 36e5; var t = new Date(ms + off); return { y: t.getUTCFullYear(), mo: t.getUTCMonth(), d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), wd: t.getUTCDay() }; }
  }
  function etWhen(sec) { var p = etParts(sec); return WD[p.wd] + ", " + MON[p.mo] + " " + p.d + " \u00b7 " + (p.h % 12 || 12) + ":" + (p.mi < 10 ? "0" : "") + p.mi + (p.h < 12 ? " AM" : " PM") + " ET"; }
  function fdate(ms) { var d = new Date(ms); return MON[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear(); }
  function hrsLeft(ms) { var h = Math.max(0, Math.round((ms - Date.now()) / 36e5)); return h >= 48 ? Math.round(h / 24) + " days" : h + (h === 1 ? " hour" : " hours"); }

  /* ---------- account state ---------- */
  function meLoad(cb) {
    if (!tok()) { ME = null; paintEntries(); return cb && cb(null); }
    api("GET", "/cards/me", null, function (err, j) { if (!err && j) { ME = j; meAt = Date.now(); } else if (j && j.error_code === "signin") ME = null; paintEntries(); if (cb) cb(ME, err); });
  }

  /* ---------- watching -> ticks (one per 5 min of real watching; the server decides when a pack drops) ---------- */
  function watching() {
    var c = C(); if (!c || !c.S || !c.S.started || D.hidden || c.S.asleep) return false;
    var S = c.S;
    if (S.vod) { if (S.vod.lr) return true; try { var r = c.G(S.vod.i); return !!(r && !/#ad$/.test(r[0] || "")); } catch (e) { return false; } }
    if (!S.playing || /^lock:/.test(S.playing) || S.mode === "settings") return false;
    var ch = c.CH && c.CH[S.ch]; return !!(ch && ch.id !== "afterdark" && !ch.adult);
  }
  function tick() {
    api("POST", "/cards/tick", { m: 5, ph: ph() }, function (err, j) {
      if (err || !j) return;
      if (j.plus === false || j.off) { pauseTill = Date.now() + 30 * 6e4; return; } // not Cable+ (or switched off): check again in 30 minutes
      if (j.pack) { if (ME) ME.pack = j.pack; maybePop(j.pack); paintEntries(); }
    });
  }
  setInterval(function () {
    if (!tok() || kids() || Date.now() < pauseTill || !watching()) return;
    if (ME && ME.pack && ME.pack.expires > Date.now()) maybePop(ME.pack); // a pack that dropped while the viewer wasn't watching (or a dialog was up)
    wsec += 30; if (wsec >= 300) { wsec = 0; tick(); }
  }, 30000);

  /* ---------- the pop-up ("A pack dropped!") ---------- */
  function maybePop(pk) {
    var seen = lsg("cable_cards_seen", []); if (!pk || seen.indexOf(pk.id) >= 0) return;
    if (M || popBox || CX.top() || !watching()) return; // never on top of another dialog; the next tick tries again
    seen.push(pk.id); lss("cable_cards_seen", seen.slice(-30));
    meta(function () { pop(pk); });
  }
  function pop(pk) {
    var html = '<div class="cc-pop-in"><div class="cc-mini" aria-hidden="true"><i></i></div><div class="cc-pop-t"><b>\u2726 A Cable Collectibles pack dropped!</b><span>5 cards of Cable\u2019s biggest stars \u00b7 1 in 50 hides the Golden Cable Card</span>' +
      '<div class="cc-pop-b"><button type="button" class="cx-f cx-b pri cx-auto" data-cc="popopen">Open pack</button><button type="button" class="cx-f cx-b" data-cc="poplater">Later</button></div></div></div>';
    var close, auto;
    if (isTV()) {
      var m = CX.modal({ cls: "cc-popm", label: "Card pack", onClose: function () { popBox = null; clearTimeout(auto); } });
      m.render(html); popBox = m.box; close = function () { m.close(); };
    } else {
      var b = D.createElement("div"); b.className = "cc-pop"; b.setAttribute("role", "dialog"); b.setAttribute("aria-label", "Card pack"); b.innerHTML = html; D.body.appendChild(b); popBox = b;
      close = function () { if (b.parentNode) b.parentNode.removeChild(b); popBox = null; clearTimeout(auto); };
    }
    popBox.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-cc]"); if (!t) return;
      var a = t.getAttribute("data-cc"); close();
      if (a === "popopen") openPack(pk.id); else toast("Your pack is waiting in Settings \u203a My Collection (" + hrsLeft(pk.expires) + " left).", 4500);
    });
    auto = setTimeout(function () { close(); }, 25000);
  }

  /* ---------- modal shell ---------- */
  function shell(cls, label, back) {
    if (M) M.m.close();
    M = { v: null, m: CX.modal({ cls: "cx-wide cc-ov " + (cls || ""), label: label, back: back || function () { M.m.close(); }, onClose: function () { M = null; } }) };
    M.m.box.addEventListener("click", function (e) { var t = e.target.closest && e.target.closest("[data-cc]"); if (t && M && M.on) M.on(t.getAttribute("data-cc"), t, e); });
    return M;
  }
  function render(html, focus) { if (M) M.m.render('<button type="button" class="cx-x cx-f" data-cc="close" aria-label="Close">\u2715</button>' + html, focus); }

  /* ---------- pack opening ---------- */
  function cardFace(c, big) {
    var m = BYID[c.id] || {};
    return '<img src="' + (big ? img(c.id) : thumb(c.id)) + '" alt="' + esc(c.id === "golden" ? "Golden Cable Card" : (m.character + " \u00b7 " + m.title)) + '"' + (big ? "" : ' loading="lazy"') + ">";
  }
  function openPack(id) {
    if (!tok()) return toast("Sign in to open packs.");
    meta(function () {
      shell("cc-open", "Open your pack");
      var st = { id: id, cards: null, k: -1, flipped: false, busy: false, golden: null };
      M.on = function (a) {
        if (a === "close") return M.m.close();
        if (a === "tear" && !st.busy) return tear();
        if (a === "card") return step();
        if (a === "skip") { st.k = st.cards.length; return summary(); }
        if (a === "binder") return binder();
        if (a === "pick") return picker(st.golden && st.golden.id);
        if (a === "done") return M.m.close();
      };
      M.m.back = function () { if (st.cards && st.k < st.cards.length) toast("Your cards are saved in My Collection."); M.m.close(); };
      render('<div class="cc-stage"><div class="cc-pack" aria-hidden="true"><div class="cc-pack-top"></div><div class="cc-pack-body"><img src="cable-logo-mono-w.png" alt=""><b>COLLECTIBLES</b><span>SERIES 1 \u00b7 5 CARDS</span></div><i class="cc-shine"></i></div>' +
        '<button type="button" class="cx-f cx-b pri cx-auto cc-big" data-cc="tear">Tear it open</button><div class="cc-hint">' + (isTV() ? "Press OK to open" : "Tap to open") + "</div></div>");
      function tear() {
        st.busy = true; var stage = M.m.box.querySelector(".cc-stage"); if (stage) stage.className += " tearing";
        var t0 = Date.now();
        api("POST", "/cards/open", { id: id, ph: ph() }, function (err, j) {
          if (!M) return;
          if (err) { st.busy = false; render('<div class="cc-stage"><div class="cc-err">' + esc(err) + '</div><button type="button" class="cx-f cx-b cx-auto" data-cc="done">Close</button></div>'); return; }
          st.cards = j.cards || []; st.golden = j.golden; ME = j; meAt = Date.now(); paintEntries();
          if (j.golden && j.plus_until && W.CABLE_PERKS && W.CABLE_PERKS._ptsSet) try { W.CABLE_PERKS._ptsSet(j.plus_until, sess().user.id, "golden"); } catch (e) {}
          st.cards.forEach(function (c) { var i = new Image(); i.src = img(c.id); });
          setTimeout(function () { st.k = 0; st.flipped = false; show(); }, Math.max(0, 900 - (Date.now() - t0)));
        });
      }
      function show() {
        var c = st.cards[st.k], left = st.cards.length - st.k - 1;
        render('<div class="cc-stage cc-rev"><div class="cc-count">Card ' + (st.k + 1) + " of " + st.cards.length + '</div><button type="button" class="cx-f cx-auto cc-card r-' + c.r + '" data-cc="card" aria-label="Flip card"><span class="cc-fl"><span class="cc-back"><img src="cable-logo-mono-w.png" alt=""></span><span class="cc-face">' + cardFace(c, true) + "</span></span></button>" +
          (left > 0 ? '<div class="cc-under" aria-hidden="true">' + new Array(Math.min(left, 4) + 1).join("<i></i>") + "</div>" : "") +
          '<div class="cc-hint">' + (isTV() ? "Press OK to flip" : "Tap the card to flip it") + "</div>" + (st.k > 0 ? "" : '<button type="button" class="cx-f cc-skip" data-cc="skip">Skip to all cards</button>') + "</div>", ".cc-card");
      }
      function step() {
        var el = M.m.box.querySelector(".cc-card"); if (!el) return;
        var c = st.cards[st.k];
        if (!st.flipped) {
          st.flipped = true; el.className += " flipped"; var hint = M.m.box.querySelector(".cc-hint");
          if (hint) hint.innerHTML = (c.r === "golden" ? "<b class=\"cc-gold-t\">GOLDEN CABLE CARD!</b> A free month of Cable+ is on, and you pick a movie for NBC prime time." : (c.new ? '<b class="cc-new">NEW</b> ' : "") + esc(lbl(c))) + "<br><small>" + (isTV() ? "OK for the next card" : "Tap for the next card") + "</small>";
          if (c.r === "epic" || c.r === "golden") burst(el, c.r);
          return;
        }
        st.k++; st.flipped = false;
        if (st.k >= st.cards.length) return summary();
        el.className += " out"; setTimeout(function () { if (M) show(); }, 260);
      }
      function lbl(c) { var m = BYID[c.id] || {}; return (m.character || "") + " \u00b7 " + (m.title || "") + " \u00b7 " + ({ common: "Common", rare: "Rare", epic: "Epic" }[c.r] || ""); }
      function summary() {
        var g = st.golden, h = '<div class="cc-h">' + (g ? "\u2728 You pulled the Golden Cable Card!" : "Your new cards") + "</div>";
        if (g) h += '<div class="cc-gold-box"><b>A free month of Cable+ is on your account' + (g.plus_until ? " (through " + fdate(g.plus_until) + ")" : "") + ".</b><span>And you get to pick any On Demand movie to air on NBC at 8 PM ET. Once it\u2019s approved, it goes in the next open night and you\u2019ll see the date and time in My Collection.</span></div>";
        h += '<div class="cc-sum">' + st.cards.map(function (c) { return '<div class="cc-sc r-' + c.r + '">' + cardFace(c) + (c.new ? '<b class="cc-new">NEW</b>' : "") + "</div>"; }).join("") + "</div>";
        h += '<div class="cc-row">' + (g ? '<button type="button" class="cx-f cx-b pri cx-auto" data-cc="pick">\ud83c\udfac Pick your NBC movie</button>' : "") +
          '<button type="button" class="cx-f cx-b' + (g ? "" : " pri cx-auto") + '" data-cc="binder">My Collection \u00b7 ' + (ME ? ME.have : "") + "/" + (ME ? ME.total : 50) + '</button><button type="button" class="cx-f cx-b" data-cc="done">Done</button></div>';
        render('<div class="cc-stage cc-end">' + h + "</div>");
      }
    });
  }
  function burst(el, r) {
    var b = D.createElement("div"); b.className = "cc-burst " + (r === "golden" ? "gold" : "epic"); var h = "";
    for (var i = 0; i < 26; i++) h += '<i style="--a:' + Math.round(i * 360 / 26) + "deg;--d:" + (120 + Math.round(Math.random() * 160)) + 'px"></i>';
    b.innerHTML = h; (el.parentNode || D.body).appendChild(b); setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 1600);
  }

  /* ---------- My Collection (binder) ---------- */
  var STATE = { pick: "Pick your movie", pending: "Waiting for approval", approved: "Approved \u00b7 booking it on NBC", scheduled: "On NBC", aired: "Aired on NBC" };
  function goldLine(g) {
    var s = STATE[g.state] || g.state, t = g.od ? esc(g.od.title) : "";
    if (g.state === "scheduled") s = "Airs on NBC \u00b7 " + etWhen(g.start);
    if (g.state === "aired") s = "Aired on NBC \u00b7 " + etWhen(g.start);
    return '<div class="cc-gl"><img src="' + thumb("golden") + '" alt=""><span><b>Golden Cable Card \u00b7 ' + esc(fdate(g.won)) + "</b><small>" + (t ? t + " \u00b7 " : "") + esc(s) + "</small>" + (g.note ? '<small class="cc-note">' + esc(g.note) + "</small>" : "") + "</span>" +
      (g.state === "pick" || g.state === "pending" ? '<button type="button" class="cx-f cx-b pri" data-cc="pick:' + esc(g.id) + '">' + (g.od ? "Change movie" : "Pick your movie") + "</button>" : "") + "</div>";
  }
  function binder(arg) {
    meta(function () {
      shell("cc-binder", "My Collection");
      M.on = function (a, t) {
        if (a === "close") return M.m.close();
        if (a === "signin") { M.m.close(); setTimeout(function () { var c = C(); if (c && c.openOD && c.screens && c.screens.accountScreen) c.openOD(c.screens.accountScreen()); }, 60); return; }
        if (a === "openpack" && ME && ME.pack) return openPack(ME.pack.id);
        if (a.indexOf("pick:") === 0) return picker(a.slice(5));
        if (a.indexOf("card:") === 0) return detail(a.slice(5));
        if (a === "list") return paint();
      };
      M.m.back = function () { if (M.v === "detail") return paint('[data-cc="card:' + M.cur + '"]'); M.m.close(); };
      function paint(focus) {
        M.v = "list";
        var h = '<div class="cc-h">My Collection</div><div class="cc-sub">Cable Collectibles \u00b7 Series 1</div>';
        if (!tok()) { render(h + '<div class="cc-box"><b>Sign in to collect</b><span>Your cards are kept on your free Cable account, so they follow you to every device.</span><button type="button" class="cx-f cx-b pri cx-auto" data-cc="signin">Sign in</button></div>' + grid({}), focus); return; }
        if (!ME) { render(h + '<div class="cc-busy">Loading your cards\u2026</div>'); return; }
        var have = ME.have || 0, pct = Math.round(have / (ME.total || 50) * 100), by = ME.by || {}, tt = ME.totals || {};
        h += '<div class="cc-prog"><div class="cc-pn"><b>' + have + "</b><span>of " + (ME.total || 50) + ' cards</span></div><div class="cc-pb"><div class="cc-bar"><i style="width:' + pct + '%"></i></div><div class="cc-chips">' +
          '<span class="r-common">Common ' + (by.common || 0) + "/" + (tt.common || 25) + '</span><span class="r-rare">Rare ' + (by.rare || 0) + "/" + (tt.rare || 15) + '</span><span class="r-epic">Epic ' + (by.epic || 0) + "/" + (tt.epic || 10) + "</span></div>" +
          (have >= (ME.total || 50) ? '<div class="cc-done">\ud83c\udfc6 Set complete!</div>' : "") + "</div></div>";
        if (ME.pack) h += '<div class="cc-packbar"><div class="cc-mini" aria-hidden="true"><i></i></div><span><b>You have an unopened pack</b><small>' + hrsLeft(ME.pack.expires) + ' left to open it</small></span><button type="button" class="cx-f cx-b pri cx-auto" data-cc="openpack">Open pack</button></div>';
        if (ME.golden && ME.golden.length) h += '<div class="cc-golds">' + ME.golden.map(goldLine).join("") + "</div>";
        if (!have && !ME.pack) h += '<div class="cc-box"><b>Packs drop while you watch</b><span>Cable+ members get a pack now and then while watching a channel or On Demand: 5 cards of Cable\u2019s biggest stars, and 1 in 50 packs hides the Golden Cable Card.</span></div>';
        render(h + grid(ME.owned || {}), focus);
      }
      function detail(id) {
        var m = BYID[id] || {}, n = (ME && ME.owned && ME.owned[id]) || 0; M.v = "detail"; M.cur = id;
        render('<div class="cc-det"><div class="cc-dimg r-' + esc(m.rarity) + '">' + cardFace({ id: id }, true) + '</div><div class="cc-dtx"><div class="cc-h">' + esc(m.character) + '</div><div class="cc-sub">played by ' + esc(m.actor) + "</div><p>" + esc(m.title) + " (" + esc(m.year) + ") \u00b7 On Demand on Cable</p><p>#" + m.no + " of 50 \u00b7 " + esc(cap(m.rarity)) + " \u00b7 you have " + n + "</p>" +
          '<button type="button" class="cx-f cx-b pri cx-auto" data-cc="list">\u2039 Back to My Collection</button></div></div>');
      }
      function grid(o) {
        return '<div class="cc-grid">' + META.cards.map(function (c) {
          var n = o[c.id] || 0;
          if (!n) return '<button type="button" class="cx-f cc-slot miss r-' + c.rarity + '" data-cc="miss" aria-label="Card ' + c.no + ', not collected yet"><b>#' + c.no + "</b><span>" + cap(c.rarity) + "</span></button>";
          return '<button type="button" class="cx-f cc-slot r-' + c.rarity + '" data-cc="card:' + c.id + '" aria-label="' + esc(c.character + ", " + c.title + ", you have " + n) + '"><img src="' + thumb(c.id) + '" alt="" loading="lazy">' + (n > 1 ? "<em>\u00d7" + n + "</em>" : "") + "</button>";
        }).join("") + "</div>";
      }
      paint(); if (tok()) meLoad(function () { if (M && M.v === "list") paint(); });
    });
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }

  /* ---------- Golden Cable Card: pick the NBC movie ---------- */
  var MOV = null;
  function movies(cb) {
    if (MOV) return cb(MOV);
    var c = C(), src = (W.__cbeta && W.__cbeta.x) || "search/odx.json";
    xget(src, function (j) {
      if (!j || !j.movies) return cb(null);
      var go = function () {
        var out = [], seen = {};
        j.movies.forEach(function (m) {
          var i = m[0], r = c && c.G ? c.G(i) : null; if (!r || !r[1]) return;
          if (W.cbYT ? W.cbYT(r) : (!/^https?:/.test(r[0] || "") || /#ad$/.test(r[0]))) return;
          var k = String(r[1]).toLowerCase(); if (seen[k]) return; seen[k] = 1;
          out.push({ i: i, t: r[1], y: r[8] || 0, d: r[2] || 0 });
        });
        out.sort(function (a, b) { return a.t < b.t ? -1 : a.t > b.t ? 1 : 0; }); MOV = out; cb(out);
      };
      try { var p = c && c.odLoad ? c.odLoad() : null; if (p && p.then) p.then(go, go); else go(); } catch (e) { go(); }
    });
  }
  function picker(gid) {
    shell("cc-pick", "Pick your NBC movie");
    var q = "", chosen = null;
    M.on = function (a, t) {
      if (a === "close") return M.m.close();
      if (a.indexOf("k:") === 0) { var k = a.slice(2); q = k === "del" ? q.slice(0, -1) : k === "clr" ? "" : (q + (k === "sp" ? " " : k)).slice(0, 30); return paint('[data-cc="' + a + '"]'); }
      if (a.indexOf("m:") === 0) { chosen = MOV[+a.slice(2)]; return confirmV(); }
      if (a === "yes") return send();
      if (a === "no") { chosen = null; return paint(); }
      if (a === "binder") return binder();
    };
    M.m.back = function () { if (chosen) { chosen = null; return paint(); } binder(); };
    function list() {
      if (!MOV) return '<div class="cc-busy">Loading On Demand movies\u2026</div>';
      var w = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
      for (var i = 0; i < MOV.length && out.length < 40; i++) { var t = MOV[i].t.toLowerCase(), okk = true; for (var j = 0; j < w.length; j++) if (t.indexOf(w[j]) < 0) { okk = false; break; } if (okk) out.push(i); }
      if (!out.length) return '<div class="cc-empty">No On Demand movie matches \u201c' + esc(q) + "\u201d.</div>";
      return '<div class="cc-ml">' + out.map(function (i) { var m = MOV[i]; return '<button type="button" class="cx-f cc-mi" data-cc="m:' + i + '"><b>' + esc(m.t) + "</b><small>" + (m.d ? Math.floor(m.d / 3600) + "h " + Math.round(m.d % 3600 / 60) + "m" : "") + "</small></button>"; }).join("") + "</div>";
    }
    function keys() {
      var K = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");
      return '<div class="cc-keys">' + K.map(function (k) { return '<button type="button" class="cx-f cc-key" data-cc="k:' + k.toLowerCase() + '">' + k + "</button>"; }).join("") +
        '<button type="button" class="cx-f cc-key wide" data-cc="k:sp">Space</button><button type="button" class="cx-f cc-key wide" data-cc="k:del">\u232b Delete</button><button type="button" class="cx-f cc-key wide" data-cc="k:clr">Clear</button></div>';
    }
    function paint(focus) {
      var h = '<div class="cc-h">\ud83c\udfac Pick your NBC movie</div><div class="cc-sub">Any movie in Cable On Demand. It airs on NBC at 8 PM ET in the next open night after it\u2019s approved.</div>';
      if (isTV()) h += '<div class="cc-q">' + (q ? esc(q) : '<span class="ph">Type a title</span>') + '<i class="cc-car"></i></div>' + keys();
      else h += '<input class="cx-f cc-in cx-auto" type="search" placeholder="Search On Demand movies" value="' + esc(q) + '" autocomplete="off" aria-label="Search On Demand movies">';
      render(h + '<div class="cc-res">' + list() + "</div>", focus || (isTV() ? '[data-cc="k:a"]' : ".cc-in"));
      var inp = M.m.box.querySelector(".cc-in");
      if (inp) { inp.addEventListener("input", function () { q = inp.value; var r = M.m.box.querySelector(".cc-res"); if (r) r.innerHTML = list(); }); }
    }
    function confirmV() {
      render('<div class="cc-h">Air \u201c' + esc(chosen.t) + '\u201d on NBC?</div><div class="cc-sub">' + (chosen.d ? Math.floor(chosen.d / 3600) + "h " + Math.round(chosen.d % 3600 / 60) + "m \u00b7 " : "") + "8 PM ET on the next open night once it\u2019s approved. You can change your pick until then.</div>" +
        '<div class="cc-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cc="yes">Yes, pick this movie</button><button type="button" class="cx-f cx-b" data-cc="no">Choose another</button></div>');
    }
    function send() {
      api("POST", "/cards/golden/pick", { gid: gid, i: chosen.i, title: chosen.t, year: chosen.y, dur: chosen.d }, function (err, j) {
        if (!M) return;
        if (err) { render('<div class="cc-err">' + esc(err) + '</div><div class="cc-row"><button type="button" class="cx-f cx-b cx-auto" data-cc="no">Back</button></div>'); return; }
        meLoad();
        render('<div class="cc-h">\u2705 Picked: ' + esc(chosen.t) + '</div><div class="cc-sub">It\u2019s waiting for approval. Once it\u2019s approved it\u2019s booked on NBC at 8 PM ET, and My Collection shows the date and time.</div><div class="cc-row"><button type="button" class="cx-f cx-b pri cx-auto" data-cc="binder">My Collection</button></div>');
      });
    }
    paint(); movies(function () { if (M && !chosen) paint(); });
  }

  /* ---------- entry points: Settings row, My Stuff card ---------- */
  CX.row(function () { if (kids()) return null; return ["ccards", "My Collection \u00b7 Cable Collectibles", ME ? (ME.pack ? "1 pack to open" : ME.have + "/" + ME.total + " cards") : tok() ? "Open" : "Sign in to collect"]; });
  CX.act("ccards", function () { binder(); });
  function paintEntries() {
    try { CX.settingsRe("ccards"); } catch (e) {}
    var mn = D.getElementById("mine"), c = C(); if (!mn || !c || !c.S || c.S.mode !== "mine" || kids()) return;
    var html = '<span class="cc-mi2"><img src="' + thumb("golden") + '" alt=""></span><span class="cp-mt"><b>My Collection</b><small>' + (ME ? (ME.pack ? "\ud83c\udfb4 A pack is waiting \u00b7 " : "") + ME.have + " of " + ME.total + " Cable Collectibles" : tok() ? "Cable Collectibles \u00b7 Series 1" : "Cable Collectibles \u00b7 sign in to collect") + '</small></span><span class="cp-mg">Open \u203a</span>';
    var el = mn.querySelector(".cc-mine");
    if (el) { if (el.getAttribute("data-h") !== html) { el.innerHTML = html; el.setAttribute("data-h", html); } return; }
    var after = mn.querySelector(".cp-mine"), h1 = mn.querySelector("h1"), ref = after || h1;
    el = D.createElement("button"); el.type = "button"; el.className = "li f cp-mine cc-mine"; el.innerHTML = html; el.setAttribute("data-h", html);
    if (ref && ref.parentNode) ref.parentNode.insertBefore(el, ref.nextSibling); else mn.insertBefore(el, mn.firstChild);
  }
  D.addEventListener("click", function (e) { var b = e.target && e.target.closest ? e.target.closest(".cc-mine") : null; if (!b) return; e.preventDefault(); e.stopPropagation(); binder(); }, true);
  function watchMine() {
    var mn = D.getElementById("mine"); if (!mn || !W.MutationObserver) return false;
    new MutationObserver(function () { if (!mn.querySelector(".cc-mine")) setTimeout(paintEntries, 30); }).observe(mn, { childList: true, subtree: true });
    return true;
  }

  /* ---------- styles ---------- */
  (function css() {
    var st = D.createElement("style");
    st.textContent =
      ".cc-ov .cx-box{width:min(980px,100%)}html .cx-ov.cc-ov .cx-box,html .cx-ov.cc-popm .cx-box{background:radial-gradient(120% 80% at 50% 0%,#1b2140,#0a0c16 70%)!important;color:#f4f5fb!important;border:1px solid rgba(245,200,90,.35);box-shadow:0 1.5rem 4rem rgba(0,0,0,.6)!important}html .cx-ov.cc-popm .cx-box{background:radial-gradient(120% 120% at 0% 0%,#2a1f5c,#0d1022)!important}" +
      ".cc-ov .cx-x{color:#fff}.cc-h{font-weight:800;font-size:1.5rem;margin:.6rem 0 .2rem;letter-spacing:-.01em}.cc-sub{opacity:.75;margin-bottom:.9rem}" +
      ".cc-row{display:flex;gap:.6rem;flex-wrap:wrap;justify-content:center;margin-top:1rem}.cc-big{font-size:1.2rem;padding:.85rem 1.8rem}" +
      ".cc-ov .cx-b{border-radius:999px}.cc-ov .cx-b.pri{background:linear-gradient(90deg,#f5c84a,#ff8a3d);color:#1a1205;border:0;font-weight:800}" +
      ".cc-ov .cx-f.cx-on{outline:none;box-shadow:0 0 0 3px #7cc4ff,0 0 24px rgba(124,196,255,.55)}" +
      ".cc-stage{display:flex;flex-direction:column;align-items:center;gap:.9rem;padding:1rem 0 .5rem;min-height:min(78vh,720px);justify-content:center;position:relative;perspective:1400px}" +
      ".cc-hint{opacity:.8;text-align:center;font-size:.95rem;min-height:2.6em;max-width:34rem}.cc-hint small{opacity:.7}.cc-count{letter-spacing:.14em;text-transform:uppercase;font-size:.78rem;opacity:.7}" +
      /* the foil pack */
      ".cc-pack{position:relative;width:min(56vw,250px);aspect-ratio:5/7.4;border-radius:14px;background:linear-gradient(135deg,#2b3a8f,#7b2ff7 35%,#ff4fa3 55%,#f5c84a 75%,#38d1ff);box-shadow:0 1.4rem 3rem rgba(0,0,0,.6),inset 0 0 0 3px rgba(255,255,255,.35);overflow:hidden;animation:ccfloat 3s ease-in-out infinite}" +
      ".cc-pack-top{position:absolute;left:0;right:0;top:0;height:13%;background:repeating-linear-gradient(90deg,rgba(255,255,255,.35) 0 6px,rgba(255,255,255,.1) 6px 12px);border-bottom:2px dashed rgba(255,255,255,.7);transition:transform .7s cubic-bezier(.3,1.4,.6,1),opacity .7s}" +
      ".cc-pack-body{position:absolute;inset:16% 8% 8%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.4rem;background:rgba(8,10,30,.55);border-radius:10px;border:1px solid rgba(255,255,255,.4)}" +
      ".cc-pack-body img{width:70%;filter:drop-shadow(0 2px 6px rgba(0,0,0,.6))}.cc-pack-body b{letter-spacing:.22em;font-size:.95rem}.cc-pack-body span{font-size:.7rem;letter-spacing:.14em;opacity:.85}" +
      ".cc-shine{position:absolute;inset:-40%;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.55) 50%,transparent 60%);animation:ccshine 2.6s linear infinite}" +
      ".tearing .cc-pack-top{transform:translate(40%,-160%) rotate(28deg);opacity:0}.tearing .cc-pack{animation:ccshake .5s ease-in-out 2}.tearing .cc-big{visibility:hidden}" +
      "@keyframes ccfloat{50%{transform:translateY(-8px) rotate(-1deg)}}@keyframes ccshine{0%{transform:translateX(-60%)}100%{transform:translateX(60%)}}@keyframes ccshake{25%{transform:rotate(-3deg)}75%{transform:rotate(3deg)}}" +
      /* a card: 3D flip */
      ".cc-card{position:relative;width:min(70vw,330px,calc((78vh - 9rem) * .714));aspect-ratio:5/7;padding:0;border:0;background:none;cursor:pointer;border-radius:22px;animation:ccin .45s cubic-bezier(.2,1.2,.4,1)}" +
      ".cc-fl{position:absolute;top:0;left:0;right:0;bottom:0;transform-style:preserve-3d;transition:transform .7s cubic-bezier(.4,.2,.2,1)}.cc-card.flipped .cc-fl{transform:rotateY(180deg)}" +
      ".cc-back,.cc-face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:22px;overflow:hidden}" +
      ".cc-back{display:flex;align-items:center;justify-content:center;background:repeating-radial-gradient(circle at 50% 50%,#1d2a66 0 10px,#131b45 10px 20px);box-shadow:inset 0 0 0 6px #c9d2ff33,inset 0 0 0 10px #0b1030}" +
      ".cc-back img{width:58%;opacity:.9}.cc-face{transform:rotateY(180deg)}.cc-face img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".cc-card.out{transition:transform .26s ease-in,opacity .26s;transform:translateX(-120%) rotate(-12deg);opacity:0}" +
      "@keyframes ccin{from{transform:translateY(40px) scale(.9);opacity:0}}" +
      ".cc-card.flipped.r-common{box-shadow:0 0 30px rgba(220,226,240,.45)}.cc-card.flipped.r-rare{box-shadow:0 0 40px rgba(60,170,255,.85);animation:ccpulse 1.6s ease-in-out infinite}" +
      ".cc-card.flipped.r-epic:before,.cc-card.flipped.r-golden:before{content:'';position:absolute;inset:-14px;border-radius:30px;background:conic-gradient(from var(--a,0deg),#a23cff,#ff4fa3,#ffc83d,#38d1ff,#a23cff);filter:blur(14px);animation:ccspin 2.2s linear infinite;z-index:-1}" +
      ".cc-card.flipped.r-golden:before{background:conic-gradient(#fff3b0,#c98e1c,#ffe27a,#8a5a00,#fff3b0)}" +
      "@keyframes ccpulse{50%{box-shadow:0 0 70px rgba(60,170,255,1)}}@keyframes ccspin{to{transform:rotate(360deg)}}" +
      ".cc-under{position:relative;height:10px;width:min(60vw,280px);margin-top:-.6rem}.cc-under i{position:absolute;left:4%;right:4%;height:8px;border-radius:0 0 10px 10px;background:#1a2356;border:1px solid #33407a}.cc-under i:nth-child(2){top:4px;left:7%;right:7%}.cc-under i:nth-child(3){top:8px;left:10%;right:10%}" +
      ".cc-skip{background:none;border:0;color:inherit;opacity:.65;text-decoration:underline;font:inherit;font-size:.85rem;cursor:pointer;padding:.3rem .6rem;border-radius:8px}" +
      ".cc-new{display:inline-block;background:#3ddc84;color:#062;font-weight:900;font-size:.72rem;letter-spacing:.1em;padding:.15rem .45rem;border-radius:6px;vertical-align:1px}" +
      ".cc-gold-t{color:#ffd45a;font-size:1.15rem;letter-spacing:.06em}" +
      ".cc-burst{position:absolute;left:50%;top:45%;width:0;height:0;pointer-events:none;z-index:5}.cc-burst i{position:absolute;width:10px;height:10px;border-radius:2px;background:#ffd45a;transform:rotate(var(--a)) translateY(0);animation:ccb 1.4s cubic-bezier(.1,.8,.3,1) forwards}" +
      ".cc-burst.epic i:nth-child(3n){background:#a23cff}.cc-burst.epic i:nth-child(3n+1){background:#38d1ff}.cc-burst.epic i:nth-child(3n+2){background:#ff4fa3}.cc-burst.gold i:nth-child(2n){background:#fff3b0}" +
      "@keyframes ccb{to{transform:rotate(var(--a)) translateY(calc(-1 * var(--d))) rotate(200deg);opacity:0}}" +
      ".cc-end .cc-h{text-align:center}.cc-sum{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:.6rem;width:100%;max-width:820px}" +
      ".cc-sc{position:relative;border-radius:12px;overflow:hidden;aspect-ratio:5/7}.cc-sc img{width:100%;height:100%;object-fit:cover;display:block}.cc-sc .cc-new{position:absolute;top:6px;right:6px}" +
      ".cc-sc.r-epic{box-shadow:0 0 18px rgba(162,60,255,.8)}.cc-sc.r-rare{box-shadow:0 0 14px rgba(60,170,255,.7)}.cc-sc.r-golden{box-shadow:0 0 22px rgba(255,212,90,.95)}" +
      ".cc-gold-box{display:flex;flex-direction:column;gap:.35rem;background:linear-gradient(135deg,rgba(255,212,90,.22),rgba(201,142,28,.12));border:1px solid rgba(255,212,90,.6);border-radius:14px;padding:.9rem 1.1rem;max-width:760px;text-align:center}.cc-gold-box span{opacity:.85;line-height:1.4}" +
      ".cc-err{background:rgba(232,23,63,.18);border-radius:10px;padding:.8rem 1rem}" +
      /* binder */
      ".cc-prog{display:flex;gap:1.1rem;align-items:center;flex-wrap:wrap;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:.9rem 1.1rem}" +
      ".cc-pn b{display:block;font-size:2.4rem;font-weight:900;line-height:1}.cc-pn span{font-size:.78rem;letter-spacing:.1em;text-transform:uppercase;opacity:.75}.cc-pb{flex:1;min-width:200px;display:flex;flex-direction:column;gap:.45rem}" +
      ".cc-bar{height:10px;border-radius:10px;background:rgba(255,255,255,.12);overflow:hidden}.cc-bar i{display:block;height:100%;background:linear-gradient(90deg,#38d1ff,#a23cff,#ffc83d)}" +
      ".cc-chips{display:flex;gap:.4rem;flex-wrap:wrap}.cc-chips span{font-size:.8rem;font-weight:700;padding:.2rem .6rem;border-radius:999px;background:rgba(255,255,255,.1)}.cc-chips .r-rare{color:#7cc4ff}.cc-chips .r-epic{color:#d9a2ff}.cc-done{font-weight:800;color:#ffd45a}" +
      ".cc-packbar,.cc-gl{display:flex;align-items:center;gap:.9rem;margin:.7rem 0;padding:.7rem .9rem;border-radius:14px;background:linear-gradient(135deg,rgba(123,47,247,.28),rgba(255,79,163,.18));border:1px solid rgba(255,255,255,.18)}" +
      ".cc-packbar span,.cc-gl span{flex:1;display:flex;flex-direction:column}.cc-packbar small,.cc-gl small{opacity:.8}.cc-gl{background:linear-gradient(135deg,rgba(255,212,90,.2),rgba(120,80,0,.2));border-color:rgba(255,212,90,.5)}.cc-gl img{width:46px;border-radius:6px}.cc-note{color:#ffb38a}" +
      ".cc-mini{width:40px;height:56px;border-radius:6px;flex:none;background:linear-gradient(135deg,#2b3a8f,#7b2ff7 35%,#ff4fa3 55%,#f5c84a 75%,#38d1ff);position:relative;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.4)}.cc-mini i{position:absolute;inset:-40%;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.6) 50%,transparent 60%);animation:ccshine 2.2s linear infinite}" +
      ".cc-box{display:flex;flex-direction:column;gap:.45rem;align-items:flex-start;border:1px dashed rgba(255,255,255,.3);border-radius:14px;padding:.9rem 1.1rem;margin:.7rem 0}.cc-box span{opacity:.8;line-height:1.4}" +
      ".cc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:.55rem;margin-top:1rem}" +
      ".cc-slot{position:relative;aspect-ratio:5/7;border-radius:10px;overflow:hidden;padding:0;border:0;cursor:pointer;background:#141a33;color:inherit;font:inherit}.cc-slot img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".cc-slot em{position:absolute;right:5px;bottom:5px;font-style:normal;font-weight:900;font-size:.78rem;background:rgba(0,0,0,.75);padding:.1rem .4rem;border-radius:6px}" +
      ".cc-slot.miss{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.2rem;border:2px dashed rgba(255,255,255,.18);background:repeating-linear-gradient(45deg,#121733 0 8px,#0f1430 8px 16px)}.cc-slot.miss b{font-size:1.2rem;opacity:.6}.cc-slot.miss span{font-size:.7rem;opacity:.5;text-transform:uppercase;letter-spacing:.1em}" +
      ".cc-slot.miss.r-rare{border-color:rgba(60,170,255,.35)}.cc-slot.miss.r-epic{border-color:rgba(162,60,255,.45)}" +
      ".cc-det{display:flex;gap:1.4rem;align-items:center;flex-wrap:wrap;justify-content:center;padding:1rem 0}.cc-dimg{width:min(78vw,340px);border-radius:20px;overflow:hidden}.cc-dimg img{width:100%;display:block}.cc-dimg.r-epic{box-shadow:0 0 34px rgba(162,60,255,.8)}.cc-dimg.r-rare{box-shadow:0 0 26px rgba(60,170,255,.7)}" +
      ".cc-dtx{flex:1;min-width:240px;max-width:380px}.cc-dtx p{opacity:.85;margin:.4rem 0}.cc-busy,.cc-empty{opacity:.75;padding:1rem 0}" +
      /* picker */
      ".cc-in{width:100%;box-sizing:border-box;font:inherit;font-size:1.05rem;padding:.75rem 1rem;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:inherit}" +
      ".cc-q{font-size:1.4rem;font-weight:700;padding:.45rem .8rem;border-radius:10px;background:rgba(255,255,255,.1);margin-bottom:.6rem;min-height:2.2rem}.cc-q .ph{opacity:.45;font-weight:400}.cc-car{display:inline-block;width:2px;height:1.2em;background:currentColor;vertical-align:-3px;margin-left:2px;animation:ccbl 1s steps(2) infinite}@keyframes ccbl{50%{opacity:0}}" +
      ".cc-keys{display:grid;grid-template-columns:repeat(12,1fr);gap:.3rem;margin-bottom:.6rem}.cc-key{font:inherit;font-weight:700;color:inherit;padding:.5rem 0;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);cursor:pointer}.cc-key.wide{grid-column:span 4}" +
      ".cc-res{margin-top:.6rem}.cc-ml{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.4rem}.cc-mi{display:flex;justify-content:space-between;gap:.6rem;align-items:center;text-align:left;padding:.65rem .85rem;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;font:inherit;cursor:pointer}.cc-mi small{opacity:.65;white-space:nowrap}" +
      /* pop-up */
      ".cc-pop{position:fixed;right:max(1rem,env(safe-area-inset-right,0px));bottom:max(5.5rem,calc(env(safe-area-inset-bottom,0px) + 5rem));z-index:2147481000;width:min(400px,calc(100vw - 2rem));background:radial-gradient(120% 120% at 0% 0%,#2a1f5c,#0d1022);color:#f4f5fb;border:1px solid rgba(245,200,90,.6);border-radius:18px;padding:.9rem 1rem;box-shadow:0 1rem 3rem rgba(0,0,0,.55),0 0 30px rgba(162,60,255,.35);font-family:var(--ui,Lato,Inter,system-ui,sans-serif);animation:ccpop .5s cubic-bezier(.2,1.3,.4,1)}" +
      "@keyframes ccpop{from{transform:translateY(30px) scale(.92);opacity:0}}.cc-pop-in{display:flex;gap:.9rem;align-items:center}.cc-pop .cc-mini,.cc-popm .cc-mini{width:58px;height:82px;border-radius:8px}" +
      ".cc-pop-t{flex:1;display:flex;flex-direction:column;gap:.25rem}.cc-pop-t span{font-size:.82rem;opacity:.8;line-height:1.3}.cc-pop-b{display:flex;gap:.45rem;margin-top:.35rem}.cc-pop .cx-b{border-radius:999px;font:inherit;font-weight:800;padding:.45rem 1rem;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:inherit;cursor:pointer}.cc-pop .cx-b.pri{background:linear-gradient(90deg,#f5c84a,#ff8a3d);color:#1a1205;border:0}" +
      ".cc-popm .cx-box{width:min(640px,100%);background:radial-gradient(120% 120% at 0% 0%,#2a1f5c,#0d1022);color:#f4f5fb;border:1px solid rgba(245,200,90,.6)}.cc-popm .cc-pop-t b{font-size:1.4rem}.cc-popm .cc-pop-t span{font-size:1rem}.cc-popm .cx-b{font-size:1.1rem;border-radius:999px}.cc-popm .cx-b.pri{background:linear-gradient(90deg,#f5c84a,#ff8a3d);color:#1a1205;border:0}.cc-popm .cx-f.cx-on{box-shadow:0 0 0 3px #7cc4ff}" +
      ".cc-mi2 img{width:34px;border-radius:5px;display:block}" +
      "html.tv .cc-ov .cx-box{font-size:1.15rem}html.tv .cc-grid{grid-template-columns:repeat(8,1fr)}html.tv .cc-card{width:min(330px,calc((78vh - 9rem) * .714))}" +
      "@media (max-width:560px){.cc-sum{grid-template-columns:repeat(3,minmax(0,1fr))}.cc-grid{grid-template-columns:repeat(3,1fr)}.cc-keys{grid-template-columns:repeat(6,1fr)}.cc-ml{grid-template-columns:1fr}.cc-h{font-size:1.25rem}}" +
      ".cx-noar .cc-card{height:460px}.cx-noar .cc-pack{height:370px}.cx-noar .cc-slot,.cx-noar .cc-sc{height:165px}" +
      "@media (prefers-reduced-motion:reduce){.cc-pack,.cc-shine,.cc-mini i,.cc-card.flipped:before{animation:none}.cc-fl{transition:none}}";
    (D.head || D.documentElement).appendChild(st);
  })();

  /* ---------- boot ---------- */
  function boot() {
    if (!watchMine()) return setTimeout(boot, 600);
    var lastTok = "";
    setTimeout(function () { lastTok = tok(); if (lastTok && !kids()) meLoad(function (me) { if (me && me.pack) { maybePop(me.pack); setTimeout(function () { if (ME && ME.pack) maybePop(ME.pack); }, 8000); } }); }, 4000);
    setInterval(function () { var t = tok(); if (t !== lastTok) { lastTok = t; ME = null; pauseTill = 0; if (t) meLoad(); else paintEntries(); } }, 5000);
    setInterval(function () { if (tok() && !D.hidden && Date.now() - meAt > 30 * 6e4) meLoad(); }, 10 * 6e4);
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();

  W.CABLE_CARDS = { open: openPack, binder: binder, me: function () { return ME; }, picker: picker, _t: { tick: tick, pop: pop, meLoad: meLoad, api: function () { return API; } } };
})(window, document);
