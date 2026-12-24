// qa-phone 10: short screens. In Safari with its bars showing, a 390x844 iPhone gives the page about 390x664; an iPhone SE about 375x553;
// "Display Zoom: Larger Text" turns a 390 px iPhone into 320x693. Checks the two screens used with one hand: Home (is Start on screen?)
// and the workout in focus mode (do the numbers, Done and the rest controls overlap or leave the screen?).
import { open, look, closeOverlays, audit } from './qa-phone-lib.mjs';
const fails = [], notes = [];
for (const [W, H] of [[390, 664], [375, 553], [320, 693], [320, 568], [360, 740]]) {
  const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: 'light' });
  await t.page.waitForTimeout(700); await look(t, 'day');
  const tag = W + 'x' + H;
  const home = await t.eval(() => { const b = document.querySelector('[data-act="hm:start"]'); const r = b && b.getBoundingClientRect(); const tb = document.querySelector('.tabbar').getBoundingClientRect(); return { start: r ? [Math.round(r.top), Math.round(r.bottom)] : null, tabbarTop: Math.round(tb.top), over: document.documentElement.scrollWidth - innerWidth }; });
  notes.push(`${tag} home: Start button y=${home.start}, tab bar starts at y=${home.tabbarTop}`);
  if (!home.start) fails.push(`${tag} home: no Start button`); else if (home.start[1] > home.tabbarTop) fails.push(`${tag} home: the Start button (y ${home.start[0]}–${home.start[1]}) is not fully above the tab bar (y ${home.tabbarTop}) when the app opens`);
  if (home.over > 0) fails.push(`${tag} home: scrolls sideways by ${home.over}px`);
  await t.page.screenshot({ path: `shots/qa-phone/short-${tag}-home.png` });
  for (const r of ['train', 'progress']) { await t.eval((r) => Router.tab(r), r); await t.page.waitForTimeout(500); const a = await audit(t, { contrast: false }); if (a.over > 0 || a.wide.length) fails.push(`${tag} ${r}: sideways overflow ${a.over}px ${JSON.stringify(a.wide).slice(0, 300)}`); for (const x of a.clip) if (x.how !== 'ellipsis') fails.push(`${tag} ${r}: ${x.how} ${x.el} "${x.text}"`); }
  await t.eval(() => { Router.tab('home'); S.settings.logMode = 'focus'; Workout.start({ tplId: S.templates[0].id }); }); await t.page.waitForTimeout(900); await closeOverlays(t);
  const measure = (label) => t.eval((label) => { const q = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom), l: Math.round(r.left), r: Math.round(r.right), h: Math.round(r.height) }; };
    const sts = [...document.querySelectorAll('.wk-m-focus .wk-st')].map(el => { const r = el.getBoundingClientRect(); return { t: Math.round(r.top), b: Math.round(r.bottom) }; });
    const hit = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (el === h || el.contains(h)); };
    return { label, vh: innerHeight, hdr: q('.wk-hdr'), top: q('.wk-f-top'), title: q('.wk-f-title'), strip: q('.wk-f-strip'), sts, dock: q('.wk-f-dock'), done: q('[data-act="wk:fDone"]'), doneHit: hit('[data-act="wk:fDone"]'), skip: q('[data-act="wk:restSkip"]'), skipHit: hit('[data-act="wk:restSkip"]'), minusHit: hit('.wk-m-focus .wk-st .wk-st-b'), docH: document.documentElement.scrollHeight, over: document.documentElement.scrollWidth - innerWidth }; }, label);
  const check = (m) => {
    notes.push(`${tag} ${m.label}: top area ${m.top ? m.top.h : '-'}px, steppers ${JSON.stringify(m.sts)}, dock ${JSON.stringify(m.dock)}, page ${m.docH} of ${m.vh}`);
    if (m.over > 0) fails.push(`${tag} ${m.label}: scrolls sideways by ${m.over}px`);
    const last = m.sts[m.sts.length - 1];
    if (m.dock && last && last.b > m.dock.t + 2) fails.push(`${tag} ${m.label}: the reps row (ends y=${last.b}) runs under the Done/rest dock (starts y=${m.dock.t})`);
    if (m.done && (m.done.b > m.vh + 1)) fails.push(`${tag} ${m.label}: Done ends at y=${m.done.b}, below the screen (${m.vh})`);
    if (m.done && m.doneHit === false) fails.push(`${tag} ${m.label}: Done is covered by something`);
    if (m.sts[0] && m.hdr && m.sts[0].t < m.hdr.b - 1) fails.push(`${tag} ${m.label}: the weight row (starts y=${m.sts[0].t}) is under the header (ends y=${m.hdr.b})`);
    if (m.top && m.top.h < 100) fails.push(`${tag} ${m.label}: only ${m.top.h}px left for the exercise name, last time and the suggestion (they scroll inside that strip)`);
    if (m.minusHit === false) fails.push(`${tag} ${m.label}: the − button of the weight is covered`);
  };
  check(await measure('focus')); await t.page.screenshot({ path: `shots/qa-phone/short-${tag}-focus.png` });
  await t.eval(() => document.querySelector('[data-act="wk:fDone"]').click()); await t.page.waitForTimeout(900);
  const m2 = await measure('focus resting'); check(m2); if (m2.skip && m2.skipHit === false) fails.push(`${tag} focus resting: Skip is covered`); if (m2.skip && m2.skip.b > m2.vh + 1) fails.push(`${tag} focus resting: Skip is below the screen`);
  await t.page.screenshot({ path: `shots/qa-phone/short-${tag}-rest.png` });
  await t.eval(() => { S.settings.showRPE = true; Router.refresh(); }); await t.page.waitForTimeout(600); check(await measure('focus with RPE on')); await t.page.screenshot({ path: `shots/qa-phone/short-${tag}-rpe.png` });
  await t.close();
}
console.log(notes.join('\n')); console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS'); process.exit(fails.length ? 1 : 0);
