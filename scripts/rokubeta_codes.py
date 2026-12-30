#!/usr/bin/env python3
"""Roku Beta Project Cable+ codes -> perks.json  (2026-12-24, Chase)

Every paid Roku Beta spot gets one Cable+ code for Roku ("RBP-XXXX-XXXX", made by the cable-beta Worker, shown to the
member on the paid /roku-beta/ page), valid for the same 60 days as the spot's Cable+ account gift. The Roku app
(Perks.brs) only unlocks Cable+ with a code whose cyrb53 hash is in one of perks.json codes / codes90 / codes365 and
has no per-code end date, so:
  * each live code's hash goes in codes90 (the Roku/web 92-day list; the closest list that covers 60 days), and
    perks.json "rokubeta" {hash: until epoch ms} records which codes90 entries belong to the Roku Beta and their end date;
  * once a code's end date passes, or its spot is no longer paid, its hash is dropped from codes90 and "rokubeta".
    Roku (and web) clear a stored code whose hash is in no list the next time they load perks.json, so the code stops
    on its end date (at the next app launch after it). Codes aren't single-use: perks codes are checked offline.
Input: the JSON the cable-beta Worker returned to POST /square-sync (GitHub Action perks-square.yml saves it to
/tmp/beta.json): {"roku_codes_ok": true, "roku_codes": [{"h": "<cyrb53 hex>", "until": <ms>}, ...]} (hashes only).
Missing / broken input changes nothing. An empty list never wipes existing codes (refuses; Worker trouble looks like that).
Usage: python3 scripts/rokubeta_codes.py /tmp/beta.json [--now <epoch s>] [--perks path]
"""
import json, os, re, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HEX = re.compile(r"^[0-9a-f]{6,16}$")


def apply(cfg, codes, now_ms):
    """codes: [{h, until}] from the Worker. Edits cfg in place; returns (changed, live_count)."""
    def snap(c):
        return json.dumps([sorted(set(c.get("codes90") or [])), c.get("rokubeta") or {}], sort_keys=True)
    before = snap(cfg)
    want = {}
    for c in codes:
        h, u = str(c.get("h") or ""), int(c.get("until") or 0)
        if HEX.match(h) and u > now_ms: want[h] = max(u, want.get(h, 0))
    old = cfg.get("rokubeta") if isinstance(cfg.get("rokubeta"), dict) else {}
    other = set()  # hashes codes90 holds for other reasons (card subscriptions, sold codes): never touch those
    for k in ("subs",):
        if isinstance(cfg.get(k), dict): other |= set(cfg[k].keys())
    cur = cfg.get("codes90") or []
    lst = [h for h in cur if not (h in old and h not in other)]
    for h in sorted(want):
        if h not in lst: lst.append(h)
    want_rb = {h: want[h] for h in sorted(want)}
    changed = set(lst) != set(cur) or want_rb != old
    if changed:
        cfg["codes90"] = lst
        cfg["rokubeta"] = want_rb
    return before != snap(cfg), len(want)


def main(argv):
    if len(argv) < 2: print("usage: rokubeta_codes.py /tmp/beta.json"); return 0
    now = int(argv[argv.index("--now") + 1]) if "--now" in argv else int(time.time())
    perks = argv[argv.index("--perks") + 1] if "--perks" in argv else os.path.join(ROOT, "perks.json")
    try: j = json.load(open(argv[1]))
    except Exception as e: print("rokubeta: no Worker answer (%s); perks.json unchanged" % type(e).__name__); return 0
    if not isinstance(j, dict) or j.get("roku_codes_ok") is not True or not isinstance(j.get("roku_codes"), list):
        print("rokubeta: Worker answer has no roku_codes; perks.json unchanged"); return 0
    raw = open(perks, encoding="utf-8").read(); cfg = json.loads(raw)
    if not j["roku_codes"] and cfg.get("rokubeta"):
        print("rokubeta: Worker listed no codes but perks.json has %d; refusing to drop them" % len(cfg["rokubeta"])); return 0
    changed, n = apply(cfg, j["roku_codes"], now * 1000)
    out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
    print("rokubeta: live codes=%d changed=%s" % (n, changed))
    if out != raw:
        with open(perks, "w", encoding="utf-8") as f: f.write(out)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
