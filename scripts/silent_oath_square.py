#!/usr/bin/env python3
"""Silent Oath (Game by Cable) card sales through Square. 2026-12-27 (Chase): $15.99 one-time, card only;
2026-12-27 7:39 PM ET (Chase): price lowered to $10.35 (config "price_cents" 1035). Earlier $15.99 payments still count
(config "accepted_price_cents").

Runs from .github/workflows/silent-oath-square.yml (the Square token lives only as the repo secret SQUARE_ACCESS_TOKEN).
Config: store/silent-oath.json (this repo). Output: store/silent-oath-purchases.json (this repo, public, no plain emails).

Modes (argv[1]):
  diagnose         read-only: token scopes, locations (name/business name/status), what recent card payments' statement
                   descriptions look like, whether payments carry a receipt_number, and the configured link. Prints no emails.
  create-location  creates a separate Square location whose business name is the statement name (store/silent-oath.json
                   "statement_name"), so the card statement reads "SQ *<statement name>" without touching Cable+'s location.
                   Only when run by hand with CONFIRM_LOCATION=yes. Records the new location id in the config.
  create-link      creates the Square payment link (order checkout, one line item "GAME by Cable | SILENT OATH" at config price_cents,
                   card + Apple Pay + Google Pay only) at config "location" and records link id/url in the config.
                   Refuses when a link is already recorded unless FORCE_NEW_LINK=yes.
  set-price        changes the recorded link's price to config "price_cents" in place (UpdateOrder on the link's order
                   template + the link description), then reads the link back and fails unless the amount matches.
  create-addon-links  creates the $1.50 payment link of every config "addons" entry that has none yet (idempotent).
  sync             reads PAID Square payments for the game and the add-ons and writes store/silent-oath-purchases.json.

Pre-orders: before config "launch" a paid buyer's sealed entry is {status: preorder, unlocks} with no links; from the
first sync after launch it holds the download links (no manual step).

Paid-only rule (same as Cable+ commit 10dc23f): a buyer unlocks only for a payment with status COMPLETED, card/wallet
capture CAPTURED, for a full game price (config "accepted_price_cents", $10.35 now, $15.99 before 2026-12-27 7:39 PM ET), not refunded (a full refund removes access on the next sync; a partial refund keeps
it). APPROVED/PENDING/FAILED/CANCELED payments never unlock.

Unlock scheme (no plain emails anywhere): the buyer enters the email used at checkout and the receipt number from the Square
receipt. secret = email(lowercased) + "|" + receipt(upper, letters/digits only);
key = PBKDF2-HMAC-SHA256(secret, salt "silent-oath-store-v1", 150000 iterations, 32 bytes);
id  = sha256("id:" + key) hex, first 32 chars  -> the purchases file maps id -> {iv, ct};
ct  = AES-256-GCM(key = sha256("enc:" + key), iv = sha256("iv:" + key + plaintext)[:12]) of the downloads JSON
      (current build's Windows zip + Android apk URLs). The game site's /purchase/ page repeats this in the browser.
Download URLs therefore never appear in the site's code or in this file in the clear.

Oath Keeper Pack (2026-12-27, Chase): every pre-order (a paid game payment made before config "launch") gets
  - 48-hour early access: its download links are sealed from config "early_access" (Fri 2027-02-12 05:00Z = 12:00 AM ET)
    instead of launch; everyone else gets them from launch (Sun 2027-02-14 05:00Z);
  - an "Oath Keeper" redeem code (unlocks the seven in-game bonuses, checked offline by the game against hashes it ships);
  - the digital extras (soundtrack MP3 zip + art book PDF, config "extras_files"), right away.
Add-ons (after launch, Chase): each bonus except early access is also sold alone for $1.50 (config "addons", one Square
payment link each, made by mode create-addon-links). A paid add-on payment gets its own sealed entry under its own
email + receipt number: the in-game ones hold a per-item redeem code, the soundtrack / art book hold their file link.
Codes come from tools/redeem_codes.py in game-by-cable (same functions below) and the secret SO_CODE_SEED (repo secret;
until it is set, entries say the code is pending). Offline codes can be shared (honor system). They are GitHub release asset URLs of
the public repo game-by-cable, so this is concealment, not protection (see the game repo's site/STORE.md).
"""
import base64, datetime, hashlib, hmac, json, os, re, sys, time, urllib.error, urllib.request, uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = os.path.join(ROOT, "store", "silent-oath.json")
OUT = os.path.join(ROOT, "store", "silent-oath-purchases.json")
API = "https://connect.squareup.com/v2/"
SQUARE_VERSION = "2025-10-16"
SALT = b"silent-oath-store-v1"
ITER = 150000

