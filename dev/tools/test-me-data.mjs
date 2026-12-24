// Me page, backup and data: export, import (merge and replace, with the preview sheet), safety copies, reset,
// "copy my log again". The preview build must never write a key of the live app (contract rule 15).
// Usage: node tools/test-me-data.mjs [--file dist/me.html] [--live dist/me-live.html]
//   --file  a PREVIEW build (python3 build.py --channel preview --only 45-profile --out dist/me.html)
//   --live  a LIVE build of the same parts (python3 build.py --only 45-profile --out dist/me-live.html)
import { open } from './harness.mjs';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const FILE = arg('--file', 'dist/me.html'), LIVE = arg('--live', 'dist/me-live.html');
const base = { tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00' };
let fail = 0, n = 0;
const ok = (name, cond, info) => { n++; if (!cond) fail++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined && info !== '' ? '  ' + info : '')); };
const read = (f) => JSON.parse(fs.readFileSync(path.join(HERE, 'seeds', f + '.json'), 'utf8'));
// the phone of someone who used the first version, then the live app: v1 keys + the live v2 key + a live editor draft
const seed = { ...read('legacy'), ...read('demo'), 'gymlog.v2.trdraft': JSON.stringify({ v: 1, items: [] }) };
const str = (v) => typeof v === 'string' ? v : JSON.stringify(v);
const liveBefore = Object.fromEntries(Object.entries(seed).map(([k, v]) => [k, str(v)]));
const liveKeys = Object.keys(liveBefore);
const N = JSON.parse(liveBefore['gymlog.v2']).sessions.length;

