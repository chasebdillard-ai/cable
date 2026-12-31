' Cable 5.0.2 selection / focus-routing tests (brs interpreter). The functions above this file are the channel's own
' (copied by bundle_route.py); below: mocks for what they call (players, screens, drawing) and a simulated remote that
' delivers keys the way SceneGraph does: the node that holds the focus first (a focused RowList / MarkupGrid uses
' arrows inside its bounds and OK itself and fires rowItemFocused / rowItemSelected), everything else bubbles to the
' scene's onKeyEvent (onKeyRun + p5FocusSync).
' What this can't prove: how the real RowList firmware behaves on Chase's Roku. That is what Dbg.brs logs.

sub main()
    m.fails = 0
    m.passes = 0
    testHomeRails(false)
    testHomeRails(true)
    testStraySelect()
    testGrid()
    testLook()
    print ""
    print "route tests: "; m.passes; " passed, "; m.fails; " failed"
    if m.fails > 0 then print "ROUTE TESTS FAILED"
end sub

sub ok(cond as Boolean, what as String)
    if cond
        m.passes = m.passes + 1
    else
        m.fails = m.fails + 1
        print "FAIL: "; what
    end if
end sub

' ---------- fixture ----------
sub setup(kind as String)
    m.top = CreateObject("roSGNode", "Group")
    m.top.id = "scene"
    m.top.addField("dialog", "node", false)
    m.mode = "p5"
    m.navF = false
    m.navG = CreateObject("roSGNode", "Group")
    m.navSel = 0
    m.navOn = "home"
    m.modals = []
    m.sleepOv = invalid
    m.sDlg = invalid
    m.T = {id: "prism"}
    m.opened = ""
    m.pd = {cw: {}}
    m.ox = {sh: [], mv: [], mvByCi: {}}
    for i = 0 to 9
        m.ox.sh.push(["Show " + i.toStr()])
        m.ox.mv.push([1000 + i, "Movie " + i.toStr()])
        m.ox.mvByCi[(1000 + i).toStr()] = i
    end for
    m.ox.sh[7] = ["The Mentalist"]
    g = m.top.createChild("Group")
    lst = g.createChild("Group")
    lst.id = "list"
    lst.addField("content", "node", false)
    lst.addField("jumpToRowItem", "array", false)
    inner = lst.createChild("Group")
    inner.id = "listInner"
    m.inner = inner
    root = CreateObject("roSGNode", "ContentNode")
    if kind = "rails"
        ' row 0: Continue Watching (one card: the 5.0.1 "Corey Feldman" card), then 3 rails of 6 / 10 / 4 cards
        cw = root.createChild("ContentNode")
        cw.title = "Continue Watching"
        cn = cw.createChild("P5Content")
        cn.setFields({kind: "cw", title: "Corey Feldman vs. The World", act: {cw: 1, ci: 555, pos: 60, hk: "m", hr: 3}})
        counts = [6, 10, 4]
        for r = 0 to counts.count() - 1
            row = root.createChild("ContentNode")
            for c = 0 to counts[r] - 1
                n = row.createChild("P5Content")
                n.title = "r" + (r + 1).toStr() + "c" + c.toStr()
                if (r + c) mod 2 = 0
                    n.act = {t: "m", ci: 1000 + c, n: "Movie " + c.toStr()}
                else
                    n.act = {t: "s", k: c, n: "Show " + c.toStr()}
                end if
            end for
        end for
    else
        for i = 0 to 29
            n = root.createChild("P5Content")
            n.title = "g" + i.toStr()
            n.act = {t: "m", ci: 1000 + (i mod 10), n: "Movie " + (i mod 10).toStr()}
        end for
    end if
    lst.content = root
    pg = {key: "home", g: g, list: lst, kind: kind, zone: "rails", hi: 0, btn: 0, types: [], hero: invalid, foc: [0, 0], gfoc: 0, gcols: 7, rowsN: root.getChildCount(), meta: {hero: [], hub: invalid}}
    if kind = "rails"
        pg.hero = {}
        pg.zone = "hero"
        pg.btns = [{a: "play", l: "Play", pri: true}, {a: "info", l: "More Info", pri: false}]
        pg.meta.hero = [{t: "s", k: 7, n: "The Mentalist"}]
    end if
    m.p5 = {tab: "home", stack: [pg]}
    m.sim = {r: 0, c: 0, i: 0}
    m.innerMode = false
    m.top.setFocus(true)
    p5FocusSync()
end sub

' ---------- the simulated remote ----------
function evOf(d as Dynamic) as Object
    return {d: d, getData: function() as Dynamic
        return m.d
    end function}
