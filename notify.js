/* Cable in-app notifications (Chase, 2026-12-13). Items live in notify.json: {id, at, until, title, body, img, ch}.
   While the app is open, the newest item whose window (at..until) is active pops once per device as a banner.
   Tap/OK opens the poster with a Watch button that tunes to ch. Works on phones, computers and TVs (item tv:0 = not on TVs). */
(function(){
  var W=window,D=document,KEY="cable_notif_seen",items=[],box=null,full=null,hideT=0;
  function now(){return (W.__cableNow?W.__cableNow():Date.now())/1e3}
  function seen(){try{return JSON.parse(localStorage.getItem(KEY)||"{}")}catch(e){return {}}}
  function mark(id){var s=seen();s[id]=1;try{localStorage.setItem(KEY,JSON.stringify(s))}catch(e){}}
  function esc(t){return String(t||"").replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
  var css="#cnf{position:fixed;left:50%;top:max(14px,env(safe-area-inset-top));transform:translate(-50%,-140%);z-index:100000;width:min(560px,92vw);display:flex;gap:14px;align-items:center;padding:12px 14px;border-radius:20px;background:rgba(20,22,34,.94);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:#fff;font:15px/1.3 Lato,system-ui,-apple-system,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.14);transition:transform .45s cubic-bezier(.2,.9,.25,1.15);cursor:pointer}"
   +"#cnf.on{transform:translate(-50%,0)}#cnf img{width:54px;height:68px;object-fit:cover;border-radius:10px;flex:none}"
   +"#cnf b{display:block;font-size:16px;margin-bottom:2px}#cnf small{display:block;opacity:.6;font-size:12px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px}"
   +"#cnfF{position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.86);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:20px}"
   +"#cnfF img{max-width:92vw;max-height:76vh;border-radius:14px;box-shadow:0 10px 50px rgba(0,0,0,.6)}"
   +"#cnfF div{display:flex;gap:12px}#cnfF button{font:600 17px Lato,system-ui,sans-serif;padding:12px 26px;border-radius:999px;border:0;background:#fff;color:#111;cursor:pointer}"
   +"#cnfF button.x{background:rgba(255,255,255,.16);color:#fff}#cnfF button:focus{outline:3px solid #6cf;outline-offset:3px}"
   +"html.tv #cnf{width:640px;font-size:20px}html.tv #cnf b{font-size:22px}";
  function tune(n){
    try{var C=W.CABLE,L=C&&C.CH;if(!L)return;
      for(var i=0;i<L.length;i++){if(L[i]&&+L[i].n===+n){C.goLive&&C.goLive();C.tune(L[i].idx!=null?L[i].idx:i);return}}
    }catch(e){}
  }
  function closeFull(){if(full){full.remove();full=null;D.removeEventListener("keydown",fk,true)}}
  function fk(e){var k=e.key||"";e.stopPropagation();e.preventDefault();
    if(k==="ArrowLeft"||k==="ArrowRight"){var b=full.querySelectorAll("button"),a=D.activeElement===b[0]?1:0;b[a].focus();return}
    if(k==="Enter"||k===" "){var f=D.activeElement;if(f&&f.click&&full.contains(f)){f.click();return}}
    closeFull()}
  function openFull(it){
    hide();closeFull();
    full=D.createElement("div");full.id="cnfF";
    full.innerHTML='<img alt="" src="'+esc(it.img)+'"><div>'+(it.ch?'<button class="w">Watch Channel '+esc(it.ch)+'</button>':'')+'<button class="x">Close</button></div>';
    full.addEventListener("click",function(e){var t=e.target;if(t.classList.contains("w")){closeFull();tune(it.ch)}else if(t.classList.contains("x")||t===full)closeFull()});
    D.body.appendChild(full);D.addEventListener("keydown",fk,true);
    setTimeout(function(){var b=full&&full.querySelector("button");b&&b.focus()},50);
  }
  function hide(){clearTimeout(hideT);if(box){box.classList.remove("on");D.removeEventListener("keydown",bk,true)}}
  var cur=null;
  function bk(e){var k=e.key||"";if(k==="Enter"||k===" "){e.stopPropagation();e.preventDefault();openFull(cur)}else if(k==="Escape"||k==="Backspace"||k==="GoBack"){e.stopPropagation();e.preventDefault();hide()}}
  function show(it){
    mark(it.id);cur=it;
    if(!box){var s=D.createElement("style");s.textContent=css;D.head.appendChild(s);box=D.createElement("div");box.id="cnf";box.addEventListener("click",function(){openFull(cur)});D.body.appendChild(box)}
    box.innerHTML=(it.img?'<img alt="" src="'+esc(it.img)+'">':'')+'<div><small>Cable \u00b7 now</small><b>'+esc(it.title)+'</b>'+esc(it.body)+'</div>';
    requestAnimationFrame(function(){requestAnimationFrame(function(){box.classList.add("on")})});
    D.addEventListener("keydown",bk,true);
    clearTimeout(hideT);hideT=setTimeout(hide,12000);
  }
  function tick(){
    if(full||(box&&box.classList.contains('on')))return;var t=now(),s=seen(),pick=null;
    var tvh=D.documentElement.classList.contains("tv");items.forEach(function(it){if(!(tvh&&(it.tv===0||it.tv===false))&&it.at<=t&&t<(it.until||it.at+3600)&&!s[it.id]&&(!pick||it.at>pick.at))pick=it});
    if(pick){items.forEach(function(it){if(it.at<pick.at&&it.ch===pick.ch&&!s[it.id])mark(it.id)});show(pick)}
  }
  function load(){fetch("notify.json?t="+Math.floor(Date.now()/6e4),{cache:"no-store"}).then(function(r){return r.json()}).then(function(j){items=(j&&j.items)||[];tick()}).catch(function(){})}
  function start(){setTimeout(load,4000);setInterval(tick,15000);setInterval(load,600000)}
  D.readyState==="loading"?D.addEventListener("DOMContentLoaded",start):start();
  W.CABLE_NOTIFY={test:function(i){show(items[i||0])},items:function(){return items}};
})();
