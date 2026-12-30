/* Cable BETA Search (2026-12-21, Chase). Loaded lazily by beta/beta.js the first time Search opens (beta only).
   Instant, typo-tolerant search over channels, shows, movies, people (cast from TVmaze / Wikidata), episode titles,
   genres and networks, from search/odx.json + the live lineup. Ranking: exact > prefix > word prefix > all words >
   contains > fuzzy (trigram + edit distance). Actor results open "Movies & shows with <name>".
   Works with the TV remote and the on-screen keyboard: it reuses app.js's search box, keyboard and #srres list, so
   tvsearch.js and the remote's focus rules stay the same. Per-profile recent searches. Kids: kid-safe results only.
   Plain ES5.
   2026-12-22 (Chase: "I searched Lindsay Lohan and it was basically nothing she's in"): when the search names an
   actor (their full name, or close to it), their page comes first and every catalog title they're in is listed right
   under it ("Movies & shows with ..."). Back from a result returns to Search with the same words and scroll. */
(function (W, D) {
  "use strict";
  var BX = W.CABLE_BX; if (!BX || W.CABLE_BXS) return;
  var esc = BX.esc, $ = BX.$, $$ = BX.$$;
  function C() { return W.CABLE; }
  var IX = null, TRI = null, EPS = null, q = "", timer = 0, lastRun = "";

  function norm(s) {
    s = String(s || "").toLowerCase();
    if (s.normalize) s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    return s.replace(/&/g, " and ").replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
  }
  function tris(s) { var t = "  " + s + " ", o = {}, n = 0; for (var i = 0; i < t.length - 2; i++) { var g = t.substr(i, 3); if (!o[g]) { o[g] = 1; n++; } } return { o: o, n: n }; }
  function lev(a, b, max) {   // edit distance with early exit
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var p = [], c, i, j;
    for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      c = [i]; var lo = i;
      for (j = 1; j <= b.length; j++) { var v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)); c[j] = v; if (v < lo) lo = v; }
      if (lo > max) return max + 1;
      p = c;
    }
    return p[b.length];
  }

  /* ---------- index ---------- */
  function build() {
    var d = BX.d, c = C(), L = [], i;
    function add(k, id, name, pop, extra) { var n = norm(name); if (!n) return; L.push({ k: k, id: id, name: name, n: n, w: n.split(" "), pop: pop || 0, x: extra ? norm(extra) : "" }); }
    (c.CH || []).forEach(function (ch) {
      if (ch.adult) return;
      add("ch", ch.idx, ch.name, 3, (ch.call || "") + " " + ch.n + " " + (ch.aka || "") + " " + (ch.g || []).join(" "));
    });
    d.series.forEach(function (s) { add("sh", s.k, s.n, Math.log(1 + s.v.length) * 1.2); });
    d.movies.forEach(function (m) { var t = BX.item(m[0]); if (t) add("mv", m[0], String(t[1]).replace(/\s*\((19|20)\d\d\)$/, ""), 2 + (m[2] ? 1 : 0), t[8] ? String(t[8]) : ""); });
    var pc = {};
    d.series.forEach(function (s) { (s.c || []).forEach(function (p) { pc[p] = (pc[p] || 0) + 1; }); });
    d.movies.forEach(function (m) { (m[2] || []).forEach(function (p) { pc[p] = (pc[p] || 0) + 1; }); });
    d.people.forEach(function (p, j) { if (pc[j]) add("pp", j, p, Math.log(1 + pc[j]) * 1.5); });
    d.genres.forEach(function (g, j) { if (d.byG[j].s.length + d.byG[j].m.length) add("g", j, g, 2.5); });
    var nets = {}; d.series.forEach(function (s) { if (BX.netOf(s)) nets[s.s] = (nets[s.s] || 0) + s.v.length; });
    Object.keys(nets).forEach(function (k) { if (d.src[k]) add("net", +k, d.src[k], Math.log(1 + nets[k])); });
    TRI = {};
    L.forEach(function (e, j) { var t = tris(e.n).o; for (var g in t) (TRI[g] = TRI[g] || []).push(j); });
    // episode titles (searched by contains only, 3+ letters)
    EPS = [];
    d.series.forEach(function (s) { s.v.forEach(function (v) { var t = BX.item(v); if (t) EPS.push([v, norm(t[1]), s.k]); }); });
    (d.other || []).forEach(function (o) { var t = BX.item(o[0]); if (t) EPS.push([o[0], norm(t[1]), -1]); });
    IX = L;
  }

  function okEntry(e) {
    var d = BX.d;
    if (e.k === "sh") return BX.okSeries(d.series[e.id]);
    if (e.k === "mv") return BX.okVid(e.id);
    if (e.k === "ch") { var ch = C().CH[e.id]; if (!ch || ch.adult) return false; if (BX.kids()) { try { return W.CABLE_KIDS.kidCh(ch); } catch (x) { return false; } } return true; }
    if (e.k === "pp") { if (!BX.kids()) return true; var r = BX.personItems ? BX.personItems(e.id) : null; return !r || r.s.length + r.m.length > 0; }
    if (e.k === "g" && BX.kids()) return ["Kids", "Animation", "Family", "Adventure", "Comedy", "Fantasy", "Music"].indexOf(d.genres[e.id]) >= 0;
    return true;
  }

  function score(e, qn, qw) {
    var n = e.n, s = 0;
    if (n === qn) s = 1000;
    else if (n.indexOf(qn) === 0) s = 820 - Math.min(80, n.length - qn.length);
    else if ((" " + n).indexOf(" " + qn) >= 0) s = 650;
    else {
      // every query word starts some name word (any order)
      var all = true, typo = 0;
      for (var i = 0; i < qw.length && all; i++) {
        var w = qw[i], hit = false;
        for (var j = 0; j < e.w.length && !hit; j++) if (e.w[j].indexOf(w) === 0) hit = true;
        if (!hit && w.length >= 4) for (j = 0; j < e.w.length && !hit; j++) {
          var ew = e.w[j].length > w.length + 1 ? e.w[j].slice(0, w.length + 1) : e.w[j];
          var lim = w.length >= 7 ? 2 : 1;
          if (lev(w, e.w[j], lim) <= lim || lev(w, ew, lim) <= lim) { hit = true; typo++; }
        }
        if (!hit) all = false;
      }
      if (all) s = 520 - typo * 70;
      else if (qn.length >= 3 && n.indexOf(qn) >= 0) s = 380;
      else if (e.x && qn.length >= 2 && (" " + e.x).indexOf(" " + qn) >= 0) s = 300;
    }
    if (!s) return 0;
    // a full person name (two or more words, exact or one typo) outranks titles that merely start with it
    if (e.k === "pp" && qw.length >= 2 && (s === 1000 || s >= 450 && Math.abs(n.length - qn.length) <= 2)) s += 400;
    return s + e.pop * 12 + (e.k === "ch" && /^\d+$/.test(qn) ? 200 : 0);
  }

  function search(raw) {
    var qn = norm(raw); if (!qn || !IX) return null;
    var qw = qn.split(" "), cand = {}, j, out = [];
    // number: channel numbers first
    if (/^\d{1,4}$/.test(qn)) {
      C().CH.forEach(function (ch) { if (String(ch.n).indexOf(qn) === 0 && !ch.adult) cand["c" + ch.idx] = 1; });
    }
    // candidates: trigram overlap (fuzzy) + every entry for short queries
    if (qn.length <= 2) { for (j = 0; j < IX.length; j++) cand[j] = 1; }
    else {
      var qt = tris(qn), cnt = {}, need = Math.max(1, Math.floor(qt.n * 0.34));
      for (var g in qt.o) { var l = TRI[g]; if (l) for (var k = 0; k < l.length; k++) cnt[l[k]] = (cnt[l[k]] || 0) + 1; }
      for (j in cnt) if (cnt[j] >= need) cand[j] = cnt[j] / qt.n;
    }
    for (j in cand) {
      if (j.charAt(0) === "c") continue;
      var e = IX[j], s = score(e, qn, qw);
      if (!s && cand[j] > 0.5 && qn.length >= 4) s = 200 + cand[j] * 150 + e.pop * 8;   // close trigram match = typo
      if (s) out.push([s, e]);
    }
    out.sort(function (a, b) { return b[0] - a[0]; });
    var res = { top: null, ch: [], sh: [], mv: [], pp: [], g: [], net: [], ep: [] }, seen = {};
    for (j = 0; j < out.length; j++) {
      var en = out[j][1], key = en.k + en.id;
      if (seen[key] || !okEntry(en)) continue; seen[key] = 1;
      if (!res.top && out[j][0] >= 380) res.top = en;
      var b = res[en.k]; if (b.length < (en.k === "g" || en.k === "net" ? 8 : 18)) b.push(en);
    }
    if (qn.length >= 3) {
      for (j = 0; j < EPS.length && res.ep.length < 24; j++) {
        var x = EPS[j];
        if (x[1].indexOf(qn) >= 0 && BX.okVid(x[0])) res.ep.push(x);
      }
    }
    return res;
  }

  /* ---------- render ---------- */
  function rk() { return "cable_bxsr" + BX.sfx(); }
  function recents() { return BX.lsg(rk(), []); }
  function remember(s) { s = String(s || "").trim(); if (s.length < 2) return; var r = recents().filter(function (x) { return x.toLowerCase() !== s.toLowerCase(); }); r.unshift(s); BX.lss(rk(), r.slice(0, 10)); }

  function chEntry(e) {
    var ch = C().CH[e.id];
    var logo = "logos/" + ch.id + ".png";
    return '<button type="button" class="f bxs-ch" data-bxs="ch:' + e.id + '"><span class="bxs-lg"><img alt="" loading="lazy" src="' + esc(logo) + '" onerror="this.style.display=\'none\'"></span><span class="bxs-cht"><b>' + esc(ch.name) + "</b><small>Channel " + esc(ch.n) + "</small></span></button>";
  }
  function personEntry(e) {
    var ini = e.name.split(" ").map(function (w) { return w.charAt(0); }).slice(0, 2).join("");
    var r = BX.personItems ? BX.personItems(e.id) : null, n = r ? r.s.length + r.m.length : 0;
    return '<button type="button" class="f bxs-pp" data-bxs="pp:' + e.id + '"><span class="bxs-ini">' + esc(ini) + '</span><b>' + esc(e.name) + "</b><small>" + (n ? n + (n === 1 ? " title" : " titles") : "Cast") + "</small></button>";
  }
  function section(title, html, cls) { return html ? '<section class="bxs-sec"><h3>' + esc(title) + '</h3><div class="' + (cls || "rail") + '">' + html + "</div></section>" : ""; }
  function topCard(e) {
    var d = BX.d, art = "", sub = "", title = e.name, kicker = "";
    if (e.k === "sh") { var s = d.series[e.id]; art = BX.seriesArt(s); kicker = "TV Show"; sub = [BX.netOf(s), s.y, s.v.length + (s.v.length === 1 ? " episode" : " episodes")].filter(Boolean).join(" \u00b7 "); }
    else if (e.k === "mv") { var t = BX.item(e.id); art = BX.thumb(t[0]); kicker = "Movie"; sub = (t[8] || "") + " \u00b7 " + BX.dur(t[2]); }
    else if (e.k === "pp") { var r = BX.personItems(e.id); kicker = "Actor"; sub = "Movies & shows with " + e.name + " \u00b7 " + (r.s.length + r.m.length) + " titles"; var f = r.s[0] ? BX.seriesArt(r.s[0]) : r.m[0] != null ? BX.thumb(BX.item(r.m[0])[0]) : ""; art = f; }
    else if (e.k === "ch") { var ch = C().CH[e.id]; kicker = "Live channel " + ch.n; sub = "Watch live now"; art = "logos/" + ch.id + ".png"; }
    else if (e.k === "g") { kicker = "Genre"; sub = (d.byG[e.id].s.length + d.byG[e.id].m.length) + " titles"; }
    else if (e.k === "net") { kicker = "Network"; sub = "Shows & movies"; }
    var act = e.k === "ch" ? "ch:" + e.id : e.k + ":" + e.id;
    return '<button type="button" class="f bxs-top" data-bxs="' + act + '">' + (art ? '<span class="bxs-ta' + (e.k === "ch" ? " lg" : "") + '"><img alt="" src="' + esc(art) + '"></span>' : "") + '<span class="bxs-tt"><small>' + esc(kicker) + "</small><b>" + esc(title) + "</b><em>" + esc(sub) + '</em><span class="btn pri">' + (e.k === "ch" ? "Watch" : e.k === "mv" ? "Play" : "Open") + "</span></span></button>";
  }
  function render(box) {
    var raw = q, r = search(raw);
    if (!raw.trim()) {
      var rc = recents(), d = BX.d;
      var pop = ["Comedy", "Action", "Horror", "Animation", "Crime", "Reality", "Sci-Fi", "Wrestling", "Documentary", "Holiday"].filter(function (n) { return d.gi[n] != null && (!BX.kids() || ["Comedy", "Animation"].indexOf(n) >= 0); });
      box.innerHTML = (rc.length ? section("Recent searches", rc.map(function (s) { return '<button type="button" class="chip f" data-bxs="q:' + esc(s) + '">' + esc(s) + "</button>"; }).join(""), "bxs-chips") : "") +
        section("Browse by genre", pop.map(function (n) { return '<button type="button" class="chip f" data-bxs="g:' + d.gi[n] + '">' + esc(n) + "</button>"; }).join(""), "bxs-chips") +
        '<p class="bxs-hint">Search shows, movies, actors, channels, episodes, genres and networks. Typos are fine.</p>';
      return;
    }
    if (!r) { box.innerHTML = '<p class="bxs-hint">Loading the library\u2026</p>'; return; }
    var d = BX.d, h = "";
    if (r.top) h += topCard(r.top);
    // an actor's name: everything they're in, right under their card
    var who = r.top && r.top.k === "pp" ? r.top : null;
    if (who) {
      var pr = BX.personItems(who.id), shown = {};
      var cards = pr.m.slice().sort(function (a, b) { return ((BX.item(b) || [])[8] || 0) - ((BX.item(a) || [])[8] || 0); }).map(function (i) { shown["mv" + i] = 1; return BX.movieCard(i).replace('data-bx="', 'data-bxs="'); })
        .concat(pr.s.map(function (s) { shown["sh" + s.k] = 1; return BX.seriesCard(s).replace('data-bx="', 'data-bxs="'); }));
      h += section("Movies & shows with " + who.name, cards.join(""), "rail bxs-grid");
      r.mv = r.mv.filter(function (e) { return !shown["mv" + e.id]; });
      r.sh = r.sh.filter(function (e) { return !shown["sh" + e.id]; });
    }
    h += section("Channels", r.ch.map(chEntry).join(""));
    h += section("TV Shows", r.sh.filter(function (e) { return !r.top || r.top !== e; }).map(function (e) { return BX.seriesCard(d.series[e.id]).replace('data-bx="', 'data-bxs="'); }).join(""));
    h += section("Movies", r.mv.filter(function (e) { return r.top !== e; }).map(function (e) { return BX.movieCard(e.id).replace('data-bx="', 'data-bxs="'); }).join(""));
    h += section("People", r.pp.filter(function (e) { return r.top !== e; }).map(personEntry).join(""));
    h += section("Episodes & specials", r.ep.map(function (x) {
      var t = BX.item(x[0]); var sh = x[2] >= 0 ? d.series[x[2]].n : (d.src[t[3]] || "");
      return '<button type="button" class="f bxs-ep" data-bxs="vi:' + x[0] + '"><b>' + esc(t[1]) + "</b><small>" + esc(sh + " \u00b7 " + BX.dur(t[2])) + "</small></button>";
    }).join(""), "bxs-list");
    h += section("Genres & networks", r.g.map(function (e) { return '<button type="button" class="chip f" data-bxs="g:' + e.id + '">' + esc(e.name) + "</button>"; }).concat(r.net.map(function (e) { return '<button type="button" class="chip f" data-bxs="net:' + e.id + '">' + esc(e.name) + "</button>"; })).join(""), "bxs-chips");
    var html = h || '<p class="bxs-hint">No matches for \u201c' + esc(raw) + '\u201d. Try fewer letters or a different spelling.</p>';
    // 2026-12-22 speed: a keystroke that leaves the results unchanged ("lindsay l" -> "lindsay lo") keeps the cards
    // already on screen instead of rebuilding them (and their posters) from scratch
    if (box.__h === html && box.firstChild && box.firstChild === box.__hn) return;
    box.innerHTML = html; box.__h = html; box.__hn = box.firstChild;
  }
  function run(force) {
    var box = $("#srres.bxs"); if (!box) return;
    var inp = $("#srq"); if (inp) q = inp.value;
    if (!force && q === lastRun) return; lastRun = q;
    if (!IX) { box.innerHTML = '<p class="bxs-hint">Loading the library\u2026</p>'; return; }
    var t0 = W.performance ? performance.now() : 0;
    render(box);
    BX.lastSearchMs = W.performance ? performance.now() - t0 : 0;
  }

  var back = null;   // what Search showed when a result was opened: Back brings it back
  function act(b) {
    var a = b.getAttribute("data-bxs") || "", k = a.split(":")[0], v = a.slice(k.length + 1), c = C();
    if (k === "q") { var inp = $("#srq"); inp.value = v; run(true); return; }
    remember(q || "");
    var pane = $("#search"), sc = pane ? [pane.scrollTop, ($("#srres.bxs") || {}).scrollTop || 0] : [0, 0];
    back = { q: q, sc: sc, f: a, t: Date.now() };
    if (k === "ch") { var ch = c.CH[+v]; if (!ch) return; if (c.isLocked && c.isLocked(ch)) { c.tune(ch.idx); c.goLive(); return; } c.tune(ch.idx); c.goLive(); return; }
    if (k === "vi") return BX.play(+v);
    if (k === "sh") return BX.open("show", +v);
    if (k === "mv") return BX.open("movie", +v);
    if (k === "pp") return BX.open("person", +v);
    if (k === "g") return BX.open("genre", +v);
    if (k === "net") return BX.open("net", +v);
  }

  function attach() {
    var pane = $("#search"); if (!pane || $(".bxs", pane)) return;
    var old = $("#srres", pane); if (!old) return;
    var box = D.createElement("div"); box.className = "sr-res bxs"; old.parentNode.replaceChild(box, old); box.id = "srres";
    var inp = $("#srq", pane);
    inp.placeholder = "Shows, movies, actors, channels\u2026";
    // own the typing: app.js's handlers on the box, keyboard and mic would redraw #srres
    pane.addEventListener("input", function (e) { if (e.target === inp) { e.stopPropagation(); clearTimeout(timer); timer = setTimeout(function () { run(); }, 60); } }, true);
    pane.addEventListener("click", function (e) {
      var kk = e.target.closest && e.target.closest("[data-kk]");
      if (kk) {
        e.stopPropagation();
        var s = (kk.textContent || "").trim();
        inp.value = s === "DEL" ? inp.value.slice(0, -1) : s === "CLEAR" ? "" : inp.value + (s === "SPACE" ? " " : s);
        run(); return;
      }
      if (e.target.closest && e.target.closest('[data-s="mic"]')) {
        e.stopPropagation();
        var R = W.SpeechRecognition || W.webkitSpeechRecognition; if (!R) return;
        try { var r = new R(); r.lang = "en-US"; r.onresult = function (ev) { inp.value = ev.results[0][0].transcript; run(); }; r.start(); } catch (x) {}
        return;
      }
      var b = e.target.closest && e.target.closest("[data-bxs]");
      if (b) { e.stopPropagation(); act(b); }
    }, true);
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") remember(inp.value); });
    var poll = setInterval(function () { if (!pane.contains(box)) return clearInterval(poll); if (inp.value !== lastRun) run(); }, 400);
    // 2026-12-22: words typed before this file loaded leave app.js's own search pending; when it lands it writes the
    // old results ("Nothing On Demand") into this box. Put the new results back whenever that happens.
    if (W.MutationObserver) new MutationObserver(function () {
      if (box.firstElementChild && !box.querySelector(".bxs-sec,.bxs-hint,.bxs-top")) { lastRun = null; run(true); }
    }).observe(box, { childList: true });
    var bk = back; back = null;
    if (bk && Date.now() - bk.t < 3 * 36e5 && bk.q) { inp.value = bk.q; q = bk.q; }
    lastRun = null; run(true);
    function again() {
      if (!bk) return;
      pane.scrollTop = bk.sc[0]; box.scrollTop = bk.sc[1];
      var el = box.querySelector('[data-bxs="' + String(bk.f).replace(/"/g, '\\"') + '"]');
      if (el && (BX.isTV() || (c0 && c0.tvnav && c0.tvnav.cur()))) { try { c0.tvnav.focus(el, pane); } catch (e) {} }
      else if (el && D.activeElement === inp) { try { inp.blur(); } catch (e) {} }
    }
    var c0 = C();
    if (IX) setTimeout(again, 120);
    if (!IX) BX.ready().then(function () { build(); lastRun = null; run(true); setTimeout(again, 120); }).catch(function () {});
  }
  W.CABLE_BXS = { attach: attach, search: function (s) { if (!IX && BX.d) build(); return search(s); }, norm: norm };
})(window, document);
