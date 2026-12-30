#!/usr/bin/env python3
"""WrestleWorld 2027 (Game by Cable) - One More Run (DLC) card sales through Square. 2026-12-29 5:27 AM ET (Chase):
"Let's make the game free, but the One More Run DLC pack will be $2.25." -> base game costs nothing; the One More Run
legends pack is $2.25 USD one-time, card only (card, Apple Pay, Google Pay; no Cash App, Afterpay, bank, crypto).

Modelled on scripts/silent_oath_square.py and reuses its Square helpers (same SQUARE_ACCESS_TOKEN secret, same paid-only
rule, same "Game by Cable" location L4EA384DBRWAY). Silent Oath's config, links and purchases file are not touched.
Runs from .github/workflows/wrestleworld-square.yml. Config: store/wrestleworld.json.
Outputs (public, no plain emails, no plain codes):
  store/wrestleworld-purchases.json   buyer id (salted PBKDF2 of email + receipt #) -> AES-GCM sealed {status, code, ...}
  store/wrestleworld-codes.json       truncated salted SHA-256 hashes of every PAID buyer's unlock code (the game checks
                                      a typed code against this list; a full refund drops the hash on the next sync)

Modes (argv[1]):
  diagnose     read-only: location + the recorded link and its order (name, price, location).
  create-link  creates the $2.25 payment link (one line item "GAME by Cable | WRESTLEWORLD – One More Run (DLC)") at config
               "location", card + Apple Pay + Google Pay only; records link id/url in the config, then reads it back and
               fails unless the link's order charges config price_cents. Refuses if a link exists unless FORCE_NEW_LINK=yes.
  create-location  (only by hand, CONFIRM_LOCATION=yes; owner decision) creates a separate Square location whose business name
               is config "statement_name_wanted" (GbC WRESTLEWORLD) so checkout + card statement read SQ *GBC WRESTLEWORLD instead of
               the shared location's GbC SILENT OATH; records it as config "location". Then run create-link with confirm=yes and
               update checkout_url in game-by-cable games/wrestleworld/src/store.json. Silent Oath's location is not touched.
  delete-old-links  (by hand, confirm=yes) deletes the payment links listed in config "old_links" (WrestleWorld links replaced
               by create-link); refuses any id that appears in store/silent-oath.json. Payments already made on them are still read.
  sync         reads PAID Square payments for the DLC (status COMPLETED, card CAPTURED, not fully refunded, amount = price,
               matched by payment note / order reference / line-item name) and writes both output files.
  selftest     prints the known-answer vector shared with site/wrestleworld/purchase/ (game-by-cable).

Unlock scheme. Buyer types the checkout email + the Square receipt number on /wrestleworld/purchase/:
  key = PBKDF2-HMAC-SHA256(email.lower() + "|" + receipt(upper, A-Z0-9), salt "wrestleworld-store-v1", 150000, 32 bytes)
  id  = sha256("id:" + key)[:32 hex]; box = AES-256-GCM(sha256("enc:" + key), iv = sha256("iv:" + key + pt)[:12]) (same seal()
  as Silent Oath). The box holds {"status":"ready","item":"omr","code":"WWOMR-XXXX-XXXX-XXXX","receipt":...}.
Code: once issued it is kept (the next sync opens the buyer's old box with the same email + receipt and reuses the code);
a new buyer's code = HMAC(sha256("ww-omr-code|" + SQUARE_ACCESS_TOKEN), payment id) mapped onto a 32-letter alphabet,
so no extra secret is needed. Code hash = sha256("ww-omr-code-v1|" + code without dashes, upper)[:24 hex].
Extra paid packs (Chase 2026-12-30: "any PAID DLC pack can be purchased before its release date; it just unlocks for the buyer
on release day"): config "packs" holds one block per extra paid pack (now: "passport", Passport Pack, $2.25, WWPSP codes, release
Sun 2027-02-14). Every top-level field (location, redirect_url, support_email, sales_since) is shared; the block overrides item_id,
item_label, item_name, price_cents, payment_note, reference_id, code_prefix and records its own link_id/url. create-link / diagnose
take PACK=<id> (env; empty = One More Run). sync reads paid payments for EVERY item and writes them into the same two files (one
buyer box per payment, box.item says which pack; one combined hash list - the game tells packs apart by code prefix). The game
decides WHEN a code makes the pack playable (releaseAt in src/data/dlc.js): a pre-order code is issued as soon as the payment is
PAID, exactly like One More Run - paid-only, never for failed/unpaid/refunded payments.
Honest limit: the game runs in the browser, so a determined player can edit their own save; codes are honor-system
(same as Silent Oath's offline codes). A refund removes the hash, and the game re-checks online codes when it can.
"""
import base64, datetime, hashlib, hmac, json, os, sys, uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import silent_oath_square as so  # Square helpers only (sq, fetch_payments, fetch_orders, paid, norm_*); nothing of SO is changed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = os.path.join(ROOT, "store", "wrestleworld.json")
OUT = os.path.join(ROOT, "store", "wrestleworld-purchases.json")
CODES = os.path.join(ROOT, "store", "wrestleworld-codes.json")
SALT = b"wrestleworld-store-v1"
ITER = 150000
CODE_SALT = "ww-omr-code-v1|"
CODE_ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"


