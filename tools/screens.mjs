// Screenshots of every screen, for design review. Uses the same headless
// harness as shots.mjs (tools/cdp.mjs). Routes are pinned by seeding
// Math.random, so before/after sets show the same content.
// Usage: node tools/screens.mjs --out /tmp/rhd/screens [--width 390 --height 844 --dpr 2] [--only home,intro]
import { launch, newPage } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const W = Number(opt('--width', 390));
const H = Number(opt('--height', 844));
const DPR = Number(opt('--dpr', 2));
const OUT = opt('--out', '/tmp/rhd/screens');
const ONLY = opt('--only', '') ? opt('--only', '').split(',') : null;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = [];

const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await launch();
const page = await newPage(browser, { width: W, height: H, dpr: DPR, mobile: true });

const want = (n) => !ONLY || ONLY.includes(n);
const audit = () =>
  page.eval(`(() => {
    const small = [];
    for (const el of document.querySelectorAll('button, .btn, input, summary, a:not(.wl)')) {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      if (b.height < 44 || b.width < 44) small.push((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    }
    // The document never scrolls; #app (or the race article) is the scroller.
    const app = document.getElementById('app');
    return { scrollW: Math.max(document.documentElement.scrollWidth, app.scrollWidth), innerW: innerWidth, scrollH: app.scrollHeight, docScrollH: document.documentElement.scrollHeight, small };
  })()`);
