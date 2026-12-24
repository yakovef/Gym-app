// qa-st2-copies-06: what the safety-copy store costs with a 600-workout log and 10 copies (numbers, this machine).
//   node tools/qa-st2-copies-06-cost.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
// same as bigLog() in qa-datafix-02-size-corrupt.mjs (that file runs its tests when imported)
function bigLog(n) { const demo = JSON.parse(seedOf('demo')['gymlog.v2']); const o = JSON.parse(JSON.stringify(demo)); const base = o.sessions.slice(); const out = [];
  for (let i = 0; out.length < n; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); const lap = Math.floor(i / base.length); if (lap) { const d = new Date(s.date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - lap * 147); s.date = d.toISOString().slice(0, 10); s.id = s.id + '_L' + lap; s.start -= lap * 147 * 864e5; if (s.end) s.end -= lap * 147 * 864e5; } out.push(s); }
  o.sessions = out.sort((a, b) => a.date < b.date ? -1 : 1); return o; }
const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(bigLog(600)) }, file: FILE, now: undefined, wait: 2500 });
const r = await t.eval(([OWN]) => {
  const med = (fn, n) => { const a = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); fn(i); a.push(performance.now() - t0); } a.sort((x, y) => x - y); return { med: +a[Math.floor(a.length / 2)].toFixed(1), max: +a[a.length - 1].toFixed(1) }; };
  const out = {}, backup = Backup.json();
  // ten copies the way an owner would get them: a few workouts change or are added between each
  for (let i = 0; i < 10; i++) { S.sessions[i * 7].notes = 'edit ' + i; S.sessions.push(Object.assign(JSON.parse(JSON.stringify(S.sessions[0])), { id: 'new_' + i, date: '2026-12-2' + (i % 3) })); S.settings.restSec = 60 + i; Store.commit(); Store.flush(); Store.snapshot(i % 2 ? 'before import' : 'before reset'); }
  out.copies = Store.getSnapshots().length; out.sessions = S.sessions.length;
  out.logChars = localStorage.getItem(OWN).length; out.copiesChars = localStorage.getItem(OWN + '.snapshots').length; out.snapshotBytes = Store.snapshotBytes();
  out.snapshot = med((i) => { S.sessions[3].notes = 'timing ' + i; Store.snapshot('timing'); }, 7);
  out.copiesNow = Store.getSnapshots().length;
  out.getSnapshots = med(() => Store.getSnapshots(), 7);
  out.dataRowNeeds = med(() => { const s = Store.getSnapshots(); return s[0] && s[0].state; }, 7);                                  /* what dataHtml does */
  out.chooserNeeds = med(() => Store.getSnapshots().filter(x => x && x.state).length, 5);                                           /* what pf:restoreSnap does before the sheet opens */
  out.dropNeeds = med(() => { const have = new Set(S.sessions.map(x => x.id)); Store.getSnapshots().forEach(c => c.state.sessions.forEach(x => have.has(x.id))); }, 3);
  out.flush = med(() => Store.flush(true), 5);
  const key = Store.getSnapshots()[5].key; let t0 = performance.now(); out.restoreOk = Store.restoreSnapshot(key); out.restore = +(performance.now() - t0).toFixed(1);
  t0 = performance.now(); try { Store.applyImport(Store.parseImport(backup), 'replace'); } catch (e) { out.impErr = e.message; } out.replaceImport = +(performance.now() - t0).toFixed(1);
  out.copiesEnd = Store.getSnapshots().length; out.copiesCharsEnd = localStorage.getItem(OWN + '.snapshots').length;
  return out;
}, [OWN]);
// the Data screen and the chooser through the router, to the next painted frame
const nav = await t.eval(() => new Promise((res) => { const t0 = performance.now(); Router.go('data'); const sync = performance.now() - t0; requestAnimationFrame(() => requestAnimationFrame(() => res({ sync: +sync.toFixed(1), painted: +(performance.now() - t0).toFixed(1) }))); }));
await t.wait(900);
const ch = await t.eval(() => new Promise((res) => { const t0 = performance.now(); Act.run('pf:restoreSnap', document.body); const sync = performance.now() - t0; requestAnimationFrame(() => requestAnimationFrame(() => res({ sync: +sync.toFixed(1), painted: +(performance.now() - t0).toFixed(1), choices: document.querySelectorAll('.sheet .choice').length }))); }));
console.log('  log: ' + r.sessions + ' workouts, ' + r.logChars + ' characters; ' + r.copies + ' copies in ' + r.copiesChars + ' characters (' + (r.snapshotBytes / 1048576).toFixed(2) + ' MB as the Data screen counts); ' + r.copiesNow + ' copies after the timing runs, ' + r.copiesEnd + ' at the end in ' + r.copiesCharsEnd + ' characters');
console.log('  Store.snapshot(): median ' + r.snapshot.med + ' ms, worst ' + r.snapshot.max + ' ms');
console.log('  Store.getSnapshots(): ' + r.getSnapshots.med + ' ms; with the newest copy\'s state (Data screen row): ' + r.dataRowNeeds.med + ' ms; with every copy\'s state (restore chooser): median ' + r.chooserNeeds.med + ' ms, worst ' + r.chooserNeeds.max + ' ms; "Delete safety copies" question: ' + r.dropNeeds.med + ' ms');
console.log('  Store.flush(true): ' + r.flush.med + ' ms; restoreSnapshot: ' + r.restore + ' ms (' + r.restoreOk + '); Replace import of the whole backup: ' + r.replaceImport + ' ms');
console.log('  opening the Data screen: ' + nav.sync + ' ms in the call, ' + nav.painted + ' ms to the painted frame; restore chooser: ' + ch.sync + ' ms in the call, ' + ch.painted + ' ms to the painted frame, ' + ch.choices + ' choices');
const worst = Math.max(r.snapshot.max, r.chooserNeeds.max, r.dataRowNeeds.max, r.restore, nav.sync, ch.sync);
ok(worst < 300, 'nothing in the safety-copy store takes more than 300 ms here with 600 workouts and ' + r.copiesNow + ' copies', worst);
ok(r.copiesChars < 2 * r.logChars, 'ten copies take less than twice the log', { log: r.logChars, copies: r.copiesChars });
await t.close();
done('qa-st2-copies-06-cost' + (live ? ' (live)' : ''));
