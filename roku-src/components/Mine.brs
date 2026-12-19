' Cable Roku 3.0 My Stuff (web #mine): My Channels (favorites in your order, reorder with Up/Down), All Channels
' (star the ones you love), Recent, Reminders, Continue Watching, My DVR (recorded, scheduled, series), Settings.

function mineTabs() as Object
    return ["My Channels", "All Channels", "Recent", "Reminders", "Continue Watching", "My DVR", "Settings"]
end function

sub mineShow(opt as Dynamic)
    g = screenGroup("mine")
    previewStop()
    if not cbTrue(m.mBuilt) or g.getChildCount() = 0
        clearKids(g)
        m.mG = g.createChild("Group")
        m.mBuilt = true
        m.mTab = 0
        m.mZone = "tabs"
        m.mSel = 0
        m.mTop = 0
        m.mMove = false
    end if
    if opt <> invalid and opt.tab <> invalid
        m.mTab = opt.tab
        m.mZone = "list"
        m.mSel = 0
        m.mTop = 0
    end if
    mineRender()
end sub

' rows of the current tab: {l, s, c (channel), kind, ...}
function mineRows() as Object
    out = []
    now = cbNowSec()
    t = m.mTab
    if t = 0 or t = 1 or t = 2
        src = []
        if t = 0
            for each id in m.pd.fav
                c = chById(id)
                if c <> invalid then src.push(c)
            end for
        else if t = 1
            if m.CH <> invalid then src = m.CH
        else
            src = recentList()
        end if
        for each c in src
            out.push({kind: "ch", c: c, l: c.n + "   " + c.name, s: ""})
        end for
    else if t = 3
        for each r in m.pd.rem
            c = chById(cbStr(r.ch))
            if c <> invalid and cbNum(r.end) > now then out.push({kind: "rem", r: r, c: c, l: cbStr(r.t), s: cbDayLabel(cbNum(r.start)) + " " + cbC(cbNum(r.start)) + "  " + Chr(183) + "  " + c.n + " " + c.name})
        end for
    else if t = 4
        for each k in m.pd.cw
            v = m.pd.cw[k]
            if type(v) = "roArray" and v.count() >= 4 then out.push({kind: "cw", ci: Int(Val(k)), pos: cbNum(v[0]), l: cbStr(v[3]), s: cbL(cbNum(v[0])) + " of " + cbL(cbNum(v[1])) + " watched", ts: cbNum(v[2])})
        end for
        out.SortBy("ts", "r")
    else if t = 5
        rec = []
        sch = []
        for each k in m.pd.dvr
            d = m.pd.dvr[k]
            if type(d) = "roAssociativeArray"
                row = {kind: "dvr", key: k, d: d, l: cbStr(d.t), s: cbDayLabel(cbNum(d.start)) + " " + cbC(cbNum(d.start)) + "  " + Chr(183) + "  " + cbStr(d.chn), ts: cbNum(d.start)}
                if cbNum(d.start) <= now then rec.push(row) else sch.push(row)
            end if
        end for
        rec.SortBy("ts", "r")
        sch.SortBy("ts")
        out.push({hd: "Recorded (" + rec.count().toStr() + ")"})
        out.Append(rec)
        out.push({hd: "Scheduled (" + sch.count().toStr() + ")"})
        out.Append(sch)
        out.push({hd: "Series recordings (" + m.pd.ser.count().toStr() + ")"})
        for each n in m.pd.ser
            out.push({kind: "ser", n: n, l: Chr(9679) + Chr(9679) + "  " + n, s: "Records new airings on any channel"})
        end for
    end if
    return out
end function

function mineDesc() as String
    d = ["Your favorite channels, in your order. They lead Home and the guide" + Chr(8217) + "s My Channels view. Use " + Chr(9650) + " " + Chr(9660) + " to reorder.", "Every channel. Press OK to add or remove it from your Favorites " + Chr(9733) + ", " + Chr(9654) + Chr(10074) + " to watch.", "Channels you watched lately. OK to watch.", "Programs you asked Cable to remind you about. You get a pop-up when they start (Settings > Reminder alert).", "Pick up where you left off.", "Recorded programs play from the start, any time (Cable Perks). Scheduled recordings record when they air.", ""]
    return d[m.mTab]
end function

