// qa-phone 12: touch targets on the screens used during a workout (focus, resting, list, the bar above the keyboard, summary).
// Real hit area = the box plus whatever a pseudo-element adds, probed with elementFromPoint. Lists targets under 44 px and
// neighbours whose hit areas are closer than 8 px when one of them is under 44 px in that direction.
import { open, look, closeOverlays } from './qa-phone-lib.mjs';
const W = +(process.argv[2] || 390), H = W === 360 ? 740 : W === 430 ? 932 : 844;
const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: 'light' });
await t.page.waitForTimeout(700); await look(t, 'day');
const out = [];
const scan = async (screen, root) => {
  const r = await t.eval((root) => {
    const vw = innerWidth, vh = innerHeight; const els = [...document.querySelectorAll((root || '#app') + ' button, ' + (root || '#app') + ' [data-act], ' + (root || '#app') + ' input, ' + (root || '#app') + ' select, ' + (root || '#app') + ' a[href]')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= vh && getComputedStyle(el).visibility !== 'hidden' && !el.disabled; });
    const hits = (el, x, y) => { if (x < 0 || y < 0 || x >= vw || y >= vh) return false; const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h)); };
    const name = (el) => (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.className || '').toString().trim().replace(/\s+/g, ' ').slice(0, 28) + (el.dataset.act ? ' [' + el.dataset.act + ']' : '');
    const list = [];
    for (const el of els) { const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (!hits(el, cx, cy)) continue; let l = cx, rr = cx, tp = cy, bt = cy; while (cx - l < 200 && hits(el, l - 1, cy)) l -= 1; while (rr - cx < 200 && hits(el, rr + 1, cy)) rr += 1; while (cy - tp < 100 && hits(el, cx, tp - 1)) tp -= 1; while (bt - cy < 100 && hits(el, cx, bt + 1)) bt += 1; list.push({ n: name(el), l, r: rr + 1, t: tp, b: bt + 1, w: Math.round(rr - l + 1), h: Math.round(bt - tp + 1), box: [Math.round(r.width), Math.round(r.height)], el }); }
    /* drop containers that hold another listed target */
    const leaf = list.filter(a => !list.some(b => b !== a && a.el.contains(b.el)));
    const small = leaf.filter(a => a.w < 44 || a.h < 44).map(a => `${a.n}: hit area ${a.w}x${a.h} (box ${a.box[0]}x${a.box[1]})`);
    const close = [];
    for (let i = 0; i < leaf.length; i++) for (let j = i + 1; j < leaf.length; j++) { const a = leaf[i], b = leaf[j]; const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t); let gap = null, dir = ''; if (oy > 4 && ox <= 0) { gap = -ox; dir = 'x'; } else if (ox > 4 && oy <= 0) { gap = -oy; dir = 'y'; } if (gap === null || gap >= 8) continue; const sa = dir === 'x' ? a.w : a.h, sb = dir === 'x' ? b.w : b.h; if (sa < 44 || sb < 44) close.push(`${a.n} (${a.w}x${a.h}) | ${b.n} (${b.w}x${b.h}): ${Math.round(gap)}px apart ${dir === 'x' ? 'side by side' : 'stacked'}`); }
    return { small, close }; }, root);
  out.push({ screen, ...r });
};
await t.eval(() => { S.settings.logMode = 'focus'; Workout.start({ tplId: S.templates[0].id }); }); await t.page.waitForTimeout(900); await closeOverlays(t);
await scan('workout, focus mode');
await t.eval(() => document.querySelector('[data-act="wk:fDone"]').click()); await t.page.waitForTimeout(900); await scan('workout, focus mode, resting');
await t.page.locator('.wk-m-focus input.wk-in').first().click().catch(() => {}); await t.page.waitForTimeout(500); await scan('bar above the keyboard', '#wk-kb'); await t.eval(() => document.activeElement && document.activeElement.blur()); await t.page.waitForTimeout(300);
await t.eval(() => document.querySelector('[data-act="wk:all"]').click()); await t.page.waitForTimeout(600); await scan('all exercises sheet', '#overlay-root'); await closeOverlays(t);
await t.eval(() => { S.settings.logMode = 'list'; Router.refresh(); }); await t.page.waitForTimeout(600); await t.eval(() => window.scrollTo(0, 120)); await t.page.waitForTimeout(200); await scan('workout, list mode');
await t.eval(() => { const a = S.active; a.ex.forEach((e, i) => e.sets.forEach(s => { if (i < 3) { if (Ex.type(e.exId) !== 'bw') s.w = s.w || 40; s.r = s.r || 8; s.done = true; s.at = Date.now(); } })); Store.saveActiveSoon(); Router.refresh(); }); await t.page.waitForTimeout(400);
await t.eval(() => document.querySelector('[data-act="wk:finish"]').click()); await t.page.waitForTimeout(700); await scan('finish dialog', '#overlay-root');
await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"]'); if (b) b.click(); }); await t.page.waitForTimeout(3200); await scan('summary');
await t.eval(() => { Router.tab('home'); }); await t.page.waitForTimeout(700); await scan('home');
await t.eval(() => { Router.tab('train'); }); await t.page.waitForTimeout(700); await scan('train');
let n = 0; for (const s of out) { console.log('== ' + s.screen + ' (' + W + 'px)'); for (const x of s.small) { console.log('  small: ' + x); n++; } for (const x of s.close) { console.log('  close: ' + x); n++; } }
console.log(n ? 'FOUND ' + n : 'PASS'); await t.close(); process.exit(n ? 1 : 0);
