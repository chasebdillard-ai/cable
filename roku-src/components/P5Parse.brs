' Cable 5.0 (Prism) feed parsing: roku/v5 page JSON -> a plain model (AAs and arrays only, no nodes), so it is
' unit-tested with the brs interpreter against the live feeds (tools/test_p5.sh) and can never crash on a missing or
' oddly typed field: every read goes through p5S / p5I / p5A / p5O, and anything unusable is skipped.
' Model: {kind: "rails"|"grid", rails: [{t, type, more, client, items: [card]}], hero: [hero], hub, events, title, sub, grid}
' card: {kind, img, title, sub, rank, act}

function p5S(v as Dynamic) as String
    t = type(v)
    if t = "roString" or t = "String" then return v
    if t = "roInt" or t = "roInteger" or t = "Integer" then return v.toStr()
    if t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" or t = "LongInteger" or t = "roLongInteger"
        if v = Int(v) then return Int(v).toStr()
        return Str(v).Trim()
    end if
    return ""
end function

function p5I(v as Dynamic) as Integer
    t = type(v)
    if t = "roInt" or t = "roInteger" or t = "Integer" then return v
    if t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" or t = "LongInteger" or t = "roLongInteger" then return Int(v)
    if t = "roString" or t = "String" then return Int(Val(v))
    return 0
end function

function p5D(v as Dynamic) as Double
    t = type(v)
    d# = 0
    if t = "roInt" or t = "roInteger" or t = "Integer" or t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" or t = "LongInteger" or t = "roLongInteger"
        d# = v
    else if t = "roString" or t = "String"
        d# = Val(v)
    end if
    return d#
end function

function p5A(v as Dynamic) as Object
    if type(v) = "roArray" then return v
    return []
end function

function p5O(v as Dynamic) as Object
    if type(v) = "roAssociativeArray" then return v
    return {}
end function

' "img/p/x.jpg" -> <v5 base>img/p/x.jpg ; "/preview/art/x.jpg" -> <site>preview/art/x.jpg ; http(s) as is
function p5Url(rel as String, base as String, site as String) as String
    if rel = "" then return ""
    if Left(rel, 7) = "http://" or Left(rel, 8) = "https://" then return rel
    if Left(rel, 1) = "/" then return site + Mid(rel, 2)
    return base + rel
end function

' a title is shown in a Kids profile only when the feed marks it Kids & Family (kid:1)
function p5KidOk(o as Object, kids as Boolean) as Boolean
    if not kids then return true
    return p5I(o.kid) = 1
end function

' one feed item -> card; invalid when unusable
function p5Card(o as Dynamic, typ as String, base as String, site as String) as Dynamic
    if type(o) <> "roAssociativeArray" then return invalid
    c = {kind: typ, img: "", title: "", sub: "", rank: 0, act: {}}
    if typ = "hub"
        id = p5S(o.hub)
        if id = "" then return invalid
        c.title = p5S(o.n)
        c.img = p5Url(p5S(o.p), base, site)
        c.act = {hub: id, n: c.title}
        return c
    end if
    if typ = "tile"
        g = p5S(o.g)
        if g = "" then return invalid
        c.title = p5S(o.n)
        c.img = p5Url(p5S(o.p), base, site)
        c.act = {g: g, n: c.title}
        return c
    end if
    if typ = "live"
        ch = p5S(o.ch)
        if ch = "" then return invalid
        c.act = {ch: ch}
        return c
    end if
    t = p5S(o.t)
    n = p5S(o.n)
    if n = "" then return invalid
    if t = "s"
        if o.k = invalid then return invalid
        c.act = {t: "s", k: p5I(o.k), n: n}
    else if t = "m"
        if o.ci = invalid then return invalid
        c.act = {t: "m", ci: p5I(o.ci), n: n}
    else
        return invalid
    end if
    c.title = n
    c.sub = p5S(o.m)
    if typ = "wide"
        c.img = p5Url(p5S(o.w), base, site)
        if c.img = "" then c.img = p5Url(p5S(o.p), base, site)
        net = p5S(o.net)
        if net <> "" and c.sub <> "" then c.sub = net + " " + Chr(183) + " " + c.sub
    else
        c.img = p5Url(p5S(o.p), base, site)
    end if
    return c
end function

function p5Hero(o as Dynamic, base as String, site as String) as Dynamic
    if type(o) <> "roAssociativeArray" then return invalid
    t = p5S(o.t)
    n = p5S(o.n)
    if n = "" or (t <> "s" and t <> "m") then return invalid
    if t = "s" and o.k = invalid then return invalid
    if t = "m" and o.ci = invalid then return invalid
    h = {t: t, n: n, k: p5I(o.k), ci: p5I(o.ci), img: p5Url(p5S(o.h), base, site), poster: p5Url(p5S(o.p), base, site), d: p5S(o.d), m: p5S(o.m), net: p5S(o.net), kind: p5S(o.kind), r: p5D(o.r), g: []}
    for each x in p5A(o.g)
        s = p5S(x)
        if s <> "" then h.g.push(s)
    end for
    if h.kind = "" then
        h.kind = "Series"
        if t = "m" then h.kind = "Movie"
    end if
    return h
end function

