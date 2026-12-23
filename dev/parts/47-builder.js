/* =====================================================================
   BUILDER — puts a workout together for a place, a time and a focus.
   Owner of the Builder interface (see CONTRACT.md):
     Builder.open(preset?)      the builder sheet: one screen of inputs, then a preview
     Builder.build(opts)        pure → one workout | null
     Builder.homeVersion(tplId) pure → a saved routine rebuilt for the home kit | null
     Builder.week(opts)         pure → the sessions of a short week (opts.days = 1..4)
   Logbook voice only: plain and exact.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     1. What the builder knows about exercises
     ------------------------------------------------------------------ */
  const MINUTES = [20, 30, 45, 60];
  /* how many exercises fit a session: [fewest, most] */
  const COUNTS = {20: [3, 4], 30: [4, 5], 45: [5, 6], 60: [6, 7]};
  /* the count to aim for: short sessions keep few lines with full sets, longer ones keep more lines and trim sets first */
  const KEEP = {20: 3, 30: 4, 45: 6, 60: 7};
  /* movement groups that are compound lifts (they go first) */
  const COMPOUND = new Set(['press_h', 'press_incline', 'press_decline', 'press_v', 'press_close', 'dip', 'pull_v', 'row', 'squat', 'leg_press', 'lunge', 'hinge', 'hip_thrust', 'fullbody']);
  /* a heavy compound = one of these movements on a bar (5–8 reps, longer rest, a warm-up) */
  const HEAVY_G = new Set(['press_h', 'press_incline', 'press_decline', 'press_v', 'squat']);
  const HEAVY_EQ = new Set(['barbell', 'smith', 'trapbar']);
  /* small movements: 12–20 reps, short rest */
  const HIGH_G = new Set(['lateral', 'front_raise', 'rear_delt', 'calf', 'core', 'core_rot', 'wrist', 'kickback', 'glute_iso', 'back_ext', 'grip', 'carry']);
  /* never more than two exercises for one of these in a session */
  const SMALL_M = new Set(['biceps', 'triceps', 'calves', 'abs', 'forearms', 'traps', 'lowerback']);
  /* bodyweight moves that are hard for most people: fewer reps */
  const HARD_BW = new Set(['pullup', 'chinup', 'dip', 'nordic_curl']);
  const MID_BW = new Set(['pike_pushup', 'pushup_decline', 'diamond_pushup', 'hanging_leg_raise', 'row_inverted', 'row_towel', 'glute_bridge_single', 'leg_curl_slider', 'dip_bench']);
  /* the lifts a coach reaches for first */
  const STAPLE = new Set(['bench_bb', 'incline_db', 'incline_bb', 'chest_press_machine', 'fly_cable', 'fly_machine', 'ohp_db', 'ohp_bb', 'lateral_db', 'lateral_cable',
    'face_pull', 'rear_delt_machine', 'rear_delt_db', 'pullup', 'chinup', 'lat_pulldown', 'row_bb', 'row_cable', 'row_db', 'row_chest_supported', 'squat_bb', 'leg_press',
    'hack_squat', 'rdl_bb', 'rdl_db', 'leg_curl_seated', 'leg_curl_lying', 'leg_ext', 'hip_thrust_bb', 'hip_thrust_db', 'bulgarian_db', 'lunge_db', 'reverse_lunge_db',
    'goblet_squat_db', 'calf_raise_machine', 'calf_seated', 'calf_db', 'curl_db', 'curl_ez', 'curl_bb', 'hammer_db', 'preacher_ez', 'pushdown_rope', 'oh_ext_db',
    'oh_ext_cable', 'skull_ez', 'skull_db', 'cable_crunch', 'hanging_leg_raise', 'plank', 'leg_raise_lying', 'shrug_db', 'back_ext', 'pushup', 'pushup_decline',
    'pike_pushup', 'floor_press_db', 'fly_db', 'leg_curl_slider', 'glute_bridge_single', 'rdl_single', 'dip']);
  /* easier versions of another exercise: for beginners, and for an owner who already logs them */
  const REGRESS = new Set(['pushup_knee', 'pushup_incline', 'pullup_assisted', 'pullup_band', 'dip_assisted', 'hanging_knee_raise']);
  /* unloaded versions: the right choice only when nothing loaded of that movement can be done at the place */
  const UNLOADED = new Set(['squat_bw', 'lunge_bw', 'split_squat_bw', 'glute_bridge', 'calf_bw']);
  const MILD = new Set(['wall_sit', 'superman', 'dead_bug', 'band_walk', 'crunch']);
  /* movement families: a stand-in for a missing exercise stays inside its family */
  const FAMILY = {};
  [['push', 'press_h press_incline press_decline press_v press_close dip fly pushdown oh_ext skullcrusher kickback lateral front_raise'],
   ['pull', 'pull_v row curl preacher hammer rear_delt shrug upright_row wrist grip pullover back_ext'],
   ['legs', 'squat leg_press lunge hinge hip_thrust leg_curl leg_ext glute_iso calf plyo wall_sit'],
   ['core', 'core core_rot carry']].forEach(([f, gs]) => gs.split(' ').forEach(g => { FAMILY[g] = f; }));
  const family = (e) => FAMILY[e.g] || 'other';
  const EQ_SCORE = {
    gym:  {barbell: 2, dumbbell: 2, machine: 2, cable: 2, ezbar: 2, smith: 1.2, trapbar: 1, kettlebell: 0.5, bodyweight: 0.8, band: 0, other: 0.5},
    home: {dumbbell: 2, kettlebell: 2, bodyweight: 1.6, band: 1, other: 0.5},
  };

  /* A slot = one line of a session: the movement groups that may fill it (best first) and the muscles it is for. */
  const T = (g, m) => ({g, m});
  const TRI = ['pushdown', 'oh_ext', 'skullcrusher', 'press_close', 'kickback'];
  const FOCUS = {
    push: {name: 'Push', slots: [
      T(['press_h', 'press_incline'], ['chest']), T(['press_v'], ['shoulders']), T(TRI, ['triceps']),
      T(['press_incline', 'fly', 'press_h', 'dip'], ['chest']), T(['lateral'], ['shoulders']), T(['fly', 'press_incline', 'dip', 'press_h', 'pullover'], ['chest']),
      T(['oh_ext', 'skullcrusher', 'pushdown', 'kickback', 'press_close', 'dip'], ['triceps']), T(['front_raise', 'press_v'], ['shoulders']), T(['core', 'core_rot'], ['abs'])]},
    pull: {name: 'Pull', slots: [
      T(['pull_v'], ['back']), T(['row'], ['back']), T(['curl', 'preacher'], ['biceps']), T(['rear_delt'], ['shoulders']), T(['row', 'pull_v'], ['back']),
      T(['hammer', 'preacher', 'curl'], ['biceps']), T(['shrug', 'pullover', 'back_ext'], ['traps', 'back', 'lowerback']), T(['core', 'core_rot'], ['abs']), T(['grip', 'carry'], ['forearms', 'abs'])]},
    legs: {name: 'Legs', slots: [
      T(['squat', 'leg_press'], ['quads']), T(['hinge'], ['hamstrings', 'glutes']), T(['lunge', 'leg_press', 'squat'], ['quads']), T(['leg_curl'], ['hamstrings']),
      T(['calf'], ['calves']), T(['leg_ext', 'hip_thrust', 'glute_iso'], ['quads', 'glutes']), T(['core', 'core_rot'], ['abs']), T(['hip_thrust', 'back_ext', 'glute_iso'], ['glutes', 'lowerback']),
      T(['core_rot', 'core'], ['abs'])]},
    upper: {name: 'Upper body', slots: [
      T(['press_h', 'press_incline'], ['chest']), T(['row'], ['back']), T(['press_v'], ['shoulders']), T(['pull_v'], ['back']), T(['curl', 'hammer', 'preacher'], ['biceps']),
      T(TRI, ['triceps']), T(['lateral', 'rear_delt'], ['shoulders']), T(['fly', 'press_incline'], ['chest']), T(['rear_delt'], ['shoulders'])]},
    lower: {name: 'Lower body', slots: [
      T(['squat', 'leg_press'], ['quads']), T(['hinge'], ['hamstrings', 'glutes']), T(['lunge', 'leg_press', 'squat'], ['quads']), T(['leg_curl'], ['hamstrings']),
      T(['calf'], ['calves']), T(['core', 'core_rot'], ['abs']), T(['hip_thrust', 'leg_ext', 'glute_iso'], ['glutes', 'quads']), T(['back_ext'], ['lowerback']), T(['core_rot', 'core'], ['abs'])]},
    full: {name: 'Full body', slots: [
      T(['squat', 'leg_press', 'lunge'], ['quads']), T(['press_h', 'press_incline'], ['chest']), T(['row', 'pull_v'], ['back']), T(['hinge', 'hip_thrust'], ['hamstrings', 'glutes']),
      T(['press_v'], ['shoulders']), T(['pull_v', 'row'], ['back']), T(['core', 'core_rot'], ['abs']), T(['curl', 'hammer'], ['biceps']), T(['lunge', 'leg_curl'], ['quads', 'hamstrings'])]},
  };
  /* "pick muscles": what each muscle gets, most useful first */
  const BY_MUSCLE = {
    chest: [['press_h'], ['press_incline', 'fly'], ['fly', 'dip', 'pullover'], ['press_h', 'press_incline', 'dip']],
    back: [['pull_v'], ['row'], ['row', 'pull_v'], ['pullover', 'pull_v', 'row', 'hinge']],
    shoulders: [['press_v'], ['lateral'], ['rear_delt'], ['front_raise', 'upright_row', 'press_v']],
    quads: [['squat', 'leg_press'], ['lunge', 'leg_press'], ['leg_ext', 'lunge', 'squat']],
    hamstrings: [['hinge'], ['leg_curl'], ['hinge', 'leg_curl']],
    glutes: [['hip_thrust'], ['hinge', 'glute_iso'], ['glute_iso', 'hip_thrust']],
    biceps: [['curl', 'preacher'], ['hammer', 'preacher', 'curl']],
    triceps: [TRI.concat('dip'), ['oh_ext', 'skullcrusher', 'kickback', 'pushdown', 'press_close', 'dip']],
    calves: [['calf'], ['calf']],
    abs: [['core'], ['core_rot', 'core']],
    traps: [['shrug'], ['shrug']],
    forearms: [['wrist', 'hammer', 'grip', 'carry'], ['wrist', 'carry', 'grip']],
    lowerback: [['back_ext'], ['back_ext']],
  };
  const MUSCLE_ORDER = ['chest', 'back', 'quads', 'hamstrings', 'glutes', 'shoulders', 'lowerback', 'traps', 'biceps', 'triceps', 'calves', 'abs', 'forearms'];
  /* a short week: N sessions that together cover everything */
  const SPLITS = {1: ['full'], 2: ['upper', 'lower'], 3: ['push', 'pull', 'legs'], 4: ['upper', 'lower', 'upper', 'lower']};

  /* ------------------------------------------------------------------
     2. Small helpers
     ------------------------------------------------------------------ */
  const hash = (str) => { let h = 2166136261; for(let i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return (h >>> 0); };
  const rnd = (seed, id) => hash(seed + '|' + id) / 4294967296;                       /* 0..1, the same for the same seed and exercise */
  const restBase = () => { const r = S.settings && isNum(S.settings.restSec) ? S.settings.restSec : 90; return clamp(r || 90, 45, 180); };
  const nearMinutes = (m) => { const n = Number(m); if(!isNum(n) || n <= 0) return 45; return MINUTES.reduce((a, b) => Math.abs(b - n) < Math.abs(a - n) ? b : a, 45); };
  const placeOf = (p) => p === 'home' ? 'home' : 'gym';
  const lastTop = (exId) => { const l = Calc.last(exId); if(!l) return null; const t = Ex.type(exId); return Calc.best(l.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t)), t); };

  let poolKey = '', pools = {}, unloadedHere = {};
  /* everything that can be done at the place (no cardio) */
  function pool(place){
    const k = Store.rev + '|' + JSON.stringify((S.profile && S.profile.homeKit) || {});
    if(k !== poolKey){ poolKey = k; pools = {}; unloadedHere = {}; }
    if(!pools[place]){
      const beginner = S.profile && S.profile.level === 'beginner', used = Calc.useCounts();
      const list = Ex.all().filter(e => e && e.id && !e.missing && e.t !== 'cd' && Kit.canDo(e.id, place) && (beginner || !REGRESS.has(e.id) || used[e.id]));
      const loaded = new Set(list.filter(e => e.t === 'wr' && e.g).map(e => e.g));
      list.forEach(e => { if(UNLOADED.has(e.id) && loaded.has(e.g)) unloadedHere[place + '|' + e.id] = true; });
      pools[place] = list;
    }
    return pools[place];
  }
  /* how good a choice is this exercise at this place, before the owner's own habits */
  function quality(e, place){
    const beginner = S.profile && S.profile.level === 'beginner';
    let q = (EQ_SCORE[place] || EQ_SCORE.gym)[e.eq];
    if(!isNum(q)) q = 0.5;
    if(STAPLE.has(e.id)) q += 1.5;
    if(REGRESS.has(e.id)) q += beginner ? 0.5 : -1;
    if(!beginner && unloadedHere[place + '|' + e.id]) q -= 2.5;
    if(MILD.has(e.id)) q -= 1;
    if(beginner && (HARD_BW.has(e.id) || e.id === 'pike_pushup' || e.id === 'hanging_leg_raise')) q -= 2;
    if(place !== 'home' && e.eq === 'barbell' && COMPOUND.has(e.g)) q += 0.6;      /* the bar is the first choice for a big lift */
    if(e.custom) q += 0.5;
    return q;
  }
  const useBonus = (id) => { const n = Calc.useCounts()[id] || 0; return Math.min(3, Math.log2(1 + n)); };

  /* main (heavy compound) · comp (other compounds) · acc (accessories) · small (small movements, holds) */
  function kindOf(e, place){
    const g = e.g || '';
    if(e.t === 't') return 'small';
    if(COMPOUND.has(g)){
      if(place !== 'home' && HEAVY_EQ.has(e.eq) && (HEAVY_G.has(g) || /^deadlift/.test(e.id))) return 'main';
      return 'comp';
    }
    return HIGH_G.has(g) ? 'small' : 'acc';
  }
  /* the rep range the owner already uses for this lift in a routine */
  function ownRange(exId){
    for(const t of Tpl.all()){ if(t.place === 'home') continue; for(const r of t.ex){ if(r.exId === exId && isNum(r.lo) && isNum(r.hi) && r.lo > 0) return [r.lo, r.hi]; } }
    return null;
  }
  /* 5–8 heavy compounds · 8–12 most work · 12–20 small movements and light home work */
  function repRange(e, place, kind){
    if(e.t === 't' || e.t === 'cd') return [null, null];
    const top = lastTop(e.id);
    if(e.t === 'bw'){
      if(top && top.r > 0) return top.r <= 7 ? [5, 8] : top.r <= 11 ? [8, 12] : [12, 20];
      return HARD_BW.has(e.id) ? [5, 8] : MID_BW.has(e.id) ? [8, 12] : [12, 20];
    }
    const list = Kit.weights(e.id, place);
    if(list){
      /* a few fixed dumbbells: light for a big movement means more reps */
      if(top && top.w > 0 && top.r > 0){
        const e1 = Calc.e1rm(top.w, top.r);
        let w = list[0];
        for(const x of list) if(Kit.repsFor(e1, x) >= 8) w = x;
        return (Kit.repsFor(e1, w) <= 12 && kind !== 'small') ? [8, 12] : [12, 20];
      }
      return (kind === 'small' || Kit.HEAVY.includes(e.g) || Kit.LIGHT.includes(e.g)) ? [12, 20] : [8, 12];
    }
    if(place !== 'home'){ const own = ownRange(e.id); if(own) return own; }
    /* a heavy lift never logged before: learn it at 8–12 first (unless the owner says they are advanced) */
    if(kind === 'main' && !top && !(S.profile && S.profile.level === 'advanced')) return [8, 12];
    return kind === 'main' ? [5, 8] : kind === 'small' ? [12, 20] : [8, 12];
  }
  function restFor(e, place, kind){
    const p = Ex.prefs(e.id);
    if(p && isNum(p.rest) && p.rest > 0) return p.rest;
    const rs = restBase();
    let r;
    if(place === 'home') r = (kind === 'comp' && e.t === 'bw' && (HARD_BW.has(e.id) || MID_BW.has(e.id))) ? rs + 30 : kind === 'comp' ? rs : rs - 30;
    else r = kind === 'main' ? rs + 60 : kind === 'comp' ? rs + 30 : kind === 'acc' ? rs : rs - 30;
    return clamp(Math.round(r / 15) * 15, 45, 240);
  }
  /* seconds one exercise takes: getting set up, the sets, the rests between them (a heavy lift also gets a warm-up) */
  function cost(it, place){
    const rest = isNum(it.rest) ? it.rest : Ex.restFor(it.e.id);
    const work = it.e.t === 't' ? 55 : 45;
    return (place === 'home' ? 75 : 120) + (it.kind === 'main' ? 120 : 0) + it.sets * work + Math.max(0, it.sets - 1) * rest;
  }
  const totalSec = (items, place) => sum(items, it => cost(it, place));
  const estMin = (sec) => Math.max(5, Math.round(sec / 300) * 5);

  /* ------------------------------------------------------------------
     3. Filling slots
     ------------------------------------------------------------------ */
  /* c: {place, seed, wild (0..1 how far from the owner's habits), avoid:Set, max} → [{e, pri}] */
  function pickSlots(slots, c){
    const P = pool(c.place);
    const out = [], ids = new Set(), gN = {}, mN = {};
    const amp = c.wild ? 2.6 : 0.4;
    for(let i = 0; i < slots.length && out.length < c.max; i++){
      const s = slots[i];
      let best = null, bs = -Infinity;
      const tryPass = (match) => {
        for(const e of P){
          if(ids.has(e.id)) continue;
          const base = match(e);
          if(base == null) continue;
          if((gN[e.g || e.id] || 0) >= 2) continue;
          if(SMALL_M.has(e.m) && (mN[e.m] || 0) >= 2) continue;
          let sc = base + quality(e, c.place) + useBonus(e.id) - 4 * (gN[e.g || e.id] || 0) + (rnd(c.seed, e.id) - 0.5) * 2 * amp;
          if(c.avoid && c.avoid.has(e.id)) sc -= 3;
          if(s.prefer === e.id) sc += c.wild ? 1.5 : 6;
          if(sc > bs){ bs = sc; best = e; }
        }
      };
      tryPass(e => { const gi = s.g.indexOf(e.g); return (gi >= 0 && (!s.m || s.m.includes(e.m))) ? -0.8 * gi : null; });
      /* a routine's line with nothing of that movement here: same movement for another muscle, then anything for that muscle */
      if(!best && s.wide) tryPass(e => s.g.includes(e.g) ? 0 : null);
      if(!best && s.wide) tryPass(e => (s.m && s.m.includes(e.m) && (!s.fam || family(e) === s.fam) && (e.t === 't') === !!s.timed) ? 0 : null);
      if(!best) continue;
      ids.add(best.id); gN[best.g || best.id] = (gN[best.g || best.id] || 0) + 1; mN[best.m] = (mN[best.m] || 0) + 1;
      out.push({e: best, pri: out.length, from: s.prefer && s.prefer !== best.id ? s.prefer : null});
    }
    return out;
  }
  /* slots for a list of muscles: first choice of every muscle, then the second of every muscle, … */
  function muscleSlots(ms){
    const list = MUSCLE_ORDER.filter(m => ms.includes(m));
    const out = [];
    for(let round = 0; round < 4; round++) for(const m of list){ const g = (BY_MUSCLE[m] || [])[round]; if(g) out.push(T(g, [m])); }
    return out;
  }
  /* slots that follow a saved routine: its big lifts first, then one line per muscle before a second one */
  function tplSlots(tpl){
    const rows = tpl.ex.filter(r => r && Ex.exists(r.exId)).map((r, i) => ({r, i, e: Ex.get(r.exId)})).filter(x => x.e.t !== 'cd');
    const got = {}, out = [];
    const left = rows.slice();
    while(left.length){
      let bi = 0, bs = -Infinity;
      left.forEach((x, k) => { const sc = (COMPOUND.has(x.e.g) ? 2 : 0) - 1.2 * (got[x.e.m] || 0) - 0.01 * x.i; if(sc > bs){ bs = sc; bi = k; } });
      const x = left.splice(bi, 1)[0];
      got[x.e.m] = (got[x.e.m] || 0) + 1;
      out.push({g: [x.e.g || x.e.id], m: [x.e.m], prefer: x.e.id, wide: true, fam: family(x.e), timed: x.e.t === 't'});
    }
    return out;
  }

  /* ------------------------------------------------------------------
     4. Sets, rests, fitting the time, order
     ------------------------------------------------------------------ */
  function dress(items, place, minutes){
    let mains = 0;
    items.forEach(it => {
      it.kind = kindOf(it.e, place);
      if(it.kind === 'main' && ++mains > 2) it.kind = 'comp';
      it.sets = it.kind === 'main' && minutes >= 45 ? 4 : 3;
      it.min = it.kind === 'main' && minutes > 20 ? 3 : 2;
      it.floor = it.kind === 'main' ? 120 : it.kind === 'comp' ? 90 : 45;      /* rests are never cut below this */
      it.max = it.kind === 'small' ? 3 : 4;
      it.rest = restFor(it.e, place, it.kind);
    });
    return items;
  }
  /* make the session fit the time: drop or trim from the least important line, or add sets to the most important */
  function fit(items, place, minutes){
    const budget = minutes * 60, tol = 150, over = 120;      /* inside these the estimate rounds to the time asked for */
    const lo = (COUNTS[minutes] || COUNTS[45])[0], keep = KEEP[minutes] || lo;
    const byPri = () => items.slice().sort((a, b) => b.pri - a.pri);       /* least important first */
    let guard = 0;
    while(totalSec(items, place) > budget + over && guard++ < 60){
      const sec = totalSec(items, place);
      const last = byPri()[0];
      if(items.length > keep && sec - cost(last, place) >= budget - tol){ items.splice(items.indexOf(last), 1); continue; }
      /* trim where there are most sets, the least important line first */
      const trim = byPri().filter(it => it.sets > it.min).sort((a, b) => b.sets - a.sets)[0];
      if(trim){ trim.sets--; continue; }
      if(items.length > lo){ items.splice(items.indexOf(last), 1); continue; }
      const long = items.filter(it => it.rest > it.floor).sort((a, b) => b.rest - a.rest)[0];
      if(long){ long.rest = Math.max(long.floor, long.rest - 15); continue; }
      break;
    }
    guard = 0;
    while(totalSec(items, place) < budget - tol && guard++ < 60){
      const rk = (it) => (it.kind === 'main' || it.kind === 'comp') ? 0 : it.kind === 'acc' ? 1 : 2;
      const grow = items.filter(it => it.sets < it.max).sort((a, b) => rk(a) - rk(b) || a.sets - b.sets || a.pri - b.pri)[0];
      /* still short with every line full: small movements may take a fourth set */
      if(!grow){ const sm = items.filter(it => it.kind === 'small' && it.sets < 4 && it.e.t !== 't').sort((a, b) => a.pri - b.pri)[0]; if(!sm) break; sm.sets++; if(totalSec(items, place) > budget + over){ sm.sets--; break; } continue; }
      grow.sets++;
      if(totalSec(items, place) > budget + over){ grow.sets--; break; }
    }
    return items;
  }
  /* compounds first, then accessories, then small movements; never the same movement twice in a row */
  function arrange(items){
    const rank = (it) => (it.kind === 'main' || it.kind === 'comp') ? 0 : it.kind === 'acc' ? 1 : (it.e.m === 'abs' ? 3 : 2);
    const gOf = (it) => it.e.g || it.e.id;
    const blocks = [0, 1, 2, 3].map(r => items.filter(it => rank(it) === r).sort((a, b) => a.pri - b.pri)).filter(b => b.length);
    /* the heavy lift opens the session */
    if(blocks.length && rank(blocks[0][0]) === 0){ const b = blocks[0], k = b.findIndex(it => it.kind === 'main'); if(k > 0) b.unshift(b.splice(k, 1)[0]); }
    /* first ordering of `rest` (kept close to its given order) with no two neighbours of one movement */
    const chain = (prevG, rest, done) => {
      if(!rest.length) return done;
      for(let i = 0; i < rest.length; i++){
        if(gOf(rest[i]) === prevG) continue;
        const r = chain(gOf(rest[i]), rest.slice(0, i).concat(rest.slice(i + 1)), done.concat(rest[i]));
        if(r) return r;
      }
      return null;
    };
    const perBlock = (k, prevG, done) => {
      if(k >= blocks.length) return done;
      const b = blocks[k];
      const perms = (rest, pg, acc) => {
        if(!rest.length) return perBlock(k + 1, pg, acc);
        for(let i = 0; i < rest.length; i++){
          if(gOf(rest[i]) === pg) continue;
          const r = perms(rest.slice(0, i).concat(rest.slice(i + 1)), gOf(rest[i]), acc.concat(rest[i]));
          if(r) return r;
        }
        return null;
      };
      return perms(b, prevG, done);
    };
    const flat = [].concat(...blocks);
    return perBlock(0, null, []) || chain(null, flat, []) || null;
  }
  /* the finished lines: rep range, weight and reps to use (Kit.suggest), a note where one helps */
  function rowsOf(items, place){
    return items.map(it => {
      const e = it.e;
      const rr = it.range || repRange(e, place, it.kind);
      let sug = null;
      try{ sug = Kit.suggest(e.id, rr[0], rr[1], place); }catch(err){ sug = null; }
      const row = {exId: e.id, sets: it.sets, lo: rr[0], hi: rr[1], rest: isNum(it.rest) ? it.rest : null,
        w: sug && isNum(sug.w) ? sug.w : null, r: sug && isNum(sug.r) ? sug.r : null, note: it.note || ''};
      if(e.t === 't') row.t = sug && isNum(sug.t) ? sug.t : 30;      /* never done: 30 s is a fair first hold */
      if(!row.note && sug && place === 'home' && /3 seconds/.test(sug.msg || '')) row.note = 'Lower it for 3 seconds each rep';
      if(it.link) row.link = true;
      return row;
    });
  }
  function musclesOf(rows){
    const m = {};
    rows.forEach(r => { const e = Ex.get(r.exId); if(e.missing) return; m[e.m] = (m[e.m] || 0) + r.sets; (e.m2 || []).forEach(x => { m[x] = (m[x] || 0) + r.sets * 0.5; }); });
    const max = Math.max(0, ...Object.values(m));
    const out = {};
    if(max > 0) Object.keys(m).forEach(k => { out[k] = Math.round(m[k] / max * 100) / 100; });
    return out;
  }
  /* seconds for finished rows (also used after the owner swaps or removes a line) */
  function rowsSec(rows, place){ return Tpl.estSec(rows, place); }      /* the core's formula (the same as cost() above), so a saved routine shows the same time */

  /* ------------------------------------------------------------------
     5. Coach's pick
     ------------------------------------------------------------------ */
  /* → {tpl} (the plan's next routine) | {focus, why} (what was trained least in the last 10 days) */
  function coachPick(){
    let up = null;
    try{ up = Plan.upNext(); }catch(e){ up = null; }
    if(up && up.tpl && !up.tpl.light && up.tpl.ex.filter(r => r && Ex.exists(r.exId) && Ex.type(r.exId) !== 'cd').length >= 2)
      return {tpl: up.tpl, why: 'Next on your plan: ' + up.tpl.name};
    if(!Calc.sessions().length) return {focus: 'full', why: 'Full body is a good place to start'};
    const to = D.today(), ms = Calc.muscleSets(D.add(to, -9), to);
    const load = (list) => sum(list, m => ms[m] || 0) / list.length;
    const opts = [['legs', ['quads', 'hamstrings', 'glutes']], ['pull', ['back', 'biceps']], ['push', ['chest', 'shoulders', 'triceps']]]
      .map(([f, list]) => ({f, v: load(list)})).sort((a, b) => a.v - b.v);
    return {focus: opts[0].f, why: 'Trained least in the last 10 days: ' + FOCUS[opts[0].f].name.toLowerCase()};
  }

  /* ------------------------------------------------------------------
     6. build · week · homeVersion  (pure: they read S and return plain objects)
     ------------------------------------------------------------------ */
  function build(opts){
    opts = opts || {};
    try{
      const days = Math.round(Number(opts.days));
      if(days >= 1 && days <= 4 && !opts._one){
        const w = week(opts);
        return w[clamp(Math.round(Number(opts.day)) || 0, 0, w.length - 1)] || null;
      }
      const place = placeOf(opts.place), minutes = nearMinutes(opts.minutes);
      let focus = opts.focus == null ? 'auto' : opts.focus;
      let tpl = null, why = '', name = '';
      if(opts.fromTpl){ tpl = Tpl.get(opts.fromTpl); if(tpl){ focus = 'auto'; } }
      if(Array.isArray(focus)){ focus = MUSCLE_ORDER.filter(m => focus.includes(m)); if(!focus.length) focus = 'auto'; }
      else if(focus !== 'auto' && !FOCUS[focus]) focus = 'auto';
      const asked = focus;
      if(focus === 'auto' && !tpl){
        const c = coachPick();
        why = c.why || '';
        if(c.tpl) tpl = c.tpl; else focus = c.focus;
      }
      let slots;
      if(tpl){ slots = tplSlots(tpl); name = tpl.name; focus = tplFocus(tpl); }
      else if(Array.isArray(focus)){ slots = muscleSlots(focus); name = focus.length <= 3 ? focus.map(m => Ex.muscleName(m)).join(' + ') : 'Custom workout'; }
      else { slots = FOCUS[focus].slots; name = FOCUS[focus].name; }
      const seedNo = Math.round(Number(opts.seed)) || 0;
      const seed = [D.today(), seedNo, place, minutes, tpl ? tpl.id : JSON.stringify(focus)].join('|');
      const cnt = COUNTS[minutes];
      let items = pickSlots(slots, {place, seed, wild: seedNo > 0, avoid: opts._avoid || null, max: cnt[1]});
      if(!items.length) return null;
      dress(items, place, minutes);
      fit(items, place, minutes);
      let ordered = arrange(items);
      /* two lines of one movement with nothing to put between them: keep the more important one */
      let guard = 0;
      while(!ordered && items.length > 1 && guard++ < 8){
        const seen = {}; let drop = null;
        items.slice().sort((a, b) => a.pri - b.pri).forEach(it => { const g = it.e.g || it.e.id; if(seen[g]) drop = it; seen[g] = true; });
        if(!drop) break;
        items.splice(items.indexOf(drop), 1);
        fit(items, place, minutes);
        ordered = arrange(items);
      }
      items = ordered || items;
      const ex = rowsOf(items, place);
      return {name: name + (place === 'home' ? ' · home' : ''), place, minutes, est: estMin(rowsSec(ex, place)), focus, ex, muscles: musclesOf(ex),
        why: asked === 'auto' ? why : '', auto: asked === 'auto', tplId: tpl ? tpl.id : null, seed: seedNo};
    }catch(e){ logError(e, 'builder.build'); return null; }
  }
  /* the muscles a routine is for, most sets first */
  function tplFocus(tpl){
    const m = {};
    tpl.ex.forEach(r => { const e = Ex.get(r.exId); if(e.missing || e.t === 'cd') return; m[e.m] = (m[e.m] || 0) + (r.sets || 3); });
    return Object.keys(m).sort((a, b) => m[b] - m[a]);
  }
  /* the sessions of a short week: 1 = full body · 2 = upper + lower · 3 = push, pull, legs · 4 = upper, lower, upper, lower */
  function weekSession(opts, n, i, avoid){
    const f = SPLITS[n][i];
    const b = build(Object.assign({}, opts, {focus: f, fromTpl: null, days: null, _one: true, _avoid: avoid}));
    if(!b) return null;
    if(n === 4) b.name = FOCUS[f].name + (i < 2 ? ' A' : ' B') + (b.place === 'home' ? ' · home' : '');
    b.days = n; b.day = i;
    return b;
  }
  function week(opts){
    opts = opts || {};
    const n = clamp(Math.round(Number(opts.days)) || 1, 1, 4);
    const out = [], avoid = new Set();
    for(let i = 0; i < n; i++){
      const b = weekSession(opts, n, i, avoid);
      if(!b) continue;
      b.ex.forEach(r => avoid.add(r.exId));
      out.push(b);
    }
    return out;
  }
  /* the closest thing that can be done at home: same movement first, then the same muscle */
  function homeAlt(exId, used){
    const e0 = Ex.get(exId);
    pool('home');
    let best = null, bs = -Infinity;
    for(const x of Ex.all()){
      if(!x || x.missing || x.id === exId || used.has(x.id) || !Kit.canDo(x.id, 'home')) continue;
      if((x.t === 'cd') !== (e0.t === 'cd')) continue;
      const sameG = !!(e0.g && x.g === e0.g), sameM = x.m === e0.m;
      if(!sameG && !sameM) continue;
      if(!sameG && ((x.t === 't') !== (e0.t === 't') || family(x) !== family(e0))) continue;
      if(REGRESS.has(x.id) && !(S.profile && S.profile.level === 'beginner') && !Calc.useCounts()[x.id]) continue;
      const sc = (sameG ? 5 : 0) + (sameM ? 2 : 0) + (x.t === e0.t ? 0.5 : 0) + quality(x, 'home') + useBonus(x.id);
      if(sc > bs){ bs = sc; best = x; }
    }
    return best;
  }
  function homeVersion(tplId){
    try{
      const t = Tpl.get(tplId);
      if(!t) return null;
      const rows = t.ex.filter(r => r && Ex.exists(r.exId));
      const used = new Set(rows.filter(r => Kit.canDo(r.exId, 'home')).map(r => r.exId));
      const items = [], dropped = [], seen = new Set();
      rows.forEach((r, i) => {
        let e = Ex.get(r.exId), swapped = false;
        if(!Kit.canDo(r.exId, 'home') || seen.has(r.exId)){
          const alt = homeAlt(r.exId, used);
          if(!alt){ dropped.push(r.exId); return; }
          e = alt; used.add(alt.id); swapped = true;
        }
        seen.add(e.id);
        const kind = kindOf(e, 'home');
        let range = [isNum(r.lo) ? r.lo : null, isNum(r.hi) ? r.hi : (isNum(r.lo) ? r.lo : null)];
        const hr = repRange(e, 'home', kind);
        /* light weights or a new exercise: the home range; never lower a range the owner set */
        if(e.t === 't' || e.t === 'cd') range = [null, null];
        else if(swapped) range = hr;
        else if(e.t === 'wr' && (range[0] == null || hr[0] > range[0] || (Kit.weights(e.id, 'home') && hr[0] === range[0] && hr[1] > range[1]))) range = hr;
        items.push({e, kind, sets: clamp(Math.round(r.sets) || 3, 1, 20), rest: isNum(r.rest) ? r.rest : null, range, note: swapped ? '' : (r.note || ''),
          link: !!r.link && i < rows.length - 1 && !swapped, src: r.exId, swapped});
      });
      if(!items.length) return null;
      const ex = rowsOf(items, 'home');
      ex.forEach((row, i) => { if(items[i].swapped) row.from = items[i].src; });
      /* a superset link only survives when the line under it is still there */
      ex.forEach((row, i) => { if(row.link && !ex[i + 1]) delete row.link; });
      const est = estMin(rowsSec(ex, 'home'));
      const out = {name: t.place === 'home' || / home$/i.test(t.name) ? t.name : t.name + ' · home', place: 'home', minutes: est, est, focus: tplFocus(t), ex, muscles: musclesOf(ex),
        from: t.id, dropped, why: '', auto: false, tplId: t.id, seed: 0};
      if(t.light) out.light = true;
      return out;
    }catch(e){ logError(e, 'builder.homeVersion'); return null; }
  }

  /* ------------------------------------------------------------------
     7. A short week on the plan: write it, undo it, hand the usual plan back
     ------------------------------------------------------------------ */
  /* plans compared by what they schedule; routines that no longer exist do not count */
  const planSig = (p) => {
    if(!p) return '';
    const live = (id) => (id && Tpl.get(id)) ? id : '';
    return (p.mode === 'rotation' ? 'r' : 'w') + '|' + [0, 1, 2, 3, 4, 5, 6].map(d => live((p.week || {})[d])).join(',') + '|' + (p.order || []).map(live).filter(Boolean).join(',');
  };
  const shortRec = () => { const r = S.meta && S.meta.bdShort; return (r && typeof r === 'object' && r.prev && r.week) ? r : null; };
  /* the plan the owner normally follows (the one a running short week replaced) */
  const usualPlan = () => { const r = shortRec(); return r ? r.prev : S.plan; };
  function planRoutines(){
    const p = usualPlan() || {}, ids = p.mode === 'rotation' ? (p.order || []) : Object.keys(p.week || {}).sort().map(d => p.week[d]);
    const out = [];
    ids.forEach(id => { const t = Tpl.get(id); if(t && !t.light && !out.includes(t)) out.push(t); });
    return out;
  }
  const refreshView = () => { try{ if(!Router.overlays().length) Router.refresh(); }catch(e){ logError(e, 'builder.refresh'); } };
  /* → true when the usual plan was put back */
  function restoreUsual(){
    const r = shortRec();
    if(!r){ if(S.meta && S.meta.bdShort){ delete S.meta.bdShort; Store.commit(); } return false; }
    const mine = planSig(S.plan) === planSig(r.mine);       /* untouched since the builder wrote it */
    delete S.meta.bdShort;
    if(mine) S.plan = deepClone(r.prev);
    Store.commit();
    return mine;
  }
  /* a short week ends with its week */
  function weekCheck(){
    try{
      const r = shortRec();
      if(!r || !(D.weekStart(D.today()) > r.week)) return;
      if(restoreUsual()){ refreshView(); UI.toast('Short week is over. Your usual plan is back.'); }
    }catch(e){ logError(e, 'builder.weekCheck'); }
  }
  /* which day each session gets: spread over the days left this week (today counts until a workout is logged) */
  function schedule(n){
    const today = D.today(), end = D.add(D.weekStart(today), 6);
    const trained = Calc.onDate(today).some(s => !s.bonus);
    const days = [];
    for(let k = trained ? D.add(today, 1) : today; k <= end; k = D.add(k, 1)) days.push(k);
    const out = [];
    for(let i = 0; i < n; i++){
      const key = days.length >= n ? days[Math.floor(i * days.length / n)] : (days[i] || null);
      out.push(key ? {key, dow: D.dow(key)} : null);
    }
    return out;
  }
  const uniqueName = (name) => {
    const have = new Set(S.templates.map(t => t.name));
    if(!have.has(name)) return name;
    for(let i = 2; i < 50; i++) if(!have.has(name + ' ' + i)) return name + ' ' + i;
    return name;
  };
  /* a built line as a routine line (a start weight only where there is no history to suggest from) */
  const tplRow = (r) => {
    const row = {exId: r.exId, sets: r.sets, lo: r.lo, hi: r.hi, rest: r.rest, note: r.note || '', link: !!r.link};
    if(isNum(r.w) && r.w > 0 && !Calc.last(r.exId)) row.w = r.w;
    return row;
  };
  const startRow = (r) => ({exId: r.exId, sets: r.sets, lo: r.lo, hi: r.hi, rest: r.rest, note: r.note || '', link: !!r.link, w: isNum(r.w) && r.w !== 0 ? r.w : null});
  function saveRoutine(b, note){
    const extra = {note: note || ''};
    if(b.place === 'home') extra.place = 'home';
    if(b.light) extra.light = true;
    return Tpl.create(uniqueName(b.name), b.ex.map(tplRow), extra);
  }

  /* ------------------------------------------------------------------
     8. The sheet: inputs
     ------------------------------------------------------------------ */
  const FOCUS_CHIPS = [['auto', 'Coach\u2019s pick'], ['push', 'Push'], ['pull', 'Pull'], ['legs', 'Legs'], ['upper', 'Upper'], ['lower', 'Lower'], ['full', 'Full body'], ['pick', 'Pick muscles']];
  const FOCUS_SUB = {push: 'Chest, shoulders and triceps', pull: 'Back, biceps and rear shoulders', legs: 'Quads, hamstrings, glutes and calves',
    upper: 'Chest, back, shoulders and arms', lower: 'Legs, glutes, calves and abs', full: 'The whole body in one session'};
  let st = null;      /* inputs: {sh, place, minutes, focus, muscles[], short, days} */
  let pv = null;      /* preview: {sh, mode:'one'|'week'|'home', opts, sessions[], cur, seeds[], saved{}, open} */

  const lastOpts = () => ({place: st.place, minutes: st.minutes, focus: st.focus === 'pick' ? st.muscles.slice() : st.focus});
  const shortNormal = () => { const n = planRoutines().length; return st.short && n > 0 && st.days >= n; };

  function inputsHtml(){
    const home = st.place === 'home';
    const seg = (act, opts, val, cls) => `<div class="bd-seg${cls ? ' ' + cls : ''}" role="radiogroup">${opts.map(o => `<button role="radio" aria-checked="${o.v === val}" class="${o.v === val ? 'on' : ''}" data-act="${act}" data-v="${esc(o.v)}">${o.h}</button>`).join('')}</div>`;
    let h = '<div class="bd-in">';
    const rec = shortRec();
    if(rec && rec.week === D.weekStart(D.today()))
      h += `<div class="bd-note bd-note-box">${ic('calendar')}<span>This week runs on a short-week plan.</span><button class="link-btn" data-act="bd:restore">Restore usual plan</button></div>`;
    h += `<section class="bd-sec"><h4 class="bd-eyebrow">Where</h4>${seg('bd:place', [{v: 'gym', h: ic('dumbbell') + '<span>Gym</span>'}, {v: 'home', h: ic('home') + '<span>Home</span>'}], st.place)}
      ${home ? `<div class="bd-kit"><span>${esc(Kit.label())}</span><button class="link-btn" data-act="bd:kit">Edit kit</button></div>` : ''}</section>`;
    h += `<section class="bd-sec"><h4 class="bd-eyebrow">Time</h4>${seg('bd:min', MINUTES.map(m => ({v: String(m), h: `<b class="num">${m}</b><small>min</small>`})), String(st.minutes), 'bd-time')}</section>`;
    if(!st.short){
      h += `<section class="bd-sec"><h4 class="bd-eyebrow">Focus</h4><div class="bd-chips" role="radiogroup">${FOCUS_CHIPS.map(([v, l]) =>
        `<button role="radio" aria-checked="${st.focus === v}" class="bd-chip${st.focus === v ? ' on' : ''}" data-act="bd:focus" data-v="${v}">${v === 'auto' ? ic('wand') : ''}${esc(l)}</button>`).join('')}</div>`;
      if(st.focus === 'pick'){
        h += `<div class="bd-chips bd-musc" role="group" aria-label="Muscles">${MUSCLE_ORDER.map(m =>
          `<button aria-pressed="${st.muscles.includes(m)}" class="bd-chip sm${st.muscles.includes(m) ? ' on' : ''}" data-act="bd:musc" data-v="${m}">${esc(Ex.muscleName(m))}</button>`).join('')}</div>`;
        h += `<div class="bd-note">${ic('info')}<span>${st.muscles.length ? esc(plural(st.muscles.length, 'muscle') + ' picked') : 'Pick one or more muscles'}</span></div>`;
      } else {
        let why = FOCUS_SUB[st.focus] || '';
        if(st.focus === 'auto'){ try{ why = coachPick().why; }catch(e){ why = ''; } }
        if(why) h += `<div class="bd-note">${ic(st.focus === 'auto' ? 'clipboard' : 'target')}<span>${esc(why)}</span></div>`;
      }
      h += '</section>';
    }
    /* short week */
    h += `<section class="bd-sec"><div class="bd-card"><div class="bd-sw"><div class="grow"><div class="bd-sw-t">Short week</div><div class="bd-sw-s">Fewer days than usual? Cover everything in the days you have.</div></div>${UI.switch('bd:short', st.short)}</div>`;
    if(st.short){
      h += `<div class="bd-sw-in"><h4 class="bd-eyebrow">Days I can train this week</h4>${seg('bd:days', [1, 2, 3, 4].map(n => ({v: String(n), h: `<b class="num">${n}</b>`})), String(st.days), 'bd-days')}`;
      const usual = planRoutines();
      if(shortNormal()) h += `<div class="bd-note">${ic('info')}<span>${esc(plural(st.days, 'day'))} is your normal week. Your plan already covers it: ${esc(usual.map(t => t.name).join(', '))}.</span></div>`;
      else {
        const names = SPLITS[st.days].map((f, i) => FOCUS[f].name + (st.days === 4 ? (i < 2 ? ' A' : ' B') : ''));
        h += `<div class="bd-note">${ic('layers')}<span>${st.days === 1 ? 'One workout for the whole body.' : esc(plural(st.days, 'workout') + ' that cover everything: ' + names.join(', ') + '.')}</span></div>`;
      }
      h += '</div>';
    }
    h += '</div></section></div>';
    return h;
  }
  function inputsFooter(){
    if(shortNormal()) return `<button class="btn primary lg block" data-act="bd:plan">${ic('calendar')}Open my plan</button>`;
    const none = !st.short && st.focus === 'pick' && !st.muscles.length;
    return `<button class="btn primary lg block" data-act="bd:build"${none ? ' disabled' : ''}>${st.short && st.days > 1 ? 'Build ' + st.days + ' workouts' : 'Build workout'}</button>`;
  }
  function renderIn(){
    if(!st || !st.sh) return;
    const y = st.sh.body.scrollTop;
    st.sh.set(inputsHtml());
    st.sh.setFooter(inputsFooter());
    st.sh.body.scrollTop = y;
  }
  function showInputs(preset){
    const p = preset || {};
    const remembered = S.meta && MINUTES.includes(S.meta.bdMin) ? S.meta.bdMin : 45;
    const where = S.profile && (S.profile.where === 'home' || S.profile.where === 'bodyweight') ? 'home' : 'gym';
    const s = {place: p.place ? placeOf(p.place) : where, minutes: p.minutes ? nearMinutes(p.minutes) : remembered, focus: 'auto', muscles: [], short: false, days: 2, sh: null};
    if(Array.isArray(p.focus)){ s.muscles = MUSCLE_ORDER.filter(m => p.focus.includes(m)); if(s.muscles.length) s.focus = 'pick'; }
    else if(p.focus && FOCUS[p.focus]) s.focus = p.focus;
    const usual = planRoutines().length;
    if(usual > 0 && usual <= 2) s.days = 1;
    const d = Math.round(Number(p.days));
    if(d >= 1 && d <= 4){ s.short = true; s.days = d; }
    st = s;
    st.sh = UI.sheet({title: 'Build a workout', full: true, cls: 'bd-sheet', body: inputsHtml(), footer: inputsFooter(), onClose: () => { if(st === s) st = null; }});
  }

  /* ------------------------------------------------------------------
     9. The sheet: preview
     ------------------------------------------------------------------ */
  const curB = () => pv.sessions[pv.cur];
  const setCount = (b) => sum(b.ex, r => r.sets || 0);
  const rangeTxt = (r, e) => {
    if(e.t === 't') return r.sets + ' × ' + (r.t || 30) + ' s';
    if(isNum(r.lo) && isNum(r.hi)) return r.sets + ' × ' + (r.lo === r.hi ? r.lo : r.lo + '–' + r.hi);
    return plural(r.sets, 'set');
  };
  const loadTxt = (r, e) => {
    if(e.t === 't' || e.t === 'cd') return '';
    if(e.t === 'bw') return isNum(r.w) && r.w !== 0 ? (r.w > 0 ? '+' : '−') + U.fmt(Math.abs(r.w)) : '';
    return isNum(r.w) && r.w > 0 ? U.fmt(r.w) : '';
  };
  function refreshB(b){
    b.est = estMin(rowsSec(b.ex, b.place));
    b.muscles = musclesOf(b.ex);
    if(pv.mode === 'home') b.minutes = b.est;
  }
  function rowHtml(b, r, i){
    const e = Ex.get(r.exId), load = loadTxt(r, e);
    const first = !load && e.t === 'wr';
    const lines = [];
    if(r.from) lines.push('In place of ' + Ex.name(r.from));
    if(r.note) lines.push(r.note);
    const open = pv.open === r.exId;
    return `<div class="bd-row${open ? ' open' : ''}">
      <span class="bd-n num">${i + 1}</span>
      <button class="bd-main" data-act="bd:info" data-i="${i}" aria-expanded="${open}">
        <span class="bd-name">${esc(e.name)}</span>
        <span class="bd-sub num"><span>${esc(rangeTxt(r, e))}</span>${load ? `<b>${esc(load)}</b>` : first ? '<i>first time</i>' : ''}</span>
        ${lines.map(l => `<span class="bd-line">${esc(l)}</span>`).join('')}
      </button>
      <button class="icon-btn bd-ib" data-act="bd:swap" data-i="${i}" aria-label="Swap ${esc(e.name)}">${ic('swap')}</button>
      ${b.ex.length > 1 ? `<button class="icon-btn bd-ib" data-act="bd:remove" data-i="${i}" aria-label="Remove ${esc(e.name)}">${ic('x')}</button>` : ''}
    </div>${open ? `<div class="bd-cue"><p>${esc(e.cue || 'No notes for this exercise yet.')}</p><div class="bd-tags">${UI.tag(Ex.muscleName(e.m), 'accent')}${(e.m2 || []).slice(0, 2).map(m => UI.tag(Ex.muscleName(m))).join('')}${UI.tag(Ex.equipName(e.eq))}</div></div>` : ''}`;
  }
  function previewHtml(){
    const b = curB();
    /* what the workout is about: the main muscle of each line, in the order they are trained */
    const names = [];
    b.ex.forEach(r => { const n = Ex.muscleName(Ex.get(r.exId).m); if(n && !names.includes(n)) names.push(n); });
    names.splice(5);
    const cnt = COUNTS[b.minutes];
    let h = '<div class="bd-pv">';
    if(pv.mode === 'week' && pv.sessions.length > 1)
      h += `<div class="bd-seg bd-tabs" role="tablist">${pv.sessions.map((x, i) => `<button role="tab" aria-selected="${i === pv.cur}" class="${i === pv.cur ? 'on' : ''}" data-act="bd:tab" data-i="${i}"><span>${esc(x.name.replace(/ · home$/, '').replace(/ body/, ''))}</span></button>`).join('')}</div>`;
    h += `<div class="bd-sum">
      <div class="bd-sum-t">
        ${pv.mode === 'home' ? '<div class="bd-eyebrow">Home version</div>' : pv.mode === 'week' ? `<div class="bd-eyebrow">Workout ${pv.cur + 1} of ${pv.sessions.length}</div>` : ''}
        <div class="bd-est num"><span>~${b.est}</span><small>min</small></div>
        <div class="bd-meta num">${esc(plural(b.ex.length, 'exercise'))} · ${esc(plural(setCount(b), 'set'))}</div>
        <div class="bd-musc-l">${esc(names.join(', ').toLowerCase().replace(/^./, c => c.toUpperCase()))}</div>
      </div>
      <div class="bd-fig">${BodyMap.svg(b.muscles, {h: 124, label: 'Muscles this workout trains: ' + names.join(', ')})}</div>
    </div>`;
    const notes = [];
    if(b.why) notes.push(['clipboard', b.why]);
    if(b.place === 'home') notes.push(['home', Kit.label()]);
    if(notes.length) h += `<div class="bd-notes">${notes.map(n => `<div class="bd-note">${ic(n[0])}<span>${esc(n[1])}</span></div>`).join('')}</div>`;
    h += `<div class="bd-list-hd"><h4 class="bd-eyebrow">Exercises</h4>${pv.mode === 'home' ? '' : `<button class="btn xs tinted bd-shuf" data-act="bd:shuffle">${ic('refresh')}Shuffle</button>`}</div>`;
    h += `<div class="bd-list">${b.ex.map((r, i) => rowHtml(b, r, i)).join('')}</div>`;
    const tail = [];
    if(b.dropped && b.dropped.length) tail.push('Left out, nothing like it at home: ' + b.dropped.map(id => Ex.name(id)).join(', ') + '.');
    if(pv.mode === 'one' && cnt && b.ex.length < cnt[0] && !pv.edited) tail.push(b.place === 'home' ? 'Your kit has no more for this focus, so this one is short.' : 'This focus needs no more than this, so it is short.');
    if(pv.mode === 'week') tail.push('Add to this week saves ' + (pv.sessions.length > 1 ? 'these as routines and puts them' : 'this as a routine and puts it') + ' on your plan. Your usual plan comes back next week.');
    if(tail.length) h += `<p class="bd-foot">${tail.map(esc).join('<br>')}</p>`;
    if(pv.mode === 'week') h += `<div class="bd-center"><button class="link-btn" data-act="bd:save"${pv.saved[pv.cur] ? ' disabled' : ''}>${pv.saved[pv.cur] ? 'Saved as a routine' : 'Save only this one as a routine'}</button></div>`;
    return h + '</div>';
  }
  function previewFooter(){
    if(pv.mode === 'week')
      return `<button class="btn tinted" data-act="bd:start">${ic('play')}Start this one</button><button class="btn primary bd-go" data-act="bd:week">Add to this week</button>`;
    const saved = !!pv.saved[pv.cur];
    return `<button class="btn tinted" data-act="bd:save"${saved ? ' disabled' : ''}>${saved ? ic('check') + 'Saved' : 'Save as routine'}</button><button class="btn primary bd-go" data-act="bd:start">${ic('play')}Start</button>`;
  }
  function renderPv(keepScroll){
    if(!pv || !pv.sh) return;
    const y = pv.sh.body.scrollTop;
    pv.sh.set(previewHtml());
    pv.sh.setTitle(pv.mode === 'week' && pv.sessions.length > 1 ? 'Short week · ' + plural(pv.sessions.length, 'workout') : curB().name);
    pv.sh.setFooter(previewFooter());
    pv.sh.body.scrollTop = keepScroll === false ? 0 : y;
  }
  function showPreview(mode, sessions, opts){
    const p = {mode, sessions, opts: opts || {}, cur: 0, seeds: sessions.map(() => 0), saved: {}, open: null, edited: false, sh: null};
    pv = p;
    /* over the inputs: a back arrow returns to them, the cross closes the whole builder */
    const under = !!(st && st.sh && !st.sh.closed);
    p.sh = UI.sheet({title: mode === 'week' && sessions.length > 1 ? 'Short week · ' + plural(sessions.length, 'workout') : sessions[0].name, full: true, cls: 'bd-sheet' + (under ? ' bd-has-back' : ''),
      body: previewHtml(), footer: previewFooter(), hideClose: under,
      headerRight: under ? `<button class="icon-btn sm filled" data-act="bd:close" aria-label="Close the builder">${ic('x')}</button>` : '',
      onOpen: (el) => { const hd = el.querySelector('.sheet-hd'); if(under && hd) hd.insertAdjacentHTML('afterbegin', `<button class="icon-btn bd-back" data-act="ui:close" aria-label="Back to the choices">${ic('back')}</button>`); },
      onClose: () => { if(pv === p) pv = null; }});
  }
  /* one more roll of the session on screen: the next seed that gives another list */
  function shuffle(){
    const i = pv.cur, cur = curB(), sig = (b) => b.ex.map(r => r.exId).join();
    let next = null;
    for(let k = 0; k < 8 && !next; k++){
      pv.seeds[i]++;
      let b;
      if(pv.mode === 'week'){
        const avoid = new Set();
        pv.sessions.forEach((x, j) => { if(j !== i) x.ex.forEach(r => avoid.add(r.exId)); });
        b = weekSession(Object.assign({}, pv.opts, {seed: pv.seeds[i]}), pv.sessions.length, i, avoid);
      } else b = build(Object.assign({}, pv.opts, {seed: pv.seeds[i]}));
      if(b && sig(b) !== sig(cur)) next = b;
    }
    if(!next){ UI.toast('Nothing else fits here'); return; }
    haptic(8);
    pv.sessions[i] = next; delete pv.saved[i]; pv.open = null; pv.edited = false;
    renderPv();
  }
  function swapOptions(b, i){
    const e0 = Ex.get(b.ex[i].exId), inUse = new Set(b.ex.map(r => r.exId));
    const P = pool(b.place).filter(x => !inUse.has(x.id));
    const sc = (x) => quality(x, b.place) + useBonus(x.id);
    const same = P.filter(x => e0.g && x.g === e0.g).sort((x, y) => sc(y) - sc(x)).slice(0, 8);
    const more = same.length >= 4 ? [] : P.filter(x => x.m === e0.m && !(e0.g && x.g === e0.g) && family(x) === family(e0) && (x.t === 't') === (e0.t === 't')).sort((x, y) => sc(y) - sc(x)).slice(0, 6 - same.length);
    return same.concat(more);
  }
  async function swap(i){
    const p = pv, b = curB(), row = b.ex[i];
    if(!row) return;
    const list = swapOptions(b, i);
    if(!list.length){ UI.toast('Nothing else like it fits here'); return; }
    const used = Calc.useCounts();
    const id = await UI.choose({title: 'Swap ' + Ex.name(row.exId), options: list.map(x => ({value: x.id, label: x.name,
      sub: [Ex.muscleName(x.m), used[x.id] ? 'logged ' + plural(used[x.id], 'time') : 'new for you'].join(' · ')}))});
    if(!id || pv !== p || b.ex[i] !== row) return;
    const e = Ex.get(id), kind = kindOf(e, b.place);
    const nr = rowsOf([{e, kind, sets: row.sets, rest: restFor(e, b.place, kind)}], b.place)[0];
    b.ex[i] = nr;
    delete pv.saved[pv.cur]; pv.open = null; pv.edited = true;
    refreshB(b); haptic(8); renderPv();
  }
  function removeRow(i){
    const p = pv, b = curB(), row = b.ex[i];
    if(!row || b.ex.length < 2) return;
    b.ex.splice(i, 1);
    delete pv.saved[pv.cur]; pv.open = null; pv.edited = true;
    refreshB(b); renderPv();
    UI.toast('Removed ' + Ex.name(row.exId), {action: {label: 'Undo', fn: () => {
      if(pv !== p || !p.sessions.includes(b) || b.ex.some(r => r.exId === row.exId)) return;
      b.ex.splice(Math.min(i, b.ex.length), 0, row); refreshB(b); renderPv();
    }}});
  }
  const rememberMinutes = () => { const m = pv && pv.opts && pv.opts.minutes; if(pv && pv.mode !== 'home' && MINUTES.includes(m) && S.meta.bdMin !== m){ S.meta.bdMin = m; Store.commit(); } };
  function start(){
    const b = curB();
    if(!b || !b.ex.length) return;
    haptic(10);
    rememberMinutes();
    const tid = pv.saved[pv.cur];
    if(tid && Tpl.get(tid)) return Workout.start({tplId: tid});
    const custom = {name: b.name, ex: b.ex.map(startRow), place: b.place};
    if(b.light) custom.light = true;
    if(b.tplId && Tpl.get(b.tplId)) custom.tplId = b.tplId;      /* counts as that routine's day (plan tick, "last done") */
    return Workout.start({custom});
  }
  function save(){
    const b = curB();
    if(!b || pv.saved[pv.cur]) return;
    rememberMinutes();
    const t = saveRoutine(b, '');
    pv.saved[pv.cur] = t.id;
    haptic(10);
    renderPv();
    UI.toast('Saved to your routines', {type: 'ok', action: Router.defs.routine ? {label: 'Open', fn: () => Router.go('routine', {id: t.id})} : null});
  }
  async function addWeek(){
    const p = pv, sessions = p.sessions.slice(), n = sessions.length;
    const rot = Plan.mode() === 'rotation';
    const days = rot ? sessions.map(() => null) : schedule(n);
    const placed = sessions.map((b, i) => days[i] ? b.name.replace(/ · home$/, '') + ' on ' + D.dayName(days[i].dow, 'long') : null).filter(Boolean);
    const left = sessions.filter((b, i) => !days[i]).map(b => b.name.replace(/ · home$/, ''));
    const touch = rot || placed.length > 0;       /* no day left this week: save the routines, leave the plan alone */
    let msg;
    if(!touch) msg = 'No training day is left this week, so your plan stays as it is. This saves ' + plural(n, 'routine') + ' you can start any time.';
    else {
      msg = 'This saves ' + plural(n, 'routine') + ' and changes your plan for this week';
      msg += rot ? (n > 1 ? ': they come next in your rotation.' : ': it comes next in your rotation.') : ': ' + placed.join(', ') + '.';
      if(!rot && left.length) msg += ' No day is left this week for ' + left.join(' and ') + ', so ' + (left.length > 1 ? 'they are' : 'it is') + ' saved without a day.';
      msg += ' Your usual plan comes back next week.';
    }
    const ok = await UI.confirm({title: touch ? 'Add to this week?' : 'Save ' + (n > 1 ? 'these routines' : 'this routine') + '?', msg, ok: touch ? 'Add to this week' : 'Save', cancel: 'Not now', icon: 'calendar'});
    if(!ok || pv !== p) return;
    rememberMinutes();
    const wk = D.weekStart(D.today());
    const rec0 = shortRec() ? deepClone(S.meta.bdShort) : null;
    const before = deepClone(S.plan);
    const usual = rec0 ? rec0.prev : before;
    /* close the builder first, so the screen under it can show the new plan */
    if(st && st.sh && !st.sh.closed) st.sh.close(); else p.sh.close();
    const ids = sessions.map(b => saveRoutine(b, 'Short week · ' + plural(n, 'day')).id);
    if(!touch){
      haptic(12);
      refreshView();
      UI.toast('Saved to your routines', {type: 'ok', ms: 8000, action: {label: 'Undo', fn: () => {
        const keep = S.active && S.active.tplId;
        S.templates = S.templates.filter(t => !ids.includes(t.id) || t.id === keep);
        Store.commit(); refreshView();
      }}});
      return;
    }
    if(rot) S.plan = Object.assign({}, S.plan, {order: ids.slice()});
    else {
      const wkMap = {};
      Object.keys((usual && usual.week) || {}).forEach(d => { const t = Tpl.get(usual.week[d]); if(t && t.light) wkMap[d] = t.id; });   /* rest-day routines stay */
      days.forEach((d, i) => { if(d) wkMap[String(d.dow)] = ids[i]; });
      S.plan = {mode: 'week', week: wkMap, order: (before.order || []).slice(), name: 'Short week'};
    }
    S.meta.bdShort = {week: wk, prev: deepClone(usual), mine: deepClone(S.plan), ids: ids.slice(), at: Date.now()};
    Store.commit();
    haptic(12);
    refreshView();
    UI.toast('Added to this week', {type: 'ok', ms: 8000, action: {label: 'Undo', fn: () => {
      const keep = S.active && S.active.tplId;
      S.templates = S.templates.filter(t => !ids.includes(t.id) || t.id === keep);
      S.plan = before;
      if(rec0) S.meta.bdShort = rec0; else delete S.meta.bdShort;
      Store.commit();
      refreshView();
      UI.toast('Your plan is back as it was');
    }}});
  }
  function restoreNow(){
    const rec = shortRec();
    if(!rec) return;
    const snap = {plan: deepClone(S.plan), rec: deepClone(rec)};
    const put = restoreUsual();
    renderIn();
    UI.toast(put ? 'Your usual plan is back' : 'Your plan was changed by hand, so it stays as it is', {ms: 6000, action: {label: 'Undo', fn: () => {
      S.plan = snap.plan; S.meta.bdShort = snap.rec; Store.commit(); renderIn(); refreshView();
    }}});
  }

  /* ------------------------------------------------------------------
     10. Actions and the interface
     ------------------------------------------------------------------ */
  function doBuild(){
    if(!st) return;
    haptic(8);
    if(st.short){
      const opts = {place: st.place, minutes: st.minutes, days: st.days};
      const w = week(opts);
      if(!w.length){ UI.toast('Nothing fits your kit yet. Add equipment in Me.'); return; }
      showPreview('week', w, opts);
      return;
    }
    const opts = lastOpts();
    const b = build(opts);
    if(!b){ UI.toast(st.place === 'home' ? 'Nothing for this focus fits your kit. Try another focus.' : 'Nothing fits this focus. Try another one.'); return; }
    showPreview('one', [b], opts);
  }
  Act.on({
    'bd:place': (el) => { if(!st) return; st.place = placeOf(el.dataset.v); haptic(6); renderIn(); },
    'bd:min': (el) => { if(!st) return; st.minutes = nearMinutes(el.dataset.v); haptic(6); renderIn(); },
    'bd:focus': (el) => { if(!st) return; const v = el.dataset.v; st.focus = (v === 'pick' || v === 'auto' || FOCUS[v]) ? v : 'auto'; haptic(6); renderIn(); },
    'bd:musc': (el) => { if(!st) return; const m = el.dataset.v; if(!BY_MUSCLE[m]) return; st.muscles = st.muscles.includes(m) ? st.muscles.filter(x => x !== m) : st.muscles.concat(m); haptic(6); renderIn(); },
    'bd:short': (el) => { if(!st) return; st.short = !!el.checked; haptic(6); renderIn(); if(st.short) requestAnimationFrame(() => { if(st && st.sh) st.sh.body.scrollTop = st.sh.body.scrollHeight; }); },
    'bd:days': (el) => { if(!st) return; st.days = clamp(Math.round(Number(el.dataset.v)) || 1, 1, 4); haptic(6); renderIn(); },
    'bd:kit': () => { Router.go('profile', {sec: 'kit'}); },
    'bd:plan': () => { if(Router.defs.plan) Router.go('plan'); else Router.tab('train'); },
    'bd:restore': () => restoreNow(),
    'bd:build': () => doBuild(),
    'bd:close': () => { if(st && st.sh && !st.sh.closed) st.sh.close(); else if(pv && pv.sh) pv.sh.close(); },
    'bd:tab': (el) => { if(!pv) return; const i = Math.round(Number(el.dataset.i)); if(pv.sessions[i]){ pv.cur = i; pv.open = null; haptic(6); renderPv(false); } },
    'bd:info': (el) => { if(!pv) return; const r = curB().ex[Math.round(Number(el.dataset.i))]; if(!r) return; pv.open = pv.open === r.exId ? null : r.exId; renderPv(); },
    'bd:shuffle': () => { if(pv) shuffle(); },
    'bd:swap': (el) => { if(pv) return swap(Math.round(Number(el.dataset.i))); },
    'bd:remove': (el) => { if(pv) removeRow(Math.round(Number(el.dataset.i))); },
    'bd:start': () => { if(pv) return start(); },
    'bd:save': () => { if(pv) save(); },
    'bd:week': () => { if(pv) return addWeek(); },
  });

  function open(preset){
    const p = preset || {};
    if((st && st.sh && !st.sh.closed) || (pv && pv.sh && !pv.sh.closed)) return;      /* already open */
    weekCheck();
    if(p.fromTpl && Tpl.get(p.fromTpl)){
      const home = placeOf(p.place || 'home') === 'home';
      const opts = {fromTpl: p.fromTpl, place: 'gym', minutes: nearMinutes(p.minutes)};
      const b = home ? homeVersion(p.fromTpl) : build(opts);
      if(b){ showPreview(home ? 'home' : 'one', [b], opts); return; }
      UI.toast('Nothing in this routine can be done at home with your kit');
      showInputs({place: 'home'});
      return;
    }
    showInputs(p);
  }
  Object.assign(Builder, {open, build, homeVersion, week});
  App._afterBoot.push(weekCheck);
  document.addEventListener('visibilitychange', () => { if(!document.hidden && S) weekCheck(); });
})();
