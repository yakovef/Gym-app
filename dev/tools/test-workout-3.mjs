// W1 workout — edit a saved workout, log a past day, discard with undo, an empty workout, finishing with unchecked
// sets, a workout already in progress, a stale draft, small screens. Run: node tools/test-workout-3.mjs
import { boot, ok, eq, summary, NOW } from './test-workout-lib.mjs';
const JUNK = /NaN|undefined|null|Infinity|\[object/;
const junk = (t) => t.eval(() => (document.getElementById('view').innerText + ' ' + document.getElementById('overlay-root').innerText));

/* ---------- N. edit a saved workout ---------- */
{
  const t = await boot();
  const before = await t.eval(() => { const s = S.sessions[S.sessions.length - 1]; s.place = 'home'; Store.commit(); return JSON.parse(JSON.stringify(s)); });
  const n0 = await t.eval(() => S.sessions.length);
  await t.eval((id) => { Workout.edit(id); }, before.id); await t.wait(450);
  ok(await t.page.$('#wk-list .wk-card') && !(await t.page.$('#wk-focus')), 'N editing is always the list');
  ok(!(await t.page.$('.wk-mode')), 'N no mode toggle while editing');
  ok(!(await t.page.$('.wk-restbtn')), 'N no rest timer while editing');
  let a = await t.active();
  ok(a.editingId === before.id && a.place === 'home' && a.date === before.date, 'N the draft carries the session id, date and place');
  ok(a.ex.every(e => e.sets.every(s => s.done)), 'N every saved set is ticked');
  ok(await t.eval(() => document.querySelector('.wk-place [data-v="home"]').classList.contains('on')), 'N place shows Home');
  ok(await t.page.$('.wk-banner'), 'N a banner says what is being edited');
  ok(!JUNK.test(await junk(t)), 'N no junk text');
  await t.shot('workout/t/N-edit');
  const inp = '.wk-card:first-of-type .wk-row:nth-child(1) [data-f="r"]';
  const old = await t.eval((sel) => +document.querySelector(sel).value, inp);
  await t.page.click(inp); await t.page.keyboard.press('Control+A'); await t.page.keyboard.type(String(old + 2)); await t.eval(() => document.activeElement.blur());
  await t.wait(200);
  eq((await t.active()).restEnd, null, 'N no rest starts while editing');
  await t.tap('[data-act="wk:finish"]'); await t.wait(500);
  if (await t.page.$('.dialog')) await t.confirm(true);
  let after = await t.eval((id) => ({ n: S.sessions.length, s: JSON.parse(JSON.stringify(Calc.getSession(id))), active: S.active, mode: S.settings.logMode }), before.id);
  eq(after.n, n0, 'N saving an edit adds no session');
  eq(after.active, null, 'N the draft is cleared');
  eq(after.s.ex[0].sets[0].r, old + 2, 'N the change is saved');
  eq([after.s.id, after.s.date, after.s.start, after.s.place, after.s.tplId], [before.id, before.date, before.start, 'home', before.tplId], 'N id, date, start, place and routine are kept');
  eq(after.s.ex.map(e => [e.exId, e.sets.length]), before.ex.map(e => [e.exId, e.sets.length]), 'N nothing else changed');
  eq(after.mode, undefined, 'N editing does not touch the log mode');
  // edit again: Gym removes the place; discard keeps the saved workout
  await t.eval((id) => { Workout.edit(id); }, before.id); await t.wait(450);
  await t.tap('.wk-place [data-v="gym"]'); await t.wait(350);
  await t.tap('[data-act="wk:finish"]'); await t.wait(500);
  if (await t.page.$('.dialog')) await t.confirm(true);
  ok(await t.eval((id) => !('place' in Calc.getSession(id)), before.id), 'N switching to Gym removes session.place');
  await t.eval((id) => { Workout.edit(id); }, before.id); await t.wait(450);
  await t.page.click(inp); await t.page.keyboard.press('Control+A'); await t.page.keyboard.type('99'); await t.eval(() => document.activeElement.blur());
  await t.eval(() => window.scrollTo(0, document.body.scrollHeight)); await t.wait(100);
  await t.tap('.wk-discard'); await t.confirm(true);
  eq(await t.eval((id) => [Calc.getSession(id).ex[0].sets[0].r, S.active], before.id), [old + 2, null], 'N discarding an edit leaves the saved workout as it was');
  t.noErrors('N');
  await t.close();
}

/* ---------- O. log a past day ---------- */
{
  const t = await boot();
  const n0 = await t.eval(() => S.sessions.length);
  await t.start({ tplId: 'tpl_tuesday', date: '2026-12-20' });
  let a = await t.active();
  ok(a.past === true && a.date === '2026-12-20', 'O the draft is for the past day', [a.past, a.date]);
  ok(await t.page.$('#wk-list .wk-card') && !(await t.page.$('.wk-mode')), 'O a past day is logged in the list');
  ok(/Dec 20|20 Dec|Sunday/.test(await t.eval(() => document.querySelector('.wk-banner') ? document.querySelector('.wk-banner').innerText : document.querySelector('.wk-hdr').innerText)), 'O the screen says which day');
  ok(!(await t.page.$('#wk-clock')), 'O no running clock');
  await t.shot('workout/t/O-past');
  await t.wait(300);
  await t.tap('.wk-card:first-of-type .wk-row:nth-child(1) .wk-check'); await t.wait(200);
  a = await t.active();
  ok(a.ex[0].sets[0].done && a.ex[0].sets[0].w === 55 && a.ex[0].sets[0].r === 8 && a.restEnd === null, 'O ticking logs the prefilled set and starts no rest', [a.ex[0].sets[0], a.restEnd]);
  await t.tap('[data-act="wk:finish"]'); await t.confirm(true); await t.wait(400);
  const s = await t.eval(() => S.sessions.find(x => x.date === '2026-12-20'));
  ok(s && s.ex.length === 1 && s.ex[0].sets.length === 1, 'O saved on that day with the one logged set', s && s.ex.map(e => e.sets.length));
  eq(await t.eval(() => [S.sessions.length, S.active]), [n0 + 1, null], 'O one more session, draft cleared');
  // a date in the future is logged as today
  await t.start({ empty: true, date: '2027-01-05' });
  eq((await t.active()).date, '2026-12-23', 'O a future date becomes today');
  t.noErrors('O');
  await t.close();
}

/* ---------- P. discard with undo, the empty workout, unchecked sets ---------- */
{
  const t = await boot();
  const n0 = await t.eval(() => S.sessions.length);
  await t.eval(() => { window.__wake = 0; const on = Wake.on; Wake.on = function () { window.__wake++; return on.apply(this, arguments); }; });
  await t.start({ tplId: 'tpl_monday' });
  ok(await t.eval(() => window.__wake >= 1), 'P the screen is kept awake (Wake.on)');
  eq(await t.eval(() => [Workout.isActive(), Workout.elapsed()]), [true, 0], 'P Workout.isActive / elapsed');
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  await t.wait(1300);
  ok(await t.eval(() => { const d = JSON.parse(localStorage.getItem(STORE_KEY + '.active')); return d && d.ex[0].sets[0].done === true; }), 'P the draft is written to storage as you go');
  const draft = await t.active();
  // keep training
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  await t.tap('.sheet .wk-discard'); await t.confirm(false);
  ok(await t.eval(() => !!S.active), 'P "Keep training" keeps the workout');
  // discard
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  await t.tap('.sheet .wk-discard');
  await t.wait(340);
  ok(/1 completed set will be lost/.test(await t.eval(() => document.querySelector('.dialog').innerText)), 'P the question says what is lost');
  await t.shot('workout/t/P-discard');
  await t.page.click('.dialog [data-dv="1"]'); await t.wait(450);
  eq(await t.eval(() => [S.active, Router.cur().name, localStorage.getItem(STORE_KEY + '.active'), S.sessions.length]), [null, 'home', null, n0], 'P discarded: no draft, nothing saved, back home');
  await t.page.click('.toast .t-act'); await t.wait(500);
  const back = await t.active();
  const strip = (a) => { const c = JSON.parse(JSON.stringify(a)); delete c.touched; delete c.open; return c; };
  eq(strip(back), strip(draft), 'P Undo brings the whole workout back');
  eq(await t.eval(() => [Router.cur().name, document.querySelector('.wk-f-setl').textContent.trim()]), ['workout', 'Set 2 of 4'], 'P and opens it where it was');
  // finish with a set that has values but was not ticked
  await t.tap('.wk-st-b[data-f="r"][data-step="1"]');
  await t.tap('.wk-hdr [data-act="wk:finish"]'); await t.wait(340);
  ok(/You have 1 unchecked set/.test(await t.eval(() => document.querySelector('.sheet.show').innerText)), 'P Finish asks about the unchecked set');
  await t.shot('workout/t/P-unchecked');
  await t.choose('Log 1 unchecked set too'); await t.wait(300);
  const s = await t.eval(() => S.sessions[S.sessions.length - 1]);
  eq([await t.eval(() => S.sessions.length), s.ex.length, s.ex[0].sets.length, s.ex[0].sets[1].r], [n0 + 1, 1, 2, 8], 'P saved with both sets; untouched exercises are left out');
  // empty workout: Finish has nothing to save
  await t.start({ empty: true });
  ok(await t.page.$('.wk-empty') && await t.page.$('.wk-tpls .lrow'), 'P empty workout offers the routines');
  await t.shot('workout/t/P-empty');
  await t.tap('.wk-hdr [data-act="wk:finish"]'); await t.wait(340);
  ok(/Nothing logged yet/.test(await t.eval(() => document.querySelector('.dialog').innerText)), 'P Finish on an empty workout says so');
  await t.page.click('.dialog [data-dv="0"]'); await t.wait(400);
  ok(await t.eval(() => !!S.active), 'P "Keep training" keeps the empty workout');
  await t.tap('.wk-tpls .lrow'); await t.wait(350);
  const a = await t.active();
  ok(a.ex.length > 0 && !!a.tplId && await t.page.$('#wk-focus .wk-st'), 'P a routine can be loaded into the empty workout', [a.ex.length, a.tplId]);
  // a workout already in progress
  await t.eval(() => { Workout.start({ tplId: 'tpl_friday' }); }); await t.wait(400);
  ok(/workout in progress/.test(await t.eval(() => document.querySelector('.sheet.show').innerText)), 'P starting another workout asks first');
  await t.choose('Resume it');
  eq((await t.active()).id, a.id, 'P "Resume it" keeps the current workout');
  await t.tap('.wk-hdr [data-act="wk:finish"]'); await t.confirm(true);
  eq(await t.eval(() => [S.active, S.sessions.length]), [null, n0 + 1], 'P nothing logged → discarded, nothing saved');
  t.noErrors('P');
  await t.close();
}

/* ---------- Q. a draft left for hours ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  await t.wait(1300);
  await t.page.clock.setFixedTime(new Date(Date.parse(NOW) + 5 * 3600e3));
  await t.page.reload(); await t.wait(1100);
  ok(await t.page.$('.sheet.wk-stale'), 'Q after hours away the app asks what to do with the draft');
  ok(/You logged 1 set earlier today/.test(await t.eval(() => document.querySelector('.sheet.wk-stale').innerText)), 'Q and says what is in it');
  ok(!JUNK.test(await junk(t)), 'Q no junk text');
  await t.shot('workout/t/Q-stale');
  await t.page.click('.sheet.wk-stale [data-act="wk:staleResume"]'); await t.wait(500);
  eq(await t.eval(() => [Router.cur().name, !!S.active, document.querySelector('.wk-f-setl').textContent.trim()]), ['workout', true, 'Set 2 of 4'], 'Q Resume opens the workout where it was');
  t.noErrors('Q');
  await t.close();
}

/* ---------- R. small screens ---------- */
for (const [w, h, rpe] of [[360, 740, false], [360, 740, true], [360, 640, false], [390, 844, true]]) {
  const t = await boot({ width: w, height: h });
  const tag = `R ${w}×${h}${rpe ? ' RPE' : ''}`;
  if (rpe) await t.eval(() => { S.settings.showRPE = true; Store.commit(); });
  await t.start({ tplId: 'tpl_monday' });
  await t.eval(() => { S.active.ex[3].note = 'Keep the elbows pointing forward, slow on the way down'; });
  for (const i of [0, 3]) {
    if (i) { for (let k = 0; k < 3; k++) await t.tap('[data-act="wk:fStep"][data-dir="1"]'); await t.wait(300); }
    const m = await t.eval(() => {
      const d = document.querySelector('.wk-f-done').getBoundingClientRect(), inp = document.querySelector('.wk-f-in');
      const over = [...document.querySelectorAll('#view *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map(el => el.className).slice(0, 4);
      const small = [...document.querySelectorAll('#view button, #view input')].filter(el => { const r = (el.classList.contains('wk-f-in') ? el.closest('label') : el).getBoundingClientRect(); if (!r.width) return false; const a = getComputedStyle(el, '::after'); const eh = a.content !== 'none' && a.position === 'absolute' ? r.height - parseFloat(a.top) - parseFloat(a.bottom) : r.height; return eh < 43.5 && !el.disabled; }).map(el => el.className + ':' + Math.round(el.getBoundingClientRect().height)).slice(0, 6);
      return { top: d.top, bottom: d.bottom, h: d.height, vh: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth, fs: parseFloat(getComputedStyle(inp).fontSize), over, small, scroll: document.documentElement.scrollHeight - innerHeight };
    });
    ok(m.sw <= m.iw && !m.over.length, `${tag} ex${i + 1}: nothing wider than the screen`, m.over);
    ok(m.top >= 0 && m.bottom <= m.vh, `${tag} ex${i + 1}: Done stays on screen`, m);
    ok(m.h >= 56 && m.fs >= 34, `${tag} ex${i + 1}: Done ≥ 56px, numerals ≥ 34px`, [m.h, m.fs]);
    eq(m.small, [], `${tag} ex${i + 1}: every target ≥ 44px tall`);
    ok(m.scroll <= 1, `${tag} ex${i + 1}: the page itself does not scroll`, m.scroll);
    const st = await t.eval(() => [...document.querySelectorAll('.wk-st')].map(x => { const r = x.getBoundingClientRect(), d = document.getElementById('wk-f-dock').getBoundingClientRect(), tp = document.getElementById('wk-f-top').getBoundingClientRect(); return r.top >= tp.top + 40 && r.bottom <= d.top + 1; }));
    ok(st.length && st.every(Boolean), `${tag} ex${i + 1}: every stepper is fully visible above the action`, st);
  }
  await t.shot(`workout/t/R-${w}x${h}${rpe ? '-rpe' : ''}-focus`);
  await t.tap('[data-act="wk:fDone"]'); await t.wait(200);
  const r = await t.eval(() => { const b = document.querySelector('.wk-f-rest').getBoundingClientRect(), btns = [...document.querySelectorAll('.wk-f-rest-b')].map(x => x.getBoundingClientRect()); return { right: b.right, iw: innerWidth, bottom: b.bottom, vh: innerHeight, lastRight: btns[2].right, tW: document.getElementById('wk-f-rest-t').getBoundingClientRect().width }; });
  ok(r.lastRight <= r.right && r.right <= r.iw && r.bottom <= r.vh && r.tW >= 60, `${tag}: the rest row fits`, r);
  await t.shot(`workout/t/R-${w}x${h}${rpe ? '-rpe' : ''}-rest`);
  await t.skipRest();
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  const l = await t.eval(() => {
    const over = [...document.querySelectorAll('#view *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 0.5; }).map(el => el.className).slice(0, 4);
    const ck = document.querySelector('.wk-check').getBoundingClientRect();
    return { over, sw: document.documentElement.scrollWidth, iw: innerWidth, ck: [ck.width, ck.height], inH: document.querySelector('.wk-row .wk-in').getBoundingClientRect().height };
  });
  ok(l.sw <= l.iw && !l.over.length, `${tag} list: nothing wider than the screen`, l.over);
  ok(l.ck[0] >= 44 && l.ck[1] >= 44 && l.inH >= 44, `${tag} list: check and inputs ≥ 44px`, l);
  const SMALL = () => [...document.querySelectorAll('#view button, #view input, #view textarea, #overlay-root .sheet.show button')].filter(el => { const r = (el.classList.contains('wk-f-in') ? el.closest('label') : el).getBoundingClientRect(); if (!r.width || el.disabled) return false; const a = getComputedStyle(el, '::after'); const eh = a.content !== 'none' && a.position === 'absolute' ? r.height - parseFloat(a.top) - parseFloat(a.bottom) : r.height; return eh < 43.5; }).map(el => el.className + ':' + Math.round(el.getBoundingClientRect().height)).filter((x, i, arr) => arr.indexOf(x) === i).slice(0, 8);
  eq(await t.eval(SMALL), [], `${tag} list: every target ≥ 44px tall`);
  await t.tap('.wk-card .wk-more'); await t.wait(400);
  eq(await t.eval(SMALL), [], `${tag} exercise menu: every target ≥ 44px tall`);
  await t.closeSheet();
  await t.tap('[data-act="wk:mode"]'); await t.wait(350);
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  eq(await t.eval(SMALL), [], `${tag} All exercises sheet: every target ≥ 44px tall`);
  eq(await t.eval(() => [...document.querySelectorAll('.wk-all-mv')].filter(b => b.getBoundingClientRect().width < 44).length), 0, `${tag} All exercises sheet: move buttons ≥ 44px wide`);
  await t.closeSheet();
  await t.tap('.wk-restbtn'); await t.wait(400);
  eq(await t.eval(SMALL), [], `${tag} rest sheet: every target ≥ 44px tall`);
  await t.shot(`workout/t/R-${w}x${h}${rpe ? '-rpe' : ''}-list`);
  t.noErrors(tag);
  await t.close();
}
summary('test-workout-3');
