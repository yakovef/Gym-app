// W1 workout — focus mode: a whole workout from a routine with steppers and keypad, the rest row, moving between
// exercises, the "All exercises" sheet, switching modes, reload in the middle. Run: node tools/test-workout.mjs
import { boot, ok, eq, summary, NOW } from './test-workout-lib.mjs';

/* ---------- A. focus mode: log a whole workout ---------- */
{
  const t = await boot();
  const live0 = await t.liveKey();
  const n0 = await t.eval(() => S.sessions.length);
  await t.start({ tplId: 'tpl_monday' });
  ok(await t.page.$('#wk-focus .wk-st'), 'A focus mode is the default for a live workout');
  eq(await t.eval(() => S.settings.logMode), undefined, 'A logMode untouched until the owner chooses');
  const m = await t.eval(() => {
    const inp = document.querySelector('.wk-f-in[data-f="w"]'), done = document.querySelector('.wk-f-done');
    const st = document.querySelector('.wk-st-b').getBoundingClientRect();
    return { fs: parseFloat(getComputedStyle(inp).fontSize), ph: inp.placeholder, phr: document.querySelector('.wk-f-in[data-f="r"]').placeholder,
      doneH: done.getBoundingClientRect().height, doneBottom: done.getBoundingClientRect().bottom, vh: innerHeight, stW: st.width, stH: st.height,
      sw: document.documentElement.scrollWidth, iw: innerWidth, scrollH: document.documentElement.scrollHeight };
  });
  ok(m.fs >= 34, 'A big numerals ≥ 34px', m.fs);
  ok(m.doneH >= 56, 'A Done button ≥ 56px', m.doneH);
  ok(m.doneBottom <= m.vh, 'A Done is on screen without scrolling', m);
  ok(m.scrollH <= m.vh + 1, 'A focus screen does not scroll at 390×844', m);
  ok(m.stW >= 44 && m.stH >= 44, 'A stepper target ≥ 44px', m);
  ok(m.sw <= m.iw, 'A no horizontal scroll');
  const sug = await t.eval(() => Kit.suggest('bench_bb', 6, 8, 'gym', S.active.start, null));
  eq([m.ph, m.phr], [String(sug.w), String(sug.r)], 'A first set is prefilled from Kit.suggest');
  const txt = await t.eval(() => document.querySelector('.wk-f-card').innerText);
  ok(/Last time/.test(txt) && /65 kg × 6/.test(txt), 'A shows what to beat ("Last time 65 kg × 6")', txt);
  ok(/Try/.test(txt) && /one more rep/i.test(txt), 'A shows the suggestion with its reason', txt);

  // steppers: one tap = one step (Kit.step); hold repeats
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]');
  let a = await t.active();
  eq(a.ex[0].sets[0].w, 67.5, 'A + weight steps by the gym increment');
  eq(a.ex[0].sets[1].w, 67.5, 'A the new weight carries down to the sets still to do');
  await t.tap('.wk-st-b[data-f="w"][data-step="-1"]');
  eq((await t.active()).ex[0].sets[0].w, 65, 'A − weight steps back');
  await t.tap('.wk-st-b[data-f="r"][data-step="1"]');
  eq((await t.active()).ex[0].sets[0].r, 8, 'A + reps steps by 1');
  const box = await (await t.page.$('.wk-st-b[data-f="r"][data-step="1"]')).boundingBox();
  await t.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await t.page.mouse.down(); await t.wait(1000); await t.page.mouse.up();
  const held = (await t.active()).ex[0].sets[0].r;
  ok(held >= 12, 'A holding + repeats', held);
  await t.wait(300);
  eq((await t.active()).ex[0].sets[0].r, held, 'A repeating stops on release');
  for (let i = held; i > 7; i--) await t.tap('.wk-st-b[data-f="r"][data-step="-1"]');
  eq((await t.active()).ex[0].sets[0].r, 7, 'A − reps back to 7');

  // Done → rest takes the place of Done; next set in front, prefilled from the set just done
  const y0 = await t.eval(() => document.querySelector('.wk-st').getBoundingClientRect().top);
  await t.tap('[data-act="wk:fDone"]');
  a = await t.active();
  ok(a.ex[0].sets[0].done && a.ex[0].sets[0].w === 65 && a.ex[0].sets[0].r === 7, 'A Done logs the set in front', a.ex[0].sets[0]);
  ok(a.restEnd > Date.parse(NOW) && a.restTotal === 90, 'A rest starts', [a.restEnd, a.restTotal]);
  ok(!(await t.page.$('.wk-f-done')) && await t.page.$('#wk-f-act .wk-f-rest'), 'A the countdown takes the place of Done');
  const r1 = await t.eval(() => ({ t: document.getElementById('wk-f-rest-t').textContent, n: document.getElementById('wk-f-rest-n').textContent,
    y: document.querySelector('.wk-st').getBoundingClientRect().top, ph: document.querySelector('.wk-f-in[data-f="r"]').placeholder,
    lbl: document.querySelector('.wk-f-setl').textContent.trim(), h: document.querySelector('.wk-f-rest-b').getBoundingClientRect().height }));
  eq(r1.t, '1:30', 'A countdown shows 1:30');
  eq(r1.n, 'Next: set 2 · 65 kg × 7', 'A rest shows what is next');
  eq(r1.y, y0, 'A nothing above the action area moves when the rest starts');
  eq(r1.lbl, 'Set 2 of 4', 'A set 2 is in front');
  ok(r1.h >= 44, 'A rest buttons ≥ 44px', r1.h);
  eq(a.fs, a.ex[0].sets[1].id, 'A cursor is on set 2');
  await t.wait(380);
  await t.tap('#wk-f-act [data-act="wk:restAdj"][data-v="-15"]');
  eq((await t.active()).restEnd, a.restEnd - 15000, 'A −15 s');
  await t.tap('#wk-f-act [data-act="wk:restAdj"][data-v="15"]');
  await t.tap('#wk-f-act [data-act="wk:restAdj"][data-v="15"]');
  eq((await t.active()).restEnd, a.restEnd + 15000, 'A +15 s');
  eq(await t.eval(() => document.getElementById('wk-f-rest-t').textContent), '1:45', 'A countdown follows');
  await t.tap('#wk-f-act [data-act="wk:restSkip"]');
  eq((await t.active()).restEnd, null, 'A Skip ends the rest');
  ok(await t.page.$('.wk-f-done'), 'A Done is back');
  eq(await t.eval(() => document.querySelector('.wk-st').getBoundingClientRect().top), y0, 'A nothing moves when the rest ends');

  // keypad: tap the number to type; typing never re-renders
  await t.wait(380);
  await t.page.click('.wk-f-in[data-f="w"]');
  await t.eval(() => { document.activeElement.__mark = 1; });
  ok(await t.eval(() => document.body.classList.contains('wk-kb-on') && !!document.querySelector('#wk-kb.show')), 'A keypad bar shows while typing');
  await t.page.keyboard.type('62,5');
  ok(await t.eval(() => document.activeElement.__mark === 1 && document.activeElement.isConnected && document.activeElement.value === '62,5'), 'A typing does not re-render the field');
  eq((await t.active()).ex[0].sets[1].w, 62.5, 'A typed weight is stored at once ("62,5")');
  await t.page.keyboard.press('Enter');
  eq(await t.eval(() => document.activeElement.dataset.f), 'r', 'A Enter moves to reps');
  await t.page.keyboard.type('8');
  await t.page.keyboard.press('Enter');
  a = await t.active();
  ok(a.ex[0].sets[1].done && a.ex[0].sets[1].w === 62.5 && a.ex[0].sets[1].r === 8, 'A Enter on the last field logs the set', a.ex[0].sets[1]);
  ok(await t.eval(() => !document.activeElement || !document.activeElement.classList.contains('wk-in')), 'A keyboard is put away after logging');
  eq(await t.eval(() => document.querySelector('.wk-f-in[data-f="w"]').placeholder + '×' + document.querySelector('.wk-f-in[data-f="r"]').placeholder), '62.5×8', 'A set 3 is prefilled from the set just done');
  await t.skipRest();

  // Undo from the rest row
  await t.tap('[data-act="wk:fDone"]');
  await t.wait(380);
  ok((await t.active()).ex[0].sets[2].done, 'A set 3 done');
  await t.tap('#wk-f-act [data-act="wk:fUndo"]');
  a = await t.active();
  ok(!a.ex[0].sets[2].done && a.restEnd === null && a.fs === a.ex[0].sets[2].id, 'A Undo takes the set back and ends its rest', [a.ex[0].sets[2].done, a.restEnd]);
  await t.wait(380);

  // the rest of the workout: Done, skip, Done …
  let guard = 0;
  while (await t.page.$('[data-act="wk:fDone"]') && guard++ < 40) { await t.tap('[data-act="wk:fDone"]'); await t.skipRest(); }
  a = await t.active();
  ok(a.ex.every(e => e.sets.every(s => s.done)), 'A every set is logged with Done alone', guard);
  eq(a.ex.map(e => e.sets.filter(s => s.done).length), [4, 3, 3, 3, 3, 3], 'A 19 sets');
  ok(a.ex.slice(1).every(e => e.sets.every(s => s.w > 0 && s.r > 0)), 'A prefilled values were logged');
  eq(await t.eval(() => document.getElementById('wk-count').textContent), '19/19 sets', 'A header count');
  ok(await t.page.$('#wk-f-act [data-act="wk:finish"]'), 'A all done → Finish in the thumb zone');
  await t.shot('workout/t/A-alldone');
  await t.tap('#wk-f-act [data-act="wk:finish"]');
  await t.wait(500);
  const fin = await t.eval(() => ({ n: S.sessions.length, active: S.active, last: S.sessions[S.sessions.length - 1], route: Router.cur().name,
    stored: JSON.parse(localStorage.getItem(STORE_KEY)).sessions.length, draft: localStorage.getItem(STORE_KEY + '.active') }));
  eq(fin.n, n0 + 1, 'A finish saves one session');
  eq(fin.stored, n0 + 1, 'A the session is in storage');
  eq(fin.active, null, 'A the draft is cleared');
  ok(fin.last.tplId === 'tpl_monday' && fin.last.ex.length === 6 && fin.last.ex[0].sets.length === 4 && !('place' in fin.last) && fin.last.date === '2026-12-23', 'A session shape', fin.last);
  ok(fin.last.ex.every(e => e.sets.every(s => !('done' in s) && !('id' in s))), 'A only clean set fields are stored');
  eq(await t.liveKey(), live0, 'A the live app key is untouched');
  eq(await t.strayKeys(), [], 'A no storage key outside gymlog.next*');
  t.noErrors('A');
  await t.close();
}

