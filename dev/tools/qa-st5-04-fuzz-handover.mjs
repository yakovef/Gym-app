// qa-st5-04: random sequences against pieces 1 and 2 of the change 820b475..2c478c7 (the record reader, the two
// generations of decisions), with an oracle for the DANGEROUS side that does not read gymlog.v2.pvseen or
// gymlog.next.base: it is kept by this script from what was done.
// One phone: the preview (tab P) and the app (tab L). Steps, picked at random:
//   pe  an item edited in the preview (a routine's name, a body weight, a workout's note): a new value, or BACK to a
//       value it had there before          pn  a workout logged in the preview
//   ae  an item edited in the app (always a value nobody had)      ad  a workout deleted in the app
//   ps  the preview is started (its record is brought up to date)  rp/rl  a real reload of the preview / of the app
//   bo  bring over ("Use the preview's version" or "Keep what is here"); now and then the decisions key is refused
//       (without prev only / altogether)    un  any safety copy of the app is put back (undo, redo, older ones)
// ORACLE. A stamp names one bring-over, so it names the line of logs that came from it. Per stamp the script keeps
//   D = the preview's version of every item at that bring-over (what the owner decided on), and
//   E = a version of an item seen identical in both logs while the app's log carried that stamp.
// After every step, for every item of the preview that the app lacks or has in another form: if its version is
// neither D nor E for the stamp the app's log carries now, the owner's log has never met this version: it MUST be
// offered (previewInfo: in diff, or counted as new). Asking too much is not checked.
//   node tools/qa-st5-04-fuzz-handover.mjs [--old] [--seeds 1,2,3] [--steps 220]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const OLD = process.argv.includes('--old'), RC = process.argv.includes('--rc');      // --rc: now and then "Copy my log again" in the preview (rc)
const PV = OLD ? '../next.html' : PREVIEW, LV = OLD ? 'dist/wip15-live.html' : LIVE;
const SEEDS = String(arg('--seeds', '1,2,3,4')).split(',').map(Number), STEPS = +arg('--steps', 220);
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const demo = JSON.parse(seed['gymlog.v2']);
const T0 = Date.now();
console.log('builds: preview ' + PV + ', app ' + LV + (OLD ? '   (BEFORE the change)' : '') + '; seeds ' + SEEDS.join() + ', ' + STEPS + ' steps each');
const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const go = async (page, file) => { await page.goto(await urlFor(file)); await page.waitForTimeout(1300); };

// in a page: set one field of one item (both builds have the same S, Store)
const setItem = ([list, key, val]) => {
  if (list === 'templates') S.templates.find(x => x.id === key).name = val;
  else if (list === 'body') S.body.find(x => x.date === key).w = val;
  else S.sessions.find(x => x.id === key).notes = val;
  Store.commit(); return Store.flush();
};
// in the app's page: everything the oracle needs, without reading the decisions or the record
const observe = () => {
  const p = normalizeState(JSON.parse(localStorage.getItem('gymlog.next')));
  let info = null, err = null; try { info = Store.previewInfo(); } catch (e) { err = String(e); }
  const seen = Store._pvSeen(), items = [];
  for (const [list, key] of Store._PV_LISTS) {
    const mine = new Map(S[list].map(x => [x[key], x])), was = seen[list] || {};
    for (const x of p[list]) {
      const k = x[key], fp = Store._fp(x), m = mine.get(k);
      if (m && Store._content(m) === Store._content(x)) { items.push([list + '|' + k, fp, 's', 1]); continue; }
      // offered: a changed item when previewInfo lists it; a missing one when previewInfo counts it (the same test it applies)
      const offered = m ? !!(info && info.diff[list].includes(k)) : !!(info && (was[k] === undefined || was[k] !== fp));
      items.push([list + '|' + k, fp, m ? 'd' : 'm', offered ? 1 : 0]);
    }
  }
  const stored = JSON.parse(localStorage.getItem('gymlog.v2'));
  return { stamp: (stored.meta && stored.meta.previewAdopted) || 0, memStamp: S.meta.previewAdopted || 0, items, err, isNull: info === null, counts: info && { extra: info.extra, more: info.more, changed: info.changed, both: info.both, unsure: info.unsure }, fresh: info && info.fresh,
    // the log in memory against the stored one, without the bookkeeping (meta: lastOpen, notes about errors)
    saved: JSON.stringify(Object.assign({}, S, { active: undefined, meta: undefined })) === JSON.stringify(Object.assign({}, stored, { active: undefined, meta: undefined })) && (S.meta.previewAdopted || 0) === ((stored.meta && stored.meta.previewAdopted) || 0) };
};

