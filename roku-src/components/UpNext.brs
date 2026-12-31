' Cable 5.0: end of an On Demand episode / movie (Chase, 2026-12-31).
' Episode: "Up next" with a 30-second countdown that plays the next episode at 0 (crosses seasons; nothing at the end of
' the series), Play Now and Cancel (back to the show page), plus one "You might also like" show you can start instead.
' Movie: recommendations only, unless preview/config/franchises.json maps it to the next film of the same continuity
' (then the same 30-second countdown into it). One 1-second Timer redraws the small panel; nothing runs per frame.
' Kids profiles: every suggestion goes through oxSOk / oxMOk (kid-safe only) and vodStart refuses non-kid items anyway.

' called from vodFinished(); true when the overlay opened (else the caller goes back as before)
function upNextOpen(it as Object) as Boolean
    if it = invalid then return false
    hk = cbStr(it.hk)
    hr = -1
    if it.hr <> invalid then hr = Int(cbNum(it.hr))
    nxt = invalid
    rec = invalid
    if hk = "s" and m.ox <> invalid and hr >= 0 and hr < m.ox.sh.count()
        nxt = upNextEpisode(it, hr)
        if nxt = invalid then nxt = upNextCtx(it)
        sim = oxSimilar(hr, 1, pfIsKids())
        if sim.count() > 0 then rec = {kind: "s", k: sim[0], t: cbStr(m.ox.sh[sim[0]][0]), art: oxArt(m.ox.sh[sim[0]][4])}
    else if hk = "m" and m.ox <> invalid and hr >= 0 and hr < m.ox.mv.count()
        nxt = upNextFranchise(hr)
        ex = -1
        if nxt <> invalid then ex = nxt.j
        for each x in oxSimilarM(hr, 3)
            if rec = invalid and x.j <> ex and x.j <> hr then rec = {kind: "m", j: x.j, t: cbStr(m.ox.mv[x.j][1]), art: oxArt(m.ox.mv[x.j][5])}
        end for
    else
        nxt = upNextCtx(it)
    end if
    if nxt = invalid and rec = invalid then return false
    left = 0
    if nxt <> invalid then left = 30
    md = modalCustom("upnext", upNextDraw, upNextKey, {nxt: nxt, rec: rec, left: left, sel: 0, hk: hk, hr: hr})
    m.unMd = md
    if m.unT = invalid
        m.unT = CreateObject("roSGNode", "Timer")
        m.unT.duration = 1
        m.unT.repeat = true
        m.unT.observeField("fire", "upNextTick")
    end if
    m.unT.control = "stop"
    if left > 0 then m.unT.control = "start"
    return true
end function

' next episode in air order across seasons (specials last), from the series file the show page loaded
function upNextEpisode(it as Object, k as Integer) as Dynamic
    if m.oxSD = invalid then return invalid
    sd = m.oxSD[k.toStr()]
    if sd = invalid or type(sd.e) <> "roArray" then return invalid
    order = []
    for each s in oxSeasons(sd)
        for each e in oxSeasonEps(sd, s)
            order.push(e)
        end for
    end for
    ci = Int(cbNum(it.ci))
    for i = 0 to order.count() - 2
        if Int(order[i][0]) = ci
            e = order[i + 1]
            ctx = []
            for each x in order
                ctx.push(Int(x[0]))
            end for
            lab = ""
            if Int(e[1]) > 0 then lab = "S" + Int(e[1]).toStr() + " E" + Int(e[2]).toStr()
            return {ci: Int(e[0]), ctx: ctx, t: cbStr(m.ox.sh[k][0]), sub: dotJoin([lab, cbStr(e[3])]), hk: "s", hr: k}
        end if
    end for
    return invalid
end function

' the old behavior: the next item of the list it was started from (a season, a menu)
function upNextCtx(it as Object) as Dynamic
    if type(it.ctx) <> "roArray" then return invalid
    k = cbIdxOf(it.ctx, it.ci)
    if k < 0 or k + 1 >= it.ctx.count() then return invalid
    hk = invalid
    if it.hk <> invalid and cbStr(it.hk) <> "" then hk = cbStr(it.hk)
    hr = -1
    if it.hr <> invalid then hr = Int(cbNum(it.hr))
    return {ci: Int(cbNum(it.ctx[k + 1])), ctx: it.ctx, t: "Next episode", sub: "", hk: hk, hr: hr}
end function

' preview/config/franchises.json (preview/tools/build_franchises.py, shared with the web): next = {"<ci>": <next ci>}, only for
' adjacent films of one continuity that are both in the catalog. No entry = recommendations only.
sub upNextFranLoad()
    if m.franAsked = true then return
    m.franAsked = true
    fetchJson(m.site + "preview/config/franchises.json", "franchises", "onFranchises")
end sub

sub onFranchisesRun(ev as Object)
    t = takeTask(ev)
    nx = {}
    if t <> invalid and t.error = "" and type(t.obj) = "roAssociativeArray" and type(t.obj.next) = "roAssociativeArray"
        for each k in t.obj.next
            v = t.obj.next[k]
            if v <> invalid then nx[k] = Int(cbNum(v))
        end for
    end if
    m.franNext = nx
end sub

' the next film of the franchise after the movie at mv index j (kid-safe check included), or invalid
function upNextFranchise(j as Integer) as Dynamic
    if type(m.franNext) <> "roAssociativeArray" or m.ox = invalid then return invalid
    ci = Int(cbNum(m.ox.mv[j][0]))
    nci = m.franNext[ci.toStr()]
    if nci = invalid then return invalid
    q = m.ox.mvByCi[Int(nci).toStr()]
    if q = invalid then return invalid
    q = Int(q)
    if not oxMOk(q, false) then return invalid
    o = m.ox.mv[q]
    yr = ""
    if Int(cbNum(o[2])) > 0 then yr = Int(cbNum(o[2])).toStr()
    return {ci: Int(cbNum(o[0])), ctx: invalid, t: cbStr(o[1]), sub: yr, hk: "m", hr: q, j: q}
