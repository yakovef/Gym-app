// The final set for the lead: 16 key Progress screens (viewport shots) in shots/progress/final/.
// Usage: node tools/test-progress-final.mjs [--file dist/progress.html]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/progress.html';
const BASE = {file: FILE, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'};
const errors = [];
const SETS = {
  day: ['overview-top', 'muscles-4wk', 'muscle-sheet', 'insights-month', 'lifts-top', 'exercise-plateau', 'body'],
  night: ['overview-top', 'muscles-4wk', 'lifts-flag', 'exercise-plateau'],
  golden: ['overview-top', 'lifts-top'],
  twilight: ['muscles-4wk', 'body'],
  w360: ['muscles-4wk'],
};
let n = 0;
for(const [phase, names] of Object.entries(SETS)){
  const narrow = phase === 'w360';
  const t = await open({seed:'demo', ...BASE, ...(narrow ? {width: 360, height: 740} : {})});
  await t.eval((p) => { S.settings.theme = p; Theme.apply({force:true}); }, narrow ? 'day' : phase);
  const wait = (ms) => t.page.waitForTimeout(ms || 350);
  const top = (sel, off) => t.eval(({sel, off}) => { const el = document.querySelector(sel); if(el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - (off || 70))); }, {sel, off});
  const shot = async (name) => { await wait(200); n++; await t.shot(`progress/final/${String(n).padStart(2, '0')}-${phase}-${name}`); };
  for(const name of names){
    if(name === 'overview-top'){ await t.eval(() => Router.tab('progress', {seg:'overview'})); await wait(500); await t.eval(() => window.scrollTo(0, 0)); await shot(name); }
    if(name === 'muscles-4wk' || name === 'muscle-sheet'){
      await t.eval(() => Router.tab('progress', {seg:'overview'})); await wait(500);
      await top('.pg-mb', 120); await t.page.click('.pg-mb [data-act="pg:mb"][data-v="avg4"]'); await wait(200);
      if(name === 'muscle-sheet'){ await t.page.dispatchEvent('.pg-mb .bm-m[data-m="back"]', 'click'); await wait(500); }
      await shot(name);
      if(name === 'muscle-sheet'){ await t.eval(() => { const k = Router.overlays().length; for(let i = 0; i < k; i++) history.back(); }); await wait(450); }
    }
    if(name === 'insights-month'){ await t.eval(() => Router.tab('progress', {seg:'overview'})); await wait(500); await top('.pg-ins-list', 130); await shot(name); }
    if(name === 'lifts-top' || name === 'lifts-flag'){
      await t.eval(() => Router.tab('progress', {seg:'records'})); await wait(450);
      if(name === 'lifts-flag') await top('.pg-rec .pg-flat', 300); else await t.eval(() => window.scrollTo(0, 0));
      await shot(name);
    }
    if(name === 'exercise-plateau'){
      const id = await t.eval(() => Calc.usedExIds().find(id => Insights.plateau(id) && Ex.type(id) === 'wr'));
      await t.eval((id) => Router.go('exercise', {id}), id); await wait(500); await shot(name);
      await t.eval(() => Router.back()); await wait(400);
    }
    if(name === 'body'){ await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(450); await t.eval(() => window.scrollTo(0, 0)); await shot(name); }
  }
  errors.push(...t.errors.map(e => phase + ': ' + e));
  await t.close();
}
console.log('shots', n, 'errors', errors);
