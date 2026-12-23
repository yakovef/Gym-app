// Builder sheet, end to end in the real app: inputs → preview → start / save / add to this week (+ undo, + the week after).
// Usage: node tools/test-builder-ui.mjs [--file dist/builder.html]
import { open } from './harness.mjs';
import fs from 'fs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/builder.html';
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';     // a Wednesday; the demo week starts on Sunday
const fails = []; let checks = 0;
process.on('uncaughtException', (e) => { console.log('STOPPED after ' + checks + ' checks. Fails so far:\n' + fails.join('\n') + '\n' + (e && e.stack || e)); process.exit(1); });
const ok = (c, msg) => { checks++; if(!c) fails.push(msg); };
const wait = (t, ms) => t.page.waitForTimeout(ms || 380);
const tap = async (t, sel) => { await wait(t, 340); await t.page.click(sel); await wait(t, 160); };
/* stand-ins for the modules an --only build does not have; a full build keeps the real ones */
const stub = (t) => t.eval(() => {
  window.__starts = [];
  window.__realStart = Workout.start;
  Workout.start = (o) => { window.__starts.push(JSON.parse(JSON.stringify(o))); };
  if(!Router.defs.profile) Router.register('profile', {tab: 'profile', render: (p) => '<div id="t-profile">' + JSON.stringify(p) + '</div>'});
  if(!Router.defs.plan) Router.register('plan', {tab: 'train', render: () => '<div id="t-plan">plan</div>'});
  if(!Router.defs.routine) Router.register('routine', {tab: 'train', render: (p) => '<div id="t-routine">' + p.id + '</div>'});
});
const sheetInfo = async (t) => { await t.page.waitForTimeout(380); return t.eval(() => {
  const sh = [...document.querySelectorAll('.bd-sheet')].filter(x => x.classList.contains('show'));
  const top = sh[sh.length - 1];
  if(!top) return null;
  const txt = top.innerText;
  return {n: sh.length, title: top.querySelector('.sheet-hd h3').textContent, rows: [...top.querySelectorAll('.bd-row .bd-name')].map(x => x.textContent),
    subs: [...top.querySelectorAll('.bd-row .bd-sub')].map(x => [...x.children].map(c => c.textContent.trim()).join(' ')),
    est: (top.querySelector('.bd-est span') || {}).textContent || '', meta: (top.querySelector('.bd-meta') || {}).textContent || '', fig: top.querySelectorAll('.bm-fig').length,
    lit: top.querySelectorAll('.bm-m.l5, .bm-m.l4, .bm-m.l3').length, bad: (txt.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b/g) || []).slice(0, 3),
    over: [...top.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 3).map(el => el.tagName + '.' + el.className),
    small: [...top.querySelectorAll('button, .switch')].filter(el => { const r = el.getBoundingClientRect(); const a = getComputedStyle(el, '::after'); const extra = a.content !== 'none' && a.position === 'absolute' ? 8 : 0; return r.width > 0 && (r.height + extra < 43.5 || r.width + extra < 43.5) && !el.closest('.switch'); }).slice(0, 4).map(el => el.className + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height)),
    foot: [...top.querySelectorAll('.sheet-ft .btn')].map(b => b.textContent.trim() + (b.disabled ? ' (off)' : ''))};
}); };
/* answer a confirm with yes and wait until what it started is done (the sheets are closed) */
const yes = async (t) => { await t.page.click('.dialog [data-dv="1"]'); await t.page.waitForFunction(() => !Router.overlays().length, null, {timeout: 8000}); await wait(t, 300); };
const reload = async (t) => { await t.page.reload(); await t.page.waitForFunction(() => typeof S === 'object' && S && !document.body.classList.contains('booting'), null, {timeout: 8000}); await wait(t, 600); };
const closeAll = async (t) => { await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); }); await wait(t, 480); };
const keys = (t) => t.eval(() => Object.keys(localStorage).filter(k => k !== '__seeded').sort());

