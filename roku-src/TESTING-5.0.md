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
3. Posters for about 1,100 movies are still being made (the image host rate-limits). Those show as titled cards until the nightly feed job fills them in. No app update is needed.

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
