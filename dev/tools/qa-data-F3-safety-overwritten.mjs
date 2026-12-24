// FINDING: the one safety copy made before "Replace everything" is overwritten by the next import (even a harmless Merge),
// so what the Replace deleted can no longer be brought back.
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const t = await boot({ seed: seedOf('demo'), file: FILE });
const importUI = async (text, mode) => { await t.eval(() => { while (Router.overlays().length) Router.back(); if (Router.cur().name !== 'data') Router.go('data'); }); await t.wait(700);
  await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, text); await t.wait(1700);
  const promise = await t.eval(() => (document.querySelector('.pf-imp .pf-imp-safe:last-child') || {}).innerText);
  await t.page.click(`[data-act="pf:impApply"][data-mode="${mode}"]`); if (mode === 'replace') await t.confirm(true); await t.wait(1100); return promise; };
const lastWeeksBackup = await t.eval(() => Backup.json());          // the owner's latest backup file (63 workouts)
// since that backup: one more workout, logged through the app
await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900); await tick(t, 3);
await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(1000);
const newId = await t.eval(() => S.sessions[S.sessions.length - 1].id);
// 1. Replace with the wrong (older, smaller) file by mistake
const wrong = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: JSON.parse(lastWeeksBackup).sessions.slice(0, 10), templates: [] });
const promise = await importUI(wrong, 'replace');
console.log('  the import sheet says:', promise);
ok(await t.eval((id) => Store.getSnapshots().some(x => x.state.sessions.some(s => s.id === id)), newId), 'after the mistaken Replace the safety copy holds the newest workout (undo would work now)');
// 2. the owner sees 10 workouts and fixes it the obvious way: imports the right backup file with Merge ("Nothing on this phone is deleted")
await importUI(lastWeeksBackup, 'merge');
const after = await t.eval((id) => ({ log: S.sessions.length, newestInLog: S.sessions.some(s => s.id === id), copies: Store.getSnapshots().map(x => ({ reason: x.reason, workouts: x.sessions, hasNewest: x.state.sessions.some(s => s.id === id) })) }), newId);
console.log('  after merging the right backup:', JSON.stringify(after));
ok(after.newestInLog || after.copies.some(c => c.hasNewest), 'the workout logged since the last backup can still be brought back after the follow-up Merge', after);
await t.close();
done('qa-data-F3-safety-overwritten ' + FILE);
