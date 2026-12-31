' Cable Roku 3.0 features shared by every screen: reminders, Record / My DVR (scheduled archive programs saved as
' recordings that play from the start), series recordings, Catch Up list, sleep timer, BottomLine ticker, captions,
' picture size, Background Audio (audio-only) mode, Cable Geeks stats, Cable Wrapped, parental controls, hidden
' channels, Local Smart Dial, profile sync, and the modal router.

sub featuresInit()
    m.tsOff = 0
    m.paused = false
    m.pcOk = {}
    m.vmode = ""
    m.liveRetries = 0
    m.slateKind = ""
    m.geeksOn = false
    m.audioMode = (m.pset.bgaudio = 1)
    m.lastKeyAt = cbNowSec()
    m.remShown = {}
    m.remoteOpen = false
    m.miniOpen = false
    m.liveWait = ""
    m.detailsCi = -1
    m.numBuf = ""
    m.sleepAt = 0
    m.tickerHidden = false
    if m.devset.pc = invalid then m.devset.pc = false
    if m.devset.pcpin = invalid then m.devset.pcpin = ""
end sub

' the lineup is in: own channels, Movie Night reminders etc.
sub featuresLineup()
    perksAddOwn()
end sub

sub featuresTuned(c as Object)
    if m.wrCh <> invalid and m.wrCh <> c.id then m.wrBinge = 0
    m.wrCh = c.id
end sub

sub featuresTick(now as Double)
    remindersCheck(now)
    sleepCheck(now)
    wrappedTick(now)
    if m.tickClock <> invalid then m.tickClock.text = cbS(now)
    if m.geeksOn then geeksDraw()
    popupTick(now)
    cwTick(now)
end sub

' ---------- sponsor pop-up (guide.json "popup"; same times as web popup.js, keep the two in step) ----------
' 3-hour blocks (UTC-aligned); each block index hashed (LCG) to 2-3 pop-ups, one per equal slice, >= gap/2 from slice edges
function popNum(v as Dynamic, d as Double) as Double
    x = cbNum(v)
    if x > 0 then return x
    return d
end function

function popMod(x as Double, n as Double) as Double
    return x - Int(x / n) * n
end function

function popLcg(x as Double) as Double
    return popMod(x * 9301 + 49297, 233280)
end function

function popupTimes(k as Integer, c as Object) as Object
    secs = popNum(c.secs, 20)
    mn = Int(popNum(c.min, 2))
    mx = Int(popNum(c.max, 3))
    if mx < mn then mx = mn
    blk = Int(popNum(c.block, 10800))
    gap = popNum(c.gap, 2400)
    salt = Int(cbNum(c.salt))
    x = popMod(Cdbl(k) * 37 + salt, 233280)
    if x < 0 then x = x + 233280
    x = popLcg(x)
    n = mn + popMod(x, mx - mn + 1)
    L = Int(blk / n)
    mg = Int(gap / 2)
    span = L - 2 * mg - secs
    if span < 1 then span = 1
    out = []
    for i = 0 to n - 1
        x = popLcg(x)
        t = Cdbl(k) * blk + i * L + mg + popMod(x, span)
        ok = true
        if cbNum(c.start) > 0 and t < cbNum(c.start) then ok = false
        if cbNum(c.end) > 0 and t >= cbNum(c.end) then ok = false
        if ok then out.push(t)
    end for
    return out
end function

' start time of the pop-up airing at t, else 0
function popupAiring(t as Double, c as Object) as Double
    blk = Int(popNum(c.block, 10800))
    secs = popNum(c.secs, 20)
    k = Int(t / blk)
    for kk = k - 1 to k
        for each s in popupTimes(kk, c)
            if s <= t and t < s + secs then return s
        end for
    end for
    return 0
end function

function popGrpOn(g as Dynamic) as Boolean
    if g = invalid then return false
    return g.visible
end function

sub popupTick(now as Double)
    if m.popBoot = invalid then m.popBoot = now
    c = m.popup
    show = false
    ' 4.3.0: the What's New corner card (guide.json popup id "whatsnew", for 4.2.x) is redundant here: this build has the full pop-up
    if c <> invalid and cbStr(c.id) = "whatsnew" then c = invalid
    if c <> invalid and m.mode = "tv" and m.slot = "full" and m.vmode = "live"
        sk = 120
        if c.skip_load <> invalid then sk = cbNum(c.skip_load)
        busy = (now - m.popBoot < sk) or (m.modals.count() > 0)
        if popGrpOn(m.remoteG) or popGrpOn(m.miniG) or popGrpOn(m.detailsG) or popGrpOn(m.bannerG) or popGrpOn(m.numG) then busy = true
        if not busy and popupAiring(now, c) > 0 then show = true
    end if
    popupShow(show)
end sub

' lower-right corner of the full picture, 30% of its width (576 x 346), above the BottomLine ticker; no click on Roku
sub popupShow(v as Boolean)
    if not v
        if m.popG <> invalid then m.popG.visible = false
        m.popOn = false
        return
    end if
    if m.popG = invalid
        m.popG = m.ovl.createChild("Group")
        m.popG.id = "cpopG"
        m.popP = mkPoster(m.popG, "", 0, 0, 576, 346)
        m.popA = m.popG.createChild("Animation")
        m.popA.duration = 0.6
        m.popA.repeat = false
        fi = m.popA.createChild("FloatFieldInterpolator")
        fi.key = [0.0, 1.0]
        fi.keyValue = [0.0, 1.0]
        fi.fieldToInterp = "cpopG.opacity"
    end if
    u = cbStr(m.popup.img)
    if m.popP.uri <> u then m.popP.uri = u
    y = 1080 - 346 - 54
    if m.ticker <> invalid and m.ticker.visible then y = y - 53
    m.popG.translation = [1920 - 576 - 46, y]
    if not cbTrue(m.popOn)
        m.popOn = true
        m.popG.visible = true
        if liteOn()
            m.popG.opacity = 1
        else
            m.popG.opacity = 0
            m.popA.control = "start"
        end if
    end if
