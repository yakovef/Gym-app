// qa-st3-02: Store.applyImport (Replace, and a backup taken whole on a phone that is not set up) under a real size
// cap, at every free-room value around the points where the outcome changes (found by bisection, then every single
// character from 30 below to 30 above). test-import-full.mjs has one room value per case; this is the sweep.
// Phone: no / a workout in progress (small, big), half-written forms, an earlier copy, copies of an earlier build,
// unreadable text in the copies key. Backup: smaller / bigger than the log, with no / a small / a big workout in progress.
//   refused ("not enough room … nothing was changed" or "safety copy")  -> every key byte for byte, the same S object,
//        the same flags; then, with room, an ordinary save must store the OLD log and leave the stored draft alone
//   went through -> stored log = backup (also after a relaunch), the phone's workout in progress in memory AND
//        stored, a safety copy that holds the old log
//   anything else (no error but not stored) is a problem
//   node tools/qa-st3-02-replace-room.mjs [--live] [--v]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live'), V = process.argv.includes('--v');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });

const res = await t.eval(([OWN, BUDGET]) => {
  const T0 = Date.now();
  let cap = null; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  const setCap = (n) => { cap = n == null ? null : total() + n; };
  window.__cap = setCap;
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  const put = (d) => { cap = null; localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]); };
  const load = () => { Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store._foundAt = undefined; Store.load(); };
  window.__put = put; window.__load = load; window.__dump = dump;
  const flags = () => ({ quotaHit: Store.quotaHit, lastWriteOk: Store.lastWriteOk, storageOk: Store.storageOk, unread: !!Store._unread, loadFailed: !!Store.loadFailed, dirty: Store.dirty(), banner: (document.getElementById('sys-banner') || {}).innerText || '' });
  const changed = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]);
  const ids = (st) => (st.sessions || []).map(x => x.id).join();
  const isForm = (k) => k.indexOf(OWN + '.trdraft') === 0 || k.indexOf(OWN + '.draft.') === 0;
  const mkDraft = (tag, big) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, notes: big ? 'n'.repeat(big) : '', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7, done: true }, { w: 0, r: 6 }] }, { exId: 'squat', sets: [{ w: 60, r: 5, done: true }] }] });
  const base = dump(); window.__base = base;
  put(base); load();
  const demo = JSON.parse(Backup.json()); delete demo.active;
  const sample = JSON.stringify(demo.sessions[demo.sessions.length - 1]);
  const clones = (n) => Array.from({ length: n }, (_, i) => Object.assign(JSON.parse(sample), { id: 'big_' + i, date: '2025-' + String(1 + (i % 12)).padStart(2, '0') + '-' + String(1 + (i % 27)).padStart(2, '0') }));
  const backup = (kind, draft) => { const o = JSON.parse(JSON.stringify(demo)); if (kind === 'small') o.sessions = o.sessions.slice(0, 10); else o.sessions = o.sessions.concat(clones(70)); if (draft) o.active = mkDraft('backup', draft === 'big' ? 4000 : 0); return JSON.stringify(o); };
  const BK = { 'smaller backup': backup('small'), 'bigger backup': backup('big'), 'bigger backup with a workout in progress': backup('big', 'small'), 'bigger backup with a BIG workout in progress': backup('big', 'big'), 'smaller backup with a BIG workout in progress': backup('small', 'big') };
  const forms = () => { orig.call(localStorage, OWN + '.trdraft', JSON.stringify({ v: 1, items: [{ id: 'tpl_x', isNew: true, draft: { name: 'Half written routine', ex: [{ exId: 'pullup', sets: 3 }] }, at: 1 }] })); orig.call(localStorage, OWN + '.draft.manual', JSON.stringify({ name: 'typed in by hand', rows: 'x'.repeat(700) })); };
  const PH = {
    'log only': () => {},
    'workout in progress, half-written forms, an earlier copy': () => { Store.snapshot('before reset'); S.settings.restSec = 77; Store.commit(); Store.flush(); S.active = mkDraft('phone'); Store.flushActive(); forms(); },
    'BIG workout in progress, half-written forms': () => { S.active = mkDraft('phone', 3000); Store.flushActive(); forms(); },
    'workout in progress, copies of an earlier build (one key each)': () => {
      const st = JSON.parse(Backup.json()); st.sessions = st.sessions.slice(0, 20);
      orig.call(localStorage, OWN + '.snapshot', JSON.stringify({ at: Date.now() - 86400000, reason: 'before import', state: st }));
      orig.call(localStorage, OWN + '.snapshot.reset', JSON.stringify({ at: Date.now() - 2 * 86400000, reason: 'before reset', state: Object.assign({}, st, { sessions: st.sessions.slice(0, 5) }) }));
      S.active = mkDraft('phone'); Store.flushActive(); },
    'unreadable text in the copies key and an older text put aside, half-written forms': () => { orig.call(localStorage, OWN + '.snapshots', '{"v":9,"what":"' + 'u'.repeat(900) + '"'); orig.call(localStorage, OWN + '.snapshots.unreadable', 'OLDER ' + 'o'.repeat(500)); forms(); },
  };
  const out = { cases: [], done: 0, skipped: 0, ms: 0 };

  const once = (start, text, mode, slack, pristine, copies0) => {
    put(start); load(); try { App.updateChrome(); } catch (e) {}
    const noErr = (st) => { const c = Object.assign({}, st); c.meta = Object.assign({}, st.meta, { errors: [] }); return canon(c); };
    const before = dump(), S0 = S, mem0 = canon(S), memNoErr0 = noErr(S), act0 = S.active ? JSON.stringify(S.active) : null, f0 = flags(), oldIds = ids(S), hadLog = !!S.sessions.length;
    // a first screen with a workout in progress is "used": any save stores it (the first-write rule), also the look that an import takes first
    const firstWrite = pristine && !!act0;
    const parsed = Store.parseImport(text), wantIds = ids(parsed.state), bDraft = parsed.state.active ? parsed.state.active.id : null;
    setCap(slack);
    let r = null, err = null; try { r = Store.applyImport(parsed, mode); } catch (e) { err = String((e && e.message) || e); }
    const after = dump(), ch = changed(before, after), bad = [], notes = [];
    let kind;
    if (err) {
      kind = (/not enough room/.test(err) && /nothing was changed/.test(err)) ? 'rolled back' : /safety copy/.test(err) ? 'no copy' : 'ERROR ' + err.slice(0, 70);
      if (kind[0] === 'E') bad.push('unexpected error: ' + err.slice(0, 90));
      const emptyFirst = (txt) => { try { const o = JSON.parse(txt); return !o.sessions.length && !o.templates.length && !o.profile.onboarded; } catch (e) { return false; } };
      if (firstWrite && ch.length === 1 && ch[0] === OWN && before[OWN] === undefined && emptyFirst(after[OWN])) notes.push('the empty first-screen state was stored by the look the import takes first (first-write rule), then the import was refused');
      else if (ch.length) bad.push('REFUSED, BUT STORAGE CHANGED: ' + ch.join(', '));
      if (S !== S0) bad.push('refused, but S is another object');
      if (canon(S) !== mem0) { if (firstWrite && noErr(S) === memNoErr0) notes.push('the failed first write left an entry in meta.errors'); else bad.push('REFUSED, BUT THE LOG IN MEMORY CHANGED'); }
      if ((S.active ? JSON.stringify(S.active) : null) !== act0) bad.push('REFUSED, BUT THE WORKOUT IN PROGRESS IN MEMORY CHANGED');
      const f1 = flags();
      if (firstWrite) { if (f1.storageOk !== f0.storageOk || f1.loadFailed !== f0.loadFailed) bad.push('flags differ (first screen with a workout in progress): ' + JSON.stringify(f1)); }
      else if (kind === 'rolled back' && JSON.stringify(f1) !== JSON.stringify(f0)) bad.push('rolled back, but flags differ: ' + JSON.stringify(f1) + ' was ' + JSON.stringify(f0));
      if (kind === 'no copy' && !firstWrite) { const a = Object.assign({}, f1, { quotaHit: f0.quotaHit, banner: f0.banner }); if (JSON.stringify(a) !== JSON.stringify(f0)) bad.push('no copy, flags differ: ' + JSON.stringify(f1) + ' was ' + JSON.stringify(f0)); }
      // the next ordinary save, with room again
      cap = null;
      if (pristine) { S.profile.onboarded = true; S.profile.name = 'Me'; } else S.settings.restSec = S.settings.restSec === 91 ? 92 : 91;
      Store.commit(); const fl = Store.flush(), fa = S.active ? Store.flushActive() : true;
      const m = Object.assign({}, S); delete m.active;
      if (!fl || localStorage.getItem(OWN) !== JSON.stringify(m)) bad.push('the next save did not store the log that is in memory');
      if (ids(JSON.parse(localStorage.getItem(OWN) || '{}')) !== oldIds) bad.push('THE NEXT SAVE WROTE ANOTHER LOG THAN THE OLD ONE');
      if (!fa || localStorage.getItem(OWN + '.active') !== (before[OWN + '.active'] === undefined ? null : before[OWN + '.active'])) bad.push('THE STORED WORKOUT IN PROGRESS IS NOT WHAT IT WAS after the next save');
      const now = dump(); for (const k of Object.keys(before)) if (isForm(k) && now[k] !== before[k]) bad.push('a half-written form is not what it was: ' + k);
    } else {
      kind = r && r.stored === true ? 'went through' : 'IN MEMORY ONLY';
      if (!r || r.stored !== true) bad.push('NO ERROR, BUT NOT STORED (stored:' + (r && r.stored) + ', quotaHit ' + Store.quotaHit + ')');
      let L = null; try { L = JSON.parse(after[OWN]); } catch (e) {}
      if (!L || ids(L) !== wantIds) bad.push('RETURNED, BUT THE STORED LOG IS NOT THE BACKUP');
      if (ids(S) !== wantIds) bad.push('the log in memory is not the backup');
      if (act0) {
        if (JSON.stringify(S.active) !== act0) bad.push('THE PHONE\'S WORKOUT IN PROGRESS IS NOT THE ONE IN MEMORY');
        if (after[OWN + '.active'] !== act0) bad.push('THE PHONE\'S WORKOUT IN PROGRESS IS NOT THE STORED ONE (stored: ' + (after[OWN + '.active'] ? JSON.parse(after[OWN + '.active']).id : 'none') + ')');
      } else if (bDraft) {
        if (!S.active || S.active.id !== bDraft) bad.push('the backup\'s workout in progress is not in memory');
        if (!after[OWN + '.active']) notes.push('the backup\'s workout in progress is in memory but not stored');
      }
      if (Object.keys(after).some(isForm)) notes.push('half-written forms of the old log are still stored');
      cap = null; load();                                             // a relaunch
      const copies1 = Store.getSnapshots();
      if (ids(S) !== wantIds) bad.push('AFTER A RELAUNCH THE LOG IS NOT THE BACKUP');
      if (act0 && (S.active ? JSON.stringify(S.active) : null) !== act0) bad.push('AFTER A RELAUNCH THE PHONE\'S WORKOUT IN PROGRESS IS GONE OR ANOTHER ONE');
      if (hadLog && !copies1.some(c => ids(c.state) === oldIds && (c.state.active ? JSON.stringify(c.state.active) : null) === act0)) bad.push('NO SAFETY COPY HOLDS THE OLD LOG' + (act0 ? ' WITH ITS WORKOUT IN PROGRESS' : ''));
      const have = new Set(copies1.map(c => canon(c.state))); let gone = 0; copies0.forEach(x => { if (!have.has(x)) gone++; }); if (gone) bad.push(gone + ' earlier safety cop' + (gone === 1 ? 'y is' : 'ies are') + ' gone');
      for (const k of [OWN + '.snapshots', OWN + '.snapshots.unreadable']) if (before[k] && !/^\{"v":1,/.test(before[k])) { const txts = [after[OWN + '.snapshots'], after[OWN + '.snapshots.unreadable']]; if (!txts.includes(before[k])) notes.push('unreadable text that was in ' + k.slice(OWN.length) + ' is in no key any more'); }
    }
    out.done++;
    return { slack, kind, bad, notes };
  };

  const sweep = (name, start, text, mode, pristine, hi) => {
    if (Date.now() - T0 > BUDGET) { out.skipped++; return; }
    const kindAt = new Map(), all = [];
    put(start); load(); const copies0 = Store.getSnapshots().map(c => canon(c.state));
    const at = (s) => { if (!kindAt.has(s)) { const x = once(start, text, mode, s, pristine, copies0); kindAt.set(s, x.kind); all.push(x); } return kindAt.get(s); };
    // bisection for every change of outcome between 0 and hi
    const find = (lo, hi2) => { const a = at(lo), b = at(hi2); if (a === b) return []; if (hi2 - lo <= 1) return [hi2]; const mid = (lo + hi2) >> 1; return find(lo, mid).concat(find(mid, hi2)); };
    const edges = find(0, hi);
    for (const e of edges) for (let s = Math.max(0, e - 30); s <= e + 30; s++) at(s);
    for (const s of [1, 7, 60, 333, 2000, 9000, 30000, 70000]) if (s < hi) at(s);
    all.sort((a, b) => a.slack - b.slack);
    const runs = []; for (const x of all) { const l = runs[runs.length - 1]; if (l && l.kind === x.kind) l.to = x.slack; else runs.push({ kind: x.kind, from: x.slack, to: x.slack }); }
    const bad = new Map(), notes = new Map();
    all.forEach(x => { x.bad.forEach(m => { if (!bad.has(m)) bad.set(m, []); bad.get(m).push(x.slack); }); x.notes.forEach(m => { if (!notes.has(m)) notes.set(m, []); notes.get(m).push(x.slack); }); });
    const rng = (l) => l.length > 6 ? l.slice(0, 3).join(',') + ' … ' + l.slice(-2).join(',') + ' (' + l.length + ' values)' : l.join(',');
    const rb = runs.find(r => r.kind === 'rolled back');
    out.cases.push({ name, tried: all.length, edges, rolledAt: rb ? (rb.from + rb.to) >> 1 : null, runs: runs.map(r => r.kind + ' ' + r.from + (r.to !== r.from ? '..' + r.to : '')), bad: Array.from(bad, ([m, l]) => m + '  @ room ' + rng(l)), notes: Array.from(notes, ([m, l]) => m + '  @ room ' + rng(l)) });
  };

  for (const ph of Object.keys(PH)) for (const bk of Object.keys(BK)) {
    put(base); load(); PH[ph](); Store.flush(true);
    const start = dump(), need = BK[bk].length + start[OWN].length + 30000;
    sweep('Replace | phone: ' + ph + ' | ' + bk, start, BK[bk], 'replace', false, need);
  }
  // a phone that is not set up: nothing stored; and: nothing stored but a workout in progress
  const fresh = {}, freshDraft = { [OWN + '.active']: JSON.stringify(mkDraft('phone')) };
  for (const [pn, st] of [['not set up, nothing stored', fresh], ['not set up, only a workout in progress stored', freshDraft]])
    for (const mode of ['merge', 'replace']) for (const bk of ['bigger backup', 'bigger backup with a workout in progress'])
      sweep((mode === 'merge' ? 'Merge' : 'Replace') + ' on a phone that is ' + pn + ' | ' + bk, st, BK[bk], mode, true, BK[bk].length + 40000);

  // a 'change' listener that saves during the attempt (none of the app's own listeners does): the roll-back must still be exact
  {
    put(base); load(); PH['workout in progress, half-written forms, an earlier copy'](); Store.flush(true);
    const start = dump();
    let on = true, calls = 0; Store.on(() => { if (!on) return; calls++; try { Store.flush(); Store.flushActive(); } catch (e) {} });
    const cs = out.cases.find(c => c.name === 'Replace | phone: workout in progress, half-written forms, an earlier copy | bigger backup with a workout in progress');
    put(start); load(); const copies0 = Store.getSnapshots().map(c => canon(c.state));
    const lo = once(start, BK['bigger backup with a workout in progress'], 'replace', cs && cs.rolledAt != null ? cs.rolledAt : 30000, false, copies0);
    on = false;
    out.listener = { calls, kind: lo.kind, bad: lo.bad };
  }
  cap = null; put(base); load();
  out.ms = Date.now() - T0;
  return out;
}, [OWN, 185000]);

