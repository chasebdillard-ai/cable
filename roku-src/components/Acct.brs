' Cable for Roku 4.1.0 (2026-12-24): Cable accounts on Roku.
' Sign in with a link code (no typing on the remote): the Roku asks cable-accounts POST /tv/start for a 6-character code, shows it with
' watch.cable-tv.workers.dev/link and a QR (link/?c=CODE), and polls POST /tv/poll every 5 s. The viewer signs in (or is already
' signed in) on a phone or computer at that page and confirms; the Roku then receives its own Cable session (registry cable3/acct).
' Cable+ from the account: GET cable-play /plus with that session = Points days, the Roku Beta (or any) gift, a card subscription by
' the account's email, or an owner account, as one expiry. Checked at launch, every 30 minutes, after sign-in and when the Cable+
' panel opens. perksOn() (Perks.brs) = a valid code on this Roku OR the account's Cable+. Codes keep working as before.
' Sign out: POST /logout, then the session is forgotten here. No payment on the Roku: the Cable+ panel shows a QR to /join.

sub acctInit()
    m.acctApi = "https://cable-accounts.cable-tv.workers.dev"
    m.playApi = "https://cable-play.cable-tv.workers.dev"
    m.acct = cbRegGet("cable3", "acct")
    if type(m.acct) <> "roAssociativeArray" or cbStr(m.acct.tok) = "" then m.acct = invalid
    m.acctT = CreateObject("roSGNode", "Timer")
    m.acctT.duration = 1800
    m.acctT.repeat = true
    m.acctT.observeField("fire", "acctRecheck")
    m.acctT.control = "start"
    m.acctPT = CreateObject("roSGNode", "Timer")
    m.acctPT.duration = 5
    m.acctPT.repeat = true
    m.acctPT.observeField("fire", "acctPollFire")
    if m.acct <> invalid then acctCheck(false)
end sub

sub acctReq(tag as String, url as String, method as String, body as Dynamic, tok as String, cb as String)
    t = CreateObject("roSGNode", "AcctTask")
    t.url = url
    t.tag = tag
    t.method = method
    if body <> invalid then t.body = FormatJson(body)
    t.tok = tok
    t.observeField("done", cb)
    m.tasks[tag] = t
    t.control = "run"
end sub

function acctTok() as String
    if m.acct = invalid then return ""
    return cbStr(m.acct.tok)
end function

' ---------- Cable+ from the account ----------
function acctPlusOn() as Boolean
    if m.acct = invalid then return false
    p = m.acct.plus
    if type(p) <> "roAssociativeArray" or not cbTrue(p.on) then return false
    if cbTrue(p.life) then return true
    return cbNum(p.until) > cbNowSec()
end function

function acctPlusLife() as Boolean
    return acctPlusOn() and cbTrue(m.acct.plus.life)
end function

function acctPlusDays() as Integer
    if not acctPlusOn() or acctPlusLife() then return 0
    s = cbNum(m.acct.plus.until) - cbNowSec()
    d = Int(s / 86400)
    if d * 86400 < s then d = d + 1
    return d
end function

' "Cable+ active until Feb 22, 2027"
function acctPlusText() as String
    if not acctPlusOn() then return ""
    if acctPlusLife() then return "Cable+ active " + Chr(183) + " no end date"
    t = cbStr(m.acct.plus.txt)
    if t = "" then return "Cable+ active " + Chr(183) + " " + acctPlusDays().toStr() + " days left"
    return "Cable+ active until " + t
end function

function acctName() as String
    if m.acct = invalid then return ""
    n = cbStr(m.acct.name)
    if n = "" then n = cbStr(m.acct.email)
    return n
end function

function acctWho() as String
    if m.acct = invalid then return ""
    e = cbStr(m.acct.email)
    if Instr(1, e, "@phone.blockbuster-plus.app") > 0 then e = cbStr(m.acct.phone)
    return e
end function

' Settings row value
function acctLabel() as String
    if m.acct = invalid then return "Sign in with your phone"
    s = acctName()
    if acctPlusOn()
        if acctPlusLife() then s = s + " " + Chr(183) + " Cable+" else s = s + " " + Chr(183) + " Cable+ until " + cbStr(m.acct.plus.txt)
    else
        s = s + " " + Chr(183) + " no Cable+"
    end if
    return s
