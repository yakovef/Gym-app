// qa-st4-01: the hand-over record with stamps (gymlog.next.base, written by the preview; read by the app) against
// sequences on ONE phone. The dangerous direction: something changed IN THE PREVIEW that the app does not offer.
//  A   the preview tab stays open: a body weight corrected there, brought over, corrected BACK there, brought over
//      again, and that second bring-over undone in the app ("Undo last import or reset").
//      CONTRACT: "When the log is taken back (a safety copy restored ...) the stamp no longer fits, the decisions do
//      not count, and what the preview holds is offered again."
//  Ac  control: the same, but the preview is started once between the first bring-over and the correction back
//  B   two bring-overs with preview starts in between; undo of the last one, then of the first one too; a third
//      bring-over. Around EVERY preview start the record is compared with the one before: an entry may only be set
//      while both logs hold the same content, and may only go when its stamp is later than the app's and the item differs
//  C   the app's log replaced by an OLDER BACKUP instead of a restored copy; then by a backup with a LATER stamp
//  D   a body entry for the same date made on both sides
//  E   odd stamps in the app's log (a text, a negative number, 0, 1e99): bring over, undo, is it offered again?
//  F   the app's log is stored at a bring-over but the remembered decisions (gymlog.v2.pvseen) are refused (counted limit)
//   node tools/qa-st4-01-handover-seq.mjs [A|Ac|B|C|D|E|F]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const demo = JSON.parse(seed['gymlog.v2']);
const go = async (page, file) => { await page.goto(await urlFor(file)); await page.waitForTimeout(1300); };
const info = (page) => page.evaluate(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, both: i.both, unsure: i.unsure, diff: i.diff }; });
const adopt = (page, take) => page.evaluate((take) => { try { return Store.adoptPreview({ takeChanged: take }); } catch (e) { return { error: String(e.message || e) }; } }, take);
// "Undo last import or reset" with the copy made before the n-th newest bring-over (0 = the last one)
const undo = (page, n = 0) => page.evaluate((n) => { const c = Store.getSnapshots().filter(x => x.reason === 'before bringing over from the preview')[n]; return c ? Store.restoreSnapshot(c.key) : null; }, n);
const stampOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gymlog.v2')).meta.previewAdopted);
const strip = (page) => page.evaluate(() => { Router.tab('home'); const b = document.querySelector('.hm-banner'); return b && b.querySelector('[data-act="hm:adopt"]') ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
const question = async (page) => {
  const has = await page.evaluate(() => { Router.tab('home'); const b = document.querySelector('.hm-banner [data-act="hm:adopt"]'); if (b) b.click(); return !!b; });
  if (!has) return null;
  await page.waitForTimeout(700);
  const txt = await page.evaluate(() => { const all = [...document.querySelectorAll('.sheet, .ov, [role="dialog"]')].filter(e => /Keep what is here/.test(e.innerText || '')); const e = all[all.length - 1]; return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  return txt;
};
const newWorkout = (id, name) => { const x = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); Object.assign(x, { id, name, date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00+02:00') }); S.sessions.push(x); };
const DAY = demo.body[5].date, W0 = demo.body[5].w;

for (const name of ['A', 'Ac']) {
  if (!want(name)) continue;
  const control = name === 'Ac';
  console.log(name + (control ? '. control: the same, but the preview is started once after the first bring-over (before the correction back)' : '. the preview tab stays open: a body weight corrected there, brought over, corrected back there, brought over, and the second bring-over undone'));
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page;
  ok(await P.evaluate((day) => { S.body.find(b => b.date === day).w = 91.5; Store.commit(); return Store.flush(); }, DAY) === true, 'preview: the weight of ' + DAY + ' corrected from ' + W0 + ' to 91.5 (stored)');
  const L = await t.ctx.newPage(); await go(L, LIVE);
  const i1 = await info(L);
  ok(i1 && i1.changed === 1 && i1.diff.body.join() === DAY && i1.unsure === 0 && i1.both === 0, 'app: offers that one change, "edited in the preview"', i1);
  const r1 = await adopt(L, true);
  ok(r1 && r1.taken === 1 && r1.stored === true && await L.evaluate((day) => S.body.find(b => b.date === day).w, DAY) === 91.5, 'app: "Use the preview\'s version" (bring-over 1): the app now has 91.5', r1);
  if (control) { await go(P, PREVIEW); }
  // back in the preview: the owner sees that 91.5 was a slip, puts the old value back, and logs a workout
  ok(await P.evaluate(([day, w, nw]) => { S.body.find(b => b.date === day).w = w; (new Function('return ' + nw)())('pv_w1', 'Logged in the preview'); Store.commit(); return Store.flush(); }, [DAY, W0, newWorkout.toString()]) === true,
    'preview (' + (control ? 'started again in between' : 'same tab, never reloaded') + '): the weight put back to ' + W0 + ', one workout logged (stored)');
  await go(L, LIVE);
  const i2 = await info(L);
  ok(i2 && i2.extra === 1 && i2.changed === 1 && i2.diff.body.join() === DAY, 'app: offers the workout and the correction back', i2);
  const r2 = await adopt(L, true);
  ok(r2 && r2.added === 1 && r2.taken === 1 && r2.stored === true && await L.evaluate((day) => S.body.find(b => b.date === day).w, DAY) === W0, 'app: bring-over 2 takes both: the app has ' + W0 + ' again and the workout', r2);
  ok(await undo(L) === true, 'app: the safety copy "before bringing over from the preview" is put back (bring-over 2 undone)');
  await go(L, LIVE);
  const st = await L.evaluate((day) => ({ w: S.body.find(b => b.date === day).w, hasW: S.sessions.some(x => x.id === 'pv_w1') }), DAY);
  ok(st.w === 91.5 && st.hasW === false, 'app after the undo: 91.5 again, the workout gone (the log as it was after bring-over 1)', st);
  const pvNow = await L.evaluate((day) => JSON.parse(localStorage.getItem('gymlog.next')).body.find(b => b.date === day).w, DAY);
  const i3 = await info(L), s3 = await strip(L);
  const rec = await L.evaluate((day) => (JSON.parse(localStorage.getItem('gymlog.next.base') || '{}').body || {})[day], DAY);
  console.log('     app ' + st.w + ' / preview ' + pvNow + '; record for that day: ' + rec + '; app\'s stamp: ' + await stampOf(L));
  console.log('     offered after the undo: ' + JSON.stringify(i3 && { extra: i3.extra, changed: i3.changed, both: i3.both, unsure: i3.unsure }));
  console.log('     strip: ' + s3);
  ok(i3 && i3.extra === 1, 'the workout logged in the preview is offered again', i3);
  ok(i3 && i3.changed === 1 && i3.diff.body.join() === DAY, 'the correction made in the preview (' + W0 + ', the app has 91.5) is offered again (CONTRACT: "the decisions do not count, and what the preview holds is offered again")', i3 && { changed: i3.changed, diff: i3.diff });
  // the owner follows the strip on the screen: "Bring over", and "Use the preview's version" when the app asks
  await L.evaluate(() => { Router.tab('home'); const b = document.querySelector('.hm-banner [data-act="hm:adopt"]'); if (b) b.click(); });
  await L.waitForTimeout(700);
  const asked = await L.evaluate(() => { const all = [...document.querySelectorAll('.sheet')].filter(e => /Keep what is here/.test(e.innerText || '')); const e = all[all.length - 1]; return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; });
  console.log('     tapping "Bring over": ' + (asked ? 'the app asks: ' + asked : 'the app asks nothing'));
  if (asked) await t.choose('Use the preview', L);
  await L.waitForTimeout(900);
  const toasts3 = await t.toasts(L);
  const w3 = await L.evaluate((day) => S.body.find(b => b.date === day).w, DAY), hasW3 = await L.evaluate(() => S.sessions.some(x => x.id === 'pv_w1'));
  await L.evaluate(() => { Router.go('data'); }); await L.waitForTimeout(600);
  await L.evaluate(() => { Act.run('pf:dropPreview', document.body); }); await L.waitForTimeout(700);
  const dq = ((await t.dialogText(L)) || '').replace(/\s+/g, ' ').trim(); await t.confirm(false, L);
  console.log('     the app says: ' + JSON.stringify(toasts3) + ' -> the app has the workout: ' + hasW3 + ', weight ' + w3 + '; the preview has ' + pvNow);
  console.log('     "Delete the preview\'s data" asks: ' + dq);
  ok(w3 === W0, 'bringing over again gives the app the value the owner last set in the preview', { app: w3, preview: pvNow });
  ok(!(w3 !== pvNow && /Nothing in its log is waiting to be brought over/.test(dq)), 'the delete question does not say "Nothing in its log is waiting" while that value is only in the preview', dq);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('B')) {
  console.log('B. two bring-overs with preview starts in between, undo of the last, then of the first too, a third bring-over');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page;
  // the record after a preview start against the record before it and the two logs as they are now
  const check = (before) => P.evaluate((before) => {
    const live = normalizeState(JSON.parse(localStorage.getItem('gymlog.v2'))), cur = JSON.parse(localStorage.getItem('gymlog.v2')).meta.previewAdopted || 0;
    const after = JSON.parse(localStorage.getItem('gymlog.next.base') || '{}'), bad = [], n = { same: 0, kept: 0, gone: 0, set: 0 };
    const cut = (v) => { if (typeof v !== 'string') return [undefined, 0]; const i = v.indexOf('@'); return i < 0 ? [v, 0] : [v.slice(0, i), +v.slice(i + 1) || 0]; };
    for (const [list, key] of Store._PV_LISTS) {
      const theirs = new Map(live[list].map(x => [x[key], x])), mine = new Map(S[list].map(x => [x[key], x]));
      const b = (before && before[list]) || {}, a = after[list] || {};
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
        const x = mine.get(k), y = theirs.get(k), [fa, sa] = cut(a[k]), [, sb] = cut(b[k]);
        if (x && y && Store._content(x) === Store._content(y)) {
          n.same++;
          if (fa !== Store._fp(x)) bad.push(list + ' ' + k + ': same in both logs, but the record says ' + a[k]);
          else if (sa > cur) bad.push(list + ' ' + k + ': recorded under ' + sa + ', later than the app\'s ' + cur);
          if (a[k] !== b[k]) n.set++;
        } else if (a[k] === b[k]) n.kept++;
        else if (a[k] === undefined && sb > cur && x && y) n.gone++;
        else bad.push(list + ' ' + k + ': not the same in both logs, yet the record went from ' + b[k] + ' to ' + a[k] + ' (app\'s stamp ' + cur + ')');
      }
      for (const [k, x] of mine) { const y = theirs.get(k); if (y && Store._content(x) === Store._content(y) && a[k] === undefined) bad.push(list + ' ' + k + ': same in both logs, no entry'); }
    }
    return { after, bad, n, cur };
  }, before);
  let rec = await check(null);
  ok(rec.bad.length === 0, 'first copy: an entry for everything, all plain', rec.bad.slice(0, 3));
  const T = demo.templates.map(x => x.id), S5 = demo.sessions[5].id;
  await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; S.sessions[5].notes = 'note in the preview'; (new Function('return ' + nw)())('pv_w1', 'W1 in the preview'); Store.commit(); return Store.flush(); }, newWorkout.toString());
  await go(P, LIVE);
  await P.evaluate(() => { S.templates[0].name = 'T0 in the app'; Store.commit(); Store.flush(); });      // the app's own edit: never to be asked about
  let i = await info(P);
  ok(i && i.extra === 1 && i.changed === 2 && !i.diff.templates.includes(T[0]), 'app: 1 workout, 2 changes (its own rename is not among them)', i);
  const r1 = await adopt(P, true); const s1 = await stampOf(P);
  ok(r1 && r1.added === 1 && r1.taken === 2 && r1.stored, 'bring-over 1 ("Use the preview\'s version")', r1);
  await go(P, PREVIEW); let prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0, 'preview start after bring-over 1: the record follows the rules (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  ok(rec.after.templates[T[1]].endsWith('@' + s1) && rec.after.sessions[S5].endsWith('@' + s1) && !/@/.test(rec.after.templates[T[2]]), 'the two taken items carry bring-over 1, an untouched one stays plain');
  await P.evaluate((nw) => { S.templates[2].name = 'T2 in the preview'; (new Function('return ' + nw)())('pv_w2', 'W2 in the preview'); Store.commit(); return Store.flush(); }, newWorkout.toString());
  await go(P, LIVE);
  const r2 = await adopt(P, true); const s2 = await stampOf(P);
  ok(r2 && r2.added === 1 && r2.taken === 1 && s2 > s1, 'bring-over 2: 1 workout, 1 change; its stamp is later', { r2, s1, s2 });
  await go(P, PREVIEW); prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0 && rec.after.templates[T[2]].endsWith('@' + s2) && rec.after.templates[T[1]].endsWith('@' + s1), 'preview start after bring-over 2: T2 recorded under 2, T1 keeps 1 (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  await go(P, LIVE);
  ok(await undo(P, 0) === true, 'app: bring-over 2 undone');
  i = await info(P);
  ok(i && i.extra === 1 && i.changed === 1 && i.diff.templates.join() === T[2] && i.unsure === 0, 'only what bring-over 2 brought is offered again (W2, T2); T1, the note and the app\'s own rename are not; and it is known that T2 was edited in the preview (since the fix: the decisions of bring-over 1 count again)', i);
  await go(P, PREVIEW); prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0 && rec.after.templates[T[2]] === undefined && rec.after.templates[T[1]].endsWith('@' + s1), 'preview start after the undo: the entry of T2 goes (its bring-over is no longer carried), T1 keeps its own (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  await go(P, LIVE);
  i = await info(P);
  ok(i && i.extra === 1 && i.changed === 1 && i.diff.templates.join() === T[2], 'and the app still offers W2 and T2', i);
  // now the first one too: the copy made before bring-over 1
  const u1 = await P.evaluate(() => { const all = Store.getSnapshots().filter(x => x.reason === 'before bringing over from the preview'); const c = all[all.length - 1]; return { n: all.length, ok: Store.restoreSnapshot(c.key), stamp: S.meta.previewAdopted || 0, t0: S.templates[0].name }; });
  ok(u1.ok === true && u1.stamp === 0 && u1.t0 === 'T0 in the app', 'app: the copy made before bring-over 1 is put back (no bring-over carried; its own rename still there)', u1);
  i = await info(P);
  ok(i && i.extra === 2 && i.changed === 3 && [T[1], T[2]].every(x => i.diff.templates.includes(x)) && i.diff.sessions.join() === S5 && !i.diff.templates.includes(T[0]), 'everything made in the preview is offered again (W1, W2, T1, T2, the note); the app\'s own rename is not', i);
  await go(P, PREVIEW); prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0 && rec.after.templates[T[1]] === undefined && rec.after.sessions[S5] === undefined, 'preview start: the entries of bring-over 1 go too (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  await go(P, LIVE);
  const r3 = await adopt(P, true); const s3 = await stampOf(P);
  ok(r3 && r3.added === 2 && r3.taken === 3 && s3 > s2 && (await info(P)).changed === 0, 'bring-over 3 takes everything; stamp later than both before', { r3, s3 });
  await go(P, PREVIEW); prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0 && [T[1], T[2]].every(x => rec.after.templates[x].endsWith('@' + s3)), 'preview start: recorded under bring-over 3 (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  await go(P, LIVE);
  await P.evaluate(() => { S.templates[1].name = 'T1 later in the app'; Store.commit(); Store.flush(); });
  i = await info(P);
  ok(i && i.changed === 0 && i.extra === 0, 'a later edit in the app is not asked about', i);
  // undo 3 without the preview being opened again, edits on either side, bring over again
  ok(await undo(P, 0) === true, 'app: bring-over 3 undone');
  await P.evaluate(() => { S.sessions[7].notes = 'note in the app after the undo'; Store.commit(); Store.flush(); });
  i = await info(P);
  ok(i && i.extra === 2 && i.changed === 3 && !i.diff.sessions.includes(demo.sessions[7].id), 'after the undo everything is offered again; a note written in the app meanwhile is not asked about', i);
  const r4 = await adopt(P, false);
  ok(r4 && r4.added === 2 && r4.left === 3 && r4.stored, 'bring-over 4 with "Keep what is here": the workouts come, the 3 changes stay as they are here', r4);
  i = await info(P);
  ok(i && i.changed === 0 && i.extra === 0, 'nothing left to ask', i);
  await go(P, PREVIEW); prev = rec.after; rec = await check(prev);
  ok(rec.bad.length === 0, 'preview start after "Keep what is here": the record follows the rules (' + JSON.stringify(rec.n) + ')', rec.bad.slice(0, 3));
  await P.evaluate(() => { S.templates[1].name = 'T1 changed again in the preview'; Store.commit(); return Store.flush(); });
  await go(P, LIVE);
  await P.evaluate(() => { S.templates[2].name = 'T2 changed in the app'; Store.commit(); Store.flush(); });
  i = await info(P);
  ok(i && i.changed === 1 && i.diff.templates.join() === T[1], 'then: a new edit in the preview is asked about, an edit in the app (to an item that was kept) is not', i);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('C')) {
  console.log('C. the app\'s log replaced by an older backup (Replace), then by a backup that carries a later stamp');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page, T1 = demo.templates[1].id;
  await P.evaluate(() => { S.templates[1].name = 'T1 in the preview'; Store.commit(); return Store.flush(); });
  await go(P, LIVE);
  const B0 = await P.evaluate(() => Backup.json());
  const r1 = await adopt(P, true); const s1 = await stampOf(P);
  const B1 = await P.evaluate(() => Backup.json());
  ok(r1 && r1.taken === 1 && JSON.parse(B1).meta.previewAdopted === s1 && !JSON.parse(B0).meta.previewAdopted, 'a backup from before the bring-over and one from after it (that one carries its stamp)');
  await go(P, PREVIEW); await go(P, LIVE);
  const imp = (text) => P.evaluate((text) => { try { return Store.applyImport(Store.parseImport(text), 'replace'); } catch (e) { return { error: String(e.message || e) }; } }, text);
  const a = await imp(B0); let i = await info(P);
  ok(a && a.stored === true && i && i.changed === 1 && i.diff.templates.join() === T1, 'Replace with the OLDER backup: the rename made in the preview is offered again', { a, i });
  const b = await imp(B1); i = await info(P);
  ok(b && b.stored === true && i && i.changed === 0 && i.extra === 0, 'Replace with the backup that carries the LATER stamp: nothing to ask (the app has the preview\'s name again)', { b, i });
  await P.evaluate(() => { S.templates[1].name = 'T1 later in the app'; Store.commit(); Store.flush(); });
  i = await info(P);
  ok(i && i.changed === 0, 'an edit in the app afterwards is not asked about', i);
  await imp(B0); await go(P, PREVIEW);
  const recT1 = await P.evaluate((id) => JSON.parse(localStorage.getItem('gymlog.next.base')).templates[id], T1);
  ok(recT1 === undefined, 'older backup in place, preview started: the entry made under the bring-over goes', recT1);
  await go(P, LIVE); await imp(B1); i = await info(P);
  ok(i && i.changed === 0, 'the later backup once more: same content, nothing to ask', i);
  await P.evaluate(() => { S.templates[1].name = 'T1 edited in the app after that'; Store.commit(); Store.flush(); });
  i = await info(P); const q = await question(P);
  console.log('     app edits T1 after the later backup came back (no entry in the record any more): ' + JSON.stringify(i && { changed: i.changed, both: i.both, unsure: i.unsure }) + '; question: ' + q);
  ok(i && i.changed === 0, 'that edit made in the app is not asked about (the decision of the bring-over counts again: same stamp)', i);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('D')) {
  console.log('D. a body entry for the same date made on both sides');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page, day = '2026-12-22';
  await P.evaluate((day) => { S.body.push({ date: day, w: 79.5 }); Store.commit(); return Store.flush(); }, day);
  await go(P, LIVE);
  await P.evaluate((day) => { S.body.push({ date: day, w: 80 }); Store.commit(); Store.flush(); }, day);
  let i = await info(P); const q = await question(P);
  console.log('     question: ' + q);
  ok(i && i.changed === 1 && i.diff.body.join() === day && i.unsure === 1 && /which one was not recorded/.test(q || ''), 'asked about, as "which one was not recorded" (neither log had it at the copy)', i);
  const r = await adopt(P, false);
  ok(r && r.left === 1 && await P.evaluate((day) => S.body.find(b => b.date === day).w, day) === 80 && (await info(P)).changed === 0, '"Keep what is here": the app keeps 80, nothing left to ask', r);
  await go(P, PREVIEW); await go(P, LIVE);
  await P.evaluate((day) => { S.body.find(b => b.date === day).w = 80.4; Store.commit(); Store.flush(); }, day);
  ok((await info(P)).changed === 0, 'a later edit in the app is not asked about');
  await go(P, PREVIEW);
  await P.evaluate((day) => { S.body.find(b => b.date === day).w = 79.9; Store.commit(); return Store.flush(); }, day);
  await go(P, LIVE);
  i = await info(P);
  ok(i && i.changed === 1 && i.both === 1, 'a later edit in the preview is asked about, as edited on both sides', i);
  // deleted in the preview and made again for the same date
  await go(P, PREVIEW);
  const d5 = demo.body[5].date, w5 = demo.body[5].w;
  await P.evaluate((d5) => { S.body = S.body.filter(b => b.date !== d5); Store.commit(); return Store.flush(); }, d5);
  await go(P, PREVIEW);
  await P.evaluate(([d5, w]) => { S.body.push({ date: d5, w: w + 2 }); S.body.sort((a, b) => a.date < b.date ? -1 : 1); Store.commit(); return Store.flush(); }, [d5, w5]);
  await go(P, LIVE);
  i = await info(P);
  ok(i && i.diff.body.includes(d5), 'an entry deleted in the preview and made again there with another weight is asked about', i && i.diff.body);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('E')) {
  console.log('E. odd stamps in the app\'s log');
  for (const [label, val] of [['a text', '"yesterday"'], ['a negative number', '-5'], ['0', '0'], ['1e99', '1e99'], ['2^53', '9007199254740992']]) {
    const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
    const P = t.page, T1 = demo.templates[1].id;
    await P.evaluate((val) => { const o = JSON.parse(localStorage.getItem('gymlog.v2')); o.meta.previewAdopted = JSON.parse(val); localStorage.setItem('gymlog.v2', JSON.stringify(o)); }, val);
    await go(P, PREVIEW);
    await P.evaluate(() => { S.templates[1].name = 'T1 in the preview'; Store.commit(); return Store.flush(); });
    await go(P, LIVE);
    const i1 = await info(P), old = await P.evaluate(() => S.meta.previewAdopted);
    const r = await adopt(P, true), now = await P.evaluate(() => S.meta.previewAdopted);
    await go(P, PREVIEW); await go(P, LIVE);
    const u = await undo(P), i2 = await info(P);
    console.log('   ' + label + ': offered ' + (i1 && i1.changed) + '; stamp ' + JSON.stringify(old) + ' -> ' + now + '; taken ' + (r && r.taken) + '; undone ' + u + '; offered again ' + (i2 && i2.changed));
    ok(i1 && i1.changed === 1 && r && r.taken === 1 && r.stored === true, label + ': the change is offered and taken');
    ok(u === true && i2 && i2.changed === 1 && i2.diff.templates.join() === T1, label + ': after the undo it is offered again', i2 && { changed: i2.changed, stampBefore: old, stampAfter: now });
    ok(t.errors.length === 0, label + ': no errors', t.errors.slice(0, 2));
    await t.close();
  }
}

if (want('F')) {
  console.log('F. the log is stored at a bring-over, the remembered decisions are refused (room for the one, not for the other)');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page, T1 = demo.templates[1].id, T2 = demo.templates[2].id;
  await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; S.templates[2].name = 'T2 in the preview'; (new Function('return ' + nw)())('pv_w1', 'W1 in the preview'); Store.commit(); return Store.flush(); }, newWorkout.toString());
  const L = await t.ctx.newPage(); await go(L, LIVE);
  // dry run to learn what the bring-over writes, then everything put back and the app started again
  const sizes = await L.evaluate(() => {
    const snap = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
    const len = (d) => Object.keys(d).reduce((n, k) => n + k.length + d[k].length, 0);
    const d0 = snap(); Store.adoptPreview({ takeChanged: true }); const d1 = snap();
    localStorage.clear(); for (const k of Object.keys(d0)) localStorage.setItem(k, d0[k]);
    return { before: len(d0), after: len(d1), seen: 'gymlog.v2.pvseen'.length + d1['gymlog.v2.pvseen'].length };
  });
  await go(L, LIVE);
  const slack = +(process.env.QA_F_SLACK || 200), control = slack > sizes.seen + 400;   // QA_F_SLACK=1500: the error note fits too; QA_F_SLACK=6000: the decisions fit (control)
  const room = sizes.after - sizes.before - sizes.seen + slack;     // everything but the decisions, and 200 characters more
  await L.evaluate((room) => {
    const orig = Storage.prototype.setItem;
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    const cap = total() + room;
    Storage.prototype.setItem = function (k, v) { if (this !== localStorage) return orig.call(this, k, v); const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length; if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
    window.__room = () => { Storage.prototype.setItem = orig; };
  }, room);
  // through the screen: the strip, "Use the preview's version"
  await L.evaluate(() => { Router.tab('home'); document.querySelector('.hm-banner [data-act="hm:adopt"]').click(); });
  await t.choose('Use the preview', L); await L.waitForTimeout(900);
  const toasts = await t.toasts(L);
  const d = await L.evaluate(() => ({ seen: localStorage.getItem('gymlog.v2.pvseen'), stored: JSON.parse(localStorage.getItem('gymlog.v2')), quota: Store.quotaHit, banner: (document.getElementById('sys-banner') || {}).innerText || '' }));
  console.log('     room ' + room + ' (the decisions need ' + sizes.seen + '); toasts: ' + JSON.stringify(toasts) + '; warning at the top: ' + JSON.stringify(d.banner));
  if (control) console.log('     CONTROL: room for the decisions as well');
  ok(d.stored.templates[1].name === 'T1 in the preview' && d.stored.sessions.some(x => x.id === 'pv_w1') && (control ? d.seen !== null : d.seen === null), 'the app\'s log is stored with what was brought over; gymlog.v2.pvseen was ' + (control ? 'written' : 'not written'), { seen: d.seen && d.seen.length });
  if (!control) ok(toasts.some(x => /could not|not remembered|Storage is full/i.test(x)) || /full/i.test(d.banner), 'the owner is told that something was not stored (a toast or the warning at the top)', { toasts, banner: d.banner });
  await L.evaluate(() => window.__room());
  await go(L, LIVE);
  let i = await info(L);
  ok(i && i.changed === 0 && i.extra === 0, 'relaunch: nothing is offered (both logs hold the same)', i);
  // 1. the owner deletes the brought-over workout in the app: is it offered again?
  await L.evaluate(() => { S.sessions = S.sessions.filter(x => x.id !== 'pv_w1'); Store.commit(); Store.flush(); });
  i = await info(L);
  console.log('     the brought-over workout deleted in the app: offered again ' + (i && i.extra) + ' (CONTRACT: "a workout deleted here is not offered again")');
  // 2. an edit in the app to what was taken: asked about?
  await L.evaluate(() => { S.templates[1].name = 'T1 later in the app'; Store.commit(); Store.flush(); });
  i = await info(L); const q = await question(L);
  console.log('     T1 edited in the app afterwards: ' + JSON.stringify(i && { changed: i.changed, both: i.both, unsure: i.unsure, diff: i.diff.templates }) + '; question: ' + q);
  if (control) ok(i && !i.diff.templates.includes(T1), 'an edit made in the app after the bring-over is not taken for a change in the preview (CONTRACT: "After that an edit made in the live app is never taken for a change in the preview")', i && i.diff.templates);
  else ok(toasts.some(x => /could not be remembered: you may be asked about them again/.test(x)) && i && i.diff.templates.includes(T1) && i.unsure >= 1,
    'accepted since the fix: the app SAID that the choices could not be remembered, and now asks about the edit as "which one was not recorded" instead of deciding silently', { toasts, i: i && { changed: i.changed, unsure: i.unsure } });
  // 3. the preview tab (never reloaded) puts T2 back to its old name: asked about?
  await P.evaluate((name) => { S.templates[2].name = name; Store.commit(); return Store.flush(); }, demo.templates[2].name);
  await go(L, LIVE);
  i = await info(L);
  console.log('     T2 renamed back in the preview (tab never reloaded): app "' + await L.evaluate(() => S.templates[2].name) + '", preview "' + demo.templates[2].name + '", offered: ' + JSON.stringify(i && i.diff.templates));
  ok(i && i.diff.templates.includes(T2), 'a later change made in the preview (the rename back) is asked about (CONTRACT: "A decision comes before the record")', i && i.diff.templates);
  ok(t.errors.filter(e => !/quota|pvseen/i.test(e)).length === 0, 'no other errors', t.errors.filter(e => !/quota|pvseen/i.test(e)).slice(0, 3));
  await t.close();
}
done('qa-st4-01-handover-seq');