let problems = 0, kinds = new Set();
for (const c of res.cases) {
  c.runs.forEach(r => kinds.add(r.replace(/ \d+(\.\.\d+)?$/, '')));
  if (V || c.bad.length || c.notes.length) {
    console.log('  ' + c.name + '  (' + c.tried + ' room values; outcome changes at ' + (c.edges.join(', ') || '-') + ')');
    console.log('      ' + c.runs.join(' | '));
    c.bad.forEach(m => console.log('      PROBLEM ' + m));
    c.notes.forEach(m => console.log('      note    ' + m));
  }
  problems += c.bad.length;
}
const tried = res.cases.reduce((n, c) => n + c.tried, 0);
console.log(`  ${res.cases.length} phone x backup cases, ${tried} imports tried in ${Math.round(res.ms / 1000)} s; outcomes seen: ${[...kinds].join(', ')}${res.skipped ? '; ' + res.skipped + ' cases NOT RUN (time budget)' : ''}`);
const has = (re) => res.cases.filter(c => c.bad.some(m => re.test(m))).length;
ok(has(/REFUSED, BUT STORAGE CHANGED/) === 0, 'a refused Replace leaves every storage key byte for byte as it was', has(/REFUSED, BUT STORAGE CHANGED/));
ok(has(/REFUSED, BUT THE (LOG|WORKOUT)|another object/) === 0, 'a refused Replace leaves the log object and the workout in progress in memory as they were');
ok(has(/flags differ/) === 0, 'after a refusal the Store flags are as before (quotaHit may stay on when not even the safety copy fitted)', has(/flags differ/));
ok(has(/next save|NEXT SAVE|STORED WORKOUT IN PROGRESS IS NOT|half-written form is not/) === 0, 'the next ordinary save after a refusal stores the old log with the new edit; the stored workout in progress and half-written forms are untouched');
ok(has(/NO ERROR, BUT NOT STORED/) === 0, 'no Replace returns without an error while the log is not stored', has(/NO ERROR, BUT NOT STORED/));
ok(has(/STORED LOG IS NOT|AFTER A RELAUNCH THE LOG|in memory is not the backup/) === 0, 'a Replace that went through is the stored log, also after a relaunch');
ok(has(/PHONE'S WORKOUT IN PROGRESS/) === 0, 'the workout in progress on the phone wins and is stored after a Replace that went through', has(/PHONE'S WORKOUT IN PROGRESS/));
ok(has(/NO SAFETY COPY|earlier safety cop/) === 0, 'after a Replace that went through a safety copy holds the old log, and every earlier copy is still there', has(/NO SAFETY COPY|earlier safety cop/));
ok(has(/unexpected error/) === 0, 'no other error', has(/unexpected error/));
ok(res.skipped === 0, 'every case was run inside the time budget', res.skipped + ' skipped');
console.log('  a listener that saves during the attempt: called ' + res.listener.calls + ' times, outcome "' + res.listener.kind + '"');
ok(res.listener.kind === 'rolled back' && res.listener.bad.length === 0, 'with a listener that flushes during the failed attempt the roll-back is still exact', res.listener);

