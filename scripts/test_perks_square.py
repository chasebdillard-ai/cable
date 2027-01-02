#!/usr/bin/env python3
"""Unit tests for scripts/perks_square.py (Square card subscriptions -> perks.json). Run: python3 scripts/test_perks_square.py"""
import json, os, sys, unittest, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perks_square as ps

DAY = 86400
NOW = int(datetime.datetime(2027, 1, 10, 12, tzinfo=datetime.timezone.utc).timestamp())
VARS = {"V_M": "codes", "V_Q": "codes90", "V_Y": "codes365"}


def d(off):  # date string `off` days from NOW
    return (datetime.datetime.fromtimestamp(NOW, datetime.timezone.utc) + datetime.timedelta(days=off)).strftime("%Y-%m-%d")


def sub(status="ACTIVE", var="V_M", cust="C1", start=-10, ct=20, **kw):
    s = {"id": "S1", "status": status, "plan_variation_id": var, "customer_id": cust, "start_date": d(start), "_paid": True}
    if ct is not None: s["charged_through_date"] = d(ct)
    s.update(kw); return s


class T(unittest.TestCase):
    def test_hash_matches_existing_scheme(self):
        import perks_codes
        self.assertEqual(ps.code_hash("CPS-ABCD-EFGH-JKLM"), perks_codes.h("cps abcd efgh jklm"))

    def test_codes_are_valid_and_normalised(self):
        c = ps.email_code("  Fan@Example.COM ")
        self.assertEqual(c, ps.email_code("fan@example.com"))
        self.assertRegex(c, r"^CPS-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$")
        self.assertEqual(ps.phone_code("+1 (317) 555-0100"), ps.phone_code("3175550100"))
        self.assertNotEqual(ps.email_code("a@b.co"), ps.phone_code("3175550100"))
        self.assertEqual(ps.email_code("not-an-email"), "")
        self.assertEqual(ps.phone_code("12345"), "")

    def test_known_vectors_match_js(self):
        # pinned so perks.js / join.html (WebCrypto) and this script never drift apart
        self.assertEqual(ps.email_code("fan@example.com"), ps._code_from("cable-perks-email:fan@example.com"))
        self.assertEqual(ps.phone_code("13175550100"), ps._code_from("cable-perks-phone:3175550100"))

    def test_active_window(self):
        u = ps.access_until(sub(), NOW)
        self.assertGreater(u, NOW + 19 * DAY); self.assertLessEqual(u, NOW + 21 * DAY)  # paid period only, no grace
        self.assertEqual(ps.access_until(sub(ct=None, start=0), NOW), 0)  # nothing paid yet: off

    def test_scheduled_cancel_no_grace(self):
        u = ps.access_until(sub(canceled_date=d(20)), NOW)
        self.assertLessEqual(u, ps._day(d(20))); self.assertGreater(u, NOW + 18 * DAY)

    def test_off_states(self):
        for st in ["PENDING", "PAUSED", "CANCELED", "DEACTIVATED", None]:
            self.assertEqual(ps.access_until(sub(st), NOW), 0, st)
        self.assertEqual(ps.access_until(sub(ct=-5), NOW), 0)  # long expired even if status lags
        self.assertEqual(ps.access_until("x", NOW), 0)

    # ---- 2026-12-27 (Chase): never unlock a failed or unpaid payment
    def test_unpaid_invoice_is_off(self):
        for st in ["UNPAID", "FAILED", "CANCELED", "PAYMENT_PENDING", "PARTIALLY_PAID", "REFUNDED", "NONE"]:
            self.assertEqual(ps.access_until(sub(_paid=False, _inv=st, ct=90), NOW), 0, st)
        s = sub(ct=90); s.pop("_paid")
        self.assertEqual(ps.access_until(s, NOW), 0)  # not checked = not unlocked

    def test_annotate_uses_newest_issued_invoice(self):
        inv = {"I1": {"status": "PAID", "created_at": "2026-09-24T10:00:00Z"},
               "I2": {"status": "UNPAID", "created_at": "2026-12-24T10:00:00Z"},
               "I3": {"status": "SCHEDULED", "created_at": "2026-12-26T10:00:00Z"}}
        call = lambda m, p, b=None: (200, {"invoice": inv[p.split("/")[1]]})
        a = {"id": "A", "status": "ACTIVE", "invoice_ids": ["I3", "I2", "I1"]}
        b = {"id": "B", "status": "ACTIVE", "invoice_ids": ["I1"]}
        c = {"id": "C", "status": "ACTIVE"}
        ps.annotate_invoices([a, b, c], call=call)
        self.assertEqual((a["_paid"], a["_inv"]), (False, "UNPAID"))
        self.assertEqual((b["_paid"], b["_inv"]), (True, "PAID"))
        self.assertEqual((c["_paid"], c["_inv"]), (False, "NONE"))
        with self.assertRaises(SystemExit):
            ps.annotate_invoices([{"status": "ACTIVE", "invoice_ids": ["X"]}], call=lambda m, p, b=None: (403, {}))
        out = ps.compute([dict(sub(), **{"_paid": a["_paid"]}), dict(sub(cust="C2"), **{"_paid": b["_paid"]})],
                         {"C1": {"email_address": "u@b.co"}, "C2": {"email_address": "p@b.co"}}, VARS, NOW)
        self.assertEqual(list(out), [ps.code_hash(ps.email_code("p@b.co"))])
        rep = ps.unpaid_report([dict(sub(), _paid=False, _inv="UNPAID")], {"C1": {"email_address": "u@b.co"}}, VARS)
        self.assertEqual(rep, [("codes", "UNPAID", [ps.code_hash(ps.email_code("u@b.co"))])])

    def test_compute_maps_plans_and_codes(self):
        subs = [sub(), sub(var="V_Y", cust="C2"), sub(var="OTHER", cust="C3"), sub("CANCELED", cust="C4")]
        cust = {"C1": {"email_address": "a@b.co", "phone_number": "+13175550100"}, "C2": {"email_address": "y@b.co"},
                "C3": {"email_address": "o@b.co"}, "C4": {"email_address": "c@b.co"}}
        out = ps.compute(subs, cust, VARS, NOW)
        self.assertEqual(out[ps.code_hash(ps.email_code("a@b.co"))][1], "codes")
        self.assertIn(ps.code_hash(ps.phone_code("3175550100")), out)
        self.assertEqual(out[ps.code_hash(ps.email_code("y@b.co"))][1], "codes365")
        self.assertNotIn(ps.code_hash(ps.email_code("o@b.co")), out)
        self.assertNotIn(ps.code_hash(ps.email_code("c@b.co")), out)
        self.assertEqual(len(out), 3)

    def test_apply_keeps_manual_codes_and_drops_ended(self):
        cfg = {"codes": ["manual1", "oldsub"], "codes90": [], "codes365": [], "subs": {"oldsub": 1}, "card": {}}
        h = ps.code_hash(ps.email_code("a@b.co"))
        self.assertTrue(ps.apply(cfg, {h: (NOW * 1000 + 5, "codes")}, NOW))
        self.assertEqual(cfg["codes"], ["manual1", h]); self.assertEqual(cfg["subs"], {h: NOW * 1000 + 5})
        self.assertTrue(cfg["card"]["ok"].endswith("Z"))
        ok = cfg["card"]["ok"]
        self.assertFalse(ps.apply(cfg, {h: (NOW * 1000 + 5, "codes")}, NOW + 60))
        self.assertEqual(cfg["card"]["ok"], ok)  # heartbeat only re-stamped after 20 h
        ps.apply(cfg, {h: (NOW * 1000 + 5, "codes")}, NOW + 21 * 3600)
        self.assertNotEqual(cfg["card"]["ok"], ok)

    def test_perks_json_plans_configured(self):
        cfg = json.load(open(ps.PERKS, encoding="utf-8"))
        pl = cfg["card"]["plans"]
        self.assertEqual([p["list"] for p in pl], ["codes", "codes90", "codes365"])
        for p in pl:
            self.assertTrue(p["variation"] and p["url"].startswith("https://square.link/"), p)
        self.assertTrue(cfg["card"].get("location"))

    def test_no_ping_pong_with_rokubeta_codes(self):
        import rokubeta_codes as rb
        sub_h = ps.code_hash(ps.email_code("sub@example.com"))
        rb_h = "deadbeef01"
        ok_ts = datetime.datetime.fromtimestamp(NOW - 60, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        until_ms = NOW * 1000 + 30 * DAY * 1000
        cfg = {
            "codes": [],
            "codes90": [sub_h, rb_h],
            "codes365": [],
            "subs": {sub_h: until_ms},
            "rokubeta": {rb_h: until_ms},
            "card": {"ok": ok_ts},
        }
        order = list(cfg["codes90"])
        self.assertFalse(ps.apply(cfg, {sub_h: (until_ms, "codes90")}, NOW))
        self.assertEqual(cfg["codes90"], order)
        self.assertEqual(cfg["card"]["ok"], ok_ts)
        changed, live = rb.apply(cfg, [{"h": rb_h, "until": until_ms}], NOW * 1000)
        self.assertFalse(changed)
        self.assertEqual(live, 1)
        self.assertEqual(cfg["codes90"], order)

    def test_send_welcome_emails_idempotent_and_hash_only(self):
        from unittest import mock
        cfg = {"mail_sent": []}
        subs = [sub(var="V_M", cust="C1")]
        cust = {"C1": {"email_address": "buyer@example.com"}}
        plans = [{"variation": "V_M", "label": "Monthly", "price": "$10", "per": "month"}]
        sent_calls = []

        def fake_send(api_key, mail_from, to_addrs, subject, html, text, reply_to="", idempotency_key=""):
            sent_calls.append((to_addrs, subject, text, idempotency_key))
            return True, "msg_123"

        with mock.patch.object(ps, "send_resend", side_effect=fake_send):
            # Missing creds: no emails sent, nothing added
            self.assertEqual(ps.send_welcome_emails(cfg, subs, cust, plans, NOW, "", ""), (0, 0))
            self.assertEqual(sent_calls, [])
            # First run with creds: sends once, stores opaque hash only (no raw email)
            self.assertEqual(ps.send_welcome_emails(cfg, subs, cust, plans, NOW, "re_test", "Cable <hi@example.com>"), (1, 0))
            self.assertEqual(len(sent_calls), 1)
            self.assertIn(ps.email_code("buyer@example.com"), sent_calls[0][2])
            self.assertNotIn("buyer@example.com", json.dumps(cfg["mail_sent"]))
            self.assertEqual(cfg["mail_sent"], [ps.code_hash(ps.email_code("buyer@example.com"))])
            # Second run: already welcomed -> skipped
            self.assertEqual(ps.send_welcome_emails(cfg, subs, cust, plans, NOW + 300, "re_test", "Cable <hi@example.com>"), (0, 0))
            self.assertEqual(len(sent_calls), 1)

    # ---- 2026-12-25 Christmas sale: card.promo cleanup + card.extra continuation
    def test_cleanup_promo_waits_then_deletes(self):
        calls = []
        fake = lambda m, path, body=None: (calls.append((m, path)) or (200, {}))
        end = int(datetime.datetime(2026, 12, 26, 5, tzinfo=datetime.timezone.utc).timestamp())
        cfg = {"card": {"promo": {"ends": "2026-12-26T05:00:00Z", "link": "L1"}, "plans": []}}
        self.assertFalse(ps.cleanup_promo(cfg, end - 60, call=fake)); self.assertIn("promo", cfg["card"]); self.assertEqual(calls, [])
        self.assertTrue(ps.cleanup_promo(cfg, end + 1, call=fake)); self.assertNotIn("promo", cfg["card"])
        self.assertEqual(calls, [("DELETE", "online-checkout/payment-links/L1")])
        cfg = {"card": {"promo": {"ends": "2026-12-26T05:00:00Z", "link": "L1"}}}
        self.assertFalse(ps.cleanup_promo(cfg, end + 1, call=lambda m, p, b=None: (500, {}))); self.assertIn("promo", cfg["card"])  # retried next run
        self.assertTrue(ps.cleanup_promo(cfg, end + 1, call=lambda m, p, b=None: (404, {})))  # already gone

    def test_extra_variation_unlocks_31_days(self):
        lv = dict(VARS); lv["V_SALE"] = "codes"
        out = ps.compute([sub(var="V_SALE", ct=25)], {"C1": {"email_address": "a@b.co"}}, lv, NOW)
        self.assertEqual([v[1] for v in out.values()], ["codes"])

    def _cont(self, subs, actions=(), now=None):
        calls = []
        def fake(m, path, body=None):
            calls.append((m, path, body))
            if path.startswith("subscriptions/") and m == "GET": return 200, {"subscription": {"actions": list(actions)}}
            if path == "subscriptions": return 200, {"subscription": {"id": "NEW", "customer_id": body["customer_id"], "plan_variation_id": body["plan_variation_id"], "status": "PENDING"}}
            return 404, {}
        extra = [{"variation": "V_SALE", "list": "codes", "then": "V_M"}]
        n = ps.continue_sales(subs, extra, "LOC", now or NOW, call=fake)
        return n, [c for c in calls if c[1] == "subscriptions"]

    def test_continuation_only_in_last_week_of_sale_month(self):
        n, made = self._cont([sub(var="V_SALE", ct=20, card_id="CARD")]); self.assertEqual(n, 0)
        n, made = self._cont([sub(var="V_SALE", ct=5, card_id="CARD")]); self.assertEqual(n, 1)
        b = made[0][2]
        self.assertEqual((b["plan_variation_id"], b["card_id"], b["start_date"], b["customer_id"]), ("V_M", "CARD", d(5), "C1"))

    def test_continuation_idempotent_and_respects_cancel(self):
        subs = [sub(var="V_SALE", ct=5, card_id="CARD")]
        n, _ = self._cont(subs); self.assertEqual(n, 1)
        n, _ = self._cont(subs); self.assertEqual(n, 0)  # the new PENDING $10 sub is now in the list
        n, _ = self._cont([sub(var="V_SALE", ct=5, card_id="CARD")], actions=[{"type": "CANCEL"}]); self.assertEqual(n, 0)
        n, _ = self._cont([sub(var="V_SALE", ct=5, card_id="CARD"), dict(sub(var="V_M", ct=5), id="S2")]); self.assertEqual(n, 0)
        n, _ = self._cont([sub(var="V_SALE", ct=None, card_id="CARD")]); self.assertEqual(n, 0)  # not paid yet
        n, _ = self._cont([sub(status="CANCELED", var="V_SALE", ct=5, card_id="CARD")]); self.assertEqual(n, 0)

    def test_perks_json_extra_and_promo(self):
        cfg = json.load(open(ps.PERKS, encoding="utf-8"))
        c = cfg["card"]; m = [p for p in c["plans"] if p["id"] == "m"][0]
        cur = {p["variation"] for p in c["plans"]}
        for x in c.get("extra") or []:  # sale variation (with "then") + old-price variations kept after the 2026-12-26 price cut
            self.assertIn(x["list"], ps.LISTS); self.assertNotIn(x["variation"], cur)
            if "then" in x:  # sale variation: continues on the current plan of the same length (2027-01: yearly sale too)
                tp = [p for p in c["plans"] if p["variation"] == x["then"]]
                self.assertEqual(len(tp), 1); self.assertEqual(x["list"], tp[0]["list"])
        self.assertTrue(any("then" in x for x in c.get("extra") or []))
        pr = c.get("promo")
        if pr:
            self.assertIn(pr["plan"], [p["id"] for p in c["plans"]]); self.assertTrue(pr["url"].startswith("https://square.link/")); self.assertTrue(ps.iso_ms(pr["ends"]))
            self.assertIn(pr["variation"], [x["variation"] for x in c["extra"]])


class TPayPal(unittest.TestCase):
    """2026-12-25 PayPal members (cable-paypal /perks) merge into the Square set."""
    def test_merge_adds_and_keeps_longer(self):
        act = {"aa11": (5000, "codes")}
        pp = {"aa11": (9000, "codes"), "bb22": (7000, "codes365")}
        got = ps.merge_paypal(act, pp, {}, 1)
        self.assertEqual(got, ["aa11", "bb22"])
        self.assertEqual(act["aa11"], (9000, "codes")); self.assertEqual(act["bb22"], (7000, "codes365"))

    def test_worker_down_carries_over_unexpired(self):
        cfg = {"card": {"pp": ["cc33", "dd44"]}, "subs": {"cc33": (NOW + 5 * DAY) * 1000, "dd44": (NOW - DAY) * 1000}, "codes90": ["cc33"]}
        act = {}
        got = ps.merge_paypal(act, None, cfg, NOW)
        self.assertEqual(got, ["cc33"]); self.assertEqual(act["cc33"][1], "codes90")

    def test_apply_keeps_paypal_hashes_in_lists(self):
        cfg = {"subs": {}, "codes": [], "codes90": [], "codes365": [], "card": {}}
        act = {}
        ps.merge_paypal(act, {"ee55": ((NOW + 30 * DAY) * 1000, "codes")}, cfg, NOW)
        ps.apply(cfg, act, NOW)
        self.assertIn("ee55", cfg["codes"]); self.assertIn("ee55", cfg["subs"])
        # next run without it (cancelled + period over) -> dropped
        ps.apply(cfg, {}, NOW)
        self.assertNotIn("ee55", cfg["codes"]); self.assertNotIn("ee55", cfg["subs"])

    def test_fetch_paypal_bad_url_is_none(self):
        self.assertIsNone(ps.fetch_paypal("http://127.0.0.1:9/perks"))

if __name__ == "__main__":
    unittest.main(verbosity=1)
