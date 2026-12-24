// qa-phone 07: prefers-reduced-motion and a larger root text size.
// A. With reduced motion: does anything still move on Home, in the workout and on the summary? Does everything still appear?
// B. Root font size 20 px (instead of 16): does any text get larger? (px-only CSS ignores it.)
import { open, look } from './qa-phone-lib.mjs';
import { chromium } from 'playwright';
const fails = [], notes = [];
const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: 'light' });
await t.page.emulateMedia({ reducedMotion: 'reduce' });
await t.page.reload(); await t.page.waitForTimeout(1200); await look(t, 'day');
const moving = async (label, sel) => {
  const snap = () => t.eval((sel) => { const el = document.querySelector(sel); if (!el) return null; const anims = document.getAnimations().filter(a => a.playState === 'running').map(a => { const tm = a.effect && a.effect.getComputedTiming(); return { name: a.animationName || a.transitionProperty || a.constructor.name, dur: tm && tm.duration, iter: tm && tm.iterations, target: a.effect && a.effect.target && (a.effect.target.className && a.effect.target.className.baseVal !== undefined ? a.effect.target.className.baseVal : a.effect.target.className) }; }).filter(a => a.dur > 5); const smil = el.querySelectorAll('animate, animateTransform, animateMotion, set').length; return { html: el.innerHTML.length + ':' + [...el.querySelectorAll('[transform],[style]')].slice(0, 400).map(e => (e.getAttribute('transform') || '') + (e.getAttribute('style') || '')).join('|').length, anims, smil }; }, sel);
  const a = await snap(); await t.page.waitForTimeout(1600); const b = await snap();
  if (!a) { notes.push(label + ': ' + sel + ' not found'); return; }
  if (a.anims.length || b.anims.length) fails.push(`${label}: ${b.anims.length || a.anims.length} CSS animation(s) still running with reduced motion: ${JSON.stringify((b.anims.length ? b.anims : a.anims).slice(0, 4))}`);
  if (a.smil) fails.push(`${label}: ${a.smil} SMIL animation element(s) inside ${sel}`);
  if (a.html !== b.html) fails.push(`${label}: ${sel} changed between two looks 1.6 s apart (script-driven movement)`);
  notes.push(label + ': checked ' + sel + ' anims ' + a.anims.length + ' smil ' + a.smil + ' changed ' + (a.html !== b.html));
};
await t.eval(() => Router.tab('home')); await t.page.waitForTimeout(1500);
await moving('home scene', '#hm-scene');
/* a sheet must be fully on screen right away */
await t.eval(() => document.querySelector('[data-act="hm:level"]').click()); await t.page.waitForTimeout(250);
const sh = await t.eval(() => { const s = document.querySelector('.sheet'); if (!s) return null; const r = s.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight }; });
if (!sh || sh.bottom > sh.vh + 2) fails.push('reduced motion: the level sheet is not on screen 250 ms after the tap: ' + JSON.stringify(sh));
await t.eval(() => { const o = Router.overlays(); for (let i = 0; i < o.length; i++) history.back(); }); await t.page.waitForTimeout(600);
const left = await t.eval(() => document.querySelectorAll('#overlay-root > *').length); if (left) fails.push('reduced motion: ' + left + ' overlay element(s) left behind after closing the sheet');
/* workout: Done → rest shows; finish → the summary has its final state without waiting */
await t.eval(() => { S.settings.logMode = 'focus'; Workout.start({ tplId: S.templates[0].id }); }); await t.page.waitForTimeout(1000);
await t.eval(() => document.querySelector('[data-act="wk:fDone"]').click()); await t.page.waitForTimeout(700);
await moving('workout rest', '#view');
const rest = await t.eval(() => ({ resting: !!S.active.restEnd, dock: (document.querySelector('.wk-f-dock') || {}).innerText }));
if (!rest.resting) fails.push('reduced motion: rest did not start after Done');
await t.eval(() => { const a = S.active; a.ex.forEach((e, i) => e.sets.forEach(s => { if (i < 3) { if (Ex.type(e.exId) !== 'bw') s.w = s.w || 40; s.r = s.r || 8; s.done = true; s.at = Date.now(); } })); Store.saveActiveSoon(); Router.refresh(); }); await t.page.waitForTimeout(400);
await t.eval(() => document.querySelector('[data-act="wk:finish"]').click()); await t.page.waitForTimeout(700);
await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"]'); if (b) b.click(); }); await t.page.waitForTimeout(1500);
const su = await t.eval(() => { const vis = (el) => { if (!el) return null; let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) o *= +getComputedStyle(e).opacity; return +o.toFixed(2); }; return { route: Router.cur().name, line: (document.querySelector('.su-line') || {}).textContent, lineOpacity: vis(document.querySelector('.su-line')), statsOpacity: vis(document.querySelector('.su-sv')), bar: !!document.querySelector('.su-bar'), barOpacity: vis(document.querySelector('.su-bar')) }; });
notes.push('summary 1.5 s after finishing: ' + JSON.stringify(su));
if (su.route !== 'summary') fails.push('reduced motion: no summary after finishing');
else { if (su.lineOpacity !== null && su.lineOpacity < 0.99) fails.push('reduced motion: the summary headline is still at opacity ' + su.lineOpacity + ' 1.5 s after finishing'); if (su.statsOpacity !== null && su.statsOpacity < 0.99) fails.push('reduced motion: the summary numbers are still at opacity ' + su.statsOpacity); }
await moving('summary', '#view');
await t.page.screenshot({ path: 'shots/qa-phone/motion-summary.png' });
notes.push('errors: ' + JSON.stringify(t.errors).slice(0, 300));
await t.close();
/* B. larger root text */
const t2 = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: 'light' });
await t2.page.waitForTimeout(700); await look(t2, 'day');
for (const r of ['home', 'train', 'progress', 'profile']) {
  await t2.eval((r) => { document.documentElement.style.fontSize = ''; Router.tab('home'); if (r !== 'home') { if (r === 'profile') Router.go('profile'); else Router.tab(r); } }, r); await t2.page.waitForTimeout(600);
  const m = () => t2.eval(() => { const sizes = {}; let n = 0, min = 99; const w = document.createTreeWalker(document.getElementById('view'), NodeFilter.SHOW_TEXT); for (let x = w.nextNode(); x; x = w.nextNode()) { if (!x.nodeValue.trim()) continue; const fs = parseFloat(getComputedStyle(x.parentElement).fontSize); sizes[fs] = (sizes[fs] || 0) + 1; n++; if (fs < min && x.parentElement.getBoundingClientRect().width > 0) min = fs; } return { h: document.documentElement.scrollHeight, n, min, under12: Object.entries(sizes).filter(([k]) => +k < 12).reduce((a, [, v]) => a + v, 0), sig: JSON.stringify(sizes) }; });
  const a = await m(); await t2.eval(() => { document.documentElement.style.fontSize = '20px'; }); await t2.page.waitForTimeout(400); const b = await m();
  notes.push(`${r}: page height ${a.h} → ${b.h}; smallest text ${a.min}px; text nodes under 12px: ${a.under12} of ${a.n}; sizes changed: ${a.sig !== b.sig}`);
  if (a.sig === b.sig && a.h === b.h) fails.push(`${r}: root font size 16 → 20 px changes nothing (every size is in px); smallest text on the screen stays ${a.min}px, ${a.under12} of ${a.n} text nodes are under 12px`);
}
await t2.close();
console.log(notes.join('\n')); console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS'); process.exit(fails.length ? 1 : 0);
