' Cable live viewer counts for Roku: a long-running task. Posts {d, c, f} to the cable_hb RPC and publishes the counts
' for every channel. The aggregate can be up to 5 s older than this screen's own last move, so it is corrected for self.
sub init()
    m.top.functionName = "vwLoop"
end sub

sub vwLoop()
    port = CreateObject("roMessagePort")
    m.top.observeField("ch", port)
    m.top.observeField("od", port)
    di = CreateObject("roDeviceInfo")
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    ba = CreateObject("roByteArray")
    ba.FromAsciiString("cable-vw:" + di.GetChannelClientId())
    m.scr = "roku" + Left(LCase(d.Process(ba)), 16)
    m.reg = ""
    m.prevReg = ""
    m.moveSrv = 0#
    m.okAt = -1000
    clock = CreateObject("roTimespan")
    last = -1000
    backoff = 0
    m.vwKey = ""
    m.vwLast = -1000
    m.vwNx = 0
    m.vwBack = 0
    while true
        msg = wait(1000, port)
        now = clock.TotalSeconds()
        c = m.top.ch
        if c = invalid then c = ""
        due = now - last >= 150 or (c <> m.reg and now - last >= 2)
        if due and now >= backoff
            last = now
            if vwSend(c, now)
                backoff = 0
            else
                backoff = now + 30
            end if
        end if
        vwShow(c, now)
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
    if not ut.AsyncPostFromString(FormatJson({d: m.scr, c: c, f: true})) then return false
    msg = wait(15000, port)
    if type(msg) <> "roUrlEvent"
        ut.AsyncCancel()
        return false
    end if
    if msg.GetResponseCode() <> 200 then return false
    j = ParseJson(msg.GetString())
    if j = invalid or type(j.n) <> "roAssociativeArray" then return false
    if c <> m.reg
        if now - m.okAt < 320 then m.prevReg = m.reg else m.prevReg = ""
        m.reg = c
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

' ---------- show viewership (2026-12-31): every screen that watches a show, even for a few seconds, counts for it ----------
' POST {e:"v", d, k:"tv", p:"Roku", nt:1, c} (live; the server maps the channel to the scheduled airing) or {c:"od", s, t, se, ep, y, a}
' at once when what this Roku watches changes, every 300 s while it keeps watching, at the end of the airing (server's nx), and
' {c:""} when it stops. Separate from the counts above; a failure here never touches them (30 s backoff).
sub vwShow(c as String, now as Integer)
    od = m.top.od
    if od = invalid then od = ""
    key = c
    if key = "" and od <> "" then key = "od:" + od
    due = false
    if key <> m.vwKey and now - m.vwLast >= 1 then due = true
    if key <> "" and now - m.vwLast >= 300 then due = true
    if key <> "" and m.vwNx > 0 and now >= m.vwNx then due = true
    if not due or now < m.vwBack then return
    if key = "" and m.vwKey = "" then return
    b = {e: "v", d: m.scr, k: "tv", p: "Roku", nt: 1, app: "roku", c: c}
    if c = "" and od <> ""
        o = ParseJson(od)
        if type(o) = "roAssociativeArray"
            b.c = "od"
            for each f in ["s", "t", "se", "ep", "y", "a"]
                if o.DoesExist(f) then b[f] = o[f]
            end for
        end if
    end if
    m.vwLast = now
    m.vwNx = 0
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl("https://watch.cable-tv.workers.dev/vw/e")
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    ut.AddHeader("Content-Type", "text/plain")
    if not ut.AsyncPostFromString(FormatJson(b))
        m.vwBack = now + 30
        return
    end if
    msg = wait(10000, port)
    if type(msg) <> "roUrlEvent"
        ut.AsyncCancel()
        m.vwBack = now + 30
        return
    end if
    if msg.GetResponseCode() <> 200
        m.vwBack = now + 30
        return
    end if
    m.vwKey = key
    j = ParseJson(msg.GetString())
    if type(j) = "roAssociativeArray" and key <> ""
        nx = vwNum(j.nx)
        if nx > 0 and nx < 86400 then m.vwNx = now + Int(nx) + 2
    end if
end sub
