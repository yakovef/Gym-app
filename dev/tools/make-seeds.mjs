// Generates tools/seeds/legacy.json — localStorage as the ORIGINAL Gym Log app would have left it
// (~14 weeks of a Mon/Tue/Thu/Fri split with realistic progression, some rest-day bonus logs,
// one variant choice, dark theme). Deterministic (seeded RNG) relative to "today".
import fs from 'fs';
let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const key = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const DAYS = {
  1: ['MONDAY', [['Free Bar Bench Press',60,4,6,8],['Rope Pushdown',35,3,10,15],['Incline DB Press',20,3,8,12],['DB Overhead Ext',16,3,10,15],['Machine Chest Press',45,3,8,12],['Cable Chest Fly',15,3,10,15]]],
  2: ['TUESDAY', [['Lat Pulldown',50,3,8,12],['Machine Bicep Curls',20,3,8,12],['Cable Row',45,3,8,12],['DB Hammer Curls',12,3,10,12],['Machine Row',45,3,8,12],['Face Pulls',30,3,12,15]]],
  4: ['THURSDAY', [['Squats',70,4,6,10],['Seated Leg Curl',35,3,10,15],['Leg Press',120,3,10,12],['Back Extensions',0,3,10,10],['Calf Raises',40,3,12,20],['Hanging Leg Raises',0,3,8,15]]],
  5: ['FRIDAY', [['DB Shoulder Press',20,3,6,10],['Machine Bicep Curls',20,3,8,12],['DB Lateral Raise',8,3,12,15],['Rope Pushdown',35,3,10,15],['Machine Rear Delt Fly',30,3,12,15],['DB Hammer Curls',12,2,10,12]]],
};
const today = new Date(); today.setHours(0,0,0,0);
const start = new Date(today); start.setDate(start.getDate() - 7*14);
const sessions = [], bonus = [];
const prog = {}; // name -> {w, r}
for (let d = new Date(start); d < today; d.setDate(d.getDate()+1)) {
  const dow = d.getDay();
  if (DAYS[dow] && rnd() < 0.86) {
    const [day, exs] = DAYS[dow];
    const t = new Date(d); t.setHours(17 + Math.floor(rnd()*3), Math.floor(rnd()*60));
    const exercises = exs.map(([name, w0, sets, lo, hi]) => {
      const p = prog[name] || (prog[name] = {w: w0, r: lo});
      const out = [];
      for (let i = 0; i < sets; i++) out.push({weight: p.w, reps: Math.max(1, p.r - (i >= 2 && rnd() < 0.4 ? 1 : 0))});
      // double progression
      if (p.r >= hi) { p.w = +(p.w + (p.w === 0 ? 0 : (p.w <= 10 ? 1 : 2.5))).toFixed(2); p.r = lo; if (p.w === 0) p.r = hi + 1; } else if (rnd() < 0.7) p.r += 1;
      return {name, sets: out};
    });
    sessions.push({id: t.toISOString(), date: key(d), day, improved: ['+1 rep','+weight','better form','shorter rest'][Math.floor(rnd()*4)], exercises, ...(rnd()<0.25 ? {notes: 'Felt strong today'} : {})});
  } else if ((dow === 0 || dow === 3) && rnd() < 0.4) {
    bonus.push({date: key(d), exercises: dow === 0 ? [{name:'Pull-ups', sets:[{weight:0,reps:8},{weight:0,reps:7},{weight:0,reps:6}]},{name:'Bodyweight Squats', sets:[{weight:0,reps:20},{weight:0,reps:20}]}] : [{name:'Push-ups', sets:[{weight:0,reps:25},{weight:0,reps:20}]},{name:'Plank', sets:[{weight:0,reps:60}]}]});
  }
}
// an old-name session (pre-rename) to exercise NAME_MIGRATION
const old = new Date(start); old.setDate(old.getDate() - 3);
sessions.unshift({id: new Date(old.getTime() + 18*3600e3).toISOString(), date: key(old), day: 'FRIDAY', improved: '+weight', exercises: [{name:'Shoulder Press', sets:[{weight:18,reps:8},{weight:18,reps:8}]},{name:'Lateral Raise', sets:[{weight:6,reps:15}]}]});
const legacy = {
  gymlog: JSON.stringify({sessions}),
  gymlog_bonus: JSON.stringify(bonus),
  gymlog_variants: JSON.stringify({'MONDAY|Machine Chest Fly': 'Cable Chest Fly'}),
  gymlog_theme: 'dark',
};
fs.mkdirSync(new URL('./seeds/', import.meta.url), {recursive: true});
fs.writeFileSync(new URL('./seeds/legacy.json', import.meta.url), JSON.stringify(legacy));
fs.writeFileSync(new URL('./seeds/fresh.json', import.meta.url), JSON.stringify({}));
console.log('legacy sessions:', sessions.length, 'bonus:', bonus.length);
