// qa-st2 handover 01. The hand-over from the preview to the live build: what is offered, remembered and deleted.
//   node tools/qa-st2-handover-01-switch.mjs [undo|noprior|full|rubbish|drop]
import { boot, ok, done, tick, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
const only = process.argv[2] || '';
const run = (n) => !only || only === n;
const seed = seedOf('demo'); const N0 = 63;
const go = async (t, file) => { t.__url = t.__url || t.page.url(); await t.page.goto(t.__url.replace(/dev\/.*$/, 'dev/' + file)); await t.wait(1500); };
const info = (t) => t.eval(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, fresh: i.fresh, diff: i.diff }; });
const strip = (t) => t.eval(() => { Router.tab('home'); Router.refresh(); const b = document.querySelector('[data-act="hm:adopt"]'); const c = b && (b.closest('.hm-strip, .hm-banner, .banner, .card') || b.parentElement); return c ? c.innerText.replace(/\n+/g, ' | ') : null; });
const mkSession = (id, date) => `(() => { const s = JSON.parse(JSON.stringify(S.sessions[S.sessions.length - 1])); s.id = '${id}'; s.date = '${date}'; s.start = Date.parse('${date}T17:00:00+02:00'); s.end = s.start + 3e6; S.sessions.push(s); })()`;
const finish = async (t, tpl, n) => { await t.eval((tpl) => { Workout.start({ tplId: tpl }); }, tpl); await t.wait(900); await tick(t, n); await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000); await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(400); };
const crashes = (t) => t.errors.filter(e => e.startsWith('pageerror'));

