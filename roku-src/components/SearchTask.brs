' Cable Roku 3.0 search task: loads the search text once (16 files, ~62,000 programs), then answers every query
' with the best 48 matches (all words must appear, like app.js ji() search) and their catalog rows.
sub init()
    m.top.functionName = "runLoop"
end sub

sub runLoop()
    m.port = CreateObject("roMessagePort")
    m.top.observeField("query", m.port)
    m.lines = invalid
    m.sx = invalid
    loadSx()
    m.chunks = {}
    m.chunkKeys = []
    while true
        msg = wait(0, m.port)
        if type(msg) = "roSGNodeEvent" and msg.getField() = "query"
            q = m.top.query
            ' only the newest query matters
            while true
                nx = m.port.getMessage()
                if nx = invalid then exit while
                if type(nx) = "roSGNodeEvent" and nx.getField() = "query" then q = nx.getData()
            end while
            doSearch(q)
        end if
    end while
end sub

sub loadText()
    if m.lines <> invalid then return
    m.top.status = "loading"
    m.lines = []
    n = 16
    j = ParseJson(getUrl(m.top.base + "od3/s/n.json"))
    if j <> invalid and j.chunks <> invalid then n = j.chunks
    for i = 0 to n - 1
        t = getUrl(m.top.base + "od3/s/" + i.toStr() + ".txt")
        for each ln in t.Split(Chr(10))
            k = Instr(1, ln, Chr(9))
            if k > 1 then m.lines.push([Left(ln, k - 1), Val(Mid(ln, k + 1))])
        end for
    end for
    m.top.status = "ready"
end sub

sub doSearch(q as String)
    q = q.Trim()
    if q = ""
        m.top.results = {q: "", n: 0, items: []}
        return
    end if
    ox = oxSearch(q)
    m.top.results = {q: q, n: 0, items: [], ox: ox, pending: true}
    if newerQuery() then return
    loadText()
    words = []
    for each w in q.Split(" ")
        if w <> "" then words.push(w)
    end for
    hits = []
    total = 0
    for each ln in m.lines
        s = ln[0]
        ok = true
        for each w in words
            if Instr(1, s, w) = 0
                ok = false
                exit for
            end if
        end for
        if ok
            total = total + 1
            sc = 0
            if Left(s, Len(q)) = q then sc = 3
            if Instr(1, " " + s, " " + words[0]) > 0 then sc = sc + 1
            if hits.count() < 600 then hits.push({ci: ln[1], sc: sc})
        end if
    end for
    hits.SortBy("sc", "r")
    out = []
    for each h in hits
        if out.count() >= 48 then exit for
        r = row(h.ci)
        if r <> invalid
            o = {ci: h.ci, t: str1(r[1]), d: num(r[2]), sh: -1, s: num(r[5]), e: num(r[6]), ty: str1(r[7]), yr: num(r[8]), art: "", kid: 1, src: str1(r[0]), net: num(r[3])}
            if r[4] <> invalid then o.sh = num(r[4])
            if r.count() > 12 then o.art = str1(r[12])
            if r.count() > 13 then o.kid = num(r[13])
            if r.count() > 14 and num(r[14]) = 1
                ' dead link: hidden like heal.js
            else
                out.push(o)
            end if
        end if
    end for
    m.top.results = {q: q, n: total, items: out, ox: ox}
end sub

' a newer query waiting? (then this one is stale)
function newerQuery() as Boolean
    return m.top.query <> invalid and m.top.query.Trim() <> "" and m.lastQ <> invalid and m.top.query <> m.lastQ
end function

' ---------- 4.0: shows, movies, actors, genres, networks (odx/sx.txt) ----------
' line: norm \t kind \t ref \t kid \t label \t count
sub loadSx()
    if m.sx <> invalid then return
    m.sx = []
    t = getUrl(m.top.base + "odx/sx.txt")
    for each ln in t.Split(Chr(10))
        f = ln.Split(Chr(9))
        if f.count() >= 6 then m.sx.push({n: f[0], k: f[1], r: f[2], kid: f[3] = "1", l: f[4], c: Int(Val(f[5])), w: invalid})
    end for
end sub

