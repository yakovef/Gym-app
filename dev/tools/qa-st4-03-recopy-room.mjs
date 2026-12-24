// qa-st4-03: "Copy my log again" (Store.recopyLive, preview build only) under a counted limit, at every free-room value
// around each change of outcome (bisection, then every character from 30 below to 30 above), as qa-st3-02 does for Replace.
// Preview: plain / a workout in progress + half-written forms + an earlier copy + a look of its own / unreadable text
// in the copies key and an older text aside. App's log by now: bigger (30 more workouts, a rename) / smaller (10 workouts).
//   refused -> every key byte for byte, the same S object, the same flags, recopyWhy 'nocopy' | 'noroom';
//              then, with room, an ordinary save stores the OLD log and leaves the stored workout in progress alone
//   went through -> stored log = the app's log with the preview's look, also after a relaunch; a safety copy holds the old
//              log WITH its workout in progress; the draft key and half-written forms are gone; the record is up to date;
//              the next workout is stored and removed correctly; the app's keys untouched
//  Also: storage blocked altogether (a non-quota error) at each write; twice in a row; undo.
//   node tools/qa-st4-03-recopy-room.mjs [--v]
import { boot, ok, done, seedOf, PREVIEW } from './qa-data-lib.mjs';
const V = process.argv.includes('--v');
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });

