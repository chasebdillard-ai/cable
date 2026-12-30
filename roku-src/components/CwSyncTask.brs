' Continue Watching everywhere (2026-12-19, protocol = web cwsync.js; keep the two in step):
'   topic = "cbl-cw-" + first 28 hex of SHA-256("cable-cw-topic:" + CODE) on ntfy.sh, read with /json?poll=1&since=12h
'   body  = {"f":"cw1","iv","ct","mac"} base64url: ct = AES-256-CBC/PKCS#7, key SHA-256("cable-cw-enc:" + CODE), random iv;
'           mac = HMAC-SHA256(key SHA-256("cable-cw-mac:" + CODE), iv || ct), checked before decrypting
'   plain = {"v":1,"r":{id:[pos,dur,t]}}: id = catalog id ("https://archive.org/download/" sent as "~"), t = unix seconds
'           of the change, [-1,0,t] = removed. Newest t wins. Kept under 2600 bytes (one ntfy message).
' mode "link": the typed code may be a web profile sync code (sync.js, 10 minutes); if that payload carries the
'   sender's Continue Watching link code (data.cwl) this Roku joins that one. Then it syncs like mode "sync".
' in:  code, local {id: [pos,dur,t]} (this profile's items + removals), known {id: ci} (ids this Roku already has),
'      base (feed base url, for od3/x/<md5 hex 2>.json = {id: catalog index})
' out: merged {id: [pos,dur,t]}, cis {id: ci} for new ids, linked (the code now linked), pushed, error, done
sub init()
    m.top.functionName = "doWork"
end sub

sub doWork()
    m.PFX = "https://archive.org/download/"
    code = UCase(m.top.code.Trim())
    if not okCode(code)
        finish("Enter the full 6-character code.")
        return
    end if
    if m.top.mode = "link"
        c2 = cwlOf(code)
        if c2 <> "" then code = c2
    end if
    m.top.linked = code
    encHex = sha256Hex("cable-cw-enc:" + code)
    macHex = sha256Hex("cable-cw-mac:" + code)
    topic = "cbl-cw-" + Left(sha256Hex("cable-cw-topic:" + code), 28)
    r = getUrl("https://ntfy.sh/" + topic + "/json?poll=1&since=12h")
    if r.code <> 200
        finish("Couldn't reach the sync relay (" + r.why + ").")
        return
    end if
    msgs = []
    for each ln in r.body.Split(Chr(10))
        if ln.Trim() <> ""
            j = ParseJson(ln)
            if type(j) = "roAssociativeArray" and cbS(j.event) = "message" and cbS(j.message) <> "" then msgs.push(j.message)
        end if
    end for
    while msgs.count() > 12
        msgs.Shift()
    end while
    now = CreateObject("roDateTime").AsSeconds()
    remotes = []
    for each s in msgs
        d = openEnv(s, encHex, macHex)
        if d <> invalid then remotes.push(fromWire(d))
    end for
    loc = {}
    loc.SetModeCaseSensitive()
    lin = m.top.local
    if type(lin) = "roAssociativeArray"
        for each k in lin
            e = ent(lin[k])
            if e <> invalid then loc[k] = e
        end for
    end if
    all = [loc]
    all.Append(remotes)
    mg = mergeDocs(all, now)
    rg = mergeDocs(remotes, now)
    wm = wire(mg)
    wr = wire(rg)
    pushed = false
    if wm.canon <> wr.canon and wm.n > 0
        env = sealEnv(wm.json, encHex, macHex)
        if env <> ""
            pr = postUrl("https://ntfy.sh/" + topic, env)
            pushed = (pr.code = 200)
        end if
    end if
    m.top.pushed = pushed
    ' catalog index for items this Roku doesn't have yet (newest 12)
    kn = m.top.known
    if type(kn) <> "roAssociativeArray" then kn = {}
    todo = []
    for each k in mg
        e = mg[k]
        if e[0] >= 0 and kn[k] = invalid then todo.push({k: k, t: e[2]})
    end for
    todo.SortBy("t", "r")
    cis = {}
    cis.SetModeCaseSensitive()
    buckets = {}
    n = 0
    for each x in todo
        if n >= 12 then exit for
        n = n + 1
        bk = Left(md5Hex(x.k), 2)
        b = buckets[bk]
        if b = invalid
            br = getUrl(m.top.base + "od3/x/" + bk + ".json")
            b = invalid
            if br.code = 200 then b = ParseJson(br.body)
            if type(b) <> "roAssociativeArray" then b = {}
            buckets[bk] = b
        end if
        ci = b[x.k]
        if ci <> invalid then cis[x.k] = Int(cbN(ci))
    end for
    m.top.cis = cis
    m.top.merged = mg
    finish("")
