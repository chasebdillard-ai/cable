' Cable Roku 3.0 drawing kit. Every screen is built in code from these helpers so sizes and positions can be
' copied straight from the web app at 1920x1080. Surfaces (cards, pills, focus rings with their glow) are 9-patch
' PNGs captured from the web app itself for each theme (tools/make_assets3.py); text colors and fonts come from
' the same theme captures (data/themes.json).

sub uiInit()
    m.fontCache = {}
    j = ParseJson(ReadAsciiFile("pkg:/data/themes.json"))
    m.themes = j.t
    m.themeOrder = j.order
    m.p5th = ParseJson(ReadAsciiFile("pkg:/data/p5themes.json")).t
    m.fontW = {nunito: [400, 600, 700, 800, 900], inter: [400, 600, 700], sora: [700, 800], roboto: [400, 500, 700, 900], serif: [400, 700], lato: [300, 700], mono: [400, 700], sym: [400, 700], cinzel: [700]}
end sub

' apply a theme by id (custom = user colors on generic shapes)
' 5.0.3: the pick is saved per profile in pset.th5 (new key: the 4.x pick in pset.theme is NOT carried over, so everyone
' opens to Prism on the first 5.x launch). "prism" (or nothing) = the Prism default, "modern" = Cable Porcelain, the rest
' are the 4.3 Cable Era looks. Every theme also re-skins the 5.0 Prism screens (p5ThemeSet -> m.P, m.global.p5th).
sub themeSet(id as String)
    if id = "" or id = "prism"
        themePrism()
    else if id = "wizarding"
        themeWizard(true)
    else if id = "modern"
        themePorcelain()
    else
        t = m.themes[id]
        if t = invalid or cbTrue(t.gen)
            themePrism()
        else
            m.T = t
            m.T.gen = false
            if t.id = "custom"
                c = custGet()
                if cbTrue(c.set) then themeCustomize(c)
            end if
        end if
    end if
    p5ThemeSet()
end sub

' ---------- Wizarding Week (4.2.0 rebuild, 2026-12-26, like the web's wiz/) ----------
' Until 2027-01-02 23:59 EST (1798952340 UTC seconds) the default look is a moody wizarding night: near-black slate,
' smoked surfaces, parchment type, Cinzel titles, the wizarding Cable logo, and the profile's house colour on focus,
' progress and the live line (Settings > Wizarding Week: House, or the Sorting after the intro). Built on the generated
' "Make Your Own" shapes (genSurf), so no extra 9-patches. After the end date the default is the normal Marble look again by itself,
' and Cable+ members can keep it as the "Wizarding Week" theme (data/themes.json "wizarding", 4.2.0 rebuild 2026-12-26).
function wizOn() as Boolean
    d = CreateObject("roDateTime")
    return d.AsSeconds() < 1798952340
end function

function wizHouse(k as String) as Object
    if k = "g" then return {n: "Gryffindor", hc: "#c82c38", hcl: "#ff8c84"}
    if k = "s" then return {n: "Slytherin", hc: "#1d7a4c", hcl: "#76dca6"}
    if k = "r" then return {n: "Ravenclaw", hc: "#3e6cd6", hcl: "#94b6ff"}
    if k = "h" then return {n: "Hufflepuff", hc: "#9a7108", hcl: "#fad470"}
    return {n: "", hc: "#8a6a2e", hcl: "#ecd098"}
end function

function wizHouseLabel() as String
    hs = wizHouse(cbStr(m.pset.wizh))
    if hs.n = "" then return "Not sorted yet"
    return hs.n
end function

