import { app } from './qa-parity-lib.mjs';
const t = await app('new');
await t.go('progress');
const card = async () => t.page.evaluate(() => { const b = [...document.querySelectorAll('[data-act="pg:wk"]')].pop(); let c = b; while (c && !/card/.test(c.className)) c = c.parentElement; return (c || b.parentElement.parentElement).innerText.replace(/\n+/g, ' | '); });
console.log('WK workouts:', await card());
await t.page.locator('[data-act="pg:wk"]').filter({ hasText: 'Volume' }).click(); await t.page.waitForTimeout(700);
console.log('WK volume:', await card());
// muscle sheet
await t.page.locator('[data-act="pg:muscle"]').filter({ hasText: 'Chest' }).first().click(); await t.page.waitForTimeout(700);
const d = await t.snap(); console.log('MUSCLE SHEET:', d.topText.replace(/\n/g, ' | ').slice(0, 600));
await t.close();
