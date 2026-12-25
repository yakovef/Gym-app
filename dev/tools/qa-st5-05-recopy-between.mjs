// qa-st5-05: the change 820b475..2c478c7, piece 4: "Copy my log again" writes the record from scratch
// (gymlog.next.base is removed, then written by Store._baseSync) and is refused when the record cannot be written.
// The room values around the refusal are swept by qa-st4-03 (it passes on this build). Here:
//  N   the app's log carries a bring-over when the preview copies again: the fresh record is tied to it; afterwards
//      an edit made only in the app is not asked about, one made in the preview is; after the bring-over is undone
//      in the app the preview's edit is still offered
//  U C G   another tab changes the app's log BETWEEN the copy and the record (at the moment the old record is removed):
//      U it cannot be read, C a routine was renamed there and a workout deleted, G it is gone
//      What does the copy report, what is the record, and is an edit made in the preview afterwards offered?
//   node tools/qa-st5-05-recopy-between.mjs [N|U|C|G]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const demo = JSON.parse(seed['gymlog.v2']);
const T = demo.templates.map(x => x.id), N = demo.sessions.length;
const go = async (page, file) => { await page.goto(await urlFor(file)); await page.waitForTimeout(1300); };
const info = (page) => page.evaluate(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, both: i.both, unsure: i.unsure, diff: i.diff }; });
const short = (i) => i && JSON.stringify({ extra: i.extra, changed: i.changed, both: i.both, unsure: i.unsure, diff: Object.fromEntries(Object.entries(i.diff).filter(([, v]) => v.length)) });
const record = (page) => page.evaluate(() => { const raw = localStorage.getItem('gymlog.next.base'); if (raw === null) return { there: false }; const o = JSON.parse(raw); const all = [].concat(...Object.keys(o).map(l => Object.values(o[l]))); const stamps = {}; all.forEach(v => { const i = v.indexOf('@'); const s = i < 0 ? 'plain' : '@' + v.slice(i + 1); stamps[s] = (stamps[s] || 0) + 1; }); return { there: true, entries: all.length, stamps, len: raw.length }; });
const NW = ((id) => { const x = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); Object.assign(x, { id, name: 'Logged in the preview', date: '2026-12-22' }); S.sessions.push(x); }).toString();

