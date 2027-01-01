' Cable 5.0 (Prism) card. Sizes come from the list (width / height); the art is decoded at the card's size
' (loadWidth / loadHeight), so a 200x300 poster never costs more texture memory than it needs.
sub init()
    ' 5.0.3: the theme (UI.brs p5ThemeSet -> m.global.p5th): colours, tinted art, fonts. A theme change rebuilds the lists,
    ' so each card reads it once here.
    m.th = p5ItemTheme()
    th = m.th
    m.fb = m.top.createChild("Poster")
    m.fb.loadDisplayMode = "scaleToFill"
    m.fbL = m.top.createChild("Label")
    m.fbL.wrap = true
    m.fbL.maxLines = 4
    m.fbL.horizAlign = "center"
    m.fbL.vertAlign = "center"
    m.fbL.color = th.tx
    m.img = m.top.createChild("Poster")
    m.img.loadDisplayMode = "scaleToFill"
    m.img.observeField("loadStatus", "onImg")
    m.rank = m.top.createChild("Poster")
    m.rank.loadDisplayMode = "scaleToFit"
    m.scrim = m.top.createChild("Poster")
    m.scrim.uri = th.scrB
    m.scrim.blendColor = th.scrC
    m.scrim.loadDisplayMode = "scaleToFill"
    m.logo = m.top.createChild("Poster")
    m.logo.loadDisplayMode = "scaleToFit"
    m.badge = m.top.createChild("Poster")
    if th.badge = ""
        m.badge.uri = "pkg:/images/p5/live.png"
    else
        ' themed LIVE badge: the theme's live colour + a label
        m.badge.uri = th.badge
        m.badge.blendColor = th.live
    end if
    m.badgeL = m.top.createChild("Label")
    m.badgeL.text = "LIVE"
    m.badgeL.color = th.liveTx
    m.badgeL.horizAlign = "center"
    m.badgeL.vertAlign = "center"
    m.badgeL.visible = false
    m.t1 = m.top.createChild("Label")
    m.t1.color = th.tx
    m.t1.wrap = true
    m.t1.maxLines = 2
    m.t2 = m.top.createChild("Label")
    m.t2.color = th.mut
    m.trk = m.top.createChild("Rectangle")
    m.trk.color = "0xFFFFFF33"
    m.bar = m.top.createChild("Rectangle")
    m.bar.color = th.ac
    m.corners = m.top.createChild("Poster")
    m.corners.uri = th.cornU
    m.corners.blendColor = th.cornB
    m.corners.visible = th.corn
    m.ring = m.top.createChild("Poster")
    m.ring.uri = th.ringU
    m.ring.blendColor = th.ringB
    m.ring.visible = false
    ' 5.0.2: the border that cannot fail to draw (plain Rectangles), on top of everything in the card
    m.bd = []
    for i = 0 to 3
        r = m.top.createChild("Rectangle")
        r.color = th.ring
        r.visible = false
        m.bd.push(r)
    end for
    m.on = false
    m.f1 = CreateObject("roSGNode", "Font")
    m.f1.uri = th.f700
    m.f1.size = 26
    m.f2 = CreateObject("roSGNode", "Font")
    m.f2.uri = th.f600
    m.f2.size = 20
    m.f3 = CreateObject("roSGNode", "Font")
    m.f3.uri = th.f700
    m.f3.size = 24
    m.f4 = CreateObject("roSGNode", "Font")
    m.f4.uri = th.f700
    m.f4.size = 17
    m.t1.font = m.f1
    m.t2.font = m.f2
    m.fbL.font = m.f3
    m.badgeL.font = m.f4
    m.c = invalid
    m.kind = ""
end sub

sub onContent()
    c = m.top.itemContent
    if c = invalid then return
    if m.c <> invalid and not m.c.isSameNode(c)
        m.c.unobserveFieldScoped("rev")
        m.c.unobserveFieldScoped("foc")
    end if
    m.c = c
    ' live cards refresh in place when the app bumps rev (program change, progress)
    if c.kind = "live" or c.kind = "soon" then c.observeFieldScoped("rev", "onRev")
    ' the app marks the focused card on its content node (Prism.brs p5Mark)
    c.observeFieldScoped("foc", "onFocus")
    draw()
end sub

sub onRev()
    draw()
end sub

sub onLayout()
    if m.c <> invalid then draw()
end sub

