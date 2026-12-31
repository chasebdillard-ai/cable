/* Cable Profile Sync (2026-12-15, free for everyone): "Profiles that follow you".
   Your profiles (names, avatars, colors, Kids flag, the hashed parent PIN) and each profile's favorites, DVR list,
   Continue Watching / resume points, reminders, hidden channels, recently viewed and theme/settings snapshot travel
   inside the EXISTING sync.js payload (6-character code over the encrypted relay, or Backup JSON) as data.pf.
   No new server table: nothing here talks to Supabase.
   How it merges (no data loss): every item carries a timestamp. Lists (favorites, hidden channels, DVR, reminders, resume
   points) are unions where each item is newest-wins, and a removal is kept as a tombstone so it doesn't come back.
   Single values (settings, favorites order, PIN, a profile's name/avatar) are newest-wins. The first time a device joins,
   its own settings are treated as older than the cloud's, but its favorites/recordings are added, never dropped.
   Local edits are found by comparing localStorage with the last synced copy (cable_psync_base_<account>), so app.js
   needs no changes. Two devices that each made a "p2" get told apart by a random creation tag; the newer one is renumbered.
   A device with a single profile and no profile data in the payload is untouched (sync.js falls back to its old copy).
   Loaded BEFORE app.js, after profiles.js and kids.js. The merge core is pure and is unit tested in node. ES5. */
