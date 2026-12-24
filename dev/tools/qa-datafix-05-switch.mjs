// qa-datafix 05. The later switch (live build): Store.previewInfo / adoptPreview / the Home strip and its question.
//   node tools/qa-datafix-05-switch.mjs [false|missed|after|sheet|time|kept]
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const bigLog = (n) => { const o = JSON.parse(seedOf('demo')['gymlog.v2']); const base = o.sessions.slice(); const out = [];
  for (let i = 0; out.length < n; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); const lap = Math.floor(i / base.length); if (lap) { const d = new Date(s.date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - lap * 147); s.date = d.toISOString().slice(0, 10); s.id = s.id + '_L' + lap; s.start -= lap * 147 * 864e5; if (s.end) s.end -= lap * 147 * 864e5; } out.push(s); }
  o.sessions = out.sort((a, b) => a.date < b.date ? -1 : 1); return o; };
const only = process.argv[2] || '';
const run = (n) => !only || only === n;
const seed = seedOf('demo'); const N0 = 63;
const OLD = 'dist/qa-datafix-old.html';
const go = async (t, file) => { t.__url = t.__url || t.page.url(); await t.page.goto(t.__url.replace(/dev\/.*$/, 'dev/' + file).replace(/dev\/\.\.\//, '')); await t.wait(1400); };
const finish = async (t, tpl, n) => { await t.eval((tpl) => { Workout.start({ tplId: tpl }); }, tpl); await t.wait(900); await tick(t, n); await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000); await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(400); };
const tour = async (t) => { // every screen once, and an old workout and a routine opened
  const names = await t.eval(() => Object.keys(Router.defs));
  for (const n of names) { if (n === 'workout' || n === 'onboarding') continue; await t.eval((n) => { try { Router.go(n, n === 'session' || n === 'summary' ? { id: S.sessions[10].id } : n === 'routine' || n === 'builder' ? { id: S.templates[0].id } : n === 'exercise' ? { id: 'bench_bb' } : {}); } catch (e) {} }, n); await t.wait(260); }
  await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(300);
};
const info = (t) => t.eval(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, cs: i.changedSessions, ct: i.changedTemplates, cb: i.changedBody || [], cg: i.changedGoals || [] }; });
const strip = (t) => t.eval(() => { Router.tab('home'); Router.refresh(); const b = document.querySelector('[data-act="hm:adopt"]'); const c = b && (b.closest('.hm-strip, .hm-banner, .banner, .card') || b.parentElement); return c ? c.innerText.replace(/\n+/g, ' | ') : null; });
const whyDiff = (t, kind, id) => t.eval(([kind, id]) => { const p = normalizeState(JSON.parse(localStorage.getItem('gymlog.next'))); const a = S[kind].find(x => x.id === id), b = p[kind].find(x => x.id === id); const out = []; const keys = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k + ': here ' + JSON.stringify(a[k]).slice(0, 80) + ' / preview ' + JSON.stringify(b[k]).slice(0, 80)); if (!out.length) out.push('same fields, other ORDER: here ' + Object.keys(a).join(',') + ' / preview ' + Object.keys(b).join(',')); return out; }, [kind, id]);

