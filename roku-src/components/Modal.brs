' Cable Roku 3.0 modals (web #dlg, option sheets, the on-screen keyboard, PIN pad and the feature panels).
' m.modals is a stack. Each modal: {kind, action, g, ...}. When one finishes, modalDone() pops it and calls
' onModalDone(action, choice, value) in MainScene (which hands it to featureModalDone()).
' kinds: choose (title, message, buttons) | list (option sheet) | kbd (typed text) | pin (4 digits) | custom (a
' feature draws itself: md.draw(md) builds into md.body, md.key(md, k) handles keys and returns true to keep it open)

function modalPush(md as Object) as Object
    md.g = m.modRoot.createChild("Group")
    md.dim = mkDim(md.g)
    md.body = md.g.createChild("Group")
    if md.sel = invalid then md.sel = 0
    m.modals.push(md)
    modalDraw(md)
    p5FocusSync()
    return md
end function

function modalTop() as Dynamic
    if m.modals.count() = 0 then return invalid
    return m.modals[m.modals.count() - 1]
end function

sub modalPop()
    md = m.modals.Pop()
    if md <> invalid and md.g <> invalid then m.modRoot.removeChild(md.g)
    p5FocusSync()
end sub

sub modalCloseAll()
    while m.modals.count() > 0
        modalPop()
    end while
end sub

sub modalDone(choice as Integer, value as Dynamic)
    md = modalTop()
    if md = invalid then return
    modalPop()
    onModalDone(md.action, choice, value)
end sub

sub modalDraw(md as Object)
    clearKids(md.body)
    if md.kind = "choose"
        chooseDraw(md)
    else if md.kind = "list"
        listDraw(md)
    else if md.kind = "kbd"
        kbdDraw(md)
    else if md.kind = "pin"
        pinDraw(md)
    else if md.kind = "custom"
        f = md.draw
        f(md)
    end if
end sub

sub modalKey(k as String)
    md = modalTop()
    if md = invalid then return
    if md.kind = "choose"
        chooseKey(md, k)
    else if md.kind = "list"
        listKey(md, k)
    else if md.kind = "kbd"
        kbdKey(md, k)
    else if md.kind = "pin"
        pinKey(md, k)
    else if md.kind = "custom"
        f = md.key
        keep = f(md, k)
        if not keep and modalTop() <> invalid and modalTop().action = md.action and k = "back" then modalDone(-1, invalid)
    end if
end sub

sub modalType(ch as String)
    md = modalTop()
    if md = invalid then return
    if md.kind = "kbd"
        kbdPut(md, ch)
    else if md.kind = "pin"
        a = Asc(ch)
        if a >= 48 and a <= 57 then pinKey(md, ch)
    end if
end sub

' panel frame shared by every modal: returns the inner origin
function modalFrame(md as Object, w as Double, h as Double, title as String, sub1 as String) as Object
    x = Int((1920 - w) / 2)
    y = Int((1080 - h) / 2)
    mkSurf(md.body, "panel", x, y, w, h)
    if title <> "" then mkLbl(md.body, title, x + 40, y + 34, w - 80, 0, "h", 700, 34, tc("txt"))
    yy = y + 34
    if title <> "" then yy = yy + 52
    if sub1 <> ""
        l = mkPara(md.body, sub1, x + 40, yy, w - 80, 0, "b", 400, 21, tc("txt2"), 6)
        r = l.boundingRect()
        yy = yy + r.height + 14
    end if
    return {x: x, y: y, w: w, h: h, cy: yy + 8}
end function

' ---------- choose: web #dlg (title, text, a row of buttons) ----------
sub modalChoose(title as String, msg as String, buttons as Object, action as String, sel = 0 as Integer)
    modalPush({kind: "choose", title: title, msg: msg, buttons: buttons, action: action, sel: sel})
end sub

sub modalInfo(title as String, msg as String)
    modalChoose(title, msg, ["OK"], "info")
end sub

