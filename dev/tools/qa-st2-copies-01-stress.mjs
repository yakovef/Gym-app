// qa-st2-copies-01: randomised stress of the safety-copy store (fixed seed), invariants after every step.
//   node tools/qa-st2-copies-01-stress.mjs [--live] [--seed=N] [--n=400] [--nocap] [--skip3]
//   --skip3: go on past I3 failures (count them only), to see whether anything else breaks behind them
// Invariants (storage based: what a relaunch would find):
//   I1 nothing falls out: every version of a workout, routine, body entry, goal, own exercise, exercise setting, the
//      plan, pinned lifts, settings, home kit and workout in progress that was once inside a safety copy is in the
//      stored log (or stored draft) or in a copy.
//   I2 exact: after restoreSnapshot(X) === true the log in memory equals the log as it was when X was made.
//   I3 stored: after restoreSnapshot(X) === true the STORED log equals it too.
//   I4 refused = untouched: after restoreSnapshot false / a refused Replace / a refused reset every storage key is
//      byte for byte as before and the log in memory is unchanged.
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const arg = (n, d) => { const a = process.argv.find(x => x.startsWith('--' + n + '=')); return a ? Number(a.split('=')[1]) : d; };
const SEEDN = arg('seed', 20261224), N = arg('n', 400), NOCAP = process.argv.includes('--nocap');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next';
const demo = seedOf('demo');
const seed = { 'gymlog.v2': demo['gymlog.v2'] };
if (live) { const o = JSON.parse(demo['gymlog.v2']); o.sessions = o.sessions.slice(0, 60); o.sessions[5].notes = 'changed in the preview'; o.sessions.push({ ...o.sessions[0], id: 'pv_made_1', date: '2026-12-22' }); seed['gymlog.next'] = JSON.stringify(o); }

