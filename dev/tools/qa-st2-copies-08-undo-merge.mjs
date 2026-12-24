// qa-st2-copies-08: two Merges in a row, through the screen. The copy made before the FIRST Merge holds nothing that
// the copy made before the second does not also hold, so _copiesPrune drops it. No workout is lost, but the log as it
// was before the first (mistaken) Merge can no longer be put back: every copy that is left contains what it added.
//   node tools/qa-st2-copies-08-undo-merge.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW;
const t = await boot({ seed: { 'gymlog.v2': seedOf('demo')['gymlog.v2'] }, file: FILE, now: undefined, wait: 1500 });
const mine = await t.eval(() => Backup.json());
const own = JSON.parse(mine);
// The mistake: an OLD backup of the owner's own log is merged. It brings back three workouts the owner had deleted
// on purpose since then. (A file that also adds an own exercise or changes pinned lifts keeps the first copy alive,
// because those blocks then differ; workouts, routines, body entries and goals alone do not.)
const gone = own.sessions.slice(10, 13).map(x => x.id);
await t.eval((gone) => { S.sessions = S.sessions.filter(x => !gone.includes(x.id)); Store.commit(); Store.flush(); }, gone);
const other = mine;
const merge = async (text) => {
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  await t.eval(() => { Act.run('pf:importPaste', document.body); }); await t.page.waitForSelector('#pf-paste', { timeout: 8000 }); await t.wait(450);
  await t.page.fill('#pf-paste', text); await t.page.click('[data-act="pf:pasteGo"]');
  await t.page.waitForSelector('[data-act="pf:impApply"][data-mode="merge"]', { timeout: 8000 }); await t.wait(500);
  await t.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await t.wait(1200);
  await t.eval(() => { Router.tab('home'); }); await t.wait(700);
};
const copies = () => t.eval(() => Store.getSnapshots().map(c => ({ reason: c.reason, n: c.sessions, foreign: c.state.sessions.filter(s => window.__gone.includes(s.id)).length })));
await t.eval((gone) => { window.__gone = gone; }, gone);
const n0 = await t.eval(() => S.sessions.length);
await merge(other);
const c1 = await copies(), n1 = await t.eval(() => S.sessions.length);
ok(n1 === n0 + 3 && c1.length === 1 && c1[0].n === n0 && c1[0].foreign === 0, 'after the mistaken Merge: ' + n1 + ' workouts, and one copy with the log as it was before (' + n0 + ' workouts): it can be undone', c1);
await merge(mine);                                    // the same file once more ("did it work?"): adds nothing
const c2 = await copies(), n2 = await t.eval(() => S.sessions.length);
console.log('  after the second Merge: ' + n2 + ' workouts in the log; copies: ' + JSON.stringify(c2));
ok(c2.some(c => c.foreign === 0), 'after a second Merge the first one can still be undone (a copy without the three workouts it brought back is still offered)', c2);
// what the owner is offered now
await t.eval(() => { Router.go('data'); }); await t.wait(700);
const row = await t.eval(() => { const b = document.querySelector('[data-act="pf:restoreSnap"]'); return b ? b.innerText.replace(/\n+/g, ' | ') : null; });
await t.eval(() => { Act.run('pf:restoreSnap', document.body); }); await t.wait(900);
const dlg = await t.dialogText(), choices = await t.eval(() => [...document.querySelectorAll('.sheet .choice')].map(x => x.innerText.replace(/\n+/g, ' | ')));
console.log('  Data screen row: ' + JSON.stringify(row) + '\n  on tapping it: ' + JSON.stringify(choices.length ? choices : dlg));
ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'no crashes', t.errors.slice(0, 2));
await t.close();
done('qa-st2-copies-08-undo-merge' + (live ? ' (live)' : ''));
