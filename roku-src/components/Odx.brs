' Cable Roku 4.0 On Demand (web beta/od.js): Featured / Movies / TV Shows / Kids tabs, a hero, rows (Continue Watching,
' Because you watched, Recently Added, this profile's top genres, genres, Networks, Decades), show pages (season chips,
' episodes, Resume / Shuffle, cast), movie pages, and genre / network / decade / actor pages. The classic cable-box
' menus (OnDemand.brs) stay one button away ("Classic menus").
' Data: roku/v2/odx (scripts/build_roku_v4.py from search/odx.json). Never YouTube, never After Dark.
' Only the rows on screen are drawn; a left/right move redraws just that row.

' ---------- data ----------
sub oxNeed(cb as String)
    if m.ox <> invalid
        oxCall(cb)
        return
    end if
    if m.oxWait = invalid then m.oxWait = []
    if cbIdxOf(m.oxWait, cb) < 0 then m.oxWait.push(cb)
    if cbTrue(m.oxLoading) then return
    m.oxLoading = true
    fetchJson(m.base + "odx/idx.json", "oxidx", "onOxIdx")
end sub

sub onOxIdxRun(ev as Object)
    t = takeTask(ev)
    m.oxLoading = false
    ' read the task's assocarray field once: every t.obj read copies the whole parsed index across threads
    d = invalid
    if t.error = "" then d = t.obj
    if d <> invalid and type(d.sh) = "roArray" and type(d.mv) = "roArray" and type(d.g) = "roArray" and type(d.net) = "roArray"
        if type(d.pre) <> "roArray" then d.pre = []
        if type(d.smap) <> "roAssociativeArray" then d.smap = {}
        if type(d.ft) <> "roArray" then d.ft = []
        if type(d.fm) <> "roArray" then d.fm = []
        if type(d.ra) <> "roArray" then d.ra = []
        d.mvByCi = {}
        for j = 0 to d.mv.count() - 1
            d.mvByCi[cbStr(Int(d.mv[j][0]))] = j
        end for
        d.gi = {}
        for j = 0 to d.g.count() - 1
            d.gi[d.g[j]] = j
        end for
        m.ox = d
        m.oxRowCache = {}
        if m.oxSD = invalid
            m.oxSD = {}
            m.oxSDKeys = []
            m.oxSDWait = {}
        end if
    else
        if m.mode = "od" and not cbTrue(m.odClassic) then toast("On Demand isn" + Chr(8217) + "t reachable right now")
    end if
    w = m.oxWait
    m.oxWait = []
    if m.ox = invalid or w = invalid then return
    for each cb in w
        oxCall(cb)
    end for
end sub

sub oxCall(cb as String)
    if cb = "oxReady" then oxReady()
    if cb = "homeOxReady" then homeOxReady()
end sub

' "1|medium_portrait/..." -> full url
function oxArt(s as Dynamic) as String
    s = cbStr(s)
    if s = "" or m.ox = invalid then return ""
    k = Instr(1, s, "|")
    if k = 2
        i = Val(Left(s, 1))
        if i >= 0 and i < m.ox.pre.count() then return m.ox.pre[i] + Mid(s, 3)
    end if
    return s
end function

' history entry without a kind (played from Home, Guide, Search...): find its series / movie
sub oxResolve(e as Object, sh as Integer)
    if m.ox = invalid then return
    if sh >= 0 and m.ox.smap[sh.toStr()] <> invalid
        e.kind = "s"
        e.ref = Int(m.ox.smap[sh.toStr()])
        return
    end if
    j = m.ox.mvByCi[e.ci.toStr()]
    if j <> invalid
        e.kind = "m"
        e.ref = Int(j)
    end if
end sub

function oxKidsOnly() as Boolean
    return pfIsKids() or (m.oxP <> invalid and m.oxP.tab = "kids" and m.oxP.type = "main")
end function

function oxSOk(k as Integer, kidsOnly as Boolean) as Boolean
    if m.ox = invalid or k < 0 or k >= m.ox.sh.count() then return false
    if kidsOnly or pfIsKids() then return Int(m.ox.sh[k][6]) = 1
    return true
end function

function oxMOk(j as Integer, kidsOnly as Boolean) as Boolean
    if m.ox = invalid or j < 0 or j >= m.ox.mv.count() then return false
    if kidsOnly or pfIsKids() then return Int(m.ox.mv[j][6]) = 1
    return true
end function

function oxDaySeed() as Integer
    return Int(cbNowSec() / 86400)
end function

' deterministic shuffle (same order all day, like BX.shuffle(daySeed))
' 4.0.2: the web's LCG (s * 9301 + 49297) mod 233280 overflowed BrightScript's 32-bit Integer (233279 * 9301 > 2^31),
' went negative and produced negative indexes, so shuffled rows held invalid entries and the channel halted (Home rows
' below Local Smart Dial, the On Demand hero). oxLcg does the same step without ever leaving 32 bits.
function oxLcg(s as Integer) as Integer
    if s < 0 then s = -s
    s = s mod 233280
    a = s \ 1000
    b = s - a * 1000
    r = ((a * 9301) mod 233280) * 1000 + b * 9301 + 49297
    return r mod 233280
end function

function oxShuffle(a as Object, seed as Integer) as Object
    out = []
    if type(a) <> "roArray" then return out
    for each x in a
        if x <> invalid then out.push(x)
    end for
    s = oxLcg(seed)
    for i = out.count() - 1 to 1 step -1
        s = oxLcg(s)
        j = Int(s / 233280.0 * (i + 1))
        if j < 0 then j = 0
        if j > i then j = i
        t = out[i]
        out[i] = out[j]
        out[j] = t
    end for
    return out
end function

' taste from this profile's history: top genres, last series / movie, what was seen
function oxTaste() as Object
    gs = {}
    seen = {}
    lastS = -1
    lastM = -1
    n = 0
    w = 1.0
    if m.ox = invalid then return {top: [], seen: seen, lastS: -1, lastM: -1, n: 0}
    for each e in histList()
        g = invalid
        if e.kind = "s" and e.ref >= 0 and e.ref < m.ox.sh.count()
            seen["s" + e.ref.toStr()] = true
            if lastS < 0 then lastS = e.ref
            g = m.ox.sh[e.ref][2]
        else if e.kind = "m" and e.ref >= 0 and e.ref < m.ox.mv.count()
            seen["m" + e.ref.toStr()] = true
            if lastM < 0 then lastM = e.ref
            g = m.ox.mv[e.ref][3]
        end if
        if g <> invalid
            n = n + 1
            for each x in g
                k = Int(x).toStr()
                if gs[k] = invalid then gs[k] = 0
                gs[k] = gs[k] + w
            end for
            w = w * 0.92
        end if
    end for
    l = []
    for each k in gs
        l.push({g: Int(Val(k)), v: gs[k]})
    end for
    l.SortBy("v", "r")
    top = []
    for each x in l
        top.push(x.g)
    end for
    return {top: top, seen: seen, lastS: lastS, lastM: lastM, n: n}
end function

' series like series k (BX.similar)
function oxSimilar(k as Integer, mx as Integer, kidsOnly as Boolean) as Object
    s = m.ox.sh[k]
    gset = {}
    j = 0
    for each g in s[2]
        v = 3 - j
        if v < 1 then v = 1
        gset[Int(g).toStr()] = v
        j = j + 1
    end for
    sc = []
    for i = 0 to m.ox.sh.count() - 1
        o = m.ox.sh[i]
        if i <> k and oxSOk(i, kidsOnly)
            v = 0.0
            for each g in o[2]
                x = gset[Int(g).toStr()]
                if x <> invalid then v = v + x
            end for
            if v > 0
                if o[1] = s[1] and s[1] >= 0 then v = v + 1.5
                if o[3] > 0 and s[3] > 0 and Abs(o[3] - s[3]) < 8 then v = v + 1
                e = o[5] / 60.0
                if e > 1.5 then e = 1.5
                sc.push({k: i, v: v + e})
            end if
        end if
    end for
    sc.SortBy("v", "r")
    out = []
    for each x in sc
        if out.count() >= mx then exit for
        out.push(x.k)
    end for
    return out
end function

function oxSimilarM(j as Integer, mx as Integer) as Object
    mv = m.ox.mv[j]
    gset = {}
    for each g in mv[3]
        gset[Int(g).toStr()] = 1
    end for
    sc = []
    for i = 0 to m.ox.mv.count() - 1
        if i <> j and oxMOk(i, false)
            o = m.ox.mv[i]
            v = 0
            for each g in o[3]
                if gset[Int(g).toStr()] <> invalid then v = v + 1
            end for
            if v > 0
                if o[2] > 0 and mv[2] > 0 and Abs(o[2] - mv[2]) < 10 then v = v + 0.5
                sc.push({j: i, v: v})
            end if
        end if
    end for
    sc.SortBy("v", "r")
    out = []
    for each x in sc
        if out.count() >= mx then exit for
        out.push({kind: "m", j: x.j})
    end for
    return out
end function

function oxDec(y as Integer) as String
    if y < 2000 then return "'" + Right(y.toStr(), 2) + "s"
    return y.toStr() + "s"
end function

' ---------- the page stack ----------
' page: {type: main|show|movie|list, tb, zone, ...}
sub oxShow(opt as Dynamic)
    g = screenGroup("odx")
    if m.scr["od"] <> invalid then m.scr["od"].visible = false
    if not cbTrue(m.oxBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.oxHead = g.createChild("Group")
        m.oxBody = g.createChild("Group")
        m.oxBuilt = true
        m.oxStack = [{type: "main", tab: "home", zone: "hero", btn: 0, tabSel: 0, row: 0, cols: {}, hi: 0}]
    end if
    previewStop()
    placeVideo("none")
    if opt <> invalid and opt.ox <> invalid
        oxPushFor(opt.ox.kind, opt.ox.arg)
        ' opened from another screen (Search, Home): Back returns there
        m.oxStack[m.oxStack.count() - 1].ret = true
    end if
    m.oxP = m.oxStack[m.oxStack.count() - 1]
    oxNeed("oxReady")
    oxRender()
end sub

sub oxReady()
    if m.mode = "od" and not cbTrue(m.odClassic) then oxRender()
end sub

sub oxPush(p as Object)
    m.oxStack.push(p)
    m.oxP = p
    oxRender()
end sub

' open a page from anywhere (Search, Home cards, cast chips)
sub oxOpen(kind as String, arg as Dynamic)
    if m.mode <> "od" or cbTrue(m.odClassic)
        go("od", {ox: {kind: kind, arg: arg}})
        return
    end if
    oxPushFor(kind, arg)
    oxRender()
end sub

sub oxPushFor(kind as String, arg as Dynamic)
    p = invalid
    if kind = "show"
        p = {type: "show", k: Int(arg), zone: "btns", btn: 0, cast: 0, season: 0, ep: 0, top: 0}
    else if kind = "movie"
        p = {type: "movie", j: Int(arg), zone: "btns", btn: 0, cast: 0, more: 0}
    else if kind = "genre" or kind = "net" or kind = "dec" or kind = "person"
        p = {type: "list", kind: kind, arg: arg, sel: 0, top: 0, tabF: "all"}
    end if
    if p = invalid then return
    m.oxStack.push(p)
    m.oxP = p
end sub

function oxBack() as Boolean
    p = m.oxP
    if p = invalid then return false
    if p.type = "main" and p.zone = "rows"
        p.zone = "hero"
        oxRender()
        return true
    end if
    if m.oxStack.count() > 1
        ret = cbTrue(p.ret)
        m.oxStack.Pop()
        m.oxP = m.oxStack[m.oxStack.count() - 1]
        if ret and m.prevModes.count() > 0
            goBack()
            return true
        end if
        oxRender()
        return true
    end if
    return false
end function

sub oxTick(now as Double)
    if m.oxClockL <> invalid then m.oxClockL.text = cbC(now)
end sub

sub oxRender()
    if m.oxHead = invalid then return
    p = m.oxP
    h = m.oxHead
    clearKids(h)
    clearKids(m.oxBody)
    m.oxRowG = {}
    mkLbl(h, "On", 96, 129, 60, 44, "h", 800, 35, tc("txt"))
    mkLbl(h, "Demand", 150, 129, 200, 44, "h", 800, 35, tc("accent"))
    m.oxClockL = mkLbl(h, cbC(cbNowSec()), 1524, 133, 300, 30, "b", 600, 22, tc("mut"), "right")
    if m.ox = invalid
        ' shows at once; the index loads and parses in FeedTask, then oxReady draws the page
        mkLbl(m.oxBody, "Loading On Demand" + Chr(8230), 96, 260, 1200, 40, "b", 600, 26, tc("mut"))
        if not cbTrue(m.oxLoading) then oxNeed("oxReady")
        return
    end if
    if p.type = "main"
        oxMainDraw()
    else if p.type = "show"
        oxShowDraw()
    else if p.type = "movie"
        oxMovieDraw()
    else if p.type = "list"
        oxListDraw()
    end if
end sub

' ---------- shared cards ----------
' poster card 220 x 330 (+ two lines under it); it: {kind: s|m|cw|g|n|d, ...}
sub oxCard(g as Object, it as Object, x as Double, y as Double, foc as Boolean)
    W = 220
    H = 330
    if it.kind = "g" or it.kind = "n" or it.kind = "d"
        ' tiles: genres, networks, decades
        if foc then mkSurf(g, "focus", x, y, W, 150) else mkSurf(g, "card", x, y, W, 150)
        col = tc("txt")
        sc = tc("mut")
        if foc
            col = tc("focus")
            sc = tc("liV")
        end if
        mkPara(g, it.l, x + 16, y + 30, W - 32, 70, "h", 700, 26, col, 2)
        mkLbl(g, it.s, x + 16, y + 108, W - 32, 26, "b", 600, 17, sc)
        return
    end if
    if foc then mkSurf(g, "focus", x, y, W, H) else mkSurf(g, "poster", x, y, W, H)
    t = ""
    s = ""
    art = ""
    if (it.kind = "s" and not oxOkS(it.k)) or (it.kind = "m" and not oxOkM(it.j))
        ' an entry the index does not have: a plain card instead of a halt
        t = "On Demand"
    else if it.kind = "s"
        r = m.ox.sh[it.k]
        art = oxArt(r[4])
        t = r[0]
        a = []
        if r[1] >= 0 then a.push(m.ox.net[r[1]])
        a.push(r[5].toStr() + " episode" + cbPl(r[5]))
        s = dotJoin(a)
    else if it.kind = "m"
        r = m.ox.mv[it.j]
        art = oxArt(r[5])
        t = r[1]
        a = []
        if r[2] > 0 then a.push(r[2].toStr())
        if r[7] > 0 then a.push(cbD(r[7]))
        s = dotJoin(a)
    else if it.kind = "cw"
        o = itemObj(it.ci)
        if o = invalid
            itemNeed(it.ci, "oxItemReady")
        else
            art = o.art
            j = m.ox.mvByCi[it.ci.toStr()]
            if j <> invalid then art = oxArt(m.ox.mv[j][5])
        end if
        t = it.t
        if t = "" and o <> invalid then t = o.t
        s = cbL(it.dur - it.pos) + " left"
    end if
    if art <> ""
        mkPoster(g, art, x + 4, y + 4, W - 8, H - 8, "scaleToZoom")
    else
        mkPara(g, t, x + 18, y + 120, W - 36, 90, "h", 700, 24, tc("txt"), 3)
    end if
    if it.kind = "cw"
        mkShape(g, "r6", x + 14, y + H - 20, W - 28, 6, "0xFFFFFF40")
        mkShape(g, "r6", x + 14, y + H - 20, cbClamp((W - 28) * it.pos / cbClamp(it.dur, 1, 1e9), 6, W - 28), 6, tc("now"))
    end if
    col = tc("ct")
    if foc then col = "0xFFFFFFFF"
    mkLbl(g, t, x + 2, y + H + 12, W - 4, 28, "b", 600, 20, col)
    mkLbl(g, s, x + 2, y + H + 42, W - 4, 24, "b", 400, 16, tc("cs"))
end sub

function oxOkS(k as Dynamic) as Boolean
    if m.ox = invalid or k = invalid then return false
    t = type(k)
    if t <> "roInt" and t <> "roInteger" and t <> "Integer" and t <> "roFloat" and t <> "Float" and t <> "Double" and t <> "roDouble" then return false
    return k >= 0 and k < m.ox.sh.count()
end function

function oxOkM(j as Dynamic) as Boolean
    if m.ox = invalid or j = invalid then return false
    t = type(j)
    if t <> "roInt" and t <> "roInteger" and t <> "Integer" and t <> "roFloat" and t <> "Float" and t <> "Double" and t <> "roDouble" then return false
    return j >= 0 and j < m.ox.mv.count()
end function

function cbPl(n as Integer) as String
    if n = 1 then return ""
    return "s"
end function

sub oxItemReady(ci as Integer)
    if m.mode <> "od" or cbTrue(m.odClassic) then return
    if m.oxDrawT = invalid
        m.oxDrawT = CreateObject("roSGNode", "Timer")
        m.oxDrawT.duration = 0.3
        m.oxDrawT.observeField("fire", "oxRenderLater")
    end if
    m.oxDrawT.control = "start"
end sub

sub oxRenderLaterRun()
    if m.mode = "od" and not cbTrue(m.odClassic) then oxRender()
end sub

sub oxOpenItem(it as Object)
    if it.kind = "s"
        oxOpen("show", it.k)
    else if it.kind = "m"
        oxOpen("movie", it.j)
    else if it.kind = "cw"
        hk = invalid
        hr = -1
        j = m.ox.mvByCi[it.ci.toStr()]
        if j <> invalid
            hk = "m"
            hr = Int(j)
        end if
        vodPlay(it.ci, it.pos, invalid, hk, hr)
    else if it.kind = "g"
        oxOpen("genre", it.g)
    else if it.kind = "n"
        oxOpen("net", it.n)
    else if it.kind = "d"
        oxOpen("dec", {y: it.y, t: it.t})
    end if
end sub

' ---------- main (browse) ----------
function oxTabs() as Object
    t = [{k: "home", l: "Featured"}, {k: "movies", l: "Movies"}, {k: "tv", l: "TV Shows"}]
    if not pfIsKids() then t.push({k: "kids", l: "Kids"})
    t.push({k: "search", l: "Search"})
    t.push({k: "classic", l: "Classic menus"})
    return t
end function

' hero picks for the tb (6, rotating daily)
function oxHero(tb as String) as Object
    key = "hero_" + tb + "_" + oxDaySeed().toStr() + b2i(pfIsKids()).toStr()
    c = m.oxRowCache[key]
    if c <> invalid then return c
    out = []
    kidsOnly = (tb = "kids" or pfIsKids())
    if tb = "movies"
        for each j in oxShuffle(m.ox.fm, oxDaySeed())
            if out.count() >= 6 then exit for
            if oxMOk(Int(j), kidsOnly) then out.push({kind: "m", j: Int(j)})
        end for
    else
        src = m.ox.ft
        if kidsOnly
            src = []
            for k = 0 to m.ox.sh.count() - 1
                if Int(m.ox.sh[k][6]) = 1 and m.ox.sh[k][4] <> "" then src.push(k)
            end for
        end if
        for each k in oxShuffle(src, oxDaySeed() + Len(tb))
            if out.count() >= 6 then exit for
            if oxSOk(Int(k), kidsOnly) then out.push({kind: "s", k: Int(k)})
        end for
    end if
    m.oxRowCache[key] = out
    return out
end function

' rows for a tab: [{t, s, build}] (items built when the row is first drawn)
function oxRows(tb as String) as Object
    tst = oxTaste()
    m.oxTst = tst
    rows = []
    kidsOnly = (tb = "kids" or pfIsKids())
    if tb <> "kids" then rows.push({t: "Continue Watching", s: "", b: "cw"})
    if tst.lastS >= 0 and tb <> "movies" then rows.push({t: "Because you watched " + m.ox.sh[tst.lastS][0], s: "", b: "bys"})
    if tst.lastM >= 0 and tb = "movies" then rows.push({t: "Because you watched " + m.ox.mv[tst.lastM][1], s: "", b: "bym"})
    rows.push({t: "Recently Added", s: "", b: "ra"})
    order = []
    for each g in tst.top
        if order.count() < 3 and cbIdxOf(order, g) < 0 then order.push(g)
    end for
    nTop = order.count()
    if kidsOnly
        base = ["Kids", "Animation", "Family", "Adventure", "Comedy", "Fantasy"]
    else if tb = "movies"
        base = ["Action", "Comedy", "Drama", "Horror", "Thriller", "Sci-Fi", "Romance", "Family", "Animation", "Crime", "Adventure", "Fantasy", "Holiday", "Music", "War", "Western", "Documentary", "Combat Sports", "Mystery", "History"]
    else if tb = "tv"
        base = ["Comedy", "Drama", "Reality", "Crime", "Sci-Fi", "Action", "Animation", "Kids", "True Crime", "Documentary", "Talk & Variety", "Game Shows", "Wrestling", "Sports", "Mystery", "Fantasy", "Horror", "Anime", "Nature", "News", "Music"]
    else
        base = ["Comedy", "Action", "Drama", "Reality", "Crime", "Sci-Fi", "Horror", "Animation", "Kids", "Family", "True Crime", "Documentary", "Wrestling", "Thriller", "Romance", "Talk & Variety", "Game Shows", "Fantasy", "Sports", "Holiday", "Music", "Anime", "Mystery", "War", "Western", "Nature", "News", "Combat Sports"]
    end if
    for each n in base
        g = m.ox.gi[n]
        if g <> invalid and cbIdxOf(order, Int(g)) < 0 then order.push(Int(g))
    end for
    if kidsOnly
        f = []
        for each g in order
            if cbIdxOf(["Kids", "Animation", "Family", "Adventure", "Comedy", "Fantasy", "Music"], m.ox.g[g]) >= 0 then f.push(g)
        end for
        order = f
    end if
    pn = cbStr(pfCur().name)
    j = 0
    for each g in order
        lab = m.ox.g[g]
        if tb = "movies" then lab = lab + " Movies"
        if tb = "tv" then lab = lab + " Shows"
        s = ""
        if j < nTop and tst.n > 0
            if j = 0 and tb = "home" then lab = "Top picks for " + pn + ": " + m.ox.g[g]
            s = "because you like " + m.ox.g[g]
        end if
        rows.push({t: lab, s: s, b: "g:" + g.toStr()})
        if j = 3 then rows.push({t: "Networks", s: "", b: "nets"})
        if j = 7 and not kidsOnly then rows.push({t: "Decades", s: "", b: "decs"})
        j = j + 1
    end for
    if order.count() <= 3 then rows.push({t: "Networks", s: "", b: "nets"})
    return rows
end function

function oxRowItems(tb as String, row as Object) as Object
    key = tb + "|" + row.b + "|" + b2i(pfIsKids()).toStr() + "|" + oxDaySeed().toStr()
    if row.b = "cw" or Left(row.b, 2) = "by" then key = ""
    if key <> "" and m.oxRowCache[key] <> invalid then return m.oxRowCache[key]
    kidsOnly = (tb = "kids" or pfIsKids())
    out = []
    b = row.b
    sd = oxDaySeed()
    if b = "cw"
        for each k in m.pd.cw
            v = m.pd.cw[k]
            ci = Int(Val(k))
            if type(v) = "roArray" and v.count() >= 4
                ok = true
                j = m.ox.mvByCi[k]
                if tb = "tv" and j <> invalid then ok = false
                if tb = "movies" and j = invalid then ok = false
                if ok then out.push({kind: "cw", ci: ci, pos: cbNum(v[0]), dur: cbNum(v[1]), ts: cbNum(v[2]), t: cbStr(v[3])})
            end if
        end for
        out.SortBy("ts", "r")
    else if b = "bys"
        for each k in oxSimilar(m.oxTst.lastS, 20, kidsOnly)
            if not cbTrue(m.oxTst.seen["s" + k.toStr()]) then out.push({kind: "s", k: k})
        end for
    else if b = "bym"
        out = oxSimilarM(m.oxTst.lastM, 20)
    else if b = "ra"
        for each x in m.ox.ra
            if out.count() >= 20 then exit for
            if x[0] = "s" and tb <> "movies" and oxSOk(Int(x[1]), kidsOnly) then out.push({kind: "s", k: Int(x[1])})
            if x[0] = "m" and tb <> "tv" and oxMOk(Int(x[1]), kidsOnly) then out.push({kind: "m", j: Int(x[1])})
        end for
    else if Left(b, 2) = "g:"
        g = Int(Val(Mid(b, 3)))
        ss = []
        ms = []
        if tb <> "movies"
            for k = 0 to m.ox.sh.count() - 1
                if cbIdxOf(m.ox.sh[k][2], g) >= 0 and oxSOk(k, kidsOnly) then ss.push(k)
            end for
        end if
        if tb <> "tv"
            for j = 0 to m.ox.mv.count() - 1
                if cbIdxOf(m.ox.mv[j][3], g) >= 0 and oxMOk(j, kidsOnly) then ms.push(j)
            end for
        end if
        for each k in oxShuffle(ss, sd + g)
            if out.count() >= 20 then exit for
            out.push({kind: "s", k: k})
        end for
        mx = 26
        if tb = "movies" then mx = 24
        for each j in oxShuffle(ms, sd + 31 + g)
            if out.count() >= mx then exit for
            out.push({kind: "m", j: j})
        end for
        if tb = "home" then out = oxShuffle(out, sd + g * 7)
        out.push({kind: "g", g: g, l: "All " + m.ox.g[g], s: "See everything"})
    else if b = "nets"
        cnt = {}
        for k = 0 to m.ox.sh.count() - 1
            n = m.ox.sh[k][1]
            if n >= 0 and oxSOk(k, kidsOnly)
                if cnt[n.toStr()] = invalid then cnt[n.toStr()] = 0
                cnt[n.toStr()] = cnt[n.toStr()] + m.ox.sh[k][5]
            end if
        end for
        l = []
        for each n in cnt
            l.push({n: Int(Val(n)), c: cnt[n]})
        end for
        l.SortBy("c", "r")
        for each x in l
            if out.count() >= 24 then exit for
            out.push({kind: "n", n: x.n, l: m.ox.net[x.n], s: cbComma(x.c) + " episodes"})
        end for
    else if b = "decs"
        dec = {}
        if tb <> "tv"
            for each r in m.ox.mv
                if r[2] >= 1930 then dec[(Int(r[2] / 10) * 10).toStr()] = true
            end for
        end if
        if tb <> "movies"
            for each r in m.ox.sh
                if r[3] >= 1930 then dec[(Int(r[3] / 10) * 10).toStr()] = true
            end for
        end if
        l = []
        for each y in dec
            l.push({y: Int(Val(y))})
        end for
        l.SortBy("y", "r")
        lab = "Movies & TV"
        if tb = "movies" then lab = "Movies"
        if tb = "tv" then lab = "TV"
        for each x in l
            out.push({kind: "d", y: x.y, t: tb, l: oxDec(x.y), s: lab})
        end for
    end if
    if key <> "" then m.oxRowCache[key] = out
    return out
end function

function cbComma(n as Integer) as String
    s = n.toStr()
    out = ""
    while Len(s) > 3
        out = "," + Right(s, 3) + out
        s = Left(s, Len(s) - 3)
    end while
    return s + out
end function

sub oxMainDraw()
    p = m.oxP
    g = m.oxBody
    if p.rows = invalid or p.rowsTab <> p.tab or p.rowsPf <> m.pf.act
        p.rows = oxRows(p.tab)
        p.rowsTab = p.tab
        p.rowsPf = m.pf.act
        p.items = {}
        p.cols = {}
        p.hero = oxHero(p.tab)
        if p.hi >= p.hero.count() then p.hi = 0
    end if
    ' drop rows that turned out empty (their items are built when first seen)
    if p.zone = "rows"
        y = 200
        r0 = p.row
    else
        oxTabsDraw(g)
        oxHeroDraw(g)
        y = 730
        r0 = 0
    end if
    r = r0
    while r < p.rows.count() and y < 1080
        it = oxRowItemsP(p, r)
        if it.count() = 0
            p.rows.Delete(r)
            p.items = {}
            if p.row >= p.rows.count() then p.row = p.rows.count() - 1
        else
            rg = g.createChild("Group")
            m.oxRowG[r.toStr()] = rg
            oxRowDraw(rg, r, y)
            if p.rows[r].b = "nets" or p.rows[r].b = "decs" or Left(p.rows[r].b, 1) = "z" then y = y + 236 else y = y + 446
            r = r + 1
        end if
    end while
end sub

function oxRowItemsP(p as Object, r as Integer) as Object
    k = r.toStr() + ":" + p.rows[r].b
    if p.items[k] = invalid then p.items[k] = oxRowItems(p.tab, p.rows[r])
    return p.items[k]
end function

sub oxRowDraw(g as Object, r as Integer, y as Double)
    p = m.oxP
    row = p.rows[r]
    items = oxRowItemsP(p, r)
    tw = textW(row.t, "h", 700, 28)
    mkLbl(g, row.t, 96, y, tw + 6, 38, "h", 700, 28, tc("h2"))
    if row.s <> "" then mkLbl(g, row.s, 96 + tw + 20, y + 8, 700, 26, "b", 500, 18, tc("mut"))
    col = 0
    if p.cols[r.toStr()] <> invalid then col = p.cols[r.toStr()]
    rf = (p.zone = "rows" and p.row = r and not m.navF)
    first = col - 3
    if first < 0 or not rf then first = 0
    x = 96
    for i = first to items.count() - 1
        if x > 1920 then exit for
        oxCard(g, items[i], x, y + 52, rf and i = col)
        x = x + 244
    end for
end sub

sub oxTabsDraw(g as Object)
    p = m.oxP
    tabs = oxTabs()
    x = 96
    for i = 0 to tabs.count() - 1
        t = tabs[i]
        w = textW(t.l, "b", 600, 21) + 44
        if t.k = "search" then x = 1824 - w - 14 - (textW("Classic menus", "b", 600, 21) + 44)
        if t.k = "classic" then x = 1824 - w
        foc = (p.zone = "tabs" and p.tabSel = i and not m.navF)
        on = (t.k = p.tab)
        nm = "chip"
        col = tc("chip")
        if on
            nm = "chipOn"
            col = tc("chipOn")
        end if
        if foc
            nm = "btnF"
            col = tc("focus")
        end if
        mkSurf(g, nm, x, 196, w, 50)
        mkLbl(g, t.l, x, 196, w, 50, "b", 600, 21, col, "center", "center")
        x = x + w + 14
    end for
end sub

sub oxHeroDraw(g as Object)
    p = m.oxP
    mkSurf(g, "panel", 96, 272, 1728, 420)
    if p.hero = invalid or p.hero.count() = 0 then return
    it = p.hero[p.hi]
    t = ""
    kick = ""
    meta = ""
    desc = ""
    art = ""
    if it.kind = "s"
        r = m.ox.sh[it.k]
        t = r[0]
        art = oxArt(r[4])
        k = []
        if r[1] >= 0 then k.push(UCase(m.ox.net[r[1]]))
        if r[3] > 0 then k.push(r[3].toStr())
        kick = cbJoin(k, " " + Chr(183) + " ")
        a = []
        for each x in r[2]
            if a.count() < 3 then a.push(m.ox.g[x])
        end for
        a.push(r[5].toStr() + " episode" + cbPl(r[5]))
        meta = dotJoin(a)
        sd = invalid
        if m.oxSD <> invalid then sd = m.oxSD[it.k.toStr()]
        if sd <> invalid
            desc = sd.d
        else
            oxSeriesNeed(it.k, "oxHeroDesc")
        end if
    else
        r = m.ox.mv[it.j]
        t = r[1]
        art = oxArt(r[5])
        k = ["MOVIE"]
        if r[2] > 0 then k.push(r[2].toStr())
        kick = cbJoin(k, " " + Chr(183) + " ")
        a = []
        for each x in r[3]
            if a.count() < 3 then a.push(m.ox.g[x])
        end for
        if r[7] > 0 then a.push(cbD(r[7]))
        if r[4] >= 0 then a.push(m.ox.net[r[4]])
        meta = dotJoin(a)
    end if
    if art <> ""
        bk = mkPoster(g, art, 100, 276, 1720, 412, "scaleToZoom")
        bk.opacity = 0.16
        mkPoster(g, art, 1520, 292, 256, 380, "scaleToZoom")
    end if
    mkLbl(g, kick, 150, 330, 1300, 26, "b", 700, 18, tc("accent"))
    mkLbl(g, t, 150, 362, 1320, 80, "h", 800, 60, "0xFFFFFFFF")
    mkLbl(g, meta, 150, 446, 1300, 30, "b", 600, 21, tc("txt2"))
    if desc <> "" then mkPara(g, desc, 150, 486, 1150, 100, "b", 400, 21, tc("txt2"), 3)
    bl = oxHeroBtns()
    bx = 146
    for i = 0 to bl.count() - 1
        foc = (p.zone = "hero" and p.btn = i and not m.navF)
        if bl[i].l = Chr(8250)
            nm = "btn"
            col = tc("btn")
            if foc
                nm = "btnF"
                col = tc("focus")
            end if
            mkSurf(g, nm, bx, 606, 58, 58)
            mkLbl(g, bl[i].l, bx, 602, 58, 58, "b", 800, 32, col, "center", "center")
            bx = bx + 70
        else
            b = mkBtn(g, bl[i].l, bx, 600, 64, foc, i = 0, bl[i].ic)
            bx = bx + b.w + 12
        end if
    end for
    dx = 1810 - p.hero.count() * 18 - 22
    for i = 0 to p.hero.count() - 1
        if i = p.hi
            mkShape(g, "r6", dx, 664, 28, 8, "0xFFFFFFFF")
            dx = dx + 36
        else
            mkShape(g, "r6", dx, 664, 8, 8, "0xFFFFFF50")
            dx = dx + 16
        end if
    end for
end sub

function oxHeroBtns() as Object
    return [{l: "Play", ic: "play"}, {l: "Details", ic: "info"}, {l: Chr(8250), ic: ""}]
end function

sub oxHeroDesc(k as Integer)
    if m.mode = "od" and not cbTrue(m.odClassic) and m.oxP.type = "main" and m.oxP.zone <> "rows" then oxRender()
end sub

sub oxMainKey(k as String)
    p = m.oxP
    if p.zone = "tabs"
        tabs = oxTabs()
        if k = "left" and p.tabSel > 0
            p.tabSel = p.tabSel - 1
        else if k = "right" and p.tabSel < tabs.count() - 1
            p.tabSel = p.tabSel + 1
        else if k = "up"
            navFocus()
            return
        else if k = "down"
            p.zone = "hero"
        else if k = "ok"
            t = tabs[p.tabSel]
            if t.k = "search"
                go("search")
                return
            else if t.k = "classic"
                m.odClassic = true
                go("od", {classic: true})
                return
            end if
            p.tab = t.k
            p.hi = 0
            p.row = 0
        else
            return
        end if
        oxRender()
        return
    end if
    if p.zone = "hero"
        bl = oxHeroBtns()
        if k = "left" and p.btn > 0
            p.btn = p.btn - 1
        else if k = "right" and p.btn < bl.count() - 1
            p.btn = p.btn + 1
        else if k = "up"
            p.zone = "tabs"
            tabs = oxTabs()
            for i = 0 to tabs.count() - 1
                if tabs[i].k = p.tab then p.tabSel = i
            end for
        else if k = "down"
            if p.rows = invalid or p.rows.count() = 0 then return
            p.zone = "rows"
            p.row = 0
        else if k = "ok" or k = "pp"
            if p.hero = invalid or p.hero.count() = 0 then return
            it = p.hero[p.hi]
            if p.btn = 2 and k = "ok"
                p.hi = (p.hi + 1) mod p.hero.count()
            else if p.btn = 0 or k = "pp"
                oxPlayDefault(it)
                return
            else
                oxOpenItem(it)
                return
            end if
        else
            return
        end if
        oxRender()
        return
    end if
    ' rows
    items = oxRowItemsP(p, p.row)
    key = p.row.toStr()
    col = 0
    if p.cols[key] <> invalid then col = p.cols[key]
    if col >= items.count() then col = items.count() - 1
    if k = "up"
        if p.row = 0
            p.zone = "hero"
        else
            p.row = p.row - 1
        end if
    else if k = "down"
        if p.row < p.rows.count() - 1 then p.row = p.row + 1 else return
    else if k = "left" or k = "right"
        if k = "left" and col > 0 then p.cols[key] = col - 1
        if k = "right" and col < items.count() - 1 then p.cols[key] = col + 1
        ' just this row
        rg = m.oxRowG[key]
        if rg <> invalid and rg.getChildCount() > 0
            y = rg.getChild(0).translation[1]
            clearKids(rg)
            oxRowDraw(rg, p.row, y)
            return
        end if
    else if k = "ok"
        if col >= 0 and col < items.count() then oxOpenItem(items[col])
        return
    else if k = "pp"
        if col >= 0 and col < items.count() then oxPlayDefault(items[col])
        return
    else
        return
    end if
    oxRender()
end sub

' Play on a show = resume where this profile left off (else the first episode); movie = resume or start
sub oxPlayDefault(it as Object)
    if it.kind = "s"
        m.oxPlayK = it.k
        oxSeriesNeed(it.k, "oxPlayShowReady")
    else if it.kind = "m"
        ci = Int(m.ox.mv[it.j][0])
        vodPlay(ci, oxResumePos(ci), invalid, "m", it.j)
    else
        oxOpenItem(it)
    end if
end sub

sub oxPlayShowReady(k as Integer)
    if m.oxPlayK = invalid or m.oxPlayK <> k then return
    m.oxPlayK = invalid
    sd = m.oxSD[k.toStr()]
    if sd = invalid then return
    r = oxShowResume(sd)
    vodPlay(r.ci, r.pos, oxSeasonCtx(sd, r.s), "s", k)
end sub

function oxResumePos(ci as Integer) as Double
    v = m.pd.cw[ci.toStr()]
    if type(v) = "roArray" and v.count() >= 2 then return cbNum(v[0])
    return 0
end function

' ---------- series detail files (odx/s/<k>.json), a few kept ----------
sub oxSeriesNeed(k as Integer, cb as String)
    if m.oxSD = invalid
        m.oxSD = {}
        m.oxSDKeys = []
        m.oxSDWait = {}
    end if
    key = k.toStr()
    if m.oxSD[key] <> invalid
        oxSDCall(cb, k)
        return
    end if
    w = m.oxSDWait[key]
    if w = invalid
        m.oxSDWait[key] = [cb]
        fetchJson(m.base + "odx/s/" + key + ".json", "oxs:" + key, "onOxSeries")
    else if cbIdxOf(w, cb) < 0
        w.push(cb)
    end if
end sub

sub onOxSeriesRun(ev as Object)
    t = takeTask(ev)
    key = Mid(t.tag, 5)
    w = m.oxSDWait[key]
    m.oxSDWait.Delete(key)
    if t.error = "" and t.obj <> invalid and type(t.obj.e) = "roArray"
        m.oxSD[key] = t.obj
        m.oxSDKeys.push(key)
        while m.oxSDKeys.count() > 8
            m.oxSD.Delete(m.oxSDKeys.Shift())
        end while
    end if
    if w = invalid or m.oxSD[key] = invalid then return
    for each cb in w
        oxSDCall(cb, Int(Val(key)))
    end for
end sub

sub oxSDCall(cb as String, k as Integer)
    if cb = "oxHeroDesc" then oxHeroDesc(k)
    if cb = "oxPlayShowReady" then oxPlayShowReady(k)
    if cb = "oxShowReady" then oxShowReady(k)
end sub

' seasons of a series: sorted season numbers (0 = extras last)
function oxSeasons(sd as Object) as Object
    if sd.seasons <> invalid then return sd.seasons
    seen = {}
    l = []
    extra = false
    for each e in sd.e
        s = Int(e[1])
        if s > 0
            if seen[s.toStr()] = invalid
                seen[s.toStr()] = true
                l.push({s: s})
            end if
        else
            extra = true
        end if
    end for
    l.SortBy("s")
    out = []
    for each x in l
        out.push(x.s)
    end for
    if extra then out.push(0)
    sd.seasons = out
    return out
end function

function oxSeasonEps(sd as Object, s as Integer) as Object
    out = []
    for each e in sd.e
        if Int(e[1]) = s then out.push(e)
    end for
    return out
end function

function oxSeasonCtx(sd as Object, s as Integer) as Object
    out = []
    for each e in oxSeasonEps(sd, s)
        out.push(Int(e[0]))
    end for
    return out
end function

' newest resume point among the episodes, else the first episode
function oxShowResume(sd as Object) as Object
    best = invalid
    bt = -1
    for each e in sd.e
        v = m.pd.cw[Int(e[0]).toStr()]
        if type(v) = "roArray" and v.count() >= 3 and cbNum(v[2]) > bt
            bt = cbNum(v[2])
            best = {ci: Int(e[0]), pos: cbNum(v[0]), s: Int(e[1]), e: Int(e[2]), res: true}
        end if
    end for
    if best <> invalid then return best
    ss = oxSeasons(sd)
    s0 = 0
    if ss.count() > 0 then s0 = ss[0]
    l = oxSeasonEps(sd, s0)
    if l.count() = 0 then l = sd.e
    return {ci: Int(l[0][0]), pos: 0, s: Int(l[0][1]), e: Int(l[0][2]), res: false}
end function

' ---------- show page ----------
sub oxShowReady(k as Integer)
    if m.mode = "od" and not cbTrue(m.odClassic) and m.oxP.type = "show" and m.oxP.k = k
        sd = m.oxSD[k.toStr()]
        if sd <> invalid and not cbTrue(m.oxP.seasonSet)
            r = oxShowResume(sd)
            ss = oxSeasons(sd)
            for i = 0 to ss.count() - 1
                if ss[i] = r.s then m.oxP.season = i
            end for
            m.oxP.seasonSet = true
        end if
        oxRender()
    end if
end sub

function oxShowBtns(sd as Object) as Object
    r = oxShowResume(sd)
    l = "Play"
    if r.res
        l = "Resume"
        if r.s > 0 then l = l + " S" + r.s.toStr() + " E" + r.e.toStr()
    end if
    fl = "Favorite"
    if isFavShow(sd.n) then fl = "Favorited"
    return [{l: l, ic: "play"}, {l: "Shuffle", ic: "restart"}, {l: fl, ic: "mine"}]
end function

sub oxShowDraw()
    p = m.oxP
    g = m.oxBody
    r = m.ox.sh[p.k]
    sd = invalid
    if m.oxSD <> invalid then sd = m.oxSD[p.k.toStr()]
    if sd = invalid
        oxSeriesNeed(p.k, "oxShowReady")
        mkLbl(g, r[0], 96, 200, 1600, 80, "h", 800, 60, "0xFFFFFFFF")
        mkLbl(g, "Loading episodes" + Chr(8230), 96, 300, 1000, 36, "b", 600, 24, tc("mut"))
        return
    end if
    art = oxArt(r[4])
    ss = oxSeasons(sd)
    if p.season >= ss.count() then p.season = 0
    a = []
    if r[1] >= 0 then a.push(m.ox.net[r[1]])
    if r[3] > 0 then a.push(r[3].toStr())
    for each x in r[2]
        if a.count() < 5 then a.push(m.ox.g[x])
    end for
    a.push(r[5].toStr() + " episode" + cbPl(r[5]))
    compact = (p.zone = "eps")
    if not compact
        mkSurf(g, "panel", 96, 190, 1728, 470)
        if art <> ""
            bk = mkPoster(g, art, 100, 194, 1720, 462, "scaleToZoom")
            bk.opacity = 0.14
            mkPoster(g, art, 130, 222, 270, 405, "scaleToZoom")
        end if
        mkLbl(g, r[0], 440, 222, 1340, 76, "h", 800, 56, "0xFFFFFFFF")
        mkLbl(g, dotJoin(a), 440, 302, 1340, 30, "b", 600, 21, tc("txt2"))
        if sd.d <> "" then mkPara(g, sd.d, 440, 344, 1300, 96, "b", 400, 21, tc("txt2"), 3)
        bl = oxShowBtns(sd)
        bx = 436
        for i = 0 to bl.count() - 1
            b = mkBtn(g, bl[i].l, bx, 456, 62, p.zone = "btns" and p.btn = i and not m.navF, i = 0, bl[i].ic)
            bx = bx + b.w + 12
        end for
        if sd.c.count() > 0
            mkLbl(g, "CAST", 440, 540, 300, 24, "b", 700, 16, tc("mut"))
            cx = 440
            for i = 0 to sd.c.count() - 1
                w = textW(sd.c[i], "b", 600, 19) + 40
                if cx + w > 1800 then exit for
                foc = (p.zone = "cast" and p.cast = i and not m.navF)
                nm = "chip"
                col = tc("chip")
                if foc
                    nm = "btnF"
                    col = tc("focus")
                end if
                mkSurf(g, nm, cx, 572, w, 46)
                mkLbl(g, sd.c[i], cx, 572, w, 46, "b", 600, 19, col, "center", "center")
                p.castN = i + 1
                cx = cx + w + 10
            end for
        end if
        y = 690
    else
        mkLbl(g, r[0], 340, 129, 1100, 44, "h", 800, 35, "0xFFFFFFFF")
        y = 196
    end if
    ' season chips
    cx = 96
    p.seasonX = []
    for i = 0 to ss.count() - 1
        l = "Season " + ss[i].toStr()
        if ss[i] = 0 then l = "Extras"
        if ss.count() = 1 and ss[0] = 0 then l = "Episodes"
        w = textW(l, "b", 600, 20) + 44
        foc = (p.zone = "seasons" and p.season = i and not m.navF)
        nm = "chip"
        col = tc("chip")
        if i = p.season
            nm = "chipOn"
            col = tc("chipOn")
        end if
        if foc
            nm = "btnF"
            col = tc("focus")
        end if
        if cx + w < 1830 or i <= p.season
            mkSurf(g, nm, cx, y, w, 48)
            mkLbl(g, l, cx, y, w, 48, "b", 600, 20, col, "center", "center")
        end if
        cx = cx + w + 12
    end for
    ' episodes, 3 per row
    eps = oxSeasonEps(sd, ss[p.season])
    if p.ep >= eps.count() then p.ep = eps.count() - 1
    if p.ep < 0 then p.ep = 0
    rowsVis = 3
    if compact then rowsVis = 7
    er = Int(p.ep / 3)
    if er < p.top then p.top = er
    if er >= p.top + rowsVis then p.top = er - rowsVis + 1
    if not compact then p.top = 0
    ey = y + 74
    for i = p.top * 3 to eps.count() - 1
        rr = Int(i / 3) - p.top
        if rr >= rowsVis then exit for
        e = eps[i]
        x = 96 + (i mod 3) * 586
        yy = ey + rr * 116
        foc = (p.zone = "eps" and p.ep = i and not m.navF)
        if foc then mkSurf(g, "focus", x, yy, 562, 100) else mkSurf(g, "card", x, yy, 562, 100)
        num = Int(e[2])
        if num <= 0 then num = i + 1
        mkShape(g, "r12", x + 18, yy + 22, 56, 56, tc("now"))
        mkLbl(g, num.toStr(), x + 18, yy + 22, 56, 56, "h", 700, 26, "0xFFFFFFFF", "center", "center")
        col = tc("ct")
        sc = tc("cs")
        if foc
            col = tc("focus")
            sc = tc("liV")
        end if
        mkLbl(g, cbStr(e[3]), x + 92, yy + 18, 450, 32, "b", 600, 22, col)
        sub1 = []
        if Int(e[1]) > 0 then sub1.push("Season " + Int(e[1]).toStr() + ", Episode " + Int(e[2]).toStr())
        if Int(e[4]) > 0 then sub1.push(cbD(Int(e[4])))
        mkLbl(g, dotJoin(sub1), x + 92, yy + 56, 450, 26, "b", 400, 18, sc)
        v = m.pd.cw[Int(e[0]).toStr()]
        if type(v) = "roArray" and v.count() >= 2 and cbNum(v[1]) > 0
            mkShape(g, "r6", x + 92, yy + 88, 440, 4, "0xFFFFFF30")
            mkShape(g, "r6", x + 92, yy + 88, cbClamp(440 * cbNum(v[0]) / cbNum(v[1]), 4, 440), 4, tc("now"))
        end if
    end for
end sub

sub oxShowKey(k as String)
    p = m.oxP
    sd = invalid
    if m.oxSD <> invalid then sd = m.oxSD[p.k.toStr()]
    if sd = invalid
        if k = "up" then navFocus()
        return
    end if
    ss = oxSeasons(sd)
    eps = oxSeasonEps(sd, ss[p.season])
    hasCast = (sd.c.count() > 0)
    if p.zone = "btns"
        if k = "left" and p.btn > 0
            p.btn = p.btn - 1
        else if k = "right" and p.btn < 2
            p.btn = p.btn + 1
        else if k = "up"
            navFocus()
            return
        else if k = "down"
            if hasCast then p.zone = "cast" else p.zone = "seasons"
        else if k = "ok" or k = "pp"
            if p.btn = 0 or k = "pp"
                r = oxShowResume(sd)
                vodPlay(r.ci, r.pos, oxSeasonCtx(sd, r.s), "s", p.k)
                return
            else if p.btn = 1
                e = sd.e[Int(Rnd(0) * sd.e.count())]
                vodPlay(Int(e[0]), 0, invalid, "s", p.k)
                return
            else
                toggleFavShow(sd.n)
            end if
        else
            return
        end if
    else if p.zone = "cast"
        if k = "left" and p.cast > 0
            p.cast = p.cast - 1
        else if k = "right" and p.castN <> invalid and p.cast < p.castN - 1
            p.cast = p.cast + 1
        else if k = "up"
            p.zone = "btns"
        else if k = "down"
            p.zone = "seasons"
        else if k = "ok"
            oxOpen("person", sd.c[p.cast])
            return
        else
            return
        end if
    else if p.zone = "seasons"
        if k = "left" and p.season > 0
            p.season = p.season - 1
            p.ep = 0
        else if k = "right" and p.season < ss.count() - 1
            p.season = p.season + 1
            p.ep = 0
        else if k = "up"
            if hasCast then p.zone = "cast" else p.zone = "btns"
        else if k = "down" or k = "ok"
            if eps.count() > 0 then p.zone = "eps"
        else
            return
        end if
    else if p.zone = "eps"
        if k = "left" and p.ep mod 3 > 0
            p.ep = p.ep - 1
        else if k = "right" and p.ep mod 3 < 2 and p.ep < eps.count() - 1
            p.ep = p.ep + 1
        else if k = "up"
            if p.ep < 3
                p.zone = "seasons"
            else
                p.ep = p.ep - 3
            end if
        else if k = "down"
            if p.ep + 3 < eps.count()
                p.ep = p.ep + 3
            else if Int(p.ep / 3) < Int((eps.count() - 1) / 3)
                p.ep = eps.count() - 1
            end if
        else if k = "ok" or k = "pp"
            e = eps[p.ep]
            ctx = []
            for each x in eps
                ctx.push(Int(x[0]))
            end for
            vodPlay(Int(e[0]), oxResumePos(Int(e[0])), ctx, "s", p.k)
            return
        else
            return
        end if
    end if
    oxRender()
end sub

' ---------- movie page ----------
sub oxMovieDraw()
    p = m.oxP
    g = m.oxBody
    r = m.ox.mv[p.j]
    art = oxArt(r[5])
    mkSurf(g, "panel", 96, 190, 1728, 470)
    if art <> ""
        bk = mkPoster(g, art, 100, 194, 1720, 462, "scaleToZoom")
        bk.opacity = 0.14
        mkPoster(g, art, 130, 222, 270, 405, "scaleToZoom")
    end if
    a = []
    if r[2] > 0 then a.push(r[2].toStr())
    for each x in r[3]
        if a.count() < 5 then a.push(m.ox.g[x])
    end for
    if r[7] > 0 then a.push(cbD(r[7]))
    if r[4] >= 0 then a.push(m.ox.net[r[4]])
    mkLbl(g, "MOVIE", 440, 226, 400, 26, "b", 700, 18, tc("accent"))
    mkPara(g, r[1], 440, 256, 1340, 150, "h", 800, 56, "0xFFFFFFFF", 2)
    mkLbl(g, dotJoin(a), 440, 410, 1340, 30, "b", 600, 21, tc("txt2"))
    ci = Int(r[0])
    rp = oxResumePos(ci)
    bl = oxMovieBtns(rp)
    bx = 436
    for i = 0 to bl.count() - 1
        b = mkBtn(g, bl[i].l, bx, 456, 62, p.zone = "btns" and p.btn = i and not m.navF, i = 0, bl[i].ic)
        bx = bx + b.w + 12
    end for
    cast = oxMovieCast(ci)
    p.castL = cast
    if cast.count() > 0
        mkLbl(g, "CAST", 440, 540, 300, 24, "b", 700, 16, tc("mut"))
        cx = 440
        for i = 0 to cast.count() - 1
            w = textW(cast[i], "b", 600, 19) + 40
            if cx + w > 1800 then exit for
            foc = (p.zone = "cast" and p.cast = i and not m.navF)
            nm = "chip"
            col = tc("chip")
            if foc
                nm = "btnF"
                col = tc("focus")
            end if
            mkSurf(g, nm, cx, 572, w, 46)
            mkLbl(g, cast[i], cx, 572, w, 46, "b", 600, 19, col, "center", "center")
            p.castN = i + 1
            cx = cx + w + 10
        end for
    end if
    if p.moreL = invalid then p.moreL = oxSimilarM(p.j, 18)
    if p.moreL.count() > 0
        mkLbl(g, "More like this", 96, 690, 800, 38, "h", 700, 28, tc("h2"))
        first = p.more - 3
        if first < 0 or p.zone <> "more" then first = 0
        x = 96
        for i = first to p.moreL.count() - 1
            if x > 1920 then exit for
            oxCard(g, p.moreL[i], x, 742, p.zone = "more" and p.more = i and not m.navF)
            x = x + 244
        end for
    end if
end sub

function oxMovieBtns(rp as Double) as Object
    if rp > 30 then return [{l: "Resume", ic: "play"}, {l: "Start over", ic: "restart"}]
    return [{l: "Play", ic: "play"}]
end function

' movie cast: odx/mc/<ci mod 32>.json
function oxMovieCast(ci as Integer) as Object
    b = (ci mod 32).toStr()
    if m.oxMC = invalid then m.oxMC = {}
    aa = m.oxMC[b]
    if aa = invalid
        if cbStr(m.oxMCWait) <> b
            m.oxMCWait = b
            fetchJson(m.base + "odx/mc/" + b + ".json", "oxmc:" + b, "onOxMC")
        end if
        return []
    end if
    c = aa[ci.toStr()]
    if type(c) = "roArray" then return c
    return []
end function

sub onOxMCRun(ev as Object)
    t = takeTask(ev)
    b = Mid(t.tag, 6)
    m.oxMCWait = invalid
    if t.error = "" and t.obj <> invalid then m.oxMC[b] = t.obj else m.oxMC[b] = {}
    if m.mode = "od" and not cbTrue(m.odClassic) and m.oxP.type = "movie" then oxRender()
end sub

sub oxMovieKey(k as String)
    p = m.oxP
    r = m.ox.mv[p.j]
    ci = Int(r[0])
    rp = oxResumePos(ci)
    nb = oxMovieBtns(rp).count()
    hasCast = (p.castL <> invalid and p.castL.count() > 0)
    hasMore = (p.moreL <> invalid and p.moreL.count() > 0)
    if p.zone = "btns"
        if k = "left" and p.btn > 0
            p.btn = p.btn - 1
        else if k = "right" and p.btn < nb - 1
            p.btn = p.btn + 1
        else if k = "up"
            navFocus()
            return
        else if k = "down"
            if hasCast
                p.zone = "cast"
            else if hasMore
                p.zone = "more"
            end if
        else if k = "ok" or k = "pp"
            if p.btn = 1 then rp = 0
            vodPlay(ci, rp, invalid, "m", p.j)
            return
        else
            return
        end if
    else if p.zone = "cast"
        if k = "left" and p.cast > 0
            p.cast = p.cast - 1
        else if k = "right" and p.castN <> invalid and p.cast < p.castN - 1
            p.cast = p.cast + 1
        else if k = "up"
            p.zone = "btns"
        else if k = "down"
            if hasMore then p.zone = "more"
        else if k = "ok"
            oxOpen("person", p.castL[p.cast])
            return
        else
            return
        end if
    else if p.zone = "more"
        if k = "left" and p.more > 0
            p.more = p.more - 1
        else if k = "right" and p.more < p.moreL.count() - 1
            p.more = p.more + 1
        else if k = "up"
            if hasCast then p.zone = "cast" else p.zone = "btns"
        else if k = "ok"
            oxOpenItem(p.moreL[p.more])
            return
        else if k = "pp"
            oxPlayDefault(p.moreL[p.more])
            return
        else
            return
        end if
    end if
    oxRender()
end sub

' ---------- list pages: genre / network / decade / actor ----------
function oxListItems(p as Object) as Object
    if p.items <> invalid then return p.items
    out = []
    kidsOnly = pfIsKids()
    if p.kind = "person"
        pp = oxPerson(cbStr(p.arg))
        if pp = invalid then return invalid
        for each k in pp[0]
            if oxSOk(Int(k), kidsOnly) then out.push({kind: "s", k: Int(k), w: m.ox.sh[Int(k)][5]})
        end for
        for each ci in pp[1]
            j = m.ox.mvByCi[Int(ci).toStr()]
            if j <> invalid and oxMOk(Int(j), kidsOnly) then out.push({kind: "m", j: Int(j), w: 0})
        end for
    else
        ss = []
        ms = []
        for k = 0 to m.ox.sh.count() - 1
            r = m.ox.sh[k]
            ok = false
            if p.kind = "genre" then ok = cbIdxOf(r[2], Int(p.arg)) >= 0
            if p.kind = "net" then ok = (r[1] = Int(p.arg))
            if p.kind = "dec" then ok = (p.arg.t <> "movies" and r[3] >= p.arg.y and r[3] < p.arg.y + 10)
            if ok and oxSOk(k, kidsOnly) then ss.push({kind: "s", k: k, w: r[5]})
        end for
        for j = 0 to m.ox.mv.count() - 1
            r = m.ox.mv[j]
            ok = false
            if p.kind = "genre" then ok = cbIdxOf(r[3], Int(p.arg)) >= 0
            if p.kind = "net" then ok = (r[4] = Int(p.arg))
            if p.kind = "dec" then ok = (p.arg.t <> "tv" and r[2] >= p.arg.y and r[2] < p.arg.y + 10)
            if ok and oxMOk(j, kidsOnly) then ms.push({kind: "m", j: j, w: r[2]})
        end for
        ss.SortBy("w", "r")
        ms.SortBy("w", "r")
        out = ss
        out.Append(ms)
    end if
    p.items = out
    return out
end function

function oxListTitle(p as Object) as String
    if p.kind = "genre" then return m.ox.g[Int(p.arg)]
    if p.kind = "net" then return m.ox.net[Int(p.arg)]
    if p.kind = "dec"
        l = "Movies & TV"
        if p.arg.t = "movies" then l = "Movies"
        if p.arg.t = "tv" then l = "TV"
        return oxDec(p.arg.y) + " " + l
    end if
    return cbStr(p.arg)
end function

sub oxListDraw()
    p = m.oxP
    g = m.oxBody
    t = oxListTitle(p)
    items = oxListItems(p)
    kick = "GENRE"
    if p.kind = "net" then kick = "NETWORK"
    if p.kind = "dec" then kick = "DECADE"
    if p.kind = "person" then kick = "ACTOR"
    mkLbl(g, kick, 96, 196, 600, 24, "b", 700, 17, tc("accent"))
    mkLbl(g, t, 96, 220, 1500, 70, "h", 800, 52, "0xFFFFFFFF")
    if items = invalid
        mkLbl(g, "Loading" + Chr(8230), 96, 310, 800, 34, "b", 600, 22, tc("mut"))
        return
    end if
    ns = 0
    nm = 0
    for each it in items
        if it.kind = "s" then ns = ns + 1 else nm = nm + 1
    end for
    a = []
    if ns > 0 then a.push(ns.toStr() + " show" + cbPl(ns))
    if nm > 0 then a.push(nm.toStr() + " movie" + cbPl(nm))
    if p.kind = "person" then a.push("Movies & shows with " + t)
    if items.count() = 0 then a = ["Nothing to watch here yet."]
    mkLbl(g, dotJoin(a), 96, 294, 1500, 30, "b", 500, 21, tc("txt2"))
    per = 7
    r = Int(p.sel / per)
    if r < p.top then p.top = r
    if r >= p.top + 2 then p.top = r - 1
    y = 346
    for i = p.top * per to items.count() - 1
        rr = Int(i / per) - p.top
        if rr >= 2 then exit for
        oxCard(g, items[i], 96 + (i mod per) * 244, y + rr * 410, i = p.sel and not m.navF)
    end for
end sub

sub oxListKey(k as String)
    p = m.oxP
    items = oxListItems(p)
    if items = invalid or items.count() = 0
        if k = "up" then navFocus()
        return
    end if
    per = 7
    if k = "left" and p.sel mod per > 0
        p.sel = p.sel - 1
    else if k = "right" and p.sel mod per < per - 1 and p.sel < items.count() - 1
        p.sel = p.sel + 1
    else if k = "up"
        if p.sel < per
            navFocus()
            return
        end if
        p.sel = p.sel - per
    else if k = "down"
        if p.sel + per < items.count()
            p.sel = p.sel + per
        else if Int(p.sel / per) < Int((items.count() - 1) / per)
            p.sel = items.count() - 1
        end if
    else if k = "ok"
        oxOpenItem(items[p.sel])
        return
    else if k = "pp"
        oxPlayDefault(items[p.sel])
        return
    else
        return
    end if
    oxRender()
end sub

' actor pages: odx/pp/<letter>.json {name: [[series k], [movie ci]]}
function oxPerson(name as String) as Dynamic
    a = LCase(Left(cbNorm(name), 1))
    if a = "" or a < "a" or a > "z" then a = "_"
    if m.oxPP = invalid then m.oxPP = {}
    b = m.oxPP[a]
    if b = invalid
        if cbStr(m.oxPPWait) <> a
            m.oxPPWait = a
            fetchJson(m.base + "odx/pp/" + a + ".json", "oxpp:" + a, "onOxPP")
        end if
        return invalid
    end if
    v = b[name]
    if v = invalid then return [[], []]
    return v
end function

sub onOxPPRun(ev as Object)
    t = takeTask(ev)
    a = Mid(t.tag, 6)
    m.oxPPWait = invalid
    if t.error = "" and t.obj <> invalid then m.oxPP[a] = t.obj else m.oxPP[a] = {}
    ' one letter at a time keeps memory low
    for each k in m.oxPP
        if k <> a then m.oxPP.Delete(k)
    end for
    if m.mode = "od" and not cbTrue(m.odClassic) and m.oxP.type = "list" then oxRender()
end sub

' ---------- keys ----------
sub oxKey(k as String)
    if m.ox = invalid
        if k = "up" then navFocus()
        return
    end if
    p = m.oxP
    if p.type = "main"
        oxMainKey(k)
    else if p.type = "show"
        oxShowKey(k)
    else if p.type = "movie"
        oxMovieKey(k)
    else if p.type = "list"
        oxListKey(k)
    end if
end sub