let violations = 0;
for (const sd of SEEDS) {
  if (Date.now() - T0 > 215000) { console.log('seed ' + sd + ': not run (time)'); continue; }
  const R = rng(sd * 7919 + 13), pick = (a) => a[Math.floor(R() * a.length)];
  const t = await boot({ seed, file: PV, now: undefined, wait: 1500 });
  const P = t.page, L = await t.ctx.newPage(); await go(L, LV);
  await L.evaluate(() => { const orig = Storage.prototype.setItem; window.__seenMode = ''; Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === 'gymlog.v2.pvseen' && window.__seenMode) { if (window.__seenMode === 'nothing' || /"prev":/.test(v)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } } return orig.call(this, k, v); }; });
  const pool = [].concat(demo.templates.map(x => ['templates', x.id, x.name]), demo.body.slice(0, 7).map(x => ['body', x.date, x.w]), demo.sessions.slice(0, 7).map(x => ['sessions', x.id, x.notes || '']));
  const hist = new Map(pool.map(([l, k, v]) => [l + '|' + k, [v]]));
  const D = new Map(), E = new Map(), trace = [];
  let n = 0, pvN = 0, bad = null, steps = 0, asked = 0, bos = 0, uns = 0, rcs = 0, forgot = 0, noprev = 0;
  const check = async (label) => {
    const o = await L.evaluate(observe);
    if (o.err || o.isNull) { bad = { why: 'previewInfo() ' + (o.err || 'is null'), label }; return o; }
    if (!E.has(o.stamp)) E.set(o.stamp, new Map());
    const e = E.get(o.stamp), d = D.get(o.stamp) || new Map();
    for (const [id, fp, st] of o.items) if (st === 's') e.set(id, fp);
    for (const [id, fp, st, offered] of o.items) {
      if (st === 's') continue;
      const excused = d.get(id) === fp || e.get(id) === fp;
      if (offered) asked++;
      if (!excused && !offered && !bad) bad = { why: 'NOT OFFERED: ' + id + ' (' + (st === 'm' ? 'only in the preview' : 'differs') + ')', label, fp, decided: d.get(id), common: e.get(id), stamp: o.stamp, counts: o.counts };
    }
    return o;
  };
  await check('start');
  for (steps = 1; steps <= STEPS && !bad; steps++) {
    if (Date.now() - T0 > 255000) { console.log('     (stopped at step ' + steps + ': time)'); break; }
    const r = R(); let op = '';
    if (r < 0.22) { const [l, k] = pick(pool), id = l + '|' + k, h = hist.get(id); const back = h.length > 1 && R() < 0.45; const v = back ? pick(h.slice(0, -1)) : (l === 'body' ? Math.round((50 + (++n) * 0.01) * 100) / 100 : 'P#' + (++n)); if (!back) h.push(v); else { h.splice(h.lastIndexOf(v), 1); h.push(v); } op = 'pe ' + id + ' = ' + JSON.stringify(v) + (back ? ' (back)' : ''); await P.evaluate(setItem, [l, k, v]); }
    else if (r < 0.30) { const id = 'pv_w' + (++pvN); op = 'pn ' + id; await P.evaluate((id) => { const x = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); Object.assign(x, { id, name: 'Logged in the preview ' + id, date: '2026-12-22' }); S.sessions.push(x); Store.commit(); return Store.flush(); }, id); }
    else if (r < 0.44) { const [l, k] = pick(pool); const v = l === 'body' ? Math.round((150 + (++n) * 0.01) * 100) / 100 : 'A#' + (++n); const has = await L.evaluate(([l, k]) => !!(l === 'templates' ? S.templates.find(x => x.id === k) : l === 'body' ? S.body.find(x => x.date === k) : S.sessions.find(x => x.id === k)), [l, k]); if (!has) { steps--; continue; } op = 'ae ' + l + '|' + k + ' = ' + JSON.stringify(v); await L.evaluate(setItem, [l, k, v]); }
    else if (r < 0.50) { const id = await L.evaluate((x) => { const c = S.sessions.filter(s => /^pv_/.test(s.id)); const pickOne = c.length ? c[Math.floor(x * c.length)] : null; if (!pickOne) return null; S.sessions = S.sessions.filter(s => s !== pickOne); Store.commit(); Store.flush(); return pickOne.id; }, R()); if (!id) { steps--; continue; } op = 'ad ' + id; }
    else if (RC && r < 0.535) { const res = await P.evaluate(() => ({ r: Store.recopyLive(), why: Store.recopyWhy })); op = 'rc "Copy my log again" in the preview -> ' + JSON.stringify(res); if (res.r) rcs++; }
    else if (r < 0.62) { op = 'ps'; await P.evaluate(() => Store._baseSync()); }
    else if (r < 0.64) { op = 'rp'; await go(P, PV); }
    else if (r < 0.66) { op = 'rl'; await go(L, LV); await L.evaluate(() => { const orig = Storage.prototype.setItem; window.__seenMode = ''; Storage.prototype.setItem = function (k, v) { if (this === localStorage && k === 'gymlog.v2.pvseen' && window.__seenMode) { if (window.__seenMode === 'nothing' || /"prev":/.test(v)) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } } return orig.call(this, k, v); }; }); }
    else if (r < 0.86) {
      const take = R() < 0.6, m = R(), mode = m < 0.08 ? 'noprev' : m < 0.14 ? 'nothing' : '';
      const res = await L.evaluate(([take, mode]) => { const p = normalizeState(JSON.parse(localStorage.getItem('gymlog.next'))), fps = []; for (const [list, key] of Store._PV_LISTS) for (const x of p[list]) fps.push([list + '|' + x[key], Store._fp(x)]); window.__seenMode = mode; let r = null, err = null; try { r = Store.adoptPreview({ takeChanged: take }); } catch (e) { err = String(e.message || e); } window.__seenMode = ''; return { r: r && { added: r.added, taken: r.taken, left: r.left, stored: r.stored, remembered: r.remembered }, err, fps, stamp: S.meta.previewAdopted || 0 }; }, [take, mode]);
      op = 'bo ' + (take ? 'take' : 'keep') + (mode ? ' [decisions key: ' + mode + ']' : '') + ' -> ' + JSON.stringify(res.r || res.err) + ' @' + res.stamp;
      if (res.r && res.r.stored) { D.set(res.stamp, new Map(res.fps)); bos++; if (res.r.remembered === false) forgot++; else if (mode === 'noprev') noprev++; }
    }
    else { const res = await L.evaluate((x) => { const all = Store.getSnapshots(); if (!all.length) return null; const c = all[Math.floor(x * all.length)]; const st = (c.state && c.state.meta && c.state.meta.previewAdopted) || 0; return { ok: Store.restoreSnapshot(c.key), reason: c.reason, st, n: all.length }; }, R()); if (!res) { steps--; continue; } op = 'un "' + res.reason + '" (carries @' + res.st + ', ' + res.n + ' copies) -> ' + res.ok; uns++; }
    trace.push(steps + ' ' + op);
    await L.waitForTimeout(3);
    const o = await check(op);
    if (!o.saved && !bad) bad = { why: 'memory and the stored log differ after: ' + op };
  }
  const errs = t.errors.filter(e => !/quota/i.test(e));
  console.log('seed ' + sd + ': ' + (steps - 1) + ' steps (' + bos + ' bring-overs, ' + uns + ' copies put back, ' + (RC ? rcs + ' fresh copies in the preview, ' : '') + (OLD ? '' : forgot + ' bring-overs not remembered, ' + noprev + ' remembered without prev, ') + asked + ' offers seen), ' + (bad ? 'VIOLATION' : 'no item left unoffered') + (errs.length ? '; errors: ' + errs.slice(0, 2).join(' | ') : ''));
  if (bad) { violations++; console.log('     ' + JSON.stringify(bad)); console.log('     the last steps:\n       ' + trace.slice(-28).join('\n       ')); }
  ok(!bad, 'seed ' + sd + ': every version made in the preview that this log has not met is offered', bad && bad.why);
  ok(errs.length === 0, 'seed ' + sd + ': no errors', errs.slice(0, 2));
  await t.close();
}
done('qa-st5-04-fuzz-handover' + (OLD ? ' (the builds before the change)' : ''));
