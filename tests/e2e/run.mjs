// Browser tests for the built single-file page (offline.html). Run after `npm run build`: node tests/e2e/run.mjs
// Uses Playwright's Chromium. Every network request is blocked to prove the page works offline.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const URL_ = process.env.URL || pathToFileURL(join(root, 'dist', 'offline.html')).href; // (the one-file download; tests/e2e/online.mjs: index.html and its data file over HTTP)
const SHOTS = process.env.SHOTS || join(root, 'build', 'shots');
mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓ ' + msg); else { failures++; console.log('  ✗ ' + msg); } };
// 落點 labels as students see them (internal keys 穩 適中 衝 難 不符 無資料)
const TIER_ORDER = ['穩過', '應該過', '邊緣', '機會低', '過不了', '看不出'];

async function newPage(browser, ctxOpts = {}) {
  const ctx = await browser.newContext({ acceptDownloads: true, ...ctxOpts });
  const external = [];
  if (!process.env.URL) await ctx.route(/^https?:/, r => { external.push(r.request().url()); r.abort(); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  return { ctx, page, errors, external };
}
// Scores are entered on 15-cell sliders on the 我的成績 page: click (or tap) the cell for the wanted 級分.
async function setSlider(page, sel, v, touch) {
  const t = page.locator(sel);
  await t.evaluate(e => e.scrollIntoView({ block: 'center' }));
  const b = await t.boundingBox();
  const n = Number(await t.getAttribute('data-max'));
  const x = b.x + ((v - 0.5) * b.width) / n, y = b.y + b.height / 2;
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
  await page.waitForTimeout(80);
}
async function setScores(page, s, touch) {
  for (const [k, v] of Object.entries(s)) {
    if (k === '聽') await page.click(`.view:not([hidden]) [data-listen="${v}"]`);
    else await setSlider(page, `.view:not([hidden]) [data-slider="${k}"]`, v, touch);
  }
}
const scores = page => page.evaluate(() => window.__app.st().scores);
// Five places in the tab bar (首頁 找校系 志願 練習 我的); 怎麼進步 and 時程與規則 are pages under 練習 and 我的.
const PLACES = ['home', 'explore', 'plan', 'exam', 'scores'];
async function go(page, tab) {
  if ((await page.locator('#ctxSheet').evaluate(d => d.open))) await page.click('#ctxSheet [data-act="ctxClose"]');
  if (PLACES.includes(tab)) await page.click(`${(await page.locator('#bottomnav').isVisible()) ? '#bottomnav' : '#tabs'} [data-tab="${tab}"]`);
  else await page.evaluate(t => { location.hash = '#' + t; }, tab);
  await page.waitForFunction(t => !document.querySelector('#view-' + t).hidden, tab);
}

// Text that should never break: short labels (buttons, chips, pills, headings…) running onto a second line, and
// sentences whose last line is only 1–3 characters. Runs in the page.
function layoutIssues() {
  const out = [];
  // wider than the device: older Chromium then widens the layout viewport and fixed bars drift off the finger
  if (document.documentElement.scrollWidth > screen.width + 1) out.push(`page ${document.documentElement.scrollWidth}px wide on a ${screen.width}px screen`);
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('[hidden], dialog:not([open]), details:not([open]) > :not(summary)'); };
  const tops = node => { const rg = document.createRange(); rg.selectNodeContents(node); const t = []; for (const r of rg.getClientRects()) { if (r.width < 0.5) continue; const m = Math.round(r.top + r.height / 2); if (!t.some(x => Math.abs(x - m) < 6)) t.push(m); } return t; };
  for (const el of document.querySelectorAll('button, .chip, .pill, .tab, .lg, .afchip, .sg small, .tag, .delta, th, h1, h2, h3, summary, .sc-h b, .ctx-lab, .rv-k, .srow-l, .hc .to, .pt, .rm-facts span, .s-d span, .dn .nm')) {
    if (!vis(el)) continue;
    for (const t of el.childNodes) if (t.nodeType === 3 && t.textContent.trim().length > 1 && tops(t).length > 1) out.push('wrap "' + t.textContent.trim().slice(0, 20) + '"');
  }
  for (const el of document.querySelectorAll('p, li, dd, .hint, .sub, .step-d, .ctx-note')) {
    if (!vis(el) || /flex|grid/.test(getComputedStyle(el).display) || [...el.children].some(c => /block|flex|grid|table/.test(getComputedStyle(c).display))) continue;
    const rg = document.createRange(); rg.selectNodeContents(el);
    const rects = [...rg.getClientRects()].filter(r => r.width > 0.5);
    const t = tops(el); if (t.length < 2) continue;
    const last = Math.max(...t), w = rects.filter(r => Math.abs(r.top + r.height / 2 - last) < 6).reduce((a, r) => a + r.width, 0);
    if (w < parseFloat(getComputedStyle(el).fontSize) * 3.6) out.push('orphan "…' + el.innerText.trim().slice(-12) + '"');
  }
  return [...new Set(out)];
}

const browser = await chromium.launch();
try {
  console.log('desktop flow');
  {
    const { ctx, page, errors, external } = await newPage(browser, { viewport: { width: 1360, height: 900 } });
    const t0 = Date.now();
    await page.goto(URL_);
    await page.waitForSelector('#home .ob .track');
    ok(Date.now() - t0 < 5000, `loads in ${Date.now() - t0} ms`);
    ok((await page.locator('#home .ob .track').count()) === 6, 'first visit opens 首頁 on the three steps, scores on an answer card');
    // its own icon and share cards: every file the head points to is there, at the size it says (a phone's home screen, a chat's link preview)
    const head = await page.evaluate(() => ({
      links: [...document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')].map(l => l.getAttribute('href')),
      og: [...document.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')].map(m => [m.getAttribute('property') || m.getAttribute('name'), m.getAttribute('content')]),
    }));
    const PUB = 'https://jaypengx.com/apply/';
    const local = u => join(root, 'dist', u.replace(PUB, '').split('?')[0]);
    const pngSize = f => { const b = readFileSync(f); return b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
    const jpgSize = f => { const b = readFileSync(f); for (let i = 2; i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return null; };
    const man = JSON.parse(readFileSync(local('manifest.webmanifest'), 'utf8'));
    const ogImg = head.og.find(([k]) => k === 'og:image')[1];
    ok(head.links.length >= 3 && head.links.every(h => existsSync(local(h)))
      && String(pngSize(local('icons/apple-touch-icon.png'))) === '180,180'
      && man.display === 'standalone' && man.icons.every(i => String(pngSize(local(i.src))) === i.sizes.replace('x', ','))
      && ogImg.startsWith(PUB + 'share/og.jpg?v=') && String(jpgSize(local(ogImg))) === '1200,630'
      && head.og.every(([, u]) => existsSync(local(u))), `大學選系 has its icon, home-screen manifest and share cards, each file there at its size (${head.links.length} links, ${head.og.length} images)`);
    await page.click('#home [data-act="obDone"]');
    ok((await page.locator('#home .h-sum.empty').count()) === 1 && (await page.evaluate(() => window.__app.st().ob)) === 1, '略過 leaves the steps for good; 首頁 asks for scores');
    await go(page, 'explore');
    await page.waitForSelector('.row');
    ok((await page.locator('#list .row[data-code]').count()) === 50, 'first page shows 50 departments before scores');
    ok(await page.locator('#overview .start').isVisible(), '找校系 without scores says to enter them');
    ok((await page.locator('#rail #scorePanel').count()) === 0 && (await page.locator('#rail #filterPanel').count()) === 1, '找校系 sidebar holds only the filters');
    ok(/另有 \d+ 個特殊組別/.test(await page.locator('#overview').innerText()), 'says how many special groups are left out');

    // scores live on their own page
    await go(page, 'scores');
    await page.waitForSelector('#scorePanel [data-slider]');
    ok((await page.locator('.srccard[data-src="test"]').getAttribute('aria-pressed')) === 'true', '學測級分 is the source in use');
    await setScores(page, { 國: 12 });
    ok(await page.locator('#scores .result-card').isVisible(), 'the result shows on the scores page as soon as there is a score');
    await setScores(page, { 英: 15, 數B: 1, 社: 13, 聽: 'A' });
    const s = await scores(page);
    ok(s.國 === '12' && s.英 === '15' && s.數B === '1' && s.社 === '13' && s.聽 === 'A', 'sliders set the scores: ' + JSON.stringify(s));
    // keyboard: arrow keys move one 級分
    await page.locator('#scorePanel [data-slider="社"]').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(450);
    ok((await scores(page)).社 === '12', 'arrow key lowers a score');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
    ok((await scores(page)).社 === '13', 'arrow key raises a score');
    await page.click('#scores .result-card [data-tab="explore"]');
    await page.waitForSelector('#view-explore:not([hidden]) .row');
    ok((await page.locator('#scorePill').textContent()).replace(/\s/g, '').includes('國12英15數B1社13'), 'the header pill shows which scores the 落點 use');

    await page.click('#filterPanel [data-group="法政"]');
    const ov = await page.locator('#overview').innerText();
    ok(ov.includes('法政') && /穩過\s*\d+/.test(ov) && /應該過\s*\d+/.test(ov), 'overview shows the scope and tier counts');
    const pills = (await page.locator('#list .row .pill').allTextContents()).map(x => x.trim()); // rows off screen skip layout, so read text, not innerText
    ok(pills.length > 10 && pills.every(p => TIER_ORDER.includes(p)), 'rows show the labels (穩過、應該過…): ' + [...new Set(pills)].join(' '));
    ok((await page.locator('#list .row .pill .sig').count()) === pills.length, 'every label carries its signal icon');
    // a row may carry two labels (申請一階, 分發); it is placed by the better one
    const BEST = ['穩過', '應該過', '邊緣', '機會低', '看不出', '過不了'];
    const rowBest = (await page.locator('#list .row').evaluateAll(rs => rs.map(r => [...r.querySelectorAll('.pill')].map(p => p.textContent.trim())))).map(ps => ps.map(p => BEST.indexOf(p)).reduce((a, b) => Math.min(a, b), 9));
    ok(!rowBest.includes(BEST.indexOf('過不了')), '過不了 hidden by default');
    const TI = ['穩過', '應該過', '邊緣', '機會低', '過不了', '看不出'];
    ok(rowBest.every((b, i) => i === 0 || TI.indexOf(BEST[rowBest[i - 1]]) <= TI.indexOf(BEST[b])), 'sorted by the better path');

    // 第二階段 filters: one 學測-share choice at a time, plus 甄試 chips whose counts match the list they produce
    const spOf = await page.evaluate(() => Object.fromEntries(window.__app.D.depts.map(d => [d.c, d.sp])));
    const listed = () => page.locator('#list .row[data-code]').evaluateAll(els => els.map(e => e.dataset.code));
    const ovCount = async () => Number((await page.locator('#overview h2 b').innerText()).replace(/,/g, ''));
    await page.click('#filterPanel [data-sat="light"]');
    let shown = await listed();
    ok(shown.length > 0 && shown.every(c => spOf[c] <= 20), `學測佔二階 20% 以下 keeps only those (${shown.length})`);
    ok((await page.locator('#activeFilters').innerText()).includes('學測佔二階 20% 以下'), 'the 學測-share choice shows as an active filter');
    await page.click('#filterPanel [data-sat="none"]');
    ok((await page.locator('#filterPanel [data-sat="light"]').getAttribute('aria-pressed')) === 'false', 'only one 學測-share choice at a time');
    shown = await listed();
    ok(shown.length > 0 && shown.every(c => spOf[c] === 0) && (await page.locator('#list .row .r-meta').first().innerText()).includes('不計學測'), '不計學測 rows say so');
    await page.click('#filterPanel [data-sat="none"]');
    ok((await page.evaluate(() => window.__app.st().f.sat)) === 'all', 'pressing the chosen share again clears it');
    for (const k of ['noVisit', 'noInterview']) {
      const n = Number(await page.locator(`#filterPanel [data-st2="${k}"] .n`).innerText());
      await page.click(`#filterPanel [data-st2="${k}"]`);
      ok(n > 0 && (await ovCount()) === n, `${k} chip count matches the result (${n})`);
    }
    await page.click('#filterPanel [data-st2="noVisit"]');
    await page.click('#filterPanel [data-st2="noInterview"]');
    ok((await page.evaluate(() => window.__app.st().f.st2.length)) === 0, '甄試 chips toggle off');

    // show 不符 and check NTU law is blocked by 數B 檢定
    await page.click('#overview [data-tier="不符"]');
    ok((await page.locator('#overview [data-tier="不符"]').getAttribute('aria-pressed')) === 'true', 'legend toggles a tier');
    // the headline counts the 落點 picked, the same as the list (Jay 12-09: the total read as misleading)
    const picked = async () => (await page.$$eval('#overview .legend [data-tier][aria-pressed="true"] b', bs => bs.reduce((n, b) => n + Number(b.textContent.replace(/,/g, '')), 0)));
    ok((await ovCount()) === (await picked()), `headline = the tiers picked (${await ovCount()})`);
    await page.click('#overview [data-tier="穩"]');
    ok((await ovCount()) === (await picked()) && (await page.locator('#overview .ov-of').count()) === 1, 'hiding 穩過 drops it from the headline, the total beside it');
    await page.click('#overview [data-tier="穩"]');
    await page.fill('#q', '臺灣大學 法律');
    await page.waitForTimeout(400);
    const why = await page.locator('#list .row').first().innerText();
    ok(why.includes('過不了') && why.includes('數學B'), 'NTU law blocked by 數B 檢定');
    // school names stuck to a 系, 台 for 臺, and 系 abbreviations
    for (const [q, want] of [['東吳法律', '東吳大學法律學系'], ['台大法律', '臺灣大學法律學系'], ['政大外交', '政治大學外交學系']]) {
      await page.fill('#q', q);
      await page.waitForTimeout(400);
      const first = await page.evaluate(() => { const r = document.querySelector('#list .row .r-title'); return r ? r.textContent : ''; });
      ok(first.includes(want), `search「${q}」finds ${want} first (${first})`);
    }
    await page.fill('#q', '');
    await page.waitForTimeout(400);

    // detail drawer
    await page.locator('#list .row .r-title').first().click();
    await page.waitForSelector('#detail[open]');
    const dtxt = await page.locator('#dBody').innerText();
    ok(dtxt.includes('第一階段') && dtxt.includes('第二階段'), 'detail shows both stages');
    ok(dtxt.includes('115'), 'detail labels the 115 reference year');
    const lead = (await page.locator('#dBody .s2lead').innerText()).replace(/\u00a0/g, ' ');
    ok(/學測佔二階總成績 [\d.]+%|二階總成績不計學測/.test(lead) && /約 [\d.]+ 取 1/.test(lead), 'detail sums up the 二階 total and people per seat: ' + lead.slice(0, 40));
    ok((await page.locator('#dBody .rg').count()) >= 3, '審查資料 grouped by type');
    await page.screenshot({ path: join(SHOTS, 'desktop-detail.png') });
    await page.click('#dClose');
    await page.waitForFunction(() => !document.querySelector('#detail').open);

    // build a plan of 6 with the first six results
    const codes = await page.locator('#list .row[data-code]').evaluateAll(els => els.slice(0, 7).map(e => e.dataset.code));
    for (const c of codes.slice(0, 6)) {
      await page.locator(`#list .row[data-code="${c}"] .r-title`).click();
      await page.click(`#dFoot [data-plan="${c}"]`);
      await page.click('#dClose');
    }
    await page.locator(`#list .row[data-code="${codes[6]}"] .r-title`).click();
    await page.click(`#dFoot [data-plan="${codes[6]}"]`);
    ok((await page.locator('#toast').innerText()).includes('6 個'), 'seventh choice is refused');
    await page.click('#dClose');
    ok((await page.locator('#tabs [data-plancount]').innerText()) === '6/6', 'plan counter 6/6');

    await page.click('#tabs [data-tab="plan"]');
    ok((await page.locator('#planList li[data-code]').count()) === 6, 'plan tab lists 6');
    ok((await page.locator('#plan .cal > li').count()) > 3, 'plan calendar rendered');
    ok((await page.locator('#plan .check').count()) > 2, 'plan checks rendered');
    await page.click('#plan [data-pt="prep"]');
    ok((await page.locator('#prep .cbars li').count()) === 6, '準備清單 shows a score-mix bar per 志願');
    // each matrix row's count matches its dots, and the P row agrees with the 系' own 審查資料 lists
    const mx = await page.evaluate(() => {
      const D = window.__app.D;
      const by = Object.fromEntries(D.depts.map(d => [d.c, d]));
      const rows = [...document.querySelectorAll('#prep .rmx tbody tr:not(.gh)')];
      const pRow = rows.find(r => r.querySelector('.cd') && r.querySelector('.cd').textContent === 'P');
      const wantP = window.__app.st().plan.filter(c => /學習歷程自述\([^)]*P/.test(by[c].rv || '')).length;
      return { rows: rows.length, consistent: rows.every(r => +r.querySelector('.cnt').textContent === r.querySelectorAll('.dot').length), p: pRow ? +pRow.querySelector('.cnt').textContent : -1, wantP };
    });
    ok(mx.rows > 5 && mx.consistent, `審查資料 matrix counts match its dots (${mx.rows} rows)`);
    ok(mx.p === mx.wantP, `P 就讀動機 row matches the 系 lists (${mx.p} of 6)`);
    await page.click('#plan [data-pt="plan"]');
    const first = await page.locator('#planList li[data-code]').first().getAttribute('data-code');
    await page.click(`#planList [data-down="${first}"]`);
    ok((await page.locator('#planList li[data-code]').nth(1).getAttribute('data-code')) === first, 'move down works');
    // drag the number of the third 志願 to the top
    await page.locator('#planList').evaluate(e => e.scrollIntoView({ block: 'start' }));
    const lastCode = await page.locator('#planList li[data-code]').nth(2).getAttribute('data-code');
    const h = await page.locator(`#planList [data-drag="${lastCode}"]`).boundingBox(), top = await page.locator('#planList li[data-code]').first().boundingBox();
    await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 - ((h.y - top.y + 10) * i) / 8);
    await page.mouse.up();
    ok((await page.evaluate(() => window.__app.st().plan[0])) === lastCode, 'dragging a 志願 by its number reorders the list');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="csvPlan"]')]);
    ok(dl.suggestedFilename().endsWith('.csv'), 'CSV downloads');
    await page.screenshot({ path: join(SHOTS, 'desktop-plan.png'), fullPage: true });

    // persistence
    await page.reload();
    await page.waitForSelector('#planList li[data-code]');
    ok((await page.locator('#tabs [data-plancount]').innerText()) === '6/6', 'plan survives reload (and the page reopens on the plan tab)');
    // 完整報告: one text with scores, 落點, each 志願's stages and what is missing, for a teacher or a parent
    await page.click('#plan [data-act="reportOpen"]');
    await page.waitForSelector('#report .rp-text', { state: 'attached' });
    const rep = await page.inputValue('#report .rp-text');
    ok(!rep.includes('AI') && rep.includes('## 成績') && rep.includes('## 我的志願') && (rep.match(/^### [1-6]\. /gm) || []).length === 6 && rep.includes('115 最低'), `完整報告 has scores and all 6 志願 with their 115 cuts, no AI prompt (${rep.length} 字)`);
    // the report is something to keep (Jay 12-09: "save as beautiful image/file"): the sheet shows the picture that is saved,
    // with what to do next, all six 志願, the brand and a QR back to the tool; a PDF of the same on A4 pages
    await page.waitForSelector('#report #rpPrev img');
    const rp = await page.evaluate(async () => {
      const img = document.querySelector('#report #rpPrev img');
      await img.decode();
      const spec = window.__app.reportSpec();
      return { w: img.naturalWidth, h: img.naturalHeight, plan: spec.plan.length, tiers: spec.plan.every(d => d.tierName), next: spec.next.length, qr: /<path/.test(spec.qr), rawOpen: document.querySelector('#report .rp-raw').open };
    });
    ok(rp.w === 1080 && rp.h > 2400 && rp.plan === 6 && rp.tiers && rp.next >= 2 && rp.qr && !rp.rawOpen, `完整報告 is a picture with 接下來, the six 志願 and a QR back to the tool; the plain text stays folded (${JSON.stringify(rp)})`);
    const [png] = await Promise.all([page.waitForEvent('download'), page.click('#report [data-act="repImage"]')]);
    const [pdf] = await Promise.all([page.waitForEvent('download'), page.click('#report [data-act="repPdf"]')]);
    const pdfText = readFileSync(await pdf.path()).toString('latin1');
    ok(png.suggestedFilename().endsWith('.png') && readFileSync(await png.path()).subarray(1, 4).toString() === 'PNG' && /^%PDF-1\.4/.test(pdfText) && Number((/\/Count (\d+)/.exec(pdfText) || [])[1]) >= 2 && /%%EOF\s*$/.test(pdfText), `存成圖片 saves a PNG and 存成 PDF an A4 PDF of ${(/\/Count (\d+)/.exec(pdfText) || [])[1]} pages`);
    ok(/^## 重點/m.test(rep) && /^### 接下來/m.test(rep) && /^1\. /m.test(rep) && (rep.match(/^- 多難進：115 最難的一關在考生前 [\d.]+%/gm) || []).length >= 5 && /^> 用「大學選系」做你自己的報告：https:\/\/jaypengx\.com\/apply\//m.test(rep), '完整報告 text starts with 重點 and numbered next steps, says how hard each 志願 is (前 x%) and ends with a link to the tool');
    await page.click('#report [data-act="repClose"]');
    // 我的學習歷程 (準備清單): tick what you have, each 志願 says what is still missing
    await page.click('#plan [data-pt="prep"]');
    await page.click('#haveSec [data-have="O"]');
    await page.waitForFunction(() => window.__app.st().have.includes('O'));
    ok((await page.locator('#haveSec .hv-list li').count()) === 6 && /還要寫|還沒有東西可以放|都已經有可以放的/.test(await page.locator('#haveSec').innerText()), '學習歷程 checklist lists the 6 志願 and what is missing');
    ok(/有了/.test(await page.locator('#prep').innerText()), 'the 審查資料 matrix marks what you have');
    await go(page, 'explore');
    await page.waitForSelector('.row');
    ok((await scores(page)).英 === '15' && (await page.locator('#scorePill').textContent()).replace(/\s/g, '').includes('英15'), 'scores survive reload');

    // boost tab: the same filters as 找校系 (法政 is still on there)
    ok((await page.evaluate(() => window.__app.st().f.groups)).includes('法政'), '找校系 still filtered to 法政');
    await go(page, 'exam');
    await page.waitForSelector('#xBoost [data-tab="boost"]');
    ok(/最值得拚/.test(await page.locator('#xBoost').innerText()), '練習 opens with the subject most worth it');
    await page.click('#xBoost [data-tab="boost"]');
    await page.waitForSelector('#boost .gains');
    ok((await page.locator('#bottomnav [aria-current], #tabs [aria-current]').first().getAttribute('data-tab')) === 'exam', '怎麼進步 sits under 練習 in the tab bar');
    const btxt = await page.locator('#boost').innerText();
    ok(btxt.includes('擋住') && btxt.includes('數學B'), 'boost tab names the 數B blocker');
    const nOf = async () => Number((/共 ([\d,]+) 個/.exec(await page.locator('#boost .scopebar').innerText()) || [])[1].replace(/,/g, ''));
    const nLaw = await nOf();
    const nLawExplore = await page.evaluate(() => { const a = window.__app; return a.D.depts.filter(d => d.g.includes('法政')).length; });
    ok(nLaw > 0 && nLaw <= nLawExplore && (await page.locator('#boost .scopebar').innerText()).includes('法政'), `怎麼進步 uses 找校系's 法政 filter (${nLaw})`);
    await page.click('#boost .scopebar [data-act="clearScope"]');
    await page.waitForSelector('#boost .gains');
    const nAll = await nOf();
    ok(nAll > 1000 && !(await page.evaluate(() => window.__app.st().f.groups.length)), `clearing it there clears it everywhere (${nAll})`);
    // each bar is a button: picking one shows what reaching that 級分 does
    const card = page.locator('#boost .gi').first();
    const bar = card.locator('button.gb').first();
    const to = (await bar.getAttribute('data-gsel')).split(':')[1];
    await bar.click();
    ok((await bar.getAttribute('aria-pressed')) === 'true' && (await card.locator('.gi-at').innerText()).includes(`考到 ${to} 級分`), `tapping a bar shows that 級分 (${to})`);
    await page.click('#boost [data-list="plan"]');
    await page.waitForSelector('#boost .gains');
    const nPlan = await nOf();
    ok(nPlan > 0 && nPlan <= 6 && (await page.evaluate(() => window.__app.st().f.list)) === 'plan', `怎麼進步 can be narrowed to the 志願 (${nPlan})`);
    await page.click('#boost [data-list="all"]');
    await page.waitForSelector('#boost .gains');
    // the filter sheet opens from here and filters 找校系 too
    await page.click('#boost .scopebar [data-act="openFilters"]');
    await page.waitForSelector('#sheet[open] #sheetBody [data-group="資訊"]');
    await page.click('#sheetBody [data-group="資訊"]');
    await page.waitForFunction(() => document.querySelector('#sheetBody [data-group="資訊"]').getAttribute('aria-pressed') === 'true');
    await page.click('#sheetDone');
    await page.waitForSelector('#boost .gains');
    const nInfo = await nOf();
    ok(nInfo > 0 && nInfo < nAll && (await page.evaluate(() => window.__app.st().f.groups)).join() === '資訊', `a 學群 picked from 怎麼進步 is 找校系's filter too (資訊 ${nInfo})`);
    ok(await page.evaluate(() => document.querySelector('#rail #filterPanel') != null), 'filter panel goes back to 找校系 after the sheet closes');
    await page.click('#boost .scopebar [data-act="clearScope"]');
    await page.waitForSelector('#boost .gains');
    await setSlider(page, '#boost [data-try="數B"]', 6);
    await page.waitForTimeout(300);
    ok((await page.locator('#tryOut').innerText()).includes('→'), 'what-if lists improved departments');
    ok((await scores(page)).數B === '1', 'what-if does not change the saved scores');
    // subjects you have not taken stay out of 怎麼進步 unless you ask for them
    const trySubs = () => page.evaluate(() => [...document.querySelectorAll('#trySec [data-try]')].map(t => t.dataset.try));
    ok(!(await trySubs()).includes('數A') && !(await trySubs()).includes('自'), 'untaken subjects hidden in 怎麼進步 by default');
    await page.check('#boostAll');
    await page.waitForFunction(() => [...document.querySelectorAll('#trySec [data-try]')].some(t => t.dataset.try === '自'));
    ok(true, '「也看沒考的科目」 shows them');
    await page.uncheck('#boostAll');
    await page.screenshot({ path: join(SHOTS, 'desktop-boost.png'), fullPage: true });

    // 模考: pick 翰林第二次 (its 五標 come built in), type scores, see the 標, save, analysis appears
    await go(page, 'scores');
    await page.click('#scores [data-act="mfNew"]');
    await page.waitForSelector('#mockForm');
    await page.selectOption('#mfPreset', '第三次學測模擬考');
    await page.fill('[data-mf="社"]', '12');
    ok((await page.textContent('[data-mflv="社"]')).startsWith('前標'), '翰林 10月北北基 五標 built in (社會 12 = 前標, corrected table)');
    await page.fill('[data-mf="社"]', '');
    await page.selectOption('#mfPreset', '第二次學測模擬考');
    await page.fill('[data-mf="國"]', '13');
    await page.fill('[data-mf="英"]', '9');
    ok((await page.textContent('[data-mflv="國"]')).startsWith('前標') && (await page.textContent('[data-mflv="英"]')).startsWith('均標'), 'typed 模考 scores show 翰林第二次 標 (國 13 前標, 英 9 均標)');
    ok((await page.textContent('[data-mflv="國"]')).includes('學測約 12'), 'the form shows the 學測 級分 at the same rank (國 13 = 前標 → 115 前標 12)');
    await page.click('[data-act="mfSave"]');
    await page.waitForSelector('#srcSec');
    const saved = await page.evaluate(() => window.__app.st().mocks);
    ok(saved.length === 1 && saved[0].std && saved[0].std.國.均標 === 12 && saved[0].s.國 === '13', '模考 saved with its own 五標');
    ok((await page.evaluate(() => window.__app.st().src)) === saved[0].id, 'a saved 模考 becomes the scores in use');
    ok((await page.locator('#srcSec').innerText()).includes('再 1 到頂標'), 'the 模考 view says how far the next 標 is');
    ok(/^12\b/.test((await page.locator('#srcSec .mvt tbody tr').first().locator('td').nth(2).innerText()).trim()), '模考 view reads 國 13 (前標) as 學測 12');
    ok((await scores(page)).國 === '12', 'using a 模考 does not overwrite the typed 學測 級分');
    // 興趣測驗: 48 activities, one at a time; the code orders the 學群
    await page.click('#strengthSec [data-act="quizOpen"]');
    await page.waitForSelector('#quiz[open] .qz-item');
    const like = { R: 1, I: 2, A: 5, S: 4, E: 3, C: 1 };
    for (let i = 0; i < 48; i++) { await page.click(`#quiz [data-qans="${like['RIASEC'[i % 6]]}"]`); await page.waitForTimeout(320); }
    await page.waitForSelector('#quiz .qz-big');
    ok((await page.locator('#quiz .qz-big').innerText()).replace(/\s+/g, '').startsWith('A藝術型S社會型E企業型'), '興趣測驗 scores the 48 answers into a code (ASE)');
    await page.click('[data-act="quizApply"]');
    ok((await page.evaluate(() => window.__app.st().hol.join(''))) === 'ASE' && !(await page.locator('#quiz').evaluate(d => d.open)), 'the code is applied to the 學群 ordering');
    // 還不確定讀什麼: a 學群 opens 找校系 on its 穩過＋應該過, most sought-after first
    await page.waitForSelector('#strengthSec .gx');
    const g0 = await page.locator('#strengthSec .gx').first().getAttribute('data-gx');
    await page.locator('#strengthSec .gx').first().click();
    await page.waitForSelector('#view-explore:not([hidden]) .row');
    const fx = await page.evaluate(() => window.__app.st().f);
    ok(fx.groups.join() === g0 && fx.sort === 'select' && fx.tiers.join() === '穩,適中', `學群 explorer opens 找校系 on ${g0}: ${'穩過＋應該過'}, 最搶手 first`);
    await page.selectOption('#sort', 'selectLow');
    ok((await page.locator('#listbar').textContent()).includes('好進'), 'sort: 去年門檻 好進 → 難進 says what it means');
    // each row names its 門檻 as 前 x% of 115 考生, and the list follows it (textContent: rows off screen skip rendering)
    const tops = async () => (await page.locator('#list .row .r-meta').allTextContents()).map(t => (t.match(/門檻 前 ([\d.]+)%/) || [])[1]).filter(Boolean).map(Number);
    const low = await tops();
    await page.selectOption('#sort', 'select');
    await page.waitForFunction(() => document.querySelector('#listbar').textContent.includes('難進'));
    const high = await tops();
    ok(low.length > 5 && low.every((x, i) => !i || x <= low[i - 1]) && high.every((x, i) => !i || x >= high[i - 1]) && high[0] < low[0], `去年門檻 sorts by 前 x% both ways (${high.slice(0, 3).join('、')} … / ${low.slice(0, 3).join('、')} …)`);
    await page.evaluate(() => { const st = window.__app.st(); st.f = { ...st.f, groups: [], tiers: ['穩', '適中', '衝', '難', '無資料'], sort: 'chance' }; window.__app.render(); });
    // 分科 lives with 學測 in 我的成績; 落點分布 shows both paths; 找校系 lists both
    await page.click('#tabs [data-tab="scores"]');
    await page.waitForSelector('#astSec');
    // this 模考 has only 國、英: no 分科 can be estimated, so the 分發 lane asks for them
    ok((await page.locator('.result-card').innerText()).includes('還沒選要考的分科'), 'without 分科 the 分發 lane says what to do');
    const typeAst = async (k, v) => { if (!(await page.locator(`[data-astv="${k}"]`).count())) await page.click(`[data-astmode="${k}:n"]`); await page.fill(`[data-astv="${k}"]`, v); await page.locator(`[data-astv="${k}"]`).blur(); await page.waitForTimeout(150); };
    await typeAst('歷', '45');
    await typeAst('地', '45');
    ok((await page.locator('.result-card .rc-lane').count()) === 2 && (await page.locator('.result-card .pc-verdict').count()) === 1, '落點分布 compares 申請 and 分發 with a verdict');
    await page.click('#pathWhy summary');
    await page.waitForSelector('#pathWhy .pw-t tbody tr');
    ok((await page.locator('#pathWhy .pw-t tbody tr').count()) >= 2 && /申請：擋住/.test(await page.locator('#pathWhy').innerText()), '為什麼兩條路不一樣: blockers and ±1 級分 per subject for both paths');
    const ntu = await page.evaluate(() => window.__app.evaluateUac('0001'));
    ok(ntu && ntu.cut === 265.5 && ntu.total > 0, `臺大中文 judged against its 115 最低錄取 265.5 (you ${ntu && ntu.total})`);
    await typeAst('歷', '60');
    const after = await page.evaluate(() => window.__app.evaluateUac('0001').total);
    ok((await page.evaluate(() => window.__app.st().ast.歷)) === '60' && Math.abs(after - ntu.total - 15 * 1.25) < 1e-6, `typing 歷史 60 adds 15 × 1.25 to 臺大中文 (${ntu.total} → ${after})`);
    await page.click('#tabs [data-tab="explore"]');
    await page.waitForSelector('#list .row');
    ok((await page.locator('#list .r-uac').count()) > 0, '找校系 rows show the same 系 in 分發');
    await page.click('#pathSeg [data-path="uac"]');
    await page.waitForSelector('#list .urow');
    ok((await page.locator('#list .row:not(.urow)').count()) === 0 && /分發系組/.test(await page.locator('#overview').innerText()), '只看分發 lists 分發 系組 only');
    await page.click('#tabs [data-tab="scores"]');
    ok((await page.locator('.result-card .rc-lane').count()) === 1 && /分發入學/.test(await page.locator('.result-card').innerText()), '只看分發 is shared: 我的成績 shows only the 分發 lane');
    await page.click('.result-card [data-path="both"]');
    await page.waitForSelector('.result-card .pc-verdict');
    await page.click('[data-astmode="歷:"]');
    ok((await page.evaluate(() => window.__app.evaluateUac('0001').tier)) === '不符', 'not taking 歷史 → 臺大中文 (uses 歷史) is 過不了');
    await page.click('[data-act="astReset"]');
    // with a 模考 in use, 試算 is on that 模考's own 級分 and 五標: unchanged, it gives exactly the current 落點
    await go(page, 'boost');
    await page.waitForSelector('#tryOut table');
    const rowsTry = await page.locator('#tryOut table tbody tr').allInnerTexts();
    ok(rowsTry.length === 2 && rowsTry[0].replace('現在', '') === rowsTry[1].replace('試算', ''), '試算 on the 模考 scale starts equal to the current 落點');
    ok(/這次/.test(await page.locator('#trySec .srow-v').first().innerText()), '試算 sliders show the 模考\'s own 標');
    await page.click('#tabs [data-tab="scores"]');
    await page.click('#tabs [data-tab="scores"]');

    // 看落點 with a 模考 judges 檢定 on that 模考's own 五標: 翰林第三次 英文均標 is 6 (115 學測 均標 is 8)
    await page.click('#scores [data-act="mfNew"]');
    await page.selectOption('#mfPreset', '第三次學測模擬考');
    for (const [k, v] of [['國', '12'], ['英', '6'], ['數B', '6'], ['社', '11'], ['自', '9']]) await page.fill(`[data-mf="${k}"]`, v);
    await page.click('[data-act="mfSave"]');
    await page.waitForSelector('#srcSec');
    const e3 = await page.evaluate(() => window.__app.evaluate('007022'));
    const it = e3.th.items.find(i => i.k === '英');
    ok(it && it.need === 6 && it.mine === 6 && it.ok, `檢定 uses the 模考's 五標 (英文均標 ${it && it.need}, 模考 ${it && it.mine})`);
    await page.goto(URL_ + '#d=007022');
    await page.waitForSelector('#detail[open]');
    const dd = await page.locator('#dBody').innerText();
    ok(dd.includes('翰林第三次') && /英文 均標\s*6 級分以上/.test(dd), 'the detail shows the 模考 and its 五標 in 檢定');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#detail').open);
    // switch back from the header pill
    await go(page, 'explore');
    ok(/三模/.test(await page.locator('#scorePill').innerText()), 'the pill names the 模考 in use');
    await page.click('#scorePill');
    await page.waitForSelector('#ctxSheet[open] .srccard[data-src="test"]');
    await page.click('#ctxSheet .srccard[data-src="test"]');
    ok((await page.evaluate(() => window.__app.st().src)) === 'test' && (await page.evaluate(() => window.__app.evaluate('007022').th.items.find(i => i.k === '英').need)) === 8, 'the pill switches back to 學測級分 and 115 五標');
    await go(page, 'scores');
    const ids = (await page.evaluate(() => window.__app.st().mocks)).map(m => m.id);
    for (const id of ids) {
      await page.click(`.srccard[data-src="${id}"]`);
      page.once('dialog', d => d.accept());
      await page.click(`[data-mockdel="${id}"]`);
    }
    ok((await page.evaluate(() => window.__app.st().mocks.length)) === 0 && (await page.evaluate(() => window.__app.st().src)) === 'test', '模考 can be deleted (the source falls back to 學測級分)');

    // guide
    await page.click('#scores .tool[data-tab="guide"]');
    await page.waitForSelector('#view-guide:not([hidden])');
    ok((await page.locator('#guide').innerText()).includes('登記就讀志願序'), '時程與規則 opens from 我的');
    await page.click('#guide .backlink');
    ok(!(await page.locator('#view-scores').isHidden()), 'its back link returns to 我的');
    // 首頁 with scores: the 落點 summary and next steps
    await go(page, 'home');
    await page.waitForSelector('#home .h-sum .hs-big');
    ok(/穩過或應該過/.test(await page.locator('#home .h-sum').innerText()) && (await page.locator('#home .nx').count()) >= 2, '首頁 sums up the 落點 and lists next steps');
    await page.click('#home .h-sum [data-tiers="穩,適中"]');
    await page.waitForSelector('#view-explore:not([hidden]) .row');
    ok((await page.evaluate(() => window.__app.st().f.tiers.join())) === '穩,適中', '首頁 opens 找校系 on 穩過＋應該過');
    await page.evaluate(() => { const st = window.__app.st(); st.f.tiers = ['穩', '適中', '衝', '難', '無資料']; window.__app.render(); });

    // deep link
    await page.goto(URL_ + '#d=001012');
    await page.waitForSelector('#detail[open]');
    ok((await page.locator('#dTitle').innerText()) === '中國文學系', 'deep link opens a department');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#detail').open);
    // the dialog's close event is async, so give it a moment to tidy the URL
    const cleared = await page.waitForFunction(() => !/#d=/.test(location.hash), null, { timeout: 3000 }).then(() => true, () => false);
    ok(cleared, 'closing the drawer clears the link');

    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    ok(external.length === 0, 'no network requests' + (external.length ? ': ' + external.join(', ') : ''));
    await ctx.close();
  }

  console.log('phone flow');
  {
    const { ctx, page, errors } = await newPage(browser, { ...devices['iPhone 13'] });
    await page.goto(URL_);
    await page.waitForSelector('#home .ob .track');
    ok(await page.locator('#bottomnav').isVisible(), 'bottom tab bar on phone');
    await setScores(page, { 國: 12, 英: 15, 社: 13 }, true);
    const s = await scores(page);
    ok(s.國 === '12' && s.英 === '15' && s.社 === '13', 'taps on the answer card set the scores: ' + JSON.stringify(s));
    ok((await page.locator('#home .ob .track').count()) === 6, 'the steps stay open while scores come in');
    await page.click('#home [data-act="obNext"]');
    await page.click('#home .ob [data-group="法政"]');
    await page.click('#home [data-act="obNext"]');
    ok(/穩過或應該過/.test(await page.locator('#home .ob').innerText()), 'step 3 shows the 落點 right away');
    await page.click('#home [data-act="obDone"]');
    await page.waitForSelector('#home .h-sum');
    await page.evaluate(() => { window.__app.st().f.groups = []; window.__app.render(); });
    await go(page, 'explore');
    await page.waitForSelector('.row');
    await page.screenshot({ path: join(SHOTS, 'phone-list.png') });

    // filters live in a bottom sheet
    await page.click('#openFilters');
    await page.waitForSelector('#sheet[open]');
    await page.click('#sheetBody [data-group="法政"]');
    ok(/看 [\d,]+ 個結果/.test(await page.locator('#sheetDone').innerText()), 'sheet button shows the result count');
    await page.click('#sheetDone');
    await page.waitForFunction(() => !document.querySelector('#sheet').open);
    ok((await page.locator('#overview').innerText()).includes('法政'), 'filter from the sheet applies');
    // the panel moves back on the dialog's async close event
    const back = await page.waitForFunction(() => document.querySelector('#filterPanel').parentElement.id === 'rail', null, { timeout: 3000 }).then(() => true, () => false);
    ok(back, 'filter panel returns to the page');

    await page.locator('#list .row .r-title').first().click();
    await page.waitForSelector('#detail[open]');
    const box = await page.locator('#detail').boundingBox();
    ok(box.width <= 400, 'detail is full-screen on phone');
    await page.screenshot({ path: join(SHOTS, 'phone-detail.png') });
    await page.click('#dClose');
    await page.waitForFunction(() => !document.querySelector('#detail').open);

    // a full plan, so the 二階準備 matrix is on the page for the overflow check
    await page.evaluate(() => { const D = window.__app.D; window.__app.st().plan = D.depts.filter(d => d.g.includes('法政')).slice(0, 6).map(d => d.c); window.__app.render(); });
    for (const tab of ['home', 'scores', 'explore', 'plan', 'prep', 'exam', 'boost', 'guide']) {
      if (tab === 'prep') await page.click('#plan [data-pt="prep"]'); else await go(page, tab);
      if (tab === 'prep') ok((await page.locator('#prep .rmx').count()) === 1, '二階準備 matrix on phone');
      if (tab === 'boost') await page.waitForSelector('#boost .gains');
      await page.waitForTimeout(100);
      if (tab === 'plan') {
        // each action button holds its own words: none narrower than its content, none over the next
        const acts = await page.evaluate(() => [...document.querySelectorAll('#plan .page-actions .btn')].map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), l: r.left, r: r.right, top: r.top, clip: b.scrollWidth - b.clientWidth }; }));
        const hit = acts.filter((a, i) => a.clip > 1 || acts.some((o, j) => j !== i && Math.abs(o.top - a.top) < 4 && o.l < a.r - 1 && o.r > a.l + 1));
        ok(acts.length >= 2 && !hit.length, `志願's buttons (${acts.map(a => a.t || '·').join(' ')}) don't overlap on phone` + (hit.length ? ': ' + JSON.stringify(hit) : ''));
      }
      const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(sw <= 0, `no horizontal scroll on phone: ${tab} (overflow ${sw})`);
      const bad = await page.evaluate(layoutIssues);
      ok(!bad.length, `no wrapped labels or orphaned characters on phone: ${tab}` + (bad.length ? ' — ' + bad.slice(0, 4).join(' | ') : ''));
    }
    ok(errors.length === 0, 'no console errors on phone' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  console.log('dark mode');
  {
    const { ctx, page } = await newPage(browser, { colorScheme: 'dark', viewport: { width: 1200, height: 800 } });
    await page.goto(URL_ + '#explore');
    await page.waitForSelector('.row');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok(bg === 'rgb(0, 0, 0)', 'dark background ' + bg);
    await page.click('#themeBtn');
    const bg2 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok(bg2 !== bg, 'theme button switches to light ' + bg2);
    await page.screenshot({ path: join(SHOTS, 'dark.png') });
    await ctx.close();
  }

  console.log('saved filters from the previous version');
  {
    const { ctx, page, errors } = await newPage(browser);
    await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('apply116-v1', JSON.stringify({ v: 1, scores: { 國: '12' }, f: { st2: ['satHeavy', 'noInterview'] }, fav: [], plan: [] })); } });
    await page.goto(URL_);
    await page.waitForSelector('#home .h-sum');
    ok(!(await page.locator('#home .ob').count()), 'someone with saved scores never sees the first-visit steps');
    await go(page, 'explore');
    await page.waitForSelector('.row');
    const f = await page.evaluate(() => window.__app.st().f);
    ok(f.sat === 'heavy' && JSON.stringify(f.st2) === '["noInterview"]', 'old「學測佔 50% 以上」chip becomes the 50% 以上 choice: ' + JSON.stringify({ sat: f.sat, st2: f.st2 }));
    ok((await page.locator('#filterPanel [data-sat="heavy"]').getAttribute('aria-pressed')) === 'true', 'and shows as chosen');
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // Jay 12-08: the scope's 清除篩選 kept the search word it showed (「法律」), so it did nothing you could see.
  console.log('the scope chip clears what it names');
  {
    const { ctx, page, errors } = await newPage(browser, devices['iPhone 13']);
    await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('apply116-v1', JSON.stringify({ v: 1, scores: { 國: '12', 英: '11', 數B: '10', 社: '12', 自: '9' }, f: { q: '法律', own: 'pub' } })); } });
    await page.goto(URL_ + '#scores');
    const chip = page.locator('#scores .sb-clear').first();
    await chip.waitFor();
    const before = await page.locator('#scores .scopebar .num').first().innerText();
    ok(/法律/.test(await chip.innerText()), 'the chip names the search word: ' + (await chip.innerText()));
    await chip.click();
    const after = await page.evaluate(() => ({ q: window.__app.st().f.q, own: window.__app.st().f.own, chip: document.querySelectorAll('#scores .sb-clear').length, n: document.querySelector('#scores .scopebar .num').textContent }));
    ok(after.q === '' && after.own === 'all' && after.chip === 0 && after.n !== before, `tapping it clears the search and the filters (${before} → ${after.n})`);
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // Jay 12-08: "make orbit the only way to save progress that last more than a local": no transfer link, code or
  // backup file; an old 換裝置 link brings nothing in and says to use the Orbit Pass; 我的 leads with the Orbit Pass.
  console.log('only the Orbit Pass keeps data past this browser');
  {
    const { ctx, page, errors } = await newPage(browser, devices['iPhone 13']);
    const old = 'j' + Buffer.from(JSON.stringify({ v: 1, scores: { 國: '12' }, plan: ['001012', '001022', '001032'] })).toString('base64url');
    await page.goto(URL_ + '#import=' + old);
    await page.waitForSelector('#home');
    await page.waitForFunction(() => document.querySelector('#toast')?.classList.contains('show'));
    const got = await page.evaluate(() => ({ p: window.__app.st().plan.length, g: window.__app.st().scores.國 || '', hash: location.hash, t: document.querySelector('#toast').textContent, asked: !!document.querySelector('[data-act="moveApply"]') }));
    ok(got.p === 0 && got.g === '' && !got.asked && got.hash === '', 'an old transfer link brings nothing in and is cleared: ' + JSON.stringify(got));
    ok(/Orbit Pass/.test(got.t), 'and says to use the Orbit Pass: ' + got.t);
    await go(page, 'scores');
    const card = page.locator('#scores .orbit-pass');
    ok((await card.count()) === 1 && /登入/.test(await card.innerText()), '我的 shows the Orbit Pass card with 登入');
    ok(await card.locator('img').evaluate(i => i.complete && i.naturalWidth > 0), 'its Orbit Pass mark loads');
    ok(!(await page.locator('[data-act="moveOpen"], [data-act="exportState"], #importState').count()), 'no transfer link, code or backup file left');
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // Jay 12-08: the tool moved to jaypengx.com/apply/; the old address only forwards, nothing carried ("let it be fresh").
  console.log('the old address forwards, fresh');
  {
    const { readFileSync } = await import('node:fs');
    const ctx = await browser.newContext(devices['iPhone 13']);
    const page_ = readFileSync(join(root, 'dist', 'index.html'));
    await ctx.route(/^https?:/, r => {
      const u = new URL(r.request().url());
      if (u.host === 'jaypengx.github.io') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: readFileSync(join(root, 'moved', 'index.html')) });
      if (u.host === 'jaypengx.com' && u.pathname === '/apply/') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: page_ });
      // (The page's own files beside it: its data file, the service worker.)
      if (u.host === 'jaypengx.com' && /^\/apply\/(data\/[\w.-]+\.gz|sw\.js)$/.test(u.pathname)) return r.fulfill({ contentType: u.pathname.endsWith('.js') ? 'text/javascript' : 'application/gzip', body: readFileSync(join(root, 'dist', u.pathname.slice(7))) });
      return r.abort();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      if (location.host === 'jaypengx.github.io' && !sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('apply116-v1', JSON.stringify({ v: 1, scores: { 國: '13', 英: '12' }, plan: ['001012', '001022'], fav: ['001032'] }));
      }
    });
    await page.goto('https://jaypengx.github.io/Apply-116/');
    await page.waitForURL(/^https:\/\/jaypengx\.com\/apply\/$/);
    await page.waitForFunction(() => window.__app);
    const got = await page.evaluate(() => ({ p: window.__app.st().plan.length, f: window.__app.st().fav.length, s: window.__app.st().scores.國 || '' }));
    ok(got.p === 0 && got.f === 0 && got.s === '', 'the old address sends you on with nothing carried: ' + JSON.stringify(got));
    // An old #moved= link (a forward cached from before) brings nothing in either, and is cleared.
    const old = 'j' + Buffer.from(JSON.stringify({ v: 1, plan: ['001012'] })).toString('base64url');
    await page.goto('https://jaypengx.com/apply/#moved=' + old);
    await page.waitForFunction(() => window.__app && location.hash === '');
    ok((await page.evaluate(() => window.__app.st().plan.length)) === 0 && !(await page.locator('#move[open]').count()), 'an old #moved= link imports nothing and asks nothing');
    // A 校系's link still opens that 校系.
    await page.goto('https://jaypengx.github.io/Apply-116/#d=001012');
    await page.waitForURL(/^https:\/\/jaypengx\.com\/apply\/#d=001012$/);
    await page.waitForSelector('#detail[open]');
    ok(true, 'a 校系 link at the old address opens that 校系 at the new one');
    ok(errors.length === 0, 'no errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // After the year's last date the home page says the year is over (until the next year's data is in).
  console.log('after the year is over');
  {
    const { ctx, page, errors } = await newPage(browser, devices['iPhone 13']);
    await page.clock.setFixedTime(new Date('2027-09-01T10:00:00+08:00'));
    await page.goto(URL_);
    await page.waitForSelector('#home');
    await page.click('[data-act="obDone"]').catch(() => {});
    await page.waitForSelector('#home .h-sum');
    ok(/116 學年度的申請和分發都結束了/.test(await page.locator('#home').innerText()), 'the home page says 116 is over');
    await page.clock.setFixedTime(new Date('2027-03-01T10:00:00+08:00'));
    await page.evaluate(() => window.__app.render());
    ok(!/都結束了/.test(await page.locator('#home').innerText()), 'and not while it runs');
    ok(errors.length === 0, 'no console errors');
    await ctx.close();
  }

  console.log('考古題');
  {
    const { ctx, page, errors } = await newPage(browser, devices['iPhone 13']);
    await page.goto(URL_ + '#exam');
    await page.waitForSelector('#exam .xp-y');
    const papers = await page.locator('#exam .xp-y').count();
    ok(papers >= 50, `考古題 lists the 學測 and 分科 papers (${papers})`);
    // practice: choose, cross out, check
    await page.click('[data-xpaper="gsat-115-eng"]');
    await page.click('#xMode [data-xact="practice"]');
    await page.waitForSelector('#exam .xo-b');
    await page.click('#exam .xo-x[data-xx="A"]');
    ok(await page.locator('#exam .xo.crossed').count() === 1, 'an option can be crossed out');
    await page.click('#exam .xo-b[data-xa="B"]');
    await page.click('#exam [data-xact="check"]');
    ok(/答對/.test(await page.locator('#exam .xv').innerText()), '115 英文 1 is B: 對答案 says so');
    // 文意選填: a blank answered from the shared word bank, marked in the passage
    await page.click('#exam [data-xact="grid"]');
    await page.click('#exam [data-xgo="21"]');
    ok(await page.locator('#exam .xo-b').count() === 10 && await page.locator('#exam u.cur').count() === 1, '文意選填 22: 10 shared choices and the blank marked in the passage');
    await page.click('#exam [data-xact="home"]');
    // 選填: the keypad fills the cells
    await page.click('[data-xpaper="gsat-115-ma"]');
    await page.click('#xMode [data-xact="practice"]');
    await page.waitForSelector('#exam .xo-b, #exam .xc');
    await page.click('#exam [data-xact="grid"]');
    await page.click('#exam [data-xgo="12"]');
    await page.waitForSelector('#exam .xc');
    for (const k of ['9', '1', '0']) await page.click(`#exam [data-xkey="${k}"]`);
    await page.click('#exam [data-xact="check"]');
    ok(/答對/.test(await page.locator('#exam .xv').innerText()), '115 數學A 13 (選填 9、1、0) is graded right');
    ok(await page.locator('#exam math').count() > 0, 'formulas are MathML');
    await page.click('#exam [data-xact="home"]');
    // 模擬考 with 非選擇題: marked after 交卷, like the real one
    await page.check('#xOpen');
    await page.click('[data-xpaper="gsat-115-eng"]');
    await page.click('#xMode [data-xact="full"]');
    await page.waitForSelector('#xTime');
    ok(/^(100|99):/.test(await page.locator('#xTime').innerText()), 'a mock exam counts down from the official 100 minutes');
    await page.click('#exam [data-xact="grid"]');
    const last = await page.locator('#exam .xgrid button').count();
    await page.click(`#exam [data-xgo="${last - 1}"]`);
    await page.waitForSelector('#xText');
    await page.fill('#xText', 'My essay.');
    ok((await page.locator('#exam [data-xact="grade"]').count()) === 0, '非選擇題: no AI 批改 while the mock exam runs');
    await page.fill('#xAi', '12');
    page.once('dialog', d => d.accept());
    await page.click('#exam [data-xact="submit"]');
    await page.waitForSelector('#exam .xres-big');
    ok(/／/.test(await page.locator('#exam .xres-big').innerText()) && await page.locator('#exam .xrt tbody tr').count() > 40, '交卷 shows the score and every question');
    ok((await page.evaluate(() => window.__app.st().ex.wrong.length)) > 0, 'wrong answers go to the 錯題本');
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // Jay 12-08: "Remove copy for AI, if someone has an orbit account with AI access just port the AI in … make AI useful".
  // A stand-in for the Pass's frame (Orbit-Core site/connect/: orbitBridge.ai asks the family's AI door).
  console.log('Orbit AI: 非選擇題 marked, 升學顧問 answers, nothing copied out');
  {
    const ctx = await browser.newContext(devices['iPhone 13']);
    const host = 'http://localhost:4173';
    const STAND_IN = `<!doctype html><script>
      const tool = parent.orbitSide;
      const state = () => ({ in: !!parent.__in, live: true, at: Date.now(), ai: parent.__lock || '', aiWhy: parent.__lock ? '這個 Orbit Pass 沒有 Orbit AI' : '' });
      window.orbitBridge = {
        open() { parent.__in = true; parent.__opened = (parent.__opened || 0) + 1; tool.said(state()); },
        now() {},
        async ai(feature, input) {
          (parent.__calls = parent.__calls || []).push({ feature, input });
          if (feature === 'apply-grade') return { out: { score: input.pts / 2, pts: input.pts, points: [{ need: '主詞（昆蟲）', max: input.pts / 2, got: 0 }, { need: '對紅色不敏感', max: input.pts / 2, got: input.pts / 2 }], why: '原因對了，但沒寫出主詞。', fix: '寫出「昆蟲對紅色不敏感」。' } };
          const code = (input.facts.match(/（(\\d{6})）/) || [])[1];
          return { out: { answer: '你的第 1 個志願是邊緣，再加一個穩過的。', codes: code ? [code] : [] } };
        }
      };
      tool.said(state());
      tool.ready && tool.ready();
    <\/script>`;
    await ctx.route(/^https?:/, async r => {
      const u = new URL(r.request().url());
      if (u.origin !== host) return r.abort();
      if (u.pathname.startsWith('/Orbit-Core/connect/')) return r.fulfill({ status: 200, contentType: 'text/html', body: STAND_IN });
      const f = join(root, 'dist', decodeURIComponent(u.pathname.replace(/^\/apply\//, '')) || 'index.html');
      try { return r.fulfill({ status: 200, path: f.endsWith('dist') ? join(f, 'index.html') : f }); } catch (e) { return r.fulfill({ status: 404 }); }
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('apply116-v1', JSON.stringify({ v: 1, scores: { 國: '13', 英: '12', 數B: '11', 社: '13' }, plan: ['001012', '001022'], ex: { open: true } })); } });
    await page.goto(host + '/apply/index.html#exam');
    await page.waitForSelector('#exam .xp-y');
    await page.click('[data-xpaper="ast-111-bio"]');
    await page.click('#xMode [data-xact="practice"]');
    await page.waitForSelector('#exam .xo-b, #exam #xText');
    await page.click('#exam [data-xact="grid"]');
    await page.locator('#exam .xgrid button').filter({ hasText: /^37$/ }).click();
    await page.waitForSelector('#xText');
    ok((await page.locator('#exam [data-xact="ai"], #exam [data-xact="copy"]').count()) === 0 && !/複製.*AI|貼給 AI/.test(await page.locator('#exam').innerText()), 'no copy-for-AI left on a 非選擇題');
    await page.fill('#xText', '因為對紅色不敏感。');
    await page.click('#exam [data-xact="grade"]');
    await page.waitForFunction(() => window.__opened === 1);
    ok(await page.evaluate(() => !(window.__calls || []).length), 'signed out: AI 批改 opens the Orbit Pass sign-in, nothing asked');
    await page.click('#exam [data-xact="grade"]');
    await page.waitForSelector('#exam .xai');
    const call = await page.evaluate(() => window.__calls[0]);
    ok(call.feature === 'apply-grade' && call.input.pts === 2 && call.input.answer === '因為對紅色不敏感。' && /第 37 題/.test(call.input.rubric) && /只寫原因得 1 分|沒有主詞/.test(call.input.rubric), 'signed in: the answer, the points and 大考中心’s whole 評分原則 go to Orbit AI');
    const card = await page.locator('#exam .xai').innerText();
    ok(/1\s*／2 分/.test(card) && /沒寫出主詞/.test(card) && /怎麼拿滿分/.test(card) && (await page.locator('#exam .xai li.lost').count()) === 1, 'the marking shows the score, the part lost, why and what full marks need');
    ok((await page.inputValue('#xAi')) === '1', 'and fills the score in');
    await page.evaluate(() => { window.__lock = 'level'; window.orbitSide.said({ in: true, live: true, at: Date.now(), ai: 'level', aiWhy: '這個 Orbit Pass 沒有 Orbit AI' }); window.__app.render(); });
    await page.click('#exam [data-xact="grade"]');
    await page.waitForFunction(() => document.querySelector('#toast')?.classList.contains('show'));
    ok(/沒有 Orbit AI/.test(await page.locator('#toast').innerText()) && (await page.evaluate(() => window.__calls.length)) === 1, 'a Pass without Orbit AI: a tap says why, nothing asked');
    await page.evaluate(() => { window.__lock = ''; window.orbitSide.said({ in: true, live: true, at: Date.now(), ai: '' }); });
    await page.click('#exam [data-xact="home"]');
    // 升學顧問 from 我的
    await go(page, 'scores');
    // 加到主畫面 only when asked: a browser without its own install prompt is told how
    await page.click('#scores [data-act="install"]');
    ok(/加到主畫面|加入主畫面/.test(await page.locator('#toast').innerText()), '加到主畫面 in 我的 says how to add it (never asked unprompted)');
    await page.click('#scores [data-act="advOpen"]');
    await page.waitForSelector('#advisor[open] .adv-starts');
    await page.click('#advisor [data-ask="幫我檢查 6 個志願"]');
    await page.waitForSelector('#advisor .adv-a');
    const ask = await page.evaluate(() => window.__calls[1]);
    ok(ask.feature === 'apply-ask' && /## 重點/.test(ask.input.facts) && /### 接下來/.test(ask.input.facts) && /## 成績/.test(ask.input.facts) && /001012/.test(ask.input.facts) && ask.input.facts.length <= 9000 && !/https?:\/\//.test(ask.input.facts) && /^\d{4}-\d{2}-\d{2}$/.test(ask.input.today), '升學顧問 reads the report with its 重點 and next steps (no links, within 9,000 characters) and today');
    ok(/邊緣/.test(await page.locator('#advisor .adv-a').innerText()) && (await page.locator('#advisor .adv-a [data-open]').count()) === 1, 'its answer shows, with the 校系 it names as a tap');
    await page.fill('#advQ', '那第 2 個呢？');
    await page.press('#advQ', 'Enter');
    await page.waitForFunction(() => window.__calls.length === 3 && document.querySelectorAll('#advisor .adv-a').length === 2);
    const follow = await page.evaluate(() => window.__calls[2].input.history);
    ok(follow.length === 2 && follow[0].role === 'user' && follow[1].role === 'model', 'a follow-up carries the chat so far');
    await page.click('#advisor .adv-a [data-open]');
    await page.waitForFunction(() => document.querySelector('#detail').open);
    ok(true, 'a 校系 in the answer opens its page');
    await page.evaluate(() => { document.querySelector('#detail').close(); document.querySelector('#advisor').close(); });
    // the report is for people now
    await page.click('#scores [data-act="reportOpen"]');
    await page.waitForSelector('#report .rp-text', { state: 'attached' });
    const rep = await page.locator('#report').innerText() + await page.inputValue('#report .rp-text');
    ok(!/ChatGPT|給 AI|貼給 AI/.test(rep) && (await page.locator('#report [data-rep="ai"]').count()) === 0, 'the 完整報告 has no AI prompt or AI wording');
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  // Jay 12-08: 最值得補強 was one paragraph, hard to read; the school badge on a 系's page sat off-centre.
  console.log('最值得補強 at a glance; badges centred');
  {
    const { ctx, page, errors } = await newPage(browser, devices['iPhone 13']);
    await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('apply116-v1', JSON.stringify({ v: 1, scores: { 國: '10', 英: '14', 數B: '3', 社: '13' } })); } });
    await page.goto(URL_ + '#boost');
    await page.waitForSelector('#boost .boost-hero .bh-stats');
    const h = await page.evaluate(() => { const e = document.querySelector('#boost .boost-hero'); return { step: e.querySelector('.bh-step')?.textContent, up: +e.querySelector('.bh-stats b').textContent.replace(/,/g, ''), alts: e.querySelectorAll('.bh-alts li').length, longest: Math.max(0, ...[...e.querySelectorAll('p, li')].map(x => x.textContent.trim().length)) }; });
    ok(/^\d+ → \d+$/.test(h.step || '') && h.up > 0 && h.alts >= 1 && h.longest <= 40, '最值得補強: the step, its count as a number, other subjects as rows, no line past 40 字: ' + JSON.stringify(h));
    await page.goto(URL_ + '#d=002192');
    await page.waitForSelector('#detail[open] .sbadge');
    const off = await page.evaluate(() => { const e = document.querySelector('#detail .sbadge'), r = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(); return Math.abs((t.left - r.left) - (r.right - t.right)); });
    ok(off < 1.5, `the school badge's name is centred (${off.toFixed(1)}px off)`);
    ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }

  console.log('storage blocked');
  {
    const { ctx, page, errors } = await newPage(browser);
    await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
    await page.goto(URL_ + '#scores');
    await page.waitForSelector('#scorePanel [data-slider]');
    await setScores(page, { 國: 10 });
    ok((await scores(page)).國 === '10' && errors.length === 0, 'works when localStorage throws');
    await ctx.close();
  }

  console.log('模考 saved by an older version');
  {
    const { ctx, page, errors } = await newPage(browser, { viewport: { width: 1280, height: 900 } });
    await page.goto(URL_ + '#explore');
    await page.waitForSelector('.row');
    await page.waitForTimeout(400); // let the app's own debounced save finish before writing old-format data
    await page.evaluate(() => {
      const st = JSON.parse(JSON.stringify(window.__app.st()));
      delete st.mockV;
      const lv = a => ({ 頂標: a[0], 前標: a[1], 均標: a[2], 後標: a[3], 底標: a[4] });
      // the old version prefilled a copy of the 115 學測 五標
      const T = { 國: lv([13, 12, 10, 9, 7]), 英: lv([13, 11, 8, 5, 3]), 數A: lv([12, 10, 8, 5, 4]), 數B: lv([11, 9, 5, 3, 2]), 社: lv([13, 12, 10, 8, 7]), 自: lv([13, 12, 9, 7, 5]) };
      const sc = { 國: '12', 英: '10', 數A: '', 數B: '8', 社: '13', 自: '', 聽: '' };
      const own = JSON.parse(JSON.stringify(T)); own.國 = lv([14, 13, 11, 9, 8]);
      st.mocks = [
        { id: 'a', n: '第二次學測模擬考', d: '2026-09-02', s: sc, std: null },
        { id: 'b', n: '第三次學測模擬考', d: '2026-10-28', s: sc, std: own },
        { id: 'c', n: '三模', d: '2026-10-28', s: sc, std: T },
        { id: 'd', n: '中區三模', d: '2026-10-28', s: sc, std: null },
      ];
      localStorage.setItem('apply116-v1', JSON.stringify(st));
    });
    await page.reload();
    await page.waitForSelector('.row');
    const ms = await page.evaluate(() => Object.fromEntries(window.__app.st().mocks.map(m => [m.id, m.std])));
    ok(ms.a && ms.a.國.均標 === 12, 'old 模考 without 五標 gets 翰林 9月北北基 五標');
    ok(ms.b.國.頂標 === 14 && ms.b.英.前標 === 9, 'a typed 五標 row is kept; copied 學測 rows become 翰林 10月北北基');
    ok(ms.c && ms.c.國.均標 === 11, '「三模」 is matched to 翰林 10月北北基');
    ok(ms.d === null, 'another exam (中區) never gets 翰林 五標');
    await page.goto(URL_ + '#mock');
    await page.waitForSelector('#trendSec');
    ok((await page.locator('.srccard[data-src]').count()) === 5 && (await page.locator('#trendSec').innerText()).includes('模考進退步'), 'upgraded 模考 render with analysis (old #mock link opens 我的成績)');
    // 沒考 on 學測級分 hides that subject in every 模考 too (第一、二次 數A、數B are one paper; many fill both)
    await page.evaluate(() => { const st = window.__app.st(); st.scores = { ...st.scores, 國: '12', 英: '10', 數A: '', 數B: '8', 社: '13', 自: '' }; st.mocks[0].s.數A = '7'; window.__app.render(); });
    ok(!(await page.locator('#scores .srccards').innerText()).includes('數A') && !(await page.locator('#trendSec').innerText()).includes('數學A'), 'a subject set to 沒考 is not listed for 模考 either');
    // saved after the 9月/10月 upgrade but before 7月全國 had every subject: only 數學 there, plus one typed row
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const st = JSON.parse(JSON.stringify(window.__app.st()));
      st.mockV = 2;
      const lv = a => ({ 頂標: a[0], 前標: a[1], 均標: a[2], 後標: a[3], 底標: a[4] });
      st.mocks = [
        { id: 'e', n: '第一次學測模擬考', d: '2026-07-29', s: { 國: '10', 英: '11', 數A: '', 數B: '7', 社: '12', 自: '', 聽: '' }, std: { 數A: lv([13, 11, 7, 4, 3]), 數B: lv([13, 11, 7, 4, 3]), 自: lv([15, 14, 13, 12, 11]) } },
        { id: 'f', n: '中區一模', d: '2026-07-29', s: { 國: '10', 英: '11', 數A: '', 數B: '7', 社: '12', 自: '', 聽: '' }, std: { 社: lv([13, 12, 10, 8, 7]) } },
      ];
      localStorage.setItem('apply116-v1', JSON.stringify(st));
    });
    await page.reload();
    await page.waitForSelector('.srccard[data-src="e"]');
    const m3 = await page.evaluate(() => Object.fromEntries(window.__app.st().mocks.map(m => [m.id, m.std])));
    ok(m3.e.國.均標 === 11 && m3.e.英.均標 === 7 && m3.e.社.均標 === 10 && m3.e.自.頂標 === 15, 'saved 第一次 gets 翰林 7月全國 國英社, keeps a typed 自然 row');
    ok(JSON.stringify(Object.keys(m3.f)) === '["社"]', 'another exam is not filled from 翰林');
    await page.click('[data-act="mfNew"]');
    await page.selectOption('#mfPreset', '第三次學測模擬考');
    ok(!(await page.locator('[data-mf="聽"]').count()), '第三次 form has no 英聽 (not tested)');
    await page.selectOption('#mfPreset', '第二次學測模擬考');
    ok((await page.locator('[data-mf="聽"]').count()) === 1, '第二次 form has 英聽');
    ok(errors.length === 0, 'no console errors after the upgrade');
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall browser checks passed');
process.exit(failures ? 1 : 0);
