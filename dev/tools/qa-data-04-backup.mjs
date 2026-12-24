// 4. Backup round trips: export -> import (merge / replace) in both channels, twice, today's app backup, garbage, truncated.
import { boot, ok, done, seedOf, richState, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const rich = richState(); rich.body.push({ date: '2026-12-22', w: 81.35, bf: 17.4, m: { waist: 84.5, chest: 104 } }); rich.exPrefs = { bench_bb: { note: 'elbows in', rest: 150, inc: 1.25 } }; rich.pinned = ['bench_bb', 'c_my_lift'];
rich.plan.mode = 'rotation'; rich.plan.order = ['tpl_monday', 'tpl_tuesday']; rich.settings.units = 'lb'; rich.settings.restSec = 135; rich.profile.weeklyTarget = 5;
const N = rich.sessions.length;
function diff(a, b, p, out) { if (a === b) return out; const ta = Object.prototype.toString.call(a), tb = Object.prototype.toString.call(b); if (ta !== tb || a === null || b === null || typeof a !== 'object') { out.push(`${p}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`.slice(0, 200)); return out; } if (Array.isArray(a)) { if (a.length !== b.length) out.push(`${p}.length: ${a.length} -> ${b.length}`); for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], `${p}[${i}]`, out); return out; } for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p ? p + '.' + k : k, out); return out; }
const META = [/^meta\./, /^active:/, /^(app|format|exportedAt|version):/ /* export markers stay in the state after Replace: harmless */];
const real = (d) => d.filter(l => !META.some(r => r.test(l)));
// through the real screen: Data -> paste -> Merge / Replace
const importUI = async (t, text, mode) => {
  await t.eval(() => { while (Router.overlays().length) Router.back(); if (Router.cur().name !== 'data') Router.go('data'); }); await t.wait(700);
  await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, text); await t.wait(1700);
  const sheet = await t.eval(() => (document.querySelector('.pf-imp') || {}).innerText || null);
  const dlg = await t.dialogText();
  if (!sheet) { if (dlg && await t.page.$('.dialog [data-dv="1"]')) { await t.wait(400); await t.page.click('.dialog [data-dv="1"]'); await t.wait(500); } return { refused: (dlg || (await t.toasts()).join(' / ') || '').replace(/\n+/g, ' | ') }; }
  await t.page.click(`[data-act="pf:impApply"][data-mode="${mode}"]`); if (mode === 'replace') await t.confirm(true); await t.wait(1100);
  return { sheet: sheet.replace(/\n+/g, ' | ').slice(0, 120), toasts: await t.toasts() };
};
// a backup made by today's app from the rich log
let todayBackup;
{ const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: TODAY, wait: 1500 }); todayBackup = await t.eval(() => JSON.stringify(Store.exportObject())); await t.close(); }
const todayState = JSON.parse(todayBackup);
console.log('today\'s app backup:', todayBackup.length, 'chars,', todayState.sessions.length, 'workouts');

