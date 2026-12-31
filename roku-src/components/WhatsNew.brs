' ---------- What's New pop-up (4.3.0, 2026-12-30) ----------
' Same notes as the web (version.js): whats_new.json at the site root { version, title, items: [{t, d, list?}], retired, ok }.
' Shown once per "version": after the intro (and the Sorting, if it asks), when no other dialog is open. "Got it" (OK) or
' Back saves the version in registry cable3/wnseen, so it never shows again until whats_new.json gets a new version.
' Offline / fetch failed: the copy bundled in the package (pkg:/data/whats_new.json, copied by tools/build.sh).
' The guide.json "whatsnew" corner card (the Roku 4.2.x path, scripts/build_roku.py) is never shown by this build (Features.brs popupTick).
sub wnMaybe()
    if cbTrue(m.wnAsked) then return
    m.wnAsked = true
    m.wnSeenV = cbStr(cbRegGet("cable3", "wnseen"))
    fetchJson(wnUrl(), "whatsnew", "wnLoaded")
end sub

' 5.0: the Roku has its own notes (roku/v5/whats_new.json, from preview/config/roku-whats-new.json), so the web pop-up and
' the Roku pop-up can say different things; the copy bundled at data/whats_new.json is the offline fallback
function wnUrl() as String
    return p5Base() + "whats_new.json"
end function

function wnBundled() as Dynamic
    j = ParseJson(ReadAsciiFile("pkg:/data/whats_new.json"))
    if type(j) = "roAssociativeArray" then return j
    return invalid
end function

sub wnLoaded(ev as Object)
    t = takeTask(ev)
    d = invalid
    if t <> invalid and t.error = "" and type(t.obj) = "roAssociativeArray" then d = t.obj
    if d = invalid or type(d.items) <> "roArray" then d = wnBundled()
    if d = invalid or type(d.items) <> "roArray" or d.items.count() = 0 then return
    v = cbStr(d.version)
    if v = "" or v = m.wnSeenV then return
    m.wnData = d
    ' give the intro hand-off and the Sorting a moment first
    m.wnT = CreateObject("roSGNode", "Timer")
    m.wnT.duration = 3
    m.wnT.repeat = true
    m.wnT.observeField("fire", "wnTry")
    m.wnT.control = "start"
end sub

sub wnTry()
    if m.wnData = invalid then return
    if m.mode = "intro" or (m.modals <> invalid and m.modals.count() > 0) then return
    if m.wnT <> invalid
        m.wnT.control = "stop"
        m.wnT = invalid
    end if
    popupShow(false)
    modalCustom("whatsnew", wnDraw, wnKey, {})
end sub

' one pass of the layout at a font scale; returns the content height
function wnLay(g as Object, d as Object, x as Double, y as Double, w as Double, sc as Double) as Double
    y0 = y
    ' 5.0.1: the Prism wordmark with the tagline under it
    if m.T.id = "prism"
        mkPoster(g, "pkg:/images/logo/cable-logo-prism.png", x, y, Int(240 * sc), Int(49 * sc))
        mkLbl(g, "Cable is Able", x, y + Int(60 * sc), w, 0, "b", 600, Int(22 * sc), "0xB4ADC4FF")
        y = y + Int(112 * sc)
    end if
    ver = cbStr(d.version)
    mkLbl(g, "UPDATE " + ver, x, y, w, 0, "b", 900, Int(20 * sc), tc("accent"))
    y = y + Int(34 * sc)
    title = cbStr(d.title)
    if title = "" then title = "What" + Chr(8217) + "s new on Cable"
    mkLbl(g, title, x, y, w, 0, "h", 800, Int(40 * sc), tc("txt"))
    y = y + Int(64 * sc)
    for each it in d.items
        if type(it) = "roAssociativeArray"
            mkRect(g, x + 2, y + Int(12 * sc), Int(10 * sc), Int(10 * sc), tc("accent"))
            l = mkLbl(g, cbStr(it.t), x + 30, y, w - 30, 0, "b", 800, Int(25 * sc), tc("txt"))
            y = y + Int(34 * sc)
            p = mkPara(g, cbStr(it.d), x + 30, y, w - 30, 0, "b", 400, Int(22 * sc), tc("txt2"))
            y = y + p.boundingRect().height + Int(4 * sc)
            ln = it.list
            if ln <> invalid and type(d[cbStr(ln)]) = "roArray" and d[cbStr(ln)].count() > 0
                s = ""
                for each nm in d[cbStr(ln)]
                    if s <> "" then s = s + "  " + Chr(183) + "  "
                    s = s + cbStr(nm)
                end for
                q = mkPara(g, s, x + 30, y, w - 30, 0, "b", 400, Int(19 * sc), tc("mut"))
                y = y + q.boundingRect().height + Int(4 * sc)
            end if
            y = y + Int(12 * sc)
        end if
    end for
    return y - y0
end function

sub wnDraw(md as Object)
    d = m.wnData
    if d = invalid then return
    w = 1320
    x = Int((1920 - w) / 2)
    sc = 1.0
    g = invalid
    h = 0
    for attempt = 0 to 4
        if g <> invalid then md.body.removeChild(g)
        g = md.body.createChild("Group")
        h = wnLay(g, d, x + 56, 0, w - 112, sc)
        if h + 64 + 40 + 96 <= 1020 then exit for
        sc = sc - 0.08
    end for
    ph = h + 96 + 64 + 40
    if ph > 1040 then ph = 1040
    y = Int((1080 - ph) / 2)
    g.translation = [0, y + 48]
    ' the panel goes under the text
    md.body.removeChild(g)
    mkSurf(md.body, "panel", x, y, w, ph)
    md.body.appendChild(g)
    ok = cbStr(d.got)
    if ok = "" then ok = "Got it"
    bw = btnW(ok, "", 24)
    mkBtn(md.body, ok, Int((1920 - bw) / 2), y + ph - 40 - 64, 64, true, true, "", 24)
end sub

function wnKey(md as Object, k as String) as Boolean
    if k = "ok" or k = "back"
        d = m.wnData
        if d <> invalid
            m.wnSeenV = cbStr(d.version)
            cbRegPut("cable3", "wnseen", m.wnSeenV)
        end if
        m.wnData = invalid
        modalDone(0, invalid)
        return true
    end if
    return true
end function
