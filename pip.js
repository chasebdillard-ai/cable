/* Cable True Picture-in-Picture (2026-12-08):
   1. In-App Floating Dual-Tuner Corner PiP (#cable-pip): watch any live HLS channel
      in a draggable/snappable 16:9 corner TV while surfing a second live channel OR
      browsing Guide, Home, On Demand, and Search. Includes Swap, Audio Toggle, Corner
      Position, Native OS Pop-Out, and Close.
   2. Native OS Picture-in-Picture: pops live HLS video out above other apps via
      document.pictureInPictureEnabled (Chrome/Edge/Android) or Safari
      webkitSetPresentationMode('picture-in-picture') (iPhone/iPad/macOS).
   Exposes window.CABLE_PIP. Shortcut: press P anytime. */
(function (W, D) {
  "use strict";

  var POSITIONS = ["pos-tr", "pos-br", "pos-tl", "pos-bl"];
  var posIdx = 0;
  try {
    var sp = parseInt(localStorage.getItem("cable_pip_pos") || "0", 10);
    if (sp >= 0 && sp < POSITIONS.length) posIdx = sp;
  } catch (e) {}

  var box = null;
  var vid = null;
  var hlsInst = null;
  var pipCh = null;
  var pipAudio = false;
  var savedMainMuted = false;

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
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2400);
  }

  function mainChannel() {
    if (!W.CABLE || !W.CABLE.CH || !W.CABLE.S) return null;
    return W.CABLE.CH[W.CABLE.S.ch] || null;
  }

  function mainVideo() {
    return D.getElementById("hls");
  }

  function setMainMuted(mute) {
    var mv = mainVideo();
    if (mv) {
      try { mv.muted = !!mute; } catch (e) {}
    }
    var ra = D.getElementById("radio-audio");
    if (ra) {
      try { ra.muted = !!mute; } catch (e) {}
    }
    try {
      var ytp = W.CABLE && W.CABLE.YTP && W.CABLE.YTP();
      if (ytp && ytp.forEach) {
        ytp.forEach(function (p) {
          if (p) {
            if (mute && p.mute) p.mute();
            else if (!mute && p.unMute) p.unMute();
          }
        });
      }
    } catch (e) {}
  }

  function ensureHlsLib(cb) {
    if (W.Hls) return cb(W.Hls);
    var s = D.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js";
    s.async = true;
    s.onload = function () { cb(W.Hls || null); };
    s.onerror = function () { cb(null); };
    D.head.appendChild(s);
  }

  function destroyHls() {
    if (hlsInst) {
      try { hlsInst.destroy(); } catch (e) {}
      hlsInst = null;
    }
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      } catch (e) {}
    }
  }

  function supportsNativeOSPiP(v) {
    if (!v) return false;
    if (D.pictureInPictureEnabled && typeof v.requestPictureInPicture === "function") return "w3c";
    if (typeof v.webkitSupportsPresentationMode === "function" && v.webkitSupportsPresentationMode("picture-in-picture")) return "webkit";
    return false;
  }

  function updateHUD() {
    if (!box || !pipCh) return;
    box.classList.toggle("aud", pipAudio);
    var chEl = box.querySelector(".pip-ch");
    if (chEl) chEl.textContent = pipCh.n + " " + pipCh.name;
    var stEl = box.querySelector(".pip-stat");
    if (stEl) stEl.textContent = pipAudio ? "SOUND ON" : "MUTED";
    var ab = box.querySelector('[data-pip="aud"]');
    if (ab) {
      ab.classList.toggle("on", pipAudio);
      ab.textContent = pipAudio ? "\ud83d\udd0a Sound" : "\ud83d\udd07 Sound";
    }
    var osBtn = box.querySelector('[data-pip="os"]');
    if (osBtn) osBtn.hidden = !supportsNativeOSPiP(vid);
  }

  function loadChannelIntoPiP(ch) {
    pipCh = ch;
    destroyHls();
    var note = box.querySelector(".pip-note");
    if (!ch || !ch.hls || !ch.hls.length) {
      if (note) {
        note.hidden = false;
        note.innerHTML = "<b>" + (ch ? ch.n + " " + ch.name : "No HLS stream") + "</b><span style='margin-top:.35rem;opacity:.85'>Floating PiP plays any of Cable\u2019s " + hlsCount() + " live HLS channels. Press Swap or tune an HLS channel.</span>";
      }
      updateHUD();
      return;
    }
    if (note) note.hidden = true;

    var urlIdx = 0;
    var tryUrl = function () {
      if (!pipCh || pipCh.id !== ch.id) return;
      var src = ch.hls[urlIdx];
      if (!src) {
        if (note) {
          note.hidden = false;
          note.textContent = "Stream unavailable in PiP — try another channel.";
        }
        return;
      }
      vid.muted = !pipAudio;
      var nativeHLS = vid.canPlayType("application/vnd.apple.mpegurl") && !/Chrome|Chromium|Android/i.test(navigator.userAgent);
      if (nativeHLS) {
        vid.src = src;
        vid.play().catch(function () {});
      } else {
        ensureHlsLib(function (HlsLib) {
          if (!pipCh || pipCh.id !== ch.id) return;
          if (HlsLib && HlsLib.isSupported()) {
            hlsInst = new HlsLib({ liveSyncDurationCount: 3, capLevelToPlayerSize: true, maxBufferLength: 18 });
            hlsInst.loadSource(src);
            hlsInst.attachMedia(vid);
            hlsInst.on(HlsLib.Events.MANIFEST_PARSED, function () {
              vid.play().catch(function () {});
            });
            hlsInst.on(HlsLib.Events.ERROR, function (_ev, data) {
              if (data && data.fatal) {
                try { hlsInst.destroy(); } catch (e) {}
                hlsInst = null;
                urlIdx++;
                if (urlIdx < ch.hls.length) tryUrl();
              }
            });
          } else {
            vid.src = src;
            vid.play().catch(function () {});
          }
        });
      }
    };
    tryUrl();
    updateHUD();
  }

  function ensureBox() {
    if (box) return;
    box = D.createElement("div");
    box.id = "cable-pip";
    box.className = POSITIONS[posIdx];
    box.hidden = true;
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Picture in Picture");
    box.innerHTML =
      '<video playsinline webkit-playsinline muted autoplay></video>' +
      '<div class="pip-note" hidden></div>' +
      '<div class="pip-top" title="Drag to move PiP">' +
        '<span class="pip-badge">PiP</span>' +
        '<span class="pip-ch"></span>' +
        '<span class="pip-stat">MUTED</span>' +
      '</div>' +
      '<div class="pip-hud">' +
        '<button type="button" class="pip-btn" data-pip="swap" title="Swap with main TV">\u21c4 Swap</button>' +
        '<button type="button" class="pip-btn" data-pip="aud" title="Switch sound to PiP">\ud83d\udd07 Sound</button>' +
        '<button type="button" class="pip-btn" data-pip="pos" title="Move corner">\u2922 Move</button>' +
        '<button type="button" class="pip-btn" data-pip="os" title="Pop out over other apps">\u29c9 Pop</button>' +
        '<button type="button" class="pip-btn cls" data-pip="close" aria-label="Close PiP">\u2715</button>' +
      '</div>';

    D.body.appendChild(box);
    vid = box.querySelector("video");

    // HUD buttons
    box.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-pip]");
      if (!btn) return;
      ev.stopPropagation();
      var act = btn.dataset.pip;
      if (act === "close") closePiP();
      else if (act === "swap") swapPiP();
      else if (act === "aud") toggleAudio();
      else if (act === "pos") cycleCorner();
      else if (act === "os") popOutOS(vid);
    });

    // Drag to reposition with automatic corner snap
    var drag = null;
    var topBar = box.querySelector(".pip-top");
    topBar.addEventListener("pointerdown", function (ev) {
      if (ev.target.closest("button")) return;
      var r = box.getBoundingClientRect();
      drag = { id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top, w: r.width, h: r.height };
      box.classList.add("dragging");
      box.style.left = r.left + "px";
      box.style.top = r.top + "px";
      box.style.right = "auto";
      box.style.bottom = "auto";
      try { topBar.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    topBar.addEventListener("pointermove", function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var nx = Math.max(8, Math.min(W.innerWidth - drag.w - 8, ev.clientX - drag.dx));
      var ny = Math.max(8, Math.min(W.innerHeight - drag.h - 8, ev.clientY - drag.dy));
      box.style.left = nx + "px";
      box.style.top = ny + "px";
    });
    var endDrag = function (ev) {
      if (!drag || ev.pointerId !== drag.id) return;
      var r = box.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      var right = cx >= W.innerWidth / 2;
      var bottom = cy >= W.innerHeight / 2;
      posIdx = right ? (bottom ? 1 : 0) : (bottom ? 3 : 2);
      try { localStorage.setItem("cable_pip_pos", String(posIdx)); } catch (e) {}
      box.classList.remove("dragging");
      box.style.left = "";
      box.style.top = "";
      box.style.right = "";
      box.style.bottom = "";
      for (var i = 0; i < POSITIONS.length; i++) box.classList.toggle(POSITIONS[i], i === posIdx);
      drag = null;
    };
    topBar.addEventListener("pointerup", endDrag);
    topBar.addEventListener("pointercancel", endDrag);
  }

  function openPiP(ch) {
    ensureBox();
    var target = ch || mainChannel();
    if (!target) return false;
    // If current channel isn't HLS, pick the nearest live HLS channel or last HLS channel
    if (!target.hls || !target.hls.length) {
      var list = (W.CABLE && W.CABLE.CH) || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].hls && list[i].hls.length) { target = list[i]; break; }
      }
      toast("PiP pinned " + target.n + " " + target.name + " (live HLS)", 2600);
    } else {
      toast("PiP pinned: " + target.n + " " + target.name + " · Browse or tune a 2nd channel!", 2800);
    }
    box.hidden = false;
    pipAudio = false;
    loadChannelIntoPiP(target);
    refreshSettingsIfOpen();
    return true;
  }

  function closePiP() {
    if (!box || box.hidden) return;
    if (pipAudio) {
      pipAudio = false;
      setMainMuted(savedMainMuted);
    }
    destroyHls();
    pipCh = null;
    box.hidden = true;
    refreshSettingsIfOpen();
    toast("PiP closed", 1600);
  }

  function swapPiP() {
    if (!pipCh || !W.CABLE || !W.CABLE.tune) return;
    var oldMain = mainChannel();
    var target = pipCh;
    if (oldMain && oldMain.id === target.id) {
      // If both are same channel, tune main to next channel so user gets true dual-channel view
      W.CABLE.key && W.CABLE.key("chup");
      return;
    }
    W.CABLE.tune(target.idx);
    if (oldMain && oldMain.hls && oldMain.hls.length) {
      loadChannelIntoPiP(oldMain);
      toast("Swapped: Main " + target.n + " " + target.call + " \u21c4 PiP " + oldMain.n + " " + oldMain.call, 2200);
    } else {
      toast("Main tuned to " + target.n + " " + target.name, 2000);
    }
  }

  function toggleAudio() {
    if (!box || box.hidden || !vid) return;
    pipAudio = !pipAudio;
    if (pipAudio) {
      var mv = mainVideo();
      savedMainMuted = mv ? !!mv.muted : false;
      setMainMuted(true);
      vid.muted = false;
      vid.volume = 1;
      vid.play().catch(function () {});
      toast("Sound: PiP (" + (pipCh ? pipCh.name : "") + ")", 1800);
    } else {
      vid.muted = true;
      setMainMuted(savedMainMuted);
      toast("Sound: Main TV", 1800);
    }
    updateHUD();
  }

  function cycleCorner() {
    if (!box) return;
    posIdx = (posIdx + 1) % POSITIONS.length;
    try { localStorage.setItem("cable_pip_pos", String(posIdx)); } catch (e) {}
    for (var i = 0; i < POSITIONS.length; i++) box.classList.toggle(POSITIONS[i], i === posIdx);
  }

  function popOutOS(targetVid) {
    var v = targetVid || mainVideo();
    var mode = supportsNativeOSPiP(v);
    if (!mode || !v || v.readyState < 1) {
      // Fallback gracefully to in-app floating PiP
      if (!box || box.hidden) openPiP();
      else toast("Native OS PiP requires an active HLS stream in Safari/Chrome", 2600);
      return;
    }
    try {
      if (mode === "w3c") {
        if (D.pictureInPictureElement) {
          D.exitPictureInPicture().catch(function () {});
        } else {
          v.requestPictureInPicture().then(function () {
            toast("Popped out to OS Picture-in-Picture", 2000);
          }).catch(function () {
            if (!box || box.hidden) openPiP();
          });
        }
      } else if (mode === "webkit") {
        var next = v.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
        v.webkitSetPresentationMode(next);
      }
    } catch (e) {
      if (!box || box.hidden) openPiP();
    }
  }

  function refreshSettingsIfOpen() {
    try {
      if (W.CABLE && W.CABLE.S && W.CABLE.S.mode === "settings" && W.CABLE.openSettings) {
        W.CABLE.openSettings();
      }
    } catch (e) {}
  }

  // Global 'P' shortcut to toggle PiP
  W.addEventListener("keydown", function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (ev.key === "p" || ev.key === "P") {
      if (W.CABLE_THEME && W.CABLE_THEME.isOpen && W.CABLE_THEME.isOpen()) return;
      if (W.CABLE_LOCAL && W.CABLE_LOCAL.isOpen && W.CABLE_LOCAL.isOpen()) return;
      if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
        ev.preventDefault();
        if (box && !box.hidden) closePiP();
        else openPiP();
      }
    }
  });

  W.CABLE_PIP = {
    isOpen: function () { return !!(box && !box.hidden); },
    current: function () { return pipCh; },
    label: function () {
      return (box && !box.hidden && pipCh) ? ("On · " + pipCh.n + " " + pipCh.call) : "Off";
    },
    open: openPiP,
    close: closePiP,
    toggle: function () { return (box && !box.hidden) ? closePiP() : openPiP(); },
    swap: swapPiP,
    toggleAudio: toggleAudio,
    cycleCorner: cycleCorner,
    popOut: function () { popOutOS(box && !box.hidden ? vid : mainVideo()); }
  };
})(window, document);
