// qa-st4-02: two workouts in progress and no room for a safety copy (Store._keepStoredDraft 'held', Store._draftHeld,
// the branch in Store.flushActive, the warning in App._sysBanner, the toasts in Store._foundLog).
// The instance under test started on storage that read as empty (a real page load on empty storage); a workout with
// ticked sets is on screen; then the phone's storage is there: the log and ANOTHER workout in progress with ticked
// sets, and a counted limit that has no room for a safety copy of the log.
//  H0  what "held" looks like; what a relaunch finds
//  H1  the workout on screen is FINISHED while held (through the app's own Finish): is it stored? does the warning go?
//      then a new workout is started; then room appears
//  H2  the workout on screen is DISCARDED while held
//  H3  room appears while the workout is still on screen
//  H4  another tab of the app (it read the stored workout at its launch) discards the stored one
//  H5  an instance that DID read storage at launch, another workout started there on a full phone: never "held"
//   node tools/qa-st4-02-held-draft.mjs [--preview] [H0|H1|H2|H3|H4|H5]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const pv = process.argv.includes('--preview');
const FILE = pv ? PREVIEW : LIVE, OWN = pv ? 'gymlog.next' : 'gymlog.v2';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const LOG = seedOf('demo')['gymlog.v2'];
const N = JSON.parse(LOG).sessions.length;

// in the page: a counted limit, and the state "nothing was read at launch, a workout with ticked sets is on screen"
const arrange = (page, slack) => page.evaluate(([OWN, LOG, slack]) => {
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
  const now = Date.now();
  const mk = (tag) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, start: now - 900000, date: D.today(), touched: now, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, k: 'n', done: true, at: now - 600000 }, { w: 0, r: 7, k: 'n', done: true, at: now - 300000 }] }] });
  window.__mk = mk;
  window.__state = () => {
    const d = localStorage.getItem(OWN + '.active'), log = JSON.parse(localStorage.getItem(OWN) || 'null');
    const copies = Store.getSnapshots();
    return { onScreen: S.active ? S.active.id : null, storedDraft: d ? JSON.parse(d).id : null, held: !!Store._draftHeld, quotaHit: Store.quotaHit, hadActive: Store._hadActive,
      banner: ((document.getElementById('sys-banner') || {}).innerText || '').replace(/\s+/g, ' ').trim(), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()),
      storedLog: log ? log.sessions.length : null, storedNames: log ? log.sessions.filter(x => /^In progress/.test(x.name)).map(x => x.name) : [], memLog: S.sessions.length,
      copyHolds: copies.filter(c => c.state && c.state.active).map(c => c.state.active.id), route: Router.cur() && Router.cur().name };
  };
  const unread = !!Store._unread, wroteNothing = localStorage.getItem(OWN) === null;
  S.profile.onboarded = true; S.active = mk('screen');                 // setup answered and a workout with two ticked sets: in memory only so far
  Router.tab('home'); Router.go('workout');
  orig.call(localStorage, OWN, LOG); orig.call(localStorage, OWN + '.active', JSON.stringify(mk('stored')));       // the phone's storage is there now
  window.__cap(slack);
  Store._warnedAt = 0; document.querySelectorAll('.toast').forEach(x => x.remove());
  const r = Store.flushActive();                                       // the save that was due
  return Object.assign({ unread, wroteNothing, r }, window.__state());
}, [OWN, LOG, slack]);
const state = (page) => page.evaluate(() => window.__state());
const fresh = async () => { const t = await boot({ seed: {}, file: FILE, now: undefined, wait: 1500 }); return t; };
const relaunch = async (page) => { await page.goto(await urlFor(FILE)); await page.waitForTimeout(1300); return page.evaluate((OWN) => ({ onScreen: S.active ? S.active.id : null, log: S.sessions.length, names: S.sessions.filter(x => /^In progress/.test(x.name)).map(x => x.name), banner: ((document.getElementById('sys-banner') || {}).innerText || '').trim(), storedDraft: localStorage.getItem(OWN + '.active') ? JSON.parse(localStorage.getItem(OWN + '.active')).id : null }), OWN); };
const HELD = /no room to keep both/, FULL = /Storage is full/;
const ROOM = 6000;          // room for a finished workout in the log; a safety copy of the log needs about ten times that

