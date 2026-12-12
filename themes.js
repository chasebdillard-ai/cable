/* Cable Era Themes Controller (2026-12-08).
   Supports: modern, retro80s, retro90s, retro2000s.
   - Instant persistence in localStorage ("cable_theme") + URL param (?theme=80s|90s|2000s|modern)
   - Live visual 4-card Theme Picker modal with D-pad, keyboard, gamepad, and touch navigation
   - Hovering/focusing cards previews the theme live; Back/Cancel restores previous theme
   - Keyboard shortcut "T" cycles themes anytime outside text inputs
   Exposes window.CABLE_THEME. */
(function (W, D) {
  "use strict";
  var LS_KEY = "cable_theme";
  var THEMES = [
    {
      id: "modern",
      label: "Modern",
      era: "2026 · Default",
      color: "#07090f",
      desc: "Midnight cinema dark UI, crimson LIVE accents, frosted glass, and pure white focus."
    },
    {
      id: "retro80s",
      label: "Retro '80s",
      era: "1986 · CRT Box",
      color: "#070914",
      desc: "Early cable box CRT scanlines, phosphor green channel dial, neon cyan grid & amber gold highlights."
    },
    {
      id: "retro90s",
      label: "Retro '90s",
      era: "1996 · Prevue",
      color: "#0a1d59",
      desc: "Iconic royal blue & golden-yellow 1990s TV Guide Channel look with 3D bevels and color-coded movies."
    },
    {
      id: "retro2000s",
      label: "Retro 2000s",
      era: "2006 · HD Glass",
      color: "#081a34",
      desc: "Glossy sapphire Aero glass, metallic silver-chrome rims, and electric aqua HD box glow."
    },
    {
      id: "wood70s",
      label: "1970s Woodgrain CRT",
      era: "1978 · Console TV",
      color: "#2a190e",
      desc: "Warm walnut woodgrain TV cabinet, curved glass phosphor glow, brushed chrome & rotary channel dial."
    },
    {
      id: "cyber2099",
      label: "Cyberpunk 2099",
      era: "2099 · Holo HUD",
      color: "#090414",
      desc: "Neon magenta & electric cyan sci-fi grid, angular holo-HUD panels & acid-yellow telemetry accents."
    },
    {
      id: "hotel98",
      label: "1998 Hotel TV",
      era: "1998 · Hospitality",
      color: "#092620",
      desc: "Classic late-'90s hotel welcome channel look — deep emerald green, brass gold & warm cream."
    },
    {
      id: "liquidglass", member: 1,
      label: "Liquid Glass",
      era: "2026 · Glass",
      color: "#0b0f1c",
      desc: "Crystal-clear rounded glass with bright light-catching edges; the background shows right through."
    },
    {
      id: "productred", member: 1,
      label: "iRed XR",
      era: "2018 · iPhone XR",
      color: "#c4000f",
      desc: "Super shiny glossy red glass like the iPhone XR (PRODUCT)RED, with polished silver focus."
    },
    {
      id: "cableflix", member: 1,
      label: "Cableflix",
      era: "2026 · Streaming",
      color: "#141414",
      desc: "Modern Netflix look: jet black, flat dark tiles, signature red accents and crisp white focus outlines."
    },
    {
      id: "cableubi", member: 1,
      label: "Cable-ubi",
      era: "2026 · Free Streaming",
      color: "#0a0014",
      desc: "Modern Tubi look: deep purple-black, electric purple focus, bright yellow highlights and rounded pills."
    },
    {
      id: "holidays", member: 1,
      label: "Home for the Holidays",
      era: "1990s · Christmas",
      color: "#14603a",
      desc: "A '90s Christmas: twinkling colored string lights, swinging ornaments, shiny red-and-green wrapping paper and gold foil focus."
    }
  ];

  var ALIASES = {
    "modern": "modern", "default": "modern", "2026": "modern",
    "retro80s": "retro80s", "80s": "retro80s", "1980s": "retro80s", "80": "retro80s",
    "retro90s": "retro90s", "90s": "retro90s", "1990s": "retro90s", "90": "retro90s",
    "retro2000s": "retro2000s", "2000s": "retro2000s", "00s": "retro2000s", "2000": "retro2000s",
    "wood70s": "wood70s", "70s": "wood70s", "1970s": "wood70s", "woodgrain": "wood70s", "wood": "wood70s", "crt": "wood70s",
    "cyber2099": "cyber2099", "cyberpunk": "cyber2099", "2099": "cyber2099", "cyber": "cyber2099",
    "hotel98": "hotel98", "hotel": "hotel98", "1998": "hotel98", "hospitality": "hotel98",
    "liquidglass": "liquidglass", "glass": "liquidglass", "liquid": "liquidglass", "ios26": "liquidglass",
    "productred": "productred", "red": "productred", "xr": "productred", "iphonexr": "productred", "iredxr": "productred", "ired": "productred",
    "cableflix": "cableflix", "flix": "cableflix", "netflix": "cableflix",
    "cableubi": "cableubi", "ubi": "cableubi", "tubi": "cableubi",
    "holidays": "holidays", "christmas": "holidays", "xmas": "holidays", "homefortheholidays": "holidays"
  };

  function normalize(v) {
    var k = String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return ALIASES[k] || "modern";
  }

  function findTheme(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  function currentId() {
    return normalize(D.documentElement.getAttribute("data-theme") || (W.localStorage && localStorage.getItem(LS_KEY)) || "modern");
  }

  function perksOK(t) { return !t.member || !!(W.CABLE_PERKS && W.CABLE_PERKS.on()); }
  function applyTheme(id, save) {
    var t = findTheme(normalize(id));
    if (save !== false && !perksOK(t)) { if (W.CABLE_PERKS) W.CABLE_PERKS.nag(t.label + " theme"); t = findTheme("modern"); var cur0 = currentId(); if (cur0 && cur0 !== t.id && perksOK(findTheme(cur0))) t = findTheme(cur0); }
    if (t.id === "modern") D.documentElement.removeAttribute("data-theme");
    else D.documentElement.setAttribute("data-theme", t.id);

    var meta = D.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t.color);

    if (save !== false) {
      try { localStorage.setItem(LS_KEY, t.id); } catch (e) {}
    }

    // Update Settings row value if currently visible
    var rowVal = D.querySelector('[data-set="theme"] .set-v');
    if (rowVal) rowVal.textContent = t.label;
    return t;
  }

  function toast(msg, ms) {
    var el = D.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.hidden = true; }, ms || 2400);
  }

  // ---------- Visual 4-Card Theme Picker Modal ----------
  var modal = null;
  var savedBeforeOpen = "modern";
  var focusIdx = 0;

  function buildPreviewHTML(t) {
    var cls = "m-" + t.id;
    return '<div class="tp-pv ' + cls + '" aria-hidden="true">' +
      '<div class="tp-pv-top"><span>CABLE GUIDE</span><b>● LIVE 8:00P</b></div>' +
      '<div class="tp-pv-grid">' +
        '<i class="ch">271</i><i class="hi">Cinevault \'80s</i><i class="mv">Back to the Future</i>' +
        '<i class="ch">900</i><i>Vevo Pop</i><i>Top Hits Live</i>' +
      '</div></div>';
  }

  function updateModalFocus(preview) {
    if (!modal) return;
    var cards = modal.querySelectorAll(".tp-card");
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle("focus", i === focusIdx);
    }
    if (preview && THEMES[focusIdx]) {
      applyTheme(THEMES[focusIdx].id, false);
    }
  }

  function openPicker() {
    if (modal) return;
    savedBeforeOpen = currentId();
    focusIdx = 0;
    for (var i = 0; i < THEMES.length; i++) {
      if (THEMES[i].id === savedBeforeOpen) { focusIdx = i; break; }
    }

    modal = D.createElement("div");
    modal.id = "theme-picker";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Choose Cable Theme");

    var cardsHtml = THEMES.map(function (t, idx) {
      var cur = t.id === savedBeforeOpen ? " cur" : "";
      return '<button type="button" class="tp-card' + cur + '" data-tp="' + idx + '">' +
        buildPreviewHTML(t) +
        '<div class="tp-meta"><span class="tp-name">' + t.label + (t.member ? ' <em class="tp-perk">\ud83d\udd12 Perks</em>' : '') + '</span><span class="tp-era">' + t.era + '</span></div>' +
        '<div class="tp-desc">' + t.desc + '</div>' +
      '</button>';
    }).join("");

    modal.innerHTML =
      '<div class="tp-box">' +
        '<div class="tp-hd">' +
          '<div><h2>Cable Era Themes</h2><p>12 styles. Themes marked Perks unlock with Cable Perks.</p></div>' +
          '<button type="button" class="tp-close" data-tp-close="1">Done</button>' +
        '</div>' +
        '<div class="tp-grid">' + cardsHtml + '</div>' +
        '<div class="tp-foot"><span>\u25c0\u25b2\u25bc\u25b6 Preview live &middot; OK Apply &middot; Back Cancel</span><span>Shortcut: press T anytime</span></div>' +
      '</div>';

    D.body.appendChild(modal);
    updateModalFocus(false);

    modal.addEventListener("click", function (ev) {
      if (ev.target === modal || ev.target.closest("[data-tp-close]")) {
        closePicker(false);
        return;
      }
      var c = ev.target.closest("[data-tp]");
      if (c) {
        focusIdx = +c.dataset.tp;
        commitPicker();
      }
    });

    modal.addEventListener("pointerover", function (ev) {
      if (ev.pointerType !== "mouse") return;
      var c = ev.target.closest("[data-tp]");
      if (c) {
        focusIdx = +c.dataset.tp;
        updateModalFocus(true);
      }
    });
  }

  function commitPicker() {
    var chosen = THEMES[focusIdx] || THEMES[0];
    applyTheme(chosen.id, true);
    closePicker(true);
    toast("Theme: " + chosen.label + " (" + chosen.era + ")", 2600);
  }

  function closePicker(committed) {
    if (!modal) return;
    if (!committed) applyTheme(savedBeforeOpen, false);
    if (modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
    // Restore focus to Settings theme row if open
    var row = D.querySelector('[data-set="theme"]');
    if (row) try { row.focus(); } catch (e) {}
  }

  function cycleTheme(dir) {
    var cur = currentId();
    var idx = 0;
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === cur) { idx = i; break; }
    var next = THEMES[(idx + (dir || 1) + THEMES.length) % THEMES.length];
    for (var g = 0; g < THEMES.length && !perksOK(next); g++) next = THEMES[(THEMES.indexOf(next) + (dir || 1) + THEMES.length) % THEMES.length];
    applyTheme(next.id, true);
    toast("Theme: " + next.label + " (" + next.era + ")", 2400);
    return next;
  }

  // Capture keys when Theme Picker is open (works with TV remotes, keyboards & Xbox controller)
  W.addEventListener("keydown", function (ev) {
    if (modal) {
      var k = ev.key, kc = ev.keyCode;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      if (k === "ArrowRight") { focusIdx = (focusIdx + 1) % THEMES.length; updateModalFocus(true); }
      else if (k === "ArrowLeft") { focusIdx = (focusIdx + THEMES.length - 1) % THEMES.length; updateModalFocus(true); }
      else if (k === "ArrowDown") { focusIdx = (focusIdx + 2) % THEMES.length; updateModalFocus(true); }
      else if (k === "ArrowUp") { focusIdx = (focusIdx + THEMES.length - 2) % THEMES.length; updateModalFocus(true); }
      else if (k === "Enter" || k === " " || kc === 13 || kc === 23) commitPicker();
      else if (k === "Escape" || k === "Backspace" || k === "GoBack" || k === "BrowserBack" || kc === 4 || kc === 461 || kc === 10009 || kc === 27) closePicker(false);
      return;
    }
    // Global shortcut "T" cycles era themes (when not typing in a text field)
    if ((ev.key === "t" || ev.key === "T") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      var ae = D.activeElement;
      if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      if (W.CABLE && W.CABLE.S && W.CABLE.S.started) {
        ev.preventDefault();
        cycleTheme(1);
      }
    }
  }, true);

  // Hook Android TV / Fire TV native Back button
  function hookBack() {
    var cb = W.__cableBack;
    if (cb && !cb.__thm) {
      W.__cableBack = function () {
        if (modal) { closePicker(false); return "handled"; }
        return cb.apply(this, arguments);
      };
      W.__cableBack.__thm = 1;
    }
  }
  setInterval(hookBack, 700);

  // Initialize from ?theme=... query param or localStorage
  (function init() {
    var m = /[?&]theme=([^&]+)/i.exec(location.search);
    if (m) { var q0 = findTheme(normalize(decodeURIComponent(m[1]))); applyTheme(perksOK(q0) ? q0.id : "modern", true); }
    else { var c0 = findTheme(currentId()); applyTheme(perksOK(c0) ? c0.id : "modern", perksOK(c0)); }
  })();

  W.CABLE_THEME = {
    THEMES: THEMES,
    get: currentId,
    label: function () { return findTheme(currentId()).label; },
    set: function (id) { return applyTheme(id, true); },
    cycle: cycleTheme,
    open: openPicker,
    close: function () { closePicker(false); },
    isOpen: function () { return !!modal; }
  };
})(window, document);
