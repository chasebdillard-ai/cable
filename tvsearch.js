/* Cable TV-remote search navigation (2026-12-18).
   On TV remotes (Fire TV / Google TV / onn APK, Samsung Tizen, LG webOS, Xbox browser, game pads) arrow keys
   used to stay stuck in a focused text box: app.js's document handler grabbed Up/Down before the box's own
   handler, so the result highlight moved while the box kept DOM focus (Left/Right edited text, OK re-ran the box).
   This runs first (window capture) while a search / sync box has focus:
     Down or OK  -> leave the box, close the Android keyboard, highlight the first result (OK then opens it)
     Up          -> leave the box to the top menu
     Left/Right  -> still edit the text
   and in results, Up from the top row goes back into the box. Also gives the Cross-Device Sync window
   D-pad focus (code box -> Sync Now). Touch and mouse are unaffected (key events only). */
(function (W, D) {
  "use strict";
  if (W.__cableTvSearch) return; W.__cableTvSearch = 1;
  var ENTER = { 13: 1, 23: 1, 65376: 1 }; // Enter, Android DPAD_CENTER, Samsung IME Done
  function C() { return W.CABLE && W.CABLE.tvnav; }
  function nat() { return W.CableNative || null; }
  function hideKb() {
    var N = nat(); if (!N) return;
    try { N.setTyping && N.setTyping(false); } catch (e) {}
    try { N.hideKeyboard && N.hideKeyboard(); } catch (e) {}
  }
  function isText(el) { return !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/^(button|submit|checkbox|radio|range|color|file)$/i.test(el.type || ""); }
  function vis(el) { return !!el && !el.disabled && !el.hidden && (el.offsetWidth || el.offsetHeight || (el.getClientRects && el.getClientRects().length)); }
  function stop(e) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
  function leave(inp) { try { inp.blur(); } catch (e) {} hideKb(); }
  // OK on an empty box means "I want to type": keep the box and bring up the TV keyboard (Fire TV / Android app),
  // instead of leaving it (2026-12-19: OK used to kick the remote out of an empty box, so the keyboard never opened).
  function wantsKb(inp, k, e) {
    if (k !== "ok" || String(inp.value || "").replace(/\s+/g, "")) return false;
    e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); // no preventDefault: let the WebView open its own keyboard too
    var N = nat();
    if (N) { try { N.setTyping && N.setTyping(true); } catch (x) {} try { N.showKeyboard && N.showKeyboard(); } catch (x) {} }
    return true;
  }
  function kind(e) {
    var k = e.key, kc = e.keyCode;
    if (k === "ArrowDown" || kc === 40) return "down";
    if (k === "ArrowUp" || kc === 38) return "up";
    if (k === "ArrowLeft" || kc === 37) return "left";
    if (k === "ArrowRight" || kc === 39) return "right";
    if (k === "Enter" || ENTER[kc]) return "ok";
    if (kc === 65385) return "cancel"; // Samsung IME Cancel
    return null;
  }
  // Leaving a text box (any way: Down/OK, Back, touch elsewhere) closes the Fire TV / Android keyboard so it
  // can't keep eating the arrow keys. Deferred so the On Demand box re-render (blur+refocus while typing) doesn't flicker.
  D.addEventListener("focusout", function (e) {
    if (!isText(e.target) || !nat()) return;
    setTimeout(function () { if (!isText(D.activeElement)) hideKb(); }, 120);
  }, true);

  function firstResult() {
    return D.querySelector("#srres .f") || null;
  }
  function searchBox(inp, k) {
    var T = C(); if (!T) return false;
    if (k === "down" || k === "ok") {
      var r = firstResult();
      leave(inp);
      if (!r) { var sc = D.getElementById("search"); r = sc && T.find(sc, inp, "down"); }
      if (r) T.focus(r, D.getElementById("search"));
      return true;
    }
    if (k === "up") { leave(inp); T.focus(null); T.bar(); return true; }
    return false;
  }
  function odBox(inp, k) {
    var T = C(); if (!T) return false;
    if (k === "down" || k === "ok") { leave(inp); if (!T.odList()) T.odKb(); return true; }
    if (k === "up") { leave(inp); T.bar(); return true; }
    return false;
  }
  // Search results: Up from the top row goes back into the box (instead of jumping to the menu bar).
  function searchResultsUp() {
    var T = C(); if (!T || T.mode() !== "search") return false;
    var sc = D.getElementById("search"), cur = T.cur(), inp = D.getElementById("srq");
    if (!sc || !cur || !inp || !sc.contains(cur) || cur.closest(".sr-in")) return false;
    var nx = T.find(sc, cur, "up");
    if (nx && !nx.closest(".sr-in")) return false; // still room to move up inside the screen
    T.focus(null);
    try { inp.focus({ preventScroll: true }); } catch (e) { try { inp.focus(); } catch (e2) {} }
    return true;
  }

  // Cross-Device Sync window: plain buttons + one code box, no remote navigation of its own.
  function syncNav(m, e, k) {
    var a = D.activeElement, inp = m.querySelector("#csy-in"), pull = m.querySelector("#csy-pull");
    var els = [].slice.call(m.querySelectorAll("button,input")).filter(vis);
    if (!els.length) return;
    if (a === inp) {
      if (k === "left" || k === "right") { e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); return; } // text editing
      if (k === "down" || k === "ok") { stop(e); leave(inp); if (pull) pull.focus(); return; }
      if (k === "cancel") { stop(e); leave(inp); return; }
      if (k !== "up") return;
    }
    if (!k || k === "cancel") return;
    stop(e);
    if (!m.contains(a) || els.indexOf(a) < 0) { (m.querySelector("#csy-send") || els[0]).focus(); return; }
    if (k === "ok") { if (a !== inp) a.click(); return; }
    var nx = near(els, a, k);
    if (nx) { if (a === inp) leave(inp); nx.focus(); }
  }
  function near(els, from, dir) {
    var r = from.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, best = null, bd = 1e9;
    els.forEach(function (el) {
      if (el === from) return;
      var q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, dx = x - cx, dy = y - cy, main, off;
      if (dir === "down") { main = dy; off = dx; } else if (dir === "up") { main = -dy; off = dx; }
      else if (dir === "right") { main = dx; off = dy; } else { main = -dx; off = dy; }
      if (main <= 1) return;
      var d = main + 2 * Math.abs(off);
      if (d < bd) { bd = d; best = el; }
    });
    if (!best) { // fall back to document order
      var i = els.indexOf(from); best = els[dir === "down" || dir === "right" ? i + 1 : i - 1] || null;
    }
    return best;
  }

  W.addEventListener("keydown", function (e) {
    var k = kind(e); if (!k) return;
    var sm = D.getElementById("cable-sync-modal");
    if (sm) return syncNav(sm, e, k);
    var a = D.activeElement;
    if (a && a.id === "srq") { if (k === "cancel") { stop(e); leave(a); return; } if (wantsKb(a, k, e)) return; if (searchBox(a, k)) stop(e); return; }
    if (a && a.id === "odq") { if (k === "cancel") { stop(e); leave(a); return; } if (wantsKb(a, k, e)) return; if (odBox(a, k)) stop(e); return; }
    if (k === "up" && !isText(a) && searchResultsUp()) stop(e);
  }, true);

  var st = D.createElement("style");
  st.textContent = "#cable-sync-modal button:focus,#cable-sync-modal input:focus{outline:3px solid #fff;outline-offset:3px;box-shadow:0 0 0 6px rgba(255,180,60,.55)}" +
    "#srq:focus,#odq:focus{outline:3px solid #fff;outline-offset:2px}" +
    "@media (pointer:coarse){html.tv .kb{display:grid}}";
  (D.head || D.documentElement).appendChild(st);
})(window, document);
