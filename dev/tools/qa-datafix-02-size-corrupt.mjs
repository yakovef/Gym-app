// qa-datafix 02. Safety copies: (1) 20 mixed operations, ids stay reachable, bytes the copies take (demo log and 600 workouts);
// (2) the same on a 5 MB origin; (3) rubbish in the four copy keys; (4) what an "absorbed" copy says and gives.
//   node tools/qa-datafix-02-size-corrupt.mjs [sizes|quota|corrupt|label]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const only = process.argv[2] || '';
const KEY = 'gymlog.next';
const demo = JSON.parse(seedOf('demo')['gymlog.v2']);
// a log of n workouts: the demo's, repeated back in time with new ids
export function bigLog(n) {
  const o = JSON.parse(JSON.stringify(demo)); const base = o.sessions.slice(); const out = [];
  for (let i = 0; out.length < n; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); const lap = Math.floor(i / base.length); if (lap) { const d = new Date(s.date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - lap * 147); s.date = d.toISOString().slice(0, 10); s.id = s.id + '_L' + lap; s.start -= lap * 147 * 864e5; if (s.end) s.end -= lap * 147 * 864e5; } out.push(s); }
  o.sessions = out.sort((a, b) => a.date < b.date ? -1 : 1); return o;
}
const MB = (b) => (b / 1048576).toFixed(2) + ' MB';

