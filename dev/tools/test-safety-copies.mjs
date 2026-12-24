// Safety copies under attack. Chains of imports, resets and restores must never drop a workout out of reach,
// a full phone must refuse instead of losing data, and a workout in progress must survive all of it.
//   node tools/test-safety-copies.mjs            (preview build)
//   node tools/test-safety-copies.mjs --live     (live build)
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW;
const OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo');
/* every workout id that can still be reached: in the log or in any safety copy */
const reach = (t) => t.eval(() => { const ids = new Set(S.sessions.map(s => s.id)); Store.getSnapshots().forEach(x => x.state.sessions.forEach(s => ids.add(s.id))); return [...ids]; });
const imp = (t, text, mode) => t.eval(([text, mode]) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } }, [text, mode]);
const clones = (sample, prefix, n) => Array.from({ length: n }, (_, i) => ({ ...JSON.parse(sample), id: prefix + '_' + i, date: '2026-01-' + String(10 + i).padStart(2, '0') }));
const add = (t, list) => t.eval((list) => { list.forEach(x => S.sessions.push(x)); Store.commit(); Store.flush(); }, list);
const backupOf = (sessions) => JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions, templates: [] });

// --- A. a chain of imports: wrong Replace, then Merges, another Replace, more Merges
{
  const t = await boot({ seed, file: FILE });
  const backup = await t.eval(() => Backup.json());
  const sample = await t.eval(() => JSON.stringify(S.sessions[0]));
  await add(t, clones(sample, 'since_backup', 1));                 // logged since the last backup
  const wrong = backupOf(JSON.parse(backup).sessions.slice(0, 10));
  const start = await reach(t);
  ok(start.length === 64, 'A: 64 workouts to begin with', start.length);
  const steps = [[wrong, 'replace'], [backup, 'merge'], [backupOf(clones(sample, 'other_a', 2)), 'merge'], [backupOf(clones(sample, 'other_b', 2)), 'merge'], [wrong, 'replace'], [backupOf(clones(sample, 'other_c', 1)), 'merge'], [backup, 'merge']];
  let lost = [];
  for (const [text, mode] of steps) {
    const before = await reach(t);
    const r = await imp(t, text, mode);
    if (r && r.err) lost.push('error: ' + r.err);
    const after = new Set(await reach(t));
    const gone = before.filter(id => !after.has(id));
    if (gone.length) lost.push(mode + ' lost ' + gone.join(','));
  }
  ok(lost.length === 0, 'A: after seven imports in a row (two of them mistaken Replaces) no workout is out of reach', lost);
  const copies = await t.eval(() => Store.getSnapshots().map(x => ({ key: x.key.replace(/^gymlog\.[a-z0-9]+\./, ''), reason: x.reason, n: x.sessions, older: x.older, hasNewest: x.state.sessions.some(s => s.id === 'since_backup_0') })));
  // the newest five copies are always kept (each of the last imports can be undone by itself); older ones only while they hold something no other copy has
  ok(copies.length >= 5 && copies.length <= 7 && copies.some(c => c.hasNewest), 'A: every one of the last five imports can still be undone, and a copy still holds the workout logged since the last backup', copies.map(c => c.reason + ':' + c.n + (c.hasNewest ? '*' : '')));
  ok(!copies[0].older && copies.slice(1).every(c => c.older), 'A: only the first one in the list is "the last"', copies.map(c => c.older));
  // the Data screen says how many copies there are, and the chooser names them
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  const row = await t.eval(() => { const b = document.querySelector('[data-act="pf:restoreSnap"]'); return b ? b.innerText.replace(/\n+/g, ' | ') : null; });
  ok(row && /copies kept/.test(row), 'A: the Data screen shows that more than one safety copy is kept', row);
  await t.eval(() => { Act.run('pf:restoreSnap', document.body); }); await t.wait(700);
  const labels = await t.eval(() => [...document.querySelectorAll('.sheet .choice')].map(x => x.innerText.replace(/\n+/g, ' | ')));
  ok(labels.length === copies.length && labels.some(l => /^Earlier: /.test(l)), 'A: the chooser lists every copy, the kept older ones marked "Earlier"', labels);
  // restore the copy that holds the newest workout, through the UI
  const idx = await t.eval(() => Store.getSnapshots().findIndex(x => x.state.sessions.some(s => s.id === 'since_backup_0')));
  const nBefore = await t.eval(() => S.sessions.length);
  const beforeIds = await reach(t);
  await t.eval((i) => document.querySelectorAll('.sheet .choice')[i].click(), idx); await t.wait(700);
  const dlg = await t.dialogText();
  ok(/saved as a safety copy first/i.test(dlg || ''), 'A: the restore question says that how things are now is kept', dlg);
  await t.confirm(true); await t.wait(900);
  const st = await t.eval(() => ({ has: S.sessions.some(s => s.id === 'since_backup_0'), n: S.sessions.length, copies: Store.getSnapshots().map(x => ({ reason: x.reason, n: x.sessions })) }));
  ok(st.has, 'A: restoring that copy brings the workout back', st);
  ok(st.copies.some(c => /restoring/.test(c.reason) && c.n === nBefore), 'A: the log as it was just before the restore is itself kept as a safety copy', st.copies);
  const after = new Set(await reach(t));
  ok(beforeIds.every(id => after.has(id)), 'A: the restore dropped nothing either', beforeIds.filter(id => !after.has(id)));
  await t.page.reload(); await t.wait(1200);
  ok(await t.eval(() => S.sessions.some(s => s.id === 'since_backup_0')) && (await reach(t)).length === after.size, 'A: all of it survives a relaunch');
  ok(t.errors.length === 0, 'A: no errors', t.errors.slice(0, 3));
  await t.close();
}

