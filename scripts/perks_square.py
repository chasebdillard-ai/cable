#!/usr/bin/env python3
"""Cable+ card subscriptions (Square) -> perks.json  (2026-12-23, replaces scripts/perks_stripe.py)

How it works (no server, no webhooks):
  1. The 3 plans in perks.json "card" are Square payment links for the Square subscription plan "Cable+" (one plan
     variation each: $10 MONTHLY, $25 QUARTERLY, $65 ANNUAL). Square checkout asks the buyer for a phone number and an
     email address; Square keeps them on the customer the subscription belongs to.
  2. This script (GitHub Action perks-square.yml, every 5 min) searches the location's subscriptions, keeps the ones on
     those 3 plan variations, reads each one's customer, and derives member codes from the customer's email and phone:
        email_code(email) = CPS code from sha256("cable-perks-email:" + email lowercased)
        phone_code(phone) = CPS code from sha256("cable-perks-phone:" + last 10 digits)
     It writes the cyrb53 hash of each code whose subscription is paid up into perks.json, exactly like the Stripe sync did:
        "subs": {"<hash>": <until, epoch ms>}       <- web perks.js / join.html: exact end of access
        codes / codes90 / codes365 (by plan)         <- Roku Perks.brs and older cached web builds
  3. Web: signed in to a Cable account, perks.js derives the email code from the account email, so every device signed in
     with the same email as the Square checkout unlocks by itself. Signed out: the viewer types the email or phone used at
     checkout (Cable+ > Subscribe with card > Already subscribed, or /join after paying) and gets the CPS code for Roku.
  4. Cancelled / deactivated subscriptions drop out on the next run. "card.ok" is a heartbeat (re-stamped at least every
     20 h) written only after Square answered; the site shows card checkout only while it is < 48 h old.

Access window per Square subscription status:
  ACTIVE      -> charged_through_date + 2 days renewal slack (capped at canceled_date when a cancel is scheduled);
                 no charged_through_date yet (first charge still processing) -> start_date + 2 days
  anything else (PENDING, PAUSED, CANCELED, DEACTIVATED) -> off

Env: SQUARE_ACCESS_TOKEN (production access token with SUBSCRIPTIONS_READ + CUSTOMERS_READ), SQUARE_LOCATION_ID
(defaults to perks.json card.location). SQUARE_VIA_PROXY=1 sends no auth header (Hark sandbox proxy adds it).
Usage: python3 scripts/perks_square.py [--dry-run] [--force]
"""
import datetime, hashlib, json, os, re, sys, time, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERKS = os.path.join(ROOT, "perks.json")
API = "https://connect.squareup.com/v2/"
SQUARE_VERSION = "2025-10-16"
A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # same alphabet as scripts/perks_codes.py (32 symbols)
DAY = 86400
LISTS = {"codes": 31, "codes90": 92, "codes365": 365}
M32 = 0xFFFFFFFF


def imul(a, b): return ((a & M32) * (b & M32)) & M32


def cyrb53(s):
    h1, h2 = 0xdeadbeef, 0x41c6ce57
    for ch in s:
        c = ord(ch); h1 = imul(h1 ^ c, 2654435761); h2 = imul(h2 ^ c, 1597334677)
    h1 = imul(h1 ^ (h1 >> 16), 2246822507) ^ imul(h2 ^ (h2 >> 13), 3266489909)
    h2 = imul(h2 ^ (h2 >> 16), 2246822507) ^ imul(h1 ^ (h1 >> 13), 3266489909)
    return format(4294967296 * (2097151 & h2) + (h1 & M32), "x")


def norm(c): return "".join(ch for ch in str(c or "").upper() if ch.isalnum())
def code_hash(code): return cyrb53("cableperks:" + norm(code))


def _code_from(seed):
    d = hashlib.sha256(seed.encode()).digest()
    s = "".join(A[b % 32] for b in d[:12])
    return "CPS-%s-%s-%s" % (s[:4], s[4:8], s[8:])


def norm_email(e):
    e = str(e or "").strip().lower()
    return e if re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", e) else ""


def norm_phone(p):
    d = re.sub(r"\D", "", str(p or ""))
    if len(d) == 11 and d.startswith("1"): d = d[1:]
    return d[-10:] if len(d) >= 10 else ""


def email_code(e):
    e = norm_email(e)
    return _code_from("cable-perks-email:" + e) if e else ""


def phone_code(p):
    p = norm_phone(p)
    return _code_from("cable-perks-phone:" + p) if p else ""


def _day(s):
    """'YYYY-MM-DD' -> unix seconds at the END of that day (UTC-12, so no time zone ends access early)."""
    try:
        d = datetime.datetime.strptime(str(s), "%Y-%m-%d").replace(tzinfo=datetime.timezone(datetime.timedelta(hours=-12)))
        return int(d.timestamp()) + DAY
    except Exception:
        return 0


def access_until(sub, now):
    """Unix seconds until which this Square subscription unlocks Cable+, or 0."""
    if not isinstance(sub, dict) or sub.get("status") != "ACTIVE": return 0
    ct = _day(sub.get("charged_through_date"))
    if ct: u = ct + 2 * DAY
    else:
        st = _day(sub.get("start_date"))
        if not st: return 0
        u = st + 2 * DAY
    cd = _day(sub.get("canceled_date"))
    if cd: u = min(u, max(cd, ct))
    return u if u > now else 0