# ---- redeem codes: keep identical to game-by-cable games/silent-oath-godot/tools/redeem_codes.py
CODE_SALT = "silent-oath-code-v1|"
CODE_ALPHA = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
POOLS = {"oath": ("OATH", 4096), "first_favor": ("FAVR", 2048), "sedan": ("SEDN", 2048), "sunday_best": ("SUIT", 2048),
         "noir": ("NOIR", 2048), "engraved38": ("ENGR", 2048), "hideout": ("HIDE", 2048), "stake": ("STAK", 2048)}


def code_seed():
    s = os.environ.get("SO_CODE_SEED", "").strip()
    try: return bytes.fromhex(s) if len(s) >= 32 else None
    except ValueError: return None


def norm_code(c): return "".join(ch for ch in str(c).upper() if ch.isalnum())


def make_code(sd, item, i):
    d = hmac.new(sd, ("code|%s|%d" % (item, i)).encode(), hashlib.sha256).digest()
    body = "".join(CODE_ALPHA[b % 32] for b in d[:12])
    return "%s-%s-%s-%s" % (POOLS[item][0], body[0:4], body[4:8], body[8:12])


def code_hash(c): return hashlib.sha256((CODE_SALT + norm_code(c)).encode()).hexdigest()[:16]


def code_slot(sd, item, payment_id):
    d = hmac.new(sd, ("idx|%s|%s" % (item, payment_id)).encode(), hashlib.sha256).digest()
    return int.from_bytes(d[:8], "big") % POOLS[item][1]


def code_for(sd, item, payment_id):
    """The redeem code a payment gets (None without the seed)."""
    return make_code(sd, item, code_slot(sd, item, payment_id)) if sd and item in POOLS else None


def sq(method, path, body=None, soft=False):
    req = urllib.request.Request(path if path.startswith("https://") else API + path, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"Square-Version": SQUARE_VERSION, "Content-Type": "application/json",
                                          "Accept": "application/json"})
    key = os.environ.get("SQUARE_ACCESS_TOKEN", "").strip()
    if key: req.add_header("Authorization", "Bearer " + key)
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=40) as r: return 200, json.load(r)
        except urllib.error.HTTPError as e:
            b = e.read().decode("utf-8", "replace")[:600]
            if e.code in (429, 500, 502, 503, 504) and attempt < 3: time.sleep(2 + attempt * 3); continue
            if soft: return e.code, {"raw": b}
            raise SystemExit("Square API error %s on %s %s: %s" % (e.code, method, path.split("?")[0], b))
        except urllib.error.URLError as e:
            if attempt < 3: time.sleep(2 + attempt * 3); continue
            if soft: return 0, {"raw": str(e)}
            raise SystemExit("Square unreachable: %s" % e)


def load_cfg(): return json.load(open(CFG, encoding="utf-8"))


def save_cfg(c):
    with open(CFG, "w", encoding="utf-8") as f: json.dump(c, f, indent=2, ensure_ascii=False); f.write("\n")


def norm_email(e):
    e = str(e or "").strip().lower()
    return e if re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", e) else ""


def norm_receipt(r): return "".join(ch for ch in str(r or "").upper() if ch.isalnum())


def derive(email, receipt):
    k = hashlib.pbkdf2_hmac("sha256", (norm_email(email) + "|" + norm_receipt(receipt)).encode(), SALT, ITER, 32)
    return k, hashlib.sha256(b"id:" + k).hexdigest()[:32]


