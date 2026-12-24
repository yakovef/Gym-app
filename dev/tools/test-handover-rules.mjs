// The hand-over from the preview to the app: on which side was something edited?
// The preview records, item by item, the content both logs last had in common (gymlog.next.base). With it the app
// does not ask about an edit that was made on ITS side, and still asks about what was edited in the preview.
//  H1 the record is made at the first copy, holds every workout, routine, body entry and goal, and touches no key of the app
//  H2 edits made in the app after the copy (routine, old workout, body weight, goal) are NOT "changes in the preview"
//  H3 edits made in the preview are asked about, exactly those; edited on both sides: asked
//  H4 preview data of an earlier build (no record): everything that differs is asked about, as before; opening the
//     new preview once records what is the same by then, and never what differs
//  H5 "Copy my log again" brings the record up to date; the app never writes it; it goes with "Delete the preview's data"
//   node tools/test-handover-rules.mjs
import { boot, ok, done, seedOf, PREVIEW, LIVE, diffKeys } from './qa-data-lib.mjs';

const seed = seedOf('demo');
const demo = JSON.parse(seed['gymlog.v2']);
const dump = async (t) => { const d = await t.dump(); delete d.__seeded; return d; };
const info = (t) => t.eval(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, diff: i.diff }; });
const strip = (t) => t.eval(() => { Router.tab('home'); const b = document.querySelector('.hm-banner'); return b && b.querySelector('[data-act="hm:adopt"]') ? b.innerText.replace(/\s+/g, ' ').trim() : null; });
// edits as today's app would store them: straight into the log text
const edit = (store, key, fn) => { const o = JSON.parse(store[key]); fn(o); return { ...store, [key]: JSON.stringify(o) }; };
const liveEdits = (o) => {
  o.templates[0].name = 'Renamed in the app';
  o.sessions[3].notes = 'note written in the app';
  if (o.body.length) o.body[0].w = (o.body[0].w || 80) + 1.5;
  if (o.goals.length) o.goals[0].target = (o.goals[0].target || 100) + 5;
};

console.log('H1. the first copy records what both logs have in common');
let afterCopy = null;
{
  const t = await boot({ seed, file: PREVIEW });
  await t.wait(1500);
  const d = await dump(t);
  const base = JSON.parse(d['gymlog.next.base'] || 'null');
  ok(!!base && Object.keys(base.sessions || {}).length === demo.sessions.length && Object.keys(base.templates || {}).length === demo.templates.length
    && Object.keys(base.body || {}).length === demo.body.length && Object.keys(base.goals || {}).length === demo.goals.length,
    'gymlog.next.base holds a fingerprint for every workout, routine, body entry and goal', base && Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Object.keys(v).length])));
  ok(d['gymlog.v2'] === seed['gymlog.v2'] && diffKeys(seed, d, (k) => !k.startsWith('gymlog.next')).length === 0, 'no key of the app was written', diffKeys(seed, d, (k) => !k.startsWith('gymlog.next')));
  ok((d['gymlog.next.base'] || '').length < 40 * (demo.sessions.length + demo.templates.length + demo.body.length + demo.goals.length) + 200, 'it is small', (d['gymlog.next.base'] || '').length);
  console.log('     demo log: ' + demo.sessions.length + ' workouts, ' + demo.templates.length + ' routines, ' + demo.body.length + ' body entries, ' + demo.goals.length + ' goals; record: ' + (d['gymlog.next.base'] || '').length + ' characters');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  afterCopy = d;
  await t.close();
}

console.log('H2. the owner only looked at the preview, and went on editing in the app: nothing to ask at the switch');
{
  const store = edit(afterCopy, 'gymlog.v2', liveEdits);
  const t = await boot({ seed: store, file: LIVE });
  const i = await info(t);
  ok(i && i.changed === 0 && i.extra === 0 && i.more === 0, 'a renamed routine, a note on an old workout, a corrected body weight and a changed goal in the app are not "changes in the preview"', i);
  ok(await strip(t) === null, 'the Forest shows no strip about the preview', await strip(t));
  ok(await t.eval(() => S.templates[0].name) === 'Renamed in the app', 'and the app keeps its own versions');
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}

