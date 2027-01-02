' Cable Roku 3.0 Cable Perks (perks.js): codes checked against perks.json the same way as the web app
' (cyrb53("cableperks:" + code) in codes, 31 days on this device from entry; forever = Founder; revoked = off),
' the Donors panel, Members-Only channels, your own 24/7 channels (9999, 9998, 9997), voting,
' the Cable Era theme picker (member themes) and Make Your Own.

sub perksInit()
    m.perksCfg = invalid
    m.perksPending = ""
    m.adPending = ""
    m.perksSt = cbRegGet("cable3", "perks")
    if type(m.perksSt) <> "roAssociativeArray"
        m.perksSt = cbRegGet("cable2", "perks") ' 2.1 code carries over
        if type(m.perksSt) <> "roAssociativeArray" then m.perksSt = invalid
        if m.perksSt <> invalid then cbRegPut("cable3", "perks", m.perksSt)
    end if
    m.perksOwn = cbRegGet("cable3", "own")
    if type(m.perksOwn) <> "roArray" then m.perksOwn = []
    m.perksVotes = cbRegGet("cable3", "votes")
    if type(m.perksVotes) <> "roAssociativeArray" then m.perksVotes = {}
    fetchJson(m.perksUrl, "perks", "onPerksCfg")
end sub

sub onPerksCfgRun(ev as Object)
    t = takeTask(ev)
    if t.error <> "" or t.obj = invalid
        m.adPending = ""
        if m.perksPending <> ""
            m.perksPending = ""
            modalInfo("Couldn" + Chr(8217) + "t check your code", "Cable couldn" + Chr(8217) + "t reach the Perks list (" + t.error + "). Check the internet connection and try again.")
        end if
        return
    end if
    m.perksCfg = t.obj
    for each k in ["codes", "codes90", "codes365", "codes_ad", "forever_ad", "forever", "revoked", "donors", "polls"]
        if type(m.perksCfg[k]) <> "roArray" then m.perksCfg[k] = []
    end for
    st = m.perksSt
    if st <> invalid and st.h <> invalid
        h = cbStr(st.h)
        okCode = perksTerm(h) > 0 or cbInList(m.perksCfg.forever, h)
        if not okCode or cbInList(m.perksCfg.revoked, h)
            perksClear()
        else
            life = cbInList(m.perksCfg.forever, h)
            if life <> cbTrue(st.life)
                st.life = life
                if life then st.until = 0 else st.until = cbNowSec() + perksTerm(h) * 86400
                cbRegPut("cable3", "perks", st)
            end if
        end if
    end if
    ad = cbRegGet("cable3", "ad")
    if type(ad) = "roAssociativeArray" and ad.h <> invalid
        if (not cbInList(m.perksCfg.codes_ad, cbStr(ad.h)) and not cbInList(m.perksCfg.forever_ad, cbStr(ad.h))) or cbInList(m.perksCfg.revoked, cbStr(ad.h)) then cbRegDel("cable3", "ad")
    end if
    if m.perksPending <> ""
        c = m.perksPending
        m.perksPending = ""
        perksEnter(c)
    end if
    if m.adPending <> ""
        c = m.adPending
        m.adPending = ""
        adEnter(c)
    end if
    md = modalTop()
    if md <> invalid and md.action = "perks" then modalDraw(md)
end sub

' 2026-12-19 plans: codes = 31 days, codes90 = 3 months (92 days), codes365 = 1 year
function perksTerm(h as String) as Integer
    if m.perksCfg = invalid then return 0
    if cbInList(m.perksCfg.codes, h) then return 31
    if cbInList(m.perksCfg.codes90, h) then return 92
    if cbInList(m.perksCfg.codes365, h) then return 365
    return 0
end function

' Cable+ on this Roku: a valid code here OR the signed-in Cable account's Cable+ (Acct.brs, 4.1.0)
function perksOn() as Boolean
    if perksCodeOn() then return true
    return acctPlusOn()
end function

function perksCodeOn() as Boolean
    st = m.perksSt
    if st = invalid or st.h = invalid then return false
    if cbTrue(st.life) then return true
    return cbNum(st.until) > cbNowSec()
end function

function perksCodeLife() as Boolean
    return perksCodeOn() and cbTrue(m.perksSt.life)
end function

function perksCodeDays() as Integer
    if not perksCodeOn() or perksCodeLife() then return 0
    s = cbNum(m.perksSt.until) - cbNowSec()
    d = Int(s / 86400)
    if d * 86400 < s then d = d + 1
    return d
end function

' days left of whichever runs longer (a code here or the account's Cable+); 0 when off or lifetime
function perksDaysLeft() as Integer
    if not perksOn() then return 0
    a = perksCodeDays()
    b = acctPlusDays()
    if b > a then return b
    return a
