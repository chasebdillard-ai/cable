/* Cable Prism ident ("Cable is Able"), web version of the Roku 5.0.1 intro (roku-src/tools/make_intro.py timeline).
   ~2.8 s: a light sweep, the Prism A draws in and slides into the word while C and B-L-E slide out from behind it,
   a glint crosses the wordmark, ABLE catches a glow and "Cable is Able" fades in beneath, then it fades into the app.
   Once per browser session; any tap / click / key skips it; reduced motion: no ident. Pure SVG + CSS, no images.
   The app boots underneath it in parallel (nothing waits on the ident). */
(function () {
  var W = window, D = document;
  try { if (W.sessionStorage.getItem("cable_ident") === "1") return; W.sessionStorage.setItem("cable_ident", "1"); } catch (e) {}
  if (/[?&](nointro|nopf)=1/.test(location.search)) return;
  if (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var P = {"C": "M83.8 2.8Q67.2 2.8 53.1 -2.5Q39 -7.8 28.7 -17.6Q18.4 -27.4 12.6 -40.7Q6.8 -54 6.8 -70Q6.8 -86 12.6 -99.3Q18.4 -112.6 28.7 -122.4Q39 -132.2 53.1 -137.5Q67.2 -142.8 83.8 -142.8Q103.2 -142.8 118.5 -136Q133.8 -129.2 144 -116.4L118.8 -93.6Q112 -101.6 103.9 -105.8Q95.8 -110 85.8 -110Q77.2 -110 70 -107.2Q62.8 -104.4 57.7 -99.1Q52.6 -93.8 49.7 -86.4Q46.8 -79 46.8 -70Q46.8 -61 49.7 -53.6Q52.6 -46.2 57.7 -40.9Q62.8 -35.6 70 -32.8Q77.2 -30 85.8 -30Q95.8 -30 103.9 -34.2Q112 -38.4 118.8 -46.4L144 -23.6Q133.8 -11 118.5 -4.1Q103.2 2.8 83.8 2.8Z", "B": "M322.8 0V-140H394.4Q422 -140 435.6 -129.9Q449.2 -119.8 449.2 -103.4Q449.2 -92.6 443.5 -84.5Q437.8 -76.4 427.5 -71.7Q417.2 -67 403 -67L407 -76.6Q421.8 -76.6 432.8 -72.1Q443.8 -67.6 449.9 -59.1Q456 -50.6 456 -38.4Q456 -20.2 441.3 -10.1Q426.6 0 398.4 0ZM362 -28.6H395.2Q405.4 -28.6 410.7 -32.1Q416 -35.6 416 -42.8Q416 -50 410.7 -53.5Q405.4 -57 395.2 -57H359.2V-84.4H389.2Q399.2 -84.4 404.2 -87.8Q409.2 -91.2 409.2 -98Q409.2 -104.8 404.2 -108.1Q399.2 -111.4 389.2 -111.4H362Z", "L": "M480.6 0V-140H520.2V-31.4H587V0Z", "E": "M606.6 0V-140H716.4V-109.4H645.8V-30.6H719V0ZM643 -56.2V-85.8H708V-56.2Z", "A": "M144.8 0L226.2 -140L307.6 0L251.43 0L226.2 -43.4L200.97 0Z"};
  var css = "" +
    "#cbid{position:fixed;inset:0;z-index:2147483000;background:#0B0912;display:flex;flex-direction:column;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;animation:cbid-out .42s ease-in-out 2.42s forwards}" +
    "#cbid svg{width:min(62vw,900px);height:auto;overflow:visible}" +
    "#cbid .sw{position:absolute;top:-10%;left:0;width:32vw;height:120%;background:linear-gradient(100deg,transparent 0,rgba(255,236,244,.0) 30%,rgba(255,236,244,.24) 50%,rgba(255,236,244,0) 70%,transparent);transform:translateX(-40vw) skewX(-8deg);opacity:0;animation:cbid-sw .85s cubic-bezier(.65,0,.35,1) .12s forwards}" +
    "#cbid .ag{transform-box:fill-box;transform-origin:50% 50%;opacity:0;transform:translateX(136.7px) scale(.82);animation:cbid-ain .6s cubic-bezier(.33,1,.68,1) .38s forwards,cbid-aslide .5s cubic-bezier(.65,0,.35,1) 1s forwards}" +
    "#cbid .aglow{opacity:0;animation:cbid-glow 1.6s ease-out .45s forwards}" +
    "#cbid .l{opacity:0}" +
    "#cbid .lc{transform:translateX(44px);animation:cbid-lin .42s cubic-bezier(.33,1,.68,1) 1.08s forwards}" +
    "#cbid .lb{transform:translateX(-52px);animation:cbid-lin .42s cubic-bezier(.33,1,.68,1) 1.1s forwards}" +
    "#cbid .ll{transform:translateX(-66px);animation:cbid-lin .42s cubic-bezier(.33,1,.68,1) 1.16s forwards}" +
    "#cbid .le{transform:translateX(-81px);animation:cbid-lin .42s cubic-bezier(.33,1,.68,1) 1.22s forwards}" +
    "#cbid .gl{transform:translateX(-160px);animation:cbid-gl .42s linear 1.6s forwards}" +
    "#cbid .able{opacity:0;animation:cbid-able .5s ease-out 1.86s forwards}" +
    "#cbid .tag{margin-top:clamp(18px,3.4vw,44px);font:600 clamp(15px,2.3vw,30px)/1.2 Inter,system-ui,sans-serif;letter-spacing:.06em;color:#CFC8DE;opacity:0;transform:translateY(10px);animation:cbid-tag .42s cubic-bezier(.33,1,.68,1) 1.98s forwards}" +
    "@keyframes cbid-sw{0%{opacity:0;transform:translateX(-40vw) skewX(-8deg)}30%,70%{opacity:1}100%{opacity:0;transform:translateX(110vw) skewX(-8deg)}}" +
    "@keyframes cbid-ain{to{opacity:1;transform:translateX(136.7px) scale(1)}}" +
    "@keyframes cbid-aslide{from{opacity:1;transform:translateX(136.7px)}to{opacity:1;transform:translateX(0)}}" +
    "@keyframes cbid-glow{0%{opacity:0}35%{opacity:1}88%{opacity:1}100%{opacity:.45}}" +
    "@keyframes cbid-lin{to{opacity:1;transform:translateX(0)}}" +
    "@keyframes cbid-gl{to{transform:translateX(780px)}}" +
    "@keyframes cbid-able{0%{opacity:0}45%{opacity:1}100%{opacity:.6}}" +
    "@keyframes cbid-tag{to{opacity:1;transform:none}}" +
    "@keyframes cbid-out{to{opacity:0;visibility:hidden}}";
  var gr = '<linearGradient id="cbidA" gradientUnits="userSpaceOnUse" x1="144.8" y1="0" x2="307.6" y2="-140"><stop offset="0" stop-color="#FF8A3D"/><stop offset=".45" stop-color="#FF2E7E"/><stop offset="1" stop-color="#7B4DFF"/></linearGradient>' +
    '<linearGradient id="cbidW" gradientUnits="userSpaceOnUse" x1="140" y1="0" x2="720" y2="0"><stop offset="0" stop-color="#FF8A3D"/><stop offset=".3" stop-color="#FF2E7E"/><stop offset="1" stop-color="#7B4DFF"/></linearGradient>' +
    '<linearGradient id="cbidG" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    '<filter id="cbidB" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>' +
    '<clipPath id="cbidC"><path d="' + P.C + P.B + P.L + P.E + P.A + '"/></clipPath>';
  var svg = '<svg viewBox="-20 -170 760 200" aria-hidden="true"><defs>' + gr + '</defs>' +
    '<g class="able" filter="url(#cbidB)"><path d="' + P.A + P.B + P.L + P.E + '" fill="url(#cbidW)"/></g>' +
    '<path class="l lc" d="' + P.C + '" fill="#fff"/><path class="l lb" d="' + P.B + '" fill="#fff"/>' +
    '<path class="l ll" d="' + P.L + '" fill="#fff"/><path class="l le" d="' + P.E + '" fill="#fff"/>' +
    '<g class="ag"><path class="aglow" d="' + P.A + '" fill="url(#cbidA)" filter="url(#cbidB)"/><path d="' + P.A + '" fill="url(#cbidA)"/></g>' +
    '<g clip-path="url(#cbidC)"><rect class="gl" x="0" y="-160" width="90" height="180" fill="url(#cbidG)"/></g></svg>';
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  var el = D.createElement("div"); el.id = "cbid"; el.setAttribute("role", "presentation");
  el.innerHTML = '<div class="sw"></div>' + svg + '<div class="tag">Cable is Able</div>';
  var done = false;
  function end() { if (done) return; done = true; D.removeEventListener("keydown", skip, true); if (el.parentNode) el.parentNode.removeChild(el); if (st.parentNode) st.parentNode.removeChild(st); }
  function skip(e) { if (done) return; if (e && e.type === "keydown") { e.preventDefault(); e.stopPropagation(); }
    el.style.animation = "none"; el.style.transition = "opacity .2s"; el.style.opacity = "0"; setTimeout(end, 220); }
  el.addEventListener("click", skip); el.addEventListener("touchstart", skip, { passive: true });
  D.addEventListener("keydown", skip, true);
  el.addEventListener("animationend", function (e) { if (e.target === el) end(); });
  setTimeout(end, 3300);
  if (D.body) D.body.appendChild(el); else D.addEventListener("DOMContentLoaded", function () { if (!done) D.body.appendChild(el); });
})();
