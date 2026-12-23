// Progress (W3 part 1): Overview, Lifts, Body, Muscles and the exercise page.
// Usage: node tools/test-progress.mjs [--file dist/progress.html]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/progress.html';
const BASE = {file: FILE, tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'};
let fail = 0;
const ok = (name, cond, info) => { if(!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined && info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); };
const wait = (t, ms) => t.page.waitForTimeout(ms || 300);
const BAD = /\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b|-0\b(?![.,]\d)/;
const FOREST = /\b(forest|tree|trees|oak|sprout|sapling|grove|blossom|animal|wildlife|seedling)\b/i;
const HYPE = /!|smash|crush|awesome|let’s|let's|killing|beast/i;
const scan = (t) => t.eval(() => {
  const view = document.getElementById('view').innerText + ' ' + [...document.querySelectorAll('.sheet')].map(x => x.innerText).join(' ');
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('#view *, .sheet *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !el.closest('.hm-scroll,.chips'); }).length;
  return {txt: view, over, wide};
});
async function checkScreen(t, name){
  const s = await scan(t);
  ok(name + ': clean text', !BAD.test(s.txt), (s.txt.match(BAD) || [''])[0]);
  ok(name + ': logbook voice (no forest words, no hype)', !FOREST.test(s.txt) && !HYPE.test(s.txt), (s.txt.match(FOREST) || s.txt.match(HYPE) || [''])[0]);
  ok(name + ': no horizontal overflow', s.over <= 0 && s.wide === 0, {over: s.over, wide: s.wide});
}
const closeSheets = async (t) => { await t.eval(() => { const n = Router.overlays().length; for(let i = 0; i < n; i++) history.back(); }); await wait(t, 450); };

/* ------------------------------------------------------------------ demo data */
{
  const t = await open({seed:'demo', ...BASE});
  await t.eval(() => { S.settings.theme = 'day'; Theme.apply({force:true}); });
  await t.eval(() => Router.tab('progress'));
  await wait(t);
  const o = await t.eval(() => ({
    hub: [...document.querySelectorAll('.pg-segbar .seg.hub button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')),
    blocks: ['.pg-week', '.pg-mb .bm', '.pg-ins-list', '.pg-month', '#pg-wk-in .chart', '.pg-heat', '.pg-tot'].map(s => !!document.querySelector(s)),
    order: [...document.querySelectorAll('#pg-body .pg-blk')].map(b => (b.querySelector('.pg-week') && 'week') || (b.querySelector('.pg-mb') && 'muscles') || (b.querySelector('.pg-ins-list') && 'insights') || (b.querySelector('.pg-month') && 'month') || (b.querySelector('#pg-wk-in') && 'weeks') || (b.querySelector('.pg-heat') && 'heat') || '?'),
    ins: document.querySelectorAll('.pg-ins').length, insList: Insights.list(3).length,
    week: document.querySelector('.pg-week-h').innerText.replace(/\s+/g, ' '), goal: Calc.weekGoal(),
    figMuscles: [...new Set([...document.querySelectorAll('.pg-mb .bm-m[data-m]')].map(p => p.dataset.m))].sort(),
    mapIds: BodyMap.muscles.slice().sort(), dataIds: Object.keys(MUSCLES),
    lit: [...new Set([...document.querySelectorAll('.pg-mb .bm-m[data-m]:not(.l0)')].map(p => p.dataset.m))].sort(),
    weekSets: Calc.muscleSets(D.weekStart(D.today()), D.today()),
    chips: [...document.querySelectorAll('.pg-mchip')].map(c => c.innerText.replace(/\s+/g, ' ')),
  }));
  ok('one strip on the face: Overview · Lifts · Body · Log', o.hub.join('|') === 'Overview*|Lifts|Body|Log', o.hub.join('|'));
  ok('overview blocks present', o.blocks.every(Boolean), o.blocks);
  ok('overview order: week, muscles, insights, month, weeks, heat', o.order.join() === 'week,muscles,insights,month,weeks,heat', o.order.join());
  ok('insights: 2–3 cards from Insights.list', o.ins === o.insList && o.ins >= 2 && o.ins <= 3, o.ins);
  ok('this week shows workouts against the goal', o.week === `${o.goal.n} of ${o.goal.goal} workouts`, o.week);
  ok('every figure muscle is tappable and ids line up with the data', o.figMuscles.join() === o.mapIds.join() && o.mapIds.every(m => o.dataIds.includes(m)), o.dataIds.filter(m => !o.mapIds.includes(m)).join(',') + ' have no shape');
  const expectLit = o.mapIds.filter(m => (o.weekSets[m] || 0) > 0);
  ok('figure lights exactly the muscles trained this week', o.lit.join() === expectLit.join(), o.lit.join());
  ok('chips list the trained muscles with their sets', o.chips.length === expectLit.length && o.chips.every(c => /\d/.test(c)), o.chips.join(' | '));
  await checkScreen(t, 'overview (demo)');

  /* week / 4-week switch */
  await t.page.click('.pg-mb [data-act="pg:mb"][data-v="avg4"]');
  await wait(t, 150);
  const a4 = await t.eval(() => {
    const ws = D.weekStart(D.today()), m = Calc.muscleSets(D.add(ws, -28), D.add(ws, -1));
    const exp = BodyMap.muscles.filter(k => (m[k] || 0) > 0).sort();
    return {on: document.querySelector('.pg-mb .seg button.on').dataset.v, lit: [...new Set([...document.querySelectorAll('.pg-mb .bm-m[data-m]:not(.l0)')].map(p => p.dataset.m))].sort(), exp,
      chest: m.chest / 4, chip: (document.querySelector('.pg-mchip[data-m="chest"] b') || {}).textContent, note: document.querySelector('.pg-mb-note').textContent,
      level: (document.querySelector('.pg-mb .bm-m[data-m="chest"]') || {className:{baseVal:''}}).className.baseVal};
  });
  ok('4-week switch: figure shows the average of the last 4 full weeks', a4.on === 'avg4' && a4.lit.join() === a4.exp.join() && Math.abs(parseFloat(a4.chip) - a4.chest) < 0.06, {chip: a4.chip, chest: a4.chest, note: a4.note, level: a4.level});
  await checkScreen(t, 'overview 4-week (demo)');

  /* muscle sheet: a trained muscle (tap on the figure) */
  await t.page.dispatchEvent('.pg-mb .bm-m[data-m="chest"]', 'click');
  await wait(t, 450);
  const sh1 = await t.eval(() => { const s = document.querySelector('.sheet.pg-msheet'); if(!s) return null;
    const ws = D.weekStart(D.today()), wk = Calc.muscleSets(ws, D.today()).chest || 0, avg = (Calc.muscleSets(D.add(ws, -28), D.add(ws, -1)).chest || 0) / 4;
    return {title: s.querySelector('.sheet-hd h3').textContent, nums: [...s.querySelectorAll('.pg-ms-v')].map(x => x.innerText.replace(/\s+/g, ' ')), wk, avg,
      tag: (s.querySelector('.pg-ms-verdict .pg-ms-tag') || {}).textContent, verdict: s.querySelector('.pg-ms-verdict p').textContent,
      last: s.querySelector('.pg-ms-last').innerText.replace(/\s+/g, ' '), ex: s.querySelectorAll('.pg-ms-ex').length, dot: !!s.querySelector('.pg-ms-dot'), text: s.innerText}; });
  ok('muscle sheet opens from the figure (chest)', sh1 && sh1.title === 'Chest', sh1 && sh1.title);
  ok('sheet: sets this week and 4-week average', sh1 && parseFloat(sh1.nums[0]) === Math.round(sh1.wk * 10) / 10 && Math.abs(parseFloat(sh1.nums[1]) - sh1.avg) < 0.06, sh1 && sh1.nums);
  const expTag = sh1 && (sh1.avg > 20 ? 'High' : sh1.avg >= 8 ? 'On target' : sh1.avg > 0 ? 'Low' : 'Not trained');
  ok('sheet: verdict against 8 to 20 in plain words', sh1 && sh1.tag === expTag && /8 to 20/.test(sh1.verdict), sh1 && (sh1.tag + ' · ' + sh1.verdict));
  ok('sheet: exercises that hit it and when it was last trained', sh1 && sh1.ex > 0 && /Last trained .+·/.test(sh1.last) && sh1.dot, sh1 && {ex: sh1.ex, last: sh1.last});
  ok('sheet text clean', sh1 && !BAD.test(sh1.text) && !FOREST.test(sh1.text) && !HYPE.test(sh1.text));
  /* an exercise row opens the exercise page */
  await t.page.click('.sheet.pg-msheet .pg-ms-ex');
  await wait(t, 500);
  ok('sheet: an exercise row opens the exercise page', await t.eval(() => Router.cur().name === 'exercise' && !Router.overlays().length));
  await t.eval(() => Router.back()); await wait(t, 500);

  /* muscle sheet: an untrained muscle (remove everything that hits the calves) */
  await t.eval(() => { for(const s of S.sessions) s.ex = s.ex.filter(e => { const d = Ex.get(e.exId); return d.m !== 'calves' && !(d.m2 || []).includes('calves'); }); Store.commit(); });
  await wait(t, 300);
  await t.page.dispatchEvent('.pg-mb .bm-m[data-m="calves"]', 'click');
  await wait(t, 450);
  const sh2 = await t.eval(() => { const s = document.querySelector('.sheet.pg-msheet'); if(!s) return null;
    return {title: s.querySelector('.sheet-hd h3').textContent, nums: [...s.querySelectorAll('.pg-ms-v')].map(x => x.innerText.replace(/\s+/g, ' ')), tag: (s.querySelector('.pg-ms-verdict .pg-ms-tag') || {}).textContent,
      verdict: s.querySelector('.pg-ms-verdict p').textContent, last: s.querySelector('.pg-ms-last').innerText.replace(/\s+/g, ' '), ex: s.querySelectorAll('.pg-ms-ex').length, none: (s.querySelector('.pg-ms-none') || {}).textContent, dot: !!s.querySelector('.pg-ms-dot'), text: s.innerText}; });
  ok('untrained muscle: sheet says so in plain words', sh2 && sh2.title === 'Calves' && sh2.tag === 'Not trained' && /^0 ?sets/.test(sh2.nums[0]) && /Not trained/.test(sh2.verdict) && sh2.ex === 0 && !!sh2.none && /Not logged yet/.test(sh2.last) && !sh2.dot, sh2 && {nums: sh2.nums, verdict: sh2.verdict, last: sh2.last, none: sh2.none});
  ok('untrained sheet text clean', sh2 && !BAD.test(sh2.text));
  await closeSheets(t);

  /* week by week: workouts / volume */
  await t.page.click('#pg-wk-in [data-act="pg:wk"][data-v="vol"]');
  await wait(t, 150);
  const wk = await t.eval(() => ({on: document.querySelector('#pg-wk-in .seg button.on').dataset.v, bars: document.querySelectorAll('#pg-wk-in .bar-rect').length, kpi: (document.querySelector('#pg-wk-in .pg-ch-kpi') || {}).innerText}));
  ok('week by week switches to volume in place', wk.on === 'vol' && wk.bars >= 4 && /kg|t|lb/.test(wk.kpi || ''), wk);
  await t.page.click('#pg-wk-in [data-act="pg:wk"][data-v="count"]');

  /* month card → recap (a stub in an --only build: it switches to the Log) */
  const mo = await t.eval(() => { const b = document.querySelector('.pg-month'); const m = Insights.month(D.today()); return {key: b.dataset.key, mk: m && m.key, txt: b.innerText.replace(/\s+/g, ' '), w: m && m.workouts}; });
  ok('month card shows the running month from Insights.month', mo.key === mo.mk && mo.txt.includes(String(mo.w)) && /DECEMBER 2026/i.test(mo.txt), mo.txt);
  await t.eval(() => { window.__recap = null; const orig = HistoryUI.recap; HistoryUI.recap = (k) => { window.__recap = k; }; window.__recapOrig = orig; });
  await t.page.click('.pg-month');
  await wait(t, 200);
  ok('month card opens HistoryUI.recap(key)', await t.eval(() => window.__recap) === mo.key);
  await t.eval(() => { HistoryUI.recap = window.__recapOrig; });

  /* insight card action */
  const insAct = await t.eval(() => { const b = document.querySelector('button.pg-ins'); return b ? {act: b.dataset.act, id: b.dataset.id, to: b.dataset.to} : null; });
  if(insAct){
    await t.page.click('button.pg-ins');
    await wait(t, 500);
    const cur = await t.eval(() => ({n: Router.cur().name, p: Router.cur().params}));
    ok('an insight card runs its action', insAct.act === 'ex:open' ? (cur.n === 'exercise' && cur.p.id === insAct.id) : cur.n === insAct.to, {insAct, cur: cur.n});
    await t.eval(() => Router.back()); await wait(t, 500);
  }

  /* heat map cell → the day (HistoryUI.day) */
  const hasCell = await t.eval(() => !!document.querySelector('.pg-heat .hm-c[data-act="pg:day"]'));
  ok('heat map cells of training days are tappable', hasCell);

  /* ---------------- Lifts ---------------- */
  await t.page.click('.pg-segbar [data-v="records"]');
  await wait(t);
  const l = await t.eval(() => ({
    on: document.querySelector('.pg-segbar .seg button.on').textContent, seg: Router.cur().params.seg,
    rows: document.querySelectorAll('.pg-rec').length, used: Calc.usedExIds().filter(id => Calc.records(id).sessions).length,
    flags: [...document.querySelectorAll('.pg-rec .pg-flat')].map(x => x.closest('.pg-rec').dataset.id), expFlags: Calc.usedExIds().filter(id => Insights.plateau(id)),
    trends: document.querySelectorAll('.pg-rec .pg-d').length, kl: document.querySelectorAll('.pg-kl').length, feed: document.querySelectorAll('.pg-pr').length,
    first: document.querySelector('.pg-rec .lr-title').textContent,
  }));
  ok('Lifts face: every lift with its best', l.on === 'Lifts' && l.seg === 'records' && l.rows === l.used && l.rows > 5, {rows: l.rows});
  ok('Lifts: plateau flag on the lifts Insights flags', l.flags.length > 0 && l.flags.slice().sort().join() === l.expFlags.slice().sort().join(), l.flags);
  ok('Lifts: trend arrows, key lifts and recent records', l.trends > 5 && l.kl >= 1 && l.feed === 5, {trends: l.trends, kl: l.kl, feed: l.feed});
  await checkScreen(t, 'lifts (demo)');
  /* search keeps focus and patches only the list */
  await t.page.click('#pg-rec-q');
  await t.page.keyboard.type('squat');
  await wait(t, 150);
  const q = await t.eval(() => ({rows: [...document.querySelectorAll('.pg-rec .lr-title')].map(x => x.textContent), focus: document.activeElement && document.activeElement.id, flags: document.querySelectorAll('.pg-rec .pg-flat').length}));
  ok('search filters the list while typing (focus kept)', q.rows.length >= 1 && q.rows.every(n => /squat/i.test(n)) && q.focus === 'pg-rec-q', q.rows);
  await t.page.keyboard.type('zzz');
  await wait(t, 150);
  ok('search with no match shows a friendly note', await t.eval(() => !!document.querySelector('.pg-noresults') && document.activeElement.id === 'pg-rec-q'));
  await t.page.fill('#pg-rec-q', '');
  await wait(t, 150);
  await t.page.click('[data-act="pg:recSort"][data-v="az"]');
  await wait(t, 150);
  const az = await t.eval(() => [...document.querySelectorAll('.pg-rec .lr-title')].map(x => x.textContent));
  ok('sort A–Z', az.length === l.rows && az.join('|') === az.slice().sort((a, b) => a.localeCompare(b)).join('|') && az[0] !== l.first, az.slice(0, 3));
  ok('plateau flags still shown after sorting', await t.eval(() => document.querySelectorAll('.pg-rec .pg-flat').length) === l.flags.length);
  await t.page.click('[data-act="pg:recSort"][data-v="recent"]');
  await t.page.click('[data-act="pg:feedAll"]');
  await wait(t, 150);
  ok('recent records: show more', await t.eval(() => document.querySelectorAll('.pg-pr').length) > 5);

  /* exercise page with a plateau */
  const flagged = l.expFlags[0], plain = await t.eval(() => Calc.usedExIds().find(id => !Insights.plateau(id) && Ex.type(id) === 'wr' && Calc.series(id).length > 6));
  await t.page.click(`.pg-rec[data-id="${flagged}"]`);
  await wait(t, 500);
  const e1 = await t.eval((id) => { const p = Insights.plateau(id); const n = document.querySelector('.pg-plat'); return {route: Router.cur().name, note: n && n.innerText.replace(/\s+/g, ' '), msg: p.msg, tip: p.tip, chart: !!document.querySelector('.pg-ex-prog .chart svg'), tabs: [...document.querySelectorAll('.pg-ex-tabs button')].map(b => b.textContent)}; }, flagged);
  ok('exercise page with a plateau: note with what is going on and one thing to try', e1.route === 'exercise' && e1.note && e1.note.includes(e1.msg) && e1.note.includes(e1.tip), e1.note);
  ok('exercise page: strength trend chart and tabs', e1.chart && e1.tabs.join() === 'Progress,Records,History,How to');
  await checkScreen(t, 'exercise with plateau');
  for(const tab of ['records', 'history', 'howto']){
    await t.page.click(`.pg-ex-tabs [data-v="${tab}"]`);
    await wait(t, 150);
    const info = await t.eval(() => ({tiles: document.querySelectorAll('.pg-rt').length, rm: document.querySelectorAll('.pg-rm-row.has').length, hist: document.querySelectorAll('.pg-h').length, yt: (document.querySelector('.pg-yt') || {}).href || ''}));
    if(tab === 'records') ok('exercise: best sets and rep records', info.tiles >= 3 && info.rm >= 1, info);
    if(tab === 'history') ok('exercise: history', info.hist >= 6, info.hist);
    if(tab === 'howto') ok('exercise: how-to with a YouTube search link only', /^https:\/\/www\.youtube\.com\/results\?search_query=/.test(info.yt));
    await checkScreen(t, 'exercise tab ' + tab);
  }
  await t.eval(() => Router.back()); await wait(t, 500);
  /* exercise page without a plateau */
  await t.eval((id) => Router.go('exercise', {id}), plain);
  await wait(t, 500);
  ok('exercise page without a plateau: no note', await t.eval(() => !document.querySelector('.pg-plat') && !!document.querySelector('.pg-ex-prog .chart svg')), plain);
  /* more menu: pin / unpin still works */
  const pinnedBefore = await t.eval((id) => (S.pinned || []).includes(id), plain);
  await t.page.click('[data-act="pg:exMore"]');
  await wait(t, 400);
  await t.page.click('.choice >> nth=0');
  await wait(t, 500);
  ok('exercise menu: pin to key lifts', await t.eval((id) => (S.pinned || []).includes(id), plain) !== pinnedBefore);
  await t.eval(() => Router.back()); await wait(t, 500);

  /* ---------------- Body ---------------- */
  await t.page.click('.pg-segbar [data-v="body"]');
  await wait(t);
  const b0 = await t.eval(() => ({on: document.querySelector('.pg-segbar .seg button.on').textContent, n: S.body.length, chart: !!document.querySelector('.pg-bw .chart svg'), goal: !!document.querySelector('.pg-goal'), meas: document.querySelectorAll('.pg-mt').length, entries: document.querySelectorAll('.pg-en').length, bf: !!document.querySelector('.pg-bf')}));
  ok('Body face: bodyweight chart, goal, measurements, entries', b0.on === 'Body' && b0.chart && b0.goal && b0.meas >= 1 && b0.entries >= 1, b0);
  await checkScreen(t, 'body (demo)');
  /* log bodyweight */
  await t.page.click('.pg-logw');
  await wait(t, 450);
  await t.page.fill('#pg-f-w', '80,4');
  await t.page.click('.sheet [data-act="pg:bodySave"]');
  await wait(t, 500);
  const b1 = await t.eval(() => { const e = S.body.find(x => x.date === D.today()); return {n: S.body.length, w: e && e.w, shown: document.querySelector('.pg-bw-v').innerText.replace(/\s+/g, ' '), sheet: Router.overlays().length, stored: JSON.parse(localStorage.getItem(STORE_KEY)).body.some(x => x.date === D.today())}; });
  ok('logging bodyweight: saved (kg, accepts a comma) and shown', b1.n === b0.n + 1 && b1.w === 80.4 && /^80\.4 ?kg/.test(b1.shown) && b1.sheet === 0, b1);
  await t.eval(() => Store.flush());
  ok('logging bodyweight: written to the preview store', await t.eval(() => JSON.parse(localStorage.getItem(STORE_KEY)).body.some(x => x.date === D.today() && x.w === 80.4)));
  /* the BodyUI interface */
  await t.eval(() => BodyUI.logWeight());
  await wait(t, 450);
  ok('BodyUI.logWeight() opens the log sheet (prefilled with today’s entry)', await t.eval(() => { const i = document.querySelector('.sheet #pg-f-w'); return !!i && i.value === '80.4'; }));
  await closeSheets(t);
  /* measurements */
  await t.eval(() => BodyUI.logMeasurements());
  await wait(t, 450);
  await t.page.fill('.sheet [data-mk="waist"]', '86');
  await t.page.click('.sheet [data-act="pg:bodySave"]');
  await wait(t, 500);
  ok('logging measurements', await t.eval(() => { const e = S.body.find(x => x.date === D.today()); return e && e.m && e.m.waist === 86 && e.w === 80.4; }));
  /* edit and delete with undo */
  await t.page.click('.pg-en >> nth=0');
  await wait(t, 450);
  await t.page.click('.sheet [data-act="pg:bodyDel"]');
  await wait(t, 400);
  const afterDel = await t.eval(() => S.body.length);
  await t.page.click('.toast .t-act');
  await wait(t, 300);
  ok('delete an entry, then undo', afterDel === b1.n - 1 && await t.eval(() => S.body.length) === b1.n);
  /* goal sheet */
  await t.page.click('[data-act="pg:goal"]');
  await wait(t, 450);
  await t.page.fill('#pg-g-t', '79');
  await t.page.click('.sheet [data-act="pg:goalSave"]');
  await wait(t, 500);
  ok('goal weight: saved', await t.eval(() => S.goals.some(g => g.type === 'bw' && g.target === 79 && !g.doneAt)));
  /* range switch patches the chart */
  await t.page.click('[data-act="pg:bodyRange"][data-v="all"]');
  await wait(t, 150);
  ok('body chart range switch', await t.eval(() => document.querySelector('.pg-bw-chart .seg button.on').dataset.v === 'all' && !!document.querySelector('#pg-bw-ch svg')));

  /* ---------------- pushed pages ---------------- */
  for(const [route, title] of [['records', 'Records'], ['body', 'Body'], ['muscles', 'Muscles']]){
    await t.eval((r) => { Router.tab('home'); Router.go(r); }, route);
    await wait(t, 450);
    const p = await t.eval(() => ({title: (document.querySelector('.hdr-title') || {}).textContent, back: !!document.querySelector('.hdr [data-act="nav:back"]'), len: document.getElementById('view').innerText.length, tab: (document.querySelector('#tabbar .tab.active') || {dataset:{}}).dataset.tab}));
    ok(`route ${route} works as a pushed page`, p.title === title && p.back && p.len > 200, p);
    await checkScreen(t, 'page ' + route);
    if(route === 'muscles'){
      const m = await t.eval(() => ({rows: document.querySelectorAll('.pg-mrow').length, fig: !!document.querySelector('.pg-mb .bm')}));
      ok('muscles page: figure and all 13 muscles', m.rows === 13 && m.fig, m);
      await t.page.click('[data-act="pg:musc"][data-v="last"]'); await wait(t, 200);
      const tags = await t.eval(() => [...document.querySelectorAll('.pg-mrow .pg-ms-tag')].map(x => x.textContent));
      ok('muscles page: last week shows on target / low / high', tags.length > 0 && tags.every(x => ['On target', 'Low', 'High'].includes(x)), [...new Set(tags)]);
      await t.page.click('[data-act="pg:musc"][data-v="avg4"]'); await wait(t, 200);
      await checkScreen(t, 'page muscles 4-week');
      await t.page.click('.pg-mrow >> nth=0'); await wait(t, 450);
      ok('muscles page: a row opens the muscle sheet', await t.eval(() => !!document.querySelector('.sheet.pg-msheet')));
      await closeSheets(t);
    }
    await t.eval(() => Router.back()); await wait(t, 450);
    ok(`back from ${route}`, await t.eval(() => Router.cur().name === 'home'));
  }
  /* deep link with a seg */
  await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(t);
  ok('progress {seg: body} opens the Body face', await t.eval(() => document.querySelector('.pg-segbar .seg button.on').textContent === 'Body' && !!document.querySelector('.pg-bw')));

  /* storage: nothing outside the preview prefix was written */
  const keys = await t.eval(() => ({key: STORE_KEY, all: Object.keys(localStorage)}));
  const seedKeys = ['gymlog.v2', '__seeded'];
  const foreign = keys.all.filter(k => !k.startsWith(keys.key) && !seedKeys.includes(k));
  ok('storage: only keys under STORE_KEY were created', foreign.length === 0 && keys.key !== 'gymlog.v2', {key: keys.key, foreign});
  ok('no console errors (demo)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}

/* ------------------------------------------------------------------ a week with nothing logged yet */
{
  const t = await open({seed:'demo', ...BASE, now:'2026-12-27T08:00:00+02:00'});
  await t.eval(() => { S.settings.theme = 'day'; Theme.apply({force:true}); Router.tab('progress'); });
  await wait(t, 500);
  const w = await t.eval(() => ({h: document.querySelector('.pg-week-h').innerText.replace(/\s+/g, ' '), d: document.querySelectorAll('.pg-week .pg-d').length, foot: (document.querySelector('.pg-week .pg-foot') || {}).textContent,
    lit: document.querySelectorAll('.pg-mb .bm-m[data-m]:not(.l0)').length, rest: (document.querySelector('.pg-mb-rest') || {}).textContent}));
  ok('empty week: 0 of the target, no falling arrows, a plain note', /^0 of \d workouts?$/.test(w.h) && w.d === 0 && /Nothing logged this week yet/.test(w.foot || ''), w);
  ok('empty week: the figure rests and says so', w.lit === 0 && /No sets logged this week yet/.test(w.rest || ''), w.rest);
  await checkScreen(t, 'overview (empty week)');
  ok('no console errors (empty week)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}

/* ------------------------------------------------------------------ pounds */
{
  const t = await open({seed:'demo', ...BASE});
  await t.eval(() => { S.settings.theme = 'night'; S.settings.units = 'lb'; Store.commit(); Theme.apply({force:true}); Router.tab('progress'); });
  await wait(t, 500);
  await checkScreen(t, 'overview (lb)');
  ok('lb: volume in lb', await t.eval(() => /lb/.test(document.querySelector('.pg-wk-grid').innerText)));
  await t.eval(() => Router.tab('progress', {seg:'records'})); await wait(t);
  await checkScreen(t, 'lifts (lb)');
  await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(t);
  await checkScreen(t, 'body (lb)');
  ok('no console errors (lb)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}

/* ------------------------------------------------------------------ fresh install */
{
  const t = await open({seed:'fresh', ...BASE});
  await t.eval(() => { S.profile.onboarded = true; S.settings.theme = 'day'; Theme.apply({force:true}); Router.tab('progress'); });
  await wait(t, 500);
  for(const seg of ['overview', 'records', 'body']){
    await t.eval((s) => Router.tab('progress', {seg: s}), seg);
    await wait(t);
    const f = await t.eval(() => ({svgAxes: document.querySelectorAll('#view .chart svg').length, empty: !!document.querySelector('#view .empty, #view .pg-bw-empty'), hub: document.querySelectorAll('.pg-segbar .seg.hub button').length, txt: document.getElementById('pg-body').innerText.replace(/\s+/g, ' ').slice(0, 90)}));
    ok(`fresh ${seg}: friendly empty state, no empty chart, strip present`, f.svgAxes === 0 && f.empty && f.hub === 4, f.txt);
    await checkScreen(t, 'fresh ' + seg);
  }
  for(const route of ['records', 'body', 'muscles']){
    await t.eval((r) => { Router.tab('home'); Router.go(r); }, route);
    await wait(t, 450);
    const f = await t.eval(() => ({axes: document.querySelectorAll('#view .chart svg').length, len: document.getElementById('view').innerText.length}));
    ok(`fresh page ${route}: no empty chart`, f.axes === 0 && f.len > 40, f);
    await checkScreen(t, 'fresh page ' + route);
  }
  /* an unknown exercise id and an exercise with no history */
  await t.eval(() => { Router.tab('home'); Router.go('exercise', {id:'bench_bb'}); }); await wait(t, 450);
  ok('fresh: exercise without history opens on the how-to', await t.eval(() => !document.querySelector('#view .chart svg') && document.querySelector('.pg-ex-tabs button.on').dataset.v === 'howto'));
  await checkScreen(t, 'fresh exercise');
  await t.eval(() => { Router.tab('home'); Router.go('exercise', {id:'nope_nope'}); }); await wait(t, 450);
  ok('unknown exercise: friendly screen', await t.eval(() => /not found/i.test(document.getElementById('view').innerText)));
  /* first weigh-in on a fresh install */
  await t.eval(() => Router.tab('progress', {seg:'body'})); await wait(t);
  await t.page.click('.pg-bw-empty [data-act="pg:logW"]'); await wait(t, 450);
  await t.page.fill('#pg-f-w', '75.5');
  await t.page.click('.sheet [data-act="pg:bodySave"]'); await wait(t, 500);
  ok('fresh: first weigh-in shows the number, one point, no trend claims', await t.eval(() => S.body.length === 1 && Math.abs(U.toDisp(S.body[0].w) - 75.5) < 0.01 && /75\.5/.test(document.querySelector('.pg-bw-v').innerText) && document.querySelectorAll('.pg-bw .chart .dot').length === 1));
  await checkScreen(t, 'fresh body after first weigh-in');
  /* one workout logged: overview with very little data */
  await t.eval(() => {
    const d = D.today();
    S.sessions.push({id:'t1', tplId:null, name:'Test', date:d, start:Date.now() - 3600e3, end:Date.now() - 600e3, dur:3000, ex:[{exId:'bench_bb', sets:[{w:60, r:8, k:'n'}, {w:60, r:7, k:'n'}]}, {exId:'run', sets:[{d:3, t:1200, k:'n'}]}], notes:'', rating:0, improved:[]});
    Store.commit(); Router.tab('progress', {seg:'overview'});
  });
  await wait(t, 500);
  const one = await t.eval(() => ({week: document.querySelector('.pg-week-h').innerText.replace(/\s+/g, ' '), ins: document.querySelectorAll('.pg-ins').length, month: !!document.querySelector('.pg-month'), extra: (document.querySelector('.pg-mb-extra') || {}).innerText, lit: [...new Set([...document.querySelectorAll('.pg-mb .bm-m[data-m]:not(.l0)')].map(p => p.dataset.m))].sort().join()}));
  ok('first workout: overview fills in (week, muscles, month), no insights yet', /^1 of \d workouts?$/.test(one.week) && one.ins === 0 && one.month && one.lit === 'chest,shoulders,triceps', one);
  ok('muscle ids without a shape (cardio) are listed under the figure', /Cardio/.test(one.extra || ''), one.extra);
  await checkScreen(t, 'overview after first workout');
  await t.page.click('.pg-mb [data-act="pg:mb"][data-v="avg4"]'); await wait(t, 150);
  ok('first week: the 4-week view says the average comes later', await t.eval(() => /after your first full week/.test(document.querySelector('.pg-mb-note').textContent)));
  await t.page.dispatchEvent('.pg-mb .bm-m[data-m="chest"]', 'click'); await wait(t, 450);
  const sh = await t.eval(() => { const s = document.querySelector('.sheet.pg-msheet'); return s ? {nums: [...s.querySelectorAll('.pg-ms-v')].map(x => x.innerText.replace(/\s+/g, ' ')), tag: !!s.querySelector('.pg-ms-verdict .pg-ms-tag'), verdict: s.querySelector('.pg-ms-verdict p').textContent, text: s.innerText} : null; });
  ok('first week: muscle sheet gives no verdict on a running week', sh && /^2 ?sets/.test(sh.nums[0]) && sh.nums[1] === '—' && !sh.tag && /8 to 20/.test(sh.verdict) && !BAD.test(sh.text), sh && {nums: sh.nums, verdict: sh.verdict});
  await closeSheets(t);
  await t.eval(() => Router.tab('progress', {seg:'records'})); await wait(t);
  await checkScreen(t, 'lifts after first workout');
  ok('no console errors (fresh)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}

/* ------------------------------------------------------------------ legacy data + 360 px */
{
  const t = await open({seed:'legacy', ...BASE, width: 360, height: 740});
  await t.eval(() => { S.settings.theme = 'twilight'; Theme.apply({force:true}); });
  for(const seg of ['overview', 'records', 'body']){
    await t.eval((s) => Router.tab('progress', {seg: s}), seg);
    await wait(t, 400);
    await checkScreen(t, 'legacy 360 ' + seg);
  }
  ok('no console errors (legacy, 360)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}
{
  const t = await open({seed:'demo', ...BASE, width: 360, height: 740});
  await t.eval(() => { S.settings.theme = 'golden'; Theme.apply({force:true}); });
  for(const seg of ['overview', 'records', 'body']){
    await t.eval((s) => Router.tab('progress', {seg: s}), seg);
    await wait(t, 400);
    await checkScreen(t, 'demo 360 ' + seg);
  }
  await t.eval(() => { Router.go('muscles'); }); await wait(t, 400);
  await checkScreen(t, 'demo 360 muscles');
  await t.page.click('.pg-mrow >> nth=0'); await wait(t, 450);
  await checkScreen(t, 'demo 360 muscle sheet');
  ok('no console errors (demo, 360)', t.errors.length === 0, t.errors.slice(0, 3));
  await t.close();
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
