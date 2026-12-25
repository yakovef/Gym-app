// qa-st5-02: the change 820b475..2c478c7, pieces 3 and 4 (the part about a "held" workout): Store.heldNow(),
// _draftHeld after the workout on screen ended, the 'storage' listener while held, _hold restoring the flag, and
// "Copy my log again" while a stored workout waits for its safety copy.
// Set-up as in qa-st4-02 (a real page load on empty storage, a workout with ticked sets on screen, then the phone's
// storage appears: the log and ANOTHER workout in progress, under a counted limit with no room for a safety copy).
//  K1  held -> Finish -> another tab goes on with the stored workout -> taken in here -> Finish here
//  K2  held -> Finish -> the NEXT workout started here -> the other tab changes, then finishes the stored one
//  K3  held, and a restore that is refused for lack of room; then a Replace that is refused after its safety copy fitted
//  K4  held -> Discard -> room -> (a) "Reset all data"  (b) a safety copy restored: where is the stored workout?
//  K6  (preview) held with a workout on screen -> "Copy my log again" without room, then with room
//  K7  (preview) held -> Discard -> "Copy my log again" refused for lack of room, then an ordinary save, then with room
//   node tools/qa-st5-02-held.mjs [--old] [--preview] [K1|K2|K3|K4|K6|K7]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const OLD = process.argv.includes('--old'), pv = process.argv.includes('--preview');
const FILE = pv ? (OLD ? '../next.html' : PREVIEW) : (OLD ? 'dist/wip15-live.html' : LIVE), OWN = pv ? 'gymlog.next' : 'gymlog.v2';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const LOG = seedOf('demo')['gymlog.v2'];
const N = JSON.parse(LOG).sessions.length;
console.log('build: ' + FILE + (OLD ? '   (BEFORE the change)' : ''));

// opts.copy: an older safety copy (the log without its last five workouts) is on the phone too
// opts.app: (preview) the app's log is on the phone (the same log with one routine renamed)
const arrange = (page, slack, opts) => page.evaluate(([OWN, LOG, slack, opts]) => {
  const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  let cap = null;
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  window.__cap = (n) => { cap = n == null ? null : total() + n; };
  window.__raw = (k, v) => orig.call(localStorage, k, v);
  const now = Date.now();
  const mk = (tag) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, start: now - 900000, date: D.today(), touched: now, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, k: 'n', done: true, at: now - 600000 }, { w: 0, r: 7, k: 'n', done: true, at: now - 300000 }] }] });
  window.__mk = mk;
  window.__all = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  window.__state = () => {
    const d = localStorage.getItem(OWN + '.active'), log = JSON.parse(localStorage.getItem(OWN) || 'null');
    const copies = Store.getSnapshots();
    let dj = null; try { dj = d ? JSON.parse(d) : null; } catch (e) {}
    return { onScreen: S.active ? S.active.id : null, storedDraft: dj ? dj.id : null, storedTicks: dj ? dj.ex[0].sets.filter(x => x.done).length : null, held: !!Store._draftHeld, heldNow: Store.heldNow ? Store.heldNow() : '(none)', quotaHit: Store.quotaHit, hadActive: Store._hadActive,
      banner: ((document.getElementById('sys-banner') || {}).innerText || '').replace(/\s+/g, ' ').trim(), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()),
      storedLog: log ? log.sessions.length : null, storedNames: log ? log.sessions.filter(x => /^In progress/.test(x.name)).map(x => x.name) : [], memLog: S.sessions.length, memNames: S.sessions.filter(x => /^In progress/.test(x.name)).map(x => x.name),
      copies: copies.map(c => c.reason + ' [' + c.sessions + (c.state && c.state.active ? ', holds ' + c.state.active.id : '') + ']'), copyHolds: copies.filter(c => c.state && c.state.active).map(c => c.state.active.id), route: Router.cur() && Router.cur().name };
  };
  const unread = !!Store._unread, wroteNothing = localStorage.getItem(OWN) === null;
  S.profile.onboarded = true; S.active = mk('screen');
  Router.tab('home'); Router.go('workout');
  orig.call(localStorage, OWN, LOG); orig.call(localStorage, OWN + '.active', JSON.stringify(mk('stored')));
  if (opts && opts.copy) { const st = JSON.parse(LOG); st.sessions = st.sessions.slice(0, -5); const c = Store._copiesRead(); c.gens.push(Store._genOf(c.pool, { at: now - 86400000, reason: 'before import', state: normalizeState(st) })); orig.call(localStorage, OWN + '.snapshots', JSON.stringify({ v: 1, pool: c.pool, gens: c.gens })); }
  if (opts && opts.app) { const st = JSON.parse(LOG); st.templates[0].name = 'Renamed in the app'; orig.call(localStorage, 'gymlog.v2', JSON.stringify(st)); }
  window.__cap(slack);
  Store._warnedAt = 0; document.querySelectorAll('.toast').forEach(x => x.remove());
  const r = Store.flushActive();
  return Object.assign({ unread, wroteNothing, r }, window.__state());
}, [OWN, LOG, slack, opts || null]);
const state = (page) => page.evaluate(() => window.__state());
const fresh = () => boot({ seed: {}, file: FILE, now: undefined, wait: 1500 });
const relaunch = async (page) => { await page.goto(await urlFor(FILE)); await page.waitForTimeout(1300); return page.evaluate((OWN) => ({ onScreen: S.active ? S.active.id : null, log: S.sessions.length, names: S.sessions.filter(x => /^In progress/.test(x.name)).map(x => x.name), banner: ((document.getElementById('sys-banner') || {}).innerText || '').trim(), storedDraft: localStorage.getItem(OWN + '.active') ? JSON.parse(localStorage.getItem(OWN + '.active')).id : null, route: Router.cur() && Router.cur().name, onboarded: S.profile.onboarded, copies: Store.getSnapshots().map(c => c.reason + ' [' + c.sessions + (c.state && c.state.active ? ', holds ' + c.state.active.id : '') + ']') }), OWN); };
const finish = async (t, p) => { await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); Act.run('wk:finish', document.body); }); await p.waitForTimeout(1500); if (await p.$('.dialog [data-dv="1"]')) { await t.confirm(true, p); await p.waitForTimeout(900); } };
const discard = async (t, p) => { await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); Workout.discard(); }); await t.confirm(true, p); await p.waitForTimeout(900); };
const FULL = /Storage is full/, ROOM = 6000;
const noErr = (t) => ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
const brief = (s) => JSON.stringify({ onScreen: s.onScreen, storedDraft: s.storedDraft, ticks: s.storedTicks, held: s.held, heldNow: s.heldNow, hadActive: s.hadActive, banner: s.banner, toasts: s.toasts, storedLog: s.storedLog, storedNames: s.storedNames, copies: s.copies });

