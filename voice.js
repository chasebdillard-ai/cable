/* Cable Voice Remote (Feature #8):
   Speak (or type) natural-language commands to tune any of Cable's 431 channels by name or number,
   open any category, switch Cable Era Themes, or toggle PiP, Bg Audio, Ambilight, Ticker & more.
   Trigger: Voice button in player bar or press V anywhere. Exposes window.CableVoice. */
(function (W, D) {
  "use strict";

  var SR = W.SpeechRecognition || W.webkitSpeechRecognition || null;
  var recog = null;
  var modal = null;
  var listening = false;

  var EXAMPLES = [
    '"Tune to Local on the 8s"',
    '"Play 99.5 WZPL"',
    '"Channel 288"',
    '"Switch to Retro 90s"',
    '"Open Radio"',
    '"Turn on Ambilight"',
    '"Turn on Background Audio"',
    '"Radio Disney"'
  ];

  var NUM_WORDS = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10
  };

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2600);
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/eights/g, "8s")
      .replace(/eighties/g, "80s")
      .replace(/nineties/g, "90s")
      .replace(/two thousands/g, "2000s")
      .replace(/[^a-z0-9.\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function findBestChannel(raw) {
    var C = W.CABLE;
    if (!C || !C.CH || !C.CH.length) return null;
    var q = norm(raw).replace(/^(tune to|tune|play|watch|listen to|put on|go to|switch to|open|channel|ch)\s+/g, "").trim();
    if (!q) return null;

    // Exact numeric channel match
    if (/^\d{1,4}$/.test(q)) {
      var num = parseInt(q, 10);
      for (var i = 0; i < C.CH.length; i++) {
        if (C.CH[i].n === num) return C.CH[i];
      }
    }
    if (NUM_WORDS[q] != null) {
      var nw = NUM_WORDS[q];
      for (var k = 0; k < C.CH.length; k++) {
        if (C.CH[k].n === nw) return C.CH[k];
      }
    }

    var qTokens = q.split(" ").filter(Boolean);
    var best = null, bestScore = 0;
    for (var j = 0; j < C.CH.length; j++) {
      var ch = C.CH[j];
      var name = norm(ch.name);
      var call = norm(ch.call || "");
      var id = norm(ch.id);
      var score = 0;
      if (name === q || call === q || id === q) {
        score = 100;
      } else if (name.indexOf(q) === 0) {
        score = 88;
      } else if (name.indexOf(q) >= 0) {
        score = 78;
      } else if (q.indexOf(name) >= 0 && name.length >= 3) {
        score = 72;
      } else {
        var hits = 0;
        var hay = name + " " + call + " " + norm(ch.freq || "");
        for (var t = 0; t < qTokens.length; t++) {
          if (qTokens[t].length >= 2 && hay.indexOf(qTokens[t]) >= 0) hits++;
        }
        if (hits > 0) {
          score = Math.round((hits / qTokens.length) * 68);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = ch;
      }
    }
    return bestScore >= 45 ? best : null;
  }

  function openGuideCat(catKey, label) {
    if (!W.CABLE || !W.CABLE.openGuide) return false;
    W.CABLE.openGuide();
    setTimeout(function () {
      var btns = D.querySelectorAll("#guide button, [data-cat]");
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        if ((b.dataset && b.dataset.cat === catKey) || norm(b.textContent) === norm(label)) {
          b.click();
          break;
        }
      }
    }, 180);
    toast("Opened " + label + " in Guide");
    return true;
  }

  function runCommand(raw) {
    var C = W.CABLE;
    var q = norm(raw);
    if (!q || !C) return false;

    // 1. Themes
    if (/(70s|seventies|woodgrain|wood|console tv)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("wood70s"); toast("Switched to 1970s Woodgrain CRT"); return true; }
    }
    if (/(cyberpunk|2099|holo)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("cyber2099"); toast("Switched to Cyberpunk 2099"); return true; }
    }
    if (/(hotel|hospitality|motel|1998)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("hotel98"); toast("Switched to 1998 Hotel TV Mode"); return true; }
    }
    if (/(80s|eighties)/.test(q) && /(theme|retro|look|mode|style|switch)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("retro80s"); toast("Switched to Retro '80s theme"); return true; }
    }
    if (/(90s|nineties)/.test(q) && /(theme|retro|look|mode|style|switch)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("retro90s"); toast("Switched to Retro '90s theme"); return true; }
    }
    if (/(2000s|y2k)/.test(q) && /(theme|retro|look|mode|style|switch)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("retro2000s"); toast("Switched to Retro 2000s theme"); return true; }
    }
    if (/(modern|default)/.test(q) && /(theme|look|mode|style|switch)/.test(q)) {
      if (W.CABLE_THEME && W.CABLE_THEME.set) { W.CABLE_THEME.set("modern"); toast("Switched to Modern theme"); return true; }
    }

    // 2. Special Features (Ambilight, Bg Audio, PiP, Mixer, Arcade, Ticker, Local Smart Dial)
    if (/mixer|simulcast|radio overlay|radio mix/.test(q)) {
      if (W.CableMixer) {
        if (/stop|off|close/.test(q)) W.CableMixer.stop();
        else W.CableMixer.open();
        return true;
      }
    }
    if (/^(open|show)?\s*gaming(\s*hub|\s*drawer)?$/.test(q)) {
      if (W.CablePlus && W.CablePlus.openGaming) { W.CablePlus.openGaming(); return true; }
    }
    if (/\bppv\b|pay\s*per\s*view|box\s*office|order\s*event/.test(q)) {
      var pv = findBestChannel("cable ppv");
      if (pv) { if (C.goLive) C.goLive(); C.tune(pv.idx); toast("Opening Cable PPV Box Office (Ch. 500)"); return true; }
    }
    if (/sleep\s*timer|bedtime/.test(q)) {
      if (W.CablePlus) {
        if (/off|cancel|stop|disable/.test(q)) { W.CablePlus.clearSleep(false); return true; }
        var sm = q.match(/(\d{1,3})\s*(min|minute|minutes)?/);
        if (sm) { W.CablePlus.setSleep(parseInt(sm[1], 10)); return true; }
        W.CablePlus.openSleep();
        return true;
      }
    }
    if (/sync\s*(device|devices|profile|settings)|profile\s*sync|cloud\s*sync/.test(q)) {
      if (W.CableSync && W.CableSync.open) { W.CableSync.open(); return true; }
    }
    if (/zoom|fill\s*screen|fit\s*screen|edge\s*to\s*edge/.test(q)) {
      if (W.CablePlus) {
        if (/fit|normal|original|reset/.test(q)) W.CablePlus.setZoom(false);
        else if (/fill|crop|stretch|edge/.test(q)) W.CablePlus.setZoom(true);
        else W.CablePlus.toggleZoom();
        return true;
      }
    }
    if (/geforce|nvidia|rtx cloud|marvel rivals|cyberpunk 2077/.test(q)) {
      var gf = findBestChannel("geforce now");
      if (gf) { if (C.goLive) C.goLive(); C.tune(gf.idx); toast("Opening NVIDIA GeForce NOW Hub (Ch. 602)"); return true; }
    }
    if (/amazon luna|\bluna\b|jackbox/.test(q)) {
      var lu = findBestChannel("amazon luna");
      if (lu) { if (C.goLive) C.goLive(); C.tune(lu.idx); toast("Opening Amazon Luna Hub (Ch. 603)"); return true; }
    }
    if (/xbox|cloud gaming|game pass|fortnite|gta\s*(6|vi)|grand theft auto\s*(6|vi)|wwe\s*2k26/.test(q)) {
      var xb = findBestChannel("xbox cloud hub");
      if (xb) { if (C.goLive) C.goLive(); C.tune(xb.idx); toast("Opening Xbox Cloud Gaming Hub (Ch. 601)"); return true; }
    }
    if (/arcade|play game|games|trivia|snake|blackjack|pong/.test(q)) {
      var arc = findBestChannel("cable arcade");
      if (arc) { if (C.goLive) C.goLive(); C.tune(arc.idx); toast("Opening Cable Arcade (Ch. 600)"); return true; }
    }
    if (/ambilight|ambient|backlight|glow/.test(q)) {
      if (W.CableAmbilight) {
        if (/\boff\b|disable|stop/.test(q)) W.CableAmbilight.set(false);
        else if (/\bon\b|enable|start/.test(q)) W.CableAmbilight.set(true);
        else W.CableAmbilight.toggle();
        return true;
      }
    }
    if (/background audio|audio only|lock screen|bg audio/.test(q)) {
      if (W.CableBgPlay) {
        if (/\boff\b|video|disable/.test(q)) W.CableBgPlay.setBgAudio(false);
        else if (/\bon\b|enable/.test(q)) W.CableBgPlay.setBgAudio(true);
        else W.CableBgPlay.toggle();
        return true;
      }
    }
    if (/picture in picture|\bpip\b/.test(q)) {
      if (W.CABLE_PIP) {
        if (/close|off|exit|stop/.test(q) && W.CABLE_PIP.close) W.CABLE_PIP.close();
        else if (W.CABLE_PIP.open) W.CABLE_PIP.open();
        return true;
      }
    }
    if (/ticker|bottom line|bottomline/.test(q)) {
      var tb = D.querySelector('[data-r="ticker"]');
      if (tb) { tb.click(); return true; }
    }
    if (/change city|my locals|local dial|smart dial|weather city/.test(q)) {
      if (W.CABLE_LOCAL && W.CABLE_LOCAL.open) { W.CABLE_LOCAL.open(); return true; }
    }

    // 3. Playback & Navigation Controls
    if (/^unmute|sound on/.test(q)) { C.rc && C.rc("mute"); return true; }
    if (/^mute|silence/.test(q)) { C.rc && C.rc("mute"); return true; }
    if (/volume up|louder/.test(q)) { C.rc && C.rc("vol+"); return true; }
    if (/volume down|quieter|softer/.test(q)) { C.rc && C.rc("vol-"); return true; }
    if (/channel up|next channel/.test(q)) { C.key && C.key("chup"); return true; }
    if (/channel down|previous channel/.test(q)) { C.key && C.key("chdn"); return true; }
    if (/last channel|go back/.test(q)) { C.key && C.key("last"); return true; }
    if (/captions|subtitles/.test(q)) { C.key && C.key("cc"); return true; }
    if (/open guide|^guide$/.test(q)) { C.openGuide && C.openGuide(); return true; }
    if (/open home|^home$/.test(q)) { C.openHome && C.openHome(); return true; }
    if (/open settings|^settings$/.test(q)) { C.openSettings && C.openSettings(); return true; }

    // 4. Category open commands
    var catMap = [
      [/^(open|show|browse)\s+gaming\s+guide$/, "gaming", "Gaming"],
      [/^(open|show|browse)\s+radio$/, "radio", "Radio"],
      [/^(open|show|browse)\s+sports$/, "sports", "Sports"],
      [/^(open|show|browse)\s+news$/, "news", "News"],
      [/^(open|show|browse)\s+movies$/, "movies", "Movies"],
      [/^(open|show|browse)\s+kids$/, "kids", "Kids"],
      [/^(open|show|browse)\s+music$/, "music", "Music"],
      [/^(open|show|browse)\s+wrestling$/, "wrestling", "Wrestling"],
      [/^(open|show|browse)\s+locals?$/, "local", "My Locals"]
    ];
    for (var i = 0; i < catMap.length; i++) {
      if (catMap[i][0].test(q)) return openGuideCat(catMap[i][1], catMap[i][2]);
    }

    // 5. Channel number or name match across all 431 channels!
    var ch = findBestChannel(q);
    if (ch) {
      if (C.goLive) C.goLive();
      C.tune(ch.idx);
      toast("Voice tuned to CH " + ch.n + " · " + ch.name, 2600);
      return true;
    }

    toast('Didn\'t find "' + raw + '" — try a channel name, number, or theme', 3000);
    return false;
  }

  function stopListening() {
    listening = false;
    if (recog) {
      try { recog.abort(); } catch (e) {}
      recog = null;
    }
    if (modal) modal.classList.remove("listening");
  }

  function closeModal() {
    stopListening();
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  function startSpeech() {
    if (!SR || !modal) return;
    stopListening();
    try {
      recog = new SR();
      recog.lang = "en-US";
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      listening = true;
      modal.classList.add("listening");
      var st = modal.querySelector(".vr-status");
      var tr = modal.querySelector(".vr-transcript");
      if (st) st.textContent = "Listening… speak a channel, theme, or command";
      if (tr) tr.textContent = "";

      recog.onresult = function (ev) {
        var text = "", isFinal = false;
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
          if (ev.results[i].isFinal) isFinal = true;
        }
        if (tr) tr.textContent = '"' + text.trim() + '"';
        if (isFinal && text.trim()) {
          var spoken = text.trim();
          closeModal();
          runCommand(spoken);
        }
      };
      recog.onerror = function (ev) {
        listening = false;
        if (modal) {
          modal.classList.remove("listening");
          var s = modal.querySelector(".vr-status");
          if (s) s.textContent = ev.error === "not-allowed"
            ? "Mic permission blocked — type a command below instead"
            : "Tap the mic to try again, or type a command below";
        }
      };
      recog.onend = function () {
        listening = false;
        if (modal) modal.classList.remove("listening");
      };
      recog.start();
    } catch (e) {
      listening = false;
    }
  }

  function openModal() {
    if (modal) { closeModal(); return; }
    var el = D.createElement("div");
    el.id = "cable-voice";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Cable Voice Remote");

    var exHtml = EXAMPLES.map(function (x) {
      return '<button type="button" class="vr-chip" data-cmd="' + x.replace(/"/g, "") + '">' + x + '</button>';
    }).join("");

    el.innerHTML =
      '<div class="vr-card">' +
        '<button type="button" class="vr-close" aria-label="Close Voice Remote">&times;</button>' +
        '<button type="button" class="vr-mic-btn" aria-label="Start listening">' +
          '<svg><use href="#i-mic"/></svg>' +
          '<span class="vr-ring"></span>' +
        '</button>' +
        '<div class="vr-title">Cable Voice Remote</div>' +
        '<div class="vr-status">' + (SR ? "Starting microphone…" : "Voice input unavailable in this browser — type any command below") + '</div>' +
        '<div class="vr-transcript"></div>' +
        '<form class="vr-form">' +
          '<input type="text" class="vr-input" placeholder="Or type: Monster Jam, Channel 8, Retro 90s, Ambilight…" autocomplete="off">' +
          '<button type="submit" class="vr-go">Go</button>' +
        '</form>' +
        '<div class="vr-chips">' + exHtml + '</div>' +
      '</div>';

    el.addEventListener("click", function (ev) {
      if (ev.target === el || ev.target.closest(".vr-close")) {
        closeModal();
        return;
      }
      if (ev.target.closest(".vr-mic-btn")) {
        if (listening) stopListening();
        else startSpeech();
        return;
      }
      var chip = ev.target.closest(".vr-chip");
      if (chip && chip.dataset.cmd) {
        var cmd = chip.dataset.cmd;
        closeModal();
        runCommand(cmd);
      }
    });

    el.querySelector(".vr-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var val = el.querySelector(".vr-input").value.trim();
      if (!val) return;
      closeModal();
      runCommand(val);
    });

    D.body.appendChild(el);
    modal = el;
    if (SR) startSpeech();
    else {
      try { el.querySelector(".vr-input").focus(); } catch (e) {}
    }
  }

  function boot() {
    D.addEventListener("click", function (ev) {
      var btn = ev.target && ev.target.closest && ev.target.closest('[data-r="voice"]');
      if (!btn) return;
      ev.preventDefault();
      ev.stopPropagation();
      openModal();
    }, true);

    W.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && modal) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        closeModal();
        return;
      }
      if (modal || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var tag = (ev.target && ev.target.tagName) || "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if (ev.key === "v" || ev.key === "V") {
        if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
          ev.preventDefault();
          openModal();
        }
      }
    }, true);
  }

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();

  W.CableVoice = {
    open: openModal,
    close: closeModal,
    run: runCommand,
    isOpen: function () { return !!modal; }
  };
})(window, document);
