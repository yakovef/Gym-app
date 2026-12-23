// Experiment: what a small forest scene looks like on the first onboarding screen (fresh vs sample forest).
import { open } from './harness.mjs';
for (const phase of ['day', 'night', 'golden', 'twilight']) {
  const t = await open({ seed: 'fresh', file: 'dist/me.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 360, height: 740 });
  await t.eval((phase) => {
    S.settings.theme = phase; Theme.apply({ force: true });
    const v = document.getElementById('view');
    v.innerHTML = '<div id="a" style="height:190px;border-radius:20px;overflow:hidden;margin-top:20px"></div><div id="b" style="height:190px;border-radius:20px;overflow:hidden;margin-top:20px"></div><div id="c" style="height:190px;border-radius:20px;overflow:hidden;margin-top:20px"></div>';
    const wk = (i, stage) => ({ key: D.add(D.weekStart(D.today()), -7 * i), stage, full: stage === 4, bloom: i % 3 === 0 ? 2 : 0, current: i === 0 });
    Forest.mount(document.getElementById('a'), Grove.opts({}));
    Forest.mount(document.getElementById('b'), Grove.opts({ level: 5, weeks: [wk(5, 4), wk(4, 3), wk(3, 4), wk(2, 4), wk(1, 2), wk(0, 3)], wildlife: ['robin', 'squirrel', 'hare', 'fox'] }));
    Forest.mount(document.getElementById('c'), Grove.opts({ level: 2, weeks: [wk(1, 4), wk(0, 2)], wildlife: ['robin'] }));
  }, phase);
  await t.page.waitForTimeout(500);
  await t.shot('me/exp-scene-' + phase);
  console.log(phase, t.errors);
  await t.close();
}
