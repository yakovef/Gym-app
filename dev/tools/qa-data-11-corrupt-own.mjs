// The build's own log is damaged (truncated JSON) at launch: it must keep it aside, say so, and save nothing over it.
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const good = seedOf('demo')['gymlog.v2']; const cut = good.slice(0, 30000);
for (const [label, file, key] of [['preview', PREVIEW, 'gymlog.next'], ['live', LIVE, 'gymlog.v2']]) {
  const seed = file === PREVIEW ? { 'gymlog.v2': good, 'gymlog.next': cut } : { 'gymlog.v2': cut };
  const t = await boot({ seed, file, wait: 1500 });
  const a = await t.eval(() => ({ sheet: (document.querySelector('.sheet') || {}).innerText || null, banner: (document.querySelector('#sys-banner') || {}).innerText || null, failed: Store.loadFailed }));
  ok(!!a.sheet && /couldn.t read/i.test(a.sheet), `${label}: damaged own log: the recovery sheet is shown`, a.sheet && a.sheet.replace(/\n+/g, ' | ').slice(0, 200));
  let d = await t.dump();
  const aside = Object.keys(d).filter(k => k.startsWith(key + '.unreadable.'));
  ok(d[key] === cut && aside.length === 1 && d[aside[0]] === cut, `${label}: the damaged data is untouched and a copy is kept aside`, aside);
  if (file === PREVIEW) ok(d['gymlog.v2'] === good, 'preview: the real log is untouched');
  // try to use the app anyway: nothing may be written over the damaged log
  await t.eval(() => { document.querySelectorAll('.sheet').forEach(s => s.remove()); S.settings.restSec = 200; Store.commit(); Store.flush(true); S.sessions.push({ id: 'x', date: '2026-12-23', start: Date.now(), name: 'X', ex: [{ exId: 'bench_bb', sets: [{ w: 1, r: 1, k: 'n' }] }] }); Store.commit(); Store.flush(); });
  await t.wait(600); await t.page.reload(); await t.wait(1500);
  d = await t.dump();
  ok(d[key] === cut, `${label}: after trying to save and a relaunch the damaged log is still there byte for byte`);
  ok(Object.keys(d).filter(k => k.startsWith(key + '.unreadable.')).length <= 2, `${label}: relaunching does not pile up copies without bound`, Object.keys(d).filter(k => k.includes('unreadable')).length);
  await t.close();
}
done('qa-data-11-corrupt-own');
