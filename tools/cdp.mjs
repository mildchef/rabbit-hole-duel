// Minimal Chrome DevTools Protocol driver. No dependencies: Node's built-in
// WebSocket talks to the chrome-headless-shell already installed on the VM.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

const CORS = [
  { name: 'Access-Control-Allow-Origin', value: '*' },
  { name: 'Access-Control-Allow-Headers', value: 'api-user-agent' },
  { name: 'Access-Control-Allow-Methods', value: 'GET, POST, HEAD' },
];
async function relay(send, p) {
  const { requestId, request } = p;
  if (!request.url.startsWith(RELAY_PREFIX)) return send('Fetch.continueRequest', { requestId }).catch(() => {});
  if (request.method === 'OPTIONS') {
    return send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: CORS }).catch(() => {});
  }
  relayStats.requests++;
  try {
    const h = request.headers || {};
    const aua = h['Api-User-Agent'] || h['api-user-agent'] || 'RabbitHoleDuel/0.1 (muse@cpudepot.org)';
    const res = await fetch(request.url, { headers: { 'Api-User-Agent': aua, 'User-Agent': aua + ' headless-test-relay' } });
    const body = Buffer.from(await res.arrayBuffer());
    relayStats.bytes += body.length;
    const headers = [...CORS, { name: 'Content-Type', value: res.headers.get('content-type') || 'application/json' }];
    const ra = res.headers.get('retry-after');
    if (ra) headers.push({ name: 'Retry-After', value: ra });
    await send('Fetch.fulfillRequest', { requestId, responseCode: res.status, responseHeaders: headers, body: body.toString('base64') });
  } catch (e) {
    relayStats.failures++;
    await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
  }
}

const CANDIDATES = [
  process.env.CHROME_BIN,
  join(homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'),
  '/opt/meta-chromium/chrome',
].filter(Boolean);

export function findChrome() {
  return CANDIDATES.find((p) => existsSync(p));
}

// Network note: on this VM the egress proxy refuses Chrome's own connections
// (CONNECT answered with 403) while Node is allowed. So Chrome gets no internet
// access at all. Pages are served from localhost, and requests to the Wikipedia
// API (and only that URL prefix) are answered by this harness: Node fetches the
// same URL with the same Api-User-Agent header and hands the response to the page
// through the DevTools Fetch domain. Timings measured this way include the relay.
export const RELAY_PREFIX = 'https://en.wikipedia.org/w/api.php';
export const relayStats = { requests: 0, failures: 0, bytes: 0 };

export async function launch({ bin = findChrome() } = {}) {
  if (!bin) throw new Error('No headless Chrome found');
  const profile = mkdtempSync(join(tmpdir(), 'rhd-chrome-'));
  const child = spawn(
    bin,
    ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-sandbox', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const to = setTimeout(() => reject(new Error('Chrome did not start: ' + buf.slice(-400))), 15000);
    child.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) {
        clearTimeout(to);
        resolve(m[1]);
      }
    });
    child.on('exit', (c) => reject(new Error('Chrome exited ' + c + ' ' + buf.slice(-400))));
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => {
    ws.onopen = r;
    ws.onerror = j;
  });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
    });
  const browser = {
    pid: child.pid,
    send,
    on: (fn) => listeners.push(fn),
    async close() {
      try {
        ws.close();
      } catch (e) {}
      // Stop exactly this Chrome process by its PID.
      try {
        process.kill(child.pid, 'SIGTERM');
      } catch (e) {}
      await new Promise((r) => setTimeout(r, 300));
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch (e) {}
    },
  };
  return browser;
}

// Opens a page with an iPhone-sized viewport (CSS pixels), touch on.
export async function newPage(browser, { width = 390, height = 844, dpr = 3, mobile = true } = {}) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.send(m, p, sessionId);
  const consoleLog = [];
  browser.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.consoleAPICalled') consoleLog.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    if (msg.method === 'Runtime.exceptionThrown') consoleLog.push('EXCEPTION ' + JSON.stringify(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
  });
  await s('Runtime.enable');
  await s('Page.enable');
  browser.on((msg) => {
    if (msg.sessionId !== sessionId || msg.method !== 'Fetch.requestPaused') return;
    relay(s, msg.params);
  });
  await s('Fetch.enable', { patterns: [{ urlPattern: RELAY_PREFIX + '*', requestStage: 'Request' }] });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
  if (mobile) {
    await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await s('Emulation.setUserAgentOverride', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1 RHDHeadless',
    });
  }
  const page = {
    consoleLog,
    send: s,
    async goto(url) {
      await s('Page.navigate', { url });
      await page.waitFor('document.readyState === "complete"', 20000);
    },
    async eval(expr, { awaitPromise = true } = {}) {
      const r = await s('Runtime.evaluate', { expression: expr, awaitPromise, returnByValue: true });
      if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    },
    async waitFor(expr, timeout = 15000, every = 100) {
      const t0 = Date.now();
      for (;;) {
        let v = false;
        try {
          v = await page.eval(`!!(${expr})`, { awaitPromise: false });
        } catch (e) {}
        if (v) return true;
        if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for: ' + expr);
        await new Promise((r) => setTimeout(r, every));
      }
    },
    async tap(selector) {
      const box = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({block:'center'}); const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2}; })()`);
      if (!box) throw new Error('No element for tap: ' + selector);
      await new Promise((r) => setTimeout(r, 120));
      // First line box: a link that wraps has an empty gap at its bounding-box center.
      const b2 = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const r = el.getClientRects()[0] || el.getBoundingClientRect(); return {x: r.left + Math.min(r.width/2, 20), y: r.top + r.height/2}; })()`);
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b2.x, y: b2.y }] });
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return b2;
    },
    async screenshot(path) {
      const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      writeFileSync(path, Buffer.from(r.data, 'base64'));
    },
  };
  return page;
}