end sub

' ---------- modal router ----------
sub featureModalDone(action as String, choice as Integer, value as Dynamic)
    introModalDone(action, choice, value)
    guideModalDone(action, choice, value)
    odModalDone(action, choice, value)
    mineModalDone(action, choice, value)
    settingsModalDone(action, choice, value)
    perksModalDone(action, choice, value)
    acctModalDone(action, choice, value)
    ptsModalDone(action, choice, value)
    vodModalDone(action, choice)
    cwModalDone(action, choice, value)
    if action = "remAlert"
        if choice = 0 and m.remAlertC <> invalid then tune(m.remAlertC)
    else if action = "catch" and choice >= 0
        tune(m.playCh, {ts: cbNowSec() - value.p.start})
    else if action = "sleep" and choice >= 0
        sleepSet(value.v)
    else if action = "a18" and choice = 0
        yr = Int(Val(cbStr(value)))
        dt = CreateObject("roDateTime")
        if yr > 1900 and dt.GetYear() - yr >= 18
            m.devset.a18 = true
            devSave()
            toast("Confirmed 18+ on this Roku")
            if m.pcPend <> invalid
                if parentalOk(m.pcPend, m.pcPendAct, m.pcPend.id)
                    if m.mode = "tv" or m.pcPendAct = "tune" then tune(m.pcPend)
                end if
            end if
        else
            toast("Sorry, this channel is for adults 18 and older")
        end if
    else if action = "pcTune" and choice = 0
        if cbPinHash("cable-pin:", cbStr(value)) = m.devset.pcpin
            m.pcOk[m.pcPend.id] = true
            if m.mode = "tv" or m.pcPendAct = "tune" then tune(m.pcPend)
        else
            toast("Wrong PIN")
        end if
    else if action = "pcSet" and choice = 0
        m.devset.pcpin = cbPinHash("cable-pin:", cbStr(value))
        m.devset.pc = true
        devSave()
        toast("Parental controls on")
        if m.mode = "settings" then settingsRender()
    else if action = "pcMenu" and choice >= 0
        m.pcAct = value.a
        modalPin("Parental controls", "Enter your PIN.", "pcCheck")
    else if action = "pcCheck" and choice = 0
        if cbPinHash("cable-pin:", cbStr(value)) <> m.devset.pcpin
            toast("Wrong PIN")
        else if m.pcAct = "off"
            m.devset.pc = false
            devSave()
            toast("Parental controls off")
        else
            modalPin("New PIN", "Choose 4 new digits.", "pcSet")
        end if
        if m.mode = "settings" then settingsRender()
    else if action = "hidden" and choice >= 0
        if value.a = "mode"
            if m.pset.showhid = "show" then m.pset.showhid = "hide" else m.pset.showhid = "show"
        else
            i = cbIdxOf(m.pd.hide, value.id)
            if i >= 0 then m.pd.hide.Delete(i)
            toast("Back in the guide")
        end if
        pdSave()
        if m.mode = "settings" then settingsRender()
    else if action = "dial" and choice >= 0
        m.pset.local = value.id
        pdSave()
        toast("Local Smart Dial: " + localLabel())
        if m.mode = "settings" then settingsRender()
        if m.mode = "home" then homeRowsRefresh()
    else if action = "sync" and choice >= 0
        if value.a = "import"
            modalKbd("Sync code", "On your phone: Cable > Settings > Sync profiles > Show code. Type the 6-character code here.", "", "syncCode", {max: 8})
        else
            modalInfo("Sync profiles", "On your phone or computer open Cable, then Settings > Sync profiles to another device > Show code. Codes last 10 minutes. Profiles, their names and favorites come to this Roku.")
        end if
    else if action = "syncCode" and choice = 0
        syncStart(cbStr(value))
    end if
end sub

' ---------- reminders (web cbRem) ----------
function remKey(id as String, start as Double) as String
    return id + "_" + Int(start).toStr()
end function

function hasReminder(id as String, start as Double) as Boolean
    for each r in m.pd.rem
        if cbStr(r.ch) = id and Int(cbNum(r.start)) = Int(start) then return true
    end for
    return false
end function

sub removeReminder(id as String, start as Double)
    out = []
    for each r in m.pd.rem
        if not (cbStr(r.ch) = id and Int(cbNum(r.start)) = Int(start)) then out.push(r)
    end for
    m.pd.rem = out
    pdSave()
end sub

sub toggleReminder(c as Object, p as Object)
    if p = invalid then return
    if hasReminder(c.id, p.start)
        removeReminder(c.id, p.start)
        toast("Reminder removed")
        return
    end if
    m.pd.rem.push({ch: c.id, t: progTitle(p), start: Int(p.start), end: Int(p.end)})
    pdSave()
    lead = Int(cbNum(m.pset.rlead))
    w = "when it starts"
    if lead > 0 then w = (lead / 60).toStr() + " min before"
    toast(Chr(10003) + " Reminder set " + Chr(183) + " " + cbS(p.start) + " " + Chr(183) + " " + w)
