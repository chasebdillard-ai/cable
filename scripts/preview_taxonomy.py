#!/usr/bin/env python3
"""Cable v5 preview: build the per-title parts of preview/config/taxonomy.json and hubs.json.

The rules in taxonomy.json / hubs.json (any / anyTop / none / nets ...) still do the bulk sorting at runtime in
preview/app.js. Raw catalog genres are noisy (the stoner comedy "Friday" (1995) carries a "Family" tag and the
kid-safe flag), so this script adds title-level lists on top of them:

  * "inc" / "exc" on a genre rule or a hub = title keys forced in / out (app.js checks exc, then inc, then the rule).
  * "only": 1 on a genre rule = the rule matches nothing by itself; only its "inc" list counts.
    Kids & Family (TV and Movies) works this way: a strict allow-list built here, never guessed at runtime.

Title key = "s:<norm(name)>" for a series, "m:<norm(name)>:<year>" for a movie, norm() = app.js norm().

Sources (all offline, re-runnable):
  roku/v2/odx/idx.json                    catalog (titles, raw genres, network, year)
  scripts/cache/tvmaze.json               TVmaze genres / type / original network per series
  scripts/cache/wikidata_movies.json      Wikidata QID + genres per movie
  scripts/cache/wikidata_ratings.json     MPAA (P1657), FSK (P1981), BBFC (P2629), animated-film flag per QID (--fetch adds new movies)
  CURATION below                          Hark's hand review (Dec 2026 audit)
  preview/config/overrides.json           Chase's one-line corrections (applied last, always win)

Run:  python3 scripts/preview_taxonomy.py            # rewrite inc/exc/only in taxonomy.json + hubs.json
      python3 scripts/preview_taxonomy.py --fetch    # also pull ratings for new movies from Wikidata first
      python3 scripts/preview_taxonomy.py --report out.md   # also write a before/after membership report
Never edits data/ or roku/.
"""
import json, os, re, sys, unicodedata, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = os.path.join(ROOT, "preview", "config")
CACHE = os.path.join(ROOT, "scripts", "cache")


def jsnorm(s):
    """Exactly app.js norm()."""
    s = str(s or "").lower().replace("&", "and")
    s = re.sub(r"^the\s+", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def bnorm(s):
    """build_odx.py norm() (cache keys)."""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"&", " and ", s)
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def J(p):
    with open(p) as f:
        return json.load(f)


# ---------------------------------------------------------------- catalog (same dedupe as app.js build())
def load_items():
    idx = J(os.path.join(ROOT, "roku", "v2", "odx", "idx.json"))
    shows, movies, seen, ms = [], [], set(), {}
    for r in idx["sh"]:
        k = jsnorm(r[0])
        if k in seen:
            continue
        seen.add(k)
        if not (r[5] if len(r) > 5 else 0):
            continue
        shows.append(dict(t="s", n=r[0], net=idx["net"][r[1]] if r[1] >= 0 else "", g=[idx["g"][i] for i in (r[2] or [])],
                          y=r[3] or 0, kid=len(r) > 6 and r[6] == 1, key="s:" + k))
    for r in idx["mv"]:
        n, y = r[1], r[2] or 0
        k = jsnorm(n)
        if (k + "|" + str(y)) in ms or (k + "|" + str(y - 1)) in ms or (k + "|" + str(y + 1)) in ms or (y and (k + "|0") in ms):
            continue
        it = dict(t="m", n=n, y=y, g=[idx["g"][i] for i in (r[3] or [])], net=idx["net"][r[4]] if r[4] >= 0 else "",
                  kid=r[6] == 1, key="m:%s:%d" % (k, y))
        ms[k + "|" + str(y)] = it
        movies.append(it)
    return shows, movies


# ---------------------------------------------------------------- signals
def signals(shows, movies):
    tvm = J(os.path.join(CACHE, "tvmaze.json"))
    wd = J(os.path.join(CACHE, "wikidata_movies.json"))
    rp = os.path.join(CACHE, "wikidata_ratings.json")
    rat = J(rp) if os.path.exists(rp) else {}
    for it in shows:
        r = tvm.get(bnorm(it["n"])) or {}
        if not r.get("ok") or r.get("miss"):
            r = {}
        it["tg"], it["tnet"], it["ttype"] = r.get("g", []), r.get("net", ""), r.get("type", "")
    for it in movies:
        r = None
        for d in (0, -1, 1):
            r = wd.get(bnorm(it["n"]) + "|" + str(it["y"] + d))
            if r:
                break
        r = r or {}
        q = r.get("q")
        it["q"], it["wg"] = q, [x.lower() for x in r.get("g", [])]
        rr = rat.get(q, {}) if q else {}
        it["mpaa"], it["fsk"], it["bbfc"], it["anim"] = rr.get("mpaa", []), rr.get("fsk", []), rr.get("bbfc", []), rr.get("anim", 0)
    return rp, rat


def fetch_ratings(movies, rp, rat):
    qs = sorted({it["q"] for it in movies if it.get("q")} - set(rat))
    props = {"mpaa": "P1657", "fsk": "P1981", "bbfc": "P2629"}
    for i in range(0, len(qs), 150):
        vals = " ".join("wd:" + q for q in qs[i:i + 150])
        for k, p in props.items():
            sp = 'SELECT ?item ?rl WHERE { VALUES ?item {%s} ?item wdt:%s ?r . ?r rdfs:label ?rl FILTER(lang(?rl)="en") }' % (vals, p)
            req = urllib.request.Request("https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sp),
                                         headers={"User-Agent": "CableTaxonomy/1.0 (hark@users.noreply.github.com)"})
            j = json.load(urllib.request.urlopen(req, timeout=90))
            for b in j["results"]["bindings"]:
                q = b["item"]["value"].rsplit("/", 1)[-1]
                rat.setdefault(q, {}).setdefault(k, []).append(b["rl"]["value"].replace(" certificate", ""))
        sp = ('SELECT DISTINCT ?item WHERE { VALUES ?item {%s} { ?item wdt:P31 ?x } UNION { ?item wdt:P136 ?x } .'
              ' ?x wdt:P279* wd:Q202866 }' % vals)  # animated film (any subclass) -> 'anim': 1
        req = urllib.request.Request("https://query.wikidata.org/sparql?format=json&query=" + urllib.parse.quote(sp),
                                     headers={"User-Agent": "CableTaxonomy/1.0 (hark@users.noreply.github.com)"})
        for b in json.load(urllib.request.urlopen(req, timeout=90))["results"]["bindings"]:
            rat.setdefault(b["item"]["value"].rsplit("/", 1)[-1], {})["anim"] = 1
        for q in qs[i:i + 150]:
            rat.setdefault(q, {})
    with open(rp, "w") as f:
        json.dump(rat, f, separators=(",", ":"), sort_keys=True)
    print("ratings fetched for", len(qs), "new movies")