if (want('H0')) {
  console.log('H0. held: what the owner sees, what is stored, what a relaunch finds');
  const t = await fresh();
  const a = await arrange(t.page, ROOM);
  console.log('     ' + JSON.stringify(a));
  ok(a.unread && a.wroteNothing, 'the instance started on storage that read as empty and had written nothing');
  ok(a.r === false && a.held && a.onScreen === 'w_screen' && a.storedDraft === 'w_stored' && a.memLog === N, 'the stored workout is not written over, the one on screen stays on screen, the log (' + N + ' workouts) is taken in', a);
  ok(a.toasts.some(x => HELD.test(x)) && FULL.test(a.banner), 'a toast says why, the warning at the top says that new data is not being saved', { toasts: a.toasts, banner: a.banner });
  await t.page.evaluate(() => { for (let i = 0; i < 3; i++) Store.flushActive(); window.dispatchEvent(new Event('pagehide')); });
  const b = await state(t.page);
  ok(b.storedDraft === 'w_stored' && b.copyHolds.length === 0 && b.held, 'further saves and leaving the page change nothing in storage');
  const re = await relaunch(t.page);
  console.log('     relaunch: ' + JSON.stringify(re));
  ok(re.onScreen === 'w_stored' && re.log === N && re.banner === '', 'a relaunch finds the stored workout and the log; the workout that was on screen is gone, as the app said it would be', re);
  ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
  await t.close();
}

if (want('H1')) {
  console.log('H1. the workout on screen is finished while held (Finish on the workout screen)');
  const t = await fresh(); const p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held && a.r === false, 'held', a);
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); Act.run('wk:finish', document.body); });
  await p.waitForTimeout(1500);
  if (await p.$('.dialog [data-dv="1"]')) { console.log('     a dialog: ' + (await t.dialogText() || '').replace(/\s+/g, ' ').trim()); await t.confirm(true); await p.waitForTimeout(900); }
  const b = await state(p);
  console.log('     after Finish: ' + JSON.stringify(b));
  ok(b.onScreen === null && b.storedLog === N + 1 && b.storedNames.join() === 'In progress screen', 'the finished workout is in the stored log', b);
  ok(b.storedDraft === 'w_stored', 'the stored workout in progress that was never read is still where it was');
  await p.evaluate(() => { Router.tab('home'); try { App.updateChrome(); } catch (e) {} }); await p.waitForTimeout(700);
  const c = await state(p);
  console.log('     back on the Forest: warning at the top ' + JSON.stringify(c.banner) + '; _draftHeld ' + c.held + '; quotaHit ' + c.quotaHit);
  const saves = await p.evaluate(() => { S.settings.restSec = S.settings.restSec === 75 ? 80 : 75; Store.commit(); const ok = Store.flush(); return { ok, stored: JSON.parse(localStorage.getItem(STORE_KEY)).settings.restSec === S.settings.restSec }; });
  ok(saves.ok && saves.stored, 'a change made now (a setting) IS stored', saves);
  ok(!FULL.test(c.banner), 'with nothing left unsaved the warning "Storage is full — new data isn\'t being saved" is gone', c.banner);
  // since the fix: the warning follows Store.heldNow() (a workout ON SCREEN that is not being stored). The internal flag
  // stays set on purpose: it is what keeps the NEXT workout from being written over the stored one (checked below).
  const hn = await p.evaluate(() => Store.heldNow());
  ok(hn === false, 'nothing is held back any more once no workout is on screen (Store.heldNow())', { heldNow: hn, flag: c.held });
  // the owner starts the next workout in the same session (still no room for a copy)
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); S.active = window.__mk('next'); S.active.ex[0].sets.forEach(s => { s.done = false; delete s.at; }); Router.go('workout'); return Store.flushActive(); });
  await p.waitForTimeout(400);
  const d = await state(p);
  console.log('     the next workout started (nothing ticked yet), still no room: ' + JSON.stringify({ onScreen: d.onScreen, storedDraft: d.storedDraft, held: d.held, banner: d.banner, toasts: d.toasts }));
  ok(d.storedDraft === 'w_stored', 'the stored one is still not written over');
  ok(d.onScreen === 'w_stored' || FULL.test(d.banner), 'the app either shows the stored workout now (the one on screen has nothing ticked) or warns that the new one is not being saved', { onScreen: d.onScreen, banner: d.banner, toasts: d.toasts });
  await p.evaluate(() => { window.__cap(null); document.querySelectorAll('.toast').forEach(x => x.remove()); return Store.flushActive(); });
  const e = await state(p);
  console.log('     room appears: ' + JSON.stringify({ onScreen: e.onScreen, storedDraft: e.storedDraft, held: e.held, banner: e.banner, toasts: e.toasts, copyHolds: e.copyHolds }));
  ok(e.held === false && !FULL.test(e.banner) && (e.copyHolds.includes('w_stored') || e.onScreen === 'w_stored'), 'with room: the stored one is in a safety copy (or on screen), saving goes on, the warning is gone', e);
  const re = await relaunch(p);
  console.log('     relaunch: ' + JSON.stringify(re));
  ok(re.log === N + 1 && re.names.join() === 'In progress screen', 'a relaunch finds the finished workout in the log', re);
  ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
  await t.close();
}

