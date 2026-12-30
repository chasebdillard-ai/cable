' Cable Roku shared helpers (from 2.1) (pure functions, no nodes). Included by MainScene and unit-checked with the brs interpreter.

' ---------- Cable Perks: cyrb53("cableperks:" + norm(code)), same as perks.js ----------
' All math is done on non-negative LongIntegers with + - * \ only, so it does not depend on BrightScript's
' bitwise operators (there is no XOR operator) or on 32-bit overflow behaviour.
function cbNormCode(c as String) as String
    c = UCase(c)
    out = ""
    for i = 1 to Len(c)
        ch = Mid(c, i, 1)
        a = Asc(ch)
        if (a >= 48 and a <= 57) or (a >= 65 and a <= 90) then out = out + ch
    end for
    return out
end function

function cbMod32(x as LongInteger) as LongInteger
    p = 4294967296&
    r = x - (x \ p) * p
    if r < 0 then r = r + p
    return r
end function

function cbXor32(a as LongInteger, b as LongInteger) as LongInteger
    r = 0&
    p = 1&
    for i = 0 to 31
        ab = a - (a \ 2) * 2
        bb = b - (b \ 2) * 2
        if ab <> bb then r = r + p
        a = a \ 2
        b = b \ 2
        p = p * 2
    end for
    return r
end function

function cbImul(a as LongInteger, b as LongInteger) as LongInteger
    ah = a \ 65536
    al = a - ah * 65536
    bh = b \ 65536
    bl = b - bh * 65536
    mid = ah * bl + al * bh
    mid = mid - (mid \ 65536) * 65536
    return cbMod32(mid * 65536 + al * bl)
end function

function cbHex(x as LongInteger) as String
    if x = 0 then return "0"
    d = "0123456789abcdef"
    s = ""
    while x > 0
        q = x \ 16
        s = Mid(d, (x - q * 16) + 1, 1) + s
        x = q
    end while
    return s
end function

function cbCyrb53(s as String) as String
    h1 = 3735928559&
    h2 = 1103547991&
    for i = 1 to Len(s)
        ch = 0& + Asc(Mid(s, i, 1))
        h1 = cbImul(cbXor32(h1, ch), 2654435761&)
        h2 = cbImul(cbXor32(h2, ch), 1597334677&)
    end for
    a = cbImul(cbXor32(h1, h1 \ 65536), 2246822507&)
    b = cbImul(cbXor32(h2, h2 \ 8192), 3266489909&)
    h1n = cbXor32(a, b)
    a = cbImul(cbXor32(h2, h2 \ 65536), 2246822507&)
    b = cbImul(cbXor32(h1n, h1n \ 8192), 3266489909&)
    h2n = cbXor32(a, b)
    hi = h2n - (h2n \ 2097152) * 2097152
    return cbHex(4294967296& * hi + h1n)
end function

function cbPerksHash(code as String) as String
    return cbCyrb53("cableperks:" + cbNormCode(code))
end function

function cbTrue(v as Dynamic) as Boolean
    t = type(v)
    if t = "roBoolean" or t = "Boolean" then return v
    return false
end function

function cbInList(list as Dynamic, v as String) as Boolean
    if type(list) <> "roArray" then return false
    for each x in list
        if type(x) = "roString" or type(x) = "String"
            if x = v then return true
        end if
    end for
    return false
end function

' ---------- schedule: what is on channel j (ch/<id>.json) at unix time t ----------
' Returns {mode:"play"|"slate"|"live"|"none", kind, src, title, off, endAt, nextTitle, nextAt, idx}
function cbNum(v as Dynamic) as Double
    if v = invalid then return 0
    t = type(v)
    if t = "roInt" or t = "roInteger" or t = "Integer" or t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" or t = "LongInteger" or t = "roLongInteger"
        return 0# + v
    end if
    if t = "roString" or t = "String" then return 0# + Val(v)
    return 0
end function

