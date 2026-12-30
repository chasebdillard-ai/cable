' Cable Guide (ch 33 since the 2026-12-28 renumbering, was 404; id cableguide) on Roku, like the web's cableguide.js (Dec 17 2026, Chase: "Scrolling guide should be
' on every single device with a small video window of the doc"). While Cable Guide plays full screen, the picture shrinks to a
' 16:9 window in the upper left, a Cable Guide panel (logo, clock, date, what's on) sits beside it, and a live listings
' grid of every channel (number + logo, NOW with its time slot, NEXT) scrolls up one row every 2.6 s underneath.
' NOW/NEXT come from the same per-channel feeds the Roku guide uses (chProg / cbProgNext), so the unlisted ad break on
' 401-408 is never a row. Rows are a fixed pool of 8 recycled groups; the scroll is one Vector2D animation per row.
' Hooks: placeVideo + playLive + onTick call cgSync(); bugDraw / zoomApply skip while on; chArrived calls cgOnFeed().

function cgWant() as Boolean
    if m.slot <> "full" or m.vmode <> "live" or m.playCh = invalid then return false
    return m.playCh.id = "cableguide"
end function

sub cgSync()
    want = cgWant()
    if want and m.cgOn <> true then cgStart()
    if not want and m.cgOn = true
        cgStop()
        placeVideo(m.slot)
        return
    end if
    if want then cgPlaceVideo()
end sub

' the picture's window (inside a gold frame), left of the info panel
sub cgPlaceVideo()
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

function cgLineup() as Object
    out = []
    for each c in lineup("all")
        ok = (c.id <> "cableguide" and c.k <> "web" and c.k <> "radio" and Left(c.id, 9) <> "mychannel")
        if ok and c.lock and not perksOn() then ok = false
        if ok then out.push(c)
    end for
    return out
end function

sub cgStart()
    m.cgOn = true
    m.cgChs = cgLineup()
    if m.cgK = invalid then m.cgK = 0
    if m.cgChs.count() > 0 then m.cgK = m.cgK mod m.cgChs.count() else m.cgK = 0
    cgBuild()
    now = cbNowSec()
    cgHeader(now)
    for i = 0 to m.cgRows.count() - 1
        cgFill(m.cgRows[i], cgNextCh(), now)
    end for
    cgLayoutRows()
    m.cgG.visible = true
    m.cgT.control = "start"
end sub

sub cgStop()
    m.cgOn = false
    if m.cgT <> invalid then m.cgT.control = "stop"
    if m.cgAnim <> invalid then m.cgAnim.control = "stop"
    if m.cgG <> invalid then m.cgG.visible = false
end sub

