// Fixing a set that is already ticked (old: type over the number in its row). Focus mode: go back to the set and change it.
import { app } from './qa-parity-lib.mjs';
const t = await app('new');
await t.tap('[data-act="hm:start"]', { wait: 1200 }); await t.tap('[data-act="wk:fDone"]', { wait: 800 }); await t.tap('[data-act="wk:restSkip"]', { wait: 600 });
const set0 = () => t.eval(() => { const s = S.active.ex[0].sets[0]; return { w: s.w, r: s.r, done: s.done }; });
console.log('after Done:', JSON.stringify(await set0()));
await t.tap('[data-act="wk:fSet"] >> nth=0', { wait: 700 });
let d = await t.snap('new-focus-back');
console.log('back on set 1:', d.text.split('\n').filter(x => /Set 1|Done|Undo|Update|Save|logged/i.test(x)).join(' | '), '| acts:', [...new Set(d.acts)].filter(a => /fDone|fUndo|fStep|step|wk:in/i.test(a)).map(a => a.slice(0, 40)).join(' ;; '));
const steps = await t.eval(() => [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height > 0 && /rep/i.test(b.getAttribute('aria-label') || '')).map(b => b.getAttribute('aria-label') + ' [' + (b.dataset.act || b.dataset.hold || '') + ']'));
console.log('rep steppers:', steps.join(' ;; '));
await t.page.locator('button[aria-label="One rep more"]').filter({ visible: true }).first().click(); await t.page.waitForTimeout(600);
console.log('after +1 rep on the done set:', JSON.stringify(await set0()));
// typing
await t.page.locator('input[aria-label^="Reps"]').filter({ visible: true }).first().click(); await t.page.waitForTimeout(600);
d = await t.snap('new-focus-keypad'); console.log('keypad acts:', [...new Set(d.acts)].filter(a => /kb|kp|key/i.test(a)).map(a => a.slice(0, 30)).join(' ;; ').slice(0, 300));
console.log('errors', t.errors.slice(0, 3));
await t.close();
