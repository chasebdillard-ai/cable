' ---------- data: lineup, channel schedules, On Demand catalog (lazy, cached) ----------
sub dataInit()
    m.CH = invalid
    m.chIdx = {}
    m.chAlias = {}
    m.chRenum = {}
    m.chCache = {}
    m.chOrder = []
    m.chInflight = {}
    m.chQueue = []
    m.chWait = {}
    m.items = {}        ' catalog chunk n -> rows
    m.itemWait = {}     ' chunk n -> [callbacks]
    m.menus = {}        ' od3 menu key -> menu
    m.meta = invalid
    m.home3 = invalid
    loadGuide()
    fetchJson(m.base + "od3/home.json", "home3", "onHome3")
end sub

sub loadGuideRun()
    fetchJson(m.base + "guide.json", "guide", "onGuideLoaded")
end sub

sub onGuideLoadedRun(ev as Object)
    t = takeTask(ev)
    if t.error <> "" or t.obj = invalid or type(t.obj.ch) <> "roArray"
        m.guideErr = t.error
        if m.guideErr = "" then m.guideErr = "no channels"
        introLineup(false)
        return
    end if
    m.CH = []
    m.chIdx = {}
    sunNow = CreateObject("roDateTime").AsSeconds() ' 2027-01-02 channel sunset: guide.json sun (unix s) drops the channel
    for each c in t.obj.ch
        if type(c) = "roAssociativeArray" and c.id <> invalid and not (cbNum(c.sun) > 0 and sunNow >= cbNum(c.sun))
            ch = {n: cbStr(c.n), id: cbStr(c.id), name: cbStr(c.name), logo: cbStr(c.logo), k: cbStr(c.k), lock: (cbNum(c.lock) = 1 and cbNum(c.adult) <> 1), bug: cbStr(c.bug), bp: cbStr(c.bp), bs: cbNum(c.bs), call: cbStr(c.call), tag: cbStr(c.tag), g: c.g, cat: c.cat, kids: (cbNum(c.kids) = 1), sty: c.sty, web: cbStr(c.web), radio: (cbNum(c.radio) = 1), freq: cbStr(c.freq), live: (cbNum(c.hls1) = 1), aka: cbStr(c.aka), adult: (cbNum(c.adult) = 1)}
            if type(ch.g) <> "roArray" then ch.g = []
            if type(ch.cat) <> "roArray" then ch.cat = []
            if ch.radio then ch.k = "radio"
            if ch.k = "hls" or ch.k = "radio" then ch.live = true
            if ch.call = "" then ch.call = ch.name
            ch.idx = m.CH.count()
            m.chIdx[ch.id] = ch.idx
            m.CH.push(ch)
        end if
    end for
    m.popup = invalid
    if type(t.obj.popup) = "roAssociativeArray" then m.popup = t.obj.popup
    ' retired channel ids / numbers that now redirect (live.json alias / renum, e.g. TNN 75 -> Spike)
    m.chAlias = {}
    if type(t.obj.alias) = "roAssociativeArray" then m.chAlias = t.obj.alias
    m.chRenum = {}
    if type(t.obj.renum) = "roAssociativeArray" then m.chRenum = t.obj.renum
    ' 30-day "moved" hint after the 2026-12-28 renumbering (live.json moved / moved_until): old number -> channel id
    m.chMoved = {}
    m.chMovedUntil = 0
    if type(t.obj.moved) = "roAssociativeArray" then m.chMoved = t.obj.moved
    if t.obj.moved_until <> invalid then m.chMovedUntil = cbNum(t.obj.moved_until)
    favAliasFix()
    perksAddOwn()
    introLineup(true)
end sub

function chById(id as String) as Dynamic
    if m.CH = invalid then return invalid
    i = m.chIdx[id]
    if i = invalid and m.chAlias <> invalid and m.chAlias[id] <> invalid then i = m.chIdx[cbStr(m.chAlias[id])]
    if i = invalid then return invalid
    return m.CH[i]
end function

' favorites saved under a retired channel id move to the channel that replaced it (TNN -> Spike)
sub favAliasFix()
    if m.pd = invalid or type(m.pd.fav) <> "roArray" or m.chAlias = invalid then return
    out = []
    ch = false
    for each f in m.pd.fav
        id = cbStr(f)
        if m.chAlias[id] <> invalid
            id = cbStr(m.chAlias[id])
            ch = true
        end if
        if cbIdxOf(out, id) < 0 then out.push(id)
    end for
    if ch
        m.pd.fav = out
        pdSave()
    end if
end sub

