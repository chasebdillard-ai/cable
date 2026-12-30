#!/usr/bin/env python3
"""Make new Cable Perks codes. Usage: python3 scripts/perks_codes.py 25 [31|90|365]
31 (default) -> perks.json codes (31 days, CP-), 90 -> codes90 (3 months, CP3M-), 365 -> codes365 (1 year, CP1Y-).
Adds the codes' cyrb53 hashes to perks.json (public) and writes the plain codes to
/workspace/work/perks/codes.txt (private, never commit). Revoke: put a hash in perks.json "revoked"."""
import json, secrets, sys, datetime, os
A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
M = 0xFFFFFFFF
def imul(a, b): return ((a & M) * (b & M)) & M
def cyrb53(s):
    h1, h2 = 0xdeadbeef, 0x41c6ce57
    for ch in s:
        c = ord(ch); h1 = imul(h1 ^ c, 2654435761); h2 = imul(h2 ^ c, 1597334677)
    h1 = imul(h1 ^ (h1 >> 16), 2246822507) ^ imul(h2 ^ (h2 >> 13), 3266489909)
    h2 = imul(h2 ^ (h2 >> 16), 2246822507) ^ imul(h1 ^ (h1 >> 13), 3266489909)
    return format(4294967296 * (2097151 & h2) + (h1 & M), "x")
def norm(c): return "".join(ch for ch in c.upper() if ch.isalnum())
def h(code): return cyrb53("cableperks:" + norm(code))
if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 25
    plan = sys.argv[2] if len(sys.argv) > 2 else "31"
    key, pre = {"31": ("codes", "CP-"), "90": ("codes90", "CP3M-"), "365": ("codes365", "CP1Y-"), "ad": ("codes_ad", "AD-")}[plan]
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    p = os.path.join(root, "perks.json"); cfg = json.load(open(p))
    codes = [pre + "".join(secrets.choice(A) for _ in range(4)) + "-" + "".join(secrets.choice(A) for _ in range(4)) for _ in range(n)]
    cfg.setdefault(key, []); cfg[key] += [h(c) for c in codes]
    json.dump(cfg, open(p, "w"), indent=2, ensure_ascii=False)
    os.makedirs("/workspace/work/perks", exist_ok=True)
    with open("/workspace/work/perks/codes.txt", "a") as f:
        f.write("# %s plan %s\n" % (datetime.date.today(), plan)); f.writelines(c + "\n" for c in codes)
    print("\n".join(codes))
