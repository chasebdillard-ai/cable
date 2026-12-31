' Cable for Roku 3.0 main scene: boot, screens, the shared picture, key routing, clock, toasts.
sub init()
    info = CreateObject("roAppInfo")
    m.base = info.GetValue("feed_base")
    if m.base = "" then m.base = "https://watch.cable-tv.workers.dev/roku/v2/"
    if Right(m.base, 1) <> "/" then m.base = m.base + "/"
    m.site = "https://watch.cable-tv.workers.dev/"
    m.perksUrl = info.GetValue("perks_url")
    if m.perksUrl = "" then m.perksUrl = m.site + "perks.json"
    ' "4.0.2" straight from the manifest (GetVersion() pads the build number)
    m.version = info.GetValue("major_version") + "." + info.GetValue("minor_version") + "." + info.GetValue("build_version")
    if m.version = ".." then m.version = info.GetVersion()
    m.top.backgroundColor = "0x050A1FFF"
    m.top.backgroundURI = ""

    m.bg = m.top.findNode("bg")
    m.vlayer = m.top.findNode("vlayer")
    m.vblack = m.top.findNode("vblack")
    m.video = m.top.findNode("video")
    m.vover = m.top.findNode("vover")
    m.scrRoot = m.top.findNode("screens")
    m.ovl = m.top.findNode("overlays")
    m.modRoot = m.top.findNode("modals")
    m.toastRoot = m.top.findNode("toasts")
    m.tasks = {}
    m.scr = {}
    m.mode = "boot"
    m.prevModes = []
    m.navF = false
    m.modals = []
    dbgInit()

    uiInit()
    storeInit()
    themeSet(cbStr(m.pset.th5))
    applyBg()

    m.tick = CreateObject("roSGNode", "Timer")
    m.tick.duration = 5
    m.tick.repeat = true
    m.tick.observeField("fire", "onTick")
    m.tick.control = "start"

    videoInit()
    featuresInit()
    perksInit()
    acctInit()
    ptsInit()
    ptsCheckin()
    startRemote()
    dataInit()
    vwInit()
    m.top.setFocus(true)
    introStart()
end sub

sub applyBg()
    if m.T.id = "wizard"
        m.bg.uri = "pkg:/images/wiz/bg.jpg"
        m.top.backgroundColor = m.T.cv.bg
        return
    end if
    m.bg.uri = "pkg:/images/bg/bg_" + m.T.id + ".jpg"
    m.top.backgroundColor = tc("bg")
    if cbTrue(m.T.gen)
        m.bg.uri = ""
        m.top.backgroundColor = m.T.cv.bg
    end if
end sub

' rebuild every screen in the new theme (theme / logo / text size changes)
sub restyle()
    applyBg()
    clearKids(m.scrRoot)
    m.scr = {}
    m.fontCache = {}
    navDestroy()
    liveDestroyOverlays()
    md = m.mode
    if md = "tv" or md = "vod"
        ' overlays rebuild themselves when shown
    else if md <> "boot" and md <> "intro"
        m.mode = ""
        go(md)
    end if
end sub

' ---------- screens ----------
' modes: home | tv | guide | od | mine | search | perks (Donors modal over the last screen) | settings | vod
sub go(md as String, opt = invalid as Dynamic)
    ' 5.0 Prism: Home / Movies / TV Shows / Hubs are one screen ("p5", Prism.brs) with a tab; the bar highlights the tab
    navMd = md
    p5tab = ""
    if md = "home" or md = "movies" or md = "shows" or md = "hubs"
        p5tab = p5TabOf(md)
        md = "p5"
    else if md = "p5"
        p5tab = "home"
        if m.p5 <> invalid and m.p5.tab <> "" then p5tab = m.p5.tab
        navMd = p5NavKey(p5tab)
    end if
    if m.mode = "p5" and md <> "p5" then p5Hide()
    if m.mode <> md and m.mode <> "" and m.mode <> "boot" and m.mode <> "intro"
        m.prevModes.push(m.mode)
        if m.prevModes.count() > 12 then m.prevModes.Shift()
    end if
    leaving = m.mode
    if leaving = "tv" and md <> "tv" then liveHideOverlays()
    if leaving = "vod" and md <> "vod" then vodLeave()
    if leaving = "od" then m.odWasClassic = cbTrue(m.odClassic)
    m.mode = md
    for each k in m.scr
        m.scr[k].visible = (k = md)
    end for
    navSet(navMd)
    if md = "p5"
        p5Show(p5tab, opt)
    else if md = "home"
        homeShow()
    else if md = "guide"
        guideShow()
    else if md = "od"
        ' 4.0: the new On Demand (Odx.brs); the classic menus open for menu keys and "Classic menus"
        if opt <> invalid and (opt.key <> invalid or cbTrue(opt.classic)) then m.odClassic = true
        if opt = invalid or opt.ox <> invalid then m.odClassic = false
        ' Back into On Demand (from a program, another screen) lands where it was, classic menus included
        if opt <> invalid and cbTrue(opt.back) and m.odWasClassic <> invalid then m.odClassic = m.odWasClassic
        if cbTrue(m.odClassic)
            if m.scr["odx"] <> invalid then m.scr["odx"].visible = false
            odShow(opt)
        else
            oxShow(opt)
        end if
    else if md = "mine"
        mineShow(opt)
    else if md = "search"
        searchShow(opt)
    else if md = "settings"
        settingsShow()
    else if md = "tv"
        liveShow()
    else if md = "vod"
        vodShow()
    end if
    tickerSync()
    remoteInfo(remoteState())
    p5FocusSync()
