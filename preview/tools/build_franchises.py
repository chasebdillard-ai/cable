#!/usr/bin/env python3
"""Cable franchise chains -> preview/config/franchises.json (read by the web app AND Roku 5.0).

What it is: ordered CHAINS of films that continue each other, keyed by exact title + year, one chain per continuity /
timeline (a remake or reboot is its own chain: Halloween 1978 -> II 1981 is not Halloween 2007 -> II 2009, which is not
Halloween 2018 -> Kills -> Ends). At the end of a film the player counts down into the NEXT film of the SAME chain.

Rules (so a wrong jump never happens):
  * A film is matched by normalized title AND exact year against the On Demand catalog (roku/v2/odx/idx.json "mv").
    Aliases cover catalog naming ("Star Wars" 1977 = Episode IV).
  * "next" only links two films that are ADJACENT in the chain and both in the catalog. If the film right after is not
    in the catalog, there is no autoplay (recommendations only) - we never skip an entry.
  * A film listed in more than one chain gets no "next" at all (ambiguous), recommendations only.
  * Order = release order within a continuity (documented per chain in "order"). Star Wars uses release order.
Source: hand-curated from each franchise's published release history (Wikidata "followed by" / "part of the series"
was the reference for the orderings); add or fix a chain below and re-run:  python3 preview/tools/build_franchises.py
Output: { v, _help, chains: [{id, title, order, films: [{t, y, ci|null}]}], next: {"<ci>": <next ci>} }"""
import json, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "preview", "config", "franchises.json")

