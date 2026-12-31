#!/usr/bin/env python3
"""Cable profile avatar packs ("choose your icon"): preview/avatars/ + preview/config/avatars.json (2026-12-31).

Builds Netflix/HBO-style profile icons grouped into packs by show / brand:
  * TV packs: character images from the TVmaze cast endpoint (era stills of the character, not today's headshot;
    reality shows use the person image because they play themselves).
  * Wrestling packs: freely licensed photos from Wikimedia Commons (the wrestler's Commons category via Wikidata
    P373), picking the photo closest to the pack's era that shows exactly one clear face. Credits (author, licence,
    file page) are written to preview/avatars/credits.json - CC BY / BY-SA need them.
  * Cable Originals: simple Prism-coloured illustrated icons drawn here (neutral default set).
  * Kids: kid-show characters for Kids profiles.

Every icon: square, face-centred crop (YuNet face detector; centre-top crop for cartoons), subtle Prism rim + wash,
320x320 and 128x128 (Roku HD / small), PNG + WebP:
  preview/avatars/<pack>/<id>.png | .webp | _sm.png | _sm.webp
Ids are "<pack>.<slug>" and never change for a character, so saved profile choices persist across rebuilds.
Re-running keeps existing ids; to drop a bad pick add it to DROP, to force a different source add it to FORCE.

  python3 scripts/build_avatars.py                  # fetch (cached) + render + write avatars.json
  python3 scripts/build_avatars.py --sheet out.png  # also write a contact sheet
  python3 scripts/build_avatars.py --only wwf ecw     # rebuild some packs (merged into avatars.json)
  python3 scripts/build_avatars.py --candidates "Kurt Angle" --era 1999 --sheet c.png   # wrestler photo options
Cache (API answers + source images) lives outside the repo: $AVATAR_CACHE or /tmp/cable-avatars-cache.
Needs: pillow, numpy, opencv-python-headless (>=4.8, for cv2.FaceDetectorYN).
"""
import argparse, hashlib, io, json, math, os, re, sys, time, urllib.parse, urllib.request, urllib.error

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = os.path.join(ROOT, "preview", "avatars")
CONF = os.path.join(ROOT, "preview", "config", "avatars.json")
CACHE = os.environ.get("AVATAR_CACHE", "/tmp/cable-avatars-cache")
UA = {"User-Agent": "CableAvatarBuilder/1.0 (https://github.com/chasebdillard-ai/cable; hark@users.noreply.github.com)"}
YUNET = "https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx"
PRISM = [(255, 138, 61), (255, 46, 126), (123, 77, 255)]  # #FF8A3D #FF2E7E #7B4DFF (app.css Prism)
BIG, SMALL = 320, 128

