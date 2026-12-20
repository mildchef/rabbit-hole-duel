// Renders the home-screen icons and favicon from the two SVG sources in icons/
// with the local headless Chrome (no network, no external assets).
// Usage: node tools/make-icons.mjs [--preview reports/icons]
//   icons/icon.svg     full art: apple-touch-icon 180, manifest 192 and 512, maskable 192 and 512
//   icons/favicon.svg  simplified art for 16, 32 and 48 (favicon.ico) and browser tabs
import { launch, newPage } from './cdp.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const args = process.argv.slice(2);
const previewDir = args.includes('--preview') ? args[args.indexOf('--preview') + 1] : null;
const icon = readFileSync('icons/icon.svg', 'utf8');
const fav = readFileSync('icons/favicon.svg', 'utf8');
// Maskable: the rabbit and burrow (group fg) are scaled to 80% around the
// center so they stay inside the 80% safe circle; the scene (group bg) still
// fills the square edge to edge.
const maskable = icon.replace('<g id="fg">', '<g id="fg" transform="translate(256 262) scale(.8) translate(-256 -262)">');
if (maskable === icon) throw new Error('maskable transform did not apply');

const browser = await launch();
const out = {};
async function render(svg, size, transparent = false) {
  const page = await newPage(browser, { width: size, height: size, dpr: 1, mobile: false });
  if (transparent) await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  const html = `<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`;
  await page.goto('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  const r = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: size, height: size, scale: 1 } });
  return Buffer.from(r.data, 'base64');
}
// ICO with PNG entries (supported by every current browser).
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(([size, buf], i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8);
    head.writeUInt32LE(off, e + 12);
    off += buf.length;
  });
  return Buffer.concat([head, ...pngs.map(([, b]) => b)]);
}
try {
  const files = [
    ['icons/apple-touch-icon.png', icon, 180],
    ['icons/icon-192.png', icon, 192],
    ['icons/icon-512.png', icon, 512],
    ['icons/icon-maskable-192.png', maskable, 192],
    ['icons/icon-maskable-512.png', maskable, 512],
  ];
  for (const [path, svg, size] of files) {
    out[path] = await render(svg, size);
    writeFileSync(path, out[path]);
  }
  const small = [];
  for (const size of [16, 32, 48]) small.push([size, await render(fav, size, true)]);
  writeFileSync('favicon.ico', ico(small));
  writeFileSync('icons/favicon-32.png', small[1][1]);
  if (previewDir) {
    mkdirSync(previewDir, { recursive: true });
    for (const [size, buf] of small) writeFileSync(`${previewDir}/favicon-${size}.png`, buf);
    writeFileSync(`${previewDir}/maskable.svg`, maskable);
  }
  for (const [p, b] of Object.entries(out)) console.log(p, b.length, 'bytes');
  console.log('favicon.ico', ico(small).length, 'bytes');
} finally {
  await browser.close();
}
