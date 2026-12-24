// 5. A workout in progress: reloads, double Finish, nothing ticked, edit+cancel, edit+save, discard, past date, midnight.
import { boot, ok, done, tick, richState, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const KEY = FILE === LIVE ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': JSON.stringify(richState()) };
const N0 = 64;
const stored = (t) => t.eval((k) => JSON.parse(localStorage.getItem(k)), KEY);
const doneSets = (t) => t.eval(() => S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) : -1);
const at = (t, iso) => t.page.clock.setFixedTime(new Date(iso));

{ // --- reload in the middle and during a rest
  const t = await boot({ seed, file: FILE });
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await tick(t, 2);
  const rest = await t.eval(() => ({ restEnd: S.active.restEnd, now: Date.now() }));
  // reload at once (inside the 250 ms save debounce): the page-hide handlers must have written the draft
  await tick(t, 1); await t.page.reload(); await t.wait(1300);
  ok(await doneSets(t) === 3, 'reload right after a tick (during the rest): 3 ticked sets still there', await doneSets(t));
  const a = await t.eval(() => ({ vals: S.active.ex[0].sets.slice(0, 3).map(s => [s.w, s.r, s.done]), date: S.active.date, route: Router.cur().name, restEnd: S.active.restEnd }));
  ok(a.vals.every(v => v[2] && v[1] > 0), 'ticked sets keep weight and reps after reload', a.vals);
  ok((await stored(t)).sessions.length === N0, 'no workout saved by a reload');
  // tap Finish twice quickly, then confirm twice quickly
  await t.eval(() => { Router.go('workout'); }); await t.wait(700);
  await t.eval(() => { Act.run('wk:finish', document.body); Act.run('wk:finish', document.body); }); await t.wait(700);
  ok(await t.eval(() => document.querySelectorAll('.dialog').length) === 1, 'double tap on Finish opens one confirmation', await t.eval(() => document.querySelectorAll('.dialog').length));
  await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"]'); b.click(); b.click(); Act.run('wk:finish', document.body); }); await t.wait(1500);
  const s1 = await stored(t);
  ok(s1.sessions.length === N0 + 1 && await t.eval(() => S.sessions.length) === N0 + 1, 'double Finish/confirm saves exactly one workout', { disk: s1.sessions.length, mem: await t.eval(() => S.sessions.length) });
  const last = s1.sessions[s1.sessions.length - 1];
  ok(last.date === '2026-12-23' && last.ex.length === 1 && last.ex[0].sets.length === 3 && last.tplId === 'tpl_monday', 'saved workout: today, 3 sets, linked to its routine', { date: last.date, sets: last.ex.map(e => e.sets.length) });
  ok(await t.eval((k) => localStorage.getItem(k + '.active')) === null && await t.eval(() => S.active === null), 'draft removed after Finish');
  await t.page.reload(); await t.wait(1200);
  ok(await t.eval(() => S.sessions.length) === N0 + 1 && await t.eval(() => !S.active), 'after relaunch: still exactly one new workout, no ghost draft');
  ok(t.errors.length === 0, 'no console errors (reload/finish)', t.errors.slice(0, 3));
  await t.close();
}
{ // --- all sets ticked: Finish needs no confirmation; two taps in the same instant
  const t = await boot({ seed, file: FILE });
  await t.eval(() => { Workout.start({ tplId: 'tpl_bonus_3' }); }); await t.wait(900);
  const n = await t.eval(() => S.active.ex.reduce((m, e) => m + e.sets.length, 0));
  await tick(t, n); await t.wait(300);
  await t.eval(() => { Act.run('wk:finish', document.body); Act.run('wk:finish', document.body); }); await t.wait(400);
  await t.eval(() => { Act.run('wk:finish', document.body); }); await t.wait(1200);
  if (await t.page.$('.dialog [data-dv="1"]')) { console.log('   (dialog: ' + (await t.dialogText()).replace(/\n+/g, ' | ') + ')'); await t.confirm(true); }
  ok((await stored(t)).sessions.length === N0 + 1, 'all ticked, 3 taps on Finish: exactly one workout saved', (await stored(t)).sessions.length);
  await t.close();
}
{ // --- finish with nothing ticked; discard + undo
  const t = await boot({ seed, file: FILE });
  const before = JSON.stringify((await stored(t)).sessions);
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(600);
  const txt = (await t.dialogText() || '').replace(/\n+/g, ' | ');
  ok(/nothing/i.test(txt), 'Finish with nothing ticked asks, does not save', txt);
  await t.confirm(true); await t.wait(600);
  ok(JSON.stringify((await stored(t)).sessions) === before && await t.eval(() => !S.active), 'nothing ticked + discard: log unchanged, draft gone');
  // discard a workout with sets, then Undo
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await tick(t, 4);
  await t.eval(() => Act.run('wk:discard', document.body)); await t.confirm(true); await t.wait(500);
  ok(await t.eval(() => !S.active) && JSON.stringify((await stored(t)).sessions) === before, 'discard: no workout saved');
  await t.eval(() => { const b = Array.from(document.querySelectorAll('.toast button')); b[b.length - 1].click(); }); await t.wait(900);   // the newest toast (the earlier empty-workout toast may still be up)
  ok(await doneSets(t) === 4, 'Undo after discard brings back the 4 ticked sets', await doneSets(t));
  await t.page.reload(); await t.wait(1200);
  ok(await doneSets(t) === 4, 'restored draft survives a relaunch', await doneSets(t));
  await t.close();
}
{ // --- edit an old workout: cancel, then save without changes, then save with a change
  const t = await boot({ seed, file: FILE });
  const orig = (await stored(t)).sessions.find(s => s.id === 's_rich1');
  await t.eval(() => { Workout.edit('s_rich1'); }); await t.wait(900);
  await t.eval(() => { S.active.ex[0].sets[1].r = 99; S.active.notes = 'changed'; Store.flushActive(); });
  await t.page.reload(); await t.wait(1300);
  ok(await t.eval(() => S.active && S.active.editingId === 's_rich1' && S.active.ex[0].sets[1].r === 99), 'edit in progress survives a reload');
  await t.eval(() => { Router.go('workout'); }); await t.wait(600);
  await t.eval(() => Act.run('wk:discard', document.body)); await t.confirm(true); await t.wait(700);
  let now = (await stored(t)).sessions.filter(s => s.id === 's_rich1');
  ok(now.length === 1 && JSON.stringify(now[0]) === JSON.stringify(orig), 'edit + cancel: the saved workout is byte-identical');
  ok((await stored(t)).sessions.length === N0, 'edit + cancel: no extra workout');
  // save without touching anything
  await t.eval(() => { Workout.edit('s_rich1'); }); await t.wait(900);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(1500);
  if (await t.page.$('.dialog [data-dv="1"]')) { console.log('   (dialog on save: ' + (await t.dialogText()).replace(/\n+/g, ' | ') + ')'); await t.confirm(true); await t.wait(800); }
  const all = (await stored(t)).sessions; now = all.filter(s => s.id === 's_rich1');
  ok(all.length === N0 && now.length === 1, 'edit + save: one workout with that id, same total', { total: all.length, copies: now.length });
  const diffs = [];
  const cmp = (a, b, p) => { if (JSON.stringify(a) === JSON.stringify(b)) return; if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) cmp(a[k], b[k], p + '.' + k); } else diffs.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`); };
  cmp(orig, now[0] || {}, 's_rich1');
  ok(diffs.length === 0, 'edit + save with no change: every field of every set is as it was', diffs.slice(0, 12));
  // save with one change
  await t.eval(() => { while (Router.overlays().length) Router.back(); Workout.edit('s_rich1'); }); await t.wait(900);
  await t.eval(() => { S.active.ex[1].sets[0].r = 7; Act.run('wk:finish', document.body); }); await t.wait(1500);
  const ch = (await stored(t)).sessions.filter(s => s.id === 's_rich1');
  ok(ch.length === 1 && ch[0].ex[1] && ch[0].ex[1].sets[0].r === 7 && ch[0].date === orig.date && ch[0].start === orig.start && ch[0].rating === 4 && ch[0].bw === 81.35, 'edit + save with a change: changed in place, date/start/rating/bodyweight kept', ch[0] && { r: ch[0].ex[1] && ch[0].ex[1].sets[0].r, date: ch[0].date, rating: ch[0].rating });
  ok(t.errors.length === 0, 'no console errors (edit)', t.errors.slice(0, 3));
  await t.close();
}
{ // --- a workout for a past date
  const t = await boot({ seed, file: FILE });
  await t.eval(() => { Workout.start({ tplId: 'tpl_tuesday', date: '2026-12-08' }); }); await t.wait(900);
  await tick(t, 2);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700);
  if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true);
  await t.wait(900);
  const s = (await stored(t)).sessions; const p = s[s.length - 1];
  ok(s.length === N0 + 1 && p.date === '2026-12-08' && new Date(p.start).toISOString().slice(0, 10) === '2026-12-08', 'past-date workout is filed under the chosen day', { date: p.date, start: new Date(p.start).toISOString(), end: p.end, dur: p.dur });
  await t.close();
}
{ // --- a workout that crosses midnight (23:30 -> 00:20), no long pause
  const t = await boot({ seed, file: FILE, now: '2026-12-23T23:30:00+02:00' });
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await at(t, '2026-12-23T23:40:00+02:00'); await tick(t, 2);
  await at(t, '2026-12-24T00:10:00+02:00'); await tick(t, 2);
  await at(t, '2026-12-24T00:20:00+02:00');
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700);
  if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true);
  await t.wait(900);
  const s = (await stored(t)).sessions; const p = s[s.length - 1];
  console.log('   midnight workout:', JSON.stringify({ date: p.date, start: new Date(p.start).toISOString(), end: new Date(p.end).toISOString(), dur: p.dur, sets: p.ex.reduce((n, e) => n + e.sets.length, 0) }));
  ok(s.length === N0 + 1 && p.date === '2026-12-23' && p.dur === 3000 && p.ex.reduce((n, e) => n + e.sets.length, 0) === 4, 'midnight workout: one workout, filed under the day it started, 50 min, 4 sets');
  await t.close();
}
{ // --- forgot to tap Finish: draft from last night, app opened next morning
  for (const choice of ['wk:staleFinish', 'wk:staleResume']) {
    const t = await boot({ seed, file: FILE, now: '2026-12-22T21:00:00+02:00' });
    await t.eval(() => { Workout.start({ tplId: 'tpl_tuesday' }); }); await t.wait(900);
    await at(t, '2026-12-22T21:30:00+02:00'); await tick(t, 3); await t.wait(500);
    await at(t, '2026-12-23T08:00:00+02:00');
    await t.page.reload(); await t.wait(1800);
    const sheet = await t.eval(() => (document.querySelector('.sheet.wk-stale') || {}).innerText || null);
    ok(!!sheet, 'next morning: the app asks about the unfinished workout', sheet && sheet.replace(/\n+/g, ' | ').slice(0, 200));
    if (!sheet) { await t.close(); continue; }
    await t.page.click(`[data-act="${choice}"]`); await t.wait(1200);
    if (choice === 'wk:staleFinish') {
      const s = (await stored(t)).sessions; const p = s[s.length - 1];
      ok(s.length === N0 + 1 && p.date === '2026-12-22' && p.ex[0].sets.length === 3 && p.dur > 0 && p.dur < 3600, '"Finish and save" files it under last night with a sane duration', { date: p.date, dur: p.dur });
    } else {
      const a = await t.eval(() => ({ date: S.active.date, n: S.active.ex.reduce((m, e) => m + e.sets.filter(s => s.done).length, 0) }));
      ok(a.n === 3, '"Continue today" keeps the 3 sets', a);
    }
    await t.close();
  }
}
done('qa-data-05-workout ' + FILE);
