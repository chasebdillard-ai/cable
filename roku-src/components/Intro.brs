' Cable Roku 3.0 opening: the logo intro (web #cbi), "Who's watching?" (profiles.js picker), Manage profiles,
' Edit profile (avatar, color, Kids profile with the parent PIN) and the "Welcome back," hand-off to the start screen.

sub introStart()
    m.mode = "intro"
    m.introG = m.scrRoot.createChild("Group")
    m.introStep = "logo"
    m.introSel = 0
    m.introManage = false
    if liteOn()
        m.introLogo = mkPoster(m.introG, logoUri(), 768, 218, 384, 126)
        introTimer(0.4, "introPicker")
        return
    end if
    if m.T.id = "wizard"
        introWand()
        return
    end if
    ' 4.0 (web beta/intro.js): the logo drops in with bounce physics (stretch while falling, squash on each landing,
    ' a floor shadow that tightens as it lands, an impact ripple), a light sweep runs across it, then it glides up
    ' and "Who's watching?" springs in. About 3 s; any key skips.
    st = m.introG.createChild("Group")
    st.id = "introStage"
    m.introStage = st
    gl = mkPoster(st, "pkg:/images/intro/glow.png", 0, 0, 1920, 1080, "scaleToFill")
    gl.id = "introGlow"
    gl.opacity = 0
    animKeys(gl, "opacity", [0.0, 1.0], [0.0, 1.0], 0.7, 0)
    fl = mkPoster(st, "pkg:/images/intro/floor.png", 360, 606, 1200, 4, "scaleToFill")
    fl.id = "introFloor"
    fl.opacity = 0
    animKeys(fl, "opacity", [0.0, 0.25, 0.8, 1.0], [0.0, 0.55, 0.55, 0.0], 2.6, 0)
    sh = mkPoster(st, "pkg:/images/intro/shadow.png", 760, 578, 400, 60, "scaleToFill")
    sh.id = "introShadow"
    sh.scaleRotateCenter = [200, 30]
    rp = mkPoster(st, "pkg:/images/intro/ripple.png", 760, 568, 400, 80, "scaleToFill")
    rp.id = "introRipple"
    rp.scaleRotateCenter = [200, 40]
    rp.opacity = 0
    ' the logo: a group that falls (translation) holding the poster that squashes (scale about its base)
    lgG = st.createChild("Group")
    lgG.id = "introLgG"
    lgG.translation = [768, -180]
    lg = mkPoster(lgG, logoUri(), 0, 0, 384, 126)
    lg.id = "introLogo"
    lg.scaleRotateCenter = [192, 126]
    m.introLogo = lg
    m.introLgG = lgG
    ' bounce: drops from -180 to the floor (477), bounces to 372 and 446, settles; keys sampled from parabolas
    land = 477.0
    tk = []
    ty = []
    sk = []
    sv = []
    shk = []
    shv = []
    segs = [[0.0, 0.34, -180.0, 0], [0.34, 0.56, land - 105.0, 1], [0.56, 0.70, land - 31.0, 1], [0.70, 0.78, land - 8.0, 1]]
    D = 1.45
    for each sg in segs
        n = 8
        for i = 0 to n
            f = i / n
            t = sg[0] + (sg[1] - sg[0]) * f
            if sg[3] = 0
                y = sg[2] + (land - sg[2]) * f * f
            else
                y = land - (land - sg[2]) * (1 - (2 * f - 1) * (2 * f - 1))
            end if
            if tk.count() = 0 or t > tk[tk.count() - 1]
                tk.push(t)
                ty.push([768.0, y])
                hgt = (land - y) / (land + 180.0)
                shk.push(t)
                shv.push([1.0 - 0.55 * hgt, 1.0 - 0.55 * hgt])
            end if
        end for
        ' squash on landing, stretch while falling
        if sg[3] = 0
            sk.push(0.0)
            sv.push([0.96, 1.05])
        else
            sk.push(sg[0] + (sg[1] - sg[0]) * 0.4)
            sv.push([1.0, 1.0])
        end if
        if sg[1] - sg[0] > 0.1
            sk.push(sg[1] - 0.04)
            sv.push([0.94, 1.08])
        end if
        sq = 0.2
        if sg[3] = 1 then sq = 0.2 * (land - sg[2]) / 105.0
        if sq < 0.03 then sq = 0.03
        sk.push(sg[1])
        sv.push([1.0 + sq, 1.0 - sq])
    end for
    tk.push(1.0)
    ty.push([768.0, land])
    shk.push(1.0)
    shv.push([1.0, 1.0])
    sk.push(0.86)
    sv.push([0.98, 1.02])
    sk.push(1.0)
    sv.push([1.0, 1.0])
    animKeys(lgG, "translation", tk, ty, D * 1.0, 0.15)
    animKeys(lg, "scale", sk, sv, D * 1.0, 0.15)
    animKeys(sh, "scale", shk, shv, D * 1.0, 0.15)
    animKeys(sh, "opacity", [0.0, 0.3, 1.0], [0.0, 0.9, 0.9], D, 0.15)
    animKeys(rp, "scale", [0.0, 1.0], [[0.35, 0.35], [1.7, 1.7]], 0.6, 0.15 + 0.34 * D)
    animKeys(rp, "opacity", [0.0, 0.15, 1.0], [0.0, 0.7, 0.0], 0.6, 0.15 + 0.34 * D)
    ' light sweep across the logo
    cl = lgG.createChild("Group")
    cl.clippingRect = [0, 0, 384, 126]
    sw = mkPoster(cl, "pkg:/images/intro/sweep.png", -240, -37, 220, 200, "scaleToFill")
    sw.id = "introSweep"
    sw.opacity = 0.9
    animKeys(sw, "translation", [0.0, 1.0], [[-240.0, -37.0], [420.0, -37.0]], 0.65, 1.7)
    ' glide up to where the picker wants it
    animKeys(lgG, "translation", [0.0, 0.25, 1.0], [[768.0, land], [768.0, land + 6], [768.0, 218.0]], 0.55, 2.35)
    animKeys(sh, "opacity", [0.0, 1.0], [0.9, 0.0], 0.3, 2.35)
    introTimer(2.85, "introPicker")