def load_cfg(): return json.load(open(CFG, encoding="utf-8"))


def save_cfg(c):
    with open(CFG, "w", encoding="utf-8") as f: json.dump(c, f, indent=2, ensure_ascii=False); f.write("\n")


ITEM_KEYS = ("item_id", "item_label", "item_name", "price_cents", "accepted_price_cents", "payment_note", "reference_id", "code_prefix",
             "description", "line_note", "release", "release_label", "link_id", "url", "long_url", "order_template_id", "link_created_at",
             "link_location", "link_verified_at", "old_links", "redirect_url")


def item_view(cfg, pid=""):
    """config for one sellable item: One More Run (pid '' / 'omr') = the top level; an extra paid pack = top level + cfg['packs'][pid]
    (its own link fields only - One More Run's link_id/url/old_links never leak into a pack view)."""
    if not pid or pid == cfg.get("item_id", "omr"): return dict(cfg, _pid="")
    blk = (cfg.get("packs") or {}).get(pid)
    if blk is None: raise SystemExit("no pack %r in store/wrestleworld.json packs" % pid)
    v = {k: x for k, x in cfg.items() if k not in ITEM_KEYS and k != "packs"}
    v.update(blk); v["_pid"] = pid
    return v


def save_view(cfg, v):
    """write an item view's link fields back (top level for One More Run, cfg['packs'][pid] for a pack) and save the config"""
    pid = v.get("_pid") or ""
    if not pid:
        cfg.update({k: x for k, x in v.items() if k != "_pid"})
        for k in [k for k in cfg if k not in v and k in ("link_note", "link_verified_at")]: cfg.pop(k)
    else:
        blk = cfg["packs"][pid]
        for k in ITEM_KEYS:
            if k in v: blk[k] = v[k]
            else: blk.pop(k, None)
    save_cfg(cfg)


def all_items(cfg):
    """One More Run first, then every extra paid pack that has a payment link (a pack with no link sells nothing)"""
    out = [item_view(cfg)]
    for pid in (cfg.get("packs") or {}):
        v = item_view(cfg, pid)
        if v.get("link_id") or v.get("old_links"): out.append(v)
    return out


def derive(email, receipt):
    k = hashlib.pbkdf2_hmac("sha256", (so.norm_email(email) + "|" + so.norm_receipt(receipt)).encode(), SALT, ITER, 32)
    return k, hashlib.sha256(b"id:" + k).hexdigest()[:32]


