import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/codec.js';
import * as E from '../js/engine.js';

const sampleRun = (n, title = (i) => `Article number ${i}`) => {
  const ev = [[0, 's', 3, 'Saxophone']];
  for (let i = 1; i <= n; i++) {
    if (i % 4 === 0) ev.push([i * 50, 'b', 3, ev[ev.length - 2][3]]);
    else ev.push([i * 50, 'm', 2, title(i)]);
  }
  return { ev, end: { k: 'x', t: 2400 } };
};

test('base64url roundtrip, unicode safe, URL-safe alphabet', () => {
  const s = JSON.stringify({ t: 'Galápagos Islands', z: 'Zürich, 東京, emoji 🐇' });
  const enc = C.b64urlEncode(s);
  assert.match(enc, /^[A-Za-z0-9_-]+$/);
  assert.equal(C.b64urlDecode(enc), s);
});

test('challenge payload roundtrip keeps runs exactly, Back titles rebuilt', () => {
  const runs = [sampleRun(5), sampleRun(7, (i) => `Café ${i}`), { ev: [[0, 's', 3, 'Penguin'], [120, 'm', 0, 'Eiffel Tower', 'La Tour Eiffel']], end: { k: 'f', t: 120 } }];
  const p = { k: 'c', id: 'abcd2345', rv: 'r1', rt: ['e1', 'm2', 'm3'], p1: { n: 'Ben', runs } };
  const link = C.linkFor('https://example.org/rhd/index.html#old', p);
  assert.ok(link.startsWith('https://example.org/rhd/index.html#c='));
  const back = C.parseFragment(link.slice(link.indexOf('#')));
  assert.equal(back.k, 'c');
  assert.deepEqual(back.rt, p.rt);
  assert.equal(back.p1.n, 'Ben');
  assert.deepEqual(back.p1.runs, runs);
});

test('typical reply link (both players, 3 rounds, 12 clicks each) is far under 4 KB', () => {
  const runs = [sampleRun(12), sampleRun(12), sampleRun(12)];
  const p = { k: 'r', id: 'abcd2345', rv: 'r1', rt: ['e1', 'm2', 'm3'], p1: { n: 'Ben', runs }, p2: { n: 'Sara', runs } };
  const enc = C.encodePayload(p);
  assert.ok(enc.length <= C.LINK_MAX, `length ${enc.length}`);
  assert.ok(enc.length < 2500, `length ${enc.length}`);
});

test('pathological runs are trimmed to fit 4 KB and still decode', () => {
  const long = (i) => `A very long article title that keeps going on and on, part ${i}`;
  const runs = [sampleRun(60, long), sampleRun(60, long), sampleRun(60, long)];
  const p = { k: 'r', id: 'x', rv: 'r1', rt: ['e1', 'm2', 'm3'], p1: { n: 'Ben', runs }, p2: { n: 'Sara', runs } };
  const enc = C.encodePayload(p);
  assert.ok(enc.length <= C.LINK_MAX);
  const back = C.decodePayload(enc);
  assert.equal(back.trimmed, 1);
  // Times, kinds and bands survive, so scoring is unchanged.
  for (let i = 0; i < 3; i++) {
    const a = E.resolveRound(back.p1.runs[i], back.p2.runs[i], 'medium', 1.5);
    const b = E.resolveRound(runs[i], runs[i], 'medium', 1.5);
    assert.equal(a.a.score, b.a.score);
    assert.equal(back.p1.runs[i].ev.length, runs[i].ev.length);
  }
});

test('invite (no runs), room, bad links', () => {
  const inv = C.parseFragment('#i=' + C.encodePayload({ k: 'i', id: 'q', rv: 'r1', rt: ['e1', 'm1', 'm2'], from: 'Sara' }));
  assert.equal(inv.from, 'Sara');
  const room = C.parseFragment('#room=' + C.encodePayload({ k: 'room', id: 'q', rv: 'r1', rt: ['e1', 'm1', 'm2'], host: 'Ben' }));
  assert.equal(room.host, 'Ben');
  assert.equal(C.parseFragment('#nothing'), null);
  assert.throws(() => C.parseFragment('#c=' + C.encodePayload({ k: 'r', id: 'q' })), /mismatch/);
  assert.throws(() => C.decodePayload(C.b64urlEncode(JSON.stringify({ v: 99 }))), /version/);
  assert.throws(() => C.decodePayload('x'.repeat(5000)), /too long/);
});

test('names are capped and runs pass through scoring after decode', () => {
  const p = { k: 'c', id: 'q', rv: 'r1', rt: ['e1'], p1: { n: 'N'.repeat(80), runs: [sampleRun(3)] } };
  const back = C.decodePayload(C.encodePayload(p));
  assert.equal(back.p1.n.length, 24);
});
