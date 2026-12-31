#!/usr/bin/env python3
"""Golden Cable Card -> NBC prime time (Cable Collectibles, 2026-12-25, Chase).

A Golden Cable Card winner picks any On Demand movie; Chase approves it on /studio/play/. This script (run by
.github/workflows/golden-nbc.yml every 15 minutes, and at once when cable-play dispatches it on approval) takes each
approved pick from cable-play GET /svc/cards/approved, checks the movie (in catalog.json, a movie not an episode, a
direct https file, not After Dark / adult, not YouTube, not in dead.json, answering over HTTP), and books it in the
next open NBC 8 PM ET slot as a live.json ov special:
  - open = no other Golden Cable Card movie and no one-off NBC special overlaps 8 PM..end that night. NBC's regular
    rotation specials (nbc-pt-*, Night Court nc*, Conan, SNL blocks) are not protected: they slide later that night,
    the way CBS's schedule makes room for Orange Is the New Black.
  - first night considered = today + LEAD_DAYS (2), so the guide, the Roku data and the winner have time.
Then build_data.py rebuilds data/, the commit is pushed to main, cable-play is told (POST /svc/cards/scheduled
{gid,start,end,commit}) so the winner sees the date and time, and roku-v2.yml is dispatched.
A pick that can't air goes back to the winner (POST /svc/cards/repick {gid,reason}).

Env: PLAY_URL (default https://cable-play.cable-tv.workers.dev), SCHED_KEY (Worker secret, repo secret).
Flags: --dry (print, write nothing, tell nobody), --input FILE (approved list as JSON instead of the API),
       --no-net (skip the HTTP check of the movie file), --no-push (edit + build, no commit/push/callback).
"""
import argparse, datetime, json, os, re, subprocess, sys, urllib.request, urllib.error, zoneinfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ET = zoneinfo.ZoneInfo("America/New_York")
LEAD_DAYS = 2
SEARCH_DAYS = 120
ROTATION = re.compile(r"^hls:nbc-(pt-|nc\d|conan|snl)")  # NBC's regular rotation: may slide
GOLD = "hls:nbc-golden-"


def api(method, path, body=None):
    url = os.environ.get("PLAY_URL", "https://cable-play.cable-tv.workers.dev") + path
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body is not None else None, method=method,
                                 headers={"X-Sched-Key": os.environ.get("SCHED_KEY", ""), "Content-Type": "application/json", "User-Agent": "cable-golden-nbc"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b"null")


def plain_title(t):
    return re.sub(r"\s*\((19|20)\d\d\)\s*$", "", t or "").strip()


def check_movie(cat, dead, t, net):
    v = cat["v"]
    i = t.get("i", -1)
    if not (isinstance(i, int) and 0 <= i < len(v)):
        return None, "That movie isn't in On Demand anymore. Pick another one."
    r = v[i]
    url, title, dur = r[0], r[1], int(r[2] or 0)
    if plain_title(title).lower() != plain_title(t.get("title")).lower():
        return None, "That movie isn't in On Demand anymore. Pick another one."
    if r[4] is not None and r[4] >= 0 or r[7] == "E":
        return None, "Golden picks are movies. Pick a movie from On Demand."
    if not isinstance(url, str) or not re.match(r"^https://", url) or url.endswith("#ad") or re.search(r"youtube|youtu\.be", url):
        return None, "That one can't air on NBC. Pick another movie."
    if url in dead:
        return None, "That movie isn't playable right now. Pick another one."
    if not (20 * 60 <= dur <= 5 * 3600):
        return None, "That one can't air on NBC. Pick another movie."
    if net:
        try:
            req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "cable-golden-nbc"})
            with urllib.request.urlopen(req, timeout=25) as x:
                if x.status >= 400:
                    raise urllib.error.URLError("status %s" % x.status)
        except Exception as e:  # IA redirects to a data node; any failure = not playable now
            return None, "That movie isn't playable right now. Pick another one."
    return dict(i=i, url=url, title=plain_title(title), year=r[8] or 0, dur=dur), None


def next_slot(ov, dur, booked, today):
    nbc = [o for o in ov if o.get("ch") == "nbc"]
    for k in range(LEAD_DAYS, LEAD_DAYS + SEARCH_DAYS):
        d = today + datetime.timedelta(days=k)
        s = int(datetime.datetime(d.year, d.month, d.day, 20, 0, tzinfo=ET).timestamp())
        e = s + dur
        clash = [o for o in nbc if o["start"] < e and o["end"] > s and (o["vid"].startswith(GOLD) or not ROTATION.match(o["vid"]))]
        if clash or any(b0 < e and b1 > s for b0, b1 in booked):
            continue
        return s, e
    return None