if (run('false')) {
  for (const [label, file] of [['today\'s preview build', PREVIEW], ['an older preview build (5195b4a)', OLD]]) {
    console.log(`A. false alarms: ${label} is used without editing anything old, then the live build opens`);
    const t = await boot({ seed, file });
    await tour(t);
    await finish(t, 'tpl_monday', 4);                       // a workout with an existing routine
    await finish(t, 'tpl_tuesday', 3);
    await t.eval(() => { S.settings.units = S.settings.units === 'lb' ? 'kg' : 'lb'; S.settings.restSec = 120; S.settings.theme = 'night'; S.profile.weeklyTarget = 5; Store.commit(); Store.flush(); });
    // setup run again, finished without a new program
    await t.eval(() => { try { Router.go('onboarding', { rerun: true }); } catch (e) {} }); await t.wait(700);
    await t.eval(() => { try { Act.run('pf:obNext', document.body); } catch (e) {} }); await t.wait(400);
    await t.eval(() => { try { Act.run('pf:obNext', document.body); } catch (e) {} }); await t.wait(400);
    await t.eval(() => { try { Act.run('pf:obFinish', document.body); } catch (e) {} }); await t.wait(900);
    await tour(t);
    await t.page.reload(); await t.wait(1300); await tour(t);
    const pn = await t.eval(() => ({ n: S.sessions.length, tpl: S.templates.length }));
    ok(pn.n === N0 + 2, 'the preview holds 2 new workouts', pn);
    // meanwhile the owner also trains in the app he uses today
    await go(t, '../index.html');
    let todayOk = true;
    try { await finish(t, 'tpl_thursday', 3); } catch (e) { todayOk = false; console.log('     (could not log a workout in today\'s app from here: ' + String(e.message).slice(0, 80) + ')'); }
    await go(t, LIVE);
    const i = await info(t);
    ok(i && i.extra === 2, 'live build: the 2 workouts logged in the preview are offered', i);
    ok(i && i.changed === 0, 'live build: nothing is reported as "changed" (the owner edited no old workout and no routine)', i && { changed: i.changed, cs: i.cs.slice(0, 3), ct: i.ct });
    if (i && i.changed) { for (const id of i.ct.slice(0, 2)) console.log('     routine ' + id + ': ' + (await whyDiff(t, 'templates', id)).join(' ; ')); for (const id of i.cs.slice(0, 2)) console.log('     workout ' + id + ': ' + (await whyDiff(t, 'sessions', id)).join(' ; ')); }
    console.log('     Home strip: ' + await strip(t) + (todayOk ? '' : '  [no workout in today\'s app]'));
    await t.close();
  }
}

if (run('missed')) {
  console.log('B. missed changes: things done in the preview that are NOT a new workout');
  const t = await boot({ seed, file: PREVIEW });
  const made = await t.eval(() => {
    const delS = S.sessions[5].id; S.sessions.splice(5, 1);                                   // a workout deleted (a double entry, say)
    const delT = S.templates[S.templates.length - 1].id; Tpl.remove ? Tpl.remove(delT) : S.templates.pop();   // a routine deleted
    const b = S.body[S.body.length - 1]; const bDate = b.date; b.w = 71.1;                    // a body entry corrected
    const g = S.goals[0]; if (g) g.target = (g.target || 1) + 5;                              // a goal edited
    S.body.push({ date: '2026-12-23', w: 80.4 });                                             // new body entry
    Tpl.create('Made in preview', [{ exId: 'bench_bb', sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }], {});   // new routine
    S.goals.push({ id: 'g_preview', type: 'freq', target: 5, created: Date.now() });          // new goal
    S.plan.week = { 1: S.templates[0].id, 4: S.templates[1].id }; S.plan.name = 'Preview plan'; S.pinned = ['deadlift_bb']; S.profile.homeKit.db = [5, 10]; S.exPrefs.bench_bb = { note: 'note written in the preview' };
    Store.commit(); Store.flush();
    return { delS, delT, bDate, goal: g && g.id, goalTarget: g && g.target };
  });
  await go(t, LIVE);
  const i = await info(t); const s = await strip(t);
  console.log('     previewInfo: ' + JSON.stringify(i) + '; Home strip: ' + s);
  ok(!!s, 'live build: Home offers something when the preview holds a new routine, a new body entry and a new goal (no new workout)', s);
  // (since the re-audit fixes) the strip asks about what is not the same before anything is taken: the corrected body weight and the edited goal are in the question
  ok(i.cb.includes(made.bDate), 'the owner is asked about the body weight corrected in the preview', i.cb);
  ok(!made.goal || i.cg.includes(made.goal), 'the owner is asked about the goal edited in the preview', i.cg);
  // what "Bring over" + "Use the preview's version" then does (same call as the sheet makes)
  const r = await t.eval((m) => { const res = Store.adoptPreview({ takeChanged: true }); return { res, newRoutine: S.templates.some(x => x.name === 'Made in preview'), newBody: S.body.some(b => b.date === '2026-12-23'), newGoal: S.goals.some(g => g.id === 'g_preview'), bodyEdit: (S.body.find(b => b.date === m.bDate) || {}).w, goalEdit: m.goal ? (S.goals.find(g => g.id === m.goal) || {}).target : null, delS: S.sessions.some(x => x.id === m.delS), delT: S.templates.some(x => x.id === m.delT), plan: S.plan.name, pinned: S.pinned, kit: S.profile.homeKit.db, note: (S.exPrefs.bench_bb || {}).note || null }; }, made);
  console.log('     after adoptPreview(): ' + JSON.stringify(r));
  ok(r.newRoutine && r.newBody && r.newGoal, 'the routine, body entry and goal made in the preview are brought over', r);
  ok(r.bodyEdit === 71.1, '"Use the preview\'s version": the corrected body weight is brought over', { here: r.bodyEdit, preview: 71.1 });
  ok(r.goalEdit === made.goalTarget, '"Use the preview\'s version": the edited goal is brought over', { here: r.goalEdit, preview: made.goalTarget });
  const again = await info(t);
  ok(again.extra === 0 && again.more === 0 && again.changed === 0 && !(await strip(t)), 'afterwards nothing is offered any more', again);
  console.log(`     (by design, reported for the record) deleted in the preview and still here: workout ${r.delS}, routine ${r.delT}; week plan here "${r.plan}", pinned ${JSON.stringify(r.pinned)}, home kit ${JSON.stringify(r.kit)}, exercise note ${JSON.stringify(r.note)}`);
  await t.close();
}

