#!/usr/bin/env python3
"""Cable wipe guard: detect a push that guts the repo and revert it.

Used two ways:
  * GitHub Actions tripwire (.github/workflows/wipe-tripwire.yml):
        python3 scripts/wipe_guard.py push <before_sha> <after_sha>
  * External watchdog (Hark sandbox, /workspace/work/guard/watchdog.sh):
        python3 wipe_guard.py watchdog [--dry-run]

Everything goes through the GitHub REST API (trees only, no blobs), so it never
needs a checkout. Auth: $GITHUB_TOKEN if set (Actions); otherwise no header
(the Hark sandbox gateway adds the user's token on the wire).

Exit codes
  0   healthy (nothing to do)
  10  repo was gutted and a revert commit was pushed
  11  dry run: would have reverted
  20  repo is broken but no single mass-deletion commit to revert (needs a human)
  21  revert attempted but the push was refused (main moved / permissions)
  30  repo healthy but live site failing (Cloudflare / build problem)
  2   could not check (network/API error)
"""
import calendar, json, os, sys, time, urllib.request, urllib.error

OWNER, REPO = "chasebdillard-ai", "cable"
API = f"https://api.github.com/repos/{OWNER}/{REPO}"
LIVE = "https://watch.cable-tv.workers.dev"
CRITICAL = ["wrangler.jsonc", "workers/watch/worker.js", "version.js", "livesync.js",
            "index.html", "data/live-core.json", "roku/v2/guide.json"]
# 2026-12-31 launch: index.html is the small Prism root page (loads preview/*); the old app's big page (with the
# <!--cable-data--> block) moved to classic/index.html. Once classic/index.html exists it is critical and size-guarded.
CLASSIC = "classic/index.html"
MIN_FILES = 8000
MAX_DELETES = 500
HARK = {"name": "Hark", "email": "hark@users.noreply.github.com"}


def api(method, path, body=None, tries=3):
    url = path if path.startswith("http") else API + path
    data = json.dumps(body).encode() if body is not None else None
    for i in range(tries):
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Accept", "application/vnd.github+json")
        req.add_header("User-Agent", "cable-wipe-guard")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        tok = os.environ.get("GITHUB_TOKEN")
        if tok:
            req.add_header("Authorization", "Bearer " + tok)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.status, json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            txt = e.read().decode("utf-8", "replace")
            if e.code >= 500 and i < tries - 1:
                time.sleep(3); continue
            try:
                return e.code, json.loads(txt)
            except Exception:
                return e.code, {"message": txt[:300]}
        except Exception as e:  # network
            if i < tries - 1:
                time.sleep(3); continue
            return 0, {"message": str(e)}


_tree_cache = {}
_sizes = {}


def commit(sha):
    if len(sha) < 40:
        st, c = api("GET", f"/commits/{sha}")
        if st == 200:
            sha = c["sha"]
    st, c = api("GET", f"/git/commits/{sha}")
    if st != 200:
        raise RuntimeError(f"commit {sha}: {st} {c.get('message')}")
    return c


def tree_files(commit_sha):
    """{path: (mode, blob_sha)} for every file in the commit's tree."""
    if commit_sha in _tree_cache:
        return _tree_cache[commit_sha]
    cobj = commit(commit_sha)
    commit_sha = cobj["sha"]
    tsha = cobj["tree"]["sha"]
    st, t = api("GET", f"/git/trees/{tsha}?recursive=1")
    if st != 200:
        raise RuntimeError(f"tree {tsha}: {st} {t.get('message')}")
    if t.get("truncated"):
        raise RuntimeError("tree listing truncated by GitHub; cannot judge safely")
    files = {e["path"]: (e["mode"], e["sha"]) for e in t["tree"] if e["type"] in ("blob", "commit")}
    _sizes[id(files)] = {e["path"]: e.get("size", 0) for e in t["tree"] if e["type"] == "blob"}
    _tree_cache[commit_sha] = files
    return files


