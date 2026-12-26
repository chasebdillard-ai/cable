' Cable for Roku 4.1.0: one Cable account request (see AcctTask.xml).
sub init()
    m.top.functionName = "acctWork"
end sub

sub acctWork()
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl(m.top.url)
    ut.RetainBodyOnError(true)
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    ut.AddHeader("Content-Type", "application/json")
    if m.top.tok <> "" then ut.AddHeader("Authorization", "Bearer " + m.top.tok)
    started = false
    if m.top.method = "POST"
        b = m.top.body
        if b = "" then b = "{}"
        started = ut.AsyncPostFromString(b)
    else
        started = ut.AsyncGetToString()
    end if
    code = 0
    err = ""
    body = ""
    if started
        msg = wait(20000, port)
        if type(msg) = "roUrlEvent"
            code = msg.GetResponseCode()
            s = msg.GetString()
            if s <> invalid then body = s
            if code <= 0 then err = msg.GetFailureReason()
        else
            ut.AsyncCancel()
            err = "timed out"
        end if
    else
        err = "no connection"
    end if
    if code < 0 then code = 0
    if code = 0 and err = "" then err = "no connection"
    if body <> ""
        j = ParseJson(body)
        if type(j) = "roAssociativeArray" then m.top.obj = j
    end if
    m.top.code = code
    m.top.error = err
    m.top.done = true
end sub
