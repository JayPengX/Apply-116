// 大學選系's icon, home-screen files and share cards, in the Orbit apps' style: a lit tile in the tool's navy, a white
// symbol with a crisp shadow, one part lit in the answer-card lime. The cards are drawn by the family's own card
// (Orbit-Core brand/marks.mjs, checked out next to this repo). Writes docs/ (the live site's folder, jaypengx.com/apply/):
//   favicon.svg, icons/*.png, manifest.webmanifest, share/{og,square,x}.jpg, share/qr.svg (the address, for the report)
// Run after changing the mark: node scripts/brand.mjs (then npm run build: the page's links carry each card's hash).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const docs = p => join(root, 'docs', p);
const req = createRequire(import.meta.url);
let pw;
for (const p of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { pw = req(p); break; } catch (e) { /* next */ } }
if (!pw) throw new Error('Playwright not found');
const { FORMATS, shareCard } = await import(join(root, '../Orbit-Core/brand/marks.mjs'));
const { qrcode } = await import(join(root, '../Orbit-Core/kit/qrcode.mjs'));

// The tool's own colours (src/styles.css: --ink #1d3f8f, the highlight #d7ea4a).
export const APPLY = { name: '大學選系', short: '大學選系', paint: ['#4f7fe0', '#1d3f8f', '#0a1838'], spot: '#d7ea4a', color: '#1d3f8f',
  pitch: { zh: '申請＋分發，落點一眼看懂' }, url: 'https://jaypengx.com/apply/' };

// A mortarboard, its tassel lit: in a 512 box, drawn in c (white), a (the lime), d (the shadow under it).
const cap = (c, a) => `<path d="M256 120 L444 202 L256 284 L68 202 Z" fill="${c}"/><path d="M150 244 V322 C150 366 362 366 362 322 V244 L256 290 Z" fill="${c}" opacity=".92"/><path d="M256 202 L398 232 V330" fill="none" stroke="${a}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><rect x="383" y="322" width="30" height="58" rx="12" fill="${a}"/><circle cx="256" cy="202" r="15" fill="${a}"/>`;
// shape: 'rounded' (a picture, a favicon), 'square' (a home-screen icon: the phone rounds it), 'maskable' (Android:
// the symbol inside the middle 80%).
export function applyIcon(shape = 'rounded') {
  const [hi, mid, lo] = APPLY.paint;
  const r = shape === 'rounded' ? 116 : 0, s = shape === 'maskable' ? 0.8 : 1, t = 256 - 256 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs><linearGradient id="ap-bg" x1="0.15" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset="0.5" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient><radialGradient id="ap-hl" cx="0.2" cy="0.05" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="512" height="512" rx="${r}" fill="url(#ap-bg)"/><rect width="512" height="512" rx="${r}" fill="url(#ap-hl)"/><g transform="translate(${t} ${t + 14}) scale(${s})"><g transform="translate(0 8)" opacity="0.2">${cap('#000', '#000')}</g>${cap('#fff', APPLY.spot)}</g></svg>`;
}

const run = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (run) {
  mkdirSync(docs('icons'), { recursive: true });
  mkdirSync(docs('share'), { recursive: true });
  const browser = await pw.chromium.launch();
  const page = await browser.newPage();
  const png = async (svg, size, file) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent"><img style="width:${size}px;height:${size}px;display:block" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`);
    await page.screenshot({ path: docs(file), omitBackground: true, type: 'png' });
  };
  writeFileSync(docs('favicon.svg'), applyIcon());
  // The address as a QR code, for the 完整報告's foot (a printed or forwarded report leads back here): one path.
  const q = qrcode(0, 'M'); q.addData(APPLY.url); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  writeFileSync(docs('share/qr.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#000"/></svg>\n`);
  await png(applyIcon(), 32, 'icons/favicon-32.png');
  await png(applyIcon('square'), 180, 'icons/apple-touch-icon.png');
  await png(applyIcon('square'), 192, 'icons/icon-192.png');
  await png(applyIcon('square'), 512, 'icons/icon-512.png');
  await png(applyIcon('maskable'), 512, 'icons/maskable-512.png');
  const card = { short: APPLY.short, icon: applyIcon(), paint: APPLY.paint, pitch: APPLY.pitch, brand: '' };
  for (const [format, { w, h, file }] of Object.entries(FORMATS)) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(shareCard(card, format), { waitUntil: 'load' });
    await page.evaluate(() => window.fitted || document.fonts.ready);
    await page.screenshot({ path: docs('share/' + file), type: 'jpeg', quality: 86 });
  }
  await browser.close();
  // Add to Home Screen: standalone, never asked for (the page offers it in 我的 only).
  writeFileSync(docs('manifest.webmanifest'), JSON.stringify({
    name: '116 大學選系', short_name: APPLY.short, description: '用學測、模考或目標分數，看個人申請和分發入學的落點。', lang: 'zh-Hant-TW',
    start_url: './', scope: './', display: 'standalone', background_color: '#000000', theme_color: APPLY.color,
    icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
  }, null, 2) + '\n');
  const ver = Object.fromEntries(Object.values(FORMATS).map(({ file }) => [file, createHash('sha1').update(readFileSync(docs('share/' + file))).digest('hex').slice(0, 8)]));
  writeFileSync(docs('share/versions.json'), JSON.stringify(ver) + '\n');
  console.log('wrote docs/ icons, manifest and share cards', ver);
}