if (want('H2')) {
  console.log('H2. the workout on screen is discarded while held');
  const t = await fresh(); const p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held, 'held');
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); Workout.discard(); });
  await t.confirm(true); await p.waitForTimeout(900);
  const b = await state(p);
  console.log('     after Discard: ' + JSON.stringify(b));
  ok(b.onScreen === null && b.storedDraft === 'w_stored' && b.storedLog === N, 'the stored workout in progress and the log are untouched', b);
  ok(!FULL.test(b.banner) && (await p.evaluate(() => Store.heldNow())) === false, 'nothing is unsaved any more: the warning is gone and nothing is held back (Store.heldNow())', { banner: b.banner, flag: b.held });
  const re = await relaunch(p);
  ok(re.onScreen === 'w_stored' && re.log === N, 'a relaunch finds the stored workout in progress', re);
  await t.close();
}

if (want('H3')) {
  console.log('H3. room appears while the workout is still on screen');
  const t = await fresh(); const p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held, 'held');
  const r = await p.evaluate(() => { window.__cap(null); document.querySelectorAll('.toast').forEach(x => x.remove()); return Store.flushActive(); });
  const b = await state(p);
  console.log('     ' + JSON.stringify(b));
  ok(r === true && b.storedDraft === 'w_screen' && b.copyHolds.includes('w_stored') && !b.held && !FULL.test(b.banner) && b.toasts.some(x => /kept as a safety copy/.test(x)), 'the stored one goes into a safety copy, the one on screen is stored, the warning goes, a toast says so', b);
  // finish it, then bring the other one back from the copy
  await p.evaluate(() => { Act.run('wk:finish', document.body); }); await p.waitForTimeout(1500);
  const back = await p.evaluate(() => { const c = Store.getSnapshots().find(x => x.state && x.state.active && x.state.active.id === 'w_stored'); return c ? Store.restoreSnapshot(c.key) : null; });
  const c = await state(p);
  ok(back === true && c.onScreen === 'w_stored' && c.storedDraft === 'w_stored', 'once the one on screen is finished, restoring that copy brings the other workout in progress back (memory and storage)', c);
  const re = await relaunch(p);
  ok(re.onScreen === 'w_stored', 'and a relaunch finds it', re);
  ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
  await t.close();
}

