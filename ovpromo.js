/* Cable: cross-channel "next on" promo card over a live program (2027-01-02, Chase: countdown to WWE Monday Night RAW
   1.29.2007 on DEFY 441 during the last 45 min of WWE Royal Rumble 2007 on NBC).
   Data-driven: a live.json ov entry carries
     promo: { to: "<channel id>", at: <unix s the promoted show starts>, start: <unix s the card appears>,
              end?: <unix s it goes away; default = the program's end>, style: "raw07", logo: "logos/promo/raw07.png",
              head: "ROYAL RUMBLE FALLOUT", pre: "NEXT ON", now_pre: "ON NOW ON", to_logo: "logos/defy-w.png", to_num: "441" }
   Layout (Chase's approved mock, /workspace/work/rr07-countdown/mk3.py): show logo on top of a gunmetal panel; head line;
   "<pre> [channel logo] <num>"; big live mm:ss (h:mm:ss) countdown to `at`. From `at` on: "<now_pre> [logo] <num>", no clock.
   Web Prism (/): the feed row meta ex.pm (scripts/build_roku_v3.py) -> preview/app.js whatsOn -> p5:prog {promo}.
   Classic (/classic/): CABLE.Q(channel, now).promo (live.json ov passes through data/live-core.json).
   Roku: roku-src Live.brs promoDraw (next Roku build). Position: upper right of the 16:9 picture, 40/1080 of the picture
   height in from the top and right (NBC's own bug is upper left on web, lower right on Roku). Size: 360x200 at 1080p,
   scales with the picture (never below ~60 % on phones). Pointer/touch: tap the card to tune to promo.to. No remote key
   is taken (TV OK keeps its normal player behaviour). Hidden while the player controls show, for On Demand, slates and ads.
   Test: ?simnow=<unix> (Prism) or a faked clock (Playwright clock.install) -> /workspace/work/rr07/test/. */
