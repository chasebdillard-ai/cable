' Cable 5.0 "Prism" browse screens: Home, Movies, TV Shows, Hubs, hub pages and genre / decade grids.
' Server-driven: every page is a roku/v5 JSON (scripts/build_roku_v5.py, built in CI from the same preview config as the
' web), so rails, hubs, hero picks and labels change with no channel update.
' Built for basic HD Rokus: native RowList / MarkupGrid (hardware-scrolled, recycled cards, built-in focus movement),
' pages parsed and their ContentNode trees built on a Task thread (P5Task), pre-sized images (posters 200x300, wide cards
' 448x252, hero 1280x720) decoded at card size, pre-rendered gradients / glows / buttons, no per-frame BrightScript.
' Title pages, playback, Live TV, the Guide, My Stuff, Search and Settings are the proven 4.3 screens (Prism-styled):
' cards open oxOpen() show / movie pages, Play goes through oxPlayDefault() / vodPlay(), Watch Live through tune().
'
' Page object (m.p5.stack): {key, g, list, kind: rails|grid, meta, zone: hero|rails, hi (hero index), btn, types[], ...}
' Focus: the active RowList / MarkupGrid holds the key focus while its zone is "rails"; everything else (hero buttons,
' the top bar, modals, overlays) keeps it on the scene. p5FocusSync() applies that after every key and screen change.

function p5Base() as String
    b = cbStr(m.base)
    i = Instr(1, b, "roku/v2/")
    if i > 0 then return Left(b, i - 1) + "roku/v5/"
    return m.site + "roku/v5/"
end function

function p5NavKey(tb as String) as String
    if tb = "tv" then return "shows"
    return tb
end function

function p5TabOf(md as String) as String
    if md = "shows" then return "tv"
    if md = "movies" or md = "hubs" then return md
    return "home"
end function

function p5Top() as Dynamic
    if m.p5 = invalid or m.p5.stack.count() = 0 then return invalid
    return m.p5.stack[m.p5.stack.count() - 1]
end function

' go("home" | "movies" | "shows" | "hubs") and Back into a tb land here (MainScene go)
sub p5Show(tb as String, opt as Dynamic)
    g = screenGroup("p5")
    g.visible = true
    previewStop()
    placeVideo("none")
    if m.p5 = invalid then m.p5 = {tab: "", stack: [], nowH: -1, nowJ: invalid, kids: pfIsKids(), pf: cbStr(m.pf.act), root: invalid}
    ' a restyle (theme, text size) or a profile switch rebuilt the screens: the old page nodes are gone
    if m.p5.root = invalid or not m.p5.root.isSameNode(g)
        m.p5.root = g
        m.p5.stack = []
        m.p5.tab = ""
    end if
    back = (opt <> invalid and cbTrue(opt.back))
    ' a profile switch (Kids filter, Continue Watching) rebuilds the tb
    if m.p5.pf <> cbStr(m.pf.act) or m.p5.kids <> pfIsKids()
        m.p5.pf = cbStr(m.pf.act)
        m.p5.kids = pfIsKids()
        m.p5.tab = ""
    end if
    if m.p5.tab = tb and m.p5.stack.count() > 0
        if not back
            ' the tb again from the bar: back to its first page
            while m.p5.stack.count() > 1
                p5PopRaw()
            end while
        end if
        pg = p5Top()
        pg.g.visible = true
        p5Reveal(pg)
    else
        while m.p5.stack.count() > 0
            p5PopRaw()
        end while
        clearKids(g)
        m.p5.tab = tb
        p5Push(tb, "")
    end if
    oxNeed("p5OxReady")
    p5NowLoad()
end sub

sub p5Hide()
    if m.p5HeroT <> invalid then m.p5HeroT.control = "stop"
end sub

' ---------- page stack ----------
sub p5Push(key as String, title as String)
    old = p5Top()
    if old <> invalid then old.g.visible = false
    g = m.scr["p5"]
    pg = {key: key, title: title, g: g.createChild("Group"), list: invalid, kind: "", meta: invalid, zone: "load", hi: 0, btn: 0, types: [], hero: invalid, evKey: ""}
    m.p5.stack.push(pg)
    p5Loading(pg, "")
    t = CreateObject("roSGNode", "P5Task")
    t.url = p5Base() + key + ".json"
    t.base = p5Base()
    t.site = m.site
    t.key = key
    t.kids = pfIsKids()
    if key = "home" then t.fallback = "pkg:/data/v5_home.json"
    tag = "p5:" + key + ":" + Rnd(1000000).toStr()
    pg.tag = tag
    t.tag = tag
    t.observeField("done", "onP5Task")
    m.tasks[tag] = t
    t.control = "run"
    p5FocusSync()
end sub

sub p5PopRaw()
    pg = m.p5.stack.Pop()
    if pg = invalid then return
    if pg.list <> invalid then pg.list.unobserveField("rowItemSelected")
    if pg.g <> invalid
        par = pg.g.getParent()
        if par <> invalid then par.removeChild(pg.g)
    end if
end sub

function p5Back() as Boolean
    pg = p5Top()
    if pg = invalid then return false
    ' a pushed page (hub, genre / decade grid, See all): back to the page under it
    if m.p5.stack.count() > 1
        p5PopRaw()
        pg = p5Top()
        pg.g.visible = true
        p5Reveal(pg)
        p5FocusSync()
        return true
    end if
    ' a tab's first page: scroll back to the top, then the top bar takes focus (Back there: Home asks to leave)
    if pg.zone = "rails" and pg.list <> invalid and pg.kind = "rails"
        if pg.rowsN > 0 then pg.list.jumpToRowItem = [0, 0]
        if pg.hero <> invalid then p5Zone(pg, "hero")
    end if
    navFocus()
    p5FocusSync()
    return true
end function

' a page comes back on screen (Back from a title page / the player, or from a pushed page)
sub p5Reveal(pg as Object)
    if pg.kind = "rails" and pg.meta <> invalid then p5ClientRows(pg, false)
    if pg.hero <> invalid then p5HeroTimer(true)
    p5FocusSync()
end sub

sub onP5TaskRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    pg = invalid
    if m.p5 <> invalid
        for each p in m.p5.stack
            if p.tag = t.tag then pg = p
        end for
    end if
    if pg = invalid then return
    meta = t.meta
    content = t.content
    if t.error <> "" or meta = invalid or content = invalid
        p5Loading(pg, "Couldn" + Chr(8217) + "t reach Cable right now. Press OK to try again " + Chr(8212) + " Live TV and the Guide still work.")
        pg.zone = "err"
        p5FocusSync()
        return
    end if
    pg.meta = meta
    pg.content = content
    clearKids(pg.g)
    if meta.kind = "grid"
        p5BuildGrid(pg)
    else
        p5BuildRails(pg)
    end if
    p5FocusSync()
end sub

sub p5Loading(pg as Object, msg as String)
    clearKids(pg.g)
    if msg = "" then msg = "Loading" + Chr(8230)
    mkLbl(pg.g, msg, 96, 480, 1728, 60, "b", 600, 30, tc("txt2"), "center")
end sub

