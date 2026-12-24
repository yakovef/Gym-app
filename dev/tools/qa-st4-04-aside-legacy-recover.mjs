// qa-st4-04: the smaller pieces of new code, under a counted limit.
//  A  Store._copiesWrite with all three places aside taken and a fourth unreadable text in the copies key: every room
//     value around each change of outcome, and each single write blocked in turn. Is any of the four texts lost, is a
//     key left half-way? The same text arriving twice. Texts in place 2 or 3 only: copiesUnreadable, snapshotBytes,
//     the Data screen row, dropSnapshots. (--live: "Delete the preview's data" with the preview's places aside filled.)
//  L  a backup in the FIRST VERSION's format, Replace, on a phone with a workout in progress, half-written forms,
//     pinned lifts and forest bookkeeping: room sweep. Refused -> nothing changed, also not inside the old log's
//     profile, settings and meta (deep copies taken before). Then Merge of such a backup on a full phone.
//  X  reset with a workout in progress (as pf:reset does it), then undo
//  R  the sheet for a stored log that cannot be read, when the damaged text could NOT be kept aside (no room at
//     launch): "Import a backup file" / "Restore safety copy" that fit. Is the damaged text still somewhere afterwards,
//     and was the owner told?
//  R2 the same with a real launch on a full phone and real taps
//   node tools/qa-st4-04-aside-legacy-recover.mjs [--live] [A|L|X|R|R2]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const V1 = seedOf('legacy')['gymlog'];
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });

