// Workout details that the old list showed at a glance: exercise notes, the workout note, the keypad tools, minimise/resume.
import { app } from './qa-parity-lib.mjs';
for (const which of ['old', 'new']) {
  const t = await app(which);
  // a remembered exercise note + a superset link, set the way the app stores them
  await t.go('routine', { id: 'tpl_monday' });
  await t.tap('[data-act="tr:start"]', { wait: 1500 });
  if (await t.has('.dialog.show button')) { console.log(which, 'dialog on start:', (await t.snap()).topText.replace(/\n/g, ' | ')); }
  console.log(which, 'route', await t.eval(() => Router.cur().name), 'first ex', await t.eval(() => S.active && S.active.ex[0].exId));
  // exercise note through the menu
  await t.tap('[data-act="wk:exMenu"]');
  await t.page.locator('.sheet.show').getByText('Add exercise note').click(); await t.page.waitForTimeout(700);
  let d = await t.snap();
  console.log(which, 'note editor layer:', d.layer, '| inputs:', d.chg.filter(x => /note/i.test(x)).join(';'));
  console.log(which, 'dialog html:', await t.eval(() => (document.querySelector('.dialog.show') || {}).innerHTML.replace(/\s+/g, ' ').slice(0, 500)));
  const ta = t.page.locator('.dialog.show textarea, .dialog.show input').first();
  await ta.fill('Seat 4, wide grip QAPARITY'); await t.page.waitForTimeout(300);
  await t.page.locator('.dialog.show button').filter({ hasText: /Save|Done|OK/ }).first().click();
  await t.page.waitForTimeout(600); for (let i = 0; i < 2; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(200); }
  const stored = await t.eval(() => JSON.stringify(S.active.ex[0].note || S.active.ex[0].notes || (S.exPrefs[S.active.ex[0].exId] || {}).note || null));
  const visible = await t.eval(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (/QAPARITY/.test(n.nodeValue)) { const r = n.parentElement.getBoundingClientRect(); if (r.height > 0 && r.top >= 0 && r.bottom <= innerHeight) return true; } } return [...document.querySelectorAll('textarea,input')].some(e => /QAPARITY/.test(e.value) && e.getBoundingClientRect().height > 0); });
  console.log(which, 'exercise note stored:', stored, '| visible on the logging screen:', visible);
  // keypad: tap the weight
  await t.tap('[data-change="wk:fmt"], [data-input="wk:fmt"], input[aria-label^="Weight"]', { wait: 900 });
  d = await t.snap(which + '-keypad');
  console.log(which, 'after tapping weight: acts with kp/plates:', [...new Set(d.acts)].filter(a => /kp|plate|key|step/i.test(a)).map(a => a.slice(0, 40)).join(' ;; '));
  await t.page.keyboard.press('Escape');
  await t.page.evaluate(() => document.activeElement && document.activeElement.blur()); await t.page.waitForTimeout(400);
  // workout note
  if (which === 'new') { await t.tap('[data-act="wk:all"]'); d = await t.snap(); console.log('new All exercises sheet:', d.topText.replace(/\n/g, ' | ').slice(0, 500), '\n   acts:', [...new Set(d.topActs.map(a => a.split(' | ')[0]))].join(' '), '\n   inputs:', d.chg.join(';')); await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(400); }
  // minimise and look at home
  await t.tap('[data-act="wk:min"]', { wait: 900 });
  d = await t.snap(which + '-minimised');
  console.log(which, 'after minimise: route', d.route, '| resume controls:', [...new Set(d.acts)].filter(a => /resume|wk:|mini|active/i.test(a)).map(a => a.slice(0, 70)).join(' ;; '));
  console.log(which, 'errors', t.errors.slice(0, 3));
  await t.close();
}
