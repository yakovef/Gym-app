// Switch-over while a workout is in progress: started and half logged in today's app, then the new live build opens on the same storage.
import { boot, ok, done, tick, seedOf, LIVE, TODAY } from './qa-data-lib.mjs';
let storage, draft, after;
{
  const t = await boot({ seed: seedOf('demo'), file: TODAY, wait: 1500 });
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(1000);
  await tick(t, 5); await t.wait(600);
  await t.eval(() => { S.active.notes = 'note typed in the old app'; S.active.ex[1].note = 'cue'; Store.flushActive(); });
  draft = await t.eval(() => JSON.parse(localStorage.getItem('gymlog.v2.active')));
  storage = await t.dump(); delete storage.__seeded;
  ok(draft && draft.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) === 5, 'today\'s app: workout in progress with 5 ticked sets stored', draft && draft.ex.map(e => e.sets.filter(s => s.done).length));
  await t.close();
}
{
  const t = await boot({ seed: storage, file: LIVE, wait: 1500, now: '2026-12-23T12:20:00+02:00' });
  const a = await t.eval(() => S.active && ({ n: S.active.ex.reduce((m, e) => m + e.sets.filter(s => s.done).length, 0), vals: S.active.ex.flatMap(e => e.sets.filter(s => s.done).map(s => [e.exId, s.w, s.r])), notes: S.active.notes, exNote: S.active.ex[1].note, name: S.active.name, tplId: S.active.tplId, route: Router.cur().name }));
  const want = draft.ex.flatMap(e => e.sets.filter(s => s.done).map(s => [e.exId, s.w, s.r]));
  ok(a && a.n === 5 && JSON.stringify(a.vals) === JSON.stringify(want) && a.notes === 'note typed in the old app' && a.exNote === 'cue', 'new live build: the workout in progress is there with the same 5 sets, weights, reps and notes', a);
  await t.eval(() => { if (Router.cur().name !== 'workout') Router.go('workout'); }); await t.wait(800);
  await tick(t, 1);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1200);
  const d = await t.eval(() => JSON.parse(localStorage.getItem('gymlog.v2')));
  const s = d.sessions[d.sessions.length - 1];
  ok(d.sessions.length === 64 && s.ex.reduce((n, e) => n + e.sets.length, 0) === 6 && s.notes === 'note typed in the old app' && s.tplId === 'tpl_monday' && s.date === '2026-12-23' && s.dur > 0 && s.dur < 3600, 'finished in the new build: one workout, 6 sets, notes, routine, date and a sane duration', { n: d.sessions.length, sets: s.ex.map(e => e.sets.length), dur: s.dur, date: s.date });
  ok(JSON.stringify(d.sessions.slice(0, 63)) === JSON.stringify(JSON.parse(storage['gymlog.v2']).sessions), 'the 63 older workouts are byte-identical after the first save by the new build');
  ok(t.errors.length === 0, 'no console errors', t.errors.slice(0, 3));
  after = await t.dump(); delete after.__seeded;
  await t.close();
}
{ // going back: today's app opens the log the new build has written
  const t = await boot({ seed: after, file: TODAY, wait: 1500 });
  const want = JSON.parse(after['gymlog.v2']);
  const got = await t.eval(() => { Store.flush(true); return JSON.parse(localStorage.getItem('gymlog.v2')); });
  ok(JSON.stringify(got.sessions) === JSON.stringify(want.sessions) && JSON.stringify(got.templates) === JSON.stringify(want.templates) && JSON.stringify(got.body) === JSON.stringify(want.body) && JSON.stringify(got.plan) === JSON.stringify(want.plan), 'rollback: today\'s app opens and re-saves the new build\'s log with workouts, routines, body log and plan identical', { n: got.sessions.length });
  ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'rollback: no crash in today\'s app', t.errors.slice(0, 2));
  await t.close();
}
done('qa-data-12-switch-midworkout');
