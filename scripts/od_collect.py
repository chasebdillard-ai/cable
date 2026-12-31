#!/usr/bin/env python3
"""On Demand HLS queue driver (2026-12-30), run by .github/workflows/od-hls-collect.yml (or by hand from the repo root).

State: queue.json on the prerelease "od-hls-queue" (never in git, so updating it never redeploys watch), merged onto
the seed list scripts/od_queue.json (priority order; add titles there):
  [{"s": slug, "u": source URL (as in catalog.json), "g": release tag or "", "c": 1080|720, "title": ...,
    "state": "queued"|"dispatched"|"done"|"failed"|"orphan", "tries": n, "disp": unix time}, ...]   (queue order = priority)

collect : every dispatched title whose <slug>.idx.json is on its release is checked (idx tag, playlist = idx, pack sizes
          = idx byte map, contiguous offsets, duration vs source and catalog, H.264 level <= 4.1, peak bitrate, first/last/
          random segments read back from the pack as TS), then od/<slug>/{idx.json,index.m3u8,master.m3u8} are written and
          the exact source URL is replaced by https://watch.cable-tv.workers.dev/od/<slug>/index.m3u8 in catalog.json,
          live.json, adds.json, lite.json. Addresses never change once written.
dispatch: keeps od-hls-batch.yml fed: when fewer than LOW of its jobs are queued/running, the next titles (queue order) go
          out as one run (<= 100 titles, one release per <= 120 titles). A title whose run is long over without a result
          is sent again once; a second miss marks it failed (reported, never retried automatically).
usage: od_collect.py [collect] [dispatch] [--dry] [--nosave]       env GH_TOKEN (Actions) or an authenticated proxy (local)
"""
import json, os, re, sys, time, random, subprocess, urllib.request

REPO = os.environ.get("GITHUB_REPOSITORY", "chasebdillard-ai/cable")
API = "https://api.github.com/repos/" + REPO
DL = "https://github.com/%s/releases/download/" % REPO
BASE = "https://watch.cable-tv.workers.dev/od/"
PER_RELEASE, PER_RUN, LOW, STALE = 120, 100, 30, 26 * 3600
DRY = "--dry" in sys.argv


def curl(args, data=None, binary=False):
    h = ["-H", "Accept: application/vnd.github+json"]
    if os.environ.get("GH_TOKEN"):
        h += ["-H", "Authorization: Bearer " + os.environ["GH_TOKEN"]]
    r = subprocess.run(["curl", "-sSL", "--retry", "3", "--max-time", "300"] + h + args, input=data, capture_output=True, timeout=400)
    if r.returncode:
        raise RuntimeError("curl %s rc=%d %s" % (args[-1][:120], r.returncode, r.stderr[:200]))
    return r.stdout if binary else r.stdout.decode()


def api(path, method="GET", body=None):
    a = ["-X", method] if method != "GET" else []
    if body is not None:
        a += ["-H", "Content-Type: application/json", "--data-binary", "@-"]
    out = curl(a + [API + path], data=json.dumps(body).encode() if body is not None else None)
    return json.loads(out) if out.strip() else {}


def assets(tag):
    rel = api("/releases/tags/" + tag)
    if "id" not in rel:
        return None, {}
    a, page = {}, 1
    while True:
        lst = api("/releases/%d/assets?per_page=100&page=%d" % (rel["id"], page))
        for x in lst:
            a[x["name"]] = x
        if len(lst) < 100:
            return rel, a
        page += 1


def fetch(url, rng=None):
    a = ["-H", "Range: bytes=%d-%d" % rng] if rng else []
    return curl(a + ["-A", "cable-od-collect", url], binary=True)


def load_queue():
    """state from the release, merged onto the seed list scripts/od_queue.json (its order = priority; new titles are
    added to the queue by adding them to the seed)"""
    rel, a = assets("od-hls-queue")
    st = json.loads(fetch(DL + "od-hls-queue/queue.json")) if "queue.json" in a else []
    seed = json.load(open("scripts/od_queue.json")) if os.path.exists("scripts/od_queue.json") else []
    by = {r["s"]: r for r in st}
    q = []
    for r in seed:
        x = by.pop(r["s"], None)
        q.append(x if x else dict(r, state=r.get("state", "queued")))
    q += list(by.values())
    return rel, q