# ---------------------------------------------------------------- Kids & Family classifiers
KID_NETS = {"Nickelodeon", "Cartoon Network", "Disney Channel", "Disney XD", "Jetix", "Boomerang", "PBS KIDS", "Kids' WB!",
            "Fox Kids", "Power Rangers", "The Banana Splits"}
KID_TVM_NETS = {"Nickelodeon", "Nicktoons", "Cartoon Network", "Disney Channel", "Disney XD", "Disney Junior", "PBS", "PBS Kids",
                "Boomerang", "Jetix", "Treehouse TV", "YTV"}
ADULT_TVM_NETS = {"Adult Swim", "HBO", "HBO Max", "Showtime", "FX", "FXX", "Comedy Central", "MTV", "MTV2", "Spike", "Paramount Network"}
ADULT_WG = ("horror", "slasher", "splatter", "hood film", "stoner", "sex comedy", "erotic", "exploitation", "gangster", "vampire", "zombie")
G_PG = {"G", "PG", "GP", "M/PG"}
BBFC_OK = {"U", "PG", "Uc"}


def fsk_max(it):
    n = [int(x.split()[-1]) for x in it["fsk"] if x.split()[-1].isdigit()]
    return max(n) if n else None


def kid_movie(it):
    """(ok, reason). Strict: a family signal AND a family rating AND no adult signal. No rating = out."""
    g, wg = it["g"], " ".join(it["wg"])
    fam_raw = any(x in g for x in ("Kids", "Family", "Animation"))
    fam_wd = any(x in wg for x in ("children's film", "family film", "animated film", "traditionally animated", "computer-animated"))
    if not (fam_raw or fam_wd or it["net"] in KID_NETS):
        return False, "no family signal"
    if "Horror" in g or any(x in wg for x in ADULT_WG):
        return False, "horror/adult genre"
    mp = set(it["mpaa"])
    fm = fsk_max(it)
    bb = set(it["bbfc"])
    if mp:
        if mp - G_PG:
            return False, "rated " + "/".join(sorted(mp - G_PG))
        if fm is not None and fm >= 16:
            return False, "FSK %d" % fm
        if bb & {"15", "18", "X", "R18"}:
            return False, "BBFC " + "/".join(sorted(bb & {"15", "18", "X"}))
        return True, "rated " + "/".join(sorted(mp))
    if fm is not None or bb:
        if (fm is None or fm <= 6) and (not bb or bb <= BBFC_OK) and (fam_wd or "Kids" in g or it["net"] in KID_NETS):
            return True, "FSK %s%s" % (fm, (" BBFC " + "/".join(sorted(bb))) if bb else "")
        return False, "FSK %s%s, no MPAA" % (fm, (" BBFC " + "/".join(sorted(bb))) if bb else "")
    return False, "no rating"


def kid_show(it):
    g, tg = it["g"], it["tg"]
    if it["tnet"] in ADULT_TVM_NETS and it["net"] not in KID_NETS:
        return False, "adult network (%s)" % it["tnet"]
    if any(x in g for x in ("Horror", "Crime", "True Crime", "Wrestling")) and "Children" not in tg:
        return False, "horror/crime"
    kidnet = it["net"] in KID_NETS or it["tnet"] in KID_TVM_NETS
    kidtag = "Children" in tg or ("Kids" in g and ("Animation" in g or it["ttype"] == "Animation"))
    if kidnet and ("Kids" in g or "Children" in tg or "Family" in tg or "Animation" in g):
        return True, "kids network"
    if kidtag:
        return True, "children's programming"
    return False, "not a kids show"


def crossover(it):
    if "Animation" in it["g"] or "Anime" in it["g"] or it["net"] in KID_NETS:
        return False
    if it["t"] == "m":
        wg = " ".join(it["wg"])
        return bool(it["mpaa"] or it["fsk"] or it["bbfc"]) and not it["anim"] and not any(x in wg for x in ("animated", "animation"))
    return it["tnet"] not in KID_TVM_NETS and "Kids" not in it["g"]


