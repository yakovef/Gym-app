/* =====================================================================
   SUMMARY (su) — the one screen after finishing (or editing) a workout,
   plus the ShareCard interface (1080×1350 PNG: the forest on top, the numbers under it).

   Two voices on one screen, kept apart:
     · the growth moment (top): the forest scene, this week's tree growing one stage, one line
       about it, one more short line for a new oak stage or a new animal — FOREST voice
     · everything under it: time, volume, sets, records, muscles, exercises — LOGBOOK voice

   The session is ALREADY SAVED when this screen opens. Everything here is
   optional polish that patches that saved session (rating, "what improved",
   notes, routine update) — closing the app at any moment loses nothing.
   Route: 'summary' (full) · params {id, ach:[badge ids], edited:bool}
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     constants
     ------------------------------------------------------------------ */
  const FEELS = [
    {v:1, e:'\u{1F62B}', l:'Rough'},
    {v:2, e:'\u{1F615}', l:'Meh'},
    {v:3, e:'\u{1F642}', l:'Good'},
    {v:4, e:'\u{1F4AA}', l:'Strong'},
    {v:5, e:'\u{1F525}', l:'On fire'},
  ];
  const IMPROVED = [
    {v:'+1 rep', icon:'plus'},
    {v:'+weight', icon:'weight'},
    {v:'Better form', icon:'target'},
    {v:'Shorter rest', icon:'timer'},
    {v:'More sets', icon:'layers'},
    {v:'New exercise', icon:'sparkle'},
  ];
  /* heaviest first — we pick the largest object the volume covers at least once */
  const THINGS = [
    {kg:150000, one:'a blue whale', many:'blue whales'},
    {kg:11000, one:'a school bus', many:'school buses'},
    {kg:5000, one:'an elephant', many:'elephants'},
    {kg:2300, one:'a rhino', many:'rhinos'},
    {kg:1200, one:'a small car', many:'small cars'},
    {kg:450, one:'a grand piano', many:'grand pianos'},
  ];
  const PR_LABEL = {e1rm:'Est. 1RM', weight:'Heaviest', reps:'Most reps', time:'Longest', distance:'Farthest'};
  const PR_ORDER = {weight:0, e1rm:1, reps:2, time:3, distance:4};
  const prRank = (k) => (Object.prototype.hasOwnProperty.call(PR_ORDER, k) ? PR_ORDER[k] : 9);
  /* why each animal came, said after "A fox moved in" (the badge ids are Grove.ANIMALS[].badge) */
  const ANIMAL_WHY = {
    first_workout:'your first workout', workouts_10:'10 workouts', perfect_week:'a full week', streak_4:'4 full weeks in a row',
    prs_25:'25 records', home_5:'5 home or rest-day sessions', workouts_50:'50 workouts', workouts_100:'100 workouts',
    streak_12:'12 full weeks in a row', workouts_250:'250 workouts',
  };
  const GROW_AT = 650;               /* ms the forest of before stays on screen before the tree grows */

  /* ------------------------------------------------------------------
     module state
     ------------------------------------------------------------------ */
  let cur = null;                    /* {id, edited} of the mounted summary */
  const seen = new Set();            /* session ids whose growth moment already played (this app run) */
  const tplDismissed = new Set();    /* "Keep routine as is" (this app run) */
  let tplDone = null;                /* {sid, tplId, prev} after "Update routine" (for the success state + undo) */
  let notesDirty = false;
  const notesCommit = debounce(() => { if(notesDirty){ notesDirty = false; Store.commit(); } }, 600);
  /* notes typed just before the app is backgrounded/closed: Store.flush() only writes committed
     changes, so commit the pending note and write it now */
  const flushNotes = () => { if(notesDirty){ notesCommit.flush(); Store.flush(); } };
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') flushNotes(); });
  window.addEventListener('pagehide', flushNotes);
  let preTimer = null;
  let scene = null;                  /* the forest controller of the mounted summary (destroyed in unmount) */
  let timers = [];                   /* timeouts of the growth moment */
  let ghostUrl = '';

  /* ------------------------------------------------------------------
     helpers
     ------------------------------------------------------------------ */
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const norm = (x) => String(x == null ? '' : x).trim().toLowerCase();
  const getSession = (id) => (id ? Calc.getSession(id) : null);
  const curSession = () => (cur ? getSession(cur.id) : null);
  const sName = (s) => String((s && s.name) || '').trim() || 'Workout';
  const hasGrove = () => typeof Grove !== 'undefined' && !!Grove && typeof Grove.growth === 'function';
  const hasForest = () => typeof Forest !== 'undefined' && !!Forest && typeof Forest.mount === 'function' && hasGrove();
  function workSets(e){ const t = Ex.type(e.exId); return (e.sets || []).filter(x => Calc.isWork(x) && Calc.valid(x, t)); }
  /* position of this session in the whole log (oldest = 1) */
  function sessionNo(s){
    const ss = Calc.sessions();
    const i = ss.indexOf(s);
    if(i >= 0) return i + 1;
    let n = 0; for(const x of ss) if((x.start || 0) <= (s.start || 0)) n++;
    return Math.max(1, n);
  }
  function improvedList(s){
    if(Array.isArray(s.improved)) return s.improved.filter(x => typeof x === 'string' && x.trim());
    if(typeof s.improved === 'string' && s.improved.trim()) return [s.improved.trim()];
    return [];
  }
  function ratingOf(s){ const r = Math.round(Number(s.rating) || 0); return clamp(r, 0, 5); }
  function prsOf(s){ return (Calc.prMap().bySession[s.id] || []).filter(r => r && r.exId); }
  function tplColor(s){ const t = s.tplId ? Tpl.get(s.tplId) : null; return t ? Tpl.color(t) : ''; }
  /* volume as display number (kg or lb) */
  const volDisp = (kg) => (U.isLb() ? kg / LB : kg);
  /* "80×8", "12 reps", "1:30" — compact set text for "vs last time" */
  function shortSet(x, type){
    if(!x) return '';
    if(type === 'bw' && !x.w) return plural(x.r || 0, 'rep');
    if(type === 't') return F.clock(x.t || 0);
    if(type === 'cd') return F.set(x, 'cd');
    return F.setsShort([x], type);
  }
  function secShort(sec){ sec = Math.round(Math.abs(sec)); return sec < 60 ? sec + ' s' : F.clock(sec); }
  /* a plain comparison for the volume: 'a small car', '6 small cars' or null */
  function funFact(volKg){
    if(!isNum(volKg) || volKg < THINGS[THINGS.length - 1].kg) return null;
    for(const t of THINGS){
      const m = volKg / t.kg;
      if(m < 1) continue;
      let r = m < 3 ? Math.round(m * 2) / 2 : (m < 20 ? Math.round(m) : Math.round(m / 5) * 5);
      if(r < 1) r = 1;
      return r === 1 ? t.one : F.n(r, 1) + ' ' + t.many;
    }
    return null;
  }
  function durSegs(sec){
    if(!isNum(sec) || sec <= 0) return null;
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
    if(h) return [[String(h)], ['h', 1], [' ' + String(m).padStart(2, '0')], ['m', 1]];
    if(m) return [[String(m)], [' min', 1]];
    return [[String(s)], [' s', 1]];
  }
  const segsHtml = (segs) => segs.map(([t, u]) => u ? `<small>${esc(t.trim())}</small>` : esc(t)).join('');
  /* PR value text by kind */
  function prValue(r, type){
    switch(r.kind){
      case 'e1rm': return U.fmt(r.v);
      case 'weight': return r.set ? F.set(r.set, type) : U.fmt(r.v);
      case 'reps': return (r.set && r.set.w) ? F.set(r.set, type) : plural(r.v || 0, 'rep');
      case 'time': return F.clock(r.v || 0);
      case 'distance': return F.n(U.distDisp(r.v), 2) + ' ' + U.distLabel();
      default: return '';
    }
  }
  /* what the record beat, on the record's own measure: '60 kg', '11 reps', '1:10' or '' when there was nothing to beat */
  function prWas(r, b){
    if(!r || !b || !b.has) return '';
    if(r.kind === 'weight') return isNum(b.w) && b.w > 0 ? U.fmt(b.w) : '';
    if(r.kind === 'e1rm') return b.e1rm > 0 ? U.fmt(b.e1rm) : '';
    if(r.kind === 'reps') return b.r > 0 ? plural(b.r, 'rep') : '';
    if(r.kind === 'time') return b.t > 0 ? F.clock(b.t) : '';
    if(r.kind === 'distance') return b.d > 0 ? F.n(U.distDisp(b.d), 2) + ' ' + U.distLabel() : '';
    return '';
  }

  /* ------------------------------------------------------------------
     "vs last time" for one exercise → {dir: 1|0|-1|'new', label, vs}
     ------------------------------------------------------------------ */
  function compare(s, e){
    const type = Ex.type(e.exId);
    const work = workSets(e);
    const best = Calc.best(work, type);
    if(!best) return null;
    const last = Calc.last(e.exId, s.start, s.id);
    const lb = last ? Calc.best(last.sets.filter(x => Calc.valid(x, type)), type) : null;
    if(!lb) return {dir:'new', label:'First time', vs:''};
    const a = Calc.score(best, type), b = Calc.score(lb, type);
    let dir = Math.abs(a - b) <= Math.max(1e-9, Math.abs(b) * 1e-4) ? 0 : (a > b ? 1 : -1);
    let label = 'Same';
    const sgn = (x) => (x > 0 ? '+' : '−');
    if(type === 'wr' || type === 'bw'){
      const dw = (best.w || 0) - (lb.w || 0), dr = (best.r || 0) - (lb.r || 0);
      const sameW = Math.abs(dw) < 1e-6;
      if(sameW && dr === 0){ dir = 0; label = 'Same'; }
      else if(sameW){ dir = dr > 0 ? 1 : -1; label = sgn(dr) + plural(Math.abs(dr), 'rep'); }
      else if(dr === 0){ dir = dw > 0 ? 1 : -1; label = sgn(dw) + U.fmt(Math.abs(dw)); }
      else if(type === 'wr' && b > 0){
        const pct = (a - b) / b;
        if(Math.abs(pct) < 0.005){ dir = 0; label = 'Same'; }
        else label = sgn(pct) + F.n(Math.abs(pct * 100), 0) + '%';
      } else {
        /* bodyweight with both load and reps changed: show both; an arrow only when they agree */
        dir = (dw > 0) === (dr > 0) ? (dw > 0 ? 1 : -1) : 0;
        label = sgn(dw) + U.fmt(Math.abs(dw)) + ', ' + sgn(dr) + Math.abs(dr);
      }
    } else if(type === 't'){
      const d = (best.t || 0) - (lb.t || 0);
      dir = d === 0 ? 0 : (d > 0 ? 1 : -1);
      label = d === 0 ? 'Same' : sgn(d) + secShort(d);
    } else if(type === 'cd'){
      const dd = (best.d || 0) - (lb.d || 0);
      if(Math.abs(dd) > 1e-6){ dir = dd > 0 ? 1 : -1; label = sgn(dd) + F.n(U.distDisp(Math.abs(dd)), 2) + ' ' + U.distLabel(); }
      else { const dt = (best.t || 0) - (lb.t || 0); dir = 0; label = dt === 0 ? 'Same' : (dt > 0 ? '+' : '−') + secShort(dt); }
    }
    return {dir, label, vs: 'vs ' + shortSet(lb, type)};
  }

  /* distinct exercises done for the very first time in this session */
  function firstCount(s, cmps){
    const ids = new Set();
    s.ex.forEach((e, i) => { const c = cmps ? cmps[i] : compare(s, e); if(c && c.dir === 'new') ids.add(e.exId); });
    return ids.size;
  }

  /* distinct exercises done for the very first time in this session */
  function firstCount(s, cmps){
    const ids = new Set();
    s.ex.forEach((e, i) => { const c = cmps ? cmps[i] : compare(s, e); if(c && c.dir === 'new') ids.add(e.exId); });
    return ids.size;
  }

  /* What a PR exercise improved, on the PR's own metric (never an Est. 1RM "decline" next to a PR)
     → {label:'+2.5 kg', sub:'Heaviest ever'} */
  const PR_SUB = {weight:'Heaviest ever', e1rm:'Best Est. 1RM', reps:'Most reps ever', time:'Longest ever', distance:'Farthest ever'};
  function prDelta(s, exId, recs){
    const r = recs.slice().sort((a, b) => prRank(a.kind) - prRank(b.kind))[0];
    const out = {label:'New best', sub: PR_SUB[r && r.kind] || 'Personal record'};
    if(!r || !isNum(r.v)) return out;
    const b = Calc.bests(exId, s.start, s.id);
    if(!b || !b.has) return out;
    let d = null, txt = '';
    if(r.kind === 'weight' && b.w != null){ d = r.v - b.w; txt = U.fmt(Math.abs(d)); if(U.num(Math.abs(d)) === '0') d = null; }
    else if(r.kind === 'e1rm'){ d = r.v - b.e1rm; txt = U.fmt(Math.abs(d)); if(U.num(Math.abs(d)) === '0') d = null; }
    else if(r.kind === 'reps'){ d = r.v - b.r; txt = plural(Math.abs(d), 'rep'); }
    else if(r.kind === 'time'){ d = r.v - b.t; txt = secShort(d); }
    else if(r.kind === 'distance'){ d = r.v - b.d; txt = F.n(U.distDisp(Math.abs(d)), 2) + ' ' + U.distLabel(); if(F.n(U.distDisp(Math.abs(d)), 2) === '0') d = null; }
    if(isNum(d) && d > 0) out.label = '+' + txt;
    return out;
  }

  /* ------------------------------------------------------------------
     the growth moment: what this workout changed in the forest, in words
     → {edited, g (Grove.growth), wk (Grove.week), eyebrow, title, sub, dots:{from, to}|null,
        lines:[{icon (html), text, why}], animals:[animal], bloomBefore}
     ------------------------------------------------------------------ */
  const article = (word) => (/^[aeiou]/i.test(word) ? 'An ' : 'A ');
  const bloomLevel = (records) => (records >= 8 ? 3 : records >= 4 ? 2 : records >= 1 ? 1 : 0);
  function momentOf(s, p){
    const edited = !!(p && p.edited);
    const m = {edited, g: null, wk: null, eyebrow: edited ? 'Workout updated' : 'Workout saved', title: edited ? 'Changes saved' : 'Workout saved',
               sub: '', dots: null, lines: [], animals: [], bloomBefore: 0};
    if(!hasGrove()) return m;
    try{ m.g = Grove.growth(s.id); m.wk = m.g ? Grove.week(m.g.weekKey) : null; }
    catch(e){ logError(e, 'su.growth'); m.g = null; m.wk = null; }
    const g = m.g, wk = m.wk;
    if(!g || !wk) return m;
    if(edited){ m.sub = 'The forest is up to date'; return m; }

    const here = !!wk.current;
    const tree = here ? 'This week’s tree' : 'That week’s tree';
    const when = here ? 'this week' : 'in the week of ' + D.short(wk.key);
    const counted = !!Calc.counts(s);
    if(g.grew){
      if(Calc.sessions().length === 1) m.title = 'Your first tree is planted';
      else if(g.full) m.title = tree + ' is full-grown';
      else if(g.fromStage === 0) m.title = here ? 'A new tree came up this week' : 'A new tree came up that week';
      else m.title = tree + ' is a ' + String(Grove.STAGE_NAMES[g.toStage] || 'tree').toLowerCase() + ' now';
    } else {
      m.title = counted ? 'The oak grew a little' : 'An easy day, and the oak still grew a little';
    }
    m.sub = wk.count > wk.target ? plural(wk.count, 'workout') + ' ' + when : wk.count + ' of ' + wk.target + ' ' + when;
    m.dots = {from: g.fromStage, to: g.toStage};
    m.bloomBefore = bloomLevel(Math.max(0, (wk.prs || 0) - prsOf(s).length));

    if(g.levelUp && g.levelAfter){
      m.lines.push({icon: ic(g.levelAfter.n <= 2 ? 'sprout' : 'tree', 18), text: 'The oak reached a new stage: ' + String(g.levelAfter.name).toLowerCase(), why: ''});
    }
    const ids = p && p.ach ? (Array.isArray(p.ach) ? p.ach : [p.ach]) : [];
    const got = new Set();
    ids.forEach(id => {
      const a = typeof id === 'string' ? Grove.ANIMALS.find(x => x.badge === id) : null;   /* any other id: not ours to show */
      if(!a || got.has(a.id)) return;
      got.add(a.id); m.animals.push(a);
      m.lines.push({icon: Grove.icon(a.id, 20), text: article(a.name) + a.name.toLowerCase() + ' moved in', why: ANIMAL_WHY[a.badge] || ''});
    });
    return m;
  }

  /* ------------------------------------------------------------------
     muscles of this workout: primary muscle 1 per hard set, secondary 0.5, normalised to 0..1
     → {values:{muscleId: 0..1}, main:[{m, sets}] (primary sets, largest first), also:[muscleId]} | null
     ------------------------------------------------------------------ */
  function muscleLoad(s){
    const load = {}, prim = {};
    s.ex.forEach(e => {
      const n = workSets(e).length;
      if(!n) return;
      const ms = Ex.muscles(e.exId).filter(Boolean);
      ms.forEach((mu, i) => { load[mu] = (load[mu] || 0) + (i === 0 ? 1 : 0.5) * n; });
      if(ms[0]) prim[ms[0]] = (prim[ms[0]] || 0) + n;
    });
    const shown = Object.keys(load).filter(mu => typeof BodyMap !== 'undefined' && BodyMap.has(mu));
    if(!shown.length) return null;
    const max = Math.max(...shown.map(mu => load[mu]));
    const values = {};
    shown.forEach(mu => { values[mu] = max > 0 ? load[mu] / max : 0; });
    const main = Object.keys(prim).map(mu => ({m: mu, sets: prim[mu]})).sort((a, b) => b.sets - a.sets || load[b.m] - load[a.m]);
    const also = Object.keys(load).filter(mu => !prim[mu]).sort((a, b) => load[b] - load[a]);
    return {values, main, also};
  }

  /* ------------------------------------------------------------------
     routine (template) update suggestion → {t, changes:[...], newEx:[...]} | null

     Only REAL edits are proposed — never a consequence of a short session:
       · add   — an exercise the user added that the routine doesn't have
       · swap  — an added exercise standing in for a planned one of the same kind
                 that wasn't done today
       · sets  — MORE sets than planned (fewer = skipped/unchecked, not an edit)
     Skipped exercises are never proposed as removals, and exercises swapped
     "just this workout" (oneOff) are ignored — they even keep the planned slot
     they replaced, so it can't be paired into a swap either.
     newEx = the routine with exactly these edits applied; every other planned
     exercise (done or not) stays as it was, in place.
     ------------------------------------------------------------------ */
  function similarEx(a, b){
    if(a === b) return true;
    const ea = Ex.get(a), eb = Ex.get(b);
    return !!((ea.g && eb.g && ea.g === eb.g) || (ea.m && ea.m !== 'other' && eb.m === ea.m));
  }
  function analyzeTpl(s, edited){
    const t = s && s.tplId ? Tpl.get(s.tplId) : null;
    if(!t || !Array.isArray(t.ex) || !t.ex.length || !Array.isArray(s.ex) || !s.ex.length) return null;
    /* editing an older workout must not rewrite the routine as it is today */
    if(edited){ const last = Tpl.lastDone(t.id); if(!last || last.id !== s.id) return null; }
    const ses = s.ex.map(e => ({exId: e.exId, n: workSets(e).length, oneOff: !!e.oneOff}));
    const tpl = t.ex.map(e => ({exId: e.exId, n: isNum(e.sets) && e.sets > 0 ? Math.round(e.sets) : 0}));
    const used = tpl.map(() => false);
    const slot = ses.map(() => -1);            /* session idx → template idx (same exercise) */
    const swapOf = ses.map(() => -1);          /* session idx → template idx it stands in for */
    ses.forEach((x, i) => {
      if(x.oneOff) return;
      const j = tpl.findIndex((y, k) => !used[k] && y.exId === x.exId);
      if(j >= 0){ used[j] = true; slot[i] = j; }
    });
    ses.forEach((x) => {
      if(!x.oneOff) return;
      const j = tpl.findIndex((y, k) => !used[k] && similarEx(y.exId, x.exId));
      if(j >= 0) used[j] = true;
    });
    const added = [];
    ses.forEach((x, i) => { if(!x.oneOff && slot[i] < 0 && x.n > 0) added.push(i); });
    /* no inferred swaps: an added exercise + a skipped one is just an addition (explicit swaps are applied
       to the routine from the workout screen, or marked oneOff) — so a short session can never strip the routine */
    const changes = [];
    added.forEach(i => { if(swapOf[i] >= 0) changes.push({k:'swap', from: tpl[swapOf[i]].exId, to: ses[i].exId, i, j: swapOf[i]}); });
    added.forEach(i => { if(swapOf[i] < 0) changes.push({k:'add', exId: ses[i].exId, n: ses[i].n, i}); });
    ses.forEach((x, i) => { const j = slot[i]; if(j >= 0 && tpl[j].n > 0 && x.n > tpl[j].n) changes.push({k:'sets', exId: x.exId, from: tpl[j].n, to: x.n, i, j}); });
    if(!changes.length) return null;

    const L = t.ex.length;
    const out = t.ex.map((r, k) => ({r: deepClone(r), key: k}));
    changes.forEach(c => {
      if(c.k === 'sets') out[c.j].r.sets = c.to;
      if(c.k !== 'swap') return;
      /* swapped in: keep the slot's targets when they still make sense for this exercise type */
      const base = out[c.j].r, type = Ex.type(c.to), reps = type === 'wr' || type === 'bw';
      if(!reps){ base.lo = null; base.hi = null; }
      else if(!isNum(base.lo)){ base.lo = 8; base.hi = 12; }
      base.exId = c.to; base.note = ''; delete base.w;
      if(ses[c.i].n > (base.sets || 0)) base.sets = ses[c.i].n;
    });
    /* an added exercise goes right after the planned exercise it followed in the workout
       (after the whole superset, never inside one) */
    const anchor = (i) => (slot[i] >= 0 ? slot[i] : swapOf[i]);
    changes.forEach(c => {
      if(c.k !== 'add') return;
      let key = null;
      for(let i = c.i - 1; i >= 0 && key == null; i--){ let j = anchor(i); if(j >= 0){ while(j < L - 1 && t.ex[j].link) j++; key = j + 0.5; } }
      for(let i = c.i + 1; i < ses.length && key == null; i++){ let j = anchor(i); if(j >= 0){ while(j > 0 && t.ex[j - 1].link) j--; key = j - 0.5; } }
      if(key == null) key = L;
      const type = Ex.type(c.exId), reps = type === 'wr' || type === 'bw';
      out.push({r: {exId: c.exId, sets: c.n || 3, lo: reps ? 8 : null, hi: reps ? 12 : null, rest: null, note: '', link: false}, key: key + (c.i + 1) / 1000});
    });
    const newEx = out.sort((a, b) => a.key - b.key).map(x => x.r);
    return {t, changes, newEx};
  }

  /* ------------------------------------------------------------------
     render: the growth moment (forest voice)
     ------------------------------------------------------------------ */
  function topBlock(m){
    const dots = m.dots
      ? `<span class="su-dots" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i class="${i <= m.dots.to ? 'on' : ''}${i > m.dots.from && i <= m.dots.to ? ' new' : ''}"></i>`).join('')}</span>`
      : '';
    const lines = m.lines.map((l, i) => `<li class="su-xl" style="--i:${i}"><span class="su-xl-ic">${l.icon}</span><span class="su-xl-t"><b>${esc(l.text)}</b>${l.why ? `<span> · ${esc(l.why)}</span>` : ''}</span></li>`).join('');
    return `<section class="su-top" aria-label="Your forest after this workout">
      <div class="su-scene" id="su-scene">
        <div class="su-art" id="su-art"></div>
        <div class="su-scene-top">
          <button class="su-rb" data-act="su:done" aria-label="Close">${ic('x', 20)}</button>
          <button class="su-rb" data-act="su:more" aria-label="More options">${ic('more', 20)}</button>
        </div>
      </div>
      <div class="su-moment">
        ${m.eyebrow && m.eyebrow !== m.title ? `<div class="su-eyebrow">${ic('check', 14)}<span>${esc(m.eyebrow)}</span></div>` : ''}
        <h1 class="su-line">${esc(m.title)}</h1>
        ${m.sub ? `<p class="su-week">${dots}<span>${esc(m.sub)}</span></p>` : ''}
        ${lines ? `<ul class="su-extra">${lines}</ul>` : ''}
      </div>
    </section>`;
  }

  /* ------------------------------------------------------------------
     render: the numbers (logbook voice)
     ------------------------------------------------------------------ */
  function logHead(s){
    const col = tplColor(s);
    const sameYear = String(s.date || '').slice(0, 4) === D.today().slice(0, 4);
    const tags = (s.bonus ? UI.tag('Light session') : '') + (s.place === 'home' ? UI.tag('Home') : '');
    return `<div class="su-head">
      <div class="su-head-t">${col ? `<i class="su-swatch" style="background:${esc(col)}"></i>` : ''}<h2 class="su-name">${esc(sName(s))}</h2></div>
      <div class="su-meta">Workout ${esc(F.int(sessionNo(s)))} · ${esc(sameYear ? D.long(s.date) : D.full(s.date))}</div>
      ${tags ? `<div class="su-tags">${tags}</div>` : ''}
    </div>`;
  }

  /* F.vol split into its number and unit ("10,215" + "kg", "318" + "t") */
  function volParts(kg){
    const txt = F.vol(kg);
    const i = txt.lastIndexOf(' ');
    return i > 0 ? {num: txt.slice(0, i), unit: txt.slice(i + 1)} : {num: txt, unit: ''};
  }
  /* the 4th tile: records when there are any; on first-time exercises a
     "First time" count instead of a zero; otherwise the exercise count */
  function fourthStat(st, firsts, exN){
    if(st.prs > 0) return {icon:'star', label: st.prs === 1 ? 'Record' : 'Records', n: st.prs, gold: true};
    if(firsts > 0) return {icon:'sparkle', label:'First time', n: firsts, unit: firsts === 1 ? 'exercise' : 'exercises', first: true};
    return {icon:'list', label: exN === 1 ? 'Exercise' : 'Exercises', n: exN};
  }

  function statsBlock(s, st, firsts){
    const ds = durSegs(st.dur);
    const vol = isNum(st.vol) ? st.vol : 0;
    let volCell;
    if(vol > 0){
      const vp = volParts(vol);
      /* count up only in plain kg/lb — the scaled "318 t" form would jump units mid-animation */
      const cu = vp.unit === U.u ? ` data-cu="${volDisp(vol)}"` : '';
      volCell = {label:'Volume', html:`<span${cu}>${esc(vp.num)}</span><small>${esc(vp.unit)}</small>`};
    }
    else if(st.reps > 0) volCell = {label:'Reps', html:`<span data-cu="${st.reps}">${esc(F.int(st.reps))}</span>`};
    else volCell = {label:'Volume', html:'—'};
    const f = fourthStat(st, firsts, s.ex.length);
    const cells = [
      {label:'Time', html: ds ? segsHtml(ds) : '—', sub: ds ? '' : 'Not timed'},
      volCell,
      {label:'Sets', html:`<span data-cu="${st.sets}">${esc(F.int(st.sets))}</span>`},
      {label: f.label, html:`<span data-cu="${f.n}">${esc(F.int(f.n))}</span>${f.unit ? `<small>${esc(f.unit)}</small>` : ''}`, cls: f.gold ? ' gold' : ''},
    ];
    const fun = funFact(vol);
    return `<div class="su-stats">${cells.map(c => `
      <div class="su-st${c.cls || ''}"><div class="su-sl">${esc(c.label)}</div><div class="su-sv num">${c.html}</div>${c.sub ? `<div class="su-ss">${esc(c.sub)}</div>` : ''}</div>`).join('')}
    </div>${fun ? `<p class="su-fun">That is about as heavy as <b>${esc(fun)}</b>.</p>` : ''}`;
  }

  /* records: gold, each with what it beat */
  function prSection(s, prs){
    if(!prs.length) return '';
    const order = new Map(); s.ex.forEach((e, i) => { if(!order.has(e.exId)) order.set(e.exId, i); });
    const groups = new Map();
    prs.forEach(r => { if(!groups.has(r.exId)) groups.set(r.exId, []); groups.get(r.exId).push(r); });
    const rows = Array.from(groups.keys()).sort((a, b) => (order.has(a) ? order.get(a) : 999) - (order.has(b) ? order.get(b) : 999)).map((exId) => {
      const type = Ex.type(exId);
      const recs = groups.get(exId).slice().sort((a, b) => prRank(a.kind) - prRank(b.kind));
      const b = Calc.bests(exId, s.start, s.id);
      return `<button class="su-pr" data-act="ex:open"${attrs({id: exId})}>
        <span class="su-pr-ic">${ic('star', 18)}</span>
        <span class="su-pr-main"><span class="su-pr-name">${esc(Ex.name(exId))}</span>
          ${recs.map(r => { const was = prWas(r, b); return `<span class="su-prk"><span class="su-prk-l">${esc(PR_LABEL[r.kind] || 'Record')}</span><b class="num">${esc(prValue(r, type))}</b>${was ? `<span class="su-prk-was num">was ${esc(was)}</span>` : ''}</span>`; }).join('')}</span>
        ${ic('chev-r', 18, 'su-pr-chev')}
      </button>`;
    }).join('');
    return `<div class="section">
      ${UI.sectionHd(groups.size === 1 ? 'New record' : plural(groups.size, 'new record'))}
      <div class="su-prs">${rows}</div>
    </div>`;
  }

  function muscleSection(s){
    let ml = null, fig = '';
    try{
      ml = muscleLoad(s);
      if(ml) fig = BodyMap.svg(ml.values, {h: window.innerWidth < 380 ? 128 : 144, label: 'Muscles worked: ' + ml.main.concat(ml.also.map(mu => ({m: mu}))).map(x => Ex.muscleName(x.m)).join(', ')});
    }catch(e){ logError(e, 'su.muscles'); fig = ''; }
    if(!ml || !fig) return '';
    const main = ml.main.slice(0, 5);
    const also = ml.also.slice(0, 4).map(mu => Ex.muscleName(mu).toLowerCase()).join(', ');
    return `<div class="section">
      ${UI.sectionHd('Muscles worked')}
      <div class="card su-mus">
        <div class="su-mus-fig">${fig}</div>
        <div class="su-mus-txt">
          ${main.length ? `<ul class="su-mus-list">${main.map(x => `<li><span class="ellipsis">${esc(Ex.muscleName(x.m))}</span><b class="num">${esc(plural(x.sets, 'set'))}</b></li>`).join('')}</ul>` : ''}
          ${also ? `<p class="su-mus-also">Also ${esc(also)}</p>` : ''}
        </div>
      </div>
    </div>`;
  }

  const feelCap = (r) => { const sel = FEELS.find(f => f.v === r); return sel ? 'Rated <b>' + esc(sel.l) + '</b> · tap again to clear' : 'Optional. It helps to spot good and bad days.'; };
  function feelSection(s){
    const r = ratingOf(s);
    const have = improvedList(s);
    const haveN = new Set(have.map(norm));
    const known = new Set(IMPROVED.map(o => norm(o.v)));
    const extras = [];
    have.forEach(x => { if(!known.has(norm(x)) && !extras.some(y => norm(y) === norm(x))) extras.push(x); });
    const chip = (v, icon, on) => `<button class="chip su-chip-b${on ? ' on' : ''}" data-act="su:improve"${attrs({v})} aria-pressed="${on}">${icon ? ic(icon) : ''}${esc(v)}</button>`;
    return `<div class="section">
      <div class="section-hd"><h2>How did it feel?</h2><span class="su-auto">${ic('check', 13)}Saves as you go</span></div>
      <div class="card su-reflect">
        <div class="su-feels${r ? ' has' : ''}" role="radiogroup" aria-label="How did it feel?">${FEELS.map(f => `
          <button class="su-feel${f.v === r ? ' on' : ''}" data-act="su:feel"${attrs({v: f.v})} role="radio" aria-checked="${f.v === r}" aria-label="${esc(f.l)}"><span class="su-emo">${f.e}</span><span class="su-fl">${esc(f.l)}</span></button>`).join('')}
        </div>
        <p class="su-feel-cap" id="su-feel-cap">${feelCap(r)}</p>
        <div class="su-sub-hd">What improved?</div>
        <div class="chips wrap-chips su-chips">
          ${IMPROVED.map(o => chip(o.v, o.icon, haveN.has(norm(o.v)))).join('')}
          ${extras.map(x => chip(x, 'check', true)).join('')}
        </div>
        <label class="su-sub-hd" for="su-notes">Notes</label>
        <textarea id="su-notes" class="input su-notes" data-input="su:notes" data-change="su:notesDone" maxlength="2000" rows="3" placeholder="Energy, sleep, anything to remember next time">${esc(s.notes || '')}</textarea>
      </div>
    </div>`;
  }

  function exSection(s, prs, cmps){
    const prBy = new Map();
    prs.forEach(r => { if(!prBy.has(r.exId)) prBy.set(r.exId, []); prBy.get(r.exId).push(r); });
    const rows = s.ex.map((e, i) => {
      const type = Ex.type(e.exId);
      const work = workSets(e);
      const warm = (e.sets || []).filter(x => !Calc.isWork(x)).length;
      const best = Calc.best(work, type);
      const sub = work.length
        ? `${plural(work.length, 'set')} · best <b>${esc(F.set(best, type))}</b>`
        : (warm ? plural(warm, 'warm-up set') : 'No completed sets');
      const recs = prBy.get(e.exId);
      let right = '';
      if(recs){
        /* a record row says what improved — never a decline arrow next to a record */
        const pd = prDelta(s, e.exId, recs);
        right = `<span class="su-ex-r"><span class="su-delta pr">${ic('star')}${esc(pd.label)}</span><span class="su-vs">${esc(pd.sub)}</span></span>`;
      } else if(cmps[i]){
        const cmp = cmps[i];
        const cls = cmp.dir === 'new' ? 'new' : cmp.dir > 0 ? 'up' : cmp.dir < 0 ? 'down' : 'flat';
        const arrow = cmp.dir === 'new' ? ic('sparkle') : cmp.dir > 0 ? ic('arrow-up') : cmp.dir < 0 ? ic('arrow-down') : '';
        right = `<span class="su-ex-r"><span class="su-delta ${cls}">${arrow}${esc(cmp.label)}</span>${cmp.vs ? `<span class="su-vs num">${esc(cmp.vs)}</span>` : ''}</span>`;
      }
      return `<button class="lrow su-ex" data-act="ex:open"${attrs({id: e.exId})}>
        <span class="su-idx num">${i + 1}</span>
        <span class="lr-main"><span class="lr-title">${esc(Ex.name(e.exId))}</span><span class="lr-sub">${sub}</span></span>
        ${right}
      </button>`;
    }).join('');
    return `<div class="section">
      ${UI.sectionHd('Exercises')}
      ${s.ex.length ? `<div class="list su-exlist">${rows}</div>` : `<div class="card su-none">${UI.empty({icon:'dumbbell', title:'No exercises logged', text:'This workout has no completed sets.'})}</div>`}
    </div>`;
  }

  function tplInner(s){
    if(tplDone && tplDone.sid === s.id){
      const t = Tpl.get(tplDone.tplId);
      if(t) return `<div class="section"><div class="card su-tpl done">
        <div class="su-tpl-hd"><span class="su-tpl-ic ok">${ic('check')}</span>
          <div class="grow"><div class="su-tpl-t">Routine updated</div><div class="su-tpl-s"><b>${esc(t.name)}</b> now includes today’s changes.</div></div>
          <button class="btn ghost sm" data-act="su:tplUndo">Undo</button></div>
      </div></div>`;
    }
    if(tplDismissed.has(s.id)) return '';
    const a = analyzeTpl(s, !!(cur && cur.edited));
    if(!a) return '';
    const item = (c) => {
      if(c.k === 'add') return `<li><span class="ci">${ic('plus')}</span><span class="grow">Add <b>${esc(Ex.name(c.exId))}</b> · ${esc(plural(c.n || 3, 'set'))}</span></li>`;
      if(c.k === 'swap') return `<li><span class="ci">${ic('swap')}</span><span class="grow">Swap <b>${esc(Ex.name(c.from))}</b> for <b>${esc(Ex.name(c.to))}</b></span></li>`;
      return `<li><span class="ci">${ic('layers')}</span><span class="grow"><b>${esc(Ex.name(c.exId))}</b>: ${c.from} → ${esc(plural(c.to, 'set'))}</span></li>`;
    };
    return `<div class="section"><div class="card su-tpl">
      <div class="su-tpl-hd"><span class="su-tpl-ic">${ic('refresh')}</span>
        <div class="grow"><div class="su-tpl-t">Update your routine?</div><div class="su-tpl-s">You changed <b>${esc(a.t.name)}</b> today. Keep ${a.changes.length === 1 ? 'this change' : 'these changes'} for next time?</div></div></div>
      <ul class="su-chg">${a.changes.map(item).join('')}</ul>
      <div class="su-tpl-btns">
        <button class="btn ghost su-tpl-keep" data-act="su:tplKeep">Keep as is</button>
        <button class="btn tinted su-tpl-go" data-act="su:tplUpdate"><span class="ellipsis">Update routine</span></button>
      </div>
    </div></div>`;
  }

  /* what the plan says comes next (the week itself is told by the tree at the top) */
  function nextSection(){
    let un = null;
    try{ un = Plan.upNext(); }catch(e){ un = null; }
    let title = '', sub = '', icon = 'arrow-r';
    if(un && un.tpl){
      let when = '';
      if(un.reason === 'rotation') when = 'Next in your rotation';
      else if(un.reason === 'start') when = 'Day 1 of your plan';
      else if(un.day && un.day.key){
        const dd = D.diff(un.day.key, D.today());
        const wd = D.fmt(un.day.key, {weekday:'long'});
        when = un.reason === 'missed' ? 'Planned for ' + wd : dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : wd;
      }
      title = un.tpl.name; sub = when;
    } else if(un && un.reason === 'weekDone'){
      title = 'Every planned workout is done'; sub = 'Rest is part of training'; icon = 'calendar-check';
    }
    if(!title) return '';
    return `<div class="section">
      ${UI.sectionHd('Up next')}
      <div class="list"><div class="lrow su-nextrow"><span class="lr-icon">${ic(icon)}</span><span class="lr-main"><span class="lr-title">${esc(title)}</span>${sub ? `<span class="lr-sub">${esc(sub)}</span>` : ''}</span></div></div>
    </div>`;
  }

  function notFound(){
    return UI.hdr({title:'Summary', back:true}) + UI.empty({icon:'history', title:'Workout not found', text:'It may have been deleted. Your other workouts are safe in the log.', cta:{label:'Go to the forest', act:'nav:tab', data:{tab:'home'}}});
  }

  /* the growth moment plays once per workout and app run, never after an edit, never with reduced motion */
  const isLive = (s, edited) => !edited && !seen.has(s.id) && !reduced();

  function render(p){
    p = p || {};
    const s = getSession(p.id);
    if(!s){ cur = null; return notFound(); }
    const edited = !!p.edited;
    cur = {id: s.id, edited};
    const st = Calc.sstats(s);
    const prs = prsOf(s);
    const cmps = s.ex.map(e => compare(s, e));
    const firsts = firstCount(s, cmps);
    const m = momentOf(s, p);
    const live = isLive(s, edited);
    /* "up next" is about now — skip it after editing a workout from an earlier week */
    const showNext = !edited || (s.date || '') >= D.weekStart(D.today());
    const cls = ['su'];
    if(live) cls.push('su-live');
    if(live && m.g && m.g.grew) cls.push('su-grew');
    if(edited) cls.push('su-edit');
    if(!hasForest()) cls.push('su-noscene');
    return `<div class="${cls.join(' ')}">
      ${topBlock(m)}
      <div class="su-log">
        ${logHead(s)}
        ${statsBlock(s, st, firsts)}
        ${prSection(s, prs)}
        ${muscleSection(s)}
        ${feelSection(s)}
        ${exSection(s, prs, cmps)}
        <div id="su-tpl">${tplInner(s)}</div>
        ${showNext ? nextSection() : ''}
      </div>
      <div class="su-spacer"></div>
    </div>`;
  }

  /* ------------------------------------------------------------------
     the forest scene: the week before this workout → the tree grows → the rest settles
     ------------------------------------------------------------------ */
  /* scene options for one moment of the story: 'before' the workout, 'grown' (only the week tree moved), 'after' (now) */
  function sceneState(m, when){
    const o = Grove.opts({motion: reduced() ? 'off' : 'full'});
    const g = m.g;
    if(when === 'after' || !g) return o;
    const stage = when === 'before' ? g.fromStage : g.toStage;
    o.weeks = o.weeks.map(w => (w.key === g.weekKey ? Object.assign({}, w, {stage, full: stage === 4, bloom: Math.min(w.bloom, m.bloomBefore)}) : w));
    if(g.levelBefore) o.level = g.levelBefore.n;
    o.wildlife = o.wildlife.filter(id => !m.animals.some(a => a.id === id));
    return o;
  }
  const sceneSig = (o) => JSON.stringify([o.level, o.wildlife, o.weeks]);
  function later(ms, fn){ const id = setTimeout(() => { timers = timers.filter(x => x !== id); fn(); }, ms); timers.push(id); return id; }
  function destroyScene(){
    timers.forEach(clearTimeout); timers = [];
    if(ghostUrl){ try{ URL.revokeObjectURL(ghostUrl); }catch(e){} ghostUrl = ''; }
    const c = scene; scene = null;
    if(c){ try{ c.destroy(); }catch(e){ logError(e, 'su.destroy'); } }
  }
  function noScene(root){ const el = root.querySelector('.su'); if(el){ el.classList.add('su-noscene'); el.classList.remove('su-grew'); } }
  function mountScene(root, m, live){
    const slot = root.querySelector('#su-art');
    if(!slot) return;
    if(!hasForest()){ noScene(root); return; }
    try{
      const host = document.createElement('div');
      host.className = 'su-art-in';
      slot.appendChild(host);
      scene = Forest.mount(host, sceneState(m, live ? 'before' : 'after'));
    }catch(e){ logError(e, 'su.forest'); destroyScene(); slot.textContent = ''; noScene(root); return; }
    if(live) play(scene, m);
  }
  /* one tree grows; a new oak stage, new blossoms or a new animal then fade in — nothing else moves */
  function play(c, m){
    const g = m.g;
    later(GROW_AT, () => {
      if(scene !== c) return;
      let p = null;
      if(g && g.grew){ try{ p = c.grow(g.weekKey, g.fromStage, g.toStage); }catch(e){ logError(e, 'su.grow'); } }
      Promise.resolve(p).then(() => settle(c, m), (e) => { logError(e, 'su.grow'); settle(c, m); });
    });
  }
  function settle(c, m){
    if(scene !== c) return;
    let fin;
    try{ fin = sceneState(m, 'after'); if(sceneSig(fin) === sceneSig(sceneState(m, 'grown'))) return; }
    catch(e){ logError(e, 'su.settle'); return; }
    const swap = () => { if(scene === c){ try{ c.update(fin); }catch(e){ logError(e, 'su.settle'); } } };
    const slot = c.el && c.el.parentNode;
    let shot;
    try{ shot = slot ? c.toPNG() : Promise.reject(new Error('no slot')); }catch(e){ shot = Promise.reject(e); }
    /* cross-fade: a still of the scene as it is lies on top while the scene underneath is redrawn */
    shot.then((blob) => {
      if(scene !== c) return;
      const url = URL.createObjectURL(blob);
      ghostUrl = url;
      const img = new Image();
      img.className = 'su-ghost'; img.alt = '';
      img.onload = () => {
        if(scene !== c) return;
        slot.appendChild(img);
        swap();
        requestAnimationFrame(() => requestAnimationFrame(() => img.classList.add('su-out')));
        later(800, () => { img.remove(); if(ghostUrl === url){ URL.revokeObjectURL(url); ghostUrl = ''; } });
      };
      img.onerror = swap;
      img.src = url;
    }, swap);
  }
  /* the sky moves on while the screen is open */
  Theme.on(() => { if(scene){ try{ scene.update({sky: Theme.sky(), season: S.settings.accent || 'evergreen'}); }catch(e){ logError(e, 'su.sky'); } } });

  /* ------------------------------------------------------------------
     mount / unmount
     ------------------------------------------------------------------ */
  function mountBar(s){
    removeBar();
    const host = document.getElementById('app') || document.body;
    const bar = document.createElement('div');
    bar.className = 'su-bar'; bar.id = 'su-bar';
    bar.innerHTML = `<div class="su-bar-in"><button class="btn su-share-b" data-act="su:share"${attrs({id: s.id})}>${ic('share')}Share</button><button class="btn primary su-done-b" data-act="su:done">Done</button></div>`;
    host.appendChild(bar);
  }
  function removeBar(){ const b = document.getElementById('su-bar'); if(b) b.remove(); }

  function countUp(root, delay){
    if(reduced() || typeof requestAnimationFrame !== 'function') return;
    $$('[data-cu]', root).forEach((el, i) => {
      const target = parseFloat(el.dataset.cu);
      if(!isNum(target) || target <= 0) return;
      const final = el.textContent;
      const fmt = (v) => F.int(v);
      const t0 = performance.now() + delay + i * 60, dur = 700;
      el.textContent = fmt(0);
      const step = (now) => {
        if(!el.isConnected) return;
        const p = clamp((now - t0) / dur, 0, 1);
        if(p >= 1){ el.textContent = final; return; }
        el.textContent = fmt(target * (1 - Math.pow(1 - p, 3)));
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function mount(root, p){
    p = p || {};
    const s = getSession(p.id);
    if(!s) return;
    mountBar(s);
    document.body.classList.add('su-on');
    const live = isLive(s, !!p.edited);
    seen.add(s.id);
    let m = null;
    try{ m = momentOf(s, p); }catch(e){ logError(e, 'su.moment'); }
    destroyScene();
    if(m) mountScene(root, m, live); else noScene(root);
    /* the numbers come in after the line (same delays as --su-d in the css) */
    if(live){ const su = root.querySelector('.su'); countUp(root, (su && su.classList.contains('su-noscene') ? 100 : m && m.g && m.g.grew ? 1500 : 400) + 450); }
    /* pre-render the share image so the Share tap can share synchronously (after the growth, so nothing stutters) */
    clearTimeout(preTimer);
    preTimer = setTimeout(() => { preTimer = null; if(cur && cur.id === s.id) ShareCard.prerender(s.id); }, live ? 4000 : 1000);
  }

  function unmount(){
    if(notesDirty) notesCommit.flush();
    clearTimeout(preTimer); preTimer = null;
    destroyScene();
    removeBar();
    document.body.classList.remove('su-on');
    cur = null;
  }

  Router.register('summary', {tab:null, full:true, render, mount, unmount});

  /* ------------------------------------------------------------------
     DOM patches (never re-render the screen while the user may type)
     ------------------------------------------------------------------ */
  function patchFeel(s){
    const r = ratingOf(s);
    const wrap = $('#view .su-feels'); if(!wrap) return;
    wrap.classList.toggle('has', r > 0);
    $$('.su-feel', wrap).forEach(b => { const on = +b.dataset.v === r; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
    const cap = $('#su-feel-cap');
    if(cap) cap.innerHTML = feelCap(r);
  }
  function patchTpl(s){ const el = $('#su-tpl'); if(el) el.innerHTML = tplInner(s); }
  /* restore the routine as it was before "Update routine" (only if nobody changed it since) */
  function undoTpl(rec){
    if(!rec || rec.undone) return;
    rec.undone = true;
    const t = Tpl.get(rec.tplId);
    const intact = !!t && t.ex === rec.applied;
    if(intact){ t.ex = rec.prev; Store.commit(); }
    if(tplDone === rec) tplDone = null;
    const s = curSession();
    if(s && s.id === rec.sid) patchTpl(s);
    UI.toast(intact ? 'Routine restored' : 'The routine was changed since — nothing to undo', intact ? {} : {type:'err'});
  }

  /* ------------------------------------------------------------------
     actions
     ------------------------------------------------------------------ */
  Act.on({
    /* after a fresh workout → Home; after editing one → back to where the edit started
       (the session in the log, or Home when edited from this summary) */
    'su:done': () => {
      if(notesDirty) notesCommit.flush();
      const below = Router.routes().slice(-2, -1)[0];
      if(cur && cur.edited && below && (below.name === 'session' || below.name === 'history')) Router.back(); else Router.tab('home');
    },
    'su:share': (el) => {
      const id = el.dataset.id || (cur && cur.id);
      if(notesDirty) notesCommit.flush();
      return ShareCard.session(id);
    },
    'su:feel': (el) => {
      const s = curSession(); if(!s) return;
      const v = clamp(parseInt(el.dataset.v, 10) || 0, 0, 5);
      s.rating = ratingOf(s) === v ? 0 : v;
      Store.commit();
      patchFeel(s);
      haptic(8);
    },
    'su:improve': (el) => {
      const s = curSession(); if(!s) return;
      const v = String(el.dataset.v || '');
      if(!v) return;
      const list = improvedList(s);
      const has = list.some(x => norm(x) === norm(v));
      s.improved = has ? list.filter(x => norm(x) !== norm(v)) : list.concat([v]);
      Store.commit();
      el.classList.toggle('on', !has);
      el.setAttribute('aria-pressed', String(!has));
      haptic(8);
    },
    'su:notes': (el) => {
      const s = curSession(); if(!s) return;
      s.notes = String(el.value || '').slice(0, 2000);   /* in memory at once — a backgrounded app flushes S */
      notesDirty = true;
      notesCommit();
    },
    'su:notesDone': (el) => {
      const s = curSession(); if(!s) return;
      let v = String(el.value || '').slice(0, 2000);
      if(!v.trim()) v = '';                       /* whitespace-only notes are no notes */
      if(v !== (s.notes || '')){ s.notes = v; notesDirty = true; }
      if(notesDirty) notesCommit.flush();
    },
    'su:tplUpdate': () => {
      const s = curSession(); if(!s) return;
      const a = analyzeTpl(s, !!(cur && cur.edited)); if(!a) return;
      const rec = {sid: s.id, tplId: a.t.id, prev: deepClone(a.t.ex), applied: a.newEx};
      a.t.ex = a.newEx;
      Store.commit();
      tplDone = rec;
      patchTpl(s);
      haptic(12);
      /* the toast's Undo keeps working after leaving the summary */
      UI.toast(a.t.name + ' updated', {type:'ok', action:{label:'Undo', fn: () => undoTpl(rec)}});
    },
    'su:tplUndo': () => { if(tplDone) undoTpl(tplDone); },
    'su:tplKeep': () => {
      const s = curSession(); if(!s) return;
      tplDismissed.add(s.id);
      const el = $('#su-tpl .su-tpl');
      if(el){ el.classList.add('su-out'); setTimeout(() => patchTpl(s), 220); } else patchTpl(s);
    },
    'su:more': async () => {
      const s = curSession(); if(!s) return;
      const canEdit = typeof Workout.edit === 'function';
      const opts = [];
      if(canEdit) opts.push({value:'edit', label:'Edit workout', sub:'Fix weights, reps or exercises', icon:'edit'});
      opts.push({value:'image', label:'Save image', sub:'Download the share card', icon:'download'});
      opts.push({value:'text', label:'Share as text', sub:'Sets and numbers as plain text', icon:'note'});
      const v = await UI.choose({title: sName(s), options: opts});
      if(v === 'edit'){ if(notesDirty) notesCommit.flush(); Workout.edit(s.id); }
      else if(v === 'image') saveImage(s.id);
      else if(v === 'text') Files.shareText(textSummary(s), shareTitle(s));
    },
    /* share preview sheet: every action that completes closes the sheet (its toast confirms it) */
    'su:cardShare': (el) => {
      const s = getSession(el.dataset.id); if(!s) return;
      const c = cacheGet(s);
      const p = c ? shareNow(c, s) : prerender(s.id).then(e => shareNow(e, s));
      return p.then(closeIfDone);
    },
    'su:cardSave': (el) => saveImage(el.dataset.id).then(closeIfDone),
    'su:cardText': (el) => {
      const s = getSession(el.dataset.id); if(!s) return;
      return Files.shareText(textSummary(s), shareTitle(s)).then(closeIfDone);
    },
    'su:cardCopy': async (el) => {
      const s = getSession(el.dataset.id); if(!s) return;
      const ok = await Files.copy(textSummary(s));
      UI.toast(ok ? 'Copied to clipboard' : 'Could not copy', {type: ok ? 'ok' : 'err'});
      if(ok) closePreview();
    },
  });

  /* =====================================================================
     SHARE CARD — 1080×1350 PNG (4:5): the forest as it is now on top, the numbers under it.
     Colours are the page's own tokens, so the card is in the light of the hour like the app.
     Order of fallbacks: card with the scene → the same card with a plain sky → text.
     ===================================================================== */
  const CW = 1080, CH = 1350, CM = 72, SCENE_H = 580, LAP = 46;
  const CFONT = '"National Park", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const cf = (w, px) => `${w} ${Math.round(px)}px ${CFONT}`;
  const cache = new Map();          /* sid → {sid, sig, name, blob, file, promise} (max 3) */
  let busy = false;

  /* the page's colour tokens as canvas colours */
  function cardTokens(){
    const root = document.documentElement;
    let cs = null;
    try{ cs = getComputedStyle(root); }catch(e){ cs = null; }
    const dark = root.getAttribute('data-theme') !== 'light';
    const ink = dark ? '#fff' : '#000', paper = dark ? '#000' : '#fff';
    const get = (name, fb) => { const v = cs ? String(cs.getPropertyValue(name) || '').trim() : ''; return v || fb; };
    return {bg: get('--bg', paper), surface: get('--surface', paper), line: get('--border-2', ink), text: get('--text', ink), text2: get('--text-2', ink),
            text3: get('--text-3', ink), accent: get('--accent-ink', ink), sun: get('--sun-ink', ink), sky1: get('--sky-1', paper), sky2: get('--sky-2', paper)};
  }
  function rrPath(p, x, y, w, h, r){
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    p.moveTo(x + r, y); p.arcTo(x + w, y, x + w, y + h, r); p.arcTo(x + w, y + h, x, y + h, r); p.arcTo(x, y + h, x, y, r); p.arcTo(x, y, x + w, y, r); p.closePath();
  }
  function rr(ctx, x, y, w, h, r){ ctx.beginPath(); rrPath(ctx, x, y, w, h, r); }
  /* draw one of the app's 24×24 line icons (ICON_PATHS) onto the canvas */
  function drawIcon(ctx, name, x, y, size, color, lw){
    const src = (typeof ICON_PATHS !== 'undefined' && ICON_PATHS[name]) || '';
    if(!src || typeof Path2D === 'undefined') return;
    ctx.save();
    ctx.translate(x, y); ctx.scale(size / 24, size / 24);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const re = /<(path|circle|rect|ellipse)\b([^>]*?)\/?>/g;
    let m;
    while((m = re.exec(src))){
      const a = {};
      m[2].replace(/([\w-]+)="([^"]*)"/g, (_, k, v) => { a[k] = v; return ''; });
      let p;
      if(m[1] === 'path'){ if(!a.d) continue; p = new Path2D(a.d); }
      else { p = new Path2D(); if(m[1] === 'circle') p.arc(+a.cx, +a.cy, +a.r, 0, Math.PI * 2); else if(m[1] === 'ellipse') p.ellipse(+a.cx, +a.cy, +a.rx, +a.ry, 0, 0, Math.PI * 2); else rrPath(p, +a.x, +a.y, +a.width, +a.height, +(a.rx || 0)); }
      ctx.lineWidth = a['stroke-width'] ? +a['stroke-width'] : (lw || 2);
      if(a.fill && a.fill !== 'none') ctx.fill(p);
      if(a.stroke !== 'none') ctx.stroke(p);
    }
    ctx.restore();
  }
  function textW(ctx, t, track){ const n = Array.from(t).length; return ctx.measureText(t).width + (track ? track * Math.max(0, n - 1) : 0); }
  /* truncate with an ellipsis to fit maxW */
  function fit(ctx, text, maxW, track){
    text = String(text == null ? '' : text);
    if(textW(ctx, text, track) <= maxW) return text;
    const ch = Array.from(text);
    let lo = 0, hi = ch.length;
    while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(textW(ctx, ch.slice(0, mid).join('').trimEnd() + '…', track) <= maxW) lo = mid; else hi = mid - 1; }
    return lo ? ch.slice(0, lo).join('').trimEnd() + '…' : '…';
  }
  /* greedy word wrap to at most maxLines (last line ellipsized) */
  function wrap(ctx, text, maxW, maxLines){
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for(let i = 0; i < words.length; i++){
      const t = line ? line + ' ' + words[i] : words[i];
      if(ctx.measureText(t).width <= maxW || !line){ line = t; continue; }
      lines.push(line); line = words[i];
      if(lines.length === maxLines - 1){ line = words.slice(i).join(' '); break; }
    }
    if(line) lines.push(line);
    return lines.slice(0, maxLines).map(l => fit(ctx, l, maxW));
  }
  /* letter-spaced text (canvas letterSpacing is not everywhere yet) */
  function tracked(ctx, text, x, y, track, align){
    const ch = Array.from(String(text));
    const ws = ch.map(c => ctx.measureText(c).width);
    const total = sum(ws) + track * Math.max(0, ch.length - 1);
    let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
    const prev = ctx.textAlign; ctx.textAlign = 'left';
    ch.forEach((c, i) => { ctx.fillText(c, cx, y); cx += ws[i] + track; });
    ctx.textAlign = prev;
    return total;
  }
  /* rich value: [[text, isUnit]] — numbers big, units small and lighter; shrinks to fit */
  function drawSegs(ctx, segs, x, y, maxW, color, unitColor, size){
    const measure = (sz) => { let w = 0; segs.forEach(([t, u]) => { ctx.font = cf(u ? 700 : 800, u ? sz * 0.5 : sz); w += ctx.measureText(t).width; }); return w; };
    let sz = size;
    while(sz > 26 && measure(sz) > maxW) sz -= 2;
    let cx = x;
    segs.forEach(([t, u]) => {
      ctx.font = cf(u ? 700 : 800, u ? sz * 0.5 : sz);
      ctx.fillStyle = u ? unitColor : color;
      ctx.fillText(t, cx, y);
      cx += ctx.measureText(t).width;
    });
  }
  function hline(ctx, x1, x2, y, color){ ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); }

  function cardCells(st, firsts, exN){
    const ds = durSegs(st.dur);
    const vol = isNum(st.vol) ? st.vol : 0;
    let v;
    if(vol > 0){ const vp = volParts(vol); v = {label:'Volume', segs:[[vp.num], [' ' + vp.unit, 1]]}; }
    else if(st.reps > 0) v = {label:'Reps', segs:[[F.int(st.reps)]]};
    else v = {label:'Volume', segs:[['—']]};
    const exCell = {label: exN === 1 ? 'Exercise' : 'Exercises', segs:[[String(exN)]]};
    let f = fourthStat(st, firsts, exN);
    /* no duration → the first tile already shows the exercise count */
    if(!ds && !f.gold && !f.first) f = (vol > 0 && st.reps > 0) ? {label:'Reps', n: st.reps} : {label:'Records', n: 0};
    return [
      ds ? {label:'Time', segs: ds} : exCell,
      v,
      {label:'Sets', segs:[[F.int(st.sets)]]},
      {label: f.first ? 'New' : f.label, segs:[[F.int(f.n)]], gold: !!f.gold},
    ];
  }

  /* img = the forest (1080×580) or null → a plain sky in its place */
  function drawCard(s, img){
    if(typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const ctx = cv.getContext && cv.getContext('2d');
    if(!ctx) return null;
    const T = cardTokens();
    const st = Calc.sstats(s);
    const prEx = new Set(prsOf(s).map(r => r.exId));
    const firsts = firstCount(s);
    const W = CW, H = CH, M = CM, IW = W - 2 * M;

    /* top: the forest */
    if(img) ctx.drawImage(img, 0, 0, W, SCENE_H);
    else {
      const sky = ctx.createLinearGradient(0, 0, 0, SCENE_H);
      sky.addColorStop(0, T.sky1); sky.addColorStop(1, T.sky2);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, SCENE_H);
      ctx.save(); ctx.globalAlpha = 0.5; drawIcon(ctx, 'trees', W / 2 - 110, SCENE_H / 2 - 130, 220, T.bg, 1.4); ctx.restore();
    }

    /* the sheet of numbers laps over it, like the sheets in the app */
    const y0 = SCENE_H - LAP;
    ctx.fillStyle = T.bg;
    rr(ctx, 0, y0, W, H - y0 + LAP * 2, LAP); ctx.fill();

    /* eyebrow + name */
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    let y = y0 + 84;
    ctx.font = cf(800, 25); ctx.fillStyle = T.accent;
    tracked(ctx, fit(ctx, ((s.bonus ? 'Light session' : 'Workout ' + F.int(sessionNo(s))) + ' · ' + D.full(s.date)).toUpperCase(), IW, 3), M, y, 3);
    const name = sName(s);
    let size = 76;
    ctx.font = cf(800, size);
    let lines = [name];
    if(ctx.measureText(name).width > IW){
      size = 62; ctx.font = cf(800, size);
      if(ctx.measureText(name).width > IW) lines = wrap(ctx, name, IW, 2);
    }
    ctx.fillStyle = T.text;
    lines.forEach((ln, i) => { y += i ? Math.round(size * 1.08) : Math.round(size * 1.12); ctx.fillText(ln, M, y); });

    /* the four numbers, one strip */
    const py = y + 40, PH = 146, cw = IW / 4;
    rr(ctx, M, py, IW, PH, 30);
    ctx.fillStyle = T.surface; ctx.fill();
    ctx.strokeStyle = T.line; ctx.lineWidth = 2; ctx.stroke();
    const list = s.ex.map(e => { const t = Ex.type(e.exId); const best = Calc.best(workSets(e), t); return best ? {name: Ex.name(e.exId), best: F.set(best, t), pr: prEx.has(e.exId)} : null; }).filter(Boolean);
    cardCells(st, firsts, list.length).forEach((c, i) => {
      const x = M + i * cw + 28;
      if(i){ ctx.strokeStyle = T.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(M + i * cw, py + 30); ctx.lineTo(M + i * cw, py + PH - 30); ctx.stroke(); }
      ctx.font = cf(700, 21); ctx.fillStyle = c.gold ? T.sun : T.text3;
      tracked(ctx, c.label.toUpperCase(), x, py + 50, 2.5);
      drawSegs(ctx, c.segs, x, py + 110, cw - 44, c.gold ? T.sun : T.text, c.gold ? T.sun : T.text2, 50);
    });

    /* exercises: name · best set, a star on records */
    const footY = H - 104, RH = 53;
    let ry = py + PH + 24;
    const maxRows = clamp(Math.floor((footY - 6 - ry) / RH), 1, 8);
    const shown = list.length > maxRows ? list.slice(0, maxRows - 1) : list;
    const more = list.length - shown.length;
    ctx.textBaseline = 'middle';
    if(!list.length){
      ctx.font = cf(600, 30); ctx.fillStyle = T.text3;
      ctx.fillText('No completed sets', M, ry + RH / 2);
    }
    shown.forEach((x, i) => {
      const mid = ry + RH / 2;
      if(i) hline(ctx, M, W - M, ry, T.line);
      ctx.font = cf(700, 28);
      const rt = fit(ctx, x.best, IW * 0.44);
      const rw = ctx.measureText(rt).width;
      ctx.fillStyle = x.pr ? T.sun : T.text2; ctx.textAlign = 'right';
      ctx.fillText(rt, W - M, mid + 1);
      ctx.textAlign = 'left';
      let starW = 0;
      if(x.pr){ drawIcon(ctx, 'star', W - M - rw - 40, mid - 14, 28, T.sun, 2); starW = 48; }
      ctx.font = cf(600, 30); ctx.fillStyle = T.text;
      ctx.fillText(fit(ctx, x.name, IW - rw - starW - 30), M, mid + 1);
      ry += RH;
    });
    if(more > 0){
      hline(ctx, M, W - M, ry, T.line);
      ctx.font = cf(600, 27); ctx.fillStyle = T.text3;
      ctx.fillText('+ ' + plural(more, 'more exercise'), M, ry + RH / 2 + 1);
    }

    /* footer: the app, and how far the oak has come */
    hline(ctx, M, W - M, footY, T.line);
    const fy = footY + 54;
    drawIcon(ctx, 'tree', M, fy - 17, 34, T.accent, 2.2);
    ctx.font = cf(700, 26); ctx.fillStyle = T.text2;
    const left = APP_NAME || 'Gym Log';
    ctx.fillText(left, M + 46, fy + 1);
    let right = '';
    try{ if(hasGrove()){ const lv = Grove.level(); right = lv.name + ' · ' + plural(lv.workouts, 'workout'); } }catch(e){ right = ''; }
    if(right){
      ctx.textAlign = 'right'; ctx.font = cf(600, 26); ctx.fillStyle = T.text3;
      ctx.fillText(fit(ctx, right, IW - ctx.measureText(left).width - 110), W - M, fy + 1);
      ctx.textAlign = 'left';
    }
    return cv;
  }

  function safeDraw(s, img){ try{ return drawCard(s, img || null); }catch(e){ logError(e, 'su.card'); return null; } }
  function toBlob(cv){
    return new Promise((resolve) => {
      try{
        if(cv.toBlob){ cv.toBlob(b => resolve(b || null), 'image/png'); return; }
        const url = cv.toDataURL('image/png');
        const bin = atob(url.split(',')[1] || '');
        const arr = new Uint8Array(bin.length);
        for(let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        resolve(new Blob([arr], {type:'image/png'}));
      }catch(e){ resolve(null); }
    });
  }
  function blobImage(blob){
    if(typeof createImageBitmap === 'function') return createImageBitmap(blob);
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }
  /* the forest as it is now, as a still picture: an off-screen scene, controller.toPNG, then gone.
     Resolves an image (ImageBitmap or <img>) or null when the forest cannot be drawn here. */
  function sceneShot(pw, ph){
    if(!hasForest()) return Promise.resolve(null);
    let host = null, c = null;
    const done = () => { try{ if(c) c.destroy(); }catch(e){} c = null; if(host){ host.remove(); host = null; } };
    try{
      host = document.createElement('div');
      host.className = 'su-shot'; host.setAttribute('aria-hidden', 'true');
      host.style.height = Math.round(390 * ph / pw) + 'px';
      document.body.appendChild(host);
      c = Forest.mount(host, Grove.opts({motion:'off'}));
      return Promise.resolve(c.toPNG(pw, ph)).then(blobImage).then((img) => { done(); return img; }, (e) => { done(); logError(e, 'su.scenePng'); return null; });
    }catch(e){ done(); logError(e, 'su.scenePng'); return Promise.resolve(null); }
  }
  function fontsReady(){
    try{ if(document.fonts && document.fonts.load) return document.fonts.load('800 40px "National Park"').then(() => null, () => null); }catch(e){}
    return Promise.resolve(null);
  }
  /* → Promise<Blob|null>: the card with the forest, else the card with a plain sky */
  async function renderCard(s){
    await fontsReady();
    const img = await sceneShot(CW, SCENE_H);
    let blob = null;
    if(img){
      const cv = safeDraw(s, img);
      blob = cv ? await toBlob(cv) : null;
      if(img.close){ try{ img.close(); }catch(e){} }
    }
    if(!blob){ const cv = safeDraw(s, null); blob = cv ? await toBlob(cv) : null; }
    return blob;
  }
  function sigOf(s){
    let lv = 0;
    try{ if(hasGrove()) lv = Grove.level().n; }catch(e){ lv = 0; }
    return JSON.stringify([s.name, s.date, s.start, s.end, s.dur, !!s.bonus, s.ex, U.u, Theme.phase, S.settings && S.settings.accent, lv]);
  }
  function fileName(s){ return 'gymlog-' + slug(sName(s)) + '-' + (s.date || D.today()) + '.png'; }
  function shareTitle(s){ return sName(s) + ' · ' + D.full(s.date); }
  /* a ready (rendered + encoded) cache entry for this exact session content, or null — synchronous */
  function cacheGet(s){
    const c = cache.get(s.id);
    return (c && c.blob && c.sig === sigOf(s)) ? c : null;
  }
  function prerender(id){
    const s = getSession(id);
    if(!s) return Promise.resolve(null);
    const sig = sigOf(s);
    const hit = cache.get(s.id);
    if(hit && hit.sig === sig) return hit.blob ? Promise.resolve(hit) : hit.promise;
    const entry = {sid: s.id, sig, name: fileName(s), blob: null, file: null, promise: null};
    entry.promise = renderCard(s).then((blob) => {
      if(!blob){ if(cache.get(s.id) === entry) cache.delete(s.id); return null; }
      entry.blob = blob;
      try{ entry.file = new File([blob], entry.name, {type:'image/png'}); }catch(e){ entry.file = null; }
      return entry;
    }).catch(e => { logError(e, 'su.prerender'); if(cache.get(s.id) === entry) cache.delete(s.id); return null; });
    cache.delete(s.id); cache.set(s.id, entry);
    while(cache.size > 3) cache.delete(cache.keys().next().value);
    return entry.promise;
  }

  /* Share an encoded card. MUST be entered synchronously from a tap so
     navigator.share keeps the user gesture. Order: share file → download → text. */
  function shareNow(entry, s){
    if(busy) return Promise.resolve('busy');
    if(entry && entry.file && navigator.share && navigator.canShare){
      let can = false;
      try{ can = navigator.canShare({files: [entry.file]}); }catch(e){ can = false; }
      if(can){
        busy = true;
        return navigator.share({files: [entry.file], title: shareTitle(s)})
          .then(() => 'shared', (e) => (e && e.name === 'AbortError') ? 'cancelled' : fallback(entry, s))
          .finally(() => { busy = false; });
      }
    }
    return fallback(entry, s);
  }
  function fallback(entry, s){
    if(entry && entry.blob){
      const r = Files.download(entry.name, entry.blob);
      if(r === 'downloaded'){ UI.toast('Image saved', {type:'ok'}); return Promise.resolve(r); }
    }
    return Files.shareText(textSummary(s), shareTitle(s));
  }
  async function saveImage(id){
    const s = getSession(id); if(!s) return 'failed';
    const c = cacheGet(s) || await prerender(s.id);
    if(c && c.blob){ const r = Files.download(c.name, c.blob); UI.toast(r === 'downloaded' ? 'Image saved' : 'Could not save the image', {type: r === 'downloaded' ? 'ok' : 'err'}); return r; }
    UI.toast('Could not create the image', {type:'err'});
    return 'failed';
  }

  /* Preview sheet — used when the card was not pre-rendered (e.g. from the log):
     the Share button inside is a fresh tap, so the user gesture is kept. */
  let prevSheet = null;
  function closePreview(){ const sh = prevSheet; prevSheet = null; if(sh && !sh.closed) sh.close(); }
  function closeIfDone(r){ if(r === 'shared' || r === 'downloaded' || r === 'copied') closePreview(); return r; }
  function openPreview(s){
    const canShare = !!(navigator.share && navigator.canShare);
    const id = attrs({id: s.id});
    const footer = canShare
      ? `<button class="btn" data-act="su:cardSave"${id}>${ic('download')}Save</button><button class="btn primary" data-act="su:cardShare"${id}>${ic('share')}Share</button>`
      : `<button class="btn" data-act="su:cardCopy"${id}>${ic('copy')}Copy text</button><button class="btn primary" data-act="su:cardSave"${id}>${ic('download')}Save image</button>`;
    let url = '';
    const sh = prevSheet = UI.sheet({title:'Share workout', cls:'su-sheet', footer,
      onClose: () => { if(prevSheet === sh) prevSheet = null; if(url){ const u = url; url = ''; setTimeout(() => { try{ URL.revokeObjectURL(u); }catch(e){} }, 500); } },
      body:`<div class="su-prev"><div class="su-prev-ph">Drawing the card</div></div>${canShare ? `<div class="center"><button class="link-btn su-prev-txt" data-act="su:cardText"${id}>Share as text instead</button></div>` : ''}`});
    /* draw and encode in the background; the picture drops in when it is ready */
    prerender(s.id).then((entry) => {
      if(sh.closed) return;
      const box = sh.el.querySelector('.su-prev');
      if(!box) return;
      if(!entry || !entry.blob){ box.innerHTML = '<div class="su-prev-ph">The picture could not be drawn here. You can still share the text.</div>'; return; }
      url = URL.createObjectURL(entry.blob);
      const img = new Image();
      img.className = 'su-prev-cv'; img.alt = 'Workout summary image';
      img.onload = () => { if(!sh.closed){ box.textContent = ''; box.appendChild(img); } };
      img.src = url;
    });
    return Promise.resolve('preview');
  }

  /* plain-text summary (fallback + "Share as text") */
  function textSummary(s){
    const st = Calc.sstats(s);
    const prs = prsOf(s);
    const prEx = new Set(prs.map(r => r.exId));
    const out = [sName(s) + ' — ' + D.full(s.date)];
    const bits = [];
    if(st.dur) bits.push(F.dur(st.dur));
    if(st.vol > 0) bits.push(F.vol(st.vol) + ' lifted');
    bits.push(plural(st.sets, 'set'));
    if(st.prs) bits.push(plural(st.prs, 'record'));
    out.push(bits.join(' · '));
    const rows = [];
    s.ex.forEach(e => {
      const t = Ex.type(e.exId);
      const work = workSets(e);
      if(!work.length) return;
      rows.push((prEx.has(e.exId) ? '★ ' : '• ') + Ex.name(e.exId) + ': ' + F.sets(work, t));
    });
    if(rows.length){ out.push(''); out.push(...rows); }
    const fun = funFact(st.vol);
    if(fun) out.push('', 'That is about as heavy as ' + fun + '.');
    out.push('', 'Logged with ' + (APP_NAME || 'Gym Log'));
    return out.join('\n');
  }

  Object.assign(ShareCard, {
    /* Share a session: instant native share when pre-rendered, otherwise a preview sheet. */
    session(sessionId){
      const s = getSession(sessionId);
      if(!s){ UI.toast('Workout not found', {type:'err'}); return Promise.resolve(false); }
      const c = cacheGet(s);
      if(c) return shareNow(c, s);
      return openPreview(s);
    },
    /* render + encode in the background; resolves {blob, file, name} or null */
    prerender,
    /* → HTMLCanvasElement (1080×1350) or null: the card without the forest, drawn at once */
    draw(sessionId){ const s = getSession(sessionId); return s ? safeDraw(s, null) : null; },
    /* → Promise<Blob|null> (PNG) */
    blob(sessionId){ return prerender(sessionId).then(e => (e && e.blob) || null); },
    /* → plain-text summary */
    text(sessionId){ const s = getSession(sessionId); return s ? textSummary(s) : ''; },
    preview(sessionId){ const s = getSession(sessionId); return s ? openPreview(s) : Promise.resolve(false); },
    save: saveImage,
  });
})();
