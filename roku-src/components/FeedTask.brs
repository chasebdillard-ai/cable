' Cable Roku 3.0 fetcher (HTTPS with the Roku CA bundle). JSON is parsed on this task thread. A 1-minute
' cache-buster keeps GitHub Pages' CDN copy at most a minute stale (files under od3/i, od3/m and themes skip it).
sub init()
    m.top.functionName = "doWork"
end sub

sub doWork()
    url = m.top.url
    if not m.top.nocache
        sep = "?"
        if Instr(1, url, "?") > 0 then sep = "&"
        d = CreateObject("roDateTime")
        url = url + sep + "m=" + Int(d.AsSeconds() / 60).toStr()
    end if
    if m.top.dest <> ""
        ok = false
        for attempt = 1 to 2
            if getFile(url, m.top.dest) then ok = true : exit for
            sleep(700)
        end for
        if ok then m.top.error = "" else m.top.error = "download failed"
        m.top.done = true
        return
    end if
    body = ""
    err = ""
    for attempt = 1 to 2
        r = getUrl(url)
        if r.code = 200
            body = r.body
            err = ""
            exit for
        end if
        if r.code > 0 then err = "HTTP " + r.code.toStr() else err = r.reason
        if r.code = 404 then exit for
        sleep(800)
    end for
    if err = "" and m.top.raw
        m.top.text = body
    else if err = ""
        j = ParseJson(body)
        if j = invalid
            err = "bad JSON"
        else if type(j) = "roArray"
            m.top.arr = j
        else if type(j) = "roAssociativeArray"
            m.top.obj = j
        else
            err = "unexpected JSON"
        end if
    end if
    m.top.error = err
    m.top.done = true
end sub

function mkXfer(url as String) as Object
    ut = CreateObject("roUrlTransfer")
    ut.SetUrl(url)
    ut.RetainBodyOnError(true)
    ut.EnableEncodings(true)
    if Left(url, 5) = "https"
        ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
        ut.InitClientCertificates()
    end if
    return ut
end function

function getFile(url as String, dest as String) as Boolean
    port = CreateObject("roMessagePort")
    ut = mkXfer(url)
    ut.SetMessagePort(port)
    if not ut.AsyncGetToFile(dest) then return false
    msg = wait(30000, port)
    if type(msg) = "roUrlEvent" then return msg.GetResponseCode() = 200
    ut.AsyncCancel()
    return false
end function

function getUrl(url as String) as Object
    port = CreateObject("roMessagePort")
    ut = mkXfer(url)
    ut.SetMessagePort(port)
    res = {code: 0, reason: "", body: ""}
    if not ut.AsyncGetToString() then return res
    msg = wait(20000, port)
    if type(msg) = "roUrlEvent"
        res.code = msg.GetResponseCode()
        res.reason = msg.GetFailureReason()
        s = msg.GetString()
        if s <> invalid then res.body = s
    else
        ut.AsyncCancel()
        res.reason = "timed out"
    end if
    if res.reason = "" and res.code <= 0 then res.reason = "no connection"
    return res
end function