def unseal(k, box):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    try:
        pt = AESGCM(hashlib.sha256(b"enc:" + k).digest()).decrypt(base64.b64decode(box["iv"]), base64.b64decode(box["ct"]), None)
        return json.loads(pt)
    except Exception:
        return None


def norm_code(c): return "".join(ch for ch in str(c).upper() if ch.isalnum())


def code_hash(c): return hashlib.sha256((CODE_SALT + norm_code(c)).encode()).hexdigest()[:24]


def valid_code_shape(c, prefix="WWOMR"):
    n = norm_code(c)
    return n.startswith(prefix) and len(n) == len(prefix) + 12 and all(ch in CODE_ALPHA for ch in n[len(prefix):])


def make_code(key, payment_id, prefix="WWOMR", item="omr"):
    d = hmac.new(key, (item + "|" + str(payment_id)).encode(), hashlib.sha256).digest()
    body = "".join(CODE_ALPHA[b % 32] for b in d[:12])
    return "%s-%s-%s-%s" % (prefix, body[0:4], body[4:8], body[8:12])


def code_key(): return hashlib.sha256(b"ww-omr-code|" + os.environ.get("SQUARE_ACCESS_TOKEN", "").strip().encode()).digest()


def is_dlc_payment(p, cfg, orders):
    am = p.get("amount_money") or {}
    if am.get("amount") not in {int(cfg["price_cents"])} | {int(x) for x in cfg.get("accepted_price_cents") or []} or am.get("currency") != "USD":
        return False
    if cfg.get("payment_note") and cfg["payment_note"] == (p.get("note") or "").strip(): return True
    o = orders.get(p.get("order_id") or "") or {}
    if o.get("reference_id") == cfg.get("reference_id"): return True
    return any((li.get("name") or "") == cfg["item_name"] for li in (o.get("line_items") or []))


def checkout_options(cfg):
    return {"redirect_url": cfg["redirect_url"], "merchant_support_email": cfg["support_email"], "ask_for_shipping_address": False,
            "allow_tipping": False, "enable_coupon": False, "enable_loyalty": False,
            "accepted_payment_methods": {"apple_pay": True, "google_pay": True, "cash_app_pay": False, "afterpay_clearpay": False,
                                         "bank_account": False}}


def read_link(cfg):
    _, r = so.sq("GET", "online-checkout/payment-links/" + cfg["link_id"])
    pl = r["payment_link"]
    _, o = so.sq("GET", "orders/" + pl["order_id"])
    return pl, o["order"]


def diagnose(top):
    cfg = item_view(top, os.environ.get("PACK", "").strip())
    _, r = so.sq("GET", "locations/" + cfg["location"], soft=True)
    l = (r or {}).get("location") or {}
    print("location %s name=%r business_name=%r status=%s" % (cfg["location"], l.get("name"), l.get("business_name"), l.get("status")))
    if cfg.get("link_id"):
        pl, o = read_link(cfg)
        print("link %s url=%s order location=%s total=%s lines=%s methods=%s" % (pl["id"], pl.get("url"), o.get("location_id"), o.get("total_money"),
              [(li.get("name"), li.get("base_price_money")) for li in o.get("line_items") or []],
              ((pl.get("checkout_options") or {}).get("accepted_payment_methods"))))


