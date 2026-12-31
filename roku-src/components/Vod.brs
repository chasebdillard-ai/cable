' Cable Roku 3.0 On Demand / DVR player (web cbVod): full-screen picture, the bottom bar with title, progress and
' times, pause, 10 s / 30 s skips, resume points (Continue Watching), the next episode, YouTube hand-off.
' On Demand playback is free for everyone (Dec 20 2026; was Perks-only Dec 14-20). DVR playback stays a Cable Perks feature.

' ctx: optional list of catalog indexes to continue through (a season, a menu)
sub vodPlay(ci as Integer, rpos as Double, ctx as Dynamic, hk = invalid as Dynamic, hr = -1 as Integer)
    m.vodPend = {ci: ci, pos: rpos, ctx: ctx, hk: hk, hr: hr}
    o = itemObj(ci)
    if o = invalid
        toast("Loading" + Chr(8230))
        itemNeed(ci, "vodItemReady")
        return
    end if
    vodStart(o)
end sub

sub vodItemReady(ci as Integer)
    if m.vodPend = invalid or m.vodPend.ci <> ci then return
    o = itemObj(ci)
    if o <> invalid then vodStart(o)
end sub

sub vodStart(o as Object)
    pd = m.vodPend
    if pfIsKids() and o.kid = 0
        toast("Not available in Kids profiles")
        return
    end if
    if o.dead = 1
        toast("This program isn" + Chr(8217) + "t available right now")
        return
    end if
    kind = cbKindOf(o.id)
    t = o.t
    if o.sh >= 0 and showName(o.sh) <> "" then t = showName(o.sh) + ": " + o.t
    if kind = "yt"
        launchYouTube(o.id)
        wrappedAdd("", t, 0)
        return
    end if
    m.vodItem = {t: t, ci: o.i, src: o.id, kind: kind, so: 0, dur: o.d, sub: vodSubOf(o), art: o.art, ctx: pd.ctx, sh: o.sh, hk: pd.hk, hr: pd.hr}
    m.vodItem.vw = vodVwOf(o)
    if pd.hk <> invalid and pd.hk = "m" then upNextFranLoad()
    ' 4.0: this profile's watch history feeds Because you watched / top-genre rows
    hk = ""
    hr = -1
    if pd.hk <> invalid
        hk = pd.hk
        hr = pd.hr
    end if
    histAdd(o.i, hk, hr, o.sh)
    vodGo(pd.pos)
end sub

' 2026-12-31 show viewership (ViewersTask): series / title / season / episode of a catalog item, After Dark only as "After Dark"
function vodVwOf(o as Object) as String
    if Right(cbStr(o.id), 3) = "#ad" then return FormatJson({s: "After Dark", t: "After Dark", se: 0, ep: 0, y: "other", a: 1})
    sn = ""
    if o.sh >= 0 then sn = showName(o.sh)
    y = "other"
    if o.ty = "M"
        y = "movie"
        sn = ""
    else if sn <> ""
        y = "episode"
    end if
    s = sn
    if s = "" then s = cbStr(o.t)
    se = 0
    ep = 0
    if y = "episode"
        se = Int(cbNum(o.s))
        ep = Int(cbNum(o.e))
    end if
    return FormatJson({s: s, t: cbStr(o.t), se: se, ep: ep, y: y, a: 0})
end function

function vodSubOf(o as Object) as String
    a = []
    if o.s > 0
        se = "S" + o.s.toStr()
        if o.e > 0 then se = se + " E" + o.e.toStr()
        a.push(se)
    end if
    if o.ty <> "" then a.push(cbTypeName(o.ty))
    if o.yr > 0 then a.push(o.yr.toStr())
    if o.d > 0 then a.push(cbD(o.d))
    if o.src >= 0 then a.push(netName(o.src))
    return dotJoin(a)
end function

