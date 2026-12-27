' Cable for Roku 4.2.0 (2026-12-25, Chase: Points & Shop on Roku too): Cable Points v2 + Rewards Shop for accounts signed in with
' the 4.1.0 link-code sign-in (Acct.brs). Same cable-play endpoints and rules as the web app (the worker enforces everything):
'   daily login  POST /checkin (once a day, at launch / after sign-in)
'   On Demand    POST /earn/od/start when a title starts, POST /earn/od/done at 90% (the worker checks the real time it took)
'   live TV      POST /watch {m:5} every 5 minutes of live playing; the worker credits every 30 live minutes by itself (auto:1) and
'                answers ask:true after ~6 h of continuous viewing -> "Still watching?" (idle check) -> POST /earn/live {tap:1}.
'                An older worker (no auto) asks every 30 minutes: then the app taps for the viewer until its own 6 h clock runs out.
'   balance, today's progress, earn rates, shop and orders: POST /me ; buying: POST /shop/buy {item}
' The Roku shop lists the items the worker marks tv:true (Cable+ time, game boosts, streak saver, badge slot, card pack, First Look
' pass): nothing on TV needs typing or picking from a long list. Items that need choices (themes, cards, on-air requests) say
' "on your phone or computer". Kids profiles: no on-air items (the worker also refuses them). After Dark never earns.
' Every callback is wrapped in Guard.brs (TRY/CATCH); every field read goes through cbStr/cbNum/cbTrue so a missing or odd value
' from the network can't crash the channel.

sub ptsInit()
    m.pts = invalid
    m.ptsAgain = false
    m.ptsAfterSign = false
    m.ptsAskT = invalid
    m.ptsLive = 0
    m.ptsLast = 0
    m.ptsSess = 0 ' start of this live viewing session / last "Still watching?" yes (seconds)
    m.ptsSeen = 0
    m.ptsSnooze = 0
    m.ptsOd = invalid
end sub

function ptsOn() as Boolean
    return acctTok() <> ""
end function

function ptsFmt(n as Dynamic) as String
    v = Int(cbNum(n))
    neg = v < 0
    if neg then v = -v
    s = v.toStr()
    out = ""
    while Len(s) > 3
        out = "," + Right(s, 3) + out
        s = Left(s, Len(s) - 3)
    end while
    out = s + out
    if neg then out = "-" + out
    return out
end function

' ---------- daily login ----------
sub ptsCheckin()
    if not ptsOn() then return
    e = cbEt(cbNowSec()) ' the worker counts days in Eastern time
    key = e.y.toStr() + "-" + e.mo.toStr() + "-" + e.day.toStr() + "|" + cbStr(m.acct.uid)
    if cbStr(cbRegGet("cable3", "ptsci")) = key then return
    if m.tasks["ptsci"] <> invalid then return
    m.ptsCiKey = key
    acctReq("ptsci", m.playApi + "/checkin", "POST", {}, acctTok(), "onPtsCheckin")
end sub

sub onPtsCheckinRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    if t.code = 401 then return
    if t.code <> 200 or t.obj = invalid then return
    cbRegPut("cable3", "ptsci", cbStr(m.ptsCiKey))
    got = Int(cbNum(t.obj.got))
    if got > 0 then toast("Day " + Int(cbNum(t.obj.streak)).toStr() + " streak " + Chr(183) + " +" + got.toStr() + " Cable Points", 3500)
    if m.tasks["ptsme"] <> invalid then m.ptsAgain = true else ptsLoad(ptsMd() <> invalid)
end sub

' ---------- /me ----------
sub ptsLoad(redraw as Boolean)
    if not ptsOn() then return
    if m.tasks["ptsme"] <> invalid then return
    m.ptsRedraw = redraw
    acctReq("ptsme", m.playApi + "/me", "POST", {}, acctTok(), "onPtsMe")
end sub