end sub

sub remindersCheck(now as Double)
    if m.pd = invalid or m.pd.rem.count() = 0 then return
    lead = cbNum(m.pset.rlead)
    keep = []
    changed = false
    for each r in m.pd.rem
        s = cbNum(r.start)
        k = remKey(cbStr(r.ch), s)
        if now >= s - lead and now < cbNum(r.end) and m.remShown[k] = invalid and m.modals.count() = 0 and m.mode <> "intro"
            m.remShown[k] = true
            c = chById(cbStr(r.ch))
            if c <> invalid
                m.remAlertC = c
                w = "Starting now"
                if s > now then w = "Starting in " + cbD(s - now)
                if m.playCh = invalid or m.playCh.id <> c.id or m.mode <> "tv"
                    modalChoose(w + ": " + cbStr(r.t), c.n + " " + c.name + " " + Chr(183) + " " + cbC(s), ["Watch now", "Dismiss"], "remAlert")
                end if
            end if
        end if
        if cbNum(r.end) > now then keep.push(r) else changed = true
    end for
    if changed
        m.pd.rem = keep
        pdSave()
    end if
end sub

' ---------- Record / My DVR ----------
' A recording is the scheduled program saved with its source, so it plays from the start any time afterwards.
function isRecorded(id as String, start as Double) as Boolean
    return m.pd.dvr[remKey(id, start)] <> invalid
end function

function recordable(p as Object) as Boolean
    if p = invalid or cbTrue(p.live) then return false
    return p.kind = "mp4" or p.kind = "hls" or p.kind = "yt"
end function

sub toggleRecord(c as Object, p as Object)
    if p = invalid then return
    k = remKey(c.id, p.start)
    if m.pd.dvr[k] <> invalid
        m.pd.dvr.Delete(k)
        pdSave()
        toast("Recording canceled")
        return
    end if
    if not recordable(p)
        toast("Live feeds can" + Chr(8217) + "t be recorded on Roku " + Chr(183) + " Cable-programmed shows can")
        return
    end if
    m.pd.dvr[k] = dvrEntry(c, p)
    pdSave()
    if p.start > cbNowSec() then toast(Chr(9679) + " Recording scheduled " + Chr(183) + " " + cbDayLabel(p.start) + " " + cbS(p.start)) else toast(Chr(9679) + " Recorded " + Chr(183) + " in My DVR")
end sub

function dvrEntry(c as Object, p as Object) as Object
    return {ch: c.id, chn: c.n + " " + c.name, t: progTitle(p), start: Int(p.start), end: Int(p.end), src: p.src, kind: p.kind, so: p.so, sh: cbStr(p.ex.sh)}
end function

sub recordNow()
    if m.playCh = invalid then return
    p = m.liveP
    if p = invalid then p = chProg(m.playCh, cbNowSec())
    toggleRecord(m.playCh, p)
end sub

sub recordSeries(name as String, c as Dynamic)
    if name = "" then return
    if m.pd.ser[name] <> invalid
        m.pd.ser.Delete(name)
        pdSave()
        toast("Series recording stopped")
        return
    end if
    m.pd.ser[name] = Int(cbNowSec())
    pdSave()
    toast(Chr(9679) + Chr(9679) + " Recording every airing of " + name)
    for each id in m.chCache
        featuresOnFeed(id, m.chCache[id].j)
    end for
end sub

' scan a channel's schedule for series recordings (next 24 h); fill in My Stuff as feeds arrive
sub featuresOnFeed(id as String, j as Dynamic)
    if j <> invalid and m.pd <> invalid and m.pd.ser.count() > 0
        c = chById(id)
        if c <> invalid
            now = cbNowSec()
            n = 0
            for each p in cbProgs(j, now - 3600, now + 86400, c)
                nm = ""
                if p.ex <> invalid and p.ex.sh <> invalid then nm = cbStr(p.ex.sh)
                if nm = "" then nm = p.t
                if m.pd.ser[nm] <> invalid and recordable(p) and not isRecorded(id, p.start)
                    m.pd.dvr[remKey(id, p.start)] = dvrEntry(c, p)
                    n = n + 1
                end if
            end for
            if n > 0 then pdSave()
        end if
    end if
    if m.mode = "mine" then mineRender()
end sub

sub dvrPlay(key as String)
    d = m.pd.dvr[key]
    if d = invalid then return
    now = cbNowSec()
    if cbNum(d.start) > now
        toast("Records " + cbDayLabel(cbNum(d.start)) + " at " + cbC(cbNum(d.start)))
        return
    end if
    if not perksOn()
        perksNag("Record / DVR playback")
        return
    end if
    vodPlayRaw({t: cbStr(d.t), sub: cbStr(d.chn) + " " + Chr(183) + " recorded " + cbDayLabel(cbNum(d.start)), src: cbStr(d.src), kind: cbStr(d.kind), so: cbNum(d.so), dur: cbNum(d.end) - cbNum(d.start), art: cbArt(cbStr(d.src), "")}, 0)
end sub

