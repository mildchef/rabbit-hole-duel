// Headless end-to-end check and mobile screenshots. Plays a Bot duel round on
// the best path (with one Back via history.back(), the same path the iOS edge
// swipe takes), checks layout rules, and saves 390x844 screenshots.
// Usage: node tools/shots.mjs [--width 390 --height 844 --prefix screenshot]
import { launch, newPage, relayStats } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/rhd', { recursive: true }); // screenshot scratch dir (gone after a VM restart)

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const W = Number(opt('--width', 390));
const H = Number(opt('--height', 844));
const prefix = opt('--prefix', 'screenshot');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { viewport: `${W}x${H}`, ranAt: new Date().toISOString(), checks: [], timings: [] };
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ': ' + JSON.stringify(detail) : ''}`);
};

const server = await startServer(0);
const port = server.address().port;
const base = `http://127.0.0.1:${port}/index.html`;
const browser = await launch();
let failed = false;
try {
  const page = await newPage(browser, { width: W, height: H, dpr: 3, mobile: true });
  globalThis.__page = page;
  const layout = async (label) => {
    const r = await page.eval(`(() => {
      const de = document.documentElement;
      const small = [];
      for (const el of document.querySelectorAll('.hud-top button, .hud-bot button, .screen .btn, .menu button, .sheet .btn, .sec h2 button, .picker button')) {
        const b = el.getBoundingClientRect();
        if (b.width && b.height && (b.height < 44 || b.width < 44)) small.push((el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
      }
      return { scrollW: de.scrollWidth, innerW: innerWidth, small };
    })()`);
    check(`${label}: no horizontal scroll`, r.scrollW <= r.innerW, r);
    check(`${label}: touch targets at least 44px`, r.small.length === 0, r.small);
  };
  const tapSel = async (sel) => {
    await page.tap(sel);
    await sleep(250);
  };

  await page.goto(base);
  await page.eval('localStorage.clear(); true');
  await page.goto(base);
  await page.waitFor("document.querySelector('.menu')", 20000);
  await page.eval(`(() => { const i = document.querySelector('#nm'); i.value = 'Ben'; i.dispatchEvent(new Event('change')); return true; })()`);
  await sleep(300);
  await page.screenshot(`${prefix}-home.png`);
  await layout('home');
  const menuTop = await page.eval(`document.querySelector('.menu').getBoundingClientRect().top`);
  check('home: mode menu sits in the lower half (one thumb)', menuTop > H * 0.4, { menuTop: Math.round(menuTop), half: H / 2 });

  // Duel the Bot: round 1 intro.
  await tapSel('.menu .m-bot button');
  await page.waitFor("document.querySelector('.intro-route')", 10000);
  await sleep(400);
  await page.screenshot(`${prefix}-intro.png`);
  await layout('intro');
  const route = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[0]); })()`);
  check('intro: round 1 is Easy', route.tier === 'easy', route.id);

  // Race.
  const t0 = Date.now();
  await tapSel('.screen .btn.primary');
  await page.waitFor("document.querySelector('#reader h1')", 20000);
  report.timings.push({ step: 'start article visible after Start tap', ms: Date.now() - t0 });
  await sleep(600);
  const hud = await page.eval(`(() => {
    const top = document.querySelector('.hud-top').getBoundingClientRect();
    const bot = document.querySelector('.hud-bot').getBoundingClientRect();
    const h1 = document.querySelector('#reader h1').getBoundingClientRect();
    const wrap = document.querySelector('.reader-wrap').getBoundingClientRect();
    return { vh: innerHeight, topTop: top.top, topBottom: top.bottom, h1Top: h1.top, wrapTop: wrap.top, wrapBottom: wrap.bottom, botTop: bot.top, botBottom: bot.bottom, docScrollH: document.scrollingElement.scrollHeight, backVisible: !!document.querySelector('.hud-bot .back') };
  })()`);
  check('race: top HUD does not cover the article title', hud.h1Top >= hud.topBottom, hud);
  check('race: article scroller sits exactly between the HUD bars, bars at the viewport edges, document does not scroll', hud.topTop === 0 && hud.wrapTop === hud.topBottom && hud.wrapBottom === hud.botTop && hud.botBottom === hud.vh && hud.docScrollH <= hud.vh, hud);
  check('race: Back button always visible in HUD', hud.backVisible);
  const nolinks = await page.eval(`document.querySelectorAll('#reader .navbox a, #reader .hatnote a, #reader .reference a, #reader img, #reader figure').length`);
  check('race: no navbox, hatnote, reference links or images in reader', nolinks === 0, nolinks);

  const followLink = async (title) => {
    const found = await page.eval(`(() => {
      const a = [...document.querySelectorAll('#reader a[data-t]')].find(x => x.getAttribute('data-t') === ${JSON.stringify(title)});
      if (!a) return 'missing';
      const body = a.closest('.sec-body');
      if (body && body.hidden) { document.querySelector('[aria-controls="' + body.id + '"]').click(); }
      a.setAttribute('data-e2e', '1');
      return 'ok';
    })()`);
    if (found !== 'ok') throw new Error('link not found in reader: ' + title);
    const t1 = Date.now();
    await page.tap('#reader a[data-e2e="1"]');
    await page.eval(`(() => { const a = document.querySelector('#reader a[data-e2e]'); if (a) a.removeAttribute('data-e2e'); return 1; })()`).catch(() => {});
    return t1;
  };
  const steps = route.steps;
  // Step 1, then Back through history (edge swipe path), then the path again.
  const t1 = await followLink(steps[0].link);
  await page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(route.path[1])}`, 20000);
  report.timings.push({ step: 'article ready after link tap', title: route.path[1], ms: Date.now() - t1 });
  await sleep(500);
  await page.screenshot(`${prefix}-race.png`);
  await layout('race');
  await page.eval('history.back(); true');
  await page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(route.path[0])}`, 10000);
  const clicksAfterBack = await page.eval(`document.querySelector('.hud-top .side.you .ck').textContent`);
  check('race: browser back (iOS swipe path) counts as Back, 1 click', clicksAfterBack === '2', clicksAfterBack);
  await followLink(steps[0].link);
  await page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(route.path[1])}`, 20000);
  for (let i = 1; i < steps.length; i++) {
    await followLink(steps[i].link);
    if (i < steps.length - 1) await page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(route.path[i + 1])}`, 20000);
  }
  await page.waitFor("document.querySelector('.big-bug')", 15000);
  await sleep(2500);
  await page.screenshot(`${prefix}-results.png`);
  await layout('results');
  const res = await page.eval(`(() => ({
    stories: document.querySelectorAll('.paths q').length,
    notFound: document.querySelectorAll('.paths .na').length,
    strips: document.querySelectorAll('.strip').length,
    rows: [...document.querySelectorAll('.bd .row')].map(r => r.textContent),
    clicks: JSON.parse(localStorage.getItem('rhd.match')).myRuns[0].ev.length - 1
  }))()`);
  check('results: path stories shown', res.stories >= steps.length, res);
  check('results: distance strip for both players', res.strips === 2, res.strips);
  check('results: run recorded with 4 clicks (2 path + Back + re-tap)', res.clicks === steps.length + 2, res.clicks);
  const full = await page.eval(`document.getElementById('app').scrollHeight`);
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: Math.min(full, 4000), deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  await page.screenshot(`/tmp/rhd/${prefix.replace(/\//g, "_")}-results-full.png`);
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true });

  // Feature flag via URL.
  await page.goto(base + '?ff=dist2:off,debug');
  await page.waitFor("document.querySelector('.menu') || document.querySelector('.intro-route') || document.querySelector('#reader')", 20000);
  const fl = await page.eval(`import('./js/flags.js').then(m => m.FLAGS)`);
  check('flags: URL override toggles dist2 off and debug on', fl.dist2 === false && fl.debug === true, fl);

  // Challenge link: decode in the browser and land on the challenge screen.
  const link = await page.eval(`(() => {
    const r = window.__rhd.routes;
    const rt = [r.find(x => x.tier === 'easy').id, r.filter(x => x.tier === 'medium')[0].id, r.filter(x => x.tier === 'medium')[1].id];
    const runs = rt.map((id, i) => window.__rhd.E.makeBotRun(r.find(x => x.id === id), window.__rhd.E.mulberry32(i + 1)));
    return window.__rhd.linkFor({ k: 'c', id: 'e2etest1', rv: 'x', rt, p1: { n: 'Sara', runs } });
  })()`);
  check('challenge link under 4 KB', link.length <= 4096, link.length);
  await page.eval('localStorage.removeItem("rhd.match"); true');
  await page.goto(link);
  await page.waitFor("document.querySelector('h2') && /challenged you/.test(document.querySelector('h2').textContent)", 10000);
  check('challenge link opens the challenge landing', true);
  await tapSel('.screen .btn.primary');
  await page.waitFor("document.querySelector('.intro-route')", 10000);
  const ghostLine = await page.eval(`[...document.querySelectorAll('.small')].map(x => x.textContent).join(' ')`);
  check('ghost intro names the recorded opponent', /Sara's recorded run/.test(ghostLine), ghostLine.slice(0, 80));
  report.relay = relayStats;
  report.console = page.consoleLog.slice(-20);
  const stats = await page.eval(`JSON.parse(localStorage.getItem('rhd.stats'))`);
  report.appTimings = stats.timings;
  report.appErrors = stats.errors;
  check('no JS errors captured', stats.errors.length === 0, stats.errors);
} catch (e) {
  failed = true;
  console.error('E2E ERROR', e);
  report.error = String(e && e.stack);
  try {
    const pg = globalThis.__page;
    if (pg) {
      console.error('console:', pg.consoleLog.slice(-15).join('\n'));
      console.error('errors:', JSON.stringify(await pg.eval(`(JSON.parse(localStorage.getItem('rhd.stats')) || {}).errors`)));
      await pg.screenshot('/tmp/rhd/e2e-fail.png');
    }
  } catch (e2) {}
} finally {
  await browser.close();
  server.close();
}
mkdirSync('reports', { recursive: true });
writeFileSync(`reports/e2e-${W}x${H}.json`, JSON.stringify(report, null, 1));
const bad = report.checks.filter((c) => !c.ok).length;
console.log(`${report.checks.length - bad}/${report.checks.length} checks passed${failed ? ', run errored' : ''}`);
process.exit(bad || failed ? 1 : 0);