function mineEmpty() as String
    e = ["No favorites yet. Open All Channels and press " + Chr(9733) + " on the ones you love.", "Channels are loading" + Chr(8230), "Nothing watched yet.", "No reminders. In the guide, press OK on a program that hasn" + Chr(8217) + "t started.", "Nothing to continue.", "No recordings yet. In the guide, press " + Chr(10033) + " on a program and choose Record.", ""]
    return e[m.mTab]
end function

sub mineRender()
    g = m.mG
    if g = invalid then return
    clearKids(g)
    mkLbl(g, "My Stuff", 96, 140, 1000, 54, "h", 800, 46, tc("txt"))
    tabs = mineTabs()
    x = 96
    for i = 0 to tabs.count() - 1
        w = textW(tabs[i], "b", 500, 21) + 44
        foc = (m.mZone = "tabs" and i = m.mTab and not m.navF)
        on = (i = m.mTab)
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
        mkSurf(g, nm, x, 216, w, 50)
        mkLbl(g, tabs[i], x, 216, w, 50, "b", 500, 21, col, "center", "center")
        x = x + w + 11
    end for
    mkPara(g, mineDesc(), 96, 285, 1000, 70, "b", 400, 22, tc("txt2"), 2)
    rows = mineRows()
    m.mRowsC = rows
    if rows.count() = 0
        mkLbl(g, mineEmpty(), 96, 405, 1600, 30, "b", 400, 22, tc("mut"))
        return
    end if
    if m.mSel >= rows.count() then m.mSel = rows.count() - 1
    while m.mSel < rows.count() - 1 and rows[m.mSel].hd <> invalid
        m.mSel = m.mSel + 1
    end while
    vis = 8
    if m.mSel < m.mTop then m.mTop = m.mSel
    if m.mSel >= m.mTop + vis then m.mTop = m.mSel - vis + 1
    y = 375
    for i = m.mTop to m.mTop + vis - 1
        if i >= rows.count() then exit for
        r = rows[i]
        if r.hd <> invalid
            mkLbl(g, UCase(r.hd), 100, y + 30, 1300, 30, "b", 800, 17, tc("mut"))
        else
            foc = (m.mZone = "list" and i = m.mSel and not m.navF)
            nm = "li"
            col = tc("li")
            sc = tc("mut")
            if foc
                nm = "liF"
                col = tc("liF")
                sc = tc("liF")
            end if
            mkSurf(g, nm, 96, y, 1353, 74)
            tx = 124
            if r.c <> invalid
                mkChLogo(g, r.c, 120, y + 14, 90, 46, 16)
                tx = 230
            end if
            lab = r.l
            if m.mMove and foc then lab = Chr(8597) + "  " + lab
            mkLbl(g, lab, tx, y + 8, 900, 32, "b", 600, 22, col)
            rs = r.s
            if r.kind = "ch"
                p = chProg(r.c, cbNowSec())
                rs = tagSub(r.c)
                if p <> invalid then rs = progTitle(p) + "  " + Chr(183) + "  " + progTime(p)
            end if
            mkLbl(g, rs, tx, y + 40, 1000, 26, "b", 400, 18, sc)
            if r.kind = "ch" and isFav(r.c.id) then mkLbl(g, Chr(9733), 1380, y, 50, 74, "s", 400, 26, tc("accent"), "center", "center")
        end if
        y = y + 84
    end for
end sub

sub mineKey(k as String)
    tabs = mineTabs()
    if m.mZone = "tabs"
        if k = "left" and m.mTab > 0
            m.mTab = m.mTab - 1
            m.mSel = 0
            m.mTop = 0
        else if k = "right" and m.mTab < tabs.count() - 1
            m.mTab = m.mTab + 1
            m.mSel = 0
            m.mTop = 0
        else if k = "up"
            navFocus()
            mineRender()
            return
        else if k = "down" or k = "ok"
            if m.mTab = 6
                go("settings")
                return
            end if
            if mineRows().count() > 0 then m.mZone = "list"
        else
            return
        end if
        mineRender()
        return
    end if
    rows = m.mRowsC
    n = rows.count()
    if n = 0
        m.mZone = "tabs"
        mineRender()
        return
    end if
    if k = "up" or k = "down"
        d = 1
        if k = "up" then d = -1
        if m.mMove and m.mTab = 0
            j = m.mSel + d
            if j >= 0 and j < m.pd.fav.count()
                tmp = m.pd.fav[m.mSel]
                m.pd.fav[m.mSel] = m.pd.fav[j]
                m.pd.fav[j] = tmp
                m.mSel = j
                pdSave()
            end if
            mineRender()
            return
        end if
        t = m.mSel + d
        while t >= 0 and t < n and rows[t].hd <> invalid
            t = t + d
        end while
        if t < 0
            m.mZone = "tabs"
        else if t < n
            m.mSel = t
        end if
    else if k = "rw"
        m.mSel = cbClamp(m.mSel - 8, 0, n - 1)
    else if k = "ff"
        m.mSel = cbClamp(m.mSel + 8, 0, n - 1)
    else if k = "ok"
        if m.mMove
            m.mMove = false
        else
            mineOk(rows[m.mSel])
            return
        end if
    else if k = "pp"
        r = rows[m.mSel]
        if r.c <> invalid then tune(r.c)
        return
    else if k = "menu" or k = "info"
        mineOptions(rows[m.mSel])
        return
    else
        return
    end if
    mineRender()