end sub

sub introTimer(sec as Double, cb as String)
    if m.introT = invalid then m.introT = CreateObject("roSGNode", "Timer")
    m.introT.control = "stop"
    m.introT.unobserveField("fire")
    m.introT.duration = sec
    m.introT.observeField("fire", cb)
    m.introT.control = "start"
end sub

' any key during the drop: straight to the picker with the logo in its place
sub introSkip()
    if m.introT <> invalid then m.introT.control = "stop"
    if m.introStage <> invalid then m.introG.removeChild(m.introStage)
    m.introStage = invalid
    m.introLgG = invalid
    m.introLogo = mkPoster(m.introG, logoUri(), 768, 218, 384, 126)
    introPicker()
end sub

' keyframed animation (linear between keys) on any field; keys 0..1, vals floats or [x, y]
function animKeys(node as Object, field as String, keys as Object, vals as Object, dur as Double, delay as Double) as Object
    par = node.getParent()
    if par = invalid then par = m.top
    an = par.createChild("Animation")
    an.duration = dur
    an.delay = delay
    an.easeFunction = "linear"
    an.repeat = false
    if type(vals[0]) = "roArray"
        ip = an.createChild("Vector2DFieldInterpolator")
    else
        ip = an.createChild("FloatFieldInterpolator")
    end if
    ip.key = keys
    ip.keyValue = vals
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

' Settings > Profiles: the picker again over the current screen
sub introReopen()
    if m.introG <> invalid then return
    m.introBack = m.mode
    if m.mode = "tv" or m.mode = "vod" then m.introBack = "home"
    m.video.control = "stop"
    m.mode = "intro"
    for each k in m.scr
        m.scr[k].visible = false
    end for
    navSet("")
    m.introG = m.scrRoot.createChild("Group")
    m.introLogo = mkPoster(m.introG, logoUri(), 768, 218, 384, 126)
    m.introSel = 0
    m.introManage = false
    introPicker()
end sub

sub introPickerRun()
    if m.introG = invalid then return
    m.introStep = "pick"
    i = 0
    for each p in m.pf.list
        if p.id = m.pf.act then m.introSel = i
        i = i + 1
    end for
    introDraw()
    if m.introPick <> invalid and not liteOn()
        m.introPick.opacity = 0
        tween(m.introPick, "opacity", 0.0, 1.0, 0.35, "linear")
        animKeys(m.introPick, "translation", [0.0, 0.6, 0.8, 1.0], [[0.0, 46.0], [0.0, -8.0], [0.0, 3.0], [0.0, 0.0]], 0.5, 0)
    end if
end sub

sub introDraw()
    if m.introPick <> invalid then m.introG.removeChild(m.introPick)
    g = m.introG.createChild("Group")
    g.id = "introPick"
    m.introPick = g
    t = "Who" + Chr(8217) + "s watching?"
    if m.introManage then t = "Manage profiles"
    mkLbl(g, t, 0, 443, 1920, 54, "h", 800, 40, tc("txt"), "center")
    n = m.pf.list.count() + 1
    if m.pf.list.count() >= 8 then n = m.pf.list.count()
    tot = n * 168 + (n - 1) * 37
    x = (1920 - tot) / 2
    for i = 0 to n - 1
        foc = (i = m.introSel and m.introSel < n)
        if i < m.pf.list.count()
            p = m.pf.list[i]
            avatarTile(g, p, x, 529, foc, m.introManage)
            col = tc("txt2")
            if foc then col = onPg()
            mkLbl(g, p.name, x - 30, 705, 228, 31, "b", 700, 22, col, "center")
        else
            s = 150
            o = 9
            if foc
                s = 168
                o = 0
                mkSurf(g, "focus", x, 529, 168, 168)
            end if
            mkShape(g, "r22", x + o, 529 + o, s, s, pgFill(0.08))
            mkLbl(g, "+", x, 529, 168, 168, "b", 400, 80, tc("txt2"), "center", "center")
            mkLbl(g, "Add profile", x - 30, 702, 228, 30, "b", 700, 22, tc("txt2"), "center")
        end if
        x = x + 205
    end for
    lab = Chr(9998) + " Manage profiles"
    if m.introManage then lab = "Done"
    w = btnW(lab) + 10
    foc = (m.introSel = n)
    mkBtn(g, lab, (1920 - w) / 2, 777, 58, foc)
    if m.introStep = "pick" and m.CH = invalid and m.guideErr <> invalid and m.guideErr <> ""
        mkLbl(g, "Can" + Chr(8217) + "t reach Cable right now. Retrying" + Chr(8230), 0, 870, 1920, 30, "b", 600, 20, tc("mut"), "center")
    end if
end sub