# ----------------------------------------------------------------------------------------------- pack spec
# kind tv:   tvmaze show id(s); n = max icons; only = exact character names in order (else TVmaze cast order)
# kind ww:   wrestlers as (label, Commons file) - picked by hand on the contact sheet from the wrestler's Commons category
#            (+ "<cat> in <year>" subcats), closest to the pack's era with one clear face; --candidates lists options
# show = catalog series name (preview title key is "s:" + norm(name)); hub = preview/config/hubs.json id
PACKS = [
    {"pack": "originals", "title": "Cable Originals", "kind": "originals", "hub": None},
    {"pack": "kids", "title": "Kids", "kind": "mix", "hub": None, "kids": True, "items": [
        (713, "SpongeBob SquarePants"), (713, "Patrick Star"), (421, 'Thomas "Tommy" Pickles', "Tommy Pickles"),
        (421, 'Charles "Chuckie" Finster', "Chuckie Finster"),
        (6806, "Yakko Warner"), (6806, "Dot Warner"), (4484, "Buster Bunny"), (2565, "Timmy Turner"),
        (2557, "Kim Possible"), (590, "Pikachu"), (555, "Aang"), (4159, "Michelangelo")]},
    {"pack": "sopranos", "title": "The Sopranos", "kind": "tv", "tvm": [527], "show": "The Sopranos", "hub": "hbo", "n": 12,
     "only": ["Tony Soprano", "Carmela Soprano", "Christopher Moltisanti", "Paulie 'Walnuts' Gualtieri", "Silvio Dante",
              'Corrado "Junior" Soprano', "Dr. Jennifer Melfi", "Meadow Soprano", "Anthony Soprano",
              'Salvatore "Big Pussy" Bonpensiero', "Adriana La Cerva", 'Bobby "Bacala" Baccalieri', "Janice Soprano",
              "Livia Soprano", "Furio Giunta", 'Johnny "Sack" Sacrimoni'],
     },
    {"pack": "wwf", "title": "WWF Attitude Era", "kind": "ww", "era": 1999, "hub": "wrestling", "show": "WWF Superstars", "n": 12,
     "who": [
             ("Stone Cold Steve Austin", "File:Austinentrance.jpg"),
             ("The Rock", "File:Intercontinental Champion THE ROCK b.jpg"),
             ("The Undertaker", "File:*The Undertaker au Chili.jpg"),
             ("Mick Foley", "File:Mick Foley Photo Op GalaxyCon Oklahoma City 2024.jpg"),
             ("Triple H", "File:Triple H Relaxed Melbourne 10.11.2007.jpg"),
             ("Shawn Michaels", "File:Shawn Michaels (30045287538).jpg"),
             ("Kane", "File:Kane-Undertaker.jpg"),
             ("Chyna", "File:Chyna.jpg"),
             ("X-Pac", "File:X-Pac 111007.jpg"),
             ("Chris Jericho", "File:Chris Jericho .jpg"),
             ("Kurt Angle", "File:WON Wrestler of the Year Winners.jpg"),
             ("Lita", "File:Amy \"Lita\" Dumas.jpg")]},
    {"pack": "friends", "title": "Friends", "kind": "tv", "tvm": [431], "show": "Friends", "hub": "nbc", "n": 6},
    {"pack": "buffy", "title": "Buffy the Vampire Slayer", "kind": "tv", "tvm": [427], "show": "Buffy the Vampire Slayer", "hub": "upn", "n": 10},
    {"pack": "hardcorepawn", "title": "Hardcore Pawn & Pawn Stars", "kind": "tv", "tvm": [859, 5712, 534], "person": True,
     "show": "Hardcore Pawn", "hub": "ae", "n": 9},
    {"pack": "office", "title": "The Office", "kind": "tv", "tvm": [526], "show": "The Office (US)", "hub": "nbc", "n": 12},
    {"pack": "goldengirls", "title": "The Golden Girls", "kind": "tv", "tvm": [722, 7775], "show": "The Golden Girls", "hub": "nbc", "n": 6},
    {"pack": "dallas", "title": "Dallas", "kind": "tv", "tvm": [863], "show": "Dallas", "hub": "cbs", "n": 10},
    {"pack": "powerrangers", "title": "Mighty Morphin Power Rangers", "kind": "tv", "tvm": [794], "show": "Mighty Morphin Power Rangers",
     "hub": "powerrangers", "n": 10,
     "only": ["Jason Lee Scott", "Kimberly Hart", "Zack Taylor", "Trini Kwan", "Billy Cranston", "Tommy Oliver",
              "Farkas 'Bulk' Bulkmeier", "Eugene 'Skull' Skullovitch", "Rocky DeSantos", "Adam Park", "Aisha Campbell", "Kat Hillard"]},
    {"pack": "savedbythebell", "title": "Saved by the Bell", "kind": "tv", "tvm": [1252], "show": "Saved by the Bell", "hub": "nbc", "n": 9},
    {"pack": "marriedwithchildren", "title": "Married... with Children", "kind": "tv", "tvm": [499], "show": "Married... with Children", "hub": None, "n": 7},
    {"pack": "cheers", "title": "Cheers", "kind": "tv", "tvm": [553], "show": "Cheers", "hub": "nbc", "n": 10},
    {"pack": "charmed", "title": "Charmed", "kind": "tv", "tvm": [506], "show": "Charmed", "hub": "thewb", "n": 10},
    {"pack": "dawsonscreek", "title": "Dawson's Creek", "kind": "tv", "tvm": [845], "show": "Dawson's Creek", "hub": "thewb", "n": 9},
    {"pack": "boymeetsworld", "title": "Boy Meets World", "kind": "tv", "tvm": [683], "show": "Boy Meets World", "hub": "abc", "n": 10},
    {"pack": "breakingbad", "title": "Breaking Bad", "kind": "tv", "tvm": [169], "show": "Breaking Bad", "hub": None, "n": 10},
    {"pack": "familymatters", "title": "Family Matters", "kind": "tv", "tvm": [1250], "show": "Family Matters", "hub": "abc", "n": 10},
    {"pack": "mash", "title": "M*A*S*H", "kind": "tv", "tvm": [665], "show": "M*A*S*H", "hub": "cbs", "n": 10},
    {"pack": "smallville", "title": "Smallville", "kind": "tv", "tvm": [435], "show": "Smallville", "hub": "thewb", "n": 10},
    {"pack": "rugrats", "title": "Rugrats", "kind": "tv", "tvm": [421], "show": "Rugrats", "hub": "nick", "n": 12, "kids": True, "nick": True},
    {"pack": "spongebob", "title": "SpongeBob SquarePants", "kind": "tv", "tvm": [713], "show": "SpongeBob SquarePants", "hub": "nick", "n": 10, "kids": True},
    {"pack": "edneddy", "title": "Ed, Edd n Eddy", "kind": "tv", "tvm": [6428], "show": "Ed, Edd n Eddy", "hub": "cartoon", "n": 10, "kids": True},
    {"pack": "batmantas", "title": "Batman: The Animated Series", "kind": "tv", "tvm": [757], "show": "Batman: The Animated Series", "hub": "dc", "n": 12},
    {"pack": "xmen", "title": "X-Men '92", "kind": "tv", "tvm": [472], "show": "X-Men", "hub": "marvel", "n": 10},
    {"pack": "southpark", "title": "South Park", "kind": "tv", "tvm": [112], "show": "South Park", "hub": "comedycentral", "n": 12},
    {"pack": "kingofthehill", "title": "King of the Hill", "kind": "tv", "tvm": [115], "show": "King of the Hill", "hub": None, "n": 10},
    {"pack": "ecw", "title": "ECW", "kind": "ww", "era": 1998, "hub": "wrestling", "show": "ECW Hardcore TV", "n": 12,
     "who": [
             ("Sabu", "File:Sabu 2008.jpg"),
             ("Rob Van Dam", "File:RobVanDam.jpg"),
             ("Tommy Dreamer", "File:Tommy Dreamer Oshkosh WI 030808.jpg"),
             ("The Sandman", "File:Sandman ECW.jpg"),
             ("Taz", "File:Tazz 2.jpg"),
             ("Raven", "File:Raven20041212.jpg"),
             ("Buh Buh Ray Dudley", "File:Bubbaray0901.jpg"),
             ("D-Von Dudley", "File:D-Von Dudley WrestleMania 32 Axxess.jpg"),
             ("Shane Douglas", "File:The Franchise Shane Douglas.jpg"),
             ("Terry Funk", "File:Terry Funk September 2013 (cropped).jpg"),
             ("Francine", "File:Francine Fournier.jpg"),
             ("Paul Heyman", "File:Paul Heyman.jpg")]},
    {"pack": "wcw", "title": "WCW & the nWo", "kind": "ww", "era": 1997, "hub": "wrestling", "show": "WCW Monday Nitro", "n": 12,
     "who": [
             ("Hulk Hogan", "File:Hulk Hogan.jpg"),
             ("Kevin Nash", "File:The TNA Legends Kevin Nash.jpg"),
             ("Scott Hall", "File:Scott Hall with Paul.jpg"),
             ("Sting", "File:Stingtna.jpg"),
             ("Goldberg", "File:Goldberg WWE HOF 2018 crop.jpg"),
             ("Diamond Dallas Page", "File:Diamond Dallas Page 2008 (cropped).jpg"),
             ("Bret Hart", "File:Bret Hart in 1994 b.jpg"),
             ("Rey Mysterio Jr.", "File:MysterioTagChamp4.jpg"),
             ("Booker T", "File:Booker T.jpg"),
             ("Lex Luger", "File:Lex Luger 1998.jpg"),
             ("Ric Flair", "File:Rick Flair 1996.jpg"),
             ("Randy Savage", "File:Randy Savage 1986.jpg")]},
    {"pack": "tna", "title": "TNA", "kind": "ww", "era": 2008, "hub": "wrestling", "show": "TNA iMPACT!", "n": 12,
     "who": [
             ("AJ Styles", "File:A.J. Styles03 tna 2010.JPG"),
             ("Samoa Joe", "File:Samoa Joe TNA Champion Sep 2008.jpg"),
             ("Christopher Daniels", "File:Daniels.jpg"),
             ("Jeff Jarrett", "File:Jeff Jarrett.jpg"),
             ("Abyss", "File:Abyss posing at Alpha1.jpg"),
             ("Robert Roode", "File:Bobby Roode BFG 2015.jpg"),
             ("James Storm", "File:James Storm Nov 2015 (cropped).jpg"),
             ("Gail Kim", "File:Gail Kim 2011.jpg"),
             ("Awesome Kong", "File:Kong and Saeed Chicago, IL 121208.jpg"),
             ("Jay Lethal", "File:Jay Lethal July 2010 (cropped).jpg"),
             ("Alex Shelley", "File:Alex Shelley October 2010 (cropped).jpg"),
             ("Chris Sabin", "File:Chris Sabin.jpg")]},
]