end sub

' ---------- merge (same rules as cwsync.js) ----------
function ent(v as Dynamic) as Dynamic
    if type(v) <> "roArray" or v.count() < 3 then return invalid
    p = cbN(v[0])
    d = cbN(v[1])
    t = cbN(v[2])
    if t <= 0 then return invalid
    if p < 0 then return [-1, 0, Int(t)]
    if d < 0 then d = 0
    return [Int(p), Int(d), Int(t)]
end function

function better(a as Dynamic, b as Dynamic) as Dynamic
    if a = invalid then return b
    if b = invalid then return a
    if a[2] <> b[2]
        if a[2] > b[2] then return a
        return b
    end if
    if (a[0] < 0) <> (b[0] < 0)
        if a[0] < 0 then return a
        return b
    end if
    if a[0] >= b[0] then return a
    return b
end function

function mergeDocs(docs as Object, now as Integer) as Object
    out = {}
    out.SetModeCaseSensitive()
    for each d in docs
        for each k in d
            e = ent(d[k])
            if e <> invalid then out[k] = better(out[k], e)
        end for
    end for
    old = []
    for each k in out
        e = out[k]
        if e[0] < 0 and e[2] < now - 30 * 86400 then old.push(k)
    end for
    for each k in old
        out.Delete(k)
    end for
    return out
end function

function pack(id as String) as String
    if Left(id, Len(m.PFX)) = m.PFX then return "~" + Mid(id, Len(m.PFX) + 1)
    return id
end function

function unpack(id as String) as String
    if Left(id, 1) = "~" then return m.PFX + Mid(id, 2)
    return id
end function

function fromWire(d as Object) as Object
    out = {}
    out.SetModeCaseSensitive()
    if type(d.r) <> "roAssociativeArray" then return out
    for each k in d.r
        e = ent(d.r[k])
        if e <> invalid and Len(k) < 600 then out[unpack(k)] = e
    end for
    return out
end function

' newest first until 2600 bytes: {json, canon (sorted, to compare two lists), n}
function wire(mg as Object) as Object
    ks = []
    for each k in mg
        ks.push({k: k, t: mg[k][2]})
    end for
    ks.SortBy("t", "r")
    parts = []
    sel = []
    ln = 14
    for each x in ks
        e = mg[x.k]
        s = jStr(pack(x.k)) + ":[" + e[0].toStr() + "," + e[1].toStr() + "," + e[2].toStr() + "]"
        if ln + Len(s) + 1 <= 2600
            ln = ln + Len(s) + 1
            parts.push(s)
            sel.push(pack(x.k) + ":" + e[0].toStr() + "," + e[1].toStr() + "," + e[2].toStr())
        end if
    end for
    sel.Sort()
    return {json: "{" + Chr(34) + "v" + Chr(34) + ":1," + Chr(34) + "r" + Chr(34) + ":{" + cbJ(parts, ",") + "}}", canon: cbJ(sel, "|"), n: parts.count()}
end function

' a JSON string literal (FormatJson of a one-item array, brackets dropped: works on every firmware)
function jStr(s as String) as String
    j = FormatJson([s])
    return Mid(j, 2, Len(j) - 2)
