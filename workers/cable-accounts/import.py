#!/usr/bin/env python3
"""Import Supabase auth.users (+ public.profiles) into the cable-accounts Worker.

usage: import.py USERS.(json|csv) [--profiles PROFILES.(json|csv)] [--url https://cable-accounts.cable-tv.workers.dev]
                 [--key-file /workspace/work/cfaccounts/.admin_key] [--batch 200] [--dry-run]

USERS rows need: id, email, encrypted_password (bcrypt $2a$...), created_at, raw_user_meta_data (object or JSON string);
optional: phone, last_sign_in_at, email_confirmed_at. PROFILES rows: id, display_name, phone, card_number, stars, created_at.
Accepts a JSON array, {"rows":[...]}, Supabase SQL-editor JSON, or CSV with a header row.
Upserts by id (Supabase UUID stays the account id; bcrypt hashes stay, so old passwords keep working). Re-running is safe:
an account whose password was already upgraded/changed on Cloudflare keeps it. Prints counts only, never rows or secrets.

Export SQL (Supabase SQL editor or Management API /database/query; save each result as JSON or CSV):
  select id, email, phone, encrypted_password, created_at, last_sign_in_at, email_confirmed_at, raw_user_meta_data
    from auth.users where deleted_at is null and encrypted_password is not null and encrypted_password <> '' order by created_at;
  select id, display_name, phone, card_number, stars, created_at from public.profiles order by created_at;
"""
import argparse, csv, json, sys, urllib.request, urllib.error

def load(path):
    if path.lower().endswith(".csv"):
        with open(path, newline="", encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        for r in rows:
            for k, v in list(r.items()):
                if v == "": r[k] = None
            md = r.get("raw_user_meta_data")
            if isinstance(md, str):
                try: r["raw_user_meta_data"] = json.loads(md)
                except ValueError: r["raw_user_meta_data"] = {}
            if r.get("stars") not in (None, ""):
                try: r["stars"] = int(r["stars"])
                except ValueError: pass
        return rows
    with open(path, encoding="utf-8") as f:
        j = json.load(f)
    if isinstance(j, dict):
        for k in ("rows", "data", "result"):
            if isinstance(j.get(k), list): return j[k]
        raise SystemExit(f"{path}: no row list found")
    return j

def post(url, key, payload):
    req = urllib.request.Request(url.rstrip("/") + "/admin/import", data=json.dumps(payload).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "X-Admin-Key": key, "User-Agent": "cable-accounts-import/1"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        raise SystemExit(f"import failed: HTTP {e.code} {e.read()[:300].decode(errors='replace')}")

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("users"); ap.add_argument("--profiles")
    ap.add_argument("--url", default="https://cable-accounts.cable-tv.workers.dev")
    ap.add_argument("--key-file", default="/workspace/work/cfaccounts/.admin_key")
    ap.add_argument("--batch", type=int, default=200); ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    users = load(a.users); prof = load(a.profiles) if a.profiles else []
    pmap = {str(p.get("id", "")).lower(): p for p in prof}
    bad = [u for u in users if not str(u.get("encrypted_password") or "").startswith("$2")]
    print(f"users: {len(users)}  profiles: {len(prof)}  without bcrypt hash (will be skipped): {len(bad)}")
    if a.dry_run: return
    key = open(a.key_file).read().strip()
    tot = {"received": 0, "inserted": 0, "updated": 0, "skipped": 0}; total = None
    for i in range(0, len(users), a.batch):
        chunk = users[i:i + a.batch]
        res = post(a.url, key, {"users": chunk, "profiles": [pmap[str(u.get("id", "")).lower()] for u in chunk if str(u.get("id", "")).lower() in pmap]})
        for k in ("received", "inserted", "updated"): tot[k] += res.get(k, 0)
        tot["skipped"] += len(res.get("skipped", []))
        for s in res.get("skipped", []): print("skipped", s.get("id"), s.get("why"))
        total = res.get("total")
        print(f"batch {i // a.batch + 1}: {res.get('inserted', 0)} new, {res.get('updated', 0)} updated, {len(res.get('skipped', []))} skipped")
    print("done:", json.dumps(tot), "accounts in store:", total)

if __name__ == "__main__":
    main()