function chByNum(n as String) as Dynamic
    if m.CH = invalid then return invalid
    ' Gi(): drop leading zeros
    while Len(n) > 1 and Left(n, 1) = "0"
        n = Mid(n, 2)
    end while
    for each c in m.CH
        if c.n = n then return c
    end for
    if m.chRenum <> invalid and m.chRenum[n] <> invalid then return chById(cbStr(m.chRenum[n]))
    return invalid
end function

' "MTV moved to 850" when an old number now belongs to another channel (until moved_until); "" otherwise
function chMovedMsg(n as String) as String
    if m.chMoved = invalid or m.chMovedUntil = invalid or m.chMovedUntil <= 0 then return ""
    if cbNowSec() >= m.chMovedUntil then return ""
    while Len(n) > 1 and Left(n, 1) = "0"
        n = Mid(n, 2)
    end while
    if m.chMoved[n] = invalid then return ""
    c = chById(cbStr(m.chMoved[n]))
    if c = invalid or c.n = n or c.adult then return ""
    if pfIsKids() and not c.kids then return ""
    return c.name + " moved to " + c.n
end function

' guide chips / Live Now rows (app.js ba)
function chInCat(c as Object, k as String) as Boolean
    if k = "live" then return c.live
    return cbIdxOf(c.cat, k) >= 0
end function

' app.js Ut()/Bt(): the channels the guide and channel surfing walk through
function lineup(filter as String) as Object
    out = []
    if m.CH = invalid then return out
    hideOn = (m.pset.showhid <> "show")
    if filter = "fav"
        for each id in m.pd.fav
            c = chById(id)
            if c <> invalid then out.push(c)
        end for
        if out.count() = 0 then filter = "all"
    end if
    if filter = "local"
        for each id in localChannels()
            c = chById(id)
            if c <> invalid then out.push(c)
        end for
        if out.count() = 0 then filter = "all"
    end if
    if out.count() = 0
        for each c in m.CH
            if (not hideOn or not isHidden(c.id)) and (filter = "all" or chInCat(c, filter)) then out.push(c)
        end for
        if out.count() = 0 then out = m.CH
    end if
    ' channel types (Perks)
    ct = ctype()
    if ct <> "all"
        f = []
        for each c in out
            if ctOk(c) or (m.playCh <> invalid and c.id = m.playCh.id) then f.push(c)
        end for
        if f.count() > 0 then out = f
    end if
    ' Kids profiles: only the Kids lineup
    if pfIsKids()
        f = []
        for each c in out
            if c.kids or (m.kidOk <> invalid and cbTrue(m.kidOk[c.id])) then f.push(c)
        end for
        if f.count() > 0 then out = f
    end if
    return out
end function

function ctype() as String
    v = m.pset.ctype
    if (v = "yt" or v = "live") and perksOn() then return v
    return "all"
end function

function ctOk(c as Object) as Boolean
    v = ctype()
    if v = "all" then return true
    if Left(c.id, 9) = "mychannel" then return true
    if v = "yt" then return c.k = "seq" or c.k = "yt"
    return c.live or c.k = "web"
end function

' ---------- ch/<id>.json cache ----------
' cb: name of a sub(id as String) called when the feed arrives (or fails)
sub chLoad(id as String, force = false as Boolean)
    if not force and chGet(id) <> invalid then return
    if m.chInflight[id] <> invalid then return
    for each q in m.chQueue
        if q = id then return
    end for
    if force then m.chQueue.Unshift(id) else m.chQueue.push(id)
    chPump()
end sub

sub chPump()
    while m.chQueue.count() > 0 and m.chInflight.count() < 4
        id = m.chQueue.Shift()
        m.chInflight[id] = true
        c = chById(id)
        if c <> invalid and Left(id, 9) = "mychannel"
            m.chInflight.Delete(id)
            m.chCache[id] = {j: perksOwnFeed(c), at: cbNowSec()}
            chArrived(id, "", m.chCache[id].j)
        else
            fetchJson(m.base + "ch/" + id + ".json", "ch:" + id, "onChLoaded")
        end if
    end while
end sub

sub onChLoadedRun(ev as Object)
    t = takeTask(ev)
    id = Mid(t.tag, 4)
    m.chInflight.Delete(id)
    er = t.error
    j = invalid
    if er = "" then j = t.obj
    if j <> invalid
        m.chCache[id] = {j: j, at: cbNowSec()}
        m.chOrder.push(id)
        while m.chOrder.count() > 48
            old = m.chOrder.Shift()
            if m.playCh = invalid or m.playCh.id <> old then m.chCache.Delete(old)
        end while
    end if
    chArrived(id, er, j)
    chPump()
end sub

