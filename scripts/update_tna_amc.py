#!/usr/bin/env python3
"""Pull the latest TNA iMPACT! episode from Internet Archive and schedule it on
AMC Network (ch. 702; was 41 before the 2026-12-28 renumbering) for the upcoming Thursday at 8:00 PM ET (previous week's
episode so the channel stays current), while keeping On Demand up to date.

Safe to run repeatedly:
  - Skips any Thursday slot that already has an `hls:amc-tna-*` override
    (preserving special slots like Thu Dec 24, 2026 at 6:00 PM ET).
  - Never adds duplicate URLs to catalog.json.
  - Verifies HTTP 200 on the chosen .mp4 before modifying catalog.json/live.json.
"""
from __future__ import annotations

import datetime
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ET = zoneinfo.ZoneInfo("America/New_York")
SHOW_NAME = "TNA iMPACT! (2026)"


def fetch_json(url: str, timeout: int = 20) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def head_ok(url: str) -> bool:
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=10) as resp:
            return 200 <= resp.status < 400
    except Exception:
        return False


def recent_episodes() -> list[dict]:
    today = datetime.datetime.now(ET).date()
    lo = (today - datetime.timedelta(days=45)).isoformat()
    hi = today.isoformat()
    params = urllib.parse.urlencode(
        {
            "q": f'title:("TNA Impact Wrestling") AND date:[{lo} TO {hi}] AND mediatype:(movies)',
            "fl[]": ["identifier", "title", "date"],
            "sort[]": "date desc",
            "rows": 20,
            "output": "json",
        },
        doseq=True,
    )
    docs = fetch_json(f"https://archive.org/advancedsearch.php?{params}").get("response", {}).get("docs", [])
    out: list[dict] = []
    for d in docs:
        ident = d.get("identifier", "")
        dt_str = str(d.get("date", ""))[:10]
        if not ident or len(dt_str) != 10:
            continue
        try:
            meta = fetch_json(f"https://archive.org/metadata/{ident}", timeout=15)
        except Exception:
            continue
        mp4s = [f for f in meta.get("files", []) if f.get("name", "").lower().endswith(".mp4")]
        if not mp4s:
            continue
        orig = [f for f in mp4s if f.get("source") == "original"]
        pool = sorted(orig or mp4s, key=lambda f: float(f.get("length") or 0), reverse=True)
        sf = pool[0]
        dur = round(float(sf.get("length") or 5400))
        if dur < 1800:
            continue
        dl = f"https://archive.org/download/{ident}/{urllib.parse.quote(sf['name'])}"
        out.append({"ident": ident, "date": dt_str, "dur": dur, "url": dl, "orig": sf.get("source") == "original"})
    out.sort(key=lambda x: x["date"], reverse=True)
    return out


def upcoming_thursday(now_et: datetime.datetime) -> datetime.date:
    # Target the next Thursday whose 8:00 PM ET slot is still in the future (at least 1 h away).
    days_ahead = (3 - now_et.weekday()) % 7
    cand = now_et.date() + datetime.timedelta(days=days_ahead)
    if datetime.datetime.combine(cand, datetime.time(20, 0), tzinfo=ET) <= now_et + datetime.timedelta(hours=1):
        cand += datetime.timedelta(days=7)
    return cand