end sub

function screenGroup(name as String) as Object
    g = m.scr[name]
    if g = invalid
        g = m.scrRoot.createChild("Group")
        m.scr[name] = g
    end if
    g.visible = true
    return g
end function

' web Fa(): back to the previous screen (Home when there is none)
sub goBack()
    while m.prevModes.count() > 0
        p = m.prevModes.Pop()
        if p <> m.mode and p <> "vod"
            m.mode = m.mode
            cur = m.mode
            go(p, {back: true})
            if m.prevModes.count() > 0 and m.prevModes[m.prevModes.count() - 1] = cur then m.prevModes.Pop()
            return
        end if
    end while
    if m.mode <> "p5" then go("home")
end sub

' ---------- the one picture ----------
sub videoInit()
    m.video.observeField("state", "onVideoState")
    m.video.observeField("position", "onVideoPos")
    m.video.notificationInterval = 1
    m.audio = m.top.createChild("Audio")
    m.audio.observeField("state", "onAudioState")
    m.slot = "none"
end sub

' slot: full | home | guide | od | none (x, y, w, h like the web's .pvslot boxes)
sub placeVideo(slot as String)
    m.slot = slot
    r = invalid
    if slot = "full"
        r = [0, 0, 1920, 1080]
    else if slot = "home"
        r = [925, 170, 899, 505]
    else if slot = "guide"
        r = [1352, 125, 472, 266]
    else if slot = "od"
        r = [973, 186, 851, 478]
    end if
    if r = invalid
        m.vlayer.visible = false
        return
    end if
    m.vlayer.visible = true
    m.vlayer.translation = [r[0], r[1]]
    m.video.width = r[2]
    m.video.height = r[3]
    m.vblack.width = r[2]
    m.vblack.height = r[3]
    m.vblack.visible = true
    m.video.visible = true
    pvLayout(r[2], r[3], slot = "full")
    zoomApply()
    cgSync()
    nwSync()
end sub

' ---------- clock / ticks ----------
sub onTickRun()
    now = cbNowSec()
    navClock(now)
    if m.mode = "guide" then guideTick(now)
    if m.mode = "home" then homeTick(now)
    if m.mode = "p5" then p5Tick(now)
    if m.mode = "tv" then liveTick(now)
    if m.mode = "od"
        if cbTrue(m.odClassic) then odTick(now) else oxTick(now)
    end if
    if m.mode = "vod" then vodTick(now)
    featuresTick(now)
    ptsTick(now)
    cgSync()
    cgTick(now)
    nwSync()
    nwTick(now)
end sub

' ---------- toast (web #toast) ----------
sub toast(msg as String, ms = 2600 as Integer)
    if m.toastG = invalid
        m.toastG = m.toastRoot.createChild("Group")
        m.toastBg = mkSurf(m.toastG, "chip", 0, 0, 100, 52)
        m.toastL = mkLbl(m.toastG, "", 0, 0, 0, 52, "b", 600, 22, tc("txt"), "center", "center")
        m.toastT = CreateObject("roSGNode", "Timer")
        m.toastT.observeField("fire", "toastHide")
    end if
    w = textW(msg, "b", 600, 22) + 56
    if w > 1500 then w = 1500
    x = (1920 - w) / 2
    setSurf(m.toastBg, "chip", x, 82, w, 52)
    m.toastL.translation = [x, 82]
    m.toastL.width = w
    m.toastL.font = fnt("b", 600, 22)
    m.toastL.color = tc("txt")
    m.toastL.text = msg
    m.toastG.visible = true
    m.toastT.control = "stop"
    m.toastT.duration = ms / 1000
    m.toastT.control = "start"
end sub

sub toastHideRun()
    if m.toastG <> invalid then m.toastG.visible = false
end sub

' ---------- JSON / text fetch ----------
sub fetchJson(url as String, tag as String, cb as String, nocache = false as Boolean)
    t = CreateObject("roSGNode", "FeedTask")
    t.url = url
    t.tag = tag
    t.nocache = nocache
    t.observeField("done", cb)
    m.tasks[tag] = t
    t.control = "run"
end sub

sub fetchText(url as String, tag as String, cb as String)
    t = CreateObject("roSGNode", "FeedTask")
    t.url = url
    t.tag = tag
    t.raw = true
    t.nocache = true
    t.observeField("done", cb)
    m.tasks[tag] = t
    t.control = "run"
