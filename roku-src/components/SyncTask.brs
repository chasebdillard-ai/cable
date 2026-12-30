' Profile import from the Cable web app (protocol = sync.js "Send From This Device", 2026-12-15):
'   key   = SHA-256("cable-sync-v1:" + CODE)  (32 raw bytes, AES-256-GCM key)
'   topic = "cbl-sync-" + first 28 hex chars of that hash, on ntfy.sh; read with /json?poll=1&since=15m, newest line wins
'   body  = {"iv": b64url(12 bytes), "ct": b64url(ciphertext + 16-byte GCM tag)}; large payloads arrive as an ntfy attachment
' Roku's roEVPCipher has no GCM tag API, so this decrypts the GCM stream as AES-256-CTR starting at counter block
' iv||00000002 (that is exactly how GCM encrypts) and drops the tag. The tag is not verified; a wrong code simply
' yields bytes that are not JSON and the import is refused.
' Payload: {v, ts, ls:{...localStorage...}, pf:{v:2, p:{pid:{t, v:{name,kids,...}} | {t,d:1}}, d:{pid:{fc:{chId:{t,v}|{t,d:1}}, fco:{t,v:[...]}}}}}
sub init()
    m.top.functionName = "doWork"
end sub

sub doWork()
    code = UCase(m.top.code.Trim())
    if Len(code) <> 6
        finish(invalid, "Enter the full 6-character code.")
        return
    end if
    d = CreateObject("roEVPDigest")
    d.Setup("sha256")
    ba = CreateObject("roByteArray")
    ba.FromAsciiString("cable-sync-v1:" + code)
    keyHex = LCase(d.Process(ba))
    topic = "cbl-sync-" + Left(keyHex, 28)
    r = getUrl("https://ntfy.sh/" + topic + "/json?poll=1&since=15m")
    if r.code <> 200
        finish(invalid, "Couldn't reach the sync relay (" + r.why + ").")
        return
    end if
    last = invalid
    for each ln in r.body.Split(Chr(10))
        if ln.Trim() <> ""
            j = ParseJson(ln)
            if j <> invalid and cbS(j.event) = "message" then last = j
        end if
    end for
    if last = invalid
        finish(invalid, "That code wasn't found or has expired (codes last 10 minutes). Make a new one on your phone.")
        return
    end if
    payload = last.message
    if type(last.attachment) = "roAssociativeArray" and last.attachment.url <> invalid
        a = getUrl(last.attachment.url)
        if a.code <> 200
            finish(invalid, "Couldn't download the profile data (" + a.why + ").")
            return
        end if
        payload = a.body
    end if
    p = ParseJson(payload)
    if p = invalid or p.iv = invalid or p.ct = invalid
        finish(invalid, "That code didn't carry Cable profiles.")
        return
    end if
    iv = b64u(p.iv)
    ct = b64u(p.ct)
    if iv.count() <> 12 or ct.count() <= 16
        finish(invalid, "The profile data was damaged. Try a new code.")
        return
    end if
    body = CreateObject("roByteArray")
    for i = 0 to ct.count() - 17
        body.push(ct[i])
    end for
    ctr = iv.ToHexString() + "00000002"
    c = CreateObject("roEVPCipher")
    if c.Setup(false, "aes-256-ctr", keyHex, ctr, 0) <> 0
        finish(invalid, "This Roku can't decrypt the sync code. Use Add profile instead.")
        return
    end if
    out = c.Process(body)
    if out = invalid
        finish(invalid, "Couldn't decrypt the profile data.")
        return
    end if
    data = ParseJson(out.ToAsciiString())
    if data = invalid
        finish(invalid, "That code didn't match. Check it and try again.")
        return
    end if
    finish(extract(data), "")
end sub

function extract(data as Object) as Object
    res = []
    pf = data.pf
    if type(pf) = "roAssociativeArray" and type(pf.p) = "roAssociativeArray"
        ids = pf.p.Keys()
        ids.Sort()
        for each pid in ids
            e = pf.p[pid]
            if type(e) = "roAssociativeArray" and e.d = invalid and type(e.v) = "roAssociativeArray"
                nm = "Profile"
                if e.v.name <> invalid then nm = e.v.name
                kids = false
                if type(e.v.kids) = "roBoolean" or type(e.v.kids) = "Boolean" then kids = e.v.kids
                res.push({name: Left(nm, 20), kids: kids, fav: favOf(pf, pid)})
            end if
        end for
    end if
    if res.count() = 0 and type(data.ls) = "roAssociativeArray"
        fav = []
        for each k in data.ls
            if Left(k, 10) = "cable_fav_" and Instr(1, k, "~") = 0
                f = ParseJson(data.ls[k])
                if type(f) = "roAssociativeArray" and type(f.ch) = "roArray"
                    for each x in f.ch
                        fav.push(cbS(x))
                    end for
                end if
            end if
        end for
        res.push({name: "Imported", kids: false, fav: fav})
    end if
    return res
end function

function favOf(pf as Object, pid as String) as Object
    out = []
    if type(pf.d) <> "roAssociativeArray" then return out
    part = pf.d[pid]
    if type(part) <> "roAssociativeArray" or type(part.fc) <> "roAssociativeArray" then return out
    seen = {}
    if type(part.fco) = "roAssociativeArray" and type(part.fco.v) = "roArray"
        for each x in part.fco.v
            k = cbS(x)
            e = part.fc[k]
            if type(e) = "roAssociativeArray" and e.d = invalid and seen[k] = invalid
                seen[k] = true
                out.push(k)
            end if
        end for
    end if
    for each k in part.fc
        e = part.fc[k]
        if type(e) = "roAssociativeArray" and e.d = invalid and seen[k] = invalid
            seen[k] = true
            out.push(k)
        end if
    end for
    return out
end function

function cbS(x as Dynamic) as String
    t = type(x)
    if t = "roString" or t = "String" then return x
    if t = "roInt" or t = "roInteger" or t = "Integer" then return x.toStr()
    return ""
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

sub finish(profiles as Dynamic, err as String)
    if profiles <> invalid then m.top.profiles = profiles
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