// through the screen: a workout in progress on the phone, a bigger backup without one, room for the copy but not the log
{
  await t.eval(([OWN]) => {
    window.__put(window.__base); window.__load();
    S.active = sanitizeActive({ id: 'w_phone', name: 'In progress phone', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }] }] }); Store.flushActive(); Store.flush(true);
    Store._warnedAt = 0; Router.tab('home'); Router.go('data');
  }, [OWN]);
  await t.wait(800);
  const text = await t.eval(() => { const o = JSON.parse(Backup.json()); delete o.active; const s = JSON.stringify(o.sessions[0]); for (let i = 0; i < 70; i++) o.sessions.push(Object.assign(JSON.parse(s), { id: 'big_' + i })); return JSON.stringify(o); });
  const before = await t.dump();
  await t.eval(() => Act.run('pf:importPaste', document.body)); await t.wait(700);
  await t.eval((txt) => { const el = document.querySelector('#pf-paste'); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  await t.eval(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await t.wait(900);
  // room for the safety copy plus 3000 characters; the backup needs about 60000 more than the log
  const room = await t.eval(([OWN]) => { const d = window.__dump(); Store.snapshot('dry run'); const n = (localStorage.getItem(OWN + '.snapshots') || '').length + (OWN + '.snapshots').length; window.__put(d); return n + 3000; }, [OWN]);
  await t.eval((n) => window.__cap(n), room);
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await t.wait(700);
  await t.confirm(true); await t.wait(1200);
  const dlg = (await t.dialogText() || '').replace(/\s+/g, ' '), toasts = await t.toasts();
  const after = await t.dump();
  console.log('  through the screen (workout in progress on the phone, room ' + room + '): dialog ' + JSON.stringify(dlg) + '; toasts ' + JSON.stringify(toasts));
  ok(/Nothing was replaced/.test(dlg) && /nothing was changed/.test(dlg), 'the screen says "Nothing was replaced … nothing was changed"', dlg);
  ok(Object.keys({ ...before, ...after }).every(k => before[k] === after[k]), 'and no key changed');
  ok(!toasts.some(x => /may not be saved|Restored/.test(x)), 'and no other line contradicts it (no "Storage is full — your latest changes may not be saved", no "Restored")', toasts);
  const banner = await t.eval(() => (document.getElementById('sys-banner') || {}).innerText || '');
  ok(!banner, 'no storage banner stays behind', banner);
}
ok(t.errors.filter(e => !/quota|store\.write/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota|store\.write/i.test(e)).slice(0, 3));
await t.close();
done('qa-st3-02-replace-room' + (live ? ' (live)' : ''));
