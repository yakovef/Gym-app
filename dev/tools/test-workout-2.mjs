// W1 workout — Gym/Home and the kit, "Not at home" swap, supersets, set kinds, notes, RPE, plates, swap/remove/reorder,
// plateau line, bodyweight/timed/cardio, lb, a fresh install. Run: node tools/test-workout-2.mjs
import { boot, ok, eq, summary } from './test-workout-lib.mjs';
const JUNK = /NaN|undefined|null|Infinity|\[object/;
const junk = (t) => t.eval(() => (document.getElementById('view').innerText + ' ' + document.getElementById('overlay-root').innerText));
const title = (t) => t.eval(() => document.querySelector('.wk-f-title').textContent);
const ph = (t, f) => t.eval((f) => { const i = document.querySelector(`.wk-f-in[data-f="${f}"]`); return i ? (i.value || i.placeholder) : null; }, f);

/* ---------- E. Gym / Home ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  ok(!('place' in (await t.active())), 'E a workout starts at the gym (no place field)');
  ok(await t.eval(() => document.querySelector('.wk-place [data-v="gym"]').classList.contains('on')), 'E Gym is marked');
  ok(!(await t.page.$('.wk-away')), 'E no "Not at home" at the gym');
  for (let i = 0; i < 3; i++) await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  eq(await title(t), 'Overhead Triceps Extension (Dumbbell)', 'E on a dumbbell exercise');
  const gymW = await ph(t, 'w');
  eq(gymW, String(await t.eval(() => Kit.suggest('oh_ext_db', S.active.ex[3].lo, S.active.ex[3].hi, 'gym', S.active.start, null).w)), 'E gym prefill = Kit.suggest(gym)');
  await t.wait(300);
  await t.tap('.wk-place [data-v="home"]'); await t.wait(350);
  eq((await t.active()).place, 'home', 'E Home sets a.place');
  ok(await t.eval(() => document.querySelector('.wk-place [data-v="home"]').classList.contains('on')), 'E Home is marked');
  eq(await title(t), 'Overhead Triceps Extension (Dumbbell)', 'E stays on the same exercise');
  const sug = await t.eval(() => Kit.suggest('oh_ext_db', S.active.ex[3].lo, S.active.ex[3].hi, 'home', S.active.start, null));
  eq([await ph(t, 'w'), await ph(t, 'r')], [String(sug.w), String(sug.r)], 'E home prefill = Kit.suggest(home)');
  ok([8, 12, 16].includes(+(await ph(t, 'w'))), 'E home prefill is a dumbbell that exists', await ph(t, 'w'));
  ok(/Per dumbbell · 8, 12, 16 kg$/.test(await t.eval(() => document.querySelector('.wk-st-cap').textContent)), 'E the caption names the kit');
  ok(!(await t.page.$('.wk-away')), 'E no "Not at home" for a move the kit can do');
  // steps walk the kit: 16 → 12 → 8 → stop; 8 → 12 → 16 → stop
  const w = () => t.eval(() => S.active.ex[3].sets[0].w);
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]'); const a1 = await w();
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]'); const a2 = await w();
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]', { force: true }); const a3 = await w();   // dimmed (aria-disabled) at the end of the kit
  eq([a1, a2, a3], [12, 8, 8], 'E − steps 16 → 12 → 8 and stops');
  ok(await t.eval(() => document.querySelector('.wk-st-b[data-f="w"][data-step="-1"]').classList.contains('end')), 'E − is dimmed at the lightest');
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]'); const b1 = await w();
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]'); const b2 = await w();
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]', { force: true }); const b3 = await w();
  eq([b1, b2, b3], [12, 16, 16], 'E + steps 8 → 12 → 16 and stops');
  ok(await t.eval(() => document.querySelector('.wk-st-b[data-f="w"][data-step="1"]').classList.contains('end')), 'E + is dimmed at the heaviest');
  // nothing off-kit is ever prefilled at home
  const offKit = await t.eval(() => S.active.ex.filter(e => Kit.weights(e.exId, 'home')).map(e => [e.exId, Kit.suggest(e.exId, e.lo, e.hi, 'home', S.active.start, null)]).filter(([id, s]) => s && s.w != null && !Kit.weights(id, 'home').includes(s.w)));
  eq(offKit, [], 'E no off-kit suggestion');
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  ok([8, 12, 16].includes(+(await ph(t, 'w'))), 'E set 2 prefill stays on the kit');
  // "Not at home" on the barbell exercise, with a one-tap swap
  for (let i = 0; i < 3; i++) await t.tap('[data-act="wk:fStep"][data-dir="-1"]');
  eq(await title(t), 'Bench Press (Barbell)', 'E back on the bench press');
  const away = await t.eval(() => { const el = document.querySelector('.wk-away'); return el ? el.innerText.replace(/\s+/g, ' ').trim() : null; });
  ok(away && /^Not at home/.test(away), 'E quiet "Not at home" hint', away);
  const alt = await t.eval(() => Ex.similar('bench_bb').filter(x => Kit.canDo(x.id, 'home'))[0]);
  ok(away.includes('Use ' + alt.name), 'E offers the first similar move the kit can do', [away, alt.name]);
  ok(await t.eval(() => document.querySelector('.wk-away-b').getBoundingClientRect().height >= 34), 'E swap button present');
  await t.shot('workout/t/E-away');
  await t.tap('.wk-away-b'); await t.wait(200);
  eq((await t.active()).ex[0].exId, alt.id, 'E one tap swaps');
  eq(await title(t), alt.name, 'E the swap is in front');
  ok(!(await t.page.$('.wk-away')), 'E the hint is gone');
  eq(await t.eval(() => Tpl.get('tpl_monday').ex[0].exId), 'bench_bb', 'E the routine is not changed by a home swap');
  ok((await t.active()).ex[0].oneOff === true, 'E marked as a one-off swap');
  await t.page.click('.toast .t-act'); await t.wait(200);
  eq((await t.active()).ex[0].exId, 'bench_bb', 'E Undo swaps back');
  ok(await t.page.$('.wk-away'), 'E the hint is back');
  // list mode shows the same
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  eq(await t.eval(() => [document.querySelectorAll('#wk-list .wk-away').length, S.active.ex.filter(e => !Kit.canDo(e.exId, 'home')).length]), [5, 5], 'E list: hint on every exercise the kit cannot do, and only those');
  ok(await t.eval(() => [...document.querySelectorAll('#wk-list .wk-card')].slice(2, 4).every(c => [...c.querySelectorAll('.wk-row [data-f="w"]')].every(i => [8, 12, 16].includes(+(i.value || i.placeholder))))), 'E list: dumbbell rows prefill on the kit');
  await t.shot('workout/t/E-list-home', true);
  ok(!JUNK.test(await junk(t)), 'E no junk text');
  // finish at home → session.place
  await t.tap('[data-act="wk:finish"]'); await t.confirm(true); await t.wait(400);
  eq(await t.eval(() => S.sessions[S.sessions.length - 1].place), 'home', 'E the session remembers it was at home');
  // and back to gym deletes the field
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('.wk-place [data-v="home"]'); await t.wait(350);
  await t.tap('.wk-place [data-v="gym"]'); await t.wait(350);
  ok(!('place' in (await t.active())), 'E Gym deletes a.place');
  eq(await t.eval(() => document.querySelector('#wk-list .wk-row [data-f="w"]').placeholder), '65', 'E gym prefill is back');
  t.noErrors('E');
  await t.close();
}

/* ---------- F. supersets ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('.wk-f-more'); await t.choose('Link with next exercise');
  let a = await t.active();
  ok(a.ex[0].link === true, 'F linked with the next exercise');
  ok(/superset/i.test(await t.eval(() => document.querySelector('.wk-f-eyebrow').textContent)), 'F the header says superset');
  ok(/Superset/.test(await t.eval(() => document.querySelector('.wk-f-hint').textContent)), 'F the hint says no rest before the next exercise');
  await t.wait(300);
  await t.tap('[data-act="wk:fDone"]'); await t.wait(200);
  a = await t.active();
  ok(a.ex[0].sets[0].done && a.restEnd === null, 'F no rest inside the superset');
  eq(await title(t), 'Triceps Pushdown (Rope)', 'F the partner exercise comes to the front');
  await t.wait(380);
  await t.tap('[data-act="wk:fDone"]'); await t.wait(200);
  a = await t.active();
  ok(a.ex[1].sets[0].done && a.restEnd > 0, 'F rest starts after the last exercise of the group');
  eq(await title(t), 'Bench Press (Barbell)', 'F back to the first exercise for the next round');
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Set 2 of 4', 'F round 2');
  eq(await t.eval(() => document.getElementById('wk-f-rest-n').textContent), 'Next: Bench Press (Barbell) · 65 kg × 7', 'F the rest names the next exercise');
  await t.skipRest();
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  eq(await t.eval(() => [...document.querySelectorAll('.wk-all-row')].map(r => r.querySelectorAll('.wk-ss-tag').length)), [1, 1, 0, 0, 0, 0], 'F the sheet tags the two linked exercises');
  await t.shot('workout/t/F-all-superset');
  await t.closeSheet();
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  eq(await t.eval(() => [...document.querySelectorAll('.wk-card')].slice(0, 3).map(c => c.className.replace(/wk-card|collapsed|all-done/g, '').trim().replace(/\s+/g, ' '))), ['ss ss-first', 'ss ss-last', ''], 'F list: the bracket joins the two cards');
  await t.shot('workout/t/F-list-superset');
  await t.tap('.wk-card .wk-more'); await t.choose('Unlink');
  ok((await t.active()).ex[0].link === false, 'F unlink');
  t.noErrors('F');
  await t.close();
}

/* ---------- G. set kinds, warm-ups, delete/add set, notes ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('.wk-f-setl'); await t.choose('Warm-up');
  eq((await t.active()).ex[0].sets[0].k, 'w', 'G set 1 → warm-up');
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Warm-up', 'G label says warm-up');
  await t.page.click('.wk-f-in[data-f="w"]'); await t.page.keyboard.type('40'); await t.page.keyboard.press('Enter'); await t.page.keyboard.type('10'); await t.page.keyboard.press('Enter');
  let a = await t.active();
  ok(a.ex[0].sets[0].done && a.ex[0].sets[0].w === 40 && a.restTotal === 60, 'G warm-up logged; its rest is capped at 1 min', [a.ex[0].sets[0], a.restTotal]);
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Set 1 of 3', 'G working sets count without the warm-up');
  eq(await ph(t, 'w'), '65', 'G the warm-up weight does not leak into working sets');
  await t.skipRest();
  await t.tap('.wk-f-dot:nth-child(4)');
  await t.tap('.wk-f-setl'); await t.choose('Drop set');
  await t.tap('.wk-f-dot:nth-child(3)');
  await t.tap('.wk-f-setl'); await t.choose('Failure');
  a = await t.active();
  eq(a.ex[0].sets.map(s => s.k), ['w', 'n', 'f', 'd'], 'G kinds: warm-up, normal, failure, drop');
  eq(await t.eval(() => [...document.querySelectorAll('.wk-f-dot')].map(d => (d.className.match(/ k-\w/) || [''])[0].trim())), ['k-w', 'k-n', 'k-f', 'k-d'], 'G dots carry the kinds');
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Failure set', 'G label says failure');
  // warm-up sets from the tool (stubbed in an --only build)
  await t.eval(() => { Tools.warmup = (id, kg) => [{ w: 20, r: 10 }, { w: 40, r: 5 }]; });
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  await t.wait(300);
  await t.tap('.wk-f-more'); await t.choose('Add warm-up sets'); await t.wait(100);
  a = await t.active();
  eq(a.ex[1].sets.map(s => s.k), ['w', 'w', 'n', 'n', 'n'], 'G warm-up sets are added in front');
  eq([await ph(t, 'w'), await ph(t, 'r')], ['20', '10'], 'G the first warm-up is in front, prefilled');
  // add a set, delete it, undo
  await t.tap('.wk-f-add'); await t.wait(100);
  a = await t.active();
  eq(a.ex[1].sets.length, 6, 'G + adds a set');
  eq(a.fs, a.ex[1].sets[0].id, 'G the cursor stays on the set still to do');
  await t.tap('.wk-f-dot:nth-child(6)');
  await t.tap('.wk-f-setl'); await t.choose('Delete set'); await t.wait(100);
  eq((await t.active()).ex[1].sets.length, 5, 'G delete set');
  await t.page.click('.toast .t-act'); await t.wait(200);
  eq((await t.active()).ex[1].sets.length, 6, 'G undo brings it back');
  // exercise note
  await t.wait(300);
  await t.tap('.wk-f-more'); await t.choose('Add exercise note');
  await t.wait(200); await t.page.fill('#dlg-input', 'Elbows in <b>'); await t.wait(200); await t.page.click('.dialog [data-dv="ok"]'); await t.wait(400);
  eq((await t.active()).ex[1].note, 'Elbows in <b>', 'G note saved');
  eq(await t.eval(() => document.querySelector('.wk-f-info .wk-note').textContent.trim()), 'Elbows in <b>', 'G note shown (escaped)');
  eq(await t.eval(() => Ex.prefs('pushdown_rope').note), 'Elbows in <b>', 'G note remembered for the exercise');
  ok(!JUNK.test(await junk(t)), 'G no junk text');
  // list mode: uncheck and re-check
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  eq(await t.eval(() => [...document.querySelectorAll('.wk-card:first-of-type .wk-bdg')].map(b => b.textContent.trim())), ['W', '1', 'F', 'D'], 'G list badges');
  await t.tap('.wk-card:first-of-type .wk-row.done .wk-check'); await t.wait(100);
  ok(!(await t.active()).ex[0].sets[0].done, 'G list: tap a done check to undo it');
  t.noErrors('G');
  await t.close();
}

/* ---------- H. RPE, plate calculator, keypad bar ---------- */
{
  const t = await boot();
  await t.eval(() => { S.settings.showRPE = true; Store.commit(); window.__pl = []; Tools.plates = (kg) => { window.__pl.push(kg); }; });
  await t.start({ tplId: 'tpl_monday' });
  eq(await t.eval(() => [...document.querySelectorAll('.wk-st')].map(s => s.dataset.f)), ['w', 'r', 'rpe'], 'H RPE has its own stepper');
  const m = await t.eval(() => { const d = document.querySelector('.wk-f-done').getBoundingClientRect(); return { bottom: d.bottom, vh: innerHeight, sh: document.documentElement.scrollHeight }; });
  ok(m.bottom <= m.vh, 'H Done still on screen with RPE on', m);
  await t.tap('.wk-st-b[data-f="rpe"][data-step="1"]');
  eq((await t.active()).ex[0].sets[0].rpe, 7, 'H first tap gives RPE 7');
  await t.tap('.wk-st-b[data-f="rpe"][data-step="1"]'); await t.tap('.wk-st-b[data-f="rpe"][data-step="1"]');
  eq((await t.active()).ex[0].sets[0].rpe, 8, 'H RPE steps by 0.5');
  await t.shot('workout/t/H-rpe');
  await t.tap('.wk-st-pl');
  eq(await t.eval(() => window.__pl), [65], 'H Plates opens the calculator with the weight in front');
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  eq((await t.active()).ex[0].sets[0].rpe, 8, 'H RPE logged with the set');
  ok((await t.active()).ex[0].sets[1].rpe == null, 'H RPE is not carried to the next set');
  // keypad bar: steps, plates, next
  await t.page.click('.wk-f-in[data-f="w"]'); await t.wait(100);
  const kb = await t.eval(() => [...document.querySelectorAll('#wk-kb .wk-kb-b')].map(b => (b.dataset.op || '') + ':' + b.textContent.trim()));
  ok(kb.some(x => /^dec/.test(x)) && kb.some(x => /^inc/.test(x)) && kb.some(x => /^plates/.test(x)) && kb.some(x => /^next/.test(x)), 'H keypad bar has −, +, plates, next', kb);
  await t.page.click('#wk-kb [data-op="inc"]'); await t.wait(60);
  eq((await t.active()).ex[0].sets[1].w, 67.5, 'H keypad bar + steps the weight');
  ok(await t.eval(() => document.activeElement.classList.contains('wk-f-in')), 'H the field keeps focus');
  await t.page.click('#wk-kb [data-op="plates"]'); await t.wait(60);
  eq(await t.eval(() => window.__pl), [65, 67.5], 'H keypad bar plates');
  await t.eval(() => document.activeElement && document.activeElement.blur());
  // list mode with RPE
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  const lm = await t.eval(() => ({ cols: document.querySelectorAll('.wk-card:first-of-type .wk-row:nth-child(2) .wk-in').length, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  ok(lm.cols === 3 && lm.sw <= lm.iw, 'H list shows the RPE column without overflow', lm);
  await t.shot('workout/t/H-list-rpe');
  t.noErrors('H');
  await t.close();
}

/* ---------- I. swap, remove, reorder (menus), rename ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  const keys = (await t.active()).ex.map(e => e.key);
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  await t.tap('.wk-f-more'); await t.wait(340);
  const first = await t.eval(() => document.querySelector('.sheet .choice .c-title').textContent);
  ok(first === 'Swap exercise', 'I menu opens', first);
  await t.choose('Swap exercise');
  await t.wait(340);
  const sim = await t.eval(() => document.querySelector('.sheet.show .choice .c-title').textContent);
  await t.page.click('.sheet.show .choice'); await t.wait(450);
  await t.choose('Just this workout');
  let a = await t.active();
  eq(await t.eval(() => Ex.name(S.active.ex[0].exId)), sim, 'I swapped to the chosen exercise');
  ok(a.ex[0].sets[0].done && a.ex[0].sets[0].w === 65 && a.ex[0].sets.length === 4, 'I the sets entered are kept', a.ex[0].sets[0]);
  ok(a.ex[0].oneOff === true, 'I one-off swap is remembered');
  eq(await t.eval(() => Tpl.get('tpl_monday').ex[0].exId), 'bench_bb', 'I the routine stays the same');
  eq(await title(t), sim, 'I focus shows the new exercise');
  // move down, up
  await t.tap('.wk-f-more'); await t.choose('Move down');
  eq((await t.active()).ex.map(e => e.key).slice(0, 2), [keys[1], keys[0]], 'I move down');
  eq(await t.eval(() => document.querySelector('.wk-f-eyebrow').textContent), 'Exercise 2 of 6', 'I focus follows the moved exercise');
  await t.tap('.wk-f-more'); await t.choose('Move up');
  eq((await t.active()).ex.map(e => e.key).slice(0, 2), [keys[0], keys[1]], 'I move up');
  // remove with undo
  await t.tap('.wk-f-more'); await t.choose('Remove exercise'); await t.wait(100);
  eq((await t.active()).ex.length, 5, 'I remove exercise');
  eq(await title(t), 'Triceps Pushdown (Rope)', 'I focus moves on to the next thing to do');
  await t.page.click('.toast .t-act'); await t.wait(200);
  a = await t.active();
  ok(a.ex.length === 6 && a.ex[0].key === keys[0] && a.ex[0].sets[0].done, 'I undo brings it back with its sets');
  // rename
  await t.wait(300);
  await t.tap('.wk-ttl'); await t.wait(250); await t.page.fill('#dlg-input', 'Push day'); await t.wait(200); await t.page.click('.dialog [data-dv="ok"]'); await t.wait(400);
  eq((await t.active()).name, 'Push day', 'I rename');
  eq(await t.eval(() => document.querySelector('.wk-hdr .hdr-title').textContent), 'Push day', 'I header shows the new name');
  // exercise quick view
  await t.tap('.wk-f-name'); await t.wait(400);
  ok(await t.page.$('.sheet.show .wk-qv'), 'I tapping the name opens the quick view');
  ok(!JUNK.test(await junk(t)), 'I no junk text');
  await t.closeSheet();
  // rest timer sheet from the bar
  await t.tap('.wk-restbtn'); await t.wait(400);
  ok(await t.page.$('.sheet.show .wk-rs'), 'I "Rest timer" opens the timer sheet');
  await t.shot('workout/t/I-rest-sheet');
  await t.page.click('.sheet.show [data-act="wk:restPreset"][data-v="120"]'); await t.wait(200);
  eq((await t.active()).restTotal, 120, 'I a preset starts a rest');
  await t.closeSheet();
  ok(await t.page.$('#wk-f-act .wk-f-rest'), 'I the manual rest shows in the thumb zone');
  t.noErrors('I');
  await t.close();
}

/* ---------- J. plateau line ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  const real = await t.eval(() => { try { return Insights.plateau('bench_bb'); } catch (e) { return 'threw'; } });
  if (real === null) ok(!(await t.page.$('.wk-plateau')), 'J nothing shown when Insights.plateau is null');
  await t.eval(() => { Insights.plateau = (id) => id === 'bench_bb' ? { msg: 'Same top set for 3 sessions', target: { w: 65, r: 8 } } : null; });
  await t.tap('.wk-place [data-v="home"]'); await t.wait(350); await t.tap('.wk-place [data-v="gym"]'); await t.wait(350);   // re-reads the hints
  eq(await t.eval(() => document.querySelector('.wk-plateau').textContent.trim()), 'Same top set for 3 sessions · aim for 65 kg × 8', 'J one quiet line with the target');
  eq(await t.eval(() => document.querySelectorAll('.wk-plateau').length), 1, 'J one line');
  await t.shot('workout/t/J-plateau');
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  ok(!(await t.page.$('.wk-plateau')), 'J nothing for an exercise without a plateau');
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  eq(await t.eval(() => document.querySelectorAll('#wk-list .wk-plateau').length), 1, 'J list: one line on the right card');
  await t.eval(() => { Insights.plateau = () => { throw new Error('x'); }; });
  await t.tap('.wk-place [data-v="home"]'); await t.wait(350);
  ok(!(await t.page.$('.wk-plateau')), 'J a failing Insights.plateau shows nothing');
  t.noErrors('J');
  await t.close();
}

/* ---------- K. bodyweight, assisted, timed, cardio ---------- */
{
  const t = await boot();
  const n0 = await t.eval(() => S.sessions.length);
  await t.start({ empty: true });
  ok(await t.page.$('.wk-empty'), 'K empty workout shows the empty state');
  await t.eval(() => { ExUI.pick = async () => ['pushup', 'pullup_assisted', 'plank', 'run']; });
  await t.tap('.wk-empty [data-act="wk:addEx"]'); await t.wait(300);
  eq((await t.active()).ex.map(e => e.exId), ['pushup', 'pullup_assisted', 'plank', 'run'], 'K four exercises added');
  // bodyweight: reps is the main number, added weight optional
  eq(await title(t), 'Push-up', 'K push-up in front');
  eq(await t.eval(() => [...document.querySelectorAll('.wk-st')].map(s => s.dataset.f + (s.classList.contains('small') ? ':small' : ''))), ['w:small', 'r'], 'K bodyweight: reps big, added weight small');
  const r0 = await ph(t, 'r');
  await t.shot('workout/t/K-bw');
  if (!r0) {
    await t.tap('[data-act="wk:fDone"]'); await t.wait(100);
    ok(!(await t.active()).ex[0].sets[0].done, 'K Done without reps logs nothing');
  }
  await t.page.click('.wk-f-in[data-f="r"]'); await t.page.keyboard.type('15'); await t.eval(() => document.activeElement.blur()); await t.wait(380);
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  let a = await t.active();
  ok(a.ex[0].sets[0].done && a.ex[0].sets[0].r === 15 && !a.ex[0].sets[0].w, 'K bodyweight set logged without added weight', a.ex[0].sets[0]);
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]');
  ok((await t.active()).ex[0].sets[1].w > 0, 'K + adds weight to a bodyweight move');
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]');
  // assisted: stepping below zero
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  eq(await title(t), 'Assisted Pull-up (Machine)', 'K assisted pull-up');
  ok(/minus/.test(await t.eval(() => document.querySelector('.wk-st-cap').textContent)), 'K caption explains the minus number');
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]'); await t.tap('.wk-st-b[data-f="w"][data-step="-1"]');
  const aw = (await t.active()).ex[1].sets[0].w;
  ok(aw < 0, 'K − steps assistance below zero', aw);
  await t.page.click('.wk-f-in[data-f="r"]'); await t.page.keyboard.type('6'); await t.page.keyboard.press('Enter'); await t.skipRest();
  a = await t.active();
  ok(a.ex[1].sets[0].done && a.ex[1].sets[0].w === aw && a.ex[1].sets[0].r === 6, 'K assisted set logged', a.ex[1].sets[0]);
  // timed
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  eq(await title(t), 'Plank', 'K plank');
  eq(await t.eval(() => [...document.querySelectorAll('.wk-st')].map(s => s.dataset.f)), ['t'], 'K timed: one number');
  await t.tap('.wk-st-b[data-f="t"][data-step="1"]'); const h1 = (await t.active()).ex[2].sets[0].t;
  await t.tap('.wk-st-b[data-f="t"][data-step="1"]');
  eq((await t.active()).ex[2].sets[0].t - h1, 5, 'K hold steps by 5 s');
  await t.page.click('.wk-f-in[data-f="t"]'); await t.page.keyboard.press('Control+A'); await t.page.keyboard.type('1:30'); await t.eval(() => document.activeElement.blur()); await t.wait(100);
  eq((await t.active()).ex[2].sets[0].t, 90, 'K "1:30" is 90 seconds');
  eq(await ph(t, 't'), '1:30', 'K shown as min:sec');
  await t.shot('workout/t/K-timed');
  await t.wait(300);
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  ok((await t.active()).ex[2].sets[0].done, 'K timed set logged');
  eq(await ph(t, 't'), '1:30', 'K next hold is prefilled from the one just done');
  // cardio
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  eq(await title(t), 'Running', 'K running');
  eq(await t.eval(() => [...document.querySelectorAll('.wk-st')].map(s => s.dataset.f).sort()), ['d', 't'], 'K cardio: distance and time');
  await t.page.click('.wk-f-in[data-f="d"]'); await t.page.keyboard.type('5'); await t.eval(() => document.activeElement.blur());
  await t.tap('.wk-st-b[data-f="d"][data-step="1"]');
  eq((await t.active()).ex[3].sets[0].d, 5.1, 'K distance steps by 0.1');
  await t.page.click('.wk-f-in[data-f="t"]'); await t.page.keyboard.type('28:00'); await t.eval(() => document.activeElement.blur());
  await t.tap('.wk-st-b[data-f="t"][data-step="1"]');
  eq((await t.active()).ex[3].sets[0].t, 29 * 60, 'K cardio time steps by a minute');
  await t.shot('workout/t/K-cardio');
  await t.wait(300);
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  ok((await t.active()).ex[3].sets[0].done, 'K cardio logged');
  ok(!JUNK.test(await junk(t)), 'K no junk text');
  // list mode for the same workout
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  ok(!JUNK.test(await junk(t)), 'K list: no junk text');
  ok(await t.eval(() => document.documentElement.scrollWidth <= innerWidth), 'K list: no horizontal scroll');
  await t.shot('workout/t/K-list-types', true);
  await t.tap('[data-act="wk:finish"]'); await t.confirm(true); await t.wait(400);
  const s = await t.eval(() => S.sessions[S.sessions.length - 1]);
  eq(await t.eval(() => S.sessions.length), n0 + 1, 'K saved');
  eq(s.ex.map(e => [e.exId, e.sets.length]), [['pushup', 1], ['pullup_assisted', 1], ['plank', 1], ['run', 1]], 'K only logged sets are stored');
  ok(s.ex[2].sets[0].t === 90 && s.ex[3].sets[0].d === 5.1 && s.ex[3].sets[0].t === 1740 && s.ex[1].sets[0].w === aw, 'K values stored exactly', s.ex.map(e => e.sets[0]));
  t.noErrors('K');
  await t.close();
}

/* ---------- L. pounds ---------- */
{
  const t = await boot();
  await t.eval(() => { S.settings.units = 'lb'; Store.commit(); });
  await t.start({ tplId: 'tpl_monday' });
  eq(await t.eval(() => document.querySelector('.wk-st-u').textContent), 'lb', 'L unit shown');
  const v0 = await ph(t, 'w');
  ok(/^\d+(\.\d)?$/.test(v0), 'L tidy number', v0);
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]');
  const v1 = await t.eval(() => document.querySelector('.wk-f-in[data-f="w"]').value);
  ok(/^\d+(\.\d)?$/.test(v1) && +v1 > +v0, 'L a step gives a tidy bigger number', [v0, v1]);
  const kg = (await t.active()).ex[0].sets[0].w;
  ok(Math.abs(kg * 2.2046226218 - +v1) < 0.06, 'L stored in kg', [kg, v1]);
  await t.tap('[data-act="wk:fDone"]'); await t.wait(100);
  ok(/lb/.test(await t.eval(() => document.getElementById('wk-f-rest-n').textContent)), 'L next label in lb');
  ok(!JUNK.test(await junk(t)), 'L no junk text');
  await t.shot('workout/t/L-lb');
  t.noErrors('L');
  await t.close();
}