const res = await t.eval(([BUDGET]) => {
  const T0 = Date.now(), OWN = 'gymlog.next', APP = 'gymlog.v2';
  let cap = null, block = null; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  let writes = 0;
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage) return orig.call(this, k, v);
    if (block && block(k, ++writes)) { const e = new Error('The operation is insecure.'); e.name = 'SecurityError'; throw e; }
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
  const flags = () => ({ quotaHit: Store.quotaHit, lastWriteOk: Store.lastWriteOk, storageOk: Store.storageOk, unread: !!Store._unread, loadFailed: !!Store.loadFailed, dirty: Store.dirty(), hadActive: Store._hadActive, banner: (document.getElementById('sys-banner') || {}).innerText || '' });
  const changed = (a, b) => Object.keys(Object.assign({}, a, b)).filter(k => a[k] !== b[k]);
  const ids = (st) => (st.sessions || []).map(x => x.id).join();
  const isForm = (k) => k.indexOf(OWN + '.trdraft') === 0 || k.indexOf(OWN + '.draft.') === 0;
  const mkDraft = (tag, big) => sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, notes: big ? 'n'.repeat(big) : '', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7, done: true }, { w: 0, r: 6 }] }] });
  const base = dump();
  const appLog = JSON.parse(base[APP]);
  const sample = JSON.stringify(appLog.sessions[appLog.sessions.length - 1]);
  const APPS = {
    'the app\'s log is bigger by now (30 more workouts, a rename)': (() => { const o = JSON.parse(base[APP]); o.templates[0].name = 'Renamed in the app'; for (let i = 0; i < 30; i++) o.sessions.push(Object.assign(JSON.parse(sample), { id: 'app_new_' + i, date: '2026-12-' + String(1 + (i % 20)).padStart(2, '0') })); return JSON.stringify(o); })(),
    'the app\'s log is smaller by now (10 workouts)': (() => { const o = JSON.parse(base[APP]); o.sessions = o.sessions.slice(0, 10); o.templates[0].name = 'Renamed in the app'; return JSON.stringify(o); })(),
  };
  const forms = () => { orig.call(localStorage, OWN + '.trdraft', JSON.stringify({ v: 1, items: [{ id: 'tpl_x', isNew: true, draft: { name: 'Half written routine', ex: [{ exId: 'pullup', sets: 3 }] }, at: 1 }] })); orig.call(localStorage, OWN + '.draft.manual', JSON.stringify({ name: 'typed in by hand', rows: 'x'.repeat(700) })); };
  const PH = {
    'plain': () => { S.sessions.push(Object.assign(JSON.parse(sample), { id: 'pv_only_1', date: '2026-12-22' })); Store.commit(); },
    'a workout in progress, half-written forms, an earlier copy, a look of its own': () => { Store.snapshot('before reset'); S.sessions.push(Object.assign(JSON.parse(sample), { id: 'pv_only_1', date: '2026-12-22' })); S.settings.theme = 'night'; S.settings.accent = 'autumn'; Store.commit(); Store.flush(); S.active = mkDraft('pv', 2500); Store.flushActive(); forms(); },
    'unreadable text in the copies key and an older text aside, a workout in progress': () => { orig.call(localStorage, OWN + '.snapshots', '{"v":9,"what":"' + 'u'.repeat(900) + '"'); orig.call(localStorage, OWN + '.snapshots.unreadable', 'OLDER ' + 'o'.repeat(500)); S.sessions.push(Object.assign(JSON.parse(sample), { id: 'pv_only_1', date: '2026-12-22' })); Store.commit(); Store.flush(); S.active = mkDraft('pv'); Store.flushActive(); },
  };
  const out = { cases: [], done: 0, skipped: 0 };

  const once = (start, slack, blocker) => {
    put(start); load();
    const before = dump(), S0 = S, mem0 = canon(S), act0 = S.active ? JSON.stringify(S.active) : null, f0 = flags(), oldIds = ids(S), look0 = S.settings.theme + '/' + S.settings.accent;
    const wantIds = ids(normalizeState(JSON.parse(before[APP])));
    const copies0 = Store.getSnapshots().map(c => canon(c.state));
    const texts0 = [OWN + '.snapshots', OWN + '.snapshots.unreadable', OWN + '.snapshots.unreadable.2', OWN + '.snapshots.unreadable.3'].map(k => before[k]).filter(v => v && !/^\{"v":1,/.test(v));
    if (slack != null) setCap(slack);
    if (blocker) { writes = 0; block = blocker; }
    let r = null, err = null; try { r = Store.recopyLive(); } catch (e) { err = String((e && e.message) || e); }
    const why = Store.recopyWhy; block = null;
    const after = dump(), ch = changed(before, after), bad = [], notes = [];
    let kind;
    if (err) { kind = 'THREW'; bad.push('recopyLive threw: ' + err.slice(0, 80)); }
    else if (r !== true) {
      kind = 'refused (' + why + ')';
      if (why !== 'nocopy' && why !== 'noroom') bad.push('refused with recopyWhy "' + why + '"');
      if (ch.length) bad.push('REFUSED, BUT STORAGE CHANGED: ' + ch.join(', '));
      if (S !== S0) bad.push('refused, but S is another object');
      if (canon(S) !== mem0) bad.push('REFUSED, BUT THE LOG IN MEMORY CHANGED');
      if ((S.active ? JSON.stringify(S.active) : null) !== act0) bad.push('REFUSED, BUT THE WORKOUT IN PROGRESS IN MEMORY CHANGED');
      const f1 = flags();
      if (!blocker && JSON.stringify(f1) !== JSON.stringify(f0)) bad.push('refused, but flags differ: ' + JSON.stringify(f1) + ' was ' + JSON.stringify(f0));
      if (blocker && JSON.stringify(Object.assign({}, f1, { storageOk: true, banner: '' })) !== JSON.stringify(Object.assign({}, f0, { banner: '' }))) bad.push('blocked, flags differ in more than storageOk: ' + JSON.stringify(f1));
      cap = null;
      S.settings.restSec = S.settings.restSec === 91 ? 92 : 91; Store.commit(); const fl = Store.flush(), fa = S.active ? Store.flushActive() : true;
      const m = Object.assign({}, S); delete m.active;
      if (!fl || localStorage.getItem(OWN) !== JSON.stringify(m)) bad.push('the next save did not store the log that is in memory');
      if (ids(JSON.parse(localStorage.getItem(OWN) || '{}')) !== oldIds) bad.push('THE NEXT SAVE WROTE ANOTHER LOG THAN THE OLD ONE');
      if (!fa || localStorage.getItem(OWN + '.active') !== (before[OWN + '.active'] === undefined ? null : before[OWN + '.active'])) bad.push('THE STORED WORKOUT IN PROGRESS IS NOT WHAT IT WAS after the next save');
      const now = dump(); for (const k of Object.keys(before)) if ((isForm(k) || k === OWN + '.base' || k === APP) && now[k] !== before[k]) bad.push('not what it was: ' + k);
    } else {
      kind = 'went through';
      let L = null; try { L = JSON.parse(after[OWN]); } catch (e) {}
      if (!L || ids(L) !== wantIds) bad.push('RETURNED TRUE, BUT THE STORED LOG IS NOT THE APP\'S LOG');
      if (ids(S) !== wantIds) bad.push('the log in memory is not the app\'s log');
      if (L && L.settings.theme + '/' + L.settings.accent !== look0) bad.push('the stored look is not the preview\'s own (' + (L.settings.theme + '/' + L.settings.accent) + ', was ' + look0 + ')');
      if (L && !(L.meta.preview && L.meta.preview.sessions === L.sessions.length)) bad.push('meta.preview not set');
      if (S.active || after[OWN + '.active'] !== undefined) bad.push('a workout in progress is left (memory ' + !!S.active + ', stored ' + (after[OWN + '.active'] !== undefined) + ')');
      if (Object.keys(after).some(isForm)) bad.push('half-written forms of the old log are still stored');
      if (after[APP] !== before[APP]) bad.push('THE APP\'S LOG WAS WRITTEN');
      if (changed(before, after).some(k => k !== OWN && k.indexOf(OWN + '.') !== 0)) bad.push('a key outside gymlog.next was changed');
      if (Store._hadActive) bad.push('_hadActive is still set');
      if (Store.quotaHit || !Store.storageOk || (document.getElementById('sys-banner') || {}).innerText) notes.push('a storage warning is on after a copy that went through');
      // the record: everything that is the same in both logs has its entry
      let rec = null; try { rec = JSON.parse(after[OWN + '.base']); } catch (e) {}
      const liveN = normalizeState(JSON.parse(before[APP])); let miss = 0;
      for (const [list, key] of Store._PV_LISTS) for (const x of liveN[list]) { const v = rec && rec[list] ? rec[list][x[key]] : undefined; if (typeof v !== 'string' || v.split('@')[0] !== Store._fp(x)) miss++; }
      if (miss) notes.push('copied, but the record of what both logs have in common is not up to date (' + miss + ' items)');
      // the next workout
      cap = null;
      S.active = mkDraft('next'); const w1 = Store.flushActive(), st1 = localStorage.getItem(OWN + '.active');
      S.active = null; const w2 = Store.flushActive(), st2 = localStorage.getItem(OWN + '.active');
      if (!(w1 && st1 && JSON.parse(st1).id === 'w_next' && w2 && st2 === null)) bad.push('THE NEXT WORKOUT IS NOT STORED AND REMOVED CORRECTLY (' + [w1, !!st1, w2, st2 === null].join() + ')');
      load();                                             // a relaunch
      const copies1 = Store.getSnapshots();
      if (ids(S) !== wantIds) bad.push('AFTER A RELAUNCH THE LOG IS NOT THE APP\'S LOG');
      if (S.active) bad.push('after a relaunch a workout in progress is there');
      if (!copies1.some(c => c.reason === 'before copying again' && ids(c.state) === oldIds && (c.state.active ? JSON.stringify(c.state.active) : null) === act0)) bad.push('NO SAFETY COPY "before copying again" HOLDS THE OLD LOG' + (act0 ? ' WITH ITS WORKOUT IN PROGRESS' : ''));
      const have = new Set(copies1.map(c => canon(c.state))); let gone = 0; copies0.forEach(x => { if (!have.has(x)) gone++; }); if (gone) bad.push(gone + ' earlier safety cop' + (gone === 1 ? 'y is' : 'ies are') + ' gone');
      const now = dump(), all = Object.values(now); texts0.forEach(tx => { if (!all.some(v => v.indexOf(tx) >= 0)) bad.push('UNREADABLE TEXT THAT WAS KEPT IS IN NO KEY ANY MORE'); });
    }
    out.done++;
    return { slack, kind, bad, notes };
  };

  const sweep = (name, start, hi) => {
    if (Date.now() - T0 > BUDGET) { out.skipped++; return; }
    const kindAt = new Map(), all = [];
    const at = (s) => { if (!kindAt.has(s)) { const x = once(start, s); kindAt.set(s, x.kind); all.push(x); } return kindAt.get(s); };
    const find = (lo, hi2) => { const a = at(lo), b = at(hi2); if (a === b) return []; if (hi2 - lo <= 1) return [hi2]; const mid = (lo + hi2) >> 1; return find(lo, mid).concat(find(mid, hi2)); };
    const edges = find(0, hi);
    for (const e of edges) for (let s = Math.max(0, e - 30); s <= e + 30; s++) at(s);
    for (const s of [1, 7, 60, 333, 2000, 9000, 30000, 70000]) if (s < hi) at(s);
    all.sort((a, b) => a.slack - b.slack);
    const runs = []; for (const x of all) { const l = runs[runs.length - 1]; if (l && l.kind === x.kind) l.to = x.slack; else runs.push({ kind: x.kind, from: x.slack, to: x.slack }); }
    const bad = new Map(), notes = new Map();
    all.forEach(x => { x.bad.forEach(m => { if (!bad.has(m)) bad.set(m, []); bad.get(m).push(x.slack); }); x.notes.forEach(m => { if (!notes.has(m)) notes.set(m, []); notes.get(m).push(x.slack); }); });
    const rng = (l) => l.length > 6 ? l.slice(0, 3).join(',') + ' … ' + l.slice(-2).join(',') + ' (' + l.length + ' values)' : l.join(',');
    out.cases.push({ name, tried: all.length, edges, runs: runs.map(r => r.kind + ' ' + r.from + (r.to !== r.from ? '..' + r.to : '')), bad: Array.from(bad, ([m, l]) => m + '  @ room ' + rng(l)), notes: Array.from(notes, ([m, l]) => m + '  @ room ' + rng(l)) });
  };

  const starts = {};
  for (const ph of Object.keys(PH)) for (const ap of Object.keys(APPS)) {
    put(base); load(); PH[ph](); Store.flush(true);
    orig.call(localStorage, APP, APPS[ap]);
    const start = dump(); starts[ph + ' | ' + ap] = start;
    sweep(ph + ' | ' + ap, start, start[OWN].length + APPS[ap].length + 40000);
  }
  // storage blocked altogether (a non-quota error): at every write in turn, and at all of them
  out.blocked = [];
  { const start = starts['a workout in progress, half-written forms, an earlier copy, a look of its own | the app\'s log is bigger by now (30 more workouts, a rename)'];
    for (let n = 0; n <= 8; n++) { const x = once(start, null, n === 0 ? () => true : (k, i) => i === n); out.blocked.push({ at: n === 0 ? 'every write' : 'write ' + n, kind: x.kind, bad: x.bad, notes: x.notes }); } }
  // twice in a row, then undo the second and the first
  { const start = starts['a workout in progress, half-written forms, an earlier copy, a look of its own | the app\'s log is bigger by now (30 more workouts, a rename)'];
    put(start); load(); const old = ids(S), act = S.active.id;
    const a = Store.recopyLive(), fresh = ids(S), b = Store.recopyLive();
    const copies = Store.getSnapshots().map(c => c.reason + ':' + c.sessions + (c.state.active ? '+w' : ''));
    const c1 = Store.getSnapshots().find(c => c.reason === 'before copying again' && ids(c.state) === old);
    const u = c1 ? Store.restoreSnapshot(c1.key) : null;
    out.twice = { a, b, sameLog: ids(S) === old, copies, undo: u, back: ids(S) === old, activeBack: S.active ? S.active.id : null, storedActive: localStorage.getItem(OWN + '.active') ? JSON.parse(localStorage.getItem(OWN + '.active')).id : null, act, freshKept: Store.getSnapshots().some(c => ids(c.state) === fresh) }; }
  cap = null; put(base); load();
  window.__st4 = { put, load, setCap: (n) => setCap(n), off: () => { cap = null; }, start: starts['plain | the app\'s log is bigger by now (30 more workouts, a rename)'] };
  out.ms = Date.now() - T0;
  return out;
}, [170000]);

