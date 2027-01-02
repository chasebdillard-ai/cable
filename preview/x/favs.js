/* Cable Prism: add / remove favorite channels (2027-01-02). Prism only READ favorites (Live TV "★ Favorites" chip, Multiview,
   voice "favorites"); nothing could add one, so a viewer on Fire TV had no way to favorite a channel.
   Storage is the old app's, unchanged, so favorites made in the old app carry over and pfsync.js / sync.js keep syncing them:
     cable_fav_<account id or "guest"><profile suffix "" | "~p2"...> = { ch: [channel ids], sh: [show names], ...other fields kept }
   Toggle = the old app's Rn("ch", id): ids go through the lineup's alias map, a new favorite is added at the end, a removal
   splices it out; toast "Added to Favorites ★" / "Removed from Favorites".
   Ways in (every device):
   - Player (live TV): More options (⋯) > "☆ Add to Favorites" / "★ Remove from Favorites".
   - Guide: the row's details button (i) / Info key > "☆ Add … to Favorites" (x/guidex.js calls X.fav).
   - Guide shortcuts: the Menu key (ContextMenu, Samsung Tools) on a focused row; on TVs holding OK on a row (real remote keys
     only: OK now acts on key release, a held OK that starts repeating toggles the favorite instead of tuning); right click /
     touch long-press (contextmenu) on a row. ?favlp=0 turns the held-OK shortcut off.
   After a change the open guide updates in place: the star on the row, the "★ Favorites" chip appears after the first add
   (and goes away when the last one is removed, unless you are in it), and in the Favorites list a removed row leaves. ES5. */
