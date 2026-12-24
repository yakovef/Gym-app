// qa-st2-copies-03: safety copies written the old way (the public preview: one key per copy with .prev; today's app:
// gymlog.v2.snapshot / .snapshot.reset) under the new build: listed, exact, restorable, moved without loss, also
// when the old build runs again afterwards and when the phone is full at the moment of the move.
//   node tools/qa-st2-copies-03-oldcopies.mjs [--live]      (--live: today's app -> the new live build)
import { boot, ok, done, seedOf, PREVIEW, LIVE, TODAY } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const OLD = live ? TODAY : 'dist/qa-st2-old-preview.html', NEW = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const HELP = () => {
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const strip = (st) => { const c = Object.assign({}, st); delete c.meta; delete c.active; return c; };
  const items = (st, into) => { if (!st) return; for (const l of ['sessions', 'templates', 'body', 'goals']) (st[l] || []).forEach(x => into.add(l + '|' + JSON.stringify(x))); for (const b of ['plan', 'pinned', 'settings', 'customEx', 'exPrefs', 'profile']) into.add(b + '|' + canon(st[b])); };
  window.__h = { canon, strip, items,
    dump: () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== '__seeded') o[k] = localStorage.getItem(k); } return o; },
    reach: () => { const s = new Set(); Store.getSnapshots().forEach(c => items(c.state, s)); return [...s]; },
    list: () => Store.getSnapshots().map(c => ({ key: c.key, at: c.at, reason: c.reason, n: c.sessions, older: c.older, state: canon(strip(c.state)) })),
    imp: (text, mode) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } },
    reset: () => { if (!Store.snapshot('before reset')) return false; const st = defaultState(); st.profile.onboarded = true; Store.replace(st); return true; },
    add: (id, note) => { const x = JSON.parse(JSON.stringify(S.sessions[0] || { name: 'Workout', start: Date.now(), end: Date.now() + 1, dur: 1800, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 5, k: 'n' }] }], improved: [] })); x.id = id; x.notes = note || ''; x.date = '2026-12-2' + (S.sessions.length % 3); S.sessions.push(x); Store.commit(); Store.flush(); } };
};
const open = async (file, seedObj) => { const t = await boot({ seed: seedObj, file, now: undefined, wait: 1500 }); await t.eval(HELP); return t; };
const nap = (t) => t.wait(30);

// 1. the old build makes copies the old way
let t = await open(OLD, seed);
const backup = await t.eval(() => Backup.json());
const small = JSON.stringify({ ...JSON.parse(backup), sessions: JSON.parse(backup).sessions.slice(0, 10) });
await t.eval(() => { S.sessions[3].notes = 'only in the first copy'; Store.commit(); Store.flush(); window.__h.add('made_1', 'logged before the first import'); }); await nap(t);
await t.eval((small) => window.__h.imp(small, 'replace'), small); await nap(t);                        // .snapshot = 64
await t.eval(() => { window.__h.add('made_2', 'logged between the imports'); S.settings.restSec = 111; S.pinned = ['pullup']; Store.commit(); Store.flush(); }); await nap(t);
await t.eval((small) => window.__h.imp(small, 'replace'), small); await nap(t);                        // .snapshot = 11, old one -> .prev (preview)
await t.eval(() => { window.__h.add('made_3', 'logged before the first reset'); }); await nap(t);
await t.eval(() => window.__h.reset()); await nap(t);                                                  // .snapshot.reset
await t.eval(() => { window.__h.add('made_4', 'logged before the second reset'); S.exPrefs = { pullup: { note: 'grip wide' } }; Store.commit(); Store.flush(); }); await nap(t);
await t.eval(() => window.__h.reset()); await nap(t);                                                  // .snapshot.reset, old one -> .reset.prev (preview)
await t.eval(() => { window.__h.add('made_5', 'in the log now'); }); await nap(t);
const oldDump = await t.eval(() => window.__h.dump());
const oldList = await t.eval(() => window.__h.list()), oldReach = await t.eval(() => window.__h.reach());
const oldKeys = Object.keys(oldDump).filter(k => k.startsWith(OWN + '.snapshot'));
console.log('  the old build left: ' + oldKeys.map(k => k.replace(OWN, '') + ' (' + oldDump[k].length + ' chars)').join(', '));
console.log('  it lists: ' + oldList.map(c => c.key.replace(OWN, '') + ':' + c.n + 'w').join(', ') + (live ? '   (today\'s app keeps one copy per kind: what an earlier one held is already gone there, not this build\'s doing)' : ''));
await t.close();

