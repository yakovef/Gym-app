// qa-st3-01: restoreSnapshot on a phone with little room, the cases qa-st2-copies-02 does not have.
//  A  after a reset the owner sets the app up again with nothing in it (the log is "bare"), then puts the copy back.
//     CONTRACT: "With no room for both, the copy being put back gives up its place only once its content is safely
//     stored as the log". Is that also so when the present log is bare?
//  B  control: the same, but one routine was made after the reset (the log is not bare)
//  C  a refused restore: the Store flags, the banner, and what the NEXT ordinary save writes
//   node tools/qa-st3-01-restore-bare.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });

const res = await t.eval(([OWN]) => {
  let cap = null; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  const setCap = (n) => { cap = n == null ? null : total() + n; };
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  const put = (d) => { cap = null; localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]); };
  const load = () => { Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store.load(); };
  window.__put = put; window.__load = load; window.__cap = setCap; window.__dump = dump;
  const flags = () => ({ quotaHit: Store.quotaHit, lastWriteOk: Store.lastWriteOk, storageOk: Store.storageOk, unread: !!Store._unread, loadFailed: !!Store.loadFailed, dirty: Store.dirty(), banner: (document.getElementById('sys-banner') || {}).innerText || '' });
  const base = dump(); window.__base = base;
  const out = { A: [], B: [], C: null, sizes: {} };

  const sweep = (name, prepare) => {
    put(base); load(); prepare(); Store.flush(true);
    const start = dump(), copy = Store.getSnapshots()[0], key = copy.key;
    const logNow = start[OWN].length, copiesNow = (start[OWN + '.snapshots'] || '').length;
    // the log this copy stands for, as it would be stored
    const want = (() => { const st = normalizeState(JSON.parse(JSON.stringify(copy.state))); delete st.active; return JSON.stringify(st).length; })();
    out.sizes[name] = { logNow, copiesNow, logOfTheCopy: want, copies: Store.getSnapshots().length, copyHasDraft: !!copy.state.active, copyWorkouts: copy.sessions };
    const SL = [0, 200, 1000, 5000, 20000]; for (let s = 40000; s <= want + 20000; s += 10000) SL.push(s);
    for (const slack of SL) {
      put(start); load();
      const before = dump(), mem0 = canon(S), S0 = S, f0 = flags();
      setCap(slack);
      let r, threw = null; try { r = Store.restoreSnapshot(key); } catch (e) { threw = String(e); }
      const after = dump(), mem1 = canon(S), f1 = flags(), same = S === S0;
      const ch = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]);
      cap = null; load();
      out[name].push({ slack, r, threw, changed: ch, memSame: mem0 === mem1, sameObject: same || r === true, flagsSame: JSON.stringify(f0) === JSON.stringify(f1), f0, f1,
        afterRelaunch: S.sessions.length, copiesAfter: Store.getSnapshots().map(c => c.reason + ':' + c.sessions) });
    }
  };
  // A: reset, then set up again with nothing (no starter program): the log is bare
  sweep('A', () => { Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; S.profile.name = 'Me'; Store.commit(); });
  // B: the same, and one routine made after the reset
  sweep('B', () => { Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; S.profile.name = 'Me'; S.templates.push({ id: 'tpl_after_reset', name: 'Made after the reset', ex: [{ exId: 'pullup', sets: 3 }] }); Store.commit(); });

  // C: a refused restore (the copy holds a workout in progress, so it never gives up its place), then the next save
  {
    put(base); load();
    S.active = sanitizeActive({ id: 'w_copy', name: 'In progress (copy)', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7 }] }] }); Store.flushActive();
    const small = (() => { const o = JSON.parse(Backup.json()); o.sessions = o.sessions.slice(0, 10); delete o.active; return JSON.stringify(o); })();
    Store.applyImport(Store.parseImport(small), 'replace');           // copy "before import": 63 workouts + the workout in progress
    S.active = null; Store.flushActive(); Store.flush(true);
    const start = dump(), key = Store.getSnapshots()[0].key;
    put(start); load();
    const before = dump(), mem0 = canon(S), S0 = S, f0 = flags(), rev0 = Store.rev, saved0 = Store._savedRev === Store.rev;
    setCap(0);
    const r = Store.restoreSnapshot(key);
    const after = dump(), f1 = flags();
    const ch = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]);
    const c = { r, changed: ch, memSame: canon(S) === mem0, sameObject: S === S0, f0, f1, cleanBefore: saved0, cleanAfter: Store._savedRev === Store.rev, hadActive: Store._hadActive };
    // an ordinary save right after the refusal, still on the full phone: nothing to write, must say "stored"
    c.flushFull = Store.flush(); c.afterFlushFull = Object.keys(Object.assign({}, before, dump())).filter(k => before[k] !== dump()[k]);
    // room again: the owner edits a note; the next save must store the OLD log with that edit
    cap = null;
    S.sessions[0].notes = 'edited after the refusal'; Store.commit(); c.flushRoom = Store.flush();
    const L = JSON.parse(localStorage.getItem(OWN)); const m = Object.assign({}, S); delete m.active;
    c.storedIsMemory = localStorage.getItem(OWN) === JSON.stringify(m); c.storedWorkouts = L.sessions.length; c.note = L.sessions[0].notes;
    c.draftKeyAfter = localStorage.getItem(OWN + '.active');
    out.C = c;
  }
  cap = null;
  return out;
}, [OWN]);

