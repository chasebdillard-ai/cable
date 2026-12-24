#!/usr/bin/env python3
"""Unit tests for scripts/rokubeta_codes.py. Run: python3 scripts/test_rokubeta_codes.py"""
import json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rokubeta_codes as rb

NOW = 1798200000000  # ms


class T(unittest.TestCase):
    def cfg(self):
        return {"codes": ["aa11"], "codes90": ["bb22", "cc33"], "subs": {"cc33": NOW + 9}, "revoked": []}

    def test_adds_live_and_drops_expired(self):
        c = self.cfg()
        ch, n = rb.apply(c, [{"h": "d00d01", "until": NOW + 1000}, {"h": "e00e02", "until": NOW - 1}], NOW)
        self.assertTrue(ch); self.assertEqual(n, 1)
        self.assertIn("d00d01", c["codes90"]); self.assertNotIn("e00e02", c["codes90"])
        self.assertEqual(c["rokubeta"], {"d00d01": NOW + 1000})
        # later run: the code's date passed -> removed from codes90 and rokubeta; other entries untouched
        ch, n = rb.apply(c, [{"h": "d00d01", "until": NOW + 1000}], NOW + 2000)
        self.assertTrue(ch); self.assertEqual(n, 0)
        self.assertEqual(c["codes90"], ["bb22", "cc33"]); self.assertEqual(c["rokubeta"], {}); self.assertEqual(c["codes"], ["aa11"])

    def test_spot_no_longer_paid_drops_code(self):
        c = self.cfg(); rb.apply(c, [{"h": "d00d01", "until": NOW + 5}, {"h": "f00f03", "until": NOW + 5}], NOW)
        rb.apply(c, [{"h": "f00f03", "until": NOW + 5}], NOW)
        self.assertNotIn("d00d01", c["codes90"]); self.assertIn("f00f03", c["codes90"])

    def test_idempotent_and_junk(self):
        c = self.cfg(); rb.apply(c, [{"h": "d00d01", "until": NOW + 5}], NOW)
        ch, _ = rb.apply(c, [{"h": "d00d01", "until": NOW + 5}, {"h": "NOT HEX", "until": NOW + 5}], NOW)
        self.assertFalse(ch); self.assertEqual(c["codes90"].count("d00d01"), 1)

    def test_main_guards(self):
        d = tempfile.mkdtemp(); pj = os.path.join(d, "perks.json"); c = self.cfg(); rb.apply(c, [{"h": "d00d01", "until": NOW + 5}], NOW)
        json.dump(c, open(pj, "w")); raw = open(pj).read()
        for body in ["not json", json.dumps({"error": "x"}), json.dumps({"roku_codes_ok": True, "roku_codes": []})]:
            bj = os.path.join(d, "b.json"); open(bj, "w").write(body)
            rb.main(["x", bj, "--perks", pj, "--now", str(NOW // 1000)]); self.assertEqual(open(pj).read(), raw, body)


if __name__ == "__main__":
    unittest.main(verbosity=1)
