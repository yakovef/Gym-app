// qa-st2-copies-09: the preview's safety copies and "Delete the preview's data" (live build, after the switch).
// Workouts logged in the preview and then put aside there by "Copy my log again" live only in the preview's safety
// copies. Does the delete question say so (as "Delete safety copies" does for the app's own copies)?
//   node tools/qa-st2-copies-09-drop-preview.mjs
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
let t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
const dump = await t.eval(() => {
  const mk = (id) => Object.assign(JSON.parse(JSON.stringify(S.sessions[0])), { id, name: 'Logged in the preview', date: '2026-12-21' });
  S.sessions.push(mk('pv_only_1'), mk('pv_only_2')); Store.commit(); Store.flush();           // two workouts trained with the preview
  if (!Store.snapshot('before copying again')) return null; Store.recopyLive();                // "Copy my log again"
  S.sessions.push(mk('pv_later')); Store.commit(); Store.flush();                             // one more workout afterwards
  const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== '__seeded') o[k] = localStorage.getItem(k); } return o;
});
ok(dump && /pv_only_1/.test(dump['gymlog.next.snapshots']) && !/pv_only_1/.test(dump['gymlog.next']), 'setup: after "Copy my log again" the two preview workouts are only in the preview\'s safety copy');
await t.close();
t = await boot({ seed: dump, file: LIVE, now: undefined, wait: 1500 });
const info = await t.eval(() => { const i = Store.previewInfo(); const r = Store.adoptPreview({}); return { extra: i && i.extra, added: r && r.added, n: S.sessions.length }; });
ok(info.extra === 1 && info.added === 1, 'live app: the one workout that is in the preview\'s log is offered and brought over', info);
await t.eval(() => { Router.go('data'); }); await t.wait(900);
const row = await t.eval(() => { const b = document.querySelector('[data-act="pf:dropPreview"]'); return b ? b.innerText.replace(/\n+/g, ' | ') : null; });
ok(!!row, 'the Data screen offers "Delete the preview\'s data"', row);
await t.eval(() => { Act.run('pf:dropPreview', document.body); }); await t.wait(900);
const dlg = await t.dialogText();
console.log('  the question: ' + JSON.stringify(dlg));
const says = /safety cop|2 workouts|not in (this|your) log/i.test(dlg || '') && !/Nothing in it(s log)? is waiting/i.test((dlg || '').replace(/\s+/g, ' ')) || /safety copies hold/i.test(dlg || '');
await t.confirm(true); await t.wait(700);
const left = await t.eval(() => { const all = []; for (let i = 0; i < localStorage.length; i++) all.push(localStorage.getItem(localStorage.key(i)) || ''); return { anywhere: all.some(v => /pv_only_1/.test(v)), inLog: S.sessions.some(s => s.id === 'pv_only_1'), keys: Object.keys(localStorage).filter(k => k.startsWith('gymlog.next')) }; });
ok(says || left.anywhere, 'deleting the preview\'s data does not silently remove workouts that exist nowhere else (the question names them, or they are kept)', { question: dlg, stillAnywhere: left.anywhere });
await t.close();
done('qa-st2-copies-09-drop-preview');
