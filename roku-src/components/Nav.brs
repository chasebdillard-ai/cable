' Cable Roku 3.0 top bar (web #nav): logo, Home / Live TV / Guide / On Demand / My Stuff / Search / Donors / Settings, clock.
' The bar is part of every browse screen; Up from a screen's top row moves focus into it (m.navF).

function navItems() as Object
    ' 5.0 Prism: Home / Movies / TV Shows / Hubs (Prism.brs) replace the old Home and On Demand entries
    if m.T <> invalid and m.T.id = "prism" then return [{k: "home", l: "Home", ic: "home"}, {k: "tv", l: "Live TV", ic: "live"}, {k: "guide", l: "Guide", ic: "guide"}, {k: "movies", l: "Movies", ic: "od"}, {k: "shows", l: "TV Shows", ic: "od"}, {k: "hubs", l: "Hubs", ic: "od"}, {k: "mine", l: "My Stuff", ic: "mine"}, {k: "search", l: "", ic: "search"}, {k: "perks", l: "Donors", ic: "mine"}, {k: "settings", l: "", ic: "set"}]
    return [{k: "home", l: "Home", ic: "home"}, {k: "tv", l: "Live TV", ic: "live"}, {k: "guide", l: "Guide", ic: "guide"}, {k: "od", l: "On Demand", ic: "od"}, {k: "mine", l: "My Stuff", ic: "mine"}, {k: "search", l: "Search", ic: "search"}, {k: "perks", l: "Donors", ic: "mine"}, {k: "settings", l: "Settings", ic: "set"}]
end function

sub navBuild()
    if m.navG <> invalid then return
    ' keep the bar above the screens but below overlays / modals
    m.navG = CreateObject("roSGNode", "Group")
    m.top.insertChild(m.navG, 3)
    m.navSel = 0
    m.navOn = ""
    navDraw()
end sub

sub navDestroy()
    if m.navG <> invalid then m.top.removeChild(m.navG)
    m.navG = invalid
end sub

sub navDraw()
    if m.navG = invalid then return
    clearKids(m.navG)
    if m.T.id = "prism"
        navDrawPrism()
        return
    end if
    mkRect(m.navG, 0, 0, 1920, 114, cbAlpha(tc("bg"), 0.0))
    mkPoster(m.navG, logoUri(), 96, 41, 186, 61)
    x = 317
    items = navItems()
    m.navX = []
    for i = 0 to items.count() - 1
        it = items[i]
        tw = textW(it.l, "b", 600, 21)
        w = 22 + 25 + 10 + tw + 22
        on = (it.k = m.navOn)
        foc = (m.navF and i = m.navSel)
        col = tc("nav")
        if on then col = tc("navOn")
        if foc
            mkSurf(m.navG, "btnF", x, 46, w, 50)
            col = tc("focus")
        else if on
            mkSurf(m.navG, "navOn", x, 46, w, 50)
        end if
        mkIcon(m.navG, it.ic, x + 22, 59, 25, col)
        mkLbl(m.navG, it.l, x + 57, 46, tw + 4, 50, "b", 600, 21, col, "left", "center")
        m.navX.push(x)
        x = x + w + 7
    end for
    m.navClockL = mkLbl(m.navG, cbC(cbNowSec()), 1524, 56, 300, 30, "b", 600, 22, tc("clock"), "right")
    if perksOn()
        mkLbl(m.navG, perksBadge(), 1524, 88, 300, 22, "b", 700, 15, tc("accent"), "right")
    end if
end sub

' md: the screen now showing ("" hides the bar: TV, On Demand player, intro)
sub navSet(md as String)
    if md = "tv" or md = "vod" or md = "" or md = "intro"
        if m.navG <> invalid then m.navG.visible = false
        m.navF = false
        return
    end if
    navBuild()
    m.navG.visible = true
    m.navOn = md
    items = navItems()
    for i = 0 to items.count() - 1
        if items[i].k = md then m.navSel = i
    end for
    m.navF = false
    navDraw()
end sub

