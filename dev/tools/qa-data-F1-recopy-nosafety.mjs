// FINDING: "Copy my log again" (preview) throws the preview's data away even when the promised safety copy could not be written.
import { boot, ok, done, seedOf, PREVIEW } from './qa-data-lib.mjs';
const t = await boot({ seed: seedOf('demo'), file: PREVIEW });
// storage is nearly full: a new snapshot key cannot be written, overwriting the existing main key still works
await t.eval(() => { const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/snapshot/.test(k)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return real.call(this, k, v); }; });
// a workout that exists only in the preview
await t.eval(() => { S.sessions.push({ id: 's_preview_only', name: 'Logged in the preview', date: '2026-12-22', start: Date.parse('2026-12-22T18:00:00Z'), end: null, dur: null, ex: [{ exId: 'bench_bb', sets: [{ w: 70, r: 5, k: 'n' }] }], notes: '', rating: 0, improved: [] }); Store.commit(); Store.flush(); Router.go('data'); });
await t.wait(800);
await t.eval(() => { Act.run('pf:recopy', document.body); }); await t.wait(700);
console.log('  dialog:', (await t.dialogText()).replace(/\n+/g, ' | '));
await t.confirm(true); await t.wait(1000);
const after = await t.eval(() => ({ inLog: S.sessions.some(x => x.id === 's_preview_only'), onDisk: JSON.parse(localStorage.getItem('gymlog.next')).sessions.some(x => x.id === 's_preview_only'), safetyCopies: Store.getSnapshots().length, restoreOffered: !!document.querySelector('[data-act="pf:restoreSnap"]'), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }));
console.log('  after:', JSON.stringify(after));
ok(after.inLog || after.onDisk || after.safetyCopies > 0, 'the preview-only workout survives somewhere (log or safety copy) after "Copy again" when the safety copy cannot be saved', after);
await t.close();
done('qa-data-F1-recopy-nosafety');