end sub

function mineBack() as Boolean
    if m.mMove
        m.mMove = false
        mineRender()
        return true
    end if
    if m.mZone = "list"
        m.mZone = "tabs"
        mineRender()
        return true
    end if
    return false
end function

sub mineOk(r as Object)
    if r.hd <> invalid then return
    if r.kind = "ch"
        if m.mTab = 1
            toggleFav(r.c.id)
            mineRender()
        else if m.mTab = 0
            m.mOptR = r
            modalList(r.c.n + " " + r.c.name, "", [{l: "Watch", a: "watch"}, {l: "Move (" + Chr(9650) + " " + Chr(9660) + ")", a: "move"}, {l: "Remove from Favorites", a: "unfav"}], "mineOpt", 0)
        else
            tune(r.c)
        end if
    else if r.kind = "cw"
        vodPlay(r.ci, r.pos, invalid)
    else if r.kind = "dvr"
        dvrPlay(r.key)
    else
        mineOptions(r)
    end if
end sub

sub mineOptions(r as Object)
    if r.hd <> invalid then return
    m.mOptR = r
    l = []
    if r.kind = "ch"
        l.push({l: "Watch", a: "watch"})
        fl = "Add to Favorites"
        if isFav(r.c.id) then fl = "Remove from Favorites"
        l.push({l: fl, a: "fav"})
        if m.mTab = 0 then l.push({l: "Move (" + Chr(9650) + " " + Chr(9660) + ")", a: "move"})
    else if r.kind = "rem"
        l.push({l: "Watch " + r.c.name, a: "watch"})
        l.push({l: "Cancel reminder", a: "unrem"})
    else if r.kind = "cw"
        l.push({l: "Resume", a: "resume"})
        l.push({l: "Remove from Continue Watching", a: "cwdel"})
    else if r.kind = "dvr"
        if cbNum(r.d.start) <= cbNowSec() then l.push({l: "Play from the start", a: "play"})
        l.push({l: "Delete recording", a: "dvrdel"})
    else if r.kind = "ser"
        l.push({l: "Stop series recording", a: "serdel"})
    end if
    modalList(r.l, r.s, l, "mineOpt", 0)
end sub

sub mineModalDone(action as String, choice as Integer, value as Dynamic)
    if action <> "mineOpt" or choice < 0 then return
    r = m.mOptR
    a = value.a
    if a = "watch"
        tune(r.c)
        return
    else if a = "move"
        m.mMove = true
    else if a = "unfav" or a = "fav"
        toggleFav(r.c.id)
    else if a = "unrem"
        removeReminder(cbStr(r.r.ch), cbNum(r.r.start))
    else if a = "resume"
        vodPlay(r.ci, r.pos, invalid)
        return
    else if a = "cwdel"
        cwDel(r.ci.toStr())
        pdSave()
        cwSoon()
    else if a = "play"
        dvrPlay(r.key)
        return
    else if a = "dvrdel"
        m.pd.dvr.Delete(r.key)
        pdSave()
        toast("Recording deleted")
    else if a = "serdel"
        m.pd.ser.Delete(r.n)
        pdSave()
        toast("Series recording stopped")
    end if
    if m.mode = "mine" then mineRender()
end sub

sub mineItemReady(ci as Integer)
end sub

sub mineMenuReady(key as String)
end sub
