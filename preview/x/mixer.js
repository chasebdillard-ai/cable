/* Cable Prism: TV + Radio Simulcast Mixer (2026-12-31). Port of mixer.js: watch any channel while one of Cable's Live Radio
   stations (guide radio:1 channels, 1100-1132) plays underneath, with separate TV and Radio volume. Keeps playing across
   channel changes until stopped (pill in the corner, or Mixer > Stop). Session only, free, like the old app
   (TV 15 %, Radio 80 % to start). Shortcut: X (keyboard). */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.px) return;
  var $ = X.$, $$ = X.$$, esc = X.esc;
  var audio = null, hls = null, on = null, tvVol = 0.15, radVol = 0.8, pill = null, ST = null, modal = null;
  function stations() {
    if (!ST) ST = X.J(X.U5("../roku/v2/guide.json")).then(function (g) { return (g.ch || []).filter(function (c) { return c.radio && !c.lock; }); })["catch"](function () { ST = null; return []; });
    return ST;
  }
  function el() { if (!audio) { audio = D.createElement("audio"); audio.id = "cable-mixer-audio"; audio.preload = "auto"; audio.hidden = true; D.body.appendChild(audio); } return audio; }
  function tv() { var P = X.player(); if (!P) return; try { if (on) { P.v.muted = tvVol <= 0.01; if (tvVol > 0.01) P.v.volume = tvVol; } else { P.v.volume = 1; } } catch (e) {} }
  function kill() { if (hls) { try { hls.destroy(); } catch (e) {} hls = null; } if (audio) { try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch (e) {} } }
  function play(c) {
    X.chJson(c.id).then(function (j) {
      var u = (j.hls || [])[0]; if (!u) return X.toast("This station isn't on the air right now");
      kill(); on = c; var a = el(); a.volume = radVol; a.muted = false;
      if (/\.m3u8(\?|$)/i.test(u) && !(X.natHls ? X.natHls(a) : a.canPlayType("application/vnd.apple.mpegurl"))) {
        X.hlsLib().then(function (Hls) { if (on !== c) return; if (!Hls.isSupported()) { a.src = u; a.play()["catch"](function () {}); return; } hls = new Hls({ enableWorker: true }); hls.loadSource(u); hls.attachMedia(a); hls.on(Hls.Events.MANIFEST_PARSED, function () { a.play()["catch"](function () {}); }); });
      } else { a.src = u; a.play()["catch"](function () {}); }
      tv(); ui(); X.toast("Simulcast ON: " + c.name + " playing underneath TV");
    })["catch"](function () { X.toast("Couldn't reach that station"); });
  }
  function stop(quiet) { kill(); on = null; tv(); ui(); if (!quiet) X.toast("Simulcast Radio Mixer stopped"); }
  function ui() {
    if (!pill) {
      pill = D.createElement("div"); pill.className = "mix5-pill xf"; pill.hidden = true;
      pill.innerHTML = '<span class="mix5-dot"></span><button type="button" class="mix5-n"></button><button type="button" class="mix5-x" aria-label="Stop Radio Mixer">\u2715</button>';
      $(".mix5-n", pill).addEventListener("click", openModal); $(".mix5-x", pill).addEventListener("click", function (e) { e.stopPropagation(); stop(); });
      D.body.appendChild(pill);
    }
    pill.hidden = !on; if (on) $(".mix5-n", pill).textContent = "\u266a MIX: CH " + on.n + " " + on.name;
    if (modal) { $$(".mix5-st", modal.el).forEach(function (b) { b.classList.toggle("on", !!(on && b.getAttribute("data-id") === on.id)); }); var n = $(".mix5-now", modal.el); if (n) n.textContent = on ? "Simulcasting: CH " + on.n + " \u00b7 " + on.name : "Pick any Live Radio station to play underneath Live TV"; var sb = $("[data-mx=stop]", modal.el); if (sb) sb.hidden = !on; }
    X.px.paint();
  }
  function openModal() {
    if (modal) return;
    stations().then(function (L) {
      var html = '<div class="px-sbox mix5"><div class="px-sh"><b>\u266a TV + Radio Mixer</b><button type="button" class="px-x" data-x aria-label="Close">\u2715</button></div><p class="cu5-sub mix5-now"></p>' +
        '<label class="mix5-sl"><span>TV volume</span><input type="range" min="0" max="100" step="5" data-v="tv" value="' + Math.round(tvVol * 100) + '"></label>' +
        '<label class="mix5-sl"><span>Radio volume</span><input type="range" min="0" max="100" step="5" data-v="rad" value="' + Math.round(radVol * 100) + '"></label>' +
        '<div class="mix5-btns"><button type="button" class="btn sec sm" data-mx="mutetv">Radio only (mute TV)</button><button type="button" class="btn sec sm" data-mx="stop">Stop Mixer</button></div>' +
        '<div class="px-list mix5-list">' + L.map(function (c, i) { return '<button type="button" class="px-row mix5-st" data-id="' + esc(c.id) + '"' + (i === 0 ? " data-first" : "") + '><span class="cu5-tm">' + esc(c.n) + '</span><span class="px-l">' + esc(c.name) + "<small>" + esc(c.freq || (c.tag || "").replace(/^Live Radio:\s*/, "")) + "</small></span></button>"; }).join("") + "</div></div>";
      modal = X.layer("px-sheet", html, { back: close });
      function close() { if (modal) { modal.close(); modal = null; } }
      modal.el.addEventListener("click", function (e) {
        if (e.target === modal.el || e.target.closest("[data-x]")) return close();
        var b = e.target.closest("[data-mx],[data-id]"); if (!b) return;
        var a = b.getAttribute("data-mx");
        if (a === "stop") return stop(); if (a === "mutetv") { tvVol = 0; var r = $('[data-v="tv"]', modal.el); if (r) r.value = 0; tv(); return; }
        var c = L.filter(function (x) { return x.id === b.getAttribute("data-id"); })[0]; if (c) play(c);
      });
      modal.el.addEventListener("input", function (e) { var k = e.target.getAttribute("data-v"); if (!k) return; var v = Number(e.target.value) / 100; if (k === "tv") { tvVol = v; tv(); } else { radVol = v; if (audio) audio.volume = v; } });
      ui(); X.focusFirst(modal.el, on ? '[data-id="' + on.id + '"]' : null);
    });
  }
  W.addEventListener("p5:play", function () { if (on) setTimeout(tv, 0); });
  W.addEventListener("p5:sleep", function () { if (on) stop(true); });
  D.addEventListener("keydown", function (e) { if (e.keyCode !== 88 || e.ctrlKey || e.metaKey || e.altKey) return; var a = D.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return; if (modal) return; openModal(); });
  X.px.addAct({ id: "mixer", order: 56, label: "TV + Radio Mixer", sub: "Play a radio station under the picture", value: function () { return on ? on.name : ""; }, run: function () { openModal(); } });
  W.CableMixerP5 = { open: openModal, stop: stop, active: function () { return on; } };
})();
