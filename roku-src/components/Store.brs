' ---------- saved data (Roku registry, section "cable3"; 16 KB per channel, so every list is capped) ----------
' "pf"   profiles: {list: [{id, name, av (0-19), col, kids, img}], act, pin (Kids parent PIN hash, ext.js hpin), n}
' "p_<id>" per profile (profiles.js swaps these per profile): settings, theme, favorites, recent, reminders,
'          (5.0.3: the theme pick is set.th5, default "prism"; the 4.x pick set.theme is kept but no longer read)
'          Continue Watching, DVR, hidden channels, Cable Wrapped
' "dev"  device: logo choice, parental controls, ticker dismissed, last-used profile
' "perks" device Cable Perks state (perks.js keeps it per device too)
sub storeInit()
    m.AVN = 20
    m.COL = ["#e8173f", "#f5b841", "#3ddc97", "#7cc4ff", "#a66bff", "#ff7ac6", "#ff8a3d", "#2a3149"]
    m.pf = cbRegGet("cable3", "pf")
    if type(m.pf) <> "roAssociativeArray" or type(m.pf.list) <> "roArray" or m.pf.list.count() = 0
        m.pf = {list: [{id: "p1", name: "Main", av: 0, col: m.COL[0], kids: false}], act: "p1", pin: "", n: 1}
        old = cbRegGet("cable2", "profiles") ' bring 2.1 profiles over once
        if type(old) = "roArray" and old.count() > 0
            m.pf.list = []
            k = 0
            for each p in old
                m.pf.list.push({id: cbStr(p.id), name: cbStr(p.name), av: (k * 3) mod 20, col: m.COL[k mod 8], kids: cbTrue(p.kids)})
                k = k + 1
            end for
            m.pf.act = m.pf.list[0].id
            m.pf.n = m.pf.list.count()
        end if
        pfSave()
    end if
    if m.pf.pin = invalid then m.pf.pin = ""
    found = false
    for each p in m.pf.list
        if p.id = m.pf.act then found = true
    end for
    if not found then m.pf.act = m.pf.list[0].id
    m.devset = cbRegGet("cable3", "dev")
    if type(m.devset) <> "roAssociativeArray" then m.devset = {logo: "auto"}
    pdLoad()
end sub

sub pfSave()
    cbRegPut("cable3", "pf", m.pf)
end sub

sub devSave()
    cbRegPut("cable3", "dev", m.devset)
end sub

function pfCur() as Object
    for each p in m.pf.list
        if p.id = m.pf.act then return p
    end for
    return m.pf.list[0]
end function

function pfGet(id as String) as Dynamic
    for each p in m.pf.list
        if p.id = id then return p
    end for
    return invalid
end function

function pfIsKids() as Boolean
    return cbTrue(pfCur().kids)
end function

sub pdLoad()
    d = cbRegGet("cable3", "p_" + m.pf.act)
    if type(d) <> "roAssociativeArray" then d = {}
    def = {theme: "modern", th5: "prism", start: "home", cc: 0, pz: "normal", sleep: 0, rlead: 0, ticker: "all", local: "nat", ctype: "all", ts: "normal", hc: 0, cs: "medium", cb: "see", rm: "auto", ds: "auto", flip: 0, mvn: 2, guidef: "all", showhid: "hide", bgaudio: 0, ambi: 0, pip: 0, flips: 0}
    if type(d.set) <> "roAssociativeArray" then d.set = {}
    for each k in def
        if d.set[k] = invalid then d.set[k] = def[k]
    end for
    for each k in ["fav", "sh", "recent", "rem", "hide", "dvrp", "order", "hx", "rs"]
        if type(d[k]) <> "roArray" then d[k] = []
    end for
    for each k in ["cw", "cwx", "dvr", "ser", "wr", "lastch", "cust"]
        if type(d[k]) <> "roAssociativeArray" then d[k] = {}
    end for
    m.pd = d
    m.pset = d.set
    m.cwNext = 0 ' Continue Watching everywhere: sync this profile soon
    ' 2.1 favorites (channel ids) carry over to the profile with the same id
    old = cbRegGet("cable2", "p_" + m.pf.act)
    if type(old) = "roAssociativeArray" and type(old.fav) = "roArray" and d.fav.count() = 0 and not cbTrue(d.migrated)
        for each f in old.fav
            d.fav.push(cbStr(f))
        end for
        d.migrated = true
        pdSave()
    end if
    favAliasFix()
