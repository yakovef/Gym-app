// Screenshots of every Train screen and state, for review.
// Usage: node tools/test-train-shots.mjs [--file dist/train.html] [--out train/r1] [--phases day,night] [--only hub,routine]
import { open } from './harness.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = arg('--file', 'dist/train.html'), OUT = arg('--out', 'train/r1');
const PHASES = arg('--phases', 'day,night').split(',');
const ONLY = arg('--only', '').split(',').filter(Boolean);
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';
const want = (k) => !ONLY.length || ONLY.includes(k);
const errors = [];

async function session(seed, width, height, fn){
  const t = await open({seed, file: FILE, tz: TZ, now: NOW, width: width || 390, height: height || 844});
  await t.eval(() => { if(!Router.defs.profile) Router.register('profile', {tab: 'profile', render: () => '<div>me</div>'}); });
  t.phase = async (ph) => { await t.eval((ph) => { S.settings.theme = ph; Theme.apply({force: true}); }, ph); await t.page.waitForTimeout(120); };
  t.go = async (name, p) => { await t.eval(({name, p}) => { Router.tab('train'); if(name !== 'train') Router.go(name, p || {}); }, {name, p}); await t.page.waitForTimeout(450); };
  t.snap = async (name, full) => { for(const ph of PHASES){ await t.phase(ph); await t.shot(OUT + '/' + name + '_' + ph + (width && width !== 390 ? '-' + width : ''), full !== false); } };
  try{ await fn(t); } finally { if(t.errors.length) errors.push(seed + ': ' + JSON.stringify(t.errors)); await t.close(); }
}
const homeTpl = (t) => t.eval(() => {
  if(S.templates.some(x => x.place === 'home')) return;
  Tpl.create('Chest + Triceps · home', [{exId:'pushup', sets:3, lo:10, hi:20, rest:60, note:'', link:false}, {exId:'pike_pushup', sets:3, lo:8, hi:15, rest:60, note:'', link:false}], {place:'home', color:'gold'});
});

