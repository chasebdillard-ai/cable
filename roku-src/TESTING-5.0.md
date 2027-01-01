# Roku 5.0.3: themes on the new screens + icon + ident fix (test this first, about 3 minutes)

Sideload `roku-app/cable-roku-5.0.3.zip` (5.0.2 / 5.0.1 / 5.0.0 / 4.3.0 zips are unchanged for rollback).
For the beta (906008): after this passes, package it on the same Roku with the same Packager password and send the .pkg.

**What changed.** Every theme the Roku had (Prism default, Cable Porcelain, the 4.3 Cable Era looks, the Cable+ themes,
Wizarding Week, Make Your Own) now re-skins Home, Movies, TV Shows, Hubs, hub pages, rails, the billboard, cards, Top 10
numbers, the top bar, focus rings and Up Next, not just the old screens. Picking another theme no longer swaps the top bar
back to the old one. The CABLE logo is the same Prism logo in every theme (the Settings > Logo row is gone). Theme picks
are saved under a new key, so **everyone opens to Prism on first launch** and re-picks. The bar gains **On Demand** (the
full catalog / classic menus, as in 4.3). Also in this zip: the Prism app icon and the ident fix (no C sliver).

## Check
- [ ] Channel icon in the Roku home grid is the Prism CABLE wordmark. The intro "CABLE is ABLE" has no stray sliver of a C next to the second ABLE.
- [ ] First launch: every profile opens in Prism (night ink, magenta focus), even one that had another theme picked in 4.x / 5.0.2.
- [ ] Settings > Theme / Cable Era: Cable Prism is first and marked ON; Cable Porcelain is second. No "Logo" row in Settings.
- [ ] Pick **Rusted Steel** (free): Home's billboard Play button turns copper, the focused card border/glow is copper, Top 10 numbers are copper outlines, the bar's focus pill and underline are copper, the text is the rust cream. The top bar still reads Home · Live TV · Guide · Movies · TV Shows · Hubs · On Demand · My Stuff · search · Donors · settings, with the same Prism CABLE logo.
- [ ] Down into the rails, move around, open a title, Back: all in the theme. Open Hubs and a hub page: buttons and rings in the theme.
- [ ] Pick **Retro '90s**: yellow buttons with navy text, square cards (no rounded corners). Pick **Cable Porcelain**: navy with violet/blue.
- [ ] Without Cable+: a Cable+ theme (e.g. **Cableflix**) shows the Cable+ / Perks nag, nothing changes. With Cable+: Cableflix = black + red; signing out or the code ending puts the profile back on Prism (same as 4.3).
- [ ] Make Your Own (Cable+): pick the cream background (8th swatch) + the black text colour, Save: Home is light with dark text, buttons in your accent, readable.
- [ ] Switch to another profile: it keeps its own theme. Restart the channel: the pick is still there.
- [ ] Finish an episode (or skip near the end): Up Next is in the theme (buttons, ring on the suggestion).
- [ ] On Demand on the bar opens the full On Demand (networks, genres, classic menus); Back returns.
- [ ] Prism again: everything looks exactly like 5.0.2 (magenta border, gradient Play), focus and OK still land on the card with the border.

