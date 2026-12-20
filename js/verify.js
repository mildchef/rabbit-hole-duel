// Route verifier (plan section 6, D9, D10). Runs in a browser so it uses the
// same cleanup function as the reader. Tool mode is sequential and rate limited.
import { cleanArticle } from './cleanup.js';
import { createWiki, normTitle } from './wiki.js';
import { sentenceForLink } from './story.js';

const params = new URLSearchParams(location.search);
const wiki = createWiki({ concurrency: 1, minIntervalMs: 450 });
const out = document.getElementById('out');
const log = (msg) => {
  const line = document.createElement('div');
  line.textContent = msg;
  out.appendChild(line);
};

// Countries are rejected as targets (plan section 4).
const COUNTRIES = new Set(
  ('Afghanistan|Albania|Algeria|Andorra|Angola|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahrain|Bangladesh|Barbados|Belarus|Belgium|Belize|Benin|Bhutan|Bolivia|Bosnia and Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Burkina Faso|Burundi|Cambodia|Cameroon|Canada|Cape Verde|Chad|Chile|China|Colombia|Comoros|Costa Rica|Croatia|Cuba|Cyprus|Czech Republic|Denmark|Djibouti|Dominica|Dominican Republic|East Timor|Ecuador|Egypt|El Salvador|Equatorial Guinea|Eritrea|Estonia|Eswatini|Ethiopia|Fiji|Finland|France|Gabon|Georgia (country)|Germany|Ghana|Greece|Grenada|Guatemala|Guinea|Guinea-Bissau|Guyana|Haiti|Honduras|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Republic of Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kiribati|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Liechtenstein|Lithuania|Luxembourg|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Mauritania|Mauritius|Mexico|Moldova|Monaco|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nauru|Nepal|Netherlands|New Zealand|Nicaragua|Niger|Nigeria|North Korea|North Macedonia|Norway|Oman|Pakistan|Palau|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|Rwanda|Samoa|San Marino|Saudi Arabia|Senegal|Serbia|Seychelles|Sierra Leone|Singapore|Slovakia|Slovenia|Somalia|South Africa|South Korea|South Sudan|Spain|Sri Lanka|Sudan|Suriname|Sweden|Switzerland|Syria|Taiwan|Tajikistan|Tanzania|Thailand|Togo|Tonga|Trinidad and Tobago|Tunisia|Turkey|Turkmenistan|Tuvalu|Uganda|Ukraine|United Arab Emirates|United Kingdom|United States|Uruguay|Uzbekistan|Vanuatu|Vatican City|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe|England|Scotland|Wales|Northern Ireland|Palestine|Kosovo').split('|')
);

const cleanCache = new Map();
function cleaned(title) {
  const key = normTitle(title);
  if (cleanCache.has(key)) return cleanCache.get(key);
  const p = wiki.parse(key).then((page) => ({
    title: page.title,
    redirectedFrom: page.redirectedFrom,
    c: cleanArticle(page.html, { title: page.title, doc: document, audit: true }),
  }));
  cleanCache.set(key, p);
  p.catch(() => cleanCache.delete(key));
  return p;
}

const BLOCK_PREF = ['P', 'LI', 'DD', 'TD', 'TH'];
function blockRank(a) {
  const b = a.closest('p, li, dd, td, th');
  const i = b ? BLOCK_PREF.indexOf(b.tagName) : -1;
  return i < 0 ? 9 : i;
}
function findLink(page, titles) {
  const els = Array.from(page.c.root.querySelectorAll('a[data-t]')).filter((a) => titles.has(a.getAttribute('data-t')));
  els.sort((x, y) => blockRank(x) - blockRank(y));
  return els[0] || null;
}
async function linksToTarget(page, targetSet, target) {
  for (const t of page.c.links) if (targetSet.has(t)) return t;
  const red = Array.from(page.c.redirectLinks);
  if (red.length) {
    const m = await wiki.resolve(red);
    for (const [from, to] of m) if (to === target) return from;
  }
  return null;
}

function isYear(t) {
  return /^(\d{1,4})( (BC|AD|BCE|CE))?$/.test(t);
}

