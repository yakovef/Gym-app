// "Rich" data: the demo log plus what an owner really accumulates (measurements and body fat, a custom exercise, warm-up /
// drop / failure sets, RPE, exercise notes, a superset, session notes). The enriched log is made once in the OLD app (so it is
// in the shape the old app itself stores), then both apps open the very same gymlog.v2 and every page is compared line by line.
import { open } from './harness.mjs';
import fs from 'fs';
const NOW = '2026-12-23T12:00:00+02:00';
const base = { tz: 'Asia/Jerusalem', now: NOW, width: 390, height: 844, wait: 1500 };
// 1. enrich in the old app
let blob;
{ const t = await open({ ...base, seed: 'demo', file: '../index.html' });
  blob = await t.eval(() => {
    const id = Ex.addCustom({ name: 'Zercher Carry QA', m: 'abs', m2: ['forearms'], eq: 'barbell', t: 'wr', cue: 'Hug the bar. QA cue.' });
    const cid = typeof id === 'string' ? id : (id && id.id) || Object.keys(S.customEx)[0];
    const ss = S.sessions.slice().sort((a, b) => a.start < b.start ? -1 : 1); const last = ss[ss.length - 1], prev = ss[ss.length - 2];
    last.notes = 'Felt strong today. QA-SESSION-NOTE shoulder a bit tight.'; last.rating = 4;
    last.ex[0].note = 'QA-EX-NOTE pause on the chest'; last.ex[0].sets[0].k = 'w'; last.ex[0].sets[1].rpe = 8.5; last.ex[0].sets[2].k = 'f'; last.ex[0].sets[3].k = 'd';
    last.ex[1].link = true;
    last.ex.push({ exId: cid, sets: [{ id: 's_qa1', w: 40, r: 20, k: 'n', rpe: 9, done: true }, { id: 's_qa2', w: 45, r: 15, k: 'n', done: true }] });
    S.exPrefs.bench_bb = Object.assign({}, S.exPrefs.bench_bb, { note: 'QA-PREF-NOTE grip at the rings' });
    S.settings.showRPE = true;
    const b = S.body[S.body.length - 1]; b.bf = 17.5; b.m = { waist: 86.5, chest: 104, arms: 38 }; b.waist = 86.5;
    S.templates[0].ex[0].link = true; S.templates[0].ex[0].note = 'QA-TPL-NOTE';
    S.templates[0].note = 'QA-ROUTINE-NOTE heavy day';
    Store.commit && Store.commit(); if (Store.flush) Store.flush(); else if (Store.save) Store.save();
    return { cid, raw: localStorage.getItem('gymlog.v2'), body: JSON.stringify(S.body[S.body.length - 1]) };
  });
  await t.page.waitForTimeout(1200);
  blob.raw = await t.eval(() => localStorage.getItem('gymlog.v2'));
  console.log('custom id', blob.cid, '| last body entry', blob.body, '| blob', blob.raw.length, 'bytes');
  await t.close(); }
fs.writeFileSync('shots/qa-parity/rich-seed.json', JSON.stringify({ 'gymlog.v2': blob.raw }));
const LAST = 'l_2026-12-21T17:20:00.000Z';
const pages = [['home'], ['history'], ['session', { id: LAST }], ['body'], ['exercise', { id: 'bench_bb' }], ['exercise', { id: blob.cid }], ['routine', { id: 'tpl_monday' }], ['routine-edit', { id: 'tpl_monday' }], ['library'], ['records'], ['muscles'], ['progress']];
const dump = async (which, file) => {
  const t = await open({ ...base, seed: { 'gymlog.v2': blob.raw }, file }); const out = {};
  for (const [r, p] of pages) {
    await t.eval(([r, p]) => Router.go(r, p || {}), [r, p]); await t.page.waitForTimeout(900);
    const tabs = (r === 'exercise') ? await t.page.locator('[data-act="pg:exTab"]').count() : 0;
    let text = await t.eval(() => document.body.innerText);
    for (let i = 1; i < tabs; i++) { await t.page.locator('[data-act="pg:exTab"]').nth(i).click(); await t.page.waitForTimeout(500); text += '\n' + await t.eval(() => document.body.innerText); }
    if (r === 'muscles' && which === 'new') { // the new page lists a muscle's exercises in its sheet (one tap), the old one inline
      const b = t.page.locator('[data-act="pg:muscle"]').filter({ hasText: 'Abs' }).first(); if (await b.count()) { await b.click(); await t.page.waitForTimeout(700); text += '\n' + await t.eval(() => { const sh = [...document.querySelectorAll('.sheet.show')].pop(); return sh ? sh.innerText : ''; }); await t.page.locator('.sheet.show [data-act="ui:close"]').last().click(); await t.page.waitForTimeout(400); } }
    out[r + (p ? ':' + p.id : '')] = text;
  }
  // the live workout for the routine with notes and a superset (list view in both, for a like-for-like read)
  await t.eval(() => Router.go('routine', { id: 'tpl_monday' })); await t.page.waitForTimeout(700);
  await t.page.locator('[data-act="tr:start"]').first().click(); await t.page.waitForTimeout(1500);
  out['workout (as opened)'] = await t.eval(() => document.body.innerText);
  if (which === 'new') { await t.page.locator('[data-act="wk:mode"]').click(); await t.page.waitForTimeout(900); out['workout (list)'] = await t.eval(() => document.body.innerText); }
  else out['workout (list)'] = out['workout (as opened)'];
  console.log(which, 'errors:', t.errors.slice(0, 3));
  await t.close(); return out;
};
const o = await dump('old', '../index.html'), n = await dump('new', 'dist/next.html');
const norm = (s) => s.toLowerCase().replace(/\bprs?\b/g, 'record').replace(/records?/g, 'record').replace(/[^a-z0-9.]+/g, ' ').trim();
const MARK = /QA|RPE|8\.5|17\.5|86\.5|104|38|Warm|Drop|Fail|Superset|Zercher/;
let lost = 0;
for (const k of Object.keys(o)) {
  const nl = new Set(n[k].split('\n').map(norm)); const all = norm(n[k]);
  const miss = [...new Set(o[k].split('\n').map(x => x.trim()).filter(Boolean))].filter(x => !nl.has(norm(x)) && !all.includes(norm(x)));
  const marked = miss.filter(x => MARK.test(x));
  console.log(`\n--- ${k}: ${miss.length} old lines not found verbatim in new; of these ${marked.length} carry enriched data`);
  console.log('    enriched, missing: ' + (marked.join(' | ').slice(0, 600) || '(none)'));
  console.log('    other: ' + miss.filter(x => !MARK.test(x)).join(' | ').slice(0, 500));
  // enriched markers present in old page but absent anywhere in new page
  for (const m of ['QA-SESSION-NOTE', 'QA-EX-NOTE', 'QA-PREF-NOTE', 'QA-TPL-NOTE', 'QA-ROUTINE-NOTE', 'Zercher Carry QA', 'QA cue', ...(k === 'body' ? ['17.5', '86.5', '104'] : []), 'Superset', 'RPE', 'Warm', 'Drop', 'Fail'])
    if (o[k].toLowerCase().includes(m.toLowerCase()) && !n[k].toLowerCase().includes(m.toLowerCase())) { lost++; console.log(`    FAIL  "${m}" is shown by the old app on ${k} but not by the new one`); }
}
console.log(lost ? `\nFAIL: ${lost} enriched items lost` : '\nPASS: every enriched item the old app shows is shown by the new app on the same page');
process.exit(lost ? 1 : 0);
