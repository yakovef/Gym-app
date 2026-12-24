// Finish a short workout in both apps and compare the summary: what is shown and what can be tapped.
import { app } from './qa-parity-lib.mjs';
const out = {};
for (const which of ['old', 'new']) {
  const t = await app(which);
  await t.tap('[data-act="hm:start"]', { wait: 1200 });
  for (let i = 0; i < 3; i++) {
    if (which === 'old') await t.tap('[data-act="wk:check"] >> nth=' + i, { wait: 500 });
    else { await t.tap('[data-act="wk:fDone"]', { wait: 600 }); if (await t.has('[data-act="wk:restSkip"]')) await t.tap('[data-act="wk:restSkip"]', { wait: 500 }); }
  }
  if (await t.has('[data-act="wk:restSkip"]')) await t.page.locator('[data-act="wk:restSkip"]').filter({ visible: true }).first().click().catch(() => {});
  await t.page.waitForTimeout(500);
  await t.tap('[data-act="wk:finish"]', { wait: 1000 });
  let d = await t.snap(which + '-finish-dialog');
  console.log(which, 'finish layer:', d.layer, '|', d.topText.replace(/\n/g, ' | ').slice(0, 300));
  // confirm
  const btn = t.page.locator('.dialog.show button, .sheet.show button').filter({ hasText: /Finish|Save/ }).first();
  if (await btn.count()) { await btn.click(); }
  await t.page.waitForTimeout(4500);
  d = await t.snap('summary');
  out[which] = d;
  console.log('=====', which, 'route', d.route, 'layer', d.layer);
  console.log(d.text.replace(/\n/g, ' | ').slice(0, 1500));
  console.log('ACTS:', [...new Set(d.acts)].join(' ;; '));
  console.log('INPUTS:', d.chg.join(' ;; '));
  await t.page.screenshot({ path: `shots/qa-parity/${which}-summary-full.png`, fullPage: false });
  // the "more" menu
  for (const sel of ['[data-act="su:more"]', '[data-act="su:menu"]']) if (await t.has(sel)) { await t.tap(sel); const m = await t.snap(); console.log('MORE MENU:', m.topText.replace(/\n/g, ' | ')); await t.page.keyboard.press('Escape'); }
  console.log('errors', t.errors.slice(0, 3));
  await t.close();
}