sub chArrived(id as String, er as String, j as Dynamic)
    cgOnFeed(id)
    if m.mode = "guide" then guideOnFeed(id)
    if m.mode = "home" then homeOnFeed(id)
    if m.miniG <> invalid and m.miniG.visible then miniOnFeed(id)
    liveOnFeed(id, er, j)
end sub

' cached feed for a channel, or invalid when missing or older than 30 minutes
function chGet(id as String) as Dynamic
    c = m.chCache[id]
    if c = invalid then return invalid
    if cbNowSec() - c.at > 1800 then return invalid
    return c.j
end function

' a feed even when stale (better than nothing while a fresh copy loads)
function chGetAny(id as String) as Dynamic
    c = m.chCache[id]
    if c = invalid then return invalid
    if cbNowSec() - c.at > 1800 then chLoad(id)
    return c.j
end function

' what is on a channel at t (invalid while its schedule is loading)
function chProg(c as Object, t as Double) as Dynamic
    if c = invalid then return invalid
    if c.k = "web"
        return {start: t - 1, end: t + 86400, t: c.name, sub: tagSub(c), cls: "live", live: true, fill: true, ci: -1, kind: "web", src: c.web, so: 0, ex: {}}
    end if
    j = chGetAny(c.id)
    if j = invalid
        chLoad(c.id)
        return invalid
    end if
    return cbProgAt(j, t, c)
end function

function chProgs(c as Object, t0 as Double, t1 as Double) as Dynamic
    if c.k = "web"
        return [{start: t0 - 3600, end: t1 + 3600, t: c.name, sub: tagSub(c), cls: "live", live: true, fill: true, ci: -1, kind: "web", src: c.web, so: 0, ex: {}}]
    end if
    j = chGetAny(c.id)
    if j = invalid
        chLoad(c.id)
        return invalid
    end if
    return cbProgs(j, t0, t1, c)
end function

function tagSub(c as Object) as String
    s = c.tag
    if LCase(Left(s, 5)) = "live:" then s = Mid(s, 6).Trim()
    return s
end function

' ---------- catalog rows (od3/i/<n>.json) ----------
' row: [src, title, dur, srcIdx, show, s, e, ty, yr, up, genres[], cast[], art, kid, dead]
function itemRow(ci as Integer) as Dynamic
    n = Int(ci / 1000)
    ch = m.items[n.toStr()]
    if ch = invalid then return invalid
    k = ci - n * 1000
    if k < 0 or k >= ch.count() then return invalid
    return ch[k]
end function

' make sure the chunk holding ci is loaded, then call cb(ci) (a sub name in this scope)
sub itemNeed(ci as Integer, cb as String)
    if ci < 0 then return
    n = Int(ci / 1000)
    key = n.toStr()
    if m.items[key] <> invalid
        callSub(cb, ci)
        return
    end if
    w = m.itemWait[key]
    if w = invalid
        m.itemWait[key] = [{cb: cb, ci: ci}]
        fetchJson(m.base + "od3/i/" + key + ".json", "it:" + key, "onItemChunk", true)
    else
        w.push({cb: cb, ci: ci})
    end if
end sub

sub onItemChunkRun(ev as Object)
    t = takeTask(ev)
    key = Mid(t.tag, 4)
    if t.error = "" and t.arr <> invalid
        m.items[key] = t.arr
        ' keep at most 6 chunks in memory
        if m.itemKeys = invalid then m.itemKeys = []
        m.itemKeys.push(key)
        while m.itemKeys.count() > 6
            old = m.itemKeys.Shift()
            m.items.Delete(old)
        end while
    end if
    w = m.itemWait[key]
    m.itemWait.Delete(key)
    if w <> invalid and m.items[key] <> invalid
        for each x in w
            callSub(x.cb, x.ci)
        end for
    end if
end sub

sub callSub(name as String, ci as Integer)
    if name = "guideItemReady" then guideItemReady(ci)
    if name = "odItemReady" then odItemReady(ci)
    if name = "vodItemReady" then vodItemReady(ci)
    if name = "homeItemReady" then homeItemReady(ci)
    if name = "searchItemReady" then searchItemReady(ci)
    if name = "mineItemReady" then mineItemReady(ci)
    if name = "liveItemReady" then liveItemReady(ci)
    if name = "cwTitleReady" then cwTitleReady(ci)
    if name = "oxItemReady" then oxItemReady(ci)
end sub

