/* Cable Profiles (2026-12-14, free for everyone). Up to 6 profiles per device, Netflix-style "Who's watching?" on launch
   when there is more than one. Each profile keeps its own favorites, recently viewed, Continue Watching / resume points,
   reminders (show alerts), DVR recordings list, hidden channels, theme and settings.
   How: app.js keys all per-user data with Cn() ("cable_fav_<id>", "cable_dvr_<id>", "cable_resume_<id>" ...). Cn() now adds
   CABLE_PROFILES.sfx(): "" for the first profile (so all existing data simply IS the first profile, nothing moves) and
   "~p2", "~p3"... for the others. Device-level settings that should follow the profile (theme, cable_set, captions, last
   channel...) are swapped in and out of localStorage on a switch, then the page reloads so every module re-reads them.
   Cable+ membership stays per device. Loaded BEFORE app.js, after ext.js. */
(function (W, D) {
  "use strict";
  if (W.CABLE_PROFILES || !W.CX) return;
  var CX = W.CX, LS = "cable_profiles", SNAP = "cable_pf_snap_", MAX = 6, MAXP = 10;
  /* 2026-12-24 Avatar & Profile Pack (Cable+): members get up to 10 profiles (free stays at 6) and a set of animated avatars.
     If Cable+ ends, the profiles past the first 6 are hidden (never deleted) and come back with Cable+; an animated avatar
     falls back to the profile's regular one. */
  function plusOn() { try { return !!(W.CABLE_PERKS && W.CABLE_PERKS.on()); } catch (e) { return false; } }
  function playOwns(k) { try { if (W.CABLE_PLAY && W.CABLE_PLAY.owns) return W.CABLE_PLAY.owns(k); var e = JSON.parse(localStorage.getItem("cable_play_ent") || "null"), s = JSON.parse(localStorage.getItem("hvplus_session") || "null"), u = e && e.unlocks && e.unlocks[k]; if (!u || !s || !s.user || String(s.user.id).toLowerCase() !== e.uid) return false; return typeof u !== "object" || !u.until || u.until > Date.now(); } catch (x) { return false; } } // Points Shop unlocks (play.js)
  function axOn() { return plusOn() || playOwns("frame"); } // animated avatars: Cable+ or the Points Shop unlock
  function maxN() { return plusOn() ? MAXP : MAX; }
  function vis() { return plusOn() ? st.list.slice() : st.list.slice(0, MAX); }
  function hiddenN() { return Math.max(0, st.list.length - vis().length); }
  var AVX = [["fire", "\ud83d\udd25"], ["party", "\ud83e\udd73"], ["ufo", "\ud83d\udef8"], ["rocket", "\ud83d\ude80"], ["unicorn", "\ud83e\udd84"], ["ghost", "\ud83d\udc7b"], ["star", "\ud83c\udf1f"], ["disco", "\ud83e\udea9"], ["robot", "\ud83e\udd16"], ["heart", "\ud83d\udc96"], ["wave", "\ud83d\udc4b"], ["tv", "\ud83d\udcfa"]];
  function axOf(id) { for (var i = 0; i < AVX.length; i++) if (AVX[i][0] === id) return AVX[i]; return null; }
  var PK = ["cable_set", "cable_theme", "cable_theme_custom", "cable_cc", "cable_chid", "cable_ticker_mode", "cable_ambi", "cable_bgaudio", "cable_pip_pos", "cable_a11y", "cable_guidef"];
  var AV = ["\ud83d\ude00", "\ud83d\ude0e", "\ud83e\udd20", "\ud83e\uddb8", "\ud83e\uddd9", "\ud83d\udc7d", "\ud83e\udd16", "\ud83d\udc36", "\ud83d\udc31", "\ud83e\udd8a", "\ud83d\udc3c", "\ud83e\udd81", "\ud83d\udc38", "\ud83e\udd84", "\ud83d\udc19", "\u26bd", "\ud83c\udfae", "\ud83c\udfb8", "\ud83c\udf55", "\u2b50"];
  var COL = ["#e8173f", "#f5b841", "#3ddc97", "#7cc4ff", "#a66bff", "#ff7ac6", "#ff8a3d", "#2a3149"];
  var NAMES = ["Mom", "Dad", "Kids", "Guest", "Family"];
  var st = load();

  function load() {
    var s = CX.read(LS, null);
    if (!s || !s.list || !s.list.length) {
      var nm = CX.read("cable_perks_name", "") || "Main";
      s = { list: [{ id: "p1", name: String(nm).slice(0, 20), av: AV[0], col: COL[0] }], act: "p1", pin: "", n: 1 };
    }
    if (!s.list.some(function (p) { return p.id === s.act; })) s.act = s.list[0].id;
    return s;
  }
  function save() { CX.write(LS, st); }
  function get(id) { for (var i = 0; i < st.list.length; i++) if (st.list[i].id === id) return st.list[i]; return null; }
  function cur() { return get(st.act) || st.list[0]; }
  function sfx() { return st.act === "p1" ? "" : "~" + st.act; }
  function esc(s) { return CX.esc(s); }

  /* ---------- switching ---------- */
  function snapOut(id) { var o = {}; PK.forEach(function (k) { try { o[k] = localStorage.getItem(k); } catch (e) {} }); CX.write(SNAP + id, o); }
  function snapIn(id) {
    var o = CX.read(SNAP + id, null) || {};
    PK.forEach(function (k) { try { o[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, o[k]); } catch (e) {} });
  }
  function doSwitch(id) {
    if (id === st.act) { picked(); return; }
    snapOut(st.act); snapIn(id); st.act = id; save(); picked();
    CX.toast("Switching to " + (get(id) || {}).name + "\u2026", 4000);
    setTimeout(function () { location.reload(); }, 250);
  }
  function switchTo(id) {
    if (id === st.act) return doSwitch(id);
    // Kids profiles need the parent PIN to leave (kids feature registers "pf-leave")
    if (W.cbH("pf-leave", cur(), get(id), function () { doSwitch(id); })) return;
    doSwitch(id);
  }
  function picked() { try { sessionStorage.setItem("cable_pf_ok", "1"); } catch (e) {} }

  /* ---------- picker ---------- */
  var pick = null, edit = false;
  var IMGRE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
  function okImg(u) { return typeof u === "string" && u.length < 40000 && IMGRE.test(u); }
  function face(p) { var ax = p.ax && axOn() && !okImg(p.img) ? axOf(p.ax) : null; if (ax) return '<span class="pf-ax pf-ax-' + ax[0] + '" aria-hidden="true">' + ax[1] + "</span>"; return okImg(p.img) ? '<img class="pf-ph" src="' + p.img + '" alt="" style="position:absolute;top:0;left:0;width:100%;height:100%;object-fit:cover;border-radius:inherit">' : esc(p.av || AV[0]); }
  // device photo -> 192px square JPEG data URL (small enough for localStorage + profile sync)
  function readPhoto(file, cb) {
    if (!file || !/^image\//.test(file.type || "image/")) { CX.toast("Pick a photo."); return; }
    var fr = new FileReader();
    fr.onerror = function () { CX.toast("Couldn\u2019t read that photo."); };
    fr.onload = function () {
      var im = new Image();
      im.onerror = function () { CX.toast("That photo type isn\u2019t supported. Try a JPG or PNG."); };
      im.onload = function () {
        try {
          var S = 192, c = D.createElement("canvas"); c.width = S; c.height = S;
          var w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, m = Math.min(w, h);
          c.getContext("2d").drawImage(im, (w - m) / 2, (h - m) / 2, m, m, 0, 0, S, S);
          var q = 0.8, u = c.toDataURL("image/jpeg", q);
          while (u.length > 30000 && q > 0.4) { q -= 0.1; u = c.toDataURL("image/jpeg", q); }
          if (!okImg(u)) { CX.toast("Couldn\u2019t use that photo."); return; }
          cb(u);
        } catch (e) { CX.toast("Couldn\u2019t use that photo."); }
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  }
  W.CABLE_PFFACE = function (p) { return face(p || {}); };
  function avHTML(p, extra) { return '<span class="pf-av" style="background:' + esc(p.col || COL[0])+'">' + face(p) + (p.kids ? '<span class="pf-kid">KIDS</span>' : "") + (playOwns("frame") ? '<span class="pf-fr" aria-hidden="true"></span>' : "") + (extra || "") + "</span>"; }
  function pickHTML() {
    var h = '<div class="cx-h">' + (edit ? "Manage profiles" : "Who's watching?") + '</div><div class="pf-grid">';
    vis().forEach(function (p) {
      h += '<button type="button" class="cx-f pf-t' + (p.id === st.act ? " pf-cur cx-auto" : "") + (edit ? " pf-edit" : "") + '" data-p="' + p.id + '" aria-label="' + esc(p.name) + '">' + avHTML(p) + '<span class="pf-nm">' + esc(p.name) + "</span></button>";
    });
    if (st.list.length < maxN()) h += '<button type="button" class="cx-f pf-t pf-add" data-p="+" aria-label="Add profile"><span class="pf-av">+</span><span class="pf-nm">Add profile</span></button>';
    if (hiddenN()) h += '</div><div class="cx-sub" style="text-align:center;margin:.6rem 0 0">\u2726 ' + hiddenN() + (hiddenN() === 1 ? " more profile is" : " more profiles are") + ' saved for when Cable+ is back (members get up to ' + MAXP + ' profiles).';
    else if (!plusOn() && st.list.length >= MAX) h += '</div><div class="cx-sub" style="text-align:center;margin:.6rem 0 0">\u2726 Cable+ members get up to ' + MAXP + ' profiles and animated avatars.';
    h += '</div><div class="cx-row" style="justify-content:center"><button type="button" class="cx-f cx-b" data-a="manage">' + (edit ? "\u2714 Done" : "\u270e Manage profiles") + "</button></div>";
    return h;
  }
  function openPicker(manage) {
    edit = !!manage;
    if (pick && pick.open) { pick.render(pickHTML()); return; }
    pick = CX.modal({ cls: "cx-who", label: "Who's watching", sticky: true,
      back: function () { if (edit) { edit = false; pick.render(pickHTML()); return; } picked(); pick.close(); },
      onClose: function () { pick = null; } });
    pick.render(pickHTML());
    pick.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-p],[data-a]"); if (!b) return;
      if (b.dataset.a === "manage") { edit = !edit; pick.render(pickHTML()); return; }
      var id = b.dataset.p;
      if (id === "+") return guardParent(function () { editor(null); });
      if (edit) return guardParent(function () { editor(get(id)); }, get(id));
      switchTo(id);
    });
  }
  // Changing profiles from inside a Kids profile needs the parent PIN (kids feature registers "pf-guard").
  function guardParent(fn, p) { if (W.cbH("pf-guard", cur(), p, fn)) return; fn(); }

  /* ---------- editor ---------- */
  function editor(p) {
    var isNew = !p, d = p ? JSON.parse(JSON.stringify(p)) : { id: "", name: "", av: AV[(st.list.length * 3) % AV.length], col: COL[st.list.length % COL.length], kids: false };
    var m = CX.modal({ label: isNew ? "Add profile" : "Edit profile" });
    function html() {
      var h = '<div class="cx-h">' + (isNew ? "Add a profile" : "Edit profile") + '</div>' +
        '<div style="display:flex;align-items:center;gap:1rem;margin:.4rem 0 .2rem">' + avHTML(d).replace('class="pf-av"', 'class="pf-av" style="width:72px;height:72px;font-size:2.4rem;flex:none;background:' + esc(d.col) + '"') +
        '<input class="cx-in cx-f" id="pf-name" maxlength="20" placeholder="Name" value="' + esc(d.name) + '" autocomplete="off"></div>';
      if (CX.isTV()) h += '<div class="cx-row">' + NAMES.concat(["Profile " + (st.list.length + (isNew ? 1 : 0))]).map(function (n) { return '<button type="button" class="cx-f cx-b" data-nm="' + esc(n) + '">' + esc(n) + "</button>"; }).join("") + "</div>";
      h += '<span class="cx-lbl">Photo</span><div class="cx-row">' + (CX.isTV() ? '<span class="cx-sub" style="margin:0">Add a photo from your phone or computer. It shows here after you sync profiles.</span>' : '<button type="button" class="cx-f cx-b" data-ph="pick">\ud83d\udcf7 ' + (okImg(d.img) ? 'Change photo' : 'Choose a photo') + '</button>') + (okImg(d.img) ? '<button type="button" class="cx-f cx-b" data-ph="rm">Remove photo</button>' : '') + '</div>';
      h += '<span class="cx-lbl">' + (okImg(d.img) ? 'Or pick an avatar' : 'Avatar') + '</span><div class="pf-opts">' + AV.map(function (a) { return '<button type="button" class="cx-f pf-opt' + (a === d.av ? " sel" : "") + '" data-av="' + a + '">' + a + "</button>"; }).join("") + "</div>";
      h += '<span class="cx-lbl">Animated avatars \u2726 Cable+</span><div class="pf-opts">' + AVX.map(function (a) { return '<button type="button" class="cx-f pf-opt pf-axo' + (a[0] === d.ax ? " sel" : "") + (axOn() ? "" : " lk") + '" data-ax="' + a[0] + '" aria-label="Animated ' + a[0] + '"><span class="pf-ax pf-ax-' + a[0] + '">' + a[1] + "</span></button>"; }).join("") + "</div>";
      h += '<span class="cx-lbl">Color</span><div class="pf-opts">' + COL.map(function (c) { return '<button type="button" class="cx-f pf-opt' + (c === d.col ? " sel" : "") + '" data-col="' + c + '" style="background:' + c + '" aria-label="Color ' + c + '"></button>'; }).join("") + "</div>";
      h += W.cbH("pf-editor-extra", d, isNew) || "";
      h += '<div class="cx-row" style="margin-top:1.1rem"><button type="button" class="cx-f cx-b pri" data-e="save">Save</button><button type="button" class="cx-f cx-b" data-e="cancel">Cancel</button>' +
        (!isNew && d.id !== "p1" ? '<button type="button" class="cx-f cx-b warn" data-e="del">\ud83d\uddd1 Delete</button>' : "") + "</div>" +
        (!isNew && d.id === "p1" ? '<div class="cx-sub" style="margin:.4rem 0 0">This is the main profile. It holds this device\u2019s original favorites, recordings and history, so it can\u2019t be deleted.</div>' : "");
      return h;
    }
    function keepName() { var i = m.box.querySelector("#pf-name"); if (i) d.name = i.value; }
    function re(sel) { keepName(); m.render(html(), sel); }
    m.render(html(), "#pf-name");
    if (!CX.isTV()) setTimeout(function () { var i = m.box.querySelector("#pf-name"); if (i && isNew) try { i.focus(); } catch (e) {} }, 60);
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-nm],[data-av],[data-ax],[data-col],[data-e],[data-x],[data-ph]"); if (!b) return;
      if (b.dataset.ax) { if (!axOn()) { m.close(); return CX.nag("Animated avatars"); } d.ax = d.ax === b.dataset.ax ? "" : b.dataset.ax; d.img = ""; return re('[data-ax="' + b.dataset.ax + '"]'); }
      if (b.dataset.ph === "rm") { d.img = ""; return re('[data-ph="pick"]'); }
      if (b.dataset.ph === "pick") {
        var fi = D.createElement("input"); fi.type = "file"; fi.accept = "image/*"; fi.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0";
        fi.onchange = function () { var f = fi.files && fi.files[0]; if (fi.parentNode) fi.parentNode.removeChild(fi); if (f) readPhoto(f, function (u) { d.img = u; re('[data-ph="pick"]'); }); };
        D.body.appendChild(fi); fi.click(); return;
      }
      if (b.dataset.nm) { d.name = b.dataset.nm; m.box.querySelector("#pf-name").value = d.name; return; }
      if (b.dataset.av) { d.av = b.dataset.av; d.img = ""; d.ax = ""; return re('[data-av="' + d.av + '"]'); }
      if (b.dataset.col) { d.col = b.dataset.col; return re('[data-col="' + d.col + '"]'); }
      if (b.dataset.x) { keepName(); var r = W.cbH("pf-editor-act", b.dataset.x, d, isNew, function (sel) { re(sel); }); if (r) return; }
      var e = b.dataset.e;
      if (e === "cancel") return m.close();
      if (e === "save") {
        keepName(); d.name = String(d.name || "").replace(/[<>]/g, "").trim().slice(0, 20);
        if (!d.name) { CX.toast("Give the profile a name."); return; }
        if (isNew) { st.n = Math.max(st.n || 1, st.list.reduce(function (a, q) { return Math.max(a, +String(q.id).slice(1) || 1); }, 1)) + 1; d.id = "p" + st.n; st.list.push(d); }
        else { var o = get(d.id); for (var k in d) o[k] = d[k]; }
        save(); m.close(); CX.toast(isNew ? "Profile added: " + d.name : "Saved");
        if (pick && pick.open) pick.render(pickHTML(), '[data-p="' + d.id + '"]');
        CX.settingsRe("profiles");
        return;
      }
      if (e === "del") {
        var c = CX.modal({ label: "Delete profile" });
        c.render('<div class="cx-h">Delete ' + esc(d.name) + '?</div><div class="cx-sub">Their favorites, recordings list, history, reminders and settings on this device are removed. This can\u2019t be undone.</div><div class="cx-row"><button type="button" class="cx-f cx-b warn" data-y="1">Delete</button><button type="button" class="cx-f cx-b cx-auto" data-y="0">Keep</button></div>');
        c.box.addEventListener("click", function (ev2) {
          var y = ev2.target.closest("[data-y]"); if (!y) return; c.close();
          if (y.dataset.y !== "1") return;
          remove(d.id); m.close();
          if (pick && pick.open) pick.render(pickHTML());
        });
      }
    });
  }
  function remove(id) {
    if (id === "p1") return;
    var wasAct = st.act === id, end = "~" + id, kill = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("cable") === 0 && (k.slice(-end.length) === end || k === SNAP + id || k === "cable_wr_" + id)) kill.push(k); } } catch (e) {}
    kill.forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    st.list = st.list.filter(function (p) { return p.id !== id; });
    if (wasAct) { snapIn("p1"); st.act = "p1"; save(); picked(); CX.toast("Profile deleted"); setTimeout(function () { location.reload(); }, 300); return; }
    save(); CX.toast("Profile deleted"); CX.settingsRe("profiles");
  }

  /* ---------- Settings row ---------- */
  CX.row(function () { var p = cur(); return ["profiles", "Profiles \u00b7 Who's watching", p.av + " " + p.name + (st.list.length > 1 ? " \u00b7 " + st.list.length + " profiles" : " \u00b7 Add more")]; });
  CX.act("profiles", function () { openPicker(false); });

  // profiles changed by sync on another device (pfsync.js)
  W.addEventListener("cable-profiles-synced", function () { if (pick && pick.open && !edit) pick.render(pickHTML()); });

  W.CABLE_PROFILES = {
    sfx: sfx, cur: cur, list: function () { return vis(); }, all: function () { return st.list.slice(); }, max: maxN, get: get, open: openPicker, switchTo: switchTo,
    state: function () { return st; }, save: save, isKids: function () { return !!cur().kids; }
  };

  // Cable+ ended while a profile past the first 6 was in use: back to the main profile (the others stay saved, hidden)
  setTimeout(function () { try { if (!plusOn() && st.list.length > MAX && !vis().some(function (p) { return p.id === st.act; })) { CX.toast("Cable+ ended, so profiles past the first " + MAX + " are hidden for now. They\u2019re saved."); switchTo("p1"); } } catch (e) {} }, 4000);
  (function () { var c = D.createElement("style"); c.textContent = ".pf-ax{display:inline-block;line-height:1}.pf-ax-fire,.pf-ax-heart{animation:pfxp 1.2s ease-in-out infinite}.pf-ax-party,.pf-ax-wave{animation:pfxw 1.4s ease-in-out infinite;transform-origin:70% 80%}.pf-ax-ufo,.pf-ax-ghost{animation:pfxf 2.4s ease-in-out infinite}.pf-ax-rocket{animation:pfxr 1.6s ease-in-out infinite}.pf-ax-unicorn,.pf-ax-robot,.pf-ax-tv{animation:pfxb 1.1s ease-in-out infinite}.pf-ax-star,.pf-ax-disco{animation:pfxs 3s linear infinite}" +
    "@keyframes pfxp{50%{transform:scale(1.18)}}@keyframes pfxw{25%{transform:rotate(14deg)}75%{transform:rotate(-10deg)}}@keyframes pfxf{50%{transform:translateY(-12%)}}@keyframes pfxr{50%{transform:translate(8%,-10%) rotate(-6deg)}}@keyframes pfxb{50%{transform:translateY(-14%) scale(1.04)}}@keyframes pfxs{to{transform:rotate(360deg)}}" +
    ".pf-fr{position:absolute;inset:-3px;border-radius:inherit;box-shadow:0 0 0 3px #f5b841,0 0 12px 2px rgba(245,184,65,.65);animation:pffr 2.4s ease-in-out infinite;pointer-events:none}@keyframes pffr{50%{box-shadow:0 0 0 3px #e8173f,0 0 16px 4px rgba(232,23,63,.55)}}html.lite .pf-fr,html.cx-noanim .pf-fr{animation:none}@media (prefers-reduced-motion:reduce){.pf-fr{animation:none}}" +
    ".pf-axo.lk{opacity:.55}html.lite .pf-ax,html.cx-noanim .pf-ax{animation:none}@media (prefers-reduced-motion:reduce){.pf-ax{animation:none}}"; (D.head || D.documentElement).appendChild(c); })();

  // "Who's watching?" on launch when there's more than one profile (once per app session)
  var asked = false; try { asked = sessionStorage.getItem("cable_pf_ok") === "1"; } catch (e) {}
  if (vis().length > 1 && !asked && !/[?&]nopf=1/.test(location.search)) {
    if (D.body) openPicker(false); else D.addEventListener("DOMContentLoaded", function () { openPicker(false); });
  }
})(window, document);
