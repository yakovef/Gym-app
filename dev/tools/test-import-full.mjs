// An import on a phone that has no room for it.
//  P1 Replace, the log cannot be stored: nothing changes (memory, the stored log, the safety copies, the workout in
//     progress, a half-written routine), the screen says "Nothing was replaced", and the next ordinary save stores the
//     OLD log with the new edit, not the backup
//  P2 the same with a real size limit: room for the safety copy but not for the backup
//  P3 a phone that is not set up yet takes a backup whole: with no room, nothing changes and the first screen stays
//  P4 Merge with no room: what was added stays in the app like any other change made on a full phone, the answer says
//     stored:false, the screen says "not saved yet", and it is stored once there is room
//  P5 storage blocked altogether: the app works in memory, as before
//  P6 a Replace that fits (control): stored, a safety copy of the old log, the phone's workout in progress kept
//   node tools/test-import-full.mjs [--live]
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW;
const OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo');
const demo = JSON.parse(seed['gymlog.v2']);
const sample = JSON.stringify(demo.sessions[demo.sessions.length - 1]);
const clones = (prefix, n) => Array.from({ length: n }, (_, i) => ({ ...JSON.parse(sample), id: prefix + '_' + i, date: '2025-' + String(1 + (i % 12)).padStart(2, '0') + '-' + String(1 + (i % 27)).padStart(2, '0') }));
const backupOf = (sessions, extra) => JSON.stringify(Object.assign({ app: 'gymlog', format: 2, v: 2, sessions, templates: [] }, extra || {}));
const imp = (t, text, mode) => t.eval(([text, mode]) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } }, [text, mode]);
const copies = (t) => t.eval(() => Store.getSnapshots().map(x => ({ reason: x.reason, n: x.sessions })));
const mem = (t) => t.eval(() => ({ ids: S.sessions.map(s => s.id).sort().join(), n: S.sessions.length, active: S.active ? S.active.id + ':' + S.active.ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0) : null, onboarded: !!S.profile.onboarded, quota: Store.quotaHit, ok: Store.storageOk, route: Router.cur().name }));
const dump = async (t) => { const d = await t.dump(); delete d.__seeded; return d; };
const changed = (a, b) => Object.keys({ ...a, ...b }).filter(k => a[k] !== b[k]);
const stored = (d) => { try { return JSON.parse(d[OWN]).sessions.length; } catch (e) { return null; } };
const logWriteFails = (t) => t.eval((own) => {
  const orig = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === own) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
}, OWN);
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
const blocked = (t) => t.eval(() => {
  const orig = Storage.prototype.setItem; window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) { if (this === localStorage) { const e = new Error('The operation is insecure.'); e.name = 'SecurityError'; throw e; } return orig.call(this, k, v); };
});
// a phone in use: 63 workouts, a workout in progress with two sets ticked, a routine being edited
const inUse = async () => {
  const t = await boot({ seed, file: FILE });
  await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await t.wait(700);
  await tick(t, 2);
  await t.eval((own) => { Store.flushActive(); Store.flush(true); localStorage.setItem(own + '.trdraft', JSON.stringify({ v: 1, items: [{ id: 'tpl_x', isNew: true, draft: { name: 'Half written', ex: [] }, at: 1 }] })); }, OWN);
  await t.eval(() => Router.tab('home')); await t.wait(400);
  return t;
};
// the Data screen's own path: paste the text, choose the mode, confirm; returns what the app says
const viaScreen = async (t, text, mode) => {
  await t.eval(() => Router.go('data')); await t.wait(600);
  await t.eval(() => Act.run('pf:importPaste', document.body)); await t.wait(700);
  await t.eval((txt) => { const el = document.querySelector('#pf-paste'); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  await t.eval(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await t.wait(900);
  await t.page.click(`[data-act="pf:impApply"][data-mode="${mode}"]`); await t.wait(700);
  if (mode === 'replace') { await t.confirm(true); await t.wait(900); }
  await t.wait(600);
  const said = await t.eval(() => ({ dialog: Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | '), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()) }));
  return said;
};

console.log('P1. Replace, and the log cannot be stored');
{
  const t = await inUse();
  const before = await dump(t), m0 = await mem(t);
  await logWriteFails(t);
  const res = await imp(t, backupOf(clones('only', 3)), 'replace');
  const after = await dump(t), m1 = await mem(t);
  ok(res && /not enough room/.test(res.err || '') && /nothing was changed/.test(res.err || ''), 'it is refused with "not enough room … nothing was changed"', res);
  ok(changed(before, after).length === 0, 'every storage key is exactly as it was (log, safety copies, workout in progress, the half-written routine)', changed(before, after));
  ok(m1.ids === m0.ids && m1.active === m0.active && m1.n === 63, 'the log in the app is the old one, with its workout in progress', { n: m1.n, active: m1.active });
  ok(m1.quota === m0.quota, 'no "storage is full" warning stays behind (everything of the owner is stored)', { before: m0.quota, after: m1.quota });
  // the next ordinary save stores the old log with the new edit
  await t.eval(() => window.__room());
  await t.eval(() => { S.sessions[0].notes = 'edited after the refusal'; Store.commit(); Store.flush(); });
  const later = await dump(t), L = JSON.parse(later[OWN]);
  ok(L.sessions.length === 63 && L.sessions[0].notes === 'edited after the refusal' && !L.sessions.some(s => /^only_/.test(s.id)), 'the next save stores the old log with the new edit, nothing of the backup', { n: L.sessions.length });
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
{ // through the screen
  const t = await inUse();
  const before = await dump(t);
  await logWriteFails(t);
  const said = await viaScreen(t, backupOf(clones('only', 3)), 'replace');
  console.log('     the app says: ' + said.dialog.slice(0, 300));
  ok(/Nothing was replaced/.test(said.dialog) && /not enough room/.test(said.dialog), 'the screen says "Nothing was replaced" and why', said);
  ok(!said.toasts.some(x => /Restored/.test(x)), 'and no "Restored" line', said.toasts);
  ok(changed(before, await dump(t)).length === 0 && (await mem(t)).n === 63, 'storage and the log are as they were');
  await t.close();
}

console.log('P2. Replace under a real size limit: room for the safety copy, not for the backup');
{
  const t = await inUse();
  const before = await dump(t), m0 = await mem(t);
  await fullPhone(t, 75000);                                   // the copy of the 63 fits; a 260-workout log does not
  const big = backupOf(clones('big', 260));
  const res = await imp(t, big, 'replace');
  const after = await dump(t), m1 = await mem(t);
  ok(res && /not enough room/.test(res.err || ''), 'refused (the backup is ' + big.length + ' characters, the room 75,000)', res);
  ok(changed(before, after).length === 0, 'every storage key is exactly as it was: the safety copy that was made first is taken back too', changed(before, after));
  ok(m1.ids === m0.ids && m1.active === m0.active, 'the log in the app is the old one');
  // with room it goes through
  await t.eval(() => window.__room());
  const res2 = await imp(t, big, 'replace');
  const d2 = await dump(t);
  ok(res2 && !res2.err && res2.stored === true && stored(d2) === 260 && (await copies(t)).some(c => c.reason === 'before import' && c.n === 63), 'once there is room the same Replace goes through, with a safety copy of the 63', res2);
  ok((await mem(t)).active === m0.active && JSON.parse(d2[OWN + '.active']).id === m0.active.split(':')[0], 'the workout in progress on this phone stays, in the app and in storage', (await mem(t)).active);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('P3. a phone that is not set up yet takes a backup whole, and has no room for it');
{
  const t = await boot({ seed: seedOf('fresh'), file: FILE });
  const own = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k === OWN || k.startsWith(OWN + '.')));
  const before = own(await dump(t));
  await fullPhone(t, 2000);
  const res = await imp(t, backupOf(demo.sessions, { templates: demo.templates, body: demo.body, goals: demo.goals, profile: demo.profile, settings: demo.settings, plan: demo.plan }), 'merge');
  const after = own(await dump(t)), m = await mem(t);
  ok(res && /not enough room/.test(res.err || ''), 'refused with "not enough room"', res);
  ok(changed(before, after).length === 0, 'nothing of the app\'s keys was written', changed(before, after));
  ok(m.n === 0 && !m.onboarded, 'the app is still on its first screen with nothing in it', m);
  await t.eval(() => window.__room());
  const res2 = await imp(t, backupOf(demo.sessions, { templates: demo.templates, body: demo.body, goals: demo.goals, profile: demo.profile, settings: demo.settings, plan: demo.plan }), 'merge');
  ok(res2 && !res2.err && res2.stored === true && stored(await dump(t)) === 63, 'with room the backup is taken whole and stored', res2);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('P4. Merge, and the log cannot be stored');
{
  const t = await inUse();
  await logWriteFails(t);
  const res = await imp(t, backupOf(clones('more', 2)), 'merge');
  const d = await dump(t), m = await mem(t);
  ok(res && !res.err && res.added === 2 && res.stored === false, 'the answer says 2 added, not stored', res);
  ok(m.n === 65 && stored(d) === 63, 'the 2 are in the app (65), the stored log still has 63', { app: m.n, stored: stored(d) });
  await t.eval(() => window.__room());
  await t.eval(() => { Store.commit(); Store.flush(); });
  ok(stored(await dump(t)) === 65, 'once there is room the next save stores all 65');
  await t.close();
}
{ // through the screen
  const t = await inUse();
  await logWriteFails(t);
  const said = await viaScreen(t, backupOf(clones('more', 2)), 'merge');
  console.log('     the app says: ' + JSON.stringify(said.toasts));
  ok(said.toasts.some(x => /not saved yet/.test(x)) && !said.toasts.some(x => /^Added/.test(x)), 'the screen says "not saved yet" instead of a success line', said.toasts);
  await t.close();
}

console.log('P5. storage blocked altogether (nothing can be written): the app works in memory, as before');
{
  const t = await inUse();
  const before = await dump(t);
  await blocked(t);
  const res = await imp(t, backupOf(clones('only', 3)), 'replace');
  const m = await mem(t);
  // a Replace needs a safety copy first; with storage blocked that cannot be written, so it is refused in its own words
  ok(res && res.err && /safety copy/.test(res.err) && m.n === 63, 'a Replace is refused: no safety copy can be made (nothing changed)', res);
  const res2 = await imp(t, backupOf(clones('more', 2)), 'merge');
  const m2 = await mem(t);
  ok(res2 && !res2.err && res2.added === 2 && res2.stored === false && m2.n === 65, 'a Merge adds in memory and says it is not stored', res2);
  ok(changed(before, await dump(t)).length === 0, 'nothing was written');
  await t.close();
}
{ // a not-set-up phone with storage blocked: the backup is shown from memory (no safety copy is needed for an empty app)
  const t = await boot({ seed: seedOf('fresh'), file: FILE });
  await blocked(t);
  const res = await imp(t, backupOf(demo.sessions, { templates: demo.templates }), 'merge');
  const m = await mem(t);
  ok(res && !res.err && res.stored === false && m.n === 63, 'the backup is in the app (63 workouts), not stored, and nothing threw', { res, n: m.n });
  ok(m.ok === false, 'the app knows that storage is blocked', m);
  await t.close();
}

console.log('P6. a Replace that fits (control)');
{
  const t = await inUse();
  const m0 = await mem(t);
  const res = await imp(t, backupOf(clones('only', 3)), 'replace');
  const d = await dump(t), m = await mem(t);
  ok(res && !res.err && res.stored === true && stored(d) === 3 && m.n === 3, 'the backup is the log now, in the app and in storage', res);
  ok((await copies(t)).some(c => c.reason === 'before import' && c.n === 63), 'a safety copy holds the 63 workouts of before');
  ok(m.active === m0.active && JSON.parse(d[OWN + '.active']).id === m0.active.split(':')[0], 'the workout in progress on this phone stays');
  ok(d[OWN + '.trdraft'] === undefined, 'half-written forms of the old log are gone (they belonged to it)');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
done('test-import-full ' + FILE);