console.log('H3. edits made in the preview are asked about, exactly those');
{
  let store = edit(afterCopy, 'gymlog.v2', liveEdits);
  store = edit(store, 'gymlog.next', (o) => { o.templates[1].name = 'Renamed in the preview'; o.sessions[5].notes = 'note written in the preview'; });
  const t = await boot({ seed: store, file: LIVE });
  const i = await info(t);
  ok(i && i.changed === 2 && i.diff.templates.join() === demo.templates[1].id && i.diff.sessions.join() === demo.sessions[5].id, 'only the routine and the workout that were edited in the preview are in the question', i && i.diff);
  const s = await strip(t);
  console.log('     strip: ' + s);
  ok(!!s && /2 changes in the preview/.test(s), 'the Forest says "2 changes in the preview"', s);
  const r = await t.eval(() => Store.adoptPreview({ takeChanged: true }));
  const st = await t.eval(() => ({ t0: S.templates[0].name, t1: S.templates[1].name, n3: S.sessions[3].notes, n5: S.sessions[5].notes }));
  ok(r && r.taken === 2 && st.t1 === 'Renamed in the preview' && st.n5 === 'note written in the preview' && st.t0 === 'Renamed in the app' && st.n3 === 'note written in the app',
    '"Use the preview\'s version" takes those two and leaves what was edited in the app as it is here', { r, st });
  ok((await info(t)).changed === 0, 'nothing is left to ask');
  await t.close();
}
{ // the same routine edited on both sides
  let store = edit(afterCopy, 'gymlog.v2', (o) => { o.templates[0].name = 'Renamed in the app'; });
  store = edit(store, 'gymlog.next', (o) => { o.templates[0].name = 'Renamed in the preview'; });
  const t = await boot({ seed: store, file: LIVE });
  const i = await info(t);
  ok(i && i.changed === 1 && i.diff.templates.join() === demo.templates[0].id, 'a routine edited on both sides is asked about', i && i.diff);
  await t.close();
}

console.log('H4. preview data of an earlier build (no record of what was in common)');
{
  const old = { ...afterCopy }; delete old['gymlog.next.base'];
  const edited = edit(old, 'gymlog.v2', liveEdits);
  let t = await boot({ seed: edited, file: LIVE });
  const i = await info(t);
  const n = 2 + (demo.body.length ? 1 : 0) + (demo.goals.length ? 1 : 0);
  ok(i && i.changed === n, 'without the record everything that differs is asked about (' + n + '), as before: it cannot be known where it was edited', i);
  await t.close();
  // the new preview is opened once: what is the same by then is recorded, what differs is not
  t = await boot({ seed: edited, file: PREVIEW });
  await t.wait(1600);
  const d = await dump(t);
  const base = JSON.parse(d['gymlog.next.base'] || 'null');
  ok(!!base && Object.keys(base.sessions).length === demo.sessions.length - 1 && Object.keys(base.templates).length === demo.templates.length - 1
    && base.templates[demo.templates[0].id] === undefined && base.sessions[demo.sessions[3].id] === undefined,
    'opening the preview records every item that is the same in both logs, and not the routine and the workout that differ', base && Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Object.keys(v).length])));
  ok(d['gymlog.v2'] === edited['gymlog.v2'], 'the app\'s log is untouched by that');
  await t.close();
  // later the app edits another routine: that one is not asked about (the record knows it), the earlier ones still are
  const later = edit(d, 'gymlog.v2', (o) => { o.templates[2].name = 'Another one renamed in the app'; });
  t = await boot({ seed: later, file: LIVE });
  const j = await info(t);
  ok(j && j.changed === n && !j.diff.templates.includes(demo.templates[2].id), 'an edit made in the app after that is not asked about; the earlier differences still are', j && j.diff);
  await t.close();
}

console.log('H5. "Copy my log again", who writes the record, and deleting it');
{
  // the preview holds an old copy; the app has moved on; the owner copies again in the preview
  const moved = edit(afterCopy, 'gymlog.v2', liveEdits);
  let t = await boot({ seed: moved, file: PREVIEW });
  await t.wait(1500);
  const before = await dump(t);
  const b0 = JSON.parse(before['gymlog.next.base']);
  ok(await t.eval(() => Store.recopyLive()) === true, 'Copy my log again works');
  const after = await dump(t);
  const b1 = JSON.parse(after['gymlog.next.base']);
  ok(b1.templates[demo.templates[0].id] !== b0.templates[demo.templates[0].id] && b1.sessions[demo.sessions[3].id] !== b0.sessions[demo.sessions[3].id], 'the record now holds the app\'s present versions of what had been edited there');
  ok(after['gymlog.v2'] === moved['gymlog.v2'], 'the app\'s log is untouched');
  await t.close();
  // the app: nothing to ask, it writes no record, and deleting the preview's data removes it
  t = await boot({ seed: after, file: LIVE });
  const i = await info(t);
  ok(i && i.changed === 0 && i.extra === 0, 'after copying again nothing differs', i);
  await t.eval(() => { Store.commit(); Store.flush(true); }); await t.wait(300);
  ok((await dump(t))['gymlog.next.base'] === after['gymlog.next.base'], 'the app does not write the record');
  await t.eval(() => Store.dropPreview());
  ok(Object.keys(await dump(t)).filter(k => k.startsWith('gymlog.next')).length === 0, 'deleting the preview\'s data removes the record too', Object.keys(await dump(t)).filter(k => k.startsWith('gymlog.next')));
  ok(t.errors.length === 0, 'no errors', t.errors.slice(0, 3));
  await t.close();
}
done('test-handover-rules');
