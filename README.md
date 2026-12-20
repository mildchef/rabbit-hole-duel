# Rabbit Hole Duel, P1 prototype

A phone-first Wikipedia race duel. Static site: plain HTML, CSS and JavaScript modules. No build step and no npm packages, to play or to test. PLAN.md (one folder up) is the contract; this build is its P1 scope.

**iPhone status:** designed for iPhone Safari at 390x844 and 428x926, portrait, touch only. Everything below marked Unverified stays that way until Ben plays it on his phone. Headless Chrome screenshots are evidence, not proof.

## Play it

Any static web server works. Locally:

```
node tools/serve.mjs 8765        # prints its PID; stop it with: kill <that PID>
```

Then open `http://127.0.0.1:8765/`. On a phone it needs HTTPS hosting (see "Hosting" below), because the share sheet and clipboard need a secure page.

## Modes

- **Duel the Bot.** 3 rounds (Easy, Medium, Medium), 6,000 HP each, damage x1, x1.5, x2. The Bot is a pre-generated recording played beside you in real time: you see its clicks, its status, and a "one link away" alert, never its article. If `data/ghosts.json` has recorded human runs for all three routes, those are used instead of the Bot.
- **Challenge a friend.** You play all 3 rounds first, then send a link (`#c=`, base64url JSON, 4 KB or less, typically 0.5 to 1 KB). Your friend plays against your recording at its real pace, with the closing clock both ways, then sends a reply link (`#r=`) that shows you the merged result. The second player gets "Rematch: you play first"; the first player gets "Ask for a rematch", an invite link (`#i=`) so the other person plays first.
- **Same room.** Send a room link (`#room=`) to the person next to you. Both tap Ready; both phones start on the next 10-second mark of their own clocks. No ghost. "They finished" in the HUD starts your 60-second closing clock. After each round you type in their score. At the end, "Send my paths" sends a link that shows both paths on their phone.
- **Daily.** One route a day (local date), one try, spoiler-free emoji share, streak. Daily #1 is 2026-12-19. The schedule is a list of eras in `data/routes.json`, so adding routes never changes a past or already scheduled daily (DECISIONS B9): #1 to #18 are the original 18 routes, #19 to #44 the 26 added on 2026-12-20, then all 44 cycle.
- **Practice.** Any of the 44 routes, no opponent.

## Rules (PLAN.md section 4)

- Finish: `2000 + clamp(1000 - 150 x (clicks - shortest), 0, 1000) + round(2000 x max(0, 1 - t / L))`. L is 180s Easy, 240s Medium.
- Not finished: 1,500 if 1 link away, 800 if about 2 links away, else 0. Giving up scores 0.
- The lower scorer loses `round(|gap| x multiplier)` HP. At 0 HP the match ends (KO). Equal HP after round 3: lower total play time wins, then a draw.
- Closing clock: once the opponent finishes you have `min(remaining, 60s)`. In async play the first player's recording is cut at the second player's finish plus 60s and scored by its band at that moment ("Cut by closing clock").
- The clock starts when the first article appears and pauses during each article load, for at most 5 seconds per load.
- Every move to another article is a click, including revisits. Back costs a click. Browser back and the iOS edge swipe go through the same Back path. Redirects cost nothing; a redirect to the target finishes. Opening sections and in-page jumps are free.

Build-time interpretations are in `DECISIONS.md` (for example: giving up does not start a closing clock).

## The reader

`js/cleanup.js` is the one cleanup function (plan D10). The reader and the route verifier both use it, so the links a player can tap are exactly the links the proofs use.

- Tappable: article links in the lead, body, infobox, tables, lists and See also.
- Removed entirely: navboxes, sidebars, hatnotes, references and reference-type sections, maintenance boxes, coordinates, authority control, images and all media, external links sections.
- Shown as plain text: external, red, interwiki and other-namespace links, and self-links.
- Sections start collapsed under the lead. Tables scroll on their own, so the page never scrolls sideways.
- Text selection and long-press callouts are off in the reader. iOS Find on Page cannot be blocked on the web (honor system, as the plan says).

Cleanup audit (headless, live articles, revision IDs in `reports/cleanup-audit.json`): 10 of 10 articles had 0 tappable links from excluded containers.

## Distance bands: what is exact and what is approximate

- **1 link away is exact.** The target, or a redirect to it, is among the current page's cleaned links. Links through redirects are resolved with one API lookup.
- **"About 2 links away" is approximate.** It is true when one of the current page's links is a page that links to the target in Wikipedia's raw link tables (`data/in/<route>.json`, snapshotted by the verifier). Raw links include navbox links, so it can say 2 when the real playable distance is 3. Pages the verifier re-checked and found not to link to the target on cleaned links are removed from the set. Exact sets arrive with the P3 dump pipeline. The UI and share text say "about" and "approximate" wherever this band appears.
- The player never sees their own band during a round (no warmer or colder signal). Bands show only on results.

