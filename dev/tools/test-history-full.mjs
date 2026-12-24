// The Log inside the full app: the strip, Progress → recap, edit, repeat, log a past day, save as routine.
// node tools/test-history-full.mjs [dist/history-full.html]
import { open } from './harness.mjs';
const file = process.argv[2] || 'dist/history-full.html';
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if(!c){ fails++; console.log('FAIL  ' + msg); } };
const t = await open({seed:'demo', file, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'});
const wait = (ms) => t.page.waitForTimeout(ms || 300);
const cur = () => t.eval(() => Router.cur().name);
const clickText = (scope, re) => t.eval(([scope, re]) => { const b = [...document.querySelectorAll(scope)].find(b => new RegExp(re).test(b.innerText.trim())); if(b) b.click(); return !!b; }, [scope, re]);

/* the strip */
await t.eval(() => Router.tab('progress')); await wait(400);
const y1 = await t.eval(() => Math.round(document.querySelector('.pg-segbar').getBoundingClientRect().top));
await t.page.click('.pg-segbar .seg.hub button:last-child'); await wait(400);
ok((await cur()) === 'history', 'strip: Log opens the history route');
ok(Math.abs(y1 - await t.eval(() => Math.round(document.querySelector('.pg-segbar').getBoundingClientRect().top))) <= 1, 'strip: stays at the same height on the Log');
const stick = await t.eval(() => { window.scrollTo(0, 1400); return new Promise(r => setTimeout(() => { const b = document.querySelector('.pg-segbar').getBoundingClientRect(), m = document.querySelector('.hi-mhd').getBoundingClientRect(); r({bar: Math.round(b.bottom), m: Math.round(m.top)}); }, 250)); });
ok(Math.abs(stick.bar - stick.m) <= 2, 'list: the month heading sticks right under the strip (' + stick.bar + ' / ' + stick.m + ')');
await t.eval(() => window.scrollTo(0, 0));
await t.page.click('.pg-segbar .seg.hub button:first-child'); await wait(400);
ok((await cur()) === 'progress', 'strip: Overview returns to Progress');

/* Progress month card → the recap sheet */
const card = await t.eval(() => { const c = document.querySelector('[data-act="pg:recap"]'); if(c){ c.scrollIntoView({block: 'center'}); } return !!c; });
if(card){ await wait(200); await t.page.click('[data-act="pg:recap"]'); await wait(500);
  ok(await t.eval(() => !!document.querySelector('.hi-rc-sheet .hi-rc-tiles')), 'Progress: the month card opens the recap sheet');
  await t.eval(() => history.back()); await wait(450);
} else console.log('note  Progress shows no month card in this build (pg:recap not found)');

/* edit */
const ids = await t.eval(() => { const ss = Calc.sessionsDesc(); return {a: ss[1].id, n: ss.length, ex: ss[1].ex.length, tpls: Tpl.all().length}; });
await t.eval((id) => Router.go('session', {id}), ids.a); await wait(400);
await t.page.click('[data-act="hi:edit"]'); await wait(600);
ok((await cur()) === 'workout' && (await t.eval(() => S.active && S.active.editingId)) === ids.a, 'edit: opens the workout editor on that session');
await t.eval(() => { S.active = null; Store.flushActive && Store.flushActive(); Router.back(); }); await wait(500);
/* repeat */
await t.eval((id) => Router.go('session', {id}), ids.a); await wait(400);
await t.page.click('[data-act="hi:repeat"]'); await wait(600);
ok((await cur()) === 'workout' && (await t.eval(() => S.active && !S.active.editingId && S.active.ex.length)) === ids.ex, 'repeat: starts a new workout with the same exercises');
await t.eval(() => { S.active = null; Store.flushActive && Store.flushActive(); Router.back(); }); await wait(500);
ok((await t.eval(() => S.sessions.length)) === ids.n, 'edit/repeat: no session was added or lost');

/* save as routine */
await t.eval((id) => Router.go('session', {id}), ids.a); await wait(400);
await t.page.click('[data-act="hi:more"]'); await wait(450);
await clickText('.sheet.show .choice', '^Save as routine'); await wait(600);
await clickText('#overlay-root button', '^Save routine$'); await wait(500);
ok((await t.eval(() => Tpl.all().length)) === ids.tpls + 1, 'save as routine: one routine added');

/* log a past day from the calendar */
await t.eval(() => Router.tab('history')); await wait(400);
await t.page.click('.hi-vt button[data-v="cal"]'); await wait(400);
await t.page.click('.hi-day[data-date="2026-12-22"]'); await wait(300);
ok(/Rest day/.test(await t.eval(() => document.querySelector('.hi-dayp').innerText)), 'calendar: a day without a workout is a rest day');
await t.page.click('.hi-dayp [data-act="hi:logDay"]'); await wait(500);
ok(await t.eval(() => document.querySelectorAll('.sheet.show .choice').length > 1), 'log a past day: asks which routine');
await t.eval(() => document.querySelector('.sheet.show .choice').click()); await wait(700);
ok((await cur()) === 'workout' && (await t.eval(() => S.active && S.active.date)) === '2026-12-22', 'log a past day: the workout is dated that day');
await t.eval(() => { S.active = null; Store.flushActive && Store.flushActive(); Router.back(); }); await wait(400);
/* the + button asks for a date */
await t.eval(() => Router.tab('history')); await wait(300);
await t.page.click('[data-act="hi:add"]'); await wait(450);
ok(await t.eval(() => !!document.querySelector('#overlay-root input[type="date"]')), 'log a past workout: the + button asks for the day');
await t.eval(() => history.back()); await wait(400);
/* Home's week strip uses HistoryUI.day */
await t.eval(() => HistoryUI.day('2026-12-21')); await wait(450);
ok(await t.eval(() => !!document.querySelector('.hi-daysheet .hi-drow')), 'HistoryUI.day: sheet with that day\'s workout');
ok(t.errors.length === 0, 'no console errors: ' + t.errors.join(' | '));
await t.close();
console.log(`${n - fails}/${n} checks passed` + (fails ? ` · ${fails} FAILED` : ''));
process.exit(fails ? 1 : 0);