end function

function perksLife() as Boolean
    return perksCodeLife() or acctPlusLife()
end function

function perksBadge() as String
    if not perksOn() then return ""
    if perksCodeLife() then return "CABLE+ " + Chr(183) + " FOUNDER"
    if acctPlusLife() then return "CABLE+"
    return "CABLE+ " + Chr(183) + " " + perksDaysLeft().toStr() + " DAYS"
end function

function perksLabel() as String
    if not perksOn() then return "No Cable+ on this Roku"
    if perksCodeLife() then return "Founder " + Chr(183) + " Lifetime"
    ' the account's Cable+ shows its date when it runs at least as long as a code here
    if acctPlusOn() and (acctPlusLife() or acctPlusDays() >= perksCodeDays()) then return acctPlusText()
    d = perksCodeDays()
    if d = 1 then return "Cable+ code " + Chr(183) + " 1 day left"
    return "Cable+ code " + Chr(183) + " " + d.toStr() + " days left"
end function

' web nag(): toast, then the Perks panel
sub perksNag(what as String)
    toast(what + " is a Cable Perks feature.", 3000)
    perksOpen()
end sub

sub perksEnter(code as String)
    if cbNormCode(code) = ""
        modalInfo("Cable Perks", "Type your code first.")
        return
    end if
    if m.perksCfg = invalid
        m.perksPending = code
        toast("Checking your code" + Chr(8230))
        fetchJson(m.perksUrl, "perks", "onPerksCfg")
        return
    end if
    h = cbPerksHash(code)
    if cbInList(m.perksCfg.revoked, h)
        modalInfo("Cable Perks", "That code has been turned off.")
        return
    end if
    life = cbInList(m.perksCfg.forever, h)
    term = perksTerm(h)
    if not life and term <= 0
        modalInfo("Cable Perks", "That code didn" + Chr(8217) + "t work. Check it and try again.")
        return
    end if
    now = cbNowSec()
    keep = now + term * 86400
    if life then keep = 0
    if not life and m.perksSt <> invalid and cbStr(m.perksSt.h) = h and cbNum(m.perksSt.until) > now then keep = cbNum(m.perksSt.until)
    m.perksSt = {h: h, until: keep, life: life, at: now}
    cbRegPut("cable3", "perks", m.perksSt)
    perksAddOwn()
    toast(Chr(10004) + " Cable Perks unlocked. Thank you!", 3500)
    md = modalTop()
    if md <> invalid and md.action = "perks" then modalDraw(md)
    navDraw()
end sub

sub perksClear()
    m.perksSt = invalid
    cbRegDel("cable3", "perks")
    cbRegDel("cable2", "perks")
    if not perksOn() then perksLapse()
end sub

' Cable+ ended on this Roku (code removed / revoked, account's Cable+ over, signed out): member themes go back to the default
' (4.3 behavior; 5.0.3: the default is Prism, saved in the 5.x key)
sub perksLapse()
    if m.pset <> invalid and m.T <> invalid and m.T.member = 1
        m.pset.th5 = "prism"
        pdSave()
        themeSet("prism")
        restyle()
    end if
end sub

' ---------- your own 24/7 channels (perks.js addOwn) ----------
function ownParse(s as String) as Dynamic
    s = s.Trim()
    if Left(LCase(s), 8) = "https://" and Instr(1, LCase(s), ".m3u8") > 0 then return {hls: [s]}
    k = Instr(1, s, "list=")
    if k > 0 then return {web: "https://www.youtube.com/embed/videoseries?list=" + Mid(s, k + 5)}
    k = Instr(1, s, "UC")
    if k > 0 and Len(s) - k + 1 >= 24 then return {web: "https://www.youtube.com/embed/videoseries?list=UU" + Mid(s, k + 2, 22)}
    return invalid
end function

sub perksAddOwn()
    if m.CH = invalid or not perksOn() then return
    for k = 0 to 2
        if k < m.perksOwn.count()
            o = m.perksOwn[k]
            if type(o) = "roAssociativeArray" and o.src <> invalid
                p = ownParse(cbStr(o.src))
                id = "mychannel"
                if k > 0 then id = "mychannel" + (k + 1).toStr()
                if p <> invalid and m.chIdx[id] = invalid
                    kk = "hls"
                    if p.web <> invalid then kk = "web"
                    ch = {n: (9999 - k).toStr(), id: id, name: Left(cbStr(o.name), 28), logo: "", k: kk, lock: false, bug: "", bp: "br", call: "MINE", tag: "Your own 24/7 channel (Cable Perks)", g: ["My Channel"], cat: [], kids: false, web: cbStr(p.web), radio: false, live: true}
                    if ch.name = "" then ch.name = "My Channel"
                    ch.idx = m.CH.count()
                    m.chIdx[id] = ch.idx
                    m.CH.push(ch)
                end if
            end if
        end if
    end for
