import { app } from './qa-parity-lib.mjs';
for (const which of ['old', 'new']) {
  const t = await app(which);
  await t.go('progress'); await t.tap('[data-act="pg:seg"][data-v="records"]');
  console.log(which, 'lifts/records face headings:', await t.eval(() => [...document.querySelectorAll('.section-hd h2, h2, .pg-hd-meta, input')].filter(e => e.getBoundingClientRect().height > 0).map(e => (e.tagName === 'INPUT' ? 'INPUT[' + (e.placeholder || '') + ']' : e.innerText) + '@' + Math.round(e.getBoundingClientRect().top + scrollY)).join(' | ')));
  await t.close();
}
