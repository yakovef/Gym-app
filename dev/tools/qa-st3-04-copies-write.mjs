// qa-st3-04: writing safety copies (Store._copiesWrite, snapshot, _copiesPrune, _copiesRead, _adoptDraft 'kept').
//  U  unreadable text in the copies key AND an older text already put aside, under a size cap, at every room value
//     around each change of outcome: is any text lost, is any key left half-way?
//  V  a copy made while .snapshots.unreadable exists and the copies key itself is readable
//  S  'stale' (another tab wrote) four times in a row, and three times
//  T  the twin rule when only the bookkeeping (meta) differs
//  P  more than five copies with twins that are not next to each other; a twin with / without a workout in progress
//  O  one-key copies of earlier builds with equal dates, a date in the future, no date, beside copies in the shared key
//  K  _adoptDraft 'kept': a stored workout in progress with ticked sets that this instance never read, another one
//     with ticked sets on screen, and no room for the safety copy
//   node tools/qa-st3-04-copies-write.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });

const res = await t.eval(([OWN]) => {
  let cap = null; const orig = Storage.prototype.setItem, origGet = Storage.prototype.getItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (origGet.call(localStorage, k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = origGet.call(this, k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  const setCap = (n) => { cap = n == null ? null : total() + n; };
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = origGet.call(localStorage, k); } return o; };
  const put = (d) => { cap = null; localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]); };
  const load = () => { Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store._foundAt = undefined; Store.load(); };
  const changed = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]);
  const CK = OWN + '.snapshots', AS = CK + '.unreadable';
  const mkDraft = (tag) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7, done: true }, { w: 0, r: 6 }] }] });
  const base = dump();
  const out = {};

  // ---- U
  out.U = [];
  for (const [name, bad1, bad0] of [['the text in the key is longer than the one put aside', '{"v":9,"new":"' + 'N'.repeat(1500) + '"', 'OLDER ' + 'o'.repeat(400)], ['the text in the key is shorter than the one put aside', '{"v":9,"new":"' + 'N'.repeat(300) + '"', 'OLDER ' + 'o'.repeat(2500)]]) {
    const start = Object.assign({}, base, { [CK]: bad1, [AS]: bad0 });
    const kindAt = new Map(), rows = [];
    const at = (slack) => {
      if (kindAt.has(slack)) return kindAt.get(slack);
      put(start); load(); const before = dump(); setCap(slack);
      const r = Store.snapshot('before import'); const after = dump(); cap = null;
      const texts = Object.values(after);        // any key: a second text is put aside in a place of its own (.unreadable.2)
      const kind = (r === true ? 'copy made' : 'no copy') + '; key: ' + (after[CK] === bad1 ? 'the unreadable text' : after[CK] === undefined ? 'GONE' : /^\{"v":1,/.test(after[CK]) ? 'copies' : 'OTHER') + '; aside: ' + (after[AS] === bad0 ? 'the older text' : after[AS] === bad1 ? 'the text from the key' : after[AS] === undefined ? 'nothing' : 'OTHER')
        + (texts.includes(bad1) ? '' : '; THE TEXT FROM THE KEY IS IN NO KEY') + (texts.includes(bad0) ? '' : '; the older text is in no key')
        + (r !== true && changed(before, after).length ? '; NO COPY BUT KEYS CHANGED: ' + changed(before, after).join(',') : '');
      kindAt.set(slack, kind); rows.push({ slack, kind }); return kind;
    };
    const find = (lo, hi) => { const a = at(lo), b = at(hi); if (a === b) return []; if (hi - lo <= 1) return [hi]; const mid = (lo + hi) >> 1; return find(lo, mid).concat(find(mid, hi)); };
    const edges = find(0, 90000); for (const e of edges) for (let s = Math.max(0, e - 25); s <= e + 25; s++) at(s);
    for (const s of [0, 1, 100, 399, 400, 1200, 1500, 1600, 3000, 20000, 60000]) at(s);
    rows.sort((a, b) => a.slack - b.slack);
    const runs = []; for (const x of rows) { const l = runs[runs.length - 1]; if (l && l.kind === x.kind) l.to = x.slack; else runs.push({ kind: x.kind, from: x.slack, to: x.slack }); }
    out.U.push({ name, tried: rows.length, runs: runs.map(r => 'room ' + r.from + (r.to !== r.from ? '..' + r.to : '') + ': ' + r.kind) });
  }

  // ---- V
  { put(Object.assign({}, base, { [AS]: 'OLDER text put aside' })); load(); Store.snapshot('one'); S.settings.restSec = 71; Store.commit(); Store.flush();
    const r = Store.snapshot('two'); const d = dump();
    out.V = { r, aside: d[AS], copies: Store.getSnapshots().length, unreadableFlag: Store.copiesUnreadable() }; }

  // ---- S: every second read of the copies key (the look just before the write) sees another text
  { put(base); load(); Store.snapshot('one'); S.settings.restSec = 72; Store.commit(); Store.flush();
    const run = (staleTimes) => {
      let reads = 0, stale = 0;
      Storage.prototype.getItem = function (k) { const v = origGet.call(this, k); if (this === localStorage && k === CK) { reads++; if (reads % 2 === 0 && stale < staleTimes) { stale++; return (v || '') + ' '; } } return v; };
      const before = dump(); let r, err = null;
      try { r = Store.applyImport(Store.parseImport(Backup.json()), 'replace'); } catch (e) { err = String(e.message || e); }
      Storage.prototype.getItem = origGet;
      return { reads, stale, err, r: r && { stored: r.stored }, changed: changed(before, dump()), copies: Store.getSnapshots().map(c => c.reason), quotaHit: Store.quotaHit };
    };
    out.S4 = run(4); out.S3 = run(3); }

  // ---- T
  { put(base); load(); Store.snapshot('first'); const c1 = Store.getSnapshots()[0], m1 = c1.state.meta;
    S.meta.forestSeed = 4242; S.meta.created = 86400000; S.meta.previewAdopted = 777; S.meta.lastBackup = 5; Store.commit(); Store.flush();
    const r = Store.snapshot('second'); const all = Store.getSnapshots(), m2 = all[0].state.meta;
    out.T = { r, copies: all.map(c => c.reason), first: { forestSeed: m1.forestSeed, created: m1.created, previewAdopted: m1.previewAdopted }, now: { forestSeed: m2.forestSeed, created: m2.created, previewAdopted: m2.previewAdopted } }; }

  // ---- P
  { put(base); load();
    const mark = (tag) => { S.sessions[0].notes = tag; Store.commit(); Store.flush(); };
    const seq = ['X', 'Y', 'X', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5'], wantLogs = {};
    for (const tag of seq) { mark(tag); const c = Object.assign({}, S); delete c.meta; delete c.active; wantLogs[tag] = canon(c); Store.snapshot('log ' + tag); }
    // the same log once with and once without a workout in progress: not twins
    mark('W'); Store.snapshot('W without'); S.active = mkDraft('p'); Store.flushActive(); Store.snapshot('W with'); S.active = null; Store.flushActive();
    const all = Store.getSnapshots();
    const strip = (st) => { const c = Object.assign({}, st); delete c.meta; delete c.active; return canon(c); };
    const held = {}; for (const tag of Object.keys(wantLogs)) held[tag] = all.filter(c => strip(c.state) === wantLogs[tag]).length;
    out.P = { order: all.map(c => c.reason), held, withDraft: all.filter(c => c.reason === 'W with' && c.state.active && c.state.active.id === 'w_p').length, withoutDraft: all.filter(c => c.reason === 'W without' && !c.state.active).length };
    // restore the one that sits behind the newest five and compare
    const y = all.find(c => c.reason === 'log Y'); const ry = y ? Store.restoreSnapshot(y.key) : null; const c = Object.assign({}, S); delete c.meta; delete c.active;
    out.P.restoreY = ry === true && canon(c) === wantLogs.Y; }

  // ---- O
  { const now = Date.now(), T = now - 5 * 86400000;
    put(base); load();
    const st = (tag) => { const o = JSON.parse(Backup.json()); delete o.active; o.sessions = o.sessions.slice(0, 5); o.sessions[0].notes = tag; return o; };
    S.sessions[0].notes = 'shared early'; Store.commit(); Store.flush(); Store.snapshot('shared early');
    S.sessions[0].notes = 'shared late'; Store.commit(); Store.flush(); Store.snapshot('shared late');
    const o = JSON.parse(localStorage.getItem(CK)); o.gens[0].at = T - 3600000; o.gens[1].at = T + 3600000; orig.call(localStorage, CK, JSON.stringify(o));
    orig.call(localStorage, OWN + '.snapshot', JSON.stringify({ at: T, reason: 'before import', state: st('old same date 1') }));
    orig.call(localStorage, OWN + '.snapshot.reset', JSON.stringify({ at: T, reason: 'before reset', state: st('old same date 2') }));
    orig.call(localStorage, OWN + '.snapshot.prev', JSON.stringify({ at: now + 3 * 86400000, reason: 'before import', state: st('old future date') }));
    orig.call(localStorage, OWN + '.snapshot.reset.prev', JSON.stringify({ reason: 'before reset', state: st('old no date') }));
    load();
    const list = () => Store.getSnapshots().map(c => (c.state.sessions[0].notes) + (c.at ? (c.at > now ? ' [future]' : '') : ' [no date]'));
    const a = list();
    S.settings.restSec = 73; Store.commit(); Store.flush(); const r = Store.snapshot('new one');
    const b = list(), d = dump();
    out.O = { before: a, r, after: b, oldKeysLeft: Object.keys(d).filter(k => /\.snapshot(\.|$)/.test(k) && k !== CK), newest: Store.getSnapshot().reason }; }

  // ---- K
  { const run = (slack) => {
      const real = Object.assign({}, base, { [OWN + '.active']: JSON.stringify(mkDraft('stored')) });
      put({}); load();                                   // the phone hands over nothing at launch: first screen, nothing read
      const unread = !!Store._unread;
      S.active = mkDraft('screen');                      // a workout with ticked sets on screen; its saves have not gone through
      put(real); if (slack != null) setCap(slack);       // storage is there now
      Store._warnedAt = 0; document.querySelectorAll('.toast').forEach(x => x.remove());
      const r = Store.flushActive(); cap = null;
      const d = dump(), copies = Store.getSnapshots();
      return { slack, unread, r, onScreen: S.active && S.active.id, storedDraft: d[OWN + '.active'] ? JSON.parse(d[OWN + '.active']).id : null, logWorkouts: S.sessions.length,
        copyHoldsStored: copies.some(c => c.state.active && c.state.active.id === 'w_stored'), copies: copies.map(c => c.reason), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) };
    };
    out.K = [run(null), run(40000), run(200), run(0)]; }
  cap = null; put(base); load();
  return out;
}, [OWN]);