' ---------- rails page (Home, Movies, TV Shows, a hub) ----------
sub p5BuildRails(pg as Object)
    meta = pg.meta
    pg.kind = "rails"
    hasHero = (meta.hero.count() > 0 or meta.hub <> invalid)
    if hasHero then p5HeroBuild(pg)
    p5InfoBuild(pg)
    ' 5.0.1: the focused row always sits at the same height and the whole list scrolls a row at a time (fixedFocus),
    ' so Down / Up visibly move the page; 2 to 3 rails are on screen. The focus ring + lift is drawn by each card
    ' (P5Item, driven by the list's own focusPercent), so it is exact on every firmware.
    l = pg.g.createChild("RowList")
    l.itemComponentName = "P5Item"
    l.translation = [96, p5HeroListY()]
    l.itemSize = [1824, 276]
    l.numRows = 3
    l.rowFocusAnimationStyle = "floatingFocus"
    l.vertFocusAnimationStyle = "fixedFocus"
    l.drawFocusFeedback = false
    l.showRowLabel = [true]
    l.rowLabelOffset = [[0, 22]]
    l.rowLabelColor = m.P.tx
    l.rowLabelFont = p5Font(700, 30)
    l.observeField("rowItemSelected", "onP5Select")
    l.observeField("rowItemFocused", "onP5Focus")
    pg.list = l
    p5ClientRows(pg, true)
    if pg.foc = invalid then pg.foc = [0, 0]
    if hasHero
        pg.zone = "hero"
        p5HeroSet(pg)
        p5HeroTimer(true)
    else
        pg.zone = "rails"
        l.translation = [96, p5RailsY(pg)]
        p5Info(pg)
    end if
    if not hasHero and pg.rowsN = 0 then p5Loading(pg, "Nothing here yet.")
    ' Roku's launch-time beacon, once, when the first Prism page is on screen (older OS without it: ignored)
    if not cbTrue(m.p5Beacon)
        m.p5Beacon = true
        p5Beacon()
    end if
end sub

' 5.0.3: the theme's own type (Prism: Inter); role "h" = the theme's display face (hero titles), "b" = its body face
function p5Font(w as Integer, size as Integer, role = "b" as String) as Object
    fam = m.T.fb
    if role = "h" then fam = m.T.fh
    uri = fontFile(fam, w)
    key = "p5f" + uri + "_" + size.toStr()
    if m.fontCache = invalid then m.fontCache = {}
    f = m.fontCache[key]
    if f = invalid
        f = CreateObject("roSGNode", "Font")
        f.uri = uri
        f.size = size
        m.fontCache[key] = f
    end if
    return f
end function

' card size per rail type (FHD coordinates)
function p5Size(typ as String) as Object
    if typ = "top10" then return [300, 276]
    if typ = "wide" then return [448, 252]
    if typ = "hub" or typ = "tile" then return [320, 180]
    if typ = "live" or typ = "soon" then return [400, 225]
    return [184, 276]
end function

' where the list sits: under the billboard (hero zone) / under the focused-title header (rails zone)
function p5HeroListY() as Float
    return 862.0
end function

function p5RailsY(pg as Object) as Float
    if pg.hero = invalid and pg.key <> "home" then return 330.0
    return 400.0
end function

' ---------- focused-title header (rails zone): the title + one line of the focused card, so posters stay clean ----------
sub p5InfoBuild(pg as Object)
    g = pg.g.createChild("Group")
    g.opacity = 0
    t = mkLbl(g, "", 120, 146, 1600, 70, "b", 700, 54, m.P.tx)
    t.font = p5Font(700, 54, "h")
    t.maxLines = 1
    s = mkLbl(g, "", 120, 222, 1500, 36, "b", 600, 28, m.P.mut)
    s.font = p5Font(600, 28)
    pg.info = {g: g, t: t, s: s}
end sub

sub p5Info(pg as Object)
    if pg.info = invalid then return
    t = ""
    s = ""
    if pg.list <> invalid and pg.list.content <> invalid and pg.foc <> invalid
        row = pg.list.content.getChild(pg.foc[0])
        if row <> invalid
            n = row.getChild(pg.foc[1])
            if n <> invalid
                t = n.title
                s = n.sub
                if n.kind = "more" then s = ""
            end if
        end if
    end if
    if pg.info.t.text <> t then pg.info.t.text = t
    if pg.info.s.text <> s then pg.info.s.text = s
end sub

' (re)assemble the rows: the server rows plus Continue Watching and On Now built from this Roku's own data.
' Only rebuilt when they changed (signature), keeping the focused row / card.
sub p5ClientRows(pg as Object, first as Boolean)
    meta = pg.meta
    sig = p5CwSig()
    if not first and pg.cwSig = sig and pg.liveSig = p5LiveSig() then return
    pg.cwSig = sig
    pg.liveSig = p5LiveSig()
    ' the server rows, in order (taken from the content the task built, or from the current list on a rebuild)
    srv = []
    if first
        n = pg.content.getChildCount()
        if n > 0 then srv = pg.content.getChildren(n, 0)
    else
        srv = pg.srvRows
    end if
    pg.srvRows = srv
    root = CreateObject("roSGNode", "ContentNode")
    types = []
    rows = []
    si = 0
    for each r in meta.rails
        if r.client = ""
            if si < srv.count()
                rows.push(srv[si])
                types.push(r.type)
            end if
            si = si + 1
        else if r.client = "cw"
            row = p5CwRow()
            if row <> invalid
                rows.push(row)
                types.push("cw")
            end if
        else if r.client = "live"
            row = p5LiveRow(r)
            if row <> invalid
                rows.push(row)
                types.push("live")
            end if
        else if r.client = "soon"
            row = p5SoonRow(r)
            if row <> invalid
                rows.push(row)
                types.push("soon")
            end if
        end if
    end for
    ' keep the focus on the same row when rows move
    l = pg.list
    focRow = -1
    focCol = 0
    focType = ""
    if not first and pg.foc <> invalid and pg.types.count() > pg.foc[0]
        focRow = pg.foc[0]
        focCol = pg.foc[1]
        focType = pg.types[focRow]
    end if
    for each row in rows
        par = row.getParent()
        if par <> invalid then par.removeChild(row)
    end for
    root.appendChildren(rows)
    sizes = []
    heights = []
    spac = []
    for each ty in types
        sz = p5Size(ty)
        sizes.push(sz)
        heights.push(sz[1])
        spac.push(110)
    end for
    if sizes.count() = 0
        sizes = [[210, 315]]
    end if
    pg.types = types
    pg.rowsN = rows.count()
    pg.liveRow = types.count()
    for i = 0 to types.count() - 1
        if types[i] = "live" and pg.liveRow = types.count() then pg.liveRow = i
    end for
    l.rowItemSize = sizes
    l.rowHeights = heights
    l.rowSpacings = spac
    l.rowItemSpacing = [[40, 0]]
    l.content = root
    if focRow >= 0 and rows.count() > 0
        nr = focRow
        if nr >= rows.count() then nr = rows.count() - 1
        ' the row the viewer was on moved (Continue Watching appeared): follow it by type
        if nr < types.count() and types[nr] <> focType
            for i = 0 to types.count() - 1
                if types[i] = focType then nr = i
            end for
        end if
        nc = focCol
        cnt = rows[nr].getChildCount()
        if nc >= cnt then nc = cnt - 1
        if nc < 0 then nc = 0
        l.jumpToRowItem = [nr, nc]
        pg.foc = [nr, nc]
    end if
