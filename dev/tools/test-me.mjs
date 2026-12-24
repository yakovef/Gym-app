// Me page (package W4): the one page, old routes, settings, home kit, goals, animals, tools.
// Usage: node tools/test-me.mjs [--file dist/me.html]
// Data (export, import, snapshots, reset, preview copy) is in test-me-data.mjs; setup in test-me-onboarding.mjs.
import { open } from './harness.mjs';
const args = process.argv.slice(2);
const fi = args.indexOf('--file'); const FILE = fi >= 0 ? args[fi + 1] : 'dist/me.html';
const base = { file: FILE, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00' };
let fail = 0, n = 0;
const ok = (name, cond, info) => { n++; if (!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined && info !== '' ? '  ' + info : '')); };
const wait = (t, ms) => t.page.waitForTimeout(ms || 350);
const BAD = /\bNaN\b|undefined|Infinity|\bnull\b|\[object/;
const pageState = (t) => t.eval(() => ({
  route: Router.cur().name, hdr: (document.querySelector('#view .hdr') || {}).textContent || '',
  secs: [...document.querySelectorAll('#view .pf-sec')].map(s => s.id.replace('pf-sec-', '')),
  text: document.getElementById('view').innerText,
  overflow: document.documentElement.scrollWidth - window.innerWidth,
  small: [...document.querySelectorAll('#view button, #view .switch')].filter(b => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b, '::before'); const ex = cs.content !== 'none' && cs.position === 'absolute' ? Math.max(0, -parseFloat(cs.top) || 0) : 0; return r.width > 0 && (r.height + 2 * ex < 43.5 || r.width < 43.5); }).map(b => (b.dataset.act || b.className) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)),
}));
const SECS = 'top,goals,kit,settings,data,tools,about';

