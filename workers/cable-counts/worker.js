// Cable live viewer counts + ratings (live and On Demand). One Durable Object holds every screen's last heartbeat in memory.
// Deployed as the Cloudflare Worker "cable-counts" (https://cable-counts.cable-tv.workers.dev/). Source of truth: this file
// in the Cable repo (workers/cable-counts/); /workspace/work/cfcount/worker.js is a synced copy. Deploy: see README.md here.
//
// POST {d, c, f, p}  -> {at, now, n:{channel:screens}, total}       live heartbeat (p = program title the web screen shows)
// POST {d, c:"od", s, t, se, ep, y, a}                               On Demand heartbeat (2026-12-22): s = series (or the
//      movie title), t = episode/movie title, se/ep = season/episode numbers, y = movie|episode|dvr|other, a = 1 for After
//      Dark (the client already sends s = t = "After Dark" for those). Same 150 s cadence; c:"" = left / hidden.
//      On Demand screens are NOT in n/total (those stay live channels only).
// Devices whose id starts with "test-" never count in n/total or any ratings; their data goes to a separate test
// namespace that is shown only with &test=1 (used for synthetic checks; DELETE /admin/test?k= wipes it).
//
// Key-protected (?k=RKEY) GET endpoints, CORS * :
//   /ratings?day=YYYY-MM-DD      Nielsen-style program ratings for an ET day (unchanged, used by the Cable Ratings Page)
//   /minutes?from&to  /history?from&to   raw per-minute audience / half-hour peaks
//   /live/now                     current screens per channel with the program title, sorted
//   /live/daily?from&to           per ET day: totals, #1 program, top 10 airings, network ranking
//   /od/now                       who is watching what On Demand right now, by show and episode
//   /od/daily?day                 every show watched that day, ranked by minutes watched, episodes nested
//   /od/range?from&to             per-show totals across days, ranked, plus per-day series per show
// Added 2026-12-23 (Chase's private Studio apps /studio/live/ and /studio/od/; see ENDPOINTS.md):
//   /live/onair                   every program on air now with its running audience (screens now, running average, peak so
//                                 far, reach so far, screen-minutes so far)
//   /live/daily                   now also returns `airings`: every airing of the day (final ones flagged final:true)
//   /live/top?from&to             best-drawing shows across days (airings grouped by show name)
//   /live/records                 all-time records, milestones and "overload" spikes (stored in "rec", today folded in live)
//   /ledger?from&to               owner ledger: per-day finals, per-program finals, OD day totals, records + milestones
//   /od/viewers?from&to[&show=]   who watched On Demand: account id when signed in (names added for owner sessions), else an
//                                 anonymous device label, with what, when and how long
//   /od/show?show=&from&to        one title: per-episode totals + completion, daily trend, viewers
// Auth (2026-12-23): every guarded endpoint takes either ?k=RKEY (the old Hark Pages, Hark's nightly ledger) or
// "Authorization: Bearer <Cable account session>" for an owner account; cable-accounts (service binding ACCOUNTS) answers
// /owner/me. Signed-in non-owners get 403 {error:"private"}.
// On Demand heartbeats may also carry u = Cable account id (signed-in viewers only), ps / du = position / duration seconds.
const WINDOW = 330000, RECALC = 5000, HALF = 1800000, MIN = 60000, KEEP = 400 * 86400000, KEEP_DAYS = 400, HB = 150000;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, apikey, Authorization", "Access-Control-Max-Age": "86400" };
const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const GAP = 180 * MIN; // the same title back on a channel after 3 h without viewers is a new airing
const TH_CONC = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000];
const TH_REACH = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 1000000];
const TH_PROG = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 100000];
const OVL = { minBase: 240, minScreens: 15, x: 3, plus: 10, alpha: 1 / 360, cool: 3 * 3600000 }; // overload rule
const ID_RE = /^[A-Za-z0-9._-]{4,64}$/, CH_RE = /^[A-Za-z0-9._:-]{1,48}$/, DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const ETF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const ETT = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
function etDay(ms) { return ETF.format(new Date(ms)); }
function etTime(ms) { return ms ? ETT.format(new Date(ms)) + " ET" : ""; }
function etBounds(day) { // [start, end) ms of an ET calendar day
  const [y, m, d] = day.split("-").map(Number); let lo = Date.UTC(y, m - 1, d, 3), hi = Date.UTC(y, m - 1, d + 1, 7);
  while (etDay(lo) !== day) lo += MIN; while (etDay(lo - MIN) === day) lo -= MIN;
  while (etDay(hi - MIN) !== day) hi -= MIN; return [lo, hi];
}
function dayAdd(day, n) { const [y, m, d] = day.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10); }
function dayList(from, to, max) { const out = []; for (let d = from; d <= to && out.length < max; d = dayAdd(d, 1)) out.push(d); return out; }
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const str = (v, n) => { const x = (typeof v === "string" ? v : "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n); return x === "__proto__" || x === "constructor" || x === "prototype" ? "_" + x : x; };
const int = (v) => { const x = Math.floor(+v); return x > 0 && x < 100000 ? x : 0; };
const isTest = (d) => d.slice(0, 5) === "test-";
const viewer = (d) => d.split(".")[0]; // web screen ids are "<device>.<tab>": reach counts devices, not tabs
// show name for grouping airings ("Friends - The One With... - S4 20" -> "Friends", "The Apprentice S1 E10: x" -> "The Apprentice")
function showOf(t) {
  let x = String(t || "").trim(); if (!x) return "(unknown)";
  const cut = x.search(/ [-\u2014\u2013\u2022|] /); if (cut > 1) x = x.slice(0, cut);
  x = x.replace(/\s+(S\d{1,3}\s*[:.]?\s*E?\d{1,4}\b.*|Season\s+\d+.*|\d{1,2}x\d{1,3}\b.*|Ep(isode)?\.?\s*\d+.*)$/i, "").trim();
  return x || String(t).trim();
}
function devLabel(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return "Device " + (h >>> 0).toString(36).toUpperCase().slice(0, 5); }
const etDT = (ms) => ms ? new Date(ms).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET" : "";

// ---------- On Demand day aggregate (one per namespace: "" real, "t" test) ----------
// stored as "od:<day>" (real) / "odt:<day>" (test): {day, total, shows:{s:{...,eps:{k:{...}}}}}; reach device lists as "odr:"/"odrt:".
function odNew(day) { return { day, total: { min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0 }, shows: {} }; }
function epKey(o) { return o.s + "\u0001" + o.se + "\u0001" + o.ep + "\u0001" + o.t; }

export class Counter {
  constructor(state) {
    this.state = state; this.s = new Map(); this.n = {}; this.nt = {}; this.at = 0; this.prog = {}; this.progAt = {};
    this.hb = 0; this.hp = null; this.dirty = false; this.flushed = 0; this.lastMin = 0;
    this.day = ""; this.reach = {}; this.reachBase = {};
    this.air = {}; this.arBase = {};            // per-airing unique devices: c -> {title, key, set, base, last}; "ar:<day>"
    this.cur = {}; this.curLoaded = false;      // running audience of the airing on each channel (from the minute snapshots)
    this.ldToday = null; this.recToday = null; this.foldDue = false;
    this.od = { "": null, t: null }; // namespace -> {day, agg, rs:{key:Set}, dirty, rdirty}
    this.chn = null; this.chnDirty = false;
    // On Demand sessions survive eviction (an idle Durable Object is dropped after ~70-140 s, shorter than the 150 s
    // heartbeat when few people watch): they are kept in "ods" and flushed at most every 30 s, plus an alarm flush.
    this.odsLoaded = false; this.odSavedAt = 0; this.odUnsaved = false; this.alarmAt = 0;
  }
  async odsLoad(now) {
    if (this.odsLoaded) return; this.odsLoaded = true;
    const m = (await this.state.storage.get("ods")) || {};
    for (const d in m) { const v = m[d]; if (v && v.o && now - v.t <= WINDOW && !this.s.has(d)) this.s.set(d, v); }
    for (const ns of ["", "t"]) if (Object.values(m).some(v => v && v.o && (v.ns || "") === ns && now - v.t <= WINDOW)) await this.odState(ns, now);
  }
  async odFlush(now) {
    const o = {}; for (const [d, v] of this.s) if (v.o && now - v.t <= WINDOW) o[d] = v;
    await this.odSave(""); await this.odSave("t"); await this.state.storage.put("ods", o);
    this.odSavedAt = now; this.odUnsaved = false;
  }
  async odAfter(now) { // after an On Demand change: write through (throttled) and make sure an alarm flushes the rest
    this.odUnsaved = true;
    if (now - this.odSavedAt >= 30000) return this.odFlush(now);
    if (!this.alarmAt || this.alarmAt < now) { this.alarmAt = now + 30000; await this.state.storage.setAlarm(this.alarmAt); }
  }
  async alarm() {
    this.alarmAt = 0; if (this.odUnsaved) await this.odFlush(Date.now());
    if (this.foldDue) { this.foldDue = false; try { await this.records(false); } catch (e) {} }
  }
  pk(c) { const p = this.prog[c]; return p && Date.now() - this.progAt[c] < 3 * 3600000 ? p : ""; }
  async peaks(now) {
    const b = Math.floor(now / HALF) * HALF, st = this.state.storage;
    if (b !== this.hb) {
      if (this.hp && this.dirty) await st.put("h:" + this.hb, this.hp);
      this.hb = b; this.hp = (await st.get("h:" + b)) || { _total: 0 }; this.dirty = false;
      if (Math.random() < 0.05) for (const pre of ["h:", "m:", "o:"]) {
        const old = await st.list({ prefix: pre, end: pre + (b - KEEP), limit: 128 }); if (old.size) await st.delete([...old.keys()]);
      }
      if (Math.random() < 0.05) { // day-keyed data older than 400 days
        const cut = etDay(now - KEEP);
        for (const pre of ["r:", "ld:", "od:", "odr:", "ar:", "odv:"]) {
          const old = await st.list({ prefix: pre, end: pre + cut, limit: 64 }); if (old.size) await st.delete([...old.keys()]);
        }
      }
    }
    let total = 0;
    for (const k in this.n) { total += this.n[k]; if ((this.hp[k] || 0) < this.n[k]) { this.hp[k] = this.n[k]; this.dirty = true; } }
    if (total > (this.hp._total || 0)) { this.hp._total = total; this.dirty = true; }
    if (this.dirty && now - this.flushed > MIN) { await st.put("h:" + this.hb, this.hp); this.dirty = false; this.flushed = now; }
    // one audience snapshot per minute: {ch: [screens, program]}  (live channels only)
    const m = Math.floor(now / MIN) * MIN;
    if (m !== this.lastMin) {
      this.lastMin = m; const snap = { _t: total };
      for (const k in this.n) snap[k] = [this.n[k], this.pk(k)];
      await st.put("m:" + m, snap);
      if (this.curLoaded) this.curStep(m, snap);
      if (etDay(m) !== etDay(m - MIN) || (this.recThrough && this.recThrough < dayAdd(etDay(m), -1))) {
        this.foldDue = true; if (!this.alarmAt || this.alarmAt < now) { this.alarmAt = now + 120000; await st.setAlarm(this.alarmAt); }
      }
      await this.saveReach(now);
      try { await this.odMinute(now, m); } catch (e) {}
      if (this.chnDirty) { this.chnDirty = false; try { await st.put("chn", this.chn); } catch (e) {} }
    }
  }
  async noteReach(d, c, now) { // unique screens per channel+program per ET day
    const day = etDay(now);
    if (day !== this.day) {
      if (this.day) await this.saveReach(now, true);
      this.day = day; this.reach = {}; this.reachBase = (await this.state.storage.get("r:" + day)) || {};
      this.air = {}; this.arBase = (await this.state.storage.get("ar:" + day)) || {};
    }
    const key = c + "|" + this.pk(c), key2 = c + "|*", key3 = "*";
    for (const k of [key, key2, key3]) { (this.reach[k] || (this.reach[k] = new Set())).add(d); }
    // per airing (channel + title + start minute): unique devices
    const title = this.pk(c); let a = this.air[c];
    if (!a || a.title !== title || now - a.last > GAP) {
      if (!a) { // after an eviction: pick the stored count of the airing still running
        let best = null; const pre = c + "|" + title + "|";
        for (const k in this.arBase) if (k.startsWith(pre) && now - this.arBase[k][1] <= GAP && (!best || this.arBase[k][1] > this.arBase[best][1])) best = k;
        if (best) a = this.air[c] = { title, key: best, set: new Set(), base: this.arBase[best][0], last: now };
      }
      if (!a || a.title !== title || now - a.last > GAP) a = this.air[c] = { title, key: c + "|" + title + "|" + Math.floor(now / MIN) * MIN, set: new Set(), base: 0, last: now };
    }
    a.set.add(viewer(d)); a.last = now;
  }
  airReach(a) { return Math.max(a.base, a.set.size); }
  async saveReach(now, force) {
    if (!this.day) return; const o = {};
    for (const k in this.reachBase) o[k] = this.reachBase[k];
    for (const k in this.reach) o[k] = Math.max(o[k] || 0, this.reach[k].size);
    await this.state.storage.put("r:" + this.day, o);
    const ar = {}; for (const k in this.arBase) ar[k] = this.arBase[k];
    for (const c in this.air) { const a = this.air[c]; ar[a.key] = [this.airReach(a), a.last]; }
    this.arBase = ar; await this.state.storage.put("ar:" + this.day, ar);
  }
  arMap(day) { // stored per-airing reach of a day, merged with what is in memory
    const ar = {}; if (day === this.day) { for (const k in this.arBase) ar[k] = this.arBase[k]; for (const c in this.air) { const a = this.air[c]; ar[a.key] = [this.airReach(a), a.last]; } }
    return ar;
  }
  agg(now) {
    if (now - this.at < RECALC) return false;
    const n = {}, nt = {};
    for (const [d, v] of this.s) {
      if (now - v.t > WINDOW) { this.s.delete(d); if (v.o) { this.odEnd(d, v, now, true); this.odUnsaved = true; } continue; }
      if (v.o) continue; // On Demand screens are not live channel viewers
      const m = isTest(d) ? nt : n; m[v.c] = (m[v.c] || 0) + 1;
    }
    this.n = n; this.nt = nt; this.at = now; return true;
  }
  async range(pre, from, to) {
    const m = await this.state.storage.list({ prefix: pre, start: pre + from, end: pre + to });
    const out = []; for (const [k, v] of m) out.push([+k.slice(pre.length), v]); out.sort((a, b) => a[0] - b[0]); return out;
  }
  async ratings(day) {
    const [lo, hi] = etBounds(day), mins = await this.range("m:", lo, hi);
    const reach = (await this.state.storage.get("r:" + day)) || {};
    if (day === this.day) for (const k in this.reach) reach[k] = Math.max(reach[k] || 0, this.reach[k].size);
    const progs = new Map(), chMin = {}; let totMin = 0, sumTot = 0, peakTot = 0, peakAt = 0;
    for (const [t, s] of mins) {
      totMin++; sumTot += s._t || 0; if ((s._t || 0) > peakTot) { peakTot = s._t; peakAt = t; }
      for (const c in s) { if (c === "_t") continue; const [v, p] = s[c]; const k = c + "|" + (p || "");
        let r = progs.get(k); if (!r) progs.set(k, r = { ch: c, program: p || "(unknown)", first: t, last: t, sum: 0, peak: 0, mins: 0, share: 0 });
        r.last = t; r.sum += v; r.mins++; if (v > r.peak) r.peak = v; r.share += s._t ? v / s._t : 0; }
    }
    const rows = [...progs.values()].map(r => {
      const span = Math.round((r.last - r.first) / MIN) + 1; // minutes the program was seen on air
      return { ch: r.ch, program: r.program, start: r.first, end: r.last + MIN, aired_min: span,
        ama: +(r.sum / span).toFixed(2), peak: r.peak, reach: reach[r.ch + "|" + (r.program === "(unknown)" ? "" : r.program)] || r.peak,
        share: +(100 * r.share / Math.max(1, span)).toFixed(1) };
    }).sort((a, b) => b.ama - a.ama || b.reach - a.reach);
    const chans = {}; for (const r of rows) { const c = chans[r.ch] || (chans[r.ch] = { ch: r.ch, sum: 0, peak: 0 }); c.sum += r.ama * r.aired_min; c.peak = Math.max(c.peak, r.peak); }
    const net = Object.values(chans).map(c => ({ ch: c.ch, ama: +(c.sum / Math.max(1, totMin)).toFixed(2), peak: c.peak, reach: reach[c.ch + "|*"] || c.peak }))
      .sort((a, b) => b.ama - a.ama);
    return { day, minutes_logged: totMin, total: { ama: +(sumTot / Math.max(1, totMin)).toFixed(1), peak: peakTot, peak_at: peakAt, reach: reach["*"] || peakTot }, networks: net, programs: rows };
  }

  // ---------- channel names (learned from web heartbeats; seeded once from live.json via /admin/chnames) ----------
  async chNames() { if (!this.chn) this.chn = (await this.state.storage.get("chn")) || {}; return this.chn; }
  noteName(c, num, name) {
    if (!this.chn || !name) return; const cur = this.chn[c];
    if (!cur || cur[0] !== num || cur[1] !== name) { this.chn[c] = [num, name]; this.chnDirty = true; }
  }
  nm(c) { const x = this.chn && this.chn[c]; return x ? { num: x[0], network: x[1] } : { num: "", network: c }; }

  // ---------- live: one ET day split into airings (channel + title + air start) ----------
  // v3 (2026-12-23): every airing (not just the top 10) with screen-minutes, per-airing reach, end and final flag.
  async liveDay(day, today) {
    const st = this.state.storage, now = Date.now();
    if (!today) { const c = await st.get("ld:" + day); if (c && c.v === 3) return c; }
    else if (this.ldToday && this.ldToday.day === day && now - this.ldToday.t < 60000) return this.ldToday.out;
    const [lo, hi] = etBounds(day), mins = await this.range("m:", lo, hi);
    const reach = (await st.get("r:" + day)) || {};
    if (day === this.day) for (const k in this.reach) reach[k] = Math.max(reach[k] || 0, this.reach[k].size);
    const ar = { ...((await st.get("ar:" + day)) || {}), ...this.arMap(day) }, arIdx = {};
    for (const k in ar) { const i = k.lastIndexOf("|"), ct = k.slice(0, i); (arIdx[ct] || (arIdx[ct] = [])).push([+k.slice(i + 1), ar[k][0]]); }
    await this.chNames();
    const open = {}, airs = [], perTitle = {}; let totMin = 0, sumTot = 0, peakTot = 0, peakAt = 0;
    for (const [t, s] of mins) {
      totMin++; sumTot += s._t || 0; if ((s._t || 0) > peakTot) { peakTot = s._t; peakAt = t; }
      for (const c in s) {
        if (c === "_t") continue; const [v, p] = s[c], title = p || "";
        let a = open[c];
        if (!a || a.title !== title || t - a.last > GAP) { a = open[c] = { ch: c, title, first: t, last: t, i0: totMin, i1: totMin, sum: 0, peak: 0, peak_at: t, share: 0 }; airs.push(a); perTitle[c + "|" + title] = (perTitle[c + "|" + title] || 0) + 1; }
        a.last = t; a.i1 = totMin; a.sum += v; if (v > a.peak) { a.peak = v; a.peak_at = t; } a.share += s._t ? v / s._t : 0;
      }
    }
    const rows = airs.map(a => {
      const clock = Math.round((a.last - a.first) / MIN) + 1, span = a.i1 - a.i0 + 1, ct = a.ch + "|" + a.title; // span = minutes actually logged (outages excluded)
      let rr = 0, kind = "peak";
      for (const [st0, n] of (arIdx[ct] || [])) if (st0 >= a.first - 15 * MIN && st0 <= a.last + MIN) { rr = Math.max(rr, n); kind = "airing"; }
      if (!rr && perTitle[ct] === 1 && reach[ct]) { rr = reach[ct]; kind = "day"; }
      if (!rr) rr = a.peak;
      const fin = !today || open[a.ch] !== a || now - a.last > 10 * MIN;
      return { ch: a.ch, ...this.nm(a.ch), program: a.title || "(unknown)", show: showOf(a.title), air_start: a.first, air_start_et: etTime(a.first),
        end: a.last + MIN, end_et: etTime(a.last + MIN), aired_min: clock, measured_min: span, ama: r2(a.sum / span), peak: a.peak, peak_at: a.peak_at, peak_at_et: etTime(a.peak_at),
        reach: Math.max(rr, a.peak), reach_kind: kind, minutes: a.sum, share: r1(100 * a.share / span), final: fin };
    }).sort((a, b) => b.ama - a.ama || b.reach - a.reach || b.peak - a.peak);
    const chans = {};
    for (const r of rows) { const c = chans[r.ch] || (chans[r.ch] = { ch: r.ch, sum: 0, peak: 0, airings: 0 }); c.sum += r.minutes; c.peak = Math.max(c.peak, r.peak); c.airings++; }
    const networks = Object.values(chans).map(c => ({ rank: 0, ch: c.ch, ...this.nm(c.ch), ama: r2(c.sum / Math.max(1, totMin)), peak: c.peak,
      reach: reach[c.ch + "|*"] || c.peak, minutes: c.sum, share: r1(100 * c.sum / Math.max(1, sumTot)), airings: c.airings })).sort((a, b) => b.ama - a.ama || b.reach - a.reach);
    networks.forEach((x, i) => x.rank = i + 1);
    const top = rows.slice(0, 10).map((x, i) => ({ rank: i + 1, ...x }));
    const airings = rows.filter(r => r.minutes >= 1).slice(0, 4000).map((x, i) => ({ rank: i + 1, ...x }));
    const out = { v: 3, day, minutes_logged: totMin, total: { ama: r1(sumTot / Math.max(1, totMin)), peak: peakTot, peak_at: peakAt, peak_at_et: etTime(peakAt), reach: reach["*"] || peakTot, minutes: sumTot },
      number_one: top[0] || null, programs: top, programs_rated: rows.length, networks, airings };
    if (!today && totMin) { try { await st.put("ld:" + day, out); } catch (e) { const sm = { ...out, airings: airings.slice(0, 800), airings_trimmed: true }; try { await st.put("ld:" + day, sm); } catch (e2) {} } }
    if (today) this.ldToday = { day, t: now, out };
    return out;
  }

  // ---------- live: running audience of what is on air now ----------
  curStep(m, snap) { // one minute snapshot -> running airing per channel (same split rules as liveDay)
    const day = etDay(m); this.snapN = (this.snapN || 0) + 1;
    for (const c in snap) {
      if (c === "_t") continue; const [v, p] = snap[c], title = p || ""; let a = this.cur[c];
      if (!a || a.title !== title || m - a.last > GAP || etDay(a.first) !== day) a = this.cur[c] = { title, first: m, last: m, n0: this.snapN, sum: 0, peak: 0, peak_at: m, mins: 0 };
      a.last = m; a.sum += v; a.mins++; if (v > a.peak) { a.peak = v; a.peak_at = m; }
    }
    for (const c in this.cur) if (m - this.cur[c].last > GAP || etDay(this.cur[c].first) !== day) delete this.cur[c];
  }
  async liveOnAir() {
    const now = Date.now();
    if (!this.curLoaded) {
      this.cur = {}; const [lo] = etBounds(etDay(now));
      for (const [t, s] of await this.range("m:", Math.max(lo, now - 6 * 3600000), now + 1)) this.curStep(t, s);
      this.curLoaded = true;
    }
    await this.chNames(); const rows = []; let total = 0;
    const lastM = this.lastMin || Math.floor(now / MIN) * MIN;
    for (const c in this.n) total += this.n[c];
    const chans = new Set([...Object.keys(this.n), ...Object.keys(this.cur).filter(c => lastM - this.cur[c].last <= 10 * MIN)]);
    for (const c of chans) {
      const a = this.cur[c], title = this.pk(c), screens = this.n[c] || 0;
      const same = a && (a.title === title || !title);
      const span = same ? this.snapN - a.n0 + 1 : 0, air = this.air[c];
      const reachSoFar = air && air.title === (same ? a.title : title) ? this.airReach(air) : 0;
      rows.push({ ch: c, ...this.nm(c), program: (same ? a.title : title) || "(unknown)", show: showOf(same ? a.title : title), screens,
        started: same ? a.first : 0, started_et: same ? etTime(a.first) : "", on_air_min: same ? Math.round((Math.max(lastM, a.last) - a.first) / MIN) + 1 : 0, measured_min: span,
        running_avg: same && span ? r2(a.sum / span) : screens, peak: same ? Math.max(a.peak, screens) : screens, peak_at: same ? a.peak_at : now, peak_at_et: etTime(same ? a.peak_at : now),
        reach: Math.max(reachSoFar, same ? a.peak : 0, screens), minutes: same ? a.sum : 0 });
    }
    rows.sort((a, b) => b.screens - a.screens || b.running_avg - a.running_avg);
    let od = 0; for (const [d, v] of this.s) if (v.o && !isTest(d) && now - v.t <= WINDOW) od++;
    return { now, updated: this.at, total, on_demand_screens: od, programs: rows, note: "running_avg = screen-minutes / minutes on air so far; reach = unique devices so far this airing" };
  }

  // ---------- records, milestones, overloads ----------
  newRec() { return { v: 1, through: "", first_day: "", days: 0, peak_total: null, peak_channel: null, reach_day: null, ama_day: null, minutes_day: null,
    reach_program: null, peak_program: null, ama_program: null, top_reach: [], top_avg: [], milestones: [], overloads: [], base: {}, nb: {}, olast: {} }; }
  async foldDay(rec, day, today) {
    const [lo, hi] = etBounds(day), mins = await this.range("m:", lo, hi); if (!mins.length) return false;
    const L = await this.liveDay(day, today), ms = new Set(rec.milestones.map(x => x.id));
    const mile = (id, o) => { if (!ms.has(id)) { ms.add(id); rec.milestones.push({ id, day, ...o }); } };
    const B = rec.base, NB = rec.nb, OL = rec.olast;
    for (const [t, s] of mins) {
      const tot = s._t || 0;
      if (!rec.peak_total || tot > rec.peak_total.v) rec.peak_total = { v: tot, at: t, at_et: etDT(t), day };
      for (const th of TH_CONC) if (tot >= th && !ms.has("conc:" + th)) mile("conc:" + th, { kind: "concurrent", threshold: th, value: tot, at: t, at_et: etDT(t), label: `First ${th.toLocaleString("en-US")} screens watching Cable at once` });
      const seen = new Set();
      for (const c in s) {
        if (c === "_t") continue; const [v, p] = s[c]; seen.add(c);
        if (!rec.peak_channel || v > rec.peak_channel.v) rec.peak_channel = { v, at: t, at_et: etDT(t), day, ch: c, ...this.nm(c), program: p || "" };
        for (const th of TH_CONC) if (v >= th && !ms.has("ch:" + th)) mile("ch:" + th, { kind: "channel", threshold: th, value: v, at: t, at_et: etDT(t), ch: c, ...this.nm(c), program: p || "",
          label: `First channel with ${th.toLocaleString("en-US")} screens at once` });
        const base = B[c] || 0;
        if ((NB[c] || 0) >= OVL.minBase && v >= OVL.minScreens && v >= OVL.x * Math.max(base, 1) && v >= base + OVL.plus && !(OL[c] && t - OL[c] < OVL.cool)) {
          OL[c] = t; rec.overloads.push({ at: t, at_et: etDT(t), day, ch: c, ...this.nm(c), program: p || "", screens: v, baseline: r1(base), x: r1(v / Math.max(base, 1)) });
        }
        B[c] = base + (v - base) * OVL.alpha; NB[c] = (NB[c] || 0) + 1;
      }
      for (const c in B) if (!seen.has(c)) { B[c] = B[c] * (1 - OVL.alpha); NB[c] = (NB[c] || 0) + 1; }
    }
    const T = L.total;
    if (!rec.reach_day || T.reach > rec.reach_day.v) rec.reach_day = { v: T.reach, day };
    if (!rec.ama_day || T.ama > rec.ama_day.v) rec.ama_day = { v: T.ama, day };
    if (!rec.minutes_day || T.minutes > rec.minutes_day.v) rec.minutes_day = { v: T.minutes, day };
    for (const th of TH_REACH) if (T.reach >= th) mile("dreach:" + th, { kind: "day_reach", threshold: th, value: T.reach, label: `First day with ${th.toLocaleString("en-US")} unique screens` });
    const slim = (r) => ({ id: day + "|" + r.ch + "|" + r.air_start, day, ch: r.ch, num: r.num, network: r.network, program: r.program, show: r.show, air_start: r.air_start, air_start_et: r.air_start_et,
      aired_min: r.aired_min, ama: r.ama, peak: r.peak, peak_at_et: r.peak_at_et, reach: r.reach, minutes: r.minutes, final: r.final });
    for (const r of L.airings) {
      if (!rec.reach_program || r.reach > rec.reach_program.reach) rec.reach_program = slim(r);
      if (!rec.peak_program || r.peak > rec.peak_program.peak) rec.peak_program = slim(r);
      if (r.aired_min >= 15 && (!rec.ama_program || r.ama > rec.ama_program.ama)) rec.ama_program = slim(r);
      for (const th of TH_PROG) if (r.reach >= th && !ms.has("preach:" + th)) mile("preach:" + th, { kind: "program_reach", threshold: th, value: r.reach, at: r.air_start, at_et: etDT(r.air_start), ch: r.ch, network: r.network, program: r.program,
        label: `First program seen by ${th.toLocaleString("en-US")} screens` });
    }
    const merge = (arr, key) => { const m = new Map(arr.map(x => [x.id, x])); for (const r of L.airings.slice(0, 400)) if (r.aired_min >= (key === "ama" ? 15 : 1)) m.set(day + "|" + r.ch + "|" + r.air_start, slim(r));
      return [...m.values()].sort((a, b) => b[key] - a[key]).slice(0, 25); };
    rec.top_reach = merge(rec.top_reach, "reach"); rec.top_avg = merge(rec.top_avg, "ama");
    rec.milestones.sort((a, b) => (a.at || 0) - (b.at || 0) || a.threshold - b.threshold);
    rec.overloads = rec.overloads.sort((a, b) => b.at - a.at).slice(0, 300);
    if (!rec.first_day || day < rec.first_day) rec.first_day = day;
    rec.days++;
    return true;
  }
  async records(withToday) {
    const st = this.state.storage, now = Date.now(), today = etDay(now), yest = dayAdd(today, -1);
    let rec = (await st.get("rec")) || this.newRec(), changed = false;
    let from = rec.through ? dayAdd(rec.through, 1) : "";
    if (!from) { const f = await st.list({ prefix: "m:", limit: 1 }); for (const k of f.keys()) from = etDay(+k.slice(2)); }
    if (from) for (let d = from, n = 0; d <= yest && n < 7; d = dayAdd(d, 1), n++) { await this.foldDay(rec, d, false); rec.through = d; changed = true; }
    if (changed) { rec.updated = now; await st.put("rec", rec); }
    this.recThrough = rec.through;
    if (!withToday) return rec;
    if (this.recToday && now - this.recToday.t < 60000 && this.recToday.through === rec.through) return this.recToday.out;
    const out = JSON.parse(JSON.stringify(rec)); await this.foldDay(out, today, true); out.includes_today = today;
    this.recToday = { t: now, through: rec.through, out };
    return out;
  }
  recOut(rec) { const { base, nb, olast, ...rest } = rec;
    return { ...rest, milestones: [...rec.milestones].reverse(), note: "Records count only what Cable measured since tracking began (live minute log from " + (rec.first_day || "n/a") + "). Overload = one channel at >= 3x its normal (6-hour average) level and >= 15 screens." }; }

  // ---------- best-drawing shows across days ----------
  async liveTop(from, to) {
    const today = etDay(Date.now()), days = dayList(from, to, 62), g = {};
    for (const d of days) {
      const L = await this.liveDay(d, d >= today);
      for (const r of (L.airings || [])) {
        const x = g[r.show] || (g[r.show] = { show: r.show, channels: {}, airings: 0, aired_min: 0, minutes: 0, peak: 0, peak_at: 0, peak_ch: "", reach_sum: 0, best_reach: 0, days: new Set() });
        x.channels[r.network] = 1; x.airings++; x.aired_min += r.aired_min; x.minutes += r.minutes; x.reach_sum += r.reach; x.best_reach = Math.max(x.best_reach, r.reach); x.days.add(d);
        if (r.peak > x.peak) { x.peak = r.peak; x.peak_at = r.peak_at; x.peak_ch = r.network; }
      }
    }
    const rows = Object.values(g).map(x => ({ show: x.show, networks: Object.keys(x.channels).slice(0, 6), airings: x.airings, aired_min: x.aired_min, minutes: x.minutes,
      avg: r2(x.minutes / Math.max(1, x.aired_min)), peak: x.peak, peak_at_et: etDT(x.peak_at), peak_network: x.peak_ch, reach: x.reach_sum, best_airing_reach: x.best_reach, days: x.days.size }))
      .filter(x => x.minutes > 0).sort((a, b) => b.minutes - a.minutes).slice(0, 400);
    return { from: days[0], to: days[days.length - 1], shows: rows, note: "Airings grouped by show name. avg = screen-minutes / minutes on air; reach = unique devices summed over airings (one device on two airings counts twice)." };
  }

  liveNow(test) {
    const n = test ? this.nt : this.n, rows = []; let total = 0;
    for (const c in n) { total += n[c]; rows.push({ ch: c, ...this.nm(c), screens: n[c], program: test ? "" : this.pk(c) }); }
    rows.sort((a, b) => b.screens - a.screens || (a.network > b.network ? 1 : -1));
    let od = 0; for (const [d, v] of this.s) if (v.o && !isTest(d) === !test && Date.now() - v.t <= WINDOW) od++;
    return { now: Date.now(), at: this.at, total, channels: rows, on_demand_screens: od };
  }

  // ---------- On Demand ----------
  async odState(ns, now) {
    const day = etDay(now); let S = this.od[ns];
    if (S && S.day === day) return S;
    if (S && S.day !== day) await this.odSave(ns, true);
    const st = this.state.storage, pre = ns ? "odt:" : "od:", rpre = ns ? "odrt:" : "odr:";
    const agg = (await st.get(pre + day)) || odNew(day), rl = (await st.get(rpre + day)) || {}, rs = {};
    for (const k in rl) rs[k] = new Set(rl[k]);
    // per-viewer history (2026-12-23): "odv:<day>:<viewer key>" = {k, u, lbl, min, plays, first, last, it:{epKey:{...}}}
    const vpre = (ns ? "odvt:" : "odv:") + day + ":", vw = new Map();
    for (const [k, v] of await st.list({ prefix: vpre })) vw.set(k.slice(vpre.length), v);
    S = this.od[ns] = { day, agg, rs, dirty: false, rdirty: false, vw, vdirty: new Set() };
    return S;
  }
  async odSave(ns, force) {
    const S = this.od[ns]; if (!S) return; const st = this.state.storage;
    if (S.dirty || force) { await st.put((ns ? "odt:" : "od:") + S.day, S.agg); S.dirty = false; }
    if (S.rdirty || force) { const o = {}; for (const k in S.rs) o[k] = [...S.rs[k]].slice(0, 3000); await st.put((ns ? "odrt:" : "odr:") + S.day, o); S.rdirty = false; }
    if (S.vdirty && S.vdirty.size) {
      const vpre = (ns ? "odvt:" : "odv:") + S.day + ":", batch = {};
      for (const k of S.vdirty) { const v = S.vw.get(k); if (v) batch[vpre + k] = v; }
      S.vdirty = new Set(); const ks = Object.keys(batch);
      for (let i = 0; i < ks.length; i += 100) { const part = {}; for (const k of ks.slice(i, i + 100)) part[k] = batch[k]; await st.put(part); }
    }
  }
  odRow(S, o) { // show row + episode row for one title, created on first use (bounded: 3000 shows/day, 1000 episodes/show)
    if (!S.agg.shows[o.s] && Object.keys(S.agg.shows).length >= 3000) o = { ...o, s: "(other)", t: "(other)", se: 0, ep: 0 };
    else if (S.agg.shows[o.s] && !S.agg.shows[o.s].eps[epKey(o)] && Object.keys(S.agg.shows[o.s].eps).length >= 1000) o = { ...o, t: "(other)", se: 0, ep: 0 };
    const sh = S.agg.shows[o.s] || (S.agg.shows[o.s] = { show: o.s, type: o.y, adult: o.a ? 1 : 0, min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0, eps: {} });
    const k = epKey(o), ep = sh.eps[k] || (sh.eps[k] = { title: o.t, season: o.se, episode: o.ep, type: o.y, min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0 });
    return [sh, ep];
  }
  odReach(S, key, id) { const set = S.rs[key] || (S.rs[key] = new Set()); if (set.has(id)) return set.size; set.add(id); S.rdirty = true; return set.size; }
  credit(S, o, mins, vk) {
    if (!(mins > 0)) return; const [sh, ep] = this.odRow(S, o); sh.min += mins; ep.min += mins; S.agg.total.min += mins; S.dirty = true;
    if (vk && S.vw) { const r = this.vget(S, vk); if (r) { const it = this.vitem(r, o); it.min += mins; r.min += mins; S.vdirty.add(vk); } }
  }
  vget(S, vk, u, lbl) { // a viewer's record for this day (bounded: 20000 viewers/day)
    let r = S.vw.get(vk);
    if (!r) { if (S.vw.size >= 20000) return null; r = { k: vk, u: u || (vk.startsWith("u:") ? vk.slice(2) : ""), lbl: lbl || (vk.startsWith("d:") ? devLabel(vk.slice(2)) : ""), min: 0, plays: 0, first: 0, last: 0, it: {} }; S.vw.set(vk, r); }
    return r;
  }
  vitem(r, o) { // bounded: 300 titles per viewer per day
    const k = epKey(o); let it = r.it[k];
    if (!it) { if (Object.keys(r.it).length >= 300) { const ok = "(other)"; it = r.it[ok] || (r.it[ok] = { s: "(other)", t: "(other)", se: 0, ep: 0, y: "other", min: 0, plays: 0, first: 0, last: 0, mx: 0, du: 0 }); return it; }
      it = r.it[k] = { s: o.s, t: o.t, se: o.se, ep: o.ep, y: o.y, min: 0, plays: 0, first: 0, last: 0, mx: 0, du: 0 }; }
    return it;
  }
  async odBeat(d, o, prev, now, vi) { // an On Demand heartbeat from screen d (vi = {vk, u, lbl, ps, du})
    const ns = isTest(d) ? "t" : "", S = await this.odState(ns, now), id = viewer(d), k = epKey(o);
    if (prev && prev.o) { // credit the time since this screen's last heartbeat to what it was watching then
      const dt = Math.min(now - prev.t, WINDOW) / MIN, pS = prev.ns === ns ? S : await this.odState(prev.ns, now);
      if (now - prev.t <= WINDOW) this.credit(pS, prev.o, dt, prev.vk);
    }
    const [sh, ep] = this.odRow(S, o);
    const fresh = !prev || !prev.o || now - prev.t > WINDOW;
    if (vi) { const r = this.vget(S, vi.vk, vi.u, vi.lbl); if (r) {
      const it = this.vitem(r, o); if (fresh || epKey(prev.o) !== k || prev.vk !== vi.vk) { it.plays++; r.plays++; }
      if (!it.first) it.first = now; it.last = now; if (!r.first) r.first = now; r.last = now; if (vi.u && !r.u) r.u = vi.u;
      if (vi.du) it.du = vi.du; if (vi.ps > it.mx && (!it.du || vi.ps <= it.du + 5)) it.mx = vi.ps; S.vdirty.add(vi.vk);
    } }
    if (fresh || epKey(prev.o) !== k) { ep.plays++; S.dirty = true; }
    if (fresh || prev.o.s !== o.s) { sh.plays++; S.agg.total.plays++; S.dirty = true; }
    const a = this.odReach(S, "e|" + o.s + "\u0002" + k, id), b = this.odReach(S, "s|" + o.s, id), c = this.odReach(S, "*", id);
    if (ep.reach !== a || sh.reach !== b || S.agg.total.reach !== c) { ep.reach = a; sh.reach = b; S.agg.total.reach = c; S.dirty = true; }
  }
  odEnd(d, v, now, expired) { // screen d stopped watching v.o: credit the tail (exact on leave, half a heartbeat when it just went quiet)
    const S = this.od[v.ns || ""]; if (!S || S.day !== etDay(v.t)) return; // never spill into the next ET day
    const dt = expired ? HB / 2 / MIN : Math.min(now - v.t, WINDOW) / MIN;
    this.credit(S, v.o, dt, v.vk);
  }
  odConc(test) { // concurrent On Demand screens now: {total, shows:{s:{n, eps:{k:{n,o}}}}}
    const now = Date.now(), out = { total: 0, shows: {} };
    for (const [d, v] of this.s) {
      if (!v.o || isTest(d) !== !!test || now - v.t > WINDOW) continue;
      out.total++; const s = out.shows[v.o.s] || (out.shows[v.o.s] = { n: 0, o: v.o, eps: {} }); s.n++;
      const k = epKey(v.o), e = s.eps[k] || (s.eps[k] = { n: 0, o: v.o }); e.n++;
    }
    return out;
  }
  async odMinute(now, m) { // once a minute: peaks + a per-minute snapshot when anyone is watching On Demand
    for (const ns of ["", "t"]) {
      const C = this.odConc(ns === "t"); if (!C.total && !this.od[ns]) continue;
      const S = await this.odState(ns, now);
      if (C.total > S.agg.total.peak) { S.agg.total.peak = C.total; S.agg.total.peak_at = m; S.dirty = true; }
      const snap = { _t: C.total };
      for (const s in C.shows) {
        const x = C.shows[s], [sh] = this.odRow(S, x.o);
        if (x.n > sh.peak) { sh.peak = x.n; sh.peak_at = m; S.dirty = true; }
        snap[s] = x.n;
        for (const k in x.eps) { const e = x.eps[k], [, ep] = this.odRow(S, e.o); if (e.n > ep.peak) { ep.peak = e.n; ep.peak_at = m; S.dirty = true; } }
      }
      if (C.total) await this.state.storage.put((ns ? "ot:" : "o:") + m, snap);
    }
    if (this.odUnsaved || (this.od[""] && this.od[""].dirty) || (this.od.t && this.od.t.dirty)) await this.odFlush(now);
  }
  odShape(agg, minutesInDay) { // stored aggregate -> API rows, ranked by minutes watched
    const fix = (x) => ({ ...x, min: r1(x.min), ama: +(x.min / minutesInDay).toFixed(3), avg_min_per_viewer: x.reach ? r1(x.min / x.reach) : 0, peak_at_et: etTime(x.peak_at) });
    const shows = Object.values(agg.shows).map(sh => {
      const eps = Object.values(sh.eps).map(fix).sort((a, b) => b.min - a.min || b.plays - a.plays);
      eps.forEach((e, i) => e.rank = i + 1);
      const { eps: _e, ...rest } = sh; return { ...fix(rest), episodes: eps };
    }).sort((a, b) => b.min - a.min || b.plays - a.plays);
    shows.forEach((s, i) => s.rank = i + 1);
    const t = agg.total;
    return { total: { minutes: r1(t.min), ama: +(t.min / minutesInDay).toFixed(3), plays: t.plays, reach: t.reach, peak: t.peak, peak_at: t.peak_at, peak_at_et: etTime(t.peak_at),
      avg_min_per_viewer: t.reach ? r1(t.min / t.reach) : 0, shows_watched: shows.length }, shows };
  }
  async odDay(day, test) {
    const now = Date.now(), ns = test ? "t" : "";
    let agg;
    if (day === etDay(now)) agg = (await this.odState(ns, now)).agg;
    else agg = (await this.state.storage.get((test ? "odt:" : "od:") + day)) || odNew(day);
    const [lo, hi] = etBounds(day), mins = Math.round((hi - lo) / MIN);
    // average concurrent On Demand screens per ET hour (from the per-minute snapshots)
    const snaps = await this.range(test ? "ot:" : "o:", lo, hi), hours = new Array(Math.ceil(mins / 60)).fill(0);
    for (const [t, s] of snaps) hours[Math.floor((t - lo) / 3600000)] += (s._t || 0) / 60;
    return { day, minutes_in_day: mins, ...this.odShape(agg, mins), hourly_avg_screens: hours.map(r2) };
  }
  async odRange(from, to, test) {
    const days = dayList(from, to, KEEP_DAYS), now = Date.now(), today = etDay(now), ns = test ? "t" : "", pre = test ? "odt:" : "od:";
    const stored = new Map(), shows = {}, perDay = [];
    for (let i = 0; i < days.length; i += 128) for (const [k, v] of await this.state.storage.get(days.slice(i, i + 128).map(d => pre + d))) stored.set(k, v);
    for (const day of days) {
      const agg = day === today ? (await this.odState(ns, now)).agg : stored.get(pre + day);
      const [lo, hi] = etBounds(day), mins = Math.round((hi - lo) / MIN);
      const t = agg ? agg.total : { min: 0, plays: 0, reach: 0, peak: 0 };
      perDay.push({ day, minutes: r1(t.min), plays: t.plays, reach: t.reach, peak: t.peak, ama: +(t.min / mins).toFixed(3) });
      if (!agg) continue;
      for (const s in agg.shows) {
        const x = agg.shows[s], r = shows[s] || (shows[s] = { show: s, type: x.type, adult: x.adult, min: 0, plays: 0, peak: 0, reach_day_sum: 0, days_watched: 0, series: {} });
        r.min += x.min; r.plays += x.plays; r.peak = Math.max(r.peak, x.peak); r.reach_day_sum += x.reach; r.days_watched++;
        r.series[day] = { min: r1(x.min), plays: x.plays, reach: x.reach, peak: x.peak };
      }
    }
    const totalMin = days.reduce((a, d) => { const [lo, hi] = etBounds(d); return a + Math.round((hi - lo) / MIN); }, 0);
    const rows = Object.values(shows).map(r => ({ show: r.show, type: r.type, adult: r.adult, min: r1(r.min), ama: +(r.min / totalMin).toFixed(3), plays: r.plays, peak: r.peak,
      viewer_days: r.reach_day_sum, days_watched: r.days_watched, avg_min_per_viewer_day: r.reach_day_sum ? r1(r.min / r.reach_day_sum) : 0,
      series: days.map(d => ({ day: d, ...(r.series[d] || { min: 0, plays: 0, reach: 0, peak: 0 }) })) }))
      .sort((a, b) => b.min - a.min || b.plays - a.plays);
    rows.forEach((x, i) => x.rank = i + 1);
    return { from: days[0], to: days[days.length - 1], days: days.length, daily_totals: perDay, shows: rows };
  }
  odNow(test) {
    const C = this.odConc(test), shows = [];
    for (const s in C.shows) {
      const x = C.shows[s], eps = Object.values(x.eps).map(e => ({ title: e.o.t, season: e.o.se, episode: e.o.ep, type: e.o.y, screens: e.n })).sort((a, b) => b.screens - a.screens);
      shows.push({ show: s, type: x.o.y, adult: x.o.a ? 1 : 0, screens: x.n, episodes: eps });
    }
    shows.sort((a, b) => b.screens - a.screens || (a.show > b.show ? 1 : -1));
    return { now: Date.now(), total: C.total, shows };
  }
  // ---------- On Demand: who watched (per viewer, from 2026-12-23) ----------
  async odViewerDays(from, to, test) {
    const days = dayList(from, to, 92), now = Date.now(), today = etDay(now), ns = test ? "t" : "", out = [];
    for (const day of days) {
      if (day === today) { out.push([day, [...(await this.odState(ns, now)).vw.values()]]); continue; }
      const vpre = (test ? "odvt:" : "odv:") + day + ":"; out.push([day, [...(await this.state.storage.list({ prefix: vpre })).values()]]);
    }
    return out;
  }
  async odViewers(from, to, show, test, limit) {
    const V = new Map();
    for (const [, list] of await this.odViewerDays(from, to, test)) for (const r of list) {
      let x = V.get(r.k);
      for (const k in r.it) {
        const it = r.it[k]; if (show && it.s !== show) continue;
        if (!x) V.set(r.k, x = { key: r.k, account_id: r.u || null, signed_in: !!r.u, label: r.lbl || "", min: 0, plays: 0, first: 0, last: 0, items: {} });
        const y = x.items[k] || (x.items[k] = { show: it.s, title: it.t, season: it.se, episode: it.ep, type: it.y, min: 0, plays: 0, first: 0, last: 0, mx: 0, du: 0 });
        y.min += it.min; y.plays += it.plays; y.first = y.first && it.first ? Math.min(y.first, it.first) : (y.first || it.first); y.last = Math.max(y.last, it.last);
        y.mx = Math.max(y.mx, it.mx || 0); y.du = it.du || y.du;
        x.min += it.min; x.plays += it.plays; x.first = x.first && it.first ? Math.min(x.first, it.first) : (x.first || it.first); x.last = Math.max(x.last, it.last);
      }
    }
    const viewers = [...V.values()].map(x => {
      const shows = {};
      for (const y of Object.values(x.items)) {
        const sh = shows[y.show] || (shows[y.show] = { show: y.show, min: 0, plays: 0, first: 0, last: 0, episodes: [] });
        sh.min += y.min; sh.plays += y.plays; sh.first = sh.first ? Math.min(sh.first, y.first || sh.first) : y.first; sh.last = Math.max(sh.last, y.last);
        sh.episodes.push({ title: y.title, season: y.season, episode: y.episode, type: y.type, min: r1(y.min), plays: y.plays, first: y.first, first_et: etDT(y.first), last: y.last, last_et: etDT(y.last),
          completion: y.du ? Math.min(1, r2(y.mx / y.du)) : null, duration_min: y.du ? r1(y.du / 60) : null });
      }
      const sl = Object.values(shows).map(sh => ({ ...sh, min: r1(sh.min), first_et: etDT(sh.first), last_et: etDT(sh.last),
        episodes: sh.episodes.sort((a, b) => (a.season - b.season) || (a.episode - b.episode) || (a.first - b.first)) })).sort((a, b) => b.min - a.min);
      return { key: x.key, account_id: x.account_id, signed_in: x.signed_in, label: x.label, min: r1(x.min), plays: x.plays, first: x.first, first_et: etDT(x.first), last: x.last, last_et: etDT(x.last), titles: Object.keys(x.items).length, shows: sl };
    }).sort((a, b) => b.min - a.min || b.last - a.last);
    return { from, to, show: show || null, viewers_total: viewers.length, signed_in: viewers.filter(v => v.signed_in).length, viewers: viewers.slice(0, limit || 500),
      note: "Per-viewer On Demand history starts 2026-12-23 (earlier days have totals only). Signed-in viewers are listed by Cable account; others by an anonymous device label. completion = furthest point reached / length, when the player reported it." };
  }
  async odShow(show, from, to, test) {
    const days = dayList(from, to, 92), now = Date.now(), today = etDay(now), ns = test ? "t" : "", pre = test ? "odt:" : "od:";
    const eps = {}, trend = []; let tot = { min: 0, plays: 0, viewer_days: 0, peak: 0, type: "", adult: 0 };
    for (const day of days) {
      const agg = day === today ? (await this.odState(ns, now)).agg : await this.state.storage.get(pre + day);
      const x = agg && agg.shows[show];
      trend.push({ day, min: x ? r1(x.min) : 0, plays: x ? x.plays : 0, reach: x ? x.reach : 0, peak: x ? x.peak : 0 });
      if (!x) continue;
      tot.min += x.min; tot.plays += x.plays; tot.viewer_days += x.reach; tot.peak = Math.max(tot.peak, x.peak); tot.type = x.type; tot.adult = x.adult;
      for (const k in x.eps) {
        const e = x.eps[k], y = eps[k] || (eps[k] = { title: e.title, season: e.season, episode: e.episode, type: e.type, min: 0, plays: 0, viewer_days: 0, peak: 0, comp: [], series: {} });
        y.min += e.min; y.plays += e.plays; y.viewer_days += e.reach; y.peak = Math.max(y.peak, e.peak); y.series[day] = r1(e.min);
      }
    }
    const W = await this.odViewers(from, to, show, test, 1000);
    for (const v of W.viewers) for (const sh of v.shows) for (const e of sh.episodes) {
      const k = show + "\u0001" + e.season + "\u0001" + e.episode + "\u0001" + e.title; if (eps[k] && e.completion != null) eps[k].comp.push(e.completion);
    }
    const episodes = Object.values(eps).map(y => ({ title: y.title, season: y.season, episode: y.episode, type: y.type, min: r1(y.min), plays: y.plays, viewer_days: y.viewer_days, peak: y.peak,
      avg_completion: y.comp.length ? r2(y.comp.reduce((a, b) => a + b, 0) / y.comp.length) : null, completed: y.comp.filter(c => c >= 0.9).length, completion_samples: y.comp.length,
      series: days.map(d => ({ day: d, min: y.series[d] || 0 })) })).sort((a, b) => (a.season - b.season) || (a.episode - b.episode) || b.min - a.min);
    return { show, from: days[0], to: days[days.length - 1], total: { ...tot, min: r1(tot.min), unique_viewers_tracked: W.viewers_total, signed_in_viewers: W.signed_in }, trend, episodes, viewers: W.viewers, note: W.note };
  }

  // ---------- owner ledger (RKEY or owner session) ----------
  async ledger(from, to, minMin) {
    const today = etDay(Date.now()), days = dayList(from, to, 31), out = [];
    for (const d of days) {
      const L = await this.liveDay(d, d >= today), { airings, programs, number_one, ...rest } = L;
      out.push({ ...rest, number_one, airings: (airings || []).filter(a => a.final && a.minutes >= minMin) });
    }
    const od = await this.odRange(days[0], days[days.length - 1], false);
    const rec = await this.records(false), recNow = await this.records(true);
    return { generated_at: Date.now(), from: days[0], to: days[days.length - 1], days: out,
      od_days: od.daily_totals, od_top_shows: od.shows.slice(0, 50).map(({ series, ...x }) => x),
      records: this.recOut(rec), records_including_today: this.recOut(recNow),
      note: "Finals = airings that have ended (final:true). ama = average screens per minute on air; reach = unique devices for that airing (reach_kind 'airing'), else the day's unique screens for that channel+title ('day') or the peak ('peak') for airings before per-airing reach began on 2026-12-23. minutes = screen-minutes. Airings under `min` screen-minutes (default 10, &min=0 for all) are left out of days[].airings. measured_min = minutes actually logged (counter outages excluded); aired_min = clock span." };
  }

  async wipeTest() {
    const st = this.state.storage; let n = 0;
    for (const pre of ["odt:", "odrt:", "ot:", "odvt:"]) { for (;;) { const m = await st.list({ prefix: pre, limit: 128 }); if (!m.size) break; n += m.size; await st.delete([...m.keys()]); } }
    for (const [d, v] of this.s) if (isTest(d)) { this.s.delete(d); n++; }
    this.od.t = null; this.at = 0; await this.odFlush(Date.now()); return n;
  }

  async fetch(req) {
    const url = new URL(req.url), now = Date.now(), P = url.pathname === "/ledger" ? "/live/ledger" : url.pathname, q = (k) => url.searchParams.get(k) || "", test = q("test") === "1";
    if (P === "/history" || P === "/minutes") {
      if (this.hp && this.dirty) { await this.state.storage.put("h:" + this.hb, this.hp); this.dirty = false; this.flushed = now; }
      const from = +q("from") || now - 86400000, to = +q("to") || now + 1;
      if (P === "/minutes") return J(await this.range("m:", Math.floor(from / MIN) * MIN, to));
      return J((await this.range("h:", Math.floor(from / HALF) * HALF, to)).map(([t, v]) => ({ t, total: v._total || 0, n: v })));
    }
    if (P === "/ratings") return J(await this.ratings(DAY_RE.test(q("day")) ? q("day") : etDay(now)));
    if (P.startsWith("/live/") || P.startsWith("/od/") || P.startsWith("/admin/")) {
      try { await this.odsLoad(now); } catch (e) {}
      this.agg(now); await this.chNames();
      const today = etDay(now), from = DAY_RE.test(q("from")) ? q("from") : DAY_RE.test(q("day")) ? q("day") : today, to = DAY_RE.test(q("to")) ? q("to") : from;
      if (to < from) return J({ error: "to is before from" }, 400);
      if (P === "/live/now") return J(this.liveNow(test));
      if (P === "/live/daily") {
        const days = dayList(from, to, 62), out = [];
        for (const d of days) out.push(await this.liveDay(d, d >= today));
        return J({ from: days[0], to: days[days.length - 1], days: out, note: "AMA = average screens per minute over the airing (first to last minute seen with viewers); reach = unique screens for channel+title that ET day" });
      }
      if (P === "/live/onair") return J(await this.liveOnAir());
      if (P === "/live/top") return J(await this.liveTop(from, to));
      if (P === "/live/records") { const r = await this.records(true); return J(this.recOut(r)); }
      if (P === "/live/ledger") return J(await this.ledger(DAY_RE.test(q("from")) ? from : dayAdd(today, -1), DAY_RE.test(q("to")) ? to : DAY_RE.test(q("from")) ? from : dayAdd(today, -1), q("min") === "" ? 10 : Math.max(0, +q("min") || 0)));
      if (P === "/od/viewers") return J(await this.odViewers(from, to, q("show"), test, Math.min(2000, +q("limit") || 500)));
      if (P === "/od/show") return q("show") ? J(await this.odShow(q("show"), from, to, test)) : J({ error: "show is required" }, 400);
      if (P === "/od/now") return J(this.odNow(test));
      if (P === "/od/daily") return J(await this.odDay(from, test));
      if (P === "/od/range") return J(await this.odRange(from, to, test));
      if (P === "/admin/test" && req.method === "DELETE") return J({ deleted: await this.wipeTest() });
      if (P === "/admin/chnames" && req.method === "POST") {
        let b = {}; try { b = await req.json(); } catch (e) {}
        let n = 0; for (const c in b) if (CH_RE.test(c) && Array.isArray(b[c])) { this.chn[c] = [str(String(b[c][0]), 8), str(String(b[c][1]), 60)]; n++; }
        await this.state.storage.put("chn", this.chn); return J({ saved: n });
      }
      return J({ error: "not found" }, 404);
    }
    let b = {};
    if (req.method === "POST") { try { b = await req.json(); } catch (e) {} }
    try { await this.odsLoad(now); } catch (e) {}
    let odCh = false;
    const d = typeof b.d === "string" ? b.d : "", c = typeof b.c === "string" ? b.c : "";
    if (ID_RE.test(d)) {
      const prev = this.s.get(d), T = isTest(d);
      if (!c) { if (this.s.delete(d)) { this.at = 0; if (prev && prev.o) { odCh = true; if (now - prev.t <= WINDOW) this.odEnd(d, prev, now, false); } } }
      else if (c === "od") { // On Demand
        const a = b.a === 1 || b.a === true;
        const o = { s: a ? "After Dark" : str(b.s, 120) || str(b.t, 120) || "On Demand", t: a ? "After Dark" : str(b.t, 160) || str(b.s, 160) || "On Demand",
          se: a ? 0 : int(b.se), ep: a ? 0 : int(b.ep), y: ["movie", "episode", "dvr", "other"].includes(b.y) ? b.y : "other", a: a ? 1 : 0 };
        const u = typeof b.u === "string" && UID_RE.test(b.u.toLowerCase()) ? b.u.toLowerCase() : "", vk = u ? "u:" + u : "d:" + viewer(d);
        const vi = { vk, u, lbl: u ? "" : devLabel(viewer(d)), ps: int(b.ps), du: int(b.du) };
        try { await this.odBeat(d, o, prev, now, vi); } catch (e) {}
        this.s.set(d, { c: "od", t: now, o, ns: T ? "t" : "", vk }); if (!prev || !prev.o) this.at = 0; odCh = true;
      }
      else if (CH_RE.test(c)) {
        if (prev && prev.o) { odCh = true; if (now - prev.t <= WINDOW) this.odEnd(d, prev, now, false); } // back to live TV
        this.s.set(d, { c, t: now }); if (!prev || prev.c !== c) this.at = 0;
        if (!T) {
          if (typeof b.p === "string" && b.p) { this.prog[c] = b.p.slice(0, 90); this.progAt[c] = now; }
          if (typeof b.cn === "string" && b.cn) { try { await this.chNames(); this.noteName(c, str(String(b.cnum || ""), 8), str(b.cn, 60)); } catch (e) {} }
          try { await this.noteReach(d, c, now); } catch (e) {}
        }
      }
    }
    if (this.agg(now)) { try { await this.peaks(now); } catch (e) {} }
    if (odCh) { try { await this.odAfter(now); } catch (e) {} }
    const live = T_(d) ? this.nt : this.n;
    let n = live;
    if (b.f === false && c) n = { [c]: live[c] || 0 };
    const total = Object.values(live).reduce((a, x) => a + x, 0);
    return J({ at: this.at, now, n, total });
  }
}
function T_(d) { return typeof d === "string" && isTest(d); }

// ---------- auth: ?k=RKEY or an owner's Cable account session (checked with cable-accounts, cached 5 min) ----------
const OWN = new Map(); // sha256(token) -> {ok, st, exp}
async function sha(t) { const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))); let x = ""; for (const c of b) x += c.toString(16).padStart(2, "0"); return x; }
async function ownerCheck(env, auth) { // -> 200 owner, 403 signed in but not an owner, 401 not signed in
  const t = auth.replace(/^Bearer\s+/i, "").trim(); if (!/^cas_[A-Za-z0-9_-]{20,80}$/.test(t) || !env.ACCOUNTS) return 401;
  const h = await sha(t), c = OWN.get(h), now = Date.now(); if (c && c.exp > now) return c.st;
  let st = 401;
  try {
    const r = await env.ACCOUNTS.fetch("https://cable-accounts/owner/me", { headers: { Authorization: "Bearer " + t } });
    if (r.ok) { const j = await r.json(); st = j && j.owner === true ? 200 : 403; } else if (r.status >= 500) return 503;
  } catch (e) { return 503; }
  if (OWN.size > 500) OWN.clear(); OWN.set(h, { st, exp: now + (st === 200 ? 300000 : 60000) }); return st;
}
async function addNames(env, auth, res) { // owner sessions: put account email/name on /od/viewers and /od/show rows
  try {
    const j = await res.json(), ids = [...new Set((j.viewers || []).map(v => v.account_id).filter(Boolean))];
    if (ids.length) {
      const r = await env.ACCOUNTS.fetch("https://cable-accounts/owner/users", { method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
      if (r.ok) { const u = (await r.json()).users || {}; for (const v of j.viewers) if (v.account_id && u[v.account_id]) { v.email = u[v.account_id].email; v.name = u[v.account_id].name; } }
    }
    return J(j);
  } catch (e) { return J({ error: "names failed" }, 500); }
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url), p = u.pathname;
    const guarded = p === "/ratings" || p === "/minutes" || p === "/history" || p === "/ledger" || p.startsWith("/live/") || p.startsWith("/od/") || p.startsWith("/admin/");
    const keyOk = !!env.RKEY && u.searchParams.get("k") === env.RKEY, auth = req.headers.get("Authorization") || "";
    let owner = false;
    if (guarded && !keyOk) {
      if (p.startsWith("/admin/") || !auth) return J({ error: "unauthorized" }, 401);
      const st = await ownerCheck(env, auth);
      if (st === 403) return J({ error: "private", msg: "Private." }, 403);
      if (st !== 200) return J({ error: st === 503 ? "sign-in check unavailable" : "unauthorized" }, st === 503 ? 503 : 401);
      owner = true;
    }
    if (guarded && req.method !== "GET" && !p.startsWith("/admin/")) return J({ error: "GET only" }, 405);
    const res = await env.COUNTER.get(env.COUNTER.idFromName("all")).fetch(req);
    if (owner && res.ok && (p === "/od/viewers" || p === "/od/show")) return addNames(env, auth, res);
    return res;
  }
};
