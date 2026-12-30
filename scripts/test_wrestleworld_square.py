#!/usr/bin/env python3
"""Offline checks for scripts/wrestleworld_square.py: paid-only rule, DLC matching, codes kept across syncs, refunds drop
the code hash, and the known-answer vector game-by-cable games/wrestleworld/tests/dlc.mjs checks in the browser crypto."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wrestleworld_square as w
import silent_oath_square as so

cfg = json.load(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "store", "wrestleworld.json"), encoding="utf-8"))
assert cfg["price_cents"] == 225 and cfg["item_name"] == "GAME by Cable \u007c WRESTLEWORLD \u2013 One More Run (DLC)"
base = {"id": "pay1", "amount_money": {"amount": 225, "currency": "USD"}, "note": "GbC WRESTLEWORLD OMR", "status": "COMPLETED",
        "card_details": {"status": "CAPTURED"}, "buyer_email_address": "A@B.co", "receipt_number": "Ab12"}
assert w.is_dlc_payment(base, cfg, {})
assert not w.is_dlc_payment(dict(base, amount_money={"amount": 150, "currency": "USD"}), cfg, {})   # a Silent Oath add-on
assert not w.is_dlc_payment(dict(base, amount_money={"amount": 1035, "currency": "USD"}), cfg, {})  # Silent Oath itself
assert not w.is_dlc_payment(dict(base, note="GbC SILENT OATH"), cfg, {})
assert w.is_dlc_payment(dict(base, note="", order_id="o1"), cfg, {"o1": {"line_items": [{"name": cfg["item_name"]}]}})
assert w.is_dlc_payment(dict(base, note="", order_id="o1"), cfg, {"o1": {"reference_id": "GBC-WW-OMR"}})
for bad in ("APPROVED", "PENDING", "FAILED", "CANCELED"): assert not so.paid(dict(base, status=bad), cfg, 225)
assert not so.paid(dict(base, card_details={"status": "AUTHORIZED"}), cfg, 225)
assert not so.paid(dict(base, refunded_money={"amount": 225}), cfg, 225)
assert so.paid(base, cfg, 225)
key = bytes(32)
c = w.make_code(key, "pay1")
assert w.valid_code_shape(c) and c.startswith("WWOMR-") and len(c) == 20, c
assert w.make_code(key, "pay1") == c and w.make_code(key, "pay2") != c
assert w.code_hash(c.lower().replace("-", " ")) == w.code_hash(c) and len(w.code_hash(c)) == 24
assert not w.valid_code_shape("WWOMR-0000-1111-OOOO")
who = lambda p: (so.norm_email(p.get("buyer_email_address")), so.norm_receipt(p.get("receipt_number")))
try:
    b1, h1, m1 = w.build_outputs(cfg, [base], who, {}, key)
    assert len(b1) == 1 and h1 == [w.code_hash(c)] and m1 == 0
    b2, h2, _ = w.build_outputs(cfg, [base], who, b1, bytes([7]) * 32)   # token rotated: the issued code is kept
    assert h2 == h1, "code changed across syncs"
    k, bid = w.derive("a@b.co", "AB12")
    assert w.unseal(k, b2[bid])["code"] == c
    b3, h3, _ = w.build_outputs(cfg, [], who, b2, key)                    # refunded -> no longer paid -> hash gone
    assert h3 == [] and b3 == {}
    _, _, m = w.build_outputs(cfg, [dict(base, buyer_email_address="")], who, {}, key); assert m == 1
    k, bid = w.derive(" Test.Buyer@Example.com ", "ab-12")
    assert bid == "8b4fbb6599647eddeb51c08b2fac4927", bid  # same vector pinned in game-by-cable games/wrestleworld/tests/dlc.mjs
    assert w.code_hash("WWOMR-TEST-2345-6789") == "d3b9dd1734e903ccc289dd90"
except ImportError:
    print("cryptography not installed; seal/unseal checks skipped")
print("wrestleworld_square tests PASS")
# sync reads the current location plus every location an older (replaced) WrestleWorld link lived on
c2 = dict(cfg, location="LNEW", sales_since="2026-12-29T11:00:00Z",
          old_links=[{"link_id": "OLD1", "location": "L4EA384DBRWAY", "since": "2026-12-29T00:00:00Z"}])
assert w.read_spots(c2) == {"LNEW": "2026-12-29T11:00:00Z", "L4EA384DBRWAY": "2026-12-29T00:00:00Z"}
assert w.read_spots(dict(cfg, old_links=[])) == {cfg["location"]: cfg["sales_since"]}
prot = w.protected_link_ids()
assert "ZCZFL4PM2QVK3MKB" in prot and "NJA3FKAU7IN5PTHJ" not in prot, "Silent Oath links must be protected"
print("wrestleworld_square multi-location + protected-link tests PASS")
# Passport Pack (extra paid pack, pre-order; Chase 2026-12-30): its own item view, its own note/reference/name, WWPSP codes, paid-only,
# never mixed up with One More Run (same $2.25 price), combined outputs, box carries the release date
pv = w.item_view(cfg, "passport")
assert pv["item_id"] == "passport" and pv["price_cents"] == 225 and pv["code_prefix"] == "WWPSP" and pv["location"] == cfg["location"]
assert pv["item_name"] == "GAME by Cable \u007c WRESTLEWORLD \u2013 Passport Pack (DLC, unlocks Feb 14, 2027)"
assert pv.get("link_id") != cfg["link_id"] and pv.get("old_links") != cfg.get("old_links") and pv.get("url") != cfg["url"], "OMR link fields leak into the pack view"
assert pv["release"] == "2027-02-14T00:00:00-05:00" and pv["redirect_url"].endswith("pack=passport")
ov = w.item_view(cfg); assert ov["item_id"] == "omr" and ov["link_id"] == cfg["link_id"]
pp = dict(base, id="pay9", note="GbC WRESTLEWORLD PSP")
items = [ov, dict(pv, link_id="TESTPSP")]
assert w.match_item(pp, items, {}) is items[1] and w.match_item(base, items, {}) is items[0]
assert w.match_item(dict(pp, note="", order_id="o2"), items, {"o2": {"reference_id": "GBC-WW-PSP"}}) is items[1]
assert w.match_item(dict(pp, note="", order_id="o2"), items, {"o2": {"line_items": [{"name": pv["item_name"]}]}}) is items[1]
assert w.match_item(dict(pp, note="GbC SILENT OATH"), items, {}) is None
for bad in ("APPROVED", "PENDING", "FAILED", "CANCELED"): assert not so.paid(dict(pp, status=bad), pv, 225)
pc = w.make_code(key, "pay9", "WWPSP", "passport")
assert w.valid_code_shape(pc, "WWPSP") and pc.startswith("WWPSP-") and not w.valid_code_shape(pc)
assert w.make_code(key, "pay1") == c, "One More Run codes must not change"
try:
    bp, hp, _ = w.build_outputs(pv, [pp], who, {}, key)
    kp, bidp = w.derive("a@b.co", "AB12")
    box = w.unseal(kp, bp[bidp]); assert box["item"] == "passport" and box["code"] == pc and box["preorder"] and box["release_label"] == "February 14, 2027"
    assert hp == [w.code_hash(pc)]
    bp2, hp2, _ = w.build_outputs(pv, [], who, bp, key); assert bp2 == {} and hp2 == []      # refunded / failed -> no code
    bo, _, _ = w.build_outputs(ov, [base], who, {}, key); assert w.unseal(kp, bo[bidp])["item"] == "omr" and "preorder" not in w.unseal(kp, bo[bidp])
except ImportError:
    print("cryptography not installed; passport seal checks skipped")
assert [v["item_id"] for v in w.all_items(dict(cfg, packs={"passport": dict(cfg["packs"]["passport"], link_id="X")}))] == ["omr", "passport"]
assert [v["item_id"] for v in w.all_items(dict(cfg, packs={"passport": {k: x for k, x in cfg["packs"]["passport"].items() if k not in ("link_id", "old_links")}}))] == ["omr"]
print("wrestleworld_square passport pre-order tests PASS")
