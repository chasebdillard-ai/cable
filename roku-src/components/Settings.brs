' Cable Roku 3.0 Settings (web #settings): the same list, labels and values as the web app's TV settings.
' Each row opens an option sheet; changes save to the current profile (theme, captions...) or the device.

function setItems() as Object
    s = m.pset
    hid = m.pd.hide.count()
    pcv = "Off"
    if cbTrue(m.devset.pc) then pcv = "On"
    l = []
    l.push({k: "theme", l: "Theme / Cable Era", v: m.T.label})
    if m.T.id = "wizard" then l.push({k: "wizh", l: "Wizarding Week: House", v: wizHouseLabel()})
    ' 5.0.3: no Logo row: the Prism CABLE logo is the same in every theme (Chase, 2026-12-31)
    l.push({k: "local", l: "Local Smart Dial", v: localLabel() + " " + Chr(183) + " " + localChannels().count().toStr() + " stations"})
    l.push({k: "pip", l: "Picture-in-Picture (PiP)", v: "Off"})
    l.push({k: "ticker", l: "BottomLine Ticker", v: optLabel("ticker", s.ticker)})
    l.push({k: "start", l: "Start Cable on", v: optLabel("start", s.start)})
    l.push({k: "cc", l: "Closed captions", v: optLabel("cc", s.cc)})
    l.push({k: "bgaudio", l: "Background Audio Mode", v: optLabel("bgaudio", s.bgaudio)})
    l.push({k: "ambi", l: "Cinema Ambilight Glow", v: "OFF"})
    l.push({k: "pz", l: "Picture size", v: optLabel("pz", s.pz)})
    l.push({k: "sleep", l: "Sleep timer", v: sleepLabel()})
    l.push({k: "rlead", l: "Reminder alert", v: optLabel("rlead", s.rlead)})
    l.push({k: "showhid", l: "Hidden channels in the guide", v: optLabel("showhid", s.showhid) + " (" + hid.toStr() + ")"})
    l.push({k: "pc", l: "Parental controls", v: pcv})
    l.push({k: "ts", l: "Text size", v: optLabel("ts", s.ts)})
    l.push({k: "hc", l: "High contrast", v: optLabel("hc", s.hc)})
    l.push({k: "cs", l: "Caption size", v: optLabel("cs", s.cs)})
    l.push({k: "cb", l: "Caption background", v: optLabel("cb", s.cb)})
    l.push({k: "rm", l: "Reduce motion", v: optLabel("rm", s.rm)})
    l.push({k: "lite", l: "Cable Lite (faster on older Rokus)", v: optLabel("lite", liteVal())})
    l.push({k: "ver", l: "Cable version", v: m.version + " " + Chr(183) + " What" + Chr(8217) + "s new"})
    l.push({k: "prof", l: "Profiles " + Chr(183) + " Who's watching", v: pfCur().name + " " + Chr(183) + " Add more"})
    l.push({k: "sync", l: "Sync profiles to another device", v: "Code or backup"})
    l.push({k: "cwlink", l: "Link Cable Sync " + Chr(183) + " Continue Watching", v: cwLabel()})
    l.push({k: "wrapped", l: "Cable Wrapped " + Chr(183) + " so far", v: perksTag("")})
    l.push({k: "geeks", l: "Cable Geeks (stats for nerds)", v: perksTag(optLabel("geeks", b2i(m.geeksOn)))})
    l.push({k: "report", l: "Report a playback problem", v: perksTag("")})
    l.push({k: "ds", l: "Data Saver", v: dsLabel()})
    l.push({k: "flip", l: "Instant channel flips", v: optLabel("flip", s.flip)})
    l.push({k: "mvn", l: "Multiview layout", v: "2 pictures"})
    l.push({k: "ctype", l: "Channel types", v: ctypeLabel() + " channels " + perksTag("")})
    l.push({k: "remote", l: "Phone remote", v: "Pair"})
    l.push({k: "account", l: "Cable account " + Chr(183) + " Cable+", v: acctLabel()})
    l.push({k: "points", l: "Cable Points & Shop", v: ptsLabel()})
    l.push({k: "app", l: "Get the App / Watch on TV", v: ""})
    l.push({k: "donate", l: "Donate " + Chr(183) + " Cash App or Venmo", v: "$cableOfficial " + Chr(183) + " @OfficialCable"})
    l.push({k: "clrcw", l: "Clear Continue Watching", v: ""})
    l.push({k: "clrrec", l: "Clear recent channels", v: ""})
    nch = 0
    if m.CH <> invalid then nch = m.CH.count()
    nod = "62,196"
    if m.meta <> invalid then nod = cbNum(m.meta.n).toStr()
    l.push({k: "about", l: "About Cable", v: nch.toStr() + " channels " + Chr(183) + " " + nod + " On Demand"})
    return l