' a DVR recording or a Catch Up item: {t, sub, src, kind, so, dur}
sub vodPlayRaw(it as Object, rpos as Double)
    if not perksOn()
        perksNag("Record / DVR playback")
        return
    end if
    if it.kind = "yt"
        launchYouTube(it.src)
        return
    end if
    if it.vw = invalid then it.vw = FormatJson({s: cbStr(it.t), t: cbStr(it.t), se: 0, ep: 0, y: "dvr", a: 0})
    m.vodItem = it
    vodGo(rpos)
end sub

sub vodGo(rpos as Double)
    if m.mode = "tv" then liveHideOverlays()
    if m.bTimer <> invalid then m.bTimer.control = "stop"
    m.vmode = "vod"
    m.vodPaused = false
    m.vodRetries = 0
    m.vodEarly = 0
    m.vodLastPos = 0
    m.vodSaveN = 0
    if m.stallT = invalid
        m.playCh = invalid
        playLiveTimersInit()
    end if
    go("vod")
    liveSlate("", invalid)
    playUrl(m.vodItem.src, m.vodItem.kind, rpos + cbNum(m.vodItem.so), false, m.vodItem.t)
    vodOsd(true)
end sub

' timers Live.brs makes on first tune; On Demand can be the first thing played
sub playLiveTimersInit()
    m.bTimer = CreateObject("roSGNode", "Timer")
    m.bTimer.observeField("fire", "onLiveBoundary")
    m.stallT = CreateObject("roSGNode", "Timer")
    m.stallT.duration = 25
    m.stallT.observeField("fire", "onLiveStall")
    m.retryT = CreateObject("roSGNode", "Timer")
    m.retryT.observeField("fire", "onLiveRetry")
    m.hlsIdx = 0
    m.liveRetries = 0
end sub

sub vodShow()
    placeVideo("full")
    tickerSync()
end sub

sub vodLeave()
    vodSave()
    cwSoon()
    m.video.control = "stop"
    if m.vodG <> invalid then m.vodG.visible = false
    m.vmode = ""
end sub

sub vodSave()
    it = m.vodItem
    if it = invalid or it.ci = invalid then return
    rpos = m.video.position - cbNum(it.so)
    d = it.dur
    if d <= 0 then d = m.video.duration
    k = Int(it.ci).toStr()
    if rpos > 30 and (d <= 0 or rpos < d - 60)
        m.pd.cw[k] = [Int(rpos), Int(d), Int(cbNowSec()), it.t, cbStr(it.src)]
    else if rpos >= d - 60 and d > 0
        if m.pd.cw[k] <> invalid then cwDel(k)
    end if
    pdSave()
end sub

sub vodPos()
    if m.video.position > 0 then m.vodLastPos = m.video.position
    m.vodSaveN = m.vodSaveN + 1
    if m.vodSaveN mod 15 = 0 then vodSave()
    if m.vodG <> invalid and m.vodG.visible then vodOsdDraw()
    if m.vodItem <> invalid then ptsVodPos(m.video.position - cbNum(m.vodItem.so), m.video.duration) ' Cable Points: start + 90% (Points.brs)
end sub

sub vodTick(now as Double)
    if m.vodPaused then return
end sub

sub vodOsd(show as Boolean)
    if m.vodG = invalid
        m.vodG = m.ovl.createChild("Group")
        m.vodT = CreateObject("roSGNode", "Timer")
        m.vodT.duration = 5
        m.vodT.observeField("fire", "vodOsdHide")
    end if
    m.vodG.visible = true
    vodOsdDraw()
    m.vodT.control = "stop"
    if not m.vodPaused then m.vodT.control = "start"
end sub

sub vodOsdHideRun()
    if m.vodPaused then return
    if m.vodG <> invalid then m.vodG.visible = false
end sub