# ---------------------------------------------------------------- Hark's hand review (Dec 2026 audit)
# Titles: series by name; movies "Name (Year)" (year optional = every year). Keys are genre "tv/<id>" / "movies/<id>"
# or "hub/<id>". "add" forces in, "remove" forces out.
CURATION = {
    # ---- Kids & Family, TV
    "tv/kids": {
        "add": ["Batman: The Animated Series", "Gargoyles", "Cadillacs and Dinosaurs", "Dungeons & Dragons", "Legion of Super Heroes",
                "Super Dave: Daredevil for Hire", "Digimon: Digital Monsters", "Pokémon Chronicles", "Duel Masters", "Shinzo",
                "Boy Meets World", "Family Matters", "Step by Step", "Sister, Sister", "Smart Guy", "Saved by the Bell",
                "Saved by the Bell: The New Class", "California Dreams", "Hang Time", "City Guys", "ALF", "Nick Arcade",
                "Caminandes", "The Banana Splits Adventure Hour", "Fraggle Rock", "Happily Ever After: Fairy Tales for Every Child",
                "Sabrina: The Animated Series", "Harvey Girls Forever!", "Fat Albert and the Cosby Kids", "Video Power",
                "Avengers Assemble", "Hulk and the Agents of S.M.A.S.H.", "Ultimate Spider-Man", "Tron", "Kick Buttowski",
                "Captain N: The Game Master", "Captain Planet and the Planeteers", "Miss Spider's Sunny Patch Friends",
                "Powerpuff Girls Z", "The Adventures of Rocky and Bullwinkle (2018)", "The Wonderful Wizard of Oz (1986)",
                "Harry and His Bucket Full of Dinosaurs", "Sagwa, the Chinese Siamese Cat", "Hey Vern, It's Ernest!",
                "Josie and the Pussycats in Outer Space", "The Underdog Show", "The Marvel Super Heroes", "Superman (Fleischer)",
                "Cory in the House", "I'm in the Band", "Mr. Young", "Mighty Morphin Power Rangers", "VR Troopers",
                "Big Bad Beetleborgs", "Spider-Woman", "Are You Afraid of the Dark?", "Batman: The Brave and the Bold",
                "Young Justice", "Sailor Moon", "Sailor Moon R"],
        "remove": ["Space Ghost Coast to Coast", "The Ren & Stimpy Show", "Swamp Thing", "The Flash", "One Piece", "Bleach",
                   "Rurouni Kenshin", "The Big O", "IGPX", "Toonami Classic Blocks", "Goosebumps", "The Incredible Hulk",
                   "Beware the Batman", "Classic Fox Kids / Kids' WB Blocks", "Shorties Watchin' Shorties"],
    },
    "tv/animation": {  # Adult Animation: animated, not Kids, and actually made for grown-ups
        "remove": ["Justice League x RWBY: Part One", "Justice League x RWBY: Part Two", "Game of Thrones: History & Lore",
                   "Caminandes", "Classic Fox Kids / Kids' WB Blocks"],
        "add": ["Space Ghost Coast to Coast", "The Ren & Stimpy Show", "Shorties Watchin' Shorties"],
    },
    "tv/scifi": {"add": ["Game of Thrones: History & Lore", "Seven Days"], "remove": ["Filter", "Alice", "Ancient Aliens"]},
    "tv/docs": {"remove": ["Seven Days", "Arena", "Icons"]},
    "tv/drama": {"remove": ["Cheat!", "Filter", "Girlfriends", "Seven Days", "IGPX", "48 Hours", "Dateline NBC",
                            "WWE Friday Night SmackDown"],
                 "add": ["Tyler Perry's If Loving You Is Wrong", "Tyler Perry's The Haves and the Have Nots"]},
    "tv/reality": {"remove": ["Cybill"]},
    "tv/news": {"add": ["48 Hours", "Dateline NBC", "Crossfire"]},
    "tv/horror": {"add": ["Tales from the Crypt", "Tales from the Darkside", "Are You Afraid of the Dark?", "Freddy's Nightmares",
                          "Perversions of Science", "The Hitchhiker", "Goosebumps"],
                  "remove": ["Cheat!", "Crossfire", "Slow Horses", "Dark Matter"]},
    "tv/comedy": {"add": ["Girlfriends", "Cybill"], "remove": ["Goosebumps"]},
    "tv/talk": {"add": ["Cheat!", "Filter", "X-Play", "Icons", "Arena"],
                "remove": ["Tyler Perry's If Loving You Is Wrong", "Tyler Perry's The Haves and the Have Nots", "Crossfire"]},
    "tv/sports": {"remove": ["DREAM"]},
    # ---- Kids & Family, Movies (automatic rating rule + these)
    "movies/kids": {
        "add": [  # family films with no rating on Wikidata: Disney Channel / Nickelodeon originals, studio kids films
            "Spy Kids (2001)", "Spy Kids 2: The Island of Lost Dreams (2002)", "Spy Kids 3-D: Game Over (2003)", "Spy Kids: All the Time in the World (2011)",  # PG, added Dec 31 2026
            "16 Wishes", "A Ring of Endless Light", "Alley Cats Strike", "Brink!", "Cadet Kelly", "Can of Worms", "Cow Belles",
            "Double Teamed", "Full-Court Miracle", "Geek Charming", "Genius", "Get a Clue", "Gotta Kick It Up!", "Halloweentown",
            "Halloweentown II: Kalabar's Revenge", "Halloweentown High", "Return to Halloweentown", "Hatching Pete", "Horse Sense",
            "Hounded", "Jett Jackson: The Movie", "Johnny Tsunami", "Jumping Ship", "Lemonade Mouth", "Let It Shine",
            "Miracle in Lane 2", "Mom's Got a Date with a Vampire", "Northern Lights (1997)", "Phantom of the Megaplex",
            "Pixel Perfect", "Princess Protection Program", "Quints", "Radio Rebel", "Rags", "Read It and Weep", "Ready to Run",
            "Right on Track", "Rip Girls", "Smart House", "Spectacular!", "Stepsister from Planet Weird", "Stuck in the Suburbs",
            "The Cheetah Girls", "The Color of Friendship", "The Jennie Project", "The Luck of the Irish", "The Other Me",
            "The Thirteenth Year", "The Ultimate Christmas Present", "Tru Confessions", "Twitches", "Up, Up and Away",
            "Wizards of Waverly Place: The Movie", "You Lucky Dog", "Zenon: Girl of the 21st Century", "Zenon: The Zequel",
            "Zenon: Z3", "Minutemen", "High School Musical", "High School Musical 2", "High School Musical 3: Senior Year",
            "Hannah Montana: The Movie", "Good Burger", "Billy & Mandy's Wrath of the Spider Queen", "Dexter's Laboratory: Ego Trip",
            "Barbie as Rapunzel", "Barbie as the Princess and the Pauper", "Barbie of Swan Lake", "Barbie in the Nutcracker",
            "The Land Before Time II: The Great Valley Adventure", "The Brave Little Toaster Goes to Mars", "Cats Don't Dance",
            "Open Season", "The Ant Bully", "Surf's Up", "Daddy Day Care", "Daddy Day Camp", "RV", "Mountain Family Robinson",
            "The Further Adventures of the Wilderness Family", "Mighty Morphin Power Rangers: Once & Always",
            "Turbo: A Power Rangers Movie", "Big Buck Bunny", "Anastasia", "The Swan Princess", "All Dogs Go to Heaven 2",
            "Paulie", "Kazaam", "Rookie of the Year", "Fly Away Home", "Like Mike", "Holes", "Beethoven", "Little Giants",
            "Harriet the Spy (1996)", "Heavyweights", "Blank Check", "Spirit: Stallion of the Cimarron", "Babe",
            "Hocus Pocus", "Coraline", "Scooby-Doo on Zombie Island", "Herbie: Fully Loaded", "Cheaper by the Dozen",
            "Charlotte's Web", "Bridge to Terabithia", "Man of the House (1995)", "Flubber", "The Santa Clause",
            "The Santa Clause 2", "Toy Story", "Mary Poppins", "Angels in the Outfield", "Honey, I Blew Up the Kid",
            "George of the Jungle", "Tooth Fairy", "Freaky Friday (2003)", "The Pacifier", "Night at the Museum",
            "Beauty and the Beast (1991)", "Atlantis: The Lost Empire", "Bedknobs and Broomsticks", "Hook", "Jumanji",
            "The Mighty Ducks", "Mighty Morphin Power Rangers: The Movie",
        ],
        "remove": ["Friday (1995)", "Howard the Duck", "Super Mario Bros.", "Who Framed Roger Rabbit", "Corpse Bride",
                   "Avatar", "Cutthroat Island", "Batman: Under the Red Hood", "Caddyshack", "Legally Blonde", "Sling Blade",
                   "Sausage Party", "Beavis and Butt-Head Do America", "South Park: Bigger, Longer & Uncut", "Eight Crazy Nights",
                   "Spirited Away", "Sita Sings the Blues", "Charge", "Cosmos Laundromat", "Elephants Dream", "Tears of Steel",
                   "Singularity", "Sprite Fright", "Coffee Run", "Agent 327: Operation Barbershop", "Hero (2018)", "Glass Half",
                   "Wing It!", "Sintel", "Home Alone: The Anime", "Dragon Ball Z: Cooler's Revenge", "Labyrinth",
                   "The 7th Voyage of Sinbad", "Dr. Strange", "Supergirl", "First Kid", "Journey Back to Oz",
                   "Power Rangers (2017)", "The Last Starfighter", "Tron",
                   "The Truman Show", "Short Circuit", "Short Circuit 2", "Wolfwalkers"],
    },
    "movies/animation": {"remove": []},
    "movies/docs": {"remove": ["Tyler Perry's A Madea Family Funeral", "Tyler Perry's A Madea Homecoming", "Tyler Perry's Boo 2! A Madea Halloween",
                               "Tyler Perry's Boo! A Madea Halloween", "Tyler Perry's Joe's College Road Trip", "Tyler Perry's Madea Goes to Jail",
                               "Tyler Perry's Madea's Witness Protection", "Tyler Perry's The Family That Preys"]},
    "movies/comedy": {"add": ["Tyler Perry's A Madea Family Funeral", "Tyler Perry's A Madea Homecoming", "Tyler Perry's Boo 2! A Madea Halloween",
                              "Tyler Perry's Boo! A Madea Halloween", "Tyler Perry's Joe's College Road Trip", "Tyler Perry's Madea Goes to Jail",
                              "Tyler Perry's Madea's Witness Protection", "Tyler Perry's Madea's Big Happy Family", "Friday (1995)",
                              "Next Friday", "Friday After Next", "Half Baked", "Beavis and Butt-Head Do America", "Sausage Party",
                              "South Park: Bigger, Longer & Uncut", "Eight Crazy Nights"],
                      "remove": ["Friday the 13th", "Boyz n the Hood", "Twilight", "A Walk to Remember", "The Outsiders",
                                 "The Basketball Diaries", "Rebel Without a Cause", "Hoosiers", "Elephant", "You Got Served",
                                 "The Karate Kid Part III", "Supergirl", "Twitches"]},
    "movies/romance": {"remove": ["Cries Unheard", "Abandoned And Deceived", "Prosecuting Casey Anthony", "Two Mothers for Zachary",
                                  "Betty and Coretta", "Stranded", "Last Call", "The Client List"]},
    "movies/drama": {"add": ["Tyler Perry's The Family That Preys"]},
    "movies/horror": {"add": ["Friday the 13th"]},
    # ---- hubs (brand programming only; broadcast networks by original network)
    "hub/hbo": {"remove": ["Derry Girls", "The Girls Next Door", "Beyond Westworld (1980)", "Journey Back to Oz", "The Wizard of Oz (1925)"],
                "add": ["HBO Boxing After Dark", "HBO World Championship Boxing", "George Carlin Stand-Up Archive", "Chernobyl",
                        "Dune: Prophecy", "The Wonderful Wizard of Oz (1986)"]},
    "hub/nick": {"add": ["Nick Arcade", "Wolverine and the X-Men", "The Ren & Stimpy Show S3", "The Ren & Stimpy Show S5",
                         "The Ren & Stimpy Show: The Classics", "The Rugrats Movie", "Rugrats in Paris: The Movie",
                         "Jimmy Neutron: Boy Genius", "Good Burger", "The SpongeBob SquarePants Movie", "The Wild Thornberrys Movie",
                         "Harriet the Spy (1996)", "Rags", "Spectacular!", "Clockstoppers", "Double Dare"]},
    "hub/cartoon": {"remove": ["One Piece"],
                    "add": ["Baby Looney Tunes", "Batman: The Brave and the Bold", "Justice League", "Krypto the Superdog",
                            "Pokémon Chronicles", "The Tom and Jerry Show", "Toonami Classic Blocks", "Powerpuff Girls Z"]},
    "hub/disney": {"remove": ["She-Ra and the Princesses of Power", "Sonic Prime", "Sonic Underground", "Toonami Classic Blocks",
                              "X-Men: Evolution", "Classic Fox Kids / Kids' WB Blocks"],
                   "add": ["Cory in the House", "A Bug's Life", "A Goofy Movie", "Aladdin", "An Extremely Goofy Movie",
                           "Atlantis: The Lost Empire", "Bambi", "Beauty and the Beast (1991)", "Bedknobs and Broomsticks", "Bolt",
                           "Big Hero 6", "Brother Bear", "Chicken Little", "Cinderella II: Dreams Come True", "Dumbo", "Fantasia",
                           "Finding Nemo", "Hercules", "Lady and the Tramp", "Mary Poppins", "Meet the Robinsons", "Monsters, Inc.",
                           "Monsters University", "Mulan", "Peter Pan", "Pinocchio", "Pocahontas", "Ratatouille", "Sleeping Beauty",
                           "Snow White and the Seven Dwarfs", "Tangled", "Tarzan", "The Fox and the Hound 2", "The Hunchback of Notre Dame",
                           "The Incredibles", "The Jungle Book (1967)", "The Little Mermaid", "The Return of Jafar", "The Tigger Movie",
                           "Toy Story 2", "Toy Story 3", "Treasure Planet", "Up", "WALL-E", "Freaky Friday (2003)", "Herbie: Fully Loaded",
                           "Holes", "Flubber", "The Parent Trap (1998)", "The Santa Clause", "The Santa Clause 2", "George of the Jungle",
                           "Homeward Bound: The Incredible Journey", "Heavyweights", "Blank Check", "The Mighty Ducks",
                           "Angels in the Outfield", "Inspector Gadget", "Hocus Pocus", "Honey, I Blew Up the Kid", "Man of the House (1995)",
                           "The Pacifier", "Bridge to Terabithia", "Tron", "The Rocketeer", "Hannah Montana: The Movie",
                           "High School Musical 2", "High School Musical 3: Senior Year", "Twitches", "Halloweentown",
                           "Halloweentown High", "Return to Halloweentown", "16 Wishes", "Alley Cats Strike", "A Ring of Endless Light",
                           "Brink!", "Cadet Kelly", "Can of Worms", "Cow Belles", "Double Teamed", "Don't Look Under the Bed",
                           "Full-Court Miracle", "Geek Charming", "Genius", "Get a Clue", "Gotta Kick It Up!", "Hatching Pete",
                           "Horse Sense", "Hounded", "Jett Jackson: The Movie", "Johnny Tsunami", "Jumping Ship", "Lemonade Mouth",
                           "Let It Shine", "Miracle in Lane 2", "Mom's Got a Date with a Vampire", "Northern Lights (1997)",
                           "Phantom of the Megaplex", "Pixel Perfect", "Princess Protection Program", "Quints", "Radio Rebel",
                           "Read It and Weep", "Ready to Run", "Right on Track", "Rip Girls", "Smart House", "Stepsister from Planet Weird",
                           "Stuck in the Suburbs", "The Cheetah Girls", "The Color of Friendship", "The Jennie Project",
                           "The Luck of the Irish", "The Other Me", "The Thirteenth Year", "The Ultimate Christmas Present",
                           "Tru Confessions", "Up, Up and Away", "Wizards of Waverly Place: The Movie", "You Lucky Dog",
                           "Zenon: Girl of the 21st Century", "Zenon: The Zequel", "Zenon: Z3", "Minutemen", "Halloweentown II: Kalabar's Revenge",
                           "Who Framed Roger Rabbit", "Avengers Assemble", "Ultimate Spider-Man", "Hulk and the Agents of S.M.A.S.H."]},
    "hub/mtv": {"add": ["Jackass", "Wildboyz", "Viva La Bam", "Homewrecker", "Jackass: The Movie", "Beavis and Butt-Head Do America"]},
    "hub/comedycentral": {"remove": ["George Carlin Stand-Up Archive"],
                          "add": ["Shorties Watchin' Shorties"]},
    "hub/marvel": {"add": ["Spider-Man (2002)", "X-Men: Evolution", "Avengers Assemble", "Ultimate Spider-Man",
                           "Hulk and the Agents of S.M.A.S.H.", "Blade II", "Blade: Trinity"]},
    "hub/dc": {"add": ["Superman (2025)", "Justice League x RWBY: Part One", "Justice League x RWBY: Part Two", "Smallville",
                       "Superman II: The Richard Donner Cut"]},
    "hub/nbc": {"remove": ["WWE Ruthless Aggression"],
                "add": ["ALF", "Adam-12", "Amen", "Cheers", "Chuck", "Crime Story", "Dateline NBC", "Dragnet", "Eerie, Indiana",
                        "Fear Factor", "Fired Up", "Friends", "Get Smart", "Gimme a Break!", "Hill Street Blues", "Hunter",
                        "Just Shoot Me!", "Knight Rider", "Law & Order: Special Victims Unit", "Saved by the Bell",
                        "Saved by the Bell: The New Class", "Sanford and Son", "The A-Team", "The Banana Splits Adventure Hour",
                        "The Cosby Show", "The Office (US)", "The Smurfs", "The Secret Squirrel Show", "Weakest Link",
                        "World's Most Amazing Videos", "Quantum Leap (1989)", "Shōgun (1980 Miniseries)", "The Underdog Show",
                        "The 100 Lives of Black Jack Savage", "Baywatch", "To Catch a Predator", "NBC Nightly News", "Today",
                        "Meet the Press", "Highway to Heaven"]},
    "hub/cbs": {"remove": ["Sagwa, the Chinese Siamese Cat", "The Underdog Show"],
                "add": ["60 Minutes", "48 Hours", "Alice", "Cagney & Lacey", "Cybill", "Dallas", "Designing Women",
                        "Everybody Loves Raymond", "Gilligan's Island", "Good Times", "Jake and the Fatman", "Judging Amy", "Kid Nation",
                        "Kojak", "M*A*S*H", "Major Dad", "Mister Ed", "Murder, She Wrote", "Murphy Brown", "Newhart",
                        "Northern Exposure", "Picket Fences", "Still Standing", "The Beverly Hillbillies", "The Bob Newhart Show",
                        "The Dukes of Hazzard", "The Golden Palace", "The Honeymooners", "The Incredible Hulk", "The Jeffersons",
                        "The King of Queens", "The Lucy-Desi Comedy Hour", "The Many Loves of Dobie Gillis", "The Mary Tyler Moore Show",
                        "The Mentalist", "The Munsters", "The Twilight Zone", "Without a Trace", "Yes, Dear", "Cadillacs and Dinosaurs",
                        "Space Ghost and Dino Boy", "The Herculoids", "Wacky Races", "Speed Buggy", "CBS Evening News", "Face the Nation"]},
    "hub/abc": {"remove": ["Cadillacs and Dinosaurs", "Harry and His Bucket Full of Dinosaurs", "Saved by the Bell",
                           "Saved by the Bell: The New Class", "The 100 Lives of Black Jack Savage", "Walking with Dinosaurs (1999)"],
                "add": ["20/20", "Barney Miller", "Boy Meets World", "Coach", "Dharma & Greg", "Extreme Makeover: Home Edition",
                        "Growing Pains", "Hangin' with Mr. Cooper", "Hart to Hart", "Home Improvement", "Life Goes On", "Moonlighting",
                        "NYPD Blue", "Naked City", "Perfect Strangers", "Police Squad!", "Recess", "Roseanne", "Samantha Who?",
                        "Starsky & Hutch", "Street Hawk", "The Addams Family", "The Adventures of Ozzie and Harriet", "The Patty Duke Show",
                        "The Rookies", "Three's Company", "Two of a Kind", "Vega$", "Welcome Back, Kotter", "Family Matters", "Taxi",
                        "Battlestar Galactica (1978)", "Spider-Woman", "Scrubs", "Jonny Quest", "The Jetsons", "Top Cat", "Jabberjaw",
                        "Hong Kong Phooey", "Laff-a-Lympics", "Captain Caveman and the Teen Angels", "A Pup Named Scooby-Doo",
                        "The Scooby-Doo Show", "Good Morning America", "Nightline", "ABC Evening News"]},
    "hub/lifetime": {"remove": ["Carnival of Souls", "The Sadist", "They Made Me a Killer"],
                     "add": ["Intimate Portrait", "Live PD Presents: Women on Patrol"]},
    "hub/syfy": {"remove": ["Assignment Outer Space", "Attack of the Monsters", "Prisoners of the Lost Universe", "Andromeda Breakthrough",
                            "Secret Agent (Danger Man)", "Star Blazers: Comet Empire", "Tales from the Darkside", "Red Dwarf",
                            "Doctor Who (Classic)"],
                 "add": ["Scare Tactics"]},
    "hub/ae": {"remove": ["Hardcore Pawn", "Lizard Lick Towing", "To Catch a Predator", "The Office (US)", "Viva La Bam", "1000 Ways to Die",
                          "Kansas City Confidential", "The Jackie Robinson Story", "The Legend of Marilyn Monroe", "Manufacturing Consent",
                          "A Biography of America", "Forensic Files (Rare Specials)", "The Adventures of Sherlock Holmes (1954)"],
               "add": ["Biography", "Live PD: Wanted"]},
    "hub/spike": {"remove": ["Freaked", "Scream (1996) Unrated", "The League of Extraordinary Gentlemen", "Grappler Baki: The Ultimate Fighter",
                             "Thunder in Paradise", "Unsolved Mysteries"],
                  "add": ["1000 Ways to Die", "ECW on TNN"]},
    "hub/fx": {"remove": ["Tales of Wells Fargo", "Shōgun (1980 Miniseries)", "Super Dave: Daredevil for Hire", "Legion of Super Heroes",
                          "The League of Gentlemen"]},
    "hub/kidswb": {"remove": ["Pokémon Chronicles"],
                   "add": ["Batman Beyond", "Static Shock", "Superman: The Animated Series", "The New Batman Adventures", "The Batman",
                           "X-Men: Evolution", "Legion of Super Heroes", "Cardcaptors"]},
    "hub/foxkids": {"add": ["X-Men", "Spider-Man (1994)", "Batman: The Animated Series", "Silver Surfer", "Spider-Man Unlimited",
                            "Super Dave: Daredevil for Hire", "Mighty Morphin Power Rangers", "Animaniacs"]},
    "hub/thewb": {"remove": ["12 oz. Mouse", "Harvey Birdman, Attorney at Law", "The Venture Bros.", "Xavier: Renegade Angel",
                             "Justice League x RWBY: Part One", "Justice League x RWBY: Part Two", "Captain N: The Game Master",
                             "Captain Planet and the Planeteers", "Harvey Girls Forever!", "Miss Spider's Sunny Patch Friends",
                             "Powerpuff Girls Z", "The Adventures of Rocky and Bullwinkle (2018)", "The Wonderful Wizard of Oz (1986)"],
                  "add": ["Smallville", "Buffy the Vampire Slayer", "The Wayans Bros.", "Roswell"]},
    "hub/upn": {"remove": ["The Twilight Zone", "Doctor in the House (1969)", "Smallville", "Cory in the House"]},
    "hub/bet": {"remove": ["The Boondocks"]},
    "hub/xsports": {},
}


