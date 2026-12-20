// Turns verifier reports into the game's route data. Only routes with status
// "proven" in a verifier report can be selected.
// Usage: node tools/build-routes.mjs report1.json [report2.json ...] [--exclude id,id] [--easy 6] [--medium 12]
//   --append      keep every route already in data/routes.json byte for byte (ids,
//                 data, data/in files) and add proven routes up to the --easy and
//                 --medium totals. No start or target may repeat in any role.
//                 Adds daily eras so past and in-progress dailies do not change.
//   --prefer a,b  pick these ids first, in this order
//   --found f.json[,g.json]  finder outputs, listed in the report (pairs never sent to the verifier)
//   --notes n.json  { id: reason } for proven routes dropped by hand, and for
//                 finder pairs never verified (key finder:id wins over id)
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import * as E from '../js/engine.js';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const reports = args.filter((a, i) => a.endsWith('.json') && !['--exclude', '--easy', '--medium', '--prefer', '--found', '--notes'].includes(args[i - 1]));
const exclude = new Set((opt('--exclude', '') || '').split(',').filter(Boolean));
const prefer = (opt('--prefer', '') || '').split(',').filter(Boolean);
const want = { easy: Number(opt('--easy', 6)), medium: Number(opt('--medium', 12)) };
const append = args.includes('--append');
const founds = (opt('--found', '') || '').split(',').filter(Boolean);
const cands = JSON.parse(readFileSync('tools/route-candidates.json', 'utf8')).routes;
const order = new Map(cands.map((c, i) => [c.id, i]));
const dirBytes = (d) => (existsSync(d) ? readdirSync(d).reduce((n, f) => n + statSync(`${d}/${f}`).size, 0) : 0);
const prev = append ? JSON.parse(readFileSync('data/routes.json', 'utf8')) : null;
const keep = prev ? prev.routes : [];
const sizeBefore = { routesJson: existsSync('data/routes.json') ? statSync('data/routes.json').size : 0, dataIn: dirBytes('data/in') };

const byId = new Map();
const runs = [];
for (const p of reports) {
  const rep = JSON.parse(readFileSync(p, 'utf8'));
  runs.push({ file: p, ranAt: rep.ranAt, stats: rep.stats, n: rep.results.length });
  for (const r of rep.results) byId.set(r.id, { ...r, reportFile: p, ranAt: rep.ranAt });
}
const all = [...byId.values()].sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
const rankOf = (r) => (prefer.includes(r.id) ? -1000 + prefer.indexOf(r.id) : order.get(r.id) ?? 999);
const keepIds = new Set(keep.map((r) => r.id));
// Titles already used as a start or a target (append mode: in any role).
const usedTitles = new Set(keep.flatMap((r) => [r.start, r.target]));
const chosen = [];
const skipped = [];
for (const tier of ['easy', 'medium']) {
  const have = keep.filter((r) => r.tier === tier).length;
  const need = want[tier] - have;
  const pool = all.filter((r) => r.tier === tier && r.status === 'proven' && !exclude.has(r.id) && !keepIds.has(r.id));
  // One route per start article and per target where possible, for variety.
  const usedS = new Set();
  const usedT = new Set();
  const pick = [];
  for (const r of pool.sort((a, b) => rankOf(a) - rankOf(b))) {
    if (pick.length >= need) break;
    const clash = append ? usedTitles.has(r.start) || usedTitles.has(r.target) : usedS.has(r.start) || usedT.has(r.target) || chosen.some((c) => c.start === r.start || c.target === r.target);
    if (clash) {
      skipped.push({ id: r.id, why: 'start or target already used' });
      continue;
    }
    pick.push(r);
    usedS.add(r.start);
    usedT.add(r.target);
    usedTitles.add(r.start);
    usedTitles.add(r.target);
  }
  // Repeats are allowed only outside append mode (the original 18-route build).
  if (!append) for (const r of pool) {
    if (pick.length >= need) break;
    if (!pick.includes(r)) pick.push(r);
  }
  if (pick.length < need) console.warn(`only ${pick.length} new proven ${tier} routes (wanted ${need})`);
  chosen.push(...pick);
}

const date = new Date().toISOString().slice(0, 10);
const total = keep.length + chosen.length;
const version = `${append ? 'r2' : 'r1'}-${date}-${total}`;
if (!append) {
  if (existsSync('data/in')) rmSync('data/in', { recursive: true, force: true });
} else {
  for (const r of keep) if (!existsSync(`data/in/${r.id}.json`)) throw new Error(`missing data/in/${r.id}.json for a kept route`);
}
mkdirSync('data/in', { recursive: true });
const routes = keep.concat(
  chosen.map((r) => {
    writeFileSync(`data/in/${r.id}.json`, JSON.stringify(r.incoming));
    return r.data;
  })
);