end function

function upNextBtns(md as Object) as Object
    b = []
    if md.nxt <> invalid
        b.push({a: "play", l: "Play Now"})
        b.push({a: "cancel", l: "Cancel"})
    else
        b.push({a: "cancel", l: "Back"})
    end if
    if md.rec <> invalid then b.push({a: "rec", l: ""})
    return b
end function

sub upNextDraw(md as Object)
    g = md.body
    ' 5.0.3: themed like the billboard (m.P: scrim in the page colour, the theme's buttons, ring and card)
    sc = mkPoster(g, m.P.scrH, 0, 0, 1920, 1080, "scaleToFill")
    sc.blendColor = m.P.scrC
    bl = upNextBtns(md)
    x = 120
    y = 560
    if md.nxt <> invalid
        lab = "UP NEXT"
        if md.nxt.hk = "m" then lab = "NEXT IN THE SERIES"
        mkLbl(g, lab, x, y, 900, 34, "b", 700, 24, tc("accent"))
        mkPara(g, md.nxt.t, x, y + 40, 1000, 140, "h", 800, 56, tc("txt"), 2)
        if md.nxt.sub <> "" then mkLbl(g, md.nxt.sub, x, y + 170, 1000, 36, "b", 600, 26, tc("txt2"))
        mkLbl(g, "Playing in " + md.left.toStr(), x, y + 214, 600, 36, "b", 700, 26, tc("txt"))
    else
        mkLbl(g, "THAT" + Chr(8217) + "S THE END", x, y + 120, 900, 34, "b", 700, 24, tc("accent"))
    end if
    bx = x
    by = y + 270
    for i = 0 to bl.count() - 1
        b = bl[i]
        if b.a <> "rec"
            foc = (md.sel = i)
            u = "pkg:/images/p5/btn_sec.png"
            bc = "0xFFFFFFFF"
            col = m.P.tx
            gx = 0
            if b.a = "play"
                u = m.P.pri
                bc = m.P.priB
                col = m.P.on
            end if
            if foc
                gx = 18
                if b.a = "play"
                    u = m.P.prif
                else if m.P.art = "prism"
                    u = "pkg:/images/p5/btn_sec_f.png"
                    col = "0x0B0912FF"
                else
                    ' focused secondary: a solid pill in the theme's text colour, the label in the page colour
                    u = "pkg:/images/p5/w_pill_f.png"
                    bc = m.P.tx
                    col = m.P.bg
                end if
            end if
            bp = mkPoster(g, u, bx - gx, by - gx, 280 + 2 * gx, 72 + 2 * gx, "scaleToFill")
            bp.blendColor = bc
            mkLbl(g, b.l, bx, by, 280, 72, "b", 700, 26, col, "center", "center")
            bx = bx + 304
        end if
    end for
    if md.rec <> invalid
        ri = bl.count() - 1
        rx = 1440
        ry = 470
        mkLbl(g, "You might also like", rx, ry, 400, 34, "b", 700, 24, tc("txt2"))
        foc = (md.sel = ri)
        if foc
            rg = mkPoster(g, m.P.ringU, rx - 18, ry + 44 - 18, 240 + 36, 360 + 36, "scaleToFill")
            rg.blendColor = m.P.ringB
        end if
        cp = mkPoster(g, m.P.cardP, rx, ry + 44, 240, 360, "scaleToFill")
        cp.blendColor = m.P.cardB
        fl = mkPara(g, md.rec.t, rx + 12, ry + 44, 216, 360, "b", 700, 24, tc("txt"), 4)
        fl.horizAlign = "center"
        fl.vertAlign = "center"
        if md.rec.art <> "" then mkPoster(g, md.rec.art, rx, ry + 44, 240, 360, "scaleToFill")
        mkPara(g, md.rec.t, rx, ry + 414, 360, 70, "b", 600, 22, tc("txt"), 2)
    end if
end sub

function upNextKey(md as Object, k as String) as Boolean
    bl = upNextBtns(md)
    if k = "left" and md.sel > 0
        md.sel = md.sel - 1
    else if k = "right" and md.sel < bl.count() - 1
        md.sel = md.sel + 1
    else if k = "ok" or k = "pp"
        a = bl[md.sel].a
        if a = "play"
            modalDone(0, invalid)
        else if a = "rec"
            modalDone(1, invalid)
        else
            modalDone(-1, invalid)
        end if
        return true
    else if k = "back"
        return false
    else
        return true
    end if
    modalDraw(md)
    return true
end function

sub upNextTickRun()
    md = modalTop()
    if md = invalid or md.action <> "upnext"
        if m.unT <> invalid then m.unT.control = "stop"
        return
    end if
    md.left = md.left - 1
    if md.left <= 0
        modalDone(0, invalid)
        return
    end if
    modalDraw(md)
end sub

' 0 = play the next episode / film, 1 = the suggestion, -1 = cancel (back to the show page)
sub upNextDone(md as Dynamic, choice as Integer)
    if m.unT <> invalid then m.unT.control = "stop"
    if md = invalid
        goBack()
        return
    end if
    if choice = 0 and md.nxt <> invalid
        n = md.nxt
        vodPlay(n.ci, 0, n.ctx, n.hk, n.hr)
    else if choice = 1 and md.rec <> invalid
        if md.rec.kind = "s"
            oxPlayDefault({kind: "s", k: md.rec.k})
        else
            oxPlayDefault({kind: "m", j: md.rec.j})
        end if
    else
        goBack()
    end if
end sub
