/* Cable Era Themes Controller (2026-12-08).
   Supports: modern, retro80s, retro90s, retro2000s (+ more below, e.g. western 2026-12-24).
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
      label: "Cable Porcelain",
      era: "2026 · Default",
      color: "#050a1f",
      desc: "Cable's main look, made to match the new logo: deep navy, porcelain-white type, violet and electric-blue accents."
    },
    {
      id: "rust",
      label: "Rusted Steel",
      era: "2026 · Free",
      color: "#141312",
      desc: "Weathered steel and rust, warm copper accents, glowing copper focus and the Rusted Steel logo."
    },
    {
      id: "classic",
      label: "Modern (Original)",
      era: "2026 · Original",
      color: "#07090f",
      desc: "Cable's original look: midnight cinema dark UI, crimson LIVE accents, frosted glass, pure white focus and the original logo."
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
      id: "dplus",
      label: "This Isn\u2019t Like Disney+ At All \ud83d\ude09",
      era: "2019 \u00b7 Streaming",
      color: "#1a1d29",
      desc: "Midnight-blue streaming look: deep navy gradient, soft rounded tiles with big shadows, a bright white outline and gentle zoom on whatever you select, and blue accents."
    },
    {
      id: "liquidglass",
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
      id: "holidays",
      label: "Home for the Holidays",
      era: "1990s · Christmas",
      color: "#14603a",
      desc: "A '90s Christmas: twinkling colored string lights, swinging ornaments, shiny red-and-green wrapping paper and gold foil focus."
    },
    {
      id: "citysix", member: 1,
      label: "Cable City VI",
      era: "2026 \u00b7 Leonida",
      color: "#2a1650",
      desc: "Vice-style sunset: purple-to-pink-to-orange skies, palm silhouettes, comic-panel frames and chunky white rounded type."
    },
    {
      id: "ps2", member: 1,
      label: "CableStation 2",
      era: "2000 \u00b7 Console",
      color: "#000000",
      desc: "Classic 2000 console menu: black with drifting blue fog, a spinning ring of glowing blue orbs, and soft glowing blue selections."
    },
    {
      id: "gbc", member: 1,
      label: "Cable Boy COLOR",
      era: "1998 \u00b7 Handheld",
      color: "#6a55ad",
      desc: "See-through purple plastic with the circuit board showing, a dark screen bezel, bold italic type and red, blue, green, gold and teal highlights."
    },
    {
      id: "hogwarts", member: 1,
      label: "Cable and the Sorcerer's Theme",
      era: "1997 \u00b7 Wizarding",
      color: "#081232",
      desc: "Misty midnight castle sky full of floating, flickering candles and drifting magic sparkles, with gold-foil lettering and glowing gold selections."
    },
    {
      id: "western",
      label: "Classic Western",
      era: "1880 \u00b7 Old West",
      color: "#2b1a10",
      desc: "Saddle leather and dark wood planks, parchment wanted-poster cards, rope trim, brass and rust, Old West lettering and a cowboy-hat Cable logo."
    },
    {
      id: "timemachine", member: 1,
      label: "Time Machine '95",
      era: "1995 \u00b7 Cable+",
      color: "#0a1240",
      desc: "Flip Cable back to 1995 cable TV: CRT scanlines, static and a tracking roll between channels, a green on-screen channel number, the scrolling Cable Guide '95 and the click of an old cable box. Fine-tune it in Settings > Time Machine '95."
    },
    {
      id: "custom", member: 1,
      label: "Make Your Own",
      era: "You \u00b7 Custom",
      color: "#202a44",
      desc: "Pick your own background, accent and text colors, plus the font. Choose it, then press OK to set it up."
    }
  ];
  /* 2026-12-22: on the redesign (html.cbeta) the default look is white marble (beta/beta.css); classic (?beta=0) keeps navy Porcelain */
  if (/(^|\s)cbeta(\s|$)/.test(D.documentElement.className)) { THEMES[0].label = "Cable Marble"; THEMES[0].color = "#f7f7f5"; THEMES[0].desc = "Cable's main look: white marble with light grey accents, charcoal type and the marble Cable logo.";
    /* 2026-12-26 (Chase): Wizarding Week is Cable's default look until Sat 2027-01-02 11:59 PM ET (index.html <!--wiz--> + wiz/), and a
       Cable+ member theme from now on. It is the redesign's default look plus the wiz/ layer, so it only exists on the redesign: applyTheme
       keeps NO data-theme attribute for it (the wiz CSS is scoped to :not([data-theme])) and turns the layer on/off through wizMode(). */
    for (var wi = 0; wi < THEMES.length; wi++) if (THEMES[wi].id === "hogwarts") { THEMES.splice(wi + 1, 0, {
      id: "wizarding", member: 1,
      label: "Wizarding Week",
      era: "2026 \u00b7 Wizarding",
      color: "#0a0b10",
      desc: "A moody wizarding night: smoked glass, parchment type, the wizarding Cable logo and wand intro, the Sorting with your house's colours, and Lumos / Nox in Settings."
    }); break; } }

  var ALIASES = {
    "modern": "modern", "default": "modern", "2026": "modern", "porcelain": "modern", "cableporcelain": "modern", "navy": "modern",
    "rust": "rust", "rusted": "rust", "rustedsteel": "rust", "metal": "rust",
    "classic": "classic", "original": "classic", "modernoriginal": "classic", "originalmodern": "classic", "midnight": "classic", "oldmodern": "classic",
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
    "holidays": "holidays", "christmas": "holidays", "xmas": "holidays", "homefortheholidays": "holidays",
    "citysix": "citysix", "cablecityvi": "citysix", "cablecity6": "citysix", "gta6": "citysix", "gtavi": "citysix",
    "ps2": "ps2", "cablestation2": "ps2", "cablestation": "ps2", "playstation2": "ps2",
    "gbc": "gbc", "cableboycolor": "gbc", "cableboy": "gbc", "gameboycolor": "gbc",
    "hogwarts": "hogwarts", "cableandthesorcererstheme": "hogwarts", "sorcerer": "hogwarts", "harrypotter": "hogwarts", "wizard": "hogwarts",
    "wizarding": "wizarding", "wizardingweek": "wizarding", "wizweek": "wizarding", "wiz": "wizarding", "lumos": "wizarding",
    "dplus": "dplus", "thisisntlikedisneyplusatall": "dplus", "thisisntlikedisneyatall": "dplus", "disneyplus": "dplus", "disney": "dplus",
    "western": "western", "classicwestern": "western", "wildwest": "western", "oldwest": "western", "cowboy": "western", "rodeo": "western",
    "timemachine": "timemachine", "timemachine95": "timemachine", "tm": "timemachine", "1995": "timemachine", "cable95": "timemachine", "cableguide95": "timemachine",
    "custom": "custom", "makeyourown": "custom", "mine": "custom"
  };

  function normalize(v) {
    var k = String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    var id = ALIASES[k] || "modern";
    return id === "wizarding" && !/(^|\s)cbeta(\s|$)/.test(D.documentElement.className) ? "modern" : id;
  }

  /* Wizarding Week layer (wiz/wiz.js): on for the picked/previewed "wizarding" theme; when leaving it, off again unless the
     week's default-look takeover is still running (index.html sets window.__wiz for that). */
  function wizMode(want) {
    var R = D.documentElement, Z = W.CABLE_WIZ, S = W.__wizsrc;
    if (want) {
      if (Z) { if (W.__wiz) W.__wiz.force = 1; Z.enable(); return; }
      if (!S || W.__wizLoading) return;
      W.__wizLoading = 1;
      W.__wiz = W.__wiz || { on: 1, end: S.end, c: S.c, j: S.j };
      W.__wiz.pick = 1; W.__wiz.force = 1;
      if (!/(^|\s)hpw(\s|$)/.test(R.className)) R.className += " hpw";
      if (!D.getElementById("wz-css")) { var l = D.createElement("link"); l.id = "wz-css"; l.rel = "stylesheet"; l.href = S.c; D.head.appendChild(l); }
      var s = D.createElement("script"); s.src = S.j; s.onload = function () { W.__wizLoading = 0; if (W.CABLE_WIZ && W.__wiz.force) W.CABLE_WIZ.enable(); }; D.head.appendChild(s);
      return;
    }
    if (W.__wiz) W.__wiz.force = 0;
    var off0 = false; try { off0 = localStorage.getItem("cable_wiz_off") === "1"; } catch (e) {}
    var week = !!W.__cbeta && (Date.now() < ((S && S.end) || 1798952340000) || /[?&]wiz=1/.test(location.search)) && !off0;
    if (!week && /(^|\s)hpw(\s|$)/.test(R.className)) {
      if (Z) Z.off();
      else { R.className = R.className.replace(/(^|\s)(hpw|wz-[gsrh]|wz-nox)(?=\s|$)/g, " "); var c = D.getElementById("wz-css"); if (c && c.parentNode) c.parentNode.removeChild(c); }
    }
  }

  function findTheme(id) {
    for (var i = 0; i < THEMES.length; i++) if (THEMES[i].id === id) return THEMES[i];
    return THEMES[0];
  }

  function currentId() {
    return normalize(D.documentElement.getAttribute("data-theme") || (W.localStorage && localStorage.getItem(LS_KEY)) || "modern");
  }

  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  function perksOK(t) { return !t.member || !!(W.CABLE_PERKS && W.CABLE_PERKS.on()) || playOwns("theme:" + t.id) || (t.id === "timemachine" && playOwns("pass:tmpass")); }
  function applyTheme(id, save) {
    var t = findTheme(normalize(id));
    if (save !== false && !perksOK(t)) { if (W.CABLE_PERKS) W.CABLE_PERKS.nag(t.label + " theme"); t = findTheme("modern"); var cur0 = currentId(); if (cur0 && cur0 !== t.id && perksOK(findTheme(cur0))) t = findTheme(cur0); }
    if (t.id === "modern" || t.id === "wizarding") D.documentElement.removeAttribute("data-theme");
    else D.documentElement.setAttribute("data-theme", t.id);
    if (save !== false) { try { localStorage.setItem(LS_KEY, t.id); } catch (e) {} }
    wizMode(t.id === "wizarding");
    paintCustom(t.id === "custom");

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

  // ---- Make Your Own theme (Cable+) ----
  var LS_CUST = "cable_theme_custom";
  var C_BG = [["Midnight", "#07090f"], ["Navy", "#0b1a3a"], ["Forest", "#0c2a1c"], ["Plum", "#24102e"], ["Wine", "#2e0c14"], ["Charcoal", "#1c1c1e"], ["Espresso", "#2a1a10"], ["Teal", "#08282c"], ["Slate", "#2a3140"], ["Snow", "#f2f3f7"]];
  var C_AC = [["Red", "#e8173f"], ["Orange", "#ff7a1a"], ["Gold", "#f5b841"], ["Lime", "#7ddc3d"], ["Green", "#1fbf6a"], ["Aqua", "#1fc8d8"], ["Blue", "#2f7bff"], ["Purple", "#9b5cff"], ["Pink", "#ff4fa3"], ["White", "#ffffff"]];
  var C_TX = [["White", "#f3f5fa"], ["Cream", "#f6ecd2"], ["Ice", "#d8ecff"], ["Mint", "#d6ffe9"], ["Gold", "#ffd76a"], ["Black", "#111318"]];
  var FONTS = [["Standard", '"Segoe UI",system-ui,-apple-system,Roboto,sans-serif'], ["Classic", 'Georgia,"Times New Roman",serif'],
    ["Rounded", '"Arial Rounded MT Bold",ui-rounded,"Varela Round",Nunito,system-ui,sans-serif'], ["Typewriter", '"Courier New",Courier,monospace'],
    ["Bold", 'Impact,"Arial Black","Roboto Condensed",sans-serif'], ["Fun", '"Comic Sans MS","Chalkboard SE","Comic Neue",cursive,sans-serif']];
  function cust() { var c = null; try { c = JSON.parse(localStorage.getItem(LS_CUST) || "null"); } catch (e) {} c = c || {};
    return { bg: c.bg || "#0b1a3a", ac: c.ac || "#f5b841", tx: c.tx || "#f3f5fa", font: c.font >= 0 && c.font < FONTS.length ? +c.font : 0 }; }
  function hexOk(h) { return /^#[0-9a-f]{6}$/i.test(h); }
  function mix(a, b, w) { var A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), o = "#";
    [16, 8, 0].forEach(function (s) { var v = Math.round(((A >> s) & 255) * (1 - w) + ((B >> s) & 255) * w); o += (v < 16 ? "0" : "") + v.toString(16); }); return o; }
  var CVARS = ["--bg", "--bg2", "--s1", "--s2", "--s3", "--s4", "--ln", "--ln2", "--tx", "--tx2", "--tx3", "--red", "--red2", "--gold", "--ice", "--disp", "--ui"];
  function paintCustom(on, c) {
    var st = D.documentElement.style;
    if (!on) { CVARS.forEach(function (k) { st.removeProperty(k); }); return; }
    c = c || cust(); var f = FONTS[c.font][1];
    var v = { "--bg": c.bg, "--bg2": mix(c.bg, c.tx, .03), "--s1": mix(c.bg, c.tx, .05), "--s2": mix(c.bg, c.tx, .09), "--s3": mix(c.bg, c.tx, .14), "--s4": mix(c.bg, c.tx, .2),
      "--ln": mix(c.bg, c.tx, .1), "--ln2": mix(c.bg, c.tx, .2), "--tx": c.tx, "--tx2": mix(c.tx, c.bg, .3), "--tx3": mix(c.tx, c.bg, .5),
      "--red": c.ac, "--red2": mix(c.ac, "#ffffff", .15), "--gold": c.ac, "--ice": mix(c.ac, c.tx, .4), "--disp": f, "--ui": f };
    for (var k in v) st.setProperty(k, v[k]);
    var meta = D.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute("content", c.bg);
  }
  var cmod = null, cfi = 0, cdraft = null;
  function custHTML() {
    var c = cdraft;
    function row(title, list, key) {
      return '<div class="ct-r"><b>' + title + '</b><div class="ct-sw">' + list.map(function (x, i) {
        var sel = key === "font" ? c.font === i : c[key].toLowerCase() === x[1];
        return key === "font"
          ? '<button type="button" class="ct-f ct-font' + (sel ? ' on' : '') + '" data-k="font" data-v="' + i + '" style="font-family:' + x[1].replace(/"/g, "&quot;") + '">' + x[0] + '</button>'
          : '<button type="button" class="ct-f ct-dot' + (sel ? ' on' : '') + '" data-k="' + key + '" data-v="' + x[1] + '" title="' + x[0] + '" aria-label="' + x[0] + '" style="background:' + x[1] + '"></button>';
      }).join("") + '</div></div>';
    }
    return '<div class="ct-box"><h2>Make Your Own Theme</h2><p>Changes show live behind this box.</p>' +
      row("Background", C_BG, "bg") + row("Accent", C_AC, "ac") + row("Text", C_TX, "tx") + row("Font", FONTS, "font") +
      '<div class="ct-r"><b>Exact colors (optional)</b><div class="ct-sw">' +
      ['bg', 'ac', 'tx'].map(function (k) { return '<input class="ct-f ct-hex" data-hex="' + k + '" value="' + c[k] + '" maxlength="7" autocomplete="off" autocapitalize="off" aria-label="' + k + ' hex">'; }).join("") +
      '</div></div><div class="ct-row"><button type="button" class="ct-f ct-b pri" data-act="save">Save theme</button><button type="button" class="ct-f ct-b" data-act="reset">Reset</button><button type="button" class="ct-f ct-b" data-act="cancel">Cancel</button></div></div>';
  }
  function cItems() { return cmod ? [].slice.call(cmod.querySelectorAll(".ct-f")) : []; }
  function cFocus() { var a = cItems(); if (!a.length) return; cfi = (cfi + a.length) % a.length;
    a.forEach(function (el, i) { el.classList.toggle("focus", i === cfi); }); try { a[cfi].focus({ preventScroll: false }); a[cfi].scrollIntoView({ block: "nearest" }); } catch (e) {} }
  function cRender() { var keep = cfi; cmod.innerHTML = custHTML(); cfi = keep; cFocus(); paintCustom(true, cdraft); }
  function openCustom() {
    if (!(W.CABLE_PERKS && W.CABLE_PERKS.on())) { if (W.CABLE_PERKS) W.CABLE_PERKS.nag("Make Your Own theme"); return; }
    if (modal) closePicker(true);
    D.documentElement.setAttribute("data-theme", "custom");
    cdraft = cust(); cmod = D.createElement("div"); cmod.id = "cust-theme"; cmod.setAttribute("role", "dialog"); D.body.appendChild(cmod);
    cfi = 0; cRender();
    cmod.addEventListener("click", function (ev) { var b = ev.target.closest(".ct-f"); if (!b || b.tagName === "INPUT") return; cfi = cItems().indexOf(b); cAct(b); });
    cmod.addEventListener("input", function (ev) { var k = ev.target.dataset && ev.target.dataset.hex, v = ev.target.value.trim();
      if (k && hexOk(v)) { cdraft[k] = v.toLowerCase(); paintCustom(true, cdraft); } });
  }
  function cAct(b) {
    if (b.dataset.k) { cdraft[b.dataset.k] = b.dataset.k === "font" ? +b.dataset.v : b.dataset.v; return cRender(); }
    var a = b.dataset.act;
    if (a === "reset") { try { localStorage.removeItem(LS_CUST); } catch (e) {} cdraft = cust(); return cRender(); }
    if (a === "save") { try { localStorage.setItem(LS_CUST, JSON.stringify(cdraft)); } catch (e) {} closeCustom(true); applyTheme("custom", true); toast("Your theme is saved.", 2400); return; }
    if (a === "cancel") closeCustom(false);
  }
  function closeCustom(saved) {
    if (!cmod) return; cmod.parentNode && cmod.parentNode.removeChild(cmod); cmod = null;
    if (!saved) applyTheme(currentId(), false);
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
        '<div class="tp-meta"><span class="tp-name">' + t.label + (t.member ? (perksOK(t) && !(W.CABLE_PERKS && W.CABLE_PERKS.on()) ? ' <em class="tp-perk">\ud83d\udd13 Yours</em>' : ' <em class="tp-perk">\ud83d\udd12 Cable+</em>') : '') + '</span><span class="tp-era">' + t.era + '</span></div>' +
        '<div class="tp-desc">' + t.desc + '</div>' +
      '</button>';
    }).join("");

    modal.innerHTML =
      '<div class="tp-box">' +
        '<div class="tp-hd">' +
          '<div><h2>Cable Era Themes</h2><p>' + THEMES.length + ' styles. Themes marked Cable+ unlock with a Cable+ membership.</p></div>' +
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
    if (chosen.id === "custom" && perksOK(chosen)) return openCustom();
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
    if (cmod) {
      var ck = ev.key, ckc = ev.keyCode, ae = D.activeElement, typing = ae && ae.tagName === "INPUT";
      var back = ck === "Escape" || ck === "GoBack" || ck === "BrowserBack" || ckc === 4 || ckc === 461 || ckc === 10009 || ckc === 27 || (ck === "Backspace" && !typing);
      if (typing && !/^(ArrowUp|ArrowDown|Enter)$/.test(ck) && !back) { ev.stopImmediatePropagation(); return; }
      ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
      if (ck === "ArrowRight" || ck === "ArrowDown") { cfi++; cFocus(); }
      else if (ck === "ArrowLeft" || ck === "ArrowUp") { cfi--; cFocus(); }
      else if (ck === "Enter" || ck === " " || ckc === 13 || ckc === 23) { var it = cItems()[cfi]; if (it && it.tagName !== "INPUT") cAct(it); }
      else if (back) closeCustom(false);
      return;
    }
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
        if (cmod) { closeCustom(false); return "handled"; }
        if (modal) { closePicker(false); return "handled"; }
        return cb.apply(this, arguments);
      };
      W.__cableBack.__thm = 1;
    }
  }
  setInterval(hookBack, 700);

  // Initialize from ?theme=... query param or localStorage
  (function init() {
    var m = /[?&]theme=([^&]+)/i.exec(location.search), tq = /[?&]timemachine=([01])(&|$)/.exec(location.search);
    /* 2026-12-25 Time Machine '95: ?timemachine=1 turns it on (Cable+ only), ?timemachine=0 turns it off (back to the look you had before) */
    if (tq && !m) {
      var tcur = currentId();
      if (tq[1] === "1") { if (perksOK(findTheme("timemachine"))) { if (tcur !== "timemachine") { try { localStorage.setItem("cable_tm_prev", tcur); } catch (e) {} } m = [0, "timemachine"]; } }
      else if (tcur === "timemachine") { var tp = "modern"; try { tp = localStorage.getItem("cable_tm_prev") || "modern"; } catch (e) {} m = [0, tp === "timemachine" ? "modern" : tp]; }
    }
    if (m) { var q0 = findTheme(normalize(decodeURIComponent(m[1]))); applyTheme(perksOK(q0) ? q0.id : "modern", true); }
    else { var c0 = findTheme(currentId()); applyTheme(perksOK(c0) ? c0.id : "modern", perksOK(c0)); }
  })();


  // ---- Logo picker (2026-12-15): New logo, Rusted Steel logo or Original logo, free for everyone ----
  var LS_LOGO = "cable_logo";
  var LOGOS = [["auto", "Match theme", ""], ["new", "New (Porcelain)", "cable-logo.png"], ["rust", "Rusted Steel", "cable-logo-rust.png"], ["original", "Original", "cable-logo-modern.png"]];
  function logoIdx() { var v = "auto"; try { v = localStorage.getItem(LS_LOGO) || "auto"; } catch (e) {} for (var i = 0; i < LOGOS.length; i++) if (LOGOS[i][0] === v) return i; return 0; }
  function applyLogo() {
    var L = LOGOS[logoIdx()], st = D.getElementById("cable-logo-pick");
    /* 2026-12-22 marble default: a picked logo (made for dark screens) sits on a graphite chip there (beta.css html.lgpick) */
    try { var hc = D.documentElement.classList; if (L[2]) hc.add("lgpick"); else hc.remove("lgpick"); } catch (e) {}
    if (!L[2]) { if (st) st.remove(); }
    else { if (!st) { st = D.createElement("style"); st.id = "cable-logo-pick"; (D.head || D.documentElement).appendChild(st); }
      st.textContent = "html img.nv-logo,html img.brand{content:url(" + L[2] + ")!important}"; }
    var rv = D.querySelector('[data-set="logo"] .set-v'); if (rv) rv.textContent = L[1];
  }
  function cycleLogo() { var i = (logoIdx() + 1) % LOGOS.length; try { localStorage.setItem(LS_LOGO, LOGOS[i][0]); } catch (e) {} applyLogo();
    return LOGOS[i][1]; }
  W.CABLE_LOGO = { LOGOS: LOGOS, label: function () { return LOGOS[logoIdx()][1]; }, cycle: cycleLogo, set: function (id) { try { localStorage.setItem(LS_LOGO, id); } catch (e) {} applyLogo(); }, apply: applyLogo };
  applyLogo();

  W.CABLE_THEME = {
    THEMES: THEMES,
    get: currentId,
    label: function () { return findTheme(currentId()).label; },
    set: function (id) { return applyTheme(id, true); },
    cycle: cycleTheme,
    open: openPicker,
    close: function () { closePicker(false); },
    customize: openCustom,
    isOpen: function () { return !!modal || !!cmod; }
  };
})(window, document);
