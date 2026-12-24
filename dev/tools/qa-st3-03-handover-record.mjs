// qa-st3-03: the hand-over record (gymlog.next.base, written by the preview at every start and after "Copy my log
// again") against sequences on ONE phone. The dangerous direction: an edit made in the preview that is not offered,
// or a question that calls an edit made in the app "edited in the preview".
//  A  bring over with "Use the preview's version", look at the preview once more, then undo the bring-over in the app
//     ("Undo last import or reset"). CONTRACT: "When the log is taken back (a safety copy restored …) the stamp no
//     longer fits, the decisions do not count, and what the preview holds is offered again."
//  A0 control: the same without the look at the preview in between
//  A2 the preview stays open in its tab: edit there, bring over in the app, then edit BACK in the preview
//  B  "Copy my log again" in the preview on a phone that has no room for the fresh copy
//  E  which keys does the preview build write, remove or change (full storage dumps around every action)
//   node tools/qa-st3-03-handover-record.mjs [A|A0|A2|B|E]
import { boot, ok, done, seedOf, PREVIEW, LIVE, tick } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const demo = JSON.parse(seed['gymlog.v2']);
const go = async (t, file, page) => { await (page || t.page).goto(await urlFor(file)); await (page || t.page).waitForTimeout(1500); };
const dump = async (t, page) => { const d = await t.dump(page); delete d.__seeded; return d; };
const info = (t, page) => (page || t.page).evaluate(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, both: i.both, unsure: i.unsure, diff: i.diff }; });
const strip = (t) => t.eval(() => { Router.tab('home'); const b = document.querySelector('.hm-banner'); return b && b.querySelector('[data-act="hm:adopt"]') ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
const question = async (t) => {
  const has = await t.eval(() => { Router.tab('home'); const b = document.querySelector('.hm-banner [data-act="hm:adopt"]'); if (b) b.click(); return !!b; });
  if (!has) return null;
  await t.wait(700);
  const txt = await t.eval(() => { const all = [...document.querySelectorAll('.sheet, .ov, [role="dialog"]')].filter(e => /Keep what is here/.test(e.innerText || '')); const e = all[all.length - 1]; return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; });
  await t.page.keyboard.press('Escape'); await t.wait(500);
  return txt;
};
const dropQuestion = async (t) => {
  await t.eval(() => { Router.go('data'); }); await t.wait(600);
  await t.eval(() => { Act.run('pf:dropPreview', document.body); }); await t.wait(700);
  const txt = (await t.dialogText() || '').replace(/\s+/g, ' ').trim();
  await t.confirm(false);
  return txt;
};
const previewEdits = () => {
  S.templates[1].name = 'Renamed in the preview'; S.sessions[5].notes = 'note written in the preview';
  S.sessions.push(Object.assign(JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])), { id: 'pv_new_1', date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00+02:00'), name: 'Logged in the preview' }));
  Store.commit(); return Store.flush();
};
const liveState = (t) => t.eval(() => ({ t1: S.templates[1].name, n5: S.sessions[5].notes || '', hasNew: S.sessions.some(x => x.id === 'pv_new_1'), n: S.sessions.length }));

for (const withLook of [true, false]) {
  const name = withLook ? 'A' : 'A0';
  if (!want(name)) continue;
  console.log(name + (withLook ? '. bring over ("Use the preview\'s version"), open the preview once more, undo the bring-over in the app' : '. control: bring over, undo the bring-over in the app (the preview is not opened in between)'));
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  ok(await t.eval(previewEdits) === true, 'in the preview: a routine renamed, a note on an old workout, one new workout logged (stored)');
  await go(t, LIVE);
  const i1 = await info(t);
  ok(i1 && i1.extra === 1 && i1.changed === 2 && i1.both === 0 && i1.unsure === 0, 'the app offers 1 workout and 2 changes made in the preview', i1);
  const r = await t.eval(() => Store.adoptPreview({ takeChanged: true }));
  ok(r && r.added === 1 && r.taken === 2 && r.stored === true, '"Use the preview\'s version": 1 added, 2 taken over, stored', r);
  ok(JSON.stringify(await liveState(t)) === JSON.stringify({ t1: 'Renamed in the preview', n5: 'note written in the preview', hasNew: true, n: 64 }), 'the app now has the preview\'s versions');
  if (withLook) { await go(t, PREVIEW); ok(await t.eval(() => S.sessions.length) === 64, 'the preview is opened once more (nothing is done there)'); }
  await go(t, LIVE);
  const back = await t.eval(() => { const c = Store.getSnapshots().find(x => x.reason === 'before bringing over from the preview'); return c ? Store.restoreSnapshot(c.key) : null; });
  ok(back === true, 'in the app the safety copy "before bringing over from the preview" is put back (the bring-over is undone)');
  ok(JSON.stringify(await liveState(t)) === JSON.stringify({ t1: demo.templates[1].name, n5: demo.sessions[5].notes || '', hasNew: false, n: 63 }), 'the app\'s log is as it was before the bring-over', await liveState(t));
  await go(t, LIVE);                                         // a relaunch of the app
  const i2 = await info(t), s = await strip(t), q = await question(t);
  console.log('     offered after the undo: ' + JSON.stringify(i2 && { extra: i2.extra, changed: i2.changed, both: i2.both, unsure: i2.unsure }));
  console.log('     strip: ' + s);
  console.log('     question: ' + q);
  ok(i2 && i2.extra === 1, 'the workout logged in the preview is offered again', i2);
  ok(i2 && i2.changed === 2, 'the two edits made in the preview are offered again (CONTRACT: "the decisions do not count, and what the preview holds is offered again")', i2 && { changed: i2.changed, diff: i2.diff });
  // what the owner gets by following the strip, and what "Delete the preview's data" then says
  const r2 = await t.eval(() => Store.adoptPreview({ takeChanged: true }));
  const st = await liveState(t);
  console.log('     after "Bring over" once more: ' + JSON.stringify(r2 && { added: r2.added, taken: r2.taken, left: r2.left }) + ' -> app: ' + JSON.stringify(st));
  ok(st.t1 === 'Renamed in the preview' && st.n5 === 'note written in the preview', 'bringing over again with "Use the preview\'s version" gives the app the preview\'s edits', st);
  const dq = await dropQuestion(t);
  console.log('     "Delete the preview\'s data" asks: ' + dq);
  const stillOnlyThere = st.t1 !== 'Renamed in the preview' || st.n5 !== 'note written in the preview';
  ok(!(stillOnlyThere && /Nothing in its log is waiting to be brought over/.test(dq)), 'the delete question does not say "Nothing in its log is waiting" while the preview\'s edits are only there', dq);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('A2')) {
  console.log('A2. the preview stays open in its tab: rename there, bring over in the app, then rename BACK in the preview');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const orig = demo.templates[1].name;
  await t.eval(() => { S.templates[1].name = 'Renamed in the preview'; Store.commit(); return Store.flush(); });
  const app = await t.ctx.newPage(); await go(t, LIVE, app);
  const i1 = await info(t, app);
  ok(i1 && i1.changed === 1, 'the app (second tab) offers the rename', i1);
  const r = await app.evaluate(() => Store.adoptPreview({ takeChanged: true }));
  ok(r && r.taken === 1 && await app.evaluate(() => S.templates[1].name) === 'Renamed in the preview', 'the app takes it over');
  // back in the preview tab, which was never reloaded: the owner changes their mind
  await t.eval((orig) => { S.templates[1].name = orig; Store.commit(); return Store.flush(); }, orig);
  ok(JSON.parse((await dump(t))['gymlog.next']).templates[1].name === orig, 'the preview (same tab, not reloaded) renames it back; stored');
  await go(t, LIVE, app);                                    // the app is opened again
  const i2 = await info(t, app);
  console.log('     app: "' + await app.evaluate(() => S.templates[1].name) + '", preview: "' + orig + '", offered: ' + JSON.stringify(i2 && { changed: i2.changed, both: i2.both, unsure: i2.unsure }));
  ok(i2 && i2.changed === 1, 'the later edit made in the preview (the rename back) is offered (CONTRACT: "only a real later change in the preview is")', i2);
  // control: the same when the preview was reloaded before the edit back
  await go(t, PREVIEW);
  await t.eval(() => { S.templates[1].name = 'Second rename in the preview'; Store.commit(); return Store.flush(); });
  await go(t, LIVE, app);
  const i3 = await info(t, app);
  ok(i3 && i3.changed === 1, 'control: any other later edit in the preview is offered', i3);
  await t.close();
}

if (want('B')) {
  console.log('B. "Copy my log again" in the preview on a phone without room for the fresh copy');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  // today's app goes on (written straight into its log, as today's app stores it): a rename, a note, 30 more workouts
  await t.eval(() => {
    const o = JSON.parse(localStorage.getItem('gymlog.v2')); o.templates[0].name = 'Renamed in the app'; o.sessions[3].notes = 'note written in the app';
    const s = JSON.stringify(o.sessions[o.sessions.length - 1]); for (let i = 0; i < 30; i++) o.sessions.push(Object.assign(JSON.parse(s), { id: 'app_new_' + i, date: '2026-12-21' }));
    localStorage.setItem('gymlog.v2', JSON.stringify(o));
  });
  await go(t, PREVIEW);
  const before = await dump(t);
  const base0 = JSON.parse(before['gymlog.next.base']);
  // the phone: room for the safety copy "before copying again" and 4000 characters more; the fresh log needs about 25000 more than the old one
  const room = await t.eval(() => {
    const orig = Storage.prototype.setItem, snap = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
    const d = snap(); Store.snapshot('dry run'); const n = (localStorage.getItem('gymlog.next.snapshots') || '').length + 'gymlog.next.snapshots'.length;
    localStorage.clear(); for (const k of Object.keys(d)) orig.call(localStorage, k, d[k]);
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    const cap = total() + n + 4000;
    Storage.prototype.setItem = function (k, v) {
      if (this !== localStorage) return orig.call(this, k, v);
      const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
      if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      return orig.call(this, k, v);
    };
    Store._warnedAt = 0;
    return n + 4000;
  });
  await t.eval(() => { Router.go('data'); }); await t.wait(600);
  await t.eval(() => { Act.run('pf:recopy', document.body); });
  await t.confirm(true); await t.wait(1200);
  const toasts = await t.toasts(), dlg = await t.dialogText();
  const after = await dump(t);
  const mem = await t.eval(() => ({ n: S.sessions.length, t0: S.templates[0].name }));
  const storedLog = JSON.parse(after['gymlog.next']), base1 = JSON.parse(after['gymlog.next.base']);
  console.log('     room ' + room + '; the screen says: toasts ' + JSON.stringify(toasts) + (dlg ? '; dialog ' + JSON.stringify(dlg) : ''));
  console.log('     in the app (memory): ' + mem.n + ' workouts, routine "' + mem.t0 + '"; STORED preview log: ' + storedLog.sessions.length + ' workouts, routine "' + storedLog.templates[0].name + '"');
  const copiedSaid = toasts.some(x => /^Copied \d+ workouts?/.test(x));
  ok(!(copiedSaid && storedLog.sessions.length !== mem.n), 'the screen does not say "Copied N workouts" while the stored preview log is still the old one', { toasts, stored: storedLog.sessions.length });
  const tpl0 = demo.templates[0].id, s3 = demo.sessions[3].id;
  console.log('     record for the routine: ' + base0.templates[tpl0] + ' -> ' + base1.templates[tpl0] + '; for the workout: ' + base0.sessions[s3] + ' -> ' + base1.sessions[s3]);
  ok(base1.templates[tpl0] === base0.templates[tpl0] && base1.sessions[s3] === base0.sessions[s3], 'the record of what both logs have in common is not moved to content the stored preview log does not hold (CONTRACT: "an entry is only set while both logs hold the same content")', { routine: [base0.templates[tpl0], base1.templates[tpl0]] });
  // later: the preview is opened again (room or not), then the app takes over
  await go(t, PREVIEW);
  const pv = await t.eval(() => ({ n: S.sessions.length, t0: S.templates[0].name }));
  console.log('     the preview after a relaunch: ' + pv.n + ' workouts, routine "' + pv.t0 + '"');
  await go(t, LIVE);
  const i = await info(t), s = await strip(t), q = await question(t);
  console.log('     at the switch the app offers: ' + JSON.stringify(i && { extra: i.extra, changed: i.changed, both: i.both, unsure: i.unsure }));
  console.log('     strip: ' + s);
  console.log('     question: ' + q);
  ok(i && i.changed === 0, 'a rename and a note made IN THE APP are not offered as changes made in the preview', i && { changed: i.changed, diff: i.diff });
  ok(!(q && /Edited in the preview since it copied your log\./.test(q)), 'the question does not say "Edited in the preview" about edits that were made in the app', q);
  if (i && i.changed) {
    const r = await t.eval(() => Store.adoptPreview({ takeChanged: true }));
    const st = await t.eval(() => ({ t0: S.templates[0].name, n3: S.sessions[3].notes || '' }));
    console.log('     "Use the preview\'s version": ' + JSON.stringify(r && { taken: r.taken }) + ' -> the app\'s routine is now "' + st.t0 + '", the note "' + st.n3 + '"');
    ok(st.t0 === 'Renamed in the app' && st.n3 === 'note written in the app', 'the app keeps the rename and the note that were made in it', st);
  }
  await t.close();
}

if (want('E')) {
  console.log('E. keys the preview build writes, removes or changes');
  const foreign = { 'gymlog.v2': seed['gymlog.v2'], 'gymlog.v2.active': JSON.stringify({ id: 'w_app', name: 'In progress in the app', ex: [{ exId: 'pullup', key: 'e1', sets: [{ id: 's1', w: 0, r: 8, done: true }] }], start: 1, date: '2026-12-23' }),
    'gymlog.v2.snapshots': JSON.stringify({ v: 1, pool: {}, gens: [] }), 'gymlog.v2.snapshot': JSON.stringify({ at: 5, reason: 'before import', state: { sessions: [] } }), 'gymlog.v2.pvseen': JSON.stringify({ '@': 1, sessions: {} }), 'gymlog.v2.ui': '{"phase":"day"}',
    'gymlog.v2.trdraft': '{"v":1,"items":[]}', 'gymlog': JSON.stringify({ sessions: [{ id: '2024-01-01T10:00:00.000Z', date: '2024-01-01', day: 'MONDAY', exercises: [{ name: 'Bench Press', sets: [{ weight: 50, reps: 8 }] }] }] }),
    'gymlog_theme': 'dark', 'gymlog_draft': '{"x":1}', 'gymlog_bonus': '[]', 'gymlog_variants': '{}', 'gymlog_named_v1': '1', 'gymlog_v1_snapshot': '{"at":1}', 'gymlog.nextdoor': 'not ours', 'another.app': 'x' };
  const t = await boot({ seed: foreign, file: PREVIEW, now: undefined, wait: 1500 });
  const mine = (k) => k === 'gymlog.next' || k.startsWith('gymlog.next.');
  const bad = [];
  const check = async (what) => { const d = await dump(t); const ch = Object.keys({ ...foreign, ...d }).filter(k => !mine(k) && foreign[k] !== d[k]); if (ch.length) bad.push(what + ': ' + ch.join(', ')); return d; };
  const steps = [];
  const step = async (what, fn) => { try { await fn(); } catch (e) { steps.push(what + ' (could not be driven: ' + String(e.message || e).slice(0, 80) + ')'); return; } await t.wait(350); await check(what); steps.push(what); };
  await step('first launch (copies the app\'s log)', async () => {});
  await step('relaunch', async () => { await go(t, PREVIEW); });
  await step('edit a routine, a body entry, a goal; save', async () => { await t.eval(() => { S.templates[0].name = 'x'; S.body.push({ date: '2026-12-22', w: 80 }); S.goals[0].target = 99; Store.commit(); Store.flush(); }); });
  await step('start a workout, tick two sets', async () => { await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await t.wait(700); await tick(t, 2); await t.eval(() => { Store.flushActive(); }); });
  await step('leave the page (pagehide + hidden)', async () => { await t.eval(() => { window.dispatchEvent(new Event('pagehide')); }); });
  await step('change the look', async () => { await t.eval(() => { S.settings.theme = 'night'; S.settings.accent = 'autumn'; Store.commit(); Theme.apply({ force: true }); Store.flush(); }); });
  await step('safety copy, Replace with a backup, Merge', async () => { await t.eval(() => { const txt = Backup.json(); Store.applyImport(Store.parseImport(txt), 'replace'); const o = JSON.parse(txt); o.sessions.push(Object.assign({}, o.sessions[0], { id: 'm1' })); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'merge'); }); });
  await step('restore a safety copy', async () => { await t.eval(() => Store.restoreSnapshot()); });
  await step('"Copy my log again" through the screen', async () => { await t.eval(() => { Router.tab('home'); Router.go('data'); }); await t.wait(500); await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.confirm(true); await t.wait(900); });
  await step('reset through the screen (type DELETE)', async () => {
    await t.eval(() => { Act.run('pf:reset', document.body); }); await t.confirm(true); await t.wait(600);
    await t.eval(() => { const i = document.querySelector('#pf-rs-in'); i.value = 'DELETE'; i.dispatchEvent(new Event('input', { bubbles: true })); Act.run('pf:resetType', i); });
    await t.wait(200); await t.eval(() => { Act.run('pf:resetGo', document.querySelector('#pf-rs-go')); }); await t.wait(1200);
    if (await t.eval(() => S.sessions.length) !== 0) throw new Error('the reset did not happen');
  });
  await step('relaunch on the first screen after the reset', async () => { await go(t, PREVIEW); });
  await step('undo the reset (restore), delete the safety copies', async () => { await t.eval(() => { Store.restoreSnapshot(Store.getSnapshots().find(c => c.sessions > 0).key); Store.dropSnapshots(); }); });
  await step('damaged preview log at launch (kept aside), then "Start fresh"', async () => { await t.eval(() => { localStorage.setItem('gymlog.next', '{"sessions":[{'); }); await go(t, PREVIEW); await t.eval(() => { Store.resolveLoadFailure(); S.profile.onboarded = false; Store.commit(); Store.flush(); }); });
  await step('preview log gone: launch copies the app\'s log again', async () => { await t.eval(() => { Object.keys(localStorage).filter(k => k === 'gymlog.next' || k.startsWith('gymlog.next.')).forEach(k => localStorage.removeItem(k)); }); await go(t, PREVIEW); });
  console.log('     driven: ' + steps.join(' | '));
  ok(bad.length === 0, 'after none of these has a key outside gymlog.next / gymlog.next.* been written, removed or changed (the app\'s log, draft, copies, decisions, look, first-version data, other keys)', bad);
  const d = await dump(t);
  console.log('     the preview\'s own keys at the end: ' + Object.keys(d).filter(mine).sort().join(', '));
  await t.close();
  // no log of the app at all, only first-version data: the preview converts it without writing outside its keys
  const v1 = seedOf('legacy');
  const t2 = await boot({ seed: v1, file: PREVIEW, now: undefined, wait: 1500 });
  const d2 = await dump(t2);
  const ch2 = Object.keys({ ...v1, ...d2 }).filter(k => !mine(k) && v1[k] !== d2[k]);
  ok(ch2.length === 0, 'first-version data only: the preview converts it and writes nothing outside its own keys (' + (await t2.eval(() => S.sessions.length)) + ' workouts converted)', ch2);
  await t2.close();
}
done('qa-st3-03-handover-record');