/* ---------- 1. three taps, inputs, preview edits (demo) ---------- */
{
  const t = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  const live0 = await t.eval(() => localStorage.getItem('gymlog.v2'));
  const tpl0 = await t.eval(() => S.templates.length);
  /* three taps: (1) "Build a workout" → (2) Build → (3) Start */
  await t.eval(() => Builder.open());
  let s = await sheetInfo(t);
  ok(s && s.title === 'Build a workout', 'inputs sheet opens');
  ok(s && s.foot.join() === 'Build workout', 'inputs footer: ' + (s && s.foot));
  ok(s && !s.bad.length && !s.over.length, 'inputs text/overflow ' + JSON.stringify(s && [s.bad, s.over]));
  ok(s && !s.small.length, 'inputs touch targets ' + JSON.stringify(s && s.small));
  ok(await t.eval(() => document.querySelector('.bd-sheet .bd-note').textContent.includes('Next on your plan: Back + Biceps')), 'coach line names the plan');
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s && s.n === 2 && s.title === 'Back + Biceps', 'preview title ' + (s && s.title));
  ok(s && s.rows.length === 6 && s.est === '~45' && /6 exercises · \d+ sets/.test(s.meta), 'preview summary ' + JSON.stringify(s && [s.rows.length, s.est, s.meta]));
  ok(s && s.fig === 2 && s.lit > 0, 'muscle figure drawn and lit');
  ok(s && s.subs.every(x => /^\d × \d+–\d+( \d+(\.\d+)? kg)?$/.test(x)), 'row lines ' + JSON.stringify(s && s.subs));
  ok(s && !s.bad.length && !s.over.length, 'preview text/overflow ' + JSON.stringify(s && [s.bad, s.over]));
  ok(s && !s.small.length, 'preview touch targets ' + JSON.stringify(s && s.small));
  await tap(t, '[data-act="bd:start"]');
  let st = await t.eval(() => window.__starts);
  ok(st.length === 1 && st[0].custom && st[0].custom.name === 'Back + Biceps' && st[0].custom.place === 'gym' && st[0].custom.ex.length === 6, 'Start → Workout.start({custom}) ' + JSON.stringify(st).slice(0, 200));
  ok(st[0].custom.ex.every(r => r.exId && r.sets >= 2 && r.sets <= 4 && 'lo' in r && 'hi' in r && 'rest' in r && typeof r.note === 'string'), 'custom rows are routine-shaped');
  ok(await t.eval(() => S.templates.length) === tpl0, 'starting saves no routine');

  /* cue, swap, remove + undo, shuffle */
  await tap(t, '.bd-row [data-act="bd:info"]');
  ok(await t.eval(() => !!document.querySelector('.bd-sheet.show .bd-cue p') && document.querySelector('.bd-sheet.show .bd-cue p').textContent.length > 20), 'tapping a line shows how to do it');
  await tap(t, '.bd-row [data-act="bd:info"]');
  ok(await t.eval(() => !document.querySelector('.bd-cue')), 'tapping again hides it');
  const before = (await sheetInfo(t)).rows;
  await tap(t, '.bd-row [data-act="bd:swap"]');
  const opts = await t.eval(() => [...document.querySelectorAll('.sheet.show .choice .c-title')].map(x => x.textContent));
  ok(opts.length >= 2 && !opts.some(o => before.includes(o)), 'swap offers other exercises: ' + opts.join(', '));
  const canAll = await t.eval((names) => names.every(n => { const id = Ex.findByName(n); return id && Kit.canDo(id, 'gym'); }), opts);
  ok(canAll, 'swap options exist');
  await tap(t, '.sheet.show .choice');
  s = await sheetInfo(t);
  ok(s.rows.length === 6 && s.rows[0] === opts[0] && s.rows.slice(1).join() === before.slice(1).join(), 'swap replaces one line: ' + s.rows[0]);
  await tap(t, '.bd-row:nth-of-type(3) [data-act="bd:remove"]');
  s = await sheetInfo(t);
  ok(s.rows.length === 5 && /5 exercises/.test(s.meta), 'remove takes a line out: ' + s.meta);
  await t.page.click('.toast .t-act'); await wait(t);
  s = await sheetInfo(t);
  ok(s.rows.length === 6 && s.rows[2] === before[2], 'undo puts it back in place');
  const pre = s.rows.join();
  await tap(t, '[data-act="bd:shuffle"]');
  s = await sheetInfo(t);
  ok(s.rows.join() !== pre && s.rows.length >= 5 && new Set(s.rows).size === s.rows.length, 'Shuffle gives another list: ' + s.rows.join(' / '));
  /* back arrow → inputs keep their state; the cross closes everything */
  await tap(t, '.bd-sheet.show .bd-back');
  await wait(t, 300);
  s = await sheetInfo(t);
  ok(s && s.title === 'Build a workout', 'back returns to the inputs');
  /* inputs: home shows the kit, Edit kit goes to Me */
  await tap(t, '[data-act="bd:place"][data-v="home"]');
  ok(await t.eval(() => document.querySelector('.bd-kit span').textContent === Kit.label()), 'home shows the kit');
  await tap(t, '[data-act="bd:min"][data-v="30"]');
  await tap(t, '[data-act="bd:focus"][data-v="pick"]');
  s = await sheetInfo(t);
  ok(s.foot.join() === 'Build workout (off)', 'no muscle picked → build is off: ' + s.foot);
  await tap(t, '[data-act="bd:musc"][data-v="shoulders"]');
  await tap(t, '[data-act="bd:musc"][data-v="triceps"]');
  s = await sheetInfo(t);
  ok(!s.small.length && !s.over.length, 'muscle chips fit and are tappable ' + JSON.stringify([s.small, s.over]));
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s.title === 'Shoulders + Triceps · home' && s.est === '~30' && s.rows.length >= 4, 'home pick preview ' + JSON.stringify([s.title, s.est, s.rows.length]));
  ok(await t.eval(() => [...document.querySelectorAll('.bd-sheet.show .bd-row [data-act="bd:swap"]')].length > 0), 'rows have swap');
  /* save as routine (home) → place:'home'; start afterwards uses the routine */
  await tap(t, '[data-act="bd:save"]');
  let saved = await t.eval(() => S.templates[S.templates.length - 1]);
  ok(await t.eval(() => S.templates.length) === tpl0 + 1 && saved.place === 'home' && saved.name === 'Shoulders + Triceps · home', 'Save as routine → Tpl.create with place home: ' + saved.name + ' ' + saved.place);
  ok(saved.ex.every(r => r.exId && r.sets && 'lo' in r && 'hi' in r && 'rest' in r && r.link === false && !('r' in r)), 'saved rows are routine rows');
  s = await sheetInfo(t);
  ok(s.foot[0] === 'Saved (off)', 'save button shows Saved: ' + s.foot);
  await tap(t, '[data-act="bd:start"]');
  st = await t.eval(() => window.__starts);
  ok(st.length === 2 && st[1].tplId === saved.id, 'Start after saving uses the routine');
  await tap(t, '.bd-sheet.show [data-act="bd:close"]');
  await wait(t, 500);
  ok(await t.eval(() => Router.overlays().length) === 0, 'the cross closes the whole builder');
  await t.eval(() => Builder.open({place: 'home'}));
  ok(await t.eval(() => S.meta.bdMin) === 30, 'the time is remembered');
  ok(await t.eval(() => document.querySelector('.bd-time .on b').textContent) === '30', 'and preselected next time');
  await tap(t, '[data-act="bd:kit"]');
  await wait(t, 400);
  ok(await t.eval(() => Router.cur().name === 'profile' && Router.overlays().length === 0), 'Edit kit opens Me');
  await t.eval(() => Router.back()); await wait(t, 400);

  /* home version of a routine */
  await t.eval(() => Builder.open({fromTpl: 'tpl_friday', place: 'home'}));
  await wait(t, 450);
  s = await sheetInfo(t);
  ok(s && s.n === 1 && s.title === 'Shoulders + Arms · home' && s.rows.length === 6, 'home version opens on the preview ' + JSON.stringify(s && [s.n, s.title, s.rows.length]));
  ok(await t.eval(() => !document.querySelector('.bd-sheet.show [data-act="bd:shuffle"]') && !document.querySelector('.bd-sheet.show .bd-back')), 'no shuffle, no back arrow on a home version');
  ok(await t.eval((names) => names.every(n => Kit.canDo(Ex.findByName(n), 'home')), s.rows), 'every line can be done at home');
  ok(await t.eval(() => [...document.querySelectorAll('.bd-sheet.show .bd-line')].some(x => /^In place of /.test(x.textContent))), 'replaced lines say what they replace');
  await tap(t, '[data-act="bd:start"]');
  st = await t.eval(() => window.__starts);
  ok(st.length === 3 && st[2].custom && st[2].custom.place === 'home' && st[2].custom.name === 'Shoulders + Arms · home', 'home version starts as a home workout');
  await tap(t, '[data-act="bd:save"]');
  saved = await t.eval(() => S.templates[S.templates.length - 1]);
  ok(saved.place === 'home' && saved.ex.length === 6, 'home version saves with place home');
  await closeAll(t);
  /* open twice does not stack */
  await t.eval(() => { Builder.open(); Builder.open(); }); await wait(t, 450);
  ok(await t.eval(() => Router.overlays().length) === 1, 'opening twice shows one sheet');
  await closeAll(t);
  ok(await t.eval(() => localStorage.getItem('gymlog.v2')) === live0, 'the live app\'s storage is untouched');
  const ks = await keys(t);
  ok(ks.every(k => k === 'gymlog.v2' || k.startsWith('gymlog.next')), 'only preview keys are written: ' + ks.join(', '));
  ok(t.errors.length === 0, 'console (flow 1): ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 2. short week: add, undo, add again, the week after ---------- */
{
  const t = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  const plan0 = await t.eval(() => JSON.stringify(S.plan));
  const tpl0 = await t.eval(() => S.templates.map(x => x.id).join());
  await t.eval(() => Builder.open());
  await tap(t, '.bd-sheet .switch');
  let s = await sheetInfo(t);
  ok(s.foot.join() === 'Build 2 workouts', 'short week defaults to 2 days: ' + s.foot);
  ok(await t.eval(() => !document.querySelector('[data-act="bd:focus"]')), 'short week hides the focus');
  await tap(t, '[data-act="bd:days"][data-v="4"]');
  s = await sheetInfo(t);
  ok(s.foot.join() === 'Open my plan' && await t.eval(() => /4 days is your normal week/.test(document.querySelector('.bd-sheet').innerText)), '4 days = the normal week, said plainly');
  await tap(t, '[data-act="bd:days"][data-v="1"]');
  ok((await sheetInfo(t)).foot.join() === 'Build workout', '1 day → one workout');
  await tap(t, '[data-act="bd:days"][data-v="2"]');
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s.title === 'Short week · 2 workouts' && s.rows.length === 6 && s.foot.join() === 'Start this one|Add to this week'.replace('|', ','), 'week preview ' + JSON.stringify([s.title, s.rows.length, s.foot]));
  const up = s.rows;
  await tap(t, '[data-act="bd:tab"][data-i="1"]');
  s = await sheetInfo(t);
  ok(s.rows.length === 6 && !s.rows.some(r => up.includes(r)), 'second workout: six other exercises');
  ok(!s.small.length && !s.over.length && !s.bad.length, 'week preview layout ' + JSON.stringify([s.small, s.over, s.bad]));
  await tap(t, '[data-act="bd:week"]');
  const msg = await t.eval(() => document.querySelector('.dialog p').textContent);
  ok(/saves 2 routines/.test(msg) && /Upper body on Wednesday/.test(msg) && /Lower body on Friday/.test(msg) && /usual plan comes back next week/.test(msg), 'confirm says what will change: ' + msg);
  await t.page.click('.dialog [data-dv="0"]'); await wait(t);
  ok(await t.eval(() => JSON.stringify(S.plan)) === plan0 && await t.eval(() => S.templates.map(x => x.id).join()) === tpl0, '"Not now" changes nothing');
  await tap(t, '[data-act="bd:week"]');
  await yes(t);
  let a = await t.eval(() => ({n: S.templates.length, plan: S.plan, rec: S.meta.bdShort, ov: Router.overlays().length, names: S.templates.slice(-2).map(x => x.name + '|' + (x.place || 'gym') + '|' + x.ex.length + '|' + x.note), next: (Plan.upNext().tpl || {}).name}));
  ok(a.n === tpl0.split(',').length + 2 && a.names.join(';') === 'Upper body|gym|6|Short week · 2 days;Lower body|gym|6|Short week · 2 days', 'two routines saved: ' + a.names.join(';'));
  ok(a.ov === 0, 'the builder closes after adding');
  ok(a.plan.mode === 'week' && a.plan.week['3'] === a.rec.ids[0] && a.plan.week['5'] === a.rec.ids[1], 'plan: Wednesday and Friday ' + JSON.stringify(a.plan.week));
  ok(a.plan.week['0'] === 'tpl_bonus_0' && !a.plan.week['1'] && !a.plan.week['2'] && !a.plan.week['4'], 'rest-day routines stay, the usual split is off this week');
  ok(a.next === 'Upper body', 'the plan now says Upper body is next: ' + a.next);
  ok(a.rec && JSON.stringify(a.rec.prev) === plan0, 'the usual plan is kept for later');
  /* undo */
  await t.page.click('.toast .t-act'); await wait(t);
  a = await t.eval(() => ({plan: JSON.stringify(S.plan), ids: S.templates.map(x => x.id).join(), rec: S.meta.bdShort || null}));
  ok(a.plan === plan0 && a.ids === tpl0 && a.rec === null, 'Undo: plan, routines and record are as before');
  /* add again and keep it; then a second short week in the same week keeps the real usual plan */
  await t.eval(() => Builder.open({days: 2}));
  await tap(t, '[data-act="bd:build"]'); await tap(t, '[data-act="bd:week"]'); await yes(t);
  await t.eval(() => Builder.open({days: 3, place: 'home', minutes: 30}));
  await wait(t, 200);
  ok(await t.eval(() => /This week runs on a short-week plan/.test(document.querySelector('.bd-sheet.show').innerText)), 'the inputs say a short week is on');
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s.title === 'Short week · 3 workouts' && s.est === '~30', 'three home workouts ' + s.title + ' ' + s.est);
  await tap(t, '[data-act="bd:week"]'); await yes(t);
  a = await t.eval(() => ({rec: S.meta.bdShort, places: S.templates.slice(-3).map(x => x.place).join(), week: S.plan.week}));
  ok(JSON.stringify(a.rec.prev) === plan0 && a.places === 'home,home,home', 'a second short week still remembers the usual plan; home routines carry place home');
  ok(['3', '4', '5'].every(d => a.rec.ids.includes(a.week[d])), 'three days left: Wed, Thu, Fri ' + JSON.stringify(a.week));
  /* the same week, after a reload: nothing changes */
  await t.eval(() => { Store.flush(); });
  await reload(t);
  ok(await t.eval(() => !!S.meta.bdShort && S.plan.name === 'Short week'), 'reload in the same week keeps the short week');
  /* restore by hand from the inputs, undo that, then let the week end */
  await stub(t);
  await t.eval(() => Builder.open());
  await tap(t, '[data-act="bd:restore"]');
  ok(await t.eval(() => JSON.stringify(S.plan)) === plan0 && await t.eval(() => !S.meta.bdShort), 'Restore usual plan puts the plan back');
  ok(await t.eval(() => !document.querySelector('[data-act="bd:restore"]')), 'and the notice goes away');
  await t.page.click('.toast .t-act'); await wait(t);
  ok(await t.eval(() => S.plan.name === 'Short week' && !!S.meta.bdShort), 'Undo brings the short week back');
  await closeAll(t);
  const nTpl = await t.eval(() => S.templates.length);
  await t.eval(() => { Store.flush(); });
  await t.page.clock.setFixedTime(new Date('2026-12-27T09:00:00+02:00'));     // Sunday: a new week
  await reload(t);
  a = await t.eval(() => ({plan: JSON.stringify(S.plan), rec: S.meta.bdShort || null, n: S.templates.length, toast: (document.querySelector('.toast') || {}).textContent || ''}));
  ok(a.plan === plan0 && a.rec === null, 'next week the usual plan is back by itself');
  ok(a.n === nTpl, 'the short-week routines stay as routines (nothing is deleted)');
  ok(/usual plan is back/.test(a.toast), 'and a toast says so: ' + a.toast);
  ok(t.errors.length === 0, 'console (flow 2): ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 3. a plan the owner edited is never overwritten; rotation plans ---------- */
{
  const t = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  await t.eval(() => Builder.open({days: 2}));
  await tap(t, '[data-act="bd:build"]'); await tap(t, '[data-act="bd:week"]'); await yes(t);
  await t.eval(() => { S.plan.week['6'] = 'tpl_monday'; Store.commit(); Store.flush(); });      // the owner changes the plan by hand
  const mine = await t.eval(() => JSON.stringify(S.plan));
  await t.page.clock.setFixedTime(new Date('2026-12-28T09:00:00+02:00'));
  await reload(t);
  { const now = await t.eval(() => JSON.stringify([S.plan, S.meta.bdShort || null, D.today()]));
  ok(JSON.parse(now)[0] && JSON.stringify(JSON.parse(now)[0]) === mine && JSON.parse(now)[1] === null, 'a plan changed by hand is left alone the week after: ' + now + ' vs ' + mine); }
  ok(t.errors.length === 0, 'console (flow 3a): ' + t.errors.join(' | '));
  await t.close();

  const r = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
  await stub(r);
  await r.eval(() => { S.plan = {mode: 'rotation', week: {}, order: ['tpl_monday', 'tpl_tuesday', 'tpl_thursday', 'tpl_friday'], name: 'Rotation'}; Store.commit(); });
  const plan0 = await r.eval(() => JSON.stringify(S.plan));
  await r.eval(() => Builder.open({days: 3}));
  await tap(r, '[data-act="bd:build"]'); await tap(r, '[data-act="bd:week"]');
  const msg = await r.eval(() => document.querySelector('.dialog p').textContent);
  ok(/come next in your rotation/.test(msg), 'rotation: the confirm says so: ' + msg);
  await yes(r);
  let a = await r.eval(() => ({mode: S.plan.mode, order: S.plan.order, ids: S.meta.bdShort.ids, next: (Plan.upNext().tpl || {}).name}));
  ok(a.mode === 'rotation' && a.order.join() === a.ids.join() && a.next === 'Push', 'rotation: the three workouts are the order now, Push first');
  await r.page.click('.toast .t-act'); await wait(r);
  ok(await r.eval(() => JSON.stringify(S.plan)) === plan0, 'rotation: undo restores the order');
  ok(r.errors.length === 0, 'console (flow 3b): ' + r.errors.join(' | '));
  await r.close();
}

/* ---------- 3c. the end of the week: one day left, then none ---------- */
{
  const t = await open({seed: 'demo', file: FILE, tz: TZ, now: '2026-12-26T10:00:00+02:00'});     // Saturday, the last day of the demo week
  await stub(t);
  const plan0 = await t.eval(() => JSON.stringify(S.plan));
  await t.eval(() => Builder.open({days: 2}));
  await tap(t, '[data-act="bd:build"]'); await tap(t, '[data-act="bd:week"]');
  let msg = await t.eval(() => document.querySelector('.dialog p').textContent);
  ok(/Upper body on Saturday/.test(msg) && /No day is left this week for Lower body, so it is saved without a day/.test(msg), 'one day left: said plainly: ' + msg);
  await t.page.click('.dialog [data-dv="0"]'); await wait(t);
  await closeAll(t);
  await t.eval(() => { const real = Calc.onDate; const one = S.sessions.find(x => !x.bonus); Calc.onDate = (k) => k === D.today() ? [one] : real.call(Calc, k); });      // today's workout is already logged
  const n0 = await t.eval(() => S.templates.length);
  await t.eval(() => Builder.open({days: 2}));
  await tap(t, '[data-act="bd:build"]'); await tap(t, '[data-act="bd:week"]');
  msg = await t.eval(() => document.querySelector('.dialog h3').textContent + ' | ' + document.querySelector('.dialog p').textContent);
  ok(/Save these routines\?/.test(msg) && /No training day is left this week, so your plan stays as it is/.test(msg), 'no day left: the plan is not touched: ' + msg);
  await yes(t);
  ok(await t.eval(() => JSON.stringify(S.plan)) === plan0 && await t.eval(() => !S.meta.bdShort) && await t.eval(() => S.templates.length) === n0 + 2, 'no day left: two routines saved, plan as it was');
  await t.page.click('.toast .t-act'); await wait(t);
  ok(await t.eval(() => S.templates.length) === n0, 'and Undo removes them');
  ok(t.errors.length === 0, 'console (flow 3c): ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 4. fresh install, 360 px, four phases ---------- */
{
  const t = await open({seed: 'fresh', file: FILE, tz: TZ, now: NOW, width: 360, height: 740});
  await stub(t);
  await t.eval(() => Builder.open());
  let s = await sheetInfo(t);
  ok(s && !s.bad.length && !s.over.length && !s.small.length, 'fresh inputs at 360 ' + JSON.stringify(s && [s.bad, s.over, s.small]));
  ok(await t.eval(() => /Full body is a good place to start/.test(document.querySelector('.bd-sheet').innerText)), 'fresh: coach suggests full body');
  for(const ph of ['day', 'golden', 'twilight', 'night']){
    await t.eval((p) => { S.settings.theme = p; Theme.apply({force: true}); }, ph);
    ok(await t.eval(() => document.documentElement.dataset.phase) === ph, 'phase ' + ph);
  }
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s && s.title === 'Full body' && s.rows.length === 6 && !s.bad.length && !s.over.length && !s.small.length, 'fresh preview at 360 ' + JSON.stringify(s && [s.title, s.rows.length, s.bad, s.over, s.small]));
  ok(s.subs.every(x => /first time$/.test(x) || /^\d × /.test(x)), 'fresh rows: no invented weights ' + JSON.stringify(s.subs));
  await tap(t, '[data-act="bd:start"]');
  ok((await t.eval(() => window.__starts)).length === 1, 'fresh: start works');
  await tap(t, '.bd-sheet.show .bd-back');
  await tap(t, '.bd-sheet .switch');
  await tap(t, '[data-act="bd:days"][data-v="4"]');
  s = await sheetInfo(t);
  ok(s.foot.join() === 'Build 4 workouts', 'fresh: no plan, so 4 days builds four: ' + s.foot);
  await tap(t, '[data-act="bd:build"]');
  s = await sheetInfo(t);
  ok(s.title === 'Short week · 4 workouts' && !s.over.length && !s.small.length, 'four tabs fit at 360 ' + JSON.stringify([s.title, s.over, s.small]));
  await closeAll(t);
  /* a kit with nothing: still a workout, or a plain message */
  await t.eval(() => { S.profile.homeKit = {pullup: false, db: [], kb: [], bench: false, bands: false}; Store.commit(); Builder.open({place: 'home', focus: ['biceps']}); });
  await tap(t, '[data-act="bd:build"]');
  ok(await t.eval(() => /Nothing for this focus fits your kit/.test((document.querySelector('.toast') || {}).textContent || '')), 'nothing fits → a plain message');
  await closeAll(t);
  ok(t.errors.length === 0, 'console (flow 4): ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 4b. an old log brought forward (legacy seed): every screen of the builder, no errors ---------- */
{
  const t = await open({seed: 'legacy', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  for(const preset of [{}, {place: 'home', minutes: 20, focus: 'full'}, {days: 3}]){
    await t.eval((p) => Builder.open(p), preset);
    let s = await sheetInfo(t);
    ok(s && !s.bad.length && !s.over.length, 'legacy inputs ' + JSON.stringify(preset) + ' ' + JSON.stringify(s && [s.bad, s.over]));
    const can = await t.eval(() => { const b = document.querySelector('.bd-sheet.show [data-act="bd:build"]'); return !!b && !b.disabled; });
    if(can){
      await tap(t, '[data-act="bd:build"]');
      s = await sheetInfo(t);
      ok(s && s.rows.length >= 3 && !s.bad.length && !s.over.length && /^~\d+$/.test(s.est), 'legacy preview ' + JSON.stringify(preset) + ' ' + JSON.stringify(s && [s.title, s.rows.length, s.est, s.bad, s.over]));
      await tap(t, '[data-act="bd:start"]');
    }
    await closeAll(t);
  }
  const tid = await t.eval(() => (S.templates.find(x => !x.light && x.ex.length) || {}).id || null);
  if(tid){
    await t.eval((id) => Builder.open({fromTpl: id, place: 'home'}), tid);
    const s = await sheetInfo(t);
    ok(s && !s.bad.length && !s.over.length, 'legacy home version ' + JSON.stringify(s && [s.title, s.rows.length, s.bad]));
    await closeAll(t);
  }
  ok((await t.eval(() => window.__starts)).length >= 2, 'legacy: starts were called');
  ok(t.errors.length === 0, 'console (flow 4b): ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 5. static rules of the source ---------- */
{
  const js = fs.readFileSync(new URL('../parts/47-builder.js', import.meta.url), 'utf8'), css = fs.readFileSync(new URL('../parts/47-builder.css', import.meta.url), 'utf8');
  ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(css), 'CSS uses tokens only');
  ok([...css.matchAll(/font-weight:\s*(\d+)/g)].every(m => ['400', '600', '700', '800'].includes(m[1])), 'font weights are 400/600/700/800');
  ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(js.replace(/&#\d+;/g, '')), 'no colour literals in JS');
  ok(!/console\.log|alert\(|confirm\((?<!UI\.confirm\()|prompt\(/.test(js.replace(/UI\.confirm\(/g, '')), 'no console.log / alert / confirm / prompt');
  ok(!/gymlog\.v2|localStorage|toISOString/.test(js), 'no storage keys, no localStorage, no toISOString');
  ok(/^\s*\(\(\) => \{\s*'use strict';/m.test(js.replace(/\/\*[\s\S]*?\*\//, '')) && /\}\)\(\);\s*$/.test(js), 'one IIFE');
  const cls = [...css.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]).filter(c => !/^(bd-|sheet|btn|bm|link-btn|lg|on|open|sm|show)/.test(c));
  ok(!cls.length, 'CSS classes carry the bd prefix: ' + [...new Set(cls)].join(' '));
  const acts = [...js.matchAll(/data-act="([^"$]+)"/g)].map(m => m[1]).filter(a => !/^(bd:|ui:close)/.test(a));
  ok(!acts.length, 'actions carry the bd prefix: ' + acts.join(' '));
}
console.log(fails.length ? 'FAILS (' + fails.length + ' of ' + checks + '):\n' + fails.join('\n') : 'UI OK (' + checks + ' checks)');
process.exit(fails.length ? 1 : 0);
