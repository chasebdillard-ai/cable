#!/usr/bin/env python3
"""Build the split / slim data files the web app loads at startup (Dec 18 2026, faster startup).

Sources stay where they are and are still the files you edit:
  catalog.json  (On Demand + every library video, 10 MB)   - Roku builders, Apple TV, scripts read it whole
  live.json     (lineup + schedule)                         - cast receiver, remote, ops, Roku, `live.json?rb=` refresh
  epg.json      (guide data for the live-feed channels)     - remote, Apple TV, Roku builders

This script writes data/ (only the web app reads it):
  data/cat-meta.json      shows, people, genres, src, th, trim, built + chunk layout          (startup)
  data/cat-<k>.json       catalog.v[k*8192 ...] - only the videos live TV needs (channel seq
                          lists + any id named anywhere in live.json); 0 marks an On Demand-only
                          slot. Fixed index ranges, so a new channel's appended videos only change
                          the last chunk and TVs keep the rest cached.                         (startup)
  data/cat-od.json        the On Demand-only videos (index + entry). Fetched when On Demand,
                          Search, My DVR, Mine or an OD title is opened, or ~6 s after startup.  (lazy)
  data/cat-od0.json       (2026-12-22, faster On Demand) a small part of cat-od.json: the On Demand-only
                          videos the new On Demand main page needs before anything else (every movie in
                          search/odx.json, and per series its first videos up to 3 playable ones + its last
                          video). Same format as cat-od.json plus `bid`/`n`; the full cat-od.json still loads
                          after it and is unchanged.                                       (On Demand open)
  data/live-core.json     live.json minus fields no web code reads, with only the ov specials
                          that start before `cut` (generation day + 30 days, ov is sorted by start
                          so this is a prefix). `lid` ties it to its live-later file.           (startup)
  data/live-later.json    the rest of ov (the suffix), appended ~2.5 s after startup.         (background)
  data/epg-meta.json      epg.json minus programs + the 6 h block list [start, hash, maxEnd]   (startup+400ms)
  data/epg/<start>.json   programs whose start falls in that 6 h block, per channel, in order.
                          The app loads the blocks on air in the next 6 h first, the rest after.

Concatenating everything back gives exactly the source data (checked below on every run),
so the schedule computes identically once the background parts are in; the startup parts are
chosen so "now" through the next week already computes identically (see scripts/DATA.md).

Usage:
  python3 scripts/build_data.py           # rebuild data/ and stamp the <!--cable-data--> block in index.html
  python3 scripts/build_data.py --check   # CI: fail if data/ doesn't reproduce the sources or index.html is stale
`python3 scripts/sync_lineup.py` runs this first, so the usual "edit live.json, run sync_lineup" flow covers it.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CHUNK = 8192            # catalog videos per startup chunk (fixed index ranges)
CUT_DAYS = 30           # live-core keeps ov specials starting before generation day + this
EPG_BLOCK = 21600       # 6 h guide blocks
# Fields no web-side code reads (grepped app.js, plus.js, perks.js, popup.js, tvsearch.js, timeshift.js,
# catchup.js, guideplus.js, cableguide.js, sync.js, party.js, every other *.js, remote/, cast/, ops).
# They stay in live.json for the Roku builders / editors.
OV_STRIP = ("manual", "dstfix", "sd", "df", "rumble_page", "dur_s", "me", "early", "show", "pt")
CH_STRIP = ("sched",)


def dumps(o) -> bytes:
    return json.dumps(o, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def h8(b: bytes) -> str:
    return hashlib.md5(b).hexdigest()[:8]


def load(fn):
    return json.loads((ROOT / fn).read_text(encoding="utf-8"))


def pack(rows):
    """URL prefix table (2026-12-20, faster TV start): row[0] "https://archive.org/download/item/file.mp4" becomes
    [i, "file.mp4"] with p[i] = "https://archive.org/download/item/". Cuts the startup JSON a TV has to parse by about
    a third. app.js (cbCatCore / cbOdLoad) puts the full URL back as each chunk arrives. Rows that are 0 stay 0."""
    P, pi, out = [], {}, []
    for r in rows:
        if isinstance(r, list) and r and isinstance(r[0], str):
            u = r[0]
            cut = u.rfind("/") + 1
            if cut > 12:
                pre = u[:cut]
                if pre not in pi:
                    pi[pre] = len(P); P.append(pre)
                r = [[pi[pre], u[cut:]]] + r[1:]
        out.append(r)
    return P, out


def unpack(P, rows):
    return [[P[r[0][0]] + r[0][1]] + r[1:] if isinstance(r, list) and r and isinstance(r[0], list) else r for r in rows]


def eff_start(o) -> float:
    s = o.get("start", 0)
    m = o.get("mfp")
    return min(s, m) if isinstance(m, (int, float)) else s


# 2026-12-31 launch: the old app's page (the one with the <!--cable-data--> block) moved to classic/index.html; the site root is Prism
INDEX = "classic/index.html"


def build(now: float | None = None):
    """Return {relative path: bytes} for everything under data/ plus the index.html block."""
    cat, live, epg = load("catalog.json"), load("live.json"), load("epg.json")
    out: dict[str, bytes] = {}

    # ---------- live ----------
    ov = live.get("ov") or []
    day = int((now if now is not None else time.time()) // 86400) * 86400
    cut = day + CUT_DAYS * 86400
    k = 0
    for i, o in enumerate(ov):
        if eff_start(o) < cut:
            k = i + 1          # prefix up to the last special that starts before cut
    core_ov = [{kk: vv for kk, vv in o.items() if kk not in OV_STRIP} for o in ov[:k]]
    later_ov = [{kk: vv for kk, vv in o.items() if kk not in OV_STRIP} for o in ov[k:]]
    lid = h8(dumps(ov))
    lc = {}
    for key, val in live.items():
        if key == "ch":
            lc["ch"] = [{kk: vv for kk, vv in c.items() if kk not in CH_STRIP} for c in val]
        elif key == "ov":
            lc["ov"] = core_ov
        else:
            lc[key] = val
    lc["cut"], lc["lid"], lc["ovn"] = cut, lid, len(ov)
    out["data/live-core.json"] = dumps(lc)
    out["data/live-later.json"] = dumps({"lid": lid, "ov": later_ov})
    # 2026-12-31 Members-First Premieres for the Prism app (preview/x/mfp.js): every special with "mfp" (unix time it airs
    # early for Cable+ members), small enough to fetch on its own (Prism never loads live-core.json). Same rule as perks.js mf().
    out["data/mfp.json"] = dumps({"p": [{"ch": o.get("ch"), "s": o.get("start"), "e": o.get("end"), "m": o.get("mfp"), "t": o.get("title") or ""}
                                        for o in ov if isinstance(o.get("mfp"), (int, float)) and isinstance(o.get("start"), (int, float))
                                        and isinstance(o.get("end"), (int, float)) and o["mfp"] < o["start"]]})

    # ---------- catalog ----------
    V = cat["v"]
    idx: dict[str, int] = {}
    for i, v in enumerate(V):
        idx.setdefault(v[0], i)
    core = set()
    for c in live["ch"]:
        core.update(i for i in (c.get("seq") or []) if isinstance(i, int))
    wkv = set()
    for w in live.get("wk") or []:  # weekly blocks may name videos by catalog index
        for r in w.get("rot") or []:
            for i in (r.get("pool") or []) + (r.get("pad") or []):
                if isinstance(i, int) and 0 <= i < len(V):
                    core.add(i)
                    wkv.add(V[i][0])  # every copy of that video, like ids named as strings (y[] is last-wins)
    strs = set()

    def walk(x):
        if isinstance(x, str):
            strs.add(x)
        elif isinstance(x, list):
            for y in x:
                walk(y)
        elif isinstance(x, dict):
            for y in x.values():
                walk(y)
    walk(live)
    strs |= wkv
    # every video whose id appears anywhere in live.json (ov vids, weekly pools, ...) - all copies of that id
    for i, v in enumerate(V):
        if v[0] in strs and v[0]:
            core.add(i)
    n = len(V)
    bid = h8((ROOT / "catalog.json").read_bytes())
    chunks = []
    for c0 in range(0, n, CHUNK):
        part = [V[i] if i in core else 0 for i in range(c0, min(n, c0 + CHUNK))]
        P, part = pack(part)
        b = dumps({"k": c0 // CHUNK, "p": P, "v": part})
        out[f"data/cat-{c0 // CHUNK}.json"] = b
        chunks.append(f"data/cat-{c0 // CHUNK}.json")
    od_i = [i for i in range(n) if i not in core]
    P, odv = pack([V[i] for i in od_i])
    out["data/cat-od.json"] = dumps({"bid": bid, "n": n, "i": od_i, "p": P, "v": odv})
    meta = {kk: vv for kk, vv in cat.items() if kk != "v"}
    meta.update({"n": n, "cs": CHUNK, "nc": len(chunks), "bid": bid})
    out["data/cat-meta.json"] = dumps(meta)

    # ---------- epg ----------
    blocks: dict[int, dict] = {}
    cs = {}
    for cid, c in epg["ch"].items():
        cs[cid] = c.get("src")
        for p in c.get("p") or []:
            b0 = int(p[0] // EPG_BLOCK) * EPG_BLOCK
            blocks.setdefault(b0, {}).setdefault(cid, []).append(p)
    blist = []
    for b0 in sorted(blocks):
        # keep the source channel order inside each block
        bp = {cid: blocks[b0][cid] for cid in epg["ch"] if cid in blocks[b0]}
        b = dumps({"s": b0, "p": bp})
        out[f"data/epg/{b0}.json"] = b
        blist.append([b0, h8(b), max(p[1] for ps in bp.values() for p in ps)])
    em = {kk: vv for kk, vv in epg.items() if kk != "ch"}
    em.update({"cs": cs, "B": EPG_BLOCK, "b": blist})
    out["data/epg-meta.json"] = dumps(em)

    verify(cat, live, epg, out, chunks)
    return out, chunks


def verify(cat, live, epg, out, chunks):
    """Reassemble the split files the way app.js does and require the source data back."""
    j = lambda p: json.loads(out[p])
    # catalog
    meta = j("data/cat-meta.json")
    v = []
    for p in chunks:
        c = j(p)
        v.extend(unpack(c.get("p") or [], c["v"]))
    od = j("data/cat-od.json")
    od["v"] = unpack(od.get("p") or [], od["v"])
    assert len(v) == meta["n"] == od["n"] == len(cat["v"]), "catalog length"
    for i, e in zip(od["i"], od["v"]):
        assert v[i] == 0, f"od slot {i} not empty in core"
        v[i] = e
    assert all(e != 0 for e in v), "catalog hole left"
    rebuilt = {kk: vv for kk, vv in meta.items() if kk not in ("n", "cs", "nc", "bid")}
    rebuilt["v"] = v
    assert rebuilt == cat, "catalog does not reassemble"
    # live: ov = core + later (field-stripped); everything else equal
    lc, ll = j("data/live-core.json"), j("data/live-later.json")
    assert lc["lid"] == ll["lid"]
    strip_ov = [{k: x for k, x in o.items() if k not in OV_STRIP} for o in live.get("ov") or []]
    assert lc["ov"] + ll["ov"] == strip_ov, "ov does not reassemble"
    assert lc["ovn"] == len(strip_ov)
    assert lc["ch"] == [{k: x for k, x in c.items() if k not in CH_STRIP} for c in live["ch"]]
    for k in live:
        if k not in ("ch", "ov"):
            assert lc[k] == live[k], k
    # epg
    em = j("data/epg-meta.json")
    ch = {cid: {"src": src, "p": []} for cid, src in em["cs"].items()}
    for b0, _, _ in em["b"]:
        for cid, ps in j(f"data/epg/{b0}.json")["p"].items():
            ch[cid]["p"].extend(ps)
    e2 = {k: x for k, x in em.items() if k not in ("cs", "B", "b")}
    e2["ch"] = ch
    assert e2 == epg, "epg does not reassemble"


OK_SRC = re.compile(r"^https?:", re.I)
NOT_SRC = re.compile(r"youtube|youtu\.be", re.I)


def od0_part(out, odx_bytes):
    """data/cat-od0.json: the On Demand-only rows the new On Demand main page (beta/od.js) reads first.
    beta/od.js checks at run time that every row it needs is in (else it waits for cat-od.json as before)."""
    od = json.loads(out["data/cat-od.json"])
    pos = {i: k for k, i in enumerate(od["i"])}
    rows = unpack(od.get("p") or [], od["v"])
    need = set()
    try:
        x = json.loads(odx_bytes) if odx_bytes else {}
    except Exception:
        x = {}

    def playable(i):
        if i not in pos:
            return True     # in the startup chunks already (its row is there at startup)
        u = rows[pos[i]][0] if rows[pos[i]] else ""
        return isinstance(u, str) and bool(OK_SRC.search(u)) and not NOT_SRC.search(u) and not u.endswith("#ad")

    for s in x.get("series") or []:
        v = [i for i in s.get("v") or [] if isinstance(i, int)]
        if not v:
            continue
        need.add(v[-1])
        ok = 0
        for i in v[:40]:
            need.add(i)
            if playable(i):
                ok += 1
                if ok >= 3:
                    break
    for m in x.get("movies") or []:
        if m and isinstance(m[0], int):
            need.add(m[0])
    sel = sorted(i for i in need if i in pos)
    P, v0 = pack([rows[pos[i]] for i in sel])
    return dumps({"bid": od["bid"], "n": od["n"], "i": sel, "p": P, "v": v0})


def index_block(out, chunks) -> str:
    v = lambda p: f"{p}?v={h8(out[p])}"
    m = [f'<meta name="cable-cat" content="{v("data/cat-meta.json")}">']
    m += [f'<meta name="cable-catc" content="{v(p)}">' for p in chunks]
    m.append(f'<meta name="cable-live" content="{v("data/live-core.json")}">')
    m.append(f'<meta name="cable-livel" content="{v("data/live-later.json")}">')
    m.append(f'<meta name="cable-epg" content="{v("data/epg-meta.json")}">')
    # data-u, not content: the service worker precaches every content=/src=/href= ?v= file at install;
    # the On Demand file is only fetched when needed (then cached by the worker's ?v= rule)
    m.append(f'<meta name="cable-od" data-u="{v("data/cat-od.json")}">')
    # the small first part (cat-od0.json, ~20 KB): content= so the service worker keeps it ready
    if "data/cat-od0.json" in out:
        m.append(f'<meta name="cable-od0" content="{v("data/cat-od0.json")}">')
    pre = [v("data/live-core.json"), v("data/cat-meta.json")] + [v(p) for p in chunks]
    m += [f'<link rel="preload" href="{u}" as="fetch" crossorigin="anonymous">' for u in pre]
    return ("<!--cable-data: written by scripts/build_data.py (sync_lineup.py runs it); edit live.json / catalog.json / epg.json, never these -->\n"
            + "\n".join(m) + "\n<!--/cable-data-->")


BLOCK_RE = re.compile(r"<!--cable-data:.*?<!--/cable-data-->", re.S)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    if a.check:
        # live-core's cut moves with the day, so rebuild with the cut the committed file used
        try:
            cut = json.loads((DATA / "live-core.json").read_text(encoding="utf-8"))["cut"]
        except Exception:
            print("OUT OF SYNC: data/live-core.json missing (run python3 scripts/build_data.py)", file=sys.stderr)
            return 1
        out, chunks = build(now=cut - CUT_DAYS * 86400)
    else:
        out, chunks = build()
    # Beta On Demand / search index (search/odx.json, read only by the opt-in beta): built from catalog.json + scripts/cache
    try:
        sys.path.insert(0, str(ROOT / "scripts"))
        from build_odx import build_odx
        odx = build_odx(json.loads((ROOT / "catalog.json").read_text(encoding="utf-8")))
    except Exception as e:      # never block the lineup build on the beta index
        print("warning: build_odx failed (search/odx.json not updated):", e, file=sys.stderr)
        odx = {}
    if a.check:
        stale = [p for p, b in odx.items() if not (ROOT / p).exists() or (ROOT / p).read_bytes() != b]
        if stale:
            print("OUT OF SYNC: " + ", ".join(stale) + " is stale (run python3 scripts/build_data.py)", file=sys.stderr)
            return 1
    else:
        for p, b in odx.items():
            f = ROOT / p
            f.parent.mkdir(parents=True, exist_ok=True)
            if not f.exists() or f.read_bytes() != b:
                f.write_bytes(b)
    # On Demand first part (cat-od0.json): from the odx index this run wrote (or the one on disk if build_odx failed)
    odx_b = odx.get("search/odx.json")
    if odx_b is None and (ROOT / "search" / "odx.json").exists():
        odx_b = (ROOT / "search" / "odx.json").read_bytes()
    out["data/cat-od0.json"] = od0_part(out, odx_b)
    o0, od_full = json.loads(out["data/cat-od0.json"]), json.loads(out["data/cat-od.json"])
    fpos = {i: k for k, i in enumerate(od_full["i"])}
    full_rows = unpack(od_full.get("p") or [], od_full["v"])
    assert o0["bid"] == od_full["bid"] and o0["n"] == od_full["n"], "cat-od0 build id"
    assert all(i in fpos and full_rows[fpos[i]] == r for i, r in zip(o0["i"], unpack(o0.get("p") or [], o0["v"]))), "cat-od0 rows differ from cat-od"
    html = (ROOT / INDEX).read_text(encoding="utf-8")
    if not BLOCK_RE.search(html):
        print(INDEX + " has no <!--cable-data--> block", file=sys.stderr)
        return 1
    new_html = BLOCK_RE.sub(lambda _: index_block(out, chunks), html, count=1)
    want = set(out)
    have = {str(p.relative_to(ROOT)) for p in DATA.rglob("*.json")} if DATA.exists() else set()
    if a.check:
        bad = [p for p in sorted(want) if not (ROOT / p).exists() or (ROOT / p).read_bytes() != out[p]]
        extra = sorted(have - want)
        if bad or extra or new_html != html:
            print("OUT OF SYNC: data/ is stale (run python3 scripts/build_data.py or scripts/sync_lineup.py):", file=sys.stderr)
            for p in bad[:20]:
                print("  - changed:", p, file=sys.stderr)
            for p in extra[:20]:
                print("  - leftover:", p, file=sys.stderr)
            if new_html != html:
                print("  - " + INDEX + " cable-data block", file=sys.stderr)
            return 1
        print(f"OK: data/ reproduces catalog.json, live.json and epg.json ({len(want)} files)")
        return 0
    changed = 0
    for p, b in out.items():
        f = ROOT / p
        f.parent.mkdir(parents=True, exist_ok=True)
        if not f.exists() or f.read_bytes() != b:
            f.write_bytes(b)
            changed += 1
    for p in have - want:
        (ROOT / p).unlink()
        changed += 1
    if new_html != html:
        (ROOT / INDEX).write_text(new_html, encoding="utf-8")
    print(f"data/: {changed} file(s) written/removed of {len(want)}; {INDEX} {'stamped' if new_html != html else 'unchanged'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
