// Train module, end to end in the real app: hub (demo, fresh, workout in progress), start a routine, routine screen,
// editor, plan (fixed days + rotation), programs, library (search, filters, "Works at home"), custom exercises,
// ExUI.pick single + multi, 360 px, preview-storage safety.
// Usage: node tools/test-train.mjs [--file dist/train.html]      (a build with 42-train and 47-builder, or the full app)
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/train.html';
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';     // a Wednesday; the demo week starts on Sunday
const fails = []; let checks = 0;
process.on('uncaughtException', (e) => { console.log('STOPPED after ' + checks + ' checks. Fails so far:\n' + fails.join('\n') + '\n' + (e && e.stack || e)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.log('STOPPED after ' + checks + ' checks. Fails so far:\n' + fails.join('\n') + '\n' + (e && e.stack || e)); process.exit(1); });
const ok = (c, msg) => { checks++; if(!c) fails.push(msg); };
const wait = (t, ms) => t.page.waitForTimeout(ms || 380);
const tap = async (t, sel) => { await wait(t, 340); await t.page.click(sel); await wait(t, 200); };
/* stand-ins for modules an --only build does not have; Workout.start is always recorded instead of run */
const stub = (t) => t.eval(() => {
  window.__starts = [];
  Workout.start = (o) => { window.__starts.push(JSON.parse(JSON.stringify(o))); };
  if(!Router.defs.profile) Router.register('profile', {tab: 'profile', render: (p) => '<div id="t-profile">' + JSON.stringify(p) + '</div>'});
  if(!Router.defs.exercise) Router.register('exercise', {tab: 'progress', render: (p) => '<div id="t-exercise">' + p.id + '</div>'});
  if(!Router.defs.session) Router.register('session', {tab: 'history', render: (p) => '<div id="t-session">' + p.id + '</div>'});
});
const go = async (t, name, p) => { await t.eval(({name, p}) => { Router.tab('home'); Router.tab('train'); if(name !== 'train') Router.go(name, p || {}); }, {name, p}); await wait(t, 420); };
const closeAll = async (t) => { await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); }); await wait(t, 480); };
const starts = (t) => t.eval(() => window.__starts.splice(0));
const route = (t) => t.eval(() => Router.cur().name);
const sheetTitle = (t) => t.eval(() => { const s = [...document.querySelectorAll('.sheet.show')].pop(); return s ? (s.querySelector('.sheet-hd h3') || {}).textContent || '' : null; });
const choose = async (t, label) => {       /* tap an option of a UI.choose sheet by its label */
  await wait(t, 380);
  const hit = await t.eval((label) => { const s = [...document.querySelectorAll('.sheet.show')].pop(); const b = s && [...s.querySelectorAll('.choice')].find(x => x.querySelector('.c-title').textContent.trim() === label); if(b){ b.click(); return true; } return false; }, label);
  await wait(t, 480);
  return hit;
};
const yes = async (t) => { await wait(t, 340); await t.page.click('.dialog.show [data-dv="1"]'); await wait(t, 420); };
const toasts = (t) => t.eval(() => [...document.querySelectorAll('#toast-wrap .toast:not(.out) > span')].map(x => x.textContent));
const toastAct = async (t) => { await t.eval(() => { const b = [...document.querySelectorAll('#toast-wrap .toast:not(.out) .t-act')].pop(); if(b) b.click(); }); await wait(t, 420); };
/* what a screen must always pass: no broken text, nothing wider than the phone, touch targets of 44 px */
const audit = (t, where) => t.eval((where) => {
  const root = [...document.querySelectorAll('.sheet.show')].pop() || document.getElementById('view');
  const txt = root.innerText;
  const bad = (txt.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b/g) || []).slice(0, 3);
  const over = [...root.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !el.closest('.chips'); }).slice(0, 3).map(el => el.tagName + '.' + el.className);
  const small = [...root.querySelectorAll('button, [role="button"], a, select, input:not([type=checkbox]), textarea, .switch')].filter(el => {
    if(el.closest('.hdr') && !el.matches('.btn')) return false;
    const r = el.getBoundingClientRect(); if(!r.width || el.disabled) return false;
    const a = getComputedStyle(el, '::after'); const extra = a.content !== 'none' && a.position === 'absolute' ? 10 : 0;
    if(el.classList.contains('switch')) return r.height + 13 < 43.5;       /* the switch sits in a 44 px row */
    return r.height + extra < 43.5 || r.width + extra < 43.5;
  }).slice(0, 4).map(el => (el.className || el.tagName) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
  const hex = [...root.querySelectorAll('[style]')].map(el => el.getAttribute('style')).filter(s => /#[0-9a-f]{3,8}\b|rgb\(/i.test(s) && !/--tr-c:#[0-9a-f]{6}$/i.test(s.trim())).slice(0, 2);
  return {where, bad, over, small, hex, hscroll: document.documentElement.scrollWidth - document.documentElement.clientWidth};
}, where);
const clean = (a) => { ok(!a.bad.length, a.where + ': bad text ' + JSON.stringify(a.bad)); ok(!a.over.length && a.hscroll <= 0, a.where + ': overflow ' + JSON.stringify([a.over, a.hscroll])); ok(!a.small.length, a.where + ': small targets ' + JSON.stringify(a.small)); ok(!a.hex.length, a.where + ': inline colour ' + JSON.stringify(a.hex)); };
const keys = (t) => t.eval(() => Object.keys(localStorage).filter(k => k !== '__seeded').sort());
const BUILDER = async (t) => t.eval(() => !Builder.open.isStub);

