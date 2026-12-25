/* Cable+ upper-left QR promo pop-up (2026-12-25, Chase).
   Shows on NBC (1), FOX (2), CBS (3), BET (14), and WGN America (4) every 30 minutes
   (on each :00 / :30 half-hour mark, plus once shortly after first tuning in within a
   30-min window) until 11:59 PM ET Dec 25, 2026 (1798261140). */
(function () {
  "use strict";
  var W = window, D = document;
  var END = 1798261140; // 2026-12-25 23:59:00 EST (2026-12-26T04:59:00Z)
  var STEP = 1800; // 30 minutes
  var SHOW_MS = 25000; // stays visible 25 s per pop-up
  var URL = "https://watch.cable-tv.workers.dev/join";
  var SHORT = "watch.cable-tv.workers.dev/join";
  var CHS = { nbc: 1, fox: 1, cbs: 1, bet: 1, wgnamerica: 1 };
  var LS_BKT = "cable_cp_ad_bkt";
  var SALE_END = 1798261200; // 2026-12-26T05:00:00Z = midnight ET: Christmas sale ($5.50 first month, perks.json card.promo)

  var css = "@font-face{font-family:CPX;src:url(fonts/archivo-xc900.ttf) format('truetype');font-weight:900}"
    + "@font-face{font-family:CPT;src:url(fonts/archivo-700.ttf) format('truetype');font-weight:700}"
    + "#cpad{position:absolute;z-index:4;top:max(8px,3%);left:max(8px,2.6%);width:29.5em;height:9.6em;pointer-events:none;font-size:12px;color:#fff;display:none;contain:layout style}"
    + "#cpad.on{display:block}"
    + "#cpad .cp-bx{position:absolute;inset:0;border-radius:.75em;overflow:hidden;display:flex;align-items:center;gap:.95em;padding:.75em .95em .75em .85em;text-decoration:none;color:#fff;background:linear-gradient(125deg,rgba(8,14,34,.94) 0%,rgba(16,32,82,.92) 56%,rgba(54,28,112,.92) 100%);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 .45em 1.8em rgba(0,0,0,.62),inset 0 0 0 1px rgba(164,196,255,.28);transform:translateX(-1.6em);opacity:0}"
    + "html:not(.tv) #cpad.on .cp-bx{pointer-events:auto}"
    + "#cpad .cp-bx:before{content:'';position:absolute;left:0;top:0;bottom:0;width:.36em;background:linear-gradient(180deg,#5ba8ff 0%,#3d6bff 50%,#8b5cf6 100%)}"
    + "#cpad .cp-bx:after{content:'';position:absolute;top:-50%;bottom:-50%;width:4.5em;left:-7em;background:linear-gradient(90deg,transparent,rgba(255,255,255,.22),transparent);transform:skewX(-20deg)}"
    + "#cpad .cp-qr{position:relative;flex:0 0 7.4em;width:7.4em;height:7.4em;background:#fff;border-radius:.48em;padding:.28em;box-shadow:0 .2em .9em rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.35);display:flex;align-items:center;justify-content:center}"
    + "#cpad .cp-qr canvas{width:100%;height:100%;display:block;image-rendering:pixelated;image-rendering:crisp-edges}"
    + "#cpad .cp-tx{position:relative;flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:space-between;padding:.1em 0}"
    + "#cpad .cp-top{display:flex;align-items:center;justify-content:space-between;gap:.5em}"
    + "#cpad .cp-lg{height:2.15em;width:auto;display:block;filter:drop-shadow(0 .1em .35em rgba(80,120,255,.45))}"
    + "#cpad .cp-pill{font:900 .66em/1 CPX,Arial Black,sans-serif;letter-spacing:.1em;text-transform:uppercase;background:linear-gradient(90deg,#2d66ff,#7c4dff);color:#fff;padding:.38em .55em .34em;border-radius:999px;white-space:nowrap;box-shadow:0 0 .8em rgba(90,120,255,.45)}"
    + "#cpad .cp-sub{font:700 .86em/1.15 CPT,Arial,sans-serif;color:#dbe7ff;letter-spacing:.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cpad .cp-tiers{display:flex;align-items:center;gap:.38em;flex-wrap:nowrap}"
    + "#cpad .cp-t{font:900 .86em/1 CPX,Arial Black,sans-serif;letter-spacing:.01em;background:rgba(255,255,255,.11);border:1px solid rgba(170,200,255,.28);border-radius:.38em;padding:.32em .46em .28em;white-space:nowrap;color:#fff}"
    + "#cpad .cp-t small{font:700 .78em/1 CPT,Arial,sans-serif;color:#bcd1ff;margin-left:.1em}"
    + "#cpad .cp-t.best{background:linear-gradient(90deg,rgba(56,118,255,.42),rgba(130,80,255,.42));border-color:rgba(162,194,255,.65);color:#fff}"
    + "#cpad .cp-url{font:700 .74em/1 CPT,Arial,sans-serif;color:#8cc2ff;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + "#cpad.go .cp-bx{animation:cpIn .5s cubic-bezier(.2,.8,.2,1) forwards}"
    + "#cpad.go .cp-bx:after{animation:cpSw 1.2s .55s ease-out forwards}"
    + "#cpad.out .cp-bx{animation:cpOut .45s ease-in forwards}"
    + "@keyframes cpIn{to{opacity:1;transform:none}}"
    + "@keyframes cpSw{to{left:34em}}"
    + "@keyframes cpOut{from{opacity:1;transform:none}to{opacity:0;transform:translateX(-1.8em)}}"
    + "@media (prefers-reduced-motion:reduce){#cpad *{animation-duration:.01s!important;animation-delay:0s!important}}";

  var st = D.createElement("style");
  st.textContent = css;
  D.head.appendChild(st);

  var el = null, hideT = 0, outT = 0, qrReady = false, armedAt = 0;

  function nowSec() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function bucketOf(sec) { return Math.floor(sec / STEP); }
  function readBkt() {
    try { return +(localStorage.getItem(LS_BKT) || 0); } catch (e) { return 0; }
  }
  function saveBkt(b) {
    try { localStorage.setItem(LS_BKT, String(b)); } catch (e) {}
  }

  function loadQR() {
    if (W.qrcode) return Promise.resolve();
    return new Promise(function (ok) {
      var s = D.createElement("script");
      s.src = "qrcode.js";
      s.onload = ok;
      s.onerror = ok;
      D.head.appendChild(s);
    });
  }

  function drawQR(cv, text) {
    if (!cv || !W.qrcode) return;
    try {
      var q = W.qrcode(0, "M");
      q.addData(text);
      q.make();
      var n = q.getModuleCount(), pad = 2, total = n + pad * 2;
      var s = Math.max(4, Math.floor(360 / total));
      cv.width = cv.height = total * s;
      var ctx = cv.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#081024";
      for (var r = 0; r < n; r++) {
        for (var c = 0; c < n; c++) {
          if (q.isDark(r, c)) ctx.fillRect((c + pad) * s, (r + pad) * s, s, s);
        }
      }
      qrReady = true;
    } catch (e) {}
  }

  function build() {
    var sc = D.getElementById("screen");
    if (!sc) return null;
    var sale = nowSec() < SALE_END;
    el = D.createElement("div");
    el.id = "cpad";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<a class="cp-bx" href="' + URL + '" target="_blank" rel="noopener" tabindex="-1">'
      + '<div class="cp-qr"><canvas aria-label="Cable+ QR code"></canvas></div>'
      + '<div class="cp-tx">'
      + '<div class="cp-top"><img class="cp-lg" src="cableplus-logo.png" alt="Cable+"><span class="cp-pill">Scan to Join</span></div>'
      + (sale ? '<div class="cp-sub">Christmas sale &middot; today only</div>' : '<div class="cp-sub">Lounge &middot; 6-View &middot; Rewind &amp; More</div>')
      + '<div class="cp-tiers">'
      + (sale ? '<span class="cp-t best">$5.50<small> 1st mo</small></span>' : '<span class="cp-t">$10<small>/mo</small></span>')
      + '<span class="cp-t">$25<small>/3mo</small></span>'
      + '<span class="cp-t' + (sale ? '' : ' best') + '">$65<small>/yr</small></span>'
      + '</div>'
      + '<div class="cp-url">' + SHORT + '</div>'
      + '</div></a>';
    sc.appendChild(el);
    loadQR().then(function () {
      if (el) drawQR(el.querySelector("canvas"), URL);
    });
    return el;
  }

  function size() {
    var sc = D.getElementById("screen");
    if (!sc || !el) return;
    var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9);
    el.style.fontSize = Math.max(7, Math.min(19, vw * 0.0102)).toFixed(1) + "px";
  }

  function ok() {
    var C = W.CABLE;
    if (!C || !C.S || !C.S.started || C.S.mode !== "tv" || C.S.vod || D.hidden) return false;
    if (nowSec() >= END) return false;
    var c = C.CH && C.CH[C.S.ch];
    if (!c || !CHS[c.id]) return false;
    var tk = D.getElementById("cctk");
    if (tk && !tk.hidden) return false; // another upper-left ticker owns the corner
    return true;
  }

  function stop() {
    clearTimeout(hideT);
    clearTimeout(outT);
    if (el) el.classList.remove("on", "go", "out");
  }

  function show() {
    if (!el && !build()) return;
    stop();
    size();
    if (!qrReady) {
      loadQR().then(function () {
        if (el) drawQR(el.querySelector("canvas"), URL);
      });
    }
    el.classList.add("on");
    void el.offsetWidth;
    el.classList.add("go");
    hideT = setTimeout(function () {
      if (!el) return;
      el.classList.add("out");
      outT = setTimeout(stop, 480);
    }, SHOW_MS);
  }

  var loop = setInterval(function () {
    var n = nowSec();
    if (n >= END) {
      stop();
      if (el) { el.remove(); el = null; }
      clearInterval(loop);
      return;
    }
    if (!ok()) {
      if (el && el.classList.contains("on")) stop();
      armedAt = 0;
      return;
    }
    var b = bucketOf(n);
    var last = readBkt();
    if (b === last) return; // already shown during this 30-min slot
    var inSlot = n % STEP;
    // Show at the start of every 30-min mark (:00 / :30), or 5 s after first landing in this slot.
    if (inSlot < 45) {
      saveBkt(b);
      show();
      return;
    }
    if (!armedAt) armedAt = Date.now();
    if (Date.now() - armedAt >= 5000) {
      saveBkt(b);
      show();
    }
  }, 1000);

  W.addEventListener("resize", size);
  W.__cpAd = { show: show, stop: stop };
})();