' ---------- Catch Up (the last 24 hours on this channel) ----------
sub catchUpOpen()
    if not perksOn()
        perksNag("Catch Up TV")
        return
    end if
    c = m.playCh
    if c = invalid then return
    j = chGetAny(c.id)
    if j = invalid then return
    now = cbNowSec()
    l = []
    ps = cbProgs(j, now - 86400, now, c)
    for i = ps.count() - 1 to 0 step -1
        p = ps[i]
        if (p.kind = "mp4" or p.kind = "hls") and not cbTrue(p.live) and l.count() < 40 then l.push({l: progTitle(p), v: cbDayLabel(p.start) + " " + cbS(p.start), p: p})
    end for
    if l.count() = 0
        toast("Catch Up works on Cable-programmed channels")
        return
    end if
    modalList("Catch Up " + Chr(183) + " " + c.n + " " + c.name, "Replay anything from the last 24 hours. It plays on from there like live TV.", l, "catch", 0)
end sub

' ---------- sleep timer ----------
function sleepLabel() as String
    if m.sleepAt = invalid or m.sleepAt = 0 then return "Off"
    if m.sleepAt < 0 then return "End of program"
    return Int((m.sleepAt - cbNowSec()) / 60 + 0.99).toStr() + " min left"
end function

sub sleepMenu()
    l = [{l: "Off", v: 0}, {l: "15 minutes", v: 15}, {l: "30 minutes", v: 30}, {l: "45 minutes", v: 45}, {l: "1 hour", v: 60}, {l: "90 minutes", v: 90}, {l: "2 hours", v: 120}, {l: "End of this program", v: -1}]
    modalList("Sleep timer", "Cable stops and closes when the timer runs out (it asks first).", l, "sleep", 0)
end sub

sub sleepSet(v as Integer)
    if v = 0
        m.sleepAt = 0
        toast("Sleep timer off")
    else if v < 0
        m.sleepAt = -1
        toast("Sleep timer: end of this program")
    else
        m.sleepAt = cbNowSec() + v * 60
        toast("Sleep timer: " + v.toStr() + " min")
    end if
    if m.mode = "settings" then settingsRender()
end sub

sub sleepCheck(now as Double)
    if m.sleepAt = invalid or m.sleepAt = 0 then return
    due = false
    if m.sleepAt > 0 and now >= m.sleepAt then due = true
    if m.sleepAt < 0 and m.liveP <> invalid and now >= m.liveP.end - 5 then due = true
    if not due then return
    m.sleepAt = 0
    m.sleepLeft = 60
    if m.sleepOv = invalid
        m.sleepOv = m.toastRoot.createChild("Group")
        m.sleepT = CreateObject("roSGNode", "Timer")
        m.sleepT.duration = 1
        m.sleepT.repeat = true
        m.sleepT.observeField("fire", "sleepCount")
    end if
    m.sleepOv.visible = true
    p5FocusSync()
    sleepDraw()
    m.sleepT.control = "start"
end sub

sub sleepDraw()
    g = m.sleepOv
    clearKids(g)
    mkDim(g, 0.6)
    mkSurf(g, "panel", 560, 380, 800, 300)
    mkLbl(g, "Still watching?", 600, 420, 720, 50, "h", 800, 38, tc("txt"))
    mkPara(g, "The sleep timer is up. Cable turns off in " + m.sleepLeft.toStr() + " seconds. Press any button to keep watching.", 600, 486, 720, 90, "b", 400, 22, tc("txt2"), 3)
    mkBtn(g, "Keep watching", 600, 590, 64, true, true)
end sub

sub sleepCountRun()
    m.sleepLeft = m.sleepLeft - 1
    if m.sleepLeft <= 0
        m.sleepT.control = "stop"
        m.video.control = "stop"
        m.top.exitApp = true
        return
    end if
    sleepDraw()
end sub

sub sleepKey(k as String)
    m.sleepT.control = "stop"
    m.sleepOv.visible = false
    toast("Sleep timer off")
end sub

' ---------- BottomLine ticker (web #bline) ----------
sub tickerSync()
    v = "off"
    if m.pset <> invalid then v = m.pset.ticker
    show = false
    if not cbTrue(m.tickerHidden)
        if v = "all" and m.mode <> "intro" and m.mode <> "boot" and m.mode <> "" then show = true
        if v = "tv" and (m.mode = "tv" or m.mode = "vod") then show = true
    end if
    if m.mode = "vod" then show = false
    if not show
        if m.ticker <> invalid then m.ticker.visible = false
        return
    end if
    if m.ticker = invalid then tickerBuild()
    if m.ticker <> invalid then m.ticker.visible = true
end sub