end function

sub press(key as String)
    pg = p5Top()
    l = pg.list
    if l <> invalid and l.isInFocusChain()
        if listKey(pg, key) then return
    end if
    onKeyRun(key)
    p5FocusSync()
    ' firmware variant: a focused RowList hands the focus to a node inside itself
    if m.innerMode and l <> invalid and l.hasFocus() then m.inner.setFocus(true)
end sub

' a focused list: true when it used the key itself
function listKey(pg as Object, key as String) as Boolean
    root = pg.list.content
    if pg.kind = "grid"
        n = root.getChildCount()
        i = m.sim.i
        cols = pg.gcols
        ni = i
        if key = "left" and (i mod cols) > 0 then ni = i - 1
        if key = "right" and (i mod cols) < cols - 1 and i + 1 < n then ni = i + 1
        if key = "down" and i + cols < n then ni = i + cols
        if key = "up" and i - cols >= 0 then ni = i - cols
        if key = "OK"
            onP5SelectRun(evOf(i))
            return true
        end if
        if ni = i then return false
        m.sim.i = ni
        onP5FocusRun(evOf(ni))
        return true
    end if
    r = m.sim.r
    c = m.sim.c
    nr = r
    nc = c
    if key = "up" and r > 0 then nr = r - 1
    if key = "down" and r < root.getChildCount() - 1 then nr = r + 1
    if key = "left" and c > 0 then nc = c - 1
    if key = "right" and c < root.getChild(r).getChildCount() - 1 then nc = c + 1
    if key = "OK"
        onP5SelectRun(evOf([r, c]))
        return true
    end if
    if nr = r and nc = c then return false
    if nr <> r
        ' a RowList keeps each row's own column; this fixture keeps it simple: clamp
        cnt = root.getChild(nr).getChildCount()
        if nc > cnt - 1 then nc = cnt - 1
    end if
    m.sim.r = nr
    m.sim.c = nc
    onP5FocusRun(evOf([nr, nc]))
    return true
end function

function actStr(a as Dynamic) as String
    if a = invalid then return ""
    if a.cw <> invalid then return "vod:" + a.ci.toStr()
    if a.t = "s" then return "show:" + a.k.toStr()
    if a.t = "m" then return "movie:" + m.ox.mvByCi[a.ci.toStr()].toStr()
    return "?"
end function

function marked(root as Object) as Integer
    n = 0
    for i = 0 to root.getChildCount() - 1
        ch = root.getChild(i)
        if ch.foc = true then n = n + 1
        if ch.getChildCount() > 0 then n = n + marked(ch)
    end for
    return n
end function