R = "release"
CHAINS = [
  ("harry-potter", "Harry Potter + Wizarding World", R, [("Harry Potter and the Sorcerer's Stone", 2001), ("Harry Potter and the Chamber of Secrets", 2002), ("Harry Potter and the Prisoner of Azkaban", 2004), ("Harry Potter and the Goblet of Fire", 2005), ("Harry Potter and the Order of the Phoenix", 2007), ("Harry Potter and the Half-Blood Prince", 2009), ("Harry Potter and the Deathly Hallows: Part 1", 2010), ("Harry Potter and the Deathly Hallows: Part 2", 2011), ("Fantastic Beasts and Where to Find Them", 2016), ("Fantastic Beasts: The Crimes of Grindelwald", 2018), ("Fantastic Beasts: The Secrets of Dumbledore", 2022)]),
  ("star-wars", "Star Wars (Skywalker saga, release order)", R, [(["Star Wars", "Star Wars: Episode IV - A New Hope", "Star Wars: A New Hope"], 1977), (["The Empire Strikes Back", "Star Wars: Episode V - The Empire Strikes Back"], 1980), (["Return of the Jedi", "Star Wars: Episode VI - Return of the Jedi"], 1983), ("Star Wars: Episode I - The Phantom Menace", 1999), ("Star Wars: Episode II - Attack of the Clones", 2002), ("Star Wars: Episode III - Revenge of the Sith", 2005), ("Star Wars: The Force Awakens", 2015), ("Star Wars: The Last Jedi", 2017), ("Star Wars: The Rise of Skywalker", 2019)]),
  ("mcu", "Marvel Cinematic Universe (release order)", R, [("Iron Man", 2008), ("The Incredible Hulk", 2008), ("Iron Man 2", 2010), ("Thor", 2011), ("Captain America: The First Avenger", 2011), (["The Avengers", "Marvel's The Avengers"], 2012), ("Iron Man 3", 2013), ("Thor: The Dark World", 2013), ("Captain America: The Winter Soldier", 2014), ("Guardians of the Galaxy", 2014), ("Avengers: Age of Ultron", 2015), ("Ant-Man", 2015), ("Captain America: Civil War", 2016), ("Doctor Strange", 2016), ("Guardians of the Galaxy Vol. 2", 2017), ("Spider-Man: Homecoming", 2017), ("Thor: Ragnarok", 2017), ("Black Panther", 2018), ("Avengers: Infinity War", 2018), ("Ant-Man and the Wasp", 2018), ("Captain Marvel", 2019), ("Avengers: Endgame", 2019), ("Spider-Man: Far From Home", 2019)]),
  ("toy-story", "Toy Story", R, [("Toy Story", 1995), ("Toy Story 2", 1999), ("Toy Story 3", 2010), ("Toy Story 4", 2019)]),
  ("die-hard", "Die Hard", R, [("Die Hard", 1988), ("Die Hard 2", 1990), ("Die Hard with a Vengeance", 1995), ("Live Free or Die Hard", 2007), ("A Good Day to Die Hard", 2013)]),
  ("terminator", "Terminator", R, [("The Terminator", 1984), ("Terminator 2: Judgment Day", 1991), ("Terminator 3: Rise of the Machines", 2003), ("Terminator Salvation", 2009)]),
  ("friday", "Friday trilogy", R, [("Friday", 1995), ("Next Friday", 2000), ("Friday After Next", 2002)]),
  ("home-alone", "Home Alone", R, [("Home Alone", 1990), ("Home Alone 2: Lost in New York", 1992)]),
  ("madea", "Madea (Tyler Perry films, release order)", R, [(["Tyler Perry's Madea Goes to Jail", "Madea Goes to Jail"], 2009), (["Tyler Perry's Madea's Big Happy Family", "Madea's Big Happy Family"], 2011), (["Tyler Perry's Madea's Witness Protection", "Madea's Witness Protection"], 2012), (["Tyler Perry's A Madea Christmas", "A Madea Christmas"], 2013), (["Tyler Perry's Boo! A Madea Halloween", "Boo! A Madea Halloween"], 2016), (["Tyler Perry's Boo 2! A Madea Halloween", "Boo 2! A Madea Halloween"], 2017), (["Tyler Perry's A Madea Family Funeral", "A Madea Family Funeral"], 2019), (["Tyler Perry's A Madea Homecoming", "A Madea Homecoming"], 2022)]),
  ("childs-play", "Child's Play (original continuity)", R, [("Child's Play", 1988), ("Child's Play 2", 1990), ("Child's Play 3", 1991), ("Bride of Chucky", 1998), ("Seed of Chucky", 2004), ("Curse of Chucky", 2013), ("Cult of Chucky", 2017)]),
  # Child's Play (2019) is a standalone remake: no chain on purpose.
  ("halloween-thorn", "Halloween (original timeline: 1978, II, 4-6)", R, [("Halloween", 1978), ("Halloween II", 1981), ("Halloween 4: The Return of Michael Myers", 1988), ("Halloween 5: The Revenge of Michael Myers", 1989), ("Halloween: The Curse of Michael Myers", 1995)]),
  ("halloween-h20", "Halloween (H20 timeline)", R, [("Halloween H20: 20 Years Later", 1998), ("Halloween: Resurrection", 2002)]),
  ("halloween-zombie", "Halloween (Rob Zombie remakes)", R, [("Halloween", 2007), ("Halloween II", 2009)]),
  ("halloween-2018", "Halloween (2018 trilogy)", R, [("Halloween", 2018), ("Halloween Kills", 2021), ("Halloween Ends", 2022)]),
  ("friday-13th", "Friday the 13th (original series)", R, [("Friday the 13th", 1980), ("Friday the 13th Part 2", 1981), ("Friday the 13th Part III", 1982), ("Friday the 13th: The Final Chapter", 1984), ("Friday the 13th: A New Beginning", 1985), ("Friday the 13th Part VI: Jason Lives", 1986), ("Friday the 13th Part VII: The New Blood", 1988), ("Friday the 13th Part VIII: Jason Takes Manhattan", 1989), ("Jason Goes to Hell: The Final Friday", 1993), ("Jason X", 2001)]),
  # Friday the 13th (2009) is a standalone reboot: no chain.
  ("elm-street", "A Nightmare on Elm Street (original series)", R, [("A Nightmare on Elm Street", 1984), ("A Nightmare on Elm Street 2: Freddy's Revenge", 1985), ("A Nightmare on Elm Street 3: Dream Warriors", 1987), ("A Nightmare on Elm Street 4: The Dream Master", 1988), ("A Nightmare on Elm Street 5: The Dream Child", 1989), ("Freddy's Dead: The Final Nightmare", 1991), ("Wes Craven's New Nightmare", 1994)]),
  # A Nightmare on Elm Street (2010) is a standalone remake: no chain.
  ("tcm-original", "Texas Chainsaw Massacre (original series)", R, [("The Texas Chain Saw Massacre", 1974), ("The Texas Chainsaw Massacre 2", 1986), ("Leatherface: The Texas Chainsaw Massacre III", 1990), ("Texas Chainsaw Massacre: The Next Generation", 1994)]),
  ("tcm-remake", "Texas Chainsaw Massacre (2003 remake + prequel)", R, [("The Texas Chainsaw Massacre", 2003), ("The Texas Chainsaw Massacre: The Beginning", 2006)]),
  # Texas Chainsaw Massacre (2022) follows the 1974 film directly; only the original is shared, so no chain (ambiguous).
  ("spider-man-raimi", "Spider-Man (Tobey Maguire)", R, [("Spider-Man", 2002), ("Spider-Man 2", 2004), ("Spider-Man 3", 2007)]),
  ("spider-man-webb", "The Amazing Spider-Man (Andrew Garfield)", R, [("The Amazing Spider-Man", 2012), ("The Amazing Spider-Man 2", 2014)]),
  ("spider-verse", "Spider-Verse", R, [("Spider-Man: Into the Spider-Verse", 2018), ("Spider-Man: Across the Spider-Verse", 2023)]),
  ("batman-burton", "Batman (1989-1997 films)", R, [("Batman", 1989), ("Batman Returns", 1992), ("Batman Forever", 1995), ("Batman & Robin", 1997)]),
  ("batman-nolan", "The Dark Knight trilogy", R, [("Batman Begins", 2005), ("The Dark Knight", 2008), ("The Dark Knight Rises", 2012)]),
  ("superman-reeve", "Superman (Christopher Reeve)", R, [("Superman", 1978), ("Superman II", 1980), ("Superman III", 1983), ("Superman IV: The Quest for Peace", 1987)]),
  ("x-men", "X-Men (original films, release order)", R, [("X-Men", 2000), ("X2", 2003), ("X-Men: The Last Stand", 2006), ("X-Men Origins: Wolverine", 2009), ("X-Men: First Class", 2011), ("The Wolverine", 2013), ("X-Men: Days of Future Past", 2014), ("X-Men: Apocalypse", 2016), ("Logan", 2017), ("Dark Phoenix", 2019)]),
  ("blade", "Blade", R, [("Blade", 1998), ("Blade II", 2002), ("Blade: Trinity", 2004)]),
  ("back-to-the-future", "Back to the Future", R, [("Back to the Future", 1985), ("Back to the Future Part II", 1989), ("Back to the Future Part III", 1990)]),
  ("rocky", "Rocky + Creed", R, [("Rocky", 1976), ("Rocky II", 1979), ("Rocky III", 1982), ("Rocky IV", 1985), ("Rocky V", 1990), ("Rocky Balboa", 2006), ("Creed", 2015), ("Creed II", 2018), ("Creed III", 2023)]),
  ("rambo", "Rambo", R, [("First Blood", 1982), ("Rambo: First Blood Part II", 1985), ("Rambo III", 1988), ("Rambo", 2008), ("Rambo: Last Blood", 2019)]),
  ("fast-furious", "Fast & Furious (release order)", R, [("The Fast and the Furious", 2001), ("2 Fast 2 Furious", 2003), ("The Fast and the Furious: Tokyo Drift", 2006), ("Fast & Furious", 2009), ("Fast Five", 2011), ("Fast & Furious 6", 2013), ("Furious 7", 2015), ("The Fate of the Furious", 2017), ("F9", 2021), ("Fast X", 2023)]),
  ("matrix", "The Matrix", R, [("The Matrix", 1999), ("The Matrix Reloaded", 2003), ("The Matrix Revolutions", 2003), ("The Matrix Resurrections", 2021)]),
  ("bourne", "Bourne", R, [("The Bourne Identity", 2002), ("The Bourne Supremacy", 2004), ("The Bourne Ultimatum", 2007), ("The Bourne Legacy", 2012), ("Jason Bourne", 2016)]),
  ("john-wick", "John Wick", R, [("John Wick", 2014), ("John Wick: Chapter 2", 2017), ("John Wick: Chapter 3 - Parabellum", 2019), ("John Wick: Chapter 4", 2023)]),
  ("jurassic", "Jurassic Park / World", R, [("Jurassic Park", 1993), ("The Lost World: Jurassic Park", 1997), ("Jurassic Park III", 2001), ("Jurassic World", 2015), ("Jurassic World: Fallen Kingdom", 2018), ("Jurassic World Dominion", 2022)]),
  ("alien", "Alien (original series)", R, [("Alien", 1979), ("Aliens", 1986), ("Alien 3", 1992), ("Alien Resurrection", 1997)]),
  ("predator", "Predator", R, [("Predator", 1987), ("Predator 2", 1990)]),
  ("mad-max", "Mad Max", R, [("Mad Max", 1979), ("Mad Max 2: The Road Warrior", 1981), ("Mad Max Beyond Thunderdome", 1985), ("Mad Max: Fury Road", 2015), ("Furiosa: A Mad Max Saga", 2024)]),
  ("robocop", "RoboCop (original series)", R, [("RoboCop", 1987), ("RoboCop 2", 1990), ("RoboCop 3", 1993)]),
  ("scream", "Scream", R, [("Scream", 1996), ("Scream 2", 1997), ("Scream 3", 2000), ("Scream 4", 2011), ("Scream", 2022), ("Scream VI", 2023)]),
  ("candyman", "Candyman (original series)", R, [("Candyman", 1992), ("Candyman: Farewell to the Flesh", 1995), ("Candyman: Day of the Dead", 1999)]),
  ("godfather", "The Godfather", R, [("The Godfather", 1972), ("The Godfather Part II", 1974), ("The Godfather Part III", 1990)]),
  ("karate-kid", "The Karate Kid (original series)", R, [("The Karate Kid", 1984), ("The Karate Kid Part II", 1986), ("The Karate Kid Part III", 1989), ("The Next Karate Kid", 1994)]),
  ("ghostbusters", "Ghostbusters (original continuity)", R, [("Ghostbusters", 1984), ("Ghostbusters II", 1989), ("Ghostbusters: Afterlife", 2021), ("Ghostbusters: Frozen Empire", 2024)]),
  ("men-in-black", "Men in Black", R, [("Men in Black", 1997), ("Men in Black II", 2002), ("Men in Black 3", 2012)]),
  ("bad-boys", "Bad Boys", R, [("Bad Boys", 1995), ("Bad Boys II", 2003), ("Bad Boys for Life", 2020), ("Bad Boys: Ride or Die", 2024)]),
  ("rush-hour", "Rush Hour", R, [("Rush Hour", 1998), ("Rush Hour 2", 2001), ("Rush Hour 3", 2007)]),
  ("beverly-hills-cop", "Beverly Hills Cop", R, [("Beverly Hills Cop", 1984), ("Beverly Hills Cop II", 1987), ("Beverly Hills Cop III", 1994), ("Beverly Hills Cop: Axel F", 2024)]),
  ("austin-powers", "Austin Powers", R, [("Austin Powers: International Man of Mystery", 1997), ("Austin Powers: The Spy Who Shagged Me", 1999), ("Austin Powers in Goldmember", 2002)]),
  ("american-pie", "American Pie (theatrical)", R, [("American Pie", 1999), ("American Pie 2", 2001), ("American Wedding", 2003), ("American Reunion", 2012)]),
  ("naked-gun", "The Naked Gun", R, [("The Naked Gun: From the Files of Police Squad!", 1988), ("The Naked Gun 2½: The Smell of Fear", 1991), ("Naked Gun 33⅓: The Final Insult", 1994)]),
  ("shrek", "Shrek", R, [("Shrek", 2001), ("Shrek 2", 2004), ("Shrek the Third", 2007), ("Shrek Forever After", 2010)]),
  ("ice-age", "Ice Age", R, [("Ice Age", 2002), ("Ice Age: The Meltdown", 2006), ("Ice Age: Dawn of the Dinosaurs", 2009), ("Ice Age: Continental Drift", 2012), ("Ice Age: Collision Course", 2016)]),
  ("madagascar", "Madagascar", R, [("Madagascar", 2005), ("Madagascar: Escape 2 Africa", 2008), ("Madagascar 3: Europe's Most Wanted", 2012)]),
  ("monsters-inc", "Monsters, Inc. (release order)", R, [("Monsters, Inc.", 2001), ("Monsters University", 2013)]),
  ("despicable-me", "Despicable Me", R, [("Despicable Me", 2010), ("Despicable Me 2", 2013), ("Minions", 2015), ("Despicable Me 3", 2017)]),
  ("santa-clause", "The Santa Clause", R, [("The Santa Clause", 1994), ("The Santa Clause 2", 2002), ("The Santa Clause 3: The Escape Clause", 2006)]),
  ("stuart-little", "Stuart Little", R, [("Stuart Little", 1999), ("Stuart Little 2", 2002), ("Stuart Little 3: Call of the Wild", 2005)]),
  ("halloweentown", "Halloweentown", R, [("Halloweentown", 1998), ("Halloweentown II: Kalabar's Revenge", 2001), ("Halloweentown High", 2004), ("Return to Halloweentown", 2006)]),
  ("grown-ups", "Grown Ups", R, [("Grown Ups", 2010), ("Grown Ups 2", 2013)]),
  ("daddy-day-care", "Daddy Day Care", R, [("Daddy Day Care", 2003), ("Daddy Day Camp", 2007)]),
  ("legally-blonde", "Legally Blonde", R, [("Legally Blonde", 2001), ("Legally Blonde 2: Red, White & Blonde", 2003)]),
  ("underworld", "Underworld", R, [("Underworld", 2003), ("Underworld: Evolution", 2006), ("Underworld: Rise of the Lycans", 2009)]),
  ("missing-in-action", "Missing in Action (release order)", R, [("Missing in Action", 1984), ("Missing in Action 2: The Beginning", 1985), ("Braddock: Missing in Action III", 1988)]),
  ("twilight", "The Twilight Saga", R, [("Twilight", 2008), ("The Twilight Saga: New Moon", 2009), ("The Twilight Saga: Eclipse", 2010), ("The Twilight Saga: Breaking Dawn - Part 1", 2011), ("The Twilight Saga: Breaking Dawn - Part 2", 2012)]),
  ("ultimate-avengers", "Ultimate Avengers (animated)", R, [("Ultimate Avengers", 2006), ("Ultimate Avengers 2", 2006)]),
  ("captain-america-1979", "Captain America (1979 TV films)", R, [("Captain America", 1979), ("Captain America II: Death Too Soon", 1979)]),
  ("ernest", "Ernest (release order)", R, [("Ernest Goes to Camp", 1987), ("Ernest Saves Christmas", 1988), ("Ernest Goes to Jail", 1990)]),
  ("spy-kids", "Spy Kids collection (release order; Armageddon 2023 is a reboot)", R, [("Spy Kids", 2001), ("Spy Kids 2: The Island of Lost Dreams", 2002), (["Spy Kids 3-D: Game Over", "Spy Kids 3: Game Over"], 2003), (["Spy Kids: All the Time in the World", "Spy Kids: All the Time in the World in 4D"], 2011), ("Spy Kids: Armageddon", 2023)]),
  ("death-race-sequels", "Death Race 2, 3: Inferno, Beyond Anarchy (Chase: chain 2 -> 3 -> 4)", R, [("Death Race 2", 2010), ("Death Race 3: Inferno", 2013), ("Death Race: Beyond Anarchy", 2018)]),
]

