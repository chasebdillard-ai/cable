# Cable Prism brand (v5) for the outward pages

Built 2026-12-31. **Switched OFF** until Chase approves the overhaul after device tests. With the switch off, every page
draws exactly as before (brand.js adds no class, loads no stylesheet and touches no element).

## Launch: the one-line flip

`brand/brand.js`, line `var LAUNCH = false;` → `var LAUNCH = true;` then push (Workers Builds deploys).
`/brand/*` is served with `max-age=0, must-revalidate` and the service worker does not cache `brand.js`, so the next page load
everywhere picks it up. Roll back = set it back to `false`.

Emails (same look, separate switch because they are sent by Workers / CI, not pages):
- `workers/cable-beta` (Roku Beta welcome) and `workers/cable-accounts` (password reset): Worker secret `BRAND_V5` = `1`
  (`npx wrangler secret put BRAND_V5` in each folder, or dashboard > Settings > Variables and Secrets, type Secret, so `deploy.sh` keeps it).
  Both Workers need their pending redeploy (`./deploy.sh`) for the code to be live at all.
- `scripts/perks_square.py` (Cable+ welcome): GitHub repo variable `BRAND_V5` = `1` (Settings > Secrets and variables > Actions > Variables); `perks-square.yml` passes it in.

## Preview before launch (per browser)

- `?brand=v5` on any of the pages turns the Prism look on in that browser and remembers it (localStorage `cable_brand_v5=1`), so it
  survives the Square / PayPal round trip.
- `?brand=off` forces the old look in that browser (even after launch); `?brand=auto` forgets the choice.

## Pages that load it (`<script src=".../brand/brand.js" data-page="...">` before `</head>`)

| data-page | page |
|---|---|
| `join` | `join.html` Cable+ sign-up & payment (Square + PayPal) |
| `rokubeta` | `roku-beta/index.html` Roku Beta Project sign-up & $10 payment |
| `link` | `link/index.html` sign in / create account for a TV (Cable only; `?app=ww` keeps WrestleWorld+'s look) |
| `type` | `link/type.html` type on your TV |
| `reset` | `reset.html` password reset |
| `check` | `check.html` Will Cable work on this TV? |
| `tv` | `tv.html` Get the App |
| `remote` | `remote/index.html` phone remote |
| `app` | `index.html`: only the Cable+ / Donors overlay (perks.js), the Donate box (donate.js) and the sign-in form (.od-form) |

## What it changes (presentation only)

- `brand-v5.css`: every rule is under `html.brand-v5`. Prism palette (bg #0B0912, cards #17131F / #201A2B, text #F7F5FA,
  secondary #B4ADC4, magenta #FF2E7E, gradient #FF8A3D → #FF2E7E → #7B4DFF), Inter, glass cards, gradient primary buttons,
  "Best value" label on the yearly plan, remote-friendly focus rings, "Cable is Able" lockup image as the page sign-off.
- `brand.js` swaps logo image files (old Cable logo → `cable-prism.svg`, old Cable+ logo → `cableplus-prism.png`) and adds the
  `v5-best` class to the yearly plan card. It never changes text, links, form fields, IDs, payment URLs or flows.
- PayPal's own buttons and checkout, and Square's hosted checkout, keep their own look (hosted by PayPal / Square).

Tests: `/workspace/work/cable-redesign/brand-test.js` (screenshots off/on), `brand-flow-test.js` (payment flows to the handoff),
`brand-app-test.js` (overlays in the app).