// Daily eras (append mode). The routes the game had keep their schedule through
// the end of the cycle in progress on build day; then the new routes get one
// cycle of their own; then every route cycles together.
let daily = prev && prev.daily ? prev.daily.slice() : null;
if (append && chosen.length) {
  if (!daily) daily = [{ from: E.DAILY_EPOCH, seed: 'rhd-daily-v1', ids: keep.map((r) => r.id) }];
  const last = daily[daily.length - 1];
  const addDays = (from, n) => {
    const [y, m, d] = from.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  };
  const lastLen = last.ids.length;
  const k = E.dailyNumber(date) - E.dailyNumber(last.from);
  const newFrom = addDays(last.from, (Math.floor(Math.max(k, 0) / lastLen) + 1) * lastLen);
  const newIds = chosen.map((r) => r.id);
  daily.push({ from: newFrom, seed: `rhd-daily-v${daily.length + 1}`, ids: newIds });
  daily.push({ from: addDays(newFrom, newIds.length), seed: `rhd-daily-v${daily.length + 1}`, ids: routes.map((r) => r.id) });
  // Check: every day from the epoch to the new era's first day is unchanged.
  const oldIds = keep.map((r) => r.id);
  for (let i = 0; E.dailyNumber(addDays(E.DAILY_EPOCH, i)) < E.dailyNumber(newFrom); i++) {
    const d = addDays(E.DAILY_EPOCH, i);
    const before = E.dailyRouteId(d, oldIds, prev.daily || []);
    const after = E.dailyRouteId(d, routes.map((r) => r.id), daily);
    if (before !== after) throw new Error(`daily ${d} would change from ${before} to ${after}`);
  }
}
const outData = {
  version,
  generatedAt: new Date().toISOString(),
  note: 'Every route here has status "proven" in a verifier report (reports/routes-report.md). Shortest path = proven on cleaned links on the date shown.' + (daily ? ' daily: eras of the daily schedule (see DECISIONS.md B9); past days never change.' : ''),
  ...(daily ? { daily } : {}),
  routes,
};
writeFileSync('data/routes.json', JSON.stringify(outData, null, 1));
const sizeAfter = { routesJson: statSync('data/routes.json').size, dataIn: dirBytes('data/in') };

