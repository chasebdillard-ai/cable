/* Cable Prism: Cable Geeks (2026-12-31). Native port of the old app's geeks.js ("stats for nerds", Cable+).
   A see-through panel over the player with what it is doing right now: source type (HLS / MP4 / radio / web page), channel,
   resolution, HLS bitrate + levels, buffer ahead, dropped frames, the stream's host, device, screen, app + SW version. Read-only.
   "Report problem" sends a "user-report" error with these stats on the Viewership telemetry channel (x/telemetry.js
   __cvReport), so it shows in the private dashboard's error feed / Health tab, labeled "Viewer report (Cable Geeks)".
   Toggle: Settings > Cable Geeks, or the Geeks button in the player's top bar (members). Report: the panel's button, or
   Settings > Report a playback problem (reports the last channel watched). Members only, like the old app. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var on = false, box = null, iv = 0, lastRep = 0, last = { ch: null, kind: "" };
  function perk() { return X.themes && X.themes.perksOn ? X.themes.perksOn() : !!(W.CABLE_PERKS && W.CABLE_PERKS.on && W.CABLE_PERKS.on()); }
  function nag(what) { if (W.CABLE_PERKS && W.CABLE_PERKS.nag) return W.CABLE_PERKS.nag(what); if (X.plusNag) return X.plusNag(what); X.toast(what + " is a Cable+ feature"); }
  function host(u) { try { return new URL(u, location.href).host; } catch (e) { return ""; } }
  function fmtKb(b) { return b >= 1e6 ? (b / 1e6).toFixed(2) + " Mbps" : Math.round(b / 1e3) + " kbps"; }
  function chOf(id) { return X.S.chById[id] || (X.S.chAll || {})[id] || null; }
  W.addEventListener("p5:play", function (e) { var d = e.detail || {}; last.kind = d.kind; last.ch = d.kind === "live" ? chOf(d.chId) : null; last.vod = d.kind === "vod" ? d : null; addBtn(); });
  function stats() {
    var p = X.player && X.player(), o = {};
    if (!p) { o.Status = "Nothing playing"; if (last.ch) o["Last channel"] = last.ch.n + " " + last.ch.name; }
    else {
      var v = p.v, ch = p.live ? chOf(p.chId) : null, url = "", kind = "";
      if (p.locked) kind = "Locked (parental)";
      else if (p.webCh) { var f = p.el.querySelector(".web5"); url = f ? f.src : ""; kind = "Web embed"; }
      else if (p.slate) kind = "Intermission slate";
      else { url = p.srcs && p.srcs[p.si] || v.currentSrc || ""; kind = ch && ch.radio ? "Radio" : /\.m3u8(\?|#|$)/i.test(url) ? "HLS" : /\.mp3|\.aac|icecast|streamguys/i.test(url) ? "Audio stream" : "MP4"; if (!p.live) kind += " (On Demand)"; }
      o.Source = kind || "\u2013";
      if (ch) o.Channel = ch.n + " " + ch.name + " (" + ch.id + ")";
      else if (last.vod) o.Title = String(last.vod.title || "") + (last.vod.su ? " \u00b7 " + last.vod.su : "");
      if (!p.webCh && kind !== "Radio") o.Resolution = v.videoWidth ? v.videoWidth + "\u00d7" + v.videoHeight : "\u2013";
      var hl = p.hls;
      if (hl && hl.levels && hl.levels.length) {
        var lv = hl.levels[hl.currentLevel >= 0 ? hl.currentLevel : hl.loadLevel] || {};
        o.Bitrate = (lv.bitrate ? fmtKb(lv.bitrate) : "\u2013") + (hl.bandwidthEstimate ? " \u00b7 est. " + fmtKb(hl.bandwidthEstimate) : "");
        o.Levels = hl.levels.length + (lv.height ? " (now " + lv.height + "p)" : "");
      } else o.Bitrate = "n/a";
      if (!p.webCh) try { var b = v.buffered, t = v.currentTime, ahead = 0; for (var i = 0; i < b.length; i++) if (b.start(i) <= t + .5 && b.end(i) > t) ahead = b.end(i) - t; o.Buffer = ahead.toFixed(1) + " s ahead" + (v.paused ? " \u00b7 paused" : "") + " \u00b7 ready " + v.readyState; } catch (e) {}
      try { if (v.getVideoPlaybackQuality) { var pq = v.getVideoPlaybackQuality(); o["Dropped frames"] = pq.droppedVideoFrames + " / " + pq.totalVideoFrames; } else if (v.webkitDroppedFrameCount != null) o["Dropped frames"] = v.webkitDroppedFrameCount + " / " + v.webkitDecodedFrameCount; else o["Dropped frames"] = "n/a"; } catch (e) {}
      if (p.fails) o.Retries = String(p.fails);
      o.Host = host(url) || "\u2013";
    }
    var tel = null; try { tel = W.__cableTelemetry && W.__cableTelemetry(); } catch (e) {}
    var dev = tel && tel.dev || (W.__cvDevice ? W.__cvDevice(navigator.userAgent) : null);
    o.Device = dev ? dev.p + (dev.md ? " \u00b7 " + dev.md : "") + " \u00b7 " + dev.b : navigator.platform || "";
    o.Screen = (W.innerWidth + "\u00d7" + W.innerHeight) + " @" + (W.devicePixelRatio || 1) + "x";
    o.App = "Prism " + (W.CABLE_VERSION || "5.0") + (tel && tel.payload && tel.payload.sw ? " \u00b7 SW " + tel.payload.sw : "");
    return o;
  }
  function paint() {
    if (!box) return;
    if (!perk()) return toggle(false);
    var o = stats(), h = '<div class="gk5-t">Cable Geeks</div>';
    for (var k in o) h += '<div class="gk5-r"><span>' + X.esc(k) + "</span><b>" + X.esc(o[k]) + "</b></div>";
    box.querySelector(".gk5-body").innerHTML = h;
  }
  function toggle(want) {
    var to = want == null ? !on : !!want;
    if (to && !perk()) return nag("Cable Geeks");
    on = to;
    if (on && !box) {
      box = D.createElement("div"); box.className = "gk5"; box.setAttribute("aria-live", "off");
      box.innerHTML = '<div class="gk5-body"></div><div class="gk5-acts"><button type="button" class="btn sec sm" data-g="rep">Report problem</button><button type="button" class="btn sec sm" data-g="x" aria-label="Close Cable Geeks">\u2715</button></div>' + (X.IS_TV ? '<div class="gk5-hint">Remote: Settings \u203a Report a playback problem</div>' : "");
      box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-g]"); if (!b) return; ev.stopPropagation(); if (b.getAttribute("data-g") === "x") toggle(false); else report(); });
      D.body.appendChild(box); paint(); iv = setInterval(paint, 1000);
    } else if (!on && box) { clearInterval(iv); box.remove(); box = null; }
    X.toast(on ? "Cable Geeks on" : "Cable Geeks off");
    X.renderSettings && X.renderSettings();
    paintBtn();
  }
  var REASONS = ["No picture", "No sound", "Keeps buffering", "Wrong program / guide", "Poor quality", "Something else"];
  function report() {
    if (!perk()) return nag("Cable Geeks");
    var p = X.player && X.player(), ch = p && p.live ? chOf(p.chId) : last.ch;
    var L = X.layer("gk5-rep", '<div class="gk5-rbox"><h2>Report a problem</h2><p>' + X.esc(ch ? "On " + ch.n + " " + ch.name + ". " : "") + 'Your player stats go to the Cable team with it. No personal info.</p><div class="gk5-rl">' +
      REASONS.map(function (r, i) { return '<button type="button" class="btn sec" data-r="' + X.esc(r) + '"' + (i ? "" : " data-first") + ">" + X.esc(r) + "</button>"; }).join("") + '</div><div class="btns"><button type="button" class="btn sec" data-r="">Cancel</button></div></div>', { back: function () { L.close(); } });
    L.el.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-r]"); if (!b) { if (ev.target === L.el) L.close(); return; }
      var r = b.getAttribute("data-r"); L.close(); if (!r) return;
      if (Date.now() - lastRep < 20000) return X.toast("Thanks \u2013 we already got your report.");
      lastRep = Date.now();
      var o = stats(), det = r + " | " + [o.Source, o.Resolution, o.Bitrate, o.Buffer, "drops " + o["Dropped frames"], o.Host, o.Device, o.App].filter(Boolean).join(" | ");
      if (!(p && p.live) && ch) det = "[" + ch.id + "] " + det;
      var ok = false; try { ok = W.__cvReport ? W.__cvReport(det, "user-report", ch && ch.id) : false; } catch (e) {}
      X.toast(ok ? "\u2714 Report sent. Thanks!" : "Couldn\u2019t send the report right now.");
    });
    X.focusFirst(L.el);
  }
  /* Geeks button in the player's top bar (Cable+ only) */
  function addBtn() {
    var p = X.player && X.player(); if (!p) return;
    var top = p.el.querySelector(".p-top"), b = top && top.querySelector(".gk5-b");
    if (!perk()) { if (b) b.remove(); return; }
    if (!b && top) { b = D.createElement("button"); b.type = "button"; b.className = "iconbtn gk5-b"; b.setAttribute("aria-label", "Cable Geeks");
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/></svg>';
      b.addEventListener("click", function (e) { e.stopPropagation(); toggle(); });
      top.insertBefore(b, top.querySelector('[data-pa="guide"]')); }
    paintBtn();
  }
  function paintBtn() { var b = D.querySelector(".gk5-b"); if (b) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); } }
  X.settings.push({ id: "geeks", title: "Cable Geeks", order: 80, rows: function () {
    var m = perk();
    return [{ id: "set-geeks", label: "Cable Geeks (stats for nerds)", sub: "A live readout of what the player is doing", value: m ? (on ? "On" : "Off") : "Cable+", act: function () { toggle(); } },
      { id: "set-geeksrep", label: "Report a playback problem", sub: last.ch ? "Last channel: " + last.ch.n + " " + last.ch.name : "Sends your player stats to the Cable team", value: m ? "" : "Cable+", act: report }];
  } });
  X.geeks = { toggle: toggle, stats: stats, report: report, on: function () { return on; } };
  W.CABLE_GEEKS = X.geeks;
})();
