// Duel engine. Pure functions only, shared by the browser and the Node tests.
// Rules are PLAN.md section 4. Times inside runs are integer deciseconds (ds).
export const HP_START = 6000;
export const CLOSING_S = 60;
export const LOAD_PAUSE_CAP_S = 5;
export const BACKGROUND_GIVEUP_S = 20;
export const TIERS = {easy: { best: 2, L: 180 }, medium: { best: 3, L: 240 },};
export const MATCH_ROUNDS = [{ tier: 'easy', mult: 1 }, { tier: 'medium', mult: 1.5 }, { tier: 'medium', mult: 2 },];
export const NEAR_MISS = { 1: 1500, 2: 800 };
// Distance bands: 0 = on the target, 1 = exact one link away,
// 2 = about two links away (approximate, see README), 3 = farther or unknown.
export const BAND_LABEL = { 0: 'target', 1: '1 link away', 2: 'about 2 links away', 3: 'farther' };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export function clickPart(clicks, best) {return clamp(1000 - 150 * (clicks - best), 0, 1000);}
export function timePart(tSec, L) {return Math.round(2000 * Math.max(0, 1 - tSec / L));}
export function finishScore(clicks, best, tSec, L) {return 2000 + clickPart(clicks, best) + timePart(tSec, L);}
export function nearMissScore(band, dist2 = true) {if (band === 1) return NEAR_MISS[1];
	if (band === 2 && dist2) return NEAR_MISS[2];
	return 0;}
// outcome: { kind: 'finish'|'timeout'|'cut'|'giveup', t (ds), clicks, band }
export function scoreOutcome(o, best, L, dist2 = true) {if (o.kind === 'finish') {const c = clickPart(o.clicks, best);
		const tp = timePart(o.t / 10, L);
		return { score: 2000 + c + tp, base: 2000, c, tp };}
	if (o.kind === 'giveup') return { score: 0 };
	return { score: nearMissScore(o.band, dist2), band: o.band };}
// Damage: the lower scorer loses round(|SA - SB| * mult). Equal scores: none.
export function damage(sa, sb, mult) {if (sa === sb) return { loser: null, amount: 0 };
	return { loser: sa < sb ? 'a' : 'b', amount: Math.round(Math.abs(sa - sb) * mult) };}
// ---- Runs ----
// run = { ev: [[t, kind, band, title, linkTitle?], ...], end: { k, t } }
//   kind: 'm' move by link, 'b' Back. band is the band of the page after the event.
//   ev[0] is the start page: [0, 's', band, startTitle].
//   end.k: 'f' finished (last event is the move onto the target), 'x' time ran out at L,
//          'c' cut by the closing clock, 'g' gave up. Missing end = still playing.
export function runFinishT(run) {return run && run.end && run.end.k === 'f' ? run.end.t : null;}
export function bandAt(run, t) {let band = 3;
	for (const e of run.ev) {if (e[0] > t) break;
		band = e[2];}
	return band;}
export function clicksAt(run, t) {let n = 0;
	for (const e of run.ev) {if (e[0] > t) break;
		if (e[1] === 'm' || e[1] === 'b') n++;}
	return n;}
// Outcome of a run when it must stop by `deadline` (ds).
export function outcomeOf(run, Lds, deadline = Lds) {const end = run.end || { k: 'x', t: Lds };
	if (end.k === 'f' && end.t <= deadline) {return { kind: 'finish', t: end.t, clicks: clicksAt(run, end.t), band: 0 };}
	if (end.k === 'g' && end.t <= deadline) {return { kind: 'giveup', t: end.t, clicks: clicksAt(run, end.t), band: bandAt(run, end.t) };}
	const at = Math.min(deadline, Lds);
	return { kind: at < Lds ? 'cut' : 'timeout', t: at, clicks: clicksAt(run, at), band: bandAt(run, at) };}
// The closing clock, both ways: the first finisher gives the other min(remaining, 60s).
export function deadlines(runA, runB, Lds) {const fa = runFinishT(runA);
	const fb = runFinishT(runB);
	const C = CLOSING_S * 10;
	let da = Lds;
	let db = Lds;
	if (fa != null && (fb == null || fa < fb)) db = Math.min(Lds, fa + C);
	if (fb != null && (fa == null || fb < fa)) da = Math.min(Lds, fb + C);
	return { da, db };}