sub themeWizard(picked = false as Boolean)
    T = {}
    for each k in m.themes["custom"]
        T[k] = m.themes["custom"][k]
    end for
    hk = ""
    if m.pset <> invalid then hk = cbStr(m.pset.wizh)
    hs = wizHouse(hk)
    cv = {bg: cbCol("#0a0b10"), s1: cbCol("#14161d"), s2: cbCol("#1b1e27"), s3: cbCol("#252a35"), tx: cbCol("#f1ebdf"), tx2: cbCol("#c9c1b1"), tx3: cbCol("#a29a8b"), ac: cbCol(hs.hc), light: false}
    cv.foc = cbCol(cbMix(hs.hcl, "#ffffff", 0.35))
    T.cv = cv
    T.gen = true
    T.id = "wizard"
    if picked
        T.label = "Wizarding Week"
        T.era = "2026 " + Chr(183) + " Wizarding"
        T.member = 1
        T.pick = "wizarding"
    else
        T.label = "Wizarding Week (Cable default)"
        T.era = "2026 " + Chr(183) + " until Jan 2"
        T.member = 0
        T.pick = "modern"
    end if
    T.logo = "wiz"
    T.fb = "inter"
    T.fh = "cinzel"
    hl = cbCol(hs.hcl)
    ft = "0x0A0C12FF"
    T.c = {bg: cv.bg, txt: cv.tx, txt2: cv.tx2, mut: cv.tx3, nav: cv.tx2, navOn: cv.tx, clock: cv.tx2, num: cv.tx2, numCur: hl, prog: hl, progF: cv.ac, cell: cv.tx, focus: ft, chip: cv.tx2, chipOn: cv.tx, btn: cv.tx, btnPri: "0xFFFFFFFF", od: cv.tx, odSel: ft, accent: hl, crumb: cv.tx2, li: cv.tx, liF: ft, liV: ft, pill: hl, h2: cv.tx, ct: cv.tx, cs: cv.tx3, next: cv.tx3, nextB: cv.tx2, heroSub: cv.tx2, heroTitle: cv.tx, now: hl, now2: hl, gold: cbCol("#e2b662"), ink: "0xFFFFFFFF", ink2: cv.tx2}
    m.T = T
end sub

'  ---------- 5.0 Prism (preview/brand/brand.css) ----------
' Built on the generated shapes (genSurf) like Wizarding Week, so every 4.3 screen (Guide, My Stuff, Search, Settings,
' title pages, the player bar, dialogs) takes the Prism colours with no new 9-patches: magenta focus fills, Inter type.
sub themePrism()
    cv = {bg: "0x0B0912FF", s1: "0x110E19FF", s2: "0x17131FFF", s3: "0x201A2BFF", tx: "0xF7F5FAFF", tx2: "0xB4ADC4FF", tx3: "0x8C85A0FF", ac: "0xFF2E7EFF", light: false}
    cv.foc = "0xFF2E7EFF"
    themeGen5("prism", "prism", "Cable Prism", "2027 " + Chr(183) + " Default", cv, "inter", "inter", "0xFF2E7EFF", "0xFF8A3DFF", "0x7B4DFFFF", "0xFF8A3DFF")
end sub

' 5.0.3: Cable Porcelain (the web Prism themes' "modern": deep navy, porcelain type, violet + electric blue), generated
' from data/p5themes.json like Prism so the 4.3 screens and the Prism screens share one palette.
sub themePorcelain()
    p = m.p5th["modern"]
    cv = {bg: p.bg, s1: p.bg2, s2: p.card, s3: p.card2, tx: p.tx, tx2: p.mut, tx3: p.faint, ac: p.ac, light: false}
    cv.foc = p.ring
    themeGen5("porcelain", "modern", "Cable Porcelain", "2026 " + Chr(183) + " Free", cv, "nunito", "nunito", p.ac, p.a2, p.a3, p.a2)
end sub

