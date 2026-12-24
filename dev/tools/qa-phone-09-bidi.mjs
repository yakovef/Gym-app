// qa-phone 09: Hebrew names in a left-to-right interface. Two things are measured on every screen where a name appears:
// (1) a shortened name (…): is the START of the name still visible, or was the start cut and the end kept?
// (2) a name followed by a number on the same line ("name · 6 exercises"): does the number stay after the name, or jump in front of it?
// FAIL lists each place once. Usage: node tools/qa-phone-09-bidi.mjs [--w 360]
import { open, look, go, closeOverlays } from './qa-phone-lib.mjs';
import { seed } from './qa-phone-03-names.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 360), H = W === 360 ? 740 : 844;
const sd = seed();
{ const v = JSON.parse(sd['gymlog.v2']); const he = 'חזה + יד אחורית וכתפיים עם משקולות יד'; v.templates.find(t => t.id === 'tpl_tuesday').name = he; v.sessions.forEach(s => { if (s.tplId === 'tpl_tuesday') s.name = he; }); sd['gymlog.v2'] = JSON.stringify(v); }
const t = await open({ seed: sd, file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: 'light' });
await t.page.waitForTimeout(700); await look(t, 'day');
const found = new Map();
const scan = async (screen, root) => {
  const r = await t.eval((root) => {
    const HE = /[\u0590-\u05FF]/; const out = [];
    const sel = (el) => { const p = []; for (let e = el, i = 0; e && e !== document.body && i < 3; e = e.parentElement, i++) p.unshift(e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')); return p.join(' > '); };
    const rootEl = document.querySelector(root) || document.body;
    const w = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT); const blocks = new Map();
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (!HE.test(n.nodeValue)) continue; const pe = n.parentElement; if (!pe || !pe.getClientRects().length || pe.closest('.su-shot')) continue; let b = pe; while (b && getComputedStyle(b).display.startsWith('inline') && b.parentElement) b = b.parentElement; if (!blocks.has(b)) blocks.set(b, []); blocks.get(b).push(n); }
    for (const [b, nodes] of blocks) {
      const br = b.getBoundingClientRect(); if (br.width < 2 || br.bottom < 0 || br.top > innerHeight) continue;
      /* (1) shortened: is the first Hebrew letter inside the visible box of its clipping element? */
      for (const n of nodes) {
        let clip = n.parentElement; while (clip && !(getComputedStyle(clip).overflowX !== 'visible' && getComputedStyle(clip).textOverflow === 'ellipsis')) { if (clip === b.parentElement) { clip = null; break; } clip = clip.parentElement; }
        if (!clip || clip.scrollWidth <= clip.clientWidth + 1) continue;
        const i0 = n.nodeValue.search(HE); const rg = document.createRange(); rg.setStart(n, i0); rg.setEnd(n, i0 + 1); const fr = rg.getBoundingClientRect(); const cr = clip.getBoundingClientRect();
        let iL = n.nodeValue.length - 1; while (iL > 0 && !HE.test(n.nodeValue[iL])) iL--; rg.setStart(n, iL); rg.setEnd(n, iL + 1); const lr = rg.getBoundingClientRect();
        const firstIn = fr.left >= cr.left - 1 && fr.right <= cr.right + 1, lastIn = lr.left >= cr.left - 1 && lr.right <= cr.right + 1;
        if (!firstIn) out.push({ kind: 'start cut', el: sel(clip), text: n.nodeValue.trim().slice(0, 40), firstLetterX: [Math.round(fr.left), Math.round(fr.right)], box: [Math.round(cr.left), Math.round(cr.right)], endVisible: lastIn, dir: getComputedStyle(clip).direction });
      }
      /* (2) number order on the line */
      const all = []; const w2 = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = w2.nextNode(); n; n = w2.nextNode()) { const pe = n.parentElement; if (!pe.getClientRects().length) continue; let inner = pe; let isInlineChain = true; for (let e = pe; e && e !== b; e = e.parentElement) if (!getComputedStyle(e).display.startsWith('inline') || getComputedStyle(e).display !== 'inline') isInlineChain = false; if (!isInlineChain) continue; const s = n.nodeValue; for (let i = 0; i < s.length && all.length < 400; i++) { if (/\s/.test(s[i])) { all.push({ c: ' ' }); continue; } const rg = document.createRange(); rg.setStart(n, i); rg.setEnd(n, i + 1); const q = rg.getBoundingClientRect(); all.push({ c: s[i], l: q.left, t: q.top, w: q.width }); } }
      for (let i = 0; i < all.length; i++) { if (!all[i].l && all[i].l !== 0) continue; if (!HE.test(all[i].c)) continue; let j = i; while (j + 1 < all.length && !/[A-Za-z]/.test(all[j + 1].c) && !/[0-9]/.test(all[j + 1].c)) j++; /* j = end of the Hebrew run plus neutrals */
        if (j + 1 < all.length && /[0-9]/.test(all[j + 1].c)) { const d = all[j + 1]; let lastHe = j; while (lastHe > i && !HE.test(all[lastHe].c)) lastHe--; let minL = Infinity; for (let k = i; k <= lastHe; k++) if (all[k].l !== undefined && Math.abs(all[k].t - d.t) < 6) minL = Math.min(minL, all[k].l);
          if (d.w > 0 && minL !== Infinity && d.l < minL - 1) { let num = ''; for (let k = j + 1; k < all.length && /[0-9.,]/.test(all[k].c); k++) num += all[k].c; out.push({ kind: 'number jumped in front', el: sel(b), text: all.map(x => x.c).join('').trim().slice(0, 70), number: num, numberX: Math.round(d.l), nameStartsX: Math.round(minL) }); }
        } i = j; }
    }
    return out; }, root || '#app');
  for (const x of r) { const k = x.kind + '|' + x.el; if (!found.has(k)) found.set(k, { screen, ...x }); }
};
const ids = await t.eval(() => ({ sid: Calc.sessionsDesc().find(x => x.tplId === 'tpl_monday').id, sid2: Calc.sessionsDesc().find(x => x.tplId === 'tpl_tuesday').id }));
const stepScan = async (name) => { const total = await t.eval(() => document.documentElement.scrollHeight - innerHeight); for (let y = 0; y <= Math.max(0, total) && y < 5000; y += 500) { await t.eval((y) => window.scrollTo(0, y), y); await t.page.waitForTimeout(120); await scan(name); } await t.eval(() => window.scrollTo(0, 0)); };
for (const [name, p] of [['home'], ['train'], ['routine', { id: 'tpl_monday' }], ['routine', { id: 'tpl_tuesday' }], ['routine-edit', { id: 'tpl_tuesday' }], ['plan'], ['history'], ['session', { id: ids.sid }], ['session', { id: ids.sid2 }], ['exercise', { id: 'cx_he' }], ['records'], ['progress'], ['profile'], ['library'], ['summary', { id: ids.sid2, ach: [] }]]) { await go(t, name, p); await stepScan(name + (p ? ':' + p.id.slice(0, 12) : '')); }
await go(t, 'progress'); await t.eval(() => { const b = [...document.querySelectorAll('[data-act="pg:seg"]')].find(x => /Lifts/.test(x.textContent)); if (b) b.click(); }); await t.page.waitForTimeout(500); await stepScan('progress lifts');
await go(t, 'history'); await t.eval(() => HistoryUI.recap()); await t.page.waitForTimeout(800); await scan('month recap', '#overlay-root'); await closeOverlays(t);
await go(t, 'home'); await t.eval(() => document.querySelector('[data-act="hm:other"]').click()); await t.page.waitForTimeout(700); await scan('home: do a different one', '#overlay-root'); await closeOverlays(t);
await t.eval(() => { S.settings.logMode = 'focus'; Workout.start({ tplId: 'tpl_tuesday' }); }); await t.page.waitForTimeout(900); await closeOverlays(t); await scan('workout focus');
await t.eval(() => { const a = S.active; a.ex[0].exId = 'cx_he'; a.ex[1].exId = 'cx_he'; Router.refresh(); }); await t.page.waitForTimeout(500); await scan('workout focus');
await t.eval(() => { const b = document.querySelector('[data-act="wk:fDone"]'); if (b) b.click(); }); await t.page.waitForTimeout(900); await scan('workout focus rest');
await t.eval(() => { const b = document.querySelector('[data-act="wk:all"]'); if (b) b.click(); }); await t.page.waitForTimeout(600); await scan('workout: all exercises', '#overlay-root'); await closeOverlays(t);
await t.eval(() => { S.settings.logMode = 'list'; Router.refresh(); }); await t.page.waitForTimeout(600); await stepScan('workout list');
await t.eval(() => Router.tab('home')); await t.page.waitForTimeout(600); await scan('home with a workout running (resume bar)');
await t.eval(() => Router.tab('train')); await t.page.waitForTimeout(600); await scan('train with a workout running (resume bar)');
const rows = [...found.values()];
for (const x of rows) console.log(`[${x.kind}] ${x.screen}: "${x.text}" ${x.kind === 'start cut' ? `first letter at x=${x.firstLetterX} outside the box x=${x.box}; end of the name visible: ${x.endVisible}` : `number "${x.number}" at x=${x.numberX}, name starts at x=${x.nameStartsX}`}  <${x.el}>`);
console.log(rows.length ? `FAIL ${rows.length} places (${W}px)` : 'PASS'); console.log('errors', JSON.stringify(t.errors).slice(0, 200));
await t.close(); process.exit(rows.length ? 1 : 0);