' ---------- tests ----------
sub testHomeRails(inner as Boolean)
    tag = ""
    if inner then tag = " [focus inside the list]"
    setup("rails")
    m.innerMode = inner
    pg = p5Top()
    l = pg.list
    ok(not l.isInFocusChain(), "home opens with the billboard owning the remote" + tag)
    ok(marked(l.content) = 0, "no card ring while the billboard has the remote" + tag)
    ' billboard Play -> the billboard's show, never a card
    press("OK")
    ok(m.opened = "play:s:7", "OK on Play plays the billboard title (got " + m.opened + ")" + tag)
    m.opened = ""
    ' More Info
    press("right")
    press("OK")
    ok(m.opened = "show:7", "OK on More Info opens the billboard title page (got " + m.opened + ")" + tag)
    m.opened = ""
    press("left")
    ' Down: the rails take the remote, the zone follows
    press("down")
    ok(pg.zone = "rails" and l.isInFocusChain(), "Down from the billboard gives the rails the remote" + tag)
    ok(marked(l.content) = 1 and l.content.getChild(0).getChild(0).foc = true, "the focused card (0,0) carries the ring" + tag)
    ' Up from the first rail: back to the billboard, and the list lets go (the 5.0.1 bug)
    press("up")
    ok(pg.zone = "hero", "Up from the first rail returns to the billboard" + tag)
    ok(not l.isInFocusChain(), "the list no longer holds the remote after Up" + tag)
    ok(marked(l.content) = 0, "no card ring after Up" + tag)
    press("OK")
    ok(m.opened = "play:s:7", "OK on Play after visiting the rails plays the billboard title, not Continue Watching (got " + m.opened + ")" + tag)
    m.opened = ""
    ' Up again: the top bar. Right to Live TV, OK -> Live TV
    press("up")
    ok(m.navF, "Up from the billboard focuses the top bar" + tag)
    ok(not l.isInFocusChain(), "list not focused while the top bar is" + tag)
    press("right")
    ok(m.navSel = 1, "Right in the bar moves to Live TV" + tag)
    press("OK")
    ok(m.opened = "tuneStart", "OK on Live TV starts Live TV, not a card (got " + m.opened + ")" + tag)
    m.opened = ""
    ' back on the page: Down from the bar -> billboard, Down -> rails; walk to several cards and open each
    m.navF = false
    m.mode = "p5"
    p5FocusSync()
    press("down")
    cases = [[1, 0], [1, 3], [2, 7], [3, 2], [2, 0], [0, 0]]
    for each want in cases
        ' walk there with the arrows
        guard = 0
        while (m.sim.r <> want[0] or m.sim.c <> want[1]) and guard < 40
            if m.sim.r < want[0]
                press("down")
            else if m.sim.r > want[0]
                press("up")
            else if m.sim.c < want[1]
                press("right")
            else
                press("left")
            end if
            guard = guard + 1
        end while
        ok(pg.zone = "rails", "zone stays rails while walking to " + want[0].toStr() + "," + want[1].toStr() + tag)
        n = l.content.getChild(want[0]).getChild(want[1])
        ok(n.foc = true and marked(l.content) = 1, "ring on exactly card " + want[0].toStr() + "," + want[1].toStr() + tag)
        m.opened = ""
        press("OK")
        ok(m.opened = actStr(n.act), "OK on card " + want[0].toStr() + "," + want[1].toStr() + " opens " + actStr(n.act) + " (got " + m.opened + ")" + tag)
    end for
    ' Back from the rails: billboard, then the bar; OK there is the bar's item, never a card
    press("down")
    press("back")
    ok(pg.zone = "hero" and m.navF and not l.isInFocusChain(), "Back from the rails: billboard + top bar, list let go" + tag)
    m.opened = ""
    press("OK")
    ok(m.opened = "" or Left(m.opened, 3) = "go:" or m.opened = "screenFocus", "OK on the bar after Back does not open a card (got " + m.opened + ")" + tag)
end sub

' a list event that arrives while the billboard or the bar owns the remote must not open the card
sub testStraySelect()
    setup("rails")
    pg = p5Top()
    l = pg.list
    ' firmware keeps the focus on the list by mistake while the page shows the billboard
    l.setFocus(true)
    m.opened = ""
    press("OK")
    ok(m.opened = "play:s:7", "a stray rowItemSelected while the billboard shows plays the billboard title (got " + m.opened + ")")
    ok(not l.isInFocusChain(), "after a stray select the scene owns the remote again")
    ' stray select while the bar shows: goes to the bar
    m.navF = true
    m.navSel = 1
    l.setFocus(true)
    m.opened = ""
    press("OK")
    ok(m.opened = "tuneStart", "a stray rowItemSelected while the top bar shows Live TV starts Live TV (got " + m.opened + ")")
    ' the list moves while it should not have the remote: the page switches to the rails so what you see is true
    m.navF = false
    pg.zone = "hero"
    l.setFocus(true)
    press("down")
    ok(pg.zone = "rails", "a list move while the billboard shows switches the page to the rails (mirror)")
    ok(marked(l.content) = 1, "and the moved-to card carries the ring")
end sub

sub testGrid()
    setup("grid")
    pg = p5Top()
    l = pg.list
    ok(l.isInFocusChain(), "a grid page gives the grid the remote")
    for each want in [3, 17, 29, 7, 0]
        guard = 0
        while m.sim.i <> want and guard < 40
            cur = m.sim.i
            if (cur mod 7) < (want mod 7)
                press("right")
            else if (cur mod 7) > (want mod 7)
                press("left")
            else if cur < want
                press("down")
            else
                press("up")
            end if
            guard = guard + 1
        end while
        n = l.content.getChild(want)
        ok(n.foc = true and marked(l.content) = 1, "grid ring on exactly item " + want.toStr())
        m.opened = ""
        press("OK")
        ok(m.opened = actStr(n.act), "grid OK on item " + want.toStr() + " opens " + actStr(n.act) + " (got " + m.opened + ")")
    end for
    ' Up from the top row: the top bar takes the remote, the grid lets go
    press("up")
    ok(m.navF and not l.isInFocusChain(), "Up from the grid's top row: top bar owns the remote")
    ok(marked(l.content) = 0, "no grid ring while the top bar owns the remote")
end sub