sub themeGen5(id as String, pick as String, label as String, era as String, cv as Object, fb as String, fh as String, hl as String, progF as String, now2 as String, gold as String)
    T = {}
    for each k in m.themes["custom"]
        T[k] = m.themes["custom"][k]
    end for
    T.cv = cv
    T.gen = true
    T.id = id
    T.label = label
    T.era = era
    T.member = 0
    T.pick = pick
    T.logo = "prism"
    T.fb = fb
    T.fh = fh
    ft = "0xFFFFFFFF"
    T.c = {bg: cv.bg, txt: cv.tx, txt2: cv.tx2, mut: cv.tx3, nav: cv.tx2, navOn: cv.tx, clock: cv.tx2, num: cv.tx2, numCur: hl, prog: hl, progF: progF, cell: cv.tx, focus: ft, chip: cv.tx2, chipOn: "0xFFFFFFFF", btn: cv.tx, btnPri: "0xFFFFFFFF", od: cv.tx, odSel: ft, accent: hl, crumb: cv.tx2, li: cv.tx, liF: ft, liV: ft, pill: hl, h2: cv.tx, ct: cv.tx, cs: cv.tx3, next: cv.tx3, nextB: cv.tx2, heroSub: cv.tx2, heroTitle: cv.tx, now: hl, now2: now2, gold: gold, ink: "0xFFFFFFFF", ink2: cv.tx2}
    m.T = T
end sub

' ---------- 5.0.3: the theme on the Prism screens (Prism.brs, P5Item, the top bar, Up Next) ----------
' m.P = the palette (data/p5themes.json, from the web's build_themes.py) + the art to use: Prism keeps its own
' pre-rendered PNGs; the other themes use white art tinted with blendColor and their own button gradients.
' m.global.p5th carries it to the P5Item cards (their own scope). The CABLE logo never changes.
sub p5ThemeSet()
    k = "prism"
    if m.T <> invalid
        k = cbStr(m.T.id)
        if k = "porcelain" then k = "modern"
        if k = "wizard" then k = "wizarding"
    end if
    P = {}
    if k = "custom"
        P = p5PalCustom()
    else
        src = m.p5th[k]
        if src = invalid
            k = "prism"
            src = m.p5th["prism"]
        end if
        for each f in src
            P[f] = src[f]
        end for
    end if
    if k = "wizarding" and m.T.c <> invalid
        ' the profile's house colour (Settings > Wizarding Week: House), like the 4.3 screens
        P.ac = m.T.c.accent
        P.ring = m.T.cv.foc
        P.art = "u"
    end if
    P.id = k
    P.fb = cbStr(m.T.fb)
    P.fh = cbStr(m.T.fh)
    pi = "pkg:/images/p5/"
    P.wh = "0xFFFFFFFF"
    if P.art = "prism"
        P.pri = pi + "btn_pri.png"
        P.prif = pi + "btn_pri_f.png"
        P.priB = P.wh
        P.ringU = pi + "ring.9.png"
        P.ringB = P.wh
        P.cornU = pi + "corners.9.png"
        P.cornB = P.wh
        P.scrH = pi + "scrim_hero.png"
        P.scrB = pi + "scrim_b.png"
        P.scrC = P.wh
        P.nU = pi + "n"
        P.nB = P.wh
        P.cardP = pi + "card_p.jpg"
        P.cardW = pi + "card_w.jpg"
        P.cardB = P.wh
        P.badge = ""
        P.onair = pi + "onair.png"
    else
        if P.art = "t"
            P.pri = pi + "t/" + k + "_pri.png"
            P.prif = pi + "t/" + k + "_prif.png"
            P.priB = P.wh
        else
            P.pri = pi + "w_pill.png"
            P.prif = pi + "w_pill_f.png"
            P.priB = P.ac
        end if
        P.ringU = pi + "w_ring.9.png"
        P.ringB = P.ring
        P.cornU = pi + "w_corners.9.png"
        P.cornB = P.bg
        P.scrH = pi + "w_scrim_hero.png"
        P.scrB = pi + "w_scrim_b.png"
        P.scrC = P.bg
        P.nU = pi + "w_n"
        P.nB = P.ac
        P.cardP = pi + "w_card_p.jpg"
        P.cardW = pi + "w_card_w.jpg"
        P.cardB = P.card2
        P.badge = pi + "w_badge.9.png"
        P.onair = ""
    end if
    ' text on the LIVE / ON THE AIR badge and on a filled pill: dark on a light colour
    ' (the page colour when it is dark, else near-black)
    dk = P.bg
    if p5Lum(dk) > 0.5 then dk = "0x111318FF"
    P.liveTx = "0xFFFFFFFF"
    if p5Lum(P.live) > 0.6 then P.liveTx = dk
    P.acTx = "0xFFFFFFFF"
    if p5Lum(P.ac) > 0.6 then P.acTx = dk
    ' a tinted pill (Make Your Own, Wizarding Week's house colour) carries the text colour that reads on it
    if P.art = "u" then P.on = P.acTx
    ' square-cornered themes (Cableflix, the retro CRTs, Cyberpunk) skip the rounded-corner mask
    P.corn = (cbNum(P.rad) >= 6)
    P.f700 = fontFile(P.fb, 700)
    P.f600 = fontFile(P.fb, 600)
    m.P = P
    if m.global <> invalid
        if m.global.hasField("p5th") then m.global.p5th = P else m.global.addFields({p5th: P})
    end if
