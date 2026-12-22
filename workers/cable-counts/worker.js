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
const WINDOW = 330000, RECALC = 5000, HALF = 1800000, MIN = 60000, KEEP = 400 * 86400000, KEEP_DAYS = 400, HB = 150000;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, apikey, Authorization", "Access-Control-Max-Age": "86400" };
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

// ---------- On Demand day aggregate (one per namespace: "" real, "t" test) ----------
// stored as "od:<day>" (real) / "odt:<day>" (test): {day, total, shows:{s:{...,eps:{k:{...}}}}}; reach device lists as "odr:"/"odrt:".
function odNew(day) { return { day, total: { min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0 }, shows: {} }; }
function epKey(o) { return o.s + "\u0001" + o.se + "\u0001" + o.ep + "\u0001" + o.t; }

export class Counter {
  constructor(state) {
    this.state = state; this.s = new Map(); this.n = {}; this.nt = {}; this.at = 0; this.prog = {}; this.progAt = {};
    this.hb = 0; this.hp = null; this.dirty = false; this.flushed = 0; this.lastMin = 0;
    this.day = ""; this.reach = {}; this.reachBase = {};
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
  async alarm() { this.alarmAt = 0; if (this.odUnsaved) await this.odFlush(Date.now()); }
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
        for (const pre of ["r:", "ld:", "od:", "odr:"]) {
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
      await this.saveReach(now);
      try { await this.odMinute(now, m); } catch (e) {}
      if (this.chnDirty) { this.chnDirty = false; try { await st.put("chn", this.chn); } catch (e) {} }
    }
  }
  async noteReach(d, c, now) { // unique screens per channel+program per ET day
    const day = etDay(now);
    if (day !== this.day) { if (this.day) await this.saveReach(now, true); this.day = day; this.reach = {}; this.reachBase = (await this.state.storage.get("r:" + day)) || {}; }
    const key = c + "|" + this.pk(c), key2 = c + "|*", key3 = "*";
    for (const k of [key, key2, key3]) { (this.reach[k] || (this.reach[k] = new Set())).add(d); }
  }
  async saveReach(now, force) {
    if (!this.day) return; const o = {};
    for (const k in this.reachBase) o[k] = this.reachBase[k];
    for (const k in this.reach) o[k] = Math.max(o[k] || 0, this.reach[k].size);
    await this.state.storage.put("r:" + this.day, o);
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
  async liveDay(day, today) {
    const st = this.state.storage;
    if (!today) { const c = await st.get("ld:" + day); if (c && c.v === 2) return c; }
    const [lo, hi] = etBounds(day), mins = await this.range("m:", lo, hi);
    const reach = (await st.get("r:" + day)) || {};
    if (day === this.day) for (const k in this.reach) reach[k] = Math.max(reach[k] || 0, this.reach[k].size);
    await this.chNames();
    const open = {}, airs = []; let totMin = 0, sumTot = 0, peakTot = 0, peakAt = 0;
    const GAP = 180 * MIN; // the same title back on a channel after 3 h without viewers is a new airing
    for (const [t, s] of mins) {
      totMin++; sumTot += s._t || 0; if ((s._t || 0) > peakTot) { peakTot = s._t; peakAt = t; }
      for (const c in s) {
        if (c === "_t") continue; const [v, p] = s[c], title = p || "";
        let a = open[c];
        if (!a || a.title !== title || t - a.last > GAP) { a = open[c] = { ch: c, title, first: t, last: t, sum: 0, peak: 0, peak_at: t, share: 0 }; airs.push(a); }
        a.last = t; a.sum += v; if (v > a.peak) { a.peak = v; a.peak_at = t; } a.share += s._t ? v / s._t : 0;
      }
    }
    const rows = airs.map(a => {
      const span = Math.round((a.last - a.first) / MIN) + 1;
      return { ch: a.ch, ...this.nm(a.ch), program: a.title || "(unknown)", air_start: a.first, air_start_et: etTime(a.first),
        end: a.last + MIN, aired_min: span, ama: r2(a.sum / span), peak: a.peak, peak_at: a.peak_at,
        reach: reach[a.ch + "|" + a.title] || a.peak, share: r1(100 * a.share / span) };
    }).sort((a, b) => b.ama - a.ama || b.reach - a.reach || b.peak - a.peak);
    const chans = {};
    for (const r of rows) { const c = chans[r.ch] || (chans[r.ch] = { ch: r.ch, sum: 0, peak: 0, airings: 0 }); c.sum += r.ama * r.aired_min; c.peak = Math.max(c.peak, r.peak); c.airings++; }
    const networks = Object.values(chans).map(c => ({ rank: 0, ch: c.ch, ...this.nm(c.ch), ama: r2(c.sum / Math.max(1, totMin)), peak: c.peak,
      reach: reach[c.ch + "|*"] || c.peak, share: r1(100 * c.sum / Math.max(1, sumTot)), airings: c.airings })).sort((a, b) => b.ama - a.ama || b.reach - a.reach);
    networks.forEach((x, i) => x.rank = i + 1);
    const top = rows.slice(0, 10).map((x, i) => ({ rank: i + 1, ...x }));
    const out = { v: 2, day, minutes_logged: totMin, total: { ama: r1(sumTot / Math.max(1, totMin)), peak: peakTot, peak_at: peakAt, peak_at_et: etTime(peakAt), reach: reach["*"] || peakTot },
      number_one: top[0] || null, programs: top, programs_rated: rows.length, networks };
    if (!today && totMin) await st.put("ld:" + day, out); // past days never change: computed once
    return out;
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
    S = this.od[ns] = { day, agg, rs, dirty: false, rdirty: false };
    return S;
  }
  async odSave(ns, force) {
    const S = this.od[ns]; if (!S) return; const st = this.state.storage;
    if (S.dirty || force) { await st.put((ns ? "odt:" : "od:") + S.day, S.agg); S.dirty = false; }
    if (S.rdirty || force) { const o = {}; for (const k in S.rs) o[k] = [...S.rs[k]].slice(0, 3000); await st.put((ns ? "odrt:" : "odr:") + S.day, o); S.rdirty = false; }
  }
  odRow(S, o) { // show row + episode row for one title, created on first use (bounded: 3000 shows/day, 1000 episodes/show)
    if (!S.agg.shows[o.s] && Object.keys(S.agg.shows).length >= 3000) o = { ...o, s: "(other)", t: "(other)", se: 0, ep: 0 };
    else if (S.agg.shows[o.s] && !S.agg.shows[o.s].eps[epKey(o)] && Object.keys(S.agg.shows[o.s].eps).length >= 1000) o = { ...o, t: "(other)", se: 0, ep: 0 };
    const sh = S.agg.shows[o.s] || (S.agg.shows[o.s] = { show: o.s, type: o.y, adult: o.a ? 1 : 0, min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0, eps: {} });
    const k = epKey(o), ep = sh.eps[k] || (sh.eps[k] = { title: o.t, season: o.se, episode: o.ep, type: o.y, min: 0, plays: 0, peak: 0, peak_at: 0, reach: 0 });
    return [sh, ep];
  }
  odReach(S, key, id) { const set = S.rs[key] || (S.rs[key] = new Set()); if (set.has(id)) return set.size; set.add(id); S.rdirty = true; return set.size; }
  credit(S, o, mins) { if (!(mins > 0)) return; const [sh, ep] = this.odRow(S, o); sh.min += mins; ep.min += mins; S.agg.total.min += mins; S.dirty = true; }
  async odBeat(d, o, prev, now) { // an On Demand heartbeat from screen d
    const ns = isTest(d) ? "t" : "", S = await this.odState(ns, now), id = viewer(d), k = epKey(o);
    if (prev && prev.o) { // credit the time since this screen's last heartbeat to what it was watching then
      const dt = Math.min(now - prev.t, WINDOW) / MIN, pS = prev.ns === ns ? S : await this.odState(prev.ns, now);
      if (now - prev.t <= WINDOW) this.credit(pS, prev.o, dt);
    }
    const [sh, ep] = this.odRow(S, o);
    const fresh = !prev || !prev.o || now - prev.t > WINDOW;
    if (fresh || epKey(prev.o) !== k) { ep.plays++; S.dirty = true; }
    if (fresh || prev.o.s !== o.s) { sh.plays++; S.agg.total.plays++; S.dirty = true; }
    const a = this.odReach(S, "e|" + o.s + "\u0002" + k, id), b = this.odReach(S, "s|" + o.s, id), c = this.odReach(S, "*", id);
    if (ep.reach !== a || sh.reach !== b || S.agg.total.reach !== c) { ep.reach = a; sh.reach = b; S.agg.total.reach = c; S.dirty = true; }
  }
  odEnd(d, v, now, expired) { // screen d stopped watching v.o: credit the tail (exact on leave, half a heartbeat when it just went quiet)
    const S = this.od[v.ns || ""]; if (!S || S.day !== etDay(v.t)) return; // never spill into the next ET day
    const dt = expired ? HB / 2 / MIN : Math.min(now - v.t, WINDOW) / MIN;
    this.credit(S, v.o, dt);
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
  async wipeTest() {
    const st = this.state.storage; let n = 0;
    for (const pre of ["odt:", "odrt:", "ot:"]) { for (;;) { const m = await st.list({ prefix: pre, limit: 128 }); if (!m.size) break; n += m.size; await st.delete([...m.keys()]); } }
    for (const [d, v] of this.s) if (isTest(d)) { this.s.delete(d); n++; }
    this.od.t = null; this.at = 0; await this.odFlush(Date.now()); return n;
  }

  async fetch(req) {
    const url = new URL(req.url), now = Date.now(), P = url.pathname, q = (k) => url.searchParams.get(k) || "", test = q("test") === "1";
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
        try { await this.odBeat(d, o, prev, now); } catch (e) {}
        this.s.set(d, { c: "od", t: now, o, ns: T ? "t" : "" }); if (!prev || !prev.o) this.at = 0; odCh = true;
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

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url), p = u.pathname;
    const guarded = p === "/ratings" || p === "/minutes" || p === "/history" || p.startsWith("/live/") || p.startsWith("/od/") || p.startsWith("/admin/");
    if (guarded && (!env.RKEY || u.searchParams.get("k") !== env.RKEY))
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "Content-Type": "application/json", ...CORS } });
    if (guarded && req.method !== "GET" && !p.startsWith("/admin/")) return J({ error: "GET only" }, 405);
    return env.COUNTER.get(env.COUNTER.idFromName("all")).fetch(req);
  }
};
