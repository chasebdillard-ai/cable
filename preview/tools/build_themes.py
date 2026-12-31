#!/usr/bin/env python3
"""Cable Prism themes (2026-12-31, Chase): every theme the old app offered, re-skinning the Prism UI.
Writes preview/brand/themes.css (one html[data-theme] block per theme: palette, accents, focus ring, backgrounds,
card/button styling, type) and preview/config/themes.json (picker list, same ids / labels / Cable+ gating as themes.js).
The Prism CABLE logo never changes with a theme. Prism itself is the default (no data-theme). Re-run after editing THEMES."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def rgb(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(c * 2 for c in h)
    return '%d, %d, %d' % (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))

F_SYS = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif'
# id, label, era, member, desc, palette dict, extra css
THEMES = [
 dict(id="modern", label="Cable Porcelain", era="2026 \u00b7 Free", member=0,
      desc="Deep navy, porcelain-white type, violet and electric-blue accents.",
      bg="#050a1f", bg2="#08112b", card="#0e1838", card2="#15214a", text="#f4f6ff", muted="#aeb8d8", faint="#7f8bb0",
      a1="#7b5cff", a2="#2f7bff", a3="#a48bff", grad="linear-gradient(110deg, #6b4dff 0%, #2f7bff 100%)", on="#ffffff",
      live="#ff3b5c", ring="#8f7bff", radius=14, ui='"Nunito", ' + F_SYS, disp='"Nunito", ' + F_SYS,
      deco="radial-gradient(80% 60% at 85% -10%, rgba(107,77,255,.22), transparent 60%), radial-gradient(70% 50% at 0% 100%, rgba(47,123,255,.16), transparent 60%)"),
 dict(id="rust", label="Rusted Steel", era="2026 \u00b7 Free", member=0,
      desc="Weathered steel and rust, warm copper accents and glowing copper focus.",
      bg="#141312", bg2="#1a1816", card="#23201d", card2="#2b2724", text="#f1ece6", muted="#c9bfb4", faint="#9a8f84",
      a1="#d9733a", a2="#e59a5e", a3="#9c4a1e", grad="linear-gradient(115deg, #e59a5e 0%, #c8662e 55%, #8a3f1a 100%)", on="#1a0e06",
      live="#e0502a", ring="#e08a4e", radius=8, ui='"Lato", ' + F_SYS, disp='"Lato", ' + F_SYS,
      deco="linear-gradient(rgba(20,19,18,.84), rgba(20,19,18,.92)), url(\"../../rust-bg.jpg\") center/cover"),
 dict(id="classic", label="Modern (Original)", era="2026 \u00b7 Original", member=0,
      desc="Cable's original look: midnight cinema dark, crimson accents, frosted glass and pure white focus.",
      bg="#07090f", bg2="#0c0f17", card="#141823", card2="#1c2130", text="#ffffff", muted="#b9c0d0", faint="#858da0",
      a1="#e8173f", a2="#ff4d6d", a3="#b30f30", grad="linear-gradient(115deg, #ff4d6d 0%, #e8173f 60%, #b30f30 100%)", on="#ffffff",
      live="#e8173f", ring="#ffffff", ringglow="rgba(255,255,255,.35)", radius=12, ui=F_SYS, disp=F_SYS,
      css="html[data-theme=classic] .top.solid, html[data-theme=classic] .tabs { -webkit-backdrop-filter: blur(18px) saturate(1.3); backdrop-filter: blur(18px) saturate(1.3); background: rgba(12,15,23,.72); }"),
 dict(id="retro80s", label="Retro '80s", era="1986 \u00b7 CRT Box", member=0,
      desc="Early cable box: CRT scanlines, phosphor-green focus, neon cyan grid and amber highlights.",
      bg="#070914", bg2="#0d1024", card="#111736", card2="#18214d", text="#fff6d6", muted="#9de8ff", faint="#6fa9bf",
      a1="#ff2e97", a2="#ffb000", a3="#00e5ff", grad="linear-gradient(110deg, #ff2e97 0%, #ffb000 100%)", on="#0a0612",
      live="#ff2e97", ring="#39ff14", ringglow="rgba(57,255,20,.45)", radius=3, ui='"Courier New", Consolas, monospace', disp='"CableVT", "Courier New", monospace',
      deco="repeating-linear-gradient(0deg, rgba(0,0,0,.22) 0 1px, transparent 1px 3px), linear-gradient(rgba(0,229,255,.07) 1px, transparent 1px) 0 0/48px 48px, linear-gradient(90deg, rgba(0,229,255,.07) 1px, transparent 1px) 0 0/48px 48px",
      css="html[data-theme=retro80s] h1, html[data-theme=retro80s] h2 { text-shadow: 0 0 10px rgba(255,176,0,.45); letter-spacing: .02em; }"),
 dict(id="retro90s", label="Retro '90s", era="1996 \u00b7 Prevue", member=0,
      desc="Royal blue and golden yellow 1990s TV Guide Channel look with 3D bevels.",
      bg="#06123a", bg2="#0a1d59", card="#0d2570", card2="#14338f", text="#ffffff", muted="#d2e4ff", faint="#9bb4e0",
      a1="#ffd43b", a2="#ffe680", a3="#e62639", grad="linear-gradient(180deg, #ffe680 0%, #ffd43b 50%, #e0ac00 100%)", on="#06123a",
      live="#e62639", ring="#ffd43b", radius=3, ui='Verdana, Tahoma, sans-serif', disp='Verdana, Tahoma, sans-serif',
      css="html[data-theme=retro90s] .card, html[data-theme=retro90s] .hub, html[data-theme=retro90s] .grow, html[data-theme=retro90s] .ep { box-shadow: inset 2px 2px 0 rgba(255,255,255,.28), inset -2px -2px 0 rgba(0,0,0,.45); }\n"
          "html[data-theme=retro90s] .btn { border-radius: 3px; box-shadow: inset 2px 2px 0 rgba(255,255,255,.5), inset -2px -2px 0 rgba(0,0,0,.35); }"),
 dict(id="retro2000s", label="Retro 2000s", era="2006 \u00b7 HD Glass", member=0,
      desc="Glossy sapphire Aero glass, silver-chrome rims and electric aqua HD glow.",
      bg="#040e1d", bg2="#081a34", card="#0d2446", card2="#13325f", text="#f2f9ff", muted="#b4ddff", faint="#7fa6c9",
      a1="#38c6ff", a2="#6ee2ff", a3="#1a7fd0", grad="linear-gradient(180deg, #8fe9ff 0%, #38c6ff 48%, #1a7fd0 52%, #38c6ff 100%)", on="#03101f",
      live="#ff385c", ring="#6ee2ff", radius=10, ui='"Segoe UI", Tahoma, system-ui, sans-serif', disp='"Segoe UI", "Trebuchet MS", system-ui, sans-serif',
      deco="radial-gradient(90% 60% at 50% -10%, rgba(110,226,255,.22), transparent 60%)",
      css="html[data-theme=retro2000s] .card, html[data-theme=retro2000s] .hub, html[data-theme=retro2000s] .btn { box-shadow: inset 0 1px 0 rgba(255,255,255,.35), 0 0 0 1px rgba(200,220,240,.35); }\n"
          "html[data-theme=retro2000s] .top.solid, html[data-theme=retro2000s] .tabs { background: linear-gradient(180deg, rgba(40,90,150,.75), rgba(8,26,52,.9)); }"),
 dict(id="wood70s", label="1970s Woodgrain CRT", era="1978 \u00b7 Console TV", member=0,
      desc="Warm walnut woodgrain cabinet, phosphor glow and brushed chrome.",
      bg="#1d1109", bg2="#2a190e", card="#331e11", card2="#442816", text="#fff4dc", muted="#e8cfa0", faint="#b89d72",
      a1="#f5b841", a2="#d9532f", a3="#f2d194", grad="linear-gradient(115deg, #f5b841 0%, #d9532f 100%)", on="#1d1109",
      live="#d9532f", ring="#f2d194", radius=6, ui='"Trebuchet MS", Verdana, sans-serif', disp='Georgia, "Times New Roman", serif',
      deco="repeating-linear-gradient(92deg, rgba(0,0,0,.18) 0 3px, transparent 3px 11px, rgba(255,200,140,.05) 11px 13px, transparent 13px 23px), linear-gradient(180deg, #2a190e, #1d1109)"),
 dict(id="cyber2099", label="Cyberpunk 2099", era="2099 \u00b7 Holo HUD", member=0,
      desc="Neon magenta and electric cyan grid, angular holo-HUD panels and acid-yellow accents.",
      bg="#06020e", bg2="#0d0520", card="#13082b", card2="#1b0c3b", text="#eefcff", muted="#88f4ff", faint="#5fa9b5",
      a1="#ff2a85", a2="#fcee0a", a3="#00f0ff", grad="linear-gradient(110deg, #ff2a85 0%, #00f0ff 100%)", on="#06020e",
      live="#ff2a85", ring="#00f0ff", ringglow="rgba(0,240,255,.55)", radius=0, ui='"Courier New", Consolas, monospace', disp='"Courier New", Consolas, monospace',
      deco="linear-gradient(rgba(255,42,133,.08) 1px, transparent 1px) 0 0/40px 40px, linear-gradient(90deg, rgba(0,240,255,.08) 1px, transparent 1px) 0 0/40px 40px",
      css="html[data-theme=cyber2099] .card, html[data-theme=cyber2099] .hub, html[data-theme=cyber2099] .btn { clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px)); border-radius: 0; }\n"
          "html[data-theme=cyber2099] h1, html[data-theme=cyber2099] h2 { text-transform: uppercase; letter-spacing: .06em; }"),
 dict(id="hotel98", label="1998 Hotel TV", era="1998 \u00b7 Hospitality", member=0,
      desc="Late-'90s hotel welcome channel: deep emerald, brass gold and warm cream.",
      bg="#061c17", bg2="#092922", card="#0d362d", card2="#13473b", text="#fdf6e3", muted="#e5d9b8", faint="#b3a88a",
      a1="#d6a93a", a2="#f3d26b", a3="#8a6a1c", grad="linear-gradient(180deg, #f3d26b 0%, #c99a2e 100%)", on="#061c17",
      live="#c0392b", ring="#f3d26b", radius=6, ui='Verdana, Tahoma, sans-serif', disp='Georgia, "Times New Roman", serif',
      css="html[data-theme=hotel98] .card, html[data-theme=hotel98] .hub { box-shadow: 0 0 0 1px rgba(243,210,107,.45); }"),
 dict(id="dplus", label="This Isn\u2019t Like Disney+ At All \U0001F609", era="2019 \u00b7 Streaming", member=0,
      desc="Midnight-blue streaming look: soft rounded tiles, big shadows, a bright white outline and gentle zoom on focus.",
      bg="#1a1d29", bg2="#13151f", card="#252833", card2="#30333e", text="#f9f9f9", muted="#cacaca", faint="#9a9a9a",
      a1="#0072d2", a2="#3a8bff", a3="#0063e5", grad="linear-gradient(110deg, #0063e5 0%, #0483ee 100%)", on="#ffffff",
      live="#0483ee", ring="#f9f9f9", radius=10, ui='"Avenir Next", Avenir, Inter, "Helvetica Neue", Arial, sans-serif', disp='"Avenir Next", Avenir, Inter, "Helvetica Neue", Arial, sans-serif',
      deco="radial-gradient(farthest-side at 73% 21%, transparent, #1a1d29), linear-gradient(180deg, #192133 0%, #090b13 100%)",
      css="html[data-theme=dplus] .card { box-shadow: 0 26px 30px -10px rgba(0,0,0,.8), 0 0 0 3px rgba(249,249,249,.1); }\n"
          "html[data-theme=dplus] .card:hover, html[data-theme=dplus] .card:focus-visible, html[data-theme=dplus] .card.f { transform: scale(1.08); box-shadow: 0 40px 58px -16px rgba(0,0,0,.8), 0 0 0 4px #f9f9f9; }"),
 dict(id="liquidglass", label="Liquid Glass", era="2026 \u00b7 Glass", member=0,
      desc="Crystal-clear rounded glass with bright light-catching edges; the background shows right through.",
      bg="#05070d", bg2="#0a0e18", card="#121826", card2="#1b2234", text="#ffffff", muted="#d6def0", faint="#9aa6c0",
      a1="#64d2ff", a2="#ffffff", a3="#bf5af2", grad="linear-gradient(135deg, rgba(255,255,255,.95), rgba(220,235,255,.8))", on="#05070d",
      live="#ff453a", ring="#ffffff", ringglow="rgba(255,255,255,.5)", radius=22, ui='-apple-system, "SF Pro Text", BlinkMacSystemFont, "Segoe UI", Inter, sans-serif', disp='-apple-system, "SF Pro Display", BlinkMacSystemFont, "Segoe UI", Inter, sans-serif',
      deco="radial-gradient(40% 35% at 15% 20%, rgba(100,210,255,.35), transparent 70%), radial-gradient(35% 30% at 85% 30%, rgba(191,90,242,.32), transparent 70%), radial-gradient(45% 35% at 60% 95%, rgba(255,69,58,.22), transparent 70%)",
      css="html[data-theme=liquidglass] .card, html[data-theme=liquidglass] .hub, html[data-theme=liquidglass] .grow, html[data-theme=liquidglass] .ep, html[data-theme=liquidglass] .btn.sec { background-color: rgba(255,255,255,.07); -webkit-backdrop-filter: blur(22px) saturate(1.6); backdrop-filter: blur(22px) saturate(1.6); box-shadow: inset 0 1px 0 rgba(255,255,255,.45), inset 0 0 0 1px rgba(255,255,255,.14); }\n"
          "html[data-theme=liquidglass] .top.solid, html[data-theme=liquidglass] .tabs { background: rgba(255,255,255,.08); -webkit-backdrop-filter: blur(24px) saturate(1.8); backdrop-filter: blur(24px) saturate(1.8); }"),
 dict(id="productred", label="iRed XR", era="2018 \u00b7 iPhone XR", member=1,
      desc="Super shiny glossy red glass like the iPhone XR (PRODUCT)RED, with polished silver focus.",
      bg="#3a0006", bg2="#55000a", card="#7a000e", card2="#a50014", text="#ffffff", muted="#ffe3e3", faint="#ffb3b3",
      a1="#ffffff", a2="#ffd6d6", a3="#d9d9d9", grad="linear-gradient(180deg, #ffffff 0%, #e6e6e6 55%, #bdbdbd 100%)", on="#8a0010",
      live="#ffffff", ring="#e8e8e8", ringglow="rgba(255,255,255,.6)", radius=18, ui='-apple-system, "SF Pro Text", "Segoe UI", Inter, sans-serif', disp='-apple-system, "SF Pro Display", "Segoe UI", Inter, sans-serif',
      deco="radial-gradient(120% 70% at 50% -20%, rgba(255,90,100,.55), transparent 60%), linear-gradient(180deg, #6a000c 0%, #3a0006 60%)",
      css="html[data-theme=productred] .card, html[data-theme=productred] .hub, html[data-theme=productred] .btn.sec { box-shadow: inset 0 1px 0 rgba(255,255,255,.55), inset 0 -10px 24px rgba(0,0,0,.25); }"),
 dict(id="cableflix", label="Cableflix", era="2026 \u00b7 Streaming", member=1,
      desc="Modern Netflix-style look: jet black, flat dark tiles, signature red accents and crisp white focus outlines.",
      bg="#141414", bg2="#181818", card="#1f1f1f", card2="#2a2a2a", text="#ffffff", muted="#e5e5e5", faint="#a3a3a3",
      a1="#e50914", a2="#ff3d47", a3="#b20710", grad="linear-gradient(0deg, #e50914, #e50914)", on="#ffffff",
      live="#e50914", ring="#ffffff", ringglow="rgba(0,0,0,0)", radius=4, ui='"Helvetica Neue", Helvetica, Arial, sans-serif', disp='"Helvetica Neue", Helvetica, Arial, sans-serif',
      css="html[data-theme=cableflix] .btn { border-radius: 4px; }\nhtml[data-theme=cableflix] .btn.pri { background: #fff; color: #000; text-shadow: none; box-shadow: none; }"),
 dict(id="cableubi", label="Cable-ubi", era="2026 \u00b7 Free Streaming", member=1,
      desc="Modern Tubi-style look: deep purple-black, electric purple focus, bright yellow highlights and rounded pills.",
      bg="#0a0014", bg2="#12021f", card="#1a0a2e", card2="#24113d", text="#ffffff", muted="#e4dcf5", faint="#a597c0",
      a1="#fff200", a2="#c7a6ff", a3="#7b2cff", grad="linear-gradient(0deg, #fff200, #fff200)", on="#0a0014",
      live="#ff3b5c", ring="#9b5cff", ringglow="rgba(155,92,255,.6)", radius=10, ui='"Poppins", "Avenir Next", Montserrat, system-ui, sans-serif', disp='"Poppins", "Avenir Next", Montserrat, system-ui, sans-serif',
      css="html[data-theme=cableubi] .btn { border-radius: 999px; }"),
 dict(id="holidays", label="Home for the Holidays", era="1990s \u00b7 Christmas", member=0,
      desc="A '90s Christmas: twinkling string lights, red-and-green wrapping paper and gold foil focus.",
      bg="#0b2a18", bg2="#0e331e", card="#123d25", card2="#17492d", text="#fffaf0", muted="#f3e7c9", faint="#c3b48f",
      a1="#e3263c", a2="#f4c84a", a3="#1f8a4c", grad="linear-gradient(115deg, #e3263c 0%, #f4c84a 100%)", on="#ffffff",
      live="#e3263c", ring="#f4c84a", ringglow="rgba(244,200,74,.55)", radius=10, ui='"Trebuchet MS", Verdana, system-ui, sans-serif', disp='Georgia, "Times New Roman", serif',
      deco="radial-gradient(circle at 20px 10px, #ff3b3b 0 4px, transparent 5px) 0 0/80px 22px repeat-x, radial-gradient(circle at 40px 12px, #ffd84a 0 4px, transparent 5px) 0 0/80px 22px repeat-x, radial-gradient(circle at 60px 10px, #3bdc6a 0 4px, transparent 5px) 0 0/80px 22px repeat-x, radial-gradient(circle at 80px 12px, #4aa8ff 0 4px, transparent 5px) 0 0/80px 22px repeat-x, repeating-linear-gradient(45deg, rgba(227,38,60,.07) 0 18px, rgba(31,138,76,.07) 18px 36px)"),
 dict(id="citysix", label="Cable City VI", era="2026 \u00b7 Leonida", member=1,
      desc="Vice-style sunset: purple-to-pink-to-orange skies, palm silhouettes, comic-panel frames and chunky rounded type.",
      bg="#1b1033", bg2="#22163f", card="#2a1b4d", card2="#33215c", text="#ffffff", muted="#efe2ff", faint="#b9a6d9",
      a1="#ff3d8b", a2="#ffa94d", a3="#7fe3e0", grad="linear-gradient(110deg, #7b3dff 0%, #ff3d8b 50%, #ffa94d 100%)", on="#ffffff",
      live="#ff3d8b", ring="#ffffff", radius=14, ui='"Arial Rounded MT Bold", ui-rounded, "Varela Round", Nunito, system-ui, sans-serif', disp='"Arial Rounded MT Bold", ui-rounded, "Varela Round", Nunito, system-ui, sans-serif',
      deco="linear-gradient(180deg, #2a1650 0%, #6b2a7a 45%, #d8466e 75%, #ff9a4d 100%) fixed",
      css="html[data-theme=citysix] .card, html[data-theme=citysix] .hub { box-shadow: 0 0 0 3px #120a22, 4px 4px 0 3px #120a22; }"),
 dict(id="ps2", label="CableStation 2", era="2000 \u00b7 Console", member=1,
      desc="Classic 2000 console menu: black with drifting blue fog and soft glowing blue selections.",
      bg="#000000", bg2="#05081a", card="#070d24", card2="#0b1534", text="#e6ecf5", muted="#9aa3b5", faint="#6c7487",
      a1="#3a8cff", a2="#6fc8ff", a3="#1b3fa8", grad="linear-gradient(110deg, #1b3fa8 0%, #3a8cff 60%, #6fc8ff 100%)", on="#ffffff",
      live="#3a8cff", ring="#6fc8ff", ringglow="rgba(58,140,255,.7)", radius=14, ui='"Arial Rounded MT Bold", ui-rounded, "Varela Round", Nunito, system-ui, sans-serif', disp='"Arial Rounded MT Bold", ui-rounded, Nunito, system-ui, sans-serif',
      deco="radial-gradient(50% 40% at 20% 30%, rgba(40,90,220,.28), transparent 70%), radial-gradient(45% 35% at 80% 70%, rgba(30,70,200,.22), transparent 70%), #000"),
 dict(id="gbc", label="Cable Boy COLOR", era="1998 \u00b7 Handheld", member=1,
      desc="See-through purple plastic with the circuit board showing, dark screen bezels, bold italic type and bright highlights.",
      bg="#4b3a84", bg2="#57449a", card="#2b2b3a", card2="#3a3a4d", text="#ffffff", muted="#ece6ff", faint="#c4b8ec",
      a1="#dbab06", a2="#b80b3f", a3="#2fa7a0", grad="linear-gradient(110deg, #b80b3f 0%, #3a5bd9 30%, #2fa77a 55%, #dbab06 80%, #2fa7a0 100%)", on="#ffffff",
      live="#b80b3f", ring="#dbab06", radius=8, ui='"Helvetica Neue", Arial, system-ui, sans-serif', disp='"Arial Black", "Helvetica Neue", Arial, sans-serif',
      deco="linear-gradient(90deg, rgba(219,171,6,.12) 2px, transparent 2px) 0 0/64px 64px, linear-gradient(rgba(47,167,160,.12) 2px, transparent 2px) 0 0/64px 64px, radial-gradient(circle at 32px 32px, rgba(219,171,6,.25) 0 3px, transparent 4px) 0 0/64px 64px, #4b3a84",
      css="html[data-theme=gbc] h1, html[data-theme=gbc] h2 { font-style: italic; }\nhtml[data-theme=gbc] .card, html[data-theme=gbc] .hub { box-shadow: 0 0 0 4px #2b2b3a; }"),
 dict(id="hogwarts", label="Cable and the Sorcerer's Theme", era="1997 \u00b7 Wizarding", member=1,
      desc="Misty midnight castle sky with floating candles and drifting sparkles, gold-foil lettering and glowing gold selections.",
      bg="#060b1e", bg2="#0a1330", card="#0d1838", card2="#122046", text="#f7ecd0", muted="#d9c9a0", faint="#a8996f",
      a1="#f2c14e", a2="#ffe08a", a3="#7f0909", grad="linear-gradient(115deg, #ffe08a 0%, #f2c14e 50%, #b8862b 100%)", on="#2a1a00",
      live="#b3122e", ring="#f2c14e", ringglow="rgba(242,193,78,.6)", radius=10, ui='Georgia, "Palatino Linotype", serif', disp='"CableCinzel", "Palatino Linotype", "Book Antiqua", Palatino, serif',
      deco="radial-gradient(circle at 12% 18%, rgba(255,214,120,.55) 0 2px, transparent 3px), radial-gradient(circle at 78% 12%, rgba(255,214,120,.5) 0 2px, transparent 3px), radial-gradient(circle at 42% 8%, rgba(255,214,120,.45) 0 2px, transparent 3px), radial-gradient(circle at 90% 40%, rgba(255,214,120,.4) 0 1.5px, transparent 2.5px), radial-gradient(80% 50% at 50% 0%, rgba(80,100,180,.3), transparent 70%), #060b1e"),
 dict(id="western", label="Classic Western", era="1880 \u00b7 Old West", member=0,
      desc="Saddle leather and dark wood planks, parchment cards, rope trim, brass and rust, Old West lettering.",
      bg="#1e120a", bg2="#2b1a10", card="#3a2414", card2="#4a2e19", text="#f6e9cc", muted="#e0c79c", faint="#b09670",
      a1="#c9a24a", a2="#e0c27a", a3="#a33b20", grad="linear-gradient(115deg, #e0c27a 0%, #c9a24a 50%, #a33b20 100%)", on="#1e120a",
      live="#a33b20", ring="#e0c27a", radius=6, ui='Inter, "Segoe UI", system-ui, sans-serif', disp='"CableRye", Rockwell, Georgia, serif',
      deco="repeating-linear-gradient(0deg, rgba(0,0,0,.28) 0 2px, transparent 2px 64px), repeating-linear-gradient(90deg, rgba(255,220,170,.03) 0 1px, transparent 1px 7px), linear-gradient(180deg, #2b1a10, #1e120a)",
      css="html[data-theme=western] .card, html[data-theme=western] .hub { box-shadow: 0 0 0 3px #e8d5a8, 0 0 0 5px #6b4a2a; }\nhtml[data-theme=western] .top.solid { border-bottom: 3px dashed rgba(201,162,74,.6); }"),
 dict(id="timemachine", label="Time Machine '95", era="1995 \u00b7 Cable+", member=1,
      desc="Cable TV in 1995: CRT scanlines, a green on-screen channel number feel, gold and red guide colors.",
      bg="#060b2e", bg2="#0a1240", card="#101b5a", card2="#15236e", text="#ffffff", muted="#cfe0ff", faint="#93a6d6",
      a1="#ffc21a", a2="#e8312a", a3="#7ff3ff", grad="linear-gradient(180deg, #ffd65a 0%, #ffc21a 50%, #e8a000 100%)", on="#060b2e",
      live="#e8312a", ring="#39ff14", ringglow="rgba(57,255,20,.45)", radius=4, ui='Inter, "Segoe UI", system-ui, sans-serif', disp='"CableBarlowC", "Arial Narrow", "Roboto Condensed", Impact, sans-serif',
      deco="repeating-linear-gradient(0deg, rgba(0,0,0,.25) 0 1px, transparent 1px 3px), radial-gradient(90% 70% at 50% 40%, #0a1240, #04081f)",
      css="html[data-theme=timemachine] h1, html[data-theme=timemachine] h2 { text-transform: uppercase; letter-spacing: .03em; }"),
 dict(id="custom", label="Make Your Own", era="You \u00b7 Custom", member=1,
      desc="Pick your own background, accent and text colors, plus the font.", custom=True),
 dict(id="wizarding", label="Wizarding Week", era="2026 \u00b7 Wizarding", member=1,
      desc="A moody wizarding night: smoked glass, parchment type and gold.",
      bg="#0a0b10", bg2="#10121a", card="#171a24", card2="#20232f", text="#efe3c4", muted="#cbbd98", faint="#988c6c",
      a1="#d4af37", a2="#f0d78a", a3="#6e4bb0", grad="linear-gradient(115deg, #f0d78a 0%, #d4af37 55%, #8a6d2b 100%)", on="#1a1206",
      live="#b3122e", ring="#d4af37", ringglow="rgba(212,175,55,.55)", radius=12, ui='Georgia, "Palatino Linotype", serif', disp='"CableCinzel", Georgia, serif',
      deco="linear-gradient(rgba(10,11,16,.8), rgba(10,11,16,.92)), url(\"../../wiz/night.jpg\") center/cover",
      css="html[data-theme=wizarding] .card, html[data-theme=wizarding] .hub, html[data-theme=wizarding] .btn.sec { -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: inset 0 0 0 1px rgba(212,175,55,.22); }"),
]

FONTS = """@font-face { font-family: "Nunito"; src: url("../../fonts/nunito-latin.woff2") format("woff2"); font-weight: 200 1000; font-display: swap; }
@font-face { font-family: "Lato"; src: url("../../fonts/lato-300-latin.woff2") format("woff2"); font-weight: 300; font-display: swap; }
@font-face { font-family: "CableRye"; src: url("../../fonts/rye-400.woff2") format("woff2"); font-display: swap; }
@font-face { font-family: "CableVT"; src: url("../../fonts/vt323-400.woff2") format("woff2"); font-display: swap; }
@font-face { font-family: "CableBarlowC"; src: url("../../fonts/barlowcond-700.woff2") format("woff2"); font-weight: 700; font-display: swap; }
@font-face { font-family: "CableCinzel"; src: url("../../fonts/cinzel-latin.woff2") format("woff2"); font-weight: 400 900; font-display: swap; }
"""

def block(t):
    i = t['id']; glow = t.get('ringglow') or 'rgba(%s, .5)' % rgb(t['ring'])
    v = {
        '--bg': t['bg'], '--bg-2': t['bg2'], '--card': t['card'], '--card-2': t['card2'], '--text': t['text'], '--muted': t['muted'], '--faint': t['faint'],
        '--accent': t['a1'], '--accent-2': t['a2'], '--accent-3': t['a3'], '--accent-grad': t['grad'], '--on-accent': t['on'], '--on-accent-shadow': 'none',
        '--line': 'rgba(%s, .12)' % rgb(t['muted']), '--live': t['live'], '--live-soft': 'rgba(%s, .22)' % rgb(t['live']),
        '--ring': '0 0 0 3px %s, 0 0 26px -4px %s' % (t['ring'], glow), '--ring-thin': '0 0 0 2px %s, 0 0 14px -4px %s' % (t['ring'], glow),
        '--bg-rgb': rgb(t['bg']), '--card-rgb': rgb(t['card']), '--a1-rgb': rgb(t['a1']), '--a2-rgb': rgb(t['a2']), '--a3-rgb': rgb(t['a3']),
        '--radius': '%dpx' % t['radius'], '--ui': t['ui'], '--display': t['disp'], '--warn': '#ff8a8a',
    }
    out = 'html[data-theme="%s"] {\n%s\n}\n' % (i, '\n'.join('  %s: %s;' % kv for kv in v.items()))
    if t.get('deco'):
        out += 'html[data-theme="%s"] { background: %s, %s; background-attachment: fixed; }\nhtml[data-theme="%s"] body { background: transparent; }\n' % (i, t['deco'], t['bg'], i) if not t['deco'].endswith(('#000', '#4b3a84', '#060b1e', ' fixed')) else \
               'html[data-theme="%s"] { background: %s; background-attachment: fixed; }\nhtml[data-theme="%s"] body { background: transparent; }\n' % (i, t['deco'].replace(' fixed', ''), i)
    if t.get('css'): out += t['css'] + '\n'
    return out

CUSTOM = """/* Make Your Own: x/themes.js sets --bg/--text/--accent... inline from cable_theme_custom; these follow them */
html[data-theme="custom"] { --on-accent-shadow: none; --radius: 12px; }
"""
COMMON = """/* every theme: the Prism CABLE logo stays exactly the same (Chase, 2026-12-31) - no .logo rules here.
   Buttons/chips follow the theme radius; the primary button uses the theme gradient + its text color. */