/* ---------- 1. hub with the demo data: order, start, week strip, links ---------- */
{
  const t = await open({seed: 'demo', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  const live0 = await t.eval(() => localStorage.getItem('gymlog.v2'));
  const hasBuilder = await BUILDER(t);
  await go(t, 'train');
  const hub = await t.eval(() => {
    const v = document.getElementById('view');
    const order = [...v.querySelectorAll('.tr-build, .tr-alt, .tr-week, .tr-rr, .tr-links')].map(el => el.classList.contains('tr-build') ? 'build' : el.classList.contains('tr-alt') ? 'alt' : el.classList.contains('tr-week') ? 'week' : el.classList.contains('tr-rr') ? 'row' : 'links');
    return {order: order.filter((x, i) => x !== order[i - 1]).join('>'), rows: [...v.querySelectorAll('.tr-rr')].map(r => r.querySelector('.lr-title').textContent + ' | ' + r.querySelector('.lr-sub').textContent),
      sub: (v.querySelector('.lt-sub') || {}).textContent, days: v.querySelectorAll('.tr-wk .tr-wd').length, did: v.querySelectorAll('.tr-wk .tr-wd.did').length, today: v.querySelectorAll('.tr-wk .tr-wd.today').length,
      next: (v.querySelector('.tr-nx .tr-eyebrow') || {}).textContent + ' | ' + (v.querySelector('.tr-nx-name') || {}).textContent, links: [...v.querySelectorAll('.tr-links .lr-title')].map(x => x.textContent),
      cards: v.querySelectorAll('.card').length, primary: v.querySelectorAll('.btn.primary').length, old: v.querySelectorAll('.tr-quick, .tr-rc, .tr-next, .tr-empty').length};
  });
  ok(hub.order === (hasBuilder ? 'build>alt>week>row>links' : 'alt>week>row>links'), 'hub order: ' + hub.order);
  ok(hub.rows.length === 6 && hub.rows[0] === 'Chest + Triceps | 6 exercises · ~50 min · last Monday' || /^Chest \+ Triceps \| 6 exercises · ~\d+ min · last Monday$/.test(hub.rows[0]), 'routine rows: ' + JSON.stringify(hub.rows.slice(0, 2)));
  ok(hub.sub === '1 of 4 workouts this week', 'hub eyebrow: ' + hub.sub);
  ok(hub.days === 7 && hub.did === 1 && hub.today === 1, 'week strip ' + JSON.stringify([hub.days, hub.did, hub.today]));
  ok(hub.next === 'Planned yesterday | Back + Biceps', 'next line: ' + hub.next);
  ok(hub.links.join() === 'Programs,Exercise library', 'links: ' + hub.links);
  ok(hub.cards === 1 && hub.primary === 0 && hub.old === 0, 'one card, no leftovers ' + JSON.stringify([hub.cards, hub.primary, hub.old]));
  clean(await audit(t, 'hub demo'));
  /* build a workout */
  if(hasBuilder){
    await tap(t, '[data-act="tr:build"]'); await wait(t, 300);
    ok(await sheetTitle(t) === 'Build a workout', 'Build a workout opens the builder: ' + await sheetTitle(t));
    await closeAll(t);
  }
  /* start: row button, week card, empty, past */
  await tap(t, '.tr-rr[data-id="tpl_thursday"] [data-act="tr:start"]');
  let s = await starts(t);
  ok(s.length === 1 && s[0].tplId === 'tpl_thursday', 'row play starts the routine ' + JSON.stringify(s));
  ok(await route(t) === 'train', 'play does not open the routine screen');
  await tap(t, '.tr-nx [data-act="tr:start"]');
  s = await starts(t);
  ok(s.length === 1 && s[0].tplId === 'tpl_tuesday', 'week card starts what is next ' + JSON.stringify(s));
  await tap(t, '[data-act="tr:empty"]');
  s = await starts(t);
  ok(s.length === 1 && s[0].empty === true, 'empty workout ' + JSON.stringify(s));
  await tap(t, '[data-act="tr:past"]'); await wait(t, 300);
  await t.page.fill('#dlg-input', '2026-12-19'); await t.page.click('.dialog.show [data-dv="ok"]');
  ok(await choose(t, 'Legs + Abs'), 'past workout: routine list');
  s = await starts(t);
  ok(s.length === 1 && s[0].date === '2026-12-19' && s[0].tplId === 'tpl_thursday', 'log a past workout ' + JSON.stringify(s));
  /* the week strip: tap a day to change it */
  await tap(t, '.tr-wk [data-act="tr:planDay"][data-dow="6"]');
  ok(await sheetTitle(t) === 'Saturday', 'day sheet title ' + await sheetTitle(t));
  ok(await choose(t, 'Shoulders + Arms'), 'day sheet lists routines');
  ok(await t.eval(() => S.plan.week['6'] === 'tpl_friday' && document.querySelectorAll('.tr-wk .tr-wd')[6].classList.contains('has')), 'Saturday planned from the hub');
  await tap(t, '.tr-wk [data-act="tr:planDay"][data-dow="6"]'); await choose(t, 'Rest');
  ok(await t.eval(() => S.plan.week['6'] === undefined && !document.querySelectorAll('.tr-wk .tr-wd')[6].classList.contains('has')), 'Saturday back to rest');
  /* open a routine, links */
  await tap(t, '.tr-rr[data-id="tpl_monday"]');
  ok(await route(t) === 'routine', 'row opens the routine');
  await go(t, 'train'); await tap(t, '.tr-links [data-to="programs"]'); ok(await route(t) === 'programs', 'Programs link');
  await go(t, 'train'); await tap(t, '.tr-links [data-to="library"]'); ok(await route(t) === 'library', 'Library link');
  await go(t, 'train'); await tap(t, '.section-hd [data-to="plan"]'); ok(await route(t) === 'plan', 'Edit plan link');

  /* ---------- 2. routine screen ---------- */
  await go(t, 'routine', {id: 'tpl_monday'});
  const r = await t.eval(() => { const v = document.getElementById('view'); return {name: v.querySelector('.tr-hero-name').textContent, facts: [...v.querySelectorAll('.tr-facts b')].map(x => x.textContent), rows: v.querySelectorAll('.tr-exr').length,
    info: [...v.querySelectorAll('.tr-info .lr-title')].map(x => x.textContent), primary: v.querySelectorAll('.btn.primary').length, recent: v.querySelectorAll('[data-to="session"]').length, tgt: v.querySelector('.tr-exr-tgt').textContent, last: v.querySelector('.tr-exr-last').textContent}; });
  ok(r.name === 'Chest + Triceps' && r.facts[0] === '6' && r.facts[1] === '19' && /^~\d+$/.test(r.facts[2]) && r.facts[3] === '12', 'routine facts ' + JSON.stringify(r.facts));
  ok(r.rows === 6 && r.primary === 1 && r.recent === 3, 'routine lists ' + JSON.stringify([r.rows, r.primary, r.recent]));
  ok(r.tgt === '4 × 6–8 · rest 1:30' && /^Monday · 65×6/.test(r.last), 'exercise line ' + r.tgt + ' / ' + r.last);
  ok(r.info[0] === 'Every Monday' && r.info[1] === 'Last done Monday', 'info rows ' + JSON.stringify(r.info));
  ok(hasBuilder ? r.info[2] === 'Home version' : r.info.length === 2, 'home version row ' + JSON.stringify(r.info));
  clean(await audit(t, 'routine'));
  await tap(t, '.tr-hero [data-act="tr:start"]');
  s = await starts(t); ok(s.length === 1 && s[0].tplId === 'tpl_monday', 'Start workout ' + JSON.stringify(s));
  if(hasBuilder){
    await tap(t, '[data-act="tr:homeVer"]'); await wait(t, 300);
    const ht = await sheetTitle(t);
    ok(ht && /home/i.test(ht), 'Home version opens the builder preview: ' + ht);
    await closeAll(t);
  }
  await tap(t, '.tr-exr'); ok(await route(t) === 'exercise', 'exercise row opens the exercise page');
  /* a home routine: tag in lists and on its screen, no "home version" of itself, starts normally */
  const hid = await t.eval(() => Tpl.create('Push · home', [{exId: 'pushup', sets: 3, lo: 10, hi: 20, rest: 60, note: '', link: false}, {exId: 'pike_pushup', sets: 3, lo: 8, hi: 15, rest: 60, note: '', link: false}], {place: 'home'}).id);
  await go(t, 'train');
  ok(await t.eval((id) => !!document.querySelector('.tr-rr[data-id="' + id + '"] .tr-home') && document.querySelectorAll('.tr-rr .tr-home').length === 1, hid), 'Home tag in the hub list');
  await go(t, 'routine', {id: hid});
  ok(await t.eval(() => !!document.querySelector('.tr-hero .tr-home') && !document.querySelector('[data-act="tr:homeVer"]')), 'Home tag on the routine screen, no home version of a home routine');
  clean(await audit(t, 'routine home'));
  /* more menu: duplicate, move, delete */
  await go(t, 'routine', {id: 'tpl_tuesday'});
  await tap(t, '[data-act="tr:more"]');
  ok(await choose(t, 'Move up in my routines'), 'more: move up');
  ok(await t.eval(() => Tpl.all().filter(x => !x.light).map(x => x.id).slice(0, 2).join()) === 'tpl_tuesday,tpl_monday', 'routine moved up');
  await tap(t, '[data-act="tr:more"]'); await choose(t, 'Move down in my routines');
  ok(await t.eval(() => Tpl.all().filter(x => !x.light).map(x => x.id).slice(0, 2).join()) === 'tpl_monday,tpl_tuesday', 'routine moved back down');
  await tap(t, '[data-act="tr:more"]'); await choose(t, 'Duplicate');
  const dup = await t.eval(() => { const c = S.templates.find(x => x.name === 'Back + Biceps (copy)'); return c && {id: c.id, cur: Router.cur().params.id, n: c.ex.length}; });
  ok(dup && dup.cur === dup.id && dup.n === 6, 'duplicate opens the copy ' + JSON.stringify(dup));
  await tap(t, '[data-act="tr:more"]'); await choose(t, 'Delete routine'); await yes(t);
  ok(await t.eval((id) => !Tpl.get(id), dup.id) && await route(t) !== 'routine', 'delete with confirm, leaves the screen');
  ok(await t.eval(() => S.sessions.length) === 63, 'history untouched by a delete');

  /* ---------- 3. editor: add, reorder, sets and ranges, superset, notes, colour, delete with undo ---------- */
  await go(t, 'train');
  await tap(t, '[data-act="tr:new"]');
  ok(await route(t) === 'routine-edit' && await t.eval(() => document.body.classList.contains('no-tabbar')), 'new routine opens the editor (full screen)');
  await t.page.fill('#tr-ed-name', 'Test day');
  await tap(t, '[data-act="tr:edAdd"]'); await wait(t, 300);
  ok(await sheetTitle(t) === 'Add exercises', 'picker opens from the editor');
  await t.page.fill('.tr-pick .tr-pk-q', 'squat'); await wait(t, 300);
  await t.eval(() => { const rows = [...document.querySelectorAll('.tr-pick .tr-pk-row')]; rows[0].click(); rows[1].click(); });
  await t.page.fill('.tr-pick .tr-pk-q', 'plank'); await wait(t, 300);
  await t.eval(() => { document.querySelector('.tr-pick .tr-pk-row').click(); });
  await wait(t, 150);
  ok(await t.eval(() => document.querySelector('.tr-pick [data-act="tr:pkDone"]').textContent) === 'Add 3 exercises', 'picker footer counts');
  await t.page.click('.tr-pick [data-act="tr:pkDone"]'); await wait(t, 480);
  let ed = await t.eval(() => [...document.querySelectorAll('.tr-er .tr-er-name')].map(x => x.textContent));
  ok(ed.length === 3 && /Squat/.test(ed[0]) && /Plank/.test(ed[2]), 'three exercises added in order ' + JSON.stringify(ed));
  clean(await audit(t, 'editor'));
  await t.page.click('#tr-er-0 [data-act="tr:edMove"][data-d="1"]'); await wait(t, 200);
  const ed2 = await t.eval(() => [...document.querySelectorAll('.tr-er .tr-er-name')].map(x => x.textContent));
  ok(ed2[0] === ed[1] && ed2[1] === ed[0], 'reorder ' + JSON.stringify(ed2));
  await t.page.click('#tr-er-0 [data-act="tr:edSets"][data-d="1"]'); await t.page.click('#tr-er-0 [data-act="tr:edSets"][data-d="1"]');
  await t.page.fill('#tr-er-0 [data-k="lo"]', '12'); await t.page.fill('#tr-er-0 [data-k="hi"]', '5'); await t.page.dispatchEvent('#tr-er-0 [data-k="hi"]', 'change'); await t.page.click('.tr-ed-sec');
  await t.page.selectOption('#tr-er-0 select', '120');
  await t.page.fill('#tr-er-0 [data-input="tr:edW"]', '62,5');
  await t.page.click('#tr-er-0 .tr-er-link .switch');
  await t.page.click('#tr-er-1 [data-act="tr:edNoteShow"]'); await t.page.fill('#tr-er-1 .tr-er-note', 'Slow on the way down');
  await t.page.click('.tr-sw[data-v="cyan"]');
  await t.page.fill('.tr-ed-note', 'Legs and core');
  ok(await t.eval(() => document.getElementById('tr-er-sets-0').textContent === '5' && document.getElementById('tr-ed-count').textContent === '3 exercises · 11 sets' && document.querySelector('.tr-sw.on').dataset.v === 'cyan' && document.getElementById('tr-er-0').classList.contains('linked')), 'sets stepper, count, colour and link update in place');
  /* remove with undo */
  await t.page.click('#tr-er-2 [data-act="tr:edRemove"]'); await wait(t, 200);
  ok(await t.eval(() => document.querySelectorAll('.tr-er').length) === 2 && (await toasts(t)).some(x => /^Removed /.test(x)), 'remove shows an undo toast');
  await toastAct(t);
  ok(await t.eval(() => document.querySelectorAll('.tr-er').length) === 3, 'undo brings the exercise back');
  /* the draft survives a reload, under a preview key */
  await wait(t, 500);
  const dk = await keys(t);
  ok(dk.includes('gymlog.next.trdraft') && !dk.includes('gymlog.v2.trdraft'), 'draft stored under the preview key ' + JSON.stringify(dk));
  await t.page.click('[data-act="tr:edSave"]'); await wait(t, 500);
  const saved = await t.eval(() => { const x = S.templates.find(y => y.name === 'Test day'); return x && {color: x.color, note: x.note, ex: x.ex, trNew: x.trNew, cur: Router.cur().name}; });
  ok(saved && saved.color === 'cyan' && saved.note === 'Legs and core' && saved.ex.length === 3 && saved.trNew === undefined, 'routine saved ' + JSON.stringify(saved && [saved.color, saved.note, saved.ex.length]));
  ok(saved && saved.ex[0].sets === 5 && saved.ex[0].lo === 5 && saved.ex[0].hi === 12 && saved.ex[0].rest === 120 && saved.ex[0].w === 62.5 && saved.ex[0].link === true, 'sets, range (sorted), rest, start weight, superset ' + JSON.stringify(saved && saved.ex[0]));
  ok(saved && saved.ex[1].note === 'Slow on the way down' && saved.ex[2].link === false && saved.ex[2].lo === null, 'note saved; timed exercise has no range ' + JSON.stringify(saved && saved.ex.slice(1)));
  ok(!(await keys(t)).includes('gymlog.next.trdraft'), 'draft cleared after save');
  const tid = await t.eval(() => S.templates.find(y => y.name === 'Test day').id);
  /* superset shows on the routine screen */
  await go(t, 'routine', {id: tid});
  ok(await t.eval(() => document.querySelectorAll('.tr-ss-label').length === 1 && document.querySelectorAll('.tr-exr.ss').length === 2 && !!document.querySelector('.tr-exr-note')), 'superset and note on the routine screen');
  /* leave the editor with the back button: discarded, with undo */
  await tap(t, '.section-hd [data-act="tr:edit"]');
  await t.page.fill('#tr-ed-name', 'Renamed'); await wait(t, 100);
  await t.eval(() => history.back()); await wait(t, 600);
  ok((await toasts(t)).includes('Changes discarded') && await t.eval((id) => Tpl.get(id).name, tid) === 'Test day', 'back discards the edit');
  await toastAct(t);
  ok(await route(t) === 'routine-edit' && await t.eval(() => document.getElementById('tr-ed-name').value) === 'Renamed', 'undo reopens the editor with the edit');
  await t.page.click('[data-act="tr:edCancel"]'); await yes(t);
  ok(await route(t) === 'routine', 'cancel with confirm');
  /* reload in the middle of an edit: the hub offers to continue */
  await tap(t, '.section-hd [data-act="tr:edit"]');
  await t.page.fill('#tr-ed-name', 'Half done'); await wait(t, 500);
  await t.page.reload(); await t.page.waitForFunction(() => typeof S === 'object' && S && typeof Router === 'object' && Router.cur() && document.getElementById('view').children.length > 0); await wait(t, 1500);
  await stub(t); await go(t, 'train');
  const dr = await t.eval((tid) => { const d = document.querySelector('.tr-draft'); return {ok: !!d && /Half done/.test(d.textContent), route: Router.cur().name, tpl: !!Tpl.get(tid), n: S.templates.length, draft: (localStorage.getItem(STORE_KEY + '.trdraft') || '').slice(0, 90), view: document.getElementById('view').innerText.slice(0, 120)}; }, tid);
  ok(dr.ok, 'unsaved changes row on the hub after a reload ' + JSON.stringify(dr));
  clean(await audit(t, 'hub with draft'));
  await tap(t, '[data-act="tr:draftResume"]');
  ok(await route(t) === 'routine-edit' && await t.eval(() => document.getElementById('tr-ed-name').value === 'Half done' && !!document.querySelector('.tr-ed-restored')), 'continue restores the draft');
  /* delete from the editor */
  await t.page.click('[data-act="tr:edDelete"]'); await yes(t);
  ok(await t.eval((id) => !Tpl.get(id), tid) && await route(t) === 'train', 'delete routine from the editor');

  /* ---------- 4. plan: fixed days, rotation, target, name ---------- */
  await go(t, 'plan');
  clean(await audit(t, 'plan week'));
  ok(await t.eval(() => document.querySelectorAll('.tr-day').length === 7 && document.querySelectorAll('.tr-day .tag.accent').length === 1 && document.querySelectorAll('.tr-day-ok').length === 1), 'seven days, today and done marks');
  await tap(t, '.tr-day[data-dow="6"]'); await choose(t, 'Chest + Triceps');
  ok(await t.eval(() => S.plan.week['6']) === 'tpl_monday', 'plan a day');
  await tap(t, '.tr-day[data-dow="6"]'); await choose(t, 'Rest');
  ok(await t.eval(() => S.plan.week['6']) === undefined, 'rest again');
  await tap(t, '[data-act="tr:target"][data-d="1"]');
  ok(await t.eval(() => S.profile.weeklyTarget) === 5, 'weekly target up');
  await tap(t, '[data-act="tr:target"][data-d="-1"]');
  await tap(t, '[data-act="tr:planName"]'); await t.page.fill('#dlg-input', 'Winter plan'); await t.page.click('.dialog.show [data-dv="ok"]'); await wait(t, 400);
  ok(await t.eval(() => S.plan.name === 'Winter plan' && document.querySelector('.tr-pn .lr-title').textContent === 'Winter plan'), 'plan name');
  await tap(t, '.tr-mode [data-v="rotation"]');
  let rot = await t.eval(() => ({mode: S.plan.mode, order: S.plan.order.slice(), rows: document.querySelectorAll('.tr-rotr').length, next: (document.querySelector('.tr-rotr.next .lr-title') || {}).textContent}));
  ok(rot.mode === 'rotation' && rot.order.join() === 'tpl_monday,tpl_tuesday,tpl_thursday,tpl_friday' && rot.rows === 4, 'rotation seeded from the week ' + JSON.stringify(rot));
  ok(rot.next === 'Back + Biceps', 'next in rotation: ' + rot.next);
  clean(await audit(t, 'plan rotation'));
  await t.page.click('.tr-rotr:nth-child(1) [data-act="tr:rotMove"][data-d="1"]'); await wait(t, 250);
  ok(await t.eval(() => S.plan.order.slice(0, 2).join()) === 'tpl_tuesday,tpl_monday', 'rotation reorder');
  await t.page.click('.tr-rotr:nth-child(4) [data-act="tr:rotRemove"]'); await wait(t, 250);
  ok(await t.eval(() => S.plan.order.length) === 3, 'rotation remove');
  await toastAct(t);
  ok(await t.eval(() => S.plan.order.length === 4 && S.plan.order[3] === 'tpl_friday'), 'rotation remove undone');
  await tap(t, '[data-act="tr:rotAdd"]'); await choose(t, 'Rest day · Pull-ups & Squats');
  ok(await t.eval(() => S.plan.order.length === 5 && S.plan.order[4] === 'tpl_bonus_0'), 'rotation add');
  await go(t, 'train');
  const hr = await t.eval(() => ({eyebrow: document.querySelector('.tr-nx .tr-eyebrow').textContent, btns: document.querySelectorAll('.tr-wk button').length, days: document.querySelectorAll('.tr-wk .tr-wd').length}));
  ok(/^Next in rotation · \d of 5$/.test(hr.eyebrow) && hr.btns === 0 && hr.days === 7, 'hub in rotation mode ' + JSON.stringify(hr));
  clean(await audit(t, 'hub rotation'));
  await go(t, 'plan'); await tap(t, '.tr-mode [data-v="week"]');
  ok(await t.eval(() => S.plan.mode === 'week' && S.plan.week['1'] === 'tpl_monday'), 'back to fixed days keeps the week');

  /* ---------- 5. programs ---------- */
  await go(t, 'programs');
  const pl = await t.eval(() => ({n: document.querySelectorAll('.tr-pg').length, all: PROGRAMS.length, sug: document.querySelectorAll('.tr-pg .tag.accent').length, added: [...document.querySelectorAll('.tr-pg')].filter(x => /Added/.test(x.textContent)).length, first: document.querySelector('.tr-pg-name').textContent}));
  ok(pl.n === pl.all && pl.n >= 6 && pl.sug === 1 && pl.added === 1, 'programs list ' + JSON.stringify(pl));
  clean(await audit(t, 'programs'));
  await tap(t, '.tr-pg[data-id="ppl"]');
  ok(await route(t) === 'program' && await t.eval(() => document.querySelectorAll('.tr-pday').length === 3 && document.querySelectorAll('.btn.primary').length === 1), 'one program: three days');
  clean(await audit(t, 'program'));
  const n0 = await t.eval(() => S.templates.length);
  await tap(t, '.tr-hero [data-act="tr:addProg"]'); ok(await choose(t, 'Just add the routines'), 'add: choice sheet');
  ok(await t.eval(() => S.templates.length) === n0 + 3 && await route(t) === 'train' && await t.eval(() => S.plan.week['1']) === 'tpl_monday', 'routines added, plan untouched');
  await go(t, 'program', {id: 'fb3'});
  if(await t.eval(() => !!document.querySelector('.tr-hero [data-act="tr:addProg"]'))){
    const pid = await t.eval(() => Router.cur().params.id);
    await tap(t, '.tr-hero [data-act="tr:addProg"]'); await choose(t, 'Make it my plan');
    const pp = await t.eval((pid) => { const p = PROGRAMS.find(x => x.id === pid); return {name: S.plan.name, want: p.name, mode: S.plan.mode, pm: p.mode || 'week', target: S.profile.weeklyTarget, per: p.perWeek}; }, pid);
    ok(pp.name === pp.want && pp.mode === pp.pm && pp.target === pp.per, 'program becomes the plan ' + JSON.stringify(pp));
  } else ok(false, 'program fb3 not found');
  ok(await t.eval(() => S.sessions.length) === 63, 'history untouched by programs');
  await go(t, 'program', {id: 'nope'});
  ok(await t.eval(() => /Program not found/.test(document.getElementById('view').textContent)), 'unknown program: friendly screen');
  await go(t, 'routine', {id: 'nope'});
  ok(await t.eval(() => /Routine not found/.test(document.getElementById('view').textContent)), 'unknown routine: friendly screen');

  /* ---------- 6. library: search, filters, works at home, custom exercise ---------- */
  await go(t, 'library');
  const lib0 = await t.eval(() => ({heads: [...document.querySelectorAll('.tr-lhd')].map(x => x.textContent), tiles: document.querySelectorAll('.tr-tile[style]').length, chip: !!document.querySelector('.tr-lib-chips [data-act="tr:libHome"]')}));
  ok(lib0.heads.join() === 'Your exercises,All exercises' && lib0.tiles === 0 && lib0.chip, 'library default ' + JSON.stringify(lib0));
  clean(await audit(t, 'library'));
  await t.page.fill('#tr-lib-q', 'bench press'); await wait(t, 300);
  const q1 = await t.eval(() => ({hd: document.querySelector('.tr-lhd').textContent, names: [...document.querySelectorAll('.tr-xrow .lr-title')].map(x => x.textContent)}));
  ok(/^\d+ results$/.test(q1.hd) && q1.names.length >= 3 && q1.names.every(n => /bench|press/i.test(n)), 'search ' + JSON.stringify([q1.hd, q1.names.slice(0, 3)]));
  await t.page.click('.tr-lib [data-act="tr:libClearQ"]'); await wait(t, 200);
  await t.page.click('.tr-lib-chips [data-act="tr:libM"][data-v="biceps"]'); await wait(t, 250);
  ok(await t.eval(() => { const ids = [...document.querySelectorAll('.tr-xrow')].map(x => x.dataset.id); return ids.length > 3 && ids.every(id => Ex.get(id).m === 'biceps'); }), 'muscle filter');
  await t.page.click('.tr-lib-chips [data-act="tr:libEq"]'); await choose(t, 'Dumbbell');
  ok(await t.eval(() => { const ids = [...document.querySelectorAll('.tr-xrow')].map(x => x.dataset.id); return ids.length > 0 && ids.every(id => Ex.get(id).m === 'biceps' && Ex.get(id).eq === 'dumbbell') && document.querySelector('.tr-eqchip').classList.contains('on'); }), 'equipment filter on top');
  await t.page.click('.tr-lib-chips [data-act="tr:libM"][data-v=""]'); await wait(t, 200);
  await t.page.click('.tr-lib-chips [data-act="tr:libEq"]'); await choose(t, 'Any equipment');
  /* works at home */
  await t.page.click('.tr-lib-chips [data-act="tr:libHome"]'); await wait(t, 300);
  const home = await t.eval(() => { const ids = [...document.querySelectorAll('.tr-xrow')].map(x => x.dataset.id); return {n: ids.length, hd: document.querySelector('.tr-lhd').textContent, allFit: ids.every(id => Kit.canDo(id, 'home')), total: Ex.all().filter(e => Kit.canDo(e.id, 'home')).length, kit: (document.querySelector('.tr-kit span') || {}).textContent, label: Kit.label(), gym: ids.some(id => ['barbell', 'machine', 'cable'].includes(Ex.get(id).eq))}; });
  ok(home.allFit && !home.gym && home.hd === home.total + ' exercises at home' && home.total > 20 && home.total < 170, 'works at home ' + JSON.stringify([home.hd, home.total, home.allFit]));
  ok(home.kit === home.label, 'kit line: ' + home.kit);
  clean(await audit(t, 'library home'));
  await t.page.click('.tr-lib-chips [data-act="tr:libM"][data-v="back"]'); await wait(t, 250);
  ok(await t.eval(() => { const ids = [...document.querySelectorAll('.tr-xrow')].map(x => x.dataset.id); return ids.length > 0 && ids.every(id => Ex.get(id).m === 'back' && Kit.canDo(id, 'home')); }), 'home + muscle');
  await t.eval(() => { S.profile.homeKit = {pullup: false, db: [], kb: [], bench: false, bands: false}; Store.commit(); }); await wait(t, 300);
  ok(await t.eval(() => { const ids = [...document.querySelectorAll('.tr-xrow')].map(x => x.dataset.id); return ids.every(id => Ex.get(id).eq === 'bodyweight') && !ids.includes('pullup') && document.querySelector('.tr-kit span').textContent === 'Bodyweight only'; }), 'the filter follows the kit');
  await t.eval(() => { S.profile.homeKit = {pullup: true, db: [8, 12, 16], kb: [], bench: false, bands: false}; Store.commit(); }); await wait(t, 300);
  await t.page.fill('#tr-lib-q', 'lat pulldown'); await wait(t, 300);
  const nm = await t.eval(() => ({title: (document.querySelector('.tr-noresults h3') || {}).textContent, cta: (document.querySelector('.tr-noresults .btn') || {}).textContent}));
  ok(/No match/.test(nm.title) && /^Show \d+ match/.test(nm.cta), 'nothing at home, but matches without filters ' + JSON.stringify(nm));
  await t.page.click('.tr-noresults .btn'); await wait(t, 300);
  ok(await t.eval(() => document.querySelectorAll('.tr-xrow').length > 0 && !document.querySelector('.tr-homechip').classList.contains('on')), 'show matches clears the filters');
  await t.page.fill('#tr-lib-q', ''); await wait(t, 250);
  await t.page.click('.tr-lib-chips [data-act="tr:libHome"]'); await wait(t, 300);
  await t.eval(() => document.querySelector('.tr-kit [data-act="tr:kit"]').click()); await wait(t, 400);
  ok(await route(t) === 'profile' && await t.eval(() => Router.cur().params.sec) === 'kit', 'Edit kit opens Me at the kit');
  /* a custom exercise, from creation to use */
  await go(t, 'library');
  await t.page.fill('#tr-lib-q', 'Zercher carry'); await wait(t, 300);
  ok(await t.eval(() => /Create “Zercher carry”/.test(document.querySelector('.tr-noresults .btn').textContent)), 'no match offers to create it');
  await t.page.click('.tr-noresults .btn'); await wait(t, 500);
  ok(await sheetTitle(t) === 'New exercise' && await t.eval(() => document.getElementById('tr-cx-name').value) === 'Zercher carry', 'new exercise sheet prefilled');
  clean(await audit(t, 'custom sheet'));
  await t.page.selectOption('#tr-cx-m', 'forearms'); await t.page.selectOption('#tr-cx-eq', 'dumbbell');
  await t.page.click('.tr-cx [data-act="tr:cxM2"][data-v="abs"]'); await t.page.fill('#tr-cx-cue', 'Stand tall.');
  await t.page.click('.tr-cx [data-act="tr:cxSave"]'); await wait(t, 500);
  const cx = await t.eval(() => { const e = Object.values(S.customEx).find(x => x.name === 'Zercher carry'); return e && {id: e.id, m: e.m, eq: e.eq, t: e.t, m2: e.m2, cue: e.cue, shown: [...document.querySelectorAll('.tr-xrow .lr-title')].map(x => x.textContent), custom: !!document.querySelector('.tr-xrow .tr-custom')}; });
  ok(cx && cx.m === 'forearms' && cx.eq === 'dumbbell' && cx.t === 'wr' && cx.m2.join() === 'abs' && cx.cue === 'Stand tall.', 'custom exercise saved ' + JSON.stringify(cx));
  ok(cx && cx.shown.join() === 'Zercher carry' && cx.custom, 'the library shows the new exercise');
  /* same name again is refused */
  await t.eval(() => { ExUI.editCustom(null, {name: 'zercher carry'}); }); await wait(t, 500);
  await t.page.click('.tr-cx [data-act="tr:cxSave"]'); await wait(t, 200);
  ok(await t.eval(() => /already have/.test(document.getElementById('tr-cx-err').textContent)), 'duplicate name refused');
  await closeAll(t);
  /* it works at home (dumbbell), it can be picked, put in a routine and started */
  await t.page.click('.tr-lib-chips [data-act="tr:libHome"]'); await wait(t, 300);
  ok(await t.eval(() => [...document.querySelectorAll('.tr-xrow .lr-title')].some(x => x.textContent === 'Zercher carry')), 'custom dumbbell exercise passes the home filter');
  await go(t, 'routine-edit', {id: 'tpl_friday'});
  await tap(t, '[data-act="tr:edAdd"]'); await wait(t, 300);
  await t.page.fill('.tr-pick .tr-pk-q', 'zercher'); await wait(t, 300);
  await t.eval(() => document.querySelector('.tr-pick .tr-pk-row').click()); await wait(t, 100);
  await t.page.click('.tr-pick [data-act="tr:pkDone"]'); await wait(t, 480);
  await t.page.click('[data-act="tr:edSave"]'); await wait(t, 500);
  ok(await t.eval((id) => Tpl.get('tpl_friday').ex.some(r => r.exId === id), cx.id), 'custom exercise added to a routine');
  await go(t, 'routine', {id: 'tpl_friday'});
  ok(await t.eval(() => [...document.querySelectorAll('.tr-exr-name')].some(x => x.textContent === 'Zercher carry')), 'and shown on the routine screen');
  await tap(t, '.tr-hero [data-act="tr:start"]');
  s = await starts(t); ok(s.length === 1 && s[0].tplId === 'tpl_friday', 'the routine with it starts');
  /* used in a routine: it can only be hidden, and brought back */
  await go(t, 'library'); await t.page.fill('#tr-lib-q', 'zercher'); await wait(t, 300);
  await t.page.click('.tr-xrow [data-act="tr:libEdit"]'); await wait(t, 500);
  ok(await sheetTitle(t) === 'Edit exercise' && await t.eval(() => /Hide from library/.test(document.querySelector('.tr-cx-del').textContent)), 'edit sheet: used exercise can be hidden');
  await t.page.click('.tr-cx-del'); await yes(t); await wait(t, 300);
  ok(await t.eval((id) => S.customEx[id].archived === true && !Ex.all().some(e => e.id === id), cx.id), 'hidden from the library');
  await toastAct(t);
  ok(await t.eval((id) => !S.customEx[id].archived, cx.id), 'hide undone');
  /* an unused custom exercise is deleted, with undo */
  const cid2 = await t.eval(() => Ex.addCustom({name: 'Wall walk', m: 'shoulders', eq: 'bodyweight', t: 'bw'}));
  await t.eval((id) => { ExUI.editCustom(id); }, cid2); await wait(t, 500);
  await t.page.click('.tr-cx-del'); await yes(t); await wait(t, 300);
  ok(await t.eval((id) => !S.customEx[id], cid2), 'unused custom exercise deleted');
  await toastAct(t);
  ok(await t.eval((id) => !!S.customEx[id], cid2), 'delete undone');

  /* ---------- 7. ExUI.pick: single, multi, exclude, close ---------- */
  await go(t, 'train');
  ok(await t.eval(() => typeof ExUI.pick === 'function' && typeof ExUI.open === 'function' && typeof ExUI.editCustom === 'function' && ExUI.pick.length <= 1), 'ExUI interface');
  await t.eval(() => { window.__pick = null; ExUI.pick({title: 'Swap exercise', exclude: ['bench_bb'], m: 'chest'}).then(r => { window.__pick = r; }); }); await wait(t, 600);
  const pk = await t.eval(() => { const s = document.querySelector('.tr-pick.show'); return {title: s.querySelector('.sheet-hd h3').textContent, footer: !!s.querySelector('.sheet-ft') && s.querySelector('.sheet-ft').offsetHeight > 0, chest: s.querySelector('[data-act="tr:pkM"][data-v="chest"]').classList.contains('on'),
    all: [...s.querySelectorAll('.tr-pk-row')].every(x => Ex.get(x.dataset.id).m === 'chest'), off: s.querySelector('.tr-pk-row[data-id="bench_bb"]').disabled, home: !!s.querySelector('[data-act="tr:pkHome"]')}; });
  ok(pk.title === 'Swap exercise' && !pk.footer && pk.chest && pk.all && pk.off && pk.home, 'single picker ' + JSON.stringify(pk));
  clean(await audit(t, 'picker single'));
  await t.page.click('.tr-pick [data-act="tr:pkHome"]'); await wait(t, 300);
  ok(await t.eval(() => { const ids = [...document.querySelectorAll('.tr-pick .tr-pk-row')].map(x => x.dataset.id); return ids.length > 0 && ids.every(id => Ex.get(id).m === 'chest' && Kit.canDo(id, 'home')); }), 'picker: works at home + muscle');
  await t.page.click('.tr-pick .tr-pk-row[data-id="pushup"]'); await wait(t, 500);
  ok(JSON.stringify(await t.eval(() => window.__pick)) === '["pushup"]' && await sheetTitle(t) === null, 'single pick resolves with one id and closes');
  await t.eval(() => { window.__pick = null; ExUI.pick({multi: true}).then(r => { window.__pick = r; }); }); await wait(t, 600);
  ok(await t.eval(() => [...document.querySelectorAll('.tr-pick .tr-lhd')].map(x => x.textContent).join()) === 'Recent,All exercises' && await sheetTitle(t) === 'Add exercises', 'multi picker groups');
  await t.page.fill('.tr-pick .tr-pk-q', 'curl'); await wait(t, 300);
  const two = await t.eval(() => { const rows = [...document.querySelectorAll('.tr-pick .tr-pk-row')]; rows[2].click(); rows[0].click(); rows[1].click(); rows[1].click(); return [rows[2].dataset.id, rows[0].dataset.id]; });
  await wait(t, 150);
  ok(await t.eval(() => [...document.querySelectorAll('.tr-pick .tr-pk-row.on .tr-check b')].map(x => x.textContent).sort().join()) === '1,2', 'multi: numbered checks');
  clean(await audit(t, 'picker multi'));
  await t.page.click('.tr-pick [data-act="tr:pkDone"]'); await wait(t, 500);
  ok(JSON.stringify(await t.eval(() => window.__pick)) === JSON.stringify(two), 'multi pick resolves in tap order ' + JSON.stringify(two));
  await t.eval(() => { window.__pick = null; ExUI.pick({multi: true}).then(r => { window.__pick = r; }); }); await wait(t, 600);
  await closeAll(t);
  ok(JSON.stringify(await t.eval(() => window.__pick)) === '[]', 'closing the picker resolves with []');
  ok(await t.eval(() => { window.__ec = 'x'; ExUI.editCustom('bench_bb').then(r => { window.__ec = r; }); return new Promise(r => setTimeout(() => r(window.__ec), 50)); }) === null, 'editCustom on a built-in exercise resolves null');

  /* ---------- 8. a workout in progress ---------- */
  await t.eval(() => { const tp = Tpl.get('tpl_tuesday'); S.active = {id: 'a1', tplId: tp.id, name: tp.name, start: Date.now() - 600000, date: D.today(), notes: '', touched: Date.now(), restEnd: null, restTotal: 0,
    ex: tp.ex.map((r, i) => ({key: 'k' + i, exId: r.exId, note: '', rest: 90, lo: r.lo, hi: r.hi, link: false, sets: [{id: 's' + i, w: 40, r: 8, k: 'n', done: i === 0}]}))}; });
  await go(t, 'train');
  const act = await t.eval(() => ({row: !!document.querySelector('.tr-rr[data-id="tpl_tuesday"] .tr-play.on[data-act="app:resume"]'), tag: !!document.querySelector('.tr-rr[data-id="tpl_tuesday"] .tag.accent'), others: document.querySelectorAll('.tr-rr [data-act="tr:start"]').length, bar: !!document.querySelector('.resume-bar')}));
  ok(act.row && act.tag && act.others >= 5 && act.bar, 'hub with a workout in progress ' + JSON.stringify(act));
  ok(await t.eval(() => document.querySelector('.tr-nx .tr-eyebrow').textContent === 'In progress' && document.querySelector('.tr-nx .tr-clamp').textContent === 'Back + Biceps' && !!document.querySelector('.tr-nx [data-act="app:resume"]') && !document.querySelector('.tr-nx [data-act="tr:start"]')), 'week card shows the workout in progress, not a second Start');
  clean(await audit(t, 'hub active'));
  await go(t, 'routine', {id: 'tpl_tuesday'});
  ok(await t.eval(() => document.querySelector('.tr-hero .btn.primary').dataset.act === 'app:resume'), 'routine screen offers Resume');
  await t.eval(() => { S.active = null; });

  /* ---------- 9. storage: the preview never writes the live keys ---------- */
  await t.eval(() => Store.flush && Store.flush()); await wait(t, 300);
  const ks = await keys(t);
  ok(ks.every(k => k === 'gymlog.v2' || k.startsWith('gymlog.next')), 'only preview keys written ' + JSON.stringify(ks));
  ok(await t.eval(() => localStorage.getItem('gymlog.v2')) === live0, 'the live data is untouched');
  ok(!t.errors.length, 'demo: console errors ' + JSON.stringify(t.errors).slice(0, 600));
  await t.close();
}

/* ---------- 10. fresh install ---------- */
{
  const t = await open({seed: 'fresh', file: FILE, tz: TZ, now: NOW});
  await stub(t);
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); });
  await go(t, 'train');
  const f = await t.eval(() => { const v = document.getElementById('view'); return {none: (v.querySelector('.tr-none h3') || {}).textContent, week: !!v.querySelector('.tr-week'), rows: v.querySelectorAll('.tr-rr').length, alt: v.querySelectorAll('.tr-alt .link-btn').length, sub: (v.querySelector('.lt-sub') || {}).textContent || '', links: [...v.querySelectorAll('.tr-links .lr-title')].map(x => x.textContent)}; });
  ok(f.none === 'No routines yet' && !f.week && f.rows === 0 && f.alt === 2 && f.sub === '' && f.links.join() === 'Exercise library', 'fresh hub ' + JSON.stringify(f));
  clean(await audit(t, 'hub fresh'));
  await tap(t, '[data-act="tr:past"]'); await wait(t, 300); await t.page.click('.dialog.show [data-dv="ok"]'); await wait(t, 400);
  let s = await starts(t); ok(s.length === 1 && s[0].date === '2026-12-22' && !s[0].tplId, 'fresh: log a past workout starts empty on that day ' + JSON.stringify(s));
  for(const name of ['plan', 'programs', 'library']){ await go(t, name); clean(await audit(t, 'fresh ' + name)); }
  await go(t, 'plan');
  ok(await t.eval(() => /No routines yet/.test(document.getElementById('view').textContent)), 'fresh plan: empty state');
  await go(t, 'library');
  ok(await t.eval(() => document.querySelector('.tr-lhd').textContent) === 'All exercises', 'fresh library lists everything');
  /* first routine from a program */
  await go(t, 'train'); await tap(t, '.tr-none [data-to="programs"]');
  await tap(t, '.tr-pg'); await tap(t, '.tr-hero [data-act="tr:addProg"]'); await choose(t, 'Make it my plan');
  const g = await t.eval(() => ({route: Router.cur().name, rows: document.querySelectorAll('.tr-rr').length, week: !!document.querySelector('.tr-week'), eyebrow: (document.querySelector('.tr-nx .tr-eyebrow') || {}).textContent, subs: [...document.querySelectorAll('.tr-rr .lr-sub')].map(x => x.textContent)}));
  ok(g.route === 'train' && g.rows >= 2 && g.week && /First on your plan|Next in rotation/.test(g.eyebrow), 'fresh: a program fills the hub ' + JSON.stringify(g));
  ok(g.subs.every(x => /^\d+ exercises · ~\d+ min$/.test(x)), 'never-done routines have no "last" text ' + JSON.stringify(g.subs.slice(0, 2)));
  clean(await audit(t, 'hub after first program'));
  /* an empty routine */
  await t.eval(() => Tpl.create('Empty one', []));
  await go(t, 'train');
  ok(await t.eval(() => { const r = [...document.querySelectorAll('.tr-rr')].find(x => /Empty one/.test(x.textContent)); return /No exercises yet/.test(r.textContent) && !!r.querySelector('[data-act="tr:edit"]') && !r.querySelector('[data-act="tr:start"]'); }), 'empty routine row offers to add exercises');
  const ks = await keys(t);
  ok(ks.every(k => k.startsWith('gymlog.next')), 'fresh: only preview keys ' + JSON.stringify(ks));
  ok(!t.errors.length, 'fresh: console errors ' + JSON.stringify(t.errors).slice(0, 600));
  await t.close();
}