(function () {
  var W = window, D = document, H = D.documentElement, X = W.P5; if (!X || X.fav) return;
  var IS_TV = !!X.IS_TV || H.classList.contains("tv");

  function key() { return "cable_fav_" + X.acct() + X.pfSfx(); }
  function read() {
    var f = null; try { f = JSON.parse((X.LS || W.localStorage).getItem(key()) || "null"); } catch (e) {}
    if (!f || typeof f !== "object") f = {};
    var al = (X.S && X.S.alias) || {}, out = [];
    (Array.isArray(f.ch) ? f.ch : []).forEach(function (id) { id = al[id] || id; if (out.indexOf(id) < 0) out.push(id); });
    f.ch = out; f.sh = Array.isArray(f.sh) ? f.sh : [];
    return f;
  }
  function write(f) { try { (X.LS || W.localStorage).setItem(key(), JSON.stringify(f)); } catch (e) {} }
  function canon(id) { var al = (X.S && X.S.alias) || {}; return al[id] || id; }
  function has(id) { return read().ch.indexOf(canon(id)) >= 0; }
  function chName(id) { var c = X.S && X.S.chById && X.S.chById[canon(id)]; return c ? c.name : ""; }
  function toggle(id) {
    id = canon(id); if (!id) return false;
    var f = read(), i = f.ch.indexOf(id), on = i < 0;
    if (on) f.ch.push(id); else f.ch.splice(i, 1);
    write(f);
    var nm = chName(id);
    X.toast(on ? "\u2605 " + (nm ? nm + " added to" : "Added to") + " Favorites" : (nm ? nm + " removed from" : "Removed from") + " Favorites");
    try { X.emit ? X.emit("p5:fav", { id: id, on: on }) : W.dispatchEvent(new CustomEvent("p5:fav", { detail: { id: id, on: on } })); } catch (e) {}
    guideSync(id, on);
    return on;
  }
  function label(id, long) {
    var nm = long ? chName(id) : "";
    return has(id) ? "\u2605 Remove " + (nm ? nm + " " : "") + "from Favorites" : "\u2606 Add " + (nm ? nm + " " : "") + "to Favorites";
  }

  /* ---------- the open guide follows the change ---------- */
  function curCat() { return (((location.hash.split("?")[1] || "").match(/cat=(\w+)/) || [])[1]) || "all"; }
  function guideSync(id, on) {
    var box = D.getElementById("grows"); if (!box) return;
    var row = box.querySelector('.grow[data-ch="' + id + '"]');
    if (row) {
      var gn = row.querySelector(".gn"), st = gn && gn.querySelector(".gfav");
      if (on && gn && !st) gn.insertAdjacentHTML("beforeend", '<i class="gfav" aria-hidden="true">\u2605</i>');
      if (!on && st) st.remove();
    }
    var n = read().ch.filter(function (x) { return X.S && X.S.chById && X.S.chById[x]; }).length;
    var chips = D.querySelector(".guide-top .chips"), fc = chips && chips.querySelector('[data-cat="fav"]');
    if (chips && n && !fc) {
      var first = chips.querySelector('[data-cat="all"]') || chips.firstElementChild;
      var b = D.createElement("button"); b.className = "chip"; b.setAttribute("data-cat", "fav"); b.textContent = "\u2605 Favorites";
      if (first && first.nextSibling) chips.insertBefore(b, first.nextSibling); else chips.appendChild(b);
    } else if (fc && !n && curCat() !== "fav") fc.remove();
    if (!on && curCat() === "fav" && row) {
      var w = row.parentNode && row.parentNode.classList.contains("gx-w") ? row.parentNode : row;
      var rows = X.$$(".grow[data-ch]", box), i = rows.indexOf(row), nx = rows[i + 1] || rows[i - 1];
      var had = D.activeElement === row || (w !== row && w.contains(D.activeElement));
      w.remove();
      if (!box.querySelector(".grow")) box.innerHTML = '<p class="gempty">No favorites yet. Add one from a channel\u2019s details (i) or the player\u2019s More options.</p>';
      if (had) { var t = nx && D.body.contains(nx) ? nx : D.querySelector('.guide-top .chip.on') || D.querySelector(".guide-top .chip"); if (t) { if (X.focusEl) X.focusEl(t, true); else try { t.focus(); } catch (e) {} } }
    }
  }

  /* ---------- player: More options row ---------- */
  function liveCh(P) { return P && P.live && P.chId && X.S && X.S.chById && X.S.chById[canon(P.chId)] ? canon(P.chId) : ""; }
  if (X.px && X.px.addAct) X.px.addAct({ id: "fav", order: 12, label: function (P) { return label(liveCh(P)); },
    sub: "Your favorites get their own \u2605 Favorites list in the Live TV guide",
    show: function (P) { return !!liveCh(P); }, run: function (P) { var id = liveCh(P); if (id) toggle(id); } });

  /* ---------- guide shortcuts ---------- */
  function rowOf(el) { return el && el.closest ? el.closest("#grows .grow[data-ch]") : null; }
  function dialogOpen() { var l = D.querySelectorAll(".pfl"); for (var i = 0; i < l.length; i++) if (!/\bout\b/.test(l[i].className)) return true; return false; }
  function free() { return !(X.player && X.player()) && !dialogOpen(); }
  /* Menu / ContextMenu key (Android TV browsers, keyboards), Samsung Tools (10135) */
  W.addEventListener("keydown", function (e) {
    if (!(e.key === "ContextMenu" || e.keyCode === 93 || e.keyCode === 10135)) return;
    var r = rowOf(D.activeElement); if (!r || !free()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) toggle(r.getAttribute("data-ch"));
  }, true);
  /* held OK on a guide row (TVs, real key presses). A synthetic Enter (the Android app's bridge sends keydown + keyup at once,
     so it can't be held) and keyboards on computers / phones keep the normal press. */
  var LPON = IS_TV && !/[?&]favlp=0/.test(location.search), LP = null;
  function lpEnd(click) { var p = LP; LP = null; if (!p) return; clearTimeout(p.t); if (click && !p.done && D.body.contains(p.el)) p.el.click(); }
  W.addEventListener("keydown", function (e) {
    if (!LPON || e.keyCode !== 13 || !e.isTrusted) return;
    if (LP) { e.preventDefault(); e.stopImmediatePropagation(); if (!LP.done) { clearTimeout(LP.t); LP.done = true; toggle(LP.id); } return; }
    var r = rowOf(D.activeElement); if (!r || !free()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat) return;   /* a key still held from before (e.g. OK that opened this page) */
    LP = { el: r, id: r.getAttribute("data-ch"), done: false, t: setTimeout(function () { lpEnd(true); }, 800) };   /* no key release seen: a normal press */
  }, true);
  W.addEventListener("keyup", function (e) {
    if (!LP || e.keyCode !== 13) return;
    e.preventDefault(); e.stopImmediatePropagation(); lpEnd(true);
  }, true);
  W.addEventListener("blur", function () { lpEnd(false); });
  /* right click (computers) / touch long-press (phones) on a row */
  D.addEventListener("contextmenu", function (e) {
    var r = rowOf(e.target); if (!r || !free()) return;
    e.preventDefault(); toggle(r.getAttribute("data-ch"));
  });

  X.fav = { has: has, toggle: toggle, label: label, list: function () { return read().ch.slice(); }, key: key };
})();
