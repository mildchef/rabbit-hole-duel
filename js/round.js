// One race: reader, HUD, play clock, clicks, Back (button, browser back and
import { TIERS, CLOSING_S, LOAD_PAUSE_CAP_S, BACKGROUND_GIVEUP_S, opponentView } from './engine.js';
import { h, toast, sheet, announce, fmtClock, fmtElapsed, plainBlurb, avatar } from './ui.js';
import { buildArticle, toggleSection, jumpTo } from './reader.js';
import { sentenceForLink } from './story.js';
const PAUSE_CAP = LOAD_PAUSE_CAP_S * 1000;
export function runRace(ctx) {return new Promise((resolve) => new Race(ctx, resolve).start());}
class Race {constructor(ctx, resolve) {this.ctx = ctx;
		this.resolve = resolve;
		this.route = ctx.route;
		this.target = ctx.route.target;
		this.targetSet = new Set([ctx.route.target, ...(ctx.route.targetRedirects || [])]);
		this.L = TIERS[ctx.tier].L * 10;
		this.opp = ctx.opp || { kind: 'none' };
		this.raceId = Math.random().toString(36).slice(2);
		const lv = ctx.live;
		this.s = lv && lv.startAt ? lv : { startAt: 0, pausedMs: 0, ev: [], stories: [], stack: [], deadline: this.L, closing: false, oppFinishSeen: false };
		this.loading = null;
		this.ended = false;
		this.histDepth = 0;
		this.ignorePops = 0;
		this.lastOneAway = false;
		this.pendingBands = new Set();}
	playDs() {if (!this.s.startAt) return 0;
		const cur = this.loading ? Math.min(Date.now() - this.loading.since, PAUSE_CAP) : 0;
		return Math.max(0, Math.floor((Date.now() - this.s.startAt - this.s.pausedMs - cur) / 100));}
	start() {this.buildChrome();
		this.onPop = (e) => this.popstate(e);
		window.addEventListener('popstate', this.onPop);
		if (this.ctx.mode === 'room') {this.onVis = () => this.visibility();
			document.addEventListener('visibilitychange', this.onVis);}
		this.pushHist(); // guard entry
		if (this.s.startAt) this.resumeRace();
		else this.firstPage();}
	buildChrome() {const c = this.ctx;
		const opp = this.opp;
		this.el = {};
		const E = this.el;
		E.myClicks = h('span', { class: 'ck', 'aria-label': 'your clicks' }, '0');
		E.myUnit = h('span', 'u', 'clicks');
		E.clock = h('span', { class: 'clock', role: 'timer', 'aria-live': 'off' }, fmtClock(this.L));
		E.clab = h('span', 'clab', 'left');
		let oppSide;
		if (opp.kind === 'bot' || opp.kind === 'ghost') {E.oppClicks = h('span', { class: 'ck', 'aria-label': 'opponent clicks' }, '0');
			E.oppUnit = h('span', 'u', 'clicks');
			E.oppStatus = h('span', 'st', 'reading');
			oppSide = h('div', 'side opp', avatar(opp.kind === 'bot' ? 'robot' : opp.name), h('span', 'nm', E.oppStatus, h('b', null, opp.name)), h('span', 'cnt', E.oppClicks, E.oppUnit));} else if (opp.kind === 'room') {E.oppStatus = h('span', 'st', 'tap when they finish');
			oppSide = h('button', { class: 'side opp btnish', on: { click: () => this.roomOppFinished() } }, avatar(opp.name || 'Them'), h('span', 'nm', h('b', null, opp.name || 'Them')), h('span', 'cnt', E.oppStatus));} else {oppSide = h('div', 'side opp none', avatar('clock'), h('span', 'nm', h('b', null, opp.label === 'daily' ? 'Daily' : 'Practice')), h('span', 'cnt', h('span', 'u', 'par'), h('span', 'ck', String(this.route.best + 1))));}
		E.bug = h('div', { class: 'bug' }, h('div', 'side you', avatar('rabbit'), h('span', 'nm', h('b', null, c.myName || 'You')), h('span', 'cnt', E.myClicks, E.myUnit)), h('div', 'mid', E.clock, E.clab), oppSide);
		E.crumbs = h('nav', { class: 'crumbs', 'aria-label': 'Your path so far' });
		E.top = h('header', 'hud-top', E.bug, E.crumbs);
		E.reader = h('div', { id: 'reader' });
		E.main = h('main', 'reader-wrap', E.reader);
		E.back = h('button', { class: 'back', disabled: true, 'aria-label': 'Back, costs a click', on: { click: () => this.backButton() } }, 'Back');
		E.tchip = h('button', { class: 'tchip', 'aria-label': 'Target: ' + this.target + '. Tap for its first sentence.', on: { click: () => this.targetSheet() } }, h('small', null, 'Target'), h('b', null, this.target));
		E.more = h('button', { class: 'more', 'aria-label': 'Round menu', on: { click: () => this.menu() } }, '⋯');
		E.bot = h('footer', 'hud-bot', E.back, E.tchip, E.more);
		const app = document.getElementById('app');
		app.replaceChildren(E.top, E.main, E.bot);
		this.ro = new ResizeObserver(() => {document.documentElement.style.setProperty('--top-h', E.top.offsetHeight + 'px');
			document.documentElement.style.setProperty('--bot-h', E.bot.offsetHeight + 'px');});
		this.ro.observe(E.top);
		this.ro.observe(E.bot);
		E.reader.addEventListener('click', (e) => this.readerClick(e));}
	async firstPage() {const page = await this.load(this.route.start, true);
		if (!page) return;
		this.s.startAt = Date.now();
		const band = this.bandOf(page);
		this.s.ev.push([0, 's', band, page.title]);
		this.s.stories.push(null);
		this.s.stack.push({ title: page.title, y: 0 });
		this.render(page, 0);
		this.refineBand(page, 0);
		this.persist();
		this.ctx.stats.count('roundsStarted');
		this.tick();}
	async resumeRace() {for (let i = 1; i < this.s.stack.length; i++) this.pushHist();
		const top = this.s.stack[this.s.stack.length - 1];
		toast('Round resumed. The clock kept running.', { kind: 'info' });
		const since = Date.now();
		this.loading = { since, title: top.title };
		const page = await this.load(top.title, true);
		this.loading = null;
		this.s.pausedMs += Math.min(Date.now() - since, PAUSE_CAP);
		if (!page) return;
		this.render(page, top.y);
		this.tick();}
	async load(title, initial) {const E = this.el;
		const old = E.reader.firstChild;
		if (old && !initial) old.classList.add('dim');
		const bar = initial ? h('div', { class: 'loadbar', role: 'status' }, h('div', 'lt', title), h('p', 't', 'Opening the article. The clock starts when it appears.'), h('div', 'skel'), h('div', 'skel s2'), h('div', 'skel'), h('div', 'skel s3')) : h('div', { class: 'loadbar float', role: 'status' }, h('span', 't', 'Opening ', h('b', null, title)), h('span', 'small', 'Clock paused'));
		const showBar = () => (initial ? E.reader.replaceChildren(bar) : document.body.appendChild(bar));
		const barTimer = initial ? (showBar(), null) : setTimeout(showBar, 120);
		try {const page = await this.ctx.pages.get(title);
			clearTimeout(barTimer);
			bar.remove();
			if (old) old.classList.remove('dim');
			return page;} catch (err) {clearTimeout(barTimer);
			bar.remove();
			this.ctx.stats.error({ msg: 'load failed: ' + title + ': ' + (err && err.message), src: 'round' });
			return new Promise((res) => {const done = (v) => {box.remove();
					if (old) old.classList.remove('dim');
					res(v);};
				const box = h('div', { class: 'errbox' + (initial ? '' : ' float'), role: 'alert' }, h('p', null, h('b', null, title + ' did not load.'), ' Check your connection and try again. The clock pauses for up to 5 seconds while a page loads.'), h('div', { class: 'btn-row' }, h('button', { class: 'btn primary', on: { click: () => done(this.load(title, initial)) } }, 'Try again'), !initial && h('button', { class: 'btn quiet', on: { click: () => done(null) } }, 'Stay here')));
				if (initial) E.reader.replaceChildren(box);
				else document.body.appendChild(box);});}}
	render(page, y) {if (!page.el) page.el = buildArticle(page, { collapse: this.ctx.flags.collapse });
		this.el.reader.replaceChildren(page.el);
		window.scrollTo(0, y || 0);
		this.updateHud();}
	bandOf(page) {if (page.title === this.target) return 0;
		for (const l of page.clean.links) if (this.targetSet.has(l)) return 1;
		if (this.ctx.flags.dist2 && this.ctx.incoming) for (const l of page.clean.links) if (this.ctx.incoming.has(l)) return 2;
		return 3;}
	refineBand(page, evIndex) {const band = this.s.ev[evIndex][2];
		if (band <= 1 || !page.clean.redirectLinks.size || !this.ctx.resolve) return;
		const job = this.ctx.resolve([...page.clean.redirectLinks]).then((m) => {let b = band;
				for (const v of m.values()) {if (v === this.target) b = 1;
					else if (b === 3 && this.ctx.flags.dist2 && this.ctx.incoming && v && this.ctx.incoming.has(v)) b = 2;}
				if (b < band && this.s.ev[evIndex]) {this.s.ev[evIndex][2] = b;
					this.persist();}}).catch(() => {}).finally(() => this.pendingBands.delete(job));
		this.pendingBands.add(job);}
	readerClick(e) {const a = e.target.closest('a');
		if (a) {e.preventDefault();
			if (a.hasAttribute('data-t')) this.tapLink(a.getAttribute('data-t'), a);
			else if (a.hasAttribute('data-anchor')) jumpTo(this.el.reader.firstChild, a.getAttribute('data-anchor'));
			return;}
		const btn = e.target.closest('.sec h2 button');
		if (btn) toggleSection(btn);}
	async tapLink(title, el) {if (this.ended || this.loading) return;
		const t = this.playDs();
		const story = this.ctx.flags.stories ? sentenceForLink(el) : null;
		const cur = this.s.stack[this.s.stack.length - 1];
		if (this.targetSet.has(title)) {this.addMove(t, 0, this.target, title, story);
			return this.finish('f', t);}
		const since = Date.now();
		this.loading = { since, title };
		const page = await this.load(title, false);
		const pause = Math.min(Date.now() - since, PAUSE_CAP);
		this.loading = null;
		this.s.pausedMs += pause;
		if (this.ended) return;
		if (!page) return;
		const timing = { title: page.title, cached: page.hits > 1, fetchMs: page.hits > 1 ? null : page.fetchMs, cleanMs: page.hits > 1 ? null : page.cleanMs, at: Date.now() };
		if (page.title === this.target) {this.addMove(t, 0, this.target, title, story);
			return this.finish('f', t);}
		if (page.title === cur.title) return this.updateHud(); // a redirect back to this page: no move
		cur.y = window.scrollY;
		const band = this.bandOf(page);
		this.addMove(t, band, page.title, title, story);
		this.s.stack.push({ title: page.title, y: 0 });
		this.pushHist();
		this.render(page, 0);
		timing.readyMs = Date.now() - since;
		this.ctx.stats.timing(timing);
		this.refineBand(page, this.s.ev.length - 1);
		this.persist();
		this.tick();}
	addMove(t, band, title, linkTitle, story) {const e = [t, 'm', band, title];
		if (linkTitle && linkTitle !== title) e.push(linkTitle);
		this.s.ev.push(e);
		this.s.stories.push(story || null);}
	backButton() {if (this.ended || this.loading || this.s.stack.length < 2) return;
		if (this.histDepth > 1) history.back();
		else this.goBack();}
	async goBack() {if (this.ended || this.s.stack.length < 2) return;
		if (this.loading) return;
		const t = this.playDs();
		const popped = this.s.stack.pop();
		const prev = this.s.stack[this.s.stack.length - 1];
		const since = Date.now();
		this.loading = { since, title: prev.title };
		const page = await this.load(prev.title, false);
		this.loading = null;
		this.s.pausedMs += Math.min(Date.now() - since, PAUSE_CAP);
		if (this.ended) return;
		if (!page) {this.s.stack.push(popped);
			this.pushHist();
			return;}
		const prevEv = [...this.s.ev].reverse().find((e) => e[3] === page.title && e[1] !== 'b');
		this.s.ev.push([t, 'b', prevEv ? prevEv[2] : this.bandOf(page), page.title]);
		this.s.stories.push(null);
		this.render(page, prev.y);
		this.persist();
		this.tick();}
	pushHist() {this.histDepth++;
		history.pushState({ rhd: this.raceId, d: this.histDepth }, '');}
	popstate(e) {if (this.ignorePops > 0) {this.ignorePops--;
			return;}
		if (this.ended) return;
		const d = e.state && e.state.rhd === this.raceId ? e.state.d : 0;
		if (d > this.histDepth) {this.ignorePops++;
			history.go(this.histDepth - d);
			return;}
		const steps = this.histDepth - d;
		this.histDepth = d;
		if (d < 1) {this.pushHist();
			if (this.s.stack.length > 1) this.goBack();
			return;}
		for (let i = 0; i < steps; i++) this.goBack();}
	tick() {clearTimeout(this.timer);
		if (this.ended) return;
		const t = this.playDs();
		if (this.opp.run) this.feed(t);
		if (t >= this.s.deadline) return this.finish(this.s.closing ? 'c' : 'x', this.s.deadline);
		const left = this.s.deadline - t;
		this.el.clock.textContent = fmtClock(left);
		this.el.bug.classList.toggle('closing', this.s.closing);
		this.el.clab.textContent = this.s.closing ? 'closing' : 'left';
		if (left <= 300 && !this.warned30) {this.warned30 = true;
			announce('30 seconds left');}
		this.timer = setTimeout(() => this.tick(), 200);}
	feed(t) {const v = opponentView(this.opp.run, t);
		const name = this.opp.name;
		this.el.oppClicks.textContent = String(v.clicks);
		this.el.oppUnit.textContent = v.clicks === 1 ? 'click' : 'clicks';
		this.el.oppStatus.textContent = v.status === 'finished' ? 'finished ' + fmtElapsed(v.endT) : v.status;
		if (v.status === 'finished' && !this.s.oppFinishSeen) {this.s.oppFinishSeen = true;
			const dl = Math.min(this.L, v.endT + CLOSING_S * 10);
			if (dl < this.s.deadline) {this.s.deadline = dl;
				this.s.closing = dl < this.L;}
			toast(`${name} finished in ${fmtElapsed(v.endT)} with ${v.clicks} clicks.` + (this.s.closing ? ' You have 60 seconds.' : ''));
			this.persist();} else if (v.status !== 'reading' && v.status !== 'finished' && !this.s.oppEndSeen) {this.s.oppEndSeen = true;
			toast(`${name} ${v.status}.`, { kind: 'info' });}
		if (v.oneAway && !this.lastOneAway) {toast(`${name} is one link away`);
			const side = this.el.bug.querySelector('.side.opp');
			side.classList.remove('flash');
			void side.offsetWidth;
			side.classList.add('flash');}
		this.lastOneAway = v.oneAway;}
	roomOppFinished() {if (this.ended || this.s.oppFinishSeen) return;
		sheet({title: 'Did they finish?', body: 'You will have 60 seconds left, at most.', actions: [{label: 'Yes, start 60 seconds', cls: 'primary', onClick: () => {const dl = Math.min(this.L, this.playDs() + CLOSING_S * 10);
						this.s.oppFinishSeen = true;
						if (dl < this.s.deadline) {this.s.deadline = dl;
							this.s.closing = dl < this.L;}
						this.el.oppStatus.textContent = 'finished';
						toast('Closing clock: 60 seconds.');
						this.persist();},}, { label: 'Not yet' },],});}
	visibility() {if (document.hidden) this.hiddenAt = Date.now();
		else if (this.hiddenAt && Date.now() - this.hiddenAt > BACKGROUND_GIVEUP_S * 1000) this.finish('g', this.playDs(), 'App was in the background for more than 20 seconds.');}
	updateHud() {const E = this.el;
		const clicks = this.s.ev.filter((e) => e[1] === 'm' || e[1] === 'b').length;
		E.myClicks.textContent = String(clicks);
		E.myUnit.textContent = clicks === 1 ? 'click' : 'clicks';
		E.back.disabled = this.s.stack.length < 2;
		E.crumbs.replaceChildren(...this.s.stack.map((p, i) => h('span', i === this.s.stack.length - 1 ? { class: 'cur', 'aria-current': 'page' } : null, p.title)));
		E.crumbs.scrollLeft = E.crumbs.scrollWidth;}
	targetSheet() {sheet({title: this.target, cls: 'target', body: plainBlurb(this.route.targetBlurb), actions: [{ label: 'Back to reading', cls: 'dark' }],});}
	menu() {const acts = [{ label: 'Open all sections', onClick: () => this.el.reader.querySelectorAll('.sec h2 button').forEach((b) => toggleSection(b, true)) }, { label: 'Close all sections', onClick: () => this.el.reader.querySelectorAll('.sec h2 button').forEach((b) => toggleSection(b, false)) },];
		if (this.opp.kind === 'room') acts.push({ label: 'They finished: start closing clock', onClick: () => this.roomOppFinished() });
		acts.push({ label: 'Give up this round', cls: 'danger', onClick: () => this.confirmGiveUp() });
		acts.push({ label: 'Keep playing', cls: 'dark' });
		sheet({ title: 'The clock is still running', actions: acts });}
	confirmGiveUp() {sheet({title: 'Give up this round?', body: 'You score 0 for this round.', actions: [{ label: 'Give up', cls: 'danger', onClick: () => this.finish('g', this.playDs()) }, { label: 'Keep playing', cls: 'dark' },],});}
	persist() {if (this.ctx.persist) this.ctx.persist(this.s);}
	async finish(kind, t, note) {if (this.ended) return;
		this.ended = true;
		clearTimeout(this.timer);
		window.removeEventListener('popstate', this.onPop);
		if (this.onVis) document.removeEventListener('visibilitychange', this.onVis);
		if (this.ro) this.ro.disconnect();
		document.querySelectorAll('.sheet-bg, .toast, .loadbar.float, .errbox.float').forEach((x) => x.remove());
		if (this.histDepth > 0) {const n = this.histDepth;
			this.histDepth = 0;
			history.go(-n);}
		if (this.pendingBands.size) await Promise.race([Promise.all([...this.pendingBands]), new Promise((r) => setTimeout(r, 3000))]);
		const run = { ev: this.s.ev, end: { k: kind, t } };
		this.persist();
		this.resolve({ run, stories: this.s.stories, note });}}