## Routes and proofs

44 routes, 14 Easy (shortest path 2) and 30 Medium (shortest path 3): the first 18 from 2026-12-19, 26 more added on 2026-12-20. No title is used twice as a start or a target. Every one is labeled "Shortest path" only because the verifier proved it:

1. The listed path is checked step by step on cleaned links.
2. Distance 1 is ruled out by resolving every cleaned link on the start page through redirects.
3. Medium only: the start page's cleaned links (resolved) are intersected with the target's raw incoming links (backlinks, including through redirects). Raw links are a superset of playable links, so a page not in that set cannot link to the target. Every page in the intersection is parsed and re-checked on cleaned links. Any hit means a shorter path, and the route fails.
4. Reject rules from the plan: disambiguation, list, year, redirect endpoints; country targets; endpoints under 3,000 characters; for Medium, the target's title in the start article's lead.

Residual assumption, stated honestly: step 3 trusts that every link visible in a page's HTML also appears in Wikipedia's link tables. That holds for normal article links. It could fail for a page whose template was edited and whose link table has not refreshed yet.

Results: `reports/routes-report.md` (all 74 candidates the verifier checked, exact pass or fail and reason, plus the 18 finder pairs never sent to the verifier and why). `data/routes.json` holds the 44 routes, proof summaries, the path-story sentences for the shortest path, Bot decoys and the daily eras. Ben's veto pass is still to do (plan: "[Ben hands, 10 min]").

Adding routes: `tools/build-routes.mjs --append` keeps every route already in `data/routes.json` byte for byte (ids, order, `data/in` files), adds proven routes whose start and target are not used anywhere yet, and adds daily eras so no past or already scheduled daily changes (DECISIONS B9). It is not idempotent: run it once per batch, on top of the data you mean to keep. Removing a route that an era lists would reshuffle that era, so retire routes only after their eras have passed.

## Feature flags

`js/flags.js` has the defaults. Override them in the URL, for example `?ff=dist2:off,debug` or `?ff=daily:0`. Cut-line flags: `daily`, `dist2`, `stories`. Others: `sameRoom`, `ghosts`, `collapse`, `debug`.

## Stats, timings and errors

Everything stays on the phone (localStorage) until the player copies it. Home > Stats shows: copyable JSON export (schema `rhd-stats/1`: rounds with mode, route, outcome, score, clicks, time and path; counts such as rematch taps and link opens; per-article timings; captured JS errors; count of HTTP 429 responses), recent article load timings, errors, and active flags. No network calls carry stats anywhere.

## Network etiquette

Every Wikipedia request goes to `action=parse` or `action=query` with `origin=*` and the header `Api-User-Agent: RabbitHoleDuel/0.1 (muse@cpudepot.org)`. The game runs at most 3 requests at once, caches articles in memory, backs off on 429 and 503 (using `Retry-After` when the browser can read it, else 2s, 4s, 8s), and shows a loading state and an error state with Retry. The route tools run one request at a time, at least 450 ms apart (under 150 a minute).

## Verification (rerun any time)

```
for f in js/*.js tools/*.mjs tests/*.mjs; do node --check "$f"; done
node --test tests/*.test.mjs                    # engine, scoring vectors, closing clock, ties, daily, codec, bot, stats schema, sentences
node tools/run-verifier.mjs --out reports/routes-report-run1.json   # live Wikipedia, about 7 minutes for the first 38 candidates
node tools/run-verifier.mjs --only "$(cat tools/work/only2.txt)" --out reports/routes-report-run2.json   # run 2: 40 candidates, about 8 minutes
node tools/build-routes.mjs reports/routes-report-run1.json reports/routes-report-run2.json --append --easy 14 --medium 30 --prefer e-guitar,e-cat,e-croissant,e-gorilla,e-marshmallow,e-kiwi,e-tornado,e-penguin,m-surfing-colosseum,m-kite-wall,m-flamingo-alice,m-pancake-ggb,m-cactus-apollo,m-jellyfish-mona,m-ukulele-pokemon,m-hedgehog-sphinx,m-sheep-minecraft,m-pretzel-hollywood,m-zebra-tetris,m-coconut-sherlock,m-waffle-whale,m-toaster-blackhole,m-tuba-bigbang,m-carrot-bugs,m-pineapple-spongebob,m-lightning-bttf --found tools/work/found1.json,tools/work/found2.json --notes tools/work/notes2.json   # as run on 2026-12-20 on top of the 18-route data (append is not idempotent)
node tools/run-verifier.mjs --audit "Pizza|Eiffel Tower|The Beatles|Albert Einstein|Penguin|Mount Fuji|Chess|Coffee|Basketball|Saxophone"
node tools/shots.mjs                            # 390x844 screenshots and layout checks
node tools/shots.mjs --width 428 --height 926 --prefix reports/shot-428x926
node tools/e2e-flows.mjs                        # Bot match to KO, resume after reload, give up, daily, same room, challenge, reply, ghost alert
node tools/viewport.mjs                         # iPhone Safari viewport: race bars pinned while the viewport grows and shrinks, results, long path chains (390x844, 428x926, 390x664, 390x560)
node tools/perf.mjs                             # headless article-ready sample
node tools/standalone.mjs                       # Home Screen mode: manifest and icons, safe areas under the status bar and home indicator
node tools/make-icons.mjs --preview /tmp/rhd-icons   # regenerate the icons from icons/icon.svg and icons/favicon.svg
```

