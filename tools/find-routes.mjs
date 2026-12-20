// Route candidate finder on RAW links (approximate, Node only). It proposes
// path options; only verify.html (cleaned links) can prove a route.
// Usage: node tools/find-routes.mjs pairs.json out.json
// pairs.json: [{ id, tier, theme, start, target, alsoMedium? }]
// alsoMedium: for an Easy pair with no raw overlap, search Medium paths instead.
import { readFileSync, writeFileSync } from 'node:fs';
import { createWiki, API_USER_AGENT } from '../js/wiki.js';

const [, , inPath, outPath] = process.argv;
const pairs = JSON.parse(readFileSync(inPath, 'utf8'));
// Sequential and spaced: well under 150 requests a minute.
const wiki = createWiki({ concurrency: 1, minIntervalMs: 450, headers: { 'Api-User-Agent': API_USER_AGENT, 'User-Agent': API_USER_AGENT + ' route-finder' } });

async function leadLinks(title) {
  const j = await wiki.api({ action: 'parse', page: title, prop: 'links', section: '0', redirects: '1' });
  return (j.parse.links || []).filter((l) => l.ns === 0 && l.exists).map((l) => l.title);
}

const results = [];
const outCache = new Map();
const out = async (t) => {
  if (!outCache.has(t)) outCache.set(t, await wiki.outLinks(t));
  return outCache.get(t);
};
for (const p of pairs) {
  const t0 = Date.now();
  const r0 = wiki.stats.requests;
  const res = { ...p };
  try {
    const S = await out(p.start);
    const bl = await wiki.backlinks(p.target, { cap: 25000 });
    const B = bl.titles;
    res.incoming = B.size;
    res.incomingComplete = bl.complete;
    res.rawD1 = S.has(p.target);
    const overlap = [...S].filter((x) => B.has(x));
    res.rawOverlap = overlap.length;
    const lead = new Set(await leadLinks(p.start));
    const T = await out(p.target);
    const tLead = new Set(await leadLinks(p.target));
    // Easy evidence (one middle page) is free; it is kept for every pair, so a
    // Medium pair that turns out to be 2 apart can be re-specified as Easy.
    const rank = (a) => (lead.has(a) ? 2 : 0) + (T.has(a) ? 1 : 0);
    const easyPaths = overlap.slice().sort((a, b) => rank(b) - rank(a)).slice(0, 8).map((a) => [a]);
    if (p.tier !== 'easy') res.easyPaths = easyPaths;
    if (p.tier === 'easy' && (overlap.length || !p.alsoMedium)) {
      res.paths = easyPaths;
    } else if (overlap.length <= 60) {
      // An Easy pair with no raw overlap is at least 3 apart: search Medium paths for it.
      if (p.tier === 'easy') res.noEasyOverlap = true;
      // Which start links (A) link to pages that link to the target (B)?
      // prop=links with pltitles checks 50 A x 50 B per request.
      let Bs = [...B].filter((b) => T.has(b) && b !== p.start);
      Bs.sort((x, y) => (tLead.has(y) ? 1 : 0) - (tLead.has(x) ? 1 : 0));
      Bs = Bs.slice(0, 100);
      const As = [...S].filter((a) => !/^\d+$/.test(a));
      const pairsFound = [];
      for (let i = 0; i < As.length; i += 50) {
        for (let k = 0; k < Bs.length; k += 50) {
          let cont = {};
          for (let g = 0; g < 10; g++) {
            const j = await wiki.api({ action: 'query', titles: As.slice(i, i + 50).join('|'), prop: 'links', pltitles: Bs.slice(k, k + 50).join('|'), pllimit: 'max', ...cont });
            for (const pg of (j.query && j.query.pages) || []) for (const l of pg.links || []) pairsFound.push([pg.title, l.title]);
            if (!j.continue) break;
            cont = j.continue;
          }
        }
      }
      const score = ([a, b]) => (lead.has(a) ? 2 : 0) + (tLead.has(b) ? 2 : 0);
      pairsFound.sort((x, y) => score(y) - score(x));
      const usedA = new Map();
      const opts = [];
      for (const pr of pairsFound) {
        const n = usedA.get(pr[0]) || 0;
        if (n >= 2) continue;
        usedA.set(pr[0], n + 1);
        opts.push(pr);
        if (opts.length >= 10) break;
      }
      res.pairsFound = pairsFound.length;
      res.paths = opts;
    } else res.paths = [];
  } catch (e) {
    res.error = String(e && e.message);
  }
  res.requests = wiki.stats.requests - r0;
  res.seconds = Math.round((Date.now() - t0) / 1000);
  results.push(res);
  console.log(`${p.id} ${p.start} > ${p.target}: incoming ${res.incoming}, rawD1 ${res.rawD1}, overlap ${res.rawOverlap}, paths ${res.paths ? res.paths.length : 0} (${res.requests} req, ${res.seconds}s)${res.error ? ' ERROR ' + res.error : ''}`);
  writeFileSync(outPath, JSON.stringify(results, null, 1));
}
console.log('total requests', wiki.stats.requests, 'rate limited', wiki.stats.rateLimited);
