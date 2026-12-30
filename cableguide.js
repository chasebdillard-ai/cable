/* Cable Guide (ch 33 since the 2026-12-28 renumbering, was 404; id cableguide; 2026-12-17, Chase): our own take on the classic TV Guide Channel / Prevue Channel.
   v2 (Dec 17 2026, Chase: "Scrolling guide should be on every single device with a small video window of the doc"):
   whenever Cable Guide is the picture (full screen, and the Home / Guide / On Demand preview slots too, on every device that
   loads the site: iPhone Home Screen app, phone/desktop web, Fire TV, Google TV/onn, Xbox, Samsung Tizen, LG webOS),
   the screen becomes a Prevue-style layout:
     landscape: the doc plays in a small 16:9 window (upper left), a Cable Guide panel (logo, clock, date, what's on 33)
                beside it, and the live listings grid scrolls endlessly in the lower ~55%;
     portrait (phone held upright): the doc on top full width, a slim logo/clock strip, the scrolling grid below.
   - Listings come from the app's own schedule (window.__cableProgs, the same data the guide uses); no schedule math here.
     The unlisted ad break on 401-408 is inside each program's slot there, so it is never listed.
   - Light on purpose: a fixed pool of recycled rows; the scroll is one CSS transform transition per row every 2.6 s
     (no per-frame JS); a row is filled only when it enters at the bottom; visible rows refresh once a minute.
   - Hidden (and idle) on every other channel/screen. Plain ES5. Never changes programming or playback. */