(function () {
  var W = window, D = document;
  if (W.__cableOvPromo) return; W.__cableOvPromo = 1;
  var TV = D.documentElement.classList.contains("tv") || /CableApp|SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Android TV|GoogleTV|Google TV|Roku/i.test(navigator.userAgent);
  function base() { var P5 = W.P5; if (P5 && typeof P5.base === "string") return P5.base.replace(/preview\/?$/, ""); return /\/classic\//.test(location.pathname) ? "../" : ""; }
  var css = D.createElement("style");
  css.textContent =
    "@font-face{font-family:CbAnton;src:url(" + base() + "fonts/anton-sub.woff) format('woff');font-display:swap}" +
    "@font-face{font-family:CbOswald;src:url(" + base() + "fonts/oswald-sub.woff) format('woff');font-display:swap}" +
    ".cbpromo{position:absolute;z-index:5;width:360em;height:200em;font-size:1px;pointer-events:none;contain:layout style;opacity:1;transition:opacity .4s ease;-webkit-user-select:none;user-select:none}" +
    ".cbpromo[hidden]{display:none}.cbpromo.tap{pointer-events:auto;cursor:pointer}" +
    ".cbpromo .pp{position:absolute;left:8em;right:8em;top:52em;bottom:0;border-radius:4em;border:2em solid #bebec3;" +
      "background:radial-gradient(circle,rgba(120,16,10,.5) .8em,transparent 1em) 0 0/6em 6em,linear-gradient(180deg,rgba(48,44,42,.93) 0%,rgba(38,34,32,.93) 55%,rgba(30,26,24,.93) 100%);" +
      "box-shadow:0 6em 16em rgba(0,0,0,.5),inset 0 1em 0 rgba(255,255,255,.07);overflow:hidden}" +
    ".cbpromo .pp:after{content:'';position:absolute;left:0;right:0;bottom:1em;height:3em;background:#dc1e14}" +
    ".cbpromo .lg{position:absolute;left:50%;top:7em;width:220em;height:71em;margin-left:-110em;object-fit:contain}" +
    ".cbpromo .r{position:absolute;left:10em;right:10em;display:flex;align-items:center;justify-content:center;white-space:nowrap;overflow:hidden}" +
    ".cbpromo .r span{display:block;font-weight:400;font-style:normal;line-height:1}" +
    ".cbpromo .h{top:80em;height:28em}.cbpromo .h span{font-size:21em;font-family:CbOswald,Oswald,'Arial Narrow',sans-serif;color:#ffcdaa}" +
    ".cbpromo .n{top:107em;height:34em}.cbpromo .n span{font-size:21em;font-family:CbOswald,Oswald,'Arial Narrow',sans-serif;color:#fff}" +
    ".cbpromo .n img{height:30em;width:auto;margin:0 8em;display:block}.cbpromo .n img[hidden]{display:none}" +
    ".cbpromo .cd{top:140em;height:50em}.cbpromo .cd span{font-size:40em;font-family:CbAnton,Anton,Impact,'Arial Black',sans-serif;color:#fff;text-shadow:.05em .05em 0 rgba(0,0,0,.8);font-variant-numeric:tabular-nums}" +
    ".player:not(.idle) .cbpromo{opacity:0!important;pointer-events:none!important}";
  D.head.appendChild(css);

  var st = { el: null, promo: null, host: null, end: 0, chId: "", rect: null, txt: "" };
  function now() { return W.P5 && W.P5.now ? W.P5.now() : (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function valid(p) { return p && typeof p === "object" && +p.at > 0 && p.to; }
  function fmt(r) { r = Math.max(0, Math.ceil(r)); var h = Math.floor(r / 3600), m = Math.floor(r % 3600 / 60), s = r % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : (m < 10 ? "0" : "")) + m + ":" + (s < 10 ? "0" : "") + s; }
  function build(host) {
    if (st.el && st.el.parentNode === host) return st.el;
    if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
    var e = D.createElement("div"); e.className = "cbpromo"; e.id = "cbpromo"; e.hidden = true; e.setAttribute("aria-live", "off");
    e.innerHTML = '<div class="pp"></div><img class="lg" alt="" decoding="async"><div class="r h"><span></span></div><div class="r n"><span class="a"></span><img class="tl" alt="" decoding="async"><span class="b"></span></div><div class="r cd"><span></span></div>';
    e.addEventListener("click", function (ev) { ev.stopPropagation(); ev.preventDefault(); tuneTo(); });
    var ui = host.querySelector(".p-ui"); host.insertBefore(e, ui || null);
    st.el = e; return e;
  }
  function tuneTo() {
    var p = st.promo; if (!p) return;
    try {
      if (W.P5 && W.P5.playChannel) { W.P5.playChannel(p.to); return; }
      var C = W.CABLE; if (C && C.CH && C.tune) { for (var i = 0; i < C.CH.length; i++) if (C.CH[i] && C.CH[i].id === p.to) { C.tune(i); return; } }
    } catch (e) {}
  }
  function hide() { if (st.el && !st.el.hidden) st.el.hidden = true; }
  /* pic = the 16:9 picture rect inside host, in host coordinates */
  function place(host, pic) {
    var e = st.el; if (!e) return;
    var ph = pic.h, pw = pic.w, u = Math.max(ph / 1080, Math.min(0.6, 0.36 * pw / 360));
    u = Math.min(u, pw * 0.42 / 360);
    var m = 40 * (ph / 1080);
    var x = pic.x + pw - m - 360 * u, y = pic.y + m;
    var hr = host.getBoundingClientRect();
    x = Math.max(4, Math.min(hr.width - 4 - 360 * u, x)); y = Math.max(4, y);
    e.style.fontSize = u.toFixed(4) + "px"; e.style.left = Math.round(x) + "px"; e.style.top = Math.round(y) + "px";
  }
  function url(u) { return !u ? "" : /^https?:/.test(u) ? u : base() + u; }
  function paint(p, t, end) {
    var e = st.el, lg = e.querySelector(".lg"), tl = e.querySelector(".tl"), src = url(p.logo || "logos/promo/raw07.png"), ts = url(p.to_logo || "");
    if (lg.getAttribute("src") !== src) lg.src = src;
    if (ts && tl.getAttribute("src") !== ts) tl.src = ts;
    tl.hidden = !ts;
    var live = t >= +p.at, h = p.head || "", a = live ? (p.now_pre || "ON NOW ON") : (p.pre || "NEXT ON"), b = p.to_num || "", cd = live ? (p.now || "") : fmt(+p.at - t);
    var k = [h, a, b, cd].join("|");
    if (st.txt !== k) { st.txt = k; e.querySelector(".h span").textContent = h; e.querySelector(".a").textContent = a; e.querySelector(".b").textContent = b; var c = e.querySelector(".cd"); c.firstChild.textContent = cd; c.hidden = !cd; }
    e.className = "cbpromo s-" + String(p.style || "raw07").replace(/[^a-z0-9]/gi, "") + (live ? " on" : "") + (TV ? "" : " tap");
    e.title = TV ? "" : "Watch " + (p.to_name || p.to || "");
  }
  function active(p, t, end) { if (!valid(p)) return false; var s = +p.start || 0, e = +p.end || end || 0; return t >= s && (!e || t < e); }

  /* ---------- Prism ---------- */
  function prism() {
    var X = W.P5;
    W.addEventListener("p5:prog", function (ev) { var d = ev.detail || {}; st.promo = d.mode === "play" && valid(d.promo) ? d.promo : null; st.end = +d.e || 0; st.chId = d.chId || ""; tick(); });
    W.addEventListener("p5:play", function (ev) { var d = ev.detail || {}; if (d.kind !== "live") { st.promo = null; hide(); } });
    W.addEventListener("p5:close", function () { st.promo = null; hide(); st.el = null; });
    function tick() {
      var P = X.player(); if (!P || !P.live || P.ext || P.slate || !st.promo || P.chId !== st.chId) return hide();
      var t = now(); if (!active(st.promo, t, st.end)) return hide();
      build(P.el); paint(st.promo, t, st.end);
      var pr = P.el.getBoundingClientRect(), vr = (P.v && P.v.getBoundingClientRect()) || pr, r = vr.width || pr.width, i = vr.height || pr.height;
      if (!r || !i) return hide();
      var a = Math.min(r, 16 * i / 9), o = 9 * a / 16;
      place(P.el, { x: vr.left - pr.left + (r - a) / 2, y: vr.top - pr.top + (i - o) / 2, w: a, h: o });
      if (st.el.hidden) st.el.hidden = false;
    }
    setInterval(tick, 250);
    W.addEventListener("resize", function () { setTimeout(tick, 60); });
    X.ovpromo = { tick: tick, state: function () { var e = st.el; return e ? { hidden: e.hidden, cls: e.className, tx: e.querySelector(".h").textContent + " / " + e.querySelector(".n").textContent, cd: e.querySelector(".cd").textContent, r: e.getBoundingClientRect(), promo: st.promo } : { promo: st.promo }; } };
  }

  /* ---------- classic ---------- */
  function classic() {
    function tick() {
      var C = W.CABLE; if (!C || !C.S || !C.CH || !C.Q) return hide();
      if (!C.S.started || C.S.vod || C.S.mode !== "tv") return hide();
      var tvx = D.getElementById("tv"); if (tvx && tvx.dataset.mode && tvx.dataset.mode !== "tv") return hide();
      var c = C.CH[C.S.ch], sc = D.getElementById("screen"); if (!c || !sc || sc.classList.contains("off")) return hide();
      var t = now(), o = null; try { o = C.Q(c, t); } catch (e) {}
      if (!o || o.ch !== c.id || !active(o.promo, t, o.end)) { st.promo = null; return hide(); }
      var sl = D.getElementById("ovslate"); if (sl && !sl.hidden && sl.offsetWidth) return hide();
      st.promo = o.promo; build(sc); paint(o.promo, t, o.end);
      var w = sc.clientWidth, h = sc.clientHeight; if (!w || !h) return hide();
      var a = Math.min(w, 16 * h / 9), oh = 9 * a / 16;
      place(sc, { x: (w - a) / 2, y: (h - oh) / 2, w: a, h: oh });
      /* the classic "Press OK for sound" / cast pills sit top right: keep the card just below them */
      var sr = sc.getBoundingClientRect(), er = st.el.getBoundingClientRect(), dy = 0;
      ["unmute", "castpill"].forEach(function (id) { var q = D.getElementById(id); if (!q || q.hidden || !q.offsetWidth) return; var r = q.getBoundingClientRect(); if (r.right > er.left && r.left < er.right && r.bottom > er.top - 2 && r.top < er.bottom) dy = Math.max(dy, r.bottom + 6 - er.top); });
      if (dy > 0) st.el.style.top = Math.round(er.top - sr.top + dy) + "px";
      if (st.el.hidden) st.el.hidden = false;
    }
    setInterval(tick, 250);
    W.__cbOvPromo = { tick: tick, state: function () { var e = st.el; return e ? { hidden: e.hidden, cls: e.className, tx: e.querySelector(".h").textContent + " / " + e.querySelector(".n").textContent, cd: e.querySelector(".cd").textContent, r: e.getBoundingClientRect() } : null; } };
  }

  if (W.P5 && W.P5.player) prism(); else classic();
})();