const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });
await t.eval(([SEED, OWN, live]) => {
  const W = window; W.__SEED = SEED;
  let cap = null; const orig = Storage.prototype.setItem;
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage || cap == null) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
  const raw = (k, v) => orig.call(localStorage, k, v);
  const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)) ? Object.keys(v).sort().reduce((o, kk) => { o[kk] = v[kk]; return o; }, {}) : v);
  const strip = (st) => { const c = Object.assign({}, st); delete c.meta; delete c.active; return c; };
  const dump = () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; };
  const LISTS = [['sessions', 'id'], ['templates', 'id'], ['body', 'date'], ['goals', 'id']];
  const parts = (st, into, label) => {
    if (!st || typeof st !== 'object') return;
    for (const [l, key] of LISTS) (Array.isArray(st[l]) ? st[l] : []).forEach(x => { if (x && typeof x === 'object') into.set(l + '|' + JSON.stringify(x), l + ' ' + x[key] + label); });
    for (const m of ['customEx', 'exPrefs']) Object.keys(st[m] || {}).forEach(k => into.set(m + '|' + k + '|' + JSON.stringify(st[m][k]), m + ' ' + k + label));
    for (const b of ['plan', 'pinned', 'settings']) if (st[b] !== undefined) into.set(b + '|' + JSON.stringify(st[b]), b + label);
    if (st.profile && st.profile.homeKit) into.set('kit|' + JSON.stringify(st.profile.homeKit), 'home kit' + label);
    if (st.active) into.set('active|' + st.active.id + '|' + JSON.stringify((st.active.ex || []).map(e => [e.exId, (e.sets || []).map(s => [s.w, s.r, s.done])])), 'workout in progress ' + st.active.id + label);
  };
  let prot, expected, slots, uidn, lastFail;
  const fresh = () => {
    cap = null; localStorage.clear(); for (const k of Object.keys(SEED)) raw(k, SEED[k]);
    Store.loadFailed = null; Store.quotaHit = false; Store.storageOk = true; Store._hadActive = false; Store._lastJson = undefined; Store.lastWriteOk = true; Store._pvCache = null; Store._warnedAt = Date.now() + 1e9;
    Store.load();
    prot = new Map(); expected = {}; slots = [Backup.json()]; uidn = 0;
    const b = JSON.parse(slots[0]);
    const f1 = JSON.parse(slots[0]); f1.sessions = f1.sessions.slice(0, 10); slots.push(JSON.stringify(f1));
    const f2 = JSON.parse(slots[0]); f2.sessions = f2.sessions.slice(20, 40).map(s => Object.assign({}, s, { notes: 'file two says ' + s.id })); f2.templates.forEach(x => { x.name = 'F2 ' + x.name; }); f2.pinned = ['pullup']; f2.settings.restSec = 77; f2.customEx = { c_f2: { id: 'c_f2', name: 'מתח רחב', m: 'back', m2: [], eq: 'bar', t: 'wr', custom: true } }; f2.body = [{ date: '2026-11-01', w: 80.5 }]; f2.goals = [{ id: 'g_f2', type: 'freq', target: 4, created: 1 }]; slots.push(JSON.stringify(f2));
    const f3 = { app: 'gymlog', format: 2, v: 2, sessions: [0, 1, 2].map(i => Object.assign({}, b.sessions[i], { id: 'f3_' + i, date: '2026-10-0' + (i + 1) })), templates: [] }; slots.push(JSON.stringify(f3));
  };
  W.__fresh = fresh;
  const imp = (text, mode) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } };
  const pick = (arr, a) => arr.length ? arr[a % arr.length] : null;
  const save = () => { Store.commit(); Store.flush(); };
  // one operation; returns {kind:'restore'|'replace'|'reset'|..., refused:bool, key}
  const apply = (op) => {
    const [name, a, b] = op; let x;
    switch (name) {
      case 'editNote': x = pick(S.sessions, a); if (x) { x.notes = 'note ' + (++uidn) + ' שלום'; save(); } return {};
      case 'editSet': x = pick(S.sessions, a); if (x && x.ex[0] && x.ex[0].sets[0]) { x.ex[0].sets[0].r = (b % 12) + 1; save(); } return {};
      case 'delSession': if (S.sessions.length) { S.sessions.splice(a % S.sessions.length, 1); save(); } return {};
      case 'train': S.sessions.push({ id: 'tr_' + (++uidn), name: 'Trained', date: '2026-12-' + String(1 + (a % 23)).padStart(2, '0'), start: Date.now(), end: Date.now() + 1, dur: 1800, ex: [{ exId: 'pullup', sets: [{ w: 0, r: 1 + (b % 9), k: 'n' }] }], notes: '', improved: [] }); save(); return {};
      case 'editTpl': x = pick(S.templates, a); if (x) { x.name = 'Routine v' + (++uidn); save(); } return {};
      case 'delTpl': if (S.templates.length > 1) { S.templates.splice(a % S.templates.length, 1); save(); } return {};
      case 'addTpl': S.templates.push({ id: 'tpl_' + (++uidn), name: 'New ' + uidn, ex: [{ exId: 'pullup', sets: 3, lo: 5, hi: 8, rest: null, w: null }] }); save(); return {};
      case 'body': x = '2026-12-' + String(1 + (a % 23)).padStart(2, '0'); S.body = S.body.filter(e => e.date !== x); if (b % 4) { S.body.push({ date: x, w: 70 + (b % 200) / 10 }); S.body.sort((p, q) => p.date < q.date ? -1 : 1); } save(); return {};
      case 'goal': if (b % 3 === 0 && S.goals.length) S.goals.splice(a % S.goals.length, 1); else if (b % 3 === 1 && S.goals.length) pick(S.goals, a).target = 1 + (b % 50); else S.goals.push({ id: 'g_' + (++uidn), type: 'freq', target: 3, created: Date.now(), doneAt: null }); save(); return {};
      case 'custom': if (b % 3 === 0) delete S.customEx[pick(Object.keys(S.customEx), a)]; else S.customEx['c_' + (a % 4)] = { id: 'c_' + (a % 4), name: 'Own ' + (++uidn), m: 'back', m2: [], eq: 'other', t: 'wr', custom: true }; save(); return {};
      case 'pref': if (b % 4 === 0) delete S.exPrefs[pick(Object.keys(S.exPrefs), a)]; else S.exPrefs[['pullup', 'squat', 'bench'][a % 3]] = { note: 'pref ' + (++uidn), rest: 60 + (b % 60) }; save(); return {};
      case 'plan': S.plan.week[String(a % 7)] = (pick(S.templates, b) || {}).id || null; S.plan.name = 'plan ' + (++uidn); save(); return {};
      case 'pin': S.pinned = b % 3 ? ['pullup', 'squat', 'bench'].slice(0, 1 + (a % 3)) : []; save(); return {};
      case 'setting': S.settings.restSec = 30 + (a % 200); S.settings.units = b % 2 ? 'kg' : 'lb'; save(); return {};
      case 'kit': S.profile.homeKit = { pullup: !!(a % 2), db: [4 + (b % 20)], bench: !!(b % 2), bands: false, kb: [] }; save(); return {};
      case 'draft': if (!S.active) { S.active = sanitizeActive({ id: 'w_' + (++uidn), name: 'Now', ex: [{ exId: 'pullup', sets: [{ w: 0, r: 5, done: true }, { w: 0, r: 4 }] }] }); Store.flushActive(); } else { S.active.ex[0].sets.push({ id: 's' + (++uidn), w: 0, r: a % 9, done: true }); Store.flushActive(); } return {};
      case 'finish': if (S.active) { const d = S.active; S.sessions.push({ id: d.id, name: d.name, date: d.date, start: d.start, end: Date.now(), dur: 60, ex: d.ex.map(e => ({ exId: e.exId, sets: e.sets.filter(s => s.done).map(s => ({ w: s.w, r: s.r, k: 'n' })) })), notes: '', improved: [] }); S.active = null; save(); Store.flushActive(); } return {};
      case 'export': slots.push(Backup.json()); if (slots.length > 9) slots.splice(4, 1); return {};
      case 'merge': x = imp(pick(slots, a), 'merge'); return { kind: 'merge', err: x && x.err };
      case 'replace': x = imp(pick(slots, a), 'replace'); return { kind: 'replace', refused: !!(x && x.err) };
      case 'reset': if (!Store.snapshot('before reset')) return { kind: 'reset', refused: true }; Store.replace(defaultState()); if (b % 2) { S.profile.onboarded = true; save(); } return { kind: 'reset' };
      case 'recopy': if (live) return {}; if (!Store.liveInfo()) return {}; if (!Store.snapshot('before copying again')) return { kind: 'recopy', refused: true }; Store.recopyLive(); return { kind: 'recopy' };
      case 'otherLog': { // the other channel's log changes (today's app is used / the preview was used)
        const k = live ? 'gymlog.next' : 'gymlog.v2'; let o = null; try { o = JSON.parse(localStorage.getItem(k)); } catch (e) {} if (!o) return {};
        o.sessions.push(Object.assign({}, o.sessions[0], { id: 'oth_' + (++uidn), date: '2026-12-21' })); if (b % 2 && o.sessions[3]) o.sessions[3].notes = 'other side ' + uidn; if (b % 3 === 0 && o.templates[0]) o.templates[0].name = 'Other ' + uidn;
        try { localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} return {}; }
      case 'adopt': if (!live) return {}; try { Store.adoptPreview({ takeChanged: !!(b % 2) }); } catch (e) { return { kind: 'adopt', refused: true }; } return { kind: 'adopt' };
      case 'restore': { const all = Store.getSnapshots(); x = pick(all, a); if (!x) return {}; const r = Store.restoreSnapshot(x.key); return { kind: 'restore', key: x.key, refused: !r }; }
      case 'legacy': { // an older build runs and leaves a copy the old way
        const k = OWN + '.snapshot' + ['', '.reset', '.prev', '.reset.prev'][a % 4]; if (localStorage.getItem(k) != null) return {};
        const st = JSON.parse(JSON.stringify(Object.assign({}, S))); if (st.sessions[0]) st.sessions[0].notes = 'only in an old copy ' + (++uidn); st.sessions = st.sessions.slice(0, 5 + (b % 60));
        try { localStorage.setItem(k, JSON.stringify({ at: Date.now() - 1000 * (b % 500), reason: 'before import', state: st })); } catch (e) { return {}; }
        expected['old' + k.slice((OWN + '.snapshot').length) + '@' + JSON.parse(localStorage.getItem(k)).at] = canon(strip(normalizeState(JSON.parse(JSON.stringify(st))))); return {}; }
      case 'full': cap = total() + [0, 50, 300, 3000, 30000][a % 5]; return {};
      case 'room': cap = null; Store.flush(true); if (S.active) Store.flushActive(); return {};
    }
    return {};
  };
  // run a list of ops from a fresh start; returns null or {step, op, why}
  W.__run = (ops) => {
    fresh();
    for (let i = 0; i < ops.length; i++) {
      const pre = canon(strip(S)), preKeys = new Set(Store.getSnapshots().map(c => c.key)), before = dump(), preAct = JSON.stringify(S.active);
      let r; try { r = apply(ops[i]) || {}; } catch (e) { return { step: i, op: ops[i], why: 'THREW ' + (e && e.stack || e) }; }
      const copies = Store.getSnapshots();
      copies.forEach(c => { if (!preKeys.has(c.key) && expected[c.key] === undefined) expected[c.key] = pre; });
      if (r.kind === 'restore' && !r.refused) {
        const want = expected[r.key];
        if (want !== undefined && canon(strip(S)) !== want) return { step: i, op: ops[i], why: 'I2 restore(' + r.key + ') returned true but the log in memory is not the log as it was when that copy was made' };
        let stored = null; try { stored = JSON.parse(localStorage.getItem(OWN)); } catch (e) {}
        if (want !== undefined && (!stored || canon(strip(stored)) !== want)) { W.__n3 = (W.__n3 || 0) + 1; if (W.__skip3) continue; } if (!W.__skip3 && want !== undefined && (!stored || canon(strip(stored)) !== want)) return { step: i, op: ops[i], why: 'I3 restore(' + r.key + ') returned true but the STORED log is not the restored one (cap ' + (cap == null ? 'off' : 'on') + ')' };
      }
      if (r.refused) {
        const after = dump(), ch = Object.keys(Object.assign({}, before, after)).filter(k => before[k] !== after[k]);
        if (ch.length) return { step: i, op: ops[i], why: 'I4 refused ' + r.kind + ' changed storage keys: ' + ch.join(', ') };
        if (canon(strip(S)) !== pre || JSON.stringify(S.active) !== preAct) return { step: i, op: ops[i], why: 'I4 refused ' + r.kind + ' changed the log in memory' };
      }
      // I1
      copies.forEach(c => parts(c.state, prot, ' (first seen in a copy at step ' + i + ')'));
      const have = new Map(); let log = null; try { log = JSON.parse(localStorage.getItem(OWN)); } catch (e) {}
      parts(log, have, ''); copies.forEach(c => parts(c.state, have, ''));
      let act = null; try { act = JSON.parse(localStorage.getItem(OWN + '.active')); } catch (e) {} if (act) parts({ active: act }, have, '');
      for (const [fp, label] of prot) if (!have.has(fp)) {
        // a finished workout in progress lives on as a workout: not a loss
        if (fp.startsWith('active|') && log && log.sessions.some(s => 'active|' + s.id === fp.split('|').slice(0, 2).join('|'))) continue;
        return { step: i, op: ops[i], why: 'I1 FELL OUT: ' + label + ' is in neither the stored log nor any copy. ' + fp.slice(0, 160) };
      }
      // Documented limit (CONTRACT, "A restore never loses the copy it restores"): on a full phone the copy that was put
      // back gives up its place once its content is the stored log. From then on that content is ordinary log content
      // (an edit changes it), so it is no longer counted as protected, unless another copy still holds it.
      if (r.kind === 'restore' && !r.refused && !copies.some(c => c.key === r.key)) {
        W.__gaveUp = (W.__gaveUp || 0) + 1;
        const inCopies = new Map(); copies.forEach(c => parts(c.state, inCopies, ''));
        for (const fp of [...prot.keys()]) if (!inCopies.has(fp)) prot.delete(fp);
      }
    }
    return null;
  };
  W.__stats = () => ({ copies: Store.getSnapshots().length, chars: (localStorage.getItem(OWN + '.snapshots') || '').length, log: (localStorage.getItem(OWN) || '').length, prot: prot.size, sessions: S.sessions.length });
}, [seed, OWN, live]);