// the 20 operations, through the calls the screens make
const OPS = [
  ['edit a workout note', () => { S.sessions[3].notes = 'edit ' + Store.rev; Store.commit(); Store.flush(); }],
  ['Replace with an older backup (3 fewer)', () => { const o = JSON.parse(window.__bk); o.sessions = o.sessions.slice(0, -3); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'replace'); Store.commit(); Store.flush(); }],
  ['train', () => window.__train()],
  ['Merge the full backup', () => { Store.applyImport(Store.parseImport(window.__bk), 'merge'); Store.commit(); Store.flush(); }],
  ['reset', () => { if (!Store.snapshot('before reset')) throw new Error('refused: no safety copy'); Store.replace(defaultState()); }],
  ['restore the newest copy', () => { const a = Store.getSnapshots(); if (!Store.restoreSnapshot(a[0].key)) throw new Error('refused: no safety copy'); }],
  ['train', () => window.__train()],
  ['copy my log again', () => { if (!Store.snapshot('before copying again')) throw new Error('refused: no safety copy'); if (!Store.recopyLive()) throw new Error('recopy failed'); }],
  ['train', () => window.__train()],
  ['Replace with a much older backup (10 fewer)', () => { const o = JSON.parse(window.__bk); o.sessions = o.sessions.slice(0, -10); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'replace'); Store.commit(); Store.flush(); }],
  ['restore the "earlier" import copy', () => { const a = Store.getSnapshots().filter(x => /import/.test(x.reason))[1] || Store.getSnapshots()[0];   /* copies are told apart by what they were made for (one shared key since the re-audit fixes) */ if (!Store.restoreSnapshot(a.key)) throw new Error('refused: no safety copy'); }],
  ['reset', () => { if (!Store.snapshot('before reset')) throw new Error('refused: no safety copy'); Store.replace(defaultState()); }],
  ['Merge on the empty first screen', () => { Store.applyImport(Store.parseImport(window.__bk), 'merge'); Store.commit(); Store.flush(); }],
  ['edit a routine', () => { S.templates[0].name = 'Renamed ' + Store.rev; Store.commit(); Store.flush(); }],
  ['train', () => window.__train()],
  ['restore the reset copy', () => { const a = Store.getSnapshots().find(x => /reset/.test(x.reason)); if (!Store.restoreSnapshot(a.key)) throw new Error('refused: no safety copy'); }],
  ['train', () => window.__train()],
  ['reset', () => { if (!Store.snapshot('before reset')) throw new Error('refused: no safety copy'); Store.replace(defaultState()); }],
  ['restore the oldest copy', () => { const a = Store.getSnapshots(); if (!Store.restoreSnapshot(a[a.length - 1].key)) throw new Error('refused: no safety copy'); }],
  ['Replace with the full backup', () => { Store.applyImport(Store.parseImport(window.__bk), 'replace'); Store.commit(); Store.flush(); }],
];
const prep = (t) => t.eval(() => {
  window.__bk = JSON.stringify(Store.exportObject()); window.__n = 0; window.__ever = new Set(S.sessions.map(x => x.id));
  window.__train = () => { const s = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1] || JSON.parse(window.__bk).sessions[0])); s.id = 's_qa_' + (++window.__n); s.date = '2026-12-23'; s.start = Date.now(); S.sessions.push(s); window.__ever.add(s.id); if (S.templates[1]) S.templates[1].lastUsed = Date.now() + window.__n; Store.commit(); if (!Store.flush()) throw new Error('the workout was NOT saved (storage full)'); };
});
const state = (t) => t.eval(() => {
  const ids = new Set(S.sessions.map(x => x.id)); Store.getSnapshots().forEach(c => (c.state.sessions || []).forEach(x => x && ids.add(x.id)));
  const lost = [...window.__ever].filter(id => !ids.has(id));
  let total = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); total += (k.length + localStorage.getItem(k).length) * 2; }
  return { lost: lost.length, copies: Store.getSnapshots().length, copyBytes: Store.snapshotBytes(), total, log: (localStorage.getItem('gymlog.next') || '').length * 2, n: S.sessions.length };
});
async function run(t, label, quota) {
  await prep(t);
  let worst = 0, worstTotal = 0, refused = [], lostAt = null;
  for (let i = 0; i < OPS.length; i++) {
    const [name, fn] = OPS[i];
    const err = await t.page.evaluate('(() => { try { (' + fn.toString() + ')(); return null; } catch (e) { return String(e && e.message || e); } })()');
    await t.wait(60);
    const s = await state(t);
    if (err) refused.push((i + 1) + '. ' + name + ': ' + err);
    if (s.lost && !lostAt) lostAt = (i + 1) + '. ' + name + ' (' + s.lost + ' ids)';
    if (s.copyBytes > worst) worst = s.copyBytes; if (s.total > worstTotal) worstTotal = s.total;
    if (process.env.QA_V) console.log('     ' + (i + 1) + '. ' + name.padEnd(42) + ' log ' + String(s.n).padStart(4) + '  copies ' + s.copies + ' = ' + MB(s.copyBytes) + '  origin ' + MB(s.total) + (err ? '  !! ' + err : ''));
  }
  const s = await state(t);
  console.log(`     ${label}: one log = ${MB(s.log)}; copies at the end ${s.copies} = ${MB(s.copyBytes)} (peak ${MB(worst)}); whole origin peak ${MB(worstTotal)}`);
  return { s, worst, worstTotal, refused, lostAt };
}

if (!only || only === 'sizes') {
  console.log('1. 20 mixed operations, no storage limit (Chromium gives 10 MB)');
  for (const [label, log] of [['demo, 63 workouts', demo], ['600 workouts', bigLog(600)]]) {
    const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(log) } });
    const r = await run(t, label);
    ok(!r.lostAt, label + ': every workout id that was ever on the phone is in the log or in a copy after each of the 20 steps', r.lostAt);
    ok(!r.refused.length, label + ': nothing refused without a storage limit', r.refused);
    ok(r.worstTotal < 5 * 1048576, label + ': the origin (app log + preview log + preview copies) stays under the 5 MB an iPhone gives', MB(r.worstTotal));
    ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, label + ': no crashes', t.errors.slice(0, 2));
    await t.close();
  }
}