sub draw()
    c = m.c
    if c = invalid then return
    w = m.top.width
    h = m.top.height
    if w <= 0 or h <= 0 then return
    k = c.kind
    m.kind = k
    ' card area (Top 10: the numeral takes the left part)
    x0 = 0
    if k = "top10"
        x0 = w - Int(h * 2 / 3)
        m.rank.visible = true
        m.rank.uri = m.th.nU + c.rank.toStr() + ".png"
        m.rank.blendColor = m.th.nB
        m.rank.translation = [-6, h * 0.18]
        m.rank.width = x0 + 26
        m.rank.height = h * 0.82
    else
        m.rank.visible = false
        m.rank.uri = ""
    end if
    cw = w - x0
    ' fallback card (shows until the art loads, and stays when there is none)
    if w - x0 > h
        m.fb.uri = m.th.cardW
    else
        m.fb.uri = m.th.cardP
    end if
    m.fb.translation = [x0, 0]
    m.fb.width = cw
    m.fb.height = h
    m.fbL.translation = [x0 + 12, 0]
    m.fbL.width = cw - 24
    m.fbL.height = h
    m.fbL.text = c.title
    m.fbL.visible = (k <> "live" and k <> "soon")
    ' art
    u = c.img
    m.img.translation = [x0, 0]
    m.img.width = cw
    m.img.height = h
    m.img.loadWidth = cw
    m.img.loadHeight = h
    if m.img.uri <> u then m.img.uri = u
    m.img.visible = (u <> "")
    if u <> "" and m.img.loadStatus = "ready" then m.fbL.visible = false
    ' text overlays
    m.scrim.visible = false
    m.logo.visible = false
    m.badge.visible = false
    m.badgeL.visible = false
    m.t1.visible = false
    m.t2.visible = false
    m.trk.visible = false
    m.bar.visible = false
    if k = "wide"
        m.scrim.visible = true
        m.scrim.translation = [0, h * 0.4]
        m.scrim.width = w
        m.scrim.height = h * 0.6
        m.t1.visible = true
        m.t1.maxLines = 1
        m.t1.wrap = false
        m.t1.translation = [22, h - 78]
        m.t1.width = w - 44
        m.t1.height = 34
        m.t1.text = c.title
        m.t2.visible = true
        m.t2.translation = [22, h - 42]
        m.t2.width = w - 44
        m.t2.height = 26
        m.t2.text = c.sub
        m.fbL.visible = false
    else if k = "live" or k = "soon"
        m.fb.uri = m.th.cardW
        m.img.visible = false
        m.logo.visible = true
        m.logo.uri = c.img
        m.logo.translation = [24, 22]
        m.logo.width = 170
        m.logo.height = 64
        m.logo.loadWidth = 170
        m.logo.loadHeight = 64
        ' LIVE on On Now; Starting Soon: LIVE for a live event, PREMIERE otherwise (5.0.4)
        bw = 60
        m.badgeL.text = "LIVE"
        if k = "soon" and not (type(c.act) = "roAssociativeArray" and c.act.live = true)
            bw = 124
            m.badgeL.text = "PREMIERE"
        end if
        ' Prism's LIVE badge is a finished image; PREMIERE uses the themed pill + label in every theme
        lbl = (m.th.badge <> "" or bw <> 60)
        bu = "pkg:/images/p5/live.png"
        bb = "0xFFFFFFFF"
        if lbl
            bu = "pkg:/images/p5/w_badge.9.png"
            bb = m.th.live
        end if
        if m.badge.uri <> bu then m.badge.uri = bu
        m.badge.blendColor = bb
        m.badge.visible = true
        m.badge.translation = [w - bw - 24, 24]
        m.badge.width = bw
        m.badge.height = 32
        if lbl
            m.badgeL.visible = true
            m.badgeL.translation = [w - bw - 24, 24]
            m.badgeL.width = bw
            m.badgeL.height = 32
        end if
        m.t1.visible = true
        m.t1.wrap = true
        m.t1.maxLines = 2
        m.t1.translation = [24, h - 124]
        m.t1.width = w - 48
        m.t1.height = 70
        m.t1.text = c.title
        m.t2.visible = true
        m.t2.translation = [24, h - 50]
        m.t2.width = w - 48
        m.t2.height = 26
        m.t2.text = c.sub
        bar(c.prog, 24, h - 14, w - 48, 5)
    else if k = "cw"
        bar(c.prog, x0 + 12, h - 18, cw - 24, 6)
    end if
    ' rounded corners + focus ring around the card area
    m.corners.translation = [x0, 0]
    m.corners.width = cw
    m.corners.height = h
    m.ring.translation = [x0 - 22, -22]
    m.ring.width = cw + 44
    m.ring.height = h + 44
    t = 6
    m.bd[0].translation = [x0 - t, -t]
    m.bd[0].width = cw + 2 * t
    m.bd[0].height = t
    m.bd[1].translation = [x0 - t, h]
    m.bd[1].width = cw + 2 * t
    m.bd[1].height = t
    m.bd[2].translation = [x0 - t, 0]
    m.bd[2].width = t
    m.bd[2].height = h
    m.bd[3].translation = [x0 + cw, 0]
    m.bd[3].width = t
    m.bd[3].height = h
    ' the lift scales the card about its own centre
    m.top.scaleRotateCenter = [x0 + cw / 2, h / 2]
    onFocus()
