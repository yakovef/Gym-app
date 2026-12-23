// Data-safety and theme checks for the redesign.
//   1. The preview build works on a COPY: the live app's keys are never written.
//   2. The live build of the new version opens the existing data in place and migrates it.
//   3. The look follows the sun of the phone's time zone.
// Needs: python3 build.py --channel preview --out dist/next.html && python3 build.py --out dist/index.html
import { open } from './harness.mjs';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
// Usage: node tools/test-preview.mjs [--file dist/next.html] [--live dist/index.html]   (a preview build and a live build of the same parts)
const argv = process.argv, argOf = (k, d) => { const i = argv.indexOf(k); return i > 0 ? argv[i + 1] : d; };
const PREVIEW_FILE = argOf('--file', 'dist/next.html'), LIVE_FILE = argOf('--live', 'dist/index.html');
const HERE = path.dirname(fileURLToPath(import.meta.url));
let fail = 0;
const ok = (name, cond, info) => { if (!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  ' + info : '')); };
const seed = JSON.parse(fs.readFileSync(path.join(HERE, 'seeds', 'demo.json'), 'utf8'));
const LIVE = Object.keys(seed).filter(k => k.startsWith('gymlog'));
seed['gymlog.v2.trdraft'] = JSON.stringify({ v: 1, items: [] });           // a live routine-editor draft that must survive
const liveBefore = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
const liveKeys = Object.keys(liveBefore).filter(k => k.startsWith('gymlog') && !k.startsWith('gymlog.next'));
const liveSessions = JSON.parse(liveBefore['gymlog.v2']).sessions.length;

// ---- 1. preview works on a copy
{
  const t = await open({ seed, file: PREVIEW_FILE, tz: 'Asia/Jerusalem' });
  const a = await t.eval(() => ({ channel: CHANNEL, key: STORE_KEY, n: S.sessions.length, preview: S.meta.preview, schema: S.meta.schema, theme: S.settings.theme, season: S.settings.accent, stored: !!localStorage.getItem('gymlog.next'), kit: S.profile.homeKit }));
  ok('preview channel uses its own key', a.channel === 'preview' && a.key === 'gymlog.next' && a.stored, JSON.stringify({ key: a.key }));
  ok('preview starts from a copy of the live data', a.n === liveSessions && a.preview && a.preview.sessions === liveSessions, `${a.n} of ${liveSessions} workouts`);
  ok('copy is migrated: follows the sun, evergreen, schema 3, home kit', a.theme === 'sun' && a.season === 'evergreen' && a.schema === 3 && a.kit.pullup === true && a.kit.db.join() === '8,12,16');
  // change a lot in the preview
  await t.eval(() => { S.sessions.splice(0, 5); S.templates.pop(); S.settings.units = 'lb'; Store.commit(); Store.flush(true); Workout.start({ empty: true }); Store.flushActive(); });
  await t.page.waitForTimeout(600);
  await t.eval(() => { try { Store.snapshot('before reset'); } catch (e) {} Store.replace(defaultState()); });
  await t.page.waitForTimeout(300);
  const after = await t.eval((keys) => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), liveKeys);
  const changed = liveKeys.filter(k => after[k] !== liveBefore[k]);
  ok('live keys are byte-identical after heavy changes, a reset and a workout in the preview', changed.length === 0, changed.length ? 'changed: ' + changed.join(', ') : liveKeys.length + ' keys checked');
  const extra = await t.eval(() => Object.keys(localStorage).filter(k => k.startsWith('gymlog') && !k.startsWith('gymlog.next')));
  ok('the preview created no key outside its own prefix', extra.every(k => liveKeys.includes(k)), extra.filter(k => !liveKeys.includes(k)).join(', '));
  const info = await t.eval(() => Store.liveInfo());
  const re = await t.eval(() => { const done = Store.recopyLive(); return { done, n: S.sessions.length, theme: S.settings.theme, active: !!S.active }; });
  ok('"copy again from the live app" restores the copy', re.done === true && re.n === liveSessions && info && info.sessions === liveSessions, JSON.stringify(re));
  const after2 = await t.eval((keys) => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), liveKeys);
  ok('live keys still byte-identical after copying again', liveKeys.every(k => after2[k] === liveBefore[k]));
  ok('no console errors (preview)', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}
// ---- 2. live build opens the data in place
{
  const t = await open({ seed, file: LIVE_FILE, tz: 'Asia/Jerusalem' });
  const a = await t.eval(() => ({ channel: CHANNEL, key: STORE_KEY, n: S.sessions.length, schema: S.meta.schema, theme: S.settings.theme, next: localStorage.getItem('gymlog.next'), preview: S.meta.preview }));
  ok('live build reads the existing data in place', a.channel === 'live' && a.key === 'gymlog.v2' && a.n === liveSessions && a.next === null && a.preview === null, `${a.n} workouts`);
  ok('live data is migrated to schema 3 and follows the sun', a.schema === 3 && a.theme === 'sun');
  ok('no console errors (live)', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}
// ---- 3. the look follows the sun (Jerusalem, 23 Dec 2026: sunrise 06:36, sunset 16:40 local = UTC+2)
for (const [local, phase, scheme] of [['02:00', 'night', 'dark'], ['06:20', 'twilight', 'dark'], ['06:55', 'golden', 'light'], ['12:00', 'day', 'light'], ['16:20', 'golden', 'light'], ['16:55', 'twilight', 'dark'], ['18:30', 'night', 'dark']]) {
  const t = await open({ seed, file: PREVIEW_FILE, tz: 'Asia/Jerusalem', now: `2026-12-23T${local}:00+02:00` });
  const a = await t.eval(() => ({ phase: document.documentElement.dataset.phase, scheme: document.documentElement.dataset.theme, place: Theme.place().label, bar: document.querySelector('meta[name="theme-color"]').content, bg: getComputedStyle(document.body).backgroundColor }));
  ok(`Jerusalem ${local} -> ${phase}`, a.phase === phase && a.scheme === scheme && a.place === 'Jerusalem', `${a.phase}/${a.scheme} bar ${a.bar} bg ${a.bg}`);
  if (local === '12:00') {
    const locked = await t.eval(() => { S.settings.theme = 'night'; Theme.apply(); const n = document.documentElement.dataset.phase; S.settings.theme = 'system'; Theme.apply(); const sys = document.documentElement.dataset.phase; S.settings.theme = 'sun'; Theme.apply(); return { n, sys, back: document.documentElement.dataset.phase }; });
    ok('lock to night, follow the phone, back to the sun', locked.n === 'night' && locked.sys === 'night' && locked.back === 'day', JSON.stringify(locked));
    const sky = await t.eval(() => Theme.sky());
    ok('sky for the forest scene at noon', sky.alt > 30 && sky.night === 0 && sky.sunX > 0.4 && sky.sunX < 0.6, JSON.stringify({ alt: +sky.alt.toFixed(1), sunX: +sky.sunX.toFixed(2), sunY: +sky.sunY.toFixed(2) }));
  }
  await t.close();
}
console.log(fail ? `\n${fail} FAILED` : '\nall preview and theme checks passed'); process.exit(fail ? 1 : 0);
