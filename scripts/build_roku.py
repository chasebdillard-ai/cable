#!/usr/bin/env python3
"""Cable Roku v2 data generator.

Reads live.json, catalog.json, perks.json and dead.json and writes the static
JSON feed the Roku v2 channel reads:

  roku/v2/guide.json          lineup (live.json ch order), k = hls|seq|yt|web, lock
  roku/v2/ch/<id>.json        hls urls, the 24/7 loop (back to back, real lengths) and
                              fully expanded overrides (live.json ov + wk blocks + perks
                              movie night) for now-6h .. now+10 days; on channels with
                              scheduled blocks the loop programs up to the last block
                              in that window are written out as rows too
  roku/v2/od/index.json       On Demand shows
  roku/v2/od/<slug>.json      [[src, kind, title, dur]] per show

The schedule logic is a straight port of app.js: cbPre/cbBk/cbPZ/U (loop), G/Y (US
DST), z (block packing), $ (weekly blocks incl. the per-day delay shift around
non-VOD overrides and slot trimming) and Z/JC (first matching override wins).

Usage: python3 scripts/build_roku.py [--now UNIX] [--days 10]
"""
import json, math, os, re, sys, time, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "roku", "v2")
SITE = "https://watch.cable-tv.workers.dev/"
YT_RE = re.compile(r"^[\w-]{11}$")
HEVC_RE = re.compile(r"hevc|x265|h\.?265", re.I)



# 2026-12-30 evening (Chase: archive.org loop channels buffered on Roku + iPhone, outside FAST channels fine): archive.org caps one
# connection at ~3.5-6.5 Mbps and Roku plays a loop program as one progressive MP4 download, so live archive.org programs in the
# ch/<id>.json feeds point at the watch Worker media proxy (workers/watch/worker.js mxServe: parallel archive.org range fetches,
# same bytes, same offsets). The path keeps "archive.org/download/" so Roku cbArt still finds the item's art. Only the files
# written for Roku change (loop items + override rows); everything else (On Demand, Starting Soon, Continue Watching ids,
# parity) keeps the archive.org URL. If the proxy can't reach archive.org it answers 302 to the archive.org URL.
MX_PRE = "https://archive.org/download/"
MX_RE = re.compile(r"^https://archive\.org/download/[^/#?]+/[^#?]")


def mx(u):
    return SITE + "mx/" + u[len("https://"):] if isinstance(u, str) and MX_RE.match(u) else u


def mx_feed(chf):
    """copy of a ch/<id>.json feed with live archive.org MP4s through the proxy"""
    o = dict(chf)
    if chf.get("loop"):
        lp = dict(chf["loop"])
        lp["items"] = [[mx(it[0])] + list(it[1:]) for it in chf["loop"]["items"]]
        o["loop"] = lp
    o["ov"] = [(r[:3] + [mx(r[3])] + r[4:]) if r[2] == "mp4" else r for r in (chf.get("ov") or [])]
    return o

def load(name, default=None):
    p = os.path.join(ROOT, name)
    if not os.path.exists(p):
        return default
    with open(p, encoding="utf-8") as f:
        return json.load(f)


# ---------------------------------------------------------------- DST (G/Y/X)
def _utc(y, m0, d, h=0, mi=0):
    # Date.UTC with a 0-based month; day overflow allowed like JS
    yy, mm = y + m0 // 12, m0 % 12
    base = dt.datetime(yy, mm + 1, 1, tzinfo=dt.timezone.utc)
    return int((base + dt.timedelta(days=d - 1, hours=h, minutes=mi)).timestamp())


def X(y, m0, n):  # n-th Sunday of month
    dow = (dt.date(y, m0 + 1, 1).weekday() + 1) % 7  # JS getUTCDay
    return 1 + (7 - dow) % 7 + 7 * (n - 1)


def G(e):  # is US Eastern daylight time at unix e
    y = dt.datetime.fromtimestamp(e, dt.timezone.utc).year
    return _utc(y, 2, X(y, 2, 2), 7) <= e < _utc(y, 10, X(y, 10, 1), 6)


def Y(y, m0, d, h, mi):  # ET wall clock -> unix
    a = _utc(y, m0, d, h, mi) + 18000
    return a - 3600 if G(a - 3600) else a


def et_date(e):
    t = dt.datetime.fromtimestamp(e + 3600 * (-4 if G(e) else -5), dt.timezone.utc)
    return t.date()


# ---------------------------------------------------------------- loop (cbPre)
def cbSl(d):
    return max(1, math.ceil((d - 5) / 1800)) * 1800


# ------------------------------------------- back-to-back schedule (Dec 16 2026)
# Chase's rule: no :00/:30 grid. Loop (seq) programs play one after another at
# their real lengths. Scheduled shows (live.json ov entries, except rb:"" guide
# placeholders and tickers, plus wk weekly blocks) keep their exact times; the
# loop clock stops while they air and resumes the moment they end. A loop program
# that would not finish before a scheduled show is held until after it; the
# leftover is filled with reruns that fit (the longest that fits from 8-400
# programs back, else 3-7 back; never the same show as its neighbours); anything under FILL_MIN
# seconds stays a countdown slate. Only when the rest would still be longer than
# CUT_MAX (channels of very long videos) does the program play up to the block and
# continue where it stopped once the block ends.
# The loop starts at c["b2"] = [anchor unix, loop index, ep it was made for]
# (ignored when ep changed), else at ep/epoch with index 0.
# app.js (cbPre/cbBk/cbPZ/U/se) implements exactly the same rules.
FIT_TOL = 5
FILL_MIN = 120
FILL_BACK = (3, 8, 400)  # reruns from 8-400 programs back, else 3-7 back
CUT_MAX = 1800


def cb_as(c):
    """app.js cbAS(): seconds of the unlisted ad that follows every loop program (0 = none)."""
    a = (c or {}).get("ad") or {}
    try:
        return float(a["secs"]) if a.get("url") and float(a.get("secs") or 0) > 0 else 0
    except (TypeError, ValueError):
        return 0