if (want('K1') && !pv) {
  console.log('K1. held -> Finish -> another tab goes on with the stored workout -> this tab -> Finish here');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held && a.r === false && a.onScreen === 'w_screen' && a.storedDraft === 'w_stored', 'held', brief(a));
  await finish(t, p);
  await p.evaluate(() => { Router.tab('home'); });
  const b = await state(p);
  ok(b.onScreen === null && b.storedDraft === 'w_stored' && b.storedLog === N + 1 && !FULL.test(b.banner), 'Finish: the workout is in the stored log, the stored one untouched, no warning', brief(b));
  const q = await t.ctx.newPage(); await q.goto(await urlFor(FILE)); await q.waitForTimeout(1500);
  ok(await q.evaluate(() => S.active && S.active.id) === 'w_stored', 'tab 2 starts and shows the stored workout in progress');
  await p.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
  await q.evaluate(() => { S.active.ex[0].sets[1].done = false; S.active.touched = Date.now(); Store.flushActive(); });
  await p.waitForTimeout(700);
  const c = await state(p);
  const ticksHere = await p.evaluate(() => S.active ? S.active.ex[0].sets.filter(x => x.done).length : null);
  console.log('     tab 1 after tab 2 un-ticked a set: ' + brief(c) + '; ticked sets in memory here: ' + ticksHere);
  ok(c.onScreen === 'w_stored' && ticksHere === 1 && c.storedTicks === 1, 'tab 1 (no workout on screen) takes the stored workout in as tab 2 left it', { onScreen: c.onScreen, ticksHere });
  if (!OLD) ok(c.held === false && c.heldNow === false && c.hadActive === true && !FULL.test(c.banner), 'flags: nothing held any more, the draft key counts as this tab\'s too, no warning', brief(c));
  // a set ticked here is stored
  const saved = await p.evaluate(() => { S.active.ex[0].sets[1].done = true; S.active.touched = Date.now(); return Store.flushActive(); });
  const d = await state(p);
  ok(saved === true && d.storedTicks === 2, 'a tick made here now is stored', { saved, ticks: d.storedTicks, banner: d.banner });
  await p.evaluate(() => { Router.go('workout'); }); await p.waitForTimeout(300);
  await finish(t, p);
  const e = await state(p);
  console.log('     after Finish here: ' + brief(e));
  ok(e.onScreen === null && e.storedDraft === null && e.storedLog === N + 2 && e.storedNames.sort().join() === 'In progress screen,In progress stored', 'Finish here: both workouts are in the stored log, the draft key is gone', brief(e));
  await q.waitForTimeout(700);
  const q2 = await q.evaluate(() => ({ onScreen: S.active ? S.active.id : null, log: S.sessions.length }));
  ok(q2.onScreen === null && q2.log === N + 2, 'tab 2 follows: no workout in progress, both in its log', q2);
  const re = await relaunch(p);
  ok(re.onScreen === null && re.log === N + 2, 'a relaunch finds both', re);
  noErr(t); await t.close();
}

