// The one cleanup function (plan D10). The reader and verify.html both use it,
// so the links a player can tap are exactly the links the route proofs use.
import { normTitle } from './wiki.js';
import { firstSentence } from './story.js';

const NS = ['Talk', 'User', 'User talk', 'Wikipedia', 'Wikipedia talk', 'WP', 'WT', 'Project', 'Project talk', 'File', 'File talk', 'Image', 'Image talk', 'Media', 'MediaWiki', 'MediaWiki talk', 'Template', 'Template talk', 'Help', 'Help talk', 'Category', 'Category talk', 'Portal', 'Portal talk', 'Draft', 'Draft talk', 'TimedText', 'TimedText talk', 'Module', 'Module talk', 'Special', 'Book', 'Book talk', 'Education Program', 'Education Program talk', 'Gadget', 'Gadget talk', 'Gadget definition', 'Gadget definition talk', 'Topic', 'Event', 'Event talk', 'MOS', 'CAT', 'H', 'T',].map((s) => s.toLowerCase());
const NS_SET = new Set(NS);

// Not tappable, so removed whole: navboxes, sidebars, hatnotes, references,
// maintenance boxes, coordinates, authority control, images and media.
export const EXCLUDED = ['.navbox', '.navbox-styles', '.vertical-navbox', '.sidebar', '[role="navigation"]', '.navbar', '.hatnote', '.dablink', '.rellink', '.shortdescription', '.reference', 'sup.reference', '.mw-references-wrap', 'ol.references', '.reflist', '.refbegin', '.mw-cite-backlink', '.Inline-Template', '.ambox', '.tmbox', '.ombox', '.cmbox', '.fmbox', '.imbox', '.mbox-small', '.metadata', '.box-Multiple_issues', '#coordinates', '.geo-default', '.geo-multi-punct', '.coordinates', '.geo-nondefault', '.authority-control', '.portalbox', '.portal', '.sistersitebox', '.side-box', '.sister-bar', '.noprint', '.catlinks', '.printfooter', '.mw-empty-elt', '.asbox', '.stub', '.toc', '#toc', '.mw-editsection',].join(',');
const MEDIA = ['figure', '.thumb', '.gallery', 'ul.gallery', '.mw-gallery-traditional', '.mw-gallery-packed', 'img', 'picture', 'audio', 'video', 'svg', '.mw-file-element', '.infobox-image', '.infobox-caption', '[typeof="mw:File"]', '[typeof="mw:File/Thumb"]', '[typeof="mw:File/Frameless"]', '.mediaContainer', '.locmap', '.ext-phonos', '.mw-ext-score', '.mw-kartographer-maplink', '.mw-kartographer-map', '.timeline-wrapper', '.wikiquote', '.listen', '.haudio', '.multiimageinner', '.tsingle', '.trow', '.thumbinner', '.thumbcaption', 'style', 'link', 'script', 'meta', 'noscript', 'map', 'area', 'math', 'annotation',].join(',');

const DROP_SECTIONS = new Set(['References', 'Notes', 'Footnotes', 'Citations', 'Sources', 'Bibliography', 'External links', 'Further reading', 'Works cited', 'Notes and references', 'References and notes', 'Explanatory notes', 'Literature', 'Cited sources', 'General and cited sources', 'General sources', 'Primary sources', 'Secondary sources', 'Gallery', 'Image gallery', 'Citations and notes', 'Reference notes', 'Note', 'Reference', 'Endnotes', 'Informational notes', 'Specific references', 'General references', 'Works cited and further reading',].map((s) => s.toLowerCase()));

export function isNamespaced(t) {const i = t.indexOf(':');
	if (i <= 0) return false;
	return NS_SET.has(t.slice(0, i).trim().toLowerCase());}