// ================================================================= PREVIEW BUILD
{
  const t = await open({ ...base, seed, file: FILE });
  await t.ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const wait = (ms) => t.page.waitForTimeout(ms || 400);
  const st = () => t.eval(() => ({ n: S.sessions.length, name: S.profile.name, route: Router.cur().name, tpl: S.templates.length, snaps: Store.getSnapshots().map(x => ({ key: x.key, reason: x.reason, n: x.sessions })) }));
  const toast = () => t.eval(() => [...document.querySelectorAll('.toast')].map(x => x.innerText.trim()).join(' | '));
  const untouched = async (label) => {
    const now = await t.eval(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('gymlog') && !k.startsWith('gymlog.next')).map(k => [k, localStorage.getItem(k)])));
    const changed = liveKeys.filter(k => now[k] !== liveBefore[k]), extra = Object.keys(now).filter(k => !liveKeys.includes(k));
    ok('live and v1 keys byte-identical ' + label, changed.length === 0 && extra.length === 0, (changed.length ? 'changed: ' + changed.join() : liveKeys.length + ' keys') + (extra.length ? ' new: ' + extra.join() : ''));
  };
  const toData = async () => { await t.eval(() => { Router.tab('home'); Router.go('data'); }); await wait(500); };
  const confirm = async () => { await wait(420); await t.page.click('.dialog [data-dv="1"]'); await wait(420); };
  const paste = async (text) => { await t.page.click('[data-act="pf:importPaste"]'); await wait(450); await t.page.fill('#pf-paste', text); await t.page.click('[data-act="pf:pasteGo"]'); await wait(600); };

  let a = await t.eval(() => ({ ch: CHANNEL, key: STORE_KEY, n: S.sessions.length }));
  ok('preview build on its own key, with a copy of the log', a.ch === 'preview' && a.key === 'gymlog.next' && a.n === N, JSON.stringify(a));
  await toData();
  a = await t.eval(() => ({ pv: document.getElementById('pf-preview').innerText, btn: !!document.querySelector('[data-act="pf:recopy"]:not([disabled])'), sec: document.getElementById('pf-sec-data').innerText }));
  ok('preview panel: what it is, the date and size of the copy, the state of the real log', new RegExp(`This is a preview\\. It works on a copy of your log from Dec 23, 2026 \\(${N}\\sworkouts\\)\\.`).test(a.pv) && new RegExp(`Your real log has ${N} workouts, nothing newer`).test(a.pv) && a.btn, a.pv.replace(/\n+/g, ' / '));
  ok('the age of the last backup is shown (the copied log was backed up 20 days ago)', /Last backup 20 days ago/.test(a.sec));

  // ---- export
  const [dl] = await Promise.all([t.page.waitForEvent('download'), t.page.click('[data-act="pf:backup"]')]);
  const file = path.join('/tmp', 'me-backup-' + process.pid + '.json'); await dl.saveAs(file);
  const backupText = fs.readFileSync(file, 'utf8'); const backup = JSON.parse(backupText);
  await wait(500);
  a = await t.eval(() => ({ last: S.meta.lastBackup, sec: document.getElementById('pf-sec-data').innerText, primary: document.querySelector('[data-act="pf:backup"]').className }));
  ok('export: a backup file with every workout', dl.suggestedFilename() === 'gymlog-backup-2026-12-23.json' && JSON.stringify(backup).includes('"sessions"') && backupText.length > 10000, dl.suggestedFilename() + ' ' + backupText.length + ' bytes');
  ok('export: the page now says "Last backup today"', !!a.last && /Last backup today/.test(a.sec), a.primary);
  await t.page.click('[data-act="pf:copy"]'); await wait(400);
  const clip = await t.eval(() => navigator.clipboard.readText().catch(() => null));
  ok('copy: the backup as text', /Backup copied/.test(await toast()) && (clip == null || clip.length === backupText.length || JSON.parse(clip).state !== undefined || clip.includes('"sessions"')), clip == null ? 'clipboard not readable here, toast only' : clip.length + ' chars');

  // ---- import: something that is not a backup
  await paste('hello, this is not a backup'); await wait(300);
  a = await t.eval(() => ({ dlg: (document.querySelector('.dialog') || {}).innerText || '', n: S.sessions.length }));
  ok('import: text that is not a backup is refused with a reason', /cannot be imported/i.test(a.dlg) && a.n === N, a.dlg.replace(/\n+/g, ' / ').slice(0, 120));
  await confirm();

  // ---- import: merge, with the preview sheet
  await t.eval(() => { S.sessions.splice(0, 5); S.profile.name = 'Changed'; Store.commit(); Store.flush(true); }); await wait(300);
  await paste(backupText);
  a = await t.eval(() => ({ sheet: (document.querySelector('.pf-imp') || {}).innerText || '', n: S.sessions.length }));
  ok('import preview: kind, date range, counts, merge and replace explained; nothing changed yet', /Gym Log backup/.test(a.sheet) && new RegExp('\\b' + N + '\\s*\\n?\\s*workouts', 'i').test(a.sheet) && /Sep 12, 2026 – Dec 21, 2026/.test(a.sheet) && /Merge/.test(a.sheet) && /Replace everything/.test(a.sheet) && /safety copy/.test(a.sheet) && a.n === N - 5, a.sheet.replace(/\n+/g, ' / ').slice(0, 160));
  await t.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await wait(600);
  a = await st();
  ok('merge: the 5 missing workouts are added, nothing else is overwritten', a.n === N && a.name === 'Changed' && /Added 5 workouts/.test(await toast()), JSON.stringify({ n: a.n, name: a.name, toast: await toast() }));
  ok('merge: a safety copy was saved first', a.snaps.length >= 1 && a.snaps[0].n === N - 5, JSON.stringify(a.snaps));
  await untouched('after export and merge');
  await toData(); await paste(backupText);
  await t.page.click('[data-act="pf:impApply"][data-mode="merge"]'); await wait(600);
  ok('merge again: nothing is duplicated', (await st()).n === N && /Already up to date/.test(await toast()), await toast());

  // ---- import: replace, from a file
  await t.eval(() => { S.sessions.splice(0, 10); S.templates.pop(); Store.commit(); Store.flush(true); }); await wait(300);
  const tplBefore = (await st()).tpl;
  await toData();
  const [fc] = await Promise.all([t.page.waitForEvent('filechooser'), t.page.click('[data-act="pf:importFile"]')]);
  await fc.setFiles(file); await wait(700);
  ok('import from a file opens the same preview', await t.eval(() => /Gym Log backup/.test((document.querySelector('.pf-imp') || {}).innerText || '')));
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await wait(420);
  a = await t.eval(() => ({ dlg: (document.querySelector('.dialog') || {}).innerText || '', n: S.sessions.length }));
  ok('replace asks first, in danger style, and has changed nothing yet', /Replace everything\?/.test(a.dlg) && a.n === N - 10 && await t.eval(() => !!document.querySelector('.dialog .btn.danger[data-dv="1"]')));
  await t.page.click('.dialog [data-dv="0"]'); await wait(420);
  ok('cancel keeps everything', (await st()).n === N - 10);
  await t.page.click('[data-act="pf:impApply"][data-mode="replace"]'); await confirm(); await wait(400);
  a = await st();
  ok('replace: the log is the backup again', a.n === N && a.name === 'Alex' && a.tpl === tplBefore + 1 && new RegExp(`Restored ${N} workouts`).test(await toast()), JSON.stringify({ n: a.n, name: a.name, tpl: a.tpl }));
  await untouched('after replace');

  // ---- safety copy: undo the replace
  await toData();
  a = await t.eval(() => (document.querySelector('[data-act="pf:restoreSnap"]') || {}).innerText || '');
  ok('"Undo last import or reset" is offered with its time and reason', /Undo last import or reset/.test(a) && /Dec 23/.test(a), a.replace(/\n+/g, ' / '));
  await t.page.click('[data-act="pf:restoreSnap"]'); await wait(450);
  if (await t.eval(() => !!document.querySelector('.choice'))) { await t.page.click('.choice >> nth=0'); await wait(450); }
  await confirm(); await wait(300);
  a = await st();
  ok('restore: back to the log as it was before the replace', a.n === N - 10 && a.name === 'Changed' && a.tpl === tplBefore && /Data restored/.test(await toast()), JSON.stringify({ n: a.n, name: a.name, tpl: a.tpl }));
  await untouched('after restoring a safety copy');

  // ---- copy my log again
  await toData();
  await t.page.click('[data-act="pf:recopy"]'); await wait(420);
  a = await t.eval(() => ({ dlg: (document.querySelector('.dialog') || {}).innerText || '', n: S.sessions.length }));
  ok('"Copy my log again" asks first and says the real log is not changed', /Copy my log again\?/.test(a.dlg) && /real log is not changed/.test(a.dlg) && a.n === N - 10, a.dlg.replace(/\n+/g, ' / ').slice(0, 140));
  await t.page.click('.dialog [data-dv="1"]'); await wait(600);
  a = await t.eval(() => ({ n: S.sessions.length, name: S.profile.name, pv: S.meta.preview, route: Router.cur().name, panel: (document.getElementById('pf-preview') || {}).innerText || '', ach: Object.keys(S.achievements).length }));
  ok('copied again: the preview holds the real log, the page stays where it was', a.n === N && a.name === 'Alex' && a.pv && a.pv.sessions === N && a.route === 'data' && new RegExp(`\\(${N}\\sworkouts\\)`).test(a.panel) && a.ach > 0, JSON.stringify({ n: a.n, name: a.name, route: a.route }));
  await untouched('after copying again');

  // ---- CSV and calendar
  const [csv] = await Promise.all([t.page.waitForEvent('download'), t.page.click('[data-act="pf:csv"]')]);
  const csvFile = path.join('/tmp', 'me-sets-' + process.pid + '.csv'); await csv.saveAs(csvFile);
  const lines = fs.readFileSync(csvFile, 'utf8').trim().split('\r\n');
  const sets = await t.eval(() => S.sessions.reduce((n, s) => n + (s.ex || []).reduce((m, e) => m + (e.sets || []).length, 0), 0));
  ok('CSV: a header and one line per set', /^\ufeff?Date,Time,Workout,Exercise,Set,Type,Weight \(kg\),Reps/.test(lines[0]) && lines.length === sets + 1, lines.length - 1 + ' of ' + sets + ' sets');
  await wait(300);
  const hasWeek = await t.eval(() => S.plan && S.plan.mode !== 'rotation' && Object.keys(S.plan.week || {}).some(k => Tpl.get(S.plan.week[k])));
  await t.page.click('[data-act="pf:ics"]'); await wait(450);
  if (hasWeek) {
    await t.page.fill('#dlg-input', '07:30');
    const [ics] = await Promise.all([t.page.waitForEvent('download'), t.page.click('.dialog [data-dv="ok"]')]);
    const icsFile = path.join('/tmp', 'me-plan-' + process.pid + '.ics'); await ics.saveAs(icsFile);
    const txt = fs.readFileSync(icsFile, 'utf8');
    ok('calendar file: one weekly event per planned day, at the chosen time', /BEGIN:VCALENDAR/.test(txt) && (txt.match(/BEGIN:VEVENT/g) || []).length >= 1 && /T073000/.test(txt) && /RRULE:FREQ=WEEKLY/.test(txt), (txt.match(/BEGIN:VEVENT/g) || []).length + ' events');
    fs.unlinkSync(icsFile);
  } else {
    ok('calendar: without a weekly schedule it explains and offers to open the plan', /No weekly schedule yet/.test(await t.eval(() => (document.querySelector('.dialog') || {}).innerText || '')));
    await t.page.click('.dialog [data-dv="0"]');
  }
  await wait(500);

  // ---- reset
  await toData();
  await t.page.click('[data-act="pf:reset"]'); await wait(420);
  ok('reset asks first, in danger style', await t.eval(() => /Delete everything\?/.test(document.querySelector('.dialog').innerText) && !!document.querySelector('.dialog .btn.danger[data-dv="1"]')));
  await t.page.click('.dialog [data-dv="1"]'); await wait(500);
  a = await t.eval(() => ({ v1: !!document.getElementById('pf-rs-v1'), dis: document.getElementById('pf-rs-go').disabled, txt: document.querySelector('.pf-rs').innerText }));
  ok('reset in the preview: the first version\'s data is not even mentioned', a.v1 === false && !/original Gym Log/i.test(a.txt));
  ok('reset: the button stays off until DELETE is typed', a.dis === true);
  await t.page.fill('#pf-rs-in', 'delet'); await wait(100);
  ok('reset: "delet" is not enough', await t.eval(() => document.getElementById('pf-rs-go').disabled) === true && (await st()).n === N);
  await t.page.fill('#pf-rs-in', 'delete'); await wait(100);
  await t.page.click('#pf-rs-go'); await wait(800);
  a = await t.eval(() => ({ n: S.sessions.length, tpl: S.templates.length, onboarded: S.profile.onboarded, route: Router.cur().name, stored: JSON.parse(localStorage.getItem('gymlog.next')), snaps: Store.getSnapshots().map(x => x.reason + ':' + x.sessions) }));
  ok('reset: everything in the preview is gone and setup starts over', a.n === 0 && a.onboarded !== true && a.route === 'onboarding', JSON.stringify({ n: a.n, route: a.route }));
  ok('reset: a safety copy was saved first', a.snaps.some(x => x === 'before reset:' + N), a.snaps.join());
  await untouched('after a reset in the preview');
  // undo the reset from the page
  await t.page.click('[data-act="pf:obSkip"]'); await wait(500);
  await toData();
  await t.page.click('[data-act="pf:restoreSnap"]'); await wait(450);
  if (await t.eval(() => !!document.querySelector('.choice'))) { await t.eval(() => { const c = [...document.querySelectorAll('.choice')].find(x => /before reset/i.test(x.innerText)); c.click(); }); await wait(450); }
  await confirm(); await wait(300);
  a = await st();
  ok('the reset can be undone from Backup and data', a.n === N && a.name === 'Alex', JSON.stringify({ n: a.n, name: a.name }));
  await t.eval(() => Store.flush(true));
  await t.page.reload(); await wait(600);
  ok('after a reload the restored log is still there', (await st()).n === N);
  const mine = await t.eval(() => Object.keys(localStorage).filter(k => !k.startsWith('gymlog.next') && k !== '__seeded' && !Object.prototype.hasOwnProperty.call({}, k)));
  ok('every key the preview wrote starts with its own prefix', mine.every(k => liveKeys.includes(k)), mine.filter(k => !liveKeys.includes(k)).join());
  await untouched('at the end');
  ok('preview data flows: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  fs.unlinkSync(file); fs.unlinkSync(csvFile);
  await t.close();
}

