// FINDING: a second reset deletes workouts without the safety copy the sheet promises.
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const t = await boot({ seed: seedOf('demo'), file: FILE });
const resetUI = async () => { await t.eval(() => { while (Router.overlays().length) Router.back(); Router.go('data'); }); await t.wait(700); await t.eval(() => { Act.run('pf:reset', document.body); }); await t.confirm(true); await t.wait(700); const promise = await t.eval(() => (document.querySelector('.pf-rs .pf-imp-safe') || {}).innerText); await t.page.fill('#pf-rs-in', 'DELETE'); await t.wait(200); await t.page.click('#pf-rs-go'); await t.wait(1300); return promise; };
await resetUI();                                           // first reset: 63 workouts go into the safety copy
await t.eval(() => Act.run('pf:obSkip', document.body)); await t.wait(900);
for (let i = 0; i < 3; i++) {                              // start over: three new workouts
  await t.eval(() => { Workout.start({ empty: true }); }); await t.wait(900);
  await t.eval((i) => { S.active.name = 'After the reset ' + (i + 1); S.active.ex.push({ key: 'e' + i, exId: 'bench_bb', note: '', rest: null, lo: null, hi: null, link: false, sets: [{ id: 's' + i, w: 50 + i, r: 5, k: 'n', done: false }] }); Router.refresh(); }, i); await t.wait(400);
  await tick(t, 1);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000);
  await t.eval(() => { while (Router.overlays().length) Router.back(); Router.tab('home'); }); await t.wait(500);
}
const newIds = await t.eval(() => S.sessions.map(s => s.id));
ok(newIds.length === 3, 'setup: 3 workouts logged after the first reset', newIds.length);
const promise = await resetUI();                           // second reset
console.log('  the reset sheet says:', promise);
const after = await t.eval((ids) => ({ log: S.sessions.length, copies: Store.getSnapshots().map(x => ({ key: x.key, reason: x.reason, workouts: x.sessions, hasNew: x.state.sessions.some(s => ids.includes(s.id)) })) }), newIds);
console.log('  after the second reset:', JSON.stringify(after));
ok(after.copies.some(c => c.hasNew), 'the 3 workouts deleted by the second reset are in a safety copy, as the sheet promises', after.copies);
await t.close();
done('qa-data-F2-second-reset ' + FILE);