sub cgBuild()
    if m.cgG <> invalid
        cgViewport()
        return
    end if
    g = CreateObject("roSGNode", "Group")
    g.id = "cgG"
    m.top.insertChild(g, 1)
    m.cgG = g
    mkRect(g, 0, 0, 1920, 1080, "0x061A55FF")
    mkRect(g, 0, 0, 1920, 540, "0x0A2670FF")
    ' gold frame + black behind the picture
    mkRect(g, 48, 32, 864, 493, "0xFFD43BFF")
    mkRect(g, 56, 40, 848, 477, "0x000000FF")
    ' info panel
    mkRect(g, 940, 36, 936, 485, "0x5B84E8FF")
    mkRect(g, 944, 40, 928, 477, "0x173A9CFF")
    mkPoster(g, m.site + "logos/cableguide-w.png", 1198, 52, 420, 140)
    m.cgClk = mkLbl(g, "", 944, 196, 928, 112, "b", 800, 96, "0xFFD43BFF", "center", "center")
    m.cgDate = mkLbl(g, "", 944, 304, 928, 52, "b", 700, 38, "0xCFE0FFFF", "center", "center")
    mkRect(g, 984, 372, 848, 124, "0x0A1E5AFF")
    m.cgOnL = mkLbl(g, "NOW ON 33", 984, 384, 848, 36, "b", 800, 28, "0x7FE0FFFF", "center", "center")
    m.cgOnT = mkLbl(g, "", 1000, 424, 816, 56, "b", 700, 38, "0xFFFFFFFF", "center", "center")
    ' red header with the half-hour slots
    mkRect(g, 0, 544, 1920, 4, "0xFFD43BFF")
    mkRect(g, 0, 548, 1920, 60, "0xC81B24FF")
    mkLbl(g, "WHAT'S ON CABLE", 36, 548, 900, 60, "b", 800, 34, "0xFFFFFFFF", "left", "center")
    mkRect(g, 1560, 558, 160, 40, "0x8A0E15FF")
    mkRect(g, 1736, 558, 160, 40, "0x8A0E15FF")
    m.cgS1 = mkLbl(g, "", 1560, 558, 160, 40, "b", 700, 28, "0xFFFFFFFF", "center", "center")
    m.cgS2 = mkLbl(g, "", 1736, 558, 160, 40, "b", 700, 28, "0xFFFFFFFF", "center", "center")
    ' listing viewport (clipped), track that slides up, rows inside it
    m.cgVp = g.createChild("Group")
    m.cgVp.translation = [0, 608]
    m.cgTrack = m.cgVp.createChild("Group")
    m.cgTrack.id = "cgTrack"
    m.cgRowH = 78
    m.cgRows = []
    for i = 0 to 7
        m.cgRows.push(cgMkRow(m.cgTrack))
    end for
    cgViewport()
    m.cgAnim = g.createChild("Animation")
    m.cgAnim.duration = 2.5
    m.cgAnim.easeFunction = "linear"
    m.cgAnim.repeat = false
    m.cgIp = m.cgAnim.createChild("Vector2DFieldInterpolator")
    m.cgIp.key = [0.0, 1.0]
    m.cgIp.keyValue = [[0, 0], [0, -m.cgRowH]]
    m.cgIp.fieldToInterp = "cgTrack.translation"
    m.cgT = CreateObject("roSGNode", "Timer")
    m.cgT.duration = 2.6
    m.cgT.repeat = true
    m.cgT.observeField("fire", "cgStep")
end sub

' clip to the area under the header; stop above the BottomLine ticker when it is showing
sub cgViewport()
    bottom = 1080
    if m.ticker <> invalid and m.ticker.visible then bottom = 1027
    m.cgVp.clippingRect = [0, 0, 1920, bottom - 608]
end sub

function cgMkRow(parent as Object) as Object
    h = m.cgRowH - 3
    g = parent.createChild("Group")
    mkRect(g, 0, 0, 1920, m.cgRowH, "0x031036FF")
    mkRect(g, 0, 0, 420, h, "0x2A4FB8FF")
    mkRect(g, 423, 0, 917, h, "0x123A9EFF")
    mkRect(g, 1343, 0, 577, h, "0x0E2F86FF")
    r = {g: g, c: invalid}
    r.num = mkLbl(g, "", 16, 0, 96, h, "b", 800, 36, "0xFFD43BFF", "left", "center")
    r.logo = mkPoster(g, "", 112, 9, 280, h - 18)
    r.call = mkLbl(g, "", 112, 0, 296, h, "b", 800, 28, "0xFFFFFFFF", "left", "center")
    r.nt = mkLbl(g, "", 443, 4, 877, 42, "b", 700, 32, "0xFFFFFFFF", "left", "center")
    r.nl = mkLbl(g, "NOW", 443, 44, 80, 28, "b", 800, 23, "0xFFD43BFF", "left", "center")
    r.ns = mkLbl(g, "", 513, 44, 800, 28, "b", 600, 23, "0x9FC0FFFF", "left", "center")
    r.xt = mkLbl(g, "", 1363, 4, 537, 42, "b", 700, 32, "0xFFFFFFFF", "left", "center")
    r.xl = mkLbl(g, "NEXT", 1363, 44, 90, 28, "b", 800, 23, "0x7FE0FFFF", "left", "center")
    r.xs = mkLbl(g, "", 1445, 44, 455, 28, "b", 600, 23, "0x9FC0FFFF", "left", "center")
    return r
end function

sub cgLayoutRows()
    for i = 0 to m.cgRows.count() - 1
        m.cgRows[i].g.translation = [0, i * m.cgRowH]
    end for
    m.cgTrack.translation = [0, 0]
