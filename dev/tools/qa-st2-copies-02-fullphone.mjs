// qa-st2-copies-02: restoring a safety copy on a phone with little or no room (a real size cap on setItem).
//   node tools/qa-st2-copies-02-fullphone.mjs [--live] [--v]
// For every scenario (size relation log/copy, workout in progress in the log / in the copy / in both, a second copy
// that shares content) x every copy x free room 0..6000 characters:
//   restoreSnapshot false -> every storage key byte for byte as before, memory unchanged
//   restoreSnapshot true  -> the STORED log is the copy's log; the log as it was just before is in a copy;
//                            the workout in progress is stored (the phone's one, else the copy's);
//                            nothing that was in the log or a copy before is out of reach after a relaunch.
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live'), V = process.argv.includes('--v');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });

const res = await t.eval(([SEED, OWN]) => {
  let cap = null; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  window.__cap = (n) => { cap = n == null ? null : total() + n; };
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const strip = (st) => { const c = Object.assign({}, st); delete c.meta; delete c.active; return c; };
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  const put = (d) => { cap = null; localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]); };
  const load = () => { Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._warnedAt = Date.now() + 1e9; Store.load(); };
  window.__put = put; window.__load = load;
  const imp = (text, mode) => Store.applyImport(Store.parseImport(text), mode);
  const draft = (tag) => { S.active = sanitizeActive({ id: 'w_' + tag, name: 'In progress ' + tag, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }, { w: 0, r: 7, done: true }, { w: 0, r: 6 }] }, { exId: 'squat', sets: [{ w: 60, r: 5, done: true }] }] }); Store.flushActive(); };
  const noDraft = () => { S.active = null; Store.flushActive(); };
  const items = (st, into) => { if (!st) return; for (const l of ['sessions', 'templates', 'body', 'goals']) (st[l] || []).forEach(x => into.add(l + '|' + JSON.stringify(x))); for (const b of ['plan', 'pinned', 'settings', 'customEx', 'exPrefs']) into.add(b + '|' + JSON.stringify(st[b])); };
  const actFp = (a) => a ? a.id + '|' + JSON.stringify((a.ex || []).map(e => [e.exId, (e.sets || []).map(s => [s.w, s.r, !!s.done])])) : null;

  // scenarios: each returns nothing; it leaves storage in the state "just before the owner taps Restore"
  put(SEED); load();
  const backup = Backup.json(), small = (() => { const o = JSON.parse(backup); o.sessions = o.sessions.slice(0, 10); return JSON.stringify(o); })();
  const edited = (() => { const o = JSON.parse(backup); o.sessions[40].notes = 'FROM FILE'; return JSON.stringify(o); })();
  const base = dump();
  const SC = {
    'small log, big copy': () => { imp(small, 'replace'); },
    'small log, big copy, phone has a workout in progress': () => { imp(small, 'replace'); draft('phone'); },
    'small log, big copy with a workout in progress': () => { draft('copy'); imp(small, 'replace'); noDraft(); },
    'small log, big copy, workout in progress in both': () => { draft('copy'); imp(small, 'replace'); noDraft(); draft('phone'); },
    'same size': () => { imp(edited, 'replace'); },
    'same size, copy has a workout in progress': () => { draft('copy'); imp(edited, 'replace'); noDraft(); },
    'same size, two copies that share almost everything, the older has a workout in progress': () => { draft('copy'); imp(edited, 'replace'); noDraft(); S.settings.restSec = 77; Store.commit(); Store.flush(); imp(backup, 'replace'); },
    'big log, small copy': () => { Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; S.sessions.push(Object.assign({}, JSON.parse(backup).sessions[0], { id: 'after_reset_1', date: '2026-12-22' })); Store.commit(); Store.flush(); imp(backup, 'replace'); },
    'after a reset (log empty), copy with a workout in progress': () => { draft('copy'); Store.snapshot('before reset'); Store.replace(defaultState()); },
    'after a reset and one new workout, copy with a workout in progress': () => { draft('copy'); Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; S.sessions.push(Object.assign({}, JSON.parse(backup).sessions[0], { id: 'after_reset_1', date: '2026-12-22' })); Store.commit(); Store.flush(); },
  };
  const SLACK = [0, 50, 300, 3000]; for (let s = 100; s <= 6000; s += 100) if (!SLACK.includes(s)) SLACK.push(s);
  const out = [];
  for (const name of Object.keys(SC)) {
    put(base); load(); SC[name](); Store.flush(true);
    const start = dump(), keys = Store.getSnapshots().map(c => c.key);
    for (const key of keys) for (const slack of SLACK) {
      put(start); load();
      const copy = Store.getSnapshot(key), want = canon(strip(normalizeState(JSON.parse(JSON.stringify(copy.state))))), copyAct = actFp(copy.state.active);
      const preLog = canon(strip(S)), phoneAct = actFp(S.active), before = dump();
      const had = new Set(); items(JSON.parse(before[OWN]), had); Store.getSnapshots().forEach(c => items(c.state, had));
      window.__cap(slack);
      let r, threw = null; try { r = Store.restoreSnapshot(key); } catch (e) { threw = String(e); }
      const memLog = canon(strip(S)), memAct = actFp(S.active);
      const after = dump();
      // relaunch: what does the phone hold?
      cap = null; load();
      const bad = [];
      const storedLog = canon(strip(S)), storedAct = actFp(S.active), copies = Store.getSnapshots();
      if (threw) bad.push('threw ' + threw);
      if (r === false) {
        const ch = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]);
        if (ch.length) bad.push('refused, but storage changed: ' + ch.join(', '));
        if (memLog !== preLog || memAct !== phoneAct) bad.push('refused, but the log in memory changed');
      } else if (r === true) {
        if (memLog !== want) bad.push('returned true, log in memory is not the copy');
        if (storedLog !== want) bad.push('RETURNED TRUE BUT THE STORED LOG IS NOT THE RESTORED ONE (after a relaunch the old log is back)');
        if (!copies.some(c => canon(strip(normalizeState(JSON.parse(JSON.stringify(c.state))))) === preLog) && storedLog !== preLog && JSON.parse(before[OWN]).sessions.length) bad.push('the log as it was just before is in no copy (the restore cannot be undone)');
        const wantAct = phoneAct || copyAct;
        if (memAct !== wantAct) bad.push('workout in progress in memory is not ' + (phoneAct ? 'the phone\'s' : 'the copy\'s'));
        if (storedAct !== wantAct && !(copyAct && !phoneAct && copies.some(c => actFp(c.state.active) === copyAct))) bad.push('WORKOUT IN PROGRESS FROM THE COPY IS GONE after a relaunch (returned true; it is in no copy and not stored)');
        const now = new Set(); items(strip(S), now); copies.forEach(c => items(c.state, now));
        let gone = 0; had.forEach(x => { if (!now.has(x)) gone++; }); if (gone) bad.push(gone + ' item version(s) that were in the log or a copy are out of reach');
      }
      out.push({ name, key: keys.indexOf(key) + '/' + keys.length + ' (' + copy.reason + ', ' + copy.sessions + ' w.)', slack, r, bad, kept: copies.some(c => c.key === key) });
    }
  }
  return out;
}, [seed, OWN]);