export function resolveRound(runA, runB, tier, mult, dist2 = true) {const { best, L } = TIERS[tier];
	const Lds = L * 10;
	const { da, db } = runB ? deadlines(runA, runB, Lds) : { da: Lds, db: Lds };
	const oa = outcomeOf(runA, Lds, da);
	const ob = runB ? outcomeOf(runB, Lds, db) : null;
	const sa = scoreOutcome(oa, best, L, dist2);
	const sb = ob ? scoreOutcome(ob, best, L, dist2) : null;
	const dmg = sb ? damage(sa.score, sb.score, mult) : { loser: null, amount: 0 };
	return { tier, mult, best, L, a: { ...oa, ...sa }, b: ob ? { ...ob, ...sb } : null, dmg };}
// rounds: [{ sa, sb, mult, ta, tb }] with scores and play time used (ds).
export function computeMatch(rounds, hpStart = HP_START) {let ha = hpStart;
	let hb = hpStart;
	let ta = 0;
	let tb = 0;
	const out = [];
	let ko = null;
	for (let i = 0; i < rounds.length; i++) {const r = rounds[i];
		const d = damage(r.sa, r.sb, r.mult);
		if (d.loser === 'a') ha -= d.amount;
		if (d.loser === 'b') hb -= d.amount;
		ta += r.ta || 0;
		tb += r.tb || 0;
		out.push({ ...r, dmg: d, hpA: ha, hpB: hb });
		if (ha <= 0 || hb <= 0) {ko = { who: ha <= 0 ? 'a' : 'b', round: i + 1 };
			break;}}
	const over = !!ko || out.length >= MATCH_ROUNDS.length;
	let winner = null;
	let by = null;
	if (ko) {winner = ko.who === 'a' ? 'b' : 'a';
		by = 'ko';} else if (over) {if (ha !== hb) {winner = ha > hb ? 'a' : 'b';
			by = 'hp';} else if (ta !== tb) {winner = ta < tb ? 'a' : 'b';
			by = 'time';} else {winner = 'draw';
			by = 'draw';}}
	return { rounds: out, hpA: ha, hpB: hb, timeA: ta, timeB: tb, ko, over, winner, by };}
// Play time a round used, for the total-time tiebreak.
export function timeUsed(o) {return o.t;}
// ---- Seeded randomness ----
export function mulberry32(seed) {let a = seed >>> 0;
	return function () {a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;};}
export function hashStr(s) {let h = 2166136261 >>> 0;
	for (let i = 0; i < s.length; i++) {h ^= s.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;}
	return h >>> 0;}
export function shuffled(arr, rng) {const a = arr.slice();
	for (let i = a.length - 1; i > 0; i--) {const j = Math.floor(rng() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];}
	return a;}
// ---- Daily route ----
export const DAILY_EPOCH = '2026-12-19';
export function localDateStr(d = new Date()) {const p = (n) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;}
function dayIndex(dateStr) {const [y, m, d] = dateStr.split('-').map(Number);
	const [ey, em, ed] = DAILY_EPOCH.split('-').map(Number);
	return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / 86400000);}
// Daily number shown to players: #1 on the epoch day.
export function dailyNumber(dateStr) {return dayIndex(dateStr) + 1;}
// Each cycle through the pool is its own seeded shuffle, so every route appears
// once per cycle and the order cannot be guessed from the route list.
// Eras ({ from, seed, ids } in routes.json) keep past dailies fixed as routes are added.
export function dailyRouteId(dateStr, routeIds, eras = [], seed = 'rhd-daily-v1') {let idx = dayIndex(dateStr), e;
	for (const x of eras) if (!e || dayIndex(x.from) <= idx) e = x;
	if (e) {routeIds = e.ids;
		seed = e.seed;
		idx -= dayIndex(e.from);}
	const ids = routeIds.slice().sort();
	const n = ids.length;
	const cycle = Math.floor(idx / n);
	const pos = ((idx % n) + n) % n;
	const perm = shuffled(ids, mulberry32(hashStr(`${seed}:${cycle}`)));
	return perm[pos];}
