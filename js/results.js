// Results: scorebug, health bars where the damage lands, each player's path as
import { h, fmtSecs, fmtElapsed, n0, avatar, ico } from './ui.js';
import { BAND_LABEL } from './engine.js';
const EMOJI = { 0: '\u{1F3AF}', 1: '\u{1F7E7}', 2: '\u{1F7E8}', 3: '⬜' };
const BACK_EMOJI = '↩️';
export function playedEvents(run, outcome) {return run.ev.filter((e) => e[0] <= outcome.t);}
export function emojiLine(run, outcome) {return playedEvents(run, outcome).slice(1).map((e) => (e[1] === 'b' ? BACK_EMOJI : EMOJI[e[2]] || EMOJI[3])).join('');}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const pathName = (name) => (name === 'You' ? 'Your path' : `${name}'s path`);
export function describe(o, best, dist2 = true) {const near = (b) => (b === 1 ? '1 link from the target' : b === 2 && dist2 ? 'about 2 links away (approximate)' : 'more than 2 links away');
	if (o.kind === 'finish') {const extra = o.clicks - best;
		const how = extra <= 0 ? 'the shortest possible' : `${extra} more than the shortest`;
		return `${plural(o.clicks, 'click')} in ${fmtSecs(o.t)}, ${how}. ${n0(o.base)} for finishing, ${n0(o.c)} for clicks, ${n0(o.tp)} for speed.`;}
	if (o.kind === 'giveup') return `Gave up at ${fmtElapsed(o.t)}. Scores 0.`;
	const how = o.kind === 'cut' ? `Cut by closing clock at ${fmtElapsed(o.t)}` : 'Time ran out';
	return `${how}, ${near(o.band)}.` + (o.band === 1 ? ' Near miss: 1,500.' : o.band === 2 && dist2 ? ' Near miss: 800.' : ' Scores 0.');}
function strip(label, run, outcome) {const evs = playedEvents(run, outcome);
	const say = evs.map((e, i) => `${i === 0 ? 'start' : e[1] === 'b' ? 'Back' : 'click ' + i}, ${BAND_LABEL[e[2]]}`).join('; ');
	const n = evs.length, per = Math.ceil(n / Math.ceil(n / 8)), rows = [];
	for (let i = 0; i < n; i += per) rows.push(h('span', null, evs.slice(i, i + per).map((e) => h('i', { class: 'b' + e[2] + (e[1] === 'b' ? ' bk' : '') }))));
	return h('span', { class: 'strip', role: 'img', 'aria-label': `${pathName(label)}: ${say}` }, rows);}
function quote(st) {if (!st || !st.s) return null;
	const a = Math.max(0, Math.min(st.a, st.s.length));
	const b = Math.max(a, Math.min(st.b, st.s.length));
	return h('q', null, st.s.slice(0, a), h('u', null, st.s.slice(a, b)), st.s.slice(b));}
export function pathList(evs, { storyFor, showStories = true, timeOf = true, near = true }) {const ol = h('ol', 'thread');
	let prev = null;
	evs.forEach((e, i) => {const b = e[2];
		const back = e[1] === 'b';
		const title = e[3] || 'Title left out of the link';
		const li = h('li', { class: 'b' + b + (back ? ' bk' : '') }, h('div', 'tl', h('span', 'ti', back ? 'Back to ' + title : title), near && i > 0 && (b === 1 || b === 2) ? h('span', 'nr', b === 1 ? '1 link away' : 'about 2 away') : null, timeOf && i > 0 ? h('span', 'tm', fmtSecs(e[0])) : null));
		if (showStories && prev && i > 0 && !back) {const slot = h('div', 'na', 'Finding the sentence with this link…');
			prev.appendChild(slot);
			Promise.resolve(storyFor ? storyFor(i, e) : null).then((st) => slot.replaceWith(quote(st) || h('div', 'na', 'That sentence has changed on Wikipedia since.'))).catch(() => slot.replaceWith(h('div', 'na', 'Could not load this sentence.')));}
		ol.appendChild(li);
		prev = li;});
	return ol;}
export function shortestEvents(route) {return route.path.map((t, i) => [0, i ? 'm' : 's', route.best - i, t]);}
export function pathsBlock(route, players, flags) {const block = (cls, title, meta, list, open) => h('details', { class: cls, open }, h('summary', null, h('span', 'pt', title), h('span', 'pm', meta)), list);
	const items = players.map((p) => {const evs = playedEvents(p.run, p.outcome);
		const clicks = evs.filter((e) => e[1] === 'm' || e[1] === 'b').length;
		return block(p.cls, pathName(p.name), plural(clicks, 'click'), pathList(evs, { storyFor: p.storyFor, showStories: flags.stories }), true);});
	items.push(block('best', 'Shortest path', plural(route.best, 'link'), pathList(shortestEvents(route), { storyFor: (i) => route.steps[i - 1] && route.steps[i - 1].s, showStories: flags.stories, timeOf: false, near: false }), false));
	return h('section', { class: 'paths', 'aria-label': 'Paths' }, items);}
