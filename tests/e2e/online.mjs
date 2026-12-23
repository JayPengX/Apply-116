// The page as jaypengx.com/apply/ serves it: dist/index.html fetching its data file over HTTP, then the
// same page again with the network gone (the service worker's copies). Run after `npm run build`.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', gz: 'application/gzip', json: 'application/json', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', png: 'image/png' };
let served = [];
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
  served.push(path);
  try {
    const body = await readFile(join(dist, path));
    res.writeHead(200, { 'Content-Type': TYPES[path.split('.').pop()] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
let failures = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };
try {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__app?.D?.depts?.length > 0, null, { timeout: 30_000 });
  ok(served.some(p => /^data\/app-data\.[0-9a-f]+\.gz$/.test(p)), 'the data file is fetched once');
  ok(served.filter(p => p.startsWith('data/')).length === 1, 'and only once (the head preloads it, the page reads that)');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  // (localhost is a secure context: the service worker registers there too.)
  await page.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker.ready.then(() => true), null, { timeout: 15_000 }).catch(() => {});
  await page.reload();
  await page.waitForFunction(() => window.__app?.D?.depts?.length > 0, null, { timeout: 30_000 });
  await ctx.setOffline(true);
  await page.reload();
  const back = await page.waitForFunction(() => window.__app?.D?.depts?.length > 0, null, { timeout: 30_000 }).then(() => true, () => false);
  ok(back, 'offline, the page and its data open from the kept copies');
} finally {
  await browser.close();
  server.close();
}
if (failures) process.exit(1);