for (const [label, file, key] of [['preview', PREVIEW, 'gymlog.next'], ['live', LIVE, 'gymlog.v2']]) {
  const disk = (t) => t.eval((k) => JSON.parse(localStorage.getItem(k)), key);
  { // export -> merge twice -> replace, in the same app
    const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file, wait: 1500 });
    const before = await t.eval(() => { Store.flush(true); return JSON.parse(JSON.stringify(S)); });
    const text = await t.eval(() => Backup.json());
    let r = await importUI(t, text, 'merge');
    let now = await disk(t);
    ok(now.sessions.length === N && real(diff(before, now, '', [])).length === 0, `${label}: export then merge into the same log changes nothing`, { r, d: real(diff(before, now, '', [])).slice(0, 4) });
    r = await importUI(t, text, 'merge'); now = await disk(t);
    ok(now.sessions.length === N && now.templates.length === before.templates.length && now.body.length === before.body.length && now.goals.length === before.goals.length, `${label}: merging the same backup twice makes no duplicates`, { n: now.sessions.length });
    r = await importUI(t, text, 'replace'); now = await disk(t);
    ok(real(diff(before, now, '', [])).length === 0, `${label}: export then Replace gives back the same log, field by field`, real(diff(before, now, '', [])).slice(0, 6));
    // delete 5 workouts + change one, then merge the backup: the 5 come back, the edit stays
    await t.eval(() => { S.sessions.splice(3, 5); S.sessions[0].notes = 'my newer note'; Store.commit(); Store.flush(); });
    r = await importUI(t, text, 'merge'); now = await disk(t);
    ok(now.sessions.length === N && now.sessions[0].notes === 'my newer note', `${label}: merge brings back missing workouts and keeps a newer local edit`, { n: now.sessions.length, toasts: r.toasts });
    ok(t.errors.length === 0, `${label}: no console errors (round trip)`, t.errors.slice(0, 3));
    await t.close();
  }
  for (const mode of ['replace', 'merge']) { // today's app backup into an empty new app
    const t = await boot({ seed: file === PREVIEW ? {} : {}, file, wait: 1500 });
    const r = await importUI(t, todayBackup, mode);
    const now = await disk(t);
    const d = diff({ sessions: todayState.sessions, templates: todayState.templates, body: todayState.body, goals: todayState.goals, customEx: todayState.customEx, exPrefs: todayState.exPrefs, plan: todayState.plan },
      { sessions: now.sessions, templates: now.templates, body: now.body, goals: now.goals, customEx: now.customEx, exPrefs: now.exPrefs, plan: now.plan }, '', []);
    ok(d.length === 0, `${label}: today's app backup, ${mode} into an empty app: workouts, sets, routines, body log, goals, custom exercises, plan all identical`, d.slice(0, 6));
    const d2 = diff({ ...todayState.settings, theme: 0, accent: 0 }, { ...now.settings, theme: 0, accent: 0 }, 'settings', []).concat(diff({ ...todayState.profile }, { ...now.profile, homeKit: undefined }, 'profile', []).filter(l => !/homeKit/.test(l))).concat(diff(todayState.pinned, now.pinned, 'pinned', []));
    console.log(`   ${label} ${mode}: settings/profile/pinned differences: ${d2.length ? d2.join(' ; ') : 'none'}`);
    if (mode === 'replace') ok(d2.length === 0, `${label}: today's app backup, replace: settings, profile and pinned lifts identical`, d2.slice(0, 6));
    const r2 = await importUI(t, todayBackup, 'merge'); const again = await disk(t);
    ok(again.sessions.length === todayState.sessions.length, `${label}: importing today's backup a second time adds nothing`, { n: again.sessions.length, toasts: r2.toasts });
    await t.close();
  }
  { // garbage and truncated backups: refused with a message, log untouched
    const t = await boot({ seed: seedOf('demo'), file, wait: 1500 });
    const before = await t.eval((k) => { Store.flush(true); return localStorage.getItem(k); }, key);
    const bad = { 'cut off in the middle': todayBackup.slice(0, Math.floor(todayBackup.length / 2)), 'cut off just before the end': todayBackup.slice(0, -1), 'plain text': 'hello this is not a backup', 'a number': '42', 'a JSON string': '"abc"', 'empty object': '{}', 'an array': '[{"id":1}]', 'sessions is a string': '{"app":"gymlog","sessions":"x"}', 'html': '<html><body>404</body></html>', 'csv': 'date,exercise,weight\n2026-01-01,Bench,50', 'null': 'null' };
    for (const [name, text] of Object.entries(bad)) {
      const r = await importUI(t, text, 'merge');
      const same = await t.eval((k) => localStorage.getItem(k), key) === before && await t.eval(() => S.sessions.length) === 63;
      ok(!!r.refused && same, `${label}: ${name}: refused with a message, log untouched`, r);
      if (name === 'cut off in the middle') console.log('   message:', r.refused);
    }
    // valid shape, rubbish rows
    const r = await importUI(t, JSON.stringify({ app: 'gymlog', format: 2, sessions: [null, 5, { id: 'x' }, { date: 'nope', ex: [] }, { id: 'ok1', date: '2026-12-01', ex: [{ exId: 'bench_bb', sets: [{ w: 'abc', r: '5' }, null] }] }] }), 'merge');
    const now = await disk(t);
    ok(now.sessions.length === 64 && t.errors.filter(e => e.startsWith('pageerror')).length === 0, `${label}: a backup with rubbish rows: usable row added, no crash`, { n: now.sessions.length, r });
    await t.eval(() => { Router.tab('history'); }); await t.wait(800); await t.eval(() => { Router.tab('progress'); }); await t.wait(800);
    ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, `${label}: screens still open afterwards`, t.errors.slice(0, 3));
    await t.close();
  }
  { // original-app backup file, twice
    const t = await boot({ seed: {}, file, wait: 1500 });
    const text = seedOf('legacy').gymlog; const want = JSON.parse(text).sessions.length;
    await importUI(t, text, 'merge'); const one = (await disk(t)).sessions.length;
    await importUI(t, text, 'merge'); const two = (await disk(t)).sessions.length;
    ok(one === want && two === want, `${label}: original-app backup imported twice: ${want} workouts, no duplicates`, { one, two, want });
    await t.close();
  }
}
done('qa-data-04-backup');