# Short display labels for TVmaze's full character names (TVmaze name -> label). The id follows the first label used.
RENAME = {
    "Paulie 'Walnuts' Gualtieri": "Paulie Walnuts", 'Corrado "Junior" Soprano': "Uncle Junior", "Anthony Soprano": "A.J. Soprano",
    'Salvatore "Big Pussy" Bonpensiero': "Big Pussy", 'Bobby "Bacala" Baccalieri': "Bobby Bacala", 'Johnny "Sack" Sacrimoni': "Johnny Sack",
    "Dwight Kurt Schrute": "Dwight Schrute", "Farkas 'Bulk' Bulkmeier": "Bulk", "Eugene 'Skull' Skullovitch": "Skull",
    "Principal Richard Belding": "Mr. Belding", "Marcy Rhoades D'Arcy": "Marcy D'Arcy",
    'Sam "Mayday" Malone': "Sam Malone", "Carla Lozupone Tortelli LeBec": "Carla Tortelli", "Dr. Frasier W. Crane": "Frasier Crane",
    "Dr. Lilith Sternin-Crane": "Lilith Sternin", 'Ernie "Coach" Pantusso': "Coach",
    'Josephine "Joey" Potter': "Joey Potter", 'Jennifer "Jen" Lindley': "Jen Lindley", 'Evelyn "Grams" Ryan': "Grams",
    "Topanga Lawrence Matthews": "Topanga Lawrence", "Michael 'Mike' Ehrmantraut": "Mike Ehrmantraut", "Gustavo 'Gus' Fring": "Gus Fring",
    'Richard "Richie" Crawford': "Richie Crawford", "Carl Otis Winslow": "Carl Winslow", "Laura Lee Winslow": "Laura Winslow",
    'Edward "Eddie" Winslow': "Eddie Winslow", "Waldo Geraldo Faldo": "Waldo Faldo", "Harriette Baines Winslow": "Harriette Winslow",
    "Oliver Queen / Green Arrow": "Oliver Queen", "Mr. Eugene H. Krabs": "Mr. Krabs", "Eric Theodore Cartman": "Eric Cartman",
    "Kahn Souphanousinphone": "Kahn", "Kahn 'Connie' Souphanousinphone": "Connie Souphanousinphone",
    "Officer Renee Montoya": "Renee Montoya", "Kahn 'Connie' Souphanousinphone, Jr.": "Connie Souphanousinphone",
    'Captain Benjamin Franklin "Hawkeye" Pierce': "Hawkeye Pierce", 'Major Margaret J. "Hot Lips" Houlihan': "Hot Lips Houlihan",
    "Father John Patrick Francis Mulcahy": "Father Mulcahy", "Corporal / Sergeant Maxwell Q. Klinger": "Max Klinger",
    'Corporal Walter Eugene "Radar" O\'Reilly': "Radar O'Reilly", "Captain B. J. Hunnicutt": "B.J. Hunnicutt",
    "Colonel Sherman T. Potter": "Colonel Potter", "Major Charles Emerson Winchester III": "Charles Winchester",
    "Major Franklin Delano Marion Burns": "Frank Burns", 'Captain John Francis Xavier "Trapper" McIntyre': "Trapper John",
    'Louis "Lou" Pickles aka "Grandpa"': "Grandpa Lou", "Commissioner James Gordon": "Commissioner Gordon",
}

# Reviewed on the contact sheet: ids to leave out (bad crop / wrong person / unclear face) and forced sources.
DROP = set()
FORCE = {}   # id -> {"url": ..., "credit": {...}} or {"commons": "File:..."}


# ----------------------------------------------------------------------------------------------- helpers
def norm(s):  # same as preview/app.js norm()
    s = str(s or "").lower().replace("&", "and")
    s = re.sub(r"^the\s+", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def slug(s):
    s = re.sub(r"\(.*?\)", "", s)
    s = s.lower().replace("&", "and").replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40]


def fetch(url, binary=False, tries=5):
    key = hashlib.sha1(url.encode()).hexdigest()
    fn = os.path.join(CACHE, "http", key[:2], key)
    if os.path.exists(fn):
        data = open(fn, "rb").read()
        return data if binary else (json.loads(data) if data != b"null" else None)
    err = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                data = r.read()
            break
        except urllib.error.HTTPError as e:
            err = e
            if e.code == 404:
                data = b"null"; break
            time.sleep(4 + 4 * i if e.code == 429 else 1 + i)
        except Exception as e:
            err = e; time.sleep(1 + i)
    else:
        raise RuntimeError(f"fetch failed twice+ ({err}): {url}")
    os.makedirs(os.path.dirname(fn), exist_ok=True)
    open(fn, "wb").write(data)
    if "wikimedia" in url or "wikipedia" in url or "wikidata" in url:
        time.sleep(0.35)
    return data if binary else (json.loads(data) if data != b"null" else None)


