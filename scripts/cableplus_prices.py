#!/usr/bin/env python3
"""Set the Cable+ plan prices and Square checkout links in perks.json (2026-12-26, Chase: Cable+ price cut).

Square subscription plan variations can't change price once people subscribe to them, so a price change makes new
variations + payment links (made with the Square API, see HANDOFF.md) and this script points perks.json at them:
  - top-level "price" / "plans" (code tiers shown on web, TV and Roku)
  - card.plans[*] price, link, url, variation
  - card.extra: every old variation stays listed (same codes list) so members still billed on it stay unlocked until
    Square's scheduled SWAP_PLAN moves them to the new variation at their next billing date; the Christmas-sale
    variation's "then" (where sale buyers continue) moves to the new Monthly.
Idempotent. Usage: python3 scripts/cableplus_prices.py prices.json   (see --help for the shape)
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERKS = os.path.join(ROOT, "perks.json")
LABEL = {"m": "31 days", "q": "3 months", "y": "a year"}


def apply(cfg, new):
    """new: {"m": {"price": "$8", "link": id, "url": url, "variation": id}, "q": {...}, "y": {...}}"""
    card = cfg.setdefault("card", {})
    extra = card.setdefault("extra", [])
    known = {x.get("variation") for x in extra}
    for p in card.get("plans") or []:
        n = new.get(p["id"])
        if not n: continue
        if p.get("variation") and p["variation"] != n["variation"] and p["variation"] not in known:
            extra.append({"variation": p["variation"], "list": p["list"], "label": p["label"] + " (before 2026-12-26 price cut)",
                          "price": p["price"], "per": p["per"],
                          "note": "Old price variation: existing members are moved to the new price at their next billing date (Square SWAP_PLAN). Keep so they stay unlocked."})
            known.add(p["variation"])
        p.update({"price": n["price"], "link": n["link"], "url": n["url"], "variation": n["variation"]})
    m = new.get("m")
    for x in extra:
        if m and x.get("then") and x["variation"] != m["variation"]:
            x["then"] = m["variation"]
            x["per"] = "first month, then %s/month" % m["price"]
            x["note"] = ("2026-12-25 Christmas sale: one paid $5.50 month; scripts/perks_square.py continue_sales() moves the buyer onto "
                         "the regular Monthly (%s since the 2026-12-26 price cut) when it ends. Keep this entry so sale buyers stay unlocked." % m["price"])
    order = ["m", "q", "y"]
    if all(k in new for k in order):
        cfg["price"] = new["m"]["price"]
        cfg["plans"] = [{"price": new[k]["price"], "label": LABEL[k]} for k in order]
    sale = cfg.get("sale")
    if isinstance(sale, dict) and m: sale["was"] = m["price"]
    return cfg


def main(argv):
    if len(argv) < 2 or argv[1] in ("-h", "--help"):
        print(__doc__); return 0
    new = json.load(open(argv[1]))
    raw = open(PERKS, encoding="utf-8").read()
    cfg = apply(json.loads(raw), new)
    out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
    if out != raw:
        open(PERKS, "w", encoding="utf-8").write(out); print("perks.json updated")
    else:
        print("perks.json already up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