end sub

sub pdSave()
    ' keep the registry small: trim the lists
    capList(m.pd.recent, 12)
    capList(m.pd.hx, 24)
    capList(m.pd.rs, 8)
    capList(m.pd.rem, 24)
    capList(m.pd.dvrp, 30)
    capAA(m.pd.cw, 12, 2)
    capAA(m.pd.cwx, 16, 0)
    capDvr(m.pd.dvr, 16)
    cbRegPut("cable3", "p_" + m.pf.act, m.pd)
end sub

sub capList(a as Object, n as Integer)
    while a.count() > n
        a.Shift()
    end while
end sub

' keep the n newest entries of {key: [..., ts at index ti]} (ti = 0 when the value is the timestamp)
sub capAA(aa as Object, n as Integer, ti as Integer)
    if aa.count() <= n then return
    keys = []
    for each k in aa
        v = aa[k]
        ts = 0
        if type(v) = "roArray" and v.count() > ti then ts = cbNum(v[ti]) else ts = cbNum(v)
        keys.push({k: k, t: ts})
    end for
    keys.SortBy("t")
    i = 0
    while aa.count() > n and i < keys.count()
        aa.Delete(keys[i].k)
        i = i + 1
    end while
end sub

' ---------- favorites / recent / hidden ----------
function isFav(id as String) as Boolean
    return cbIdxOf(m.pd.fav, id) >= 0
end function

sub toggleFav(id as String)
    i = cbIdxOf(m.pd.fav, id)
    if i >= 0
        m.pd.fav.Delete(i)
        toast("Removed from Favorites")
    else
        m.pd.fav.push(id)
        toast("Added to Favorites " + Chr(9733))
    end if
    pdSave()
end sub

function isFavShow(n as String) as Boolean
    return cbIdxOf(m.pd.sh, n) >= 0
end function

sub toggleFavShow(n as String)
    i = cbIdxOf(m.pd.sh, n)
    if i >= 0
        m.pd.sh.Delete(i)
        toast("Removed from Favorites")
    else
        m.pd.sh.push(n)
        toast("Added to Favorites " + Chr(9733))
    end if
    pdSave()
end sub

sub addRecent(id as String)
    i = cbIdxOf(m.pd.recent, id)
    if i >= 0 then m.pd.recent.Delete(i)
    m.pd.recent.push(id)
    capList(m.pd.recent, 12)
end sub

function recentList() as Object
    out = []
    for i = m.pd.recent.count() - 1 to 0 step -1
        c = chById(m.pd.recent[i])
        if c <> invalid then out.push(c)
    end for
    return out
end function

function isHidden(id as String) as Boolean
    return cbIdxOf(m.pd.hide, id) >= 0
end function

' ---------- custom theme (themes.js "Make Your Own") ----------
function custGet() as Object
    c = m.pd.cust
    if type(c) <> "roAssociativeArray" then c = {}
    out = {bg: "#0b1a3a", ac: "#f5b841", tx: "#f3f5fa", font: 0, set: false}
    if c.bg <> invalid then out.bg = c.bg
    if c.ac <> invalid then out.ac = c.ac
    if c.tx <> invalid then out.tx = c.tx
    if c.font <> invalid then out.font = c.font
    if c.set <> invalid then out.set = c.set
    return out
end function

