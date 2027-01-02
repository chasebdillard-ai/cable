' Cable Roku 3.0 Live TV (web #tv): the one picture, tuning slate, channel banner, corner bug, number entry,
' the OK remote panel, the left Channels list, Technical difficulties + retry, YouTube hand-off,
' Pause & Rewind Live / Start Over / Catch Up (Cable Perks) as a time shift behind the live schedule.

' ---------- tuning ----------
sub tuneStart()
    c = invalid
    if m.pd.lastch <> invalid and m.pd.lastch.id <> invalid then c = chById(cbStr(m.pd.lastch.id))
    if c = invalid
        l = lineup(m.pset.guidef)
        if l.count() > 0 then c = l[0]
    end if
    if c = invalid
        toast("Channels are still loading" + Chr(8230))
        return
    end if
    tune(c)
end sub

' tune a channel full screen. opt.ts: seconds behind live (Start Over / Catch Up)
sub tune(c as Object, opt = invalid as Dynamic)
    if c = invalid then return
    if not parentalOk(c, "tune", c.id) then return
    if m.playCh <> invalid and m.playCh.id <> c.id then m.prevCh = m.playCh
    ts = 0
    if opt <> invalid and opt.ts <> invalid then ts = opt.ts
    same = (m.playCh <> invalid and m.playCh.id = c.id and m.vmode = "live" and ts = 0 and m.tsOff = 0 and m.video.state = "playing")
    m.playCh = c
    m.pd.lastch = {id: c.id}
    addRecent(c.id)
    pdSave()
    m.vmode = "live"
    if m.mode <> "tv" then go("tv")
    if not same
        m.tsOff = ts
        m.paused = false
        playLive()
    end if
    liveBanner(true)
    featuresTuned(c)
end sub

' play the channel in a browse screen's preview box (Home hero, guide, On Demand)
sub previewPlay(c as Object, slot as String)
    if c = invalid then return
    placeVideo(slot)
    if m.playCh <> invalid and m.playCh.id = c.id and m.vmode = "live" and (m.video.state = "playing" or m.video.state = "buffering") and m.tsOff = 0 then return
    if c.lock and not perksOn()
        m.playCh = c
        m.vmode = "live"
        m.video.control = "stop"
        liveSlate("lock", c)
        return
    end if
    if cbTrue(c.adult) and (not adOn() or not cbTrue(m.devset.a18))
        m.video.control = "stop"
        m.playCh = c
        liveSlate("a18", c)
        return
    end if
    if isMature(c) and cbTrue(m.devset.pc) and not cbTrue(m.pcOk[c.id])
        m.video.control = "stop"
        m.playCh = c
        liveSlate("pc", c)
        return
    end if
    m.playCh = c
    m.vmode = "live"
    m.tsOff = 0
    m.paused = false
    playLive()
end sub

sub previewStop()
    m.video.control = "stop"
    placeVideo("none")
end sub

' what the picture should show right now on m.playCh
sub playLive()
    c = m.playCh
    if c = invalid then return
    cgSync()
    nwSync()
    m.liveRetries = 0
    m.liveAd = false
    m.liveEnd = 0
    if m.bTimer = invalid
        m.bTimer = CreateObject("roSGNode", "Timer")
        m.bTimer.observeField("fire", "onLiveBoundary")
        m.stallT = CreateObject("roSGNode", "Timer")
        m.stallT.duration = 25
        m.stallT.observeField("fire", "onLiveStall")
        m.retryT = CreateObject("roSGNode", "Timer")
        m.retryT.observeField("fire", "onLiveRetry")
        m.hlsIdx = 0
    end if
    m.bTimer.control = "stop"
    m.retryT.control = "stop"
    if c.lock and not perksOn()
        m.video.control = "stop"
        liveSlate("lock", c)
        return
    end if
    if c.k = "web"
        m.video.control = "stop"
        liveSlate("web", c)
        return
    end if
    j = chGetAny(c.id)
    if j = invalid
        m.video.control = "stop"
        liveSlate("tuning", c)
        m.liveWait = c.id
        chLoad(c.id, true)
        return
    end if
    m.liveWait = ""
    now = cbNowSec()
    t = now - m.tsOff
    if type(j.hls) = "roArray" and j.hls.count() > 0 and type(j.loop) <> "roAssociativeArray" and (type(j.ov) <> "roArray" or cbProgAt(j, t, c) = invalid or cbProgAt(j, t, c).live = true)
        if m.hlsIdx >= j.hls.count() then m.hlsIdx = 0
        m.tsOff = 0
        m.liveP = cbProgAt(j, now, c)
        liveSlate("tuning", c)
        playUrl(cbStr(j.hls[m.hlsIdx]), "hls", 0, true, c.name)
        if m.liveP <> invalid then armBoundary(m.liveP.end - now)
        return
    end if
    p = cbProgAt(j, t, c)
    m.liveP = p
    if p = invalid
        m.video.control = "stop"
        liveSlate("off", c)
        armBoundary(600)
        return
    end if
    m.liveAd = false
    m.liveEnd = p.end
    ' unlisted ad between programs (feed "ad"): plays from p.pe to p.end; a failed ad shows the Up Next slate
    adS = cbAdSecs(j)
    pe = 0
    if p.pe <> invalid then pe = cbNum(p.pe)
    if adS > 0 and pe > 0 and pe < p.end and (p.kind = "mp4" or p.kind = "hls" or p.kind = "yt")
        if t >= pe - 0.5
            ' the break's ads in order (pool pick / Roseanne seq); a file that ends a little early hands to the next ad
            aL = cbAdList(j, p.ak)
            aT = 0
            for each x in aL
                aT = aT + cbNum(x[1])
            end for
            if aT <= 0 then aT = adS
            aj = 0
            a0 = pe
            while aj < aL.count() - 1 and t >= a0 + cbNum(aL[aj][1]) - 1.0
                a0 = a0 + cbNum(aL[aj][1])
                aj = aj + 1
            end while
            aE = p.end
            if aj < aL.count() - 1 and a0 + cbNum(aL[aj][1]) < p.end then aE = a0 + cbNum(aL[aj][1])
            ' an ad that is not the last one may end up to 1 s early (its file is a little shorter): finished -> next ad
            if aE < p.end then m.liveEnd = aE - 1 else m.liveEnd = aE
            armBoundary(aE - t)
            ' (a long Up Next gap after a scheduled block carries the ad at its start: past the ad, just the slate)
            if m.adFail = p.end or p.end - t < 1.5 or t - pe >= aT - 1
                m.liveEnd = p.end
                armBoundary(p.end - t)
                m.video.control = "stop"
                liveSlate("next", c)
            else
                m.liveAd = true
                liveSlate("tuning", c)
                au = cbStr(j.ad.url)
                if aL.count() > 0 then au = cbStr(aL[aj][0])
                ao = t - a0
                if ao < 0 then ao = 0
                playUrl(au, "mp4", ao, false, c.name)
            end if
            return
        end if
        m.liveEnd = pe
    end if
    armBoundary(m.liveEnd - t)
    if p.kind = "slate" or cbTrue(p.fill) and p.src = ""
        m.video.control = "stop"
        liveSlate("next", c)
    else if p.kind = "yt" or p.kind = "ytlive"
        ' no YouTube on live channels (Chase, 2026-12-30): never hand off to the YouTube app, show Up Next
        m.video.control = "stop"
        liveSlate("next", c)
    else if p.kind = "mp4" or p.kind = "hls"
        liveSlate("tuning", c)
        playUrl(p.src, p.kind, t - p.start + p.so, false, progTitle(p))
    else
        m.video.control = "stop"
        liveSlate("next", c)
    end if
