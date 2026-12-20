import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';

const route = (tier) => ({
  tier,
  path: tier === 'easy' ? ['S', 'A', 'T'] : ['S', 'A', 'B', 'T'],
  decoys: [[{ t: 'D0', band: 3 }], [{ t: 'D1', band: 2 }], [{ t: 'D2', band: 3 }]],
});
const median = (xs) => {
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
// Standard normal CDF (Abramowitz-Stegun 7.1.26 via erf).
function phi(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2);
  return 0.5 * (1 + Math.sign(x) * y);
}

for (const tier of ['easy', 'medium']) {
  test(`bot ${tier}: median solve time within 10% of the model, finish rate matches`, () => {
    const rng = E.mulberry32(42);
    const runs = Array.from({ length: 4001 }, () => E.makeBotRun(route(tier), rng));
    const m = median(runs.map((r) => r.latent));
    const model = E.BOT_MODEL[tier];
    assert.ok(Math.abs(m - model.median) / model.median < 0.1, `median ${m} vs ${model.median}`);
    const finished = runs.filter((r) => r.end.k === 'f').length / runs.length;
    const expected = phi(Math.log(E.TIERS[tier].L / model.median) / model.sigma);
    assert.ok(Math.abs(finished - expected) < 0.03, `finish ${finished} vs ${expected}`);
  });
  test(`bot ${tier}: runs are valid recordings`, () => {
    const rng = E.mulberry32(7);
    const best = route(tier).path.length - 1;
    for (let i = 0; i < 500; i++) {
      const r = E.makeBotRun(route(tier), rng);
      const Lds = E.TIERS[tier].L * 10;
      for (let j = 1; j < r.ev.length; j++) assert.ok(r.ev[j][0] > r.ev[j - 1][0], 'strictly increasing times');
      assert.ok(r.end.t <= Lds);
      if (r.end.k === 'f') {
        const clicks = r.ev.length - 1;
        assert.equal((clicks - best) % 2, 0, 'detours are a move plus a Back');
        assert.equal(r.ev[r.ev.length - 1][3], 'T');
        assert.equal(r.ev[r.ev.length - 1][2], 0);
        assert.equal(r.end.t, r.ev[r.ev.length - 1][0]);
      }
      // A Back returns to the page it left from.
      for (let j = 1; j < r.ev.length; j++) if (r.ev[j][1] === 'b') assert.equal(r.ev[j][3], r.ev[j - 2][3]);
    }
  });
}