end sub

function perksOwnFeed(c as Object) as Object
    k = 0
    if c.id = "mychannel2" then k = 1
    if c.id = "mychannel3" then k = 2
    if k < m.perksOwn.count()
        p = ownParse(cbStr(m.perksOwn[k].src))
        if p <> invalid and p.hls <> invalid then return {hls: p.hls, fb: [c.name, "Your own 24/7 channel"]}
    end if
    return {hls: [], fb: [c.name, ""]}
end function

' ---------- Donors / Cable Perks panel ----------
sub perksOpen()
    modalCustom("perks", perksDraw, perksKey, {sel: 0})
    if m.acct <> invalid and cbNowSec() - cbNum(m.acct.chk) > 60 then acctCheck(false)
end sub

function perksBtns() as Object
    b = ["Done"]
    if perksOn()
        b.push("My Channels (9999" + Chr(8211) + "9997)")
        if m.perksCfg <> invalid and m.perksCfg.polls.count() > 0 then b.push("Vote: " + cbStr(m.perksCfg.polls[0].q))
        if perksCodeOn()
            b.push("Enter another code")
            b.push("Remove code from this Roku")
        else
            b.push("Enter a code")
        end if
    else
        b.push("Get Cable+ (card checkout on your phone)")
        b.push("Enter a code")
        b.push("How to get a code")
    end if
    if m.acct = invalid
        b.push("Sign in to your Cable account")
    else
        b.push("Account: " + Left(acctName(), 26))
    end if
    return b
end function

function perksFeatures() as Object
    return [["palette", "Member themes", "Liquid Glass, iRed XR, Cableflix, Cable-ubi, Home for the Holidays, Cable City VI, CableStation 2, Cable Boy COLOR and Cable and the Sorcerer's Theme"], ["tv", "6 at once", "Multiview with six pictures"], ["rewind", "Start Over", "Restart a show that's already on"], ["nerd", "Cable Geeks", "Stats for nerds: source, resolution, bitrate, buffer, dropped frames, plus Report problem"], ["popcorn", "Members-Only Movie Night", "Channel 398: movie premieres just for members, with a countdown before each one"], ["gift", "Cable Wrapped", "Your own recap: top channels, shows, hours watched, longest binge (fills in as you watch)"], ["party", "Watch Party", "Start a party with a share code: synced channel, live chat and reactions (friends join free)"], ["rewind", "Catch Up TV", "Replay anything from the last 24 hours on Cable-programmed channels"], ["pause", "Pause & Rewind Live", "Pause, back 30 s, forward 30 s and Back to Live on Cable-programmed channels"], ["star2", "Channel types", "Show only Cable-programmed channels or only live channels in the guide"], ["star2", "3 of your own 24/7 channels", "Channels 9999, 9998 and 9997 play your stream"]]
end function