end sub

sub armBoundary(sec as Double)
    m.bTimer.control = "stop"
    if sec < 1 then sec = 1
    if sec > 86400 then sec = 86400
    m.bTimer.duration = sec + 0.4
    m.bTimer.control = "start"
end sub

sub onLiveBoundaryRun()
    if m.vmode <> "live" or m.playCh = invalid then return
    if m.paused then return
    if m.slot = "none" then return
    playLive()
    chLoad(m.playCh.id, true)
    if m.mode = "tv" then liveBanner(true)
end sub

sub playUrl(url as String, fmt as String, off as Double, live as Boolean, title as String)
    c = CreateObject("roSGNode", "ContentNode")
    c.url = url
    c.streamFormat = fmt
    c.title = title
    c.live = live
    if off > 1 and not live then c.playStart = Int(off)
    if dataSaverOn() then c.MaxBandwidth = 2500
    m.video.setCertificatesFile("common:/certs/ca-bundle.crt")
    m.video.initClientCertificates()
    m.video.content = c
    if m.pset.cc = 1 then m.video.globalCaptionMode = "On" else m.video.globalCaptionMode = "Off"
    captionStyleApply()
    m.video.control = "play"
    ' big program files (1080p, 7-30 MB index before the first frame): 60 s, then more while the buffer still fills
    m.stallFmt = fmt
    m.stallPct = -1
    m.stallExt = 0
    if fmt = "mp4" then m.stallT.duration = 60 else m.stallT.duration = 25
    m.stallT.control = "stop"
    m.stallT.control = "start"
end sub

' ---------- the Video node ----------
sub onVideoStateRun()
    st = m.video.state
    if st = "playing"
        if m.stallT <> invalid then m.stallT.control = "stop"
        m.stallExt = 0
        m.stallPct = -1
        m.liveRetries = 0
        liveSlate("", invalid)
        liveRetryPill("")
    else if st = "buffering"
        if m.stallT <> invalid
            m.stallT.control = "stop"
            m.stallT.control = "start"
        end if
    else if st = "error"
        if m.stallT <> invalid then m.stallT.control = "stop"
        if m.vmode = "vod" then vodFailed() else if cbTrue(m.liveAd) then liveAdFailed() else liveFailed()
    else if st = "finished"
        if m.stallT <> invalid then m.stallT.control = "stop"
        if m.vmode = "vod"
            vodFinished()
        else if m.liveP <> invalid and liveEdge() - (cbNowSec() - m.tsOff) > 0.5
            ' the file ended before its time (on ad channels: before the ad): Up Next until the boundary timer (ad / next program)
            liveSlate("next", m.playCh)
        else
            playLive()
        end if
    end if
end sub

sub onVideoPosRun()
    if m.vmode = "vod" then vodPos()
end sub

sub onAudioStateRun()
end sub

sub onLiveStallRun()
    if m.video.state = "buffering" or m.video.state = "none"
        if m.stallFmt = "mp4" and m.stallExt < 3
            pct = -1
            bs = m.video.bufferingStatus
            if bs <> invalid and bs.percentage <> invalid then pct = bs.percentage
            if pct > m.stallPct
                m.stallPct = pct
                m.stallExt = m.stallExt + 1
                m.stallT.duration = 45
                m.stallT.control = "stop"
                m.stallT.control = "start"
                return
            end if
        end if
        if m.vmode = "vod" then vodFailed() else if cbTrue(m.liveAd) then liveAdFailed() else liveFailed()
    end if
end sub

' when the video playing now is due to end: the program's own end on ad channels (pe), else the entry's end
function liveEdge() as Double
    if m.liveEnd <> invalid and m.liveEnd > 0 then return m.liveEnd
    if m.liveP <> invalid then return m.liveP.end
    return cbNowSec()
end function

' the ad between programs failed: no retries, Up Next slate until the next program (boundary is already armed)
sub liveAdFailed()
    m.liveAd = false
    if m.liveP <> invalid then m.adFail = m.liveP.end
    m.video.control = "stop"
    if m.playCh <> invalid then liveSlate("next", m.playCh)
end sub

' web: "<CH> isn't responding - retrying" pill, then Technical difficulties; it never skips on its own
sub liveFailed()
    if m.playCh = invalid then return
    m.liveRetries = m.liveRetries + 1
    liveRetryPill(m.playCh.call + " isn" + Chr(8217) + "t responding - retrying")
    if m.liveRetries >= 3 then liveSlate("diff", m.playCh)
    d = 2 * m.liveRetries
    if d > 15 then d = 15
    m.retryT.control = "stop"
    m.retryT.duration = d
    m.retryT.control = "start"
end sub

sub onLiveRetryRun()
    if m.vmode <> "live" or m.playCh = invalid or m.slot = "none" then return
    j = chGetAny(m.playCh.id)
    if j <> invalid and type(j.hls) = "roArray" and j.hls.count() > 1 then m.hlsIdx = m.hlsIdx + 1
    r = m.liveRetries
    playLive()
    m.liveRetries = r
end sub

