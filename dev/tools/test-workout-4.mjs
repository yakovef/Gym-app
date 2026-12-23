// W1 workout with the real Insights part (build: --only 41-workout,48-insights --out dist/workout-insights.html):
// the plateau line shows exactly Insights.plateau(exId).msg (+ target) and nothing when it is null.
// Run: node tools/test-workout-4.mjs
import { boot, ok, eq, summary } from './test-workout-lib.mjs';
{
  const t = await boot({ file: process.env.WK_FILE || 'dist/workout-insights.html' });
  const all = await t.eval(() => { const ids = new Set(); S.sessions.forEach(s => s.ex.forEach(e => ids.add(e.exId))); return [...ids].map(id => [id, Insights.plateau(id)]); });
  const flat = all.filter(x => x[1]);
  console.log('  demo data: plateau on', flat.map(x => x[0] + ' → ' + x[1].msg).join(' | ') || '(none)');
  ok(all.every(([id, p]) => p === null || (typeof p.msg === 'string' && p.msg.length > 0)), '4 Insights.plateau returns null or a message');
  // a workout with one stalled lift (if the demo has one) and one that is fine
  const fine = all.find(x => !x[1] && x[0] !== 'bench_bb');
  const ids = [flat.length ? flat[0][0] : null, fine[0]].filter(Boolean);
  await t.start({ empty: true });
  await t.eval((ids) => { ExUI.pick = async () => ids; }, ids);
  await t.tap('.wk-empty [data-act="wk:addEx"]'); await t.wait(350);
  for (let i = 0; i < ids.length; i++) {
    if (i) { await t.tap('[data-act="wk:fStep"][data-dir="1"]'); await t.wait(250); }
    const want = await t.eval((id) => { const p = Insights.plateau(id); if (!p || !p.msg) return null; const tg = p.target && (isNum(p.target.w) || isNum(p.target.r)) ? ' · aim for ' + F.set(p.target, Ex.type(id)) : ''; return p.msg + tg; }, ids[i]);
    const got = await t.eval(() => { const el = document.querySelector('.wk-plateau'); return el ? el.textContent.trim() : null; });
    if (want) { ok(got !== null && got.startsWith(want.split(' · aim for ')[0]), `4 ${ids[i]}: the line carries Insights.plateau().msg`, [got, want]); console.log('  line: ' + got); }
    else eq(got, null, `4 ${ids[i]}: no line when there is no plateau`);
    ok(!/NaN|undefined|null/.test(await t.eval(() => document.getElementById('view').innerText)), `4 ${ids[i]}: no junk text`);
  }
  if (flat.length) await t.shot('workout/t/4-plateau-real');
  ok(flat.length > 0, '4 the demo data has a stalled lift to show (otherwise this test proves little)');
  await t.tap('[data-act="wk:fStep"][data-dir="-1"]'); await t.wait(250);
  eq(await t.eval(() => document.querySelectorAll('#wk-focus .wk-plateau').length), 1, '4 focus: one line');
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  eq(await t.eval(() => document.querySelectorAll('#wk-list .wk-plateau').length), 1, '4 list: one line, on the stalled lift only');
  await t.shot('workout/t/4-plateau-list');
  t.noErrors('4');
  await t.close();
}
summary('test-workout-4');