// --- B. reset after reset, with workouts logged in between
{
  const t = await boot({ seed, file: FILE });
  const sample = await t.eval(() => JSON.stringify(S.sessions[0]));
  const reset = () => t.eval(() => { if (!Store.snapshot('before reset')) return false; const st = defaultState(); st.profile.onboarded = true; Store.replace(st); return true; });
  const all = new Set(await reach(t));
  let okAll = true;
  for (const [tag, n] of [['r1', 3], ['r2', 2], ['r3', 1], ['r4', 4]]) {
    okAll = (await reset()) && okAll;
    const list = clones(sample, tag, n); list.forEach(x => all.add(x.id));
    await add(t, list);
  }
  okAll = (await reset()) && okAll;
  const now = new Set(await reach(t));
  ok(okAll && [...all].every(id => now.has(id)), 'B: five resets with workouts logged in between: all ' + all.size + ' workouts are still in a safety copy', [...all].filter(id => !now.has(id)));
  const copies = await t.eval(() => Store.getSnapshots().map(x => ({ reason: x.reason, n: x.sessions, older: x.older })));
  ok(copies.length === 5 && copies.map(c => c.n).sort((a, b) => a - b).join() === '1,2,3,4,63' && await t.eval(() => S.sessions.length) === 0, 'B: every reset has its own copy, each exactly as the log was then (63, 3, 2, 1 and 4 workouts)', copies);
  // put the fullest one back: the log as it was before the first reset, nothing mixed in
  const res = await t.eval(() => { const c = Store.getSnapshots().slice().sort((a, b) => b.sessions - a.sessions)[0]; const r = Store.restoreSnapshot(c.key); return { r, n: S.sessions.length, mixed: S.sessions.some(s => /^r[1-4]_/.test(s.id)) }; });
  ok(res.r && res.n === 63 && !res.mixed, 'B: restoring the first copy brings back the original log exactly', res);
  const end = new Set(await reach(t));
  ok([...all].every(id => end.has(id)), 'B: still nothing out of reach after that restore');
  ok(t.errors.length === 0, 'B: no errors', t.errors.slice(0, 3));
  await t.close();
}

// a phone with no room left: from now on storage cannot grow by more than `slack` characters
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
const copiesText = (t) => t.eval(() => JSON.stringify(Store._snapKeys().map(k => localStorage.getItem(k))));