end sub

function p5CwSig() as String
    s = cbStr(m.pf.act) + "|" + b2i(m.ox <> invalid).toStr()
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 3 then s = s + "|" + k + ":" + Int(cbNum(v[0]) / 60).toStr()
    end for
    return s
end function

function p5LiveSig() as String
    s = cbStr(m.pf.act) + "|" + b2i(m.CH <> invalid).toStr()
    for each id in m.pd.fav
        s = s + "," + cbStr(id)
    end for
    return s
end function

' Continue Watching from this profile's resume points (same data as 4.3 Home: m.pd.cw ci -> [pos, dur, ts, title])
function p5CwRow() as Dynamic
    it = []
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 4 then it.push({ci: Int(Val(k)), pos: cbNum(v[0]), dur: cbNum(v[1]), ts: cbNum(v[2]), t: cbStr(v[3])})
    end for
    if it.count() = 0 then return invalid
    it.SortBy("ts", "r")
    hist = {}
    for each h in histList()
        if hist[h.ci.toStr()] = invalid then hist[h.ci.toStr()] = h
    end for
    row = CreateObject("roSGNode", "ContentNode")
    row.title = "Continue Watching"
    kids = []
    for each e in it
        if kids.count() >= 16 then exit for
        h = hist[e.ci.toStr()]
        img = ""
        hk = invalid
        hr = -1
        ttl = e.t
        if h <> invalid and m.ox <> invalid
            if h.kind = "s" and h.ref >= 0 and h.ref < m.ox.sh.count()
                img = oxArt(m.ox.sh[h.ref][4])
                hk = "s"
                hr = h.ref
            else if h.kind = "m" and h.ref >= 0 and h.ref < m.ox.mv.count()
                hk = "m"
                hr = h.ref
            end if
        end if
        ' 5.0.2: movies get their poster too (5.0.1 only looked up show art, so a movie card was a bare title), also when
        ' the watch history no longer lists it: by the On Demand item id
        if m.ox <> invalid and img = ""
            j = -1
            isM = (type(hk) = "String" or type(hk) = "roString")
            if isM then isM = (hk = "m")
            if isM then j = hr
            if j < 0
                jj = m.ox.mvByCi[e.ci.toStr()]
                if jj <> invalid then j = Int(jj)
            end if
            if j >= 0 and j < m.ox.mv.count()
                mr = m.ox.mv[j]
                if mr.count() > 5 then img = oxArt(mr[5])
                if hk = invalid
                    hk = "m"
                    hr = j
                end if
            end if
        end if
        p = -1.0
        if e.dur > 0 then p = e.pos / e.dur
        n = CreateObject("roSGNode", "P5Content")
        n.setFields({kind: "cw", img: img, title: ttl, sub: "", prog: p, act: {cw: 1, ci: e.ci, pos: e.pos, hk: hk, hr: hr}})
        kids.push(n)
    end for
    row.appendChildren(kids)
    return row
end function

' On Now: this profile's favorite channels first, then the feed's picks; program info from roku/v5/now/<hour>.json
function p5LiveRow(r as Object) as Dynamic
    if m.CH = invalid then return invalid
    ids = []
    seen = {}
    for each id in m.pd.fav
        if ids.count() < 8 and seen[cbStr(id)] = invalid
            ids.push(cbStr(id))
            seen[cbStr(id)] = true
        end if
    end for
    for each c in r.items
        id = cbStr(c.act.ch)
        if seen[id] = invalid
            ids.push(id)
            seen[id] = true
        end if
    end for
    row = CreateObject("roSGNode", "ContentNode")
    row.title = "On Now"
    if m.pd.fav.count() > 0 then row.title = "On Now " + Chr(183) + " your channels first"
    kids = []
    for each id in ids
        c = chById(id)
        if c <> invalid and not cbTrue(c.lock) and not cbTrue(c.adult) and (not pfIsKids() or cbTrue(c.kids))
            n = CreateObject("roSGNode", "P5Content")
            n.setFields({kind: "live", img: cbStr(c.logo), title: cbStr(c.name), sub: "Ch " + cbStr(c.n), prog: -1.0, act: {ch: c.id}})
            p5LiveFill(n, c, cbNowSec())
            kids.push(n)
        end if
    end for
    if kids.count() = 0 then return invalid
    row.appendChildren(kids)
    return row
end function

' 5.0.4: Home "Starting Soon" (web x/reminders.js): the next premieres / live events; OK sets or cancels a reminder
' (Features.brs toggleReminder, the same m.pd.rem list the guide and Settings > Reminders use)
function p5SoonRow(r as Object) as Dynamic
    if m.CH = invalid then return invalid
    now = cbNowSec()
    kids = []
    for each sv in r.items
        c = chById(cbStr(sv.ch))
        if kids.count() < 14 and sv.s > now and c <> invalid and not cbTrue(c.lock) and not cbTrue(c.adult) and (not pfIsKids() or cbTrue(c.kids)) and not isHidden(c.id) and ctOk(c)
            n = CreateObject("roSGNode", "P5Content")
            n.setFields({kind: "soon", img: cbStr(c.logo), title: cbStr(sv.t), sub: p5SoonSub(c, sv.s), rank: 0, prog: -1.0, act: {soon: 1, ch: c.id, s: sv.s, e: sv.e, t: cbStr(sv.t), live: sv.live}})
            kids.push(n)
        end if
    end for
    if kids.count() = 0 then return invalid
    row = CreateObject("roSGNode", "ContentNode")
    row.title = "Starting Soon"
    row.appendChildren(kids)
    return row
end function

function p5SoonSub(c as Object, s as Double) as String
    t = cbDayLabel(s) + " " + cbC(s) + " " + Chr(183) + " " + cbStr(c.n) + " " + cbStr(c.name)
    if hasReminder(c.id, s) then return Chr(10003) + " Reminder set " + Chr(183) + " " + t
    return t
end function

' a reminder changed: the Starting Soon cards on the page say so
sub p5SoonRepaint()
    pg = p5Top()
    if pg = invalid or pg.list = invalid or pg.kind <> "rails" or pg.list.content = invalid then return
    for i = 0 to pg.types.count() - 1
        if pg.types[i] = "soon"
            row = pg.list.content.getChild(i)
            if row <> invalid
                for j = 0 to row.getChildCount() - 1
                    n = row.getChild(j)
                    c = chById(cbStr(n.act.ch))
                    if c <> invalid
                        sb = p5SoonSub(c, cbNum(n.act.s))
                        if n.sub <> sb
                            n.sub = sb
                            n.rev = n.rev + 1
                        end if
                    end if
                end for
            end if
        end if
    end for
    if pg.zone = "rails" then p5Info(pg)
end sub

