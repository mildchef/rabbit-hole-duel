import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStats, validateExport, median } from '../js/stats.js';
import { parseFlags, DEFAULT_FLAGS } from '../js/flags.js';

const mem = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

test('stats export passes the schema check and persists', () => {
  const store = mem();
  const s = createStats(store, { build: 'test', now: () => Date.UTC(2026, 11, 21) });
  s.run({ mode: 'bot', route: 'm-x', tier: 'medium', round: 2, kind: 'finish', t: 712, clicks: 4, score: 4267, oppScore: 3700, path: ['A', 'B', 'C', 'D'] });
  s.timing({ title: 'Pizza', fetchMs: 420, cleanMs: 40, readyMs: 510, cached: false });
  s.timing({ title: 'Naples', fetchMs: 380, cleanMs: 30, readyMs: 450, cached: false });
  s.error({ msg: 'boom', src: 'app.js', line: 3 });
  s.count('rematchTaps');
  s.rateLimited();
  const out = s.export({ flags: { dist2: true } });
  assert.deepEqual(validateExport(out), []);
  assert.equal(out.perf.articleReadyMedianMs, 480);
  assert.equal(out.rateLimited429, 1);
  assert.equal(out.counts.rematchTaps, 1);
  const again = createStats(store);
  assert.equal(again.data.runs.length, 1);
});

test('schema check catches a bad run', () => {
  const s = createStats(mem());
  s.run({ mode: 'bot', route: 'x', kind: 'won', score: 1.5, clicks: 1, t: 1, path: [] });
  const errs = validateExport(s.export());
  assert.ok(errs.includes('run.kind'));
  assert.ok(errs.includes('run.score'));
});

test('median', () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
});

test('flags: defaults and URL overrides', () => {
  const { flags, overrides } = parseFlags('?ff=debug,dist2:off,daily:0,bogus:1');
  assert.equal(flags.debug, true);
  assert.equal(flags.dist2, false);
  assert.equal(flags.daily, false);
  assert.equal(flags.stories, DEFAULT_FLAGS.stories);
  assert.deepEqual(overrides, { debug: true, dist2: false, daily: false });
  assert.equal(parseFlags('').flags.dist2, true);
});