def seal(k, obj):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    pt = json.dumps(obj, sort_keys=True, separators=(",", ":")).encode()
    iv = hashlib.sha256(b"iv:" + k + pt).digest()[:12]
    ct = AESGCM(hashlib.sha256(b"enc:" + k).digest()).encrypt(iv, pt, None)
    return {"iv": base64.b64encode(iv).decode(), "ct": base64.b64encode(ct).decode()}


def game_prices(cfg):
    """Every game price that counts as a paid purchase: the current price plus earlier ones (Chase 2026-12-27: $15.99 -> $10.35)."""
    return {int(cfg["price_cents"])} | {int(x) for x in (cfg.get("accepted_price_cents") or [])}


def is_item_payment(p, cfg, orders):
    if not p.get("amount_money") or p["amount_money"].get("amount") not in game_prices(cfg) or p["amount_money"].get("currency") != "USD":
        return False
    if cfg.get("payment_note") and cfg["payment_note"] in (p.get("note") or ""): return True
    o = orders.get(p.get("order_id") or "") or {}
    if o.get("reference_id") == cfg.get("reference_id"): return True
    return any((li.get("name") or "") == cfg["item_name"] for li in (o.get("line_items") or []))


def paid(p, cfg, price=None):
    """True only for a fully paid, captured, not fully refunded payment (Chase 2026-12-27: only PAID unlocks)."""
    if p.get("status") != "COMPLETED": return False
    cd = p.get("card_details") or {}
    if cd and cd.get("status") != "CAPTURED": return False
    refunded = (p.get("refunded_money") or {}).get("amount") or 0
    return refunded < (price or (p.get("amount_money") or {}).get("amount") or cfg["price_cents"])


def addon_ref(a): return "GBC-SO-ADDON-" + a["id"].upper().replace("_", "")


def addon_item_name(cfg, a): return cfg.get("addon_item_prefix", "GAME by Cable | SILENT OATH \u2013 ") + a["name"]


def addon_of(p, cfg, orders):
    """The config "addons" entry a $1.50 payment is for, or None."""
    price = int(cfg.get("addon_price_cents") or 150)
    am = p.get("amount_money") or {}
    if am.get("amount") != price or am.get("currency") != "USD": return None
    o = orders.get(p.get("order_id") or "") or {}
    names = [(li.get("name") or "") for li in (o.get("line_items") or [])]
    for a in cfg.get("addons") or []:
        if o.get("reference_id") == addon_ref(a) or addon_item_name(cfg, a) in names: return a
        if ("GbC SILENT OATH ADDON " + a["id"]) == (p.get("note") or "").strip(): return a
    return None


def created(p):
    try: return datetime.datetime.strptime((p.get("created_at") or "")[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=datetime.timezone.utc)
    except ValueError: return None


def is_preorder(p, cfg):
    """A paid game purchase made before launch = a pre-order (Oath Keeper Pack + 48 h early access)."""
    L = cfg.get("launch")
    c = created(p)
    if not L or c is None: return False
    return c < datetime.datetime.strptime(L, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)


def fetch_payments(location, begin):
    out, cursor, pages = [], "", 0
    while True:
        q = "payments?location_id=%s&begin_time=%s&sort_order=DESC&limit=100" % (location, urllib.request.quote(begin))
        if cursor: q += "&cursor=" + urllib.request.quote(cursor)
        _, r = sq("GET", q)
        out += r.get("payments") or []
        cursor = r.get("cursor") or ""; pages += 1
        if not cursor or pages > 50: return out


def fetch_orders(location, ids):
    out = {}
    ids = sorted(set(i for i in ids if i))
    for i in range(0, len(ids), 100):
        _, r = sq("POST", "orders/batch-retrieve", {"location_id": location, "order_ids": ids[i:i + 100]})
        for o in r.get("orders") or []: out[o["id"]] = o
    return out


def gh_json(url):
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "silent-oath-store"})
    t = os.environ.get("GITHUB_TOKEN", "").strip()
    if t: req.add_header("Authorization", "Bearer " + t)
    with urllib.request.urlopen(req, timeout=40) as r: return json.load(r)