/* ---------- 11. 360 px, every route, day and night; legacy data ---------- */
for(const [seed, width, height] of [['demo', 360, 740], ['legacy', 390, 844]]){
  const t = await open({seed, file: FILE, tz: TZ, now: NOW, width, height});
  await stub(t);
  const ids = await t.eval(() => { const long = Tpl.create('A very long routine name that someone imported from another app once', [{exId: 'ohp_tricep_db_none', sets: 3, lo: 8, hi: 12}, {exId: 'bench_bb', sets: 3, lo: 8, hi: 12, note: 'A long note about how to set up the bench and where the safeties go'}], {place: 'home'}); return {long: long.id, first: (S.templates[0] || {}).id}; });
  for(const ph of ['day', 'night']){
    await t.eval((ph) => { S.settings.theme = ph; Theme.apply({force: true}); }, ph);
    for(const [name, p] of [['train'], ['routine', {id: ids.first}], ['routine', {id: ids.long}], ['routine-edit', {id: ids.long}], ['plan'], ['programs'], ['program', {id: 'ppl'}], ['library']]){
      await go(t, name, p); clean(await audit(t, seed + ' ' + width + ' ' + ph + ' ' + name));
    }
  }
  ok(await t.eval((id) => { Router.go('routine', {id}); return /This exercise was removed/.test(document.getElementById('view').textContent); }, ids.long), seed + ': a removed exercise is explained');
  ok(!t.errors.length, seed + ' ' + width + ': console errors ' + JSON.stringify(t.errors).slice(0, 600));
  await t.close();
}

console.log(checks + ' checks, ' + fails.length + ' failed' + (fails.length ? ':\n' + fails.join('\n') : ''));
process.exit(fails.length ? 1 : 0);
