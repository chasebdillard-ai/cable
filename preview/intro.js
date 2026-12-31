/* Cable Prism ident ("CABLE is ABLE"), the web version of the Roku 5.0.1 intro (roku-src/tools/make_intro.py timeline).
   ~3 s: a light sweep, the Prism A draws in and slides into CABLE while C and B-L-E slide out from behind it, a glint
   crosses the word, CABLE settles left, a gradient "is" fades in, ABLE (CABLE's own letters) slides out to the right and
   the prism underline draws under it, then it fades into the app. Every letter is the logo's own outline (the "is" is
   Inter 600 converted to outlines), never typed text. Once per browser session; any tap / click / key skips it;
   reduced motion: no ident. Pure SVG + CSS. The app boots underneath in parallel (nothing waits on the ident). */
(function () {
  var W = window, D = document;
  try { if (W.sessionStorage.getItem("cable_ident") === "1") return; W.sessionStorage.setItem("cable_ident", "1"); } catch (e) {}
  if (/[?&](nointro|nopf)=1/.test(location.search)) return;
  if (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var P = {"C": "M83.8 2.8Q67.2 2.8 53.1 -2.5Q39 -7.8 28.7 -17.6Q18.4 -27.4 12.6 -40.7Q6.8 -54 6.8 -70Q6.8 -86 12.6 -99.3Q18.4 -112.6 28.7 -122.4Q39 -132.2 53.1 -137.5Q67.2 -142.8 83.8 -142.8Q103.2 -142.8 118.5 -136Q133.8 -129.2 144 -116.4L118.8 -93.6Q112 -101.6 103.9 -105.8Q95.8 -110 85.8 -110Q77.2 -110 70 -107.2Q62.8 -104.4 57.7 -99.1Q52.6 -93.8 49.7 -86.4Q46.8 -79 46.8 -70Q46.8 -61 49.7 -53.6Q52.6 -46.2 57.7 -40.9Q62.8 -35.6 70 -32.8Q77.2 -30 85.8 -30Q95.8 -30 103.9 -34.2Q112 -38.4 118.8 -46.4L144 -23.6Q133.8 -11 118.5 -4.1Q103.2 2.8 83.8 2.8Z", "B": "M322.8 0V-140H394.4Q422 -140 435.6 -129.9Q449.2 -119.8 449.2 -103.4Q449.2 -92.6 443.5 -84.5Q437.8 -76.4 427.5 -71.7Q417.2 -67 403 -67L407 -76.6Q421.8 -76.6 432.8 -72.1Q443.8 -67.6 449.9 -59.1Q456 -50.6 456 -38.4Q456 -20.2 441.3 -10.1Q426.6 0 398.4 0ZM362 -28.6H395.2Q405.4 -28.6 410.7 -32.1Q416 -35.6 416 -42.8Q416 -50 410.7 -53.5Q405.4 -57 395.2 -57H359.2V-84.4H389.2Q399.2 -84.4 404.2 -87.8Q409.2 -91.2 409.2 -98Q409.2 -104.8 404.2 -108.1Q399.2 -111.4 389.2 -111.4H362Z", "L": "M480.6 0V-140H520.2V-31.4H587V0Z", "E": "M606.6 0V-140H716.4V-109.4H645.8V-30.6H719V0ZM643 -56.2V-85.8H708V-56.2Z", "A": "M144.8 0L226.2 -140L307.6 0L251.43 0L226.2 -43.4L200.97 0Z", "is": "M767.8 -1.3V-62.5H782.0V-1.3ZM774.9 -71.2Q771.5 -71.2 769.0 -73.5Q766.6 -75.8 766.6 -79.0Q766.6 -82.3 769.0 -84.5Q771.5 -86.8 774.9 -86.8Q778.3 -86.8 780.8 -84.5Q783.2 -82.3 783.2 -79.0Q783.2 -75.8 780.8 -73.5Q778.3 -71.2 774.9 -71.2ZM820.3 0.0Q813.2 0.0 807.8 -2.0Q802.4 -4.1 798.9 -7.9Q795.4 -11.8 794.4 -17.4L807.7 -19.9Q809.0 -15.3 812.2 -13.1Q815.4 -10.9 820.6 -10.9Q825.8 -10.9 828.9 -13.0Q832.0 -15.1 832.0 -18.2Q832.0 -20.9 830.0 -22.6Q828.0 -24.3 823.8 -25.3L813.3 -27.5Q804.6 -29.4 800.4 -33.6Q796.1 -37.9 796.1 -44.7Q796.1 -50.4 799.2 -54.5Q802.3 -58.7 807.9 -61.0Q813.5 -63.3 820.8 -63.3Q827.8 -63.3 832.8 -61.3Q837.8 -59.3 840.9 -55.8Q844.0 -52.3 845.2 -47.5L832.5 -45.0Q831.4 -48.2 828.7 -50.4Q825.9 -52.7 821.0 -52.7Q816.4 -52.7 813.4 -50.7Q810.3 -48.7 810.3 -45.5Q810.3 -42.9 812.4 -41.1Q814.4 -39.3 819.0 -38.4L829.5 -36.2Q838.2 -34.3 842.4 -30.2Q846.6 -26.1 846.6 -19.6Q846.6 -13.8 843.3 -9.4Q839.9 -5.0 834.0 -2.5Q828.0 0.0 820.3 0.0Z"};
  var EO = "cubic-bezier(.33,1,.68,1)", IO = "cubic-bezier(.65,0,.35,1)";
  var css = "" +
    "#cbid{position:fixed;inset:0;z-index:2147483000;background:#0B0912;display:flex;align-items:center;justify-content:center;overflow:hidden;cursor:pointer;animation:cbid-out .38s ease-in-out 2.6s forwards}" +
    "#cbid svg{width:min(80vw,1500px);height:auto;overflow:visible}" +
    "#cbid .sw{position:absolute;top:-10%;left:0;width:32vw;height:120%;background:linear-gradient(100deg,transparent 0,rgba(255,236,244,0) 30%,rgba(255,236,244,.24) 50%,rgba(255,236,244,0) 70%,transparent);transform:translateX(-40vw) skewX(-8deg);opacity:0;animation:cbid-sw .72s " + IO + " .08s forwards}" +
    "#cbid .cab{transform:translateX(374.7px);animation:cbid-settle .42s " + IO + " 1.42s forwards}" +
    "#cbid .ag{transform-box:fill-box;transform-origin:50% 50%;opacity:0;transform:translateX(136.7px) scale(.82);animation:cbid-ain .5s " + EO + " .25s forwards,cbid-aslide .42s " + IO + " .72s forwards}" +
    "#cbid .aglow{opacity:0;animation:cbid-glow 1.5s ease-out .3s forwards}" +
    "#cbid .l{opacity:0}" +
    "#cbid .lc{transform:translateX(44px);animation:cbid-lin .38s " + EO + " .78s forwards}" +
    "#cbid .lb{transform:translateX(-52px);animation:cbid-lin .38s " + EO + " .8s forwards}" +
    "#cbid .ll{transform:translateX(-66px);animation:cbid-lin .38s " + EO + " .85s forwards}" +
    "#cbid .le{transform:translateX(-81px);animation:cbid-lin .38s " + EO + " .9s forwards}" +
    "#cbid .gl{transform:translateX(-160px);animation:cbid-gl .36s linear 1.14s forwards}" +
    "#cbid .is{opacity:0;transform:translateY(10px);animation:cbid-lin .34s " + EO + " 1.56s forwards}" +
    "#cbid .able2{opacity:0;animation:cbid-able2 .44s " + EO + " 1.74s forwards}" +
    "#cbid .ag2{opacity:0;animation:cbid-ag2 .5s ease-out 2s forwards}" +
    "#cbid .ul{transform-box:fill-box;transform-origin:0 50%;transform:scaleX(0);animation:cbid-ul .36s " + EO + " 2.1s forwards}" +
    "@keyframes cbid-sw{0%{opacity:0;transform:translateX(-40vw) skewX(-8deg)}30%,70%{opacity:1}100%{opacity:0;transform:translateX(110vw) skewX(-8deg)}}" +
    "@keyframes cbid-settle{to{transform:translateX(0)}}" +
    "@keyframes cbid-ain{to{opacity:1;transform:translateX(136.7px) scale(1)}}" +
    "@keyframes cbid-aslide{from{opacity:1;transform:translateX(136.7px)}to{opacity:1;transform:translateX(0)}}" +
    "@keyframes cbid-glow{0%{opacity:0}30%{opacity:1}80%{opacity:1}100%{opacity:.4}}" +
    "@keyframes cbid-lin{to{opacity:1;transform:none}}" +
    "@keyframes cbid-gl{to{transform:translateX(780px)}}" +
    "@keyframes cbid-able2{0%{opacity:0;transform:translateX(0)}35%{opacity:.55}100%{opacity:1;transform:translateX(749.4px)}}" +
    "@keyframes cbid-ag2{0%{opacity:0}40%{opacity:.8}100%{opacity:.45}}" +
    "@keyframes cbid-ul{to{transform:scaleX(1)}}" +
    "@keyframes cbid-out{to{opacity:0;visibility:hidden}}";
  var gr = '<linearGradient id="cbidA" gradientUnits="userSpaceOnUse" x1="144.8" y1="0" x2="307.6" y2="-140"><stop offset="0" stop-color="#FF8A3D"/><stop offset=".45" stop-color="#FF2E7E"/><stop offset="1" stop-color="#7B4DFF"/></linearGradient>' +
    '<linearGradient id="cbidH" x1="0" x2="1"><stop offset="0" stop-color="#FF8A3D"/><stop offset=".45" stop-color="#FF2E7E"/><stop offset="1" stop-color="#7B4DFF"/></linearGradient>' +
    '<linearGradient id="cbidG" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    '<filter id="cbidB" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>' +
    '<clipPath id="cbidC"><path d="' + P.C + P.B + P.L + P.E + P.A + '"/></clipPath>';
  var able = '<path d="' + P.A + '" fill="url(#cbidA)"/><path d="' + P.B + P.L + P.E + '" fill="#fff"/>';
  var svg = '<svg viewBox="-17.2 -175 1509.6 215" aria-hidden="true"><defs>' + gr + '</defs>' +
    '<g transform="translate(749.4 0)"><g class="ag2" filter="url(#cbidB)"><path d="' + P.A + P.B + P.L + P.E + '" fill="url(#cbidH)"/></g>' +
    '<rect class="ul" x="144.8" y="19.6" width="574.2" height="8.4" fill="url(#cbidH)"/></g>' +
    '<path class="is" d="' + P.is + '" fill="url(#cbidH)"/>' +
    '<g class="cab"><g class="able2">' + able + '</g>' +
    '<path class="l lc" d="' + P.C + '" fill="#fff"/><path class="l lb" d="' + P.B + '" fill="#fff"/>' +
    '<path class="l ll" d="' + P.L + '" fill="#fff"/><path class="l le" d="' + P.E + '" fill="#fff"/>' +
    '<g class="ag"><path class="aglow" d="' + P.A + '" fill="url(#cbidA)" filter="url(#cbidB)"/><path d="' + P.A + '" fill="url(#cbidA)"/></g>' +
    '<g clip-path="url(#cbidC)"><rect class="gl" x="0" y="-160" width="90" height="180" fill="url(#cbidG)"/></g></g></svg>';
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  var el = D.createElement("div"); el.id = "cbid"; el.setAttribute("role", "img"); el.setAttribute("aria-label", "Cable is Able");
  el.innerHTML = '<div class="sw"></div>' + svg;
  var done = false;
  function end() { if (done) return; done = true; D.removeEventListener("keydown", skip, true); if (el.parentNode) el.parentNode.removeChild(el); if (st.parentNode) st.parentNode.removeChild(st); }
  function skip(e) { if (done) return; if (e && e.type === "keydown") { e.preventDefault(); e.stopPropagation(); }
    el.style.animation = "none"; el.style.transition = "opacity .2s"; el.style.opacity = "0"; setTimeout(end, 220); }
  el.addEventListener("click", skip); el.addEventListener("touchstart", skip, { passive: true });
  D.addEventListener("keydown", skip, true);
  el.addEventListener("animationend", function (e) { if (e.target === el) end(); });
  setTimeout(end, 3400);
  if (D.body) D.body.appendChild(el); else D.addEventListener("DOMContentLoaded", function () { if (!done) D.body.appendChild(el); });
})();
