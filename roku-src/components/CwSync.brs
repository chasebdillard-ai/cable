' Continue Watching everywhere (2026-12-19, Chase): On Demand resume points follow the member between this Roku and the
' web app (phone, computer, Fire TV / Google TV) through one 6-character Cable Sync link code (Settings > Link Cable
' Sync). CwSyncTask does the relay and crypto (web cwsync.js protocol); this file keeps the profile's side:
'   m.pd.cw   {ci: [pos, dur, ts, title, id]}  (id = catalog id, the key the other devices use)
'   m.pd.cwx  {id: ts} removals to pass on (resume finished, Remove from Continue Watching, Clear)
'   m.pd.cwl  the link code ("" = not linked)
' Syncs after the intro, every 10 minutes, right after leaving a program, and on "Sync now".

function cwCode() as String
    return cbStr(m.pd.cwl)
end function

' remove one Continue Watching item and remember the removal for the other devices
sub cwDel(k as String)
    v = m.pd.cw[k]
    if type(v) = "roArray" and v.count() >= 5 and cbStr(v[4]) <> ""
        if type(m.pd.cwx) <> "roAssociativeArray" then m.pd.cwx = {}
        m.pd.cwx[cbStr(v[4])] = Int(cbNowSec())
    end if
    m.pd.cw.Delete(k)
end sub

sub cwClear()
    ks = []
    for each k in m.pd.cw
        ks.push(k)
    end for
    for each k in ks
        cwDel(k)
    end for
    m.pd.cw = {}
    cwSoon()
end sub

sub cwSoon()
    if cwCode() <> "" then m.cwNext = cbNowSec() + 2
end sub

sub cwTick(now as Double)
    if cwCode() = "" or m.cwT <> invalid then return
    if m.mode = "boot" or m.mode = "intro" or m.mode = "" then return
    if m.cwNext = invalid then m.cwNext = 0
    if now < m.cwNext then return
    m.cwNext = now + 600
    cwRun("sync", cwCode(), false)
end sub

sub cwRun(mode as String, code as String, manual as Boolean)
    if m.cwT <> invalid then return
    loc = {}
    known = {}
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 5 and cbStr(v[4]) <> ""
            id = cbStr(v[4])
            loc[id] = [Int(cbNum(v[0])), Int(cbNum(v[1])), Int(cbNum(v[2]))]
            known[id] = Int(Val(k))
        end if
    end for
    if type(m.pd.cwx) = "roAssociativeArray"
        for each id in m.pd.cwx
            if loc[id] = invalid then loc[id] = [-1, 0, Int(cbNum(m.pd.cwx[id]))]
        end for
    end if
    m.cwManual = manual
    m.cwMode = mode
    m.cwProf = m.pf.act
    m.cwT = CreateObject("roSGNode", "CwSyncTask")
    m.cwT.mode = mode
    m.cwT.code = code
    m.cwT.local = loc
    m.cwT.known = known
    m.cwT.base = m.base
    m.cwT.observeField("done", "onCwDone")
    m.cwT.control = "run"
end sub

sub onCwDoneRun()
    t = m.cwT
    m.cwT = invalid
    if t = invalid then return
    if m.pf.act <> m.cwProf then return
    if t.error <> ""
        if m.cwMode = "link" or m.cwManual then modalInfo("Link Cable Sync", "That didn" + Chr(8217) + "t work (" + t.error + "). Check the code and try again.")
        return
    end if
    if m.cwMode = "link" then m.pd.cwl = t.linked
    if type(m.pd.cwx) <> "roAssociativeArray" then m.pd.cwx = {}
    idx = {}
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 5 and cbStr(v[4]) <> "" then idx[cbStr(v[4])] = k
    end for
    mg = t.merged
    cis = t.cis
    if type(cis) <> "roAssociativeArray" then cis = {}
    n = 0
    if type(mg) = "roAssociativeArray"
        for each id in mg
            e = mg[id]
            if type(e) = "roArray" and e.count() >= 3
                et = Int(cbNum(e[2]))
                k = idx[id]
                if cbNum(e[0]) < 0
                    if k <> invalid
                        if cbNum(m.pd.cw[k][2]) <= et
                            m.pd.cw.Delete(k)
                            m.pd.cwx[id] = et
                            n = n + 1
                        end if
                    else if m.pd.cwx[id] <> invalid
                        if cbNum(m.pd.cwx[id]) < et then m.pd.cwx[id] = et
                    end if
                else
                    if m.pd.cwx[id] <> invalid and cbNum(m.pd.cwx[id]) < et then m.pd.cwx.Delete(id)
                    if k <> invalid
                        v = m.pd.cw[k]
                        if et > cbNum(v[2])
                            v[0] = Int(cbNum(e[0]))
                            v[1] = Int(cbNum(e[1]))
                            v[2] = et
                            n = n + 1
                        end if
                    else if cis[id] <> invalid and m.pd.cwx[id] = invalid
                        ck = Int(cbNum(cis[id])).toStr()
                        if m.pd.cw[ck] = invalid or cbNum(m.pd.cw[ck][2]) < et
                            m.pd.cw[ck] = [Int(cbNum(e[0])), Int(cbNum(e[1])), et, "", id]
                            n = n + 1
                        end if
                    end if
                end if
            end if
        end for
    end if
    pdSave()
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 4 and cbStr(v[3]) = "" then itemNeed(Int(Val(k)), "cwTitleReady")
    end for
    if m.cwMode = "link"
        modalInfo("Link Cable Sync", "Linked with " + cwCode() + ". Continue Watching on this profile now follows you to every device linked with this code (On Demand > Continue Watching, and the Home row)." + cwUpd(n))
    else if m.cwManual
        toast("Continue Watching synced" + cwUpd(n))
    end if
    cwRefresh()
