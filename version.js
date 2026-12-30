/* Cable version number + What's New (Update 2.2, Dec 18 2026). Settings row "Cable version". ES5. */
(function (W, D) {
  "use strict";
  W.CABLE_VERSION = "2.2";
  var NEW = [
    ["Opens faster", "About a third less to download before the picture starts"],
    ["Lighter guide", "Guide loads 70 KB at launch instead of 556 KB"],
    ["On Demand loads when you need it", "Titles load when you open On Demand or Search"],
    ["Fewer scripts at startup", "22 instead of 49; the rest load after the picture"],
    ["Smarter channel flips", "Next channels load ahead, skipped on weak devices"],
    ["Cable Lite", "New Settings toggle for older TVs and phones"],
    ["Search works with the remote", "Down and OK move into results on TVs"],
    ["Less background data", "No more full guide re-download every 30 minutes"]
  ];
  function show() {
    var o = D.getElementById("cv-m"); if (o) o.parentNode.removeChild(o);
    var m = D.createElement("div"); m.id = "cv-m"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-label", "What's new in Cable " + W.CABLE_VERSION);
    m.style.cssText = "position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483646;background:rgba(3,6,20,.82);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box";
    var h = '<div style="background:#0b1230;color:#f4f6fb;border:2px solid #6b4dff;border-radius:20px;max-width:620px;width:100%;max-height:92vh;overflow:auto;padding:22px 24px;box-sizing:border-box;font-family:Nunito,Lato,system-ui,Arial,sans-serif">' +
      '<div style="display:inline-block;background:#6b4dff;color:#fff;font-weight:900;border-radius:999px;padding:6px 16px;letter-spacing:.06em">UPDATE ' + W.CABLE_VERSION + '</div>' +
      '<h2 style="margin:10px 0 12px;font-size:clamp(20px,3.4vmin,32px)">What\u2019s new on Cable</h2><ol style="margin:0;padding-left:1.4em;line-height:1.35">';
    for (var i = 0; i < NEW.length; i++) h += '<li style="margin:0 0 8px"><b>' + NEW[i][0] + '</b><br><span style="color:#aabef0">' + NEW[i][1] + '</span></li>';
    h += '</ol><button type="button" id="cv-x" style="margin-top:12px;font:800 18px Nunito,Lato,system-ui,Arial,sans-serif;padding:10px 26px;border-radius:999px;border:0;background:#2f7bff;color:#fff;cursor:pointer">Close</button></div>';
    m.innerHTML = h; D.body.appendChild(m);
    var x = D.getElementById("cv-x");
    function close() { if (m.parentNode) m.parentNode.removeChild(m); D.removeEventListener("keydown", key, true); }
    function key(e) { var k = e.keyCode; if (k === 13 || k === 27 || k === 8 || k === 461 || k === 10009 || e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); close(); } }
    x.onclick = close; m.onclick = function (e) { if (e.target === m) close(); };
    D.addEventListener("keydown", key, true);
    try { x.focus(); } catch (e) {}
  }
  W.CABLE_WHATSNEW = show;
  function hook() {
    var CX = W.CX; if (!CX || !CX.row || !CX.act) return false;
    CX.row(function () { return [["cablever", "Cable version", W.CABLE_VERSION + " \u00b7 What\u2019s new"]]; });
    CX.act("cablever", function () { show(); });
    return true;
  }
  if (!hook()) { var n = 0, t = setInterval(function () { if (hook() || ++n > 40) clearInterval(t); }, 250); }
})(window, document);