end function

sub acctRecheckRun()
    if m.acct <> invalid then acctCheck(false)
    ptsCheckin() ' a day change or a launch without network still gets today's login (Points.brs)
end sub

sub acctCheck(manual as Boolean)
    if m.acct = invalid then return
    if m.tasks["acctplus"] <> invalid then return
    m.acctManual = manual
    acctReq("acctplus", m.playApi + "/plus", "GET", invalid, acctTok(), "onAcctPlus")
end sub

sub onAcctPlusRun(ev as Object)
    t = takeTask(ev)
    if m.acct = invalid then return
    manual = cbTrue(m.acctManual)
    m.acctManual = false
    wasOn = perksOn()
    if t.code = 401
        acctForget()
        toast("Your Cable account signed out on this Roku. Sign in again from Settings.", 5000)
        acctAfter(wasOn)
        return
    end if
    j = t.obj
    if t.code <> 200 or j = invalid or j.on = invalid
        if manual then toast("Couldn" + Chr(8217) + "t reach Cable right now. Try again in a minute.", 3500)
        return
    end if
    m.acct.plus = {on: cbTrue(j.on), life: cbTrue(j.life), until: cbNum(j.until_s), txt: cbStr(j.until_txt), src: cbStr(j.src)}
    m.acct.chk = cbNowSec()
    cbRegPut("cable3", "acct", m.acct)
    if not wasOn and perksOn()
        perksAddOwn()
        if acctPlusLife()
            toast(Chr(10004) + " Cable+ is on", 4000)
        else
            toast(Chr(10004) + " " + acctPlusText(), 4500)
        end if
    else if manual
        if acctPlusOn() then toast(acctPlusText(), 3500) else toast("No Cable+ on this account yet", 3500)
    end if
    acctAfter(wasOn)
end sub

' redraw what shows the status; lock member extras again when Cable+ ended
sub acctAfter(wasOn as Boolean)
    if wasOn and not perksOn() then perksLapse()
    navDraw()
    md = modalTop()
    if md <> invalid and (md.action = "perks" or md.action = "acctjoin") then modalDraw(md)
    if m.mode = "settings" then settingsRender()
end sub

sub acctForget()
    m.acct = invalid
    m.pts = invalid ' Cable Points belong to the account (Points.brs)
    m.ptsOd = invalid
    cbRegDel("cable3", "acct")
end sub

' ---------- account menu (Settings > Cable account, Cable+ panel) ----------
sub acctMenu()
    if m.acct = invalid
        acctLinkOpen()
        return
    end if
    st = acctPlusText()
    if st = "" then st = "No Cable+ on this account"
    l = [{l: st + "  " + Chr(183) + "  Check now", k: "chk"}]
    if not acctPlusOn() then l.push({l: "Get Cable+ (card checkout on your phone)", k: "join"})
    l.push({l: "Cable Points & Shop", k: "pts"})
    l.push({l: "Sign out of this Roku", k: "out"})
    sub1 = "Signed in as " + acctName()
    w = acctWho()
    if w <> "" and w <> acctName() then sub1 = sub1 + " (" + w + ")"
    sub1 = sub1 + ". Cable+ on your account (card, Cable Points or a gift like the Roku Beta Project) unlocks Cable+ on this Roku."
    modalList("Cable account", sub1, l, "acctMenu")
end sub

sub acctModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "acctMenu" and choice >= 0
        k = cbStr(value.k)
        if k = "chk"
            toast("Checking Cable+" + Chr(8230))
            acctCheck(true)
        else if k = "join"
            acctJoinOpen()
        else if k = "pts"
            ptsOpen()
        else if k = "out"
            modalChoose("Sign out of Cable on this Roku?", "Cable+ from your account stops on this Roku. A Cable+ code you entered here keeps working.", ["Cancel", "Sign out"], "acctOut")
        end if
    else if action = "acctOut" and choice = 1
        acctSignOut()
    end if
end sub

sub acctSignOut()
    if m.acct = invalid then return
    wasOn = perksOn()
    acctReq("acctout", m.acctApi + "/logout", "POST", {}, acctTok(), "onAcctOut")
    acctForget()
    toast("Signed out of your Cable account on this Roku", 3000)
    acctAfter(wasOn)
end sub