def save_queue(rel, q):
    if DRY or "--nosave" in sys.argv:
        return
    p = "/tmp/queue.json"
    json.dump(q, open(p, "w"), separators=(",", ":"))
    if os.environ.get("GH_TOKEN") and subprocess.run(["which", "gh"], capture_output=True).returncode == 0:
        subprocess.run(["gh", "release", "upload", "od-hls-queue", p, "--clobber", "-R", REPO], check=True)
    else:  # local: delete + re-upload through the API
        _, a = assets("od-hls-queue")
        if "queue.json" in a:
            curl(["-X", "DELETE", API + "/releases/assets/%d" % a["queue.json"]["id"]])
        curl(["-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@" + p,
              "https://uploads.github.com/repos/%s/releases/%d/assets?name=queue.json" % (REPO, rel["id"])])


def check_title(s, tag, A, cat_dur):
    idx = json.loads(fetch(DL + tag + "/" + s + ".idx.json"))
    pl = fetch(DL + tag + "/" + s + ".index.m3u8").decode()
    ms = fetch(DL + tag + "/" + s + ".master.m3u8").decode()
    info = json.loads(fetch(DL + tag + "/" + s + ".info.json"))
    assert idx.get("t") == tag, "idx tag %r" % idx.get("t")
    n = len(idx["s"])
    assert re.findall(r"^s\d{4,5}\.ts$", pl, re.M) == ["s%04d.ts" % i for i in range(n)], "playlist != idx"
    assert pl.rstrip().endswith("#EXT-X-ENDLIST"), "no ENDLIST"
    for pi, pn in enumerate(idx["f"]):
        end = max(e[1] + e[2] for e in idx["s"] if e[0] == pi)
        assert pn in A and A[pn]["size"] == end and A[pn]["state"] == "uploaded", "pack %s size/state" % pn
    for a_, b_ in zip(idx["s"], idx["s"][1:]):
        assert a_[0] != b_[0] or b_[1] == a_[1] + a_[2], "gap in pack"
    hd = info["hls_dur"]
    assert abs(hd - info["src_dur"]) <= max(3, 0.01 * info["src_dur"]), "duration vs source"
    if cat_dur:
        assert abs(hd - cat_dur) <= max(30, 0.03 * cat_dur), "duration %s vs catalog %s" % (hd, cat_dur)
    assert info["codecs"].startswith("avc1.") and int(info["codecs"][9:11], 16) <= 41, "codec " + info["codecs"]
    assert info["peak_bps"] <= 4500000, "peak %d" % info["peak_bps"]
    for k in sorted({0, n - 1, random.randrange(n), random.randrange(n)}):
        p_, o_, l_ = idx["s"][k]
        b = fetch(DL + tag + "/" + idx["f"][p_], (o_, o_ + l_ - 1))
        assert len(b) == l_ and l_ % 188 == 0 and b[0] == 0x47, "segment %d not TS" % k
    return idx, pl, ms, info


def collect(q):
    C = json.load(open("catalog.json", encoding="utf-8"))
    dur = {}
    for x in C["v"]:
        if x and isinstance(x[0], str):
            dur.setdefault(x[0], x[2] or 0)
    swaps, log = {}, []
    # "done" without od/<slug>/ = its commit never landed (push lost a race): fetch it again
    todo = lambda r: r.get("state") == "dispatched" or (r.get("state") == "done" and not os.path.exists("od/%s/idx.json" % r["s"]))
    tags = sorted({r["g"] for r in q if todo(r) and r.get("g")})
    for tag in tags:
        rel, A = assets(tag)
        for r in q:
            if r.get("g") != tag or not todo(r) or (r["s"] + ".idx.json") not in A:
                continue
            try:
                idx, pl, ms, info = check_title(r["s"], tag, A, dur.get(r["u"], 0))
            except Exception as e:
                r["state"], r["err"] = "failed", str(e)[:200]
                log.append("FAIL %s %s" % (r["s"], e))
                continue
            d = "od/" + r["s"]
            if not DRY:
                os.makedirs(d, exist_ok=True)
                json.dump(idx, open(d + "/idx.json", "w"), separators=(",", ":"))
                open(d + "/index.m3u8", "w").write(pl)
                open(d + "/master.m3u8", "w").write(ms)
            swaps[r["u"]] = BASE + r["s"] + "/index.m3u8"
            r["state"], r["res"], r["avg"] = "done", info["res"], info["avg_bps"]
            log.append("OK   %s %d segs %s %.2f Mbps" % (r["s"], len(idx["s"]), info["res"], info["avg_bps"] / 1e6))
    # titles already committed whose URL is still in the data (a parallel edit put it back): swap again
    for r in q:
        if r.get("state") == "done" and os.path.exists("od/%s/idx.json" % r["s"]):
            swaps.setdefault(r["u"], BASE + r["s"] + "/index.m3u8")
    rx = re.compile(r'"(https?://[^"\\]*)"')
    hit = set()
    for fn in ("catalog.json", "live.json", "adds.json", "lite.json"):
        if not os.path.exists(fn):
            continue
        t = open(fn, encoding="utf-8").read()

        def f(m):
            nw = swaps.get(m.group(1))
            if nw is None:
                return m.group(0)
            hit.add(m.group(1))
            return '"' + nw + '"'
        t2 = rx.sub(f, t)
        if t2 != t and not DRY:
            open(fn, "w", encoding="utf-8").write(t2)
    data = "".join(open(f, encoding="utf-8").read() for f in ("catalog.json", "live.json") if os.path.exists(f))
    for r in q:  # finished: in use, or its source URL was replaced by another fix meanwhile (orphan, od/ files unused)
        if r.get("state") == "done" and not r.get("swapped"):
            if r["u"] in hit or (BASE + r["s"] + "/index.m3u8") in data:
                r["swapped"] = 1
            elif r["u"] in swaps:
                r["state"] = "orphan"
    return log