if (!only || only === 'quota') {
  console.log('2. the same 20 operations on a 5 MB origin (setItem refuses beyond it), 600 workouts');
  const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(bigLog(600)) } });
  await t.eval(() => {
    const LIMIT = 5 * 1048576, set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { let total = 0; for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k) total += (kk.length + this.getItem(kk).length) * 2; } total += (k.length + String(v).length) * 2; if (total > LIMIT) { window.__refusedKeys = (window.__refusedKeys || []).concat(k); throw new DOMException('quota', 'QuotaExceededError'); } return set.call(this, k, v); };
  });
  const r = await run(t, '600 workouts, 5 MB', true);
  console.log('     refused steps:'); r.refused.forEach(x => console.log('       ' + x));
  ok(!r.lostAt, 'full phone: no workout id drops out of the log and the copies', r.lostAt);
  const trainFail = r.refused.filter(x => /NOT saved/.test(x));
  ok(trainFail.length === 0, 'full phone: an ordinary workout can still be saved (the copies do not take the room the log needs)', trainFail);
  // where does it stand now, and can the app the owner uses today still save?
  const s = await state(t);
  const free = 5 * 1048576 - s.total;
  const liveLen = (await t.eval(() => localStorage.getItem('gymlog.v2').length)) * 2;
  console.log(`     end: origin ${MB(s.total)}, of which preview copies ${MB(s.copyBytes)}, free ${(free / 1024).toFixed(0)} KB; one workout needs about ${(liveLen / 600 / 1024).toFixed(1)} KB`);
  const liveCanSave = await t.eval(() => { try { const o = JSON.parse(localStorage.getItem('gymlog.v2')); for (let i = 0; i < 10; i++) { const s = JSON.parse(JSON.stringify(o.sessions[0])); s.id = 'live_new_' + i; o.sessions.push(s); } localStorage.setItem('gymlog.v2', JSON.stringify(o)); return true; } catch (e) { return e.name; } });
  ok(liveCanSave === true, 'full phone: the app the owner uses today (gymlog.v2, same origin) can still save its next 10 workouts', liveCanSave);
  // what the preview offers
  await t.eval(() => Router.go('data')); await t.wait(700);
  const row = await t.eval(() => { const r = Array.from(document.querySelectorAll('[data-act="pf:dropSnaps"]')); return r.length ? r[0].innerText.replace(/\n/g, ' | ') : null; });
  console.log('     Data screen: ' + (row ? 'offers "' + row + '"' : 'does NOT offer to delete the safety copies') + '; storage row: ' + await t.eval(() => { const e = document.querySelector('.pf-usage') || Array.from(document.querySelectorAll('.lr-title')).find(x => /Storage used/.test(x.textContent)); return e ? e.closest('.list-row, .pf-usage, div').innerText.replace(/\n/g, ' | ') : '?'; }));
  ok(!!row || s.total < 3.5 * 1048576, 'full phone: the Data screen offers "Delete safety copies" (or the origin never got near full: under 3.5 MB)', MB(s.total));
  await t.close();
}

