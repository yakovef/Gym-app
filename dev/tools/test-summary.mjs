// Functional checks for the summary screen (W5): the growth moment, the logbook part, edits, the share card.
// Usage: node tools/test-summary.mjs            (SU_FILE=dist/summary-full.html to run against the full app)
import fs from 'fs';
import path from 'path';
import { start, addSession, keepFirst, go, wait, saveBlob, check, failures, ROOT, FILE } from './test-summary-lib.mjs';

const TODAY = '2026-12-23';
const allErrors = [];
const close = async (t, label, allow) => {
  const errs = t.errors.filter(e => !(allow && allow.test(e)));
  if (errs.length) allErrors.push(label + ': ' + JSON.stringify(errs).slice(0, 700));
  await t.close();
};
/* record what the summary asks of the scene engine */
const spy = (t) => t.eval(() => {
  window.__f = { mounts: [], grows: [], updates: [], destroyed: 0, pngs: 0 };
  const orig = Forest.mount;
  Forest.mount = (host, opts) => {
    const c = orig(host, opts);
    const plain = JSON.parse(JSON.stringify(opts, (k, v) => (typeof v === 'function' || k === 'sky' ? undefined : v)));
    __f.mounts.push({ cls: host.className, opts: plain, at: performance.now() });
    const g = c.grow, u = c.update, d = c.destroy, p = c.toPNG;
    c.grow = (...a) => { __f.grows.push({ a, at: performance.now() }); return g(...a); };
    c.update = (o) => { __f.updates.push(Object.keys(o || {})); return u(o); };
    c.toPNG = (...a) => { __f.pngs++; return p(...a); };
    c.destroy = () => { __f.destroyed++; return d(); };
    return c;
  };
});
const moment = (t) => t.eval(() => {
  const q = (s) => { const el = document.querySelector(s); return el ? el.innerText.trim() : null; };
  return { eyebrow: q('.su-eyebrow'), title: q('.su-line'), sub: q('.su-week'), lines: [...document.querySelectorAll('.su-xl')].map(e => e.innerText.replace(/\s+/g, ' ').trim()),
    bars: [...document.querySelectorAll('.su-dots i')].map(e => (e.classList.contains('on') ? 1 : 0) + (e.classList.contains('new') ? 'n' : '')).join(''),
    cls: document.querySelector('.su') ? document.querySelector('.su').className : null };
});
const pageOk = (t) => t.eval(() => {
  const txt = document.getElementById('view').innerText;
  const bad = (txt.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b|-0\b(?![.,]\d)/g) || []).slice(0, 3);
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('#view *')].filter(el => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.fo-scene'); }).slice(0, 3).map(el => el.tagName + '.' + el.className);
  const small = [...document.querySelectorAll('#view button, #su-bar button')].filter(b => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5); }).map(b => (b.dataset.act || b.className) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height));
  return { bad, over, wide, small };
});
const stored = (t) => t.eval(() => JSON.parse(localStorage.getItem(STORE_KEY)));

