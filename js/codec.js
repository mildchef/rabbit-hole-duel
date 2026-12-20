// Challenge, reply, invite and room links: base64url JSON in the URL fragment.
// The encoded payload is kept at or under LINK_MAX characters.

export const LINK_MAX = 4096;
export const LINK_VERSION = 1;

export function b64urlEncode(str) {const bytes = new TextEncoder().encode(str);
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));}
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64urlDecode(s) {const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
	const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return new TextDecoder().decode(bytes);}

// A run packs into one string: events joined by "|". Each event is
// <time in base 36><kind S|M|B><band digit><title>[#<link title if a redirect>].
// MediaWiki titles can never contain "|" or "#", so no escaping is needed.
// Back events drop their title (it is the previous page, rebuilt on decode).
// The end marker is F|X|C|G followed by its time in base 36.
const KIND_OUT = { s: 'S', m: 'M', b: 'B' };
const KIND_IN = { S: 's', M: 'm', B: 'b' };
function packRun(run) {const parts = run.ev.map((e) => {const head = e[0].toString(36) + KIND_OUT[e[1]] + e[2];
		if (e[1] === 'b') return head;
		return head + (e[3] || '') + (e[4] ? '#' + e[4] : '');});
	if (run.end) parts.push(run.end.k.toUpperCase() + run.end.t.toString(36));
	return parts.join('|');}
function unpackRun(str) {const stack = [];
	const ev = [];
	let end = null;
	for (const part of String(str).split('|')) {const m = /^([0-9a-z]+)([SMB])(\d)(.*)$/.exec(part);
		if (!m) {const z = /^([FXCG])([0-9a-z]+)$/.exec(part);
			if (!z) throw new Error('Bad run');
			end = { k: z[1].toLowerCase(), t: parseInt(z[2], 36) };
			continue;}
		const t = parseInt(m[1], 36);
		const k = KIND_IN[m[2]];
		const band = Number(m[3]);
		if (k === 'b') {stack.pop();
			ev.push([t, 'b', band, stack[stack.length - 1] || '']);
			continue;}
		const [title, link] = m[4].split('#');
		stack.push(title);
		ev.push(link ? [t, k, band, title, link] : [t, k, band, title]);}
	return { ev, end };}

// payload: { k: 'c'|'r'|'i'|'room', id, rv, rt: [routeIds], p1: {n, runs}, p2?: {n, runs}, ... }
export function packPayload(p) {const out = { v: LINK_VERSION, ...p };
	for (const who of ['p1', 'p2']) {if (p[who]) out[who] = { n: p[who].n, runs: (p[who].runs || []).map((r) => (r ? packRun(r) : null)) };}
	return out;}
export function unpackPayload(o) {if (!o || typeof o !== 'object' || o.v !== LINK_VERSION) throw new Error('Unsupported link version');
	const out = { ...o };
	for (const who of ['p1', 'p2']) {if (o[who]) out[who] = { n: String(o[who].n || 'Player').slice(0, 24), runs: (o[who].runs || []).map((r) => (r ? unpackRun(r) : null)) };}
	return out;}

export function encodePayload(p) {const packed = packPayload(p);
	let s = b64urlEncode(JSON.stringify(packed));
	// Over budget: blank the titles of middle moves, longest runs first, until it
	// fits. Results then show those steps as "not in link". Times, kinds and bands
	// stay, so scores do not change. Needs a pathological run (40+ clicks a round).
	for (let guard = 0; s.length > LINK_MAX && guard < 60; guard++) {let changed = false;
		for (const who of ['p1', 'p2']) {const runs = (packed[who] && packed[who].runs) || [];
			runs.forEach((r, i) => {if (!r) return;
				const parts = r.split('|');
				let n = 0;
				for (let j = parts.length - 3; j > 0 && n < 6; j--) {const m = /^([0-9a-z]+M\d)(.+)$/.exec(parts[j]);
					if (m) {parts[j] = m[1];
						n++;}}
				if (n) {runs[i] = parts.join('|');
					changed = true;}});}
		if (!changed) break;
		packed.trimmed = 1;
		s = b64urlEncode(JSON.stringify(packed));}
	if (s.length > LINK_MAX) throw new Error('Link too long');
	return s;}
export function decodePayload(s) {if (!s || s.length > LINK_MAX + 16) throw new Error('Link too long or empty');
	return unpackPayload(JSON.parse(b64urlDecode(s)));}

// Fragment forms: #c=<payload> challenge, #r= reply, #i= invite, #room= same room.
export function linkFor(baseUrl, payload) {const kind = payload.k;
	return `${baseUrl.split('#')[0]}#${kind}=${encodePayload(payload)}`;}
export function parseFragment(hash) {const m = /^#(c|r|i|room)=([A-Za-z0-9_-]+)$/.exec(hash || '');
	if (!m) return null;
	const p = decodePayload(m[2]);
	if (p.k !== m[1]) throw new Error('Link kind mismatch');
	return p;}

export function newId(rng = Math.random) {const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
	let s = '';
	for (let i = 0; i < 8; i++) s += abc[Math.floor(rng() * abc.length)];
	return s;}
