/* Cable extension core (2026-12-14). Shared helpers for the feature files (profiles.js, kids, perks features).
   Loaded BEFORE app.js. app.js calls in through small hooks only:
     cbH(name, ...)      -> CX.on(name, fn) handlers (first handler that returns a truthy value wins)
     cbRows()/cbAct()    -> extra Settings rows (CX.row / CX.act)
     cbRA(key)           -> extra remote-menu buttons (CX.remote)
   Plain ES5 (old Fire TV / TV WebViews). Never touches playback by itself. */
(function (W, D) {
  "use strict";
  if (W.CX) return;
  var H = {}, ROWS = [], ACTS = {}, RA = W.CABLE_RA = W.CABLE_RA || {}, stack = [];
  var TV = /SMART-TV|SmartTV|Tizen|Web0S|webOS|AFT[A-Z]|CrKey|BRAVIA|Android TV|GoogleTV|AppleTV|HbbTV|NetCast|Roku|Silk\/.*TV|DTV|Large Screen|Xbox|PlayStation/i.test(navigator.userAgent) || !!W.TVNative || /[?&]tv=1/.test(location.search);

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function isTV() { return TV || D.documentElement.classList.contains("tv"); }
  function toast(msg, ms) {
    var t = D.getElementById("toast"); if (!t) return;
    t.textContent = msg; t.hidden = false; clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2800);
  }
  function perk() { var p = W.CABLE_PERKS; return !!(p && p.on()); }
  function nag(what) { var p = W.CABLE_PERKS; if (p) p.nag(what); else toast(what + " is a Cable+ feature."); return false; }
  function hpin(p) { var h = 2166136261, s = "cable-kpin:" + p; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; } return (h >>> 0).toString(36); }

  /* ---------- hooks ---------- */
  function on(name, fn) { (H[name] = H[name] || []).push(fn); }
  W.cbH = function (name) {
    var L = H[name]; if (!L) return;
    var a = [].slice.call(arguments, 1);
    for (var i = 0; i < L.length; i++) { try { var r = L[i].apply(null, a); if (r) return r; } catch (e) { try { console.warn("cbH", name, e); } catch (x) {} } }
  };
  function row(fn) { ROWS.push(fn); }
  function act(key, fn) { ACTS[key] = fn; }
  W.cbRows = function () { var out = []; ROWS.forEach(function (f) { try { var r = f(); if (r) out = out.concat(r[0] && typeof r[0] === "object" ? r : [r]); } catch (e) {} }); return out; };
  W.cbAct = function (k, dir) { var f = ACTS[k]; if (!f) return false; try { f(dir || 1); } catch (e) {} return true; };
  W.cbRA = function (k) { var f = RA[k]; if (!f) return false; try { f(); } catch (e) {} return true; };
  function settingsRe(key) { try { var C = W.CABLE; if (C && C.S && C.S.mode === "settings" && C.setRe) C.setRe(key); } catch (e) {} }

  /* ---------- remote-menu buttons ---------- */
  function remote(key, label, icon, fn) {
    RA[key] = fn;
    function add() {
      var rem = D.getElementById("remote"); if (!rem) return;
      if (rem.querySelector('[data-r="' + key + '"]')) return;
      var b = D.createElement("button"); b.type = "button"; b.setAttribute("data-r", key); b.setAttribute("aria-label", label);
      b.innerHTML = '<span class="cx-ri" aria-hidden="true">' + icon + '</span><span>' + esc(label) + '</span>';
      var ref = rem.querySelector('[data-r="settings"]'); rem.insertBefore(b, ref || null);
    }
    if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", add); else add();
  }

  /* ---------- keys ---------- */
  function keyOf(ev, typing) {
    var k = ev.key, c = ev.keyCode;
    if (k === "ArrowUp" || c === 38) return "up";
    if (k === "ArrowDown" || c === 40) return "down";
    if (k === "ArrowLeft" || c === 37) return typing ? "" : "left";
    if (k === "ArrowRight" || c === 39) return typing ? "" : "right";
    if (k === "Enter" || c === 13 || c === 23) return "ok";
    if (k === "Escape" || k === "GoBack" || k === "BrowserBack" || c === 4 || c === 461 || c === 10009 || c === 27 || (k === "Backspace" && !typing)) return "back";
    if (k === "MediaPlayPause" || c === 179 || c === 415 || c === 19 || c === 85) return "pp";
    if (k === "MediaFastForward" || c === 417 || c === 228 || c === 90) return "ff";
    if (k === "MediaRewind" || c === 412 || c === 227 || c === 89) return "rw";
    if (k === " " && !typing) return "ok";
    return "";
  }
  function vis(el) { if (el.disabled || el.closest("[hidden]")) return false; return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) || !(D.body && D.body.offsetWidth); }
  function items(m) { return [].slice.call(m.box.querySelectorAll(".cx-f")).filter(vis); }
  function setF(m, el) {
    if (m.cur && m.cur !== el) m.cur.classList.remove("cx-on");
    m.cur = el || null; if (!el) return;
    el.classList.add("cx-on");
    try { if (el.tagName !== "INPUT" && el.tagName !== "TEXTAREA") el.focus({ preventScroll: true }); } catch (e) {}
    try { el.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch (e) {}
  }
  function move(m, dir) {
    var L = items(m); if (!L.length) return;
    var cur = m.cur && L.indexOf(m.cur) >= 0 ? m.cur : null;
    if (!cur) return setF(m, L[0]);
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bs = 1e9;
    L.forEach(function (el) {
      if (el === cur) return;
      var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - ax, dy = y - ay, p, q;
      if (dir === "right") { if (dx <= 2) return; p = dx; q = Math.abs(dy); }
      else if (dir === "left") { if (dx >= -2) return; p = -dx; q = Math.abs(dy); }
      else if (dir === "down") { if (dy <= 2) return; p = dy; q = Math.abs(dx); }
      else { if (dy >= -2) return; p = -dy; q = Math.abs(dx); }
      var s = p + q * 2.5; if (s < bs) { bs = s; best = el; }
    });
    if (!best) { var i = L.indexOf(cur); best = (dir === "down" || dir === "right") ? L[Math.min(L.length - 1, i + 1)] : L[Math.max(0, i - 1)]; }
    setF(m, best);
  }
  W.addEventListener("keydown", function (ev) {
    var m = stack[stack.length - 1]; if (!m) return;
    // the app's own PIN/confirm dialog sits above us: let it have the keys
    try { if (W.CABLE && W.CABLE.dlg && W.CABLE.dlg()) return; } catch (e) {}
    var t = ev.target, typing = t && /INPUT|TEXTAREA/.test(t.tagName) && m.box.contains(t);
    var k = keyOf(ev, typing);
    if (typing && !k) { ev.stopImmediatePropagation(); return; }
    if (m.digits && /^[0-9]$/.test(ev.key || "")) { ev.preventDefault(); ev.stopImmediatePropagation(); m.digits(ev.key); return; }
    if (!k && !m.all) { ev.stopImmediatePropagation(); return; }
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (m.onKey && m.onKey(k, ev)) return;
    if (k === "back") return m.back ? m.back() : m.close();
    if (k === "up" || k === "down" || k === "left" || k === "right") return move(m, k);
    if (k === "ok") {
      var c = m.cur; if (!c) return move(m, "down");
      if (/INPUT|TEXTAREA|SELECT/.test(c.tagName)) { if (typing) { c.blur(); move(m, "down"); } else c.focus(); return; }
      c.click();
    }
  }, true);
  function hookBack() {
    var cb = W.__cableBack;
    if (cb && !cb.__cx) { W.__cableBack = function () { var m = stack[stack.length - 1]; if (m) { m.back ? m.back() : m.close(); return "handled"; } return cb.apply(this, arguments); }; W.__cableBack.__cx = 1; }
    var C = W.CABLE;
    if (C && C.backTop && !C.backTop.__cx) { var bt = C.backTop; C.backTop = function () { var m = stack[stack.length - 1]; if (m) { m.back ? m.back() : m.close(); return "handled"; } return bt.apply(this, arguments); }; C.backTop.__cx = 1; }
  }
  setInterval(hookBack, 1500);

  /* ---------- modal ---------- */
  function modal(o) {
    o = o || {};
    var root = D.createElement("div"); root.className = "cx-ov" + (o.cls ? " " + o.cls : "") + (isTV() ? " cx-tv" : "");
    root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true");
    if (o.label) root.setAttribute("aria-label", o.label);
    root.innerHTML = '<div class="cx-box"></div>';
    var m = { root: root, box: root.firstChild, cur: null, onKey: o.onKey, back: o.back, digits: o.digits, all: o.all, onClose: o.onClose, open: true };
    m.close = function () {
      if (!m.open) return; m.open = false;
      var i = stack.indexOf(m); if (i >= 0) stack.splice(i, 1);
      if (root.parentNode) root.parentNode.removeChild(root);
      if (m.onClose) try { m.onClose(); } catch (e) {}
      var top = stack[stack.length - 1]; if (top && top.cur) setF(top, top.cur);
    };
    m.render = function (html, focusSel) {
      m.box.innerHTML = html; m.cur = null;
      var f = (focusSel && m.box.querySelector(focusSel)) || m.box.querySelector(".cx-f.cx-auto") || items(m)[0];
      if (f) setF(m, f);
    };
    m.focus = function (el) { setF(m, el); };
    root.addEventListener("click", function (ev) {
      if (ev.target === root && !o.sticky) { m.back ? m.back() : m.close(); return; }
      var f = ev.target.closest && ev.target.closest(".cx-f"); if (f && m.box.contains(f)) { if (m.cur !== f) setF(m, f); }
    });
    (D.body || D.documentElement).appendChild(root);
    stack.push(m);
    if (o.html != null) m.render(o.html);
    return m;
  }
  function top() { return stack[stack.length - 1] || null; }

  /* ---------- PIN pad ---------- */
  // o: {title, sub, set:true -> asks twice and returns the pin, check:fn(pin)->bool, done:fn(result)}
  function pin(o) {
    var s = "", first = null, m;
    function dots() { var h = ""; for (var i = 0; i < 4; i++) h += "<i>" + (i < s.length ? "\u2022" : "") + "</i>"; return h; }
    function paint(msg) { var d = m.box.querySelector(".cx-pin"); if (d) d.innerHTML = dots(); if (msg != null) m.box.querySelector(".cx-sub").textContent = msg; }
    function finish(r) { m.close(); try { o.done(r); } catch (e) {} }
    function full() {
      var p = s; s = "";
      if (o.set) {
        if (!first) { first = p; return paint("Enter the same PIN again"); }
        if (first !== p) { first = null; return paint("PINs didn't match \u2013 choose a 4-digit PIN"); }
        return finish(p);
      }
      if (o.check(p)) return finish(true);
      paint("Wrong PIN \u2013 try again");
    }
    function press(d) {
      if (d === "X") return finish(false);
      if (d === "\u232b") s = s.slice(0, -1); else if (d === "OK") { if (s.length === 4) full(); return; } else if (s.length < 4) s += d;
      paint(); if (s.length === 4) setTimeout(full, 120);
    }
    m = modal({ cls: "cx-pinov", label: o.title, digits: press, back: function () { finish(false); }, sticky: true,
      onKey: function (k) { if (k === "back") { finish(false); return true; } } });
    m.render('<div class="cx-h">' + esc(o.title) + '</div><div class="cx-sub">' + esc(o.sub || "") + '</div><div class="cx-pin">' + dots() + '</div><div class="cx-pad">' +
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "\u232b", "0", "OK"].map(function (d, i) { return '<button type="button" class="cx-f' + (i === 4 ? " cx-auto" : "") + '" data-d="' + d + '">' + d + "</button>"; }).join("") +
      '</div><button type="button" class="cx-f cx-b cx-cancel" data-d="X">Cancel</button>');
    m.box.addEventListener("click", function (ev) { var b = ev.target.closest("[data-d]"); if (b) press(b.dataset.d); });
    return m;
  }

  W.CX = { on: on, row: row, act: act, remote: remote, modal: modal, top: top, pin: pin, toast: toast, esc: esc, read: read, write: write,
    isTV: isTV, perk: perk, nag: nag, hpin: hpin, keyOf: keyOf, settingsRe: settingsRe };
})(window, document);