sub onPtsMeRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    md = ptsMd()
    if t.code = 200 and t.obj <> invalid and cbNum(t.obj.v) = 2
        m.pts = t.obj
        if md <> invalid
            md.st = "ok"
            md.err = ""
        end if
    else if md <> invalid and m.pts = invalid
        md.st = "error"
        if t.code = 401 then md.err = "Your Cable account signed out on this Roku. Sign in again from Settings." else md.err = "Couldn" + Chr(8217) + "t reach Cable Points. Press OK to try again."
    end if
    if md <> invalid then modalDraw(md)
    if cbTrue(m.ptsAgain) ' a check-in landed while this was loading
        m.ptsAgain = false
        ptsLoad(md <> invalid)
    end if
end sub

' ---------- live TV: 5-minute pings, "Still watching?" every ~6 h ----------
sub ptsTick(now as Double)
    if not ptsLiveOk()
        m.ptsLast = 0
        return
    end if
    ' count real seconds of playing (the 5 s tick can run late on a busy Roku); a gap or clock jump counts as one tick
    d = 5
    if cbNum(m.ptsLast) > 0 then d = now - cbNum(m.ptsLast)
    if d < 0 or d > 15 then d = 5
    m.ptsLast = now
    if cbNum(m.ptsSeen) <= 0 or now - cbNum(m.ptsSeen) > 720 then m.ptsSess = now ' a 12+ minute break starts a new session
    m.ptsSeen = now
    m.ptsLive = cbNum(m.ptsLive) + d
    ' 305, not 300: the worker credits whole minutes since the last ping it saw, so a ping that lands a few hundred ms early
    ' (network jitter) would count 4 minutes and push "Still watching?" from 30 to 35 minutes
    if m.ptsLive < 305 then return
    m.ptsLive = 0
    if m.tasks["ptsw"] <> invalid then return
    acctReq("ptsw", m.playApi + "/watch", "POST", {m: 5}, acctTok(), "onPtsWatch")
end sub

function ptsLiveOk() as Boolean
    if not ptsOn() then return false
    if m.vmode <> "live" or m.playCh = invalid or m.video = invalid or m.mode = "settings" then return false
    if m.video.state <> "playing" then return false
    if cbTrue(m.playCh.adult) or cbStr(m.playCh.id) = "afterdark" then return false ' After Dark never earns
    return true
end function

sub onPtsWatchRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    if t.code <> 200 or t.obj = invalid then return
    if m.pts <> invalid and t.obj.pts <> invalid then m.pts.pts = cbNum(t.obj.pts)
    got = Int(cbNum(t.obj.got))
    if got > 0 then toast("+" + got.toStr() + " Cable Points for watching live", 3000)
    if not cbTrue(t.obj.ask) then return
    now = cbNowSec()
    if not cbTrue(t.obj.auto) and now - cbNum(m.ptsSess) < 21600
        ' older worker asks every 30 minutes: credit them without a prompt, the idle check is every 6 hours
        m.ptsLiveQuiet = true
        if m.tasks["ptslive"] = invalid then acctReq("ptslive", m.playApi + "/earn/live", "POST", {tap: 1}, acctTok(), "onPtsLive")
        return
    end if
    if now >= cbNum(m.ptsSnooze) then ptsStillAsk()
end sub

function ptsAskShowing() as Boolean
    ' read from the modal stack, not a flag: a recovery (cbRecover) can close every modal without modalDone
    if m.modals = invalid then return false
    for each md in m.modals
        if md <> invalid and md.action = "ptsStill" then return true
    end for
    return false
end function

sub ptsStillAsk()
    if ptsAskShowing() then return
    if m.vmode <> "live" then return ' left live TV meanwhile: the worker asks again on the next ping
    if modalTop() <> invalid then
        m.ptsAskLater = true
        return
    end if
    modalChoose("Still watching?", "You" + Chr(8217) + "ve been watching live TV for a while. Press OK to keep earning Cable Points.", ["Yes, still watching", "Not now"], "ptsStill")
    ' like the web app: no answer in 90 seconds counts as "Not now" (nobody is watching)
    if m.ptsAskT = invalid
        m.ptsAskT = CreateObject("roSGNode", "Timer")
        m.ptsAskT.duration = 90
        m.ptsAskT.repeat = false
        m.ptsAskT.observeField("fire", "onPtsAskTimeout")
    end if
    m.ptsAskT.control = "stop"
    m.ptsAskT.control = "start"
end sub

