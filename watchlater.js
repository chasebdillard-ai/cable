/* Cable "Watch Later" (2026-12-24, Chase: "Let's make it to where you can tap to add shows [to] your 'Watch Later' list
   on the Home Screen"). Plain ES5.
   - One tap saves a whole show or a movie for later; the same tap removes it. Saved titles show as a "Watch Later" row on
     Home (right after Continue Watching) and in the new On Demand, newest first; the row hides when the list is empty.
   - Kept per profile in localStorage (cable_wl<profile suffix>, same suffix as every other per-profile list). When the
     viewer is signed in to a Cable account, the list also follows the account between devices through the accounts
     worker (GET/POST https://cable-accounts.cable-tv.workers.dev/data/wl-<profile id>): every item carries the time of
     its last change, newest wins, a removal is kept for 60 days so it doesn't come back from another device.
   - Never for After Dark (ch 900; its links end in "#ad") or YouTube-hosted programs (not in On Demand).
   - The new look (beta/beta.js, beta/od.js) draws its own buttons, cards and rows with this store. This file also adds
     Watch Later to classic Cable (?beta=0): a "Watch Later" row on Home, "+ Add to Watch Later" on every show screen, a
     "+ Watch Later" button in a program's info panel (an episode saves its show), a + on movie rows on phones/computers,
     and the W key (or the blue remote key) on the highlighted program on TVs.
   window.CABLE_WL = { list(), has(key), toggle(key, title), add, remove, showKey(name), movieKey(url), ok(url), onChange(fn),
                       sync(), label(key) } */