' Data.brs: a channel feed arrived (or failed)
sub liveOnFeed(id as String, er as String, j as Dynamic)
    featuresOnFeed(id, j)
    if m.playCh = invalid or m.playCh.id <> id or m.vmode <> "live" then return
    if m.liveWait = id
        m.liveWait = ""
        if j <> invalid
            playLive()
        else
            liveFailed()
        end if
    end if
    if m.mode = "tv" and m.bannerG <> invalid and m.bannerG.visible then liveBanner(false)
end sub

sub liveItemReady(ci as Integer)
    if m.mode = "tv" and m.detailsCi = ci then liveDetailsDraw()
end sub

' ---------- slate drawn inside the picture (web .tv-slate) ----------
' kind: "" (none) | tuning | next | yt | web | lock | off | diff | pc
sub liveSlate(kind as String, c as Dynamic)
    m.slateKind = kind
    m.slateCh = c
    slateDraw()
end sub

sub slateDraw()
    clearKids(m.vover)
    kind = m.slateKind
    if kind = invalid then kind = ""
    w = m.video.width
    h = m.video.height
    full = (m.slot = "full")
    sc = h / 1080.0
    if cbTrue(m.audioMode) and kind = "" and full
        mkRect(m.vover, 0, 0, w, h, "0x000000FF")
        mkLbl(m.vover, Chr(9835) + "  Audio only", 0, h / 2 - 60, w, 50, "b", 800, 40, tc("txt"), "center")
        mkLbl(m.vover, "Background Audio Mode is on. Press OK for the menu to turn it off.", 0, h / 2, w, 30, "b", 500, 22, tc("txt2"), "center")
    end if
    if full and m.playCh <> invalid and kind = "" then bugDraw()
    if full and m.playCh <> invalid and kind = "" then promoDraw() else promoStop()
    if kind = "" then return
    c = m.slateCh
    if c = invalid then c = m.playCh
    if c = invalid then return
    if kind = "diff"
        mkRect(m.vover, 0, 0, w, h, "0x14182AFF")
        mkLbl(m.vover, "Technical difficulties", 0, h / 2 - 30 * sc, w, 40 * sc, "b", 700, Int(32 * sc + 0.5), "0xFFFFFFFF", "center")
        mkLbl(m.vover, "Please stand by", 0, h / 2 + 14 * sc, w, 26 * sc, "b", 500, Int(19 * sc + 0.5), tc("txt2"), "center")
        if full then bugDraw()
        return
    end if
    mkRect(m.vover, 0, 0, w, h, "0x000000FF")
    cy = h / 2
    n = c.n
    mkLbl(m.vover, n, 0, cy - 150 * sc, w, 80 * sc, "b", 800, Int(64 * sc + 0.5), "0xFFFFFFFF", "center")
    if c.logo <> "" then mkPoster(m.vover, c.logo, w / 2 - 50 * sc, cy - 60 * sc, 100 * sc, 46 * sc)
    t1 = ""
    t2 = ""
    if kind = "tuning"
        mkLbl(m.vover, "TUNING" + Chr(8230), 0, cy + 4 * sc, w, 26 * sc, "b", 600, Int(17 * sc + 0.5), tc("txt2"), "center")
        sp = m.vover.createChild("BusySpinner")
        sp.poster.uri = "pkg:/images/icons/restart.png"
        sp.poster.width = 40 * sc
        sp.poster.height = 40 * sc
        sp.poster.blendColor = tc("txt2")
        sp.translation = [w / 2 - 20 * sc, cy + 44 * sc]
        sp.control = "start"
        return
    else if kind = "next"
        p = m.liveP
        t1 = "Up next"
        if p <> invalid
            q = invalid
            j = chGetAny(c.id)
            if j <> invalid then q = cbProgNext(j, p, c)
            if q <> invalid then t1 = "Up next " + cbS(q.start) + "  " + Chr(183) + "  " + progTitle(q)
            t2 = "Starts in " + cbD(p.end - (cbNowSec() - m.tsOff))
        end if
    else if kind = "yt"
        t1 = progTitle(m.liveP)
        t2 = "This program isn" + Chr(8217) + "t available on Roku. Up next is on the way."
        if not full then t2 = "Not available on Roku"
    else if kind = "web"
        t1 = c.name
        t2 = "This channel only plays in the Cable web app (it's a web page, which Roku can't show)."
    else if kind = "lock"
        t1 = "Members only"
        t2 = "This channel is a Cable Perks feature. Open Donors to unlock it."
    else if kind = "a18"
        t1 = "Adults only " + Chr(183) + " 18+"
        t2 = "A $3 add-on. Press OK to enter your code and confirm your age."
    else if kind = "pc"
        t1 = "Locked by parental controls"
        t2 = "Press OK and enter the PIN to watch."
    else if kind = "off"
        t1 = "Nothing scheduled right now"
        t2 = "Check back soon."
    end if
    mkLbl(m.vover, t1, 40 * sc, cy + 10 * sc, w - 80 * sc, 36 * sc, "b", 700, Int(26 * sc + 0.5), "0xFFFFFFFF", "center")
    pl = mkPara(m.vover, t2, w * 0.15, cy + 54 * sc, w * 0.7, 80 * sc, "b", 500, Int(19 * sc + 0.5), tc("txt2"), 3)
    pl.horizAlign = "center"
end sub

' corner bug (web #bug): white logo, 42% opacity, top-left, bottom-left, top-right, or bottom-right
' Live TV only (incl. Start Over / Catch Up, which are time-shifted live on the same channel). On Demand and DVR
' playback (m.vmode "vod") is a clean screen: m.playCh still holds the last live channel there, so never draw it.
sub bugDraw()
    if m.vmode <> "live" then return
    if m.cgOn = true then return
    if m.nwOn = true then return
    c = m.playCh
    if c = invalid or c.bug = "" or (c.lock and not perksOn()) then return
    x = 1686
    y = 945
    if m.ticker <> invalid and m.ticker.visible then y = 892
    if c.bp = "tl"
        x = 77
        y = 54
    else if c.bp = "bl"
        x = 77
    else if c.bp = "tr"
        y = 54
    end if
    w = 157
    h = 81
    if c.bs <> invalid and c.bs > 0
        w = Int(157 * c.bs)
        h = Int(81 * c.bs)
        if c.bp <> "tl" and c.bp <> "bl"
            x = 1686 + 157 - w
        end if
        if c.bp <> "tl" and c.bp <> "tr"
            y = y + 81 - h
        end if
    end if
    ' per-program bug (feed meta ex.b, from live.json ov/wk bug:"<key>"): e.g. DEFY SPORTS while NXT UK is on DEFY
    u = c.bug
    p = m.liveP
    if p <> invalid and type(p.ex) = "roAssociativeArray"
        pb = p.ex.b
        if (type(pb) = "roString" or type(pb) = "String") and Left(pb, 4) = "http" then u = pb
    end if
    b = mkPoster(m.vover, u, x, y, w, h)
    b.opacity = 0.42