end sub

' Make Your Own on the Prism screens: the same formulas as the web's x/themes.js paintCustom
function p5PalCustom() as Object
    c = custGet()
    bg = cbStr(c.bg)
    tx = cbStr(c.tx)
    ac = cbStr(c.ac)
    if Len(bg) <> 7 then bg = "#0b1a3a"
    if Len(tx) <> 7 then tx = "#f3f5fa"
    if Len(ac) <> 7 then ac = "#f5b841"
    mu = cbMix(tx, bg, 0.3)
    P = {bg: cbCol(bg), bg2: cbCol(cbMix(bg, tx, 0.03)), card: cbCol(cbMix(bg, tx, 0.07)), card2: cbCol(cbMix(bg, tx, 0.12)), tx: cbCol(tx), mut: cbCol(mu), faint: cbCol(cbMix(tx, bg, 0.5)), meta: cbCol(cbMix(tx, mu, 0.5)), ac: cbCol(ac), a2: cbCol(cbMix(ac, "#ffffff", 0.2)), a3: cbCol(cbMix(ac, "#000000", 0.25)), live: cbCol(ac), ring: cbCol(ac), rad: 12, art: "u"}
    P.on = "0xFFFFFFFF"
    if p5Lum(P.ac) > 0.6 then P.on = "0x111318FF"
    return P
end function

' 0..1 brightness of a 0xRRGGBBAA colour
function p5Lum(c as String) as Float
    if Len(c) < 8 then return 0
    r = Val(Mid(c, 3, 2), 16)
    g = Val(Mid(c, 5, 2), 16)
    b = Val(Mid(c, 7, 2), 16)
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255
end function

' ---------- fonts ----------
function fontFile(fam as String, w as Integer) as String
    ws = m.fontW[fam]
    if ws = invalid
        fam = "roboto"
        ws = m.fontW.roboto
    end if
    best = ws[0]
    bd = 9999
    for each x in ws
        d = Abs(x - w)
        if d < bd or (d = bd and x > best) then best = x : bd = d
    end for
    return "pkg:/fonts/" + fam + "-" + best.toStr() + ".ttf"
end function

' role "b" = body font, "h" = display font (titles), "s" = symbols (DejaVu)
function fnt(role as String, w as Integer, size as Integer) as Object
    fam = m.T.fb
    if role = "h" then fam = m.T.fh
    if role = "s" then fam = "sym"
    if role = "n" then fam = "nunito"
    if role = "m" then fam = "mono"
    if m.pset <> invalid and m.pset.ts = "large" then size = Int(size * 1.12 + 0.5)
    f = fontFile(fam, w)
    key = f + "|" + size.toStr()
    n = m.fontCache[key]
    if n = invalid
        n = CreateObject("roSGNode", "Font")
        n.uri = f
        n.size = size
        m.fontCache[key] = n
    end if
    return n
end function

' ---------- colors ----------
function tc(k as String) as String
    if m.pset <> invalid and m.pset.hc = 1
        if k = "txt2" or k = "mut" or k = "cs" or k = "next" or k = "nav" or k = "chip" or k = "crumb" or k = "clock" or k = "num" or k = "heroSub" or k = "nextB" then k = "txt"
    end if
    ' 4.0 Porcelain: progress, the live line and primary buttons take the profile's own accent color (beta.js accent())
    if m.T.id = "modern" and (k = "now" or k = "prog" or k = "numCur") then return pfAccent()
    v = m.T.c[k]
    if v = invalid or v = "" then return "0xF4F6FBFF"
    return v
