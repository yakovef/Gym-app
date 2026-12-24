// "Delete the preview's data" on Backup and data (the live build, after the switch).
// It may remove only what belongs to the preview (gymlog.next and gymlog.next.*) plus the remembered decisions
// (gymlog.v2.pvseen); it must say truthfully what is still only there; the row shows only once the preview has been
// brought over or storage is getting full; the preview build never has it; and the preview page then starts again
// from a copy of the app's log.   node tools/test-drop-preview.mjs
import { boot, ok, done, seedOf, PREVIEW, LIVE, diffKeys } from './qa-data-lib.mjs';

const live = JSON.parse(seedOf('demo')['gymlog.v2']);
const prev = JSON.parse(JSON.stringify(live));
const base = prev.sessions[prev.sessions.length - 1];
const mk = (id, date) => Object.assign(JSON.parse(JSON.stringify(base)), { id, date, start: Date.parse(date + 'T17:00:00+02:00'), end: Date.parse(date + 'T17:50:00+02:00') });
prev.sessions.push(mk('pv-1', '2026-12-21'), mk('pv-2', '2026-12-22'));
prev.meta = Object.assign({}, prev.meta, { schema: 3 });
const draft = { id: 'w_pv', tplId: null, name: 'Started in the preview', start: Date.parse('2026-12-23T09:00:00+02:00'), ex: [{ key: 'e1', exId: 'bench_bb', sets: [{ id: 's1', w: 60, r: 8, k: 'n', done: true, at: Date.parse('2026-12-23T09:05:00+02:00') }] }] };
const S_ = (o) => JSON.stringify(o);
const seed = () => ({
  'gymlog.v2': S_(live),
  'gymlog.v2.snapshot': S_({ at: Date.parse('2026-12-01T10:00:00Z'), reason: 'before import', state: live }),   // the app's own older safety copy
  'gymlog.next': S_(prev),
  'gymlog.next.active': S_(draft),
  'gymlog.next.snapshots': S_({ v: 1, pool: {}, gens: [] }),
  'gymlog.next.snapshot': S_({ at: Date.parse('2026-12-10T10:00:00Z'), reason: 'before import', state: live }),   // written by the earlier preview build
  'gymlog.next.unreadable.1766480000000': '{"sessions":[{"id":',
  'gymlog.nextthing': 'not the preview\'s',
  'somebody.else': 'another page on this address',
});
const isPreviewKey = (k) => k === 'gymlog.next' || k.startsWith('gymlog.next.');
const row = (t) => t.eval(() => { const r = document.querySelector('[data-act="pf:dropPreview"]'); return r ? r.innerText.replace(/\s+/g, ' ').trim() : null; });
const toData = async (t) => { await t.eval(() => Router.go('data')); await t.wait(700); };

