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

    # ---------- catalog ----------
    V = cat["v"]
    idx: dict[str, int] = {}
    for i, v in enumerate(V):
        idx.setdefault(v[0], i)
    core = set()
    for c in live["ch"]:
        core.update(i for i in (c.get("seq") or []) if isinstance(i, int))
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
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    if not BLOCK_RE.search(html):
        print("index.html has no <!--cable-data--> block", file=sys.stderr)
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
                print("  - index.html cable-data block", file=sys.stderr)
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
        (ROOT / "index.html").write_text(new_html, encoding="utf-8")
    print(f"data/: {changed} file(s) written/removed of {len(want)}; index.html {'stamped' if new_html != html else 'unchanged'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