end function

function isPorc() as Boolean
    return m.T <> invalid and m.T.id = "modern" and not cbTrue(m.T.gen)
end function

' 4.0.3 Marble: text / faint fills / input boxes drawn straight on the page are white on the dark themes and
' charcoal on the white-marble default (beta.css --tx #1b1d21, hairline fills rgba(28,30,34,a))
function onPg() as String
    if isPorc() then return "0x1B1D21FF"
    return "0xFFFFFFFF"
end function

function pgFill(a as Double) as String
    if isPorc() then return cbAlpha("0x1C1E22FF", a)
    return cbAlpha("0xFFFFFFFF", a)
end function

function inBox() as String
    if isPorc() then return "0xECECE8FF"
    return "0x121C48FF"
end function

' the profile's accent (Porcelain); too-dark profile colors fall back to the Porcelain blue
function pfAccent() as String
    if m.pf = invalid then return "0x2C56D0FF"
    if m.accCache <> invalid and m.accCache.id = m.pf.act then return m.accCache.c
    c = "0x2C56D0FF"
    p = pfCur()
    h = cbStr(p.col)
    if Len(h) = 7 and Left(h, 1) = "#"
        lum = Val(Mid(h, 2, 2), 16) * 0.3 + Val(Mid(h, 4, 2), 16) * 0.59 + Val(Mid(h, 6, 2), 16) * 0.11
        ' marble page is white: keep the profile color only when it reads on white
        if lum > 50 and lum < 185 then c = cbCol(h)
    end if
    m.accCache = {id: m.pf.act, c: c}
    return c
end function

' ---------- nodes ----------
function mkGroup(parent as Object, x as Double, y as Double) as Object
    g = parent.createChild("Group")
    g.translation = [x, y]
    return g
end function

function mkRect(parent as Object, x as Double, y as Double, w as Double, h as Double, color as String) as Object
    r = parent.createChild("Rectangle")
    r.translation = [x, y]
    r.width = w
    r.height = h
    r.color = color
    return r
end function

' role/weight/size as in fnt(); ha: left|center|right; va: top|center|bottom
function mkLbl(parent as Object, text as String, x as Double, y as Double, w as Double, h as Double, role as String, wt as Integer, size as Integer, color as String, ha = "left" as String, va = "top" as String) as Object
    l = parent.createChild("Label")
    l.translation = [x, y]
    if w > 0 then l.width = w
    if h > 0 then l.height = h
    l.font = fnt(role, wt, size)
    l.color = color
    l.horizAlign = ha
    l.vertAlign = va
    l.text = text
    return l
end function

function mkPoster(parent as Object, uri as String, x as Double, y as Double, w as Double, h as Double, mode = "scaleToFit" as String) as Object
    p = parent.createChild("Poster")
    p.translation = [x, y]
    p.width = w
    p.height = h
    p.loadDisplayMode = mode
    if w > 0 then p.loadWidth = w
    if h > 0 then p.loadHeight = h
    p.uri = uri
    return p
end function

function mkIcon(parent as Object, name as String, x as Double, y as Double, size as Double, color as String) as Object
    p = parent.createChild("Poster")
    p.translation = [x, y]
    p.width = size
    p.height = size
    p.loadDisplayMode = "scaleToFit"
    p.uri = "pkg:/images/icons/" + name + ".png"
    p.blendColor = color
    return p
end function

function mkEmoji(parent as Object, name as String, x as Double, y as Double, size as Double) as Object
    return mkPoster(parent, "pkg:/images/emoji/" + name + ".png", x, y, size, size)
end function

' theme surface (9-patch with its own shadow/glow margins); x,y,w,h is the element box like the web's
function mkSurf(parent as Object, name as String, x as Double, y as Double, w as Double, h as Double) as Object
    p = parent.createChild("Poster")
    setSurf(p, name, x, y, w, h)
    return p
end function