sub perksDraw(md as Object)
    g = md.body
    mkSurf(g, "panel", 370, 55, 1180, 970)
    mkLbl(g, "Donors", 410, 88, 800, 48, "h", 700, 38, tc("txt"))
    mkLbl(g, "Thank you to everyone keeping Cable on the air.", 410, 140, 900, 30, "b", 400, 22, tc("txt2"))
    bl = perksBtns()
    f = (md.sel = 0)
    if f then mkSurf(g, "btnPriF", 1400, 86, 116, 64) else mkSurf(g, "btn", 1400, 86, 116, 64)
    dc = tc("btn")
    if f then dc = tc("btnPri")
    mkLbl(g, "Done", 1400, 86, 116, 64, "b", 600, 22, dc, "center", "center")
    ' donors
    mkSurf(g, "card", 410, 214, 497, 800)
    dn = []
    if m.perksCfg <> invalid
        for each d in m.perksCfg.donors
            if d.name <> invalid
                dn.push(cbStr(d.name))
            else if d.x <> invalid
                dn.push(cbStr(d.x))
            end if
        end for
    end if
    for i = 0 to dn.count() - 1
        if i >= 12 then exit for
        x = 433 + (i mod 2) * 232
        y = 237 + Int(i / 2) * 70
        mkSurf(g, "chip", x, y, 219, 56)
        mkLbl(g, dn[i], x + 18, y, 200, 56, "b", 700, 22, tc("txt"), "left", "center")
    end for
    ' status + actions
    by = 237 + Int((dn.count() + 1) / 2) * 70 + 20
    if by < 560 then by = 560
    mkLbl(g, perksLabel(), 433, by, 460, 30, "b", 800, 22, tc("accent"))
    by = by + 44
    for i = 1 to bl.count() - 1
        foc = (md.sel = i)
        nm = "li"
        col = tc("li")
        if foc
            nm = "liF"
            col = tc("liF")
        end if
        mkSurf(g, nm, 433, by, 452, 58)
        mkLbl(g, bl[i], 453, by, 420, 58, "b", 600, 19, col, "left", "center")
        by = by + 66
    end for
    ' program
    ' 5.0.1: the Prism Cable+ logo (CABLE + the gradient plus tile) instead of typed text
    mkPoster(g, "pkg:/images/logo/cableplus-prism.png", 938, 206, 268, 44)
    price = "$8"
    if m.perksCfg <> invalid and m.perksCfg.price <> invalid then price = cbStr(m.perksCfg.price)
    pl = "$8 for 31 days " + Chr(183) + " $20 for 3 months " + Chr(183) + " " + perksYearTxt(true)
    pw = textW(pl, "b", 700, 21) + 34
    mkSurf(g, "pill", 938, 258, pw, 44)
    mkLbl(g, pl, 938, 258, pw, 44, "b", 700, 21, tc("txt"), "center", "center")
    fs = perksFeatures()
    cy = [322, 322]
    for i = 0 to fs.count() - 1
        col = i mod 2
        x = 938 + col * 297
        y = cy[col]
        if y < 1000
            mkEmoji(g, fs[i][0], x, y + 2, 26)
            mkPara(g, fs[i][1], x + 41, y, 245, 60, "b", 600, 21, tc("txt"), 2)
            tl = mkPara(g, fs[i][2], x + 41, y + 26, 245, 0, "b", 400, 17, tc("txt2"), 5)
            cy[col] = y + 26 + tl.boundingRect().height + 18
            if textW(fs[i][1], "b", 600, 21) > 245 then cy[col] = cy[col] + 26
        end if
    end for
end sub

function perksKey(md as Object, k as String) as Boolean
    bl = perksBtns()
    if k = "up" or k = "left"
        if md.sel > 0 then md.sel = md.sel - 1
    else if k = "down" or k = "right"
        if md.sel < bl.count() - 1 then md.sel = md.sel + 1
    else if k = "ok"
        b = bl[md.sel]
        if b = "Done"
            modalDone(0, invalid)
        else if b = "Enter a code" or b = "Enter another code"
            modalKbd("Cable Perks code", "Type your code exactly as you got it. Dashes and spaces don" + Chr(8217) + "t matter.", "", "perksCode", {max: 30})
        else if Left(b, 11) = "My Channels"
            ownMenu()
        else if Left(b, 5) = "Vote:"
            pollOpen()
        else if Left(b, 7) = "Get Cab"
            acctJoinOpen()
        else if Left(b, 7) = "Sign in" or Left(b, 8) = "Account:"
            acctMenu()
        else if Left(b, 6) = "Remove"
            modalChoose("Remove your code?", "Cable Perks features lock again on this Roku. You can enter the code again later.", ["Cancel", "Remove"], "perksClear")
        else if Left(b, 3) = "How"
            how = "Cash App $cableOfficial or Venmo @OfficialCable"
            if m.perksCfg <> invalid then how = "Cash App " + cbStr(m.perksCfg.cashtag) + " or Venmo " + cbStr(m.perksCfg.venmo)
            modalInfo("How to get a code", "1. Donate $8 (31 days), $20 (3 months) or $55 (a year) with " + how + "." + Chr(10) + "2. Send your receipt to OfficialCable@protonmail.com (or DM @OfficialCable)." + Chr(10) + "3. You get a code back. Enter it here to unlock everything for your plan (31 days, 3 months or a year) on this Roku.")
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

function perksPrice() as String
    if m.perksCfg <> invalid and m.perksCfg.price <> invalid then return cbStr(m.perksCfg.price)
    return "$8"
end function

sub ownMenu()
    l = []
    for k = 0 to 2
        nm = "Empty " + Chr(8211) + " set it up"
        if k < m.perksOwn.count() and type(m.perksOwn[k]) = "roAssociativeArray" and m.perksOwn[k].src <> invalid then nm = cbStr(m.perksOwn[k].name)
        l.push({l: (9999 - k).toStr() + " " + Chr(183) + " " + nm, slot: k})
    end for
    modalList("My Channels", "Up to three 24/7 channels of your own, on 9999, 9998 and 9997. Roku plays .m3u8 streams; playlists play in the web app.", l, "ownSlot", 0)
end sub

