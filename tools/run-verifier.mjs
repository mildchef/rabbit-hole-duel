// Drives verify.html in headless Chrome and saves the report.
// Usage: node tools/run-verifier.mjs [--only id,id] [--audit "A|B"] [--out reports/x.json] [--specs path]
import { launch, newPage } from './cdp.mjs';
import { startServer } from './serve.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const server = await startServer(0);
const port = server.address().port;
const browser = await launch();
let code = 0;
try {
  const page = await newPage(browser, { width: 1000, height: 800, dpr: 1, mobile: false });
  const q = new URLSearchParams({ tool: '1' });
  if (opt('--only')) q.set('only', opt('--only'));
  if (opt('--audit')) q.set('audit', opt('--audit'));
  if (opt('--specs')) q.set('specs', opt('--specs'));
  await page.goto(`http://127.0.0.1:${port}/verify.html?${q}`);
  let last = '';
  const t0 = Date.now();
  for (;;) {
    const st = await page.eval('JSON.stringify({done: window.__verify && window.__verify.done, p: window.__progress || ""})');
    const s = JSON.parse(st);
    if (s.p !== last) { last = s.p; console.log(`progress ${s.p} (${Math.round((Date.now() - t0) / 1000)}s)`); }
    if (s.done) break;
    if (Date.now() - t0 > 60 * 60 * 1000) throw new Error('verifier timed out');
    await new Promise((r) => setTimeout(r, 2000));
  }
  const res = await page.eval('window.__verify');
  if (res.error) { console.error(res.error); code = 1; }
  const outPath = opt('--out') || (opt('--audit') ? 'reports/cleanup-audit.json' : 'reports/routes-report.json');
  mkdirSync('reports', { recursive: true });
  writeFileSync(outPath, JSON.stringify(res.report || res, null, 1));
  console.log('wrote ' + outPath);
  for (const l of page.consoleLog) console.log('console: ' + l);
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(code);