sub testLook()
    ok(p5Look(true, false, false).on, "look: the app's mark alone lights the card")
    ok(p5Look(false, true, true).on, "look: itemHasFocus with the list focused lights the card")
    ok(not p5Look(false, true, false).on, "look: itemHasFocus on an unfocused list does not")
    ok(not p5Look(false, false, true).on, "look: an unfocused card stays off")
    ok(p5Look(true, false, false).scale > 1.05, "look: focused card lifts")
    ' the real card component: itemHasFocus / the mark toggle the border (P5Item.xml + P5Item.brs in the brs root)
    it = CreateObject("roSGNode", "P5Item")
    if it = invalid
        ok(false, "P5Item component loads in brs")
        return
    end if
    c = CreateObject("roSGNode", "P5Content")
    c.setFields({kind: "poster", title: "X", img: ""})
    it.width = 184
    it.height = 276
    it.itemContent = c
    bd = it.getChild(it.getChildCount() - 1)
    ok(bd.subtype() = "Rectangle" and not bd.visible, "card border hidden when not focused")
    it.itemHasFocus = true
    ok(bd.visible, "itemHasFocus = true shows the border")
    it.rowListHasFocus = false
    ok(not bd.visible, "itemHasFocus on a list without the remote: border hidden")
    it.rowListHasFocus = true
    it.itemHasFocus = false
    ok(not bd.visible, "itemHasFocus = false hides the border")
    c.foc = true
    ok(bd.visible, "the app's mark (content foc) shows the border")
    c.foc = false
    ok(not bd.visible, "clearing the mark hides it")
end sub

' ---------- mocks (screens, players, drawing, debug) ----------
sub dbg(s as String)
end sub
sub dbgFocus(s as String)
end sub
sub dbgOv()
end sub
function dbgVal(d as Dynamic) as String
    return ""
end function
function cbStr(v as Dynamic) as String
    if v = invalid then return ""
    if type(v) = "roString" or type(v) = "String" then return v
    if type(v) = "roInt" or type(v) = "roInteger" or type(v) = "Integer" then return v.toStr()
    return ""
end function
function cbNum(v as Dynamic) as Dynamic
    if v = invalid then return 0
    return v
end function
function cbTrue(v as Dynamic) as Boolean
    return v = true
end function
function b2i(b as Boolean) as Integer
    if b then return 1
    return 0
end function
sub tween(node as Object, field as String, a as Dynamic, b as Dynamic, dur as Double, ease = "outCubic" as String)
end sub
sub p5HeroTimer(on as Boolean)
end sub
sub p5Info(pg as Object)
end sub
sub p5HeroBtns(pg as Object)
end sub
sub p5HeroSet(pg as Object)
end sub
sub p5PopRaw()
end sub
sub p5Push(key as String, title as String)
    m.opened = "push:" + key
end sub
sub p5Reveal(pg as Object)
end sub
sub navPaint()
end sub
sub screenFocusChanged()
end sub
sub tuneStart()
    m.opened = "tuneStart"
end sub
sub perksOpen()
    m.opened = "perks"
end sub
sub oxShow(o as Dynamic)
end sub
sub go(k as String, opt = invalid as Dynamic)
    m.opened = "go:" + k
end sub
sub goBack()
end sub
sub confirmExit()
    m.opened = "confirmExit"
end sub
function screenBack() as Boolean
    return false
end function
sub vodPlay(ci as Integer, pos as Double, ctx as Dynamic, hk as Dynamic, hr as Integer)
    m.opened = "vod:" + ci.toStr()
end sub
sub tune(c as Object)
    m.opened = "tune:" + cbStr(c.id)
end sub
function chById(id as String) as Dynamic
    return {id: id}
end function
sub toast(s as String, ms = 0 as Integer)
end sub
sub oxNeed(cb as String)
end sub
sub oxPlayDefault(it as Object)
    if it.kind = "s" then m.opened = "play:s:" + it.k.toStr() else m.opened = "play:m:" + it.j.toStr()
end sub
sub oxOpen(kind as String, k as Integer)
    m.opened = kind + ":" + k.toStr()
end sub
function typedChar(ch as String) as Boolean
    return true
end function
sub sleepKey(k as String)
end sub
sub modalKey(k as String)
end sub
sub introKey(k as String)
end sub
sub wakeUser()
end sub
sub homeKey(k as String)
end sub
sub guideKey(k as String)
end sub
sub odKey(k as String)
end sub
sub oxKey(k as String)
end sub
sub mineKey(k as String)
end sub
sub searchKey(k as String)
end sub
sub settingsKey(k as String)
end sub
sub liveKey(k as String)
end sub
sub vodKey(k as String)
end sub
function oxBack() as Boolean
    return false
end function
function odBack() as Boolean
    return false
end function