def health(files):
    problems = [f"missing {p}" for p in CRITICAL if p not in files]
    if CLASSIC in files and "preview/app.js" not in files:   # the Prism root page loads preview/app.js
        problems.append("missing preview/app.js")
    if len(files) < MIN_FILES:
        problems.append(f"only {len(files)} files (< {MIN_FILES})")
    sz = _sizes.get(id(files), {})
    if CLASSIC in sz:   # after the launch: Prism root (small) + classic (big)
        if sz[CLASSIC] < 40000:
            problems.append(f"{CLASSIC} only {sz[CLASSIC]} bytes")
        if "index.html" in sz and sz["index.html"] < 5000:
            problems.append(f"index.html only {sz['index.html']} bytes")
    elif "index.html" in sz and sz["index.html"] < 40000:
        problems.append(f"index.html only {sz['index.html']} bytes")
    if "roku/v2/guide.json" in sz and sz["roku/v2/guide.json"] < 50000:
        problems.append(f"roku/v2/guide.json only {sz['roku/v2/guide.json']} bytes")
    return problems


def gutted(before, after):
    """Why the change before->after is a wipe (empty list = fine)."""
    b, a = tree_files(before), tree_files(after)
    deleted = [p for p in b if p not in a]
    why = []
    if len(deleted) > MAX_DELETES:
        why.append(f"deletes {len(deleted)} files")
    lost = [p for p in CRITICAL if p in b and p not in a]
    # after the launch: losing classic/index.html is a wipe only while the root is still the small Prism page
    # (a rollback that puts the old big page back at index.html removes classic/ on purpose)
    asz = _sizes.get(id(a), {})
    if CLASSIC in b and CLASSIC not in a and asz.get("index.html", 0) < 40000:
        lost.append(CLASSIC)
    if "preview/app.js" in b and "preview/app.js" not in a and CLASSIC in a:
        lost.append("preview/app.js")
    if lost:
        why.append("removes " + ", ".join(lost))
    return why, deleted


def build_revert(before, after, tip):
    """Tree entries that undo before->after on top of tip, keeping later changes."""
    b, a, t = tree_files(before), tree_files(after), tree_files(tip)
    entries = []
    for p, (mode, sha) in b.items():
        if p not in a:                       # deleted by the bad push
            if p not in t:                   # ...and still missing at tip
                entries.append({"path": p, "mode": mode, "type": "commit" if mode == "160000" else "blob", "sha": sha})
        elif a[p] != (mode, sha) and t.get(p) == a[p]:   # changed, untouched since
            entries.append({"path": p, "mode": mode, "type": "commit" if mode == "160000" else "blob", "sha": sha})
    for p in a:
        if p not in b and t.get(p) == a[p]:  # added by the bad push, untouched since
            entries.append({"path": p, "mode": a[p][0], "type": "blob", "sha": None})
    return entries


def push_revert(before, after, why, dry):
    st, ref = api("GET", "/git/ref/heads/main")
    if st != 200:
        raise RuntimeError(f"ref: {st}")
    tip = ref["object"]["sha"]
    entries = build_revert(before, after, tip)
    print(f"revert {after[:7]} (base {before[:7]}) on tip {tip[:7]}: {len(entries)} tree entries")
    if not entries:
        print("nothing left to revert at tip"); return 0
    if dry:
        return 11
    base_tree = commit(tip)["tree"]["sha"]
    st, nt = api("POST", "/git/trees", {"base_tree": base_tree, "tree": entries})
    if st != 201:
        print("tree create refused:", st, nt.get("message")); return 21
    msg = (f"Revert {after[:7]}: automatic wipe guard ({'; '.join(why)}). "
           f"Restores what that push removed from {before[:7]}, keeps later commits.")
    now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    st, nc = api("POST", "/git/commits", {"message": msg, "tree": nt["sha"], "parents": [tip],
                                          "author": dict(HARK, date=now), "committer": dict(HARK, date=now)})
    if st != 201:
        print("commit create refused:", st, nc.get("message")); return 21
    st, r = api("PATCH", "/git/refs/heads/main", {"sha": nc["sha"], "force": False})
    if st != 200:
        print("ref update refused:", st, r.get("message")); return 21
    print("pushed revert", nc["sha"])
    after_files = tree_files(nc["sha"])
    print("post-revert health:", health(after_files) or "OK", len(after_files), "files")
    return 10


def open_issue(title, body):
    st, r = api("POST", "/issues", {"title": title, "body": body})
    print("issue:", st, r.get("html_url") or r.get("message"))