If anything is wrong, the device log below still works (https://watch.cable-tv.workers.dev/rk-dbg/1ddf4e8e7f7a).

---

# Roku 5.0.2: focus and selection fix + device diagnostics (test this first)

Sideload `roku-app/cable-roku-5.0.2.zip` (5.0.1, 5.0.0 and 4.3.0 zips are unchanged for rollback).

**What was wrong in 5.0.1.** When you went from the rails back up to the billboard or the top bar, the app redrew the
billboard / bar as focused, but the real Roku focus stayed on the rail list. So Down and OK went to the list: OK on
"Play" or on "Live TV" opened the list's current card (the first Continue Watching card, Corey Feldman vs. The World),
and the billboard never collapsed because the app never saw the Down key. The hand-back was skipped because of a
`hasFocus()` check that does not prove the list let go. 5.0.2 always takes the focus back, double-checks it, and the
list can no longer open a card unless it really is the focused thing.

## Check (about 3 minutes)
- [ ] Home opens on the billboard: Play is a filled gradient pill with a white ring; More Info is dim glass. Right / Left swaps which one looks like that.
- [ ] OK on Play plays the billboard title (not Continue Watching). OK on More Info opens its page.
- [ ] Down: the billboard dims, its text fades, the rails slide up (2 to 3 rails on screen) and the focused card has a thick magenta border, a glow and is bigger; other cards are slightly dimmer.
- [ ] Move around the rails: the border follows every press. OK opens exactly the card with the border (try 3 or 4 different ones).
- [ ] Up from the first rail: back to the billboard (no card border anywhere). OK = the billboard's Play.
- [ ] Up again: the top bar (magenta pill). Right to Live TV, OK: Live TV starts (not a movie).
- [ ] A Continue Watching movie shows its poster.
- [ ] A hub (Hubs > Disney): the Play / Watch Live buttons are styled pills right away; backdrop fades in when loaded.
- [ ] A genre grid: the border is on the focused poster; OK opens it.

## Device log (ground truth for anything that still looks wrong)
The sideloaded channel logs to the watch Worker while it runs. Nothing to switch on.
- Read it: open **https://watch.cable-tv.workers.dev/rk-dbg/1ddf4e8e7f7a** (plain text, newest at the bottom, last 3000 lines).
- Start clean before a test: **https://watch.cable-tv.workers.dev/rk-dbg/1ddf4e8e7f7a?clear=1**
- Each line: time, the Roku's id, then one of:
  - `KEY OK mode=p5 zone=hero navF=0 modals=0 focus=MainScene*`: a key the scene received and who really had the focus
    (`*` marks the focused node; `...>Group>RowList*` means the rail list had it). Keys the rail list uses itself do
    not reach the scene; those show as `MOVE [row,col]`.
  - `FOCUS -> list` / `FOCUS -> scene (taken from list)`: every focus hand-over the app made, with the chain after it.
  - `OK hero play`, `OK nav tv`, `OK card [2,3] Title`: what an OK did.
  - `STRAY select` / `MIRROR`: the list reported a select or move while it was not supposed to have the remote
    (the 5.0.1 bug). 5.0.2 sends that OK to what you see focused instead. If these appear, send me the log.
  - `CRASH File.function line N: ...`: any caught error.
- On-screen overlay: press the **\* (options)** key **5 times within 5 seconds** (on the billboard or the top bar, so the
  presses don't open a card). A box at the bottom right shows the real focus chain, the zone and the last 8 keys. Same again hides it.
  In a store-packaged (non-sideloaded) build the log is off until you do this.

## What still can't be proven without your Roku
- The tests run the shipped key / focus / selection code in the brs interpreter with a simulated remote, not the real
  RowList firmware. If something is still off, the log above shows exactly what the Roku did.

---

# Roku 5.0 device test (Chase, on your basic HD Roku first)

Sideload `roku-app/cable-roku-5.0.0.zip`. If anything is badly wrong, roll back by sideloading
`roku-app/cable-roku-4.3.0.zip` (unchanged). Profiles, favorites and resume points live in the Roku's registry,
so they survive both directions.

If something breaks, a toast reads "Something went wrong (File.function line N: ...)". A screenshot of it pinpoints the line.

## 1. Launch and profiles
- [ ] The splash and channel icon show the Prism logo on night ink.
- [ ] The intro plays, then Who's watching? shows in Prism colors (magenta focus) with all your existing profiles, avatars and names.
- [ ] Add profiles up to 8. The 8th hides "Add profile".
- [ ] Manage, then Edit: rename, emoji avatar, color, Kids toggle and Save all work.
- [ ] Edit, then Choose avatar: avatar packs appear as rows. Left/right/up/down moves, OK picks it, and the editor shows the picture. On Who's watching it shows the picture, or the initial if the picture can't load.
- [ ] Edit, then PIN lock: Off. Set 4 digits, then Save. A lock icon shows on the tile, and opening that profile asks for the PIN (a wrong PIN shows "Wrong PIN"). Edit again asks for the PIN, and Change PIN / Remove PIN work.
- [ ] Kids profile: Home, Movies and TV Shows show only Kids & Family titles. On Now shows only kid channels. Leaving the Kids profile still asks for the parent PIN.
- [ ] Your favorites and last channel are still there for each profile. Import from phone still works (Settings).
- [ ] What's New pops up once ("Welcome to the new Cable", 6 items). OK closes it, and it doesn't come back on the next launch.

## 2. Home (the main smoothness test: hold the arrow keys down)
- [ ] The billboard shows a big backdrop, kicker, title, rating/meta line, synopsis, Play and More Info, and dots.
- [ ] Left on Play / Right on More Info (and rewind/fast-forward) changes the slide. Backdrops cross-fade, never flash black.
- [ ] Leave it alone for 8 s: it advances by itself. It doesn't advance while you're pressing keys.
- [ ] Play starts the show (resumes if you've watched it) or the movie. More Info opens the title page.
- [ ] Down: the billboard fades back and the rails slide up. Hold Down and Right: scrolling stays smooth, with no stutter or blank cards for more than a moment. Posters fill in as you go.
- [ ] Rails: Continue Watching (if you have resume points, with progress bars), Featured (wide cards with title/meta), Top 10 (outlined numbers), On Now (favorites first: logo, LIVE, program, "until 9:30", progress), Hubs (logo tiles), Popular Movies, New on Cable, genre rails. A "See all ›" card sits at the end of genre rails.
- [ ] The focus ring is a magenta glow and sits exactly on the card (Top 10: around the poster).
- [ ] OK on a poster opens its title page (seasons/episodes). Back returns to the same card. Play/Pause on a focused poster starts it directly.
- [ ] OK on an On Now card tunes live. Back returns to Home.
- [ ] Up from the first rail goes back to the billboard (if not: Back does the same; please tell me). Up from the billboard reaches the top bar.
- [ ] Back on Home: rails, then billboard, then "Leave Cable?".
- [ ] Digits typed on Home tune that channel.

## 3. Top bar
- [ ] Home · Live TV · Guide · Movies · TV Shows · Hubs · My Stuff · search icon · Donors · settings icon, plus the clock. Everything fits on one line, and the current tab is underlined.
- [ ] Every item opens its screen. Choosing the current tab again returns to its first page.

## 4. Movies / TV Shows / Hubs
- [ ] Each has its own billboard (5 slides), a Genres row of tiles, Top 10 / Popular, New on Cable, Hubs, a genre rail per genre, and Browse by Decade.
- [ ] A genre or decade tile and "See all ›" open a grid (7 posters per row) with the title and count. Holding Down scrolls smoothly, and Back returns.
- [ ] Hubs: a grid of 28 logo tiles. A hub opens a page with the hub's backdrop + logo, a tagline, "N series · M movies", Play and Watch Live (it tunes that network's channel), then Popular / Series / Movies / genre / New / All rails.

## 5. Live event (ON THE AIR)
- [ ] While a featured special is on the air (featured-live.json pins or auto rules, e.g. a marathon), Home's billboard becomes ON THE AIR with the channel, title, the airing program, a progress bar, "1h 20m left · ends 9:30 PM ET", Watch Live and Full Guide.
- [ ] Watch Live joins at the live position (schedule-locked). After the special ends, Home goes back to normal slides by itself within about 5 s.
- (The feed lists specials 48 h ahead. The next ones right now are This TV's Afternoon Movie Marathon.)

## 6. Playback (must be exactly like 4.3.0)
- [ ] Live TV: tune, channel up/down, number entry, banner, bug, OK panel, Last, Start Over/Pause where allowed, stall recovery (unplug the network for 10 s: it recovers or moves to the next source), the /mx/ proxy first. "Still watching?" and Points pings still work.
- [ ] On Demand: start, resume, the player bar, skip, the end of a title.
- [ ] **Up Next** at the end of an episode: "UP NEXT", the show, "S2 E1 · title", "Playing in 30" counting down, Play Now / Cancel, plus "You might also like" (one poster). At 0 it plays the next episode, also across a season break. Cancel or Back returns to the show page. The last episode of a series shows only the suggestion and Back.
- [ ] At the end of a movie: the suggestion only. For a film with a known sequel in the catalog (e.g. Harry Potter 1 then 2), "NEXT IN THE SERIES" with the countdown.
- [ ] A Kids profile only ever suggests kid titles.

## 7. Everything else from 4.3 (Prism-styled)
- [ ] Guide, My Stuff (favorites, DVR, reminders), Search (letters typed on the phone go to Search), Settings, Cable account link code, Cable+ status, Points & Shop, Donors, Perks themes (picking another theme still works, and "Cable Prism" is the default), the phone remote, sleep timer, captions.

## Things I could not verify without a Roku (please watch for them)
1. Up from the first rail: I rely on RowList passing that key up. Back always works as a fallback.
2. Hero text layout uses the label's measured height. If the title and synopsis ever overlap the buttons, send a photo.
3. ~~Posters for about 1,100 movies are still being made~~ Done (Dec 31 2026 audit): the nightly feed job finished them; every Movies / TV Shows / Hubs card has a poster (the 8 VH1 specials got theirs from the feed fix, no app update).

# 5.0.1 (Chase's first device test of 5.0.0)
Sideload `roku-app/cable-roku-5.0.1.zip` (5.0.0 and 4.3.0 zips are kept).
- [ ] Launch: the splash (CABLE is ABLE: gradient A, gradient "is", the second ABLE underlined in the prism gradient) dims, a light sweep crosses, the A draws in and slides into CABLE as C and B-L-E slide out, a glint runs across, CABLE settles left, "is" fades in, ABLE peels off CABLE's own letters to the right and the underline draws left to right; then CABLE glides up into Who's watching? (about 3 s). Any key skips straight to the picker.
- [ ] Settings > About and the What's New card show the CABLE is ABLE lockup (never typed text). Donors / Get Cable+ show the Prism Cable+ logo.
- [ ] The top bar shows the Prism wordmark (gradient A), never plain text.
- [ ] Home, billboard: Up goes to the top bar. In the bar Left/Right move a magenta pill across Home / Live TV / Guide / Movies / TV Shows / Hubs / My Stuff / Search / Donors / Settings and nothing else moves; OK opens; Down comes back to Play / More Info.
- [ ] Down from the billboard: it dims, the focused card's title shows at the top, 2 to 3 rails are on screen. Every Down/Up moves the whole list one rail; the focused rail always sits in the same place.
- [ ] The focused card has a thick magenta ring and lifts; moving Left/Right the ring glides card to card. Same on hub tiles, genre / decade grids.
- [ ] Back: rails -> billboard + top bar -> "Leave Cable?". On Movies / TV Shows / Hubs: Back -> top bar -> Home. On a hub page or grid: Back returns to the page before.
- [ ] Hold Down / Right: no stall; the billboard never changes slides while you are in the rails.

# 5.0.4 (Dec 31 2026 audit: Starting Soon on Prism Home)
Sideload `roku-app/cable-roku-5.0.4.zip` (5.0.3 and older zips are kept; nothing is published to beta).
- [ ] Home: a **Starting Soon** rail right under On Now (premieres and live events in the next hours, like the web app's Home). Cards: channel logo, the title, "Today 8:00 PM · 52 Comedy Central", and a PREMIERE pill (LIVE for a live event). Theme change: the pill takes the theme's colour.
- [ ] OK on a Starting Soon card: toast "Reminder set · 8:00 PM · when it starts" and the card now reads "Reminder set · Today 8:00 PM ...". OK again: "Reminder removed". The same reminder shows in the Guide (bell) and My Stuff > Reminders, and the alert pops at the start time ("Starting now: ...", Watch now).
- [ ] A card whose program has already started tunes the channel instead.
- [ ] Kids profile: only kids channels in the rail; locked / adult / hidden channels never appear.
- [ ] Nothing else on Home moved: Up/Down through the rails, focus ring, Back to the bar, the live row still updates.
- [ ] 5.0.3 on the same feed: no Starting Soon rail (it skips the new rail type), everything else unchanged.
- [ ] No "YouTube" in the Roku text (same "Cable-programmed" wording as the web): Guide Type chip reads All / Cable / Live; Settings > Channel types lists All channels / Cable channels / Live channels ("Show only Cable-programmed channels or only live channels ..."); Cable Perks list and My Channels say "playlists", not YouTube playlists; a live channel on an unplayable program says "Not available on Roku".
