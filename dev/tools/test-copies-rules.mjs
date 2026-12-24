// The rules of the safety copies that the scenarios in test-safety-copies.mjs do not pin down:
//  R1 each of the last imports can be undone by itself (the newest five copies are always kept), and an unchanged log is
//     not copied twice in a row (trying again must not push real undo points out)
//  R2 a restore that cannot store the log changes nothing: every copy is still there, the stored log is byte for byte the same
//  R3 a copy with a workout in progress never gives up its place on a full phone
//  R4 copies that cannot be read: the Data screen says so and lets the owner delete them (they would block every new copy)
//  R5 a log without workouts but with a workout in progress is copied too
//  R6 copies of earlier builds with the same date or no date are all kept, and say "date unknown" instead of today's date
//   node tools/test-copies-rules.mjs [--live]
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW;
const OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo');
const demo = JSON.parse(seed['gymlog.v2']);
const sample = JSON.stringify(demo.sessions[demo.sessions.length - 1]);
const clones = (prefix, n) => Array.from({ length: n }, (_, i) => ({ ...JSON.parse(sample), id: prefix + '_' + i, date: '2026-01-' + String(10 + i).padStart(2, '0') }));
const backupOf = (sessions) => JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions, templates: [] });
const imp = (t, text, mode) => t.eval(([text, mode]) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } }, [text, mode]);
const copies = (t) => t.eval(() => Store.getSnapshots().map(x => ({ key: x.key, reason: x.reason, n: x.sessions, at: x.at, ids: x.state.sessions.map(s => s.id).sort().join(), draft: !!x.state.active })));
const ids = (t) => t.eval(() => S.sessions.map(s => s.id).sort().join());
const dump = (t) => t.eval(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
// from now on the log key cannot be written (as on a phone with no room for it); window.__room() lifts it
const logWriteFails = (t) => t.eval((own) => {
  const orig = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === own) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
}, OWN);
// from now on storage cannot grow by more than `slack` characters
const fullPhone = (t, slack) => t.eval((slack) => {
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  const cap = total() + slack, orig = Storage.prototype.setItem;
  window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
}, slack);
const row = (t, act) => t.eval((act) => { const r = document.querySelector('[data-act="' + act + '"]'); return r ? r.innerText.replace(/\s+/g, ' ').trim() : null; }, act);
const toData = async (t) => { await t.eval(() => Router.go('data')); await t.wait(700); };

