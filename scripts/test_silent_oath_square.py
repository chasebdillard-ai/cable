#!/usr/bin/env python3
"""Offline checks for scripts/silent_oath_square.py: paid-only rule and the known-answer vector the game site's
purchase page also checks (game-by-cable site/purchase/test-vector.json)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import silent_oath_square as s

cfg = {"price_cents": 1599, "payment_note": "GbC SILENT OATH", "reference_id": "GBC-SILENT-OATH", "item_name": "GAME by Cable | SILENT OATH"}
base = {"amount_money": {"amount": 1599, "currency": "USD"}, "note": "GbC SILENT OATH", "status": "COMPLETED", "card_details": {"status": "CAPTURED"}}
assert s.paid(base, cfg)
assert not s.paid(dict(base, status="APPROVED"), cfg)
assert not s.paid(dict(base, status="PENDING"), cfg)
assert not s.paid(dict(base, status="FAILED"), cfg)
assert not s.paid(dict(base, status="CANCELED"), cfg)
assert not s.paid(dict(base, card_details={"status": "AUTHORIZED"}), cfg)
assert not s.paid(dict(base, refunded_money={"amount": 1599}), cfg)
assert s.paid(dict(base, refunded_money={"amount": 500}), cfg)
assert s.is_item_payment(base, cfg, {})
assert not s.is_item_payment(dict(base, amount_money={"amount": 800, "currency": "USD"}), cfg, {})
assert not s.is_item_payment(dict(base, note="Cable+ Monthly"), cfg, {})
assert s.is_item_payment(dict(base, note="", order_id="o1"), cfg, {"o1": {"line_items": [{"name": "GAME by Cable | SILENT OATH"}]}})
k, bid = s.derive(" Test.Buyer@Example.com ", "ab-12")
assert bid == "a07fd78510e8c0f9319e36db1f1f8660", bid
try:
    box = s.seal(k, {"build": "godot-test", "files": [{"kind": "zip", "url": "https://example.invalid/a.zip"}]})
    assert box["iv"] == "cT4n585EU4wnaFTB", box
except ImportError:
    pass
import datetime
lc = {"launch": "2027-02-14T05:00:00Z"}
U = datetime.timezone.utc
assert not s.launch_passed(lc, datetime.datetime(2027, 2, 14, 4, 59, 59, tzinfo=U))
assert s.launch_passed(lc, datetime.datetime(2027, 2, 14, 5, 0, 0, tzinfo=U))
assert s.launch_passed({}, datetime.datetime(2020, 1, 1, tzinfo=U))
# Oath Keeper Pack: 48 h early access for pre-orders, codes, add-ons ($1.50)
ec = {"launch": "2027-02-14" + "T05:00:00Z", "early_access": "2027-02-12" + "T05:00:00Z"}
assert not s.launch_passed(ec, datetime.datetime(2027, 2, 12, 4, 59, 59, tzinfo=U), key="early_access")
assert s.launch_passed(ec, datetime.datetime(2027, 2, 12, 5, 0, 0, tzinfo=U), key="early_access")
assert not s.launch_passed(ec, datetime.datetime(2027, 2, 12, 5, 0, 0, tzinfo=U))
assert s.is_preorder({"created_at": "2027-01-05T10:00:00.000Z"}, ec)
assert not s.is_preorder({"created_at": "2027-02-14T05:00:01.000Z"}, ec)
sd = bytes.fromhex("00" * 32)
c0 = s.make_code(sd, "oath", 0)
assert c0.startswith("OATH-") and len(c0) == 19, c0
assert s.code_for(None, "oath", "x") is None
assert s.code_for(sd, "oath", "pay1") == s.code_for(sd, "oath", "pay1")
assert s.code_hash("oath-" + c0[5:].lower()) == s.code_hash(c0)
ac = dict(cfg, addon_price_cents=150, addon_item_prefix="GAME by Cable | SILENT OATH \u2013 ", addons=[{"id": "noir", "name": "Noir Mode"}, {"id": "soundtrack", "name": "Soundtrack"}])
ap = {"amount_money": {"amount": 150, "currency": "USD"}, "status": "COMPLETED", "card_details": {"status": "CAPTURED"}, "order_id": "o2"}
assert s.addon_of(ap, ac, {"o2": {"line_items": [{"name": "GAME by Cable | SILENT OATH \u2013 Noir Mode"}]}})["id"] == "noir"
assert s.addon_of(ap, ac, {"o2": {"reference_id": "GBC-SO-ADDON-SOUNDTRACK"}})["id"] == "soundtrack"
assert s.addon_of(dict(ap, amount_money={"amount": 100, "currency": "USD"}), ac, {"o2": {"reference_id": "GBC-SO-ADDON-NOIR"}}) is None
assert s.paid(ap, ac, 150) and not s.paid(dict(ap, refunded_money={"amount": 150}), ac, 150)
assert not s.paid(dict(ap, status="APPROVED"), ac, 150)
e = s.addon_entry(ac, {"id": "noir", "name": "Noir Mode"}, {"id": "p9"}, "AB12", sd)
assert e["code"].startswith("NOIR-"), e
e = s.addon_entry(ac, {"id": "soundtrack", "name": "Soundtrack"}, {"id": "p9"}, "AB12", sd)
assert e.get("files_pending"), e
# 2026-12-27 7:39 PM ET price change $15.99 -> $10.35: both count, refunds judged against the payment's own amount
nc = dict(cfg, price_cents=1035, accepted_price_cents=[1035, 1599])
np = dict(base, amount_money={"amount": 1035, "currency": "USD"})
assert s.is_item_payment(np, nc, {}) and s.is_item_payment(base, nc, {})
assert s.paid(np, nc) and s.paid(base, nc)
assert not s.paid(dict(np, refunded_money={"amount": 1035}), nc)
assert not s.paid(dict(base, refunded_money={"amount": 1599}), nc)
assert s.paid(dict(base, refunded_money={"amount": 1035}), nc)
assert not s.is_item_payment(dict(base, amount_money={"amount": 999, "currency": "USD"}), nc, {})
print("silent_oath_square tests OK")
