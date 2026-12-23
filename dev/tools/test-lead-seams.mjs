// Seams between the screens that no single package owns (run on a full build):
//   1. a home version started from the builder counts as its routine's day (saved workout carries the routine's id)
//   2. weight steps stay round in pounds and an assisted bodyweight load can go below zero
//   3. no target is offered for an exercise the home kit cannot do
//   4. a routine shows the same time as the builder's estimate for the same rows
// Usage: node tools/test-lead-seams.mjs [--file dist/next.html]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/next.html';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : '  -> ' + JSON.stringify(x))); if (!c) fails++; };
const t = await open({ seed: 'demo', file: FILE, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', theme: 'light', dpr: 1 });
const p = t.page; await p.waitForTimeout(600);

// 1 ---------------------------------------------------------------
const tpl = await t.eval(() => { const x = S.templates.find(q => /Shoulders/.test(q.name)); return { id: x.id, name: x.name, n: S.sessions.length, last: (Tpl.lastDone(x.id) || {}).date }; });
await t.eval((id) => Builder.open({ fromTpl: id, place: 'home' }), tpl.id); await p.waitForTimeout(700);
const pvTxt = await t.eval(() => { const s = document.querySelector('.sheet.show') || document.querySelector('.sheet'); return s ? s.innerText.replace(/\s+/g, ' ').slice(0, 80) : ''; });
ok(/home/i.test(pvTxt), 'the builder opens on the home version: "' + pvTxt + '"');
await p.click('[data-act="bd:start"]'); await p.waitForTimeout(1200);
const act = await t.eval(() => S.active && ({ tplId: S.active.tplId, forTpl: S.active.forTpl, place: S.active.place, name: S.active.name, n: S.active.ex.length, route: Router.cur().name }));
ok(act && act.route === 'workout' && act.place === 'home' && act.forTpl === tpl.id && act.tplId === null, 'workout started at home, tied to the routine without being the routine', act);
await p.reload(); await p.waitForTimeout(900);
ok(await t.eval((id) => !!S.active && S.active.forTpl === id, tpl.id), 'the tie survives a reload of the app');
await t.eval(() => { S.active.ex.forEach((e, i) => e.sets.forEach(s => { if (i < 2) { if (Ex.type(e.exId) !== 'bw') s.w = s.w || 12; s.r = s.r || 10; s.done = true; s.at = Date.now(); } })); Store.saveActiveSoon(); Router.go('workout'); });
await p.waitForTimeout(700);
await p.click('[data-act="wk:finish"]'); await p.waitForTimeout(900);
const sure = await p.$('.dialog [data-dv="1"]'); if (sure) { await sure.click(); await p.waitForTimeout(1500); } else { const b = p.getByText('Finish & save'); if (await b.count()) { await b.first().click(); await p.waitForTimeout(1500); } }
const done = await t.eval((id) => { const s = S.sessions[S.sessions.length - 1]; return { n: S.sessions.length, tplId: s.tplId, place: s.place, name: s.name, date: s.date, active: !!S.active, lastDone: (Tpl.lastDone(id) || {}).date, route: Router.cur().name,
  tplEx: Tpl.get(id).ex.map(r => r.exId).join(), tplPlace: Tpl.get(id).place || null }; }, tpl.id);
ok(done.n === tpl.n + 1 && !done.active, 'the workout was saved', done);
ok(done.tplId === tpl.id && done.place === 'home', 'it counts as the routine and is marked as done at home', done);
ok(done.lastDone === '2026-12-23', 'the routine\'s "last done" is today (was ' + tpl.last + ')');
const before = await t.eval((id) => Tpl.get(id).ex.length, tpl.id);
ok(done.tplPlace === null && before > 0, 'the routine itself is unchanged (still a gym routine)');

// 2 ---------------------------------------------------------------
const steps = await t.eval(() => {
  const out = {};
  out.kg = [Kit.step('bench_bb', 62.5, 1), Kit.step('bench_bb', 62.5, -1), Kit.step('bench_bb', 63, 1), Kit.step('bench_bb', 0, -1)];
  out.bwDown = Kit.step('pullup', 0, -1); out.bwUp = Kit.step('pullup', -10, 1);
  out.home = [Kit.step('curl_db', 12, 1, 'home'), Kit.step('curl_db', 16, 1, 'home'), Kit.step('curl_db', 8, -1, 'home')];
  S.settings.units = 'lb';
  const lb = (kg) => Math.round(kg / LB * 100) / 100;
  out.lb = [lb(Kit.step('bench_bb', 65, 1)), lb(Kit.step('bench_bb', 65, -1)), lb(Kit.step('bench_bb', 145 * LB, 1))];
  S.settings.units = 'kg';
  return out;
});
ok(JSON.stringify(steps.kg) === '[65,60,65,0]', 'kg steps land on multiples and stop at zero', steps.kg);
ok(steps.bwDown < 0 && steps.bwUp > -10, 'a bodyweight move can be stepped into assistance (below zero) and back', [steps.bwDown, steps.bwUp]);
ok(JSON.stringify(steps.home) === '[16,16,8]', 'at home the step is the next dumbbell that exists', steps.home);
ok(steps.lb.every(x => Math.abs(x / 2.5 - Math.round(x / 2.5)) < 0.011) && steps.lb[2] === 150, 'in pounds the steps are round pound numbers', steps.lb);

// 3 ---------------------------------------------------------------
const sug = await t.eval(() => ({ can: Kit.canDo('incline_db', 'home'), home: Kit.suggest('incline_db', 8, 12, 'home'), gym: !!Kit.suggest('incline_db', 8, 12, 'gym'), curl: !!Kit.suggest('curl_db', 8, 12, 'home') }));
ok(sug.can === false && sug.home === null && sug.gym && sug.curl, 'no home target for an exercise the kit cannot do; others still get one', sug);

// 4 ---------------------------------------------------------------
const est = await t.eval(() => Tpl.all().map(x => { const h = Builder.homeVersion(x.id); return [x.name, Tpl.estMin(x), Math.max(5, Math.round(Tpl.estSec(x.ex, x.place) / 300) * 5), h ? h.est : null, h ? Math.max(5, Math.round(Tpl.estSec(h.ex, 'home') / 300) * 5) : null]; }));
ok(est.every(r => r[1] === r[2] && r[3] === r[4]), 'routine times and builder times come from one formula', est.slice(0, 3));
ok(t.errors.length === 0, 'no console errors', t.errors.slice(0, 3));
await t.close();
console.log(fails ? fails + ' FAILED' : 'all seam checks passed'); if (fails) process.exitCode = 1;