' the whole page
function p5Model(j as Dynamic, kids as Boolean, base as String, site as String) as Dynamic
    if type(j) <> "roAssociativeArray" then return invalid
    md = {kind: "rails", rails: [], hero: [], hub: invalid, events: [], title: p5S(j.t), sub: p5S(j.sub), grid: p5S(j.grid), page: p5S(j.page)}
    if type(j.items) = "roArray"
        md.kind = "grid"
        if md.grid = "" then md.grid = "poster"
        md.items = []
        for each o in j.items
            if type(o) = "roAssociativeArray" and p5KidOk(o, kids)
                c = p5Card(o, md.grid, base, site)
                if c <> invalid then md.items.push(c)
            end if
        end for
        return md
    end if
    hl = j.hero
    if kids and type(j.heroKids) = "roArray" and j.heroKids.count() > 0 then hl = j.heroKids
    for each o in p5A(hl)
        if type(o) = "roAssociativeArray" and p5KidOk(o, kids)
            h = p5Hero(o, base, site)
            if h <> invalid then md.hero.push(h)
        end if
    end for
    if type(j.hub) = "roAssociativeArray"
        hb = j.hub
        md.hub = {id: p5S(hb.id), n: p5S(hb.n), tag: p5S(hb.tag), cnt: p5S(hb.cnt), img: p5Url(p5S(hb.h), base, site), logo: p5Url(p5S(hb.logo), base, site), tile: p5Url(p5S(hb.tile), base, site), ch: p5S(hb.ch), chn: p5S(hb.chn), play: invalid}
        pl = hb.play
        if type(pl) = "roAssociativeArray" and p5KidOk(pl, kids) then md.hub.play = p5Card(pl, "poster", base, site)
    end if
    for each e in p5A(j.events)
        if type(e) = "roAssociativeArray"
            ev = {ch: p5S(e.ch), s: p5D(e.s), e: p5D(e.e), t: p5S(e.t), sub: p5S(e.sub), d: p5S(e.d), img: p5Url(p5S(e.h), base, site), chn: p5S(e.chn), n: p5S(e.n), pri: p5I(e.pri)}
            if ev.ch <> "" and ev.t <> "" and ev.e > ev.s then md.events.push(ev)
        end if
    end for
    for each r in p5A(j.rails)
        if type(r) = "roAssociativeArray"
            typ = p5S(r.type)
            if typ = "" then typ = "poster"
            rail = {t: p5S(r.t), type: typ, more: p5S(r.more), client: "", items: []}
            if typ = "cw"
                rail.client = "cw"
                md.rails.push(rail)
            else if typ = "live"
                rail.client = "live"
                for each o in p5A(r.items)
                    c = p5Card(o, "live", base, site)
                    if c <> invalid then rail.items.push(c)
                end for
                md.rails.push(rail)
            else if typ = "soon"
                ' 5.0.4: Starting Soon (premieres + live events, web x/reminders.js): {ch, s, e, t, live}; cards are made on the
                ' render thread (channel logos, the profile's reminders), like On Now
                rail.client = "soon"
                for each o in p5A(r.items)
                    if type(o) = "roAssociativeArray"
                        sc = {ch: p5S(o.ch), s: p5D(o.s), e: p5D(o.e), t: p5S(o.t), live: (p5I(o.live) = 1)}
                        if sc.ch <> "" and sc.t <> "" and sc.e > sc.s then rail.items.push(sc)
                    end if
                end for
                md.rails.push(rail)
            else if typ = "poster" or typ = "wide" or typ = "top10" or typ = "hub" or typ = "tile"
                rank = 0
                for each o in p5A(r.items)
                    if type(o) = "roAssociativeArray" and p5KidOk(o, kids)
                        c = p5Card(o, typ, base, site)
                        if c <> invalid
                            if typ = "top10"
                                rank = rank + 1
                                c.rank = rank
                            end if
                            rail.items.push(c)
                        end if
                    end if
                end for
                ' a Top 10 cut down by the Kids filter is not a Top 10 any more: show it as a normal rail
                if typ = "top10" and kids then rail.type = "poster"
                if rail.items.count() > 0
                    if rail.more <> "" and typ <> "top10" then rail.items.push({kind: "more", img: "", title: "See all " + Chr(8250), sub: "", rank: 0, act: {more: rail.more, n: rail.t}})
                    md.rails.push(rail)
                end if
            end if
        end if
    end for
    return md
end function

' the live event on the air at time t (highest priority, then the latest start), or invalid
function p5EventAt(evs as Object, t as Double) as Dynamic
    best = invalid
    for each e in evs
        if e.s <= t and t < e.e
            if best = invalid or e.pri > best.pri or (e.pri = best.pri and e.s > best.s) then best = e
        end if
    end for
    return best
end function

' what plays on a channel at t from a roku/v5/now/<hour>.json: {s, e, t} or invalid
function p5NowAt(nowj as Dynamic, ch as String, t as Double) as Dynamic
    if type(nowj) <> "roAssociativeArray" then return invalid
    c = nowj.c
    if type(c) <> "roAssociativeArray" then return invalid
    l = c[ch]
    if type(l) <> "roArray" then return invalid
    for each p in l
        if type(p) = "roArray" and p.count() >= 3
            s = p5D(p[0])
            e = p5D(p[1])
            if s <= t and t < e then return {s: s, e: e, t: p5S(p[2])}
        end if
    end for
    return invalid
end function

' "1h 20m left" / "12 min left"
function p5Left(sec as Double) as String
    mn = Int(sec / 60 + 0.5)
    if mn < 1 then mn = 1
    if mn >= 60
        r = mn mod 60
        rs = r.toStr()
        if r < 10 then rs = "0" + rs
        return Int(mn / 60).toStr() + "h " + rs + "m left"
    end if
    return mn.toStr() + " min left"
end function