def cb_ev(c):
    """app.js cbEv(): the ad follows every Nth loop slot (ad.every, default 1)."""
    try:
        n = int(float(((c or {}).get("ad") or {}).get("every") or 1))
    except (TypeError, ValueError):
        n = 1
    return n if n > 1 else 1


def cb_al(c, k):
    """app.js cbAL(): the ads of the break after loop slot k ([[url, secs], ...]); k=-1 = post-show break."""
    a = (c or {}).get("ad") or {}
    if not cb_as(c):
        return []
    if a.get("seq"):
        return a["seq"]
    if a.get("pool"):
        n = len(a["pool"])
        q = 0 if k < 0 else int(k)
        x = (q * q * 31 + q * 17 + int(a.get("salt") or 0)) % 997
        return [a["pool"][(x * n) // 997]]
    return [[a["url"], float(a["secs"])]]


def cb_at(L):
    return sum(float(x[1] or 0) for x in L)


def cb_post(c):
    """seconds of the post-show break after scheduled blocks (ad.post), 0 = none"""
    return cb_at(cb_al(c, -1)) if ((c or {}).get("ad") or {}).get("post") and cb_as(c) else 0


def cb_ak(ad, every, k, c=None):
    """app.js cbAk(): ad seconds after loop slot k (every Nth slot: (k + 1) % N == 0)."""
    if not ad or not (every < 2 or (k + 1) % every == 0):
        return 0
    return cb_at(cb_al(c, k)) if c is not None else ad


def b2b_pre(g, seq, ad=0, every=1, c=None):
    # each loop slot = program + the channel's ad break when slot k carries one (app.js cbPre(seq, c))
    p = [0]
    for k, idx in enumerate(seq):
        p.append(p[-1] + max(1, g[idx][2] or 0) + cb_ak(ad, every, k, c))
    return p


def cb_sub(g, seq, k, bad):
    """app.js cbSub(): the catalog index loop slot k plays. A slot whose source is dead
    (dead.json, applied on the web by heal.js) plays a stand-in from about half the loop
    away: not the slot's neighbours and at least 90% of its length when possible."""
    i = seq[k]
    if not bad or g[i][0] not in bad:
        return i
    L = len(seq)
    d0 = g[i][2] if isinstance(g[i][2], (int, float)) else 0
    c = 0
    while c < 2 * L and c < 120:
        j = seq[(k + (L >> 1) + c) % L]
        dj = g[j][2]
        if c < L and c < 60 and (j == seq[(k + 1) % L] or j == seq[(k + L - 1) % L] or (dj is None or isinstance(dj, (int, float))) and (dj or 0) < .9 * d0):
            c += 1
            continue
        if g[j][0] and g[j][0] not in bad:
            return j
        c += 1
    return i


def _merge(iv):
    iv.sort()
    out = []
    for s, e in iv:
        if out and s <= out[-1][1] + 0.5:
            if e > out[-1][1]:
                out[-1][1] = e
        else:
            out.append([s, e])
    return out


def b2b_blocks(gen, lo, hi):
    """ch -> merged [start, end] scheduled blocks overlapping [lo, hi]."""
    m = {}
    for o in gen.ov:
        if o.get("ticker") or o.get("rb") == "" or o["end"] <= lo or o["start"] >= hi:
            continue
        m.setdefault(o.get("ch"), []).append([o["start"], o["end"]])
    if gen.wk:
        d0 = et_date(lo) - dt.timedelta(days=1)
        nd = (et_date(hi) - d0).days + 2
        for e in gen.wk:
            ay, am, ad = (int(x) for x in e["anchor"].split("-"))
            a_ms = _utc(ay, am - 1, ad)
            hh, mm = (int(x) for x in e["time"].split(":"))
            for k in range(nd):
                day = d0 + dt.timedelta(days=k)
                if (day.weekday() + 1) % 7 != e.get("dow"):
                    continue
                if e.get("until") and day > dt.date.fromisoformat(e["until"]):
                    continue
                n = round((_utc(day.year, day.month - 1, day.day) - a_ms) / 86400)
                if n < 0:
                    continue
                r = n // 7
                st = Y(day.year, day.month - 1, day.day, hh, mm)
                if e.get("live"):
                    en = st + e["live"]["dur"]
                elif e.get("block"):
                    f = st
                    for vid in gen.z(e, r):
                        i = gen.y.get(vid)
                        if i is None:
                            continue
                        f = min(f + gen.g[i][2], st + e["block"])
                    en = f
                else:
                    rot = e["rot"]
                    d = rot[r % len(rot)]
                    i = gen.y.get(d["pool"][(r // len(rot)) % len(d["pool"])])
                    if i is None:
                        continue
                    en = st + gen.g[i][2]
                if e.get("fo") and not e.get("live") and en > st:
                    # follow-on block: starts the moment the specials it overlaps end (same shift as $()/wk_expand)
                    D8 = en - st
                    for _ in range(8):
                        c8 = 0
                        for t8 in gen.ov:
                            if t8.get("ch") == e["ch"] and not t8.get("ticker") \
                                    and t8["start"] < st + D8 and t8["end"] > st and t8["end"] - st > c8:
                                c8 = t8["end"] - st
                        if not c8:
                            break
                        st += c8
                    en = st + D8
                if en > st and en > lo and st < hi:
                    m.setdefault(e["ch"], []).append([st, en])
    px = {c["id"]: cb_post(c) for c in (getattr(gen, "live", None) or {}).get("ch", []) if c.get("seq") and cb_post(c)}
    for k, v in m.items():
        if px.get(k):  # ad.post: the block runs on by the post-show break (app.js cbBk)
            for r in v:
                r[1] += px[k]
    return {k: _merge(v) for k, v in m.items()}



def _lv(f):
    """Cache-bust a logo URL with its content hash so Roku devices drop stale logo art."""
    try:
        import hashlib
        with open(os.path.join(ROOT, "logos", f), "rb") as fh:
            return "?v=" + hashlib.md5(fh.read()).hexdigest()[:8]
    except OSError:
        return ""

class B2BChannel:
    def __init__(self, g, c, epoch, blocks, bad=None):
        self.g, self.seq = g, c["seq"]
        self.bad = bad or set()
        self.ad = cb_as(c)
        self.every = cb_ev(c)
        self.c = c
        self.post = cb_post(c)
        self.pre = pre = b2b_pre(g, self.seq, self.ad, self.every, c)
        self.T = T = pre[-1]
        L = len(self.seq)
        b2, ep = c.get("b2"), c.get("ep") or 0
        if isinstance(b2, list) and len(b2) >= 3 and b2[2] == ep and 0 <= b2[1] < L:
            A, k0 = b2[0], int(b2[1])
        else:
            A, k0 = c.get("ep") or epoch, 0
        self.A, self.v0 = A, pre[k0]
        P, tE, vE = [], A, pre[k0]
        for S, E in blocks:
            if E <= A:
                continue
            S = max(S, A, tE)
            if E <= S:
                continue
            v = vE + (S - tE)
            n = v % T
            k = self.find(n)
            off, rem = n - pre[k], pre[k + 1] - n
            a, fl = S, []
            if off < 0.5:
                vf = v - off
            elif rem <= FIT_TOL:
                vf = v + rem
            else:
                a = max(S - off, tE)
                fl = self.fill(k, a, S)
                if S - (fl[-1][2] if fl else a) > CUT_MAX:
                    a, fl, vf = S, [], v
                else:
                    vf = v - off
            P.append({"a": a, "s": S, "e": E, "vf": vf, "k": k, "fl": fl})
            tE, vE = E, vf
        self.P = P
        self.As = [p["a"] for p in P]

    def find(self, n):
        pre, lo, hi = self.pre, 0, len(self.seq) - 1
        while lo < hi:
            md = (lo + hi + 1) >> 1
            if pre[md] <= n:
                lo = md
            else:
                hi = md - 1
        return lo

    def sh(self, k):
        s = self.g[self.seq[k]][4]
        return s if isinstance(s, int) and s >= 0 else -1

    def fill(self, k, a, S):
        L, pre, out, t, used = len(self.seq), self.pre, [], a, {k}
        ps, ns = self.sh((k - 1) % L), self.sh(k)
        while S - t >= FILL_MIN:
            rem, pick, best = S - t, None, 0
            J = min(FILL_BACK[2], L - 1)
            for j0, j1 in ((FILL_BACK[1], J), (FILL_BACK[0], min(FILL_BACK[1] - 1, J))):
                for j in range(j0, j1 + 1):
                    kk = (k - j) % L
                    d = pre[kk + 1] - pre[kk]
                    if kk in used or d > rem or d <= best:
                        continue
                    s = self.sh(kk)
                    if s >= 0 and (s == ps or s == ns):
                        continue
                    pick, best = kk, d
                if pick is not None:
                    break
            if pick is None:
                break
            d = pre[pick + 1] - pre[pick]
            out.append((pick, t, t + d))
            used.add(pick)
            ps = self.sh(pick)
            t += d
        return out

    def sub(self, k):
        return cb_sub(self.g, self.seq, k, self.bad)

    def item(self, k, s, e):
        i = self.sub(k)  # app.js cbIt -> cbSub
        return {"k": k, "i": i, "start": s, "end": min(s + self.g[i][2], e), "sl": e}

    def prog(self, v, t, cap):
        n = v % self.T
        k = self.find(n)
        s = t - (n - self.pre[k])
        sl = s + (self.pre[k + 1] - self.pre[k])
        return self.item(k, s, min(sl, cap))

    def at(self, t):
        """What the loop shows at t: {k,i,start,end,sl}; gp=1 inside a leftover gap
        (the program before it, with sl = gap end), fm=1 inside a scheduled block."""
        import bisect
        P = self.P
        x = bisect.bisect_right(self.As, t) - 1
        inf = float("inf")
        if x < 0:
            return self.prog(self.v0 + (t - self.A), t, P[0]["a"] if P else inf)
        p = P[x]
        if t < p["s"]:
            for f in p["fl"]:
                if f[1] <= t < f[2]:
                    return self.item(*f)
            if p["fl"]:
                r = self.item(*p["fl"][-1])
            else:
                L = len(self.seq)
                pk = (p["k"] - 1) % L
                r = self.item(pk, p["a"] - (self.pre[pk + 1] - self.pre[pk]), p["a"])
            r["sl"], r["gp"] = p["s"], 1
            # previous block end: a held program that "ended" under that block gets its ad right after it (app.js U bE)
            r["be"] = P[x - 1]["e"] if x > 0 else 0
            return r
        if t < p["e"]:
            r = self.prog(p["vf"] + (t - p["s"]), t, p["e"])
            r["fm"] = 1
            r["pE"] = p["e"]
            return r
        return self.prog(p["vf"] + (t - p["e"]), t, P[x + 1]["a"] if x + 1 < len(P) else inf)

    def shift_ep(self, t):
        """Plain-loop ep valid for the free stretch after the last block ending <= t."""
        v, e = self.v0, self.A
        for p in self.P:
            if p["e"] <= t:
                v, e = p["vf"], p["e"]
        return e - v


from build_roku_v3 import V3
from fb_roku import roku_src, fb_unplayable
from build_roku_v4 import V4


class Gen(V3, V4):
    def __init__(self, now, days):
        self.now = int(now)
        self.days = days
        self.live = load("live.json")
        # 2027-01-02 channel sunset (live.json ch "sunset", unix s; Cable After Dark 900 ends 2027-02-01 12:00 AM ET): a build at or after
        # it leaves the channel out of every Roku / Prism feed (its ch/<id>.json is deleted as stale); before it guide.json carries "sun"
        self.live["ch"] = [c for c in self.live.get("ch", []) if not (c.get("sunset") and self.now >= int(c["sunset"]))]
        self.cat = load("catalog.json")
        # show posters kept on the site itself are relative on the web ("od/posters/vh1-top20.jpg"); the Roku needs
        # a full url (8 VH1 shows had blank posters in On Demand / search / v5 rails until 2026-12-31)
        for s_ in self.cat.get("shows") or []:
            im = s_.get("img") if isinstance(s_, dict) else None
            if isinstance(im, str) and im and not re.match(r"^[a-z]+://", im) and "|" not in im[:2]:
                s_["img"] = SITE + im.lstrip("/")
        self.perks = load("perks.json", {}) or {}
        dead = load("dead.json", {}) or {}
        self.dead = set(dead.get("dead", []))
        self.g = self.cat["v"]
        # web parity (heal.js): a dead source with a live backup in mirrors.json plays the backup;
        # every other dead source is skipped (app.js S.bad -> cbSub / cbHD)
        mir = (load("mirrors.json", {}) or {}).get("m") or {}
        self.mirror_swaps = 0
        if self.dead and mir:
            g2 = list(self.g)
            for i, v in enumerate(g2):
                if v and v[0] in self.dead:
                    alt = next((u for u in (mir.get(v[0]) or []) if isinstance(u, str) and u and u != v[0] and u not in self.dead), None)
                    if alt:
                        g2[i] = [alt] + list(v[1:])
                        self.mirror_swaps += 1
            self.g = g2
        self.bad = self.dead
        self.y = {}
        for i, v in enumerate(self.g):
            self.y[v[0]] = i  # last wins, like g.forEach(y[e[0]]=t)
        self.vso = self.live.get("vso", {}) or {}
        self.epoch = self.live["epoch"]
        self.ov = self.live.get("ov", []) or []
        self.wk = self.live.get("wk", []) or []
        # wk pools may name videos by catalog index (int) to keep live.json small; resolve to vids like app.js cbWkN()
        for e in self.wk:
            for r in e.get("rot") or []:
                for k in ("pool", "pad"):
                    if r.get(k):
                        r[k] = [self.g[v][0] if isinstance(v, int) and 0 <= v < len(self.g) and self.g[v] and self.g[v][0] else v
                                for v in r[k]]
        self.zc = {}

    def _anchor(self, c):
        b2, ep = c.get("b2"), c.get("ep") or 0
        if isinstance(b2, list) and len(b2) >= 3 and b2[2] == ep:
            return b2[0]
        return c.get("ep") or self.epoch

    def dur(self, vid):
        i = self.y.get(vid)
        return self.g[i][2] if i is not None else 0

    def pre(self, seq):
        g = self.g
        p, Gs, c = [0] * len(seq), 0, 0
        for k, idx in enumerate(seq):
            d = max(1, g[idx][2] or 0)
            if k == 0:
                c = d
            elif c + d <= cbSl(c) + 5:
                p[k] = Gs + c; c += d; continue
            else:
                Gs += cbSl(c); c = d
            p[k] = Gs
        p.append(Gs + cbSl(c))
        return p

    # -------------------------------------------------------- z() block packing
    def z(self, e, t):
        r = self.zc.setdefault(e["id"], {"n": -1, "ps": 0, "pp": 0, "last": None})
        i = e["rot"][0]
        a = i.get("pad") or []
        pool = i["pool"]
        if r["n"] > t:
            r.update(n=-1, ps=0, pp=0)
        while r["n"] < t:
            o, s, c = [], 0, 0
            while c < len(pool):
                l = pool[(r["ps"] + c) % len(pool)]
                u = self.dur(l)
                if o and (len(o) >= e["per"] if e.get("per") else s + u > e["block"]):
                    break
                o.append(l); c += 1; s += u
                if s >= e["block"]:
                    break
            r["ps"] += c
            d = 0
            while s < e["block"] and a and d < len(a):
                f = a[(r["pp"] + d) % len(a)]
                o.append(f); s += self.dur(f); d += 1
            r["pp"] += d
            r["n"] += 1
            r["last"] = o
        return r["last"]

    # -------------------------------------------------------- $() weekly blocks
    def wk_expand(self, center):
        """Port of $(e): weekly blocks for ET days center-2 .. center+2."""
        groups = []
        for o in range(-2, 3):
            day = center + dt.timedelta(days=o)
            s_ms = _utc(day.year, day.month - 1, day.day)
            c = (day.weekday() + 1) % 7
            for e in self.wk:
                if e.get("dow") != c:
                    continue
                if e.get("until") and day > dt.date.fromisoformat(e["until"]):
                    continue
                ay, am, ad = (int(x) for x in e["anchor"].split("-"))
                n = round((s_ms - _utc(ay, am - 1, ad)) / 86400)
                if n < 0:
                    continue
                r = n // 7
                hh, mm = (int(x) for x in e["time"].split(":"))
                st = Y(day.year, day.month - 1, day.day, hh, mm)
                lst = []
                if e.get("live"):
                    lst.append({"ch": e["ch"], "vid": "live:" + e["live"]["channel"],
                                "ls": e["live"]["channel"], "title": e.get("title", ""),
                                "start": st, "end": st + e["live"]["dur"]})
                else:
                    rot = e["rot"]
                    d = rot[r % len(rot)]
                    f = st
                    if e.get("block"):
                        vids = self.z(e, r)
                    else:
                        vids = [d["pool"][(r // len(rot)) % len(d["pool"])]]
                    for vid in vids:
                        i = self.y.get(vid)
                        if i is None:
                            continue
                        a = f + self.g[i][2]
                        if e.get("block"):
                            a = min(a, st + e["block"])
                        if d.get("ts"):
                            title = self.g[i][1].split(" | ")[0]
                        elif d.get("sn"):  # per-item show name (prime-time night blocks)
                            sh = self.g[i][4]
                            title = self.cat["shows"][sh]["n"] if isinstance(sh, int) and 0 <= sh < len(self.cat["shows"]) else self.g[i][1].split(" | ")[0]
                        else:
                            title = d.get("title", "")
                        lst.append({"ch": e["ch"], "vid": vid, "title": title, "ep": self.g[i][1],
                                    "start": f, "end": a, "vod": True})
                        if e.get("bug") or d.get("bug"):  # per-program corner bug override (e.g. DEFY SPORTS)
                            lst[-1]["bug"] = e.get("bug") or d.get("bug")
                        f = a
                if lst:
                    groups.append({"ch": e["ch"], "day": s_ms, "st": st, "live": bool(e.get("live")),
                                   "list": lst, "fo": bool(e.get("fo"))})
        groups.sort(key=lambda x: (x["ch"], x["st"]))
        out, u, dl = [], {}, []
        for e in groups:
            key = "%s/%d" % (e["ch"], e["day"])
            n = 0 if e.get("fo") else u.get(key, 0)  # follow-on blocks place themselves after the specials
            if e["live"]:
                dl.append({"ch": e["ch"], "start": e["list"][0]["start"], "end": e["list"][0]["end"], "ov": 1})
                for x in e["list"]:
                    x["slot"] = x["start"]
            else:
                def shift(t):
                    for x in e["list"]:
                        x["start"] += t; x["end"] += t
                shift(n)
                for _ in range(8):
                    o0 = e["list"][0]["start"]; s1 = e["list"][-1]["end"]; c = 0
                    for t in self.ov + dl:
                        if t.get("ch") == e["ch"] and (not t.get("vod") or (e.get("fo") and not t.get("ticker"))):
                            en = t["end"]
                            if t["start"] < s1 and en > o0 and en - o0 > c:
                                c = en - o0
                    if not c:
                        break
                    shift(c); n += c
                u[key] = n
                for x in e["list"]:
                    x["slot"] = e["list"][0]["start"]
            for x in e["list"]:
                x["day"] = e["day"]
            out.extend(e["list"])
        out.sort(key=lambda x: (x["start"], x["slot"]))
        for e in out:
            for t in out:
                if t["ch"] == e["ch"] and t["slot"] > e["slot"] and t["slot"] < e["end"] and t["slot"] >= e["start"]:
                    e["end"] = t["slot"]
        return [x for x in out if x["end"] > x["start"]]

    def wk_all(self):
        """wk entries for every ET day in the window; each day taken from the
        $() run centred on that day (so neighbours trim it exactly as the app)."""
        start = et_date(self.now) - dt.timedelta(days=1)
        res = []
        for k in range(self.days + 3):
            day = start + dt.timedelta(days=k)
            self.zc = {}
            s_ms = _utc(day.year, day.month - 1, day.day)
            res.extend(x for x in self.wk_expand(day) if x["day"] == s_ms)
        return res

    # -------------------------------------------------------- override -> row
    def classify(self, o):
        """(kind, src, so) for an ov entry, or None when Roku cannot play it."""
        if o.get("rb") is not None:  # rb:"" ignored; rb:<id> = Rumble embed
            return None
        vid = o.get("vid", "")
        if o.get("slate"):
            return ("slate", o.get("title", ""), 0)
        if o.get("ls") or vid.startswith("live:"):
            return None  # no YouTube on live channels (Chase, 2026-12-30): never a ytlive row
        hl = o.get("hls")
        if hl:
            # app.js cbHD: a special whose files are all dead is skipped (regular programming plays)
            ok = [h for h in hl if h not in self.bad or re.search(r"\.m3u8", h, re.I)]
            if not ok:
                return None
            u = ok[0]
            kind = "hls" if re.search(r"\.m3u8(\?|$)", u, re.I) else "mp4"
            return (kind, u, o.get("so") or self.vso.get(u, 0) or 0)
        if vid.startswith("https://"):
            kind = "hls" if re.search(r"\.m3u8(\?|$)", vid, re.I) else "mp4"
            return (kind, vid, o.get("so") or self.vso.get(vid, 0) or 0)
        return None  # YouTube ids (no YouTube on live channels, Chase 2026-12-30), dm:, etc.

    def resolve(self, entries, lo, hi):
        """entries in priority order (first covering wins, like Z) ->
        sorted, non-overlapping [start,end,kind,src,title,so] rows."""
        ent = [e for e in entries if e["end"] > lo and e["start"] < hi]
        if not ent:
            return []
        b = sorted({x for e in ent for x in (e["start"], e["end"])})
        rows = []
        for a, z in zip(b, b[1:]):
            win = None
            for i, e in enumerate(ent):
                if e["start"] <= a and e["end"] >= z:
                    win = i; break
            if win is None:
                continue
            e = ent[win]
            if rows and rows[-1][6] == win and rows[-1][1] == a:
                rows[-1][1] = z
            else:
                so = e["so"] + (a - e["start"]) if e["kind"] != "slate" else 0
                rows.append([a, z, e["kind"], e["src"], e["title"], so, win])
        out = []
        for r in rows:
            meta = ent[r[6]].get("meta")
            pe = ent[r[6]].get("pe")
            ak = ent[r[6]].get("ak")
            r = r[:6]
            if meta is not None:
                r.append(meta)
                if pe is not None:
                    r.append(pe)
                    if ak is not None:
                        r.append(ak)  # index 8: break index for the ad list (Roku cbAdList), -1 = post-show
            r[0] = int(math.floor(r[0])); r[1] = int(math.ceil(r[1]))
            r[5] = round(r[5], 2) if isinstance(r[5], float) else r[5]
            out.append(r)
        return out

    # -------------------------------------------------------- build
    def logo(self, cid):
        lg = (self.live.get("logos") or {}).get(cid)
        if not lg:
            return ""
        cands = []
        if isinstance(lg, list) and len(lg) > 3 and lg[3]:
            cands.append(cid + "-d.png")
        cands.append(cid + ".png")
        for f in cands:
            if os.path.exists(os.path.join(ROOT, "logos", f)):
                return SITE + "logos/" + f + _lv(f)
        return ""

    def bug(self, c):
        # Chase 2026-12-31: Cable's corner bug shows on EVERY live channel on every device (Prism web + Roku), incl.
        # partner HLS channels that used to need bug:1. Uses the channel's own logo files (logo never changes):
        # the see-through -w bug, the colour logo for tnn/spike/playhousedisney/tvguide, else the guide logo.
        cid = c["id"]
        col = cid in ("tnn", "spike", "playhousedisney", "tvguide")
        f = cid + ".png" if col else cid + "-w.png"
        if os.path.exists(os.path.join(ROOT, "logos", f)):
            return SITE + "logos/" + f + _lv(f)
        return self.logo(cid)

    def build(self):
        os.makedirs(os.path.join(OUT, "ch"), exist_ok=True)
        os.makedirs(os.path.join(OUT, "od"), exist_ok=True)
        lo, hi = self.now - 26 * 3600, self.now + self.days * 86400
        wk = self.wk_all()
        self.v3_init()
        bb = b2b_blocks(self, min([self._anchor(c) for c in self.live["ch"] if c.get("seq")] or [lo]), hi + 86400)
        by_ch = {}
        for o in self.ov + wk:  # J(): f.ov concat $()
            by_ch.setdefault(o.get("ch"), []).append(o)
        guide, left_out, written = [], [], set()
        for c in self.live["ch"]:
            cid = c["id"]
            if c.get("radio") and not c.get("hls"):
                left_out.append((c["n"], cid, "radio")); continue
            lock = 1 if (c.get("perks") or c.get("adult")) else 0  # adult: old Roku builds (no 18+ gate) see it as members-only
            hls = [u for u in (c.get("hls") or [])]
            ent = {"id": cid, "n": c["n"], "name": c.get("name", ""), "logo": self.logo(cid), "lock": lock, "bug": self.bug(c), "bp": c.get("bugpos") if c.get("bugpos") in ("tl", "bl", "tr", "br") else "br", "bs": c.get("bugsz") or 0, "bsc": c.get("bugsc") or 0}
            if c.get("sunset"):
                ent["sun"] = int(c["sunset"])  # Prism app.js + Roku Data.brs drop it at this time
            if c.get("adult"):
                ent["adult"] = 1  # 18+ birth-year gate on Roku (Features.brs parentalOk)
            ent.update(self.v3_guide(c))
            if hls:
                ent["k"] = "web" if c.get("radio") else "hls"  # radio: k web keeps 2.1 away; 3.0 plays it (radio=1)
                if c.get("radio"):
                    ent["radio"] = 1
                    ent["freq"] = c.get("freq", "")
                chf = {"id": cid, "n": c["n"], "hls": hls, "loop": None, "ov": []}
                chf.update(self.v3_epg(c, lo, hi))
            elif c.get("seq") or cid == "movienight":
                rows_in = []
                for o in by_ch.get(cid, []):
                    k = self.classify(o)
                    if not k:
                        continue
                    rows_in.append({"start": o["start"], "end": o["end"], "kind": k[0], "src": k[1],
                                    "title": (o.get("title") or "") + ((" · " + o["ep"]) if o.get("ep") and o.get("ep") != o.get("title") and k[0] != "slate" else ""),
                                    "so": k[2], "meta": self.v3_ovmeta(o, c, k)})
                if cid == "movienight":
                    for m in self.perks.get("movienight", []) or []:
                        rows_in.append({"start": m["start"], "end": m["start"] + m["dur"], "kind": "mp4",
                                        "src": m["src"], "title": m.get("title", ""), "so": 0, "meta": [m.get("title", ""), "PREMIERE · Members-Only Movie Night", "ovv", -1]})
                ov = self.resolve(rows_in, lo, hi)
                if c.get("seq"):
                    seq = c["seq"]
                    S = B2BChannel(self.g, c, self.epoch, bb.get(cid, []), self.bad)
                    p = S.pre
                    items, st, sn = [], [], []
                    for k_, idx0 in enumerate(seq):
                        idx = S.sub(k_)  # dead source: the same stand-in the web plays (app.js cbSub)
                        v = self.g[idx]
                        so = self.vso.get(v[0], 0) if v[0].startswith("https:") else 0
                        du = v[2]
                        if idx != idx0 and isinstance(du, (int, float)):
                            du = min(du, p[k_ + 1] - p[k_])  # app.js cbIt: a stand-in never runs past its slot
                        items.append([v[0], v[1], du, so] + self.v3_item(idx, sn))
                        st.append(p[k_])
                    # back to back: the plain loop (one ep) is right after the last
                    # scheduled block in the window; before that, every loop program
                    # is written out as a row (below the ov rows, which win)
                    loop = {"items": items, "st": st, "T": p[-1], "ep": round(S.shift_ep(hi), 3)}
                    last = max([q["e"] for q in S.P if q["a"] < hi and q["e"] > lo] or [0])
                    if last:
                        seq_rows, t = [], lo
                        while t < min(hi, last) and len(seq_rows) < 6000:
                            r = S.at(t)
                            v = self.g[r["i"]]
                            src = v[0]
                            kind = "slate" if (YT_RE.match(src) or re.search(r"youtube\.com|youtu\.be", src, re.I)) else ("hls" if re.search(r"\.m3u8(\?|$)", src, re.I) else "mp4")  # never hand a live row to YouTube (2026-12-30)
                            so = self.vso.get(src, 0) if src.startswith("https:") else 0
                            # ad channels: the row runs over the unlisted ad after the program;
                            # "pe" (program end) tells the player when to switch to the ad
                            ak = cb_ak(S.ad, S.every, r["k"], c)
                            re_ = min(r["end"] + ak, r["sl"]) if ak and r["end"] < r["sl"] else r["end"]
                            if r.get("fm") and S.post and r.get("pE"):
                                # post-show break: the last post seconds of the (extended) block are the ad (pe = row start, ak -1)
                                pb = r["pE"] - S.post
                                re_ = min(re_, pb)
                                if r["sl"] >= r["pE"] - 0.01:
                                    au = c["ad"]["url"]
                                    seq_rows.append({"start": pb, "end": r["pE"], "kind": "mp4", "src": au if au.startswith("http") else SITE + au,
                                                     "title": "Up Next", "so": 0, "meta": ["Up Next", "", "slate", -1], "pe": round(pb, 2), "ak": -1})
                            if re_ - r["start"] >= 1:
                                row = {"start": r["start"], "end": re_, "kind": kind, "src": src, "title": v[1], "so": so, "meta": self.v3_rowmeta(r["i"])}
                                if re_ > r["end"]:
                                    row["pe"] = round(r["end"], 2)
                                    row["ak"] = r["k"]
                                seq_rows.append(row)
                            if r.get("gp") and r["sl"] - re_ >= 1:
                                gs = max(re_, r.get("be") or 0)
                                if S.ad and not S.post and r["end"] < (r.get("be") or 0) and r["sl"] - gs >= 1.5:
                                    # leftover gap right after a scheduled block: the unlisted ad plays from the block end
                                    # (pe = row start), then the Up Next slate to the next listed start (Live.brs ad branch)
                                    au = c["ad"]["url"]
                                    seq_rows.append({"start": gs, "end": r["sl"], "kind": "mp4", "src": au if au.startswith("http") else SITE + au,
                                                     "title": "Up Next", "so": 0, "meta": ["Up Next", "", "slate", -1], "pe": round(gs, 2), "ak": r["k"]})
                                else:
                                    seq_rows.append({"start": re_, "end": r["sl"], "kind": "slate", "src": "Up Next", "title": "Up Next", "so": 0, "meta": ["Up Next", "", "", -1]})
                            elif not r.get("gp") and r["sl"] - re_ >= 1:
                                # a stand-in shorter than its slot (dead source, cbSub): Up Next until the slot ends, as on the web (cbGap)
                                seq_rows.append({"start": re_, "end": r["sl"], "kind": "slate", "src": "Up Next", "title": "Up Next", "so": 0, "meta": ["Up Next", "", "", -1]})
                            t = max(r["sl"], t) + 0.01
                        ov = self.resolve(rows_in + seq_rows, lo, hi)
                else:  # movienight: no loop, slate between premieres
                    loop = {"items": [["", c.get("name", ""), 0, 0]], "st": [0], "T": 86400, "ep": self.epoch}
                playable = any(not YT_RE.match(i[0]) and i[0] for i in loop["items"]) or \
                    any(r[2] in ("mp4", "hls") for r in ov)
                ent["k"] = "seq" if playable else "yt"
                chf = {"id": cid, "n": c["n"], "hls": [], "loop": loop, "ov": ov}
                if c.get("seq") and cb_as(c):
                    au = c["ad"]["url"]
                    chf["ad"] = {"url": au if au.startswith("http") else SITE + au, "secs": cb_as(c)}
                    if cb_ev(c) > 1:
                        chf["ad"]["every"] = cb_ev(c)  # info only: Roku reads each slot's length from loop.st / rows
                    ab = lambda u: u if u.startswith("http") else SITE + u
                    for kk in ("pool", "seq"):
                        if c["ad"].get(kk):
                            chf["ad"][kk] = [[ab(x[0]), float(x[1])] for x in c["ad"][kk]]
                    if c["ad"].get("salt"):
                        chf["ad"]["salt"] = int(c["ad"]["salt"])
                    if cb_post(c):
                        chf["ad"]["post"] = 1
                if c.get("seq"):
                    chf["sn"] = sn
                    self.v3_soon(cid, S, lo, hi)
            else:
                ent["k"] = "web"
                ent["web"] = c.get("web") or ""
                left_out.append((c["n"], cid, "web (marked k:web)"))
                guide.append(ent)
                continue
            guide.append(ent)
            self.v3_feeds[cid] = chf
            with open(os.path.join(OUT, "ch", cid + ".json"), "w", encoding="utf-8") as f:
                json.dump(mx_feed(chf), f, separators=(",", ":"), ensure_ascii=False)
            written.add(cid + ".json")
        # Roku-only temporary channels (preview/config/roku-channels.json): first rows of the guide until "until"
        top = []
        for t in (load(os.path.join(ROOT, "preview", "config", "roku-channels.json"), {}) or {}).get("channels") or []:
            try:
                if not t.get("id") or not t.get("hls") or float(t.get("until") or 0) <= self.now or t["id"] in self.v3_feeds:
                    continue
                lg = t.get("logo") or ""
                if lg and not lg.startswith("http"):
                    lg = SITE + lg + (_lv(os.path.basename(lg)) if lg.startswith("logos/") else "")
                top.append({"id": t["id"], "n": t.get("n", 0), "name": t.get("name", ""), "logo": lg, "lock": 0, "bug": "", "bp": "br",
                            "call": t.get("call", ""), "tag": t.get("tag", ""), "g": t.get("g") or [], "hls1": 1, "k": "hls", "rokuOnly": 1})
                chf = {"id": t["id"], "n": t.get("n", 0), "hls": list(t["hls"]), "loop": None, "ov": [],
                       "epg": [list(r) for r in (t.get("epg") or []) if r[1] > self.now - 26 * 3600], "fb": [t.get("name", ""), t.get("tag", "")]}
                with open(os.path.join(OUT, "ch", t["id"] + ".json"), "w", encoding="utf-8") as f:
                    json.dump(chf, f, separators=(",", ":"), ensure_ascii=False)
                written.add(t["id"] + ".json")
            except Exception as e:
                print("roku-channels.json: skipped %r (%s)" % (t.get("id") if isinstance(t, dict) else t, e))
        for f in os.listdir(os.path.join(OUT, "ch")):
            if f not in written:
                os.remove(os.path.join(OUT, "ch", f))
        # sponsor pop-up (live.json "popup", web popup.js): Roku gets the Roku-sized PNG + the same timing settings
        pop = self.live.get("popup") or {}
        popf = None
        if pop.get("link") and (pop.get("roku_img") or pop.get("img")) and not pop.get("off"):
            pi = pop.get("roku_img") or pop.get("img")
            popf = {"img": pi if pi.startswith("http") else SITE + pi}
            for k in ("secs", "min", "max", "block", "gap", "salt", "skip_load", "start", "end"):
                if pop.get(k) is not None:
                    popf[k] = pop[k]
        if popf is None:
            popf = self.whats_new_card()
        with open(os.path.join(OUT, "guide.json"), "w", encoding="utf-8") as f:
            json.dump({"gen": self.now, "popup": popf, "alias": self.live.get("alias") or {}, "renum": self.live.get("renum") or {}, "moved": self.live.get("moved") or {}, "moved_until": self.live.get("moved_until") or 0, "ch": [{k: e[k] for k in e if e[k] not in ("", None, [], 0) or k in ("n", "id", "name", "logo", "k", "lock", "bug", "bp")} for e in top + guide]},
                      f, separators=(",", ":"), ensure_ascii=False)
        self.build_od()
        self.v3_finish(guide)
        self.v4_odx()
        return left_out

    def whats_new_card(self):
        """2026-12-30: while the sponsor pop-up is off, Roku 4.2.x shows the 'What's New' card (whats_new.json
        roku_card, drawn by scripts/whats_new_card.py) in the same lower-right pop-up slot, between roku_card.start
        and roku_card.end. Roku 4.3+ has its own full What's New pop-up and ignores nothing here (same slot rules)."""
        try:
            with open(os.path.join(ROOT, "whats_new.json"), encoding="utf-8") as f:
                wn = json.load(f)
            rc = wn.get("roku_card") or {}
            if not rc or rc.get("off"):
                return None
            ts = lambda v: int(dt.datetime.fromisoformat(v).timestamp()) if isinstance(v, str) and v else int(v or 0)
            start, end = ts(rc.get("start")), ts(rc.get("end"))
            if not end or self.now >= end:
                return None
            card = os.path.join(ROOT, "roku", "whatsnew", "card.png")
            try:
                sys.path.insert(0, os.path.join(ROOT, "scripts"))
                from whats_new_card import render
                render(wn, card)
            except ImportError:
                pass  # no Pillow here: use the committed card.png
            if not os.path.exists(card):
                return None
            import hashlib
            with open(card, "rb") as fh:
                h = hashlib.md5(fh.read()).hexdigest()[:8]
            out = {"id": "whatsnew", "img": SITE + "roku/whatsnew/card.png?v=" + h, "start": start, "end": end, "skip_load": 120}
            for k in ("secs", "min", "max", "block", "gap", "salt"):
                if rc.get(k) is not None:
                    out[k] = rc[k]
            return out
        except Exception as e:
            print("whats_new card skipped:", e, file=sys.stderr)
            return None

    def thumb(self, vid):
        if vid.startswith("http"):
            t = (self.cat.get("th") or {}).get(vid)
            if t:
                return t
            m = re.search(r"archive\.org/download/([^/]+)", vid)
            return "https://archive.org/services/img/" + m.group(1) if m else ""
        return "https://i.ytimg.com/vi/" + vid + "/mqdefault.jpg"

    def build_od(self):
        shows = self.cat["shows"]
        by = {}
        for i, v in enumerate(self.g):
            if v[4] is None or v[4] < 0:
                continue
            vid = v[0]
            if not vid or vid in self.dead or (HEVC_RE.search(vid) and not vid.endswith(".ia.mp4")):  # .ia.mp4 = archive.org H.264 derivative even when the name says x265
                continue
            if vid.startswith("https://"):
                kind = "hls" if re.search(r"\.m3u8(\?|$)", vid, re.I) else "mp4"
            else:
                continue  # no YouTube in On Demand (Chase, 2026-12-18)
            if "facebook.com/" in vid:
                if fb_unplayable(vid):
                    continue
                kind = "mp4"  # Roku plays Facebook rows via the watch Worker /fb/<id> 302 (fb_roku.py, 2026-12-28)
            if re.search(r"youtube|youtu\.be", vid, re.I) or vid.endswith("#ad"):
                continue  # "#ad" = Cable After Dark, live-only and 18+ gated, never On Demand
            by.setdefault(v[4], []).append((i, v, kind))
        index, used, written = [], set(), set()
        for sh in sorted(by, key=lambda s: shows[s]["n"].lower()):
            lst = by[sh]
            if all((v[5] or 0) > 0 for _, v, _ in lst):
                lst.sort(key=lambda x: (x[1][5], x[1][6] or 0, x[0]))
            else:
                lst.sort(key=lambda x: x[0])  # catalog (web) order
            name = shows[sh]["n"]
            base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "show"
            slug, k = base, 2
            while slug in used:
                slug = "%s-%d" % (base, k); k += 1
            used.add(slug)
            rows = [[roku_src(v[0]), kind, v[1], v[2]] for _, v, kind in lst]
            with open(os.path.join(OUT, "od", slug + ".json"), "w", encoding="utf-8") as f:
                json.dump(rows, f, separators=(",", ":"), ensure_ascii=False)
            written.add(slug + ".json")
            img = shows[sh].get("img") or self.thumb(lst[0][1][0])
            index.append({"show": name, "f": slug + ".json", "img": img or "", "n": len(rows)})
        with open(os.path.join(OUT, "od", "index.json"), "w", encoding="utf-8") as f:
            json.dump(index, f, separators=(",", ":"), ensure_ascii=False)
        written.add("index.json")
        for f in os.listdir(os.path.join(OUT, "od")):
            if f not in written:
                os.remove(os.path.join(OUT, "od", f))


def main():
    now, days = time.time(), 10
    a = sys.argv[1:]
    if "--now" in a:
        now = float(a[a.index("--now") + 1])
    if "--days" in a:
        days = int(a[a.index("--days") + 1])
    left = Gen(now, days).build()
    print("roku/v2 built; left out / web:", len(left))
    for x in left:
        print("  ", *x)


if __name__ == "__main__":
    main()
