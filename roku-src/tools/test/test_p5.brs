' Cable 5.0 feed-parsing tests for the brs interpreter (tools/test_p5.sh runs it against the live roku/v5 feeds).
' Every page parses for normal and Kids profiles, every card is usable, broken / missing / oddly typed input never crashes.
sub main()
    fails = 0
    base = "https://watch.cable-tv.workers.dev/roku/v5/"
    site = "https://watch.cable-tv.workers.dev/"
    list = ReadAsciiFile("pkg:/files.txt").Split(Chr(10))
    pages = 0
    cards = 0
    for each f in list
        f = f.Trim()
        if f <> ""
            j = ParseJson(ReadAsciiFile("pkg:/feeds/" + f))
            for each kids in [false, true]
                md = p5Model(j, kids, base, site)
                if md = invalid
                    print "FAIL model invalid: "; f
                    fails = fails + 1
                else
                    pages = pages + 1
                    if md.kind = "grid"
                        for each c in md.items
                            cards = cards + 1
                            fails = fails + cardBad(c, f)
                        end for
                        if not kids and md.items.count() = 0 and f <> "hubs.json"
                            print "FAIL empty grid: "; f
                            fails = fails + 1
                        end if
                    else
                        if not kids and (f = "home.json" or f = "movies.json" or f = "tv.json") and (md.rails.count() < 5 or md.hero.count() = 0)
                            print "FAIL thin page: "; f; " rails="; md.rails.count(); " hero="; md.hero.count()
                            fails = fails + 1
                        end if
                        for each r in md.rails
                            if r.client = "" and r.items.count() = 0
                                print "FAIL empty rail kept: "; f; " "; r.t
                                fails = fails + 1
                            end if
                            for each c in r.items
                                cards = cards + 1
                                fails = fails + cardBad(c, f)
                            end for
                        end for
                        for each h in md.hero
                            if h.n = "" or (h.t <> "s" and h.t <> "m")
                                print "FAIL hero: "; f
                                fails = fails + 1
                            end if
                        end for
                        if md.hub <> invalid and md.hub.n = ""
                            print "FAIL hub header: "; f
                            fails = fails + 1
                        end if
                    end if
                end if
            end for
        end if
    end for
    print "pages parsed: "; pages; "  cards: "; cards
    ' ---- hostile input ----
    bad = [invalid, "x", 12, [], {}, {rails: "x"}, {rails: [1, "a", {}, {type: "poster", items: [1, "a", {}, {t: "s"}, {t: "s", n: "No key"}, {t: "m", n: "No ci"}, {t: "q", n: "Bad type", k: 1}]}]}, {hero: [{}, {t: "s", n: "X", k: "5"}, {t: "m", n: 7, ci: "12"}], rails: [{type: "top10", items: [{t: "s", n: "A", k: 1.0, m: 5}]}]}, {items: "x"}, {items: [{}, {hub: ""}, {g: 5, n: 1}]}, {events: [{}, {ch: "nbc", t: "X", s: "1", e: "0"}, {ch: "nbc", t: "X", s: 10, e: 20}], hub: {n: 1}}]
    for each b in bad
        for each kids in [false, true]
            md = p5Model(b, kids, base, site)
            if md <> invalid
                for each r in md.rails
                    for each c in r.items
                        fails = fails + cardBad(c, "hostile")
                    end for
                end for
                if md.kind = "grid"
                    for each c in md.items
                        fails = fails + cardBad(c, "hostile")
                    end for
                end if
            end if
        end for
    end for
    md = p5Model({events: [{ch: "nbc", t: "X", s: 10, e: 20, pri: 1}, {ch: "hbo", t: "Y", s: 12, e: 30, pri: 3}]}, false, base, site)
    if md.events.count() <> 2 then fails = fails + fail1("events parsed")
    e = p5EventAt(md.events, 15)
    if e = invalid or e.ch <> "hbo" then fails = fails + fail1("event priority")
    if p5EventAt(md.events, 30) <> invalid then fails = fails + fail1("event end is exclusive")
    if p5EventAt(md.events, 5) <> invalid then fails = fails + fail1("no event before start")
    if p5EventAt([], 5) <> invalid then fails = fails + fail1("empty events")
    ' kids filter: only kid:1 survives, Top 10 becomes a plain rail
    md = p5Model({rails: [{t: "Top", type: "top10", items: [{t: "s", n: "A", k: 1}, {t: "s", n: "B", k: 2, kid: 1}]}]}, true, base, site)
    if md.rails.count() <> 1 or md.rails[0].items.count() <> 1 or md.rails[0].type <> "poster" then fails = fails + fail1("kids filter")
    ' see-all card only when there is a target
    md = p5Model({rails: [{t: "G", type: "poster", more: "g/tv-comedy", items: [{t: "s", n: "A", k: 1}]}]}, false, base, site)
    if md.rails[0].items.count() <> 2 or md.rails[0].items[1].kind <> "more" then fails = fails + fail1("see all")
    ' urls
    if p5Url("img/p/a.jpg", base, site) <> base + "img/p/a.jpg" then fails = fails + fail1("rel url")
    if p5Url("/preview/art/a.jpg", base, site) <> site + "preview/art/a.jpg" then fails = fails + fail1("root url")
    if p5Url("https://x/y.jpg", base, site) <> "https://x/y.jpg" then fails = fails + fail1("abs url")
    ' left
    if p5Left(3600 + 20 * 60) <> "1h 20m left" then fails = fails + fail1("left 1h20 " + p5Left(4800))
    if p5Left(5) <> "1 min left" then fails = fails + fail1("left min")
    ' now files
    nl = ReadAsciiFile("pkg:/now.txt").Split(Chr(10))
    hits = 0
    for each f in nl
        f = f.Trim()
        if f <> ""
            nj = ParseJson(ReadAsciiFile("pkg:/feeds/now/" + f))
            h = Val(Left(f, Len(f) - 5))
            for each ch in nj.c
                p = p5NowAt(nj, ch, h + 1800)
                if p <> invalid
                    hits = hits + 1
                    if p.t = "" or p.e <= p.s then fails = fails + fail1("now prog " + f + " " + ch)
                end if
            end for
        end if
    end for
    if p5NowAt(invalid, "nbc", 1) <> invalid or p5NowAt({c: 1}, "nbc", 1) <> invalid or p5NowAt({c: {nbc: [[1, "x"], "y", [0, 5, "ok"]]}}, "nbc", 2) = invalid then fails = fails + fail1("now hostile")
    print "now files: "; nl.count(); "  on-now hits: "; hits
    if fails = 0 then print "ALL P5 TESTS PASSED" else print "P5 TESTS FAILED: "; fails
