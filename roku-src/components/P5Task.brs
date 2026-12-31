' Cable 5.0 (Prism) page loader (task thread): fetch -> ParseJson -> p5Model (P5Parse.brs) -> ContentNode tree.
' Output: content = RowList content (one row per server rail; cw / live rows are added on the render thread from
' local data) or MarkupGrid content (flat), meta = the model without the cards (hero, hub, events, rail slots).
sub init()
    m.top.functionName = "p5Run"
end sub

sub p5Run()
    err = ""
    j = invalid
    body = p5Get(m.top.url)
    if body <> "" then j = ParseJson(body)
    stale = false
    if type(j) <> "roAssociativeArray" and m.top.fallback <> ""
        ' offline / feed broken: the copy bundled in the package (images still load from the site when it comes back)
        j = ParseJson(ReadAsciiFile(m.top.fallback))
        stale = true
    end if
    md = p5Model(j, m.top.kids, m.top.base, m.top.site)
    if md = invalid
        m.top.error = "unreachable"
        m.top.done = true
        return
    end if
    meta = {kind: md.kind, hero: md.hero, hub: md.hub, events: md.events, title: md.title, sub: md.sub, grid: md.grid, page: md.page, stale: stale, rails: [], key: m.top.key}
    root = CreateObject("roSGNode", "ContentNode")
    if md.kind = "grid"
        for each c in md.items
            root.appendChild(p5Node(c))
        end for
        meta.n = md.items.count()
    else
        for each r in md.rails
            slot = {t: r.t, type: r.type, more: r.more, client: r.client}
            if r.client = ""
                row = CreateObject("roSGNode", "ContentNode")
                row.title = r.t
                kids = []
                for each c in r.items
                    kids.push(p5Node(c))
                end for
                row.appendChildren(kids)
                root.appendChild(row)
            else
                slot.items = r.items
            end if
            meta.rails.push(slot)
        end for
    end if
    m.top.content = root
    m.top.meta = meta
    m.top.error = err
    m.top.done = true
end sub

function p5Node(c as Object) as Object
    n = CreateObject("roSGNode", "P5Content")
    n.setFields({kind: c.kind, img: c.img, title: c.title, sub: c.sub, rank: c.rank, act: c.act})
    return n
end function

' GET with two tries; a 1-minute cache-buster keeps the CDN copy at most a minute stale
function p5Get(url as String) as String
    if url = "" then return ""
    d = CreateObject("roDateTime")
    sep = "?"
    if Instr(1, url, "?") > 0 then sep = "&"
    u = url + sep + "m=" + Int(d.AsSeconds() / 60).toStr()
    for attempt = 1 to 2
        port = CreateObject("roMessagePort")
        ut = CreateObject("roUrlTransfer")
        ut.SetUrl(u)
        ut.RetainBodyOnError(true)
        ut.EnableEncodings(true)
        if Left(u, 5) = "https"
            ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
            ut.InitClientCertificates()
        end if
        ut.SetMessagePort(port)
        if ut.AsyncGetToString()
            msg = wait(15000, port)
            if type(msg) = "roUrlEvent"
                if msg.GetResponseCode() = 200
                    s = msg.GetString()
                    if s <> invalid then return s
                end if
                if msg.GetResponseCode() = 404 then return ""
            else
                ut.AsyncCancel()
            end if
        end if
        sleep(700)
    end for
    return ""
end function
