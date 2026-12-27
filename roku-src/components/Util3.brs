' Cable Roku 3.0 helpers: Eastern time (the web app shows every time in ET), formatting, program lists.

' ---------- Eastern time (same DST rule as app.js G()) ----------
function cbEtOffset(t as Double) as Integer
    d = CreateObject("roDateTime")
    d.FromSeconds(Int(t))
    y = d.GetYear()
    ' 2nd Sunday of March 07:00 UTC .. 1st Sunday of November 06:00 UTC
    s = cbUtcSec(y, 3, cbNthSun(y, 3, 2), 7)
    e = cbUtcSec(y, 11, cbNthSun(y, 11, 1), 6)
    if t >= s and t < e then return -4 * 3600
    return -5 * 3600
end function

function cbUtcSec(y as Integer, mo as Integer, dd as Integer, h as Integer) as Double
    d = CreateObject("roDateTime")
    ys = y.toStr()
    ms = mo.toStr()
    if mo < 10 then ms = "0" + ms
    ds = dd.toStr()
    if dd < 10 then ds = "0" + ds
    hs = h.toStr()
    if h < 10 then hs = "0" + hs
    d.FromISO8601String(ys + "-" + ms + "-" + ds + "T" + hs + ":00:00Z")
    return 0# + d.AsSeconds()
end function

function cbNthSun(y as Integer, mo as Integer, n as Integer) as Integer
    d = CreateObject("roDateTime")
    ms = mo.toStr()
    if mo < 10 then ms = "0" + ms
    d.FromISO8601String(y.toStr() + "-" + ms + "-01T12:00:00Z")
    dow = d.GetDayOfWeek() ' 0 = Sunday
    first = 1 + ((7 - dow) mod 7)
    return first + 7 * (n - 1)
end function

' {h, mi, dow, mo, day, y} of unix t in Eastern time
function cbEt(t as Double) as Object
    d = CreateObject("roDateTime")
    d.FromSeconds(Int(t + cbEtOffset(t)))
    return {h: d.GetHours(), mi: d.GetMinutes(), dow: d.GetDayOfWeek(), mo: d.GetMonth(), day: d.GetDayOfMonth(), y: d.GetYear()}
end function

' app.js S(): "3:06a"
function cbS(t as Double) as String
    e = cbEt(t)
    h = e.h mod 12
    if h = 0 then h = 12
    mm = e.mi.toStr()
    if e.mi < 10 then mm = "0" + mm
    ap = "a"
    if e.h >= 12 then ap = "p"
    return h.toStr() + ":" + mm + ap
end function

' app.js C(): "3:16 AM"
function cbC(t as Double) as String
    e = cbEt(t)
    h = e.h mod 12
    if h = 0 then h = 12
    mm = e.mi.toStr()
    if e.mi < 10 then mm = "0" + mm
    ap = " AM"
    if e.h >= 12 then ap = " PM"
    return h.toStr() + ":" + mm + ap
end function

' app.js D(): "22 min", "1h 5m", "2h "
function cbD(sec as Double) as String
    t = Int(sec / 60 + 0.5)
    if t >= 60
        r = t mod 60
        s = Int(t / 60).toStr() + "h "
        if r > 0 then s = s + r.toStr() + "m"
        return s
    end if
    return t.toStr() + " min"
end function

' app.js L(): "1:02:03" / "2:03"
function cbL(sec as Double) as String
    e = Int(sec + 0.5)
    if e < 0 then e = 0
    h = Int(e / 3600)
    n = Int((e mod 3600) / 60)
    r = e mod 60
    s = ""
    if h > 0
        s = h.toStr() + ":"
        if n < 10 then s = s + "0"
    end if
    s = s + n.toStr() + ":"
    if r < 10 then s = s + "0"
    return s + r.toStr()
end function

function cbDayName(dow as Integer) as String
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][dow]
end function

