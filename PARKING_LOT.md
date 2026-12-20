# Parking lot

New ideas that came up during the P1 build. None of these are built. Each waits for its revisit point (see PLAN.md section 11 for the plan's own list).

- **Same-room score exchange without typing.** Today each phone types the other's round score. A short round code, or a QR shown on screen, would remove typos. Revisit at Gate A if testers find typing annoying.
- **Watch the end of a ghost run.** When you finish first, the ghost's remaining time is resolved instantly. A fast-forward "watch the last 60 seconds" view could add drama. Plan already parks an animated replay for after Gate C.
- **In-app 5-question survey and PLAYTEST.md.** P1 checklist item for the Gate A kit; needs Ben's OK on the questions, so not built in this pass.
- **Prefetch the most likely next article.** Could cut perceived load time, but doubles API requests. Revisit only if Ben's exported timings miss the 1.5s budget.
- **Challenge-link compression** (CompressionStream). Plan parks it until links pass 4 KB; current typical links are 0.6 to 2 KB.
- **Home Screen (standalone) mode.** Configured on 2026-12-20 (manifest, icons, iOS meta tags). Still open: links from Messages open in Safari, not in the Home Screen app, and iOS gives the Home Screen app its own storage, so name, stats and daily streak do not carry over from Safari. Revisit after Ben has used both.
- **Exact distance-2 sets.** The prototype uses the target's raw incoming links (approximate). Exact sets arrive with the P3 dump pipeline.
