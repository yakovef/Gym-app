// 7. Two tabs on the same storage.
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const KEY = FILE === LIVE ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo'); const N0 = 63;
const disk = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
const fileUrl = (t) => t.page.url();
const second = async (t) => { const p = await t.ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(String(e))); await p.clock.setFixedTime(new Date('2026-12-23T12:00:00+02:00')); await p.goto(fileUrl(t)); await p.waitForTimeout(1200); p.__errs = errs; return p; };
const finishIn = async (t, p, tpl, n) => { await p.evaluate((tpl) => { Workout.start({ tplId: tpl }); }, tpl); await p.waitForTimeout(900); await tick(t, n, p); await p.evaluate(() => Act.run('wk:finish', document.body)); await p.waitForTimeout(700); if (await p.$('.dialog [data-dv="1"]')) await t.confirm(true, p); await p.waitForTimeout(900); };

{ // B opened earlier and idle; A finishes; B changes a setting afterwards
  const t = await boot({ seed, file: FILE }); const B = t.page; const A = await second(t);
  await finishIn(t, A, 'tpl_monday', 3);
  ok((await disk(A)).sessions.length === N0 + 1, 'A finished a workout (64 on disk)');
  await B.waitForTimeout(500);
  await B.evaluate(() => { Router.go('settings'); }); await B.waitForTimeout(500);
  await B.evaluate(() => { Act.run('pf:units', { dataset: { v: 'lb' } }); }); await B.waitForTimeout(900);
  let d = await disk(B);
  ok(d.sessions.length === N0 + 1 && d.settings.units === 'lb', 'B changes a setting afterwards: A\'s workout is still stored, and the setting too', { n: d.sessions.length, units: d.settings.units });
  // B finishes another workout afterwards
  await finishIn(t, B, 'tpl_tuesday', 2);
  d = await disk(B);
  ok(d.sessions.length === N0 + 2, 'B finishes another workout: both workouts stored', d.sessions.length);
  await A.waitForTimeout(600);
  ok(await A.evaluate(() => S.sessions.length) === N0 + 2 && await A.evaluate(() => S.settings.units) === 'lb', 'A sees B\'s workout and setting');
  // both change different things inside the same save window
  await A.evaluate(() => { S.settings.restSec = 120; Store.commit(); });
  await B.evaluate(() => { S.sessions[0].notes = 'edited in B'; S.body.push({ date: '2026-12-23', w: 80 }); Store.commit(); });
  await A.waitForTimeout(1200);
  d = await disk(A);
  ok(d.settings.restSec === 120 && d.sessions[0].notes === 'edited in B' && d.body.some(b => b.date === '2026-12-23') && d.sessions.length === N0 + 2, 'simultaneous edits of different things in A and B both survive', { rest: d.settings.restSec, notes: d.sessions[0].notes, n: d.sessions.length });
  // delete in A, edit elsewhere in B
  const victim = await A.evaluate(() => S.sessions[5].id);
  await A.evaluate(() => { S.sessions.splice(5, 1); Store.commit(); Store.flush(); }); await B.waitForTimeout(600);
  await B.evaluate(() => { S.settings.sound = false; Store.commit(); }); await B.waitForTimeout(800);
  d = await disk(B);
  ok(!d.sessions.some(s => s.id === victim) && d.sessions.length === N0 + 1, 'a workout deleted in A stays deleted after B saves', d.sessions.length);
  ok(A.__errs.length === 0 && t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'no crashes', A.__errs.concat(t.errors).slice(0, 3));
  await t.close();
}
{ // one workout in progress, seen in both tabs; finished in both almost at once
  const t = await boot({ seed, file: FILE }); const B = t.page;
  await B.evaluate(() => { Workout.start({ tplId: 'tpl_monday' }); }); await B.waitForTimeout(900);
  await tick(t, 3, B); await B.waitForTimeout(600);
  const A = await second(t);
  ok(await A.evaluate(() => !!S.active && S.active.ex[0].sets.filter(s => s.done).length === 3), 'a second tab opens the same workout in progress');
  await tick(t, 1, A); await A.waitForTimeout(700);
  ok(await B.evaluate(() => S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0)) === 4, 'a set ticked in A shows up in B');
  // finish in A (confirm), then at once in B
  await A.evaluate(() => { Router.go('workout'); }); await A.waitForTimeout(500);
  await B.evaluate(() => { Router.go('workout'); }); await B.waitForTimeout(500);
  await A.evaluate(() => Act.run('wk:finish', document.body)); await B.evaluate(() => Act.run('wk:finish', document.body));
  await A.waitForSelector('.dialog [data-dv="1"]'); await B.waitForSelector('.dialog [data-dv="1"]'); await A.waitForTimeout(500);
  await A.evaluate(() => document.querySelector('.dialog [data-dv="1"]').click());
  await B.evaluate(() => document.querySelector('.dialog [data-dv="1"]').click());
  await A.waitForTimeout(1500);
  const d = await disk(A);
  const today = d.sessions.filter(s => s.date === '2026-12-23');
  ok(today.length === 1, 'the same workout finished in two tabs at once is saved once', today.map(s => s.id + ' ' + s.ex.reduce((n, e) => n + e.sets.length, 0) + ' sets'));
  await t.close();
}
done('qa-data-07-tabs ' + FILE);