function oxSearch(q as String) as Object
    m.lastQ = q
    if m.sx = invalid or m.sx.count() = 0 then m.sx = invalid
    loadSx()
    kids = (m.top.kids = true)
    words = []
    for each w in q.Split(" ")
        if w <> "" then words.push(w)
    end for
    hits = []
    for each e in m.sx
        if not kids or e.kid
            s = e.n
            sc = 0
            if Left(s, Len(q)) = q
                sc = 100
                if Len(s) = Len(q) then sc = 130
            else if Instr(1, " " + s, " " + q) > 0
                sc = 80
            else
                ok = true
                ws = 0
                for each w in words
                    k = Instr(1, s, w)
                    if k = 0
                        ok = false
                        exit for
                    end if
                    if k = 1 or Mid(s, k - 1, 1) = " " then ws = ws + 1
                end for
                if ok then sc = 50 + 5 * ws
            end if
            if sc > 0
                if e.k = "p" then sc = sc - 4
                bonus = e.c / 20.0
                if bonus > 6 then bonus = 6
                hits.push({e: e, sc: sc + bonus})
            end if
        end if
    end for
    ' typo-tolerant pass when the plain match finds little (web beta/search.js: edit distance per word)
    if hits.count() < 6 and Len(q) >= 4
        qw = []
        for each w in words
            if Len(w) >= 3 then qw.push({w: w, c: wcodes(w)})
        end for
        if qw.count() > 0
            seen = {}
            for each h in hits
                seen[h.e.k + h.e.r] = true
            end for
            n = 0
            for each e in m.sx
                n = n + 1
                if n mod 2000 = 0 and newerQuery() then exit for
                if (not kids or e.kid) and seen[e.k + e.r] = invalid
                    d = fuzzyLine(e, qw)
                    if d >= 0
                        bonus = e.c / 20.0
                        if bonus > 6 then bonus = 6
                        hits.push({e: e, sc: 40 - d * 8 + bonus})
                    end if
                end if
            end for
        end if
    end if
    hits.SortBy("sc", "r")
    out = {s: [], m: [], p: [], g: [], n: [], top: invalid}
    cap = {s: 24, m: 24, p: 16, g: 8, n: 8}
    for each h in hits
        e = h.e
        if out[e.k].count() < cap[e.k]
            r = {k: e.k, r: e.r, l: e.l, c: e.c, sc: h.sc}
            out[e.k].push(r)
            if out.top = invalid then out.top = r
        end if
    end for
    return out
end function

function wcodes(w as String) as Object
    a = []
    for i = 1 to Len(w)
        a.push(Asc(Mid(w, i, 1)))
    end for
    return a
end function

' every query word must be within 1 (2 for 7+ letters) edits of the start of some word in the line; -1 = no
function fuzzyLine(e as Object, qw as Object) as Integer
    if e.w = invalid
        e.w = []
        for each x in e.n.Split(" ")
            if Len(x) >= 2 then e.w.push({s: x, c: invalid})
        end for
    end if
    tot = 0
    for each q in qw
        mx = 1
        if Len(q.w) >= 7 then mx = 2
        best = 99
        for each x in e.w
            lx = Len(x.s)
            lq = q.c.count()
            if lx >= lq - mx and (Asc(x.s) = q.c[0] or (lx > 1 and lq > 1 and Asc(Mid(x.s, 2, 1)) = q.c[1]))
                if x.c = invalid then x.c = wcodes(x.s)
                ' compare against the word's start, so a typed prefix still matches
                d = lev(q.c, x.c, lq + mx, mx)
                if d < best then best = d
                if best = 0 then exit for
            end if
        end for
        if best > mx then return -1
        tot = tot + best
    end for
    return tot
end function

' edit distance between a and the first up-to-n codes of b, with an early stop past mx
function lev(a as Object, b as Object, n as Integer, mx as Integer) as Integer
    lb = b.count()
    if lb > n then lb = n
    la = a.count()
    prev = []
    for j = 0 to lb
        prev.push(j)
    end for
    best = 99
    for i = 1 to la
        cur = [i]
        rowMin = i
        for j = 1 to lb
            c = prev[j - 1]
            if a[i - 1] <> b[j - 1] then c = c + 1
            x = prev[j] + 1
            if x < c then c = x
            x = cur[j - 1] + 1
            if x < c then c = x
            cur.push(c)
            if c < rowMin then rowMin = c
        end for
        if rowMin > mx then return 99
        prev = cur
    end for
    ' best over prefixes of b at least as long as a - mx
    for j = la - mx to lb
        if j >= 0 and j <= lb and prev[j] < best then best = prev[j]
    end for
    return best
end function

function row(ci as Integer) as Dynamic
    n = Int(ci / 1000)
    key = n.toStr()
    c = m.chunks[key]
    if c = invalid
        c = ParseJson(getUrl(m.top.base + "od3/i/" + key + ".json"))
        if type(c) <> "roArray" then return invalid
        m.chunks[key] = c
        m.chunkKeys.push(key)
        while m.chunkKeys.count() > 10
            m.chunks.Delete(m.chunkKeys.Shift())
        end while
    end if
    k = ci - n * 1000
    if k < 0 or k >= c.count() then return invalid
    return c[k]
end function

function num(v as Dynamic) as Integer
    if v = invalid then return 0
    t = type(v)
    if t = "roString" or t = "String" then return Int(Val(v))
    if t = "roInt" or t = "roInteger" or t = "Integer" or t = "roFloat" or t = "Float" or t = "Double" or t = "roDouble" or t = "LongInteger" then return Int(v)
    return 0
end function

function str1(v as Dynamic) as String
    if v = invalid then return ""
    t = type(v)
    if t = "roString" or t = "String" then return v
    return ""
end function

function getUrl(url as String) as String
    for attempt = 1 to 2
        ut = CreateObject("roUrlTransfer")
        ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
        ut.InitClientCertificates()
        ut.EnableEncodings(true)
        ut.SetUrl(url)
        s = ut.GetToString()
        if s <> "" then return s
        sleep(500)
    end for
    return ""
end function
