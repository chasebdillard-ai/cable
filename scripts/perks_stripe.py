#!/usr/bin/env python3
"""RETIRED 2026-12-23: Stripe closed Cable's account; card subscriptions now sync from Square (scripts/perks_square.py,
Action perks-square.yml). The perks-stripe.yml workflow was removed; this file is kept only for reference.

Cable Perks card subscriptions (Stripe) -> perks.json  (2026-12-23)

How it works (no server, no webhooks, no codes to send):
  1. Signed in to a Cable account (Supabase Auth, the hvplus_session in localStorage): the plan's Stripe Payment Link opens
     with ?client_reference_id=u_<account id>&prefilled_email=<account email>. The account's member code is derived from
     the account id (acct_code), so every device signed in to that account unlocks by itself (TV: phone sign-in QR, or the
     checkout QR /join?plan=..&u=..). Not signed in: the device makes a random code (CPS-XXXX-XXXX-XXXX) and passes that
     instead; it unlocks that device and is shown on it for other devices (Roku). (TV: /join?plan=..&code=..)
  2. This script (GitHub Action perks-stripe.yml, every 5 min) lists the completed Checkout Sessions of the 3 Payment Links
     in perks.json "card", reads each one's subscription, and writes the cyrb53 hash of each member code whose subscription
     is paid up into perks.json:
        "subs": {"<hash>": <until, epoch ms>}       <- web perks.js / join.html: exact end of access
        codes / codes90 / codes365 (by plan)         <- Roku Perks.brs and older cached web builds (31/92/365 days from entry)
     A session also gets a second code derived from its Checkout Session id (sessCode), so someone who paid through the bare
     Stripe link still gets a code on the success page.
  3. Cancelled / unpaid subscriptions drop out on the next run; the app and Roku turn Perks off when the hash is gone.
     Cancel at period end -> access lasts to the end of the paid period.
  4. "card.ok" is a heartbeat (re-stamped at least every 20 h). The site only shows "Subscribe with card" while it is
     < 48 h old, so card checkout never shows unless this sync is actually running.

Access window per subscription status:
  active / trialing   -> current period end + 2 days (renewal slack), or exactly cancel_at when a cancel is scheduled
  past_due            -> current period START + 7 days (Stripe retries the card; no free extra period)
  anything else       -> off (canceled, unpaid, incomplete, incomplete_expired, paused)

Env: STRIPE_SECRET_KEY = a LIVE secret or restricted key (rk_live_/sk_live_; restricted needs Checkout Sessions: Read and
Subscriptions: Read). STRIPE_VIA_PROXY=1 sends no auth header (Hark sandbox proxy adds it).
Usage: python3 scripts/perks_stripe.py [--dry-run] [--force]
"""
import hashlib, json, os, re, sys, time, urllib.parse, urllib.request, urllib.error, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERKS = os.path.join(ROOT, "perks.json")
API = "https://api.stripe.com/v1/"
STRIPE_VERSION = "2026-11-18.endive"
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


def valid_code(c):
    n = norm(c)
    return len(n) == 15 and n.startswith("CPS") and all(ch in A for ch in n[3:])


def sess_code(session_id):
    """Member code derived from a Checkout Session id (join.html computes the same with WebCrypto)."""
    return _code_from("cable-perks-session:" + session_id)


def _code_from(seed):
    d = hashlib.sha256(seed.encode()).digest()
    s = "".join(A[b % 32] for b in d[:12])
    return "CPS-%s-%s-%s" % (s[:4], s[4:8], s[8:])


