/* SUPER SIZE ME snipe (2026-12-05, Chase): broadcast-style animated promo, upper-left of the picture, on TNN (ch 75) only.
   Phase 1 (until 6:30:00 PM ET): pops in ~3 s after tuning to TNN, then every 5 minutes; holds ~12 s, exits in reverse.
   Phase 2 (6:30:00-7:00:00 PM ET): stays on screen the whole time, animated, with a live STARTS IN mm:ss countdown to 7:00 PM ET.
   At 7:00:00 PM ET it exits and the promo is over. Assets: promo/ssm-head.webp + promo/ssm-title.webp (cut from Chase's poster), fonts/lilita-one.ttf.
   Placement: never over the TNN color bug (#bug.cb, lower-right) or the upper-right clock/viewer overlays; pointer-events:none; player only (not guide/OD previews).
   To reuse for another promo: change P below (ch id, epochs, assets, text). Test: fake window.__cableNow (see ssm_popup_test.py). */
(function () {
  var W = window, D = document;
  var P = { ch: "tnn", start: 0, phase2: 1796513400 /* 2026-12-05 18:30 ET */, end: 1796515200 /* 19:00 ET */,
    head: "promo/ssm-head.webp", title: "promo/ssm-title.webp", tag: "logos/tnn-w.png", when: "TONIGHT 7:00 PM ET",
    first: 3000, every: 300000, hold: 12000 };
  var css = "@font-face{font-family:SSMLil;src:url(fonts/lilita-one.ttf) format('truetype');font-display:block}"
    + "#ssm{position:absolute;z-index:4;top:max(6px,3%);left:max(6px,2.6%);width:30.5em;height:14em;pointer-events:none;font-size:12px;display:none;contain:layout style;font-family:SSMLil,'Arial Black',Impact,sans-serif;color:#fff}"
    + "#ssm.on{display:block}#ssm *{pointer-events:none}"
    /* panel: yellow under-strip + red panel, diagonal right edge, slide-wipe from the left inside a clipping box */
    + "#ssm .s-pw{position:absolute;left:0;bottom:0;width:30.5em;height:9.6em;overflow:hidden;filter:drop-shadow(0 .35em .9em rgba(0,0,0,.55))}"
    + "#ssm .s-y,#ssm .s-pn{position:absolute;left:0;top:0;bottom:0;will-change:transform;transform:translate3d(-105%,0,0)}"
    + "#ssm .s-y{width:30.5em;background:linear-gradient(180deg,#ffe24a,#ffb800);clip-path:polygon(0 0,100% 0,calc(100% - 2.6em) 100%,0 100%)}"
    + "#ssm .s-pn{width:29.6em;overflow:hidden;background:linear-gradient(170deg,#ec2027 0%,#c8101a 55%,#9e0a12 100%);clip-path:polygon(0 0,100% 0,calc(100% - 2.6em) 100%,0 100%)}"
    + "#ssm .s-sb{position:absolute;left:-14em;top:-21em;width:46em;height:46em;opacity:.22;background:repeating-conic-gradient(from 0deg at 50% 50%,#ffc61a 0deg 9deg,transparent 9deg 22.5deg);will-change:transform}"
    + "#ssm .s-hl{position:absolute;left:0;right:0;top:0;height:.28em;background:linear-gradient(90deg,#ffe24a,#ffb800 70%,rgba(255,184,0,0))}"
    + "#ssm .s-gl{position:absolute;top:-2em;bottom:-2em;left:0;width:4em;background:linear-gradient(90deg,transparent,rgba(255,255,255,.28),transparent);transform:translate3d(-6em,0,0) skewX(-18deg)}"
    /* head: pops up from behind the panel's bottom edge, then bobs */
    + "#ssm .s-hw{position:absolute;left:.3em;bottom:0;width:9.4em;height:14em;overflow:hidden}"
    + "#ssm .s-hd{position:absolute;left:0;bottom:0;width:100%;height:100%;transform:translate3d(0,105%,0);will-change:transform}"
    + "#ssm .s-hd img{position:absolute;left:.2em;bottom:-.1em;height:13.6em;width:auto;transform-origin:50% 90%;filter:drop-shadow(0 .2em .5em rgba(0,0,0,.45));will-change:transform}"
    /* title logo: slams in, shine sweep (masked to the logo), periodic pulse */
    + "#ssm .s-tt{position:absolute;left:10.2em;top:4.75em;width:17.6em;height:5.83em;opacity:0;transform:scale(2.3);transform-origin:45% 55%;will-change:transform,opacity}"
    + "#ssm .s-ti{position:absolute;inset:0;will-change:transform}"
    + "#ssm .s-ti img{width:100%;height:100%;display:block;filter:drop-shadow(0 .14em .12em rgba(60,0,0,.65))}"
    + "#ssm .s-sh{position:absolute;inset:0;overflow:hidden;-webkit-mask:url(promo/ssm-title.webp) center/100% 100% no-repeat;mask:url(promo/ssm-title.webp) center/100% 100% no-repeat}"
    + "#ssm .s-sh:before{content:'';position:absolute;top:-20%;bottom:-20%;left:0;width:30%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.85),transparent);transform:translate3d(-120%,0,0) skewX(-20deg)}"
    /* footer row */
    + "#ssm .s-ft{position:absolute;left:10.5em;bottom:.62em;height:2.15em;display:flex;align-items:center;gap:.45em;overflow:hidden;padding-right:.2em}"
    + "#ssm .s-fi{display:flex;align-items:center;gap:.45em;transform:translate3d(-110%,0,0);will-change:transform}"
    + "#ssm .s-wh{font-size:1.28em;line-height:1;letter-spacing:.02em;white-space:nowrap;text-shadow:0 .07em 0 #6b0006,0 0 .25em rgba(0,0,0,.35)}"
    + "#ssm .s-wh b{font-weight:400;color:#ffd21f}"
    + "#ssm .s-tg{display:flex;align-items:center;height:1.75em;padding:0 .42em;border-radius:.3em;background:#111;box-shadow:inset 0 0 0 .09em rgba(255,210,31,.9)}"
    + "#ssm .s-tg img{height:1.05em;width:auto;display:block}"
    + "#ssm .s-tg span{font-size:.95em;line-height:1;margin-left:.3em;color:#ffd21f}"
    + "#ssm .s-cd{display:none;align-items:center;height:2.05em;padding:0 .45em 0 .5em;border-radius:.3em;background:linear-gradient(180deg,#ffe75a,#ffbe00);color:#9e0a12;box-shadow:0 .12em 0 #7a0710,inset 0 -.12em 0 rgba(0,0,0,.12)}"
    + "#ssm .s-cl{font-size:.7em;line-height:1;letter-spacing:.06em;margin-right:.45em;white-space:nowrap;text-align:left}"
    + "#ssm .s-cn{display:flex;font-size:1.55em;line-height:1;color:#7a0710;font-variant-numeric:tabular-nums}"
    + "#ssm .s-cn i{font-style:normal;display:inline-block;width:.6em;text-align:center}#ssm .s-cn i.c{width:.3em}"
    + "#ssm.p2 .s-wh{display:none}#ssm.p2 .s-cd{display:flex}"
    /* entrance */
    + "#ssm.go .s-y{animation:ssmWipe .5s cubic-bezier(.2,.85,.25,1) forwards}"
    + "#ssm.go .s-pn{animation:ssmWipe .5s .08s cubic-bezier(.2,.85,.25,1) forwards}"
    + "#ssm.go .s-hd{animation:ssmPop .85s .38s cubic-bezier(.25,.9,.3,1.0) forwards}"
    + "#ssm.go .s-tt{animation:ssmSlam .55s .62s cubic-bezier(.2,.9,.3,1) forwards}"
    + "#ssm.go .s-sh:before{animation:ssmShine .9s 1.15s ease-out}"
    + "#ssm.go .s-fi{animation:ssmSlide .5s 1.05s cubic-bezier(.2,.85,.25,1) forwards}"
    + "#ssm.go .s-gl{animation:ssmGlint 1.1s .55s ease-out}"
    /* idle (after the entrance): continuous motion */
    + "#ssm.idle .s-hd img{animation:ssmBob 2.6s ease-in-out infinite}"
    + "#ssm.idle .s-ti{animation:ssmPulse 5s 1s ease-in-out infinite}"
    + "#ssm.idle .s-sh:before{animation:ssmShineLoop 5s 1s ease-out infinite}"
    + "#ssm.idle .s-sb{animation:ssmSpin 36s linear infinite}"
    + "#ssm.idle .s-gl{animation:ssmGlintLoop 7s 2s ease-in-out infinite}"
    + "#ssm.idle .s-tg{animation:ssmTag 5s 3.5s ease-in-out infinite}"
    + "#ssm.hot .s-cd{animation:ssmHot 1s ease-in-out infinite}"
    /* exit (reverse order) */
    + "#ssm.out .s-fi{animation:ssmSlideOut .3s ease-in forwards}"
    + "#ssm.out .s-tt{animation:ssmSlamOut .35s .1s ease-in forwards}"
    + "#ssm.out .s-hd{animation:ssmDrop .4s .15s cubic-bezier(.5,0,.8,.4) forwards}"
    + "#ssm.out .s-pn{animation:ssmWipeOut .38s .42s cubic-bezier(.6,0,.8,.3) forwards}"
    + "#ssm.out .s-y{animation:ssmWipeOut .38s .5s cubic-bezier(.6,0,.8,.3) forwards}"
    + "#ssm.out .s-hd img,#ssm.out .s-ti,#ssm.out .s-sh:before,#ssm.out .s-cd,#ssm.out .s-tg{animation:none}"
    + "@keyframes ssmWipe{from{transform:translate3d(-105%,0,0)}to{transform:translate3d(0,0,0)}}"
    + "@keyframes ssmWipeOut{from{transform:translate3d(0,0,0)}to{transform:translate3d(-105%,0,0)}}"
    + "@keyframes ssmPop{0%{transform:translate3d(0,105%,0)}55%{transform:translate3d(0,-7%,0)}75%{transform:translate3d(0,2.5%,0)}90%{transform:translate3d(0,-1%,0)}100%{transform:translate3d(0,0,0)}}"
    + "@keyframes ssmDrop{from{transform:translate3d(0,0,0)}20%{transform:translate3d(0,-4%,0)}to{transform:translate3d(0,108%,0)}}"
    + "@keyframes ssmSlam{0%{opacity:0;transform:scale(2.3)}45%{opacity:1;transform:scale(.9)}70%{transform:scale(1.05)}85%{transform:scale(.98)}100%{opacity:1;transform:scale(1)}}"
    + "@keyframes ssmSlamOut{from{opacity:1;transform:scale(1)}30%{transform:scale(1.06)}to{opacity:0;transform:scale(.4)}}"
    + "@keyframes ssmShine{from{transform:translate3d(-120%,0,0) skewX(-20deg)}to{transform:translate3d(420%,0,0) skewX(-20deg)}}"
    + "@keyframes ssmShineLoop{0%{transform:translate3d(-120%,0,0) skewX(-20deg)}22%,100%{transform:translate3d(420%,0,0) skewX(-20deg)}}"
    + "@keyframes ssmPulse{0%,100%{transform:scale(1)}8%{transform:scale(1.06)}16%{transform:scale(.99)}22%{transform:scale(1)}}"
    + "@keyframes ssmSlide{from{transform:translate3d(-110%,0,0)}to{transform:translate3d(0,0,0)}}"
    + "@keyframes ssmSlideOut{from{transform:translate3d(0,0,0)}to{transform:translate3d(-110%,0,0)}}"
    + "@keyframes ssmBob{0%,100%{transform:translate3d(0,0,0) rotate(0)}22%{transform:translate3d(0,-5%,0) rotate(-2.5deg)}40%{transform:translate3d(0,0,0) rotate(0)}52%{transform:translate3d(0,-2%,0) rotate(1.8deg)}64%{transform:translate3d(0,0,0) rotate(0)}80%{transform:translate3d(0,-1%,0) rotate(-.8deg)}}"
    + "@keyframes ssmSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}"
    + "@keyframes ssmGlint{from{transform:translate3d(-6em,0,0) skewX(-18deg)}to{transform:translate3d(36em,0,0) skewX(-18deg)}}"
    + "@keyframes ssmGlintLoop{0%{transform:translate3d(-6em,0,0) skewX(-18deg)}25%,100%{transform:translate3d(36em,0,0) skewX(-18deg)}}"
    + "@keyframes ssmTag{0%,100%{transform:scale(1)}6%{transform:scale(1.1)}12%{transform:scale(1)}}"
    + "@keyframes ssmHot{0%,100%{transform:scale(1);box-shadow:0 .12em 0 #7a0710,0 0 0 0 rgba(255,226,74,.9)}50%{transform:scale(1.1);box-shadow:0 .12em 0 #7a0710,0 0 0 .35em rgba(255,226,74,0)}}"
    + "@media (prefers-reduced-motion:reduce){#ssm *{animation-duration:.01s!important;animation-delay:0s!important;animation-iteration-count:1!important}}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  var el = null, on = false, mode = 0, next = 0, lastCh = null, hideT = 0, outT = 0, idleT = 0, leaving = false;
  function t() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function build() {
    var sc = D.getElementById("screen"); if (!sc) return null;
    el = D.createElement("div"); el.id = "ssm"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="s-pw"><div class="s-y"></div><div class="s-pn"><div class="s-sb"></div><div class="s-hl"></div><div class="s-gl"></div></div></div>'
      + '<div class="s-hw"><div class="s-hd"><img src="' + P.head + '" alt="" decoding="async"></div></div>'
      + '<div class="s-tt"><div class="s-ti"><img src="' + P.title + '" alt="Super Size Me" decoding="async"><div class="s-sh"></div></div></div>'
      + '<div class="s-ft"><div class="s-fi"><div class="s-wh"><b>TONIGHT</b> 7:00 PM ET</div>'
      + '<div class="s-cd"><div class="s-cl">STARTS<br>IN</div><div class="s-cn"></div></div>'
      + '<div class="s-tg"><img src="' + P.tag + '" alt="TNN"><span>75</span></div></div></div>';
    sc.appendChild(el); size(); return el;
  }
  function size() {
    var sc = D.getElementById("screen"); if (!sc || !el) return;
    var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9);
    el.style.fontSize = Math.max(4.6, Math.min(22, vw * 0.0085)).toFixed(2) + "px"; // ~26% of the picture width (min size on small phones)
  }
  function cd() {
    if (!el || mode !== 2) return;
    var r = Math.max(0, Math.ceil(P.end - t())), m = Math.floor(r / 60), s = r % 60, txt = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    var n = el.querySelector(".s-cn"); if (n.getAttribute("data-t") !== txt) { n.setAttribute("data-t", txt); n.innerHTML = txt.split("").map(function (c) { return c === ":" ? '<i class="c">:</i>' : "<i>" + c + "</i>"; }).join(""); }
    el.classList.toggle("hot", r <= 10 && r > 0);
  }
  function setMode(m) { mode = m; if (el) { el.classList.toggle("p2", m === 2); cd(); } }
  function phase() { var n = t(); return n >= P.end || n < P.start ? 0 : n >= P.phase2 ? 2 : 1; }
  function ok() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod || D.hidden) return false;
    if (C.S.mode !== "tv") return false; var tv = D.getElementById("tv"); if (tv && tv.dataset.mode && tv.dataset.mode !== "tv") return false; // full player only; never the home/guide/on-demand previews
    var c = C.CH[C.S.ch]; if (!c || c.id !== P.ch) return false;
    var sc = D.getElementById("screen"); if (!sc || sc.classList.contains("off")) return false;
    var b = D.getElementById("bug"); if (b && b.classList.contains("sp")) return false; // sports bug moved to the upper-left: keep that corner clear
    var tk = D.getElementById("cctk"); if (tk && !tk.hidden) return false; // another upper-left ticker owns the corner
    return true;
  }
  function clear() { clearTimeout(hideT); clearTimeout(outT); clearTimeout(idleT); }
  function stop() { clear(); on = false; leaving = false; if (el) el.classList.remove("on", "go", "idle", "out", "hot"); }
  function show(m) {
    if (!el && !build()) return; stop(); size(); setMode(m);
    el.classList.add("on"); void el.offsetWidth; el.classList.add("go"); on = true;
    idleT = setTimeout(function () { el.classList.add("idle"); }, 1800);
    if (m === 1) hideT = setTimeout(leave, P.hold);
  }
  function leave() { if (!el || !on || leaving) return; clear(); leaving = true; el.classList.remove("hot"); el.classList.add("out"); outT = setTimeout(stop, 980); }
  function tick() {
    var ph = phase(); if (ph === 0 && !on) { clearInterval(iv); return; } // 2026-12-05 perf: promo over -> its 250 ms timer stops
    var good = ok(), C = W.CABLE, ch = C && C.S && C.CH && C.CH[C.S.ch] ? C.CH[C.S.ch].id : null, now = Date.now();
    if (ch !== lastCh) { lastCh = ch; next = now + P.first; } // tuned (to TNN or away): first pop ~3 s later
    if (!good) { if (on) stop(); return; }
    if (ph === 0) { if (on && !leaving) leave(); return; } // 7:00:00 PM ET: final exit, promo over
    if (ph === 2) {
      if (!on || leaving) { if (mode !== 2 || !on) show(2); return; }
      if (mode !== 2) { clearTimeout(hideT); setMode(2); } // a phase-1 snipe on screen at 6:30 just stays and becomes the countdown
      cd(); return;
    }
    if (!on && now >= next) { next = now + P.every; show(1); }
  }
  var iv = setInterval(tick, 250);
  W.addEventListener("resize", size);
  W.__ssm = { show: show, leave: leave, P: P };
})();
