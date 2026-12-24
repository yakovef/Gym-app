// qa-datafix 06. S.meta.previewKept is cut to 600 entries: what if more than 600 workouts differ and the owner says "Keep what is here"?
import { boot, ok, done, seedOf, LIVE } from './qa-data-lib.mjs';
const o = JSON.parse(seedOf('demo')['gymlog.v2']); const base = o.sessions.slice(); o.sessions = [];
for (let i = 0; i < 700; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); s.id = s.id + '_' + i; o.sessions.push(s); }
const pv = JSON.parse(JSON.stringify(o)); pv.sessions.forEach(s => { s.notes = (s.notes || '') + ' (edited in the preview)'; });
const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(o), 'gymlog.next': JSON.stringify(pv) }, file: LIVE });
const a = await t.eval(() => Store.previewInfo().changed);
const r = await t.eval(() => { const res = Store.adoptPreview({ takeChanged: false }); return { res, kept: S.meta.previewKept.length, still: Store.previewInfo().changed }; });
const r2 = await t.eval(() => { Store.adoptPreview({ takeChanged: false }); return { kept: S.meta.previewKept.length, still: Store.previewInfo().changed }; });
console.log('     changed before: ' + a + '; after "Keep what is here": ' + JSON.stringify(r) + '; after a second time: ' + JSON.stringify(r2));
ok(r.kept <= 600, 'the remembered list does not grow past 600', r.kept);
ok(r.still === 0, 'after "Keep what is here" for 700 differing workouts the question does not come back', r.still);
await t.close();
done('qa-datafix-06-kept-cap');