sub pollOpen()
    p = m.perksCfg.polls[0]
    l = []
    mine = m.perksVotes[cbStr(p.id)]
    for i = 0 to p.opts.count() - 1
        l.push({l: cbStr(p.opts[i]), on: (mine <> invalid and cbNum(mine) = i), i: i})
    end for
    modalList(cbStr(p.q), "Members vote on what Cable adds next.", l, "poll")
end sub

sub perksModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "perksCode" and choice = 0
        perksEnter(cbStr(value))
    else if action = "adCode" and choice = 0
        adEnter(cbStr(value))
    else if action = "perksClear" and choice = 1
        perksClear()
        md = modalTop()
        if md <> invalid and md.action = "perks" then modalDraw(md)
    else if action = "ownSlot" and choice >= 0
        m.ownSlot = value.slot
        cur = ""
        if m.ownSlot < m.perksOwn.count() and type(m.perksOwn[m.ownSlot]) = "roAssociativeArray" then cur = cbStr(m.perksOwn[m.ownSlot].src)
        modalKbd("My Channel " + (m.ownSlot + 1).toStr() + " " + Chr(183) + " stream link", "Type an https .m3u8 stream link (or a playlist link for the web app). Leave empty to remove.", cur, "ownSrc", {sym: true, lower: true, max: 200})
    else if action = "ownSrc" and choice = 0
        v = cbStr(value).Trim()
        while m.perksOwn.count() <= m.ownSlot
            m.perksOwn.push({})
        end while
        if v = ""
            m.perksOwn[m.ownSlot] = {}
            cbRegPut("cable3", "own", m.perksOwn)
            toast("Channel " + (9999 - m.ownSlot).toStr() + " removed")
            return
        end if
        if ownParse(v) = invalid
            modalInfo("My Channel", "That link isn" + Chr(8217) + "t a stream Cable can play. Use an https link that ends in .m3u8.")
            return
        end if
        m.ownSrc = v
        modalKbd("Name your channel", "", "My Channel", "ownName", {max: 28})
    else if action = "ownName" and choice = 0
        nm = cbStr(value).Trim()
        if nm = "" then nm = "My Channel"
        m.perksOwn[m.ownSlot] = {name: nm, src: m.ownSrc}
        cbRegPut("cable3", "own", m.perksOwn)
        perksAddOwn()
        toast("Saved. Channel " + (9999 - m.ownSlot).toStr() + " is loading" + Chr(8230), 2500)
    else if action = "poll" and choice >= 0
        m.perksVotes[cbStr(m.perksCfg.polls[0].id)] = value.i
        cbRegPut("cable3", "votes", m.perksVotes)
        toast("Thanks for voting!")
    else if action = "theme" or action = "cust" or action = "custPick"
        themeModalDone(action, choice, value)
    end if
end sub

' ---------- Cable Era themes (themes.js picker) ----------
function themeCurId() as String
    if m.T <> invalid and m.T.pick <> invalid then return m.T.pick
    return m.T.id
end function

sub themePicker()
    sel = 0
    for i = 0 to m.themeOrder.count() - 1
        if m.themeOrder[i] = themeCurId() then sel = i
    end for
    modalCustom("theme", themeDraw, themeKey, {sel: sel + 1, top: 0})
end sub

sub themeDraw(md as Object)
    g = md.body
    mkSurf(g, "panel", 152, 44, 1614, 992)
    mkLbl(g, "Cable Era Themes", 186, 72, 900, 44, "h", 700, 34, tc("txt"))
    mkLbl(g, m.themeOrder.count().toStr() + " styles. Themes marked Perks unlock with Cable Perks.", 186, 118, 1200, 28, "b", 400, 20, tc("txt2"))
    f = (md.sel = 0)
    if f then mkSurf(g, "btnF", 1640, 74, 96, 52) else mkSurf(g, "btn", 1640, 74, 96, 52)
    dc = tc("btn")
    if f then dc = tc("focus")
    mkLbl(g, "Done", 1640, 74, 96, 52, "b", 600, 20, dc, "center", "center")
    r = Int((md.sel - 1) / 4)
    if md.sel = 0 then r = 0
    if r < md.top then md.top = r
    if r > md.top + 1 then md.top = r - 1
    for i = md.top * 4 to md.top * 4 + 11
        if i >= m.themeOrder.count() then exit for
        t = m.themes[m.themeOrder[i]]
        x = 182 + (i mod 4) * 392
        y = 166 + (Int(i / 4) - md.top) * 290
        foc = (md.sel = i + 1)
        if foc then mkSurf(g, "focus", x, y, 372, 272) else mkSurf(g, "card", x, y, 372, 272)
        themePreview(g, t, x + 14, y + 14, 344, 104)
        nc = tc("txt")
        if foc then nc = tc("focus")
        mkLbl(g, t.label, x + 16, y + 128, 240, 30, "b", 700, 21, nc)
        era = UCase(cbStr(t.era))
        if t.member = 1 and not perksOn() then era = "PERKS"
        ew = textW(era, "b", 700, 13) + 18
        mkSurf(g, "pill", x + 356 - ew, y + 132, ew, 24)
        mkLbl(g, era, x + 356 - ew, y + 132, ew, 24, "b", 700, 13, tc("pill"), "center", "center")
        dcol = tc("txt2")
        if foc then dcol = tc("focus")
        mkPara(g, cbStr(t.desc), x + 16, y + 166, 340, 96, "b", 400, 16, dcol, 4)
        if t.id = themeCurId() then mkLbl(g, Chr(10003) + " ON", x + 300, y + 22, 50, 24, "b", 800, 15, "0x3DDC97FF", "right")
    end for