sub chooseDraw(md as Object)
    w = 1000
    tl = mkPara(m.top, md.msg, 0, 0, w - 80, 0, "b", 400, 21, tc("txt2"))
    r = tl.boundingRect()
    m.top.removeChild(tl)
    h = 34 + 52 + r.height + 40 + 64 + 40
    if md.title = "" then h = h - 52
    if h < 260 then h = 260
    if h > 960 then h = 960
    f = modalFrame(md, w, h, md.title, md.msg)
    bx = f.x + 40
    by = f.y + f.h - 40 - 64
    for i = 0 to md.buttons.count() - 1
        b = mkBtn(md.body, md.buttons[i], bx, by, 64, i = md.sel, i = 0)
        bx = bx + b.w + 14
    end for
end sub

sub chooseKey(md as Object, k as String)
    if k = "left" and md.sel > 0
        md.sel = md.sel - 1
        modalDraw(md)
    else if k = "right" and md.sel < md.buttons.count() - 1
        md.sel = md.sel + 1
        modalDraw(md)
    else if k = "ok"
        modalDone(md.sel, md.buttons[md.sel])
    else if k = "back"
        modalDone(-1, invalid)
    end if
end sub

' ---------- list: an option sheet (Settings choices, program options, the remote's menus) ----------
' items: [{l, v (right side text), on (checkmark), lock (Perks), hd (section header, not selectable)}]
sub modalList(title as String, sub1 as String, items as Object, action as String, sel = -1 as Integer)
    if sel < 0
        sel = 0
        for i = 0 to items.count() - 1
            if cbTrue(items[i].on) then sel = i
        end for
    end if
    while sel < items.count() - 1 and items[sel].hd <> invalid
        sel = sel + 1
    end while
    modalPush({kind: "list", title: title, msg: sub1, items: items, action: action, sel: sel, top: 0})
end sub

sub listDraw(md as Object)
    n = md.items.count()
    vis = 9
    if n < vis then vis = n
    w = 900
    subH = 0
    if md.msg <> ""
        tl = mkPara(m.top, md.msg, 0, 0, w - 80, 0, "b", 400, 21, tc("txt2"), 6)
        subH = tl.boundingRect().height + 14
        m.top.removeChild(tl)
    end if
    h = 34 + 52 + subH + 8 + vis * 74 + 30
    f = modalFrame(md, w, h, md.title, md.msg)
    if md.sel < md.top then md.top = md.sel
    if md.sel >= md.top + vis then md.top = md.sel - vis + 1
    y = f.cy
    for i = md.top to md.top + vis - 1
        if i >= n then exit for
        it = md.items[i]
        if it.hd <> invalid
            mkLbl(md.body, UCase(cbStr(it.hd)), f.x + 44, y + 30, w - 88, 30, "b", 700, 17, tc("mut"))
        else
            foc = (i = md.sel)
            nm = "li"
            if foc then nm = "liF"
            mkSurf(md.body, nm, f.x + 40, y, w - 80, 64)
            col = tc("li")
            if foc then col = tc("liF")
            lab = cbStr(it.l)
            if cbTrue(it.lock) and not perksOn() then lab = lab + "  " + Chr(183) + "  Perks"
            if cbTrue(it.on) then lab = Chr(10003) + "  " + lab
            mkLbl(md.body, lab, f.x + 64, y, w - 380, 64, "b", 600, 22, col, "left", "center")
            if it.v <> invalid
                vc = tc("liV")
                if not foc then vc = tc("txt2")
                mkLbl(md.body, cbStr(it.v), f.x + w - 360, y, 296, 64, "b", 500, 20, vc, "right", "center")
            end if
        end if
        y = y + 74
    end for
    if md.top > 0 then mkLbl(md.body, Chr(9650), f.x + w - 60, f.cy - 30, 30, 24, "s", 400, 18, tc("mut"), "center")
    if md.top + vis < n then mkLbl(md.body, Chr(9660), f.x + w - 60, f.y + f.h - 30, 30, 24, "s", 400, 18, tc("mut"), "center")
end sub

