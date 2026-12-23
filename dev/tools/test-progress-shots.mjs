// Screenshots of every Progress screen and state (viewport shots, 390×844).
// Usage: node tools/test-progress-shots.mjs <dir> [phases=day,night] [--file dist/progress.html]
//   <dir> is created under shots/progress/. Phases beyond day/night only get the main screens.
import { open } from './harness.mjs';
const dir = process.argv[2] || 'r';
const phases = (process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : 'day,night').split(',');
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/progress.html';
const BASE = {file: FILE, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'};
const wait = (t, ms) => t.page.waitForTimeout(ms || 350);
const errors = [];
const setPhase = (t, p) => t.eval((p) => { S.settings.theme = p; Theme.apply({force:true}); }, p);
const top = (t, sel, off) => t.eval(({sel, off}) => { const el = document.querySelector(sel); if(el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - (off || 70))); }, {sel, off});
const closeSheets = async (t) => { await t.eval(() => { const n = Router.overlays().length; for(let i = 0; i < n; i++) history.back(); }); await wait(t, 450); };

for(const phase of phases){
  const main = phase === 'day' || phase === 'night';
  const t = await open({seed:'demo', ...BASE});
  await setPhase(t, phase);
  const shot = async (name) => { await wait(t, 120); await t.shot(`progress/${dir}/${phase}-${name}`); };
  await t.eval(() => Router.tab('progress')); await wait(t, 500);
  await shot('01-overview-top');
  await top(t, '.pg-mb', 120); await shot('02-overview-muscles');
  await t.page.click('.pg-mb [data-act="pg:mb"][data-v="avg4"]'); await shot('03-overview-muscles-4wk');
  await t.page.dispatchEvent('.pg-mb .bm-m[data-m="back"]', 'click'); await wait(t, 500); await shot('04-sheet-muscle');
  await closeSheets(t);
  if(main){
    await t.page.click('.pg-mb [data-act="pg:mb"][data-v="week"]');
    await t.page.dispatchEvent('.pg-mb .bm-m[data-m="forearms"]', 'click'); await wait(t, 500); await shot('05-sheet-muscle-week-zero');
    await closeSheets(t);
  }
  await top(t, '.pg-ins-list', 130); await shot('06-overview-insights-month');
  await top(t, '#pg-wk-in', 130); await shot('07-overview-weeks-days');
  if(main){ await t.page.click('#pg-wk-in [data-act="pg:wk"][data-v="vol"]'); await shot('08-overview-volume'); }

  await t.eval(() => Router.tab('progress', {seg:'records'})); await wait(t, 450);
  await shot('10-lifts-top');
  await top(t, '.pg-rec .pg-flat', 300); await shot('11-lifts-flag');
  if(main){
    await top(t, '#pg-feed', 130); await shot('12-lifts-records');
    await t.eval(() => window.scrollTo(0, 0));
    await t.page.fill('#pg-rec-q', 'press'); await wait(t, 200); await top(t, '.pg-rec-tools', 130); await shot('13-lifts-search');
    await t.page.fill('#pg-rec-q', '');
  }
  const ids = await t.eval(() => ({flag: Calc.usedExIds().find(id => Insights.plateau(id) && Ex.type(id) === 'wr'), plain: 'bench_bb'}));
  await t.eval((id) => Router.go('exercise', {id}), ids.flag); await wait(t, 500);
  await shot('20-exercise-plateau');
  if(main){
    await t.eval(() => window.scrollTo(0, 400)); await shot('21-exercise-plateau-2');
    for(const tab of ['records', 'history', 'howto']){ await t.page.click(`.pg-ex-tabs [data-v="${tab}"]`); await t.eval(() => window.scrollTo(0, 0)); await shot('22-exercise-' + tab); if(tab === 'records'){ await t.eval(() => window.scrollTo(0, 520)); await shot('22-exercise-records-2'); } }
    await t.eval(() => Router.back()); await wait(t, 450);
    await t.eval((id) => Router.go('exercise', {id}), ids.plain); await wait(t, 500);
    await shot('23-exercise-plain');
  }
  await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(t, 450);
  await shot('30-body-top');
  if(main){
    await top(t, '.pg-bf', 130); await shot('31-body-fat-measurements');
    await t.eval(() => window.scrollTo(0, 0));
    await t.page.click('.pg-logw'); await wait(t, 500); await shot('32-body-log-sheet'); await closeSheets(t);
    await t.eval(() => BodyUI.logMeasurements()); await wait(t, 500); await shot('33-body-measure-sheet'); await closeSheets(t);
    await t.page.click('[data-act="pg:goal"]'); await wait(t, 500); await shot('34-body-goal-sheet'); await closeSheets(t);
    await t.eval(() => { Router.tab('home'); Router.go('muscles'); }); await wait(t, 450);
    await shot('40-muscles-page');
    await t.page.click('[data-act="pg:musc"][data-v="avg4"]'); await wait(t, 250); await shot('41-muscles-page-4wk');
    await t.eval(() => window.scrollTo(0, 430)); await shot('42-muscles-page-rows');
    await t.eval(() => window.scrollTo(0, 99999)); await shot('43-muscles-page-guide');
    await t.eval(() => { Router.back(); }); await wait(t, 300);
    await t.eval(() => { Router.go('records'); }); await wait(t, 450); await shot('44-records-page');
    await t.eval(() => { Router.back(); }); await wait(t, 300);
    await t.eval(() => { Router.go('body'); }); await wait(t, 450); await shot('45-body-page');
  }
  errors.push(...t.errors.map(e => phase + ': ' + e));
  await t.close();

  if(main){
    const f = await open({seed:'fresh', ...BASE});
    await f.eval((p) => { S.profile.onboarded = true; S.settings.units = 'kg'; S.settings.theme = p; Theme.apply({force:true}); }, phase);
    for(const seg of ['overview', 'records', 'body']){
      await f.eval((s) => Router.tab('progress', {seg: s}), seg); await wait(f, 450);
      await f.shot(`progress/${dir}/${phase}-5${['overview', 'records', 'body'].indexOf(seg)}-fresh-${seg}`);
    }
    await f.eval(() => { Router.tab('home'); Router.go('muscles'); }); await wait(f, 450);
    await f.shot(`progress/${dir}/${phase}-53-fresh-muscles`);
    await f.eval(() => { Router.tab('home'); Router.go('exercise', {id:'squat_bb'}); }); await wait(f, 450);
    await f.shot(`progress/${dir}/${phase}-54-fresh-exercise`);
    /* the first week: one workout */
    await f.eval(() => {
      S.sessions.push({id:'t1', tplId:null, name:'Upper', date:D.today(), start:Date.now() - 3600e3, end:Date.now() - 600e3, dur:3000, ex:[{exId:'bench_bb', sets:[{w:60, r:8, k:'n'}, {w:60, r:7, k:'n'}, {w:60, r:7, k:'n'}]}, {exId:'run', sets:[{d:3, t:1200, k:'n'}]}], notes:'', rating:0, improved:[]});
      Store.commit(); Router.tab('progress', {seg:'overview'});
    });
    await wait(f, 500);
    await f.shot(`progress/${dir}/${phase}-55-first-workout-overview`);
    await f.eval(() => window.scrollTo(0, 560)); await wait(f, 150);
    await f.shot(`progress/${dir}/${phase}-56-first-workout-overview-2`);
    await f.eval(() => Router.tab('progress', {seg:'records'})); await wait(f, 450);
    await f.shot(`progress/${dir}/${phase}-57-first-workout-lifts`);
    errors.push(...f.errors.map(e => phase + ' fresh: ' + e));
    await f.close();
  }
}

