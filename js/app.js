// Rabbit Hole Duel P1 prototype: screens and modes.
import { FLAGS, FLAG_OVERRIDES } from './flags.js';
import * as E from './engine.js';
import { createWiki, normTitle } from './wiki.js';
import { cleanArticle } from './cleanup.js';
import { sentenceForLink } from './story.js';
import { linkFor, parseFragment, newId, LINK_MAX } from './codec.js';
import { createStats, installErrorCapture } from './stats.js';
import { h, btn, mount, sheet, toast, fmtClock, n0, copyText, shareOrCopy, plainBlurb, avatar, ico, confetti } from './ui.js';
import { runRace } from './round.js';
import * as R from './results.js';
const BUILD = 'p1-2026-12-19';
const LS = window.localStorage;
const stats = createStats(LS, { build: BUILD });
installErrorCapture(stats);
const wiki = createWiki({ concurrency: 3, onEvent: (e) => e.status === 429 && stats.rateLimited() });
const store = {get(k, d) {try {const v = JSON.parse(LS.getItem('rhd.' + k));
			return v == null ? d : v;} catch (e) {return d;}}, set(k, v) {try {LS.setItem('rhd.' + k, JSON.stringify(v));} catch (e) {stats.error({ msg: 'storage full: ' + k, src: 'store' });}},};
let ROUTES = [];
let RMAP = new Map();
let RV = '';
let GHOSTS = {};
const baseUrl = () => location.origin + location.pathname;
const myName = () => store.get('name', '') || 'You';
const pageCache = new Map();
const alias = new Map();
const pages = {async get(title) {const key = alias.get(normTitle(title)) || normTitle(title);
		if (pageCache.has(key)) {const p = await pageCache.get(key);
			p.hits++;
			return p;}
		const prom = (async () => {const t0 = performance.now();
			const raw = await wiki.parse(key);
			const t1 = performance.now();
			const clean = cleanArticle(raw.html, { title: raw.title });
			raw.html = null;
			return { title: raw.title, clean, fetchMs: Math.round(t1 - t0), cleanMs: clean.ms, hits: 1 };})();
		pageCache.set(key, prom);
		try {const p = await prom;
			alias.set(key, p.title);
			pageCache.set(p.title, prom);
			if (pageCache.size > 120) pageCache.delete(pageCache.keys().next().value);
			return p;} catch (e) {pageCache.delete(key);
			throw e;}},};
