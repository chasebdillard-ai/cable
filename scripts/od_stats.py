#!/usr/bin/env python3
"""Cable On Demand viewership totals (2026-12-21, Chase).

odviews.js (in the web app) posts one tiny JSON line to the private ntfy.sh topic per On Demand view
({"k":"v"}) and per chunk of minutes watched ({"k":"m","n":minutes}). ntfy.sh keeps messages ~12 h, so this script
(run hourly by .github/workflows/od-stats.yml) pulls everything new since the last run and adds it to od-stats.json:

  {"updated": unix, "since": "<last ntfy message id>", "total": {"views":..,"mins":..},
   "items": {"<program id/url>": {"t": title, "v": views, "m": minutes, "last": unix, "dv": {"tv":n,"phone":n,...}}},
   "days": {"YYYY-MM-DD": {"v": views, "m": minutes}}}

odstats.html (private dashboard) reads od-stats.json.
"""
import json, time, urllib.request
from pathlib import Path

TOPIC = "cable-odv-3hn8w2qz6t"
OUT = Path(__file__).resolve().parent.parent / "od-stats.json"


def main():
    st = json.loads(OUT.read_text()) if OUT.exists() else {}
    st.setdefault("items", {}); st.setdefault("days", {}); st.setdefault("total", {"views": 0, "mins": 0})
    since = st.get("since") or "12h"
    url = f"https://ntfy.sh/{TOPIC}/json?poll=1&since={since}"
    req = urllib.request.Request(url, headers={"User-Agent": "cable-od-stats"})
    raw = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace")
    n = 0
    for line in raw.splitlines():
        try:
            ev = json.loads(line)
        except Exception:
            continue
        if ev.get("event") != "message":
            continue
        st["since"] = ev.get("id") or st.get("since")
        try:
            o = json.loads(ev.get("message") or "{}")
        except Exception:
            continue
        pid = str(o.get("id") or "")[:300]
        if not pid or o.get("k") not in ("v", "m"):
            continue
        t = int(ev.get("time") or time.time())
        day = time.strftime("%Y-%m-%d", time.gmtime(t - 5 * 3600))  # Eastern-ish day
        it = st["items"].setdefault(pid, {"t": "", "v": 0, "m": 0, "last": 0, "dv": {}})
        if o.get("t"):
            it["t"] = str(o["t"])[:140]
        it["last"] = max(it["last"], t)
        d = st["days"].setdefault(day, {"v": 0, "m": 0})
        if o["k"] == "v":
            it["v"] += 1; d["v"] += 1; st["total"]["views"] += 1
            dv = str(o.get("d") or "other")[:10]
            it["dv"][dv] = it["dv"].get(dv, 0) + 1
        else:
            m = max(0.0, min(600.0, float(o.get("n") or 0)))
            it["m"] = round(it["m"] + m, 1); d["m"] = round(d["m"] + m, 1)
            st["total"]["mins"] = round(st["total"]["mins"] + m, 1)
        n += 1
    st["updated"] = int(time.time())
    OUT.write_text(json.dumps(st, separators=(",", ":"), sort_keys=True))
    print(f"od-stats: {n} new events, {len(st['items'])} programs, {st['total']}")


if __name__ == "__main__":
    main()