sub tickerBuild()
    if m.CH = invalid then return
    g = CreateObject("roSGNode", "Group")
    m.top.insertChild(g, 3)
    m.ticker = g
    mkRect(g, 0, 1027, 1920, 53, cbAlpha(tc("bg"), 0.92))
    mkSurf(g, "head", 0, 1027, 1920, 53)
    clip = g.createChild("Group")
    clip.clippingRect = [300, 1027, 1560, 53]
    m.tickRun = clip.createChild("Group")
    m.tickRun.id = "tickRun"
    items = tickerItems()
    x = 0
    for each it in items
        bw = textW(it[0], "b", 800, 13) + 18
        mkShape(m.tickRun, "r6", x, 1041, bw, 24, it[2])
        mkLbl(m.tickRun, it[0], x, 1041, bw, 24, "b", 800, 13, "0xFFFFFFFF", "center", "center")
        tw = textW(it[1], "b", 600, 18)
        mkLbl(m.tickRun, it[1], x + bw + 12, 1027, tw + 4, 53, "b", 600, 18, tc("txt"), "left", "center")
        x = x + bw + 12 + tw + 40
        mkLbl(m.tickRun, Chr(8226), x - 26, 1027, 12, 53, "b", 600, 18, tc("mut"), "center", "center")
    end for
    m.tickW = x
    mkRect(g, 0, 1027, 300, 53, tc("now"))
    mkLbl(g, Chr(9679) + " BOTTOMLINE", 24, 1027, 200, 53, "b", 900, 15, "0xFFFFFFFF", "left", "center")
    m.tickClock = mkLbl(g, cbS(cbNowSec()), 196, 1027, 90, 53, "b", 800, 15, "0xFFFFFFFF", "center", "center")
    mkLbl(g, Chr(215), 1872, 1027, 40, 53, "b", 600, 22, tc("txt2"), "center", "center")
    if m.pset.rm <> "on" and not liteOn() and m.tickW > 0
        an = g.createChild("Animation")
        an.duration = (m.tickW + 1560) / 90
        an.repeat = true
        an.easeFunction = "linear"
        ip = an.createChild("Vector2DFieldInterpolator")
        ip.key = [0.0, 1.0]
        ip.keyValue = [[1860.0, 0.0], [300.0 - m.tickW, 0.0]]
        ip.fieldToInterp = "tickRun.translation"
        an.control = "start"
        m.tickAn = an
    else
        m.tickRun.translation = [310, 0]
    end if
end sub

' [badge, text, badge color]
function tickerItems() as Object
    out = []
    loc = localChannels()
    for each id in loc
        c = chById(id)
        if c <> invalid and out.count() < 4 then out.push(["CH " + c.n, c.name + " " + Chr(183) + " " + tagSub(c), "0x2A3A66FF"])
    end for
    if m.home3 <> invalid and type(m.home3.pre) = "roArray"
        now = cbNowSec()
        for each r in m.home3.pre
            if cbNum(r[0]) > now and out.count() < 10
                c = chById(cbStr(r[2]))
                if c <> invalid then out.push(["CH " + c.n, cbStr(r[3]) + " " + Chr(183) + " " + cbDayLabel(cbNum(r[0])) + " " + cbS(cbNum(r[0])), "0xE8173FFF"])
            end if
        end for
    end if
    k = 0
    for each c in m.CH
        if c.live and c.tag <> "" and out.count() < 14 and (k mod 37) = 0 then out.push(["CH " + c.n, c.name + " " + Chr(183) + " " + tagSub(c), "0x2A3A66FF"])
        k = k + 1
    end for
    if perksOn() then out.push(["PERKS", "Thanks for supporting Cable", "0x0DB14AFF"]) else out.push(["DONATE", "Cable Perks: " + perksPrice() + " unlocks Catch Up, DVR playback and more", "0x0DB14AFF"])
    return out
end function

sub tickerToggle()
    if m.ticker <> invalid and m.ticker.visible
        m.tickerHidden = true
        toast("Ticker hidden " + Chr(183) + " Settings > BottomLine Ticker")
    else
        m.tickerHidden = false
        if m.pset.ticker = "off" then m.pset.ticker = "tv"
        pdSave()
    end if
    tickerSync()
end sub

' ---------- captions / picture ----------
sub ccToggle()
    if m.pset.cc = 1 then m.pset.cc = 0 else m.pset.cc = 1
    pdSave()
    ccApply()
    if m.pset.cc = 1 then toast("Closed Captions ON") else toast("Closed Captions OFF")
end sub

sub ccApply()
    if m.pset.cc = 1 then m.video.globalCaptionMode = "On" else m.video.globalCaptionMode = "Off"
    captionStyleApply()
end sub

sub captionStyleApply()
    sz = "Medium"
    if m.pset.cs = "small" then sz = "Small"
    if m.pset.cs = "large" then sz = "Large"
    bo = "50%"
    if m.pset.cb = "solid" then bo = "100%"
    if m.pset.cb = "none" then bo = "0%"
    m.video.captionStyle = {"Text/Size": sz, "Background/Color": "Black", "Background/Opacity": bo}
end sub

sub zoomCycle()
    z = m.pset.pz
    if z = "normal"
        z = "zoom"
    else if z = "zoom"
        z = "stretch"
    else
        z = "normal"
    end if
    m.pset.pz = z
    pdSave()
    zoomApply()
    toast("Picture size: " + optLabel("pz", z))
end sub

function dataSaverOn() as Boolean
    return m.pset.ds = "on"
end function

sub audioModeToggle()
    m.audioMode = not (cbTrue(m.audioMode))
    m.pset.bgaudio = b2i(m.audioMode)
    pdSave()
    slateDraw()
    if m.audioMode then toast("Background Audio Mode: audio only") else toast("Background Audio Mode off")
end sub

sub notOnRoku(a as String)
    why = "Roku apps can't do this one."
    if a = "PiP" or Left(a, 7) = "Picture" then why = "Roku apps can show only one video at a time, so Picture-in-Picture isn't possible here. It's in the Cable web app on phones, Fire TV and Google TV."
    if a = "Multiview" or Left(a, 9) = "Multiview" then why = "Roku apps can play only one video at a time, so Multiview isn't possible here. Use the Cable web app on Fire TV, Google TV or a computer."
    if a = "Mixer" then why = "The Mixer plays several channels' sound at once, which needs more than one player. Roku apps get one."
    if a = "Ambilight" or Left(a, 6) = "Cinema" then why = "The Ambilight glow is drawn from the picture's colors, which Roku doesn't let apps read."
    if a = "Watch Party" or a = "Sync" then why = "Watch Party and Sync need the Cable web app (chat and synced playback). Start one on your phone and tune this Roku to the same channel."
    if a = "Voice" then why = "Use your Roku remote's voice button in Search (press the mic there), or type with the Roku mobile app's keyboard."
    modalInfo(a, why)