function cbStr(v as Dynamic) as String
    if v = invalid then return ""
    t = type(v)
    if t = "roString" or t = "String" then return v
    if t = "roInt" or t = "roInteger" or t = "Integer" or t = "LongInteger" or t = "roLongInteger" then return v.toStr()
    if t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" then return Str(v).Trim()
    return ""
end function

' kind of a loop item's src: YouTube id (no scheme) -> yt, .m3u8 -> hls, else mp4
function cbKindOf(src as String) as String
    if Left(src, 4) <> "http" then return "yt"
    if Instr(1, LCase(src), ".m3u8") > 0 then return "hls"
    return "mp4"
end function

function cbFloorMod(n as Double, per as Double) as Double
    r = n - Int(n / per) * per
    if r < 0 then r = r + per
    if r >= per then r = r - per
    return r
end function

function cbWhatsOn(j as Dynamic, t as Double) as Object
    res = {mode: "none", kind: "", src: "", title: "", off: 0, endAt: t + 600, nextTitle: "", nextAt: 0, idx: -1}
    if j = invalid then return res
    ' 1) overrides
    nextOv = 0
    nextOvTitle = ""
    if type(j.ov) = "roArray"
        for each o in j.ov
            if type(o) = "roArray" and o.count() >= 5
                s = cbNum(o[0])
                e = cbNum(o[1])
                if s <= t and t < e
                    so = 0
                    if o.count() >= 6 then so = cbNum(o[5])
                    res.kind = cbStr(o[2])
                    res.src = cbStr(o[3])
                    res.title = cbStr(o[4])
                    res.endAt = e
                    res.off = t - s + so
                    if res.kind = "slate" then res.mode = "slate" else res.mode = "play"
                    nx = cbNextAfter(j, e)
                    res.nextTitle = nx.title
                    res.nextAt = nx.at
                    return res
                end if
                if s > t and (nextOv = 0 or s < nextOv)
                    nextOv = s
                    nextOvTitle = cbStr(o[4])
                end if
            end if
        end for
    end if
    ' 2) loop
    lp = j.loop
    if type(lp) = "roAssociativeArray" and type(lp.items) = "roArray" and type(lp.st) = "roArray" and lp.items.count() > 0
        TP = cbNum(lp.T)
        if lp.items.count() = 1 and cbNum(lp.items[0][2]) <= 0 then TP = 0 ' placeholder loop (e.g. Movie Night): overrides only
        if TP > 0
            n = cbFloorMod(t - cbNum(lp.ep), TP)
            i = cbFindSt(lp.st, n)
            it = lp.items[i]
            st = cbNum(lp.st[i])
            dur = cbNum(it[2])
            nIdx = i + 1
            nAt = 0
            if nIdx >= lp.items.count()
                nIdx = 0
                nAt = t + (TP - n) + cbNum(lp.st[0])
            else
                nAt = t + (cbNum(lp.st[nIdx]) - n)
            end if
            res.idx = i
            if n - st < dur
                res.mode = "play"
                res.src = cbStr(it[0])
                res.title = cbStr(it[1])
                res.kind = cbKindOf(res.src)
                so = 0
                if it.count() >= 4 then so = cbNum(it[3])
                res.off = n - st + so
                res.endAt = t + (st + dur - n)
            else
                res.mode = "slate"
                res.title = ""
                res.endAt = nAt
            end if
            res.nextTitle = cbStr(lp.items[nIdx][1])
            res.nextAt = nAt
            if nextOv > 0 and nextOv < res.endAt
                res.endAt = nextOv
            end if
            if nextOv > 0 and nextOv <= res.nextAt
                res.nextAt = nextOv
                res.nextTitle = nextOvTitle
            end if
            return res
        end if
    end if
    ' 3) plain live HLS channel
    if type(j.hls) = "roArray" and j.hls.count() > 0
        res.mode = "live"
        res.kind = "hls"
        res.src = cbStr(j.hls[0])
        res.title = "Live"
        res.endAt = t + 86400
        if nextOv > 0
            res.endAt = nextOv
            res.nextAt = nextOv
            res.nextTitle = nextOvTitle
        end if
        return res
    end if
    if nextOv > 0
        res.mode = "slate"
        res.endAt = nextOv
        res.nextAt = nextOv
        res.nextTitle = nextOvTitle
    end if
    return res