// ================================================================= PREVIEW BUILD, no live log on the phone
{
  const t = await open({ ...base, seed: 'fresh', file: FILE });
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); Router.tab('home'); Router.go('data'); }); await t.page.waitForTimeout(500);
  const a = await t.eval(() => ({ pv: document.getElementById('pf-preview').innerText, dis: document.querySelector('[data-act="pf:recopy"]').disabled, csv: document.querySelector('[data-act="pf:csv"]').innerText }));
  ok('preview with no real log: says so, and "Copy my log again" is off', /keeps its own log/.test(a.pv) && /Your real log was not found in this browser/.test(a.pv) && /export a backup here and import it there/.test(a.pv) && a.dis === true && /Nothing to export yet/.test(a.csv), a.pv.replace(/\n+/g, ' / '));
  ok('fresh preview: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
  await t.close();
}

// ================================================================= LIVE BUILD of the same module
if (fs.existsSync(path.join(HERE, '..', LIVE))) {
  for (const keepV1 of [true, false]) {
    const t = await open({ ...base, seed, file: LIVE });
    const wait = (ms) => t.page.waitForTimeout(ms || 400);
    await t.eval(() => { Router.go('data'); }); await wait(500);
    let a = await t.eval(() => ({ ch: CHANNEL, key: STORE_KEY, pv: !!document.getElementById('pf-preview'), recopy: !!document.querySelector('[data-act="pf:recopy"]'), n: S.sessions.length }));
    if (keepV1) ok('live build: no preview panel, no "copy again"', a.ch === 'live' && a.key === 'gymlog.v2' && !a.pv && !a.recopy && a.n === N, JSON.stringify(a));
    await t.page.click('[data-act="pf:reset"]'); await wait(420); await t.page.click('.dialog [data-dv="1"]'); await wait(500);
    a = await t.eval(() => ({ v1: (document.getElementById('pf-rs-v1') || {}).innerText || '', on: (document.querySelector('#pf-rs-v1 input') || {}).checked }));
    if (keepV1) { ok('live build: reset offers to delete the first version\'s data too', /original Gym Log data/.test(a.v1) && a.on === true, a.v1.replace(/\n+/g, ' / ')); await t.page.click('#pf-rs-v1 .switch'); await wait(150); }
    await t.page.fill('#pf-rs-in', 'DELETE'); await t.page.click('#pf-rs-go'); await wait(800);
    a = await t.eval(() => ({ n: S.sessions.length, route: Router.cur().name, v1: ['gymlog', 'gymlog_bonus', 'gymlog_variants', 'gymlog_theme'].filter(k => localStorage.getItem(k) != null), snaps: Store.getSnapshots().map(x => x.reason + ':' + x.sessions), where: Object.keys(localStorage).filter(k => /snapshot/.test(k)), next: Object.keys(localStorage).filter(k => k.startsWith('gymlog.next')) }));
    ok(keepV1 ? 'live reset, option off: the first version\'s data stays' : 'live reset, option on: the first version\'s data is deleted too', a.n === 0 && a.route === 'onboarding' && a.v1.length === (keepV1 ? 4 : 0), a.v1.join() || 'none left');
    ok('live reset: the safety copy sits under the app\'s own key', a.snaps.length >= 1 && a.snaps.includes('before reset:' + N) && a.where.length >= 1 && a.where.every(k => k.startsWith('gymlog.v2.')) && a.next.length === 0, a.snaps.join() + ' in ' + a.where.join());
    ok('live build: no console errors', t.errors.length === 0, t.errors.slice(0, 3).join(' | '));
    await t.close();
  }
} else console.log('skip  live build checks: ' + LIVE + ' not found');

console.log(`\n${n - fail} of ${n} checks passed` + (fail ? `, ${fail} FAILED` : ''));
process.exit(fail ? 1 : 0);