async function verifyRoute(spec) {
  const t0 = Date.now();
  const req0 = wiki.stats.requests;
  const R = { id: spec.id, tier: spec.tier, theme: spec.theme, start: spec.start, target: spec.target, status: 'fail', reasons: [], checks: {} };
  const best = spec.tier === 'easy' ? 2 : 3;
  try {
    const [si, ti] = await wiki.pageInfo([spec.start, spec.target]);
    R.checks.startInfo = si;
    R.checks.targetInfo = ti;
    for (const [w, inf] of [['start', si], ['target', ti]]) {
      if (inf.missing) R.reasons.push(`${w} missing`);
      if (inf.redirected) R.reasons.push(`${w} is a redirect to ${inf.title}`);
      if (inf.disambiguation) R.reasons.push(`${w} is a disambiguation page`);
      if (/^List of/i.test(inf.title)) R.reasons.push(`${w} is a list`);
      if (isYear(inf.title)) R.reasons.push(`${w} is a year`);
    }
    if (COUNTRIES.has(ti.title)) R.reasons.push('target is a country');
    if (R.reasons.length) return finish();

    const redirects = await wiki.redirectsTo(spec.target);
    const targetSet = new Set([spec.target, ...redirects]);
    R.checks.targetRedirects = redirects.length;

    const S = await cleaned(spec.start);
    const T = await cleaned(spec.target);
    R.checks.startTextChars = S.c.textLength;
    R.checks.targetTextChars = T.c.textLength;
    R.checks.startTappableLinks = S.c.linkCount;
    if (S.c.textLength < 3000) R.reasons.push('start under 3,000 characters');
    if (T.c.textLength < 3000) R.reasons.push('target under 3,000 characters');
    if (S.c.audit.leaked || T.c.audit.leaked) R.reasons.push('cleanup audit: tappable link inside an excluded container');

    // Distance 1 on cleaned links, with every start link resolved through redirects.
    const startLinks = Array.from(S.c.links);
    const resolved = await wiki.resolve(startLinks);
    const d1 = startLinks.filter((t) => targetSet.has(t) || resolved.get(t) === spec.target);
    R.checks.distance1 = d1;
    if (d1.length) R.reasons.push(`target is 1 link from start (${d1[0]})`);

    if (best === 3) {
      const base = spec.target.replace(/\s*\(.*\)$/, '').toLowerCase();
      if (S.c.leadText.toLowerCase().includes(base)) R.reasons.push(`target title "${base}" appears in the start lead`);
    }

    // Raw incoming links of the target (also the distance-2 set the game uses).
    const bl = await wiki.backlinks(spec.target);
    R.checks.incomingRaw = bl.titles.size;
    R.checks.incomingComplete = bl.complete;
    if (!bl.complete) R.reasons.push('incoming link set incomplete, cannot prove');

    // Verified path on cleaned links (first option that works).
    let chosen = null;
    const tried = [];
    for (const opt of spec.paths || []) {
      if (opt.length !== best - 1) {
        tried.push({ path: opt, error: `needs ${best - 1} middle pages` });
        continue;
      }
      const pages = [spec.start, ...opt, spec.target];
      const steps = [];
      let ok = true;
      for (let i = 0; i < pages.length - 1; i++) {
        const from = await cleaned(pages[i]);
        if (from.title !== pages[i]) {
          ok = false;
          steps.push({ from: pages[i], error: `redirects to ${from.title}` });
          break;
        }
        const next = pages[i + 1];
        const isLast = i === pages.length - 2;
        let el = findLink(from, isLast ? targetSet : new Set([next]));
        if (!el && from.c.redirectLinks.size) {
          const m = await wiki.resolve(Array.from(from.c.redirectLinks));
          const via = new Set(Array.from(m).filter(([, to]) => to === next).map(([f]) => f));
          if (via.size) el = findLink(from, via);
        }
        if (!el) {
          ok = false;
          steps.push({ from: pages[i], to: next, error: 'no tappable link' });
          break;
        }
        steps.push({ from: pages[i], to: next, link: el.getAttribute('data-t'), s: sentenceForLink(el) });
      }
      tried.push({ path: opt, ok, steps });
      if (ok) {
        chosen = { pages, steps };
        break;
      }
    }
    R.checks.pathsTried = tried.map((t) => ({ path: t.path, ok: !!t.ok, error: t.error || (t.steps && t.steps.find((s) => s.error)?.error) }));
    if (!chosen) R.reasons.push('no listed path verified on cleaned links');

    // Raw 2-hop check for a shorter path (Medium only), re-checked on cleaned links.
    const negatives = [];
    if (best === 3 && bl.complete && !d1.length) {
      const cands = Array.from(new Set(startLinks.map((t) => resolved.get(t)).filter((x) => x && x !== spec.start && bl.titles.has(x))));
      R.checks.rawTwoHopCandidates = cands.length;
      const shortcuts = [];
      for (const x of cands) {
        const X = await cleaned(x);
        const hit = await linksToTarget(X, targetSet, spec.target);
        if (hit) shortcuts.push({ via: x, link: hit });
        else negatives.push(x);
      }
      R.checks.cleanedShortcuts = shortcuts;
      if (shortcuts.length) R.reasons.push(`shorter path: ${spec.start} > ${shortcuts[0].via} > ${spec.target}`);
    }

    // Decoys for the Bot: links off the best path whose page does not link to the target.
    const incoming = new Set(bl.titles);
    for (const n of negatives) incoming.delete(n);
    const decoys = [];
    if (chosen && !R.reasons.length) {
      const onPath = new Set(chosen.pages);
      for (let i = 0; i < best; i++) {
        const from = await cleaned(chosen.pages[i]);
        const pool = Array.from(from.c.root.querySelectorAll('p a[data-t]:not([data-r])')).filter((a) => {
          const t = a.getAttribute('data-t');
          return !onPath.has(t) && !targetSet.has(t) && !bl.titles.has(t) && !isYear(t);
        });
        const picks = [];
        const seen = new Set();
        for (const a of pool) {
          const t = a.getAttribute('data-t');
          if (seen.has(t)) continue;
          seen.add(t);
          picks.push(a);
          if (picks.length >= 2) break;
        }
        const list = [];
        for (const a of picks) {
          const t = a.getAttribute('data-t');
          try {
            const D = await cleaned(t);
            let band = 3;
            for (const l of D.c.links) if (incoming.has(l)) band = 2;
            for (const l of D.c.links) if (targetSet.has(l)) band = 1;
            list.push({ t: D.title, link: t, band, s: sentenceForLink(a) });
          } catch (e) {}
        }
        decoys.push(list);
      }
    }

    if (!R.reasons.length && chosen) {
      R.status = 'proven';
      R.data = {
        id: spec.id,
        tier: spec.tier,
        theme: spec.theme,
        start: spec.start,
        target: spec.target,
        best,
        path: chosen.pages,
        steps: chosen.steps.map((s) => ({ link: s.link, s: s.s })),
        startBlurb: S.c.firstSentence,
        targetBlurb: T.c.firstSentence,
        targetRedirects: redirects,
        decoys,
        provenAt: new Date().toISOString().slice(0, 10),
        proof: {
          method: best === 2 ? 'path of 2 on cleaned links; target not among start cleaned links (all resolved)' : 'path of 3 on cleaned links; target not among start cleaned links; raw incoming links of target intersected with start cleaned links, every hit re-checked on cleaned links',
          rawTwoHopCandidates: R.checks.rawTwoHopCandidates ?? null,
          incomingRaw: bl.titles.size,
        },
      };
      R.incoming = Array.from(incoming).sort();
    }
  } catch (e) {
    R.reasons.push('error: ' + (e && e.message));
  }
  return finish();

  function finish() {
    R.requests = wiki.stats.requests - req0;
    R.seconds = Math.round((Date.now() - t0) / 1000);
    return R;
  }
}