sub setSurf(p as Object, name as String, x as Double, y as Double, w as Double, h as Double)
    if cbTrue(m.T.gen)
        genSurf(p, name, x, y, w, h)
        return
    end if
    if isPorc() and (name = "btnPri" or name = "btnPriF")
        ' primary buttons in the profile accent; focused = the same pill with a light ring and glow
        sh = "pill"
        if h > 56 then sh = "pill32"
        if name = "btnPriF"
            setShape(p, sh + "f", x, y, w, h, cbMix8(pfAccent(), "0xFFFFFFFF", 0.22))
        else
            setShape(p, sh, x, y, w, h, pfAccent())
        end if
        return
    end if
    mg = m.T.np[name]
    if mg = invalid then mg = [28, 28, 28, 28]
    l = cbClamp(mg[0], 0, 60)
    t = cbClamp(mg[1], 0, 60)
    r = cbClamp(mg[2], 0, 60)
    b = cbClamp(mg[3], 0, 60)
    p.blendColor = "0xFFFFFFFF"
    p.uri = "pkg:/images/np/" + m.T.id + "_" + name + ".9.png"
    p.translation = [x - l, y - t]
    p.width = w + l + r
    p.height = h + t + b
end sub

' custom theme: white generic shapes tinted with the user's colors (themes.js paintCustom variables)
sub genSurf(p as Object, name as String, x as Double, y as Double, w as Double, h as Double)
    C = m.T.cv
    shape = "r15"
    col = C.s2
    if name = "cell" or name = "focus" then shape = "r12"
    if name = "chip" or name = "chipOn" or name = "btn" or name = "btnF" or name = "btnPri" or name = "btnPriF" or name = "navOn"
        shape = "pill"
        if h > 56 then shape = "pill32"
    end if
    if name = "panel" or name = "pv" or name = "odArt" then shape = "r22"
    if name = "pill" or name = "barT" or name = "barF" then shape = "r6"
    if name = "head" then shape = "r0"
    ring = false
    if name = "focus" or name = "btnF" or name = "btnPriF" or name = "liF" or name = "rbtnF" or name = "odSel"
        col = "0xFFFFFFFF"
        if C.light then col = C.tx
        if m.T.id = "wizard" or m.T.id = "prism" or m.T.id = "porcelain" then col = C.foc
        ring = true
    else if name = "btnPri" or name = "chipOn" or name = "barF"
        col = C.ac
    else if name = "navOn"
        col = cbAlpha(C.tx, 0.12)
    else if name = "pill"
        col = cbAlpha(C.ac, 0.2)
    else if name = "barT"
        col = cbAlpha(C.tx, 0.14)
    else if name = "pv"
        col = "0x000000FF"
    else if name = "odItem"
        col = cbAlpha(C.tx, 0.05)
    else if name = "cell"
        col = C.s2
    else if name = "card" or name = "li" or name = "chip" or name = "btn" or name = "rbtn" or name = "head" or name = "poster" or name = "odArt" or name = "panel"
        col = C.s2
    end if
    if ring then shape = shape + "f"
    g = 0
    if ring then g = 24
    p.uri = "pkg:/images/np/g_" + shape + ".9.png"
    p.blendColor = col
    p.translation = [x - g, y - g]
    p.width = w + 2 * g
    p.height = h + 2 * g
end sub

' focus ring + glow drawn around a box (used where the web draws its standard focus ring)
function mkFocus(parent as Object, x as Double, y as Double, w as Double, h as Double) as Object
    return mkSurf(parent, "focus", x, y, w, h)
end function

function lblW(l as Object) as Double
    b = l.boundingRect()
    return b.width
end function

' width of text in a font without keeping a node around
function textW(text as String, role as String, wt as Integer, size as Integer) as Double
    if m.measure = invalid
        m.measure = m.top.createChild("Label")
        m.measure.visible = false
    end if
    m.measure.font = fnt(role, wt, size)
    m.measure.text = text
    b = m.measure.boundingRect()
    return b.width
end function

sub clearKids(g as Object)
    if g = invalid then return
    n = g.getChildCount()
    if n > 0 then g.removeChildrenIndex(n, 0)
