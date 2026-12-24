// The switch from the preview to the main app: the live build finds workouts that exist only in the preview's data
// (gymlog.next), offers them on Home and adds them without touching settings. Needs dist/index.html (live) and dist/next.html (preview).
import { open } from './harness.mjs';
import fs from 'fs';
const demo = JSON.parse(fs.readFileSync(new URL('./seeds/demo.json', import.meta.url), 'utf8'));
const live = JSON.parse(demo['gymlog.v2']);
// the preview's copy: same log plus two workouts and a routine made there, minus nothing
const prev = JSON.parse(JSON.stringify(live));
const base = prev.sessions[prev.sessions.length - 1];
const mk = (id, date) => Object.assign(JSON.parse(JSON.stringify(base)), { id, date, start: Date.parse(date + 'T17:00:00+02:00'), end: Date.parse(date + 'T17:50:00+02:00') });
prev.sessions.push(mk('pv-1', '2026-12-21'), mk('pv-2', '2026-12-22'));
prev.templates.push(Object.assign(JSON.parse(JSON.stringify(prev.templates[0])), { id: 'pv-tpl', name: 'Made in the preview' }));
prev.meta = Object.assign({}, prev.meta, { schema: 3 });
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

// 1. live build with preview data present
let t = await open({ seed: { 'gymlog.v2': live, 'gymlog.next': prev }, file: 'dist/index.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', theme: 'light', dpr: 1 });
let p = t.page; await p.waitForTimeout(700);
const before = await t.eval(() => ({ n: S.sessions.length, tpl: S.templates.length, info: Store.previewInfo(), units: S.settings.units, target: S.profile.weeklyTarget }));
ok(before.info && before.info.extra === 2 && before.info.last === '2026-12-22', 'live build sees 2 workouts that exist only in the preview ' + JSON.stringify(before.info));
const banner = await p.$('.hm-banner'); const btxt = banner ? (await banner.innerText()).replace(/\s+/g, ' ') : '';
ok(/2 workouts from the preview/.test(btxt) && /Bring over/.test(btxt), 'Home shows the banner: "' + btxt + '"');
await t.shot('adopt/1-banner');
await p.click('[data-act="hm:adopt"].hm-banner-cta'); await p.waitForTimeout(900);
const after = await t.eval(() => ({ n: S.sessions.length, tpl: S.templates.length, info: Store.previewInfo(), has: ['pv-1', 'pv-2'].every(id => S.sessions.some(s => s.id === id)), tplHas: S.templates.some(x => x.id === 'pv-tpl'),
  units: S.settings.units, target: S.profile.weeklyTarget, snap: Store.getSnapshots().some(c => /bringing over/.test(c.reason) && c.sessions === S.sessions.length - 2), adopted: !!S.meta.previewAdopted,
  prevRaw: JSON.parse(localStorage.getItem('gymlog.next')).sessions.length, saved: JSON.parse(localStorage.getItem('gymlog.v2')).sessions.length }));
ok(after.n === before.n + 2 && after.has, `workouts ${before.n} -> ${after.n}, both preview workouts present`);
ok(after.tplHas && after.tpl === before.tpl + 1, 'the routine made in the preview came over');
ok(after.info && after.info.extra === 0, 'nothing left to bring over');
ok(after.units === before.units && after.target === before.target, 'settings and weekly target unchanged');
ok(after.snap, 'a safety copy was made first');
ok(after.prevRaw === prev.sessions.length, "the preview's own data was not touched");
ok(after.saved === after.n, 'saved to storage');
ok(!(await p.$('.hm-banner [data-act="hm:adopt"]')), 'banner gone after bringing them over');
await t.shot('adopt/2-after');
ok(t.errors.length === 0, 'no errors ' + JSON.stringify(t.errors.slice(0, 3)));
await t.close();

// 2. the preview build never offers it and never reads it that way
t = await open({ seed: { 'gymlog.v2': live, 'gymlog.next': prev }, file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', dpr: 1 });
await t.page.waitForTimeout(600);
const pv = await t.eval(() => ({ info: Store.previewInfo(), adopt: Store.adoptPreview(), n: S.sessions.length, banner: !!document.querySelector('[data-act="hm:adopt"]') }));
ok(pv.info === null && pv.adopt === null && !pv.banner && pv.n === prev.sessions.length, 'preview build: no offer, nothing adopted ' + JSON.stringify(pv));
await t.close();

// 3. live build without preview data, with broken preview data
for (const [name, val] of [['no preview data', undefined], ['broken preview data', '{"sessions":[{"id":'], ['preview data without sessions', '{"v":2}']]) {
  const seed = { 'gymlog.v2': live }; if (val !== undefined) seed['gymlog.next'] = val;
  t = await open({ seed, file: 'dist/index.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', dpr: 1 });
  await t.page.waitForTimeout(500);
  const r = await t.eval(() => ({ info: Store.previewInfo(), adopt: Store.adoptPreview(), n: S.sessions.length, banner: !!document.querySelector('[data-act="hm:adopt"]') }));
  ok(r.info === null && r.adopt === null && !r.banner && r.n === live.sessions.length && t.errors.length === 0, name + ': quiet ' + JSON.stringify(r));
  await t.close();
}
