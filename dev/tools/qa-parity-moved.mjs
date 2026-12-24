// Every "moved" line of testlogs/moved.md that names a new place: is the thing really reachable there? (build under test, seed demo)
import { app } from './qa-parity-lib.mjs';
let fail = 0; const say = (ok, what, extra = '') => { if (!ok) fail++; console.log((ok ? 'PASS  ' : 'FAIL  ') + what + (extra ? '  -> ' + extra : '')); };
const topText = async (t) => (await t.snap()).topText;
const closeSheet = async (t) => { for (let i = 0; i < 3 && await t.has('.sheet.show [data-act="ui:close"]'); i++) { await t.page.locator('.sheet.show [data-act="ui:close"]').last().click(); await t.page.waitForTimeout(500); } };
{ // ---- workout
  const t = await app('new');
  await t.tap('[data-act="hm:start"]', { wait: 1200 });
  say(await t.has('[data-act="wk:restSheet"]'), 'workout: Rest timer pill under the header');
  await t.tap('[data-act="wk:all"]'); let d = await t.snap();
  say(/Add exercises/.test(d.topText) && /Workout notes/i.test(d.topText) && /Discard workout/.test(d.topText), 'focus: notes, Add exercises, Discard in the All exercises sheet');
  await closeSheet(t);
  await t.tap('[data-act="wk:exMenu"]'); d = await t.snap();
  say(['Swap exercise', 'Add warm-up sets', 'Rest timer for this exercise', 'Add exercise note', 'Link with next exercise', 'Move down', 'Remove exercise'].every(x => d.topText.includes(x)), 'focus: exercise menu from the ... button (swap, warm-up, rest, note, link, move, remove)');
  await closeSheet(t);
  await t.tap('[data-act="wk:setMenu"]'); say(/Warm-up/.test(await topText(t)) && /Drop set/.test(await topText(t)), 'focus: set-kind menu from the "Set 1 of 3" label'); await closeSheet(t);
  await t.tap('[data-act="wk:quick"]'); say(/Full details/.test(await topText(t)), 'focus: quick view from the exercise name'); await closeSheet(t);
  await t.tap('[data-act="wk:fDone"]', { wait: 900 });
  say(await t.has('[data-act="wk:restSkip"]') && !(await t.has('[data-act="wk:fDone"]')), 'focus: the rest countdown takes the place of Done');
  await t.tap('[data-act="wk:restSkip"]'); await t.tap('[data-act="wk:mode"]', { wait: 900 }); await t.tap('[data-act="wk:check"] >> nth=1', { wait: 900 });
  const bar = await t.eval(() => { const b = document.querySelector('[data-act="wk:restSkip"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { bottomGap: Math.round(innerHeight - r.bottom) }; });
  say(!!bar && bar.bottomGap < 120, 'list: rest countdown is a bar docked to the bottom edge', JSON.stringify(bar));
  await t.close(); }
{ // ---- editing a saved workout
  const t = await app('new');
  await t.go('session', { id: 'l_2026-12-21T17:20:00.000Z' }); await t.tap('[data-act="hi:edit"]', { wait: 1200 });
  say(await t.has('[data-act="wk:check"], [data-act="wk:setMenu"]') && !(await t.has('[data-act="wk:mode"]')) && !(await t.has('[data-act="wk:fDone"]')), 'editing a saved workout uses the list, no mode toggle');
  await t.close(); }
{ // ---- me
  const t = await app('new');
  for (const [r, head] of [['settings', 'Settings'], ['data', 'Backup and data'], ['tools', 'Tools'], ['goals', 'Goals'], ['about', 'About']]) {
    await t.go('home'); await t.go(r);
    const top = await t.eval((h) => { const e = [...document.querySelectorAll('h2,h3')].find(x => x.innerText.trim() === h && x.getBoundingClientRect().height > 0); return e ? Math.round(e.getBoundingClientRect().top) : null; }, head);
    say(top != null && top >= 0 && top < 500, `old route "${r}" opens Me at the "${head}" section`, 'heading at y=' + top);
  }
  await t.go('achievements'); say(await t.eval(() => { const e = document.querySelector('[data-act="pf:animal"]'); const r = e && e.getBoundingClientRect(); return !!r && r.top > 0 && r.top < 700; }), 'old route "achievements" opens Me at the animals');
  await t.go('profile'); await t.tap('[data-act="pf:editName"]'); say(/name/i.test(await t.eval(() => (document.querySelector('.dialog.show') || {}).innerText || '')), 'name editing by tapping the name at the top of Me');
  await t.page.locator('.dialog.show button').last().click(); await t.page.waitForTimeout(500);
  await t.go('goals'); await t.tap('[data-act="pf:bwOpen"]'); await t.tap('[data-act="pf:logBw"]', { wait: 900 }); say(/Log weight/.test(await topText(t)), 'bodyweight goal sheet keeps "Log today\'s weight"');
  await t.close(); }
{ // ---- train
  const t = await app('new');
  await t.go('train'); const d = await t.snap();
  say(d.acts.some(a => a.startsWith('tr:empty')) && d.acts.some(a => a.startsWith('tr:past')), 'train: Empty workout and Log a past workout links under Build a workout');
  say(d.acts.some(a => /nav:go \| Exercise library/.test(a)), 'train: Exercise library link at the bottom of the hub');
  say(/PLANNED|UP NEXT|TODAY/i.test(d.text) && d.acts.some(a => a.startsWith('tr:planDay')), 'train: Up next merged into the This week card with the week strip');
  await t.go('routine', { id: 'tpl_monday' }); await t.tap('[data-act="tr:more"]'); const m = await topText(t);
  say(['Edit routine', 'Duplicate', 'Change its day', 'in my routines', 'Delete routine'].every(x => m.includes(x)), 'train: Edit, Duplicate, Change its day, Move, Delete in the routine screen ... menu');
  await closeSheet(t); say(await t.has('[data-act="tr:edit"]'), 'train: Edit link on the routine screen');
  await t.go('library'); say((await t.snap()).text.includes('Add your own exercise') && await t.has('[data-act="tr:libNew"]'), 'library: Add your own exercise row and the + in the header');
  await t.close(); }
{ // ---- history + progress
  const t = await app('new');
  await t.go('history'); say((await t.page.locator('[data-act="hi:view"]').count()) === 2, 'log: List / Calendar two-icon toggle');
  await t.tap('[data-act="hi:view"] >> nth=1'); say(/Every week/.test((await t.snap()).text), 'log: heat map under the calendar ("Every week")');
  await t.go('progress'); let d = await t.snap();
  say(/On target in \d+ of the last \d+ full weeks/.test(d.text), 'progress: plain line under the week-by-week chart');
  say(d.acts.filter(a => a.startsWith('pg:wk')).length === 2, 'progress: Workouts / Volume switch on one card');
  say(/ALL TIME/i.test(d.text) && /Most often:/.test(d.text), 'progress: All time row with favourite day, time and routine');
  await t.tap('[data-act="pg:seg"][data-v="records"]'); d = await t.snap();
  say(/Key lifts/.test(d.text) && d.acts.some(a => a.startsWith('pg:pins')), 'progress: key lifts at the top of Lifts, with Edit');
  await t.tap('[data-act="pg:pins"]'); const pins = await topText(t);
  say(!/Progress overview/.test(pins), 'key lifts sheet says where the lifts show (they moved from Overview to Lifts)', JSON.stringify(pins.split('\n')[1]));
  await closeSheet(t);
  await t.go('muscles'); say((await t.page.locator('[data-act="pg:muscle"]').filter({ hasText: /[A-Za-z]/ }).count()) >= 13, 'progress: bars for all 13 muscles on the Muscles page');
  await t.close(); }
{ // ---- summary + builder
  const t = await app('new');
  await t.tap('[data-act="hm:other"]'); say(/Build a workout/.test(await topText(t)), 'builder: opens from the Forest\'s "Something else" list');
  await closeSheet(t);
  await t.tap('[data-act="hm:start"]', { wait: 1200 }); await t.tap('[data-act="wk:fDone"]', { wait: 700 }); await t.tap('[data-act="wk:finish"]', { wait: 900 });
  await t.page.locator('.dialog.show button').filter({ hasText: /Finish/ }).first().click(); await t.page.waitForTimeout(4500);
  const d = await t.snap();
  say(/Up next/.test(d.text) && d.acts.some(a => a.startsWith('su:share')) && d.acts.some(a => a.startsWith('su:done')) && d.acts.some(a => a.startsWith('su:more')), 'summary: Up next row, Share and Done in the bottom bar, close and more over the scene');
  await t.close(); }
console.log(fail ? `\n${fail} FAIL` : '\nall moved items are where the builders say');
process.exit(fail ? 1 : 0);