if (want('H4')) {
  console.log('H4. held, and another tab of the app (which read the stored workout at its launch) discards the stored one');
  const t = await fresh(); const p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held && a.onScreen === 'w_screen', 'tab 1: held, its workout (2 ticked sets) on screen, never stored');
  const q = await t.ctx.newPage(); await q.goto(await urlFor(FILE)); await q.waitForTimeout(1500);
  ok(await q.evaluate(() => S.active && S.active.id) === 'w_stored', 'tab 2 starts and shows the stored workout in progress');
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); });
  await q.evaluate(() => { Workout.discard(); }); await t.confirm(true, q); await q.waitForTimeout(900);
  await p.waitForTimeout(600);
  const b = await state(p);
  const everywhere = await p.evaluate(() => { let n = 0; for (let i = 0; i < localStorage.length; i++) { if ((localStorage.getItem(localStorage.key(i)) || '').indexOf('w_screen') >= 0) n++; } return n; });
  console.log('     tab 1 afterwards: ' + JSON.stringify({ onScreen: b.onScreen, storedDraft: b.storedDraft, held: b.held, banner: b.banner, toasts: b.toasts, route: b.route }) + '; keys that hold tab 1\'s workout: ' + everywhere);
  ok(b.onScreen === 'w_screen' || everywhere > 0, 'tab 1\'s own workout (another one than the one that was discarded) is still on its screen or in storage', { onScreen: b.onScreen, everywhere, toasts: b.toasts });
  await p.evaluate(() => { window.__cap(null); Store.flushActive(); });
  const c = await state(p);
  ok(c.storedDraft === 'w_screen', 'and with nothing stored in its way any more it is saved', { storedDraft: c.storedDraft, onScreen: c.onScreen });
  await t.close();
}

if (want('H6')) {
  console.log('H6. held, and another tab of the app (which read the stored workout at its launch) only goes on with the stored one: a set is un-ticked there');
  const t = await fresh(); const p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held && a.onScreen === 'w_screen', 'tab 1: held, its workout (2 ticked sets) on screen, never stored');
  const q = await t.ctx.newPage(); await q.goto(await urlFor(FILE)); await q.waitForTimeout(1500);
  ok(await q.evaluate(() => S.active && S.active.id) === 'w_stored', 'tab 2 starts and shows the stored workout in progress');
  await p.evaluate(() => { document.querySelectorAll('.toast').forEach(x => x.remove()); });
  await q.evaluate(() => { Workout.resume(); }); await q.waitForTimeout(900);
  // a tap on the first set's tick in tab 2 (if the workout screen is not showing one, the same change is made as the tap makes it: the set and a save)
  const how = await q.evaluate(() => { const el = document.querySelector('[data-act="wk:check"]'); if (el) { el.click(); return 'a tap on the tick'; } S.active.ex[0].sets[1].done = false; S.active.touched = Date.now(); Store.flushActive(); return 'the set changed and saved (screen: ' + (Router.cur() && Router.cur().name) + ')'; });
  await q.waitForTimeout(1500);
  console.log('     tab 2: ' + how + '; its stored workout now has ' + await q.evaluate((k) => JSON.parse(localStorage.getItem(k)).ex[0].sets.filter(x => x.done).length, OWN + '.active') + ' ticked set(s)');
  await p.waitForTimeout(600);
  const b = await state(p);
  const where = await p.evaluate(() => { let n = 0; for (let i = 0; i < localStorage.length; i++) { if ((localStorage.getItem(localStorage.key(i)) || '').indexOf('w_screen') >= 0) n++; } return { keys: n, shown: (document.querySelector('#view') || {}).innerText.replace(/\s+/g, ' ').slice(0, 60) }; });
  console.log('     tab 1 afterwards: ' + JSON.stringify({ onScreen: b.onScreen, storedDraft: b.storedDraft, held: b.held, banner: b.banner, toasts: b.toasts, route: b.route }) + '; keys that hold tab 1\'s workout: ' + where.keys + '; its screen starts with: ' + JSON.stringify(where.shown));
  ok(b.onScreen === 'w_screen' || where.keys > 0, 'tab 1\'s own workout is still on its screen or in storage', { onScreen: b.onScreen, keys: where.keys, toasts: b.toasts });
  ok(b.onScreen === 'w_screen' || b.toasts.length > 0, 'or at least tab 1 says that its workout was replaced', b.toasts);
  await t.close();
}