_det = None


def detector():
    global _det
    if _det is None:
        import cv2
        mp = os.path.join(CACHE, "yunet.onnx")
        if not os.path.exists(mp):
            os.makedirs(CACHE, exist_ok=True)
            open(mp, "wb").write(fetch(YUNET, binary=True))
        _det = cv2.FaceDetectorYN.create(mp, "", (320, 320), 0.75, 0.3, 50)
    return _det


def faces(img):
    """[(x,y,w,h,score)] largest first, on an RGB PIL image."""
    import cv2
    im = img.convert("RGB")
    s = 1.0
    if max(im.size) > 1000:
        s = 1000 / max(im.size); im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    a = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)
    d = detector(); d.setInputSize((a.shape[1], a.shape[0]))
    _, f = d.detect(a)
    out = []
    if f is not None:
        for r in f:
            x, y, w, h = [float(v) / s for v in r[:4]]
            out.append((x, y, w, h, float(r[-1])))
    out.sort(key=lambda r: -r[2] * r[3])
    return out


def face_crop(img, cartoon=False):
    """Square crop around the main face. Returns (crop, info)."""
    W, H = img.size
    fs = [] if cartoon else faces(img)
    fs = [f for f in fs if f[4] >= 0.8 and f[2] >= 0.06 * min(W, H)]
    if fs:
        x, y, w, h, sc = fs[0]
        side = max(w * 2.35, h * 2.0)
        cx, cy = x + w / 2, y + h / 2 + 0.06 * side
        info = {"face": True, "faces": len(fs), "fw": round(w), "score": round(sc, 2)}
    else:  # cartoon / no detectable face: centre, upper part of a portrait
        side = min(W, H) * (0.92 if W >= H else 1.0)
        cx = W / 2
        cy = side / 2 + (H - side) * 0.18 if H > W else H / 2
        info = {"face": False}
    side = min(side, W, H)
    l = min(max(cx - side / 2, 0), W - side); t = min(max(cy - side / 2, 0), H - side)
    info["side"] = round(side)
    return img.crop((round(l), round(t), round(l + side), round(t + side))), info


def prism_grad(size, angle=135, alpha=255, stops=PRISM):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    a = math.radians(angle)
    t = (xx * math.cos(a) + yy * math.sin(a)); t = (t - t.min()) / (t.max() - t.min())
    n = len(stops) - 1
    out = np.zeros((h, w, 4), np.float32)
    for i in range(n):
        lo, hi = i / n, (i + 1) / n
        m = (t >= lo) & (t <= hi); u = ((t - lo) / (hi - lo))[m]
        c0, c1 = np.array(stops[i], np.float32), np.array(stops[i + 1], np.float32)
        out[m, :3] = c0 + (c1 - c0) * u[:, None]
    out[..., 3] = alpha
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def stylize(sq):
    """Cohesive Prism treatment on a square RGB crop -> 320 RGB."""
    S = BIG * 2
    im = sq.convert("RGB").resize((S, S), Image.LANCZOS)
    # gentle grade: a touch of contrast, faint prism wash from the bottom-left corner
    arr = np.asarray(im).astype(np.float32)
    arr = np.clip((arr - 128) * 1.04 + 128 + 2, 0, 255)
    im = Image.fromarray(arr.astype(np.uint8))
    g = prism_grad(S, 135)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    d = np.sqrt((xx / S) ** 2 + ((S - yy) / S) ** 2)            # distance from bottom-left
    wash = np.clip(1 - d / 0.9, 0, 1) ** 1.6 * 0.26
    rim = np.zeros((S, S), np.float32)
    # vignette toward the edges (depth), then a crisp gradient rim
    vig = np.clip(((xx - S / 2) ** 2 + (yy - S / 2) ** 2) ** 0.5 / (S * 0.72), 0, 1) ** 2.2 * 0.35
    base = np.asarray(im).astype(np.float32) * (1 - vig[..., None])
    gc = np.asarray(g)[..., :3].astype(np.float32)
    base = base * (1 - wash[..., None]) + (255 - (255 - base) * (255 - gc) / 255) * wash[..., None]  # screen blend
    bw = int(S * 0.022)
    inner = np.zeros((S, S), bool); inner[bw:-bw, bw:-bw] = True
    rim[~inner] = 0.92
    soft = np.clip(1 - np.minimum.reduce([xx - bw, yy - bw, S - 1 - bw - xx, S - 1 - bw - yy]) / (S * 0.035), 0, 1) * 0.28
    soft[~inner] = 0
    m = np.maximum(rim, soft)
    base = base * (1 - m[..., None]) + gc * m[..., None]
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).resize((BIG, BIG), Image.LANCZOS)


def save_icon(img, pack, iid):
    d = os.path.join(OUTDIR, pack); os.makedirs(d, exist_ok=True)
    base = iid.split(".", 1)[1]
    sm = img.resize((SMALL, SMALL), Image.LANCZOS)
    # PNG: 256-colour median-cut + dither (visually identical at this size, ~1/3 the bytes; Roku decodes palette PNGs)
    pq = lambda im: im.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    pq(img).save(os.path.join(d, base + ".png"), optimize=True)
    img.save(os.path.join(d, base + ".webp"), quality=86, method=6)
    pq(sm).save(os.path.join(d, base + "_sm.png"), optimize=True)
    sm.save(os.path.join(d, base + "_sm.webp"), quality=88, method=6)
    rel = f"avatars/{pack}/{base}"
    return {"src": rel + ".png", "src_small": rel + "_sm.png", "webp": rel + ".webp", "webp_small": rel + "_sm.webp"}


# ----------------------------------------------------------------------------------------------- sources
def tvm_cast(sid):
    return fetch(f"https://api.tvmaze.com/shows/{sid}/cast") or []