# ---------------------------------------------------------------- helpers
def resolver(shows, movies):
    by = {}
    for it in shows + movies:
        by.setdefault(jsnorm(it["n"]), []).append(it)

    def res(title, ty=None):
        m = re.match(r"^(.*?)\s*\((\d{4})\)\s*$", title)
        out = []
        # literal title first (series names can carry a year, e.g. "Quantum Leap (1989)"), then "Name (Year)"
        for name, yr in [(title, None)] + ([(m.group(1), int(m.group(2)))] if m else []):
            for it in by.get(jsnorm(name), []):
                if ty and it["t"] != ty:
                    continue
                if yr is not None and abs(it["y"] - yr) > 1:
                    continue
                if it not in out:
                    out.append(it)
            if out:
                break
        if not ty and yr is None and any(i["t"] == "s" for i in out):
            out = [i for i in out if i["t"] == "s"]  # bare name in a hub = the series, not a same-named movie
        return out
    return res


def matchrule(r, it, kidt):
    k = it["key"]
    if k in r.get("exc", ()):
        return False
    if k in r.get("inc", ()):
        return True
    if r.get("only"):
        return False
    g = it["g"]
    top = g[:r.get("top", 2)]
    if r.get("kidflag") == 1 and not it["kid"]:
        return False
    if r.get("kids") == 1 and not kidt:
        return False
    if r.get("kids") == 0 and kidt:
        return False
    if r.get("ymax") and not (it["y"] and r.get("ymin", 0) <= it["y"] <= r["ymax"]):
        return False
    has = not r.get("any") and not r.get("anyTop") and not r.get("nets")
    if any(x in g for x in r.get("any", [])):
        has = True
    if any(x in top for x in r.get("anyTop", [])):
        has = True
    if not has and it["net"] in r.get("nets", []):
        has = True
    if not has:
        return False
    if any(x in g for x in r.get("none", [])):
        return False
    if r.get("noneFirst") and g and g[0] in r["noneFirst"]:
        return False
    if it["net"] in r.get("notNets", []):
        return False
    return True