def current_downloads(cfg):
    """The build buyers get: config "release_tag" if set, else the newest godot-* release with a .zip and an .apk."""
    rels = gh_json("https://api.github.com/repos/%s/releases?per_page=50" % cfg["builds_repo"])
    pin = cfg.get("release_tag") or ""
    for r in rels:
        if r.get("draft") or not str(r.get("tag_name", "")).startswith("godot-"): continue
        if pin and r["tag_name"] != pin: continue
        files = []
        for a in r.get("assets") or []:
            n = a["name"].lower()
            if a.get("state") != "uploaded": continue
            if n.endswith(".zip"): files.append({"platform": "Windows PC", "kind": "zip", "name": a["name"], "size": a["size"], "url": a["browser_download_url"]})
            elif n.endswith(".apk"): files.append({"platform": "Android", "kind": "apk", "name": a["name"], "size": a["size"], "url": a["browser_download_url"]})
        if {f["kind"] for f in files} >= {"zip", "apk"}:
            files.sort(key=lambda f: f["kind"] != "zip")
            return {"title": "Silent Oath", "build": r["tag_name"], "files": files}
    raise SystemExit("No godot-* release with both a .zip and an .apk found in %s (pin=%r)" % (cfg["builds_repo"], pin))


def launch_passed(cfg, now=None, key="launch"):
    """Pre-order gate (Chase 2026-12-27): no download links are sealed for anyone before config "launch" (UTC);
    pre-orders get theirs from config "early_access" (key="early_access"; falls back to launch)."""
    L = cfg.get(key) or cfg.get("launch")
    if not L: return True
    now = now or datetime.datetime.now(datetime.timezone.utc)
    return now >= datetime.datetime.strptime(L, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)


