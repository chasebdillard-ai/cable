/* Cable+: Catch Up TV (2026-12-14). Replay anything that aired on a Cable-programmed (seq) channel in the last 24 hours.
   Open it from the remote menu ("Catch Up"), from a program's Details sheet ("Catch Up · last 24 hours"), or from the
   Pause & Rewind player. Picking a program plays it in the Pause & Rewind player from its start; it keeps rolling into
   what aired after it until you're back at live. Members only. Uses timeshift.js (CABLE_TS). */
(function (W, D) {
  "use strict";
  var CX = W.CX; if (!CX || W.CABLE_CU) return;
  var DAY = 86400;
  function C() { return W.CABLE; }
  function now() { return (W.__cableNow ? W.__cableNow() : Date.now()) / 1e3; }
  function TS() { return W.CABLE_TS; }
  function clock(t) { var d = new Date(t * 1e3), h = d.getHours(), m = d.getMinutes(); return ((h + 11) % 12 + 1) + ":" + (m < 10 ? "0" : "") + m + (h < 12 ? " AM" : " PM"); }
  function dayLbl(t) { var d = new Date(t * 1e3), n = new Date(now() * 1e3); if (d.toDateString() === n.toDateString()) return "Today"; n.setDate(n.getDate() - 1); return d.toDateString() === n.toDateString() ? "Yesterday" : d.toLocaleDateString(); }
  function title(i) { var c = C(), v = c.G(i); if (!v) return ""; var sh = v[4] >= 0 && c.shows ? c.shows()[v[4]] : null; return sh ? sh.n + (v[1] && v[1] !== sh.n ? " \u2013 " + v[1] : "") : v[1]; }
  function past(ch) {
    var c = C(), N = now(), T = N - DAY, out = [], guard = 0;
    while (T < N && guard++ < 1500) {
      var ov = null; try { ov = c.Q(ch, T); } catch (e) {}
      if (ov) {
        if (!ov.slate && !ov.cbad) out.push({ s: ov.start, e: ov.end, t: ov.title || "Special", ok: !!ov.vod });
        T = Math.max(ov.end, T + 30);
      } else {
        var p = c.at(ch, T);
        if (p.gp && T >= p.end) { T = Math.max(p.sl, T + 30); continue; } // leftover gap before a scheduled show
        out.push({ s: p.start, e: p.end, t: title(p.i), ok: true });
        T = Math.max(p.sl || p.end, T + 30);
      }
    }
    return out.filter(function (x) { return x.e > N - DAY; }).reverse();
  }
  function open(ch) {
    var c = C(); if (!c) return;
    ch = ch || c.CH[c.S.ch];
    if (!CX.perk()) return CX.nag("Catch Up TV");
    if (!TS() || !TS().able(ch)) return CX.toast("Catch Up works on Cable-programmed channels, not live network feeds.", 3600);
    var L = past(ch), N = now(), h = '<button type="button" class="cx-x cx-f" data-c="x" aria-label="Close">\u2715</button><div class="cx-h">\u23ea Catch Up \u00b7 ' + CX.esc(ch.n + " " + ch.name) + '</div><div class="cx-sub">Everything that aired here in the last 24 hours. Pick one to watch it from the start.</div><div class="cu-list">', lastDay = "";
    L.forEach(function (x, k) {
      var dl = dayLbl(x.s); if (dl !== lastDay) { h += '<div class="cu-day">' + dl + "</div>"; lastDay = dl; }
      var live = x.s <= N && N < x.e;
      h += '<button type="button" class="cx-f cu-it' + (k === 0 ? " cx-auto" : "") + (x.ok ? "" : " cu-no") + '" data-k="' + k + '"' + (x.ok ? "" : " disabled") + '><span class="cu-tm">' + clock(x.s) + '</span><span class="cu-t">' + CX.esc(x.t) + '</span><span class="cu-d">' + (live ? "ON NOW" : x.ok ? Math.max(1, Math.round((x.e - x.s) / 60)) + " min" : "live only") + "</span></button>";
    });
    if (!L.length) h += '<div class="cx-sub">Nothing to replay yet.</div>';
    h += "</div>";
    var m = CX.modal({ cls: "cx-wide", label: "Catch Up TV" });
    m.render(h);
    m.box.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-k],[data-c]"); if (!b) return;
      if (b.dataset.c) return m.close();
      var x = L[+b.dataset.k]; if (!x || !x.ok) return;
      m.close();
      TS().open({ ch: ch, at: Math.max(x.s, now() - DAY + 5), catchup: true });
    });
  }

  CX.remote("catchup", "Catch Up", "\u23ea", function () { open(); });
  CX.on("sheet", function (acts, ch, prog) {
    if (!TS() || !TS().able(ch)) return;
    var N = now();
    if (prog && prog.start < N - 5 && prog.start > N - DAY && prog.end <= N && !(prog.ov && !prog.ov.vod))
      acts.splice(1, 0, { l: "\u23ea Watch this now (Catch Up)", f: function () { if (!CX.perk()) return CX.nag("Catch Up TV"); TS().open({ ch: ch, at: prog.start, catchup: true }); } });
    acts.push({ l: "\u23ea Catch Up \u00b7 last 24 hours", f: function () { open(ch); } });
  });
  W.CABLE_TS_EXTRA = function () { return '<button type="button" class="cx-f cx-b" data-t="cu">\u2630 Catch Up list</button>'; };
  W.CABLE_TS_ACT = function (a) { if (a === "cu") { var s = TS() && TS().state(); open(s ? s.ch : null); } };
  W.CABLE_CU = { open: open, past: past };
})(window, document);
