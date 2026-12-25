#!/usr/bin/env python3
"""Retire the Merry Christmas Network (ch 284, id='merrychristmas') from Cable.

Scheduled for 2026-12-25 23:59:00 ET (America/New_York) = 2026-12-26T04:59:00Z
(Unix 1798261140). Idempotent: exits 0 cleanly if already removed.
"""
import argparse
import json
import os
import sys
import time

TARGET_ID = "merrychristmas"
SUNSET_EPOCH = 1798261140  # 2026-12-25T23:59:00-05:00 (2026-12-26T04:59:00Z)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="Ignore sunset timestamp guard")
    ap.add_argument("--dry-run", action="store_true", help="Report changes without writing")
    args = ap.parse_args()

    now = int(time.time())
    if not args.force and now < SUNSET_EPOCH:
        print(f"Not yet sunset ({now} < {SUNSET_EPOCH}, 2026-12-25 23:59 ET). Exiting cleanly.")
        return 0

    with open("live.json", "r", encoding="utf-8") as f:
        live = json.load(f)

    ch_before = len(live.get("ch", []))
    ov_before = len(live.get("ov", []))
    new_ch = [c for c in live.get("ch", []) if c.get("id") != TARGET_ID]
    new_ov = [o for o in live.get("ov", []) if o.get("ch") != TARGET_ID]

    ch_removed = ch_before - len(new_ch)
    ov_removed = ov_before - len(new_ov)

    epg_removed = False
    epg = None
    if os.path.exists("epg.json"):
        with open("epg.json", "r", encoding="utf-8") as f:
            epg = json.load(f)
        if TARGET_ID in epg.get("ch", {}):
            epg_removed = True

    if ch_removed == 0 and ov_removed == 0 and not epg_removed:
        print(f"{TARGET_ID} is already removed from live.json and epg.json.")
        return 0

    print(
        f"{'DRY RUN: would remove' if args.dry_run else 'Removing'} "
        f"{ch_removed} channel(s), {ov_removed} ov special(s), epg={epg_removed} for '{TARGET_ID}'."
    )

    if args.dry_run:
        return 0

    live["ch"] = new_ch
    live["ov"] = new_ov
    with open("live.json", "w", encoding="utf-8") as f:
        json.dump(live, f, separators=(",", ":"), ensure_ascii=False)

    if epg_removed and epg is not None:
        del epg["ch"][TARGET_ID]
        with open("epg.json", "w", encoding="utf-8") as f:
            json.dump(epg, f, separators=(",", ":"), ensure_ascii=False)

    print("Done. Run build_data.py, sync_lineup.py, and build_roku.py next.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