sub p5LiveFill(n as Object, c as Object, now as Double)
    p = p5NowAt(m.p5.nowJ, c.id, now)
    if p = invalid and m.chCache <> invalid and m.chCache[c.id] <> invalid
        ' a channel whose schedule this Roku already holds (never loads one just for the card)
        q = cbProgAt(m.chCache[c.id].j, now, c)
        if q <> invalid and q.start <> invalid and q.end <> invalid then p = {s: cbNum(q.start), e: cbNum(q.end), t: progTitle(q)}
    end if
    ttl = cbStr(c.name)
    sb = "Ch " + cbStr(c.n) + " " + Chr(183) + " " + cbStr(c.name)
    pr = -1.0
    if p <> invalid and p.t <> ""
        ttl = p.t
        sb = sb + " " + Chr(183) + " until " + cbC(p.e)
        if p.e > p.s then pr = (now - p.s) / (p.e - p.s)
    end if
    if n.title <> ttl or n.sub <> sb or Abs(n.prog - pr) > 0.004
        n.setFields({title: ttl, sub: sb, prog: pr})
        n.rev = n.rev + 1
    end if
end sub

sub p5NowLoad()
    if m.p5 = invalid then return
    h = Int(cbNowSec() / 3600) * 3600
    if m.p5.nowH = h or cbTrue(m.p5.nowBusy) then return
    m.p5.nowBusy = true
    fetchJson(p5Base() + "now/" + Int(h).toStr() + ".json", "p5now", "onP5Now")
    m.p5.nowWant = h
end sub

sub onP5NowRun(ev as Object)
    t = takeTask(ev)
    m.p5.nowBusy = false
    if t <> invalid and t.error = "" and type(t.obj) = "roAssociativeArray"
        m.p5.nowJ = t.obj
        m.p5.nowH = m.p5.nowWant
    else
        ' no file for this hour: try again in a few minutes, the cards show channel names meanwhile
        m.p5.nowH = m.p5.nowWant
        m.p5.nowRetry = cbNowSec() + 300
    end if
    p5LiveTick(cbNowSec())
end sub

' every 5 s from onTickRun while a Prism page is up: live cards, the live event hero, the next hour's file
sub p5Tick(now as Double)
    if m.p5 = invalid then return
    h = Int(now / 3600) * 3600
    if m.p5.nowH <> h then p5NowLoad()
    if m.p5.nowRetry <> invalid and now > m.p5.nowRetry
        m.p5.nowRetry = invalid
        m.p5.nowH = -1
        p5NowLoad()
    end if
    p5LiveTick(now)
    pg = p5Top()
    ' the lineup arrived, a favorite changed, or resume points synced from the phone: rebuild the local rows
    if pg <> invalid and pg.kind = "rails" and pg.meta <> invalid and pg.list <> invalid
        if pg.liveSig <> p5LiveSig() or pg.cwSig <> p5CwSig() then p5ClientRows(pg, false)
    end if
    if pg <> invalid and pg.hero <> invalid and pg.meta <> invalid and pg.meta.events.count() > 0
        ev = p5LiveEvent(pg, now)
        k = ""
        if ev <> invalid then k = ev.ch + Int(ev.s).toStr()
        if k <> pg.evKey
            p5HeroSet(pg)
        else if ev <> invalid
            p5HeroLiveProg(pg, ev, now)
        end if
    end if
end sub

sub p5LiveTick(now as Double)
    pg = p5Top()
    if pg = invalid or pg.list = invalid or pg.kind <> "rails" then return
    if pg.liveRow >= pg.types.count() then return
    root = pg.list.content
    if root = invalid then return
    row = root.getChild(pg.liveRow)
    if row = invalid then return
    for i = 0 to row.getChildCount() - 1
        n = row.getChild(i)
        c = chById(cbStr(n.act.ch))
        if c <> invalid then p5LiveFill(n, c, now)
    end for
end sub

' ---------- hero billboard ----------
' Two backdrop posters cross-fade (the next one fades in only once it has loaded), a pre-rendered scrim, the copy and two
' pre-rendered pill buttons. Auto-advance every 8 s when the viewer is idle; Left on the first button / Right on the last
' button (or rewind / fast-forward) changes the slide.
sub p5HeroBuild(pg as Object)
    h = {}
    g = pg.g.createChild("Group")
    h.g = g
    h.bgA = mkPoster(g, "", 0, 0, 1920, 1080, "scaleToFill")
    h.bgB = mkPoster(g, "", 0, 0, 1920, 1080, "scaleToFill")
    for each p in [h.bgA, h.bgB]
        p.loadWidth = 1280
        p.loadHeight = 720
        p.observeField("loadStatus", "onP5HeroImg")
    end for
    h.bgB.opacity = 0
    h.front = 0
    h.want = ""
    h.scrim = mkPoster(g, m.P.scrH, 0, 0, 1920, 1080, "scaleToFill")
    h.scrim.blendColor = m.P.scrC
    h.dim = mkRect(g, 0, 0, 1920, 1080, m.P.bg)
    h.dim.opacity = 0
    c = g.createChild("Group")
    h.copy = c
    ' ON THE AIR: Prism's pre-rendered badge, or the theme's live colour + a label (5.0.3)
    h.badge = c.createChild("Group")
    h.badge.translation = [120, 238]
    if m.P.onair <> ""
        mkPoster(h.badge, m.P.onair, 0, 0, 171, 36, "scaleToFit")
    else
        bp = mkPoster(h.badge, m.P.badge, 0, 0, 186, 36, "scaleToFill")
        bp.blendColor = m.P.live
        bl = mkLbl(h.badge, Chr(9679) + " ON THE AIR", 0, 0, 186, 36, "b", 700, 20, m.P.liveTx, "center", "center")
        bl.font = p5Font(700, 20)
    end if
    h.badge.visible = false
    h.logo = mkPoster(c, "", 120, 236, 360, 120, "scaleToFit")
    h.kick = mkLbl(c, "", 120, 290, 1100, 34, "b", 700, 24, m.P.ac)
    h.kick.font = p5Font(700, 24)
    h.title = mkLbl(c, "", 120, 330, 1050, 180, "b", 700, 72, m.P.tx)
    h.title.font = p5Font(700, 72, "h")
    h.title.wrap = true
    h.title.maxLines = 2
    ' height 0 = the label sizes to its text, so boundingRect() gives the real height for the layout below
    h.title.height = 0
    h.meta = mkLbl(c, "", 120, 520, 1100, 36, "b", 600, 26, m.P.meta)
    h.meta.font = p5Font(600, 26)
    h.desc = mkLbl(c, "", 120, 566, 980, 110, "b", 400, 26, m.P.mut)
    h.desc.font = p5Font(400, 26)
    h.desc.wrap = true
    h.desc.maxLines = 3
    h.desc.height = 0
    h.trk = mkRect(c, 120, 0, 520, 6, cbAlpha(m.P.tx, 0.2))
    h.bar = mkRect(c, 120, 0, 10, 6, m.P.ac)
    h.left = mkLbl(c, "", 660, 0, 800, 30, "b", 600, 22, m.P.meta)
    h.left.font = p5Font(600, 22)
    h.btn = []
    ' 5.0.2: both looks are made (and loaded) once, so a focus change only flips visibility: never a blank or unstyled
    ' button while an image loads (the hub page showed bare labels in 5.0.1). Focused = the filled Prism gradient with a
    ' white ring (btn_pri_f), unfocused = dim glass (btn_sec), whatever the button.
    for i = 0 to 1
        bg = c.createChild("Group")
        bp = mkPoster(bg, "pkg:/images/p5/btn_sec.png", 0, 0, 280, 72, "scaleToFill")
        ' focused: the theme's button gradient with its ring + glow (5.0.3; Prism = ember -> magenta -> violet)
        bf = mkPoster(bg, m.P.prif, -18, -18, 316, 108, "scaleToFill")
        bf.blendColor = m.P.priB
        bf.visible = false
        bl = mkLbl(bg, "", 0, 0, 280, 72, "b", 700, 26, "0xFFFFFFFF", "center", "center")
        bl.font = p5Font(700, 26)
        h.btn.push({g: bg, p: bp, f: bf, l: bl})
    end for
    h.dots = []
    for i = 0 to 5
        h.dots.push(mkRect(c, 120 + i * 34, 0, 22, 6, cbAlpha(m.P.tx, 0.27)))
    end for
    pg.hero = h