' "Today" / "Tomorrow" / "Wed 12/16" (app.js Ua)
function cbDayLabel(t as Double) as String
    a = cbEt(cbNowSec())
    b = cbEt(t)
    da = cbDayNum(a)
    db = cbDayNum(b)
    if db = da then return "Today"
    if db = da + 1 then return "Tomorrow"
    return cbDayName(b.dow) + " " + b.mo.toStr() + "/" + b.day.toStr()
end function

function cbDayNum(e as Object) as Integer
    d = CreateObject("roDateTime")
    ms = e.mo.toStr()
    if e.mo < 10 then ms = "0" + ms
    ds = e.day.toStr()
    if e.day < 10 then ds = "0" + ds
    d.FromISO8601String(e.y.toStr() + "-" + ms + "-" + ds + "T12:00:00Z")
    return Int(d.AsSeconds() / 86400)
end function

function cbTypeName(ty as String) as String
    m = {E: "Episode", M: "Movie", D: "Documentary", S: "Special", K: "Marathon", F: "Full Event", W: "Full Match", C: "Compilation"}
    if m[ty] <> invalid then return m[ty]
    return ""
end function

' app.js ji(): search normalizer (ASCII; accents are dropped by the server text already)
function cbNorm(s as String) as String
    s = LCase(s)
    out = ""
    sp = true
    for i = 1 to Len(s)
        c = Mid(s, i, 1)
        a = Asc(c)
        if (a >= 97 and a <= 122) or (a >= 48 and a <= 57) or c = "&"
            out = out + c
            sp = false
        else if c = "'" or c = "." or a = 8217
            ' dropped
        else if not sp
            out = out + " "
            sp = true
        end if
    end for
    return out.Trim()
end function

function cbPct(a as Double, b as Double, t as Double) as Double
    if b <= a then return 0
    p = (t - a) / (b - a)
    if p < 0 then p = 0
    if p > 1 then p = 1
    return p
end function

' ---------- program lists (port of app.js Me()/fe() over the Roku feeds) ----------
' Each program: {start, end, t (guide title), sub (guide sub), cls ("", "mv", "ovv", "live", "slate", "fill"),
'               ci (catalog index or -1), kind, src, so, ex (assocarray), live (bool), fill (bool), epg (bool)}

function cbOvIdx(ov as Object, t as Double) as Integer
    lo = 0
    hi = ov.count() - 1
    if hi < 0 then return -1
    if cbNum(ov[0][0]) > t then return -1
    while lo < hi
        md = (lo + hi + 1) \ 2
        if cbNum(ov[md][0]) <= t then lo = md else hi = md - 1
    end while
    return lo
end function

' seconds of the unlisted ad after every loop program on this channel (feed "ad"), 0 = none
function cbAdSecs(j as Dynamic) as Double
    if j = invalid then return 0
    a = j.ad
    if type(a) <> "roAssociativeArray" then return 0
    if cbStr(a.url) = "" then return 0
    return cbNum(a.secs)
end function