end sub

' the brand logo: 5.0.3 (Chase): the Prism CABLE logo in every theme, it never changes with a theme
function logoUri() as String
    return "pkg:/images/logo/cable-logo-prism.png"
end function

' simple tween helper: animates node.field from a to b over dur seconds
function tween(node as Object, field as String, a as Dynamic, b as Dynamic, dur as Double, ease = "outCubic" as String, delay = 0 as Double) as Object
    ' Cable Lite: no animation, jump straight to the end value
    if liteOn()
        fv = {}
        fv[field] = b
        node.setFields(fv)
        return invalid
    end if
    par = node.getParent()
    if par = invalid then par = m.top
    an = par.createChild("Animation")
    an.duration = dur
    an.delay = delay
    an.easeFunction = ease
    an.repeat = false
    if type(a) = "roArray"
        ip = an.createChild("Vector2DFieldInterpolator")
    else
        ip = an.createChild("FloatFieldInterpolator")
    end if
    ip.key = [0.0, 1.0]
    ip.keyValue = [a, b]
    if node.id = ""
        if m.twn = invalid then m.twn = 0
        m.twn = m.twn + 1
        node.id = "tw" + m.twn.toStr()
    end if
    ip.fieldToInterp = node.id + "." + field
    an.observeField("state", "onTweenState")
    an.control = "start"
    return an
end function

' Cable Lite (Settings > Cable Lite, saved on this Roku): no animations
function liteOn() as Boolean
    if m.devset = invalid then return false
    return cbStr(m.devset.lite) = "1"
end function

sub onTweenState(ev as Object)
    an = ev.getRoSGNode()
    if an <> invalid and an.state = "stopped"
        p = an.getParent()
        if p <> invalid then p.removeChild(an)
    end if
end sub

' ---------- 3.0 shared drawing helpers ----------
' a plain rounded shape in any color (generic white 9-patch tinted)
function mkShape(parent as Object, shape as String, x as Double, y as Double, w as Double, h as Double, color as String) as Object
    p = parent.createChild("Poster")
    setShape(p, shape, x, y, w, h, color)
    return p
end function

sub setShape(p as Object, shape as String, x as Double, y as Double, w as Double, h as Double, color as String)
    g = 0
    if Right(shape, 1) = "f" then g = 24
    p.uri = "pkg:/images/np/g_" + shape + ".9.png"
    p.blendColor = color
    p.translation = [x - g, y - g]
    p.width = w + 2 * g
    p.height = h + 2 * g
end sub

' text that wraps inside a box
function mkPara(parent as Object, text as String, x as Double, y as Double, w as Double, h as Double, role as String, wt as Integer, size as Integer, color as String, lines = 0 as Integer) as Object
    l = mkLbl(parent, text, x, y, w, h, role, wt, size, color)
    l.wrap = true
    if lines > 0 then l.maxLines = lines
    return l
end function

' the dimmed backdrop under a modal
function mkDim(parent as Object, a = 0.62 as Double) as Object
    return mkRect(parent, 0, 0, 1920, 1080, cbAlpha("0x000000FF", a))
end function

' progress bar like the web's .hh-bar / .bn-bar (track + gradient fill drawn as the theme accent)
function mkBar(parent as Object, x as Double, y as Double, w as Double, h as Double, pct as Double) as Object
    g = mkGroup(parent, x, y)
    mkShape(g, "r6", 0, 0, w, h, pgFill(0.14))
    f = mkShape(g, "r6", 0, 0, cbClamp(w * pct, h, w), h, tc("now"))
    f.id = "fill"
    g.addFields({bw: w, bh: h})
    return g
end function

sub setBar(g as Object, pct as Double)
    if g = invalid then return
    f = g.getChild(1)
    if f = invalid then return
    w = cbClamp(g.bw * pct, g.bh, g.bw)
    setShape(f, "r6", 0, 0, w, g.bh, tc("now"))
end sub

