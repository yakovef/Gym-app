// Screenshots of the Log and the monthly recap.  node tools/test-history-shots.mjs [dir] [phases] [file] [width]
import { open } from './harness.mjs';
const dir = process.argv[2] || 'r1';
const phases = (process.argv[3] || 'day,night').split(',');
const file = process.argv[4] || 'dist/history.html';
const width = +process.argv[5] || 390;
const base = {file, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00', width, height: width < 390 ? 740 : 844};
const errs = [];
const phase = (t, p) => t.eval((p) => { S.settings.theme = p; Theme.apply({force:true}); }, p);
const wait = (t, ms) => t.page.waitForTimeout(ms || 250);
const prep = (t) => t.eval(() => {
  /* two home sessions (one of them the newest), one with a rating and notes */
  const ss = Calc.sessionsDesc();
  ss[0].place = 'home'; ss[3].place = 'home';
  ss[1].rating = 4; ss[1].improved = ['+1 rep', 'Better form']; ss[1].notes = 'Slept well. Bench moved fast.';
  Store.commit();
  return {home: ss[0].id, gym: ss[1].id, homeDate: ss[0].date};
});
for(const ph of phases){
  const t = await open({seed:'demo', ...base});
  const ids = await prep(t);
  await phase(t, ph);
  const shot = (n, full) => t.shot(`history/${dir}/${n}-${ph}${width < 390 ? '-' + width : ''}`, full);
  await t.eval(() => Router.tab('history')); await wait(t); await shot('01-list');
  await t.eval(() => window.scrollTo(0, 900)); await wait(t); await shot('02-list-scrolled');
  await t.eval(() => window.scrollTo(0, 0));
  await t.page.click('.hi-vt button[data-v="cal"]'); await wait(t, 400); await shot('03-cal');
  await t.eval(() => window.scrollTo(0, 700)); await wait(t); await shot('04-cal-low');
  await t.eval((d) => HistoryUI.day(d), ids.homeDate); await wait(t, 500); await shot('05-daysheet');
  await t.eval(() => UI.closeAll ? UI.closeAll() : history.back()); await wait(t, 500);
  await t.eval((id) => Router.go('session', {id}), ids.gym); await wait(t, 400); await shot('06-session-gym');
  await t.eval(() => window.scrollTo(0, 620)); await wait(t); await shot('07-session-gym-low');
  await t.eval((id) => Router.go('session', {id}), ids.home); await wait(t, 400); await shot('08-session-home');
  await t.eval(() => HistoryUI.recap && HistoryUI.recap('2026-11-15')); await wait(t, 600); await shot('09-recap-nov');
  await t.eval(() => { const b = document.querySelector('.hi-rc-sheet .sheet-body'); if(b) b.scrollTop = 560; }); await wait(t); await shot('10-recap-nov-low');
  await t.eval(() => { const b = document.querySelector('.hi-rc-sheet .sheet-body'); if(b) b.scrollTop = 99999; }); await wait(t); await shot('11-recap-nov-end');
  await t.eval(() => history.back()); await wait(t, 500);
  await t.eval(() => HistoryUI.recap && HistoryUI.recap('2026-12-23')); await wait(t, 600); await shot('12-recap-dec');
  await t.eval(() => { const b = document.querySelector('.hi-rc-sheet .sheet-body'); if(b) b.scrollTop = 99999; }); await wait(t); await shot('13-recap-dec-end');
  await t.eval(() => history.back()); await wait(t, 500);
  await t.eval(() => { const s = deepClone(Calc.sessions()[0]); s.id = uid('s'); s.date = '2026-08-20'; s.start = D.parse('2026-08-20').getTime() + 18 * 3600e3; s.end = s.start + 3000e3; s.dur = 3000; S.sessions.push(s); Store.commit(); HistoryUI.recap('2026-08-20'); }); await wait(t, 600); await shot('15-recap-one');
  await t.eval(() => history.back()); await wait(t, 500);
  await t.eval(() => Router.tab('history')); await wait(t, 300);
  await t.page.click('.hi-vt button[data-v="list"]'); await wait(t, 300);
  await t.page.click('#hi-chips .hi-fchip[data-v="bonus"]'); await wait(t, 400); await shot('16-filter-rest');
  if(t.errors.length) errs.push(ph + ': ' + t.errors.join(' | '));
  await t.close();
  /* fresh install */
  const f = await open({seed:'fresh', ...base});
  await f.eval(() => { S.profile.onboarded = true; S.profile.name = 'Alex'; Store.commit(); });
  await phase(f, ph);
  await f.eval(() => Router.tab('history')); await wait(f, 400); await f.shot(`history/${dir}/14-fresh-${ph}${width < 390 ? '-' + width : ''}`);
  if(f.errors.length) errs.push(ph + ' fresh: ' + f.errors.join(' | '));
  await f.close();
}
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no errors');