sub onAcctOutRun(ev as Object)
    takeTask(ev)
end sub

' ---------- sign in with a link code ----------
sub acctLinkOpen()
    modalCustom("acctlink", acctLinkDraw, acctLinkKey, {st: "start", code: "", poll: "", url: "watch.cable-tv.workers.dev/link", qr: invalid, exp: 0, tries: 0, err: ""})
    acctLinkStart()
end sub

function acctLinkMd() as Dynamic
    md = modalTop()
    if md <> invalid and md.action = "acctlink" then return md
    return invalid
end function

sub acctLinkStart()
    md = acctLinkMd()
    if md = invalid then return
    md.st = "start"
    md.err = ""
    m.acctPT.control = "stop"
    modalDraw(md)
    dev = "Roku"
    di = CreateObject("roDeviceInfo")
    nm = di.GetModelDisplayName()
    if nm <> invalid and nm <> ""
        dev = nm
        if LCase(Left(dev, 4)) <> "roku" then dev = "Roku " + dev
    end if
    acctReq("acctstart", m.acctApi + "/tv/start", "POST", {dev: dev}, "", "onAcctStart")
end sub

sub onAcctStartRun(ev as Object)
    t = takeTask(ev)
    md = acctLinkMd()
    if md = invalid then return
    j = t.obj
    if t.code <> 200 or j = invalid or cbStr(j.code) = "" or cbStr(j.poll) = ""
        md.st = "error"
        if t.code = 429 then md.err = "Too many codes from this network. Wait a few minutes, then press OK." else md.err = "Couldn" + Chr(8217) + "t reach Cable. Check the internet connection, then press OK to try again."
        modalDraw(md)
        return
    end if
    md.code = cbStr(j.code)
    md.poll = cbStr(j.poll)
    if cbStr(j.url) <> "" then md.url = cbStr(j.url)
    md.qr = invalid
    if type(j.qr) = "roAssociativeArray" and type(j.qr.rows) = "roArray" then md.qr = j.qr.rows
    life = cbNum(j.expires_in)
    if life <= 0 then life = 600
    md.exp = cbNowSec() + life - 15
    md.st = "wait"
    modalDraw(md)
    m.acctPT.control = "start"
end sub

sub acctPollFireRun()
    md = acctLinkMd()
    if md = invalid
        m.acctPT.control = "stop"
        return
    end if
    if md.st <> "wait" then return
    if cbNowSec() >= md.exp
        acctLinkExpired(md)
        return
    end if
    if m.tasks["acctpoll"] <> invalid then return
    acctReq("acctpoll", m.acctApi + "/tv/poll", "POST", {poll: md.poll}, "", "onAcctPoll")
    ' the countdown line: redraw only when its minute changes (the QR is hundreds of nodes; low-end Rokus)
    mins = Int((md.exp - cbNowSec()) / 60)
    if cbNum(md.lastMin) <> mins
        md.lastMin = mins
        modalDraw(md)
    end if
end sub

sub acctLinkExpired(md as Object)
    md.tries = md.tries + 1
    if md.tries >= 3
        md.st = "expired"
        m.acctPT.control = "stop"
        modalDraw(md)
    else
        acctLinkStart()
    end if
end sub

sub onAcctPollRun(ev as Object)
    t = takeTask(ev)
    md = acctLinkMd()
    if md = invalid or md.st <> "wait" then return
    j = t.obj
    if t.code = 410
        acctLinkExpired(md)
        return
    end if
    if t.code <> 200 or j = invalid or cbStr(j.status) <> "ok" or cbStr(j.access_token) = "" then return
    u = j.user
    if type(u) <> "roAssociativeArray" then u = {}
    um = u.user_metadata
    if type(um) <> "roAssociativeArray" then um = {}
    wasOn = perksOn()
    m.acct = {tok: cbStr(j.access_token), uid: cbStr(u.id), email: cbStr(u.email), name: cbStr(um.display_name), phone: cbStr(um.phone), at: cbNowSec()}
    cbRegPut("cable3", "acct", m.acct)
    m.acctPT.control = "stop"
    md.st = "done"
    modalDone(0, invalid)
    toast(Chr(10004) + " Signed in as " + acctName() + ". Checking Cable+" + Chr(8230), 3500)
    acctAfter(wasOn)
    acctCheck(false)
    ptsSignedIn() ' Cable Points: today's login, and back to the Points panel if that's where sign-in started (Points.brs)