end sub

function p5LiveEvent(pg as Object, now as Double) as Dynamic
    if pg.meta = invalid or pg.key <> "home" then return invalid
    ev = p5EventAt(pg.meta.events, now)
    if ev = invalid then return invalid
    c = chById(ev.ch)
    if c = invalid or cbTrue(c.lock) or cbTrue(c.adult) then return invalid
    if pfIsKids() and not cbTrue(c.kids) then return invalid
    return ev
end function

' the current slide: a live event that is ON THE AIR wins, else hero item hi, else the hub header
sub p5HeroSet(pg as Object)
    h = pg.hero
    if h = invalid then return
    meta = pg.meta
    now = cbNowSec()
    ev = p5LiveEvent(pg, now)
    pg.ev = ev
    pg.evKey = ""
    h.badge.visible = false
    h.logo.visible = false
    h.trk.visible = false
    h.bar.visible = false
    h.left.visible = false
    btns = []
    img = ""
    if ev <> invalid
        c = chById(ev.ch)
        pg.evKey = ev.ch + Int(ev.s).toStr()
        img = ev.img
        h.badge.visible = true
        h.kick.translation = [120, 290]
        h.kick.text = "NOW ON " + UCase(cbStr(c.name)) + "  " + Chr(183) + "  CH " + cbStr(c.n)
        h.title.text = ev.t
        h.meta.text = ev.sub
        h.desc.text = ev.d
        btns = [{a: "live", l: "Watch Live", pri: true}, {a: "guide", l: "Full Guide", pri: false}]
    else if meta.hero.count() > 0
        if pg.hi >= meta.hero.count() then pg.hi = 0
        it = meta.hero[pg.hi]
        ' only a real 16:9 backdrop (a 2:3 poster stretched to the full screen would look broken; the page colour is better)
        img = it.img
        k = UCase(it.kind)
        if it.net <> "" then k = k + "  " + Chr(183) + "  " + UCase(it.net)
        h.kick.text = k
        h.title.text = it.n
        mt = []
        if it.r > 0 then mt.push(Chr(9733) + " " + Str(Int(it.r * 10 + 0.5) / 10).Trim())
        if it.m <> "" then mt.push(it.m)
        h.meta.text = cbJoin(mt, "   " + Chr(183) + "   ")
        h.desc.text = it.d
        pl = "Play"
        if it.t = "s" and p5HasResume(it) then pl = "Resume"
        btns = [{a: "play", l: pl, pri: true}, {a: "info", l: "More Info", pri: false}]
    else if meta.hub <> invalid
        hb = meta.hub
        img = hb.img
        h.kick.text = "HUB"
        if hb.logo <> ""
            h.logo.visible = true
            h.logo.uri = hb.logo
            h.kick.text = ""
            h.title.text = ""
        else
            h.title.text = hb.n
        end if
        h.meta.text = hb.cnt
        h.desc.text = hb.tag
        if hb.play <> invalid then btns.push({a: "hubplay", l: "Play", pri: true})
        if hb.ch <> "" then btns.push({a: "hublive", l: "Watch Live", pri: btns.count() = 0})
    end if
    ' layout: meta / description follow the title's real height
    y = 330
    if h.logo.visible then y = 380
    tb = h.title.boundingRect()
    th = cbClamp(tb.height, 86, 180)
    if h.title.text = "" then th = 0
    y = y + th + 14
    h.meta.translation = [120, y]
    y = y + 46
    h.desc.translation = [120, y]
    db = h.desc.boundingRect()
    dh = cbClamp(db.height, 34, 112)
    if h.desc.text = "" then dh = 0
    y = y + dh + 30
    if ev <> invalid
        h.trk.visible = true
        h.bar.visible = true
        h.left.visible = true
        h.trk.translation = [120, y + 10]
        h.bar.translation = [120, y + 10]
        h.left.translation = [660, y - 2]
        p5HeroLiveProg(pg, ev, now)
        y = y + 50
    end if
    h.btnY = y
    pg.btns = btns
    if pg.btn >= btns.count() then pg.btn = 0
    p5HeroBtns(pg)
    ' dots for the slides (not for a live event or a hub)
    n = meta.hero.count()
    for i = 0 to h.dots.count() - 1
        d = h.dots[i]
        d.visible = (ev = invalid and n > 1 and i < n)
        d.translation = [120 + 2 * 304 + 24 + i * 34, y + 33]
        d.color = cbAlpha(m.P.tx, 0.27)
        if i = pg.hi then d.color = m.P.ac
    end for
    p5HeroImg(h, img)
end sub

sub p5HeroLiveProg(pg as Object, ev as Object, now as Double)
    h = pg.hero
    if h = invalid or ev = invalid then return
    p = 0
    if ev.e > ev.s then p = (now - ev.s) / (ev.e - ev.s)
    if p < 0 then p = 0
    if p > 1 then p = 1
    w = 520 * p
    if w < 6 then w = 6
    h.bar.width = w
    h.left.text = p5Left(ev.e - now) + "  " + Chr(183) + "  ends " + cbC(ev.e) + " ET"
end sub

sub p5HeroBtns(pg as Object)
    h = pg.hero
    x = 120
    for i = 0 to 1
        b = h.btn[i]
        if i < pg.btns.count()
            d = pg.btns[i]
            foc = (pg.zone = "hero" and pg.btn = i and not m.navF and m.modals.count() = 0)
            b.g.visible = true
            b.g.translation = [x, h.btnY]
            b.f.visible = foc
            b.p.visible = not foc
            if foc
                b.p.opacity = 1.0
                b.l.color = m.P.on
                b.g.scale = [1.04, 1.04]
            else
                b.p.opacity = 0.75
                b.l.color = m.P.meta
                b.g.scale = [1.0, 1.0]
            end if
            b.g.scaleRotateCenter = [140, 36]
            if b.l.text <> d.l then b.l.text = d.l
            x = x + 304
        else
            b.g.visible = false
        end if
    end for
