/* Cable rail navigation for mouse users (2026-12-24, PC viewer report: "can't slide movies from the right hand side over").
   Horizontal rows (Home / On Demand / Search rails, season chips, tabs) scroll sideways with touch, a trackpad, Shift+wheel or
   the TV remote, but a plain desktop mouse had no way to move them: the scrollbars are hidden and the wheel scrolls the page.
   For a fine pointer that can hover (desktop mouse) this adds:
   - left / right arrow buttons on the edges of the row under the pointer (only when that side has more to show);
   - click-and-drag to slide a row (a drag never opens the card it started on);
   - Shift+wheel and trackpad sideways scroll keep working (native), and Shift+wheel is also handled in browsers that don't.
   Touch, phones and TVs (html.tv, D-pad) are untouched: nothing here runs for touch / pen input or on html.tv. Plain ES5. */
(function (W, D) {
  "use strict";
  if (W.CABLE_RAILNAV) return;
  var SEL = ".rail,.bx-seasons,.bx-tabs";
  var mq = W.matchMedia ? W.matchMedia("(hover:hover) and (pointer:fine)") : null;
  function off() { var de = D.documentElement; return de.classList.contains("tv") || (mq && !mq.matches); }
  function closestRail(el) {
    while (el && el.nodeType === 1) {
      if (el.matches ? el.matches(SEL) : el.msMatchesSelector && el.msMatchesSelector(SEL)) return el;
      el = el.parentNode;
    }
    return null;
  }
  function scrollable(r) { return r && r.scrollWidth - r.clientWidth > 4; }

  /* ---------- arrow buttons (one shared pair, placed over the hovered rail) ---------- */
  var st = D.createElement("style");
  st.textContent =
    ".crn-a{position:fixed;z-index:40;display:none;align-items:center;justify-content:center;width:2.9rem;height:2.9rem;margin:0;padding:0;border:0;border-radius:50%;cursor:pointer;" +
    "background:rgba(12,16,30,.78);color:#fff;box-shadow:0 0 0 1px rgba(255,255,255,.28),0 .4rem 1.2rem rgba(0,0,0,.45);transition:background .15s,transform .15s,opacity .15s;-webkit-tap-highlight-color:transparent}" +
    ".crn-a.on{display:flex}.crn-a:hover{background:rgba(12,16,30,.95);transform:scale(1.08)}.crn-a:active{transform:scale(.95)}" +
    ".crn-a svg{width:1.3rem;height:1.3rem;fill:none;stroke:currentColor;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}" +
    "html.tv .crn-a{display:none!important}" +
    ".crn-drag,.crn-drag *{cursor:grabbing!important;-webkit-user-select:none!important;user-select:none!important}";
  (D.head || D.documentElement).appendChild(st);
  function mk(dir) {
    var b = D.createElement("button");
    b.type = "button"; b.className = "crn-a crn-" + dir; b.tabIndex = -1;
    b.setAttribute("aria-label", dir === "l" ? "Scroll row left" : "Scroll row right");
    b.innerHTML = '<svg viewBox="0 0 24 24"><path d="' + (dir === "l" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '"/></svg>';
    b.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      if (!cur) return;
      var by = Math.max(160, cur.clientWidth * 0.85) * (dir === "l" ? -1 : 1);
      try { cur.scrollBy({ left: by, behavior: "smooth" }); } catch (x) { cur.scrollLeft += by; }
      setTimeout(place, 420);
    });
    b.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    return b;
  }
  var bl = mk("l"), br = mk("r"), cur = null, raf = 0;
  function mount() { if (D.body && !bl.parentNode) { D.body.appendChild(bl); D.body.appendChild(br); } }
  function hide() { bl.classList.remove("on"); br.classList.remove("on"); }
  // the part of the rail actually on screen (rails live inside scrolling pages and under sticky / fixed bars)
  function visRect(r) {
    var b = r.getBoundingClientRect(), top = b.top, bot = b.bottom, p = r.parentNode;
    while (p && p.nodeType === 1 && p !== D.body) {
      var cs = W.getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowY)) { var pb = p.getBoundingClientRect(); top = Math.max(top, pb.top); bot = Math.min(bot, pb.bottom); }
      p = p.parentNode;
    }
    top = Math.max(top, 0); bot = Math.min(bot, W.innerHeight);
    return { l: b.left, r: b.right, t: top, b: bot };
  }
  function place() {
    raf = 0;
    if (!cur || off() || !D.documentElement.contains(cur) || !scrollable(cur)) { hide(); return; }
    var v = visRect(cur);
    if (v.b - v.t < 48 || v.r - v.l < 120) { hide(); return; }
    // the card art sits in the upper part of a poster rail; aim a bit above the middle of the visible part
    // centred on the row's content edge (rails carry the page margin as padding), never off screen
    var cs = W.getComputedStyle(cur), pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0, sz = 46;
    var y = v.t + (v.b - v.t) * 0.45 - sz / 2, L = Math.max(4, v.l + Math.max(6, pl - sz / 2)), R = Math.min(W.innerWidth - sz - 4, v.r - sz - Math.max(6, pr - sz / 2));
    var atL = cur.scrollLeft <= 2, atR = cur.scrollLeft + cur.clientWidth >= cur.scrollWidth - 2;
    bl.style.left = L + "px"; bl.style.top = y + "px"; br.style.left = R + "px"; br.style.top = y + "px";
    bl.classList.toggle("on", !atL); br.classList.toggle("on", !atR);
  }
  function req() { if (!raf) raf = (W.requestAnimationFrame || setTimeout)(place, 16); }
  function setCur(r) { if (r !== cur) { if (cur) cur.removeEventListener("scroll", req); cur = r; if (cur) cur.addEventListener("scroll", req, { passive: true }); } req(); }

  D.addEventListener("pointermove", function (e) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    if (off()) { if (cur) setCur(null); return; }
    mount();
    if (e.target === bl || e.target === br) return;
    var r = closestRail(e.target);
    setCur(r && scrollable(r) ? r : null);
  }, { passive: true });
  D.addEventListener("pointerleave", function () { setCur(null); });
  D.documentElement.addEventListener("mouseleave", function () { setCur(null); });
  W.addEventListener("scroll", req, true);
  W.addEventListener("resize", req);
  // a key press (remote / keyboard) hides the arrows until the mouse moves again
  D.addEventListener("keydown", function () { if (cur) setCur(null); }, true);

  /* ---------- click-and-drag ---------- */
  var drag = null, eatClick = false;
  D.addEventListener("pointerdown", function (e) {
    if (e.pointerType !== "mouse" || e.button !== 0 || off()) return;
    var r = closestRail(e.target);
    if (!r || !scrollable(r)) return;
    drag = { r: r, x: e.clientX, sl: r.scrollLeft, moved: false, id: e.pointerId };
  }, true);
  D.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 6) {
      drag.moved = true; D.documentElement.classList.add("crn-drag");
      drag.snap = drag.r.style.scrollSnapType; drag.r.style.scrollSnapType = "none";
      drag.beh = drag.r.style.scrollBehavior; drag.r.style.scrollBehavior = "auto";
    }
    if (drag.moved) { drag.r.scrollLeft = drag.sl - dx; e.preventDefault(); }
  });
  function endDrag() {
    if (!drag) return;
    if (drag.moved) {
      eatClick = true; setTimeout(function () { eatClick = false; }, 0);
      drag.r.style.scrollSnapType = drag.snap || ""; drag.r.style.scrollBehavior = drag.beh || "";
      D.documentElement.classList.remove("crn-drag");
    }
    drag = null;
  }
  D.addEventListener("pointerup", endDrag, true);
  D.addEventListener("pointercancel", endDrag, true);
  // the click that ends a drag must not open the card under the pointer
  D.addEventListener("click", function (e) { if (eatClick) { eatClick = false; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); } }, true);
  // dragging a poster image or link would start the browser's own drag-and-drop instead
  D.addEventListener("dragstart", function (e) { if (!off() && closestRail(e.target)) e.preventDefault(); }, true);

  /* ---------- Shift+wheel (browsers that don't turn it into a sideways scroll themselves) ---------- */
  D.addEventListener("wheel", function (e) {
    if (!e.shiftKey || e.deltaX || off()) return;
    var r = closestRail(e.target);
    if (!r || !scrollable(r)) return;
    var mul = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? r.clientWidth : 1;
    r.scrollLeft += e.deltaY * mul; e.preventDefault();
  }, { passive: false });

  W.CABLE_RAILNAV = { place: req };
})(window, document);
