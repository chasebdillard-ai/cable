/* Cable+: custom bugs for your own 24/7 channels (2026-12-19, Chase).
   A member uploads a logo (any image from the device) for each of My Channels 9999, 9998 and 9997 (ids mychannel,
   mychannel2, mychannel3). It is trimmed of empty transparent edges and shrunk in the browser (canvas, 256 px on the
   long side, WebP or PNG data URL, normally 5 to 40 KB) and kept in localStorage "cable_mybug":
     {<id>: {d: dataURL, t: ms, w: 0|1 (white see-through corner bug), ar: aspect}}  a removal is {t} with no d.
   It shows as that channel's logo in the guide and as the corner bug on playback, like a real network: wrapping
   CABLE_PERKS.addOwn() gives the channel a live.json-style logos entry ["l", ar, ar, 0], and app.js _() asks
   CABLE_MYBUG(id) for the picture first. Bug conventions follow app.css: a color bug at .72 with the soft
   drop shadow (#bug.cb), or the white see-through version at the network bugs' .85.
   Follows the member across web devices inside the sync.js payload (merged per channel, newest wins).
   Loaded right after perks.js and before app.js. ES5. */
(function (W, D) {
  "use strict";
  if (W.CableMyBug) return;
  var KEY = "cable_mybug", IDS = ["mychannel", "mychannel2", "mychannel3"], MAXS = 256, MAXB = 150000, LIVE = null;

  function read() { try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function okD(d) { return typeof d === "string" && d.length < 400000 && /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(d); }
  function get(id) { var o = read()[id]; return o && okD(o.d) ? o : null; }
  function slotId(k) { return IDS[Math.max(0, Math.min(2, +k || 0))]; }
  function perksOn() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  // Points Shop "Retro channel bug pack": six retro corner bugs drawn here (original art, the channel number in period styles)
  var RETRO = [["vhs", "VHS blue"], ["uhf", "UHF rainbow"], ["neon", "Neon \u201985"], ["chrome", "Chrome \u201992"], ["local", "Local news"], ["crt", "Green CRT"]];
  function retroBug(style, num) {
    var c = D.createElement("canvas"); c.width = 320; c.height = 160; var g = c.getContext("2d"); if (!g) return "";
    var t = String(num), r = function (x, y, w, h, rad) { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
    g.textAlign = "center"; g.textBaseline = "middle";
    if (style === "vhs") { g.fillStyle = "#1638c8"; r(8, 24, 304, 112, 14); g.fill(); g.fillStyle = "#fff"; g.font = "bold 78px Arial,sans-serif"; g.fillText(t, 160, 82); }
    else if (style === "uhf") { ["#e8173f", "#ff8a00", "#ffd200", "#3ddc84", "#1e88e5"].forEach(function (col, i) { g.fillStyle = col; g.fillRect(8, 30 + i * 20, 70, 20); }); g.fillStyle = "#fff"; g.font = "bold italic 84px Arial,sans-serif"; g.fillText(t, 196, 82); }
    else if (style === "neon") { g.strokeStyle = "#ff3fb4"; g.lineWidth = 8; g.shadowColor = "#ff3fb4"; g.shadowBlur = 18; r(14, 28, 292, 104, 52); g.stroke(); g.fillStyle = "#7ff7ff"; g.shadowColor = "#7ff7ff"; g.font = "bold 76px 'Courier New',monospace"; g.fillText(t, 160, 82); }
    else if (style === "chrome") { var gr = g.createLinearGradient(0, 30, 0, 130); gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.48, "#9aa3ad"); gr.addColorStop(0.52, "#4b535c"); gr.addColorStop(1, "#d9dee3"); g.fillStyle = gr; g.font = "bold italic 96px Georgia,serif"; g.lineWidth = 4; g.strokeStyle = "#1b1f24"; g.strokeText(t, 160, 84); g.fillText(t, 160, 84); }
    else if (style === "local") { g.fillStyle = "#fff"; g.beginPath(); g.arc(80, 80, 62, 0, Math.PI * 2); g.fill(); g.fillStyle = "#c8102e"; g.font = "bold 64px Arial,sans-serif"; g.fillText(t.slice(-2), 80, 82); g.fillStyle = "#fff"; g.font = "bold 40px Arial,sans-serif"; g.textAlign = "left"; g.fillText("NEWS", 156, 82); }
    else { g.fillStyle = "#032b12"; r(8, 24, 304, 112, 10); g.fill(); g.fillStyle = "#39ff6a"; g.shadowColor = "#39ff6a"; g.shadowBlur = 10; g.font = "bold 70px 'Courier New',monospace"; g.fillText("CH " + t.slice(-2), 160, 82); }
    try { return c.toDataURL("image/png"); } catch (e) { return ""; }
  }

  function toast(m, ms) { try { if (W.CX && W.CX.toast) return W.CX.toast(m, ms); } catch (e) {} var t = D.getElementById("toast"); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // app.js _(): the picture for a channel logo / corner bug, or "" for the normal logos/<id>.png
  W.CABLE_MYBUG = function (id) { if (!id || String(id).indexOf("mychannel") !== 0) return ""; var o = get(id); return o ? o.d : ""; };

  // white see-through choice: a class on <html> per channel, read by the CSS below
  function paintCls() {
    var all = read(), H = D.documentElement;
    IDS.forEach(function (id) { var o = all[id]; H.classList.toggle("mb-w-" + id, !!(o && okD(o.d) && o.w)); });
  }
  function logos(live) {
    if (!live) return;
    if (!live.logos || typeof live.logos !== "object") live.logos = {};
    IDS.forEach(function (id) {
      var o = get(id);
      if (o) { var ar = Math.max(0.3, Math.min(6, +o.ar || 1)), e = ["l", ar, ar, 0]; e._mb = 1; live.logos[id] = e; }
      else if (live.logos[id] && live.logos[id]._mb) delete live.logos[id];
    });
  }
  // wrap the Cable+ hook app.js calls with the lineup (it adds the member's channels to it)
  function hook() {
    var P = W.CABLE_PERKS;
    if (!P || !P.addOwn || P.addOwn._mb) return;
    var orig = P.addOwn;
    P.addOwn = function (list, live) { var r = orig.apply(this, arguments); try { LIVE = live; logos(live); } catch (e) {} return r; };
    P.addOwn._mb = 1;
  }
  hook();
  try {
    var css = D.createElement("style");
    css.textContent =
      '#bug[data-id^="mychannel"]{opacity:.72}' +
      '#bug[data-id^="mychannel"] img{filter:drop-shadow(0 0 .15em rgba(0,0,0,.35))}' +
      IDS.map(function (id) { return 'html.mb-w-' + id + ' #bug[data-id="' + id + '"]{opacity:.85}html.mb-w-' + id + ' #bug[data-id="' + id + '"] img{filter:brightness(0) invert(1) drop-shadow(0 0 .12em rgba(0,0,0,.45))}'; }).join("") +
      '.mb-prev{display:flex;gap:12px;align-items:stretch}' +
      '.mb-g,.mb-s{flex:1;min-height:96px;border-radius:12px;display:flex;align-items:center;justify-content:center;padding:12px;position:relative;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14)}' +
      '.mb-s{background:linear-gradient(135deg,#2b3a55,#5b4a3a 60%,#1d2b44);align-items:flex-end;justify-content:flex-end}' +
      '.mb-g img{max-width:100%;max-height:64px;object-fit:contain}' +
      '.mb-s img{max-width:34%;max-height:36px;object-fit:contain;opacity:.72;filter:drop-shadow(0 0 .15em rgba(0,0,0,.35))}' +
      '.mb-s.w img{opacity:.85;filter:brightness(0) invert(1) drop-shadow(0 0 .12em rgba(0,0,0,.45))}' +
      '.mb-cap{position:absolute;left:10px;top:8px;font:700 11px/1 var(--ff-ui,Inter,sans-serif);color:#cbd5e1;letter-spacing:.06em;text-transform:uppercase}' +
      '.mb-none{color:#94a3b8;font-size:13px}.mb-st{font-size:12.5px;color:#a5b4fc;min-height:16px}';
    (D.head || D.documentElement).appendChild(css);
  } catch (e) {}
  paintCls();

  /* ---------- image -> small data URL ---------- */
  function load(file) {
    return new Promise(function (ok, no) {
      if (!file || !/^image\//.test(file.type || "") && !/\.(png|jpe?g|webp|gif|svg|bmp|avif|heic)$/i.test(file.name || "")) return no(new Error("That file isn't a picture."));
      if (file.size > 25e6) return no(new Error("That picture is too big (25 MB max)."));
      var fr = new FileReader();
      fr.onerror = function () { no(new Error("Couldn't read that file.")); };
      fr.onload = function () {
        var im = new Image();
        im.onload = function () { ok(im); };
        im.onerror = function () { no(new Error("This browser can't open that picture. Try a PNG or JPG.")); };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function canvas(w, h) { var c = D.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  // trim fully transparent edges so the bug fills its corner box like the network logos do
  function trim(c) {
    var x = c.getContext("2d"), w = c.width, h = c.height, a;
    try { a = x.getImageData(0, 0, w, h).data; } catch (e) { return { x: 0, y: 0, w: w, h: h }; }
    var x0 = w, y0 = h, x1 = -1, y1 = -1, i, j;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) if (a[(j * w + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    if (x1 < 0) return null;
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  function encode(c) {
    var d = "";
    try { d = c.toDataURL("image/webp", 0.86); } catch (e) {}
    if (d.indexOf("data:image/webp") !== 0) { try { d = c.toDataURL("image/png"); } catch (e) { d = ""; } }
    return d;
  }
  function shrink(im) {
    var W0 = im.naturalWidth || im.width, H0 = im.naturalHeight || im.height;
    if (!W0 || !H0) throw new Error("That picture is empty.");
    var f = Math.min(1, 640 / Math.max(W0, H0)), c1 = canvas(W0 * f, H0 * f), g1 = c1.getContext("2d");
    g1.imageSmoothingQuality = "high";
    g1.drawImage(im, 0, 0, c1.width, c1.height);
    var b = trim(c1);
    if (!b) throw new Error("That picture is fully transparent.");
    var side = MAXS, d = "", c2;
    for (var tries = 0; tries < 4; tries++) {
      var s = Math.min(1, side / Math.max(b.w, b.h));
      c2 = canvas(b.w * s, b.h * s);
      var g2 = c2.getContext("2d");
      g2.imageSmoothingQuality = "high";
      g2.drawImage(c1, b.x, b.y, b.w, b.h, 0, 0, c2.width, c2.height);
      d = encode(c2);
      if (d && d.length <= MAXB / 2) break;
      side = Math.round(side * 0.75);
    }
    if (!okD(d) || d.length > MAXB) throw new Error("Couldn't shrink that picture enough. Try a simpler logo.");
    return { d: d, ar: Math.round(c2.width / c2.height * 1000) / 1000 };
  }

  function save(id, o) {
    var all = read();
    all[id] = o;
    if (!write(all)) { toast("Not enough room on this device to save the logo"); return false; }
    paintCls(); try { logos(LIVE); } catch (e) {}
    return true;
  }

  /* ---------- the panel ---------- */
  var box = null;
  function close() { if (box && box.parentNode) box.parentNode.removeChild(box); box = null; }
  function open(slot) {
    if (!perksOn() && !playOwns("bugpack")) { try { W.CABLE_PERKS.nag("Custom channel bugs"); } catch (e) { toast("Custom channel bugs are part of Cable+"); } return; }
    close();
    var k = Math.max(0, Math.min(2, +slot || 0)), id = slotId(k), num = 9999 - k, own = null;
    try { own = W.CABLE_PERKS.owns()[k]; } catch (e) {}
    var ov = D.createElement("div");
    ov.className = "cp-ov"; ov.id = "cable-mybug"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true");
    D.body.appendChild(ov); box = ov;
    function paint(msg) {
      var o = get(id);
      ov.innerHTML = '<div class="cp-box"><div class="cp-hd"><div><h2>\ud83c\udfa8 Channel ' + num + ' logo &amp; bug</h2>' +
        '<p>' + esc(own && own.name || "My Channel " + (k + 1)) + ': upload a logo from this device. It shows in the guide and in the corner while it plays, like a real network.</p></div>' +
        '<button type="button" class="cp-x" data-mb="x" aria-label="Close">\u2715</button></div>' +
        '<div class="mb-prev"><div class="mb-g"><span class="mb-cap">Guide</span>' + (o ? '<img alt="" src="' + o.d + '">' : '<span class="mb-none">Cable default</span>') + '</div>' +
        '<div class="mb-s' + (o && o.w ? " w" : "") + '"><span class="mb-cap">Corner bug</span>' + (o ? '<img alt="" src="' + o.d + '">' : '<span class="mb-none">none</span>') + '</div></div>' +
        '<div class="mb-st">' + esc(msg || (own && own.src ? "" : "Tip: set up channel " + num + " under My Channels so it's in your guide.")) + '</div>' +
        '<div class="pk-row" style="flex-wrap:wrap">' +
          '<button type="button" class="pk-b pk-f pri" data-mb="pick">\ud83d\udcc1 ' + (o ? "Change logo" : "Upload logo") + '</button>' +
          (o ? '<button type="button" class="pk-b pk-f" data-mb="style">' + (o.w ? "Bug: white see-through \u00b7 switch to color" : "Bug: full color \u00b7 switch to white") + '</button>' +
               '<button type="button" class="pk-b pk-f" data-mb="del">Remove logo (back to default)</button>' : "") +
        '</div>' + (playOwns("bugpack") ? '<div class="mb-st">Retro bug pack</div><div class="pk-row" style="flex-wrap:wrap">' + RETRO.map(function (x) { return '<button type="button" class="pk-b pk-f" data-mb="retro:' + x[0] + '">\ud83d\udcfc ' + x[1] + "</button>"; }).join("") + "</div>" : "") +
        '<input type="file" accept="image/*" hidden data-mb="file"></div>';
      var b = ov.querySelector(".pk-b.pri"); if (b) try { b.focus(); } catch (e) {}
    }
    paint();
    ov.addEventListener("click", function (ev) {
      if (ev.target === ov) return close();
      var el = ev.target.closest("[data-mb]"); if (!el) return;
      var a = el.getAttribute("data-mb"), o = get(id);
      if (a === "x") return close();
      if (a === "pick") return ov.querySelector('[data-mb="file"]').click();
      if (a.indexOf("retro:") === 0) { var d0 = retroBug(a.slice(6), num); if (!okD(d0)) return paint("Couldn't draw that bug on this device."); if (save(id, { d: d0, t: Date.now(), w: 0, ar: 2 })) { paint("Retro bug saved. Updating your guide\u2026"); setTimeout(function () { location.reload(); }, 1200); } return; }
      if (a === "style" && o) { o.w = o.w ? 0 : 1; o.t = Date.now(); save(id, o); return paint(o.w ? "Corner bug is now white and see-through." : "Corner bug is now full color."); }
      if (a === "del") { save(id, { t: Date.now() }); toast("Channel " + num + " is back to the default look"); paint(); return setTimeout(function () { location.reload(); }, 900); }
    });
    ov.addEventListener("change", function (ev) {
      var f = ev.target && ev.target.files && ev.target.files[0]; if (!f) return;
      paint("Shrinking your logo\u2026");
      load(f).then(function (im) {
        var r = shrink(im), prev = get(id);
        if (!save(id, { d: r.d, t: Date.now(), w: prev && prev.w ? 1 : 0, ar: r.ar })) return paint("Couldn't save it on this device.");
        paint("Saved (" + Math.round(r.d.length * 3 / 4 / 1024) + " KB). Updating your guide\u2026");
        toast("Channel " + num + " has its new logo \u2713", 2600);
        setTimeout(function () { location.reload(); }, 1400);
      }).catch(function (e) { paint(e && e.message || "Couldn't use that picture."); });
    });
  }
  D.addEventListener("keydown", function (ev) { if (box && (ev.key === "Escape" || ev.key === "Backspace" && !/INPUT|TEXTAREA/.test((ev.target || {}).tagName || ""))) { ev.preventDefault(); close(); } }, true);

  // sync.js: a received cable_mybug value, merged per channel (newest change wins). Returns how many changed.
  function merge(raw) {
    var inc; try { inc = typeof raw === "string" ? JSON.parse(raw) : raw; } catch (e) { return 0; }
    if (!inc || typeof inc !== "object") return 0;
    var all = read(), n = 0;
    IDS.forEach(function (id) {
      var r = inc[id], l = all[id];
      if (!r || typeof r !== "object" || !(+r.t > 0)) return;
      if (r.d != null && !okD(r.d)) return;
      if (l && +l.t >= +r.t) return;
      all[id] = r.d ? { d: r.d, t: +r.t, w: r.w ? 1 : 0, ar: Math.max(0.3, Math.min(6, +r.ar || 1)) } : { t: +r.t };
      n++;
    });
    if (n) { write(all); paintCls(); try { logos(LIVE); } catch (e) {} }
    return n;
  }

  W.CableMyBug = { open: open, close: close, get: get, merge: merge, ids: IDS };
})(window, document);