' avatar square (web .cbi-av): profile color, emoji face, focus ring when chosen
sub avatarTile(g as Object, p as Object, x as Double, y as Double, foc as Boolean, edit as Boolean)
    s = 150
    o = 9
    if foc
        s = 168
        o = 0
        mkSurf(g, "focus", x, y, 168, 168)
    end if
    mkShape(g, "r22", x + o + 3 * b2i(foc), y + o + 3 * b2i(foc), s - 6 * b2i(foc), s - 6 * b2i(foc), cbCol(cbStr(p.col)))
    if pfAvUrl(p) <> ""
        ' picture avatar (avatar packs, 128 px): the initial sits underneath, so a picture that cannot load still shows a face
        mkLbl(g, pfInitial(p), x + o, y + o, s, s, "b", 800, Int(s * 0.42), "0xFFFFFFFF", "center", "center")
        mkPoster(g, pfAvUrl(p), x + o + s * 0.08, y + o + s * 0.08, s * 0.84, s * 0.84, "scaleToFit")
    else
        av = Int(cbNum(p.av))
        mkEmoji(g, "av" + av.toStr(), x + o + s * 0.2, y + o + s * 0.2, s * 0.6)
    end if
    if cbStr(p.lock) <> "" then mkIcon(g, "lock", x + o + 10, y + o + 10, 26, "0xFFFFFFFF")
    if cbTrue(p.kids)
        mkShape(g, "pill", x + o + s - 70, y + o + s - 34, 62, 26, "0xF5B841FF")
        mkLbl(g, "KIDS", x + o + s - 70, y + o + s - 34, 62, 26, "b", 800, 14, "0x1A1300FF", "center", "center")
    end if
    if edit
        mkShape(g, "r22", x + o, y + o, s, s, "0x00000077")
        mkLbl(g, Chr(9998), x + o, y + o, s, s, "s", 700, 56, "0xFFFFFFFF", "center", "center")
    end if
end sub

sub introKey(k as String)
    if m.introStep = "logo"
        introSkip()
        return
    end if
    if m.introStep = "welcome" then return
    n = m.pf.list.count() + 1
    if m.pf.list.count() >= 8 then n = m.pf.list.count()
    if k = "left" and m.introSel > 0 and m.introSel < n
        m.introSel = m.introSel - 1
    else if k = "right" and m.introSel < n - 1
        m.introSel = m.introSel + 1
    else if k = "down"
        m.introLastTile = m.introSel
        m.introSel = n
    else if k = "up" and m.introSel = n
        m.introSel = 0
        if m.introLastTile <> invalid and m.introLastTile < n then m.introSel = m.introLastTile
    else if k = "ok"
        if m.introSel = n
            m.introManage = not m.introManage
        else if m.introSel >= m.pf.list.count()
            profileNew()
            return
        else if m.introManage
            profileEdit(m.pf.list[m.introSel].id)
            return
        else
            profilePick(m.pf.list[m.introSel].id)
            return
        end if
    else if k = "back"
        if m.introManage
            m.introManage = false
        else if m.introBack <> invalid
            introFinish(m.introBack)
            return
        else
            confirmExit()
            return
        end if
    else
        return
    end if
    introDraw()
end sub

sub profilePick(id as String)
    p = pfGet(id)
    if p = invalid then return
    ' 5.0: a profile with its own PIN asks for it before it opens (hash: SHA-256 hex of "cable-pin:" + id + ":" + pin, like the web)
    if cbStr(p.lock) <> ""
        m.pendPick = id
        modalPin("Enter PIN", "Enter the PIN for " + cbStr(p.name) + ".", "pfUnlock")
        return
    end if
    profilePickGo(id)
end sub

sub profilePickGo(id as String)
    cur = pfCur()
    p = pfGet(id)
    if p = invalid then return
    if cbTrue(cur.kids) and not cbTrue(p.kids) and m.pf.pin <> "" and cur.id <> id
        m.pendPick = id
        modalPin("Parent PIN", "Leaving the Kids profile needs the parent PIN.", "pfLeaveKids")
        return
    end if
    profileSwitch(id)
    introWelcome()
end sub

sub profileSwitch(id as String)
    m.pf.act = id
    pfSave()
    m.devset.lastpf = id
    devSave()
    pdLoad()
    themeSet(m.pset.theme)
    m.kidOk = invalid
    restyleSoft()
end sub

' theme/logo change while the intro is up (no screens to rebuild yet)
sub restyleSoft()
    m.accCache = invalid
    applyBg()
    m.fontCache = {}
    clearKids(m.scrRoot)
    m.scr = {}
    navDestroy()
    liveDestroyOverlays()
    if m.introG <> invalid
        m.introG = m.scrRoot.createChild("Group")
        m.introPick = invalid
        m.introLogo = mkPoster(m.introG, logoUri(), 768, 218, 384, 126)
    end if
end sub

sub introWelcome()
    m.introStep = "welcome"
    if m.introPick <> invalid then m.introG.removeChild(m.introPick)
    m.introPick = invalid
    if m.introLogo <> invalid then m.introLogo.visible = false
    p = pfCur()
    g = m.introG.createChild("Group")
    m.introPick = g
    mkShape(g, "r22", 875, 357, 170, 170, cbCol(cbStr(p.col)))
    mkEmoji(g, "av" + Int(cbNum(p.av)).toStr(), 875 + 34, 357 + 34, 102)
    mkLbl(g, "Welcome back,", 0, 560, 1920, 54, "h", 600, 40, tc("txt2"), "center")
    mkLbl(g, p.name, 0, 614, 1920, 109, "h", 900, 96, tc("txt"), "center")
    g.opacity = 0
    tween(g, "opacity", 0.0, 1.0, 0.3, "linear")
    introTimer(1.7, "introWelcomeDone")
end sub

sub introWelcomeDoneRun()
    if m.CH = invalid
        ' still loading the lineup: wait here, introLineup() continues
        m.introWaiting = true
        if m.introPick <> invalid then mkLbl(m.introPick, "Loading channels" + Chr(8230), 0, 760, 1920, 30, "b", 600, 21, tc("mut"), "center")
        return
    end if
    st = "home"
    if m.pset.start = "tv" then st = "tv"
    if m.pset.start = "guide" then st = "guide"
    if m.pset.start = "od" then st = "od"
    if m.introBack <> invalid then st = m.introBack
    introFinish(st)
