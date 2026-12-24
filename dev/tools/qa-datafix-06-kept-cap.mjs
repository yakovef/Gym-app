// qa-datafix 06. S.meta.previewKept is cut to 600 entries: what if more than 600 workouts differ and the owner says "Keep what is here"?
import { boot, ok, done, seedOf, LIVE } from './qa-data-lib.mjs';
const o = JSON.parse(seedOf('demo')['gymlog.v2']); const base = o.sessions.slice(); o.sessions = [];
for (let i = 0; i < 700; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); s.id = s.id + '_' + i; o.sessions.push(s); }
const pv = JSON.parse(JSON.stringify(o)); pv.sessions.forEach(s => { s.notes = (s.notes || '') + ' (edited in the preview)'; });
const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(o), 'gymlog.next': JSON.stringify(pv) }, file: LIVE });
const a = await t.eval(() => Store.previewInfo().changed);
// (since the re-audit fixes the decision is remembered beside the log, one fingerprint per item of the preview, with no cap)
const seen = () => { try { return Object.keys((JSON.parse(localStorage.getItem('gymlog.v2.pvseen') || '{}').sessions) || {}).length; } catch (e) { return -1; } };
const r = await t.eval((seenSrc) => { const seen = eval(seenSrc); const res = Store.adoptPreview({ takeChanged: false }); return { res, kept: seen(), still: Store.previewInfo().changed, inLog: 'previewKept' in S.meta }; }, '(' + seen.toString() + ')');
const r2 = await t.eval((seenSrc) => { const seen = eval(seenSrc); Store.adoptPreview({ takeChanged: false }); return { kept: seen(), still: Store.previewInfo().changed }; }, '(' + seen.toString() + ')');
console.log('     changed before: ' + a + '; after "Keep what is here": ' + JSON.stringify(r) + '; after a second time: ' + JSON.stringify(r2));
ok(r.kept === 700 && !r.inLog, 'all 700 decisions are remembered, beside the log and not in it', r);
ok(r.still === 0, 'after "Keep what is here" for 700 differing workouts the question does not come back', r.still);
ok(r2.still === 0 && r2.kept === 700, 'asking again changes nothing', r2);
await t.close();
done('qa-datafix-06-kept-cap');
