#!/usr/bin/env python3
"""Merge the hand-edited adds.json into catalog.json (On Demand) and live.json (channel slots).

adds.json is small so it can be edited in GitHub's web editor (catalog.json is too big).
Re-running is safe: anything whose link (or slot) is already present is skipped.
Times in "air" are US Eastern. Run by .github/workflows/roku-v2.yml before build_data.py.
"""
import json, re, sys, bisect, datetime, zoneinfo
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
ET = zoneinfo.ZoneInfo("America/New_York")
SRC_OD = "ia_ondemand"

def load(p): return json.loads((ROOT / p).read_text(encoding="utf-8"))
def save(p, d): (ROOT / p).write_text(json.dumps(d, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
def slug(s): return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40]

def main():
    try:
        adds = load("adds.json")
    except Exception as e:
        # A typo in the hand-edited file must never block the rest of the rebuild.
        print(f"::warning::adds.json is not valid JSON, so nothing from it was added ({e}). Fix the file and commit again.")
        return
    cat, live = load("catalog.json"), load("live.json")
    G = cat["genres"]
    def gidx(names):
        names = names if isinstance(names, list) else [names or "Movie"]
        out = []
        for n in names:
            n = str(n).strip()
            if n not in G: G.append(n)
            out.append(G.index(n))
        return out
    src = [s[0] for s in cat["src"]].index(SRC_OD)
    have = {v[0] for v in cat["v"]}
    today = datetime.datetime.now(ET).strftime("%Y%m%d")
    n_od = n_air = 0
    errs = []

    for m in adds.get("movies", []):
        link = (m.get("link") or "").strip()
        if not link.startswith("http") or link in have: continue
        y = int(m.get("year") or 0)
        title = m.get("title") or "Untitled"
        cat["v"].append([link, f"{title} ({y})" if y else title, int(float(m.get("minutes") or 90) * 60),
                         src, -1, 0, 0, "M", y, today, gidx(m.get("genre", "Movie")), []])
        have.add(link); n_od += 1

    for s in adds.get("series", []):
        name = (s.get("name") or "").strip()
        if not name: errs.append("series with no name"); continue
        names = [x["n"] for x in cat["shows"]]
        if name in names: si = names.index(name)
        else:
            g = s.get("genre", "Drama"); g = g if isinstance(g, list) else [g]
            cat["shows"].append({"n": name, "k": src, "g": g, "y": int(s.get("year") or 0), "net": s.get("network", ""),
                                 "cast": [], "sum": s.get("summary", ""), "img": "", "tvm": 0})
            si = len(cat["shows"]) - 1
        for i, e in enumerate(s.get("episodes", []), 1):
            link = (e.get("link") or "").strip()
            if not link.startswith("http") or link in have: continue
            cat["v"].append([link, e.get("title") or f"Episode {e.get('e', i)}", int(float(e.get("minutes") or 30) * 60),
                             src, si, int(e.get("s", 1)), int(e.get("e", i)), "E", int(s.get("year") or 0), today,
                             gidx(s.get("genre", "Drama")), []])
            have.add(link); n_od += 1

    chans = {c["id"] for c in live["ch"]}
    vids = {o.get("vid") for o in live["ov"]}
    for a in adds.get("air", []):
        ch, link = a.get("channel", ""), (a.get("link") or "").strip()
        if ch not in chans: errs.append(f"air: unknown channel '{ch}'"); continue
        if not link.startswith("http"): continue
        try:
            st = datetime.datetime.strptime(f"{a['date']} {a['time']}", "%Y-%m-%d %H:%M").replace(tzinfo=ET)
        except Exception:
            errs.append(f"air: bad date/time for '{a.get('title')}' (use 2026-12-20 and 20:00)"); continue
        start = int(st.timestamp()); end = start + int(float(a.get("minutes") or 60) * 60)
        vid = f"hls:add-{ch}-{start}"
        if vid in vids: continue
        o = {"ch": ch, "vid": vid, "title": a.get("title") or "Special", "ep": a.get("episode", ""),
             "src": a.get("network", ""), "start": start, "end": end, "hls": [link], "manual": True, "nosub": True}
        if a.get("ondemand"): o["vod"] = True
        starts = [x["start"] for x in live["ov"]]
        live["ov"].insert(bisect.bisect_right(starts, start), o)
        vids.add(vid); n_air += 1

    if n_od: save("catalog.json", cat)
    if n_air: save("live.json", live)
    print(f"apply_adds: {n_od} On Demand item(s), {n_air} channel slot(s) added")
    for e in errs: print(f"::warning::adds.json: {e}")

if __name__ == "__main__":
    main()
