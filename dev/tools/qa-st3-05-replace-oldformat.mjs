// qa-st3-05: "A Replace that cannot be stored changes nothing" (CONTRACT) for a backup in the ORIGINAL Gym Log
// format (first version: {sessions:[{day, exercises}]}). Store._hold is only taken for a v2 backup.
//  L1 Replace with an original-format backup, room for the safety copy but not for the new log
//  L2 control: the same phone and room, the same workouts as a v2 backup
//   node tools/qa-st3-05-replace-oldformat.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
// 400 workouts as the first version of the app exported them
const days = ['MONDAY', 'TUESDAY', 'THURSDAY', 'FRIDAY'];
const v1 = JSON.stringify({ sessions: Array.from({ length: 400 }, (_, i) => { const d = new Date(Date.UTC(2023, 0, 2 + i)); return { id: d.toISOString(), date: d.toISOString().slice(0, 10), day: days[i % 4], improved: '', notes: '',
  exercises: [{ name: 'Bench Press', sets: [{ weight: 50, reps: 8 }, { weight: 50, reps: 8 }, { weight: 50, reps: 7 }] }, { name: 'Lat Pulldown', sets: [{ weight: 45, reps: 10 }, { weight: 45, reps: 9 }] }, { name: 'Squats', sets: [{ weight: 70, reps: 6 }, { weight: 70, reps: 6 }] }] }; }) });

const prep = async () => {
  const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });
  await t.eval(([OWN]) => {
    S.active = sanitizeActive({ id: 'w_phone', name: 'In progress phone', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 8, done: true }] }] }); Store.flushActive(); Store.flush(true);
    const orig = Storage.prototype.setItem, snap = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
    const d = snap(); Store.snapshot('dry run'); const n = (localStorage.getItem(OWN + '.snapshots') || '').length + (OWN + '.snapshots').length;
    localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]);
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    const cap = total() + n + 3000;
    window.__room = () => { Storage.prototype.setItem = orig; };
    Storage.prototype.setItem = function (k, v) {
      if (this !== localStorage) return orig.call(this, k, v);
      const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
      if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      return orig.call(this, k, v);
    };
    Store._warnedAt = 0; Router.tab('home'); Router.go('data');
  }, [OWN]);
  await t.wait(700);
  return t;
};
const viaScreen = async (t, text) => {
  await t.eval(() => Act.run('pf:importPaste', document.body)); await t.wait(700);
  await t.eval((txt) => { const el = document.querySelector('#pf-paste'); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  await t.eval(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await t.wait(900);
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await t.wait(700);
  await t.confirm(true); await t.wait(1300);
  return { dialog: (await t.dialogText() || '').replace(/\s+/g, ' ').trim(), toasts: await t.toasts() };
};
const state = (t) => t.eval(([OWN]) => { const L = JSON.parse(localStorage.getItem(OWN)); return { memory: { workouts: S.sessions.length, routines: S.templates.length, body: S.body.length, goals: S.goals.length }, stored: { workouts: L.sessions.length, routines: L.templates.length, body: L.body.length, goals: L.goals.length }, copies: Store.getSnapshots().map(c => c.reason + ':' + c.sessions), quotaHit: Store.quotaHit, banner: (document.getElementById('sys-banner') || {}).innerText || '' }; }, [OWN]);

console.log('L1. Replace with a backup in the original format (400 workouts), room for the safety copy but not for the log');
{
  const t = await prep();
  const before = await t.dump(), s0 = await state(t);
  const said = await viaScreen(t, v1);
  const after = await t.dump(), s1 = await state(t);
  const ch = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]);
  console.log('   before: ' + JSON.stringify(s0.memory) + '; the screen says: dialog ' + JSON.stringify(said.dialog) + ', toasts ' + JSON.stringify(said.toasts));
  console.log('   after:  in the app ' + JSON.stringify(s1.memory) + '; STORED ' + JSON.stringify(s1.stored) + '; copies ' + JSON.stringify(s1.copies) + '; keys changed: ' + JSON.stringify(ch) + '; banner ' + JSON.stringify(s1.banner));
  ok(JSON.stringify(s1.memory) === JSON.stringify(s1.stored), 'after the Replace the log in the app and the stored log are the same log', { memory: s1.memory, stored: s1.stored });
  ok(/Nothing was replaced/.test(said.dialog) && ch.length === 0 && JSON.stringify(s1.memory) === JSON.stringify(s0.memory), 'CONTRACT: a Replace that cannot be stored changes nothing (memory, every key) and says "Nothing was replaced"', { dialog: said.dialog, toasts: said.toasts, changed: ch });
  // what the owner is told to do next, and what it leads to: "Free some space under Backup and data"
  if (JSON.stringify(s1.memory) !== JSON.stringify(s1.stored)) {
    await t.eval(() => { Store.dropSnapshots(); window.__room(); S.settings.restSec = 66; Store.commit(); Store.flush(); });
    const s2 = await state(t);
    console.log('   then the owner frees space as told (deletes the safety copies) and the next save goes through: STORED ' + JSON.stringify(s2.stored) + '; copies ' + JSON.stringify(s2.copies));
  }
  await t.close();
}
console.log('L2. control: the same 400 workouts as a v2 backup, same phone, same room');
{
  const t = await prep();
  const v2 = await t.eval((v1) => { const p = Store.parseImport(v1); return JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: p.sessions, templates: [] }); }, v1);
  const before = await t.dump(), s0 = await state(t);
  const said = await viaScreen(t, v2);
  const after = await t.dump(), s1 = await state(t);
  const ch = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]);
  console.log('   the screen says: dialog ' + JSON.stringify(said.dialog.slice(0, 120)) + ', toasts ' + JSON.stringify(said.toasts));
  ok(/Nothing was replaced/.test(said.dialog) && ch.length === 0 && JSON.stringify(s1.memory) === JSON.stringify(s0.memory), 'a v2 backup of the same size is refused and nothing changed', { changed: ch, memory: s1.memory });
  await t.close();
}
done('qa-st3-05-replace-oldformat' + (live ? ' (live)' : ''));