end sub

function acctLinkKey(md as Object, k as String) as Boolean
    if k = "back"
        m.acctPT.control = "stop"
        return false
    end if
    if k = "ok" and (md.st = "error" or md.st = "expired")
        md.tries = 0
        acctLinkStart()
    end if
    return true
end function

sub acctLinkDraw(md as Object)
    g = md.body
    x = 250
    y = 150
    w = 1420
    h = 780
    mkSurf(g, "panel", x, y, w, h)
    mkLbl(g, "Sign in to your Cable account", x + 60, y + 50, 900, 50, "h", 700, 38, tc("txt"))
    mkLbl(g, "No typing with the remote. Use your phone or computer.", x + 60, y + 108, 900, 30, "b", 400, 22, tc("txt2"))
    if md.st = "wait"
        mkLbl(g, "1.  Go to", x + 60, y + 180, 800, 34, "b", 600, 24, tc("txt2"))
        mkLbl(g, md.url, x + 60, y + 218, 860, 52, "h", 700, 36, tc("accent"))
        mkLbl(g, "2.  Enter this code", x + 60, y + 300, 800, 34, "b", 600, 24, tc("txt2"))
        cd = md.code
        if Len(cd) = 6 then cd = Left(cd, 3) + "-" + Right(cd, 3)
        mkSurf(g, "card", x + 60, y + 342, 470, 110)
        mkLbl(g, cd, x + 60, y + 342, 470, 110, "h", 800, 64, tc("txt"), "center", "center")
        mkLbl(g, "3.  Sign in (or create a free account) and confirm.", x + 60, y + 480, 860, 34, "b", 600, 24, tc("txt2"))
        mkPara(g, "This Roku signs in by itself. Cable+ on your account (card, Cable Points or a gift like the Roku Beta Project) turns on here too.", x + 60, y + 522, 820, 0, "b", 400, 21, tc("txt2"), 3)
        secs = md.exp - cbNowSec()
        mins = Int(secs / 60) + 1
        if mins < 1 then mins = 1
        st = "Waiting for you to sign in" + Chr(8230) + "   New code in " + mins.toStr() + " min"
        mkLbl(g, st, x + 60, y + h - 80, 860, 30, "b", 600, 20, tc("mut"))
        if md.qr <> invalid
            acctQR(g, md.qr, x + w - 480, y + 180, 420)
            mkLbl(g, "Or scan with your phone", x + w - 480, y + 612, 420, 30, "b", 600, 20, tc("txt2"), "center")
        end if
    else if md.st = "start"
        mkLbl(g, "Getting a code" + Chr(8230), x + 60, y + 330, w - 120, 60, "h", 700, 34, tc("txt2"), "center")
    else
        msg = md.err
        if md.st = "expired" then msg = "The code expired. Press OK for a new one."
        mkPara(g, msg, x + 160, y + 300, w - 320, 0, "b", 600, 26, tc("txt"), 4)
        mkBtn(g, "Try again", x + (w - 240) / 2, y + 460, 64, true, true)
    end if
    mkLbl(g, "Back to close", x + w - 300, y + h - 80, 240, 30, "b", 500, 18, tc("mut"), "right")
end sub

' QR from the worker's matrix ("0101..." rows): white quiet zone, dark runs drawn as one rectangle each
sub acctQR(g as Object, rows as Object, x as Double, y as Double, size as Double)
    n = rows.count()
    if n < 21 then return
    px = Int(size / (n + 8))
    if px < 2 then px = 2
    tot = px * (n + 8)
    mkRect(g, x + (size - tot) / 2, y, tot, tot, "0xFFFFFFFF")
    ox = x + (size - tot) / 2 + 4 * px
    oy = y + 4 * px
    for r = 0 to n - 1
        row = cbStr(rows[r])
        c = 0
        rl = Len(row)
        while c < rl
            if Mid(row, c + 1, 1) = "1"
                c0 = c
                while c < rl and Mid(row, c + 1, 1) = "1"
                    c = c + 1
                end while
                mkRect(g, ox + c0 * px, oy + r * px, (c - c0) * px, px, "0x000000FF")
            else
                c = c + 1
            end if
        end while
    end for
