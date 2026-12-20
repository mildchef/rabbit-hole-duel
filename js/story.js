// Path stories: the sentence behind a link. A simple sentence split on the
// paragraph (or list item, or table cell) that holds the tapped link.

const ABBR = new Set(
  ('mr mrs ms dr st jr sr vs etc e.g i.e c ca no nos u.s u.k mt ft inc ltd co approx gen col lt sgt capt prof ' +
    'rev hon fr bros jan feb mar apr jun jul aug sep sept oct nov dec fig vol op ed eds al ave dept est govt ' +
    'pp p u.s.a d.c a.d b.c ph.d m.d b.a m.a sts cf viz lit var fl r d b n')
    .split(' ')
);

export function sentenceBounds(text) {
  const out = [];
  let start = 0;
  const re = /[.!?]+["'”’)\]]*\s+/g;
  let m;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    const next = text[end];
    if (!next || !/["'“‘(\[A-Z0-9]/.test(next)) continue;
    if (text[m.index] === '.') {
      const prev = (/(\S+)$/.exec(text.slice(start, m.index)) || ['', ''])[1].replace(/^["'(\[“‘]+/, '');
      const low = prev.toLowerCase();
      if (ABBR.has(low) || /^[A-Z]$/.test(prev) || /^([A-Za-z]\.)+[A-Za-z]?$/.test(prev)) continue;
    }
    out.push([start, m.index + m[0].trimEnd().length]);
    start = end;
  }
  if (start < text.length) out.push([start, text.length]);
  return out;
}

export function splitSentences(text) {
  return sentenceBounds(text).map(([a, b]) => text.slice(a, b).trim()).filter(Boolean);
}

const collapse = (s) => s.replace(/\s+/g, ' ');

// Returns { s, a, b }: sentence text, and where the link text sits in it.
export function sentenceAround(text, offset, linkLen, maxLen = 300) {
  const bounds = sentenceBounds(text);
  let [st, en] = bounds.find(([a, b]) => offset >= a && offset < b) || [0, text.length];
  if (offset + linkLen > en) {
    const nx = bounds.find(([a, b]) => offset + linkLen <= b && b > en);
    if (nx) en = nx[1];
  }
  let pre = collapse(text.slice(st, offset)).replace(/^\s+/, '');
  const mid = collapse(text.slice(offset, offset + linkLen));
  let post = collapse(text.slice(offset + linkLen, en)).replace(/\s+$/, '');
  const room = Math.max(40, maxLen - mid.length);
  if (pre.length + post.length > room) {
    const half = Math.floor(room / 2);
    if (pre.length > half && post.length > half) {
      pre = '…' + pre.slice(pre.length - half).replace(/^\S*\s/, '');
      post = post.slice(0, half).replace(/\s\S*$/, '') + '…';
    } else if (pre.length > half) {
      const keep = room - post.length;
      pre = '…' + pre.slice(pre.length - keep).replace(/^\S*\s/, '');
    } else {
      const keep = room - pre.length;
      post = post.slice(0, keep).replace(/\s\S*$/, '') + '…';
    }
  }
  const s = (pre + mid + post).replace(/\[\d+\]/g, '');
  const a = pre.replace(/\[\d+\]/g, '').length;
  return { s, a, b: a + mid.length };
}

// DOM: sentence for an <a> inside a cleaned article.
export function sentenceForLink(a) {
  const block = a.closest('p, li, dd, dt, td, th, caption, blockquote') || a.parentElement;
  if (!block) return null;
  const r = block.ownerDocument.createRange();
  r.setStart(block, 0);
  r.setEndBefore(a);
  const offset = r.toString().length;
  const text = block.textContent;
  const out = sentenceAround(text, offset, a.textContent.length);
  if (block.tagName === 'TD') {
    const th = block.parentElement && block.parentElement.querySelector('th');
    const label = th ? collapse(th.textContent).trim() : '';
    if (label && label.length < 60) {
      const pre = label + ': ';
      return { s: pre + out.s, a: out.a + pre.length, b: out.b + pre.length };
    }
  }
  return out;
}

export function firstSentence(text) {
  const s = splitSentences(collapse(text).replace(/\[\d+\]/g, '').trim());
  const first = s[0] || '';
  return first.length > 320 ? first.slice(0, 317).replace(/\s\S*$/, '') + '…' : first;
}
