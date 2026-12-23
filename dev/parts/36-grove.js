/* =====================================================================
   GROVE — the owner's training read as a forest. Pure reads of S (no state of its own):
     • the oak: one tree that grows with every workout ever finished (the level, seed → ancient oak)
     • one tree per training week: its growth stage is that week's workouts against the weekly target
     • blossoms: personal records set in that week
     • animals: the few badges, shown as wildlife that comes to live in the forest
   Nothing ever shrinks or dies: a week without training simply has no tree.
   ===================================================================== */
const Grove = (() => {
  'use strict';
  /* points: a workout that counts toward the weekly target = 1, a light rest-day session = 0.5 */
  const LEVELS = [
    {n:0, name:'Seed', at:0}, {n:1, name:'Sprout', at:1}, {n:2, name:'Seedling', at:4}, {n:3, name:'Sapling', at:10}, {n:4, name:'Young oak', at:25},
    {n:5, name:'Oak', at:50}, {n:6, name:'Tall oak', at:90}, {n:7, name:'Great oak', at:150}, {n:8, name:'Old oak', at:250}, {n:9, name:'Ancient oak', at:400},
  ];
  /* badge = id in S.achievements (ids of the old achievement list are reused so nothing already earned is lost) */
  const ANIMALS = [
    {id:'robin', badge:'first_workout', name:'Robin', title:'First visitor', desc:'Finish your first workout'},
    {id:'squirrel', badge:'workouts_10', name:'Squirrel', title:'Stocking up', desc:'Finish 10 workouts'},
    {id:'hare', badge:'perfect_week', name:'Hare', title:'Full week', desc:'Hit your weekly target'},
    {id:'woodpecker', badge:'streak_4', name:'Woodpecker', title:'Steady rhythm', desc:'Hit your weekly target 4 weeks in a row'},
    {id:'fox', badge:'prs_25', name:'Fox', title:'Sharp', desc:'Set 25 personal records'},
    {id:'hedgehog', badge:'home_5', name:'Hedgehog', title:'Made it work', desc:'Finish 5 home or rest-day sessions'},
    {id:'deer', badge:'workouts_50', name:'Deer', title:'At home here', desc:'Finish 50 workouts'},
    {id:'owl', badge:'workouts_100', name:'Owl', title:'Old hand', desc:'Finish 100 workouts'},
    {id:'badger', badge:'streak_12', name:'Badger', title:'Dug in', desc:'Hit your weekly target 12 weeks in a row'},
    {id:'eagle', badge:'workouts_250', name:'Eagle', title:'High ground', desc:'Finish 250 workouts'},
  ];
  const STAGE_NAMES = ['No tree', 'Sprout', 'Sapling', 'Young tree', 'Full tree'];

  let memo = {rev: -1, day: ''};
  function data(){
    const today = D.today();
    if(memo.rev === Store.rev && memo.day === today && memo.target === S.profile.weeklyTarget && memo.ws === S.settings.weekStart && memo.bc === S.settings.bonusCounts) return memo;
    const ss = Calc.sessions();
    let prBy = {};
    try{ prBy = Calc.prMap().bySession || {}; }catch(e){ prBy = {}; }
    const byWeek = {};
    let points = 0;
    for(const s of ss){
      const counted = !!Calc.counts(s);
      points += counted ? 1 : 0.5;
      const wk = D.weekStart(s.date);
      const w = byWeek[wk] || (byWeek[wk] = {count:0, light:0, prs:0, ids:[]});
      if(counted) w.count++; else w.light++;
      w.prs += (prBy[s.id] || []).length;
      w.ids.push(s.id);
    }
    memo = {rev: Store.rev, day: today, target: S.profile.weeklyTarget, ws: S.settings.weekStart, bc: S.settings.bonusCounts,
            points, byWeek, first: ss.length ? D.weekStart(ss[0].date) : null, total: ss.length};
    return memo;
  }
  /* 0 no tree · 1 sprout · 2 sapling · 3 young tree · 4 full tree (target reached) */
  function stageFor(count, target, light){
    const t = Math.max(1, target || 1);
    if(count >= t) return 4;
    if(count <= 0) return light > 0 ? 1 : 0;
    return clamp(Math.round(count / t * 4), 1, 3);
  }
  function levelAt(points){
    let cur = LEVELS[0];
    for(const l of LEVELS) if(points >= l.at) cur = l;
    const next = LEVELS[cur.n + 1] || null;
    return { n: cur.n, name: cur.name, at: cur.at, points, next: next ? {n: next.n, name: next.name, at: next.at} : null,
             toNext: next ? Math.max(0, Math.ceil(next.at - points)) : 0,
             progress: next ? clamp((points - cur.at) / (next.at - cur.at), 0, 1) : 1 };
  }
  function weekRow(key, w, cur){
    const target = S.profile.weeklyTarget;
    const count = w ? w.count : 0, light = w ? w.light : 0;
    const stage = stageFor(count, target, light);
    return { key, stage, full: stage === 4, bloom: w ? Math.min(w.prs, 12) : 0, current: key === cur, count, light, target };   /* bloom = records that week */
  }
  return {
    LEVELS, ANIMALS, STAGE_NAMES, stageFor,
    /* {n 0..9, name, points, at, next:{n,name,at}|null, toNext, progress 0..1, workouts} */
    level(){ const d = data(); return Object.assign(levelAt(d.points), {workouts: d.total}); },
    /* one entry per calendar week from the first workout to this week, oldest first (at most `max`, default 104):
       {key (week start), stage 0..4, full, bloom (records that week), current, count, light, target} */
    weeks(max){
      const d = data(), cur = D.weekStart(D.today());
      if(!d.first) return [];
      const n = Math.min(max || 104, Math.round(D.diff(cur, d.first) / 7) + 1);
      const out = [];
      for(let i = n - 1; i >= 0; i--){ const key = D.add(cur, -7 * i); out.push(weekRow(key, d.byWeek[key], cur)); }
      return out;
    },
    /* everything about one week, for the sheet that opens when its tree is tapped */
    week(key){
      const d = data(), k = D.weekStart(key), w = d.byWeek[k];
      const row = weekRow(k, w, D.weekStart(D.today()));
      const sessions = (w ? w.ids : []).map(id => Calc.getSession(id)).filter(Boolean).sort((a, b) => (b.start || 0) - (a.start || 0));
      return Object.assign(row, { end: D.add(k, 6), sessions, prs: w ? w.prs : 0, vol: sum(sessions, s => Calc.sstats(s).vol), stageName: STAGE_NAMES[row.stage] });
    },
    /* the ten badges with their state: [{id, badge, name, title, desc, unlocked: ts|null}] */
    animals(){ return ANIMALS.map(a => Object.assign({}, a, {unlocked: (S.achievements && S.achievements[a.badge]) || null})); },
    wildlife(){ return ANIMALS.filter(a => S.achievements && S.achievements[a.badge]).map(a => a.id); },
    /* the small picture of an animal, for badges and lists: drawn by the scene engine, a paw when it cannot.
       Coloured by currentColor; returns an inline <svg> of `size` px */
    icon(id, size){
      const px = size || 24;
      try{ if(typeof Forest !== 'undefined' && Forest.animal){ const svg = Forest.animal(id, px); if(svg) return svg; } }catch(e){}
      return ic('paw', px);
    },
    seed(){ return Number(S.meta.forestSeed) || 1; },
    /* What one finished workout changed, for the summary screen:
       {weekKey, fromStage, toStage, grew, full, levelBefore, levelAfter, levelUp} */
    growth(sessionId){
      const s = Calc.getSession(sessionId);
      if(!s) return null;
      const d = data(), k = D.weekStart(s.date), w = d.byWeek[k] || {count:0, light:0}, counted = !!Calc.counts(s), target = S.profile.weeklyTarget;
      const toStage = stageFor(w.count, target, w.light);
      const fromStage = stageFor(w.count - (counted ? 1 : 0), target, w.light - (counted ? 0 : 1));
      const after = levelAt(d.points), before = levelAt(d.points - (counted ? 1 : 0.5));
      return { weekKey: k, fromStage, toStage, grew: toStage > fromStage, full: toStage === 4, levelBefore: before, levelAfter: after, levelUp: after.n > before.n };
    },
    /* options for Forest.mount / controller.update from the current data and sky */
    opts(extra){
      const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
      return Object.assign({
        seed: this.seed(), level: this.level().n,
        /* blossoms in the picture: one cluster for a record, two from 4 records, three from 8. Only the last six
           weeks show them in full; older trees keep a single cluster, so the grove stays calm as it grows */
        weeks: this.weeks(60).map((w, i, all) => ({key: w.key, stage: w.stage, full: w.full, current: w.current,
          bloom: Math.min(w.bloom >= 8 ? 3 : w.bloom >= 4 ? 2 : w.bloom >= 1 ? 1 : 0, i >= all.length - 6 ? 3 : 1)})),
        totalWeeks: Object.keys(data().byWeek).length,          /* every week ever trained: older ones thicken the forest edge */
        wildlife: this.wildlife(), season: S.settings.accent || 'evergreen', sky: Theme.sky(), motion: reduce ? 'reduced' : 'full',
      }, extra || {});
    },
  };
})();