sub listKey(md as Object, k as String)
    n = md.items.count()
    if k = "up" or k = "down" or k = "rw" or k = "ff"
        d = 1
        if k = "up" or k = "rw" then d = -1
        st = 1
        if k = "rw" or k = "ff" then st = 8
        s = md.sel
        for j = 1 to st
            t = s + d
            while t >= 0 and t < n and md.items[t].hd <> invalid
                t = t + d
            end while
            if t >= 0 and t < n then s = t
        end for
        if s <> md.sel
            md.sel = s
            modalDraw(md)
        end if
    else if k = "ok"
        modalDone(md.sel, md.items[md.sel])
    else if k = "back" or k = "left"
        if k = "left" and cbTrue(md.noLeft) then return
        modalDone(-1, invalid)
    end if
end sub

' ---------- kbd: typed text (profile names, Perks codes, sync codes, your own channel's link) ----------
sub modalKbd(title as String, hint as String, value as String, action as String, opts = invalid as Dynamic)
    md = {kind: "kbd", title: title, msg: hint, val: value, action: action, r: 0, c: 0, lower: false, sym: false, secret: false, max: 60}
    if opts <> invalid
        for each k in opts
            md[k] = opts[k]
        end for
    end if
    modalPush(md)
end sub

function kbdRows(md as Object) as Object
    r = []
    if md.lower
        r.push(["a", "b", "c", "d", "e", "f", "g", "h", "i"])
        r.push(["j", "k", "l", "m", "n", "o", "p", "q", "r"])
        r.push(["s", "t", "u", "v", "w", "x", "y", "z", "0"])
    else
        r.push(["A", "B", "C", "D", "E", "F", "G", "H", "I"])
        r.push(["J", "K", "L", "M", "N", "O", "P", "Q", "R"])
        r.push(["S", "T", "U", "V", "W", "X", "Y", "Z", "0"])
    end if
    r.push(["1", "2", "3", "4", "5", "6", "7", "8", "9"])
    if md.sym then r.push(["-", "_", ".", "/", ":", "?", "=", "&", "@"])
    r.push(["SPACE", "DEL", "CLEAR", "aA", "DONE"])
    return r
end function

sub kbdDraw(md as Object)
    rows = kbdRows(md)
    w = 1500
    h = 34 + 52 + 60 + 100 + rows.count() * 58 + 50
    f = modalFrame(md, w, h, md.title, "")
    if md.msg <> "" then mkPara(md.body, md.msg, f.x + 40, f.y + 86, w - 80, 0, "b", 400, 20, tc("txt2"), 2)
    iy = f.y + 150
    mkShape(md.body, "r15", f.x + 40, iy, w - 80, 74, inBox())
    shown = md.val
    if md.secret
        shown = ""
        for i = 1 to Len(md.val)
            shown = shown + Chr(8226)
        end for
    end if
    mkLbl(md.body, shown + "_", f.x + 64, iy, w - 128, 74, "b", 600, 25, onPg(), "left", "center")
    ky = iy + 96
    for r = 0 to rows.count() - 1
        row = rows[r]
        kx = f.x + 40
        for c = 0 to row.count() - 1
            lab = row[c]
            kw = 144
            if row.count() < 9 then kw = 200
            foc = (r = md.r and c = md.c)
            if foc
                mkSurf(md.body, "focus", kx, ky, kw, 51)
            else
                mkShape(md.body, "r12", kx, ky, kw, 51, pgFill(0.07))
            end if
            col = onPg()
            if foc then col = tc("focus")
            mkLbl(md.body, lab, kx, ky, kw, 51, "b", 700, 20, col, "center", "center")
            kx = kx + kw + 10
        end for
        ky = ky + 58
    end for
end sub

sub kbdPut(md as Object, ch as String)
    if Len(md.val) >= md.max then return
    md.val = md.val + ch
    modalDraw(md)
end sub

