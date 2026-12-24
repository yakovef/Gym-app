// The old History tab is now the "Log" face of Progress. Does the Progress tab come back to the face the owner left?
import { app } from './qa-parity-lib.mjs';
const t = await app('new');
const face = () => t.eval(() => Router.cur().name + ' / ' + ((document.querySelector('.hub .on') || {}).innerText || '-'));
await t.tap('[data-act="nav:tab"][data-tab="progress"]'); await t.tap('[data-act="pg:seg"][data-v="body"]');
await t.tap('[data-act="nav:tab"][data-tab="home"]'); await t.tap('[data-act="nav:tab"][data-tab="progress"]');
const a = await face(); console.log('Progress > Body, Forest, Progress again ->', a);
await t.page.locator('[data-act="nav:hub"]').filter({ hasText: 'Log' }).click(); await t.page.waitForTimeout(800);
await t.tap('[data-act="nav:tab"][data-tab="train"]'); await t.tap('[data-act="nav:tab"][data-tab="progress"]');
const b = await face(); console.log('Progress > Log,  Train,  Progress again ->', b);
await t.close();
const bad = /Body/.test(a) && !/history|Log/.test(b);
console.log(bad ? 'FAIL: Lifts and Body are remembered by the Progress tab, Log is not: the workout list is always Progress, then Log (old app: one tap on History)' : 'PASS');
process.exit(bad ? 1 : 0);