const incomingCache = new Map();
function incomingFor(route) {if (!FLAGS.dist2) return Promise.resolve(null);
	if (!incomingCache.has(route.id)) {incomingCache.set(route.id, fetch(`data/in/${route.id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status)))).then((a) => new Set(a)).catch((e) => {incomingCache.delete(route.id);
					stats.error({ msg: 'incoming set failed ' + route.id + ': ' + e.message, src: 'app' });
					return null;}));}
	return incomingCache.get(route.id);}
function storyLoader(route, run, localStories) {return (i, e) => {if (localStories && localStories[i]) return localStories[i];
		const stack = [];
		for (let j = 0; j < i; j++) {const x = run.ev[j];
			if (x[1] === 'b') stack.pop();
			else stack.push(x[3]);}
		const from = stack[stack.length - 1];
		const link = e[4] || e[3];
		if (!from || !link) return null;
		const pi = route.path.indexOf(from);
		if (pi >= 0 && route.path[pi + 1] === e[3] && route.steps[pi]) return route.steps[pi].s;
		if (pi >= 0 && route.decoys && route.decoys[pi]) {const d = route.decoys[pi].find((x) => x.t === e[3]);
			if (d && d.s) return d.s;}
		return pages.get(from).then((p) => {const root = p.el || p.clean.root;
			const els = Array.from(root.querySelectorAll('a[data-t]')).filter((a) => a.getAttribute('data-t') === link);
			els.sort((x, y) => rank(x) - rank(y));
			return els[0] ? sentenceForLink(els[0]) : null;});};}
const rank = (a) => ({ P: 0, LI: 1, DD: 2, TD: 3, TH: 4 })[(a.closest('p,li,dd,td,th') || {}).tagName] ?? 9;
function roundCfg(m, i) {if (m.mode === 'practice' || m.mode === 'daily') return { tier: RMAP.get(m.rt[0]).tier, mult: 1 };
	return E.MATCH_ROUNDS[i];}
function roundsTotal(m) {return m.mode === 'practice' || m.mode === 'daily' ? 1 : 3;}
function resolveFor(m, i) {const cfg = roundCfg(m, i);
	const mine = m.myRuns[i];
	if (!mine) return null;
	if (m.mode === 'room') {const r = E.resolveRound(mine, null, cfg.tier, cfg.mult, FLAGS.dist2);
		const rs = m.roomScores[i];
		if (rs == null) return { ...r, pending: true };
		r.b = { kind: 'entered', score: rs.score, t: rs.t || 0 };
		r.dmg = E.damage(r.a.score, r.b.score, cfg.mult);
		return r;}
	return E.resolveRound(mine, m.oppRuns[i] || null, cfg.tier, cfg.mult, FLAGS.dist2);}
function matchState(m) {const rounds = [];
	for (let i = 0; i < m.myRuns.length; i++) {const r = resolveFor(m, i);
		if (!r || !r.b || r.pending) break;
		rounds.push({ sa: r.a.score, sb: r.b.score, mult: r.mult, ta: r.a.t, tb: r.b.t });}
	return E.computeMatch(rounds);}
function isOver(m) {if (m.myRuns.length >= roundsTotal(m)) return true;
	if (m.opp.kind === 'none') return false;
	return matchState(m).over;}
function saveMatch(m) {store.set('match', m);}
function archive(m) {const hist = store.get('history', []).filter((x) => x.id !== m.id);
	hist.push({ id: m.id, mode: m.mode, rt: m.rt, me: m.me, opp: m.opp, myRuns: m.myRuns, oppRuns: m.mode === 'ghost' ? [] : m.oppRuns, roomScores: m.roomScores, at: Date.now() });
	store.set('history', hist.slice(-20));}
function markSeen(id) {const s = store.get('seen', {});
	s[id] = Date.now();
	store.set('seen', s);}
function pickRoutes(exclude = []) {return E.pickMatchRoutes(ROUTES, store.get('seen', {}), Math.random, exclude);}
function newMatch(mode, extra = {}) {return { id: newId(), mode, rv: RV, me: myName(), opp: { kind: 'none' }, oppRuns: [], myRuns: [], myStories: [], roomScores: [], live: null, created: Date.now(), ...extra };}
function botRuns(rt, seed) {const rng = E.mulberry32(seed);
	return rt.map((id) => {const route = RMAP.get(id);
		const g = FLAGS.ghosts && GHOSTS[id] && GHOSTS[id][0];
		return g ? g.run : E.makeBotRun(route, rng);});}
function startMatch(m) {stats.count('start.' + m.mode);
	saveMatch(m);
	nextRound(m);}
function nextRound(m) {if (isOver(m)) return matchResult(m);
	intro(m, m.myRuns.length);}
function home() {const saved = store.get('match', null);
	const today = E.localDateStr();
	const daily = store.get('daily', { streak: null, results: {} });
	const dnum = E.dailyNumber(today);
	const dDone = daily.results && daily.results[today];
	const streak = streakNow(daily);
	const runs = stats.data.runs;
	const best = runs.reduce((x, r) => Math.max(x, r.score || 0), 0);
	const nameIn = h('input', { id: 'nm', value: store.get('name', ''), maxlength: '24', placeholder: 'Your name', 'aria-label': 'Your name, shown to your rivals', autocomplete: 'nickname', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done' });
	nameIn.addEventListener('change', () => store.set('name', nameIn.value.trim().slice(0, 24)));
	const ready = () => (store.set('name', nameIn.value.trim().slice(0, 24)), true);
	const tile = (cls, ic, t1, t2, fn, badge) => h('button', { class: 'tile ' + cls, on: { click: () => ready() && fn() } }, ico(ic), h('b', null, t1), h('small', null, t2), badge ? h('em', null, ico('flame'), badge) : null);
	const resume = saved && !saved.done && saved.mode !== 'view' && (saved.myRuns.length || saved.live) ? btn('dark resume', `Resume your ${modeName(saved.mode)}, round ${saved.myRuns.length + 1}`, () => (saved.live ? resumeLive(saved) : nextRound(saved))) : null;
	mount(h('div', 'screen home', h('header', 'hero', scene(), logo(), h('button', { class: 'help', on: { click: howTo } }, '?', h('span', 'sr', 'How to play'))), h('div', 'menu', h('div', 'badge', avatar('rabbit'), h('div', 'who', nameIn, h('small', null, runs.length ? `${n0(runs.length)} rounds, best ${n0(best)}` : 'New challenger')), h('button', { class: 'linkish', on: { click: statsScreen } }, 'Stats')), resume, h('div', 'm-bot', btn('primary duel', ['Duel the Bot', h('small', null, '3 rounds, 6,000 HP each')], () => ready() && startBotMatch())), h('div', 'modes', tile('t-chal', 'send', 'Challenge a friend', 'Play first, send a link', () => startMatch(newMatch('first', { rt: pickRoutes() }))), FLAGS.sameRoom && tile('t-room', 'room', 'Same room', 'Two phones, one start', () => roomCreate()), FLAGS.daily && tile('t-daily', 'cal', `Daily #${dnum}`, dDone ? 'Done today' : streak ? `${streak}-day streak` : 'One try a day', startDaily, streak ? String(streak) : ''), tile('t-prac', 'target', 'Practice', 'Any route, no rival', practicePicker))), h('footer', 'foot', h('p', null, 'Article text from Wikipedia, CC BY-SA 4.0. Not affiliated with Wikipedia or the Wikimedia Foundation.'))));}
function howTo() {sheet({title: 'How to play', body: h('ul', 'rules', ['Tap blue links to go from article to article. Back works, but it counts as a click. Opening a section is free.', 'Finishing scores 2,000, plus up to 1,000 for few clicks (each click over the shortest route costs 150) and up to 2,000 for speed.', 'Out of time? You still get 1,500 if you were one link away, or 800 if you were about two away.', 'A duel is 3 rounds and you both start with 6,000 HP. After each round the lower score loses the gap in HP, times 1, then 1.5, then 2. At 0 HP you are knocked out.', 'When your rival finishes, you have 60 seconds left at most.', 'Tap the target at the bottom of the screen to read its first sentence. Find on Page is off limits.'].map((t) => h('li', null, t))), actions: [{ label: 'Got it', cls: 'primary' }],});}
function streakNow(daily) {const st = daily.streak;
	if (!st || !st.streak) return 0;
	return st.last === E.localDateStr() || isYesterday(st.last) ? st.streak : 0;}
const modeName = (m) => ({ bot: 'Bot duel', first: 'challenge', ghost: 'challenge reply', room: 'same-room duel', practice: 'practice', daily: 'daily' })[m] || m;
function isYesterday(d) {const y = new Date();
	y.setDate(y.getDate() - 1);
	return d === E.localDateStr(y);}
function startBotMatch() {const rt = pickRoutes();
	const seed = (Math.random() * 2 ** 31) >>> 0;
	const ghostName = FLAGS.ghosts && rt.every((id) => GHOSTS[id] && GHOSTS[id][0]) ? GHOSTS[rt[0]][0].n : null;
	startMatch(newMatch('bot', { rt, seed, opp: { kind: 'bot', name: ghostName ? ghostName + ' (recorded)' : 'Bot' }, oppRuns: botRuns(rt, seed) }));}
function practicePicker() {const li = (r) => h('li', null, h('button', { 'aria-label': `${r.start} to ${r.target}, ${r.tier === 'easy' ? 'Easy' : 'Medium'}, ${r.theme}`, on: { click: () => startMatch(newMatch('practice', { rt: [r.id], opp: { kind: 'none', label: 'practice' } })) } }, h('span', 'pair', h('span', 'ps', r.start), h('span', 'pt', r.target)), h('span', 'rm', h('span', { class: 'tag ' + r.tier[0] }, r.tier === 'easy' ? 'Easy' : 'Medium'), h('span', null, r.theme))));
	const any = () => {const pool = ROUTES.filter((r) => !store.get('seen', {})[r.id]);
		const r = (pool.length ? pool : ROUTES)[Math.floor(Math.random() * (pool.length || ROUTES.length))];
		startMatch(newMatch('practice', { rt: [r.id], opp: { kind: 'none', label: 'practice' } }));};
	mount(h('div', { class: 'screen practice' }, h('h2', null, 'Practice'), h('p', 'small', 'Every route has a known shortest path. Duels pick routes you have not played yet, so practice uses them up.'), btn('primary', 'Random new route', any), h('ul', 'picker', ROUTES.map(li)), btn('quiet', 'Home', home)));}
function startDaily() {const today = E.localDateStr();
	const daily = store.get('daily', { streak: null, results: {} });
	if (daily.results[today]) return dailyDone(daily.results[today]);
	const id = E.dailyRouteId(today, ROUTES.map((r) => r.id));
	startMatch(newMatch('daily', { rt: [id], daily: { date: today, number: E.dailyNumber(today) }, opp: { kind: 'none', label: 'daily' } }));}
function intro(m, i) {const route = RMAP.get(m.rt[i]);
	if (!route) return errorScreen('This match uses a route this version of the game does not have. Reload the page to update, then open the link again.', 'This round can’t load');
	const cfg = roundCfg(m, i);
	const L = E.TIERS[cfg.tier].L;
	pages.get(route.start).catch(() => {});
	incomingFor(route);
	const ms = matchState(m);
	const duel = m.opp.kind !== 'none';
	const oppLine = {bot: m.opp.name === 'Bot' ? 'The Bot, an average player, races this route at the same time. You see its clicks, not its path.' : `${m.opp.name} races at the pace it was recorded. You see the clicks, not the path.`, ghost: `${m.opp.name}'s recorded run replays at its real pace. You see their clicks, not their path.`, room: 'Both phones tap Ready together. The round starts on the next 10-second mark.', none: m.mode === 'first' ? (m.inviteFrom ? `${m.inviteFrom} asked for a rematch. You play first; your run is recorded and sent to them.` : 'You play first. Your run is recorded, then you send the link.') : m.mode === 'daily' ? 'Everyone gets the same route today. Your result shares without spoilers.' : 'Just you and the clock. No HP at stake.',}[m.opp.kind];
	const tier = cfg.tier === 'easy' ? 'Easy' : 'Medium';
	const solo = !duel && m.mode !== 'first';
	const hp = duel && m.mode !== 'first';
	const vbar = (x) => h('div', 'vb', h('i', { style: `width:${Math.max(0, x) / 60}%` }), h('span', null, n0(Math.max(0, x)) + ' HP'));
	const side = (cls, art, name, x, sub) => h('div', 'vs-side ' + cls, avatar(art), h('div', 'vs-id', h('b', 'nm', name), hp ? vbar(x) : h('small', null, sub)));
	const gaps = [];
	for (let k = 1; k < route.best; k++) gaps.push(h('li', { class: 'gap', 'aria-hidden': 'true' }, h('span', null, '?')));
	const fact = (k, v) => h('span', null, h('small', null, k), h('b', null, v));
	const go = btn('primary', m.mode === 'room' ? 'Ready' : 'Start round', () => (m.mode === 'room' ? roomReady(m, i) : beginRace(m, i)));
	mount(h('div', 'screen intro', h('div', 'res-h', h('button', { class: 'hbtn', 'aria-label': 'Home', on: { click: home } }, ico('home')), h('h2', { 'data-focus': true }, roundsTotal(m) > 1 ? `Round ${i + 1} of 3` : m.mode === 'daily' ? `Daily #${m.daily.number}` : 'Practice'), h('span', 'tier', tier)), h('div', 'vs', side('you', 'rabbit', m.me, ms.hpA, solo ? (m.mode === 'daily' ? 'One try today' : 'Warm-up round') : 'Your run is recorded'), h('b', { class: 'vs-x', 'aria-hidden': 'true' }, 'VS'), side('opp', solo ? 'clock' : duel ? oppArt(m.opp) : '?', solo ? 'The clock' : duel ? m.opp.name || 'Them' : 'Your friend', ms.hpB, solo ? `${fmtClock(L * 10)} to beat par ${route.best + 1}` : 'Plays after you')), h('div', 'intro-route', h('ol', { class: 'route', 'aria-label': `From ${route.start} to ${route.target}. The shortest route is ${route.best} links.` }, h('li', 'ep', h('small', null, 'Start'), h('b', 'v', route.start), route.startBlurb && h('p', 'b', plainBlurb(route.startBlurb))), gaps, h('li', 'ep tgt', ico('target'), h('small', null, 'Target'), h('b', 'v', route.target), route.targetBlurb && h('p', 'b', plainBlurb(route.targetBlurb))))), h('div', 'facts', fact('Shortest', `${route.best} links`), fact('Par', String(route.best + 1)), fact('Clock', fmtClock(L * 10)), roundsTotal(m) > 1 && fact('Damage', 'x' + cfg.mult)), h('p', 'small', oppLine), h('div', 'stack', go)));}
const oppArt = (o) => (o.kind === 'bot' ? 'robot' : o.kind === 'none' ? 'clock' : o.name || 'Them');
async function beginRace(m, i, liveState) {const route = RMAP.get(m.rt[i]);
	const cfg = roundCfg(m, i);
	markSeen(route.id);
	const incoming = await Promise.race([incomingFor(route), new Promise((r) => setTimeout(() => r(null), 2500))]);
	const opp = m.opp.kind === 'bot' || m.opp.kind === 'ghost' ? { ...m.opp, run: m.oppRuns[i] } : m.opp;
	const res = await runRace({route, tier: cfg.tier, pages, flags: FLAGS, stats, myName: m.me, opp, mode: m.mode, live: liveState || null, incoming, resolve: (titles) => wiki.resolve(titles), persist: (s) => {m.live = { ri: i, s };
			saveMatch(m);},});
	m.myRuns[i] = res.run;
	m.myStories[i] = res.stories;
	m.live = null;
	saveMatch(m);
	const r = resolveFor(m, i);
	stats.run({ mode: m.mode, route: route.id, tier: cfg.tier, round: i + 1, kind: r.a.kind, t: r.a.t, clicks: r.a.clicks, score: r.a.score, oppScore: r.b ? r.b.score : null, oppKind: m.opp.kind, path: res.run.ev.map((e) => (e[1] === 'b' ? '<' : e[3])), matchId: m.id, note: res.note || undefined });
	if (m.mode === 'room') return roomScoreEntry(m, i, res.note);
	roundResult(m, i, res.note);}
function resumeLive(m) {beginRace(m, m.live.ri, m.live.s);}
function roundResult(m, i, note) {const route = RMAP.get(m.rt[i]);
	const r = resolveFor(m, i);
	const cfg = roundCfg(m, i);
	const me = { name: m.me, cls: 'you', run: m.myRuns[i], outcome: r.a, storyFor: storyLoader(route, m.myRuns[i], m.myStories[i]), note: note ? note + ' Scores 0.' : null };
	const players = [me];
	let oppP = null;
	if (m.opp.kind === 'bot' || m.opp.kind === 'ghost') {oppP = { name: m.opp.name, cls: 'opp', run: m.oppRuns[i], outcome: r.b, storyFor: storyLoader(route, m.oppRuns[i], null) };
		players.push(oppP);}
	const ms = matchState(m);
	const solo = m.opp.kind === 'none';
	const roomOpp = m.mode === 'room' ? { name: m.opp.name || 'Them', outcome: r.b } : null;
	const oppName = (oppP && oppP.name) || (roomOpp && roomOpp.name) || '';
	const dmgLine = solo ? null : r.dmg.loser ? `${r.dmg.loser === 'a' ? 'You take' : oppName + ' takes'} ${n0(r.dmg.amount)} damage.` : 'Equal scores. No damage.';
	const after = ms.rounds[i] || { hpA: ms.hpA, hpB: ms.hpB };
	const before = i > 0 && ms.rounds[i - 1] ? ms.rounds[i - 1] : { hpA: E.HP_START, hpB: E.HP_START };
	const over = isOver(m);
	const shareRows = [{ name: m.me, run: m.myRuns[i], outcome: r.a }].concat(oppP ? [{ name: oppP.name, run: oppP.run, outcome: r.b }] : []);
	const shareText = R.shareRoundText({ roundNo: solo && m.mode !== 'first' ? 0 : i + 1, tier: cfg.tier, mult: cfg.mult, rows: shareRows, dmgText: dmgLine });
	let nextBtn;
	if (m.mode === 'daily') nextBtn = btn('primary', 'Daily result and share', () => finishDaily(m));
	else if (m.mode === 'practice') nextBtn = btn('primary', 'Another route', () => { m.done = true; saveMatch(m); practicePicker(); });
	else nextBtn = btn('primary', over ? 'Match result' : `Round ${i + 2}`, () => nextRound(m));
	const tier = cfg.tier === 'easy' ? 'Easy' : 'Medium';
	const title = solo && m.mode !== 'first' ? (m.mode === 'daily' ? `Daily #${m.daily.number}` : 'Practice') : `Round ${i + 1}`;
	const right = solo ? { name: m.mode === 'first' ? 'Your friend' : 'Par ' + (route.best + 1), score: m.mode === 'first' ? 'plays next' : '', none: true } : { name: oppName, score: n0(r.b.score) };
	const kids = [h('div', 'res-h', h('h2', { 'data-focus': true }, title), h('span', null, solo ? tier : `${tier}, x${cfg.mult} damage`)), R.bigBug({ name: m.me, score: n0(r.a.score), art: 'rabbit', won: !solo && r.dmg.loser === 'b' }, { ...right, art: m.mode === 'first' ? '?' : solo ? 'clock' : oppArt(m.opp), won: !solo && r.dmg.loser === 'a' }, solo ? '' : 'x' + cfg.mult), !solo && R.hpBars({ name: m.me, hp: after.hpA, prev: before.hpA, hit: r.dmg.loser === 'a' ? r.dmg.amount : 0 }, { name: oppName, hp: after.hpB, prev: before.hpB, hit: r.dmg.loser === 'b' ? r.dmg.amount : 0 }), dmgLine && h('p', { class: 'dmg ' + (r.dmg.loser === 'a' ? 'you' : r.dmg.loser === 'b' ? 'opp' : 'none'), role: 'status' }, dmgLine, r.dmg.loser && cfg.mult !== 1 ? h('span', null, ` The ${n0(Math.abs(r.a.score - r.b.score))} point gap, times ${cfg.mult}.`) : null), R.scoreRows(players.concat(roomOpp ? [{ name: roomOpp.name, outcome: roomOpp.outcome, note: 'Score typed in on this phone.' }] : []), route.best, FLAGS.dist2), R.pathsBlock(route, players, FLAGS), h('div', 'share', shareButtons(shareText)), h('div', 'actionbar', nextBtn),];
	mount(h('div', 'screen result', kids));}
function shareButtons(text, url) {return h('div', { class: 'btn-row' }, btn('quiet', 'Copy result', async () => { const r = await copyText(url ? text + '\n' + url : text); stats.count('copies'); toast(r ? 'Copied.' : 'Copy did not work. Select the text instead.', { kind: 'info' }); if (!r) showText(text + (url ? '\n' + url : '')); }), btn('quiet', 'Show text', () => showText(url ? text + '\n' + url : text)));}
function showText(text) {const ta = h('textarea', { class: 'share-box', readonly: true, 'aria-label': 'Share text' });
	ta.value = text;
	sheet({ title: 'Share text', body: ta, actions: [{ label: 'Close', cls: 'dark' }] });}
function matchResult(m) {m.done = true;
	saveMatch(m);
	archive(m);
	if (m.mode === 'first') return sendChallenge(m);
	if (m.mode === 'practice') return practicePicker();
	if (m.mode === 'daily') return finishDaily(m);
	const ms = matchState(m);
	if (m.mode === 'room' && ms.over && ms.by === 'draw' && !m.roomTieAsked) return roomTie(m);
	const oppName = m.opp.name || 'Them';
	const w = ms.winner === 'draw' ? 'Draw' : ms.winner === 'a' ? `${m.me} wins` : `${oppName} wins`;
	const how = ms.by === 'ko' ? `KO in round ${ms.ko.round}` : ms.by === 'hp' ? `by ${n0(Math.abs(ms.hpA - ms.hpB))} HP` : ms.by === 'time' ? 'Equal HP, faster total time' : 'Equal HP and equal time';
	const text = R.shareMatchText({ aName: m.me, bName: oppName, ms });
	const acts = [];
	if (m.mode === 'bot') acts.push(btn('primary', 'Rematch the Bot', () => { stats.count('rematchTaps'); startBotMatch(); }));
	if (m.mode === 'ghost') {const link = makeLink({ k: 'r', id: m.id, rv: RV, rt: m.rt, p1: { n: m.opp.name, runs: m.oppRuns }, p2: { n: m.me, runs: m.myRuns } });
		acts.push(btn('primary', `Send the result to ${oppName}`, () => sendLink(`My reply to your Rabbit Hole Duel: ${w}.`, link, 'reply')));
		acts.push(btn('dark', 'Rematch: you play first', () => { stats.count('rematchTaps'); startMatch(newMatch('first', { rt: pickRoutes(m.rt) })); }));}
	if (m.mode === 'room') {const link = makeLink({ k: 'r', id: m.id, rv: RV, rt: m.rt, p1: { n: m.me, runs: m.myRuns } });
		acts.push(btn('primary', 'Send my paths to them', () => sendLink('My runs from our same-room duel.', link, 'room-run')));
		acts.push(btn('dark', 'Rematch in the same room', () => { stats.count('rematchTaps'); roomCreate(m.rt); }));}
	mount(h('div', { class: 'screen match' }, h('div', 'res-h', h('h2', null, 'Match result'), h('span', null, cap(modeName(m.mode)))), champ(w, how, ms, oppArt(m.opp)), R.hpBars({ name: m.me, hp: ms.hpA }, { name: oppName, hp: ms.hpB }), roundTable(ms, m.me, oppName), roundsDetailButtons(m, (i) => roundResultView(m, i)), h('div', 'stack acts', acts, shareButtons(text), btn('quiet', 'Home', home))));
	if (ms.winner === 'a') confetti();}
function roundsDetailButtons(m, open) {return h('div', 'rounds', h('p', 'small', 'See the paths and sentences from a round:'), h('div', 'btn-row', m.myRuns.map((_, i) => btn('quiet', `Round ${i + 1}`, () => open(i)))));}
function roundResultView(m, i) {roundResult(m, i);
	const nb = document.querySelector('#app .actionbar .btn.primary');
	if (nb) nb.replaceWith(btn('primary', 'Back to match result', () => matchResult(m)));}
function roundTable(ms, a, b) {return h('table', { class: 'rtable' }, h('thead', null, h('tr', null, h('th', null, 'Round'), h('th', null, a), h('th', null, b), h('th', null, 'Damage'))), h('tbody', null, ms.rounds.map((r, i) => h('tr', null, h('td', null, String(i + 1), h('small', null, ` x${r.mult}`)), h('td', null, n0(r.sa)), h('td', null, n0(r.sb)), h('td', { class: r.dmg.loser === 'a' ? 'you' : r.dmg.loser === 'b' ? 'opp' : '' }, r.dmg.loser ? `${r.dmg.loser === 'a' ? a : b} −${n0(r.dmg.amount)}` : 'None')))));}
function makeLink(payload) {try {return linkFor(baseUrl(), payload);} catch (e) {stats.error({ msg: 'link build failed: ' + e.message, src: 'codec' });
		return null;}}
async function sendLink(text, link, kind) {if (!link) return toast('This link is too long to send. Copy your stats from Your stats and send them to Ben.', { kind: 'info' });
	stats.count('send.' + kind);
	const r = await shareOrCopy({ title: 'Rabbit Hole Duel', text, url: link });
	if (r === 'copied') toast('Link copied. Paste it into Messages.', { kind: 'info' });
	if (r === 'failed') showText(text + '\n' + link);}
function sendChallenge(m) {const link = makeLink({ k: 'c', id: m.id, rv: RV, rt: m.rt, p1: { n: m.me, runs: m.myRuns } });
	const text = `${m.me} challenges you to a Rabbit Hole Duel: 3 Wikipedia races, my runs replay against you at real pace.`;
	const row = (id, i) => {const route = RMAP.get(id);
		const sc = resolveFor(m, i).a.score;
		return h('li', null, h('button', { on: { click: () => roundResultView(m, i) } }, h('span', 'rn', `Round ${i + 1}`), h('span', 'pair', h('span', 'ps', route.start), h('span', 'pt', route.target)), h('span', 'sc', n0(sc))));};
	mount(h('div', { class: 'screen send' }, h('h2', { 'data-focus': true }, 'Send the challenge'), h('p', 'lede', 'Your three runs are recorded. When your friend opens the link, your runs replay beside them at their real pace, and they send you back the result.'), h('ul', 'sent', m.rt.slice(0, m.myRuns.length).map(row)), h('p', 'small', 'Your friend gets this message and the link:'), h('pre', 'share-box msg', text), h('div', 'grow'), h('div', { class: 'stack' }, btn('primary', 'Send challenge link', () => sendLink(text, link, 'challenge'), { 'data-link-chars': link ? link.length : '' }), h('div', 'btn-row', btn('quiet', 'Show link', () => showText(text + '\n' + link)), btn('quiet', 'Home', home)))));}
function roomCreate(prevRt) {const rt = pickRoutes(prevRt || []);
	const id = newId();
	const link = makeLink({ k: 'room', id, rv: RV, rt, host: myName() });
	const m = newMatch('room', { id, rt, opp: { kind: 'room', name: 'Them' } });
	mount(h('div', { class: 'screen room' }, h('h2', { 'data-focus': true }, 'Same room'), h('p', 'lede', 'Duel the person next to you, on two phones, on the same 3 routes.'), roundPlan(), h('ol', { class: 'steps' }, h('li', null, 'Send them this room link, by AirDrop or Messages.'), h('li', null, 'At each round, both tap Ready together. Both phones start on the same 10-second mark.'), h('li', null, 'After each round, type in the score from their screen. Either phone can keep score; both should match.')), h('div', 'grow'), h('div', { class: 'stack' }, btn('primary', 'Send room link', () => sendLink('Same-room Rabbit Hole Duel. Open this, then tap Ready together.', link, 'room')), btn('dark', 'They have the link. Go to round 1', () => startMatch(m)), btn('quiet', 'Home', home))));}
function roomReady(m, i) {const startAt = Math.ceil((Date.now() + 4000) / 10000) * 10000;
	const mark = ':' + String(new Date(startAt).getSeconds()).padStart(2, '0');
	const n = h('div', { class: 'n', 'aria-live': 'off' }, '');
	const s = h('div', 's', `Starts at ${mark} on both phones. If their phone shows a different mark, cancel and tap Ready again together.`);
	let timer;
	const cancel = h('button', { class: 'btn', on: { click: () => { clearTimeout(timer); box.remove(); } } }, 'Cancel');
	const box = h('div', { class: 'countdown', role: 'dialog', 'aria-label': 'Synced countdown' }, n, s, cancel);
	document.body.appendChild(box);
	const step = () => {const left = startAt - Date.now();
		if (left <= 0) {box.remove();
			return beginRace(m, i);}
		const secs = Math.ceil(left / 1000);
		if (n.textContent !== String(secs)) {n.textContent = String(secs);
			if (secs <= 3) document.getElementById('alert').textContent = String(secs);}
		timer = setTimeout(step, Math.min(100, left));};
	step();}
function roomScoreEntry(m, i, note) {const r = resolveFor(m, i);
	const input = h('input', { id: 'their', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', placeholder: '0 to 5,000', autocomplete: 'off' });
	const apply = (v) => {const score = Math.max(0, Math.min(5000, parseInt(String(v).replace(/\D/g, ''), 10)));
		if (!Number.isFinite(score)) return toast('Type their score, 0 to 5,000.', { kind: 'info' });
		m.roomScores[i] = { score, t: null };
		saveMatch(m);
		roundResult(m, i, note);};
	mount(h('div', { class: 'screen room-score' }, h('div', 'res-h', h('h2', { 'data-focus': true }, `Round ${i + 1}`), h('span', null, 'Same room')), R.bigBug({ name: m.me, score: n0(r.a.score), art: 'rabbit' }, { name: m.opp.name || 'Them', score: '?', none: true, art: m.opp.name || 'Them' }, ''), h('p', 'small', note || R.describe(r.a, RMAP.get(m.rt[i]).best, FLAGS.dist2)), h('label', { class: 'ask', for: 'their' }, 'What did they score? Read it off their screen.'), h('div', 'score-in', input, btn('primary', 'Apply', () => apply(input.value))), btn('quiet', 'They scored 0', () => apply('0')), h('div', 'grow')));
	input.focus();}
function roomTie(m) {m.roomTieAsked = true;
	const input = h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Their total time in seconds', placeholder: 'seconds' });
	const mine = m.myRuns.reduce((a, run, i) => a + resolveFor(m, i).a.t, 0);
	mount(h('div', { class: 'screen' }, h('h2', { 'data-focus': true }, 'Tied on HP'), h('p', null, `Lower total time wins. Yours: ${Math.round(mine / 10)} seconds. Enter theirs.`), h('div', 'score-in', input, btn('primary', 'Apply', () => { const s = parseInt(input.value, 10); m.myRuns.forEach((_, i) => m.roomScores[i] && (m.roomScores[i].t = i === 0 && Number.isFinite(s) ? s * 10 : 0)); saveMatch(m); matchResult(m); }))));}
function finishDaily(m) {const today = m.daily.date;
	const daily = store.get('daily', { streak: null, results: {} });
	const r = resolveFor(m, 0);
	if (!daily.results[today]) {daily.streak = E.updateStreak(daily.streak, today);
		daily.results[today] = { number: m.daily.number, outcome: r.a, run: m.myRuns[0], streak: daily.streak.streak, route: m.rt[0] };
		const keys = Object.keys(daily.results).sort();
		for (const k of keys.slice(0, -40)) delete daily.results[k];
		store.set('daily', daily);}
	m.done = true;
	saveMatch(m);
	dailyDone(daily.results[today]);}
function dailyDone(res) {const text = R.shareDailyText({ number: res.number, outcome: res.outcome, run: res.run, streak: res.streak });
	const route = RMAP.get(res.route);
	const now = new Date();
	const mins = Math.max(1, Math.ceil((new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now) / 60000));
	const next = mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
	mount(h('div', { class: 'screen daily' }, h('div', 'res-h', h('h2', { 'data-focus': true }, `Daily #${res.number}`), h('span', null, `${res.streak}-day streak`)), R.bigBug({ name: myName(), score: n0(res.outcome.score), art: 'rabbit' }, { name: 'Par ' + (route ? route.best + 1 : ''), score: '', none: true, art: 'clock' }, ''), h('p', 'small', route ? R.describe(res.outcome, route.best, FLAGS.dist2) : ''), h('pre', 'share-box', text), h('p', 'small', `No article titles, so it will not spoil the route for anyone. Next route in ${next}.`), res.run && h('section', { class: 'mypath', 'aria-label': 'Your path' }, h('h3', null, 'Your path'), R.pathList(R.playedEvents(res.run, res.outcome), { showStories: false })), h('div', 'grow'), h('div', { class: 'stack' }, btn('primary', 'Share result', async () => { const r = await shareOrCopy({ text }); stats.count('dailyShares'); if (r === 'copied') toast('Copied.', { kind: 'info' }); }), h('div', 'btn-row', btn('quiet', 'Copy result', async () => toast((await copyText(text)) ? 'Copied.' : 'Copy did not work. Select the text above.', { kind: 'info' })), btn('quiet', 'Home', home)))));}
function linkLanding(p) {stats.count('open.' + p.k);
	const missing = (p.rt || []).filter((id) => !RMAP.has(id));
	if (missing.length) return errorScreen('It uses routes this version of the game does not have. Reload the page to update. If it still fails, ask the sender for a new link.', 'This link needs a newer version');
	const warn = p.rv !== RV ? h('p', 'small', 'This link comes from a different version of the game. Its routes are all here, so it plays the same.') : null;
	const nameIn = h('input', { id: 'nm2', value: store.get('name', ''), maxlength: '24', placeholder: 'Shown to your rival', autocomplete: 'nickname', autocapitalize: 'words', spellcheck: 'false' });
	const saveName = () => store.set('name', nameIn.value.trim().slice(0, 24));
	if (p.k === 'r') return replyView(p);
	let title;
	let lede;
	let go;
	if (p.k === 'c') {title = `${p.p1.n} challenged you`;
		lede = `Three Wikipedia races. ${p.p1.n}'s recorded runs replay beside you at their real pace. You each start with 6,000 HP.`;
		go = () => {saveName();
			startMatch(newMatch('ghost', { id: p.id, rt: p.rt, opp: { kind: 'ghost', name: p.p1.n }, oppRuns: p.p1.runs }));};} else if (p.k === 'i') {title = `${p.from} wants a rematch`;
		lede = 'You play first this time. Afterwards you send your runs back as a challenge.';
		go = () => {saveName();
			startMatch(newMatch('first', { id: p.id, rt: p.rt, inviteFrom: p.from }));};} else if (p.k === 'room') {title = `Same room with ${p.host}`;
		lede = 'Both phones play the same 3 routes with a synced start. Tap Ready together at each round, then type in their score.';
		go = () => {saveName();
			startMatch(newMatch('room', { id: p.id, rt: p.rt, opp: { kind: 'room', name: p.host } }));};}
	mount(h('div', { class: 'screen landing' }, h('header', 'hero', scene(), logo()), h('h2', { 'data-focus': true }, title), h('p', 'lede', lede), warn, h('div', { class: 'mini-vs', 'aria-hidden': 'true' }, avatar('rabbit'), h('b', null, 'VS'), avatar(p.p1 ? p.p1.n : p.from || p.host)), h('div', 'grow'), h('div', 'me', h('label', { for: 'nm2' }, 'Your name'), nameIn), h('div', 'stack', btn('primary', 'Start', go), btn('quiet', 'Not now', home))));}
function replyView(p) {const hist = store.get('history', []).find((x) => x.id === p.id);
	let a = p.p1;
	let b = p.p2;
	if (!b && hist) b = { n: hist.me, runs: hist.myRuns };
	if (hist && b && hist.myRuns && JSON.stringify(hist.myRuns[0]) === JSON.stringify(b.runs[0])) [a, b] = [b, a];
	if (!b) return errorScreen('It holds only one player’s runs, and this phone has no matching duel. Open it on the phone that played the other side.', 'This link has only one side');
	const m = { id: p.id, mode: 'view', rt: p.rt, me: a.n, opp: { kind: 'ghost', name: b.n }, myRuns: a.runs.filter(Boolean), oppRuns: b.runs, myStories: [], roomScores: [] };
	const n = Math.min(m.myRuns.length, (b.runs || []).filter(Boolean).length);
	m.myRuns = m.myRuns.slice(0, n);
	const ms = matchState(m);
	const w = ms.winner === 'draw' ? 'Draw' : ms.winner === 'a' ? `${a.n} wins` : `${b.n} wins`;
	const how = ms.by === 'ko' ? `KO in round ${ms.ko.round}` : ms.by === 'hp' ? `by ${n0(Math.abs(ms.hpA - ms.hpB))} HP` : ms.by === 'time' ? 'Equal HP, faster total time' : ms.over ? 'Equal HP and equal time' : 'Match not finished';
	const cutNotes = [];
	for (let i = 0; i < n; i++) {const r = resolveFor(m, i);
		if (r.a.kind === 'cut') cutNotes.push(`Round ${i + 1}: ${a.n} was cut by the closing clock.`);
		if (r.b.kind === 'cut') cutNotes.push(`Round ${i + 1}: ${b.n} was cut by the closing clock.`);}
	const rival = b.n === a.n ? 'them' : b.n;
	const invite = () => {stats.count('rematchTaps');
		const link = makeLink({ k: 'i', id: newId(), rv: RV, rt: pickRoutes(p.rt), from: myName() });
		sendLink(`Rematch? You play first this time.`, link, 'invite');};
	const view = () => mount(h('div', { class: 'screen match' }, h('div', 'res-h', h('h2', null, 'Duel result'), h('span', null, p.p2 ? 'Challenge' : 'Same room')), champ(w, how, ms, b.n), R.hpBars({ name: a.n, hp: ms.hpA }, { name: b.n, hp: ms.hpB }), roundTable(ms, a.n, b.n), cutNotes.length ? h('p', 'small', cutNotes.join(' ')) : null, roundsDetailButtons(m, (i) => {roundResult(m, i);
					const nb = document.querySelector('#app .actionbar .btn.primary');
					if (nb) nb.replaceWith(btn('primary', 'Back to duel result', view));}), h('div', { class: 'stack acts' }, btn('primary', `Ask ${rival} for a rematch`, invite), h('p', 'small', `${cap(rival)} plays first next time.`), shareButtons(R.shareMatchText({ aName: a.n, bName: b.n, ms })), btn('quiet', 'Home', home))));
	view();}
function statsScreen() {const dump = stats.export({ flags: FLAGS, flagOverrides: FLAG_OVERRIDES, routes: RV, device: { ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, standalone: !!navigator.standalone }, api: wiki.stats });
	const text = JSON.stringify(dump, null, 1);
	const ta = h('textarea', { class: 'share-box', readonly: true, style: 'min-height:200px', 'aria-label': 'Stats export JSON' });
	ta.value = text;
	const d = stats.data;
	const last = d.timings.slice(-12).reverse();
	const done = d.runs.filter((r) => r.kind === 'finish');
	const best = d.runs.reduce((x, r) => Math.max(x, r.score || 0), 0);
	const tally = (num, label) => h('div', null, h('b', null, num), h('span', null, label));
	mount(h('div', { class: 'screen stats' }, h('h2', { 'data-focus': true }, 'Your stats'), h('p', 'small', 'Everything stays on this phone until you copy it.'), h('div', 'tally', tally(n0(d.runs.length), d.runs.length === 1 ? 'Round played' : 'Rounds played'), tally(n0(done.length), 'Finished'), tally(n0(best), 'Best round')), btn('primary', 'Copy stats', async () => toast((await copyText(text)) ? 'Stats copied. Paste them to Ben.' : 'Copy did not work. Open Technical details and select the text.', { kind: 'info' })), h('details', { class: 'tech' }, h('summary', null, 'Technical details'), h('p', 'small', `Build ${BUILD}, routes ${RV}. Article ready median ${dump.perf.articleReadyMedianMs ?? '-'} ms over ${dump.perf.samples} loads; cleanup median ${dump.perf.cleanupMedianMs ?? '-'} ms. Rate-limit (429) responses: ${d.rl429}. Errors: ${d.errors.length}.`), h('h3', null, 'Recent article loads'), h('pre', 'dbg', last.length ? last.map((t) => `${t.title}: ready ${t.readyMs} ms, fetch ${t.fetchMs ?? '-'} ms, cleanup ${t.cleanMs ?? '-'} ms${t.cached ? ' (cached)' : ''}`).join('\n') : 'No loads yet.'), h('h3', null, 'Errors'), h('pre', 'dbg', d.errors.length ? d.errors.slice(-15).reverse().map((e) => `${e.at} ${e.msg} ${e.src || ''}:${e.line || ''}`).join('\n') : 'No errors.'), h('h3', null, 'Flags'), h('pre', 'dbg', JSON.stringify({ flags: FLAGS, overrides: FLAG_OVERRIDES }, null, 1) + '\nOverride with ?ff=name or ?ff=name:off, for example ?ff=dist2:off,debug'), h('h3', null, 'Export'), ta), h('div', 'grow'), h('div', 'stack', btn('danger', 'Clear stats', () => sheet({ title: 'Clear your stats?', body: 'This deletes recorded rounds, timings and errors on this phone.', actions: [{ label: 'Clear stats', cls: 'danger', onClick: () => { stats.clear(); statsScreen(); } }, { label: 'Keep them', cls: 'dark' }] })), btn('quiet', 'Home', home))));}
function roundPlan() {return h('ol', { class: 'plan', 'aria-label': 'The rounds' }, E.MATCH_ROUNDS.map((c, k) => h('li', null, h('b', null, `Round ${k + 1}`), h('span', null, c.tier === 'easy' ? 'Easy' : 'Medium'), h('span', null, `x${c.mult} damage`))));}
function errorScreen(msg, title = 'This did not load') {mount(h('div', 'screen err', h('header', 'hero', scene(), logo()), h('h2', { class: 'redlink', 'data-focus': true }, title), h('p', 'lede', msg), h('div', 'grow'), h('div', 'stack', btn('primary', 'Try again', () => location.reload()), btn('quiet', 'Home', home))));}
function logo() {return h('h1', { class: 'logo', 'aria-label': 'Rabbit Hole Duel' }, h('span', null, 'Rabbit Hole'), h('span', 'd', 'Duel'));}
function scene() {const card = (x, y, r, w = 84) => `<g class="fc"><use href="#rc" x="${x}" y="${y}" width="${w}" height="${w * 0.6}" transform="rotate(${r} ${x + w / 2} ${y + w * 0.3})"/></g>`;
	return h('div', { class: 'scene', 'aria-hidden': 'true', html: `<svg viewBox="0 0 390 340" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="sk" x2="0" y2="1"><stop stop-color="#0f5866"/><stop offset=".45" stop-color="#3fa6a0"/><stop offset=".76" stop-color="#f6d6a0"/><stop offset="1" stop-color="#f5a46c"/></linearGradient><symbol id="rc" viewBox="0 0 84 50"><rect width="84" height="50" rx="9" fill="#fff"/><rect x="10" y="10" width="42" height="7" rx="3.5" fill="#14233b"/><rect x="10" y="24" width="62" height="4" rx="2" fill="#c5d0da"/><rect x="10" y="34" width="34" height="4" rx="2" fill="#1f6bff"/></symbol></defs><rect width="390" height="340" fill="url(#sk)"/><circle class="sun" cx="300" cy="228" r="44" fill="#ffe9b8"/><path d="M0 236c70-34 140-30 200-6s130-14 190-6v116H0z" fill="#a9dcc6"/><path d="M0 266c80-26 150-14 210-2s120-22 180-12v88H0z" fill="#6bbaa5"/><path d="M0 298c100-28 290-28 390 0v42H0z" fill="#22675f"/><path d="M58 232q60 40 112 76M334 214q-40 60-116 94M40 184q60 70 140 122" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9" opacity=".8"/><ellipse cx="195" cy="310" rx="88" ry="18" fill="#2f5660"/><ellipse cx="195" cy="310" rx="66" ry="13" fill="#22404a"/><ellipse cx="195" cy="310" rx="44" ry="9" fill="#0f1d26"/><g fill="#fff"><ellipse cx="186" cy="295" rx="5" ry="15" transform="rotate(-12 186 295)"/><ellipse cx="204" cy="294" rx="5" ry="15" transform="rotate(10 204 294)"/></g><path d="M151 310a44 9 0 0 0 88 0z" fill="#0f1d26"/>${card(14, 196, -9)}${card(296, 176, 8)}${card(-4, 150, -6, 56)}</svg>` });}
function champ(w, how, ms, oppArtwork) {const who = ms.winner === 'a' ? 'you' : ms.winner === 'b' ? 'opp' : 'draw';
	return h('div', { class: 'champ ' + who }, who !== 'draw' && avatar(who === 'you' ? 'rabbit' : oppArtwork), h('div', { class: 'winner', 'data-focus': true, tabindex: '-1' }, w), h('div', 'how', how), ms.by === 'ko' && h('b', 'ko', 'KO'));}
function cap(s) {return s.charAt(0).toUpperCase() + s.slice(1);}
async function boot() {try {const res = await fetch('data/routes.json', { cache: 'no-cache' });
		if (!res.ok) throw new Error('routes HTTP ' + res.status);
		const data = await res.json();
		ROUTES = data.routes;
		RV = data.version;
		RMAP = new Map(ROUTES.map((r) => [r.id, r]));} catch (e) {stats.error({ msg: 'routes failed: ' + e.message, src: 'boot' });
		return errorScreen('The list of routes did not load. Check your connection and try again.', 'The game did not load');}
	if (FLAGS.ghosts) {try {const g = await (await fetch('data/ghosts.json', { cache: 'no-cache' })).json();
			GHOSTS = g.routes || {};} catch (e) {GHOSTS = {};}}
	let payload = null;
	try {payload = parseFragment(location.hash);} catch (e) {stats.error({ msg: 'bad link: ' + e.message, src: 'codec' });
		history.replaceState(null, '', baseUrl() + location.search);
		return errorScreen('Part of it may have been cut off when it was copied, or it comes from a newer version of the game. Ask the sender for a new link.', 'This link is damaged');}
	if (payload) {history.replaceState(null, '', baseUrl() + location.search);
		const cur = store.get('match', null);
		if (cur && cur.id === payload.id && payload.k !== 'r') {if (!cur.done) return cur.live ? resumeLive(cur) : nextRound(cur);
			if (payload.k === 'c' && cur.mode === 'ghost') return matchResult(cur);}
		return linkLanding(payload);}
	const cur = store.get('match', null);
	if (cur && cur.live && !cur.done) return resumeLive(cur);
	home();}
window.addEventListener('hashchange', () => {if (/^#(c|r|i|room)=/.test(location.hash)) location.reload();});
window.__rhd = { E, store, stats, pages, get routes() { return ROUTES; }, home, startMatch, newMatch, linkFor: makeLink };
boot();
