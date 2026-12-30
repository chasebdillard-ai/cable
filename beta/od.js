/* Cable BETA On Demand (2026-12-21, Chase). Loaded lazily by beta/beta.js the first time On Demand opens (beta only).
   Takes over the On Demand main menu with a browse view: a hero, Movies / TV Shows / Kids tabs, Continue Watching,
   Because you watched, rows per real genre (search/odx.json), networks, decades, Recently Added; show, movie, genre,
   network, decade and actor pages. The classic menus stay one button away ("Classic menus").
   Rides app.js's own On Demand stack (CABLE.openOD / CABLE.push), so Back, the remote, Kids rules and playback are
   app.js's. Rows render lazily as you scroll; grids render in chunks. Plain ES5.
   2026-12-22 (Chase's launch-day report):
   - Back: every page has a Back button at its top-left; Back (button, phone gesture / browser back via beta.js's
     BX.nav, Escape / Backspace, TV remotes, gamepad B) goes one page back. Pages opened from Home or Search go back
     to Home / Search. Coming back restores the page's scroll position and the card the remote was on.
   - Offline downloads (downloads.js / CABLE_DL, Internet Archive programs only): Download on movie pages and on
     every episode row (progress, Downloaded, remove), "Download season" on show pages, and a Downloads row + page
     in On Demand that opens with no connection. */