# ------------------------------------------------------------------ modes
def diagnose(cfg):
    st, tok = sq("POST", "https://connect.squareup.com/oauth2/token/status", {}, soft=True)
    if st == 200:
        sc = tok.get("scopes") or []
        print("token scopes (relevant):", [s for s in sc if any(k in s for k in ("MERCHANT_PROFILE", "PAYMENTS", "ORDERS", "ITEMS", "ONLINE_STORE"))])
    else:
        print("token status:", st)
    _, r = sq("GET", "locations")
    for l in r.get("locations") or []:
        print("location", l.get("id"), "| name=%r | business_name=%r | status=%s | type=%s | country=%s | caps=%s" % (
            l.get("name"), l.get("business_name"), l.get("status"), l.get("type"), l.get("country"), l.get("capabilities")))
    _, m = sq("GET", "merchants/me", soft=True)
    mm = (m or {}).get("merchant") or {}
    print("merchant business_name=%r main_location=%s" % (mm.get("business_name"), mm.get("main_location_id")))
    begin = (datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) - datetime.timedelta(days=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for loc in {cfg["cable_location"], cfg["location"]}:
        ps = fetch_payments(loc, begin)
        descs = {}
        rn = {"with": 0, "without": 0, "lens": set()}
        for p in ps:
            d = (p.get("card_details") or {}).get("statement_description")
            if d: descs[d] = descs.get(d, 0) + 1
            if p.get("receipt_number"): rn["with"] += 1; rn["lens"].add(len(p["receipt_number"]))
            else: rn["without"] += 1
        print("location %s: %d payments in 30 days; statement descriptions seen: %s; receipt_number present %d / absent %d, lengths %s"
              % (loc, len(ps), descs, rn["with"], rn["without"], sorted(rn["lens"])))
    if cfg.get("link_id"):
        st, pl = sq("GET", "online-checkout/payment-links/" + cfg["link_id"], soft=True)
        print("configured link", cfg["link_id"], "HTTP", st, json.dumps((pl or {}).get("payment_link") or pl)[:800])
        oid = ((pl or {}).get("payment_link") or {}).get("order_id")
        if oid:
            _, o = sq("GET", "orders/" + oid, soft=True)
            o = (o or {}).get("order") or {}
            print("link order: state=%s location=%s ref=%s lines=%s" % (o.get("state"), o.get("location_id"), o.get("reference_id"),
                  [(li.get("name"), li.get("base_price_money")) for li in o.get("line_items") or []]))


def create_location(cfg):
    if os.environ.get("CONFIRM_LOCATION") != "yes": raise SystemExit("create-location needs CONFIRM_LOCATION=yes")
    if cfg.get("location") and cfg["location"] != cfg["cable_location"]:
        raise SystemExit("A separate location is already recorded: %s" % cfg["location"])
    body = {"location": {"name": cfg["location_name"], "business_name": cfg["statement_name"],
                         "description": "Game by Cable: Silent Oath sales (PC + Android). Created 2026-12-27.",
                         "business_email": cfg["support_email"], "type": "MOBILE"}}
    st, r = sq("POST", "locations", body, soft=True)
    print("create location HTTP", st, json.dumps(r)[:800])
    if st != 200: raise SystemExit(1)
    loc = r["location"]
    cfg["location"] = loc["id"]
    cfg["location_note"] = "Separate Square location for Silent Oath so the card statement shows SQ *%s; Cable+ stays on %s." % (
        cfg["statement_name"], cfg["cable_location"])
    save_cfg(cfg)
    print("location", loc["id"], "business_name=%r status=%s" % (loc.get("business_name"), loc.get("status")))


def create_link(cfg):
    if cfg.get("link_id") and os.environ.get("FORCE_NEW_LINK") != "yes":
        raise SystemExit("A link is already recorded (%s); set FORCE_NEW_LINK=yes to replace it" % cfg["link_id"])
    body = {
        "idempotency_key": "gbc-silent-oath-" + uuid.uuid4().hex[:24],
        "description": "Silent Oath (PC + Android), one-time $%.2f, card only. Game by Cable." % (cfg["price_cents"] / 100),
        "order": {"location_id": cfg["location"], "reference_id": cfg["reference_id"],
                  "line_items": [{"name": cfg["item_name"], "quantity": "1",
                                  "base_price_money": {"amount": cfg["price_cents"], "currency": "USD"},
                                  "note": "Windows PC + Android download"}]},
        "payment_note": cfg["payment_note"],
        "checkout_options": {"redirect_url": cfg["redirect_url"], "merchant_support_email": cfg["support_email"],
                             "ask_for_shipping_address": False, "allow_tipping": False, "enable_coupon": False,
                             "enable_loyalty": False,
                             "accepted_payment_methods": {"apple_pay": True, "google_pay": True, "cash_app_pay": False,
                                                          "afterpay_clearpay": False, "bank_account": False}},
    }
    st, r = sq("POST", "online-checkout/payment-links", body, soft=True)
    print("create link HTTP", st, json.dumps(r)[:1200])
    if st != 200: raise SystemExit(1)
    pl = r["payment_link"]
    cfg.update({"link_id": pl["id"], "url": pl.get("url"), "long_url": pl.get("long_url"), "order_template_id": pl.get("order_id"),
                "link_created_at": pl.get("created_at")})
    save_cfg(cfg)
    print("LINK", pl["id"], pl.get("url"))


def set_price(cfg):
    """Chase 2026-12-27 7:39 PM ET: $15.99 -> $10.35. Reprice the existing link in place (same URL), then verify."""
    want = int(cfg["price_cents"])
    _, r = sq("GET", "online-checkout/payment-links/" + cfg["link_id"])
    pl = r["payment_link"]
    oid = pl.get("order_id")
    _, o = sq("GET", "orders/" + oid)
    o = o["order"]
    print("before: order state=%s version=%s lines=%s" % (o.get("state"), o.get("version"),
          [(li.get("uid"), li.get("name"), li.get("base_price_money")) for li in o.get("line_items") or []]))
    lis = o.get("line_items") or []
    if len(lis) != 1 or lis[0].get("name") != cfg["item_name"]: raise SystemExit("unexpected link order lines; not changing")
    if (lis[0].get("base_price_money") or {}).get("amount") != want:
        body = {"idempotency_key": "gbc-so-price-%d-%s" % (want, uuid.uuid4().hex[:16]),
                "order": {"location_id": o["location_id"], "version": o["version"],
                          "line_items": [{"uid": lis[0]["uid"], "base_price_money": {"amount": want, "currency": "USD"}}]}}
        st, u = sq("PUT", "orders/" + oid, body, soft=True)
        print("UpdateOrder HTTP", st, json.dumps(u)[:900])
        if st != 200: raise SystemExit(1)
    d = "Silent Oath (PC + Android), one-time $%.2f, card only. Game by Cable." % (want / 100)
    if pl.get("description") != d:
        st, u = sq("PUT", "online-checkout/payment-links/" + cfg["link_id"],
                   {"payment_link": {"version": pl["version"], "description": d}}, soft=True)
        print("UpdatePaymentLink (description) HTTP", st, json.dumps(u)[:400])
    _, r = sq("GET", "online-checkout/payment-links/" + cfg["link_id"])
    pl = r["payment_link"]
    _, o = sq("GET", "orders/" + pl["order_id"])
    o = o["order"]
    lines = [(li.get("name"), li.get("base_price_money"), li.get("total_money")) for li in o.get("line_items") or []]
    print("after: link %s url=%s order=%s state=%s total=%s lines=%s payment_note=%r" % (pl["id"], pl.get("url"), o["id"],
          o.get("state"), o.get("total_money"), lines, pl.get("payment_note")))
    if (o.get("total_money") or {}).get("amount") != want or lines[0][1].get("amount") != want:
        raise SystemExit("VERIFY FAILED: link order total is not %d" % want)
    print("VERIFIED link %s charges %d cents (%s)" % (pl["id"], want, lines[0][0]))
    cfg["price_set_at"] = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    save_cfg(cfg)


def create_addon_links(cfg):
    """One $1.50 Square payment link per add-on (Chase 2026-12-27), same location / statement as the game."""
    price = int(cfg.get("addon_price_cents") or 150)
    made = 0
    for a in cfg.get("addons") or []:
        if a.get("link_id"): continue
        name = addon_item_name(cfg, a)
        body = {
            "idempotency_key": "gbc-so-addon-%s-%s" % (a["id"], uuid.uuid4().hex[:16]),
            "description": "Silent Oath add-on: %s. One-time $%.2f, card only. Game by Cable." % (a["name"], price / 100),
            "order": {"location_id": cfg["location"], "reference_id": addon_ref(a),
                      "line_items": [{"name": name, "quantity": "1", "base_price_money": {"amount": price, "currency": "USD"},
                                      "note": a.get("note", "Silent Oath add-on")}]},
            "payment_note": "GbC SILENT OATH ADDON " + a["id"],
            "checkout_options": {"redirect_url": cfg["redirect_url"], "merchant_support_email": cfg["support_email"],
                                 "ask_for_shipping_address": False, "allow_tipping": False, "enable_coupon": False,
                                 "enable_loyalty": False,
                                 "accepted_payment_methods": {"apple_pay": True, "google_pay": True, "cash_app_pay": False,
                                                              "afterpay_clearpay": False, "bank_account": False}},
        }
        st, r = sq("POST", "online-checkout/payment-links", body, soft=True)
        print("create add-on link", a["id"], "HTTP", st, json.dumps(r)[:400])
        if st != 200: save_cfg(cfg); raise SystemExit(1)
        pl = r["payment_link"]
        a.update({"item_name": name, "price_cents": price, "link_id": pl["id"], "url": pl.get("url"),
                  "order_template_id": pl.get("order_id"), "link_created_at": pl.get("created_at")})
        made += 1
        save_cfg(cfg)
    print("add-on links created:", made, "total:", len(cfg.get("addons") or []))


def preorder_entry(cfg, p, rc, sd, dl_early):
    e = {"status": "ready" if dl_early else "preorder", "receipt": rc, "preorder": True,
         "unlocks": cfg.get("early_access") or cfg.get("launch"), "launch": cfg.get("launch"),
         "pack": "Oath Keeper Pack", "extras": list((cfg.get("extras_files") or {}).values())}
    c = code_for(sd, "oath", p.get("id", ""))
    if c: e["code"] = c
    else: e["code_pending"] = True
    if dl_early: e.update(dl_early)
    return e


def addon_entry(cfg, a, p, rc, sd):
    e = {"status": "addon", "receipt": rc, "addon": a["id"], "name": a["name"]}
    if a["id"] in POOLS:
        c = code_for(sd, a["id"], p.get("id", ""))
        if c: e["code"] = c
        else: e["code_pending"] = True
    else:
        f = (cfg.get("extras_files") or {}).get(a["id"])
        if f: e["files"] = [f]
        else: e["files_pending"] = True
    return e


def sync(cfg):
    if not cfg.get("link_id"): print("no link yet; nothing to sync"); return
    begin = cfg.get("sales_since") or "2026-12-27T00:00:00Z"
    pays = fetch_payments(cfg["location"], begin)
    aprice = int(cfg.get("addon_price_cents") or 150)
    gp = game_prices(cfg)
    cand = [p for p in pays if p.get("amount_money", {}).get("amount") in gp | {aprice}]
    orders = fetch_orders(cfg["location"], [p.get("order_id") for p in cand])
    item = [p for p in cand if p["amount_money"]["amount"] in gp and is_item_payment(p, cfg, orders)]
    good = [p for p in item if paid(p, cfg)]
    adds = [(p, addon_of(p, cfg, orders)) for p in cand if p["amount_money"]["amount"] == aprice]
    adds = [(p, a) for p, a in adds if a]
    adds_good = [(p, a) for p, a in adds if paid(p, cfg, aprice)]
    print("payments since %s: %d; game: %d, paid+unrefunded: %d (pre-orders %d); add-ons: %d, paid: %d; skipped (not paid / refunded): %s" % (
        begin, len(pays), len(item), len(good), sum(1 for p in good if is_preorder(p, cfg)), len(adds), len(adds_good),
        sorted({"%s/%s" % (p.get("status"), (p.get("card_details") or {}).get("status")) for p in item if p not in good})))
    launched = launch_passed(cfg)
    early = launch_passed(cfg, key="early_access")
    need_dl = any((early if is_preorder(p, cfg) else launched) for p in good)
    dl = current_downloads(cfg) if need_dl else None
    sd = code_seed()
    if not sd and (good or adds_good): print("::warning::SO_CODE_SEED secret not set; redeem codes show as pending")
    buyers, missing = {}, 0

    def who(p):
        e = norm_email(p.get("buyer_email_address"))
        if not e and p.get("customer_id"):
            _, c = sq("GET", "customers/" + p["customer_id"], soft=True)
            e = norm_email(((c or {}).get("customer") or {}).get("email_address"))
        return e, norm_receipt(p.get("receipt_number"))

    for p in good:
        e, rc = who(p)
        if not e or not rc: missing += 1; continue
        k, bid = derive(e, rc)
        if is_preorder(p, cfg): buyers[bid] = seal(k, preorder_entry(cfg, p, rc, sd, dl if early else None))
        elif launched: buyers[bid] = seal(k, dict(dl, status="ready", receipt=rc))
        else: buyers[bid] = seal(k, {"status": "preorder", "unlocks": cfg["launch"], "receipt": rc})
    for p, a in adds_good:
        e, rc = who(p)
        if not e or not rc: missing += 1; continue
        k, bid = derive(e, rc)
        buyers[bid] = seal(k, addon_entry(cfg, a, p, rc, sd))
    if missing: print("::warning::%d paid payments have no email or receipt number; they cannot unlock" % missing)
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else {}
    out = {"v": 1, "note": "Silent Oath purchases (scripts/silent_oath_square.py). Keys are salted PBKDF2 hashes; no emails.",
           "kdf": {"alg": "PBKDF2-SHA256", "salt": SALT.decode(), "iter": ITER}, "launch": cfg.get("launch"), "early_access": cfg.get("early_access"), "build": (dl or {}).get("build"),
           "buyers": dict(sorted(buyers.items()))}
    # "ok" proves the sync ran; only bump it when the buyers/build changed or it is older than 6 h, so we don't commit every run
    prev_ok = old.get("ok") or ""
    same = {k: old.get(k) for k in out} == out
    stale = True
    try: stale = (datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) - datetime.datetime.strptime(prev_ok, "%Y-%m-%dT%H:%M:%SZ")).total_seconds() > 6 * 3600
    except Exception: pass
    out["ok"] = prev_ok if (same and not stale) else datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(OUT, "w", encoding="utf-8") as f: json.dump(out, f, indent=1); f.write("\n")
    print("buyers written:", len(buyers), "early access:", early, "launched:", launched, "build:", out["build"])


