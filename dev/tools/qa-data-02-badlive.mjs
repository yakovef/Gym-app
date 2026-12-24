// 2. Preview, first launch, with bad input under gymlog.v2. Must not crash, must not touch live keys, must say something sensible.
import { boot, ok, done, seedOf, diffKeys, PREVIEW } from './qa-data-lib.mjs';
const demo = seedOf('demo'), legacy = seedOf('legacy');
const good = demo['gymlog.v2'];
const st = JSON.parse(good);
const big = (chars) => { const o = JSON.parse(good); const pad = 'x'.repeat(200); let i = 0; while (JSON.stringify(o).length < chars) { for (let j = 0; j < 400; j++) o.sessions.push({ id: 'big_' + (i++), name: 'Big', date: '2025-01-0' + (1 + (i % 9)), start: 1735725600000 + i * 1000, end: null, dur: null, ex: [{ exId: 'bench_bb', sets: [{ w: 60, r: 8, k: 'n' }] }], notes: pad, rating: 0, improved: [] }); } return JSON.stringify(o); };
const missing = JSON.stringify({ v: 2, sessions: [
  { id: 'm1', date: '2026-12-01', ex: [{ exId: 'bench_bb', sets: [{ w: '62.5', r: '8' }] }] },            // strings, no start/name
  { id: 'm2', start: Date.parse('2026-12-02T18:00:00+02:00'), ex: [{ exId: 'bench_bb', sets: [{ w: 60, r: 8 }] }] },   // no date
  { date: '2026-12-03', ex: [{ exId: 'bench_bb', sets: [{ w: 60, r: 8 }] }] },                              // no id
  { id: 'm4', date: '2026-12-04' },                                                                         // no ex
  { id: 'm5', date: '2026-12-05', ex: [{ exId: 'no_such_exercise', sets: [{ w: 60, r: 8 }] }, { sets: [{ w: 1, r: 1 }] }] },
  null, 7, 'x',
] });
const cases = [
  ['no real log on this storage at all (e.g. iPhone: preview opened in Safari while the app lives in a Home Screen icon)', null, {}],
  ['truncated JSON', good.slice(0, Math.floor(good.length * 0.6)), {}],
  ['truncated JSON + original-app keys still on the phone', good.slice(0, Math.floor(good.length * 0.6)), legacy],
  ['empty string', '', {}],
  ['empty string + original-app keys', '', legacy],
  ['an array', '[1,2,3]', {}],
  ['JSON null', 'null', {}],
  ['a state from a newer version', JSON.stringify({ ...st, v: 5, meta: { ...st.meta, schema: 9 }, future: { a: 1 }, sessions: st.sessions.map(s => ({ ...s, futureField: 'keep' })) }), {}],
  ['sessions with missing fields', missing, {}],
  ['2.4 million chars of valid data', big(2.4e6), {}],
  ['5 million chars of valid data', big(4.9e6), {}],
];
for (const [name, v2, extra] of cases) {
  const seed = v2 === null ? { ...extra } : { ...extra, 'gymlog.v2': v2 };
  let t;
  try { t = await boot({ seed, file: PREVIEW, wait: 1500 }); } catch (e) { ok(false, name + ': page opens', String(e).slice(0, 200)); continue; }
  const now = await t.dump();
  const d = diffKeys(seed, now, (k) => !k.startsWith('gymlog.next') && k !== '__seeded');
  const a = await t.eval(() => ({ route: Router.cur() && Router.cur().name, n: S.sessions.length, onboarded: S.profile.onboarded, preview: S.meta.preview, migrated: S.meta.migrated, loadFailed: Store.loadFailed, quota: Store.quotaHit, lastWriteOk: Store.lastWriteOk,
    stored: (localStorage.getItem('gymlog.next') || '').length, dialog: (document.querySelector('.dialog') || {}).innerText || null, sheet: (document.querySelector('.sheet') || {}).innerText || null,
    toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText), banner: (document.querySelector('.sys-banner, .banner') || {}).innerText || null, text: document.querySelector('#app, main, body').innerText.slice(0, 300).replace(/\n+/g, ' | ') }));
  console.log(`\n[${name}] v2 length ${v2 === null ? 'absent' : v2.length}`); console.log('   ', JSON.stringify(a).slice(0, 900));
  ok(d.length === 0, name + ': live/original keys untouched', d);
  ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, name + ': no crash', t.errors.slice(0, 3));
  const said = !!(a.dialog || a.sheet || a.toasts.length || a.banner);
  if (name.startsWith('no real log')) await t.shot('qa-data/preview-first-launch-no-log');
  if (name.startsWith('no real log') || name.startsWith('truncated') || name.startsWith('empty') || name === 'an array' || name === 'JSON null') {
    ok((said && !a.migrated) || /could ?n.t|unreadable|not be read|damaged|no log|not found/i.test(a.text), name + ': the owner is told that the real log was not found / could not be read (and is not shown old first-version data instead)', { route: a.route, workoutsShown: a.n, migrated: a.migrated });
  }
  if (name === 'a state from a newer version') ok(a.n === 63, name + ': all 63 workouts shown', a.n);
  if (name === 'sessions with missing fields') { const ids = await t.eval(() => S.sessions.map(s => s.id + ':' + s.date + ':' + s.ex.length)); console.log('    kept:', ids.join(', ')); ok(ids.length >= 3, name + ': usable sessions kept'); }
  if (name.includes('million')) { const want = JSON.parse(v2).sessions.length; ok(a.n === want, name + ': all workouts in memory', { have: a.n, want }); ok(a.stored > 0 || said, name + ': copy stored, or the owner is told it is not stored', { stored: a.stored, quota: a.quota, lastWriteOk: a.lastWriteOk, toasts: a.toasts }); }
  await t.close();
}
done('qa-data-02-badlive');
