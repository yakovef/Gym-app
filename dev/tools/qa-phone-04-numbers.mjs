// qa-phone 04: big numbers on a 360 px phone. A 4-digit weight in pounds and 3-digit reps in the live workout (focus and list),
// and a 4-digit estimated max on the exercise page. FAIL when a number or its unit is cut or runs under a neighbour.
import { open, look } from './qa-phone-lib.mjs';
const W = +(process.argv[2] || 360), H = W === 360 ? 740 : 844;
const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: 'light' });
await t.page.waitForTimeout(600); await look(t, 'day');
const fails = [];
await t.eval(() => { S.settings.units = 'lb'; S.settings.logMode = 'focus'; Workout.start({ tplId: 'tpl_monday' }); }); await t.page.waitForTimeout(900);
for (const lb of [1002.5, 1025.15, 1100]) {
  await t.eval((lb) => { const s = S.active.ex[0].sets[0]; s.w = lb / 2.2046226218; s.r = 120; s.edited = true; Store.saveActiveSoon(); Router.refresh(); }, lb); await t.page.waitForTimeout(500);
  const r = await t.eval(() => { const out = []; document.querySelectorAll('.wk-m-focus .wk-st').forEach(st => { const mid = st.querySelector('.wk-st-mid').getBoundingClientRect(); const inp = st.querySelector('input'); const u = st.querySelector('.wk-st-u'); const btns = [...st.querySelectorAll('.wk-st-b')].map(b => b.getBoundingClientRect()); const ir = inp.getBoundingClientRect(); const ur = u ? u.getBoundingClientRect() : null; const shown = inp.value || inp.placeholder;
      const cv = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(inp); cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const tw = cv.measureText(shown).width;
      out.push({ shown, unit: u ? u.textContent : '', mid: [Math.round(mid.left), Math.round(mid.right)], input: [Math.round(ir.left), Math.round(ir.right)], textW: Math.round(tw), unitBox: ur ? [Math.round(ur.left), Math.round(ur.right)] : null, plus: Math.round(btns[1].left), minus: Math.round(btns[0].right) }); }); return out; });
  for (const x of r) {
    if (x.unitBox && x.unitBox[1] > x.plus + 0.5) fails.push(`focus ${W}px: "${x.shown} ${x.unit}": the unit ends at x=${x.unitBox[1]} but the + button starts at x=${x.plus} (unit runs under the button)`);
    if (x.input[0] < x.minus - 0.5) fails.push(`focus ${W}px: "${x.shown}": the number starts at x=${x.input[0]}, under the − button that ends at x=${x.minus}`);
    if (x.textW > x.input[1] - x.input[0] + 1) fails.push(`focus ${W}px: "${x.shown}": text is ${x.textW}px wide in a ${x.input[1] - x.input[0]}px field (digits cut)`);
  }
  await t.page.screenshot({ path: `shots/qa-phone/numbers-${W}-focus-${String(lb).replace('.', '_')}.png` });
}
/* list mode: are typed values cut inside their fields? */
await t.eval(() => { S.settings.logMode = 'list'; const a = S.active; a.ex.forEach(e => e.sets.forEach(s => { s.w = 1002.5 / 2.2046226218; s.r = 120; s.edited = true; })); Router.refresh(); }); await t.page.waitForTimeout(600);
const li = await t.eval(() => [...document.querySelectorAll('.wk-m-list input.wk-in')].slice(0, 6).map(inp => { const cs = getComputedStyle(inp); const cv = document.createElement('canvas').getContext('2d'); cv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; const shown = inp.value || inp.placeholder; return { shown, textW: Math.round(cv.measureText(shown).width), inner: Math.round(inp.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), label: inp.getAttribute('aria-label') }; }));
for (const x of li) if (x.textW > x.inner + 1) fails.push(`list ${W}px: "${x.shown}" (${x.label}) is ${x.textW}px wide in a ${x.inner}px field`);
await t.page.screenshot({ path: `shots/qa-phone/numbers-${W}-list.png` });
/* exercise page: the three headline numbers */
await t.eval(() => { const s = Calc.sessionsDesc().find(x => x.ex.some(e => e.exId === 'leg_press' || e.exId === 'bench_bb')); const e = s.ex.find(e => e.exId === 'bench_bb') || s.ex[0]; e.sets.forEach(st => { st.w = 455; st.r = 10; }); window.__ex = e.exId; S.active = null; Store.save && Store.save(); Router.tab('home'); Router.go('exercise', { id: e.exId }); }); await t.page.waitForTimeout(800);
const ex = await t.eval(() => [...document.querySelectorAll('#view *')].filter(el => el.children.length === 0 || [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim())).filter(el => { const cs = getComputedStyle(el); return el.scrollWidth > el.clientWidth + 1 && cs.overflowX === 'hidden' && /\d/.test(el.textContent) && el.getBoundingClientRect().top < innerHeight; }).map(el => ({ cls: el.className, text: el.textContent.trim().slice(0, 30), sw: el.scrollWidth, cw: el.clientWidth })));
for (const x of ex) fails.push(`exercise page ${W}px: "${x.text}" needs ${x.sw}px, has ${x.cw}px (cut with …) [.${x.cls}]`);
await t.page.screenshot({ path: `shots/qa-phone/numbers-${W}-exercise.png` });
console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'PASS'); console.log('errors', JSON.stringify(t.errors).slice(0, 300));
await t.close(); process.exit(fails.length ? 1 : 0);