end sub

' cross-channel promo card (feed meta ex.pm, from live.json ov promo; web ovpromo.js): e.g. during the last 45 min of
' WWE Royal Rumble 2007 on NBC, a RAW card upper right counting down to WWE Monday Night RAW on DEFY 441 (10:45 PM ET).
' 360x200 at 1080p, 40 px from the top/right: show logo (pm.logo), gunmetal panel (pkg:/images/promo/raw07-panel.png),
' head line, "<pre> [channel logo] <num>", live m:ss countdown to pm.at; from pm.at on "<now_pre> [logo] <num>".
function promoPm() as Object
    p = m.liveP
    if p = invalid or type(p.ex) <> "roAssociativeArray" then return invalid
    pm = p.ex.pm
    if type(pm) <> "roAssociativeArray" or pm.at = invalid then return invalid
    return pm
end function

function promoActive(pm as Object, t as Double) as Boolean
    s = 0#
    if pm.start <> invalid then s = pm.start
    e = 0#
    if pm.end <> invalid then e = pm.end
    if e = 0 and m.liveP <> invalid then e = m.liveP.end
    return t >= s and (e = 0 or t < e)
end function

function promoStr(v as Dynamic) as String
    if v = invalid then return ""
    if type(v) = "roString" or type(v) = "String" then return v
    return ""
end function

function promoCd(r as Double) as String
    r = Int(r + 0.999)
    if r < 0 then r = 0
    h = Int(r / 3600)
    mi = Int((r mod 3600) / 60)
    sx = r mod 60
    ss = sx.toStr()
    if sx < 10 then ss = "0" + ss
    ms = mi.toStr()
    if mi < 10 then ms = "0" + ms
    if h > 0 then return h.toStr() + ":" + ms + ":" + ss
    return ms + ":" + ss
end function

function promoFont(f as String, size as Integer) as Object
    key = "pkg:/fonts/" + f + "|" + size.toStr()
    n = m.fontCache[key]
    if n = invalid
        n = CreateObject("roSGNode", "Font")
        n.uri = "pkg:/fonts/" + f
        n.size = size
        m.fontCache[key] = n
    end if
    return n
end function

sub promoStop()
    if m.promoT <> invalid then m.promoT.control = "stop"
    m.promoLbl = invalid
    m.promoLive = invalid
end sub

sub promoDraw()
    m.promoLbl = invalid
    if m.vmode <> "live" or m.cgOn = true or m.nwOn = true or cbTrue(m.liveAd) 
        promoStop()
        return
    end if
    pm = promoPm()
    if pm = invalid 
        promoStop()
        return
    end if
    if m.promoT = invalid
        m.promoT = CreateObject("roSGNode", "Timer")
        m.promoT.repeat = true
        m.promoT.duration = 1
        m.promoT.observeField("fire", "promoTick")
    end if
    m.promoT.control = "start"
    t = cbNowSec() - m.tsOff
    m.promoLive = invalid
    if not promoActive(pm, t) then return
    live = (t >= pm.at)
    m.promoLive = live
    x = 1920 - 40 - 360
    y = 40
    g = m.vover.createChild("Group")
    g.translation = [x, y]
    mkPoster(g, "pkg:/images/promo/raw07-panel.png", 0, 52, 360, 148)
    lu = promoStr(pm.logo)
    if lu <> "" then mkPoster(g, lu, 70, 7, 220, 71)
    l = g.createChild("Label")
    l.translation = [10, 80]
    l.width = 340
    l.height = 30
    l.horizAlign = "center"
    l.font = promoFont("oswald-400.ttf", 21)
    l.color = "0xFFCDAAFF"
    l.text = promoStr(pm.head)
    a = promoStr(pm.pre)
    if a = "" then a = "NEXT ON"
    if live
        a = promoStr(pm.now_pre)
        if a = "" then a = "ON NOW ON"
    end if
    b = promoStr(pm.to_num)
    fo = promoFont("oswald-400.ttf", 21)
    tl = promoStr(pm.to_logo)
    lw = 0
    if tl <> "" then lw = 75
    wa = textWF(a, fo) : wb = textWF(b, fo)
    tot = wa + 8 + lw + 8 + wb
    if lw = 0 then tot = wa + 8 + wb
    cx = (360 - tot) / 2
    la = g.createChild("Label")
    la.translation = [cx, 106]
    la.font = fo
    la.color = "0xFFFFFFFF"
    la.text = a
    cx = cx + wa + 8
    if lw > 0
        mkPoster(g, tl, cx, 106, lw, 30)
        cx = cx + lw + 8
    end if
    lb = g.createChild("Label")
    lb.translation = [cx, 106]
    lb.font = fo
    lb.color = "0xFFFFFFFF"
    lb.text = b
    if not live
        sh = g.createChild("Label")
        sh.translation = [12, 142]
        sh.width = 340
        sh.horizAlign = "center"
        sh.font = promoFont("anton-400.ttf", 40)
        sh.color = "0x000000C8"
        sh.text = promoCd(pm.at - t)
        cl = g.createChild("Label")
        cl.translation = [10, 140]
        cl.width = 340
        cl.horizAlign = "center"
        cl.font = promoFont("anton-400.ttf", 40)
        cl.color = "0xFFFFFFFF"
        cl.text = sh.text
        m.promoLbl = [cl, sh]
    end if
end sub

function textWF(s as String, f as Object) as Double
    if m.promoMeasure = invalid then m.promoMeasure = CreateObject("roSGNode", "Label")
    m.promoMeasure.font = f
    m.promoMeasure.text = s
    r = m.promoMeasure.boundingRect()
    return r.width
end function

sub promoTick()
    pm = promoPm()
    if pm = invalid or m.vmode <> "live" 
        promoStop()
        return
    end if
    t = cbNowSec() - m.tsOff
    act = promoActive(pm, t)
    live = (t >= pm.at)
    if (m.promoLive = invalid) = act or (act and m.promoLive <> live)
        slateDraw()
        return
    end if
    if act and m.promoLbl <> invalid
        s = promoCd(pm.at - t)
        for each l in m.promoLbl
            l.text = s
        end for
    end if