def create_link(top):
    cfg = item_view(top, os.environ.get("PACK", "").strip())
    if cfg.get("link_id") and os.environ.get("FORCE_NEW_LINK") != "yes":
        raise SystemExit("A link is already recorded (%s); set FORCE_NEW_LINK=yes to replace it" % cfg["link_id"])
    if cfg.get("link_id"):  # keep the replaced link on record so sync still reads payments made on it
        old = {"link_id": cfg["link_id"], "url": cfg.get("url"), "location": cfg.get("link_location") or cfg.get("shared_location") or cfg["location"],
               "since": cfg.get("sales_since"), "replaced_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        cfg["old_links"] = [o for o in cfg.get("old_links") or [] if o.get("link_id") != old["link_id"]] + [old]
        for k in ("link_note", "link_verified_at"): cfg.pop(k, None)
    price = int(cfg["price_cents"])
    body = {"idempotency_key": "gbc-ww-%s-" % cfg.get("item_id", "omr") + uuid.uuid4().hex[:24],
            "description": cfg.get("description") or "WrestleWorld 2027: One More Run (DLC), 17 legends. One-time $%.2f, card only. Game by Cable." % (price / 100),
            "order": {"location_id": cfg["location"], "reference_id": cfg["reference_id"],
                      "line_items": [{"name": cfg["item_name"], "quantity": "1", "base_price_money": {"amount": price, "currency": "USD"},
                                      "note": cfg.get("line_note") or "Unlock code for the One More Run legends pack"}]},
            "payment_note": cfg["payment_note"], "checkout_options": checkout_options(cfg)}
    st, r = so.sq("POST", "online-checkout/payment-links", body, soft=True)
    print("create link HTTP", st, json.dumps(r)[:1200])
    if st != 200: raise SystemExit(1)
    pl = r["payment_link"]
    cfg.update({"link_id": pl["id"], "link_location": cfg["location"], "url": pl.get("url"), "long_url": pl.get("long_url"), "order_template_id": pl.get("order_id"),
                "link_created_at": pl.get("created_at")})
    save_view(top, cfg)
    pl, o = read_link(cfg)
    lines = o.get("line_items") or []
    ok = (o.get("total_money") or {}).get("amount") == price and len(lines) == 1 and lines[0].get("name") == cfg["item_name"] and o.get("location_id") == cfg["location"]
    print("LINK %s %s | verify: total=%s name=%r location=%s -> %s" % (pl["id"], pl.get("url"), o.get("total_money"), lines and lines[0].get("name"),
          o.get("location_id"), "OK" if ok else "MISMATCH"))
    if not ok: raise SystemExit("VERIFY FAILED")
    cfg["link_verified_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    save_view(top, cfg)


def create_location(cfg):
    if os.environ.get("CONFIRM_LOCATION") != "yes": raise SystemExit("create-location needs confirm=yes (owner decision)")
    if cfg.get("own_location"): raise SystemExit("A WrestleWorld location is already recorded: %s" % cfg["location"])
    body = {"location": {"name": cfg.get("location_name_wanted", "Game by Cable - WrestleWorld"), "business_name": cfg.get("statement_name_wanted", "GbC WRESTLEWORLD"),
                         "description": "Game by Cable: WrestleWorld 2027 DLC sales.", "business_email": cfg["support_email"], "type": "MOBILE"}}
    st, r = so.sq("POST", "locations", body, soft=True)
    print("create location HTTP", st, json.dumps(r)[:800])
    if st != 200: raise SystemExit(1)
    cfg["shared_location"] = cfg["location"]; cfg["location"] = r["location"]["id"]; cfg["own_location"] = True
    cfg["sales_since"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if not cfg.get("link_id") else cfg["sales_since"]
    save_cfg(cfg)
    l = r["location"]
    cfg["location_business_name"] = l.get("business_name"); cfg["location_name"] = l.get("name")
    save_cfg(cfg)
    print("location", l["id"], "name=%r business_name=%r status=%s type=%s" % (l.get("name"), l.get("business_name"), l.get("status"), l.get("type")),
          "- now run create-link with confirm=yes")
    print("stored location fields:", json.dumps({k: l.get(k) for k in sorted(l) if k not in ("capabilities", "business_hours")}, ensure_ascii=False)[:1500])


def protected_link_ids():
    """Every payment link id in store/silent-oath.json (any depth): never deleted from here."""
    ids = set()
    def walk(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k == "link_id" and isinstance(v, str): ids.add(v)
                walk(v)
        elif isinstance(x, list):
            for v in x: walk(v)
    p = os.path.join(ROOT, "store", "silent-oath.json")
    if not os.path.exists(p): raise SystemExit("store/silent-oath.json missing; refusing to delete links without the protected list")
    walk(json.load(open(p, encoding="utf-8")))
    return ids


def delete_old_links(cfg):
    if os.environ.get("CONFIRM_DELETE") != "yes": raise SystemExit("delete-old-links needs confirm=yes")
    keep = protected_link_ids() | {cfg.get("link_id")} | {b.get("link_id") for b in (cfg.get("packs") or {}).values()}
    for o in cfg.get("old_links") or []:
        if o.get("deleted_at"): continue
        if o["link_id"] in keep: print("refusing to delete protected/current link", o["link_id"]); continue
        st, r = so.sq("DELETE", "online-checkout/payment-links/" + o["link_id"], soft=True)
        print("delete link %s HTTP %s %s" % (o["link_id"], st, json.dumps(r)[:600]))
        if st == 200:
            o["deleted_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            st2, _ = so.sq("GET", "online-checkout/payment-links/" + o["link_id"], soft=True)
            print("read-back after delete: HTTP", st2)
    save_cfg(cfg)


def read_spots(cfg):
    """(location, begin) pairs sync reads: the current location plus every location an older WrestleWorld link lived on."""
    spots = {cfg["location"]: cfg.get("sales_since") or "2026-12-29T00:00:00Z"}
    for o in cfg.get("old_links") or []:
        loc, since = o.get("location"), o.get("since") or "2026-12-29T00:00:00Z"
        if loc and (loc not in spots or since < spots[loc]): spots[loc] = since
    return spots


def entry(cfg, p, rc, code):
    e = {"status": "ready", "item": cfg.get("item_id", "omr"), "name": cfg.get("item_label", "One More Run (DLC)"), "receipt": rc, "code": code}
    if cfg.get("release"): e.update({"release": cfg["release"], "release_label": cfg.get("release_label") or cfg["release"], "preorder": True})
    return e


def build_outputs(cfg, good, who, old_buyers, key):
    """good = paid DLC payments of ONE item (cfg = its view); who(p) -> (email, receipt). Returns (buyers, hashes, missing)."""
    buyers, hashes, missing = {}, set(), 0
    item = cfg.get("item_id", "omr")
    for p in good:
        e, rc = who(p)
        if not e or not rc: missing += 1; continue
        k, bid = derive(e, rc)
        code = None
        if bid in old_buyers:
            prev = unseal(k, old_buyers[bid])
            if prev and prev.get("item", "omr") == item and valid_code_shape(prev.get("code", ""), cfg.get("code_prefix", "WWOMR")): code = prev["code"]
        code = code or make_code(key, p.get("id", ""), cfg.get("code_prefix", "WWOMR"), item)
        buyers[bid] = so.seal(k, entry(cfg, p, rc, code))
        hashes.add(code_hash(code))
    return buyers, sorted(hashes), missing


def write_if_changed(path, out, keys):
    old = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    prev_ok = old.get("ok") or ""
    same = all(old.get(k) == out.get(k) for k in keys)
    stale = True
    try: stale = (datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) - datetime.datetime.strptime(prev_ok, "%Y-%m-%dT%H:%M:%SZ")).total_seconds() > 6 * 3600
    except Exception: pass
    out["ok"] = prev_ok if (same and not stale) else datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(path, "w", encoding="utf-8") as f: json.dump(out, f, indent=1); f.write("\n")


def match_item(p, items, orders):
    """the one item a payment is for (first match: One More Run, then packs in config order), or None"""
    for v in items:
        if is_dlc_payment(p, v, orders): return v
    return None


def sync(top):
    items = [v for v in all_items(top) if v.get("link_id") or v.get("old_links")]
    if not items: print("no link yet; nothing to sync"); return
    prices = set()
    for v in items: prices |= {int(v["price_cents"])} | {int(x) for x in v.get("accepted_price_cents") or []}
    spots = {}
    for v in items:
        for loc, since in read_spots(v).items():
            if loc not in spots or since < spots[loc]: spots[loc] = since
    pays, cand, orders, seen = [], [], {}, set()
    for loc, since in spots.items():
        ps = [p for p in so.fetch_payments(loc, since) if p.get("id") not in seen]
        seen |= {p.get("id") for p in ps}
        c = [p for p in ps if (p.get("amount_money") or {}).get("amount") in prices]
        orders.update(so.fetch_orders(loc, [p.get("order_id") for p in c]))
        pays += ps; cand += c
    begin = ", ".join("%s since %s" % kv for kv in spots.items())
    print("payments since %s: %d" % (begin, len(pays)))

    def who(p):
        e = so.norm_email(p.get("buyer_email_address"))
        if not e and p.get("customer_id"):
            _, c = so.sq("GET", "customers/" + p["customer_id"], soft=True)
            e = so.norm_email(((c or {}).get("customer") or {}).get("email_address"))
        return e, so.norm_receipt(p.get("receipt_number"))

    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    buyers, hashes, key = {}, set(), code_key()
    for v in items:
        item = [p for p in cand if match_item(p, items, orders) is v]
        good = [p for p in item if so.paid(p, v, (p.get("amount_money") or {}).get("amount"))]
        print("%s: %d, paid+unrefunded: %d; skipped (not paid / refunded): %s" % (v.get("item_label", v.get("item_id")), len(item), len(good),
              sorted({"%s/%s" % (p.get("status"), (p.get("card_details") or {}).get("status")) for p in item if p not in good})))
        b, h, missing = build_outputs(v, good, who, old.get("buyers") or {}, key)
        if missing: print("::warning::%d paid %s payments have no email or receipt number; they cannot unlock" % (missing, v.get("item_id")))
        buyers.update(b); hashes |= set(h)
    hashes = sorted(hashes)
    out = {"v": 1, "note": "WrestleWorld DLC purchases: One More Run + paid packs (scripts/wrestleworld_square.py). Keys are salted PBKDF2 hashes; no emails.",
           "kdf": {"alg": "PBKDF2-SHA256", "salt": SALT.decode(), "iter": ITER}, "item": top.get("item_id", "omr"), "items": [v.get("item_id", "omr") for v in items],
           "buyers": dict(sorted(buyers.items()))}
    write_if_changed(OUT, out, ["v", "kdf", "item", "items", "buyers"])
    cout = {"v": 1, "note": "WrestleWorld DLC unlock-code hashes (One More Run WWOMR + paid packs, e.g. Passport WWPSP): sha256('ww-omr-code-v1|' + code)[:24]. Paid, unrefunded only.",
            "item": top.get("item_id", "omr"), "items": [v.get("item_id", "omr") for v in items], "salt": CODE_SALT, "hashes": hashes}
    write_if_changed(CODES, cout, ["v", "item", "items", "salt", "hashes"])
    print("buyers written:", len(buyers), "code hashes:", len(hashes))


def selftest():
    """Known-answer vector shared with game-by-cable games/wrestleworld/tests/dlc.mjs (purchase page decrypt)."""
    k, bid = derive(" Test.Buyer@Example.com ", "ab-12")
    box = so.seal(k, {"status": "ready", "item": "omr", "name": "One More Run (DLC)", "receipt": "AB12", "code": "WWOMR-TEST-2345-6789"})
    print(json.dumps({"id": bid, "box": box, "hash": code_hash("WWOMR-TEST-2345-6789")}))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "diagnose"
    if mode == "selftest": selftest(); sys.exit(0)
    if not os.environ.get("SQUARE_ACCESS_TOKEN", "").strip():
        print("::warning::SQUARE_ACCESS_TOKEN not set"); sys.exit(0)
    c = load_cfg()
    {"diagnose": diagnose, "create-link": create_link, "create-location": create_location, "delete-old-links": delete_old_links, "sync": sync}[mode](c)