(function (root) {
  "use strict";

  var DAY = 864e5, TOMB_TTL = 120 * DAY, FIRST_T = 1;
  var DATA = ["fav", "dvr", "rem", "hide", "recent", "resume"];
  // device settings that follow the profile (cable_chid / cable_pip_pos stay per device on purpose)
  var SNAPK = ["cable_set", "cable_theme", "cable_theme_custom", "cable_cc", "cable_ticker_mode", "cable_ambi", "cable_bgaudio"];
  var PIDRE = /^p\d{1,5}$/;

  /* ---------------- helpers ---------------- */
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function canon(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
    if (Object.prototype.toString.call(v) === "[object Array]") { var a = []; for (var i = 0; i < v.length; i++) a.push(canon(v[i])); return "[" + a.join(",") + "]"; }
    var ks = Object.keys(v).sort(), o = [];
    for (var j = 0; j < ks.length; j++) if (v[ks[j]] !== undefined) o.push(JSON.stringify(ks[j]) + ":" + canon(v[ks[j]]));
    return "{" + o.join(",") + "}";
  }
  function eq(a, b) { return canon(a) === canon(b); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function pnum(id) { return +String(id).slice(1) || 0; }
  function sfx(pid) { return pid === "p1" ? "" : "~" + pid; }
  function dkey(name, uid, pid) { return "cable_" + name + "_" + uid + sfx(pid); }
  function rjson(store, k, d) { try { var v = JSON.parse(store.get(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function rand() { var s = ""; for (var i = 0; i < 8; i++) s += "abcdefghijkmnpqrstuvwxyz23456789".charAt(Math.floor(Math.random() * 32)); return s; }
  function emptyDoc() { return { v: 2, p: {}, pin: null, d: {} }; }

  /* element keys for list items */
  function kDvrR(r) { return String(r.v) + "|" + String(r.ch || "") + "|" + String(r.st); }
  function kRem(r) { return String(r.ch) + "|" + String(r.st); }

  /* ---------------- pick / merge (pure) ---------------- */
  function pick(x, y) {
    if (!x) return y || null; if (!y) return x;
    if (x.t !== y.t) return x.t > y.t ? x : y;
    return canon(x) >= canon(y) ? x : y;           // deterministic tie-break
  }
  function mergeMap(a, b, now) {
    var out = {}, k, cut = now - TOMB_TTL;
    a = a || {}; b = b || {};
    for (k in a) if (own(a, k)) out[k] = a[k];
    for (k in b) if (own(b, k)) out[k] = pick(out[k], b[k]);
    for (k in out) if (own(out, k) && out[k].d && out[k].t < cut) delete out[k];  // old tombstones expire
    return out;
  }
  // recently viewed: newest list first, then anything the other side had that's missing (union, capped)
  function mergeRecent(a, b) {
    var w = pick(a, b); if (!a || !b || !w) return w;
    var o = w === a ? b : a, L = (w.v || []).slice();
    (o.v || []).forEach(function (x) { if (L.indexOf(x) < 0) L.push(x); });
    return { t: w.t, v: L.slice(0, 16) };
  }
  function mergePart(a, b, now) {
    a = a || {}; b = b || {};
    var out = {};
    ["fc", "fs", "hd", "dr", "ds", "rm", "rs"].forEach(function (f) { var m = mergeMap(a[f], b[f], now); if (Object.keys(m).length) out[f] = m; });
    var fco = pick(a.fco, b.fco); if (fco) out.fco = fco;
    var fso = pick(a.fso, b.fso); if (fso) out.fso = fso;
    var rc = mergeRecent(a.rc, b.rc); if (rc) out.rc = rc;
    var sn = mergeMap(a.sn, b.sn, Infinity); if (Object.keys(sn).length) out.sn = sn;
    return out;
  }
  function mergeDocs(a, b, now) {
    now = now || Date.now();
    a = a || emptyDoc(); b = b || emptyDoc();
    var out = { v: 2, p: mergeMap(a.p, b.p, now), pin: pick(a.pin, b.pin), d: {} };
    var ids = {}, k;
    for (k in (a.d || {})) ids[k] = 1;
    for (k in (b.d || {})) ids[k] = 1;
    for (k in ids) {
      if (!out.p[k] || out.p[k].d) continue;          // deleted profile: its data goes with it
      out.d[k] = mergePart((a.d || {})[k], (b.d || {})[k], now);
    }
    if (!out.pin) delete out.pin;
    return out;
  }

  /* ---------------- local <-> doc (pure, given a store) ---------------- */
  // store: { get(k), set(k,v), remove(k), keys() }
  function readLocal(store, uid, pid, active) {
    var fav = rjson(store, dkey("fav", uid, pid), {}) || {}, dvr = rjson(store, dkey("dvr", uid, pid), {}) || {};
    var o = {
      fc: (fav.ch || []).slice(), fs: (fav.sh || []).slice(),
      dr: (dvr.r || []).slice(), ds: (dvr.s || []).slice(),
      rm: rjson(store, dkey("rem", uid, pid), []) || [], hd: rjson(store, dkey("hide", uid, pid), []) || [],
      rc: store.get(dkey("recent", uid, pid)) == null ? undefined : (rjson(store, dkey("recent", uid, pid), []) || []),
      rs: rjson(store, dkey("resume", uid, pid), {}) || {}, sn: {}
    };
    if (active) SNAPK.forEach(function (k) { var v = store.get(k); if (v != null) o.sn[k] = v; });
    else { var s = rjson(store, "cable_pf_snap_" + pid, null); if (s) SNAPK.forEach(function (k) { if (s[k] != null) o.sn[k] = s[k]; }); }
    return o;
  }
  function asMapSet(list) { var m = {}; (list || []).forEach(function (x) { if (x != null) m[String(x)] = 1; }); return m; }
  function asMapBy(list, kf) { var m = {}; (list || []).forEach(function (x) { if (x && typeof x === "object") m[kf(x)] = x; }); return m; }
  // compare current local values with what was last synced; new/changed items get "now", removed ones a tombstone
  function diffMap(cur, bm, now, newT) {
    var out = {}, k, b;
    bm = bm || {};
    for (k in bm) if (own(bm, k)) { b = bm[k]; if (b.d) out[k] = b; else if (!own(cur, k)) out[k] = { t: now, d: 1 }; }
    for (k in cur) if (own(cur, k)) {
      b = bm[k];
      if (b && !b.d && eq(b.v, cur[k])) out[k] = b;
      else out[k] = { t: b ? now : newT, v: cur[k] };
    }
    return out;
  }
  function diffReg(cur, b, now, newT) {
    if (cur === undefined) return b || null;
    if (b && eq(b.v, cur)) return b;
    return { t: b ? now : newT, v: cur };
  }
  function orderReg(cur, b, now, newT) {
    if (!b) return { t: newT, v: cur };
    var bv = b.v || [], ci = cur.filter(function (x) { return bv.indexOf(x) >= 0; }), bi = bv.filter(function (x) { return cur.indexOf(x) >= 0; });
    return eq(ci, bi) ? b : { t: now, v: cur };
  }
  function localPart(L, bp, now, first) {
    bp = bp || {};
    var rT = first ? FIRST_T : now, p = {};
    p.fc = diffMap(asMapSet(L.fc), bp.fc, now, now);
    p.fs = diffMap(asMapSet(L.fs), bp.fs, now, now);
    p.hd = diffMap(asMapSet(L.hd), bp.hd, now, now);
    p.dr = diffMap(asMapBy(L.dr, kDvrR), bp.dr, now, now);
    p.ds = diffMap(asMapBy(L.ds, function (s) { return String(s.key); }), bp.ds, now, now);
    p.rm = diffMap(asMapBy(L.rm, kRem), bp.rm, now, now);
    var rs = {}; for (var k in L.rs) if (own(L.rs, k) && L.rs[k]) rs[k] = L.rs[k];
    p.rs = diffMap(rs, bp.rs, now, now);
    // favorites order: only a real reorder counts (adding/removing items doesn't re-stamp it)
    var fco = orderReg(L.fc.map(String), bp.fco, now, rT); if (fco) p.fco = fco;
    var fso = orderReg(L.fs.map(String), bp.fso, now, rT); if (fso) p.fso = fso;
    var rc = diffReg(L.rc, bp.rc, now, rT); if (rc) p.rc = rc;
    var sn = {}, sb = bp.sn || {};
    SNAPK.forEach(function (k) { var r = diffReg(L.sn[k], sb[k], now, rT); if (r) sn[k] = r; });
    p.sn = sn;
    for (var f in p) if (own(p, f) && f !== "sn" && p[f] && typeof p[f] === "object" && !p[f].t && !Object.keys(p[f]).length) delete p[f];
    if (!Object.keys(p.sn).length) delete p.sn;
    return p;
  }
  function profVal(q) { return cleanProf(q); }

  // Two devices may each have made a "p2": tell them apart by the creation tag; renumber the local one.
  function fixCollisions(store, st, uid, base, remote) {
    var moved = [], used = {};
    function mark(m) { for (var id in (m || {})) used[pnum(id)] = 1; }
    mark(remote && remote.p); mark(base && base.p);
    st.list.forEach(function (q) { used[pnum(q.id)] = 1; });
    used[st.n || 1] = 1;
    st.list.forEach(function (q) {
      if (q.id === "p1") { if (!q.c) q.c = (remote && remote.p.p1 && remote.p.p1.v && remote.p.p1.v.c) || "main"; return; }
      var R = remote && remote.p[q.id], B = base && base.p[q.id];
      var known = B && !B.d && B.v && q.c && B.v.c === q.c;
      if (!R || known) { if (!q.c) q.c = rand(); return; }
      if (!R.d && R.v && R.v.c && (R.v.c === q.c || (!q.c && R.v.name === q.name))) { q.c = R.v.c; return; }   // same profile
      var max = 1; for (var n in used) if (+n > max) max = +n;
      var nid = "p" + (max + 1); used[max + 1] = 1;
      renameProfile(store, st, uid, q.id, nid);
      moved.push([q.id, nid]); q.id = nid; if (!q.c) q.c = rand();
    });
    var mx = st.n || 1; for (var u in used) if (+u > mx) mx = +u;
    st.n = mx;
    return moved;
  }
  function renameProfile(store, st, uid, from, to) {
    DATA.forEach(function (nm) { var a = dkey(nm, uid, from), v = store.get(a); if (v != null) { store.set(dkey(nm, uid, to), v); store.remove(a); } });
    ["cable_pf_snap_", "cable_wr_"].forEach(function (p) { var v = store.get(p + from); if (v != null) { store.set(p + to, v); store.remove(p + from); } });
    if (st.act === from) st.act = to;
  }

  // first: this device has never synced with this account and there is already data to join (its settings count as older)
  function localDoc(store, st, uid, base, now, first) {
    first = !base && !!first; var b = base || emptyDoc(), doc = { v: 2, p: {}, pin: null, d: {} };
    var curP = {};
    st.list.forEach(function (q) { curP[q.id] = profVal(q); });
    doc.p = diffMap(curP, b.p, now, first ? FIRST_T : now);
    doc.pin = diffReg(st.pin ? String(st.pin) : undefined, b.pin, now, first ? FIRST_T : now);
    if (!doc.pin) delete doc.pin;
    st.list.forEach(function (q) { doc.d[q.id] = localPart(readLocal(store, uid, q.id, q.id === st.act), b.d[q.id], now, first); });
    return doc;
  }

  function liveKeys(m) { var o = []; for (var k in (m || {})) if (own(m, k) && !m[k].d) o.push(k); return o; }
  function byT(m) { return function (a, b) { return (m[a].t - m[b].t) || (a < b ? -1 : a > b ? 1 : 0); }; }
  function ordered(m, order, localOrder) {
    var live = liveKeys(m), out = [], seen = {};
    function add(k) { if (!seen[k] && m[k] && !m[k].d) { seen[k] = 1; out.push(k); } }
    ((order && order.v) || []).forEach(add);
    (localOrder || []).forEach(function (x) { add(String(x)); });
    live.sort(byT(m)).forEach(add);
    return out;
  }
  function valsOf(m, localList, kf) {
    var out = [], seen = {};
    (localList || []).forEach(function (x) { var k = kf(x); if (m[k] && !m[k].d && !seen[k]) { seen[k] = 1; out.push(m[k].v); } });
    liveKeys(m).sort(byT(m)).forEach(function (k) { if (!seen[k]) { seen[k] = 1; out.push(m[k].v); } });
    return out;
  }
  function wjson(store, k, v, ch) { var s = JSON.stringify(v); if (store.get(k) !== s) { store.set(k, s); ch.n++; ch.keys.push(k); } }

  function cleanProf(v) {
    v = v || {};
    return { name: String(v.name || "Profile").replace(/[<>]/g, "").slice(0, 20), av: String(v.av || "\ud83d\ude00").slice(0, 8),
      col: /^#[0-9a-fA-F]{3,8}$/.test(v.col || "") ? v.col : "#e8173f", kids: !!v.kids, c: String(v.c || "").slice(0, 16), ax: /^[a-z]{2,12}$/.test(v.ax || "") ? v.ax : "", img: (typeof v.img === "string" && v.img.length < 40000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(v.img)) ? v.img : "",
      /* 2026-12-31 Prism: avatar-pack id + per-profile PIN lock (SHA-256 hex of "cable-pin:"+id+":"+pin) travel with the profile */
      avi: /^[A-Za-z0-9_.:\/-]{1,80}$/.test(v.avi || "") ? v.avi : "", lock: /^[0-9a-f]{64}$/.test(v.lock || "") ? v.lock : "" };
  }

  // write the merged doc back into localStorage + the profiles state object
  function applyDoc(store, st, uid, doc, now) {
    var ch = { n: 0, keys: [], reload: false, prof: false, theme: null, removed: [] };
    var P = doc.p || {}, inList = {};
    // profiles
    var keep = [];
    st.list.forEach(function (q) {
      var R = P[q.id];
      if (R && R.d && q.id !== "p1") { ch.removed.push(q.id); return; }
      inList[q.id] = 1;
      if (R && R.v) { var v = cleanProf(R.v); for (var f in v) if (q[f] !== v[f] && !(f === "kids" && !!q.kids === v.kids)) { q[f] = v[f]; ch.prof = true; } }
      keep.push(q);
    });
    Object.keys(P).filter(function (id) { return PIDRE.test(id) && !inList[id] && !P[id].d && P[id].v; })
      .sort(function (a, b) { return pnum(a) - pnum(b); })
      .forEach(function (id) { var q = cleanProf(P[id].v); q.id = id; keep.push(q); ch.prof = true; });
    st.list = keep.filter(function (q) { return q.id === "p1"; }).concat(keep.filter(function (q) { return q.id !== "p1"; }));
    ch.removed.forEach(function (id) {
      ch.prof = true;
      DATA.forEach(function (nm) { store.remove(dkey(nm, uid, id)); });
      store.remove("cable_pf_snap_" + id); store.remove("cable_wr_" + id);
      if (st.act === id) { st.act = "p1"; ch.reload = true; }
    });
    if (doc.pin && doc.pin.v !== st.pin) { st.pin = String(doc.pin.v || ""); ch.prof = true; }
    var mx = st.n || 1; Object.keys(P).forEach(function (id) { if (pnum(id) > mx) mx = pnum(id); }); st.list.forEach(function (q) { if (pnum(q.id) > mx) mx = pnum(q.id); });
    if (mx !== st.n) { st.n = mx; ch.prof = true; }

    // data
    st.list.forEach(function (q) {
      var part = (doc.d || {})[q.id]; if (!part) return;
      var pid = q.id, act = pid === st.act, L = readLocal(store, uid, pid, act);
      var fk = dkey("fav", uid, pid), fav = rjson(store, fk, null);
      var nf = fav && typeof fav === "object" ? fav : {};
      var fc = ordered(part.fc || {}, part.fco, L.fc), fs = ordered(part.fs || {}, part.fso, L.fs);
      if ((fav || fc.length || fs.length) && (!fav || !eq(fav.ch || [], fc) || !eq(fav.sh || [], fs))) { nf.ch = fc; nf.sh = fs; wjson(store, fk, nf, ch); }
      var dvk = dkey("dvr", uid, pid), dv = rjson(store, dvk, null);
      var r = valsOf(part.dr || {}, L.dr, kDvrR), s = valsOf(part.ds || {}, L.ds, function (x) { return String(x.key); });
      if (dv || r.length || s.length) { var nd = dv && typeof dv === "object" ? dv : {}; if (!dv || !eq(dv.r || [], r) || !eq(dv.s || [], s)) { nd.r = r; nd.s = s; wjson(store, dvk, nd, ch); } }
      var rm = valsOf(part.rm || {}, L.rm, kRem);
      if (store.get(dkey("rem", uid, pid)) != null || rm.length) wjson(store, dkey("rem", uid, pid), rm, ch);
      var hd = ordered(part.hd || {}, null, L.hd);
      if (store.get(dkey("hide", uid, pid)) != null || hd.length) wjson(store, dkey("hide", uid, pid), hd, ch);
      if (part.rc) wjson(store, dkey("recent", uid, pid), part.rc.v || [], ch);
      var rs = {}, rsm = part.rs || {}; liveKeys(rsm).forEach(function (k) { rs[k] = rsm[k].v; });
      if (store.get(dkey("resume", uid, pid)) != null || Object.keys(rs).length) { if (!eq(rs, L.rs)) wjson(store, dkey("resume", uid, pid), rs, ch); }
      var sn = part.sn || {};
      if (act && !ch.reload) {
        SNAPK.forEach(function (k) { if (sn[k] && sn[k].v != null && store.get(k) !== String(sn[k].v)) { store.set(k, String(sn[k].v)); ch.n++; ch.keys.push(k); if (k === "cable_theme") ch.theme = String(sn[k].v); } });
      } else {
        var sk = "cable_pf_snap_" + pid, so = rjson(store, sk, null), had = !!so, dirty = false; so = so || {};
        SNAPK.forEach(function (k) { if (sn[k] && sn[k].v != null && so[k] !== String(sn[k].v)) { so[k] = String(sn[k].v); dirty = true; } });
        if (dirty || (!had && Object.keys(so).length)) wjson(store, sk, so, ch);
      }
    });
    return ch;
  }

  // one full round: local edits + remote doc -> merged doc written back locally. Returns { doc, ch, moved }.
  function syncRound(store, st, uid, base, remote, now) {
    now = now || Date.now();
    remote = remote && remote.p ? remote : null;
    var moved = fixCollisions(store, st, uid, base, remote);
    var loc = localDoc(store, st, uid, base, now, !!remote);
    var merged = mergeDocs(loc, remote, now);
    var ch = applyDoc(store, st, uid, merged, now);
    return { doc: merged, ch: ch, moved: moved };
  }

  // every profile gets a random creation tag the first time it's synced
  function ensureTags(st) {
    var n = 0;
    st.list.forEach(function (q) { if (!q.c) { q.c = q.id === "p1" ? "main" : rand(); n++; } });
    return n;
  }

  var core = { ensureTags: ensureTags, mergeDocs: mergeDocs, localDoc: localDoc, applyDoc: applyDoc, syncRound: syncRound, fixCollisions: fixCollisions,
    canon: canon, eq: eq, emptyDoc: emptyDoc, SNAPK: SNAPK, DATA: DATA, dkey: dkey };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (typeof window === "undefined") return;

  /* ======================= browser part ======================= */
  var W = window, CX = W.CX, PF = W.CABLE_PROFILES;
  if (!CX || !PF || W.CABLE_PFSYNC) return;
  var SESS = "hvplus_session";
  var LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    remove: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
    keys: function () { var o = []; try { for (var i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); } catch (e) {} return o; }
  };
  // data keys are scoped by the app's account id ("guest" when signed out), same as app.js Cn()
  function uidNow() { try { var s = JSON.parse(LS.get(SESS) || "null"); return s && s.user && s.user.id ? s.user.id : "guest"; } catch (e) { return "guest"; } }
  function baseKey(uid) { return "cable_psync_base_" + uid; }
  function getBase(uid) { return CX.read(baseKey(uid), null); }
  function setBase(uid, d) { LS.set(baseKey(uid), JSON.stringify(d)); }
  function tag() { if (ensureTags(PF.state())) PF.save(); }
  function after(res) {
    var ch = res.ch;
    if (ch.prof || res.moved.length) { PF.save(); try { W.dispatchEvent(new CustomEvent("cable-profiles-synced", { detail: { n: ch.n } })); } catch (e) {} try { CX.settingsRe("profiles"); } catch (e) {} }
    if (ch.reload) {
      PF.save(); var snap = CX.read("cable_pf_snap_p1", null) || {};
      ["cable_set", "cable_theme", "cable_theme_custom", "cable_cc", "cable_chid", "cable_ticker_mode", "cable_ambi", "cable_bgaudio", "cable_pip_pos"].forEach(function (k) { snap[k] == null ? LS.remove(k) : LS.set(k, snap[k]); });
      CX.toast("This profile was deleted on another device", 4000);
      setTimeout(function () { location.reload(); }, 1500);
      return;
    }
    if (ch.theme && W.CABLE_THEME && W.CABLE_THEME.set) { try { W.CABLE_THEME.set(ch.theme); } catch (e) {} }
  }
  // profile data for the code transfer / backup JSON in sync.js. The exported copy becomes this device's
  // "last shared" base, so items deleted after this point travel as tombstones next time.
  function exportDoc() {
    tag();
    var uid = uidNow(), base = getBase(uid), st = clone(PF.state()), now = Date.now();
    var probe = { get: LS.get, set: function () {}, remove: function () {}, keys: LS.keys };
    var doc = mergeDocs(localDoc(probe, st, uid, base, now), base, now);
    setBase(uid, doc);
    return doc;
  }
  // merge a received doc into this device (newest-wins per key, union lists, tombstones)
  function importDoc(doc) {
    if (!doc || !doc.p || typeof doc.p !== "object") return 0;
    tag();
    var uid = uidNow(), st = PF.state();
    var res = syncRound(LS, st, uid, getBase(uid), doc, Date.now());
    setBase(uid, res.doc);
    after(res);
    return res.ch.n + (res.ch.prof ? 1 : 0);
  }

  // Settings row (TV remote reachable): opens the existing code / backup sync with profiles included
  CX.row(function () { var n = PF.list().length; return ["pfsync", "Sync profiles to another device", n > 1 ? n + " profiles \u00b7 code or backup" : "Code or backup"]; });
  CX.act("pfsync", function () { if (W.CableSync && W.CableSync.open) W.CableSync.open(); else CX.toast("Sync is still loading, try again in a moment"); });

  W.CABLE_PFSYNC = { exportDoc: exportDoc, importDoc: importDoc, core: core };
})(this);