end sub

sub liveRetryPill(msg as String)
    if m.retryG <> invalid then m.ovl.removeChild(m.retryG)
    m.retryG = invalid
    if msg = "" or m.slot <> "full" then return
    m.retryG = m.ovl.createChild("Group")
    w = textW(msg, "b", 600, 22) + 56
    mkSurf(m.retryG, "chip", (1920 - w) / 2, 36, w, 56)
    mkLbl(m.retryG, msg, (1920 - w) / 2, 36, w, 56, "b", 600, 22, tc("txt"), "center", "center")
end sub

' MainScene.placeVideo: the picture moved / resized
sub pvLayout(w as Double, h as Double, full as Boolean)
    slateDraw()
end sub

' Picture size (web #pz): Normal / Zoom / Stretch, done by scaling the picture layer
sub zoomApply()
    z = m.pset.pz
    if m.slot <> "full" or z = "normal" or m.cgOn = true or m.nwOn = true
        m.vlayer.scale = [1.0, 1.0]
        return
    end if
    m.vlayer.scaleRotateCenter = [960, 540]
    if z = "zoom" then m.vlayer.scale = [1.333, 1.333] else m.vlayer.scale = [1.333, 1.0]
end sub

' ---------- the TV screen ----------
sub liveShow()
    placeVideo("full")
    if m.playCh <> invalid and m.vmode <> "live"
        m.vmode = "live"
        playLive()
    end if
    tickerSync()
end sub

sub liveHideOverlays()
    for each g in [m.bannerG, m.remoteG, m.miniG, m.numG, m.detailsG]
        if g <> invalid then g.visible = false
    end for
    liveRetryPill("")
    m.remoteOpen = false
    m.miniOpen = false
end sub

sub liveDestroyOverlays()
    for each g in [m.bannerG, m.remoteG, m.miniG, m.numG, m.detailsG, m.retryG]
        if g <> invalid then m.ovl.removeChild(g)
    end for
    m.bannerG = invalid
    m.remoteG = invalid
    m.miniG = invalid
    m.numG = invalid
    m.detailsG = invalid
    m.retryG = invalid
    m.remoteOpen = false
    m.miniOpen = false
    if m.ticker <> invalid then m.top.removeChild(m.ticker)
    m.ticker = invalid
    m.tickerOn = invalid
    clearKids(m.ovl)
    tickerSync()
end sub

sub liveTick(now as Double)
    if m.bannerG <> invalid and m.bannerG.visible then liveBanner(false)
    if m.slateKind = "next" then slateDraw()
end sub

sub wakeUser()
    m.lastKeyAt = cbNowSec()
end sub

' ---------- banner (web #banner) ----------
sub liveBanner(show as Boolean)
    c = m.playCh
    if c = invalid then return
    if m.bannerG = invalid
        m.bannerG = m.ovl.createChild("Group")
        m.bannerT = CreateObject("roSGNode", "Timer")
        m.bannerT.duration = 6
        m.bannerT.observeField("fire", "liveBannerHide")
    end if
    g = m.bannerG
    clearKids(g)
    y0 = 781
    if m.ticker <> invalid and m.ticker.visible then y0 = 781 - 40
    mkSurf(g, "panel", 96, y0, 1728, 191)
    mkChLogo(g, c, 152, y0 + 43, 110, 57, 24)
    mkLbl(g, c.n, 128, y0 + 116, 185, 33, "b", 700, 33, tc("txt2"), "center")
    mkRect(g, 328, y0 + 27, 1, 137, cbAlpha(tc("txt"), 0.12))
    now = cbNowSec()
    t = now - m.tsOff
    p = m.liveP
    if p = invalid or p.end <= t or p.start > t then p = chProg(c, t)
    tt = c.name
    sb = tagSub(c)
    nx = ""
    pct = 0
    if p <> invalid
        tt = progTitle(p)
        sb = progSub(p)
        if cbTrue(p.live) and cbTrue(p.fill) then sb = tagSub(c)
        pct = cbPct(p.start, p.end, t)
        j = chGetAny(c.id)
        if j <> invalid
            q = cbProgNext(j, p, c)
            if q <> invalid then nx = progTitle(q) : m.bnNextAt = q.start
        end if
    end if
    tw = textW(tt, "b", 700, 34)
    if tw > 1060 then tw = 1060
    mkLbl(g, tt, 344, y0 + 27, tw + 4, 39, "b", 700, 34, tc("txt"))
    ck = cbC(now)
    if m.tsOff > 0
        ck = ck + "   " + Chr(9208) + " " + cbL(m.tsOff) + " behind live"
        if m.paused then ck = ck + " (paused)"
    end if
    mkLbl(g, ck, 344 + tw + 32, y0 + 32, 600, 30, "b", 600, 22, tc("clock"))
    sbt = sb
    if c.lock and not perksOn() then sbt = "Members only " + Chr(183) + " Cable Perks"
    mkLbl(g, sbt, 344, y0 + 74, 1449, 30, "b", 400, 22, tc("txt2"))
    mkBar(g, 344, y0 + 119, 1449, 6, pct)
    if nx <> ""
        nb = "Up next " + cbS(m.bnNextAt)
        bw = textW(nb, "b", 600, 20)
        mkLbl(g, nb, 344, y0 + 137, bw + 4, 27, "b", 600, 20, tc("nextB"))
        mkLbl(g, " " + Chr(183) + " " + nx, 344 + bw + 4, y0 + 137, 1440 - bw, 27, "b", 400, 20, tc("next"))
    end if
    if show
        g.visible = true
        m.bannerT.control = "stop"
        m.bannerT.control = "start"
    end if
end sub

sub liveBannerHideRun()
    if m.remoteOpen or m.miniOpen then return
    if m.paused then return
    if m.bannerG <> invalid then m.bannerG.visible = false
end sub