def clean_name(n):
    n = re.sub(r"\s+", " ", n).strip()
    return n


def tv_items(p):
    out, seen = [], set()
    rows = []
    for sid in p["tvm"]:
        for c in tvm_cast(sid):
            ch, pe = c["character"], c["person"]
            img = (pe.get("image") if p.get("person") else ch.get("image")) or {}
            name = pe["name"] if p.get("person") else ch["name"]
            rows.append((clean_name(name), img.get("original") or img.get("medium"), pe["name"], sid))
    if p.get("only"):
        want = [w.lower() for w in p["only"]]
        rows = sorted([r for r in rows if r[0].lower() in want], key=lambda r: want.index(r[0].lower()))
    ren = p.get("rename", {})
    for name, url, actor, sid in rows:
        if not url or name.lower() in seen:
            continue
        seen.add(name.lower())
        raw = name
        name = ren.get(name) or RENAME.get(name) or name
        if p.get("nick"):  # 'Thomas "Tommy" Pickles' -> 'Tommy Pickles'
            m = re.match(r'^(\S+) .*?"([^"]+)"(?: (\S+))?', name)
            if m and " aka " not in name:
                name = m.group(2) + (" " + m.group(3) if m.group(3) else "")
            name = re.sub(r'\s+aka\s+.*$', "", name)
        out.append({"name": name, "key": f"{sid}:{raw}", "url": url, "credit": {"source": "TVmaze", "show": sid, "actor": actor}})
    return out


def mix_items(p):
    out = []
    for sid, cname, *lab in p["items"]:
        for c in tvm_cast(sid):
            if c["character"]["name"].lower() == cname.lower() and c["character"].get("image"):
                im = c["character"]["image"]
                out.append({"name": lab[0] if lab else cname, "key": f"{sid}:{cname}", "url": im.get("original") or im.get("medium"),
                            "credit": {"source": "TVmaze", "show": sid, "actor": c["person"]["name"]}})
                break
        else:
            print(f"  kids: no image for {cname} ({sid})")
    return out


def wiki_files(title, cat=None):
    r = fetch("https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops&titles=" + urllib.parse.quote(title))
    pg = list(r["query"]["pages"].values())[0]; pp = pg.get("pageprops", {})
    qid, lead = pp.get("wikibase_item"), pp.get("page_image_free")
    if not cat and qid:
        wd = fetch(f"https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&entity={qid}&property=P373")
        c = (wd or {}).get("claims", {}).get("P373")
        if c:
            cat = c[0]["mainsnak"]["datavalue"]["value"]
    q = ("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size"
         "&iiurlwidth=800&iiextmetadatafilter=DateTimeOriginal|LicenseShortName|Artist|ObjectName")
    files = []
    srcs = []
    if cat:
        srcs.append(q + "&generator=categorymembers&gcmtype=file&gcmlimit=200&gcmtitle=" + urllib.parse.quote("Category:" + cat))
    if cat:  # "<cat> by year" -> "<cat> in 1999" etc.: older photos often live only there
        for by in ("by year", "by decade"):
            r = fetch("https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtype=subcat&cmlimit=100&cmtitle="
                      + urllib.parse.quote(f"Category:{cat} {by}")) or {}
            for sc in r.get("query", {}).get("categorymembers", []):
                m = re.search(r"(19\d\d|20[01]\d)s?\b", sc["title"])
                if m and int(m.group(1)) <= 2012:
                    srcs.append(q + "&generator=categorymembers&gcmtype=file&gcmlimit=200&gcmtitle=" + urllib.parse.quote(sc["title"]))
    if lead:
        srcs.append(q + "&titles=" + urllib.parse.quote("File:" + lead))
    for u in srcs:
        r = fetch(u) or {}
        for pg in r.get("query", {}).get("pages", {}).values():
            if not re.search(r"\.(jpe?g|png)$", pg["title"], re.I) or "imageinfo" not in pg:
                continue
            ii = pg["imageinfo"][0]; em = ii.get("extmetadata", {})
            date = re.sub("<[^>]+>", "", em.get("DateTimeOriginal", {}).get("value", ""))
            m = re.search(r"(19[5-9]\d|20[0-2]\d)", date) or re.search(r"(19[5-9]\d|20[0-2]\d)", pg["title"])
            files.append({"file": pg["title"], "thumb": ii.get("thumburl"), "page": ii.get("descriptionurl"),
                          "year": int(m.group(1)) if m else None, "lead": pg["title"] == "File:" + (lead or ""),
                          "license": em.get("LicenseShortName", {}).get("value", ""),
                          "author": re.sub(r"\s+", " ", re.sub("<[^>]+>", "", em.get("Artist", {}).get("value", ""))).strip()[:120]})
    uniq = {f["file"]: f for f in files}
    return list(uniq.values())


def commons_file(fname):
    q = ("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata|size"
         "&iiurlwidth=800&iiextmetadatafilter=DateTimeOriginal|LicenseShortName|Artist|ObjectName&titles=" + urllib.parse.quote(fname))
    r = fetch(q) or {}
    for pg in r.get("query", {}).get("pages", {}).values():
        if "imageinfo" not in pg:
            return None
        ii = pg["imageinfo"][0]; em = ii.get("extmetadata", {})
        date = re.sub("<[^>]+>", "", em.get("DateTimeOriginal", {}).get("value", ""))
        m = re.search(r"(19[5-9]\d|20[0-2]\d)", date) or re.search(r"(19[5-9]\d|20[0-2]\d)", pg["title"])
        return {"file": pg["title"], "thumb": ii.get("thumburl"), "page": ii.get("descriptionurl"), "year": int(m.group(1)) if m else None,
                "license": em.get("LicenseShortName", {}).get("value", ""),
                "author": re.sub(r"\s+", " ", re.sub("<[^>]+>", "", em.get("Artist", {}).get("value", ""))).strip()[:120]}
    return None


