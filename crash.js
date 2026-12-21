/* Cable crash reporting (2026-12-21, Chase). Plain ES5, loaded first in <head> so it sees boot failures too.
   - Catches uncaught errors (window.onerror / "error") and unhandled promise rejections.
   - Keeps the last 25 on this device in localStorage "cable_crash" (check.html shows them; ?crash=1 prints them to the console).
   - Sends each NEW error (deduped per message+file per day, at most 5 per page load, 20 per day per device) to the private
     ntfy.sh topic below. Subscribe to it in the free ntfy app (or https://ntfy.sh/<topic>) to get crashes as notifications.
     Nothing personal is sent: the message, file:line:col, screen/mode, channel id, build, device type and browser.
   - Ignores noise that is not Cable's: cross-origin "Script error.", browser extensions, ResizeObserver loop warnings.
   window.CABLE_CRASH = { topic, log(), report(msg, extra) } */
(function (W, D) {
  "use strict";
  var TOPIC = "cable-crash-7q4xk2m9vd";
  var URL = "https://ntfy.sh/" + TOPIC;
  var KEY = "cable_crash", DKEY = "cable_crash_day";
  var sent = 0, MAX_PAGE = 5, MAX_DAY = 20;
  var LS = null;
  try { LS = W.localStorage; LS.setItem("cable_ct", "1"); LS.removeItem("cable_ct"); } catch (e) { LS = null; }

  function jget(k, d) { try { var v = LS && LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jset(k, v) { try { LS && LS.setItem(k, JSON.stringify(v)); } catch (e) {} }

  function build() {
    try { var m = D.querySelector('meta[name="cable-live"]'); if (m && m.content) return m.content.slice(0, 40); } catch (e) {}
    try { var s = D.querySelector('script[src*="app.js?v="]'); if (s) return "app " + (s.getAttribute("src").split("v=")[1] || ""); } catch (e) {}
    return "?";
  }
  function device() {
    var u = navigator.userAgent || "", h = D.documentElement, c = (h && h.className) || "";
    var kind = /Tizen/.test(u) ? "Samsung TV" : /Web0S|webOS/.test(u) ? "LG TV" : /AFT|Fire TV/.test(u) ? "Fire TV" :
      /Roku/.test(u) ? "Roku" : /CrKey|Android TV|GoogleTV|BRAVIA/.test(u) ? "Android/Google TV" : /iPhone|iPad/.test(u) ? "iOS" :
      /Android/.test(u) ? "Android" : /Macintosh/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "other";
    var m = (u.match(/Chrome\/(\d+)/) || u.match(/Version\/(\d+)[\d.]* Safari/) || [])[1];
    return kind + (m ? " (engine " + m + ")" : "") + (/\btv\b/.test(c) ? " tv-mode" : "") + (/\blite\b/.test(c) ? " lite" : "");
  }
  function where() {
    var s = "";
    try { var C = W.CABLE; if (C && C.mode) s += "mode=" + C.mode(); if (C && C.cur) { var c = C.cur(); if (c) s += " ch=" + (c.id || c); } } catch (e) {}
    try { s += " path=" + location.pathname.replace(/^.*\//, "/") + (location.search.length < 40 ? location.search : ""); } catch (e) {}
    return s;
  }
  function noise(msg, src) {
    msg = String(msg || "");
    if (/^Script error\.?$/i.test(msg) && !src) return true;
    if (/ResizeObserver loop|chrome-extension:|moz-extension:|safari-extension:|__gCrWeb|webkit\.messageHandlers/.test(msg + " " + (src || ""))) return true;
    if (src && !/chasebdillard-ai\.github\.io|localhost|127\.0\.0\.1|^file:|\/cable\//.test(src) && /^https?:/.test(src)) return true;
    return false;
  }
  function post(text, title) {
    try {
      var x = new XMLHttpRequest();
      x.open("POST", URL, true);
      try { x.setRequestHeader("Title", title); x.setRequestHeader("Tags", "warning"); } catch (e) {}
      x.send(text);
    } catch (e) {}
  }
  function record(msg, src, line, col, stack, kind) {
    try {
      if (noise(msg, src)) return;
      msg = String(msg || "unknown error").slice(0, 300);
      var file = String(src || "").replace(/^.*\//, "").replace(/\?.*$/, "");
      var at = file ? file + ":" + (line || 0) + ":" + (col || 0) : "";
      var now = Date.now(), day = new Date().toISOString().slice(0, 10);
      var log = jget(KEY, []);
      log.unshift({ t: now, k: kind || "error", m: msg, at: at, w: where() });
      if (log.length > 25) log.length = 25;
      jset(KEY, log);
      var dd = jget(DKEY, {});
      if (dd.d !== day) dd = { d: day, n: 0, s: {} };
      var sig = (msg + "|" + at).slice(0, 160);
      if (dd.s[sig] || dd.n >= MAX_DAY || sent >= MAX_PAGE) { jset(DKEY, dd); return; }
      dd.s[sig] = 1; dd.n++; sent++; jset(DKEY, dd);
      var body = msg + (at ? "\nat " + at : "") + (stack ? "\n" + String(stack).split("\n").slice(0, 4).join("\n").slice(0, 600) : "") +
        "\n" + where() + "\ndevice: " + device() + "\nbuild: " + build() + "\nua: " + String(navigator.userAgent || "").slice(0, 220);
      post(body, "Cable " + (kind === "boot" ? "failed to start" : kind === "promise" ? "promise error" : "crash") + " - " + device());
    } catch (e) {}
  }

  W.addEventListener("error", function (ev) {
    if (!ev) return;
    var t = ev.target;
    if (t && t !== W && t.tagName) return; /* resource load errors (img/script 404) are not crashes */
    record(ev.message, ev.filename, ev.lineno, ev.colno, ev.error && ev.error.stack, "error");
  }, true);
  W.addEventListener("unhandledrejection", function (ev) {
    var r = ev && ev.reason, m = r && (r.message || r) || "rejection";
    if (/AbortError|NotAllowedError|play\(\) request|The user aborted|Failed to fetch|NetworkError|Load failed|interrupted by a (new load|call to pause)/i.test(String(m))) return;
    record("Unhandled: " + m, r && r.fileName, r && r.lineNumber, 0, r && r.stack, "promise");
  });
  /* boot check: if the app never started 25 s after load, report it once */
  W.addEventListener("load", function () {
    setTimeout(function () {
      try {
        if (W.CABLE || !/(^|\/)(index\.html)?$/.test(location.pathname.replace(/^.*\/cable/, ""))) return;
        if (D.getElementById("tv")) record("App did not start within 25 s of page load", "", 0, 0, "", "boot");
      } catch (e) {}
    }, 25000);
  });
  if (/[?&]crash=1/.test(location.search) && W.console) try { console.log("Cable crash log", jget(KEY, [])); } catch (e) {}
  W.CABLE_CRASH = { topic: TOPIC, log: function () { return jget(KEY, []); }, report: function (m, x) { record(m, "", 0, 0, x || "", "manual"); } };
})(window, document);