if (want('N')) {
  console.log('N. the app\'s log carries a bring-over when the preview copies again');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page, L = await t.ctx.newPage();
  await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; (new Function('return ' + nw)())('pv_w1'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LIVE);
  const r1 = await L.evaluate(() => { const r = Store.adoptPreview({ takeChanged: true }); return { added: r.added, taken: r.taken, stored: r.stored, stamp: S.meta.previewAdopted }; });
  ok(r1.added === 1 && r1.taken === 1 && r1.stored, 'bring-over 1 in the app', r1);
  await L.evaluate(() => { S.templates[0].name = 'T0 in the app'; Store.commit(); return Store.flush(); });
  const before = await record(P);
  const rc = await P.evaluate(() => ({ r: Store.recopyLive(), why: Store.recopyWhy, err: !!Store._baseErr, t0: S.templates[0].name, n: S.sessions.length }));
  const after = await record(P);
  console.log('     record before: ' + JSON.stringify(before) + '; "Copy my log again": ' + JSON.stringify(rc) + '; record after: ' + JSON.stringify(after));
  ok(rc.r === true && rc.t0 === 'T0 in the app' && rc.n === N + 1, 'the copy goes through', rc);
  ok(after.there && Object.keys(after.stamps).join() === '@' + r1.stamp && after.entries === N + 1 + demo.templates.length + demo.body.length + demo.goals.length, 'the record is written from scratch: an entry for every item, every one tied to the bring-over the app\'s log carries', after);
  await L.evaluate(() => { S.templates[2].name = 'T2 in the app'; Store.commit(); return Store.flush(); });
  await P.evaluate(() => { S.templates[4].name = 'T4 in the preview'; Store.commit(); return Store.flush(); });
  await go(L, LIVE);
  let i = await info(L); console.log('     then an edit on each side: ' + short(i));
  ok(i && i.changed === 1 && i.diff.templates.join() === T[4] && i.both === 0 && i.unsure === 0, 'the preview\'s rename is offered as "edited in the preview", the app\'s own is not asked about', i);
  // the bring-over is undone in the app: the record of the copy no longer describes that log
  const un = await L.evaluate(() => { const c = Store.getSnapshots().find(x => x.reason === 'before bringing over from the preview'); return Store.restoreSnapshot(c.key); });
  await go(L, LIVE);
  i = await info(L); console.log('     after bring-over 1 is undone in the app: ' + short(i));
  ok(un === true && i && i.diff.templates.includes(T[4]) && i.diff.templates.includes(T[1]), 'DANGEROUS SIDE: the rename made in the preview is still offered, and so is what the undone bring-over had brought (T1)', i);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

for (const mode of ['U', 'C', 'G']) {
  if (!want(mode)) continue;
  console.log(mode + '. the app\'s log ' + ({ U: 'cannot be read', C: 'is changed by another tab (a routine renamed, a workout deleted)', G: 'is gone' })[mode] + ' between the copy and the record');
  const t = await boot({ seed, file: PREVIEW, now: undefined, wait: 1500 });
  const P = t.page;
  const st = await P.evaluate(([mode, nw]) => {
    S.templates[1].name = 'T1 in the preview'; (new Function('return ' + nw)())('pv_w1'); Store.commit(); Store.flush();
    const a1 = JSON.parse(localStorage.getItem('gymlog.v2')); a1.templates[0].name = 'T0 in the app'; localStorage.setItem('gymlog.v2', JSON.stringify(a1));
    const a2 = JSON.parse(JSON.stringify(a1)); a2.templates[2].name = 'T2 in the app, in between'; const gone = a2.sessions.pop().id; window.__a2 = JSON.stringify(a2);
    const origRm = Storage.prototype.removeItem, origSet = Storage.prototype.setItem; let armed = true, fired = 0;
    Storage.prototype.removeItem = function (k) {
      if (this === localStorage && k === 'gymlog.next.base' && armed) { armed = false; fired++;
        if (mode === 'U') origSet.call(localStorage, 'gymlog.v2', '{"sessions":[{"id":"cut off');
        else if (mode === 'C') origSet.call(localStorage, 'gymlog.v2', window.__a2);
        else origRm.call(localStorage, 'gymlog.v2'); }
      return origRm.call(this, k);
    };
    const before = localStorage.getItem('gymlog.next.base');
    const r = Store.recopyLive();
    Storage.prototype.removeItem = origRm;
    const raw = localStorage.getItem('gymlog.next.base'), o = raw ? JSON.parse(raw) : null;
    return { r, why: Store.recopyWhy, err: !!Store._baseErr, fired, t0: S.templates[0].name, t2: S.templates[2].name, n: S.sessions.length, hasGone: S.sessions.some(x => x.id === gone), gone,
      recordThere: raw !== null, recordSameAsBefore: raw === before, entries: o ? [].concat(...Object.keys(o).map(l => Object.keys(o[l]))).length : 0, t2InRecord: !!(o && o.templates && o.templates[S.templates[2].id]), goneInRecord: !!(o && o.sessions && o.sessions[gone]),
      stored: JSON.parse(localStorage.getItem('gymlog.next')).templates[0].name, copies: Store.getSnapshots().map(c => c.reason + ' [' + c.sessions + ']') };
  }, [mode, NW]);
  console.log('     ' + JSON.stringify(st));
  ok(st.fired === 1, 'the other tab\'s write fell between the copy and the record');
  ok(st.r === true ? (st.t0 === 'T0 in the app' && st.stored === 'T0 in the app' && st.copies.some(c => /before copying again \[64\]/.test(c))) : (st.t0 !== 'T0 in the app' && st.recordSameAsBefore), st.r === true ? 'the copy went through whole: the log that was read is stored, the old preview log is in a safety copy' : 'the copy was refused and everything is as it was', st);
  if (st.r === true) ok(!st.recordSameAsBefore && (mode === 'C' ? (st.recordThere && !st.t2InRecord && !st.goneInRecord && st.entries > 0) : !st.recordThere), mode === 'C' ? 'the record was written against the app\'s log as it is NOW: no entry for the routine renamed in between or the workout deleted there' : 'no record is left (there is nothing to compare with): the old one does not stay behind', { recordThere: st.recordThere, entries: st.entries, t2InRecord: st.t2InRecord, goneInRecord: st.goneInRecord });
  // the app's log is readable again (the other tab's state), an edit is made in the preview, the app is opened
  await P.evaluate(() => { localStorage.setItem('gymlog.v2', window.__a2); S.templates[4].name = 'T4 in the preview'; Store.commit(); return Store.flush(); });
  const L = await t.ctx.newPage(); await go(L, LIVE);
  const i = await info(L); console.log('     the app afterwards: ' + short(i));
  ok(i && i.diff.templates.includes(T[4]), 'DANGEROUS SIDE: the rename made in the preview after the copy is offered', i);
  ok(i && (!i.diff.templates.includes(T[2]) || i.unsure > 0), 'the app\'s rename made in between is not asked about, or asked as "which one was not recorded"', i);
  console.log('     NOTE the workout deleted in the app in between is ' + (i && i.extra ? 'offered again (' + i.extra + ' workout)' : 'not offered') + '; "not recorded" items: ' + (i ? i.unsure : '?'));
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
done('qa-st5-05-recopy-between');