console.log('R1. each of the last imports can be undone by itself');
{
  const t = await boot({ seed, file: FILE });
  const start = await ids(t);
  await imp(t, backupOf(clones('other_a', 2)), 'merge');
  const afterA = await ids(t);
  await imp(t, backupOf(clones('other_b', 2)), 'merge');
  const afterB = await ids(t);
  await imp(t, backupOf(clones('other_c', 1)), 'merge');
  const afterC = await ids(t);
  let c = await copies(t);
  ok(c.length === 3 && c.map(x => x.n).join() === '67,65,63', 'three merges in a row leave three copies: the log before each of them (67, 65, 63 workouts)', c.map(x => x.reason + ':' + x.n));
  ok(c[2].ids === start && c[1].ids === afterA && c[0].ids === afterB, 'each copy is exactly the log as it was before that import');
  // the same file once more: nothing is added, and the log before it is the log the newest copy... is not (68 vs 67): a fourth copy
  await imp(t, backupOf(clones('other_c', 1)), 'merge');
  c = await copies(t);
  ok(c.length === 4 && c[0].n === 68, 'importing a file again makes a copy of the log before it (68)', c.map(x => x.n));
  // and again: the log is the same as the newest copy now, so no twin is added
  await imp(t, backupOf(clones('other_c', 1)), 'merge');
  await imp(t, backupOf(clones('other_c', 1)), 'merge');
  c = await copies(t);
  ok(c.length === 4 && c.map(x => x.n).join() === '68,67,65,63', 'the same log is not copied twice in a row: still four copies (68, 67, 65, 63)', c.map(x => x.n));
  // undo the FIRST import only now: the log before it is still there
  const first = c.find(x => x.n === 63);
  ok(await t.eval((k) => Store.restoreSnapshot(k), first.key) === true && await ids(t) === start, 'the first import can still be undone after the later ones: the log is exactly the 63 it was');
  c = await copies(t);
  ok(c[0].reason === 'before restoring a safety copy' && c[0].ids === afterC, 'and that restore can itself be undone: the newest copy is the log as it was a moment ago (68)', c.map(x => x.reason + ':' + x.n));
  ok(await t.eval((k) => Store.restoreSnapshot(k), c[0].key) === true && await ids(t) === afterC, 'undoing the undo brings the 68 back');
  // many more imports: the newest five always stay, older ones go only when another copy holds everything in them
  for (let i = 0; i < 9; i++) await imp(t, backupOf(clones('more_' + i, 1)), 'merge');
  c = await copies(t);
  const all = new Set((await ids(t)).split(',')); c.forEach(x => x.ids.split(',').forEach(id => all.add(id)));
  ok(c.length >= 5 && c.slice(0, 5).map(x => x.n).join() === '76,75,74,73,72', 'after nine more imports the five newest copies are the log before each of the last five (76 … 72)', c.map(x => x.n));
  ok(start.split(',').every(id => all.has(id)) && ['other_a_0', 'other_b_1', 'other_c_0', 'more_0_0', 'more_8_0'].every(id => all.has(id)), 'and no workout is out of reach');
  ok((await t.eval((own) => localStorage.getItem(own + '.snapshots').length, OWN)) < 400000, 'the copies take little room (the workouts are stored once)', await t.eval((own) => localStorage.getItem(own + '.snapshots').length, OWN));
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('R2. a restore that cannot store the log changes nothing');
{
  const t = await boot({ seed, file: FILE });
  await imp(t, backupOf(clones('only', 1)), 'replace');                 // the log is 1 workout now; the copy holds the 63
  await t.eval(() => { Store.flush(true); }); await t.wait(200);
  const before = await dump(t), cBefore = await copies(t), memBefore = await ids(t);
  ok(cBefore.length === 1 && cBefore[0].n === 63, 'starting point: a 1-workout log and one copy with the 63', cBefore.map(x => x.n));
  await logWriteFails(t);
  const r = await t.eval((k) => Store.restoreSnapshot(k), cBefore[0].key);
  const after = await dump(t), cAfter = await copies(t);
  ok(r === false, 'the restore says it did not happen', r);
  ok(after[OWN] === before[OWN], 'the stored log is byte for byte what it was');
  ok(await ids(t) === memBefore, 'the app still shows the log it had', await ids(t));
  ok(cAfter.some(x => x.ids === cBefore[0].ids && x.n === 63), 'the copy with the 63 workouts is still there', cAfter.map(x => x.reason + ':' + x.n));
  ok(cAfter.length <= 2, 'at most one copy was added (the log as it is now), however often it is tried', cAfter.map(x => x.reason + ':' + x.n));
  for (let i = 0; i < 4; i++) await t.eval((k) => Store.restoreSnapshot(k), cBefore[0].key);
  const cAgain = await copies(t);
  ok(cAgain.length === cAfter.length && cAgain.some(x => x.n === 63), 'four more failed attempts add nothing and push nothing out', cAgain.map(x => x.reason + ':' + x.n));
  ok((await t.toasts()).every(x => !/Storage is full/.test(x)), 'no general "storage is full" warning on top of the restore\'s own answer', await t.toasts());
  // through the screen: the owner is told that nothing was changed
  await toData(t);
  await t.eval(() => { Act.run('pf:restoreSnap', document.body); }); await t.wait(600);
  if (await t.page.$('.sheet .choice')) { await t.page.click('.sheet .choice:has-text("63 workouts")'); await t.wait(500); }
  await t.confirm(true); await t.wait(600);
  const said = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     the screen says: ' + said.slice(0, 220));
  ok(/Nothing was changed/.test(said), 'the screen says "Nothing was changed"', said);
  await t.eval(() => { const b = document.querySelector('.dialog [data-dv]'); if (b) b.click(); }); await t.wait(400);
  // room again: it works, and survives a relaunch
  await t.eval(() => window.__room());
  const key = (await copies(t)).find(x => x.n === 63).key;
  ok(await t.eval((k) => Store.restoreSnapshot(k), key) === true && (await ids(t)).split(',').length === 63, 'with room again the same restore works: 63 workouts');
  await t.page.reload(); await t.wait(1200);
  ok((await ids(t)).split(',').length === 63, 'and it is still 63 after a relaunch');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('R3. a copy that holds a workout in progress does not give up its place on a full phone');
{
  const t = await boot({ seed, file: FILE });
  await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await t.wait(700);
  await tick(t, 2);
  const draftId = await t.eval(() => S.active.id);
  await t.eval(() => { Store.flushActive(); Store.snapshot('with a workout in progress'); });
  // the workout is thrown away and the log replaced, so that only the copy holds that workout in progress
  await t.eval(() => { S.active = null; Store.commit(); Store.flush(true); Store.flushActive(); }); await t.wait(200);
  await imp(t, backupOf(clones('only', 1)), 'replace');
  await t.eval(() => { Store.flush(true); }); await t.wait(200);
  const c0 = await copies(t);
  const withDraft = c0.find(x => x.draft);
  ok(!!withDraft && !(await t.eval(() => !!S.active)), 'starting point: no workout in progress in the app, one inside a safety copy', c0.map(x => x.reason + ':' + x.n + (x.draft ? '+draft' : '')));
  await fullPhone(t, 0);
  const before = await dump(t);
  const r = await t.eval((k) => Store.restoreSnapshot(k), withDraft.key);
  const after = await dump(t);
  const changed = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]);
  ok(r === false && changed.length === 0, 'no room at all: the restore is refused and no key in storage changed', { r, changed });
  ok((await copies(t)).some(x => x.draft && x.key === withDraft.key), 'the copy with the workout in progress is still there');
  await t.eval(() => window.__room());
  ok(await t.eval((k) => Store.restoreSnapshot(k), withDraft.key) === true && await t.eval(() => S.active && S.active.id) === draftId, 'with room: restored, and its workout in progress is back on screen');
  ok(JSON.parse((await dump(t))[OWN + '.active'] || 'null')?.id === draftId, 'and stored');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('R4. copies that cannot be read');
{
  const s = { ...seed, [OWN + '.snapshots']: '{"v":1,"pool":{"s:x:10:abc":{"id":"x"' };   // cut off
  if (!live) s[OWN] = seed['gymlog.v2'];
  const t = await boot({ seed: s, file: FILE });
  await toData(t);
  let r = await row(t, 'pf:dropSnaps');
  console.log('     row: ' + r);
  ok(!!r && /cannot be read/.test(r), 'the Data screen offers "Delete safety copies" and says some cannot be read (storage is not full)', r);
  ok(await row(t, 'pf:restoreSnap') === null, 'nothing is offered to restore', await row(t, 'pf:restoreSnap'));
  // a Replace still works: the unreadable text is put aside, not written over
  const res = await imp(t, backupOf(clones('only', 1)), 'replace');
  const d = await dump(t);
  ok(!res.err && d[OWN + '.snapshots.unreadable'] === s[OWN + '.snapshots'] && (await copies(t)).some(x => x.n === 63), 'a Replace goes through: its safety copy is stored and the unreadable text is kept aside, unchanged', { res, aside: (d[OWN + '.snapshots.unreadable'] || '').slice(0, 30) });
  await t.eval(() => Router.refresh()); await t.wait(500);
  r = await row(t, 'pf:dropSnaps');
  ok(!!r && /cannot be read/.test(r), 'the row is still offered (the text put aside takes room)', r);
  await t.page.click('[data-act="pf:dropSnaps"]'); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm: ' + msg.slice(0, 330));
  ok(/Delete 1 safety copy\?/.test(msg) && /cannot be read by this version/.test(msg) && /It holds 63 workouts that are not in your log/.test(msg), 'the confirm says what can be read (63 workouts not in the log) and that some cannot', msg);
  await t.confirm(true); await t.wait(500);
  const d2 = await dump(t);
  ok(Object.keys(d2).filter(k => /snapshot/.test(k)).length === 0 && await row(t, 'pf:dropSnaps') === null, 'after Delete every copy key is gone and the row with it', Object.keys(d2).filter(k => /snapshot/.test(k)));
  await t.close();
}
{ // a lot of unreadable text and little room: it cannot be held twice, so the copies take its place first and it goes aside after
  const s = { ...seed, [OWN + '.snapshots']: '{"v":1,"pool":{' + 'x'.repeat(400000) };
  if (!live) s[OWN] = seed['gymlog.v2'];
  const t = await boot({ seed: s, file: FILE });
  await fullPhone(t, 150000);
  const res = await imp(t, backupOf(clones('only', 1)), 'replace');
  const d = await dump(t);
  ok(!res.err && d[OWN + '.snapshots.unreadable'] === s[OWN + '.snapshots'] && (await copies(t)).some(x => x.n === 63) && (await ids(t)).split(',').length === 1,
    'room for it once but not twice: the Replace goes through, its safety copy holds the 63, and the unreadable text is kept aside unchanged', { res, aside: (d[OWN + '.snapshots.unreadable'] || '').length });
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
{ // no room at all to move it: every new copy is refused, nothing changes, and the owner can delete it
  const s = { ...seed, [OWN + '.snapshots']: '{"v":1,"pool":{' + 'x'.repeat(400000) };
  if (!live) s[OWN] = seed['gymlog.v2'];
  const t = await boot({ seed: s, file: FILE });
  await fullPhone(t, 0);
  const before = await dump(t);
  const res = await imp(t, backupOf(clones('only', 1)), 'replace');
  const after = await dump(t);
  ok(res && res.err && (await ids(t)).split(',').length === 63, 'no room to move it aside: a Replace is refused and the log is untouched', res);
  ok(Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]).length === 0, 'and every storage key is exactly as it was (the unreadable text too)', Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]));
  await toData(t);
  const r = await row(t, 'pf:dropSnaps');
  ok(!!r && /cannot be read/.test(r), 'the Data screen offers the way out: "Delete safety copies"', r);
  await t.page.click('[data-act="pf:dropSnaps"]'); await t.wait(700);
  const msg = (await t.dialogText() || '').replace(/\s+/g, ' ');
  console.log('     confirm: ' + msg.slice(0, 260));
  ok(/Delete the safety copies\?/.test(msg) && /cannot be read by this version/.test(msg), 'its confirm says they cannot be read', msg);
  await t.confirm(true); await t.wait(500);
  const res2 = await imp(t, backupOf(clones('only', 1)), 'replace');
  ok(!res2.err && (await copies(t)).some(x => x.n === 63) && (await ids(t)).split(',').length === 1, 'after that the Replace works and its safety copy holds the 63', res2);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('R5. nothing logged yet, but a workout in progress: it is copied before a reset');
{
  const t = await boot({ seed: 'fresh', file: FILE });
  await t.eval(() => { Act.run('pf:obSkip', document.body); }); await t.wait(700);
  const st = await t.eval(() => ({ bare: Store._bare(), onboarded: S.profile.onboarded }));
  await t.eval(() => Workout.start({})); await t.wait(700);
  const started = await t.eval(() => !!S.active);
  if (started) {
    await t.eval(() => { S.active.ex.push({ key: 'e_test', exId: 'bench_bb', sets: [{ id: 's_test', w: 60, r: 8, k: 'n', done: true, at: Date.now() }] }); Store.flushActive(); });
    const r = await t.eval(() => ({ bare: Store._bare(), ok: Store.snapshot('before reset'), copies: Store.getSnapshots().map(x => ({ reason: x.reason, draft: !!(x.state.active && x.state.active.ex.some(e => e.key === 'e_test')) })) }));
    ok(r.bare === true && r.ok === true && r.copies.length === 1 && r.copies[0].draft, 'a log with nothing but a workout in progress gets a safety copy that holds that workout', r);
  } else ok(false, 'could not start an empty workout on a fresh app (test needs adapting)', st);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('R6. copies of earlier builds with the same date, or without one');
{
  const A = JSON.parse(JSON.stringify(demo)), B = JSON.parse(JSON.stringify(demo)), C = JSON.parse(JSON.stringify(demo)), D = JSON.parse(JSON.stringify(demo));
  B.sessions = B.sessions.slice(0, 60).concat(clones('only_in_b', 1)); C.sessions = C.sessions.slice(0, 10).concat(clones('only_in_c', 1)); D.sessions = clones('only_in_d', 5);
  const s = { ...seed, [OWN + '.snapshot']: JSON.stringify({ at: 1766000000000, reason: 'before import', state: A }), [OWN + '.snapshot.reset']: JSON.stringify({ reason: 'before reset', state: B }), [OWN + '.snapshot.prev']: JSON.stringify({ at: 'yesterday', reason: 'before import', state: C }) };
  if (!live) s[OWN] = seed['gymlog.v2'];
  const t = await boot({ seed: s, file: FILE });
  let c = await copies(t);
  ok(c.length === 3 && new Set(c.map(x => x.key)).size === 3 && c.map(x => x.n).sort((a, b) => a - b).join() === '11,61,63', 'three old copies are listed, each under its own name', c.map(x => x.key + ':' + x.n));
  ok(c.filter(x => x.at === 0).length === 2, 'the two without a readable date carry none (instead of today\'s)', c.map(x => x.at));
  await toData(t);
  await t.eval(() => { Act.run('pf:restoreSnap', document.body); }); await t.wait(700);
  const sheet = await t.eval(() => [...document.querySelectorAll('.sheet .choice')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  console.log('     chooser: ' + JSON.stringify(sheet).slice(0, 330));
  ok(sheet.filter(x => /date unknown/.test(x)).length === 2 && sheet.every(x => !/Invalid|NaN|undefined/.test(x)), 'the chooser says "date unknown" for those two', sheet);
  await t.eval(() => { UI.closeSheet && UI.closeSheet(); }); await t.page.keyboard.press('Escape').catch(() => {}); await t.wait(500);
  // a new copy is written: the old ones move into the shared key, all three
  await t.eval(() => { const x = document.querySelector('.sheet-back, .sheet .sheet-x'); if (x) x.click(); }); await t.wait(300);
  await imp(t, backupOf(clones('other_a', 1)), 'merge');
  let d = await dump(t);
  c = await copies(t);
  ok(![OWN + '.snapshot', OWN + '.snapshot.reset', OWN + '.snapshot.prev'].some(k => k in d) && c.length === 4, 'after the next copy the old keys are gone and there are four copies', c.map(x => x.key + ':' + x.n));
  ok(['only_in_b_0', 'only_in_c_0'].every(id => c.some(x => x.ids.split(',').includes(id))), 'what only the old copies held is still there');
  // an old build runs again and writes another copy, again without a date, into the old key
  await t.eval(([k, v]) => localStorage.setItem(k, v), [OWN + '.snapshot.reset', JSON.stringify({ reason: 'before reset', state: D })]);
  c = await copies(t);
  ok(c.length === 5 && c.some(x => x.n === 5) && new Set(c.map(x => x.key)).size === 5, 'a later copy from the old build under the same name is listed as a copy of its own', c.map(x => x.key + ':' + x.n));
  await imp(t, backupOf(clones('other_b', 1)), 'merge');
  c = await copies(t); d = await dump(t);
  ok(!((OWN + '.snapshot.reset') in d) && c.some(x => x.ids.split(',').includes('only_in_d_4')) && c.some(x => x.ids.split(',').includes('only_in_b_0')), 'and it is taken in with the next copy, beside the earlier one (nothing of either is lost)', c.map(x => x.key + ':' + x.n));
  const dKey = c.find(x => x.n === 5).key;
  ok(await t.eval((k) => Store.restoreSnapshot(k), dKey) === true && (await ids(t)).split(',').length === 5, 'it can be restored: 5 workouts');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
console.log('R7. two workouts in progress with sets ticked (one on screen, one in storage that this instance never read)');
{
  const t = await boot({ seed, file: FILE });
  await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await t.wait(700);
  await tick(t, 2);
  const stored = await t.eval(() => { Store.flushActive(); return { id: S.active.id, done: S.active.ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0) }; });
  // this instance now behaves like one that started without seeing storage, with another workout on screen
  const r = await t.eval(() => {
    const other = JSON.parse(JSON.stringify(S.active)); other.id = 'w_on_screen'; other.name = 'On screen';
    S.active = other; Store._unread = true; Store._lastJson = null;
    Store.flush();
    return { onScreen: S.active && S.active.id, copies: Store.getSnapshots().map(c => ({ key: c.key, reason: c.reason, draft: c.state.active && c.state.active.id, n: c.sessions })), toasts: [...document.querySelectorAll('.toast')].map(x => x.innerText) };
  });
  const kept = r.copies.find(c => /workout in progress found in storage/.test(c.reason));
  ok(r.onScreen === 'w_on_screen', 'the workout on screen stays', r.onScreen);
  ok(!!kept && kept.draft === stored.id && kept.n === 63, 'the stored one is not written over unseen: it is in a safety copy, with the whole log', r.copies);
  ok(r.toasts.some(x => /Another workout in progress was found/.test(x)), 'the owner is told where it is', r.toasts);
  // the one on screen is finished with (discarded here), then the kept one is brought back
  await t.eval(() => { S.active = null; Store.commit(); Store.flush(true); Store.flushActive(); }); await t.wait(300);
  const back = await t.eval((k) => { const ok = Store.restoreSnapshot(k); return { ok, id: S.active && S.active.id, done: S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0) : 0, n: S.sessions.length, storedId: (JSON.parse(localStorage.getItem(STORE_KEY + '.active') || 'null') || {}).id }; }, kept && kept.key);
  ok(back.ok === true && back.id === stored.id && back.done === stored.done && back.n === 63 && back.storedId === stored.id, 'restoring that copy brings the workout back in progress with its ticked sets, and stores it', back);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
done('test-copies-rules ' + FILE);
