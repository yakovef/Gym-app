import { open } from './harness.mjs';
const theme = process.argv[2] || 'dark';
const t = await open({ seed: 'legacy', theme, file: 'dist/index.html' });
const p = t.page; await p.waitForTimeout(800);
if (theme === 'light') await t.eval(() => { S.settings.theme = 'light'; Theme.apply(); });
await t.shot('t2-' + theme + '-home');
// start up-next workout via UI
await t.eval(() => { const up = Plan.upNext(); Workout.start({ tplId: (up.tpl || S.templates[0]).id }); });
await p.waitForTimeout(800); await t.shot('t2-' + theme + '-workout');
// log first exercise sets via ghosts (tap checks)
const checks = await p.$$('[data-act="wk:check"]');
for (let i = 0; i < Math.min(3, checks.length); i++) { await checks[i].click(); await p.waitForTimeout(400); }
await t.eval(() => { if(S.active.restEnd) S.active.restEnd = Date.now() + 47000; });
await p.waitForTimeout(1200); await t.shot('t2-' + theme + '-workout-logged');
await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(300); await t.shot('t2-' + theme + '-workout-scrolled');
// focus a weight input to see keypad bar
const inp = p.locator('input[inputmode="decimal"]:visible').first();
if (await inp.count()) { await inp.click(); await p.waitForTimeout(500); await t.shot('t2-' + theme + '-workout-keypad'); await p.keyboard.press('Escape'); await t.eval(() => document.activeElement && document.activeElement.blur()); }
// finish
await t.eval(() => { S.active.ex.forEach((e, i) => { if(i < 3) e.sets.forEach(s => { if(!s.done){ s.w = s.w || 30; s.r = s.r || 10; s.done = true; s.at = Date.now(); } }); }); Store.flushActive(); });
await p.waitForTimeout(300);
await p.click('[data-act="wk:finish"]'); await p.waitForTimeout(900);
await t.shot('t2-' + theme + '-finish-dialog');
const choice = await p.$('.choice, .dialog [data-dv="1"]');
if (choice) { await choice.click(); await p.waitForTimeout(1200); }
await t.shot('t2-' + theme + '-summary');
await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(300); await t.shot('t2-' + theme + '-summary2');
console.log('route', await t.eval(() => Router.cur().name), 'errors', t.errors);
await t.close();