def place(ov, entry):
    """Insert the movie; slide NBC rotation specials that overlap it (and any they then overlap) later."""
    others = sorted([o for o in ov if o.get("ch") == "nbc" and o["end"] > entry["start"]], key=lambda o: o["start"])
    ov.append(entry)
    moved, prev_end = [], entry["end"]
    for o in others:
        if o["start"] < prev_end:
            if not ROTATION.match(o["vid"]):
                raise RuntimeError("would move a protected special: " + o["vid"])
            dl = prev_end - o["start"]
            o["start"] += dl
            o["end"] += dl
            moved.append(o["vid"])
        prev_end = max(prev_end, o["end"])
    ov.sort(key=lambda o: o["start"])
    return moved


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--input")
    ap.add_argument("--no-net", action="store_true")
    ap.add_argument("--no-push", action="store_true")
    ap.add_argument("--today")
    a = ap.parse_args()
    data = json.load(open(a.input)) if a.input else api("GET", "/svc/cards/approved")
    todo = data.get("approved") or []
    if not todo:
        print("no approved Golden picks")
        return 0
    booked = [(b["slot_start"], b["slot_end"]) for b in data.get("booked") or []]
    os.chdir(ROOT)
    raw = open("live.json", encoding="utf-8").read()
    live = json.loads(raw)
    cat = json.load(open("catalog.json", encoding="utf-8"))
    dj = json.load(open("dead.json", encoding="utf-8"))
    dead = set(dj if isinstance(dj, list) else (dj.get("urls") or list(dj.keys())))
    today = datetime.date.fromisoformat(a.today) if a.today else datetime.datetime.now(ET).date()
    done, repick = [], []
    for t in todo:
        vid = GOLD + t["id"]
        have = [o for o in live["ov"] if o.get("vid") == vid]
        if have:  # already in live.json (an earlier run pushed but couldn't call back): just report it
            done.append((t, have[0]["start"], have[0]["end"], []))
            continue
        mv, why = check_movie(cat, dead, t, not a.no_net)
        if not mv:
            repick.append((t, why))
            continue
        slot = next_slot(live["ov"], mv["dur"], booked, today)
        if not slot:
            print("no open NBC 8 PM slot in the next %d days for %s" % (SEARCH_DAYS, t["id"]))
            continue
        s, e = slot
        entry = dict(ch="nbc", vid=vid, title=mv["title"], ep="Golden Cable Card Movie \u00b7 a viewer's pick", src="NBC", start=s, end=e, hls=[mv["url"]],
                     nosub=True, epsub=True, manual=True, vod=True, yr=mv["year"],
                     desc="Tonight's NBC movie was picked by a Cable+ member who pulled the Golden Cable Card from a Cable Collectibles pack.")
        moved = place(live["ov"], entry)
        booked.append((s, e))
        done.append((t, s, e, moved))
    f = lambda x: datetime.datetime.fromtimestamp(x, ET).strftime("%a %b %-d, %Y %-I:%M %p ET")
    for t, s, e, moved in done:
        print("BOOK", t["id"], t.get("title"), f(s), "->", f(e), "| slid:", len(moved))
    for t, why in repick:
        print("REPICK", t["id"], t.get("title"), why)
    if a.dry:
        return 0
    new = [d for d in done if not any(o.get("vid") == GOLD + d[0]["id"] for o in json.loads(raw)["ov"])]
    commit = ""
    if new:
        open("live.json", "w", encoding="utf-8").write(json.dumps(live, ensure_ascii=False, separators=(",", ":")) + ("\n" if raw.endswith("\n") else ""))
        subprocess.run([sys.executable, "scripts/build_data.py"], check=True)
        subprocess.run([sys.executable, "scripts/build_data.py", "--check"], check=True)
        if a.no_push:
            return 0
        names = ", ".join("%s (%s)" % (d[0].get("title"), datetime.datetime.fromtimestamp(d[1], ET).strftime("%-m/%-d")) for d in new)
        subprocess.run(["git", "add", "live.json", "data", "index.html", "classic/index.html"], check=True)
        subprocess.run(["git", "commit", "-q", "-m", "NBC: Golden Cable Card movie at 8 PM ET \u2014 " + names], check=True)
        ok = subprocess.run(["git", "push", "-q", "origin", "HEAD:main"]).returncode == 0
        if not ok:
            print("push failed (main moved); the workflow retries from a fresh checkout")
            return 3
        commit = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    if a.no_push:
        return 0
    for t, s, e, moved in done:
        api("POST", "/svc/cards/scheduled", {"gid": t["id"], "start": s, "end": e, "commit": commit})
    for t, why in repick:
        api("POST", "/svc/cards/repick", {"gid": t["id"], "reason": why})
    if new and os.environ.get("GH_TOKEN"):
        subprocess.run(["gh", "workflow", "run", "roku-v2.yml", "--ref", "main"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