// the operations, from a fixed seed
let s = SEEDN >>> 0; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
const W = [['editNote', 8], ['editSet', 5], ['delSession', 4], ['train', 8], ['editTpl', 4], ['delTpl', 2], ['addTpl', 2], ['body', 4], ['goal', 3], ['custom', 3], ['pref', 3], ['plan', 3], ['pin', 2], ['setting', 3], ['kit', 2],
  ['draft', 5], ['finish', 3], ['export', 3], ['merge', 8], ['replace', 8], ['reset', 4], ['recopy', 4], ['otherLog', 3], ['adopt', 4], ['restore', 12], ['legacy', 4], ['full', NOCAP ? 0 : 4], ['room', NOCAP ? 0 : 5]];
const sum = W.reduce((n, w) => n + w[1], 0);
const ops = Array.from({ length: N }, () => { let r = rnd() * sum; for (const [name, w] of W) { if ((r -= w) < 0) return [name, Math.floor(rnd() * 1e6), Math.floor(rnd() * 1e6)]; } return ['editNote', 1, 1]; });

console.log(`stress: ${N} operations, seed ${SEEDN}, ${live ? 'live' : 'preview'} build${NOCAP ? ', no storage limit' : ', storage limit switched on and off'}`);
if (process.argv.includes('--skip3')) await t.eval(() => { window.__skip3 = true; });
let fail = await t.eval((ops) => window.__run(ops), ops);
if (process.argv.includes('--skip3')) console.log('  I3 failures skipped: ' + await t.eval(() => window.__n3 || 0) + ', restores where the copy gave up its place: ' + await t.eval(() => window.__gaveUp || 0));
const stats = await t.eval(() => window.__stats());
console.log('  end state:', JSON.stringify(stats));
if (fail) {
  console.log('  first failure at step ' + fail.step + ': ' + fail.why);
  // shrink: drop operations while the same kind of failure remains
  const kind = fail.why.slice(0, 2); let cur = ops.slice(0, fail.step + 1);
  const bad = async (list) => { const f = await t.eval((l) => window.__run(l), list); return f && f.why.slice(0, 2) === kind ? f : null; };
  for (let chunk = Math.ceil(cur.length / 2); chunk >= 1; chunk = Math.floor(chunk / 2)) {
    for (let i = 0; i < cur.length;) { const tryList = cur.slice(0, i).concat(cur.slice(i + chunk)); const f = tryList.length ? await bad(tryList) : null; if (f) { cur = tryList.slice(0, f.step + 1); fail = f; } else i += chunk; }
    if (chunk === 1) break;
  }
  console.log('  shortest failing sequence (' + cur.length + ' operations):');
  cur.forEach((o, i) => console.log('    ' + (i + 1) + '. ' + o.join(' ')));
  console.log('  -> ' + fail.why);
}
ok(!fail, `after each of ${N} random operations: nothing fell out, restores exact and stored, refusals changed nothing`, fail && fail.why);
ok(t.errors.filter(e => e.startsWith('pageerror')).length === 0, 'no crashes', t.errors.filter(e => e.startsWith('pageerror')).slice(0, 2));
await t.close();
done('qa-st2-copies-01-stress' + (live ? ' (live)' : ''));