end sub

sub bar(p as Float, x as Float, y as Float, w as Float, h as Float)
    if p < 0 then return
    if p > 1 then p = 1
    m.trk.visible = true
    m.trk.translation = [x, y]
    m.trk.width = w
    m.trk.height = h
    m.bar.visible = true
    m.bar.translation = [x, y]
    bw = w * p
    if bw < h then bw = h
    m.bar.width = bw
    m.bar.height = h
end sub

sub onImg()
    st = m.img.loadStatus
    if st = "ready"
        m.fbL.visible = false
    else if st = "failed"
        ' art missing on the server: keep the text card
        m.img.visible = false
        m.fbL.visible = (m.kind <> "live" and m.kind <> "soon")
    end if
end sub

sub onFocus()
    ' 5.0.2: on/off, no fade: the app's mark (c.foc) or the list's own itemHasFocus while the list has the focus.
    ' (5.0.1 faded a ring with focusPercent x rowListHasFocus; on the device it never showed.)
    cf = false
    if m.c <> invalid then cf = (m.c.foc = true)
    lf = (m.top.rowListHasFocus and m.top.gridHasFocus and m.top.rowHasFocus)
    lk = p5Look(cf, m.top.itemHasFocus = true, lf)
    ' wide cards lift less so the border never runs under the next card (40 px gaps)
    sc = lk.scale
    if m.top.width > 300 then sc = 1 + (sc - 1) * 0.5
    m.on = lk.on
    m.ring.visible = lk.on
    m.ring.opacity = 1.0
    for each r in m.bd
        r.visible = lk.on
    end for
    m.top.scale = [sc, sc]
    m.img.blendColor = lk.blend
    ' the fallback card is tinted with the theme's card colour (white art), dimmed the same way when not focused
    if m.th.cardB = "0xFFFFFFFF" then m.fb.blendColor = lk.blend else m.fb.blendColor = p5Dim(m.th.cardB, lk.on)
    m.logo.blendColor = lk.blend
end sub

' 5.0.3: the theme the app published (UI.brs p5ThemeSet); Prism when there is none (the brs tests, an early card)
function p5ItemTheme() as Object
    th = invalid
    g = m.global
    if g <> invalid and g.hasField("p5th") then th = g.p5th
    if type(th) = "roAssociativeArray" and th.ringU <> invalid then return th
    pi = "pkg:/images/p5/"
    return {tx: "0xF7F5FAFF", mut: "0xB4ADC4FF", ac: "0xFF2E7EFF", ring: "0xFF2E7EFF", live: "0xFF2E7EFF", liveTx: "0xFFFFFFFF", scrB: pi + "scrim_b.png", scrC: "0xFFFFFFFF", badge: "", cornU: pi + "corners.9.png", cornB: "0xFFFFFFFF", corn: true, ringU: pi + "ring.9.png", ringB: "0xFFFFFFFF", nU: pi + "n", nB: "0xFFFFFFFF", cardP: pi + "card_p.jpg", cardW: pi + "card_w.jpg", cardB: "0xFFFFFFFF", f700: "pkg:/fonts/inter-700.ttf", f600: "pkg:/fonts/inter-600.ttf"}
end function

' the tint of a themed fallback card: its colour, a little darker when the card is not focused (like the art's dimming)
function p5Dim(c as String, on as Boolean) as String
    if on then return c
    out = "0x"
    for i = 0 to 2
        v = Int(Val(Mid(c, 3 + i * 2, 2), 16) * 0.78)
        d = "0123456789ABCDEF"
        out = out + Mid(d, Int(v / 16) + 1, 1) + Mid(d, (v mod 16) + 1, 1)
    end for
    return out + "FF"
end function
