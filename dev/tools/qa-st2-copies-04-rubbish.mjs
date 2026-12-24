// qa-st2-copies-04: rubbish in the shared safety-copy key (<log key>.snapshots). Nothing may crash, block import,
// reset or restore, or destroy copies that are readable. Prints what the owner sees on the Data screen in each case.
//   node tools/qa-st2-copies-04-rubbish.mjs [--live]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next', KEY = OWN + '.snapshots';
const seed = { 'gymlog.v2': seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });
const HELP = () => {
  const items = (st, into) => { if (!st) return; for (const l of ['sessions', 'templates', 'body', 'goals']) (Array.isArray(st[l]) ? st[l] : []).forEach(x => into.add(l + '|' + JSON.stringify(x))); };
  window.__h = { items,
    dump: () => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k !== '__seeded') o[k] = localStorage.getItem(k); } return o; },
    put: (d) => { const keep = localStorage.getItem('__seeded'); localStorage.clear(); if (keep) localStorage.setItem('__seeded', keep); for (const k of Object.keys(d)) localStorage.setItem(k, d[k]); },
    markers: () => { const s = new Set(); let list = []; try { list = Store.getSnapshots(); } catch (e) { return ['getSnapshots threw ' + e]; } list.forEach(c => { try { (c.state.sessions || []).forEach(x => { if (/marker/.test(x.id)) s.add(x.id); }); } catch (e) {} }); S.sessions.forEach(x => { if (/marker/.test(x.id)) s.add(x.id); }); return [...s].sort(); },
    imp: (text, mode) => { try { return Store.applyImport(Store.parseImport(text), mode); } catch (e) { return { err: e.message }; } },
    reset: () => { if (!Store.snapshot('before reset')) return false; const st = defaultState(); st.profile.onboarded = true; Store.replace(st); return true; } };
};
await t.eval(HELP);
// a healthy start: three copies in the shared key (A, B, C) and one written the old way (L); each holds a workout nothing else has
const base = await t.eval(([OWN]) => {
  const h = window.__h, sample = JSON.stringify(S.sessions[0]), mk = (id) => Object.assign(JSON.parse(sample), { id, date: '2026-12-20' });
  const backup = Backup.json(), small = (() => { const o = JSON.parse(backup); o.sessions = o.sessions.slice(0, 10); return JSON.stringify(o); })();
  window.__backup = backup; window.__small = small;
  S.sessions.push(mk('gen_marker_A')); Store.commit(); Store.flush(); h.imp(small, 'replace');
  S.sessions.push(mk('gen_marker_B')); Store.commit(); Store.flush(); h.reset();
  S.sessions.push(mk('gen_marker_C')); Store.commit(); Store.flush(); h.imp(backup, 'replace');
  const st = JSON.parse(JSON.stringify(Object.assign({}, S))); st.sessions = st.sessions.slice(0, 5).concat([mk('legacy_marker')]);
  localStorage.setItem(OWN + '.snapshot.reset', JSON.stringify({ at: Date.now() - 864e5, reason: 'before reset', state: st }));
  Store.flush(true);
  return { dump: h.dump(), backup, small, copies: Store.getSnapshots().map(c => c.reason + ':' + c.sessions) };
}, [OWN]);
const good = JSON.parse(base.dump[KEY]);
console.log('  healthy start: ' + base.copies.join(', ') + '; shared key ' + base.dump[KEY].length + ' chars, ' + good.gens.length + ' copies in it');
const edit = (fn) => { const o = JSON.parse(base.dump[KEY]); fn(o); return JSON.stringify(o); };
const ALL = ['gen_marker_A', 'gen_marker_B', 'gen_marker_C', 'legacy_marker'], L = ['legacy_marker'];
// [name, text of the shared key, markers that are still readable in it (plus the old-style copy), is the text itself unreadable]
const CASES = [
  ['healthy (control)', base.dump[KEY], ALL, false],
  ['cut off at 60 %', base.dump[KEY].slice(0, Math.floor(base.dump[KEY].length * 0.6)), L, true],
  ['cut off 1 character before the end', base.dump[KEY].slice(0, -1), L, true],
  ['the text "hello"', 'hello', L, true],
  ['a JSON string', '"hello"', L, true],
  ['an empty list []', '[]', L, true],
  ['{"v":1} and nothing else', '{"v":1}', L, true],
  ['pool is a list', edit(o => { o.pool = []; }), L, true],
  ['gens is an object', edit(o => { o.gens = { a: o.gens[0] }; }), L, true],
  ['gens holds null, 5, "x", {} beside the real copies', edit(o => { o.gens = [null, 5, 'x', {}].concat(o.gens); }), ALL, false],
  ['half of the pool is missing (the entries without a marker)', edit(o => { let i = 0; for (const k of Object.keys(o.pool)) { if (!/marker/.test(k) && k[0] === 's' && (i++ % 2)) delete o.pool[k]; } }), ALL, false],
  ['the whole pool is empty', edit(o => { o.pool = {}; }), L, false],
  ['newest copy: at is the text "yesterday"', edit(o => { o.gens[o.gens.length - 1].at = 'yesterday'; }), ALL, false],
  ['newest copy: at is 1e300', edit(o => { o.gens[o.gens.length - 1].at = 1e300; }), ALL, false],
  ['newest copy: at is an object, reason is an object', edit(o => { o.gens[o.gens.length - 1].at = { a: 1 }; o.gens[o.gens.length - 1].reason = { b: 2 }; }), ALL, false],
  ['oldest copy: at is -5, meta is a text', edit(o => { o.gens[0].at = -5; o.gens[0].meta = 'x'; }), ALL, false],
  ['one copy: lists is a list, another: one is a list', edit(o => { o.gens[0].lists = []; o.gens[1].one = []; }), ['gen_marker_C', 'legacy_marker'], false],
  ['one copy: lists.sessions is a text, lists.body holds numbers', edit(o => { o.gens[1].lists.sessions = 'abc'; o.gens[1].lists.body = [1, 2, {}]; }), ['gen_marker_A', 'gen_marker_C', 'legacy_marker'], false],
  ['all copies have the same id', edit(o => { o.gens.forEach(g => { g.id = 'same'; }); }), ALL, false],
  ['copies without an id', edit(o => { o.gens.forEach(g => { delete g.id; }); }), ALL, false],
  ['pool entries of the wrong type (5, "text", null, [])', edit(o => { const ks = Object.keys(o.pool).filter(k => !/marker/.test(k)); o.pool[ks[0]] = 5; o.pool[ks[1]] = 'text'; o.pool[ks[2]] = null; o.pool[ks[3]] = []; const one = Object.keys(o.pool).filter(k => k.startsWith('1:settings'))[0]; o.pool[one] = 'not settings'; }), ALL, false],
  ['a reference named __proto__ and one named constructor', edit(o => { o.gens[0].lists.sessions.push('__proto__', 'constructor', 'toString'); o.gens[0].one.settings = '__proto__'; }), ALL, false],
  ['1.5 million characters of junk (3 MB) on a 5 MB phone', 'x'.repeat(1500000), L, true, 'limit'],
];
const rows = [];
for (const [name, text, readable, unreadable, limit] of CASES) {
  const nerr = t.errors.length;
  await t.eval(([d, KEY, text]) => { window.__h.put(Object.assign({}, d, { [KEY]: text })); }, [base.dump, KEY, text]);
  await t.page.reload(); await t.wait(1500); await t.eval(HELP);
  const r = { name };
  r.boot = await t.eval(() => ({ n: S.sessions.length, failed: !!Store.loadFailed }));
  if (limit) await t.eval(() => { const LIMIT = 5 * 1048576, set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { let total = 0; for (let i = 0; i < this.length; i++) { const kk = this.key(i); if (kk !== k) total += (kk.length + this.getItem(kk).length) * 2; } total += (k.length + String(v).length) * 2; if (total > LIMIT) throw new DOMException('quota', 'QuotaExceededError'); return set.call(this, k, v); }; Store._warnedAt = Date.now() + 1e9; });
  await t.eval(() => { try { Router.go('data'); } catch (e) { window.__navErr = String(e); } }); await t.wait(900);
  r.screen = await t.eval(() => { const q = (s) => { const e = document.querySelector(s); return e ? e.innerText.replace(/\n+/g, ' | ') : null; };
    return { rendered: !!document.querySelector('[data-act="pf:reset"]'), restoreRow: q('[data-act="pf:restoreSnap"]'), dropRow: q('[data-act="pf:dropSnaps"]'), storage: q('.pf-store'), navErr: window.__navErr || null }; });
  r.listed = await t.eval(() => { try { return Store.getSnapshots().map(c => { let n = null; try { n = c.state ? c.state.sessions.length : 'no state'; } catch (e) { n = 'state threw'; } return (c.reason && typeof c.reason === 'string' ? c.reason : typeof c.reason) + ':' + n; }); } catch (e) { return 'threw ' + e; } });
  await t.eval(() => { Act.run('pf:restoreSnap', document.body); }); await t.wait(900);
  r.chooser = await t.eval(() => ({ choices: [...document.querySelectorAll('.sheet .choice')].map(x => x.innerText.replace(/\n+/g, ' | ')), dialog: (document.querySelector('.dialog') || {}).innerText || null, toasts: [...document.querySelectorAll('.toast')].map(x => x.innerText) }));
  r.before = await t.eval(() => window.__h.markers());
  r.ops = await t.eval(([KEY, text, small]) => {
    const h = window.__h, out = {}; window.__small = small;
    const m = h.imp(window.__small, 'merge'); out.merge = m && m.err ? 'REFUSED: ' + m.err : 'ok'; out.afterMerge = h.markers();
    const rp = h.imp(window.__small, 'replace'); out.replace = rp && rp.err ? 'REFUSED' : 'ok'; out.afterReplace = h.markers();
    const rs = h.reset(); out.reset = rs ? 'ok' : 'REFUSED'; out.afterReset = h.markers();
    let list = []; try { list = Store.getSnapshots(); } catch (e) { out.restore = 'getSnapshots threw'; }
    out.restore = 'nothing to restore'; for (const c of list) { let ok2 = false; try { ok2 = Store.restoreSnapshot(c.key); } catch (e) { out.restore = 'THREW ' + e; break; } if (ok2) { out.restore = 'ok'; break; } else out.restore = 'REFUSED'; }
    out.afterRestore = h.markers();
    out.aside = localStorage.getItem(KEY + '.unreadable') === text ? 'kept aside' : (localStorage.getItem(KEY) === text ? 'still in the key' : 'GONE');
    out.errors = (S.meta.errors || []).map(e => e.where + ': ' + String(e.msg).split('\n')[0]).slice(-3);
    return out;
  }, [KEY, text, base.small]);
  r.pageErrors = t.errors.slice(nerr).filter(e => e.startsWith('pageerror')).map(e => e.split('\n')[0]);
  rows.push(r);
  const lostBefore = readable.filter(x => !r.before.includes(x)), lostAfter = readable.filter(x => !r.ops.afterRestore.includes(x) || !r.ops.afterReset.includes(x) || !r.ops.afterReplace.includes(x) || !r.ops.afterMerge.includes(x));
  const blocked = ['merge', 'replace', 'reset', 'restore'].filter(k => !/^ok/.test(r.ops[k]));
  console.log(`\n  [${name}]`);
  console.log(`     Data screen: ${r.screen.rendered ? 'shown' : 'NOT SHOWN'}; restore row: ${JSON.stringify(r.screen.restoreRow)}; "Delete safety copies" row: ${JSON.stringify(r.screen.dropRow)}; storage row: ${JSON.stringify(r.screen.storage)}`);
  console.log(`     listed: ${JSON.stringify(r.listed)}; chooser: ${JSON.stringify(r.chooser.choices.length ? r.chooser.choices : (r.chooser.dialog || r.chooser.toasts))}`);
  console.log(`     Merge ${r.ops.merge}, Replace ${r.ops.replace}, reset ${r.ops.reset}, restore ${r.ops.restore}; unreadable text: ${unreadable ? r.ops.aside : 'n/a'}; errors: ${JSON.stringify(r.pageErrors.concat(r.ops.errors))}`);
  ok(r.boot.n === 63 && !r.boot.failed && r.pageErrors.length === 0 && r.screen.rendered, name + ': the app starts, the Data screen is shown, no crash', { boot: r.boot, pageErrors: r.pageErrors, rendered: r.screen.rendered });
  ok(blocked.length === 0, name + ': Merge, Replace, reset and restore all still work', blocked.map(k => k + ' ' + r.ops[k]));
  ok(lostBefore.length === 0 && lostAfter.length === 0, name + ': every copy that is readable stays reachable (before and after those four)', { notListed: lostBefore, goneAfter: lostAfter });
  if (unreadable) ok(r.ops.aside !== 'GONE', name + ': the text that cannot be read is put aside, not written over', r.ops.aside);
}
await t.close();
done('qa-st2-copies-04-rubbish' + (live ? ' (live)' : ''));
