// qa-st2-copies-07: (a) _poolPut under a real FNV-1a collision (same id, same length, same hash, different content),
// (b) odd ids and duplicates in one list against _copiesPrune, (c) restore is exact for a log with every kind of
// data and odd but valid values.
//   node tools/qa-st2-copies-07-exact.mjs [--live]
import { boot, ok, done, seedOf, richState, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const hash = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const HELP = () => {
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const strip = (st) => { const c = Object.assign({}, st); delete c.meta; delete c.active; return c; };
  window.__h = { canon, strip, versions: (id) => { const s = new Set(); Store.getSnapshots().forEach(c => c.state.sessions.forEach(x => { if (String(x.id) === String(id)) s.add(JSON.stringify(x)); })); return [...s]; } };
};

// ---- (a) a real collision
{
  const t = await boot({ seed: { 'gymlog.v2': seedOf('demo')['gymlog.v2'] }, file: FILE, now: undefined, wait: 1500 }); await t.eval(HELP);
  const base = await t.eval(() => JSON.stringify(S.sessions[7]));
  const mk = (i) => { const o = JSON.parse(base); o.notes = 'n' + String(i).padStart(9, '0'); return JSON.stringify(o); };
  const seen = new Map(); let pair = null, tries = 0;
  for (let i = 0; i < 3e6 && !pair; i++) { const txt = mk(i), h = hash(txt); tries++; if (seen.has(h)) pair = [mk(seen.get(h)), txt]; else seen.set(h, i); }
  ok(!!pair && pair[0] !== pair[1] && pair[0].length === pair[1].length && hash(pair[0]) === hash(pair[1]), 'found two versions of one workout with the same id, length and FNV-1a hash after ' + tries + ' tries', pair && [JSON.parse(pair[0]).notes, JSON.parse(pair[1]).notes, hash(pair[0])]);
  const r = await t.eval(([a, b]) => {
    const h = window.__h, id = JSON.parse(a).id, out = {};
    const set = (txt) => { const i = S.sessions.findIndex(x => x.id === id); S.sessions[i] = JSON.parse(txt); Store.commit(); Store.flush(); };
    set(a); out.s1 = Store.snapshot('holds version A');
    set(b); out.s2 = Store.snapshot('holds version B');
    const third = JSON.parse(a); third.notes = 'third version'; set(JSON.stringify(third)); out.s3 = Store.snapshot('holds a third');
    out.poolRefs = Object.keys(JSON.parse(localStorage.getItem(Store._snapKeys()[0])).pool).filter(k => k.indexOf('s:' + id + ':') === 0);
    out.versions = h.versions(id).length; out.hasA = h.versions(id).includes(a); out.hasB = h.versions(id).includes(b);
    // restore each of the two (before a later copy holds both and makes these two superfluous)
    const ca = Store.getSnapshots().find(c => c.reason === 'holds version A'), cb = Store.getSnapshots().find(c => c.reason === 'holds version B');
    out.rA = !!(ca && Store.restoreSnapshot(ca.key) && JSON.stringify(S.sessions.find(x => x.id === id)) === a);
    out.rB = !!(cb && Store.restoreSnapshot(cb.key) && JSON.stringify(S.sessions.find(x => x.id === id)) === b);
    S.sessions = S.sessions.filter(x => x.id !== id); S.sessions.push(third); Store.commit(); Store.flush();
    // both in ONE list of one copy (two entries with the same id), then more copies, then restores
    S.sessions.push(JSON.parse(a)); S.sessions.push(JSON.parse(b)); Store.commit(); Store.flush(); out.s4 = Store.snapshot('holds both in one list');
    const both = Store.getSnapshots()[0].state.sessions.filter(x => x.id === id).map(x => JSON.stringify(x)); out.bothInOne = both.includes(a) && both.includes(b);
    S.sessions = S.sessions.filter(x => x.id !== id); Store.commit(); Store.flush(); out.s5 = Store.snapshot('holds none');
    out.afterMore = [h.versions(id).includes(a), h.versions(id).includes(b)];
    out.end = [h.versions(id).includes(a), h.versions(id).includes(b)]; out.copies = Store.getSnapshots().length;
    return out;
  }, pair);
  ok(r.s1 && r.s2 && r.s3 && r.hasA && r.hasB && r.versions === 3, 'collision: both colliding versions (and a third) are kept in the copies', r);
  ok(r.poolRefs.some(k => /~2$/.test(k)), 'collision: the second one got its own reference (…~2)', r.poolRefs);
  ok(r.bothInOne && r.afterMore[0] && r.afterMore[1], 'collision: both inside one list of one copy, and still there after more copies', r);
  ok(r.rA && r.rB && r.end[0] && r.end[1], 'collision: restoring the copy with version A gives A, the one with B gives B, and both stay reachable', r);
  await t.close();
}

// ---- (b) odd ids and duplicates against the prune count
{
  const t = await boot({ seed: { 'gymlog.v2': seedOf('demo')['gymlog.v2'] }, file: FILE, now: undefined, wait: 1500 }); await t.eval(HELP);
  const r = await t.eval(() => {
    const h = window.__h, sample = JSON.stringify(S.sessions[0]), mk = (id, note) => Object.assign(JSON.parse(sample), { id, notes: note });
    const ODD = [5, '5', '__proto__', 'constructor', 'a:b', 'x~2', 's:a:10:abc', 'מזהה', '', ' ', 'a'.repeat(300), 0.5, true];
    const want = new Set(), bad = [];
    const snap = (why) => { if (!Store.snapshot(why)) bad.push('snapshot refused: ' + why); S.sessions.forEach(x => want.add(JSON.stringify(x))); S.templates.forEach(x => want.add(JSON.stringify(x))); };
    const reach = () => { const s = new Set(); Store.getSnapshots().forEach(c => { c.state.sessions.forEach(x => s.add(JSON.stringify(x))); c.state.templates.forEach(x => s.add(JSON.stringify(x))); }); return s; };
    // round 1: every odd id once; round 2: the same ids with other content; round 3: each id twice in one list (same and different content)
    ODD.forEach((id, i) => S.sessions.push(mk(id, 'round 1 #' + i))); S.templates.push({ id: 7, name: 'number id', ex: [] }, { id: '7', name: 'text id', ex: [] }); snap('round 1');
    S.sessions.forEach(x => { if (/^round 1/.test(x.notes)) x.notes = x.notes.replace('round 1', 'round 2'); }); snap('round 2');
    ODD.forEach((id, i) => { S.sessions.push(mk(id, 'round 2 #' + i)); S.sessions.push(mk(id, 'twin #' + i)); }); snap('round 3: twins');
    S.sessions = S.sessions.filter(x => !/twin|round/.test(x.notes || '')); snap('round 4: all gone from the log');
    // items without an id (they exist only in copies written by other builds: put one in the old way)
    const st = JSON.parse(JSON.stringify(Object.assign({}, S))); st.sessions = [Object.assign(JSON.parse(sample), { id: undefined, notes: 'no id A' }), Object.assign(JSON.parse(sample), { id: null, notes: 'no id B' }), mk('dup', 'x'), mk('dup', 'x'), mk('dup', 'y')];
    st.sessions.forEach(x => want.add(JSON.stringify(x)));
    localStorage.setItem(Store._snapLegacyKeys()[0], JSON.stringify({ at: Date.now() - 5000, reason: 'old style', state: st }));
    snap('round 5: after an old-style copy turned up');
    for (let i = 0; i < 4; i++) { S.sessions[i].notes = 'later ' + i; Store.commit(); Store.flush(); snap('later ' + i); }
    const now = reach(); const lost = [...want].filter(x => !now.has(x));
    const first = Store.getSnapshots().find(c => c.reason === 'round 3: twins');
    const exact = first ? first.state.sessions.filter(x => /twin|round/.test(x.notes || '')).length : -1;
    return { bad, lost: lost.length, lostSample: lost.slice(0, 2).map(x => x.slice(0, 80)), copies: Store.getSnapshots().map(c => c.reason + ':' + c.sessions), twinsInCopy: exact, oddCount: ODD.length };
  });
  ok(r.bad.length === 0 && r.lost === 0, 'odd ids (5 and "5", __proto__, constructor, a:b, x~2, Hebrew, empty, 300 chars), twins in one list, items without an id: no version falls out of the copies', r);
  ok(r.twinsInCopy === r.oddCount * 3, 'the copy with twins holds each of them (' + r.oddCount * 3 + ' entries)', r.twinsInCopy);
  ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'odd ids: no crashes', t.errors.slice(0, 2));
  await t.close();
}

