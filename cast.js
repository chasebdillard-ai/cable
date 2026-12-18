/* Cable Native AirPlay 2 & Google Cast (2026-12-07).
   Loaded after app.js on every Cable page (stays dormant on TV devices: html.tv).
   - Apple Safari (iPhone, iPad, Mac): Native AirPlay 2 direct HLS beaming via webkitShowPlaybackTargetPicker()
     so Apple TV & AirPlay 2 Smart TVs play the raw .m3u8 stream at full quality (even with phone screen locked).
   - Chrome / Edge / Android: Native Google Cast Sender SDK (works out of the box with Google's Default Media
     Receiver CC1AD845, or a registered custom App ID pointing to cast/receiver.html) + live channel sync & remote bar.
   - Fallback: W3C Remote Playback API (video.remote.prompt()) where supported.
   Exposes window.CABLE_CAST. */
(function (W, D) {
  "use strict";
  if (D.documentElement.classList.contains("tv")) return;

  var DEFAULT_CAST_APP = "CC1AD845"; // Google Default Media Receiver (plays HLS natively on all Cast devices)
  var CUSTOM_NS = "urn:x-cast:com.chasebdillard.cable";
  var BASE_URL = (function () {
    try { return new URL(".", location.href).href; } catch (e) { return "https://chasebdillard-ai.github.io/cable/"; }
  })();

  var ua = navigator.userAgent || "";
  var isAppleSafari = (/iP(hone|ad|od)/.test(ua) || (/Safari\//.test(ua) && /Apple/.test(navigator.vendor || ""))) && !/Chrome|Chromium|CriOS|Edg|FxiOS|Android/i.test(ua);

  var state = {
    mode: null,          // "airplay" | "cast" | "remote" | null
    available: false,
    active: false,
    deviceName: "",
    muted: false,
    lastChId: null,
    lastUrlIdx: 0,
    castAppId: DEFAULT_CAST_APP,
    sdkLoaded: false
  };

  // Optional custom Cast Receiver App ID (via window.CABLE_CAST_APP_ID or ?castapp=XXXX)
  (function () {
    var m = /[?&]castapp=([A-Z0-9]{6,12})/i.exec(location.search);
    if (m) state.castAppId = m[1].toUpperCase();
    else if (W.CABLE_CAST_APP_ID) state.castAppId = String(W.CABLE_CAST_APP_ID);
  })();

  function $(sel) { return D.querySelector(sel); }
  function $all(sel) { return [].slice.call(D.querySelectorAll(sel)); }
  function C() { return W.CABLE && W.CABLE.CH ? W.CABLE : null; }
  function videoEl() { return D.getElementById("hls"); }

  function hlsCount() {
    var c = W.CABLE && W.CABLE.CH, n = 0;
    if (c) for (var k in c) { var x = c[k]; if (x && x.hls && x.hls.length && !x.radio) n++; }
    return n ? String(n) : "all";
  }

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 3400);
  }

  function currentChannel() {
    var c = C();
    if (!c || !c.S || !c.CH) return null;
    return c.CH[c.S.ch] || null;
  }

  function channelInfo(ch) {
    if (!ch) return null;
    var rc = C() && C().rcState ? C().rcState() : null;
    var title = (rc && rc.ch && rc.ch.id === ch.id && rc.title) ? rc.title : ch.name;
    var sub = (rc && rc.ch && rc.ch.id === ch.id && rc.sub) ? rc.sub : (ch.tag || "Live TV");
    var logo = BASE_URL + "logos/" + ch.id + ".png";
    return {
      id: ch.id,
      n: ch.n,
      name: ch.name,
      call: ch.call || "",
      title: title,
      sub: sub,
      logo: logo,
      hls: ch.hls || null
    };
  }

  // ---------- UI sync (#castpill, [data-b="cast"], #castbar) ----------
  function syncButtons() {
    var show = state.available && !D.documentElement.classList.contains("tv");
    var isAir = state.mode === "airplay";
    var iconHref = isAir ? "#i-airplay" : "#i-cast";
    var label = isAir ? (state.active ? "AirPlay" : "AirPlay") : (state.active ? "Casting" : "Cast");

    $all('[data-cast="1"], #castpill').forEach(function (btn) {
      btn.hidden = !show;
      btn.classList.toggle("on", !!state.active);
      btn.setAttribute("aria-pressed", state.active ? "true" : "false");
      btn.setAttribute("aria-label", isAir ? "AirPlay to TV" : "Cast to TV");
      var use = btn.querySelector("use");
      if (use) use.setAttribute("href", iconHref);
      var sp = btn.querySelector("span");
      if (sp) {
        if (btn.id === "castpill" && state.active && state.deviceName) {
          sp.textContent = (isAir ? "AirPlay · " : "Casting · ") + state.deviceName;
        } else {
          sp.textContent = label;
        }
      }
    });

    var scr = D.getElementById("screen");
    if (scr) scr.classList.toggle("casting", !!state.active);
    syncPillVisibility();
    syncCastBar();
  }

  function syncPillVisibility() {
    var pill = D.getElementById("castpill");
    if (!pill) return;
    if (!state.available || D.documentElement.classList.contains("tv")) {
      pill.hidden = true;
      return;
    }
    if (state.active && state.mode === "cast") {
      pill.hidden = true;
      return;
    }
    var banner = D.getElementById("banner");
    var tv = D.getElementById("tv");
    var inTv = tv && tv.getAttribute("data-mode") === "tv";
    var bannerOpen = banner && !banner.hidden;
    pill.hidden = !(state.active || (inTv && bannerOpen));
  }

  function syncCastBar() {
    var bar = D.getElementById("castbar");
    if (!bar) return;
    if (!state.active || state.mode !== "cast") {
      bar.hidden = true;
      return;
    }
    var ch = currentChannel();
    var info = channelInfo(ch);
    bar.hidden = false;
    var devEl = bar.querySelector(".cb-dev");
    var chEl = bar.querySelector(".cb-ch");
    var ttlEl = bar.querySelector(".cb-ttl");
    var imgEl = bar.querySelector(".cb-logo");
    var noteEl = bar.querySelector(".cb-note");
    if (devEl) devEl.textContent = "Casting to " + (state.deviceName || "TV");
    if (info) {
      if (chEl) chEl.textContent = "CH " + info.n + " · " + info.name;
      if (ttlEl) ttlEl.textContent = info.title || info.name;
      if (imgEl) {
        if (imgEl.dataset.src !== info.logo) {
          imgEl.dataset.src = info.logo;
          imgEl.src = info.logo;
        }
        imgEl.hidden = false;
      }
      if (noteEl) {
        noteEl.hidden = !!(info.hls && info.hls.length);
      }
    }
    var muteBtn = bar.querySelector('[data-cb="mute"]');
    if (muteBtn) {
      muteBtn.classList.toggle("on", !!state.muted);
      muteBtn.textContent = state.muted ? "Unmute" : "Mute";
    }
  }

  // ---------- 1. Native AirPlay 2 (Safari iOS / iPadOS / macOS) ----------
  function initAirPlay() {
    var v = videoEl();
    if (!v) return false;
    var hasPicker = typeof v.webkitShowPlaybackTargetPicker === "function";
    var hasEv = "WebKitPlaybackTargetAvailabilityEvent" in W;
    if (!hasPicker && !hasEv) return false;

    v.setAttribute("x-webkit-airplay", "allow");
    try { v.disableRemotePlayback = false; } catch (e) {}

    state.mode = "airplay";
    // On Apple Safari, keep AirPlay ready immediately; refine if target availability updates
    if (isAppleSafari || hasPicker) {
      state.available = true;
    }

    v.addEventListener("webkitplaybacktargetavailabilitychanged", function (ev) {
      if (!ev) return;
      state.mode = "airplay";
      state.available = ev.availability === "available";
      syncButtons();
    });

    v.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", function () {
      var wireless = !!v.webkitCurrentPlaybackTargetIsWireless;
      state.active = wireless;
      state.deviceName = wireless ? "TV" : "";
      syncButtons();
      if (wireless) toast("AirPlay connected — streaming live HLS to TV", 3200);
    });

    syncButtons();
    return true;
  }

  function triggerAirPlay() {
    var v = videoEl();
    var ch = currentChannel();
    if (!v || typeof v.webkitShowPlaybackTargetPicker !== "function") {
      toast("AirPlay requires Safari on iPhone, iPad, or Mac");
      return;
    }
    if (!ch || !ch.hls || !ch.hls.length) {
      toast("AirPlay direct stream works on Cable's " + hlsCount() + " live HLS channels — for YouTube channels use Control Center \u2192 Screen Mirroring.", 4800);
      return;
    }
    // Ensure Safari's <video> holds the raw .m3u8 URL (not an MSE blob: URL) so AirPlay 2 beams natively
    var curSrc = v.currentSrc || v.getAttribute("src") || "";
    if (!curSrc || /^blob:/i.test(curSrc)) {
      v.hidden = false;
      v.src = ch.hls[0];
      try { v.play().catch(function () {}); } catch (e) {}
    }
    try {
      v.webkitShowPlaybackTargetPicker();
    } catch (e) {
      toast("Could not open AirPlay picker — try Control Center \u2192 AirPlay");
    }
  }

  // ---------- 2. Native Google Cast Sender (Chrome / Edge / Android) ----------
  function castContext() {
    return W.cast && W.cast.framework ? W.cast.framework.CastContext.getInstance() : null;
  }

  function currentCastSession() {
    var ctx = castContext();
    return ctx ? ctx.getCurrentSession() : null;
  }

  function muteLocalForCast(casting) {
    var v = videoEl();
    if (!v) return;
    if (casting) {
      try { v.muted = true; v.pause(); } catch (e) {}
    } else {
      try {
        var c = C();
        v.muted = !!(c && c.S && c.S.umute);
        if (v.src && !v.hidden) v.play().catch(function () {});
      } catch (e) {}
    }
  }

  function loadChannelOnCast(ch, urlIdx) {
    var session = currentCastSession();
    if (!session || !ch) return;
    var info = channelInfo(ch);
    state.lastChId = ch.id;
    state.lastUrlIdx = urlIdx || 0;
    syncCastBar();

    clearTimeout(state.loopT);
    if (!info.hls || !info.hls.length) {
      if (castLoop(session, ch, info)) return;
      toast("YouTube channel — pick any of Cable's " + hlsCount() + " live HLS channels to cast directly", 4200);
      return;
    }

    var idx = state.lastUrlIdx;
    var url = info.hls[idx] || info.hls[0];
    muteLocalForCast(true);

    // If using a custom Cable Cast Receiver App ID, send rich TUNE command with full fallback list
    if (state.castAppId !== DEFAULT_CAST_APP && typeof session.sendMessage === "function") {
      try {
        session.sendMessage(CUSTOM_NS, { type: "TUNE", ch: info }).catch(function () {});
        return;
      } catch (e) {}
    }

    // Standard Cast Media Load (works on Google Default Media Receiver CC1AD845 & custom receiver)
    try {
      var cm = W.chrome && W.chrome.cast && W.chrome.cast.media;
      if (!cm) return;
      var mediaInfo = new cm.MediaInfo(url, "application/x-mpegurl");
      mediaInfo.streamType = cm.StreamType ? cm.StreamType.LIVE : "LIVE";
      if (cm.HlsSegmentFormat) mediaInfo.hlsSegmentFormat = cm.HlsSegmentFormat.TS;
      var meta = new cm.GenericMediaMetadata();
      meta.title = info.title || info.name;
      meta.subtitle = "CH " + info.n + " · " + info.name;
      if (W.chrome.cast.Image) meta.images = [new W.chrome.cast.Image(info.logo)];
      mediaInfo.metadata = meta;
      mediaInfo.customData = { cable: info };

      var req = new cm.LoadRequest(mediaInfo);
      req.autoplay = true;
      session.loadMedia(req).then(function () {
        muteLocalForCast(true);
      }, function () {
        // Automatic fallback to backup HLS URL if available
        if (info.hls && idx + 1 < info.hls.length) {
          loadChannelOnCast(ch, idx + 1);
        } else {
          toast("TV couldn't play " + info.name + " — try another channel", 3600);
        }
      });
    } catch (e) {}
  }

  // Dec 18 2026 (Cable News 411): loop channels whose program is a direct archive.org file cast too. The program on now
  // starts at the right point on the TV; at its listed end the next one is loaded (the unlisted ad break is skipped).
  function castLoop(session, ch, info) {
    var cm = W.chrome && W.chrome.cast && W.chrome.cast.media;
    if (!cm || !ch.seq || !W.__cableProgs) return false;
    var t = (W.__cableNow ? W.__cableNow() : Date.now()) / 1000, L = null, p = null;
    try { L = W.__cableProgs(ch.id, t - 60, t + 6 * 3600); } catch (e) { L = null; }
    if (L) for (var i = 0; i < L.length; i++) if (L[i].end > t && L[i].start <= t + 1) { p = L[i]; break; }
    if (!p || !p.vid || !/^https:\/\/.+\.mp4(\?|$)/i.test(p.vid)) return false;
    muteLocalForCast(true);
    try {
      var mi = new cm.MediaInfo(p.vid, "video/mp4");
      mi.streamType = cm.StreamType ? cm.StreamType.BUFFERED : "BUFFERED";
      var meta = new cm.GenericMediaMetadata();
      meta.title = p.t || info.name;
      meta.subtitle = "CH " + info.n + " \u00b7 " + info.name;
      if (W.chrome.cast.Image) meta.images = [new W.chrome.cast.Image(info.logo)];
      mi.metadata = meta;
      mi.customData = { cable: info };
      var req = new cm.LoadRequest(mi);
      req.autoplay = true;
      req.currentTime = Math.max(0, t - p.start);
      session.loadMedia(req).then(function () { muteLocalForCast(true); }, function () { toast("TV couldn't play " + info.name + " \u2014 try another channel", 3600); });
    } catch (e) { return false; }
    state.loopT = setTimeout(function () {
      var cur = currentChannel();
      if (state.active && state.mode === "cast" && cur && cur.id === ch.id) loadChannelOnCast(ch, 0);
    }, Math.max(5, p.end - t) * 1000 + 1500);
    return true;
  }

  function onCastSessionChange(session) {
    if (session) {
      state.mode = "cast";
      state.available = true;
      state.active = true;
      try {
        var dev = session.getCastDevice && session.getCastDevice();
        state.deviceName = (dev && dev.friendlyName) || "TV";
      } catch (e) {
        state.deviceName = "TV";
      }
      state.muted = false;
      syncButtons();
      toast("Casting to " + state.deviceName, 2600);
      var ch = currentChannel();
      if (ch) loadChannelOnCast(ch, 0);
    } else {
      var wasActive = state.active && state.mode === "cast";
      state.active = false;
      state.deviceName = "";
      state.lastChId = null;
      muteLocalForCast(false);
      syncButtons();
      if (wasActive) toast("Stopped casting", 2200);
    }
  }

  function setupCastFramework() {
    var ctx = castContext();
    if (!ctx || state.sdkLoaded) return;
    state.sdkLoaded = true;
    try {
      var autoJoin = W.chrome && W.chrome.cast && W.chrome.cast.AutoJoinPolicy
        ? W.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
        : "origin_scoped";
      ctx.setOptions({
        receiverApplicationId: state.castAppId,
        autoJoinPolicy: autoJoin
      });
    } catch (e) {}

    var evTypes = W.cast.framework.CastContextEventType;
    var castStates = W.cast.framework.CastState;

    function updateAvailability(cs) {
      if (state.mode === "airplay") return;
      state.mode = "cast";
      state.available = cs !== castStates.NO_DEVICES_AVAILABLE;
      syncButtons();
    }

    try { updateAvailability(ctx.getCastState()); } catch (e) {}

    ctx.addEventListener(evTypes.CAST_STATE_CHANGED, function (ev) {
      if (ev) updateAvailability(ev.castState);
    });

    ctx.addEventListener(evTypes.SESSION_STATE_CHANGED, function (ev) {
      if (!ev) return;
      var ss = W.cast.framework.SessionState;
      if (ev.sessionState === ss.SESSION_STARTED || ev.sessionState === ss.SESSION_RESUMED) {
        onCastSessionChange(ctx.getCurrentSession());
      } else if (ev.sessionState === ss.SESSION_ENDED) {
        onCastSessionChange(null);
      }
    });

    var existing = ctx.getCurrentSession();
    if (existing) onCastSessionChange(existing);
  }

  function initGoogleCast() {
    if (isAppleSafari) return;
    if (W.cast && W.cast.framework) {
      setupCastFramework();
      return;
    }
    var prevCb = W.__onGCastApiAvailable;
    W.__onGCastApiAvailable = function (isAvailable) {
      if (typeof prevCb === "function") try { prevCb(isAvailable); } catch (e) {}
      if (isAvailable) setupCastFramework();
    };
    // Only load Google Cast SDK on Chromium-family browsers (Chrome, Edge, Brave, Android Chrome)
    if (W.chrome || /Chrome|Edg|Android/i.test(ua)) {
      var sc = D.createElement("script");
      sc.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
      sc.async = true;
      D.head.appendChild(sc);
    }
  }

  function triggerGoogleCast() {
    var ctx = castContext();
    if (!ctx) return;
    try {
      ctx.requestSession().then(function () {
        onCastSessionChange(ctx.getCurrentSession());
      }, function (err) {
        if (err && err !== "cancel") toast("Couldn't connect to Cast device");
      });
    } catch (e) {}
  }

  function stopCastSession() {
    var ctx = castContext();
    if (ctx && typeof ctx.endCurrentSession === "function") {
      try { ctx.endCurrentSession(true); } catch (e) {}
    } else {
      var s = currentCastSession();
      if (s && typeof s.endSession === "function") try { s.endSession(true); } catch (e) {}
    }
    onCastSessionChange(null);
  }

  function toggleCastMute() {
    var s = currentCastSession();
    if (!s || typeof s.setMute !== "function") return;
    state.muted = !state.muted;
    try { s.setMute(state.muted).catch(function () {}); } catch (e) {}
    syncCastBar();
  }

  function toggleCastCC() {
    var c = C();
    if (c && c.key) c.key("cc");
    var s = currentCastSession();
    if (!s) return;
    var ccOn = !!(c && c.S && c.S.cc);
    if (state.castAppId !== DEFAULT_CAST_APP && typeof s.sendMessage === "function") {
      try { s.sendMessage(CUSTOM_NS, { type: "CC", on: ccOn }).catch(function () {}); } catch (e) {}
      return;
    }
    try {
      var media = s.getMediaSession && s.getMediaSession();
      var cm = W.chrome && W.chrome.cast && W.chrome.cast.media;
      if (media && cm && cm.EditTracksInfoRequest) {
        var tracks = (media.media && media.media.tracks) || [];
        var ids = ccOn && tracks.length ? [tracks[0].trackId] : [];
        media.editTracksInfo(new cm.EditTracksInfoRequest(ids), function () {}, function () {});
      }
    } catch (e) {}
  }

  // ---------- 3. W3C Remote Playback API Fallback ----------
  function initRemotePlayback() {
    var v = videoEl();
    if (!v || !v.remote || typeof v.remote.prompt !== "function") return;
    if (state.mode) return;
    try {
      v.remote.watchAvailability(function (avail) {
        if (state.mode && state.mode !== "remote") return;
        state.mode = "remote";
        state.available = !!avail;
        syncButtons();
      }).catch(function () {});
    } catch (e) {}
    v.remote.addEventListener("connect", function () {
      if (state.mode && state.mode !== "remote") return;
      state.mode = "remote";
      state.active = true;
      state.deviceName = "TV";
      syncButtons();
    });
    v.remote.addEventListener("disconnect", function () {
      if (state.mode !== "remote") return;
      state.active = false;
      state.deviceName = "";
      syncButtons();
    });
  }

  function triggerRemotePlayback() {
    var v = videoEl();
    var ch = currentChannel();
    if (!ch || !ch.hls || !ch.hls.length) {
      toast("Wireless casting works directly on Cable's " + hlsCount() + " live HLS channels");
      return;
    }
    if (v && v.remote && typeof v.remote.prompt === "function") {
      v.remote.prompt().catch(function () {});
    }
  }

  // ---------- Unified open / button handlers / channel-sync watcher ----------
  function openPicker() {
    if (state.mode === "airplay") return triggerAirPlay();
    if (state.mode === "cast") return triggerGoogleCast();
    if (state.mode === "remote") return triggerRemotePlayback();
    toast("No AirPlay or Google Cast device found on this Wi-Fi");
  }

  D.addEventListener("click", function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-cast="1"], #castpill') : null;
    if (t) {
      ev.stopPropagation();
      ev.preventDefault();
      openPicker();
      return;
    }
    var cb = ev.target && ev.target.closest ? ev.target.closest("[data-cb]") : null;
    if (cb) {
      ev.stopPropagation();
      var act = cb.dataset.cb;
      var c = C();
      if (act === "stop") stopCastSession();
      else if (act === "mute") toggleCastMute();
      else if (act === "cc") toggleCastCC();
      else if (act === "up" && c && c.key) c.key("chup");
      else if (act === "down" && c && c.key) c.key("chdn");
      else if (act === "guide" && c && c.openGuide) c.openGuide();
    }
  }, true);

  // Watch #banner hidden state + live channel changes for automatic Cast channel switching
  function startWatchers() {
    var banner = D.getElementById("banner");
    var tv = D.getElementById("tv");
    if (W.MutationObserver) {
      var mo = new MutationObserver(syncPillVisibility);
      if (banner) mo.observe(banner, { attributes: true, attributeFilter: ["hidden"] });
      if (tv) mo.observe(tv, { attributes: true, attributeFilter: ["data-mode"] });
    }
    setInterval(function () {
      syncPillVisibility();
      if (!state.active) return;
      var ch = currentChannel();
      if (!ch) return;
      if (state.mode === "cast") {
        // Keep local video muted/paused while casting
        var v = videoEl();
        if (v && !v.paused) muteLocalForCast(true);
        if (ch.id !== state.lastChId) {
          loadChannelOnCast(ch, 0);
        } else {
          syncCastBar();
        }
      }
    }, 500);
  }

  function boot() {
    var hasAir = initAirPlay();
    if (!hasAir) {
      initGoogleCast();
      setTimeout(initRemotePlayback, 1800);
    }
    startWatchers();
    syncButtons();
  }

  W.CABLE_CAST = {
    open: openPicker,
    stop: stopCastSession,
    status: function () { return Object.assign({}, state); },
    available: function () { return !!state.available; },
    _initCast: setupCastFramework,
    _initAirPlay: initAirPlay,
    _sync: syncButtons
  };

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window, document);
