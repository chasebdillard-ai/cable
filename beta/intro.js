/* BETA (opt-in, ?beta=1) redesigned intro. Replaces intro.js only for beta devices (index.html loads it first; intro.js then
   sees CABLE_INTRO and stands down). Based on: Cable intro (2026-12-15, Chase): Cable opens on the logo, the logo spins and brings up the profiles, you pick one,
   it says "Welcome back, <name>" and goes straight into Home. No "Press OK to start" screen any more.
   - Once per app session. Later reloads in the same session (auto-updates, profile reloads) start straight away.
   - Picking a different profile switches it (that reloads the page); after the reload the welcome shows and Home opens.
   - Kids profiles keep their parent PIN (profiles.js switchTo -> kids "pf-leave" hook).
   - Replaces the old Perks "Welcome back" screen and the launch "Who's watching?" pop-up.
   - Skipped when the launch gate is locked, or with ?autostart=1 / ?nointro=1.
   Loaded after ext.js and BEFORE profiles.js. */
(function (W, D) {
  "use strict";
  if (W.CABLE_INTRO) return;
  var SS = W.sessionStorage, q = location.search;
  function sg(k) { try { return SS.getItem(k); } catch (e) { return null; } }
  function ss(k, v) { try { v == null ? SS.removeItem(k) : SS.setItem(k, v); } catch (e) {} }
  if (/[?&](autostart|nointro)=1/.test(q) || /diag\.html/.test(location.pathname)) { W.CABLE_INTRO = { skipped: 1 }; return; }

  var hide = D.createElement("style"); hide.id = "cbi-hide"; hide.textContent = "#power{opacity:0!important}";
  (D.head || D.documentElement).appendChild(hide);
  function unhide() { if (hide && hide.parentNode) hide.parentNode.removeChild(hide); }
  var wel = sg("cable_intro_wel"), done = sg("cable_intro_done") === "1";
  // Old launch screens are replaced by this one
  ss("cable_welcomed", "1"); ss("cable_pf_ok", "1");
  ss("cable_intro_wel", null);

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tv() { return D.documentElement.classList.contains("tv") || (W.CX && W.CX.isTV && W.CX.isTV()); }
  function locked() { return W.CABLE_GATE && W.CABLE_GATE.locked; }

  /* 2026-12-21 redesign (Chase): the logo drops in with real bounce physics (stretch while falling, squash on each
     landing, a floor shadow that tightens as it lands, an impact ripple), a glossy light sweep runs across the chrome,
     then the logo glides up and the profile tiles spring in. ~3 s, transforms + opacity only (fast on Fire TV),
     tap / any key skips, prefers-reduced-motion gets a plain fade. */
  var css = "" +
    "#cbi{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147482000;overflow:hidden;color:#f4f7ff;" +
    "background:#040817;font-family:Inter,'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;transition:opacity .55s ease;-webkit-user-select:none;user-select:none}" +
    "#cbi.out{opacity:0;pointer-events:none}" +
    "#cbi .cbi-bg{position:absolute;top:-10%;right:-10%;bottom:-10%;left:-10%;background:radial-gradient(48% 40% at 50% 46%,rgba(76,110,255,.34),rgba(76,110,255,0) 70%),radial-gradient(70% 55% at 12% 0%,rgba(118,82,255,.30),rgba(118,82,255,0) 70%),radial-gradient(70% 60% at 92% 100%,rgba(36,140,255,.26),rgba(36,140,255,0) 70%),linear-gradient(180deg,#0a1436 0%,#060c25 55%,#030716 100%);opacity:0;transform:scale(1.08);transition:opacity .7s ease,transform 2.6s cubic-bezier(.2,.7,.2,1)}" +
    "#cbi.s0 .cbi-bg{opacity:1;transform:none}" +
    "#cbi .cbi-floor{position:absolute;left:8%;right:8%;top:50%;height:2px;margin-top:var(--cbi-fl,12vh);background:linear-gradient(90deg,rgba(150,190,255,0),rgba(170,205,255,.42),rgba(150,190,255,0));opacity:0;transform:scaleX(.2);transition:opacity .6s ease .1s,transform 1s cubic-bezier(.2,.8,.2,1) .1s}" +
    "#cbi.s0 .cbi-floor{opacity:.55;transform:none}#cbi.s3 .cbi-floor{opacity:0;transition:opacity .35s ease}" +
    "#cbi .cbi-stage{position:absolute;left:0;right:0;top:50%;width:62vw;max-width:560px;margin:0 auto;-webkit-transform:translateY(-50%);transform:translateY(-50%);transition:transform .85s cubic-bezier(.34,1.32,.5,1)}" +
    "html.tv #cbi .cbi-stage{width:38vw;max-width:none}" +
    "@media (max-width:600px){#cbi .cbi-stage{width:84vw}#cbi.s3 .cbi-stage{-webkit-transform:translateY(-50%) translateY(-23vh) scale(.56);transform:translateY(-50%) translateY(-23vh) scale(.56)}#cbi .cbi-who{top:37%}}" +
    "#cbi.s3 .cbi-stage{-webkit-transform:translateY(-50%) translateY(-23vh) scale(.46);transform:translateY(-50%) translateY(-23vh) scale(.46)}" +
    "#cbi .cbi-drop{position:relative;z-index:2;opacity:0;-webkit-transform:translateY(-120vh);transform:translateY(-120vh)}" +
    "#cbi .cbi-sq{position:relative;-webkit-transform-origin:50% 100%;transform-origin:50% 100%}" +
    "#cbi .cbi-logo{display:block;width:100%;height:auto}" +
    "#cbi .cbi-glow{position:absolute;left:-18%;right:-18%;top:-45%;bottom:-45%;z-index:1;background:radial-gradient(closest-side,rgba(110,150,255,.55),rgba(110,150,255,.16) 55%,rgba(110,150,255,0));opacity:0;transform:scale(.6)}" +
    "#cbi .cbi-sheen{position:absolute;top:0;right:0;bottom:0;left:0;overflow:hidden;display:none;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}" +
    "#cbi.cbi-mask .cbi-sheen{display:block}" +
    "#cbi .cbi-sheen i{position:absolute;top:-20%;bottom:-20%;left:0;width:42%;background:linear-gradient(100deg,rgba(255,255,255,0) 0%,rgba(255,255,255,.18) 30%,rgba(255,255,255,1) 50%,rgba(255,255,255,.08) 70%,rgba(255,255,255,0) 100%);-webkit-transform:translateX(-140%) skewX(-12deg);transform:translateX(-140%) skewX(-12deg)}" +
    "#cbi .cbi-shadow{position:absolute;left:14%;right:14%;bottom:-11%;height:16%;z-index:1;border-radius:50%;background:radial-gradient(closest-side,rgba(0,0,10,.85),rgba(0,0,10,.4) 55%,rgba(0,0,10,0));opacity:0;transform:scale(.25,.4)}" +
    "#cbi .cbi-rip{position:absolute;left:4%;right:4%;bottom:-12%;height:18%;z-index:1;border-radius:50%;border:2px solid rgba(150,195,255,.7);opacity:0;transform:scale(.3,.3)}" +
    /* the drop: gravity in (ease-in), up out of each bounce (ease-out), 3 landings */
    "@-webkit-keyframes cbiDrop{0%{opacity:1;-webkit-transform:translateY(-120vh) rotateX(24deg);-webkit-animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "38%{-webkit-transform:translateY(0) rotateX(0);-webkit-animation-timing-function:cubic-bezier(0,.55,.45,1)}" +
    "56%{-webkit-transform:translateY(-15vh) rotateX(-4deg);-webkit-animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "72%{-webkit-transform:translateY(0);-webkit-animation-timing-function:cubic-bezier(0,.55,.45,1)}" +
    "81%{-webkit-transform:translateY(-3.6vh);-webkit-animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "90%,100%{opacity:1;-webkit-transform:translateY(0)}}" +
    "@keyframes cbiDrop{0%{opacity:1;transform:perspective(900px) translateY(-120vh) rotateX(24deg);animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "38%{transform:perspective(900px) translateY(0) rotateX(0);animation-timing-function:cubic-bezier(0,.55,.45,1)}" +
    "56%{transform:perspective(900px) translateY(-15vh) rotateX(-4deg);animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "72%{transform:perspective(900px) translateY(0) rotateX(0);animation-timing-function:cubic-bezier(0,.55,.45,1)}" +
    "81%{transform:perspective(900px) translateY(-3.6vh) rotateX(0);animation-timing-function:cubic-bezier(.55,0,1,.45)}" +
    "90%,100%{opacity:1;transform:perspective(900px) translateY(0) rotateX(0)}}" +
    /* squash & stretch, same clock as the drop */
    "@keyframes cbiSq{0%{transform:scale(.9,1.14)}34%{transform:scale(.92,1.1)}38%{transform:scale(1.2,.76)}43%{transform:scale(.93,1.08)}49%{transform:scale(1.02,.98)}56%{transform:scale(1,1)}69%{transform:scale(.97,1.04)}72%{transform:scale(1.1,.88)}77%{transform:scale(.98,1.03)}81%{transform:scale(1,1)}89%{transform:scale(1,1)}90%{transform:scale(1.04,.95)}95%{transform:scale(.995,1.01)}100%{transform:scale(1,1)}}" +
    "@-webkit-keyframes cbiSq{0%{-webkit-transform:scale(.9,1.14)}34%{-webkit-transform:scale(.92,1.1)}38%{-webkit-transform:scale(1.2,.76)}43%{-webkit-transform:scale(.93,1.08)}49%{-webkit-transform:scale(1.02,.98)}56%{-webkit-transform:scale(1,1)}72%{-webkit-transform:scale(1.1,.88)}77%{-webkit-transform:scale(.98,1.03)}81%,89%{-webkit-transform:scale(1,1)}90%{-webkit-transform:scale(1.04,.95)}100%{-webkit-transform:scale(1,1)}}" +
    /* floor shadow tightens and darkens as the logo nears the floor */
    "@keyframes cbiSh{0%{opacity:0;transform:scale(.25,.4)}38%{opacity:1;transform:scale(1.08,1)}56%{opacity:.45;transform:scale(.7,.75)}72%{opacity:1;transform:scale(1.04,1)}81%{opacity:.8;transform:scale(.92,.92)}90%,100%{opacity:.9;transform:scale(1,1)}}" +
    "@-webkit-keyframes cbiSh{0%{opacity:0;-webkit-transform:scale(.25,.4)}38%{opacity:1;-webkit-transform:scale(1.08,1)}56%{opacity:.45;-webkit-transform:scale(.7,.75)}72%{opacity:1;-webkit-transform:scale(1.04,1)}81%{opacity:.8;-webkit-transform:scale(.92,.92)}90%,100%{opacity:.9;-webkit-transform:scale(1,1)}}" +
    "@keyframes cbiRip{0%{opacity:.85;transform:scale(.35,.35)}100%{opacity:0;transform:scale(1.35,1.6)}}" +
    "@-webkit-keyframes cbiRip{0%{opacity:.85;-webkit-transform:scale(.35,.35)}100%{opacity:0;-webkit-transform:scale(1.35,1.6)}}" +
    "@keyframes cbiSheen{0%{transform:translateX(-140%) skewX(-12deg)}100%{transform:translateX(320%) skewX(-12deg)}}" +
    "@-webkit-keyframes cbiSheen{0%{-webkit-transform:translateX(-140%) skewX(-12deg)}100%{-webkit-transform:translateX(320%) skewX(-12deg)}}" +
    "@keyframes cbiGlow{0%{opacity:0;transform:scale(.6)}35%{opacity:1;transform:scale(1.05)}100%{opacity:.55;transform:scale(1)}}" +
    "@-webkit-keyframes cbiGlow{0%{opacity:0;-webkit-transform:scale(.6)}35%{opacity:1;-webkit-transform:scale(1.05)}100%{opacity:.55;-webkit-transform:scale(1)}}" +
    "#cbi.s1 .cbi-drop{will-change:transform;-webkit-animation:cbiDrop 1.5s linear .12s both;animation:cbiDrop 1.5s linear .12s both}" +
    "#cbi.s1 .cbi-sq{will-change:transform;-webkit-animation:cbiSq 1.5s linear .12s both;animation:cbiSq 1.5s linear .12s both}" +
    "#cbi.s1 .cbi-shadow{-webkit-animation:cbiSh 1.5s linear .12s both;animation:cbiSh 1.5s linear .12s both}" +
    "#cbi.s1 .cbi-rip{-webkit-animation:cbiRip .75s cubic-bezier(.1,.7,.3,1) .69s both;animation:cbiRip .75s cubic-bezier(.1,.7,.3,1) .69s both}" +
    "#cbi.s2 .cbi-sheen i{-webkit-animation:cbiSheen .95s cubic-bezier(.45,.05,.3,1) both;animation:cbiSheen .95s cubic-bezier(.45,.05,.3,1) both}" +
    "#cbi.s2 .cbi-glow{-webkit-animation:cbiGlow 1.1s ease-out both;animation:cbiGlow 1.1s ease-out both}" +
    "#cbi.s3 .cbi-drop,#cbi.s3 .cbi-sq{will-change:auto}" +
    "#cbi.s3 .cbi-shadow,#cbi.s3 .cbi-rip{opacity:0!important;-webkit-transition:opacity .3s;transition:opacity .3s}" +
    /* skipped / reduced motion: land at once */
    "#cbi.sk .cbi-drop,#cbi.sk .cbi-sq,#cbi.sk .cbi-shadow,#cbi.sk .cbi-rip,#cbi.sk .cbi-sheen i,#cbi.sk .cbi-glow{-webkit-animation:none!important;animation:none!important}" +
    "#cbi.sk .cbi-drop{opacity:1;-webkit-transform:none;transform:none}#cbi.sk .cbi-glow{opacity:.55;transform:none}" +
    /* who's watching */
    "#cbi .cbi-who{position:absolute;left:0;right:0;top:37.5%;display:flex;flex-direction:column;align-items:center;pointer-events:none;visibility:hidden}" +
    "#cbi.s3 .cbi-who{pointer-events:auto;visibility:visible}" +
    "#cbi .cbi-h{font-family:Sora,Inter,'Segoe UI',system-ui,sans-serif;font-size:clamp(22px,3.1vw,44px);font-weight:700;letter-spacing:-.01em;margin:0 0 3.6vh;opacity:0;transform:translateY(18px)}" +
    "#cbi .cbi-g{display:flex;flex-wrap:wrap;justify-content:center;gap:clamp(16px,2.6vw,44px);padding:0 4vw;max-width:96vw}" +
    "#cbi .cbi-p{display:flex;flex-direction:column;align-items:center;gap:1.4vh;background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:8px;outline:none;-webkit-tap-highlight-color:transparent;opacity:0;transform:translateY(30px) scale(.86)}" +
    "#cbi .cbi-av{position:relative;width:clamp(80px,10.5vw,156px);height:clamp(80px,10.5vw,156px);border-radius:24%;display:flex;align-items:center;justify-content:center;font-size:clamp(40px,5.4vw,82px);overflow:visible;" +
    "box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -10px 24px rgba(0,0,30,.28),0 14px 30px rgba(0,0,25,.55),0 2px 0 rgba(255,255,255,.08);transition:transform .28s cubic-bezier(.3,1.4,.5,1),box-shadow .28s ease}" +
    "#cbi .cbi-av:before{content:'';position:absolute;left:0;right:0;top:0;height:52%;border-radius:24% 24% 50% 50%/24% 24% 18% 18%;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,.06));pointer-events:none}" +
    "#cbi .cbi-av i{position:absolute;bottom:-9px;left:50%;transform:translateX(-50%);font:800 clamp(9px,1vw,13px)/1 Inter,sans-serif;font-style:normal;letter-spacing:.12em;background:#fff;color:#16205a;padding:4px 8px;border-radius:99px;box-shadow:0 3px 10px rgba(0,0,0,.35)}" +
    "#cbi .cbi-nm{font-size:clamp(14px,1.5vw,22px);font-weight:600;color:#b9c4e4;max-width:12em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:color .2s}" +
    "#cbi .cbi-p:hover .cbi-av,#cbi .cbi-p.f .cbi-av,#cbi .cbi-p:focus-visible .cbi-av{transform:translateY(-6px) scale(1.09);box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 0 0 3px #fff,0 0 0 7px rgba(110,160,255,.55),0 22px 44px rgba(20,60,200,.5)}" +
    "#cbi .cbi-p:hover .cbi-nm,#cbi .cbi-p.f .cbi-nm{color:#fff}" +
    "#cbi .cbi-p.f:focus-visible,#cbi .cbi-p:focus,#cbi .cbi-m:focus{box-shadow:none!important;outline:none!important}" +
    "#cbi .cbi-add .cbi-av{background:linear-gradient(180deg,rgba(255,255,255,.10),rgba(255,255,255,.03));border:2px dashed rgba(170,195,255,.45);box-shadow:none;color:#c3cbe2;font-weight:300}" +
    "#cbi .cbi-add .cbi-av:before{display:none}" +
    "#cbi .cbi-m{margin-top:4vh;background:rgba(255,255,255,.06);border:1px solid rgba(170,195,255,.32);color:#c3cbe2;font:600 clamp(12px,1.15vw,17px) Inter,sans-serif;padding:.65em 1.4em;border-radius:99px;cursor:pointer;outline:none;opacity:0;transition:background .2s,color .2s}" +
    "#cbi .cbi-m.f,#cbi .cbi-m:hover{background:#fff;color:#0b1336}" +
    "@keyframes cbiUp{0%{opacity:0;transform:translateY(30px) scale(.86)}60%{opacity:1;transform:translateY(-5px) scale(1.02)}100%{opacity:1;transform:none}}" +
    "@-webkit-keyframes cbiUp{0%{opacity:0;-webkit-transform:translateY(30px) scale(.86)}60%{opacity:1;-webkit-transform:translateY(-5px) scale(1.02)}100%{opacity:1;-webkit-transform:none}}" +
    "#cbi.s3 .cbi-h,#cbi.s3 .cbi-p,#cbi.s3 .cbi-m{-webkit-animation:cbiUp .62s cubic-bezier(.2,.8,.3,1) both;animation:cbiUp .62s cubic-bezier(.2,.8,.3,1) both}" +
    "#cbi.s3 .cbi-p .cbi-av{will-change:transform}" +
    /* welcome back */
    "#cbi .cbi-w{position:absolute;top:0;right:0;bottom:0;left:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;opacity:0;transition:opacity .5s ease;pointer-events:none}" +
    "#cbi.s4 .cbi-w{opacity:1}#cbi.s4 .cbi-who,#cbi.s4 .cbi-stage{opacity:0!important;transition:opacity .35s ease}" +
    "#cbi .cbi-w .a{position:relative;width:clamp(96px,12vw,176px);height:clamp(96px,12vw,176px);border-radius:24%;display:flex;align-items:center;justify-content:center;font-size:clamp(48px,6.4vw,94px);margin-bottom:3.2vh;box-shadow:inset 0 1px 0 rgba(255,255,255,.55),0 0 0 4px rgba(255,255,255,.14),0 0 60px rgba(90,130,255,.55);transform:scale(.7);transition:transform .9s cubic-bezier(.3,1.5,.5,1)}" +
    "#cbi .cbi-w .a:before{content:'';position:absolute;left:0;right:0;top:0;height:52%;border-radius:24% 24% 50% 50%/24% 24% 18% 18%;background:linear-gradient(180deg,rgba(255,255,255,.4),rgba(255,255,255,.05))}" +
    "#cbi.s4 .cbi-w .a{transform:scale(1)}" +
    "#cbi .cbi-w .l1{font-size:clamp(18px,2.6vw,36px);font-weight:500;color:#b9c4e4}" +
    "#cbi .cbi-w .l2{font-family:Sora,Inter,sans-serif;font-size:clamp(40px,6.6vw,100px);font-weight:800;letter-spacing:-.02em;line-height:1.05;padding:0 5vw;background:linear-gradient(180deg,#fff 30%,#c9d6ff);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}" +
    "#cbi .cbi-w .l3{margin-top:1.8vh;font-size:clamp(11px,1.25vw,17px);font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8fb4ff}" +
    /* phones (2026-12-22): this block comes after the base rules so it wins; the picker sits right under the logo and the pair is centred */
    "@media (max-width:600px){#cbi.s3 .cbi-stage{-webkit-transform:translateY(-50%) translateY(-17vh) scale(.56);transform:translateY(-50%) translateY(-17vh) scale(.56)}#cbi .cbi-who{top:calc(50% - 17vh + 10vw + 34px)}}" +
    "@media (prefers-reduced-motion:reduce){#cbi .cbi-stage{transition:none}#cbi.s3 .cbi-h,#cbi.s3 .cbi-p,#cbi.s3 .cbi-m{-webkit-animation:none;animation:none;opacity:1;transform:none}#cbi .cbi-w .a{transition:none}}";
  var RM = false; try { RM = !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) {}
  /*WIZWEEK*/ /* 2026-12-26 Wizarding Week (until Sat 2027-01-02 11:59 PM ET, wiz/wiz.js): on the default look the bouncing logo is
     replaced by a wand that waves through the air leaving a trail of gold light, then flicks and the wizarding Cable logo
     materializes in a burst of sparks. Same length (~2.4 s), same skip (tap / any key), transforms + opacity only, a short
     trail of small dots (fewer on TVs); reduced motion gets the plain fade. After the week it plays for the "Wizarding Week" Cable+ theme (window.__wiz.pick). */
  var WZ = !!(W.__wiz && W.__wiz.on && (W.__wiz.pick || Date.now() < (W.__wiz.end || 0) + (/[?&]wiz=1/.test(q) ? 9e12 : 0)) && !D.documentElement.hasAttribute("data-theme"));
  if (WZ) css += "" +
    "#cbi.wz{background:#07080b;color:#f1ebdf}" +
    "#cbi.wz .cbi-bg{background:radial-gradient(46% 38% at 50% 48%,rgba(var(--hc,212,172,104),.20),rgba(0,0,0,0) 70%),radial-gradient(60% 50% at 85% 0%,rgba(40,50,72,.55),rgba(0,0,0,0) 70%),#07080b url(wiz/night.jpg) center/cover no-repeat}" +
    "#cbi.wz .cbi-floor,#cbi.wz .cbi-shadow,#cbi.wz .cbi-rip{display:none}" +
    "#cbi.wz .cbi-drop{opacity:0;-webkit-transform:scale(.9);transform:scale(.9)}" +
    "#cbi.wz .cbi-logo{content:url(wiz/cable-logo-wiz.png)}" +
    "#cbi.wz .cbi-glow{background:radial-gradient(closest-side,rgba(255,226,160,.55),rgba(var(--hc,212,172,104),.2) 55%,rgba(0,0,0,0))}" +
    "#cbi.wz .cbi-stage{z-index:3}#cbi.wz .cbi-wand{position:absolute;left:0;top:0;width:44vw;max-width:720px;z-index:2;pointer-events:none;-webkit-transform-origin:4% 50%;transform-origin:4% 50%;opacity:0;will-change:transform,opacity}" +
    "html.tv #cbi.wz .cbi-wand{width:36vw}" +
    "#cbi.wz .cbi-wand img{display:block;width:100%;height:auto;filter:drop-shadow(0 .6vw 1vw rgba(0,0,0,.7))}" +
    "#cbi.wz .cbi-wand .tip{position:absolute;right:0;top:50%;width:1.2vw;height:1.2vw;margin:-.6vw -.6vw 0 0;border-radius:50%;background:radial-gradient(circle,#fffdf4 0,#ffe7a8 35%,rgba(255,200,90,0) 70%);box-shadow:0 0 1.4vw .5vw rgba(255,214,130,.55)}" +
    "@keyframes wzWave{0%{opacity:0;transform:translate(-30vw,96vh) rotate(-10deg)}10%{opacity:1}" +
    "28%{transform:translate(8vw,74vh) rotate(-40deg)}46%{transform:translate(24vw,60vh) rotate(-6deg)}" +
    "62%{transform:translate(16vw,70vh) rotate(-44deg)}78%{transform:translate(22vw,66vh) rotate(-16deg)}" +
    "90%{transform:translate(20vw,68vh) rotate(-54deg)}100%{opacity:1;transform:translate(20vw,70vh) rotate(-34deg)}}" +
    "@-webkit-keyframes wzWave{0%{opacity:0;-webkit-transform:translate(-30vw,96vh) rotate(-10deg)}10%{opacity:1}" +
    "28%{-webkit-transform:translate(8vw,74vh) rotate(-40deg)}46%{-webkit-transform:translate(24vw,60vh) rotate(-6deg)}" +
    "62%{-webkit-transform:translate(16vw,70vh) rotate(-44deg)}78%{-webkit-transform:translate(22vw,66vh) rotate(-16deg)}" +
    "90%{-webkit-transform:translate(20vw,68vh) rotate(-54deg)}100%{opacity:1;-webkit-transform:translate(20vw,70vh) rotate(-34deg)}}" +
    "@keyframes wzWout{0%{opacity:1;transform:translate(20vw,70vh) rotate(-34deg)}100%{opacity:0;transform:translate(12vw,86vh) rotate(-20deg)}}" +
    "@-webkit-keyframes wzWout{0%{opacity:1;-webkit-transform:translate(20vw,70vh) rotate(-34deg)}100%{opacity:0;-webkit-transform:translate(12vw,86vh) rotate(-20deg)}}" +
    "@keyframes wzMat{0%{opacity:0;transform:scale(.86)}40%{opacity:1}70%{transform:scale(1.03)}100%{opacity:1;transform:none}}" +
    "@-webkit-keyframes wzMat{0%{opacity:0;-webkit-transform:scale(.86)}40%{opacity:1}70%{-webkit-transform:scale(1.03)}100%{opacity:1;-webkit-transform:none}}" +
    "@keyframes wzBlur{0%{filter:blur(10px) brightness(2)}100%{filter:none}}" +
    "#cbi.wz.w1 .cbi-wand{-webkit-animation:wzWave 1.45s cubic-bezier(.45,.05,.35,1) both;animation:wzWave 1.45s cubic-bezier(.45,.05,.35,1) both}" +
    "#cbi.wz.w2 .cbi-wand{-webkit-animation:wzWout .55s ease-in .35s both;animation:wzWout .55s ease-in .35s both}" +
    "#cbi.wz.w2 .cbi-drop{-webkit-animation:wzMat .8s cubic-bezier(.2,.8,.3,1) both;animation:wzMat .8s cubic-bezier(.2,.8,.3,1) both}" +
    "html:not(.tv):not(.lite) #cbi.wz.w2 .cbi-logo{animation:wzBlur .7s ease-out both}" +
    "#cbi.wz.w2 .cbi-glow{-webkit-animation:cbiGlow 1.1s ease-out both;animation:cbiGlow 1.1s ease-out both}" +
    "#cbi.wz.sk .cbi-wand{display:none}#cbi.wz.sk .cbi-drop{opacity:1;-webkit-transform:none;transform:none;-webkit-animation:none;animation:none}" +
    "#cbi.wz .wzt{position:absolute;z-index:2;width:1vw;height:1vw;min-width:7px;min-height:7px;margin:-.5vw 0 0 -.5vw;border-radius:50%;pointer-events:none;background:radial-gradient(circle,#fffaf0 0,rgba(255,215,130,.9) 35%,rgba(255,190,80,0) 70%);-webkit-animation:wzTr 1.1s ease-out forwards;animation:wzTr 1.1s ease-out forwards}" +
    "@keyframes wzTr{0%{opacity:1;transform:scale(1)}100%{opacity:0;transform:translate(var(--dx,0),var(--dy,1.4vh)) scale(.2)}}" +
    "@-webkit-keyframes wzTr{0%{opacity:1;-webkit-transform:scale(1)}100%{opacity:0;-webkit-transform:translate(var(--dx,0),var(--dy,1.4vh)) scale(.2)}}" +
    "#cbi.wz .wzb{position:absolute;z-index:4;width:.9vw;height:.9vw;min-width:6px;min-height:6px;margin:-.45vw 0 0 -.45vw;border-radius:50%;pointer-events:none;background:radial-gradient(circle,#fffdf6 0,rgba(var(--hcl,236,208,152),.95) 35%,rgba(var(--hc,212,172,104),0) 70%);-webkit-animation:wzBu .9s cubic-bezier(.15,.8,.3,1) forwards;animation:wzBu .9s cubic-bezier(.15,.8,.3,1) forwards}" +
    "@keyframes wzBu{0%{opacity:1;transform:translate(0,0) scale(.5)}100%{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.1)}}" +
    "@-webkit-keyframes wzBu{0%{opacity:1;-webkit-transform:translate(0,0) scale(.5)}100%{opacity:0;-webkit-transform:translate(var(--dx),var(--dy)) scale(1.1)}}" +
    "#cbi.wz .cbi-h,#cbi.wz .cbi-w .l2{font-family:WizCinzel,Cinzel,Georgia,serif;letter-spacing:.03em}" +
    "#cbi.wz .cbi-w .l2{background:linear-gradient(180deg,#fff8ea 30%,rgb(var(--hcl,236,208,152)));-webkit-background-clip:text;background-clip:text}" +
    "#cbi.wz .cbi-w .l3{color:rgb(var(--hcl,236,208,152))}#cbi.wz .cbi-nm,#cbi.wz .cbi-w .l1{color:#c9c1b1}" +
    "#cbi.wz .cbi-p:hover .cbi-av,#cbi.wz .cbi-p.f .cbi-av,#cbi.wz .cbi-p:focus-visible .cbi-av{box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 0 0 3px #fff6e2,0 0 0 7px rgb(var(--hc,212,172,104)),0 0 2.4rem rgba(var(--hc,212,172,104),.6)}" +
    "#cbi.wz .cbi-add .cbi-av{border-color:rgba(236,222,196,.4);color:#d8cfbd}#cbi.wz .cbi-m{border-color:rgba(236,222,196,.3);color:#d8cfbd}" +
    "#cbi.wz .cbi-m.f,#cbi.wz .cbi-m:hover{background:#efe3c4;color:#2a1c0e}";
  /*/WIZWEEK*/

  var ov = null, items = [], fi = 0, mode = "", started = false;

  function P() { return W.CABLE_PROFILES; }
  function profs() { var p = P(); return p ? p.list() : [{ id: "p1", name: "Viewer", av: "\ud83d\ude00", col: "#6b4dff" }]; }
  function prof(id) { var l = profs(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }

  function power() { return D.getElementById("pwbtn"); }
  // Press the power button as soon as the lineup has loaded; go to Home (or the user's chosen start screen)
  function start(cb, home) {
    if (started) return; started = true;
    var tries = 0;
    (function go() {
      var b = power();
      if (locked()) { unhide(); W.addEventListener("cable-unlock", function () { started = false; start(cb, home); }, { once: true }); cb && cb(false); return; }
      if (b && !b.disabled) {
        try {
          var set = {}; try { set = JSON.parse(localStorage.getItem("cable_set") || "{}") || {}; } catch (e) {}
          if (home && !/[?&]start=/.test(location.search) && W.history && history.replaceState) {
            var orig = location.href;
            history.replaceState(history.state, "", location.pathname + (location.search ? location.search + "&" : "?") + "start=" + (set.start || "home") + location.hash);
            setTimeout(function () { try { history.replaceState(history.state, "", orig); } catch (e) {} }, 0);
          }
        } catch (e) {}
        b.click(); setTimeout(unhide, 800); cb && cb(true); return;
      }
      // lineup failed to load: show the power screen with its message
      var pl = D.querySelector(".pw-load");
      if (pl && /Couldn't load/.test(pl.textContent)) { unhide(); cb && cb(false); return; }
      if (++tries < 600) setTimeout(go, 100); else { unhide(); cb && cb(false); }
    })();
  }

  function cl(el, c) { c.split(" ").forEach(function (x) { el.classList.add(x); }); }
  function sheen() {
    try {
      var img = ov.querySelector(".cbi-logo"), sh = ov.querySelector(".cbi-sheen"), st = sh.style;
      var ok = W.CSS && CSS.supports && (CSS.supports("-webkit-mask-image", "url(a.png)") || CSS.supports("mask-image", "url(a.png)"));
      if (!ok) return;
      var set = function () {
        var u = "", c = "";
        try { c = getComputedStyle(img).content || ""; } catch (e) {}
        var m = /url\(["']?([^"')]+)["']?\)/.exec(c);
        u = m ? m[1] : img.currentSrc || img.src;
        st.webkitMaskImage = st.maskImage = 'url("' + u + '")';
        ov.classList.add("cbi-mask");
      };
      set();
    } catch (e) {}
  }
  function build() {
    if (!D.getElementById("cbi-css")) { var s = D.createElement("style"); s.id = "cbi-css"; s.textContent = css; (D.head || D.documentElement).appendChild(s); }
    ov = D.createElement("div"); ov.id = "cbi"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-label", "Cable");
    ov.innerHTML = '<div class="cbi-bg"></div><div class="cbi-floor"></div><div class="cbi-stage"><div class="cbi-glow"></div><div class="cbi-shadow"></div><div class="cbi-rip"></div>' +
      '<div class="cbi-drop"><div class="cbi-sq"><img class="cbi-logo brand" src="cable-logo.png" alt="Cable"><div class="cbi-sheen"><i></i></div></div></div></div>' +
      '<div class="cbi-who"></div><div class="cbi-w"></div>';
    if (WZ) { ov.className = "wz"; ov.insertAdjacentHTML("beforeend", '<div class="cbi-wand" aria-hidden="true"><img src="wiz/wand.svg" alt=""><i class="tip"></i></div>'); } /*WIZWEEK*/
    D.body.appendChild(ov);
    sheen();
    W.addEventListener("keydown", key, true);
  }
  function finish(ok) {
    W.removeEventListener("keydown", key, true);
    ss("cable_intro_done", "1");
    if (!ov) return;
    ov.classList.add("out");
    setTimeout(function () { if (ov && ov.parentNode) ov.parentNode.removeChild(ov); ov = null; }, 700);
  }

  function whoHTML() {
    var l = profs(), h = '<div class="cbi-h">Who\u2019s watching?</div><div class="cbi-g">';
    l.forEach(function (p) {
      h += '<button type="button" class="cbi-p" data-p="' + esc(p.id) + '"><span class="cbi-av" style="background:' + esc(p.col || "#6b4dff") + '">' + (W.CABLE_PFFACE ? W.CABLE_PFFACE(p) : esc(p.av || "\ud83d\ude00")) + (p.kids ? "<i>KIDS</i>" : "") + '</span><span class="cbi-nm">' + esc(p.name) + "</span></button>";
    });
    if (l.length < 6 && P()) h += '<button type="button" class="cbi-p cbi-add" data-p="+"><span class="cbi-av">+</span><span class="cbi-nm">Add profile</span></button>';
    h += "</div>";
    if (P()) h += '<button type="button" class="cbi-m" data-m="1">\u270e Manage profiles</button>';
    return h;
  }
  function showWho() {
    var w = ov.querySelector(".cbi-who"); w.innerHTML = whoHTML();
    items = [].slice.call(ov.querySelectorAll(".cbi-p,.cbi-m"));
    var hd = ov.querySelector(".cbi-h"); if (hd) hd.style.animationDelay = hd.style.webkitAnimationDelay = ".08s";
    items.forEach(function (b, i) { var d = (0.16 + i * 0.07).toFixed(2) + "s"; b.style.animationDelay = b.style.webkitAnimationDelay = d; });
    var cur = P() && P().cur(); fi = 0;
    items.forEach(function (b, i) { if (cur && b.dataset.p === cur.id) fi = i; });
    focus(fi); mode = "who";
    w.onclick = function (ev) { var b = ev.target.closest(".cbi-p,.cbi-m"); if (b) choose(b); };
  }
  function focus(i) {
    if (!items.length) return;
    fi = (i + items.length) % items.length;
    items.forEach(function (b, j) { b.classList.toggle("f", j === fi); });
    try { items[fi].focus({ preventScroll: true }); } catch (e) {}
  }
  function choose(b) {
    if (mode !== "who") return;
    if (b.dataset.m || b.dataset.p === "+") {
      // Hand off to the full profile manager (add / edit / delete), then come back here
      mode = "mgr"; W.removeEventListener("keydown", key, true);
      P().open(true);
      var t = setInterval(function () {
        if (D.querySelector(".cx-ov")) return;
        clearInterval(t); if (!ov) return;
        W.addEventListener("keydown", key, true); showWho();
      }, 300);
      return;
    }
    var id = b.dataset.p, cur = P() ? P().cur() : null;
    if (P() && cur && id !== cur.id) {
      ss("cable_intro_wel", id);
      mode = "switch";
      W.removeEventListener("keydown", key, true);   // let the Kids PIN pad have the keys
      P().switchTo(id);
      // If the switch was cancelled (wrong / no PIN), return to the picker
      var t2 = setInterval(function () {
        if (D.querySelector(".cx-ov")) return;
        clearInterval(t2);
        setTimeout(function () { if (ov && mode === "switch") { ss("cable_intro_wel", null); W.addEventListener("keydown", key, true); mode = "who"; focus(fi); } }, 1200);
      }, 400);
      return;
    }
    welcome(cur || prof(id) || profs()[0]);
  }
  function welcome(p) {
    mode = "wel";
    var sub = "";
    try { var K = W.CABLE_PERKS; if (K && K.on && K.on()) { var d = K.daysLeft ? K.daysLeft() : 0; sub = d > 3650 ? "Cable+ Founder \u00b7 Lifetime" : "Cable+ Member"; } } catch (e) {}
    if (p && p.kids) sub = "Kids profile";
    ov.querySelector(".cbi-w").innerHTML = '<div class="a" style="position:relative;background:' + esc(p.col || "#6b4dff") + '">' + (W.CABLE_PFFACE ? W.CABLE_PFFACE(p) : esc(p.av || "\ud83d\ude00")) + '</div><div class="l1">Welcome back,</div><div class="l2">' + esc(p.name || "Viewer") + "</div>" + (sub ? '<div class="l3">' + esc(sub) + "</div>" : "");
    ov.classList.add("s4");
    ss("cable_intro_done", "1");
    var t0 = Date.now();
    start(function (ok) {
      var wait = Math.max(0, 1900 - (Date.now() - t0));
      setTimeout(function () { finish(ok); }, ok ? wait : 0);
    }, true);
  }
  function key(ev) {
    if (!ov) return;
    var k = ev.key, c = ev.keyCode;
    var nav = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[k] || { 37: -1, 38: -1, 39: 1, 40: 1 }[c];
    var ok = k === "Enter" || k === " " || c === 13 || c === 23 || c === 66;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (mode !== "who") { if (mode === "logo" && (ok || nav)) skipLogo(); return; }
    if (nav) focus(fi + nav); else if (ok) choose(items[fi]);
  }
  var tA = 0, tB = 0;
  function skipLogo() { clearTimeout(tA); clearTimeout(tB); wzStop(); cl(ov, "s0 sk s3"); ov.classList.remove("s1"); ov.classList.remove("s2"); if (mode === "logo") showWho(); }

  /*WIZWEEK*/ var wzI = 0;
  function wzDot(cls, x, y, dx, dy) { var d = D.createElement("i"); d.className = cls; d.style.left = x + "px"; d.style.top = y + "px"; if (dx != null) { d.style.setProperty("--dx", dx + "px"); d.style.setProperty("--dy", dy + "px"); } ov.appendChild(d); setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1200); }
  function wzTrail() {   // a dot of light where the wand tip is, every 35 ms (70 ms on TVs)
    var tip = ov && ov.querySelector(".cbi-wand .tip"); if (!tip) return;
    var step = tv() ? 70 : 35;
    wzI = setInterval(function () {
      if (!ov) return wzStop();
      var r = tip.getBoundingClientRect(); if (!r.width) return;
      wzDot("wzt", r.left + r.width / 2, r.top + r.height / 2, ((Math.random() - .5) * 18).toFixed(0), (8 + Math.random() * 16).toFixed(0));
    }, step);
  }
  function wzStop() { clearInterval(wzI); wzI = 0; }
  function wzBurst() {
    var lg = ov && ov.querySelector(".cbi-drop"); if (!lg) return;
    var r = lg.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, n = tv() ? 12 : 22;
    for (var i = 0; i < n; i++) { var a = (i / n) * Math.PI * 2 + Math.random() * .3, d = r.width * (.35 + Math.random() * .4); wzDot("wzb", cx + Math.cos(a) * r.width * .12, cy + Math.sin(a) * r.height * .12, (Math.cos(a) * d).toFixed(0), (Math.sin(a) * d * .55).toFixed(0)); }
  }
  /*/WIZWEEK*/
  function run() {
    if (locked()) { unhide(); W.addEventListener("cable-unlock", run, { once: true }); return; }
    if (done && !wel) { start(); return; }          // same session: start straight away
    build();
    if (wel) {                                       // just switched profile: say hi, then Home
      var p = (P() && P().cur()) || prof(wel) || profs()[0];
      cl(ov, "s0 sk"); welcome(p); return;
    }
    mode = "logo";
    if (RM) {   // reduced motion: no drop, no bounce; a plain fade, then the picker
      cl(ov, "s0 sk");
      tB = setTimeout(function () { ov.classList.add("s3"); showWho(); }, 900);
    } else if (WZ) {   /*WIZWEEK*/ // wand: wave with a light trail (0-1.45 s), flick + burst + the logo materializes (1.45 s), picker at 2.42 s
      requestAnimationFrame(function () { requestAnimationFrame(function () { cl(ov, "s0 w1"); wzTrail(); }); });
      tA = setTimeout(function () { wzStop(); cl(ov, "w2 s2"); wzBurst(); }, 1450);
      tB = setTimeout(function () { ov.classList.add("s3"); showWho(); }, 2420);
    } else {
      requestAnimationFrame(function () { requestAnimationFrame(function () { cl(ov, "s0 s1"); }); });
      tA = setTimeout(function () { ov.classList.add("s2"); }, 1560);       // light sweep + glow after the last landing
      tB = setTimeout(function () { ov.classList.add("s3"); showWho(); }, 2420);
    }
    ov.addEventListener("click", function () { if (mode === "logo") skipLogo(); });
  }

  // Profiles synced from another device (pfsync.js) show up in the picker straight away
  W.addEventListener("cable-profiles-synced", function () {
    if (!ov || mode !== "who") return;
    var was = items[fi] && items[fi].dataset.p;
    showWho();
    if (was) items.forEach(function (b, i) { if (b.dataset.p === was) focus(i); });
  });

  W.CABLE_INTRO = { run: run, start: start, refresh: function () { try { W.dispatchEvent(new CustomEvent("cable-profiles-synced")); } catch (e) {} } };
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", run); else run();
})(window, document);
