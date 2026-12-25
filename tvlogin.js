/* TV sign-in with your phone (2026-11-30; switched to MQTT-over-WSS 2026-12-25 after ntfy.sh blocked browser POSTs with 40399).
   Shared by Cable and WrestleWorld+ (same origin, same "hvplus_session" member session).
   TV side: CableTVLogin.mount(el, { app: "cable" | "ww", qr: "qrcode.js", onDone: fn(name) }).
     Shows a QR (opens the phone page) + a random 6-character code that changes every 10 minutes.
   Phone side: link/ beside the site's index (watch.cable-tv.workers.dev/link/). The viewer types the code and signs in there; nothing is typed with the remote.
   Relay: dual public MQTT-over-WSS brokers (HiveMQ + EMQX, same as rlink.js), topic cable-tvl/<SHA-256("tvlogin:"+CODE)[0:32]>, retain=false (never stored).
     phone -> {t:"hi", n}            TV -> {t:"pk", n, pk, dev}   (TV's one-time ECDH P-256 public key)
     phone -> {t:"tok", n, pk, iv, ct}  = the member session, AES-256-GCM with the ECDH(phone, TV) key; only this TV can read it
     TV -> {t:"ok", n, name}
   The phone signs in fresh for the TV and does not keep that session, so the TV gets its own session. */