end sub

' ---------- Cable Geeks (stats for nerds) ----------
sub geeksToggle()
    if not perksOn()
        perksNag("Cable Geeks")
        return
    end if
    m.geeksOn = not m.geeksOn
    if m.geeksG = invalid then m.geeksG = m.toastRoot.createChild("Group")
    m.geeksG.visible = m.geeksOn
    if m.geeksOn
        if m.geeksT = invalid
            m.geeksT = CreateObject("roSGNode", "Timer")
            m.geeksT.duration = 1
            m.geeksT.repeat = true
            m.geeksT.observeField("fire", "geeksDraw")
        end if
        m.geeksT.control = "start"
        geeksDraw()
    else if m.geeksT <> invalid
        m.geeksT.control = "stop"
    end if
end sub

function geeksLines() as Object
    v = m.video
    l = []
    src = ""
    if v.content <> invalid then src = cbStr(v.content.url)
    host = src
    k = Instr(9, src, "/")
    if Left(src, 4) = "http" and k > 0 then host = Mid(src, 9, k - 9)
    if m.playCh <> invalid and m.vmode = "live" then l.push(["Channel", m.playCh.n + " " + m.playCh.name])
    if m.vmode = "vod" and m.vodItem <> invalid then l.push(["Program", m.vodItem.t])
    l.push(["State", v.state])
    l.push(["Source", host])
    if v.content <> invalid then l.push(["Format", cbStr(v.content.streamFormat)])
    si = v.streamInfo
    if si <> invalid
        if si.measuredBitrate <> invalid then l.push(["Connection", Int(cbNum(si.measuredBitrate) / 1000).toStr() + " kbps"])
        if si.streamBitrate <> invalid then l.push(["Stream bitrate", Int(cbNum(si.streamBitrate) / 1000).toStr() + " kbps"])
    end if
    sg = v.streamingSegment
    if sg <> invalid and sg.segBitrateBps <> invalid then l.push(["Segment", Int(cbNum(sg.segBitrateBps) / 1000).toStr() + " kbps"])
    if v.videoFormat <> invalid then l.push(["Video codec", cbStr(v.videoFormat)])
    if v.audioFormat <> invalid then l.push(["Audio codec", cbStr(v.audioFormat)])
    bs = v.bufferingStatus
    if bs <> invalid and bs.percentage <> invalid then l.push(["Buffer", Int(cbNum(bs.percentage)).toStr() + "%"])
    l.push(["Position", cbL(v.position) + " / " + cbL(v.duration)])
    if m.tsOff > 0 then l.push(["Behind live", cbL(m.tsOff)])
    l.push(["Dropped frames", "not reported by Roku"])
    di = CreateObject("roDeviceInfo")
    l.push(["Device", di.GetModelDisplayName() + " " + Chr(183) + " " + di.GetVideoMode()])
    return l
end function

sub geeksDrawRun()
    if m.geeksG = invalid or not m.geeksOn then return
    g = m.geeksG
    clearKids(g)
    l = geeksLines()
    h = 70 + l.count() * 30
    mkRect(g, 1300, 130, 560, h, "0x000000C8")
    mkLbl(g, "CABLE GEEKS", 1324, 146, 400, 26, "b", 900, 18, "0x7CFF9BFF")
    y = 184
    for each x in l
        mkLbl(g, x[0], 1324, y, 200, 26, "m", 400, 16, "0xB8C2DDFF")
        mkLbl(g, cbStr(x[1]), 1520, y, 330, 26, "m", 700, 16, "0xFFFFFFFF")
        y = y + 30
    end for
end sub

sub reportProblem()
    if not perksOn()
        perksNag("Report a playback problem")
        return
    end if
    l = geeksLines()
    t = []
    for each x in l
        t.push(x[0] + ": " + cbStr(x[1]))
    end for
    modalInfo("Report a playback problem", "Send these details to OfficialCable@protonmail.com (or DM @OfficialCable) and say what went wrong:" + Chr(10) + Chr(10) + cbJoin(t, Chr(10)))
end sub

' ---------- Cable Wrapped (wrapped.js) ----------
sub wrappedTick(now as Double)
    if m.video.state <> "playing" then return
    if m.mode <> "tv" and m.mode <> "vod" then return
    sh = ""
    cid = ""
    if m.vmode = "live" and m.playCh <> invalid
        cid = m.playCh.id
        if m.liveP <> invalid
            sh = m.liveP.t
            if cbTrue(m.liveP.live) and cbTrue(m.liveP.fill) then sh = ""
        end if
    else if m.vmode = "vod" and m.vodItem <> invalid
        sh = m.vodItem.t
        k = Instr(1, sh, ": ")
        if k > 0 then sh = Left(sh, k - 1)
    end if
    wrappedAdd(cid, sh, 5)
end sub

