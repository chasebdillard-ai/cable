/* DONATE button (added 2026-11-19 for Chase; Cable copy switched 2026-12-12 to Cash App $cableOfficial + Venmo @OfficialCable, opens a chooser modal everywhere).
   Shared by WrestleWorld+, WatchCOMBAT+, Dis-Toon-elodeon, Cable and the TV Apps page. Canonical source: /workspace/work/donate/donate.src.js
   (python3 /workspace/work/donate/mk.py writes donate.js with the QR inlined and copies it into each site's source folder).
   - Any element with class "hkd-btn" (an <a href=cash.app> target=_blank) is a DONATE button. Phones/desktop: opens Cash App in a new tab.
   - TV (TV app bridge, TV browser UA, html.tv, ?tv=1): opens a modal with a QR code + the cashtag instead (TVs can't pay); OK/Back/Esc closes.
   - HKDonate.button(cls) returns the button HTML; HKDonate.go() = tap action; HKDonate.open()/close() = the modal. */
(function () {
  "use strict";
  var W = window, D = document;
  if (W.HKDonate) return;
  var URL = "https://cash.app/$cableOfficial", TAG = "$cableOfficial", VURL = "https://venmo.com/u/OfficialCable", VTAG = "@OfficialCable";
  var QR = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 33 33' shape-rendering='crispEdges'><path fill='#fff' d='M0 0h33v33h-33z'/><path fill='#000' d='M2 2h7v1h-7zM10 2h1v1h-1zM14 2h3v1h-3zM18 2h1v1h-1zM20 2h1v1h-1zM24 2h7v1h-7zM2 3h1v1h-1zM8 3h1v1h-1zM11 3h1v1h-1zM13 3h5v1h-5zM21 3h2v1h-2zM24 3h1v1h-1zM30 3h1v1h-1zM2 4h1v1h-1zM4 4h3v1h-3zM8 4h1v1h-1zM11 4h1v1h-1zM13 4h1v1h-1zM16 4h1v1h-1zM19 4h2v1h-2zM22 4h1v1h-1zM24 4h1v1h-1zM26 4h3v1h-3zM30 4h1v1h-1zM2 5h1v1h-1zM4 5h3v1h-3zM8 5h1v1h-1zM10 5h1v1h-1zM12 5h1v1h-1zM19 5h3v1h-3zM24 5h1v1h-1zM26 5h3v1h-3zM30 5h1v1h-1zM2 6h1v1h-1zM4 6h3v1h-3zM8 6h1v1h-1zM10 6h4v1h-4zM19 6h2v1h-2zM24 6h1v1h-1zM26 6h3v1h-3zM30 6h1v1h-1zM2 7h1v1h-1zM8 7h1v1h-1zM10 7h4v1h-4zM18 7h2v1h-2zM21 7h2v1h-2zM24 7h1v1h-1zM30 7h1v1h-1zM2 8h7v1h-7zM10 8h1v1h-1zM12 8h1v1h-1zM14 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM20 8h1v1h-1zM22 8h1v1h-1zM24 8h7v1h-7zM10 9h2v1h-2zM13 9h1v1h-1zM15 9h1v1h-1zM17 9h5v1h-5zM2 10h1v1h-1zM6 10h1v1h-1zM8 10h6v1h-6zM15 10h1v1h-1zM19 10h1v1h-1zM21 10h7v1h-7zM30 10h1v1h-1zM3 11h2v1h-2zM11 11h1v1h-1zM15 11h2v1h-2zM18 11h1v1h-1zM20 11h1v1h-1zM24 11h1v1h-1zM26 11h5v1h-5zM2 12h3v1h-3zM6 12h1v1h-1zM8 12h1v1h-1zM12 12h3v1h-3zM18 12h1v1h-1zM20 12h1v1h-1zM22 12h1v1h-1zM25 12h1v1h-1zM30 12h1v1h-1zM2 13h1v1h-1zM6 13h1v1h-1zM10 13h1v1h-1zM12 13h1v1h-1zM16 13h1v1h-1zM19 13h1v1h-1zM23 13h1v1h-1zM25 13h3v1h-3zM29 13h2v1h-2zM2 14h4v1h-4zM7 14h2v1h-2zM11 14h1v1h-1zM15 14h5v1h-5zM21 14h3v1h-3zM29 14h1v1h-1zM5 15h1v1h-1zM7 15h1v1h-1zM9 15h2v1h-2zM12 15h3v1h-3zM20 15h1v1h-1zM24 15h7v1h-7zM3 16h2v1h-2zM6 16h4v1h-4zM11 16h2v1h-2zM15 16h3v1h-3zM20 16h1v1h-1zM22 16h3v1h-3zM26 16h3v1h-3zM30 16h1v1h-1zM2 17h3v1h-3zM6 17h2v1h-2zM10 17h2v1h-2zM15 17h1v1h-1zM17 17h3v1h-3zM21 17h1v1h-1zM24 17h2v1h-2zM29 17h2v1h-2zM5 18h1v1h-1zM8 18h2v1h-2zM13 18h3v1h-3zM19 18h1v1h-1zM21 18h3v1h-3zM25 18h1v1h-1zM29 18h1v1h-1zM2 19h1v1h-1zM5 19h3v1h-3zM9 19h1v1h-1zM13 19h1v1h-1zM15 19h2v1h-2zM18 19h3v1h-3zM23 19h5v1h-5zM29 19h2v1h-2zM5 20h1v1h-1zM8 20h1v1h-1zM10 20h5v1h-5zM18 20h2v1h-2zM23 20h2v1h-2zM28 20h1v1h-1zM30 20h1v1h-1zM4 21h1v1h-1zM7 21h1v1h-1zM10 21h2v1h-2zM13 21h2v1h-2zM16 21h1v1h-1zM19 21h2v1h-2zM22 21h4v1h-4zM29 21h2v1h-2zM2 22h2v1h-2zM6 22h5v1h-5zM12 22h6v1h-6zM19 22h1v1h-1zM21 22h7v1h-7zM30 22h1v1h-1zM10 23h1v1h-1zM13 23h2v1h-2zM20 23h3v1h-3zM26 23h1v1h-1zM30 23h1v1h-1zM2 24h7v1h-7zM10 24h2v1h-2zM14 24h5v1h-5zM21 24h2v1h-2zM24 24h1v1h-1zM26 24h3v1h-3zM30 24h1v1h-1zM2 25h1v1h-1zM8 25h1v1h-1zM12 25h4v1h-4zM17 25h1v1h-1zM19 25h2v1h-2zM22 25h1v1h-1zM26 25h1v1h-1zM2 26h1v1h-1zM4 26h3v1h-3zM8 26h1v1h-1zM10 26h2v1h-2zM13 26h3v1h-3zM17 26h1v1h-1zM19 26h1v1h-1zM21 26h7v1h-7zM29 26h2v1h-2zM2 27h1v1h-1zM4 27h3v1h-3zM8 27h1v1h-1zM14 27h7v1h-7zM23 27h1v1h-1zM29 27h1v1h-1zM2 28h1v1h-1zM4 28h3v1h-3zM8 28h1v1h-1zM11 28h1v1h-1zM13 28h1v1h-1zM15 28h1v1h-1zM17 28h1v1h-1zM19 28h1v1h-1zM21 28h2v1h-2zM27 28h4v1h-4zM2 29h1v1h-1zM8 29h1v1h-1zM12 29h1v1h-1zM15 29h6v1h-6zM22 29h3v1h-3zM26 29h2v1h-2zM29 29h2v1h-2zM2 30h7v1h-7zM10 30h2v1h-2zM14 30h2v1h-2zM19 30h1v1h-1zM21 30h2v1h-2zM26 30h2v1h-2zM29 30h1v1h-1z'/></svg>", VQR = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 33 33' shape-rendering='crispEdges'><path fill='#fff' d='M0 0h33v33h-33z'/><path fill='#000' d='M2 2h7v1h-7zM11 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM20 2h2v1h-2zM24 2h7v1h-7zM2 3h1v1h-1zM8 3h1v1h-1zM11 3h1v1h-1zM13 3h1v1h-1zM18 3h1v1h-1zM20 3h1v1h-1zM24 3h1v1h-1zM30 3h1v1h-1zM2 4h1v1h-1zM4 4h3v1h-3zM8 4h1v1h-1zM11 4h1v1h-1zM14 4h1v1h-1zM16 4h2v1h-2zM19 4h4v1h-4zM24 4h1v1h-1zM26 4h3v1h-3zM30 4h1v1h-1zM2 5h1v1h-1zM4 5h3v1h-3zM8 5h1v1h-1zM13 5h3v1h-3zM18 5h1v1h-1zM20 5h2v1h-2zM24 5h1v1h-1zM26 5h3v1h-3zM30 5h1v1h-1zM2 6h1v1h-1zM4 6h3v1h-3zM8 6h1v1h-1zM11 6h1v1h-1zM19 6h2v1h-2zM24 6h1v1h-1zM26 6h3v1h-3zM30 6h1v1h-1zM2 7h1v1h-1zM8 7h1v1h-1zM10 7h1v1h-1zM12 7h3v1h-3zM17 7h2v1h-2zM21 7h1v1h-1zM24 7h1v1h-1zM30 7h1v1h-1zM2 8h7v1h-7zM10 8h1v1h-1zM12 8h1v1h-1zM14 8h1v1h-1zM16 8h1v1h-1zM18 8h1v1h-1zM20 8h1v1h-1zM22 8h1v1h-1zM24 8h7v1h-7zM11 9h1v1h-1zM13 9h1v1h-1zM15 9h1v1h-1zM17 9h6v1h-6zM2 10h1v1h-1zM5 10h1v1h-1zM7 10h2v1h-2zM10 10h1v1h-1zM13 10h2v1h-2zM16 10h1v1h-1zM18 10h1v1h-1zM21 10h1v1h-1zM23 10h1v1h-1zM25 10h1v1h-1zM2 11h3v1h-3zM7 11h1v1h-1zM9 11h1v1h-1zM12 11h1v1h-1zM15 11h1v1h-1zM17 11h3v1h-3zM21 11h4v1h-4zM27 11h1v1h-1zM30 11h1v1h-1zM2 12h3v1h-3zM6 12h1v1h-1zM8 12h1v1h-1zM11 12h1v1h-1zM13 12h1v1h-1zM15 12h3v1h-3zM19 12h3v1h-3zM23 12h7v1h-7zM2 13h1v1h-1zM7 13h1v1h-1zM10 13h1v1h-1zM12 13h2v1h-2zM15 13h1v1h-1zM18 13h1v1h-1zM20 13h1v1h-1zM24 13h3v1h-3zM28 13h2v1h-2zM2 14h4v1h-4zM7 14h6v1h-6zM16 14h4v1h-4zM21 14h2v1h-2zM24 14h1v1h-1zM27 14h1v1h-1zM29 14h2v1h-2zM3 15h1v1h-1zM6 15h2v1h-2zM9 15h1v1h-1zM12 15h2v1h-2zM15 15h4v1h-4zM21 15h1v1h-1zM23 15h1v1h-1zM5 16h1v1h-1zM8 16h2v1h-2zM11 16h1v1h-1zM13 16h4v1h-4zM19 16h2v1h-2zM22 16h2v1h-2zM25 16h1v1h-1zM27 16h4v1h-4zM5 17h1v1h-1zM7 17h1v1h-1zM14 17h1v1h-1zM17 17h8v1h-8zM26 17h2v1h-2zM29 17h1v1h-1zM3 18h1v1h-1zM5 18h1v1h-1zM8 18h5v1h-5zM14 18h2v1h-2zM19 18h1v1h-1zM21 18h1v1h-1zM23 18h1v1h-1zM29 18h1v1h-1zM3 19h1v1h-1zM5 19h1v1h-1zM7 19h1v1h-1zM9 19h1v1h-1zM11 19h3v1h-3zM15 19h2v1h-2zM18 19h1v1h-1zM23 19h3v1h-3zM27 19h1v1h-1zM30 19h1v1h-1zM2 20h1v1h-1zM4 20h2v1h-2zM8 20h2v1h-2zM14 20h1v1h-1zM16 20h1v1h-1zM18 20h1v1h-1zM20 20h1v1h-1zM24 20h3v1h-3zM29 20h2v1h-2zM4 21h1v1h-1zM7 21h1v1h-1zM9 21h1v1h-1zM12 21h3v1h-3zM16 21h2v1h-2zM19 21h4v1h-4zM29 21h2v1h-2zM2 22h1v1h-1zM6 22h3v1h-3zM11 22h1v1h-1zM14 22h1v1h-1zM17 22h2v1h-2zM21 22h6v1h-6zM28 22h1v1h-1zM10 23h2v1h-2zM13 23h2v1h-2zM16 23h1v1h-1zM18 23h1v1h-1zM21 23h2v1h-2zM26 23h1v1h-1zM28 23h3v1h-3zM2 24h7v1h-7zM11 24h3v1h-3zM22 24h1v1h-1zM24 24h1v1h-1zM26 24h1v1h-1zM29 24h1v1h-1zM2 25h1v1h-1zM8 25h1v1h-1zM10 25h1v1h-1zM12 25h3v1h-3zM16 25h1v1h-1zM21 25h2v1h-2zM26 25h3v1h-3zM2 26h1v1h-1zM4 26h3v1h-3zM8 26h1v1h-1zM11 26h3v1h-3zM18 26h1v1h-1zM22 26h5v1h-5zM30 26h1v1h-1zM2 27h1v1h-1zM4 27h3v1h-3zM8 27h1v1h-1zM10 27h1v1h-1zM12 27h1v1h-1zM14 27h2v1h-2zM19 27h1v1h-1zM21 27h1v1h-1zM24 27h6v1h-6zM2 28h1v1h-1zM4 28h3v1h-3zM8 28h1v1h-1zM11 28h3v1h-3zM16 28h1v1h-1zM20 28h3v1h-3zM26 28h3v1h-3zM30 28h1v1h-1zM2 29h1v1h-1zM8 29h1v1h-1zM12 29h1v1h-1zM14 29h1v1h-1zM16 29h2v1h-2zM19 29h4v1h-4zM24 29h3v1h-3zM29 29h1v1h-1zM2 30h7v1h-7zM10 30h2v1h-2zM13 30h1v1h-1zM15 30h1v1h-1zM19 30h1v1h-1zM22 30h5v1h-5zM29 30h1v1h-1z'/></svg>";
  var UA = navigator.userAgent || "";
  function isTV() {
    return !!W.TVNative || /[?&]tv=1/.test(location.search) || D.documentElement.classList.contains("tv") ||
      /SMART-TV|SmartTV|Tizen|Web0S|webOS|NetCast|AFT[A-Z]|BRAVIA|GoogleTV|Google TV|Android TV|AndroidTV|CrKey|HbbTV|Roku|AppleTV|Large Screen/i.test(UA);
  }
  var css = "" +
    ".hkd-btn{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;box-sizing:border-box;min-height:36px;padding:5px 14px;" +
    "border-radius:999px;background:linear-gradient(180deg,#1fdb5f,#00b13a);color:#fff!important;text-decoration:none!important;border:2px solid rgba(255,255,255,.85);" +
    "font:800 13px/1.05 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;letter-spacing:.08em;white-space:nowrap;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.35);" +
    "-webkit-tap-highlight-color:transparent;flex:0 0 auto;vertical-align:middle;text-transform:none;max-width:100%;text-align:center}" +
    ".hkd-btn .hkd-l{display:flex;align-items:center;gap:6px;font-weight:900;letter-spacing:.12em}" +
    ".hkd-btn .hkd-ic{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;background:#fff;color:#00b13a;font:900 12px/1 system-ui,Arial,sans-serif;letter-spacing:0}" +
    ".hkd-btn .hkd-s{font:600 9.5px/1.15 system-ui,-apple-system,Arial,sans-serif;letter-spacing:.01em;opacity:.95;white-space:normal}" +
    ".hkd-btn:hover{filter:brightness(1.08)}" +
    ".hkd-btn:focus,.hkd-btn.focus,.hkd-btn.sel,.hkd-btn.tvfocus,.hkd-btn.tvnav-focus{outline:3px solid #ffd400!important;outline-offset:2px;filter:brightness(1.12)}" +
    ".hkd-btn.hkd-sm{min-height:30px;padding:4px 11px}.hkd-btn.hkd-sm .hkd-s{display:none}" +
    ".hkd-btn.hkd-lg{min-height:50px;padding:7px 22px;font-size:17px}.hkd-btn.hkd-lg .hkd-s{font-size:11.5px}.hkd-btn.hkd-lg .hkd-ic{width:20px;height:20px;font-size:15px}" +
    "html.tv a.hkd-btn[target],html.tv .hkd-btn{display:inline-flex!important}" +
    ".hkd-m{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.78);padding:16px;box-sizing:border-box;" +
    "font-family:system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif}" +
    ".hkd-m[hidden]{display:none!important}" +
    ".hkd-box{background:#fff;color:#111;border-radius:20px;padding:22px 26px 20px;max-width:min(92vw,560px);max-height:94vh;overflow:auto;box-sizing:border-box;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6)}" +
    ".hkd-box h2{margin:0 0 4px;font:900 clamp(20px,3.4vmin,34px)/1.1 system-ui,Arial,sans-serif;letter-spacing:.1em;color:#00a637}" +
    ".hkd-box p{margin:0 0 12px;font-size:clamp(13px,2vmin,19px);line-height:1.35;color:#333}" +
    ".hkd-qr{display:block;width:min(56vmin,300px);height:auto;margin:6px auto 10px;image-rendering:pixelated}.hkd-qr svg{display:block;width:100%;height:auto}" +
    ".hkd-tag{font:900 clamp(22px,4.4vmin,42px)/1.1 system-ui,Arial,sans-serif;color:#00a637;letter-spacing:.02em;margin:2px 0 6px;word-break:break-all}" +
    ".hkd-acts{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:12px}" +
    ".hkd-acts a,.hkd-acts button{font:800 clamp(14px,2.2vmin,20px)/1 system-ui,Arial,sans-serif;padding:12px 22px;border-radius:999px;border:2px solid #00b13a;cursor:pointer;text-decoration:none}" +
    ".hkd-acts a{background:#00b13a;color:#fff}.hkd-acts button{background:#fff;color:#0a6b2a}" +
    ".hkd-acts a:focus,.hkd-acts button:focus{outline:4px solid #ffd400;outline-offset:2px}" +
    ".hkd-m.tvm .hkd-open{display:none}" +
    ".hkd-two{display:flex;gap:18px;justify-content:center;flex-wrap:wrap}.hkd-c{flex:1 1 180px;max-width:240px}.hkd-n{font:900 clamp(16px,2.6vmin,24px)/1.1 system-ui,Arial,sans-serif;margin-bottom:4px}" +
    ".hkd-two .hkd-qr{width:min(34vmin,220px)}.hkd-two .hkd-tag{font-size:clamp(16px,2.8vmin,26px)}.hkd-acts a.hkd-v{background:#008cff;border-color:#008cff}";
  function addCSS() { if (D.getElementById("hkd-css")) return; var s = D.createElement("style"); s.id = "hkd-css"; s.textContent = css; (D.head || D.documentElement).appendChild(s); }
  addCSS();
  function button(cls, sub) {
    return '<a class="hkd-btn' + (cls ? " " + cls : "") + '" href="' + URL + '" target="_blank" rel="noopener" aria-label="Donate: Cash App ' + TAG + ' or Venmo ' + VTAG + '">' +
      '<span class="hkd-l"><span class="hkd-ic" aria-hidden="true">$</span>DONATE</span><span class="hkd-s">' + (sub || "Cash App " + TAG + " \u00b7 Venmo " + VTAG) + "</span></a>";
  }
  var M = null, prevFocus = null;
  function build() {
    if (M) return M;
    M = D.createElement("div"); M.className = "hkd-m"; M.hidden = true;
    M.setAttribute("role", "dialog"); M.setAttribute("aria-modal", "true"); M.setAttribute("aria-label", "Donate on Cash App or Venmo");
    M.innerHTML = '<div class="hkd-box"><h2>DONATE</h2><p>Scan with your phone camera, or tap to open</p><div class="hkd-two">' +
      '<div class="hkd-c"><div class="hkd-n" style="color:#00a637">Cash App</div><div class="hkd-qr" role="img" aria-label="QR code for ' + URL + '">' + QR + '</div><div class="hkd-tag">' + TAG + '</div></div>' +
      '<div class="hkd-c"><div class="hkd-n" style="color:#008cff">Venmo</div><div class="hkd-qr" role="img" aria-label="QR code for ' + VURL + '">' + VQR + '</div><div class="hkd-tag" style="color:#008cff">' + VTAG + '</div></div></div>' +
      '<div class="hkd-acts"><a class="hkd-open" href="' + URL + '" target="_blank" rel="noopener">Open Cash App</a><a class="hkd-open hkd-v" href="' + VURL + '" target="_blank" rel="noopener">Open Venmo</a><button type="button" class="hkd-x">Close</button></div></div>';
    M.addEventListener("click", function (e) { if (e.target === M || (e.target.closest && e.target.closest(".hkd-x"))) { e.preventDefault(); e.stopPropagation(); close(); } });
    (D.body || D.documentElement).appendChild(M);
    return M;
  }
  function open(from) {
    build(); prevFocus = from || D.activeElement;
    M.classList.toggle("tvm", isTV()); M.hidden = false;
    if (M.parentNode !== D.body && D.body) D.body.appendChild(M); else if (D.body && M !== D.body.lastElementChild) D.body.appendChild(M);
    var x = M.querySelector(".hkd-x"); try { x.focus(); } catch (e) {}
  }
  function close() {
    if (!M || M.hidden) return; M.hidden = true;
    try { if (prevFocus && prevFocus.focus && D.contains(prevFocus)) prevFocus.focus(); } catch (e) {}
  }
  function isOpen() { return !!(M && !M.hidden); }
  function go(from) { open(from); }
  // DONATE buttons: TV -> QR modal instead of leaving the app/site
  D.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest(".hkd-btn"); if (!a) return;
    e.stopPropagation();
    e.preventDefault(); open(a);
  }, true);
  // modal keys first (window capture): OK on a control, Back/Esc closes, arrows move between the modal's controls; nothing leaks to the page's remote handler
  W.addEventListener("keydown", function (e) {
    if (!isOpen()) {
      var a = D.activeElement;
      if (a && a.classList && a.classList.contains("hkd-btn") && (e.key === "Enter" || e.keyCode === 13 || e.keyCode === 23) && isTV()) { e.preventDefault(); e.stopImmediatePropagation(); open(a); }
      return;
    }
    var k = e.key, kc = e.keyCode;
    e.stopImmediatePropagation();
    if (/^(Escape|Backspace|BrowserBack|GoBack|Back)$/.test(k) || kc === 4 || kc === 8 || kc === 27 || kc === 461 || kc === 10009) { e.preventDefault(); close(); return; }
    var c = [].slice.call(M.querySelectorAll(".hkd-acts a,.hkd-acts button")).filter(function (b) { return b.offsetParent !== null; });
    var i = c.indexOf(D.activeElement);
    if (/^Arrow/.test(k) || (kc >= 37 && kc <= 40) || k === "Tab") { e.preventDefault(); var n = c.length ? c[(i + ((k === "ArrowLeft" || k === "ArrowUp" || (k === "Tab" && e.shiftKey)) ? c.length - 1 : 1)) % c.length] : null; if (i < 0) n = c[c.length - 1]; try { n && n.focus(); } catch (x) {} return; }
    if (k === "Enter" || k === " " || kc === 13 || kc === 23) { e.preventDefault(); var t = c[i] || M.querySelector(".hkd-x"); if (t && t.classList.contains("hkd-x")) close(); else if (t) { try { W.open(URL, "_blank", "noopener"); } catch (x) {} } return; }
  }, true);
  // TV app Back buttons (native -> window.__tvnav.back / window.__cableBack): close the modal first
  function hookBack() {
    var n = W.__tvnav;
    if (n && n.back && !n.back.__hkd) { var ob = n.back; n.back = function () { if (isOpen()) { close(); return true; } return ob.apply(this, arguments); }; n.back.__hkd = 1; }
    var cb = W.__cableBack;
    if (cb && !cb.__hkd) { W.__cableBack = function () { if (isOpen()) { close(); return "handled"; } return cb.apply(this, arguments); }; W.__cableBack.__hkd = 1; }
  }
  if (isTV() || W.TVNative || W.CableNative) setInterval(hookBack, 500); else setTimeout(function () { if (W.__tvnav || W.__cableBack) setInterval(hookBack, 500); }, 3000);
  hookBack();
  W.HKDonate = { url: URL, tag: TAG, isTV: isTV, button: button, open: open, close: close, go: go, isOpen: isOpen };
})();