let kinds = new Set();
for (const c of res.cases) {
  c.runs.forEach(r => kinds.add(r.replace(/ \d+(\.\.\d+)?$/, '')));
  if (V || c.bad.length || c.notes.length) {
    console.log('  ' + c.name + '  (' + c.tried + ' room values; outcome changes at ' + (c.edges.join(', ') || '-') + ')');
    console.log('      ' + c.runs.join(' | '));
    c.bad.forEach(m => console.log('      PROBLEM ' + m));
    c.notes.forEach(m => console.log('      note    ' + m));
  }
}
const tried = res.cases.reduce((n, c) => n + c.tried, 0);
console.log(`  ${res.cases.length} preview x app cases, ${tried} copies tried in ${Math.round(res.ms / 1000)} s; outcomes seen: ${[...kinds].join(', ')}${res.skipped ? '; ' + res.skipped + ' cases NOT RUN (time budget)' : ''}`);
const has = (re) => res.cases.filter(c => c.bad.some(m => re.test(m))).length;
const note = (re) => res.cases.filter(c => c.notes.some(m => re.test(m))).length;
ok(has(/THREW|recopyWhy/) === 0, 'recopyLive never throws and always says why it refused');
ok(has(/REFUSED, BUT STORAGE CHANGED|not what it was/) === 0, 'a refused "Copy my log again" leaves every key byte for byte as it was (log, copies, workout in progress, forms, the record)', has(/REFUSED, BUT STORAGE CHANGED/));
ok(has(/REFUSED, BUT THE (LOG|WORKOUT)|another object|flags differ/) === 0, 'and the log object, the workout in progress and the Store flags in memory');
ok(has(/next save|NEXT SAVE|STORED WORKOUT IN PROGRESS IS NOT/) === 0, 'the next ordinary save after a refusal stores the old log; the stored workout in progress is untouched');
ok(has(/STORED LOG IS NOT|AFTER A RELAUNCH|in memory is not/) === 0, 'a copy that went through is the stored log, also after a relaunch');
ok(has(/look is not|meta\.preview/) === 0, 'the preview keeps its own look and notes the copy');
ok(has(/workout in progress is left|half-written forms|_hadActive|NEXT WORKOUT/) === 0, 'the old workout in progress and forms are gone only then; the next workout is stored and removed correctly', has(/workout in progress is left|half-written forms|_hadActive|NEXT WORKOUT/));
ok(has(/NO SAFETY COPY|earlier safety cop|UNREADABLE TEXT/) === 0, 'a safety copy holds the old log with its workout in progress; earlier copies and unreadable texts are all still there', has(/NO SAFETY COPY|earlier safety cop|UNREADABLE TEXT/));
ok(has(/APP'S LOG WAS WRITTEN|outside gymlog\.next/) === 0, 'no key of the app is written');
ok(note(/record of what both logs/) === 0, 'after a copy that went through the record is up to date', res.cases.filter(c => c.notes.some(m => /record of what both logs/.test(m))).map(c => c.notes.filter(m => /record/.test(m)).join('; ')).slice(0, 2));
ok(note(/storage warning/) === 0, 'no storage warning is on after a copy that went through', note(/storage warning/));
ok(res.skipped === 0, 'every case was run inside the time budget', res.skipped + ' skipped');
console.log('  storage blocked (SecurityError): ' + res.blocked.map(b => b.at + ' -> ' + b.kind + (b.bad.length ? ' PROBLEM ' + b.bad.join('; ') : '') + (b.notes.length ? ' [' + b.notes.join('; ') + ']' : '')).join(' | '));
ok(res.blocked.every(b => b.bad.length === 0), 'blocked at any single write, or at all of them: refused with nothing changed, or gone through whole', res.blocked.filter(b => b.bad.length));
console.log('  twice in a row, then the first copy undone: ' + JSON.stringify(res.twice));
ok(res.twice.a === true && res.twice.b === true && res.twice.undo === true && res.twice.back && res.twice.activeBack === res.twice.act && res.twice.storedActive === res.twice.act && res.twice.freshKept, 'twice in a row works; restoring "before copying again" brings back the old preview log and its workout in progress (memory and storage); the fresh copy is kept as a copy', res.twice);
// W: just above the room at which the copy goes through, on the screen; then the owner renames the routine back in the preview
{
  const { urlFor } = await import('./harness.mjs');
  const edge = (res.cases[0].edges || [])[1], demo = JSON.parse(seed['gymlog.v2']);
  for (const extra of [10, 450, 5000]) {
    await t.eval(([room]) => { const h = window.__st4; document.querySelectorAll('.toast').forEach(x => x.remove()); h.put(h.start); h.load(); Store._warnedAt = 0; Router.tab('home'); Router.go('data'); h.setCap(room); }, [edge + extra]);
    await t.wait(600);
    const before = await t.eval(() => localStorage.getItem('gymlog.next.base'));
    await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.confirm(true); await t.wait(1200);
    const toasts = await t.toasts(), dlg = await t.dialogText();
    const st = await t.eval(([before]) => { const rec = JSON.parse(localStorage.getItem('gymlog.next.base')), log = JSON.parse(localStorage.getItem('gymlog.next')), app = JSON.parse(localStorage.getItem('gymlog.v2'));
      return { n: log.sessions.length, name: log.templates[0].name, recSame: localStorage.getItem('gymlog.next.base') === before, recT0: rec.templates[log.templates[0].id], fpNow: Store._fp(S.templates[0]), newInRec: app.sessions.filter(x => /^app_new_/.test(x.id) && rec.sessions[x.id]).length, banner: (document.getElementById('sys-banner') || {}).innerText || '' }; }, [before]);
    console.log('  W (room ' + (edge + extra) + ', ' + extra + ' above the point where the copy goes through): the screen says ' + JSON.stringify(toasts) + (dlg ? ' / ' + JSON.stringify(dlg) : '') + '; stored preview log: ' + st.n + ' workouts, routine "' + st.name + '"; record for that routine ' + st.recT0 + ' (its content now: ' + st.fpNow + '), new workouts in the record: ' + st.newInRec + ' of 30');
    ok(toasts.some(x => /^Copied 93 workouts/.test(x)) && st.n === 93, 'room +' + extra + ': the screen says "Copied 93 workouts" and the fresh copy is stored');
    // since the fix the record is part of the copy (a copy whose record does not fit is refused whole), so this only applies if it is NOT up to date
    if (extra < 5000 && !(st.recT0 === st.fpNow && st.newInRec === 30)) ok(toasts.some(x => /Storage is full|not saved|could not/i.test(x)) || /full/i.test(st.banner), 'room +' + extra + ': if the record could not be written, the screen says that something was not stored', { toasts, banner: st.banner });
    ok(st.recT0 === st.fpNow && st.newInRec === 30, 'room +' + extra + ': the record of what both logs have in common changed with it (CONTRACT: "either all change or are all put back")', { recordUnchanged: st.recSame, routine: st.recT0, now: st.fpNow, newWorkoutsRecorded: st.newInRec });
    // the owner, still in the preview, gives the routine its old name back (an edit made in the preview)
    await t.eval((name) => { window.__st4.off(); S.templates[0].name = name; Store.commit(); return Store.flush(); }, demo.templates[0].name);
    const L = await t.ctx.newPage(); await L.goto(await urlFor('dist/index.html')); await L.waitForTimeout(1300);
    const i = await L.evaluate(() => { const i = Store.previewInfo(); return { changed: i.changed, diff: i.diff.templates, app: S.templates[0].name, pv: JSON.parse(localStorage.getItem('gymlog.next')).templates[0].name }; });
    console.log('     then the routine is renamed back in the preview: app "' + i.app + '", preview "' + i.pv + '"; the app offers ' + i.changed + ' change(s)');
    ok(i.changed === 1 && i.diff.join() === demo.templates[0].id, 'room +' + extra + ': the app offers the rename made in the preview', i);
    await L.close();
  }
}
ok(t.errors.filter(e => !/quota|store\.write|insecure|SecurityError|copies\.aside|store\.base|store\.back|store\.active/i.test(e)).length === 0, 'no other errors', t.errors.filter(e => !/quota|store\.write|insecure|SecurityError|copies\.aside|store\.base|store\.back|store\.active/i.test(e)).slice(0, 3));
await t.close();
done('qa-st4-03-recopy-room');
