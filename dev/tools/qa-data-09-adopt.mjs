// 9. The later switch-over (live build, dist/index.html): bringing over what was logged in the preview.
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const seed = seedOf('demo'); const N0 = 63;
// --- phase 1: use the preview for real: first copy, a new workout, a new routine, a body entry, a custom exercise,
//     an edit of an old workout, an edit of an existing routine
let storage;
{
  const t = await boot({ seed, file: PREVIEW });
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await tick(t, 4);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(1000);
  await t.eval(() => {
    while (Router.overlays().length) Router.back();
    const id = Ex.addCustom({ name: 'Preview Lift', m: 'back', m2: [], eq: 'barbell', t: 'wr' });
    Tpl.create('Made in preview', [{ exId: id, sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }], {});
    S.body.push({ date: '2026-12-23', w: 80.4 }); S.goals.push({ id: 'g_preview', type: 'freq', target: 5, created: Date.now() });
    Store.commit(); Store.flush();
  });
  // a workout with the new custom exercise
  await t.eval(() => { const tpl = S.templates.find(x => x.name === 'Made in preview'); Workout.start({ tplId: tpl.id }); }); await t.wait(900);
  await tick(t, 2);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000);
  // edit an old workout through the editor, and an existing routine
  await t.eval(() => { while (Router.overlays().length) Router.back(); Workout.edit(S.sessions[20].id); }); await t.wait(900);
  await t.eval(() => { S.active.ex[0].sets[0].r = 21; S.active.notes = 'corrected in the preview'; Act.run('wk:finish', document.body); }); await t.wait(1500);
  await t.eval(() => { const tp = Tpl.get('tpl_tuesday'); tp.ex[0].sets = 5; tp.ex[0].hi = 20; tp.name = 'Back + Biceps (v3)'; Store.commit(); Store.flush(); });
  await t.wait(500);
  storage = await t.dump(); delete storage.__seeded;
  const p = JSON.parse(storage['gymlog.next']);
  ok(p.sessions.length === N0 + 2 && storage['gymlog.v2'] === seed['gymlog.v2'], 'preview phase: 2 new workouts in the preview, live log untouched', p.sessions.length);
  await t.close();
}
const prev = JSON.parse(storage['gymlog.next']);
let seedSessions = new Map();   // filled in phase 2 from the live build's own view of the 63 existing workouts
const editedId = prev.sessions[20].id;
// --- phase 2: the live build opens on the same storage
{
  const t = await boot({ seed: storage, file: LIVE });
  const info = await t.eval(() => Store.previewInfo());
  ok(info && info.extra === 2, 'live build: previewInfo reports the 2 workouts logged in the preview', info);
  const banner = await t.eval(() => { const b = document.querySelector('[data-act="hm:adopt"]'); return b ? (b.closest('[class*="banner"], .hm-strip, div') || b).innerText.replace(/\n+/g, ' | ') : null; });
  ok(!!banner, 'Home offers to bring them over', banner);
  const liveBefore = await t.eval(() => JSON.stringify(S.sessions));
  seedSessions = new Map(JSON.parse(liveBefore).map(x => [x.id, JSON.stringify(x)]));
  ok(info.changed === 2 && info.changedSessions.length === 1 && info.changedTemplates.length === 1, 'live build: exactly the edited workout and the edited routine are reported as different (no false alarms)', { changed: info.changed, s: info.changedSessions, t: info.changedTemplates });
  ok(/change/i.test(banner || ''), 'the Home strip names the changes too', banner);
  await t.eval(() => { Act.run('hm:adopt', document.body); }); await t.wait(600);
  const sheet = await t.eval(() => { const c = document.querySelectorAll('.choice'); return c.length ? [...c].map(x => x.innerText.replace(/\n+/g, ' | ')) : null; });
  ok(sheet && sheet.length === 2 && /preview/i.test(sheet[0]) && /keep/i.test(sheet[1]), 'Bring over asks which version stays before changing anything', sheet);
  ok(await t.eval(() => S.sessions.length) === N0, 'nothing is added while the question is open');
  await t.eval(() => document.querySelectorAll('.choice')[1].click()); await t.wait(1000);   // "Keep what is here"
  const toast = await t.toasts();
  const d = await t.eval(() => JSON.parse(localStorage.getItem('gymlog.v2')));
  ok(d.sessions.length === N0 + 2, 'Bring over: both workouts added', { n: d.sessions.length, toast });
  ok(JSON.stringify(d.sessions.slice(0, N0)) === liveBefore, 'Bring over: the existing 63 workouts are untouched');
  ok(d.templates.some(x => x.name === 'Made in preview') && !!Object.values(d.customEx).find(x => x.name === 'Preview Lift') && d.body.some(b => b.date === '2026-12-23') && d.goals.some(g => g.id === 'g_preview'), 'Bring over: new routine, custom exercise, body entry and goal came too');
  const newS = d.sessions.slice(N0); const cx = Object.values(d.customEx).find(x => x.name === 'Preview Lift');
  ok(newS.some(s => s.ex.some(e => e.exId === cx.id)) && newS.every(s => d.templates.some(tp => tp.id === s.tplId)), 'brought-over workouts still point at their routine and custom exercise');
  ok(storage['gymlog.next'] === await t.eval(() => localStorage.getItem('gymlog.next')), 'the preview\'s own data is only read');
  ok(await t.eval(() => Store.getSnapshots().some(x => x.state.sessions.length === 63)), 'a safety copy of the log before bringing over exists');
  // again, and after a relaunch
  await t.eval(() => { Act.run('hm:adopt', document.body); }); await t.wait(700);
  ok(!(await t.page.$('.choice')), 'the question is not asked a second time once answered');
  await t.page.reload(); await t.wait(1300);
  await t.eval(() => { const r = Store.adoptPreview(); return r; });
  const d2 = await t.eval(() => { Store.flush(); return JSON.parse(localStorage.getItem('gymlog.v2')); });
  ok(d2.sessions.length === N0 + 2 && new Set(d2.sessions.map(s => s.id)).size === N0 + 2 && d2.templates.length === d.templates.length && d2.body.length === d.body.length, 'bringing over three times: no duplicates', d2.sessions.length);
  ok(await t.eval(() => Store.previewInfo().extra) === 0 && !(await t.page.$('[data-act="hm:adopt"]')), 'afterwards the offer is gone');
  // what about edits made in the preview to things that already existed?
  const es = d2.sessions.find(s => s.id === editedId), ps = prev.sessions.find(s => s.id === editedId);
  const et = d2.templates.find(x => x.id === 'tpl_tuesday'), pt = prev.templates.find(x => x.id === 'tpl_tuesday');
  console.log('   old workout edited in the preview: preview has', JSON.stringify({ notes: ps.notes, r: ps.ex[0].sets[0].r }), '-> live after bring-over has', JSON.stringify({ notes: es.notes, r: es.ex[0].sets[0].r }));
  console.log('   routine edited in the preview: preview has', JSON.stringify({ name: pt.name, sets: pt.ex[0].sets }), '-> live after bring-over has', JSON.stringify({ name: et.name, sets: et.ex[0].sets }));
  console.log('   toast after bring-over:', JSON.stringify(toast));
  if (process.argv.includes('--strict')) ok(es.notes === ps.notes && et.ex[0].sets === pt.ex[0].sets || /edit|change|routine/i.test(toast.join(' ')), 'edits made in the preview to an older workout and to a routine are brought over, or the owner is told they are not', { toast });
  ok(t.errors.length === 0, 'no console errors', t.errors.slice(0, 3));
  await t.close();
}
// --- phase 3: the other answer, "Use the preview's version"
{
  const t = await boot({ seed: storage, file: LIVE });
  const before = await t.eval((id) => JSON.stringify({ s: S.sessions.find(x => x.id === id), t: Tpl.get('tpl_tuesday') }), editedId);
  await t.eval(() => { Act.run('hm:adopt', document.body); }); await t.wait(600);
  await t.eval(() => document.querySelectorAll('.choice')[0].click()); await t.wait(1000);
  const toast = await t.toasts();
  const d = await t.eval(() => { Store.flush(); return JSON.parse(localStorage.getItem('gymlog.v2')); });
  const es = d.sessions.find(s => s.id === editedId), ps = prev.sessions.find(s => s.id === editedId);
  const et = d.templates.find(x => x.id === 'tpl_tuesday'), pt = prev.templates.find(x => x.id === 'tpl_tuesday');
  ok(d.sessions.length === N0 + 2 && new Set(d.sessions.map(s => s.id)).size === N0 + 2, 'take the preview\'s version: both new workouts added, no duplicates', d.sessions.length);
  ok(es.notes === 'corrected in the preview' && es.ex[0].sets[0].r === 21 && JSON.stringify(es) === JSON.stringify(ps), 'take: the corrected old workout is now exactly the preview\'s version', { notes: es.notes, r: es.ex[0].sets[0].r });
  ok(et.name === 'Back + Biceps (v3)' && et.ex[0].sets === 5 && JSON.stringify(et) === JSON.stringify(pt), 'take: the edited routine is now exactly the preview\'s version', { name: et.name, sets: et.ex[0].sets });
  const others = d.sessions.filter(s => s.id !== editedId && prev.sessions.some(p => p.id === s.id) && seedSessions.has(s.id));
  ok(others.length === N0 - 1 && others.every(s => JSON.stringify(s) === seedSessions.get(s.id)), 'take: the other 62 existing workouts are untouched', others.length);
  ok(await t.eval((b) => Store.getSnapshots().some(x => x.state.sessions.length === 63 && JSON.stringify({ s: x.state.sessions.find(y => y.id === JSON.parse(b).s.id), t: x.state.templates.find(y => y.id === 'tpl_tuesday') }) === b), before), 'take: a safety copy holds the versions that were replaced');
  ok(/taken over/i.test(toast.join(' ')), 'take: the owner is told what was taken over', toast);
  ok(await t.eval(() => { const i = Store.previewInfo(); return i.extra === 0 && i.changed === 0; }) && !(await t.page.$('[data-act="hm:adopt"]')), 'take: afterwards nothing is offered any more');
  await t.page.reload(); await t.wait(1300);
  ok(await t.eval((id) => S.sessions.find(x => x.id === id).notes === 'corrected in the preview' && Tpl.get('tpl_tuesday').ex[0].sets === 5, editedId) && await t.eval(() => S.sessions.length) === N0 + 2, 'take: still so after a relaunch');
  ok(storage['gymlog.next'] === await t.eval(() => localStorage.getItem('gymlog.next')), 'take: the preview\'s own data is only read');
  ok(t.errors.length === 0, 'take: no console errors', t.errors.slice(0, 3));
  await t.close();
}
// --- broken preview data
for (const [name, val] of [['truncated', storage['gymlog.next'].slice(0, 5000)], ['empty string', ''], ['an array', '[]'], ['null', 'null'], ['sessions not a list', '{"sessions":5}'], ['rubbish rows', JSON.stringify({ sessions: [null, 3, { id: 'x1' }, { id: 'x2', date: 'bad', ex: [] }, { id: 'good1', date: '2026-12-22', ex: [{ exId: 'bench_bb', sets: [{ w: 60, r: 5 }] }] }] })]]) {
  const t = await boot({ seed: { ...seed, 'gymlog.next': val }, file: LIVE });
  const before = await t.eval(() => localStorage.getItem('gymlog.v2'));
  const info = await t.eval(() => Store.previewInfo());
  const res = await t.eval(() => { try { return { r: Store.adoptPreview() }; } catch (e) { return { err: e.message }; } }); await t.wait(500);
  const n = await t.eval(() => S.sessions.length);
  const crashed = t.errors.filter(e => e.startsWith('pageerror')).length > 0 || !!res.err;
  if (name === 'rubbish rows') { ok(!crashed && n === N0 + 1, `broken preview data (${name}): the one usable workout is added, no crash`, { info, res, n });
    const still = await t.eval(() => Store.previewInfo()); console.log('   previewInfo after adopting rubbish rows:', JSON.stringify(still)); }
  else ok(!crashed && n === N0 && await t.eval(() => localStorage.getItem('gymlog.v2')) !== null && (res.r === null), `broken preview data (${name}): ignored, log untouched, no crash`, { info, res, n });
  await t.close();
}
done('qa-data-09-adopt');