' the ads of the break after loop slot k ([[url, secs], ...]; feed ad.seq / ad.pool / ad.url); k = -1: post-show break
' pool pick matches app.js cbAL: x = (k*k*31 + k*17 + salt) mod 997, idx = floor(x*n/997)
function cbAdList(j as Dynamic, k as Dynamic) as Object
    if cbAdSecs(j) <= 0 then return []
    a = j.ad
    if type(a.seq) = "roArray" and a.seq.count() > 0 then return a.seq
    if type(a.pool) = "roArray" and a.pool.count() > 0
        n = a.pool.count()
        q# = 0
        if k <> invalid and cbNum(k) > 0 then q# = Int(cbNum(k)) * 1#
        x# = q# * q# * 31# + q# * 17# + cbNum(a.salt)
        x# = x# - Int(x# / 997#) * 997#
        ix = Int(x# * n / 997#)
        if ix < 0 then ix = 0
        if ix >= n then ix = n - 1
        return [a.pool[ix]]
    end if
    return [[cbStr(a.url), cbNum(a.secs)]]
end function

function cbLoopProg(j as Object, t as Double, cap as Double) as Dynamic
    lp = j.loop
    if type(lp) <> "roAssociativeArray" or type(lp.items) <> "roArray" or lp.items.count() = 0 then return invalid
    TP = cbNum(lp.T)
    if lp.items.count() = 1 and cbNum(lp.items[0][2]) <= 0 then return invalid
    if TP <= 0 then return invalid
    n = cbFloorMod(t - cbNum(lp.ep), TP)
    i = cbFindSt(lp.st, n)
    it = lp.items[i]
    s = t - (n - cbNum(lp.st[i]))
    dur = cbNum(it[2])
    ' the ad after the program is not listed: the program's entry runs over it, pe = where the program itself ends
    adS = cbAdSecs(j)
    if adS > 0
        ' the break after slot i is whatever the slot length (st) leaves after the program (ad.every / pool / seq)
        if i + 1 < lp.items.count() then slt = cbNum(lp.st[i + 1]) - cbNum(lp.st[i]) else slt = TP - cbNum(lp.st[i])
        adS = slt - dur
        if adS < 0.5 then adS = 0
    end if
    p = {start: s, end: s + dur + adS, live: false, fill: false, epg: false, cls: "", ci: -1, so: 0, ex: {}, pe: 0, ak: i}
    if adS > 0 then p.pe = s + dur
    if p.end > cap then p.end = cap
    if p.pe > p.end then p.pe = p.end
    if t >= s + dur + adS
        ' padding after the program (old grid loops): next program start
        ns = 0
        if i + 1 < lp.items.count() then ns = cbNum(lp.st[i + 1]) - n + t else ns = TP - n + t + cbNum(lp.st[0])
        if ns > cap then ns = cap
        return {start: t, end: ns, t: "Up Next", sub: "", cls: "slate", ci: -1, kind: "slate", src: "", so: 0, ex: {}, live: false, fill: true, epg: false}
    end if
    src = cbStr(it[0])
    p.src = src
    p.kind = cbKindOf(src)
    p.title = cbStr(it[1])
    if it.count() >= 4 then p.so = cbNum(it[3])
    sn = j.sn
    sh = -1
    ty = ""
    yr = 0
    if it.count() >= 8
        sh = Int(cbNum(it[4]))
        ty = cbStr(it[5])
        yr = Int(cbNum(it[6]))
        p.ci = Int(cbNum(it[7]))
    end if
    if it.count() >= 11 and type(sn) = "roArray"
        nk = Int(cbNum(it[8]))
        if nk >= 0 and nk < sn.count() then p.ex.N = sn[nk]
        p.ex.S = cbNum(it[9])
        p.ex.E = cbNum(it[10])
    end if
    p.ex.t = p.title
    p.ex.y = ty
    p.ex.Y = yr
    if sh >= 0 and type(sn) = "roArray" and sh < sn.count()
        p.t = sn[sh]
        p.sub = p.title
        p.ex.sh = sn[sh]
    else
        p.t = p.title
        p.sub = cbTypeName(ty)
        if yr > 0 then p.sub = p.sub + " (" + yr.toStr() + ")"
    end if
    if ty = "M" then p.cls = "mv"
    return p
end function

function cbRowProg(j as Object, r as Object) as Object
    p = {start: cbNum(r[0]), end: cbNum(r[1]), kind: cbStr(r[2]), src: cbStr(r[3]), title: cbStr(r[4]), so: 0, live: false, fill: false, epg: false, cls: "", ci: -1, ex: {}}
    if r.count() >= 6 then p.so = cbNum(r[5])
    p.pe = 0
    if r.count() >= 8 then p.pe = cbNum(r[7])
    p.ak = 0
    if r.count() >= 9 then p.ak = Int(cbNum(r[8]))
    p.t = p.title
    p.sub = ""
    if r.count() >= 7 and type(r[6]) = "roArray"
        m = r[6]
        p.t = cbStr(m[0])
        p.sub = cbStr(m[1])
        p.cls = cbStr(m[2])
        p.ci = Int(cbNum(m[3]))
        if m.count() >= 5 and type(m[4]) = "roAssociativeArray" then p.ex = m[4]
    end if
    if p.kind = "slate"
        p.cls = "slate"
        if p.t = "" then p.t = p.title
    end if
    return p
end function

' programs overlapping [t0, t1) on a channel feed (seq / movie night / live HLS with EPG)
function cbProgs(j as Dynamic, t0 as Double, t1 as Double, ch as Object) as Object
    out = []
    if j = invalid then return out
    if type(j.hls) = "roArray" and j.hls.count() > 0 and (j.loop = invalid or type(j.loop) <> "roAssociativeArray")
        return cbLiveProgs(j, t0, t1, ch)
    end if
    ov = j.ov
    if type(ov) <> "roArray" then ov = []
    t = t0
    guard = 0
    while t < t1 and guard < 300
        guard = guard + 1
        k = cbOvIdx(ov, t)
        if k >= 0 and cbNum(ov[k][1]) > t
            p = cbRowProg(j, ov[k])
            out.push(p)
            t = p.end
        else
            nxt = 9.0e12
            if k + 1 < ov.count() then nxt = cbNum(ov[k + 1][0])
            p = cbLoopProg(j, t, nxt)
            if p = invalid
                if nxt >= 9.0e12 then exit while
                out.push({start: t, end: nxt, t: ch.name, sub: "", cls: "slate", ci: -1, kind: "slate", src: "", so: 0, ex: {}, live: false, fill: true, epg: false})
                t = nxt
            else
                out.push(p)
                if p.end <= t then exit while
                t = p.end
            end if
        end if
    end while
    return out
end function

' HLS channels: EPG rows, gaps filled with the channel's fallback title (app.js fe())
function cbLiveProgs(j as Object, t0 as Double, t1 as Double, ch as Object) as Object
    out = []
    fbT = ch.name
    fbS = ""
    if type(j.fb) = "roArray" and j.fb.count() >= 2
        fbT = cbStr(j.fb[0])
        fbS = cbStr(j.fb[1])
    end if
    o = t0 - 3600
    rows = j.epg
    if type(rows) <> "roArray" then rows = []
    for i = 0 to rows.count() - 1
        l = rows[i]
        ls = cbNum(l[0])
        le = cbNum(l[1])
        if le > t0 - 3600
            if ls >= t1 + 3600 then exit for
            if i + 1 < rows.count()
                us = cbNum(rows[i + 1][0])
                if us > le and us - le < 600 then le = us
            end if
            if ls > o
                if out.count() > 0 and not out[out.count() - 1].fill and ls - o < 600
                    out[out.count() - 1].end = ls
                else if ls - o > 60
                    out.push({start: o, end: ls, t: fbT, sub: fbS, cls: "live", ci: -1, kind: "hls", src: "", so: 0, ex: {}, live: true, fill: true, epg: false})
                end if
            end if
            out.push({start: ls, end: le, t: cbStr(l[2]), sub: cbStr(l[3]), desc: cbStr(l[4]), cls: "live", ci: -1, kind: "hls", src: "", so: 0, ex: {}, live: true, fill: false, epg: true})
            o = le
        end if
    end for
    if o < t1 + 3600 then out.push({start: o, end: t1 + 3600, t: fbT, sub: fbS, cls: "live", ci: -1, kind: "hls", src: "", so: 0, ex: {}, live: true, fill: true, epg: false})
    res = []
    for each p in out
        if p.end > t0 and p.start < t1 then res.push(p)
    end for
    return res
end function

function cbProgAt(j as Dynamic, t as Double, ch as Object) as Dynamic
    l = cbProgs(j, t, t + 1, ch)
    for each p in l
        if p.start <= t and t < p.end then return p
    end for
    if l.count() > 0 then return l[0]
    return invalid
end function

' first program starting at or after t (skips the leftover slate rows)
function cbProgNext(j as Dynamic, p as Object, ch as Object) as Dynamic
    if p = invalid then return invalid
    l = cbProgs(j, p.end, p.end + 6 * 3600, ch)
    for each q in l
        if q.start >= p.end - 1 and q.cls <> "slate" then return q
    end for
    if l.count() > 0 then return l[0]
    return invalid
end function

function cbYtThumb(id as String) as String
    return "https://i.ytimg.com/vi/" + id + "/mqdefault.jpg"
end function

' app.js R(): art for a catalog id / url
function cbArt(src as String, th as String) as String
    if th <> "" then return th
    if Left(src, 4) = "http"
        k = Instr(1, src, "archive.org/download/")
        if k > 0
            rest = Mid(src, k + 21)
            sl = Instr(1, rest, "/")
            if sl > 0 then rest = Left(rest, sl - 1)
            return "https://archive.org/services/img/" + rest
        end if
        return ""
    end if
    if Len(src) = 11 then return cbYtThumb(src)
    return ""
end function

function cbHex2(n as Integer) as String
    d = "0123456789ABCDEF"
    return Mid(d, Int(n / 16) + 1, 1) + Mid(d, (n mod 16) + 1, 1)
end function

' "#e8173f" -> "0xE8173FFF"
function cbCol(hex as String) as String
    h = hex
    if Left(h, 1) = "#" then h = Mid(h, 2)
    if Len(h) = 3 then h = Mid(h, 1, 1) + Mid(h, 1, 1) + Mid(h, 2, 1) + Mid(h, 2, 1) + Mid(h, 3, 1) + Mid(h, 3, 1)
    return "0x" + UCase(h) + "FF"
end function

' mix two "#rrggbb" colors (themes.js mix)
function cbMix(a as String, b as String, w as Double) as String
    out = "#"
    for k = 0 to 2
        x = Val(Mid(a, 2 + k * 2, 2), 16)
        y = Val(Mid(b, 2 + k * 2, 2), 16)
        v = Int(x * (1 - w) + y * w + 0.5)
        out = out + LCase(cbHex2(v))
    end for
    return out
end function

' color with a different alpha: "0xRRGGBBAA"
function cbAlpha(c as String, a as Double) as String
    return Left(c, 8) + cbHex2(Int(a * 255 + 0.5))
end function

function cbSplit(s as String, sep as String) as Object
    out = []
    if s = "" then return out
    p = 1
    while true
        k = Instr(p, s, sep)
        if k = 0
            out.push(Mid(s, p))
            exit while
        end if
        out.push(Mid(s, p, k - p))
        p = k + Len(sep)
    end while
    return out
end function

function cbJoin(a as Object, sep as String) as String
    s = ""
    for i = 0 to a.count() - 1
        if i > 0 then s = s + sep
        s = s + cbStr(a[i])
    end for
    return s
end function

function cbIdxOf(a as Dynamic, v as Dynamic) as Integer
    if type(a) <> "roArray" then return -1
    for i = 0 to a.count() - 1
        if cbStr(a[i]) = cbStr(v) then return i
    end for
    return -1
end function

function cbClamp(v as Double, a as Double, b as Double) as Double
    if v < a then return a
    if v > b then return b
    return v
end function

' FNV-1a pin hash: app.js xa uses "cable-pin:" (parental controls), ext.js hpin "cable-kpin:" (Kids profiles)
function cbPinHash(pre as String, pin as String) as String
    s = pre + pin
    h = 2166136261&
    for i = 1 to Len(s)
        h = cbXor32(h, Asc(Mid(s, i, 1)))
        h = cbImul(h, 16777619&)
    end for
    d = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    if h = 0 then return "0"
    while h > 0
        q = h \ 36
        out = Mid(d, (h - q * 36) + 1, 1) + out
        h = q
    end while
    return out
end function
