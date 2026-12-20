// MediaWiki API client. Used by the game (at most 3 requests at once) and by the
// route tools (1 at a time, spaced so they stay under 150 requests a minute).

export const API_URL = 'https://en.wikipedia.org/w/api.php';
export const API_USER_AGENT = 'RabbitHoleDuel/0.1 (muse@cpudepot.org)';

export function normTitle(t) {if (!t) return '';
	const s = String(t).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
	return s ? s[0].toUpperCase() + s.slice(1) : '';}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function createWiki(opts = {}) {const concurrency = opts.concurrency ?? 3;
	const minGap = opts.minIntervalMs ?? 0;
	const headers = opts.headers ?? { 'Api-User-Agent': API_USER_AGENT };
	const onEvent = opts.onEvent || (() => {});
	const stats = { requests: 0, failures: 0, rateLimited: 0, retries: 0 };
	const queue = [];
	let active = 0;
	let lastStart = 0;

	function pump() {while (active < concurrency && queue.length) {const wait = minGap ? lastStart + minGap - now() : 0;
			if (wait > 0) {setTimeout(pump, wait);
				return;}
			const job = queue.shift();
			active++;
			lastStart = now();
			job.fn().then(job.resolve, job.reject).finally(() => {active--;
				pump();});}}
	function schedule(fn) {return new Promise((resolve, reject) => {queue.push({ fn, resolve, reject });
			pump();});}

	async function api(params, { signal } = {}) {const qs = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
		const url = `${API_URL}?${qs}`;
		return schedule(async () => {for (let attempt = 0; ; attempt++) {stats.requests++;
				let res;
				try {res = await fetch(url, { headers, signal });} catch (e) {if ((signal && signal.aborted) || attempt >= 2) {stats.failures++;
						throw e;}
					stats.retries++;
					await sleep(700 * (attempt + 1));
					continue;}
				if (res.status === 429 || res.status === 503) {stats.rateLimited += res.status === 429 ? 1 : 0;
					onEvent({ type: 'ratelimit', status: res.status });
					if (attempt >= 3) {stats.failures++;
						throw new Error(`HTTP ${res.status}`);}
					const ra = parseFloat(res.headers.get('Retry-After'));
					stats.retries++;
					await sleep((Number.isFinite(ra) ? ra : 2 ** attempt * 2) * 1000);
					continue;}
				if (!res.ok) {stats.failures++;
					throw new Error(`HTTP ${res.status}`);}
				const j = await res.json();
				if (j.error) {if (j.error.code === 'ratelimited' && attempt < 3) {stats.rateLimited++;
						stats.retries++;
						await sleep(2 ** attempt * 2000);
						continue;}
					const err = new Error(j.error.info || j.error.code);
					err.code = j.error.code;
					throw err;}
				return j;}});}

	// Article HTML, cached in memory. Redirects are followed; `title` is the final title.
	const parseCache = new Map();
	function parse(title, { signal } = {}) {const key = normTitle(title);
		if (parseCache.has(key)) return parseCache.get(key);
		const p = api({action: 'parse', page: key, prop: 'text', redirects: '1', disableeditsection: '1', disabletoc: '1', disablelimitreport: '1',}, { signal }).then((j) => {const r = j.parse;
			const out = { title: r.title, pageid: r.pageid, html: r.text, redirectedFrom: r.redirects && r.redirects.length ? r.redirects[0].from : null };
			parseCache.set(normTitle(r.title), Promise.resolve(out));
			return out;});
		parseCache.set(key, p);
		p.catch(() => parseCache.delete(key));
		return p;}

	// Map titles to canonical article titles (following redirects). Batches of 50.
	const resolveCache = new Map();
	async function resolve(titles) {const out = new Map();
		const todo = [];
		for (const t of new Set(titles.map(normTitle))) {if (resolveCache.has(t)) out.set(t, resolveCache.get(t));
			else todo.push(t);}
		const batches = [];
		for (let i = 0; i < todo.length; i += 50) batches.push(todo.slice(i, i + 50));
		await Promise.all(batches.map(async (b) => {const j = await api({ action: 'query', titles: b.join('|'), redirects: '1' });
				const q = j.query || {};
				const norm = new Map((q.normalized || []).map((n) => [n.from, n.to]));
				const red = new Map((q.redirects || []).map((n) => [n.from, n.to]));
				const missing = new Set((q.pages || []).filter((p) => p.missing || p.invalid).map((p) => p.title));
				for (const t of b) {let c = norm.get(t) || t;
					c = red.get(c) || c;
					const v = missing.has(c) ? null : c;
					resolveCache.set(t, v);
					out.set(t, v);}}));
		return out;}

	// Raw incoming article links to a title, including links that go through a
	// redirect. Raw links include navbox links, so this is a superset of playable links.
	async function backlinks(title, { cap = 40000 } = {}) {const set = new Set();
		let cont = {};
		let complete = false;
		for (let guard = 0; guard < 200; guard++) {const j = await api({ action: 'query', list: 'backlinks', bltitle: title, blnamespace: '0', bllimit: 'max', blredirect: '1', ...cont });
			for (const b of (j.query && j.query.backlinks) || []) {if (b.redirect) {for (const r of b.redirlinks || []) if (r.ns === 0) set.add(r.title);} else set.add(b.title);}
			if (!j.continue) {complete = true;
				break;}
			if (set.size > cap) break;
			cont = j.continue;}
		return { titles: set, complete };}

	async function redirectsTo(title) {const out = [];
		let cont = {};
		for (let guard = 0; guard < 20; guard++) {const j = await api({ action: 'query', titles: title, prop: 'redirects', rdnamespace: '0', rdlimit: 'max', ...cont });
			const pg = j.query && j.query.pages && j.query.pages[0];
			for (const r of (pg && pg.redirects) || []) out.push(r.title);
			if (!j.continue) break;
			cont = j.continue;}
		return out;}

	async function pageInfo(titles) {const j = await api({ action: 'query', titles: titles.join('|'), prop: 'info|pageprops', ppprop: 'disambiguation', redirects: '1' });
		const q = j.query || {};
		const red = new Map((q.redirects || []).map((n) => [n.from, n.to]));
		const norm = new Map((q.normalized || []).map((n) => [n.from, n.to]));
		const pages = new Map((q.pages || []).map((p) => [p.title, p]));
		return titles.map((t) => {const n = norm.get(t) || t;
			const c = red.get(n) || n;
			const p = pages.get(c) || {};
			return { asked: t, title: c, redirected: c !== n, missing: !!p.missing, length: p.length || 0, disambiguation: !!(p.pageprops && 'disambiguation' in p.pageprops) };});}

	// Outgoing raw article links, resolved through redirects (route tools only).
	async function outLinks(title) {const set = new Set();
		let cont = {};
		for (let guard = 0; guard < 40; guard++) {const j = await api({ action: 'query', generator: 'links', titles: title, gplnamespace: '0', gpllimit: 'max', redirects: '1', ...cont });
			for (const p of (j.query && j.query.pages) || []) if (!p.missing) set.add(p.title);
			if (!j.continue) break;
			cont = j.continue;}
		return set;}

	return { api, parse, resolve, backlinks, redirectsTo, pageInfo, outLinks, stats };}
