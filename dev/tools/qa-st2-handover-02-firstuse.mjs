// qa-st2 handover 02. An instance that started without a stored log and is REALLY used before the log turns up.
//   node tools/qa-st2-handover-02-firstuse.mjs [--preview] [use|restore|stale|newphone]
import { boot, ok, done, seedOf, tick, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = !process.argv.includes('--preview');
const only = process.argv.filter(a => !a.startsWith('--'))[2] || '';
const FILE = live ? LIVE : PREVIEW;
const KEY = live ? 'gymlog.v2' : 'gymlog.next';
const NOW = '2026-12-23T12:00:00+02:00';
const run = (name) => !only || only === name;
// the owner's stored log: the demo log plus things that must not be lost or changed
const storedObj = (() => { const o = JSON.parse(seedOf('demo')['gymlog.v2']); o.pinned = ['deadlift_bb', 'bench_bb']; o.meta.forestSeed = 424242; o.customEx = { c_old_own: { id: 'c_old_own', name: 'Old own lift', m: 'back', m2: [], eq: 'barbell', t: 'wr', custom: true } }; o.exPrefs = { bench_bb: { note: 'stored note' } }; o.settings.restSec = 75; o.profile.weeklyTarget = 5; return o; })();
const storedText = JSON.stringify(storedObj);
const draftText = JSON.stringify({ id: 'w_draft', name: 'Half done', date: '2026-12-23', start: Date.parse(NOW) - 6e5, ex: [{ exId: 'bench_bb', key: 'e1', sets: [{ id: 's1', w: 60, r: 8, done: true }, { id: 's2', w: 60, r: null }] }] });

async function tab(t, { reads = null, file = FILE } = {}) {
  const p = await t.ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(String(e.stack || e)));
  await p.clock.setFixedTime(new Date(NOW));
  await p.addInitScript(([reads]) => {
    const get = Storage.prototype.getItem; window.__get = (k) => get.call(localStorage, k);
    if (reads) {
      let on = !/reads-ok/.test(window.name || ''); window.__readsOk = () => { on = false; window.name = (window.name || '') + ' reads-ok'; };
      Storage.prototype.getItem = function (k) { if (on && this === localStorage && /^gymlog/.test(k)) { if (reads === 'throw') throw new DOMException('The operation is insecure.', 'SecurityError'); return null; } return get.call(this, k); };
    }
  }, [reads]);
  t.__url = t.__url || t.page.url();
  await p.goto(t.__url.replace(/[^/]+\.html.*$/, file.split('/').pop())); await p.waitForTimeout(1400);
  return p;
}
const disk = (p, k = KEY) => p.evaluate((k) => { try { return JSON.parse((window.__get ? window.__get(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return 'UNREADABLE'; } }, k);
const route = (p) => p.evaluate(() => Router.cur() && Router.cur().name);
const act = async (p, name, ms = 900) => { await p.evaluate((n) => Act.run(n, document.body), name); await p.waitForTimeout(ms); };
const crashes = (t, ...pages) => pages.flatMap(p => p.__errs || []).concat(t.errors.filter(e => e.startsWith('pageerror'))).filter(e => !/Access is denied for this document/.test(e));
const fresh = { __none: '1' };
const put = async (t, withDraft) => { const s = { [KEY]: storedText }; if (withDraft) s[KEY + '.active'] = draftText; if (!live) s['gymlog.v2'] = storedText; await t.page.evaluate((s) => { for (const k in s) localStorage.setItem(k, s[k]); }, s); };
const finishWorkout = async (t, p, tpl, n) => { await p.evaluate((tpl) => { Workout.start({ tplId: tpl }); }, tpl); await p.waitForTimeout(900); await tick(t, n, p); await p.evaluate(() => Act.run('wk:finish', document.body)); await p.waitForTimeout(700); if (await p.$('.dialog [data-dv="1"]')) { await p.waitForTimeout(450); await p.click('.dialog [data-dv="1"]'); } await p.waitForTimeout(1000); await p.evaluate(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await p.waitForTimeout(400); };
// what of the stored log is still exactly as it was
const keptStored = (d) => {
  const out = {};
  const by = (list, key) => new Map((d[list] || []).map(x => [x[key], JSON.stringify(x)]));
  for (const [list, key] of [['sessions', 'id'], ['templates', 'id'], ['body', 'date'], ['goals', 'id']]) { const m = by(list, key); out[list] = storedObj[list].filter(x => m.get(x[key]) !== JSON.stringify(x)).map(x => x[key]); }
  out.plan = JSON.stringify(d.plan) === JSON.stringify(storedObj.plan); out.pinned = JSON.stringify(d.pinned) === JSON.stringify(storedObj.pinned);
  out.profile = d.profile.name === storedObj.profile.name && d.profile.weeklyTarget === 5 && d.profile.goal === storedObj.profile.goal;
  out.settings = d.settings.units === 'kg' && d.settings.restSec === 75;
  out.settingsDiff = Object.keys(storedObj.settings).filter(k => JSON.stringify(d.settings[k]) !== JSON.stringify(storedObj.settings[k])).map(k => k + ': ' + JSON.stringify(storedObj.settings[k]) + ' -> ' + JSON.stringify(d.settings[k]));
  out.seed = d.meta.forestSeed === 424242; out.own = !!(d.customEx && d.customEx.c_old_own); out.pref = !!(d.exPrefs && d.exPrefs.bench_bb && d.exPrefs.bench_bb.note === 'stored note');
  out.all = !out.sessions.length && !out.templates.length && !out.body.length && !out.goals.length && out.plan && out.pinned && out.profile && out.settings && out.seed && out.own && out.pref;
  return out;
};

if (run('use')) {
  for (const withDraft of [false, true]) {
    console.log(`1. reads fail at launch; the owner sets up, trains, logs a weight, builds a routine, an own exercise and a goal; then storage works again (stored workout in progress: ${withDraft})`);
    const t = await boot({ seed: fresh, file: FILE }); await put(t, withDraft);
    const B = await tab(t, { reads: 'throw' });
    ok(await route(B) === 'onboarding', 'the first screen is shown although the log is in storage');
    await B.evaluate(() => { const el = document.querySelector('#pf-ob-name'); if (el) { el.value = 'Dana'; Act.run('pf:obName', el); } });
    await act(B, 'pf:obNext', 500);
    await B.evaluate(() => { const b = document.querySelector('[data-act="pf:obUnits"][data-v="lb"]'); if (b) Act.run('pf:obUnits', b); });
    await act(B, 'pf:obNext', 500); await act(B, 'pf:obFinish', 1200);
    const st = await B.evaluate(() => ({ route: Router.cur().name, tpl: S.templates.map(x => ({ id: x.id, prog: x.prog, name: x.name })), units: S.settings.units, plan: S.plan.name }));
    console.log('     after setup (in memory only): ' + JSON.stringify({ route: st.route, routines: st.tpl.length, prog: st.tpl[0] && st.tpl[0].prog, units: st.units, plan: st.plan }));
    const T0 = st.tpl[0].id, T1 = st.tpl[1] ? st.tpl[1].id : st.tpl[0].id;
    await finishWorkout(t, B, T0, 3);
    const fin = await B.evaluate(() => ({ n: S.sessions.length, active: !!S.active, done: S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) : 0 }));
    ok(fin.n === 1 || (fin.active && fin.done === 3), 'Finish while storage is blocked: the workout is logged, or it is refused and stays open with its 3 ticked sets', fin);
    console.log('     finishing a workout while reads fail: ' + (fin.n ? 'logged' : 'refused, the workout stays in progress') + ' ' + JSON.stringify(fin));
    const made = await B.evaluate((T1) => {
      // (the app refuses to finish a workout while storage is blocked, so a logged workout is put in directly: the merge must still add it)
      if (!S.sessions.length) S.sessions.push({ id: 's_logged_here', tplId: T1, name: 'Logged here', date: '2026-12-23', start: Date.now() - 4e6, end: Date.now() - 1e6, dur: 3000, ex: [{ exId: 'bench_bb', sets: [{ w: 50, r: 8, k: 'n' }] }], notes: '', rating: 0, improved: [] });
      const sLocal = S.sessions[S.sessions.length - 1];
      S.body.push({ date: '2026-12-23', w: 80.9 });
      const hand = Tpl.create('Hand made here', [{ exId: 'bench_bb', sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }], {});
      const own = Ex.addCustom({ name: 'My own move', m: 'back', t: 'wr' });
      S.goals.push({ id: 'g_made_here', type: 'freq', target: 3, created: Date.now() });
      Store.commit();
      return { session: sLocal && sLocal.id, sTpl: sLocal && sLocal.tplId, nLocal: S.sessions.length, hand: hand.id, own };
    }, T1);
    await B.waitForTimeout(600);
    if (!(await B.evaluate(() => !!S.active))) { await B.evaluate((tpl) => { Workout.start({ tplId: tpl }); }, T0); await B.waitForTimeout(900); await tick(t, 1, B); await B.waitForTimeout(500); }
    const mid = await B.evaluate(() => ({ active: S.active && S.active.id, aTpl: S.active && S.active.tplId, done: S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) : 0, storageOk: Store.storageOk }));
    const d0 = await disk(B);
    ok(JSON.stringify(d0) === JSON.stringify(storedObj) , 'while reads fail nothing is written over the stored log', d0 && d0.sessions && d0.sessions.length);
    ok(made.nLocal === 1 && mid.done >= 1, 'in this instance: 1 workout logged, 1 in progress with a ticked set', { made, mid });
    // storage works again; the owner leaves the app (pagehide) - the usual moment of a save
    await B.evaluate(() => { window.__readsOk(); window.dispatchEvent(new Event('pagehide')); });
    await B.waitForTimeout(1200);
    const d = await disk(B); const a = await disk(B, KEY + '.active');
    const k = keptStored(d);
    ok(k.all, 'the stored log lost nothing and nothing in it changed (63 workouts, routines, body, goals, plan, profile, settings, pinned, forest shape, own exercise, exercise note)', k);
    ok(d.sessions.length === 64 && d.sessions.some(s => s.id === made.session), 'the workout logged here was added', { n: d.sessions.length });
    ok(d.body.some(b => b.date === '2026-12-23' && b.w === 80.9), 'the body weight logged here was added');
    ok(d.templates.some(x => x.id === made.hand), 'the routine made by hand here was added');
    ok(!!(d.customEx && d.customEx[made.own]), 'the own exercise made here was added');
    ok(d.goals.some(g => g.id === 'g_made_here'), 'the goal set here was added');
    ok(!made.sTpl || d.templates.some(x => x.id === made.sTpl), 'the starter routine the logged workout points to is kept', made.sTpl);
    const inApp = await B.evaluate(() => ({ active: S.active && S.active.id, aTpl: S.active && S.active.tplId, n: S.sessions.length, storageOk: Store.storageOk, route: Router.cur().name, banner: (document.getElementById('sys-banner') || {}).innerText || null, units: S.settings.units }));
    ok(inApp.aTpl ? d.templates.some(x => x.id === inApp.aTpl) : true, 'the routine of the workout in progress is in the log', inApp);
    ok(a && a.id === inApp.active, 'the stored workout in progress is the one on screen', { stored: a && a.id, inApp: inApp.active });
    ok(inApp.storageOk && !inApp.banner, 'the "storage is blocked" warning is gone', inApp);
    if (withDraft) {
      const where = a && a.id === 'w_draft' ? 'in progress' : d.sessions.some(s => s.id === 'w_draft') ? 'in the log' : JSON.stringify(await B.evaluate(() => Object.keys(localStorage).filter(k => (window.__get(k) || '').includes('w_draft'))));
      ok(a && (a.id === 'w_draft') || d.sessions.some(s => s.id === 'w_draft') || where !== '[]', 'the half-done workout that was in storage (1 set ticked) is still somewhere', { storedDraft: a && a.id, where });
    }
    const starters = d.templates.filter(x => !storedObj.templates.some(y => y.id === x.id) && x.id !== made.hand).map(x => x.id + (x.prog ? ' (starter)' : ''));
    console.log(`     routines added to the stored log besides the hand-made one: ${JSON.stringify(starters)}; units now ${inApp.units}; plan "${d.plan.name}"`);
    // relaunch
    await B.reload(); await B.waitForTimeout(1400);
    const re = await B.evaluate((m) => ({ n: S.sessions.length, has: S.sessions.some(s => s.id === m.session), active: S.active && S.active.id, route: Router.cur().name }), made);
    ok(re.n === 64 && re.has && re.route !== 'onboarding', 'after a relaunch: 64 workouts, no first screen', re);
    ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
    await t.close();
  }
}

if (run('restore')) {
  for (const mode of ['merge', 'replace']) {
    console.log(`2. storage reads empty at launch and is back by the first tap; the owner, seeing an empty first screen, restores an OLDER backup (${mode}); a workout in progress is in storage`);
    const t = await boot({ seed: fresh, file: FILE }); await put(t, true);
    const B = await tab(t, { reads: 'null' });
    ok(await route(B) === 'onboarding', 'the first screen is shown although the log is in storage');
    await B.evaluate(() => window.__readsOk());
    // the older backup: 50 of the workouts, one routine named differently, other pinned lifts, and its own half-done workout
    const bk = JSON.parse(storedText); bk.sessions = bk.sessions.slice(0, 50); bk.templates[0].name = 'Monday as it was in the backup'; bk.pinned = ['squat_bb']; bk.app = 'gymlog'; bk.format = 2; bk.exportedAt = '2026-11-01T10:00:00.000Z'; bk.version = '2.0.0';
    bk.sessions.push(Object.assign(JSON.parse(JSON.stringify(bk.sessions[0])), { id: 'only_in_backup', date: '2026-01-02' }));
    bk.active = { id: 'w_from_backup', name: 'Draft in the backup', date: '2026-11-01', start: Date.parse('2026-11-01T10:00:00Z'), ex: [{ exId: 'squat_bb', key: 'b1', sets: [{ id: 'bs1', w: 80, r: 5, done: true }] }] };
    await B.evaluate(() => Act.run('pf:obRestore', document.body)); await B.waitForTimeout(700);
    await B.click('.sheet .choice:has-text("Paste backup text")'); await B.waitForTimeout(800);
    await B.evaluate((txt) => { const el = document.querySelector('#pf-paste'); el.value = txt; el.dispatchEvent(new Event('input', { bubbles: true })); }, JSON.stringify(bk));
    await B.evaluate(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await B.waitForTimeout(900);
    await B.click(`[data-act="pf:impApply"][data-mode="${mode}"]`); await B.waitForTimeout(700);
    if (mode === 'replace' && await B.$('.dialog [data-dv="1"]')) { await B.waitForTimeout(450); await B.click('.dialog [data-dv="1"]'); }
    await B.waitForTimeout(1300);
    const d = await disk(B); const a = await disk(B, KEY + '.active');
    const k = keptStored(d);
    const toast = await B.evaluate(() => Array.from(document.querySelectorAll('.toast')).map(x => x.innerText));
    console.log('     toast: ' + JSON.stringify(toast) + '; stored now: ' + (d && d.sessions ? d.sessions.length : d) + ' workouts; workout in progress stored: ' + (a && a.id));
    ok(d && d.sessions && k.all, `${mode}: the stored log lost nothing and nothing in it changed`, k);
    if (mode === 'merge') ok(d && d.sessions && d.sessions.some(s => s.id === 'only_in_backup'), `${mode}: the workout that was only in the backup was added`);
    else {
      // since this review the app stops a Replace that was chosen on a screen that showed an empty app, when the log
      // turns up: the owner chooses again with the log in front of them (the finding was the lost workout in progress)
      const said = await B.evaluate(() => Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ')).join(' | '));
      console.log('     the app says: ' + said.slice(0, 260));
      ok(d && d.sessions && !d.sessions.some(s => s.id === 'only_in_backup') && /Nothing was replaced/.test(said) && /found on this phone/.test(said),
        'replace: stopped; the owner is told that the log was found on this phone, and nothing of the backup is in the log', said.slice(0, 200));
    }
    ok(a && a.id === 'w_draft', `${mode}: the workout in progress on this phone wins over the one inside the backup`, a && { id: a.id, name: a.name });
    const inApp = await B.evaluate(() => ({ active: S.active && S.active.id, n: S.sessions.length, route: Router.cur().name }));
    ok(inApp.active === (a && a.id), 'the app shows the workout in progress that is stored', inApp);
    ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
    await t.close();
  }
}

if (run('stale')) {
  console.log('3. reads fail at launch; the owner sets up and starts a workout (no set ticked yet) and is typing a weight when storage works again; a half-done workout is in storage');
  const t = await boot({ seed: fresh, file: FILE }); await put(t, true);
  const B = await tab(t, { reads: 'throw' });
  await act(B, 'pf:obNext', 500); await act(B, 'pf:obNext', 500); await act(B, 'pf:obFinish', 1200);
  await B.evaluate(() => { Workout.start({ tplId: S.templates[0].id }); }); await B.waitForTimeout(1200);
  const before = await B.evaluate(() => ({ route: Router.cur().name, id: S.active && S.active.id, keys: S.active.ex.map(e => e.key) }));
  const inp = await B.$('input.wk-in');
  if (inp) { await inp.focus(); await B.keyboard.type('42'); }
  await B.evaluate(() => { window.__readsOk(); });
  await B.keyboard.type('5'); await B.waitForTimeout(1500);       // typing schedules the save of the workout in progress
  const after = await B.evaluate(() => ({ route: Router.cur().name, id: S.active && S.active.id, keys: S.active ? S.active.ex.map(e => e.key) : [], dom: Array.from(new Set(Array.from(document.querySelectorAll('[data-key]')).map(x => x.dataset.key))), n: S.sessions.length, focus: document.activeElement && document.activeElement.className }));
  console.log('     before: ' + JSON.stringify(before) + '\n     after:  ' + JSON.stringify(after));
  const a = await disk(B, KEY + '.active');
  ok(a && a.id === 'w_draft', 'the half-done workout in storage was not written over', a && a.id);
  if (after.id !== before.id) {
    const shown = after.dom.filter(k => after.keys.includes(k)).length, stale = after.dom.filter(k => before.keys.includes(k)).length;
    ok(after.route !== 'workout' || (shown > 0 && stale === 0), 'the workout screen shows the workout that is now the one in memory', { route: after.route, shown, stale });
    // the owner, still looking at the workout he started, ticks its first set
    const r = await B.evaluate(() => { const b = document.querySelector('[data-act="wk:check"]'); if (!b) return 'no tick button'; const doneBefore = S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0); try { Act.run('wk:check', b); } catch (e) { return 'threw: ' + e.message; } return { doneBefore, doneAfter: S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0), key: b.dataset.key, inMemory: S.active.ex.some(e => e.key === b.dataset.key) }; });
    await B.waitForTimeout(600);
    if (typeof r === 'object') ok(r.inMemory, 'a tick on the screen lands in the workout that is in memory', r); else console.log('     (no tick button on screen to try: ' + r + ')');
  } else console.log('     (the workout in memory was not replaced in this run)');
  ok(crashes(t, B).length === 0, 'no crashes', crashes(t, B).slice(0, 2));
  await t.close();
}

if (run('newphone')) {
  console.log('4. a real new phone: restore a backup on the first screen (Merge), then relaunch');
  const t = await boot({ seed: fresh, file: FILE }); const p = t.page;
  const bk = JSON.parse(storedText); bk.app = 'gymlog'; bk.format = 2; bk.exportedAt = '2026-11-01T10:00:00.000Z'; bk.version = '2.0.0';
  ok(await route(p) === 'onboarding' && await p.evaluate((k) => localStorage.getItem(k), KEY) === null, 'first screen, nothing stored');
  await p.evaluate(() => Act.run('pf:obRestore', document.body)); await p.waitForTimeout(700);
  await p.click('.sheet .choice:has-text("Paste backup text")'); await p.waitForTimeout(800);
  await p.evaluate((txt) => { const el = document.querySelector('#pf-paste'); el.value = txt; }, JSON.stringify(bk));
  await p.evaluate(() => Act.run('pf:pasteGo', document.querySelector('[data-act="pf:pasteGo"]'))); await p.waitForTimeout(900);
  await p.click('[data-act="pf:impApply"][data-mode="merge"]'); await p.waitForTimeout(1500);
  const d = await disk(p); const k = keptStored(d);
  ok(k.all && d.sessions.length === 63 && d.profile.onboarded, 'the whole backup is on the phone (workouts, plan, pinned, forest shape, settings) and setup is done', k);
  ok(!('app' in d) && !('format' in d) && !('exportedAt' in d) && !('version' in d), 'the file\'s envelope is not in the stored log', Object.keys(d));
  await p.reload(); await p.waitForTimeout(1400);
  ok(await route(p) === 'home' && await p.evaluate(() => S.sessions.length) === 63, 'after a relaunch: Home with 63 workouts');
  ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
  await t.close();
}
done('qa-st2-handover-02-firstuse ' + FILE);