console.log('U. unreadable text in the copies key and an older text already put aside');
let lostCurrent = 0, halfWay = 0, lostOlder = 0;
for (const u of res.U) {
  console.log('   ' + u.name + ' (' + u.tried + ' room values)');
  u.runs.forEach(r => { console.log('      ' + r); if (/IN NO KEY/.test(r)) lostCurrent++; if (/NO COPY BUT KEYS CHANGED|OTHER|GONE/.test(r)) halfWay++; if (/the older text is in no key/.test(r)) lostOlder++; });
}
ok(lostCurrent === 0, 'the unreadable text that was in the key is never lost (it is in the key or put aside)');
ok(halfWay === 0, 'a copy that cannot be made leaves both keys exactly as they were, at every room value');
ok(lostOlder === 0, 'the older text that was already put aside is still in a key afterwards (CONTRACT: "put aside, not written over")', lostOlder + ' outcome(s) where it is in no key');
console.log('V. a readable copies key, an older text aside');
ok(res.V.r === true && res.V.aside === 'OLDER text put aside' && res.V.copies === 2 && res.V.unreadableFlag === true, 'a new copy is made, the text aside is untouched, the Data screen still knows about it', res.V);
console.log('S. another tab writes the copies key between the read and the write');
console.log('   four times: ' + JSON.stringify(res.S4));
ok(res.S4.err && /safety copy/.test(res.S4.err) && res.S4.changed.length === 0, 'four times in a row: the Replace is refused with its own words and no key changed', res.S4);
ok(res.S3.err === null && res.S3.r && res.S3.r.stored === true && res.S3.copies.filter(x => x === 'before import').length === 1, 'three times, then quiet: the Replace goes through with exactly one new copy', res.S3);
console.log('T. the same log, only the bookkeeping differs: ' + JSON.stringify(res.T));
ok(res.T.r === true && res.T.copies.length === 1, 'the newest copy takes the new date and reason (documented); its bookkeeping (forest seed, start date, bring-over stamp) is then the newer one');
console.log('P. order kept (newest first): ' + JSON.stringify(res.P.order) + '; logs held: ' + JSON.stringify(res.P.held));
ok(Object.values(res.P.held).every(n => n >= 1), 'every log that was once copied is still in a copy (X once: its older twin went, Y stays behind the newest five)', res.P.held);
ok(res.P.held.X === 1 && res.P.held.Y === 1, 'the older of two equal copies is the one that went');
ok(res.P.withDraft === 1 && res.P.withoutDraft === 1, 'the same log with and without a workout in progress are two copies');
ok(res.P.restoreY === true, 'the copy behind the newest five restores exactly');
console.log('O. old one-key copies beside the shared key, newest first: ' + JSON.stringify(res.O.before));
console.log('   after the next copy: ' + JSON.stringify(res.O.after) + '; old keys left: ' + JSON.stringify(res.O.oldKeysLeft));
ok(res.O.before.length === 6 && res.O.after.length === 7 && res.O.after.slice(1).join('|') === res.O.before.join('|'), 'all six are listed, keep their order when they move into the shared key, and none is dropped', res.O);
ok(res.O.before[0] === 'shared late' && res.O.before.slice(-2).every(x => /\[(future|no date)\]/.test(x)), 'placed by date: the shared-key copy made after them is the last copy; a future date and no date go in front (oldest)', res.O.before);
ok(res.O.oldKeysLeft.length === 0, 'the old keys are gone once their copies are in the shared key');
console.log('K. a stored workout in progress that was never read, another one on screen, both with ticked sets');
for (const k of res.K) console.log('   room ' + (k.slack == null ? 'plenty' : k.slack) + ': flushActive ' + k.r + '; on screen ' + k.onScreen + '; stored draft ' + k.storedDraft + '; a copy holds the stored one: ' + k.copyHoldsStored + '; copies ' + JSON.stringify(k.copies) + '; toasts ' + JSON.stringify(k.toasts));
ok(res.K[0].unread && res.K[0].copyHoldsStored && res.K[0].onScreen === 'w_screen' && res.K[0].toasts.some(x => /kept as a safety copy/.test(x)), 'with room: the one on screen stays, the stored one goes into a safety copy, and the app says so');
const lost = res.K.filter(k => k.slack != null && k.storedDraft !== 'w_stored' && !k.copyHoldsStored);
ok(lost.length === 0, 'without room for that copy the stored workout in progress is not written over (DESIGN 8: "never written over unseen")', lost.map(k => ({ room: k.slack, storedDraft: k.storedDraft, copyHoldsStored: k.copyHoldsStored, toasts: k.toasts })));
ok(t.errors.filter(e => !/quota|store\.write|copies\.aside/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota|store\.write|copies\.aside/i.test(e)).slice(0, 3));
await t.close();
done('qa-st3-04-copies-write' + (live ? ' (live)' : ''));
