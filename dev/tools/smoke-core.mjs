import { open } from './harness.mjs';
const t = await open({ seed: 'legacy' });
const r = await t.eval(() => {
  const st = Calc.streak();
  const up = Plan.upNext();
  return {
    sessions: S.sessions.length, bonus: S.sessions.filter(s=>s.bonus).length,
    templates: S.templates.map(x=>x.id+':'+x.name+':'+x.ex.map(e=>e.exId).join(',')),
    plan: S.plan, custom: Object.keys(S.customEx),
    migrated: S.meta.migrated, units: S.settings.units, ws: S.settings.weekStart,
    prs: Calc.prMap().feed.length, streak: st, upNext: up.tpl && up.tpl.name, reason: up.reason,
    benchRec: (()=>{const r=Calc.records('bench_bb'); return {e1rm:r.e1rm&&r.e1rm.v, w:r.weight&&r.weight.v, sessions:r.sessions};})(),
    suggest: Calc.suggest('bench_bb', 6, 8), last: Calc.last('bench_bb') && Calc.last('bench_bb').date,
    totals: Calc.totals(), weeks: Calc.weekSeries(4).map(w=>w.count),
    plankType: Ex.type('plank'), plankSets: S.sessions.filter(s=>s.bonus).flatMap(s=>s.ex).filter(e=>e.exId==='plank').map(e=>e.sets)[0],
    oldNameSession: S.sessions.find(s=>s.ex.some(e=>e.exId==='ohp_db'))?.ex.map(e=>e.exId),
    v2saved: !!localStorage.getItem('gymlog.v2'), legacyKept: !!localStorage.getItem('gymlog'),
  };
});
console.log(JSON.stringify(r, null, 1));
await t.shot('smoke-core');
console.log('ERRORS:', t.errors);
await t.close();
