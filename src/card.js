/* 完整報告 as a picture and a PDF (Jay 12-09: "save as beautiful image/file as well not only view in app").
 *
 * Drawn on a canvas from plain data (app.js reportSpec), never from the page's HTML: an HTML-to-picture
 * copy is unreliable in iPhone Safari, a canvas draws the same everywhere. The logo and the QR are drawn
 * from their own paths, so the canvas never holds an outside picture and can always be saved.
 *
 *   ReportCard.png(spec)  -> Promise<Blob>   one tall picture, 1080 px wide
 *   ReportCard.pdf(spec)  -> Promise<Blob>   the same drawing on A4 pages, broken between blocks
 */
(function () {
  'use strict';
  const W = 1080, M = 56, P = 40, IN = W - 2 * M;
  const FONT = '"PingFang TC","Heiti TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif';
  const NUM = '"Digits",' + FONT;
  const C = {
    page: '#eef1f6', card: '#ffffff', ink: '#13233b', text: '#1c2433', muted: '#5b6578', faint: '#8a93a3', line: '#e3e7ee',
    brand: '#1d3f8f', brand2: '#4f7fe0', lime: '#e4f45a', limeInk: '#3d4a00',
    t: { 穩: '#1b7f45', 適中: '#2f6bd0', 衝: '#e5a00d', 難: '#d23a3a', 不符: '#8b95a3', 無資料: '#7a5cd6' },
    tOn: { 穩: '#fff', 適中: '#fff', 衝: '#111418', 難: '#fff', 不符: '#111418', 無資料: '#fff' },
    tBg: { 穩: '#e3f2e9', 適中: '#e6eefb', 衝: '#fcf1d8', 難: '#fbe6e5', 不符: '#eceef2', 無資料: '#efeafc' },
    state: { bad: '#d23a3a', warn: '#e5a00d', ok: '#1b7f45', info: '#2f6bd0' },
  };
  const SIG = { 穩: 5, 適中: 4, 衝: 3, 難: 2, 不符: 1, 無資料: 0 };

  // ---- text: CJK breaks anywhere, a run of Latin letters or digits stays whole, no line starts with ，。、
  const NO_START = /^[，。、；：！？）」』%]/;
  function wrap(ctx, text, max) {
    const toks = String(text || '').match(/[A-Za-z0-9.%+\-→/:~]+|\s+|[^\s]/gu) || [];
    const lines = [];
    let line = '';
    for (const t of toks) {
      const next = line + t;
      if (line && ctx.measureText(next).width > max && !NO_START.test(t)) {
        lines.push(line.trimEnd());
        line = t.trimStart();
      } else line = next;
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }
  const font = (w, s, num) => `${w} ${s}px ${num ? NUM : FONT}`;
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  }

  // ---- the logo (docs/favicon.svg) and the QR (docs/share/qr.svg), drawn from their paths
  function mark(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s / 512, s / 512);
    const g = ctx.createLinearGradient(77, 0, 307, 512);
    g.addColorStop(0, '#4f7fe0'); g.addColorStop(0.5, '#1d3f8f'); g.addColorStop(1, '#0a1838');
    rr(ctx, 0, 0, 512, 512, 116); ctx.fillStyle = g; ctx.fill();
    const h = ctx.createRadialGradient(102, 26, 0, 102, 26, 384);
    h.addColorStop(0, 'rgba(255,255,255,.32)'); h.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = h; ctx.fill();
    const cap = (dy, fill, accent, alpha) => {
      ctx.save(); ctx.translate(0, dy); ctx.globalAlpha = alpha;
      ctx.fillStyle = fill; ctx.fill(new Path2D('M256 120 L444 202 L256 284 L68 202 Z'));
      ctx.globalAlpha = alpha * 0.92; ctx.fill(new Path2D('M150 244 V322 C150 366 362 366 362 322 V244 L256 290 Z'));
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = accent; ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(new Path2D('M256 202 L398 232 V330'));
      ctx.fillStyle = accent; rr(ctx, 383, 322, 30, 58, 12); ctx.fill();
      ctx.beginPath(); ctx.arc(256, 202, 15, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    };
    cap(22, '#000', '#000', 0.2);
    cap(14, '#fff', '#d7ea4a', 1);
    ctx.restore();
  }
  function qr(ctx, svg, x, y, s) {
    const n = Number((/viewBox="0 0 (\d+)/.exec(svg || '') || [])[1]);
    ctx.fillStyle = '#fff'; rr(ctx, x - 14, y - 14, s + 28, s + 28, 18); ctx.fill();
    if (!n) return;
    const u = s / n;
    ctx.fillStyle = '#13233b';
    for (const m of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) ctx.fillRect(x + m[1] * u, y + m[2] * u, Math.ceil(u), Math.ceil(u));
  }
  // the 落點's signal: five dots, as many filled as it is safe
  function sig(ctx, x, cy, tier, r, on) {
    for (let i = 0; i < 5; i++) {
      ctx.beginPath(); ctx.arc(x + r + i * (r * 2 + 4), cy, r, 0, Math.PI * 2);
      if (i < SIG[tier]) { ctx.fillStyle = on; ctx.fill(); } else { ctx.strokeStyle = on; ctx.globalAlpha = 0.55; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1; }
    }
    return 5 * (r * 2 + 4) - 4;
  }
  function pill(ctx, x, y, tier, name, size) {
    ctx.font = font(700, size);
    const r = size * 0.22, sw = 5 * (r * 2 + 4) - 4, w = ctx.measureText(name).width + sw + size * 1.3, h = size * 1.75;
    ctx.fillStyle = C.t[tier]; rr(ctx, x - w, y, w, h, h / 2); ctx.fill();
    sig(ctx, x - w + size * 0.55, y + h / 2, tier, r, C.tOn[tier]);
    ctx.fillStyle = C.tOn[tier]; ctx.textBaseline = 'middle'; ctx.fillText(name, x - w + size * 0.55 + sw + size * 0.3, y + h / 2 + 1); ctx.textBaseline = 'alphabetic';
    return { w, h };
  }

  // ---- the layout: run once to measure (ops kept), then replayed on a canvas of the height found.
  // Each block between two of `cuts` can start a PDF page.
  function layout(spec) {
    const m = document.createElement('canvas').getContext('2d');
    const ops = [], cuts = [];
    let y = 0;
    const op = f => ops.push(f);
    const cut = () => cuts.push(y);

    // header band
    op(ctx => {
      const g = ctx.createLinearGradient(0, 0, W, 340);
      g.addColorStop(0, '#0f2552'); g.addColorStop(0.55, C.brand); g.addColorStop(1, C.brand2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, 340);
      ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.beginPath(); ctx.arc(W - 80, 40, 240, 0, Math.PI * 2); ctx.fill();
      mark(ctx, M, 72, 120);
      ctx.fillStyle = '#fff'; ctx.font = font(800, 58); ctx.fillText(spec.title, M + 150, 128);
      ctx.fillStyle = C.lime; ctx.fillRect(M + 150, 146, 120, 8);
      ctx.fillStyle = 'rgba(255,255,255,.82)'; ctx.font = font(500, 30); ctx.fillText(spec.sub, M + 150, 200);
      ctx.fillStyle = 'rgba(255,255,255,.62)'; ctx.font = font(500, 26); ctx.fillText('大學選系 · jaypengx.com/apply', M, 290);
    });
    y = 340 + 32;
    cut();

    const card = (title, body, opts = {}) => {
      const top = y;
      let h = P;
      const parts = [];
      if (title) {
        parts.push((ctx, yy) => { ctx.fillStyle = C.lime; rr(ctx, M + P, yy + P - 2, 10, 36, 5); ctx.fill(); ctx.fillStyle = C.ink; ctx.font = font(800, 38); ctx.fillText(title, M + P + 26, yy + P + 30); });
        h += 52;
        if (opts.sub) {
          m.font = font(500, 26);
          const ls = wrap(m, opts.sub, IN - 2 * P);
          const at = h;
          parts.push((ctx, yy) => { ctx.fillStyle = C.muted; ctx.font = font(500, 26); ls.forEach((l, i) => ctx.fillText(l, M + P, yy + at + 26 + i * 36)); });
          h += ls.length * 36 + 8;
        }
        h += 16;
      }
      const bh = body(parts, h);
      h += bh + P;
      op(ctx => { ctx.fillStyle = C.card; ctx.shadowColor = 'rgba(19,35,59,.08)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6; rr(ctx, M, top, IN, h, 32); ctx.fill(); ctx.shadowColor = 'transparent'; parts.forEach(f => f(ctx, top)); });
      y = top + h + 28;
      cut();
    };

    // 重點: the big figures and the six 志願's 落點 as one bar
    card('重點', (parts, at) => {
      let h = 0;
      const tiles = spec.facts.slice(0, 3), tw = (IN - 2 * P - (tiles.length - 1) * 20) / Math.max(1, tiles.length);
      if (tiles.length) {
        tiles.forEach((f, i) => parts.push((ctx, yy) => {
          const x = M + P + i * (tw + 20), top = yy + at;
          ctx.fillStyle = i ? '#f3f5f9' : '#f4f9d0'; rr(ctx, x, top, tw, 170, 24); ctx.fill();
          ctx.fillStyle = i ? C.ink : C.limeInk; ctx.font = font(800, 76, true); ctx.fillText(f.n, x + 26, top + 92);
          ctx.fillStyle = C.muted; ctx.font = font(600, 24);
          wrap(ctx, f.label, tw - 48).slice(0, 2).forEach((l, j) => ctx.fillText(l, x + 26, top + 130 + j * 30));
        }));
        h += 170 + 28;
      }
      if (spec.verdict) {
        m.font = font(600, 28);
        const ls = wrap(m, spec.verdict, IN - 2 * P), at2 = at + h;
        parts.push((ctx, yy) => { ctx.fillStyle = C.text; ctx.font = font(600, 28); ls.forEach((l, i) => ctx.fillText(l, M + P, yy + at2 + 30 + i * 40)); });
        h += ls.length * 40 + 16;
      }
      if (spec.plan.length) {
        const at2 = at + h, bw = IN - 2 * P, seg = (bw - (spec.plan.length - 1) * 6) / spec.plan.length;
        parts.push((ctx, yy) => {
          ctx.fillStyle = C.muted; ctx.font = font(700, 26); ctx.fillText('六個志願的落點', M + P, yy + at2 + 28);
          spec.plan.forEach((d, i) => {
            const x = M + P + i * (seg + 6), top = yy + at2 + 46;
            ctx.fillStyle = C.t[d.tier]; rr(ctx, x, top, seg, 64, 14); ctx.fill();
            ctx.fillStyle = C.tOn[d.tier]; ctx.font = font(800, 26, true); ctx.textAlign = 'center'; ctx.fillText(String(i + 1), x + seg / 2, top + 30);
            ctx.font = font(600, 20); ctx.fillText(d.tierName, x + seg / 2, top + 54); ctx.textAlign = 'left';
          });
        });
        h += 46 + 64;
      }
      return h;
    });

    // 我的志願: each a block of its own
    if (spec.plan.length) {
      card('我的志願', (parts, at) => {
        let h = -14; // the first 志願 has no rule above it
        spec.plan.forEach((d, i) => {
          const top = at + h, nameW = IN - 2 * P - 92 - 260;
          if (i) cuts.push(y + top); // a PDF page may break between two 志願, never inside one
          m.font = font(800, 34);
          const nl = wrap(m, d.name, nameW);
          const chips = [d.gap && { t: d.gap, c: C.tBg[d.gapTier || '適中'], f: C.t[d.gapTier || '適中'] }, d.top && { t: d.top, c: '#f3f5f9', f: C.text }, d.due && { t: d.due, c: '#f3f5f9', f: C.text }, d.need && { t: d.need, c: '#fbe6e5', f: '#ad2a2a' }].filter(Boolean);
          // chips flow in rows
          m.font = font(600, 24);
          const rows = [[]];
          let rw = 0;
          const CW = IN - 2 * P - 92;
          for (const c of chips) {
            // a chip longer than the row wraps inside its own pill
            const ls = m.measureText(c.t).width + 32 > CW ? wrap(m, c.t, CW - 32) : [c.t];
            const w = ls.length > 1 ? CW : m.measureText(c.t).width + 32, ch = 42 + (ls.length - 1) * 32;
            if (rw + w > CW && rows[rows.length - 1].length) { rows.push([]); rw = 0; }
            rows[rows.length - 1].push({ ...c, w, ls, ch }); rw += w + 10;
          }
          const rowH = r => Math.max(42, ...r.map(c => c.ch)) + 10;
          const bh = 40 + nl.length * 44 + 4 + (chips.length ? rows.reduce((a, r) => a + rowH(r), 0) : 0) + 22;
          parts.push((ctx, yy) => {
            const t0 = yy + top;
            if (i) { ctx.fillStyle = C.line; ctx.fillRect(M + P, t0, IN - 2 * P, 2); }
            ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(M + P + 30, t0 + 62, 30, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#fff'; ctx.font = font(800, 30, true); ctx.textAlign = 'center'; ctx.fillText(String(i + 1), M + P + 30, t0 + 73); ctx.textAlign = 'left';
            ctx.fillStyle = C.muted; ctx.font = font(700, 26); ctx.fillText(d.school, M + P + 92, t0 + 44);
            ctx.fillStyle = C.ink; ctx.font = font(800, 34); nl.forEach((l, j) => ctx.fillText(l, M + P + 92, t0 + 88 + j * 44));
            pill(ctx, W - M - P, t0 + 30, d.tier, d.tierName, 26);
            let cy = t0 + 40 + nl.length * 44 + 18;
            ctx.font = font(600, 24);
            rows.forEach(r => { let cx = M + P + 92; r.forEach(c => { ctx.fillStyle = c.c; rr(ctx, cx, cy, c.w, c.ch, 21); ctx.fill(); ctx.fillStyle = c.f; c.ls.forEach((l, j) => ctx.fillText(l, cx + 16, cy + 29 + j * 32)); cx += c.w + 10; }); cy += rowH(r); });
          });
          h += bh;
        });
        return h;
      }, {});
    }

    // 成績: a chip a subject, three a row
    if (spec.scores.length) {
      card('成績', (parts, at) => {
        const cols = 3, gap = 16, cw = (IN - 2 * P - (cols - 1) * gap) / cols, ch = 150;
        const tone = { hi: ['#e3f2e9', '#0f6b3a'], mid: ['#e6eefb', '#1f55ad'], lo: ['#f3f5f9', '#56606e'] };
        spec.scores.forEach((s, i) => parts.push((ctx, yy) => {
          const x = M + P + (i % cols) * (cw + gap), top = yy + at + Math.floor(i / cols) * (ch + gap), [bg, fg] = tone[s.tone] || tone.lo;
          ctx.fillStyle = bg; rr(ctx, x, top, cw, ch, 22); ctx.fill();
          ctx.fillStyle = fg; ctx.font = font(700, 26); ctx.fillText(s.name, x + 22, top + 40);
          ctx.font = font(800, s.v ? 56 : 34, !!s.v); ctx.fillText(s.v || '沒考', x + 22, top + 100);
          if (s.note) { ctx.font = font(600, 22); ctx.fillStyle = C.muted; ctx.fillText(wrap(ctx, s.note, cw - 40)[0] || '', x + 22, top + 134); }
        }));
        return Math.ceil(spec.scores.length / cols) * (ch + gap) - gap;
      }, { sub: '級分 · 標 · 在 115 考生排前幾 %' });
    }

    // a list of checks: a coloured dot, a title, its line
    const checks = (title, items, sub) => card(title, (parts, at) => {
      let h = -18; // the first item has no rule above it
      items.forEach((x, i) => {
        m.font = font(700, 30);
        const tl = wrap(m, x.title, IN - 2 * P - 48);
        m.font = font(500, 26);
        const bl = x.body ? wrap(m, x.body, IN - 2 * P - 48) : [];
        const top = at + h, bh = 18 + tl.length * 40 + bl.length * 36 + 18;
        if (i) cuts.push(y + top);
        parts.push((ctx, yy) => {
          const t0 = yy + top;
          if (i) { ctx.fillStyle = C.line; ctx.fillRect(M + P + 48, t0, IN - 2 * P - 48, 2); }
          ctx.fillStyle = C.state[x.state] || C.state.info; ctx.beginPath(); ctx.arc(M + P + 12, t0 + 44, 11, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = C.ink; ctx.font = font(700, 30); tl.forEach((l, j) => ctx.fillText(l, M + P + 48, t0 + 54 + j * 40));
          ctx.fillStyle = C.muted; ctx.font = font(500, 26); bl.forEach((l, j) => ctx.fillText(l, M + P + 48, t0 + 54 + tl.length * 40 + j * 36));
        });
        h += bh;
      });
      return h;
    }, { sub });
    if (spec.next.length) checks('接下來', spec.next);
    if (spec.checks.length) checks('志願檢查', spec.checks);

    // bars: a label, a bar, a figure
    const bars = (title, rows, sub) => card(title, (parts, at) => {
      const lw = 300, fw = 170, bw = IN - 2 * P - lw - fw - 24;
      rows.forEach((r, i) => parts.push((ctx, yy) => {
        const top = yy + at + i * 64;
        ctx.fillStyle = C.ink; ctx.font = font(700, 28); ctx.fillText(wrap(ctx, r.label, lw - 12)[0] || '', M + P, top + 40);
        ctx.fillStyle = '#eef1f6'; rr(ctx, M + P + lw, top + 18, bw, 26, 13); ctx.fill();
        ctx.fillStyle = C.brand2; rr(ctx, M + P + lw, top + 18, Math.max(26, bw * Math.min(1, r.share)), 26, 13); ctx.fill();
        ctx.fillStyle = C.text; ctx.font = font(700, 26, true); ctx.textAlign = 'right'; ctx.fillText(r.figure, W - M - P, top + 40); ctx.textAlign = 'left';
      }));
      return rows.length * 64 - 10;
    }, { sub });
    if (spec.boost.length) bars('怎麼進步', spec.boost, '加哪一科、加到幾級分，落點變好的系最多');
    if (spec.groups.length) bars('最有機會的學群', spec.groups, '穩過＋應該過的系 / 這個學群的系');

    // 還可以考慮: a pill and a name a line
    const more = spec.more || {};
    if ((more.good || []).length || (more.reach || []).length) {
      card('還可以考慮', (parts, at) => {
        let h = 0;
        const list = (label, rows) => {
          if (!rows.length) return;
          if (label) { const t = at + h; parts.push((ctx, yy) => { ctx.fillStyle = C.muted; ctx.font = font(700, 26); ctx.fillText(label, M + P, yy + t + 30); }); h += 46; }
          rows.forEach(r => {
            const t = at + h;
            parts.push((ctx, yy) => {
              const t0 = yy + t;
              ctx.fillStyle = C.t[r.tier]; ctx.beginPath(); ctx.arc(M + P + 10, t0 + 26, 10, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = C.ink; ctx.font = font(600, 28); ctx.fillText(wrap(ctx, r.name, IN - 2 * P - 220)[0] || '', M + P + 36, t0 + 36);
              if (r.top) { ctx.fillStyle = C.muted; ctx.font = font(600, 24, true); ctx.textAlign = 'right'; ctx.fillText(r.top, W - M - P, t0 + 36); ctx.textAlign = 'left'; }
            });
            h += 54;
          });
        };
        list('', more.good || []);
        if ((more.reach || []).length) { h += 10; list('可以衝', more.reach); }
        return h;
      }, { sub: more.sub || '' });
    }

    // the brand foot: a printed or forwarded copy leads back to the tool
    const foot = y;
    m.font = font(500, 24);
    const note = wrap(m, spec.note || '', IN);
    op(ctx => {
      ctx.fillStyle = C.faint; ctx.font = font(500, 24); note.forEach((l, i) => ctx.fillText(l, M, foot + 26 + i * 34));
      const top = foot + note.length * 34 + 48;
      ctx.fillStyle = C.ink; ctx.fillRect(0, top, W, 330);
      qr(ctx, spec.qr, M + 14, top + 58, 200);
      const tx = M + 270;
      ctx.fillStyle = '#fff'; ctx.font = font(800, 40); ctx.fillText('用大學選系做你自己的報告', tx, top + 110);
      ctx.fillStyle = C.lime; ctx.font = font(800, 40); ctx.fillText('jaypengx.com/apply', tx, top + 170);
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = font(500, 26); ctx.fillText('免費、不用註冊，輸入成績就看得到落點。', tx, top + 222);
      mark(ctx, tx, top + 252, 44); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = font(600, 24); ctx.fillText('大學選系 · Orbit', tx + 58, top + 282);
    });
    y = foot + note.length * 34 + 48 + 330;
    return { ops, cuts, h: Math.ceil(y) };
  }

  async function fonts() {
    try { await Promise.race([document.fonts.load(font(800, 40, true), '0123'), new Promise(r => setTimeout(r, 800))]); } catch (e) { /* drawn in the system face */ }
  }
  async function canvasOf(spec) {
    await fonts();
    const L = layout(spec);
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = L.h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = C.page; ctx.fillRect(0, 0, W, L.h);
    for (const f of L.ops) { ctx.save(); f(ctx); ctx.restore(); }
    return { cv, cuts: L.cuts, h: L.h };
  }
  const blobOf = (cv, type, q) => new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('畫不出圖片'))), type, q));

  async function png(spec) {
    return blobOf((await canvasOf(spec)).cv, 'image/png');
  }

  // ---- PDF: A4 pages, each a JPEG of the drawing between two cuts (a block never split unless taller than a page)
  async function pdf(spec) {
    const { cv, cuts, h } = await canvasOf(spec);
    const PH = Math.round(W * 297 / 210), TOP = 56, BOT = 72, room = PH - TOP - BOT;
    const pages = [];
    let from = 0;
    while (from < h - 1) {
      let to = Math.min(h, from + room);
      if (to < h) { const c = cuts.filter(x => x > from + 200 && x <= to).pop(); if (c) to = c; }
      pages.push([from, to]);
      from = to;
    }
    const jpgs = [];
    for (let i = 0; i < pages.length; i++) {
      const [a, b] = pages[i], pc = document.createElement('canvas');
      pc.width = W; pc.height = PH;
      const x = pc.getContext('2d');
      x.fillStyle = C.page; x.fillRect(0, 0, W, PH);
      x.drawImage(cv, 0, a, W, b - a, 0, i ? TOP : 0, W, b - a);
      x.fillStyle = C.faint; x.font = font(500, 22); x.textAlign = 'center';
      x.fillText(`${spec.title} · ${i + 1} / ${pages.length} · jaypengx.com/apply`, W / 2, PH - 30);
      jpgs.push(new Uint8Array(await (await blobOf(pc, 'image/jpeg', 0.9)).arrayBuffer()));
    }
    return new Blob([pdfBytes(jpgs, W, PH)], { type: 'application/pdf' });
  }
  /** A PDF of full-page JPEGs on A4 (595.28 × 841.89 pt). */
  function pdfBytes(jpgs, iw, ih) {
    const enc = new TextEncoder(), chunks = [], offs = [];
    let len = 0;
    const put = x => { const u = typeof x === 'string' ? enc.encode(x) : x; chunks.push(u); len += u.length; };
    const obj = (n, body, stream) => { offs[n] = len; put(`${n} 0 obj\n${body}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
    const n = jpgs.length, pw = 595.28, ph = 841.89;
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Count ${n} /Kids [${jpgs.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    jpgs.forEach((j, i) => {
      const p = 3 + i * 3, content = enc.encode(`q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`);
      obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
      obj(p + 1, `<< /Length ${content.length} >>`, content);
      obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>`, j);
    });
    const xref = len, count = 3 + n * 3;
    put(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let i = 1; i < count; i++) put(`${String(offs[i]).padStart(10, '0')} 00000 n \n`);
    put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(len);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  }

  window.ReportCard = { png, pdf, canvas: async spec => (await canvasOf(spec)).cv };
})();