const res = await t.eval(([OWN, V1, live, wantA, wantL, wantX, wantR]) => {
  let cap = null, block = null, writes = 0; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage) return orig.call(this, k, v);
    if (block && block(k, ++writes)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    if (cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  const setCap = (n) => { cap = n == null ? null : total() + n; };
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  const put = (d) => { cap = null; block = null; localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]); };
  const load = () => { Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._draftHeld = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store._foundAt = undefined; Store.load(); try { App.updateChrome(); } catch (e) {} };
  const changed = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]);
  const ids = (st) => (st.sessions || []).map(x => x.id).join();
  const flags = () => ({ quotaHit: Store.quotaHit, lastWriteOk: Store.lastWriteOk, storageOk: Store.storageOk, unread: !!Store._unread, loadFailed: !!Store.loadFailed, dirty: Store.dirty(), banner: (document.getElementById('sys-banner') || {}).innerText || '' });
  const mkDraft = (tag) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7, done: true }] }] });
  const base = dump(), CK = OWN + '.snapshots', A1 = CK + '.unreadable', A2 = A1 + '.2', A3 = A1 + '.3';
  const edgesOf = (at, hi) => { const find = (lo, h) => { const a = at(lo), b = at(h); if (a === b) return []; if (h - lo <= 1) return [h]; const mid = (lo + h) >> 1; return find(lo, mid).concat(find(mid, h)); }; return find(0, hi); };
  const out = {};

  if (wantA) {
    out.A = [];
    const T1 = 'FIRST ' + 'a'.repeat(700), T2 = 'SECOND ' + 'b'.repeat(300), T3 = 'THIRD ' + 'c'.repeat(1500);
    for (const [name, T4] of [['the fourth text is long', '{"v":9,"fourth":"' + 'D'.repeat(2500) + '"'], ['the fourth text is short', '{"v":9,"fourth":"' + 'D'.repeat(40) + '"']]) {
      const start = Object.assign({}, base, { [CK]: T4, [A1]: T1, [A2]: T2, [A3]: T3 });
      const kindAt = new Map(), rows = [];
      const run = (slack, blocker) => {
        put(start); load(); const before = dump(), f0 = flags(); if (slack != null) setCap(slack); if (blocker) { writes = 0; block = blocker; }
        const r = Store.snapshot('before import'); block = null; const after = dump(); cap = null;
        const all = Object.values(after), f1 = flags();
        const lost = [['first', T1], ['second', T2], ['third', T3], ['FOURTH (the one that was in the key)', T4]].filter(([, tx]) => !all.some(v => v.indexOf(tx) >= 0)).map(x => x[0]);
        const moved = (after[A1] !== T1 ? ' place 1 CHANGED;' : '') + (after[A2] !== T2 ? ' place 2 CHANGED;' : '');
        return (r === true ? 'copy made' : r === 'stale' ? 'stale' : 'no copy') + '; key: ' + (after[CK] === T4 ? 'the fourth text' : /^\{"v":1,/.test(after[CK] || '') ? 'copies' : 'OTHER') + '; place 3: ' + (after[A3] === T3 ? 'the third text' : after[A3] === T3 + '\n' + T4 ? 'third + fourth' : 'OTHER') + moved
          + (lost.length ? '; LOST: ' + lost.join(', ') : '') + (r !== true && changed(before, after).length ? '; NO COPY BUT KEYS CHANGED: ' + changed(before, after).join(',') : '')
          + ((f1.quotaHit || !f1.storageOk || f1.banner) ? '; A STORAGE WARNING IS ON' : '') + (r === true && Store.getSnapshots().length !== 1 ? '; copy not readable' : '');
      };
      const at = (s) => { if (!kindAt.has(s)) { const k = run(s); kindAt.set(s, k); rows.push({ slack: s, kind: k }); } return kindAt.get(s); };
      const edges = edgesOf(at, 90000); for (const e of edges) for (let s = Math.max(0, e - 25); s <= e + 25; s++) at(s);
      for (const s of [0, 1, 40, 41, 100, 2500, 2501, 2600, 20000, 60000]) at(s);
      rows.sort((a, b) => a.slack - b.slack);
      const runs = []; for (const x of rows) { const l = runs[runs.length - 1]; if (l && l.kind === x.kind) l.to = x.slack; else runs.push({ kind: x.kind, from: x.slack, to: x.slack }); }
      const blocked = []; for (let n = 1; n <= 5; n++) blocked.push('write ' + n + ' refused: ' + run(null, (k, i) => i === n));
      // the same text arriving once more after it went aside
      put(start); load(); Store.snapshot('one'); orig.call(localStorage, CK, T4); const r2 = Store.snapshot('two'); const d2 = dump();
      out.A.push({ name, tried: rows.length, runs: runs.map(r => 'room ' + r.from + (r.to !== r.from ? '..' + r.to : '') + ': ' + r.kind), blocked, twice: { r2, place3: d2[A3] === T3 + '\n' + T4 ? 'third + fourth, once' : d2[A3] === T3 + '\n' + T4 + '\n' + T4 ? 'THE FOURTH TWICE' : 'other (' + (d2[A3] || '').length + ')', copies: Store.getSnapshots().length } });
    }
    // texts in place 2 or 3 only
    out.A2 = [];
    for (const k of [A2, A3]) {
      put(Object.assign({}, base, { [k]: 'ONLY HERE ' + 'z'.repeat(300) })); load();
      const flag = Store.copiesUnreadable(), bytes = Store.snapshotBytes();
      Router.tab('home'); Router.go('data');
      const row = Array.from(document.querySelectorAll('[data-act="pf:dropSnaps"]')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | ');
      const made = Store.snapshot('x'), still = localStorage.getItem(k) !== null;
      const n = Store.dropSnapshots(), gone = localStorage.getItem(k) === null && localStorage.getItem(CK) === null;
      out.A2.push({ k: k.slice(CK.length), flag, bytes, row, made, still, n, gone });
    }
    if (live) {
      const PV = 'gymlog.next';
      put(Object.assign({}, base, { [PV]: base['gymlog.v2'], [PV + '.snapshots.unreadable.2']: 'P2 ' + 'p'.repeat(200), [PV + '.snapshots.unreadable.3']: 'P3 ' + 'q'.repeat(200), [PV + '.unreadable.123']: '{"cut off' })); load();
      const info = Store.previewCopiesInfo(), bytes = Store.previewBytes(), n = Store.dropPreview();
      out.A3 = { info, bytes, n, left: Object.keys(dump()).filter(k => k === PV || k.indexOf(PV + '.') === 0) };
    }
  }

  if (wantL) {
    put(base); load();
    Store.snapshot('before reset'); S.pinned = ['bench_bb', 'squat']; S.meta.forestSeed = 4242; S.meta.previewAdopted = 1234567; S.meta.tips = { a: 1 }; S.profile.name = 'Owner'; S.settings.restSec = 77; Store.commit(); Store.flush(true);
    S.active = mkDraft('phone'); Store.flushActive();
    orig.call(localStorage, OWN + '.trdraft', JSON.stringify({ v: 1, items: [{ id: 'tpl_x', isNew: true, draft: { name: 'Half written routine', ex: [] }, at: 1 }] })); orig.call(localStorage, OWN + '.draft.manual', JSON.stringify({ name: 'typed in by hand', rows: 'x'.repeat(700) }));
    const start = dump();
    const big = JSON.parse(V1); const s0 = JSON.stringify(big.sessions[0]);
    for (let i = 0; i < 260; i++) { const d = new Date(Date.UTC(2022, 0, 3 + i)); big.sessions.push(Object.assign(JSON.parse(s0), { id: d.toISOString(), date: d.toISOString().slice(0, 10) })); }
    const text = JSON.stringify(big);
    const kindAt = new Map(), rows = [];
    const once = (slack, mode) => {
      put(start); load();
      const before = dump(), S0 = S, mem0 = canon(S), deep = { profile: canon(S.profile), settings: canon(S.settings), meta: canon(Object.assign({}, S.meta, { errors: [] })), pinned: canon(S.pinned) }, act0 = JSON.stringify(S.active), f0 = flags(), oldIds = ids(S);
      const parsed = Store.parseImport(text); setCap(slack);
      let r = null, err = null; try { r = Store.applyImport(parsed, mode); } catch (e) { err = String((e && e.message) || e); }
      const after = dump(), ch = changed(before, after), bad = [];
      let kind;
      if (err) {
        kind = (/not enough room/.test(err) && /nothing was changed/.test(err)) ? 'rolled back' : /safety copy/.test(err) ? 'no copy' : 'ERROR ' + err.slice(0, 60);
        if (ch.length) bad.push('REFUSED, BUT STORAGE CHANGED: ' + ch.join(','));
        if (S !== S0) bad.push('refused, but S is another object');
        if (canon(S.profile) !== deep.profile || canon(S.settings) !== deep.settings || canon(Object.assign({}, S.meta, { errors: [] })) !== deep.meta || canon(S.pinned) !== deep.pinned) bad.push('REFUSED, BUT THE OLD LOG\'S PROFILE, SETTINGS, META OR PINNED CHANGED');
        if (ids(S) !== oldIds || JSON.stringify(S.active) !== act0) bad.push('REFUSED, BUT THE LOG OR THE WORKOUT IN PROGRESS IN MEMORY CHANGED');
        const f1 = flags(); if (kind === 'rolled back' && JSON.stringify(f1) !== JSON.stringify(f0)) bad.push('rolled back, flags differ: ' + JSON.stringify(f1));
        cap = null; S.settings.restSec = 78; Store.commit(); const fl = Store.flush(), fa = Store.flushActive();
        if (!fl || ids(JSON.parse(localStorage.getItem(OWN))) !== oldIds) bad.push('THE NEXT SAVE DID NOT STORE THE OLD LOG');
        if (!fa || localStorage.getItem(OWN + '.active') !== before[OWN + '.active']) bad.push('THE STORED WORKOUT IN PROGRESS IS NOT WHAT IT WAS');
      } else if (mode === 'replace') {
        kind = r && r.stored === true ? 'went through' : 'IN MEMORY ONLY (stored ' + (r && r.stored) + ')';
        const L = JSON.parse(after[OWN]);
        if (r && r.stored === true && L.sessions.length !== S.sessions.length) bad.push('stored log is not the one in memory');
        const wantSet = new Set(JSON.parse(text).sessions.map(x => 'l_' + x.id));
        if (L.sessions.length !== wantSet.size || L.sessions.some(x => !wantSet.has(x.id))) bad.push('THE STORED LOG IS NOT EXACTLY THE BACKUP\'S WORKOUTS (' + L.sessions.length + ' stored, ' + wantSet.size + ' in the backup, ' + L.sessions.filter(x => !wantSet.has(x.id)).length + ' of them not from the backup)');
        if (JSON.stringify(S.active) !== act0 || after[OWN + '.active'] !== before[OWN + '.active']) bad.push('THE PHONE\'S WORKOUT IN PROGRESS IS NOT IN MEMORY AND STORED AS BEFORE');
        if (L.profile.name !== 'Owner' || L.settings.restSec !== 77 || L.meta.forestSeed !== 4242 || L.meta.previewAdopted !== 1234567) bad.push('profile, settings or bookkeeping were not carried over: ' + JSON.stringify([L.profile.name, L.settings.restSec, L.meta.forestSeed, L.meta.previewAdopted]));
        cap = null; load();
        if (!Store.getSnapshots().some(c => c.reason === 'before import' && ids(c.state) === oldIds && c.state.active && c.state.active.id === 'w_phone' && canon(c.state.pinned) === deep.pinned)) bad.push('NO SAFETY COPY HOLDS THE OLD LOG WITH ITS WORKOUT IN PROGRESS AND PINNED LIFTS');
        if (!S.active || S.active.id !== 'w_phone') bad.push('AFTER A RELAUNCH THE WORKOUT IN PROGRESS IS GONE');
      } else {
        kind = 'merge: stored ' + (r && r.stored) + ', added ' + (r && r.added) + ', in memory ' + S.sessions.length + ', in storage ' + JSON.parse(after[OWN]).sessions.length + ', quotaHit ' + Store.quotaHit;
        if (r && r.stored === true && JSON.parse(after[OWN]).sessions.length !== S.sessions.length) bad.push('MERGE SAYS STORED, BUT THE STORED LOG IS NOT THE ONE IN MEMORY');
        if (r && r.stored === false && (ids(JSON.parse(after[OWN])) !== oldIds || !Store.quotaHit)) bad.push('merge not stored, but the stored log changed or no warning is on');
        if (after[OWN + '.active'] !== before[OWN + '.active']) bad.push('the stored workout in progress changed');
      }
      return { slack, kind, bad };
    };
    const at = (s) => { if (!kindAt.has(s)) { const x = once(s, 'replace'); kindAt.set(s, x.kind); rows.push(x); } return kindAt.get(s); };
    const edges = edgesOf(at, text.length + start[OWN].length + 60000); for (const e of edges) for (let s = Math.max(0, e - 30); s <= e + 30; s++) at(s);
    for (const s of [0, 1, 500, 9000, 40000]) at(s);
    rows.sort((a, b) => a.slack - b.slack);
    const runs = []; for (const x of rows) { const l = runs[runs.length - 1]; if (l && l.kind === x.kind) l.to = x.slack; else runs.push({ kind: x.kind, from: x.slack, to: x.slack }); }
    const bad = new Map(); rows.forEach(x => x.bad.forEach(m => { if (!bad.has(m)) bad.set(m, []); bad.get(m).push(x.slack); }));
    out.L = { tried: rows.length, edges, runs: runs.map(r => r.kind + ' ' + r.from + (r.to !== r.from ? '..' + r.to : '')), bad: Array.from(bad, ([m, l]) => m + ' @ room ' + l.slice(0, 4).join(',') + (l.length > 4 ? ' … (' + l.length + ')' : '')) };
    out.Lmerge = [0, 3000, 400000].map(s => once(s, 'merge'));
  }

  if (wantX) {
    put(base); load();
    S.active = mkDraft('phone'); Store.flushActive(); const oldIds = ids(S);
    const snap = Store.snapshot('before reset'), stored = Store.replace(defaultState());
    const d = dump();
    const copy = Store.getSnapshots().find(c => c.reason === 'before reset');
    const a = { snap, stored, memEmpty: S.sessions.length === 0 && !S.active, storedEmpty: JSON.parse(d[OWN]).sessions.length === 0, draftKey: d[OWN + '.active'] === undefined ? 'removed' : 'STILL THERE', copyHoldsDraft: !!(copy && copy.state.active && copy.state.active.id === 'w_phone'), hadActive: Store._hadActive };
    const back = Store.restoreSnapshot(copy.key), d2 = dump();
    a.undo = { back, log: ids(S) === oldIds, onScreen: S.active ? S.active.id : null, storedDraft: d2[OWN + '.active'] ? JSON.parse(d2[OWN + '.active']).id : null };
    out.X = a;
  }

  if (wantR) {
    out.R = [];
    const demo = JSON.parse(base['gymlog.v2']), DAMAGED = JSON.stringify(demo).slice(0, 30000);
    const backup = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: demo.sessions.slice(0, 5), templates: demo.templates });
    const copyKey = JSON.stringify({ at: Date.now() - 86400000, reason: 'before import', state: Object.assign({}, demo, { sessions: demo.sessions.slice(0, 8) }) });
    for (const [what, act] of [['Import a backup file', 'app:recoverImport'], ['Restore safety copy', 'app:recoverSnap']]) {
      for (const roomAtLaunch of [100, null]) {
        const stor = { [OWN]: DAMAGED, [OWN + '.snapshot']: copyKey }; if (OWN !== 'gymlog.v2') stor['gymlog.v2'] = base['gymlog.v2'];
        put(stor); setCap(roomAtLaunch); load();
        const aside = Store.loadFailed && Store.loadFailed.key;
        document.querySelectorAll('.sheet-wrap, .sheet, .backdrop, .toast, .dialog').forEach(x => x.remove());
        App.recover();
        const sheet = Array.from(document.querySelectorAll('.sheet')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).pop() || '';
        out.R.push({ what, act, roomAtLaunch, failed: !!Store.loadFailed, aside: aside || null, sheet, pending: true });
        window.__r = window.__r || []; window.__r.push({ DAMAGED, backup });
        break;                      // the taps are done from outside (they are async); one state at a time, see below
      }
    }
    window.__st4r = { put, load, setCap, dump, DAMAGED, backup, copyKey, base };
  }
  return out;
}, [OWN, V1, live, want('A'), want('L'), want('X'), want('R')]);

