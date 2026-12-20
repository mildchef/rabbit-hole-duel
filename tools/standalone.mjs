// Home Screen (standalone) checks, as far as headless Chrome can go. With
// apple-mobile-web-app-status-bar-style black-translucent the page fills the
// whole screen, the status bar sits on top of it and the home indicator below
// it; env(safe-area-inset-*) reports both. This emulates those insets
// (Emulation.setSafeAreaInsetsOverride) at full-screen iPhone sizes, plays a
// Bot round, and checks that no control or headline sits under the status bar
// or the home indicator while the dark bars still reach the screen edges.
// Also checks the manifest and every icon it, and index.html, point to.
// Usage: node tools/standalone.mjs [--out reports/standalone]
import { launch, newPage, relayStats } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'reports/standalone';
mkdirSync(OUT, { recursive: true });
// Full-screen web view sizes and insets in standalone mode (CSS px).
const DEVICES = [
  { tag: '390x844-notch', w: 390, h: 844, top: 47, bottom: 34 },
  { tag: '393x852-island', w: 393, h: 852, top: 59, bottom: 34 },
  { tag: '428x926-notch', w: 428, h: 926, top: 47, bottom: 34 },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { ranAt: new Date().toISOString(), checks: [] };
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ': ' + JSON.stringify(detail) : ''}`);
};
const box = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; })()`;

