// The sheet that opens when the stored log cannot be read ("We couldn't read your saved data"), on a phone with
// little room. Whatever is tapped there, the damaged text must still be somewhere afterwards unless the owner's own
// choice really went through, and the screen must say what happened.
//  V1 "Import a backup" that fits: imported and stored, the sheet closes
//  V2 "Import a backup" that does not fit: "Nothing was imported", no key changed, the app still waits for a choice
//  V3 "Restore safety copy" that fits / that does not fit ("Nothing was changed", no key changed, still waiting)
//  V4 a failed safety copy elsewhere (a reset on a full phone) does not switch on "Storage is full — new data isn't
//     being saved": the log is stored, only the copy was refused
//   node tools/test-recover-full.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW;
const OWN = live ? 'gymlog.v2' : 'gymlog.next';
const demo = JSON.parse(seedOf('demo')['gymlog.v2']);
const DAMAGED = JSON.stringify(demo).slice(0, 30000);                     // a log that was cut off while being written
const sample = JSON.stringify(demo.sessions[demo.sessions.length - 1]);
const clones = (prefix, n) => Array.from({ length: n }, (_, i) => ({ ...JSON.parse(sample), id: prefix + '_' + i, date: '2025-' + String(1 + (i % 12)).padStart(2, '0') + '-' + String(1 + (i % 27)).padStart(2, '0') }));
const backupOf = (sessions) => JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions, templates: demo.templates });
const copyOf = (state, reason) => JSON.stringify({ at: Date.parse('2026-12-01T10:00:00Z'), reason, state });
const dump = async (t) => { const d = await t.dump(); delete d.__seeded; return d; };
const changed = (a, b) => Object.keys({ ...a, ...b }).filter(k => a[k] !== b[k]);
const state = (t) => t.eval(() => ({ failed: !!Store.loadFailed, n: S.sessions.length, sheet: !!document.querySelector('[data-act="app:recoverFresh"]'), banner: (document.getElementById('sys-banner') || {}).innerText || '', quota: Store.quotaHit }));
const said = (t) => t.eval(() => ({ dialog: Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | '), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()) }));
const fullPhone = (t, slack) => t.eval((slack) => {
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  const cap = total() + slack, orig = Storage.prototype.setItem;
  window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
}, slack);
// where the damaged text is now: still the log key, or kept aside
const damagedIsSomewhere = (d) => Object.keys(d).some(k => (k === OWN || k.startsWith(OWN + '.unreadable.')) && d[k] === DAMAGED);
// the preview build copies today's log when it has none of its own: give it a damaged one of its own
const seedDamaged = (extra) => Object.assign({ [OWN]: DAMAGED }, extra || {});
const pick = (t, text) => t.eval((text) => { Files.pickText = async () => text; }, text);
const tap = async (t, act) => { await t.page.click('[data-act="' + act + '"]'); await t.wait(900); };
// the damaged log is noted once at launch (store.parse): that one is expected here
const errs = (t) => t.errors.filter(e => !/store\.parse/.test(e));

console.log('V1. damaged log, "Import a backup" that fits');
{
  const t = await boot({ seed: seedDamaged(), file: FILE });
  const s0 = await state(t);
  ok(s0.failed && s0.sheet, 'the app says the stored log cannot be read and waits for a choice', s0);
  ok(damagedIsSomewhere(await dump(t)), 'the damaged text is still on the phone (in the log key or kept aside)');
  await pick(t, backupOf(clones('b', 5)));
  await tap(t, 'app:recoverImport');
  const s1 = await state(t), d1 = await dump(t), w = await said(t);
  let stored = null; try { stored = JSON.parse(d1[OWN]).sessions.length; } catch (e) {}
  ok(!s1.failed && !s1.sheet && s1.n === 5 && stored === 5, 'the backup is the log now, in the app and in storage, and the sheet is closed', { s1, stored });
  ok(w.toasts.some(x => /Backup imported/.test(x)), 'the screen says "Backup imported"', w.toasts);
  ok(errs(t).length === 0, 'no errors', errs(t).slice(0, 3));
  await t.close();
}

console.log('V2. damaged log, "Import a backup" that does not fit');
for (const slack of [0, 3000]) {
  const t = await boot({ seed: seedDamaged(), file: FILE });
  await fullPhone(t, slack);
  const before = await dump(t);
  await pick(t, backupOf(clones('b', 200)));
  await tap(t, 'app:recoverImport');
  const s1 = await state(t), d1 = await dump(t), w = await said(t);
  console.log('     room ' + slack + ': ' + w.dialog.slice(0, 200));
  ok(/Nothing was imported/.test(w.dialog) && /not enough room/.test(w.dialog), 'room ' + slack + ': the screen says "Nothing was imported" and why', w);
  ok(!w.toasts.some(x => /Backup imported/.test(x)), 'room ' + slack + ': and no "Backup imported"', w.toasts);
  ok(changed(before, d1).length === 0 && damagedIsSomewhere(d1), 'room ' + slack + ': no key changed; the damaged text is still there', changed(before, d1));
  await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"], .dialog button'); if (b) b.click(); }); await t.wait(500);
  const s2 = await state(t);
  ok(s2.failed && s2.sheet && s2.n === 0, 'room ' + slack + ': the app still waits for a choice (nothing is written over the damaged log)', s2);
  // an ordinary save in that state writes nothing
  await t.eval(() => { Store.commit(); Store.flush(); });
  ok(changed(before, await dump(t)).length === 0, 'room ' + slack + ': a save in that state writes nothing');
  ok(errs(t).length === 0, 'room ' + slack + ': no errors', errs(t).slice(0, 3));
  await t.close();
}

console.log('V3. damaged log and a safety copy: "Restore safety copy"');
{
  const t = await boot({ seed: seedDamaged({ [OWN + '.snapshot']: copyOf(demo, 'before import') }), file: FILE });
  ok(!!(await t.page.$('[data-act="app:recoverSnap"]')), 'the sheet offers the safety copy');
  await tap(t, 'app:recoverSnap');
  const s1 = await state(t), d1 = await dump(t);
  let stored = null; try { stored = JSON.parse(d1[OWN]).sessions.length; } catch (e) {}
  ok(!s1.failed && s1.n === 63 && stored === 63, 'with room: the 63 workouts of the copy are the log again, in the app and in storage', { s1, stored });
  ok(errs(t).length === 0, 'no errors', errs(t).slice(0, 3));
  await t.close();
}
{
  const t = await boot({ seed: seedDamaged({ [OWN + '.snapshot']: copyOf(Object.assign({}, demo, { active: { id: 'w_in_copy', name: 'In the copy', start: Date.parse('2026-12-01T09:00:00Z'), ex: [{ key: 'e1', exId: 'pullup', sets: [{ id: 's1', w: 0, r: 8, k: 'n', done: true, at: Date.parse('2026-12-01T09:05:00Z') }] }] } }), 'before import') }), file: FILE });
  await fullPhone(t, 0);
  const before = await dump(t);
  await tap(t, 'app:recoverSnap');
  const s1 = await state(t), d1 = await dump(t), w = await said(t);
  console.log('     no room: ' + w.dialog.slice(0, 220));
  ok(/Nothing was changed/.test(w.dialog) && /not enough room/.test(w.dialog) && !w.toasts.some(x => /No safety copy found|restored/i.test(x)), 'no room: the screen says "Nothing was changed … not enough room" (not "No safety copy found")', w);
  ok(changed(before, d1).length === 0 && s1.failed, 'no room: no key changed, the app still waits for a choice', { ch: changed(before, d1), s1 });
  ok(errs(t).length === 0, 'no errors', errs(t).slice(0, 3));
  await t.close();
}

console.log('V4. a safety copy that cannot be made does not switch on "Storage is full — new data isn\'t being saved"');
{
  const t = await boot({ seed: seedOf('demo'), file: FILE });
  await t.eval(() => { Store.flush(true); });
  await fullPhone(t, 500);
  const before = await dump(t);
  const r = await t.eval(() => { const ok = Store.snapshot('before reset'); return { ok, quota: Store.quotaHit, storageOk: Store.storageOk, banner: (document.getElementById('sys-banner') || {}).innerText || '' }; });
  ok(r.ok === false, 'the copy is refused (no room)', r);
  ok(r.quota === false && r.storageOk === true && r.banner === '', 'no storage warning is left behind: the log itself is stored', r);
  ok(changed(before, await dump(t)).length === 0, 'and no key changed');
  // a save that really cannot be written still switches it on
  await t.eval(() => window.__room());
  await fullPhone(t, 0);
  const r2 = await t.eval(() => { S.sessions[0].notes = 'x'.repeat(4000); Store.commit(); const ok = Store.flush(); return { ok, quota: Store.quotaHit, banner: (document.getElementById('sys-banner') || {}).innerText || '' }; });
  ok(r2.ok === false && r2.quota === true && /Storage is full/.test(r2.banner), 'a log that cannot be stored does say "Storage is full"', r2);
  await t.close();
}
done('test-recover-full ' + FILE);
