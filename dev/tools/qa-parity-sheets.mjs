// For a list of (route, tap path) pairs, open the same thing in both apps and print what differs in the top layer.
import { app } from './qa-parity-lib.mjs';
const LAST = 'l_2026-12-21T17:20:00.000Z';
const cases = (await import('./' + process.argv[2])).default;
const run = async (which) => {
  const t = await app(which); const res = {};
  for (const [label, pre, taps] of cases) {
    try {
      await t.page.evaluate(() => { try { document.querySelectorAll('.sheet.show [data-act="ui:close"]').forEach(b => b.click()); } catch (e) {} });
      await t.page.waitForTimeout(300);
      for (const p of pre) { if (p.startsWith('go:')) { const [, r, ...j] = p.split(':'); await t.go(r, j.length ? JSON.parse(j.join(':')) : {}); } else if (p.startsWith('js:')) { await t.page.evaluate(p.slice(3)); await t.page.waitForTimeout(500); } }
      for (const s of taps) { if (s.startsWith('text:')) { await t.page.getByText(s.slice(5), { exact: true }).filter({ visible: true }).last().click({ timeout: 5000 }); await t.page.waitForTimeout(700); } else await t.tap(s); }
      const d = await t.snap();
      res[label] = { layer: d.layer, lines: (d.layer ? d.topText : d.text).split('\n').map(x => x.trim()).filter(Boolean), acts: [...new Set((d.layer ? d.topActs : d.acts).map(a => a.split(' | ')[0]))], route: d.route };
    } catch (e) { res[label] = { err: String(e).split('\n')[0] }; }
    for (let i = 0; i < 3; i++) { await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(250); }
  }
  if (t.errors.length) console.log(which, 'console errors:', t.errors.slice(0, 3));
  await t.close(); return res;
};
const [o, n] = [await run('old'), await run('new')];
for (const [label] of cases) {
  const a = o[label], b = n[label];
  console.log('\n=== ' + label);
  if (a.err || b.err) { console.log('  old:', a.err || 'ok (' + a.layer + ')', '\n  new:', b.err || 'ok (' + b.layer + ')'); if (a.err && b.err) continue; }
  const al = a.lines || [], bl = b.lines || [];
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const bs = new Set(bl.map(norm)), as = new Set(al.map(norm));
  console.log('  old layer:', a.layer, '| new layer:', b.layer, '| routes', a.route, b.route);
  console.log('  OLD-ONLY:', al.filter(x => !bs.has(norm(x))).join(' | ').slice(0, 900));
  console.log('  NEW-ONLY:', bl.filter(x => !as.has(norm(x))).join(' | ').slice(0, 900));
  const aa = new Set(a.acts || []), ba = new Set(b.acts || []);
  console.log('  acts old-only:', [...aa].filter(x => !ba.has(x)).join(', '), '| new-only:', [...ba].filter(x => !aa.has(x)).join(', '));
}