// 2. the new build reads them
t = await open(NEW, oldDump);
const newList = await t.eval(() => window.__h.list()), newReach = new Set(await t.eval(() => window.__h.reach()));
ok(newList.length === oldList.length, 'the new build lists every old copy (' + oldList.length + ')', newList.map(c => c.key + ':' + c.n));
ok(oldList.every(o => newList.some(n => n.at === o.at && n.state === o.state)), 'each one with exactly the content the old build stored (meta aside)', oldList.filter(o => !newList.some(n => n.at === o.at && n.state === o.state)).map(o => o.key));
ok(oldReach.every(x => newReach.has(x)), 'every version of everything in the old copies can be reached', oldReach.filter(x => !newReach.has(x)).length);
{ const d = await t.eval(() => window.__h.dump()); const ch = Object.keys({ ...d, ...oldDump }).filter(k => k.includes('.snapshot') && d[k] !== oldDump[k]);
  ok(ch.length === 0, 'listing them changes none of the keys that hold copies', ch); }
await t.eval(() => { Router.go('data'); }); await t.wait(800);
const row = await t.eval(() => { const b = document.querySelector('[data-act="pf:restoreSnap"]'); return b ? b.innerText.replace(/\n+/g, ' | ') : null; });
ok(row && (oldList.length < 2 || /copies kept/.test(row)), 'the Data screen offers them', row);
// restore each old copy (from the same start each time): exactly that log
const afterBoot = await t.eval(() => window.__h.dump());
let exact = [];
for (const c of newList) {
  const r = await t.eval(([d, key]) => { localStorage.clear(); for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); Store._lastJson = undefined; Store.load();
    const want = window.__h.canon(window.__h.strip(normalizeState(JSON.parse(JSON.stringify(Store.getSnapshot(key).state)))));
    const r = Store.restoreSnapshot(key); const s = new Set(); Store.getSnapshots().forEach(x => window.__h.items(x.state, s)); window.__h.items(window.__h.strip(S), s);
    return { r, same: window.__h.canon(window.__h.strip(S)) === want, reach: [...s], legacyLeft: Store._snapLegacyKeys().filter(k => localStorage.getItem(k) != null).length }; }, [afterBoot, c.key]);
  const rs = new Set(r.reach);
  if (!r.r || !r.same || !oldReach.every(x => rs.has(x)) || r.legacyLeft) exact.push({ key: c.key, r: r.r, same: r.same, lost: oldReach.filter(x => !rs.has(x)).length, legacyLeft: r.legacyLeft });
}
ok(exact.length === 0, 'restoring any old copy gives exactly that log, moves all old copies into the shared key and loses none', exact);

// 3. the move by an ordinary copy (a Replace), then the OLD build runs again and makes copies, then the new one again
await t.eval(([d, small]) => { localStorage.clear(); for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); Store._lastJson = undefined; Store.load(); return window.__h.imp(small, 'replace'); }, [afterBoot, small]);
const moved = await t.eval(() => ({ dump: window.__h.dump(), reach: window.__h.reach(), list: window.__h.list().map(c => c.key + ':' + c.n), legacyLeft: Store._snapLegacyKeys().filter(k => localStorage.getItem(k) != null) }));
ok(moved.legacyLeft.length === 0 && oldReach.every(x => new Set(moved.reach).has(x)), 'after the next copy the old keys are gone and everything they held is in the shared key', { left: moved.legacyLeft, list: moved.list });
await t.close();

t = await open(OLD, moved.dump);
const shared = moved.dump[OWN + '.snapshots'];
await t.eval(() => { window.__h.add('old_again_1', 'logged in the old build after the new one ran'); }); await nap(t);
await t.eval((small) => window.__h.imp(small, 'replace'), small); await nap(t);
await t.eval(() => { window.__h.add('old_again_2', 'second one'); }); await nap(t);
await t.eval((small) => window.__h.imp(small, 'replace'), small); await nap(t);
await t.eval(() => window.__h.reset()); await nap(t);
const again = await t.eval(() => ({ dump: window.__h.dump(), reach: window.__h.reach(), list: window.__h.list() }));
ok(again.dump[OWN + '.snapshots'] === shared, 'the old build running again leaves the shared key byte for byte alone');
await t.close();

