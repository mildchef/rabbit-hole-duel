import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSentences, sentenceAround, firstSentence } from '../js/story.js';

test('sentence split keeps abbreviations and initials together', () => {
  const t = 'Dr. Smith moved to St. Louis in 1904. He met J. R. R. Tolkien, c. 1930, in the U.S. Army camp. "Wow!" Then he left.';
  assert.deepEqual(splitSentences(t), ['Dr. Smith moved to St. Louis in 1904.', 'He met J. R. R. Tolkien, c. 1930, in the U.S. Army camp.', '"Wow!"', 'Then he left.']);
});

test('sentenceAround finds the sentence holding the link and marks it', () => {
  const t = 'Pizza is a dish. It comes from Naples in Italy. Many people like it.';
  const off = t.indexOf('Naples');
  const r = sentenceAround(t, off, 'Naples'.length);
  assert.equal(r.s, 'It comes from Naples in Italy.');
  assert.equal(r.s.slice(r.a, r.b), 'Naples');
});

test('long sentences are windowed around the link', () => {
  const t = 'Word '.repeat(200) + 'Target link' + ' more'.repeat(200) + '.';
  const r = sentenceAround(t, t.indexOf('Target link'), 11, 120);
  assert.ok(r.s.length <= 125, String(r.s.length));
  assert.equal(r.s.slice(r.a, r.b), 'Target link');
});

test('first sentence strips citation marks', () => {
  assert.equal(firstSentence('Mount Fuji[1] is the highest mountain in Japan.[2] It is a volcano.'), 'Mount Fuji is the highest mountain in Japan.');
});