sub kbdKey(md as Object, k as String)
    rows = kbdRows(md)
    if k = "up" and md.r > 0
        md.r = md.r - 1
        if md.c >= rows[md.r].count() then md.c = rows[md.r].count() - 1
    else if k = "down" and md.r < rows.count() - 1
        md.r = md.r + 1
        if md.c >= rows[md.r].count() then md.c = rows[md.r].count() - 1
    else if k = "left" and md.c > 0
        md.c = md.c - 1
    else if k = "right" and md.c < rows[md.r].count() - 1
        md.c = md.c + 1
    else if k = "ok"
        lab = rows[md.r][md.c]
        if lab = "SPACE"
            kbdPut(md, " ")
            return
        else if lab = "DEL"
            if Len(md.val) > 0 then md.val = Left(md.val, Len(md.val) - 1)
        else if lab = "CLEAR"
            md.val = ""
        else if lab = "aA"
            md.lower = not md.lower
        else if lab = "DONE"
            modalDone(0, md.val)
            return
        else
            kbdPut(md, lab)
            return
        end if
    else if k = "rw"
        if Len(md.val) > 0 then md.val = Left(md.val, Len(md.val) - 1)
    else if k = "pp"
        modalDone(0, md.val)
        return
    else if k = "back"
        modalDone(-1, invalid)
        return
    else
        return
    end if
    modalDraw(md)
end sub

' ---------- pin: 4 digits (parental controls, leaving a Kids profile) ----------
sub modalPin(title as String, hint as String, action as String)
    modalPush({kind: "pin", title: title, msg: hint, action: action, val: "", sel: 0})
end sub

sub pinDraw(md as Object)
    w = 760
    h = 560
    f = modalFrame(md, w, h, md.title, md.msg)
    x0 = f.x + (w - 4 * 96 - 3 * 20) / 2
    for i = 0 to 3
        mkShape(md.body, "r15", x0 + i * 116, f.cy + 10, 96, 96, inBox())
        t = ""
        if i < Len(md.val) then t = Chr(9679)
        mkLbl(md.body, t, x0 + i * 116, f.cy + 10, 96, 96, "s", 700, 40, onPg(), "center", "center")
    end for
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "DEL", "0", "OK"]
    kx0 = f.x + (w - 3 * 150 - 2 * 12) / 2
    for i = 0 to 11
        r = Int(i / 3)
        c = i mod 3
        x = kx0 + c * 162
        y = f.cy + 130 + r * 62
        if i = md.sel
            mkSurf(md.body, "focus", x, y, 150, 52)
            mkLbl(md.body, keys[i], x, y, 150, 52, "b", 700, 22, tc("focus"), "center", "center")
        else
            mkShape(md.body, "r12", x, y, 150, 52, pgFill(0.07))
            mkLbl(md.body, keys[i], x, y, 150, 52, "b", 700, 22, onPg(), "center", "center")
        end if
    end for
end sub

sub pinKey(md as Object, k as String)
    keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "DEL", "0", "OK"]
    if Len(k) = 1 and Asc(k) >= 48 and Asc(k) <= 57
        if Len(md.val) < 4 then md.val = md.val + k
        if Len(md.val) = 4
            modalDone(0, md.val)
            return
        end if
    else if k = "up" and md.sel >= 3
        md.sel = md.sel - 3
    else if k = "down" and md.sel < 9
        md.sel = md.sel + 3
    else if k = "left" and md.sel mod 3 > 0
        md.sel = md.sel - 1
    else if k = "right" and md.sel mod 3 < 2
        md.sel = md.sel + 1
    else if k = "ok"
        kk = keys[md.sel]
        if kk = "DEL"
            if Len(md.val) > 0 then md.val = Left(md.val, Len(md.val) - 1)
        else if kk = "OK"
            if Len(md.val) = 4
                modalDone(0, md.val)
                return
            end if
        else
            pinKey(md, kk)
            return
        end if
    else if k = "back"
        modalDone(-1, invalid)
        return
    else
        return
    end if
    modalDraw(md)
end sub

' ---------- custom ----------
function modalCustom(action as String, drawFn as Function, keyFn as Function, extra = invalid as Dynamic) as Object
    md = {kind: "custom", action: action, draw: drawFn, key: keyFn}
    if extra <> invalid
        for each k in extra
            md[k] = extra[k]
        end for
    end if
    return modalPush(md)
end function