export function updateStreak(state, dateStr) {const s = state || { last: null, streak: 0, best: 0, days: [] };
	if (s.last === dateStr) return s;
	const gap = s.last ? dayIndex(dateStr) - dayIndex(s.last) : null;
	const streak = gap === 1 ? s.streak + 1 : 1;
	const days = (s.days || []).concat(dateStr).slice(-60);
	return { last: dateStr, streak, best: Math.max(s.best || 0, streak), days };}
// ---- Route picking ----
// Pick E, M, M preferring routes this device has not seen.
export function pickMatchRoutes(routes, seen, rng, exclude = []) {const ex = new Set(exclude);
	const by = (tier) => {const pool = routes.filter((r) => r.tier === tier && !ex.has(r.id));
		const fresh = shuffled(pool.filter((r) => !seen[r.id]), rng);
		const old = pool.filter((r) => seen[r.id]).sort((a, b) => seen[a.id] - seen[b.id]);
		return fresh.concat(old);};
	const e = by('easy');
	const m = by('medium');
	return [e[0], m[0], m[1]].filter(Boolean).map((r) => r.id);}
// ---- Bot ----
// One "average" bot. Solve time is lognormal (median, sigma). Medium finishes
// about 73% of the time, close to the plan's average-player assumption (70%).
export const BOT_MODEL = {easy: { median: 90, sigma: 0.55, detourRate: 0.5 }, medium: { median: 165, sigma: 0.6, detourRate: 0.8 },};
function normal(rng) {let u = 0;
	while (u === 0) u = rng();
	const v = rng();
	return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);}
export function botLatentSeconds(tier, rng) {const m = BOT_MODEL[tier];
	return m.median * Math.exp(m.sigma * normal(rng));}
function poisson(lambda, rng) {const L = Math.exp(-lambda);
	let k = 0;
	let p = 1;
	do {k++;
		p *= rng();} while (p > L);
	return k - 1;}
// route: { tier, best, path: [S, ..., T], decoys: [[{t, band}], ...] }
export function makeBotRun(route, rng) {const { L } = TIERS[route.tier];
	const best = route.path.length - 1;
	const latent = botLatentSeconds(route.tier, rng);
	const nDetours = Math.min(3, poisson(BOT_MODEL[route.tier].detourRate, rng));
	// Detours happen from a page on the best path: go to a decoy, then Back.
	const detourAt = [];
	for (let i = 0; i < nDetours; i++) {const at = Math.floor(rng() * best);
		if (route.decoys && route.decoys[at] && route.decoys[at].length) detourAt.push(at);}
	detourAt.sort((a, b) => a - b);
	const steps = [];
	let di = 0;
	for (let i = 0; i < best; i++) {while (di < detourAt.length && detourAt[di] === i) {const opts = route.decoys[i];
			const d = opts[Math.floor(rng() * opts.length)];
			steps.push(['m', d.band ?? 3, d.t, d.link && d.link !== d.t ? d.link : undefined, i]);
			steps.push(['b', best - i, route.path[i]]);
			di++;}
		steps.push(['m', best - i - 1, route.path[i + 1]]);}
	const w = steps.map(() => -Math.log(1 - rng() * 0.999));
	const sum = w.reduce((a, b) => a + b, 0);
	const Lds = L * 10;
	const ev = [[0, 's', best, route.path[0]]];
	let acc = 0;
	for (let i = 0; i < steps.length; i++) {acc += (w[i] / sum) * latent;
		const t = Math.max(ev[ev.length - 1][0] + 1, Math.round(acc * 10));
		if (t > Lds) return { ev, end: { k: 'x', t: Lds }, bot: true, latent };
		const s = steps[i];
		const e = [t, s[0], s[1], s[2]];
		if (s[3]) e.push(s[3]);
		ev.push(e);}
	return { ev, end: { k: 'f', t: ev[ev.length - 1][0] }, bot: true, latent };}
// Live view of an opponent run at play time t (ds): what the HUD may show.
export function opponentView(run, t) {let clicks = 0;
	let band = 3;
	for (const e of run.ev) {if (e[0] > t) break;
		if (e[1] === 'm' || e[1] === 'b') clicks++;
		band = e[2];}
	let status = 'reading';
	if (run.end && run.end.t <= t) {status = { f: 'finished', x: 'timed out', c: 'timed out', g: 'gave up' }[run.end.k] || 'reading';}
	return { clicks, oneAway: status === 'reading' && band === 1, status, endT: run.end ? run.end.t : null };}
