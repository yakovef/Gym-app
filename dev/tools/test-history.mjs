// The Log (history, session, HistoryUI.day) and the monthly recap.  node tools/test-history.mjs [dist/file.html]
import { open } from './harness.mjs';
const file = process.argv[2] || 'dist/history.html';
const base = {file, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'};
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if(!c){ fails++; console.log('FAIL  ' + msg); } };
const wait = (t, ms) => t.page.waitForTimeout(ms || 250);
const BAD = /NaN|undefined|Infinity|-0\b|\[object/;
const text = (t, sel) => t.eval((sel) => { const e = document.querySelector(sel); return e ? e.innerText : null; }, sel);
const overflow = (t, sel) => t.eval((sel) => {
  const root = sel ? document.querySelector(sel) : document.documentElement;
  const W = window.innerWidth, out = [];
  if(document.documentElement.scrollWidth > W + 1) out.push('page ' + document.documentElement.scrollWidth);
  (root ? root.querySelectorAll('*') : []).forEach(e => {
    if(e.closest('.chips') || e.closest('.hm-scroll') || e.closest('svg')) return;
    const r = e.getBoundingClientRect();
    if(r.width && (r.right > W + 1 || r.left < -1)) out.push(e.className + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
  });
  return out.slice(0, 5);
}, sel);

/* ---------- demo data ---------- */
{
  const t = await open({seed:'demo', ...base});
  const ids = await t.eval(() => {
    const ss = Calc.sessionsDesc();
    ss[0].place = 'home'; Store.commit();
    return {home: ss[0].id, gym: ss[1].id, homeDate: ss[0].date, n: ss.length, rev: Store.rev};
  });
  await t.eval(() => Router.tab('history')); await wait(t);

  /* list */
  const list = await text(t, '#view');
  ok(/Progress/.test(list) && /December 2026/.test(list), 'list: title and month heading');
  ok(!BAD.test(list), 'list: no NaN/undefined: ' + (list.match(BAD) || [''])[0]);
  ok(await t.eval(() => !!document.querySelector('.pg-segbar .seg.hub button.on')), 'list: the shared strip is there with Log selected');
  ok(await t.eval(() => document.querySelectorAll('.hi-card').length) === 25, 'list: first page is 25 cards');
  ok(await t.eval(() => document.querySelectorAll('.hi-card .hi-tag-home').length) === 1, 'list: one Home tag');
  ok(await t.eval((id) => !!document.querySelector(`.hi-card[data-id="${id}"] .hi-tag-home`), ids.home), 'list: the Home tag is on the home session');
  ok(await t.eval(() => document.querySelectorAll('.hi-mhd .hi-mrecap').length >= 1), 'list: Recap control on month headings');
  ok(await t.eval(() => [...document.querySelectorAll('#view button, #view [data-act]')].filter(b => { const r = b.getBoundingClientRect(); const a = getComputedStyle(b, '::after'), bf = getComputedStyle(b, '::before'); const grow = (s) => s.content !== 'none' && s.position === 'absolute' ? -2 * (parseFloat(s.top) || 0) : 0; return r.height && r.height + Math.max(grow(a), grow(bf)) < 43.5 && !b.closest('svg') && b.tagName !== 'path' && b.tagName !== 'rect'; }).map(b => b.className + ':' + Math.round(b.getBoundingClientRect().height))), 'list: (info) small targets');
  /* lazy loading: scroll to the end loads every card */
  for(let i = 0; i < 8; i++){ await t.eval(() => window.scrollTo(0, document.body.scrollHeight)); await wait(t, 200); }
  ok(await t.eval(() => document.querySelectorAll('.hi-card').length) === ids.n, 'list: scrolling loads all ' + ids.n + ' cards');
  ok(/since Sep 12, 2026/.test(await text(t, '.hi-end') || ''), 'list: end cap');
  await t.eval(() => window.scrollTo(0, 0));

  /* filters */
  const chips = await t.eval(() => [...document.querySelectorAll('#hi-chips .hi-fchip')].map(b => ({v: b.dataset.v, n: +(b.querySelector('.hi-fn') || {}).textContent || 0})));
  ok(chips.length >= 4 && chips[0].v === 'all', 'filters: chips rendered');
  await t.page.click(`#hi-chips .hi-fchip[data-v="${chips[1].v}"]`); await wait(t);
  for(let i = 0; i < 4; i++){ await t.eval(() => window.scrollTo(0, document.body.scrollHeight)); await wait(t, 150); }
  ok(await t.eval(() => document.querySelectorAll('.hi-card').length) === chips[1].n, 'filters: a routine filter shows its ' + chips[1].n + ' workouts');
  await t.eval(() => window.scrollTo(0, 0));
  await t.page.click('#hi-chips .hi-fchip[data-v="bonus"]'); await wait(t);
  ok(await t.eval(() => [...document.querySelectorAll('.hi-card')].every(c => c.querySelector('.hi-tag-rest'))), 'filters: rest-day filter shows only rest-day sessions');
  await t.page.click('.hi-vt button[data-v="cal"]'); await wait(t, 350);
  ok(await t.eval(() => !!document.querySelector('.hi-grid') && document.querySelectorAll('.hi-day').length === 42), 'calendar: grid renders (filtered)');
  await t.page.click('#hi-chips .hi-fchip[data-v="all"]'); await wait(t);

  /* calendar */
  const cal = await text(t, '#hi-body');
  ok(/December 2026/.test(cal) && /Workouts/i.test(cal) && !BAD.test(cal), 'calendar: month, tiles, clean text');
  ok(!/[−-]\d+ vs/.test(cal), 'calendar: no minus-versus figure');
  ok(await t.eval(() => document.querySelectorAll('.hi-day.has:not(.out)').length) === 14, 'calendar: 14 days with a workout in December');
  await t.page.click(`.hi-day[data-date="${ids.homeDate}"]`); await wait(t);
  ok(await t.eval(() => !!document.querySelector('.hi-daylist .hi-card .hi-tag-home')), 'calendar: the day panel card has the Home tag');
  await t.page.click('[data-act="hi:calNav"][data-d="-1"]'); await wait(t, 350);
  ok(/November 2026/.test(await text(t, '.hi-cal-title')), 'calendar: previous month');
  ok(/more than Oct|fewer than Oct|Same as Oct/.test(await text(t, '.hi-msum')), 'calendar: month compared in words');
  await t.page.click('[data-act="hi:calNav"][data-d="-1"]'); await wait(t, 300);
  await t.page.click('[data-act="hi:calNav"][data-d="-1"]'); await wait(t, 300);
  ok(/First month/.test(await text(t, '.hi-msum')), 'calendar: first month says so');
  await t.page.click('[data-act="hi:calNav"][data-d="-1"]'); await wait(t, 300);
  ok(/Before your first workout/.test(await text(t, '#hi-calwrap')), 'calendar: months before the first workout');
  await t.page.click('[data-act="hi:calToday"]'); await wait(t, 300);
  ok(/December 2026/.test(await text(t, '.hi-cal-title')), 'calendar: Today returns');
  ok(await t.eval(() => !!document.querySelector('.hi-calrecap')), 'calendar: recap link');

  /* day sheet */
  await t.eval((d) => HistoryUI.day(d), ids.homeDate); await wait(t, 450);
  ok(await t.eval(() => !!document.querySelector('.hi-daysheet .hi-drow .hi-tag-home')), 'day sheet: Home tag');
  ok(!BAD.test(await text(t, '.hi-daysheet')), 'day sheet: clean text');
  await t.page.click('.hi-daysheet .hi-drow'); await wait(t, 450);
  ok((await t.eval(() => Router.cur().name)) === 'session' && (await t.eval(() => Router.overlays().length)) === 0, 'day sheet: a row opens the session and closes the sheet');

  /* session: home */
  const sh = await text(t, '#view');
  ok(await t.eval(() => !!document.querySelector('.hi-hero .hi-tag-home')), 'session (home): Home tag in the header block');
  ok(!BAD.test(sh), 'session (home): clean text');
  await t.eval((id) => Router.go('session', {id}), ids.gym); await wait(t, 400);
  ok(await t.eval(() => !document.querySelector('.hi-hero .hi-tag-home') && document.querySelectorAll('.hi-exc').length > 0), 'session (gym): no Home tag, exercises listed');
  ok(!BAD.test(await text(t, '#view')), 'session (gym): clean text');
  /* Est. 1RM sheet and "How it felt" */
  await t.page.click('.hi-xf-e1'); await wait(t, 450);
  ok(/Epley/.test(await text(t, '.hi-e1sheet') || ''), 'session: Est. 1RM explainer opens');
  await t.page.click('.hi-e1sheet [data-act="ui:close"]'); await wait(t, 450);
  await t.eval((id) => { const s = Calc.getSession(id); s.rating = 0; s.improved = []; s.notes = ''; Store.commit(); }, ids.gym); await wait(t, 300);
  await t.page.click('#hi-feel'); await wait(t, 450);
  await t.page.click('.hi-fb[data-v="4"]'); await t.page.click('.hi-ichip[data-v="+1 rep"]');
  await t.page.fill('#hi-notes', 'Felt fine'); await wait(t, 100);
  await t.page.click('.hi-fsheet .sheet-ft [data-act="ui:close"]'); await wait(t, 500);
  const sv = await t.eval((id) => { const s = Calc.getSession(id); return {r: s.rating, i: s.improved, n: s.notes}; }, ids.gym);
  ok(sv.r === 4 && sv.i.includes('+1 rep') && sv.n === 'Felt fine', 'session: rating, improved and notes are saved');
  ok(/Felt strong/.test(await text(t, '#hi-feel')), 'session: the card shows the rating');

  /* delete + undo */
  await t.page.click('[data-act="hi:more"]'); await wait(t, 450);
  const opts = await t.eval(() => [...document.querySelectorAll('.sheet.show .choice')].map(b => b.innerText.split('\n')[0]));
  ok(['Edit workout', 'Repeat this workout', 'Save as routine', 'Share', 'Delete workout'].every(x => opts.includes(x)), 'session: the menu keeps edit, repeat, save as routine, share, delete: ' + opts.join('|'));
  await t.eval(() => { const b = [...document.querySelectorAll('.sheet.show .choice')].find(b => /Delete workout/.test(b.innerText)); b.click(); }); await wait(t, 500);
  ok(/Delete this workout/.test(await t.eval(() => document.querySelector('#overlay-root').innerText)), 'delete: asks first');
  await t.eval(() => { const b = [...document.querySelectorAll('#overlay-root button')].find(b => /^Delete workout$/.test(b.innerText.trim())); b.click(); }); await wait(t, 700);
  ok((await t.eval((id) => !Calc.getSession(id) && S.sessions.length, ids.gym)) === ids.n - 1, 'delete: the workout is removed');
  ok(await t.eval((id) => (Router.cur().params || {}).id !== id, ids.gym), 'delete: leaves the deleted workout\'s page');
  const stored = await t.eval(() => { Store.flush(); const raw = localStorage.getItem(STORE_KEY); return raw ? JSON.parse(raw).sessions.length : -1; });
  ok(stored === ids.n - 1, 'delete: saved to storage (' + stored + ')');
  await t.eval(() => { const b = [...document.querySelectorAll('.toast button, [class*="toast"] button')].find(b => /Undo/.test(b.innerText)); if(b) b.click(); }); await wait(t, 600);
  ok((await t.eval((id) => !!Calc.getSession(id) && S.sessions.length, ids.gym)) === ids.n, 'undo: the workout is back');
  const back = await t.eval((id) => { Store.flush(); const s = JSON.parse(localStorage.getItem(STORE_KEY)).sessions.find(x => x.id === id); return s ? s.ex.length : 0; }, ids.gym);
  ok(back > 0, 'undo: restored in storage with its exercises');
  ok(await t.eval(() => Object.keys(localStorage).filter(k => /^gymlog\./.test(k) && k !== 'gymlog.v2' && !k.startsWith(STORE_KEY)).length === 0 && STORE_KEY !== 'gymlog.v2'), 'preview build writes only under its own key');
  ok(t.errors.length === 0, 'demo: no console errors: ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- recap ---------- */
{
  const t = await open({seed:'demo', ...base});
  /* an extra month with a single workout (August), and a gap month before it would be July (nothing) */
  await t.eval(() => {
    const s = deepClone(Calc.sessions()[0]);
    s.id = uid('s'); s.date = '2026-08-20'; s.start = D.parse('2026-08-20').getTime() + 18 * 3600e3; s.end = s.start + 50 * 60e3; s.dur = 3000;
    S.sessions.push(s); Store.commit();
  });
  await t.eval(() => Router.tab('history')); await wait(t);
  /* from the Log's month heading */
  await t.page.click('.hi-mhd .hi-mrecap'); await wait(t, 500);
  let r = await text(t, '.hi-rc-sheet');
  ok(/December 2026/.test(r) && /Still running/.test(r) && /so far/.test(r), 'recap (running month): says it is still running');
  ok(/Workouts/i.test(r) && /Time/i.test(r) && /Volume/i.test(r) && /Records/i.test(r), 'recap: four headline tiles');
  ok(/than Nov 1–23|Same as Nov 1–23/.test(r), 'recap (running month): compared with the same days of November');
  ok(!BAD.test(r) && !/[−-]\d/.test(r.replace(/\d–\d/g, '')), 'recap: clean text, no minus figures: ' + ((r.match(BAD) || r.replace(/\d–\d/g, '').match(/[−-]\d.{0,12}/) || [''])[0]));
  ok(await t.eval(() => !!document.querySelector('.hi-rc-mus .bm svg') && document.querySelectorAll('.hi-rc-mus .bm-m:not(.l0)').length > 4), 'recap: muscle figure with trained muscles');
  ok(await t.eval(() => document.querySelectorAll('.hi-rc-rec').length) === 5 && /Show all/.test(r), 'recap: five records and "Show all"');
  ok(/Biggest improvement/.test(r) && /→|%/.test(r), 'recap: biggest improvement');
  const wk = await t.eval(() => [...document.querySelectorAll('.hi-rc-wk')].map(w => w.querySelector('.hi-rc-wn').textContent));
  ok(wk.length === 3 && await t.eval((wk) => wk.every(x => Grove.STAGE_NAMES.includes(x) || x === 'Not yet'), wk), 'recap (running month): weeks that have begun, with stage names: ' + wk.join(', '));
  ok(await t.eval(() => document.querySelector('[data-act="hi:rcNav"][data-d="1"]').disabled && !document.querySelector('[data-act="hi:rcNav"][data-d="-1"]').disabled), 'recap: next is disabled in the running month');
  await t.page.click('.hi-rc-all'); await wait(t, 200);
  ok(await t.eval(() => document.querySelectorAll('.hi-rc-rec').length > 5 && !document.querySelector('.hi-rc-all')), 'recap: "Show all" expands the records');
  ok((await overflow(t, '.hi-rc-sheet')).length === 0, 'recap: nothing overflows at 390: ' + (await overflow(t, '.hi-rc-sheet')).join(', '));

  /* step back: November (a full month) */
  await t.page.click('[data-act="hi:rcNav"][data-d="-1"]'); await wait(t, 300);
  r = await text(t, '.hi-rc-sheet');
  const nov = await t.eval(() => { const m = Insights.month('2026-11-10'); return {w: m.workouts, pr: m.prCount, weeks: m.weeks.length, prev: m.prev.workouts, days: m.days}; });
  ok(/November 2026/.test(r) && !/Still running/.test(r), 'recap (full month): November, not running');
  ok(new RegExp('You trained on ' + nov.days + ' days in November').test(r), 'recap (full month): the lead sentence');
  ok(await t.eval((n) => document.querySelector('.hi-rc-tile .hi-rc-v').textContent.trim() === String(n), nov.w), 'recap (full month): workouts tile = Insights.month().workouts');
  const dW = nov.w - nov.prev;
  ok(new RegExp(dW > 0 ? dW + ' more than October' : dW < 0 ? (-dW) + ' fewer than October' : 'Same as October').test(r), 'recap (full month): workouts against October in words');
  ok(await t.eval((n) => document.querySelectorAll('.hi-rc-wk').length === n, nov.weeks), 'recap (full month): one tree column per week (' + nov.weeks + ')');
  ok(!BAD.test(r), 'recap (full month): clean text');
  /* step to October, September, then August (one workout), then stop */
  await t.page.click('[data-act="hi:rcNav"][data-d="-1"]'); await wait(t, 250);
  ok(/October 2026/.test(await text(t, '.hi-rc-sheet .sheet-hd')), 'recap: step to October');
  await t.page.click('[data-act="hi:rcNav"][data-d="-1"]'); await wait(t, 250);
  await t.page.click('[data-act="hi:rcNav"][data-d="-1"]'); await wait(t, 250);
  r = await text(t, '.hi-rc-sheet');
  ok(/August 2026/.test(r) && /You trained on 1 day in August/.test(r) && /First month in the log/.test(r), 'recap (one workout): August');
  ok(/WORKOUT\n1\n/i.test(r), 'recap (one workout): singular label and 1');
  ok(!BAD.test(r) && !/Biggest improvement/.test(r), 'recap (one workout): clean, no improvement block');
  ok(await t.eval(() => document.querySelector('[data-act="hi:rcNav"][data-d="-1"]').disabled), 'recap: previous is disabled in the first month');
  await t.page.click('[data-act="hi:rcNav"][data-d="-1"]', {force: true}).catch(() => {}); await wait(t, 150);
  ok(/August 2026/.test(await text(t, '.hi-rc-sheet .sheet-hd')), 'recap: does not step before the first month');
  /* forward again across the gap month? (Aug → Sep has data) and by key */
  await t.page.click('[data-act="hi:rcNav"][data-d="1"]'); await wait(t, 250);
  ok(/September 2026/.test(await text(t, '.hi-rc-sheet .sheet-hd')), 'recap: step forward to September');
  r = await text(t, '.hi-rc-sheet');
  ok(/than August/.test(r), 'recap: September is compared with August');
  await t.eval(() => HistoryUI.recap('2026-10-31')); await wait(t, 250);
  ok(/October 2026/.test(await text(t, '.hi-rc-sheet .sheet-hd')) && (await t.eval(() => document.querySelectorAll('.hi-rc-sheet').length)) === 1, 'recap(key) while open re-uses the sheet');
  /* a record row opens its session */
  await t.page.click('.hi-rc-rec'); await wait(t, 450);
  ok((await t.eval(() => Router.cur().name)) === 'session' && (await t.eval(() => Router.overlays().length)) === 0, 'recap: a record opens its workout');
  /* share as text → clipboard fallback text */
  await t.eval(() => HistoryUI.recap('2026-11-01')); await wait(t, 600);
  const txt = await t.eval(() => new Promise(res => { const o = Files.shareText; Files.shareText = async (x) => { Files.shareText = o; res(x); return 'copied'; }; setTimeout(() => res(''), 3000); document.querySelector('[data-act="hi:rcShare"]').click(); }));
  ok(/^November 2026\n\d+ workouts · /.test(txt) && /Logged with/.test(txt) && !BAD.test(txt), 'recap: share text: ' + txt.split('\n').slice(0, 2).join(' / '));
  await t.eval(() => history.back()); await wait(t, 450);
  /* a month with nothing logged */
  await t.eval(() => { S.sessions = S.sessions.filter(s => s.date.slice(0, 7) !== '2026-10'); Store.commit(); HistoryUI.recap('2026-10-05'); }); await wait(t, 450);
  r = await text(t, '.hi-rc-sheet');
  ok(/Nothing logged in October 2026/.test(r) && await t.eval(() => !document.querySelector('.hi-rc-sheet [data-act="hi:rcShare"]')), 'recap: an empty month has a calm empty state');
  await t.page.click('[data-act="hi:rcNav"][data-d="1"]'); await wait(t, 250);
  r = await text(t, '.hi-rc-sheet');
  ok(/November 2026/.test(r) && /First month|Workouts/i.test(r) && !/than October/.test(r) && !BAD.test(r), 'recap: a month after an empty month shows no comparison');
  ok(t.errors.length === 0, 'recap: no console errors: ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- 360 px ---------- */
{
  const t = await open({seed:'demo', ...base, width: 360, height: 740});
  const id = await t.eval(() => { const ss = Calc.sessionsDesc(); ss[0].place = 'home'; Store.commit(); return ss[0].id; });
  await t.eval(() => Router.tab('history')); await wait(t);
  ok((await overflow(t, '#view')).length === 0, '360: list: ' + (await overflow(t, '#view')).join(', '));
  await t.page.click('.hi-vt button[data-v="cal"]'); await wait(t, 350);
  ok((await overflow(t, '#view')).length === 0, '360: calendar: ' + (await overflow(t, '#view')).join(', '));
  await t.eval((id) => Router.go('session', {id}), id); await wait(t, 400);
  ok((await overflow(t, '#view')).length === 0, '360: session: ' + (await overflow(t, '#view')).join(', '));
  await t.eval(() => HistoryUI.recap('2026-11-01')); await wait(t, 500);
  ok((await overflow(t, '.hi-rc-sheet')).length === 0, '360: recap: ' + (await overflow(t, '.hi-rc-sheet')).join(', '));
  ok(await t.eval(() => [...document.querySelectorAll('.hi-rc-v')].every(e => e.scrollWidth <= e.clientWidth + 1)), '360: recap numbers are not clipped');
  ok(t.errors.length === 0, '360: no console errors: ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- fresh install ---------- */
{
  const t = await open({seed:'fresh', ...base});
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); Router.tab('history'); }); await wait(t, 400);
  const f = await text(t, '#view');
  ok(/No workouts yet/.test(f) && /Start a workout/.test(f) && /Log a past workout/.test(f) && !BAD.test(f), 'fresh: friendly empty Log');
  await t.eval(() => HistoryUI.recap()); await wait(t, 450);
  ok(/Nothing logged yet this month/.test(await text(t, '.hi-rc-sheet') || ''), 'fresh: recap has an empty state');
  ok(await t.eval(() => document.querySelector('[data-act="hi:rcNav"][data-d="-1"]').disabled && document.querySelector('[data-act="hi:rcNav"][data-d="1"]').disabled), 'fresh: nowhere to step');
  await t.eval(() => history.back()); await wait(t, 450);
  await t.eval(() => HistoryUI.day(D.today())); await wait(t, 450);
  ok(/No workout yet today/.test(await text(t, '.hi-daysheet') || ''), 'fresh: day sheet for today');
  await t.eval(() => history.back()); await wait(t, 450);
  await t.eval(() => Router.go('session', {id: 'nope'})); await wait(t, 300);
  ok(/Workout not found/.test(await text(t, '#view')), 'fresh: unknown session id');
  ok(t.errors.length === 0, 'fresh: no console errors: ' + t.errors.join(' | '));
  await t.close();
}

/* ---------- legacy data opens ---------- */
{
  const t = await open({seed:'legacy', ...base});
  await t.eval(() => { Router.tab('history'); }); await wait(t, 400);
  const f = await text(t, '#view');
  ok(!BAD.test(f) && /Progress/.test(f), 'legacy: the Log renders');
  const k = await t.eval(() => (Insights.months() || [])[0] || null);
  if(k){ await t.eval((k) => HistoryUI.recap(k), k); await wait(t, 450); const r = await text(t, '.hi-rc-sheet'); ok(r && !BAD.test(r), 'legacy: recap renders clean'); }
  ok(t.errors.length === 0, 'legacy: no console errors: ' + t.errors.join(' | '));
  await t.close();
}
console.log(`${n - fails}/${n} checks passed` + (fails ? ` · ${fails} FAILED` : ''));
process.exit(fails ? 1 : 0);
