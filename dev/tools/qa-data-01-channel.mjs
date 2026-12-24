// 1. Channel separation: in the preview build no flow may write, change or remove a key outside gymlog.next*.
import { boot, ok, done, seedOf, tick, diffKeys, PREVIEW } from './qa-data-lib.mjs';
const demo = seedOf('demo'), legacy = seedOf('legacy');
const base = { ...legacy, ...demo,
  'gymlog.v2.active': JSON.stringify({ id: 'w_live', name: 'Live draft', start: Date.parse('2026-12-23T09:00:00Z'), date: '2026-12-23', ex: [{ key: 'e1', exId: 'bench_bb', sets: [{ id: 's1', w: 60, r: 8, done: true, at: Date.parse('2026-12-23T09:05:00Z') }] }] }),
  'gymlog.v2.snapshot': JSON.stringify({ at: 1, reason: 'before import', state: { sessions: [] } }),
  'gymlog.v2.snapshot.reset': JSON.stringify({ at: 2, reason: 'before reset', state: { sessions: [] } }),
  'gymlog.v2.ui': JSON.stringify({ phase: 'night' }),
  'gymlog.v2.trdraft': JSON.stringify({ v: 1, items: [{ id: 'x' }] }),
  'gymlog.v2.draft.tpl_monday': '{"x":1}',
  'gymlog_v1_snapshot': '{"at":5,"gymlog":null}',
  'gymlog_draft': JSON.stringify({ dayKey: 'MONDAY', exercises: [] }),
  'gymlog_named_v1': '1',
};
const outside = (k) => !k.startsWith('gymlog.next') && k !== '__seeded';
const t = await boot({ seed: base, file: PREVIEW });
let before = Object.fromEntries(Object.entries(base));
const step = async (name) => { await t.wait(500); const now = await t.dump(); const d = diffKeys(before, now, outside); ok(d.length === 0, 'live/original keys untouched after: ' + name, d); };
ok(await t.eval(() => CHANNEL === 'preview' && S.sessions.length === 63), 'boot: preview copied 63 workouts');
await step('boot + first copy');
ok(await t.eval(() => S.active === null), 'the live app\'s unfinished workout is not carried into the preview (by design: activeRaw = null)');
// settings through the real handlers
await t.eval(() => { Router.go('settings'); }); await t.wait(600);
await t.eval(() => { Act.run('pf:units', { dataset: { v: 'lb' } }); Act.run('pf:week', { dataset: { v: '1' } }); Act.run('pf:accent', { dataset: { v: 'autumn' } }); Act.run('pf:theme', { dataset: { v: 'night' } }); });
await step('settings changes');
// routine editor draft + builder
await t.eval(() => { Router.go('train'); }); await t.wait(600);
await t.eval(() => { try { Builder.open({}); } catch (e) { console.error('builder ' + e.message); } }); await t.wait(900);
await t.eval(() => { const b = Builder.build({ place: 'gym', minutes: 45 }); if (b && b.ex) Tpl.create('QA built', b.ex, {}); }); await t.wait(300);
await step('builder open/build + new routine');
await t.eval(() => { while (Router.overlays().length) Router.back(); Router.tab('home'); }); await t.wait(700);
// a workout: start, tick, reload in the middle, finish
await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
await tick(t, 3);
await step('workout started, 3 sets ticked');
await t.page.reload(); await t.wait(1200);
ok(await t.eval(() => !!S.active && S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) === 3), 'reload mid-workout keeps the 3 ticked sets');
await step('reload mid-workout');
await t.eval(() => { Router.go('workout'); }); await t.wait(600);
await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(900);
ok(await t.eval(() => S.sessions.length === 64 && !S.active), 'workout finished in the preview (64)', await t.eval(() => S.sessions.length));
await step('finish workout');
// edit an old workout and save
await t.eval(() => { Workout.edit(S.sessions[10].id); }); await t.wait(900);
await t.eval(() => { S.active.ex[0].sets[0].r = 11; Act.run('wk:finish', document.body); }); await t.wait(1200);
await step('edit old workout + save');
// export / import merge + replace via Store and via the profile handlers
await t.eval(() => { while (Router.overlays().length) Router.back(); Router.tab('home'); }); await t.wait(600);
await t.eval(() => { const txt = JSON.stringify(Store.exportObject()); Store.applyImport(Store.parseImport(txt), 'merge'); Store.applyImport(Store.parseImport(txt), 'replace'); });
await step('import merge + replace');
await t.eval(() => { Store.restoreSnapshot(); });
await step('restore safety copy');
// copy again through the UI
await t.eval(() => { Router.go('data'); }); await t.wait(700);
await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.confirm(true); await t.wait(800);
ok(await t.eval(() => S.sessions.length === 63), 'copy again: back to 63', await t.eval(() => S.sessions.length));
await step('copy again');
// onboarding re-run
await t.eval(() => { Act.run('pf:rerun', document.body); }); await t.wait(900);
await step('onboarding re-run opened');
await t.eval(() => { Router.tab('home'); }); await t.wait(500);
// reset through the UI, with the "also delete the original data" switch left as offered
await t.eval(() => { Router.go('data'); }); await t.wait(700);
await t.eval(() => { Act.run('pf:reset', document.body); }); await t.confirm(true); await t.wait(700);
const rs = await t.eval(() => { const sw = document.querySelector('#pf-rs-v1'); return { v1Offered: !!sw, text: sw ? sw.innerText : null, checked: sw ? !!sw.querySelector('input').checked : null }; });
console.log('  info reset sheet in preview:', JSON.stringify(rs));
await t.page.fill('#pf-rs-in', 'DELETE'); await t.wait(200);
await t.page.click('#pf-rs-go'); await t.wait(1200);
ok(await t.eval(() => S.sessions.length === 0), 'reset emptied the preview');
await step('reset (typed DELETE)');
ok(!rs.v1Offered, 'preview reset sheet does not offer to delete the original app\'s data (it cannot and must not)', rs);
// after reset, relaunch: must not touch live either, and must not silently re-copy
await t.page.reload(); await t.wait(1200);
await step('relaunch after reset');
// fresh onboarding finish
const ob = await t.eval(() => ({ route: Router.cur().name, onboarded: S.profile.onboarded, n: S.sessions.length }));
console.log('  info after reset+relaunch:', JSON.stringify(ob));
ok(t.errors.length === 0, 'no console errors', t.errors.slice(0, 4));
await t.close();
done('qa-data-01-channel');
