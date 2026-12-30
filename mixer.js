/* Cable TV + Radio Simulcast Mixer:
   Watch ANY Live TV channel while piping ANY of Cable's 32 Live Radio stations underneath
   with independent TV & Radio volume sliders. Persists seamlessly across TV channel flips!
   Trigger: Mixer button in player bar, Voice ("Open Mixer"), or press X. Exposes window.CableMixer. */
(function (W, D) {
  "use strict";

  var audio = null;
  var hlsInst = null;
  var activeStation = null;
  var tvVol = 0.15;
  var radVol = 0.80;
  var modal = null;
  var pill = null;

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2400);
  }

  function ensureAudio() {
    if (audio) return audio;
    audio = D.createElement("audio");
    audio.id = "cable-mixer-audio";
    audio.preload = "auto";
    audio.hidden = true;
    D.body.appendChild(audio);
    return audio;
  }

  function applyTvVol() {
    var v = D.getElementById("hls");
    if (v && !v.hidden) {
      try {
        v.muted = tvVol <= 0.01;
        if (tvVol > 0.01) v.volume = tvVol;
      } catch (e) {}
    }
    try {
      var yt = W.CABLE && W.CABLE.YTP && W.CABLE.YTP();
      if (yt && typeof yt.setVolume === "function") {
        if (tvVol <= 0.01 && yt.mute) yt.mute();
        else { yt.unMute && yt.unMute(); yt.setVolume(Math.round(tvVol * 100)); }
      }
    } catch (e) {}
  }

  function destroyHls() {
    if (hlsInst) {
      try { hlsInst.destroy(); } catch (e) {}
      hlsInst = null;
    }
  }

  function stop() {
    destroyHls();
    if (audio) {
      try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) {}
    }
    activeStation = null;
    // Restore TV audio cleanly
    var v = D.getElementById("hls");
    if (v && !v.hidden) {
      try { v.muted = !!(W.CABLE && W.CABLE.S && W.CABLE.S.umute); v.volume = 1; } catch (e) {}
    }
    updateUI();
    toast("Simulcast Radio Mixer stopped");
  }

  function playStation(ch) {
    if (!ch || !ch.hls || !ch.hls.length) return;
    var el = ensureAudio();
    destroyHls();
    activeStation = ch;
    var url = ch.hls[0];
    el.volume = radVol;
    el.muted = false;

    if (/\.m3u8(\?|$)/i.test(url) && W.Hls && W.Hls.isSupported() && !el.canPlayType("application/vnd.apple.mpegurl")) {
      hlsInst = new W.Hls({ enableWorker: true });
      hlsInst.loadSource(url);
      hlsInst.attachMedia(el);
      hlsInst.on(W.Hls.Events.MANIFEST_PARSED, function () { el.play().catch(function () {}); });
    } else {
      el.src = url;
      el.play().catch(function () {});
    }

    applyTvVol();
    updateUI();
    toast("Simulcast ON: " + ch.name + " playing underneath TV", 2800);
  }

  function ensurePill() {
    if (pill) return pill;
    pill = D.createElement("div");
    pill.id = "cable-mix-pill";
    pill.hidden = true;
    pill.innerHTML =
      '<span class="mp-dot"></span>' +
      '<button type="button" class="mp-name"></button>' +
      '<button type="button" class="mp-stop" aria-label="Stop Radio Mixer">&times;</button>';
    pill.querySelector(".mp-name").addEventListener("click", openModal);
    pill.querySelector(".mp-stop").addEventListener("click", function (ev) { ev.stopPropagation(); stop(); });
    D.body.appendChild(pill);
    return pill;
  }

  function updateUI() {
    var on = !!activeStation;
    var btns = D.querySelectorAll('[data-r="mixer"]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("on", on);
      var sp = btns[i].querySelector("span");
      if (sp) sp.textContent = on ? "Mixer ON" : "Mixer";
    }
    var p = ensurePill();
    p.hidden = !on;
    if (on) {
      p.querySelector(".mp-name").textContent = "♪ MIX: CH " + activeStation.n + " " + activeStation.name;
    }
    if (modal) {
      modal.querySelectorAll(".mx-st").forEach(function (b) {
        b.classList.toggle("on", !!(activeStation && b.dataset.id === activeStation.id));
      });
      var st = modal.querySelector(".mx-now");
      if (st) st.textContent = activeStation ? ("Simulcasting: CH " + activeStation.n + " · " + activeStation.name) : "Pick any Live Radio station to play underneath Live TV";
      var sb = modal.querySelector(".mx-stop");
      if (sb) sb.hidden = !on;
    }
  }

  function closeModal() {
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  function openModal() {
    if (modal) { closeModal(); return; }
    var stations = (W.CABLE && W.CABLE.CH ? W.CABLE.CH.filter(function (c) { return c.radio && c.hls && c.hls.length; }) : []);
    var el = D.createElement("div");
    el.id = "cable-mixer";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "TV + Radio Simulcast Mixer");

    var listHtml = stations.map(function (c) {
      return '<button type="button" class="mx-st' + (activeStation && activeStation.id === c.id ? " on" : "") + '" data-id="' + c.id + '">' +
        '<img src="logos/' + c.id + '.png" alt="" loading="lazy">' +
        '<span><b>CH ' + c.n + ' · ' + c.name + '</b><small>' + (c.freq || "Live Radio") + '</small></span>' +
      '</button>';
    }).join("");

    el.innerHTML =
      '<div class="mx-card">' +
        '<div class="mx-hd">' +
          '<div><h3>TV + Radio Simulcast Mixer</h3><div class="mx-now"></div></div>' +
          '<div class="mx-hd-r">' +
            '<button type="button" class="mx-stop"' + (activeStation ? "" : " hidden") + '>Stop Mix</button>' +
            '<button type="button" class="mx-close" aria-label="Close">&times;</button>' +
          '</div>' +
        '</div>' +
        '<div class="mx-vols">' +
          '<label><span>TV Volume <b id="mx-tv-v">' + Math.round(tvVol * 100) + '%</b></span><input type="range" id="mx-tv" min="0" max="100" value="' + Math.round(tvVol * 100) + '"></label>' +
          '<label><span>Radio Volume <b id="mx-rd-v">' + Math.round(radVol * 100) + '%</b></span><input type="range" id="mx-rd" min="0" max="100" value="' + Math.round(radVol * 100) + '"></label>' +
          '<button type="button" class="mx-mute-tv">Mute TV · Radio Only</button>' +
        '</div>' +
        '<div class="mx-list">' + listHtml + '</div>' +
      '</div>';

    el.addEventListener("click", function (ev) {
      if (ev.target === el || ev.target.closest(".mx-close")) { closeModal(); return; }
      if (ev.target.closest(".mx-stop")) { stop(); return; }
      if (ev.target.closest(".mx-mute-tv")) {
        tvVol = 0;
        el.querySelector("#mx-tv").value = "0";
        el.querySelector("#mx-tv-v").textContent = "0%";
        applyTvVol();
        return;
      }
      var btn = ev.target.closest(".mx-st");
      if (btn) {
        var found = stations.filter(function (c) { return c.id === btn.dataset.id; })[0];
        if (found) playStation(found);
      }
    });

    el.querySelector("#mx-tv").addEventListener("input", function () {
      tvVol = Number(this.value) / 100;
      el.querySelector("#mx-tv-v").textContent = Math.round(tvVol * 100) + "%";
      applyTvVol();
    });
    el.querySelector("#mx-rd").addEventListener("input", function () {
      radVol = Number(this.value) / 100;
      el.querySelector("#mx-rd-v").textContent = Math.round(radVol * 100) + "%";
      if (audio) audio.volume = radVol;
    });

    D.body.appendChild(el);
    modal = el;
    updateUI();
  }

  function boot() {
    D.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest('[data-r="mixer"]');
      if (!btn) return;
      ev.preventDefault(); ev.stopPropagation();
      openModal();
    }, true);

    W.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && modal) { ev.preventDefault(); ev.stopImmediatePropagation(); closeModal(); return; }
      if (modal || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = (ev.target && ev.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (W.CableVoice && W.CableVoice.isOpen && W.CableVoice.isOpen()) return;
      if (ev.key === "x" || ev.key === "X") {
        if (W.CABLE && W.CABLE.S && W.CABLE.S.started) { ev.preventDefault(); openModal(); }
      }
    }, true);

    // Keep TV volume balanced when user flips TV channels while Mixer is active
    setInterval(function () {
      if (activeStation) applyTvVol();
    }, 1000);
  }

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();

  W.CableMixer = {
    open: openModal,
    close: closeModal,
    play: playStation,
    stop: stop,
    active: function () { return activeStation; }
  };
})(window, document);
