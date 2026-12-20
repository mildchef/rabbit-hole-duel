import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../js/engine.js';

const V = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url)));

test('round table matches plan: tiers, limits, multipliers', () => {
  for (const r of V.round_table) {
    assert.equal(E.TIERS[r.tier].best, r.best);
    assert.equal(E.TIERS[r.tier].L, r.L);
    assert.equal(E.MATCH_ROUNDS[r.round - 1].tier, r.tier);
    assert.equal(E.MATCH_ROUNDS[r.round - 1].mult, r.mult);
  }
  assert.equal(E.HP_START, 6000);
  assert.equal(E.CLOSING_S, 60);
  assert.equal(E.LOAD_PAUSE_CAP_S, 5);
});

test('medium example scores (finished)', () => {
  const m = V.medium_example_scores;
  for (const r of m.finished) assert.equal(E.finishScore(r.clicks, m.best, r.t, m.L), r.score, JSON.stringify(r));
});

test('near-miss and give-up scores', () => {
  const m = V.medium_example_scores;
  for (const r of m.not_finished) {
    assert.equal(E.scoreOutcome({ kind: 'timeout', t: 2400, clicks: 5, band: r.band }, 3, 240).score, r.score);
    assert.equal(E.scoreOutcome({ kind: 'cut', t: 1500, clicks: 5, band: r.band }, 3, 240).score, r.score);
  }
  assert.equal(E.scoreOutcome({ kind: 'giveup', t: 300, clicks: 1, band: 1 }, 3, 240).score, m.gave_up);
  // Cut line step 2: with the 2-away band off, 2 away scores 0.
  assert.equal(E.nearMissScore(2, false), 0);
});

test('score parts: click part clamps, time part floors at 0, top score 5000', () => {
  assert.equal(E.clickPart(2, 3), 1000);
  assert.equal(E.clickPart(20, 3), 0);
  assert.equal(E.timePart(300, 240), 0);
  assert.equal(E.finishScore(2, 2, 0, 180), 5000);
  // One extra click costs 150 = 13.5s on Easy, 18s on Medium.
  assert.equal(E.finishScore(2, 2, 0, 180) - E.finishScore(3, 2, 0, 180), 150);
  assert.equal(E.timePart(0, 180) - E.timePart(13.5, 180), 150);
  assert.equal(E.timePart(0, 240) - E.timePart(18, 240), 150);
});

test('round 1 can never KO (max gap 5000 < 6000)', () => {
  const d = E.damage(5000, 0, 1);
  assert.ok(E.HP_START - d.amount > 0);
});

test('damage: lower scorer loses round(|gap| x mult); equal deals none', () => {
  assert.deepEqual(E.damage(3617, 3850, 1.5), { loser: 'a', amount: 350 });
  assert.deepEqual(E.damage(2733, 4500, 1.5), { loser: 'a', amount: 2651 });
  assert.deepEqual(E.damage(4000, 4000, 2), { loser: null, amount: 0 });
  // Any finish beats any non-finish: lowest finish is 2000 > best near miss 1500.
  assert.ok(E.finishScore(30, 3, 239, 240) > E.nearMissScore(1));
});

for (const m of V.matches) {
  test(`hand-checked match: ${m.name}`, () => {
    const rounds = m.scores.map(([sa, sb], i) => ({ sa, sb, mult: E.MATCH_ROUNDS[i].mult, ta: 1000, tb: 1000 }));
    const res = E.computeMatch(rounds);
    assert.equal(res.rounds.length, m.hp.length);
    res.rounds.forEach((r, i) => assert.deepEqual([r.hpA, r.hpB], m.hp[i], `round ${i + 1}`));
    assert.equal(res.winner, m.winner);
    assert.equal(res.by, m.by);
    if (m.koRound) assert.equal(res.ko.round, m.koRound);
    if (m.margin) assert.equal(Math.abs(res.hpA - res.hpB), m.margin);
    if (m.behindBeforeR3) assert.equal(res.rounds[1].hpA - res.rounds[1].hpB, m.behindBeforeR3);
  });
}

test('KO ends the match at once (round 3 not played after a round 2 KO)', () => {
  const res = E.computeMatch([
    { sa: 4667, sb: 3550, mult: 1 },
    { sa: 4500, sb: 0, mult: 1.5 },
    { sa: 0, sb: 5000, mult: 2 },
  ]);
  assert.equal(res.rounds.length, 2);
  assert.equal(res.winner, 'a');
});

