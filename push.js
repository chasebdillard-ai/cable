/* Cable push notifications (OneSignal web push). Phones, tablets, computers only; skipped on TVs. */
(function(){
  var APP="801ebad6-9767-4833-9de2-0f7a1bcea960";
  var q=location.search, ua=navigator.userAgent||"";
  if(/[?&]tv=1/.test(q)||/AFT|Android TV|GoogleTV|BRAVIA|SMART-TV|SmartTV|Tizen|Web0S|Xbox|CrKey|AndroidTV/i.test(ua)) return;
  var ios=/iPhone|iPad|iPod/.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  var standalone=window.navigator.standalone||matchMedia("(display-mode: standalone)").matches;
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  var s=document.createElement("script");s.src="https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js";s.defer=true;document.head.appendChild(s);
  OneSignalDeferred.push(function(OS){
    return OS.init({appId:APP,serviceWorkerPath:"cable/sw.js",serviceWorkerParam:{scope:"/cable/"},allowLocalhostAsSecureOrigin:true}).then(function(){
      try{ if(OS.Notifications.permission) return; }catch(e){}
      offer(function(){ OS.Notifications.requestPermission(); });
    });
  });
  function offer(go){
    if(localStorage.getItem("cablePushAsk")) return;
    if(!("Notification" in window)&&!(ios&&!standalone)) return;
    setTimeout(function(){
      var b=document.createElement("div");
      b.style.cssText="position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;max-width:92vw;background:rgba(14,18,34,.96);color:#fff;border:1px solid rgba(212,175,90,.7);border-radius:14px;padding:12px 14px;font:600 14px/1.35 Lato,system-ui,-apple-system,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5);display:flex;gap:10px;align-items:center";
      var iosNeedsHome=ios&&!standalone;
      b.innerHTML='<span style="font-size:20px">🔔</span><span style="flex:1">'+(iosNeedsHome?'To get alerts for new channels and shows, tap Share, then “Add to Home Screen,” and open Cable from there.':'Get alerts when we add new channels, updates and shows?')+'</span>'+(iosNeedsHome?'':'<button data-y style="background:#d4af5a;color:#0b0e1a;border:0;border-radius:10px;padding:8px 12px;font-weight:700">Turn on</button>')+'<button data-n style="background:none;color:#aab;border:0;font-size:18px;padding:4px 6px">✕</button>';
      document.body.appendChild(b);
      function close(){localStorage.setItem("cablePushAsk","1");b.remove();}
      var y=b.querySelector("[data-y]"); if(y) y.onclick=function(){close();go();};
      b.querySelector("[data-n]").onclick=close;
    },6000);
  }
})();
