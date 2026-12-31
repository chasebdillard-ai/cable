sub init()
    m.top.functionName = "dbgPost"
end sub

sub dbgPost()
    ok = false
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl(m.top.url)
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    ut.AddHeader("Content-Type", "text/plain")
    if ut.AsyncPostFromString(m.top.body)
        msg = wait(10000, port)
        if type(msg) = "roUrlEvent"
            ok = (msg.GetResponseCode() = 200)
        else
            ut.AsyncCancel()
        end if
    end if
    m.top.ok = ok
    m.top.done = true
end sub
