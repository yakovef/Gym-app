// qa-st5-01: the change 820b475..2c478c7, pieces 1 and 2: the reader of the hand-over record (stamp must EQUAL the
// bring-over the app's log carries) and the two generations of remembered decisions (gymlog.v2.pvseen: {.., prev}).
// One phone, one owner: the preview and the app in two tabs of one browser, real page loads in between.
//  S   one long sequence: first hand-over (edits on each side and on both), bring-over 1, 2, 3 with edits on both
//      sides in between and a brought-over workout deleted in the app; undo 3; undo 2; redo; a NEW bring-over with
//      "Keep what is here" after an undo; its undo. At every step: what MUST be offered (made or edited in the
//      preview) and what must NOT (edited or deleted only in the app).
//  D   a workout brought over by 1, deleted in the app, bring-over 2, bring-over 2 undone
//  R   rubbish in `prev` (and around it) after an undo: nothing may throw, hide the strip, or suppress an offer
//  Z   the key at the size limit: only the new decisions fit (no prev); nothing fits (real tap on the strip)
//   node tools/qa-st5-01-generations.mjs [--old] [S|D|R|Z]
//   --old = the builds BEFORE the change: ../next.html (preview of 820b475) and dist/wip15-live.html (the live build
//           of the same sources: it differs from dist/wip15.html == ../next.html only in the four channel lines)
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const OLD = process.argv.includes('--old');
const PV = OLD ? '../next.html' : PREVIEW, LV = OLD ? 'dist/wip15-live.html' : LIVE;
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const demo = JSON.parse(seed['gymlog.v2']);
const T = demo.templates.map(x => x.id), S5 = demo.sessions[5].id, B3 = demo.body[3].date, B7 = demo.body[7].date;
const go = async (page, file) => { await page.goto(await urlFor(file)); await page.waitForTimeout(1300); };
const info = (page) => page.evaluate(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, both: i.both, unsure: i.unsure, diff: i.diff }; });
const adopt = (page, take) => page.evaluate((take) => { try { return Store.adoptPreview({ takeChanged: take }); } catch (e) { return { error: String(e.message || e) }; } }, take);
const stampOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('gymlog.v2')).meta.previewAdopted || 0);
const seenOf = (page) => page.evaluate(() => { const o = JSON.parse(localStorage.getItem('gymlog.v2.pvseen') || 'null'); return o && { at: o['@'], prev: o.prev ? o.prev['@'] : null, len: localStorage.getItem('gymlog.v2.pvseen').length, nested: !!(o.prev && o.prev.prev) }; });
// put back the newest safety copy with this reason whose log carries this bring-over (0 = none)
const restore = (page, reason, stamp) => page.evaluate(([reason, stamp]) => { const c = Store.getSnapshots().find(x => x.reason === reason && ((x.state && x.state.meta && x.state.meta.previewAdopted) || 0) === stamp); return c ? Store.restoreSnapshot(c.key) : null; }, [reason, stamp]);
const BR = 'before bringing over from the preview', RS = 'before restoring a safety copy';
const question = async (page) => {
  const has = await page.evaluate(() => { Router.tab('home'); const b = document.querySelector('.hm-banner [data-act="hm:adopt"]'); if (b) b.click(); return !!b; });
  if (!has) return null;
  await page.waitForTimeout(700);
  const txt = await page.evaluate(() => { const all = [...document.querySelectorAll('.sheet')].filter(e => /Keep what is here/.test(e.innerText || '')); const e = all[all.length - 1]; return e ? e.innerText.replace(/\s+/g, ' ').trim() : null; });
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  return txt;
};
const newWorkout = (id, name) => { const x = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); Object.assign(x, { id, name, date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00+02:00') }); S.sessions.push(x); };
const NW = newWorkout.toString();
const inPreview = (page) => page.evaluate(() => { const o = JSON.parse(localStorage.getItem('gymlog.next')); return o.sessions.filter(x => /^pv_/.test(x.id)).map(x => x.id).join(); });
const short = (i) => i && JSON.stringify({ extra: i.extra, more: i.more, changed: i.changed, both: i.both, unsure: i.unsure, diff: Object.fromEntries(Object.entries(i.diff).filter(([, v]) => v.length)) });
console.log('builds: preview ' + PV + ', app ' + LV + (OLD ? '   (BEFORE the change)' : ''));

if (want('S')) {
  console.log('S. first hand-over, three bring-overs with edits on both sides, undo 3, undo 2, redo, a new bring-over after an undo');
  const t = await boot({ seed, file: PV, now: undefined, wait: 1500 });
  const P = t.page, L = await t.ctx.newPage(); await go(L, LV);
  // --- before any bring-over
  await L.evaluate((b3) => { S.templates[0].name = 'T0 in the app'; S.body.find(b => b.date === b3).w += 1; S.templates[2].name = 'T2 in the app'; Store.commit(); return Store.flush(); }, B3);
  await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; S.templates[2].name = 'T2 in the preview'; S.sessions[5].notes = 'note in the preview'; (new Function('return ' + nw)())('pv_w1', 'W1 in the preview'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  let i = await info(L); console.log('     first hand-over: ' + short(i));
  ok(i && i.extra === 1 && i.changed === 3 && [T[1], T[2]].every(x => i.diff.templates.includes(x)) && i.diff.sessions.join() === S5, 'first hand-over: the workout and the three edits made in the preview are offered', i);
  ok(i && !i.diff.templates.includes(T[0]) && i.diff.body.length === 0, 'first hand-over: a rename and a body weight edited only in the app are NOT asked about', i && i.diff);
  ok(i && i.both === 1 && i.unsure === 0, 'first hand-over: one of the three is "edited here too" (T2), none "not recorded"', i && { both: i.both, unsure: i.unsure });
  const q0 = await question(L); console.log('     the question: ' + (q0 || '').slice(-230));
  ok(/Edited in the preview; 1 of them here too/.test(q0 || ''), 'the sheet says so');
  const r1 = await adopt(L, true), s1 = await stampOf(L);
  ok(r1 && r1.added === 1 && r1.taken === 3 && r1.stored === true, 'bring-over 1 ("Use the preview\'s version")', r1);
  // --- between 1 and 2
  await go(P, PV);
  await L.evaluate(() => { S.templates[3].name = 'T3 in the app'; S.sessions = S.sessions.filter(x => x.id !== 'pv_w1'); Store.commit(); return Store.flush(); });
  await P.evaluate((nw) => { S.templates[4].name = 'T4 in the preview'; (new Function('return ' + nw)())('pv_w2', 'W2 in the preview'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  i = await info(L); console.log('     before bring-over 2: ' + short(i));
  ok(i && i.extra === 1 && i.changed === 1 && i.diff.templates.join() === T[4] && i.both === 0 && i.unsure === 0, 'before 2: W2 and T4 offered ("edited in the preview"); the app\'s rename of T3 is not asked about, W1 (deleted in the app) is not offered again', i);
  const r2 = await adopt(L, true), s2 = await stampOf(L), k2 = await seenOf(L);
  ok(r2 && r2.added === 1 && r2.taken === 1 && r2.stored === true && s2 > s1, 'bring-over 2', r2);
  console.log('     decisions key after 2: ' + JSON.stringify(k2) + ' (stamps ' + s1 + ', ' + s2 + ')');
  if (!OLD) ok(k2 && k2.at === s2 && k2.prev === s1 && r2.remembered === true, 'the key holds the decisions of 2 and, as prev, those of 1', k2);
  // --- between 2 and 3
  await go(P, PV);
  await L.evaluate(() => { S.templates[5].name = 'T5 in the app'; Store.commit(); return Store.flush(); });
  await P.evaluate(([nw, b7]) => { S.body.find(b => b.date === b7).w += 2; (new Function('return ' + nw)())('pv_w3', 'W3 in the preview'); Store.commit(); return Store.flush(); }, [NW, B7]);
  await go(L, LV);
  i = await info(L); console.log('     before bring-over 3: ' + short(i));
  ok(i && i.extra === 1 && i.changed === 1 && i.diff.body.join() === B7 && i.both === 0 && i.unsure === 0, 'before 3: W3 and the body weight offered; T5 (the app\'s rename) not asked about', i);
  const r3 = await adopt(L, true), s3 = await stampOf(L), k3 = await seenOf(L);
  ok(r3 && r3.added === 1 && r3.taken === 1 && r3.stored === true && s3 > s2, 'bring-over 3', r3);
  if (!OLD) ok(k3 && k3.at === s3 && k3.prev === s2 && !k3.nested, 'the key holds 3 and, as prev, 2 (one level)', k3);
  // --- undo 3
  ok(await restore(L, BR, s2) === true && await stampOf(L) === s2, 'bring-over 3 undone (the copy made before it is put back)');
  await go(L, LV);
  i = await info(L); console.log('     after undo 3: ' + short(i) + '; preview holds ' + await inPreview(L));
  ok(i && i.extra >= 1 && i.diff.body.includes(B7), 'DANGEROUS SIDE after undo 3: what 3 brought (W3, the body weight) is offered again', i);
  if (!OLD) ok(i && i.extra === 1 && i.changed === 1 && i.both === 0 && i.unsure === 0, 'after undo 3: exactly that, as "edited in the preview" (W1 deleted in the app is not offered, T0/T3/T5 are not asked about)', i);
  const q3 = await question(L); console.log('     the question: ' + (q3 || '').slice(-230));
  // --- undo 2 as well (two undone in a row: asking too much is accepted, missing something is not)
  ok(await restore(L, BR, s1) === true && await stampOf(L) === s1, 'bring-over 2 undone as well');
  await go(L, LV);
  i = await info(L); console.log('     after undo 3 and 2: ' + short(i));
  ok(i && i.extra >= 2 && i.diff.templates.includes(T[4]) && i.diff.body.includes(B7), 'DANGEROUS SIDE after undo 3 and 2: W2, W3, T4 and the body weight are all offered', i);
  // --- redo: the copy "before restoring" that carries bring-over 2 (the log as it was before 3)
  ok(await restore(L, RS, s2) === true && await stampOf(L) === s2, 'redo: the log that carried bring-over 2 is put back');
  await go(L, LV);
  i = await info(L); console.log('     after the redo: ' + short(i));
  ok(i && i.extra >= 1 && i.diff.body.includes(B7), 'DANGEROUS SIDE after the redo: W3 and the body weight are offered', i);
  if (!OLD) ok(i && i.extra === 1 && i.changed === 1 && i.unsure === 0, 'after the redo: exactly those two (the decisions of 2 count again)', i);
  // --- a NEW bring-over after the undo, "Keep what is here"
  const r4 = await adopt(L, false), s4 = await stampOf(L), k4 = await seenOf(L);
  ok(r4 && r4.added === 1 && r4.left === 1 && r4.stored === true && s4 > s3, 'a new bring-over (4) with "Keep what is here": W3 comes, the body weight stays', { r4, s3, s4 });
  if (!OLD) ok(k4 && k4.at === s4 && k4.prev === s2, 'the key now holds 4 and, as prev, 2 (the one the log carried)', k4);
  i = await info(L);
  ok(i && i.extra === 0 && i.changed === 0, 'nothing left to ask', i);
  await L.evaluate(() => { S.templates[1].name = 'T1 later in the app'; Store.commit(); return Store.flush(); });
  await P.evaluate((b7) => { S.body.find(b => b.date === b7).w += 3; S.templates[0].name = 'T0 now in the preview'; Store.commit(); return Store.flush(); }, B7);
  await go(L, LV);
  i = await info(L); console.log('     after 4, edits on both sides: ' + short(i));
  ok(i && i.diff.body.includes(B7) && i.diff.templates.includes(T[0]), 'DANGEROUS SIDE: the body weight changed again in the preview and T0 renamed there are offered', i);
  ok(i && !i.diff.templates.includes(T[1]), 'the app\'s later rename of T1 is not asked about', i && i.diff);
  // --- undo 4
  ok(await restore(L, BR, s2) === true && await stampOf(L) === s2, 'bring-over 4 undone');
  await go(L, LV);
  i = await info(L); console.log('     after undo 4: ' + short(i));
  ok(i && i.extra >= 1 && i.diff.body.includes(B7) && i.diff.templates.includes(T[0]), 'DANGEROUS SIDE after undo 4: W3, the body weight and T0 are offered', i);
  if (!OLD) ok(i && i.extra === 1 && i.changed === 2, 'after undo 4: exactly those', i);
  ok(await inPreview(L) === 'pv_w1,pv_w2,pv_w3', 'the preview still holds its three workouts (its keys were only read)');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('D')) {
  console.log('D. a workout brought over by 1, deleted in the app, bring-over 2, then 2 undone');
  const t = await boot({ seed, file: PV, now: undefined, wait: 1500 });
  const P = t.page, L = await t.ctx.newPage();
  await P.evaluate((nw) => { (new Function('return ' + nw)())('pv_w1', 'W1 in the preview'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  const r1 = await adopt(L, true), s1 = await stampOf(L);
  ok(r1 && r1.added === 1 && r1.stored, 'bring-over 1 adds W1', r1);
  await L.evaluate(() => { S.sessions = S.sessions.filter(x => x.id !== 'pv_w1'); Store.commit(); return Store.flush(); });
  await P.evaluate((nw) => { (new Function('return ' + nw)())('pv_w2', 'W2 in the preview'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  let i = await info(L);
  ok(i && i.extra === 1, 'before 2: only W2 is offered (W1 was deleted here)', i);
  const r2 = await adopt(L, true);
  ok(r2 && r2.added === 1 && r2.stored, 'bring-over 2 adds W2', r2);
  ok(await restore(L, BR, s1) === true, 'bring-over 2 undone');
  await go(L, LV);
  i = await info(L);
  const has = await L.evaluate(() => S.sessions.filter(x => /^pv_/.test(x.id)).map(x => x.id).join());
  console.log('     after the undo: offered ' + short(i) + '; the app holds [' + has + ']; the preview holds ' + await inPreview(L));
  ok(i && i.extra >= 1, 'DANGEROUS SIDE: W2 is offered again', i);
  ok(has === '', 'W1 did not come back by itself');
  if (!OLD) ok(i && i.extra === 1, 'and W1 (deleted here after bring-over 1) is not offered again', i);
  ok(await inPreview(L) === 'pv_w1,pv_w2', 'both are still in the preview');
  // the owner taps "Bring over" now
  const r3 = await adopt(L, true);
  const has3 = await L.evaluate(() => S.sessions.filter(x => /^pv_/.test(x.id)).map(x => x.id).join());
  console.log('     "Bring over" again: ' + JSON.stringify(r3 && { added: r3.added }) + ' -> the app holds [' + has3 + ']');
  if (!OLD) ok(has3 === 'pv_w2', 'it brings W2 only');
  await t.close();
}

if (want('R') && !OLD) {
  console.log('R. rubbish in the decisions key after an undo (the log carries bring-over 1, the key was written by 2)');
  const t = await boot({ seed, file: PV, now: undefined, wait: 1500 });
  const P = t.page, L = await t.ctx.newPage();
  await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; (new Function('return ' + nw)())('pv_w1', 'W1'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  await adopt(L, true); const s1 = await stampOf(L);
  await P.evaluate((nw) => { S.templates[4].name = 'T4 in the preview'; (new Function('return ' + nw)())('pv_w2', 'W2'); Store.commit(); return Store.flush(); }, NW);
  await go(L, LV);
  await adopt(L, true);
  ok(await restore(L, BR, s1) === true, 'two bring-overs, the second undone');
  const res = await L.evaluate((s1) => {
    const good = localStorage.getItem('gymlog.v2.pvseen'), o = JSON.parse(good), out = [];
    const tryIt = (name, v) => {
      localStorage.setItem('gymlog.v2.pvseen', typeof v === 'string' ? v : JSON.stringify(v));
      let i = null, err = null; try { Store._pvCache = null; i = Store.previewInfo(); } catch (e) { err = String(e); }
      Router.tab('home'); const strip = !!document.querySelector('.hm-banner [data-act="hm:adopt"]');
      out.push({ name, err, isNull: i === null, extra: i && i.extra, changed: i && i.changed, t4: !!(i && i.diff.templates.includes('tpl_bonus_0')), strip });
    };
    const c = (x) => JSON.parse(JSON.stringify(x));
    tryIt('as written', o);
    let x;
    x = c(o); x.prev = []; tryIt('prev = []', x);
    x = c(o); x.prev = 'abc'; tryIt('prev = "abc"', x);
    x = c(o); x.prev = 7; tryIt('prev = 7', x);
    x = c(o); x.prev = null; tryIt('prev = null', x);
    x = c(o); x.prev['@'] = String(s1); tryIt('prev stamp as text', x);
    x = c(o); x.prev = { '@': s1 }; tryIt('prev with the stamp and no lists', x);
    x = c(o); x.prev = { '@': s1, sessions: 'zzz', templates: 5, body: [1, 2], goals: true, customEx: null, exPrefs: 'x' }; tryIt('prev with lists of the wrong type', x);
    x = c(o); x.prev = { '@': 1, prev: c(o.prev) }; tryIt('prev.prev nested (right stamp one level too deep)', x);
    x = c(o); delete x.prev; tryIt('no prev (the shape the earlier build wrote)', x);
    tryIt('not JSON', '{"@":');
    tryIt('an array', '[1,2]');
    tryIt('a number', '5');
    localStorage.setItem('gymlog.v2.pvseen', good); Store._pvCache = null;
    return out;
  }, s1);
  for (const r of res) console.log('     ' + JSON.stringify(r));
  ok(res.every(r => !r.err && !r.isNull && r.strip), 'none of them throws, hides the strip or makes previewInfo() null', res.filter(r => r.err || r.isNull || !r.strip));
  ok(res.every(r => r.extra >= 1 && r.t4), 'DANGEROUS SIDE: with every one of them W2 and T4 (what the undone bring-over brought) are offered', res.filter(r => !(r.extra >= 1 && r.t4)));
  // a bring-over written on top of rubbish: one level, right stamps
  const after = await L.evaluate(() => { const o = JSON.parse(localStorage.getItem('gymlog.v2.pvseen')); o.prev = { '@': S.meta.previewAdopted, prev: { '@': 3, prev: { '@': 2 } }, sessions: {} }; localStorage.setItem('gymlog.v2.pvseen', JSON.stringify(o)); Store._pvCache = null; const r = Store.adoptPreview({ takeChanged: true }); const n = JSON.parse(localStorage.getItem('gymlog.v2.pvseen')); return { r, at: n['@'] === S.meta.previewAdopted, prevAt: n.prev && n.prev['@'], nested: !!(n.prev && n.prev.prev), info: (() => { const i = Store.previewInfo(); return i && { extra: i.extra, changed: i.changed }; })() }; });
  console.log('     a bring-over on top of a nested prev: ' + JSON.stringify(after));
  ok(after.at && after.prevAt === s1 && !after.nested && after.info && after.info.extra === 0 && after.info.changed === 0, 'the key is written with one level of prev and nothing is left to ask', after);
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

if (want('Z') && !OLD) {
  for (const mode of ['noprev', 'nothing']) {
    console.log('Z/' + mode + '. the decisions key at the size limit: ' + (mode === 'noprev' ? 'the new decisions fit, not together with prev' : 'nothing fits (real tap on the strip)'));
    const t = await boot({ seed, file: PV, now: undefined, wait: 1500 });
    const P = t.page, L = await t.ctx.newPage();
    await P.evaluate((nw) => { S.templates[1].name = 'T1 in the preview'; (new Function('return ' + nw)())('pv_w1', 'W1'); Store.commit(); return Store.flush(); }, NW);
    await go(L, LV);
    const r1 = await adopt(L, true), s1 = await stampOf(L);
    ok(r1 && r1.stored && r1.remembered === true, 'bring-over 1 with room', r1 && { stored: r1.stored, remembered: r1.remembered });
    await L.evaluate(() => { S.sessions = S.sessions.filter(x => x.id !== 'pv_w1'); S.templates[3].name = 'T3 in the app'; Store.commit(); return Store.flush(); });
    await P.evaluate((nw) => { S.templates[4].name = 'T4 in the preview'; (new Function('return ' + nw)())('pv_w2', 'W2'); Store.commit(); return Store.flush(); }, NW);
    await go(L, LV);
    const before = await L.evaluate(() => localStorage.getItem('gymlog.v2.pvseen'));
    // a counted limit on this one key: the phone has room for the log and the safety copy, and then exactly not for this
    await L.evaluate((mode) => { const orig = Storage.prototype.setItem; window.__tries = []; Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === 'gymlog.v2.pvseen') { const withPrev = /"prev":/.test(v); window.__tries.push(withPrev ? 'with prev' : 'without prev'); if (mode === 'nothing' || withPrev) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } } return orig.call(this, k, v); }; }, mode);
    let toasts = [], r2 = null;
    if (mode === 'nothing') {
      await L.evaluate(() => { Router.tab('home'); document.querySelectorAll('.toast').forEach(x => x.remove()); document.querySelector('.hm-banner [data-act="hm:adopt"]').click(); });
      await t.choose('Use the preview', L); await L.waitForTimeout(600);
      toasts = await t.toasts(L);
      r2 = { stored: await L.evaluate(() => JSON.parse(localStorage.getItem('gymlog.v2')).sessions.some(x => x.id === 'pv_w2')) };
    } else r2 = await adopt(L, true);
    const s2 = await stampOf(L), k = await seenOf(L), tries = await L.evaluate(() => window.__tries);
    console.log('     bring-over 2: ' + JSON.stringify(r2 && { added: r2.added, taken: r2.taken, stored: r2.stored, remembered: r2.remembered }) + '; writes tried: ' + JSON.stringify(tries) + '; key now: ' + JSON.stringify(k) + (toasts.length ? '; the app says: ' + JSON.stringify(toasts) : ''));
    if (mode === 'noprev') {
      ok(r2 && r2.stored && r2.remembered === true && k.at === s2 && k.prev === null && tries.join() === 'with prev,without prev', 'the new decisions are stored alone; remembered:true', { r2, k, tries });
      let i = await info(L);
      ok(i && i.extra === 0 && i.changed === 0, 'nothing left to ask after bring-over 2', i);
      await P.evaluate(() => { S.templates[4].name = 'T4 again in the preview'; Store.commit(); return Store.flush(); });
      await L.evaluate(() => { S.templates[5].name = 'T5 in the app'; Store.commit(); return Store.flush(); });
      await go(L, LV);
      i = await info(L);
      ok(i && i.changed === 1 && i.diff.templates.join() === T[4] && i.extra === 0, 'then: a new edit in the preview is asked about, the app\'s own is not, the deleted W1 is not offered', i);
      ok(await restore(L, BR, s1) === true, 'bring-over 2 undone');
      await go(L, LV);
      i = await info(L);
      const q = await question(L);
      console.log('     after ONE undo (prev did not fit, and the app had not said so): ' + short(i));
      console.log('     the question: ' + (q || '').slice(-260));
      ok(i && i.extra >= 1 && i.diff.templates.includes(T[4]), 'DANGEROUS SIDE: W2 and T4 are offered again', i);
      console.log('     NOTE asks more than needed after one undo: ' + JSON.stringify({ workoutsOffered: i.extra, W1_deleted_here_offered_again: i.extra === 2, T3_edited_only_here_asked: i.diff.templates.includes(T[3]), unsure: i.unsure }));
      // the owner follows the strip: "Bring over", "Keep what is here"
      const sText = await L.evaluate(() => { Router.tab('home'); const b = document.querySelector('.hm-banner'); return b ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
      const r3 = await adopt(L, false);
      const has = await L.evaluate(() => S.sessions.filter(x => /^pv_/.test(x.id)).map(x => x.id).join());
      console.log('     the strip: ' + sText);
      console.log('     NOTE "Bring over" + "Keep what is here": ' + JSON.stringify(r3 && { added: r3.added, left: r3.left }) + ' -> the app holds [' + has + '] (W1 = pv_w1 had been deleted in the app after bring-over 1)');
    } else {
      ok(r2.stored === true, 'the log with what was brought over is stored');
      ok(k && k.at === s1 && before === await L.evaluate(() => localStorage.getItem('gymlog.v2.pvseen')), 'the key is still the one of bring-over 1, byte for byte', k);
      ok(toasts.some(x => /could not be remembered/.test(x)) && !toasts.some(x => /^[^.]*taken over$/.test(x.trim())), 'the Forest says that the choices could not be remembered', toasts);
      await L.evaluate(() => { S.templates[5].name = 'T5 in the app'; Store.commit(); return Store.flush(); });
      await P.evaluate(() => { S.templates[0].name = 'T0 in the preview'; Store.commit(); return Store.flush(); });
      await go(L, LV);
      const i = await info(L), q = await question(L);
      console.log('     afterwards: ' + short(i));
      console.log('     the question: ' + (q || '').slice(-260));
      ok(i && i.diff.templates.includes(T[0]), 'DANGEROUS SIDE: a rename made in the preview afterwards is offered', i);
      ok(i && (!i.diff.templates.includes(T[5]) || i.unsure > 0), 'the app\'s own rename is either not asked about or asked as "which one was not recorded" (never as "edited in the preview")', i);
    }
    ok(t.errors.filter(e => !/quota/i.test(e)).length === 0, 'no errors', t.errors.filter(e => !/quota/i.test(e)).slice(0, 3));
    await t.close();
  }
}
done('qa-st5-01-generations' + (OLD ? ' (the builds before the change)' : ''));