def live_check():
    bad = []
    for path in ["/", "/classic/", "/version.js", "/livesync.js", "/data/live-core.json", "/roku/v2/guide.json"]:
        url = f"{LIVE}{path}?wg={int(time.time())}"
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "cable-wipe-guard", "Cache-Control": "no-cache"})
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read()
                if r.status != 200:
                    bad.append(f"{path} {r.status}")
                elif path == "/roku/v2/guide.json":
                    n = len(json.loads(body).get("ch", []))
                    if n < 400:
                        bad.append(f"{path} only {n} channels")
                elif path == "/" and (len(body) < 5000 or (b"preview/app.js" not in body and len(body) < 40000)):
                    bad.append(f"/ only {len(body)} bytes")   # Prism root (loads preview/app.js) or the old big page
                elif path == "/classic/" and len(body) < 40000:
                    bad.append(f"/classic/ only {len(body)} bytes")
        except urllib.error.HTTPError as e:
            bad.append(f"{path} {e.code}")
        except Exception as e:
            bad.append(f"{path} {type(e).__name__}")
    return bad


def mode_push(before, after):
    if set(before) == {"0"} or not before:
        print("new branch push; skip"); return 0
    c = commit(after)
    if "[allow-mass-delete]" in c.get("message", ""):
        print("commit opted out with [allow-mass-delete]"); return 0
    why, deleted = gutted(before, after)
    if not why:
        print(f"ok: push {before[:7]}..{after[:7]} deletes {len(deleted)} files"); return 0
    print("WIPE DETECTED:", "; ".join(why))
    rc = push_revert(before, after, why, dry=False)
    open_issue(f"Wipe guard reverted push {after[:7]}",
               f"A push to main ({before[:7]}..{after[:7]}, author {c['author']['name']} <{c['author']['email']}>, "
               f"message \"{c['message'].splitlines()[0]}\") {'; '.join(why)}.\n\n"
               f"The wipe guard {'pushed a revert' if rc == 10 else 'could NOT push a revert (rc %d)' % rc}. "
               f"Find what made this push and stop it; to delete many files on purpose put [allow-mass-delete] in the commit message.")
    return rc


def mode_watchdog(dry):
    live_bad = live_check()
    st, ref = api("GET", "/git/ref/heads/main")
    if st != 200:
        print("cannot read main:", st, ref.get("message")); return 2
    head = ref["object"]["sha"]
    head_bad = health(tree_files(head))
    print(f"HEAD {head[:7]} repo: {'; '.join(head_bad) or 'OK'} | live: {'; '.join(live_bad) or 'OK'}")
    if not head_bad:
        if live_bad:
            hc = commit(head)
            age = time.time() - calendar.timegm(time.strptime(hc["committer"]["date"], "%Y-%m-%dT%H:%M:%SZ"))
            if age < 600:
                print(f"live failing but HEAD is {int(age)}s old: deploy probably in progress"); return 0
            return 30
        return 0
    # Walk back to find the push that broke it.
    st, commits = api("GET", "/commits?sha=main&per_page=30")
    if st != 200:
        return 2
    for c in commits:
        sha = c["sha"]
        if not c["parents"]:
            break
        parent = c["parents"][0]["sha"]
        if health(tree_files(parent)):
            continue                      # parent already broken; keep walking back
        why, _ = gutted(parent, sha)
        if why:
            print(f"culprit {sha[:7]} \"{c['commit']['message'].splitlines()[0]}\" by {c['commit']['author']['email']}: {'; '.join(why)}")
            rc = push_revert(parent, sha, why, dry)
            if rc == 10:
                open_issue(f"Watchdog reverted wipe {sha[:7]}",
                           f"Hark's external watchdog found main broken ({'; '.join(head_bad)}) and reverted {sha[:7]} "
                           f"(\"{c['commit']['message'].splitlines()[0]}\", {c['commit']['author']['email']}): {'; '.join(why)}.")
            return rc
        break
    print("repo broken but no single mass-deletion commit found in the last 30")
    return 20


if __name__ == "__main__":
    try:
        if len(sys.argv) >= 4 and sys.argv[1] == "push":
            sys.exit(mode_push(sys.argv[2], sys.argv[3]))
        if len(sys.argv) >= 2 and sys.argv[1] == "watchdog":
            sys.exit(mode_watchdog("--dry-run" in sys.argv))
        if len(sys.argv) >= 4 and sys.argv[1] == "check":   # check <before> <after>, no writes
            why, d = gutted(sys.argv[2], sys.argv[3])
            print("wipe:" if why else "ok:", "; ".join(why) or f"{len(d)} deletions"); sys.exit(1 if why else 0)
        print(__doc__); sys.exit(2)
    except RuntimeError as e:
        print("ERROR:", e); sys.exit(2)