end sub

sub introFinish(st as String)
    m.introBack = invalid
    if m.introG <> invalid then m.scrRoot.removeChild(m.introG)
    m.introG = invalid
    m.introPick = invalid
    m.introLogo = invalid
    m.introStep = ""
    m.mode = ""
    tickerSync()
    if st = "tv"
        tuneStart()
    else
        go(st)
    end if
    wizSortMaybe()
    wnMaybe()
end sub

' Data.brs: the lineup arrived (ok) or failed
sub introLineup(ok as Boolean)
    if not ok
        if m.introStep = "pick" then introDraw()
        m.guideRetry = CreateObject("roSGNode", "Timer")
        m.guideRetry.duration = 8
        m.guideRetry.observeField("fire", "loadGuide")
        m.guideRetry.control = "start"
        return
    end if
    m.guideErr = ""
    featuresLineup()
    if cbTrue(m.introWaiting)
        m.introWaiting = false
        introWelcomeDone()
    end if
end sub

' ---------- profiles: add / edit (profiles.js editor) ----------
sub profileNew()
    if m.pf.list.count() >= 8 then return
    m.pf.n = cbNum(m.pf.n) + 1
    id = "p" + Int(m.pf.n).toStr() + Int(Rnd(0) * 1000).toStr()
    k = m.pf.list.count()
    p = {id: id, name: "Profile " + (k + 1).toStr(), av: (k * 3 + 1) mod 20, col: m.COL[k mod 8], kids: false, isNew: true}
    profileEditOpen(p)
end sub

sub profileEdit(id as String)
    p = pfGet(id)
    if p = invalid then return
    if cbStr(p.lock) <> "" and not cbTrue(m.pfEditOk)
        m.pendEdit = id
        modalPin("Enter PIN", "Enter the PIN for " + cbStr(p.name) + " to edit it.", "pfEditUnlock")
        return
    end if
    m.pfEditOk = false
    c = {}
    for each k in p
        c[k] = p[k]
    end for
    profileEditOpen(c)
end sub

sub profileEditOpen(p as Object)
    modalCustom("pfEdit", pfEditDraw, pfEditKey, {p: p, r: 0, c: 0})
end sub

function pfEditRows(md as Object) as Object
    rows = [1, 4, 2, 2, 9, 9, 2, 8, 1]
    b = 2
    if not cbTrue(md.p.isNew) and md.p.id <> m.pf.list[0].id then b = 3
    rows.push(b)
    return rows
end function