def main() -> int:
    now_et = datetime.datetime.now(ET)
    eps = recent_episodes()
    if not eps:
        print("update_tna_amc: no recent Archive.org episodes found")
        return 0

    cat_path = ROOT / "catalog.json"
    live_path = ROOT / "live.json"
    cat = json.loads(cat_path.read_text(encoding="utf-8"))
    live = json.loads(live_path.read_text(encoding="utf-8"))

    # 1. Ensure any newly uploaded episodes are in On Demand (catalog.json)
    G = cat["genres"]
    g_ids = []
    for gname in ("Wrestling", "Sports"):
        if gname not in G:
            G.append(gname)
        g_ids.append(G.index(gname))
    src_idx = [s[0] for s in cat["src"]].index("ia_ondemand")
    names = [s.get("n") for s in cat["shows"]]
    if SHOW_NAME in names:
        si = names.index(SHOW_NAME)
    else:
        cat["shows"].append(
            {
                "n": SHOW_NAME,
                "k": src_idx,
                "g": ["Wrestling", "Sports"],
                "y": 2026,
                "net": "AMC",
                "cast": [],
                "sum": "Weekly episodes of TNA iMPACT! — airing Thursdays at 8 PM ET on AMC Network (Channel 702).",
                "img": "",
                "tvm": 0,
            }
        )
        si = len(cat["shows"]) - 1

    have_urls = {v[0] for v in cat["v"]}
    existing_ep_nums = [int(v[6] or 0) for v in cat["v"] if v[4] == si]
    next_ep_num = max(existing_ep_nums, default=0) + 1
    cat_added = 0
    for ep in sorted(eps, key=lambda x: x["date"]):
        if ep["url"] in have_urls or not head_ok(ep["url"]):
            continue
        dt = datetime.date.fromisoformat(ep["date"])
        cat["v"].append(
            [
                ep["url"],
                dt.strftime("%b. %-d, %Y"),
                ep["dur"],
                src_idx,
                si,
                26 + (dt.year - 2026),
                next_ep_num,
                "E",
                dt.year,
                now_et.strftime("%Y%m%d"),
                g_ids,
                [],
            ]
        )
        have_urls.add(ep["url"])
        next_ep_num += 1
        cat_added += 1

    # 2. Schedule the upcoming Thursday at 8:00 PM ET with the latest unscheduled episode
    #    (i.e. previous week's episode, staying ~1 week behind live air).
    target_thu = upcoming_thursday(now_et)
    target_vid = f"hls:amc-tna-{target_thu.isoformat()}"
    live_changed = False

    already_scheduled_thu = any(o.get("vid") == target_vid for o in live["ov"])
    used_urls = {
        o["hls"][0]
        for o in live["ov"]
        if o.get("ch") == "amc" and str(o.get("vid", "")).startswith("hls:amc-tna-") and o.get("hls")
    }

    if not already_scheduled_thu:
        # Prefer the most recent episode strictly BEFORE target_thu that hasn't aired on AMC yet
        candidates = [e for e in eps if e["date"] < target_thu.isoformat() and e["url"] not in used_urls]
        chosen = None
        for e in candidates:
            if head_ok(e["url"]):
                chosen = e
                break
        if chosen:
            st_ts = int(datetime.datetime.combine(target_thu, datetime.time(20, 0), tzinfo=ET).timestamp())
            en_ts = st_ts + chosen["dur"]
            # Safety: verify no overlap with any other AMC override
            conflict = any(
                o.get("ch") == "amc" and not (o["end"] <= st_ts or o["start"] >= en_ts)
                for o in live["ov"]
            )
            if conflict:
                print(f"update_tna_amc: skipping {target_thu} 20:00 ET due to existing AMC override overlap")
            else:
                ep_date = datetime.date.fromisoformat(chosen["date"]).strftime("%b. %-d, %Y")
                live["ov"].append(
                    {
                        "ch": "amc",
                        "vid": target_vid,
                        "title": "TNA iMPACT!",
                        "ep": ep_date,
                        "src": "AMC Network",
                        "start": st_ts,
                        "end": en_ts,
                        "hls": [chosen["url"]],
                        "nosub": True,
                        "manual": True,
                        "vod": True,
                        "yr": datetime.date.fromisoformat(chosen["date"]).year,
                        "desc": "Last week's episode of TNA iMPACT! — airing every Thursday at 8 PM ET on AMC Network (Channel 702).",
                    }
                )
                live["ov"].sort(key=lambda o: o["start"])
                live_changed = True
                print(f"update_tna_amc: scheduled {target_thu} 20:00 ET -> {ep_date} ({chosen['ident']})")
        else:
            print(f"update_tna_amc: no new unscheduled playable episode ready yet for {target_thu}")
    else:
        print(f"update_tna_amc: {target_vid} already scheduled")

    if cat_added:
        cat_path.write_text(json.dumps(cat, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        print(f"update_tna_amc: added {cat_added} episode(s) to On Demand")
    if live_changed:
        live_path.write_text(json.dumps(live, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
