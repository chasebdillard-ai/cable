# Cable for Roku 5.0 (Prism): performance choices and budgets

Target: a basic HD Roku (Roku Express / older HD sticks: 512 MB to 1 GB RAM, slow CPU) has to feel smooth.
Every Roku gets the same screens, content and look. Nothing is turned off on cheaper models. Smoothness comes from
how the work is done.

## What makes it fast
| Choice | Why it matters on a basic Roku |
|---|---|
| **Native RowList / MarkupGrid** for every rail and grid | The Roku scrolls, recycles cards and animates focus in firmware. 4.3 redrew whole rows in BrightScript on every key press. |
| **Cards are recycled** (`P5Item`: about 12 nodes, all created once in `init()`) | Scrolling never creates nodes. Only the cards on screen, plus a small buffer, exist. |
| **Pages are parsed and built off the render thread** (`P5Task`: fetch, ParseJson, ContentNode tree) | Opening Home, a hub or a grid doesn't freeze the remote. The render thread only attaches the finished tree. |
| **Server-driven, pre-computed feeds** (`roku/v5/*.json`, built in CI by `scripts/build_roku_v5.py`) | Genre rules, hub membership, Top 10, hero picks and live-event windows are worked out once on the server, not per device. Home is 49 KB. |
| **Pre-sized images** (`roku/v5/img`): posters 200x300 (about 15 KB), wide cards 448x252, hero 1280x720 (about 100 KB), hub/genre tiles 320x180 pre-rendered with logo and gradient | The Roku never downloads or decodes a full-size poster or a 1920x1080 backdrop. |
| **Decode at card size** (`loadWidth` / `loadHeight` on every Poster) | Texture memory per poster is about 250 KB instead of several MB. |
| **Pre-rendered effects** (`images/p5`, `tools/make_prism.py`): focus ring + glow 9-patch, gradient buttons, hero scrim, Top 10 numerals, rounded-corner mask, badges | No runtime gradients, glows or shadows. A glow is one bitmap. |
| **No per-frame BrightScript** | The hero changes slides on an 8 s Timer, live cards on the 5 s app tick, and Up Next on a 1 s Timer. The only animations are short native Animation nodes (0.3 s zone slide, 0.45 s backdrop cross-fade). |
| **Cross-fade only after load** | The next hero backdrop loads in a hidden Poster and fades in once ready, so a slow image never leaves the hero black. |
| **Live cards update in place** (`rev` field) | Program and progress changes touch a few fields. The list is never rebuilt for them. |
| **One small schedule file per hour** (`roku/v5/now/<hour>.json`, about 3 KB) | "On Now" never loads a channel's full schedule file (those are 400 to 800 KB). |
| **Fonts**: Inter 400/600/700, already in the package | Font nodes are cached by size. No new font files. |

## Budgets (FHD layout coordinates; the OS scales once on HD models)
| Item | Budget |
|---|---|
| Nodes per card | ≤ 14 (Poster x6, Label x3, Rectangle x2, ring, mask) |
| Cards alive on Home | about 7 per visible row x 3 to 4 rows + buffer ≈ 40 (RowList recycling) |
| Home feed | ≤ 80 KB JSON (now 49 KB); a genre grid ≤ 60 KB |
| Image bytes on first Home screen | hero ≈ 100 KB + about 10 posters x 15 KB ≈ 250 KB |
| Texture memory on Home | 2 hero backdrops (1280x720) ≈ 7.4 MB + about 40 cards x 0.25 MB ≈ 10 MB, well under an HD Roku's graphics budget |
| Render-thread work per key press in rails | none from app code (the list handles it); one focus-sync call |
| Timers | hero 8 s, app tick 5 s, Up Next 1 s (only while shown) |
| Package | 3.6 MB zip (4.3.0 was 3.7 MB); 23 new Prism images ≈ 230 KB |

## Measured / checked here (no Roku simulator exists)
- `tools/check.py`: XML, block balance, every call resolved, every pkg:/ asset present.
- BrighterScript `bsc` compile with 0 errors. `bslint` reported nothing.
- Roku Static Analysis (`sca-cmd`): same 6 errors as 4.3.0, all pre-existing (ECP in the phone remote, rsg_version 1.2,
  roInput deep links, beacons). One new warning: InitClientCertificates in P5Task, the same call every 4.3 fetcher uses.
  5.0 adds the AppLaunchComplete beacon.
- `tools/test_p5.sh`: brs interpreter run of the feed parser against every roku/v5 page for normal and Kids profiles
  (160 page parses, 16,500 cards), every On Now file, plus hostile input (missing, wrongly typed and empty fields).

## 5.0.2 additions
- Focus ownership: one `setFocus` on the scene or the list per key (no change when it already holds it); the focus chain
  check is `isInFocusChain()` on each page's list (1 to 3 lists).
- Card focus: the app flips one boolean on the old and the new focused content node (P5Content.foc) per move; the card
  shows/hides 4 Rectangles + the glow poster and sets scale/blendColor. No animation, no image load on focus.
- Hero buttons: both looks are created and loaded once per page; focus flips visibility only.
- Diagnostics (sideloaded builds): a string push per key / list move, a 3 s Timer, one small POST (Task thread) only
  when lines are waiting. The overlay label is updated only while it is shown.
