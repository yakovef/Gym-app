import { app } from './qa-parity-lib.mjs';
const t = await app('new');
const cur = () => t.eval(() => Router.cur().name + (Router.cur().params && Router.cur().params.seg ? '/' + Router.cur().params.seg : ''));
await t.tap('[data-act="nav:tab"][data-tab="progress"]'); await t.page.locator('[data-act="nav:hub"]').filter({ hasText: 'Log' }).click(); await t.page.waitForTimeout(800);
await t.tap('[data-act="hi:view"] >> nth=1'); // calendar
await t.tap('[data-act="hi:day"] >> nth=3'); console.log('day sheet:', (await t.snap()).topText.replace(/\n/g, ' | ').slice(0, 200));
if (await t.has('.sheet.show [data-act="hi:open"]')) { await t.tap('.sheet.show [data-act="hi:open"]', { wait: 1000 }); console.log('opened:', await cur()); await t.tap('[data-act="nav:back"]', { wait: 900 }); console.log('back ->', await cur(), '| calendar still shown:', await t.has('[data-act="hi:calNav"]')); }
// Lifts -> exercise -> back keeps Lifts
await t.tap('[data-act="nav:tab"][data-tab="progress"]'); await t.tap('[data-act="pg:seg"][data-v="records"]'); await t.tap('[data-act="ex:open"] >> nth=0', { wait: 900 }); await t.tap('[data-act="nav:back"]', { wait: 900 });
console.log('Lifts > exercise > back ->', await cur(), '| Lifts selected:', await t.eval(() => (document.querySelector('.hub .on') || {}).innerText));
// Body face -> Log weight sheet
await t.tap('[data-act="pg:seg"][data-v="body"]'); console.log('body face log buttons:', (await t.snap()).acts.filter(a => /logW|logM|goal/.test(a)).map(a => a.slice(0, 40)).join(' ;; '));
// Me -> bodyweight goal -> log today's weight
await t.go('goals'); await t.tap('[data-act="pf:bwOpen"]'); await t.tap('[data-act="pf:logBw"]', { wait: 900 }); const d = await t.snap(); console.log('Me > Bodyweight > Log today\'s weight opens:', d.layer, '|', d.topText.replace(/\n/g, ' | ').slice(0, 160));
console.log('errors', t.errors.slice(0, 3));
await t.close();