// --- C. the phone is full: nothing is replaced without a copy, and a refused restore leaves everything as it was
{
  const t = await boot({ seed, file: FILE });
  const backup = await t.eval(() => Backup.json());
  const sample = await t.eval(() => JSON.stringify(S.sessions[0]));
  await add(t, clones(sample, 'since_backup', 1));
  await imp(t, backupOf(JSON.parse(backup).sessions.slice(0, 10)), 'replace');     // copy A (64 workouts) is the only place that holds 54 of them
  await t.wait(400);
  const keyA = await t.eval(() => Store.getSnapshots().find(x => x.state.sessions.some(s => s.id === 'since_backup_0')).key);
  await fullPhone(t, 0);
  const before = await copiesText(t), logBefore = await t.eval((own) => localStorage.getItem(own), OWN);
  const r1 = await imp(t, backup, 'merge');
  ok(r1 && !r1.err && await t.eval(() => S.sessions.length) === 63, 'C: a Merge still goes through (it deletes nothing)', r1);
  ok(await copiesText(t) === before, 'C: the safety copies are untouched when a new one cannot be stored');
  const n = await t.eval(() => S.sessions.length);
  const r2 = await imp(t, backupOf(JSON.parse(backup).sessions.slice(0, 5)), 'replace');
  ok(r2 && /safety copy/i.test(r2.err || '') && await t.eval(() => S.sessions.length) === n, 'C: a Replace is refused and changes nothing', r2);
  ok(await copiesText(t) === before, 'C: the safety copies are still intact after the refused Replace');
  // putting copy A back: there is no room for the log as it is now AND the bigger log, so it is refused, cleanly
  const r3 = await t.eval((k) => { const r = Store.restoreSnapshot(k); return { r, n: S.sessions.length, has: S.sessions.some(s => s.id === 'since_backup_0') }; }, keyA);
  ok(r3.r === false && r3.n === n && !r3.has, 'C: with no room at all a restore is refused and the log on screen stays as it was', r3);
  ok(await copiesText(t) === before && await t.eval((own) => localStorage.getItem(own), OWN) === logBefore, 'C: and nothing in storage changed: the copy is still there, the stored log is the same');
  // room again (the owner deleted something else): now it works
  await t.eval(() => window.__room());
  const r4 = await t.eval((k) => { const r = Store.restoreSnapshot(k); return { r, n: S.sessions.length, has: S.sessions.some(s => s.id === 'since_backup_0'), copies: Store.getSnapshots().map(x => ({ reason: x.reason, n: x.sessions })) }; }, keyA);
  ok(r4.r && r4.has && r4.n === 64, 'C: once there is room the copy is restored (64 workouts)', r4);
  ok(r4.copies.some(c => /restoring/.test(c.reason) && c.n === n), 'C: and the log as it was just before is kept as a copy', r4.copies);
  await t.page.reload(); await t.wait(1200);
  ok(await t.eval(() => S.sessions.length) === 64, 'C: all of it survives a relaunch');
  ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'C: no errors', t.errors.slice(0, 3));
  await t.close();
}

// --- C2. the phone is full, but the copy and the log are the same size: the copy can be put back in place
{
  const t = await boot({ seed, file: FILE });
  const backup = await t.eval(() => Backup.json());
  await t.eval(() => { S.sessions[40].notes = 'AS IT WAS'; Store.commit(); Store.flush(); });
  const edited = JSON.parse(backup); edited.sessions[40].notes = 'FROM FILE';                 // the same log with one note changed
  await imp(t, JSON.stringify(edited), 'replace'); await t.wait(400);
  ok(await t.eval(() => S.sessions[40].notes) === 'FROM FILE' && await t.eval(() => Store.getSnapshots().length) === 1, 'C2: setup: one copy (the log before the import), the log now has the note from the file');
  await fullPhone(t, 400);
  const r = await t.eval(() => { const r = Store.restoreSnapshot(); return { r, note: S.sessions[40].notes, n: S.sessions.length, copies: Store.getSnapshots().map(x => ({ reason: x.reason, n: x.sessions, note: x.state.sessions[40].notes })) }; });
  ok(r.r && r.note === 'AS IT WAS' && r.n === 63, 'C2: the copy is put back although the phone is full', r);
  ok(r.copies.length === 1 && /restoring/.test(r.copies[0].reason) && r.copies[0].note === 'FROM FILE', 'C2: its place is taken by the log as it was just before (so this, too, can be undone)', r.copies);
  await t.page.reload(); await t.wait(1200);
  ok(await t.eval(() => S.sessions[40].notes) === 'AS IT WAS', 'C2: the restored log is what is stored');
  await t.close();
}

// --- D. a workout in progress survives a Replace and a restore
{
  const t = await boot({ seed, file: FILE });
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await tick(t, 1);
  const stale = await t.eval(() => Backup.json());                      // a backup that carries the workout with 1 set done
  await tick(t, 2);
  const doneSets = () => t.eval(() => S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) : -1);
  ok(JSON.parse(stale).active && await doneSets() === 3, 'D: setup: the backup holds the workout at 1 set, the phone has it at 3', await doneSets());
  await imp(t, stale, 'replace');
  ok(await doneSets() === 3, 'D: after Replace the workout in progress is the one on the phone (3 sets), not the older one from the backup', await doneSets());
  await tick(t, 1);
  const r = await t.eval(() => Store.restoreSnapshot());
  ok(r && await doneSets() === 4, 'D: after restoring a safety copy the workout in progress is still the current one (4 sets)', await doneSets());
  await t.page.reload(); await t.wait(1200);
  ok(await doneSets() === 4, 'D: and it is still there after a relaunch', await doneSets());
  await t.close();
}