test('ties: equal HP after round 3 goes to lower total time, then draw', () => {
  const base = [
    { sa: 4000, sb: 4000, mult: 1 },
    { sa: 3000, sb: 3000, mult: 1.5 },
    { sa: 2000, sb: 2000, mult: 2 },
  ];
  const t1 = E.computeMatch(base.map((r, i) => ({ ...r, ta: 900, tb: i === 2 ? 950 : 900 })));
  assert.equal(t1.hpA, t1.hpB);
  assert.equal(t1.winner, 'a');
  assert.equal(t1.by, 'time');
  const t2 = E.computeMatch(base.map((r) => ({ ...r, ta: 900, tb: 900 })));
  assert.equal(t2.winner, 'draw');
  const t3 = E.computeMatch(base.map((r) => ({ ...r, ta: 1200, tb: 600 })));
  assert.equal(t3.winner, 'b');
});

// ---- runs, bands, closing clock ----
const run = (moves, end) => ({ ev: [[0, 's', 3, 'Start'], ...moves], end });

test('outcome from a run: finished, clicks counted including Back', () => {
  const r = run([[100, 'm', 2, 'A'], [200, 'b', 3, 'Start'], [300, 'm', 2, 'A'], [500, 'm', 1, 'B'], [700, 'm', 0, 'T']], { k: 'f', t: 700 });
  const o = E.outcomeOf(r, 2400);
  assert.equal(o.kind, 'finish');
  assert.equal(o.clicks, 5);
  assert.equal(E.scoreOutcome(o, 3, 240).score, E.finishScore(5, 3, 70, 240));
});

test('closing clock: opponent finish gives min(remaining, 60s)', () => {
  const a = run([[300, 'm', 2, 'A'], [600, 'm', 1, 'B'], [1000, 'm', 0, 'T']], { k: 'f', t: 1000 });
  const b = run([[400, 'm', 2, 'X'], [1500, 'm', 1, 'Y'], [2000, 'm', 0, 'T']], { k: 'f', t: 2000 });
  const { da, db } = E.deadlines(a, b, 2400);
  assert.equal(da, 2400);
  assert.equal(db, 1600);
  const res = E.resolveRound(a, b, 'medium', 1.5);
  assert.equal(res.a.kind, 'finish');
  assert.equal(res.b.kind, 'cut');
  assert.equal(res.b.band, 1); // at 160s B was on Y, 1 link away
  assert.equal(res.b.score, 1500);
  // Late finish: remaining time is less than 60s, so the limit stays L.
  const late = run([[2300, 'm', 0, 'T']], { k: 'f', t: 2300 });
  assert.equal(E.deadlines(late, b, 2400).db, 2400);
});

test('closing clock applies both ways (first player recording is cut by second finish)', () => {
  // The recorded first player (A) took 200s; the second player (B) finished at 90s.
  const a = run([[500, 'm', 2, 'A'], [1400, 'm', 3, 'Q'], [2000, 'm', 0, 'T']], { k: 'f', t: 2000 });
  const b = run([[300, 'm', 2, 'X'], [900, 'm', 0, 'T']], { k: 'f', t: 900 });
  const res = E.resolveRound(a, b, 'medium', 2);
  assert.equal(res.a.kind, 'cut');
  assert.equal(res.a.t, 1500);
  assert.equal(res.a.band, 3); // at 150s A was on Q, farther away
  assert.equal(res.a.score, 0);
  assert.equal(res.dmg.loser, 'a');
});

test('both finish within 60s of each other: both scored as finished', () => {
  const a = run([[1000, 'm', 0, 'T']], { k: 'f', t: 1000 });
  const b = run([[1500, 'm', 0, 'T']], { k: 'f', t: 1500 });
  const res = E.resolveRound(a, b, 'easy', 1);
  assert.equal(res.a.kind, 'finish');
  assert.equal(res.b.kind, 'finish');
});

test('timeout scores the band at L; give up is 0 and starts no closing clock', () => {
  const a = run([[500, 'm', 2, 'A'], [1700, 'm', 1, 'B']], { k: 'x', t: 1800 });
  const b = run([[100, 'm', 3, 'X']], { k: 'g', t: 200 });
  const { da } = E.deadlines(a, b, 1800);
  assert.equal(da, 1800);
  const res = E.resolveRound(a, b, 'easy', 1);
  assert.equal(res.a.kind, 'timeout');
  assert.equal(res.a.score, 1500);
  assert.equal(res.b.kind, 'giveup');
  assert.equal(res.b.score, 0);
});

test('opponent view hides path, shows clicks, status and one-away', () => {
  const g = run([[300, 'm', 2, 'A'], [600, 'm', 1, 'B'], [900, 'm', 0, 'T']], { k: 'f', t: 900 });
  assert.deepEqual(E.opponentView(g, 299), { clicks: 0, oneAway: false, status: 'reading', endT: 900 });
  assert.equal(E.opponentView(g, 650).oneAway, true);
  assert.equal(E.opponentView(g, 650).clicks, 2);
  const v = E.opponentView(g, 905);
  assert.equal(v.status, 'finished');
  assert.equal(v.oneAway, false);
  assert.ok(!('title' in v));
});

