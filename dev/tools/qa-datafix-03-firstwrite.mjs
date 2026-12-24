// qa-datafix 03. The first write of an instance that started without a stored log (Store._unread, absorbStored).
//   node tools/qa-datafix-03-firstwrite.mjs [--live] [case]
import { boot, ok, done, seedOf, tick, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const only = process.argv.filter(a => !a.startsWith('--'))[2] || '';
const FILE = live ? LIVE : PREVIEW;
const KEY = live ? 'gymlog.v2' : 'gymlog.next';
const demoText = seedOf('demo')['gymlog.v2'];
const NOW = '2026-12-23T12:00:00+02:00';
const run = (name) => !only || only === name;

// a second tab in the same browser. deaf = it gets no storage events (a tab the phone has put to sleep);
// reads = 'throw' | 'null': how reading the log behaves until window.__readsOk() is called
async function tab(t, { deaf = false, reads = null, file = FILE } = {}) {
  const p = await t.ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(String(e.stack || e)));
  await p.clock.setFixedTime(new Date(NOW));
  await p.addInitScript(([deaf, reads]) => {
    if (deaf) { const add = window.addEventListener; window.addEventListener = function (type) { if (type === 'storage') return; return add.apply(this, arguments); }; }
    const get = Storage.prototype.getItem; window.__get = (k) => get.call(localStorage, k);
    if (reads && !/reads-ok/.test(window.name)) {
      let on = true; window.__readsOk = () => { on = false; };
      Storage.prototype.getItem = function (k) { if (on && this === localStorage && /^gymlog/.test(k)) { if (reads === 'throw') throw new DOMException('The operation is insecure.', 'SecurityError'); return null; } return get.call(this, k); };
      if (reads === 'throw-all') { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (on && this === localStorage) throw new DOMException('The operation is insecure.', 'SecurityError'); return set.call(this, k, v); }; }
    }
  }, [deaf, reads === 'throw-all' ? 'throw-all' : reads]);
  if (reads === 'throw-all') await p.addInitScript(() => { const get = Storage.prototype.getItem; });
  t.__url = t.__url || t.page.url();
  await p.goto(t.__url.replace(/[^/]+\.html.*$/, file.split('/').pop())); await p.waitForTimeout(1300);
  return p;
}
const disk = (p, k = KEY) => p.evaluate((k) => { try { return JSON.parse((window.__get ? window.__get(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return 'UNREADABLE'; } }, k);
const raw = (p, k = KEY) => p.evaluate((k) => (window.__get ? window.__get(k) : localStorage.getItem(k)), k);
const route = (p) => p.evaluate(() => Router.cur() && Router.cur().name);
const act = async (p, name, ms = 900) => { await p.evaluate((n) => Act.run(n, document.body), name); await p.waitForTimeout(ms); };
const crashes = (t, ...pages) => pages.flatMap(p => p.__errs || []).concat(t.errors.filter(e => e.startsWith('pageerror'))).filter(e => !/Access is denied for this document/.test(e));   /* about:blank, not the app */
const fresh = { __none: '1' };   // nothing of the app in storage

if (run('unused')) {
  console.log('1. a first screen nobody used is not stored; Skip / finishing setup is; nothing else depended on the early write');
  const t = await boot({ seed: fresh, file: FILE }); const p = t.page;
  ok(await route(p) === 'onboarding' && await raw(p) === null, 'first screen: nothing stored yet');
  // things done during setup: name, days, units, the look
  await p.evaluate(() => { const el = document.querySelector('#pf-ob-name'); el.value = 'Dana'; Act.run('pf:obName', el); });
  await act(p, 'pf:obNext', 700);
  await p.evaluate(() => { const b = document.querySelector('[data-act="pf:obUnits"][data-v="lb"]'); if (b) Act.run('pf:obUnits', b); S.settings.theme = 'night'; Theme.apply({ force: true }); Store.commit(); });
  await p.waitForTimeout(700);
  const mid = await raw(p);
  console.log('     during setup (name typed, units lb, night look): stored = ' + (mid === null ? 'nothing' : mid.length + ' chars'));
  await act(p, 'pf:obSkip', 900);
  let d = await disk(p);
  ok(d && d.profile.onboarded === true && d.profile.name === 'Dana' && d.settings.units === 'lb' && d.settings.theme === 'night', 'after Skip: onboarded, the name, lb and the look are stored', d && { on: d.profile.onboarded, name: d.profile.name, u: d.settings.units, th: d.settings.theme });
  await p.reload(); await p.waitForTimeout(1300);
  ok(await route(p) === 'home' && await p.evaluate(() => S.settings.units === 'lb' && S.profile.name === 'Dana' && S.settings.theme === 'night'), 'after a relaunch: Home, with the same choices', await route(p));
  ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
  await t.close();

  // finishing setup with a program, then a workout started at once and the app killed 100 ms later (no pagehide)
  const t2 = await boot({ seed: fresh, file: FILE }); const q = t2.page;
  await act(q, 'pf:obNext', 500); await act(q, 'pf:obNext', 500);
  await act(q, 'pf:obFinish', 150);
  const started = await q.evaluate(() => { const tp = S.templates[0]; if (!tp) return 'no routine'; Workout.start({ tplId: tp.id }); return !!S.active; });
  await q.waitForTimeout(1200);
  await tick(t2, 2);
  await q.waitForTimeout(600);
  d = await disk(q); const a = await disk(q, KEY + '.active');
  ok(started === true && d && d.profile.onboarded && d.templates.length > 0 && a && a.ex.length > 0, 'finish setup with a program + start a workout: log (onboarded, routines) and the workout in progress are both stored', { started, tpl: d && d.templates.length, active: !!a });
  await q.reload(); await q.waitForTimeout(1300);
  ok(await q.evaluate(() => !!S.active && S.profile.onboarded && S.templates.length > 0 && S.active.ex.some(e => e.sets.some(s => s.done))), 'after a relaunch: the workout in progress with its ticked sets is back', await route(q));
  ok(crashes(t2).length === 0, 'no crashes', crashes(t2).slice(0, 2));
  await t2.close();
}

if (run('twotabs')) {
  for (const deaf of [false, true]) {
    console.log(`2. two tabs on the first screen${deaf ? ' (the second one asleep: no storage events)' : ''}; A finishes setup and logs a workout, then B finishes too`);
    const t = await boot({ seed: fresh, file: FILE }); const A = t.page; const B = await tab(t, { deaf });
    await act(A, 'pf:obNext', 400); await act(A, 'pf:obNext', 400); await act(A, 'pf:obFinish', 900);
    const nA = await A.evaluate(() => { const s = { id: 's_by_A', name: 'By A', date: '2026-12-23', start: Date.now(), end: Date.now() + 6e5, dur: 600, ex: [{ exId: 'bench_bb', sets: [{ w: 50, r: 8, k: 'n' }] }], notes: '', rating: 0, improved: [] }; S.sessions.push(s); S.body.push({ date: '2026-12-23', w: 80 }); Store.commit(); Store.flush(); return S.templates.length; });
    await B.waitForTimeout(700);
    const bView = await route(B);
    await B.evaluate(() => { const el = document.querySelector('#pf-ob-name'); if (el) { el.value = 'Bee'; Act.run('pf:obName', el); } });
    if (bView === 'onboarding') { await act(B, 'pf:obNext', 400); await act(B, 'pf:obNext', 400); await act(B, 'pf:obFinish', 1200); }
    const d = await disk(B);
    ok(d && d.sessions.some(s => s.id === 's_by_A') && d.body.length === 1, 'the workout and body entry logged in A are still stored after B finished setup', d && { n: d.sessions.length, body: d.body.length });
    ok(d && d.templates.length === nA, 'the program was not added twice', { afterA: nA, now: d && d.templates.length, bView });
    await A.waitForTimeout(600);
    ok(await A.evaluate(() => S.sessions.some(s => s.id === 's_by_A')), 'A still shows its workout');
    ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
    await t.close();
  }
}

if (run('restore')) {
  for (const deaf of [false, true]) {
    console.log(`3. B on the first screen${deaf ? ' (asleep)' : ''} while A restores a backup; then B is used`);
    for (const how of ['skip', 'finish', 'restore-other']) {
      const t = await boot({ seed: fresh, file: FILE }); const A = t.page; const B = await tab(t, { deaf });
      await A.evaluate((txt) => { const o = JSON.parse(txt); o.app = 'gymlog'; o.format = 2; o.pinned = ['bench_bb', 'squat_bb']; Store.applyImport(Store.parseImport(JSON.stringify(o)), 'merge'); S.profile.onboarded = true; Store.commit(); Store.flush(); }, demoText);
      const before = await disk(A);
      await B.waitForTimeout(700);
      const bView = await route(B);
      if (how === 'skip') { if (bView === 'onboarding') await act(B, 'pf:obSkip', 1200); }
      else if (how === 'finish') { if (bView === 'onboarding') { await act(B, 'pf:obNext', 400); await act(B, 'pf:obNext', 400); await act(B, 'pf:obFinish', 1200); } }
      else { await B.evaluate((txt) => { const o = JSON.parse(txt); o.app = 'gymlog'; o.format = 2; o.sessions = o.sessions.slice(0, 5).map(s => Object.assign({}, s, { id: 'other_' + s.id })); o.templates = []; o.body = [{ date: '2020-01-01', w: 70 }]; Store.applyImport(Store.parseImport(JSON.stringify(o)), 'merge'); Store.commit(); Store.flush(); }, demoText); await B.waitForTimeout(900); }
      const d = await disk(B);
      const ids = new Set(d.sessions.map(s => s.id));
      ok(before.sessions.every(s => ids.has(s.id)) && d.body.length >= before.body.length, `B: ${how} -> all ${before.sessions.length} restored workouts and the body log are still stored`, { n: d.sessions.length, body: d.body.length, bView });
      if (how === 'restore-other') ok(d.sessions.length === before.sessions.length + 5, 'B restored another backup on its first screen: both backups are in the log', d.sessions.length);
      const same = JSON.stringify(d.plan) === JSON.stringify(before.plan), prof = d.profile.name === before.profile.name && d.profile.weeklyTarget === before.profile.weeklyTarget, seed = d.meta.forestSeed === before.meta.forestSeed, tp = d.templates.length === before.templates.length;
      console.log(`     B ${how}${deaf ? ' (asleep)' : ''}: B showed "${bView}"; week plan kept ${same}; profile kept ${prof}; forest shape kept ${seed}; routines ${before.templates.length} -> ${d.templates.length}; pinned ${JSON.stringify(d.pinned)}`);
      if (how === 'skip') ok(same && prof && tp, 'B: Skip changes nothing in the restored log (plan, profile, routines)', { same, prof, tp });
      ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
      await t.close();
    }
  }
}

if (run('reads')) {
  console.log('4. the log is in storage but reading it fails at launch (first screen is shown), and works again later');
  // 'null-then-ok' = the phone hands over empty storage at launch and the real one by the first tap (the case the fix was written for).
  // (Reads that still come back EMPTY at the first tap cannot be told from a new phone: the log is then written over. Not counted here.)
  for (const [mode, label] of [['null-then-ok', 'empty at launch, readable by the first tap'], ['throw', 'reads throw, writes work'], ['throw-all', 'reads and writes throw']]) {
    for (const how of ['skip', 'finish']) {
      const seed = { [KEY]: demoText, [KEY + '.active']: JSON.stringify({ id: 'w_draft', name: 'Half done', date: '2026-12-23', start: Date.parse(NOW) - 6e5, ex: [{ exId: 'bench_bb', key: 'e1', sets: [{ id: 's1', w: 60, r: 8, done: true }, { id: 's2', w: 60, r: null }] }] }) };
      if (!live) seed['gymlog.v2'] = demoText;
      const t = await boot({ seed: fresh, file: FILE });
      await t.page.evaluate((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, seed);
      const B = await tab(t, { reads: mode === 'null-then-ok' ? 'null' : mode });
      const view = await route(B);
      if (mode === 'null-then-ok') await B.evaluate(() => window.__readsOk());
      const n0 = JSON.parse(demoText).sessions.length;
      // the owner is on the first screen although the log is there. Skip or finish; storage still broken at that moment
      if (view === 'onboarding') { if (how === 'skip') await act(B, 'pf:obSkip', 1200); else { await act(B, 'pf:obNext', 400); await act(B, 'pf:obNext', 400); await act(B, 'pf:obFinish', 1200); } }
      let d = await disk(B);
      ok(d !== 'UNREADABLE' && d && d.sessions.length >= n0, `${label} / ${how}: while it is still broken, the stored log keeps its ${n0} workouts`, d && d.sessions && d.sessions.length);
      // storage works again; the owner goes on in the same instance: changes a setting, logs a body weight
      const mid = await B.evaluate(() => ({ n: S.sessions.length, tpl: S.templates.length, plan: S.plan.name, active: S.active && S.active.id }));
      if (mode === 'null-then-ok') { const o = JSON.parse(demoText); console.log(`     ${how}: in the app now: ${mid.n} workouts, routines ${o.templates.length} -> ${mid.tpl}, plan "${o.plan.name}" -> "${mid.plan}", workout in progress shown: ${mid.active}`);
        if (how === 'finish') ok(mid.tpl === o.templates.length && mid.plan === o.plan.name, `${label} / finish: the found log keeps its routines and week plan (setup on a screen that should not have been there adds nothing)`, mid); }
      await B.evaluate(() => { window.__readsOk(); S.settings.restSec = 100; S.body.push({ date: '2026-12-23', w: 81 }); Store.commit(); });
      await B.waitForTimeout(1200);
      await B.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
      await B.waitForTimeout(500);
      d = await disk(B);
      ok(d !== 'UNREADABLE' && d && d.sessions.length >= n0, `${label} / ${how}: after storage works again and the owner goes on, the stored log still has its ${n0} workouts`, d && d.sessions ? { stored: d.sessions.length, inApp: await B.evaluate(() => S.sessions.length), view } : d);
      const draft = await disk(B, KEY + '.active');
      ok(draft && draft.id === 'w_draft', `${label} / ${how}: the workout in progress is still stored`, draft && draft.id);
      const inApp = await B.evaluate(() => ({ n: S.sessions.length, active: S.active && S.active.id }));
      if (inApp.n >= n0) ok(inApp.active === 'w_draft', `${label} / ${how}: once the log is loaded, the workout in progress is shown too (not only after the next relaunch)`, inApp);
      if (mode === 'null-then-ok' && how === 'skip' && inApp.active !== 'w_draft') {
        // the owner sees no workout in progress, so starts one
        await B.evaluate(() => { Workout.start({ tplId: S.templates[0].id }); }); await B.waitForTimeout(1200);
        const dr = await disk(B, KEY + '.active');
        ok(dr && dr.id === 'w_draft', `${label}: starting a workout now does not write over the half-done one that is in storage`, dr && { id: dr.id, name: dr.name });
      }
      ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
      await t.close();
    }
  }
}

if (run('cutoff')) {
  console.log('5. a cut-off log appears in storage while an instance sits on the first screen');
  const t = await boot({ seed: fresh, file: FILE }); const p = t.page;
  const cut = demoText.slice(0, 30000);
  await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, cut]);
  await act(p, 'pf:obSkip', 1200);
  const keys = await p.evaluate(() => Object.keys(localStorage));
  const aside = await p.evaluate(([k, v]) => Object.keys(localStorage).some(x => x.indexOf(k + '.unreadable.') === 0 && localStorage.getItem(x) === v) || localStorage.getItem(k) === v, [KEY, cut]);
  ok(aside, 'the cut-off text is still in storage (kept aside or untouched) after Skip', keys);
  ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
  await t.close();
}

if (run('preview2') && !live) {
  console.log('6. preview: a tab on the first screen (no app log yet); the app log appears; a second preview tab copies it; then the first tab is used');
  for (const deaf of [false, true]) for (const how of ['skip', 'finish']) {
    const t = await boot({ seed: fresh, file: PREVIEW }); const B = deaf ? await tab(t, { deaf: true }) : t.page; if (deaf) await t.page.goto('about:blank');
    await B.evaluate((txt) => localStorage.setItem('gymlog.v2', txt), demoText);
    const C = await tab(t, {});
    const c0 = await disk(C);
    ok(c0 && c0.sessions.length === 63, 'the second preview tab copied the app log (63)');
    ok(c0 && !!c0.meta.preview, `the copy keeps its "copied from your log on ..." note while another tab sits on the first screen${deaf ? ' (asleep)' : ''}`, c0 && c0.meta.preview);
    await C.evaluate(() => { const s = JSON.parse(JSON.stringify(S.sessions[62])); s.id = 's_in_C'; s.date = '2026-12-23'; S.sessions.push(s); Store.commit(); Store.flush(); });
    await B.waitForTimeout(700);
    const view = await route(B);
    if (view === 'onboarding') { if (how === 'skip') await act(B, 'pf:obSkip', 1200); else { await act(B, 'pf:obNext', 400); await act(B, 'pf:obNext', 400); await act(B, 'pf:obFinish', 1200); } }
    const d = await disk(B);
    ok(d && d.sessions.length === 64 && d.sessions.some(s => s.id === 's_in_C'), `first tab${deaf ? ' (asleep)' : ''} ${how}: the preview log still has 63 + the workout logged in the other tab`, d && d.sessions.length);
    ok(await raw(B, 'gymlog.v2') === demoText, 'the app log is untouched');
    console.log(`     first tab showed "${view}"; copy note kept: ${!!(d && d.meta.preview)}; routines ${c0.templates.length} -> ${d.templates.length}; plan kept ${JSON.stringify(d.plan) === JSON.stringify(c0.plan)}`);
    ok(crashes(t, B, C).length === 0, 'no crashes', crashes(t, B, C).slice(0, 2));
    await t.close();
  }
}
done('qa-datafix-03-firstwrite ' + FILE);
