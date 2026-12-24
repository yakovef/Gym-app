// Screenshots of the preview build for a status report: the Forest at four times of day, then the main screens.
//   node tools/report-shots.mjs [file] [outdir]
import { open } from './harness.mjs';
import fs from 'node:fs';
const file = process.argv[2] || 'dist/next.html', out = process.argv[3] || 'shots/report';
fs.mkdirSync(out, { recursive: true });
const snap = async (t, name) => { await t.page.waitForTimeout(700); await t.page.screenshot({ path: `${out}/${name}.png` }); };
for (const [name, now, theme] of [['forest-morning', '2026-12-23T06:50:00+02:00', 'light'], ['forest-day', '2026-12-23T12:00:00+02:00', 'light'], ['forest-golden', '2026-12-23T16:20:00+02:00', 'light'], ['forest-night', '2026-12-23T21:30:00+02:00', 'dark']]) {
  const t = await open({ seed: 'demo', file, tz: 'Asia/Jerusalem', now, theme });
  await t.page.waitForTimeout(900); await snap(t, name);
  if (name === 'forest-day') {
    const go = async (fn, label) => { await t.eval(fn); await snap(t, label); };
    await go(() => Router.tab('train'), 'train');
    await go(() => Router.tab('progress'), 'progress');
    await go(() => { Router.tab('progress'); Router.go('muscles'); }, 'muscles');
    await go(() => { Router.tab('home'); Workout.start({ tplId: S.templates[0].id }); }, 'workout');
  }
  if (t.errors.length) console.log(name, 'errors', t.errors.slice(0, 2));
  await t.close();
}
console.log('done', fs.readdirSync(out).join(' '));