const server = await startServer(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const base = `${origin}/index.html`;
const browser = await launch();
try {
  // Manifest and icons.
  {
    const page = await newPage(browser, { width: 390, height: 844, dpr: 1, mobile: true });
    await page.goto(base);
    const m = await page.eval(`(async () => {
      const link = document.querySelector('link[rel=manifest]');
      const res = await fetch(link.href);
      const man = await res.json();
      const size = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth + 'x' + i.naturalHeight); i.onerror = () => ok('error'); i.src = new URL(src, link.href).href; });
      const icons = [];
      for (const ic of man.icons) icons.push({ src: ic.src, want: ic.sizes, got: await size(ic.src), purpose: ic.purpose });
      const apple = document.querySelector('link[rel=apple-touch-icon]');
      const favs = [...document.querySelectorAll('link[rel=icon]')];
      const meta = (n) => (document.querySelector('meta[name="' + n + '"]') || {}).content;
      return { status: res.status, type: res.headers.get('content-type'), name: man.name, short: man.short_name, display: man.display, start: man.start_url, scope: man.scope, theme: man.theme_color, bg: man.background_color, icons,
        apple: await size(apple.getAttribute('href')), favs: await Promise.all(favs.map(async (l) => ({ href: l.getAttribute('href'), got: await size(l.getAttribute('href')) }))),
        capable: meta('apple-mobile-web-app-capable'), bar: meta('apple-mobile-web-app-status-bar-style'), title: meta('apple-mobile-web-app-title'), themeMeta: meta('theme-color'), viewport: meta('viewport') };
    })()`);
    check('manifest: loads, standalone, name and short name, start and scope at the game root', m.status === 200 && m.name === 'Rabbit Hole Duel' && m.short === 'Rabbit Hole' && m.display === 'standalone' && m.start === './' && m.scope === './', { status: m.status, type: m.type, name: m.name, short: m.short, display: m.display, start: m.start });
    check('manifest: theme and background match the dusk sky top (#0f5866) and the theme-color meta', m.theme === '#0f5866' && m.bg === '#0f5866' && m.themeMeta === '#0f5866', { theme: m.theme, bg: m.bg, meta: m.themeMeta });
    check('manifest icons: every file loads at its stated size (192 and 512, any and maskable)', m.icons.length === 4 && m.icons.every((i) => i.got === i.want), m.icons);
    check('apple-touch-icon is 180x180', m.apple === '180x180', m.apple);
    check('favicons load (ico and svg)', m.favs.length === 2 && m.favs.every((f) => f.got !== 'error'), m.favs);
    check('iOS meta: capable yes, black-translucent status bar, title, viewport-fit=cover', m.capable === 'yes' && m.bar === 'black-translucent' && m.title === 'Rabbit Hole' && /viewport-fit=cover/.test(m.viewport), { capable: m.capable, bar: m.bar, title: m.title });
  }

  for (const d of DEVICES) {
    const page = await newPage(browser, { width: d.w, height: d.h, dpr: 2, mobile: true });
    await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: d.top, bottom: d.bottom, left: 0, right: 0 } });
    const shot = (name) => page.screenshot(`${OUT}/${d.tag}-${name}.png`);
    const safe = (b) => b && b.top >= d.top && b.bottom <= d.h - d.bottom;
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
    await page.goto(base);
    await page.eval("localStorage.clear(); localStorage.setItem('rhd.name', JSON.stringify('Ben')); true");
    await page.goto(base);
    await page.waitFor("document.querySelector('.menu')", 20000);
    await sleep(500);
    const env = await page.eval(`(() => { const p = document.createElement('div'); p.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)'; document.body.appendChild(p); const c = getComputedStyle(p); const r = { top: c.paddingTop, bottom: c.paddingBottom }; p.remove(); return r; })()`);
    check(`${d.tag}: emulated safe areas reach the page (env top ${env.top}, bottom ${env.bottom})`, parseInt(env.top) === d.top && parseInt(env.bottom) === d.bottom, env);
    const home = await page.eval(`({ help: ${box('.help')}, logo: ${box('.logo')}, last: (() => { const t = [...document.querySelectorAll('.menu button')].pop().getBoundingClientRect(); return { top: Math.round(t.top), bottom: Math.round(t.bottom) }; })(), foot: ${box('.foot')}, appH: document.getElementById('app').scrollHeight })`);
    check(`${d.tag} home: help button and logo below the status bar`, home.help.top >= d.top && home.logo.top >= d.top, home);
    await shot('home');
    await page.eval(`document.getElementById('app').scrollTop = 99999; 1`);
    await sleep(300);
    const homeEnd = await page.eval(`({ last: (() => { const t = [...document.querySelectorAll('.menu button')].pop().getBoundingClientRect(); return { top: Math.round(t.top), bottom: Math.round(t.bottom) }; })(), foot: ${box('.foot')} })`);
    check(`${d.tag} home scrolled to the end: last tile and footer clear the home indicator`, homeEnd.last.bottom <= d.h - d.bottom && homeEnd.foot.bottom <= d.h - d.bottom, homeEnd);
    await shot('home-end');
    await page.eval(`document.getElementById('app').scrollTop = 0; 1`);
    await tapText('.screen button', '/Duel the Bot/');
    await page.waitFor("document.querySelector('.intro-route')", 10000);
    await sleep(500);
    const intro = await page.eval(`({ head: ${box('.res-h')}, start: (() => { const b = document.querySelector('.screen>.stack:last-child button').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; })() })`);
    check(`${d.tag} intro: header below the status bar, Start above the home indicator`, intro.head.top >= d.top && intro.start.bottom <= d.h - d.bottom, intro);
    await shot('intro');
    const route = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[0]); })()`);
    await tapText('.screen button', '/Start round|Start/');
    await h1Is(route.path[0]);
    await follow(route.steps[0].link);
    await h1Is(route.path[1]);
    await sleep(600);
    const race = await page.eval(`({ hudTop: ${box('.hud-top')}, bug: ${box('.hud-top .bug')}, hudBot: ${box('.hud-bot')}, back: ${box('.hud-bot button')}, barBg: getComputedStyle(document.querySelector('.race')).backgroundColor, topBg: getComputedStyle(document.querySelector('.hud-top')).backgroundColor })`);
    check(`${d.tag} race: dark top bar runs under the status bar, scorebug starts below it`, race.hudTop.top === 0 && race.bug && race.bug.top >= d.top, race);
    check(`${d.tag} race: bottom bar reaches the screen bottom, its buttons clear the home indicator`, race.hudBot.bottom === d.h && race.back.bottom <= d.h - d.bottom, { hudBot: race.hudBot, back: race.back });
    await shot('race');
    for (let i = 1; i < route.steps.length; i++) {
      await follow(route.steps[i].link);
      if (i < route.steps.length - 1) await h1Is(route.path[i + 1]);
    }
    await page.waitFor("document.querySelector('.big-bug')", 20000);
    await sleep(2800);
    const res = await page.eval(`({ head: ${box('.res-h')}, next: (() => { const b = document.querySelector('.actionbar button').getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; })(), bar: ${box('.actionbar')} })`);
    check(`${d.tag} results: header below the status bar, Next above the home indicator, bar to the bottom edge`, res.head.top >= d.top && res.next.bottom <= d.h - d.bottom && res.bar.bottom === d.h, res);
    await shot('results');
  }
} catch (e) {
  check('run completed', false, String(e && e.stack));
} finally {
  report.relay = relayStats;
  writeFileSync(`${OUT}/standalone.json`, JSON.stringify(report, null, 1));
  await browser.close();
  server.close();
}
const failed = report.checks.filter((c) => !c.ok).length;
console.log(`${report.checks.length - failed}/${report.checks.length} standalone checks passed; Wikipedia API requests via relay: ${relayStats.requests}`);
process.exit(failed ? 1 : 0);
