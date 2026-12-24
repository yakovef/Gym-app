// 8. Reset and "Replace everything": is a safety copy kept, and can it be restored from the app?
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const FILE = process.argv.includes('--live') ? LIVE : PREVIEW;
const KEY = FILE === LIVE ? 'gymlog.v2' : 'gymlog.next';
const seed = seedOf('demo'); const N0 = 63;
const disk = (t) => t.eval((k) => JSON.parse(localStorage.getItem(k)), KEY);
const resetUI = async (t) => { await t.eval(() => { while (Router.overlays().length) Router.back(); Router.go('data'); }); await t.wait(700); await t.eval(() => { Act.run('pf:reset', document.body); }); await t.confirm(true); await t.wait(700); const promise = await t.eval(() => (document.querySelector('.pf-rs .pf-imp-safe') || {}).innerText); await t.page.fill('#pf-rs-in', 'DELETE'); await t.wait(200); await t.page.click('#pf-rs-go'); await t.wait(1300); return promise; };
const restoreUI = async (t, pick) => { await t.eval(() => { while (Router.overlays().length) Router.back(); Router.go('data'); }); await t.wait(800); const has = await t.eval(() => !!document.querySelector('[data-act="pf:restoreSnap"]')); if (!has) return { offered: false };
  await t.page.click('[data-act="pf:restoreSnap"]'); await t.wait(800);
  let options = null; if (await t.page.$('.sheet .choice')) { options = await t.eval(() => Array.from(document.querySelectorAll('.sheet .choice')).map(x => x.innerText.replace(/\n+/g, ' | '))); await t.choose(pick || 'reset'); }
  const dlg = (await t.dialogText() || '').replace(/\n+/g, ' | '); await t.confirm(true); await t.wait(1000); return { offered: true, options, dlg }; };
const importUI = async (t, text, mode) => { await t.eval(() => { while (Router.overlays().length) Router.back(); if (Router.cur().name !== 'data') Router.go('data'); }); await t.wait(700);
  await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, text); await t.wait(1700);
  await t.page.click(`[data-act="pf:impApply"][data-mode="${mode}"]`); if (mode === 'replace') await t.confirm(true); await t.wait(1100); };

{ // reset -> relaunch -> restore from the app
  const t = await boot({ seed, file: FILE });
  const before = await t.eval(() => { Store.flush(true); return JSON.stringify({ s: S.sessions, t: S.templates, b: S.body, g: S.goals, p: S.plan, st: S.settings, pr: S.profile }); });
  const promise = await resetUI(t);
  console.log('   reset sheet says:', promise);
  ok((await disk(t)).sessions.length === 0, 'reset empties the log');
  await t.page.reload(); await t.wait(1300);
  const r = await restoreUI(t);
  ok(r.offered, 'after reset + relaunch the Data screen offers to restore the safety copy', r);
  const after = await t.eval(() => JSON.stringify({ s: S.sessions, t: S.templates, b: S.body, g: S.goals, p: S.plan, st: S.settings, pr: S.profile }));
  ok(after === before && (await disk(t)).sessions.length === N0, 'restore brings back workouts, routines, body log, goals, plan, settings and profile exactly', { n: (await disk(t)).sessions.length });
  await t.close();
}
{ // Replace everything -> undo
  const t = await boot({ seed, file: FILE });
  const before = await t.eval(() => JSON.stringify(S.sessions));
  const small = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: [{ id: 's_only', name: 'Only', date: '2026-11-01', start: Date.parse('2026-11-01T18:00:00Z'), ex: [{ exId: 'bench_bb', sets: [{ w: 50, r: 5, k: 'n' }] }] }], templates: [] });
  await importUI(t, small, 'replace');
  ok((await disk(t)).sessions.length === 1, 'Replace everything: log replaced (1 workout)');
  const r = await restoreUI(t, 'import');
  ok(r.offered && await t.eval(() => JSON.stringify(S.sessions)) === before, 'Replace everything can be undone from the Data screen: 63 workouts back', r);
  await t.close();
}
{ // preview only: copy again -> undo
  if (FILE === PREVIEW) {
    const t = await boot({ seed, file: FILE });
    await t.eval(() => { S.sessions.push({ id: 's_preview_only', name: 'Preview only', date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00Z'), end: null, dur: null, ex: [{ exId: 'bench_bb', sets: [{ w: 70, r: 5, k: 'n' }] }], notes: '', rating: 0, improved: [] }); Store.commit(); Store.flush(); Router.go('data'); }); await t.wait(700);
    await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.confirm(true); await t.wait(900);
    ok(!(await disk(t)).sessions.some(s => s.id === 's_preview_only'), 'copy again: the preview-only workout is gone from the log');
    const r = await restoreUI(t, 'copying');
    ok(r.offered && (await disk(t)).sessions.some(s => s.id === 's_preview_only'), 'copy again can be undone: the preview-only workout is back', r);
    await t.close();
  }
}
done('qa-data-08-reset ' + FILE);