sub onPtsAskTimeoutRun()
    md = modalTop()
    if md <> invalid and md.action = "ptsStill" then modalDone(1, invalid)
end sub

sub onPtsLiveRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    if t.code <> 200 or t.obj = invalid then return
    got = Int(cbNum(t.obj.got))
    if got > 0
        toast("+" + got.toStr() + " Cable Points for watching live", 3000)
        if m.pts <> invalid and t.obj.pts <> invalid
            m.pts.pts = cbNum(t.obj.pts)
            m.pts.today = cbNum(t.obj.today)
        end if
    else if cbTrue(t.obj.capped) and not cbTrue(m.ptsLiveQuiet)
        toast("Daily points cap reached. More tomorrow!", 3000)
    end if
end sub

' ---------- On Demand: start, then 90% ----------
' Vod.brs calls this from vodPos() with the picture's position and length (seconds)
sub ptsVodPos(ppos as Double, dur as Double)
    if not ptsOn() then return
    it = m.vodItem
    if it = invalid or it.ci = invalid then return
    src = cbStr(it.src)
    if src = "" or Right(src, 3) = "#ad" then return
    if dur < 60 then return
    tid = src
    pre = "https://archive.org/download/"
    if Left(src, Len(pre)) = pre then tid = "ia:" + Mid(src, Len(pre) + 1)
    if Len(tid) > 120 then tid = Left(tid, 120)
    if ppos < 0 then ppos = 0
    o = m.ptsOd
    now = cbNowSec()
    if o = invalid or o.tid <> tid
        kind = "movie"
        if it.sh <> invalid
            if cbNum(it.sh) >= 0 then kind = "ep"
        end if
        o = {tid: tid, sent: false, done: false, kind: kind, t: cbStr(it.t), tries: 0, at: 0}
        m.ptsOd = o
    end if
    if o.done then return
    if not o.sent
        ' (re)send the start: right away, then once a minute after a failure, at most 3 times per title
        if m.tasks["ptsods"] <> invalid or o.tries >= 3 or now - o.at < 60 then return
        o.tries = o.tries + 1
        o.at = now
        acctReq("ptsods", m.playApi + "/earn/od/start", "POST", {tid: tid, kind: o.kind, dur: Int(dur), pos: Int(ppos), title: Left(o.t, 80)}, acctTok(), "onPtsOdStart")
        return
    end if
    if ppos < dur * 0.9 then return
    if m.tasks["ptsodd"] <> invalid then return
    o.done = true
    acctReq("ptsodd", m.playApi + "/earn/od/done", "POST", {tid: tid, pos: Int(ppos), title: Left(o.t, 80)}, acctTok(), "onPtsOdDone")
end sub

sub onPtsOdStartRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    o = m.ptsOd
    if o = invalid then return
    sent = ParseJson(cbStr(t.body)) ' the answer must be for the title still playing
    if type(sent) <> "roAssociativeArray" or cbStr(sent.tid) <> o.tid then return
    if t.code = 400 then o.done = true ' the worker won't count this one (After Dark, odd length)
    if t.code = 200
        o.sent = true
        if t.obj <> invalid and cbTrue(t.obj.done_today) then o.done = true
    end if
end sub

sub onPtsOdDoneRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    if t.code <> 200 or t.obj = invalid then return
    got = Int(cbNum(t.obj.got))
    if got > 0
        k = "episode"
        if m.ptsOd <> invalid and m.ptsOd.kind = "movie" then k = "movie"
        toast("+" + got.toStr() + " Cable Points " + Chr(183) + " " + k + " finished", 3500)
    else if cbTrue(t.obj.capped)
        toast("Daily points cap reached. More tomorrow!", 3000)
    end if
end sub

' ---------- the Points & Shop panel ----------
sub ptsOpen()
    if not ptsOn()
        modalChoose("Cable Points & Shop", "Sign in to your Cable account to earn points while you watch and trade them for Cable+ time and more. Points are kept on your account, on every device.", ["Sign in", "Not now"], "ptsSignin")
        return
    end if
    ptsCheckin() ' no-op once today's login is counted
    st = "load"
    if m.pts <> invalid then st = "ok"
    modalCustom("pts", ptsDraw, ptsKey, {st: st, tab: 0, sel: 0, top: 0, err: ""})
    ptsLoad(true)