if (run('after')) {
  console.log('C. after the switch: the owner goes on using the live app');
  const t = await boot({ seed, file: PREVIEW });
  await finish(t, 'tpl_monday', 3);
  await go(t, LIVE);
  await t.eval(() => Store.adoptPreview({}));
  let i = await info(t);
  ok(i.extra === 0 && i.changed === 0, 'brought over: nothing left to offer', i);
  await finish(t, 'tpl_tuesday', 3);                       // an ordinary workout in the live app
  i = await info(t);
  ok(i.changed === 0, 'an ordinary workout in the live app: still nothing "changed in the preview"', i);
  if (i.changed) for (const id of i.ct.slice(0, 2)) console.log('     routine ' + id + ': ' + (await whyDiff(t, 'templates', id)).join(' ; '));
  // the owner edits a routine and corrects an old workout HERE, weeks after the switch
  await t.eval(() => { const tp = Tpl.get('tpl_thursday'); tp.name = 'Thursday, reworked here'; tp.ex.push({ exId: 'pullup', sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }); S.sessions[30].notes = 'corrected here after the switch'; Store.commit(); Store.flush(); });
  i = await info(t); const s = await strip(t);
  ok(i.changed === 0, 'editing a routine and a workout in the live app does not bring back "changes in the preview" (nothing changed there)', { changed: i.changed, strip: s });
  if (i.changed) {
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(800);
    const sheet = await t.eval(() => { const e = document.querySelector('.sheet.show, .sheet'); return e ? e.innerText.replace(/\n+/g, ' | ') : null; });
    console.log('     Home strip: ' + s); console.log('     the question: ' + sheet);
    await t.choose('Use the preview'); await t.wait(900);
    const after = await t.eval(() => ({ name: Tpl.get('tpl_thursday').name, n: Tpl.get('tpl_thursday').ex.length, notes: S.sessions[30].notes, toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
    console.log('     after "Use the preview\'s version": ' + JSON.stringify(after));
    ok(after.name === 'Thursday, reworked here', '"Use the preview\'s version" does not undo the newer edit made here', after);
  }
  await t.close();
}

if (run('sheet')) {
  console.log('D. what the question says and what then happens');
  { // "Keep what is here: Nothing is changed"
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(() => { Tpl.get('tpl_tuesday').name = 'Tuesday (preview edit)'; Tpl.create('Made in preview', [{ exId: 'bench_bb', sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }], {}); S.body.push({ date: '2026-12-23', w: 80.4 }); Store.commit(); Store.flush(); });
    await go(t, LIVE);
    const before = await t.eval(() => JSON.stringify({ t: S.templates.length, b: S.body.length }));
    await t.eval(() => { Router.tab('home'); Router.refresh(); }); await t.wait(500);
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(800);
    const opts = await t.eval(() => Array.from(document.querySelectorAll('.sheet .choice')).map(x => x.innerText.replace(/\n+/g, ' | ')));
    console.log('     options: ' + JSON.stringify(opts));
    await t.choose('Keep what is here'); await t.wait(900);
    const after = await t.eval(() => JSON.stringify({ t: S.templates.length, b: S.body.length }));
    const saysNothing = opts.some(o => /Keep what is here/.test(o) && /Nothing is changed/.test(o));
    ok(!saysNothing || before === after, '"Keep what is here · Nothing is changed" changes nothing', { before, after, toast: await t.toasts() });
    await t.close();
  }
  { // "A safety copy of this log is saved first" while storage has no room for one
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(() => { Workout.edit ? 0 : 0; S.sessions[20].notes = 'corrected in the preview'; Tpl.get('tpl_tuesday').name = 'Tuesday (preview edit)'; Store.commit(); Store.flush(); });
    await go(t, LIVE);
    await t.eval(() => { S.sessions[20].notes = 'MY NOTE HERE'; Store.commit(); Store.flush(); const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/snapshot/.test(k)) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, k, v); }; });
    await t.eval(() => { Router.tab('home'); Router.refresh(); }); await t.wait(500);
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(800);
    const foot = await t.eval(() => { const e = document.querySelector('.sheet.show, .sheet'); return e ? e.innerText.replace(/\n+/g, ' | ') : ''; });
    await t.choose('Use the preview'); await t.wait(900);
    const r = await t.eval(() => ({ notes: S.sessions[20].notes, tpl: Tpl.get('tpl_tuesday').name, copies: Store.getSnapshots().length, anywhere: Store.getSnapshots().some(c => JSON.stringify(c.state).includes('MY NOTE HERE')), toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
    console.log('     sheet: …' + foot.slice(-150)); console.log('     result: ' + JSON.stringify(r));
    ok(r.notes === 'MY NOTE HERE' || r.anywhere, 'no room for a safety copy: "Use the preview\'s version" does not replace what is here (the sheet promises a copy first)', r);
    await t.close();
  }
}

if (run('time')) {
  console.log('E. how long previewInfo takes on Home with a 600-workout preview log');
  const big = bigLog(600);
  const pv = JSON.parse(JSON.stringify(big)); pv.sessions.push(Object.assign({}, pv.sessions[0], { id: 's_extra' })); pv.meta = Object.assign({}, pv.meta, { schema: 3 });
  const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(big), 'gymlog.next': JSON.stringify(pv) }, file: LIVE });
  const m = await t.eval(() => {
    const now = () => performance.now(); const out = {};
    Store._pvCache = null; let a = now(); Store.previewInfo(); out.first = now() - a;
    a = now(); for (let i = 0; i < 20; i++) Store.previewInfo(); out.cached = (now() - a) / 20;
    Store.rev++; a = now(); Store.previewInfo(); out.afterCommit = now() - a;
    Router.tab('home'); a = now(); Router.refresh(); out.homeRenderCached = now() - a;
    Store.rev++; a = now(); Router.refresh(); out.homeRenderAfterCommit = now() - a;
    return out;
  });
  const cpu = await t.eval(() => { const a = performance.now(); let x = 0; for (let i = 0; i < 3e7; i++) x += i % 7; return performance.now() - a; });
  console.log('     ms: ' + JSON.stringify(Object.fromEntries(Object.entries(m).map(([k, v]) => [k, +v.toFixed(2)]))) + `  (this machine: 3e7-step loop = ${cpu.toFixed(0)} ms; it is shared with other test runs)`);
  ok(m.cached < 5, 'a cached call costs under 5 ms', m.cached);
  await t.close();
}

