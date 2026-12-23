#!/usr/bin/env python3
"""Unit tests for scripts/perks_stripe.py (card subscriptions -> perks.json). Run: python3 scripts/test_perks_stripe.py"""
import copy, json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import perks_stripe as ps

NOW = 1_800_000_000
DAY = 86400
LINKS = {"plink_m": "codes", "plink_q": "codes90", "plink_y": "codes365"}


def sub(status="active", start=NOW - 10 * DAY, end=NOW + 20 * DAY, on_items=True, **kw):
    s = {"id": "sub_1", "object": "subscription", "status": status}
    if on_items: s["items"] = {"data": [{"current_period_start": start, "current_period_end": end}]}
    else: s.update(current_period_start=start, current_period_end=end)
    s.update(kw)
    return s


def sess(sid="cs_live_a1", link="plink_m", crid="CPS-ABCD-EFGH-JKLM", subscription=None, status="complete"):
    return {"id": sid, "object": "checkout.session", "mode": "subscription", "status": status, "payment_link": link,
            "client_reference_id": crid, "subscription": subscription if subscription is not None else sub()}


class T(unittest.TestCase):
    def test_hash_matches_existing_scheme(self):
        import perks_codes
        self.assertEqual(ps.code_hash("CPS-ABCD-EFGH-JKLM"), perks_codes.h("cps abcd efgh jklm"))

    def test_valid_code(self):
        self.assertTrue(ps.valid_code("CPS-ABCD-EFGH-JKLM"))
        self.assertTrue(ps.valid_code("cpsabcdefghjklm"))
        for bad in ["CP-ABCD-EFGH", "CPS-ABCD-EFGH-JKL", "CPS-ABCD-EFGH-JKL0", "CPS-ABCD-EFGH-JKLMN", "", None, "x" * 99]:
            self.assertFalse(ps.valid_code(bad), bad)

    def test_sess_code_stable_and_valid(self):
        c = ps.sess_code("cs_live_test123")
        self.assertEqual(c, ps.sess_code("cs_live_test123"))
        self.assertTrue(ps.valid_code(c))
        self.assertNotEqual(c, ps.sess_code("cs_live_test124"))

    def test_active_gets_period_end_plus_grace(self):
        self.assertEqual(ps.access_until(sub(), NOW), NOW + 22 * DAY)
        self.assertEqual(ps.access_until(sub(on_items=False), NOW), NOW + 22 * DAY)
        self.assertEqual(ps.access_until(sub("trialing"), NOW), NOW + 22 * DAY)

    def test_cancel_at_period_end_no_grace(self):
        self.assertEqual(ps.access_until(sub(cancel_at_period_end=True), NOW), NOW + 20 * DAY)
        self.assertEqual(ps.access_until(sub(cancel_at=NOW + 5 * DAY), NOW), NOW + 5 * DAY)

    def test_past_due_counts_from_period_start(self):
        # renewal just failed: period already advanced, so access = start + 7 days, not a free month
        self.assertEqual(ps.access_until(sub("past_due", start=NOW - DAY, end=NOW + 29 * DAY), NOW), NOW + 6 * DAY)
        self.assertEqual(ps.access_until(sub("past_due", start=NOW - 8 * DAY, end=NOW + 22 * DAY), NOW), 0)

    def test_off_states(self):
        for st in ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused", None]:
            self.assertEqual(ps.access_until(sub(st), NOW), 0, st)
        self.assertEqual(ps.access_until("sub_unexpanded", NOW), 0)
        self.assertEqual(ps.access_until(sub(end=NOW - 3 * DAY), NOW), 0)  # long expired, even if status lags
        self.assertEqual(ps.access_until(sub(ended_at=NOW - 1), NOW), 0)

    def test_compute_both_codes_and_plan_lists(self):
        out = ps.compute([sess(), sess("cs_live_q", "plink_q", "CPS-QQQQ-QQQQ-QQQQ"), sess("cs_live_y", "plink_y", None)], LINKS, NOW)
        h = ps.code_hash
        self.assertEqual(out[h("CPS-ABCD-EFGH-JKLM")], ((NOW + 22 * DAY) * 1000, "codes"))
        self.assertEqual(out[h(ps.sess_code("cs_live_a1"))][1], "codes")
        self.assertEqual(out[h("CPS-QQQQ-QQQQ-QQQQ")][1], "codes90")
        self.assertEqual(out[h(ps.sess_code("cs_live_y"))][1], "codes365")
        self.assertEqual(len(out), 5)

    def test_account_subscription(self):
        uid = "3f2c9a10-1b2c-4d5e-8f90-abcdef123456"
        out = ps.compute([sess(crid="u_" + uid)], LINKS, NOW)
        ac = ps.acct_code(uid)
        self.assertTrue(ps.valid_code(ac))
        self.assertEqual(ac, ps.acct_code(uid.upper()))
        self.assertIn(ps.code_hash(ac), out)
        self.assertIn(ps.code_hash(ps.sess_code("cs_live_a1")), out)
        self.assertEqual(len(out), 2)
        self.assertEqual(len(ps.compute([sess(crid="u_not-a-uuid")], LINKS, NOW)), 1)

    def test_compute_skips_junk(self):
        out = ps.compute([sess(crid="hello"), sess("cs2", link="plink_other"), sess("cs3", status="open"),
                          sess("cs4", subscription=sub("canceled"))], LINKS, NOW)
        self.assertEqual(set(out), {ps.code_hash(ps.sess_code("cs_live_a1"))})

    def test_apply_add_renew_cancel_keeps_manual_codes(self):
        cfg = {"codes": ["manual1"], "codes90": ["manual90"], "codes365": [], "forever": ["f"], "card": {"plans": []}}
        a = ps.compute([sess()], LINKS, NOW)
        self.assertTrue(ps.apply(cfg, a, NOW))
        h = ps.code_hash("CPS-ABCD-EFGH-JKLM")
        self.assertIn(h, cfg["codes"]); self.assertIn("manual1", cfg["codes"]); self.assertEqual(cfg["subs"][h], (NOW + 22 * DAY) * 1000)
        self.assertTrue(cfg["card"]["ok"].endswith("Z"))
        # same data again: nothing changes (no commit), heartbeat not re-stamped within 20 h
        snap = copy.deepcopy(cfg)
        self.assertFalse(ps.apply(cfg, ps.compute([sess()], LINKS, NOW + 600), NOW + 600))
        self.assertEqual(cfg, snap)
        # heartbeat re-stamps after 20 h even with no member change
        self.assertFalse(ps.apply(cfg, ps.compute([sess()], LINKS, NOW + 21 * 3600), NOW + 21 * 3600))
        self.assertNotEqual(cfg["card"]["ok"], snap["card"]["ok"])
        # renewal moves the end date
        ren = sess(subscription=sub(start=NOW + 20 * DAY, end=NOW + 50 * DAY))
        self.assertTrue(ps.apply(cfg, ps.compute([ren], LINKS, NOW + 21 * DAY), NOW + 21 * DAY))
        self.assertEqual(cfg["subs"][h], (NOW + 52 * DAY) * 1000)
        self.assertEqual(cfg["codes"].count(h), 1)
        # cancel: gone from subs and the Roku list; manual codes and founders untouched
        self.assertTrue(ps.apply(cfg, ps.compute([sess(subscription=sub("canceled"))], LINKS, NOW), NOW))
        self.assertEqual(cfg["subs"], {}); self.assertEqual(cfg["codes"], ["manual1"]); self.assertEqual(cfg["codes90"], ["manual90"])
        self.assertEqual(cfg["forever"], ["f"])

    def test_plan_change_moves_list(self):
        cfg = {"codes": [], "codes90": [], "codes365": [], "card": {}}
        ps.apply(cfg, ps.compute([sess()], LINKS, NOW), NOW)
        h = ps.code_hash("CPS-ABCD-EFGH-JKLM")
        ps.apply(cfg, ps.compute([sess(link="plink_y")], LINKS, NOW), NOW)
        self.assertNotIn(h, cfg["codes"]); self.assertIn(h, cfg["codes365"])

    def test_live_key_guard(self):
        os.environ["STRIPE_SECRET_KEY"] = "sk_test_x"
        try:
            with self.assertRaises(SystemExit): ps.main()
        finally:
            del os.environ["STRIPE_SECRET_KEY"]

    def test_repo_perks_json_card_config(self):
        cfg = json.load(open(ps.PERKS, encoding="utf-8"))
        plans = cfg["card"]["plans"]
        self.assertEqual([(p["id"], p["price"], p["list"]) for p in plans], [("m", "$10", "codes"), ("q", "$25", "codes90"), ("y", "$65", "codes365")])
        for p in plans:
            self.assertTrue(p["link"].startswith("plink_")); self.assertTrue(p["url"].startswith("https://buy.stripe.com/"))


if __name__ == "__main__":
    unittest.main(verbosity=1)
