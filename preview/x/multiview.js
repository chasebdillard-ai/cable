/* Cable Prism: Multiview (2026-12-31). Port of the old app's Multiview (app.js Wo/qo/Uo/Bo): 2 or 4 live channels at once,
   6 with Cable+ (setting "Multiview layout", cable_set.mvn = 2 | 4 | 6, same key as the old app). Big screens only (TV or
   computer: >= 900 px wide and a fine pointer, or a TV browser) - "Multiview needs a big screen (TV or computer)".
   Channels: the one you were watching, then your favorites, then the lineup. The focused picture has the sound.
   Remote: arrows move between pictures, CH+/CH- (or up/down with 2 pictures) change the focused picture's channel,
   OK watches it full screen, Back closes Multiview and returns to your channel. Touch / mouse: tap a picture for its
   sound, tap it again (or Full screen) to watch it.
   Also exports X.mini(video, chId): a small schedule-locked live player (Cable channels play what is on now at the right
   second, network feeds through hls.js capped to the picture size) used by Multiview and the corner PiP. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.px) return;
  var $ = X.$, $$ = X.$$, esc = X.esc;
  function now() { return X.now(); }

  /* ---------- mini live player ---------- */
  function mini(v, chId, o) {
    o = o || {};
    var h = { v: v, id: chId, hls: null, t: 0, dead: false, title: "", onInfo: o.onInfo || null };
    function clear() { clearTimeout(h.t); if (h.hls) { try { h.hls.destroy(); } catch (e) {} h.hls = null; } try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} }
    function info(t, slate) { h.title = t; if (h.onInfo) h.onInfo(t, slate); }
    function tune() {
      if (h.dead) return;
      X.chJson(chId).then(function (j) {
        if (h.dead) return;
        var t = now(), w = X.whatsOn(j, t), c = X.S.chById[chId] || {}, at = now();
        clear();
        if (w.mode === "play" && /^https?:/.test(w.src)) {
          var srcs = X.mx([w.src]), i = 0;
          var go = function () { if (h.dead || i >= srcs.length) return; v.src = srcs[i]; v.addEventListener("loadedmetadata", function f() { v.removeEventListener("loadedmetadata", f); try { v.currentTime = w.off + (now() - at); } catch (e) {} }); var p = v.play(); if (p && p["catch"]) p["catch"](function () {}); };
          v.onerror = function () { i++; go(); };
          go(); info(w.title || c.name, false);
        } else if (w.mode === "live" && w.srcs && w.srcs.length) {
          var u = w.srcs[0];
          if (/\.m3u8(\?|$)/i.test(u) && !(X.natHls ? X.natHls(v) : v.canPlayType("application/vnd.apple.mpegurl"))) {
            X.hlsLib().then(function (Hls) {
              if (h.dead) return;
              if (!Hls.isSupported()) { v.src = u; v.play()["catch"](function () {}); return; }
              h.hls = new Hls({ liveSyncDurationCount: 3, capLevelToPlayerSize: true, maxBufferLength: 18 });
              h.hls.loadSource(u); h.hls.attachMedia(v);
              h.hls.on(Hls.Events.MANIFEST_PARSED, function () { v.play()["catch"](function () {}); });
              h.hls.on(Hls.Events.ERROR, function (_, d) { if (d && d.fatal && !h.dead) { clear(); h.t = setTimeout(tune, 5000); } });
            })["catch"](function () {});
          } else { v.src = u; v.play()["catch"](function () {}); }
          var p2 = X.progAt(chId, t); info(p2 ? p2.ti : c.name + " Live", false);
        } else { info(w.nextTitle ? "Up next: " + w.nextTitle : c.name, true); }
        var wait = Math.max(1, Math.min((w.endAt || t + 600) - t, 6 * 3600));
        h.t = setTimeout(tune, wait * 1000 + 300);
      })["catch"](function () { if (!h.dead) h.t = setTimeout(tune, 5000); });
    }
    h.stop = function () { h.dead = true; clear(); v.onerror = null; };
    h.retune = function (id) { chId = h.id = id; tune(); };
    tune();
    return h;
  }
  X.mini = mini;

  /* ---------- Multiview ---------- */
  var MV = null;
  function bigScreen() { var tv = X.IS_TV; if (tv) return true; var coarse = false; try { coarse = matchMedia("(pointer:coarse)").matches; } catch (e) {} return Math.min(W.innerWidth, screen.width || 9999) >= 900 && !coarse; }
  function setv() { var s = X.px.rd("cable_set", {}); return s && typeof s === "object" ? s : {}; }
  function count() { var n = setv().mvn || 2; return n === 6 && !X.px.plus() ? 4 : n === 4 || n === 6 ? n : 2; }
  function favs() { try { var f = X.px.rd("cable_fav_" + X.acct() + X.pfSfx(), {}); return (f && f.ch) || []; } catch (e) { return []; } }
  function pick(n, first) {
    var out = [], add = function (id) { var c = X.S.chById[id]; if (c && out.indexOf(id) < 0 && out.length < n && c.k !== "web") out.push(id); };
    add(first); favs().forEach(add); X.S.ch.forEach(function (c) { add(c.id); });
    return out;
  }
  function open(first) {
    if (!bigScreen()) return X.toast("Multiview needs a big screen (TV or computer)");
    var P = X.player(), back = first || (P && P.live ? P.chId : null) || X.LS.getItem("cable_chid") || (X.S.ch[0] && X.S.ch[0].id);
    if (P) X.closePlayer();
    var n = count(), ids = pick(n, back);
    var html = '<div class="mv5 n' + n + '"><div class="mv5-g">' + ids.map(function (id, i) { return '<div class="mv5-t" data-i="' + i + '"><video playsinline webkit-playsinline muted></video><div class="mv5-l"><img alt=""><span class="mv5-n"></span><span class="mv5-p"></span></div><span class="mv5-s">SOUND</span><button type="button" class="mv5-tap" data-i="' + i + '" aria-label="Picture ' + (i + 1) + '"></button></div>'; }).join("") + "</div>" +
      '<div class="mv5-bar"><b>Multiview</b><span class="mv5-hint">' + (X.IS_TV ? "Arrows: pick \u00b7 CH +/-: change channel \u00b7 OK: full screen \u00b7 Back: close" : "Tap a picture for its sound, tap again for full screen") + '</span><span style="flex:1"></span><button type="button" class="btn sec sm" data-mv="up">CH +</button><button type="button" class="btn sec sm" data-mv="dn">CH \u2212</button><button type="button" class="btn pri sm" data-mv="full">Full screen</button><button type="button" class="btn sec sm" data-mv="x">Close</button></div></div>';
    var L = X.layer("mv5-layer", html, { back: function () { close(true); }, keys: keys });
    MV = { L: L, t: [], k: 0, back: back };
    $$(".mv5-t", L.el).forEach(function (el, i) { var T = { el: el, id: ids[i] }; MV.t.push(T); load(T, ids[i]); });
    L.el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-mv],[data-i]"); if (!b) return;
      var a = b.getAttribute("data-mv");
      if (a === "x") return close(true); if (a === "full") return full(); if (a === "up") return step(1); if (a === "dn") return step(-1);
      var i = +b.getAttribute("data-i"); if (i === MV.k && !X.IS_TV && e.detail) return full(); MV.k = i; focus();
    });
    focus();
    X.emit("p5:multiview", { on: true, ids: ids });
  }
  function load(T, id) {
    if (T.h) T.h.stop();
    T.id = id; var c = X.S.chById[id] || {};
    var img = $(".mv5-l img", T.el); if (c.logo) { img.src = c.logo; img.hidden = false; } else img.hidden = true;
    $(".mv5-n", T.el).textContent = c.n + " " + c.name; $(".mv5-p", T.el).textContent = "";
    T.h = mini($("video", T.el), id, { onInfo: function (t, slate) { $(".mv5-p", T.el).textContent = t || ""; T.el.classList.toggle("slate", !!slate); } });
  }
  function focus() {
    if (!MV) return;
    MV.t.forEach(function (T, i) { var on = i === MV.k; T.el.classList.toggle("on", on); var v = $("video", T.el); v.muted = !on; if (on) try { v.volume = 1; v.play()["catch"](function () {}); } catch (e) {} });
    var b = $('.mv5-tap[data-i="' + MV.k + '"]', MV.L.el); if (b && (X.IS_TV || !("ontouchstart" in W))) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  function step(d) {
    var T = MV.t[MV.k], list = X.S.ch.filter(function (c) { return c.k !== "web"; }).map(function (c) { return c.id; }), i = list.indexOf(T.id);
    for (var s = 0; s < list.length; s++) { i = (i + d + list.length) % list.length; var id = list[i]; if (!MV.t.some(function (x) { return x.id === id; })) { load(T, id); break; } }
    focus();
  }
  function keys(e) {
    var k = { 37: "left", 38: "up", 39: "right", 40: "down", 13: "ok", 33: "chup", 34: "chdn", 427: "chup", 428: "chdn" }[e.keyCode];
    if (!k || !MV) return false;
    var a = D.activeElement; if (a && a.closest && a.closest(".mv5-bar") && (k === "ok" || k === "left" || k === "right")) { if (k === "ok") a.click(); else X.move2($$(".mv5-bar button", MV.L.el), k); return true; }
    var n = MV.t.length;
    if (k === "left" || k === "right") { MV.k = (MV.k + (k === "right" ? 1 : -1) + n) % n; focus(); return true; }
    if (k === "up" || k === "down") {
      if (n > 2) { var cw = n > 4 ? 3 : 2, to = MV.k + (k === "down" ? cw : -cw); if (to >= n) { var bb = $(".mv5-bar button", MV.L.el); if (bb) bb.focus(); return true; } MV.k = (to + n) % n; focus(); return true; }
      if (k === "down" && a && !(a.closest && a.closest(".mv5-bar"))) { var b2 = $(".mv5-bar button", MV.L.el); if (b2) b2.focus(); return true; }
      if (a && a.closest && a.closest(".mv5-bar")) { focus(); return true; }
      step(k === "up" ? 1 : -1); return true;
    }
    if (k === "chup" || k === "chdn") { step(k === "chup" ? 1 : -1); return true; }
    if (k === "ok") { full(); return true; }
    return false;
  }
  function teardown() { if (!MV) return; MV.t.forEach(function (T) { if (T.h) T.h.stop(); }); MV.L.close(); var m = MV; MV = null; X.emit("p5:multiview", { on: false }); return m; }
  function close(ret) { var m = teardown(); if (m && ret && m.back) X.playChannel(m.back); }
  function full() { var id = MV && MV.t[MV.k] && MV.t[MV.k].id; teardown(); if (id) X.playChannel(id); }
  W.addEventListener("hashchange", function () { if (MV && /^#\/play\//.test(location.hash)) teardown(); });

  X.routes.multiview = function () { open(null); };
  X.px.addAct({ id: "mv", order: 50, label: "Multiview", sub: "Watch several channels at once", show: function (P) { return P.live && bigScreen(); }, value: function () { return count() + " pictures"; }, run: function (P) { open(P.chId); } });
  function cycle() {
    var s = setv(), c = s.mvn || 2, p = X.px.plus(), n = c === 2 ? 4 : c === 4 && p ? 6 : 2;
    if (c === 4 && !p) X.px.nag("6 pictures at once");
    s.mvn = n; X.px.wr("cable_set", s); X.toast("Multiview: " + n + " pictures");
  }
  X.settings.push({ id: "multiview", title: "Multiview", order: 32, rows: function () {
    return [{ label: "Multiview layout", sub: bigScreen() ? "2 or 4 pictures; 6 with Cable+." : "Needs a big screen (TV or computer).", value: (setv().mvn || 2) + " pictures" + (setv().mvn === 6 && !X.px.plus() ? " (4 without Cable+)" : ""), id: "set-mvn", act: function () { cycle(); X.renderSettings(); } }]
      .concat(bigScreen() ? [{ label: "Open Multiview", href: "#/multiview", id: "set-mvopen" }] : []);
  } });
  X.MV = { open: open, close: close, active: function () { return !!MV; }, count: count };
})();