def norm(s):
    s = str(s or "").lower().replace("&", "and")
    s = re.sub(r"^the\s+", "", s)
    return re.sub(r"[^a-z0-9]+", "", s)

idx = json.load(open(os.path.join(ROOT, "roku", "v2", "odx", "idx.json")))
cat = {}
for r in idx["mv"]:
    cat.setdefault((norm(r[1]), r[2] or 0), r[0])   # first (representative) entry for title+year, same as the app's dedupe

chains, owner, used = [], {}, {}
for cid, title, order, films in CHAINS:
    out = []
    for names, y in films:
        names = names if isinstance(names, list) else [names]
        ci = None
        for n in names:
            ci = cat.get((norm(n), y))
            if ci is not None: break
        out.append({"t": names[0], "y": y, "ci": ci})
        if ci is not None: used.setdefault(ci, []).append(cid)
    chains.append({"id": cid, "title": title, "order": order, "films": out})

nxt = {}
for ch in chains:
    f = ch["films"]
    for a, b in zip(f, f[1:]):
        if a["ci"] is None or b["ci"] is None: continue        # never skip a missing film
        if len(used[a["ci"]]) > 1 or len(used[b["ci"]]) > 1: continue   # in two chains: ambiguous
        nxt[str(a["ci"])] = b["ci"]

doc = {"v": 1, "_help": "Franchise chains for end-of-film autoplay (web preview + Roku 5.0). Built by preview/tools/build_franchises.py - edit the CHAINS there, not this file. "
       "Each chain is one continuity in release order, films keyed by exact title + year; ci = On Demand catalog id when we have it (null = not in the catalog). "
       "next maps a film's ci to the next film's ci in the same chain, only when both are adjacent and in the catalog and neither is in two chains. No entry = recommendations only.",
       "chains": chains, "next": nxt}
json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=1)
have = sum(1 for c in chains for f in c["films"] if f["ci"] is not None)
print("chains", len(chains), "films in catalog", have, "autoplay links", len(nxt))
