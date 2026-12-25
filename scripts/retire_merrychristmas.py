#!/usr/bin/env python3
"""Retire the Merry Christmas Network (ch 284, id='merrychristmas') and pull
Christmas movies/specials/episodes from all live channel rotations and future
scheduled overrides on Cable.

Scheduled for 2026-12-25 23:59:00 ET (America/New_York) = 2026-12-26T04:59:00Z
(Unix 1798261140). Idempotent: exits 0 cleanly if already retired.

NOTE: catalog.json is NOT modified, so all movies/shows/episodes stay available
in On Demand and no catalog video indices shift.
"""
import argparse
import json
import os
import re
import sys
import time

TARGET_ID = "merrychristmas"
SUNSET_EPOCH = 1798261140  # 2026-12-25T23:59:00-05:00 (2026-12-26T04:59:00Z)

# Explicit Christmas movies to pull from live rotations (keep Die Hard / Gremlins / etc.)
REMOVE_MOVIES = {
    54625,  # A Christmas Story (1983)
    55836,  # Elf (2003)
    55855,  # Home Alone 2: Lost in New York (1992)
    55859,  # How the Grinch Stole Christmas (2000)
    55945,  # The Ultimate Christmas Present (2000)
    59410,  # Home Alone (1990)
    63635,  # Black Christmas (1974)
    63644,  # Silent Night, Deadly Night (1984)
    63645,  # Silent Night, Deadly Night Part 2 (1987)
    63671,  # Christmas Evil (1980)
    64918,  # Barbie in the Nutcracker (2001)
    64943,  # Jingle All the Way (1996)
    64944,  # The Santa Clause (1994)
    64945,  # The Santa Clause 2 (2002)
    66243,  # Scrooged (1988)
    66344,  # Ernest Saves Christmas (1988)
    66394,  # It's a Wonderful Life (1946)
    71948,  # All About Christmas Eve (2012)
}

# Dedicated Christmas specials / holiday broadcast blocks / seasonal interviews
REMOVE_SPECIALS = {
    27093,  # Fox Family 25 Days of Christmas (1998)
    27095,  # Christmas Every Day (1996)
    27153,  # Adult Swim CHRISTMAS SPECIAL
    47048,  # Harry Potter Christmas Scenes Compilation
    26588,  # Mariah Carey on "Merry Christmas" Album
    26595,  # Lauren Graham 'Gilmore Girls' Christmas Special interview
    26624,  # Drew Barrymore Biden Christmas visit
}

# False-positive titles to keep in regular rotations
KEEP_IDS = {
    65143,  # Biography: Rudolph Valentino
    70165,  # Boxing PPV: David Diaz vs. Leo Santa Cruz (2006)
    70435,  # Diaz vs. Santa Cruz (2006)
    94727,  # Pop-Up Video: Everclear Santa Monica
    83175,  # Laff-a-Lympics: North Pole and Tahiti
    67043, 73513,  # The Ren & Stimpy Show: Jerry the Bellybutton Elf
    70735,  # The Life and Times of Juniper Lee: Help From My Elf
    88123,  # The Mentalist: Jolly Red Elf
    78976, 79176, 79570,  # DuckTales (Scrooge McDuck)
    66550, 66613, 66614,  # Die Hard / Die Hard with a Vengeance
    66544,  # Gremlins (1984)
    66385,  # National Lampoon's European Vacation (1985)
    66416,  # Roman Holiday (1953)
    72018,  # Home For The Holidays (2005)
    81493, 81669,  # Jackass: Santa Colonic
    94159,  # Flavor of Love: Reindeer Games
}

