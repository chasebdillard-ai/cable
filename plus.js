/* Cable Plus Engine (2026-12-08):
   1. Cloud & Arcade Gaming Hub Quick-Drawer (declutters remote bar)
   2. Dead-Stream Watchdog & Auto-Recovery Fallback Card (retries once, then offers 3 live alternatives)
   3. Mobile Vertical Swipe-to-Surf & Pinch / Key-Z Video Fit<->Fill Zoom
   4. 1-Tap Bedtime Sleep Timer (15/30/45/60/90 min with gentle 10s audio fade-out) */
(function (W, D) {
  "use strict";

  var zoomFill = false;
  var sleepEnd = 0, sleepTick = null, sleepPill = null;
  var healBox = null, stallTimer = null, stallRetriedId = null, lastChId = null;
  var drawerEl = null, sleepModal = null;

  function toast(msg, ms) {
    var t = D.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2400);
  }

  function isLiveTV() {
    var tv = D.getElementById("tv");
    return !!(tv && tv.dataset.mode === "tv" && W.CABLE && W.CABLE.S && W.CABLE.S.started);
  }

  function anyModalOpen() {
    if (drawerEl || sleepModal) return true;
    if (D.getElementById("cable-sync-modal") || D.getElementById("cable-mixer") || D.getElementById("cable-voice")) return true;
    if (W.CABLE_THEME && W.CABLE_THEME.isOpen && W.CABLE_THEME.isOpen()) return true;
    if (W.CABLE && W.CABLE.dlg && W.CABLE.dlg()) return true;
    var mini = D.getElementById("mini");
    if (mini && !mini.hidden) return true;
    return false;
  }

  function tuneById(id) {
    if (!W.CABLE || !W.CABLE.CH) return false;
    var ch = W.CABLE.CH.filter(function (c) { return c.id === id; })[0];
    if (!ch) return false;
    if (W.CABLE.goLive) W.CABLE.goLive();
    W.CABLE.tune(ch.idx);
    return true;
  }

  /* ========================================================================
     1. CLOUD & ARCADE GAMING HUB QUICK-DRAWER
     ======================================================================== */
  var GAMING_ITEMS = [
    { id: "xboxcloud", n: 601, name: "Xbox Cloud Gaming", sub: "GTA VI, WWE 2K26, Fortnite (Free) & 400+ titles", logo: "logos/xboxcloud.png", col: "#22c55e" },
    { id: "geforcenow", n: 602, name: "NVIDIA GeForce NOW", sub: "Cyberpunk 2077, Marvel Rivals & 2,000+ PC games", logo: "logos/geforcenow.png", col: "#a3e635" },
    { id: "amazonluna", n: 603, name: "Amazon Luna", sub: "Fortnite, Fallout 4, Jackbox & Prime Gaming", logo: "logos/amazonluna.png", col: "#c084fc" },
    { id: "arcade", n: 600, name: "Cable Arcade", sub: "5 Built-In Games: Trivia, Snake, Bricks, Pong, Blackjack", logo: "logos/arcade.png", col: "#ff2a85" },
    { id: "cozy99", n: 599, name: "Cozy Ambient", sub: "Fireplace, Rainy City, Cabin & Soundboard", logo: "logos/cozy99.png", col: "#f59e0b" }
  ];

  function closeGaming() {
    if (drawerEl && drawerEl.parentNode) drawerEl.parentNode.removeChild(drawerEl);
    drawerEl = null;
  }

  function openGaming() {
    closeGaming();
    var ov = D.createElement("div");
    ov.id = "cable-gaming-drawer";
    ov.className = "cp-ov";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.innerHTML =
      '<div class="cp-box">' +
        '<div class="cp-hd"><div><h2>🎮 Cloud Gaming &amp; Interactive Hub</h2><p>Jump straight into Cable’s Gaming &amp; Ambient channels (Ch. 599–603)</p></div>' +
        '<button type="button" class="cp-x" id="cg-close" aria-label="Close">✕</button></div>' +
        '<div class="cp-grid">' +
          GAMING_ITEMS.map(function (it) {
            return '<button type="button" class="cp-card" data-gid="' + it.id + '" style="--acc:' + it.col + '">' +
              '<div class="cp-logo"><img src="' + it.logo + '" alt="' + it.name + '" loading="lazy"></div>' +
              '<div class="cp-txt"><span class="cp-ch">CH ' + it.n + '</span><b>' + it.name + '</b><i>' + it.sub + '</i></div>' +
            '</button>';
          }).join("") +
        '</div>' +
      '</div>';
    D.body.appendChild(ov);
    drawerEl = ov;

    ov.querySelector("#cg-close").onclick = closeGaming;
    ov.addEventListener("click", function (ev) { if (ev.target === ov) closeGaming(); });
    ov.querySelectorAll(".cp-card").forEach(function (btn) {
      btn.onclick = function () {
        var id = btn.dataset.gid;
        closeGaming();
        tuneById(id);
      };
    });
  }

  /* ========================================================================
     2. VIDEO FIT <-> FILL ZOOM + MOBILE SWIPE-TO-SURF
     ======================================================================== */
  function setZoom(fill) {
    zoomFill = !!fill;
    D.documentElement.classList.toggle("cable-zoom-fill", zoomFill);
    var v = D.getElementById("hls");
    if (v) v.style.objectFit = zoomFill ? "cover" : "";
    var btn = D.querySelector('#remote [data-r="zoom"]');
    if (btn) btn.classList.toggle("on", zoomFill);
    toast(zoomFill ? "Screen Zoom: Fill (Edge-to-Edge)" : "Screen Zoom: Fit (Original)");
  }

  function toggleZoom() { setZoom(!zoomFill); }

  function bindTouchGestures() {
    var stage = D.getElementById("screen") || D.body;
    var sx = 0, sy = 0, st = 0, pinchStart = 0;

    stage.addEventListener("touchstart", function (ev) {
      if (!isLiveTV() || anyModalOpen()) return;
      var ch = W.CABLE && W.CABLE.CH && W.CABLE.CH[W.CABLE.S.ch];
      if (ch && ch.web) return; // never hijack gestures inside interactive web channels
      if (ev.touches.length === 2) {
        var dx = ev.touches[0].clientX - ev.touches[1].clientX;
        var dy = ev.touches[0].clientY - ev.touches[1].clientY;
        pinchStart = Math.hypot(dx, dy);
        return;
      }
      if (ev.touches.length === 1) {
        sx = ev.touches[0].clientX;
        sy = ev.touches[0].clientY;
        st = Date.now();
      }
    }, { passive: true });

    stage.addEventListener("touchend", function (ev) {
      if (!isLiveTV() || anyModalOpen()) return;
      var ch = W.CABLE && W.CABLE.CH && W.CABLE.CH[W.CABLE.S.ch];
      if (ch && ch.web) return;
      if (pinchStart && ev.changedTouches.length) {
        pinchStart = 0;
        return;
      }
      if (!st || ev.changedTouches.length !== 1) return;
      var dt = Date.now() - st;
      st = 0;
      if (dt > 650) return;
      var dx = ev.changedTouches[0].clientX - sx;
      var dy = ev.changedTouches[0].clientY - sy;
      if (Math.abs(dy) > 72 && Math.abs(dy) > Math.abs(dx) * 1.6) {
        if (W.CABLE && W.CABLE.key) {
          W.CABLE.key(dy < 0 ? "chup" : "chdn");
        }
      }
    }, { passive: true });

    stage.addEventListener("touchmove", function (ev) {
      if (!pinchStart || ev.touches.length !== 2) return;
      var dx = ev.touches[0].clientX - ev.touches[1].clientX;
      var dy = ev.touches[0].clientY - ev.touches[1].clientY;
      var dist = Math.hypot(dx, dy);
      if (dist > pinchStart + 55 && !zoomFill) { setZoom(true); pinchStart = 0; }
      else if (dist < pinchStart - 55 && zoomFill) { setZoom(false); pinchStart = 0; }
    }, { passive: true });
  }

  /* ========================================================================
     3. 1-TAP BEDTIME SLEEP TIMER (WITH GENTLE 10s AUDIO FADE-OUT)
     ======================================================================== */
  var sleptByPlus = false;

  function ensureSleepPill() {
    if (sleepPill) return sleepPill;
    sleepPill = D.createElement("button");
    sleepPill.id = "cable-sleep-pill";
    sleepPill.type = "button";
    sleepPill.hidden = true;
    sleepPill.title = "Click to adjust or cancel Sleep Timer";
    sleepPill.onclick = openSleepModal;
    D.body.appendChild(sleepPill);
    return sleepPill;
  }

  function restoreVolumes() {
    var v = D.getElementById("hls");
    var r = D.getElementById("radio-audio");
    var m = D.getElementById("cable-mixer-audio");
    if (v && v._preFade != null) { v.volume = v._preFade; delete v._preFade; }
    if (r && r._preFade != null) { r.volume = r._preFade; delete r._preFade; }
    if (m && m._preFade != null) { m.volume = m._preFade; delete m._preFade; }
  }

  function clearSleep(quiet) {
    sleepEnd = 0;
    clearInterval(sleepTick);
    sleepTick = null;
    restoreVolumes();
    if (sleepPill) sleepPill.hidden = true;
    var btn = D.querySelector('#remote [data-r="sleep"]');
    if (btn) btn.classList.remove("on");
    if (!quiet) toast("Sleep Timer turned off");
  }

  function triggerSleepStop() {
    clearSleep(true);
    sleptByPlus = true;
    try {
      var v = D.getElementById("hls"); if (v) v.pause();
      var r = D.getElementById("radio-audio"); if (r) r.pause();
      if (W.CableMixer && W.CableMixer.stop) W.CableMixer.stop();
      var ov = D.getElementById("sleepov");
      if (ov) {
        var msg = ov.querySelector(".sl-msg");
        if (msg) msg.textContent = "Playback paused by Sleep Timer. Sweet dreams!";
        ov.hidden = false;
      }
    } catch (e) {}
    toast("Sleep Timer complete — playback paused 🌙", 4000);
  }

  function setSleepMinutes(mins) {
    if (!mins || mins <= 0) { clearSleep(false); return; }
    clearSleep(true);
    sleptByPlus = false;
    sleepEnd = Date.now() + mins * 60000;
    var pill = ensureSleepPill();
    pill.hidden = false;
    var btn = D.querySelector('#remote [data-r="sleep"]');
    if (btn) btn.classList.add("on");

    function update() {
      var rem = Math.max(0, sleepEnd - Date.now());
      var sec = Math.ceil(rem / 1000);
      var mm = Math.floor(sec / 60), ss = sec % 60;
      pill.textContent = "🌙 " + mm + ":" + (ss < 10 ? "0" : "") + ss;
      // Gentle 10-second volume fade before pausing
      if (rem <= 10000 && rem > 0) {
        var f = Math.max(0.05, rem / 10000);
        [D.getElementById("hls"), D.getElementById("radio-audio"), D.getElementById("cable-mixer-audio")].forEach(function (el) {
          if (!el) return;
          if (el._preFade == null) el._preFade = el.volume;
          el.volume = Math.max(0, Math.min(1, el._preFade * f));
        });
      }
      if (rem <= 0) triggerSleepStop();
    }
    update();
    sleepTick = setInterval(update, 1000);
    toast("Sleep Timer set for " + mins + " min 🌙");
  }

  function closeSleepModal() {
    if (sleepModal && sleepModal.parentNode) sleepModal.parentNode.removeChild(sleepModal);
    sleepModal = null;
  }

  function openSleepModal() {
    closeSleepModal();
    var ov = D.createElement("div");
    ov.id = "cable-sleep-modal";
    ov.className = "cp-ov";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    var activeRem = sleepEnd > Date.now() ? Math.ceil((sleepEnd - Date.now()) / 60000) : 0;
    ov.innerHTML =
      '<div class="cp-box cp-sm">' +
        '<div class="cp-hd"><div><h2>🌙 Bedtime Sleep Timer</h2><p>' +
        (activeRem ? ('Active: pausing automatically in ~' + activeRem + ' min (with gentle fade-out)') : 'Pause Live TV, Cozy Ambient &amp; Radio automatically with a smooth fade-out') +
        '</p></div><button type="button" class="cp-x" id="cs-close" aria-label="Close">✕</button></div>' +
        '<div class="cp-times">' +
          '<button type="button" class="cp-tbtn" data-m="15">15 min</button>' +
          '<button type="button" class="cp-tbtn" data-m="30">30 min</button>' +
          '<button type="button" class="cp-tbtn" data-m="45">45 min</button>' +
          '<button type="button" class="cp-tbtn" data-m="60">60 min</button>' +
          '<button type="button" class="cp-tbtn" data-m="90">90 min</button>' +
          '<button type="button" class="cp-tbtn off" data-m="0">Turn Off</button>' +
        '</div>' +
      '</div>';
    D.body.appendChild(ov);
    sleepModal = ov;
    ov.querySelector("#cs-close").onclick = closeSleepModal;
    ov.addEventListener("click", function (ev) { if (ev.target === ov) closeSleepModal(); });
    ov.querySelectorAll(".cp-tbtn").forEach(function (b) {
      b.onclick = function () {
        var m = parseInt(b.dataset.m, 10);
        closeSleepModal();
        setSleepMinutes(m);
      };
    });
  }

  /* ========================================================================
     4. DEAD-STREAM WATCHDOG & AUTO-RECOVERY FALLBACK CARD
     ======================================================================== */
  function hideHeal() {
    if (healBox) healBox.hidden = true;
  }

  function normTags(ch) {
    var out = [];
    if (ch && ch.cat) {
      if (Array.isArray(ch.cat)) out = out.concat(ch.cat);
      else out.push(String(ch.cat));
    }
    if (ch && Array.isArray(ch.g)) out = out.concat(ch.g);
    return out.map(function (x) { return String(x).toLowerCase(); }).filter(function (x) { return x && x !== "live"; });
  }

  function findSimilar(ch) {
    if (!W.CABLE || !W.CABLE.CH || !ch) return [];
    var myTags = normTags(ch);
    var pool = W.CABLE.CH.filter(function (c) {
      if (c.id === ch.id || c.web) return false;
      if (ch.radio && !c.radio) return false;
      if (!ch.radio && c.radio) return false;
      if (!c.hls || !c.hls.length) return false;
      return true;
    });
    var same = pool.filter(function (c) {
      return normTags(c).some(function (k) { return myTags.indexOf(k) >= 0; });
    });
    return (same.length >= 3 ? same : pool).slice(0, 3);
  }

  function showHealCard(ch) {
    if (!healBox) {
      healBox = D.createElement("div");
      healBox.id = "cable-heal";
      healBox.hidden = true;
      D.body.appendChild(healBox);
    }
    var alts = findSimilar(ch);
    healBox.innerHTML =
      '<div class="ch-card">' +
        '<div class="ch-ico">📡</div>' +
        '<h3>CH ' + ch.n + ' · ' + ch.name + ' is slow to respond</h3>' +
        '<p>This upstream broadcast feed may be temporarily offline or restarting.</p>' +
        '<div class="ch-acts">' +
          '<button type="button" class="ch-btn pri" id="ch-retry">↻ Retry Stream</button>' +
          '<button type="button" class="ch-btn" id="ch-dismiss">Keep Waiting</button>' +
        '</div>' +
        (alts.length ? '<div class="ch-alt-lbl">Or jump to a similar live channel:</div><div class="ch-alts">' +
          alts.map(function (a) {
            return '<button type="button" class="ch-alt" data-idx="' + a.idx + '"><b>CH ' + a.n + '</b><span>' + a.name + '</span></button>';
          }).join("") + '</div>' : '') +
      '</div>';
    healBox.hidden = false;
    healBox.querySelector("#ch-retry").onclick = function () {
      hideHeal();
      stallRetriedId = null;
      if (W.CABLE) W.CABLE.tune(ch.idx);
    };
    healBox.querySelector("#ch-dismiss").onclick = hideHeal;
    healBox.querySelectorAll(".ch-alt").forEach(function (b) {
      b.onclick = function () {
        hideHeal();
        if (W.CABLE) W.CABLE.tune(parseInt(b.dataset.idx, 10));
      };
    });
  }

  function startWatchdog() {
    var v = D.getElementById("hls");
    var r = D.getElementById("radio-audio");
    if (v) v.addEventListener("playing", function () { clearTimeout(stallTimer); hideHeal(); stallRetriedId = null; });
    if (r) r.addEventListener("playing", function () { clearTimeout(stallTimer); hideHeal(); stallRetriedId = null; });

    setInterval(function () {
      if (!isLiveTV()) { clearTimeout(stallTimer); hideHeal(); return; }
      var ch = W.CABLE && W.CABLE.CH && W.CABLE.CH[W.CABLE.S.ch];
      if (!ch) return;
      if (ch.id !== lastChId) {
        lastChId = ch.id;
        stallRetriedId = null;
        clearTimeout(stallTimer);
        hideHeal();
        // Only watch HLS TV or Radio channels (not YouTube or interactive web channels)
        if (!ch.web && ch.hls && ch.hls.length) {
          stallTimer = setTimeout(function () {
            var cur = W.CABLE && W.CABLE.CH && W.CABLE.CH[W.CABLE.S.ch];
            if (!cur || cur.id !== ch.id || !isLiveTV()) return;
            var media = cur.radio ? D.getElementById("radio-audio") : D.getElementById("hls");
            if (media && media.readyState >= 2 && !media.paused) return;
            // Auto-retry once silently before showing recovery card
            if (stallRetriedId !== ch.id) {
              stallRetriedId = ch.id;
              toast("Reconnecting CH " + ch.n + " · " + ch.name + "…", 2000);
              try { W.CABLE.tune(ch.idx); } catch (e) {}
              stallTimer = setTimeout(function () {
                var c2 = W.CABLE && W.CABLE.CH && W.CABLE.CH[W.CABLE.S.ch];
                if (!c2 || c2.id !== ch.id || !isLiveTV()) return;
                var m2 = c2.radio ? D.getElementById("radio-audio") : D.getElementById("hls");
                if (m2 && m2.readyState >= 2 && !m2.paused) return;
                showHealCard(c2);
              }, 8500);
            }
          }, 9500);
        }
      }
    }, 800);
  }

  /* ========================================================================
     BOOT & REMOTE / KEYBOARD HOOKS
     ======================================================================== */
  function boot() {
    var rem = D.getElementById("remote");
    if (rem) {
      rem.addEventListener("click", function (ev) {
        var b = ev.target.closest("button[data-r]");
        if (!b) return;
        var act = b.dataset.r;
        if (act === "gaming") { ev.stopPropagation(); openGaming(); }
        else if (act === "sleep") { ev.stopPropagation(); openSleepModal(); }
        else if (act === "zoom") { ev.stopPropagation(); toggleZoom(); }
        else if (act === "sync" && W.CableSync) { ev.stopPropagation(); W.CableSync.open(); }
      }, true);
    }

    var sl = D.getElementById("sleepov");
    if (sl) {
      sl.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-sl]") && sleptByPlus) {
          sleptByPlus = false;
          if (W.CABLE && W.CABLE.S) {
            try { W.CABLE.tune(W.CABLE.S.ch); } catch (e) {}
          }
        }
      });
    }

    D.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        if (drawerEl) { ev.preventDefault(); closeGaming(); return; }
        if (sleepModal) { ev.preventDefault(); closeSleepModal(); return; }
      }
      if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
      if ((ev.key === "z" || ev.key === "Z") && isLiveTV() && !anyModalOpen()) {
        ev.preventDefault(); toggleZoom();
      }
    }, true);

    bindTouchGestures();
    startWatchdog();
  }

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot);
  else boot();

  W.CablePlus = {
    openGaming: openGaming,
    closeGaming: closeGaming,
    openSleep: openSleepModal,
    setSleep: setSleepMinutes,
    clearSleep: clearSleep,
    toggleZoom: toggleZoom,
    setZoom: setZoom,
    showHeal: showHealCard,
    hideHeal: hideHeal
  };
})(window, document);