sub pfEditDraw(md as Object)
    g = md.body
    p = md.p
    x = 679
    y = 21
    mkShape(g, "r22", x, y, 562, 1038, "0x161B2BFF")
    mkLbl(g, "Edit profile", x + 32, y + 30, 500, 44, "b", 800, 32, "0xFFFFFFFF")
    mkShape(g, "r15", x + 32, y + 83, 72, 72, cbCol(cbStr(p.col)))
    if pfAvUrl(p) <> ""
        mkLbl(g, pfInitial(p), x + 32, y + 83, 72, 72, "b", 800, 32, "0xFFFFFFFF", "center", "center")
        mkPoster(g, pfAvUrl(p), x + 36, y + 87, 64, 64, "scaleToFit")
    else
        mkEmoji(g, "av" + Int(cbNum(p.av)).toStr(), x + 44, y + 95, 48)
    end if
    foc = (md.r = 0)
    if foc then mkSurf(g, "focus", x + 116, y + 85, 424, 68)
    mkShape(g, "r12", x + 118, y + 87, 420, 64, "0x0B0E18FF")
    mkLbl(g, p.name, x + 140, y + 87, 380, 64, "b", 400, 24, "0xFFFFFFFF", "left", "center")
    names = ["Mom", "Dad", "Kids", "Guest", "Family", "Profile " + (m.pf.list.count() + 1).toStr()]
    cx = x + 32
    cy = y + 174
    for i = 0 to 5
        if i = 4
            cx = x + 32
            cy = cy + 83
        end if
        r = 1
        cc = i
        if i >= 4
            r = 2
            cc = i - 4
        end if
        w = textW(names[i], "b", 700, 24) + 56
        f = (md.r = r and md.c = cc)
        if f
            mkSurf(g, "focus", cx, cy, w, 64)
            mkLbl(g, names[i], cx, cy, w, 64, "b", 700, 24, tc("focus"), "center", "center")
        else
            mkShape(g, "pill32", cx, cy, w, 64, "0x232A40FF")
            mkLbl(g, names[i], cx, cy, w, 64, "b", 700, 24, "0xFFFFFFFF", "center", "center")
        end if
        cx = cx + w + 14
    end for
    ' 5.0: avatar packs (the same avatar ids as the web) and an optional PIN for this profile
    ol = ["Choose avatar", "PIN lock: Off"]
    if cbStr(p.lock) <> "" then ol[1] = "PIN lock: On"
    ox = x + 32
    for i = 0 to 1
        w = textW(ol[i], "b", 700, 22) + 48
        f = (md.r = 3 and md.c = i)
        if f
            mkSurf(g, "focus", ox, y + 352, w, 60)
            mkLbl(g, ol[i], ox, y + 352, w, 60, "b", 700, 22, tc("focus"), "center", "center")
        else
            mkShape(g, "pill32", ox, y + 352, w, 60, "0x232A40FF")
            mkLbl(g, ol[i], ox, y + 352, w, 60, "b", 700, 22, "0xFFFFFFFF", "center", "center")
        end if
        ox = ox + w + 14
    end for
    an = "Emoji below, or a picture from the avatar packs."
    if pfAvUrl(p) <> "" then an = "Picture avatar chosen. Pick an emoji below to go back."
    mkLbl(g, an, x + 32, y + 420, 498, 30, "b", 400, 18, "0xC9CEDCFF")
    mkLbl(g, "AVATAR", x + 32, y + 464, 400, 24, "b", 400, 18, "0x8C93A8FF")
    for i = 0 to 19
        r = 4 + Int(i / 9)
        cc = i mod 9
        ax = x + 32 + cc * 55
        ay = y + 494 + (r - 4) * 55
        f = (md.r = r and md.c = cc)
        if f then mkSurf(g, "focus", ax, ay, 46, 46)
        bc = "0x232A40FF"
        if Int(cbNum(p.av)) = i then bc = "0x3A4466FF"
        mkShape(g, "r12", ax + 2 * b2i(f), ay + 2 * b2i(f), 46 - 4 * b2i(f), 46 - 4 * b2i(f), bc)
        mkEmoji(g, "av" + i.toStr(), ax + 5, ay + 5, 36)
    end for
    mkLbl(g, "COLOR", x + 32, y + 671, 400, 24, "b", 400, 18, "0x8C93A8FF")
    for i = 0 to 7
        sx = x + 32 + i * 55
        sy = y + 700
        f = (md.r = 7 and md.c = i)
        if f or cbStr(p.col) = m.COL[i] then mkSurf(g, "focus", sx, sy, 46, 46)
        mkShape(g, "r12", sx + 2, sy + 2, 42, 42, cbCol(m.COL[i]))
    end for
    f = (md.r = 8)
    if f then mkSurf(g, "focus", x + 32, y + 755, 498, 124)
    mkShape(g, "r15", x + 32 + 2 * b2i(f), y + 755 + 2 * b2i(f), 498 - 4 * b2i(f), 124 - 4 * b2i(f), "0x232A40FF")
    mkLbl(g, "Kids profile", x + 64, y + 772, 360, 40, "b", 800, 27, "0xFFFFFFFF")
    mkPara(g, "Only kid-friendly channels and On Demand. Leaving it needs the parent PIN.", x + 57, y + 815, 340, 56, "b", 400, 18, "0xC9CEDCFF", 2)
    tg = "OFF"
    tcol = "0x2A3149FF"
    if cbTrue(p.kids)
        tg = "ON"
        tcol = "0x3DDC97FF"
    end if
    mkShape(g, "pill", x + 442, y + 800, 64, 34, tcol)
    mkLbl(g, tg, x + 442, y + 800, 64, 34, "b", 800, 18, "0xFFFFFFFF", "center", "center")
    bl = ["Save", "Cancel", "Delete"]
    rows = pfEditRows(md)
    bx = x + 32
    for i = 0 to rows[9] - 1
        w = textW(bl[i], "b", 700, 24) + 56
        f = (md.r = 9 and md.c = i)
        if f then mkSurf(g, "focus", bx, y + 910, w, 66)
        bc = "0x232A40FF"
        if i = 0 then bc = "0xE8173FFF"
        mkShape(g, "pill32", bx + 2 * b2i(f), y + 910 + 2 * b2i(f), w - 4 * b2i(f), 66 - 4 * b2i(f), bc)
        mkLbl(g, bl[i], bx, y + 910, w, 66, "b", 700, 24, "0xFFFFFFFF", "center", "center")
        bx = bx + w + 14
    end for
    note = "Changes are saved on this Roku."
    if p.id = m.pf.list[0].id then note = "This is the main profile. It holds this device" + Chr(8217) + "s original favorites, recordings and history, so it can" + Chr(8217) + "t be deleted."
    mkPara(g, note, x + 32, y + 990, 498, 46, "b", 400, 18, "0xC9CEDCFF", 2)
end sub

function pfEditKey(md as Object, k as String) as Boolean
    rows = pfEditRows(md)
    p = md.p
    if k = "up" and md.r > 0
        md.r = md.r - 1
        if md.c >= rows[md.r] then md.c = rows[md.r] - 1
    else if k = "down" and md.r < rows.count() - 1
        md.r = md.r + 1
        if md.c >= rows[md.r] then md.c = rows[md.r] - 1
    else if k = "left" and md.c > 0
        md.c = md.c - 1
    else if k = "right" and md.c < rows[md.r] - 1
        md.c = md.c + 1
    else if k = "ok"
        if md.r = 0
            modalKbd("Profile name", "", p.name, "pfName", {max: 20})
            return true
        else if md.r = 1 or md.r = 2
            names = ["Mom", "Dad", "Kids", "Guest", "Family", "Profile " + (m.pf.list.count() + 1).toStr()]
            i = md.c
            if md.r = 2 then i = 4 + md.c
            p.name = names[i]
            if i = 2 then p.kids = true
        else if md.r = 3
            if md.c = 0
                avPickOpen(md)
            else
                pfPinMenu(md)
            end if
            return true
        else if md.r >= 4 and md.r <= 6
            p.av = (md.r - 4) * 9 + md.c
            ' an emoji replaces a picture avatar
            p.avi = ""
            p.avs = ""
        else if md.r = 7
            p.col = m.COL[md.c]
        else if md.r = 8
            p.kids = not (cbTrue(p.kids))
        else if md.r = 9
            if md.c = 0
                pfEditSave(md)
            else if md.c = 1
                modalDone(-1, invalid)
            else
                modalChoose("Delete " + p.name + "?", "Their favorites, recordings, reminders and history on this Roku are deleted too.", ["Cancel", "Delete"], "pfDel")
            end if
            return true
        end if
    else if k = "back"
        return false
    else
        return true
    end if
    modalDraw(md)
    return true
