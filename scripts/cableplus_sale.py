#!/usr/bin/env python3
"""Cable+ time-boxed sale on one card plan (2027-01-01, Chase: "2027 Happy New Year Weekend Sale", Yearly $40 instead of $55
from Fri 2027-01-01 ~9:30 PM ET until Mon 2027-01-04 12:01 AM ET = 2027-01-04T05:01:00Z = unix 1799038860).

What it does (idempotent; fixed Square idempotency keys, so a re-run never makes a second variation or link):
  1. Square catalog: a new SUBSCRIPTION_PLAN_VARIATION on the Cable+ plan with ONE paid ANNUAL phase of $40 (periods 1).
     Square checkout links only honour one paid phase (Christmas-sale lesson: a $5.50 -> $10 two-phase plan kept billing
     $5.50), so the renewal is done the same way as the Christmas sale: card.extra[].then = the regular Yearly variation and
     scripts/perks_square.py continue_sales() creates the regular $55/yr subscription on the buyer's card on file, starting
     the day the $40 year ends (it runs in that year's last 7 days; skipped if the sale subscription was cancelled).
  2. Square payment link (quick_pay subscription link, card / Apple Pay / Google Pay) for that variation.
  3. perks.json: card.promo (what web / classic / Prism / TV QR page show until "ends", checked on every render, so every
     device flips back by itself without a push) + card.extra entry (so $40 buyers unlock 1 year via codes365).
After "ends", perks_square.py cleanup_promo() drops card.promo (keep_link: the link is not deleted, because a Square
subscription link's order is the subscription's order template; the link is no longer shown anywhere).

Usage (GitHub Action cableplus-sale.yml, needs SQUARE_ACCESS_TOKEN with ITEMS_WRITE + ORDERS_WRITE/PAYMENTS_WRITE):
  python3 scripts/cableplus_sale.py create      # Square objects -> /tmp/cableplus_sale.json, then writes perks.json
  python3 scripts/cableplus_sale.py write FILE  # only (re)write perks.json from a saved result (used by the push retry loop)
  python3 scripts/cableplus_sale.py inspect     # print the regular Yearly + sale variations and the link (no writes)
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from square_links import sq  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERKS = os.path.join(ROOT, "perks.json")

SALE = {
    "key": "nysale-2027",
    "plan": "y",
    "cents": 4000,
    "price": "$40",
    "per": "first year",
    "label": "2027 Happy New Year Weekend Sale",
    "emoji": "\U0001F389",
    "unit": "/yr",
    "renews": "then $55/yr",
    "ends": "2027-01-04T05:01:00Z",
    "ends_ts": 1799038860,
    "ends_txt": "ends Sun 11:59 PM ET",
    "var_name": "Yearly (2027 Happy New Year Weekend Sale, $40 first year)",
    "link_name": "Cable+ Yearly - 2027 Happy New Year Weekend Sale ($40 first year)",
}
CHRISTMAS_VAR = "CWXH3SO2X7OUSL3N2DRJNUT2"  # proven one-phase sale variation: template for the phase shape


def obj(oid):
    st, j = sq("GET", "catalog/object/" + oid)
    if st != 200: raise SystemExit("catalog GET %s -> HTTP %s %s" % (oid, st, json.dumps(j)[:400]))
    return j["object"]


def yearly_plan(cfg):
    for p in cfg["card"]["plans"]:
        if p["id"] == SALE["plan"]: return p
    raise SystemExit("no yearly plan in perks.json")


def create(cfg):
    card = cfg["card"]
    reg = obj(yearly_plan(cfg)["variation"])
    rd = reg["subscription_plan_variation_data"]
    print("regular yearly variation:", json.dumps(rd)[:600])
    try:
        xm = obj(CHRISTMAS_VAR)["subscription_plan_variation_data"]
        print("christmas variation:", json.dumps(xm)[:600])
        ph = dict(xm["phases"][-1])
    except SystemExit as e:
        print("::warning::christmas variation not readable (%s); using the regular yearly phase" % e)
        ph = dict(rd["phases"][-1])
    ph.pop("uid", None)
    ph["cadence"] = rd["phases"][-1].get("cadence") or "ANNUAL"
    ph["periods"] = 1
    ph["ordinal"] = 0
    pr = ph.get("pricing") or {}
    if pr:
        pr = dict(pr); pr["type"] = "STATIC"; pr["price_money"] = {"amount": SALE["cents"], "currency": "USD"}
        pr.pop("price", None); pr.pop("discount_ids", None); ph["pricing"] = pr
    if "recurring_price_money" in ph or not pr:
        ph["recurring_price_money"] = {"amount": SALE["cents"], "currency": "USD"}
    body = {"idempotency_key": "cableplus-%s-var" % SALE["key"], "object": {
        "type": "SUBSCRIPTION_PLAN_VARIATION", "id": "#cpsale",
        "subscription_plan_variation_data": {"name": SALE["var_name"], "phases": [ph],
                                             "subscription_plan_id": rd.get("subscription_plan_id") or card["plan"]}}}
    st, j = sq("POST", "catalog/object", body)
    if st != 200: raise SystemExit("variation upsert HTTP %s: %s" % (st, json.dumps(j)[:800]))
    var = j["catalog_object"]["id"]
    print("sale variation:", var, json.dumps(j["catalog_object"]["subscription_plan_variation_data"])[:500])
    lbody = {"idempotency_key": "cableplus-%s-link" % SALE["key"],
             "quick_pay": {"name": SALE["link_name"], "price_money": {"amount": SALE["cents"], "currency": "USD"}, "location_id": card["location"]},
             "checkout_options": {"subscription_plan_id": var, "redirect_url": "https://watch.cable-tv.workers.dev/join?done=1&sq=" + SALE["plan"],
                                  "ask_for_shipping_address": False, "allow_tipping": False, "enable_coupon": False, "enable_loyalty": False,
                                  "merchant_support_email": card.get("email") or "officialcable@protonmail.com",
                                  "accepted_payment_methods": {"apple_pay": True, "google_pay": True, "cash_app_pay": False,
                                                               "afterpay_clearpay": False, "bank_account": False}}}
    st, j = sq("POST", "online-checkout/payment-links", lbody)
    if st != 200 or not j.get("payment_link"): raise SystemExit("payment link HTTP %s: %s" % (st, json.dumps(j)[:800]))
    pl = j["payment_link"]
    ost, oj = sq("GET", "orders/" + pl["order_id"])
    amt = [((li.get("base_price_money") or {}).get("amount")) for li in ((oj.get("order") or {}).get("line_items") or [])]
    print("link:", pl["id"], pl.get("url"), "order line amounts:", amt)
    if amt and amt[0] != SALE["cents"]: raise SystemExit("link order amount %s != %s" % (amt, SALE["cents"]))
    return {"variation": var, "link": pl["id"], "url": pl["url"], "then": yearly_plan(cfg)["variation"]}


def write(cfg, res):
    card = cfg["card"]
    reg = yearly_plan(cfg)
    card["promo"] = {"plan": SALE["plan"], "price": SALE["price"], "per": SALE["per"], "was": reg["price"], "unit": SALE["unit"],
                     "label": SALE["label"], "emoji": SALE["emoji"], "renews": SALE["renews"],
                     "tag": "%s%s, was %s" % (SALE["price"], SALE["unit"], reg["price"]),
                     "ends": SALE["ends"], "ends_ts": SALE["ends_ts"], "ends_txt": SALE["ends_txt"], "keep_link": True,
                     "url": res["url"], "link": res["link"], "variation": res["variation"]}
    extra = card.setdefault("extra", [])
    if not any(x.get("variation") == res["variation"] for x in extra):
        extra.insert(0, {"variation": res["variation"], "list": "codes365", "label": "Yearly (2027 Happy New Year Weekend Sale)",
                         "price": SALE["price"], "per": "first year, then %s/year" % reg["price"], "then": res["then"],
                         "note": "2027-01-01..04 sale: one paid $40 ANNUAL phase; scripts/perks_square.py continue_sales() starts the "
                                 "regular Yearly on the buyer's card when the $40 year ends. Keep this entry so sale buyers stay unlocked."})
    return cfg


def save(cfg, raw):
    out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
    if out != raw:
        open(PERKS, "w", encoding="utf-8").write(out); print("perks.json updated")
    else:
        print("perks.json already up to date")


def main(a):
    raw = open(PERKS, encoding="utf-8").read(); cfg = json.loads(raw)
    mode = a[1] if len(a) > 1 else "inspect"
    if mode == "inspect":
        print(json.dumps(obj(yearly_plan(cfg)["variation"]), indent=1)[:1500])
        pr = cfg["card"].get("promo")
        if pr: print(json.dumps(obj(pr["variation"]), indent=1)[:1500]); print(json.dumps(sq("GET", "online-checkout/payment-links/" + pr["link"])[1])[:1200])
        return 0
    if mode == "create":
        res = create(cfg)
        json.dump(res, open("/tmp/cableplus_sale.json", "w"))
    elif mode == "write":
        res = json.load(open(a[2]))
    else:
        print(__doc__); return 2
    save(write(cfg, res), raw)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