(function (W, D) {
  "use strict";
  var BX = W.CABLE_BX; if (!BX || W.CABLE_ODX) return;
  var esc = BX.esc, $ = BX.$, $$ = BX.$$;
  function C() { return W.CABLE; }
  var tab = "home", lastFocus = {}, HERO_N = 6;

  /* ---------- data helpers ---------- */
  function d() { return BX.d; }
  function srcName(s) { return String((d().src || [])[s] || "").replace(/\s*\([^)]*\)$/, ""); }
  function gname(g) { return d().genres[g]; }
  function resumeMap() {
    var acc = "guest", s = BX.lsg("hvplus_session", null); if (s && s.user && s.user.id) acc = s.user.id;
    return BX.lsg("cable_resume_" + acc + BX.sfx(), {});
  }
  function okS(s) { return BX.okSeries(s); }
  function seriesSub(s) { return [BX.netOf(s), s.y || "", s.v.length + (s.v.length === 1 ? " episode" : " episodes")].filter(Boolean).join(" · "); }
  function isKidsS(s) { var k = d().gi.Kids, a = d().gi.Animation, f = d().gi.Family; return (s.g || []).indexOf(k) >= 0 || (s.g || []).indexOf(a) >= 0 && (s.g || []).indexOf(f) >= 0; }
  function isKidsM(m) { var k = d().gi.Kids, f = d().gi.Family, a = d().gi.Animation; return (m[1] || []).some(function (g) { return g === k || g === f || g === a; }); }
  function seriesList(filter) { return d().series.filter(function (s) { return okS(s) && (!filter || filter(s)); }); }
  function movieList(filter) { return d().movies.filter(function (m) { return BX.okVid(m[0]) && (!filter || filter(m)); }); }
  function added(i) { var t = BX.item(i); return t ? t[9] || "" : ""; }
  function heroPool() {
    var sd = BX.daySeed(), kidsTab = tab === "kids" || BX.kids(), out = [];
    if (tab !== "movies") {
      var ss = seriesList(function (s) { return s.i && s.d && s.v.length >= 6 && (!kidsTab || isKidsS(s)); });
      ss.sort(function (a, b) { return b.v.length - a.v.length; });
      BX.shuffle(ss.slice(0, 40), sd + tab.length).slice(0, HERO_N).forEach(function (s) {
        out.push({ art: BX.seriesArt(s), kick: [BX.netOf(s), s.y || ""].filter(Boolean).join(" \u00b7 "), title: s.n,
          meta: (s.g || []).slice(0, 3).map(gname).concat([s.v.length + (s.v.length === 1 ? " episode" : " episodes")]).join(" \u00b7 "), desc: s.d || "", play: "play:" + s.k, det: "sh:" + s.k });
      });
    } else {
      var ms = movieList(function (m) { return m[2] && m[2].length >= 3 && (m[1] || []).length; });
      BX.shuffle(ms, sd).slice(0, HERO_N).forEach(function (m) {
        var t = BX.item(m[0]);
        out.push({ art: BX.thumb(t[0]), kick: "Movie" + (t[8] ? " \u00b7 " + t[8] : "") + " \u00b7 " + BX.dur(t[2]), title: String(t[1]).replace(/\s*\((19|20)\d\d\)$/, ""),
          meta: (m[1] || []).slice(0, 3).map(gname).join(" \u00b7 "), desc: "Starring " + m[2].slice(0, 4).map(function (p) { return d().people[p]; }).join(", "), play: "vi:" + m[0], det: "mv:" + m[0] });
      });
    }
    return out;
  }

  // season / episode / clean title, from the catalog fields or the title text ("Name S1 E2: x", "x - S1 3", "S01E05", "Season 6, Episode 5")
  var SEc = {};
  function se(i) {
    if (SEc[i]) return SEc[i];
    var t = BX.item(i) || [], ti = String(t[1] || ""), s = t[5] || 0, e = t[6] || 0, m, clean = ti;
    if ((m = /\bS(\d{1,2})\s*E(\d{1,3})\b\s*[:\-]?\s*(.*)$/i.exec(ti))) { s = s || +m[1]; e = e || +m[2]; clean = m[3] || ""; }
    else if ((m = /^(.*?)\s*-\s*S(\d{1,2})\s+(\d{1,3})$/.exec(ti))) { s = s || +m[2]; e = e || +m[3]; clean = m[1]; }
    else if ((m = /Season (\d+),? Episode (\d+)/i.exec(ti))) { s = s || +m[1]; e = e || +m[2]; clean = ""; }
    clean = clean.replace(/^[^:]{2,60}:\s+/, "").trim() || (e ? "Episode " + e : ti);
    return (SEc[i] = [s, e, clean]);
  }
  /* ---------- offline downloads (downloads.js) ---------- */
  function DL() { return W.CABLE_DL; }
  function dlURL(i) { var t = BX.item(i); return t ? t[0] : ""; }
  function dlOK(i) { var x = DL(); return !!(x && x.can && x.can(dlURL(i))); }
  var dlArm = {};   // url -> time the "Remove?" confirm was shown
  function dlState(i) {
    var x = DL(), u = dlURL(i), st = x.state(u);
    return st.busy ? "busy" : st.done ? (dlArm[u] && Date.now() - dlArm[u] < 4000 ? "arm" : "done") : x.queued && x.queued(i) ? "queued" : "none";
  }
  function dlIconInner(i) {
    var st = dlState(i), p = DL().state(dlURL(i)).p;
    return st === "busy" ? '<span class="bx-dlp">' + Math.round(p * 100) + "%</span>" : st === "done" ? "&#10003;" : st === "arm" ? '<span class="bx-dlp">Remove?</span>' : st === "queued" ? '<span class="bx-dlp">&#8230;</span>' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 19.5h14"/></svg>';
  }
  function dlIconLabel(i) { var st = dlState(i); return st === "busy" ? "Downloading" : st === "done" ? "Downloaded. Press to remove the download" : st === "arm" ? "Press again to remove the download" : st === "queued" ? "Waiting to download" : "Download for Offline Mode"; }
  function dlIcon(i) {
    var st = dlState(i);
    return '<button type="button" class="f bx-dle s-' + st + '" data-bx="dl:' + i + '" data-bxdl="' + i + '" aria-label="' + esc(dlIconLabel(i)) + '" title="' + esc(dlIconLabel(i)) + '">' + dlIconInner(i) + "</button>";
  }
  function dlBtnInner(i) {
    var st = dlState(i), p = DL().state(dlURL(i)).p;
    return st === "busy" ? "&#8595; Downloading " + Math.round(p * 100) + "%" : st === "done" ? "&#10003; Downloaded" : st === "arm" ? "Press again to remove" : st === "queued" ? "Waiting to download\u2026" : "&#8595; Download";
  }
  function dlBtn(i) {
    if (!dlOK(i)) return "";
    return '<button type="button" class="btn f bx-dlb s-' + dlState(i) + '" data-bx="dl:' + i + '" data-bxdl="' + i + '" data-big="1">' + dlBtnInner(i) + "</button>";
  }
  function dlPaint() {
    var L = list(); if (!L || !DL()) return;
    $$("[data-bxdl]", L).forEach(function (b) {
      var i = +b.getAttribute("data-bxdl"), st = dlState(i), h = b.getAttribute("data-big") ? dlBtnInner(i) : dlIconInner(i);
      if (b.__h !== h) { b.innerHTML = h; b.__h = h; }
      b.className = b.className.replace(/\bs-\w+/, "s-" + st);
      if (!b.getAttribute("data-big")) { b.setAttribute("aria-label", dlIconLabel(i)); b.title = dlIconLabel(i); }
    });
    $$(".bx-dlrm", L).forEach(function (b) { var i = +b.getAttribute("data-bx").split(":")[1]; b.hidden = !DL().has(dlURL(i)); });
    var sb = L.querySelector(".bx-dlseason"), pg = L.__pg;
    if (sb && pg && pg.dlSeasonLabel) sb.innerHTML = pg.dlSeasonLabel();
    var dr = L.querySelector(".bx-dlrowod");
    if (dr) { var h2 = dlRowHTML(); if (dr.__h !== h2) { dr.innerHTML = h2; dr.__h = h2; } }
    if (pg && pg.dlPage) pg.dlPage(L);
  }
  (function () { var x = DL(), t = 0; if (x && x.onChange) x.onChange(function () { clearTimeout(t); t = setTimeout(dlPaint, 120); }); })();
  function dlTap(i, b) {
    var x = DL(), u = dlURL(i), st = dlState(i);
    if (st === "none") { x.start(i); }
    else if (st === "busy" || st === "queued") { toast(st === "busy" ? "Downloading\u2026 " + Math.round(x.state(u).p * 100) + "% (keep Cable open)" : "Waiting for the other downloads to finish"); }
    else if (st === "done") { if (b && b.getAttribute("data-big")) return x.play(u); dlArm[u] = Date.now(); setTimeout(dlPaint, 4100); }
    else if (st === "arm") { delete dlArm[u]; x.remove(u); }
    dlPaint();
  }
  function toast(m) { try { if (W.CX && W.CX.toast) W.CX.toast(m, 3500); } catch (e) {} }
  function dlItems() { var x = DL(); return x ? x.list().filter(function (y) { return y.done || x.state(y.u).busy; }) : []; }
  function dlRowHTML() {
    var cards = BX.dlCards ? BX.dlCards(20) : "";
    if (!cards) return "";
    var off = navigator.onLine === false;
    return '<h2>Downloads <small>' + (off ? "You're offline \u00b7 these play without a connection" : "Saved on this device for Offline Mode") + '</small> <button type="button" class="bx-more f" data-bx="dls:">See all</button></h2><div class="rail">' + cards + "</div>";
  }
  function downloadsPage() {
    var pg = page("Downloads", '<header class="bx-ph"><h1>Downloads</h1><p class="bx-dlsum"></p></header><div class="bx-dllist"></div>', function (L) { pg.dlPage(L); });
    pg.dlPage = function (L) {
      var box = L.querySelector(".bx-dllist"), sum = L.querySelector(".bx-dlsum"), x = DL(); if (!box) return;
      var items = dlItems(), tot = 0;
      items.forEach(function (y) { tot += y.sz || 0; });
      if (sum) sum.textContent = items.length ? items.length + (items.length === 1 ? " program" : " programs") + " \u00b7 " + x.mb(tot) + " on this device \u00b7 they play with no connection (Offline Mode)" : "";
      var h = items.length ? items.map(function (y) {
        var st = x.state(y.u), ue = esc(y.u);
        return '<div class="bx-dlit"><button type="button" class="f bx-tile" data-bx="dlp:' + ue + '"><span class="bx-dlth"><img alt="" loading="lazy" src="' + esc(BX.thumb(y.u)) + '" onerror="this.style.visibility=\'hidden\'"></span><span class="bx-tt"><b>' + esc(String(y.t || "Program").replace(/\s*\((19|20)\d\d\)$/, "")) + "</b><small>" + esc(st.busy ? "Downloading " + Math.round(st.p * 100) + "%" : x.mb(y.sz || 0) + " \u00b7 plays offline") + '</small></span><span class="bx-tpl"><svg><use href="#i-play"/></svg></span></button>' +
          (st.busy ? "" : '<button type="button" class="f btn bx-dlx" data-bx="dlx:' + ue + '">Remove</button>') + "</div>";
      }).join("") : '<p class="bx-empty">Nothing downloaded yet. Open a movie or a show in On Demand and press <b>Download</b> (Internet Archive programs) to watch it later with no connection.</p>';
      if (box.__h !== h) { var f = curEl(), fk = f && box.contains(f) ? f.getAttribute("data-bx") : null; box.innerHTML = h; box.__h = h; if (fk) { var nf = box.querySelector('[data-bx="' + fk.replace(/"/g, '\\"') + '"]'); focus(nf || box.querySelector(".f") || L.querySelector(".bx-back")); } }
    };
    return pg;
  }

  /* ---------- markup ---------- */
  function sCard(s) { return BX.seriesCard(s, seriesSub(s)); }
  function mCard(i) { return BX.movieCard(i); }
  function epCard(i, ctxKey, res) {
    var t = BX.item(i); if (!t) return "";
    var x = se(i), sh = d().vs[i] != null ? d().series[d().vs[i]].n : "";
    var sx = (x[0] ? "S" + x[0] + (x[1] ? " E" + x[1] : "") : x[1] ? "E" + x[1] : "");
    var title = sh || x[2];
    var pr = res ? '<div class="prog"><i style="width:' + Math.min(100, res[0] / Math.max(1, res[1]) * 100) + '%"></i></div>' : "";
    return '<button type="button" class="card f bx-ep" data-bx="vi:' + i + '" data-ctx="' + esc(ctxKey || "") + '"><div class="art"><img class="th" loading="lazy" decoding="async" alt="" src="' + esc(BX.thumb(t[0])) + '">' + pr + (sx ? '<span class="bx-se">' + sx + "</span>" : "") + '</div><div class="ct">' + esc(title) + '</div><div class="cs">' + esc((sh ? x[2] + " \u00b7 " : "") + (res ? BX.dur(Math.max(0, res[1] - res[0])) + " left" : BX.dur(t[2]))) + "</div></button>";
  }
  function epTile(i, res) {
    var t = BX.item(i); if (!t) return "";
    var x = se(i);
    var pr = res ? '<span class="bx-tp"><i style="width:' + Math.min(100, res[0] / Math.max(1, res[1]) * 100) + '%"></i></span>' : "";
    var tile = '<button type="button" class="f bx-tile" data-bx="vi:' + i + '"><span class="bx-tn">' + (x[1] || "\u2022") + '</span><span class="bx-tt"><b>' + esc(x[2]) + "</b><small>" + esc((x[0] ? "Season " + x[0] + (x[1] ? ", Episode " + x[1] : "") + " \u00b7 " : "") + BX.dur(t[2]) + (t[8] ? " \u00b7 " + t[8] : "")) + "</small>" + pr + '</span><span class="bx-tpl"><svg><use href="#i-play"/></svg></span></button>';
    var dl = dlOK(i) ? dlIcon(i) : "";
    return dl ? '<div class="bx-epw">' + tile + dl + "</div>" : tile;
  }
  function wlInner(t) {
    var h = BX.wlCards ? BX.wlCards(24) : "";
    if (h && t === "movies") h = h.replace(/<button type="button" class="card f bx-card poster" data-bx="sh:[\s\S]*?<\/button>/g, "");
    if (h && t === "tv") h = h.replace(/<button type="button" class="card f bx-card poster" data-bx="mv:[\s\S]*?<\/button>/g, "");
    return h && /class="card/.test(h) ? "<h2>Watch Later <small>Saved for later</small></h2><div class=\"rail\">" + h + "</div>" : "";
  }
  function wlRow(t) { var h = t === "kids" ? "" : wlInner(t); return '<section class="row bx-row bx-wlrowod" data-t="' + t + '"' + (h ? "" : " hidden") + ">" + h + "</section>"; }
  function wlPaintRoot() {
    var L = list(), r = L && L.querySelector(".odx-root .bx-wlrowod"); if (!r) return;
    var h = wlInner(r.getAttribute("data-t") || "home");
    if (r.__h === undefined) r.__h = r.innerHTML;
    if (r.__h !== h) {
      var cur = curEl(), fk = cur && r.contains(cur) ? cur.getAttribute("data-bx") : null, rl = r.querySelector(".rail"), sl = rl ? rl.scrollLeft : 0;
      r.innerHTML = h; r.__h = h; r.hidden = !h;
      var r2 = r.querySelector(".rail"); if (r2) r2.scrollLeft = sl;
      if (fk) { var nf = r.querySelector('[data-bx="' + fk + '"]') || r.querySelector(".bx-card"); focus(nf || L.querySelector(".odx .bx-tabs .chip.on")); }
    }
  }
  (function () { if (W.CABLE_WL) W.CABLE_WL.onChange(function () { setTimeout(function () { try { if (C() && C().S.mode === "od") wlPaintRoot(); } catch (e) {} }, 0); }); })();
  function chip(act, label, on) { return '<button type="button" class="chip f' + (on ? " on" : "") + '" data-bx="' + esc(act) + '">' + esc(label) + "</button>"; }
  function row(title, small, cards, more) {
    if (!cards) return "";
    return '<section class="row bx-row"><h2>' + esc(title) + (small ? " <small>" + esc(small) + "</small>" : "") + (more ? ' <button type="button" class="bx-more f" data-bx="' + esc(more) + '">See all</button>' : "") + '</h2><div class="rail">' + cards + "</div></section>";
  }

  /* hero: one featured title at a time, ambient poster backdrop, crossfade */
  function heroHTML(list) {
    if (!list.length) return "";
    var dots = list.map(function (s, j) { return '<i' + (j ? "" : ' class="on"') + "></i>"; }).join("");
    return '<div class="bx-hero" data-n="0"><div class="bx-hbg"></div><div class="bx-hshade"></div><div class="bx-hin"><div class="bx-htx"></div><div class="bx-hpo"></div></div><div class="bx-hdots">' + dots + "</div></div>";
  }
  function heroFill(el, h, list, j) {
    var bg = el.querySelector(".bx-hbg"), po = el.querySelector(".bx-hpo"), tx = el.querySelector(".bx-htx");
    el.classList.add("sw");
    setTimeout(function () {
      bg.style.backgroundImage = "url('" + String(h.art).replace(/'/g, "%27") + "')";
      po.innerHTML = '<img alt="" decoding="async" src="' + esc(h.art) + '"><i class="bx-gloss"></i>';
      tx.innerHTML = '<div class="bx-kick">' + esc(h.kick) + '</div><h1 class="bx-ht">' + esc(h.title) + '</h1><div class="bx-hm">' + esc(h.meta) + '</div><p class="bx-hd">' + esc(h.desc) + '</p><div class="bx-hb"><button type="button" class="btn pri f" data-bx="' + h.play + '"><svg><use href="#i-play"/></svg>Play</button><button type="button" class="btn f" data-bx="' + h.det + '"><svg><use href="#i-info"/></svg>Details</button>' + (list.length > 1 ? '<button type="button" class="btn f bx-hnext" data-bx="hero:next" aria-label="Next">&#8250;</button>' : "") + "</div>";
      $$(".bx-hdots i", el).forEach(function (x, k) { x.className = k === j ? "on" : ""; });
      el.setAttribute("data-n", j);
      el.classList.remove("sw");
    }, el.getAttribute("data-init") ? 220 : 0);
    el.setAttribute("data-init", "1");
  }

  /* ---------- root (browse) ---------- */
  var rootView = null;
  function rowsFor(t) {
    var D0 = d(), out = [], tst = BX.taste() || { top: [], seen: {} }, sd = BX.daySeed(), kidsOnly = t === "kids" || BX.kids();
    var res = resumeMap(), c = C();
    // Continue Watching (this profile's resume points)
    if (t !== "kids" || true) out.push(function () {
      if (!c || !c.VIDX) return "";
      var ks = Object.keys(res).filter(function (id) { return c.VIDX[id] != null && BX.okVid(c.VIDX[id]); }).sort(function (a, b) { return res[b][2] - res[a][2]; }).slice(0, 16);
      return row("Continue Watching", "", ks.map(function (id) { return epCard(c.VIDX[id], "", res[id]); }).join(""));
    });
    // Watch Later (2026-12-24): this profile's saved shows and movies, newest first (kept hidden while empty so a + can bring it in)
    out.push(function () { return wlRow(t); });
    if (tst.lastS != null && t !== "movies") out.push(function () {
      var sim = BX.similar(tst.lastS, 20).filter(function (k) { return !tst.seen["s" + k] && (!kidsOnly || isKidsS(D0.series[k])); });
      return row("Because you watched " + D0.series[tst.lastS].n, "", sim.map(function (k) { return sCard(D0.series[k]); }).join(""));
    });
    // Recently Added
    out.push(function () {
      var L = [];
      if (t !== "movies") seriesList(function (s) { return !kidsOnly || isKidsS(s); }).forEach(function (s) { L.push([added(s.v[s.v.length - 1]), "s", s]); });
      if (t !== "tv") movieList(function (m) { return !kidsOnly || isKidsM(m); }).forEach(function (m) { L.push([added(m[0]), "m", m[0]]); });
      L.sort(function (a, b) { return a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0; });
      return row("Recently Added", "", L.slice(0, 20).map(function (x) { return x[1] === "s" ? sCard(x[2]) : mCard(x[2]); }).join(""));
    });
    // genres: this profile's top genres first, then the rest
    var order = [];
    tst.top.forEach(function (g) { if (order.indexOf(g) < 0) order.push(g); });
    var base = kidsOnly ? ["Kids", "Animation", "Family", "Adventure", "Comedy", "Fantasy"] :
      t === "movies" ? ["Action", "Comedy", "Drama", "Horror", "Thriller", "Sci-Fi", "Romance", "Family", "Animation", "Crime", "Adventure", "Fantasy", "Holiday", "Music", "War", "Western", "Documentary", "Combat Sports", "Mystery", "History"] :
      t === "tv" ? ["Comedy", "Drama", "Reality", "Crime", "Sci-Fi", "Action", "Animation", "Kids", "True Crime", "Documentary", "Talk & Variety", "Game Shows", "Wrestling", "Sports", "Mystery", "Fantasy", "Horror", "Anime", "Nature", "News", "Music"] :
      ["Comedy", "Action", "Drama", "Reality", "Crime", "Sci-Fi", "Horror", "Animation", "Kids", "Family", "True Crime", "Documentary", "Wrestling", "Thriller", "Romance", "Talk & Variety", "Game Shows", "Fantasy", "Sports", "Holiday", "Music", "Anime", "Mystery", "War", "Western", "Nature", "News", "Combat Sports"];
    base.forEach(function (n) { var g = D0.gi[n]; if (g != null && order.indexOf(g) < 0) order.push(g); });
    if (kidsOnly) order = order.filter(function (g) { return ["Kids", "Animation", "Family", "Adventure", "Comedy", "Fantasy", "Music"].indexOf(gname(g)) >= 0; });
    order.forEach(function (g, j) {
      out.push(function () {
        var B = D0.byG[g], items = [];
        if (t !== "movies") BX.shuffle(B.s, sd + g).forEach(function (k) { var s = D0.series[k]; if (items.length < 20 && okS(s) && (!kidsOnly || isKidsS(s))) items.push([s.v.length, sCard(s)]); });
        if (t !== "tv") BX.shuffle(B.m, sd + 31 + g).forEach(function (i) { if (items.length < (t === "movies" ? 24 : 26) && BX.okVid(i)) items.push([0, mCard(i)]); });
        if (t === "home") items = BX.shuffle(items, sd + g * 7);
        var lab = gname(g) + (t === "movies" ? " Movies" : t === "tv" ? " Shows" : "");
        return row(lab, j < tst.top.length && tst.n ? "Because you like " + gname(g) : "", items.map(function (x) { return x[1]; }).join(""), "g:" + g + ":" + t);
      });
      if (j === 3) out.push(netRow);
      if (j === 7 && !kidsOnly) out.push(decRow);
    });
    function netRow() {
      var cnt = {};
      seriesList(function (s) { return !kidsOnly || isKidsS(s); }).forEach(function (s) { if (BX.netOf(s)) cnt[s.s] = (cnt[s.s] || 0) + s.v.length; });
      var ks = Object.keys(cnt).filter(function (k) { return srcName(+k); }).sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, 24);
      Object.keys(cnt).forEach(function (k) { var nm = srcName(+k); if ((nm === "NXT Hub" || nm === "AEW Hub" || nm === "Power Rangers") && ks.indexOf(k) < 0) ks.unshift(k); });
      /* 2026-12-26 (Chase): the Power Rangers hub always leads the Networks row */
      ks.sort(function (a, b) { return (srcName(+b) === "Power Rangers") - (srcName(+a) === "Power Rangers"); });
      return '<section class="row bx-row"><h2>Networks</h2><div class="rail bx-chips">' + ks.map(function (k) { return '<button type="button" class="f bx-net" data-bx="net:' + k + '"><b>' + esc(srcName(+k)) + "</b><small>" + cnt[k].toLocaleString() + " episodes</small></button>"; }).join("") + "</div></section>";
    }
    function decRow() {
      var dec = {};
      if (t !== "tv") movieList().forEach(function (m) { var t2 = BX.item(m[0]); if (t2 && t2[8]) dec[10 * Math.floor(t2[8] / 10)] = 1; });
      if (t !== "movies") seriesList().forEach(function (s) { if (s.y) dec[10 * Math.floor(s.y / 10)] = 1; });
      var ks = Object.keys(dec).map(Number).filter(function (y) { return y >= 1930; }).sort(function (a, b) { return b - a; });
      return '<section class="row bx-row"><h2>Decades</h2><div class="rail bx-chips">' + ks.map(function (y) { return '<button type="button" class="f bx-net bx-dec" data-bx="dec:' + y + ":" + t + '"><b>' + (y < 2000 ? "'" + String(y).slice(2) + "s" : y + "s") + "</b><small>" + (t === "movies" ? "Movies" : t === "tv" ? "TV" : "Movies & TV") + "</small></button>"; }).join("") + "</div></section>";
    }
    return out;
  }

  function rootHTML() {
    var tabs = [["home", "Featured"], ["movies", "Movies"], ["tv", "TV Shows"]];
    if (!BX.kids()) tabs.push(["kids", "Kids"]);
    var pool = heroPool();
    return '<div class="odx odx-root"><div class="bx-tabs">' + tabs.map(function (x) { return chip("tab:" + x[0], x[1], tab === x[0]); }).join("") +
      '<span class="bx-sp"></span>' + chip("search:", "Search") + chip("dls:", "Downloads") + (BX.classic ? chip("classic:", "Classic menus") : "") + "</div>" + (navigator.onLine === false ? '<section class="row bx-row bx-dlrowod">' + dlRowHTML() + "</section>" + heroHTML(pool) : heroHTML(pool) + '<section class="row bx-row bx-dlrowod">' + dlRowHTML() + "</section>") + '<div class="bx-rows"></div><div class="bx-sent"></div></div>';
  }

  function mountRoot(list) {
    var root = list.querySelector(".odx-root"); if (!root) return;
    var q = rowsFor(tab), rows = root.querySelector(".bx-rows"), sent = root.querySelector(".bx-sent");
    function more(n) {
      var h = "";
      while (q.length && n > 0) { var x = q.shift()(); if (x) { h += x; n--; } }
      if (h) rows.insertAdjacentHTML("beforeend", h);
      if (!q.length && io) io.disconnect();
    }
    var io = W.IntersectionObserver ? new IntersectionObserver(function (en) { if (en[0].isIntersecting) more(3); }, { root: list, rootMargin: "0px 0px 900px 0px" }) : null;
    more(4); if (io) io.observe(sent); else more(99);
    list.__fill = function () { if (!q.length) return false; more(3); return true; };
    // hero rotation
    var hero = root.querySelector(".bx-hero"), pool = heroPool(); hero && (hero.__pool = pool);
    if (hero && pool.length) {
      heroFill(hero, pool[0], pool, 0);
      clearInterval(mountRoot.t);
      mountRoot.t = setInterval(function () {
        if (!hero.isConnected || (C() && C().S.mode !== "od")) return clearInterval(mountRoot.t);
        var cur = C() && C().tvnav.cur(); if (cur && hero.contains(cur)) return;   // don't move it under the remote
        heroNext(hero);
      }, 9000);
    }
  }
  function heroNext(hero) {
    var pool = hero.__pool || heroPool(); if (!pool.length) return;
    var j = (+hero.getAttribute("data-n") + 1) % pool.length; heroFill(hero, pool[j], pool, j);
  }

  /* ---------- pages ---------- */
  function backBar(title) {
    return '<div class="bx-top"><button type="button" class="f bx-back" data-bx="back:" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4.5 7.5 12l7.5 7.5"/></svg><span>Back</span></button><span class="bx-topt">' + esc(title) + "</span></div>";
  }
  function page(title, html, mount) {
    var o = { title: title, items: [], kb: true, kbKey: key, pre: '<div class="odx odx-page">' + backBar(title) + html + "</div>" };
    o.after = function (list) { list.__pg = o; after(list); if (mount) mount(list); restore(list, o); };
    return o;
  }
  function grid(list, items, chunk) {
    var g = list.querySelector(".bx-grid"), sent = list.querySelector(".odx .bx-sent"), k = 0; chunk = chunk || 48;
    if (!g) return;
    function more() { var h = ""; for (var n = 0; n < chunk && k < items.length; n++, k++) h += items[k](); if (h) g.insertAdjacentHTML("beforeend", h); if (k >= items.length && io) io.disconnect(); }
    var io = W.IntersectionObserver && sent ? new IntersectionObserver(function (en) { if (en[0].isIntersecting) more(); }, { root: list, rootMargin: "0px 0px 1200px 0px" }) : null;
    more(); if (io) io.observe(sent); else while (k < items.length) more();
    list.__fill = function () { if (k >= items.length) return false; more(); return true; };
  }
  function gridPage(title, sub, items) {
    return page(title, '<header class="bx-ph"><h1>' + esc(title) + "</h1>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + '</header><div class="bx-grid"></div><div class="bx-sent"></div>', function (list) { grid(list, items); });
  }
  function itemsOf(series, movies) {
    return series.map(function (s) { return function () { return sCard(s); }; }).concat(movies.map(function (i) { return function () { return mCard(i); }; }));
  }
  function genrePage(g, t) {
    g = +g; var kidsOnly = BX.kids() || t === "kids";
    var ss = t === "movies" ? [] : d().byG[g].s.map(function (k) { return d().series[k]; }).filter(function (s) { return okS(s) && (!kidsOnly || isKidsS(s)); }).sort(function (a, b) { return b.v.length - a.v.length; });
    var ms = t === "tv" ? [] : d().byG[g].m.filter(BX.okVid).sort(function (a, b) { return ((BX.item(b) || [])[8] || 0) - ((BX.item(a) || [])[8] || 0); });
    return gridPage(gname(g) + (t === "movies" ? " Movies" : t === "tv" ? " Shows" : ""), (ss.length ? ss.length + " shows" : "") + (ss.length && ms.length ? " · " : "") + (ms.length ? ms.length + " movies" : ""), itemsOf(ss, ms));
  }
  function netPage(k) {
    k = +k;
    var pr = srcName(k) === "Power Rangers"; /* Power Rangers hub: series in air order (catalog order), not by size */
    var ss = seriesList(function (s) { return s.s === k; }).sort(function (a, b) { return pr ? a.v[0] - b.v[0] : b.v.length - a.v.length; });
    var ms = movieList(function (m) { var t = BX.item(m[0]); return t && t[3] === k; }).map(function (m) { return m[0]; });
    return gridPage(srcName(k), ss.length + " shows" + (ms.length ? " · " + ms.length + " movies" : ""), itemsOf(ss, ms));
  }
  function decPage(y, t) {
    y = +y;
    var ss = t === "movies" ? [] : seriesList(function (s) { return s.y >= y && s.y < y + 10; }).sort(function (a, b) { return b.v.length - a.v.length; });
    var ms = t === "tv" ? [] : movieList(function (m) { var x = BX.item(m[0]); return x && x[8] >= y && x[8] < y + 10; }).map(function (m) { return m[0]; });
    return gridPage("The " + (y < 2000 ? "'" + String(y).slice(2) : y) + "s", "", itemsOf(ss, ms));
  }
  function personPage(p) {
    p = +p; var r = BX.personItems(p), name = d().people[p];
    return gridPage("Movies & shows with " + name, (r.m.length ? r.m.length + (r.m.length === 1 ? " movie" : " movies") : "") + (r.m.length && r.s.length ? " · " : "") + (r.s.length ? r.s.length + (r.s.length === 1 ? " show" : " shows") : ""), itemsOf(r.s, r.m));
  }
  function castChips(ids) {
    return (ids || []).slice(0, 12).map(function (p) { return '<button type="button" class="chip f bx-cast" data-bx="pp:' + p + '">' + esc(d().people[p]) + "</button>"; }).join("");
  }
  function showPage(k) {
    var s = d().series[+k], c = C(), res = resumeMap(), seasons = {}, other = [];
    s.v.forEach(function (i) { var t = BX.item(i); if (!t || !BX.okVid(i)) return; var x = se(i); if (x[0]) (seasons[x[0]] = seasons[x[0]] || []).push(i); else other.push(i); });
    var sk = Object.keys(seasons).map(Number).sort(function (a, b) { return a - b; });
    var cur = sk.length ? sk[0] : 0;
    // resume: the most recent episode with a resume point, else the first
    var resumeI = null, best = 0;
    s.v.forEach(function (i) { var t = BX.item(i); var r = t && res[t[0]]; if (r && r[2] > best) { best = r[2]; resumeI = i; } });
    if (resumeI != null && se(resumeI)[0]) cur = se(resumeI)[0];
    var first = resumeI != null ? resumeI : (sk.length ? seasons[sk[0]][0] : other[0]);
    var anyDL = !!DL() && s.v.some(function (i) { return BX.okVid(i) && dlOK(i); });
    var g = (s.g || []).map(function (x) { return '<button type="button" class="chip f" data-bx="g:' + x + ':home">' + esc(gname(x)) + "</button>"; }).join("");
    var html = '<div class="bx-det"><div class="bx-dbg" style="background-image:url(\'' + esc(BX.seriesArt(s)).replace(/'/g, "%27") + '\')"></div><div class="bx-dshade"></div><div class="bx-din"><div class="bx-dpo"><img alt="" src="' + esc(BX.seriesArt(s)) + '"><i class="bx-gloss"></i></div><div class="bx-dtx">' +
      '<div class="bx-kick">' + esc(seriesSub(s)) + '</div><h1 class="bx-ht">' + esc(s.n) + "</h1>" + (s.d ? '<p class="bx-hd">' + esc(s.d) + "</p>" : "") +
      '<div class="bx-hb">' + (first != null ? '<button type="button" class="btn pri f" data-bx="vi:' + first + '" data-ctx="s' + s.k + '"><svg><use href="#i-play"/></svg>' + (resumeI != null ? "Resume" : "Play") + "</button>" : "") + '<button type="button" class="btn f" data-bx="shuf:' + s.k + '">Shuffle</button>' + (BX.wlBtn ? BX.wlBtn("sh", s.k) : "") + (anyDL ? '<button type="button" class="btn f bx-dlseason" data-bx="dlseason:">&#8595; Download season</button>' : "") + "</div>" +
      (g ? '<div class="bx-chipsrow">' + g + "</div>" : "") + (s.c && s.c.length ? '<div class="bx-castl">Cast</div><div class="bx-chipsrow">' + castChips(s.c) + "</div>" : "") + "</div></div></div>" +
      (sk.length > 1 ? '<div class="bx-seasons">' + sk.map(function (n) { return chip("season:" + n, "Season " + n, n === cur); }).join("") + (other.length ? chip("season:0", "More", false) : "") + "</div>" : "") +
      '<div class="bx-grid bx-eps"></div><div class="bx-sent"></div>' +
      '<div class="bx-likes"></div>';
    var pg = page(s.n, html, function (list) {
      fillSeason(list, cur);
      var likes = BX.similar(s.k, 18).filter(function (x) { return okS(d().series[x]); });
      var lk = list.querySelector(".bx-likes"); if (lk) lk.innerHTML = row("More like " + s.n, "", likes.map(function (x) { return sCard(d().series[x]); }).join(""));
    });
    function fillSeason(list, n) {
      pg.cur = n;
      var eps = (n ? seasons[n] : other) || other;
      eps = eps.slice().sort(function (a, b) { var x = se(a), y = se(b); return (x[1] || 999) - (y[1] || 999) || a - b; });
      pg.ctxList = eps;
      var g2 = list.querySelector(".bx-eps"); if (!g2) return; g2.innerHTML = "";
      list.__ctx = eps;
      grid(list, eps.map(function (i) { return function () { var t = BX.item(i); return epTile(i, t && res[t[0]]); }; }), 40);
      $$(".bx-seasons .chip", list).forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-bx") === "season:" + n); });
      // 2026-12-24: keep the picked season in view in the (sideways-scrolling) chip row, without moving the page
      var sr = list.querySelector(".bx-seasons"), so = sr && sr.querySelector(".chip.on");
      if (so && sr.scrollWidth > sr.clientWidth) { var sl = so.getBoundingClientRect().left - sr.getBoundingClientRect().left + sr.scrollLeft; if (sl < sr.scrollLeft || sl + so.offsetWidth > sr.scrollLeft + sr.clientWidth) sr.scrollLeft = Math.max(0, sl - (sr.clientWidth - so.offsetWidth) / 2); }
      var sb = list.querySelector(".bx-dlseason"); if (sb) sb.innerHTML = pg.dlSeasonLabel();
    }
    pg.season = fillSeason; pg.seasons = seasons; pg.other = other; pg.k = s.k;
    pg.cur = cur;
    function seasonEps() { return ((pg.cur ? seasons[pg.cur] : other) || other || []).filter(dlOK); }
    pg.dlSeason = function () {
      var eps = seasonEps(); if (!eps.length) return toast("This season can't be downloaded (it isn't hosted on the Internet Archive).");
      var n = DL().queue(eps.slice().sort(function (a, b) { return (se(a)[1] || 999) - (se(b)[1] || 999); }));
      if (!n) toast(eps.every(function (i) { return DL().has(dlURL(i)); }) ? "This whole season is downloaded. It plays in Offline Mode." : "Already downloading this season");
      dlPaint();
    };
    pg.dlSeasonLabel = function () {
      var eps = seasonEps(), done = 0, work = 0, x = DL();
      eps.forEach(function (i) { var st = dlState(i); if (st === "done" || st === "arm") done++; else if (st === "busy" || st === "queued") work++; });
      var nm = sk.length > 1 && pg.cur ? "season " + pg.cur : sk.length === 1 ? "season" : "all";
      if (!eps.length) return "&#8595; Download " + nm;
      if (done === eps.length) return "&#10003; " + (nm === "all" ? "All" : nm.charAt(0).toUpperCase() + nm.slice(1)) + " downloaded";
      if (work) return "&#8595; Downloading " + done + "/" + eps.length + "\u2026";
      return "&#8595; Download " + nm + " (" + (eps.length - done) + ")";
    };
    return pg;
  }
  function moviePage(i) {
    i = +i; var t = BX.item(i), m = d().mv[i] || [i, [], []], res = resumeMap()[t[0]];
    var title = String(t[1]).replace(/\s*\((19|20)\d\d\)$/, "");
    var g = (m[1] || []).map(function (x) { return '<button type="button" class="chip f" data-bx="g:' + x + ':movies">' + esc(gname(x)) + "</button>"; }).join("");
    var html = '<div class="bx-det"><div class="bx-dbg" style="background-image:url(\'' + esc(BX.thumb(t[0])).replace(/'/g, "%27") + '\')"></div><div class="bx-dshade"></div><div class="bx-din"><div class="bx-dpo"><img alt="" src="' + esc(BX.thumb(t[0])) + '"><i class="bx-gloss"></i></div><div class="bx-dtx">' +
      '<div class="bx-kick">Movie' + (t[8] ? " · " + t[8] : "") + " · " + BX.dur(t[2]) + (srcName(t[3]) ? " · " + esc(srcName(t[3])) : "") + '</div><h1 class="bx-ht">' + esc(title) + "</h1>" +
      '<div class="bx-hb"><button type="button" class="btn pri f" data-bx="vi:' + i + '"><svg><use href="#i-play"/></svg>' + (res ? "Resume" : "Play") + "</button>" + (BX.wlBtn ? BX.wlBtn("mv", i) : "") + dlBtn(i) + (dlOK(i) ? '<button type="button" class="btn f bx-dlrm" data-bx="dlrm:' + i + '"' + (DL().has(dlURL(i)) ? "" : " hidden") + ">Remove download</button>" : "") + "</div>" +
      (g ? '<div class="bx-chipsrow">' + g + "</div>" : "") + (m[2] && m[2].length ? '<div class="bx-castl">Starring</div><div class="bx-chipsrow">' + castChips(m[2]) + "</div>" : "") + "</div></div></div><div class=\"bx-likes\"></div>";
    return page(title, html, function (list) {
      var sc = [], gs = {}; (m[1] || []).forEach(function (x, j) { gs[x] = 3 - Math.min(2, j); });
      d().movies.forEach(function (o) { if (o[0] === i || !BX.okVid(o[0])) return; var v = 0; (o[1] || []).forEach(function (x) { v += gs[x] || 0; }); var y1 = (BX.item(o[0]) || [])[8]; if (y1 && t[8] && Math.abs(y1 - t[8]) < 10) v += 1; if (v) sc.push([o[0], v]); });
      sc.sort(function (a, b) { return b[1] - a[1]; });
      var lk = list.querySelector(".bx-likes"); if (lk) lk.innerHTML = row("More like this", "", sc.slice(0, 18).map(function (x) { return mCard(x[0]); }).join(""));
    });
  }

  /* ---------- glue: focus, keys, clicks ---------- */
  function list() { return $("#odlist"); }
  function after(L) {
    D.documentElement.classList.remove("odx-wait");
    $("#od").classList.add("odx-on");
    var v = L.querySelector(".odx"); if (!v || v.__bx) return; v.__bx = 1;
    v.addEventListener("click", function (e) { var b = e.target.closest("[data-bx]"); if (b) { e.stopPropagation(); act(b); } });
    // remote: start on the remembered element of this page, else the first action
    var c = C(); if (!c) return;
    // (looked up after mount: grid pages add their cards after this runs)
    if (BX.isTV() || (D.activeElement && D.activeElement !== D.body)) setTimeout(function () {
      var pg = L.__pg; if (pg && pg.__st && pg.__st.f) return;
      var dflt = v.querySelector(".bx-hb .btn.pri") || v.querySelector(".bx-tabs .chip.on") || v.querySelector(".f:not(.bx-back)") || v.querySelector(".f");
      if (dflt && v.isConnected && !c.S.navF && !curEl()) focus(dflt);
    }, 0);
  }
  function focus(el) {
    var c = C(), L = list(); if (!c || !el) return;
    c.tvnav.focus(el, L);
    // near the top of a page: show the page from its top (title, art) instead of scrolling the header off
    try { var r = el.getBoundingClientRect(), lr = L.getBoundingClientRect(); if (L.scrollTop && r.bottom - lr.top + L.scrollTop < L.clientHeight * 0.62) L.scrollTop = 0; } catch (e) {}
    dodge(el);
  }
  // the floating live preview (desktop / TV) steps aside while the focused or hovered card is under it
  function dodge(el) {
    var od = $("#od"), p = od && od.querySelector(".od-prev"); if (!p || !el || !el.getBoundingClientRect) return;
    var a = p.getBoundingClientRect(), r = el.getBoundingClientRect();
    var hit = a.width > 0 && r.right > a.left && r.left < a.right && r.bottom > a.top && r.top < a.bottom;
    if (hit) od.classList.add("odx-pipaway"); else od.classList.remove("odx-pipaway");
  }
  (function () {
    var od = $("#od"); if (!od || od.__bxd) return; od.__bxd = 1;
    od.addEventListener("mouseover", function (e) { var b = e.target.closest && e.target.closest(".odx .f"); if (b) dodge(b); });
    od.addEventListener("focusin", function (e) { if (e.target && e.target.closest && e.target.closest(".odx")) dodge(e.target); });
    var t = 0, L0 = list(); if (L0) L0.addEventListener("scroll", function () { clearTimeout(t); t = setTimeout(function () { var c = curEl(); if (c) dodge(c); else od.classList.remove("odx-pipaway"); }, 120); }, true);
  })();
  function curEl() { var c = C(), e = c && c.tvnav.cur(); return e && list().contains(e) ? e : null; }
  function key(k) {
    var L = list(), v = L.querySelector(".odx"); if (!v) return false;
    var cur = curEl();
    if (k === "back") { var pg0 = L.__pg; if (pg0 && pg0.solo) soloLeft = pg0; return false; }
    if (/^(up|down|left|right)$/.test(k)) {
      if (!cur) { focus(v.querySelector(".bx-hb .btn.pri") || v.querySelector(".f")); return true; }
      var nx = C().tvnav.find(v, cur, k);
      if (nx) { focus(nx); return true; }
      if (k === "up") { C().tvnav.bar(); return true; }
      return true;
    }
    if (k === "pgdn" || k === "pgup") { L.scrollTop += (k === "pgdn" ? 1 : -1) * L.clientHeight * 0.8; return true; }
    if (k === "ok") { if (cur) cur.click(); return true; }
    if (k === "info") { if (cur && cur.getAttribute("data-bx")) act(cur, true); return true; }
    return false;   // guide / rec / od / etc: app.js
  }
  function push(p) { var c = C(); if (c && c.push) c.push(p); }
  function act(b, info) {
    var a = b.getAttribute("data-bx") || "", x = a.split(":"), k = x[0];
    if (k === "back") return BX.nav ? BX.nav.back() : C().backTop();
    if (k === "dl") return dlTap(+x[1], b);
    if (k === "dlrm") { var u0 = dlURL(+x[1]); if (u0) DL().remove(u0); return; }
    if (k === "dlseason") { var pgS = list().__pg; if (pgS && pgS.dlSeason) pgS.dlSeason(); return; }
    if (k === "dls") return push(downloadsPage());
    if (k === "dlp") { if (DL()) DL().play(a.slice(4)); return; }
    if (k === "dlx") { if (DL()) DL().remove(a.slice(4)); return; }
    if (k === "tab") { tab = x[1]; return takeover(true); }
    if (k === "classic") return needFull(function () { if (BX.classic) push({ title: "Classic menus", items: BX.classic.slice() }); });
    if (k === "search") return C().openSearch("");
    if (k === "hero") return heroNext(b.closest(".bx-hero"));
    if (!fullDone() && /^(sh|g|net|dec|pp|play|shuf)$/.test(k)) return needFull(function () { act(b, info); });
    if (k === "sh") return push(showPage(+x[1]));
    if (k === "mv") return info ? push(moviePage(+x[1])) : push(moviePage(+x[1]));
    if (k === "g") return push(genrePage(+x[1], x[2] || "home"));
    if (k === "net") return push(netPage(+x[1]));
    if (k === "dec") return push(decPage(+x[1], x[2] || "home"));
    if (k === "pp") return push(personPage(+x[1]));
    if (k === "play") { var s = d().series[+x[1]], v0 = s.v.filter(BX.okVid); return BX.play(v0[0], v0); }
    if (k === "shuf") { var s2 = d().series[+x[1]], vv = s2.v.filter(BX.okVid); var r = vv[Math.floor(Math.random() * vv.length)]; return BX.play(r, vv); }
    if (k === "season") { var L = list(), pg = L.__pg; if (pg && pg.season) pg.season(L, +x[1]); return; }
    if (k === "vi") { var L2 = list(); return BX.play(+x[1], L2.__ctx && L2.__ctx.indexOf(+x[1]) >= 0 ? L2.__ctx : null); }
  }

  function rootPage() {
    var o = { title: "On Demand", items: [], kb: true, kbKey: key, root: 1, pre: rootHTML() };
    o.after = function (Lst) { Lst.__pg = o; after(Lst); mountRoot(Lst); restore(Lst, o); };
    return o;
  }
  // no connection and no On Demand index on this device yet: a plain page with the downloads (they play offline)
  function offlineRoot() {
    var o = { title: "On Demand", items: [], kb: true, kbKey: key, root: 1,
      pre: '<div class="odx odx-root"><div class="bx-tabs">' + (BX.classic ? chip("classic:", "Classic menus") : "") + '</div><header class="bx-ph"><h1>You\u2019re offline</h1><p>Your downloads play with no connection. The rest of On Demand comes back when you\u2019re online.</p></header><section class="row bx-row bx-dlrowod">' + (dlRowHTML() || '<p class="bx-empty">Nothing downloaded on this device yet.</p>') + "</section></div>" };
    o.after = function (Lst) { Lst.__pg = o; after(Lst); };
    return o;
  }
  /* ---------- 2026-12-22 faster On Demand: the main page from the index + data/cat-od0.json ----------
     fastOK(): true only when this main page would come out exactly as with all of On Demand loaded: every series and
     movie it can list, and this profile's resume points and watch history, resolve with the rows already in (startup
     chunks + cat-od0). Then the main page opens right away and the rest (cat-od.json) loads in the background;
     pages that list everything (show, genre, network, decade, person, Classic menus) wait for it (needFull). */
  function fastOK() {
    var c = C(); if (!c || !c.VIDX || !c.odKnown || !BX.d) return false;
    var res = resumeMap(), h = BX.hist(), k;
    for (k in res) if (c.VIDX[k] == null) return false;
    for (k = 0; k < h.length; k++) if (h[k] && c.VIDX[h[k].v] == null) return false;
    BX.part = 1; BX.miss = 0;
    try {
      d().series.forEach(function (s) { if (BX.okSeries(s) && !c.odKnown(s.v[s.v.length - 1])) BX.miss = 1; });
      d().movies.forEach(function (m) { BX.okVid(m[0]); });
    } catch (e) { BX.miss = 1; } finally { BX.part = 0; }
    return !BX.miss;
  }
  function fullDone() { var c = C(); return !c || !c.odDone || c.odDone(); }
  function openRoot(fast) {
    var c = C(), L = list(), o = rootPage();
    if (fast) { o.bxFast = 1; rest.o = o; }
    c.openOD(o);
    L.scrollTop = 0;
    if (fast) rest();
  }
  // the rest of On Demand after the main page's posters had their turn; then the Classic menus button (built from it)
  function rest() {
    if (rest.p) return;
    rest.p = 1;
    setTimeout(function () {
      BX.full().then(function () {
        if (BX.classic) return;
        try { var c = C(); if (c && c.odMenu) c.odMenu(); } catch (e) {}
        if (!BX.classic) return;
        // the open main page, and the copy app.js shows again when On Demand is reopened
        var t = list().querySelector(".odx-root .bx-tabs"), dl = chip("dls:", "Downloads"), cl = chip("classic:", "Classic menus");
        if (t && !t.querySelector('[data-bx="classic:"]')) t.insertAdjacentHTML("beforeend", cl);
        if (rest.o && rest.o.pre && rest.o.pre.indexOf(cl) < 0) rest.o.pre = rest.o.pre.replace(dl, dl + cl);
      }, function () { rest.p = 0; });
    }, 1500);
  }
  function needFull(fn) {
    if (fullDone()) return fn();
    var tt = setTimeout(function () { toast("Loading On Demand\u2026"); }, 300);
    BX.full().then(function () { clearTimeout(tt); fn(); }, function () { clearTimeout(tt); });
  }
  function fast() {
    var c = C(); if (!c || !c.od0) return Promise.resolve(false);
    return Promise.all([BX.data(), c.od0()]).then(function (r) {
      if (fullDone()) return false;   // all of it arrived meanwhile: the usual way (Classic menus first, then this page)
      if (!r[1] || !fastOK()) return false;
      openRoot(true);
      return true;
    });
  }
  function takeover(keep) {
    if (W.__bxClassic) return;
    var c = C(); if (!c) return;
    if (navigator.onLine === false && !BX.d) { c.openOD(offlineRoot()); return; }
    if (keep && !fullDone() && BX.d && fastOK()) { openRoot(true); return; }
    BX.ready().then(function () {
      var L = list();
      c.openOD(rootPage());
      L.scrollTop = 0;
    }).catch(function () {
      D.documentElement.classList.remove("odx-wait");
      if (navigator.onLine === false || dlItems().length) c.openOD(offlineRoot());
    });
  }
  /* ---------- coming back to a page: same scroll position, same focused card ---------- */
  var soloLeft = null;
  function fkey(el, v) {
    if (!el || !v || !v.contains(el)) return null;
    var a = el.getAttribute("data-bx"); if (!a) return null;
    var all = $$('[data-bx="' + a.replace(/"/g, '\\"') + '"]', v);
    return [a, Math.max(0, all.indexOf(el))];
  }
  function save() {
    var c = C(), L = list(); if (!c || !c.S || c.S.mode !== "od" || !L) return;
    var v = L.querySelector(".odx"), pg = L.__pg; if (!v || !pg) return;
    pg.__st = { top: L.scrollTop, f: fkey(curEl(), v) || fkey(D.activeElement, v) };
  }
  function restore(L, o) {
    // a page opened from Home / Search was left with Back: next time On Demand opens, start at its main page
    if (soloLeft && soloLeft === o) { soloLeft = null; setTimeout(function () { takeover(); }, 0); return; }
    soloLeft = null;
    dlPaint();
    try { if (BX.wlPaint) BX.wlPaint(); wlPaintRoot(); } catch (e) {}
    var st = o.__st; if (!st) return;
    var n = 0;
    while (L.scrollHeight < st.top + L.clientHeight && L.__fill && L.__fill() && ++n < 60) {}
    L.scrollTop = st.top;
    if (st.f) {
      var v = L.querySelector(".odx"), all = v ? $$('[data-bx="' + st.f[0].replace(/"/g, '\\"') + '"]', v) : [], el = all[st.f[1]] || all[0];
      if (el && (BX.isTV() || C().tvnav.cur())) setTimeout(function () { var top = L.scrollTop; focus(el); if (Math.abs(L.scrollTop - top) > L.clientHeight) L.scrollTop = top; }, 30);
    }
  }
  ["pointerdown", "keydown", "click"].forEach(function (t) { D.addEventListener(t, function () { try { save(); } catch (e) {} }, true); });
  // leave the browse look when a classic list shows
  if (W.MutationObserver) new MutationObserver(function () { var L = list(); if (L && !L.querySelector(".odx")) $("#od").classList.remove("odx-on"); }).observe(list(), { childList: true });

  W.CABLE_ODX = {
    takeover: function () { takeover(); },
    fast: fast,
    open: function (kind, arg) {
      // opened from Home or Search: the page is the whole On Demand stack, so Back returns to Home / Search
      var c0 = C();
      if (kind === "downloads") { if (c0) { var dp = downloadsPage(); dp.solo = 1; c0.openOD(dp); } return W.Promise ? Promise.resolve() : null; }
      // 2026-12-22: these pages list every episode / title, so they wait for all of On Demand (before, a page opened
      // from Home on a TV, which doesn't preload On Demand, could list only the episodes that air on channels)
      return BX.data().then(function () { return new Promise(function (ok) { needFull(ok); }); }).then(function () {
        var c = C(); if (!c) return;
        var p = kind === "show" ? showPage(arg) : kind === "movie" ? moviePage(arg) : kind === "genre" ? genrePage(arg, "home") : kind === "person" ? personPage(arg) : kind === "net" ? netPage(arg) : null;
        if (!p) return;
        p.solo = 1;
        c.openOD(p);
      });
    },
    pages: { show: showPage, movie: moviePage, person: personPage, genre: genrePage, downloads: downloadsPage }
  };
})(window, document);
