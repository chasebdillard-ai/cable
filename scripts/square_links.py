#!/usr/bin/env python3
"""Inspect and rotate Cable+ Square subscription payment links in perks.json.

Why this exists (2026-12-24):
  @Whymdd reported that Monthly ($10) and Every 3 months ($25) immediately bounced
  back to /join?done=1&sq=m|q ("Waiting for payment confirmation"), while Yearly ($65)
  opened Square's order summary form normally. In perks.json, Monthly and Quarterly
  each had 1 paid subscription; Yearly had 0. Square binds an order_id to each
  payment link — once that order is completed (or has tenders/fulfillments), opening
  the link again can redirect immediately to redirect_url without taking payment.

Usage:
  python3 scripts/square_links.py                     # diagnose only (no writes)
  python3 scripts/square_links.py --fix               # replace links whose order is used/closed
  python3 scripts/square_links.py --fix --force m,q   # replace specific plan ids regardless
"""
import json, os, re, sys, time, urllib.error, urllib.request, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERKS = os.path.join(ROOT, "perks.json")
API = "https://connect.squareup.com/v2/"
SQUARE_VERSION = "2025-10-16"


def sq(method, path, body=None):
    key = os.environ.get("SQUARE_ACCESS_TOKEN", "").strip()
    if not key:
        raise SystemExit("SQUARE_ACCESS_TOKEN is not set")
    req = urllib.request.Request(
        API + path,
        data=json.dumps(body).encode() if body is not None else None,
        method=method,
        headers={
            "Authorization": "Bearer " + key,
            "Square-Version": SQUARE_VERSION,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            txt = e.read().decode("utf-8", "replace")[:600]
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(2 + attempt * 2)
                continue
            try:
                return e.code, json.loads(txt)
            except Exception:
                return e.code, {"raw": txt}


def price_cents(price_str):
    m = re.search(r"(\d+(?:\.\d{1,2})?)", str(price_str or ""))
    if not m:
        raise ValueError("Bad price: %r" % (price_str,))
    return int(round(float(m.group(1)) * 100))


def inspect_plan(plan):
    lid = plan.get("link") or ""
    info = {
        "id": plan.get("id"),
        "price": plan.get("price"),
        "link": lid,
        "url": plan.get("url"),
        "variation": plan.get("variation"),
        "used": False,
        "reason": "",
    }
    if not lid:
        info["used"] = True
        info["reason"] = "missing link id"
        return info
    st, data = sq("GET", "online-checkout/payment-links/" + lid)
    info["link_http"] = st
    if st != 200 or not isinstance(data, dict) or not data.get("payment_link"):
        info["used"] = True
        info["reason"] = "link GET returned HTTP %s: %s" % (st, data.get("errors") or data.get("raw"))
        return info
    pl = data["payment_link"]
    co = pl.get("checkout_options") or {}
    info["order_id"] = pl.get("order_id") or ""
    info["subscription_plan_id"] = co.get("subscription_plan_id") or ""
    info["redirect_url"] = co.get("redirect_url") or ""
    info["created_at"] = pl.get("created_at") or ""
    info["long_url"] = pl.get("long_url") or ""
    info["has_description"] = bool(pl.get("description"))
    info["accepted_payment_methods"] = co.get("accepted_payment_methods")
    if info["order_id"]:
        ost, odata = sq("GET", "orders/" + info["order_id"])
        info["order_http"] = ost
        order = (odata or {}).get("order") or {}
        if ost == 200 and order:
            info["order_state"] = order.get("state") or ""
            info["tenders_count"] = len(order.get("tenders") or [])
            info["fulfillments_count"] = len(order.get("fulfillments") or [])
            info["fulfillment_states"] = [f.get("state") for f in (order.get("fulfillments") or [])]
            info["line_items"] = [
                {"name": li.get("name"), "quantity": li.get("quantity"), "base_price_money": li.get("base_price_money")}
                for li in (order.get("line_items") or [])
            ]
            done_fulfill = any(s in ("COMPLETED", "RESERVED", "PREPARED") for s in info["fulfillment_states"])
            if info["order_state"] in ("COMPLETED", "CANCELED") or info["tenders_count"] > 0 or done_fulfill:
                info["used"] = True
                info["reason"] = "order state=%s tenders=%d fulfillments=%s" % (
                    info["order_state"], info["tenders_count"], info["fulfillment_states"]
                )
        else:
            info["order_error"] = (odata or {}).get("errors") or (odata or {}).get("raw")
    return info


def create_subscription_link(plan, location, support_email):
    cents = price_cents(plan["price"])
    pid = plan["id"]
    body = {
        "idempotency_key": "cableplus-%s-%s" % (pid, uuid.uuid4().hex[:20]),
        "quick_pay": {
            "name": "Cable+ " + (plan.get("label") or pid.upper()),
            "price_money": {"amount": cents, "currency": "USD"},
            "location_id": location,
        },
        "checkout_options": {
            "subscription_plan_id": plan["variation"],
            "redirect_url": "https://watch.cable-tv.workers.dev/join?done=1&sq=" + pid,
            "ask_for_shipping_address": False,
            "allow_tipping": False,
            "enable_coupon": False,
            "enable_loyalty": False,
            "merchant_support_email": support_email,
            "accepted_payment_methods": {
                "apple_pay": True,
                "google_pay": True,
                "cash_app_pay": False,
                "afterpay_clearpay": False,
                "bank_account": False,
            },
        },
    }
    st, data = sq("POST", "online-checkout/payment-links", body)
    if st != 200 or not isinstance(data, dict) or not data.get("payment_link"):
        raise SystemExit("Failed creating link for plan %s (HTTP %s): %s" % (pid, st, json.dumps(data)))
    pl = data["payment_link"]
    return pl


def main(argv):
    do_fix = "--fix" in argv
    force_ids = set()
    if "--force" in argv:
        i = argv.index("--force")
        if i + 1 < len(argv):
            force_ids = {x.strip() for x in argv[i + 1].split(",") if x.strip()}
    raw = open(PERKS, encoding="utf-8").read()
    cfg = json.loads(raw)
    card = cfg.get("card") or {}
    location = os.environ.get("SQUARE_LOCATION_ID", "").strip() or card.get("location") or ""
    support_email = card.get("email") or "officialcable@protonmail.com"
    plans = card.get("plans") or []

    print("=== INSPECTING EXISTING SQUARE PAYMENT LINKS ===")
    changed = False
    for plan in plans:
        info = inspect_plan(plan)
        print(json.dumps(info, indent=2))
        should_replace = do_fix and (info["used"] or plan["id"] in force_ids or info.get("subscription_plan_id") != plan.get("variation"))
        if should_replace:
            old_link = plan.get("link")
            old_url = plan.get("url")
            new_pl = create_subscription_link(plan, location, support_email)
            new_id = new_pl["id"]
            new_url = new_pl["url"]
            new_order = new_pl.get("order_id") or ""
            print("REPLACED plan=%s: %s (%s) -> %s (%s) order_id=%s" % (plan["id"], old_link, old_url, new_id, new_url, new_order))
            plan["link"] = new_id
            plan["url"] = new_url
            changed = True

    # Also verify variation metadata (names/cadence/phases) if anything looks off
    var_ids = [p["variation"] for p in plans if p.get("variation")]
    if var_ids:
        vst, vdata = sq("POST", "catalog/batch-retrieve", {"object_ids": var_ids})
        print("=== SUBSCRIPTION PLAN VARIATIONS (HTTP %s) ===" % vst)
        for obj in (vdata or {}).get("objects") or []:
            vd = obj.get("subscription_plan_variation_data") or {}
            print(json.dumps({
                "id": obj.get("id"),
                "name": vd.get("name"),
                "subscription_plan_id": vd.get("subscription_plan_id"),
                "phases": vd.get("phases"),
            }))

    if changed:
        out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
        with open(PERKS, "w", encoding="utf-8") as f:
            f.write(out)
        print("UPDATED perks.json")
    else:
        print("NO CHANGES to perks.json")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
