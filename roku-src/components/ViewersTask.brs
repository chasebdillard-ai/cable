' Cable live viewer counts for Roku: a long-running task. Posts {d, c, f} to the cable_hb RPC and publishes the counts
' for every channel. The aggregate can be up to 5 s older than this screen's own last move, so it is corrected for self.
sub init()
    m.top.functionName = "vwLoop"
end sub

sub vwLoop()
    port = CreateObject("roMessagePort")
    m.top.observeField("ch", port)
    di = CreateObject("roDeviceInfo")
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    ba = CreateObject("roByteArray")
    ba.FromAsciiString("cable-vw:" + di.GetChannelClientId())
    m.scr = "roku" + Left(LCase(d.Process(ba)), 16)
    m.reg = ""
    m.sentC = ""
    m.prevReg = ""
    m.moveSrv = 0#
    m.okAt = -1000
    clock = CreateObject("roTimespan")
    last = -1000
    backoff = 0
    while true
        msg = wait(1000, port)
        now = clock.TotalSeconds()
        c = m.top.ch
        if c = invalid then c = ""
        due = now - last >= 150 or (c <> m.sentC and now - last >= 2)
        if due and now >= backoff
            last = now
            if vwSend(c, now)
                backoff = 0
            else
                backoff = now + 30
            end if
        end if
        if m.top.ok and now - m.okAt > 420
            m.top.ok = false
            m.top.rev = m.top.rev + 1
        end if
    end while
end sub

function vwSend(c as String, now as Integer) as Boolean
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl("https://cable-counts.cable-tv.workers.dev/")
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    ut.AddHeader("Content-Type", "application/json")
    ' 2026-12-22: c = "od:<key>" while On Demand plays -> {c:"od", s, t, se, ep, y[, a]} (same 150 s heartbeat)
    sc = c
    body = {d: m.scr, c: c, f: true}
    if Left(c, 3) = "od:"
        sc = ""
        body.c = "od"
        o = m.top.od
        if o <> invalid
            for each k in ["s", "t", "se", "ep", "y", "a"]
                if o.DoesExist(k) and o[k] <> invalid then body[k] = o[k]
            end for
        end if
    end if
    if not ut.AsyncPostFromString(FormatJson(body)) then return false
    msg = wait(15000, port)
    if type(msg) <> "roUrlEvent"
        ut.AsyncCancel()
        return false
    end if
    if msg.GetResponseCode() <> 200 then return false
    j = ParseJson(msg.GetString())
    if j = invalid or type(j.n) <> "roAssociativeArray" then return false
    m.sentC = c
    if sc <> m.reg
        if now - m.okAt < 320 then m.prevReg = m.reg else m.prevReg = ""
        m.reg = sc
        m.moveSrv = vwNum(j.now)
    end if
    m.okAt = now
    n = {}
    for each k in j.n
        n[k] = vwNum(j.n[k])
    end for
    if vwNum(j.at) < m.moveSrv
        if m.prevReg <> "" and n.DoesExist(m.prevReg) and n[m.prevReg] > 0 then n[m.prevReg] = n[m.prevReg] - 1
        if m.reg <> ""
            if n.DoesExist(m.reg) then n[m.reg] = n[m.reg] + 1 else n[m.reg] = 1
        end if
    end if
    m.top.counts = n
    m.top.ok = true
    m.top.rev = m.top.rev + 1
    return true
end function

function vwNum(v as Dynamic) as Double
    if v = invalid then return 0
    t = type(v)
    if t = "roInt" or t = "Integer" or t = "roLongInteger" or t = "LongInteger" or t = "roFloat" or t = "Float" or t = "roDouble" or t = "Double" then return v + 0#
    return 0
end function