// summary per scenario and copy: which free-room values end how
const groups = new Map();
for (const x of res) { const g = x.name + ' | copy ' + x.key; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); }
const rng = (list) => { const s = list.map(x => x.slack).sort((a, b) => a - b); if (!s.length) return '-'; const out = []; let a = s[0], p = s[0]; for (const v of s.slice(1).concat([Infinity])) { if (v - p > 100) { out.push(a === p ? '' + a : a + '..' + p); a = v; } p = v; } return out.join(', '); };
const kinds = new Map();
for (const [g, list] of groups) {
  const refused = list.filter(x => x.r === false && !x.bad.length), okKept = list.filter(x => x.r === true && !x.bad.length && x.kept), okGave = list.filter(x => x.r === true && !x.bad.length && !x.kept), bad = list.filter(x => x.bad.length);
  if (V || bad.length) console.log('  ' + g + '\n      refused cleanly at room: ' + rng(refused) + '\n      restored, copy kept: ' + rng(okKept) + '\n      restored, copy gave up its place: ' + rng(okGave));
  const byMsg = new Map(); bad.forEach(x => x.bad.forEach(m => { if (!byMsg.has(m)) byMsg.set(m, []); byMsg.get(m).push(x); }));
  for (const [m, l] of byMsg) { console.log('      PROBLEM at room ' + rng(l) + ': ' + m); const k = m.slice(0, 40); kinds.set(k, (kinds.get(k) || 0) + l.length); }
}
const count = (re) => res.filter(x => x.bad.some(m => re.test(m))).length;
console.log(`  ${res.length} restores tried (${groups.size} scenario x copy, room 0..6000)`);
ok(count(/refused, but/) === 0, 'a refused restore leaves every storage key and the log in memory exactly as they were', count(/refused, but/));
ok(count(/out of reach/) === 0, 'no version of anything that was in the log or a copy is out of reach after a relaunch', count(/out of reach/));
ok(count(/cannot be undone/) === 0, 'after a restore that returned true the log as it was just before is in a copy', count(/cannot be undone/));
ok(count(/log in memory is not/) === 0, 'a restore that returns true shows exactly the copy', count(/log in memory is not/));
ok(count(/STORED LOG IS NOT/) === 0, 'a restore that returns true has stored the restored log (CONTRACT: "if that write fails ... the restore is refused")', count(/STORED LOG IS NOT/) + ' of ' + res.length + ' cases');
ok(count(/WORKOUT IN PROGRESS FROM THE COPY IS GONE/) === 0, 'the workout in progress inside a restored copy is stored, or the copy is kept', count(/WORKOUT IN PROGRESS FROM THE COPY IS GONE/) + ' of ' + res.length + ' cases');
ok(count(/workout in progress in memory/) === 0 && count(/threw/) === 0, 'the workout in progress on the phone wins, nothing throws');