' a pill button (web .btn); returns the group, kids: 0 surface, 1 icon (optional), last label
function mkBtn(parent as Object, text as String, x as Double, y as Double, h as Double, focused as Boolean, primary = false as Boolean, icon = "" as String, size = 22 as Integer) as Object
    g = mkGroup(parent, x, y)
    tw = textW(text, "b", 600, size)
    pad = 28
    iw = 0
    if icon <> "" then iw = 30
    w = pad * 2 + tw + iw
    nm = "btn"
    if primary then nm = "btnPri"
    if focused
        nm = "btnF"
        if primary then nm = "btnPriF"
    end if
    mkSurf(g, nm, 0, 0, w, h)
    col = tc("btn")
    if primary then col = tc("btnPri")
    if focused and not primary then col = tc("focus")
    if icon <> ""
        mkIcon(g, icon, pad, (h - 22) / 2, 22, col)
    end if
    mkLbl(g, text, pad + iw, 0, tw + 4, h, "b", 600, size, col, "left", "center")
    g.addFields({w: w})
    return g
end function

function btnW(text as String, icon = "" as String, size = 22 as Integer) as Double
    w = 56 + textW(text, "b", 600, size)
    if icon <> "" then w = w + 30
    return w
end function

' channel logo (web /logos/<id>.png) or the call letters when a channel has none
function mkChLogo(parent as Object, c as Object, x as Double, y as Double, w as Double, h as Double, size = 20 as Integer) as Object
    if c.logo <> ""
        return mkPoster(parent, c.logo, x, y, w, h, "scaleToFit")
    end if
    return mkLbl(parent, c.call, x, y, w, h, "b", 800, size, tc("txt"), "center", "center")
end function

' 3:06a – 3:25a · Episode (2026)
function progTime(p as Object) as String
    return cbS(p.start) + " " + Chr(8211) + " " + cbS(p.end)
end function

function progTitle(p as Object) as String
    if p = invalid then return ""
    if p.ex <> invalid and p.ex.sh <> invalid and p.sub <> "" then return p.t + ": " + p.sub
    return p.t
end function

function progKind(p as Object) as String
    if p = invalid then return ""
    if cbTrue(p.live)
        if cbTrue(p.epg) then return p.sub
        return p.sub
    end if
    s = ""
    if p.ex <> invalid
        if p.ex.y <> invalid then s = cbTypeName(cbStr(p.ex.y))
        if p.ex.Y <> invalid and cbNum(p.ex.Y) > 0
            if s = "" then s = "(" + Int(cbNum(p.ex.Y)).toStr() + ")" else s = s + " (" + Int(cbNum(p.ex.Y)).toStr() + ")"
        end if
    end if
    if s = "" and p.ex <> invalid and p.ex.sh = invalid then s = p.sub
    return s
end function

function progSub(p as Object) as String
    k = progKind(p)
    s = progTime(p)
    if k <> "" then s = s + " " + Chr(183) + " " + k
    return s
end function

' art for a program on the guide / home cards
function progArt(p as Object) as String
    if p = invalid then return ""
    if p.ex <> invalid and p.ex.art <> invalid and cbStr(p.ex.art) <> "" then return cbStr(p.ex.art)
    if p.src <> invalid and p.src <> "" then return cbArt(p.src, "")
    return ""
end function

function dotJoin(a as Object) as String
    out = []
    for each x in a
        if cbStr(x) <> "" then out.push(cbStr(x))
    end for
    return cbJoin(out, " " + Chr(183) + " ")
end function

function b2i(b as Dynamic) as Integer
    if cbTrue(b) then return 1
    return 0
end function

' mix two 0xRRGGBBAA colors (w = share of b), alpha from a
function cbMix8(a as String, b as String, w as Double) as String
    out = "0x"
    for i = 0 to 2
        x = Val(Mid(a, 3 + i * 2, 2), 16)
        y = Val(Mid(b, 3 + i * 2, 2), 16)
        v = Int(x + (y - x) * w + 0.5)
        if v < 0 then v = 0
        if v > 255 then v = 255
        out = out + cbHex2(v)
    end for
    return out + Mid(a, 9, 2)
end function