if (want('K2') && !pv) {
  console.log('K2. held -> Finish -> the next workout started here -> the other tab changes, then finishes the stored one');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held, 'held');
  await finish(t, p);
  await p.evaluate(() => { Router.tab('home'); document.querySelectorAll('.toast').forEach(x => x.remove()); S.active = window.__mk('next'); Router.go('workout'); return Store.flushActive(); });
  await p.waitForTimeout(400);
  const b = await state(p);
  console.log('     the next workout (2 ticked sets) on screen: ' + brief(b));
  ok(b.onScreen === 'w_next' && b.storedDraft === 'w_stored', 'the next workout is on screen, the stored one is not written over');
  ok(FULL.test(b.banner), 'and the warning says that it is not being saved', b.banner);
  const q = await t.ctx.newPage(); await q.goto(await urlFor(FILE)); await q.waitForTimeout(1500);
  await q.evaluate(() => { S.active.ex[0].sets[1].done = false; S.active.touched = Date.now(); Store.flushActive(); });
  await p.waitForTimeout(700);
  const c = await state(p);
  ok(c.onScreen === 'w_next' && c.storedDraft === 'w_stored' && c.storedTicks === 1, 'tab 2 changes the stored one: the workout on this screen stays', brief(c));
  if (!OLD) ok(c.held === true && FULL.test(c.banner), 'still held, the warning stays', brief(c));
  await q.evaluate(() => { S.active.ex[0].sets[1].done = true; S.active.touched = Date.now(); Store.flushActive(); Router.go('workout'); }); await q.waitForTimeout(400);
  await finish(t, q);
  const q1 = await q.evaluate((OWN) => ({ onScreen: S.active ? S.active.id : null, log: S.sessions.length, draft: localStorage.getItem(OWN + '.active') ? JSON.parse(localStorage.getItem(OWN + '.active')).id : null, dialog: !!document.querySelector('.dialog, .sheet') }), OWN);
  console.log('     tab 2 after its Finish: ' + JSON.stringify(q1));
  await p.waitForTimeout(1200);
  const d = await state(p);
  console.log('     tab 1 after tab 2 finished the stored one: ' + brief(d) + '; in memory: ' + JSON.stringify(d.memNames));
  ok(d.onScreen === 'w_next', 'the workout on this screen is still on this screen', brief(d));
  if (!OLD) ok(d.storedDraft === 'w_next' && d.held === false && d.hadActive === true, 'and it is stored now (nothing is in its way)', brief(d));
  if (!OLD) ok(!FULL.test(d.banner) || d.quotaHit, 'the warning is gone (or storage really is full)', { banner: d.banner, quotaHit: d.quotaHit });
  ok(d.memNames.sort().join() === 'In progress screen,In progress stored' && d.storedNames.sort().join() === 'In progress screen,In progress stored', 'both finished workouts are in the log, in memory and stored', { mem: d.memNames, stored: d.storedNames });
  const re = await relaunch(p);
  console.log('     relaunch: ' + JSON.stringify(re));
  if (!OLD) ok(re.onScreen === 'w_next' && re.log === N + 2, 'a relaunch finds the workout in progress and both finished ones', re);
  noErr(t); await t.close();
}