end sub

function cgNextCh() as Dynamic
    n = m.cgChs.count()
    if n = 0 then return invalid
    c = m.cgChs[m.cgK mod n]
    m.cgK = (m.cgK + 1) mod n
    ' fetch the feeds of the next few channels before their rows come up
    for k = 0 to 2
        nc = m.cgChs[(m.cgK + k) mod n]
        if nc.k <> "web" and chGet(nc.id) = invalid then chLoad(nc.id)
    end for
    return c
end function

sub cgFill(r as Object, c as Dynamic, t as Double)
    r.c = c
    if c = invalid
        r.g.visible = false
        return
    end if
    r.g.visible = true
    r.num.text = c.n
    if c.logo <> ""
        if r.logo.uri <> c.logo then r.logo.uri = c.logo
        r.call.text = ""
    else
        r.logo.uri = ""
        r.call.text = c.call
    end if
    p = chProg(c, t)
    if p = invalid
        r.nt.text = tagSub(c)
        r.ns.text = ""
        r.xt.text = ""
        r.xs.text = ""
        r.xl.text = ""
        return
    end if
    r.xl.text = "NEXT"
    generic = (p.fill = true or p.t = "" or p.t = c.name)
    if generic and p.live = true
        r.nt.text = tagSub(c)
        if r.nt.text = "" then r.nt.text = c.name
        r.ns.text = "LIVE"
        r.xt.text = "Continues live"
        r.xs.text = ""
        r.xl.text = ""
        return
    end if
    r.nt.text = progTitle(p)
    r.ns.text = progTime(p)
    nx = cbProgNext(chGetAny(c.id), p, c)
    if nx <> invalid and nx.t <> ""
        r.xt.text = progTitle(nx)
        r.xs.text = cbS(nx.start)
    else
        r.xt.text = c.name
        r.xs.text = cbS(p.end)
    end if
end sub

' every 2.6 s: the row that scrolled off the top goes to the bottom with the next channel, then slide one row up
sub cgStepRun()
    if m.cgOn <> true then return
    now = cbNowSec()
    r = m.cgRows.Shift()
    m.cgRows.push(r)
    cgFill(r, cgNextCh(), now)
    cgLayoutRows()
    if liteOn()
        m.cgTrack.translation = [0, -m.cgRowH]
    else
        m.cgAnim.control = "start"
    end if
end sub

sub cgHeader(now as Double)
    m.cgClk.text = cbC(now)
    e = cbEt(now)
    m.cgDate.text = cgDayFull(e.dow) + ", " + cgMon(e.mo) + " " + e.day.toStr()
    s = Int(now / 1800) * 1800
    m.cgS1.text = cbS(s)
    m.cgS2.text = cbS(s + 1800)
    me = chById("cableguide")
    if me <> invalid
        m.cgOnL.text = "NOW ON " + me.n
        p = chProg(me, now)
        if p <> invalid then m.cgOnT.text = progTitle(p) else m.cgOnT.text = me.name
    end if
end sub

function cgMon(mo as Integer) as String
    a = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    if mo >= 1 and mo <= 12 then return a[mo - 1]
    return ""
end function

' MainScene.onTick (every 5 s): clock, ticker clip, and once a minute the rows on screen get fresh NOW/NEXT
sub cgTick(now as Double)
    if m.cgOn <> true then return
    cgHeader(now)
    cgViewport()
    mn = Int(now / 60)
    if m.cgMin <> mn
        m.cgMin = mn
        for each r in m.cgRows
            if r.c <> invalid then cgFill(r, r.c, now)
        end for
    end if
end sub

' Data.chArrived: a feed came in; refresh the rows showing that channel (and the Cable Guide panel)
sub cgOnFeed(id as String)
    if m.cgOn <> true then return
    now = cbNowSec()
    for each r in m.cgRows
        if r.c <> invalid and r.c.id = id then cgFill(r, r.c, now)
    end for
    if id = "cableguide" then cgHeader(now)
end sub

function cgDayFull(dow as Integer) as String
    a = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
    if dow >= 0 and dow <= 6 then return a[dow]
    return ""
end function
