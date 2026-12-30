/* WWE AAA | LIVE corner bug (2026-12-05, Chase): small upper-left bug on Variety Television (ch 159 since the 2026-12-28 renumbering, was 122; was Skydance) ONLY while the live Lucha Libre AAA override airs
   (tonight's early cut-in 9:12-11:00 PM ET, and any later live AAA override whose resolved guide title starts "Lucha Libre AAA" with ov set).
   Official full-colour WWE logo + AAA logo (no box/plate) + red LIVE pill. CSS only, pointer-events none, full player only (not guide/home/OD previews).
   Hides on channel change, returns when the viewer comes back. Never on the MLW Late-Night Replay (its title is MLW, so it never matches).
   Respects html.lite (no shadows/animation) and the perf fix: one 1 s timer, DOM touched only on state change. Test: aaa_bug_test.py. */
(function () {
  var W = window, D = document, CH = "skydance";
  var FB = { start: 1796523120 /* 2026-12-05 21:12 ET */, end: 1796529600 /* 23:00 ET */ }; // fallback if the timeline hook is missing
  var css = "#aaabug{position:absolute;z-index:4;top:max(6px,4.5%);left:max(6px,3.2%);display:none;align-items:center;gap:.42em;height:2.6em;pointer-events:none;font-size:12px;contain:layout style}"
    + "#aaabug.on{display:flex;animation:aaabIn .5s ease-out both}"
    + "#aaabug img{height:100%;width:auto;display:block;filter:drop-shadow(0 0 .12em rgba(0,0,0,.55))}"
    + "#aaabug img.w{height:86%}"
    + "#aaabug i{width:1px;height:62%;background:rgba(255,255,255,.55);display:block}"
    + "#aaabug b{display:flex;align-items:center;gap:.32em;margin-left:.08em;padding:.18em .5em .16em .42em;border-radius:.3em;background:#e01020;color:#fff;font:800 .82em/1 var(--disp,system-ui),sans-serif;letter-spacing:.06em;box-shadow:0 0 .2em rgba(0,0,0,.35)}"
    + "#aaabug b:before{content:'';width:.46em;height:.46em;border-radius:50%;background:#fff;animation:aaabDot 1.6s ease-in-out infinite}"
    + "@keyframes aaabIn{from{opacity:0;transform:translateX(-.6em)}to{opacity:1;transform:none}}"
    + "@keyframes aaabDot{50%{opacity:.25}}"
    + "html.lite #aaabug.on,html.lite #aaabug b:before{animation:none}html.lite #aaabug img{filter:none}html.lite #aaabug b{box-shadow:none}"
    + "@media (prefers-reduced-motion:reduce){#aaabug.on,#aaabug b:before{animation:none}}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  var el = null, on = false;
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1000; }
  function build() {
    var sc = D.getElementById("screen"); if (!sc) return null;
    el = D.createElement("div"); el.id = "aaabug"; el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<img class="w" src="promo/aaa-wwe.webp" alt="WWE" decoding="async"><i></i><img src="promo/aaa-aaa.webp" alt="AAA" decoding="async"><b>LIVE</b>';
    sc.appendChild(el); size(); return el;
  }
  function size() {
    var sc = D.getElementById("screen"); if (!sc || !el) return;
    var w = sc.clientWidth, h = sc.clientHeight, vw = Math.min(w, h * 16 / 9);
    el.style.fontSize = Math.max(6, Math.min(20, vw * 0.0105)).toFixed(2) + "px"; // ~4.5% of picture height
  }
  function airing() {
    var t = now();
    if (W.__cableProgAt) { try { var p = W.__cableProgAt(CH, t); return !!(p && p.ov && /^lucha libre aaa/i.test(p.t || "")); } catch (e) {} }
    return t >= FB.start && t < FB.end;
  }
  function ok() {
    var C = W.CABLE; if (!C || !C.S || !C.S.started || C.S.vod || D.hidden) return false;
    if (C.S.mode !== "tv") return false; var tv = D.getElementById("tv"); if (tv && tv.dataset.mode && tv.dataset.mode !== "tv") return false;
    var c = C.CH && C.CH[C.S.ch]; if (!c || c.id !== CH) return false;
    var sc = D.getElementById("screen"); if (!sc || sc.classList.contains("off")) return false;
    var b = D.getElementById("bug"); if (b && b.classList.contains("sp")) return false; // a sports bug owns the upper-left
    var tk = D.getElementById("cctk"); if (tk && !tk.hidden) return false;
    return airing();
  }
  function set(v) {
    if (v === on) return; if (v && !el && !build()) return; on = v;
    if (el) { if (v) size(); el.classList.toggle("on", v); }
  }
  function tick() { set(ok()); }
  setInterval(tick, 1000); tick();
  W.addEventListener("resize", size);
  W.__aaabug = { tick: tick, airing: airing };
})();