// --- E. a damaged log is kept aside once, not once per launch
{
  const t = await boot({ seed: { ...seed, [OWN]: seed['gymlog.v2'].slice(0, 4000) }, file: FILE });
  const keys1 = await t.eval((own) => Object.keys(localStorage).filter(k => k.indexOf(own + '.unreadable.') === 0), OWN);
  ok(keys1.length === 1, 'E: the damaged log is kept aside', keys1);
  // pretend that copy was made at an earlier launch (the test clock is frozen), then launch twice more
  await t.eval(([own, k]) => { const v = localStorage.getItem(k); localStorage.removeItem(k); localStorage.setItem(own + '.unreadable.111', v); }, [OWN, keys1[0]]);
  await t.page.reload(); await t.wait(1200); await t.page.reload(); await t.wait(1200);
  const keys2 = await t.eval((own) => Object.keys(localStorage).filter(k => k.indexOf(own + '.unreadable.') === 0), OWN);
  ok(keys2.length === 1 && await t.eval((own) => localStorage.getItem(own), OWN) === seed['gymlog.v2'].slice(0, 4000), 'E: two more launches store no second copy, and the damaged log itself is untouched', keys2);
  await t.close();
}

// --- G. the phone hands over nothing at launch (storage reads come back empty for a moment): nothing may be written over the log
{
  const t = await boot({ seed, file: FILE });
  await t.wait(300);
  const stored = await t.eval((own) => localStorage.getItem(own), OWN);
  const n = await t.eval(() => S.sessions.length);
  ok(stored && n === 63, 'G: setup: 63 workouts stored', n);
  // from the next load on, every localStorage read returns null until the test says otherwise
  await t.page.addInitScript(() => {
    const orig = Storage.prototype.getItem;
    window.__raw = (k) => orig.call(localStorage, k);
    if (!sessionStorage.getItem('__glitch')) return;
    let blind = true;
    Storage.prototype.getItem = function (k) { return (blind && this === localStorage && k !== '__seeded') ? null : orig.call(this, k); };
    window.__sighted = () => { blind = false; };
  });
  await t.eval(() => sessionStorage.setItem('__glitch', '1'));
  await t.page.reload(); await t.wait(1500);
  // the app goes to the background and comes back, and the debounced saves have had their time
  await t.eval(() => { Store.flush(); if (S.active) Store.flushActive(); window.dispatchEvent(new Event('pagehide')); }); await t.wait(600);
  const a = await t.eval((own) => { Store.flush(); return { route: Router.cur().name, n: S.sessions.length, same: window.__raw(own) }; }, OWN);
  ok(a.n === 0 && a.route === 'onboarding', 'G: the app comes up empty, on the first screen (the read failed)', { route: a.route, n: a.n });
  ok(a.same === stored, 'G: and it wrote NOTHING over the stored log: it is byte-identical');
  // the owner closes the app and opens it again: everything is where it was
  await t.eval(() => sessionStorage.removeItem('__glitch'));
  await t.page.reload(); await t.wait(1200);
  ok(await t.eval(() => S.sessions.length) === 63 && await t.eval(() => Router.cur().name) === 'home', 'G: after closing and opening again all 63 workouts are there');
  // again, but this time storage comes back while the app is open and the owner starts to fill in the first screen
  await t.eval(() => sessionStorage.setItem('__glitch', '1'));
  await t.page.reload(); await t.wait(1200);
  await t.eval(() => { window.__sighted(); S.profile.name = 'Typed on the first screen'; Store.commit(); Store.flush(); }); await t.wait(900);
  const b = await t.eval((own) => ({ n: S.sessions.length, route: Router.cur().name, stored: JSON.parse(window.__raw(own)).sessions.length, toast: [...document.querySelectorAll('.toast')].map(x => x.innerText) }), OWN);
  ok(b.n === 63 && b.stored === 63, 'G: storage came back before the first save: the stored log is taken in, not written over', b);
  ok(b.route === 'home' && /found/i.test(b.toast.join(' ')), 'G: the app leaves the first screen and says the log was found', b);
  ok(t.errors.length === 0, 'G: no errors', t.errors.slice(0, 3));
  await t.close();
}