end sub

' ---------- Get Cable+ (card checkout on the web; nothing is paid on the Roku) ----------
sub acctJoinOpen()
    modalCustom("acctjoin", acctJoinDraw, acctJoinKey, {sel: 0, qr: invalid})
    fetchJson(m.acctApi + "/tv/qr?u=join", "acctjoinqr", "onAcctJoinQR")
end sub

sub onAcctJoinQRRun(ev as Object)
    t = takeTask(ev)
    md = modalTop()
    if md = invalid or md.action <> "acctjoin" then return
    if t.error = "" and t.obj <> invalid and type(t.obj.qr) = "roAssociativeArray" and type(t.obj.qr.rows) = "roArray"
        md.qr = t.obj.qr.rows
        modalDraw(md)
    end if
end sub

function acctJoinBtns() as Object
    b = []
    if m.acct = invalid
        b.push("Sign in to your Cable account")
    else
        b.push("Check Cable+ now")
    end if
    b.push("Done")
    return b
end function

sub acctJoinDraw(md as Object)
    g = md.body
    x = 250
    y = 150
    w = 1420
    h = 780
    mkSurf(g, "panel", x, y, w, h)
    if m.T.id = "prism"
        ' 5.0.1: "Get" + the Prism Cable+ logo
        gw = textW("Get", "h", 700, 38)
        mkLbl(g, "Get", x + 60, y + 50, gw + 6, 50, "h", 700, 38, tc("txt"))
        mkPoster(g, "pkg:/images/logo/cableplus-prism.png", x + 60 + gw + 18, y + 53, 268, 44)
    else
        mkLbl(g, "Get Cable+", x + 60, y + 50, 900, 50, "h", 700, 38, tc("txt"))
    end if
    if acctPlusOn() or perksOn()
        st = acctPlusText()
        if st = "" then st = perksLabel()
        mkLbl(g, Chr(10004) + " " + st, x + 60, y + 108, 900, 32, "b", 700, 24, tc("accent"))
    end if
    mkPara(g, "Card checkout is on the web, not on the Roku: $8 a month, $20 for 3 months or $55 a year.", x + 60, y + 170, 820, 0, "b", 600, 24, tc("txt"), 3)
    mkLbl(g, "On your phone or computer, go to", x + 60, y + 270, 820, 32, "b", 500, 22, tc("txt2"))
    mkLbl(g, "watch.cable-tv.workers.dev/join", x + 60, y + 306, 860, 52, "h", 700, 36, tc("accent"))
    tip = "Pay with the same email as your Cable account. Signed in here, this Roku turns Cable+ on by itself (it checks every 30 minutes, or choose Check Cable+ now)."
    if m.acct = invalid then tip = "Then sign in to your Cable account on this Roku (same email you paid with) and Cable+ turns on by itself. A Cable+ code works too."
    mkPara(g, tip, x + 60, y + 380, 820, 0, "b", 400, 21, tc("txt2"), 4)
    bl = acctJoinBtns()
    by = y + 540
    for i = 0 to bl.count() - 1
        foc = (md.sel = i)
        nm = "li"
        col = tc("li")
        if foc
            nm = "liF"
            col = tc("liF")
        end if
        mkSurf(g, nm, x + 60, by, 560, 62)
        mkLbl(g, bl[i], x + 84, by, 520, 62, "b", 600, 21, col, "left", "center")
        by = by + 72
    end for
    if md.qr <> invalid
        acctQR(g, md.qr, x + w - 480, y + 170, 420)
        mkLbl(g, "Scan to subscribe", x + w - 480, y + 602, 420, 30, "b", 600, 20, tc("txt2"), "center")
    end if
end sub

function acctJoinKey(md as Object, k as String) as Boolean
    bl = acctJoinBtns()
    if k = "up" or k = "left"
        if md.sel > 0 then md.sel = md.sel - 1
    else if k = "down" or k = "right"
        if md.sel < bl.count() - 1 then md.sel = md.sel + 1
    else if k = "ok"
        b = bl[md.sel]
        if b = "Done"
            modalDone(0, invalid)
        else if Left(b, 7) = "Sign in"
            modalDone(0, invalid)
            acctLinkOpen()
        else
            toast("Checking Cable+" + Chr(8230))
            acctCheck(true)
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
