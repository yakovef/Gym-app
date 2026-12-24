// qa-st2 handover 03. Export / import round trips, backups of other builds, the counts of a Merge, the pristine rule.
//   node tools/qa-st2-handover-03-import.mjs [trip|others|counts|pristine]
import { boot, ok, done, seedOf, richState, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const only = process.argv[2] || '';
const run = (n) => !only || only === n;
const OLDPV = 'dist/qa-st2-old-preview.html';
const demo = JSON.parse(seedOf('demo')['gymlog.v2']);
const ENV = ['app', 'format', 'exportedAt', 'version'];
const strip = (o) => { const c = JSON.parse(JSON.stringify(o)); for (const k of ENV) delete c[k]; if (c.meta) { for (const k of ['lastBackup', 'lastOpen', 'backupNudgedAt', 'errors', 'tips', 'dismissed']) delete c.meta[k]; } return c; };
const diffTop = (a, b) => { const out = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k); return out; };
const imp = (t, text, mode) => t.eval(([text, mode]) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } }, [text, mode]);
const crashes = (t) => t.errors.filter(e => e.startsWith('pageerror'));

if (run('trip')) {
  for (const [name, file, key] of [['live', LIVE, 'gymlog.v2'], ['preview', PREVIEW, 'gymlog.next']]) {
    console.log(`A/${name}. export, Replace-import, export again; the stored log already carries an old envelope from an earlier import`);
    const rich = richState(); Object.assign(rich, { app: 'gymlog', format: 2, exportedAt: '2025-03-01T08:00:00.000Z', version: '2.3.1' });
    rich.pinned = ['bench_bb']; rich.meta.forestSeed = 777;
    const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file });
    const e1 = JSON.parse(await t.eval(() => Backup.json()));
    ok(e1.app === 'gymlog' && e1.format === 2 && e1.exportedAt !== '2025-03-01T08:00:00.000Z' && e1.version !== '2.3.1', 'the export carries a fresh envelope, not the old one from the log', { exportedAt: e1.exportedAt, version: e1.version, format: e1.format });
    ok(JSON.stringify(Object.keys(e1).slice(0, 4)) === JSON.stringify(ENV), 'the envelope comes first in the file', Object.keys(e1).slice(0, 6));
    const r = await imp(t, JSON.stringify(e1), 'replace'); await t.wait(500);
    ok(r && !r.err && r.added === e1.sessions.length, 'Replace-import of the own export goes through', r);
    const e2 = JSON.parse(await t.eval(() => Backup.json()));
    const d = diffTop(strip(e1), strip(e2));
    ok(d.length === 0, 'export -> Replace -> export gives the same log', d.map(k => k + ': ' + JSON.stringify(e1[k]).slice(0, 120) + ' / ' + JSON.stringify(e2[k]).slice(0, 120)));
    const metaD = diffTop(e1.meta, e2.meta); console.log('     meta fields that differ between the two exports: ' + JSON.stringify(metaD));
    const stored = JSON.parse((await t.dump())[key]);
    ok(ENV.every(k => !(k in stored)), 'after the import the stored log carries no envelope fields', Object.keys(stored).filter(k => ENV.includes(k)));
    // sessions byte for byte against the seed
    const sd = rich.sessions.filter((s, i) => JSON.stringify(s) !== JSON.stringify(stored.sessions.find(x => x.id === s.id)));
    console.log('     workouts whose stored form differs from the seed after the round trip: ' + sd.length + (sd.length ? ' (' + sd.slice(0, 3).map(s => s.id).join(', ') + ')' : ''));
    // twice more: nothing drifts
    await imp(t, JSON.stringify(e2), 'replace'); await t.wait(400);
    const e3 = JSON.parse(await t.eval(() => Backup.json()));
    ok(diffTop(strip(e2), strip(e3)).length === 0, 'a second round trip changes nothing either', diffTop(strip(e2), strip(e3)));
    await t.page.reload(); await t.wait(1300);
    const e4 = JSON.parse(await t.eval(() => Backup.json()));
    ok(diffTop(strip(e3), strip(e4)).length === 0 && crashes(t).length === 0, 'and the same after a relaunch, no crashes', diffTop(strip(e3), strip(e4)).concat(crashes(t).slice(0, 1)));
    await t.close();
  }
}

