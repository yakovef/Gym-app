import { app } from './qa-parity-lib.mjs';
const t = await app('new');
await t.tap('[data-act="nav:tab"][data-tab="progress"]'); await t.tap('[data-act="nav:hub"] >> text=Log');
console.log('after Progress > Log:', await t.eval(() => Router.cur().name));
await t.tap('[data-act="nav:tab"][data-tab="home"]'); await t.tap('[data-act="nav:tab"][data-tab="progress"]');
console.log('Forest, then Progress tab again lands on:', await t.eval(() => Router.cur().name + ' ' + JSON.stringify(Router.cur().params || {})));
console.log('active tab highlight:', await t.eval(() => [...document.querySelectorAll('#tabbar [data-tab]')].map(b => b.dataset.tab + (b.classList.contains('active') || b.getAttribute('aria-current') ? '*' : '')).join(' ')));
// from the forest: the "History" link and a week tree
await t.tap('[data-act="nav:tab"][data-tab="home"]');
const acts = await t.eval(() => [...new Set([...document.querySelectorAll('[data-act^="hm:"]')].map(e => e.dataset.act))]);
console.log('home acts:', acts.join(' '));
console.log('tree hit areas:', await t.eval(() => [...document.querySelectorAll('[data-act="hm:week"], [data-act="hm:tree"], [data-week]')].map(e => (e.getAttribute('aria-label') || e.dataset.week || '').slice(0, 50)).slice(0, 12)));
await t.close();
