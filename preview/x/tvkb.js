/* Cable Prism: TV on-screen keyboard + "type on your phone" (2027-01-01). ES5.
   Why: on the Cable Android app (onn 4K / Google TV, Fire TV, Shield) a real <input> in a remote-driven screen is unreliable.
   The app's bridge (app/cable.apk assets/cablebridge.js) flips into "typing" mode on every focusin of an INPUT (all remote keys
   then bypass Prism's key relay) and asks Android for the soft keyboard; on several boxes that keyboard never attaches, the
   field drops focus right away, and the next remote press put focus back on the dialog's first button (Back). On the Edit
   Profile screen that made NAME flicker between Back and the field and the name could not be changed (viewer video, onn 4K Plus).
   So on TVs (html.tv) text entry never uses a live field: the field is a button that opens this keyboard.
   - D-pad + OK on the keys, Space / Delete / Clear / abc-ABC, Done (applies), Back = close the keyboard only.
   - A hardware or Bluetooth keyboard types straight in (letters, digits, Backspace, Enter = Done).
   - "Type on phone": QR + 6-letter code -> link/type.html on the phone (same MQTT relay the old app's Cable+ forms use).
   API: P5.tvKeyboard({ title, value, max, hint, done: fn(text), cancel: fn() }) */
(function (W, D) {
  "use strict";
  var X = W.P5; if (!X || X.tvKeyboard || !X.layer) return;
  var ROWS = [["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"], ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"], ["A", "S", "D", "F", "G", "H", "J", "K", "L", "'"],
    ["Z", "X", "C", "V", "B", "N", "M", "-", ".", "_"]];
  var TYPAL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var esc = X.esc || function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  function toast(m) { try { X.toast(m); } catch (e) {} }
  var css = D.createElement("style");
  css.textContent =
    ".tk5{display:grid;place-items:center;background:rgba(6,5,12,.9);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);z-index:220;padding:2vh 2vw}" +
    ".tk5-box{width:min(980px,100%);max-height:100%;overflow:auto;padding:2.2vh 26px 2.4vh;border-radius:24px;background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.03)),var(--bg,#0B0912);box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),0 30px 80px rgba(0,0,0,.6)}" +
    ".tk5 h2{margin:0 0 4px;font-size:clamp(18px,2.4vh,26px);font-weight:800}.tk5-hint{margin:0 0 1.4vh;color:var(--muted,#B4ADC4);font-size:clamp(13px,1.8vh,17px)}" +
    ".tk5-val{display:flex;align-items:center;min-height:clamp(40px,6.4vh,60px);padding:0 18px;margin-bottom:1.6vh;border-radius:12px;background:rgba(255,255,255,.08);border:2px solid rgba(255,255,255,.5);font:600 clamp(18px,3vh,28px) var(--sans,inherit);color:var(--text,#fff);white-space:pre;overflow:hidden}" +
    ".tk5-val i{display:inline-block;width:2px;height:1.1em;margin-left:2px;background:currentColor;animation:tk5c 1s steps(1) infinite}.tk5-val .ph{color:var(--muted,#B4ADC4);font-weight:500}" +
    "@keyframes tk5c{50%{opacity:0}}" +
    ".tk5-keys{display:grid;grid-template-columns:repeat(10,1fr);gap:clamp(5px,.9vh,9px)}" +
    ".tk5-keys button,.tk5-acts button{height:clamp(38px,6.6vh,64px);border-radius:12px;border:0;background:rgba(255,255,255,.08);color:var(--text,#fff);font:700 clamp(16px,2.8vh,26px) var(--sans,inherit);cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent}" +
    ".tk5-acts{display:grid;grid-template-columns:1fr 1.4fr 1fr 1fr 1.6fr 1.3fr;gap:clamp(5px,.9vh,9px);margin-top:clamp(5px,.9vh,9px)}.tk5-acts button{font-size:clamp(13px,2.1vh,19px)}" +
    ".tk5-acts .pri{background:var(--grad,linear-gradient(110deg,#FF8A3D,#FF2E7E,#7B4DFF));color:#fff}" +
    ".tk5 button:focus,.tk5 button:hover{background:rgba(255,255,255,.24);box-shadow:var(--ring,0 0 0 3px #fff);transform:scale(1.04)}.tk5 .pri:focus{box-shadow:0 0 0 4px #fff}" +
    ".tk5-ph{display:flex;gap:24px;align-items:center}.tk5-qr{width:clamp(150px,30vh,240px);flex:none;background:#fff;border-radius:12px;padding:8px}.tk5-qr svg{display:block;width:100%;height:auto}" +
    ".tk5-code{font:800 clamp(28px,5.5vh,48px)/1.1 var(--display,inherit);letter-spacing:.16em;margin:8px 0}.tk5-ph p{margin:4px 0;color:var(--muted,#B4ADC4);font-size:clamp(14px,2vh,18px)}.tk5-ph b{color:var(--text,#fff)}" +
    ".tk5-ph .tk5-acts{grid-template-columns:1fr;max-width:260px}" +
    /* the TV name field is a button that opens this keyboard (app.js editor) */
    "button#pf-name.pf-namebtn{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;cursor:pointer}button#pf-name.pf-namebtn small{font:500 14px var(--sans,inherit);color:var(--muted,#B4ADC4);white-space:nowrap}" +
    "button#pf-name.pf-namebtn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}button#pf-name.pf-namebtn:focus{border-color:#fff;box-shadow:var(--ring)}";
  (D.head || D.documentElement).appendChild(css);

  function cyrb53(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  function qrLib(cb) {
    if (W.qrcode) return cb();
    var s = D.createElement("script"); s.src = X.U5 ? X.U5("../qrcode.js?v=1") : "qrcode.js?v=1"; s.onload = cb; s.onerror = function () { cb(); };
    (D.head || D.documentElement).appendChild(s);
  }
  /* phone relay: subscribe to cable-typ/<hash(code)> on two public MQTT brokers (same as perks.js / link/type.html) */
  function relay(code, onText) {
    if (!W.WebSocket || !W.TextEncoder || !W.TextDecoder || !W.Uint8Array) return null;
    var topic = "cable-typ/" + cyrb53("cabletype:" + code), enc = new TextEncoder(), dec = new TextDecoder(), socks = [];
    function cat(a) { var n = 0, j; for (j = 0; j < a.length; j++) n += a[j].length; var o = new Uint8Array(n), p = 0; for (j = 0; j < a.length; j++) { o.set(a[j], p); p += a[j].length; } return o; }
    function eStr(s) { var b = enc.encode(s), o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
    function eLen(n) { var o = []; do { var d = n & 127; n >>= 7; if (n) d |= 128; o.push(d); } while (n); return new Uint8Array(o); }
    function pkt(t, p) { return cat([new Uint8Array([t]), eLen(p.length), p]); }
    ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"].forEach(function (u) {
      try {
        var ws = new WebSocket(u, ["mqtt"]), buf = new Uint8Array(0); ws.binaryType = "arraybuffer"; socks.push(ws);
        ws.onopen = function () { ws.send(pkt(0x10, cat([eStr("MQTT"), new Uint8Array([4, 2, 0, 30]), eStr("cblpt-" + Math.random().toString(36).slice(2, 12))]))); };
        ws.onmessage = function (ev) {
          buf = cat([buf, new Uint8Array(ev.data)]);
          while (buf.length >= 2) {
            var idx = 1, mult = 1, len = 0, b;
            do { if (idx >= buf.length) return; b = buf[idx++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
            if (buf.length < idx + len) return;
            var fr = buf.subarray(0, idx + len); buf = buf.subarray(idx + len);
            var ft = fr[0] & 0xF0;
            if (ft === 0x20 && fr[3] === 0) ws.send(pkt(0x82, cat([new Uint8Array([0, 1]), eStr(topic), new Uint8Array([0])])));
            else if (ft === 0x30) {
              var k = 1, x; do { x = fr[k++]; } while (x & 128);
              var tl = (fr[k] << 8) | fr[k + 1]; k += 2 + tl; if (fr[0] & 6) k += 2;
              try { var m = JSON.parse(dec.decode(fr.subarray(k))); if (m && m.t === "txt") onText(String(m.v || "")); } catch (e) {}
            }
          }
        };
      } catch (e) {}
    });
    return { close: function () { socks.forEach(function (w) { try { w.close(); } catch (e) {} }); } };
  }

  function open(o) {
    o = o || {};
    var max = o.max || 40, val = String(o.value || "").slice(0, max), low = false, phone = null, closed = false;
    var L = X.layer("tk5", '<div class="tk5-box" role="group" aria-label="' + esc(o.title || "Keyboard") + '"></div>', { back: back, keys: keys });
    var box = L.el.querySelector(".tk5-box");
    function clean(s) { return String(s).replace(/[<>\u0000-\u001f]/g, ""); }
    function showVal() {
      var v = box.querySelector(".tk5-val"); if (!v) return;
      v.innerHTML = val ? esc(val) + "<i></i>" : "<i></i>" + '<span class="ph">' + esc(o.placeholder || "") + "</span>";
    }
    function kb(sel) {
      stopPhone();
      box.innerHTML = "<h2>" + esc(o.title || "Type") + '</h2><p class="tk5-hint">' + esc(o.hint || "Pick letters with the arrows and OK. Done when finished, Back to cancel.") + "</p>" +
        '<div class="tk5-val" aria-live="polite"></div><div class="tk5-keys">' +
        ROWS.map(function (r) { return r.map(function (k) { var t = low ? k.toLowerCase() : k; return '<button type="button" data-k="' + esc(t) + '" aria-label="' + esc(t) + '">' + esc(t) + "</button>"; }).join(""); }).join("") +
        '</div><div class="tk5-acts"><button type="button" data-a="case">' + (low ? "ABC" : "abc") + '</button><button type="button" data-a="sp">Space</button>' +
        '<button type="button" data-a="del" aria-label="Delete">\u232b</button><button type="button" data-a="clr">Clear</button>' +
        '<button type="button" data-a="phone">Type on phone</button><button type="button" class="pri" data-a="done">Done</button></div>';
      showVal();
      X.focusFirst(L.el, sel || '[data-k="' + (low ? "a" : "A") + '"]');
    }
    function add(s) { if (val.length >= max) { toast("Up to " + max + " characters"); return; } val = (val + clean(s)).slice(0, max); showVal(); }
    function finish() { if (closed) return; closed = true; stopPhone(); L.close(); if (o.done) o.done(val); }
    function back() { if (phone) return kb('[data-a="phone"]'); if (closed) return; closed = true; stopPhone(); L.close(); if (o.cancel) o.cancel(); }
    function stopPhone() { if (phone && phone.r) phone.r.close(); phone = null; }
    function startPhone() {
      var r = new Uint8Array(6), code = "", i;
      try { (W.crypto || W.msCrypto).getRandomValues(r); } catch (e) { for (i = 0; i < 6; i++) r[i] = Math.floor(Math.random() * 256); }
      for (i = 0; i < 6; i++) code += TYPAL.charAt(r[i] % TYPAL.length);
      var base = location.origin + location.pathname.replace(/[^\/]*$/, ""), url = base + "link/type.html#" + code;
      var rl = relay(code, function (t) { if (closed) return; val = clean(t).slice(0, max); toast("\u2714 Got it from your phone"); kb('[data-a="done"]'); });
      if (!rl) { toast("This TV can\u2019t do phone typing. Use the keys."); return; }
      phone = { r: rl };
      box.innerHTML = "<h2>" + esc(o.title || "Type") + '</h2><div class="tk5-ph"><div class="tk5-qr" aria-hidden="true"></div><div><p><b>Scan with your phone</b>, or go to <b>' + esc(base.replace(/^https?:\/\//, "")) + "link/type.html</b> and enter</p>" +
        '<div class="tk5-code">' + code + "</div><p>Type it on your phone and tap Send. It shows up here.</p>" +
        '<div class="tk5-acts"><button type="button" data-a="kb">Use the on-screen keys</button></div></div></div>';
      X.focusFirst(L.el, '[data-a="kb"]');
      qrLib(function () { var q = box.querySelector(".tk5-qr"); if (!q || !W.qrcode || !phone) return; try { var g = W.qrcode(0, "M"); g.addData(url); g.make(); q.innerHTML = g.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) {} });
    }
    /* D-pad on the key grid: rows by position, LEFT/RIGHT along the row (wrapping), UP/DOWN to the nearest key in the next row
       (the generic nearest-neighbour move jumps diagonally between rows of different widths) */
    var DIRS = { 37: "l", 38: "u", 39: "r", 40: "d", 203: "u", 204: "d", 205: "l", 206: "r", 211: "u", 212: "d", 213: "r", 214: "l" };
    function grid(dir) {
      var bs = [].slice.call(box.querySelectorAll("button")).filter(function (b) { return b.offsetParent || b.getClientRects().length; }), rows = [];
      bs.forEach(function (b) { var r = b.getBoundingClientRect(), cy = r.top + r.height / 2, row = null;
        for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - cy) < r.height / 2) { row = rows[i]; break; }
        if (!row) { row = { y: cy, b: [] }; rows.push(row); } row.b.push({ el: b, x: r.left + r.width / 2 }); });
      rows.sort(function (a, b) { return a.y - b.y; }); rows.forEach(function (r) { r.b.sort(function (a, b) { return a.x - b.x; }); });
      var a = D.activeElement, ri = -1, ci = -1;
      rows.forEach(function (r, i) { r.b.forEach(function (x, j) { if (x.el === a) { ri = i; ci = j; } }); });
      if (ri < 0) { var f = box.querySelector("button"); if (f) X.focusFirst(box, null); return; }
      var to = null, cx = rows[ri].b[ci].x;
      if (dir === "l" || dir === "r") { var n = rows[ri].b.length; to = rows[ri].b[(ci + (dir === "r" ? 1 : -1) + n) % n].el; }
      else { var nr = rows[ri + (dir === "d" ? 1 : -1)]; if (!nr) return; var best = null, bd = 1e9; nr.b.forEach(function (x) { var d = Math.abs(x.x - cx); if (d < bd) { bd = d; best = x.el; } }); to = best; }
      if (to) { try { to.focus({ preventScroll: true }); } catch (e) { to.focus(); } try { to.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    }
    function keys(e) {
      var c = e.keyCode, k = e.key || "";
      if (DIRS[c] && !e.ctrlKey && !e.altKey) { grid(DIRS[c]); return true; }
      if (phone || e.ctrlKey || e.metaKey || e.altKey) return false;
      /* a real (hardware / Bluetooth) keyboard types straight in; the Android app's synthetic remote keys (Guide = "g", Info = "i" ...)
         are not typing. Number keys on remotes (synthetic "0".."9" from the app, or real) type digits. */
      if (e.isTrusted && val && (c === 8 || c === 46 || k === "Backspace" || k === "Delete")) { val = val.slice(0, -1); showVal(); return true; }   /* empty: falls through, so a TV that sends Back as 8 still closes */
      if (/^[0-9]$/.test(k)) { add(k); return true; }
      if (c >= 96 && c <= 105) { add(String(c - 96)); return true; }
      if (e.isTrusted && k.length === 1) { add(k); return true; }
      return false;
    }
    L.el.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || closed) return;
      var t = b.getAttribute("data-k"), a = b.getAttribute("data-a");
      if (t != null) return add(t);
      if (a === "sp") return add(" ");
      if (a === "del") { val = val.slice(0, -1); return showVal(); }
      if (a === "clr") { val = ""; return showVal(); }
      if (a === "case") { low = !low; return kb('[data-a="case"]'); }
      if (a === "done") return finish();
      if (a === "phone") return startPhone();
      if (a === "kb") return kb('[data-a="phone"]');
    });
    kb();
    return { close: back, value: function () { return val; } };
  }
  X.tvKeyboard = open;
})(window, document);