if (run('others')) {
  console.log('B. backups made by today\'s app and by the public preview, imported into each build');
  const rich = richState(); rich.pinned = ['bench_bb', 'squat_bb']; rich.meta.forestSeed = 777;
  // today's app
  let t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: TODAY });
  await t.eval(() => { try { Workout.start({ tplId: 'tpl_monday' }); } catch (e) {} }); await t.wait(700);
  const bkToday = await t.eval(() => { try { return Backup.json(); } catch (e) { return JSON.stringify(Store.exportObject()); } });
  await t.close();
  t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: OLDPV });
  const bkOldPv = await t.eval(() => Backup.json());
  await t.close();
  const src = { today: JSON.parse(bkToday), oldPreview: JSON.parse(bkOldPv) };
  console.log('     today\'s backup: ' + src.today.sessions.length + ' workouts, envelope ' + JSON.stringify(ENV.map(k => src.today[k])) + ', draft inside: ' + !!src.today.active + '; public preview\'s: ' + src.oldPreview.sessions.length + ', envelope ' + JSON.stringify(ENV.map(k => src.oldPreview[k])));
  for (const [bname, text] of [['today\'s app', bkToday], ['the public preview', bkOldPv]]) for (const [name, file, key] of [['live', LIVE, 'gymlog.v2'], ['preview', PREVIEW, 'gymlog.next']]) {
    const bk = JSON.parse(text);
    // 1. onto a new phone (first screen), Merge
    t = await boot({ seed: { __none: '1' }, file });
    let r = await imp(t, text, 'merge'); await t.wait(500);
    let st = JSON.parse((await t.dump())[key] || 'null');
    const same = st && bk.sessions.every(s => { const x = st.sessions.find(y => y.id === s.id); return x && JSON.stringify(x.ex) === JSON.stringify(s.ex) && x.date === s.date && x.notes === s.notes; });
    ok(r && !r.err && st && st.sessions.length === bk.sessions.length && same, `${bname} -> ${name}, new phone, Merge: every workout with its sets, dates and notes`, r);
    ok(st && JSON.stringify(st.pinned) === JSON.stringify(bk.pinned) && st.meta.forestSeed === bk.meta.forestSeed && JSON.stringify(st.plan) === JSON.stringify(bk.plan) && st.templates.length === bk.templates.length && st.body.length === bk.body.length && st.goals.length === bk.goals.length && Object.keys(st.customEx).length === Object.keys(bk.customEx).length, `${bname} -> ${name}: pinned, forest shape, plan, routines, body, goals, own exercises`, st && { pinned: st.pinned, seed: st.meta.forestSeed });
    ok(st && ENV.every(k => !(k in st)), `${bname} -> ${name}: no envelope fields in the stored log`, st && Object.keys(st).filter(k => ENV.includes(k)));
    await t.close();
    // 2. onto a used phone, Replace then undo
    t = await boot({ seed: { 'gymlog.v2': JSON.stringify(demo) }, file });
    await t.eval(() => { S.sessions[0].notes = 'ON THE PHONE'; Store.commit(); Store.flush(); });
    r = await imp(t, text, 'replace'); await t.wait(500);
    st = JSON.parse((await t.dump())[key]);
    ok(r && !r.err && st.sessions.length === bk.sessions.length && st.sessions.some(s => s.id === 's_rich1'), `${bname} -> ${name}, used phone, Replace`, r);
    const undo = await t.eval(() => { const c = Store.getSnapshots()[0]; const okk = Store.restoreSnapshot(c && c.key); return { okk, note: S.sessions[0].notes, n: S.sessions.length }; });
    ok(undo.okk && undo.note === 'ON THE PHONE' && undo.n === 63, `${bname} -> ${name}: and the safety copy puts the phone's log back`, undo);
    ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
    await t.close();
  }
}