if (want('H5')) {
  console.log('H5. an instance that read the log and a stored workout at launch; another workout put on screen on a full phone');
  const t = await boot({ seed: { [OWN]: LOG, [OWN + '.active']: JSON.stringify({ id: 'w_stored', name: 'In progress stored', start: Date.now() - 900000, ex: [{ exId: 'pullup', key: 'e1', sets: [{ id: 's1', w: 0, r: 8, k: 'n', done: true }] }] }) }, file: FILE, now: undefined, wait: 1500 });
  const p = t.page;
  const r = await p.evaluate(([OWN]) => {
    const orig = Storage.prototype.setItem;
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    const cap = total() + 2000;
    Storage.prototype.setItem = function (k, v) { if (this !== localStorage) return orig.call(this, k, v); const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length; if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
    const was = S.active && S.active.id, unread = !!Store._unread;
    S.active = sanitizeActive({ id: 'w_other', name: 'Another one', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 5, done: true }] }] });      // "Discard it and start new", then a set ticked
    const ok = Store.flushActive();
    return { was, unread, ok, held: !!Store._draftHeld, stored: JSON.parse(localStorage.getItem(OWN + '.active')).id, banner: ((document.getElementById('sys-banner') || {}).innerText || '').trim() };
  }, [OWN]);
  ok(r.was === 'w_stored' && r.unread === false && r.ok === true && r.held === false && r.stored === 'w_other' && r.banner === '', 'never "held": the new workout is stored at once, no warning', r);
  await t.close();
}
// H7 (added by the author after the fourth check, preview build only): while the stored workout is still waiting for
// its safety copy, the workout on screen ends, room appears, and the owner taps "Copy my log again". The stored
// workout that was never taken in must not go with the old log.
if (want('H7') && pv) {
  console.log('H7. (preview) held, the workout on screen is discarded, room appears, then "Copy my log again"');
  const t = await fresh(), p = t.page;
  const a = await arrange(p, ROOM);
  ok(a.held === true && a.storedDraft === 'w_stored', 'held: the stored workout is untouched', { held: a.held, storedDraft: a.storedDraft });
  await p.evaluate(() => { S.active = null; Store.flushActive(); window.__cap(null); localStorage.setItem('gymlog.v2', localStorage.getItem('gymlog.next')); });
  const mid = await state(p);
  ok(mid.storedDraft === 'w_stored' && mid.onScreen === null, 'the workout on screen is gone, the stored one is still in its key', { onScreen: mid.onScreen, storedDraft: mid.storedDraft });
  const r = await p.evaluate(() => ({ ok: Store.recopyLive(), why: Store.recopyWhy }));
  const b = await state(p);
  console.log('     "Copy my log again": ' + JSON.stringify(r) + '; on screen ' + b.onScreen + ', draft key ' + b.storedDraft + ', safety copies with a workout in progress: ' + JSON.stringify(b.copyHolds));
  ok(b.storedDraft === 'w_stored' || b.onScreen === 'w_stored' || b.copyHolds.includes('w_stored'), 'the stored workout in progress is still on the phone afterwards: in its key, on screen, or in a safety copy', { r, onScreen: b.onScreen, storedDraft: b.storedDraft, copyHolds: b.copyHolds });
  if (r.ok) ok(b.copyHolds.includes('w_stored'), 'the copy went through, and the safety copy "before copying again" holds that workout', b.copyHolds);
  ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
  await t.close();
}

done('qa-st4-02-held-draft' + (pv ? ' (preview)' : ''));
