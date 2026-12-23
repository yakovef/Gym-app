// W1 workout — the screenshot set (shots/workout/final): key screens in day and night, two golden, two twilight,
// one 360 wide. Uses the full build. Run: node tools/test-workout-shots.mjs [outDir]
import { boot, ok, summary } from './test-workout-lib.mjs';
const FILE = process.env.WK_FILE || 'dist/workout-full.html';
const OUT = 'workout/' + (process.argv[2] || 'final');

async function session(phase, fn, opts = {}) {
  const t = await boot({ file: FILE, ...opts });
  await t.phase(phase);
  try { await fn(t); } finally { ok(t.errors.length === 0, `shots ${phase}: no console errors`, t.errors.slice(0, 2)); await t.close(); }
}
const done = async (t, n = 1) => { for (let i = 0; i < n; i++) { await t.tap('[data-act="wk:fDone"]'); await t.skipRest(); } };

/* focus: the set in front, then the rest in its place */
for (const [phase, a, b] of [['day', '01-focus-day', '02-focus-rest-day'], ['night', '03-focus-night', '04-focus-rest-night']]) {
  await session(phase, async (t) => {
    await t.start({ tplId: 'tpl_monday' });
    await done(t, 1);
    await t.wait(2600);                      // let the toast-free state settle
    await t.shot(`${OUT}/${a}`);
    await t.tap('[data-act="wk:fDone"]'); await t.wait(500);
    await t.shot(`${OUT}/${b}`);
  });
}
/* golden: focus at home on a dumbbell lift; list with a finished exercise */
await session('golden', async (t) => {
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('.wk-place [data-v="home"]'); await t.wait(350);
  for (let i = 0; i < 3; i++) await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  await done(t, 1);
  await t.wait(2600);
  await t.shot(`${OUT}/05-focus-home-golden`);
  await t.tap('[data-act="wk:fStep"][data-dir="-1"]'); await t.wait(300);
  await t.shot(`${OUT}/06-focus-not-at-home-golden`);
});
/* twilight: list mode with the docked rest bar; the All exercises sheet */
await session('twilight', async (t) => {
  await t.start({ tplId: 'tpl_monday' });
  await done(t, 5);
  await t.tap('[data-act="wk:mode"]'); await t.wait(400);
  await t.eval(() => window.scrollTo(0, 0));
  await t.tap('#wk-list .wk-card:nth-of-type(2) .wk-row:nth-child(2) .wk-check'); await t.wait(600);
  await t.shot(`${OUT}/07-list-rest-twilight`);
  await t.tap('#wk-rest [data-act="wk:restSkip"]'); await t.wait(300);
  await t.tap('[data-act="wk:mode"]'); await t.wait(400);
  await t.tap('[data-act="wk:all"]'); await t.wait(500);
  await t.shot(`${OUT}/08-all-exercises-twilight`);
});
/* list mode, day and night */
for (const [phase, name] of [['day', '09-list-day'], ['night', '10-list-night']]) {
  await session(phase, async (t) => {
    await t.start({ tplId: 'tpl_monday' });
    await done(t, 2);
    await t.tap('[data-act="wk:mode"]'); await t.wait(400);
    await t.eval(() => window.scrollTo(0, 0));
    await t.wait(300);
    await t.shot(`${OUT}/${name}`);
  });
}
/* the sheet, day; a superset in focus */
await session('day', async (t) => {
  await t.start({ tplId: 'tpl_monday' });
  await done(t, 4);
  await t.tap('.wk-f-more'); await t.choose('Link with next exercise');
  await done(t, 1);
  await t.wait(2600);
  await t.tap('[data-act="wk:all"]'); await t.wait(500);
  await t.shot(`${OUT}/11-all-exercises-day`);
});
/* bodyweight + timed, night */
await session('night', async (t) => {
  await t.start({ tplId: 'tpl_bonus_0' });
  await t.wait(400);
  await t.shot(`${OUT}/12-bodyweight-night`);
});
/* 360 wide */
await session('day', async (t) => {
  await t.start({ tplId: 'tpl_tuesday' });
  await done(t, 1);
  await t.wait(2600);
  await t.shot(`${OUT}/13-focus-360-day`);
}, { width: 360, height: 740 });
/* all sets done → Finish in the thumb zone; empty workout; editing a saved workout */
await session('day', async (t) => {
  await t.start({ empty: true });
  await t.wait(300);
  await t.shot(`${OUT}/14-empty-day`);
});
await session('night', async (t) => {
  await t.start({ tplId: 'tpl_bonus_0' });
  let g = 0; while (await t.page.$('[data-act="wk:fDone"]') && g++ < 20) await done(t, 1);
  await t.wait(2600);
  await t.shot(`${OUT}/15-all-done-night`);
});
await session('day', async (t) => {
  const id = await t.eval(() => Calc.sessionsDesc().find(s => s.tplId === 'tpl_friday').id);
  await t.eval((id) => { Workout.edit(id); }, id); await t.wait(500);
  await t.shot(`${OUT}/16-edit-day`);
});
summary('test-workout-shots');
