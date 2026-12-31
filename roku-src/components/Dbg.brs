' Cable 5.0.2 device diagnostics: ground truth from Chase's Roku instead of guesses.
' ON when the channel is sideloaded (roAppInfo.IsDev(): every build Chase installs from a zip), or after pressing the
' * (options) key 5 times within 5 s anywhere, which also toggles an on-screen overlay (the node that really has the
' focus, the zone, the last 8 keys). OFF in a store-packaged channel unless toggled.
' What it logs: every key the scene receives (keys the focused RowList / MarkupGrid uses itself never reach the scene,
' so list moves are logged from rowItemFocused instead), the real focus chain (scene.focusedChild ... down to the leaf),
' every focus hand-over the app makes, each OK target (card, billboard button, top bar item), list events that arrived
' while the list was not supposed to own the remote (STRAY / MIRROR), and every caught runtime error with file + line.
' Lines are batched and POSTed every 3 s to https://watch.cable-tv.workers.dev/rk-dbg/1ddf4e8e7f7a (repo-deployed watch
' Worker, kept in its existing log Durable Object, last 3000 lines). Read: GET the same URL. Clear: GET ...?clear=1.

function dbgUrl() as String
    return "https://watch.cable-tv.workers.dev/rk-dbg/1ddf4e8e7f7a"
end function

sub dbgInit()
    m.dbgBuf = []
    m.dbgKeys = []
    m.dbgStar = []
    m.dbgBusy = false
    m.dbgOv = invalid
    on = false
    ai = CreateObject("roAppInfo")
    if ai <> invalid then on = ai.IsDev()
    m.dbgOn = on
    di = CreateObject("roDeviceInfo")
    m.dbgDev = ""
    if di <> invalid
        cid = di.GetChannelClientId()
        if Len(cid) > 6 then cid = Right(cid, 6)
        m.dbgDev = cid
    end if
    m.dbgT = CreateObject("roSGNode", "Timer")
    m.dbgT.duration = 3
    m.dbgT.repeat = true
    m.dbgT.observeField("fire", "onDbgFlush")
    if m.dbgOn
        m.dbgT.control = "start"
        model = ""
        osv = ""
        if di <> invalid
            model = di.GetModel()
            v = di.GetOSVersion()
            if type(v) = "roAssociativeArray" then osv = cbStr(v.major) + "." + cbStr(v.minor) + "." + cbStr(v.build)
        end if
        dbg("START Cable " + cbStr(m.version) + " model=" + model + " os=" + osv)
    end if
end sub

function dbgTs() as String
    dt = CreateObject("roDateTime")
    dt.ToLocalTime()
    ms = dt.GetMilliseconds()
    s = Right("0" + dt.GetHours().toStr(), 2) + ":" + Right("0" + dt.GetMinutes().toStr(), 2) + ":" + Right("0" + dt.GetSeconds().toStr(), 2) + "." + Right("00" + ms.toStr(), 3)
    return s
end function

sub dbg(line as String)
    if m.dbgOn <> true then return
    if m.dbgBuf = invalid then return
    m.dbgBuf.push(dbgTs() + " " + m.dbgDev + " " + line)
    if m.dbgBuf.count() > 300 then m.dbgBuf.shift()
end sub

' a value from a list event as text: [r, c] or i
function dbgVal(d as Dynamic) as String
    if type(d) = "roArray"
        s = "["
        for i = 0 to d.count() - 1
            if i > 0 then s = s + ","
            s = s + cbStr(d[i])
        end for
        return s + "]"
    end if
    return cbStr(d)
end function

' the real focus chain, scene first: "MainScene>Group#p5>RowList>..." (subtype, #id when set)
function dbgChain() as String
    s = ""
    n = m.top
    for i = 0 to 9
        if n = invalid then exit for
        nm = n.subtype()
        if n.id <> "" then nm = nm + "#" + n.id
        if s <> "" then s = s + ">"
        s = s + nm
        if n.hasFocus()
            s = s + "*"
            exit for
        end if
        c = n.focusedChild
        if c = invalid then exit for
        if c.isSameNode(n) then exit for
        n = c
    end for
    return s
end function

function dbgState() as String
    z = "-"
    pg = invalid
    if m.p5 <> invalid then pg = p5Top()
    if pg <> invalid then z = cbStr(pg.zone)
    return "mode=" + cbStr(m.mode) + " zone=" + z + " navF=" + b2i(m.navF = true).toStr() + " modals=" + m.modals.count().toStr()
end function

' every key the scene receives (before it is handled)
sub dbgKey(key as String)
    if m.dbgKeys = invalid then return
    m.dbgKeys.push(key)
    if m.dbgKeys.count() > 8 then m.dbgKeys.shift()
    ' * x5 within 5 s: overlay (and logging) on / off
    if key = "options"
        now = UpTime(0)
        m.dbgStar.push(now)
        while m.dbgStar.count() > 0 and now - m.dbgStar[0] > 5
            m.dbgStar.shift()
        end while
        if m.dbgStar.count() >= 5
            m.dbgStar = []
            dbgToggle()
        end if
    end if
    if m.dbgOn = true then dbg("KEY " + key + " " + dbgState() + " focus=" + dbgChain())
end sub

sub dbgFocus(what as String)
    if m.dbgOn = true then dbg("FOCUS -> " + what + " " + dbgState() + " chain=" + dbgChain())
    dbgOv()
end sub

sub dbgToggle()
    if m.dbgOv = invalid
        g = CreateObject("roSGNode", "Group")
        r = g.createChild("Rectangle")
        r.color = "0x000000D0"
        r.width = 1100
        r.height = 150
        l = g.createChild("Label")
        l.translation = [20, 12]
        l.width = 1060
        l.height = 130
        l.wrap = true
        l.maxLines = 4
        l.color = "0x7CFF9EFF"
        f = CreateObject("roSGNode", "Font")
        f.uri = "pkg:/fonts/inter-600.ttf"
        f.size = 22
        l.font = f
        g.translation = [780, 900]
        m.dbgOvL = l
        m.dbgOv = g
        m.top.appendChild(g)
        m.dbgOn = true
        m.dbgT.control = "start"
        dbg("OVERLAY on")
        dbgOv()
    else
        m.top.removeChild(m.dbgOv)
        m.dbgOv = invalid
        dbg("OVERLAY off")
    end if
end sub

sub dbgOv()
    if m.dbgOv = invalid then return
    k = ""
    for each x in m.dbgKeys
        if k <> "" then k = k + " "
        k = k + x
    end for
    m.dbgOvL.text = "FOCUS " + dbgChain() + Chr(10) + dbgState() + Chr(10) + "KEYS " + k
end sub

sub onDbgFlushRun()
    if m.dbgBusy or m.dbgBuf.count() = 0 then return
    body = ""
    for each l in m.dbgBuf
        body = body + l + Chr(10)
    end for
    m.dbgBuf = []
    m.dbgBusy = true
    t = CreateObject("roSGNode", "DbgTask")
    t.url = dbgUrl()
    t.body = body
    t.observeField("done", "onDbgSent")
    m.dbgTask = t
    t.control = "run"
end sub

sub onDbgSentRun()
    m.dbgBusy = false
    m.dbgTask = invalid
end sub