async function runRoutes() {
  const specUrl = params.get('specs') || 'tools/route-candidates.json';
  const only = params.get('only') ? new Set(params.get('only').split(',')) : null;
  const specs = (await (await fetch(specUrl, { cache: 'no-store' })).json()).routes.filter((s) => !only || only.has(s.id));
  const results = [];
  for (const s of specs) {
    log(`checking ${s.id}: ${s.start} > ${s.target}`);
    const r = await verifyRoute(s);
    results.push(r);
    log(`  ${r.status.toUpperCase()} ${r.reasons.join('; ')} (${r.requests} requests, ${r.seconds}s)`);
    window.__progress = results.length + '/' + specs.length;
  }
  return { ranAt: new Date().toISOString(), stats: wiki.stats, results };
}

// Cleanup audit: zero tappable links may come from excluded containers.
async function runAudit(titles) {
  const results = [];
  for (const t of titles) {
    const j = await wiki.api({ action: 'parse', page: t, prop: 'text|revid', redirects: '1', disableeditsection: '1', disabletoc: '1', disablelimitreport: '1' });
    const t0 = performance.now();
    const c = cleanArticle(j.parse.text, { title: j.parse.title, doc: document, audit: true });
    const ms = Math.round(performance.now() - t0);
    const bad = c.root.querySelectorAll('.navbox a[data-t], .hatnote a[data-t], .reference a[data-t], .sidebar a[data-t], img, figure').length;
    results.push({ title: j.parse.title, revid: j.parse.revid, htmlBytes: j.parse.text.length, ...c.audit, survivingExcludedSelectors: bad, sections: c.sections.length, cleanupMs: ms });
    log(`${j.parse.title}: ${c.audit.tappable} tappable, ${c.audit.excludedAnchors} anchors in excluded containers, leaked ${c.audit.leaked}, ${ms} ms`);
  }
  return { ranAt: new Date().toISOString(), results };
}

(async () => {
  try {
    window.__verify = { done: false };
    const report = params.get('audit') ? await runAudit(params.get('audit').split('|')) : await runRoutes();
    window.__verify = { done: true, report };
    log('done');
  } catch (e) {
    window.__verify = { done: true, error: String(e && e.stack) };
    log('error ' + e);
  }
})();
