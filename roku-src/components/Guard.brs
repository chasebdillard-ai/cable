' Cable Roku 4.0.2 guard: every key press and every callback (timers, fetches, video / task events) runs inside
' TRY / CATCH (Roku OS 9.4+), so a runtime error can no longer halt the channel (on a sideloaded channel that
' looked exactly like a freeze). A caught error is printed, shown as a small toast Chase can screenshot
' ("Something went wrong (Odx.oxRows line 512: ...)"), and the screen goes back to a safe state.
' The <name>Run subs hold the real code; the wrappers below keep the original names so observeField and every
' caller still reach them.

sub cbCrash(e as Dynamic, where as String)
    msg = cbErrText(e, where)
    print "CABLE ERROR: "; msg
    m.lastCrash = msg
    dbg("CRASH " + msg)
    m.crashN = cbNum(m.crashN) + 1
    if cbTrue(m.inRecover) then return
    m.inRecover = true
    try
        toast("Something went wrong (" + msg + ")", 7000)
    catch e2
        print "CABLE ERROR: toast failed "; cbErrText(e2, "toast")
    end try
    try
        cbRecover()
    catch e3
        print "CABLE ERROR: recover failed "; cbErrText(e3, "recover")
    end try
    m.inRecover = false
end sub

' "Odx.oxRows line 512: Type Mismatch."
function cbErrText(e as Dynamic, where as String) as String
    msg = ""
    loc = where
    if type(e) = "roAssociativeArray"
        msg = cbStr(e.message)
        bt = e.backtrace
        if type(bt) = "roArray" and bt.count() > 0
            fr = bt[bt.count() - 1]
            if type(fr) = "roAssociativeArray"
                fn = cbStr(fr.filename)
                k = Instr(1, fn, "components/")
                if k > 0 then fn = Mid(fn, k + 11)
                if LCase(Right(fn, 4)) = ".brs" then fn = Left(fn, Len(fn) - 4)
                fu = cbStr(fr["function"])
                k = Instr(1, fu, "(")
                if k > 0 then fu = Left(fu, k - 1)
                loc = fn + "." + fu + " line " + cbStr(fr.line_number)
            end if
        end if
    end if
    if msg = "" then msg = "error"
    return loc + ": " + msg
end function

' back to somewhere safe: Home's hero (redrawn), or Home itself from any other screen
sub cbRecover()
    m.navF = false
    if m.modals <> invalid and m.modals.count() > 0 then modalCloseAll()
    if m.mode = "p5"
        ' 5.0: rebuild the Prism tab from its feed
        if m.p5 <> invalid then m.p5.tab = ""
        m.mode = ""
        go("home")
        return
    end if
    if m.mode = "home"
        m.hZone = "hero"
        m.hRow = 0
        m.hCols = {}
        m.hPR = invalid
        homeHeroDraw()
        homeRowsDraw()
        navDraw()
        return
    end if
    if m.mode = "od"
        ' the next visit starts On Demand fresh
        m.oxBuilt = false
        m.odClassic = false
    end if
    if m.mode = "boot" or m.mode = "intro" then return
    go("home")
end sub

' ---------- wrapped callbacks ----------
sub onTick()
    try
        onTickRun()
    catch e
        cbCrash(e, "onTick")
    end try
end sub

sub toastHide()
    try
        toastHideRun()
    catch e
        cbCrash(e, "toastHide")
    end try
end sub

sub loadGuide()
    try
        loadGuideRun()
    catch e
        cbCrash(e, "loadGuide")
    end try
end sub

sub onChLoaded(ev as Object)
    try
        onChLoadedRun(ev)
    catch e
        cbCrash(e, "onChLoaded")
    end try
end sub

sub onGuideLoaded(ev as Object)
    try
        onGuideLoadedRun(ev)
    catch e
        cbCrash(e, "onGuideLoaded")
    end try
end sub

sub onHome3(ev as Object)
    try
        onHome3Run(ev)
    catch e
        cbCrash(e, "onHome3")
    end try
end sub

sub onItemChunk(ev as Object)
    try
        onItemChunkRun(ev)
    catch e
        cbCrash(e, "onItemChunk")
    end try
end sub

sub onMenu(ev as Object)
    try
        onMenuRun(ev)
    catch e
        cbCrash(e, "onMenu")
    end try
end sub

sub onMeta(ev as Object)
    try
        onMetaRun(ev)
    catch e
        cbCrash(e, "onMeta")
    end try
end sub

sub introPicker()
    try
        introPickerRun()
    catch e
        cbCrash(e, "introPicker")
    end try
end sub