' ---------- keys ----------
sub liveKey(k as String)
    if m.detailsG <> invalid and m.detailsG.visible
        liveDetailsKey(k)
        return
    end if
    if m.remoteOpen
        remoteKey(k)
        return
    end if
    if m.miniOpen
        miniKey(k)
        return
    end if
    if m.numBuf <> invalid and m.numBuf <> "" and k = "ok"
        numCommit()
        return
    end if
    if k = "up" or k = "chup"
        flip(1)
    else if k = "down" or k = "chdn"
        flip(-1)
    else if k = "left"
        miniOpen()
    else if k = "right"
        liveBanner(true)
    else if k = "ok"
        if m.slateKind = "lock"
            perksNag("Members-Only channels")
        else if m.slateKind = "pc" or m.slateKind = "a18"
            if parentalOk(m.playCh, "tune", m.playCh.id) then tune(m.playCh)
        else
            remoteOpen()
        end if
    else if k = "info" or k = "menu"
        if m.bannerG <> invalid and m.bannerG.visible then liveDetails() else liveBanner(true)
    else if k = "last"
        lastChannel()
    else if k = "pp"
        livePause()
    else if k = "rw"
        liveShift(30)
    else if k = "ff"
        liveShift(-30)
    else if k = "back"
        if m.tsOff > 0 and m.paused
            livePause()
        else
            goBack()
        end if
    end if
end sub

sub flip(d as Integer)
    l = lineup(m.pset.guidef)
    if l.count() = 0 or m.playCh = invalid then return
    i = 0
    for k = 0 to l.count() - 1
        if l[k].id = m.playCh.id then i = k
    end for
    i = i + d
    if i < 0 then i = l.count() - 1
    if i >= l.count() then i = 0
    tune(l[i])
    if m.pset.flip = 1
        ' Instant channel flips: have the neighbours' schedules ready
        a = i + 1
        if a >= l.count() then a = 0
        b = i - 1
        if b < 0 then b = l.count() - 1
        chLoad(l[a].id)
        chLoad(l[b].id)
    end if
end sub

sub lastChannel()
    if m.prevCh = invalid
        toast("No previous channel yet")
        return
    end if
    tune(m.prevCh)
end sub

' ---------- Pause & Rewind Live / Start Over (Cable Perks) ----------
function shiftable() as Boolean
    if m.playCh = invalid or m.vmode <> "live" then return false
    if m.liveP = invalid or cbTrue(m.liveP.live) then return false
    return m.liveP.kind = "mp4" or m.liveP.kind = "hls"
end function

sub livePause()
    if not perksOn()
        perksNag("Pause & Rewind Live")
        return
    end if
    if not shiftable()
        toast("Pause & Rewind works on Cable-programmed channels")
        return
    end if
    if m.paused
        m.tsOff = m.tsOff + (cbNowSec() - m.pauseAt)
        m.paused = false
        m.video.control = "resume"
        armBoundary(liveEdge() - (cbNowSec() - m.tsOff))
        toast(Chr(9654) + " Playing " + Chr(183) + " " + cbL(m.tsOff) + " behind live")
    else
        m.paused = true
        m.pauseAt = cbNowSec()
        m.video.control = "pause"
        m.bTimer.control = "stop"
        toast(Chr(9208) + " Paused")
    end if
    liveBanner(true)
end sub

' sec > 0 goes back, < 0 forward (never past live)
sub liveShift(sec as Integer)
    if not perksOn()
        perksNag("Pause & Rewind Live")
        return
    end if
    if not shiftable()
        toast("Pause & Rewind works on Cable-programmed channels")
        return
    end if
    if m.paused
        m.tsOff = m.tsOff + (cbNowSec() - m.pauseAt)
        m.paused = false
    end if
    n = m.tsOff + sec
    if n < 0 then n = 0
    mx = 3 * 3600
    if perksOn() then mx = 24 * 3600
    if n > mx then n = mx
    m.tsOff = n
    t = cbNowSec() - n
    if m.liveP <> invalid and not cbTrue(m.liveAd) and t >= m.liveP.start and t < liveEdge() - 2
        m.video.seek = t - m.liveP.start + m.liveP.so
        armBoundary(liveEdge() - t)
    else
        playLive()
    end if
    if n = 0 then toast("Back to Live") else toast(cbL(n) + " behind live")
    liveBanner(true)
end sub

sub liveStartOver()
    if not perksOn()
        perksNag("Start Over")
        return
    end if
    if m.liveP = invalid or cbTrue(m.liveP.live) or not shiftable()
        toast("Start Over works on Cable-programmed channels")
        return
    end if
    m.tsOff = cbNowSec() - m.liveP.start
    m.paused = false
    playLive()
    toast("Starting over: " + progTitle(m.liveP))
    liveBanner(true)
end sub

sub backToLive()
    m.tsOff = 0
    m.paused = false
    playLive()
    liveBanner(true)
end sub

' ---------- number entry (web #numentry) ----------
sub numEntry(ch as String)
    if m.mode <> "tv" and m.mode <> "guide" and m.mode <> "home" and m.mode <> "p5" then return
    if m.numBuf = invalid then m.numBuf = ""
    if Len(m.numBuf) >= 5 then m.numBuf = ""
    m.numBuf = m.numBuf + ch
    if m.numG = invalid
        m.numG = m.ovl.createChild("Group")
        m.numT = CreateObject("roSGNode", "Timer")
        m.numT.duration = 2.2
        m.numT.observeField("fire", "numCommit")
    end if
    clearKids(m.numG)
    c = chByNum(m.numBuf)
    nm = "No channel"
    if c <> invalid then nm = c.name
    mkSurf(m.numG, "panel", 1588, 69, 236, 162)
    mkLbl(m.numG, m.numBuf, 1588, 80, 236, 90, "b", 800, 70, "0xFFFFFFFF", "center", "center")
    mkLbl(m.numG, nm, 1600, 176, 212, 27, "b", 600, 20, tc("txt2"), "center")
    m.numG.visible = true
    m.numT.control = "stop"
    m.numT.control = "start"
end sub

sub numCommitRun()
    if m.numT <> invalid then m.numT.control = "stop"
    if m.numG <> invalid then m.numG.visible = false
    b = m.numBuf
    m.numBuf = ""
    if b = invalid or b = "" then return
    c = chByNum(b)
    if c = invalid
        toast("No channel " + b)
        return
    end if
    tune(c)
    if m.playCh <> invalid and m.playCh.id = c.id
        mv = chMovedMsg(b)
        if mv <> "" then toast(mv, 4000)
    end if
end sub