/* ---------- 0 · static: colours come from tokens only ---------- */
{
  const css = fs.readFileSync(path.join(ROOT, 'parts/46-summary.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const hex = css.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  const rgb = (css.match(/rgba?\([^)]*\)/g) || []).filter(x => !/^rgba\((0,\s*0,\s*0|255,\s*255,\s*255),/.test(x));
  check('css: no hex colours', hex.length === 0, hex);
  check('css: rgba() only as a black/white scrim', rgb.length === 0, rgb);
  const cls = (css.match(/\.[a-zA-Z][\w-]*/g) || []).filter(c => !/^\.(su\b|su-|card|section-hd|chip|chips|btn|lr-|lrow|bm\b|empty|sheet-body|tabbar|no-tabbar|kbd-open|ellipsis|on\b|new\b|done\b|ok\b|has\b|gold\b|up\b|down\b|flat\b|pr\b|ci\b|grow\b|\d)/.test(c));
  check('css: only su-prefixed classes are defined (core ones only scoped)', cls.length === 0, [...new Set(cls)]);
  const js = fs.readFileSync(path.join(ROOT, 'parts/46-summary.js'), 'utf8');
  check('js: no console.log / alert / confirm / literal storage key', !/console\.log|\balert\(|\bconfirm\(|\bprompt\(|gymlog\.v2|toISOString/.test(js.replace(/UI\.(confirm|prompt|alert)\(/g, '')));
  check('js: is one IIFE', /^\s*(\/\*[\s\S]*?\*\/\s*)?\(\(\) => \{\s*'use strict';/.test(js) && /\}\)\(\);\s*$/.test(js));
  const acts = [...new Set((js.match(/data-(?:act|input|change)="([^"$]+)"/g) || []).map(x => x.split('"')[1]))].filter(a => !/^(su:|ex:open|ui:close|nav:)/.test(a));
  check('js: every action is su-prefixed (or a core one)', acts.length === 0, acts);
}

/* ---------- 1 · the growth moment: before → grow → words ---------- */
{
  const t = await start({ phase: 'day' });
  await spy(t);
  const v2 = await t.eval(() => localStorage.getItem('gymlog.v2'));
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  const g = await t.eval((id) => Grove.growth(id), id);
  check('case: 2nd workout of the week grows sprout → sapling', g.grew && g.fromStage === 1 && g.toStage === 2, g);
  await go(t, { id, ach: [] });
  await wait(t, 300);
  let f = await t.eval(() => __f);
  const m0 = f.mounts[0];
  const wkBefore = m0 && m0.opts.weeks.find(w => w.key === g.weekKey);
  check('scene mounted once, into the summary', f.mounts.length === 1 && /su-art-in/.test(m0.cls));
  check('scene shows the week BEFORE the workout', wkBefore && wkBefore.stage === g.fromStage, wkBefore);
  check('nothing grows in the first 300 ms', f.grows.length === 0);
  const hidden = await t.eval(() => getComputedStyle(document.querySelector('.su-line')).opacity);
  check('the line waits for the tree', Number(hidden) < 0.1, hidden);
  const scenePx = await t.eval(() => { const r = document.querySelector('.su-scene').getBoundingClientRect(); return [r.height, innerHeight, r.width, innerWidth]; });
  check('scene is about 38 % of the screen, edge to edge', Math.abs(scenePx[0] / scenePx[1] - 0.38) < 0.03 && scenePx[2] === scenePx[3], scenePx);
  await wait(t, 3300);
  f = await t.eval(() => __f);
  check('grow(weekKey, from, to) called once with Grove.growth values', f.grows.length === 1 && f.grows[0].a[0] === g.weekKey && f.grows[0].a[1] === g.fromStage && f.grows[0].a[2] === g.toStage, f.grows);
  const stageNow = await t.eval((k) => Grove.week(k).stage, g.weekKey);
  check('after it the week tree is at its real stage', stageNow === g.toStage);
  const m = await moment(t);
  check('line: "This week’s tree is a sapling now"', m.title === 'This week’s tree is a sapling now', m);
  check('sub: "2 of 4 this week", bars 2 of 4 with the new one marked', m.sub === '2 of 4 this week' && m.bars === '11n00', m);
  check('eyebrow says the workout is saved', /^WORKOUT SAVED$/i.test(m.eyebrow), m.eyebrow);
  check('no extra line without a level-up or an animal', m.lines.length === 0, m.lines);
  const vis = await t.eval(() => getComputedStyle(document.querySelector('.su-line')).opacity);
  check('the line is visible after the growth', Number(vis) === 1, vis);
  const ok = await pageOk(t);
  check('no NaN/undefined, no overflow, targets ≥ 44 px', !ok.bad.length && ok.over <= 0 && !ok.wide.length && !ok.small.length, ok);
  check('no modal, no confetti', await t.eval(() => !document.querySelector('#overlay-root .sheet, #overlay-root .dialog, .confetti, canvas.confetti')));

  /* logbook part */
  const log = await t.eval((id) => {
    const s = Calc.getSession(id), st = Calc.sstats(s);
    const cells = [...document.querySelectorAll('.su-st')].map(c => c.innerText.replace(/\s+/g, ' ').trim());
    const prs = [...document.querySelectorAll('.su-pr')].map(c => c.innerText.replace(/\s+/g, ' ').trim());
    const load = {}, prim = {};
    s.ex.forEach(e => { const t = Ex.type(e.exId); const n = e.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t)).length; Ex.muscles(e.exId).forEach((m, i) => { load[m] = (load[m] || 0) + (i ? 0.5 : 1) * n; }); const m0 = Ex.muscles(e.exId)[0]; prim[m0] = (prim[m0] || 0) + n; });
    const max = Math.max(...Object.values(load));
    const expectLevels = Object.keys(load).filter(m => BodyMap.has(m)).map(m => BodyMap.level(load[m] / max)).sort().join('');
    const figLevels = [...new Set([...document.querySelectorAll('.su-mus .bm-m')].map(p => (p.getAttribute('class').match(/\bl([1-5])\b/) || [])[1]).filter(Boolean))].sort().join('');
    return { st, cells, prs, prCount: (Calc.prMap().bySession[id] || []).length, mus: [...document.querySelectorAll('.su-mus-list li')].map(li => li.innerText.replace(/\s+/g, ' ').trim()),
      prim: Object.keys(prim).sort((a, b) => prim[b] - prim[a]).map(m => Ex.muscleName(m) + ' ' + prim[m] + ' sets'), expectLevels: [...new Set(expectLevels)].join(''), figLevels,
      exRows: document.querySelectorAll('.su-ex').length, exN: s.ex.length, head: document.querySelector('.su-head').innerText.replace(/\s+/g, ' ').trim(), hd: [...document.querySelectorAll('.su-log .section-hd h2')].map(h => h.innerText) };
  }, id);
  check('numbers: time, volume, sets, records', /^Time 58 ?min$/i.test(log.cells[0]) && /^Volume [\d,.]+ ?kg$/i.test(log.cells[1]) && log.cells[2].toLowerCase() === 'sets ' + log.st.sets && log.cells[3].toLowerCase() === 'records ' + log.st.prs, log.cells);
  check('records: one row per lift, each record with what it beat', log.prs.length === log.st.prs && log.prs.every(r => /was [\d.,]+ ?(kg|lb|reps?)/.test(r)), log.prs.slice(0, 2));
  check('muscle figure: primary 1 / secondary 0.5, normalised (levels match)', log.figLevels === log.expectLevels && log.figLevels.includes('5'), [log.figLevels, log.expectLevels]);
  check('muscle list: primary sets per muscle', JSON.stringify(log.mus) === JSON.stringify(log.prim.slice(0, 5)), [log.mus, log.prim]);
  check('order: records, muscles, feel, exercises, up next', /new record/.test(log.hd[0]) && log.hd[1] === 'Muscles worked' && log.hd[2] === 'How did it feel?' && log.hd[3] === 'Exercises', log.hd);
  check('every exercise is listed', log.exRows === log.exN);
  check('header: name, workout number, date', /Chest \+ Triceps Workout 64 · Wednesday, December 23/.test(log.head), log.head);

  /* edits patch the saved session */
  const ta0 = await t.page.$('#su-notes');
  await t.page.click('.su-feel[data-v="4"]');
  await t.page.click('.su-chip-b[data-v="+weight"]');
  await t.page.fill('#su-notes', 'Slept well, felt strong');
  await wait(t, 900);
  let st = await stored(t);
  let ss = st.sessions.find(x => x.id === id);
  check('rating, "what improved" and notes are saved to storage', ss && ss.rating === 4 && ss.improved.includes('+weight') && ss.notes === 'Slept well, felt strong', ss && [ss.rating, ss.improved, ss.notes]);
  check('typing did not re-render the screen', await t.eval((el) => el.isConnected && document.getElementById('su-notes') === el, ta0));
  check('scene was not re-mounted by the edits', (await t.eval(() => __f.mounts.filter(m => /su-art-in/.test(m.cls)).length)) === 1);
  await t.page.click('.su-feel[data-v="4"]');
  await wait(t, 100);
  check('tapping the rating again clears it', (await t.eval((id) => Calc.getSession(id).rating, id)) === 0);
  /* a note typed just before the app goes to the background is kept */
  await t.page.fill('#su-notes', 'Last second note');
  await t.eval(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  st = await stored(t); ss = st.sessions.find(x => x.id === id);
  check('a note typed right before backgrounding is written at once', ss.notes === 'Last second note', ss.notes);
  await t.eval(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); });

  /* preview safety */
  const keys = await t.eval(() => Object.keys(localStorage));
  check('storage: only gymlog.next* keys are written', keys.every(k => /^gymlog\.next/.test(k) || k === 'gymlog.v2' || k === '__seeded'), keys);
  check('storage: the live app’s data is untouched', (await t.eval(() => localStorage.getItem('gymlog.v2'))) === v2);

  /* more options */
  await t.page.click('[data-act="su:more"]'); await wait(t, 400);
  const opts = await t.eval(() => [...document.querySelectorAll('#overlay-root .sheet button, #overlay-root .dialog button')].map(b => b.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean));
  check('more: edit workout, save image, share as text', opts.some(o => /^Edit workout/.test(o)) && opts.some(o => /^Save image/.test(o)) && opts.some(o => /^Share as text/.test(o)), opts);
  await t.eval(() => history.back()); await wait(t, 500);

  /* leave: the scene is destroyed, the bar is gone */
  await t.page.click('#su-bar [data-act="su:done"]'); await wait(t, 500);
  await wait(t, 300);
  const after = await t.eval(() => ({ route: Router.cur().name, destroyed: __f.destroyed, mounts: __f.mounts.length, scenes: document.querySelectorAll('.su .fo-scene, .su-shot').length, bar: !!document.getElementById('su-bar'), cls: document.body.classList.contains('su-on') }));
  check('Done goes home; scene controller destroyed; bar removed', after.route === 'home' && after.destroyed === after.mounts && after.scenes === 0 && !after.bar && !after.cls, after);

  /* coming back: the moment does not replay */
  await go(t, { id, ach: [] }); await wait(t, 500);
  const again = await t.eval(() => ({ cls: document.querySelector('.su').className, grows: __f.grows.length, op: getComputedStyle(document.querySelector('.su-line')).opacity, last: __f.mounts[__f.mounts.length - 1].opts.weeks.slice(-1)[0].stage }));
  check('second view: end state at once, no second growth', !/su-live/.test(again.cls) && again.grows === 1 && Number(again.op) === 1 && again.last === g.toStage, again);
  /* leaving in the middle of a moment: nothing fires later */
  const id2 = await addSession(t, { date: TODAY, time: '11:30' });
  await go(t, { id: id2, ach: [] }); await wait(t, 200);
  await t.eval(() => Router.tab('home')); await wait(t, 1800);
  const mid = await t.eval(() => ({ grows: __f.grows.length, destroyed: __f.destroyed, mounts: __f.mounts.length, scenes: document.querySelectorAll('.su .fo-scene, .su-shot').length }));
  check('leaving before the growth: no late grow(), scene destroyed', mid.grows === 1 && mid.destroyed === mid.mounts && mid.scenes === 0, mid);
  await close(t, 'grow');
}

/* ---------- 2 · the week is completed: full-grown; an animal; a non-animal id is ignored ---------- */
{
  const t = await start({ phase: 'night' });
  await spy(t);
  await addSession(t, { date: '2026-12-20', time: '09:00' });
  await addSession(t, { date: '2026-12-22', time: '18:00' });
  const id = await addSession(t, { date: TODAY, time: '10:30' });
  await t.eval(() => { S.achievements.perfect_week = S.achievements.perfect_week || Date.now(); S.achievements.streak_4 = Date.now(); Store.commit(); });
  const wild = await t.eval(() => Grove.wildlife());
  await go(t, { id, ach: ['streak_4', 'volume_100t', 'no_such_badge', 'streak_4'] });
  await wait(t, 300);
  const f0 = await t.eval(() => __f.mounts[0].opts);
  check('before: the new animal is not in the scene yet', !f0.wildlife.includes('woodpecker') && wild.includes('woodpecker'), f0.wildlife);
  await wait(t, 3200);
  const m = await moment(t);
  check('line: "This week’s tree is full-grown" · 4 of 4', m.title === 'This week’s tree is full-grown' && m.sub === '4 of 4 this week' && m.bars === '1111n', m);
  check('one line for the animal, other ids ignored, no duplicate', m.lines.length === 1 && /^A woodpecker moved in · 4 full weeks in a row$/.test(m.lines[0]), m.lines);
  const f = await t.eval(() => __f);
  check('grow 3 → 4, then the scene settles on the present (animal in)', f.grows.length === 1 && f.grows[0].a[1] === 3 && f.grows[0].a[2] === 4 && f.updates.some(u => u.includes('wildlife')), [f.grows, f.updates]);
  check('settling is a cross-fade (still picture over the redraw), then removed', f.pngs === 1 && !(await t.eval(() => document.querySelector('.su-ghost'))));
  const ok = await pageOk(t);
  check('full-week page is clean', !ok.bad.length && ok.over <= 0 && !ok.wide.length, ok);
  await close(t, 'full');
}

/* ---------- 3 · level-up ---------- */
{
  const t = await start({ phase: 'golden' });
  await spy(t);
  let n = 30;
  while (n > 5 && (await t.eval((n) => { const ss = Calc.sessions().slice(0, n); let p = 0; ss.forEach(s => { p += Calc.counts(s) ? 1 : 0.5; }); return p; }, n)) >= 25) n--;
  await keepFirst(t, n);
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  const g = await t.eval((id) => Grove.growth(id), id);
  check('case: this workout levels the oak up', g.levelUp && g.levelAfter.n === g.levelBefore.n + 1, [g.levelBefore.name, g.levelAfter.name]);
  await go(t, { id, ach: [] });
  await wait(t, 300);
  const f0 = await t.eval(() => __f.mounts[0].opts.level);
  check('before: the oak is at its old stage', f0 === g.levelBefore.n, f0);
  await wait(t, 3600);
  const m = await moment(t);
  check('one short line for the level', m.lines.length === 1 && m.lines[0] === 'The oak reached a new stage: ' + g.levelAfter.name.toLowerCase(), m.lines);
  check('line for the week: a new tree came up', m.title === 'A new tree came up this week' && m.sub === '1 of 4 this week', m);
  const f = await t.eval(() => __f);
  check('after: the scene was brought to the new level', f.updates.some(u => u.includes('level')), f.updates);
  await close(t, 'levelup');
}

/* ---------- 4 · light session, 5th workout of a full week, a past week ---------- */
{
  const t = await start({ phase: 'twilight' });
  await spy(t);
  const id = await addSession(t, { date: TODAY, time: '08:00', bonus: true, place: 'home' });
  const g = await t.eval((id) => Grove.growth(id), id);
  await go(t, { id, ach: [] });
  await wait(t, 2300);
  let m = await moment(t);
  check('light session: no tree grows, one kind line', !g.grew && m.title === 'An easy day, and the oak still grew a little' && m.sub === '1 of 4 this week' && m.bars === '1000', [g.grew, m]);
  check('light session: grow() is not called', (await t.eval(() => __f.grows.length)) === 0);
  check('light session: tags say so', await t.eval(() => /Light session/.test(document.querySelector('.su-tags').innerText) && /Home/.test(document.querySelector('.su-tags').innerText)));
  check('light session: no word of reproach', !/miss|only|should|fail|behind|lost/i.test(await t.eval(() => document.querySelector('.su-top').innerText)));
  for (const d of ['2026-12-20', '2026-12-22']) await addSession(t, { date: d, time: '09:00' });
  await addSession(t, { date: TODAY, time: '07:00' });
  const id5 = await addSession(t, { date: TODAY, time: '11:00' });
  await go(t, { id: id5, ach: [] }); await wait(t, 1500);
  m = await moment(t);
  check('5th workout of a full week: "The oak grew a little" · 5 workouts this week', m.title === 'The oak grew a little' && m.sub === '5 workouts this week' && m.bars === '1111', m);
  const idOld = await addSession(t, { date: '2026-11-30', time: '18:00' });       /* logged for a past day */
  await go(t, { id: idOld, ach: [] }); await wait(t, 3400);
  m = await moment(t);
  check('a workout logged for a past week speaks of that week', /^That week’s tree is /.test(m.title) && /in the week of Nov 29$/.test(m.sub), m);
  await close(t, 'light');
}

/* ---------- 5 · edited: no growth moment ---------- */
{
  const t = await start({ phase: 'day' });
  await spy(t);
  const id = await t.eval(() => Calc.sessionsDesc()[0].id);
  await go(t, { id, ach: ['perfect_week'], edited: true });
  await wait(t, 2500);
  const m = await moment(t);
  const f = await t.eval(() => __f);
  check('edited: "Changes saved", no bars, no extra lines', m.title === 'Changes saved' && /up to date/.test(m.sub) && m.bars === '' && m.lines.length === 0 && /su-edit/.test(m.cls) && !/su-live/.test(m.cls), m);
  check('edited: the scene is still (present state), nothing grows', f.mounts.filter(m => /su-art-in/.test(m.cls)).length === 1 && f.grows.length === 0 && f.updates.length === 0, f.grows);
  check('edited: numbers still there', await t.eval(() => document.querySelectorAll('.su-st').length === 4 && document.querySelectorAll('.su-ex').length > 0));
  await close(t, 'edited');
}

/* ---------- 6 · reduced motion: the end state, nothing moves ---------- */
{
  const t = await start({ phase: 'day', reduced: true });
  await spy(t);
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t, { id, ach: [] });
  await wait(t, 250);
  const r = await t.eval(() => ({ f: __f, op: getComputedStyle(document.querySelector('.su-line')).opacity, cls: document.querySelector('.su').className,
    moving: [...document.querySelectorAll('.su-scene *')].filter(el => { const a = getComputedStyle(el); return a.animationName !== 'none' && a.animationPlayState === 'running' && parseFloat(a.animationDuration) > 0.01; }).length }));
  const wk = r.f.mounts[0].opts.weeks.slice(-1)[0];
  check('reduced motion: scene mounted at the end state with motion off', wk.stage === 2 && r.f.mounts[0].opts.motion === 'off', [wk, r.f.mounts[0].opts.motion]);
  check('reduced motion: the line is there at once, no growth call, nothing animates in the scene', Number(r.op) === 1 && r.f.grows.length === 0 && !/su-live/.test(r.cls) && r.moving === 0, [r.op, r.f.grows.length, r.moving]);
  await close(t, 'reduced');
}

/* ---------- 7 · no forest: the plain summary still works ---------- */
{
  const t = await start({ phase: 'day' });
  await t.eval(() => { Forest.mount = null; });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t, { id, ach: [] });
  await wait(t, 900);
  let m = await moment(t);
  check('Forest missing: plain summary with the same words', /su-noscene/.test(m.cls) && m.title === 'This week’s tree is a sapling now' && (await t.eval(() => document.querySelectorAll('.su-st').length === 4 && !document.querySelector('.fo-scene'))), m);
  check('Forest missing: close and more buttons still work', await t.eval(() => { const b = document.querySelector('.su-rb[data-act="su:done"]'); const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }));
  const card = await saveBlob(t, `ShareCard.blob(${JSON.stringify(id)})`, 'shots/summary/test/card-noforest.png');
  check('Forest missing: the share card falls back to the plain canvas card (PNG)', card && card.type === 'image/png' && card.w === 1080 && card.h === 1350, card);
  await close(t, 'noforest');

  const t2 = await start({ phase: 'night' });
  await t2.eval(() => { Forest.mount = () => { throw new Error('test: forest broke'); }; });
  const id2 = await addSession(t2, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t2, { id: id2, ach: [] });
  await wait(t2, 900);
  m = await moment(t2);
  check('Forest throws: plain summary, numbers intact', /su-noscene/.test(m.cls) && m.title === 'This week’s tree is a sapling now' && (await t2.eval(() => document.querySelectorAll('.su-st').length === 4 && document.querySelectorAll('.su-ex').length === 6)), m);
  check('Forest throws: the error is logged, not shown', t2.errors.length >= 1 && t2.errors.every(e => /su\.forest|su\.scenePng|test: forest broke/.test(e)), t2.errors.slice(0, 2));
  await close(t2, 'forest throws', /su\.forest|su\.scenePng|test: forest broke/);
}

/* ---------- 8 · routine update card ---------- */
{
  const t = await start({ phase: 'day' });
  const id = await addSession(t, { date: TODAY, time: '10:30', extraSet: true });
  const before = await t.eval((id) => { const s = Calc.getSession(id); const tp = Tpl.get(s.tplId); return tp ? tp.ex.map(e => e.sets) : null; }, id);
  await go(t, { id, ach: [] }); await wait(t, 600);
  const has = await t.eval(() => !!document.querySelector('.su-tpl [data-act="su:tplUpdate"]'));
  check('routine: more sets than planned → "Update your routine?"', has && !!before, before);
  if (has) {
    await t.eval(() => document.querySelector('[data-act="su:tplUpdate"]').click()); await wait(t, 300);
    const mid = await t.eval((id) => Tpl.get(Calc.getSession(id).tplId).ex.map(e => e.sets), id);
    check('routine: Update applies the change', mid[0] === before[0] + 1 && (await t.eval(() => /Routine updated/.test(document.querySelector('.su-tpl').innerText))), mid);
    await t.eval(() => document.querySelector('[data-act="su:tplUndo"]').click()); await wait(t, 300);
    const end = await t.eval((id) => Tpl.get(Calc.getSession(id).tplId).ex.map(e => e.sets), id);
    check('routine: Undo restores it', JSON.stringify(end) === JSON.stringify(before), end);
    await t.eval(() => document.querySelector('[data-act="su:tplKeep"]').click()); await wait(t, 400);
    check('routine: "Keep as is" removes the card', await t.eval(() => !document.querySelector('.su-tpl')));
  }
  await close(t, 'routine');
}

/* ---------- 9 · first workout on a fresh install; not found ---------- */
{
  const t = await start({ seed: 'fresh', phase: 'day' });
  const id = await t.eval(() => {
    const ids = EXERCISES.filter(e => e.t === 'wr').slice(0, 2).map(e => e.id).concat(EXERCISES.filter(e => e.t === 't').slice(0, 1).map(e => e.id), EXERCISES.filter(e => e.t === 'cd').slice(0, 1).map(e => e.id));
    const st = +new Date('2026-12-23T10:00:00');
    const s = { id: 't_first', tplId: null, name: '', date: '2026-12-23', start: st, end: null, dur: null, notes: '', rating: 0, improved: [],
      ex: ids.map((exId) => { const ty = Ex.type(exId); return { exId, sets: ty === 't' ? [{ t: 45, k: 'n' }] : ty === 'cd' ? [{ d: 2.5, t: 900, k: 'n' }] : [{ w: 20, r: 8, k: 'w' }, { w: 40, r: 8, k: 'n' }, { w: 40, r: 7, k: 'n' }] }; }) };
    S.sessions.push(s); S.achievements = { first_workout: Date.now() }; Store.commit();
    return s.id;
  });
  await go(t, { id, ach: ['first_workout'] });
  await wait(t, 3600);
  const m = await moment(t);
  check('first workout: "Your first tree is planted", oak line, robin line', m.title === 'Your first tree is planted' && m.lines.length === 2 && /new stage: sprout$/.test(m.lines[0]) && /^A robin moved in · your first workout$/.test(m.lines[1]), m);
  const ok = await pageOk(t);
  const cells = await t.eval(() => [...document.querySelectorAll('.su-st')].map(c => c.innerText.replace(/\s+/g, ' ').trim()));
  check('first workout (no name, no duration, timed + cardio sets): clean page', !ok.bad.length && ok.over <= 0 && !ok.wide.length && /Not timed/.test(cells[0]) && /First time/i.test(cells[3]), [ok, cells]);
  check('nameless workout is called "Workout"', await t.eval(() => document.querySelector('.su-name').innerText === 'Workout'));
  const card = await saveBlob(t, `ShareCard.blob(${JSON.stringify(id)})`, 'shots/summary/test/card-first.png');
  check('first workout: share card PNG', card && card.w === 1080 && card.h === 1350, card);
  await go(t, { id: 'nope' }); await wait(t, 300);
  check('unknown id: friendly "Workout not found"', await t.eval(() => /Workout not found/.test(document.getElementById('view').innerText) && !document.getElementById('su-bar')));
  await close(t, 'first');
}

/* ---------- 10 · the share card ---------- */
{
  const t = await start({ phase: 'day' });
  await spy(t);
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  const card = await saveBlob(t, `ShareCard.blob(${JSON.stringify(id)})`, 'shots/summary/test/card-day.png');
  check('ShareCard.blob → a real PNG blob, 1080×1350', card && card.type === 'image/png' && card.size > 50000 && card.w === 1080 && card.h === 1350 && JSON.stringify(card.sig) === '[137,80,78,71,13,10,26,10]', card);
  const px = await t.eval(async (id) => {
    const bmp = await createImageBitmap(await ShareCard.blob(id));
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1350;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0);
    const colours = (y0, y1) => { const s = new Set(); for (let y = y0; y < y1; y += 12) for (let x = 6; x < 1080; x += 12) { const d = cx.getImageData(x, y, 1, 1).data; s.add((d[0] >> 3) + '.' + (d[1] >> 3) + '.' + (d[2] >> 3)); } return s.size; };
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const d = cx.getImageData(20, 1330, 1, 1).data;
    return { top: colours(20, 500), bottom: colours(700, 1340), corner: '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''), bg };
  }, id);
  check('card: the top half is the forest picture, the lower half the page colour', px.top > 150 && px.corner === px.bg.toLowerCase(), px);
  const f = await t.eval(() => ({ shot: __f.mounts.filter(m => /su-shot/.test(m.cls)).length, pngs: __f.pngs, destroyed: __f.destroyed, hosts: document.querySelectorAll('.su-shot').length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  check('card: scene from controller.toPNG of an off-screen mount, destroyed after, nothing left in the page', f.shot === 1 && f.pngs === 1 && f.destroyed === 1 && f.hosts === 0 && f.over <= 0, f);
  check('card: cached (a second call draws nothing new)', await t.eval(async (id) => { const a = await ShareCard.blob(id), b = await ShareCard.blob(id); return a === b && __f.pngs === 1; }, id));
  check('ShareCard.text has the numbers', await t.eval((id) => { const x = ShareCard.text(id); return /Chest \+ Triceps/.test(x) && /sets/.test(x) && /Logged with/.test(x); }, id));

  /* the flow on the screen: Share before the card is ready → preview sheet; then the card is cached → direct */
  await go(t, { id, ach: [] }); await wait(t, 600);
  await t.eval((id) => { S.settings.accent = S.settings.accent === 'autumn' ? 'evergreen' : 'autumn'; }, id);      /* new signature → not cached */
  await t.page.click('#su-bar [data-act="su:share"]'); await wait(t, 1500);
  const sheet = await t.eval(() => { const img = document.querySelector('.su-sheet .su-prev-cv'); return { open: !!document.querySelector('.su-sheet'), img: !!img && img.naturalWidth, btns: [...document.querySelectorAll('.su-sheet .sheet-ft button')].map(b => b.innerText.trim()) }; });
  check('Share → preview sheet with the picture and actions', sheet.open && sheet.img === 1080 && sheet.btns.length === 2, sheet);
  const dl = t.page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
  await t.eval(() => document.querySelector('.su-sheet [data-act="su:cardSave"]').click());
  const d = await dl;
  check('Save image → a .png download named after the workout', !!d && /^gymlog-chest.triceps-2026-12-23\.png$/.test(d.suggestedFilename()), d && d.suggestedFilename());
  await wait(t, 700);
  check('the sheet closes after saving', await t.eval(() => !document.querySelector('.su-sheet.show')));
  const dl2 = t.page.waitForEvent('download', { timeout: 4000 }).catch(() => null);
  await t.page.click('#su-bar [data-act="su:share"]');
  const d2 = await dl2;
  check('Share with the card ready (no native share here) → saves the image directly', !!d2 && /\.png$/.test(d2.suggestedFilename()));

  /* last fallback: no canvas → text */
  const txt = await t.eval(async (id) => {
    HTMLCanvasElement.prototype.getContext = () => null;
    S.settings.accent = 'winter';                                   /* new signature */
    let copied = '';
    Files.copy = async (x) => { copied = x; return true; };
    const blob = await ShareCard.blob(id);
    const r = await ShareCard.session(id); await new Promise(r => setTimeout(r, 300));
    const ph = document.querySelector('.su-sheet .su-prev-ph');
    const btn = document.querySelector('.su-sheet [data-act="su:cardCopy"]'); if (btn) btn.click();
    await new Promise(r => setTimeout(r, 200));
    return { blob: !!blob, r, ph: ph ? ph.innerText : null, copied: copied.slice(0, 40) };
  }, id);
  check('no canvas at all: no image, the sheet says so and the text can still be shared', !txt.blob && txt.r === 'preview' && /could not be drawn/.test(txt.ph || '') && /^Chest \+ Triceps/.test(txt.copied), txt);
  await close(t, 'share', /su\.card|su\.scenePng/);
}

/* ---------- 11 · 360 px, four phases: clean pages ---------- */
for (const ph of ['day', 'golden', 'twilight', 'night']) {
  const t = await start({ phase: ph, width: 360, height: 740 });
  if (ph === 'night') await t.eval(() => { S.settings.units = 'lb'; Store.commit(); });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5, name: 'Upper body pull and posterior chain accessories with a very long name', place: 'home' });
  await t.eval(() => { S.achievements.workouts_250 = Date.now(); S.achievements.home_5 = Date.now(); Store.commit(); });
  await go(t, { id, ach: ['workouts_250', 'home_5'] });
  await wait(t, 600);
  const ok = await pageOk(t);
  const contrast = await t.eval(() => {
    const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = (el) => { while (el) { const b = getComputedStyle(el).backgroundColor; const m = b.match(/[\d.]+/g); if (m && (m.length < 4 || Number(m[3]) === 1)) return b; el = el.parentElement; } return getComputedStyle(document.body).backgroundColor; };
    const low = [];
    document.querySelectorAll('.su-eyebrow span, .su-line, .su-week span, .su-meta, .su-sl, .su-sv, .su-prk-l, .su-prk b, .su-prk-was, .su-mus-list li span, .su-mus-list b, .su-mus-also, .su-fl, .su-feel-cap, .su-vs, .su-ex .lr-sub, .su-fun, .su-auto, .su-st.gold .su-sv').forEach(el => {
      const a = lum(getComputedStyle(el).color), b = lum(bgOf(el)); const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (r < 4.5) low.push(el.className + ' ' + r.toFixed(2));
    });
    return [...new Set(low)];
  });
  check(`360 px · ${ph}: no overflow, no bad text, targets ≥ 44 px`, !ok.bad.length && ok.over <= 0 && !ok.wide.length && !ok.small.length, ok);
  check(`360 px · ${ph}: text contrast ≥ 4.5 on opaque grounds`, contrast.length === 0, contrast);
  await close(t, '360-' + ph);
}

console.log(allErrors.length ? '\nCONSOLE ERRORS:\n' + allErrors.join('\n') : '\nno console errors');
console.log(failures() ? `\n${failures()} CHECK(S) FAILED` : '\nALL CHECKS PASSED  (' + FILE + ')');
process.exit(failures() || allErrors.length ? 1 : 0);