sub introWelcomeDone()
    try
        introWelcomeDoneRun()
    catch e
        cbCrash(e, "introWelcomeDone")
    end try
end sub

sub homeRowsDrawLater()
    try
        homeRowsDrawLaterRun()
    catch e
        cbCrash(e, "homeRowsDrawLater")
    end try
end sub

sub onSoon(ev as Object)
    try
        onSoonRun(ev)
    catch e
        cbCrash(e, "onSoon")
    end try
end sub

sub guidePreviewFire()
    try
        guidePreviewFireRun()
    catch e
        cbCrash(e, "guidePreviewFire")
    end try
end sub

sub vwSync()
    try
        vwSyncRun()
    catch e
        cbCrash(e, "vwSync")
    end try
end sub

sub vwOnCounts()
    try
        vwOnCountsRun()
    catch e
        cbCrash(e, "vwOnCounts")
    end try
end sub

sub onLaunchDone()
    try
        onLaunchDoneRun()
    catch e
        cbCrash(e, "onLaunchDone")
    end try
end sub

sub liveBannerHide()
    try
        liveBannerHideRun()
    catch e
        cbCrash(e, "liveBannerHide")
    end try
end sub

sub numCommit()
    try
        numCommitRun()
    catch e
        cbCrash(e, "numCommit")
    end try
end sub

sub onLiveBoundary()
    try
        onLiveBoundaryRun()
    catch e
        cbCrash(e, "onLiveBoundary")
    end try
end sub

sub onLiveRetry()
    try
        onLiveRetryRun()
    catch e
        cbCrash(e, "onLiveRetry")
    end try
end sub

sub onLiveStall()
    try
        onLiveStallRun()
    catch e
        cbCrash(e, "onLiveStall")
    end try
end sub

sub onVideoPos()
    try
        onVideoPosRun()
    catch e
        cbCrash(e, "onVideoPos")
    end try
end sub

sub onAudioState()
    try
        onAudioStateRun()
    catch e
        cbCrash(e, "onAudioState")
    end try
end sub

sub onVideoState()
    try
        onVideoStateRun()
    catch e
        cbCrash(e, "onVideoState")
    end try
end sub

sub vodOsdHide()
    try
        vodOsdHideRun()
    catch e
        cbCrash(e, "vodOsdHide")
    end try
end sub

sub oxRenderLater()
    try
        oxRenderLaterRun()
    catch e
        cbCrash(e, "oxRenderLater")
    end try
end sub

sub onOxIdx(ev as Object)
    try
        onOxIdxRun(ev)
    catch e
        cbCrash(e, "onOxIdx")
    end try
end sub

sub onOxMC(ev as Object)
    try
        onOxMCRun(ev)
    catch e
        cbCrash(e, "onOxMC")
    end try
end sub

sub onOxPP(ev as Object)
    try
        onOxPPRun(ev)
    catch e
        cbCrash(e, "onOxPP")
    end try
end sub

sub onOxSeries(ev as Object)
    try
        onOxSeriesRun(ev)
    catch e
        cbCrash(e, "onOxSeries")
    end try
end sub

sub onSearchVoice()
    try
        onSearchVoiceRun()
    catch e
        cbCrash(e, "onSearchVoice")
    end try
end sub

sub searchRun()
    try
        searchRunRun()
    catch e
        cbCrash(e, "searchRun")
    end try
end sub

sub onSearchResults()
    try
        onSearchResultsRun()
    catch e
        cbCrash(e, "onSearchResults")
    end try
end sub

sub onPerksCfg(ev as Object)
    try
        onPerksCfgRun(ev)
    catch e
        cbCrash(e, "onPerksCfg")
    end try
end sub

sub onSyncDone()
    try
        onSyncDoneRun()
    catch e
        cbCrash(e, "onSyncDone")
    end try
end sub

sub geeksDraw()
    try
        geeksDrawRun()
    catch e
        cbCrash(e, "geeksDraw")
    end try
end sub

sub sleepCount()
    try
        sleepCountRun()
    catch e
        cbCrash(e, "sleepCount")
    end try
end sub

sub onCwDone()
    try
        onCwDoneRun()
    catch e
        cbCrash(e, "onCwDone")
    end try
end sub

sub onRemotePaired()
    try
        onRemotePairedRun()
    catch e
        cbCrash(e, "onRemotePaired")
    end try
end sub

sub cgStep()
    try
        cgStepRun()
    catch e
        cbCrash(e, "cgStep")
    end try
end sub

sub nwStep()
    try
        nwStepRun()
    catch e
        cbCrash(e, "nwStep")
    end try