end sub

function cwUpd(n as Integer) as String
    if n = 0 then return ""
    if n = 1 then return " " + Chr(183) + " 1 updated"
    return " " + Chr(183) + " " + n.toStr() + " updated"
end function

sub cwRefresh()
    if m.mode = "home" then homeRowsRefresh()
    if m.mode = "p5" then p5Refresh()
    if m.mode = "od" then odRender()
    if m.mode = "settings" then settingsRender()
end sub

' a synced item arrives without a title: take it from the catalog (and drop it if the catalog moved under it)
sub cwTitleReady(ci as Integer)
    k = ci.toStr()
    v = m.pd.cw[k]
    o = itemObj(ci)
    if type(v) <> "roArray" or v.count() < 5 or o = invalid then return
    if cbStr(v[3]) <> "" then return
    if o.id <> cbStr(v[4])
        m.pd.cw.Delete(k)
    else
        t = o.t
        if o.sh >= 0 and showName(o.sh) <> "" then t = showName(o.sh) + ": " + o.t
        if t = "" then t = "Program"
        v[3] = t
    end if
    pdSave()
    cwRefresh()
end sub

' ---------- On Demand: a Continue Watching entry on the main menu and its own list ----------
function cwRootItems(items as Object) as Object
    if m.pd.cw.count() = 0 then return items
    out = []
    i = 0
    for each it in items
        out.push(it)
        if i = 0 then out.push({l: "Continue Watching", ic: Chr(9654), c: m.pd.cw.count(), k: "cw", info: "Continue Watching|Pick up where you left off, on this Roku or any device linked with Cable Sync (Settings > Link Cable Sync)."})
        i = i + 1
    end for
    if items.count() = 0 then out.push({l: "Continue Watching", ic: Chr(9654), c: m.pd.cw.count(), k: "cw"})
    return out
end function

sub cwMenuBuild()
    rows = []
    for each k in m.pd.cw
        v = m.pd.cw[k]
        if type(v) = "roArray" and v.count() >= 3
            l = ""
            if v.count() >= 4 then l = cbStr(v[3])
            if l = "" then l = "Loading" + Chr(8230)
            rows.push({r: [l, cbL(cbNum(v[1]) - cbNum(v[0])) + " left", Int(Val(k)), 1], ts: cbNum(v[2])})
        end if
    end for
    rows.SortBy("ts", "r")
    items = []
    for each x in rows
        items.push(x.r)
    end for
    m.menus["cw"] = {title: "Continue Watching", items: items}
end sub

' ---------- Settings > Link Cable Sync ----------
function cwLabel() as String
    if cwCode() <> "" then return "Linked " + Chr(183) + " " + cwCode()
    return "Not linked"
end function

sub cwMenu()
    sub1 = "Continue Watching follows you between this Roku and Cable on your phone, computer or TV: start a program on one, pick it up at the same spot on the other."
    if cwCode() = ""
        modalList("Link Cable Sync", sub1, [{l: "Enter a code", a: "enter"}, {l: "Make a new code on this Roku", a: "new"}, {l: "Where do I get a code?", a: "how"}], "cwl", 0)
    else
        modalList("Link Cable Sync " + Chr(183) + " " + cwCode(), sub1, [{l: "Sync now", a: "now"}, {l: "Link a different code", a: "enter"}, {l: "Unlink this profile", a: "off"}, {l: "How it works", a: "how"}], "cwl", 0)
    end if
end sub

sub cwModalDone(action as String, choice as Integer, value as Dynamic)
    if action = "cwl" and choice >= 0
        a = value.a
        if a = "enter"
            modalKbd("Link Cable Sync", "Type the 6-character code from Cable on your phone or computer (Settings > Sync profiles: a sync code you generate there, or the Continue Watching link code).", "", "cwCode", {max: 6})
        else if a = "new"
            c = cwNewCode()
            m.pd.cwl = c
            pdSave()
            cwRun("sync", c, false)
            modalInfo("Your Cable Sync code: " + c, "On your phone or computer open Cable > Settings > Sync profiles > Continue Watching everywhere, type " + c + " and choose Link. Every device linked with " + c + " shares Continue Watching for this profile.")
        else if a = "now"
            toast("Syncing" + Chr(8230))
            cwRun("sync", cwCode(), true)
        else if a = "off"
            m.pd.cwl = ""
            pdSave()
            toast("Continue Watching unlinked on this profile")
        else
            modalInfo("Link Cable Sync", "On your phone or computer open Cable > Settings > Sync profiles. Generate a sync code there (or use the Continue Watching link code shown in that window) and type it here. Your On Demand resume points then stay in step on every linked device. Each profile links on its own. Changes reach the other device when it next opens or syncs (within 12 hours).")
        end if
        if m.mode = "settings" then settingsRender()
    else if action = "cwCode" and choice = 0
        c = UCase(cbStr(value).Trim())
        if not cwOk(c)
            modalInfo("Link Cable Sync", "Codes are 6 letters and numbers, like K7P4M9.")
            return
        end if
        toast("Linking" + Chr(8230))
        cwRun("link", c, true)
    end if
end sub

function cwOk(c as String) as Boolean
    if Len(c) <> 6 then return false
    al = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
    for i = 1 to 6
        if Instr(1, al, Mid(c, i, 1)) = 0 then return false
    end for
    return true
end function

function cwNewCode() as String
    al = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
    h = CreateObject("roDeviceInfo").GetRandomUUID().Replace("-", "")
    c = ""
    for i = 0 to 5
        b = Val(Mid(h, i * 2 + 1, 2), 16)
        c = c + Mid(al, (b mod 31) + 1, 1)
    end for
    return c
end function