/* ---------- B. the rest runs out by itself ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('[data-act="wk:fDone"]');
  await t.page.clock.setFixedTime(new Date(Date.parse(NOW) + 60e3));
  await t.wait(400);
  eq(await t.eval(() => document.getElementById('wk-f-rest-t').textContent), '0:30', 'B countdown follows the clock');
  const w = await t.eval(() => parseFloat(document.getElementById('wk-f-rest-i').style.width));
  ok(w > 30 && w < 36, 'B the fill drains', w);
  await t.page.clock.setFixedTime(new Date(Date.parse(NOW) + 95e3));
  await t.wait(500);
  ok(await t.page.$('.wk-f-done'), 'B Done comes back when the rest is over');
  eq(await t.eval(() => document.getElementById('wk-f-over').textContent), 'Rest over · +0:05', 'B "Rest over" line');
  await t.shot('workout/t/B-rest-over');
  await t.page.clock.setFixedTime(new Date(Date.parse(NOW) + 95e3 + 125e3));
  await t.wait(500);
  eq((await t.active()).restEnd, null, 'B the over state clears itself');
  ok(await t.page.$('.wk-f-hint'), 'B back to the rest hint');
  t.noErrors('B');
  await t.close();
}

/* ---------- C. moving between exercises, All exercises sheet, add ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  const keys = (await t.active()).ex.map(e => e.key);
  const title = () => t.eval(() => document.querySelector('.wk-f-title').textContent);
  ok(await t.eval(() => document.querySelector('[data-act="wk:fStep"][data-dir="-1"]').disabled), 'C no "previous" on the first exercise');
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  eq(await title(), 'Triceps Pushdown (Rope)', 'C arrow → next exercise');
  eq((await t.active()).fx, keys[1], 'C cursor follows');
  const swipe = (dx) => t.eval((dx) => {
    const el = document.querySelector('.wk-f-title');
    const mk = (type, x) => { const tt = new Touch({ identifier: 1, target: el, clientX: x, clientY: 200 }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [tt], changedTouches: [tt] })); };
    mk('touchstart', 200); mk('touchend', 200 + dx);
  }, dx);
  await swipe(-120); await t.wait(150);
  eq(await title(), 'Incline Bench Press (Dumbbell)', 'C swipe left → next exercise');
  await swipe(120); await t.wait(150);
  eq(await title(), 'Triceps Pushdown (Rope)', 'C swipe right → previous exercise');
  await swipe(20); await t.wait(100);
  eq(await title(), 'Triceps Pushdown (Rope)', 'C a small move is not a swipe');
  // dots: jump to a set
  await t.tap('.wk-f-dot:nth-child(3)');
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Set 3 of 3', 'C a dot jumps to its set');
  // all exercises
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  eq(await t.eval(() => [...document.querySelectorAll('.wk-all-name')].map(x => x.textContent)).then(x => x.length), 6, 'C sheet lists 6 exercises');
  ok(await t.eval(() => document.querySelectorAll('.wk-all-row')[1].classList.contains('on')), 'C current exercise is marked');
  ok(await t.eval(() => [...document.querySelectorAll('.wk-all-mv, .wk-all-main')].every(b => b.getBoundingClientRect().height >= 44)), 'C sheet targets ≥ 44px');
  await t.shot('workout/t/C-all');
  await t.tap('.wk-all-row:nth-child(5) .wk-all-main'); await t.wait(450);
  eq(await title(), 'Chest Press (Machine)', 'C sheet jumps anywhere');
  await t.tap('[data-act="wk:all"]'); await t.wait(400);
  await t.tap('.wk-all-row:nth-child(5) [data-act="wk:allMove"][data-dir="-1"]');
  await t.tap('.wk-all-row:nth-child(4) [data-act="wk:allMove"][data-dir="-1"]');
  eq((await t.active()).ex.map(e => e.key), [keys[0], keys[1], keys[4], keys[2], keys[3], keys[5]], 'C sheet reorders');
  eq(await t.eval(() => document.querySelectorAll('.wk-all-name')[2].textContent), 'Chest Press (Machine)', 'C sheet shows the new order');
  // notes inside the sheet (typing does not rebuild it)
  await t.page.click('.sheet #wk-notes');
  await t.page.keyboard.type('Felt strong');
  eq((await t.active()).notes, 'Felt strong', 'C workout notes are stored while typing');
  ok(await t.eval(() => document.activeElement.id === 'wk-notes'), 'C notes keep focus');
  // add through the picker (stubbed in an --only build)
  await t.eval(() => { ExUI.pick = async () => ['pushup', 'plank']; });
  await t.tap('.sheet [data-act="wk:addEx"]'); await t.wait(300);
  eq((await t.active()).ex.map(e => e.exId).slice(-2), ['pushup', 'plank'], 'C add exercises');
  eq(await t.eval(() => document.querySelectorAll('.wk-all-row').length), 8, 'C sheet shows them');
  await t.closeSheet();
  eq(await t.eval(() => document.querySelector('.wk-f-eyebrow').textContent), 'Exercise 3 of 8', 'C focus header follows the new order');
  eq(await t.eval(() => document.getElementById('wk-count').textContent), '0/25 sets', 'C header count follows');
  t.noErrors('C');
  await t.close();
}

/* ---------- C2. a logged set in front, "Last time" copy, the rest hint ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  // tap "Last time" → last time's values for this set are filled in
  await t.tap('.wk-f-row[data-act="wk:copyPrev"]');
  let a = await t.active();
  eq([a.ex[0].sets[0].w, a.ex[0].sets[0].r, a.ex[0].sets[0].done], [65, 6, false], 'C2 tapping "Last time" copies those values into the set');
  eq(await t.eval(() => [document.querySelector('.wk-f-in[data-f="w"]').value, document.querySelector('.wk-f-in[data-f="r"]').value]), ['65', '6'], 'C2 and shows them');
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  // look at a set that is already logged
  await t.tap('.wk-f-dot:nth-child(1)'); await t.wait(380);
  ok(!(await t.page.$('[data-act="wk:fDone"]')) && await t.page.$('#wk-f-act [data-act="wk:fResume"]'), 'C2 a logged set shows no Done, but a way on');
  ok(/Set 1 logged · 65 kg × 6/.test(await t.eval(() => document.querySelector('.wk-f-status').innerText.replace(/\s+/g, ' '))), 'C2 status line says what was logged');
  eq(await t.eval(() => document.querySelector('[data-act="wk:fResume"]').textContent.trim()), 'Go to set 3', 'C2 the button names the next set');
  await t.tap('.wk-st-b[data-f="r"][data-step="1"]');
  a = await t.active();
  ok(a.ex[0].sets[0].r === 7 && a.ex[0].sets[0].done, 'C2 a logged set can be corrected with the steppers');
  ok(/65 kg × 7/.test(await t.eval(() => document.querySelector('.wk-f-status').innerText)), 'C2 the status line follows the correction');
  await t.tap('#wk-f-act [data-act="wk:fResume"]'); await t.wait(100);
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Set 3 of 4', 'C2 back to the set that is next');
  await t.tap('.wk-f-dot:nth-child(2)'); await t.wait(380);
  await t.tap('#wk-f-act [data-act="wk:fUndo"]'); await t.wait(100);
  a = await t.active();
  ok(!a.ex[0].sets[1].done && a.fs === a.ex[0].sets[1].id && await t.page.$('[data-act="wk:fDone"]'), 'C2 Undo on a logged set makes it a set to do again');
  // the hint above Done opens the rest choice for this exercise
  await t.wait(380);
  eq(await t.eval(() => document.querySelector('.wk-f-hint').textContent.trim()), 'Rest 1:30 after this set', 'C2 the hint says how long the rest will be');
  await t.tap('.wk-f-hint'); await t.choose('2:00'); await t.wait(100);
  eq((await t.active()).ex[0].rest, 120, 'C2 rest for this exercise changed');
  eq(await t.eval(() => document.querySelector('.wk-f-hint').textContent.trim()), 'Rest 2:00 after this set', 'C2 the hint follows');
  await t.tap('[data-act="wk:fDone"]'); await t.wait(150);
  eq((await t.active()).restTotal, 120, 'C2 and the next rest is 2:00');
  await t.skipRest();
  // rest timer off → Done just moves on
  await t.eval(() => { S.settings.autoRest = false; Store.commit(); });
  await t.tap('[data-act="wk:fStep"][data-dir="1"]'); await t.wait(250);
  eq(await t.eval(() => document.querySelector('.wk-f-hint').textContent.trim()), 'Rest timer is off', 'C2 hint when auto-rest is off');
  await t.tap('[data-act="wk:fDone"]'); await t.wait(150);
  a = await t.active();
  ok(a.ex[1].sets[0].done && a.restEnd === null && await t.page.$('[data-act="wk:fDone"]'), 'C2 with auto-rest off, Done goes straight to the next set');
  eq(await t.eval(() => document.querySelector('.wk-f-setl').textContent.trim()), 'Set 2 of 3', 'C2 next set in front');
  t.noErrors('C2');
  await t.close();
}

/* ---------- D. list mode, switching modes mid-workout, reload ---------- */
{
  const t = await boot();
  await t.start({ tplId: 'tpl_monday' });
  await t.tap('[data-act="wk:fDone"]'); await t.skipRest();
  await t.tap('.wk-st-b[data-f="w"][data-step="1"]');
  await t.page.click('.wk-f-in[data-f="r"]'); await t.page.keyboard.type('5');
  await t.eval(() => document.activeElement.blur());
  await t.eval(() => { S.active.ex[2].note = 'Seat on 4'; });
  const before = await t.active();
  await t.tap('[data-act="wk:mode"]'); await t.wait(300);
  eq(await t.eval(() => S.settings.logMode), 'list', 'D the choice is remembered in S.settings.logMode');
  ok(await t.page.$('#wk-list .wk-card') && !(await t.page.$('#wk-focus')), 'D list mode on screen');
  const rows = await t.eval(() => [...document.querySelectorAll('.wk-card:first-of-type .wk-row')].map(r => ({ done: r.classList.contains('done'), w: r.querySelector('[data-f="w"]').value, r: r.querySelector('[data-f="r"]').value, ph: r.querySelector('[data-f="r"]').placeholder })));
  ok(rows[0].done && rows[0].w === '65' && rows[0].r === '7', 'D the logged set is there', rows[0]);
  ok(!rows[1].done && rows[1].w === '67.5' && rows[1].r === '5', 'D values entered but not logged are there', rows[1]);
  ok(rows[2].w === '67.5' && rows[2].r === '' && rows[2].ph === '7', 'D later sets carry the weight and a ghost for reps', rows[2]);
  const strip = (a) => { const c = JSON.parse(JSON.stringify(a)); delete c.touched; delete c.open; return c; };
  eq(strip(await t.active()), strip(before), 'D switching modes changes nothing in the draft');
  // list metrics
  const lm = await t.eval(() => {
    const row = document.querySelector('.wk-row'), ck = document.querySelector('.wk-check').getBoundingClientRect(), tint = getComputedStyle(document.querySelector('.wk-row.done')).backgroundColor;
    const r2 = document.querySelectorAll('.wk-row')[1].getBoundingClientRect(), r3 = document.querySelectorAll('.wk-row')[2].getBoundingClientRect();
    return { pitch: r3.top - r2.top, ckW: ck.width, ckH: ck.height, tint, sw: document.documentElement.scrollWidth, iw: innerWidth, fs: parseFloat(getComputedStyle(row.querySelector('.wk-in')).fontSize) };
  });
  ok(lm.pitch >= 52, 'D list row pitch ≥ 52px', lm.pitch);
  ok(lm.ckW >= 44 && lm.ckH >= 44, 'D check target ≥ 44px', lm);
  ok(lm.tint !== 'rgba(0, 0, 0, 0)', 'D a done row is tinted', lm.tint);
  ok(lm.fs >= 16, 'D inputs ≥ 16px');
  ok(lm.sw <= lm.iw, 'D no horizontal scroll in the list');
  // docked rest bar in the list
  await t.tap('.wk-card:first-of-type .wk-row:nth-child(2) .wk-check'); await t.wait(400);
  const bar = await t.eval(() => { const b = document.getElementById('wk-rest'), r = b.getBoundingClientRect(); return { show: b.classList.contains('show'), bottom: Math.round(r.bottom), vh: innerHeight, w: Math.round(r.width), iw: innerWidth, role: b.getAttribute('aria-modal'), time: b.querySelector('.wk-rest-time').textContent, next: b.querySelector('.wk-rest-sub').textContent, ov: Router.overlays().length }; });
  ok(bar.show && bar.bottom === bar.vh && bar.w === bar.iw && bar.ov === 0, 'D rest is a bar docked to the bottom edge, not a modal', bar);
  eq([bar.time, bar.next], ['1:30', 'Next: set 3 · 67.5 kg × 5'], 'D docked bar: time and next');
  await t.shot('workout/t/D-list-rest');
  await t.tap('#wk-rest [data-act="wk:restAdj"][data-v="15"]');
  eq(await t.eval(() => document.querySelector('#wk-rest .wk-rest-time').textContent), '1:45', 'D docked bar +15 s');
  await t.tap('#wk-rest [data-act="wk:restSkip"]');
  eq((await t.active()).restEnd, null, 'D docked bar skip');
  // typing in the list never re-renders
  await t.page.click('.wk-card:first-of-type .wk-row:nth-child(3) [data-f="r"]');
  await t.eval(() => { document.activeElement.__mark = 2; window.__card = document.querySelector('.wk-card'); });
  await t.page.keyboard.type('6');
  ok(await t.eval(() => document.activeElement.__mark === 2 && window.__card.isConnected), 'D typing in the list patches, never re-renders');
  await t.eval(() => document.activeElement.blur());
  // back to focus: lands on the next set to do, with what was typed
  const mid = await t.active();
  await t.tap('[data-act="wk:mode"]'); await t.wait(300);
  eq(await t.eval(() => S.settings.logMode), 'focus', 'D back to focus');
  eq(await t.eval(() => [document.querySelector('.wk-f-setl').textContent.trim(), document.querySelector('.wk-f-in[data-f="w"]').value, document.querySelector('.wk-f-in[data-f="r"]').value]), ['Set 3 of 4', '67.5', '6'], 'D focus shows set 3 with what was typed in the list');
  eq(strip(await t.active()).ex, strip(mid).ex, 'D nothing lost switching back');
  // reload in the middle
  await t.tap('[data-act="wk:fStep"][data-dir="1"]');
  await t.tap('[data-act="wk:fDone"]'); await t.wait(400);
  const pre = await t.active();
  await t.wait(350);
  await t.page.reload(); await t.wait(700);
  const post = await t.active();
  eq(strip(post), strip(pre), 'D reload: the draft is exactly as it was');
  eq(await t.eval(() => [Router.cur().name, S.settings.logMode, document.querySelector('.wk-f-title').textContent, document.querySelector('.wk-f-setl').textContent.trim()]), ['workout', 'focus', 'Triceps Pushdown (Rope)', 'Set 2 of 3'], 'D reload: same screen, same mode, same exercise, same set');
  ok(await t.page.$('#wk-f-act .wk-f-rest'), 'D reload: the rest is still counting');
  eq(await t.eval(() => S.active.ex[2].note), 'Seat on 4', 'D reload: notes kept');
  t.noErrors('D');
  await t.close();
}
summary('test-workout');
