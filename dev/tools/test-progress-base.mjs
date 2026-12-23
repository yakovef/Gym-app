// Baseline / overview shots of the Progress faces (full-page) in one phase. Usage: node tools/test-progress-base.mjs [dir] [phase]
import { open } from './harness.mjs';
const dir = process.argv[2] || 'base', phase = process.argv[3] || 'day';
const FILE = process.env.GL_FILE || 'dist/progress.html';
const t = await open({seed:'demo', file: FILE, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'});
await t.eval((p) => { S.settings.theme = p; Theme.apply({force:true}); }, phase);
for(const seg of ['overview', 'records', 'body']){
  await t.eval((s) => Router.tab('progress', {seg: s}), seg);
  await t.page.waitForTimeout(350);
  await t.shot(`progress/${dir}/${phase}-${seg}`, true);
}
const ex = await t.eval(() => Object.entries(Calc.useCounts()).sort((a, b) => b[1] - a[1])[0][0]);
await t.eval((id) => Router.go('exercise', {id}), ex);
await t.page.waitForTimeout(350);
await t.shot(`progress/${dir}/${phase}-exercise`, true);
await t.eval(() => Router.go('muscles'));
await t.page.waitForTimeout(350);
await t.shot(`progress/${dir}/${phase}-muscles`, true);
console.log('errors', t.errors);
await t.close();