end function

sub pfEditSave(md as Object)
    p = md.p
    if cbTrue(p.kids) and m.pf.pin = ""
        m.pfPendSave = md
        modalPin("Set a parent PIN", "Kids profiles need a parent PIN to leave them. Choose 4 digits.", "pfSetPin")
        return
    end if
    isNew = (cbTrue(p.isNew))
    p.Delete("isNew")
    if isNew
        m.pf.list.push(p)
    else
        for i = 0 to m.pf.list.count() - 1
            if m.pf.list[i].id = p.id then m.pf.list[i] = p
        end for
    end if
    pfSave()
    modalDone(0, invalid)
    if p.id = m.pf.act then restyleSoft()
    if m.introG <> invalid then introDraw()
end sub

' modal results for this module (called from featureModalDone)
sub introModalDone(action as String, choice as Integer, value as Dynamic)
    md = modalTop()
    if action = "pfName" and choice = 0 and md <> invalid and md.action = "pfEdit"
        v = cbStr(value).Trim()
        if v <> "" then md.p.name = Left(v, 20)
        modalDraw(md)
    else if action = "pfDel" and choice = 1 and md <> invalid and md.action = "pfEdit"
        id = md.p.id
        modalPop()
        out = []
        for each p in m.pf.list
            if p.id <> id then out.push(p)
        end for
        m.pf.list = out
        cbRegDel("cable3", "p_" + id)
        if m.pf.act = id then profileSwitch(m.pf.list[0].id)
        pfSave()
        m.introSel = 0
        if m.introG <> invalid then introDraw()
    else if action = "pfSetPin" and choice = 0
        m.pf.pin = cbPinHash("cable-kpin:", cbStr(value))
        pfSave()
        if m.pfPendSave <> invalid
            s = m.pfPendSave
            m.pfPendSave = invalid
            pfEditSave(s)
        end if
    else if action = "pfUnlock" and choice = 0
        p = pfGet(cbStr(m.pendPick))
        if p <> invalid and pfPinHash(p.id, cbStr(value)) = cbStr(p.lock)
            profilePickGo(p.id)
        else
            toast("Wrong PIN")
        end if
    else if action = "pfEditUnlock" and choice = 0
        p = pfGet(cbStr(m.pendEdit))
        if p <> invalid and pfPinHash(p.id, cbStr(value)) = cbStr(p.lock)
            m.pfEditOk = true
            profileEdit(p.id)
        else
            toast("Wrong PIN")
        end if
    else if action = "pfSetPpin" and choice = 0 and md <> invalid and md.action = "pfEdit"
        v = cbStr(value)
        if Len(v) = 4
            md.p.lock = pfPinHash(md.p.id, v)
            toast("PIN set for " + cbStr(md.p.name) + ". Press Save to keep it.")
        end if
        modalDraw(md)
    else if action = "pfPinMenu" and md <> invalid and md.action = "pfEdit"
        if choice = 1
            modalPin("New PIN", "Choose 4 digits for " + cbStr(md.p.name) + ".", "pfSetPpin")
        else if choice = 2
            md.p.lock = ""
            modalDraw(md)
        end if
    else if action = "pfLeaveKids" and choice = 0
        if cbPinHash("cable-kpin:", cbStr(value)) = m.pf.pin
            profileSwitch(m.pendPick)
            introWelcome()
        else
            toast("Wrong PIN")
        end if
    end if
end sub

