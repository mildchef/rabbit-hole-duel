// Viewport checks for iOS Safari's moving toolbars. Plays a Bot round at each
// size, scrolls the article, then resizes the viewport mid-race (taller, as when
// Safari's toolbars collapse; shorter, as when they show or the visible area
// shrinks) and checks that the bars stay pinned to the visible edges, the
// article scroller fills exactly the space between them, and the document
// itself never scrolls. Then checks results (header on screen, Next pinned at
// the bottom) and long path chains (12 and 15 clicks).
// Usage: node tools/viewport.mjs [--out /tmp/rhd/viewport] [--sizes 390x844,428x926,390x664,390x560]
import { launch, newPage } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const OUT = opt('--out', '/tmp/rhd/viewport');
const SIZES = opt('--sizes', '390x844,428x926,390x664,390x560').split(',').map((s) => s.split('x').map(Number));
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { ranAt: new Date().toISOString(), checks: [] };
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ': ' + JSON.stringify(detail) : ''}`);
};

// Geometry of the race shell, in CSS px, rounded.
const RACE_GEO = `(() => {
  const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
  const se = document.scrollingElement;
  const before = scrollY; scrollTo(0, 500); const after = scrollY; scrollTo(0, before);
  const wrap = document.querySelector('.reader-wrap');
  return { vh: innerHeight, top: r('.hud-top'), bot: r('.hud-bot'), wrap: r('.reader-wrap'), docScrollH: se.scrollHeight, docScrolledTo: after, readerScrollTop: Math.round(wrap.scrollTop), readerScrollable: wrap.scrollHeight > wrap.clientHeight };
})()`;
const raceOk = (g) => g.top.top === 0 && g.bot.bottom === g.vh && g.wrap.top === g.top.bottom && g.wrap.bottom === g.bot.top && g.docScrollH <= g.vh && g.docScrolledTo === 0;

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await launch();
try {
  for (const [W, H] of SIZES) {
    const tag = `${W}x${H}`;
    const page = await newPage(browser, { width: W, height: H, dpr: 2, mobile: true });
    const metrics = (h) => page.send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 2, mobile: true });
    const shot = (name) => page.screenshot(`${OUT}/${tag}-${name}.png`);
    const tapText = async (sel, re) => {
      const ok = await page.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${re}.test(e.textContent)); if (!el) return false; document.querySelectorAll('[data-shot]').forEach(x => x.removeAttribute('data-shot')); el.setAttribute('data-shot', '1'); return true; })()`);
      if (!ok) throw new Error('no element ' + sel + ' ' + re);
      await page.tap('[data-shot="1"]');
      await sleep(300);
    };
    const h1Is = (t) => page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(t)}`, 25000);
    const follow = async (title) => {
      await page.eval(`(() => {
        document.querySelectorAll('[data-shot]').forEach(x => x.removeAttribute('data-shot'));
        const a = [...document.querySelectorAll('#reader a[data-t]')].find(x => x.getAttribute('data-t') === ${JSON.stringify(title)});
        const body = a.closest('.sec-body'); if (body && body.hidden) document.querySelector('[aria-controls="' + body.id + '"]').click();
        a.setAttribute('data-shot', 'l'); return 1; })()`);
      await page.tap('#reader [data-shot="l"]');
    };
    const seed = (n) => page.eval(`(() => { let a = ${n} >>> 0; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return 1; })()`);

    await page.goto(base);
    await page.eval("localStorage.clear(); localStorage.setItem('rhd.name', JSON.stringify('Ben')); true");
    await page.goto(base);
    await page.waitFor("document.querySelector('.menu')", 20000);
    await seed(7);
    await tapText('.screen button', '/Duel the Bot/');
    await page.waitFor("document.querySelector('.intro-route')", 10000);
    await sleep(400);
    const intro = await page.eval(`(() => { const s = document.querySelector('.screen>.stack:last-child').getBoundingClientRect(); const h = document.querySelector('.res-h').getBoundingClientRect(); return { vh: innerHeight, startBottom: Math.round(s.bottom), headTop: Math.round(h.top), docScrollH: document.scrollingElement.scrollHeight }; })()`);
    check(`${tag} intro: header on screen, Start pinned to the bottom, document does not scroll`, intro.headTop >= 0 && intro.startBottom === intro.vh && intro.docScrollH <= intro.vh, intro);
    await shot('intro');
    const route = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[0]); })()`);
    await tapText('.screen button', '/Start round|Start/');
    await h1Is(route.path[0]);
    await follow(route.steps[0].link);
    await h1Is(route.path[1]);
    await sleep(500);
    await page.eval(`document.querySelector('.reader-wrap').scrollTop = 1200; 1`);
    await sleep(300);
    let g = await page.eval(RACE_GEO);
    check(`${tag} race: bars pinned, article fills the space between them, document does not scroll`, raceOk(g) && g.readerScrollTop > 0, g);
    await shot('race');
    // Safari collapses its toolbars: the visible viewport grows.
    await metrics(H + 90);
    await sleep(350);
    g = await page.eval(RACE_GEO);
    check(`${tag} race: toolbars collapse (viewport ${H + 90}), bars follow, scroll kept`, raceOk(g) && g.readerScrollTop > 0, g);
    await shot(`race-taller-${H + 90}`);
    // The visible viewport shrinks (toolbars expand, or a short phone).
    await metrics(H - 180);
    await sleep(350);
    g = await page.eval(RACE_GEO);
    check(`${tag} race: viewport shrinks to ${H - 180}, bars follow, nothing below the bottom bar`, raceOk(g), g);
    await shot(`race-shorter-${H - 180}`);
    await metrics(H);
    await sleep(350);
    // Page links inside the article (jump to a section) keep the title clear of the top bar.
    for (let i = 1; i < route.steps.length; i++) {
      await follow(route.steps[i].link);
      if (i < route.steps.length - 1) await h1Is(route.path[i + 1]);
    }
    await page.waitFor("document.querySelector('.big-bug')", 20000);
    await sleep(2800);
    const res = await page.eval(`(() => {
      const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
      return { vh: innerHeight, head: r('.res-h'), bug: r('.big-bug'), next: r('.actionbar'), docScrollH: document.scrollingElement.scrollHeight };
    })()`);
    check(`${tag} results: header and score card fully on screen, Next pinned to the bottom`, res.head.top >= 0 && res.bug.top >= 0 && res.next.bottom === res.vh && res.docScrollH <= res.vh, res);
    await shot('results');
    await page.eval(`document.getElementById('app').scrollTop = 700; 1`);
    await sleep(300);
    const res2 = await page.eval(`(() => { const b = document.querySelector('.actionbar').getBoundingClientRect(); return { vh: innerHeight, nextBottom: Math.round(b.bottom), appScroll: document.getElementById('app').scrollTop, winScroll: scrollY }; })()`);
    check(`${tag} results scrolled: Next stays at the bottom, only #app scrolls`, res2.nextBottom === res2.vh && res2.appScroll > 0 && res2.winScroll === 0, res2);
    await shot('results-scrolled');

    // Long paths: a finished match with 5, 12 and 15 click rounds for Ben.
    await page.eval(`(() => {
      const r = window.__rhd.routes; const E = window.__rhd.E;
      const rt = ['e-chocolate', 'm-sax-fuji', 'm-origami-niagara'];
      const fill = ['Paris', 'France', 'Europe', 'Music', 'Japan', 'Paper', 'Art', 'Mathematics', 'Geometry', 'Science', 'Water', 'River', 'Canada', 'Ontario'];
      const mine = rt.map((id, i) => {
        const route = r.find(x => x.id === id); const n = [5, 12, 15][i];
        const ev = [[0, 's', route.best, route.start]];
        for (let k = 1; k < n; k++) ev.push(k % 5 === 3 ? [k * 110, 'b', 3, ev[ev.length - 2][3]] : [k * 110, 'm', k > n - 3 ? 1 : k % 4 === 0 ? 2 : 3, fill[k % fill.length]]);
        ev.push([n * 110, 'm', 0, route.target]);
        return { ev, end: { k: 'f', t: n * 110 } };
      });
      const bot = rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(77 + i)); delete run.bot; delete run.latent; return run; });
      const m = window.__rhd.newMatch('bot', { rt, seed: 1, opp: { kind: 'bot', name: 'Bot' }, oppRuns: bot });
      m.me = 'Ben'; m.myRuns = mine; m.myStories = [[], [], []];
      window.__rhd.startMatch(m); return 1; })()`);
    await sleep(900);
    await shot('match-end');
    const me = await page.eval(`(() => { const a = document.querySelector('.stack.acts'); const b = a.getBoundingClientRect(); return { vh: innerHeight, docScrollH: document.scrollingElement.scrollHeight, low: [...document.querySelectorAll('.hp-side')].map(x => x.className + ' ' + x.querySelector('.val').textContent + ' fill ' + x.querySelector('.fill').style.width) }; })()`);
    check(`${tag} match end: document does not scroll`, me.docScrollH <= me.vh, me);
    for (const rn of [2, 3]) {
      await tapText('.rounds .btn', `/Round ${rn}/`);
      await page.waitFor("document.querySelector('.big-bug')", 5000);
      await sleep(1600);
      await page.eval(`(() => { const s = document.querySelector('.bd'); document.getElementById('app').scrollTop = s.offsetTop - 120; return 1; })()`);
      await sleep(300);
      const st = await page.eval(`(() => {
        const card = document.querySelector('.bd').getBoundingClientRect();
        return [...document.querySelectorAll('.strip')].map(s => {
          const b = s.getBoundingClientRect();
          const rows = [...s.children].map(x => x.children.length);
          return { rows, nodes: rows.reduce((a, b) => a + b, 0), fits: b.left >= card.left && b.right <= card.right, right: Math.round(b.right), cardRight: Math.round(card.right) };
        });
      })()`);
      const mine = st[0];
      const balanced = mine.rows.slice(0, -1).every((n) => n === mine.rows[0]) && mine.rows[mine.rows.length - 1] <= mine.rows[0] && mine.rows[0] <= 8;
      check(`${tag} round ${rn} result: path chains fit the card in balanced rows`, st.every((x) => x.fits) && balanced, st);
      await shot(`round${rn}-chain`);
      await tapText('.actionbar .btn', '/Back to match result/');
      await sleep(600);
    }
  }
} catch (e) {
  console.error('VIEWPORT ERROR', e);
  report.error = String(e && e.stack);
  process.exitCode = 1;
} finally {
  writeFileSync(`${OUT}/viewport.json`, JSON.stringify(report, null, 1));
  await browser.close();
  server.close();
}
const bad = report.checks.filter((c) => !c.ok).length;
console.log(`${report.checks.length - bad}/${report.checks.length} checks passed`);
if (bad) process.exitCode = 1;