end sub

function takeTask(ev as Object) as Object
    t = ev.getRoSGNode()
    if t <> invalid then m.tasks.Delete(t.tag)
    return t
end function

' ---------- keys ----------
' Roku keys -> the web app's key names (app.js $i / Yi): up down left right ok back pp ff rw last menu digits
function mapKey(key as String) as String
    if key = "OK" then return "ok"
    if key = "play" then return "pp"
    if key = "fastforward" then return "ff"
    if key = "rewind" then return "rw"
    if key = "replay" then return "last"
    if key = "options" then return "menu"
    if key = "channelUp" then return "chup"
    if key = "channelDown" then return "chdn"
    if key = "info" then return "info"
    return key
end function

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return true
    ' 4.0.2: a runtime error inside any screen's key handling shows a toast and recovers instead of halting
    r = true
    try
        dbgKey(key)
        r = onKeyRun(key)
    catch e
        cbCrash(e, "key " + key)
    end try
    ' 5.0: hand the key focus to the Prism list or back to the scene after whatever the key did
    try
        p5FocusSync()
        dbgOv()
    catch e2
        cbCrash(e2, "focus")
    end try
    return r
end function

function onKeyRun(key as String) as Boolean
    k = mapKey(key)
    if Left(key, 4) = "Lit_"
        ch = Mid(key, 5)
        return typedChar(ch)
    end if
    if m.sleepOv <> invalid and m.sleepOv.visible
        sleepKey(k)
        return true
    end if
    if m.modals.count() > 0
        modalKey(k)
        return true
    end if
    if m.mode = "intro" or m.mode = "boot"
        introKey(k)
        return true
    end if
    wakeUser()
    if m.navF
        navKey(k)
        return true
    end if
    if k = "back" and m.mode = "p5"
        if p5Back() then return true
        ' a tab's first page: Home asks before leaving, the other tabs go to Home
        if m.p5 <> invalid and m.p5.tab <> "home"
            go("home")
        else
            confirmExit()
        end if
        return true
    end if
    if k = "back" and (m.mode = "home" or m.mode = "guide" or m.mode = "od" or m.mode = "mine" or m.mode = "search" or m.mode = "settings")
        if screenBack() then return true
        ' the web app keeps running: Back on Home asks before leaving like a TV app
        if m.mode = "home"
            confirmExit()
            return true
        end if
        goBack()
        return true
    end if
    if m.mode = "p5"
        p5Key(k)
    else if m.mode = "home"
        homeKey(k)
    else if m.mode = "guide"
        guideKey(k)
    else if m.mode = "od"
        if cbTrue(m.odClassic) then odKey(k) else oxKey(k)
    else if m.mode = "mine"
        mineKey(k)
    else if m.mode = "search"
        searchKey(k)
    else if m.mode = "settings"
        settingsKey(k)
    else if m.mode = "tv"
        liveKey(k)
    else if m.mode = "vod"
        vodKey(k)
    end if
    return true
end function

' screen-local Back (e.g. leave the guide's chip row, OD sub menu); true when handled
function screenBack() as Boolean
    if m.mode = "od"
        if not cbTrue(m.odClassic) then return oxBack()
        if odBack() then return true
        ' leaving the classic menus goes back to the new On Demand
        m.odClassic = false
        oxShow(invalid)
        return true
    end if
    if m.mode = "search" then return searchBack()
    if m.mode = "guide" then return guideBack()
    if m.mode = "mine" then return mineBack()
    if m.mode = "settings" then return settingsBack()
    if m.mode = "home" then return homeBack()
    return false
end function

' characters typed on a keyboard (Roku mobile app / phone remote): digits tune, letters search
function typedChar(ch as String) as Boolean
    if m.modals.count() > 0
        modalType(ch)
        return true
    end if
    if m.mode = "search"
        searchType(ch)
        return true
    end if
    a = Asc(ch)
    if a >= 48 and a <= 57 and m.mode <> "od"
        numEntry(ch)
        return true
    end if
    if m.mode <> "intro" and m.mode <> "boot" and ((a >= 65 and a <= 90) or (a >= 97 and a <= 122))
        go("search", {q: ch})
        return true
    end if
    return true
end function

sub confirmExit()
    modalChoose("Leave Cable?", "Your profiles, favorites and settings stay on this Roku.", ["Stay", "Leave Cable"], "exitApp")
end sub

sub onModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "exitApp" and choice = 1 then m.top.exitApp = true
    if action = "upnext"
        upNextDone(m.unMd, choice)
        m.unMd = invalid
        return
    end if
    featureModalDone(action, choice, value)
end sub

' state the phone remote shows
function remoteState() as String
    if m.mode = "tv" and m.playCh <> invalid then return cbStr(m.playCh.n) + " " + m.playCh.name
    if m.mode = "vod" and m.vodItem <> invalid then return m.vodItem.t
    return "Cable on Roku"
end function
