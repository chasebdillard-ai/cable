/* Cable Prism: channel corner bug (2026-12-31, Chase: "Cable's corner bug must appear on ALL live channels, on every
   device, including iPhone full screen"). Port of the old app's #bug (app.js Ct/Dt + app.css #bug):
   - Every live channel shows its own see-through logo bug. Source = the guide entry's `bug` (roku/v2/guide.json, built by
     scripts/build_roku.py: logos/<id>-w.png, the colour logo for tnn/spike/playhousedisney/tvguide, else the channel's
     guide logo). If a guide entry has no bug yet, the channel's guide logo is used, so no live channel is ever bare.
     Personal channels (mychannel*) use window.CABLE_MYBUG (mybug.js) like the old app.
   - Position = guide `bp` (tl/bl/tr/br, from live.json bugpos; NBC and Coliseum sit upper left as in the old app CSS),
     size = the old Dt() rule inside the 16:9 picture area (height 5.5/7.5/10 % of the picture by logo shape, at most
     17 % of its width) times live.json bugsc (guide `bsc`) and bugsz (`bs`), margin 3.5 % of the width. It also stays
     inside the iPhone safe area (notch / home bar) in landscape.
   - Hidden for On Demand / DVR playback (as since v85), the in-break ad, program slates, and channels whose page runs in
     a frame (gate took over). Start Over / Pause & Rewind keep the channel's bug.
   While the player controls are showing, the bug fades out (the top bar shows the channel logo then) and comes back
   when the controls hide, so it never sits on top of the Live / rewind buttons.
   Full screen: Prism's player is already an in-page full-viewport layer with playsinline video (no native iOS video
   full screen, which would hide every overlay). Desktop browsers: double-click the picture or press F to put the whole
   player (video + bug + controls) in browser full screen via requestFullscreen on the player root, never the <video>. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X) return;
  var COL = { tnn: 1, spike: 1, playhousedisney: 1, tvguide: 1, chase: 1, thewb: 1, wgnamerica: 1, cw: 1, fox: 1, mynetworktv: 1, abc: 1, xnetwork: 1, nbc: 1, hbo: 1, roseannenetwork: 1, tnt: 1, bet: 1, busted: 1, usa: 1, scifi: 1, cbs: 1, skydance: 1, upn: 1, oxygen: 1, mtndewsports: 1, czwnetwork: 1, attitude: 1, ecw: 1, wcw: 1, wwf: 1, espnclassic: 1, g4: 1, ae: 1, fx: 1 };
  var TL = { nbc: 1, spike: 1, coliseum: 1 };   /* old app.css put these upper left */
  var st = { ch: "", on: false, hideProg: false, el: null, img: null, ar: 0, pbug: "", pch: "" };
  var css = D.createElement("style");
  css.textContent = ".p5bug{position:absolute;z-index:2;pointer-events:none;opacity:.85;transition:opacity .6s ease;display:block;contain:layout}" +
    ".p5bug.col{opacity:.72}.p5bug[hidden]{display:none}.p5bug img{display:block;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 0 .12em rgba(0,0,0,.35))}" +
    ".p5bug.tl img,.p5bug.bl img{object-position:left center}.p5bug.tr img,.p5bug.br img{object-position:right center}" +
    ".player:not(.idle) .p5bug{opacity:0!important}.p5bug[data-id=cbs]{opacity:.72}.p5bug img[hidden]{display:none}.p5bug span{display:flex;height:100%;align-items:center;font:800 1em/1 var(--disp,Inter,sans-serif);color:#fff;white-space:nowrap;text-shadow:0 0 .2em rgba(0,0,0,.6)}.p5bug.tr span,.p5bug.br span{justify-content:flex-end}" +
    "#p5bugsafe{position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}" +
    "#player-root:fullscreen,#player-root:-webkit-full-screen{width:100%;height:100%;background:#000}";
  D.head.appendChild(css);
  function safe() {
    var p = D.getElementById("p5bugsafe");
    if (!p) { p = D.createElement("div"); p.id = "p5bugsafe"; D.body.appendChild(p); }
    var s = getComputedStyle(p); return { t: parseFloat(s.paddingTop) || 0, r: parseFloat(s.paddingRight) || 0, b: parseFloat(s.paddingBottom) || 0, l: parseFloat(s.paddingLeft) || 0 };
  }
  function chOf(id) { return (X.S.chById && X.S.chById[id]) || (X.S.chAll && X.S.chAll[id]) || null; }
  function srcFor(c) {
    var mb = ""; try { mb = W.CABLE_MYBUG ? W.CABLE_MYBUG(c.id) : ""; } catch (e) {}
    if (mb) return mb;
    /* 2027-01-01 per-program bug (live.json ov/wk bug:"<key>" -> feed meta ex.b, e.g. DEFY SPORTS during NXT UK on DEFY) */
    if (st.pbug && st.pch === c.id) return st.pbug;
    return c.bug || c.logo || "";
  }
  function posFor(c) { var p = c.bp || "br"; if (TL[c.id]) p = "tl"; return /^(tl|tr|bl|br)$/.test(p) ? p : "br"; }
  function ensure(P) {
    if (st.el && st.el.parentNode === P.el) return st.el;
    var b = D.createElement("div"); b.className = "p5bug"; b.id = "p5bug"; b.setAttribute("aria-hidden", "true"); b.hidden = true;
    var i = D.createElement("img"); i.alt = ""; i.decoding = "async"; b.appendChild(i);
    i.addEventListener("load", function () { st.ar = i.naturalWidth && i.naturalHeight ? i.naturalWidth / i.naturalHeight : 2; layout(); });
    var ui = P.el.querySelector(".p-ui"); P.el.insertBefore(b, ui || null);
    st.el = b; st.img = i; return b;
  }
  function hide() { if (st.el) st.el.hidden = true; st.on = false; }
  function draw() {
    var P = X.player(); if (!P || !P.live || !P.chId) return hide();
    var c = chOf(P.chId); if (!c) return hide();
    var src = srcFor(c), b = ensure(P), tx = b.querySelector("span");
    if (!src) { /* no logo file at all (old app: the call letters as text) */
      st.img.hidden = true; st.img.removeAttribute("src"); if (!tx) { tx = D.createElement("span"); b.appendChild(tx); } tx.textContent = c.call || c.name || ""; st.ar = Math.max(1.2, .62 * (tx.textContent.length || 3));
    } else { if (tx) tx.parentNode.removeChild(tx); st.img.hidden = false; if (st.ch !== c.id || st.img.getAttribute("src") !== src) { st.ar = 0; st.img.src = src; } }
    st.ch = c.id; b.setAttribute("data-id", c.id);
    var pos = posFor(c), col = !!COL[c.id] || (!/-w\.(png|webp)(\?|$)/.test(src) && !(st.pbug && src === st.pbug)); b.className = "p5bug " + pos + (col ? " col" : "");
    st.on = true; sync();
  }
  function sync() {
    var P = X.player(); if (!st.el || !P) return;
    var show = st.on && P.live && !P.ext && !P.slate && !st.hideProg && P.el.contains(st.el);
    if (st.el.hidden === show) st.el.hidden = !show;
    if (show) layout();
  }
  function layout() {
    var P = X.player(), b = st.el; if (!P || !b || b.hidden) return;
    var pr = P.el.getBoundingClientRect(), vr = (P.v && P.v.getBoundingClientRect()) || pr;
    var r = vr.width || pr.width, i = vr.height || pr.height; if (!r || !i) return;
    var a = Math.min(r, 16 * i / 9), o = 9 * a / 16, s = st.ar || 2, c = chOf(st.ch) || {};
    var l = Math.max(10, o * (s > 2.6 ? .055 : s > 1.6 ? .075 : .1)), u = Math.min(l * s, a * .17); l = u / s;
    var k = (+c.bsc || 1) * (+c.bs || 1); u *= k; l *= k;
    var d = Math.max(4, .035 * a), sf = safe();
    var x0 = vr.left - pr.left + (r - a) / 2, y0 = vr.top - pr.top + (i - o) / 2, W0 = pr.width, H0 = pr.height;
    var pos = posFor(c), left = /l$/.test(pos), top = /^t/.test(pos);
    var hx = left ? x0 + d : x0 + a - d - u, vy = top ? y0 + .8 * d : y0 + o - .8 * d - l;
    hx = Math.max(sf.l + 4, Math.min(W0 - sf.r - 4 - u, hx)); vy = Math.max(sf.t + 4, Math.min(H0 - sf.b - 4 - l, vy));
    b.style.width = Math.round(u) + "px"; b.style.height = Math.round(l) + "px"; b.style.left = Math.round(hx) + "px"; b.style.top = Math.round(vy) + "px"; b.style.fontSize = Math.round(.72 * l) + "px";
  }
  W.addEventListener("p5:play", function (e) { var d = e.detail || {}; st.hideProg = false; if (d.kind === "live") setTimeout(draw, 0); else hide(); });
  W.addEventListener("p5:prog", function (e) { var d = e.detail || {}; st.hideProg = d.mode === "gap"; var pb = typeof d.bug === "string" && /^https?:\/\//.test(d.bug) ? d.bug : "", chg = pb !== st.pbug || (d.chId || "") !== st.pch; st.pbug = pb; st.pch = d.chId || ""; setTimeout(function () { if (!st.on || chg) draw(); else sync(); }, 0); });
  W.addEventListener("p5:close", function () { hide(); st.el = null; st.ch = ""; st.pbug = ""; st.pch = ""; });
  W.addEventListener("resize", function () { setTimeout(layout, 60); });
  W.addEventListener("orientationchange", function () { setTimeout(layout, 250); });
  D.addEventListener("fullscreenchange", function () { setTimeout(layout, 60); });
  D.addEventListener("webkitfullscreenchange", function () { setTimeout(layout, 60); });
  /* slate / gate / picture-size changes (Ambilight inset, Time Machine) happen without an event: cheap 1 s check while a live player is open */
  setInterval(function () { var P = X.player(); if (P && P.live && st.on) sync(); else if (P && P.live && !st.on) draw(); }, 1000);
  X.bug = { draw: draw, layout: layout, state: function () { var b = st.el; return b ? { ch: st.ch, hidden: b.hidden, src: st.img.getAttribute("src"), cls: b.className, r: b.getBoundingClientRect() } : null; } };

  /* desktop full screen: the whole player root (so the bug + Cable controls stay), never the bare <video> */
  function touch() { return "ontouchstart" in W || (navigator.maxTouchPoints || 0) > 0; }
  function fsEl() { return D.fullscreenElement || D.webkitFullscreenElement || null; }
  function toggleFs() {
    var root = D.getElementById("player-root"); if (!root || !X.player()) return;
    try {
      if (fsEl()) { (D.exitFullscreen || D.webkitExitFullscreen).call(D); return; }
      var f = root.requestFullscreen || root.webkitRequestFullscreen; if (f) { var p = f.call(root); if (p && p.catch) p.catch(function () {}); }
    } catch (e) {}
  }
  D.addEventListener("dblclick", function (e) { if (X.IS_TV || touch()) return; var P = X.player(); if (!P || !P.el.contains(e.target) || (e.target.closest && e.target.closest("button,[data-pa],input,.scrub"))) return; toggleFs(); });
  D.addEventListener("keydown", function (e) { if (X.IS_TV || e.ctrlKey || e.metaKey || e.altKey) return; if ((e.key === "f" || e.key === "F") && X.player()) { var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return; toggleFs(); } });
  W.addEventListener("p5:close", function () { if (fsEl() && fsEl().id === "player-root") { try { (D.exitFullscreen || D.webkitExitFullscreen).call(D); } catch (e) {} } });
})();
