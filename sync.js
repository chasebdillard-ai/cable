/* Cable Cross-Device Profile Sync (2026-12-08):
   Syncs Favorites, Recent Channels, Era Theme, Local Weather City & Ambilight
   between Phone, TV, and Laptop using a 6-character code + WebCrypto AES-256-GCM over ntfy.sh (zero server storage).
   Also includes 1-tap Export / Import JSON backup for instant offline transfer.
   2026-12-15: the code / backup also carries every profile (list, Kids flag, hashed parent PIN and each profile's favorites,
   DVR list, Continue Watching, reminders, hidden channels, recently viewed, settings) via pfsync.js, merged newest-wins
   instead of overwritten (no server table; it rides in this same encrypted payload).
   2026-12-19: also carries the member's custom channel bugs (cable_mybug, mybug.js; merged per channel, newest wins) and
   this profile's Continue Watching link code (data.cwl, cwsync.js): generating or entering a code links Continue
   Watching everywhere (web + Roku) to the sender's link code. The window has a "Continue Watching everywhere" section. */
(function (W, D) {
  "use strict";

  var NTFY = "https://ntfy.sh/";
  var AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var modal = null;

  var SYNC_KEYS = [
    "cable_theme",
    "cable_local_market",
    "cable_local_zip",
    "cable_ambi",
    "cable_bgaudio",
    "cable_set",
    "cable_rec",
    "cable_chid",
    "cable_cc",
    "cable_badges" // Cable Perks Badges & Streaks (badges.js), merged on import, never overwritten
  ];

  function collectProfile() {
    var data = { v: 1, ts: Date.now(), ls: {} };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k) continue;
        if (SYNC_KEYS.indexOf(k) >= 0 || k === "cable_mybug" || /^cable_(fav_|dvr_|rem_|rec|theme|local_|ambi|bgaudio|arc_|set|cc|chid)/.test(k)) {
          data.ls[k] = localStorage.getItem(k);
        }
      }
    } catch (e) {}
    try { if (W.CABLE_PFSYNC) data.pf = W.CABLE_PFSYNC.exportDoc(); } catch (e) {}
    try { if (W.CableCW && W.CableCW.code()) data.cwl = W.CableCW.code(); } catch (e) {}
    return data;
  }
  // with profile data present, per-profile lists and profile settings are merged by pfsync.js, not overwritten
  var PF_KEY = /^cable_(fav|dvr|rem|recent|hide|resume)_/;
  var PF_SET = ["cable_set", "cable_theme", "cable_theme_custom", "cable_cc", "cable_ticker_mode", "cable_ambi", "cable_bgaudio"];

  function applyProfile(data) {
    if (!data || typeof data.ls !== "object") return 0;
    var count = 0, pf = !!(data.pf && data.pf.p && W.CABLE_PFSYNC);
    if (pf) { try { count += W.CABLE_PFSYNC.importDoc(data.pf); } catch (e) { pf = false; } }
    Object.keys(data.ls).forEach(function (k) {
      if (pf && (PF_KEY.test(k) || PF_SET.indexOf(k) >= 0)) return;
      if (k === "cable_badges" && W.CABLE_BADGES && W.CABLE_BADGES.mergeRaw) { if (data.ls[k] != null && W.CABLE_BADGES.mergeRaw(data.ls[k])) count++; return; }
      if (k === "cable_mybug" && W.CableMyBug && W.CableMyBug.merge) { try { count += W.CableMyBug.merge(data.ls[k]); } catch (e) {} return; }
      if (data.ls[k] != null) {
        try { localStorage.setItem(k, String(data.ls[k])); count++; } catch (e) {}
      }
    });
    // Live-apply theme, ambilight & bg audio immediately without reload!
    if (!pf && data.ls.cable_theme && W.CABLE_THEME && W.CABLE_THEME.set) {
      try { W.CABLE_THEME.set(data.ls.cable_theme); } catch (e) {}
    }
    if (!pf && data.ls.cable_ambi != null && W.CableAmbilight && W.CableAmbilight.set) {
      try { W.CableAmbilight.set(data.ls.cable_ambi === "1" || data.ls.cable_ambi === "true"); } catch (e) {}
    }
    if (!pf && data.ls.cable_bgaudio != null && W.CableBgPlay && W.CableBgPlay.setBgAudio) {
      try { W.CableBgPlay.setBgAudio(data.ls.cable_bgaudio === "1" || data.ls.cable_bgaudio === "true"); } catch (e) {}
    }
    return count;
  }

  function genCode() {
    var b = new Uint8Array(6), s = "";
    W.crypto.getRandomValues(b);
    for (var i = 0; i < 6; i++) s += AL.charAt(b[i] % AL.length);
    return s;
  }

  function b64u(buf) {
    var a = new Uint8Array(buf), s = "";
    for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function ub64(s) {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var r = atob(s), a = new Uint8Array(r.length);
    for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i);
    return a;
  }

  function derive(code) {
    var enc = new TextEncoder();
    return W.crypto.subtle.digest("SHA-256", enc.encode("cable-sync-v1:" + code)).then(function (raw) {
      var hex = Array.from(new Uint8Array(raw)).map(function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("");
      return W.crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]).then(function (key) {
        return { topic: "cbl-sync-" + hex.slice(0, 28), key: key };
      });
    });
  }

  function encryptProfile(code, obj) {
    return derive(code).then(function (d) {
      var iv = W.crypto.getRandomValues(new Uint8Array(12));
      var pt = new TextEncoder().encode(JSON.stringify(obj));
      return W.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, d.key, pt).then(function (ct) {
        return { topic: d.topic, payload: JSON.stringify({ iv: b64u(iv), ct: b64u(ct) }) };
      });
    });
  }

  function decryptProfile(code, payloadStr) {
    var p = JSON.parse(payloadStr);
    return derive(code).then(function (d) {
      return W.crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(p.iv) }, d.key, ub64(p.ct)).then(function (pt) {
        return JSON.parse(new TextDecoder().decode(pt));
      });
    });
  }

  function toast(msg, ms) {
    var t = D.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800);
  }

  function closeModal() {
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
    modal = null;
  }

  // Continue Watching everywhere (cwsync.js)
  function cwPane(ov, focus) {
    var CW = W.CableCW, box = ov.querySelector("#csy-cw");
    if (!box) return;
    if (!CW) { box.hidden = true; return; }
    var stEl = ov.querySelector("#csy-cw-st");
    function paint() {
      var c = CW.code(), s = CW.status();
      stEl.textContent = c ? "Linked \u00b7 " + c + (s.msg ? " \u00b7 " + s.msg : "") + ". Type " + c + " on your Roku or other device to join." : "Not linked on this profile yet.";
      ov.querySelector("#csy-cwnow").hidden = ov.querySelector("#csy-cwoff").hidden = !c;
    }
    paint();
    ov.querySelector("#csy-cwlink").onclick = function () {
      var c = CW.okCode((ov.querySelector("#csy-cwin").value || "").trim());
      if (!c) { stEl.textContent = "Enter the full 6-character code (letters and numbers)."; return; }
      stEl.textContent = "Linking\u2026"; CW.link(c).then(paint);
    };
    ov.querySelector("#csy-cwnew").onclick = function () { stEl.textContent = "Linking\u2026"; CW.link(CW.newCode()).then(paint); };
    ov.querySelector("#csy-cwnow").onclick = function () { stEl.textContent = "Syncing\u2026"; CW.run().then(function (r) { paint(); if (r) toast("Continue Watching synced" + (r.n ? " \u00b7 " + r.n + " updated" : "") + " \u2713"); }); };
    ov.querySelector("#csy-cwoff").onclick = function () { CW.unlink(); paint(); };
    if (focus) setTimeout(function () { try { box.scrollIntoView({ block: "center" }); (CW.code() ? ov.querySelector("#csy-cwnow") : ov.querySelector("#csy-cwin")).focus(); } catch (e) {} }, 60);
  }

  function openModal(focus) {
    closeModal();
    var ov = D.createElement("div");
    ov.id = "cable-sync-modal";
    ov.className = "cp-ov";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.innerHTML =
      '<div class="cp-box">' +
        '<div class="cp-hd"><div><h2>☁️ Cross-Device Profile Sync</h2>' +
        '<p>Sync your profiles (each with its favorites, DVR, Continue Watching, reminders &amp; settings), Theme &amp; Weather City across Phone, TV &amp; Laptop (End-to-End Encrypted). Send from the device you changed last; both sides keep everything (newest change wins).</p></div>' +
        '<button type="button" class="cp-x" id="csy-close" aria-label="Close">✕</button></div>' +
        '<div class="csy-cols">' +
          '<div class="csy-pane">' +
            '<h3>1. Send From This Device</h3>' +
            '<p>Generates a private 6-character sync code valid for 10 minutes.</p>' +
            '<button type="button" class="csy-btn pri" id="csy-send">Generate Sync Code</button>' +
            '<div class="csy-code" id="csy-code" hidden></div>' +
            '<div class="csy-st" id="csy-st-send"></div>' +
          '</div>' +
          '<div class="csy-pane">' +
            '<h3>2. Receive On This Device</h3>' +
            '<p>Enter the 6-character code from your other device:</p>' +
            '<div class="csy-inrow"><input type="text" id="csy-in" maxlength="6" placeholder="e.g. K7P4M9" autocomplete="off"><button type="button" class="csy-btn pri" id="csy-pull">Sync Now</button></div>' +
            '<div class="csy-st" id="csy-st-pull"></div>' +
          '</div>' +
        '</div>' +
        '<div class="csy-pane csy-cw" id="csy-cw">' +
          '<h3>Continue Watching everywhere</h3>' +
          '<p>Link this profile with a 6-character code to keep On Demand resume points in step across your phone, computer, TV and the Cable Roku app (Roku: Settings &gt; Link Cable Sync). Codes you generate or enter above link it too.</p>' +
          '<div class="csy-st" id="csy-cw-st"></div>' +
          '<div class="csy-inrow"><input type="text" id="csy-cwin" maxlength="6" placeholder="Link code" autocomplete="off"><button type="button" class="csy-btn pri" id="csy-cwlink">Link</button></div>' +
          '<div class="csy-inrow"><button type="button" class="csy-btn" id="csy-cwnew">New link code</button><button type="button" class="csy-btn" id="csy-cwnow">Sync now</button><button type="button" class="csy-btn" id="csy-cwoff">Unlink</button></div>' +
        '</div>' +
        '<div class="csy-foot">' +
          '<button type="button" class="csy-btn" id="csy-exp">Copy Backup JSON</button>' +
          '<button type="button" class="csy-btn" id="csy-imp">Paste Backup JSON</button>' +
        '</div>' +
      '</div>';
    D.body.appendChild(ov);
    modal = ov;

    ov.querySelector("#csy-close").onclick = closeModal;
    cwPane(ov, focus === "cw");
    ov.addEventListener("click", function (ev) { if (ev.target === ov) closeModal(); });

    ov.querySelector("#csy-send").onclick = function () {
      var st = ov.querySelector("#csy-st-send");
      var codeEl = ov.querySelector("#csy-code");
      var code = genCode();
      st.textContent = "Encrypting & uploading profile…";
      // this profile isn't linked for Continue Watching yet: link it to this code (the payload carries it as data.cwl)
      var CW = W.CableCW, pre = CW && !CW.code() ? CW.link(code, true) : Promise.resolve();
      pre.then(function () { return encryptProfile(code, collectProfile()); }).then(function (enc) {
        return fetch(NTFY + enc.topic, {
          method: "POST",
          body: enc.payload,
          mode: "cors",
          credentials: "omit"
        }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          codeEl.textContent = code;
          codeEl.hidden = false;
          st.textContent = "Ready! Type " + code + " on your TV or other device.";
        });
      }).catch(function (err) {
        st.textContent = "Relay offline (" + err.message + ") — use Copy/Paste Backup JSON below.";
      });
    };

    ov.querySelector("#csy-pull").onclick = function () {
      var code = (ov.querySelector("#csy-in").value || "").trim().toUpperCase();
      var st = ov.querySelector("#csy-st-pull");
      if (code.length !== 6) { st.textContent = "Please enter the full 6-character sync code."; return; }
      st.textContent = "Fetching & decrypting profile…";
      derive(code).then(function (d) {
        return fetch(NTFY + d.topic + "/json?poll=1&since=15m", { mode: "cors", credentials: "omit" })
          .then(function (r) { return r.text(); })
          .then(function (txt) {
            var lines = txt.trim().split("\n").filter(Boolean);
            if (!lines.length) throw new Error("Code not found or expired");
            var last = JSON.parse(lines[lines.length - 1]);
            // big payloads (several profiles) are stored by the relay as an attachment
            if (last.attachment && last.attachment.url) return fetch(last.attachment.url, { mode: "cors", credentials: "omit" }).then(function (r) { return r.text(); }).then(function (t) { return decryptProfile(code, t); });
            return decryptProfile(code, last.message);
          });
      }).then(function (prof) {
        var n = applyProfile(prof);
        // join the sender's Continue Watching link (or this code when the sender had none)
        try { if (W.CableCW) W.CableCW.link(W.CableCW.okCode(prof.cwl) || code, true).then(function () { if (modal === ov) cwPane(ov, false); }); } catch (e) {}
        st.textContent = "Synced " + n + " settings! Applying now…";
        toast("Profile synced across devices (" + n + " items) ✓", 3200);
        setTimeout(closeModal, 1100);
      }).catch(function (err) {
        st.textContent = "Couldn't sync: " + err.message;
      });
    };

    ov.querySelector("#csy-exp").onclick = function () {
      var json = JSON.stringify(collectProfile());
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(json).then(function () { toast("Profile backup copied to clipboard ✓"); });
      } else {
        prompt("Copy your Cable backup JSON:", json);
      }
    };

    ov.querySelector("#csy-imp").onclick = function () {
      var raw = prompt("Paste your Cable backup JSON:");
      if (!raw) return;
      try {
        var n = applyProfile(JSON.parse(raw));
        toast("Imported " + n + " Cable settings ✓");
        closeModal();
      } catch (e) {
        toast("Invalid backup JSON");
      }
    };
  }

  D.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && modal) { ev.preventDefault(); closeModal(); }
  }, true);

  W.CableSync = {
    open: openModal,
    close: closeModal,
    collect: collectProfile,
    apply: applyProfile,
    encrypt: encryptProfile,
    decrypt: decryptProfile
  };
})(window, document);