/* 360 px wide */
if(phases.includes('day')){
  const t = await open({seed:'demo', ...BASE, width: 360, height: 740});
  await setPhase(t, 'day');
  await t.eval(() => Router.tab('progress')); await wait(t, 500);
  await t.shot(`progress/${dir}/w360-01-overview-top`);
  await top(t, '.pg-mb', 120); await t.page.click('.pg-mb [data-act="pg:mb"][data-v="avg4"]'); await wait(t, 200); await t.shot(`progress/${dir}/w360-02-overview-muscles`);
  await top(t, '.pg-ins-list', 130); await wait(t, 150); await t.shot(`progress/${dir}/w360-03-overview-insights-month`);
  await top(t, '#pg-wk-in', 130); await wait(t, 150); await t.shot(`progress/${dir}/w360-04-overview-weeks`);
  await t.eval(() => Router.tab('progress', {seg:'records'})); await wait(t, 450);
  await t.shot(`progress/${dir}/w360-10-lifts`);
  await top(t, '.pg-rec .pg-flat', 300); await wait(t, 150); await t.shot(`progress/${dir}/w360-11-lifts-flag`);
  await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(t, 450);
  await t.shot(`progress/${dir}/w360-30-body`);
  await t.page.dispatchEvent('.pg-logw', 'click'); await wait(t, 500); await t.shot(`progress/${dir}/w360-32-body-log-sheet`);
  errors.push(...t.errors.map(e => '360: ' + e));
  await t.close();
}
console.log('errors', errors);
