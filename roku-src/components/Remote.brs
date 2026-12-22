' ---------- Cable Remote (from v1.1): phone remote via ntfy.sh, see RemoteTask.brs ----------
sub startRemote()
    m.reg = CreateObject("roRegistrySection", "cable_remote")
    m.remote = CreateObject("roSGNode", "RemoteTask")
    m.remote.observeField("paired", "onRemotePaired")
    if m.reg.Exists("k") then m.remote.key = m.reg.Read("k")
    m.remote.info = "Cable on Roku"
    m.remote.control = "run"
end sub

sub openPair()
    if not m.reg.Exists("k")
        di = CreateObject("roDeviceInfo")
        k = di.GetRandomUUID().Replace("-", "") ' 122 random bits, never shown
        m.reg.Write("k", k)
        m.reg.Flush()
        m.remote.key = k
    end if
    abc = "ACDEFGHJKMNPQRTUVWXY34679"
    code = ""
    for i = 1 to 6
        code = code + Mid(abc, Rnd(Len(abc)), 1)
    end for
    m.pairCode = code
    m.remote.code = code
    sp = ""
    for i = 1 to 6
        sp = sp + Mid(code, i, 1) + "  "
    end for
    modalChoose("Phone Remote", "On your phone, open  watch.cable-tv.workers.dev/remote  and enter this code:" + Chr(10) + Chr(10) + sp + Chr(10) + Chr(10) + "Your phone then works as this Roku's remote while Cable is open: arrows, OK, Back, play/pause and volume.", ["Done"], "pair")
end sub

sub endPair()
    if m.remote <> invalid then m.remote.code = ""
end sub

sub onRemotePairedRun()
    md = modalTop()
    if md <> invalid and md.action = "pair"
        md.msg = "Paired with " + m.remote.paired + "." + Chr(10) + Chr(10) + "Your phone is now a remote for Cable on this Roku."
        modalDraw(md)
    end if
end sub

sub remoteInfo(s as String)
    if m.remote <> invalid then m.remote.info = s
end sub
