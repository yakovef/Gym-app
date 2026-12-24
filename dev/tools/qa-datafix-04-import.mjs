// qa-datafix 04. Import: the "pristine" rule (Merge = Replace on an unused phone), what Merge keeps, and the way the preview
// tells the owner to carry workouts across on an iPhone (export in the preview, import in today's app).
//   node tools/qa-datafix-04-import.mjs
import { boot, ok, done, seedOf, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const demoText = seedOf('demo')['gymlog.v2'];
const backup = (() => { const o = JSON.parse(demoText); o.app = 'gymlog'; o.format = 2; o.pinned = ['bench_bb', 'squat_bb']; o.active = { id: 'w_from_backup', name: 'Draft in the backup', date: '2026-12-01', start: 1, ex: [{ exId: 'squat_bb', key: 'k', sets: [{ id: 'x', w: 1, r: 1, done: true }] }] }; return JSON.stringify(o); })();

for (const [FILE, KEY] of [[PREVIEW, 'gymlog.next'], [LIVE, 'gymlog.v2']]) {
  console.log('A. ' + FILE + ': first screen with a workout in progress in storage, then "Restore a backup" > Merge');
  const draft = { id: 'w_mine', name: 'Mine, half done', date: '2026-12-23', start: Date.parse('2026-12-23T11:00:00+02:00'), ex: [{ exId: 'bench_bb', key: 'e1', sets: [{ id: 's1', w: 60, r: 8, done: true }, { id: 's2', w: 60, r: null }] }] };
  const t = await boot({ seed: { [KEY + '.active']: JSON.stringify(draft) }, file: FILE });
  ok(await t.eval(() => Router.cur().name === 'onboarding' && S.active && S.active.id === 'w_mine'), 'first screen, the draft is loaded');
  await t.eval((b) => { Store.applyImport(Store.parseImport(b), 'merge'); if (S.sessions.length) S.profile.onboarded = true; Store.commit(); Store.flush(); }, backup);
  await t.wait(500);
  const r = await t.eval((KEY) => ({ n: S.sessions.length, active: S.active && S.active.id, stored: (JSON.parse(localStorage.getItem(KEY + '.active') || 'null') || {}).id, pinned: S.pinned, seed: S.meta.forestSeed }), KEY);
  ok(r.n === 63 && r.active === 'w_mine' && r.stored === 'w_mine', 'the backup is taken whole and the workout in progress on this phone stays (not the draft inside the backup)', r);
  ok(JSON.stringify(r.pinned) === '["bench_bb","squat_bb"]' && r.seed === (JSON.parse(backup).meta.created % 2147483000) + 1, 'pinned lifts and the forest shape came with it', r);
  await t.close();

  console.log('B. ' + FILE + ': Merge into a log that is in use');
  const u = await boot({ seed: { [KEY]: demoText, ...(KEY === 'gymlog.next' ? { 'gymlog.v2': demoText } : {}) }, file: FILE });
  const m = await u.eval((b) => {
    S.pinned = ['deadlift_bb']; const tp = S.templates.find(x => x.id === 'tpl_monday'), tu = S.templates.find(x => x.id === 'tpl_tuesday');
    tp.name = 'Monday, edited here'; tp.lastUsed = 1000; tu.lastUsed = 9000; S.settings.restSec = 77; S.plan.name = 'My plan'; S.goals.push({ id: 'g_here', type: 'freq', target: 4, created: 1 });
    Store.commit(); Store.flush();
    const o = JSON.parse(b); o.pinned = ['row_bb']; o.templates.find(x => x.id === 'tpl_monday').lastUsed = 5000; o.templates.find(x => x.id === 'tpl_monday').name = 'Monday in the backup'; o.templates.find(x => x.id === 'tpl_tuesday').lastUsed = 2000;
    o.sessions.push(Object.assign({}, o.sessions[0], { id: 's_only_in_backup' })); o.settings.restSec = 30; o.body.push({ date: '2019-01-01', w: 66 }); o.sessions[1] = Object.assign({}, o.sessions[1], { notes: 'backup version of an existing workout' });
    const n0 = S.sessions.length, s1 = JSON.stringify(S.sessions.find(x => x.id === o.sessions[1].id));
    const res = Store.applyImport(Store.parseImport(JSON.stringify(o)), 'merge'); Store.commit(); Store.flush();
    return { res, n0, n1: S.sessions.length, pinned: S.pinned, mon: [tp.id && S.templates.find(x => x.id === 'tpl_monday').name, S.templates.find(x => x.id === 'tpl_monday').lastUsed], tue: S.templates.find(x => x.id === 'tpl_tuesday').lastUsed, rest: S.settings.restSec, plan: S.plan.name, body: S.body.some(x => x.date === '2019-01-01'), goal: S.goals.some(g => g.id === 'g_here'), sameWorkout: JSON.stringify(S.sessions.find(x => x.id === o.sessions[1].id)) === s1, active: S.active && S.active.id };
  }, backup);
  ok(m.n1 === m.n0 + 1 && m.res.added === 1 && m.body && m.goal, 'Merge adds the missing workout and body entry, keeps the goal made here', m);
  ok(JSON.stringify(m.pinned) === '["deadlift_bb"]', 'Merge keeps the pinned lifts chosen here', m.pinned);
  ok(m.mon[0] === 'Monday, edited here' && m.mon[1] === 5000 && m.tue === 9000, 'a routine that is on both sides stays as it is here; only "last used" moves forward, never back', { mon: m.mon, tue: m.tue });
  ok(m.rest === 77 && m.plan === 'My plan' && m.sameWorkout, 'settings, the week plan and a workout that exists here stay as they are', { rest: m.rest, plan: m.plan, same: m.sameWorkout });
  ok(m.active == null, 'the draft inside the backup is not taken when nothing is in progress here (Merge)', m.active);
  await u.close();
}

{ // the route the preview's own text gives for an iPhone: "export a backup here and import it there" (there = the app used today)
  console.log('C. a backup exported by the preview, imported into the app the owner uses today (index.html)');
  const t = await boot({ seed: { 'gymlog.v2': demoText }, file: PREVIEW });
  const exp = await t.eval(() => { const s = JSON.parse(JSON.stringify(S.sessions[62])); s.id = 's_logged_in_preview'; s.date = '2026-12-23'; s.place = 'home'; S.sessions.push(s); S.settings.theme = 'golden'; S.settings.accent = 'autumn'; S.profile.where = 'home'; Store.commit(); Store.flush(); return JSON.stringify(Store.exportObject()); });
  await t.close();
  for (const mode of ['merge', 'replace']) {
    const v = await boot({ seed: { 'gymlog.v2': demoText }, file: TODAY });
    const before = await v.eval(() => ({ theme: document.documentElement.getAttribute('data-theme'), st: S.settings.theme, acc: S.settings.accent }));
    const r = await v.eval(([b, mode]) => { try { const p = Store.parseImport(b); const res = Store.applyImport(p, mode); Store.commit(); Store.flush(); return { ok: true, n: S.sessions.length, has: S.sessions.some(x => x.id === 's_logged_in_preview') }; } catch (e) { return { ok: false, err: String(e && e.message) }; } }, [exp, mode]);
    ok(r.ok && r.has && r.n === 64, `today's app, ${mode}: the workout logged in the preview arrives (64)`, r);
    await v.page.reload(); await v.wait(1500);
    const after = await v.eval(() => ({ n: S.sessions.length, theme: document.documentElement.getAttribute('data-theme'), st: S.settings.theme, acc: S.settings.accent, accAttr: document.documentElement.getAttribute('data-accent'), route: Router.cur() && Router.cur().name, home: document.querySelector('#view') ? document.querySelector('#view').innerText.length : 0 }));
    const errs = v.errors.filter(e => e.startsWith('pageerror'));
    ok(after.n === 64 && errs.length === 0 && after.home > 50, `today's app, ${mode}: after a relaunch it starts, shows Home and has no errors`, { after, errs: errs.slice(0, 2) });
    console.log(`     today's app, ${mode}: look before ${JSON.stringify(before)} -> after ${JSON.stringify({ theme: after.theme, st: after.st, acc: after.acc, accAttr: after.accAttr })}`);
    if (mode === 'replace') await v.shot('qa-datafix/today-after-replace-with-preview-backup');
    await v.close();
  }
}
done('qa-datafix-04-import');
