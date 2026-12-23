// First-run setup (three steps) at 360 px, start to finish, and running it again from Me.
// Usage: node tools/test-me-onboarding.mjs [--file dist/me.html]
import { open } from './harness.mjs';
const args = process.argv.slice(2);
const fi = args.indexOf('--file'); const FILE = fi >= 0 ? args[fi + 1] : 'dist/me.html';
const base = { file: FILE, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 360, height: 740 };
let fail = 0, n = 0;
const ok = (name, cond, info) => { n++; if (!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined && info !== '' ? '  ' + info : '')); };
const BAD = /\bNaN\b|undefined|Infinity|\bnull\b|\[object/;
const look = (t) => t.eval(() => ({
  route: Router.cur().name, step: (Router.cur().params || {}).step || 1, depth: Router.routes().length,
  text: document.getElementById('view').innerText, overflow: document.documentElement.scrollWidth - window.innerWidth,
  small: [...document.querySelectorAll('#view button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map(b => (b.dataset.act || b.className) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)),
  dots: document.querySelectorAll('.pf-dots i').length, on: [...document.querySelectorAll('.pf-dots i')].findIndex(i => i.classList.contains('on')) + 1,
}));
const clean = (a, label) => ok(label + ': no bad text, no sideways scroll, 44px targets', !BAD.test(a.text) && a.overflow <= 0 && a.small.length === 0, (a.text.match(BAD) || [''])[0] + ' overflow ' + a.overflow + ' ' + a.small.slice(0, 4).join(' | '));

// ---------------------------------------------------------------- 1. first run, a home trainer, start to finish
{
  const t = await open({ ...base, seed: 'fresh' });
  const wait = (ms) => t.page.waitForTimeout(ms || 450);
  let a = await look(t);
  ok('a new phone starts in setup, step 1 of 3', a.route === 'onboarding' && a.dots === 3 && a.on === 1, a.route);
  ok('step 1: the forest idea in one sentence, with a picture of it', /Every workout grows a forest/.test(a.text) && /An oak that grows as you train, a tree for each week, and a log that stays on this phone\./.test(a.text) && await t.eval(() => !!document.querySelector('#pf-ob-art svg, #pf-ob-art canvas')), '');
  ok('step 1: name, workouts a week, Restore a backup, Skip', /Your name/i.test(a.text) && /Workouts a week/.test(a.text) && /Restore a backup/.test(a.text) && /Skip/.test(a.text));
  clean(a, 'step 1');
  await t.page.click('[data-act="pf:obRestore"]'); await wait();
  ok('"Restore a backup" offers a file or pasted text', await t.eval(() => [...document.querySelectorAll('.choice')].map(c => c.innerText).join(' ').includes('From a file') && document.querySelectorAll('.choice').length === 2));
  await t.eval(() => Router.overlays().forEach(o => o.close())); await wait();
  await t.page.fill('#pf-ob-name', 'Dana');
  const units0 = await t.eval(() => S.settings.units);
  for (let i = 0; i < 6; i++) await t.page.click('[data-act="pf:obDays"][data-d="1"]', { force: true }).catch(() => {});
  ok('weekly target stops at 7', await t.eval(() => document.getElementById('pf-ob-days-v').textContent === '7' && document.querySelector('[data-act="pf:obDays"][data-d="1"]').disabled));
  for (let i = 0; i < 3; i++) await t.page.click('[data-act="pf:obDays"][data-d="-1"]');
  ok('weekly target 4, typed name kept while tapping', await t.eval(() => document.getElementById('pf-ob-days-v').textContent === '4' && document.getElementById('pf-ob-name').value === 'Dana'));
  await t.page.click('[data-act="pf:obNext"]'); await wait(550);
  a = await look(t);
  ok('step 2: where you train and the home kit', a.step === 2 && a.on === 2 && /Where do you train\?/.test(a.text) && /At a gym/.test(a.text) && /At home/.test(a.text) && /Pull-up bar/.test(a.text) && /Dumbbells/.test(a.text) && /Kettlebells/.test(a.text) && /Bench/.test(a.text) && /Bands/.test(a.text));
  clean(a, 'step 2');
  // units: the untouched default kit follows the unit
  await t.page.click('[data-act="pf:obUnits"][data-v="lb"]'); await wait(200);
  a = await t.eval(() => ({ u: S.settings.units, label: document.getElementById('pf-kit-label').textContent, db: S.profile.homeKit.db.map(x => Math.round(x / 0.45359237 * 100) / 100).join() }));
  ok('pounds: the starter kit becomes round pounds', a.u === 'lb' && a.db === '15,25,35' && /15, 25, 35 lb/.test(a.label), a.label);
  await t.page.click('[data-act="pf:obUnits"][data-v="kg"]'); await wait(200);
  a = await t.eval(() => ({ u: S.settings.units, label: document.getElementById('pf-kit-label').textContent, db: S.profile.homeKit.db.join() }));
  ok('kilos: and back to round kilos', a.u === 'kg' && a.db === '8,12,16' && /8, 12, 16 kg/.test(a.label), a.label);
  await t.page.click('[data-act="pf:obPick"][data-v="home"]'); await wait(150);
  await t.page.click('[data-act="pf:kitAdd"][data-k="db"]'); await wait(450); await t.page.fill('#dlg-input', '20'); await t.page.click('.dialog [data-dv="ok"]'); await wait(450);
  await t.eval(() => { const el = document.querySelector('#pf-kit [data-k="bench"]'); (el.closest('label') || el).click(); }); await wait(150);
  a = await t.eval(() => ({ kit: S.profile.homeKit, where: S.meta.onb.where, on: document.querySelector('.pf-ob-where.on').dataset.v, step: Router.cur().params.step }));
  ok('home picked, a 20 kg dumbbell and a bench added, still on step 2', a.where === 'home' && a.on === 'home' && a.kit.db.join() === '8,12,16,20' && a.kit.bench === true && a.step === 2, JSON.stringify(a.kit));
  // reload in the middle: same step, same answers, Back still works
  await t.eval(() => Store.flush(true)); await t.page.reload(); await wait(700);
  a = await look(t);
  const kept = await t.eval(() => ({ onb: S.meta.onb, on: (document.querySelector('.pf-ob-where.on') || {}).dataset }));
  ok('a reload in the middle resumes on step 2 with the answers kept', a.route === 'onboarding' && a.step === 2 && a.depth === 2 && kept.onb.name === 'Dana' && kept.onb.days === 4 && kept.on && kept.on.v === 'home', JSON.stringify(kept.onb));
  await t.page.click('[data-act="pf:obBack"]'); await wait(550);
  a = await look(t);
  ok('Back goes to step 1 with the name and target still there', a.step === 1 && await t.eval(() => document.getElementById('pf-ob-name').value === 'Dana' && document.getElementById('pf-ob-days-v').textContent === '4'));
  await t.page.click('[data-act="pf:obNext"]'); await wait(550); await t.page.click('[data-act="pf:obNext"]'); await wait(550);
  a = await look(t);
  const opts = await t.eval(() => [...document.querySelectorAll('.pf-ob-opt')].map(o => ({ v: o.dataset.v, on: o.classList.contains('on'), tag: !!o.querySelector('.tag') })));
  const homeIds = await t.eval(() => PROGRAMS.filter(p => p.where === 'home' || p.where === 'bodyweight').map(p => p.id).sort().join());
  ok('step 3: only programs that work at home, plus "Start empty"', a.step === 3 && a.on === 3 && /Pick a program/.test(a.text) && opts.filter(o => o.v !== 'none').map(o => o.v).sort().join() === homeIds && opts[opts.length - 1].v === 'none' && /Start empty/.test(a.text), opts.map(o => o.v).join());
  ok('step 3: with dumbbells at home the dumbbell program is suggested and picked', opts[0].v === 'home3' && opts[0].on && opts[0].tag && opts.filter(o => o.on).length === 1, JSON.stringify(opts[0]));
  clean(a, 'step 3');
  await t.page.click('.pf-ob-opt[data-v="none"]'); await wait(120); await t.page.click('.pf-ob-opt[data-v="home3"]'); await wait(120);
  ok('picking moves the mark', await t.eval(() => [...document.querySelectorAll('.pf-ob-opt.on')].map(o => o.dataset.v).join()) === 'home3');
  const perWeek = await t.eval(() => { const p = PROGRAMS.find(x => x.id === 'home3'); return { days: p.days.length, sched: (p.mode || 'week') === 'week' && Array.isArray(p.schedule) ? p.schedule.length : null }; });
  await t.page.click('[data-act="pf:obFinish"]'); await wait(700);
  a = await t.eval(() => ({ route: Router.cur().name, depth: Router.routes().length, p: S.profile, onb: S.meta.onb, tpl: S.templates.filter(x => x.prog === 'home3').length, plan: S.plan, toast: [...document.querySelectorAll('.toast')].map(x => x.innerText.trim()).join(' | '), units: S.settings.units }));
  const wantTarget = perWeek.sched ? Math.min(4, perWeek.sched) : 4;
  ok('finish: lands on the forest (home), setup is over', a.route === 'home' && a.depth === 1 && a.p.onboarded === true && a.onb === undefined, a.route);
  ok('finish: name, place and home kit are saved', a.p.name === 'Dana' && a.p.where === 'home' && a.p.homeKit.db.join() === '8,12,16,20' && a.p.homeKit.bench === true && a.units === 'kg', JSON.stringify({ name: a.p.name, where: a.p.where }));
  ok('finish: the program is added as routines and set as the plan', a.tpl === perWeek.days && a.plan && a.plan.name && (Object.keys(a.plan.week || {}).length > 0 || (a.plan.order || []).length > 0) && /added/.test(a.toast), a.tpl + ' routines · ' + a.toast);
  ok('finish: weekly target is what was picked, capped by the days the plan schedules', a.p.weeklyTarget === wantTarget, a.p.weeklyTarget + ' (picked 4, plan schedules ' + perWeek.sched + ')');
  await t.eval(() => Store.flush(true)); await t.page.reload(); await wait(600);
  ok('after a reload setup does not come back', await t.eval(() => Router.cur().name) === 'home' && await t.eval(() => S.profile.name) === 'Dana');
  ok('first run: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));

  // ---- run setup again from Me › About
  await t.eval(() => Router.go('about')); await wait(600);
  await t.page.click('[data-act="pf:rerun"]'); await wait(600);
  a = await look(t);
  ok('run setup again: step 1 with a close button, no Skip, no Restore', a.route === 'onboarding' && /Your forest so far/.test(a.text) && !/Skip/.test(a.text) && !/Restore a backup/.test(a.text) && await t.eval(() => !!document.querySelector('[data-act="pf:obClose"]') && document.getElementById('pf-ob-name').value === 'Dana'));
  clean(a, 'run again, step 1');
  await t.page.click('[data-act="pf:obClose"]'); await wait(600);
  ok('close returns to Me without changing anything', await t.eval(() => Router.cur().name === 'about' && S.profile.name === 'Dana' && S.templates.length) > 0);
  await t.page.click('[data-act="pf:rerun"]'); await wait(600);
  await t.page.fill('#pf-ob-name', 'Dana K');
  await t.page.click('[data-act="pf:obNext"]'); await wait(550); await t.page.click('[data-act="pf:obNext"]'); await wait(550);
  a = await t.eval(() => ({ on: [...document.querySelectorAll('.pf-ob-opt.on')].map(o => o.dataset.v).join(), text: document.getElementById('view').innerText }));
  ok('run again, step 3: "Keep my routines" is picked; the installed program says it will not be added twice', a.on === 'none' && /Keep my routines/.test(a.text));
  await t.page.click('.pf-ob-opt[data-v="home3"]'); await wait(150);
  ok('the installed program says it will not be added twice', /Already in your routines: it will not be added twice/.test(await t.eval(() => document.querySelector('.pf-ob-opt.on').innerText)));
  const tplN = await t.eval(() => S.templates.length);
  await t.page.click('[data-act="pf:obFinish"]'); await wait(700);
  a = await t.eval(() => ({ route: Router.cur().name, name: S.profile.name, tpl: S.templates.length, sessions: S.sessions.length }));
  ok('run again, finish: name updated, no routine added twice', a.route === 'home' && a.name === 'Dana K' && a.tpl === tplN, JSON.stringify(a));
  ok('run again: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 2. first run at a gym, suggestions by days; skip; start empty
{
  let t = await open({ ...base, seed: 'fresh' });
  const wait = (ms) => t.page.waitForTimeout(ms || 450);
  const sugg = async () => t.eval(() => { const o = document.querySelector('.pf-ob-opt'); return o.dataset.v + (o.querySelector('.tag') ? '*' : '') + (o.classList.contains('on') ? '!' : ''); });
  await t.page.click('[data-act="pf:obNext"]'); await wait(550); await t.page.click('[data-act="pf:obNext"]'); await wait(550);
  const gymIds = await t.eval(() => PROGRAMS.filter(p => !(p.where === 'home' || p.where === 'bodyweight')).map(p => p.id).sort().join());
  ok('gym, 3 days: gym programs only, full body suggested', await sugg() === 'fb3*!' && await t.eval(() => [...document.querySelectorAll('.pf-ob-opt')].map(o => o.dataset.v).filter(v => v !== 'none').sort().join()) === gymIds, await sugg());
  await t.page.click('[data-act="pf:obBack"]'); await wait(500); await t.page.click('[data-act="pf:obBack"]'); await wait(500);
  for (let i = 0; i < 2; i++) await t.page.click('[data-act="pf:obDays"][data-d="1"]');
  await t.page.click('[data-act="pf:obNext"]'); await wait(550); await t.page.click('[data-act="pf:obNext"]'); await wait(550);
  ok('gym, 5 days: push / pull / legs suggested', await sugg() === 'ppl*!', await sugg());
  await t.page.click('.pf-ob-opt[data-v="none"]'); await wait(120);
  await t.page.click('[data-act="pf:obFinish"]'); await wait(700);
  let a = await t.eval(() => ({ route: Router.cur().name, p: S.profile, tpl: S.templates.length, toast: [...document.querySelectorAll('.toast')].map(x => x.innerText.trim()).join(' | ') }));
  ok('start empty: no routines, target 5, a gym, a calm "All set"', a.route === 'home' && a.p.onboarded && a.tpl === 0 && a.p.weeklyTarget === 5 && a.p.where === 'gym' && /All set/.test(a.toast), a.toast);
  ok('gym run: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();

  t = await open({ ...base, seed: 'fresh' });
  await t.page.fill('#pf-ob-name', 'Sam'); await t.page.click('[data-act="pf:obSkip"]'); await t.page.waitForTimeout(600);
  a = await t.eval(() => ({ route: Router.cur().name, p: S.profile, tpl: S.templates.length, onb: S.meta.onb }));
  ok('skip: straight to the forest, keeps what was typed, adds nothing', a.route === 'home' && a.p.onboarded && a.p.name === 'Sam' && a.tpl === 0 && a.onb === undefined, JSON.stringify({ name: a.p.name, tpl: a.tpl }));
  ok('skip: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();

  // home with nothing at all → bodyweight
  t = await open({ ...base, seed: 'fresh' });
  await t.page.click('[data-act="pf:obNext"]'); await t.page.waitForTimeout(550);
  await t.page.click('[data-act="pf:obUnits"][data-v="kg"]'); await t.page.waitForTimeout(200);
  await t.page.click('[data-act="pf:obPick"][data-v="home"]');
  await t.eval(() => { const el = document.querySelector('#pf-kit [data-k="pullup"]'); (el.closest('label') || el).click(); });
  for (const w of [8, 12, 16]) { await t.page.click(`[data-act="pf:kitDel"][data-w="${w}"]`); await t.page.waitForTimeout(150); }
  await t.page.click('[data-act="pf:obNext"]'); await t.page.waitForTimeout(550);
  const first = await t.eval(() => { const o = document.querySelector('.pf-ob-opt'); return o.dataset.v + (o.classList.contains('on') ? '!' : ''); });
  await t.page.click('[data-act="pf:obFinish"]'); await t.page.waitForTimeout(700);
  a = await t.eval(() => ({ where: S.profile.where, kit: Kit.label(), tpl: S.templates.filter(x => x.prog === 'bw3').length }));
  ok('home with no kit: the bodyweight program is suggested and the place is saved as bodyweight', first === 'bw3!' && a.where === 'bodyweight' && a.tpl > 0, first + ' · ' + a.kit);
  ok('no-kit run: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}

// ---------------------------------------------------------------- 3. an older half-finished setup (seven-step shape) resumes cleanly
{
  const t = await open({ ...base, seed: 'fresh' });
  await t.eval(() => { S.meta.onb = { step: 5, goal: 'muscle', level: 'new', where: 'bodyweight', days: 9, name: 'Old' }; Store.commit(); Store.flush(true); });
  await t.page.reload(); await t.page.waitForTimeout(700);
  const a = await t.eval(() => ({ route: Router.cur().name, step: (Router.cur().params || {}).step, onb: S.meta.onb, text: document.getElementById('view').innerText }));
  ok('a half-finished setup saved by the old seven-step flow opens on a valid step', a.route === 'onboarding' && a.step === 3 && a.onb.where === 'home' && a.onb.days >= 1 && a.onb.days <= 7 && !BAD.test(a.text), JSON.stringify(a.onb));
  ok('old shape: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}

console.log(`\n${n - fail} of ${n} checks passed` + (fail ? `, ${fail} FAILED` : ''));
process.exit(fail ? 1 : 0);
