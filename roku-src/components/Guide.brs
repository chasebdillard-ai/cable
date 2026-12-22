' Cable Roku 3.0 Guide (web #guide): program info + poster + live preview on top, the chip row (channel types,
' All / My Channels / Local / categories), the half-hour time bar with the "now" line, 7 channel rows.
' OK: on now -> tune, later -> reminder, earlier -> Catch Up (Cable Perks). Options (*): the program menu.

function guideChips() as Object
    c = [{k: "type", l: "Type: " + ctypeLabel()}, {k: "all", l: "All Channels"}, {k: "fav", l: "My Channels"}, {k: "local", l: "Local"}]
    for each x in [["sports", "Sports"], ["news", "News"], ["movies", "Movies"], ["kids", "Kids"], ["classic", "Classic TV"], ["wrestling", "Wrestling"], ["music", "Music"], ["radio", "Radio"], ["gaming", "Gaming"], ["ppv", "PPV"], ["reality", "Reality"], ["crime", "True Crime"], ["docs", "Docs & Science"], ["comedy", "Comedy & Drama"], ["spanish", "Spanish"], ["live", "Live Networks"]]
        c.push({k: x[0], l: x[1]})
    end for
    return c
end function

function ctypeLabel() as String
    v = ctype()
    if v = "yt" then return "YouTube"
    if v = "live" then return "Live"
    return "All"
end function