def compute(subs, customers, list_of_var, now):
    """subs: Square subscription dicts; customers: {id: customer}. -> {hash: (until_ms, list_name)}"""
    out = {}
    for s in subs:
        lst = list_of_var.get(s.get("plan_variation_id"))
        if not lst: continue
        u = access_until(s, now)
        if not u: continue
        c = customers.get(s.get("customer_id")) or {}
        for code in (email_code(c.get("email_address")), phone_code(c.get("phone_number"))):
            if not code: continue
            h = code_hash(code)
            if h not in out or out[h][0] < u * 1000: out[h] = (u * 1000, lst)
    return out


def apply(cfg, active, now):
    """Write the active set into the perks.json dict in place. Returns True if anything but the heartbeat changed."""
    def snap(c):
        return json.dumps([c.get("subs") or {}, {k: sorted(set(c.get(k) or [])) for k in LISTS}], sort_keys=True)
    before = snap(cfg)
    old = set((cfg.get("subs") or {}).keys())
    want_lists = {k: set() for k in LISTS}
    for h, (_, lst) in active.items():
        want_lists[lst].add(h)
    new_subs = {h: active[h][0] for h in sorted(active)}
    changed = False
    if new_subs != (cfg.get("subs") or {}):
        changed = True
    for k in LISTS:
        cur = cfg.get(k) or []
        base = [h for h in cur if h not in old]
        if set(base) | want_lists[k] != set(cur):
            changed = True
    if changed:
        for k in LISTS:
            base = [h for h in (cfg.get(k) or []) if h not in old]
            for h in sorted(want_lists[k]):
                if h not in base:
                    base.append(h)
            cfg[k] = base
        cfg["subs"] = new_subs
        changed = before != snap(cfg)
    card = cfg.setdefault("card", {})
    last = card.get("ok")
    try: age = now - datetime.datetime.fromisoformat(last.replace("Z", "+00:00")).timestamp()
    except Exception: age = 1e12
    if changed or age > 20 * 3600:
        card["ok"] = datetime.datetime.fromtimestamp(now, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return changed


def sq(method, path, body=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"Square-Version": SQUARE_VERSION, "Content-Type": "application/json", "Accept": "application/json"})
    key = os.environ.get("SQUARE_ACCESS_TOKEN", "").strip()
    if key: req.add_header("Authorization", "Bearer " + key)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=40) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            b = e.read().decode("utf-8", "replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < 3: time.sleep(2 + attempt * 3); continue
            raise SystemExit("Square API error %s on %s: %s" % (e.code, path, b))
        except urllib.error.URLError as e:
            if attempt < 3: time.sleep(2 + attempt * 3); continue
            raise SystemExit("Square unreachable: %s" % e)


def fetch_subs(location):
    out, cursor = [], None
    while True:
        b = {"limit": 200, "query": {"filter": {"location_ids": [location]}}}
        if cursor: b["cursor"] = cursor
        r = sq("POST", "subscriptions/search", b)
        out += r.get("subscriptions") or []
        cursor = r.get("cursor")
        if not cursor: return out


def fetch_customers(ids):
    ids, out = sorted(set(i for i in ids if i)), {}
    for i in range(0, len(ids), 100):
        r = sq("POST", "customers/bulk-retrieve", {"customer_ids": ids[i:i + 100]})
        for cid, res in (r.get("responses") or {}).items():
            if res.get("customer"): out[cid] = res["customer"]
    return out


def main():
    dry = "--dry-run" in sys.argv
    key = os.environ.get("SQUARE_ACCESS_TOKEN", "").strip()
    if not key and os.environ.get("SQUARE_VIA_PROXY") != "1":
        print("::notice::SQUARE_ACCESS_TOKEN is not set, so card subscriptions stay off (no changes made).")
        return 0
    raw = open(PERKS, encoding="utf-8").read()
    cfg = json.loads(raw)
    card = cfg.get("card") or {}
    plans = card.get("plans") or []
    list_of_var = {p["variation"]: p["list"] for p in plans if p.get("variation") and p.get("list") in LISTS}
    if len(list_of_var) != len(plans) or not plans: raise SystemExit("perks.json card.plans is missing variation/list fields")
    location = os.environ.get("SQUARE_LOCATION_ID", "").strip() or card.get("location") or ""
    if not location: raise SystemExit("No Square location (SQUARE_LOCATION_ID or perks.json card.location)")
    now = int(time.time())
    subs = [s for s in fetch_subs(location) if s.get("plan_variation_id") in list_of_var]
    customers = fetch_customers(s.get("customer_id") for s in subs)
    active = compute(subs, customers, list_of_var, now)
    old_n = len(cfg.get("subs") or {})
    if old_n >= 4 and not active and "--force" not in sys.argv:
        raise SystemExit("Square returned no active members but perks.json has %d; refusing to drop everyone (re-run with --force if right)." % old_n)
    changed = apply(cfg, active, now)
    out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
    n_act = sum(1 for s in subs if access_until(s, now))
    print("subscriptions=%d paid_up=%d active_codes=%d previously=%d members_changed=%s" % (len(subs), n_act, len(active), old_n, changed))
    if out != raw and not dry:
        with open(PERKS, "w", encoding="utf-8") as f: f.write(out)
        print("perks.json updated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