' ---------- Wizarding Week intro (4.2.0 rebuild, until 2027-01-02 11:59 PM ET; web beta/intro.js wand branch) ----------
' A wand waves and twists through the air leaving a trail of gold light, flicks, and the wizarding Cable logo
' materializes in a burst of sparks with a warm glow; then it glides up for "Who's watching?". ~2.85 s like the
' bouncing logo, any key skips (introSkip). Reduce motion = On: the logo just fades in.
sub introWand()
    st = m.introG.createChild("Group")
    st.id = "introStage"
    m.introStage = st
    ' the logo: outer group = final place/size (glides up), inner group = materialize scale about its centre
    lgO = st.createChild("Group")
    lgO.id = "introLgG"
    lgO.translation = [672.0, 444.0]
    m.introLgG = lgO
    m.introLogo = lgO
    gl = mkPoster(lgO, "pkg:/images/wiz/glow.png", -112, -304, 800, 800, "scaleToFill")
    gl.id = "wzGlow"
    gl.opacity = 0
    lgI = lgO.createChild("Group")
    lgI.id = "wzLgI"
    lgI.scaleRotateCenter = [288.0, 96.0]
    lgI.opacity = 0
    mkPoster(lgI, logoUri(), 0, 0, 576, 193)
    if cbStr(m.pset.rm) = "on"
        animKeys(lgI, "opacity", [0.0, 1.0], [0.0, 1.0], 0.7, 0.1)
        animKeys(lgO, "translation", [0.0, 1.0], [[672.0, 444.0], [768.0, 218.0]], 0.01, 1.2)
        animKeys(lgO, "scale", [0.0, 1.0], [[1.0, 1.0], [0.6667, 0.6667]], 0.01, 1.2)
        introTimer(1.3, "introPicker")
        return
    end if
    ' the wand: a group at the grip (pivot) holding the 720 x 54 wand drawn from its handle end
    wg = st.createChild("Group")
    wg.id = "wzWand"
    wp = mkPoster(wg, "pkg:/images/wiz/wand.png", -30, -27, 720, 54, "scaleToFill")
    tk = [0.0, 0.10, 0.28, 0.46, 0.62, 0.78, 0.90, 1.0]
    px = [-500.0, -300.0, 150.0, 460.0, 310.0, 420.0, 380.0, 380.0]
    py = [1040.0, 950.0, 800.0, 650.0, 760.0, 710.0, 730.0, 750.0]
    pa = [10.0, 15.0, 38.0, 8.0, 40.0, 14.0, 42.0, 22.0]
    D = 1.45
    tv = []
    rv = []
    for i = 0 to tk.count() - 1
        tv.push([px[i], py[i]])
        rv.push(pa[i] * 0.0174533)
    end for
    wg.translation = tv[0]
    wg.rotation = rv[0]
    wg.opacity = 0
    animKeys(wg, "translation", tk, tv, D, 0.15)
    animKeys(wg, "rotation", tk, rv, D, 0.15)
    animKeys(wg, "opacity", [0.0, 0.1, 1.0], [0.0, 1.0, 1.0], D, 0.15)
    ' the trail: a spark at the tip's place every 1/22 of the wave, lit as the tip passes
    n = 22
    for j = 1 to n
        f = 0.08 + 0.92 * j / n
        k = 0
        while k < tk.count() - 2 and f > tk[k + 1]
            k = k + 1
        end while
        u = (f - tk[k]) / (tk[k + 1] - tk[k])
        x = px[k] + (px[k + 1] - px[k]) * u
        y = py[k] + (py[k + 1] - py[k]) * u
        a = (pa[k] + (pa[k + 1] - pa[k]) * u) * 0.0174533
        tx = x + 690 * Cos(a)
        ty = y - 690 * Sin(a)
        sz = 22 + (j mod 3) * 6
        sp = mkPoster(st, "pkg:/images/wiz/spark.png", tx - sz / 2, ty - sz / 2, sz, sz, "scaleToFill")
        sp.opacity = 0
        animKeys(sp, "opacity", [0.0, 0.08, 1.0], [0.0, 1.0, 0.0], 0.9, 0.15 + f * D)
        animKeys(sp, "translation", [0.0, 1.0], [[tx - sz / 2, ty - sz / 2], [tx - sz / 2 + (j mod 5 - 2) * 4, ty - sz / 2 + 22]], 0.9, 0.15 + f * D)
    end for
    ' the flick: burst of sparks, glow, the logo materializes; the wand slips away
    t1 = 0.15 + D
    cx = 960.0
    cy = 540.0
    for j = 0 to 15
        a = j * 6.2832 / 16 + (j mod 3) * 0.12
        r = 300 + (j mod 4) * 40
        sp = mkPoster(st, "pkg:/images/wiz/spark.png", cx - 16, cy - 16, 32, 32, "scaleToFill")
        sp.opacity = 0
        animKeys(sp, "translation", [0.0, 1.0], [[cx - 16 + 60 * Cos(a), cy - 16 + 30 * Sin(a)], [cx - 16 + r * Cos(a), cy - 16 + r * 0.55 * Sin(a)]], 0.9, t1)
        animKeys(sp, "opacity", [0.0, 0.1, 1.0], [0.0, 1.0, 0.0], 0.9, t1)
    end for
    animKeys(gl, "opacity", [0.0, 0.35, 1.0], [0.0, 0.9, 0.5], 1.1, t1)
    animKeys(lgI, "opacity", [0.0, 0.4, 1.0], [0.0, 1.0, 1.0], 0.8, t1)
    animKeys(lgI, "scale", [0.0, 0.7, 1.0], [[0.86, 0.86], [1.03, 1.03], [1.0, 1.0]], 0.8, t1)
    animKeys(wg, "opacity", [0.0, 1.0], [1.0, 0.0], 0.5, t1 + 0.35)
    animKeys(wg, "translation", [0.0, 1.0], [[380.0, 750.0], [300.0, 900.0]], 0.5, t1 + 0.35)
    ' glide up to where the picker wants it (384 x 126 at 768, 218)
    animKeys(lgO, "translation", [0.0, 1.0], [[672.0, 444.0], [768.0, 218.0]], 0.55, 2.35)
    animKeys(lgO, "scale", [0.0, 1.0], [[1.0, 1.0], [0.6667, 0.6667]], 0.55, 2.35)
    animKeys(gl, "opacity", [0.0, 1.0], [0.5, 0.0], 0.4, 2.35)
    introTimer(2.85, "introPicker")
end sub

' ---------- 5.0 profile PIN + avatar packs ----------
' SHA-256 hex of "cable-pin:" + profileId + ":" + pin (the web app uses the same string, so a synced PIN works on both)
function pfPinHash(id as String, pin as String) as String
    ba = CreateObject("roByteArray")
    ba.FromAsciiString("cable-pin:" + id + ":" + pin)
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    return LCase(d.Process(ba))
end function

' a picture avatar's 128 px image: the url saved when it was picked here, else built from the web's avatar id
' ("<pack>.<slug>" -> preview/avatars/<pack>/<slug>_sm.png), so an avatar picked on the phone shows after Import
function pfAvUrl(p as Object) as String
    u = cbStr(p.avs)
    if u <> "" then return u
    id = cbStr(p.avi)
    k = Instr(1, id, ".")
    if k > 1 then return m.site + "preview/avatars/" + Left(id, k - 1) + "/" + Mid(id, k + 1) + "_sm.png"
    return ""
end function

function pfInitial(p as Object) as String
    n = cbStr(p.name).Trim()
    if n = "" then return "?"
    return UCase(Left(n, 1))
end function

sub pfPinMenu(md as Object)
    if cbStr(md.p.lock) = ""
        modalPin("Set a PIN", "4 digits. Cable asks for it whenever someone opens " + cbStr(md.p.name) + ".", "pfSetPpin")
    else
        modalChoose("PIN lock", cbStr(md.p.name) + " asks for a PIN before it opens.", ["Keep PIN", "Change PIN", "Remove PIN"], "pfPinMenu")
    end if
