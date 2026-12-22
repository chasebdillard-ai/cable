' Cable Roku 3.0 Home (web #home): the "On now" hero with the live preview and its buttons, then rows:
' My Channels, Starting Soon, Local Smart Dial, Premieres & Live Events, Continue Watching, Recently Added On Demand,
' My DVR and Live Now rows by category. Cards are 384 x 216 like the web's .hm-row .card.

sub homeShow()
    g = screenGroup("home")
    if not cbTrue(m.hBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.hHero = g.createChild("Group")
        m.hRowsG = g.createChild("Group")
        m.hBuilt = true
        m.hZone = "hero"
        m.hBtn = 0
        m.hRow = 0
        m.hCols = {}
        m.hHeroI = 0
    end if
    homeHeroList()
    homeRowsRefresh()
    homeSoonLoad()
    oxNeed("homeOxReady")
    if m.hZone = "hero" then homeHeroPlay()
end sub

' hero channels: the last channel, favorites, then the first channels of the lineup
sub homeHeroList()
    l = []
    seen = {}
    if m.pd.lastch <> invalid and m.pd.lastch.id <> invalid
        c = chById(cbStr(m.pd.lastch.id))
        if c <> invalid
            l.push(c)
            seen[c.id] = true
        end if
    end if
    for each id in m.pd.fav
        c = chById(id)
        if c <> invalid and seen[id] = invalid and l.count() < 6
            l.push(c)
            seen[id] = true
        end if
    end for
    lu = lineup("all")
    i = 0
    while l.count() < 2 and i < lu.count()
        if seen[lu[i].id] = invalid and not lu[i].lock and not cbTrue(lu[i].adult) then l.push(lu[i])
        i = i + 1
    end while
    m.hHeroL = l
    if m.hHeroI >= l.count() then m.hHeroI = 0
end sub

sub homeHeroPlay()
    if m.hHeroL = invalid or m.hHeroL.count() = 0
        placeVideo("home")
        return
    end if
    previewPlay(m.hHeroL[m.hHeroI], "home")
end sub

sub homeHeroDraw()
    g = m.hHero
    clearKids(g)
    g.visible = (m.hZone = "hero")
    if not g.visible then return
    if m.hHeroL = invalid or m.hHeroL.count() = 0
        mkLbl(g, "Loading channels" + Chr(8230), 96, 272, 773, 60, "h", 800, 40, tc("heroTitle"))
        return
    end if
    homeGreetDraw(g)
    c = m.hHeroL[m.hHeroI]
    now = cbNowSec()
    p = chProg(c, now)
    mkSurf(g, "pill", 96, 218, 94, 28)
    mkLbl(g, "ON NOW", 96, 218, 94, 28, "b", 700, 15, tc("pill"), "center", "center")
    x = 207
    if c.logo <> ""
        mkPoster(g, c.logo, x, 209, 89, 46)
        x = x + 89 + 10
    end if
    mkLbl(g, c.n + " " + Chr(183) + " " + c.name, x, 209, 600, 46, "b", 600, 22, tc("txt2"), "left", "center")
    t = c.name
    s = tagSub(c)
    pct = 0
    nx = ""
    nxt = 0
    if p <> invalid
        t = progTitle(p)
        s = progSub(p)
        if cbTrue(p.live) and cbTrue(p.fill) then s = tagSub(c)
        pct = cbPct(p.start, p.end, now)
        j = chGetAny(c.id)
        if j <> invalid
            q = cbProgNext(j, p, c)
            if q <> invalid
                nx = progTitle(q)
                nxt = q.start
            end if
        end if
    end if
    if c.lock and not perksOn() then s = "Members only " + Chr(183) + " Cable Perks"
    mkPara(g, t, 96, 272, 773, 140, "h", 800, 58, tc("heroTitle"), 2)
    mkLbl(g, s, 96, 418, 773, 33, "b", 400, 23, tc("heroSub"))
    mkBar(g, 96, 469, 567, 7, pct)
    if nx <> ""
        nb = "Up next " + cbS(nxt)
        bw = textW(nb, "b", 600, 21)
        mkLbl(g, nb, 96, 493, bw + 4, 28, "b", 600, 21, tc("nextB"))
        mkLbl(g, " " + Chr(183) + " " + nx, 96 + bw + 4, 493, 773 - bw, 28, "b", 400, 21, tc("next"))
    end if
    homeBtnsDraw()
    dx = 96
    for i = 0 to m.hHeroL.count() - 1
        if i = m.hHeroI
            mkShape(g, "r6", dx, 627, 31, 10, "0xFFFFFFFF")
            dx = dx + 39
        else
            mkShape(g, "r6", dx, 627, 10, 10, "0xFFFFFF40")
            dx = dx + 18
        end if
    end for
end sub

function homeBtns() as Object
    fl = "Favorite"
    if m.hHeroL <> invalid and m.hHeroL.count() > 0 and isFav(m.hHeroL[m.hHeroI].id) then fl = "Favorited"
    return [{l: "Watch now", ic: "play"}, {l: "Guide", ic: "guide"}, {l: fl, ic: "mine"}, {l: Chr(8249), ic: ""}, {l: Chr(8250), ic: ""}]
end function

sub homeBtnsDraw()
    if m.hBtnG <> invalid then m.hHero.removeChild(m.hBtnG)
    m.hBtnG = m.hHero.createChild("Group")
    bx = 92
    bl = homeBtns()
    for i = 0 to bl.count() - 1
        foc = (m.hZone = "hero" and m.hBtn = i and not m.navF)
        if i >= 3
            nm = "btn"
            col = tc("btn")
            if foc
                nm = "btnF"
                col = tc("focus")
            end if
            mkSurf(m.hBtnG, nm, bx, 552, 52, 52)
            mkLbl(m.hBtnG, bl[i].l, bx, 549, 52, 52, "b", 800, 30, col, "center", "center")
            bx = bx + 52 + 12
        else
            b = mkBtn(m.hBtnG, bl[i].l, bx, 546, 64, foc, i = 0, bl[i].ic)
            bx = bx + b.w + 12
        end if
    end for
end sub

sub homeDrawFocus()
    if m.hZone = "hero" then homeBtnsDraw() else homeRowsDraw()
end sub

' ---------- rows ----------
sub homeRowsRefresh()
    if m.mode <> "home" and m.hRowsData <> invalid then return
    rows = []
    now = cbNowSec()
    ' My Channels
    it = []
    for each id in m.pd.fav
        c = chById(id)
        if c <> invalid then it.push({kind: "ch", c: c})
    end for
    it.push({kind: "addfav"})
    rows.push({t: "My Channels", s: "", items: it})
    ' Starting Soon
    if m.soon <> invalid and m.soon.count() > 0 then rows.push({t: "Starting Soon", s: "next hour on every channel", items: m.soon})
    ' Local Smart Dial
    it = []
    for each id in localChannels()
        c = chById(id)
        if c <> invalid then it.push({kind: "ch", c: c, live: true})
    end for
    it.push({kind: "city"})
    rows.push({t: "Local Smart Dial", s: localLabel(), items: it})
    ' Premieres & Live Events
    if m.home3 <> invalid and type(m.home3.pre) = "roArray"
        it = []
        for each r in m.home3.pre
            if cbNum(r[1]) > now and it.count() < 30
                c = chById(cbStr(r[2]))
                if c <> invalid and (not pfIsKids() or c.kids) then it.push({kind: "pre", c: c, start: cbNum(r[0]), end: cbNum(r[1]), t: cbStr(r[3]), src: cbStr(r[4])})
            end if
        end for
        if it.count() > 0 then rows.push({t: "Premieres & Live Events", s: "premieres & live events", items: it})
    end if
    ' Continue Watching
    it = []
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 4 then it.push({kind: "cw", ci: Int(Val(k)), pos: cbNum(v[0]), dur: cbNum(v[1]), ts: cbNum(v[2]), t: cbStr(v[3])})
    end for
    it.SortBy("ts", "r")
    if it.count() > 0 then rows.push({t: "Continue Watching", s: "", items: it})
    ' 4.0: Because you watched + this profile's top genres (web beta.js personalRows)
    for each r in homePersonalRows()
        rows.push(r)
    end for
    ' My DVR
    it = []
    for each k in m.pd.dvr
        d = m.pd.dvr[k]
        if type(d) = "roAssociativeArray" and cbNum(d.start) <= now then it.push({kind: "dvr", key: k, d: d, ts: cbNum(d.start)})
    end for
    it.SortBy("ts", "r")
    if it.count() > 0 then rows.push({t: "My DVR", s: "recordings", items: it})
    ' Recently Added On Demand
    if m.home3 <> invalid and type(m.home3.recent) = "roArray" and not pfIsKids()
        it = []
        for each r in m.home3.recent
            it.push({kind: "vod", ci: Int(cbNum(r[2])), t: cbStr(r[0]), d: cbStr(r[1])})
        end for
        if it.count() > 0 then rows.push({t: "Recently Added On Demand", s: "", items: it})
    end if
    ' Live Now by category (app.js ba rows)
    for each k in [["sports", "Sports"], ["news", "News"], ["movies", "Movies"], ["kids", "Kids"], ["classic", "Classic TV"], ["music", "Music"]]
        it = []
        for each c in lineup("all")
            if chInCat(c, k[0]) and it.count() < 16 then it.push({kind: "ch", c: c})
        end for
        if it.count() > 0 then rows.push({t: "Live Now: " + k[1], s: "", items: it})
    end for
    m.hRowsData = rows
    if m.hRow = invalid or m.hRow < 0 then m.hRow = 0
    if m.hCols = invalid then m.hCols = {}
    if m.hZone = invalid then m.hZone = "hero"
    if m.hRow >= rows.count() then m.hRow = rows.count() - 1
    if m.mode = "home"
        homeHeroDraw()
        homeRowsDraw()
    end if
end sub

sub homeRowsDraw()
    g = m.hRowsG
    clearKids(g)
    rows = m.hRowsData
    if rows = invalid then return
    if m.hZone = "hero"
        y = 731
        r0 = 0
    else
        y = 140
        r0 = m.hRow
    end if
    for r = r0 to rows.count() - 1
        if y > 1080 then exit for
        homeRowDraw(g, r, y)
        y = y + 416
    end for
end sub

sub homeRowDraw(g as Object, r as Integer, y as Double)
    row = m.hRowsData[r]
    tw = textW(row.t, "b", 700, 28)
    mkLbl(g, row.t, 96, y, tw + 4, 34, "b", 700, 28, tc("h2"))
    if row.s <> "" then mkLbl(g, row.s, 96 + tw + 20, y + 6, 600, 26, "b", 400, 18, tc("mut"))
    col = 0
    if m.hCols[r.toStr()] <> invalid then col = m.hCols[r.toStr()]
    rowFoc = (m.hZone = "rows" and m.hRow = r and not m.navF)
    first = col - 3
    if first < 0 then first = 0
    if not rowFoc then first = 0
    x = 96
    for i = first to row.items.count() - 1
        if x > 1920 then exit for
        homeCard(g, row.items[i], x, y + 50, rowFoc and i = col)
        x = x + 402
    end for
end sub

sub homeCard(g as Object, it as Object, x as Double, y as Double, foc as Boolean)
    now = cbNowSec()
    if foc then mkSurf(g, "focus", x, y, 384, 216) else mkSurf(g, "card", x, y, 384, 216)
    title = ""
    sub1 = ""
    pill = ""
    btn = ""
    if it.kind = "addfav" or it.kind = "city"
        lab = "Add favorite channels"
        t2 = "My Channels"
        s2 = "Pick the channels you love"
        if it.kind = "city"
            lab = "Change City"
            t2 = "Local Smart Dial"
            s2 = localLabel()
        end if
        col = tc("txt")
        if foc then col = tc("focus")
        mkLbl(g, "+", x, y + 50, 384, 60, "b", 400, 48, col, "center", "center")
        mkLbl(g, lab, x, y + 118, 384, 30, "b", 600, 21, col, "center")
        title = t2
        sub1 = s2
    else if it.kind = "ch"
        c = it.c
        p = chProg(c, now)
        art = progArt(p)
        if art <> "" and not (c.lock and not perksOn())
            mkPoster(g, art, x + 4, y + 4, 376, 208, "scaleToFill")
            mkRect(g, x + 4, y + 162, 376, 50, "0x00000099")
            mkChLogo(g, c, x + 14, y + 168, 80, 38, 16)
        else
            mkChLogo(g, c, x + 92, y + 58, 200, 100, 32)
        end if
        mkLbl(g, c.n, x + 290, y + 168, 80, 38, "b", 800, 20, "0xFFFFFFFF", "right", "center")
        if cbTrue(it.live) or c.live then pill = "LIVE"
        title = c.name
        sub1 = tagSub(c)
        if p <> invalid
            title = progTitle(p)
            sub1 = cbS(p.start) + " " + Chr(183) + " " + c.name
            if cbTrue(p.live) and cbTrue(p.fill) then sub1 = c.name
        end if
    else if it.kind = "soon" or it.kind = "pre"
        c = it.c
        art = cbArt(it.src, "")
        if art <> "" then mkPoster(g, art, x + 4, y + 4, 376, 208, "scaleToFill") else mkChLogo(g, c, x + 92, y + 58, 200, 100, 32)
        mkRect(g, x + 4, y + 162, 376, 50, "0x00000099")
        mkLbl(g, c.name, x + 14, y + 168, 280, 38, "b", 700, 18, "0xFFFFFFFF", "left", "center")
        mkLbl(g, c.n, x + 290, y + 168, 80, 38, "b", 800, 20, "0xFFFFFFFF", "right", "center")
        if it.start <= now and now < it.end
            pill = "LIVE"
        else if it.start - now < 3600
            mn = Int((it.start - now) / 60 + 0.5)
            if mn < 1 then mn = 1
            pill = "IN " + mn.toStr() + " MIN"
        else
            pill = cbDayLabel(it.start) + " " + cbC(it.start)
        end if
        title = it.t
        sub1 = cbS(it.start) + " " + Chr(183) + " " + c.name
        if it.start > now
            btn = Chr(9673) + " Remind me"
            if hasReminder(c.id, it.start) then btn = Chr(10003) + " Reminder set"
        end if
    else if it.kind = "cw" or it.kind = "vod"
        o = itemObj(it.ci)
        if o = invalid
            itemNeed(it.ci, "homeItemReady")
        else if o.art <> ""
            mkPoster(g, o.art, x + 4, y + 4, 376, 208, "scaleToFill")
        end if
        title = it.t
        if title = "" and o <> invalid then title = o.t
        if it.kind = "cw"
            sub1 = cbL(it.dur - it.pos) + " left"
            mkShape(g, "r6", x + 14, y + 198, 356, 5, "0xFFFFFF40")
            mkShape(g, "r6", x + 14, y + 198, cbClamp(356 * it.pos / cbClamp(it.dur, 1, 1e9), 5, 356), 5, tc("now"))
        else
            sub1 = it.d
        end if
        if o <> invalid and o.sh >= 0 and showName(o.sh) <> "" then sub1 = showName(o.sh) + " " + Chr(183) + " " + sub1
    else if (it.kind = "oxs" or it.kind = "oxm") and not homeOxOk(it)
        title = "On Demand"
    else if it.kind = "oxs" or it.kind = "oxm"
        if it.kind = "oxs"
            r = m.ox.sh[it.k]
            art = oxArt(r[4])
            title = r[0]
            a = []
            if r[1] >= 0 then a.push(m.ox.net[r[1]])
            a.push(r[5].toStr() + " episode" + cbPl(r[5]))
            sub1 = dotJoin(a)
        else
            r = m.ox.mv[it.j]
            art = oxArt(r[5])
            title = r[1]
            a = ["Movie"]
            if r[2] > 0 then a.push(r[2].toStr())
            sub1 = dotJoin(a)
        end if
        if art <> "" then mkPoster(g, art, x + 4, y + 4, 376, 208, "scaleToZoom")
    else if it.kind = "dvr"
        d = it.d
        art = cbArt(cbStr(d.src), "")
        if art <> "" then mkPoster(g, art, x + 4, y + 4, 376, 208, "scaleToFill")
        pill = Chr(9679) + " REC"
        title = cbStr(d.t)
        sub1 = cbDayLabel(cbNum(d.start)) + " " + cbS(cbNum(d.start)) + " " + Chr(183) + " " + cbStr(d.chn)
    end if
    if pill <> ""
        pw = textW(pill, "b", 700, 15) + 20
        pc = tc("pill")
        if pill = "LIVE" then pc = "0xFF3B5CFF"
        mkShape(g, "r6", x + 14, y + 14, pw, 26, cbAlpha(pc, 0.25))
        mkLbl(g, pill, x + 14, y + 14, pw, 26, "b", 700, 15, pc, "center", "center")
    end if
    mkPara(g, title, x, y + 226, 384, 56, "b", 600, 21, tc("ct"), 2)
    mkLbl(g, sub1, x, y + 284, 384, 22, "b", 400, 17, tc("cs"))
    if btn <> ""
        bw = textW(btn, "b", 600, 16) + 32
        mkSurf(g, "btn", x, y + 314, bw, 40)
        mkLbl(g, btn, x, y + 314, bw, 40, "b", 600, 16, tc("btn"), "center", "center")
    end if
end sub

sub homeItemReady(ci as Integer)
    if m.mode <> "home" then return
    if m.hDrawT = invalid
        m.hDrawT = CreateObject("roSGNode", "Timer")
        m.hDrawT.duration = 0.3
        m.hDrawT.observeField("fire", "homeRowsDrawLater")
    end if
    m.hDrawT.control = "start"
end sub

sub homeRowsDrawLaterRun()
    if m.mode = "home" then homeRowsDraw()
end sub

sub homeMetaReady()
end sub

sub homeMenuReady(key as String)
end sub

sub homeOnFeed(id as String)
    if m.hHeroL <> invalid and m.hHeroL.count() > 0 and m.hHeroL[m.hHeroI].id = id and m.hZone = "hero" then homeHeroDraw()
    homeItemReady(0)
end sub

sub homeTick(now as Double)
    m.hTickN = cbNum(m.hTickN) + 1
    if m.hZone = "hero" and m.hTickN mod 3 = 0 then homeHeroDraw()
    if m.hTickN mod 60 = 0 then homeSoonLoad()
end sub

' ---------- Starting Soon (od3/soon/<hour>.json) ----------
sub homeSoonLoad()
    h = Int(cbNowSec() / 3600) * 3600
    if m.soonRaw <> invalid and m.soonH = h
        homeSoonBuild()
        return
    end if
    m.soonH = h
    fetchJson(m.base + "od3/soon/" + Int(h).toStr() + ".json", "soon", "onSoon", true)
end sub

sub onSoonRun(ev as Object)
    t = takeTask(ev)
    if t.error = "" and t.obj <> invalid and type(t.obj.c) = "roAssociativeArray"
        m.soonRaw = t.obj.c
        homeSoonBuild()
    end if
end sub

sub homeSoonBuild()
    now = cbNowSec()
    out = []
    for each id in m.soonRaw
        c = chById(id)
        if c <> invalid and not isHidden(id) and (not pfIsKids() or c.kids) and ctOk(c)
            for each r in m.soonRaw[id]
                s = cbNum(r[0])
                if s > now and s <= now + 3600
                    out.push({kind: "soon", c: c, start: s, end: cbNum(r[1]), t: cbStr(r[2]), src: cbStr(r[3]), ts: s})
                    exit for
                end if
            end for
        end if
    end for
    out.SortBy("ts")
    while out.count() > 30
        out.Pop()
    end while
    m.soon = out
    if m.mode = "home" then homeRowsRefresh()
end sub

' ---------- keys ----------
sub homeKey(k as String)
    if m.hZone = "hero"
        homeHeroKey(k)
        return
    end if
    rows = m.hRowsData
    row = rows[m.hRow]
    key = m.hRow.toStr()
    col = 0
    if m.hCols[key] <> invalid then col = m.hCols[key]
    if k = "up"
        if m.hRow = 0
            m.hZone = "hero"
            homeHeroDraw()
            homeRowsDraw()
            homeHeroPlay()
            return
        end if
        m.hRow = m.hRow - 1
    else if k = "down"
        if m.hRow < rows.count() - 1 then m.hRow = m.hRow + 1
    else if k = "left"
        if col > 0 then m.hCols[key] = col - 1
    else if k = "right"
        if col < row.items.count() - 1 then m.hCols[key] = col + 1
    else if k = "ok"
        homeCardOk(row.items[col])
        return
    else if k = "menu" or k = "info"
        it = row.items[col]
        if it.c <> invalid then tune(it.c)
        return
    else
        return
    end if
    homeRowsDraw()
end sub

sub homeHeroKey(k as String)
    bl = homeBtns()
    if k = "left" and m.hBtn > 0
        m.hBtn = m.hBtn - 1
    else if k = "right" and m.hBtn < bl.count() - 1
        m.hBtn = m.hBtn + 1
    else if k = "up"
        navFocus()
    else if k = "down"
        if m.hRowsData = invalid or m.hRowsData.count() = 0 then return
        m.hZone = "rows"
        m.hRow = 0
        homeHeroDraw()
        homeRowsDraw()
        previewStop()
        return
    else if k = "ok"
        if m.hHeroL = invalid or m.hHeroL.count() = 0 then return
        c = m.hHeroL[m.hHeroI]
        if m.hBtn = 0
            tune(c)
        else if m.hBtn = 1
            go("guide")
        else if m.hBtn = 2
            toggleFav(c.id)
            homeRowsRefresh()
        else
            d = 1
            if m.hBtn = 3 then d = -1
            m.hHeroI = m.hHeroI + d
            if m.hHeroI < 0 then m.hHeroI = m.hHeroL.count() - 1
            if m.hHeroI >= m.hHeroL.count() then m.hHeroI = 0
            homeHeroDraw()
            homeHeroPlay()
        end if
        return
    else if k = "pp"
        if m.hHeroL <> invalid and m.hHeroL.count() > 0 then tune(m.hHeroL[m.hHeroI])
        return
    else
        return
    end if
    homeBtnsDraw()
end sub

function homeBack() as Boolean
    if m.hZone = "rows"
        m.hZone = "hero"
        homeHeroDraw()
        homeRowsDraw()
        homeHeroPlay()
        return true
    end if
    return false
end function

sub homeCardOk(it as Object)
    if it.kind = "ch"
        tune(it.c)
    else if it.kind = "addfav"
        go("mine", {tab: 1})
    else if it.kind = "city"
        smartDialMenu()
    else if it.kind = "soon" or it.kind = "pre"
        if it.start <= cbNowSec()
            tune(it.c)
        else
            p = {start: it.start, end: it.end, t: it.t, sub: "", ex: {}}
            toggleReminder(it.c, p)
            homeRowsDraw()
        end if
    else if it.kind = "cw"
        vodPlay(it.ci, it.pos, invalid)
    else if it.kind = "vod"
        vodPlay(it.ci, 0, invalid)
    else if it.kind = "oxs" and homeOxOk(it)
        oxOpen("show", it.k)
    else if it.kind = "oxm" and homeOxOk(it)
        oxOpen("movie", it.j)
    else if it.kind = "dvr"
        dvrPlay(it.key)
    end if
end sub

' ---------- 4.0 personal Home ----------
' a personal card only draws when its series / movie row exists in the loaded index
function homeOxOk(it as Object) as Boolean
    if it.kind = "oxs" then return oxOkS(it.k)
    return oxOkM(it.j)
end function
sub homeOxReady()
    if m.mode = "home" then homeRowsRefresh()
end sub

function homeGreet() as String
    dt = CreateObject("roDateTime")
    dt.ToLocalTime()
    h = dt.GetHours()
    if h < 5 then return "Up late"
    if h < 12 then return "Good morning"
    if h < 17 then return "Good afternoon"
    return "Good evening"
end function

' "Good evening, <name>" with the profile's avatar (web beta.js greeting)
sub homeGreetDraw(g as Object)
    p = pfCur()
    mkShape(g, "r15", 96, 124, 66, 66, cbCol(cbStr(p.col)))
    mkEmoji(g, "av" + Int(cbNum(p.av)).toStr(), 107, 135, 44)
    mkLbl(g, homeGreet() + ", " + cbStr(p.name), 182, 120, 1200, 44, "h", 700, 34, "0xFFFFFFFF")
    mkLbl(g, "Here" + Chr(8217) + "s what" + Chr(8217) + "s on for you", 182, 164, 1200, 28, "b", 500, 20, tc("txt2"))
end sub

function homePersonalRows() as Object
    out = []
    if m.ox = invalid then return out
    lastH = ""
    if m.pd.hx.count() > 0 then lastH = cbStr(m.pd.hx[m.pd.hx.count() - 1][0])
    ck = m.pf.act + "|" + m.pd.hx.count().toStr() + "|" + lastH + "|" + oxDaySeed().toStr()
    if m.hPR <> invalid and m.hPRk = ck then return m.hPR
    out = homePersonalBuild()
    m.hPR = out
    m.hPRk = ck
    return out
end function

function homePersonalBuild() as Object
    out = []
    t = oxTaste()
    sd = oxDaySeed()
    kidsOnly = pfIsKids()
    if t.lastS >= 0
        it = []
        for each k in oxSimilar(t.lastS, 18, kidsOnly)
            if k <> invalid and not cbTrue(t.seen["s" + k.toStr()]) then it.push({kind: "oxs", k: k})
        end for
        if it.count() > 0 then out.push({t: "Because you watched " + m.ox.sh[t.lastS][0], s: "", items: it})
    end if
    tops = []
    for each g in t.top
        if tops.count() < 2 then tops.push(g)
    end for
    if tops.count() = 0
        dn = ["Comedy", "Drama"]
        if kidsOnly then dn = ["Kids", "Animation"]
        for each n in dn
            if m.ox.gi[n] <> invalid then tops.push(Int(m.ox.gi[n]))
        end for
    end if
    pn = cbStr(pfCur().name)
    j = 0
    for each g in tops
        ss = []
        ms = []
        for k = 0 to m.ox.sh.count() - 1
            if cbIdxOf(m.ox.sh[k][2], g) >= 0 and oxSOk(k, kidsOnly) and not cbTrue(t.seen["s" + k.toStr()]) then ss.push(k)
        end for
        for q = 0 to m.ox.mv.count() - 1
            if cbIdxOf(m.ox.mv[q][3], g) >= 0 and oxMOk(q, kidsOnly) and not cbTrue(t.seen["m" + q.toStr()]) then ms.push(q)
        end for
        it = []
        for each k in oxShuffle(ss, sd + j)
            if it.count() >= 10 then exit for
            it.push({kind: "oxs", k: k})
        end for
        for each q in oxShuffle(ms, sd + 7 + j)
            if it.count() >= 18 then exit for
            it.push({kind: "oxm", j: q})
        end for
        gn = m.ox.g[g]
        if t.n > 0
            lab = "Top picks for " + pn + ": " + gn
            if j > 0 then lab = "More " + gn
        else
            lab = "Picked for " + pn + ": " + gn
            if j > 0 then lab = gn + " to start with"
        end if
        if it.count() > 0 then out.push({t: lab, s: "", items: it})
        j = j + 1
    end for
    return out
end function
