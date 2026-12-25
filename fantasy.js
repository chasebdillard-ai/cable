/* Fantasy Network (2026-12-25, Chase asked). A Cable+ exclusive fantasy game. Plain ES5 (old Fire TV / TV WebViews).
   Members draft a weekly roster of Cable channels and On Demand shows (5 + 3 by default) under a salary cap, or in
   snake-draft leagues with friends (6-letter codes), plus the Global League. Points come from REAL Cable audiences and are
   computed only by the cable-play worker (workers/cable-play/fantasy.js); this file never sends a score. Rules and numbers:
   fantasy.json (repo root; the worker reads it, this file shows it). Works in both looks (CX modal), phones, computers and
   TVs (D-pad: every action is a .cx-f button). Kids profiles: hidden. After Dark is never in the pool.
   Entry points: a tile in Cable Play's hub and a card in its Home row (play.js asks window.CABLE_FANTASY), the remote menu,
   and Settings. Own viewing: while you watch a channel on your roster, the app reports it (POST /fantasy/tune) so it is
   taken OUT of your score (your own screens never score for you).
   window.CABLE_FANTASY = { open(view), card(), tile(), state() } */
(function (W, D) {
  "use strict";
  if (W.CABLE_FANTASY || !W.CX) return;
  var CX = W.CX, API = W.__fantasyAPI || "https://cable-play.cable-tv.workers.dev", SITE = "https://watch.cable-tv.workers.dev", DAY = 864e5;
  var ST = null, stAt = 0, POOL = null, poolAt = 0, subs = [];

  /* ---------------- helpers ---------------- */
  function esc(s) { return CX.esc(s); }
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function C() { return W.CABLE; }
  function isTV() { return CX.isTV(); }
  function kids() { try { return !!(W.CABLE_KIDS && W.CABLE_KIDS.on && W.CABLE_KIDS.on()); } catch (e) { return false; } }
  function toast(m, ms) { CX.toast(m, ms || 3000); }
  function sess() { var s = lsg("hvplus_session", null); return s && typeof s.access_token === "string" && s.access_token.indexOf("cas_") === 0 && s.user ? s : null; }
  function tok() { var s = sess(); return s ? s.access_token : ""; }
  function ph() { var p = lsg("cable_perks", null); return p && typeof p.h === "string" && /^[0-9a-f]{6,16}$/.test(p.h) && p.until > Date.now() ? p.h : ""; }
  function now() { return W.__fantasyNow || Date.now(); }
  function n1(x) { x = Math.round((+x || 0) * 10) / 10; return x % 1 ? x.toFixed(1) : String(x); }
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function dlabel(d) { var p = String(d || "").split("-"); if (p.length < 3) return ""; var x = new Date(+p[0], p[1] - 1, +p[2], 12); return MON[x.getMonth()] + " " + x.getDate(); }
  function dday(d) { var p = String(d || "").split("-"); if (p.length < 3) return ""; var x = new Date(+p[0], p[1] - 1, +p[2], 12); return WD[x.getDay()] + " " + MON[x.getMonth()] + " " + x.getDate(); }
  function left(ms) { var s = Math.max(0, Math.floor(ms / 1000)), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m " + (x < 10 ? "0" : "") + x + "s"; }
  function q(path) { return W.__fantasyNow ? path + (path.indexOf("?") < 0 ? "?" : "&") + "_now=" + W.__fantasyNow : path; }
  function api(method, path, body, cb) {
    try {
      var r = new XMLHttpRequest(); r.open(method, API + q(path), true);
      var t = tok(); if (t) r.setRequestHeader("Authorization", "Bearer " + t);
      if (body) r.setRequestHeader("Content-Type", "application/json");
      r.timeout = 20000;
      r.onload = function () { var j = null; try { j = JSON.parse(r.responseText); } catch (e) {} if (r.status >= 200 && r.status < 300 && j) cb(null, j); else cb((j && j.msg) || "Couldn\u2019t reach Fantasy Network. Try again.", j, r.status); };
      r.onerror = r.ontimeout = function () { cb("Couldn\u2019t reach Fantasy Network. Check your connection.", null, 0); };
      r.send(body ? JSON.stringify(body) : null);
    } catch (e) { cb("Couldn\u2019t reach Fantasy Network.", null, 0); }
  }
  function fire() { for (var i = 0; i < subs.length; i++) try { subs[i](); } catch (e) {} }
  function stLoad(cb) {
    api("GET", "/fantasy/state" + (ph() ? "?ph=" + ph() : ""), null, function (err, j) {
      if (!err && j) { ST = j; stAt = Date.now(); trophies(); }
      fire(); if (cb) cb(err);
    });
  }
  function poolLoad(cb) {
    if (POOL && Date.now() - poolAt < 120000) return cb && cb();
    api("GET", "/fantasy/pool", null, function (err, j) { if (!err && j) { POOL = j; poolAt = Date.now(); } if (cb) cb(err); });
  }
  function trophies() {
    if (!ST || !ST.trophies || !ST.trophies.length) return;
    var B = W.CABLE_BADGES; if (!B || !B.fantasy) return setTimeout(trophies, 5000);
    ST.trophies.forEach(function (x) { try { B.fantasy(x.kind, x.ref); } catch (e) {} });
  }

  /* ---------------- modal shell (one modal, a stack of views) ---------------- */
  var H = null, V = {}, cache = {}, poll = null;
  function open(view, arg) {
    if (kids()) return toast("Fantasy Network isn\u2019t available on Kids profiles.");
    if (!H || !H.m.open) {
      H = { st: [], form: {}, m: CX.modal({ cls: "cx-wide fn-ov", label: "Fantasy Network", back: back, onKey: lineNav, onClose: function () { H = null; stopPoll(); } }) };
      H.m.box.addEventListener("click", click);
      H.m.box.addEventListener("input", function (e) {
        var t = e.target; if (!t || !t.getAttribute("data-in")) return; var k = t.getAttribute("data-in"); H.form[k] = t.value;
        if (k === "find") { clearTimeout(H.ft); H.ft = setTimeout(function () { if (!H) return; paint(".fn-find"); var i = H.m.box.querySelector(".fn-find"); if (i) { try { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } catch (x) {} } }, 250); }
      });
    }
    go(view || "hub", arg);
  }
  // D-pad: line-by-line. Up/Down goes to the next row of buttons (the one nearest across), Left/Right stays in the row.
  // (The shared spatial nav weighs sideways distance heavily, so a narrow button under a wide one could be skipped.)
  function lineNav(k) {
    if (!H || (k !== "up" && k !== "down" && k !== "left" && k !== "right")) return false;
    var m = H.m, L = [].slice.call(m.box.querySelectorAll(".cx-f")).filter(function (el) { return !el.closest("[hidden]") && (el.offsetWidth || el.offsetHeight); });
    if (!L.length) return false;
    var cur = m.cur && L.indexOf(m.cur) >= 0 ? m.cur : null; if (!cur) { m.focus(L[0]); return true; }
    var R = function (el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: r.top, b: r.bottom }; }, c = R(cur);
    var same = function (r) { return r.t < c.b - 4 && r.b > c.t + 4; }; // overlaps the current row vertically
    var best = null, bs = 1e9;
    L.forEach(function (el) {
      if (el === cur) return; var r = R(el), s;
      if (k === "left" || k === "right") { if (!same(r) || (k === "right" ? r.x <= c.x + 2 : r.x >= c.x - 2)) return; s = Math.abs(r.x - c.x); }
      else { if (same(r) || (k === "down" ? r.y <= c.y : r.y >= c.y)) return; s = Math.abs(r.y - c.y) * 1000 + Math.abs(r.x - c.x); }
      if (s < bs) { bs = s; best = el; }
    });
    if (best && (k === "up" || k === "down")) { // nearest row first, then the button in it closest across
      var rowY = R(best), b2 = null, s2 = 1e9;
      L.forEach(function (el) { var r = R(el); if (r.t < rowY.b - 4 && r.b > rowY.t + 4) { var d = Math.abs(r.x - c.x); if (d < s2) { s2 = d; b2 = el; } } });
      best = b2 || best;
    }
    if (best) m.focus(best);
    return true;
  }
  function go(view, arg, replace) { if (!H) return open(view, arg); if (replace) H.st.pop(); H.st.push({ v: view, a: arg }); H.form = {}; stopPoll(); paint(); }
  function back() { if (!H) return; H.st.pop(); if (!H.st.length) return H.m.close(); H.form = {}; stopPoll(); paint(); }
  function cur() { return H && H.st[H.st.length - 1]; }
  function stopPoll() { if (poll) { clearInterval(poll); poll = null; } }
  var seq = 0;
  function paint(focus) {
    if (!H) return; var v = cur(); if (!v) return;
    var my = ++seq, html = V[v.v] ? V[v.v](v.a, function () { if (my === seq && H && cur() === v) paint(); }) : "";
    var top = '<button type="button" class="cx-x cx-f" data-fn="close" aria-label="Close">\u2715</button>' + (H.st.length > 1 ? '<button type="button" class="cx-f fn-bk" data-fn="back">\u2039 Back</button>' : "");
    var keep = H.pv === v && !H.pbusy && H.m.cur && H.m.cur.getAttribute && (H.m.cur.getAttribute("data-fn") || ""); // same view, already drawn: keep the focus
    H.pv = v; H.pbusy = html.indexOf("fn-busy") >= 0;
    var sc = H.m.box.scrollTop;
    H.m.render(top + html, focus || (keep ? '[data-fn="' + keep.replace(/"/g, "") + '"]' : null) || null); // null: the view's .cx-auto button, else the first one
    if (keep) H.m.box.scrollTop = sc;
  }
  function get(key, path, done, maxAge) {
    var c = cache[key];
    if (c && !c.busy && Date.now() - c.t < (maxAge || 20000)) return c;
    if (!c || !c.busy) { cache[key] = c = c || {}; c.busy = 1; api("GET", path, null, function (err, j) { c.busy = 0; c.t = Date.now(); c.err = err; c.j = err ? c.j : j; done(); }); }
    return c;
  }
  function bust(prefix) { for (var k in cache) if (k.indexOf(prefix) === 0) delete cache[k]; }
  function busy(t) { return '<div class="fn-busy"><span class="fn-spin"></span>' + esc(t || "Loading\u2026") + "</div>"; }
  function errBox(e) { return '<div class="fn-err">' + esc(e) + "</div>"; }
  function head(sub) { return '<div class="cx-h fn-hd"><span class="fn-logo">\ud83c\udfc6</span> Fantasy Network <span class="fn-plus">\u2726 Cable+</span></div>' + (sub ? '<div class="cx-sub">' + sub + "</div>" : ""); }
  function signBox() {
    return '<div class="fn-box"><b>Sign in to play</b><span>Your lineup, leagues and trophies live on your Cable account, so they follow you to every device.' + (isTV() ? " On a TV you sign in with your phone." : "") + '</span><button type="button" class="cx-f cx-b pri cx-auto" data-fn="signin">\ud83d\udc64 Sign in or create an account</button></div>';
  }
  function plusBox() {
    return '<div class="fn-box fn-lock"><b>\u2726 Fantasy Network is a Cable+ exclusive</b><span>Draft 5 channels and 3 shows each week. Real Cable viewers score your points, and wins earn Cable Points and trophies. You can look around; joining Cable+ lets you play.</span><button type="button" class="cx-f cx-b pri cx-auto" data-fn="join">\ud83d\udd11 Join Cable+</button></div>';
  }
  function signIn() {
    if (H) H.m.close();
    setTimeout(function () { var c = C(); if (c && c.openOD && c.screens && c.screens.accountScreen) c.openOD(c.screens.accountScreen()); else toast("Sign in from Settings \u203a Account"); }, 60);
  }

  /* ---------------- views ---------------- */
  function weekLine(w) {
    if (!w) return "";
    var t = w.locks - (w.now + (Date.now() - stAt)); // the server's clock
    if (w.preseason) return "Preseason \u00b7 " + esc(w.season_name) + " starts " + esc(dday(w.next)) + " \u00b7 lineups lock in " + esc(left(t));
    return esc(w.season_name) + " \u00b7 Week " + w.wk + " of " + w.weeks + " \u00b7 next lock " + esc(dday(w.next)) + " (in " + esc(left(t)) + ")";
  }
  V.hub = function (a, done) {
    if (!ST || Date.now() - stAt > 60000) { if (!V.hub.busy) { V.hub.busy = 1; stLoad(function () { V.hub.busy = 0; done(); }); } }
    var h = head("Draft Cable channels and shows. Real Cable audiences score your points.");
    if (!ST) return h + busy();
    h += '<div class="fn-week">' + weekLine(ST.week) + "</div>";
    if (!tok()) h += signBox();
    else if (!ST.plus) h += plusBox();
    h += '<div class="fn-body">';
    if (ST.signed && ST.plus) h += myCard();
    h += '<div class="fn-tiles">';
    h += tile("leagues", "\ud83d\udc65", "Leagues", ST.leagues && ST.leagues.length ? ST.leagues.length + (ST.leagues.length === 1 ? " league" : " leagues") + " \u00b7 create or join" : "Play friends with a 6-letter code", !ST.plus);
    h += tile("global", "\ud83c\udf0e", "Global League", "Everyone\u2019s weekly lineup, ranked");
    h += tile("rules", "\ud83d\udcd6", "How scoring works", "Viewers, reach, bonuses");
    if (ST.trophies && ST.trophies.length) h += tile("trophies", "\ud83e\udd47", "Trophies", ST.trophies.length + " won");
    h += "</div></div>";
    return h;
  };
  function tile(k, ic, t, s, lock) {
    return '<button type="button" class="cx-f fn-tile' + (lock ? " lk" : "") + '" data-fn="go:' + k + '"><i>' + ic + "</i><b>" + esc(t) + "</b><small>" + esc(s) + "</small></button>";
  }
  function myCard() {
    var L = ST.lineup, E = ST.edit, h = '<div class="fn-my">';
    if (L) {
      var tot = (ST.score ? ST.score.pts : 0), per = {};
      if (ST.score) ST.score.items.forEach(function (x) { per[x.k + ":" + x.id] = x.pts; });
      h += '<div class="fn-myh"><span><b>This week</b><small>Week of ' + esc(dlabel(L.week)) + (L.from_day > L.week ? " \u00b7 scoring from " + esc(dday(L.from_day)) : "") + '</small></span><span class="fn-tot"><b>' + n1(tot) + "</b><small>pts" + (ST.today ? " \u00b7 +" + n1(ST.today) + " today so far" : "") + "</small></span></div>";
      h += '<div class="fn-slots">' + L.items.map(function (x) { var key = x.k + ":" + x.id; return slotRow(x, per[key], L.cap === key); }).join("") + "</div>";
    } else h += '<div class="fn-myh"><span><b>No lineup this week</b><small>' + (ST.edit_late ? "Set one now and it scores from tomorrow." : "Pick your first lineup for the week of " + esc(dlabel(ST.edit_week)) + ".") + "</small></span></div>";
    var lbl = E ? "\u270e Edit lineup \u00b7 week of " + dlabel(ST.edit_week) : (L && !ST.edit_late ? "\u2795 Set next week\u2019s lineup" : "\u2795 Pick your lineup");
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-fn="go:lineup">' + esc(lbl) + "</button>" + (L && ST.week && !ST.week.preseason ? '<button type="button" class="cx-f cx-b" data-fn="mweek">\ud83d\udcca Day by day</button>' : "") + "</div>";
    if (E && E.week !== (L && L.week)) h += '<div class="fn-tip">Next week\u2019s lineup is saved (salary ' + E.sal + " / " + E.max + "). It locks " + esc(dday(ST.week.next)) + " at 12:00 AM ET.</div>";
    return h + "</div>";
  }
  function slotRow(x, pts, cap) {
    return '<button type="button" class="cx-f fn-slot" data-fn="item:' + x.k + ":" + esc(x.id) + '"><i class="fn-k ' + x.k + '">' + (x.k === "c" ? "CH" : "OD") + "</i><span>" + esc(x.name || x.id) + (cap ? ' <em class="fn-cap" title="Captain">\u2605</em>' : "") + '</span><b>' + (pts == null ? "\u2013" : n1(pts)) + "</b></button>";
  }

  /* ----- lineup editor ----- */
  V.lineup = function (a, done) {
    var h = head();
    if (!tok()) return h + signBox();
    if (!ST) { stLoad(done); return h + busy(); }
    if (!ST.plus) return h + plusBox();
    if (!POOL) { poolLoad(done); return h + busy("Loading this week\u2019s players\u2026"); }
    var F = H.form, R = ST.rules.roster;
    if (!F.items) { var src = ST.edit || ST.lineup || null; /* next week starts from this week's picks */ F.items = src ? src.items.map(function (x) { return { k: x.k, id: x.id }; }) : []; F.cap = src ? src.cap : ""; F.tab = "c"; F.sort = "best"; F.n = isTV() ? 16 : 30; }
    var pm = {}; POOL.channels.concat(POOL.shows).forEach(function (x) { pm[x.k + ":" + x.id] = x; });
    F.items = F.items.filter(function (x) { return pm[x.k + ":" + x.id]; });
    var nc = 0, ns = 0, sal = 0; F.items.forEach(function (x) { if (x.k === "c") nc++; else ns++; sal += pm[x.k + ":" + x.id].sal; });
    var full = nc === R.channels && ns === R.shows, over = sal > R.cap;
    h += '<div class="cx-sub">Week of ' + esc(dlabel(ST.edit_week)) + (ST.edit_late ? " \u00b7 late entry, scores from " + esc(dday(ST.edit_from)) : " \u00b7 locks " + esc(dday(ST.week.next)) + " 12:00 AM ET") + ". Pick " + R.channels + " channels and " + R.shows + " shows; tap \u2605 to make one your captain (" + R.captain_mult + "\u00d7 points).</div>";
    h += '<div class="fn-bud' + (over ? " over" : "") + '"><span>Salary <b>' + sal + "</b> / " + R.cap + '</span><span>Channels <b>' + nc + "</b>/" + R.channels + '</span><span>Shows <b>' + ns + "</b>/" + R.shows + '</span><i style="width:' + Math.min(100, Math.round(sal / R.cap * 100)) + '%"></i></div>';
    h += '<div class="cx-row fn-saverow"><button type="button" class="cx-f cx-b pri' + (full && !over ? " cx-auto" : "") + '" data-fn="save"' + (full && !over ? "" : ' aria-disabled="true"') + ">\u2714 Save lineup</button>" + (over ? '<span class="fn-warn">Over the cap by ' + (sal - R.cap) + "</span>" : !full ? '<span class="fn-warn">' + (R.channels - nc > 0 ? (R.channels - nc) + " channel" + (R.channels - nc === 1 ? "" : "s") : "") + (R.channels - nc > 0 && R.shows - ns > 0 ? " and " : "") + (R.shows - ns > 0 ? (R.shows - ns) + " show" + (R.shows - ns === 1 ? "" : "s") : "") + " to go</span>" : "") + "</div>";
    h += '<div class="fn-body"><div class="fn-roster">';
    if (!F.items.length) h += '<div class="fn-empty">Your roster is empty. Add picks from the list below.</div>';
    F.items.forEach(function (x) {
      var p = pm[x.k + ":" + x.id], key = x.k + ":" + x.id;
      h += '<div class="fn-rrow"><i class="fn-k ' + x.k + '">' + (x.k === "c" ? "CH" : "OD") + "</i><span>" + esc(p.name) + "<small>$" + p.sal + " \u00b7 " + n1(p.avg) + " pts/day</small></span>" +
        '<button type="button" class="cx-f fn-ic' + (F.cap === key ? " on" : "") + '" data-fn="cap:' + esc(key) + '" aria-label="Captain">\u2605</button><button type="button" class="cx-f fn-ic" data-fn="rm:' + esc(key) + '" aria-label="Remove">\u2715</button></div>';
    });
    h += "</div>";
    h += '<div class="fn-tabs"><button type="button" class="cx-f fn-tab' + (F.tab === "c" ? " on" : "") + (full ? "" : " cx-auto") + '" data-fn="tab:c">Channels</button><button type="button" class="cx-f fn-tab' + (F.tab === "s" ? " on" : "") + '" data-fn="tab:s">Shows</button>' +
      '<span class="fn-sp"></span><button type="button" class="cx-f fn-tab sm' + (F.sort === "best" ? " on" : "") + '" data-fn="sort:best">Best</button><button type="button" class="cx-f fn-tab sm' + (F.sort === "cheap" ? " on" : "") + '" data-fn="sort:cheap">Cheapest</button><button type="button" class="cx-f fn-tab sm' + (F.sort === "az" ? " on" : "") + '" data-fn="sort:az">A\u2013Z</button></div>';
    if (!isTV()) h += '<input class="cx-in cx-f fn-find" data-in="find" placeholder="Find a ' + (F.tab === "c" ? "channel" : "show") + '\u2026" value="' + esc(F.find || "") + '" autocomplete="off">';
    var L = (F.tab === "c" ? POOL.channels : POOL.shows).slice(), fq = String(F.find || "").toLowerCase();
    if (fq) L = L.filter(function (x) { return String(x.name).toLowerCase().indexOf(fq) >= 0; });
    if (F.sort === "cheap") L.sort(function (x, y) { return x.sal - y.sal || y.avg - x.avg; });
    else if (F.sort === "az") L.sort(function (x, y) { return String(x.name).localeCompare(String(y.name)); });
    var sel = {}; F.items.forEach(function (x) { sel[x.k + ":" + x.id] = 1; });
    h += '<div class="fn-pool">' + L.slice(0, F.n).map(function (x) {
      var key = x.k + ":" + x.id, on = sel[key];
      return '<button type="button" class="cx-f fn-pi' + (on ? " on" : "") + '" data-fn="pick:' + esc(key) + '"><span>' + esc(x.name) + "<small>" + n1(x.avg) + " pts/day \u00b7 last day " + n1(x.last) + (POOL.today && POOL.today[key] ? " \u00b7 today " + n1(POOL.today[key]) : "") + "</small></span><b>$" + x.sal + "</b><em>" + (on ? "\u2714" : "+") + "</em></button>";
    }).join("") + "</div>";
    if (L.length > F.n) h += '<div class="cx-row"><button type="button" class="cx-f cx-b" data-fn="more">Show more (' + (L.length - F.n) + ")</button></div>";
    if (!L.length) h += '<div class="fn-empty">Nothing matches.</div>';
    h += '<div class="fn-foot">Salaries come from the last ' + ST.rules.salary.window_days + " days of real viewing and update daily. A saved lineup stays valid if prices move.</div>";
    return h + "</div>";
  };
  function pickTap(key) {
    var F = H.form, R = ST.rules.roster, k = key.slice(0, 1), id = key.slice(2), i, n = 0;
    for (i = 0; i < F.items.length; i++) if (F.items[i].k + ":" + F.items[i].id === key) { F.items.splice(i, 1); if (F.cap === key) F.cap = ""; return paint('[data-fn="pick:' + key.replace(/"/g, "") + '"]'); }
    F.items.forEach(function (x) { if (x.k === k) n++; });
    if (n >= (k === "c" ? R.channels : R.shows)) return toast("Your " + (k === "c" ? "channel" : "show") + " slots are full. Remove one first.");
    F.items.push({ k: k, id: id });
    paint('[data-fn="pick:' + key.replace(/"/g, "") + '"]');
  }
  function saveLineup() {
    var F = H.form;
    api("POST", "/fantasy/lineup", { items: F.items, cap: F.cap, ph: ph() }, function (err, j) {
      if (err) return toast(err, 4500);
      toast(j.late ? "\u2714 Lineup saved. It scores from " + dday(j.from_day) + "." : "\u2714 Lineup saved for the week of " + dlabel(j.week) + ".", 4000);
      stLoad(function () { if (H) back(); });
    });
  }

  /* ----- my week, day by day / matchup ----- */
  V.week = function (a, done) {
    var code = a || "", c = get("wk:" + code, "/fantasy/week" + (code ? "?code=" + code : ""), done, 30000), h = head();
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j;
    h += '<div class="cx-sub">Week of ' + esc(dlabel(j.week)) + (j.final ? " \u00b7 final" : " \u00b7 finished days only; today\u2019s viewing counts once the day ends") + "</div>";
    h += '<div class="fn-body">';
    if (j.opp) h += '<div class="fn-vs"><span' + (j.me.pts >= j.opp.pts ? ' class="lead"' : "") + "><small>You</small><b>" + n1(j.me.pts) + "</b></span><i>vs</i><span" + (j.opp.pts > j.me.pts ? ' class="lead"' : "") + "><small>" + esc(j.opp.name) + "</small><b>" + n1(j.opp.pts) + "</b></span></div>";
    else h += '<div class="fn-vs one"><span><small>Your week</small><b>' + n1(j.me.pts) + "</b></span></div>";
    h += "<h3>Your roster</h3>" + itemsTable(j.me.items);
    if (j.opp) h += "<h3>" + esc(j.opp.name) + "\u2019s roster</h3>" + itemsTable(j.opp.items);
    return h + "</div>";
  };
  function itemsTable(items) {
    if (!items.length) return '<div class="fn-empty">No points yet. Points appear the morning after each day ends.</div>';
    return '<div class="fn-list">' + items.slice().sort(function (x, y) { return y.pts - x.pts; }).map(function (x) {
      return '<button type="button" class="cx-f fn-li" data-fn="item:' + x.k + ":" + esc(x.id) + '"><i class="fn-k ' + x.k + '">' + (x.k === "c" ? "CH" : "OD") + "</i><span>" + esc(x.name) + (x.days.some(function (d) { return d.cap; }) ? ' <em class="fn-cap">\u2605</em>' : "") + "<small>" + x.days.map(function (d) { return WD[new Date(d.d + "T12:00:00").getDay()].slice(0, 2) + " " + n1(d.pts) + (d.flag ? "\u26a0" : ""); }).join(" \u00b7 ") + "</small></span><b>" + n1(x.pts) + "</b></button>";
    }).join("") + "</div>";
  }

  /* ----- one channel / show ----- */
  V.item = function (key, done) {
    var k = key.slice(0, 1), id = key.slice(2), c = get("it:" + key, "/fantasy/item?k=" + k + "&id=" + encodeURIComponent(id), done, 60000), h = head();
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j;
    h += '<div class="cx-sub">' + esc(j.name) + " \u00b7 " + (k === "c" ? "live channel" : "On Demand show") + (j.today ? " \u00b7 today so far " + n1(j.today) + " pts" : "") + "</div>";
    if (!j.days.length) return h + '<div class="fn-empty">No scored days yet.</div>';
    h += '<div class="fn-body fn-list">' + j.days.map(function (d) {
      var b = d.b || {}, parts = [];
      for (var x in b) if (b[x]) parts.push(({ watch: "watching", reach: "reach", viewers: "viewers", complete: "finished episodes", rank: "rank bonus", prime: "prime-time win", premiere: "premiere" })[x] + " " + n1(b[x]));
      return '<div class="fn-li cx-f" tabindex="0"><span>' + esc(dday(d.day)) + (d.rank ? " \u00b7 #" + d.rank : "") + (d.flag ? ' <em class="fn-flag">\u26a0 under review</em>' : "") + (d.prem ? ' <em class="fn-pr">\u2728 ' + esc(d.prem) + "</em>" : "") + "<small>" + esc(parts.join(" \u00b7 ")) + "</small></span><b>" + n1(d.pts) + "</b></div>";
    }).join("") + "</div>";
    return h;
  };

  /* ----- global league ----- */
  V.global = function (a, done) {
    var c = get("gl", "/fantasy/global", done, 30000), h = head();
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j;
    h += '<div class="cx-sub">Global League \u00b7 week of ' + esc(dlabel(j.week)) + " \u00b7 " + j.players + (j.players === 1 ? " player" : " players") + (j.final ? " \u00b7 final" : "") + ". Top 10 each week earn Cable Points; #1 takes a trophy.</div>";
    if (!j.rows.length) return h + '<div class="fn-empty">No lineups yet this week. Be the first.</div>';
    return h + '<div class="fn-body fn-list">' + j.rows.map(function (r) {
      return '<div class="fn-li cx-f' + (r.me ? " me" : "") + '" tabindex="0"><i class="fn-rk">' + r.rank + "</i><span>" + esc(r.name) + (r.me ? " (you)" : "") + "</span><b>" + n1(r.pts) + "</b></div>";
    }).join("") + "</div>";
  };

  /* ----- leagues ----- */
  V.leagues = function (a, done) {
    var h = head("Play friends: salary-cap leagues use your weekly lineup; snake-draft leagues draft once, then swap free agents.");
    if (!tok()) return h + signBox();
    if (!ST) { stLoad(done); return h + busy(); }
    if (!ST.plus) return h + plusBox();
    h += '<div class="fn-body"><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-fn="lnew">\u2795 Create a league</button><button type="button" class="cx-f cx-b" data-fn="ljoin">\ud83d\udd11 Join with a code</button></div>';
    h += '<div class="fn-list"><button type="button" class="cx-f fn-li" data-fn="go:global"><span>\ud83c\udf0e Global League<small>Everyone with a lineup this week</small></span><b>\u203a</b></button>';
    (ST.leagues || []).forEach(function (l) {
      h += '<button type="button" class="cx-f fn-li" data-fn="lg:' + l.code + '"><span>' + esc(l.name) + "<small>" + l.code + " \u00b7 " + l.n + (l.n === 1 ? " member" : " members") + " \u00b7 " + (l.mode === "draft" ? "snake draft" + (l.draft === "live" ? " \u00b7 DRAFTING NOW" : l.draft === "waiting" ? " \u00b7 draft not started" : "") : "salary cap") + (l.mine ? " \u00b7 yours" : "") + "</small></span><b>\u203a</b></button>";
    });
    return h + "</div></div>";
  };
  V.lnew = function () {
    var F = H.form; F.mode = F.mode || "salary"; F.clock = F.clock || 90;
    var h = head("New league"), clocks = (ST && ST.rules && [90, 3600, 28800]) || [90];
    h += '<div class="fn-body"><h3>Name</h3>' + (isTV() ? '<button type="button" class="cx-f fn-li" data-fn="lname"><span>' + esc(F.name || "Tap to name your league") + "</span><b>\u270e</b></button>" : '<input class="cx-in cx-f" data-in="name" maxlength="40" placeholder="e.g. The Couch League" value="' + esc(F.name || "") + '" autocomplete="off">');
    h += '<h3>Format</h3><div class="cx-row"><button type="button" class="cx-f cx-b' + (F.mode === "salary" ? " pri" : "") + '" data-fn="lmode:salary">\ud83d\udcb2 Salary cap</button><button type="button" class="cx-f cx-b' + (F.mode === "draft" ? " pri" : "") + '" data-fn="lmode:draft">\ud83d\udc0d Snake draft</button></div>';
    h += '<div class="fn-tip">' + (F.mode === "salary" ? "Everyone fields their weekly lineup (same one as the Global League). Head-to-head matchups each week." : "Up to 12 friends draft once; each channel or show belongs to one member. 2 free-agent swaps a week. You start the draft when everyone has joined.") + "</div>";
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri" data-fn="lcreate">Create league</button></div></div>';
    return h;
  };
  function textIn(title, val, max, ph0, cb, letters) {
    var v = String(val || ""), A = (letters ? "ABCDEFGHJKLMNPQRSTUVWXYZ" : "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789").split("");
    var m = CX.modal({ cls: "fn-kbd", label: title });
    function draw(focus) {
      var h = '<div class="cx-h">' + esc(title) + "</div>";
      if (isTV()) {
        h += '<div class="fn-kv">' + (v ? esc(v) : '<span class="ph">' + esc(ph0 || "") + "</span>") + '<i class="fn-car"></i></div><div class="fn-keys">' +
          A.map(function (c) { return '<button type="button" class="cx-f fn-key" data-k="' + c + '">' + c + "</button>"; }).join("") +
          (letters ? "" : '<button type="button" class="cx-f fn-key wide" data-k=" ">Space</button>') + '<button type="button" class="cx-f fn-key wide" data-k="del">\u232b Delete</button></div>';
      } else h += '<input class="cx-in cx-f" id="fn-tin" maxlength="' + max + '" value="' + esc(v) + '" placeholder="' + esc(ph0 || "") + '" autocomplete="off"' + (letters ? ' autocapitalize="characters"' : "") + ">";
      h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri" data-k="ok">OK</button><button type="button" class="cx-f cx-b" data-k="x">Cancel</button></div>';
      m.render(h, focus || (isTV() ? ".fn-key" : "#fn-tin"));
      if (!isTV()) setTimeout(function () { var i = m.box.querySelector("#fn-tin"); if (i) try { i.focus(); } catch (e) {} }, 50);
    }
    draw();
    m.box.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target && e.target.id === "fn-tin") { e.preventDefault(); done(); } });
    function done() { var i = m.box.querySelector("#fn-tin"); if (i) v = i.value; v = v.replace(/^\s+|\s+$/g, ""); if (letters) v = v.toUpperCase(); if (!v) return toast("Type something first."); m.close(); cb(v); }
    m.box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-k]"); if (!b) return; var k = b.getAttribute("data-k");
      if (k === "ok") return done(); if (k === "x") return m.close();
      if (k === "del") v = v.slice(0, -1); else if (v.length < max) v += (letters ? k : (v && v.slice(-1) !== " " ? k.toLowerCase() : k));
      draw('[data-k="' + k + '"]');
    });
  }
  function leagueCreate() {
    var F = H.form;
    api("POST", "/fantasy/league/create", { name: F.name || "", mode: F.mode, ph: ph() }, function (err, j) {
      if (err) return toast(err, 4000);
      if (ST) ST.leagues = j.leagues; bust("lg:");
      toast("League created \u00b7 code " + j.code, 4000);
      go("league", j.code, true);
    });
  }
  function leagueJoin() {
    textIn("League code", "", 6, "6 letters", function (code) {
      api("POST", "/fantasy/league/join", { code: code, ph: ph() }, function (err, j) {
        if (err) return toast(err, 4000);
        if (ST) ST.leagues = j.leagues; toast("\u2714 You\u2019re in.");
        go("league", j.code);
      });
    }, true);
  }
  V.league = function (code, done) {
    var c = get("lg:" + code, "/fantasy/league?code=" + code, done, 15000), h = head();
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j;
    h += '<div class="cx-sub">' + esc(j.name) + " \u00b7 " + (j.mode === "draft" ? "snake draft" : "salary cap") + " \u00b7 " + j.n + "/" + j.size + " members</div>";
    h += '<div class="fn-body"><div class="fn-code"><span>Invite code</span><b>' + esc(j.code) + '</b><button type="button" class="cx-f cx-b cx-auto" data-fn="lshare:' + j.code + '">\ud83d\udce4 Share</button></div>';
    if (j.mode === "draft") {
      var d = j.draft || {};
      if (!d.done) {
        h += '<div class="fn-box"><b>' + (d.waiting ? "Draft not started" : "\ud83d\udd34 Draft is live \u00b7 " + (d.my_turn ? "you\u2019re on the clock!" : esc(d.turn) + " is picking")) + "</b><span>" + (d.waiting ? (j.mine ? "Start it once everyone has joined. Members pick one at a time, snake order." : "The league\u2019s owner starts it once everyone has joined.") : "Each pick has a clock; when it runs out, the best player left is picked automatically.") + "</span>";
        if (d.waiting && j.mine) h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-fn="dstart:' + j.code + ':90">Start \u00b7 90 s picks</button><button type="button" class="cx-f cx-b" data-fn="dstart:' + j.code + ':3600">1 h picks</button><button type="button" class="cx-f cx-b" data-fn="dstart:' + j.code + ':28800">8 h picks</button></div>';
        if (!d.waiting) h += '<div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-fn="draft:' + j.code + '">Enter the draft room</button></div>';
        h += "</div>";
      } else {
        h += "<h3>Your roster</h3>" + '<div class="fn-slots">' + (j.roster || []).map(function (x) { return slotRow(x, null, j.captain === x.k + ":" + x.id); }).join("") + "</div>";
        h += '<div class="cx-row"><button type="button" class="cx-f cx-b" data-fn="dswap:' + j.code + '">\u21c4 Swap a free agent (' + j.swaps_left + ' left)</button><button type="button" class="cx-f cx-b" data-fn="dcapt:' + j.code + '">\u2605 Captain</button></div>';
      }
    }
    if (j.matchups && j.matchups.length) {
      h += "<h3>This week</h3><div class=\"fn-list\">" + j.matchups.map(function (m) {
        return '<button type="button" class="cx-f fn-li fn-mu' + (m.me ? " me" : "") + '" data-fn="' + (m.me ? "mw:" + j.code : "noop") + '"><span>' + esc(m.a) + " <small>" + n1(m.ap) + "</small></span><i>vs</i><span>" + (m.b ? esc(m.b) + " <small>" + n1(m.bp) + "</small>" : "<small>bye week</small>") + "</span></button>";
      }).join("") + "</div>";
    }
    h += "<h3>Season standings</h3><div class=\"fn-list\">" + j.standings.map(function (s) {
      return '<div class="fn-li cx-f' + (s.me ? " me" : "") + '" tabindex="0"><i class="fn-rk">' + s.rank + "</i><span>" + esc(s.name) + (s.me ? " (you)" : "") + "<small>" + n1(s.pf) + " points for</small></span><b>" + s.w + "\u2013" + s.l + (s.t ? "\u2013" + s.t : "") + "</b></div>";
    }).join("") + "</div>";
    h += '<div class="cx-row"><button type="button" class="cx-f cx-b" data-fn="lleave:' + j.code + '">Leave league</button></div>';
    return h + "</div>";
  };
  V.draft = function (code, done) {
    if (!poll) poll = setInterval(function () { bust("lg:" + code); if (H && cur() && cur().v === "draft") get("lg:" + code, "/fantasy/league?code=" + code, function () { if (H && cur() && cur().v === "draft") paint(); }, 0); }, 3000);
    var c = get("lg:" + code, "/fantasy/league?code=" + code, done, 2500), h = head();
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j, d = j.draft || {}, F = H.form; F.tab = F.tab || "c";
    if (d.done) { stopPoll(); return h + '<div class="fn-box"><b>\u2714 The draft is done</b><span>Your roster scores from tomorrow.</span><button type="button" class="cx-f cx-b pri cx-auto" data-fn="back">Back to the league</button></div>'; }
    var rem = d.deadline ? d.deadline - (d.now || now()) - (Date.now() - c.t) : 0; // server clock, minus time since we asked
    h += '<div class="fn-clock' + (d.my_turn ? " mine" : "") + '"><b>' + (d.my_turn ? "You\u2019re on the clock" : esc(d.turn) + " is picking") + "</b><span>" + esc(left(Math.max(0, rem))) + " left \u00b7 pick " + (d.picks.length + 1) + " of " + d.order.length * d.rounds + "</span></div>";
    var mine = d.picks.filter(function (p) { return p.me; }), nc = mine.filter(function (p) { return p.k === "c"; }).length, ns = mine.length - nc, R = ST ? ST.rules.roster : { channels: 5, shows: 3 };
    h += '<div class="fn-body"><div class="fn-sub2">Your picks: ' + (mine.length ? mine.map(function (p) { return esc(p.label); }).join(", ") : "none yet") + " \u00b7 channels " + nc + "/" + R.channels + ", shows " + ns + "/" + R.shows + "</div>";
    h += '<div class="fn-tabs"><button type="button" class="cx-f fn-tab' + (F.tab === "c" ? " on" : "") + (d.my_turn ? " cx-auto" : "") + '" data-fn="dtab:c">Channels</button><button type="button" class="cx-f fn-tab' + (F.tab === "s" ? " on" : "") + '" data-fn="dtab:s">Shows</button></div>';
    var L = (j.available && (F.tab === "c" ? j.available.channels : j.available.shows)) || [], full = F.tab === "c" ? nc >= R.channels : ns >= R.shows;
    h += '<div class="fn-pool">' + L.slice(0, isTV() ? 16 : 40).map(function (x) {
      return '<button type="button" class="cx-f fn-pi' + (d.my_turn && !full ? "" : " dim") + '" data-fn="dpick:' + j.code + ":" + x.k + ":" + esc(x.id) + '"><span>' + esc(x.name) + "<small>" + n1(x.avg) + " pts/day</small></span><b>" + (d.my_turn && !full ? "Draft" : "") + "</b></button>";
    }).join("") + "</div>";
    h += "<h3>Recent picks</h3><div class=\"fn-list\">" + d.picks.slice(-8).reverse().map(function (p) { return '<div class="fn-li cx-f" tabindex="0"><span>' + esc(p.label) + "<small>" + esc(p.name) + (p.auto ? " \u00b7 auto-pick" : "") + "</small></span><b>" + (p.k === "c" ? "CH" : "OD") + "</b></div>"; }).join("") + "</div>";
    return h + "</div>";
  };
  V.swap = function (code, done) {
    var c = get("lg:" + code, "/fantasy/league?code=" + code, done, 15000), h = head("Swap a free agent \u00b7 the new pick scores from tomorrow");
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    var j = c.j, F = H.form;
    if (!j.swaps_left) return h + '<div class="fn-empty">No swaps left this week. They reset when the week locks (Monday 12:00 AM ET).</div>';
    if (!F.drop) return h + '<div class="fn-body"><h3>Drop which one?</h3><div class="fn-list">' + (j.roster || []).map(function (x, i) { return '<button type="button" class="cx-f fn-li' + (i ? "" : " cx-auto") + '" data-fn="sdrop:' + x.k + ":" + esc(x.id) + '"><span>' + esc(x.name) + "</span><b>" + (x.k === "c" ? "CH" : "OD") + "</b></button>"; }).join("") + "</div></div>";
    var k = F.drop.slice(0, 1), L = (j.available && (k === "c" ? j.available.channels : j.available.shows)) || [];
    return h + '<div class="fn-body"><h3>Add instead of ' + esc(F.drop.slice(2)) + "</h3><div class=\"fn-pool\">" + L.slice(0, isTV() ? 16 : 40).map(function (x, i) { return '<button type="button" class="cx-f fn-pi' + (i ? "" : " cx-auto") + '" data-fn="sadd:' + x.k + ":" + esc(x.id) + '"><span>' + esc(x.name) + "<small>" + n1(x.avg) + " pts/day</small></span><b>+</b></button>"; }).join("") + "</div></div>";
  };
  V.capt = function (code, done) {
    var c = get("lg:" + code, "/fantasy/league?code=" + code, done, 15000), h = head("Captain for next week \u00b7 " + ((ST && ST.rules.roster.captain_mult) || 1.5) + "\u00d7 points");
    if (!c.j) return h + (c.err ? errBox(c.err) : busy());
    return h + '<div class="fn-body fn-list">' + (c.j.roster || []).map(function (x, i) { var key = x.k + ":" + x.id; return '<button type="button" class="cx-f fn-li' + (i ? "" : " cx-auto") + '" data-fn="scap:' + esc(key) + '"><span>' + esc(x.name) + "</span><b>" + (c.j.captain === key ? "\u2605" : "\u2606") + "</b></button>"; }).join("") + "</div>";
  };

  /* ----- rules ----- */
  V.rules = function (a, done) {
    if (!ST) { stLoad(done); return head() + busy(); }
    var R = ST.rules, L = R.live, O = R.od, P = R.rewards, ro = R.roster;
    var h = head("How Fantasy Network scores");
    h += '<div class="fn-body fn-rules">';
    h += "<h3>Your roster</h3><ul class=\"cx-f fn-sec cx-auto\" tabindex=\"0\"><li>" + ro.channels + " live channels + " + ro.shows + " On Demand shows, under a " + ro.cap + " salary cap (salaries come from the last " + R.salary.window_days + " days of real viewing, $" + R.salary.min + "\u2013$" + R.salary.max + ").</li><li>One captain scores " + ro.captain_mult + "\u00d7.</li><li>Lineups lock Monday 12:00 AM ET. Missed it? Late entries score from the next day. No new lineup? Last week\u2019s carries over.</li></ul>";
    h += "<h3>Channels (each day)</h3><ul class=\"cx-f fn-sec\" tabindex=\"0\"><li>Watching: " + L.watch_mult + " \u00d7 \u221a(screen-hours on the channel)</li><li>Reach: " + L.reach_mult + " \u00d7 \u221a(unique screens, up to " + L.reach_cap + ")</li><li>Rank bonus: #1 +" + L.rank_bonus[0] + ", #2\u20133 +" + L.rank_bonus[1] + ", #4\u201310 +" + L.rank_bonus[3] + ", #11\u201325 +" + L.rank_bonus_to25 + "</li><li>Prime-time winner (most watched " + (L.prime_start - 12) + "\u2013" + (L.prime_end - 12) + " PM ET) +" + L.prime_bonus + "</li><li>Premiere night (a premiere or finale with " + L.premiere_min_reach + "+ screens) +" + L.premiere_bonus + "</li><li>At most " + L.day_cap + " points a day.</li></ul>";
    h += "<h3>Shows (each day, On Demand)</h3><ul class=\"cx-f fn-sec\" tabindex=\"0\"><li>Watching: " + O.watch_mult + " \u00d7 \u221a(viewer-hours); each viewer counts up to " + O.min_cap + " minutes a show a day</li><li>Viewers: " + O.viewer_mult + " \u00d7 \u221a(unique viewers); signed-out devices count " + O.anon_weight + "\u00d7</li><li>Finished an episode: +" + O.complete_bonus + " each (up to " + O.complete_cap + ")</li><li>Top On Demand show: +" + O.rank_bonus[0] + ", #2\u20135 +" + O.rank_bonus[1] + "</li><li>At most " + O.day_cap + " points a day.</li></ul>";
    h += "<h3>Fair play</h3><ul class=\"cx-f fn-sec\" tabindex=\"0\"><li>Your own viewing never scores for you: your On Demand plays and the live minutes you watch on your own picks are taken out of your points.</li><li>Every screen counts once. A day far above a channel\u2019s normal (" + R.guard.spike_x + "\u00d7 its recent median) is capped and reviewed.</li><li>After Dark and adult titles are never in the game.</li></ul>";
    h += "<h3>Rewards (Cable Points)</h3><ul class=\"cx-f fn-sec\" tabindex=\"0\"><li>Played the week +" + P.lineup + " \u00b7 matchup win +" + P.win + " (tie +" + P.tie + ") \u00b7 league high score +" + P.league_high + "</li><li>Global top 10 +" + P.global_top10 + " \u00b7 Global #1 +" + P.global_1 + " and a trophy</li><li>League champion after " + R.season.weeks + " weeks +" + P.champion + " and a trophy</li><li>Up to " + P.week_cap + " Cable Points a week (the title is extra). 1,000 Cable Points = 7 days of Cable+.</li></ul>";
    return h + "</div>";
  };
  V.trophies = function () {
    var h = head("Your trophies");
    if (!ST || !ST.trophies || !ST.trophies.length) return h + '<div class="fn-empty">None yet. Win a matchup to get your first.</div>';
    var ic = { win: "\ud83e\udd4a", global1: "\ud83e\udd47", top10: "\ud83c\udf1f", champ: "\ud83c\udfc6" };
    return h + '<div class="fn-body fn-list">' + ST.trophies.map(function (t) { return '<div class="fn-li cx-f" tabindex="0"><span>' + (ic[t.kind] || "\ud83c\udfc5") + " " + esc(t.label) + "</span><b>" + esc(dlabel(new Date(t.t).toISOString().slice(0, 10))) + "</b></div>"; }).join("") + "</div>";
  };

  /* ---------- clicks ---------- */
  function click(e) {
    var b = e.target.closest && e.target.closest("[data-fn]"); if (!b || !H) return;
    var a = b.getAttribute("data-fn"), k = a.split(":"), x = k[0], y = k.slice(1).join(":");
    if (x === "close") return H.m.close();
    if (x === "back") return back();
    if (x === "noop") return;
    if (x === "go") return go(y);
    if (x === "signin") return signIn();
    if (x === "join") { H.m.close(); return CX.nag("Fantasy Network"); }
    if (x === "item") return go("item", y);
    if (x === "mweek") return go("week", "");
    if (x === "mw") return go("week", y);
    if (x === "tab") { H.form.tab = y; H.form.find = ""; H.form.n = isTV() ? 16 : 30; return paint('[data-fn="tab:' + y + '"]'); }
    if (x === "sort") { H.form.sort = y; return paint('[data-fn="sort:' + y + '"]'); }
    if (x === "more") { H.form.n += isTV() ? 16 : 30; return paint('[data-fn="more"]'); }
    if (x === "pick") return pickTap(y);
    if (x === "rm") { H.form.items = H.form.items.filter(function (it) { return it.k + ":" + it.id !== y; }); if (H.form.cap === y) H.form.cap = ""; return paint(); }
    if (x === "cap") { H.form.cap = H.form.cap === y ? "" : y; return paint('[data-fn="cap:' + y.replace(/"/g, "") + '"]'); }
    if (x === "save") { if (b.getAttribute("aria-disabled")) return toast("Fill every slot under the cap first."); return saveLineup(); }
    if (x === "lnew") return go("lnew");
    if (x === "ljoin") return leagueJoin();
    if (x === "lname") return textIn("League name", H.form.name || "", 40, "The Couch League", function (v) { H.form.name = v; paint('[data-fn="lname"]'); });
    if (x === "lmode") { H.form.mode = y; return paint('[data-fn="lmode:' + y + '"]'); }
    if (x === "lcreate") return leagueCreate();
    if (x === "lg") return go("league", y);
    if (x === "lshare") return share(y);
    if (x === "lleave") return confirmBox("Leave this league?", "Your record in it stays in the standings history.", "Leave", function () { api("POST", "/fantasy/league/leave", { code: y }, function (err, j) { if (err) return toast(err); if (ST) ST.leagues = j.leagues; bust("lg:"); back(); }); });
    if (x === "dstart") return api("POST", "/fantasy/league/draft/start", { code: k[1], clock: +k[2] }, function (err) { if (err) return toast(err, 4000); bust("lg:"); go("draft", k[1]); });
    if (x === "draft") return go("draft", y);
    if (x === "dtab") { H.form.tab = y; return paint('[data-fn="dtab:' + y + '"]'); }
    if (x === "dpick") return api("POST", "/fantasy/league/draft/pick", { code: k[1], k: k[2], id: k.slice(3).join(":") }, function (err) { if (err) return toast(err, 3500); toast("\u2714 Drafted"); bust("lg:"); paint(); });
    if (x === "dswap") return go("swap", y);
    if (x === "dcapt") return go("capt", y);
    if (x === "sdrop") { H.form.drop = y; return paint(); }
    if (x === "sadd") { var code = cur().a; return api("POST", "/fantasy/league/swap", { code: code, drop: H.form.drop, add: y }, function (err, j) { if (err) return toast(err, 4000); toast("\u2714 Swapped \u00b7 scores from " + dday(j.from_day)); bust("lg:"); back(); }); }
    if (x === "scap") { var c2 = cur().a; return api("POST", "/fantasy/league/captain", { code: c2, item: y }, function (err) { if (err) return toast(err); toast("\u2605 Captain set for next week"); bust("lg:"); back(); }); }
  }
  function confirmBox(title, sub, yes, fn) {
    var m = CX.modal({ cls: "fn-conf", label: title });
    m.render('<div class="cx-h">' + esc(title) + '</div><div class="cx-sub">' + esc(sub) + '</div><div class="cx-row"><button type="button" class="cx-f cx-b pri" data-c="y">' + esc(yes) + '</button><button type="button" class="cx-f cx-b cx-auto" data-c="n">Cancel</button></div>');
    m.box.addEventListener("click", function (e) { var b = e.target.closest("[data-c]"); if (!b) return; m.close(); if (b.getAttribute("data-c") === "y") fn(); });
  }
  function share(code) {
    var url = SITE + "/?fantasy=" + code, text = "Join my Fantasy Network league on Cable \u00b7 code " + code;
    if (!isTV() && navigator.share) { try { navigator.share({ title: "Fantasy Network", text: text, url: url }); return; } catch (e) {} }
    var m = CX.modal({ cls: "fn-conf", label: "Invite" });
    m.render('<div class="cx-h">Invite friends</div><div class="cx-sub">They open Cable, go to Fantasy Network \u203a Leagues \u203a Join with a code, and type:</div><div class="fn-code big"><b>' + esc(code) + '</b></div><div class="cx-sub">or open ' + esc(url) + '</div><div class="cx-row"><button type="button" class="cx-f cx-b pri cx-auto" data-c="n">Done</button></div>');
    m.box.addEventListener("click", function (e) { if (e.target.closest("[data-c]")) m.close(); });
    try { if (!isTV() && navigator.clipboard) navigator.clipboard.writeText(text + " " + url); } catch (e) {}
  }

  /* ---------- own viewing on my picks (taken OUT of my score by the worker) ---------- */
  var wsec = 0;
  function myChannels() { var o = {}; if (ST && ST.lineup) ST.lineup.items.forEach(function (x) { if (x.k === "c") o[x.id] = 1; }); if (ST && ST.edit) ST.edit.items.forEach(function (x) { if (x.k === "c") o[x.id] = 1; }); return o; }
  setInterval(function () {
    if (!tok() || !ST || !ST.plus || D.hidden) return;
    var c = C(); if (!c || !c.S || !c.S.started || c.S.vod || !c.S.playing || c.S.asleep) return;
    var ch = c.CH && c.CH[c.S.ch]; if (!ch || !myChannels()[ch.id]) { wsec = 0; return; }
    wsec += 30; if (wsec >= 300) { wsec = 0; api("POST", "/fantasy/tune", { ch: ch.id, m: 5 }, function () {}); }
  }, 30000);

  /* ---------- entry points (play.js shows card()/tile(); remote menu; Settings) ---------- */
  function sub() {
    if (!tok()) return "Cable+ \u00b7 draft channels & shows";
    if (ST && !ST.plus) return "\u2726 Cable+ exclusive";
    if (ST && ST.lineup) return n1((ST.score ? ST.score.pts : 0) + (ST.today || 0)) + " pts this week";
    if (ST && ST.leagues && ST.leagues.some(function (l) { return l.draft === "live"; })) return "Your draft is live!";
    return "Pick your lineup";
  }
  function card() { if (kids()) return ""; return '<button type="button" class="card f cp-card fn-card" data-fno="hub"><span class="cp-ci">\ud83c\udfc6</span><span class="cp-ct">Fantasy Network</span><span class="cp-cs">' + esc(sub()) + "</span></button>"; }
  function tileHTML() { if (kids()) return ""; return '<button type="button" class="cx-f cp-tile" data-cp="fantasy"><i>\ud83c\udfc6</i><b>Fantasy Network</b><small>' + esc(sub()) + "</small></button>"; }
  D.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-fno]") : null; if (!b) return;
    e.preventDefault(); e.stopPropagation(); open(b.getAttribute("data-fno") || "hub");
  }, true);
  CX.row(function () { return kids() ? null : ["fantasy", "Fantasy Network (Cable+)", ST && ST.lineup ? n1((ST.score ? ST.score.pts : 0)) + " pts" : "Open"]; });
  CX.act("fantasy", function () { open("hub"); });
  CX.remote("fantasy", "Fantasy Network", "\ud83c\udfc6", function () { open("hub"); });
  function deepLink() { var m = /[?&]fantasy=([A-Za-z]{6})\b/.exec(location.search || ""); if (!m) return; setTimeout(function () { open("leagues"); }, 2500); }

  /* ---------- styles ---------- */
  (function css() {
    var st = D.createElement("style");
    st.textContent =
      ".fn-ov .cx-box{width:min(880px,100%)}.fn-ov h3{font-size:.8rem;letter-spacing:.12em;text-transform:uppercase;opacity:.65;margin:1.1rem 0 .45rem}.fn-ov .cx-h{margin-top:1.4rem}" +
      ".fn-bk{position:absolute;top:.9rem;left:1rem;background:none;border:0;color:inherit;font:inherit;font-weight:700;opacity:.75;padding:.3rem .5rem;border-radius:8px;cursor:pointer}.fn-bk.cx-on{opacity:1;box-shadow:0 0 0 3px #7cc4ff}" +
      ".fn-hd{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}.fn-logo{font-size:1.4em}.fn-plus{font-size:.7rem;font-weight:800;letter-spacing:.12em;padding:.25rem .6rem;border-radius:999px;background:linear-gradient(90deg,#d4af5a,#f5d77a);color:#111}" +
      ".fn-week{font-size:.86rem;font-weight:700;opacity:.8;margin:.2rem 0 .6rem}.fn-tip{background:rgba(124,196,255,.14);border-radius:10px;padding:.6rem .8rem;margin:.5rem 0;font-size:.9rem}" +
      ".fn-box{display:flex;flex-direction:column;gap:.45rem;align-items:flex-start;border-radius:14px;padding:.9rem 1.1rem;border:1px dashed rgba(128,128,128,.45);margin:.6rem 0}.fn-box span{opacity:.82;font-size:.92rem;line-height:1.4}.fn-lock{border-color:rgba(212,175,90,.7);background:rgba(212,175,90,.08)}" +
      ".fn-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:.6rem;margin-top:.8rem}" +
      ".fn-tile{display:flex;flex-direction:column;align-items:flex-start;gap:.2rem;text-align:left;padding:.9rem;border-radius:14px;border:1px solid rgba(128,128,128,.25);background:rgba(128,128,128,.1);color:inherit;font:inherit;cursor:pointer;min-height:100px}.fn-tile i{font-style:normal;font-size:1.6rem}.fn-tile b{font-size:1.02rem}.fn-tile small{opacity:.7;font-size:.82rem;line-height:1.3}.fn-tile.lk{opacity:.7}" +
      ".fn-my{border-radius:16px;padding:.9rem 1rem;background:linear-gradient(135deg,rgba(212,175,90,.2),rgba(30,60,140,.16));border:1px solid rgba(212,175,90,.45)}.fn-myh{display:flex;justify-content:space-between;align-items:center;gap:1rem;margin-bottom:.5rem}.fn-myh span{display:flex;flex-direction:column}.fn-myh small{opacity:.75;font-size:.82rem}.fn-tot{text-align:right}.fn-tot b{font-size:2rem;line-height:1}" +
      ".fn-slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:.35rem}.fn-slot,.fn-li,.fn-pi{display:flex;align-items:center;gap:.6rem;width:100%;text-align:left;padding:.55rem .75rem;border-radius:10px;border:0;background:rgba(128,128,128,.12);color:inherit;font:inherit;cursor:pointer;box-sizing:border-box}" +
      ".fn-slot span,.fn-li span,.fn-pi span{flex:1;display:flex;flex-direction:column;min-width:0}.fn-slot span{flex-direction:row;gap:.3rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}.fn-li small,.fn-pi small{opacity:.65;font-size:.78rem}.fn-li b,.fn-pi b,.fn-slot b{white-space:nowrap}" +
      ".fn-k{font-style:normal;font-size:.62rem;font-weight:800;letter-spacing:.06em;padding:.2rem .35rem;border-radius:6px;background:#1d4ed8;color:#fff;flex:none}.fn-k.s{background:#0f766e}.fn-cap{font-style:normal;color:#d4a017}" +
      ".fn-list{display:flex;flex-direction:column;gap:.3rem}.fn-li.me{box-shadow:inset 0 0 0 2px rgba(212,175,90,.8)}.fn-rk{font-style:normal;display:inline-block;min-width:1.6em;opacity:.7;font-weight:800;flex:none}.fn-flag{font-style:normal;color:#e0a100;font-size:.8rem}.fn-pr{font-style:normal;color:#c084fc;font-size:.8rem}" +
      ".fn-slot.cx-on,.fn-li.cx-on,.fn-pi.cx-on,.fn-tile.cx-on,.fn-tab.cx-on,.fn-ic.cx-on,.fn-key.cx-on{box-shadow:0 0 0 3px #7cc4ff;outline:none}" +
      ".fn-bud{position:relative;display:flex;gap:1rem;flex-wrap:wrap;padding:.6rem .8rem;border-radius:10px;background:rgba(128,128,128,.12);overflow:hidden;font-size:.92rem;margin:.4rem 0}.fn-bud span{position:relative;z-index:1}.fn-bud i{position:absolute;left:0;bottom:0;height:4px;background:linear-gradient(90deg,#3ddc84,#d4af5a)}.fn-bud.over i{background:#e8173f}.fn-bud.over{color:#e8173f}" +
      ".fn-roster{display:flex;flex-direction:column;gap:.3rem;margin:.4rem 0}.fn-rrow{display:flex;align-items:center;gap:.5rem;padding:.4rem .6rem;border-radius:10px;background:rgba(212,175,90,.12)}.fn-rrow span{flex:1;display:flex;flex-direction:column;min-width:0}.fn-rrow small{opacity:.65;font-size:.78rem}" +
      ".fn-ic{font:inherit;color:inherit;border:1px solid rgba(128,128,128,.35);background:rgba(128,128,128,.08);border-radius:8px;padding:.35rem .6rem;cursor:pointer}.fn-ic.on{background:#d4a017;border-color:#d4a017;color:#111}" +
      ".fn-tabs{display:flex;gap:.35rem;flex-wrap:wrap;align-items:center;margin:.8rem 0 .4rem}.fn-sp{flex:1}.fn-tab{font:inherit;font-weight:700;color:inherit;padding:.5rem .9rem;border-radius:999px;border:1px solid rgba(128,128,128,.35);background:rgba(128,128,128,.08);cursor:pointer}.fn-tab.sm{font-size:.82rem;padding:.35rem .7rem}.fn-tab.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}" +
      ".fn-find{width:100%;box-sizing:border-box;margin:.2rem 0 .5rem}.fn-pool{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.3rem}.fn-pi em{font-style:normal;font-weight:800;width:1.4em;text-align:center}.fn-pi.on{background:rgba(29,78,216,.22)}.fn-pi.dim{opacity:.6}" +
      ".fn-warn{color:#e8173f;font-weight:700;font-size:.9rem;align-self:center}.fn-empty{opacity:.7;padding:.8rem 0}.fn-foot{opacity:.6;font-size:.8rem;margin-top:.8rem}.fn-err{background:rgba(232,23,63,.14);border-radius:10px;padding:.7rem .9rem;margin:.6rem 0}" +
      ".fn-busy{display:flex;gap:.6rem;align-items:center;opacity:.75;padding:1rem 0}.fn-spin{width:18px;height:18px;border-radius:50%;border:3px solid rgba(128,128,128,.3);border-top-color:currentColor;animation:fnsp 1s linear infinite}@keyframes fnsp{to{transform:rotate(360deg)}}" +
      ".fn-vs{display:flex;align-items:center;justify-content:center;gap:1.2rem;padding:.8rem;border-radius:14px;background:rgba(128,128,128,.1)}.fn-vs span{display:flex;flex-direction:column;align-items:center;min-width:8em}.fn-vs b{font-size:2rem}.fn-vs .lead b{color:#3ddc84}.fn-vs i{font-style:normal;opacity:.6}" +
      ".fn-mu{justify-content:space-between}.fn-mu span{flex:1}.fn-mu span:last-child{text-align:right}.fn-mu i{font-style:normal;opacity:.6}.fn-mu.me{box-shadow:inset 0 0 0 2px rgba(212,175,90,.8)}" +
      ".fn-code{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;padding:.6rem .9rem;border-radius:12px;background:rgba(128,128,128,.1)}.fn-code span{opacity:.7;font-size:.85rem}.fn-code b{font-size:1.6rem;letter-spacing:.2em;font-family:ui-monospace,Menlo,monospace}.fn-code.big{justify-content:center}.fn-code.big b{font-size:2.6rem}" +
      ".fn-clock{padding:.8rem 1rem;border-radius:14px;background:rgba(128,128,128,.12);display:flex;flex-direction:column;gap:.2rem}.fn-clock.mine{background:linear-gradient(90deg,#e8173f,#8a1328);color:#fff}.fn-clock b{font-size:1.2rem}.fn-sub2{opacity:.8;font-size:.9rem;margin:.6rem 0}" +
      ".fn-rules ul{margin:0;padding:.3rem .5rem .3rem 1.6rem;line-height:1.6;border-radius:10px}.fn-sec.cx-on{box-shadow:0 0 0 3px #7cc4ff;outline:none}.fn-rules li{margin:.15rem 0}" +
      ".fn-kv{font-size:1.5rem;font-weight:700;min-height:2.2rem;padding:.4rem .7rem;border-radius:10px;background:rgba(128,128,128,.12);margin:.4rem 0 .7rem;letter-spacing:.1em}.fn-kv .ph{opacity:.45;font-weight:400;letter-spacing:0}.fn-car{display:inline-block;width:2px;height:1.2em;background:currentColor;vertical-align:-3px;margin-left:2px;animation:fnbl 1s steps(2) infinite}@keyframes fnbl{50%{opacity:0}}" +
      ".fn-keys{display:grid;grid-template-columns:repeat(10,1fr);gap:.3rem}.fn-key{font:inherit;font-weight:700;color:inherit;padding:.55rem 0;border-radius:8px;border:1px solid rgba(128,128,128,.3);background:rgba(128,128,128,.1);cursor:pointer}.fn-key.wide{grid-column:span 3}" +
      ".fn-card{background:linear-gradient(135deg,#8a6a1c,#1d2a55)!important}" +
      "html.tv .fn-ov .cx-box,.cx-tv.fn-ov .cx-box{font-size:1.1rem}html.tv .fn-tiles,.cx-tv.fn-ov .fn-tiles{grid-template-columns:repeat(4,1fr)}html.tv .fn-slots,.cx-tv.fn-ov .fn-slots{grid-template-columns:repeat(2,1fr)}html.tv .fn-pool,.cx-tv.fn-ov .fn-pool{grid-template-columns:repeat(2,1fr)}" +
      "@media (max-width:520px){.fn-tiles{grid-template-columns:1fr 1fr}.fn-tile{min-height:92px}.fn-pool,.fn-slots{grid-template-columns:1fr}.fn-tot b{font-size:1.6rem}.fn-vs b{font-size:1.6rem}.fn-tabs .fn-sp{flex-basis:100%;height:0}}";
    (D.head || D.documentElement).appendChild(st);
  })();

  /* ---------- boot ---------- */
  function boot() {
    var lastTok = null;
    setInterval(function () { var t = tok(); if (t !== lastTok) { lastTok = t; ST = null; bust(""); stLoad(); } }, 5000);
    setTimeout(function () { lastTok = tok(); stLoad(); }, 3500);
    setInterval(function () { if (!D.hidden && tok()) stLoad(); }, 10 * 6e4);
    W.addEventListener("cable-perks", function () { stLoad(); });
    deepLink();
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
  subs.push(function () { try { if (W.CABLE_PLAY && W.CABLE_PLAY._fnRefresh) W.CABLE_PLAY._fnRefresh(); if (H && cur() && cur().v === "hub") paint(); } catch (e) {} });

  W.CABLE_FANTASY = { open: open, card: card, tile: tileHTML, state: function () { return ST; }, _t: { V: V, paint: paint, cache: cache } };
})(window, document);