' ---------- OK remote panel (web #remote) ----------
function remoteBtns() as Object
    pz = "Pause"
    if m.paused then pz = "Play"
    cc = "CC OFF"
    if m.pset.cc = 1 then cc = "CC ON"
    r1 = [["home", "Home"], ["guide", "Guide"], ["list", "Channels"], ["last", "Last"], ["info", "Details"], ["restart", "Start over"], ["mine", "Favorite"], ["rec", "Record"], ["od", "On Demand"], ["rec", "My DVR"], ["cc", cc], ["pip", "PiP"], ["headphone", "Bg Audio"], ["mic", "Voice"], ["ambi", "Ambilight"], ["mixer", "Mixer"]]
    r2 = [["moon", "Sleep"], ["zoom", "Zoom"], ["cloud", "Sync"], ["ticker", "Ticker"], ["mv", "Multiview"], ["play", pz], ["rw", "Catch Up"], ["party", "Watch Party"], ["nerd", "Geeks"], ["set", "Settings"], ["phone", "Phone Remote"]]
    if m.tsOff > 0 then r2.push(["live", "Back to Live"])
    return [r1, r2]
end function

sub remoteOpen()
    m.remoteOpen = true
    if m.remoteR = invalid
        m.remoteR = 0
        m.remoteC = 1
    end if
    if m.remoteG = invalid then m.remoteG = m.ovl.createChild("Group")
    m.remoteG.visible = true
    remoteDraw()
    liveBanner(true)
    m.bannerT.control = "stop"
end sub

sub remoteDraw()
    g = m.remoteG
    clearKids(g)
    rows = remoteBtns()
    if m.remoteC >= rows[m.remoteR].count() then m.remoteC = rows[m.remoteR].count() - 1
    y = 530
    if m.ticker <> invalid and m.ticker.visible then y = 490
    for r = 0 to 1
        row = rows[r]
        tot = row.count() * 97 + (row.count() - 1) * 9
        x = (1920 - tot) / 2
        for c = 0 to row.count() - 1
            b = row[c]
            foc = (r = m.remoteR and c = m.remoteC)
            col = tc("btn")
            if foc
                mkSurf(g, "focus", x - 4, y - 3, 105, 99)
                col = tc("focus")
            else
                mkSurf(g, "rbtn", x, y, 97, 92)
            end if
            ic = b[0]
            if ic = "rw" then ic = "restart"
            if ic = "party" or ic = "nerd"
                mkEmoji(g, ic, x + 36, y + 20, 25)
            else
                mkIcon(g, ic, x + 36, y + 20, 25, col)
            end if
            mkLbl(g, b[1], x - 2, y + 52, 101, 21, "b", 600, 17, col, "center")
            x = x + 106
        end for
        y = y + 100
    end for
end sub

sub remoteKey(k as String)
    rows = remoteBtns()
    if k = "left" and m.remoteC > 0
        m.remoteC = m.remoteC - 1
    else if k = "right" and m.remoteC < rows[m.remoteR].count() - 1
        m.remoteC = m.remoteC + 1
    else if k = "up" and m.remoteR > 0
        m.remoteR = 0
    else if k = "down" and m.remoteR < 1
        m.remoteR = 1
    else if k = "back"
        remoteClose()
        return
    else if k = "ok"
        a = rows[m.remoteR][m.remoteC][1]
        remoteClose()
        remoteAction(a)
        return
    else
        remoteClose()
        liveKey(k)
        return
    end if
    remoteDraw()
end sub

sub remoteClose()
    m.remoteOpen = false
    if m.remoteG <> invalid then m.remoteG.visible = false
    if m.bannerT <> invalid
        m.bannerT.control = "stop"
        m.bannerT.control = "start"
    end if
end sub

sub remoteAction(a as String)
    if a = "Home"
        go("home")
    else if a = "Guide"
        go("guide")
    else if a = "Channels"
        miniOpen()
    else if a = "Last"
        lastChannel()
    else if a = "Details"
        liveDetails()
    else if a = "Start over"
        liveStartOver()
    else if a = "Favorite"
        toggleFav(m.playCh.id)
    else if a = "Record"
        recordNow()
    else if a = "On Demand"
        go("od")
    else if a = "My DVR"
        go("mine", {tab: 5})
    else if Left(a, 2) = "CC"
        ccToggle()
    else if a = "Pause" or a = "Play"
        livePause()
    else if a = "Back to Live"
        backToLive()
    else if a = "Catch Up"
        catchUpOpen()
    else if a = "Sleep"
        sleepMenu()
    else if a = "Zoom"
        zoomCycle()
    else if a = "Ticker"
        tickerToggle()
    else if a = "Geeks"
        geeksToggle()
    else if a = "Settings"
        go("settings")
    else if a = "Phone Remote"
        openPair()
    else if a = "Bg Audio"
        audioModeToggle()
    else
        notOnRoku(a)
    end if
end sub

' ---------- Channels list (web #mini) ----------
sub miniOpen()
    l = lineup(m.pset.guidef)
    if l.count() = 0 then return
    m.miniL = l
    m.miniOpen = true
    m.miniSel = 0
    m.miniNext = false
    for i = 0 to l.count() - 1
        if m.playCh <> invalid and l[i].id = m.playCh.id then m.miniSel = i
    end for
    if m.miniG = invalid then m.miniG = m.ovl.createChild("Group")
    m.miniG.visible = true
    miniDraw()
end sub

sub miniDraw()
    g = m.miniG
    clearKids(g)
    mkSurf(g, "panel", 96, 52, 655, 976)
    mkLbl(g, "Channels", 123, 75, 300, 34, "h", 900, 25, tc("txt"))
    mkLbl(g, Chr(9650) + Chr(9660) + " browse " + Chr(183) + " OK tune " + Chr(183) + " " + Chr(9654) + " up next", 400, 83, 323, 23, "b", 500, 17, tc("mut"), "right")
    l = m.miniL
    top = m.miniSel - 3
    if top < 0 then top = 0
    if top > l.count() - 8 then top = l.count() - 8
    if top < 0 then top = 0
    now = cbNowSec()
    y = 135
    for i = top to top + 7
        if i >= l.count() then exit for
        c = l[i]
        foc = (i = m.miniSel)
        if foc then mkSurf(g, "focus", 114, y, 618, 101)
        col = tc("txt")
        sc = tc("mut")
        if foc
            col = tc("focus")
            sc = tc("focus")
        end if
        nc = tc("num")
        if m.playCh <> invalid and c.id = m.playCh.id then nc = tc("numCur")
        if foc then nc = tc("focus")
        mkLbl(g, c.n, 120, y, 70, 101, "b", 600, 20, nc, "center", "center")
        mkChLogo(g, c, 196, y + 30, 64, 40, 16)
        p = chProg(c, now)
        if p <> invalid and foc and m.miniNext
            j = chGetAny(c.id)
            if j <> invalid then p = cbProgNext(j, p, c)
        end if
        t = c.name
        s = ""
        pct = -1
        if p <> invalid
            t = progTitle(p)
            s = progSub(p)
            if cbTrue(p.live) and cbTrue(p.fill) then s = tagSub(c)
            pct = cbPct(p.start, p.end, now)
            if foc and m.miniNext then t = "Up next: " + t
        end if
        mkLbl(g, t, 279, y + 18, 440, 28, "b", 500, 20, col)
        mkLbl(g, s, 279, y + 48, 440, 22, "b", 400, 16, sc)
        if pct >= 0 then mkBar(g, 279, y + 78, 430, 3, pct)
        y = y + 109
    end for
