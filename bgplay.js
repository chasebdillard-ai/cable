/* Cable Mobile Background & Lock-Screen Playback Engine:
   - Routes Live Radio (Ch. 1100-1132) and optional Background Audio TV Mode through <audio id="radio-audio">
     so iOS Safari, iOS PWA, and Android Chrome keep streaming with the screen locked or in other apps.
   - Registers full navigator.mediaSession Lock Screen / Control Center / CarPlay / Bluetooth controls
     (station artwork, live program title, Play/Pause, CH- / CH+ via Previous/Next Track).
   - Auto-recovers background-interrupted video/YouTube streams on app switch & unlock. */
(function (W, D) {
  "use strict";

  var STORAGE_KEY = "cable_bgaudio";
  var userPaused = false;
  var hiddenAt = 0;
  var bgInterrupted = false;
  var tipShown = false;
  var lastMetaKey = "";
  var syncTimer = null;

  var isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent || "") ||
    (W.matchMedia && W.matchMedia("(pointer:coarse)").matches);

  try {
    W.__cableBgAudio = localStorage.getItem(STORAGE_KEY) === "1";
  } catch (e) {
    W.__cableBgAudio = false;
  }

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2600);
  }

  function activeChannel() {
    if (!W.CABLE || !W.CABLE.CH || !W.CABLE.S) return null;
    return W.CABLE.CH[W.CABLE.S.ch] || null;
  }

  function activeMediaEl() {
    var a = D.getElementById("radio-audio");
    if (a && !a.hidden) return a;
    var v = D.getElementById("hls");
    if (v && !v.hidden) return v;
    return null;
  }

  function currentProgramTitle(ch) {
    if (!ch) return "Cable Live";
    var bn = D.querySelector("#banner .bn-ttl");
    if (bn && bn.textContent && bn.textContent.trim()) {
      return bn.textContent.trim();
    }
    return ch.name + (ch.radio ? " — On Air" : "");
  }

  function updateButtons() {
    var on = !!W.__cableBgAudio;
    var ch = activeChannel();
    var isRadio = !!(ch && ch.radio);
    var btns = D.querySelectorAll('[data-r="bgaudio"]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.classList.toggle("on", on || isRadio);
      b.setAttribute("aria-pressed", (on || isRadio) ? "true" : "false");
      var sp = b.querySelector("span");
      if (sp) sp.textContent = isRadio ? "Audio ON" : (on ? "Bg Audio ON" : "Bg Audio");
    }
    var sRow = D.getElementById("cable-bgaudio-setting");
    if (sRow) {
      var v = sRow.querySelector(".sv");
      if (v) v.textContent = on ? "ON (Audio-Only)" : "OFF (Video)";
    }
  }

  function setBgAudio(on, quiet) {
    var next = !!on;
    W.__cableBgAudio = next;
    try { localStorage.setItem(STORAGE_KEY, next ? "1" : "0"); } catch (e) {}
    updateButtons();

    var ch = activeChannel();
    if (ch && !ch.radio && ch.hls && ch.hls.length && W.CABLE && W.CABLE.tune && W.CABLE.S && W.CABLE.S.started && !W.CABLE.S.vod) {
      userPaused = false;
      W.CABLE.tune(ch.idx, { quiet: true, keepLast: true });
      if (!quiet) {
        toast(next ? "Background Audio ON — keeps playing when locked" : "Switched back to Live Video", 2800);
      }
    } else if (!quiet) {
      if (ch && ch.radio) {
        toast("Live Radio already plays with screen locked", 2400);
      } else {
        toast(next ? "Background Audio ON for live HLS channels" : "Background Audio OFF", 2400);
      }
    }
    if (W.CableRadio && W.CableRadio.sync) W.CableRadio.sync();
    syncMediaSession(true);
  }

  function toggleBgAudio() {
    var ch = activeChannel();
    if (ch && ch.radio) {
      toast("Live Radio plays in the background & with screen locked automatically", 2800);
      return;
    }
    if (ch && (!ch.hls || !ch.hls.length)) {
      toast("Background Audio works on all 368 Live TV & Radio channels", 2600);
      return;
    }
    setBgAudio(!W.__cableBgAudio, false);
  }

  function nudgeToLiveEdge(el) {
    try {
      var hls = W.__cableHlsInst && W.__cableHlsInst();
      if (hls) {
        if (typeof hls.liveSyncPosition === "number" && isFinite(hls.liveSyncPosition) && hls.liveSyncPosition > (el.currentTime || 0) + 4) {
          el.currentTime = hls.liveSyncPosition;
        }
        hls.startLoad(-1);
      } else if (el.buffered && el.buffered.length) {
        var end = el.buffered.end(el.buffered.length - 1);
        if (isFinite(end) && end > (el.currentTime || 0) + 6) {
          el.currentTime = Math.max(0, end - 1.2);
        }
      }
    } catch (e) {}
  }

  function resumeActive(fromUnlock) {
    if (userPaused) return;
    var C = W.CABLE;
    if (!C || !C.S || !C.S.started || C.S.asleep) return;
    var el = activeMediaEl();
    if (el) {
      if (fromUnlock) nudgeToLiveEdge(el);
      if (el.paused) {
        el.play().catch(function () {});
      }
      return;
    }
    // YouTube channel foreground recovery
    if (fromUnlock && C.YTP) {
      try {
        var yt = C.YTP();
        if (yt && typeof yt.playVideo === "function") {
          yt.playVideo();
        }
      } catch (e) {}
    }
  }

  function pauseActive() {
    userPaused = true;
    var el = activeMediaEl();
    if (el) {
      try { el.pause(); } catch (e) {}
    } else if (W.CABLE && W.CABLE.YTP) {
      try {
        var yt = W.CABLE.YTP();
        if (yt && typeof yt.pauseVideo === "function") yt.pauseVideo();
      } catch (e) {}
    }
    updatePlaybackState("paused");
  }

  function updatePlaybackState(state) {
    if (!("mediaSession" in navigator)) return;
    try { navigator.mediaSession.playbackState = state; } catch (e) {}
  }

  function syncMediaSession(force) {
    if (!("mediaSession" in navigator) || typeof W.MediaMetadata !== "function") return;
    var C = W.CABLE;
    if (!C || !C.S || !C.S.started) return;
    var ch = activeChannel();
    if (!ch) return;

    var el = activeMediaEl();
    var playing = el ? (!el.paused && el.readyState >= 2) : true;
    updatePlaybackState(playing ? "playing" : "paused");

    var title = currentProgramTitle(ch);
    var album = ch.radio ? "Cable Live Radio" : (W.__cableBgAudio ? "Cable Background Audio" : "Cable Live TV");
    var artist = "CH " + ch.n + " · " + ch.name + (ch.freq ? " (" + ch.freq + ")" : "");
    var key = ch.id + "|" + title + "|" + album;
    if (!force && key === lastMetaKey) return;
    lastMetaKey = key;

    var base = location.href.replace(/[^/]*$/, "");
    var logoUrl = base + "logos/" + ch.id + ".png";
    try {
      navigator.mediaSession.metadata = new W.MediaMetadata({
        title: title,
        artist: artist,
        album: album,
        artwork: [
          { src: logoUrl, sizes: "512x512", type: "image/png" },
          { src: base + "icon-512.png", sizes: "512x512", type: "image/png" }
        ]
      });
    } catch (e) {}
  }

  function bindMediaSessionHandlers() {
    if (!("mediaSession" in navigator)) return;
    var ms = navigator.mediaSession;
    function setH(action, fn) {
      try { ms.setActionHandler(action, fn); } catch (e) {}
    }
    setH("play", function () {
      userPaused = false;
      resumeActive(true);
      updatePlaybackState("playing");
    });
    setH("pause", function () {
      pauseActive();
    });
    setH("stop", function () {
      pauseActive();
    });
    setH("previoustrack", function () {
      userPaused = false;
      if (W.CABLE && W.CABLE.key) W.CABLE.key("chdn");
      setTimeout(function () { syncMediaSession(true); }, 350);
    });
    setH("nexttrack", function () {
      userPaused = false;
      if (W.CABLE && W.CABLE.key) W.CABLE.key("chup");
      setTimeout(function () { syncMediaSession(true); }, 350);
    });
  }

  function injectSettingsRow() {
    var sec = D.getElementById("settings");
    if (!sec || D.getElementById("cable-bgaudio-setting")) return;
    var target = sec.querySelector('[data-set="cc"]') || sec.querySelector("[data-set]");
    if (!target || !target.parentNode) return;
    var btn = D.createElement("button");
    btn.type = "button";
    btn.id = "cable-bgaudio-setting";
    btn.className = target.className || "srow";
    btn.innerHTML =
      '<span class="sk">Background Audio Mode</span>' +
      '<span class="sv">' + (W.__cableBgAudio ? "ON (Audio-Only)" : "OFF (Video)") + '</span>';
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      toggleBgAudio();
    });
    target.parentNode.insertBefore(btn, target.nextSibling);
  }

  function boot() {
    bindMediaSessionHandlers();

    // Wire remote bar Bg Audio button
    D.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest('[data-r="bgaudio"]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      toggleBgAudio();
    }, true);

    // Watch both <audio id="radio-audio"> and <video id="hls"> for OS background-pause recovery
    [D.getElementById("radio-audio"), D.getElementById("hls")].forEach(function (el) {
      if (!el) return;
      el.addEventListener("playing", function () {
        userPaused = false;
        syncMediaSession(true);
        updateButtons();
      });
      el.addEventListener("pause", function () {
        if (el.hidden) return;
        // If browser auto-paused right after backgrounding/locking screen, attempt clean continuation
        if (D.visibilityState === "hidden" && !userPaused) {
          bgInterrupted = true;
          setTimeout(function () {
            if (D.visibilityState === "hidden" && !userPaused && !el.hidden && el.paused) {
              el.play().catch(function () {});
            }
          }, 120);
          return;
        }
        updatePlaybackState("paused");
      });
    });

    // Visibility change: preserve audio in background & auto-resume + re-sync live edge on unlock/return
    D.addEventListener("visibilitychange", function () {
      if (D.visibilityState === "hidden") {
        hiddenAt = Date.now();
        var el = activeMediaEl();
        if (el && !el.paused && !userPaused) {
          updatePlaybackState("playing");
        }
      } else if (D.visibilityState === "visible") {
        var awayMs = hiddenAt ? (Date.now() - hiddenAt) : 0;
        var ch = activeChannel();
        var wasVideo = !!(ch && !ch.radio && ch.hls && ch.hls.length && !W.__cableBgAudio);
        if (!userPaused && (bgInterrupted || awayMs > 1500)) {
          var hadInterrupt = bgInterrupted;
          bgInterrupted = false;
          resumeActive(true);
          if (isMobile && hadInterrupt && wasVideo && !tipShown) {
            tipShown = true;
            setTimeout(function () {
              toast("Tip: Tap Bg Audio to keep Live TV playing with screen locked", 4200);
            }, 900);
          }
        }
        syncMediaSession(true);
        updateButtons();
      }
    });

    // Periodically keep MediaSession & Settings row synced
    if (!syncTimer) {
      syncTimer = setInterval(function () {
        syncMediaSession(false);
        updateButtons();
        injectSettingsRow();
      }, 1500);
    }
    updateButtons();
    injectSettingsRow();
  }

  if (D.readyState === "loading") {
    D.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  W.CableBgPlay = {
    toggle: toggleBgAudio,
    setBgAudio: setBgAudio,
    isBgAudio: function () { return !!W.__cableBgAudio; },
    syncMediaSession: syncMediaSession
  };
})(window, document);