def membership(tax, hubs, shows, movies):
    out = {}
    for ty, lst in (("tv", shows), ("movies", movies)):
        kr = [r for r in tax[ty] if r["id"] == "kids"]
        kid = {it["key"]: bool(kr and matchrule(kr[0], it, False)) for it in lst}
        for r in tax[ty]:
            out[ty + "/" + r["id"]] = [it for it in lst if matchrule(r, it, kid[it["key"]])]
    for h in hubs["hubs"]:
        gl, inc, exc = h.get("genres", []), set(h.get("inc", [])), set(h.get("exc", []))
        out["hub/" + h["id"]] = [it for it in shows + movies if it["key"] not in exc and
                                 (it["key"] in inc or it["net"] in h["nets"] or any(x in it["g"] for x in gl))]
    return out


def label(it):
    return "%s (%s)" % (it["n"], it["y"]) if it["t"] == "m" and it["y"] else it["n"]


def main():
    shows, movies = load_items()
    rp, rat = signals(shows, movies)
    if "--fetch" in sys.argv:
        fetch_ratings(movies, rp, rat)
        rp, rat = signals(shows, movies)
    tp, hp, op = (os.path.join(CFG, x) for x in ("taxonomy.json", "hubs.json", "overrides.json"))
    tax, hubs = J(tp), J(hp)
    ov = J(op) if os.path.exists(op) else {}
    res = resolver(shows, movies)

    # "before" = the rules with no title lists (kids rule as the old runtime rule if this is the first run)
    def strip(t):
        t = json.loads(json.dumps(t))
        for ty in ("tv", "movies"):
            for r in t.get(ty, []):
                r.pop("inc", None); r.pop("exc", None)
        for h in t.get("hubs", []):
            h.pop("inc", None); h.pop("exc", None)
        return t
    before = membership(strip(tax), strip(hubs), shows, movies) if "--report" in sys.argv else None

    for ty in ("tv", "movies"):
        for r in tax[ty]:
            r.pop("inc", None); r.pop("exc", None)
    for h in hubs["hubs"]:
        h.pop("inc", None); h.pop("exc", None)

    # 1. strict Kids & Family allow-lists
    why = {}
    for ty, lst, fn in (("tv", shows, kid_show), ("movies", movies, kid_movie)):
        kr = [r for r in tax[ty] if r["id"] == "kids"][0]
        for k in ("kidflag", "any", "anyTop", "top", "none", "kids"):
            kr.pop(k, None)
        kr["only"] = 1
        inc = []
        for it in lst:
            ok, w = fn(it)
            why[(ty, it["key"])] = w
            if ok:
                inc.append(it["key"])
        kr["inc"] = inc

    # 2. curation, then 3. Chase's overrides (last word)
    unresolved = []
    sets = {}
    for src_name, src in (("curation", CURATION), ("overrides", {**{("hub/" + k): v for k, v in ov.get("hubs", {}).items()},
                                                                    **ov.get("genres", {})})):
        for gk, ch in src.items():
            if gk.startswith("_"):
                continue
            ty = None if gk.startswith("hub/") else ("s" if gk.startswith("tv/") else "m")
            st = sets.setdefault(gk, {"add": set(), "remove": set()})
            for op_ in ("add", "remove"):
                for title in ch.get(op_, []):
                    its = res(title, ty)
                    if not its:
                        unresolved.append("%s %s %s: %s" % (src_name, gk, op_, title))
                    for it in its:
                        other = "remove" if op_ == "add" else "add"
                        st[other].discard(it["key"])
                        st[op_].add(it["key"])
                        if gk.endswith("/kids"):
                            why[(gk.split("/")[0], it["key"])] = ("%s: forced %s" % (src_name, "in" if op_ == "add" else "out"))
    # 4. live-action family titles (theatrical G/PG films, family sitcoms off the kids networks) also keep their
    #    regular genres; everything else in Kids & Family stays out of the grown-up genres ('kids': 0).
    for ty, lst in (("tv", shows), ("movies", movies)):
        st = sets.get(ty + "/kids", {"add": set(), "remove": set()})
        kids = (set([r for r in tax[ty] if r["id"] == "kids"][0]["inc"]) | st["add"]) - st["remove"]
        for it in lst:
            if it["key"] not in kids or not crossover(it):
                continue
            for r in tax[ty]:
                if r.get("kids") == 0 and matchrule(r, it, False):
                    g = sets.setdefault(ty + "/" + r["id"], {"add": set(), "remove": set()})
                    if it["key"] not in g["remove"]:
                        g["add"].add(it["key"])
                        why[("x", ty + "/" + r["id"], it["key"])] = 1
    for gk, st in sets.items():
        if gk.startswith("hub/"):
            h = [x for x in hubs["hubs"] if x["id"] == gk[4:]]
            if not h:
                unresolved.append("unknown hub " + gk); continue
            h = h[0]
        else:
            ty, gid = gk.split("/", 1)
            h = [r for r in tax.get(ty, []) if r["id"] == gid]
            if not h:
                unresolved.append("unknown genre " + gk); continue
            h = h[0]
        if h.get("only"):
            h["inc"] = sorted((set(h.get("inc", [])) | st["add"]) - st["remove"])
        else:
            if st["add"]: h["inc"] = sorted(st["add"])
            if st["remove"]: h["exc"] = sorted(st["remove"])
    for ty in ("tv", "movies"):
        for r in tax[ty]:
            if "inc" in r: r["inc"] = sorted(set(r["inc"]))

    tax["_help"] = re.sub(r" Title lists:.*$", "", tax["_help"]) + (
        " Title lists: 'inc' / 'exc' = title keys forced in / out ('s:<norm name>' or 'm:<norm name>:<year>'); 'only': 1 = the rule"
        " matches its 'inc' list and nothing else (Kids & Family is a strict allow-list). These lists are GENERATED by"
        " scripts/preview_taxonomy.py from ratings + Hark's curation + config/overrides.json - edit overrides.json, then re-run it.")
    hubs["_help"] = re.sub(r" Title lists:.*$", "", hubs["_help"]) + (
        " Title lists: 'inc' / 'exc' = title keys forced into / out of a hub, GENERATED by scripts/preview_taxonomy.py"
        " (Hark's curation + config/overrides.json) - edit overrides.json, then re-run it.")
    with open(tp, "w") as f:
        json.dump(tax, f, indent=1, ensure_ascii=False); f.write("\n")
    with open(hp, "w") as f:
        f.write(dump_hubs(hubs))

    after = membership(tax, hubs, shows, movies)
    for u in unresolved:
        print("UNRESOLVED", u)
    for k in sorted(after):
        print("%-22s %4d" % (k, len(after[k])))
    if "--report" in sys.argv:
        write_report(sys.argv[sys.argv.index("--report") + 1], before, after, why, tax, hubs, unresolved)