end sub

sub miniOnFeed(id as String)
    if m.miniOpen then miniDraw()
end sub

sub miniKey(k as String)
    n = m.miniL.count()
    if k = "up"
        m.miniSel = m.miniSel - 1
        if m.miniSel < 0 then m.miniSel = n - 1
        m.miniNext = false
    else if k = "down"
        m.miniSel = m.miniSel + 1
        if m.miniSel >= n then m.miniSel = 0
        m.miniNext = false
    else if k = "rw"
        m.miniSel = cbClamp(m.miniSel - 7, 0, n - 1)
    else if k = "ff"
        m.miniSel = cbClamp(m.miniSel + 7, 0, n - 1)
    else if k = "right"
        m.miniNext = not m.miniNext
    else if k = "ok"
        c = m.miniL[m.miniSel]
        miniClose()
        tune(c)
        return
    else if k = "back" or k = "left"
        miniClose()
        return
    else
        return
    end if
    miniDraw()
end sub

sub miniClose()
    m.miniOpen = false
    if m.miniG <> invalid then m.miniG.visible = false
end sub

' ---------- Details (program info sheet over the picture) ----------
sub liveDetails()
    if m.playCh = invalid then return
    m.detailsSel = 0
    if m.detailsG = invalid then m.detailsG = m.ovl.createChild("Group")
    m.detailsG.visible = true
    m.detailsCi = -1
    if m.liveP <> invalid and m.liveP.ci >= 0
        m.detailsCi = m.liveP.ci
        itemNeed(m.liveP.ci, "liveItemReady")
    end if
    liveDetailsDraw()
end sub

function liveDetailsBtns() as Object
    b = ["Start over", "Record", "Remind me (next)"]
    if isFav(m.playCh.id) then b.push("Unfavorite") else b.push("Favorite")
    b.push("Close")
    return b
end function

sub liveDetailsDraw()
    g = m.detailsG
    clearKids(g)
    mkDim(g, 0.5)
    c = m.playCh
    p = m.liveP
    mkSurf(g, "panel", 260, 200, 1400, 640)
    mkChLogo(g, c, 300, 240, 150, 80, 28)
    mkLbl(g, c.n + "  " + c.name, 480, 250, 1100, 30, "b", 700, 22, tc("txt2"))
    t = c.name
    s = tagSub(c)
    d = ""
    if p <> invalid
        t = progTitle(p)
        s = progSub(p)
        if p.desc <> invalid then d = cbStr(p.desc)
        if p.ci >= 0
            o = itemObj(p.ci)
            if o <> invalid
                ex = []
                if o.src >= 0 then ex.push("From " + netName(o.src))
                if o.g.count() > 0 then ex.push("Genre: " + genreNames(o.g))
                if o.cast.count() > 0 then ex.push("With " + peopleNames(o.cast, 4))
                d = cbJoin(ex, ". ")
            end if
        end if
    end if
    mkPara(g, t, 300, 340, 1320, 100, "h", 800, 40, tc("txt"), 2)
    mkLbl(g, s, 300, 450, 1320, 30, "b", 500, 22, tc("txt2"))
    mkPara(g, d, 300, 500, 1320, 180, "b", 400, 22, tc("mut"), 6)
    bx = 300
    bl = liveDetailsBtns()
    for i = 0 to bl.count() - 1
        b = mkBtn(g, bl[i], bx, 740, 64, i = m.detailsSel, i = 0)
        bx = bx + b.w + 14
    end for
end sub

sub liveDetailsKey(k as String)
    bl = liveDetailsBtns()
    if k = "left" and m.detailsSel > 0
        m.detailsSel = m.detailsSel - 1
    else if k = "right" and m.detailsSel < bl.count() - 1
        m.detailsSel = m.detailsSel + 1
    else if k = "ok"
        a = bl[m.detailsSel]
        m.detailsG.visible = false
        if a = "Start over"
            liveStartOver()
        else if a = "Record"
            recordNow()
        else if Left(a, 6) = "Remind"
            j = chGetAny(m.playCh.id)
            if j <> invalid and m.liveP <> invalid
                q = cbProgNext(j, m.liveP, m.playCh)
                if q <> invalid then toggleReminder(m.playCh, q)
            end if
        else if a = "Favorite" or a = "Unfavorite"
            toggleFav(m.playCh.id)
        end if
        return
    else if k = "back" or k = "info"
        m.detailsG.visible = false
        return
    end if
    liveDetailsDraw()
end sub

' ---------- YouTube hand-off (from 2.1) ----------
sub launchYouTube(videoId as String)
    if m.launchTask <> invalid then return
    toast("Opening YouTube" + Chr(8230))
    t = CreateObject("roSGNode", "LaunchTask")
    t.videoId = videoId
    t.observeField("done", "onLaunchDone")
    m.launchTask = t
    t.control = "run"
end sub

sub onLaunchDoneRun()
    t = m.launchTask
    m.launchTask = invalid
    if t = invalid or t.status = "ok" then return
    if t.status = "no_youtube"
        modalInfo("YouTube channel needed", "This program plays in the official YouTube channel. Add YouTube from the Roku Channel Store (Streaming Channels > Search > YouTube), then try again.")
    else if t.status = "blocked"
        modalInfo("Allow Cable to open YouTube", "Cable opens YouTube over the Roku's local control port, which is turned off. Go to Settings > System > Advanced system settings > Control by mobile apps and set Network access to Default or Permissive. (Error " + t.detail + ")")
    else
        modalInfo("Couldn't open YouTube", "Cable couldn't start the YouTube channel (" + t.detail + "). Make sure YouTube is installed and Control by mobile apps is enabled.")
    end if
end sub
