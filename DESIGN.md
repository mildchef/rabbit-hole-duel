# Rabbit Hole Duel: design (Direction A with some C, 2026-12-19)

Acceptance surface: iPhone Safari, portrait. 390x844 and 428x926 composed, and the 390x664 that Safari actually shows on an 844 phone. Game rules, routes, modes, scoring and data formats are out of scope and unchanged.

## What was rejected, and why

The previous pass ("the thread": white Wikipedia paper, hairline rules, serif titles, link blue and red-link red, ink buttons) was shown to Ben as screenshots. His verdict: "Man that looks horrible." It read like a document, not a game: a white page, hairlines, serif everywhere, timid color, nothing to tap with excitement. It is replaced, not iterated on. Nothing of its visual identity survives except one rule: the article reader stays clean and white, because reading speed is gameplay.

Ben chose **Direction A** (a chunky game-show duel, references: GeoGuessr Duel Battles VS screen and Clash Royale) **with some C** (artful calm scenery, references: Monument Valley and Alto's Odyssey).

## The look in one paragraph

A saturated blue side (you) against a saturated red side (your rival), with a gold glossy button for the one thing to do next. Numbers and headlines are heavy rounded type with a hard drop shadow, like a game HUD. Buttons are glossy and physical: a lighter top, a darker bottom edge, and they press down when tapped. Behind the menus sits a calm dusk landscape built from CSS shapes: a teal sky warming to a peach horizon, a low sun, pastel hills, and a dark burrow with concentric rings that article cards drift toward. The race itself is a white page in loud game chrome.

References, used deliberately:
- **GeoGuessr VS screen** (refs/geoguessr-vs.jpg): two saturated halves split on a diagonal, a huge italic VS on the seam, player badges and ratings in bold rounded type. Used for the round intro.
- **Clash Royale** (refs/clash-royale.png): blue side vs red side, health numbers in chunky outlined type sitting on thick glossy bars, glossy 3D buttons. Used for HP bars, the scorebug, the buttons.
- **Monument Valley** (refs/monument-valley.png): pastel flat geometry, a dark well in the middle of a calm scene, tiny UI. Used for the home scene and the burrow.
- **Alto's Odyssey**: gradient dusk skies and layered rolling hills. Used for the sky and hills.

Slop check: gradients, glossy 3D buttons, big rounded type and confetti are Ben's explicit choice for a game. The slop to avoid is generic SaaS (purple-blue gradients, soft grey card shadows, 3-card heroes, emoji icons, eyebrow labels), and the cream-serif-sage "tasteful" default. No emoji are used as icons; every icon is a small inline SVG.

## Palette

| Name | Hex | Role |
|---|---|---|
| Blue | `#1f6bff`, edge `#0b3fb3`, light `#7fb0ff` | You. Your scorebug side, HP, avatar ring, path nodes. Also article links (`#0a4fd6` in the reader, for contrast on white). |
| Red | `#ff3d55`, edge `#b0102a`, light `#ff9aa8` | Your rival. Their side, HP, the one-link-away alert, the closing clock. |
| Gold | `#ffd23f` to `#ffad0a`, edge `#c77700` | Go. The primary glossy button (PLAY), the target, streaks, the winner's crown. Text on gold is `#3a2400`. |
| Night | `#14233b`, `#1d3354` | Dark chrome: the race bottom bar, the clock, dark glossy buttons, text on light. |
| Sky | `#17707e` to `#3fa6a0` to `#f6d6a0` to `#f5a46c` | Dusk teal to warm horizon. Never purple-blue. |
| Hills | `#9fd8c4`, `#6bbaa5`, `#3f9183`, ground `#2a6f66` to `#1f5751` | Pastel layered hills, then the ground the menus stand on. |
| Burrow | `#0f1d26` with rings `#22404a`, `#2f5660` | The rabbit hole. |
| Paper | `#ffffff`, cards `#fff`, wash `#eef4f7` | The reader and cards only. |
| Text | `#14233b` on light, `#fff` on color; muted `#4c5d73` | |

Meaning stays strict: blue is you, red is the rival, gold is "do this" and the target. There is no fourth accent except the mode tile colors on home (teal, violet, orange, green), which only tell four doors apart.

## Type

System fonts only.

| Role | Stack | Used for |
|---|---|---|
| Game (rounded heavy) | `ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif`, weight 800 to 900, tabular figures for numbers | Logo, headlines, buttons, scores, clock, HP, damage, VS, pills. Headline text on color gets a hard drop shadow `0 3px 0` in a darker shade of its background (game-UI style), and the logo gets a thick outline. |
| Interface | `-apple-system, system-ui, "Helvetica Neue", Arial, sans-serif` | Explanations and small print. |
| Reader | `ui-serif, "New York", Georgia, serif` | The article only, and the sentences quoted from it on results. |

On non-Apple systems the rounded stack falls back to the system sans in heavy weight (this is what the headless screenshots show).

Scale: logo 3.6rem/2.6rem, VS 4.5rem, screen titles 1.9rem, big scores 2.6rem, clock 1.6rem, buttons 1.25rem (PLAY 1.6rem), body 1rem, small 0.875rem.

## Shape and depth

- Radius by role: pills fully round; buttons 18px (PLAY 22px); cards 20px; HP bars 10px; sheets 26px top corners.
- Depth is physical, not soft: buttons and cards sit on a solid darker edge (`0 5px 0` edge color) plus one short dark shadow. Pressing a button moves it down by the edge height and removes the edge.
- Gloss: a translucent white band across the top half of buttons, HP fills and the scorebug.
- Text on color always has a hard drop shadow; text on white never does.

## Avatars

Inline SVG, about 1 KB total: a rabbit for the player (always, whatever name), a robot for the Bot (and recorded Bot runs), an initials badge for friends (challenge, same room). Avatars sit in a white ring in the player's color.

## Screens

- **Home.** Full scene: sky, sun, three hill layers, the burrow with rings, and three article cards with link nodes drifting slowly toward the hole. Logo stacked over the sky: "Rabbit Hole" in white, "Duel" larger in gold, outlined, tilted. Below, on the ground: a player badge (rabbit, editable name, rounds played and best score, Stats), the giant gold **Duel the Bot** button, then four chunky colored tiles (Challenge a friend, Same room, Daily with an SVG flame and streak count, Practice). How to play is a round "?" button top right that opens a sheet.
- **Round intro (VS).** Blue top half with your rabbit, name and a thick glossy HP bar; red bottom half with the rival's badge, name and HP; the seam is a diagonal with a huge "VS" slammed in. Below the split: the route as a white start card, a chain of chunky "?" nodes (one per hidden article), and a gold-edged target card, then pills for shortest route, par and clock. Giant gold Start round, sticky.
- **Race.** Scorebug at the top: blue side (name, clicks), a night clock block in the center, red side; the clock goes red and pulses in the closing minute. Breadcrumb as chunky pills. The article is clean white serif with blue underlined links and generous tap padding. Dark bottom bar: big white Back, a gold-ringed target pill, a round menu button. The one-link-away alert is a red banner that slams in under the scorebug.
- **Round result.** Big scorebug with both scores popping in, the winner's side crowned. Thick HP bars drain; the damage number bursts on a starburst over the lost chunk. Each player's route is a chunky node chain; full paths are cards with the sentence behind each link. Giant gold Next, sticky.
- **Match end.** Winner celebration: a band in the winner's color with sunbeam rays behind their avatar, the winner line in huge rounded type, a KO sticker when it was a knockout, a short confetti burst. Final HP bars, rounds as chunky rows, giant gold Rematch.
- **Daily, challenge sent, same room, practice, stats, loading, error.** Same identity: the dusk scene as a fixed backdrop, white chunky cards, glossy buttons. No white document pages except the reader.

## Motion

Button press depth; VS slam (scale from large with a small overshoot); the scorebug sides slide in on the intro; score pop on results; HP bar drain with a trailing ghost and a damage burst; alert slam; confetti on KO and match win (1.6 s, 26 pieces, then removed); a gentle 6 to 9 s float on scene cards and the sun. `prefers-reduced-motion` removes all of it and shows the final states. No fade-up on screens.

## Touch and safety

44 px minimum for every control. Primary actions are full width and either sticky at the bottom (intro, results, other menus) or in the lower half (home). Safe areas on all four edges. Focus ring 3px gold on dark, blue on light. Links in articles stay blue and underlined.

## Copy rules (unchanged)

Sentence case in copy (the logo and VS are display type). No em dashes, no emoji, no eyebrow labels. Errors say what happened and what to do.

## Budget

Game JS and CSS (the files index.html loads; verify.js is only for verify.html) under 150,000 bytes. Before this pass: 149,475 bytes. After: 149,763 bytes (JS 115,974, CSS 33,789). See the as-built notes for how it fits.

Viewport pass (below): 149,676 bytes (JS 115,273, CSS 34,403). The shell, HP and path-chain rules cost about 600 bytes of CSS; it fits because the race no longer needs its fixed-bar padding math and round.js and app.js dropped their leading indentation (whitespace only: Node's own parser gives identical token streams before and after).

## As built (2026-12-19)

Built as planned, with these changes found in two screenshot critique loops (390x844 every screen, then 390x664 and 428x926 key screens, plus a one-off script for KO win, KO loss, practice and challenge-first intros):

- **Logo vs the "?" button.** "Rabbit Hole" collided with the round help button; the logo is smaller and starts lower. The tilted "Duel" was a full-width block, and rotating it widened the page by 4 px (sideways scroll on home and the landing). It is now inline-block.
- **Round intro header.** "Easy, x1 damage" pushed "Round 1 of 3" onto two lines. The pill now holds only the tier, and damage moved into the facts row as a fourth pill (Shortest, Par, Clock, Damage).
- **VS seam.** VS overlapped your HP bar; the seam between the halves is wider.
- **Voids filled.** The challenge landing got a mini VS (your rabbit vs their initials badge, red). The error screen got the scene hero instead of a bare logo. Non-home menus got faint concentric burrow rings in the backdrop so they carry the motif.
- **Destructive action toned down.** A glossy red "Clear stats" was the loudest thing on the stats screen. Danger buttons are now white with red text and a pink edge.
- **Daily tile.** Calendar icon on the tile, flame plus streak count in a gold badge on its corner.
- **Regression caught at 664.** A CSS dedupe made the results scorebug sides render as rows (`.bug .side{display:grid}` came later in the file). Fixed by restating `display:flex` on `.big-bug .side`.
- **Confetti.** Faded from the first frame, so it read grey; it now stays opaque until 80% of its run.
- **Reader.** Body stays serif on white with blue underlined links. The article title and section headers use the rounded game face so the page still belongs to the game.

Scanner note: the unslop scanner's "neon glow" rule matches any `text-shadow` with a color. It flagged three zero-blur drop shadows on headline text (game-type shadows, Ben's choice). They are marked `unslop-ignore` in the CSS; nothing else is flagged.

Budget note: the 150,000-byte budget was 500 bytes from full before this pass, and the new art, avatars, VS and scenes cost about 12 KB. It fits by (1) a denser stylesheet with shared gradient and easing variables, (2) removing the home demo thread, and (3) whitespace-only compaction of the JS: continuation lines joined only where a newline cannot change meaning, tabs for indentation. In the UI files (app, round, results, ui, reader) line comments were also dropped (each file keeps its header); in engine, wiki, stats, flags, cleanup and codec every comment was kept. Every compacted file was checked token-for-token against its previous version (identical outside whitespace and comments), and the 41 tests, 39 flow checks and 23 shot checks pass. story.js and verify.js are byte-identical.

Unverified until played on a real iPhone: SF Pro Rounded rendering (headless screenshots use the DejaVu fallback), safe-area insets around the race bars and sticky buttons, `:has()` switching the backdrop off during the race (Safari 15.4+), press-down feel and animation smoothness, and the theme-color tint.

## Viewport on iPhone Safari (2026-12-19, after Ben's phone test)

**What broke.** On Ben's phone (428x926, Safari) the race scorebug sat under the address bar with only the lower edge of the breadcrumb showing, and the bottom bar ended about 71 px above the bottom of the screen with article text visible below it. That is where the top edge of Safari's expanded bottom toolbar sits in his results screenshot (69 px up, within 2 px), so the bars were placed against the viewport Safari had before its toolbars collapsed. Root cause: the race scrolled the whole document under `position: fixed` bars. Scrolling the document is what makes Safari collapse and expand its toolbars, and during and after that change fixed elements are placed against a layout viewport that no longer matches the screen (WebKit has several bugs of this shape in Safari 26, some fixed in 26.1, some still reported). The same CSS hid a second bug: the race bars' side gutters referenced themselves (`--hl:var(--hl)`), which is invalid, so the bars had no padding at all, including no safe-area padding.

**The fix: the document never scrolls.** `html` and `body` are `height:100%; overflow:hidden`, and `#app` is `position:fixed; inset:0` with its own vertical scrolling (`overscroll-behavior:contain`). Every screen scrolls inside `#app`. Nothing in normal flow is taller than the viewport, so the document has nothing to scroll and Safari has no page scroll to react to: its toolbars stay as they were when the page loaded, and the fixed `#app` box is the visible area. Sticky action bars (`bottom:0`) stick to the bottom of `#app`, which is the visible bottom, and each screen opens at the top of `#app`, so headers start below the address bar.

The race is a column inside `#app`: the top HUD (scorebug and breadcrumb), the article as the only scroller (`flex:1; overflow-y:auto`), and the bottom bar with `max(8px, safe-area-inset-bottom)` under it. The article cannot draw under either bar because its box ends where they begin, so the old padding math with measured bar heights is gone. Each article's scroll position is saved and restored on the article scroller instead of the window.

Why not the alternatives:
- `100dvh` or `100svh` on a page that still scrolls: the units follow the toolbars, but the fixed-position bugs come from the toolbar transition itself, and `svh` leaves a gap whenever the toolbars are collapsed.
- A `visualViewport` listener resizing the shell: script on every toolbar frame that trails the animation, and Safari 26 has reports of `visualViewport.offsetTop` not resetting after the keyboard closes, which would misplace the shell.
- Keeping page scroll so Safari can hide its toolbars while reading: more reading room, but it is the mechanism that broke.

Cost: Safari's toolbars no longer minimize during a race, so the article gets about 90 px less height on Ben's phone. Tapping the status bar does not scroll an inner scroller to the top.

Keyboard: the name and score inputs still raise the iOS keyboard, which can pan the page. When focus leaves an input and no other input has it, the page is scrolled back to 0,0 after 300 ms in case Safari left it offset.

**Results fixes from the same screenshots.**
- Path chain: at most 8 nodes per row, balanced (13 nodes make rows of 7 and 6, 16 make 8 and 8), laid out as a snake: the second row runs right to left from under the end of the first, joined by a short vertical link, so no row starts with a dangling connector. The line is drawn behind each row, so it works in both directions. The chain sits beside the name when it fits and drops under it when it does not.
- HP bars: the fill is anchored at the outer end, next to the name, as on the VS intro, so low HP is a short piece beside "Ben 935 HP" instead of a pill floating at the inner end. The track has quarter ticks so its empty part reads as lost HP, the fill's leading edge is flat, any HP above 0 shows at least 3% of the bar, and at 25% or below the fill is striped and pulses with a "Low" tag beside the number. The damage burst is clamped so it stays on screen at either end.

**How it was checked.** `tools/viewport.mjs` plays a Bot round at 390x844, 428x926, 390x664 and 390x560. It scrolls the article, then resizes the viewport mid-race 90 px taller (toolbars collapsing) and 180 px shorter, and asserts that the top bar starts at 0, the bottom bar ends at the viewport bottom, the article scroller fills exactly the space between them, the article keeps its scroll position, and `window.scrollTo` cannot move the document. On results it asserts that the header and score card start on screen and Next sits at the viewport bottom, before and after scrolling. A seeded match with 5, 12 and 15 click rounds checks that every chain fits its card in balanced rows. `tools/screens.mjs` now also reports the document height of every screen; at 390x664 all 30 are exactly viewport height.

**Unverified until Ben retests on his phone:** that Safari 26 keeps its toolbars still when only an inner element scrolls (true in iOS 15 to 18, expected but untested on a device); that the race bars sit flush under the address bar and above the bottom toolbar; momentum scrolling and rubber-banding in the article; the keyboard reset after typing a name or score; landscape and Home Screen safe areas; how Safari tints its toolbars against the dark bars.

## Home Screen icon and web app (2026-12-20)

**The icon.** The player's rabbit (the same white rabbit as the in-game avatar: long ears with narrow pink insides, round head, navy eyes, pink nose) peeks out of the burrow on the dusk scene. Behind it: the teal sky warming to peach at the horizon, the low pale sun to the right, two pastel hill layers and the green ground, and the burrow as three concentric rings with the dark hole. Game treatment as in the rest of the UI: thick navy outlines (`#0e1b2e`), a hard dark-teal drop shadow behind ears and head, a white-to-cool-grey fur gradient. The rabbit is clipped to the hole's opening, so it comes out of the hole rather than standing in front of it. No text, no Wikipedia marks.

Sources are two SVGs, rendered to PNG by `tools/make-icons.mjs` with the local headless Chrome:
- `icons/icon.svg` (512 design): `icons/apple-touch-icon.png` 180, `icons/icon-192.png`, `icons/icon-512.png` (manifest, purpose any), and `icons/icon-maskable-192.png` and `-512.png` (purpose maskable: the rabbit and burrow scaled to 80% so they sit inside the safe circle; the scene still fills the square).
- `icons/favicon.svg` (64 design, also used directly as the SVG favicon): a simplified rabbit and hole on a rounded teal tile that still reads at 16 px. `favicon.ico` holds 16, 32 and 48 PNGs.

Checked by eye at 512, 180, 120, 87, 60, 40 and 29 px and the favicon at 16, 32 and 48 (`reports/icons/icon-preview.png`, `reports/icons/maskable-circle-preview.png`). An ears-only first version read as two pink leaves at small sizes and floated in front of the hole; the head with eyes and the clip fixed both.

**Web app settings.** `manifest.webmanifest`: name Rabbit Hole Duel, short name Rabbit Hole, `display: standalone`, portrait, start URL and scope the game root, theme and background `#0f5866` (the top of the dusk sky, same as the theme-color meta). iOS: `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style: black-translucent` (the page runs under the status bar; every screen's top is dark, see DECISIONS B12) and `apple-mobile-web-app-title: Rabbit Hole` (iOS cuts longer labels).

**Standalone check.** `tools/standalone.mjs` emulates the full-screen standalone web view with iPhone safe areas (390x844 and 428x926 with a 47 px status bar, 393x852 with a 59 px Dynamic Island, 34 px home indicator) and plays a Bot round: the help button and logo, the intro header, the race scorebug and the results header all start below the status bar; Start, the race's bottom buttons, Next and the last home tile end above the home indicator; the race's dark top bar and bottom bar still reach the screen edges. It also loads the manifest and checks every icon's real pixel size.

**Budget.** The daily eras (DECISIONS B9) cost about 370 bytes of JS. Offset in part by removing blank lines in engine, wiki, cleanup, codec, stats and flags and blank lines in the CSS (whitespace only, `diff` against the previous files after dropping empty lines is identical) and a shorter comment. Total 149,900 bytes (JS 115,499, CSS 34,401), under the 150,000 budget. The icon, manifest and meta tags add no JS or CSS.

**Practice list with 44 routes.** Routes are appended to `data/routes.json` in batches, so file order would put the new Easy routes after the old Medium ones. The picker now lists Easy first, then Medium, keeping file order within a tier (a stable sort, 53 bytes of JS). Two long targets end in an ellipsis on one line in the list and in the race's target chip ("The Lord of the Rings (film ...", "Alice's Adventures in W..."), as long titles already did; the full title is on the intro, in the chip's sheet and in the button's accessible name. Total 149,953 bytes (JS 115,552, CSS 34,401).