if (run('counts')) {
  console.log('C. the counts a Merge returns, and what the app then says');
  for (const [name, file] of [['live', LIVE], ['preview', PREVIEW]]) {
    const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(demo) }, file });
    const bk = JSON.parse(JSON.stringify(demo)); Object.assign(bk, { app: 'gymlog', format: 2 });
    const base = bk.sessions[10];
    bk.sessions.push(Object.assign(JSON.parse(JSON.stringify(base)), { id: 'new_1', date: '2026-01-05' }), Object.assign(JSON.parse(JSON.stringify(base)), { id: 'new_2', date: '2026-01-06' }));
    bk.sessions[3].notes = 'edited in the backup';                       // same id, other content: not counted, not taken
    bk.templates.push(Object.assign(JSON.parse(JSON.stringify(bk.templates[0])), { id: 'tpl_new', name: 'New in backup' }));
    bk.templates[1].name = 'renamed in the backup';
    bk.body.push({ date: '2026-01-05', w: 79 }, { date: '2026-01-06', w: 79.2 }, { date: '2026-01-07', w: 79.4 }); bk.body[0].w = 1;
    bk.goals.push({ id: 'g_new', type: 'freq', target: 4, created: 1 });
    bk.customEx = { c_a: { id: 'c_a', name: 'A', m: 'back', m2: [], eq: 'other', t: 'wr', custom: true }, c_b: { id: 'c_b', name: 'B', m: 'back', m2: [], eq: 'other', t: 'wr', custom: true } };
    bk.exPrefs = { bench_bb: { note: 'n' }, squat_bb: { note: 'm' }, c_a: { note: 'o' } };
    const before = await t.eval(() => ({ s: S.sessions.length, t: S.templates.length, b: S.body.length, g: S.goals.length, o: Object.keys(S.customEx).length, p: Object.keys(S.exPrefs).length }));
    const r = await imp(t, JSON.stringify(bk), 'merge'); await t.wait(400);
    const after = await t.eval(() => ({ s: S.sessions.length, t: S.templates.length, b: S.body.length, g: S.goals.length, o: Object.keys(S.customEx).length, p: Object.keys(S.exPrefs).length, note3: S.sessions[3].notes, t1: S.templates[1].name, b0: S.body[0].w }));
    const real = { added: after.s - before.s, routines: after.t - before.t, body: after.b - before.b, goals: after.g - before.g, own: after.o - before.o, prefs: after.p - before.p };
    // (the answer also says whether the log was stored: `stored`; the counts are everything else)
    const counts = (o) => { const c = Object.assign({}, o); delete c.stored; return c; };
    ok(r && !r.err && r.stored === true && JSON.stringify(counts(r)) === JSON.stringify(real), `${name}: the counts are what was really added`, { returned: r, real });
    ok(real.added === 2 && real.routines === 1 && real.body === 3 && real.goals === 1 && real.own === 2, `${name}: 2 workouts, 1 routine, 3 body entries, 1 goal, 2 own exercises were added`, real);
    ok(after.note3 !== 'edited in the backup' && after.t1 !== 'renamed in the backup' && after.b0 !== 1, `${name}: nothing that is on the phone was changed by the Merge`, after);
    // a second Merge of the same file adds nothing and says so
    const r2 = await imp(t, JSON.stringify(bk), 'merge');
    ok(r2 && r2.stored === true && Object.values(counts(r2)).every(v => v === 0), `${name}: the same file again: all counts 0`, r2);
    await t.close();
    // through the screens: a backup that adds no workout but a routine, 2 body entries and a goal
    const t2 = await boot({ seed: { 'gymlog.v2': JSON.stringify(demo) }, file });
    const bk2 = JSON.parse(JSON.stringify(demo)); Object.assign(bk2, { app: 'gymlog', format: 2 });
    bk2.templates.push(Object.assign(JSON.parse(JSON.stringify(bk2.templates[0])), { id: 'tpl_new', name: 'New in backup' })); bk2.body.push({ date: '2026-01-05', w: 79 }, { date: '2026-01-06', w: 79.2 }); bk2.goals.push({ id: 'g_new', type: 'freq', target: 4, created: 1 });
    await t2.eval(() => { Router.tab('profile'); try { Router.go('data'); } catch (e) {} }); await t2.wait(600);
    await t2.eval(() => Act.run('pf:importPaste', document.body)); await t2.wait(900);
    await t2.eval((txt) => { document.querySelector('#pf-paste').value = txt; }, JSON.stringify(bk2));
    await t2.eval(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await t2.wait(900);
    await t2.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await t2.wait(1300);
    const said = await t2.toasts(); const got = await t2.eval(() => ({ t: S.templates.some(x => x.id === 'tpl_new'), b: S.body.filter(b => b.date < '2026-01-07' && b.date > '2026-01-04').length, g: S.goals.some(g => g.id === 'g_new') }));
    console.log(`     ${name}: Merge added a routine ${got.t}, body entries ${got.b}, a goal ${got.g}; the app says: ${JSON.stringify(said)}`);
    ok(!(got.t || got.b || got.g) || !said.some(x => /nothing new to add|Already up to date/i.test(x)), `${name}: the app does not say "nothing new to add" after adding a routine, 2 body entries and a goal`, said);
    await t2.close();
  }
}