def ww_candidates(titles, era, out_png, per=8):
    """Contact sheet of Commons options for wrestlers (enwiki titles; 'Title|Commons category' to name the category).
    Ranked: file named for the wrestler, single person, closest to era. Pick one, put its File: name in PACKS."""
    bad = re.compile(r"\bvs\.?\b|\band\b|&|\bwith\b|\btag\b|\bteam\b|\bversus\b|,", re.I)
    fnt = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 11)
    rows = []
    for t in titles:
        title, _, cat = t.partition("|")
        fs = wiki_files(title, cat or None)
        toks = set(x for x in re.findall(r"[a-z]{4,}", title.lower()) if x != "wrestler")
        fs.sort(key=lambda f: (0 if any(x in f["file"].lower() for x in toks) else 1, 1 if bad.search(f["file"][5:]) else 0,
                               abs(f["year"] - era) if f["year"] else 25))
        cands = []
        for f in fs[:per + 6]:
            try:
                img = Image.open(io.BytesIO(fetch(f["thumb"], binary=True))).convert("RGB")
            except Exception:
                continue
            fc = [x for x in faces(img) if x[4] >= 0.8]
            if fc and fc[0][2] >= 0.07 * min(img.size):
                cands.append((f, face_crop(img)[0], len(fc)))
            if len(cands) >= per:
                break
        rows.append((title, cands))
        for i, (f, _, n) in enumerate(cands):
            print(f"{title} [{i}] {f['year']} faces={n} {f['file']}")
    im = Image.new("RGB", (per * 150 + 160, len(rows) * 165), (10, 10, 14)); d = ImageDraw.Draw(im)
    for r, (title, cands) in enumerate(rows):
        d.text((6, r * 165 + 60), title[:24], font=fnt, fill="white")
        for i, (f, crop, n) in enumerate(cands):
            im.paste(crop.resize((146, 146)), (160 + i * 150, r * 165 + 2))
            d.text((160 + i * 150, r * 165 + 149), f"{i} {f['year']} n{n} {f['file'][5:22]}", font=fnt, fill=(200, 200, 200))
    im.save(out_png)


# ----------------------------------------------------------------------------------------------- originals
def draw_originals():
    """12 simple illustrated Prism icons (neutral default set). Drawn at 4x then downsampled."""
    S = BIG * 4
    W = (255, 255, 255, 255)
    defs = [("tv", "Retro TV", 135), ("remote", "Remote", 160), ("star", "Star", 110), ("bolt", "Bolt", 200),
            ("heart", "Heart", 120), ("moon", "Moon", 250), ("play", "Play", 145), ("waves", "On Air", 180),
            ("ghost", "Ghost", 230), ("crown", "Crown", 95), ("planet", "Planet", 215), ("popcorn", "Popcorn", 60)]
    rot = lambda st, k: st[k % 3:] + st[:k % 3]
    out = []
    for k, (key, name, ang) in enumerate(defs):
        img = prism_grad(S, ang, 255, rot(PRISM, k)).convert("RGBA")
        # soft highlight
        hl = Image.new("RGBA", (S, S), (0, 0, 0, 0)); hd = ImageDraw.Draw(hl)
        hd.ellipse((-S * .3, -S * .45, S * .9, S * .45), fill=(255, 255, 255, 46))
        img = Image.alpha_composite(img, hl.filter(ImageFilter.GaussianBlur(S * .06)))
        g = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(g)
        c = S / 2; u = S / 100
        lw = int(6 * u)
        if key == "tv":
            d.rounded_rectangle((22 * u, 32 * u, 78 * u, 76 * u), radius=9 * u, outline=W, width=lw)
            d.rounded_rectangle((31 * u, 41 * u, 69 * u, 67 * u), radius=5 * u, fill=W)
            d.line((40 * u, 18 * u, 50 * u, 31 * u), fill=W, width=lw // 1); d.line((60 * u, 18 * u, 50 * u, 31 * u), fill=W, width=lw)
            d.line((34 * u, 77 * u, 30 * u, 84 * u), fill=W, width=lw); d.line((66 * u, 77 * u, 70 * u, 84 * u), fill=W, width=lw)
        elif key == "remote":
            d.rounded_rectangle((37 * u, 16 * u, 63 * u, 86 * u), radius=11 * u, outline=W, width=lw)
            d.ellipse((44 * u, 25 * u, 56 * u, 37 * u), fill=W)
            for yy in (48, 59, 70):
                for xx in (44, 56):
                    d.ellipse((xx * u - 3.2 * u, yy * u - 3.2 * u, xx * u + 3.2 * u, yy * u + 3.2 * u), fill=W)
        elif key == "star":
            pts = [(c + math.cos(math.radians(-90 + i * 36)) * (34 if i % 2 == 0 else 14) * u,
                    c + 3 * u + math.sin(math.radians(-90 + i * 36)) * (34 if i % 2 == 0 else 14) * u) for i in range(10)]
            d.polygon(pts, fill=W)
        elif key == "bolt":
            d.polygon([(56 * u, 14 * u), (28 * u, 56 * u), (47 * u, 56 * u), (41 * u, 88 * u), (73 * u, 42 * u), (53 * u, 42 * u)], fill=W)
        elif key == "heart":
            d.ellipse((23 * u, 26 * u, 53 * u, 56 * u), fill=W); d.ellipse((47 * u, 26 * u, 77 * u, 56 * u), fill=W)
            d.polygon([(25 * u, 47 * u), (75 * u, 47 * u), (50 * u, 80 * u)], fill=W)
        elif key == "moon":
            m = Image.new("L", (S, S), 0); md = ImageDraw.Draw(m)
            md.ellipse((22 * u, 20 * u, 78 * u, 76 * u), fill=255); md.ellipse((38 * u, 12 * u, 90 * u, 64 * u), fill=0)
            g.paste(W, (0, 0), m)
            for (sx, sy, r) in ((70, 70, 3), (78, 80, 2), (64, 84, 1.6)):
                d.ellipse(((sx - r) * u, (sy - r) * u, (sx + r) * u, (sy + r) * u), fill=W)
        elif key == "play":
            d.ellipse((18 * u, 18 * u, 82 * u, 82 * u), outline=W, width=lw)
            d.polygon([(43 * u, 35 * u), (43 * u, 65 * u), (68 * u, 50 * u)], fill=W)
        elif key == "waves":
            d.ellipse((44 * u, 52 * u, 56 * u, 64 * u), fill=W)
            for r in (16, 28):
                d.arc((50 * u - r * u, 58 * u - r * u, 50 * u + r * u, 58 * u + r * u), 215, 325, fill=W, width=lw)
            d.line((50 * u, 64 * u, 50 * u, 84 * u), fill=W, width=lw)
        elif key == "ghost":
            d.pieslice((26 * u, 18 * u, 74 * u, 66 * u), 180, 360, fill=W); d.rectangle((26 * u, 41 * u, 74 * u, 72 * u), fill=W)
            for i in range(4):
                x0 = 26 + i * 12
                d.pieslice((x0 * u, 66 * u, (x0 + 12) * u, 80 * u), 0, 180, fill=W)
            col = rot(PRISM, k)[1] + (255,)
            d.ellipse((38 * u, 38 * u, 46 * u, 48 * u), fill=col); d.ellipse((54 * u, 38 * u, 62 * u, 48 * u), fill=col)
        elif key == "crown":
            d.polygon([(22 * u, 70 * u), (22 * u, 34 * u), (36 * u, 50 * u), (50 * u, 28 * u), (64 * u, 50 * u), (78 * u, 34 * u), (78 * u, 70 * u)], fill=W)
            d.rounded_rectangle((22 * u, 74 * u, 78 * u, 82 * u), radius=3 * u, fill=W)
            for x in (22, 50, 78):
                yv = 34 if x != 50 else 28
                d.ellipse(((x - 4.5) * u, (yv - 9) * u, (x + 4.5) * u, yv * u), fill=W)
        elif key == "planet":
            d.ellipse((30 * u, 30 * u, 70 * u, 70 * u), fill=W)
            ring = Image.new("RGBA", (S, S), (0, 0, 0, 0)); rd = ImageDraw.Draw(ring)
            rd.ellipse((12 * u, 42 * u, 88 * u, 60 * u), outline=W, width=int(4.5 * u))
            ring = ring.rotate(-18, resample=Image.BICUBIC, center=(c, c))
            # front half of the ring over the planet
            g = Image.alpha_composite(g, ring); d = ImageDraw.Draw(g)
        elif key == "popcorn":
            d.polygon([(30 * u, 46 * u), (70 * u, 46 * u), (64 * u, 86 * u), (36 * u, 86 * u)], fill=W)
            col = rot(PRISM, k)[1] + (255,)
            for x in (40, 50, 60):
                d.line((x * u, 50 * u, (x + (x - 50) * .15) * u, 82 * u), fill=col, width=int(3.4 * u))
            for (x, y, r) in ((34, 40, 9), (46, 33, 10), (58, 34, 10), (68, 41, 8), (51, 22, 8), (40, 24, 7), (62, 24, 7)):
                d.ellipse(((x - r) * u, (y - r) * u, (x + r) * u, (y + r) * u), fill=W)
        sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        sh.paste((20, 0, 40, 90), (0, int(1.4 * u)), g.split()[3])
        img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(2.6 * u)))
        img = Image.alpha_composite(img, g)
        out.append((key, name, img.convert("RGB").resize((BIG, BIG), Image.LANCZOS)))
    return out