end sub

' mini "CABLE GUIDE" mock in a theme's own surfaces and colors
sub themePreview(g as Object, t as Object, x as Double, y as Double, w as Double, h as Double)
    mkRect(g, x, y, w, h, cbCol(cbStr(t.color)))
    if t.id = "custom"
        c = custGet()
        mkRect(g, x, y, w, h, cbCol(c.bg))
        mkLbl(g, "MAKE YOUR OWN", x + 12, y + 8, w, 20, "b", 800, 13, cbCol(c.ac))
        mkShape(g, "r6", x + 12, y + 40, 150, 24, cbCol(cbMix(c.bg, c.tx, 0.12)))
        mkShape(g, "r6", x + 170, y + 40, 160, 24, cbCol(c.ac))
        mkLbl(g, "Your colors, your font", x + 12, y + 72, w, 22, "b", 600, 14, cbCol(c.tx))
        return
    end if
    if cbTrue(t.gen)
        ' 5.0.3: Prism and Cable Porcelain are generated looks: a mini Prism rail in their own palette
        P = m.p5th[t.id]
        if P = invalid then P = m.p5th["prism"]
        mkRect(g, x, y, w, h, P.bg)
        mkLbl(g, "CABLE", x + 12, y + 8, 200, 20, "b", 800, 13, P.tx)
        mkLbl(g, Chr(9679) + " LIVE", x + w - 130, y + 8, 118, 20, "b", 800, 12, P.live, "right")
        for i = 0 to 3
            cx = x + 12 + i * 82
            if i = 0
                mkShape(g, "r6", cx - 3, y + 35, 78, 62, P.ring)
            end if
            mkShape(g, "r6", cx, y + 38, 72, 56, P.card2)
        end for
        mkShape(g, "r6", x + 12, y + 98, 120, 4, P.ac)
        return
    end if
    tc0 = t.c
    mkLbl(g, "CABLE GUIDE", x + 10, y + 6, 200, 20, "b", 800, 12, tc0.txt)
    mkLbl(g, Chr(9679) + " LIVE 8:00P", x + w - 130, y + 6, 120, 20, "b", 800, 12, tc0.accent, "right")
    rows = [["271", "Cinevault '80s", "Back to the Future"], ["900", "Vevo Pop", "Top Hits Live"]]
    for r = 0 to 1
        yy = y + 32 + r * 34
        p1 = g.createChild("Poster")
        p1.uri = "pkg:/images/np/" + t.id + "_cell.9.png"
        p1.translation = [x + 8, yy]
        p1.width = 44
        p1.height = 28
        mkLbl(g, rows[r][0], x + 8, yy, 44, 28, "b", 700, 11, tc0.num, "center", "center")
        p2 = g.createChild("Poster")
        if r = 0 then p2.uri = "pkg:/images/np/" + t.id + "_focus.9.png" else p2.uri = "pkg:/images/np/" + t.id + "_cell.9.png"
        p2.translation = [x + 56, yy]
        p2.width = 136
        p2.height = 28
        cc = tc0.cell
        if r = 0 then cc = tc0.focus
        mkLbl(g, rows[r][1], x + 62, yy, 128, 28, "b", 700, 11, cc, "left", "center")
        p3 = g.createChild("Poster")
        p3.uri = "pkg:/images/np/" + t.id + "_cell.9.png"
        p3.translation = [x + 196, yy]
        p3.width = 140
        p3.height = 28
        mkLbl(g, rows[r][2], x + 202, yy, 132, 28, "b", 600, 11, tc0.cell, "left", "center")
    end for
end sub