sub guideShow()
    g = screenGroup("guide")
    if not cbTrue(m.gBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.gTop = g.createChild("Group")
        m.gChipsG = g.createChild("Group")
        m.gHead = g.createChild("Group")
        m.gRowsG = g.createChild("Group")
        m.gNow = invalid
        m.gBuilt = true
        m.gRowG = []
    end if
    now = cbNowSec()
    m.gT0now = Int(now / 1800) * 1800
    m.gT0 = m.gT0now
    m.gTime = now
    m.gZone = "rows"
    m.gList = guideLineup(m.pset.guidef)
    m.gRow = 0
    if m.playCh <> invalid
        for i = 0 to m.gList.count() - 1
            if m.gList[i].id = m.playCh.id then m.gRow = i
        end for
    end if
    m.gTopRow = m.gRow - 2
    m.gChipSel = 1
    chs = guideChips()
    for i = 0 to chs.count() - 1
        if chs[i].k = m.pset.guidef then m.gChipSel = i
    end for
    m.gChip0 = 0
    if m.playCh <> invalid then previewPlay(m.playCh, "guide") else placeVideo("guide")
    guideRender()
    guidePreviewArm()
end sub

sub guideRender()
    if m.gList = invalid then return
    n = m.gList.count()
    if m.gTopRow > n - 7 then m.gTopRow = n - 7
    if m.gTopRow < 0 then m.gTopRow = 0
    if m.gRow < m.gTopRow then m.gTopRow = m.gRow
    if m.gRow > m.gTopRow + 6 then m.gTopRow = m.gRow - 6
    guideChipsDraw()
    guideHeadDraw()
    m.gFocP = invalid
    clearKids(m.gRowsG)
    m.gRowG = []
    for i = 0 to 6
        rg = m.gRowsG.createChild("Group")
        rg.translation = [0, 541 + i * 73]
        m.gRowG.push(rg)
        guideRowDraw(i)
    end for
    guideNowDraw()
    guideInfoDraw()
end sub

sub guideChipsDraw()
    g = m.gChipsG
    clearKids(g)
    chs = guideChips()
    if m.gChipSel < m.gChip0 then m.gChip0 = m.gChipSel
    x = 100
    ws = []
    for i = 0 to chs.count() - 1
        w = textW(chs[i].l, "b", 600, 19) + 48
        if i = 0 then w = w + 28
        ws.push(w)
    end for
    ' keep the focused chip inside the row (it ends where the hint begins)
    while true
        tot = 0
        for i = m.gChip0 to m.gChipSel
            tot = tot + ws[i] + 10
        end for
        if tot <= 1250 or m.gChip0 >= m.gChipSel then exit while
        m.gChip0 = m.gChip0 + 1
    end while
    for i = m.gChip0 to chs.count() - 1
        w = ws[i]
        if x + w > 1352 then exit for
        on = (chs[i].k = m.pset.guidef)
        foc = (m.gZone = "chips" and i = m.gChipSel and not m.navF)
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
        mkSurf(g, nm, x, 422, w, 50)
        tx = x
        if i = 0
            if not perksOn() then mkIcon(g, "lock", x + 18, 435, 22, col) else mkIcon(g, "list", x + 18, 435, 22, col)
            tx = x + 28
        end if
        mkLbl(g, chs[i].l, tx, 422, w - (tx - x), 50, "b", 600, 19, col, "center", "center")
        x = x + w + 10
    end for
    mkLbl(g, Chr(9650) + Chr(9660) + Chr(9664) + Chr(9654) + " Browse   OK Tune / Remind   " + Chr(10033) + " Options", 1352, 435, 472, 23, "b", 400, 17, tc("mut"), "right")
end sub

sub guideHeadDraw()
    g = m.gHead
    clearKids(g)
    mkSurf(g, "head", 96, 493, 1728, 48)
    mkLbl(g, cbDayLabel(m.gT0), 106, 493, 300, 48, "b", 600, 19, "0xFFFFFFFF", "left", "center")
    if m.gT0 <> m.gT0now
        mkLbl(g, Chr(9664) + " Back for Now", 220, 493, 200, 48, "b", 600, 17, tc("accent"), "right", "center")
    end if
    for k = 0 to 3
        mkLbl(g, cbS(m.gT0 + k * 1800), 432 + k * 348 + 4, 493, 200, 48, "b", 600, 19, tc("txt2"), "left", "center")
    end for
end sub

sub guideNowDraw()
    if m.gNow <> invalid then m.gRowsG.removeChild(m.gNow)
    m.gNow = invalid
    now = cbNowSec()
    if now < m.gT0 or now >= m.gT0 + 7200 then return
    x = 432 + (now - m.gT0) / 1800 * 348
    if isPorc()
        ' 4.0: porcelain time pill on the time bar + a white now line (web beta.css .g-now)
        m.gNow = mkGroup(m.gRowsG, 0, 0)
        mkRect(m.gNow, x, 541, 2, 511, "0xFFFFFFE0")
        t = cbC(now)
        w = textW(t, "b", 700, 16) + 28
        mkShape(m.gNow, "pill", x - w / 2, 498, w, 38, "0xF6F8FDFF")
        mkLbl(m.gNow, t, x - w / 2, 498, w, 38, "b", 700, 16, tc("ink"), "center", "center")
        return
    end if
    m.gNow = mkRect(m.gRowsG, x, 541, 2, 511, tc("now"))
end sub

' one channel row; slot = 0..6 on screen
sub guideRowDraw(slot as Integer)
    rg = m.gRowG[slot]
    clearKids(rg)
    i = m.gTopRow + slot
    if i >= m.gList.count() then return
    c = m.gList[i]
    rowFoc = (i = m.gRow and m.gZone = "rows" and not m.navF)
    mkSurf(rg, "cell", 96, 3, 327, 65)
    nc = tc("num")
    if m.playCh <> invalid and c.id = m.playCh.id then nc = tc("numCur")
    mkLbl(rg, c.n, 106, 3, 70, 65, "b", 700, 22, nc, "left", "center")
    if isFav(c.id)
        sc0 = tc("accent")
        if isPorc() then sc0 = tc("gold")
        mkLbl(rg, Chr(9733), 176, 3, 30, 65, "s", 400, 18, sc0, "left", "center")
    end if
    if m.gVwL = invalid then m.gVwL = {}
    m.gVwL[slot.toStr()] = {id: c.id, l: mkLbl(rg, vwText(c.id), 106, 47, 120, 20, "b", 600, 14, tc("txt2"), "left", "center")}
    mkChLogo(rg, c, 230, 17, 180, 37, 19)
    t0 = m.gT0
    t1 = t0 + 7200
    now = cbNowSec()
    ps = chProgs(c, t0, t1)
    if ps = invalid
        mkSurf(rg, "cell", 431, 3, 1392, 65)
        mkLbl(rg, "Loading" + Chr(8230), 444, 3, 600, 65, "b", 600, 20, tc("mut"), "left", "center")
        return
    end if
    if ps.count() = 0
        ps = [{start: t0, end: t1, t: c.name, sub: tagSub(c), cls: "slate", ci: -1, kind: "slate", src: "", so: 0, ex: {}, live: false, fill: true}]
    end if
    for each p in ps
        s = p.start
        e = p.end
        if s < t0 then s = t0
        if e > t1 then e = t1
        if e > s
            x = 431 + (s - t0) / 1800 * 348
            w = (e - s) / 1800 * 348
            foc = rowFoc and p.start <= m.gTime and m.gTime < p.end
            if foc then m.gFocP = p
            nm = "cell"
            col = tc("cell")
            sc = tc("mut")
            if foc
                nm = "focus"
                col = tc("focus")
                sc = tc("focus")
            end if
            if w >= 6
                if foc then mkSurf(rg, nm, x, 3, w, 65) else mkSurf(rg, nm, x + 1, 3, w - 2, 65)
            end if
            if w > 36
                t = progTitle(p)
                if p.start < t0 then t = Chr(9664) + t
                bell = ""
                if hasReminder(c.id, p.start) then bell = Chr(9673) + " "
                if isRecorded(c.id, p.start) then bell = bell + Chr(9679) + " "
                mkLbl(rg, bell + t, x + 13, 9, w - 22, 28, "b", 600, 20, col)
                if w > 120 then mkLbl(rg, progKind(p), x + 13, 36, w - 22, 22, "b", 400, 16, sc)
                if p.start <= now and now < p.end and w > 40
                    bw = (w - 26) * cbPct(p.start, p.end, now)
                    pc = tc("prog")
                    if foc then pc = tc("progF")
                    if bw > 2 then mkShape(rg, "r6", x + 13, 57, bw, 3, pc)
                end if
            end if
        end if
    end for
end sub

sub guideInfoDraw()
    g = m.gTop
    clearKids(g)
    if m.gList.count() = 0 then return
    c = m.gList[m.gRow]
    p = invalid
    if m.gFocP <> invalid and m.gFocP.start <= m.gTime and m.gTime < m.gFocP.end then p = m.gFocP
    if p = invalid then p = chProg(c, m.gTime)
    mkSurf(g, "poster", 96, 125, 472, 266)
    art = progArt(p)
    if art <> ""
        mkPoster(g, art, 96, 125, 472, 266, "scaleToFill")
    else
        mkChLogo(g, c, 176, 185, 312, 146, 40)
    end if
    t = c.name
    meta = c.n + " " + c.call
    d = tagSub(c)
    if p <> invalid
        t = progTitle(p)
        k = progKind(p)
        meta = dotJoin([c.n + " " + c.call, cbS(p.start) + " - " + cbS(p.end), k])
        d = ""
        if p.desc <> invalid then d = cbStr(p.desc)
        if p.ci >= 0
            o = itemObj(p.ci)
            if o = invalid
                itemNeed(p.ci, "guideItemReady")
            else
                ex = []
                if o.g.count() > 0 then ex.push("Genre: " + genreNames(o.g) + ".")
                if o.src >= 0 and netName(o.src) <> "" then ex.push("From " + netName(o.src) + ".")
                if o.cast.count() > 0 then ex.push("With " + peopleNames(o.cast, 5) + ".")
                d = cbJoin(ex, " ")
                if m.meta = invalid then metaNeed("guideMetaReady")
            end if
        end if
        if d = "" then d = tagSub(c)
        if p.end <= cbNowSec() and p.kind <> "slate" then d = "Earlier today. OK to Catch Up (Cable Perks). " + d
        if p.start > cbNowSec() then d = "Starts " + cbDayLabel(p.start) + " " + cbC(p.start) + ". OK to set a reminder. " + d
    end if
    mkPara(g, t, 594, 125, 714, 90, "h", 700, 36, tc("txt"), 2)
    mkLbl(g, meta, 594, 219, 714, 28, "b", 600, 21, tc("txt2"))
    mkPara(g, d, 594, 259, 714, 131, "b", 400, 21, tc("mut"), 4)
end sub

sub guideItemReady(ci as Integer)
    if m.mode = "guide" then guideInfoDraw()
end sub

sub guideMetaReady()
    if m.mode = "guide" then guideInfoDraw()
end sub

sub guideOnFeed(id as String)
    if m.gRowG = invalid or m.gList = invalid then return
    for s = 0 to 6
        i = m.gTopRow + s
        if i < m.gList.count() and m.gList[i].id = id
            guideRowDraw(s)
            if i = m.gRow then guideInfoDraw()
        end if
    end for
end sub

sub guideTick(now as Double)
    if m.gList = invalid then return
    t0n = Int(now / 1800) * 1800
    if t0n <> m.gT0now
        if m.gT0 = m.gT0now then m.gT0 = t0n
        m.gT0now = t0n
        if m.gTime < now and m.gZone = "rows" then m.gTime = now
        guideRender()
        return
    end if
    guideNowDraw()
    m.gTickN = cbNum(m.gTickN) + 1
    if m.gTickN mod 12 = 0 then guideRender()
end sub

sub guideKey(k as String)
    if m.gZone = "chips"
        guideChipKey(k)
        return
    end if
    n = m.gList.count()
    if n = 0
        if k = "up" then navFocus()
        return
    end if
    old = m.gRow
    if k = "up"
        if m.gRow = 0
            m.gZone = "chips"
            guideRowDraw(m.gRow - m.gTopRow)
            guideChipsDraw()
            return
        end if
        m.gRow = m.gRow - 1
    else if k = "down"
        if m.gRow < n - 1 then m.gRow = m.gRow + 1
    else if k = "rw"
        m.gRow = cbClamp(m.gRow - 7, 0, n - 1)
    else if k = "ff"
        m.gRow = cbClamp(m.gRow + 7, 0, n - 1)
    else if k = "left"
        p = m.gFocP
        if p = invalid then p = chProg(m.gList[m.gRow], m.gTime)
        s = m.gTime - 1800
        if p <> invalid then s = p.start - 1
        lo = m.gT0now
        if perksOn() then lo = m.gT0now - 24 * 3600
        if s < lo
            toast("Catch Up TV (24 hours back) is a Cable Perks feature")
            return
        end if
        m.gTime = s
        if m.gTime < m.gT0
            m.gT0 = Int(m.gTime / 1800) * 1800
            guideRender()
            return
        end if
        guideRowRedraw()
        return
    else if k = "right"
        p = m.gFocP
        e = m.gTime + 1800
        if p <> invalid and p.start <= m.gTime and m.gTime < p.end then e = p.end + 1
        if e < cbNowSec() and m.gTime < cbNowSec() and p <> invalid and p.end > cbNowSec() then e = p.end + 1
        if e > m.gT0now + 10 * 86400 then return
        m.gTime = e
        if m.gTime >= m.gT0 + 7200
            m.gT0 = Int(m.gTime / 1800) * 1800 - 1800
            guideRender()
            return
        end if
        guideRowRedraw()
        return
    else if k = "ok"
        guideOk()
        return
    else if k = "menu" or k = "info"
        guideOptions()
        return
    else if k = "pp"
        if m.gList.count() > 0 then tune(m.gList[m.gRow])
        return
    else
        return
    end if
    if m.gRow < m.gTopRow or m.gRow > m.gTopRow + 6
        guideRender()
    else
        guideRowDraw(old - m.gTopRow)
        m.gFocP = invalid
        guideRowDraw(m.gRow - m.gTopRow)
        guideInfoDraw()
    end if
    guidePreviewArm()
end sub

sub guideRowRedraw()
    m.gFocP = invalid
    guideRowDraw(m.gRow - m.gTopRow)
    guideInfoDraw()
end sub

function guideBack() as Boolean
    if m.gZone = "chips"
        m.gZone = "rows"
        guideRender()
        return true
    end if
    if m.gT0 <> m.gT0now
        m.gT0 = m.gT0now
        m.gTime = cbNowSec()
        guideRender()
        return true
    end if
    return false
end function

sub guideChipKey(k as String)
    chs = guideChips()
    if k = "left" and m.gChipSel > 0
        m.gChipSel = m.gChipSel - 1
    else if k = "right" and m.gChipSel < chs.count() - 1
        m.gChipSel = m.gChipSel + 1
    else if k = "down"
        m.gZone = "rows"
        guideRender()
        return
    else if k = "up"
        navFocus()
        guideChipsDraw()
        return
    else if k = "ok"
        ck = chs[m.gChipSel].k
        if ck = "type"
            ctypeCycle()
        else
            m.pset.guidef = ck
            pdSave()
            if ck = "fav" and m.pd.fav.count() = 0 then toast("No favorites yet " + Chr(183) + " showing All Channels")
            if ck = "local" then toast(localLabel())
        end if
        m.gList = guideLineup(m.pset.guidef)
        m.gRow = 0
        m.gTopRow = 0
        guideRender()
        return
    else
        return
    end if
    guideChipsDraw()
end sub

' web cbCT cycle: All -> YouTube channels -> Live networks (Cable Perks)
sub ctypeCycle()
    if not perksOn()
        perksNag("Channel types")
        return
    end if
    v = ctype()
    if v = "all"
        m.pset.ctype = "yt"
    else if v = "yt"
        m.pset.ctype = "live"
    else
        m.pset.ctype = "all"
    end if
    pdSave()
    toast("Channel types: " + ctypeLabel())
end sub

sub guideOk()
    c = m.gList[m.gRow]
    p = m.gFocP
    now = cbNowSec()
    if p = invalid or (p.start <= now and now < p.end)
        tune(c)
        return
    end if
    if p.end <= now
        if not perksOn()
            perksNag("Catch Up TV")
            return
        end if
        if cbTrue(p.live) or not (p.kind = "mp4" or p.kind = "hls")
            if p.kind = "yt"
                launchYouTube(p.src)
                return
            end if
            toast("Catch Up works on Cable-programmed channels")
            return
        end if
        tune(c, {ts: now - p.start})
        return
    end if
    toggleReminder(c, p)
    guideRowRedraw()
end sub

sub guideOptions()
    c = m.gList[m.gRow]
    p = m.gFocP
    items = [{l: "Watch " + c.n + " " + c.name, a: "watch"}]
    if p <> invalid and p.start > cbNowSec()
        r = "Remind me"
        if hasReminder(c.id, p.start) then r = "Cancel reminder"
        items.push({l: r, a: "remind"})
    end if
    if p <> invalid and p.end <= cbNowSec() then items.push({l: "Catch Up from the start", a: "catch", lock: true})
    if p <> invalid and p.start <= cbNowSec() and cbNowSec() < p.end then items.push({l: "Start over", a: "startover", lock: true})
    if p <> invalid and p.kind <> "slate"
        rl = "Record"
        if isRecorded(c.id, p.start) then rl = "Cancel recording"
        items.push({l: rl, a: "rec"})
        if p.ex <> invalid and p.ex.sh <> invalid then items.push({l: "Record series: " + cbStr(p.ex.sh), a: "recser"})
    end if
    fl = "Add channel to Favorites"
    if isFav(c.id) then fl = "Remove from Favorites"
    items.push({l: fl, a: "fav"})
    items.push({l: "Hide this channel in the guide", a: "hide"})
    m.gOptP = p
    m.gOptC = c
    modalList(progTitle(p), c.n + " " + c.name, items, "guideOpt", 0)
end sub

sub guideModalDone(action as String, choice as Integer, value as Dynamic)
    if action <> "guideOpt" or choice < 0 then return
    a = value.a
    c = m.gOptC
    p = m.gOptP
    if a = "watch"
        tune(c)
    else if a = "remind"
        toggleReminder(c, p)
    else if a = "catch"
        m.gFocP = p
        guideOk()
    else if a = "startover"
        if not perksOn()
            perksNag("Start Over")
        else
            tune(c, {ts: cbNowSec() - p.start})
        end if
    else if a = "rec"
        toggleRecord(c, p)
    else if a = "recser"
        recordSeries(cbStr(p.ex.sh), c)
    else if a = "fav"
        toggleFav(c.id)
    else if a = "hide"
        m.pd.hide.push(c.id)
        pdSave()
        toast(c.name + " hidden " + Chr(183) + " Settings > Hidden channels brings it back")
        m.gList = guideLineup(m.pset.guidef)
        if m.gRow >= m.gList.count() then m.gRow = m.gList.count() - 1
    end if
    if m.mode = "guide" then guideRender()
end sub

' the preview follows the focused channel after a short pause (web #gprev)
sub guidePreviewArm()
    if m.gPrevT = invalid
        m.gPrevT = CreateObject("roSGNode", "Timer")
        m.gPrevT.duration = 1.4
        m.gPrevT.observeField("fire", "guidePreviewFire")
    end if
    m.gPrevT.control = "stop"
    m.gPrevT.control = "start"
end sub

sub guidePreviewFireRun()
    if m.mode <> "guide" or m.gList = invalid or m.gList.count() = 0 or m.modals.count() > 0 then return
    c = m.gList[m.gRow]
    if c.lock and not perksOn() then return
    previewPlay(c, "guide")
end sub

' ---------- live viewer counts (ViewersTask; same backend as the web's viewers.js) ----------
sub vwInit()
    m.vwN = {}
    m.vwOk = false
    m.vwT = CreateObject("roSGNode", "ViewersTask")
    m.vwT.observeField("rev", "vwOnCounts")
    m.vwT.ch = ""
    m.vwT.control = "run"
    m.vwTick = CreateObject("roSGNode", "Timer")
    m.vwTick.duration = 1
    m.vwTick.repeat = true
    m.vwTick.observeField("fire", "vwSync")
    m.vwTick.control = "start"