// ---------------------------------------------------------------- 1. the page in four phases, demo and fresh
for (const seed of ['demo', 'fresh']) {
  for (const [ph, w] of [['day', 390], ['golden', 390], ['twilight', 390], ['night', 360]]) {
    const t = await open({ ...base, seed, width: w, height: w === 360 ? 740 : 844 });
    await t.eval((p) => { S.profile.onboarded = true; S.settings.theme = p; Theme.apply({ force: true }); Store.commit(); Router.tab('home'); Router.go('profile'); }, ph);
    await wait(t);
    const a = await pageState(t);
    const phase = await t.eval(() => document.documentElement.dataset.phase);
    ok(`${seed} ${ph} ${w}px: one page with every section`, a.route === 'profile' && a.secs.join() === SECS && phase === ph, a.secs.join());
    ok(`${seed} ${ph} ${w}px: no bad text, no sideways scroll`, !BAD.test(a.text) && a.overflow <= 0, (a.text.match(BAD) || [''])[0] + ' overflow ' + a.overflow);
    ok(`${seed} ${ph} ${w}px: every touch target is at least 44px`, a.small.length === 0, a.small.slice(0, 6).join(' | '));
    ok(`${seed} ${ph} ${w}px: no console errors`, t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
    if (seed === 'demo' && ph === 'day') {
      ok('top: name, since, level and what is left', /Alex/.test(a.text) && /Training since September 2026/.test(a.text) && /Your oak/i.test(a.text) && /\d+ workouts? to [a-z ]+/.test(a.text), (a.text.match(/\d+ workouts? to [a-z ]+/) || [''])[0]);
      const lv = await t.eval(() => { const l = Grove.level(); return { name: l.name, toNext: l.toNext, next: l.next && l.next.name, shown: document.querySelector('.pf-lv-name').textContent, ft: document.querySelector('.pf-lv-ft').textContent }; });
      ok('level card matches Grove.level()', lv.shown === lv.name && lv.ft.includes(lv.toNext + ' workouts to ' + lv.next.toLowerCase()), JSON.stringify(lv));
      ok('preview panel is shown in the preview build', /This is a preview\. It works on a copy of your log from Dec 23, 2026 \(63\sworkouts\)\./.test(a.text));
      ok('about: version, offline, credits', /Version \d/.test(a.text) && /Works offline\. Your data stays on this phone/.test(a.text) && /National Park\. SIL Open Font License 1\.1, The National Park Project Authors/.test(a.text) && /react-native-body-highlighter/.test(a.text) && /NOAA/.test(a.text) && /Meeus/.test(a.text));
    }
    if (seed === 'fresh' && ph === 'day') {
      ok('fresh: seed, nothing earned, robin first', /Seed/.test(a.text) && /0 of 10/.test(a.text) && /Finish your first workout/.test(a.text) && /Here since December 2026/.test(a.text));
    }
    await t.close();
  }
}

// ---------------------------------------------------------------- 2. old routes open the same page at their section
{
  const t = await open({ ...base, seed: 'demo' });
  for (const [name, sec] of [['achievements', 'animals'], ['goals', 'goals'], ['settings', 'settings'], ['data', 'data'], ['tools', 'tools'], ['about', 'about']]) {
    await t.eval((name) => { Router.tab('home'); Router.go(name); }, name);
    await wait(t, 500);
    const a = await t.eval((sec) => { const el = document.getElementById('pf-sec-' + sec); const r = el.getBoundingClientRect(); return { route: Router.cur().name, hdr: document.querySelector('#view .hdr').textContent.trim(), n: document.querySelectorAll('#view .pf-sec').length, top: Math.round(r.top), y: Math.round(scrollY), atEnd: Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2, tab: (document.querySelector('.tabbar .on, .tab.on, [data-tab].on') || {}).textContent || '' }; }, sec);
    ok(`route "${name}" opens Me at ${sec}`, a.route === name && a.hdr === 'Me' && a.n === 7 && a.y > 0 && ((a.top >= 40 && a.top <= 130) || a.atEnd), JSON.stringify(a));
  }
  // params {sec} on the page itself, and scroll is kept on refresh
  await t.eval(() => { Router.tab('home'); Router.go('profile', { sec: 'kit' }); }); await wait(t, 500);
  const k = await t.eval(() => Math.round(document.getElementById('pf-sec-kit').getBoundingClientRect().top));
  ok('profile with {sec:"kit"} opens at the home kit', k >= 40 && k <= 130, 'top ' + k);
  await t.eval(() => window.scrollTo(0, 300)); await t.eval(() => Router.refresh()); await wait(t, 300);
  ok('a refresh keeps the scroll (no second jump to the section)', await t.eval(() => Math.round(scrollY)) === 300);
  await t.eval(() => { Router.tab('home'); Router.go('profile'); }); await wait(t, 400);
  ok('plain profile opens at the top', await t.eval(() => scrollY) === 0);
  ok('old routes: no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 3. every setting changes what it should and survives a reload
{
  const t = await open({ ...base, seed: 'demo' });
  await t.eval(() => { Router.go('profile'); }); await wait(t);
  const click = async (sel) => { await t.page.click(sel); await wait(t, 120); };
  const dialogOk = async (v) => { await wait(t, 520); if (v != null) await t.page.fill('#dlg-input', v); await t.page.click('.dialog [data-dv="ok"], .dialog [data-dv="1"]'); await wait(t, 450); };
  const choose = async (label) => { await wait(t, 520); await t.page.click(`.choice:has(.c-title:text-is("${label}"))`); await wait(t, 520); };
  const before = await t.eval(() => JSON.parse(JSON.stringify({ s: S.settings, p: S.profile })));
  await t.eval(() => { const el = document.getElementById('pf-sec-settings'); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 70); });

  // light
  await click('[data-act="pf:look"][data-v="system"]');
  ok('light: my phone', await t.eval(() => S.settings.theme) === 'system' && await t.eval(() => !document.querySelector('.pf-phases')));
  await click('[data-act="pf:look"][data-v="fixed"]');
  const fx = await t.eval(() => ({ th: S.settings.theme, ph: Theme.phase, chips: document.querySelectorAll('.pf-phase').length, on: (document.querySelector('.pf-phase.on') || {}).dataset }));
  ok('light: fixed starts from what is on screen and shows four chips', fx.th === fx.ph && fx.chips === 4 && fx.on && fx.on.v === fx.th, JSON.stringify(fx));
  await click('[data-act="pf:theme"][data-v="twilight"]');
  ok('light: twilight chip changes the look', await t.eval(() => S.settings.theme === 'twilight' && document.documentElement.dataset.phase === 'twilight'));
  await click('[data-act="pf:look"][data-v="sun"]');
  ok('light: follow the sun (noon = day)', await t.eval(() => S.settings.theme === 'sun' && document.documentElement.dataset.phase === 'day'));
  await click('[data-act="pf:theme"]:not(.on), [data-act="pf:look"][data-v="fixed"]'); await click('[data-act="pf:theme"][data-v="night"]');
  ok('light: fixed night', await t.eval(() => S.settings.theme === 'night' && document.documentElement.dataset.phase === 'night' && document.documentElement.dataset.theme === 'dark'));
  // season
  const acc0 = await t.eval(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  await click('[data-act="pf:accent"][data-v="autumn"]');
  const acc1 = await t.eval(() => ({ a: S.settings.accent, c: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), on: document.querySelector('.pf-season.on').dataset.v }));
  ok('season: autumn changes the accent colour', acc1.a === 'autumn' && acc1.on === 'autumn' && acc1.c !== acc0, acc0 + ' -> ' + acc1.c);
  // units and week
  await click('[data-act="pf:units"][data-v="lb"]'); await wait(t, 300);
  const un = await t.eval(() => ({ u: S.settings.units, bar: S.settings.barKg, txt: document.getElementById('pf-sec-settings').innerText, kit: document.getElementById('pf-kit-label').textContent, bw: document.getElementById('pf-sec-goals').innerText }));
  ok('units: lb everywhere on the page, bar becomes 45 lb', un.u === 'lb' && /45 lb/.test(un.txt) && /lb/.test(un.kit) && /lb/.test(un.bw) && Math.abs(un.bar - 45 * 0.45359237) < 0.01, un.kit);
  await click('[data-act="pf:week"][data-v="1"]');
  ok('week starts on Monday', await t.eval(() => S.settings.weekStart) === 1);
  // rest timer
  await click('[data-act="pf:rest"]'); await choose('2:00');
  ok('default rest 2:00', await t.eval(() => S.settings.restSec === 120 && /2:00/.test(document.querySelector('[data-act="pf:rest"]').innerText)));
  const sws = await t.eval(() => [...document.querySelectorAll('#pf-sec-settings [data-act="pf:set"], #pf-sec-settings [data-change="pf:set"], #pf-sec-settings input[type=checkbox]')].map(i => i.dataset.k || (i.closest('[data-k]') || {}).dataset.k));
  for (const key of ['autoRest', 'sound', 'vibrate', 'keepAwake', 'showRPE', 'bonusCounts']) {
    const has = await t.eval((k) => !!document.querySelector(`#pf-sec-settings [data-k="${k}"]`), key);
    if (!has) { ok(`switch ${key}: not offered on this device (unsupported)`, key === 'vibrate' || key === 'keepAwake', sws.join()); continue; }
    const was = await t.eval((k) => S.settings[k], key);
    await t.eval((k) => { const el = document.querySelector(`#pf-sec-settings [data-k="${k}"]`); (el.closest('label') || el).click(); }, key);
    await wait(t, 150);
    ok(`switch ${key} flips`, await t.eval((k) => S.settings[k], key) === !was);
  }
  await click('[data-act="pf:prog"][data-v="all"]');
  ok('progression: all sets', await t.eval(() => S.settings.progression === 'all' && /every working set/.test(document.getElementById('pf-sec-settings').innerText)));
  // bar and plates (now in lb)
  await click('[data-act="pf:bar"]'); await choose('35 lb');
  ok('bar weight 35 lb', await t.eval(() => Math.abs(S.settings.barKg - 35 * 0.45359237) < 0.01));
  await click('[data-act="pf:plate"][data-v="35"]');
  const pl = await t.eval(() => ({ has: S.settings.platesLb.includes(35), on: document.querySelector('[data-act="pf:plate"][data-v="35"]').classList.contains('on') }));
  ok('plates: 35 lb toggles', pl.has === pl.on, JSON.stringify(pl));
  const jump = await t.eval(async () => { const out = []; for (const sel of ['[data-act="pf:accent"][data-v="spring"]', '[data-act="pf:prog"][data-v="top"]', '[data-act="pf:week"][data-v="0"]', '[data-act="pf:week"][data-v="1"]', '[data-act="pf:prog"][data-v="all"]', '[data-act="pf:accent"][data-v="autumn"]']) { const y = scrollY; document.querySelector(sel).click(); await new Promise(r => setTimeout(r, 120)); out.push(scrollY - y); } return out; });
  ok('settings change in place: the page does not move', jump.every(d => d === 0), jump.join());
  // weekly target and name
  await t.eval(() => window.scrollTo(0, 0));
  await click('[data-act="pf:target"][data-d="1"]');
  ok('weekly target 4 -> 5', await t.eval(() => S.profile.weeklyTarget === 5 && document.getElementById('pf-target-v').textContent === '5'));
  await click('[data-act="pf:editName"]'); await dialogOk('Dana <b>');
  ok('name is saved and escaped', await t.eval(() => S.profile.name === 'Dana <b>' && document.querySelector('.pf-name').textContent.trim() === 'Dana <b>' && !document.querySelector('.pf-name b')));
  const want = await t.eval(() => { Store.flush(true); return JSON.parse(JSON.stringify({ s: S.settings, p: S.profile })); });
  await t.page.reload();
  /* wait for the app itself, not for a fixed time: under a loaded machine 500 ms was sometimes too short */
  await t.page.waitForFunction(() => { try { return !!(S && S.settings && document.body.dataset.route); } catch (e) { return false; } }, null, { timeout: 20000 });
  await wait(t, 300);
  const got = await t.eval(() => JSON.parse(JSON.stringify({ s: S.settings, p: S.profile })));
  const keys = ['theme', 'accent', 'units', 'weekStart', 'restSec', 'autoRest', 'sound', 'vibrate', 'keepAwake', 'showRPE', 'bonusCounts', 'progression', 'barKg', 'platesLb'];
  const lost = keys.filter(k => JSON.stringify(got.s[k]) !== JSON.stringify(want.s[k]));
  const same = keys.filter(k => JSON.stringify(before.s[k]) === JSON.stringify(want.s[k]));
  ok('every setting survives a reload', lost.length === 0 && got.p.name === 'Dana <b>' && got.p.weeklyTarget === 5, 'lost: ' + lost.join());
  ok('every setting was really changed by the test', same.filter(k => !['vibrate', 'keepAwake'].includes(k)).length === 0, 'unchanged: ' + same.join());
  ok('after reload the look is still fixed night with autumn', await t.eval(() => document.documentElement.dataset.phase === 'night' && S.settings.accent === 'autumn'));
  ok('settings: no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 4. home kit
{
  const t = await open({ ...base, seed: 'demo' });
  await t.eval(() => { Router.go('profile', { sec: 'kit' }); }); await wait(t, 500);
  const kit = () => t.eval(() => JSON.parse(JSON.stringify(S.profile.homeKit)));
  const label = () => t.eval(() => document.getElementById('pf-kit-label').textContent);
  const prompt = async (v) => { await wait(t, 520); await t.page.fill('#dlg-input', v); await t.page.click('.dialog [data-dv="ok"]'); await wait(t, 450); };
  ok('kit starts as pull-up bar and dumbbells 8, 12, 16', (await kit()).db.join() === '8,12,16' && /8, 12, 16 kg/.test(await label()), await label());
  await t.page.click('[data-act="pf:kitAdd"][data-k="db"]'); await prompt('20');
  ok('add a 20 kg dumbbell', (await kit()).db.join() === '8,12,16,20' && /20 kg/.test(await label()) && await t.eval(() => !!document.querySelector('[data-act="pf:kitDel"][data-k="db"][data-w="20"]')), await label());
  await t.page.click('[data-act="pf:kitAdd"][data-k="db"]'); await prompt('20');
  ok('the same weight is not added twice', (await kit()).db.join() === '8,12,16,20');
  await t.page.click('[data-act="pf:kitAdd"][data-k="db"]'); await prompt('abc');
  ok('a non-number is refused', (await kit()).db.join() === '8,12,16,20');
  await t.page.click('[data-act="pf:kitDel"][data-k="db"][data-w="12"]'); await wait(t, 200);
  ok('remove the 12 kg dumbbell', (await kit()).db.join() === '8,16,20' && !/12/.test(await label()), await label());
  await t.page.click('.toast .t-act'); await wait(t, 300);
  ok('undo brings it back', (await kit()).db.join() === '8,12,16,20');
  await t.page.click('[data-act="pf:kitDel"][data-k="db"][data-w="8"]'); await wait(t, 200);
  await t.page.click('[data-act="pf:kitAdd"][data-k="kb"]'); await prompt('12');
  ok('add a kettlebell', (await kit()).kb.join() === '12' && /kettlebell/i.test(await label()), await label());
  for (const k of ['bench', 'bands', 'pullup']) await t.eval((k) => { const el = document.querySelector(`#pf-kit [data-k="${k}"]`); (el.closest('label') || el).click(); }, k);
  await wait(t, 200);
  const k1 = await kit();
  ok('bench and bands on, pull-up bar off', k1.bench === true && k1.bands === true && k1.pullup === false, await label());
  ok('label is Kit.label()', await label() === await t.eval(() => Kit.label()));
  await t.eval(() => Store.flush(true)); await t.page.reload(); await wait(t, 500);
  const k2 = await kit();
  ok('home kit survives a reload', k2.pullup === false && k2.bench === true && k2.bands === true && k2.kb.join() === '12' && k2.db.join() === '12,16,20', JSON.stringify(k2));
  ok('home kit: no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 5. goals
{
  const t = await open({ ...base, seed: 'demo' });
  await t.eval(() => { Router.go('goals'); }); await wait(t, 500);
  const goals = () => t.eval(() => JSON.parse(JSON.stringify(S.goals)));
  const g0 = await goals();
  await t.page.click('[data-act="pf:bwOpen"]'); await wait(t, 450);
  await t.page.fill('#pf-bw', '77.5'); await t.page.click('[data-act="pf:bwSave"]'); await wait(t, 400);
  const bw = (await goals()).filter(g => g.type === 'bw' && !g.doneAt);
  ok('bodyweight goal is saved from the sheet', bw.length === 1 && bw[0].target === 77.5 && /77\.5 kg/.test(await t.eval(() => document.getElementById('pf-sec-goals').innerText)));
  await t.page.click('[data-act="pf:bwOpen"]'); await wait(t, 450);
  await t.page.fill('#pf-bw', '5'); await t.page.click('[data-act="pf:bwSave"]'); await wait(t, 300);
  ok('an impossible bodyweight is refused', (await goals()).filter(g => g.type === 'bw' && !g.doneAt)[0].target === 77.5);
  await t.page.click('[data-act="pf:bwClear"]'); await wait(t, 400);
  ok('remove the bodyweight goal', (await goals()).filter(g => g.type === 'bw').length === g0.filter(g => g.type === 'bw').length - 1);
  await t.page.click('.toast .t-act'); await wait(t, 300);
  ok('undo restores it', (await goals()).filter(g => g.type === 'bw').length === g0.filter(g => g.type === 'bw').length);
  // lift goal (the exercise picker belongs to another module: stand in for it)
  await t.eval(() => { ExUI.pick = async () => ['squat_bb']; });
  await t.page.click('[data-act="pf:liftAdd"]'); await wait(t, 450);
  await t.page.fill('#dlg-input', '400'); await t.page.click('.dialog [data-dv="ok"]'); await wait(t, 400);
  const lift = (await goals()).find(g => g.type === 'lift' && g.exId === 'squat_bb' && !g.doneAt);
  ok('add a lift goal', !!lift && lift.target === 400 && /400 kg/.test(await t.eval(() => document.getElementById('pf-sec-goals').innerText)));
  await t.eval((id) => document.querySelector(`[data-act="pf:liftDel"][data-id="${id}"]`).click(), lift.id); await wait(t, 300);
  ok('remove a lift goal, with undo offered', !(await goals()).some(g => g.id === lift.id) && await t.eval(() => !!document.querySelector('.toast .t-act')));
  await t.page.click('[data-act="pf:target"][data-d="-1"]'); await wait(t, 150);
  ok('weekly target 4 -> 3 from the goals list', await t.eval(() => S.profile.weeklyTarget) === 3);
  ok('goals: no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 6. animals: none, some, all; what Ach.check announces
{
  // none
  let t = await open({ ...base, seed: 'fresh' });
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); Router.tab('home'); Router.go('profile'); }); await wait(t);
  let a = await t.eval(() => ({ on: document.querySelectorAll('.pf-an.on').length, all: document.querySelectorAll('.pf-an').length, count: document.querySelector('.pf-an-count').textContent, icons: [...document.querySelectorAll('.pf-an i')].every(i => i.querySelector('svg')), defs: Ach.defs.map(d => d.id).join(), shape: Ach.defs.every(d => d.id && d.title && d.desc && d.icon), list: Ach.list().length }));
  ok('none earned: ten quiet outlines', a.on === 0 && a.all === 10 && a.count === '0 of 10' && a.icons, JSON.stringify(a));
  ok('Ach.defs are the ten animal badges', a.defs === 'first_workout,workouts_10,perfect_week,streak_4,prs_25,home_5,workouts_50,workouts_100,streak_12,workouts_250' && a.shape && a.list === 10, a.defs);
  // the first workout announces the robin, once
  const mk = `(d, i, extra) => Object.assign({ id: 's_t' + i, date: d, start: D.parse(d).getTime() + 18 * 3600e3, end: D.parse(d).getTime() + 19 * 3600e3, name: 'Test', ex: [{ exId: 'squat_bb', sets: [{ w: 60 + i, r: 5, k: 'n', done: true }] }] }, extra || {})`;
  let r = await t.eval((mk) => { const make = eval(mk); S.sessions.push(make('2026-12-23', 0)); Store.commit(); const a = Ach.check(); const b = Ach.check(); return { a, b, got: Object.keys(S.achievements) }; }, mk);
  ok('first workout: "A robin moved in", announced once', r.a.length === 1 && r.a[0].id === 'first_workout' && r.a[0].title === 'A robin moved in' && !!r.a[0].desc && !!r.a[0].icon && r.b.length === 0 && r.got.join() === 'first_workout', JSON.stringify(r.a));
  await wait(t, 700);
  a = await t.eval(() => ({ on: [...document.querySelectorAll('.pf-an.on')].map(b => b.dataset.id).join(), note: document.getElementById('pf-an-note').innerText }));
  ok('some earned: the robin is lit after the page refreshes itself', a.on === 'robin', a.on);
  await t.page.click('.pf-an[data-id="robin"]'); await wait(t, 150);
  a = await t.eval(() => document.getElementById('pf-an-note').innerText);
  ok('tap an earned animal: its name and the day it moved in', /Robin/.test(a) && /Moved in Dec 23, 2026/.test(a), a.replace(/\n/g, ' / '));
  await t.page.click('.pf-an[data-id="eagle"]'); await wait(t, 150);
  a = await t.eval(() => document.getElementById('pf-an-note').innerText);
  ok('tap a missing animal: what earns it and how far along', /Eagle/.test(a) && /250/.test(a) && /1 of 250 workouts/.test(a), a.replace(/\n/g, ' / '));
  // history that was never checked: only the animal earned by the last workout is announced
  r = await t.eval((mk) => {
    const make = eval(mk);
    S.achievements = {}; S.sessions = []; S.profile.weeklyTarget = 3;
    for (let i = 0; i < 9; i++) S.sessions.push(make(D.add('2026-12-22', -7 * (9 - i)), i));     // one a week: no week on target
    S.sessions.push(make('2026-12-23', 9)); Store.commit();
    const out = Ach.check();
    return { out: out.map(x => x.id + ':' + x.title), got: Object.keys(S.achievements).sort().join(), robinAt: S.achievements.first_workout, now: Date.now() };
  }, mk);
  ok('tenth workout on an unchecked log: only the squirrel is announced, the robin is marked quietly with its old date', r.out.join() === 'workouts_10:A squirrel moved in' && r.got === 'first_workout,workouts_10' && r.robinAt < r.now - 50 * 864e5, JSON.stringify(r));
  r = await t.eval((mk) => {
    const make = eval(mk);
    const light = (d, id, extra) => { const s = make(d, 0, extra); s.id = id; return s; };          // no new records
    for (let i = 0; i < 4; i++) S.sessions.push(light('2026-12-2' + (i < 2 ? 1 : 2), 's_h' + i, { place: 'home' }));
    Store.commit(); const quiet = Ach.check().map(x => x.id);          // the week reached its target two workouts ago, unchecked: marked, not announced
    S.sessions.push(light('2026-12-23', 's_h9', { bonus: true })); Store.commit();
    return { quiet, out: Ach.check().map(x => x.id + ':' + x.title), got: Object.keys(S.achievements).sort().join() };
  }, mk);
  ok('fifth home or rest-day session: "A hedgehog moved in"', r.out.join() === 'home_5:A hedgehog moved in' && /home_5/.test(r.got), JSON.stringify(r));
  ok('a target the log reached before the last workout is marked without being announced', r.quiet.length === 0 && /perfect_week/.test(r.got), r.got);
  r = await t.eval((mk) => {
    const make = eval(mk);
    S.achievements = {}; S.sessions = []; S.profile.weeklyTarget = 2;
    S.sessions.push(make('2026-12-21', 1)); Store.commit(); const a = Ach.check().map(x => x.id);
    S.sessions.push(make('2026-12-23', 2)); Store.commit(); const b = Ach.check().map(x => x.id + ':' + x.title);
    return { a, b };
  }, mk);
  ok('the workout that completes the week: "A hare moved in"', r.a.join() === 'first_workout' && r.b.join() === 'perfect_week:A hare moved in', JSON.stringify(r));
  ok('animals (fresh): no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();

  // some: the demo log, first run after the copy. Nothing is announced, old ids stay.
  t = await open({ ...base, seed: 'demo' });
  await wait(t, 300);
  a = await t.eval(() => ({ ach: S.achievements, toasts: document.querySelectorAll('.toast').length, cele: !!document.querySelector('.celebrate'), st: Calc.streak(), n: Calc.sessions().filter(s => Calc.counts(s)).length, home: S.sessions.filter(s => s.place === 'home' || s.bonus).length, pr: Calc.prMap().feed.length }));
  const expect = { first_workout: a.n >= 1, workouts_10: a.n >= 10, workouts_50: a.n >= 50, workouts_100: a.n >= 100, workouts_250: a.n >= 250, streak_4: a.st.best >= 4, streak_12: a.st.best >= 12, prs_25: a.pr >= 25, home_5: a.home >= 5 };
  const wrong = Object.keys(expect).filter(k => !!a.ach[k] !== expect[k]);
  ok('demo log: the animals it already earned are marked at boot, by the stated rules', wrong.length === 0, 'counted ' + a.n + ', best streak ' + a.st.best + ', records ' + a.pr + ', home ' + a.home + (wrong.length ? ' wrong: ' + wrong.join() : ''));
  ok('demo log: no toast, no celebration', a.toasts === 0 && !a.cele);
  ok('old achievement ids are left alone', ['workouts_25', 'first_pr', 'prs_100', 'volume_10t', 'volume_100t'].every(k => typeof a.ach[k] === 'number'), Object.keys(a.ach).join());
  ok('Ach.check() right after boot announces nothing', (await t.eval(() => Ach.check())).length === 0);
  await t.eval(() => Router.go('achievements')); await wait(t, 500);
  a = await t.eval(() => ({ on: [...document.querySelectorAll('.pf-an.on')].map(b => b.dataset.id).sort().join(), earned: Grove.animals().filter(x => x.unlocked).map(x => x.id).sort().join(), count: document.querySelector('.pf-an-count').textContent, note: document.getElementById('pf-an-note').innerText }));
  ok('some earned: lit animals match Grove.animals()', a.on === a.earned && a.on.length > 0 && a.count === a.earned.split(',').length + ' of 10', a.on);
  // all
  await t.eval(() => { for (const x of Grove.ANIMALS) if (!S.achievements[x.badge]) S.achievements[x.badge] = Date.now() - 864e5; Store.commit(); Router.refresh(); }); await wait(t, 400);
  a = await t.eval(() => ({ on: document.querySelectorAll('.pf-an.on').length, count: document.querySelector('.pf-an-count').textContent, note: document.getElementById('pf-an-note').innerText, text: document.getElementById('view').innerText }));
  ok('all earned: ten lit, "10 of 10", a note about one of them', a.on === 10 && a.count === '10 of 10' && /Moved in/.test(a.note) && !BAD.test(a.text), a.note.replace(/\n/g, ' / '));
  ok('animals (demo): no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 7. tools (also the interface the workout screen uses)
{
  const t = await open({ ...base, seed: 'demo' });
  await t.eval(() => Router.go('tools')); await wait(t, 500);
  const wu = await t.eval(() => ({ bar: Tools.warmup('squat_bb', 100), db: Tools.warmup('bench_db', 30), light: Tools.warmup('squat_bb', 15), bw: Tools.warmup('pullup', 80), bad: Tools.warmup('nope', NaN) }));
  ok('Tools.warmup(exId, kg) returns ramp sets below the working weight', wu.bar.length >= 3 && wu.bar.every(s => s.k === 'w' && s.w < 100 && s.r > 0) && wu.bar[0].w === 20 && wu.db.length >= 1 && wu.light.length === 0 && wu.bw.length === 0 && Array.isArray(wu.bad) && wu.bad.length === 0, JSON.stringify(wu.bar));
  await t.eval(() => Tools.plates(100)); await wait(t, 450);
  let s = await t.eval(() => ({ side: (document.getElementById('pf-pl-side') || {}).textContent, v: document.getElementById('pf-pl-w').value, plates: document.querySelectorAll('.pf-barbell .pf-plate').length }));
  ok('Tools.plates(100): each side 25 + 15', /Each side: 25 \+ 15 kg/.test(s.side) && s.v === '100' && s.plates === 4, JSON.stringify(s));
  await t.page.fill('#pf-pl-w', '61'); await wait(t, 150);
  s = await t.eval(() => ({ side: document.getElementById('pf-pl-side').textContent, rem: (document.getElementById('pf-pl-rem') || {}).innerText, focus: document.activeElement.id }));
  ok('typing recalculates in place and keeps the field focused; a leftover is explained', /Each side: 20 kg/.test(s.side) && /1 kg cannot be loaded/.test(s.rem) && s.focus === 'pf-pl-w', JSON.stringify(s));
  await t.page.click('[data-act="pf:plStep"][data-d="1"]'); await wait(t, 150);
  ok('the + button steps by the smallest pair of plates (2 x 1.25 kg)', await t.eval(() => document.getElementById('pf-pl-w').value) === '63.5');
  await t.eval(() => Router.overlays().forEach(o => o.close())); await wait(t, 400);
  await t.eval(() => Tools.oneRM(100, 5)); await wait(t, 450);
  s = await t.eval(() => ({ v: document.querySelector('.pf-rm-v').textContent, rows: document.querySelectorAll('.pf-tr').length }));
  ok('Tools.oneRM(100, 5): est. 1RM 116.5 kg with percentages', /116\.5/.test(s.v) && s.rows === 11, JSON.stringify(s));
  await t.page.click('[data-act="pf:rmTab"][data-v="reps"]'); await wait(t, 150);
  ok('1RM: rep targets tab', await t.eval(() => document.querySelectorAll('.pf-tr').length) === 12);
  await t.eval(() => Router.overlays().forEach(o => o.close())); await wait(t, 400);
  await t.page.click('[data-act="pf:toolWarmup"]'); await wait(t, 450);
  await t.page.fill('#pf-wu-w', '100'); await wait(t, 150);
  ok('warm-up calculator lists the ramp and the working set', await t.eval(() => document.querySelectorAll('.pf-wu-row').length) === wu.bar.length + 1);
  await t.eval(() => Router.overlays().forEach(o => o.close())); await wait(t, 400);
  for (const act of ['pf:toolPlates', 'pf:toolRM']) { await t.page.click(`[data-act="${act}"]`); await wait(t, 450); ok(`tools row ${act} opens its sheet`, await t.eval(() => Router.overlays().length) === 1); await t.eval(() => Router.overlays().forEach(o => o.close())); await wait(t, 400); }
  ok('tools: no console errors', t.errors.length === 0, t.errors.slice(0, 2).join(' | '));
  await t.close();
}

console.log(`\n${n - fail} of ${n} checks passed` + (fail ? `, ${fail} FAILED` : ''));
process.exit(fail ? 1 : 0);