const line = (x) => `room ${String(x.slack).padStart(6)}: ${x.threw ? 'THREW ' + x.threw : x.r === true ? 'restored' : 'refused '}  after a relaunch ${x.afterRelaunch} workouts; copies ${JSON.stringify(x.copiesAfter)}${x.changed.length && x.r !== true ? '  CHANGED ' + x.changed.join(',') : ''}`;
for (const name of ['A', 'B']) {
  const z = res.sizes[name];
  console.log(`${name}. present log ${z.logNow} characters, safety copies ${z.copiesNow} characters (${z.copies} copy, ${z.copyWorkouts} workouts${z.copyHasDraft ? ', with a workout in progress' : ''}); the log of that copy needs ${z.logOfTheCopy}`);
  for (const x of res[name]) console.log('   ' + line(x));
}
const refusedClean = (list) => list.filter(x => x.r === false).every(x => !x.changed.length && x.memSame && x.flagsSame && x.sameObject);
ok(refusedClean(res.A) && refusedClean(res.B), 'a refused restore leaves every storage key, the log in memory and the Store flags as they were (A and B)', res.A.concat(res.B).filter(x => x.r === false && !(!x.changed.length && x.memSame && x.flagsSame && x.sameObject)).slice(0, 2).map(x => ({ slack: x.slack, changed: x.changed, memSame: x.memSame, sameObject: x.sameObject, f0: x.f0, f1: x.f1 })));
ok(res.A.every(x => !x.threw) && res.B.every(x => !x.threw), 'nothing throws');
// the copy is the ONLY safety copy and has no workout in progress: with it out of the way there is room for the log at every value
const need = res.sizes.A.logOfTheCopy - res.sizes.A.logNow, freed = res.sizes.A.copiesNow - 30;
console.log(`   A: the log needs ${need} more characters; the copy giving up its place would free about ${freed}`);
const aRefused = res.A.filter(x => x.r === false).map(x => x.slack), bRefused = res.B.filter(x => x.r === false).map(x => x.slack);
ok(bRefused.length === 0, 'B (one routine made after the reset): the copy gives up its place and the restore goes through at every room value', bRefused);
ok(aRefused.length === 0, 'A (nothing made after the reset): the same restore goes through at every room value (CONTRACT: "the copy being put back gives up its place")', 'refused at room ' + aRefused.join(', ') + ' although dropping the copy frees ' + freed + ' and the log needs ' + need);

console.log('C. a refused restore, then the next save');
const c = res.C;
ok(c.r === false && !c.changed.length && c.memSame && c.sameObject, 'refused: storage byte for byte, the same log object in memory', { r: c.r, changed: c.changed });
ok(JSON.stringify(c.f0) === JSON.stringify(c.f1) && c.cleanBefore === c.cleanAfter, 'quotaHit, lastWriteOk, storageOk, dirty and the banner are as before', { before: c.f0, after: c.f1 });
ok(c.flushFull === true && !c.afterFlushFull.length, 'an ordinary save on the still-full phone reports "stored" and writes nothing', { flush: c.flushFull, changed: c.afterFlushFull });
ok(c.flushRoom === true && c.storedIsMemory && c.storedWorkouts === 10 && c.note === 'edited after the refusal', 'with room again the next save stores the log that is on screen (10 workouts, with the new edit), nothing of the copy', c);

// A through the screen: what the owner is told, and what the Data screen then offers
{
  await t.eval(() => { window.__put(window.__base); });
  await t.eval(([OWN]) => {
    window.__load(); Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; S.profile.name = 'Me'; Store.commit(); Store.flush(true);
    Store._warnedAt = 0; Router.tab('home'); Router.go('data');
  }, [OWN]);
  await t.wait(900);
  const before = await t.dump();
  await t.eval(() => window.__cap(20000));
  await t.eval(() => { Act.run('pf:restoreSnap', document.body); });
  await t.confirm(true); await t.wait(1200);
  const dlg = await t.dialogText(), toasts = await t.toasts();
  const after = await t.dump();
  console.log('   through the screen, room 20000: dialog ' + JSON.stringify(dlg) + '; toasts ' + JSON.stringify(toasts));
  // (when this was written the restore was refused here; a refusal must change no key, a restore must store the log)
  const refused = /Nothing was changed/.test(dlg || '');
  ok(refused ? Object.keys({ ...before, ...after }).every(k => before[k] === after[k]) : (() => { try { return JSON.parse(after[OWN]).sessions.length === 63; } catch (e) { return false; } })(), 'through the screen: a refusal changes no key, a restore stores the 63 workouts');
  ok(!/Nothing was changed/.test(dlg || ''), 'through the screen: the owner gets the log back (not "Nothing was changed … free some space")', dlg);
  if (await t.page.$('.dialog [data-dv]')) { await t.page.click('.dialog [data-dv]'); await t.wait(400); }
  const rows = await t.eval(() => Array.from(document.querySelectorAll('#view .lrow .lr-title')).map(x => x.innerText));
  console.log('   the Data screen then offers: ' + JSON.stringify(rows));
}
ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
await t.close();
done('qa-st3-01-restore-bare' + (live ? ' (live)' : ''));