html[data-theme] .btn.pri { background: var(--accent-grad); color: var(--on-accent); text-shadow: none; }
html[data-theme] .nav a.on { color: var(--text); }
/* selected chip: the theme's text color as the fill, its background color as the label (2026-12-31: was text-on-text = invisible in every theme);
   the guide's "Now" chip keeps the theme gradient + its on-accent text */
html[data-theme] .chip.on:not(.now) { background: var(--text); color: var(--bg); }
html[data-theme] .timebar .chip.now { background: var(--accent-grad); color: var(--on-accent); }
@media (prefers-reduced-motion: reduce) { html[data-theme] { background-attachment: scroll; } }
"""

def main():
    css = '/* GENERATED by preview/tools/build_themes.py - do not hand edit. Cable themes on the Prism UI (2026-12-31). */\n' + FONTS + COMMON + CUSTOM
    css += ''.join(block(t) for t in THEMES if not t.get('custom'))
    open(os.path.join(ROOT, 'brand', 'themes.css'), 'w').write(css)
    lst = [{'id': 'prism', 'label': 'Cable Prism', 'era': '2026 \u00b7 Default', 'member': 0, 'desc': "Cable's look: night ink with the ember, magenta and violet Prism gradient.", 'sw': ['#0B0912', '#17131F', '#FF2E7E', 'linear-gradient(110deg, #FF8A3D, #FF2E7E 45%, #7B4DFF)']}]
    for t in THEMES:
        sw = ['#202a44', '#2a3654', '#f5b841', '#f5b841'] if t.get('custom') else [t['bg'], t['card'], t['a1'], t['grad']]
        lst.append({'id': t['id'], 'label': t['label'], 'era': t['era'], 'member': t['member'], 'desc': t['desc'], 'sw': sw})
    json.dump({'_help': 'GENERATED by preview/tools/build_themes.py. Picker list for x/themes.js (ids/labels/gating match the old themes.js).', 'themes': lst},
              open(os.path.join(ROOT, 'config', 'themes.json'), 'w'), indent=1, ensure_ascii=False)
    print(len(THEMES), 'themes;', len(css), 'bytes css')

if __name__ == '__main__':
    main()