end sub

' tell the task which channel this Roku is watching ("" when not on live TV)
sub vwSyncRun()
    c = ""
    if m.vmode = "live" and m.playCh <> invalid then c = m.playCh.id
    ' On Demand playing: "od:<key>" plus what it is (ViewersTask sends c:"od" with these fields)
    if m.vmode = "vod" and m.vodItem <> invalid and m.vodItem.odk <> invalid
        c = m.vodItem.odk
        if m.vwT <> invalid and m.vwT.ch <> c then m.vwT.od = m.vodItem.od
    end if
    if m.vwT <> invalid and m.vwT.ch <> c then m.vwT.ch = c
end sub

' exact count for one channel (shown on every row, 0 included); "" until the backend has answered
function vwText(id as String) as String
    if m.vwOk <> true or m.vwN = invalid then return ""
    v = 0
    if m.vwN.DoesExist(id) then v = Int(m.vwN[id])
    s = v.toStr()
    if Len(s) > 3 then s = Left(s, Len(s) - 3) + "," + Right(s, 3)
    return Chr(9679) + " " + s
end function

sub vwOnCountsRun()
    m.vwOk = m.vwT.ok
    n = m.vwT.counts
    if n <> invalid then m.vwN = n
    if m.mode <> "guide" or m.gVwL = invalid then return
    for each k in m.gVwL
        e = m.gVwL[k]
        if e <> invalid and e.l <> invalid then e.l.text = vwText(e.id)
    end for
end sub

' 4.0 (web beta.js kidL hook): favorite channels pinned first in All Channels, in the order they were added
function guideLineup(f as String) as Object
    l = lineup(f)
    if f <> "all" or m.pd.fav.count() = 0 then return l
    fpos = {}
    j = 1
    for each id in m.pd.fav
        fpos[id] = j
        j = j + 1
    end for
    top = []
    rest = []
    for each c in l
        if fpos[c.id] <> invalid
            top.push({c: c, p: fpos[c.id]})
        else
            rest.push(c)
        end if
    end for
    if top.count() = 0 then return l
    top.SortBy("p")
    out = []
    for each x in top
        out.push(x.c)
    end for
    out.Append(rest)
    return out
end function