# ----------------------------------------------------------------------------------------------- build
def catalog_keys():
    keys = set()
    try:
        idx = json.load(open(os.path.join(ROOT, "roku", "v2", "odx", "idx.json")))
        keys |= {"s:" + norm(s[0]) for s in idx.get("sh", [])}
    except Exception:
        pass
    try:
        cat = json.load(open(os.path.join(ROOT, "catalog.json")))
        keys |= {"s:" + norm(s["n"]) for s in cat.get("shows", [])}
    except Exception:
        pass
    return keys


def build(only=None):
    keys = catalog_keys()
    prev = {}   # (pack, source key) -> id, so a renamed label keeps its id
    oc = os.path.join(OUTDIR, "credits.json")
    if os.path.exists(oc):
        for iid, c in json.load(open(oc)).items():
            if c.get("key"):
                prev[(iid.split(".", 1)[0], c["key"])] = iid
    packs, credits, report = [], {}, []
    for p in PACKS:
        if only and p["pack"] not in only:
            continue
        print(f"[{p['pack']}]", flush=True)
        items = []
        used = set()
        def mkid(name, key=None):
            iid = prev.get((p["pack"], key or name)) or f"{p['pack']}.{slug(name)}"
            n, base = 2, iid
            while iid in used:
                iid = f"{base}-{n}"; n += 1
            used.add(iid)
            return iid
        if p["kind"] == "originals":
            for key, name, img in draw_originals():
                iid = mkid(name)
                items.append(dict(id=iid, name=name, **save_icon(img, p["pack"], iid)))
        else:
            if p["kind"] == "ww":
                srcs = []
                for label, fname in p["who"]:
                    f = commons_file(fname)
                    if not f:
                        print(f"  missing on Commons: {fname}"); report.append((p["pack"], label, "missing")); continue
                    img = Image.open(io.BytesIO(fetch(f["thumb"], binary=True))).convert("RGB")
                    srcs.append({"name": label, "img": img, "credit": {"source": "Wikimedia Commons", "file": f["file"],
                                 "page": f["page"], "author": f["author"], "license": f["license"], "year": f["year"]}})
            else:
                srcs = tv_items(p) if p["kind"] == "tv" else mix_items(p)
            for s in srcs:
                if len(items) >= p.get("n", 12):
                    break
                skey = s.get("key") or s["name"]
                iid = prev.get((p["pack"], skey)) or f"{p['pack']}.{slug(s['name'])}"
                if iid in DROP:
                    continue
                img = s.get("img")
                if img is None:
                    try:
                        img = Image.open(io.BytesIO(fetch(s["url"], binary=True))).convert("RGB")
                    except Exception as e:
                        print(f"  image failed {s['name']}: {e}"); continue
                    s["credit"]["image"] = s["url"]
                crop, info = face_crop(img)
                if crop.width < 90:
                    print(f"  too small {s['name']} ({crop.width}px)"); report.append((p["pack"], s["name"], "small")); continue
                iid = mkid(s["name"], skey)
                items.append(dict(id=iid, name=s["name"], **save_icon(stylize(crop), p["pack"], iid)))
                credits[iid] = dict(s["credit"], key=skey, crop=info)
        show = p.get("show")
        sk = "s:" + norm(show) if show else None
        packs.append({"pack": p["pack"], "title": p["title"], "hub": p.get("hub"), "show": sk,
                      "in_catalog": (sk in keys) if sk else None, "kids": bool(p.get("kids")), "items": items})
        print(f"  {len(items)} icons", flush=True)
    return packs, credits, report