// ---- (c) exact: a log with every kind of data and odd but valid values
{
  const rich = richState();
  rich.sessions.push({ id: 's_empty', name: '', date: '2026-12-19', start: Date.parse('2026-12-19T10:00:00Z'), end: null, dur: null, ex: [], notes: null, rating: null, improved: [] });
  rich.sessions.push({ id: 's_heb', name: 'אימון רגליים 🦵 "מרכאות" <b>', date: '2026-12-18', start: Date.parse('2026-12-18T10:00:00Z'), end: Date.parse('2026-12-18T11:00:00Z'), dur: 3600, ex: [{ exId: 'squat', note: 'עמוק\u200f מאוד \ud83d\ude00', sets: [{ w: 0, r: 0, k: 'n' }, { w: 1e-7, r: 1e3, k: 'n' }, { w: null, r: null }, {}] }, { exId: 'c_my_lift', sets: [] }], notes: 'x'.repeat(60000) + '\n\t\u2028\u2029\\ "end"', rating: 5, improved: [], bw: null });
  rich.sessions.push({ id: 's_str', name: 'Numbers as text', date: '2026-12-17', start: Date.parse('2026-12-17T10:00:00Z'), end: Date.parse('2026-12-17T11:00:00Z'), dur: '3600', rating: '4', ex: [{ exId: 'bench', sets: [{ w: '40,5', r: '8', k: 'n' }, { w: '102.5', r: '5', rpe: '8.5' }] }], notes: '', improved: [] });
  rich.templates.push({ id: 'tpl_odd', name: 'שגרה', ex: [], note: null }, { id: 'tpl_odd2', name: 'Lo above hi', ex: [{ exId: 'squat', sets: '4', lo: '12', hi: '8', rest: '', w: null }] });
  rich.body = [{ date: '2026-12-01', w: 80.25, bf: 15.5, m: { waist: 82, chest: null } }, { date: '2026-12-02', w: '81,3' }, { date: '2026-12-03' }];
  rich.goals = [{ id: 'g1', type: 'lift', exId: 'bench', target: 100, created: 1, doneAt: null }, { id: 'g2', type: 'bw', target: '78.5', created: 2 }, { id: 'g3', type: 'freq', target: 4, created: 3, doneAt: 5 }];
  rich.exPrefs = { pullup: { note: 'אחיזה רחבה', rest: 120, inc: 2.5 }, squat: {}, bench: { note: null } };
  rich.pinned = ['pullup', 'c_my_lift', 'gone_exercise']; rich.achievements = { first_workout: 1, workouts_10: 2 };
  rich.plan = { mode: 'rotation', week: { 0: 'tpl_monday', 3: null }, order: ['tpl_monday', 'tpl_odd', 'missing'], name: 'תוכנית' };
  rich.profile = Object.assign({}, rich.profile, { name: 'דנה', homeKit: { pullup: false, db: [4, 6.5, 22], bench: true, bands: true, kb: [16] }, heightCm: null });
  rich.settings = Object.assign({}, rich.settings, { units: 'lb', restSec: 45, platesKg: [], platesLb: [45], weekStart: 0, showRPE: true });
  rich.unknownBlock = { kept: ['by', 'the', 'app'], n: 1 };
  const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: FILE, now: undefined, wait: 1500 }); await t.eval(HELP);
  const r = await t.eval(([OWN]) => {
    const h = window.__h, out = {};
    // also odd values that only exist in memory until the next launch (typed in, not yet cleaned up)
    S.active = sanitizeActive({ id: 'w_now', name: 'עכשיו', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 5, done: true }, { w: 0, r: null }] }] }); Store.flushActive();
    const pre = JSON.parse(JSON.stringify(S)), preCanon = h.canon(h.strip(pre)), preAct = JSON.stringify(S.active), preMeta = h.canon(Object.assign({}, pre.meta, { errors: [] }));
    const small = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: pre.sessions.slice(0, 3), templates: [] });
    Store.applyImport(Store.parseImport(small), 'replace');                               // copy X = the rich log
    const x = Store.getSnapshots()[0];
    out.copyExact = h.canon(h.strip(x.state)) === preCanon; out.copyDraft = JSON.stringify(x.state.active) === preAct; out.copyMeta = h.canon(Object.assign({}, x.state.meta, { errors: [] })) === preMeta;
    if (!out.copyExact) { const a = h.strip(x.state), b = h.strip(pre); out.diffKeys = Object.keys(Object.assign({}, a, b)).filter(k => h.canon(a[k]) !== h.canon(b[k])); }
    // ordinary use in between, a second copy, then X is put back
    S.active = null; Store.flushActive(); S.settings.restSec = 200; S.sessions[0].notes = 'changed after'; Store.commit(); Store.flush();
    Store.snapshot('before reset'); Store.replace(defaultState());
    out.restored = Store.restoreSnapshot(x.key);
    out.logExact = h.canon(h.strip(S)) === preCanon;
    if (!out.logExact) { const a = h.strip(S), b = h.strip(pre); out.logDiffKeys = Object.keys(Object.assign({}, a, b)).filter(k => h.canon(a[k]) !== h.canon(b[k])); out.sameAsRelaunch = h.canon(h.strip(S)) === h.canon(h.strip(normalizeState(JSON.parse(JSON.stringify(pre))))); }
    out.draftBack = JSON.stringify(S.active) === preAct;
    out.stored = h.canon(h.strip(JSON.parse(localStorage.getItem(OWN)))) === preCanon;
    out.longNote = S.sessions.find(s => s.id === 's_heb').notes.length;
    return out;
  }, [OWN]);
  ok(r.copyExact && r.copyDraft && r.copyMeta, 'exact: the copy holds the log exactly as it was (every block, the workout in progress, meta)', r);
  ok(r.restored && r.logExact && r.stored, 'exact: after two more operations, restoring it makes the log deep-equal to the log as it was (in memory and stored)', r);
  ok(r.draftBack, 'exact: the workout in progress inside the copy comes back when there is none on the phone', r);
  await t.page.reload(); await t.wait(1500); await t.eval(HELP);
  const after = await t.eval(() => ({ n: S.sessions.length, heb: (S.sessions.find(s => s.id === 's_heb') || {}).name, long: (S.sessions.find(s => s.id === 's_heb') || { notes: '' }).notes.length, unknown: JSON.stringify(S.unknownBlock), act: S.active && S.active.name }));
  ok(after.n === rich.sessions.length && after.heb === 'אימון רגליים 🦵 "מרכאות" <b>' && after.long === 60011 && after.unknown === JSON.stringify(rich.unknownBlock) && after.act === 'עכשיו', 'exact: and it is all there after a relaunch (Hebrew name, 60 000-character note, unknown block, workout in progress)', after);
  ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'exact: no crashes', t.errors.slice(0, 2));
  await t.close();
}
done('qa-st2-copies-07-exact' + (live ? ' (live)' : ''));