' a screen hands focus up to the bar
sub navFocus()
    if m.navG = invalid then return
    m.navF = true
    items = navItems()
    for i = 0 to items.count() - 1
        if items[i].k = m.navOn then m.navSel = i
    end for
    navDraw()
    screenFocusChanged()
end sub

sub navKey(k as String)
    items = navItems()
    if k = "left" and m.navSel > 0
        m.navSel = m.navSel - 1
        navDraw()
    else if k = "right" and m.navSel < items.count() - 1
        m.navSel = m.navSel + 1
        navDraw()
    else if k = "down" or k = "back"
        m.navF = false
        navDraw()
        screenFocusChanged()
        if k = "back" and m.mode <> "home" then goBack()
    else if k = "ok"
        it = items[m.navSel]
        m.navF = false
        if it.k = "tv"
            tuneStart()
        else if it.k = "perks"
            navDraw()
            perksOpen()
        else if it.k = "od" and m.mode = "od" and (cbTrue(m.odClassic) or (m.oxStack <> invalid and m.oxStack.count() > 1))
            ' On Demand again from inside it: back to its main page
            navDraw()
            m.odClassic = false
            if m.oxStack <> invalid then m.oxStack = [m.oxStack[0]]
            oxShow(invalid)
        else if it.k = m.mode
            navDraw()
            screenFocusChanged()
        else
            go(it.k)
        end if
    else if k = "pp" or k = "menu"
        m.navF = false
        navDraw()
    end if
end sub

sub navClock(now as Double)
    if m.navClockL <> invalid then m.navClockL.text = cbC(now)
end sub

' let the screen redraw its focus ring when the bar takes or gives focus
sub screenFocusChanged()
    if m.mode = "home" then homeDrawFocus()
    if m.mode = "p5"
        pg = p5Top()
        if pg <> invalid and pg.hero <> invalid and pg.btns <> invalid then p5HeroBtns(pg)
    end if
    if m.mode = "guide" then guideRender()
    if m.mode = "od"
        if cbTrue(m.odClassic) then odRender() else oxRender()
    end if
    if m.mode = "mine" then mineRender()
    if m.mode = "search" then searchRender()
    if m.mode = "settings" then settingsRender()
end sub

' 5.0 Prism bar: the Prism logo, text tabs (Search and Settings as icons), a magenta pill on focus, the current tab
' underlined in the Prism gradient. Same keys and items order as navItems().
sub navDrawPrism()
    mkPoster(m.navG, logoUri(), 96, 46, 170, 35, "scaleToFit")
    x = 300
    items = navItems()
    m.navX = []
    for i = 0 to items.count() - 1
        it = items[i]
        on = (it.k = m.navOn)
        foc = (m.navF and i = m.navSel)
        col = "0xB4ADC4FF"
        if on then col = "0xF7F5FAFF"
        if it.l = ""
            w = 56
            if foc
                mkShape(m.navG, "pill", x, 40, w, 48, "0xFF2E7EFF")
                col = "0xFFFFFFFF"
            end if
            mkIcon(m.navG, it.ic, x + 15, 52, 26, col)
        else
            tw = textW(it.l, "b", 700, 22)
            w = tw + 36
            if foc
                mkShape(m.navG, "pill", x, 40, w, 48, "0xFF2E7EFF")
                col = "0xFFFFFFFF"
            end if
            mkLbl(m.navG, it.l, x + 18, 40, tw + 4, 48, "b", 700, 22, col, "left", "center")
            if on and not foc then mkPoster(m.navG, "pkg:/images/p5/btn_pri.png", x + 18, 90, tw, 4, "scaleToFill")
        end if
        m.navX.push(x)
        x = x + w + 6
    end for
    m.navClockL = mkLbl(m.navG, cbC(cbNowSec()), 1524, 50, 300, 30, "b", 600, 22, "0xB4ADC4FF", "right")
    if perksOn()
        mkLbl(m.navG, perksBadge(), 1524, 82, 300, 22, "b", 700, 15, "0xFF2E7EFF", "right")
    end if
end sub