end sub

' cross-fade to a new backdrop once it has loaded (a slow image never leaves a black hero)
sub p5HeroImg(h as Object, u as String)
    if u = ""
        h.bgA.uri = ""
        h.bgB.uri = ""
        return
    end if
    cur = h.bgA
    nxt = h.bgB
    if h.front = 1
        cur = h.bgB
        nxt = h.bgA
    end if
    if cur.uri = u then return
    h.want = u
    nxt.opacity = 0
    nxt.visible = true
    nxt.uri = u
    if nxt.loadStatus = "ready" then p5HeroFlip(h)
end sub

sub onP5HeroImgRun()
    pg = p5Top()
    if pg = invalid or pg.hero = invalid then return
    h = pg.hero
    nxt = h.bgB
    if h.front = 1 then nxt = h.bgA
    if cbStr(h.want) <> "" and nxt.uri = cbStr(h.want) and nxt.loadStatus = "ready" then p5HeroFlip(h)
end sub

sub p5HeroFlip(h as Object)
    cur = h.bgA
    nxt = h.bgB
    if h.front = 1
        cur = h.bgB
        nxt = h.bgA
    end if
    ' the incoming backdrop goes on top of the outgoing one, then fades in
    g = h.g
    g.removeChild(nxt)
    g.insertChild(nxt, 1)
    nxt.visible = true
    tween(nxt, "opacity", 0.0, 1.0, 0.45, "linear")
    h.front = 1 - h.front
    h.want = ""
    if h.fadeT = invalid
        h.fadeT = CreateObject("roSGNode", "Timer")
        h.fadeT.duration = 0.6
        h.fadeT.observeField("fire", "onP5HeroFaded")
    end if
    h.fadeT.control = "stop"
    h.fadeT.control = "start"
end sub

' the cross-fade is over: the backdrop underneath is hidden so the Roku composites one full-screen picture, not two
sub onP5HeroFaded()
    if m.p5 = invalid then return
    pg = p5Top()
    if pg = invalid or pg.hero = invalid then return
    h = pg.hero
    back = h.bgB
    if h.front = 1 then back = h.bgA
    if cbStr(h.want) = "" then back.visible = false
end sub

sub p5HeroTimer(on as Boolean)
    if m.p5HeroT = invalid
        m.p5HeroT = CreateObject("roSGNode", "Timer")
        m.p5HeroT.duration = 8
        m.p5HeroT.repeat = true
        m.p5HeroT.observeField("fire", "onP5HeroAdvance")
    end if
    m.p5HeroT.control = "stop"
    if on then m.p5HeroT.control = "start"
end sub

sub onP5HeroAdvanceRun()
    if m.mode <> "p5" or m.navF or m.modals.count() > 0 then return
    pg = p5Top()
    if pg = invalid or pg.hero = invalid or pg.ev <> invalid or pg.meta = invalid then return
    ' never swap the backdrop (image load + decode + cross-fade) while the viewer is moving in the rails
    if pg.zone <> "hero" then return
    if pg.meta.hero.count() < 2 then return
    pg.hi = (pg.hi + 1) mod pg.meta.hero.count()
    p5HeroSet(pg)
end sub

function p5HasResume(it as Object) as Boolean
    if m.ox = invalid or m.oxSD = invalid then return false
    k = p5ShowK(it.k, it.n)
    if k < 0 then return false
    sd = m.oxSD[k.toStr()]
    if sd = invalid then return false
    for each e in sd.e
        if m.pd.cw[Int(e[0]).toStr()] <> invalid then return true
    end for
    return false
end function

' ---------- zones ----------
sub p5Zone(pg as Object, z as String)
    if pg.list = invalid then return
    pg.zone = z
    h = pg.hero
    if z = "rails"
        ' the billboard steps back to a dimmed backdrop; the focused card's title takes the top; rails slide up
        if h <> invalid
            tween(h.copy, "opacity", h.copy.opacity, 0.0, 0.2, "linear")
            tween(h.dim, "opacity", h.dim.opacity, 0.8, 0.25, "linear")
        end if
        p5HeroTimer(false)
        p5Info(pg)
        if pg.info <> invalid then tween(pg.info.g, "opacity", pg.info.g.opacity, 1.0, 0.25, "linear")
        tween(pg.list, "translation", pg.list.translation, [96.0, p5RailsY(pg)], 0.28)
    else
        if h <> invalid
            tween(h.copy, "opacity", h.copy.opacity, 1.0, 0.28, "linear")
            tween(h.dim, "opacity", h.dim.opacity, 0.0, 0.28, "linear")
        end if
        if pg.info <> invalid then tween(pg.info.g, "opacity", pg.info.g.opacity, 0.0, 0.15, "linear")
        tween(pg.list, "translation", pg.list.translation, [96.0, p5HeroListY()], 0.28)
        p5HeroTimer(true)
    end if
    if h <> invalid then p5HeroBtns(pg)
    p5FocusSync()
end sub

' ---------- focus ownership (5.0.2) ----------
' Exactly one thing owns the remote: the active RowList / MarkupGrid (rails zone, nothing on top of it) or the scene
' (billboard buttons, the top bar, modals, overlays, every other screen). p5WantList() decides; p5FocusSync() makes the
' real SceneGraph focus match it after every key, every list event and every screen change.
' 5.0.1 bug (Corey Feldman vs. The World): handing focus back to the scene was skipped when m.top.hasFocus() said true,
' but on the device that check does not prove the list let go. The RowList kept the real focus while the billboard and
' the top bar only LOOKED focused: Down / OK went to the list, so OK on "Play" or on "Live TV" opened the list's current
' card (the first Continue Watching card), and the billboard never collapsed because the scene never saw Down.
' Now: the scene takes the focus unconditionally whenever the list must not have it (setFocus is cheap), the invariant is
' checked with isInFocusChain() (true for the list or any node inside it), and a failure is logged (Dbg.brs).
function p5WantList(pg as Dynamic) as Boolean
    if m.mode <> "p5" or m.navF or m.modals.count() > 0 then return false
    if pg = invalid or pg.list = invalid or pg.zone <> "rails" then return false
    if m.sleepOv <> invalid and m.sleepOv.visible then return false
    return true
end function

' a Roku keyboard dialog (Search) is really open: it owns the focus (m.sDlg is cleared when it closes; m.top.dialog alone
' can stay set after close on some firmware)
function p5DialogOpen() as Boolean
    return (m.sDlg <> invalid and m.top.dialog <> invalid)
end function

sub p5FocusSync()
    if m.p5 = invalid then return
    pg = p5Top()
    lst = invalid
    if pg <> invalid then lst = pg.list
    if p5WantList(pg)
        if not lst.isInFocusChain()
            lst.setFocus(true)
            dbgFocus("list")
        end if
        p5Mark(pg)
        return
    end if
    if p5DialogOpen() then return
    ' every Prism page's list (also hidden pages under the top one) must let go
    held = false
    for each p in m.p5.stack
        if p.list <> invalid and p.list.isInFocusChain() then held = true
    end for
    m.top.setFocus(true)
    if held
        dbgFocus("scene (taken from list)")
        for each p in m.p5.stack
            if p.list <> invalid and p.list.isInFocusChain()
                ' should never happen; logged so the device test shows it
                dbg("ERR list still in focus chain after scene.setFocus")
                p.list.setFocus(false)
                m.top.setFocus(true)
            end if
        end for
    end if
    if pg <> invalid then p5Mark(pg)