if (run('undo')) {
  for (const how of ['take', 'bring', 'replace-backup']) {
    console.log(`A/${how}. workouts logged in the preview are brought over, then the owner undoes it ${how === 'replace-backup' ? 'by restoring (Replace) the backup made before the switch' : 'with the safety copy "before bringing over from the preview"'}`);
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(new Function(`${mkSession('pv_w1', '2026-12-21')}; ${mkSession('pv_w2', '2026-12-22')}; ${how === 'take' ? "Tpl.get('tpl_tuesday').name = 'Tuesday (preview edit)';" : ''} Store.commit(); Store.flush();`));
    await go(t, LIVE);
    const backup = await t.eval(() => Backup.json());            // the prudent owner exports a backup before bringing anything over
    const s0 = await strip(t); const i0 = await info(t);
    ok(i0 && i0.extra === 2, 'live build offers the 2 preview workouts', { i0, s0 });
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(900);
    if (how === 'take') { await t.choose('Use the preview'); await t.wait(900); }
    const a = await t.eval(() => ({ n: S.sessions.length, has: ['pv_w1', 'pv_w2'].every(id => S.sessions.some(s => s.id === id)), tue: Tpl.get('tpl_tuesday').name, copies: Store.getSnapshots().map(c => ({ key: c.key, reason: c.reason, n: c.sessions })), toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
    ok(a.n === N0 + 2 && a.has, 'brought over: 65 workouts', a);
    console.log('     toast: ' + JSON.stringify(a.toast) + '; copies: ' + JSON.stringify(a.copies.map(c => c.reason + ' (' + c.n + ')')));
    if (how === 'replace-backup') {
      const r = await t.eval((txt) => { try { return Store.applyImport(Store.parseImport(txt), 'replace'); } catch (e) { return { err: e.message }; } }, backup);
      ok(r && !r.err, 'Replace-import of the earlier backup went through', r);
    } else {
      const c = a.copies.find(c => /bringing over/.test(c.reason));
      ok(!!c, 'there is a safety copy "before bringing over from the preview" to undo with', a.copies);
      const r = await t.eval((k) => Store.restoreSnapshot(k), c && c.key);
      ok(r === true, 'the safety copy was restored (the undo the sheet points to)');
    }
    await t.wait(600);
    const b = await t.eval(() => ({ n: S.sessions.length, has: ['pv_w1', 'pv_w2'].some(id => S.sessions.some(s => s.id === id)), inPreview: JSON.parse(localStorage.getItem('gymlog.next')).sessions.filter(s => /^pv_w/.test(s.id)).length }));
    ok(b.n === N0 && !b.has && b.inPreview === 2, 'after the undo the log is as before (63) and the 2 workouts are only in the preview again', b);
    const i1 = await info(t); const s1 = await strip(t);
    ok(i1 && i1.extra === 2 && !!s1, 'UNDO: the 2 workouts that are again only in the preview are offered again', { extra: i1 && i1.extra, more: i1 && i1.more, changed: i1 && i1.changed, strip: s1 });
    // what the Data screen says about deleting the preview's data now
    await t.eval(() => { S.meta.previewAdopted = S.meta.previewAdopted || 1; });   // (the row shows after a bring-over or when storage is filling up)
    await t.eval(() => { Act.run('pf:dropPreview', document.body); }); await t.wait(900);
    const dlg = await t.dialogText();
    ok(dlg && !/Nothing in it(s log)? is waiting/.test(dlg), 'UNDO: "Delete the preview\'s data?" does not say that nothing is waiting while 2 workouts exist only there', dlg && dlg.replace(/\n+/g, ' | '));
    if (await t.page.$('.dialog [data-dv="0"]')) await t.confirm(false);
    // reload: same answer from a fresh instance
    await t.page.reload(); await t.wait(1400);
    const i2 = await info(t);
    ok(i2 && i2.extra === 2, 'UNDO: still offered after a relaunch', i2 && { extra: i2.extra });
    ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
    await t.close();
  }
}

if (run('noprior')) {
  console.log('B. the owner only LOOKED at the preview (logged nothing there). After the switch he goes on in the live app; nothing was ever decided');
  const t = await boot({ seed, file: PREVIEW });
  await t.eval(() => { Router.tab('home'); Store.flush(); }); await t.wait(400);
  await go(t, LIVE);
  let i = await info(t); let s = await strip(t);
  ok(i && i.extra === 0 && i.more === 0 && i.changed === 0 && !s, 'at the switch nothing is offered (the preview is an exact copy)', { i, s });
  await finish(t, 'tpl_tuesday', 3);
  i = await info(t); s = await strip(t);
  ok(i && i.changed === 0 && !s, 'an ordinary workout logged in the live app: no "change in the preview"', { changed: i && i.changed, diff: i && i.diff, s });
  await t.eval(() => { const b = S.body[S.body.length - 1]; b.w = (b.w || 80) + 0.4; Store.commit(); Store.flush(); });
  i = await info(t); s = await strip(t);
  ok(i && i.changed === 0 && !s, 'a body weight corrected in the live app: no "change in the preview"', { changed: i && i.changed, diff: i && i.diff, s });
  await t.eval(() => { const tp = Tpl.get('tpl_thursday'); tp.name = 'Thursday, reworked here'; tp.ex.push({ exId: 'pullup', sets: 3, lo: 5, hi: 8, rest: null, note: '', link: false, w: null }); S.sessions[30].notes = 'corrected here after the switch'; Store.commit(); Store.flush(); });
  i = await info(t); s = await strip(t);
  ok(i && i.changed === 0 && !s, 'a routine and an old workout edited in the live app: no "change in the preview" (nothing changed there)', { changed: i && i.changed, diff: i && i.diff, s });
  if (s) {
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(900);
    const sheet = await t.eval(() => { const e = document.querySelector('.sheet.show, .sheet'); return e ? e.innerText.replace(/\n+/g, ' | ') : null; });
    console.log('     strip: ' + s); console.log('     sheet: ' + sheet);
    await t.choose('Use the preview'); await t.wait(900);
    const after = await t.eval(() => ({ name: Tpl.get('tpl_thursday').name, n: Tpl.get('tpl_thursday').ex.length, notes: S.sessions[30].notes, toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
    ok(after.name === 'Thursday, reworked here' && after.notes === 'corrected here after the switch', '"Use the preview\'s version" does not put the OLDER routine and workout back over the edits made here', after);
  }
  ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
  await t.close();
}

const fullPhone = (t, slack) => t.eval((slack) => {
  const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
  const cap = total() + slack, orig = Storage.prototype.setItem;
  window.__room = () => { Storage.prototype.setItem = orig; };
  Storage.prototype.setItem = function (k, v) {
    if (this !== localStorage) return orig.call(this, k, v);
    const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
    if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    return orig.call(this, k, v);
  };
}, slack);

if (run('full')) {
  console.log('C1. "Use the preview\'s version" on a phone with no room for a safety copy: nothing at all may change');
  {
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(new Function(`${mkSession('pv_w1', '2026-12-21')}; S.sessions[20].notes = 'corrected in the preview'; Tpl.get('tpl_tuesday').name = 'Tuesday (preview edit)'; Store.commit(); Store.flush();`));
    await go(t, LIVE);
    await t.eval(() => { S.sessions[20].notes = 'MY NOTE HERE'; Store.commit(); Store.flush(); }); await t.wait(500);
    await t.eval(() => { Router.tab('home'); Router.refresh(); }); await t.wait(500);
    await fullPhone(t, 0);
    const before = await t.dump(); const memBefore = await t.eval(() => { const c = Object.assign({}, S); delete c.active; return JSON.stringify(c); });
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(900);
    await t.choose('Use the preview'); await t.wait(1200);
    const after = await t.dump(); const memAfter = await t.eval(() => { const c = Object.assign({}, S); delete c.active; return JSON.stringify(c); });
    const changedKeys = Object.keys({ ...before, ...after }).filter(k => before[k] !== after[k]);
    ok(changedKeys.length === 0, 'no room for a safety copy: no storage key changed', changedKeys);
    const md = (() => { const a = JSON.parse(memBefore), b = JSON.parse(memAfter); const out = []; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) { if (a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) { for (const j of new Set([...Object.keys(a[k]), ...Object.keys(b[k] || {})])) if (JSON.stringify(a[k][j]) !== JSON.stringify((b[k] || {})[j])) out.push(k + '.' + j + ': ' + JSON.stringify(a[k][j]) + ' -> ' + JSON.stringify((b[k] || {})[j])); } else out.push(k); } return out; })();
    ok(md.filter(x => !/^meta\.errors/.test(x)).length === 0, 'and the log in memory is the same (but for the app\'s own error note)', md);
    const toast = await t.toasts(); console.log('     toast: ' + JSON.stringify(toast));
    ok(toast.some(x => /nothing was changed/i.test(x)), 'the owner is told that nothing was changed', toast);
    const s = await strip(t); ok(!!s, 'the offer is still on the Forest screen', s);
    // "Keep what is here" with no room: new workout still added? at least nothing here replaced, and what is said is true after a relaunch
    await t.close();
  }
  for (const how of ['bring', 'take']) {
    console.log(`C2/${how}. almost full: the decision can be remembered but the bigger log cannot be stored; then the app is closed`);
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(new Function(`for (let i = 0; i < 8; i++) { const s = JSON.parse(JSON.stringify(S.sessions[55])); s.id = 'pv_w' + i; s.date = '2026-12-' + (10 + i); s.start = Date.parse(s.date + 'T17:00:00+02:00'); s.end = s.start + 3e6; s.notes = 'logged in the preview, a long note '.repeat(100); S.sessions.push(s); } ${how === 'take' ? "Tpl.get('tpl_tuesday').name = 'Tuesday (preview edit)';" : ''} Store.commit(); Store.flush();`));
    await go(t, LIVE);
    // a first safety copy exists already (so the next one costs little room)
    await t.eval(() => { Store.snapshot('before import'); }); await t.wait(300);
    const sizes = await t.eval(() => ({ log: localStorage.getItem('gymlog.v2').length, pv: localStorage.getItem('gymlog.next').length, copies: (localStorage.getItem('gymlog.v2.snapshots') || '').length }));
    await fullPhone(t, 10000);
    await t.eval(() => { Router.tab('home'); Router.refresh(); }); await t.wait(500);
    await t.page.click('[data-act="hm:adopt"]'); await t.wait(900);
    if (how === 'take') { await t.choose('Use the preview'); await t.wait(900); }
    await t.wait(800);
    const a = await t.eval(() => ({ inMem: S.sessions.filter(s => /^pv_w/.test(s.id)).length, stored: JSON.parse(localStorage.getItem('gymlog.v2')).sessions.filter(s => /^pv_w/.test(s.id)).length, seen: !!localStorage.getItem('gymlog.v2.pvseen'), lastWriteOk: Store.lastWriteOk, toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
    console.log('     sizes: ' + JSON.stringify(sizes) + '; after the tap: ' + JSON.stringify(a));
    if (a.stored === 8) { console.log('     (the log fitted after all: this run does not show the case)'); }
    // the app is closed (killed) while storage is still full, and opened again
    await t.page.reload(); await t.wait(1500);
    const b = await t.eval(() => ({ n: S.sessions.length, has: S.sessions.filter(s => /^pv_w/.test(s.id)).length, tue: Tpl.get('tpl_tuesday').name }));
    const i = await info(t); const s = await strip(t);
    ok(b.has === 8 || (i && i.extra === 8 - b.has), `after a relaunch the ${8 - b.has} preview workouts that did not get stored are offered again`, { storedHere: b.has, offered: i && i.extra, changed: i && i.changed, strip: s });
    if (how === 'take') ok(b.tue === 'Tuesday (preview edit)' || (i && i.changed === 1), 'after a relaunch the routine change that did not get stored is asked about again', { here: b.tue, changed: i && i.changed });
    await t.close();
  }
}

if (run('rubbish')) {
  console.log('D. the remembered key (gymlog.v2.pvseen) is cut off or full of rubbish');
  for (const [label, val] of [['cut off', null], ['"null"', 'null'], ['an array', '[1,2]'], ['wrong shapes', '{"sessions":"x","templates":7,"body":[1],"goals":null,"customEx":"y","exPrefs":3}'], ['numbers for fingerprints', '{"sessions":{"demo-s1":5}}'], ['a string', '"abc"']]) {
    const t = await boot({ seed, file: PREVIEW });
    await t.eval(new Function(`${mkSession('pv_w1', '2026-12-21')}; S.sessions[20].notes = 'corrected in the preview'; Store.commit(); Store.flush();`));
    await go(t, LIVE);
    await t.eval(() => Store.adoptPreview({ takeChanged: false }));
    const good = await t.eval(() => localStorage.getItem('gymlog.v2.pvseen'));
    await t.eval(([v, good]) => { localStorage.setItem('gymlog.v2.pvseen', v === null ? good.slice(0, Math.floor(good.length / 2)) : v); }, [val, good]);
    await t.page.reload(); await t.wait(1400);
    const i = await info(t); const s = await strip(t);
    ok(i && i.extra === 0, `${label}: no crash, nothing that is already here is offered as new`, i && { extra: i.extra, more: i.more, changed: i.changed });
    const r = await t.eval(() => { try { const r = Store.adoptPreview({ takeChanged: false }); return { r, note: S.sessions[20].notes, n: S.sessions.length }; } catch (e) { return { err: e.message }; } });
    ok(r && !r.err && r.note !== 'corrected in the preview' && r.n === 64, `${label}: "Keep what is here" still keeps what is here`, r);
    const i2 = await info(t);
    ok(i2 && i2.changed === 0 && i2.extra === 0, `${label}: and the decision is remembered again`, i2 && { extra: i2.extra, changed: i2.changed });
    ok(crashes(t).length === 0, `${label}: no crashes`, crashes(t).slice(0, 2));
    await t.close();
  }
}

if (run('drop')) {
  console.log('E. Delete the preview\'s data');
  const t = await boot({ seed, file: PREVIEW });
  await t.eval(new Function(`${mkSession('pv_w1', '2026-12-21')}; Store.commit(); Store.flush(); Store.snapshot('before import'); Workout.start({ tplId: 'tpl_monday' });`)); await t.wait(900);
  await tick(t, 1); await t.wait(500);
  // the preview build never shows the row
  await t.eval(() => { S.meta.previewAdopted = Date.now(); Store.commit(); Store.flush(); Router.tab('profile'); try { Router.go('data'); } catch (e) {} }); await t.wait(700);
  const pvRow = await t.eval(() => ({ route: Router.cur().name, row: !!document.querySelector('[data-act="pf:dropPreview"]'), bytes: Store.previewBytes(), dropped: Store.dropPreview() }));
  ok(!pvRow.row && pvRow.bytes === 0 && pvRow.dropped === 0, 'preview build: no "Delete the preview\'s data" row, and dropPreview does nothing there', pvRow);
  await t.eval(() => { delete S.meta.previewAdopted; Store.commit(); Store.flush(); });
  await go(t, LIVE);
  // other keys that must survive
  await t.eval(() => { localStorage.setItem('gymlog.nextgen', 'not of the preview'); localStorage.setItem('gymlog.next.unreadable.1', '{cut'); localStorage.setItem('gymlog.next.snapshot', JSON.stringify({ at: 1, reason: 'old style', state: { v: 2, sessions: [] } })); localStorage.setItem('gymlog', '{"sessions":[]}'); localStorage.setItem('gymlog_draft', 'x'); localStorage.setItem('gymlog.v2.unreadable.5', '{cut'); localStorage.setItem('other.app', '1'); Store.snapshot('before import'); Workout.start({ tplId: 'tpl_tuesday' }); }); await t.wait(900);
  await tick(t, 1); await t.wait(400);
  await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(300);
  // 1 workout waiting: what the confirm says
  await t.eval(() => { S.meta.previewAdopted = 1; Router.tab('profile'); Router.go('data'); }); await t.wait(700);
  const row = await t.eval(() => { const r = document.querySelector('[data-act="pf:dropPreview"]'); return r ? r.innerText.replace(/\n+/g, ' | ') : null; });
  ok(!!row, 'live build: the row is on the Data screen', { row, route: await t.eval(() => Router.cur().name) });
  await t.page.click('[data-act="pf:dropPreview"]'); await t.wait(900);
  const dlg1 = await t.dialogText(); console.log('     confirm (1 workout + a workout in progress there): ' + (dlg1 || '').replace(/\n+/g, ' | '));
  ok(/1 workout that is not in this log/.test(dlg1 || '') && /it is deleted with it/.test(dlg1 || '') && /workout in progress there is deleted too/.test(dlg1 || ''), 'the confirm names the 1 workout that is only there and the workout in progress', dlg1);
  await t.confirm(false);
  const before = await t.dump();
  await t.page.click('[data-act="pf:dropPreview"]'); await t.wait(900); await t.confirm(true); await t.wait(700);
  const after = await t.dump();
  const gone = Object.keys(before).filter(k => !(k in after)), changed = Object.keys(after).filter(k => k in before && before[k] !== after[k]), added = Object.keys(after).filter(k => !(k in before));
  console.log('     removed: ' + JSON.stringify(gone) + '; changed: ' + JSON.stringify(changed) + '; added: ' + JSON.stringify(added));
  ok(gone.every(k => k === 'gymlog.next' || k.startsWith('gymlog.next.') || k === 'gymlog.v2.pvseen'), 'only keys of the preview (and the remembered key) were removed', gone);
  ok(!Object.keys(after).some(k => k === 'gymlog.next' || k.startsWith('gymlog.next.')), 'no key of the preview is left', Object.keys(after));
  ok(['gymlog.v2', 'gymlog.v2.active', 'gymlog.v2.snapshots', 'gymlog.nextgen', 'gymlog', 'gymlog_draft', 'gymlog.v2.unreadable.5', 'other.app'].every(k => after[k] === before[k]) , 'the live log, its workout in progress, its safety copies, first-version keys and look-alike keys are untouched', changed.concat(gone));
  ok(await t.eval(() => !document.querySelector('[data-act="pf:dropPreview"]')), 'the row is gone afterwards');
  ok(await t.eval(() => !!S.active && S.sessions.length === 63), 'the live app still shows its log and its workout in progress');
  // the preview page is opened again: a clean copy of the live log
  await t.eval(() => { Store.flush(); if (S.active) Store.flushActive(); }); await t.wait(300);
  const liveLast = (await t.dump())['gymlog.v2'];
  await go(t, PREVIEW);
  const p = await t.eval(() => ({ n: S.sessions.length, copied: !!(S.meta.preview && S.meta.preview.copiedAt), active: !!S.active, route: Router.cur().name, has: S.sessions.some(s => s.id === 'pv_w1'), stored: !!localStorage.getItem('gymlog.next'), liveSame: null }));
  ok(p.n === 63 && p.copied && !p.has && p.route !== 'onboarding' && p.stored, 'the preview opens again from a clean copy of the live log (63, no leftovers)', p);
  ok((await t.dump())['gymlog.v2'] === liveLast, 'and the live log is still untouched by the preview');
  ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
  await t.close();
}
done('qa-st2-handover-01-switch');