sub vodOsdDraw()
    g = m.vodG
    clearKids(g)
    it = m.vodItem
    if it = invalid then return
    mkSurf(g, "panel", 96, 820, 1728, 170)
    if it.art <> invalid and it.art <> "" then mkPoster(g, it.art, 128, 845, 210, 118, "scaleToFill")
    x = 128
    if it.art <> invalid and it.art <> "" then x = 364
    mkLbl(g, it.t, x, 845, 1440 - x, 40, "b", 700, 32, tc("txt"))
    mkLbl(g, cbStr(it.sub), x, 890, 1400 - x, 28, "b", 400, 21, tc("txt2"))
    rpos = m.video.position - cbNum(it.so)
    d = m.video.duration
    if it.dur <> invalid and it.dur > 0 then d = it.dur
    if rpos < 0 then rpos = 0
    pct = 0
    if d > 0 then pct = rpos / d
    mkBar(g, x, 932, 1500 - x, 6, pct)
    st = Chr(9654)
    if m.vodPaused then st = Chr(9208)
    mkLbl(g, st + "  " + cbL(rpos) + " / " + cbL(d), 1520, 918, 280, 30, "b", 600, 21, tc("txt"), "right")
    mkLbl(g, Chr(9664) + Chr(9664) + " 10s    OK pause    " + Chr(9654) + Chr(9654) + " 30s    Back to leave", x, 948, 1300, 26, "b", 400, 17, tc("mut"))
end sub

sub vodKey(k as String)
    if k = "ok" or k = "pp"
        if m.vodPaused
            m.video.control = "resume"
            m.vodPaused = false
        else
            m.video.control = "pause"
            m.vodPaused = true
            vodSave()
        end if
        vodOsd(true)
    else if k = "left" or k = "rw" or k = "last"
        vodSeek(-10)
    else if k = "right" or k = "ff"
        vodSeek(30)
    else if k = "up" or k = "info" or k = "down"
        vodOsd(true)
    else if k = "menu"
        ccToggle()
    else if k = "back"
        vodSave()
        goBack()
    end if
end sub

sub vodSeek(sec as Integer)
    p = m.video.position + sec
    if p < 0 then p = 0
    d = m.video.duration
    if d > 0 and p > d - 3 then p = d - 3
    m.video.seek = p
    vodOsd(true)
end sub

sub vodFinished()
    it = m.vodItem
    ' 2026-12-30: the HLS player can report "finished" long before the end when a segment read fails (Corey Feldman vs. The
    ' World dropped to On Demand at 6:31 of 97 min). Not near the end -> pick up where it stopped (3 times per title), keep resume.
    if it <> invalid
        d = cbNum(it.dur)
        if d <= 0 then d = m.video.duration
        p = m.vodLastPos
        if m.vodEarly = invalid then m.vodEarly = 0
        if d > 0 and p > 5 and p < d - 90 and m.vodEarly < 3
            m.vodEarly = m.vodEarly + 1
            toast("Reconnecting" + Chr(8230))
            playUrl(it.src, it.kind, p - 2, false, it.t)
            return
        end if
    end if
    if it <> invalid and it.ci <> invalid and m.pd.cw[Int(it.ci).toStr()] <> invalid then cwDel(Int(it.ci).toStr())
    pdSave()
    ' 5.0: Up next overlay (UpNext.brs): next episode across seasons / next film of a franchise with a 30 s countdown,
    ' plus one suggestion; nothing to offer = back as before
    if upNextOpen(it) then return
    goBack()
end sub

sub vodFailed()
    m.vodRetries = m.vodRetries + 1
    if m.vodRetries <= 2
        toast("Reconnecting" + Chr(8230))
        rpos = m.video.position
        playUrl(m.vodItem.src, m.vodItem.kind, rpos, false, m.vodItem.t)
        return
    end if
    modalChoose("Technical difficulties", "This program isn" + Chr(8217) + "t playing right now. You can try again or go back.", ["Try again", "Back"], "vodFail")
end sub

sub vodModalDone(action as String, choice as Integer)
    if action <> "vodFail" then return
    if choice = 0
        m.vodRetries = 0
        playUrl(m.vodItem.src, m.vodItem.kind, m.video.position, false, m.vodItem.t)
    else
        goBack()
    end if
end sub