end function

function perksTag(v as String) as String
    if perksOn() then return v
    if v = "" then return Chr(183) + " Perks"
    return v + " " + Chr(183) + " Perks"
end function

' option sets: [value, label]
function setOpts(k as String) as Object
    if k = "ticker" then return [["all", "On " + Chr(183) + " All"], ["tv", "On " + Chr(183) + " Live TV only"], ["off", "Off"]]
    if k = "start" then return [["home", "Home"], ["tv", "Live TV"], ["guide", "Guide"], ["od", "On Demand"]]
    if k = "cc" then return [[0, "Off"], [1, "On"]]
    if k = "bgaudio" then return [[0, "OFF (Video)"], [1, "ON (Audio only)"]]
    if k = "pz" then return [["normal", "Normal"], ["zoom", "Zoom"], ["stretch", "Stretch"]]
    if k = "rlead" then return [[0, "When it starts"], [60, "1 minute before"], [300, "5 minutes before"]]
    if k = "showhid" then return [["hide", "Hide"], ["show", "Show"]]
    if k = "ts" then return [["normal", "Normal"], ["large", "Large"]]
    if k = "hc" then return [[0, "Off"], [1, "On"]]
    if k = "cs" then return [["small", "Small"], ["medium", "Medium"], ["large", "Large"]]
    if k = "cb" then return [["see", "See-through"], ["solid", "Solid black"], ["none", "None"]]
    if k = "rm" then return [["auto", "Follow device"], ["on", "On"], ["off", "Off"]]
    if k = "ds" then return [["auto", "Auto"], ["on", "On (lower quality)"], ["off", "Off"]]
    if k = "flip" then return [[0, "Off"], [1, "On"]]
    if k = "lite" then return [[0, "Off"], [1, "On (no animations)"]]
    if k = "geeks" then return [[0, "Off"], [1, "On"]]
    if k = "logo" then return [["auto", "Match theme"], ["new", "Cable (Porcelain)"], ["original", "Modern (Original)"], ["rust", "Rusted Steel"]]
    if k = "ctype" then return [["all", "All channels"], ["yt", "Cable channels"], ["live", "Live channels"]]
    if k = "wizh" then return [["", "Not sorted"], ["g", "Gryffindor"], ["s", "Slytherin"], ["r", "Ravenclaw"], ["h", "Hufflepuff"]]
    return []
end function

function optLabel(k as String, v as Dynamic) as String
    for each o in setOpts(k)
        if cbStr(o[0]) = cbStr(v) then return o[1]
    end for
    return cbStr(v)
end function

function liteVal() as Integer
    if liteOn() then return 1
    return 0
end function

function logoLabel() as String
    return optLabel("logo", m.devset.logo)
end function

function dsLabel() as String
    v = optLabel("ds", m.pset.ds)
    if m.pset.ds = "auto"
        if dataSaverOn() then v = v + " " + Chr(183) + " on now" else v = v + " " + Chr(183) + " off now"
    end if
    return v
end function