(function (W, D) {
  "use strict";
  if (W.CABLE_GUIDECH) return;
  var CH = "cableguide", STEP = 2600, POOL = 14;
  var V = "#screen.cg-on #hls,#screen.cg-on #ytwrap";
  var css = ""
    + V + "{left:var(--cgx,0)!important;top:var(--cgy,0)!important;width:var(--cgw,100%)!important;height:var(--cgh,56%)!important;"
    + "right:auto!important;bottom:auto!important;transform:none!important;z-index:2!important}"
    + "#screen.cg-on #bug,#screen.cg-on #bugcap{display:none!important}"
    + "#cguide{position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;display:none;overflow:hidden;"
    + "background:linear-gradient(160deg,#0b2a7a 0%,#061a55 45%,#04103a 100%);color:#fff;font:600 14px/1.15 Arial,Helvetica,sans-serif;"
    + "pointer-events:none;contain:strict}"
    + "#screen.cg-on #cguide{display:block}"
    + "#cguide .cg-fr{position:absolute;background:#000;border:.2em solid #ffd43b;border-radius:.25em;box-shadow:0 .3em 1em rgba(0,0,0,.6);box-sizing:border-box}"
    // info panel beside / under the picture
    + "#cguide .cg-in{position:absolute;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;overflow:hidden;"
    + "box-sizing:border-box;background:linear-gradient(#173a9c,#0b2466);border:.12em solid #5b84e8;border-radius:.3em;box-shadow:inset 0 0 1.2em rgba(0,0,0,.45)}"
    + "#cguide .cg-in img{display:block;height:3.2em;max-width:88%;width:auto;object-fit:contain;filter:drop-shadow(0 .1em .2em rgba(0,0,0,.6))}"
    + "#cguide .cg-tm{font-weight:800;font-size:2.6em;line-height:1.05;color:#ffd43b;text-shadow:0 .06em 0 rgba(0,0,0,.6);margin-top:.18em;letter-spacing:.02em;white-space:nowrap}"
    + "#cguide .cg-tm small{font-size:.45em;margin-left:.2em}"
    + "#cguide .cg-dt{font-size:1.05em;font-weight:700;color:#cfe0ff;margin-top:.15em;white-space:nowrap}"
    + "#cguide .cg-on{margin-top:.7em;width:92%;background:rgba(0,0,0,.28);border-radius:.3em;padding:.35em .4em;box-sizing:border-box}"
    + "#cguide .cg-on small{display:block;font-size:.78em;font-weight:800;color:#7fe0ff;letter-spacing:.06em}"
    + "#cguide .cg-on b{display:block;font-size:1.05em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.1em}"
    // listings block
    + "#cguide .cg-ls{position:absolute;left:0;right:0;bottom:0;display:flex;flex-direction:column;overflow:hidden}"
    + "#cguide .cg-hd{flex:0 0 auto;height:1.9em;display:flex;align-items:center;gap:.6em;padding:0 .7em;"
    + "background:linear-gradient(#e3262f,#a8121a);border-top:.12em solid #ffd43b;box-shadow:0 .1em .3em rgba(0,0,0,.5);z-index:2}"
    + "#cguide .cg-hd b{font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:.95em;text-shadow:0 .08em 0 rgba(0,0,0,.45);white-space:nowrap}"
    + "#cguide .cg-hd .cg-sl{flex:1;display:flex;gap:.4em;justify-content:flex-end;font-size:.85em;opacity:.95}"
    + "#cguide .cg-hd .cg-sl span{min-width:5.2em;text-align:center;background:rgba(0,0,0,.22);border-radius:.25em;padding:.08em .3em}"
    + "#cguide .cg-vp{position:relative;flex:1 1 auto;overflow:hidden;background:#071a52}"
    + "#cguide .cg-tr{position:absolute;left:0;right:0;top:0;will-change:transform}"
    + "#cguide .cg-r{display:flex;align-items:stretch;height:var(--rh,2.6em);border-bottom:.1em solid #031036;box-sizing:border-box}"
    + "#cguide .cg-c{flex:0 0 22%;display:flex;align-items:center;gap:.45em;padding:0 .5em;background:linear-gradient(#2a4fb8,#173384);"
    + "border-right:.1em solid #031036;overflow:hidden;box-sizing:border-box}"
    + "#cguide .cg-n{font-weight:800;font-size:1.15em;min-width:2.3em;color:#ffd43b;text-shadow:0 .08em 0 rgba(0,0,0,.5)}"
    + "#cguide .cg-c img{height:68%;max-width:58%;object-fit:contain;filter:drop-shadow(0 0 .08em rgba(0,0,0,.6))}"
    + "#cguide .cg-c i{font-style:normal;font-weight:800;font-size:.9em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cguide .cg-p{display:flex;flex-direction:column;justify-content:center;padding:0 .6em;overflow:hidden;border-right:.1em solid #031036;min-width:0}"
    + "#cguide .cg-p.now{flex:1 1 48%;background:linear-gradient(#123a9e,#0c2a78)}"
    + "#cguide .cg-p.nx{flex:1 1 30%;background:linear-gradient(#0e2f86,#0a2265)}"
    + "#cguide .cg-p b{display:block;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cguide .cg-p small{display:block;font-size:.72em;font-weight:600;color:#9fc0ff;margin-top:.12em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cguide .cg-p.now small.ns:before{content:'NOW  ';color:#ffd43b;font-weight:800}"
    + "#cguide .cg-p.nx small:before{content:'NEXT  ';color:#7fe0ff;font-weight:800}"
    + "#cguide .cg-p small.x2:before{content:'NOW  ';color:#ffd43b;font-weight:800}"
    + "#cguide .cg-p small.x2 em{font-style:normal;color:#7fe0ff;font-weight:800;margin-left:.6em}"
    + "#cguide .cg-p small.x2{display:none}"
    + "#cguide .cg-p small:empty:before{content:none}"
    // portrait phone: one program column (NOW + a NEXT line), wider channel column
    + "#cguide.cg-pt .cg-p.nx{display:none}"
    + "#cguide.cg-pt .cg-p small.x2{display:block}"
    + "#cguide.cg-pt .cg-p small.ns{display:none}"
    + "#cguide.cg-pt .cg-c{flex-basis:27%;gap:.3em;padding:0 .35em}"
    + "#cguide.cg-pt .cg-n{min-width:1.9em;font-size:1.05em}"
    + "#cguide.cg-pt .cg-in{flex-direction:row;justify-content:space-between;padding:0 .6em}"
    + "#cguide.cg-pt .cg-in img{height:68%;max-width:30%}"
    + "#cguide.cg-pt .cg-on{margin:0 .5em;flex:1;min-width:0;width:auto;text-align:left}"
    + "#cguide.cg-pt .cg-tm{font-size:1.6em;margin:0}"
    + "#cguide.cg-pt .cg-dt{display:none}"
    + "#cguide.cg-pt .cg-hd b{font-size:.85em}"
    + "#cguide.cg-pt .cg-hd .cg-sl span{min-width:4.2em}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);

  var ETF = null, ETD = null, ETDT = null;
  try {
    ETF = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", hour12: true });
    ETD = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short" });
    ETDT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" });
  } catch (e) {}
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function hm(t) { // same Eastern clock as the app's listings: "9:30p"
    var d = new Date(t * 1000), s = null;
    if (ETF) { try { s = ETF.format(d); } catch (e) {} }
    if (!s) { var h = d.getHours(), m = d.getMinutes(); return (h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? "a" : "p"); }
    return s.replace(/\s*([AP])\.?M\.?$/i, function (x, a) { return a.toLowerCase(); }).replace(/\u202f/g, "");
  }
  function dateTxt(t) { if (ETDT) { try { return ETDT.format(new Date(t * 1000)); } catch (e) {} } return ""; }
  function txt(el, s) { if (el && el.textContent !== s) el.textContent = s; }

  var root = null, fr = null, inf = null, ls = null, vp = null, tr = null, tmB = null, tmS = null, dt = null, onT = null, onS = null;
  var sl = null, rows = [], chs = [], nextK = 0, rowH = 0, portrait = false;
  var on = false, stepT = 0, minT = 0, clkT = 0, cache = {}, logoBad = {}, lastWH = "";

  function here() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod) return false;
    var md = C.S.mode;
    if (md && md !== "tv" && md !== "home" && md !== "guide" && md !== "od") return false;
    if (C.S.mvOn) return false;
    var c = C.CH && C.CH[C.S.ch]; if (!(c && c.id === CH)) return false;
    var scr = D.getElementById("screen"); return !!scr;
  }
  // app.js (portrait phone layout, Nt) asks this: while Cable Guide is on in Live TV, the player is made taller (~60% of the
  // screen) so the doc window + a readable scrolling listing fit above the now-playing card
  function tall() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod || C.S.mvOn || C.S.mode !== "tv") return false;
    var c = C.CH && C.CH[C.S.ch]; return !!(c && c.id === CH);
  }
  var tallWas = false;
  function relayout() { // let the app re-run its own layout (it listens for resize)
    try { W.dispatchEvent(new Event("resize")); }
    catch (e) { try { var ev = D.createEvent("Event"); ev.initEvent("resize", true, true); W.dispatchEvent(ev); } catch (x) {} }
  }
  // lineup: every channel the viewer can tune, in channel order (skip radio/web/hidden/locked, and ourselves)
  function lineup() {
    var C = W.CABLE, out = [], hid = [];
    try { var p = W.CABLE_PROFILES ? W.CABLE_PROFILES.sfx() : ""; hid = JSON.parse(localStorage.getItem("cable_hide_" + p) || "[]") || []; } catch (e) { hid = []; }
    if (!Array.isArray(hid)) hid = [];
    for (var i = 0; i < C.CH.length; i++) {
      var c = C.CH[i];
      if (!c || c.id === CH || c.radio || c.web || hid.indexOf(c.id) >= 0) continue;
      if (!c.hls && !c.seq) continue;
      try { if (C.isLocked && C.isLocked(c)) continue; } catch (e) {}
      try { if (W.cbH && W.cbH("hideCh", c)) continue; } catch (e) {}
      out.push(c);
    }
    return out;
  }
  // now/next from the app's schedule (same source as the guide); cached until the current program ends
  function progs(c, t) {
    var k = c.id, e = cache[k];
    if (e && t < e.until) return e;
    var L = null;
    try { L = W.__cableProgs ? W.__cableProgs(c.id, t - 60, t + 6 * 3600) : null; } catch (x) { L = null; }
    var cur = null, nx = null;
    if (L && L.length) {
      for (var j = 0; j < L.length; j++) {
        var p = L[j];
        if (!cur) { if (p.end > t && p.start <= t + 1) cur = p; }
        else if (p.start >= cur.end - 1 && p.t) { nx = p; break; }
      }
    }
    e = { cur: cur, nx: nx, until: cur ? Math.min(cur.end, t + 1800) : t + 300 };
    cache[k] = e;
    return e;
  }
  function fill(r, c, t) {
    r.c = c;
    txt(r.n, String(c.n));
    if (!logoBad[c.id]) {
      var src = "logos/" + c.id + ".webp";
      if (r.img.getAttribute("src") !== src) { r.img.style.display = ""; r.img.setAttribute("src", src); r.img.alt = c.name; }
      txt(r.cl, "");
    } else { r.img.style.display = "none"; r.img.removeAttribute("src"); txt(r.cl, c.call || c.name); }
    var e = progs(c, t), cur = e.cur;
    var generic = !cur || !cur.t || cur.t === c.name || /^up next\b/i.test(cur.t);
    if (!generic) {
      txt(r.nt, cur.t);
      txt(r.ns, hm(cur.start) + " \u2013 " + hm(cur.end));
      if (e.nx && e.nx.t !== c.name) { txt(r.xt, e.nx.t); txt(r.xs, hm(e.nx.start)); nx2(r, hm(cur.start) + "\u2013" + hm(cur.end), e.nx.t); }
      else { txt(r.xt, c.name); txt(r.xs, cur ? hm(cur.end) : ""); nx2(r, hm(cur.start) + "\u2013" + hm(cur.end), c.name); }
    } else { // live feed without a published schedule: show what the channel carries
      txt(r.nt, c.tag || c.name); txt(r.ns, c.hls ? "LIVE" : "");
      txt(r.xt, c.hls ? "Continues live" : c.name); txt(r.xs, ""); nx2(r, c.hls ? "LIVE" : "", "");
    }
  }
  function nx2(r, a, b) { // portrait: "NOW 9:20a-11:01a  NEXT Billy Madison" on one small line
    var k = a + "|" + b; if (r.x2k === k) return; r.x2k = k;
    r.x2.textContent = a;
    if (b) { var em = D.createElement("em"); em.textContent = "NEXT "; r.x2.appendChild(em); r.x2.appendChild(D.createTextNode(b)); }
  }
  function mkRow() {
    var el = D.createElement("div"); el.className = "cg-r";
    el.innerHTML = '<div class="cg-c"><span class="cg-n"></span><img alt="" decoding="async"><i></i></div>'
      + '<div class="cg-p now"><b></b><small class="ns"></small><small class="x2"></small></div><div class="cg-p nx"><b></b><small></small></div>';
    var r = { el: el, n: el.querySelector(".cg-n"), img: el.querySelector("img"), cl: el.querySelector("i"),
      nt: el.querySelector(".now b"), ns: el.querySelector(".now .ns"), x2: el.querySelector(".now .x2"),
      xt: el.querySelector(".nx b"), xs: el.querySelector(".nx small"), c: null };
    r.img.onerror = function () { if (r.c) { logoBad[r.c.id] = 1; r.img.style.display = "none"; txt(r.cl, r.c.call || r.c.name); } };
    return r;
  }
  function build() {
    var scr = D.getElementById("screen"); if (!scr) return false;
    root = D.createElement("div"); root.id = "cguide"; root.setAttribute("aria-hidden", "true");
    root.innerHTML = '<div class="cg-fr"></div>'
      + '<div class="cg-in"><img src="logos/cableguide-w.webp" alt="Cable Guide"><div class="cg-tm"><span></span><small></small></div>'
      + '<div class="cg-dt"></div><div class="cg-on"><small>NOW ON 33</small><b></b></div></div>'
      + '<div class="cg-ls"><div class="cg-hd"><b>What\u2019s On Cable</b><div class="cg-sl"><span class="s1"></span><span class="s2"></span></div></div>'
      + '<div class="cg-vp"><div class="cg-tr"></div></div></div>';
    // behind the picture: first child of the screen, so every other overlay (tuning cover, slates, banner) stays on top
    scr.insertBefore(root, scr.firstChild);
    fr = root.querySelector(".cg-fr"); inf = root.querySelector(".cg-in"); ls = root.querySelector(".cg-ls");
    vp = root.querySelector(".cg-vp"); tr = root.querySelector(".cg-tr");
    tmB = root.querySelector(".cg-tm span"); tmS = root.querySelector(".cg-tm small"); dt = root.querySelector(".cg-dt");
    onT = root.querySelector(".cg-on b"); onS = root.querySelector(".cg-on small");
    sl = [root.querySelector(".s1"), root.querySelector(".s2")];
    for (var i = 0; i < POOL; i++) { var r = mkRow(); rows.push(r); tr.appendChild(r.el); }
    return true;
  }
  // the BottomLine ticker (ticker.js, fixed to the bottom of Live TV) would cover the last row: keep the listing above it
  function tickH(scr) {
    var t = D.getElementById("cable-ticker"); if (!t || !t.getBoundingClientRect) return 0;
    var r = t.getBoundingClientRect(); if (!r.height || r.width < 50) return 0;
    try { var cs = W.getComputedStyle(t); if (cs.visibility === "hidden" || +cs.opacity === 0) return 0; } catch (e) {}
    var s = scr.getBoundingClientRect(), ov = s.bottom - r.top;
    return ov > 0 && ov < s.height * 0.3 ? ov : 0;
  }
  function px(v) { return Math.round(v) + "px"; }
  function place(el, x, y, w, h) { el.style.left = px(x); el.style.top = px(y); el.style.width = px(w); el.style.height = px(h); }
  // lay out window / panel / listings for the screen's current size
  function size() {
    if (!root) return;
    var scr = D.getElementById("screen"), h = scr ? scr.clientHeight : 0, w = scr ? scr.clientWidth : 0;
    if (!h || !w) return;
    var tk = tickH(scr);
    lastWH = w + "x" + h + "x" + Math.round(tk);
    portrait = w / h < 1.15;
    root.classList.toggle("cg-pt", portrait);
    var fs, vx, vy, vw, vh, ix, iy, iw, ih, gy, vis;
    if (!portrait) {
      fs = Math.max(5, Math.min(h * 0.03, w * 0.0185));
      var pad = Math.max(3, Math.min(w, h) * 0.025);
      var topH = h * 0.45;
      vw = Math.min(w * 0.45, (topH - pad * 1.4) * 16 / 9); vh = vw * 9 / 16;
      vx = pad; vy = pad;
      ix = vx + vw + pad; iy = vy; iw = w - ix - pad; ih = vh;
      gy = vy + vh + pad * 0.9; vis = 6;
      inf.style.fontSize = (Math.min(ih / 11.5, iw / 13) / fs).toFixed(3) + "em";
    } else {
      fs = Math.max(5, Math.min(w * 0.034, h * 0.02));
      vx = 0; vy = 0; vw = w; vh = w * 9 / 16;
      ix = fs * 0.4; iy = vy + vh + fs * 0.4; iw = w - fs * 0.8; ih = fs * 3.4;
      gy = iy + ih + fs * 0.4; vis = 0;
      inf.style.fontSize = "";
    }
    root.style.fontSize = fs.toFixed(1) + "px";
    scr.style.setProperty("--cgx", px(vx)); scr.style.setProperty("--cgy", px(vy));
    scr.style.setProperty("--cgw", px(vw)); scr.style.setProperty("--cgh", px(vh));
    var b = fs * 0.2; place(fr, vx - b, vy - b, vw + 2 * b, vh + 2 * b);
    if (portrait) { fr.style.borderLeftWidth = fr.style.borderRightWidth = "0"; } else { fr.style.borderLeftWidth = fr.style.borderRightWidth = ""; }
    place(inf, ix, iy, iw, ih);
    ls.style.top = px(gy); ls.style.bottom = px(tk);
    var gh = h - tk - gy - fs * 1.9; // listing viewport under the red header
    if (!vis) vis = Math.max(4, Math.min(9, Math.floor(gh / (fs * 3.1))));
    rowH = Math.max(fs * 2.4, gh / vis);
    root.style.setProperty("--rh", rowH.toFixed(1) + "px");
  }
  function header(t) {
    var s = hm(t), m = /^(\d+:\d+)([ap])$/.exec(s);
    txt(tmB, m ? m[1] : s); txt(tmS, m ? (m[2] === "a" ? "AM" : "PM") : "");
    txt(dt, dateTxt(t));
    var k = Math.floor(t / 1800) * 1800;
    txt(sl[0], hm(k)); txt(sl[1], hm(k + 1800));
    var me = null, C = W.CABLE;
    try { for (var i = 0; i < C.CH.length; i++) if (C.CH[i] && C.CH[i].id === CH) { me = C.CH[i]; break; } } catch (e) {}
    if (me) { var e2 = progs(me, t); txt(onS, "NOW ON " + me.n); txt(onT, e2.cur && e2.cur.t ? e2.cur.t : me.name); }
  }
  function nextCh() { if (!chs.length) return null; var c = chs[nextK % chs.length]; nextK = (nextK + 1) % chs.length; return c; }
  function step() {
    if (!on) return;
    var t = now();
    // row that just scrolled off the top goes to the bottom with the next channel in the lineup
    tr.style.transition = "none"; tr.style.transform = "translateY(0)";
    var r = rows.shift(); tr.appendChild(r.el); rows.push(r);
    var c = nextCh(); if (c) fill(r, c, t);
    void tr.offsetHeight; // commit the reset before the next slide
    tr.style.transition = "transform " + (STEP - 40) + "ms linear";
    tr.style.transform = "translateY(-" + rowH.toFixed(1) + "px)";
    stepT = setTimeout(step, STEP);
  }
  function refresh() { // once a minute: new programs on the rows that are showing, new clock/time slots
    if (!on) return;
    var t = now(); header(t);
    for (var i = 0; i < rows.length; i++) if (rows[i].c) fill(rows[i], rows[i].c, t);
  }
  function start() {
    if (!root && !build()) return;
    chs = lineup(); if (!chs.length) return;
    on = true;
    var scr = D.getElementById("screen"); scr.classList.add("cg-on"); D.documentElement.classList.add("cg-tvon");
    size(); var t = now(); header(t);
    for (var i = 0; i < rows.length; i++) { var c = nextCh(); if (c) fill(rows[i], c, t); }
    clearTimeout(stepT); stepT = setTimeout(step, 900);
    clearInterval(minT); minT = setInterval(refresh, 60000);
    clearInterval(clkT); clkT = setInterval(function () { if (on) header(now()); }, 15000);
  }
  function stop() {
    on = false; clearTimeout(stepT); clearInterval(minT); clearInterval(clkT);
    var scr = D.getElementById("screen"); if (scr) scr.classList.remove("cg-on");
    D.documentElement.classList.remove("cg-tvon");
    if (tr) { tr.style.transition = "none"; tr.style.transform = "translateY(0)"; }
  }
  function tick() {
    var tl = tall();
    if (tl !== tallWas) { tallWas = tl; var pm = false; try { pm = W.matchMedia && W.matchMedia("(orientation:portrait) and (max-width:820px)").matches; } catch (e) {} if (pm) relayout(); }
    var h = here();
    if (h && !on) start(); else if (!h && on) stop();
    else if (on) { // the screen moves between full screen and the preview slots without a resize event
      var scr = D.getElementById("screen");
      if (scr && scr.clientWidth + "x" + scr.clientHeight + "x" + Math.round(tickH(scr)) !== lastWH) size();
    }
  }
  setInterval(tick, 1000); tick();
  W.addEventListener("resize", function () { if (on) size(); });
  W.addEventListener("orientationchange", function () { if (on) setTimeout(size, 300); });
  // test hooks (jsdom check / support)
  W.CABLE_GUIDECH = { here: here, lineup: lineup, progs: progs, start: start, stop: stop, rows: function () { return rows; }, step: step, refresh: refresh, size: size, tall: tall };
})(window, document);