// one of the "true but not stored" cases through the screen, with a real relaunch
{
  const first = res.find(x => x.bad.some(m => /STORED LOG IS NOT/.test(m)) && /^small log, big copy$/.test(x.name));
  if (first) {
    const small = await t.eval(([SEED]) => { window.__put(SEED); window.__load(); const o = JSON.parse(Backup.json()); o.sessions = o.sessions.slice(0, 10); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'replace'); Store.flush(true); Store._warnedAt = 0; Router.go('data'); return S.sessions.length; }, [seed]);
    await t.wait(900);
    await t.eval((slack) => window.__cap(slack), first.slack);
    await t.eval(() => { Act.run('pf:restoreSnap', document.body); });
    await t.confirm(true); await t.wait(1200);
    const toasts = await t.toasts(), dlg = await t.dialogText();
    const mem = await t.eval(() => S.sessions.length), stored = await t.eval((k) => JSON.parse(localStorage.getItem(k)).sessions.length, OWN);
    // the phone stays full while the page goes away (the app saves once more on pagehide), as on a real phone
    await t.page.reload(); await t.wait(1800);
    const afterReload = await t.eval(() => S.sessions.length), copies = await t.eval(() => Store.getSnapshots().map(c => c.reason + ':' + c.sessions));
    console.log(`  through the screen, room ${first.slack}: before ${small} workouts; toasts ${JSON.stringify(toasts)}; dialog ${JSON.stringify(dlg)}; on screen ${mem}, stored ${stored}; after a relaunch ${afterReload}; copies ${JSON.stringify(copies)}`);
    ok(!(toasts.some(x => /Data restored/.test(x)) && afterReload !== 63), 'the screen does not say "Data restored" for a restore that is gone after a relaunch', { toasts, afterReload });
  }
}
await t.close();
done('qa-st2-copies-02-fullphone' + (live ? ' (live)' : ''));
