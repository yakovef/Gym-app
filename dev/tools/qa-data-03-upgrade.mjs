// 3. Upgrade of real data: what the build holds after loading must equal what was stored, field by field.
import { boot, ok, done, seedOf, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const demo = JSON.parse(seedOf('demo')['gymlog.v2']);
// a richer log than the demo seed: every field of the data model (CONTRACT.md) in use
const rich = JSON.parse(JSON.stringify(demo));
rich.settings = { ...rich.settings, units: 'lb', theme: 'light', accent: 'teal', restSec: 135, autoRest: false, sound: false, vibrate: false, keepAwake: false, barKg: 15, platesKg: [20, 10, 5, 2.5, 1.25, 0.5], platesLb: [45, 25, 10, 5, 2.5, 1.25], weekStart: 1, showRPE: true, bonusCounts: true, progression: 'all' };
rich.profile = { ...rich.profile, name: 'Ålex Ö’Neil', goal: 'strength', level: 'advanced', where: 'home', weeklyTarget: 5, heightCm: 181.5, sex: 'm', birthYear: 1990 };
rich.customEx = { c_my_lift: { id: 'c_my_lift', name: 'My Lift', m: 'back', m2: ['biceps'], eq: 'barbell', t: 'wr', custom: true, cue: 'slow', steps: ['a', 'b'] }, c_old: { id: 'c_old', name: 'Old one', m: 'other', m2: [], eq: 'other', t: 'bw', custom: true, archived: true }, c_run: { id: 'c_run', name: 'Trail run', m: 'cardio', m2: [], eq: 'other', t: 'cd', custom: true } };
rich.exPrefs = { bench_bb: { note: 'elbows in', rest: 150, inc: 1.25 }, c_my_lift: { inc: 0.5 } };
rich.templates[0].ex[0].link = true; rich.templates[0].ex[0].rest = 75; rich.templates[0].ex[0].note = 'pause'; rich.templates[0].ex[0].w = 62.5; rich.templates[0].note = 'heavy day'; rich.templates[0].lastUsed = 1797000000000;
rich.templates.push({ id: 'tpl_x', name: 'Rotation A', color: 'pink', note: '', created: 1790000000000, ex: [{ exId: 'c_my_lift', sets: 5, lo: 3, hi: 5, rest: 180, note: '', link: false, w: 100.5 }, { exId: 'c_run', sets: 1, lo: null, hi: null, rest: null, note: '', link: false, w: null }], archived: false });
rich.templates.push({ id: 'tpl_arch', name: 'Archived', color: 'slate', note: '', created: 1790000000001, ex: [{ exId: 'squat_bb', sets: 3, lo: 5, hi: 5, rest: null, note: '', link: false, w: null }], archived: true });
rich.plan = { mode: 'rotation', week: { ...rich.plan.week }, order: ['tpl_x', 'tpl_monday', 'tpl_x'], name: 'Mine' };
rich.sessions.push({ id: 's_rich1', tplId: 'tpl_x', name: 'Rotation A', date: '2026-12-20', start: Date.parse('2026-12-20T23:10:00+02:00'), end: Date.parse('2026-12-21T00:25:00+02:00'), dur: 4500,
  ex: [ { exId: 'c_my_lift', note: 'felt strong', link: true, sets: [{ w: 40, r: 10, k: 'w' }, { w: 102.5, r: 5, k: 'n', rpe: 8.5 }, { w: 102.55, r: 4, k: 'f', rpe: 10 }, { w: 80.125, r: 9, k: 'd' }] },
        { exId: 'pullup', sets: [{ w: -20, r: 6, k: 'n' }, { w: 7.5, r: 3, k: 'n', rpe: 9 }, { w: 0, r: 12, k: 'n' }] },
        { exId: 'plank', sets: [{ t: 75, k: 'n' }, { t: 61, k: 'n', rpe: 7 }] },
        { exId: 'c_run', oneOff: true, sets: [{ d: 5.25, t: 1563, k: 'n' }, { t: 600, k: 'n' }, { d: 1.2, k: 'n' }] },
        { exId: 'deleted_exercise_id', sets: [{ w: 33.3, r: 3, k: 'n' }] } ],
  notes: 'Line 1\nLine 2 — “quotes” <b>&amp;</b> 🚀', rating: 4, improved: ['+2.5 kg bench', '+1 rep'], bw: 81.35 });
rich.sessions.push({ id: 's_rich2', tplId: null, name: 'Home quickie', date: '2026-12-21', start: Date.parse('2026-12-21T07:00:00+02:00'), end: null, dur: null, place: 'home', bonus: true, ex: [{ exId: 'pushup', sets: [{ w: 0, r: 30, k: 'n' }] }], notes: '', rating: 5, improved: [] });
rich.body.push({ date: '2026-12-22', w: 81.35, bf: 17.4, m: { waist: 84.5, chest: 104, arms: 38.2, thighs: 60, hips: 98, neck: 39, shoulders: 120, calves: 39.5 } });
rich.goals.push({ id: 'g_done', type: 'lift', exId: 'squat_bb', target: 100, reps: 5, created: 1790000000000, doneAt: 1795000000000 }, { id: 'g_freq', type: 'freq', target: 4, created: 1790000000000 });
rich.pinned = ['bench_bb', 'c_my_lift', 'squat_bb'];
rich.achievements = { ...rich.achievements, first_pr: 1791000000000 };
rich.meta = { ...rich.meta, dismissed: { tipA: 1 }, tips: { swipe: 1 }, installDismissed: 1796000000000, backupNudgedAt: 1796000000001, lastBackup: 1796246284276 };
const stored = JSON.stringify(rich);
// expected, deliberate changes (DESIGN.md: look follows the sun, accents became seasons; new defaults)
const EXPECT = [/^goals\[2\]\.doneAt$/ /* today's app also clears doneAt of a goal that is not met */, /^achievements\.home_5$/ /* new badge, additive */, /^settings\.theme$/, /^settings\.accent$/, /^meta\.schema$/, /^meta\.forestSeed$/, /^meta\.preview/, /^meta\.lastOpen$/, /^profile\.homeKit/, /^active$/];
function diff(a, b, p, out) {
  if (a === b) return out;
  const ta = Object.prototype.toString.call(a), tb = Object.prototype.toString.call(b);
  if (ta !== tb || a === null || b === null || typeof a !== 'object') { out.push(`${p}: stored ${JSON.stringify(a)} -> now ${JSON.stringify(b)}`); return out; }
  if (Array.isArray(a)) { if (a.length !== b.length) out.push(`${p}.length: stored ${a.length} -> now ${b.length}`); for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${p}[${i}]`, out); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p ? p + '.' + k : k, out);
  return out;
}
for (const [label, file] of [['today\'s app (reference)', TODAY], ['preview build', PREVIEW], ['live build', LIVE]]) {
  const t = await boot({ seed: { 'gymlog.v2': stored }, file, wait: 1500 });
  await t.eval(() => { Store.flush(true); });
  const res = await t.eval(() => ({ mem: JSON.parse(JSON.stringify(S)), disk: JSON.parse(localStorage.getItem(typeof STORE_KEY === 'string' ? STORE_KEY : 'gymlog.v2')), live: localStorage.getItem('gymlog.v2') }));
  const dm = diff(rich, res.mem, '', []).filter(l => !EXPECT.some(r => r.test(l.split(':')[0])));
  const dd = diff(rich, res.disk, '', []).filter(l => !EXPECT.some(r => r.test(l.split(':')[0])));
  console.log(`\n[${label}] differences in memory: ${dm.length}, on disk: ${dd.length}`);
  dm.slice(0, 40).forEach(l => console.log('    mem  ' + l.slice(0, 220)));
  dd.filter(l => !dm.includes(l)).slice(0, 20).forEach(l => console.log('    disk ' + l.slice(0, 220)));
  if (file !== TODAY) { ok(dm.length === 0, label + ': nothing dropped, rounded or renamed in memory', dm.length + ' differences'); ok(dd.length === 0, label + ': nothing dropped on disk after a save', dd.length + ' differences'); }
  if (file === PREVIEW) ok(res.live === stored, 'preview: gymlog.v2 byte-identical');
  // the screens that read the data must open without errors on the rich log
  if (file !== TODAY) {
    for (const r of [['history'], ['progress'], ['train'], ['profile'], ['summary', { id: 's_rich1' }], ['exercise', { id: 'c_my_lift' }]]) { await t.eval(([n, p]) => { try { Router.go(n, p); } catch (e) { console.error('route ' + n + ': ' + e.message); } }, r); await t.wait(700); }
    ok(t.errors.length === 0, label + ': screens open on the rich log without errors', t.errors.slice(0, 4));
    // what the summary shows for the tricky sets
    const txt = await t.eval(() => { Router.go('summary', { id: 's_rich1' }); return new Promise(r => setTimeout(() => r(document.querySelector('.screen:last-child, #app').innerText.replace(/\n+/g, ' | ').slice(0, 1500)), 800)); });
    console.log('    summary text:', txt.slice(0, 900));
  }
  await t.close();
}
// ---- legacy (original app) data: today's app vs the new builds
const legacy = seedOf('legacy');
const results = {};
for (const [label, file, key] of [['today', TODAY, 'gymlog.v2'], ['preview', PREVIEW, 'gymlog.next'], ['live', LIVE, 'gymlog.v2']]) {
  const t = await boot({ seed: legacy, file, wait: 1500 });
  await t.eval(() => Store.flush(true));
  results[label] = await t.eval((k) => JSON.parse(localStorage.getItem(k)), key);
  const after = await t.dump();
  const ch = Object.keys(legacy).filter(k => after[k] !== legacy[k]);
  ok(ch.length === 0, `legacy seed, ${label}: original keys unchanged`, ch);
  if (label === 'preview') { const extra = Object.keys(after).filter(k => !k.startsWith('gymlog.next') && k !== '__seeded' && !(k in legacy)); console.log('  info legacy seed, preview: keys written outside gymlog.next*: ' + JSON.stringify(extra) + '  (reported from qa-data-02-badlive.mjs)'); }
  await t.close();
}
const src = JSON.parse(legacy.gymlog), bonus = JSON.parse(legacy.gymlog_bonus);
const srcSets = src.sessions.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.length, 0), 0) + bonus.reduce((n, s) => n + s.exercises.reduce((m, e) => m + e.sets.length, 0), 0);
for (const label of ['preview', 'live']) {
  const a = results.today, b = results[label];
  const strip = (s) => s.sessions.map(x => ({ ...x })).sort((x, y) => x.id < y.id ? -1 : 1);
  const d = diff(strip(a), strip(b), 'sessions', []);
  ok(d.length === 0, `legacy seed, ${label}: sessions identical to what today's app makes of the same data`, d.slice(0, 5));
  const sets = b.sessions.reduce((n, s) => n + s.ex.reduce((m, e) => m + e.sets.length, 0), 0);
  ok(b.sessions.length === src.sessions.length + bonus.length && sets === srcSets, `legacy seed, ${label}: every workout and set carried over`, { sessions: b.sessions.length, want: src.sessions.length + bonus.length, sets, wantSets: srcSets });
  const dt = diff(a.templates.map(t => ({ ...t, created: 0 })), b.templates.map(t => ({ ...t, created: 0 })), 'templates', []);
  ok(dt.length === 0, `legacy seed, ${label}: routines identical`, dt.slice(0, 5));
  const dp = diff(a.plan, b.plan, 'plan', []).concat(diff(a.customEx, b.customEx, 'customEx', []));
  ok(dp.length === 0, `legacy seed, ${label}: plan + custom exercises identical`, dp.slice(0, 5));
  // notes / improved of the original sessions
  const byId = new Map(b.sessions.map(s => [s.id, s]));
  const lost = src.sessions.filter(o => { const n = byId.get('l_' + o.id); return !n || (o.notes || '') !== n.notes || (o.improved ? String(o.improved) : '') !== (n.improved[0] || '') || o.date !== n.date; });
  ok(lost.length === 0, `legacy seed, ${label}: date, notes and "improved" kept on every workout`, lost.slice(0, 2));
}
done('qa-data-03-upgrade');