def active_jobs():
    n = 0
    for st in ("queued", "in_progress"):
        runs = api("/actions/workflows/od-hls-batch.yml/runs?status=%s&per_page=20" % st).get("workflow_runs", [])
        for run in runs:
            page = 1
            while True:
                js = api("/actions/runs/%d/jobs?per_page=100&page=%d" % (run["id"], page)).get("jobs", [])
                n += sum(1 for j in js if j["status"] != "completed" and j["name"] != "prep")
                if len(js) < 100:
                    break
                page += 1
    return n


def dispatch(q):
    now = time.time()
    for r in q:  # a run that is long over without a result: once more, then failed
        if r.get("state") == "dispatched" and now - r.get("disp", now) > STALE:
            if r.get("tries", 1) >= 2:
                r["state"], r["err"] = "failed", "no result after 2 runs"
            else:
                r["state"] = "queued"
    act = active_jobs()
    if act >= LOW:
        return "busy (%d jobs)" % act
    used = {}
    for r in q:
        if r.get("g"):
            used[r["g"]] = used.get(r["g"], 0) + 1
    data = "".join(open(f, encoding="utf-8").read() for f in ("catalog.json", "live.json") if os.path.exists(f))
    items = []
    for r in q:
        if r.get("state", "queued") != "queued":
            continue
        if '"%s"' % r["u"] not in data:  # another fix replaced or removed this file meanwhile: nothing to encode
            r["state"] = "gone"
            continue
        if not r.get("g"):
            k = 1
            while used.get("od-hls-%02d" % k, 0) >= PER_RELEASE:
                k += 1
            r["g"] = "od-hls-%02d" % k
            used[r["g"]] = used.get(r["g"], 0) + 1
        items.append({"s": r["s"], "u": r["u"], "g": r["g"], "m": "auto", "c": r.get("c", 1080)})
        if len(items) >= PER_RUN or len(json.dumps(items)) > 55000:
            break
    if not items:
        return "queue empty"
    if not DRY:
        api("/actions/workflows/od-hls-batch.yml/dispatches", "POST",
            {"ref": "main", "inputs": {"items": json.dumps(items, separators=(",", ":")), "parallel": "18"}})
        sent = {i["s"] for i in items}
        for r in q:
            if r["s"] in sent:
                r["state"], r["disp"], r["tries"] = "dispatched", int(now), r.get("tries", 0) + 1
    return "dispatched %d (had %d jobs)" % (len(items), act)


def main():
    rel, q = load_queue()
    if not q:
        print("queue.json empty or missing")
        return
    if "collect" in sys.argv:
        for line in collect(q):
            print(line)
    if "dispatch" in sys.argv:
        print(dispatch(q))
    save_queue(rel, q)
    st = {}
    for r in q:
        st[r.get("state", "queued")] = st.get(r.get("state", "queued"), 0) + 1
    print("queue:", json.dumps(st))


if __name__ == "__main__":
    main()