// Markdown report: every route checked, exact result.
const esc = (s) => String(s ?? '').replace(/\|/g, '/');
const proven = all.filter((r) => r.status === 'proven');
const selIds = new Set(routes.map((r) => r.id));
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
let md = `# Route verifier report\n\nGenerated ${new Date().toISOString()} by tools/build-routes.mjs${append ? ' --append' : ''}. Data version ${version}: ${routes.length} routes (${routes.filter((r) => r.tier === 'easy').length} Easy, ${routes.filter((r) => r.tier === 'medium').length} Medium)${append ? `, ${keep.length} kept unchanged from ${prev.version}, ${chosen.length} added` : ''}.\n\n`;
md += `## API requests\n\nVerifier runs (headless Chrome, one request at a time, at least 450 ms apart):\n\n`;
for (const r of runs) md += `- ${r.file}: run ${r.ranAt}, ${r.n} routes, ${r.stats.requests} API requests, ${r.stats.rateLimited} rate limited, ${r.stats.failures} failed.\n`;
const finderRuns = founds.map((f) => {
  const rows = JSON.parse(readFileSync(f, 'utf8'));
  return { f, rows, requests: rows.reduce((n, x) => n + (x.requests || 0), 0) };
});
if (finderRuns.length) {
  md += `\nFinder runs (tools/find-routes.mjs, Node, one request at a time, at least 450 ms apart; raw links only, they propose paths and prove nothing):\n\n`;
  for (const fr of finderRuns) md += `- ${fr.f}: ${fr.rows.length} pairs, ${fr.requests} API requests.\n`;
}
md += `\n## Method\n\nPlan section 6: each step of the listed path must be a tappable link on the cleaned page (same cleanup function as the reader). Distance 1 is ruled out by resolving every cleaned link on the start page through redirects. For Medium, the start page's cleaned links (resolved) are intersected with the target's raw incoming links (backlinks including via redirects); every hit is parsed and re-checked on cleaned links. A route is "proven" only if every check passes. Reject rules: disambiguation, list, year or redirect endpoints; country targets; endpoints under 3,000 characters of cleaned text; for Medium, the target title in the start article's lead.\n\n`;
if (append) {
  md += `## Routes in the game (${routes.length})\n\n| # | Route | Tier | Theme | Shortest path (proven on cleaned links) | Proven on | Status |\n|---|---|---|---|---|---|---|\n`;
  routes.forEach((r, i) => {
    md += `| ${i + 1} | ${esc(r.id)}: ${esc(r.start)} > ${esc(r.target)} | ${r.tier} | ${esc(r.theme)} | ${esc(r.path.join(' > '))} | ${r.provenAt} | ${keepIds.has(r.id) ? 'kept unchanged' : 'added'} |\n`;
  });
  md += `\nStarts and targets: ${new Set(routes.flatMap((r) => [r.start, r.target])).size} distinct titles across ${routes.length * 2} endpoints (no title is used twice, in any role).\n\n`;
  if (daily) {
    md += `## Daily schedule\n\n| Era | From | Seed | Routes |\n|---|---|---|---|\n`;
    daily.forEach((e, i) => (md += `| ${i} | ${e.from} | ${e.seed} | ${e.ids.length} |\n`));
    md += `\nEach era cycles its own routes from its first day (seeded shuffle per cycle). Checked at build time: every daily from ${E.DAILY_EPOCH} to the day before ${daily[daily.length - 2].from} is the same route it was before this build.\n\n`;
  }
  md += `## Data size\n\n| File | Before | After |\n|---|---|---|\n| data/routes.json (loaded at start) | ${kb(sizeBefore.routesJson)} | ${kb(sizeAfter.routesJson)} |\n| data/in/*.json (one per round, loaded when the round starts) | ${kb(sizeBefore.dataIn)} | ${kb(sizeAfter.dataIn)} |\n\n`;
}
md += `## Every candidate the verifier checked\n\nChecked ${all.length} candidates: ${proven.length} proven (${proven.filter((r) => r.tier === 'easy').length} Easy, ${proven.filter((r) => r.tier === 'medium').length} Medium), ${all.length - proven.length} failed.\n\n`;
md += `| Route | Tier | Result | Path (cleaned links) | 2-hop raw candidates re-checked | Incoming raw | Requests | Reasons |\n|---|---|---|---|---|---|---|---|\n`;
const skipWhy = new Map(skipped.map((x) => [x.id, x.why]));
const notes = opt('--notes') ? JSON.parse(readFileSync(opt('--notes'), 'utf8')) : {};
const gameTitles = new Set(routes.flatMap((r) => [r.start, r.target]));
for (const r of all) {
  const sel = selIds.has(r.id) ? (keepIds.has(r.id) ? ' (in game, kept)' : append ? ' (in game, added)' : ' (selected)') : '';
  const path = r.data ? r.data.path.join(' > ') : '';
  let why = r.reasons.join('; ');
  if (r.status === 'proven' && !sel) why = notes[r.id] || skipWhy.get(r.id) || (append && (gameTitles.has(r.start) || gameTitles.has(r.target)) ? 'start or target already used in the game' : 'not selected (enough routes of this tier)');
  md += `| ${esc(r.id)}: ${esc(r.start)} > ${esc(r.target)} | ${r.tier} | ${r.status.toUpperCase()}${sel} | ${esc(path)} | ${r.checks.rawTwoHopCandidates ?? (r.tier === 'easy' ? 'n/a (Easy)' : '')} | ${r.checks.incomingRaw ?? ''} | ${r.requests} | ${esc(why)} |\n`;
}
md += `\nPath options tried per route are in the JSON reports (checks.pathsTried).\n`;
if (finderRuns.length) {
  const verified = new Set(all.map((r) => `${r.start} > ${r.target}`));
  md += `\n## Pairs dropped at the finder stage (never sent to the verifier)\n\nRaw links are a superset of tappable links, so "raw distance 1" means the start page links the target somewhere (often in the body) and the pair was not worth a proof run.\n\n| Pair | Asked as | Raw incoming | Raw overlap | Why dropped |\n|---|---|---|---|---|\n`;
  for (const fr of finderRuns) for (const x of fr.rows) {
    if (verified.has(`${x.start} > ${x.target}`)) continue;
    const why = notes[`finder:${x.id}`] || notes[x.id] || (x.error ? `error: ${x.error}` : x.rawD1 ? 'raw distance 1: the start links the target' : !x.paths || !x.paths.length ? 'no candidate path on raw links' : 'not needed');
    md += `| ${esc(x.id)}: ${esc(x.start)} > ${esc(x.target)} | ${x.tier} | ${x.incoming ?? ''} | ${x.rawOverlap ?? ''} | ${esc(why)} |\n`;
  }
}
mkdirSync('reports', { recursive: true });
writeFileSync('reports/routes-report.md', md);
console.log(`wrote data/routes.json (${version}): ${routes.length} routes; added ${chosen.map((r) => r.id).join(', ')}`);
console.log(`proven ${proven.length}/${all.length}; routes.json ${sizeBefore.routesJson} -> ${sizeAfter.routesJson} bytes; data/in ${sizeBefore.dataIn} -> ${sizeAfter.dataIn} bytes`);
if (daily) console.log('daily eras', daily.map((e) => `${e.from} ${e.seed} ${e.ids.length}`).join('; '));
