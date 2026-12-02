/* Power Slap 28 promo bug (2026-12-01, Chase): animated card, upper-left of the picture, pops up every 4-5 minutes, on TNN (ch 75) only since 2026-12-02 6:04 PM,
   until the show starts. Before 11 AM ET Thu 2026-12-03 it counts down; during the show it says LIVE NOW (and stays off TNN itself). */
(function () {
  var W = window, START = 1796313600, END = 1796326200, SHOW_MS = 13000;
  var css = "@font-face{font-family:PSX;src:url(fonts/archivo-xc900.ttf) format('truetype');font-weight:900}@font-face{font-family:PST;src:url(fonts/archivo-700.ttf) format('truetype');font-weight:700}"
    + "#ps28{position:absolute;z-index:4;top:max(6px,3%);left:max(6px,2.6%);width:33em;height:11em;pointer-events:none;font-size:12px;color:#fff;display:none}"
    + "#ps28.on{display:block}"
    + "#ps28 .ps-bx{position:absolute;inset:0;border-radius:.5em;overflow:hidden;background:linear-gradient(115deg,#06123a 0%,#0d2a7a 55%,#163fb0 100%);box-shadow:0 .4em 1.6em rgba(0,0,0,.55),inset 0 0 0 1px rgba(255,255,255,.14);clip-path:inset(0 100% 0 0);transform:translateX(-1.5em)}"
    + "#ps28 .ps-bx:before{content:'';position:absolute;left:0;top:0;bottom:0;width:.45em;background:#e3262b}"
    + "#ps28 .ps-bx:after{content:'';position:absolute;top:-50%;bottom:-50%;width:5em;left:-8em;background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent);transform:skewX(-20deg)}"
    + "#ps28 .ps-gr{position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.035) 0 2px,transparent 2px 9px)}"
    + "#ps28 .ps-fx{position:absolute;left:.7em;bottom:0;width:13.4em;height:10.6em}"
    + "#ps28 .ps-fx img{position:absolute;bottom:0;height:10em;width:auto;filter:drop-shadow(0 0 .5em rgba(0,0,0,.6));opacity:0}"
    + "#ps28 .ps-fx .ps-l{left:0;transform:translateY(2em)}#ps28 .ps-fx .ps-r{right:0;transform:translateY(2em)}"
    + "#ps28 .ps-vs{position:absolute;left:50%;bottom:3.4em;transform:translateX(-50%) scale(.2);font:900 1.6em/1 PSX,Arial Black,sans-serif;color:#fff;text-shadow:0 0 .3em #e3262b,0 .08em 0 #000;opacity:0;z-index:2}"
    + "#ps28 .ps-tx{position:absolute;left:14.6em;right:1em;top:1em;bottom:.9em;display:flex;flex-direction:column;justify-content:space-between}"
    + "#ps28 .ps-lg{display:flex;align-items:center;gap:.5em;opacity:0;transform:translateY(-.6em)}"
    + "#ps28 .ps-lg img{height:2.6em;width:auto}"
    + "#ps28 .ps-n{font:900 1.65em/1 PSX,Arial Black,sans-serif;background:#fff;color:#1747c9;padding:.12em .28em .1em;border-radius:.12em}"
    + "#ps28 .ps-mt{font:900 1.35em/1.05 PSX,Arial Black,sans-serif;letter-spacing:.02em;text-transform:uppercase;opacity:0;transform:translateX(1em)}#ps28 .ps-mt b{color:#ff5a5f}"
    + "#ps28 .ps-wh{font:700 .95em/1.2 PST,Arial,sans-serif;letter-spacing:.08em;color:#cfdcff;text-transform:uppercase;opacity:0;transform:translateX(1em)}"
    + "#ps28 .ps-ft{display:flex;align-items:center;gap:.5em;opacity:0;transform:translateY(.6em)}"
    + "#ps28 .ps-pill{font:900 .85em/1 PSX,Arial Black,sans-serif;letter-spacing:.08em;background:#e3262b;padding:.35em .5em .3em;border-radius:.25em;white-space:nowrap}"
    + "#ps28 .ps-cd{font:700 1em/1 PST,Arial,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.04em;white-space:nowrap}"
    + "#ps28 .ps-dot{display:inline-block;width:.55em;height:.55em;border-radius:50%;background:#fff;margin-right:.35em;vertical-align:.05em}"
    + "#ps28.go .ps-bx{animation:psIn .55s cubic-bezier(.2,.8,.2,1) forwards}#ps28.go .ps-bx:after{animation:psSw 1.1s .5s ease-out forwards}"
    + "#ps28.go .ps-fx .ps-l{animation:psUp .5s .45s cubic-bezier(.2,.8,.2,1) forwards}#ps28.go .ps-fx .ps-r{animation:psUp .5s .6s cubic-bezier(.2,.8,.2,1) forwards}"
    + "#ps28.go .ps-vs{animation:psVs .45s .95s cubic-bezier(.3,1.6,.5,1) forwards}"
    + "#ps28.go .ps-lg{animation:psFd .45s .55s ease-out forwards}#ps28.go .ps-mt{animation:psFd .45s .75s ease-out forwards}#ps28.go .ps-wh{animation:psFd .45s .9s ease-out forwards}#ps28.go .ps-ft{animation:psFd .45s 1.05s ease-out forwards}"
    + "#ps28.go .ps-pill .ps-dot{animation:psBl 1.2s 1.4s infinite}"
    + "#ps28.out{animation:psOut .5s ease-in forwards}"
    + "@keyframes psIn{to{clip-path:inset(0 0 0 0);transform:none}}@keyframes psSw{to{left:38em}}@keyframes psUp{to{opacity:1;transform:none}}"
    + "@keyframes psVs{to{opacity:1;transform:translateX(-50%) scale(1)}}@keyframes psFd{to{opacity:1;transform:none}}@keyframes psBl{50%{opacity:.25}}"
    + "@keyframes psOut{to{opacity:0;transform:translateX(-2em)}}"
    + "@media (prefers-reduced-motion:reduce){#ps28 *{animation-duration:.01s!important;animation-delay:0s!important}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var el = null, next = 0, hideT = 0, outT = 0, cdT = 0;
  function build() {
    var sc = document.getElementById("screen"); if (!sc) return null;
    el = document.createElement("div"); el.id = "ps28"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="ps-bx"><div class="ps-gr"></div></div><div class="ps-fx"><img class="ps-l" src="promo/singh.png" alt=""><img class="ps-r" src="promo/perez.png" alt=""><div class="ps-vs">VS</div></div>'
      + '<div class="ps-tx"><div class="ps-lg"><img src="promo/powerslap.svg" alt="Power Slap"><span class="ps-n">28</span></div>'
      + '<div class="ps-mt">Singh <b>vs</b> Perez</div><div class="ps-wh">Thu, Dec 3 \u00b7 11 AM ET</div>'
      + '<div class="ps-ft"><span class="ps-pill"><i class="ps-dot"></i><span class="ps-pl">LIVE &amp; FREE</span></span><span class="ps-cd"></span></div></div>';
    sc.appendChild(el); return el;
  }
  function t() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function cd() {
    if (!el) return; var n = t(), c = el.querySelector(".ps-cd"), pl = el.querySelector(".ps-pl");
    if (n >= START) { pl.textContent = "LIVE NOW"; c.textContent = "on TNN Ch 75"; return; }
    var r = Math.max(0, Math.ceil(START - n)), d = Math.floor(r / 86400), h = Math.floor(r % 86400 / 3600), m = Math.floor(r % 3600 / 60), s = r % 60, p = function (v) { return (v < 10 ? "0" : "") + v; };
    pl.textContent = "LIVE & FREE"; c.textContent = "TNN 75 \u00b7 " + (d ? d + "d " : "") + p(h) + ":" + p(m) + ":" + p(s);
  }
  function size() { var sc = document.getElementById("screen"); if (!sc || !el) return; var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9); el.style.fontSize = Math.max(7, Math.min(20, vw * 0.0105)).toFixed(1) + "px"; }
  function ok() {
    var C = W.CABLE, n = t(); if (!C || !C.S || !C.S.started || C.S.mode !== "tv" || C.S.vod || document.hidden) return false;
    if (n >= START) return false; var c = C.CH[C.S.ch]; if (!c || c.id !== "tnn") return false; // TNN only, until the show starts (Chase 2026-12-02 6:04 PM)
    var tk = document.getElementById("cctk"); if (tk && !tk.hidden) return false; // another upper-left ticker owns the corner
    return true;
  }
  function stop() { clearTimeout(hideT); clearTimeout(outT); clearInterval(cdT); if (el) { el.classList.remove("on", "go", "out"); } }
  function show() {
    if (!el && !build()) return; stop(); size(); cd();
    el.classList.add("on"); void el.offsetWidth; el.classList.add("go"); cdT = setInterval(cd, 1000);
    hideT = setTimeout(function () { el.classList.add("out"); outT = setTimeout(stop, 520); }, SHOW_MS);
  }
  function gap() { return (240 + Math.random() * 60) * 1000; } // every 4-5 minutes
  setInterval(function () {
    if (t() >= START) { stop(); return; }
    if (el && el.classList.contains("on") && !ok()) { stop(); return; }
    if (!ok()) return;
    var now = Date.now(); if (!next) next = now + 45000; // first pop 45 s after the TV turns on
    if (now >= next) { next = now + gap(); show(); }
  }, 1000);
  W.addEventListener("resize", size);
  W.__ps28 = { show: show };
})();
