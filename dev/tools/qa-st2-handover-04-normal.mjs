// qa-st2 handover 04. Ordinary saves on the rewritten storage core, each spot-checked once against the public preview build.
//   node tools/qa-st2-handover-04-normal.mjs [tabs|full|finishfull|corrupt|reset|copy|recopy]
// Every case runs on dist/next.html (new) and dist/qa-st2-old-preview.html (old) and FAILS where the new build is worse.
import { boot, ok, done, tick, seedOf, PREVIEW } from './qa-data-lib.mjs';
const only = process.argv[2] || '';
const run = (n) => !only || only === n;
const OLD = 'dist/qa-st2-old-preview.html';
const NOW = '2026-12-23T12:00:00+02:00';
const demoText = seedOf('demo')['gymlog.v2'];
const KEY = 'gymlog.next';
const BUILDS = [['new', PREVIEW], ['old', OLD]];
const crashes = (t, ...pages) => pages.flatMap(p => p.__errs || []).concat(t.errors.filter(e => e.startsWith('pageerror')));
async function tab(t, file) { const p = await t.ctx.newPage(); p.__errs = []; p.on('pageerror', e => p.__errs.push(String(e.stack || e))); await p.clock.setFixedTime(new Date(NOW)); t.__url = t.__url || t.page.url(); await p.goto(t.__url.replace(/[^/]+\.html.*$/, file.split('/').pop())); await p.waitForTimeout(1400); return p; }
const disk = (p, k = KEY) => p.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return 'UNREADABLE'; } }, k);
const fullPhone = (p, slack) => p.evaluate((slack) => {
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  const cap = total() + slack, orig = Storage.prototype.setItem;
  window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) { if (this !== localStorage) return orig.call(this, k, v); const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length; if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
}, slack);
const res = {};
const both = async (name, fn) => { res[name] = {}; for (const [b, file] of BUILDS) { try { res[name][b] = await fn(file, b); } catch (e) { res[name][b] = { threw: String(e.message).slice(0, 200) }; } console.log(`     ${name} / ${b}: ${JSON.stringify(res[name][b])}`); } return res[name]; };
const seedBoth = { 'gymlog.v2': demoText, 'gymlog.next': demoText };