export function scoreRows(players, best, dist2) {return h('div', { class: 'bd' }, players.map((p) => h('div', { class: 'row ' + (p.cls || 'opp') }, h('span', 'who', p.name), p.run ? strip(p.name, p.run, p.outcome) : null, h('span', 'how', p.note || describe(p.outcome, best, dist2)))));}
export function bigBug(left, right, mid) {const side = (p, cls) => h('div', { class: 'side ' + cls + (p.won ? ' won' : '') }, p.won && ico('crown'), p.art && avatar(p.art), h('span', 'nm', p.name), h('span', 'ck', p.score));
	return h('div', { class: 'bug big-bug' + (right.none ? ' solo' : '') }, side(left, 'you'), h('div', 'mid', mid), side(right, 'opp' + (right.none ? ' none' : '')));}
export function hpBars(a, b, max = 6000) {const pct = (x) => (x > 0 ? Math.max(3, Math.min(100, (x / max) * 100)) : 0);
	const side = (p, cls) => {const now = pct(p.hp);
		const was = p.prev != null ? pct(p.prev) : now;
		const fill = h('i', { class: 'fill', style: `width:${was}%` });
		const trail = h('i', { class: 'trail', style: `width:${was}%` });
		const hurt = was > now;
		const hit = hurt && p.hit ? h('b', { class: 'hit', style: `--at:${(was + now) / 2}%`, 'aria-hidden': 'true' }, '\u2212' + n0(p.hit)) : null;
		if (hurt) {setTimeout(() => {fill.style.width = now + '%';
				trail.style.width = now + '%';
				if (hit) hit.classList.add('on');}, 450);}
		return h('div', { class: 'hp-side ' + cls + (now && now <= 25 ? ' low' : '') }, h('div', 'hp-top', h('b', 'nm', p.name), h('span', 'val', n0(Math.max(0, p.hp)), h('small', null, ' HP')), now && now <= 25 ? h('em', null, 'Low') : null), h('div', 'bar', trail, fill, hit));};
	return h('div', { class: 'hp', role: 'group', 'aria-label': `HP: ${a.name} ${Math.max(0, a.hp)}, ${b.name} ${Math.max(0, b.hp)}` }, side(a, 'you'), side(b, 'opp'));}
export function shareRoundText({ roundNo, tier, mult, rows, dmgText }) {const head = roundNo ? `Rabbit Hole Duel, round ${roundNo} (${tier === 'easy' ? 'Easy' : 'Medium'}, x${mult})` : 'Rabbit Hole Duel practice';
	const lines = rows.map((r) => {const o = r.outcome;
		const tail = o.kind === 'finish' ? `${o.clicks} clicks, ${fmtElapsed(o.t)}` : o.kind === 'giveup' ? 'gave up' : o.band === 1 ? '1 link away' : o.band === 2 ? 'about 2 away' : 'not close';
		return [`${r.name} ${n0(o.score)}`, emojiLine(r.run, o), tail].filter(Boolean).join('  ');});
	return [head, ...lines, dmgText].filter(Boolean).join('\n');}
export function shareMatchText({ aName, bName, ms }) {const w = ms.winner === 'draw' ? `${aName} and ${bName} drew` : ms.winner === 'a' ? `${aName} beat ${bName}` : `${bName} beat ${aName}`;
	const how = ms.by === 'ko' ? ` (KO in round ${ms.ko.round})` : ms.by === 'time' ? ' (equal HP, faster total time)' : '';
	const rs = ms.rounds.map((r, i) => `R${i + 1} ${n0(r.sa)} to ${n0(r.sb)}`);
	return [`Rabbit Hole Duel: ${w}${how}`, ...rs, `Final HP ${n0(Math.max(0, ms.hpA))} to ${n0(Math.max(0, ms.hpB))}`].join('\n');}
export function shareDailyText({ number, outcome, run, streak }) {const o = outcome;
	const tail = o.kind === 'finish' ? `${o.clicks} clicks, ${fmtElapsed(o.t)}, ${n0(o.score)} points` : o.kind === 'giveup' ? 'gave up' : `${o.band === 1 ? '1 link away' : o.band === 2 ? 'about 2 links away' : 'not close'}, ${n0(o.score)} points`;
	return [`Rabbit Hole Duel daily #${number}`, [emojiLine(run, o), tail].filter(Boolean).join(' '), `Streak: ${streak} day${streak === 1 ? '' : 's'}`].join('\n');}