end sub

sub nwArrived(ev as Object)
    try
        nwArrivedRun(ev)
    catch e
        cbCrash(e, "nwArrived")
    end try
end sub

sub acctRecheck()
    try
        acctRecheckRun()
    catch e
        cbCrash(e, "acctRecheck")
    end try
end sub

sub acctPollFire()
    try
        acctPollFireRun()
    catch e
        cbCrash(e, "acctPollFire")
    end try
end sub

sub onAcctPlus(ev as Object)
    try
        onAcctPlusRun(ev)
    catch e
        cbCrash(e, "onAcctPlus")
    end try
end sub

sub onAcctOut(ev as Object)
    try
        onAcctOutRun(ev)
    catch e
        cbCrash(e, "onAcctOut")
    end try
end sub

sub onAcctStart(ev as Object)
    try
        onAcctStartRun(ev)
    catch e
        cbCrash(e, "onAcctStart")
    end try
end sub

sub onAcctPoll(ev as Object)
    try
        onAcctPollRun(ev)
    catch e
        cbCrash(e, "onAcctPoll")
    end try
end sub

sub onAcctJoinQR(ev as Object)
    try
        onAcctJoinQRRun(ev)
    catch e
        cbCrash(e, "onAcctJoinQR")
    end try
end sub

sub onPtsCheckin(ev as Object)
    try
        onPtsCheckinRun(ev)
    catch e
        cbCrash(e, "onPtsCheckin")
    end try
end sub

sub onPtsMe(ev as Object)
    try
        onPtsMeRun(ev)
    catch e
        cbCrash(e, "onPtsMe")
    end try
end sub

sub onPtsWatch(ev as Object)
    try
        onPtsWatchRun(ev)
    catch e
        cbCrash(e, "onPtsWatch")
    end try
end sub

sub onPtsLive(ev as Object)
    try
        onPtsLiveRun(ev)
    catch e
        cbCrash(e, "onPtsLive")
    end try
end sub

sub onPtsOdStart(ev as Object)
    try
        onPtsOdStartRun(ev)
    catch e
        cbCrash(e, "onPtsOdStart")
    end try
end sub

sub onPtsOdDone(ev as Object)
    try
        onPtsOdDoneRun(ev)
    catch e
        cbCrash(e, "onPtsOdDone")
    end try
end sub

sub onPtsBuy(ev as Object)
    try
        onPtsBuyRun(ev)
    catch e
        cbCrash(e, "onPtsBuy")
    end try
end sub

sub onPtsAskTimeout()
    try
        onPtsAskTimeoutRun()
    catch e
        cbCrash(e, "onPtsAskTimeout")
    end try
end sub

sub onAvPacks(ev as Object)
    try
        onAvPacksRun(ev)
    catch e
        cbCrash(e, "onAvPacks")
    end try
end sub

sub upNextTick()
    try
        upNextTickRun()
    catch e
        cbCrash(e, "upNextTick")
    end try
end sub

sub onFranchises(ev as Object)
    try
        onFranchisesRun(ev)
    catch e
        cbCrash(e, "onFranchises")
    end try
end sub

sub onP5Task(ev as Object)
    try
        onP5TaskRun(ev)
    catch e
        cbCrash(e, "onP5Task")
    end try
end sub

sub onP5Now(ev as Object)
    try
        onP5NowRun(ev)
    catch e
        cbCrash(e, "onP5Now")
    end try
end sub

sub onP5Select(ev as Object)
    try
        onP5SelectRun(ev)
    catch e
        cbCrash(e, "onP5Select")
    end try
end sub

sub onP5Focus(ev as Object)
    try
        onP5FocusRun(ev)
    catch e
        cbCrash(e, "onP5Focus")
    end try
end sub

sub onP5HeroImg()
    try
        onP5HeroImgRun()
    catch e
        cbCrash(e, "onP5HeroImg")
    end try
end sub

sub onP5HeroAdvance()
    try
        onP5HeroAdvanceRun()
    catch e
        cbCrash(e, "onP5HeroAdvance")
    end try
end sub

' 5.0.2 device diagnostics (Dbg.brs)
sub onDbgFlush()
    try
        onDbgFlushRun()
    catch e
        print "dbg flush: "; e.message
    end try
end sub

sub onDbgSent()
    try
        onDbgSentRun()
    catch e
        print "dbg sent: "; e.message
    end try
end sub

' Roku's launch-time beacon, once (older OS without it: ignored)
sub p5Beacon()
    try
        m.top.signalBeacon("AppLaunchComplete")
    catch e
        print "beacon: "; e.message
    end try
end sub