if (!only || only === 'corrupt') {
  console.log('3. rubbish in the four copy keys');
  const big = JSON.stringify({ at: 1, reason: 'x', state: { sessions: [], junk: 'j'.repeat(900000) } });
  const BAD = { 'cut-off JSON': '{"at":17,"state":{"sessions":[{"id":"a"', 'null': 'null', 'array': '[]', 'number': '5', 'string': '"abc"', 'empty string': '',
    'state null': '{"at":1,"state":null}', 'state array': '{"at":1,"reason":"before import","state":[1,2]}', 'state string': '{"state":"x"}',
    'odd at/reason': '{"at":"abc","reason":{"a":1},"state":{"sessions":"no","templates":5,"body":null}}',
    'huge at, numeric reason, odd lists': '{"at":1e300,"reason":12345,"state":{"sessions":[null,5,"s",{"id":"x"},{"id":null,"ex":[]}],"templates":{},"body":[{"date":5},null],"goals":"g","customEx":[1]}}',
    'negative at': '{"at":-8.64e15,"reason":"before reset","state":{"sessions":[{"id":"z","date":"2026-01-01","ex":[]}]}}',
    'html in reason': '{"at":1797974283754,"reason":"<img src=x onerror=window.__xss=1>","state":{"sessions":[]}}',
    'huge (3 MB)': big };
  const t = await boot({ seed: seedOf('demo') });
  await t.eval(() => { window.__bk = JSON.stringify(Store.exportObject()); });
  const keys = await t.eval(() => Store._snapKeys());
  for (const [name, val] of Object.entries(BAD)) {
    // fresh log each round
    await t.eval(([keys, val]) => { (val.length > 500000 ? [keys[0], keys[2], keys[3]] : keys).forEach(k => localStorage.setItem(k, val));   /* the huge one in three keys: six would not fit the origin */ Store.replace(JSON.parse(window.__bk)); S.profile.onboarded = true; Store.commit(); Store.flush(); }, [keys, val]);
    const before = t.errors.length;
    const r = await t.eval(() => {
      const out = {};
      const step = (n, f) => { try { out[n] = f(); } catch (e) { out[n] = 'THROWS ' + (e && e.message); } };
      step('getSnapshots', () => Store.getSnapshots().length);
      step('bytes', () => Store.snapshotBytes() >= 0);
      return out;
    });
    await t.eval(() => Router.go('data')); await t.wait(450);
    const dataOk = await t.eval(() => !!document.querySelector('[data-act="pf:reset"]') && !!document.querySelector('[data-act="pf:importPaste"]'));
    // open the restore chooser / confirm if the row is there, then close it again
    const hasRow = await t.eval(() => !!document.querySelector('[data-act="pf:restoreSnap"]'));
    let chooser = 'no row';
    if (hasRow) { await t.page.click('[data-act="pf:restoreSnap"]'); await t.wait(600); chooser = await t.eval(() => { const e = document.querySelector('.sheet.show, .sheet, .dialog'); return e ? e.innerText.replace(/\n+/g, ' | ').slice(0, 160) : 'nothing opened'; }); await t.eval(() => { try { Router.closeOverlays ? Router.closeOverlays() : null; } catch (e) {} document.querySelectorAll('.dialog [data-dv="0"]').forEach(b => b.click()); }); await t.page.keyboard.press('Escape'); await t.wait(400); await t.eval(() => { const b = document.querySelector('.dialog [data-dv="0"]'); if (b) b.click(); const c = document.querySelector('.sheet [data-act="ui:close"]'); if (c) c.click(); }); await t.wait(400); }
    const r2 = await t.eval(() => {
      const out = {}; const N = S.sessions.length;
      const step = (n, f) => { try { out[n] = f(); } catch (e) { out[n] = 'THROWS ' + (e && e.message); } };
      step('merge', () => { const o = JSON.parse(window.__bk); o.sessions.push(Object.assign({}, o.sessions[0], { id: 's_m_' + Date.now() })); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'merge'); return S.sessions.length === N + 1; });
      step('replace', () => { Store.applyImport(Store.parseImport(window.__bk), 'replace'); return S.sessions.length === N; });
      step('restoreNewest', () => { const a = Store.getSnapshots().slice(0, 1); return a.length ? (Store.restoreSnapshot(a[0].key) && S.sessions.length > 0) : 'none'; });   /* the copy the Replace just made */
      step('reset', () => { if (!Store.snapshot('before reset')) return 'refused'; Store.replace(defaultState()); return S.sessions.length === 0; });
      step('undoReset', () => { const a = Store.getSnapshots().find(x => /reset/.test(x.reason) && x.sessions >= N); return a ? (Store.restoreSnapshot(a.key) && S.sessions.length >= N) : 'no reset copy'; });
      step('drop', () => { Store.dropSnapshots(); return Store.getSnapshots().length === 0; });
      return out;
    });
    const all = Object.assign({}, r, r2);
    const bad = Object.entries(all).filter(([k, v]) => v !== true && typeof v !== 'number');
    const errs = t.errors.slice(before);
    ok(dataOk && !bad.length && !errs.length, `${name}: Data screen opens, import (Merge, Replace), restore, reset, undo and delete-copies all work`, { dataOk, bad, errs: errs.slice(0, 2), chooser });
    if (process.env.QA_V) console.log('       chooser: ' + chooser);
  }
  ok(!(await t.eval(() => window.__xss)), 'markup in a copy\'s reason is not executed');
  // restoring a copy whose state is not a log at all: what does the owner get?
  await t.eval(([keys]) => { Store.replace(JSON.parse(window.__bk)); S.profile.onboarded = true; Store.commit(); Store.flush(); Store.dropSnapshots(); localStorage.setItem(keys[2], '{"at":1797974283754,"reason":"before import","state":[1,2]}'); }, [keys]);
  const g = await t.eval(() => { const a = Store.getSnapshots(); const n0 = S.sessions.length; const r = a.length ? Store.restoreSnapshot(a[0].key) : 'not listed'; return { listed: a.length, r, n0, n1: S.sessions.length, copies: Store.getSnapshots().map(x => x.sessions) }; });
  ok(g.listed === 0 || g.n1 === g.n0 || g.copies.includes(g.n0), 'a copy whose state is an array: either not offered, or restoring it keeps the present log in a safety copy', g);
  console.log('     copy with state [1,2]:', JSON.stringify(g));
  await t.close();
}

