' Cable 5.0.3 theme tests (tools/test_themes.sh): every Roku theme sets a complete Prism-screen palette (m.P) with valid
' colours and art, the picker id round-trips, the logo never changes, Make Your Own / Wizarding Week follow user colours.
' Prints "URI <pkg path>" for every art file so the shell script can check each one is in the package.
sub main()
    m.fails = 0
    m.checks = 0
    m.pset = {th5: "prism", wizh: "g"}
    m.pd = {cust: {}}
    m.pf = invalid
    m.devset = {logo: "rust"}
    uiInit()
    ids = []
    for each k in m.themeOrder
        ids.push(k)
    end for
    ids.push("")
    ids.push("no-such-theme")
    want = ["bg", "card", "card2", "tx", "mut", "faint", "meta", "ac", "on", "live", "ring", "priB", "ringB", "cornB", "scrC", "nB", "cardB", "liveTx", "acTx"]
    uris = ["pri", "prif", "ringU", "cornU", "scrH", "scrB", "cardP", "cardW"]
    for each id in ids
        themeSet(id)
        P = m.P
        ok(P <> invalid, id + ": m.P set")
        for each k in want
            ok(isCol(P[k]), id + ": P." + k + " is a colour (" + cbStr(P[k]) + ")")
        end for
        for each k in uris
            ok(Left(cbStr(P[k]), 15) = "pkg:/images/p5/", id + ": P." + k)
            print "URI " + cbStr(P[k])
        end for
        for i = 1 to 10
            print "URI " + P.nU + i.toStr() + ".png"
        end for
        if P.badge <> "" then print "URI " + P.badge
        if P.onair <> "" then print "URI " + P.onair
        print "URI " + Mid(P.f700, 1)
        print "URI " + Mid(P.f600, 1)
        ok(logoUri() = "pkg:/images/logo/cable-logo-prism.png", id + ": logo is the Prism logo")
        exp = id
        if id = "" or id = "no-such-theme" then exp = "prism"
        ok(themeCurId() = exp, id + ": picker id " + themeCurId() + " = " + exp)
        ' the 4.3 screens: tc() answers for every key they use
        for each k in ["bg", "txt", "txt2", "accent", "focus", "now", "prog"]
            ok(isCol(tc(k)), id + ": tc(" + k + ")")
        end for
        if exp = "prism"
            ok(P.art = "prism" and P.pri = "pkg:/images/p5/btn_pri.png" and P.ac = "0xFF2E7EFF", "prism keeps its own art + magenta")
        else if exp = "custom" or exp = "wizarding"
            ok(P.art = "u", exp + ": tinted pills")
        else
            ok(P.art = "t" and P.pri = "pkg:/images/p5/t/" + exp + "_pri.png", exp + ": its own button gradient")
            ok(P.ac <> "0xFF2E7EFF" or exp = "prism", exp + ": not the Prism magenta")
        end if
    end for
    ' Porcelain is the web's "modern" palette (navy), not Prism
    themeSet("modern")
    ok(m.P.bg = "0x050A1FFF" and m.T.id = "porcelain" and m.T.fb = "nunito", "modern = Cable Porcelain")
    ' a member theme keeps the Roku 4.3 gating data
    ok(m.themes["cableflix"].member = 1 and m.themes["rust"].member = 0 and m.themes["prism"].member = 0 and m.themes["custom"].member = 1, "member flags")
    ' Make Your Own: a light page with a white accent -> dark text on the accent pill, page-coloured scrims
    m.pd.cust = {set: true, bg: "#f2efe6", ac: "#ffffff", tx: "#111111", font: 2}
    themeSet("custom")
    ok(m.P.bg = "0xF2EFE6FF" and m.P.tx = "0x111111FF", "custom palette from the user colours")
    ok(m.P.on = "0x111318FF" and m.P.acTx = "0x111318FF", "custom: dark text on a white accent (light page)")
    ok(m.P.priB = "0xFFFFFFFF" and m.P.pri = "pkg:/images/p5/w_pill.png", "custom: white pill tinted with the accent")
    ok(m.P.scrC = m.P.bg, "custom: scrims in the page colour")
    m.pd.cust = {set: true, bg: "#0b1a3a", ac: "#e8173f", tx: "#f3f5fa", font: 0}
    themeSet("custom")
    ok(m.P.on = "0xFFFFFFFF" and m.P.ac = "0xE8173FFF", "custom: white text on a red accent")
    ' a light accent on a dark page: the page colour on the pill (like the web's retro looks)
    themeSet("retro90s")
    ok(m.P.acTx = m.P.bg, "retro90s: navy text on the yellow accent")
    ' Wizarding Week: the profile's house colour
    m.pset.wizh = "s"
    themeSet("wizarding")
    ok(m.P.ac = m.T.c.accent and m.P.ac = "0x76DCA6FF", "wizarding: Slytherin accent " + m.P.ac)
    ' square-cornered themes skip the corner mask
    themeSet("cableflix")
    ok(m.P.corn = false, "cableflix: square cards")
    themeSet("prism")
    ok(m.P.corn = true, "prism: rounded cards")
    ' the cards fall back to Prism when the app has published nothing
    m.global = invalid
    th = p5ItemTheme()
    ok(th.ringU = "pkg:/images/p5/ring.9.png" and th.tx = "0xF7F5FAFF", "P5Item default = Prism")
    m.global = {p5th: m.P, hasField: function(f) : return f = "p5th" : end function}
    ok(p5Dim("0x202020FF", false) = "0x181818FF" and p5Dim("0x202020FF", true) = "0x202020FF", "p5Dim")
    print "theme tests: "; m.checks; " checks, "; m.fails; " failed"
    if m.fails > 0 then print "THEME TESTS FAILED"
end sub

function isCol(v as Dynamic) as Boolean
    s = cbStr(v)
    if Len(s) <> 10 or Left(s, 2) <> "0x" then return false
    h = "0123456789ABCDEF"
    for i = 3 to 10
        if Instr(1, h, Mid(s, i, 1)) = 0 then return false
    end for
    return true
end function

sub ok(c as Boolean, msg as String)
    m.checks = m.checks + 1
    if not c
        m.fails = m.fails + 1
        print "FAIL: " + msg
    end if
end sub