end function

function cbJ(a as Object, sep as String) as String
    s = ""
    for i = 0 to a.count() - 1
        if i > 0 then s = s + sep
        s = s + a[i]
    end for
    return s
end function

' ---------- crypto ----------
function sha256Hex(s as String) as String
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    ba = CreateObject("roByteArray")
    ba.FromAsciiString(s)
    return LCase(d.Process(ba))
end function

function md5Hex(s as String) as String
    d = CreateObject("roEVPDigest")
    d.Setup("md5")
    ba = CreateObject("roByteArray")
    ba.FromAsciiString(s)
    return LCase(d.Process(ba))
end function

function hmacHex(keyHex as String, msg as Object) as String
    k = CreateObject("roByteArray")
    k.FromHexString(keyHex)
    h = CreateObject("roHMAC")
    if h.Setup("sha256", k) <> 0 then return ""
    r = h.Process(msg)
    if r = invalid then return ""
    return LCase(r.ToHexString())
end function

function openEnv(s as String, encHex as String, macHex as String) as Dynamic
    p = ParseJson(s)
    if type(p) <> "roAssociativeArray" or cbS(p.f) <> "cw1" then return invalid
    iv = b64u(cbS(p.iv))
    ct = b64u(cbS(p.ct))
    mac = b64u(cbS(p.mac))
    if iv.count() <> 16 or ct.count() = 0 or ct.count() mod 16 <> 0 or mac.count() <> 32 then return invalid
    msg = CreateObject("roByteArray")
    msg.Append(iv)
    msg.Append(ct)
    want = hmacHex(macHex, msg)
    if want = "" or want <> LCase(mac.ToHexString()) then return invalid
    c = CreateObject("roEVPCipher")
    if c.Setup(false, "aes-256-cbc", encHex, LCase(iv.ToHexString()), 1) <> 0 then return invalid
    out = c.Process(ct)
    if out = invalid then return invalid
    d = ParseJson(out.ToAsciiString())
    if type(d) <> "roAssociativeArray" then return invalid
    return d
end function

function sealEnv(json as String, encHex as String, macHex as String) as String
    ivHex = LCase(CreateObject("roDeviceInfo").GetRandomUUID().Replace("-", ""))
    if Len(ivHex) <> 32 then return ""
    iv = CreateObject("roByteArray")
    iv.FromHexString(ivHex)
    pt = CreateObject("roByteArray")
    pt.FromAsciiString(json)
    c = CreateObject("roEVPCipher")
    if c.Setup(true, "aes-256-cbc", encHex, ivHex, 1) <> 0 then return ""
    ct = c.Process(pt)
    if ct = invalid or ct.count() = 0 then return ""
    msg = CreateObject("roByteArray")
    msg.Append(iv)
    msg.Append(ct)
    macH = hmacHex(macHex, msg)
    if macH = "" then return ""
    mac = CreateObject("roByteArray")
    mac.FromHexString(macH)
    q = Chr(34)
    return "{" + q + "f" + q + ":" + q + "cw1" + q + "," + q + "iv" + q + ":" + q + b64e(iv) + q + "," + q + "ct" + q + ":" + q + b64e(ct) + q + "," + q + "mac" + q + ":" + q + b64e(mac) + q + "}"
end function

