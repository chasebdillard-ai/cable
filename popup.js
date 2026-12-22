/* Sponsor pop-up (2026-12-17, Chase): a corner card with the sponsor's graphic + a QR code, over the picture on EVERY channel.
   Data-driven from live.json top-level "popup" (img, link, secs, min, max, block, gap, salt, skip_load, w; "off":1 turns it off;
   optional start/end epoch). Remove/replace that object to change or drop the sponsor; no code change needed.
   Timing is deterministic from the clock, so every viewer (web and Roku) sees it at the same moment and it survives reloads and
   channel changes: the day is cut into 3-hour blocks (UTC-aligned: 1/4/7/10 AM/PM EST, 2/5/8/11 EDT); each block's index is hashed
   (LCG) to pick 2 or 3 pop-ups, one in each equal slice of the block, kept >= gap/2 (20 min) from slice edges, so any two are
   >= 40 min apart, also across blocks. Roku-src Features.brs popupTimes() is the identical port; keep the two in step.
   Web: lower-right of the picture, ~30% of its width, fades/slides in, stays `secs` (20 s), then hides. Click opens the link in a new
   tab; the X closes it. Not shown in the first `skip_load` (120) s after the page loads, on On Demand, Multiview, or while the guide,
   menus or the channel banner are up. On Cable Guide (ch 404) it sits inside the shrunken picture, above the listings grid. */