end sub

function ptsMd() as Dynamic
    md = modalTop()
    if md <> invalid and md.action = "pts" then return md
    return invalid
end function

' the items this Roku shows: tv:true, not Kids-blocked
function ptsItems() as Object
    out = []
    if m.pts = invalid or type(m.pts.shop) <> "roAssociativeArray" or type(m.pts.shop.items) <> "roArray" then return out
    kids = pfIsKids()
    for each it in m.pts.shop.items
        if type(it) = "roAssociativeArray" and cbTrue(it.tv)
            if not (kids and not cbTrue(it.kids)) then out.push(it)
        end if
    end for
    return out
end function

' why an item can't be bought right now ("" = it can)
function ptsWhy(it as Object) as String
    p = m.pts
    plus = (cbStr(p.tier) = "plus")
    who = cbStr(it.who)
    kind = cbStr(it.kind)
    if who = "plus" and not plus then return Chr(10022) + " Cable+ members"
    if who = "free" and plus then return "Included with Cable+"
    if kind = "plustime" and cbStr(p.plus_month_used) <> "" then return "One Cable+ redemption a month"
    if kind = "plustime" and p.founder <> invalid then return "You have lifetime Cable+"
    if cbStr(it.id) = "flpass" and plus then return "Included with Cable+"
    mx = Int(cbNum(it.max))
    if (kind = "use" or kind = "stack") and mx > 0 and ptsInv(cbStr(it.id)) >= mx then return "You have the most you can hold (" + mx.toStr() + ")"
    if cbNum(p.pts) < cbNum(it.cost) then return ptsFmt(cbNum(it.cost) - cbNum(p.pts)) + " more points"
    return ""
end function

function ptsInv(k as String) as Integer
    if m.pts = invalid or type(m.pts.inv) <> "roAssociativeArray" then return 0
    return Int(cbNum(m.pts.inv[k]))
end function

function ptsTabs() as Object
    return ["Shop", "How to earn", "My rewards"]
end function

