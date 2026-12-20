// Local stats, timings and error capture. Everything stays on the phone until
// the player copies the export. No network calls here.
export const STATS_SCHEMA = 'rhd-stats/1';
const MAX_RUNS = 300;
const MAX_TIMINGS = 300;
const MAX_ERRORS = 60;

export function createStats(storage, { build = 'dev', now = () => Date.now() } = {}) {const KEY = 'rhd.stats';
	const load = () => {try {return JSON.parse(storage.getItem(KEY)) || null;} catch (e) {return null;}};
	let s = load() || { runs: [], counts: {}, timings: [], errors: [], rl429: 0 };
	const save = () => {try {storage.setItem(KEY, JSON.stringify(s));} catch (e) {}};
	const api = {count(name, by = 1) {s.counts[name] = (s.counts[name] || 0) + by;
			save();}, run(r) {s.runs.push({ at: new Date(now()).toISOString(), ...r });
			if (s.runs.length > MAX_RUNS) s.runs = s.runs.slice(-MAX_RUNS);
			save();}, timing(t) {s.timings.push(t);
			if (s.timings.length > MAX_TIMINGS) s.timings = s.timings.slice(-MAX_TIMINGS);
			save();}, error(e) {s.errors.push({ at: new Date(now()).toISOString(), ...e });
			if (s.errors.length > MAX_ERRORS) s.errors = s.errors.slice(-MAX_ERRORS);
			save();}, rateLimited() {s.rl429++;
			save();}, get data() {return s;}, clear() {s = { runs: [], counts: {}, timings: [], errors: [], rl429: 0 };
			save();}, export(extra = {}) {const ready = s.timings.filter((t) => !t.cached && t.readyMs != null).map((t) => t.readyMs);
			const clean = s.timings.filter((t) => t.cleanMs != null).map((t) => t.cleanMs);
			return {schema: STATS_SCHEMA, exportedAt: new Date(now()).toISOString(), build,...extra, runs: s.runs, counts: s.counts, perf: { articleReadyMedianMs: median(ready), cleanupMedianMs: median(clean), samples: ready.length }, timings: s.timings, errors: s.errors, rateLimited429: s.rl429,};},};
	return api;}

export function median(xs) {if (!xs.length) return null;
	const a = xs.slice().sort((x, y) => x - y);
	const m = Math.floor(a.length / 2);
	return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2);}

// Schema check used by the tests and before showing an export.
export function validateExport(o) {const errs = [];
	const need = (cond, msg) => cond || errs.push(msg);
	need(o && o.schema === STATS_SCHEMA, 'schema');
	need(typeof o.exportedAt === 'string', 'exportedAt');
	need(Array.isArray(o.runs), 'runs');
	need(o.counts && typeof o.counts === 'object', 'counts');
	need(Array.isArray(o.timings), 'timings');
	need(Array.isArray(o.errors), 'errors');
	need(Number.isInteger(o.rateLimited429), 'rateLimited429');
	need(o.perf && 'articleReadyMedianMs' in o.perf, 'perf');
	for (const r of o.runs || []) {need(typeof r.mode === 'string', 'run.mode');
		need(typeof r.route === 'string', 'run.route');
		need(['finish', 'timeout', 'cut', 'giveup'].includes(r.kind), 'run.kind');
		need(Number.isInteger(r.score), 'run.score');
		need(Number.isInteger(r.clicks), 'run.clicks');
		need(Number.isInteger(r.t), 'run.t');
		need(Array.isArray(r.path), 'run.path');}
	for (const t of o.timings || []) need(typeof t.title === 'string', 'timing.title');
	for (const e of o.errors || []) need(typeof e.msg === 'string', 'error.msg');
	return errs;}

export function installErrorCapture(stats, target = typeof window !== 'undefined' ? window : null) {if (!target) return;
	target.addEventListener('error', (ev) => {stats.error({ msg: String(ev.message || 'error'), src: String(ev.filename || '').split('/').pop(), line: ev.lineno || 0 });});
	target.addEventListener('unhandledrejection', (ev) => {const r = ev.reason;
		stats.error({ msg: String((r && r.message) || r || 'unhandled rejection'), src: 'promise' });});}
