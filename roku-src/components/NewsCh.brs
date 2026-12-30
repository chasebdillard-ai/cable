' Cable News (ch 40 since the 2026-12-28 renumbering, was 411; id cablenews) on Roku, like the web's cablenews.js (Dec 18 2026, Chase: "updated news in a live
' feed similar to how Cable Guide works, pulling top news articles from around the country each day").
' While Cable News plays full screen: the newscast loop plays in a 16:9 window upper left, the Cable News panel (logo, clock,
' date, what's on 40, when the headlines were updated) sits beside it, the headline board (Top Stories, National, Around
' the Country by region, Business, Sports, Weather, Entertainment; each story with newsroom, place and time ago) scrolls
' up one row every 3.4 s underneath, and a headline crawl runs along the bottom. Headlines: news.json on the site
' (built hourly by scripts/build_news.py), re-read every 10 minutes; the last good copy stays in memory.
' Cable Lite: the board steps without sliding; the crawl keeps moving (it is the content).
' Hooks (same places as Cable Guide): placeVideo + playLive + onTick call nwSync(); onTick calls nwTick();
' bugDraw / zoomApply skip while on.

function nwWant() as Boolean
    if m.slot <> "full" or m.vmode <> "live" or m.playCh = invalid then return false
    return m.playCh.id = "cablenews"
end function

sub nwSync()
    want = nwWant()
    if want and m.nwOn <> true then nwStart()
    if not want and m.nwOn = true
        nwStop()
        placeVideo(m.slot)
        return
    end if
    if want then nwPlaceVideo()
end sub

sub nwPlaceVideo()
    if m.video.width = 848 and m.video.height = 477 and m.vlayer.translation[0] = 56 then return
    m.vlayer.visible = true
    m.vlayer.scale = [1.0, 1.0]
    m.vlayer.translation = [56, 40]
    m.video.width = 848
    m.video.height = 477
    m.vblack.width = 848
    m.vblack.height = 477
    m.vblack.visible = true
    m.video.visible = true
    slateDraw()
end sub

sub nwStart()
    m.nwOn = true
    nwBuild()
    m.nwTickPrev = m.tickerHidden
    m.tickerHidden = true
    tickerSync()
    if m.nwData = invalid or m.nwAt = invalid or cbNowSec() - m.nwAt > 600 then nwLoad()
    now = cbNowSec()
    nwHeader(now)
    for i = 0 to m.nwRows.count() - 1
        nwFill(m.nwRows[i], nwNext(), now)
    end for
    nwLayoutRows()
    nwSection()
    nwCrawlBuild()
    m.nwG.visible = true
    m.nwT.control = "start"
end sub

sub nwStop()
    m.nwOn = false
    if m.nwT <> invalid then m.nwT.control = "stop"
    if m.nwAnim <> invalid then m.nwAnim.control = "stop"
    if m.nwCrA <> invalid then m.nwCrA.control = "stop"
    if m.nwG <> invalid then m.nwG.visible = false
    m.tickerHidden = m.nwTickPrev
    if m.tickerHidden = invalid then m.tickerHidden = false
    tickerSync()
end sub

sub nwBuild()
    if m.nwG <> invalid then return
    g = CreateObject("roSGNode", "Group")
    g.id = "nwG"
    m.top.insertChild(g, 1)
    m.nwG = g
    mkRect(g, 0, 0, 1920, 1080, "0x050A1EFF")
    mkRect(g, 0, 0, 1920, 540, "0x0B1538FF")
    ' silver frame + black behind the picture, LIVE badge
    mkRect(g, 48, 32, 864, 493, "0xC8CED8FF")
    mkRect(g, 56, 40, 848, 477, "0x000000FF")
    ' info panel
    mkRect(g, 940, 36, 936, 485, "0x3B5BB5FF")
    mkRect(g, 944, 40, 928, 477, "0x14245AFF")
    mkPoster(g, m.site + "logos/cablenews.png", 1183, 50, 450, 200)
    m.nwClk = mkLbl(g, "", 944, 252, 928, 92, "b", 800, 80, "0xFFFFFFFF", "center", "center")
    m.nwDate = mkLbl(g, "", 944, 340, 928, 44, "b", 700, 32, "0xC9D6FFFF", "center", "center")
    mkRect(g, 984, 392, 848, 96, "0x0A0F2AFF")
    mkRect(g, 984, 392, 8, 96, "0xD71920FF")
    m.nwOnL = mkLbl(g, "NOW ON 40", 1008, 398, 810, 32, "b", 800, 24, "0xFF6B6BFF", "left", "center")
    m.nwOnT = mkLbl(g, "", 1008, 432, 810, 48, "b", 700, 32, "0xFFFFFFFF", "left", "center")
    m.nwUp = mkLbl(g, "", 944, 488, 928, 28, "b", 600, 20, "0x8FA6E6FF", "center", "center")
    ' red header: the section on screen + count / updated
    mkRect(g, 0, 544, 1920, 4, "0xF2F4F8FF")
    mkRect(g, 0, 548, 1920, 60, "0xC41820FF")
    m.nwSec = mkLbl(g, "CABLE NEWS HEADLINES", 36, 548, 1100, 60, "b", 800, 34, "0xFFFFFFFF", "left", "center")
    m.nwCnt = mkLbl(g, "", 1140, 548, 744, 60, "b", 600, 24, "0xFFE4E4FF", "right", "center")
    ' board viewport (clipped) above the crawl
    m.nwVp = g.createChild("Group")
    m.nwVp.translation = [0, 608]
    m.nwVp.clippingRect = [0, 0, 1920, 1016 - 608]
    m.nwTrack = m.nwVp.createChild("Group")
    m.nwTrack.id = "nwTrack"
    m.nwRowH = 102
    m.nwRows = []
    for i = 0 to 5
        m.nwRows.push(nwMkRow(m.nwTrack))
    end for
    m.nwAnim = g.createChild("Animation")
    m.nwAnim.duration = 0.8
    m.nwAnim.easeFunction = "inOutQuad"
    m.nwAnim.repeat = false
    m.nwIp = m.nwAnim.createChild("Vector2DFieldInterpolator")
    m.nwIp.key = [0.0, 1.0]
    m.nwIp.keyValue = [[0, 0], [0, -m.nwRowH]]
    m.nwIp.fieldToInterp = "nwTrack.translation"
    ' crawl along the bottom
    mkRect(g, 0, 1012, 1920, 4, "0xD71920FF")
    mkRect(g, 0, 1016, 1920, 64, "0xF2F4F8FF")
    m.nwClip = g.createChild("Group")
    m.nwClip.clippingRect = [270, 1016, 1650, 64]
    m.nwRun = m.nwClip.createChild("Group")
    m.nwRun.id = "nwRun"
    mkRect(g, 0, 1016, 260, 64, "0xD71920FF")
    mkLbl(g, "HEADLINES", 0, 1016, 260, 64, "b", 800, 28, "0xFFFFFFFF", "center", "center")
    m.nwCrA = invalid
    m.nwT = CreateObject("roSGNode", "Timer")
    m.nwT.duration = 3.4
    m.nwT.repeat = true
    m.nwT.observeField("fire", "nwStep")
    m.nwK = 0
    m.nwSeq = []
    if m.nwData <> invalid then nwBuildSeq()
end sub

function nwMkRow(parent as Object) as Object
    h = m.nwRowH - 3
    g = parent.createChild("Group")
    mkRect(g, 0, 0, 1920, m.nwRowH, "0x030923FF")
    r = {g: g, e: invalid}
    r.kb = mkRect(g, 0, 0, 230, h, "0x1C3387FF")
    r.bb = mkRect(g, 233, 0, 1687, h, "0x0E1C52FF")
    r.k = mkLbl(g, "", 8, 0, 214, h, "b", 800, 24, "0xFFCF3FFF", "center", "center")
    r.h = mkLbl(g, "", 258, 4, 1630, 70, "b", 700, 28, "0xFFFFFFFF", "left", "top")
    r.h.wrap = true
    r.h.maxLines = 2
    r.m = mkLbl(g, "", 258, 72, 1630, 26, "b", 600, 21, "0x9FB6FFFF", "left", "center")
    r.big = mkLbl(g, "", 258, 0, 1630, h, "b", 800, 40, "0xFFFFFFFF", "left", "center")
    return r
end function

sub nwLayoutRows()
    for i = 0 to m.nwRows.count() - 1
        m.nwRows[i].g.translation = [0, i * m.nwRowH]
    end for
    m.nwTrack.translation = [0, 0]
end sub

' ---------- data ----------
sub nwLoad()
    if m.nwLoading = true then return
    m.nwLoading = true
    fetchJson(m.site + "news.json", "news", "nwArrived")
end sub

sub nwArrivedRun(ev as Object)
    t = takeTask(ev)
    m.nwLoading = false
    m.nwAt = cbNowSec()
    if t = invalid then return
    if t.error <> "" or t.obj = invalid
        if m.nwData <> invalid then m.nwAt = cbNowSec() - 540
        return
    end if
    j = t.obj
    if j.cats = invalid or j.cats.count() = 0 then return
    same = (m.nwData <> invalid and m.nwData.updated = j.updated)
    m.nwData = j
    if same then return
    nwBuildSeq()
    if m.nwOn = true
        nwHeader(cbNowSec())
        nwCrawlBuild()
        if m.nwRows[0].e = invalid
            now = cbNowSec()
            for i = 0 to m.nwRows.count() - 1
                nwFill(m.nwRows[i], nwNext(), now)
            end for
            nwSection()
        end if
    end if
end sub

' Roku fonts: keep headlines to plain ASCII punctuation
function nwAscii(s as Dynamic) as String
    if s = invalid then return ""
    s = s.toStr()
    s = s.Replace(Chr(8216), "'").Replace(Chr(8217), "'").Replace(Chr(8220), Chr(34)).Replace(Chr(8221), Chr(34))
    s = s.Replace(Chr(8211), "-").Replace(Chr(8212), " - ").Replace(Chr(8230), "...").Replace(Chr(160), " ")
    return s
end function

sub nwBuildSeq()
    m.nwSeq = []
    short = {top: "TOP", nat: "U.S.", biz: "BUSINESS", sports: "SPORTS", wx: "WEATHER", ent: "SHOWBIZ"}
    for each c in m.nwData.cats
        lastRg = "~"
        if c.id <> "loc" then m.nwSeq.push({hd: UCase(nwAscii(c.name)), sec: UCase(nwAscii(c.name)), sub: c.items.count().toStr() + " stories"})
        for each it in c.items
            sec = UCase(nwAscii(c.name))
            k = short[c.id]
            if c.id = "loc"
                rg = cbStr(it.rg)
                if rg <> "" then sec = sec + "  -  " + UCase(rg)
                k = UCase(rg)
                if k = "" then k = "U.S."
                if rg <> lastRg
                    lastRg = rg
                    m.nwSeq.push({hd: "AROUND THE COUNTRY", sec: sec, sub: rg})
                end if
            end if
            if k = invalid then k = UCase(nwAscii(c.name))
            m.nwSeq.push({it: it, sec: sec, k: k})
        end for
    end for
    if m.nwK = invalid or m.nwK >= m.nwSeq.count() then m.nwK = 0
end sub

function nwNext() as Dynamic
    n = m.nwSeq.count()
    if n = 0 then return invalid
    e = m.nwSeq[m.nwK mod n]
    m.nwK = (m.nwK + 1) mod n
    return e
end function

function nwAgo(t as Dynamic, now as Double) as String
    if t = invalid or t = 0 then return ""
    s = now - t
    if s < 0 then s = 0
    if s < 90 then return "just now"
    if s < 3600 then return Int(s / 60 + 0.5).toStr() + "m ago"
    if s < 86400 then return Int(s / 3600 + 0.5).toStr() + "h ago"
    if s < 172800 then return "yesterday"
    return Int(s / 86400).toStr() + "d ago"
end function

sub nwFill(r as Object, e as Dynamic, now as Double)
    r.e = e
    if e = invalid
        r.g.visible = false
        return
    end if
    r.g.visible = true
    if e.hd <> invalid
        r.kb.color = "0x7D0D13FF"
        r.bb.color = "0xA5121AFF"
        r.k.text = "CABLE NEWS"
        r.k.color = "0xFFFFFFFF"
        r.big.text = e.hd + "   " + nwAscii(e.sub)
        r.h.text = ""
        r.m.text = ""
        return
    end if
    r.kb.color = "0x1C3387FF"
    r.bb.color = "0x0E1C52FF"
    r.k.color = "0xFFCF3FFF"
    r.k.text = e.k
    r.big.text = ""
    it = e.it
    r.h.text = nwAscii(it.h)
    loc = cbStr(it.loc)
    if loc = "" then loc = "U.S."
    meta = nwAscii(it.s) + "   " + Chr(8226) + "   " + loc
    ag = nwAgo(it.t, now)
    if ag <> "" then meta = meta + "   " + Chr(8226) + "   " + ag
    r.m.text = meta
end sub

sub nwSection()
    e = invalid
    if m.nwRows.count() > 0 then e = m.nwRows[0].e
    if e <> invalid and e.sec <> invalid then m.nwSec.text = e.sec else m.nwSec.text = "CABLE NEWS HEADLINES"
end sub

' every 3.4 s: the top row goes to the bottom with the next story, then the board slides up one row
sub nwStepRun()
    if m.nwOn <> true then return
    if m.nwSeq.count() = 0 then return
    now = cbNowSec()
    r = m.nwRows.Shift()
    m.nwRows.push(r)
    nwFill(r, nwNext(), now)
    nwLayoutRows()
    if liteOn()
        m.nwTrack.translation = [0, -m.nwRowH]
    else
        m.nwAnim.control = "start"
    end if
    e = m.nwRows[1].e
    if e <> invalid and e.sec <> invalid then m.nwSec.text = e.sec
end sub

sub nwHeader(now as Double)
    m.nwClk.text = cbC(now)
    e = cbEt(now)
    m.nwDate.text = cgDayFull(e.dow) + ", " + cgMon(e.mo) + " " + e.day.toStr()
    me = chById("cablenews")
    if me <> invalid
        m.nwOnL.text = "NOW ON " + me.n
        p = chProg(me, now)
        if p <> invalid then m.nwOnT.text = progTitle(p) else m.nwOnT.text = me.name
    end if
    if m.nwData <> invalid
        m.nwUp.text = "Headlines updated " + cbC(m.nwData.updated)
        n = 0
        if m.nwData.sources <> invalid then n = m.nwData.sources.count()
        m.nwCnt.text = cbStr(m.nwData["count"]) + " stories from " + n.toStr() + " newsrooms  -  updated " + nwAgo(m.nwData.updated, now)
    else
        m.nwUp.text = "Headlines loading..."
        m.nwCnt.text = ""
    end if
end sub

' crawl: Top Stories + a few from every section, right to left, repeating
sub nwCrawlBuild()
    if m.nwRun = invalid then return
    if m.nwCrA <> invalid then m.nwCrA.control = "stop"
    m.nwRun.removeChildrenIndex(m.nwRun.getChildCount(), 0)
    items = []
    if m.nwData <> invalid
        for each c in m.nwData.cats
            n = 2
            if c.id = "top" then n = 8
            if c.id = "loc" then n = 6
            k = 0
            for each it in c.items
                if k >= n then exit for
                items.push(it)
                k = k + 1
            end for
        end for
    end if
    x = 0
    if items.count() = 0
        s = "Cable News - headlines from newsrooms across the country, updated every hour."
        tw = textW(s, "b", 700, 28)
        mkLbl(m.nwRun, s, 0, 1016, tw + 8, 64, "b", 700, 28, "0x0B1538FF", "left", "center")
        x = tw + 60
    end if
    for each it in items
        tag = cbStr(it.loc)
        if tag = "" or tag = "U.S." then tag = nwAscii(it.s)
        tag = UCase(tag)
        bw = textW(tag, "b", 800, 24) + 12
        mkLbl(m.nwRun, tag, x, 1016, bw, 64, "b", 800, 24, "0xD71920FF", "left", "center")
        h = nwAscii(it.h)
        tw = textW(h, "b", 700, 28)
        mkLbl(m.nwRun, h, x + bw + 6, 1016, tw + 6, 64, "b", 700, 28, "0x0B1538FF", "left", "center")
        x = x + bw + 6 + tw + 70
    end for
    m.nwRunW = x
    if m.nwCrA = invalid
        an = m.nwG.createChild("Animation")
        an.repeat = true
        an.easeFunction = "linear"
        ip = an.createChild("Vector2DFieldInterpolator")
        ip.key = [0.0, 1.0]
        ip.fieldToInterp = "nwRun.translation"
        m.nwCrA = an
        m.nwCrI = ip
    end if
    m.nwCrA.duration = (x + 1650) / 110
    m.nwCrI.keyValue = [[1920.0, 0.0], [270.0 - x, 0.0]]
    if m.nwOn = true then m.nwCrA.control = "start"
end sub

' MainScene.onTick (every 5 s): clock, re-read news.json every 10 minutes, refresh "time ago" once a minute
sub nwTick(now as Double)
    if m.nwOn <> true then return
    nwHeader(now)
    if m.nwAt = invalid or now - m.nwAt > 600 then nwLoad()
    mn = Int(now / 60)
    if m.nwMin <> mn
        m.nwMin = mn
        for each r in m.nwRows
            if r.e <> invalid and r.e.hd = invalid then nwFill(r, r.e, now)
        end for
    end if
end sub