end sub

' the card that shows the focus ring: set by the app on the content node itself (P5Content.foc), only while the list
' really holds the focus, so the ring can never show on a list that does not have the remote (and never fail to show on
' one that does, whatever the firmware's itemHasFocus / rowListHasFocus do)
sub p5Mark(pg as Object)
    n = invalid
    if p5WantList(pg) and pg.list.isInFocusChain() then n = p5NodeAt(pg)
    old = pg.markN
    if old <> invalid and n <> invalid and old.isSameNode(n) then return
    if old <> invalid then old.foc = false
    if n <> invalid then n.foc = true
    pg.markN = n
end sub

' the content node at the list's focus (rows: pg.foc [row, col]; grid: pg.gfoc)
function p5NodeAt(pg as Object) as Dynamic
    if pg.list = invalid or pg.list.content = invalid then return invalid
    if pg.kind = "grid"
        if pg.gfoc = invalid then return invalid
        return pg.list.content.getChild(pg.gfoc)
    end if
    if pg.foc = invalid then return invalid
    row = pg.list.content.getChild(pg.foc[0])
    if row = invalid then return invalid
    return row.getChild(pg.foc[1])
end function

' ---------- keys (keys the list did not use reach the scene, then here) ----------
sub p5Key(k as String)
    pg = p5Top()
    if pg = invalid then return
    if m.p5HeroT <> invalid and pg.hero <> invalid and pg.zone = "hero" then p5HeroTimer(true)
    if pg.zone = "err"
        if k = "ok"
            key = pg.key
            p5PopRaw()
            p5Push(key, "")
        else if k = "up"
            navFocus()
        end if
        return
    end if
    if pg.zone = "load"
        if k = "up" then navFocus()
        return
    end if
    if pg.zone = "hero"
        p5HeroKey(pg, k)
        return
    end if
    ' rails / grid zone: the list moved focus itself; only edges and extra keys arrive here
    if k = "up"
        top = (pg.foc = invalid or pg.foc[0] = 0)
        if pg.kind = "grid" then top = (pg.gfoc = invalid or pg.gfoc < pg.gcols)
        if top
            if pg.hero <> invalid
                p5Zone(pg, "hero")
            else
                navFocus()
            end if
        end if
    else if k = "pp"
        a = p5FocusedAct(pg)
        if a <> invalid then p5Act(a, true)
    else if k = "info" or k = "menu"
        a = p5FocusedAct(pg)
        if a <> invalid then p5Act(a, false)
    else if k = "rw" and pg.kind = "rails" and pg.foc <> invalid
        pg.list.jumpToRowItem = [pg.foc[0], 0]
    end if
    p5FocusSync()
end sub

sub p5HeroKey(pg as Object, k as String)
    n = pg.btns.count()
    nh = 0
    if pg.meta <> invalid and pg.ev = invalid then nh = pg.meta.hero.count()
    if k = "left"
        if pg.btn > 0
            pg.btn = pg.btn - 1
        else if nh > 1
            pg.hi = (pg.hi - 1 + nh) mod nh
            p5HeroSet(pg)
            return
        end if
    else if k = "right"
        if pg.btn < n - 1
            pg.btn = pg.btn + 1
        else if nh > 1
            pg.hi = (pg.hi + 1) mod nh
            pg.btn = 0
            p5HeroSet(pg)
            return
        end if
    else if k = "ff" and nh > 1
        pg.hi = (pg.hi + 1) mod nh
        p5HeroSet(pg)
        return
    else if k = "rw" and nh > 1
        pg.hi = (pg.hi - 1 + nh) mod nh
        p5HeroSet(pg)
        return
    else if k = "up"
        navFocus()
        p5HeroBtns(pg)
        return
    else if k = "down"
        if pg.rowsN > 0 then p5Zone(pg, "rails")
        return
    else if k = "ok" or k = "pp"
        if n = 0 then return
        a = pg.btns[pg.btn].a
        if k = "pp" and pg.btns[0].a <> "guide" then a = pg.btns[0].a
        p5HeroDo(pg, a)
        return
    else
        return
    end if
    p5HeroBtns(pg)
end sub

sub p5HeroDo(pg as Object, a as String)
    dbg("OK hero " + a + " slide=" + cbStr(pg.hi))
    if a = "live" and pg.ev <> invalid
        c = chById(pg.ev.ch)
        if c <> invalid then tune(c)
    else if a = "guide"
        go("guide")
    else if a = "play" or a = "info"
        it = pg.meta.hero[pg.hi]
        if it.t = "s"
            p5Act({t: "s", k: it.k, n: it.n}, a = "play")
        else
            p5Act({t: "m", ci: it.ci, n: it.n}, a = "play")
        end if
    else if a = "hubplay" and pg.meta.hub <> invalid and pg.meta.hub.play <> invalid
        p5Act(pg.meta.hub.play.act, true)
    else if a = "hublive" and pg.meta.hub <> invalid
        c = chById(pg.meta.hub.ch)
        if c <> invalid
            tune(c)
        else
            toast("This channel isn" + Chr(8217) + "t on right now")
        end if
    end if
end sub

' ---------- selection ----------
' rowItemSelected / itemSelected: open exactly the card at the index the list reports. 5.0.2: only when the list is
' really the focus owner. If a list event arrives while the billboard or the top bar is the focus owner (the 5.0.1 bug),
' the OK goes where the viewer sees the focus, never to the list's card.
sub onP5SelectRun(ev as Object)
    pg = p5Top()
    if pg = invalid or pg.list = invalid then return
    d = ev.getData()
    if not p5WantList(pg)
        dbg("STRAY select " + dbgVal(d) + " zone=" + cbStr(pg.zone) + " navF=" + b2i(m.navF).toStr() + " -> rerouted")
        if m.modals.count() > 0 then return
        if m.navF
            navKey("ok")
        else if pg.zone = "hero"
            p5HeroKey(pg, "ok")
        end if
        p5FocusSync()
        return
    end if
    n = invalid
    if pg.kind = "grid"
        if type(d) = "roInt" or type(d) = "roInteger" or type(d) = "Integer"
            n = pg.list.content.getChild(d)
            pg.gfoc = d
        end if
    else
        if type(d) <> "roArray" or d.count() < 2 then return
        row = pg.list.content.getChild(d[0])
        if row <> invalid then n = row.getChild(d[1])
        pg.foc = [d[0], d[1]]
    end if
    if n = invalid then return
    dbg("OK card " + dbgVal(d) + " " + cbStr(n.title))
    p5Act(n.act, false)
end sub