t = await open(NEW, again.dump);
const both = await t.eval(() => ({ reach: window.__h.reach(), list: window.__h.list() }));
const want = new Set([...moved.reach, ...again.reach]), got = new Set(both.reach);
ok([...want].every(x => got.has(x)), 'new build again: everything from the shared key AND from the old build\'s newer copies can be reached', [...want].filter(x => !got.has(x)).length);
// which one does the app call the newest? (the row "Undo last import or reset", and Store.restoreSnapshot() without a key)
const newestAt = Math.max(...both.list.map(c => c.at)), top = both.list[0];
console.log('  listed newest first: ' + both.list.map(c => c.reason + ' ' + new Date(c.at).toISOString().slice(11, 23) + ' ' + c.n + 'w' + (c.older ? '' : ' [newest]')).join(' | '));
ok(top.at === newestAt, 'the copy the app treats as the newest ("Undo last import or reset") is the one made last', { treatedAsNewest: top.reason + ' @' + top.at, reallyNewest: both.list.find(c => c.at === newestAt).reason + ' @' + newestAt });
await t.eval((small) => { window.__h.add('new_again', 'x'); return window.__h.imp(small, 'replace'); }, small);
const fin = new Set(await t.eval(() => window.__h.reach()));
ok([...want].every(x => fin.has(x)), 'and after the next copy (second move) still nothing is lost', [...want].filter(x => !fin.has(x)).length);
await t.close();

// 4. the phone is full at the moment of the move: room 0, 50, 300, 3000
for (const slack of [0, 50, 300, 3000]) {
  t = await open(NEW, oldDump);
  const r = await t.eval(([slack, small, OWN]) => {
    const h = window.__h, orig = Storage.prototype.setItem; let cap = null;
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    Storage.prototype.setItem = function (k, v) { if (this !== localStorage || cap == null) return orig.call(this, k, v); const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length; if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
    Store.flush(true); Store._warnedAt = Date.now() + 1e9;
    const before = h.dump(), reach0 = new Set(h.reach()); h.items(h.strip(S), reach0);
    cap = total() + slack;
    const out = { steps: [] };
    const check = (label, refused) => { const now = new Set(h.reach()); let log = null; try { log = JSON.parse(localStorage.getItem(OWN)); } catch (e) {} h.items(h.strip(normalizeState(JSON.parse(JSON.stringify(log)))), now); h.items(h.strip(log), now);
      const lost = [...reach0].filter(x => !now.has(x)).length; const d = h.dump(); const ch = Object.keys(Object.assign({}, before, d)).filter(k => before[k] !== d[k]);
      out.steps.push({ label, refused, lost, changed: refused ? ch : undefined }); };
    const a = h.imp(small, 'replace'); check('Replace', !!a.err);
    const b = h.reset(); check('reset', !b);
    for (const c of Store.getSnapshots()) { const pre = h.dump(); const r = Store.restoreSnapshot(c.key); const d = h.dump(); const ch = Object.keys(Object.assign({}, pre, d)).filter(k => pre[k] !== d[k]);
      const now = new Set(h.reach()); let log = JSON.parse(localStorage.getItem(OWN)); h.items(h.strip(log), now); h.items(h.strip(normalizeState(JSON.parse(JSON.stringify(log)))), now);
      out.steps.push({ label: 'restore ' + c.key, refused: !r, lost: [...reach0].filter(x => !now.has(x)).length, changed: !r ? ch : undefined }); if (r) break; }
    return out;
  }, [slack, small, OWN]);
  const bad = r.steps.filter(s => s.lost || (s.refused && s.changed && s.changed.length));
  ok(bad.length === 0, 'full phone, room ' + slack + ': ' + r.steps.map(s => s.label.replace(/@\d+/, '') + (s.refused ? ' refused' : ' done')).join(', ') + ': nothing lost, refusals change nothing', bad);
  await t.close();
}
done('qa-st2-copies-03-oldcopies' + (live ? ' (today\'s app -> live)' : ' (old preview -> preview)'));