if (run('tabs')) {
  console.log('1. two tabs edit at once (3-way merge)');
  const r = await both('tabs', async (file) => {
    const t = await boot({ seed: seedBoth, file }); const A = t.page; const B = await tab(t, file);
    // B has unsaved edits when A's save arrives
    await B.evaluate(() => { S.sessions[7].notes = 'B edited 7'; S.sessions[9].notes = 'B edited 9'; S.body.push({ date: '2026-12-22', w: 80.2 }); S.templates = S.templates.filter(x => x.id !== 'tpl_bonus_3'); const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_B'; s.date = '2026-12-22'; S.sessions.push(s); S.settings.restSec = 111; Store.rev++; });
    await A.evaluate(() => { S.sessions[5].notes = 'A edited 5'; S.sessions[9].notes = 'A edited 9'; const gone = S.sessions[3].id; S.sessions.splice(3, 1); const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_A'; s.date = '2026-12-21'; S.sessions.push(s); S.goals.push({ id: 'g_A', type: 'freq', target: 4, created: 1 }); S.profile.weeklyTarget = 6; Store.commit(); Store.flush(); window.__gone = gone; });
    await B.waitForTimeout(900);
    await B.evaluate(() => { Store.flush(); }); await A.waitForTimeout(900);
    const d = await disk(B); const gone = await A.evaluate(() => window.__gone);
    const byNote = (n) => d.sessions.some(s => s.notes === n);
    const out = { n: d.sessions.length, a5: byNote('A edited 5'), b7: byNote('B edited 7'), nine: (d.sessions.find(s => /edited 9/.test(s.notes || '')) || {}).notes, sA: d.sessions.some(s => s.id === 's_A'), sB: d.sessions.some(s => s.id === 's_B'), deletedByA: !d.sessions.some(s => s.id === gone), body: d.body.some(b => b.date === '2026-12-22'), tplGone: !d.templates.some(x => x.id === 'tpl_bonus_3'), goalA: d.goals.some(g => g.id === 'g_A'), rest: d.settings.restSec, target: d.profile.weeklyTarget, aSame: await A.evaluate(() => S.sessions.length), crashes: crashes(t, B).length };
    await t.close(); return out;
  });
  ok(r.new.a5 && r.new.b7 && r.new.sA && r.new.sB && r.new.body && r.new.goalA && r.new.deletedByA && r.new.tplGone && r.new.n === 64, 'new build: edits, additions and deletions of both tabs are all in the stored log', r.new);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}

if (run('full')) {
  console.log('2. a save while storage is full, then room again');
  const r = await both('full', async (file) => {
    const t = await boot({ seed: seedBoth, file }); const p = t.page;
    await fullPhone(p, 0);
    const before = await p.evaluate((k) => localStorage.getItem(k), KEY);
    await p.evaluate(() => { const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_full'; s.date = '2026-12-22'; s.notes = 'x'.repeat(3000); S.sessions.push(s); Store.commit(); }); await p.waitForTimeout(700);
    const mid = await p.evaluate((k) => ({ ok: Store.lastWriteOk, quota: Store.quotaHit, inMem: S.sessions.some(s => s.id === 's_full'), banner: !!document.getElementById('sys-banner') }), KEY);
    const same = (await p.evaluate((k) => localStorage.getItem(k), KEY)) === before;
    await p.evaluate(() => { window.__room(); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); }); await p.waitForTimeout(700);
    const d = await disk(p);
    const out = { mid, storedUnchangedWhileFull: same, storedAfterRoom: d.sessions.some(s => s.id === 's_full'), n: d.sessions.length, quotaAfter: await p.evaluate(() => Store.quotaHit), crashes: crashes(t).length };
    await t.close(); return out;
  });
  ok(r.new.storedUnchangedWhileFull && r.new.mid.inMem && r.new.storedAfterRoom && !r.new.quotaAfter, 'new build: nothing is damaged while full, and the workout is stored once there is room', r.new);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}

if (run('finishfull')) {
  console.log('3. finishing a workout while storage is full, then the app is killed');
  const r = await both('finishfull', async (file) => {
    const t = await boot({ seed: seedBoth, file }); const p = t.page;
    await p.evaluate(() => { Workout.start({ tplId: 'tpl_monday' }); }); await p.waitForTimeout(1000);
    await tick(t, 3); await p.waitForTimeout(600);
    await fullPhone(p, 0);
    await p.evaluate(() => Act.run('wk:finish', document.body)); await p.waitForTimeout(800);
    if (await p.$('.dialog [data-dv="1"]')) { await p.waitForTimeout(450); await p.click('.dialog [data-dv="1"]'); } await p.waitForTimeout(1200);
    const mid = await p.evaluate(() => ({ n: S.sessions.length, active: !!S.active, toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.slice(0, 60)) }));
    const draft = await disk(p, KEY + '.active'); const d = await disk(p);
    await p.reload(); await p.waitForTimeout(1400);         // (the reload also lifts the limit: the phone has room again after a relaunch)
    const re = await p.evaluate(() => ({ n: S.sessions.length, active: !!S.active, done: S.active ? S.active.ex.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0) : 0 }));
    const out = { mid: { n: mid.n, active: mid.active }, storedLogN: d.sessions.length, draftKept: !!draft, afterRelaunch: re, nothingLost: re.n === 64 || (re.active && re.done === 3), crashes: crashes(t).length };
    console.log('       toasts: ' + JSON.stringify(mid.toast));
    await t.close(); return out;
  });
  ok(r.new.nothingLost, 'new build: after the relaunch the workout is in the log, or still in progress with its 3 ticked sets', r.new);
  ok(r.new.nothingLost === r.old.nothingLost && r.new.draftKept === r.old.draftKept, 'same safety as the public preview build', r);
}

if (run('corrupt')) {
  console.log('4. the own log is corrupt at launch (kept aside once), relaunch twice');
  const r = await both('corrupt', async (file) => {
    const cut = demoText.slice(0, 20000);
    const t = await boot({ seed: { 'gymlog.v2': demoText, 'gymlog.next': cut }, file }); const p = t.page;
    await p.reload(); await p.waitForTimeout(1300); await p.reload(); await p.waitForTimeout(1300);
    const out = await p.evaluate((cut) => ({ aside: Object.keys(localStorage).filter(k => k.indexOf('gymlog.next.unreadable.') === 0).length, asideSame: Object.keys(localStorage).some(k => k.indexOf('gymlog.next.unreadable.') === 0 && localStorage.getItem(k) === cut), ownUntouched: localStorage.getItem('gymlog.next') === cut, failed: !!Store.loadFailed, sheet: !!document.querySelector('.sheet'), route: Router.cur().name, n: S.sessions.length }), cut);
    // the owner logs something while the sheet is up: nothing may be written over the damaged log
    await p.evaluate(() => { S.body.push({ date: '2026-12-23', w: 80 }); Store.commit(); Store.flush(); window.dispatchEvent(new Event('pagehide')); }); await p.waitForTimeout(500);
    out.stillUntouched = await p.evaluate((cut) => localStorage.getItem('gymlog.next') === cut, cut);
    out.live = (await p.evaluate(() => localStorage.getItem('gymlog.v2'))) === demoText; out.crashes = crashes(t).length;
    await t.close(); return out;
  });
  ok(r.new.aside === 1 && r.new.asideSame && r.new.ownUntouched && r.new.failed && r.new.stillUntouched && r.new.live, 'new build: kept aside once, the damaged log is not written over, the recovery state is on', r.new);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}

if (run('reset')) {
  console.log('5. reset (through the screens), relaunch on the first screen, then undo with the safety copy');
  const r = await both('reset', async (file) => {
    const t = await boot({ seed: seedBoth, file }); const p = t.page;
    await p.evaluate(() => { S.sessions[4].notes = 'MINE'; S.pinned = ['deadlift_bb']; Store.commit(); Store.flush(); Router.tab('profile'); Router.go('data'); }); await p.waitForTimeout(600);
    await p.evaluate(() => Act.run('pf:reset', document.body)); await t.confirm(true);
    await p.waitForSelector('#pf-rs-in', { timeout: 8000 }); await p.waitForTimeout(400);
    await p.evaluate(() => { const i = document.querySelector('#pf-rs-in'); i.value = 'DELETE'; Act.run('pf:resetType', i); Act.run('pf:resetGo', document.querySelector('#pf-rs-go')); }); await p.waitForTimeout(1300);
    const after = await p.evaluate(() => ({ n: S.sessions.length, route: Router.cur().name, copies: Store.getSnapshots().map(c => c.reason + ':' + c.sessions) }));
    const d1 = await disk(p);
    await p.reload(); await p.waitForTimeout(1300);
    const re = await p.evaluate(() => ({ n: S.sessions.length, route: Router.cur().name }));
    // on the first screen after the reset the owner taps Skip, then changes his mind and undoes the reset
    await p.evaluate(() => Act.run('pf:obSkip', document.body)); await p.waitForTimeout(900);
    const undo = await p.evaluate(() => { const c = Store.getSnapshots().find(c => /reset/.test(c.reason)); const okk = Store.restoreSnapshot(c && c.key); return { okk, n: S.sessions.length, note: (S.sessions[4] || {}).notes, pinned: S.pinned, copies: Store.getSnapshots().length }; }); await p.waitForTimeout(500);
    const d2 = await disk(p);
    const out = { afterReset: { n: after.n, route: after.route, storedN: d1 && d1.sessions.length, copy: after.copies.some(c => /reset:63/.test(c)) }, relaunch: re, undo: { okk: undo.okk, n: undo.n, note: undo.note, pinned: undo.pinned }, storedAfterUndo: d2.sessions.length, live: (await p.evaluate(() => localStorage.getItem('gymlog.v2'))) === demoText, crashes: crashes(t).length };
    await t.close(); return out;
  });
  ok(r.new.afterReset.copy && r.new.undo.okk && r.new.undo.n === 63 && r.new.undo.note === 'MINE' && r.new.storedAfterUndo === 63 && r.new.live, 'new build: reset keeps a copy, undo brings back all 63 with the edit, the app log is untouched', r.new);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}

if (run('copy')) {
  console.log('6. the preview\'s first launch copies the app log: one tab, and two tabs opened in the same instant');
  const r = await both('copy', async (file) => {
    const t = await boot({ seed: { 'gymlog.v2': demoText, 'gymlog.v2.active': JSON.stringify({ id: 'w_live', name: 'In the app', date: '2026-12-23', start: Date.parse(NOW) - 6e5, ex: [{ exId: 'bench_bb', key: 'e1', sets: [{ id: 's1', w: 60, r: 8, done: true }] }] }) }, file }); const p = t.page;
    const one = await p.evaluate(() => ({ n: S.sessions.length, copied: !!(S.meta.preview && S.meta.preview.copiedAt), active: !!S.active, stored: !!localStorage.getItem('gymlog.next'), route: Router.cur().name }));
    await t.close();
    // two tabs opened in the same instant on a phone that has never opened the preview (storage is seeded by today's app)
    const t3 = await boot({ seed: { 'gymlog.v2': demoText }, file: '../index.html' });
    const url = new URL('/dev/' + file, t3.page.url()).href;
    const mk = async () => { const q = await t3.ctx.newPage(); q.__errs = []; q.on('pageerror', e => q.__errs.push(String(e))); await q.clock.setFixedTime(new Date(NOW)); return q; };
    const A = await mk(), B = await mk();
    await t3.page.goto('about:blank'); await A.waitForTimeout(300);
    await Promise.all([A.goto(url), B.goto(url)]); await A.waitForTimeout(1600);
    const live0 = await A.evaluate(() => localStorage.getItem('gymlog.v2'));
    const st = async (q) => q.evaluate(() => ({ n: S.sessions.length, copied: !!(S.meta.preview && S.meta.preview.copiedAt), route: Router.cur().name }));
    const a0 = await st(A), b0 = await st(B);
    await A.evaluate(() => { const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_A'; s.date = '2026-12-21'; S.sessions.push(s); Store.commit(); Store.flush(); }); await B.waitForTimeout(800);
    await B.evaluate(() => { const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_B'; s.date = '2026-12-22'; S.sessions.push(s); Store.commit(); Store.flush(); }); await A.waitForTimeout(800);
    const d = await disk(A);
    const two = { a0, b0, storedN: d.sessions.length, sA: d.sessions.some(s => s.id === 's_A'), sB: d.sessions.some(s => s.id === 's_B'), copied: !!(d.meta.preview && d.meta.preview.copiedAt), aN: await A.evaluate(() => S.sessions.length), liveSame: (await A.evaluate(() => localStorage.getItem('gymlog.v2'))) === live0, crashes: A.__errs.length + B.__errs.length };
    await t3.close();
    return { one, two };

  });
  ok(r.new.one.n === 63 && r.new.one.copied && !r.new.one.active && r.new.one.stored && r.new.one.route !== 'onboarding', 'new build: first launch = a copy of the 63 workouts, stored, without the app\'s workout in progress', r.new);
  ok(r.new.two.storedN === 65 && r.new.two.sA && r.new.two.sB && r.new.two.copied && r.new.two.liveSame && r.new.two.a0.n === 63 && r.new.two.b0.n === 63, 'new build: two tabs at once: one copy (63), both tabs\' workouts stored afterwards, the app log untouched', r.new.two);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}

if (run('recopy')) {
  console.log('7. "Copy my log again" through the screen, then undo');
  const r = await both('recopy', async (file) => {
    const t = await boot({ seed: { 'gymlog.v2': demoText }, file }); const p = t.page;
    await p.evaluate(() => { S.sessions[4].notes = 'PREVIEW EDIT'; const s = JSON.parse(JSON.stringify(S.sessions[20])); s.id = 's_pv'; s.date = '2026-12-22'; S.sessions.push(s); Store.commit(); Store.flush(); });
    // the app log moves on meanwhile
    await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('gymlog.v2')); const s = JSON.parse(JSON.stringify(o.sessions[20])); s.id = 's_live_new'; s.date = '2026-12-23'; o.sessions.push(s); window.__live = JSON.stringify(o); localStorage.setItem('gymlog.v2', window.__live); });
    await p.evaluate(() => { Router.tab('profile'); Router.go('data'); }); await p.waitForTimeout(600);
    await p.evaluate(() => Act.run('pf:recopy', document.body)); await t.confirm(true); await p.waitForTimeout(1200);
    const a = await p.evaluate(() => ({ n: S.sessions.length, hasLive: S.sessions.some(s => s.id === 's_live_new'), hasPv: S.sessions.some(s => s.id === 's_pv'), note: S.sessions[4].notes, copies: Store.getSnapshots().map(c => c.reason + ':' + c.sessions), liveSame: localStorage.getItem('gymlog.v2') === window.__live }));
    const d = await disk(p);
    const undo = await p.evaluate(() => { const c = Store.getSnapshots().find(c => /copying again/.test(c.reason)); const okk = Store.restoreSnapshot(c && c.key); return { okk, n: S.sessions.length, hasPv: S.sessions.some(s => s.id === 's_pv'), note: S.sessions[4].notes, liveSame: localStorage.getItem('gymlog.v2') === window.__live }; });
    const out = { after: { n: a.n, hasLive: a.hasLive, hasPv: a.hasPv, note: a.note === 'PREVIEW EDIT', copy: a.copies.some(c => /copying again:64/.test(c)), liveSame: a.liveSame }, storedN: d.sessions.length, undo, crashes: crashes(t).length };
    await t.close(); return out;
  });
  ok(r.new.after.n === 64 && r.new.after.hasLive && !r.new.after.hasPv && r.new.after.copy && r.new.after.liveSame && r.new.undo.okk && r.new.undo.hasPv && r.new.undo.note === 'PREVIEW EDIT' && r.new.undo.liveSame, 'new build: copied again (64), a copy of the preview was kept, undo brings the preview\'s own workout and edit back, the app log is untouched', r.new);
  ok(JSON.stringify(r.new) === JSON.stringify(r.old), 'same outcome as the public preview build', r);
}
done('qa-st2-handover-04-normal');