// --- H. a phone that is getting full: the safety copies can be given up, the log stays
{
  const t = await boot({ seed, file: FILE });
  const backup = await t.eval(() => Backup.json());
  await imp(t, backupOf(JSON.parse(backup).sessions.slice(0, 10)), 'replace');     // one copy with 63 workouts, 53 of them not in the log
  await t.eval(() => { Router.go('data'); }); await t.wait(600);
  ok(!(await t.page.$('[data-act="pf:dropSnaps"]')), 'H: with room to spare, deleting safety copies is not offered');
  await t.eval(() => localStorage.setItem('zz.filler', 'x'.repeat(1900000)));       // about 3.8 MB of the 5 MB a phone gives
  await t.eval(() => Router.refresh()); await t.wait(600);
  const row = await t.eval(() => { const b = document.querySelector('[data-act="pf:dropSnaps"]'); return b ? b.innerText.replace(/\n+/g, ' | ') : null; });
  ok(row && /Frees/.test(row), 'H: when storage is getting full, the Data screen offers to delete the safety copies', row);
  await t.eval(() => { Act.run('pf:dropSnaps', document.body); }); await t.wait(500);
  const dlg = await t.dialogText();
  ok(/53 workouts that are not in your log/.test(dlg || ''), 'H: the question says how many workouts only the copies hold', dlg);
  await t.confirm(false); await t.wait(400);
  ok(await t.eval(() => Store.getSnapshots().length) === 1, 'H: Cancel keeps them');
  await t.eval(() => { Act.run('pf:dropSnaps', document.body); }); await t.confirm(true); await t.wait(600);
  ok(await t.eval(() => Store.getSnapshots().length) === 0 && await t.eval(() => S.sessions.length) === 10, 'H: Delete removes the copies and leaves the log alone');
  ok(t.errors.length === 0, 'H: no errors', t.errors.slice(0, 3));
  await t.close();
}

// --- F. preview only: the first screen says when the real log could not be copied
if (!live) {
  for (const [name, patch, want] of [['no log in this browser', { 'gymlog.v2': undefined }, /was not found in this browser/], ['a cut-off log', { 'gymlog.v2': seed['gymlog.v2'].slice(0, 3000) }, /could not be read from here/]]) {
    const s = { ...seed, ...patch }; if (patch['gymlog.v2'] === undefined) delete s['gymlog.v2'];
    const t = await boot({ seed: s, file: FILE, width: 360, height: 640 });
    const a = await t.eval(() => ({ route: Router.cur().name, note: (document.querySelector('.pf-ob-note') || {}).innerText || '', restore: !!document.querySelector('[data-act="pf:obRestore"]'),
      fits: (() => { const b = document.querySelector('[data-act="pf:obRestore"]'); if (!b) return false; b.scrollIntoView({ block: 'end' }); const r = b.getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; })() }));
    ok(a.route === 'onboarding' && want.test(a.note) && /Restore a backup/.test(a.note), 'F: ' + name + ': the first screen says so and points to Restore a backup', a);
    ok(a.restore && a.fits, 'F: ' + name + ': the Restore button can be reached on a small phone (360 x 640)', a);
    await t.page.screenshot({ path: `shots/qa-lead/first-screen-${name.replace(/[^a-z]+/g, '-')}.png` });
    ok(t.errors.length === 0, 'F: ' + name + ': no errors', t.errors.slice(0, 3));
    await t.close();
  }
  // first-version data only: copied without leaving a key outside the preview's own
  const legacy = seedOf('legacy');
  const t = await boot({ seed: legacy, file: FILE });
  await t.wait(900);
  const keysNow = await t.eval(() => Object.keys(localStorage));
  const outside = keysNow.filter(k => !(k in legacy) && k.indexOf('gymlog.next') !== 0 && k !== '__seeded');
  const a = await t.eval(() => ({ n: S.sessions.length, route: Router.cur().name, toast: [...document.querySelectorAll('.toast')].map(x => x.innerText) }));
  ok(a.n > 0 && a.route === 'home' && outside.length === 0, 'F: first-version data only: the preview opens on it and writes no key outside its own', { a, outside });
  ok(Object.keys(legacy).every(k => k === '__seeded' || legacy[k] === undefined || keysNow.includes(k)) && await t.eval((l) => Object.keys(l).filter(k => k !== '__seeded').every(k => localStorage.getItem(k) === l[k]), legacy), 'F: the first-version keys are unchanged');
  await t.eval(() => Router.go('data')); await t.wait(700);
  const panel = await t.eval(() => (document.querySelector('#pf-preview') || {}).innerText || '');
  ok(/first Gym Log/.test(panel) && !/do not move to the app/.test(panel), 'F: the preview panel says where its copy came from', panel.replace(/\n+/g, ' | '));
  await t.close();
}
done('test-safety-copies ' + FILE);
