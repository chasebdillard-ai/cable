' Cable 5.0 (Prism) card. Sizes come from the list (width / height); the art is decoded at the card's size
' (loadWidth / loadHeight), so a 200x300 poster never costs more texture memory than it needs.
sub init()
    m.fb = m.top.createChild("Poster")
    m.fb.loadDisplayMode = "scaleToFill"
    m.fbL = m.top.createChild("Label")
    m.fbL.wrap = true
    m.fbL.maxLines = 4
    m.fbL.horizAlign = "center"
    m.fbL.vertAlign = "center"
    m.fbL.color = "0xF7F5FAFF"
    m.img = m.top.createChild("Poster")
    m.img.loadDisplayMode = "scaleToFill"
    m.img.observeField("loadStatus", "onImg")
    m.rank = m.top.createChild("Poster")
    m.rank.loadDisplayMode = "scaleToFit"
    m.scrim = m.top.createChild("Poster")
    m.scrim.uri = "pkg:/images/p5/scrim_b.png"
    m.scrim.loadDisplayMode = "scaleToFill"
    m.logo = m.top.createChild("Poster")
    m.logo.loadDisplayMode = "scaleToFit"
    m.badge = m.top.createChild("Poster")
    m.badge.uri = "pkg:/images/p5/live.png"
    m.t1 = m.top.createChild("Label")
    m.t1.color = "0xF7F5FAFF"
    m.t1.wrap = true
    m.t1.maxLines = 2
    m.t2 = m.top.createChild("Label")
    m.t2.color = "0xB4ADC4FF"
    m.trk = m.top.createChild("Rectangle")
    m.trk.color = "0xFFFFFF33"
    m.bar = m.top.createChild("Rectangle")
    m.bar.color = "0xFF2E7EFF"
    m.corners = m.top.createChild("Poster")
    m.corners.uri = "pkg:/images/p5/corners.9.png"
    m.ring = m.top.createChild("Poster")
    m.ring.uri = "pkg:/images/p5/ring.9.png"
    m.ring.visible = false
    ' 5.0.2: the border that cannot fail to draw (plain Rectangles), on top of everything in the card
    m.bd = []
    for i = 0 to 3
        r = m.top.createChild("Rectangle")
        r.color = "0xFF2E7EFF"
        r.visible = false
        m.bd.push(r)
    end for
    m.on = false
    m.f1 = CreateObject("roSGNode", "Font")
    m.f1.uri = "pkg:/fonts/inter-700.ttf"
    m.f1.size = 26
    m.f2 = CreateObject("roSGNode", "Font")
    m.f2.uri = "pkg:/fonts/inter-600.ttf"
    m.f2.size = 20
    m.f3 = CreateObject("roSGNode", "Font")
    m.f3.uri = "pkg:/fonts/inter-700.ttf"
    m.f3.size = 24
    m.t1.font = m.f1
    m.t2.font = m.f2
    m.fbL.font = m.f3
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
    if c.kind = "live" then c.observeFieldScoped("rev", "onRev")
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
        m.rank.uri = "pkg:/images/p5/n" + c.rank.toStr() + ".png"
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
        m.fb.uri = "pkg:/images/p5/card_w.jpg"
    else
        m.fb.uri = "pkg:/images/p5/card_p.jpg"
    end if
    m.fb.translation = [x0, 0]
    m.fb.width = cw
    m.fb.height = h
    m.fbL.translation = [x0 + 12, 0]
    m.fbL.width = cw - 24
    m.fbL.height = h
    m.fbL.text = c.title
    m.fbL.visible = (k <> "live")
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
    else if k = "live"
        m.fb.uri = "pkg:/images/p5/card_w.jpg"
        m.img.visible = false
        m.logo.visible = true
        m.logo.uri = c.img
        m.logo.translation = [24, 22]
        m.logo.width = 170
        m.logo.height = 64
        m.logo.loadWidth = 170
        m.logo.loadHeight = 64
        m.badge.visible = true
        m.badge.translation = [w - 84, 24]
        m.badge.width = 60
        m.badge.height = 32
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
        m.fbL.visible = (m.kind <> "live")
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
    m.fb.blendColor = lk.blend
    m.logo.blendColor = lk.blend
end sub