end function

' title and start of whatever begins at or after time e (used for "next" after an override)
function cbNextAfter(j as Dynamic, e as Double) as Object
    r = {title: "", at: 0}
    if type(j.ov) = "roArray"
        for each o in j.ov
            if type(o) = "roArray" and o.count() >= 5
                s = cbNum(o[0])
                if s >= e and (r.at = 0 or s < r.at)
                    r.at = s
                    r.title = cbStr(o[4])
                end if
            end if
        end for
        if r.at > 0 and r.at - e < 60 then return r
    end if
    lp = j.loop
    if type(lp) = "roAssociativeArray" and type(lp.items) = "roArray" and type(lp.st) = "roArray" and lp.items.count() > 0
        TP = cbNum(lp.T)
        if lp.items.count() = 1 and cbNum(lp.items[0][2]) <= 0 then TP = 0
        if TP > 0
            n = cbFloorMod(e - cbNum(lp.ep), TP)
            i = cbFindSt(lp.st, n)
            st = cbNum(lp.st[i])
            if n - st < cbNum(lp.items[i][2]) and n - st < 60
                return {title: cbStr(lp.items[i][1]), at: e}
            end if
            if n - st < cbNum(lp.items[i][2])
                if r.at = 0 then return {title: cbStr(lp.items[i][1]), at: e}
                return r
            end if
            nIdx = i + 1
            if nIdx >= lp.items.count()
                at = e + (TP - n) + cbNum(lp.st[0])
                nIdx = 0
            else
                at = e + (cbNum(lp.st[nIdx]) - n)
            end if
            if r.at = 0 or at < r.at then return {title: cbStr(lp.items[nIdx][1]), at: at}
        end if
    end if
    return r
end function

' index of the last st <= n (binary search; st is sorted ascending)
function cbFindSt(st as Object, n as Double) as Integer
    lo = 0
    hi = st.count() - 1
    if hi < 0 then return 0
    if n < cbNum(st[0]) then return hi
    while lo < hi
        md = (lo + hi + 1) \ 2
        if cbNum(st[md]) <= n
            lo = md
        else
            hi = md - 1
        end if
    end while
    return lo
end function

' ---------- formatting ----------
function cbClock(t as Double) as String
    if t <= 0 then return ""
    d = CreateObject("roDateTime")
    d.FromSeconds(Int(t))
    d.ToLocalTime()
    h = d.GetHours()
    mi = d.GetMinutes()
    ap = "AM"
    if h >= 12 then ap = "PM"
    h = h mod 12
    if h = 0 then h = 12
    mm = mi.toStr()
    if mi < 10 then mm = "0" + mm
    return h.toStr() + ":" + mm + " " + ap
end function

function cbDur(sec as Double) as String
    m = Int(sec / 60 + 0.5)
    if m >= 60
        h = Int(m / 60)
        r = m - h * 60
        if r = 0 then return h.toStr() + "h"
        return h.toStr() + "h " + r.toStr() + "m"
    end if
    return m.toStr() + " min"
end function

function cbNowSec() as Double
    d = CreateObject("roDateTime")
    return 0# + d.AsSeconds() + d.GetMilliseconds() / 1000
end function

' ---------- registry ----------
function cbRegGet(sec as String, k as String) as Dynamic
    r = CreateObject("roRegistrySection", sec)
    if not r.Exists(k) then return invalid
    return ParseJson(r.Read(k))
end function

sub cbRegPut(sec as String, k as String, v as Dynamic)
    r = CreateObject("roRegistrySection", sec)
    r.Write(k, FormatJson(v))
    r.Flush()
end sub

sub cbRegDel(sec as String, k as String)
    r = CreateObject("roRegistrySection", sec)
    r.Delete(k)
    r.Flush()
end sub
