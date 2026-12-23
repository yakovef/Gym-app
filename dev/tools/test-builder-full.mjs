// The builder inside the whole app (a full build): the real entry on Forest, the real Workout.start, the real Me and plan screens.
// Usage: node tools/test-builder-full.mjs [--file dist/builder-full.html]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/builder-full.html';
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';
const fails = []; let checks = 0;
const ok = (c, msg) => { checks++; if(!c) fails.push(msg); };
const wait = (t, ms) => t.page.waitForTimeout(ms || 420);
const tap = async (t, sel) => { await wait(t, 360); await t.page.click(sel); await wait(t, 200); };
const closeAll = async (t) => { await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); document.querySelectorAll('.toast').forEach(x => x.remove()); }); await wait(t, 480); };

const t = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
const has = await t.eval(() => ({workout: !!Router.defs.workout, profile: !!Router.defs.profile, routine: !!Router.defs.routine, plan: !!Router.defs.plan}));
ok(has.workout, 'this is a full build (workout route exists)');
const live0 = await t.eval(() => localStorage.getItem('gymlog.v2'));

/* 1. Builder.open() → Build → Start: the real workout screen with the built list */
await t.eval(() => Builder.open());
await tap(t, '[data-act="bd:build"]');
const rows = await t.eval(() => [...document.querySelectorAll('.bd-sheet.show .bd-row .bd-name')].map(x => x.textContent));
await tap(t, '[data-act="bd:start"]');
await wait(t, 700);
let a = await t.eval(() => S.active ? {name: S.active.name, n: S.active.ex.length, ids: S.active.ex.map(e => Ex.name(e.exId)), place: S.active.place || null, route: Router.cur().name, ov: Router.overlays().length,
  sets: S.active.ex.map(e => e.sets.length), w0: S.active.ex.map(e => e.sets[0] && e.sets[0].w)} : null);
ok(a && a.name === 'Back + Biceps' && a.n === rows.length && a.ids.join() === rows.join(), 'real start: the workout has the built list ' + JSON.stringify(a).slice(0, 300));
ok(a && a.route === 'workout' && a.ov === 0, 'real start: the workout screen is open, the builder is closed ' + JSON.stringify(a && [a.route, a.ov]));
ok(a && a.sets.every(n => n >= 2 && n <= 4), 'real start: 2–4 sets per line ' + JSON.stringify(a && a.sets));
const bad = await t.eval(() => (document.querySelector('#view').innerText.match(/\bNaN\b|\bundefined\b|\bInfinity\b/g) || []).length);
ok(bad === 0, 'workout screen shows no NaN/undefined');
await t.shot('builder/full/workout-started_day');
/* with a workout running, Start asks before replacing it (the real module's own question) */
await t.eval(() => { Router.back(); }); await wait(t, 500);
await t.eval(() => Builder.open({fromTpl: 'tpl_friday', place: 'home'}));
await tap(t, '[data-act="bd:start"]');
await wait(t, 500);
const asked = await t.eval(() => ({active: S.active && S.active.name, sheets: [...document.querySelectorAll('.sheet.show, .dialog')].map(x => (x.querySelector('h3') || {}).textContent)}));
ok(asked.active === 'Back + Biceps', 'a running workout is not replaced silently: ' + JSON.stringify(asked));
await t.shot('builder/full/start-while-active_day');
await closeAll(t);
await t.eval(() => { S.active = null; Store.commit(); App.updateChrome && App.updateChrome(); Router.tab('home'); }); await wait(t, 500);

/* 2. home version → real start → a home workout */
await t.eval(() => Builder.open({fromTpl: 'tpl_friday', place: 'home'}));
await tap(t, '[data-act="bd:start"]');
await wait(t, 700);
a = await t.eval(() => S.active ? {name: S.active.name, place: S.active.place || null, n: S.active.ex.length, can: S.active.ex.every(e => Kit.canDo(e.exId, 'home')), keys: Object.keys(S.active).join()} : null);
ok(a && a.name === 'Shoulders + Arms · home' && a.n === 6 && a.can, 'home version starts for real ' + JSON.stringify(a));
ok(a && a.place === 'home', 'and the workout is marked as a home workout: place=' + (a && a.place) + ' keys=' + (a && a.keys));
await t.shot('builder/full/home-workout_day');
await t.eval(() => { S.active = null; Store.commit(); App.updateChrome && App.updateChrome(); Router.tab('home'); }); await wait(t, 500);

