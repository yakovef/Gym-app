import { open } from './harness.mjs';
const one = (s, n = 700) => s.replace(/\n+/g, ' | ').slice(0, n);
for (const [which, file] of [['old', '../index.html'], ['new', 'dist/next.html']]) {
  const t = await open({ seed: 'fresh', file, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, wait: 1500 });
  const snap = async () => t.page.evaluate(() => { const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }; return { route: Router.cur().name, text: document.body.innerText, acts: [...new Set([...document.querySelectorAll('[data-act]')].filter(vis).map(e => e.dataset.act + '|' + (e.getAttribute('aria-label') || e.innerText || '').replace(/\s+/g, ' ').slice(0, 30)))] }; });
  let d = await snap(); console.log('=====', which, 'fresh launch: route', d.route, '\n ', one(d.text), '\n  acts:', d.acts.join(' ;; ').slice(0, 600));
  // skip setup if possible, then look at home
  const skip = t.page.locator('[data-act="pf:obSkip"]').filter({ visible: true });
  if (await skip.count()) { await skip.first().click(); await t.page.waitForTimeout(1200); if (await t.page.locator('.dialog.show button').count()) { console.log('  skip dialog:', one(await t.page.locator('.dialog.show').innerText())); await t.page.locator('.dialog.show button').first().click(); await t.page.waitForTimeout(1200); } }
  d = await snap(); console.log('  after skip: route', d.route, '\n ', one(d.text, 900), '\n  acts:', d.acts.join(' ;; ').slice(0, 900));
  await t.page.screenshot({ path: `shots/qa-parity/${which}-fresh-home.png` });
  await t.close();
}