function themeKey(md as Object, k as String) as Boolean
    n = m.themeOrder.count()
    if k = "right"
        if md.sel < n then md.sel = md.sel + 1
    else if k = "left"
        if md.sel > 0 then md.sel = md.sel - 1
    else if k = "down"
        if md.sel = 0
            md.sel = 1
        else if md.sel + 4 <= n
            md.sel = md.sel + 4
        end if
    else if k = "up"
        if md.sel <= 4 then md.sel = 0 else md.sel = md.sel - 4
    else if k = "ok"
        if md.sel = 0
            modalDone(-1, invalid)
            return true
        end if
        id = m.themeOrder[md.sel - 1]
        t = m.themes[id]
        if t.member = 1 and not perksOn()
            perksNag("Member themes")
            return true
        end if
        if id = "custom"
            custEditor()
            return true
        end if
        modalDone(0, id)
        return true
    else if k = "back"
        return false
    else
        return true
    end if
    modalDraw(md)
    return true
end function

sub themeApply(id as String)
    m.pset.th5 = id
    pdSave()
    themeSet(id)
    restyle()
    toast("Theme: " + m.T.label)
end sub

' ---------- Make Your Own (themes.js custom) ----------
function custPal(k as String) as Object
    if k = "bg" then return ["#0b1a3a", "#050505", "#1a1d29", "#2a190e", "#14603a", "#3a0b2e", "#202a44", "#f2efe6", "#0e2f44", "#3b1010"]
    if k = "ac" then return ["#f5b841", "#e8173f", "#3ddc97", "#7cc4ff", "#a66bff", "#ff7ac6", "#ff8a3d", "#00e5ff", "#ffffff", "#c98a00"]
    return ["#f3f5fa", "#ffffff", "#e8e2d0", "#c9f2ff", "#111111", "#2a2a2a"]
end function

function custFonts() as Object
    return ["Clean (Roboto)", "Classic (Serif)", "Rounded (Nunito)", "Typewriter (Mono)", "Bold (Roboto)", "Friendly (Nunito)"]
end function

sub custEditor()
    c = custGet()
    modalCustom("cust", custDraw, custKey, {c: c, r: 0, col: 0})
end sub

sub custDraw(md as Object)
    g = md.body
    c = md.c
    mkSurf(g, "panel", 360, 80, 1200, 920)
    mkLbl(g, "Make Your Own Theme", 400, 110, 900, 44, "h", 700, 34, tc("txt"))
    mkLbl(g, "Pick a background, an accent, a text color and a font.", 400, 160, 1000, 28, "b", 400, 20, tc("txt2"))
    mkRect(g, 1160, 110, 360, 200, cbCol(c.bg))
    mkLbl(g, "Preview", 1180, 124, 300, 30, "b", 800, 24, cbCol(c.tx))
    mkShape(g, "r12", 1180, 170, 150, 44, cbCol(cbMix(c.bg, c.tx, 0.12)))
    mkShape(g, "r12", 1340, 170, 160, 44, cbCol(c.ac))
    mkLbl(g, "Watch now", 1340, 170, 160, 44, "b", 700, 18, cbCol(c.bg), "center", "center")
    labs = ["Background", "Accent", "Text"]
    keys = ["bg", "ac", "tx"]
    for r = 0 to 2
        y = 330 + r * 130
        mkLbl(g, labs[r], 400, y, 400, 30, "b", 700, 22, tc("txt"))
        pal = custPal(keys[r])
        for i = 0 to pal.count() - 1
            x = 400 + i * 76
            f = (md.r = r and md.col = i)
            if f or c[keys[r]] = pal[i] then mkSurf(g, "focus", x, y + 40, 60, 60)
            mkShape(g, "r12", x + 3, y + 43, 54, 54, cbCol(pal[i]))
        end for
    end for
    mkLbl(g, "Font", 400, 720, 400, 30, "b", 700, 22, tc("txt"))
    fx = 400
    fl = custFonts()
    for i = 0 to fl.count() - 1
        f = (md.r = 3 and md.col = i)
        on = (Int(cbNum(c.font)) = i)
        w = textW(fl[i], "b", 600, 17) + 30
        nm = "chip"
        col = tc("chip")
        if on
            nm = "chipOn"
            col = tc("chipOn")
        end if
        if f
            nm = "btnF"
            col = tc("focus")
        end if
        if fx + w > 1530
            fx = 400
        end if
        mkSurf(g, nm, fx, 760, w, 46)
        mkLbl(g, fl[i], fx, 760, w, 46, "b", 600, 17, col, "center", "center")
        fx = fx + w + 10
    end for
    bx = 400
    bl = ["Save", "Cancel"]
    for i = 0 to 1
        b = mkBtn(g, bl[i], bx, 880, 64, md.r = 4 and md.col = i, i = 0)
        bx = bx + b.w + 14
    end for