# Strict Christmas episode / special title matcher
STRICT_CHRISTMAS_RE = re.compile(
    r"\b(christmas|x-?mas|wishmas|exmas|eek's\s*mas|"
    r"santa\s+claus(?!\s*cruz)|santa's|loves\s+santa|spawn\s+of\s+santa|bad\s+santa|"
    r"secret\s+santa|dear\s+santa|santa\s+on\s+the\s+lam|aussie\s+santa|santa\s+baby|"
    r"year\s+without\s+a\s+santa|"
    r"rudolph(?!\s+valentino)|frosty\s+the\s+snowman|how\s+the\s+grinch|grinch|"
    r"mistletoe|jingle\s+bell|jingle\s+hells|jingle\s+ball|jingle\s+all|"
    r"yuletide|reindeer\s+games|krampus|nutcracker|silent\s+night|"
    r"holiday\s+armadillo|holiday\s+special|st\.?\s*nick|saint\s+nicholas|"
    r"little\s+drummer\s+boy|night\s+before\s+christmas|chrismukkah)\b",
    re.I,
)


def is_christmas_vid(vi, cat_v):
    if vi in KEEP_IDS:
        return False
    if vi in REMOVE_MOVIES or vi in REMOVE_SPECIALS:
        return True
    if 0 <= vi < len(cat_v):
        entry = cat_v[vi]
        if entry and entry[0] and STRICT_CHRISTMAS_RE.search(str(entry[1])):
            return True
    return False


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
    with open("catalog.json", "r", encoding="utf-8") as f:
        cat_v = json.load(f).get("v", [])

    # 1. Remove Merry Christmas Network channel itself
    ch_before = len(live.get("ch", []))
    new_ch = [c for c in live.get("ch", []) if c.get("id") != TARGET_ID]
    ch_removed = ch_before - len(new_ch)

    # 2. Remove Christmas movies/shows/episodes from all remaining channel rotations
    rot_slots_removed = 0
    rot_vids_removed = set()
    rot_chs_changed = 0
    for c in new_ch:
        seq = c.get("seq")
        if not seq:
            continue
        kept = []
        removed_here = 0
        for vi in seq:
            if is_christmas_vid(vi, cat_v):
                removed_here += 1
                rot_vids_removed.add(vi)
            else:
                kept.append(vi)
        if removed_here:
            if not kept:
                # Never leave a channel completely empty
                print(f"WARNING: skipping rotation prune on ch {c.get('n')} ({c.get('id')}) to avoid emptying it")
                continue
            rot_slots_removed += removed_here
            rot_chs_changed += 1
            if args.dry_run:
                print(f"  ch {c.get('n'):3} ({c.get('id')}): {len(seq)} -> {len(kept)} (-{removed_here})")
            if not args.dry_run:
                c["seq"] = kept

    # 3. Remove Merry Christmas Network ov specials + any future Christmas ov overrides
    ov_before = len(live.get("ov", []))
    new_ov = []
    ov_mcn = 0
    ov_xmas_future = 0
    for o in live.get("ov", []):
        if o.get("ch") == TARGET_ID:
            ov_mcn += 1
            continue
        if o.get("start", 0) >= SUNSET_EPOCH:
            hay = f"{o.get('title', '')} {o.get('ep', '')}"
            if STRICT_CHRISTMAS_RE.search(hay):
                ov_xmas_future += 1
                if args.dry_run:
                    print(f"  ov drop: ch={o.get('ch')} start={o.get('start')} | {hay}")
                continue
        new_ov.append(o)
    ov_removed = ov_before - len(new_ov)

    # 4. Clean EPG if present
    epg_removed = False
    epg = None
    if os.path.exists("epg.json"):
        with open("epg.json", "r", encoding="utf-8") as f:
            epg = json.load(f)
        if TARGET_ID in epg.get("ch", {}):
            epg_removed = True

    if ch_removed == 0 and rot_slots_removed == 0 and ov_removed == 0 and not epg_removed:
        print("Merry Christmas Network and Christmas rotation entries are already retired.")
        return 0

    print(
        f"{'DRY RUN: would remove' if args.dry_run else 'Removing'} "
        f"{ch_removed} channel(s), "
        f"{len(rot_vids_removed)} unique Christmas title(s) ({rot_slots_removed} rotation slots across {rot_chs_changed} channels), "
        f"{ov_removed} ov override(s) ({ov_mcn} {TARGET_ID}, {ov_xmas_future} future Christmas), "
        f"epg={epg_removed}."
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