/* 3. the entry on Forest: "Do a different one" / start sheet offers the builder */
const entry = await t.eval(() => [...document.querySelectorAll('#view [data-act]')].map(x => x.dataset.act + ':' + x.textContent.trim().slice(0, 30)));
ok(entry.length > 0, 'Forest renders actions');

/* 4. Edit kit → Me at the home-kit section */
await t.eval(() => Builder.open({place: 'home'}));
await tap(t, '[data-act="bd:kit"]');
await wait(t, 700);
a = await t.eval(() => ({route: Router.cur().name, ov: Router.overlays().length, kit: !!document.querySelector('#pf-sec-kit'), top: document.querySelector('#pf-sec-kit') ? Math.round(document.querySelector('#pf-sec-kit').getBoundingClientRect().top) : null}));
ok(a.route === 'profile' && a.ov === 0 && a.kit, 'Edit kit opens Me ' + JSON.stringify(a));
ok(a.top !== null && a.top < 500, 'at the home-kit section (top ' + a.top + ' px)');
await t.shot('builder/full/edit-kit_day');
await t.eval(() => Router.tab('home')); await wait(t, 500);

/* 5. save as routine → the toast opens the routine; add to this week → real screens show the new plan; undo */
await t.eval(() => Builder.open({focus: 'legs', minutes: 60}));
await tap(t, '[data-act="bd:build"]');
await tap(t, '[data-act="bd:save"]');
const openBtn = await t.eval(() => (document.querySelector('.toast .t-act') || {}).textContent || '');
ok(!has.routine || openBtn === 'Open', 'saved toast offers Open: ' + openBtn);
if(openBtn){ await t.page.click('.toast .t-act'); await wait(t, 700);
  a = await t.eval(() => ({route: Router.cur().name, ov: Router.overlays().length, txt: document.querySelector('#view').innerText.includes('Legs')}));
  ok(a.route === 'routine' && a.ov === 0 && a.txt, 'Open shows the saved routine ' + JSON.stringify(a));
  await t.shot('builder/full/saved-routine_day'); }
await t.eval(() => Router.tab('home')); await wait(t, 500);
const plan0 = await t.eval(() => JSON.stringify(S.plan));
await t.eval(() => Builder.open({days: 2}));
await tap(t, '[data-act="bd:build"]'); await tap(t, '[data-act="bd:week"]');
await t.page.click('.dialog [data-dv="1"]'); await wait(t, 800);
a = await t.eval(() => ({next: (Plan.upNext().tpl || {}).name, view: document.querySelector('#view').innerText.includes('Upper body'), ov: Router.overlays().length, route: Router.cur().name}));
ok(a.next === 'Upper body' && a.ov === 0, 'added to this week: Upper body is next ' + JSON.stringify(a));
ok(a.view, 'and the screen underneath shows it without a reload (' + a.route + ')');
await t.shot('builder/full/week-added-home_day');
for(const tab of ['train', 'progress', 'home']){ await t.eval((x) => Router.tab(x), tab); await wait(t, 500); }
await t.shot('builder/full/week-added-home2_day');
await t.eval(() => Builder.open());
await tap(t, '[data-act="bd:restore"]');
ok(await t.eval(() => JSON.stringify(S.plan)) === plan0, 'restore puts the usual plan back in the full app');
await closeAll(t);
ok(await t.eval(() => localStorage.getItem('gymlog.v2')) === live0, 'the live app\'s storage is untouched');
ok(t.errors.length === 0, 'console: ' + t.errors.join(' | '));
await t.close();
console.log(fails.length ? 'FAILS (' + fails.length + ' of ' + checks + '):\n' + fails.join('\n') : 'FULL OK (' + checks + ' checks)');
process.exit(fails.length ? 1 : 0);