' the rows of the current tab: [{l, r, sub, item}]
function ptsRows(md as Object) as Object
    rows = []
    p = m.pts
    if p = invalid then return rows
    if md.tab = 0
        for each it in ptsItems()
            w = ptsWhy(it)
            s = cbStr(it.desc)
            if w <> "" then s = w + "  " + Chr(183) + "  " + s
            h = ptsInv(cbStr(it.id))
            l = cbStr(it.label)
            if h > 0 then l = l + "  " + Chr(215) + h.toStr()
            rows.push({l: l, r: ptsFmt(it.cost) + " pts", sub: s, item: it, dim: (w <> "")})
        end for
        rows.push({l: "More rewards on your phone or computer", r: "", sub: "Themes, cards, shoutouts and on-air picks need typing or choosing: Cable " + Chr(8250) + " Cable Play " + Chr(8250) + " Points & Shop on the web app.", item: invalid, dim: true})
    else if md.tab = 1
        names = [["login", "Open Cable each day"], ["od_ep", "Finish an On Demand episode (90%+)"], ["od_movie", "Finish an On Demand movie (90%+)"], ["live30", "Every 30 minutes of live TV (a Still watching? check every 6 hours)"], ["streak7", "7-day login streak bonus (outside the daily cap)"], ["pick", "Each right Pick " + Chr(8217) + "Em pick (web)"], ["bingo", "A Cable Bingo line (web)"], ["trivia", "A Trivia Break win (web)"]]
        r = p.rates
        if type(r) <> "roAssociativeArray" then r = {}
        for each n in names
            rows.push({l: n[1], r: "+" + Int(cbNum(r[n[0]])).toStr(), sub: "", item: invalid})
        end for
        rows.push({l: "Daily cap " + Int(cbNum(p.cap)).toStr() + " points", r: "", sub: "Each On Demand title earns once a day. Points expire after " + Int(cbNum(p.expire_days)).toStr() + " days without signing in.", item: invalid})
    else
        inv = p.inv
        if type(inv) <> "roAssociativeArray" then inv = {}
        nm = {mulligan: "Pick " + Chr(8217) + "Em mulligans", bingofree: "Bingo free squares", lifeline: "Trivia lifelines", faswap: "Fantasy free-agent swaps", streaksaver: "Streak savers", showcase: "Extra badge slots"}
        for each k in nm
            if cbNum(inv[k]) > 0 then rows.push({l: nm[k], r: Chr(215) + Int(cbNum(inv[k])).toStr(), sub: "", item: invalid})
        end for
        un = p.unlocks
        if type(un) = "roAssociativeArray"
            for each k in un
                lab = ""
                if Left(k, 6) = "theme:" then lab = "Theme: " + Mid(k, 7)
                if k = "frame" then lab = "Animated avatars & profile frame"
                if k = "namecolor" then lab = "Lounge name color"
                if k = "bugpack" then lab = "Retro channel bug pack"
                if k = "badge:premseat" then lab = "Premiere Night VIP badge"
                if k = "pass:flpass" then lab = "First Look pass"
                if k = "pass:tmpass" then lab = "Time Machine " + Chr(8217) + "95 day pass"
                if lab <> "" then rows.push({l: lab, r: "Yours", sub: "", item: invalid})
            end for
        end if
        if type(p.orders) = "roArray"
            for each o in p.orders
                if type(o) = "roAssociativeArray"
                    stx = cbStr(o.status)
                    if stx = "pending"
                        stx = "Waiting for approval"
                    else if stx = "approved" or stx = "done"
                        stx = Chr(10004) + " " + UCase(Left(stx, 1)) + Mid(stx, 2)
                    else if stx = "refunded"
                        stx = "Refunded " + Chr(183) + " points returned"
                    else if stx <> ""
                        stx = UCase(Left(stx, 1)) + Mid(stx, 2)
                    end if
                    rows.push({l: cbStr(o.label), r: ptsFmt(o.cost) + " pts", sub: stx, item: invalid})
                end if
            end for
        end if
        if rows.count() = 0 then rows.push({l: "Nothing yet", r: "", sub: "Rewards you get in the shop show up here.", item: invalid})
    end if
    return rows
end function

