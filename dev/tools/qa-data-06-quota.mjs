// 6. Storage failures: localStorage.setItem throws (quota) at different moments.
import { boot, ok, done, tick, seedOf, PREVIEW } from './qa-data-lib.mjs';
const seed = seedOf('demo'); const N0 = 63;
// window.__q = null | 'all' | RegExp source of keys that fail
const INSTALL = () => { const real = Storage.prototype.setItem; window.__q = null; window.__qLog = []; Storage.prototype.setItem = function (k, v) { const q = window.__q; if (q && (q === 'all' || new RegExp(q).test(k))) { window.__qLog.push(k); throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); } return real.call(this, k, v); }; };
const fail = (t, v) => t.eval((v) => { window.__q = v; }, v);
const disk = (t, k = 'gymlog.next') => t.eval((k) => { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; }, k);
const said = (t) => t.eval(() => ({ toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText), dialog: (document.querySelector('.dialog') || {}).innerText || null, banner: Array.from(document.querySelectorAll('[class*="banner"]')).map(x => x.innerText).filter(Boolean) }));
const open = async () => { const t = await boot({ seed, file: PREVIEW }); await t.eval(INSTALL); return t; };

{ // a. while ticking sets
  const t = await open();
  await t.eval(() => { Workout.start({ tplId: 'tpl_monday' }); }); await t.wait(900);
  await tick(t, 2); await t.wait(500);
  const before = await t.eval(() => localStorage.getItem('gymlog.next.active'));
  await fail(t, 'all');
  await tick(t, 3); await t.wait(700);
  const s = await said(t);
  ok(await t.eval(() => S.active.ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0)) === 5, 'quota while ticking: all 5 sets still in memory');
  ok(await t.eval(() => localStorage.getItem('gymlog.next.active')) === before, 'quota while ticking: the stored draft is left intact (2 sets), not half-written');
  ok(s.toasts.some(x => /storage|saved/i.test(x)) || s.banner.some(x => /storage/i.test(x)), 'quota while ticking: the owner is told', s);
  await fail(t, null);
  await tick(t, 1); await t.wait(700);
  const a = await t.eval(() => JSON.parse(localStorage.getItem('gymlog.next.active')).ex.reduce((n, e) => n + e.sets.filter(x => x.done).length, 0));
  ok(a === 6, 'writes work again: the next tick stores all 6 sets', a);
  // b. at Finish
  const mainBefore = await t.eval(() => localStorage.getItem('gymlog.next'));
  const draftBefore = await t.eval(() => localStorage.getItem('gymlog.next.active'));
  await fail(t, 'all');
  await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(900);
  const f = await said(t);
  ok(/not saved/i.test(f.dialog || ''), 'quota at Finish: "Workout not saved" is shown', f.dialog && f.dialog.replace(/\n+/g, ' | ').slice(0, 160));
  ok(await t.eval(() => !!S.active && S.sessions.length) === N0, 'quota at Finish: workout stays open, nothing added to the log in memory', await t.eval(() => ({ active: !!S.active, n: S.sessions.length })));
  ok(await t.eval(() => localStorage.getItem('gymlog.next')) === mainBefore && await t.eval(() => localStorage.getItem('gymlog.next.active')) === draftBefore, 'quota at Finish: stored log and stored draft unchanged');
  if (await t.page.$('.dialog [data-dv="1"]')) { await t.wait(400); await t.page.click('.dialog [data-dv="1"]'); await t.wait(500); }
  // main key fails only (draft key writable)
  await fail(t, '^gymlog\\.next$');
  await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(900);
  ok(await t.eval(() => !!S.active && S.sessions.length) === N0 && (await disk(t)).sessions.length === N0, 'main key full at Finish: nothing half-saved', await t.eval(() => ({ active: !!S.active, n: S.sessions.length })));
  if (await t.page.$('.dialog [data-dv="1"]')) { await t.wait(400); await t.page.click('.dialog [data-dv="1"]'); await t.wait(500); }
  await fail(t, null);
  await t.eval(() => Act.run('wk:finish', document.body)); await t.confirm(true); await t.wait(1200);
  const d = await disk(t);
  ok(d.sessions.length === N0 + 1 && d.sessions[N0].ex.reduce((n, e) => n + e.sets.length, 0) === 6 && await t.eval(() => localStorage.getItem('gymlog.next.active')) === null, 'space freed: Finish again saves exactly one workout with all 6 sets', { n: d.sessions.length });
  ok(await t.eval(() => !Store.quotaHit), 'the "storage full" state clears once a save works');
  await t.close();
}
{ // c. quota during import
  const t = await open();
  const mainBefore = await t.eval(() => localStorage.getItem('gymlog.next'));
  const backup = await t.eval(() => { const o = Store.exportObject(); o.sessions = o.sessions.concat([{ id: 's_new_in_backup', name: 'From backup', date: '2026-12-01', start: Date.parse('2026-12-01T18:00:00Z'), end: null, dur: null, ex: [{ exId: 'bench_bb', sets: [{ w: 50, r: 5, k: 'n' }] }], notes: '', rating: 0, improved: [] }]); return JSON.stringify(o); });
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  // Replace with no room for the safety copy
  await fail(t, 'all');
  await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, backup); await t.wait(1600);
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await t.confirm(true); await t.wait(800);
  let s = await said(t);
  ok(/nothing was replaced/i.test(s.dialog || ''), 'Replace with storage full: refused, "Nothing was replaced"', (s.dialog || '').replace(/\n+/g, ' | ').slice(0, 140));
  ok(await t.eval(() => S.sessions.length) === N0 && await t.eval(() => localStorage.getItem('gymlog.next')) === mainBefore, 'Replace refused: memory and disk unchanged');
  if (await t.page.$('.dialog [data-dv="1"]')) { await t.wait(400); await t.page.click('.dialog [data-dv="1"]'); await t.wait(600); }
  // Merge with storage full
  const stillOpen = await t.page.$('[data-act="pf:impApply"][data-mode="merge"]');
  if (!stillOpen) { await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, backup); await t.wait(1600); }
  await t.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await t.wait(1200);
  s = await said(t);
  console.log('   merge with storage full says:', JSON.stringify(s).slice(0, 400));
  const mem = await t.eval(() => S.sessions.length);
  ok(await t.eval(() => localStorage.getItem('gymlog.next')) === mainBefore, 'Merge with storage full: stored log intact');
  ok(mem === N0 || s.toasts.some(x => /storage is full|not be saved|n.t saved/i.test(x)) || s.banner.some(x => /storage/i.test(x)) || !!s.dialog, 'Merge with storage full: either nothing merged, or the owner is told it is not saved', { mem, s });
  await fail(t, null);
  await t.eval(() => { Store.commit(); Store.flush(); }); await t.wait(400);
  ok((await disk(t)).sessions.length === mem, 'writes work again: what is on screen gets stored', { disk: (await disk(t)).sessions.length, mem });
  await t.close();
}
{ // c2. Replace: safety copy fits, the main write does not
  const t = await open();
  const mainBefore = await t.eval(() => localStorage.getItem('gymlog.next'));
  const small = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: [{ id: 's_only', name: 'Only', date: '2026-11-01', start: Date.parse('2026-11-01T18:00:00Z'), ex: [{ exId: 'bench_bb', sets: [{ w: 50, r: 5, k: 'n' }] }] }], templates: [] });
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  await fail(t, '^gymlog\\.next$');
  await t.eval((b) => { Act.run('pf:importPaste', document.body); setTimeout(() => { document.querySelector('#pf-paste').value = b; Act.run('pf:pasteGo', document.querySelector('#pf-paste')); }, 500); }, small); await t.wait(1600);
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await t.confirm(true); await t.wait(1200);
  const s = await said(t);
  console.log('   replace, main write fails, says:', JSON.stringify(s).slice(0, 400));
  ok(await t.eval(() => localStorage.getItem('gymlog.next')) === mainBefore, 'Replace, main write fails: the stored log is still the old one (63)');
  ok(await t.eval(() => S.sessions.length) === N0 || s.toasts.some(x => /storage is full|not be saved|n.t saved/i.test(x)) || s.banner.some(x => /storage/i.test(x)), 'Replace, main write fails: the owner is told the replacement is not stored', { mem: await t.eval(() => S.sessions.length), toasts: s.toasts, banner: s.banner });
  // a refused Replace changes nothing: the log in the app is the old one, and the safety copy that was made first is
  // taken back too (there is nothing to undo, and a full phone must not get fuller with every attempt)
  const after = await t.eval(() => ({ mem: S.sessions.length, copy: Store.getSnapshots().some(x => /before import/.test(x.reason)) }));
  ok(after.mem === N0 && after.copy === false, 'Replace, main write fails: the log in the app is the old one (63) and no safety copy is left behind', after);
  await t.close();
}
{ // d. "Copy my log again" when the safety copy cannot be written
  const t = await open();
  // a workout that exists only in the preview
  await t.eval(() => { S.sessions.push({ id: 's_preview_only', name: 'Logged in the preview', date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00Z'), end: null, dur: null, ex: [{ exId: 'bench_bb', sets: [{ w: 70, r: 5, k: 'n' }] }], notes: '', rating: 0, improved: [] }); Store.commit(); Store.flush(); });
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  await fail(t, 'snapshot');
  await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.wait(600);
  const promise = (await t.dialogText() || '').replace(/\n+/g, ' | ');
  await t.confirm(true); await t.wait(900);
  const s = await said(t);
  const after = { mem: await t.eval(() => S.sessions.some(x => x.id === 's_preview_only')), disk: (await disk(t)).sessions.some(x => x.id === 's_preview_only'), snap: await t.eval(() => Store.getSnapshots().some(x => x.state.sessions.some(y => y.id === 's_preview_only'))) };
  console.log('   dialog promised:', promise.slice(0, 260)); console.log('   afterwards:', JSON.stringify(after), JSON.stringify(s).slice(0, 300));
  ok(after.mem || after.disk || after.snap, 'Copy again with no room for the safety copy: the preview-only workout still exists somewhere (log or safety copy)', after);
  await t.close();
}
{ // e. reset when the safety copy cannot be written
  const t = await open();
  await t.eval(() => { Router.go('data'); }); await t.wait(700);
  await fail(t, 'snapshot');
  await t.eval(() => { Act.run('pf:reset', document.body); }); await t.confirm(true); await t.wait(700);
  await t.page.fill('#pf-rs-in', 'DELETE'); await t.wait(200); await t.page.click('#pf-rs-go'); await t.wait(1200);
  const s = await said(t);
  ok(/nothing was deleted/i.test(s.dialog || '') && await t.eval(() => S.sessions.length) === N0 && (await disk(t)).sessions.length === N0, 'Reset with no room for the safety copy: refused, nothing deleted', (s.dialog || '').slice(0, 80));
  await t.close();
}
done('qa-data-06-quota');