sub themeCustomize(c as Object)
    T = {}
    for each k in m.themes["custom"]
        T[k] = m.themes["custom"][k]
    end for
    bg = c.bg
    tx = c.tx
    ac = c.ac
    light = (Val(Mid(bg, 2, 2), 16) + Val(Mid(bg, 4, 2), 16) + Val(Mid(bg, 6, 2), 16)) > 600
    cv = {bg: cbCol(bg), s1: cbCol(cbMix(bg, tx, 0.05)), s2: cbCol(cbMix(bg, tx, 0.09)), s3: cbCol(cbMix(bg, tx, 0.14)), tx: cbCol(tx), tx2: cbCol(cbMix(tx, bg, 0.3)), tx3: cbCol(cbMix(tx, bg, 0.5)), ac: cbCol(ac), light: light}
    T.cv = cv
    T.gen = true
    fonts = ["roboto", "serif", "nunito", "mono", "roboto", "nunito"]
    f = Int(cbNum(c.font))
    if f < 0 or f > 5 then f = 0
    T.fb = fonts[f]
    T.fh = fonts[f]
    focusTx = "0x0A0C12FF"
    if light then focusTx = cv.bg
    T.c = {bg: cv.bg, txt: cv.tx, txt2: cv.tx2, mut: cv.tx3, nav: cv.tx2, navOn: cv.tx, clock: cv.tx2, num: cv.tx2, numCur: cv.ac, prog: cv.ac, progF: cv.ac, cell: cv.tx, focus: focusTx, chip: cv.tx2, chipOn: cv.tx, btn: cv.tx, btnPri: "0xFFFFFFFF", od: cv.tx, odSel: focusTx, accent: cv.ac, crumb: cv.tx2, li: cv.tx, liF: focusTx, liV: focusTx, pill: cv.ac, h2: cv.tx, ct: cv.tx, cs: cv.tx3, next: cv.tx3, nextB: cv.tx2, heroSub: cv.tx2, heroTitle: cv.tx, now: cv.ac, now2: cv.ac}
    m.T = T
end sub

' DVR entries are {start, ...}: keep the newest n (the Roku registry is 16 KB for the whole app)
sub capDvr(aa as Object, n as Integer)
    if aa.count() <= n then return
    keys = []
    for each k in aa
        keys.push({k: k, t: cbNum(aa[k].start)})
    end for
    keys.SortBy("t")
    i = 0
    while aa.count() > n and i < keys.count()
        aa.Delete(keys[i].k)
        i = i + 1
    end while
end sub

' ---------- 4.0 watch history per profile (web beta.js cable_bxh<profile>) ----------
' m.pd.hx: oldest first, [ci, kind "s"|"m"|"", ref (series k | movie row j | -1), sh (od3 show index)]
sub histAdd(ci as Integer, kind as String, ref as Integer, sh = -1 as Integer)
    if type(m.pd.hx) <> "roArray" then m.pd.hx = []
    out = []
    for each h in m.pd.hx
        same = (type(h) = "roArray" and h.count() >= 3 and Int(cbNum(h[0])) = ci)
        if not same and kind = "s" and type(h) = "roArray" and h.count() >= 3 and cbStr(h[1]) = "s" and Int(cbNum(h[2])) = ref then same = true
        if not same then out.push(h)
    end for
    out.push([ci, kind, ref, sh])
    m.pd.hx = out
    pdSave()
end sub

' resolved history, newest first: [{ci, kind, ref}] (unknown kinds resolved through the odx index when loaded)
function histList() as Object
    out = []
    if type(m.pd.hx) <> "roArray" then return out
    for i = m.pd.hx.count() - 1 to 0 step -1
        h = m.pd.hx[i]
        if type(h) = "roArray" and h.count() >= 3
            e = {ci: Int(cbNum(h[0])), kind: cbStr(h[1]), ref: Int(cbNum(h[2]))}
            if e.kind = "" and h.count() >= 4 then oxResolve(e, Int(cbNum(h[3])))
            if e.kind <> "" then out.push(e)
        end if
    end for
    return out
end function

' per-profile recent searches (newest last)
sub recentSearchAdd(q as String)
    q = q.Trim()
    if Len(q) < 2 then return
    i = cbIdxOf(m.pd.rs, q)
    if i >= 0 then m.pd.rs.Delete(i)
    m.pd.rs.push(q)
    pdSave()
end sub