sub onP5FocusRun(ev as Object)
    pg = p5Top()
    if pg = invalid then return
    d = ev.getData()
    if pg.kind = "grid"
        pg.gfoc = d
    else if type(d) = "roArray" and d.count() >= 2
        pg.foc = d
    else
        return
    end if
    dbg("MOVE " + dbgVal(d) + " zone=" + cbStr(pg.zone) + " navF=" + b2i(m.navF).toStr())
    ' the visible focus follows the real one: if the list moved while it was not supposed to own the remote (it can only
    ' move when it has the focus), switch the page to the rails zone instead of showing a stale billboard / bar focus
    if pg.list <> invalid and pg.list.isInFocusChain() and not p5WantList(pg) and m.mode = "p5" and m.modals.count() = 0
        dbg("MIRROR list moved while zone=" + cbStr(pg.zone) + " navF=" + b2i(m.navF).toStr())
        if m.navF
            m.navF = false
            navPaint()
        end if
        if pg.zone = "hero" then p5Zone(pg, "rails") else pg.zone = "rails"
    end if
    ' two label texts + two boolean fields, no images, no node work: safe on every key repeat
    if pg.zone = "rails" and pg.kind = "rails" then p5Info(pg)
    p5Mark(pg)
    dbgOv()
end sub

function p5FocusedAct(pg as Object) as Dynamic
    if pg.list = invalid or pg.list.content = invalid then return invalid
    if pg.kind = "grid"
        if pg.gfoc = invalid then return invalid
        n = pg.list.content.getChild(pg.gfoc)
        if n <> invalid then return n.act
        return invalid
    end if
    if pg.foc = invalid then return invalid
    row = pg.list.content.getChild(pg.foc[0])
    if row = invalid then return invalid
    n = row.getChild(pg.foc[1])
    if n <> invalid then return n.act
    return invalid
end function

' what a card does. play = true: start it (Play button / play key) instead of opening its page
sub p5Act(a as Object, play as Boolean)
    if a = invalid then return
    if a.soon <> invalid
        c = chById(cbStr(a.ch))
        if c = invalid
            toast("This channel isn" + Chr(8217) + "t on right now")
            return
        end if
        s = cbNum(a.s)
        if s <= cbNowSec()
            ' it has started: OK watches it, like the web card after its start
            tune(c)
            return
        end if
        toggleReminder(c, {start: s, end: cbNum(a.e), t: cbStr(a.t), sub: "", ex: {}})
        p5SoonRepaint()
        return
    end if
    if a.cw <> invalid
        vodPlay(Int(cbNum(a.ci)), cbNum(a.pos), invalid, a.hk, Int(cbNum(a.hr)))
        return
    end if
    if a.ch <> invalid
        c = chById(cbStr(a.ch))
        if c <> invalid
            tune(c)
        else
            toast("This channel isn" + Chr(8217) + "t on right now")
        end if
        return
    end if
    if a.hub <> invalid
        p5Push("hub/" + cbStr(a.hub), cbStr(a.n))
        return
    end if
    if a.g <> invalid
        p5Push("g/" + cbStr(a.g), cbStr(a.n))
        return
    end if
    if a.more <> invalid
        mo = cbStr(a.more)
        if mo = "movies"
            go("movies")
        else if mo = "tv"
            go("shows")
        else if mo = "hubs"
            go("hubs")
        else
            p5Push(mo, cbStr(a.n))
        end if
        return
    end if
    if a.t = invalid then return
    ' titles: the On Demand index must be loaded (it usually is: every Prism page asks for it on show)
    if m.ox = invalid
        m.p5Pend = {a: a, play: play}
        toast("Loading" + Chr(8230), 1500)
        oxNeed("p5OxReady")
        return
    end if
    if cbStr(a.t) = "s"
        k = p5ShowK(Int(cbNum(a.k)), cbStr(a.n))
        if k < 0
            toast("This show isn" + Chr(8217) + "t available right now")
            return
        end if
        if play
            oxPlayDefault({kind: "s", k: k})
        else
            oxOpen("show", k)
        end if
    else
        j = m.ox.mvByCi[Int(cbNum(a.ci)).toStr()]
        if j = invalid
            toast("This movie isn" + Chr(8217) + "t available right now")
            return
        end if
        if play
            oxPlayDefault({kind: "m", j: Int(j)})
        else
            oxOpen("movie", Int(j))
        end if
    end if
end sub

' the feed's series key, checked against the loaded index by name (the index may have been rebuilt since the feed)
function p5ShowK(k as Integer, n as String) as Integer
    if m.ox = invalid then return -1
    if k >= 0 and k < m.ox.sh.count() and cbStr(m.ox.sh[k][0]) = n then return k
    for i = 0 to m.ox.sh.count() - 1
        if cbStr(m.ox.sh[i][0]) = n then return i
    end for
    return -1
end function

sub p5OxReady()
    if m.p5Pend <> invalid
        p = m.p5Pend
        m.p5Pend = invalid
        if m.mode = "p5" then p5Act(p.a, p.play)
    end if
    ' Continue Watching gets its posters once the index is here
    pg = p5Top()
    if m.mode = "p5" and pg <> invalid and pg.kind = "rails" and pg.meta <> invalid then p5ClientRows(pg, false)
end sub

' ---------- grid page (genre, decade, Hubs) ----------
sub p5BuildGrid(pg as Object)
    meta = pg.meta
    pg.kind = "grid"
    t = meta.title
    if t = "" then t = pg.title
    tl = mkLbl(pg.g, t, 96, 130, 1400, 64, "b", 700, 52, tc("txt"))
    tl.font = p5Font(700, 52)
    sb = meta.sub
    if meta.n > 0
        if sb <> "" then sb = sb + "  " + Chr(183) + "  "
        sb = sb + meta.n.toStr() + " titles"
        if meta.grid = "hub" then sb = meta.sub
    end if
    sl = mkLbl(pg.g, sb, 96, 198, 1400, 34, "b", 600, 24, tc("txt2"))
    sl.font = p5Font(600, 24)
    if meta.n = 0
        mkLbl(pg.g, "Nothing here yet.", 96, 480, 1728, 60, "b", 600, 30, tc("txt2"), "center")
        pg.zone = "rails"
        return
    end if
    gr = pg.g.createChild("MarkupGrid")
    gr.itemComponentName = "P5Item"
    gr.translation = [96, 280]
    gr.drawFocusFeedback = false
    gr.vertFocusAnimationStyle = "floatingFocus"
    if meta.grid = "hub" or meta.grid = "tile"
        gr.itemSize = [320, 180]
        gr.itemSpacing = [40, 56]
        gr.numColumns = 5
        gr.numRows = 4
        pg.gcols = 5
    else
        gr.itemSize = [210, 315]
        gr.itemSpacing = [40, 56]
        gr.numColumns = 7
        gr.numRows = 3
        pg.gcols = 7
    end if
    gr.observeField("itemSelected", "onP5Select")
    gr.observeField("itemFocused", "onP5Focus")
    gr.content = pg.content
    pg.list = gr
    pg.gfoc = 0
    pg.zone = "rails"
end sub

' resume points changed (cloud sync): refresh Continue Watching on the page that is up
sub p5Refresh()
    pg = p5Top()
    if pg <> invalid and pg.kind = "rails" and pg.meta <> invalid and pg.list <> invalid then p5ClientRows(pg, false)
end sub