(function (W, D) {
  "use strict";
  var BROKERS = W.__TVL_BROKERS || ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"];
  var SKEY = "hvplus_session", AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", LIFE = 600000;
  var S = null; // the one active code: { code, topic, priv, pub, born, relay, seenTok, done, el, opts, seen }
  function b64u(buf) { var s = "", b = new Uint8Array(buf), i; for (i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function ub64(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var r = atob(s), b = new Uint8Array(r.length), i; for (i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b; }
  function hex(buf) { var b = new Uint8Array(buf), s = "", i; for (i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16); return s; }
  function topicFor(code) { return W.crypto.subtle.digest("SHA-256", new TextEncoder().encode("tvlogin:" + code)).then(function (h) { return "cable-tvl/" + hex(h).slice(0, 32); }); }
  function newCode() { var r = new Uint8Array(6), s = "", i; W.crypto.getRandomValues(r); for (i = 0; i < 6; i++) s += AL.charAt(r[i] % AL.length); return s; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function dev() { var ua = navigator.userAgent; if (/AFT[A-Z]/.test(ua)) return "Fire TV"; if (/GoogleTV|Google TV|Chromecast|CrKey/i.test(ua)) return "Google TV"; if (/Android TV|BRAVIA|SHIELD/i.test(ua)) return "Android TV"; if (/Tizen|Web0S|SMART-TV|SmartTV/i.test(ua)) return "Smart TV"; return "TV"; }
  /* 2026-12-24: the phone page is link/ next to this page (watch.cable-tv.workers.dev/link/). It was hardcoded to /cable/link/,
     the old github.io path, which has been a 404 since the move to Cloudflare, so the QR code and the short address led nowhere. */
  function siteBase() { return location.pathname.replace(/[^\/]*$/, ""); }
  function linkUrl(app) { return location.origin + siteBase() + "link/" + (app === "ww" ? "?app=ww" : ""); }
  function shortUrl(app) { return location.host + siteBase() + "link" + (app === "ww" ? "/?app=ww" : ""); }

  // ---- minimal MQTT 3.1.1 over WebSocket relay (QoS 0, retain=false) ----
  function mqttRelay(topic, onMsg, onReady) {
    var dead = false, clients = [], readyOnce = false, enc = new TextEncoder(), dec = new TextDecoder();
    function cat(list) { var n = 0, i; for (i = 0; i < list.length; i++) n += list[i].length; var o = new Uint8Array(n), p = 0; for (i = 0; i < list.length; i++) { o.set(list[i], p); p += list[i].length; } return o; }
    function eStr(s) { var b = enc.encode(s), o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; }
    function eLen(n) { var o = []; do { var d = n & 127; n >>= 7; if (n) d |= 128; o.push(d); } while (n); return new Uint8Array(o); }
    function pkt(t, p) { return cat([new Uint8Array([t]), eLen(p.length), p]); }
    function pubPkt(tp, s) { return pkt(0x30, cat([eStr(tp), enc.encode(s)])); }
    function parsePub(d) {
      var i = 1, m = 1, x; do { x = d[i++]; m *= 128; } while (x & 128);
      var tl = (d[i] << 8) | d[i + 1]; i += 2 + tl; if (d[0] & 6) i += 2;
      return dec.decode(d.subarray(i));
    }
    function openOne(url) {
      var c = { ws: null, ok: false, ping: 0, rt: 0, buf: new Uint8Array(0) };
      function connect() {
        if (dead) return;
        var ws; try { ws = new WebSocket(url, ["mqtt"]); ws.binaryType = "arraybuffer"; } catch (e) { c.rt = setTimeout(connect, 4000); return; }
        c.ws = ws; c.ok = false; c.buf = new Uint8Array(0);
        ws.onopen = function () {
          if (dead || c.ws !== ws) return;
          var cid = "cbltv-" + Math.random().toString(36).slice(2, 12);
          ws.send(pkt(0x10, cat([eStr("MQTT"), new Uint8Array([4, 2, 0, 30]), eStr(cid)])));
          clearInterval(c.ping);
          c.ping = setInterval(function () { if (ws.readyState === 1) try { ws.send(new Uint8Array([0xC0, 0x00])); } catch (e) {} }, 20000);
        };
        ws.onmessage = function (ev) {
          if (dead || c.ws !== ws) return;
          c.buf = cat([c.buf, new Uint8Array(ev.data)]);
          while (c.buf.length >= 2) {
            var idx = 1, mult = 1, len = 0, b;
            do { if (idx >= c.buf.length) return; b = c.buf[idx++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
            if (c.buf.length < idx + len) return;
            var frame = c.buf.subarray(0, idx + len);
            c.buf = c.buf.subarray(idx + len);
            var ft = frame[0] & 0xF0;
            if (ft === 0x20) {
              if (frame[3] === 0) ws.send(pkt(0x82, cat([new Uint8Array([0, 1]), eStr(topic), new Uint8Array([0])])));
              else try { ws.close(); } catch (e) {}
            } else if (ft === 0x90) {
              c.ok = true;
              if (!readyOnce) { readyOnce = true; if (onReady) onReady(); }
            } else if (ft === 0x30) {
              onMsg(parsePub(frame));
            }
          }
        };
        ws.onerror = function () {};
        ws.onclose = function () {
          clearInterval(c.ping); c.ok = false;
          if (!dead && c.ws === ws) c.rt = setTimeout(connect, 3000);
        };
      }
      connect();
      return c;
    }
    BROKERS.forEach(function (u) { clients.push(openOne(u)); });
    return {
      publish: function (obj) {
        var s = JSON.stringify(obj), data = pubPkt(topic, s), n = 0;
        clients.forEach(function (c) { if (c.ok && c.ws && c.ws.readyState === 1) { try { c.ws.send(data); n++; } catch (e) {} } });
        return n;
      },
      close: function () {
        dead = true;
        clients.forEach(function (c) { clearInterval(c.ping); clearTimeout(c.rt); try { if (c.ws) c.ws.close(); } catch (e) {} });
      }
    };
  }

  function post(me, obj) { if (me && me.relay) me.relay.publish(obj); }
  function css() {
    if (D.getElementById("tvl-css")) return;
    var st = D.createElement("style"); st.id = "tvl-css";
    st.textContent = ".tvl{display:flex;gap:1.4em;align-items:center;flex-wrap:wrap;padding:1em 0 1.2em;color:#fff;font-family:inherit}" +
      ".tvl .tvl-qr{flex:none;width:10em;height:10em;background:#fff;border-radius:.7em;padding:.6em;box-sizing:border-box}.tvl .tvl-qr canvas{width:100%;height:100%;image-rendering:pixelated;display:block}" +
      ".tvl .tvl-s{flex:1;min-width:13em}.tvl ol{margin:0 0 .8em;padding-left:1.3em;line-height:1.55;font-size:1.05em}.tvl ol b{color:#ffd200}" +
      ".tvl .tvl-c{display:inline-block;white-space:nowrap;font:700 2.5em/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;background:#000;color:#7dff4a;padding:.18em .45em;border-radius:.2em;border:3px solid #ffffff44;margin:.1em 0 .25em}" +
      ".tvl .tvl-m{font-size:.95em;color:#bfe6ff;min-height:1.3em}.tvl .tvl-m.ok{color:#7dff4a;font-size:1.25em;font-weight:700}.tvl .tvl-m.er{color:#ffb000}";
    D.head.appendChild(st);
  }
  function loadQR(src) { return W.qrcode ? Promise.resolve() : new Promise(function (ok) { var s = D.createElement("script"); s.src = src || "qrcode.js"; s.onload = ok; s.onerror = ok; D.head.appendChild(s); }); }
  function drawQR(cv, text) {
    if (!W.qrcode) return; var q = W.qrcode(0, "M"); q.addData(text); q.make();
    var n = q.getModuleCount(), s = Math.max(4, Math.floor(400 / n)), x = cv.getContext("2d"), r, k; cv.width = cv.height = n * s;
    x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.fillStyle = "#000";
    for (r = 0; r < n; r++) for (k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(k * s, r * s, s, s);
  }
  function msg(t, cls) { if (!S || !S.el) return; var m = S.el.querySelector(".tvl-m"); if (m) { m.textContent = t; m.className = "tvl-m" + (cls ? " " + cls : ""); } }
  function stop() { if (!S) return; try { if (S.relay) S.relay.close(); } catch (e) {} clearInterval(S.tick); S = null; }
  function draw() {
    if (!S || !S.el) return; var o = S.opts, c = S.code;
    S.el.innerHTML = '<div class="tvl"><div class="tvl-qr"><canvas></canvas></div><div class="tvl-s"><ol>' +
      "<li>Scan the code with your phone camera, or go to <b>" + esc(shortUrl(o.app)) + "</b></li>" +
      "<li>Enter this code on your phone:</li></ol>" +
      '<div class="tvl-c">' + c.slice(0, 3) + "-" + c.slice(3) + "</div>" +
      '<ol start="3"><li>Sign in on your phone. This ' + esc(dev()) + " signs in by itself.</li></ol>" +
      '<div class="tvl-m">' + (S.connected ? "Waiting for your phone\u2026" : "Connecting\u2026") + "</div></div></div>";
    loadQR(o.qr).then(function () { if (S && S.el) drawQR(S.el.querySelector("canvas"), linkUrl(o.app)); });
  }
  function onMsg(raw) {
    var m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!S || S.done || !m || !m.n) return;
    var me = S;
    if (m.t === "hi") {
      post(me, { t: "pk", n: m.n, pk: me.pub, dev: dev(), app: me.opts.app });
      if (!me.seenHi[m.n]) { me.seenHi[m.n] = 1; msg("Phone connected. Sign in on your phone\u2026"); }
      return;
    }
    if (m.t !== "tok" || !m.pk || !m.iv || !m.ct) return;
    if (me.seenTok[m.n]) return;
    me.seenTok[m.n] = 1;
    W.crypto.subtle.importKey("raw", ub64(m.pk), { name: "ECDH", namedCurve: "P-256" }, false, [])
      .then(function (pk) { return W.crypto.subtle.deriveKey({ name: "ECDH", public: pk }, me.priv, { name: "AES-GCM", length: 256 }, false, ["decrypt"]); })
      .then(function (k) { return W.crypto.subtle.decrypt({ name: "AES-GCM", iv: ub64(m.iv) }, k, ub64(m.ct)); })
      .then(function (pt) {
        var s = JSON.parse(new TextDecoder().decode(pt));
        if (!s || !s.access_token || !s.refresh_token || !s.user || !s.user.id) throw new Error("bad");
        if (S !== me || me.done) return;
        me.done = true;
        W.localStorage.setItem(SKEY, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + 3600, user: s.user }));
        var nm = (s.user.user_metadata || {}).display_name || "Member";
        post(me, { t: "ok", n: m.n, name: nm });
        msg("\u2713 Signed in as " + nm + "!", "ok");
        var cb = me.opts.onDone; setTimeout(function () { stop(); if (cb) cb(nm); }, 2500);
      })
      .catch(function () { delete me.seenTok[m.n]; msg("That didn't work. Try again on your phone.", "er"); });
  }
  function listen() {
    var me = S;
    if (!W.WebSocket) { msg("This TV can't do phone sign-in. Use the form instead.", "er"); return; }
    me.relay = mqttRelay(me.topic, onMsg, function () {
      if (S !== me || me.done) return;
      me.connected = true;
      msg("Waiting for your phone\u2026");
    });
  }
  function start(el, opts) {
    stop();
    if (!W.crypto || !W.crypto.subtle || !W.TextEncoder || !W.WebSocket) { el.innerHTML = '<div class="tvl"><div class="tvl-m er">Phone sign-in isn\'t supported on this device. Use the form instead.</div></div>'; return; }
    var me = { code: newCode(), born: Date.now(), el: el, opts: opts || {}, seen: Date.now(), seenHi: {}, seenTok: {}, connected: false }; S = me;
    W.crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]).then(function (kp) {
      me.priv = kp.privateKey; return W.crypto.subtle.exportKey("raw", kp.publicKey);
    }).then(function (raw) { me.pub = b64u(raw); return topicFor(me.code); }).then(function (t) {
      if (S !== me) return; me.topic = t; draw(); listen();
      me.tick = setInterval(function () {
        if (S !== me || me.done) return;
        if (me.el && D.contains(me.el)) me.seen = Date.now(); else if (Date.now() - me.seen > 5000) return stop(); // screen closed
        if (Date.now() - me.born > LIFE) start(me.el, me.opts); // new code every 10 minutes
      }, 1000);
    }).catch(function () { el.innerHTML = '<div class="tvl"><div class="tvl-m er">Phone sign-in isn\'t available right now. Use the form instead.</div></div>'; });
  }
  W.CableTVLogin = {
    mount: function (el, opts) { css(); if (S && !S.done && Date.now() - S.born < LIFE - 60000 && S.topic && (S.opts.app === (opts || {}).app)) { S.el = el; S.opts = opts || {}; draw(); return; } start(el, opts); },
    newCode: function () { if (S && S.el) start(S.el, S.opts); },
    stop: stop
  };
})(window, document);
