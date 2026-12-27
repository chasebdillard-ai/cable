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
print("silent_oath_square tests OK")