(function (W, D) {
  "use strict";
  if (W.CABLE_WL) return;
  var API = "https://cable-accounts.cable-tv.workers.dev", TOMB = 60 * 864e5, CAP = 200;
  var subs = [];
  function lsg(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function lss(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function sfx() { try { return W.CABLE_PROFILES ? W.CABLE_PROFILES.sfx() : ""; } catch (e) { return ""; } }
  function pid() { try { var p = W.CABLE_PROFILES && W.CABLE_PROFILES.cur(); return p && p.id ? String(p.id) : "p1"; } catch (e) { return "p1"; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function toast(m) { try { if (W.CX && W.CX.toast) W.CX.toast(m, 2600); } catch (e) {} }
  function C() { return W.CABLE; }
  function now() { return Date.now(); }

  /* ---------------- store ----------------
     doc = {v:1, e:{key:[t, title, gone]}}  key "s:<show name>" or "m:<program URL>"; t = ms of the last change */
  function lk() { return "cable_wl" + sfx(); }
  function doc() { var d = lsg(lk(), null); if (!d || typeof d !== "object" || !d.e || typeof d.e !== "object") d = { v: 1, e: {} }; return d; }
  function ent(x) {
    if (!x || typeof x.length !== "number" || x.length < 2) return null;
    var t = +x[0]; if (!isFinite(t) || t <= 0) return null;
    return [Math.round(t), String(x[1] == null ? "" : x[1]).slice(0, 160), x[2] ? 1 : 0];
  }
  function okKey(k) { return typeof k === "string" && /^(s|m):./.test(k) && k.length < 400 && !/#ad$/.test(k); }
  function merge(a, b) {
    var out = {}, k, x, y, t = now();
    function put(src) { for (k in src) if (Object.prototype.hasOwnProperty.call(src, k) && okKey(k) && (x = ent(src[k]))) { y = out[k]; if (!y || x[0] > y[0] || (x[0] === y[0] && x[2] && !y[2])) out[k] = x; } }
    put((a && a.e) || {}); put((b && b.e) || {});
    var live = [];
    for (k in out) { if (out[k][2] && out[k][0] < t - TOMB) delete out[k]; else if (!out[k][2]) live.push(k); }
    if (live.length > CAP) { live.sort(function (p, q) { return out[q][0] - out[p][0]; }); live.slice(CAP).forEach(function (p) { delete out[p]; }); }
    return { v: 1, e: out };
  }
  function same(a, b) { return JSON.stringify(sorted(a.e)) === JSON.stringify(sorted(b.e)); }
  function sorted(e) { var o = {}; Object.keys(e || {}).sort().forEach(function (k) { o[k] = e[k]; }); return o; }
  function save(d, quiet) { lss(lk(), d); if (!quiet) push(); fire(); }
  function fire() { for (var i = 0; i < subs.length; i++) { try { subs[i](); } catch (e) {} } }

  function list() {
    var e = doc().e, out = [];
    for (var k in e) if (Object.prototype.hasOwnProperty.call(e, k) && okKey(k) && e[k] && !e[k][2]) out.push({ k: k, t: e[k][1], a: e[k][0] });
    out.sort(function (a, b) { return b.a - a.a; });
    return out;
  }
  function has(k) { var x = doc().e[k]; return !!(x && !x[2]); }
  function add(k, title) { if (!okKey(k)) return false; var d = doc(); d.e[k] = [now(), String(title || label(k)).slice(0, 160), 0]; save(d); return true; }
  function remove(k) { var d = doc(); if (!d.e[k]) return false; d.e[k] = [now(), d.e[k][1] || "", 1]; save(d); return true; }
  function toggle(k, title) {
    if (!okKey(k)) return false;
    if (has(k)) { remove(k); toast("Removed from Watch Later"); return false; }
    add(k, title); toast("Added to Watch Later"); return true;
  }
  function label(k) { return String(k || "").replace(/^s:/, "").replace(/^m:.*\//, "").replace(/\.\w+$/, ""); }
  function showKey(name) { return name ? "s:" + name : ""; }
  function movieKey(url) { return url && !/#ad$/.test(url) ? "m:" + url : ""; }
  function okURL(url) { return !!url && /^https?:/i.test(url) && !/#ad$/.test(url) && !/youtube|youtu\.be/i.test(url); }

  /* ---------------- account sync ---------------- */
  function token() { var s = lsg("hvplus_session", null); var t = s && s.access_token; return typeof t === "string" && t.indexOf("cas_") === 0 ? t : ""; }
  function xhr(method, path, body, ok, no) {
    try {
      var r = new XMLHttpRequest(); r.open(method, API + path, true);
      r.setRequestHeader("Authorization", "Bearer " + token());
      if (body) r.setRequestHeader("Content-Type", "application/json");
      r.timeout = 15000;
      r.onload = function () { var j = null; try { j = JSON.parse(r.responseText); } catch (e) {} if (r.status >= 200 && r.status < 300 && j) ok(j); else no && no(r.status); };
      r.onerror = r.ontimeout = function () { no && no(0); };
      r.send(body ? JSON.stringify(body) : null);
    } catch (e) { no && no(0); }
  }
  var syncing = 0, again = 0, pushT = 0, lastTok = "";
  function name() { return "wl-" + pid().replace(/[^a-z0-9_-]/gi, "").slice(0, 24); }
  function sync() {
    if (!token()) return;
    if (syncing) { again = 1; return; }
    syncing = 1; again = 0;
    var path = "/data/" + name();
    xhr("GET", path, null, function (j) {
      var mine = doc(), theirs = j && j.v && j.v.e ? j.v : { v: 1, e: {} }, m = merge(mine, theirs);
      if (!same(m, mine)) save(m, true);
      if (!same(m, theirs)) xhr("POST", path, { v: m }, done, done); else done();
    }, done);
    function done() { syncing = 0; if (again) setTimeout(sync, 300); }
  }
  function push() { clearTimeout(pushT); if (token()) pushT = setTimeout(sync, 1200); }
  function watchSession() {
    var t = token();
    if (t && t !== lastTok) { lastTok = t; sync(); }
    if (!t) lastTok = "";
  }
  setTimeout(watchSession, 2500);
  setInterval(watchSession, 8000);
  D.addEventListener("visibilitychange", function () { if (!D.hidden) sync(); });

  W.CABLE_WL = { list: list, has: has, add: add, remove: remove, toggle: toggle, label: label, showKey: showKey, movieKey: movieKey,
    ok: okURL, onChange: function (f) { subs.push(f); }, sync: sync, _merge: merge };

  /* ================= classic Cable (?beta=0) ================= */
  if (W.__cbeta) return;   // the new look draws Watch Later itself (beta/beta.js, beta/od.js)

  function shows() { try { return C().shows() || []; } catch (e) { return []; } }
  function showIdx(name) { var v = shows(); for (var i = 0; i < v.length; i++) if (v[i] && v[i].n === name) return i; return -1; }
  function row(i) { try { return C().G(i); } catch (e) { return null; } }
  function vidx(url) { try { var n = C().VIDX[url]; return typeof n === "number" ? n : -1; } catch (e) { return -1; } }
  // a program -> its Watch Later key: the movie itself, or the show an episode belongs to
  function keyOfVi(i) {
    var r = row(i); if (!r || !okURL(r[0])) return null;
    var v = null; try { v = C().V(i); } catch (e) {}
    if (v && v.sh >= 0) { var s = shows()[v.sh]; if (s && s.n) return { k: showKey(s.n), t: s.n, show: 1 }; }
    return { k: movieKey(r[0]), t: String(r[1] || "").replace(/\s*\((19|20)\d\d\)$/, ""), show: 0 };
  }
  function thumb(url) { if (W.__cth && W.__cth[url]) return W.__cth[url]; var m = /archive\.org\/download\/([^\/]+)/.exec(url || ""); return m ? "https://archive.org/services/img/" + m[1] : "cable-logo.png"; }

  /* ---------- Home row ---------- */
  var homeBusy = 0;
  function cards() {
    var out = [];
    list().forEach(function (x) {
      if (out.length >= 24) return;
      if (x.k.charAt(0) === "s") {
        var n = showIdx(x.k.slice(2)); if (n < 0) return;
        var s = shows()[n], v0 = s.vids && s.vids.length ? row(s.vids[0]) : null, img = s.img || (v0 ? thumb(v0[0]) : "");
        out.push('<button type="button" class="card f cx-wlcard" data-wlshow="' + n + '"><div class="art">' + (img ? '<img class="th" loading="lazy" decoding="async" alt="" src="' + esc(img) + '">' : "") + '<span class="cx-wlok" aria-hidden="true">&#10003;</span></div><div class="ct">' + esc(s.n) + '</div><div class="cs">Show' + (s.vids ? " \u00b7 " + s.vids.length + (s.vids.length === 1 ? " episode" : " episodes") : "") + "</div></button>");
      } else {
        var i = vidx(x.k.slice(2)), r = i >= 0 ? row(i) : null; if (!r || (W.cbYT && W.cbYT(r))) return;
        out.push('<button type="button" class="card f cx-wlcard" data-a="vod" data-i="' + i + '"><div class="art"><img class="th" loading="lazy" decoding="async" alt="" src="' + esc(thumb(r[0])) + '" onerror="this.style.visibility=\'hidden\'"><span class="cx-wlok" aria-hidden="true">&#10003;</span></div><div class="ct">' + esc(String(r[1] || x.t).replace(/\s*\((19|20)\d\d\)$/, "")) + '</div><div class="cs">Movie' + (r[8] ? " \u00b7 " + r[8] : "") + "</div></button>");
      }
    });
    return out.join("");
  }
  function homeRow() {
    var hr = D.getElementById("hrows"); if (!hr || homeBusy) return;
    var c = C(); if (!c || !c.S || !c.S.started) return;
    var html = cards(), old = hr.querySelector(".cx-wlhome");
    homeBusy = 1;
    try {
      if (!html) { if (old) old.parentNode.removeChild(old); return; }
      var inner = '<h2>Watch Later <small>saved for later</small></h2><div class="rail">' + html + "</div>";
      if (old) { if (old.getAttribute("data-h") !== inner) { var sl = (old.querySelector(".rail") || {}).scrollLeft || 0; old.innerHTML = inner; old.setAttribute("data-h", inner); var nr = old.querySelector(".rail"); if (nr) nr.scrollLeft = sl; } return; }
      var first = hr.firstElementChild; if (!first || first.className.indexOf("hmore") >= 0) return;
      var el = D.createElement("div"); el.className = "row cx-wlhome"; el.innerHTML = inner; el.setAttribute("data-h", inner);
      var after = /^Continue Watching/.test((first.querySelector("h2") || {}).textContent || "") ? first.nextSibling : first;
      hr.insertBefore(el, after || null);
    } finally { homeBusy = 0; }
  }
  function openShow(n) {
    var c = C(); if (!c || !c.showScreen || !c.openOD) return;
    var s = shows()[n]; if (!s) return;
    c.openOD({ title: s.n, build: function () { return c.showScreen(n).items; } });
  }

  /* ---------- On Demand: show screens, info panel, movie rows, TV key ---------- */
  var lastItems = null, obs = null;
  function itemLabel(k) { return has(k) ? "\u2713 In Watch Later (remove)" : "+ Add to Watch Later"; }
  function btnHTML(o) { return ' <button type="button" class="fbtn cx-wl' + (has(o.k) ? " on" : "") + '" data-wl="' + esc(o.k) + '" data-wlt="' + esc(o.t) + '">' + (has(o.k) ? "&#10003; Watch Later" : "+ Watch Later") + (o.show ? " (show)" : "") + "</button>"; }
  function hook() {
    if (!W.CX || !W.CX.on) return false;
    W.CX.on("odItems", function (items) {
      if (!items || !items.length) return;
      var out = null, k, it;
      // a show screen: [Favorites, Record Series (showN), ...]
      var a = items[0], b = items[1];
      if (a && b && b.showN != null && /Favorites/.test(a.label || "") && /Series Recording|Record Series/.test(b.label || "") && !(items[1] && items[1].cxwl) && !(items[2] && items[2].cxwl)) {
        var s = shows()[b.showN];
        if (s && s.n) {
          var key = showKey(s.n);
          var wl = { cxwl: 1, label: itemLabel(key), ic: "", art: a.art, info: a.info, wlk: key };
          wl.go = function () { toggle(key, s.n); paintItems(); };
          out = items.slice(); out.splice(1, 0, wl);
        }
      }
      var L = out || items;
      for (k = 0; k < L.length; k++) {
        it = L[k];
        if (it && typeof it.vi === "number" && it.info && it.info.indexOf("cx-wl") < 0) {
          var o = keyOfVi(it.vi); if (!o) continue;
          out = out || L.slice(); L = out;
          var c2 = {}; for (var p in it) c2[p] = it[p];
          c2.info = it.info.replace(/<\/p>(?![\s\S]*<\/p>)/, btnHTML(o) + "</p>"); c2.wlo = o;
          out[k] = c2;
        }
      }
      lastItems = out || items; setTimeout(rowBtns, 0);
      return out;
    });
    return true;
  }
  if (!hook()) { var hn = 0, ht = setInterval(function () { if (hook() || ++hn > 40) clearInterval(ht); }, 250); }
  function paintItems() {
    try {
      if (lastItems) lastItems.forEach(function (it, n) {
        if (!it) return;
        if (it.cxwl) { it.label = itemLabel(it.wlk); var el = D.querySelector('#odlist .od-item[data-n="' + n + '"] .t'); if (el) el.textContent = it.label; }
        if (it.wlo && it.info) it.info = it.info.replace(/ <button type="button" class="fbtn cx-wl[\s\S]*?<\/button>/, btnHTML(it.wlo));
      });
      [].forEach.call(D.querySelectorAll("[data-wl]"), function (b) {
        var k = b.getAttribute("data-wl"), on = has(k);
        if (b.className.indexOf("cx-wlrow") >= 0) { b.innerHTML = on ? "&#10003;" : "+"; b.className = "cx-wlrow" + (on ? " on" : ""); b.setAttribute("aria-label", on ? "In Watch Later. Tap to remove" : "Add to Watch Later"); return; }
        b.innerHTML = (on ? "&#10003; Watch Later" : "+ Watch Later") + (/\(show\)/.test(b.textContent) ? " (show)" : "");
        b.className = "fbtn cx-wl" + (on ? " on" : "");
      });
    } catch (e) {}
  }
  // phones / computers: a + on each movie row (tapping a row plays it, so the info panel is out of reach on phones)
  function rowBtns() {
    try {
      if (D.documentElement.classList.contains("tv")) return;
      var box = D.getElementById("odlist"); if (!box) return;
      if (!obs && W.MutationObserver) { obs = new MutationObserver(function () { setTimeout(rowBtns, 0); }); obs.observe(box, { childList: true }); }
      if (!lastItems) return;
      var rows = box.querySelectorAll(".od-item[data-n]");
      for (var j = 0; j < rows.length; j++) {
        var el = rows[j]; if (el.querySelector(".cx-wlrow")) continue;
        var it = lastItems[+el.getAttribute("data-n")], t = el.querySelector(".t");
        if (!it || !it.wlo || it.wlo.show || !t || t.textContent !== it.label) continue;
        var on = has(it.wlo.k), s2 = D.createElement("span");
        s2.className = "cx-wlrow" + (on ? " on" : ""); s2.setAttribute("role", "button"); s2.setAttribute("data-wl", it.wlo.k); s2.setAttribute("data-wlt", it.wlo.t);
        s2.setAttribute("aria-label", on ? "In Watch Later. Tap to remove" : "Add to Watch Later"); s2.title = "Watch Later";
        s2.innerHTML = on ? "&#10003;" : "+";
        var dl = el.querySelector(".cx-dlrow"); if (dl) el.insertBefore(s2, dl); else el.appendChild(s2);
      }
    } catch (e) {}
  }
  D.addEventListener("click", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest("[data-wl],[data-wlshow]") : null;
    if (!t) return;
    ev.preventDefault(); ev.stopPropagation();
    if (t.hasAttribute("data-wlshow")) return openShow(+t.getAttribute("data-wlshow"));
    toggle(t.getAttribute("data-wl"), t.getAttribute("data-wlt"));
    paintItems();
  }, true);
  // TV remote / keyboard: W (or the blue key) saves the highlighted On Demand program (an episode saves its show)
  D.addEventListener("keydown", function (ev) {
    if (!(ev.key === "w" || ev.key === "W" || ev.keyCode === 406)) return;
    var a = ev.target && ev.target.tagName; if (a === "INPUT" || a === "TEXTAREA") return;
    var c = C(); if (!c || !c.S || c.S.mode !== "od" || !lastItems) return;
    var sel = D.querySelector("#odlist .od-item.sel"); if (!sel) return;
    var it = lastItems[+sel.getAttribute("data-n")]; if (!it) return;
    ev.preventDefault();
    if (it.cxwl) return it.go();
    if (it.wlo) { toggle(it.wlo.k, it.wlo.t); paintItems(); }
    else if (it.showN != null) { var s = shows()[it.showN]; if (s) { toggle(showKey(s.n), s.n); paintItems(); } }
  });
  // Home: keep the row in place when app.js rebuilds the rows, and redraw it when the list changes
  function watchHome() {
    var hr = D.getElementById("hrows"); if (!hr || !W.MutationObserver) return false;
    new MutationObserver(function () { if (!homeBusy && !hr.querySelector(".cx-wlhome") && list().length) setTimeout(homeRow, 0); }).observe(hr, { childList: true });
    return true;
  }
  W.CABLE_WL.onChange(function () { try { var c = C(); if (c && c.S && c.S.mode === "home") homeRow(); paintItems(); } catch (e) {} });
  (function css() {
    var st = D.createElement("style");
    st.textContent = ".cx-wlrow{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:2.2em;height:2.2em;margin:-.4em -.3em -.4em .2em;padding:0 .5em;border-radius:999px;background:rgba(255,255,255,.1);color:var(--tx,#fff);font-weight:800;font-size:1rem;cursor:pointer}" +
      ".od-item.sel .cx-wlrow{background:rgba(0,0,0,.1);color:inherit}.od-item.sel .cx-wlrow.on{color:#11843f}.cx-wlrow:active{background:rgba(255,255,255,.25)}.cx-wlrow.on{color:#3ddc84}html.tv .cx-wlrow{display:none}.fbtn.cx-wl.on{color:#3ddc84}" +
      ".cx-wlcard .art{position:relative}.cx-wlok{position:absolute;top:.4em;right:.4em;width:1.6em;height:1.6em;border-radius:50%;background:rgba(0,0,0,.6);color:#3ddc84;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.85em}";
    (D.head || D.documentElement).appendChild(st);
  })();
  function boot() { if (!watchHome()) return setTimeout(boot, 500); var t = setInterval(function () { var c = C(); if (c && c.S && c.S.started) { clearInterval(t); if (c.S.mode === "home") homeRow(); } }, 500); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})(window, document);
