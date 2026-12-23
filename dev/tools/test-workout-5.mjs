// W1 workout inside the full app (build: python3 build.py --channel preview --out dist/workout-full.html):
// the finish hand-off to the summary, the real picker / plate calculator / warm-up tool, leaving and coming back.
// Run: node tools/test-workout-5.mjs
import { boot, ok, eq, summary } from './test-workout-lib.mjs';
const FILE = process.env.WK_FILE || 'dist/workout-full.html';
{
  const t = await boot({ file: FILE });
  const live0 = await t.liveKey();
  const n0 = await t.eval(() => S.sessions.length);
  await t.eval(() => { window.__ach = 0; const c = Ach.check; Ach.check = function () { window.__ach++; return c.apply(this, arguments); };
    window.__rep = []; const r = Router.replace; Router.replace = function (name, p) { window.__rep.push([name, JSON.parse(JSON.stringify(p || {})), S.active === null, S.sessions.length]); return r.apply(this, arguments); }; });
  await t.start({ tplId: 'tpl_monday' });
  ok(await t.page.$('#wk-focus .wk-st'), '5 focus mode in the full app');
  ok(await t.eval(() => document.body.classList.contains('no-tabbar') && getComputedStyle(document.getElementById('tabbar')).visibility === 'hidden'), '5 the tab bar is out of the way');
  ok(await t.eval(() => { const d = document.querySelector('.wk-f-done').getBoundingClientRect(); return d.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }), '5 Done on screen, nothing too wide');
  // real plate calculator
  await t.wait(300);
  await t.tap('.wk-st-pl'); await t.wait(450);
  ok(await t.eval(() => Router.overlays().length === 1 && /65/.test(document.getElementById('overlay-root').innerText)), '5 Plates opens the real calculator for 65 kg');
  await t.shot('workout/t/5-plates');
  await t.closeSheet();
  // real warm-up tool
  await t.tap('.wk-f-more'); await t.choose('Add warm-up sets'); await t.wait(150);
  let a = await t.active();
  const warm = a.ex[0].sets.filter(s => s.k === 'w').length;
  ok(warm >= 1 && a.fs === a.ex[0].sets[0].id, '5 the real warm-up tool adds sets and the first one is in front', warm);
  ok(await t.eval(() => { const w = +document.querySelector('.wk-f-in[data-f="w"]').placeholder; return w > 0 && w < 65; }), '5 warm-up is prefilled lighter than the working weight');
  // real picker
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  await t.tap('.sheet [data-act="wk:addEx"]'); await t.wait(600);
  ok(await t.eval(() => Router.overlays().length >= 1 && !!document.querySelector('#overlay-root input')), '5 "Add exercises" opens the real picker');
  await t.shot('workout/t/5-picker');
  await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); }); await t.wait(500);
  // leave the screen and come back: nothing lost, same place
  await t.tap('[data-act="wk:fDone"]'); await t.wait(250);
  const before = await t.active();
  await t.tap('[data-act="wk:min"]'); await t.wait(500);
  ok(await t.eval(() => Router.cur().name !== 'workout' && !!S.active), '5 minimise leaves the workout running');
  await t.shot('workout/t/5-minimised');
  await t.eval(() => Workout.resume()); await t.wait(500);
  const strip = (x) => { const c = JSON.parse(JSON.stringify(x)); delete c.touched; delete c.open; return c; };
  eq(strip(await t.active()), strip(before), '5 coming back: the draft is the same');
  ok(await t.page.$('#wk-f-act .wk-f-rest'), '5 coming back: the rest is still counting');
  await t.skipRest();
  // log the rest and finish → summary
  let guard = 0;
  while (await t.page.$('[data-act="wk:fDone"]') && guard++ < 40) { await t.tap('[data-act="wk:fDone"]'); await t.skipRest(); }
  await t.tap('#wk-f-act [data-act="wk:finish"]'); await t.wait(900);
  const r = await t.eval(() => ({ cur: Router.cur(), rep: window.__rep.filter(x => x[0] === 'summary'), n: S.sessions.length, active: S.active, ach: window.__ach, last: S.sessions[S.sessions.length - 1].id, back: Router.entries.map(e => e.name) }));
  eq(r.cur.name, 'summary', '5 finish lands on the summary');
  ok(r.rep.length === 1 && r.rep[0][1].id === r.last && Array.isArray(r.rep[0][1].ach) && r.rep[0][1].edited === false, '5 Router.replace("summary", {id, ach, edited:false})', r.rep);
  ok(r.rep[0] && r.rep[0][2] === true && r.rep[0][3] === n0 + 1, '5 the session was saved and the draft cleared before the hand-off', r.rep[0]);
  eq([r.n, r.active, r.ach], [n0 + 1, null, 1], '5 one session, no draft, Ach.check ran once');
  ok(!r.back.includes('workout'), '5 Back from the summary does not return to the workout', r.back);
  ok(!/NaN|undefined|\bnull\b/.test(await t.eval(() => document.getElementById('view').innerText)), '5 summary shows no junk');
  await t.shot('workout/t/5-summary');
  // edit that workout → summary with edited:true, Ach.check not run again
  await t.eval((id) => { window.__rep = []; Workout.edit(id); }, r.last); await t.wait(500);
  ok(await t.page.$('#wk-list .wk-card'), '5 edit opens the list');
  await t.tap('[data-act="wk:finish"]'); await t.wait(900);
  if (await t.page.$('.dialog')) await t.confirm(true);
  const e = await t.eval(() => ({ cur: Router.cur().name, rep: window.__rep.filter(x => x[0] === 'summary'), ach: window.__ach, n: S.sessions.length }));
  ok(e.rep.length === 1 && e.rep[0][1].id === r.last && e.rep[0][1].edited === true, '5 saving an edit hands off with edited:true', e.rep);
  eq([e.ach, e.n], [1, n0 + 1], '5 no achievements check and no new session for an edit');
  eq(await t.liveKey(), live0, '5 the live app key is untouched');
  eq(await t.strayKeys(), [], '5 no storage key outside gymlog.next*');
  t.noErrors('5');
  await t.close();
}
/* the screen at every phase in the full app: no errors, no junk, nothing too wide */
for (const [phase, w, h] of [['day', 390, 844], ['golden', 390, 844], ['twilight', 390, 844], ['night', 360, 740]]) {
  const t = await boot({ file: FILE, width: w, height: h });
  await t.phase(phase);
  await t.start({ tplId: 'tpl_friday' });
  for (const mode of ['focus', 'list']) {
    const m = await t.eval(() => ({ txt: /NaN|undefined|\bnull\b|Infinity/.test(document.getElementById('view').innerText), sw: document.documentElement.scrollWidth, iw: innerWidth }));
    ok(!m.txt && m.sw <= m.iw, `5 ${phase} ${w} ${mode}: clean`, m);
    await t.shot(`workout/t/5-${phase}-${mode}`);
    if (mode === 'focus') { await t.tap('[data-act="wk:mode"]'); await t.wait(350); }
  }
  t.noErrors('5 ' + phase);
  await t.close();
}
summary('test-workout-5');
