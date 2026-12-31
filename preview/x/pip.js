/* Cable Prism: Picture-in-Picture (2026-12-31). Port of pip.js:
   1. Corner PiP: pin a live channel to a floating 16:9 corner TV and keep browsing (Home, Guide, On Demand, Search) or
      watch a second channel full screen. Swap (with the channel playing full screen), Sound (moves the sound to the
      corner), Move (cycles corners; drag to move on touch / mouse, snaps to a corner), Pop out (system PiP), Close.
      Corner saved in cable_pip_pos (0-3, same as the old app). The old corner PiP took network feeds only; the Prism one
      also plays Cable-programmed channels (schedule-locked, via X.mini).
   2. System PiP: pops the full-screen picture out above other apps (document.pictureInPictureEnabled or Safari's
      webkitSetPresentationMode). Player button + More sheet.
   Shortcut: P (keyboard). Free, like the old app. */
(function () {
  var W = window, D = document, X = W.P5; if (!X || !X.px || !X.mini) return;
  var $ = X.$, esc = X.esc;
  var POS = ["pos-tr", "pos-br", "pos-tl", "pos-bl"], pi = 0;
  try { var sp = parseInt(X.LS.getItem("cable_pip_pos") || "0", 10); if (sp >= 0 && sp < 4) pi = sp; } catch (e) {}
  var box = null, vid = null, h = null, chId = null, aud = false;
  function osOK(v) { if (!v) return false; if (D.pictureInPictureEnabled && typeof v.requestPictureInPicture === "function" && !v.disablePictureInPicture) return "w3c"; if (typeof v.webkitSupportsPresentationMode === "function" && v.webkitSupportsPresentationMode("picture-in-picture")) return "webkit"; return false; }
  function popOut(v) {
    var m = osOK(v); if (!m) return X.toast("This browser can't pop the picture out");
    try {
      if (m === "w3c") { if (D.pictureInPictureElement === v) D.exitPictureInPicture(); else v.requestPictureInPicture()["catch"](function () { X.toast("Couldn't pop out the picture"); }); }
      else v.webkitSetPresentationMode(v.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture");
    } catch (e) { X.toast("Couldn't pop out the picture"); }
  }
  function mainMute(m) { var P = X.player(); if (P) try { P.v.muted = !!m; } catch (e) {} }
  function ensure() {
    if (box) return;
    box = D.createElement("div"); box.id = "cable-pip"; box.className = "pip5 xf " + POS[pi]; box.hidden = true; box.setAttribute("role", "region"); box.setAttribute("aria-label", "Picture in Picture");
    box.innerHTML = '<video playsinline webkit-playsinline muted autoplay></video><div class="pip5-top"><span class="pip5-badge">PiP</span><span class="pip5-ch"></span><span class="pip5-st">MUTED</span></div>' +
      '<div class="pip5-hud"><button type="button" data-pip="full" title="Watch full screen">Watch</button><button type="button" data-pip="swap" title="Swap with the channel playing">\u21c4 Swap</button><button type="button" data-pip="aud">Sound</button><button type="button" data-pip="pos" title="Move corner">Move</button>' +
      '<button type="button" data-pip="os" title="Pop out over other apps">Pop out</button><button type="button" class="pip5-x" data-pip="close" aria-label="Close PiP">\u2715</button></div>';
    D.body.appendChild(box); vid = $("video", box);
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-pip]"); if (!b) return; e.stopPropagation();
      var a = b.getAttribute("data-pip");
      if (a === "close") close(); else if (a === "swap") swap(); else if (a === "aud") sound(); else if (a === "pos") corner(); else if (a === "os") popOut(vid); else if (a === "full") { var id = chId; close(true); X.playChannel(id); }
    });
    var drag = null, top = $(".pip5-top", box);
    top.addEventListener("pointerdown", function (e) { var r = box.getBoundingClientRect(); drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height }; box.classList.add("drag"); box.style.left = r.left + "px"; box.style.top = r.top + "px"; box.style.right = "auto"; box.style.bottom = "auto"; try { top.setPointerCapture(e.pointerId); } catch (x) {} });
    top.addEventListener("pointermove", function (e) { if (!drag || e.pointerId !== drag.id) return; box.style.left = Math.max(8, Math.min(W.innerWidth - drag.w - 8, e.clientX - drag.dx)) + "px"; box.style.top = Math.max(8, Math.min(W.innerHeight - drag.h - 8, e.clientY - drag.dy)) + "px"; });
    var end = function (e) { if (!drag || e.pointerId !== drag.id) return; var r = box.getBoundingClientRect(), right = r.left + r.width / 2 >= W.innerWidth / 2, bottom = r.top + r.height / 2 >= W.innerHeight / 2; pi = right ? (bottom ? 1 : 0) : (bottom ? 3 : 2); save(); box.classList.remove("drag"); box.style.left = box.style.top = box.style.right = box.style.bottom = ""; paintPos(); drag = null; };
    top.addEventListener("pointerup", end); top.addEventListener("pointercancel", end);
  }
  function save() { try { X.LS.setItem("cable_pip_pos", String(pi)); } catch (e) {} }
  function paintPos() { POS.forEach(function (p, i) { box.classList.toggle(p, i === pi); }); }
  function hud() {
    if (!box) return; var c = X.S.chById[chId] || {};
    $(".pip5-ch", box).textContent = (c.n || "") + " " + (c.name || "");
    $(".pip5-st", box).textContent = aud ? "SOUND ON" : "MUTED";
    var a = $('[data-pip="aud"]', box); a.classList.toggle("on", aud); a.textContent = aud ? "Sound on" : "Sound off";
    $('[data-pip="os"]', box).hidden = !osOK(vid);
    $('[data-pip="swap"]', box).hidden = !(X.player() && X.player().live);
  }
  function load(id) { chId = id; if (h) h.stop(); vid.muted = !aud; h = X.mini(vid, id); hud(); }
  function open(id) {
    ensure(); var P = X.player();
    id = id || (P && P.live ? P.chId : null) || X.LS.getItem("cable_chid") || (X.S.ch[0] && X.S.ch[0].id);
    if (!X.S.chById[id]) return false;
    aud = false; box.hidden = false; load(id);
    if (P && P.live && P.chId === id) X.closePlayer();
    hud();
    X.toast("PiP pinned: " + X.S.chById[id].n + " " + X.S.chById[id].name + " \u00b7 Browse or tune a 2nd channel!");
    return true;
  }
  function close(quiet) { if (!box || box.hidden) return; if (aud) { aud = false; mainMute(false); } if (h) { h.stop(); h = null; } chId = null; box.hidden = true; if (!quiet) X.toast("PiP closed"); }
  function swap() { var P = X.player(); if (!P || !P.live || !chId) return; var main = P.chId, pip = chId; load(main); X.playChannel(pip); X.toast("Swapped"); }
  function sound() { aud = !aud; vid.muted = !aud; mainMute(aud); hud(); }
  function corner() { pi = (pi + 1) % 4; save(); paintPos(); }
  W.addEventListener("p5:play", function () { if (box && !box.hidden) { setTimeout(function () { mainMute(aud); hud(); }, 0); } });
  W.addEventListener("p5:close", function () { if (box && !box.hidden) setTimeout(hud, 0); });
  W.addEventListener("p5:multiview", function (e) { if (e.detail && e.detail.on) close(true); });
  D.addEventListener("keydown", function (e) { if (e.keyCode !== 80 || e.ctrlKey || e.metaKey || e.altKey) return; var a = D.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return; if (box && !box.hidden) close(); else open(); });

  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><rect x="12" y="11" width="7.5" height="6" rx="1.2" fill="currentColor" stroke="none"/></svg>';
  X.px.addQuick({ id: "pip", label: "Picture in Picture", order: 20, svg: SVG, show: function (P) { return !!osOK(P.v); }, on: function () { return !!(D.pictureInPictureElement); }, run: function (P) { popOut(P.v); } });
  X.px.addAct({ id: "pin", order: 52, label: "Pin to corner (PiP)", sub: "Keep this channel playing while you browse", show: function (P) { return P.live; }, run: function (P) { open(P.chId); } });
  X.px.addAct({ id: "popout", order: 54, label: "Pop out picture", sub: "System Picture in Picture over other apps", show: function (P) { return !!osOK(P.v); }, run: function (P) { popOut(P.v); } });
  X.PIP = { open: open, close: close, swap: swap, toggle: function () { if (box && !box.hidden) close(); else open(); }, isOpen: function () { return !!(box && !box.hidden); }, channel: function () { return chId; } };
})();