sub wrappedAdd(cid as String, sh as String, sec as Integer)
    w = m.pd.wr
    if w.sec = invalid
        w.sec = 0
        w.ch = {}
        w.sh = {}
        w.binge = 0
        w.days = 0
        w.since = Int(cbNowSec())
    end if
    w.sec = w.sec + sec
    if cid <> ""
        if w.ch[cid] = invalid then w.ch[cid] = 0
        w.ch[cid] = w.ch[cid] + sec
    end if
    if sh <> ""
        if w.sh[sh] = invalid then w.sh[sh] = 0
        w.sh[sh] = w.sh[sh] + sec
    end if
    m.wrBinge = cbNum(m.wrBinge) + sec
    if m.wrBinge > cbNum(w.binge) then w.binge = m.wrBinge
    d = Int((cbNowSec() + cbEtOffset(cbNowSec())) / 86400)
    if cbNum(w.lastDay) <> d
        w.lastDay = d
        w.days = cbNum(w.days) + 1
    end if
    capAA(w.ch, 12, 0)
    capAA(w.sh, 12, 0)
    m.wrSaveN = cbNum(m.wrSaveN) + 1
    if m.wrSaveN mod 12 = 0 then pdSave()
end sub

function wrTop(aa as Object, n as Integer) as Object
    l = []
    for each k in aa
        l.push({k: k, v: cbNum(aa[k])})
    end for
    l.SortBy("v", "r")
    while l.count() > n
        l.Pop()
    end while
    return l
end function

sub wrappedOpen()
    if not perksOn()
        perksNag("Cable Wrapped")
        return
    end if
    modalCustom("wrapped", wrappedDraw, wrappedKey, {})
end sub

sub wrappedDraw(md as Object)
    g = md.body
    w = m.pd.wr
    mkSurf(g, "panel", 260, 90, 1400, 900)
    mkLbl(g, "Cable Wrapped " + Chr(183) + " so far", 300, 126, 1000, 50, "h", 900, 42, tc("txt"))
    mkLbl(g, pfCur().name + Chr(8217) + "s year on Cable. It fills in as you watch.", 300, 184, 1200, 30, "b", 400, 22, tc("txt2"))
    hrs = cbNum(w.sec) / 3600
    stats = [[Str(Int(hrs * 10) / 10).Trim(), "hours watched"], [Int(cbNum(w.days)).toStr(), "days with Cable"], [cbD(cbNum(w.binge)), "longest binge"]]
    for i = 0 to 2
        x = 300 + i * 440
        mkSurf(g, "card", x, 240, 420, 150)
        mkLbl(g, stats[i][0], x, 258, 420, 70, "h", 900, 58, tc("accent"), "center")
        mkLbl(g, stats[i][1], x, 334, 420, 30, "b", 600, 21, tc("txt2"), "center")
    end for
    mkLbl(g, "Top channels", 300, 420, 600, 34, "b", 800, 26, tc("txt"))
    mkLbl(g, "Top shows", 980, 420, 600, 34, "b", 800, 26, tc("txt"))
    y = 470
    tch = wrTop(w.ch, 5)
    if tch.count() = 0 then mkLbl(g, "Watch some TV and your top channels show up here.", 300, y, 640, 30, "b", 400, 20, tc("mut"))
    for i = 0 to tch.count() - 1
        c = chById(tch[i].k)
        nm = tch[i].k
        if c <> invalid then nm = c.n + "  " + c.name
        mkLbl(g, (i + 1).toStr() + ".  " + nm, 300, y + i * 56, 520, 40, "b", 700, 23, tc("txt"))
        mkLbl(g, cbD(tch[i].v), 820, y + i * 56, 120, 40, "b", 500, 19, tc("txt2"), "right")
    end for
    tsh = wrTop(w.sh, 5)
    for i = 0 to tsh.count() - 1
        mkLbl(g, (i + 1).toStr() + ".  " + tsh[i].k, 980, y + i * 56, 520, 40, "b", 700, 23, tc("txt"))
        mkLbl(g, cbD(tsh[i].v), 1500, y + i * 56, 120, 40, "b", 500, 19, tc("txt2"), "right")
    end for
    mkBtn(g, "Done", 300, 890, 64, true, true)
end sub

function wrappedKey(md as Object, k as String) as Boolean
    if k = "ok"
        modalDone(0, invalid)
        return true
    end if
    if k = "back" then return false
    return true
end function

' ---------- parental controls (web xa "cable-pin:") ----------
function isMature(c as Object) as Boolean
    for each x in ["Horror", "True Crime", "Crime", "MMA", "Combat", "Wrestling", "Boxing", "PPV", "Cult", "Adult"]
        if cbInList(c.g, x) then return true
    end for
    return cbInList(c.cat, "ppv") or cbInList(c.cat, "wrestling")
end function

function parentalOk(c as Object, act as String, arg as String) as Boolean
    if cbTrue(c.adult) and pfIsKids()
        toast("That channel isn" + Chr(8217) + "t in the Kids lineup")
        return false
    end if
    if cbTrue(c.adult) and not adOn()
        m.pcPend = c
        m.pcPendAct = act
        adAsk()
        return false
    end if
    if cbTrue(c.adult) and not cbTrue(m.devset.a18)
        m.pcPend = c
        m.pcPendAct = act
        modalPin("Adults only " + Chr(183) + " 18+", c.name + " has nudity and strong sexual content. Enter the year you were born.", "a18")
        return false
    end if
    if pfIsKids() and not c.kids and not (m.kidOk <> invalid and cbTrue(m.kidOk[c.id]))
        toast("That channel isn" + Chr(8217) + "t in the Kids lineup")
        return false
    end if
    if cbTrue(m.devset.pc) and isMature(c) and not cbTrue(m.pcOk[c.id])
        m.pcPend = c
        m.pcPendAct = act
        modalPin("Parental controls", "Enter the PIN to watch " + c.n + " " + c.name + ".", "pcTune")
        return false
    end if
    return true