end sub

function fail1(msg as String) as Integer
    print "FAIL "; msg
    return 1
end function

function cardBad(c as Object, f as String) as Integer
    if type(c) <> "roAssociativeArray" or type(c.act) <> "roAssociativeArray"
        print "FAIL card shape in "; f
        return 1
    end if
    k = c.kind
    if k = "live"
        if c.act.ch = invalid or c.act.ch = "" then return fail1("live card " + f)
        return 0
    end if
    if c.title = ""
        print "FAIL card without title in "; f; " kind "; k
        return 1
    end if
    if k = "hub" and (c.act.hub = invalid or c.act.hub = "") then return fail1("hub card " + f)
    if k = "tile" and (c.act.g = invalid or c.act.g = "") then return fail1("tile card " + f)
    if k = "more" and (c.act.more = invalid or c.act.more = "") then return fail1("more card " + f)
    if k = "poster" or k = "top10" or k = "wide"
        if c.act.t = "s" and c.act.k = invalid then return fail1("show without k " + f)
        if c.act.t = "m" and c.act.ci = invalid then return fail1("movie without ci " + f)
        if c.act.t <> "s" and c.act.t <> "m" then return fail1("title act " + f)
    end if
    if c.img <> "" and Left(c.img, 8) <> "https://" and Left(c.img, 6) <> "pkg:/" then return fail1("img url " + c.img)
    return 0
end function