sub ptsDraw(md as Object)
    g = md.body
    x = 160
    y = 90
    w = 1600
    h = 900
    mkSurf(g, "panel", x, y, w, h)
    mkLbl(g, "Cable Points & Shop", x + 50, y + 36, 900, 50, "h", 700, 38, tc("txt"))
    mkLbl(g, "Back to close", x + w - 300, y + 44, 250, 30, "b", 500, 18, tc("mut"), "right")
    p = m.pts
    if md.st = "load" and p = invalid
        mkLbl(g, "Loading your points" + Chr(8230), x, y + 400, w, 60, "h", 700, 32, tc("txt2"), "center")
        return
    end if
    if p = invalid
        mkPara(g, cbStr(md.err), x + 160, y + 360, w - 320, 0, "b", 600, 26, tc("txt"), 4)
        mkBtn(g, "Try again", x + (w - 240) / 2, y + 520, 64, true, true)
        return
    end if
    ' balance card
    mkSurf(g, "card", x + 50, y + 110, w - 100, 170)
    mkLbl(g, ptsFmt(p.pts), x + 80, y + 128, 360, 90, "h", 800, 72, tc("txt"))
    mkLbl(g, "CABLE POINTS", x + 84, y + 222, 360, 30, "b", 700, 18, tc("txt2"))
    rate = "Free rates (Cable+ earns double)"
    if cbStr(p.tier) = "plus" then rate = Chr(10022) + " Cable+ rates"
    mkLbl(g, Int(cbNum(p.streak)).toStr() + "-day streak  " + Chr(183) + "  " + rate, x + 480, y + 128, w - 600, 34, "b", 700, 24, tc("txt"))
    cap = cbNum(p.cap)
    td = cbNum(p.today)
    if td > cap then td = cap
    bw = w - 620
    mkRect(g, x + 480, y + 174, bw, 12, "0x80808060")
    if cap > 0 and td > 0 then mkRect(g, x + 480, y + 174, Int(bw * td / cap), 12, tc("accent"))
    tline = "Today: " + ptsFmt(td) + " of " + ptsFmt(cap) + " points"
    if td >= cap and cap > 0 then tline = tline + "  " + Chr(183) + "  daily cap reached"
    wk = 500
    if type(p.shop) = "roAssociativeArray" and type(p.shop.items) = "roArray"
        for each si in p.shop.items
            if type(si) = "roAssociativeArray" and cbStr(si.id) = "plus7" and cbNum(si.cost) > 0 then wk = cbNum(si.cost)
        end for
    end if
    togo = wk - cbNum(p.pts)
    if togo > 0 then tline = tline + "   " + Chr(183) + "   " + ptsFmt(togo) + " to go for a free week of Cable+" else tline = tline + "   " + Chr(183) + "   enough for a free week of Cable+!"
    mkLbl(g, tline, x + 480, y + 200, bw, 30, "b", 500, 20, tc("txt2"))
    mkLbl(g, "Sign in at least every " + Int(cbNum(p.expire_days)).toStr() + " days to keep your points.", x + 480, y + 234, bw, 28, "b", 400, 18, tc("mut"))
    ' tabs
    tb = ptsTabs()
    tx = x + 50
    for i = 0 to tb.count() - 1
        tw = textW(tb[i], "b", 700, 22) + 56
        isOn = (md.tab = i)
        if isOn then mkSurf(g, "liF", tx, y + 304, tw, 54) else mkSurf(g, "li", tx, y + 304, tw, 54)
        col = tc("li")
        if isOn then col = tc("liF")
        mkLbl(g, tb[i], tx, y + 304, tw, 54, "b", 700, 22, col, "center", "center")
        tx = tx + tw + 14
    end for
    mkLbl(g, "Left / Right to switch", tx + 10, y + 316, 260, 30, "b", 500, 18, tc("mut"))
    ' rows (scrolling list)
    rows = ptsRows(md)
    if md.sel >= rows.count() then md.sel = rows.count() - 1
    if md.sel < 0 then md.sel = 0
    vis = 5
    if md.sel < md.top then md.top = md.sel
    if md.sel >= md.top + vis then md.top = md.sel - vis + 1
    ry = y + 380
    last = md.top + vis - 1
    if last > rows.count() - 1 then last = rows.count() - 1
    for i = md.top to last
        r = rows[i]
        foc = (md.sel = i)
        nm = "li"
        col = tc("li")
        if foc
            nm = "liF"
            col = tc("liF")
        end if
        mkSurf(g, nm, x + 50, ry, w - 100, 92)
        lc = col
        if cbTrue(r.dim) and not foc then lc = tc("txt2")
        mkLbl(g, r.l, x + 80, ry + 10, w - 420, 36, "b", 700, 24, lc)
        if r.sub <> "" then mkLbl(g, r.sub, x + 80, ry + 50, w - 420, 30, "b", 400, 18, lc)
        if r.r <> "" then mkLbl(g, r.r, x + w - 380, ry, 300, 92, "h", 800, 28, lc, "right", "center")
        ry = ry + 100
    end for
    if md.top > 0 then mkLbl(g, "more above", x + w - 200, y + 352, 150, 26, "b", 500, 16, tc("mut"), "right")
    if last < rows.count() - 1 then mkLbl(g, "more below", x + w - 200, y + h - 28, 150, 26, "b", 500, 16, tc("mut"), "right")
end sub

function ptsKey(md as Object, k as String) as Boolean
    if k = "back" then return false
    if m.pts = invalid
        if k = "ok"
            md.st = "load"
            modalDraw(md)
            ptsLoad(true)
        end if
        return true
    end if
    n = ptsRows(md).count()
    if k = "left"
        if md.tab > 0
            md.tab = md.tab - 1
            md.sel = 0
            md.top = 0
        end if
    else if k = "right"
        if md.tab < ptsTabs().count() - 1
            md.tab = md.tab + 1
            md.sel = 0
            md.top = 0
        end if
    else if k = "up"
        if md.sel > 0 then md.sel = md.sel - 1
    else if k = "down"
        if md.sel < n - 1 then md.sel = md.sel + 1
    else if k = "ok"
        if md.tab = 0 then ptsPick(md)
        return true
    else
        return true
    end if
    modalDraw(md)
    return true
