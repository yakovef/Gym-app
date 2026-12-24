// A workout that changes the routine (one exercise removed, one extra set): does the summary still offer to update the routine?
import { app } from './qa-parity-lib.mjs';
for (const which of ['old', 'new']) {
  const t = await app(which);
  await t.tap('[data-act="hm:start"]', { wait: 1200 });
  if (which === 'new') await t.tap('[data-act="wk:mode"]', { wait: 900 });   // list in both, so the same taps apply
  await t.tap('[data-act="wk:addSet"] >> nth=0', { wait: 500 });
  for (let i = 0; i < 4; i++) { await t.tap('[data-act="wk:check"] >> nth=' + i, { wait: 400 }); }
  await t.page.evaluate(() => { const b = document.querySelector('[data-act="wk:restSkip"]'); if (b) b.click(); });
  await t.tap('[data-act="wk:finish"]', { wait: 900 });
  await t.page.locator('.dialog.show button').filter({ hasText: /Finish/ }).first().click(); await t.page.waitForTimeout(4500);
  const d = await t.snap();
  const lines = d.text.split('\n').filter(x => /routine|update|keep/i.test(x));
  console.log(which, 'route', d.route, '| routine lines:', lines.join(' | ').slice(0, 400), '| acts:', [...new Set(d.acts)].filter(a => /tpl/i.test(a)).join(' ;; '));
  await t.close();
}