end sub

function custKey(md as Object, k as String) as Boolean
    keys = ["bg", "ac", "tx"]
    cnt = [10, 10, 6, 6, 2]
    if k = "up" and md.r > 0
        md.r = md.r - 1
    else if k = "down" and md.r < 4
        md.r = md.r + 1
    else if k = "left" and md.col > 0
        md.col = md.col - 1
    else if k = "right" and md.col < cnt[md.r] - 1
        md.col = md.col + 1
    else if k = "ok"
        if md.r <= 2
            md.c[keys[md.r]] = custPal(keys[md.r])[md.col]
        else if md.r = 3
            md.c.font = md.col
        else if md.col = 0
            md.c.set = true
            m.pd.cust = md.c
            modalPop()
            modalCloseAll()
            themeApply("custom")
            return true
        else
            modalDone(-1, invalid)
            return true
        end if
    else if k = "back"
        return false
    else
        return true
    end if
    if md.col >= cnt[md.r] then md.col = cnt[md.r] - 1
    modalDraw(md)
    return true
end function

sub themeModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "theme" and choice = 0
        modalCloseAll()
        themeApply(cbStr(value))
    end if
end sub

' ---------- Cable After Dark (ch 900): $3 / 31-day add-on, anyone can buy (perks.js adUnlock) ----------
function adOn() as Boolean
    ad = cbRegGet("cable3", "ad")
    if type(ad) <> "roAssociativeArray" or ad.h = invalid then return false
    return cbNum(ad.until) > cbNowSec()
end function

sub adAsk()
    pk = "Cash App $cableOfficial or Venmo @OfficialCable"
    if m.perksCfg <> invalid
        pk = "Cash App " + cbStr(m.perksCfg.cashtag)
        if cbStr(m.perksCfg.venmo) <> "" then pk = pk + " or Venmo " + cbStr(m.perksCfg.venmo)
    end if
    modalKbd("Cable After Dark " + Chr(183) + " 18+", "A $3 add-on for 31 days, no Perks needed. Send $3 to " + pk + " with the note After Dark, then type the AD- code you get.", "", "adCode", {max: 30})
end sub

sub adEnter(code as String)
    if cbNormCode(code) = ""
        modalInfo("Cable After Dark", "Type your code first.")
        return
    end if
    if m.perksCfg = invalid
        m.adPending = code
        toast("Checking your code" + Chr(8230))
        fetchJson(m.perksUrl, "perks", "onPerksCfg")
        return
    end if
    h = cbPerksHash(code)
    if cbInList(m.perksCfg.revoked, h)
        modalInfo("Cable After Dark", "That code has been turned off.")
        return
    end if
    adLife = cbInList(m.perksCfg.forever_ad, h)
    if not adLife and not cbInList(m.perksCfg.codes_ad, h)
        modalInfo("Cable After Dark", "That isn" + Chr(8217) + "t a Cable After Dark code. Check it and try again.")
        return
    end if
    now = cbNowSec()
    keep = now + 31 * 86400
    if adLife then keep = 4000000000
    old = cbRegGet("cable3", "ad")
    if type(old) = "roAssociativeArray" and cbStr(old.h) = h and cbNum(old.until) > now then keep = cbNum(old.until)
    cbRegPut("cable3", "ad", {h: h, until: keep, at: now})
    toast(Chr(10004) + " Cable After Dark unlocked for 31 days", 3500)
    if m.pcPend <> invalid
        if parentalOk(m.pcPend, "tune", m.pcPend.id) then tune(m.pcPend)
    end if
end sub

' 2027-01-01 (Chase): card sale on the yearly plan from perks.json card.promo (plan "y", price, was, label, ends_ts unix).
' Shown only until ends_ts on the Roku clock, so it reverts by itself like the web. Otherwise the regular "$55 for a year".
function perksSaleY() as Dynamic
    c = m.perksCfg
    if c = invalid or c.card = invalid or c.card.promo = invalid then return invalid
    p = c.card.promo
    if cbStr(p.plan) <> "y" or p.ends_ts = invalid or p.price = invalid then return invalid
    dt = CreateObject("roDateTime")
    if dt.AsSeconds() >= Int(p.ends_ts) then return invalid
    return p
end function

function perksYearTxt(short = false as Boolean) as String
    p = perksSaleY()
    if p = invalid then return "$55 for a year"
    if short then return cbStr(p.price) + " for a year (sale, was " + cbStr(p.was) + ")"
    return cbStr(p.price) + " for a year (" + cbStr(p.label) + ", was " + cbStr(p.was) + ", " + cbStr(p.ends_txt) + ")"
end function