if (run('kept')) {
  console.log('F. the remembered list (S.meta.previewKept)');
  const t = await boot({ seed, file: PREVIEW });
  await t.eval(() => { S.sessions[20].notes = 'preview edit 1'; Store.commit(); Store.flush(); });
  await go(t, LIVE);
  await t.eval(() => Store.adoptPreview({ takeChanged: false }));
  // (since the re-audit fixes: remembered beside the log as one fingerprint per item of the preview)
  const seenN = () => t.eval(() => { try { return Object.keys(JSON.parse(localStorage.getItem('gymlog.v2.pvseen')).sessions).length; } catch (e) { return -1; } });
  let i = await info(t); const k1 = await seenN();
  ok(i.changed === 0 && k1 === N0, 'declined once: remembered, not offered again', { i, k1 });
  for (let n = 0; n < 5; n++) await t.eval(() => Store.adoptPreview({ takeChanged: false }));
  ok(await seenN() === k1, 'declining again does not grow the list');
  // the preview is edited again later (same workout, and another one)
  await t.eval(() => { const o = JSON.parse(localStorage.getItem('gymlog.next')); o.sessions[20].notes = 'preview edit 2'; o.sessions[21].notes = 'another'; window.__pv = JSON.stringify(o); });
  await go(t, PREVIEW); await t.eval(() => { S.sessions[20].notes = 'preview edit 2'; S.sessions[21].notes = 'another'; Store.commit(); Store.flush(); });
  await go(t, LIVE);
  i = await info(t);
  ok(i.changed === 2, 'a later real change in the preview to a declined workout is offered again', i);
  await t.close();
}
done('qa-datafix-05-switch');
