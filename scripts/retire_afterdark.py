#!/usr/bin/env python3
"""Retire Cable After Dark (ch 900, id 'afterdark') for good (Chase, 2027-01-01).

Sunset: Mon 2027-02-01 12:00 AM ET (America/New_York, EST) = 05:00 UTC = unix 1801458000.
The channel already leaves every screen at that moment by itself (live.json ch "sunset": classic app.js cbLiveFix + 30 s
re-check, Prism app.js/plus.js via guide.json "sun", build_roku.py skips it in any build at/after the sunset, perks.js stops
offering the add-on). This script only cleans the data afterwards: the channel entry, its logos map entry and logo files,
any ov/wk entries and its epg entry. The catalog rows it played (#ad links) stay, unreferenced (removing catalog rows would
shift every other channel's indexes). Idempotent: exits 0 with no change once removed.
Run by .github/workflows/retire-afterdark.yml; then build_data.py, sync_lineup.py, build_roku.py, build_roku_v5.py.
"""
import argparse, glob, json, os, sys, time

TARGET_ID = "afterdark"
SUNSET_EPOCH = 1801458000  # Mon 2027-02-01 12:00 AM EST (UTC-05:00)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="ignore the sunset time guard")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--now", type=float, default=None, help="pretend this unix time (tests)")
    a = ap.parse_args()
    now = a.now or time.time()
    if not a.force and now < SUNSET_EPOCH:
        print(f"Not yet sunset ({int(now)} < {SUNSET_EPOCH}, Mon 2027-02-01 12:00 AM ET). Exiting cleanly.")
        return 0
    live = json.load(open("live.json", encoding="utf-8"))
    ch = [c for c in live.get("ch", []) if c.get("id") != TARGET_ID]
    ov = [o for o in live.get("ov", []) if o.get("ch") != TARGET_ID]
    wk = [w for w in live.get("wk", []) if w.get("ch") != TARGET_ID]
    logos = dict(live.get("logos") or {}); had_logo = logos.pop(TARGET_ID, None) is not None
    files = sorted(glob.glob(os.path.join("logos", TARGET_ID + ".*")) + glob.glob(os.path.join("logos", TARGET_ID + "-w.*")) + glob.glob(os.path.join("logos", TARGET_ID + "@*")))
    epg = json.load(open("epg.json", encoding="utf-8")) if os.path.exists("epg.json") else None
    in_epg = bool(epg and TARGET_ID in (epg.get("ch") or {}))
    n = (len(live.get("ch", [])) - len(ch), len(live.get("ov", [])) - len(ov), len(live.get("wk", [])) - len(wk))
    if not any(n) and not had_logo and not files and not in_epg:
        print("Cable After Dark is already retired.")
        return 0
    print(("DRY RUN: would remove" if a.dry_run else "Removing") + f" ch={n[0]} ov={n[1]} wk={n[2]} logos_map={had_logo} logo_files={files} epg={in_epg}")
    if a.dry_run:
        return 0
    live["ch"], live["ov"] = ch, ov
    if "wk" in live:
        live["wk"] = wk
    if "logos" in live:
        live["logos"] = logos
    with open("live.json", "w", encoding="utf-8") as f:
        json.dump(live, f, separators=(",", ":"), ensure_ascii=False)
    for p in files:
        os.remove(p)
    if in_epg:
        del epg["ch"][TARGET_ID]
        with open("epg.json", "w", encoding="utf-8") as f:
            json.dump(epg, f, separators=(",", ":"), ensure_ascii=False)
    print("Done. Run build_data.py, sync_lineup.py, build_roku.py and build_roku_v5.py next.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