' A(): catalog row -> named fields
function itemObj(ci as Integer) as Dynamic
    r = itemRow(ci)
    if r = invalid then return invalid
    o = {i: ci, id: cbStr(r[0]), t: cbStr(r[1]), d: cbNum(r[2]), src: Int(cbNum(r[3])), sh: -1, s: 0, e: 0, ty: cbStr(r[7]), yr: Int(cbNum(r[8])), up: cbStr(r[9]), g: r[10], cast: r[11], art: "", kid: 1, dead: 0}
    if r[4] <> invalid then o.sh = Int(cbNum(r[4]))
    o.s = Int(cbNum(r[5]))
    o.e = Int(cbNum(r[6]))
    if r.count() > 12 then o.art = cbArt(o.id, cbStr(r[12])) else o.art = cbArt(o.id, "")
    if r.count() > 13 then o.kid = Int(cbNum(r[13]))
    if r.count() > 14 then o.dead = Int(cbNum(r[14]))
    if type(o.g) <> "roArray" then o.g = []
    if type(o.cast) <> "roArray" then o.cast = []
    return o
end function

' ---------- od3/meta.json (networks, genres, people, shows) ----------
sub metaNeed(cb as String)
    if m.meta <> invalid
        metaCall(cb)
        return
    end if
    if m.metaWait = invalid then m.metaWait = []
    m.metaWait.push(cb)
    if m.metaWait.count() = 1 then fetchJson(m.base + "od3/meta.json", "meta", "onMeta")
end sub

sub onMetaRun(ev as Object)
    t = takeTask(ev)
    if t.error = "" and t.obj <> invalid then m.meta = t.obj
    w = m.metaWait
    m.metaWait = []
    if m.meta = invalid or w = invalid then return
    for each cb in w
        metaCall(cb)
    end for
end sub

sub metaCall(cb as String)
    if cb = "guideMetaReady" then guideMetaReady()
    if cb = "searchMetaReady" then searchMetaReady()
    if cb = "odMetaReady" then odMetaReady()
    if cb = "settingsMetaReady" then settingsMetaReady()
    if cb = "homeMetaReady" then homeMetaReady()
end sub

function showName(sh as Integer) as String
    if m.meta = invalid or sh < 0 or sh >= m.meta.shows.count() then return ""
    return cbStr(m.meta.shows[sh][0])
end function

function netName(si as Integer) as String
    if m.meta = invalid or si < 0 or si >= m.meta.src.count() then return ""
    return cbStr(m.meta.src[si][1])
end function

function genreNames(g as Object) as String
    if m.meta = invalid then return ""
    a = []
    for each k in g
        i = Int(cbNum(k))
        if i >= 0 and i < m.meta.genres.count() then a.push(m.meta.genres[i])
    end for
    return cbJoin(a, ", ")
end function

function peopleNames(p as Object, n as Integer) as String
    if m.meta = invalid then return ""
    a = []
    for each k in p
        i = Int(cbNum(k))
        if i >= 0 and i < m.meta.people.count() and a.count() < n then a.push(m.meta.people[i])
    end for
    return cbJoin(a, ", ")
end function

' ---------- od3 menus ----------
sub menuNeed(key as String, cb as String)
    if key = "cw" then cwMenuBuild()
    if m.menus[key] <> invalid
        menuCall(cb, key)
        return
    end if
    if m.menuWait = invalid then m.menuWait = {}
    w = m.menuWait[key]
    if w = invalid
        m.menuWait[key] = [cb]
        fetchJson(m.base + "od3/m/" + key + ".json", "mn:" + key, "onMenu")
    else
        w.push(cb)
    end if
end sub

sub onMenuRun(ev as Object)
    t = takeTask(ev)
    key = Mid(t.tag, 4)
    w = m.menuWait[key]
    m.menuWait.Delete(key)
    if t.error = "" and t.obj <> invalid
        m.menus[key] = t.obj
        if m.menuKeys = invalid then m.menuKeys = []
        m.menuKeys.push(key)
        while m.menuKeys.count() > 20
            old = m.menuKeys.Shift()
            if old <> "root" then m.menus.Delete(old)
        end while
    end if
    if w = invalid then return
    for each cb in w
        if m.menus[key] <> invalid then menuCall(cb, key) else menuFail(cb, key, t.error)
    end for
end sub

sub menuCall(cb as String, key as String)
    if cb = "odMenuReady" then odMenuReady(key)
    if cb = "homeMenuReady" then homeMenuReady(key)
    if cb = "mineMenuReady" then mineMenuReady(key)
end sub

sub menuFail(cb as String, key as String, er as String)
    if cb = "odMenuReady" then odMenuFail(key, er)
end sub

sub onHome3Run(ev as Object)
    t = takeTask(ev)
    if t.error = "" and t.obj <> invalid then m.home3 = t.obj
    if m.mode = "home" then homeRowsRefresh()
end sub
