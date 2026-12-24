// 10. Dates: clock set back, time-zone change between launches, daylight-saving change.
import { boot, ok, done, tick, seedOf, PREVIEW } from './qa-data-lib.mjs';
const seed = seedOf('demo'); const N0 = 63;
const finish = async (t) => { await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000); };
const view = (t) => t.eval(() => { const s = S.sessions[S.sessions.length - 1]; const wk = Calc.weekGoal(); return { date: s.date, week: D.weekStart(s.date), today: D.today(), thisWeek: D.weekStart(D.today()), n: wk.n, onDate: Calc.onDate(s.date).length, total: S.sessions.length }; });
let storage;
{ // late-evening workout in Jerusalem (weeks start on Sunday in the demo data)
  const t = await boot({ seed, file: PREVIEW, tz: 'Asia/Jerusalem', now: '2026-12-26T23:10:00+02:00' });   // Saturday night
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900); await tick(t, 3); await finish(t);
  const v = await view(t); console.log('   Jerusalem Sat 23:10:', JSON.stringify(v));
  ok(v.date === '2026-12-26' && v.week === '2026-12-20', 'Saturday 23:10 workout is filed under Saturday, in the week that started Sunday the 20th', v);
  await t.eval(() => Store.flush(true)); storage = await t.dump(); delete storage.__seeded;
  await t.close();
}
for (const [tz, label] of [['Pacific/Auckland', 'a zone where it is already Sunday'], ['America/Los_Angeles', 'a zone 10 hours behind']]) {
  const t = await boot({ seed: storage, file: PREVIEW, tz, now: '2026-12-26T23:30:00+02:00' });
  const v = await view(t); console.log(`   relaunch in ${tz}:`, JSON.stringify(v));
  ok(v.date === '2026-12-26' && v.week === '2026-12-20' && v.onDate === 1 && v.total === N0 + 1, `time-zone change (${label}): the workout stays on Saturday the 26th, same week`, v);
  for (const r of ['history', 'progress']) { await t.eval((r) => Router.tab(r), r); await t.wait(700); }
  ok(t.errors.length === 0, `time-zone change (${label}): History and Progress open without errors`, t.errors.slice(0, 2));
  ok(JSON.stringify(JSON.parse(await t.eval(() => { Store.flush(true); return localStorage.getItem('gymlog.next'); })).sessions) === JSON.stringify(JSON.parse(storage['gymlog.next']).sessions), `time-zone change (${label}): stored workouts unchanged after a save`);
  await t.close();
}
{ // clock set back a day, then forward again
  const t = await boot({ seed: storage, file: PREVIEW, tz: 'Asia/Jerusalem', now: '2026-12-25T12:00:00+02:00' });   // device says Friday, the log has a Saturday workout
  const a = await view(t);
  ok(a.total === N0 + 1 && t.errors.length === 0, 'clock set back a day: app opens, "future" workout kept', a);
  await t.eval(() => { Workout.start({ tplId: 'tpl_tuesday' }); }); await t.wait(900); await tick(t, 2); await finish(t);
  const b = await view(t);
  ok(b.date === '2026-12-25' && b.total === N0 + 2, 'workout logged with the clock set back is filed under the day the phone shows', b);
  for (const r of ['history', 'progress', 'home']) { await t.eval((r) => Router.tab(r), r); await t.wait(700); }
  await t.page.clock.setFixedTime(new Date('2026-12-27T09:00:00+02:00')); await t.page.reload(); await t.wait(1300);
  const c = await t.eval(() => ({ n: S.sessions.length, days: S.sessions.slice(-2).map(s => s.date) }));
  ok(c.n === N0 + 2 && c.days.join() === '2026-12-26,2026-12-25' && t.errors.length === 0, 'clock corrected again: both workouts still there under their days', { c, errs: t.errors.slice(0, 2) });
  await t.close();
}
{ // daylight saving: Beirut skips 00:00-01:00 on Sunday 29 March 2026 (local midnight does not exist that day)
  const t = await boot({ seed: {}, file: PREVIEW, tz: 'Asia/Beirut', now: '2026-03-29T03:30:00+03:00' });
  const d = await t.eval(() => { S.settings.weekStart = 0; const out = { today: D.today(), add: [], weeks: {}, diff: D.diff('2026-03-30', '2026-03-28') };
    let k = '2026-03-26'; for (let i = 0; i < 6; i++) { out.add.push(k); out.weeks[k] = D.weekStart(k); k = D.add(k, 1); } return out; });
  console.log('   Beirut DST:', JSON.stringify(d));
  ok(d.today === '2026-03-29' && d.add.join() === '2026-03-26,2026-03-27,2026-03-28,2026-03-29,2026-03-30,2026-03-31' && d.diff === 2 && d.weeks['2026-03-28'] === '2026-03-22' && d.weeks['2026-03-29'] === '2026-03-29' && d.weeks['2026-03-30'] === '2026-03-29', 'day arithmetic across the daylight-saving night: no day skipped or repeated, weeks correct');
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); Workout.start({ empty: true }); }); await t.wait(900);
  await t.eval(() => { S.active.ex.push({ key: 'e1', exId: 'bench_bb', note: '', rest: null, lo: null, hi: null, link: false, sets: [{ id: 's1', w: 50, r: 5, k: 'n', done: false }] }); Router.refresh(); }); await t.wait(400);
  await tick(t, 1); await finish(t);
  await t.eval(() => { Workout.start({ empty: true, date: '2026-03-29' }); }); await t.wait(900);
  await t.eval(() => { S.active.ex.push({ key: 'e2', exId: 'bench_bb', note: '', rest: null, lo: null, hi: null, link: false, sets: [{ id: 's2', w: 50, r: 5, k: 'n', done: false }] }); Router.refresh(); }); await t.wait(400);
  await tick(t, 1); await finish(t);
  const s = await t.eval(() => S.sessions.map(x => ({ date: x.date, wk: D.weekStart(x.date) })));
  ok(s.length === 2 && s.every(x => x.date === '2026-03-29' && x.wk === '2026-03-29'), 'workouts on the daylight-saving day (live and back-dated) are filed under that day and week', s);
  await t.close();
}
done('qa-data-10-dates');