console.log('1. before anything was brought over (storage not full): the row is not offered; asked directly, the confirm says what is still only there');
{
  const t = await boot({ seed: seed(), file: LIVE });
  await toData(t);
  ok(await row(t) === null, 'no "Delete the preview\'s data" row while its workouts are not brought over', await row(t));
  const before = await t.dump();
  await t.eval(() => { Act.run('pf:dropPreview', document.body); }); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm: ' + msg.slice(0, 330));
  ok(/still holds 2 workouts that are not in this log/.test(msg), 'the confirm names the 2 workouts that are only in the preview', msg);
  ok(/Bring them over first on the Forest screen, or they are deleted with it/.test(msg), 'it says how to keep them and what happens otherwise', msg);
  ok(/A workout in progress there is deleted too/.test(msg), 'it says the workout in progress there goes too', msg);
  ok(/Your log here is not touched/.test(msg), 'it says the log here is not touched', msg);
  await t.confirm(false); await t.wait(300);
  ok(diffKeys(before, await t.dump()).length === 0, 'Cancel changes nothing in storage', diffKeys(before, await t.dump()));
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('2. after "Bring over": the row is offered, deletes only the preview\'s keys, and the app\'s keys stay byte for byte');
let afterDelete = null;
{
  const t = await boot({ seed: seed(), file: LIVE });
  await t.eval(() => { Store.adoptPreview({}); Store.flush(true); }); await t.wait(400);
  await toData(t);
  const r = await row(t);
  console.log('     row: ' + r);
  ok(!!r && /Delete the preview.s data/.test(r) && /Frees [\d.,]+ ?(KB|MB|B)/i.test(r), 'the row is offered and says how much it frees', r);
  const before = await t.dump();
  ok(Object.keys(before).filter(isPreviewKey).length === 5 && before['gymlog.v2.pvseen'] != null, 'starting point: 5 keys of the preview and the remembered decisions are in storage', Object.keys(before).filter(k => isPreviewKey(k) || /pvseen/.test(k)));
  await t.page.click('[data-act="pf:dropPreview"]'); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm: ' + msg.slice(0, 330));
  ok(/Nothing in it is waiting to be brought over/.test(msg) && !/still holds/.test(msg), 'the confirm says nothing is waiting any more', msg);
  ok(/A workout in progress there is deleted too/.test(msg), 'it still mentions the workout in progress there', msg);
  await t.confirm(true); await t.wait(600);
  const after = await t.dump();
  ok(Object.keys(after).filter(isPreviewKey).length === 0, 'every key of the preview is gone', Object.keys(after).filter(isPreviewKey));
  ok(after['gymlog.v2.pvseen'] === undefined, 'the remembered decisions are gone with it', after['gymlog.v2.pvseen']);
  ok(after['gymlog.nextthing'] === before['gymlog.nextthing'] && after['somebody.else'] === before['somebody.else'], 'keys that only look similar, and other pages\' keys, are left alone');
  const appDiff = diffKeys(before, after, (k) => !isPreviewKey(k) && k !== 'gymlog.v2.pvseen');
  ok(appDiff.length === 0, 'the app\'s own keys (log, safety copies, anything else) are byte for byte as before', appDiff);
  const st = await t.eval(() => ({ n: S.sessions.length, info: Store.previewInfo(), bytes: Store.previewBytes(), copies: Store.getSnapshots().length }));
  ok(st.n === live.sessions.length + 2 && st.info === null && st.bytes === 0 && st.copies >= 2, 'in the app: 65 workouts, its safety copies still listed, nothing of the preview seen any more', st);
  ok(await row(t) === null, 'the row is gone', await row(t));
  ok((await t.toasts()).some(x => /Preview data deleted/.test(x)), 'it says "Preview data deleted"', await t.toasts());
  await t.eval(() => Router.tab('home')); await t.wait(600);
  ok(!(await t.page.$('[data-act="hm:adopt"]')), 'the Forest shows no "from the preview" strip');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  afterDelete = after; delete afterDelete.__seeded;
  // relaunch
  await t.page.reload(); await t.wait(1200);
  const re = await t.eval(() => ({ n: S.sessions.length, view: Router.cur().name }));
  ok(re.n === live.sessions.length + 2 && re.view !== 'onboarding', 'after a relaunch the app has its 65 workouts', re);
  await t.close();
}

console.log('3. the preview page afterwards: starts again from a copy of the app\'s log, and writes none of the app\'s keys');
{
  const t = await boot({ seed: afterDelete, file: PREVIEW });
  await t.wait(600);
  const st = await t.eval(() => ({ ch: CHANNEL, n: S.sessions.length, view: Router.cur().name, has: ['pv-1', 'pv-2'].every(id => S.sessions.some(s => s.id === id)), draft: !!S.active }));
  ok(st.ch === 'preview' && st.n === live.sessions.length + 2 && st.has && !st.draft, 'the preview comes up with the app\'s 65 workouts (the two brought over included) and no leftover workout in progress', st);
  await t.eval(() => { Store.commit(); Store.flush(true); }); await t.wait(300);
  const now = await t.dump();
  const appDiff = diffKeys(afterDelete, now, (k) => !isPreviewKey(k) && k !== '__seeded');
  ok(appDiff.length === 0, 'the app\'s keys are untouched by the preview', appDiff);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('4. the preview build never offers it and cannot delete anything that way');
{
  const t = await boot({ seed: seed(), file: PREVIEW });
  await t.wait(400);
  const before = await t.dump();
  const r = await t.eval(() => ({ bytes: Store.previewBytes(), dropped: Store.dropPreview() }));
  await toData(t);
  ok(r.bytes === 0 && r.dropped === 0 && await row(t) === null, 'no row, previewBytes() 0, dropPreview() removes nothing', { r, row: await row(t) });
  const nowKeys = await t.dump();
  const gone = Object.keys(before).filter(k => !(k in nowKeys));
  ok(gone.length === 0, 'no key disappeared', gone);
  await t.close();
}

console.log('5. storage getting full before the switch: the row is offered (to free room), and its confirm warns about what is only there');
{
  const s = seed(); s['gymlog.next.unreadable.1766480000001'] = 'x'.repeat(1900000);   // 3.8 MB of the preview's own leftovers
  const t = await boot({ seed: s, file: LIVE });
  await toData(t);
  const r = await row(t);
  console.log('     row: ' + r);
  ok(!!r && /MB/.test(r), 'the row is offered while storage is getting full, with the size in MB', r);
  await t.page.click('[data-act="pf:dropPreview"]'); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  ok(/still holds 2 workouts that are not in this log/.test(msg), 'the confirm warns that 2 workouts are only in the preview', msg);
  await t.confirm(false); await t.wait(300);
  ok(await t.eval(() => !!localStorage.getItem('gymlog.next')), 'Cancel keeps the preview\'s data');
  // one workout only: singular wording
  await t.eval(() => { const p = JSON.parse(localStorage.getItem('gymlog.next')); p.sessions = p.sessions.filter(x => x.id !== 'pv-2'); localStorage.setItem('gymlog.next', JSON.stringify(p)); Store._pvCache = null; });
  await t.eval(() => { Act.run('pf:dropPreview', document.body); }); await t.wait(700);
  const one = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm (one): ' + one.slice(0, 260));
  ok(/still holds 1 workout that is not in this log\. Bring it over first on the Forest screen, or it is deleted with it/.test(one), 'singular wording for one workout', one);
  await t.confirm(false);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('6. preview data that cannot be read any more');
{
  const s = seed(); s['gymlog.next'] = '{"sessions":[{"id":';
  const t = await boot({ seed: s, file: LIVE });
  await t.eval(() => { S.meta.previewAdopted = Date.now(); Store.commit(); Store.flush(true); }); await t.wait(300);
  await toData(t);
  ok(!!(await row(t)), 'the row is offered', await row(t));
  await t.page.click('[data-act="pf:dropPreview"]'); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm: ' + msg.slice(0, 260));
  ok(/cannot be read any more/.test(msg) && /Your log here is not touched/.test(msg), 'the confirm says it cannot be read', msg);
  await t.confirm(true); await t.wait(500);
  const after = await t.dump();
  ok(Object.keys(after).filter(isPreviewKey).length === 0 && JSON.parse(after['gymlog.v2']).sessions.length === live.sessions.length, 'the preview\'s keys are gone, the log has its 63 workouts', Object.keys(after));
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
done('test-drop-preview');