if (run('pristine')) {
  console.log('D. the pristine rule (Merge = Replace on an unused phone) with something on the phone');
  const bk = JSON.parse(JSON.stringify(demo)); Object.assign(bk, { app: 'gymlog', format: 2 }); bk.goals = []; bk.customEx = {};
  for (const [name, file, key] of [['live', LIVE, 'gymlog.v2'], ['preview', PREVIEW, 'gymlog.next']]) {
    for (const [what, setup, check] of [
      ['an own exercise and a goal made before setup was finished', () => { S.customEx.c_mine = { id: 'c_mine', name: 'Mine', m: 'back', m2: [], eq: 'other', t: 'wr', custom: true }; S.goals.push({ id: 'g_mine', type: 'freq', target: 3, created: 1 }); S.exPrefs.bench_bb = { note: 'mine' }; Store.commit(); Store.flush(); }, () => ({ own: !!S.customEx.c_mine, goal: S.goals.some(g => g.id === 'g_mine') })],
      ['a workout in progress (2 sets ticked) started before setup was finished', () => { Workout.start({ empty: true }); S.active.ex.push({ exId: 'bench_bb', key: 'k1', sets: [{ id: 'a', w: 50, r: 5, done: true }, { id: 'b', w: 50, r: 5, done: true }] }); Store.flushActive(); }, () => ({ active: !!S.active && S.active.ex.some(e => e.sets.filter(s => s.done).length === 2), stored: !!localStorage.getItem(STORE_KEY + '.active') })],
    ]) {
      const t = await boot({ seed: { __none: '1' }, file });
      await t.eval(setup); await t.wait(700);
      const r = await imp(t, JSON.stringify(bk), 'merge'); await t.wait(600);
      const c = await t.eval(check); const copies = await t.eval(() => Store.getSnapshots().length);
      const kept = Object.values(c).every(Boolean);
      ok(kept || copies > 0, `${name}: Merge on a phone that is not set up but holds ${what}: it is still there (or a safety copy holds it)`, { r, c, copies });
      ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
      await t.close();
    }
  }
}
done('qa-st2-handover-03-import');
