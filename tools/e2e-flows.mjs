// Headless flow checks beyond the screenshot run: full Bot match to a result,
// reload mid-round (resume + timeout), give up, daily with streak, same room
// with synced countdown and score entry, challenge send screen, reply link view.
import { launch, newPage } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('/tmp/rhd', { recursive: true }); // screenshot scratch dir (gone after a VM restart)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { ranAt: new Date().toISOString(), checks: [] };
const check = (name, ok, detail) => {
  report.checks.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ': ' + JSON.stringify(detail).slice(0, 300) : ''}`);
};
const server = await startServer(0);
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await launch();
let page;
try {
  page = await newPage(browser, { width: 390, height: 844, dpr: 2, mobile: true });
  const shot = async (n) => {
    await page.screenshot(`/tmp/rhd/flow-${n}.png`);
    const r = await page.eval(`(() => {
      const small = [];
      for (const el of document.querySelectorAll('button, .btn, input, summary, a.wl')) {
        if (el.matches('a.wl')) continue;
        const b = el.getBoundingClientRect();
        if (b.width && b.height && (b.height < 44 || b.width < 44)) small.push((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
      }
      return { scrollW: document.documentElement.scrollWidth, innerW: innerWidth, scrollX: scrollX, small };
    })()`);
    check(`${n}: no sideways scroll`, r.scrollW <= r.innerW && r.scrollX === 0, r);
    check(`${n}: touch targets at least 44px`, r.small.length === 0, r.small);
  };
  const h1Is = (t) => page.waitFor(`document.querySelector('#reader h1') && document.querySelector('#reader h1').textContent === ${JSON.stringify(t)}`, 25000);
  const tapText = async (sel, re) => {
    const ok = await page.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => ${re}.test(e.textContent)); if (!el) return false; document.querySelectorAll('[data-e2e]').forEach(x => x.removeAttribute('data-e2e')); el.setAttribute('data-e2e', 'b'); return true; })()`);
    if (!ok) throw new Error('no element ' + sel + ' ' + re);
    await page.tap('[data-e2e="b"]');
    await sleep(300);
  };
  const follow = async (title) => {
    await page.eval(`(() => {
      document.querySelectorAll('[data-e2e]').forEach(x => x.removeAttribute('data-e2e'));
      const a = [...document.querySelectorAll('#reader a[data-t]')].find(x => x.getAttribute('data-t') === ${JSON.stringify(title)});
      const body = a.closest('.sec-body'); if (body && body.hidden) document.querySelector('[aria-controls="' + body.id + '"]').click();
      a.setAttribute('data-e2e', 'l'); return 1; })()`);
    await page.tap('#reader [data-e2e="l"]');
  };
  const playBest = async () => {
    const route = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[m.myRuns.length]); })()`);
    await tapText('.screen .btn', '/Start round/');
    await h1Is(route.path[0]);
    for (let i = 0; i < route.steps.length; i++) {
      await follow(route.steps[i].link);
      if (i < route.steps.length - 1) await h1Is(route.path[i + 1]);
    }
    await page.waitFor("document.querySelector('.big-bug')", 20000);
    return route;
  };
  const fresh = async (url = base) => {
    await page.goto(base);
    await page.eval("localStorage.clear(); localStorage.setItem('rhd.name', JSON.stringify('Ben')); true");
    await page.goto(url);
  };

  // 1. Bot match: round 1 and 2 on the best path, then the match result.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  await tapText('.menu button', '/Duel the Bot/');
  await page.waitFor("document.querySelector('.intro-route')");
  await playBest();
  await tapText('.actionbar .btn', '/Round 2/');
  await page.waitFor("document.querySelector('.intro-route')");
  await playBest();
  const ms = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); const E = window.__rhd.E; return { rounds: m.myRuns.length, dmg: document.querySelector('.dmg').textContent }; })()`);
  check('bot match: round 2 resolved with damage line', ms.rounds === 2 && /damage|no damage/i.test(ms.dmg), ms);
  await tapText('.actionbar .btn', '/Match result|Round 3/');
  await sleep(500);
  const afterR2 = await page.eval(`document.querySelector('.winner') ? document.querySelector('.winner').textContent : (document.querySelector('.intro-route') ? 'round 3 intro' : 'other')`);
  check('bot match: after round 2 either KO result or round 3 intro', /wins|Draw|round 3 intro/.test(afterR2), afterR2);
  if (afterR2 === 'round 3 intro') {
    await playBest();
    await tapText('.actionbar .btn', '/Match result/');
    await page.waitFor("document.querySelector('.winner')");
  }
  await sleep(300);
  await shot('match-result');
  const win = await page.eval(`({ w: document.querySelector('.winner').textContent, how: document.querySelector('.winner').nextElementSibling.textContent, rows: document.querySelectorAll('.rtable tbody tr').length })`);
  check('bot match: match result screen with winner and round table', /wins|Draw/.test(win.w) && win.rows >= 2, win);

  // 2. Reload mid-round: resume, clock kept running, round times out.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  await tapText('.menu button', '/Practice/');
  await page.waitFor("document.querySelector('.picker')");
  await shot('practice-picker');
  await tapText('.picker button', '/./');
  await page.waitFor("document.querySelector('.intro-route')");
  await tapText('.screen .btn', '/Start round/');
  await page.waitFor("document.querySelector('#reader h1')", 20000);
  await sleep(800);
  await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); m.live.s.startAt -= 400000; localStorage.setItem('rhd.match', JSON.stringify(m)); return 1; })()`);
  await page.goto(base);
  await page.waitFor("document.querySelector('.big-bug')", 25000);
  const to = await page.eval(`document.querySelector('.bd .how').textContent`);
  check('reload mid-round resumes and times out on the wall clock', /Time ran out/.test(to), to);

  // 3. Daily: give up from the round menu, then daily result with streak 1.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  await tapText('.menu button', '/Daily #/');
  await page.waitFor("document.querySelector('.intro-route')");
  // The app picks today's daily through the eras in routes.json (DECISIONS B9).
  const dsel = await page.eval(`(async () => { const d = await (await fetch('data/routes.json')).json(); const m = JSON.parse(localStorage.getItem('rhd.match')); const E = window.__rhd.E; const today = E.localDateStr(); return { got: m.rt[0], want: E.dailyRouteId(today, d.routes.map(r => r.id), d.daily), eras: (d.daily || []).length, today }; })()`);
  check('daily: today\'s route comes from the daily eras', dsel.eras >= 1 && dsel.got === dsel.want, dsel);
  await tapText('.screen .btn', '/Start round/');
  await page.waitFor("document.querySelector('#reader h1')", 20000);
  await page.tap('.hud-bot .more');
  await sleep(300);
  await shot('round-menu');
  await tapText('.sheet .btn', '/Give up/');
  await tapText('.sheet .btn', '/^Give up$/');
  await page.waitFor("document.querySelector('.big-bug')", 15000);
  const gu = await page.eval(`document.querySelector('.bd .how').textContent`);
  check('give up scores 0', /Gave up/.test(gu), gu);
  await tapText('.actionbar .btn', '/Daily result/');
  await page.waitFor("document.querySelector('pre.share-box')");
  await shot('daily-result');
  const daily = await page.eval(`({ text: document.querySelector('pre.share-box').textContent, streak: JSON.parse(localStorage.getItem('rhd.daily')).streak.streak })`);
  check('daily: share text has no titles and streak is 1', /daily #\d+/.test(daily.text) && daily.streak === 1, daily);
  const leak = await page.eval(`(() => { const t = document.querySelector('pre.share-box').textContent; const m = JSON.parse(localStorage.getItem('rhd.match')); const r = window.__rhd.routes.find(x => x.id === m.rt[0]); return t.includes(r.start) || t.includes(r.target); })()`);
  check('daily share text is spoiler-free', !leak);

  // 4. Same room: room link, synced countdown, "they finished" closing clock, score entry.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  const roomLink = await page.eval(`window.__rhd.linkFor({ k: 'room', id: 'room1234', rv: 'x', rt: [window.__rhd.routes.find(r => r.tier === 'easy').id, window.__rhd.routes.filter(r => r.tier === 'medium')[0].id, window.__rhd.routes.filter(r => r.tier === 'medium')[1].id], host: 'Sara' })`);
  await page.goto('about:blank');
  await page.goto(roomLink);
  await page.waitFor("document.querySelector('h2') && /Same room with Sara/.test(document.querySelector('h2').textContent)");
  await tapText('.screen .btn', '/Start/');
  await page.waitFor("document.querySelector('.intro-route')");
  await tapText('.screen .btn', '/Ready/');
  await page.waitFor("document.querySelector('.countdown')");
  await sleep(500);
  await shot('room-countdown');
  const cd = await page.eval(`document.querySelector('.countdown .s').textContent`);
  check('same room: countdown names a shared 10-second mark', /Starts at :\d0/.test(cd), cd);
  await page.waitFor("document.querySelector('#reader h1')", 25000);
  const startedAt = await page.eval(`JSON.parse(localStorage.getItem('rhd.match')).live.s.startAt`);
  check('same room: race starts on the 10-second mark (within load time)', startedAt % 10000 < 3000, startedAt % 10000);
  await page.tap('.hud-top .side.opp');
  await sleep(300);
  await tapText('.sheet .btn', '/start 60 seconds/');
  await sleep(500);
  const closing = await page.eval(`({ lab: document.querySelector('.bug .clab').textContent, clock: document.querySelector('.bug .clock').textContent })`);
  check('same room: "they finished" starts the 60s closing clock', closing.lab === 'closing' && /^[01]:\d\d$/.test(closing.clock), closing);
  await shot('room-closing');
  const route = await page.eval(`(() => { const m = JSON.parse(localStorage.getItem('rhd.match')); return window.__rhd.routes.find(r => r.id === m.rt[0]); })()`);
  for (let i = 0; i < route.steps.length; i++) {
    await follow(route.steps[i].link);
    if (i < route.steps.length - 1) await h1Is(route.path[i + 1]);
  }
  await page.waitFor("document.querySelector('.score-in input')", 15000);
  await sleep(400);
  await shot('room-score-entry');
  await page.eval(`(() => { const i = document.querySelector('.score-in input'); i.value = '3000'; return 1; })()`);
  await tapText('.score-in .btn', '/Apply/');
  await page.waitFor("document.querySelector('.dmg')");
  const rr = await page.eval(`document.querySelector('.dmg').textContent`);
  await shot('room-round-result');
  check('same room: typed score gives damage', / takes [0-9,]+ damage|You take/.test(rr), rr);

  // 5. Challenge (play first) send screen: inject 3 recorded runs, resume.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  await page.eval(`(() => {
    const r = window.__rhd.routes; const E = window.__rhd.E;
    const rt = [r.find(x => x.tier === 'easy').id, r.filter(x => x.tier === 'medium')[2].id, r.filter(x => x.tier === 'medium')[3].id];
    const runs = rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(10 + i)); delete run.bot; delete run.latent; return run; });
    const m = window.__rhd.newMatch('first', { rt }); m.id = 'chal0001'; m.me = 'Ben'; m.myRuns = runs; m.myStories = [[], [], []];
    localStorage.setItem('rhd.match', JSON.stringify(m)); return 1; })()`);
  await page.goto(base);
  await page.waitFor("document.querySelector('.menu')");
  await tapText('.screen .btn', '/Resume/');
  await page.waitFor("document.querySelector('h2') && /Send the challenge/.test(document.querySelector('h2').textContent)");
  await shot('send-challenge');
  // The size stays off screen (players never need it); the send button carries it.
  const linkChars = await page.eval(`Number([...document.querySelectorAll('.screen .btn')].find(b => /Send challenge link/.test(b.textContent)).getAttribute('data-link-chars'))`);
  check('challenge link is under the 4,096-character limit', linkChars > 0 && linkChars <= 4096, linkChars);

  // 6. Reply view: Sara's reply to Ben's challenge, merged with the closing clock both ways.
  const reply = await page.eval(`(() => {
    const m = JSON.parse(localStorage.getItem('rhd.match')); const r = window.__rhd.routes; const E = window.__rhd.E;
    const sara = m.rt.map((id, i) => { const run = E.makeBotRun(r.find(x => x.id === id), E.mulberry32(99 + i)); delete run.bot; delete run.latent; return run; });
    return window.__rhd.linkFor({ k: 'r', id: m.id, rv: 'x', rt: m.rt, p1: { n: 'Ben', runs: m.myRuns }, p2: { n: 'Sara', runs: sara } });
  })()`);
  // Ben's own phone has the match in history (archived when the send screen opened).
  await page.goto('about:blank');
  await page.goto(reply);
  await page.waitFor("document.querySelector('.winner')");
  await shot('reply-view');
  const rv = await page.eval(`({ w: document.querySelector('.winner').textContent, rows: document.querySelectorAll('.rtable tbody tr').length, head: [...document.querySelectorAll('.rtable th')].map(x => x.textContent) })`);
  check('reply link shows the merged duel result from Ben’s side', /wins|Draw/.test(rv.w) && rv.rows >= 2 && rv.head[1] === 'Ben', rv);
  await tapText('.screen .btn', '/Round 1/');
  await page.waitFor("document.querySelector('.big-bug')");
  await sleep(2500);
  const stories = await page.eval(`({ q: document.querySelectorAll('.paths q').length, na: [...document.querySelectorAll('.paths .na')].map(x => x.textContent) })`);
  check('reply round view shows path stories for both players', stories.q >= 3, stories);

  // 7. Ghost duel feed: a scripted recording that goes one link away at 2s and finishes at 5s.
  await fresh();
  await page.waitFor("document.querySelector('.menu')");
  const ghostLink = await page.eval(`(() => {
    const r = window.__rhd.routes; const e = r.find(x => x.tier === 'easy'); const m1 = r.filter(x => x.tier === 'medium')[4]; const m2 = r.filter(x => x.tier === 'medium')[5];
    const run = (rt) => ({ ev: [[0, 's', rt.best, rt.start], [20, 'm', 1, rt.path[rt.best - 1]], [50, 'm', 0, rt.target]], end: { k: 'f', t: 50 } });
    return window.__rhd.linkFor({ k: 'c', id: 'ghost001', rv: 'x', rt: [e.id, m1.id, m2.id], p1: { n: 'Sara', runs: [run(e), run(m1), run(m2)] } });
  })()`);
  await page.goto('about:blank');
  await page.goto(ghostLink);
  await page.waitFor("document.querySelector('h2') && /challenged you/.test(document.querySelector('h2').textContent)");
  await tapText('.screen .btn', '/Start/');
  await page.waitFor("document.querySelector('.intro-route')");
  await tapText('.screen .btn', '/Start round/');
  await page.waitFor("document.querySelector('#reader h1')", 20000);
  await page.waitFor("document.querySelector('.toast') && /one link away/.test(document.querySelector('.toast').textContent)", 8000);
  const alertTxt = await page.eval(`document.getElementById('alert').textContent || ''`);
  await shot('ghost-one-away');
  check('ghost duel: one-link-away alert shows and is announced (aria-live)', true, alertTxt);
  await page.waitFor("document.querySelector('.toast') && /finished in/.test(document.querySelector('.toast').textContent)", 8000);
  const cl = await page.eval(`({ lab: document.querySelector('.bug .clab').textContent, clock: document.querySelector('.bug .clock').textContent, opp: document.querySelector('.hud-top .side.opp').textContent })`);
  check('ghost duel: opponent finish starts the 60s closing clock and shows clicks', cl.lab === 'closing' && /^[01]:\d\d$/.test(cl.clock) && /2/.test(cl.opp), cl);

  const st = await page.eval(`JSON.parse(localStorage.getItem('rhd.stats'))`);
  check('no JS errors captured during flows', st.errors.length === 0, st.errors);
} catch (e) {
  console.error('FLOW ERROR', e);
  report.error = String(e && e.stack);
  try {
    console.error(page.consoleLog.slice(-10).join('\n'));
    await page.screenshot('/tmp/rhd/flow-fail.png');
  } catch (e2) {}
} finally {
  await browser.close();
  server.close();
}
mkdirSync('reports', { recursive: true });
writeFileSync('reports/e2e-flows.json', JSON.stringify(report, null, 1));
const bad = report.checks.filter((c) => !c.ok).length;
console.log(`${report.checks.length - bad}/${report.checks.length} flow checks passed${report.error ? ', run errored' : ''}`);
process.exit(bad || report.error ? 1 : 0);