sub settingsShow()
    g = screenGroup("settings")
    previewStop()
    if not cbTrue(m.stBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.stG = g.createChild("Group")
        m.stBuilt = true
        m.stSel = 0
        m.stTop = 0
    end if
    metaNeed("settingsMetaReady")
    settingsRender()
end sub

sub settingsMetaReady()
    if m.mode = "settings" then settingsRender()
end sub

sub settingsRender()
    g = m.stG
    if g = invalid then return
    clearKids(g)
    mkLbl(g, "Settings", 96, 140, 1000, 54, "h", 800, 46, tc("txt"))
    items = setItems()
    vis = 10
    if m.stSel < m.stTop then m.stTop = m.stSel
    if m.stSel >= m.stTop + vis then m.stTop = m.stSel - vis + 1
    y = 216
    for i = m.stTop to m.stTop + vis - 1
        if i >= items.count() then exit for
        it = items[i]
        foc = (i = m.stSel and not m.navF)
        nm = "li"
        col = tc("li")
        vc = tc("txt2")
        if foc
            nm = "liF"
            col = tc("liF")
            vc = tc("liV")
        end if
        mkSurf(g, nm, 96, y, 1353, 74)
        mkLbl(g, it.l, 119, y, 760, 74, "b", 500, 22, col, "left", "center")
        mkLbl(g, it.v, 880, y, 546, 74, "b", 500, 20, vc, "right", "center")
        y = y + 84
    end for
    if m.stTop + vis < items.count() then mkLbl(g, Chr(9660), 752, 1050, 40, 24, "s", 400, 18, tc("mut"), "center")
end sub

sub settingsKey(k as String)
    n = setItems().count()
    if k = "up"
        if m.stSel = 0
            navFocus()
            settingsRender()
            return
        end if
        m.stSel = m.stSel - 1
    else if k = "down"
        if m.stSel < n - 1 then m.stSel = m.stSel + 1
    else if k = "rw"
        m.stSel = cbClamp(m.stSel - 10, 0, n - 1)
    else if k = "ff"
        m.stSel = cbClamp(m.stSel + 10, 0, n - 1)
    else if k = "ok" or k = "right"
        settingsOpen(setItems()[m.stSel].k)
        return
    else
        return
    end if
    settingsRender()
end sub

function settingsBack() as Boolean
    return false
end function

sub settingsOpen(k as String)
    m.stKey = k
    o = setOpts(k)
    if o.count() > 0 and k <> "geeks" and k <> "ctype" and k <> "showhid"
        cur = invalid
        if k = "logo" then cur = m.devset.logo else cur = m.pset[k]
        if k = "lite" then cur = liteVal()
        items = []
        for each x in o
            items.push({l: x[1], v: invalid, on: cbStr(x[0]) = cbStr(cur), val: x[0]})
        end for
        sub1 = ""
        if k = "bgaudio" then sub1 = "Audio only covers the picture and keeps the sound going (Roku can't play in the background after Cable closes)."
        if k = "ts" then sub1 = "Makes the text in Cable bigger."
        if k = "hc" then sub1 = "Brighter text on darker surfaces."
        if k = "wizh" then sub1 = "Wizarding Week: your house colours light up Cable on this profile."
        if k = "lite" then sub1 = "Turns off the animations (intro, pop-ups, the Cable Guide scroll and the ticker crawl) so Cable runs lighter on older Rokus."
        if k = "cs" or k = "cb" then sub1 = "Applies to programs that carry captions. Your Roku's own caption settings (Settings > Accessibility) can override these."
        modalList(setItems()[m.stSel].l, sub1, items, "set")
        return
    end if
    if k = "theme"
        themePicker()
    else if k = "local"
        smartDialMenu()
    else if k = "pip" or k = "ambi" or k = "mvn"
        notOnRoku(setItems()[m.stSel].l)
    else if k = "sleep"
        sleepMenu()
    else if k = "showhid"
        hiddenMenu()
    else if k = "pc"
        parentalMenu()
    else if k = "ver"
        modalInfo("Cable " + m.version + " for Roku", "New in 4.2: Cable Points & Shop (Settings > Cable Points & Shop, or the Cable account menu). Signed in, you earn points for opening Cable each day, finishing On Demand titles and watching live TV (every 30 minutes, with a Still watching? check every 6 hours), and trade them for Cable+ time, game boosts and more. Cable+ members earn double." + Chr(10) + Chr(10) + "New in 4.1: sign in to your Cable account with your phone (Settings > Cable account: go to watch.cable-tv.workers.dev/link or scan the code, then enter the code shown here). Cable+ on your account" + Chr(8212) + "a card subscription, Cable Points days or the Roku Beta Project gift" + Chr(8212) + "now turns Cable+ on here too, with the date it runs until. Cable+ codes still work." + Chr(10) + Chr(10) + "New in 4.0: the new Cable from the web, Fire TV and Google TV" + Chr(8212) + "a bouncing logo intro, the Porcelain look (navy, porcelain and gold, Inter and Sora type), personal profiles with their own accent color, a " + Chr(8220) + "Good evening" + Chr(8221) + " Home with Because you watched and your top genres, favorite channels first in the guide, a new On Demand (Featured, Movies, TV Shows, Kids; show, movie, genre, network, decade and actor pages) and instant, typo-tolerant search across channels, shows, movies, episodes, networks, genres and actors. The classic On Demand menus are one button away." + Chr(10) + Chr(10) + "Version " + m.version)
    else if k = "prof"
        introReopen()
    else if k = "sync"
        syncMenu()
    else if k = "cwlink"
        cwMenu()
    else if k = "wrapped"
        wrappedOpen()
    else if k = "geeks"
        geeksToggle()
        settingsRender()
    else if k = "report"
        reportProblem()
    else if k = "ctype"
        ctypeMenu()
    else if k = "remote"
        openPair()
    else if k = "account"
        acctMenu()
    else if k = "points"
        ptsOpen()
    else if k = "app"
        odGo("app", {})
    else if k = "donate"
        perksOpen()
    else if k = "clrcw"
        modalChoose("Clear Continue Watching?", "Your resume points for this profile are removed.", ["Cancel", "Clear"], "clrcw")
    else if k = "clrrec"
        modalChoose("Clear recent channels?", "", ["Cancel", "Clear"], "clrrec")
    else if k = "about"
        aboutOpen()
    end if
end sub

sub ctypeMenu()
    if not perksOn()
        perksNag("Channel types")
        return
    end if
    items = []
    for each x in setOpts("ctype")
        items.push({l: x[1], on: x[0] = ctype(), val: x[0]})
    end for
    m.stKey = "ctype"
    modalList("Channel types", "Show only Cable-programmed channels or only live channels in the guide, channel surfing and Home.", items, "set")
end sub

sub settingsModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "wizsort"
        wizSortDone(choice, value)
        return
    end if
    if action = "clrcw" and choice = 1
        cwClear()
        pdSave()
        toast("Continue Watching cleared")
    else if action = "clrrec" and choice = 1
        m.pd.recent = []
        pdSave()
        toast("Recent channels cleared")
    else if action = "set" and choice >= 0
        k = m.stKey
        v = value.val
        if k = "logo"
            m.devset.logo = v
            devSave()
            restyle()
        else if k = "lite"
            m.devset.lite = cbStr(v)
            devSave()
            tickerSync()
            if v = 1 then toast("Cable Lite on: no animations") else toast("Cable Lite off")
        else
            m.pset[k] = v
            pdSave()
            if k = "cc"
                ccApply()
            else if k = "ticker"
                tickerSync()
            else if k = "pz"
                zoomApply()
            else if k = "bgaudio"
                m.audioMode = (v = 1)
                slateDraw()
            else if k = "ts" or k = "hc"
                restyle()
            else if k = "wizh"
                themeSet(cbStr(m.pset.th5))
                restyle()
                if wizHouseLabel() <> "Not sorted yet" then toast("Welcome to " + wizHouseLabel() + "!")
            else if k = "cs" or k = "cb"
                captionStyleApply()
            else if k = "ctype"
                toast("Channel types: " + ctypeLabel())
            end if
        end if
    end if
    if m.mode = "settings" then settingsRender()
end sub

' ---------- Wizarding Week: the Sorting (once per profile after the intro, like the web) ----------
sub wizSortMaybe()
    if m.T = invalid or m.T.id <> "wizard" then return
    if cbStr(m.pset.wizh) <> "" or cbTrue(m.wizAsked) then return
    m.wizAsked = true
    m.wizT = CreateObject("roSGNode", "Timer")
    m.wizT.duration = 1.6
    m.wizT.observeField("fire", "wizSortAsk")
    m.wizT.control = "start"
end sub

sub wizSortAsk()
    if m.modals <> invalid and m.modals.count() > 0 then return
    if m.mode = "intro" then return
    items = [{l: "Gryffindor  " + Chr(183) + "  brave, daring", val: "g"}, {l: "Slytherin  " + Chr(183) + "  ambitious, cunning", val: "s"}, {l: "Ravenclaw  " + Chr(183) + "  clever, curious", val: "r"}, {l: "Hufflepuff  " + Chr(183) + "  loyal, kind", val: "h"}, {l: "Let the Hat decide", val: "?"}, {l: "Not now", val: "u"}]
    modalList("The Sorting", "Wizarding Week: pick your house and Cable lights up in its colours on this profile. Change it any time in Settings.", items, "wizsort", 4)
end sub

sub wizSortDone(choice as Integer, value as Dynamic)
    v = "u"
    if choice >= 0 and value <> invalid then v = cbStr(value.val)
    if v = "?"
        hk = ["g", "s", "r", "h"]
        v = hk[Int(Rnd(0) * 4)]
    end if
    m.pset.wizh = v
    pdSave()
    if v = "u"
        toast("You can be sorted any time in Settings")
        return
    end if
    themeSet(cbStr(m.pset.th5))
    restyle()
    toast(wizHouseLabel() + "!")
end sub


' ---------- About (5.0.1): the CABLE is ABLE lockup (pre-rendered from the logo's own letterforms), then the facts ----------
sub aboutOpen()
    modalCustom("about", aboutDraw, aboutKey, {})
end sub

sub aboutDraw(md as Object)
    g = md.body
    w = 1000
    x = Int((1920 - w) / 2)
    y = 300
    mkSurf(g, "panel", x, y, w, 480)
    ' 5.0.3: the same CABLE is ABLE lockup in every theme (the logo never changes)
    mkPoster(g, "pkg:/images/logo/cable-is-able.png", x + 140, y + 60, 720, 84)
    msg = "Free TV, the way it used to be. " + setItems()[setItems().count() - 1].v + "." + Chr(10) + Chr(10) + "watch.cable-tv.workers.dev" + Chr(10) + "Contact: OfficialCable@protonmail.com"
    mkPara(g, msg, x + 80, y + 190, w - 160, 0, "b", 400, 24, tc("txt2"), 6)
    bw = btnW("OK", "", 24)
    mkBtn(g, "OK", Int((1920 - bw) / 2), y + 480 - 40 - 64, 64, true, true, "", 24)
end sub

function aboutKey(md as Object, k as String) as Boolean
    if k = "ok" or k = "back" then modalDone(0, invalid)
    return true
end function
