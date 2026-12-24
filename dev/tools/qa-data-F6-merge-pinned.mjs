// FINDING (minor): restoring a backup into an empty app with the primary button (Merge) leaves the pinned lifts behind.
import { boot, ok, done, richState, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const rich = richState(); rich.pinned = ['bench_bb', 'squat_bb', 'c_my_lift'];
let backup;
{ const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: TODAY, wait: 1500 }); backup = await t.eval(() => JSON.stringify(Store.exportObject())); await t.close(); }
const t = await boot({ seed: {}, file: FILE, wait: 1500 });
ok(await t.eval(() => Router.cur().name) === 'onboarding', 'empty app opens on the first screen');
await t.page.click('[data-act="pf:obRestore"]'); await t.wait(900);
const menu = await t.eval(() => Array.from(document.querySelectorAll('.sheet .choice, .sheet [data-act]')).map(x => (x.dataset.act || '') + ':' + x.innerText.replace(/\n+/g, ' ')).slice(0, 8));
console.log('  restore menu:', JSON.stringify(menu));
await t.eval(() => { while (Router.overlays().length) Router.back(); }); await t.wait(500);
await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, backup); await t.wait(1700);
const primary = await t.eval(() => { const b = document.querySelector('.pf-imp .btn.primary'); return b ? b.dataset.mode : null; });
await t.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await t.wait(1200);
const a = await t.eval(() => ({ workouts: S.sessions.length, pinned: S.pinned, units: S.settings.units, plan: Object.keys(S.plan.week).length }));
console.log('  primary button of the import sheet:', primary, '| after Merge:', JSON.stringify(a));
ok(a.workouts === rich.sessions.length, 'all workouts restored', a.workouts);
ok(a.pinned.length === 3, 'the 3 pinned lifts of the backup are restored too', a.pinned);
await t.close();
done('qa-data-F6-merge-pinned ' + FILE);
