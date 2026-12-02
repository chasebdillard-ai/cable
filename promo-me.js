/* WWE Main Event countdown bug (2026-12-02 6:02 PM, Chase): small see-through moving graphic with talent, upper-right of the picture,
   on Spike TV (ch 176, id spike) only, from now until 8:00 PM ET Wed 2026-12-02 (Main Event start). Stays up (no pop-out); removed at 8 PM. */
(function () {
  var W = window, END = 1796259600, TAL = ["trick-williams", "rey-fenix", "kelani-jordan", "ethan-page"];
  var css = "@font-face{font-family:MEX;src:url(fonts/archivo-xc900.ttf) format('truetype');font-weight:900}@font-face{font-family:MET;src:url(fonts/archivo-700.ttf) format('truetype');font-weight:700}"
    + "#mebug{position:absolute;z-index:4;top:max(6px,3%);right:max(6px,2.6%);width:28em;height:8.4em;pointer-events:none;font-size:12px;color:#fff;display:none;opacity:.9}"
    + "#mebug.on{display:block;animation:meIn .7s cubic-bezier(.2,.8,.2,1) both}"
    + "#mebug .me-bx{position:absolute;inset:0;border-radius:.6em;overflow:hidden;background:linear-gradient(110deg,rgba(18,40,200,.42),rgba(8,10,30,.38) 50%,rgba(200,16,40,.42));-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);box-shadow:0 .3em 1.2em rgba(0,0,0,.35),inset 0 0 0 1px rgba(255,255,255,.18)}"
    + "#mebug .me-bx:before{content:'';position:absolute;left:0;right:0;bottom:0;height:.28em;background:linear-gradient(90deg,#1636ff,#ff1f3d);background-size:200% 100%;animation:meBar 3s linear infinite}"
    + "#mebug .me-bx:after{content:'';position:absolute;top:-50%;bottom:-50%;width:4em;left:-6em;background:linear-gradient(90deg,transparent,rgba(255,255,255,.28),transparent);transform:skewX(-20deg);animation:meSw 5s 1s ease-in-out infinite}"
    + "#mebug .me-gr{position:absolute;inset:0;background:repeating-linear-gradient(135deg,rgba(255,255,255,.04) 0 2px,transparent 2px 9px)}"
    + "#mebug .me-fx{position:absolute;left:.3em;bottom:.28em;width:9em;height:10.4em;overflow:hidden;border-radius:0 0 0 .6em}"
    + "#mebug .me-fx img{position:absolute;left:50%;bottom:0;height:9.6em;width:auto;max-width:none;transform:translate(-50%,1.2em);opacity:0;filter:drop-shadow(0 0 .4em rgba(0,0,0,.6));transition:opacity .7s ease,transform 4.2s ease-out}"
    + "#mebug .me-fx img.v{opacity:1;transform:translate(-50%,0)}"
    + "#mebug .me-tx{position:absolute;left:9.6em;right:.9em;top:.75em;bottom:.95em;display:flex;flex-direction:column;justify-content:space-between}"
    + "#mebug .me-lg{display:flex;align-items:center;gap:.55em}#mebug .me-lg img{height:3.3em;width:auto;filter:drop-shadow(0 .1em .3em rgba(0,0,0,.6));animation:mePu 2.4s ease-in-out infinite}"
    + "#mebug .me-pre{font:900 1em/1.05 MEX,Arial Black,sans-serif;letter-spacing:.06em;text-transform:uppercase}#mebug .me-pre b{display:block;color:#ffd84a;font-size:.85em;letter-spacing:.12em}"
    + "#mebug .me-ft{display:flex;align-items:center;gap:.5em}"
    + "#mebug .me-cd{font:900 2em/1 MEX,Arial Black,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.03em;text-shadow:0 .06em .25em rgba(0,0,0,.6)}"
    + "#mebug .me-pill{font:900 .8em/1 MEX,Arial Black,sans-serif;letter-spacing:.08em;background:#e3122e;padding:.35em .45em .3em;border-radius:.25em;white-space:nowrap}"
    + "#mebug .me-dot{display:inline-block;width:.5em;height:.5em;border-radius:50%;background:#fff;margin-right:.3em;vertical-align:.05em;animation:meBl 1.2s infinite}"
    + "@keyframes meIn{from{opacity:0;transform:translateX(2em)}to{opacity:.9;transform:none}}@keyframes meSw{0%{left:-6em}60%,100%{left:30em}}"
    + "@keyframes meBar{to{background-position:200% 0}}@keyframes mePu{50%{transform:scale(1.05)}}@keyframes meBl{50%{opacity:.25}}"
    + "@media (prefers-reduced-motion:reduce){#mebug *{animation:none!important;transition:none!important}}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  var el = null, ti = 0, rot = 0;
  function build() {
    var sc = document.getElementById("screen"); if (!sc) return null;
    el = document.createElement("div"); el.id = "mebug"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="me-bx"><div class="me-gr"></div></div><div class="me-fx">'
      + TAL.map(function (n) { return '<img src="promo/me-' + n + '.webp" alt="" decoding="async">'; }).join("") + '</div>'
      + '<div class="me-tx"><div class="me-lg"><img src="promo/me-logo.png" alt="WWE Main Event"><div class="me-pre"><b style="white-space:nowrap">Premieres tonight</b>8/7c on Spike</div></div>'
      + '<div class="me-ft"><span class="me-cd">--:--:--</span><span class="me-pill"><i class="me-dot"></i>LIVE</span></div></div>';
    sc.appendChild(el); return el;
  }
  function t() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function tick() {
    if (!el) return; var r = Math.max(0, Math.ceil(END - t())), h = Math.floor(r / 3600), m = Math.floor(r % 3600 / 60), s = r % 60, p = function (v) { return (v < 10 ? "0" : "") + v; };
    el.querySelector(".me-cd").textContent = h + ":" + p(m) + ":" + p(s);
  }
  function talent() { if (!el) return; var im = el.querySelectorAll(".me-fx img"); for (var i = 0; i < im.length; i++) im[i].classList.toggle("v", i === ti); ti = (ti + 1) % im.length; }
  function size() { var sc = document.getElementById("screen"); if (!sc || !el) return; var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9); el.style.fontSize = Math.max(7, Math.min(18, vw * 0.0095)).toFixed(1) + "px"; }
  function vis(id) { var e = document.getElementById(id); return e && !e.hidden && e.offsetParent !== null; }
  function ok() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.mode !== "tv" || C.S.vod) return false;
    if (t() >= END) return false; var c = C.CH[C.S.ch]; if (!c || c.id !== "spike") return false;
    if (vis("ovcd") || vis("ovpr")) return false; // another upper-right graphic owns the corner
    return true;
  }
  function off() { if (el && el.classList.contains("on")) { el.classList.remove("on"); clearInterval(rot); rot = 0; } }
  var loop = setInterval(function () {
    if (t() >= END) { off(); if (el) el.remove(); el = null; clearInterval(loop); return; }
    if (!ok()) { off(); return; }
    if (!el && !build()) return;
    if (!el.classList.contains("on")) { size(); el.classList.add("on"); talent(); rot = setInterval(talent, 4500); }
    tick();
  }, 1000);
  W.addEventListener("resize", size);
})();
