/* Cable Live Radio & Background Audio — Broadcast Studio Stage & Animated Visualizer */
(function () {
  "use strict";
  var W = window, D = document;
  var stage = null, lastKey = null, tickTimer = null;
  var BARS = 28;

  function activeMedia() {
    var a = D.getElementById("radio-audio");
    if (a && !a.hidden) return a;
    return D.getElementById("hls");
  }

  function buildStage() {
    if (stage) return stage;
    var screen = D.getElementById("screen");
    if (!screen) return null;
    var el = D.createElement("div");
    el.id = "radiostage";
    el.hidden = true;
    el.setAttribute("aria-live", "polite");

    var barsHtml = "";
    for (var i = 0; i < BARS; i++) {
      var dur = (0.48 + ((i * 37) % 13) * 0.055).toFixed(2);
      var del = (-((i * 19) % 17) * 0.08).toFixed(2);
      var peak = (0.38 + Math.sin((i + 1) / (BARS + 1) * Math.PI) * 0.62).toFixed(2);
      barsHtml += '<i style="--d:' + dur + 's;--dl:' + del + 's;--pk:' + peak + '"></i>';
    }

    el.innerHTML =
      '<div class="rs-bg"></div>' +
      '<div class="rs-rings"><span></span><span></span><span></span></div>' +
      '<div class="rs-inner">' +
        '<div class="rs-top">' +
          '<span class="rs-onair"><i class="rs-dot"></i><span class="rs-badge-txt">ON AIR &middot; LIVE RADIO</span></span>' +
          '<span class="rs-dial"></span>' +
        '</div>' +
        '<div class="rs-logo-wrap"><img class="rs-logo" alt="" decoding="async"></div>' +
        '<div class="rs-eq" aria-hidden="true">' + barsHtml + '</div>' +
        '<div class="rs-meta">' +
          '<div class="rs-name"></div>' +
          '<div class="rs-freq"></div>' +
          '<div class="rs-tag"></div>' +
        '</div>' +
        '<button type="button" class="rs-vidbtn" hidden>Switch Back to Video</button>' +
      '</div>';

    el.querySelector(".rs-vidbtn").addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (W.CableBgPlay && W.CableBgPlay.setBgAudio) {
        W.CableBgPlay.setBgAudio(false);
      }
    });

    var cover = D.getElementById("cover");
    if (cover && cover.parentNode === screen) {
      screen.insertBefore(el, cover);
    } else {
      screen.appendChild(el);
    }
    stage = el;
    return el;
  }

  function sync() {
    var C = W.CABLE;
    if (!C || !C.CH || !C.S) return;
    var ch = C.CH[C.S.ch];
    var screen = D.getElementById("screen");
    var el = buildStage();
    if (!el || !screen) return;

    var isBgTv = !!(ch && !ch.radio && ch.hls && ch.hls.length && W.__cableBgAudio);
    var isRadio = !!(ch && (ch.radio || isBgTv) && !C.S.vod && !C.S.mvOn && C.S.playing && String(C.S.playing).indexOf("lock:") !== 0);
    if (!isRadio) {
      if (!el.hidden) {
        el.hidden = true;
        screen.classList.remove("radio-on");
        lastKey = null;
      }
      return;
    }

    el.hidden = false;
    screen.classList.add("radio-on");

    var media = activeMedia();
    var playing = !!(media && !media.paused && media.readyState >= 2);
    var audible = !!(playing && !media.muted);
    el.classList.toggle("is-playing", playing);
    el.classList.toggle("is-muted", !audible && playing);

    var key = ch.id + ":" + (isBgTv ? "bg" : "rad");
    if (lastKey !== key) {
      lastKey = key;
      var bg = (ch.sty && ch.sty[0]) || "#0c111b";
      var accent = (ch.sty && ch.sty[1]) || "#e53935";
      el.style.setProperty("--rs-bg", bg);
      el.style.setProperty("--rs-accent", accent);

      el.querySelector(".rs-badge-txt").textContent = isBgTv ? "ON AIR · BACKGROUND AUDIO" : "ON AIR · LIVE RADIO";
      el.querySelector(".rs-dial").textContent = "CH " + ch.n + (ch.call ? " · " + ch.call : "");
      var img = el.querySelector(".rs-logo");
      img.src = "logos/" + ch.id + ".png";
      img.alt = ch.name;
      el.querySelector(".rs-name").textContent = ch.name;
      el.querySelector(".rs-freq").textContent = isBgTv ? "Lock-Screen & Background Audio Ready" : (ch.freq || "Live Broadcast Stream");
      el.querySelector(".rs-tag").textContent = (ch.tag || "").replace(/^Live Radio:\s*/i, "").replace(/^Live:\s*/i, "");
      var vbtn = el.querySelector(".rs-vidbtn");
      if (vbtn) vbtn.hidden = !isBgTv;
    }
  }

  function boot() {
    if (tickTimer) return;
    tickTimer = setInterval(sync, 250);
    [D.getElementById("radio-audio"), D.getElementById("hls")].forEach(function (el) {
      if (!el) return;
      ["playing", "pause", "volumechange", "loadeddata"].forEach(function (ev) {
        el.addEventListener(ev, sync);
      });
    });
    sync();
  }

  if (D.readyState === "loading") {
    D.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  W.CableRadio = { sync: sync };
})();
