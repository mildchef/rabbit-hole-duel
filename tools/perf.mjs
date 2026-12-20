// Article-ready timing sample in headless Chrome (390x844): loads each route's
// start page and first path page through the game's own loader (fetch + cleanup)
// and renders it. Measured on the VM through the API relay, not on a phone.
import { launch, newPage } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { writeFileSync } from 'node:fs';
const server = await startServer(0);
const browser = await launch();
try {
  const page = await newPage(browser, { width: 390, height: 844, dpr: 3, mobile: true });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await page.waitFor('window.__rhd && window.__rhd.routes.length', 20000);
  const res = await page.eval(`(async () => {
    const { buildArticle } = await import('./js/reader.js');
    const titles = [...new Set(window.__rhd.routes.flatMap(r => [r.start, r.path[1]]))];
    const out = [];
    for (const t of titles) {
      const t0 = performance.now();
      const p = await window.__rhd.pages.get(t);
      const el = buildArticle(p, { collapse: true });
      document.getElementById('app').replaceChildren(el);
      el.getBoundingClientRect();
      await new Promise(r => requestAnimationFrame(() => r()));
      out.push({ title: p.title, readyMs: Math.round(performance.now() - t0), fetchMs: p.fetchMs, cleanMs: p.cleanMs, links: p.clean.linkCount });
    }
    return out;
  })()`);
  const med = (k) => { const a = res.map(r => r[k]).sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const summary = { ranAt: new Date().toISOString(), n: res.length, medianReadyMs: med('readyMs'), medianFetchMs: med('fetchMs'), medianCleanMs: med('cleanMs'), maxReadyMs: Math.max(...res.map(r => r.readyMs)), maxCleanMs: Math.max(...res.map(r => r.cleanMs)), note: 'Headless Chrome on the build VM, API responses relayed by Node. Not an iPhone measurement.', res };
  writeFileSync('reports/perf-headless.json', JSON.stringify(summary, null, 1));
  console.log(JSON.stringify({ ...summary, res: undefined }));
} finally {
  await browser.close();
  server.close();
}