if (want('A')) {
  console.log('A. three texts aside already, a fourth unreadable text in the copies key');
  let lost = 0, half = 0, warn = 0, other = 0;
  for (const a of res.A) {
    console.log('   ' + a.name + ' (' + a.tried + ' room values)');
    a.runs.forEach(r => { console.log('      ' + r); if (/LOST/.test(r)) lost++; if (/NO COPY BUT KEYS CHANGED/.test(r)) half++; if (/WARNING IS ON/.test(r)) warn++; if (/OTHER|CHANGED;|not readable|stale/.test(r)) other++; });
    a.blocked.forEach(r => { console.log('      ' + r); if (/LOST/.test(r)) lost++; if (/NO COPY BUT KEYS CHANGED/.test(r)) half++; if (/WARNING IS ON/.test(r)) warn++; });
    console.log('      the same text once more in the key: ' + JSON.stringify(a.twice));
    ok(a.twice.r2 === true && a.twice.place3 === 'third + fourth, once', a.name + ': the same text arriving again is not put aside twice, and a copy is made', a.twice);
  }
  ok(lost === 0, 'none of the four texts is ever lost (places 1 and 2 as they were, the fourth in the key or behind the third)', lost);
  ok(half === 0, 'a copy that cannot be made leaves every key as it was', half);
  ok(warn === 0, 'a copy write that fails does not switch on a storage warning', warn);
  ok(other === 0, 'no other outcome', other);
  for (const x of res.A2) { console.log('   a text in place' + x.k + ' only: ' + JSON.stringify(x)); ok(x.flag === true && x.bytes > 600 && /Delete safety copies/.test(x.row) && /cannot be read/.test(x.row) && x.made === true && x.still && x.gone, 'place' + x.k + ' only: copiesUnreadable, snapshotBytes and the Data screen row know it; a copy can still be made; "Delete safety copies" removes it', x); }
  if (live) { console.log('   the preview\'s places aside, seen from the app: ' + JSON.stringify(res.A3)); ok(res.A3.info && res.A3.info.unreadable === true && res.A3.info.damaged === 1 && res.A3.bytes > 800 && res.A3.left.length === 0, '"Delete the preview\'s data" knows the texts in the preview\'s places 2 and 3 and removes every key of the preview', res.A3); }
}
if (want('L')) {
  console.log('L. Replace with a backup in the first version\'s format (' + res.L.tried + ' room values; outcome changes at ' + res.L.edges.join(', ') + ')');
  console.log('      ' + res.L.runs.join(' | '));
  res.L.bad.forEach(m => console.log('      PROBLEM ' + m));
  ok(res.L.bad.length === 0, 'refused: nothing changed in storage or in memory, the old log\'s profile, settings, meta and pinned lifts included; gone through: stored, the phone\'s workout in progress kept and stored, the old log in a safety copy', res.L.bad.slice(0, 3));
  ok(res.L.runs.every(r => /^(no copy|rolled back|went through) /.test(r)), 'only three outcomes: no copy, rolled back, went through', res.L.runs);
  res.Lmerge.forEach(m => { console.log('   Merge, room ' + m.slack + ': ' + m.kind + (m.bad.length ? ' PROBLEM ' + m.bad.join('; ') : '')); });
  ok(res.Lmerge.every(m => m.bad.length === 0), 'Merge of such a backup: stored when it says so; on a full phone stored:false, the stored log untouched, the warning on', res.Lmerge.filter(m => m.bad.length));
}
if (want('X')) {
  console.log('X. reset with a workout in progress, then undo: ' + JSON.stringify(res.X));
  ok(res.X.snap === true && res.X.stored === true && res.X.memEmpty && res.X.storedEmpty && res.X.draftKey === 'removed' && res.X.copyHoldsDraft && res.X.hadActive === false, 'the reset empties log and draft key; the safety copy holds the log with the workout in progress');
  ok(res.X.undo.back === true && res.X.undo.log && res.X.undo.onScreen === 'w_phone' && res.X.undo.storedDraft === 'w_phone', 'undo brings back the log and the workout in progress (memory and storage)', res.X.undo);
}
if (want('R')) {
  console.log('R. the stored log cannot be read and there was no room to keep it aside at launch');
  for (const [what, act] of [['Import a backup file', 'app:recoverImport'], ['Restore safety copy', 'app:recoverSnap']]) {
    for (const [roomAtLaunch, roomLater] of [[100, 40000], [100, 'same'], [null, null]]) {
      const st = await t.eval(([OWN, roomAtLaunch, roomLater]) => {
        const h = window.__st4r, stor = { [OWN]: h.DAMAGED, [OWN + '.snapshot']: h.copyKey }; if (OWN !== 'gymlog.v2') stor['gymlog.v2'] = h.base['gymlog.v2'];
        h.put(stor); h.setCap(roomAtLaunch);
        Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._draftHeld = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store._foundAt = undefined; Store.load();
        if (roomLater !== 'same') h.setCap(roomLater);          // 40000: by the time of the tap the damaged text (30000) could be kept aside; 'same': the phone stays as full as it was
        document.querySelectorAll('.toast').forEach(x => x.remove());
        while (Router.overlays().length) { const before = Router.overlays().length; try { Router.overlays()[before - 1].close(); } catch (e) {} if (Router.overlays().length === before) break; }
        Files.pickText = async () => h.backup;
        App.recover();
        const sheet = Array.from(document.querySelectorAll('.sheet')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).pop() || '';
        return { failed: !!Store.loadFailed, aside: (Store.loadFailed && Store.loadFailed.key) || null, sheet };
      }, [OWN, roomAtLaunch, roomLater]);
      await t.wait(500);
      await t.eval((act) => { const all = document.querySelectorAll('[data-act="' + act + '"]'); all[all.length - 1].click(); }, act);
      await t.wait(1100);
      const after = await t.eval(([OWN]) => { const h = window.__st4r, d = h.dump(); h.setCap(null);
        return { failed: !!Store.loadFailed, n: S.sessions.length, damagedIn: Object.keys(d).filter(k => d[k] === h.DAMAGED), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()), dialog: Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | ') }; }, [OWN]);
      console.log('   ' + what + ', ' + (roomAtLaunch == null ? 'plenty of room at launch' : 'room ' + roomAtLaunch + ' at launch, ' + (roomLater === 'same' ? 'the phone stays that full' : 'room ' + roomLater + ' by the time of the tap')) + ': kept aside at launch: ' + (st.aside ? 'yes' : 'NO') + '; the sheet says: ' + JSON.stringify(st.sheet.slice(0, 190)));
      console.log('      after the tap: ' + JSON.stringify(after));
      const told = /erase|deleted|replace|lost|kept aside|Copy the damaged data first/i.test(st.sheet.replace(/Copy the damaged data \(for support\)/, '')) || /erase|damaged/i.test(after.dialog);
      ok(st.failed, what + ': the app waits for a choice');
      if (roomAtLaunch == null) ok(st.aside && after.damagedIn.length === 1 && !after.failed, what + ' (control, room at launch): the damaged text was kept aside and is still there afterwards', after);
      else ok(after.damagedIn.length > 0 || told, what + (roomLater === 'same' ? ' (phone stays full)' : ' (room by then)') + ': the damaged text is still on the phone afterwards, or the owner was told that this choice erases it (as "Start fresh" tells)', { damagedIn: after.damagedIn, toasts: after.toasts, dialog: after.dialog });
      if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true);
    }
  }
}
// R2: the same with a REAL launch on a full phone (the limit is in place before the app starts) and real taps
if (want('R2')) {
  console.log('R2. a real launch: the stored log is damaged and the phone is full (100 characters of room), then a tap on the sheet');
  const { urlFor } = await import('./harness.mjs');
  const demo = JSON.parse(seed['gymlog.v2']), DAMAGED = JSON.stringify(demo).slice(0, 30000);
  const backup = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: demo.sessions.slice(0, 5), templates: demo.templates });
  const copyKey = JSON.stringify({ at: Date.now() - 86400000, reason: 'before import', state: Object.assign({}, demo, { sessions: demo.sessions.slice(0, 8) }) });
  await t.page.goto('about:blank');
  for (const [what, act] of [['Restore safety copy', 'app:recoverSnap'], ['Import a backup file', 'app:recoverImport']]) {
    const p = await t.ctx.newPage(); const perr = []; p.on('pageerror', e => perr.push(String(e)));
    await p.addInitScript(([OWN, DAMAGED, copyKey, appLog]) => {
      if (location.protocol === 'about:') return;
      const orig = Storage.prototype.setItem;
      localStorage.clear(); if (OWN !== 'gymlog.v2') orig.call(localStorage, 'gymlog.v2', appLog);
      orig.call(localStorage, OWN, DAMAGED); orig.call(localStorage, OWN + '.snapshot', copyKey);
      const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
      const cap = total() + 100;
      Storage.prototype.setItem = function (k, v) {
        if (this !== localStorage) return orig.call(this, k, v);
        const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
        if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
        return orig.call(this, k, v);
      };
    }, [OWN, DAMAGED, copyKey, seed['gymlog.v2']]);
    await p.goto(await urlFor(FILE)); await p.waitForTimeout(1500);
    const st = await p.evaluate(([DAMAGED, backup]) => { Files.pickText = async () => backup; const d = {}; for (let i = 0; i < localStorage.length; i++) d[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
      return { failed: !!Store.loadFailed, aside: (Store.loadFailed && Store.loadFailed.key) || null, damagedIn: Object.keys(d).filter(k => d[k] === DAMAGED), sheet: Array.from(document.querySelectorAll('.sheet')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).pop() || '' }; }, [DAMAGED, backup]);
    await p.click('[data-act="app:recoverFresh"]'); await p.waitForTimeout(600);
    const fresh = await t.dialogText(p); await t.confirm(false, p); await p.waitForTimeout(400);
    await p.click('[data-act="' + act + '"]'); await p.waitForTimeout(1200);
    const after = await p.evaluate(([DAMAGED]) => { const d = {}; for (let i = 0; i < localStorage.length; i++) d[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
      return { failed: !!Store.loadFailed, n: S.sessions.length, keys: Object.keys(d).map(k => k + ':' + d[k].length), damagedIn: Object.keys(d).filter(k => d[k] === DAMAGED), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()), dialog: Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | ') }; }, [DAMAGED]);
    console.log('   at launch: waiting for a choice ' + st.failed + ', kept aside ' + (st.aside ? 'yes' : 'NO') + ', the damaged text is in ' + JSON.stringify(st.damagedIn));
    console.log('   the sheet: ' + JSON.stringify(st.sheet.slice(0, 230)));
    console.log('   "Start fresh" would ask: ' + JSON.stringify(fresh));
    console.log('   after "' + what + '": ' + JSON.stringify(after));
    ok(st.failed && !st.aside && st.damagedIn.join() === OWN, what + ': at launch the damaged text is only in the log key (no room to keep it aside)', st);
    ok(/erase/.test(fresh || ''), what + ': "Start fresh" says that it will erase the unreadable data', fresh);
    ok(after.damagedIn.length > 0 || /erase|damaged/i.test(after.dialog), what + ': the damaged text is still on the phone afterwards, or the owner was told that this choice erases it', { damagedIn: after.damagedIn, toasts: after.toasts, dialog: after.dialog });
    ok(perr.length === 0, what + ': no page errors', perr.slice(0, 2));
    await p.close();
  }
}
// (the harness page is sent to about:blank in R2 so that it does not answer storage events: its own start script then cannot read storage there)
const other = t.errors.filter(e => !/quota|store\.write|store\.parse|copies\.aside|store\.back|pvseen|Access is denied for this document/i.test(e));
ok(other.length === 0, 'no other errors', other.slice(0, 3));
await t.close();
done('qa-st4-04-aside-legacy-recover' + (live ? ' (live)' : ''));