if (want('K3') && !pv) {
  console.log('K3. held, a workout on screen; a restore that is refused; then a Replace that is refused after its safety copy fitted');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, 1500, { copy: true });
  console.log('     ' + brief(a));
  ok(a.held && a.r === false && a.onScreen === 'w_screen' && a.storedDraft === 'w_stored' && a.copies.length === 1, 'held, one older safety copy on the phone', brief(a));
  const r1 = await p.evaluate(() => { const before = window.__all(), s0 = S, a0 = S.active; const c = Store.getSnapshots()[0]; const r = Store.restoreSnapshot(c.key); const after = window.__all(); const diff = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]); return { r, diff, sameS: S === s0, sameActive: S.active === a0, saveAgain: Store.flushActive() }; });
  const b = await state(p);
  console.log('     restore: ' + JSON.stringify(r1) + ' -> ' + brief(b));
  ok(r1.r === false && r1.diff.length === 0 && r1.sameS && r1.sameActive, 'the restore is refused and nothing changed: every key byte for byte, the same log and workout in memory', r1);
  if (!OLD) ok(b.held === true && b.heldNow === true && FULL.test(b.banner) && r1.saveAgain === false && b.storedDraft === 'w_stored', 'still held: the flag, the warning, and the stored workout untouched', brief(b));
  // room for one more safety copy appears, and the owner picks Replace with a backup that is far too large
  const r2 = await p.evaluate((LOG) => {
    const big = JSON.parse(LOG); const more = []; for (let n = 0; n < 4; n++) big.sessions.forEach(x => more.push(Object.assign({}, x, { id: x.id + '_x' + n }))); big.sessions = big.sessions.concat(more);
    const parsed = Store.parseImport(JSON.stringify(Object.assign({ app: 'gymlog', format: 2 }, big)));
    window.__cap(30000);
    const before = window.__all(), s0 = S, a0 = S.active, held0 = Store._draftHeld;
    let err = null, res = null; try { res = Store.applyImport(parsed, 'replace'); } catch (e) { err = String(e.message || e); }
    const after = window.__all(); const diff = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]);
    return { err, res, diff, sameS: S === s0, sameActive: S.active === a0, held0, held: Store._draftHeld, quotaHit: Store.quotaHit };
  }, LOG);
  const c = await state(p);
  console.log('     Replace: ' + JSON.stringify(r2).slice(0, 420) + ' -> ' + brief(c));
  ok(!!r2.err && /nothing was changed/i.test(r2.err), 'the Replace is refused with "nothing was changed"', r2.err);
  ok(r2.diff.length === 0 && r2.sameS && r2.sameActive, 'and nothing changed: every key byte for byte, the same log and workout in memory', { diff: r2.diff, sameS: r2.sameS });
  ok(c.storedDraft === 'w_stored' && c.onScreen === 'w_screen', 'the stored workout and the one on screen are both where they were');
  if (!OLD) ok(r2.held === true, 'the flag is what it was (true)', { held0: r2.held0, held: r2.held });
  const sv = await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); return Store.flushActive(); });
  const d = await state(p);
  console.log('     the next save (there is room for a copy now): ' + sv + ' -> ' + brief(d));
  ok(sv === true && d.storedDraft === 'w_screen' && d.copyHolds.includes('w_stored') && !FULL.test(d.banner), 'the stored one goes into a safety copy, the one on screen is stored, the warning goes', brief(d));
  noErr(t); await t.close();
}