if (!only || only === 'label') {
  console.log('4. what the chooser says about a copy that took in another one');
  const t = await boot({ seed: seedOf('demo') });
  await t.eval(() => { window.__bk = JSON.stringify(Store.exportObject()); S.profile.onboarded = true; Store.commit(); Store.flush(); });
  // the phone: 63 workouts + 2 of its own. Replace with a backup (63). Train 1. Replace with an older one (60). Replace again (58).
  await t.eval(() => {
    const add = (id) => { const s = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); s.id = id; s.date = '2026-12-22'; S.sessions.push(s); Store.commit(); Store.flush(); };
    const rep = (cut) => { const o = JSON.parse(window.__bk); if (cut) o.sessions = o.sessions.slice(0, -cut); Store.applyImport(Store.parseImport(JSON.stringify(o)), 'replace'); Store.commit(); Store.flush(); };
    add('s_own_1'); add('s_own_2'); S.settings.restSec = 200; S.profile.name = 'Owner then'; Store.commit(); Store.flush();   // state X: 65 workouts, rest 200
    rep(0);            // copy = X (65)
    add('s_after_1'); add('s_after_2'); add('s_after_3'); S.settings.restSec = 45; Store.commit(); Store.flush();   // state Y: 66 workouts, rest 45
    rep(3);            // X -> .prev ; copy = Y (66)
    rep(5);            // Y holds more than the log -> .prev taken: fuller (Y, 66) absorbs X's two own workouts => 68
  });
  const c = await t.eval(() => Store.getSnapshots().map(x => ({ key: x.key.replace('gymlog.next', ''), reason: x.reason, n: x.sessions, absorbed: x.absorbed || 0, rest: x.state.settings.restSec, name: x.state.profile.name, at: x.at })));
  console.log('     copies:', JSON.stringify(c));
  const prev = c[1];   /* the first "Earlier" copy in the chooser */
  await t.eval(() => Router.go('data')); await t.wait(500);
  await t.page.click('[data-act="pf:restoreSnap"]'); await t.wait(700);
  const chooser = await t.eval(() => Array.from(document.querySelectorAll('.sheet .choice')).map(x => x.innerText.replace(/\n+/g, ' | ')));
  console.log('     chooser:', JSON.stringify(chooser));
  await t.choose('Earlier'); await t.wait(500);
  const dlg = await t.dialogText();
  console.log('     confirm: ' + String(dlg).replace(/\n+/g, ' | '));
  await t.confirm(true); await t.wait(700);
  const got = await t.eval(() => ({ n: S.sessions.length, rest: S.settings.restSec, name: S.profile.name, own: S.sessions.filter(x => /^s_own_/.test(x.id)).length, after: S.sessions.filter(x => /^s_after_/.test(x.id)).length }));
  console.log('     restored:', JSON.stringify(got));
  ok(got.n === prev.n, 'restoring gives the number of workouts the chooser named', { said: prev.n, got: got.n });
  ok(!(prev.absorbed > 0) || /absorb|also|more|includ|plus|kept from/i.test(String(dlg) + chooser.join(' ')), 'a copy that took in workouts from another copy says so (it is not "your data as it was" at that time)', { absorbed: prev.absorbed, dlg: String(dlg).slice(0, 200) });
  await t.close();
}
done('qa-datafix-02-size-corrupt');