UID_RE = re.compile(r"^u_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def acct_code(uid):
    """Member code of a Cable account (perks.js / join.html compute the same from the signed-in account id)."""
    return _code_from("cable-perks-acct:" + uid.lower())


def _items(sub):
    it = sub.get("items") or {}
    return it.get("data") or [] if isinstance(it, dict) else []


def period(sub):
    """(start, end) of the current period; newer API versions keep them on the subscription items."""
    s, e = sub.get("current_period_start"), sub.get("current_period_end")
    for it in _items(sub):
        if it.get("current_period_end"): e = max(e or 0, it["current_period_end"])
        if it.get("current_period_start"): s = max(s or 0, it["current_period_start"])
    return s or 0, e or 0


def access_until(sub, now):
    """Unix seconds until which this subscription unlocks Perks, or 0."""
    if not isinstance(sub, dict): return 0
    st = sub.get("status")
    start, end = period(sub)
    if st in ("active", "trialing"):
        if not end: return 0
        u = end + 2 * DAY
        cancel_at = sub.get("cancel_at") or (end if sub.get("cancel_at_period_end") else None)
        if cancel_at: u = min(u, cancel_at)
    elif st == "past_due":
        if not start: return 0
        u = start + 7 * DAY
    else:
        return 0
    if sub.get("ended_at"): u = min(u, sub["ended_at"])
    return u if u > now else 0


def compute(sessions, plan_of_link, now):
    """sessions: Checkout Session dicts (subscription expanded). -> {hash: (until_ms, list_name)}"""
    out = {}
    for s in sessions:
        if s.get("status") != "complete" or s.get("mode") != "subscription": continue
        lst = plan_of_link.get(s.get("payment_link"))
        if not lst: continue
        u = access_until(s.get("subscription"), now)
        if not u: continue
        codes = [sess_code(s["id"])]
        crid = s.get("client_reference_id") or ""
        if valid_code(crid): codes.append(crid)
        elif UID_RE.match(crid.lower()): codes.append(acct_code(crid[2:]))
        for c in codes:
            h = code_hash(c)
            if h not in out or out[h][0] < u * 1000: out[h] = (u * 1000, lst)
    return out


def apply(cfg, active, now):
    """Write the active set into the perks.json dict in place. Returns True if anything but the heartbeat changed."""
    before = json.dumps([cfg.get("subs"), {k: cfg.get(k) for k in LISTS}], sort_keys=True)
    old = set((cfg.get("subs") or {}).keys())
    for k in LISTS:
        cfg[k] = [h for h in (cfg.get(k) or []) if h not in old]
    for h in sorted(active):
        cfg[active[h][1]].append(h)
    cfg["subs"] = {h: active[h][0] for h in sorted(active)}
    changed = before != json.dumps([cfg.get("subs"), {k: cfg.get(k) for k in LISTS}], sort_keys=True)
    card = cfg.setdefault("card", {})
    last = card.get("ok")
    try: age = now - datetime.datetime.fromisoformat(last.replace("Z", "+00:00")).timestamp()
    except Exception: age = 1e12
    if changed or age > 20 * 3600:
        card["ok"] = datetime.datetime.fromtimestamp(now, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return changed


def stripe_get(path, params):
    q = urllib.parse.urlencode(params, doseq=True)
    req = urllib.request.Request(API + path + "?" + q, headers={"Stripe-Version": STRIPE_VERSION})
    key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if key: req.add_header("Authorization", "Bearer " + key)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=40) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:300]
            if e.code in (429, 500, 502, 503, 504) and attempt < 3: time.sleep(2 + attempt * 3); continue
            raise SystemExit("Stripe API error %s on %s: %s" % (e.code, path, body))
        except urllib.error.URLError as e:
            if attempt < 3: time.sleep(2 + attempt * 3); continue
            raise SystemExit("Stripe unreachable: %s" % e)


def fetch_sessions(link):
    out, after = [], None
    while True:
        p = {"payment_link": link, "status": "complete", "limit": 100, "expand[]": ["data.subscription"]}
        if after: p["starting_after"] = after
        r = stripe_get("checkout/sessions", p)
        out += r.get("data") or []
        if not r.get("has_more") or not r.get("data"): return out
        after = r["data"][-1]["id"]


def main():
    dry = "--dry-run" in sys.argv
    key = os.environ.get("STRIPE_SECRET_KEY", "").strip()
    if not key and os.environ.get("STRIPE_VIA_PROXY") != "1":
        print("::notice::STRIPE_SECRET_KEY is not set, so card subscriptions stay off (no changes made).")
        return 0
    if key and not (key.startswith("sk_live_") or key.startswith("rk_live_")):
        raise SystemExit("STRIPE_SECRET_KEY must be a LIVE key (sk_live_ or rk_live_); refusing so members aren't dropped.")
    raw = open(PERKS, encoding="utf-8").read()
    cfg = json.loads(raw)
    plans = (cfg.get("card") or {}).get("plans") or []
    plan_of_link = {p["link"]: p["list"] for p in plans if p.get("link") and p.get("list") in LISTS}
    if len(plan_of_link) != len(plans) or not plans: raise SystemExit("perks.json card.plans is missing link/list fields")
    now = int(time.time())
    sessions = []
    for link in plan_of_link: sessions += fetch_sessions(link)
    active = compute(sessions, plan_of_link, now)
    old_n = len(cfg.get("subs") or {})
    if old_n >= 4 and not active and "--force" not in sys.argv:
        raise SystemExit("Stripe returned no active members but perks.json has %d; refusing to drop everyone (re-run with --force if right)." % old_n)
    changed = apply(cfg, active, now)
    out = json.dumps(cfg, indent=2, ensure_ascii=False) + ("\n" if raw.endswith("\n") else "")
    print("sessions=%d active_codes=%d previously=%d members_changed=%s" % (len(sessions), len(active), old_n, changed))
    if out != raw and not dry:
        with open(PERKS, "w", encoding="utf-8") as f: f.write(out)
        print("perks.json updated")
    return 0


if __name__ == "__main__":
    sys.exit(main())