if (want('K4') && !pv) {
  for (const what of ['reset', 'restore']) {
    console.log('K4/' + what + '. held -> Discard -> room appears -> ' + (what === 'reset' ? '"Reset all data"' : 'an older safety copy is restored') + ' -> relaunch');
    const t = await fresh(), p = t.page;
    const a = await arrange(p, 1500, { copy: true });
    ok(a.held, 'held');
    await discard(t, p);
    const b = await state(p);
    ok(b.onScreen === null && b.storedDraft === 'w_stored', 'Discard: nothing on screen, the stored workout untouched', brief(b));
    await p.evaluate(() => { window.__cap(null); document.querySelectorAll('.toast').forEach(x => x.remove()); });
    let r;
    if (what === 'reset') r = await p.evaluate(() => { const s = Store.snapshot('before reset'); if (s) Store.replace(defaultState()); return s; });       // what pf:reset does after its two confirms
    else r = await p.evaluate(() => { const c = Store.getSnapshots().find(x => x.reason === 'before import'); return Store.restoreSnapshot(c.key); });
    const c = await state(p);
    console.log('     ' + what + ': ' + r + ' -> ' + brief(c));
    const re = await relaunch(p);
    console.log('     relaunch: ' + JSON.stringify(re));
    const somewhere = c.storedDraft === 'w_stored' || c.copyHolds.includes('w_stored');
    ok(somewhere, 'the stored workout in progress (never seen by this tab, in no safety copy) is still on the phone', { storedDraft: c.storedDraft, copyHolds: c.copyHolds });
    console.log('     NOTE where it is after the relaunch: on screen ' + re.onScreen + ', the log has ' + re.log + ' workouts' + (what === 'reset' ? ' (the app was reset: "All data deleted")' : ' (the restored copy has ' + (N - 5) + ')') + '; safety copies that hold it: ' + re.copies.filter(x => /w_stored/.test(x)).length);
    noErr(t); await t.close();
  }
}

if (want('K8') && !pv) {
  console.log('K8. held -> Discard -> "Undo" on the toast -> room appears');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held, 'held');
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); Workout.discard(); });
  await t.confirm(true, p); await p.waitForTimeout(500);
  const b = await state(p);
  const undo = await p.evaluate(() => { const btn = Array.from(document.querySelectorAll('.toast button, .toast [data-act]')).find(x => /undo/i.test(x.innerText || '')); if (btn) btn.click(); return !!btn; });
  await p.waitForTimeout(700);
  const c = await state(p);
  console.log('     after Discard: ' + brief(b)); console.log('     after "Undo" (' + (undo ? 'tapped' : 'NOT FOUND') + '): ' + brief(c));
  ok(undo && c.onScreen === 'w_screen' && c.storedDraft === 'w_stored', 'the discarded workout is back on screen, the stored one untouched', brief(c));
  if (!OLD) ok(c.held === true && c.heldNow === true && FULL.test(c.banner), 'and the warning is on again: it is not being stored', brief(c));
  const sv = await p.evaluate(() => { window.__cap(null); document.querySelectorAll('.toast').forEach(x => x.remove()); return Store.flushActive(); });
  const d = await state(p);
  ok(sv === true && d.storedDraft === 'w_screen' && d.copyHolds.includes('w_stored') && !FULL.test(d.banner), 'room: the stored one goes into a safety copy, the one on screen is stored, the warning goes', brief(d));
  noErr(t); await t.close();
}

if (want('K6') && pv && !OLD) {
  console.log('K6. (preview) held with a workout on screen -> "Copy my log again" without room, then with room');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, 1500, { app: true });
  ok(a.held && a.onScreen === 'w_screen' && a.storedDraft === 'w_stored', 'held', brief(a));
  const r1 = await p.evaluate(() => { const before = window.__all(), s0 = S, a0 = S.active; const r = Store.recopyLive(); const after = window.__all(); const diff = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]); return { r, why: Store.recopyWhy, diff, sameS: S === s0, sameActive: S.active === a0 }; });
  const b = await state(p);
  console.log('     without room: ' + JSON.stringify(r1) + ' -> ' + brief(b));
  ok(r1.r === false && r1.why === 'nocopy' && r1.diff.length === 0 && r1.sameS && r1.sameActive, 'refused ("a safety copy could not be saved first"), nothing changed', r1);
  ok(b.held && b.heldNow === true && FULL.test(b.banner) && b.storedDraft === 'w_stored', 'still held, warning on, stored workout untouched', brief(b));
  const r2 = await p.evaluate(() => { window.__cap(null); document.querySelectorAll('.toast').forEach(x => x.remove()); const r = Store.recopyLive(); return { r, why: Store.recopyWhy, base: !!localStorage.getItem('gymlog.next.base'), t0: S.templates[0].name }; });
  await p.evaluate(() => { Router.tab('home'); }); await p.waitForTimeout(300);
  const c = await state(p);
  console.log('     with room: ' + JSON.stringify(r2) + ' -> ' + brief(c));
  ok(r2.r === true && r2.t0 === 'Renamed in the app' && r2.base, 'the copy goes through (the app\'s log is here, the record is written)', r2);
  ok(c.copyHolds.includes('w_stored') && c.copyHolds.includes('w_screen'), 'BOTH workouts in progress are in safety copies', c.copies);
  ok(c.onScreen === null && c.storedDraft === null && c.held === false && !FULL.test(c.banner), 'no workout in progress afterwards, nothing held, no warning', brief(c));
  const re = await relaunch(p);
  ok(re.onScreen === null && re.log === N && re.banner === '', 'a relaunch finds the fresh copy and no workout in progress', re);
  noErr(t); await t.close();
}

