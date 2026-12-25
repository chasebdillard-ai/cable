#!/usr/bin/env python3
"""Builds Cable's private Studio apps (owner only) from these sources:
   studio/live/  Cable Live Ratings   (core + live)   studio/od/  Cable On Demand Ratings (core + od)   studio/play/  Cable Play Admin (core + play + play_*.js add-on tabs, 2026-12-24)
Each app: index.html (CSS/JS inlined), manifest.webmanifest, sw.js (network only), icons. Run: python3 studio/_src/build.py
Icons come from studio/_src/icons/{live,od}_1024.png."""
import json, os
from PIL import Image, ImageFilter
H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(H)
rd = lambda f: open(os.path.join(H, f), encoding="utf-8").read()
APPS = {
  "live": dict(name="Cable Live Ratings", short="Cable Live", theme="#8f0f24", desc="Private live TV ratings for Cable's owner."),
  "od": dict(name="Cable On Demand Ratings", short="Cable OD", theme="#08706c", desc="Private On Demand ratings for Cable's owner."),
  "play": dict(name="Cable Play Admin", short="Cable Play", theme="#c8102e", desc="Private Cable Play controls for Cable's owner: Pick 'Em, Request Line, First Look."),
}
for k, a in APPS.items():
  out = os.path.join(ROOT, k); os.makedirs(out, exist_ok=True)
  src = Image.open(os.path.join(H, "icons", k + "_1024.png")).convert("RGB")
  for n in (180, 192, 512): src.resize((n, n), Image.LANCZOS).save(os.path.join(out, f"icon-{n}.png"), optimize=True)
  # maskable: the art at 80% on a blurred, enlarged copy of itself (safe zone = centre 80%)
  bg = src.resize((512, 512), Image.LANCZOS).filter(ImageFilter.GaussianBlur(24)); fg = src.resize((410, 410), Image.LANCZOS); bg.paste(fg, (51, 51))
  bg.save(os.path.join(out, "icon-maskable-512.png"), optimize=True)
  base = f"/studio/{k}/"
  man = {"name": a["name"], "short_name": a["short"], "description": a["desc"], "id": base, "start_url": base, "scope": base, "display": "standalone",
         "orientation": "any", "background_color": "#f7f7f5", "theme_color": a["theme"],
         "icons": [{"src": f"{base}icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                   {"src": f"{base}icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                   {"src": f"{base}icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
  open(os.path.join(out, "manifest.webmanifest"), "w").write(json.dumps(man, indent=2) + "\n")
  open(os.path.join(out, "sw.js"), "w").write(
    f"/* {a['name']} (owner only): network only, nothing cached. Its own scope ({base}) keeps Cable's main service worker out. */\n"
    "self.addEventListener('install', function () { self.skipWaiting(); });\n"
    "self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });\n"
    "self.addEventListener('fetch', function (e) { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(function () { return new Response('<meta name=viewport content=\"width=device-width\"><p style=\"font:16px system-ui;padding:2rem\">You\\u2019re offline.</p>', { headers: { 'Content-Type': 'text/html' } }); })); });\n")
  html = f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<!-- {a['name']}: private owner-only app (2026-12-23). Not linked anywhere viewers can see; sources in studio/_src (not served). -->
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta name="referrer" content="no-referrer">
<title>{a['name']}</title>
<meta name="theme-color" content="{a['theme']}">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="{a['short']}">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="{base}manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="{base}icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="{base}icon-180.png">
<style>{rd('core.css')}{rd(k + '.css')}</style>
</head><body><noscript>This app needs JavaScript.</noscript>
<script>{rd('core.js')}
{rd(k + '.js')}
{''.join(rd(x) + chr(10) for x in sorted(os.listdir(H)) if x.startswith(k + '_') and x.endswith('.js'))}{rd('boot.js')}</script>
</body></html>
"""
  open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(html)
  print("built", out)
