// Small DOM helpers shared by the screens. attrs may be a class name string.
export function h(tag, attrs, ...kids) {const el = document.createElement(tag);
	if (tag === 'button') el.type = 'button';
	if (typeof attrs === 'string') attrs = { class: attrs };
	if (attrs) {for (const [k, v] of Object.entries(attrs)) {if (v == null || v === false) continue;
			if (k === 'class') el.className = v;
			else if (k === 'text') el.textContent = v;
			else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
			else if (k === 'html') el.innerHTML = v;
			else el.setAttribute(k, v === true ? '' : v);}}
	for (const c of kids.flat(3)) {if (c == null || c === false) continue;
		el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);}
	return el;}
export const btn = (cls, label, click, attrs) => h('button', { class: 'btn ' + cls, ...attrs, on: { click } }, label);
export const $ = (s, r = document) => r.querySelector(s);
const svg = (p, v = 64) => `<svg viewBox="0 0 ${v} ${v}" aria-hidden="true">${p}</svg>`;
const ART = {rabbit: '<g fill="#fff"><ellipse cx="23" cy="18" rx="6.5" ry="15"/><ellipse cx="41" cy="18" rx="6.5" ry="15"/><circle cx="32" cy="42" r="17"/></g><g fill="#ffb3c1"><ellipse cx="23" cy="19" rx="2.8" ry="10"/><ellipse cx="41" cy="19" rx="2.8" ry="10"/><circle cx="22" cy="47" r="3"/><circle cx="42" cy="47" r="3"/></g><g fill="#14233b"><circle cx="25.5" cy="40" r="2.8"/><circle cx="38.5" cy="40" r="2.8"/></g><path d="M29.5 46h5L32 49z" fill="#ff5d78"/>', robot: '<path d="M32 9v9" stroke="#fff" stroke-width="3"/><circle cx="32" cy="9" r="4" fill="#ffd23f"/><rect x="12" y="18" width="40" height="31" rx="10" fill="#fff"/><rect x="18" y="25" width="28" height="14" rx="7" fill="#14233b"/><g fill="#5ff3ff"><circle cx="26" cy="32" r="3.5"/><circle cx="38" cy="32" r="3.5"/></g>', clock: '<circle cx="32" cy="35" r="19" fill="#fff"/><rect x="27" y="10" width="10" height="6" rx="2" fill="#fff"/><path d="M32 24v12l8 5" stroke="#14233b" stroke-width="4" fill="none" stroke-linecap="round"/>',};
const ICO = {send: '<path d="M2.5 11.5 21.5 3 15 21.5l-3.2-7.4z"/>', room: '<rect x="2.5" y="3.5" width="8.5" height="17" rx="2.4"/><rect x="13" y="3.5" width="8.5" height="17" rx="2.4"/>', flame: '<path d="M12 1.5c1.2 4.2 6.5 6.7 6.5 13a6.5 6.5 0 0 1-13 0c0-3 1.8-5.2 3.2-6.4.2 2 1.1 3.3 2.3 3.5C11 8 10.4 4.6 12 1.5z"/>', cal: '<path d="M3 5h18v16H3zm2.5 5v8.5h13V10zM7 2h2.5v5H7zm7.5 0H17v5h-2.5z" fill-rule="evenodd"/>', target: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" fill-rule="evenodd"/>', crown: '<path d="M3 19 1.5 7l6 4.5L12 4l4.5 7.5 6-4.5L21 19z"/>', home: '<path d="M2.5 11.5 12 3l9.5 8.5H19V21h-5v-6h-4v6H5v-9.5z"/>',};
export const ico = (k) => h('span', { class: 'ic', html: svg(ICO[k], 24) });
export function avatar(kind) {const art = ART[kind];
	return h('span', { class: 'av ' + (art ? kind : 'ini'), 'aria-hidden': 'true', html: art ? svg(art) : null }, art ? null : String(kind).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?');}
export function confetti() {if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
	const R = Math.random;
	for (let i = 0; i < 26; i++) box.appendChild(h('i', { style: `--c:${['#ffd23f', '#1f6bff', '#ff3d55', '#fff', '#5fe0b0'][i % 5]};--x:${R() * 320 - 160}px;--y:${-60 - R() * 160}px;--r:${R() * 900 - 450}deg;animation-delay:${R() * 0.2}s` }));
	document.body.appendChild(box);
	setTimeout(() => box.remove(), 2200);}
export function mount(...nodes) {const app = document.getElementById('app');
	app.replaceChildren(...nodes);
	app.scrollTop = 0;
	scrollTo(0, 0);
	const f = app.querySelector('[data-focus]') || app.querySelector('h1, h2');
	if (f) {if (!f.hasAttribute('tabindex')) f.setAttribute('tabindex', '-1');
		f.focus({ preventScroll: true });}}
export function announce(msg, assertive = false) {const el = document.getElementById(assertive ? 'alert' : 'live');
	if (!el) return;
	el.textContent = '';
	setTimeout(() => (el.textContent = msg), 30);}
let toastTimer = null;
export function toast(msg, { kind = 'alert', ms = 3200 } = {}) {document.querySelectorAll('.toast').forEach((t) => t.remove());
	const t = h('div', { class: 'toast' + (kind === 'info' ? ' info' : ''), role: 'status' }, msg);
	document.body.appendChild(t);
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => t.remove(), ms);
	announce(msg, kind !== 'info');}
export function sheet({ kicker, title, body, actions = [], cls = '' }) {const prev = document.activeElement;
	const close = () => {bg.remove();
		if (prev && prev.focus) prev.focus({ preventScroll: true });};
	const box = h('div', { class: 'sheet ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title || kicker || 'Menu' }, kicker && h('div', 'k', kicker), title && h('h3', { tabindex: '-1' }, title), typeof body === 'string' ? h('p', null, body) : body, h('div', 'stack', actions.map((a) => h('button', { class: 'btn ' + (a.cls || 'quiet'), on: { click: () => { close(); a.onClick && a.onClick(); } } }, a.label))));
	const bg = h('div', { class: 'sheet-bg', on: { click: (e) => e.target === bg && close() } }, box);
	bg.addEventListener('keydown', (e) => e.key === 'Escape' && close());
	document.body.appendChild(bg);
	(box.querySelector('h3') || box.querySelector('button')).focus({ preventScroll: true });
	return close;}
export function fmtClock(ds) {const s = Math.max(0, Math.ceil(ds / 10));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;}
export function fmtElapsed(ds) {const s = Math.max(0, Math.floor(ds / 10));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;}
export function plainBlurb(s) {let out = String(s || '');
	for (let i = 0; i < 3; i++) out = out.replace(/\s*\([^()]*\)/g, '');
	return out.replace(/\s+([,.;:])/g, '$1').trim();}
export function fmtSecs(ds) {const s = ds / 10;
	if (s < 60) return `${s.toFixed(1)}s`;
	return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;}
export const n0 = (x) => Number(x).toLocaleString('en-US');
export async function copyText(text) {try {await navigator.clipboard.writeText(text);
		return true;} catch (e) {const ta = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0', readonly: true });
		ta.value = text;
		document.body.appendChild(ta);
		ta.select();
		ta.setSelectionRange(0, text.length);
		let ok = false;
		try {ok = document.execCommand('copy');} catch (e2) {}
		ta.remove();
		return ok;}}
export async function shareOrCopy({ text, url, title }) {if (navigator.share) {try {await navigator.share(url ? { title, text, url } : { title, text });
			return 'shared';} catch (e) {if (e && e.name === 'AbortError') return 'cancelled';}}
	return (await copyText(url ? `${text}\n${url}` : text)) ? 'copied' : 'failed';}
