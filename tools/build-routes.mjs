// Turns verifier reports into the game's route data. Only routes with status
// "proven" in a verifier report can be selected.
// Usage: node tools/build-routes.mjs report1.json [report2.json ...] [--exclude id,id] [--easy 6] [--medium 12]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
const reports = args.filter((a, i) => a.endsWith('.json') && !['--exclude', '--easy', '--medium', '--prefer'].includes(args[i - 1]));
const exclude = new Set((opt('--exclude', '') || '').split(',').filter(Boolean));
const prefer = (opt('--prefer', '') || '').split(',').filter(Boolean);
const want = { easy: Number(opt('--easy', 6)), medium: Number(opt('--medium', 12)) };
const cands = JSON.parse(readFileSync('tools/route-candidates.json', 'utf8')).routes;
const order = new Map(cands.map((c, i) => [c.id, i]));

const byId = new Map();
const runs = [];
for (const p of reports) {
  const rep = JSON.parse(readFileSync(p, 'utf8'));
  runs.push({ file: p, ranAt: rep.ranAt, stats: rep.stats, n: rep.results.length });
  for (const r of rep.results) byId.set(r.id, { ...r, reportFile: p, ranAt: rep.ranAt });
}
const all = [...byId.values()].sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
const rankOf = (r) => (prefer.includes(r.id) ? -1000 + prefer.indexOf(r.id) : order.get(r.id) ?? 999);
const chosen = [];
for (const tier of ['easy', 'medium']) {
  const pool = all.filter((r) => r.tier === tier && r.status === 'proven' && !exclude.has(r.id));
  // One route per start article and per target where possible, for variety.
  const usedS = new Set();
  const usedT = new Set();
  const pick = [];
  for (const r of pool.sort((a, b) => rankOf(a) - rankOf(b))) {
    if (pick.length >= want[tier]) break;
    if (usedS.has(r.start) || usedT.has(r.target) || chosen.some((c) => c.start === r.start || c.target === r.target)) continue;
    pick.push(r);
    usedS.add(r.start);
    usedT.add(r.target);
  }
  for (const r of pool) {
    if (pick.length >= want[tier]) break;
    if (!pick.includes(r)) pick.push(r);
  }
  if (pick.length < want[tier]) console.warn(`only ${pick.length} proven ${tier} routes (wanted ${want[tier]})`);
  chosen.push(...pick);
}

const date = new Date().toISOString().slice(0, 10);
const version = `r1-${date}-${chosen.length}`;
if (existsSync('data/in')) rmSync('data/in', { recursive: true, force: true });
mkdirSync('data/in', { recursive: true });
const routes = chosen.map((r) => {
  writeFileSync(`data/in/${r.id}.json`, JSON.stringify(r.incoming));
  return r.data;
});
writeFileSync(
  'data/routes.json',
  JSON.stringify(
    {
      version,
      generatedAt: new Date().toISOString(),
      note: 'Every route here has status "proven" in a verifier report (reports/routes-report.md). Shortest path = proven on cleaned links on the date shown.',
      routes,
    },
    null,
    1
  )
);

// Markdown report: every route checked, exact result.
const esc = (s) => String(s ?? '').replace(/\|/g, '/');
let md = `# Route verifier report\n\nGenerated ${new Date().toISOString()} by tools/build-routes.mjs from ${runs.map((r) => `${r.file} (run ${r.ranAt}, ${r.n} routes, ${r.stats.requests} API requests, ${r.stats.rateLimited} rate limited)`).join('; ')}.\n\n`;
md += `Method (plan section 6): each step of the listed path must be a tappable link on the cleaned page (same cleanup function as the reader). Distance 1 is ruled out by resolving every cleaned link on the start page through redirects. For Medium, the start page's cleaned links (resolved) are intersected with the target's raw incoming links (backlinks including via redirects); every hit is parsed and re-checked on cleaned links. A route is "proven" only if every check passes.\n\n`;
const proven = all.filter((r) => r.status === 'proven');
md += `Checked ${all.length} candidates: ${proven.length} proven (${proven.filter((r) => r.tier === 'easy').length} Easy, ${proven.filter((r) => r.tier === 'medium').length} Medium), ${all.length - proven.length} failed. Selected for the game: ${chosen.length} (${chosen.filter((r) => r.tier === 'easy').length} Easy, ${chosen.filter((r) => r.tier === 'medium').length} Medium), data version ${version}.\n\n`;
md += `| Route | Tier | Result | Path (cleaned links) | 2-hop raw candidates re-checked | Incoming raw | Requests | Reasons |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of all) {
  const sel = chosen.includes(r) ? ' (selected)' : '';
  const path = r.data ? r.data.path.join(' > ') : '';
  md += `| ${esc(r.id)}: ${esc(r.start)} > ${esc(r.target)} | ${r.tier} | ${r.status.toUpperCase()}${sel} | ${esc(path)} | ${r.checks.rawTwoHopCandidates ?? (r.tier === 'easy' ? 'n/a (Easy)' : '')} | ${r.checks.incomingRaw ?? ''} | ${r.requests} | ${esc(r.reasons.join('; '))} |\n`;
}
md += `\nPath options tried per route are in the JSON report (checks.pathsTried).\n`;
mkdirSync('reports', { recursive: true });
writeFileSync('reports/routes-report.md', md);
console.log(`wrote data/routes.json (${version}): ${chosen.map((r) => r.id).join(', ')}`);
console.log(`proven ${proven.length}/${all.length}`);
