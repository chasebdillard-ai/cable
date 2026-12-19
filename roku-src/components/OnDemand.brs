' Cable Roku 3.0 On Demand (web #od): the cable-box style menu tree from od3/m/<key>.json, with the same labels,
' icons, counts and order as the web app; preview / poster and info on the right; DONATE badge.
' Menu items: {l, ic, c, k (sub menu), go (action), info "Title|line|line", ch (channel), art, show, logo} | {hd} |
' [label, duration, catalog index, kid flag] (a program row).

sub odShow(opt as Dynamic)
    g = screenGroup("od")
    if not cbTrue(m.odBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.odHeadG = g.createChild("Group")
        m.odListG = g.createChild("Group")
        m.odSideG = g.createChild("Group")
        m.odBuilt = true
        m.odStack = [{key: "root", sel: 0, top: 0}]
    end if
    if opt <> invalid and opt.key <> invalid
        m.odStack.push({key: opt.key, sel: 0, top: 0})
    end if
    odOpenTop()
end sub

function odCur() as Object
    return m.odStack[m.odStack.count() - 1]
end function

sub odOpenTop()
    s = odCur()
    menuNeed(s.key, "odMenuReady")
    odRender()
end sub

sub odMenuReady(key as String)
    if m.mode = "od" and odCur().key = key
        odFixSel()
        odRender()
    end if
end sub

sub odMenuFail(key as String, er as String)
    if m.mode = "od" and odCur().key = key
        toast("Couldn" + Chr(8217) + "t open that menu")
        if m.odStack.count() > 1 then m.odStack.Pop()
        odRender()
    end if
end sub

' the items as shown (Kids profiles see only kid-friendly rows; Kids root keeps the kid menus)
function odItems() as Object
    if odCur().key = "cw" then cwMenuBuild()
    mn = m.menus[odCur().key]
    if mn = invalid then return []
    src = mn.items
    if odCur().key = "root" then src = cwRootItems(src)
    if not pfIsKids() then return src
    out = []
    for each it in src
        if type(it) = "roArray"
            if it.count() < 4 or cbNum(it[3]) = 1 then out.push(it)
        else if odCur().key = "root"
            if it.hd <> invalid or cbStr(it.go) = "guide" or cbStr(it.go) = "search" or cbStr(it.k) = "cat_kids" or cbStr(it.k) = "cw" or cbStr(it.go) = "favs" then out.push(it)
        else
            out.push(it)
        end if
    end for
    return out
end function

sub odFixSel()
    s = odCur()
    it = odItems()
    if s.sel >= it.count() then s.sel = it.count() - 1
    if s.sel < 0 then s.sel = 0
    while s.sel < it.count() - 1 and odIsHd(it[s.sel])
        s.sel = s.sel + 1
    end while
end sub

function odIsHd(it as Dynamic) as Boolean
    return type(it) = "roAssociativeArray" and it.hd <> invalid
end function

sub odRender()
    if m.odHeadG = invalid then return
    s = odCur()
    mn = m.menus[s.key]
    ' head
    h = m.odHeadG
    clearKids(h)
    mkLbl(h, "On", 96, 129, 60, 40, "h", 800, 35, tc("txt"))
    mkLbl(h, "Demand", 152, 129, 160, 40, "h", 800, 35, tc("accent"))
    cr = []
    for each x in m.odStack
        mm = m.menus[x.key]
        if mm <> invalid then cr.push(cbStr(mm.title))
    end for
    mkLbl(h, cbJoin(cr, "  " + Chr(8250) + "  "), 312, 131, 1401, 30, "b", 600, 22, tc("crumb"))
    m.odClockL = mkLbl(h, cbC(cbNowSec()), 1524, 131, 300, 30, "b", 600, 22, tc("mut"), "right")
    mkLbl(h, Chr(9650) + Chr(9660) + " Select   OK Choose   " + Chr(10033) + " Options   " + Chr(9664) + " Back", 96, 1000, 1500, 26, "b", 400, 17, tc("mut"))
    mkShape(h, "pill", 1714, 1002, 110, 30, "0x0DB14AFF")
    mkLbl(h, "$ DONATE", 1714, 1002, 110, 30, "b", 800, 13, "0xFFFFFFFF", "center", "center")
    ' list
    g = m.odListG
    clearKids(g)
    if mn = invalid
        mkLbl(g, "Loading" + Chr(8230), 122, 211, 700, 30, "b", 600, 22, tc("mut"))
        odSideDraw(invalid)
        return
    end if
    items = odItems()
    if items.count() = 0
        mkLbl(g, "Nothing here yet.", 122, 211, 700, 30, "b", 600, 22, tc("mut"))
    end if
    vis = 10
    if s.sel < s.top then s.top = s.sel
    if s.sel >= s.top + vis then s.top = s.sel - vis + 1
    if s.top > 0 and odIsHd(items[s.top]) = false and s.top = s.sel and s.sel > 0 and odIsHd(items[s.sel - 1]) then s.top = s.sel - 1
    y = 192
    for i = s.top to s.top + vis - 1
        if i >= items.count() then exit for
        it = items[i]
        foc = (i = s.sel and not m.navF)
        if odIsHd(it)
            mkLbl(g, UCase(cbStr(it.hd)), 122, y + 30, 760, 30, "b", 800, 17, tc("mut"))
        else
            nm = "odItem"
            col = tc("od")
            ic = tc("mut")
            if foc
                nm = "odSel"
                col = tc("odSel")
                ic = "0x4A5163FF"
            end if
            mkSurf(g, nm, 100, y, 814, 65)
            lab = ""
            cnt = ""
            icon = Chr(9654)
            if type(it) = "roArray"
                lab = cbStr(it[0])
                cnt = cbStr(it[1])
                ci = Int(cbNum(it[2]))
                if m.pd.cw[ci.toStr()] <> invalid then icon = Chr(9679)
            else
                lab = cbStr(it.l)
                if it.c <> invalid then cnt = cbStr(it.c)
                if it.ic <> invalid then icon = cbStr(it.ic)
                if icon = "rd" then icon = Chr(9679)
                if cbStr(it.go) = "favshow" and it.show <> invalid and isFavShow(showName(Int(cbNum(it.show)))) then lab = Chr(9733) + " In Favorites"
                if cbStr(it.go) = "recseries" and it.show <> invalid and m.pd.ser[showName(Int(cbNum(it.show)))] <> invalid then lab = Chr(9679) + Chr(9679) + " Series recording on"
            end if
            mkLbl(g, icon, 118, y, 34, 65, "s", 400, 20, ic, "center", "center")
            mkLbl(g, lab, 164, y, 650 - 8 * Len(cnt), 65, "b", 600, 22, col, "left", "center")
            if cnt <> "" then mkLbl(g, cnt, 700, y, 193, 65, "b", 500, 17, ic, "right", "center")
        end if
        y = y + 74
    end for
    if s.top + vis < items.count() then mkLbl(g, Chr(9660), 490, 932, 40, 24, "s", 400, 18, tc("mut"), "center")
    if items.count() > 0 then odSideDraw(items[s.sel]) else odSideDraw(invalid)
end sub

sub odSideDraw(it as Dynamic)
    g = m.odSideG
    clearKids(g)
    title = ""
    lines = []
    art = ""
    showVideo = false
    if it = invalid or odIsHd(it)
        previewStop()
        return
    end if
    if type(it) = "roArray"
        ci = Int(cbNum(it[2]))
        o = itemObj(ci)
        title = cbStr(it[0])
        if o = invalid
            itemNeed(ci, "odItemReady")
            lines.push(cbStr(it[1]))
        else
            art = o.art
            title = o.t
            if o.sh >= 0 and showName(o.sh) <> "" then title = showName(o.sh) + ": " + o.t
            lines.push(vodSubOf(o))
            if o.g.count() > 0 then lines.push("Genre: " + genreNames(o.g))
            if o.cast.count() > 0 then lines.push("With " + peopleNames(o.cast, 5))
            cw = m.pd.cw[ci.toStr()]
            if cw <> invalid then lines.push("Resume from " + cbL(cbNum(cw[0])))
            if not perksOn() then lines.push("On Demand playback is a Cable Perks feature.")
            if m.meta = invalid then metaNeed("odMetaReady")
        end if
    else
        title = cbStr(it.l)
        if it.info <> invalid and Left(cbStr(it.info), 2) <> "p:"
            parts = cbSplit(cbStr(it.info), "|")
            title = parts[0]
            for i = 1 to parts.count() - 1
                lines.push(parts[i])
            end for
        end if
        if it.art <> invalid then art = cbStr(it.art)
        if cbStr(it.go) = "guide" then showVideo = true
        if it.ch <> invalid
            c = chById(cbStr(it.ch))
            if c <> invalid
                p = chProg(c, cbNowSec())
                if p <> invalid then lines.push("On now: " + progTitle(p))
                lines.push(tagSub(c))
                showVideo = true
                m.odPrevCh = c
            end if
        end if
        sk = -1
        if it.show <> invalid then sk = Int(cbNum(it.show))
        mn = m.menus[odCur().key]
        if sk < 0 and mn <> invalid and mn.show <> invalid and (cbStr(it.go) = "favshow" or cbStr(it.go) = "recseries" or it.k <> invalid) then sk = Int(cbNum(mn.show))
        if sk >= 0
            if m.meta = invalid
                metaNeed("odMetaReady")
            else if sk < m.meta.shows.count()
                sh = m.meta.shows[sk]
                if art = "" then art = cbStr(sh[2])
                a = []
                if cbNum(sh[3]) > 0 then a.push(Int(cbNum(sh[3])).toStr())
                a.push(Int(cbNum(sh[7])).toStr() + " episodes & programs")
                if sh[1] <> invalid then a.push(netName(Int(cbNum(sh[1]))))
                lines.push(dotJoin(a))
                if cbStr(sh[6]) <> "" then lines.push(cbStr(sh[6]))
            end if
        end if
        if it.c <> invalid and lines.count() = 0 then lines.push(cbStr(it.c) + " programs")
    end if
    if showVideo
        c = m.odPrevCh
        if cbStr(it.go) = "guide" or c = invalid then c = m.playCh
        if c = invalid
            l = lineup("all")
            if l.count() > 0 then c = l[0]
        end if
        if c <> invalid then previewPlay(c, "od")
    else
        previewStop()
        mkSurf(g, "odArt", 973, 186, 851, 478)
        if art <> ""
            mkPoster(g, art, 973, 186, 851, 478, "scaleToFit")
        else
            mkPoster(g, logoUri(), 1198, 360, 400, 130)
        end if
    end if
    mkPara(g, title, 973, 686, 851, 84, "h", 800, 32, tc("txt"), 2)
    mkPara(g, cbJoin(lines, Chr(10)), 973, 776, 851, 200, "b", 400, 21, tc("txt2"), 7)
end sub

sub odItemReady(ci as Integer)
    if m.mode = "od" then odRender()
end sub

sub odMetaReady()
    if m.mode = "od" then odRender()
end sub

sub odTick(now as Double)
    if m.odClockL <> invalid then m.odClockL.text = cbC(now)
end sub

sub odKey(k as String)
    s = odCur()
    items = odItems()
    n = items.count()
    if k = "up" or k = "down" or k = "rw" or k = "ff"
        if n = 0
            if k = "up" then navFocus()
            return
        end if
        d = 1
        if k = "up" or k = "rw" then d = -1
        st = 1
        if k = "rw" or k = "ff" then st = 9
        sel = s.sel
        for j = 1 to st
            t = sel + d
            while t >= 0 and t < n and odIsHd(items[t])
                t = t + d
            end while
            if t >= 0 and t < n then sel = t
        end for
        if sel = s.sel and k = "up"
            navFocus()
            odRender()
            return
        end if
        s.sel = sel
        odRender()
    else if k = "left"
        odBack()
    else if k = "ok" or k = "right" or k = "pp"
        if n = 0 then return
        odChoose(items[s.sel], items, k = "pp")
    else if k = "menu" or k = "info"
        if n = 0 then return
        odOptions(items[s.sel], items)
    end if
end sub

function odBack() as Boolean
    if m.odStack.count() > 1
        m.odStack.Pop()
        odOpenTop()
        return true
    end if
    return false
end function

function odCtx(items as Object) as Object
    out = []
    for each x in items
        if type(x) = "roArray" then out.push(Int(cbNum(x[2])))
    end for
    return out
end function

sub odChoose(it as Dynamic, items as Object, fromStart as Boolean)
    if type(it) = "roArray"
        ci = Int(cbNum(it[2]))
        rpos = 0
        cw = m.pd.cw[ci.toStr()]
        if cw <> invalid and not fromStart then rpos = cbNum(cw[0])
        vodPlay(ci, rpos, odCtx(items))
        return
    end if
    if odIsHd(it) then return
    if it.k <> invalid
        m.odStack.push({key: cbStr(it.k), sel: 0, top: 0})
        odOpenTop()
    else if it.ch <> invalid
        c = chById(cbStr(it.ch))
        if c <> invalid then tune(c)
    else if it.go <> invalid
        odGo(cbStr(it.go), it)
    end if
end sub

sub odGo(a as String, it as Object)
    if a = "guide"
        go("guide")
    else if a = "search"
        go("search")
    else if a = "dvr"
        go("mine", {tab: 5})
    else if a = "favs"
        go("mine", {tab: 0})
    else if a = "remote"
        openPair()
    else if a = "donate"
        perksOpen()
    else if a = "account"
        syncMenu()
    else if a = "app"
        modalInfo("Get the App / Watch on TV", "Cable is on Fire TV, Google TV, Android TV, phones, tablets, iPhone and iPad." + Chr(10) + Chr(10) + "Fire TV / Google TV: Downloader code 4793854" + Chr(10) + "Everywhere else: chasebdillard-ai.github.io/cable")
    else if a = "favshow"
        nm = showName(Int(cbNum(it.show)))
        if nm = ""
            metaNeed("odMetaReady")
            return
        end if
        toggleFavShow(nm)
        odRender()
    else if a = "recseries"
        nm = showName(Int(cbNum(it.show)))
        if nm = ""
            metaNeed("odMetaReady")
            return
        end if
        recordSeries(nm, invalid)
        odRender()
    end if
end sub

sub odOptions(it as Dynamic, items as Object)
    if type(it) <> "roArray" then return
    ci = Int(cbNum(it[2]))
    m.odOptCi = ci
    m.odOptCtx = odCtx(items)
    l = [{l: "Play", a: "play"}]
    if m.pd.cw[ci.toStr()] <> invalid then l.push({l: "Play from the beginning", a: "start"})
    o = itemObj(ci)
    if o <> invalid and o.sh >= 0 and showName(o.sh) <> ""
        nm = showName(o.sh)
        fl = "Add " + nm + " to Favorites"
        if isFavShow(nm) then fl = "Remove " + nm + " from Favorites"
        l.push({l: fl, a: "favshow", n: nm})
        l.push({l: "Record series: " + nm, a: "recser", n: nm})
    end if
    l.push({l: "Remove from Continue Watching", a: "cwdel"})
    modalList(cbStr(it[0]), cbStr(it[1]), l, "odOpt", 0)
end sub

sub odModalDone(action as String, choice as Integer, value as Dynamic)
    if action <> "odOpt" or choice < 0 then return
    a = value.a
    if a = "play"
        rpos = 0
        cw = m.pd.cw[m.odOptCi.toStr()]
        if cw <> invalid then rpos = cbNum(cw[0])
        vodPlay(m.odOptCi, rpos, m.odOptCtx)
    else if a = "start"
        vodPlay(m.odOptCi, 0, m.odOptCtx)
    else if a = "favshow"
        toggleFavShow(value.n)
    else if a = "recser"
        recordSeries(value.n, invalid)
    else if a = "cwdel"
        cwDel(m.odOptCi.toStr())
        pdSave()
        cwSoon()
        toast("Removed from Continue Watching")
    end if
    if m.mode = "od" then odRender()
end sub