/* ---------- M. a fresh install ---------- */
{
  const t = await boot({ seed: 'fresh' });
  await t.eval(() => { if (!S.profile || !S.profile.onboarded) { S.profile = Object.assign({}, S.profile, { onboarded: true }); } });
  await t.start({ empty: true });
  ok(await t.page.$('.wk-empty'), 'M empty state on a fresh install');
  ok(!JUNK.test(await junk(t)), 'M no junk text (empty)');
  await t.shot('workout/t/M-fresh-empty');
  await t.eval(() => { ExUI.pick = async () => ['bench_bb', 'curl_db']; });
  await t.tap('.wk-empty [data-act="wk:addEx"]'); await t.wait(300);
  eq(await title(t), 'Bench Press (Barbell)', 'M first exercise in front');
  ok(!/Last time/.test(await t.eval(() => document.querySelector('.wk-f-info').innerText)), 'M no "Last time" without history');
  ok(!JUNK.test(await junk(t)), 'M no junk text (first time)');
  await t.shot('workout/t/M-fresh-first');
  await t.tap('[data-act="wk:fDone"]'); await t.wait(150);
  ok(!(await t.active()).ex[0].sets[0].done, 'M Done with nothing entered logs nothing');
  await t.eval(() => document.activeElement && document.activeElement.blur()); await t.wait(380);
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]');
  ok((await t.active()).ex[0].sets[0].w > 0, 'M + from nothing gives a first weight', (await t.active()).ex[0].sets[0].w);
  await t.page.click('.wk-f-in[data-f="r"]'); await t.page.keyboard.type('8'); await t.page.keyboard.press('Enter'); await t.wait(200);
  ok((await t.active()).ex[0].sets[0].done, 'M first set logged');
  await t.skipRest();
  await t.tap('.wk-hdr [data-act="wk:finish"]'); await t.confirm(true); await t.wait(400);
  eq(await t.eval(() => [S.sessions.length, S.active]), [1, null], 'M first workout saved');
  eq(await t.strayKeys(), [], 'M no storage key outside gymlog.next*');
  t.noErrors('M');
  await t.close();
}
summary('test-workout-2');
