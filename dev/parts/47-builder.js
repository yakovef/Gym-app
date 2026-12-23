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
  /* easier versions: fine for a beginner, a step back for everyone else when a loaded version exists */
  const EASY = new Set(['pushup_knee', 'pushup_incline', 'pullup_assisted', 'pullup_band', 'dip_assisted', 'squat_bw', 'lunge_bw', 'split_squat_bw', 'glute_bridge',
    'calf_bw', 'wall_sit', 'superman', 'dead_bug', 'band_walk', 'hanging_knee_raise', 'crunch']);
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
      T(['press_incline', 'fly', 'press_h', 'dip'], ['chest']), T(['lateral'], ['shoulders']), T(['fly', 'dip', 'pullover', 'press_h'], ['chest']),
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

  let poolKey = '', pools = {};
  /* everything that can be done at the place (no cardio) */
  function pool(place){
    const k = Store.rev + '|' + JSON.stringify((S.profile && S.profile.homeKit) || {});
    if(k !== poolKey){ poolKey = k; pools = {}; }
    if(!pools[place]) pools[place] = Ex.all().filter(e => e && e.id && !e.missing && e.t !== 'cd' && Kit.canDo(e.id, place));
    return pools[place];
  }
  /* how good a choice is this exercise at this place, before the owner's own habits */
  function quality(e, place){
    const beginner = S.profile && S.profile.level === 'beginner';
    let q = (EQ_SCORE[place] || EQ_SCORE.gym)[e.eq];
    if(!isNum(q)) q = 0.5;
    if(STAPLE.has(e.id)) q += 1.5;
    if(EASY.has(e.id)) q += beginner ? 0.5 : -2.5;
    if(beginner && (HARD_BW.has(e.id) || e.id === 'pike_pushup' || e.id === 'hanging_leg_raise')) q -= 2;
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
    const amp = c.wild ? 2.6 : 0.6;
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
          let sc = base + quality(e, c.place) + useBonus(e.id) - 2.5 * (gN[e.g || e.id] || 0) + (rnd(c.seed, e.id) - 0.5) * 2 * amp;
          if(c.avoid && c.avoid.has(e.id)) sc -= 3;
          if(s.prefer === e.id) sc += 6;
          if(sc > bs){ bs = sc; best = e; }
        }
      };
      tryPass(e => { const gi = s.g.indexOf(e.g); return (gi >= 0 && (!s.m || s.m.includes(e.m))) ? -0.8 * gi : null; });
      /* a routine's line with nothing of that movement here: same movement for another muscle, then anything for that muscle */
      if(!best && s.wide) tryPass(e => s.g.includes(e.g) ? 0 : null);
      if(!best && s.wide) tryPass(e => (s.m && s.m.includes(e.m) && e.t !== 't') ? 0 : null);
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
    const per = {}; rows.forEach(x => { per[x.e.m] = (per[x.e.m] || 0) + 1; });
    const got = {}, out = [];
    const left = rows.slice();
    while(left.length){
      let bi = 0, bs = -Infinity;
      left.forEach((x, k) => { const sc = (COMPOUND.has(x.e.g) ? 2 : 0) - 2 * (got[x.e.m] || 0) / per[x.e.m] - 0.01 * x.i; if(sc > bs){ bs = sc; bi = k; } });
      const x = left.splice(bi, 1)[0];
      got[x.e.m] = (got[x.e.m] || 0) + 1;
      out.push({g: [x.e.g || x.e.id], m: [x.e.m], prefer: x.e.id, wide: true});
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
      it.min = it.kind === 'main' ? 3 : 2;
      it.max = it.kind === 'small' ? 3 : 4;
      it.rest = restFor(it.e, place, it.kind);
    });
    return items;
  }
  /* make the session fit the time: drop or trim from the least important line, or add sets to the most important */
  function fit(items, place, minutes){
    const budget = minutes * 60, tol = 150;
    const lo = (COUNTS[minutes] || COUNTS[45])[0];
    const byPri = () => items.slice().sort((a, b) => b.pri - a.pri);       /* least important first */
    let guard = 0;
    while(totalSec(items, place) > budget + tol && guard++ < 60){
      const sec = totalSec(items, place);
      const last = byPri()[0];
      if(items.length > lo && sec - cost(last, place) >= budget - tol){ items.splice(items.indexOf(last), 1); continue; }
      const trim = byPri().find(it => it.sets > it.min);
      if(trim){ trim.sets--; continue; }
      if(items.length > lo){ items.splice(items.indexOf(last), 1); continue; }
      const long = items.slice().sort((a, b) => b.rest - a.rest)[0];
      if(long && long.rest > 45){ long.rest = Math.max(45, long.rest - 15); continue; }
      break;
    }
    guard = 0;
    while(totalSec(items, place) < budget - tol && guard++ < 60){
      const rk = (it) => (it.kind === 'main' || it.kind === 'comp') ? 0 : it.kind === 'acc' ? 1 : 2;
      const grow = items.filter(it => it.sets < it.max).sort((a, b) => rk(a) - rk(b) || a.pri - b.pri)[0];
      if(!grow) break;
      grow.sets++;
      if(totalSec(items, place) > budget + tol){ grow.sets--; break; }
    }
    return items;
  }
  /* compounds first, then accessories, then small movements; never the same movement twice in a row */
  function arrange(items){
    const rank = (it) => (it.kind === 'main' || it.kind === 'comp') ? 0 : it.kind === 'acc' ? 1 : (it.e.m === 'abs' ? 3 : 2);
    const gOf = (it) => it.e.g || it.e.id;
    const blocks = [0, 1, 2, 3].map(r => items.filter(it => rank(it) === r).sort((a, b) => a.pri - b.pri)).filter(b => b.length);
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
      if(e.t === 't') row.t = sug && isNum(sug.t) ? sug.t : null;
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
  function rowsSec(rows, place){
    let mains = 0;
    return sum(rows, r => { const e = Ex.get(r.exId); let kind = kindOf(e, place); if(kind === 'main' && ++mains > 2) kind = 'comp'; return cost({e, kind, sets: r.sets, rest: r.rest}, place); });
  }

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
  function week(opts){
    opts = opts || {};
    const n = clamp(Math.round(Number(opts.days)) || 1, 1, 4);
    const out = [], avoid = new Set();
    SPLITS[n].forEach((f, i) => {
      const b = build(Object.assign({}, opts, {focus: f, fromTpl: null, days: null, _one: true, _avoid: avoid}));
      if(!b) return;
      if(n === 4) b.name = FOCUS[f].name + (i < 2 ? ' A' : ' B') + (b.place === 'home' ? ' · home' : '');
      b.days = n; b.day = i;
      b.ex.forEach(r => avoid.add(r.exId));
      out.push(b);
    });
    return out;
  }
  /* the closest thing that can be done at home: same movement first, then the same muscle */
  function homeAlt(exId, used){
    const e0 = Ex.get(exId);
    let best = null, bs = -Infinity;
    for(const x of Ex.all()){
      if(!x || x.missing || x.id === exId || used.has(x.id) || !Kit.canDo(x.id, 'home')) continue;
      if((x.t === 'cd') !== (e0.t === 'cd')) continue;
      const sameG = !!(e0.g && x.g === e0.g), sameM = x.m === e0.m;
      if(!sameG && !sameM) continue;
      if(!sameG && (x.t === 't') !== (e0.t === 't')) continue;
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
        else if(e.t === 'wr' && (range[0] == null || hr[0] > range[0])) range = hr;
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
     7. Interface (the sheet is added below)
     ------------------------------------------------------------------ */
  Object.assign(Builder, {build, homeVersion, week});
})();
