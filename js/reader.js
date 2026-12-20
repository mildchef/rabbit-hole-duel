// Builds the reader DOM for a cleaned article: title, lead, collapsible sections.
import { h } from './ui.js';
let secSeq = 0;
export function buildArticle(page, { collapse = true } = {}) {const c = page.clean;
	const art = h('article', { class: 'reader', lang: 'en' });
	art.appendChild(h('h1', { tabindex: '-1' }, page.title));
	art.appendChild(h('p', 'src', 'From Wikipedia, CC BY-SA 4.0'));
	art.appendChild(c.lead);
	for (const s of c.sections) {const id = 'sec' + ++secSeq;
		const open = !collapse;
		const btn = h('button', { 'aria-expanded': String(open), 'aria-controls': id }, s.title);
		const body = s.body;
		body.id = id;
		if (!open) body.hidden = true;
		const sec = h('section', 'sec', h('h2', s.id ? { id: s.id } : null, btn), body);
		art.appendChild(sec);}
	return art;}
export function toggleSection(btn, force) {const body = document.getElementById(btn.getAttribute('aria-controls'));
	const open = force != null ? force : btn.getAttribute('aria-expanded') !== 'true';
	btn.setAttribute('aria-expanded', String(open));
	if (body) body.hidden = !open;}
export function jumpTo(art, id) {let el = null;
	try {el = art.querySelector('#' + CSS.escape(id));} catch (e) {}
	if (!el) return false;
	const body = el.closest('.sec-body');
	if (body && body.hidden) {const btn = art.querySelector(`[aria-controls="${body.id}"]`);
		if (btn) toggleSection(btn, true);}
	const sec = el.closest('.sec');
	if (sec && el.tagName === 'H2') {const btn = sec.querySelector('h2 button');
		if (btn) toggleSection(btn, true);}
	el.scrollIntoView({ block: 'start' });
	return true;}