(function (W, D) {
  "use strict";
  var M = 233280;
  function lcg(x) { return (x * 9301 + 49297) % M; }
  function num(v, d) { v = +v; return isFinite(v) && v > 0 ? v : d; }
  function norm(c) {
    c = c || {};
    var o = { secs: num(c.secs, 20), min: Math.floor(num(c.min, 2)), max: Math.floor(num(c.max, 3)), block: Math.floor(num(c.block, 10800)),
      gap: num(c.gap, 2400), salt: Math.floor(+c.salt || 0), start: +c.start || 0, end: +c.end || 0 };
    if (o.max < o.min) o.max = o.min;
    return o;
  }
  // pop-up start times (epoch s) in block k
  function blockTimes(k, c) {
    var x = (k * 37 + c.salt) % M; if (x < 0) x += M;
    x = lcg(x);
    var n = c.min + x % (c.max - c.min + 1), L = Math.floor(c.block / n), mg = Math.floor(c.gap / 2), span = L - 2 * mg - c.secs, out = [];
    if (span < 1) span = 1;
    for (var i = 0; i < n; i++) {
      x = lcg(x);
      var t = k * c.block + i * L + mg + x % span;
      if ((!c.start || t >= c.start) && (!c.end || t < c.end)) out.push(t);
    }
    return out;
  }
  function times(t0, t1, cfg) {
    var c = norm(cfg), out = [];
    for (var k = Math.floor((t0 - c.secs) / c.block); k * c.block < t1; k++) {
      var b = blockTimes(k, c);
      for (var i = 0; i < b.length; i++) if (b[i] + c.secs > t0 && b[i] < t1) out.push(b[i]);
    }
    return out;
  }
  // the pop-up airing at t (its start time) or 0
  function airingAt(t, cfg) { var a = times(t, t + 1, cfg); return a.length ? a[0] : 0; }
  var API = { times: times, airingAt: airingAt, blockTimes: function (k, cfg) { return blockTimes(k, norm(cfg)); }, norm: norm };
  if (typeof module !== "undefined" && module.exports && !D) { module.exports = API; return; }
  if (!D || W.CABLE_POPUP) return;

  var css = "#cpop{position:absolute;z-index:6;right:2%;bottom:5%;width:30%;display:block;visibility:hidden;opacity:0;transform:translateX(1.2em) scale(.97);"
    + "transform-origin:100% 100%;transition:opacity .6s ease,transform .6s cubic-bezier(.2,.8,.2,1),visibility 0s linear .6s;cursor:pointer;"
    + "border-radius:2.6%/4.3%;box-shadow:0 .5em 1.8em rgba(0,0,0,.55);-webkit-tap-highlight-color:transparent;outline:none}"
    + "#cpop.on{visibility:visible;opacity:1;transform:none;transition:opacity .6s ease,transform .6s cubic-bezier(.2,.8,.2,1),visibility 0s}"
    + "#cpop img{display:block;width:100%;height:auto;border-radius:inherit;pointer-events:none;-webkit-user-drag:none}"
    + "#cpop .cp-x{position:absolute;top:-.55em;right:-.55em;width:1.9em;height:1.9em;border-radius:50%;border:.12em solid rgba(255,255,255,.85);"
    + "background:rgba(10,12,28,.92);color:#fff;font:700 1em/1 system-ui,Arial,sans-serif;display:flex;align-items:center;justify-content:center;"
    + "padding:0;cursor:pointer;box-shadow:0 .1em .4em rgba(0,0,0,.5)}"
    + "#cpop .cp-x:hover,#cpop .cp-x:focus-visible{background:#6b5cff}"
    + "#cpop .cp-ad{position:absolute;left:.7em;top:-1.5em;font:700 .62em/1 system-ui,Arial,sans-serif;letter-spacing:.08em;color:rgba(255,255,255,.85);"
    + "text-shadow:0 .1em .3em rgba(0,0,0,.8);text-transform:uppercase}"
    + "html.lite #cpop,html.lite #cpop.on{transition:none;box-shadow:none}"
    + "@media (prefers-reduced-motion:reduce){#cpop,#cpop.on{transition:opacity .2s,visibility 0s;transform:none}}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);

  var LOAD = Date.now() / 1000, cfg = null, el = null, img = null, cur = 0, closed = {}, on = false;
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  // 2026-12-22 speed: the page's live file is versioned (?v=<hash>) and app.js already downloaded it at start, so read it
  // from the browser cache instead of downloading the 1 MB file a second time; the same versioned file never changes,
  // so it is read once per page (the 30-minute re-check only matters for the unversioned live.json fallback)
  var gotV = "";
  function load() {
    var m = D.querySelector('meta[name="cable-live"]'), u = (m && m.content) || "live.json?" + Math.floor(Date.now() / 36e5);
    var ver = /[?&]v=[0-9a-f]{6,}$/.test(u);
    if (ver && gotV === u) return;
    fetch(u, ver ? { cache: "force-cache" } : undefined).then(function (r) { return r.json(); }).then(function (j) { if (ver) gotV = u; setCfg(j && j.popup); }).catch(function () {});
  }
  function setCfg(p) {
    cfg = p && p.img && p.link && !p.off ? p : null;
    if (el && cfg) { if (img.getAttribute("src") !== cfg.img) img.setAttribute("src", cfg.img); el.href = cfg.link; }
    if (!cfg) set(false);
  }
  function build() {
    var sc = D.getElementById("screen"); if (!sc || !cfg) return false;
    el = D.createElement("a"); el.id = "cpop"; el.target = "_blank"; el.rel = "noopener sponsored"; el.href = cfg.link; el.tabIndex = -1;
    el.setAttribute("aria-label", (cfg.alt || "Sponsor") + " (opens in a new tab)");
    el.innerHTML = '<span class="cp-ad">Sponsored</span><img alt="" decoding="async"><button type="button" class="cp-x" aria-label="Close">\u2715</button>';
    img = el.querySelector("img"); img.setAttribute("src", cfg.img); img.alt = cfg.alt || "";
    el.addEventListener("click", function (e) {
      e.stopPropagation();
      if (e.target.closest && e.target.closest(".cp-x")) { e.preventDefault(); closed[cur] = 1; set(false); return; }
    });
    ["pointerdown", "mousedown", "touchstart", "dblclick", "keydown"].forEach(function (n) { el.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true }); });
    sc.appendChild(el); return true;
  }
  function vis(id) { var e = D.getElementById(id); return !!(e && !e.hidden && e.offsetParent !== null); }
  function ok() {
    var C = W.CABLE; if (!cfg || !C || !C.S || !C.S.started || C.S.vod || C.S.mvOn || D.hidden) return false;
    if (C.S.mode !== "tv") return false;
    var tv = D.getElementById("tv"); if (tv && tv.dataset.mode && tv.dataset.mode !== "tv") return false;
    var c = C.CH && C.CH[C.S.ch]; if (!c) return false;
    var sc = D.getElementById("screen"); if (!sc || sc.classList.contains("off")) return false;
    try { if (W.__cableMenu && W.__cableMenu()) return false; } catch (e) {}
    if (vis("banner") || vis("mini") || vis("guide")) return false;
    if (Date.now() / 1000 - LOAD < (cfg.skip_load == null ? 120 : +cfg.skip_load || 0)) return false; // just opened the app: let them settle in first
    var t = now(), a = airingAt(t, cfg); cur = a;
    return !!a && !closed[a];
  }
  function size() {
    var sc = D.getElementById("screen"); if (!sc || !el) return;
    var sw = sc.clientWidth, sh = sc.clientHeight; if (!sw || !sh) return;
    var guide = sc.classList.contains("cg-on") || sc.classList.contains("cn-on"), ah = guide ? sh * 0.56 : sh;
    var vw = Math.min(sw, ah * 16 / 9), vh = vw * 9 / 16, fr = num(cfg && cfg.w, 0.3);
    if (vw < 700) fr = Math.min(0.46, fr * 1.4);           // phones: a bit bigger so it stays readable
    var w = vw * fr; if (w * 0.6 > vh * 0.8) w = vh * 0.8 / 0.6;
    var right = (sw - vw) / 2 + vw * 0.022, bottom = (sh - ah) + (ah - vh) / 2 + vh * 0.05;
    var tk = D.getElementById("cctk");
    if (!guide && tk && !tk.hidden) { try { var r = tk.getBoundingClientRect(), s = sc.getBoundingClientRect(); if (r.height && r.top < s.bottom) bottom = Math.max(bottom, s.bottom - r.top + vh * 0.02); } catch (e) {} }
    el.style.width = w.toFixed(1) + "px"; el.style.right = right.toFixed(1) + "px"; el.style.bottom = bottom.toFixed(1) + "px";
    el.style.fontSize = Math.max(11, Math.min(22, w * 0.045)).toFixed(1) + "px";
  }
  function set(v) {
    if (v === on) { if (v) size(); return; }
    if (v && !el && !build()) return;
    on = v; if (!el) return;
    if (v) size();
    el.classList.toggle("on", v); el.setAttribute("aria-hidden", v ? "false" : "true");
  }
  function tick() { set(ok()); }
  load(); setInterval(load, 30 * 60 * 1000);
  setInterval(tick, 1000);
  W.addEventListener("resize", function () { if (on) size(); });
  W.CABLE_POPUP = { times: function (t0, t1) { return cfg ? times(t0, t1, cfg) : []; }, airingAt: airingAt, setCfg: setCfg, tick: tick, ok: ok, cfg: function () { return cfg; }, api: API };
})(typeof window !== "undefined" ? window : {}, typeof document !== "undefined" ? document : null);