' the web profile sync payload for this code (sync.js, AES-GCM read as CTR like SyncTask): its data.cwl, or ""
function cwlOf(code as String) as String
    keyHex = sha256Hex("cable-sync-v1:" + code)
    r = getUrl("https://ntfy.sh/cbl-sync-" + Left(keyHex, 28) + "/json?poll=1&since=15m")
    if r.code <> 200 then return ""
    last = invalid
    for each ln in r.body.Split(Chr(10))
        if ln.Trim() <> ""
            j = ParseJson(ln)
            if type(j) = "roAssociativeArray" and cbS(j.event) = "message" then last = j
        end if
    end for
    if last = invalid then return ""
    payload = cbS(last.message)
    if type(last.attachment) = "roAssociativeArray" and last.attachment.url <> invalid
        a = getUrl(cbS(last.attachment.url))
        if a.code <> 200 then return ""
        payload = a.body
    end if
    p = ParseJson(payload)
    if type(p) <> "roAssociativeArray" or p.iv = invalid or p.ct = invalid then return ""
    iv = b64u(cbS(p.iv))
    ct = b64u(cbS(p.ct))
    if iv.count() <> 12 or ct.count() <= 16 then return ""
    body = CreateObject("roByteArray")
    for i = 0 to ct.count() - 17
        body.push(ct[i])
    end for
    c = CreateObject("roEVPCipher")
    if c.Setup(false, "aes-256-ctr", keyHex, LCase(iv.ToHexString()) + "00000002", 0) <> 0 then return ""
    out = c.Process(body)
    if out = invalid then return ""
    d = ParseJson(out.ToAsciiString())
    if type(d) <> "roAssociativeArray" then return ""
    cw = UCase(cbS(d.cwl))
    if okCode(cw) then return cw
    return ""
end function

function okCode(c as String) as Boolean
    if Len(c) <> 6 then return false
    al = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
    for i = 1 to 6
        if Instr(1, al, Mid(c, i, 1)) = 0 then return false
    end for
    return true
end function

' ---------- helpers ----------
function cbS(x as Dynamic) as String
    t = type(x)
    if t = "roString" or t = "String" then return x
    if t = "roInt" or t = "roInteger" or t = "Integer" then return x.toStr()
    return ""
end function

function cbN(x as Dynamic) as Double
    t = type(x)
    if t = "roInt" or t = "roInteger" or t = "Integer" or t = "LongInteger" or t = "roLongInteger" or t = "Float" or t = "roFloat" or t = "Double" or t = "roDouble" then return x
    if t = "roString" or t = "String" then return Val(x)
    return 0
end function

function b64u(s as String) as Object
    s = s.Replace("-", "+").Replace("_", "/")
    while Len(s) mod 4 <> 0
        s = s + "="
    end while
    b = CreateObject("roByteArray")
    b.FromBase64String(s)
    return b
end function

function b64e(b as Object) as String
    s = b.ToBase64String().Replace("+", "-").Replace("/", "_")
    while Right(s, 1) = "="
        s = Left(s, Len(s) - 1)
    end while
    return s
end function

sub finish(err as String)
    m.top.error = err
    m.top.done = true
end sub

function getUrl(url as String) as Object
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl(url)
    ut.RetainBodyOnError(true)
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    res = {code: 0, why: "", body: ""}
    if not ut.AsyncGetToString()
        res.why = "no connection"
        return res
    end if
    return urlWait(ut, port, res)
end function

function postUrl(url as String, body as String) as Object
    port = CreateObject("roMessagePort")
    ut = CreateObject("roUrlTransfer")
    ut.SetMessagePort(port)
    ut.SetUrl(url)
    ut.RetainBodyOnError(true)
    ut.SetCertificatesFile("common:/certs/ca-bundle.crt")
    ut.InitClientCertificates()
    ut.SetRequest("POST")
    res = {code: 0, why: "", body: ""}
    if not ut.AsyncPostFromString(body)
        res.why = "no connection"
        return res
    end if
    return urlWait(ut, port, res)
end function

function urlWait(ut as Object, port as Object, res as Object) as Object
    msg = wait(15000, port)
    if type(msg) = "roUrlEvent"
        res.code = msg.GetResponseCode()
        s = msg.GetString()
        if s <> invalid then res.body = s
        if res.code > 0 then res.why = "HTTP " + res.code.toStr() else res.why = msg.GetFailureReason()
    else
        ut.AsyncCancel()
        res.why = "timed out"
    end if
    return res
end function
