// Builds tools/seeds/demo.json: a rich v2 state (migrated legacy history + durations, RPE-free,
// bodyweight log, measurements, a lift goal, pinned lifts, named profile) — the default test seed.
import { open } from './harness.mjs';
import fs from 'fs';
const t = await open({ seed: 'legacy' });
const dump = await t.eval(() => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  S.profile.name = 'Alex'; S.profile.weeklyTarget = 4; S.profile.onboarded = true;
  S.sessions.forEach(s => { if(!s.bonus){ s.dur = Math.round((48 + rnd() * 25) * 60); s.end = s.start + s.dur * 1000; s.rating = 3 + Math.floor(rnd() * 3); } else { s.dur = 900; s.end = s.start + 900e3; } });
  const today = D.today();
  for(let i = 98; i >= 0; i -= 3 + Math.floor(rnd() * 2)){
    const date = D.add(today, -i);
    const w = 84 - (98 - i) * 0.035 + (rnd() - 0.5) * 0.8;
    const e = {date, w: Math.round(w * 10) / 10};
    if(i % 21 === 0) e.m = {waist: 88 - (98 - i) * 0.02, chest: 104, arms: 37 + (98 - i) * 0.005, thighs: 58};
    if(i % 14 === 0) e.bf = Math.round((18 - (98 - i) * 0.02) * 10) / 10;
    S.body.push(e);
  }
  S.goals.push({id: uid('g_'), type:'lift', exId:'bench_bb', target: 80, reps: 1, created: Date.now() - 30 * 864e5});
  S.goals.push({id: uid('g_'), type:'bw', target: 80, created: Date.now() - 30 * 864e5});
  S.pinned = ['bench_bb', 'squat_bb', 'lat_pulldown', 'ohp_db'];
  S.meta.lastBackup = Date.now() - 20 * 864e5;
  Store.commit(); Store.flush();
  const out = {}; for(let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if(k.startsWith('gymlog.v2')) out[k] = localStorage.getItem(k); }
  return out;
});
fs.writeFileSync(new URL('./seeds/demo.json', import.meta.url), JSON.stringify(dump));
console.log('demo keys', Object.keys(dump), 'errors', t.errors);
await t.close();
