/* Cable version number + What's New pop-up. ES5.
   2026-12-30 (Update 4.3): the notes live in whats_new.json at the site root (edit that file, not this one):
   { version, date, title, items: [{t, d, list?}], retired: [...], ok }. The pop-up opens by itself once per
   "version" on each device (localStorage "cable_wn_seen" = the version the viewer pressed OK on); bump "version"
   to show it to everyone again. It waits until the intro, "Who's watching?" and any other dialog are gone.
   sw.js serves whats_new.json network-first, so an edit reaches open tabs at their next check / reload.
   Settings row "Cable version" opens it any time. Debug: CABLE_WHATSNEW(), CABLE_WN (state). */
(function (W, D) {
  "use strict";
  W.CABLE_VERSION = "4.3";
  var KEY = "cable_wn_seen", st = { data: null, shown: 0, err: null };
  W.CABLE_WN = st;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function seen() { try { return W.localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function markSeen(v) { try { W.localStorage.setItem(KEY, v); } catch (e) {} }
  function load(cb) {
    if (st.data) return cb(st.data);
    try {
      var x = new XMLHttpRequest();
      x.open("GET", "whats_new.json?t=" + Math.floor(Date.now() / 6e4), true);
      x.timeout = 10000;
      x.onload = function () {
        var d = null;
        try { d = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300 && d && d.version && d.items && d.items.length) {
          st.data = d; W.CABLE_VERSION = String(d.version); cb(d);
        } else { st.err = "bad " + x.status; cb(null); }
      };
      x.onerror = x.ontimeout = function () { st.err = "net"; cb(null); };
      x.send();
    } catch (e) { st.err = String(e); cb(null); }
  }
  function show(d) {
    if (!d) { load(function (r) { if (r) show(r); }); return; }
    var o = D.getElementById("cv-m"); if (o) o.parentNode.removeChild(o);
    var ver = String(d.version);
    var m = D.createElement("div"); m.id = "cv-m"; m.setAttribute("role", "dialog"); m.setAttribute("aria-modal", "true"); m.setAttribute("aria-label", "What's new in Cable " + ver);
    m.style.cssText = "position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483646;background:rgba(3,6,20,.82);display:flex;align-items:center;justify-content:center;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));box-sizing:border-box";
    var h = '<div id="cv-box" style="background:#0b1230;color:#f4f6fb;border:2px solid #6b4dff;border-radius:20px;max-width:640px;width:100%;max-height:100%;overflow:auto;-webkit-overflow-scrolling:touch;padding:clamp(14px,3vmin,26px) clamp(16px,3.4vmin,28px) 0;box-sizing:border-box;font-family:Nunito,Lato,system-ui,Arial,sans-serif;font-size:clamp(14px,2.1vmin,19px);text-align:left">' +
      '<div style="display:inline-block;background:#6b4dff;color:#fff;font-weight:900;border-radius:999px;padding:5px 14px;letter-spacing:.06em;font-size:.85em">UPDATE ' + esc(ver) + '</div>' +
      '<h2 style="margin:8px 0 10px;font-size:clamp(20px,3.6vmin,32px);line-height:1.15">' + esc(d.title || "What\u2019s new on Cable") + '</h2><ul style="margin:0;padding-left:1.2em;line-height:1.32">';
    for (var i = 0; i < d.items.length; i++) {
      var it = d.items[i] || {}, extra = "";
      if (it.list && d[it.list] && d[it.list].length) extra = '<div style="color:#8fa3d6;font-size:.88em;margin-top:3px">' + esc(d[it.list].join(" \u00b7 ")) + '</div>';
      h += '<li style="margin:0 0 7px"><b>' + esc(it.t) + '</b><br><span style="color:#aabef0">' + esc(it.d) + '</span>' + extra + '</li>';
    }
    h += '</ul><div style="text-align:center;position:sticky;bottom:0;background:linear-gradient(rgba(11,18,48,0),#0b1230 16px);padding:8px 0 clamp(14px,3vmin,26px)"><button type="button" id="cv-x" style="font:800 clamp(16px,2.4vmin,22px) Nunito,Lato,system-ui,Arial,sans-serif;padding:10px 40px;border-radius:999px;border:0;background:#2f7bff;color:#fff;cursor:pointer;outline-offset:3px;margin-top:6px">' + esc(d.ok || "OK") + '</button></div></div>';
    m.innerHTML = h; D.body.appendChild(m); st.shown++;
    var x = D.getElementById("cv-x"), box = D.getElementById("cv-box");
    function close() { markSeen(ver); if (m.parentNode) m.parentNode.removeChild(m); W.removeEventListener("keydown", key, true); }
    /* TV remotes: OK/Enter, Back/Esc close; up/down scroll the notes; every key stays inside the pop-up */
    function key(e) {
      var k = e.keyCode;
      e.stopPropagation();
      if (k === 13 || k === 27 || k === 8 || k === 461 || k === 10009 || e.key === "Escape" || e.key === "Enter" || e.key === "GoBack") { e.preventDefault(); close(); return; }
      if (k === 38 || k === 40) { e.preventDefault(); box.scrollTop += (k === 40 ? 1 : -1) * Math.max(60, box.clientHeight * 0.4); return; }
      if (k === 9 || k === 32) return;
      e.preventDefault();
    }
    x.onclick = close; m.onclick = function (e) { if (e.target === m) close(); };
    W.addEventListener("keydown", key, true);
    try { x.focus({ preventScroll: true }); } catch (e) { try { x.focus(); } catch (e2) {} }
    box.scrollTop = 0;
  }
  W.CABLE_WHATSNEW = function () { show(st.data); };
  /* once per version, when nothing else is on screen */
  function vis(el) {
    if (!el || !el.getClientRects().length) return false;
    var cs = W.getComputedStyle ? W.getComputedStyle(el) : null;
    return !cs || (cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0");
  }
  function blocked() {
    if (D.getElementById("cbi")) return true; /* intro / "Who's watching?" (beta/intro.js removes #cbi when done) */
    if (vis(D.querySelector(".cx-who"))) return true;
    var l = D.querySelectorAll('[aria-modal="true"]');
    for (var j = 0; j < l.length; j++) if (l[j].id !== "cv-m" && vis(l[j])) return true;
    return !(W.CABLE && W.CABLE.S);
  }
  function auto() {
    load(function (d) {
      if (!d || seen() === String(d.version)) return;
      /* needs 3 quiet seconds in a row (the intro hands over to other dialogs, such as the Sorting, with a short gap) */
      var n = 0, ok = 0, t = setInterval(function () {
        if (D.getElementById("cv-m") || seen() === String(d.version)) { clearInterval(t); return; }
        ok = blocked() ? 0 : ok + 1;
        if (ok >= 3) { clearInterval(t); show(d); }
        else if (++n > 900) clearInterval(t); /* 15 min; try again next open */
      }, 1000);
    });
  }
  function hook() {
    var CX = W.CX; if (!CX || !CX.row || !CX.act) return false;
    CX.row(function () { return [["cablever", "Cable version", W.CABLE_VERSION + " \u00b7 What\u2019s new"]]; });
    CX.act("cablever", function () { show(st.data); });
    return true;
  }
  if (!hook()) { var n = 0, t = setInterval(function () { if (hook() || ++n > 40) clearInterval(t); }, 250); }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { setTimeout(auto, 2000); }); else setTimeout(auto, 2000);
})(window, document);
