// qa-datafix 01. Safety copies: can an edit, a goal or an own exercise drop out of the log AND out of every copy?
//   node tools/qa-datafix-01-copies.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const KEY = FILE === LIVE ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo');

// everything reachable: the log and the four copies, as text
const reach = (t) => t.eval((KEY) => {
  const out = { log: JSON.stringify(S), copies: {} };
  for (const k of Store._snapKeys()) { const v = localStorage.getItem(k); if (v) out.copies[k.replace(KEY, '')] = v; }
  return out;
}, KEY);
const anywhere = (r, needle) => r.log.includes(needle) || Object.values(r.copies).some(v => v.includes(needle));
const imp = (t, text, mode) => t.eval(([text, mode]) => { const r = Store.applyImport(Store.parseImport(text), mode); Store.commit(); Store.flush(); return r; }, [text, mode]);

{ // A. three imports in a row: an edit made before the first one is in no copy afterwards
  console.log('A. the owner reworks a routine and a workout note, then tries backup files one after another');
  const t = await boot({ seed, file: FILE });
  // a backup made "this morning", before the edits
  const backup1 = await t.eval(() => JSON.stringify(Store.exportObject()));
  // the edits (through the same calls the screens make: mutate S, commit)
  await t.eval(() => {
    const tp = S.templates.find(x => x.id === 'tpl_monday'); tp.name = 'MY REWORKED MONDAY'; tp.ex.push({ exId: 'pullup', sets: 5, lo: 5, hi: 8, rest: null, note: 'added by me', link: false, w: null });
    S.sessions[S.sessions.length - 1].notes = 'MY EDITED NOTE';
    S.body[S.body.length - 1].w = 77.7;
    Store.commit(); Store.flush();
  });
  // an older backup file (one workout fewer) and a third one (two fewer)
  const mk = (n) => { const o = JSON.parse(backup1); o.sessions = o.sessions.slice(0, o.sessions.length - n); return JSON.stringify(o); };
  let r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY') && anywhere(r, 'MY EDITED NOTE') && anywhere(r, '77.7'), 'before: the edits are in the log');
  await imp(t, backup1, 'replace');
  r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY') && anywhere(r, 'MY EDITED NOTE') && anywhere(r, '77.7'), 'after Replace #1 (this morning\'s backup): the edits are in a safety copy', Object.keys(r.copies));
  await imp(t, mk(1), 'replace');
  r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY') && anywhere(r, 'MY EDITED NOTE') && anywhere(r, '77.7'), 'after Replace #2 (an older file): the edits are still in a safety copy', Object.keys(r.copies));
  await imp(t, mk(2), 'replace');
  r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY'), 'after Replace #3: the reworked routine is still in the log or in a safety copy', Object.keys(r.copies));
  ok(anywhere(r, 'MY EDITED NOTE'), 'after Replace #3: the edited workout note is still in the log or in a safety copy');
  ok(anywhere(r, '77.7'), 'after Replace #3: the corrected body weight is still in the log or in a safety copy');
  const snaps = await t.eval(() => Store.getSnapshots().map(x => ({ key: x.key, reason: x.reason, n: x.sessions, absorbed: x.absorbed || 0 })));
  console.log('     copies now:', JSON.stringify(snaps));
  await t.close();
}

{ // A2. the same with harmless Merges after one Replace, and ordinary training in between
  console.log('A2. one Replace, then training and two Merges ("nothing on this phone is deleted")');
  const t = await boot({ seed, file: FILE });
  const backup1 = await t.eval(() => JSON.stringify(Store.exportObject()));
  await t.eval(() => { const tp = S.templates.find(x => x.id === 'tpl_monday'); tp.name = 'MY REWORKED MONDAY'; Store.commit(); Store.flush(); });
  await imp(t, backup1, 'replace');
  const train = (id) => t.eval((id) => { const s = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); s.id = id; s.date = '2026-12-23'; s.tplId = 'tpl_tuesday'; S.sessions.push(s); S.templates.find(x => x.id === 'tpl_tuesday').lastUsed = Date.now() + Math.random() * 1000; Store.commit(); Store.flush(); }, id);
  await train('s_new1');
  await imp(t, backup1, 'merge');
  let r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY'), 'after Replace, a workout and Merge #1: the reworked routine is in a safety copy', Object.keys(r.copies));
  await train('s_new2');
  await imp(t, backup1, 'merge');
  r = await reach(t);
  ok(anywhere(r, 'MY REWORKED MONDAY'), 'after another workout and Merge #2: the reworked routine is still in a safety copy', Object.keys(r.copies));
  await t.close();
}

{ // B. a copy that differs from the log only in goals, own exercises, exercise notes, pinned lifts, the week plan or settings
  console.log('B. Replace with an older backup, then any second import');
  const t = await boot({ seed, file: FILE });
  const backup1 = await t.eval(() => JSON.stringify(Store.exportObject()));
  await t.eval(() => {
    S.customEx.c_mine = { id: 'c_mine', name: 'MY OWN EXERCISE', m: 'back', m2: [], eq: 'barbell', t: 'wr', custom: true };
    S.goals.push({ id: 'g_mine', type: 'lift', exId: 'bench_bb', target: 123.5, created: Date.now(), doneAt: null });
    S.exPrefs.bench_bb = { note: 'MY SETUP NOTE: seat 4' };
    S.pinned = ['deadlift_bb'];
    S.plan.week = { 2: 'tpl_monday' }; S.plan.name = 'MY OWN WEEK';
    S.settings.restSec = 135; S.profile.homeKit.db = [7, 9, 11];
    Store.commit(); Store.flush();
  });
  await imp(t, backup1, 'replace');
  let r = await reach(t);
  const all = (r) => ({ ownExercise: anywhere(r, 'MY OWN EXERCISE'), goal: anywhere(r, 'g_mine'), exerciseNote: anywhere(r, 'MY SETUP NOTE'), weekPlan: anywhere(r, 'MY OWN WEEK'), rest: anywhere(r, '"restSec":135'), homeKit: anywhere(r, '[7,9,11]') });
  let a = all(r);
  ok(Object.values(a).every(Boolean), 'after Replace: own exercise, goal, exercise note, week plan, rest time and home kit are in the safety copy', a);
  await imp(t, backup1, 'merge');   // e.g. the owner taps Merge on the same file to "get things back"
  r = await reach(t); a = all(r);
  ok(a.ownExercise, 'after a following Merge: the own exercise is still in the log or a safety copy');
  ok(a.goal, 'after a following Merge: the goal is still in the log or a safety copy');
  ok(a.exerciseNote, 'after a following Merge: the exercise note is still in the log or a safety copy');
  ok(a.weekPlan, 'after a following Merge: the week plan is still in the log or a safety copy');
  ok(a.rest && a.homeKit, 'after a following Merge: the settings and home kit are still in the log or a safety copy', a);
  await t.close();
}
done('qa-datafix-01-copies ' + FILE);