// ---- daily ----
test('daily: deterministic, every route once per cycle, numbered from the epoch', () => {
  const ids = Array.from({ length: 18 }, (_, i) => (i < 6 ? 'e' : 'm') + i);
  assert.equal(E.dailyNumber(E.DAILY_EPOCH), 1);
  assert.equal(E.dailyNumber('2026-12-31'), 13);
  assert.equal(E.dailyRouteId('2027-01-05', ids), E.dailyRouteId('2027-01-05', ids.slice().reverse()));
  const seen = new Set();
  for (let i = 0; i < 18; i++) {
    const d = new Date(Date.UTC(2026, 11, 19 + i));
    seen.add(E.dailyRouteId(d.toISOString().slice(0, 10), ids));
  }
  assert.equal(seen.size, 18);
  // Before the epoch still works (negative day index).
  assert.ok(ids.includes(E.dailyRouteId('2026-12-01', ids)));
  assert.equal(E.localDateStr(new Date(2027, 0, 2, 23, 59)), '2027-01-02');
});

// Daily #1 to #18 as shipped with the first 18 routes (computed before routes were added).
const FIRST_DAILIES = ['m-lego-everest', 'm-sax-fuji', 'e-basketball', 'm-banana-bigben', 'm-origami-niagara', 'e-chocolate', 'e-titanic', 'm-icecream-platypus', 'e-kangaroo', 'm-volcano-hamlet', 'm-owl-rubik', 'e-telescope', 'm-coffee-stonehenge', 'm-chess-reef', 'm-tea-machu', 'm-piano-flytrap', 'e-honey', 'm-skate-sistine'];
test('daily eras: adding routes changes no daily of the first 18-route cycle', () => {
  const data = JSON.parse(readFileSync(new URL('../data/routes.json', import.meta.url)));
  const ids = data.routes.map((r) => r.id);
  const day = (i) => new Date(Date.UTC(2026, 11, 19 + i)).toISOString().slice(0, 10);
  assert.equal(data.daily[0].from, E.DAILY_EPOCH);
  assert.equal(data.daily[0].seed, 'rhd-daily-v1');
  // The legacy schedule (no eras, the 18 original ids) is the fixture above.
  FIRST_DAILIES.forEach((id, i) => assert.equal(E.dailyRouteId(day(i), data.daily[0].ids), id));
  FIRST_DAILIES.forEach((id, i) => assert.equal(E.dailyRouteId(day(i), ids, data.daily), id, day(i)));
  // Before the epoch, the first era still applies, as it did before.
  assert.equal(E.dailyRouteId('2026-12-01', ids, data.daily), E.dailyRouteId('2026-12-01', data.daily[0].ids));
  // Every era id is a route; the first cycle of every era shows each of its routes once.
  for (const e of data.daily) for (const id of e.ids) assert.ok(ids.includes(id), id);
  let start = 0;
  for (let k = 0; k < data.daily.length; k++) {
    const e = data.daily[k];
    const first = Math.round((Date.parse(e.from) - Date.parse(E.DAILY_EPOCH)) / 86400000);
    if (k > 0) assert.equal(first, start, 'eras are back to back');
    const got = new Set();
    for (let i = 0; i < e.ids.length; i++) got.add(E.dailyRouteId(day(first + i), ids, data.daily));
    assert.equal(got.size, e.ids.length, e.from);
    start = first + e.ids.length;
  }
  // The first 18 + new-route days never repeat a route.
  const seen = new Set();
  for (let i = 0; i < ids.length; i++) seen.add(E.dailyRouteId(day(i), ids, data.daily));
  assert.equal(seen.size, ids.length);
});

test('daily streak: consecutive days add, a gap resets, same day is unchanged', () => {
  let s = E.updateStreak(null, '2026-12-21');
  assert.equal(s.streak, 1);
  s = E.updateStreak(s, '2026-12-22');
  assert.equal(s.streak, 2);
  assert.equal(E.updateStreak(s, '2026-12-22').streak, 2);
  s = E.updateStreak(s, '2026-12-25');
  assert.equal(s.streak, 1);
  assert.equal(s.best, 2);
  // Across a month boundary.
  assert.equal(E.updateStreak({ last: '2026-12-31', streak: 4, best: 4 }, '2027-01-01').streak, 5);
});

test('route picking: E, M, M and unseen first', () => {
  const routes = [
    { id: 'e1', tier: 'easy' }, { id: 'e2', tier: 'easy' },
    { id: 'm1', tier: 'medium' }, { id: 'm2', tier: 'medium' }, { id: 'm3', tier: 'medium' },
  ];
  const ids = E.pickMatchRoutes(routes, { e1: 5, m1: 3, m2: 9 }, E.mulberry32(1));
  assert.deepEqual(ids.slice(0, 2), ['e2', 'm3']);
  assert.equal(ids[2], 'm1');
});
