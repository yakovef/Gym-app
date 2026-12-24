// qa-st2-copies-05: two tabs of the same build each make a safety copy close together (import in one, reset in the
// other). Both read the shared key, both write it: can one tab's copy disappear? How wide is the window?
//   node tools/qa-st2-copies-05-twotabs.mjs [--live] [--big]      (--big: a 600-workout log)
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const live = process.argv.includes('--live');
const FILE = live ? LIVE : PREVIEW, OWN = live ? 'gymlog.v2' : 'gymlog.next', KEY = OWN + '.snapshots';
// same as bigLog() in qa-datafix-02-size-corrupt.mjs (that file runs its tests when imported)
function bigLog(n) { const demo = JSON.parse(seedOf('demo')['gymlog.v2']); const o = JSON.parse(JSON.stringify(demo)); const base = o.sessions.slice(); const out = [];
  for (let i = 0; out.length < n; i++) { const s = JSON.parse(JSON.stringify(base[i % base.length])); const lap = Math.floor(i / base.length); if (lap) { const d = new Date(s.date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - lap * 147); s.date = d.toISOString().slice(0, 10); s.id = s.id + '_L' + lap; s.start -= lap * 147 * 864e5; if (s.end) s.end -= lap * 147 * 864e5; } out.push(s); }
  o.sessions = out.sort((a, b) => a.date < b.date ? -1 : 1); return o; }
const seed = { 'gymlog.v2': process.argv.includes('--big') ? JSON.stringify(bigLog(600)) : seedOf('demo')['gymlog.v2'] };
const t = await boot({ seed, file: FILE, now: undefined, wait: 1500 });
const A = t.page, B = await t.ctx.newPage();
await B.goto(await urlFor(FILE)); await B.waitForTimeout(1500);
const pidOf = async (p) => { try { const s = await t.ctx.newCDPSession(p); const i = await s.send('SystemInfo.getProcessInfo').catch(() => null); return i ? JSON.stringify(i.processInfo.filter(x => x.type === 'renderer').map(x => x.id)) : '?'; } catch (e) { return '?'; } };
console.log('  renderer processes seen from tab A: ' + await pidOf(A) + ', from tab B: ' + await pidOf(B));

// 1. one after the other: the second tab sees the first tab's copy
await A.evaluate(() => { S.sessions[0].notes = 'tab A edit'; Store.commit(); Store.flush(); return Store.snapshot('before import'); });
const seq = await B.evaluate(() => { const n0 = Store.getSnapshots().length; S.sessions[1].notes = 'tab B edit'; const r = Store.snapshot('before reset'); return { n0, r, n1: Store.getSnapshots().length }; });
ok(seq.n0 === 1 && seq.r && seq.n1 === 2, 'one after the other: tab B sees tab A\'s copy and adds its own (2 copies)', seq);

// 2. how long until a write in tab A is visible in tab B?
let worst = 0; const lat = [];
for (let i = 0; i < 20; i++) {
  const val = 'probe' + i;
  const pB = B.evaluate((val) => new Promise((res) => { const t0 = performance.timeOrigin + performance.now(); const tick = () => { if (localStorage.getItem('qa.probe') === val) res(performance.timeOrigin + performance.now()); else if (performance.timeOrigin + performance.now() - t0 > 5000) res(-1); else setTimeout(tick, 0); }; tick(); }), val);
  await A.waitForTimeout(30);
  const wrote = await A.evaluate((val) => { localStorage.setItem('qa.probe', val); return performance.timeOrigin + performance.now(); }, val);
  const seen = await pB; if (seen > 0) { lat.push(Math.max(0, seen - wrote)); worst = Math.max(worst, seen - wrote); }
}
await A.evaluate(() => localStorage.removeItem('qa.probe'));
lat.sort((a, b) => a - b);
console.log('  a write in tab A becomes visible in tab B after: median ' + lat[Math.floor(lat.length / 2)].toFixed(1) + ' ms, worst ' + worst.toFixed(1) + ' ms (' + lat.length + ' probes; includes the 0-4 ms poll step)');
const cost = await A.evaluate(() => { const t0 = performance.now(); for (let i = 0; i < 5; i++) { S.sessions[2].notes = 'c' + i; Store.snapshot('timing'); } return (performance.now() - t0) / 5; });
console.log('  one Store.snapshot() (read, add, write) takes ' + cost.toFixed(1) + ' ms here with ' + (process.argv.includes('--big') ? 600 : 63) + ' workouts: both tabs must start theirs within about that time plus the delay above');

// 3. the race: both tabs make their copy "at the same moment", many times
let lost = 0, tries = 40; const detail = [];
for (let i = 0; i < tries; i++) {
  const before = await A.evaluate(() => Store.getSnapshots().length);
  const run = (p, tag) => p.evaluate(([tag, i]) => { S.sessions[5].notes = 'race ' + tag + i; return Store.snapshot('race ' + tag + i); }, [tag, i]);
  const [ra, rb] = await Promise.all([run(A, 'A'), run(B, 'B')]);
  await A.waitForTimeout(60);
  const reasons = await A.evaluate(() => Store.getSnapshots().map(c => c.reason));
  const hasA = reasons.includes('race A' + i), hasB = reasons.includes('race B' + i);
  if (!(hasA && hasB)) { lost++; detail.push('try ' + i + ': snapshot() said ' + ra + '/' + rb + ', kept A=' + hasA + ' B=' + hasB); }
}
console.log('  ' + tries + ' races started from the test at the same moment: ' + lost + ' lost a copy' + (detail.length ? ' (' + detail.slice(0, 3).join('; ') + ')' : ''));
ok(lost === 0, 'two tabs making a copy at the same moment: neither copy disappears (' + tries + ' tries)', detail.slice(0, 5));
// 4. how far apart may the two taps be? tab B starts d ms after tab A (both wait for the same clock)
const width = [];
for (const d of [0, 2, 5, 10, 20, 40, 80, 160]) {
  let gone = 0; const n = 8;
  for (let i = 0; i < n; i++) {
    const T = Date.now() + 250, tag = 'w' + d + '_' + i;
    // a timer, not a busy loop: a tab whose thread is blocked does not hear of the other tab's write until it is free again
    const run = (p, who, at) => p.evaluate(([who, at, tag]) => new Promise((res) => { S.sessions[6].notes = tag + who; setTimeout(() => res(Store.snapshot(tag + who)), Math.max(0, at - Date.now())); }), [who, at, tag]);
    await Promise.all([run(A, 'A', T), run(B, 'B', T + d)]);
    await A.waitForTimeout(80);
    const reasons = await A.evaluate(() => Store.getSnapshots().map(c => c.reason));
    if (!(reasons.includes(tag + 'A') && reasons.includes(tag + 'B'))) gone++;
  }
  width.push(d + ' ms: ' + gone + '/' + n);
}
console.log('  tab B starts d ms after tab A -> copies lost: ' + width.join(', '));
await t.close();
done('qa-st2-copies-05-twotabs' + (live ? ' (live)' : ''));