end function

sub parentalMenu()
    if not cbTrue(m.devset.pc) or m.devset.pcpin = ""
        modalPin("Parental controls", "Choose a 4-digit PIN. Mature channels (horror, crime, wrestling, combat sports, PPV) then need it.", "pcSet")
        return
    end if
    modalList("Parental controls", "On. Mature channels need your PIN.", [{l: "Turn off", a: "off"}, {l: "Change PIN", a: "pin"}], "pcMenu", 0)
end sub

sub hiddenMenu()
    l = []
    mv = "Show hidden channels in the guide"
    if m.pset.showhid = "show" then mv = "Hide hidden channels in the guide"
    l.push({l: mv, a: "mode"})
    if m.pd.hide.count() > 0 then l.push({hd: "Hidden channels " + Chr(183) + " OK to bring back"})
    for each id in m.pd.hide
        c = chById(id)
        if c <> invalid then l.push({l: c.n + "  " + c.name, a: "unhide", id: id})
    end for
    modalList("Hidden channels in the guide", "Hide a channel from the guide with " + Chr(10033) + " on its row.", l, "hidden", 0)
end sub

' ---------- Local Smart Dial (smartdial.js markets) ----------
function localMarket() as Dynamic
    if m.meta = invalid or type(m.meta.markets) <> "roArray" then return invalid
    id = cbStr(m.pset.local)
    for each mk in m.meta.markets
        if cbStr(mk[0]) = id then return mk
    end for
    for each mk in m.meta.markets
        if cbStr(mk[0]) = "nat" then return mk
    end for
    return invalid
end function

function localChannels() as Object
    mk = localMarket()
    if mk <> invalid then return mk[3]
    if m.meta = invalid then metaNeed("homeMetaReady")
    return ["local8s", "cbsnews247", "nbcnewsnow", "abcnewslive", "livenow", "pbs", "weatherchannel", "foxweather"]
end function

function localLabel() as String
    mk = localMarket()
    if mk = invalid then return "National, US"
    return cbStr(mk[1]) + ", " + cbStr(mk[2])
end function

sub smartDialMenu()
    if m.meta = invalid
        metaNeed("settingsMetaReady")
        toast("Loading cities" + Chr(8230))
        return
    end if
    l = []
    for each mk in m.meta.markets
        l.push({l: cbStr(mk[1]) + ", " + cbStr(mk[2]), v: mk[3].count().toStr() + " stations", on: cbStr(mk[0]) = cbStr(m.pset.local) or (cbStr(m.pset.local) = "nat" and cbStr(mk[0]) = "nat"), id: cbStr(mk[0])})
    end for
    modalList("Local Smart Dial", "Pick your city for local news, weather and sports stations on Home and the guide's Local chip.", l, "dial")
end sub

' ---------- profile sync (SyncTask: the web app's encrypted sync payload) ----------
sub syncMenu()
    modalList("Sync profiles", "Bring your Cable profiles and favorites from your phone or computer to this Roku.", [{l: "Enter a sync code", a: "import"}, {l: "Where do I get a code?", a: "how"}], "sync", 0)
end sub

sub syncStart(code as String)
    code = UCase(code.Trim())
    if Len(code) < 4 then return
    toast("Syncing" + Chr(8230))
    m.syncT = CreateObject("roSGNode", "SyncTask")
    m.syncT.code = code
    m.syncT.observeField("done", "onSyncDone")
    m.syncT.control = "run"
end sub

sub onSyncDoneRun()
    t = m.syncT
    if t = invalid then return
    if t.error <> ""
        modalInfo("Sync profiles", "That didn" + Chr(8217) + "t work (" + t.error + "). Check the code and try again.")
        return
    end if
    n = 0
    for each p in t.profiles
        if m.pf.list.count() >= 8 then exit for
        nm = cbStr(p.name)
        ex = invalid
        for each q in m.pf.list
            if q.name = nm then ex = q
        end for
        if ex = invalid
            m.pf.n = cbNum(m.pf.n) + 1
            k = m.pf.list.count()
            ex = {id: "p" + Int(m.pf.n).toStr() + "s", name: nm, av: (k * 3 + 2) mod 20, col: m.COL[k mod 8], kids: cbTrue(p.kids)}
            m.pf.list.push(ex)
        end if
        d = cbRegGet("cable3", "p_" + ex.id)
        if type(d) <> "roAssociativeArray" then d = {}
        if type(d.fav) <> "roArray" then d.fav = []
        if type(p.fav) = "roArray"
            for each f in p.fav
                if cbIdxOf(d.fav, f) < 0 then d.fav.push(cbStr(f))
            end for
        end if
        if ex.id = m.pf.act
            m.pd.fav = d.fav
            pdSave()
        else
            cbRegPut("cable3", "p_" + ex.id, d)
        end if
        n = n + 1
    end for
    pfSave()
    modalInfo("Sync profiles", n.toStr() + " profile(s) synced with their favorites.")
end sub