const shot = async (name, { full = false } = {}) => {
  await page.screenshot(`${OUT}/${name}.png`);
  const a = await audit();
  log.push({ name, ...a });
  console.log(`${name}: scrollW ${a.scrollW}/${a.innerW} h ${a.scrollH} doc ${a.docScrollH}/${H}${a.docScrollH > H ? ' DOC SCROLLS' : ''}${a.small.length ? ' SMALL ' + a.small.join(' | ') : ''}`);
  if (full) {
    const hgt = Math.min(a.scrollH, 5000);
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: hgt, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    await page.screenshot(`${OUT}/${name}-full.png`);
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: true });
    await sleep(250);
  }
};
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
const fresh = async (url = base) => {
  await page.goto(base);
  await page.eval("localStorage.clear(); localStorage.setItem('rhd.name', JSON.stringify('Ben')); true");
  await page.goto(url);
  await sleep(200);
};
const curRoute = () => page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[m.live ? m.live.ri : m.myRuns.length]); })()`);
const homeReady = "document.querySelector('.menu') || document.querySelector('[data-screen=home]')";
const introReady = "document.querySelector('.intro-route')";
const resultReady = "document.querySelector('.big-bug') || document.querySelector('[data-screen=round-result]')";

try {
  // Home and how to play.
  await fresh();
  await page.waitFor(homeReady, 20000);
  await sleep(300);
  if (want('home')) await shot('01-home');
  if (want('howto')) {
    await page.eval(`(() => { const d = document.querySelector('details.rules, details'); if (d) d.open = true; const b = [...document.querySelectorAll('button')].find(x => /how to play|how it works|rules/i.test(x.textContent)); if (!d && b) b.click(); return 1; })()`);
    await sleep(400);
    await shot('02-howto', { full: true });
  }

  // Bot duel: intro, loading, race, sheets, results.
  if (want('intro') || want('race') || want('results') || want('loading')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await seed(7);
    // Delay article fetches from here, so the intro's prefetch is still pending
    // when the round starts and the loading skeleton actually shows.
    await page.eval(`(() => { const of = window.fetch; window.__of = of; window.fetch = (u, o) => String(u).includes('api.php') ? new Promise(r => setTimeout(r, 5000)).then(() => of(u, o)) : of(u, o); return 1; })()`);
    await tapText('.screen button', '/Duel the Bot/');
    await page.waitFor(introReady, 10000);
    await sleep(400);
    await shot('03-intro', { full: true });
    const route = await curRoute();
    await tapText('.screen button', '/Start round|Start/');
    await sleep(700);
    await shot('04-loading');
    await h1Is(route.path[0]);
    await page.eval('window.fetch = window.__of; 1');
    await sleep(400);
    await shot('05-race-start');
    await follow(route.steps[0].link);
    await h1Is(route.path[1]);
    await sleep(500);
    await shot('06-race');
    await page.eval("document.querySelector('.reader-wrap').scrollTop = 1400; 1");
    await sleep(300);
    await shot('06b-race-scrolled');
    await page.eval("document.querySelector('.reader-wrap').scrollTop = 0; 1");
    await page.tap('.hud-bot .tchip');
    await sleep(400);
    await shot('07-race-target-sheet');
    await page.eval(`(() => { const b = document.querySelector('.sheet-bg'); if (b) b.remove(); return 1; })()`);
    await page.tap('.hud-bot .more');
    await sleep(400);
    await shot('08-race-menu');
    await page.eval(`(() => { const b = document.querySelector('.sheet-bg'); if (b) b.remove(); return 1; })()`);
    // Mid-race load error: article requests fail.
    await page.eval(`(() => { window.fetch = (u, o) => String(u).includes('api.php') ? new Promise((r, j) => setTimeout(() => j(new TypeError('Failed to fetch')), 1800)) : window.__of(u, o); return 1; })()`);
    const other = await page.eval(`(() => { const a = [...document.querySelectorAll('#reader a[data-t]')].find(x => !x.closest('.sec-body') && x.getAttribute('data-t') !== ${JSON.stringify(route.steps[1].link)}); a.setAttribute('data-shot', 'x'); return a.getAttribute('data-t'); })()`);
    await page.tap('#reader [data-shot="x"]');
    await sleep(500);
    await shot('09a-race-loading');
    await page.waitFor("document.querySelector('.errbox')", 30000);
    await sleep(300);
    await shot('09-race-load-error');
    await tapText('.errbox button', '/Stay/');
    await page.eval('window.fetch = window.__of; 1');
    await sleep(300);
    await follow(route.steps[1].link);
    await page.waitFor(resultReady, 20000);
    await sleep(2800);
    await shot('10-results', { full: true });
  }

  // Ghost duel: one-link-away alert, then closing clock.
  if (want('ghost')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    const ghostLink = await page.eval(`(() => {
      const r = window.__rhd.routes; const e = r.find(x => x.id === 'e-honey') || r.find(x => x.tier === 'easy'); const m1 = r.filter(x => x.tier === 'medium')[4]; const m2 = r.filter(x => x.tier === 'medium')[5];
      const run = (rt) => ({ ev: [[0, 's', rt.best, rt.start], [20, 'm', 1, rt.path[rt.best - 1]], [50, 'm', 0, rt.target]], end: { k: 'f', t: 50 } });
      return window.__rhd.linkFor({ k: 'c', id: 'ghost001', rv: 'x', rt: [e.id, m1.id, m2.id], p1: { n: 'Sara', runs: [run(e), run(m1), run(m2)] } });
    })()`);
    await page.goto('about:blank');
    await page.goto(ghostLink);
    await page.waitFor("/challenged you/.test(document.body.textContent)", 10000);
    await sleep(300);
    await shot('11-challenge-landing');
    await tapText('.screen button', '/^Start|Play|Accept/');
    await page.waitFor(introReady, 10000);
    await sleep(300);
    await shot('12-ghost-intro');
    await tapText('.screen button', '/Start round|Start/');
    await page.waitFor("document.querySelector('#reader h1')", 20000);
    await page.waitFor("document.querySelector('.toast') && /one link away/.test(document.querySelector('.toast').textContent)", 8000);
    await sleep(350);
    await shot('13-race-one-away');
    await page.waitFor("document.querySelector('.toast') && /finished/.test(document.querySelector('.toast').textContent)", 8000);
    await sleep(400);
    await shot('14-race-closing');
  }

  // Match end: a finished Bot duel injected into storage.
  if (want('match')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await page.eval(`(() => {
      const r = window.__rhd.routes; const E = window.__rhd.E;
      const rt = ['e-chocolate', 'm-coffee-stonehenge', 'm-tea-machu'];
      const mine = rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(31 + i)); delete run.bot; delete run.latent; return run; });
      const bot = rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(77 + i)); delete run.bot; delete run.latent; return run; });
      const m = window.__rhd.newMatch('bot', { rt, seed: 1, opp: { kind: 'bot', name: 'Bot' }, oppRuns: bot });
      m.me = 'Ben'; m.myRuns = mine; m.myStories = [[], [], []];
      window.__rhd.startMatch(m); return 1; })()`);
    await sleep(600);
    await shot('15-match-end', { full: true });
  }

  // Daily: intro, then a finished daily result.
  if (want('daily')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await tapText('.screen button', '/Daily/');
    await page.waitFor(introReady, 10000);
    await sleep(300);
    await shot('16-daily-intro');
    await page.eval(`(async () => {
      const E = window.__rhd.E; const today = E.localDateStr(); const eras = (await (await fetch('data/routes.json')).json()).daily || [];
      const r = window.__rhd.routes; const id = E.dailyRouteId(today, r.map(x => x.id), eras); const route = r.find(x => x.id === id);
      const run = E.makeBotRun(route, E.mulberry32(5)); delete run.bot; delete run.latent;
      const res = E.resolveRound(run, null, route.tier, 1, true);
      localStorage.setItem('rhd.daily', JSON.stringify({ streak: { streak: 3, last: today }, results: { [today]: { number: E.dailyNumber(today), outcome: res.a, run, streak: 3, route: id } } }));
      localStorage.removeItem('rhd.match'); return 1; })()`);
    await page.goto(base);
    await page.waitFor(homeReady, 20000);
    await sleep(200);
    await shot('17-home-daily-done');
    await tapText('.screen button', '/Daily/');
    await sleep(500);
    await shot('18-daily-result', { full: true });
  }

  // Challenge a friend: send screen after 3 recorded runs.
  if (want('challenge')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await page.eval(`(() => {
      const r = window.__rhd.routes; const E = window.__rhd.E;
      const rt = ['e-kangaroo', 'm-chess-reef', 'm-banana-bigben'];
      const runs = rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(10 + i)); delete run.bot; delete run.latent; return run; });
      const m = window.__rhd.newMatch('first', { rt }); m.id = 'chal0001'; m.me = 'Ben'; m.myRuns = runs; m.myStories = [[], [], []];
      window.__rhd.startMatch(m); return 1; })()`);
    await sleep(500);
    await shot('19-challenge-send');
    const reply = await page.eval(`(() => {
      const m = JSON.parse(localStorage.getItem('rhd.match')); const r = window.__rhd.routes; const E = window.__rhd.E;
      const sara = m.rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(99 + i)); delete run.bot; delete run.latent; return run; });
      return window.__rhd.linkFor({ k: 'r', id: m.id, rv: 'x', rt: m.rt, p1: { n: 'Ben', runs: m.myRuns }, p2: { n: 'Sara', runs: sara } });
    })()`);
    await page.goto('about:blank');
    await page.goto(reply);
    await page.waitFor("document.querySelector('.winner') || document.querySelector('[data-screen=match]')", 10000);
    await sleep(400);
    await shot('20-reply-view', { full: true });
  }

  // Same room: create, landing, countdown, score entry.
  if (want('room')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await tapText('.screen button', '/Same room/');
    await sleep(400);
    await shot('21-same-room');
    const roomLink = await page.eval(`window.__rhd.linkFor({ k: 'room', id: 'room1234', rv: 'x', rt: ['e-titanic', 'm-sax-fuji', 'm-piano-flytrap'], host: 'Sara' })`);
    await page.goto('about:blank');
    await page.goto(roomLink);
    await page.waitFor("/Same room with Sara/.test(document.body.textContent)", 10000);
    await sleep(300);
    await shot('22-room-landing');
    await tapText('.screen button', '/^Start|Join|Play/');
    await page.waitFor(introReady, 10000);
    await sleep(300);
    await shot('23-room-intro');
    await tapText('.screen button', '/Ready/');
    await page.waitFor("document.querySelector('.countdown')", 5000);
    await sleep(600);
    await shot('24-room-countdown');
    await page.waitFor("document.querySelector('#reader h1')", 25000);
    await sleep(400);
    await page.tap('.hud-bot .more');
    await sleep(300);
    await tapText('.sheet .btn', '/Give up/');
    await tapText('.sheet .btn', '/^Give up$/');
    await page.waitFor("document.querySelector('.score-in input')", 15000);
    await sleep(400);
    await page.eval(`document.activeElement && document.activeElement.blur(); 1`);
    await shot('25-room-score-entry');
  }

  // Practice list and stats.
  if (want('practice')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await tapText('.screen button', '/Practice/');
    await page.waitFor("document.querySelector('.picker')", 5000);
    await sleep(300);
    await shot('26-practice', { full: true });
  }
  if (want('stats')) {
    await fresh();
    await page.waitFor(homeReady, 20000);
    await tapText('.screen button', '/stats/i');
    await sleep(400);
    await shot('27-stats', { full: true });
  }

  // Error: a damaged game link.
  if (want('error')) {
    await page.goto('about:blank');
    await page.goto(base + '#c=not-a-real-link');
    await sleep(800);
    await shot('28-error');
  }
} catch (e) {
  console.error('SCREENS ERROR', e);
  try {
    await page.screenshot(`${OUT}/zz-fail.png`);
    console.error(page.consoleLog.slice(-10).join('\n'));
  } catch (e2) {}
  process.exitCode = 1;
} finally {
  writeFileSync(`${OUT}/audit.json`, JSON.stringify(log, null, 1));
  await browser.close();
  server.close();
}