if (want('K7') && pv && !OLD) {
  console.log('K7. (preview) held -> Discard -> "Copy my log again" refused for lack of room -> an ordinary save -> with room');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, 1500, { app: true });
  ok(a.held, 'held');
  await discard(t, p);
  const b = await state(p);
  ok(b.onScreen === null && b.storedDraft === 'w_stored' && b.held === true && b.heldNow === false && !FULL.test(b.banner), 'Discard: nothing on screen, the stored one untouched, flag kept, no warning', brief(b));
  const r1 = await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); const before = window.__all(), s0 = S; const r = Store.recopyLive(); const after = window.__all(); const diff = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]); return { r, why: Store.recopyWhy, diff, sameS: S === s0 }; });
  await p.evaluate(() => { Router.tab('home'); }); await p.waitForTimeout(300);
  const c = await state(p);
  // the owner was on the Data screen for this and now goes back to the Forest
  await p.evaluate(() => { Router.go('data'); }); await p.waitForTimeout(400); await p.evaluate(() => { Router.tab('home'); }); await p.waitForTimeout(500);
  const home = await p.evaluate(() => ({ resume: !!document.querySelector('[data-act="hm:resume"], [data-act="app:resume"], .resume-bar') }));
  console.log('     refused: ' + JSON.stringify(r1) + ' -> ' + brief(c) + '; a "resume" control on screen: ' + home.resume);
  ok(r1.r === false && r1.diff.length === 0 && r1.sameS, 'refused, every key byte for byte, the same log object', r1);
  ok(c.storedDraft === 'w_stored' && (c.onScreen === null || c.onScreen === 'w_stored'), 'memory and storage agree about the workout in progress (none here, or the stored one taken in)', { onScreen: c.onScreen, storedDraft: c.storedDraft });
  console.log('     NOTE after the refusal ("Nothing was changed") this tab now has in memory: ' + c.onScreen + ' (flag held=' + c.held + ', hadActive=' + c.hadActive + ')');
  ok(c.onScreen === null || home.resume, 'and when it was taken in, the Forest shows it ("Continue")', home);
  // an ordinary save: a setting, and (when the stored workout was taken in) a tick on it
  const sv = await p.evaluate(() => { S.settings.restSec = S.settings.restSec === 75 ? 80 : 75; Store.commit(); const a = Store.flush(); let b = null; if (S.active) { S.active.ex[0].sets[1].done = false; S.active.touched = Date.now(); b = Store.flushActive(); } return { log: a, draft: b, stored: JSON.parse(localStorage.getItem(STORE_KEY)).settings.restSec === S.settings.restSec }; });
  const d = await state(p);
  ok(sv.log === true && sv.stored && (sv.draft === null || (sv.draft === true && d.storedTicks === 1)), 'the next ordinary save works (the log, and the workout in progress when there is one here)', { sv, ticks: d.storedTicks, banner: d.banner });
  const r2 = await p.evaluate(() => { window.__cap(null); const r = Store.recopyLive(); return { r, why: Store.recopyWhy }; });
  const e = await state(p);
  console.log('     with room: ' + JSON.stringify(r2) + ' -> ' + brief(e));
  ok(r2.r === true && e.copyHolds.includes('w_stored') && e.storedDraft === null && e.onScreen === null, 'the copy goes through and the safety copy "before copying again" holds the stored workout', brief(e));
  const ticksInCopy = await p.evaluate(() => { const c = Store.getSnapshots().find(x => x.state && x.state.active && x.state.active.id === 'w_stored'); return c ? c.state.active.ex[0].sets.filter(s => s.done).length : null; });
  ok(sv.draft === null || ticksInCopy === 1, 'as it last was (with the change made after the refusal)', { ticksInCopy });
  noErr(t); await t.close();
}
done('qa-st5-02-held' + (pv ? ' (preview)' : '') + (OLD ? ' (the builds before the change)' : ''));