end function

sub ptsPick(md as Object)
    rows = ptsRows(md)
    if md.sel < 0 or md.sel >= rows.count() then return
    it = rows[md.sel].item
    if it = invalid then return
    w = ptsWhy(it)
    if w <> ""
        toast(w, 3000)
        return
    end if
    m.ptsBuyItem = it
    after = "It" + Chr(8217) + "s yours right away."
    if cbStr(it.kind) = "plustime" then after = "Cable+ turns on for your account on every device you" + Chr(8217) + "re signed in to."
    if cbStr(it.kind) = "collect" then after = "Your pack is ready. Open it in Collectibles on the web app."
    modalChoose("Spend " + ptsFmt(it.cost) + " points?", cbStr(it.label) + ". " + after, ["Spend " + ptsFmt(it.cost), "Cancel"], "ptsBuy")
end sub

sub ptsBuyNow()
    it = m.ptsBuyItem
    if it = invalid or not ptsOn() then return
    if m.tasks["ptsbuy"] <> invalid then return
    kids = 0
    if pfIsKids() then kids = 1
    acctReq("ptsbuy", m.playApi + "/shop/buy", "POST", {item: cbStr(it.id), kids: kids}, acctTok(), "onPtsBuy")
    toast("One moment" + Chr(8230), 1500)
end sub

sub onPtsBuyRun(ev as Object)
    t = takeTask(ev)
    if t = invalid then return
    it = m.ptsBuyItem
    j = t.obj
    if t.code <> 200 or j = invalid
        msg = "Couldn" + Chr(8217) + "t reach Cable. Try again in a minute."
        if j <> invalid and cbStr(j.msg) <> "" then msg = cbStr(j.msg)
        toast(msg, 4500)
        return
    end if
    if m.pts <> invalid
        if j.pts <> invalid then m.pts.pts = cbNum(j.pts)
        if type(j.inv) = "roAssociativeArray" then m.pts.inv = j.inv
        if type(j.unlocks) = "roAssociativeArray" then m.pts.unlocks = j.unlocks
    end if
    lab = ""
    if it <> invalid then lab = cbStr(it.label)
    if it <> invalid and cbStr(it.kind) = "plustime"
        toast(Chr(10004) + " " + lab + " is on. Checking Cable+" + Chr(8230), 4500)
        acctCheck(false)
    else
        toast(Chr(10004) + " " + lab + " is yours!", 3500)
    end if
    md = ptsMd()
    if md <> invalid then modalDraw(md)
    ptsLoad(true)
end sub

sub ptsModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "ptsBuy" and choice = 0
        ptsBuyNow()
    else if action = "ptsStill"
        if m.ptsAskT <> invalid then m.ptsAskT.control = "stop"
        if choice = 0
            m.ptsSess = cbNowSec()
            m.ptsSnooze = 0
            m.ptsLiveQuiet = false
            if ptsOn() then acctReq("ptslive", m.playApi + "/earn/live", "POST", {tap: 1}, acctTok(), "onPtsLive")
        else
            m.ptsSnooze = cbNowSec() + 1800 ' Not now / no answer in 90 s: ask again in 30 minutes, no points meanwhile
        end if
    else if action = "ptsSignin" and choice = 0
        m.ptsAfterSign = true ' back to this panel once the link code is confirmed (ptsSignedIn)
        acctLinkOpen()
    else if action = "acctlink" and choice <> 0
        m.ptsAfterSign = false
    end if
    if cbTrue(m.ptsAskLater) and modalTop() = invalid
        m.ptsAskLater = false
        ptsStillAsk()
    end if
end sub

' Acct.brs calls this right after a link-code sign-in
sub ptsSignedIn()
    ptsCheckin()
    if cbTrue(m.ptsAfterSign) and modalTop() = invalid
        m.ptsAfterSign = false
        ptsOpen()
    end if
    m.ptsAfterSign = false
end sub

' Settings row value
function ptsLabel() as String
    if not ptsOn() then return "Sign in to earn"
    if m.pts = invalid then return "Open"
    return ptsFmt(m.pts.pts) + " points"
end function
