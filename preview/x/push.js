/* Cable Prism push notices (2026-12-31). Native port of the old app's push.js: OneSignal web push with the SAME app id and the
   SAME service worker registration (/cable/sw.js, scope /cable/, which already imports OneSignalSDK.sw.js), so everyone who
   subscribed in the old app stays subscribed and Chase's OneSignal sends reach Prism users unchanged. Phones, tablets and
   computers only (skipped on TVs, as before). The one-time offer banner uses the same "cablePushAsk" key, so a viewer who
   answered it in the old app is not asked again. iPhone outside the Home Screen app gets the Add to Home Screen hint.
   Settings > Notifications shows the state and can turn alerts on. */
(function () {
  var W = window, D = document, X = W.P5; if (!X) return;
  var APP = "801ebad6-9767-4833-9de2-0f7a1bcea960";
  var q = location.search, ua = navigator.userAgent || "";
  var TV = X.IS_TV || /[?&]tv=1/.test(q) || /AFT|Android TV|GoogleTV|BRAVIA|SMART-TV|SmartTV|Tizen|Web0S|Xbox|CrKey|AndroidTV/i.test(ua);
  if (TV) return;
  var ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var standalone = W.navigator.standalone || (W.matchMedia && W.matchMedia("(display-mode: standalone)").matches);
  var quiet = /[?&]nopf=1/.test(q) && !/[?&]svc=1/.test(q);
  var OSR = null, state = "off";
  W.OneSignalDeferred = W.OneSignalDeferred || [];
  if (!/[?&]nopush=1/.test(q)) {
    var s = D.createElement("script"); s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"; s.defer = true; D.head.appendChild(s);
  }
  W.OneSignalDeferred.push(function (OS) {
    return OS.init({ appId: APP, serviceWorkerPath: "cable/sw.js", serviceWorkerParam: { scope: "/cable/" }, allowLocalhostAsSecureOrigin: true }).then(function () {
      OSR = OS; try { state = OS.Notifications.permission ? "on" : "off"; } catch (e) {}
      X.renderSettings && X.renderSettings();
      try { if (OS.Notifications.permission) return; } catch (e) {}
      offer(function () { OS.Notifications.requestPermission(); });
    });
  });
  function ask() { try { LSset("cablePushAsk", "1"); } catch (e) {} if (OSR) { try { OSR.Notifications.requestPermission(); } catch (e) {} } else if ("Notification" in W) { try { W.Notification.requestPermission(); } catch (e) {} } }
  function LSset(k, v) { try { X.LS.setItem(k, v); } catch (e) {} }
  var bar = null;
  function offer(go) {
    if (quiet || X.LS.getItem("cablePushAsk")) return;
    if (!("Notification" in W) && !(ios && !standalone)) return;
    setTimeout(function () {
      if (bar || X.LS.getItem("cablePushAsk")) return;
      var iosHome = ios && !standalone;
      bar = D.createElement("div"); bar.className = "bn5 bn5-push"; bar.setAttribute("role", "dialog"); bar.setAttribute("aria-label", "Cable alerts");
      bar.innerHTML = '<span class="bn5-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></span>' +
        '<span class="bn5-tx">' + (iosHome ? "To get alerts for new channels and shows, tap Share, then \u201cAdd to Home Screen,\u201d and open Cable from there." : "Get alerts when we add new channels, updates and shows?") + "</span>" +
        (iosHome ? "" : '<button type="button" class="btn pri sm" data-y>Turn on</button>') + '<button type="button" class="bn5-x" data-n aria-label="No thanks">\u2715</button>';
      D.body.appendChild(bar);
      requestAnimationFrame(function () { bar && bar.classList.add("on"); });
      function close() { LSset("cablePushAsk", "1"); if (bar) { var b = bar; bar = null; b.classList.remove("on"); setTimeout(function () { b.remove(); }, 400); } }
      var y = bar.querySelector("[data-y]"); if (y) y.onclick = function () { close(); go(); };
      bar.querySelector("[data-n]").onclick = close;
    }, 6000);
  }
  X.settings.push({ id: "notify", title: "Notifications", order: 70, rows: function () {
    var perm = "Notification" in W ? W.Notification.permission : "";
    var v = perm === "granted" ? "On" : perm === "denied" ? "Blocked in browser settings" : (ios && !standalone ? "Add Cable to Home Screen first" : "Off");
    return [{ id: "set-push", label: "New channel & show alerts", sub: "Push notifications on this device", value: v, act: function () {
      if (perm === "granted") return X.toast("Alerts are on for this device");
      if (perm === "denied") return X.toast("Alerts are blocked. Allow them for this site in your browser settings.");
      if (ios && !standalone) return X.toast("Tap Share, then \u201cAdd to Home Screen,\u201d and open Cable from there");
      ask(); setTimeout(function () { X.renderSettings && X.renderSettings(); }, 1500);
    } }];
  } });
  X.push = { state: function () { return state; }, ask: ask };
})();