def preorders(cfg):
    """Read-only (2027-01-01, Chase delay): list game + add-on payments since env SINCE (default 2027-01-01T05:00:00Z =
    midnight ET Jan 1) with masked email, amount, status and refund state. Changes nothing (no store write)."""
    since = os.environ.get("SINCE", "").strip() or "2027-01-01T05:00:00Z"
    pays = fetch_payments(cfg["location"], since)
    aprice = int(cfg.get("addon_price_cents") or 150)
    gp = game_prices(cfg)
    cand = [p for p in pays if p.get("amount_money", {}).get("amount") in gp | {aprice}]
    orders = fetch_orders(cfg["location"], [p.get("order_id") for p in cand])

    def mask(e):
        e = norm_email(e)
        if not e: return "(no email)"
        u, d = e.split("@", 1)
        return (u[:1] + "***" + (u[-1:] if len(u) > 2 else "")) + "@" + d

    print("payments at location %s since %s: %d total" % (cfg["location"], since, len(pays)))
    n_game = n_paid = 0
    for p in pays:
        amt = (p.get("amount_money") or {}).get("amount")
        kind = "game" if (amt in gp and is_item_payment(p, cfg, orders)) else ("addon" if amt == aprice and addon_of(p, cfg, orders) else "other")
        e = p.get("buyer_email_address")
        if not e and p.get("customer_id") and kind != "other":
            _, cu = sq("GET", "customers/" + p["customer_id"], soft=True)
            e = ((cu or {}).get("customer") or {}).get("email_address")
        ok = paid(p, cfg, amt)
        if kind == "game":
            n_game += 1; n_paid += ok
        print("  %s | %s | $%.2f %s | status=%s card=%s | refunded=$%.2f | paid_unrefunded=%s | email=%s | receipt=%s" % (
            p.get("created_at"), kind, (amt or 0) / 100, (p.get("amount_money") or {}).get("currency"), p.get("status"),
            (p.get("card_details") or {}).get("status"), ((p.get("refunded_money") or {}).get("amount") or 0) / 100, ok,
            mask(e) if kind != "other" else "-", (p.get("receipt_number") or "")[:2] + "**" if p.get("receipt_number") else "-"))
    print("SUMMARY game payments since %s: %d; paid+unrefunded: %d" % (since, n_game, n_paid))


def selftest():
    """Known-answer vector shared with the game site's purchase page (site/purchase/store-verify.test.js)."""
    k, bid = derive(" Test.Buyer@Example.com ", "ab-12")
    box = seal(k, {"build": "godot-test", "files": [{"kind": "zip", "url": "https://example.invalid/a.zip"}]})
    print(json.dumps({"id": bid, "box": box}))


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "diagnose"
    if mode == "selftest": selftest(); sys.exit(0)
    if not os.environ.get("SQUARE_ACCESS_TOKEN", "").strip():
        print("::warning::SQUARE_ACCESS_TOKEN not set"); sys.exit(0)
    c = load_cfg()
    {"diagnose": diagnose, "create-location": create_location, "create-link": create_link,
     "create-addon-links": create_addon_links, "set-price": set_price, "sync": sync, "preorders": preorders}[mode](c)