def write(packs, credits, merge):
    if merge and os.path.exists(CONF):
        old = {p["pack"]: p for p in json.load(open(CONF))["packs"]}
        new = {p["pack"]: p for p in packs}
        order = [p["pack"] for p in PACKS]
        packs = [new.get(k) or old.get(k) for k in order if (new.get(k) or old.get(k))]
        oc = os.path.join(OUTDIR, "credits.json")
        if os.path.exists(oc):
            c = json.load(open(oc)); c.update(credits); credits = c
    conf = {
        "_help": ("Cable profile avatar packs (\"choose your icon\"), built by scripts/build_avatars.py - do not hand edit. "
                  "packs[] in display order; each: pack id, title, hub (preview/config/hubs.json id or null), show (preview title key "
                  "\"s:\"+norm(name) or null), in_catalog, kids (true = suitable for Kids profiles; only kids packs should show on a Kids profile), "
                  "items[]: {id, name, src, src_small, webp, webp_small}. Paths are relative to /preview/ (web: new URL(src, location)); "
                  "src = 320x320 PNG, src_small = 128x128 PNG (Roku HD / lists), webp/webp_small = same images as WebP for the web. "
                  "ids are stable (\"<pack>.<slug>\") - store the id on the profile, never the path. Square icons with the Prism rim baked in; "
                  "the app rounds the corners. Default icon for a new profile: the first item of the 'originals' pack (kids: the 'kids' pack). "
                  "Image credits (TVmaze / Wikimedia Commons author + licence): avatars/credits.json."),
        "v": time.strftime("%Y%m%d"),
        "base": "https://watch.cable-tv.workers.dev/preview/",
        "default": packs[0]["items"][0]["id"] if packs and packs[0]["items"] else None,
        "default_kids": next((p["items"][0]["id"] for p in packs if p["pack"] == "kids" and p["items"]), None),
        "count": sum(len(p["items"]) for p in packs),
        "packs": packs,
    }
    os.makedirs(os.path.dirname(CONF), exist_ok=True)
    json.dump(conf, open(CONF, "w"), indent=1, ensure_ascii=False)
    ids = {it["id"] for p in packs for it in p["items"]}
    credits = {k: v for k, v in credits.items() if k in ids}
    os.makedirs(OUTDIR, exist_ok=True)
    json.dump(dict(sorted(credits.items())), open(os.path.join(OUTDIR, "credits.json"), "w"), indent=0, ensure_ascii=False)
    # remove icons no longer referenced (dropped picks)
    live = {os.path.normpath(os.path.join(ROOT, "preview", it[k])) for p in packs for it in p["items"] for k in ("src", "src_small", "webp", "webp_small")}
    for dp, _, fns in os.walk(OUTDIR):
        for fn in fns:
            fp = os.path.normpath(os.path.join(dp, fn))
            if fn != "credits.json" and fp not in live:
                os.remove(fp)
    return conf


def sheet(conf, path):
    cols, cell, lab = 12, 132, 30
    rows = []
    for p in conf["packs"]:
        rows.append(("H", p))
        its = p["items"]
        for i in range(0, len(its), cols):
            rows.append(("R", its[i:i + cols]))
    W = cols * cell + 20
    H = sum(34 if k == "H" else cell + lab for k, _ in rows) + 20
    im = Image.new("RGB", (W, H), (12, 12, 18)); d = ImageDraw.Draw(im)
    try:
        fb = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)
        fs = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 10)
    except Exception:
        fb = fs = ImageFont.load_default()
    y = 10
    for k, v in rows:
        if k == "H":
            d.text((12, y + 8), f"{v['title']}  ({len(v['items'])})  [{v['pack']}]  hub={v['hub']}  in_catalog={v['in_catalog']}", font=fb, fill=(255, 255, 255))
            y += 34
        else:
            for i, it in enumerate(v):
                t = Image.open(os.path.join(ROOT, "preview", it["src"])).resize((cell - 12, cell - 12))
                x = 10 + i * cell
                im.paste(t, (x + 6, y + 2))
                nm = it["name"] if len(it["name"]) <= 22 else it["name"][:21] + "…"
                d.text((x + 6, y + cell - 8), nm, font=fs, fill=(220, 220, 230))
                d.text((x + 6, y + cell + 4), it["id"][:24], font=fs, fill=(130, 130, 150))
            y += cell + lab
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", help="rebuild just these packs (merged into the existing avatars.json)")
    ap.add_argument("--sheet", help="write a contact sheet PNG here")
    ap.add_argument("--sheet-only", action="store_true")
    ap.add_argument("--candidates", nargs="*", metavar="ENWIKI_TITLE", help="wrestling photo options -> --sheet (with --era)")
    ap.add_argument("--era", type=int, default=1999)
    a = ap.parse_args()
    if a.candidates:
        ww_candidates(a.candidates, a.era, a.sheet or "/tmp/ww-candidates.png"); sys.exit()
    if a.sheet_only:
        sheet(json.load(open(CONF)), a.sheet); sys.exit()
    packs, credits, report = build(a.only)
    conf = write(packs, credits, bool(a.only))
    print(f"{len(conf['packs'])} packs, {conf['count']} icons -> {os.path.relpath(CONF, ROOT)}")
    for r in report:
        print("  skipped:", *r)
    if a.sheet:
        sheet(conf, a.sheet); print("sheet:", a.sheet)