`tools/find-routes.mjs` proposes candidate paths from raw links; it proves nothing by itself.

**Headless browser note:** on the build VM the egress proxy refuses Chrome's own connections. The harness (`tools/cdp.mjs`) gives Chrome no internet; it answers only requests to `https://en.wikipedia.org/w/api.php` by fetching the same URL with the same `Api-User-Agent` from Node. So headless runs exercise the real API and the real cleanup, but not the browser's own CORS request path. The CORS preflight for `Api-User-Agent` was checked with curl (Wikipedia answers `access-control-allow-headers: api-user-agent`). Real Safari fetching is Unverified until Ben plays.

## AI verification gates (plan P0)

- Every "done" needs evidence: command output, a test run, an inspected screenshot or a verifier report.
- Tests pass before every commit.
- Screenshots are inspected, not just taken.
- Route claims come only from verifier reports.
- iPhone-only behavior stays Unverified until Ben confirms it.
- Servers are stopped by exact PID, never `pkill -f`.
- One batched push per build day.
- No deploy, signup or purchase without Ben's OK.

## Home Screen

Safari > Share > Add to Home Screen gives a "Rabbit Hole" icon (the rabbit peeking out of its burrow) that opens the game full screen, without Safari's bars. The status bar sits over the dusk sky or the race's dark top bar (DECISIONS B12, B13). A Home Screen launch always opens home.

Checked headless only (`tools/standalone.mjs`): manifest and icon files, and layout with iPhone safe areas emulated. Unverified until Ben tries it: the icon and label on his Home Screen, that the app opens standalone, status bar legibility, safe areas on the real device, and iOS behavior the emulation does not cover. Known iOS behavior: the Home Screen app keeps its own storage (name, stats and streak start fresh there), and links from Messages still open in Safari.

## Hosting (needs Ben's OK)

Recommended (plan P-2): a public GitHub repo with GitHub Pages; this page already has a `noindex` tag. All paths are relative, so it works under a subpath such as `https://<user>.github.io/rabbit-hole-duel/`. Once Pages is on:

1. Open the Pages URL in Safari on the iPhone.
2. Type a name on the home screen.
3. Tonight's checks: Duel the Bot (one full match); Daily #1; swipe from the left edge mid-round (it should count as Back, 1 click); Home > Stats > Copy stats JSON, then paste it to the AI.
4. Challenge Sara: Challenge a friend, play 3 rounds, Send challenge link, pick Messages. Her reply link comes back the same way.
5. Same room: Same room > Send room link (AirDrop or Messages); both tap Ready together.

## Files

- `index.html`, `css/app.css`, `js/*.js`: the game. `js/verify.js` is loaded only by `verify.html`.
- `manifest.webmanifest`, `icons/`, `favicon.ico`: Home Screen web app and icons (sources `icons/icon.svg` and `icons/favicon.svg`, rendered by `tools/make-icons.mjs`).
- `data/routes.json`, `data/in/*.json`, `data/ghosts.json`: route data, distance-2 sets, recorded runs (empty).
- `tests/`: Node unit tests and the shared section 4 vectors (`tests/vectors.json`).
- `tools/`: verifier driver, route builder, finder, headless harness, screenshot and flow checks, static server.
- `reports/`: verifier, cleanup audit, e2e and perf reports, 428x926 screenshots.
- `screenshot-*.png`: 390x844 screenshots.
- `DECISIONS.md`, `PARKING_LOT.md`.