// Returns { title, fragment } for an internal article href, or null.
export function articleFromHref(href) {const m = /^\/wiki\/([^?#]*)(#.*)?$/.exec(href || '');
	if (!m) return null;
	let t;
	try {t = normTitle(decodeURIComponent(m[1]));} catch (e) {return null;}
	if (!t || isNamespaced(t)) return null;
	return { title: t, fragment: m[2] ? m[2].slice(1) : '' };}

function unwrap(el) {const p = el.parentNode;
	if (!p) return;
	while (el.firstChild) p.insertBefore(el.firstChild, el);
	p.removeChild(el);}

function headingLevel(el) {if (el.nodeType !== 1) return 0;
	if (el.classList.contains('mw-heading')) {const h = el.querySelector('h1,h2,h3,h4,h5,h6');
		return h ? Number(h.tagName[1]) : 0;}
	return /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0;}
function headingInfo(el) {const h = el.classList.contains('mw-heading') ? el.querySelector('h1,h2,h3,h4,h5,h6') : el;
	const hl = h.querySelector('.mw-headline');
	const id = (hl && hl.id) || h.id || '';
	return { title: (h.textContent || '').replace(/\s+/g, ' ').trim(), id };}

const KEEP_ATTR = new Set(['colspan', 'rowspan', 'id', 'class', 'href', 'data-t', 'data-r', 'data-anchor', 'data-src', 'scope']);

/**
* Clean parse HTML into a reader tree.
* opts: { title, doc (target document), audit (tag source anchors to prove exclusions) }
* returns { root, lead, sections, links: Set, redirectLinks: Set, linkCount, firstSentence,
*   leadText, textLength, ms, audit? }
*/
export function cleanArticle(html, opts = {}) {const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
	const doc = opts.doc || document;
	const selfTitle = normTitle(opts.title || '');
	const parsed = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
	const src = parsed.querySelector('.mw-parser-output') || parsed.body;

	let audit = null;
	if (opts.audit) {audit = { anchors: 0, excludedAnchors: 0, flagged: new Set() };
		let i = 0;
		for (const a of src.querySelectorAll('a')) {const id = String(i++);
			a.setAttribute('data-src', id);
			audit.anchors++;
			if (a.closest(EXCLUDED) || a.closest(MEDIA)) {audit.excludedAnchors++;
				audit.flagged.add(id);}}}

	// Hidden content (sort keys, hidden spans) goes first, before styles are stripped.
	for (const el of src.querySelectorAll('[style]')) {if (/display\s*:\s*none/i.test(el.getAttribute('style'))) el.remove();}
	for (const el of src.querySelectorAll('.mwe-math-element')) {const img = el.querySelector('img[alt]');
		const txt = parsed.createElement('span');
		txt.textContent = img ? img.getAttribute('alt') : '';
		el.replaceWith(txt);}
	for (const el of src.querySelectorAll(EXCLUDED)) el.remove();
	for (const el of src.querySelectorAll(MEDIA)) el.remove();

	// Split into lead and h2 sections; drop reference-type sections at any level.
	const lead = doc.createElement('div');
	lead.className = 'lead';
	const sections = [];
	let cur = { body: lead };
	let dropLevel = 0;
	for (const node of Array.from(src.childNodes)) {const lvl = node.nodeType === 1 ? headingLevel(node) : 0;
		if (lvl) {if (dropLevel && lvl > dropLevel) continue;
			dropLevel = 0;
			const info = headingInfo(node);
			if (DROP_SECTIONS.has(info.title.toLowerCase())) {dropLevel = lvl;
				continue;}
			if (lvl <= 2) {const body = doc.createElement('div');
				body.className = 'sec-body';
				cur = { title: info.title, id: info.id, body };
				sections.push(cur);
				continue;}
			const h = doc.createElement(lvl === 3 ? 'h3' : 'h4');
			h.textContent = info.title;
			if (info.id) h.id = info.id;
			cur.body.appendChild(h);
			continue;}
		if (dropLevel) continue;
		cur.body.appendChild(node);}

	const root = doc.createElement('div');
	root.appendChild(lead);
	for (const s of sections) root.appendChild(s.body);

	// Links.
	const links = new Set();
	const redirectLinks = new Set();
	let linkCount = 0;
	for (const a of Array.from(root.querySelectorAll('a'))) {const href = a.getAttribute('href');
		const cls = a.classList;
		if (!href || cls.contains('mw-selflink') || cls.contains('selflink') || cls.contains('new') || cls.contains('extiw') || cls.contains('external')) {unwrap(a);
			continue;}
		if (href.startsWith('#')) {if (/^#cite/.test(href)) unwrap(a);
			else {a.setAttribute('data-anchor', href.slice(1));
				a.setAttribute('href', '#');}
			continue;}
		const art = articleFromHref(href);
		if (!art) {unwrap(a);
			continue;}
		if (art.title === selfTitle) {if (art.fragment) {a.setAttribute('data-anchor', art.fragment);
				a.setAttribute('href', '#');} else unwrap(a);
			continue;}
		a.setAttribute('data-t', art.title);
		if (cls.contains('mw-redirect')) {a.setAttribute('data-r', '1');
			redirectLinks.add(art.title);}
		a.setAttribute('href', '#');
		a.className = 'wl';
		links.add(art.title);
		linkCount++;}

	// Strip presentational attributes; wrap tables so they scroll on their own.
	for (const el of root.querySelectorAll('*')) {for (const at of Array.from(el.attributes)) if (!KEEP_ATTR.has(at.name)) el.removeAttribute(at.name);}
	for (const t of Array.from(root.querySelectorAll('table'))) {if (t.parentElement && t.parentElement.closest('table')) continue;
		const w = doc.createElement('div');
		w.className = t.classList.contains('infobox') ? 'tbl ibox' : 'tbl';
		t.replaceWith(w);
		w.appendChild(t);}
	for (const p of Array.from(root.querySelectorAll('p'))) {if (!p.textContent.trim() && !p.querySelector('a,b,i,span')) p.remove();}
	for (const el of Array.from(root.querySelectorAll('div,ul,ol,dl'))) {if (!el.textContent.trim()) el.remove();}
	const sectionsOut = sections.filter((s) => s.body.textContent.trim());

	const leadText = Array.from(lead.querySelectorAll(':scope > p')).map((p) => p.textContent).join(' ').replace(/\s+/g, ' ').trim();
	const firstPara = Array.from(lead.querySelectorAll(':scope > p')).find((p) => p.textContent.trim().length > 20);
	const first = firstPara ? firstSentence(firstPara.textContent) : '';
	let auditOut = null;
	if (audit) {let leaked = 0;
		for (const a of root.querySelectorAll('a[data-t]')) if (audit.flagged.has(a.getAttribute('data-src'))) leaked++;
		for (const a of root.querySelectorAll('[data-src]')) a.removeAttribute('data-src');
		auditOut = { anchors: audit.anchors, excludedAnchors: audit.excludedAnchors, leaked, tappable: linkCount };}
	const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
	return {root, lead, sections: sectionsOut.map((s) => ({ title: s.title, id: s.id, body: s.body })), links, redirectLinks, linkCount, leadText, firstSentence: first, textLength: root.textContent.replace(/\s+/g, ' ').length, ms: Math.round(t1 - t0), audit: auditOut,};}
