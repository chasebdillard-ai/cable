/* Cable+: "Cable Geeks" (stats for nerds, 2026-12-14). A see-through overlay with what the player is doing right now:
   source type (YouTube / HLS / MP4 / web embed / radio), resolution, bitrate (HLS), buffer health, dropped frames, the
   stream's host, device platform, app + service-worker version. Read-only: it never touches playback.
   "Report problem" sends a "user-report" event (with these stats) on the Viewership telemetry channel (viewers.js
   __cvReport), so it shows in the private dashboard's error feed / Health tab.
   Toggle: Settings > Cable Geeks, or the remote menu "Geeks" button. Members only. */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_GEEKS) return;
  var on = false, box = null, iv = 0, lastRep = 0;
  function C() { return W.CABLE; }
  function host(u) { try { return new URL(u, location.href).host; } catch (e) { return ""; } }
  function vis(el) { return !!(el && !el.hidden && (el.offsetWidth || el.offsetHeight || !(D.body && D.body.offsetWidth))); }
  function fmtKb(b) { return b >= 1e6 ? (b / 1e6).toFixed(2) + " Mbps" : Math.round(b / 1e3) + " kbps"; }
  function stats() {
    var c = C(), o = {}, S = c && c.S; if (!S) return { Status: "Starting\u2026" };
    var ch = c.CH[S.ch], ts = W.CABLE_TS && W.CABLE_TS.state(), pl = String(S.playing || "");
    var v = null, kind = "", url = "";
    if (ts) { kind = ts.item && ts.item.k === "mp4" ? "MP4 (Pause/Catch Up)" : "Video embed (Pause/Catch Up)"; if (ts.item && ts.item.k === "mp4") { v = ts.m.box.querySelector(".ts-v"); url = ts.item.url; } else url = "https://www.youtube.com/"; }
    else if (S.vod && S.vod.lr) { kind = "HLS (DVR recording)"; v = D.getElementById("hls"); }
    else if (S.vod) { kind = "Video embed (On Demand)"; url = "https://www.youtube.com/"; }
    else if (ch && ch.web) { var f = D.getElementById("web"); url = (f && f.getAttribute("src")) || ch.web; kind = /youtube/.test(url) ? "Video embed (web channel)" : "Web embed"; }
    else if (ch && ch.radio) { kind = "Radio"; v = D.getElementById("radio-audio"); }
    else if (/^bump:/.test(pl)) kind = "Intermission slate";
    else if (/^lock:/.test(pl)) kind = "Locked (parental)";
    else if (/^rb:/.test(pl) || vis(D.querySelector(".rmbi"))) { kind = "Rumble"; url = "https://rumble.com/"; }
    else if (ch && ch.hls && ch.hls.length || /^hls:|^ia:/.test(pl) || vis(D.getElementById("hls"))) { v = D.getElementById("hls"); url = v && (v.currentSrc || v.getAttribute("src")) || ""; kind = /\.mp4(\?|#|$)/i.test(url) || /^ia:/.test(pl) ? "MP4" : "HLS"; }
    else if (pl) { kind = "Video embed"; url = "https://www.youtube.com/"; }
    var hl = c.hlsI && c.hlsI();
    if (kind === "HLS" && hl) { url = hl.url || url; }
    o.Source = kind || "\u2013";
    if (ch) o.Channel = ch.n + " " + ch.name + (ch.id ? " (" + ch.id + ")" : "");
    if (S.asleep && !ts) o.Status = "Picture asleep";
    if (v && (v.videoWidth || kind !== "Radio")) o.Resolution = v.videoWidth ? v.videoWidth + "\u00d7" + v.videoHeight : "\u2013";
    var yp = null; if (!v && /Video embed/.test(kind)) { yp = ts ? ts.yt : c.YTP && c.YTP(); try { var q = yp && yp.getPlaybackQuality && yp.getPlaybackQuality(); if (q) o.Resolution = q; } catch (e) {} }
    if (kind === "HLS" && hl && hl.levels && hl.levels.length) {
      var lv = hl.levels[hl.currentLevel >= 0 ? hl.currentLevel : hl.loadLevel] || {};
      o.Bitrate = (lv.bitrate ? fmtKb(lv.bitrate) : "\u2013") + (hl.bandwidthEstimate ? " \u00b7 est. " + fmtKb(hl.bandwidthEstimate) : "");
      o.Levels = hl.levels.length + (lv.height ? " (now " + lv.height + "p)" : "");
    } else o.Bitrate = "n/a";
    try {
      if (v) { var b = v.buffered, t = v.currentTime, ahead = 0; for (var i = 0; i < b.length; i++) if (b.start(i) <= t + .5 && b.end(i) > t) ahead = b.end(i) - t; o.Buffer = ahead.toFixed(1) + " s ahead" + (v.paused ? " \u00b7 paused" : "") + " \u00b7 ready " + v.readyState; }
      else if (yp && yp.getVideoLoadedFraction) { var du = yp.getDuration() || 0, ct = yp.getCurrentTime() || 0; o.Buffer = Math.max(0, yp.getVideoLoadedFraction() * du - ct).toFixed(1) + " s ahead \u00b7 state " + yp.getPlayerState(); }
    } catch (e) {}
    try {
      if (v && v.getVideoPlaybackQuality) { var pq = v.getVideoPlaybackQuality(); o["Dropped frames"] = pq.droppedVideoFrames + " / " + pq.totalVideoFrames; }
      else if (v && v.webkitDroppedFrameCount != null) o["Dropped frames"] = v.webkitDroppedFrameCount + " / " + v.webkitDecodedFrameCount;
      else o["Dropped frames"] = "n/a";
    } catch (e) {}
    o.Host = (/youtube|youtu\.be|ytimg/i.test(host(url) || "") ? "video embed" : host(url)) || "\u2013";
    var tel = null; try { tel = W.__cableTelemetry && W.__cableTelemetry(); } catch (e) {}
    var dev = tel && tel.dev || (W.__cvDevice ? W.__cvDevice(navigator.userAgent) : null);
    o.Device = dev ? dev.p + (dev.md ? " \u00b7 " + dev.md : "") + " \u00b7 " + dev.b : navigator.platform || "";
    o.Screen = (W.innerWidth + "\u00d7" + W.innerHeight) + " @" + (W.devicePixelRatio || 1) + "x";
    var appv = (D.querySelector('script[src*="app.js?v="]') || { getAttribute: function () { return ""; } }).getAttribute("src").replace(/.*v=/, "");
    o.App = "app " + (appv || "?") + (tel && tel.payload && tel.payload.sw ? " \u00b7 SW " + tel.payload.sw : "");
    try { if (W.__cableDiag) o.Env = W.__cableDiag(); } catch (e) {}
    return o;
  }
  function paint() {
    if (!box) return;
    if (!CX.perk()) return toggle(false);
    var o = stats(), h = '<div class="gk-t">\ud83e\udd13 Cable Geeks</div>';
    for (var k in o) h += '<div class="gk-r"><span>' + CX.esc(k) + "</span><b>" + CX.esc(o[k]) + "</b></div>";
    box.querySelector(".gk-body").innerHTML = h;
  }
  function toggle(want) {
    var to = want == null ? !on : !!want;
    if (to && !CX.perk()) return CX.nag("Cable Geeks");
    on = to;
    if (on && !box) {
      box = D.createElement("div"); box.id = "cx-geeks";
      box.innerHTML = '<div class="gk-body"></div><div class="gk-acts"><button type="button" class="gk-b" data-g="rep">\u26a0 Report problem</button><button type="button" class="gk-b" data-g="x">\u2715</button></div><div class="gk-hint">TV remote: Settings \u203a Report a playback problem</div>';
      box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-g]"); if (!b) return; if (b.dataset.g === "x") toggle(false); else report(); });
      D.body.appendChild(box); paint(); iv = setInterval(paint, 1000);
    } else if (!on && box) { clearInterval(iv); if (box.parentNode) box.parentNode.removeChild(box); box = null; }
    CX.toast(on ? "Cable Geeks on" : "Cable Geeks off", 1500);
    CX.settingsRe("geeks");
  }
  var REASONS = ["No picture", "No sound", "Keeps buffering", "Wrong program / guide", "Poor quality", "Something else"];
  function report() {
    if (!CX.perk()) return CX.nag("Cable Geeks");
    var c = C(), ch = c && c.CH[c.S.ch];
    var m = CX.modal({ label: "Report a problem" });
    m.render('<div class="cx-h">\u26a0 Report a problem</div><div class="cx-sub">' + CX.esc(ch ? "On " + ch.n + " " + ch.name + ". " : "") + "Your player stats go to the Cable team with it. No personal info.</div><div class=\"cx-row\">" +
      REASONS.map(function (r, i) { return '<button type="button" class="cx-f cx-b' + (i ? "" : " cx-auto") + '" data-r="' + CX.esc(r) + '">' + CX.esc(r) + "</button>"; }).join("") + '</div><div class="cx-row"><button type="button" class="cx-f cx-b" data-r="">Cancel</button></div>');
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-r]"); if (!b) return; var r = b.dataset.r; m.close(); if (!r) return;
      if (Date.now() - lastRep < 20000) return CX.toast("Thanks \u2013 we already got your report.");
      lastRep = Date.now();
      var o = stats(), det = r + " | " + [o.Source, o.Resolution, o.Bitrate, o.Buffer, "drops " + o["Dropped frames"], o.Host, o.Device, o.App].filter(Boolean).join(" | ");
      var ok = false; try { ok = W.__cvReport ? W.__cvReport(det, "user-report") : false; } catch (e) {}
      CX.toast(ok ? "\u2714 Report sent. Thanks!" : "Couldn't send the report right now.", 3000);
    });
  }

  CX.remote("geeks", "Geeks", "\ud83e\udd13", function () { toggle(); });
  CX.row(function () { return [["geeks", "Cable Geeks (stats for nerds)", CX.perk() ? (on ? "On" : "Off") : "\ud83d\udd12 Cable+"], ["geeksrep", "Report a playback problem", CX.perk() ? "" : "\ud83d\udd12 Cable+"]]; });
  CX.act("geeks", function () { toggle(); });
  CX.act("geeksrep", report);
  W.CABLE_GEEKS = { toggle: toggle, stats: stats, report: report, on: function () { return on; } };
})(window, document);