end sub

' avatar packs: preview/config/avatars.json [{pack, title, items: [{id, name, src, src_small}]}]; one row per pack
sub avPickOpen(md as Object)
    m.avEdit = md
    if cbTrue(m.avPacksKids) <> cbTrue(md.p.kids) then m.avPacks = invalid
    m.avPacksKids = cbTrue(md.p.kids)
    if m.avPacks <> invalid and m.avPacks.count() > 0
        avPickShow()
        return
    end if
    toast("Loading avatars" + Chr(8230), 1500)
    fetchJson(m.site + "preview/config/avatars.json", "avpacks", "onAvPacks")
end sub

sub onAvPacksRun(ev as Object)
    t = takeTask(ev)
    packs = []
    d = invalid
    base = m.site + "preview/"
    if t <> invalid and t.error = ""
        d = t.arr
        ' preview/config/avatars.json: {base, packs: [{pack, title, kids, items: [{id, name, src, src_small}]}]}, paths relative to base
        if d = invalid and type(t.obj) = "roAssociativeArray"
            d = t.obj.packs
            if cbStr(t.obj.base) <> "" then base = cbStr(t.obj.base)
        end if
    end if
    if Right(base, 1) <> "/" then base = base + "/"
    kidsOnly = false
    ed = m.avEdit
    if ed <> invalid and cbTrue(ed.p.kids) then kidsOnly = true
    if type(d) = "roArray"
        for each pk in d
            if type(pk) = "roAssociativeArray" and type(pk.items) = "roArray" and (not kidsOnly or cbTrue(pk.kids))
                its = []
                for each a in pk.items
                    if type(a) = "roAssociativeArray" and cbStr(a.id) <> ""
                        u = cbStr(a.src_small)
                        if u = "" then u = cbStr(a.src)
                        if u <> "" and Left(u, 1) = "/"
                            u = m.site + Mid(u, 2)
                        else if u <> "" and Left(u, 4) <> "http"
                            u = base + u
                        end if
                        if u <> "" then its.push({id: cbStr(a.id), n: cbStr(a.name), u: u})
                    end if
                end for
                ti = cbStr(pk.title)
                if ti = "" then ti = cbStr(pk.pack)
                if its.count() > 0 then packs.push({t: ti, items: its})
            end if
        end for
    end if
    if packs.count() = 0
        toast("Avatar packs aren" + Chr(8217) + "t available right now. The emoji avatars still work.", 3500)
        return
    end if
    m.avPacks = packs
    if m.avEdit <> invalid and modalTop() <> invalid and modalTop().action = "pfEdit" then avPickShow()
end sub

sub avPickShow()
    modalCustom("avPick", avPickDraw, avPickKey, {r: 0, c: 0, top: 0, off: {}})
end sub

sub avPickDraw(md as Object)
    g = md.body
    mkRect(g, 0, 0, 1920, 1080, cbAlpha(tc("bg"), 0.96))
    mkLbl(g, "Choose an avatar", 120, 70, 1200, 60, "h", 800, 44, tc("txt"))
    mkLbl(g, "OK picks it " + Chr(183) + " Back keeps the current one", 120, 132, 1200, 34, "b", 600, 22, tc("mut"))
    packs = m.avPacks
    y = 200
    for r = md.top to packs.count() - 1
        if y > 900 then exit for
        pk = packs[r]
        mkLbl(g, pk.t, 120, y, 1400, 40, "b", 700, 28, tc("txt"))
        off = 0
        if md.off[r.toStr()] <> invalid then off = md.off[r.toStr()]
        x = 120
        for i = off to pk.items.count() - 1
            if x > 1700 then exit for
            a = pk.items[i]
            foc = (r = md.r and i = md.c)
            if foc then mkSurf(g, "focus", x, y + 50, 140, 140)
            mkShape(g, "r22", x + 6, y + 56, 128, 128, tc("bg"))
            mkPoster(g, a.u, x + 6, y + 56, 128, 128, "scaleToFit")
            if foc then mkLbl(g, a.n, x - 30, y + 196, 200, 28, "b", 600, 18, tc("txt"), "center")
            x = x + 160
        end for
        y = y + 250
    end for
end sub

function avPickKey(md as Object, k as String) as Boolean
    packs = m.avPacks
    if packs = invalid or packs.count() = 0 then return false
    n = packs[md.r].items.count()
    if k = "left" and md.c > 0
        md.c = md.c - 1
    else if k = "right" and md.c < n - 1
        md.c = md.c + 1
    else if k = "up" and md.r > 0
        md.r = md.r - 1
    else if k = "down" and md.r < packs.count() - 1
        md.r = md.r + 1
    else if k = "ok"
        a = packs[md.r].items[md.c]
        ed = m.avEdit
        modalDone(0, invalid)
        if ed <> invalid
            ed.p.avi = a.id
            ed.p.avs = a.u
            if modalTop() <> invalid and modalTop().action = "pfEdit" then modalDraw(modalTop())
        end if
        return true
    else if k = "back"
        return false
    else
        return true
    end if
    if md.c >= packs[md.r].items.count() then md.c = packs[md.r].items.count() - 1
    ' keep the focused row and tile on screen (3 rows, 10 tiles)
    if md.r < md.top then md.top = md.r
    if md.r > md.top + 2 then md.top = md.r - 2
    key = md.r.toStr()
    off = 0
    if md.off[key] <> invalid then off = md.off[key]
    if md.c < off then off = md.c
    if md.c > off + 9 then off = md.c - 9
    md.off[key] = off
    modalDraw(md)
    return true
end function