def dump_hubs(hubs):
    lines = ["{", '  "_help": %s,' % json.dumps(hubs["_help"], ensure_ascii=False), '  "min": %d,' % hubs.get("min", 8), '  "hubs": [']
    for i, h in enumerate(hubs["hubs"]):
        lines.append("    " + json.dumps(h, ensure_ascii=False) + ("," if i < len(hubs["hubs"]) - 1 else ""))
    lines += ["  ]", "}", ""]
    return "\n".join(lines)


def write_report(path, before, after, why, tax, hubs, unresolved):
    names = {}
    for ty in ("tv", "movies"):
        for r in tax[ty]:
            names[ty + "/" + r["id"]] = ("TV · " if ty == "tv" else "Movies · ") + r["t"]
    for h in hubs["hubs"]:
        names["hub/" + h["id"]] = "Hub · " + h["t"]
    L = ["# Cable v5 preview: taxonomy audit", "",
         "Generated by `scripts/preview_taxonomy.py --report`. Before = the Dec 2026 rules without title lists; after = what the preview shows now.",
         "Kids & Family is now a strict allow-list: a title is in only with a family signal **and** a family rating "
         "(MPAA G/PG, or FSK 0/6 / BBFC U/PG when there is no MPAA rating) **and** no horror/adult genre; titles with no rating at all are in only from the hand-checked list "
         "(Disney Channel / Nickelodeon originals, studio kids films). TV kids = kids networks + TVmaze 'Children' + hand review. Anything unsure stays out.", "",
         "| Section | Before | After | Removed | Added |", "|---|---:|---:|---:|---:|"]
    keys = [k for k in after if not k.startswith("hub/")] + [k for k in after if k.startswith("hub/")]
    for k in keys:
        b, a = {i["key"] for i in before.get(k, [])}, {i["key"] for i in after[k]}
        L.append("| %s | %d | %d | %d | %d |" % (names.get(k, k), len(b), len(a), len(b - a), len(a - b)))
    L.append("")
    for k in keys:
        bi, ai = {i["key"]: i for i in before.get(k, [])}, {i["key"]: i for i in after[k]}
        rem = sorted((bi[x] for x in set(bi) - set(ai)), key=lambda i: i["n"].lower())
        add = sorted((ai[x] for x in set(ai) - set(bi)), key=lambda i: i["n"].lower())
        if not rem and not add:
            continue
        L.append("## %s (%d → %d)" % (names.get(k, k), len(bi), len(ai)))
        ty = k.split("/")[0]
        if rem:
            L.append("**Removed (%d):** " % len(rem) + "; ".join(
                label(i) + (" — " + why.get((ty, i["key"]), "") if k.endswith("/kids") else "") for i in rem))
        if add:
            L.append("")
            L.append("**Added (%d):** " % len(add) + "; ".join(label(i) for i in add))
        L.append("")
    for ty, t in (("movies", "Kids & Family movies"), ("tv", "Kids & Family TV")):
        lst = sorted(after[ty + "/kids"], key=lambda i: i["n"].lower())
        L.append("## Full list: %s (%d)" % (t, len(lst)))
        L.append("")
        L.append("; ".join(label(i) + " — " + why.get((ty, i["key"]), "") for i in lst))
        L.append("")
    if unresolved:
        L.append("## Curation lines that matched no title in the catalog")
        L += ["- " + u for u in unresolved]
    with open(path, "w") as f:
        f.write("\n".join(L) + "\n")
    print("report ->", path)


if __name__ == "__main__":
    main()