await session('demo', 390, 844, async (t) => {
  if(want('hub')){
    await t.go('train'); await t.snap('01-hub');
    await homeTpl(t); await t.go('train'); await t.snap('02-hub-home-tag');
  }
  if(want('routine')){
    await t.go('routine', {id: 'tpl_monday'}); await t.snap('03-routine');
    await homeTpl(t);
    const hid = await t.eval(() => S.templates.find(x => x.place === 'home').id);
    await t.go('routine', {id: hid}); await t.snap('04-routine-home');
    await t.eval(() => { const x = Tpl.get('tpl_tuesday'); x.ex[0].link = true; x.ex[1].note = 'Seat on notch 4'; x.note = 'Warm up with two light sets of pulldowns.'; Store.commit(); });
    await t.go('routine', {id: 'tpl_tuesday'}); await t.snap('05-routine-superset');
    await t.page.click('[data-act="tr:more"]'); await t.page.waitForTimeout(500); await t.snap('06-routine-more', false);
  }
  if(want('editor')){
    await t.go('routine-edit', {id: 'tpl_tuesday'}); await t.snap('07-editor');
    await t.eval(() => Router.tab('train')); await t.page.waitForTimeout(300);
    await t.page.click('[data-act="tr:new"]'); await t.page.waitForTimeout(600); await t.snap('08-editor-new', false);
    await t.eval(() => document.querySelector('[data-act="tr:edCancel"]').click()); await t.page.waitForTimeout(400);
  }
  if(want('plan')){
    await t.go('plan'); await t.snap('09-plan-week');
    await t.page.click('[data-act="tr:planDay"][data-dow="4"]'); await t.page.waitForTimeout(500); await t.snap('10-plan-day-sheet', false);
    await t.eval(() => Router.overlays().forEach(o => o.close())); await t.page.waitForTimeout(400);
    await t.eval(() => { S.plan.mode = 'rotation'; S.plan.order = ['tpl_monday', 'tpl_tuesday', 'tpl_thursday', 'tpl_friday']; Store.commit(); });
    await t.go('plan'); await t.snap('11-plan-rotation');
    await t.go('train'); await t.snap('12-hub-rotation');
    await t.eval(() => { S.plan.mode = 'week'; Store.commit(); });
  }
  if(want('programs')){
    await t.go('programs'); await t.snap('13-programs');
    await t.go('program', {id: 'ppl'}); await t.snap('14-program');
    await t.go('program', {id: 'classic4'}); await t.snap('15-program-added');
  }
  if(want('library')){
    await t.go('library'); await t.snap('16-library', false);
    await t.page.click('[data-act="tr:libHome"]'); await t.page.waitForTimeout(300); await t.snap('17-library-home', false);
    await t.page.fill('#tr-lib-q', 'press'); await t.page.waitForTimeout(300); await t.snap('18-library-home-search', false);
    await t.page.fill('#tr-lib-q', 'zzzz'); await t.page.waitForTimeout(300); await t.snap('19-library-nomatch', false);
    await t.eval(() => document.querySelector('[data-act="tr:libClear"], [data-act="tr:libClearF"]') && null);
  }
  if(want('pick')){
    await t.go('train');
    await t.eval(() => { ExUI.pick({multi: true}); }); await t.page.waitForTimeout(600);
    await t.eval(() => { document.querySelectorAll('.tr-pk-row')[1].click(); document.querySelectorAll('.tr-pk-row')[3].click(); }); await t.page.waitForTimeout(200);
    await t.snap('20-pick-multi', false);
    await t.eval(() => Router.overlays().forEach(o => o.close())); await t.page.waitForTimeout(450);
    await t.eval(() => { ExUI.pick({title: 'Swap exercise', exclude: ['bench_bb']}); }); await t.page.waitForTimeout(600);
    await t.eval(() => document.querySelector('.tr-pick [data-act="tr:pkHome"]').click()); await t.page.waitForTimeout(300);
    await t.snap('21-pick-single-home', false);
    await t.eval(() => Router.overlays().forEach(o => o.close())); await t.page.waitForTimeout(450);
    await t.eval(() => { ExUI.editCustom(null, {name: 'Cable Y-Raise'}); }); await t.page.waitForTimeout(600);
    await t.snap('22-custom-new', false);
    await t.eval(() => Router.overlays().forEach(o => o.close())); await t.page.waitForTimeout(450);
  }
  if(want('active')){
    /* a workout in progress (the real one in a full build, a stand-in state otherwise) */
    await t.eval(() => {
      if(Router.defs.workout) Workout.start({tplId: 'tpl_tuesday'});
      else { const tp = Tpl.get('tpl_tuesday'); S.active = {id: 'a1', tplId: tp.id, name: tp.name, start: Date.now() - 600000, date: D.today(), notes: '', touched: Date.now(), restEnd: null, restTotal: 0,
        ex: tp.ex.map((r, i) => ({key: 'k' + i, exId: r.exId, note: '', rest: 90, lo: r.lo, hi: r.hi, link: false, sets: [{id: 's' + i, w: 40, r: 8, k: 'n', done: i === 0}]}))}; }
    });
    await t.page.waitForTimeout(600);
    await t.eval(() => Router.tab("home")); await t.go("train"); await t.snap("23-hub-active");
    await t.go('routine', {id: 'tpl_tuesday'}); await t.snap('24-routine-active', false);
  }
});
if(want('fresh')) await session('fresh', 390, 844, async (t) => {
  await t.eval(() => { if(!S.profile.onboarded){ S.profile.onboarded = true; Store.commit(); } });
  await t.go('train'); await t.snap('30-hub-fresh');
  await t.go('plan'); await t.snap('31-plan-fresh');
  await t.go('library'); await t.snap('32-library-fresh', false);
  await t.go('programs'); await t.snap('33-programs-fresh', false);
});
if(want('small')) await session('demo', 360, 740, async (t) => {
  await homeTpl(t);
  await t.go('train'); await t.snap('40-hub');
  await t.go('routine', {id: 'tpl_monday'}); await t.snap('41-routine');
  await t.go('routine-edit', {id: 'tpl_monday'}); await t.snap('42-editor', false);
  await t.go('plan'); await t.snap('43-plan', false);
  await t.go('library'); await t.snap('44-library', false);
  await t.go('programs'); await t.snap('45-programs', false);
});
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
