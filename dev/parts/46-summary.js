/* =====================================================================
   SUMMARY (su) — the one screen after finishing (or editing) a workout,
   plus the ShareCard interface (1080×1350 PNG drawn on a canvas).

   The session is ALREADY SAVED when this screen opens. Everything here is
   optional polish that patches that saved session (rating, "what improved",
   notes, routine update) — closing the app at any moment loses nothing.
   Route: 'summary' (full) · params {id, ach:[achievement ids], edited:bool}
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
    {kg:150000, one:'a blue whale', many:'blue whales', e:'\u{1F40B}'},
    {kg:11000, one:'a school bus', many:'school buses', e:'\u{1F68C}'},
    {kg:5000, one:'an elephant', many:'elephants', e:'\u{1F418}'},
    {kg:2300, one:'a rhino', many:'rhinos', e:'\u{1F98F}'},
    {kg:1200, one:'a small car', many:'small cars', e:'\u{1F697}'},
    {kg:450, one:'a grand piano', many:'grand pianos', e:'\u{1F3B9}'},
  ];
  const PR_LABEL = {e1rm:'Est. 1RM', weight:'Heaviest', reps:'Most reps', time:'Longest', distance:'Farthest'};
  const PR_ORDER = {weight:0, e1rm:1, reps:2, time:3, distance:4};
  const prRank = (k) => (Object.prototype.hasOwnProperty.call(PR_ORDER, k) ? PR_ORDER[k] : 9);
  const MILESTONES = new Set([10, 25, 50, 75, 100, 150, 200, 250, 300, 365, 400, 500, 750, 1000]);
  const GOLD = '#f5c451';

  /* ------------------------------------------------------------------
     module state
     ------------------------------------------------------------------ */
  let cur = null;                    /* {id, edited} of the mounted summary */
  const celebrated = new Set();      /* session ids that already got confetti / count-up */
  const tplDismissed = new Set();    /* "Keep routine as is" (this app run) */
  let tplDone = null;                /* {sid, tplId, prev} after "Update routine" (for the success state + undo) */
  let notesDirty = false;
  const notesCommit = debounce(() => { if(notesDirty){ notesDirty = false; Store.commit(); } }, 600);
  /* notes typed just before the app is backgrounded/closed: Store.flush() only writes committed
     changes, so commit the pending note and write it now */
  const flushNotes = () => { if(notesDirty){ notesCommit.flush(); Store.flush(); } };
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') flushNotes(); });
  window.addEventListener('pagehide', flushNotes);
  let preTimer = null, onScroll = null;

  /* ------------------------------------------------------------------
     helpers
     ------------------------------------------------------------------ */
  const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const norm = (x) => String(x == null ? '' : x).trim().toLowerCase();
  const getSession = (id) => (id ? Calc.getSession(id) : null);
  const curSession = () => (cur ? getSession(cur.id) : null);
  const sName = (s) => String((s && s.name) || '').trim() || 'Workout';
  function workSets(e){ const t = Ex.type(e.exId); return (e.sets || []).filter(x => Calc.isWork(x) && Calc.valid(x, t)); }
  function ordinal(n){ const v = n % 100; return n + ((v >= 11 && v <= 13) ? 'th' : ({1:'st', 2:'nd', 3:'rd'})[n % 10] || 'th'); }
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
  function tplColor(s){ const t = s.tplId ? Tpl.get(s.tplId) : null; return t ? Tpl.color(t) : 'var(--accent)'; }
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
  /* the fun comparison: {e, text:'6 small cars'} or null */
  function funFact(volKg){
    if(!isNum(volKg) || volKg < THINGS[THINGS.length - 1].kg) return null;
    for(const t of THINGS){
      const m = volKg / t.kg;
      if(m < 1) continue;
      let r = m < 3 ? Math.round(m * 2) / 2 : (m < 20 ? Math.round(m) : Math.round(m / 5) * 5);
      if(r < 1) r = 1;
      return {e: t.e, text: r === 1 ? t.one : F.n(r, 1) + ' ' + t.many};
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
  function achDefs(ids){
    if(!ids) return [];
    const list = Array.isArray(ids) ? ids : [ids];
    const defs = (typeof Ach !== 'undefined' && Ach) ? Ach.defs : null;
    const find = (id) => {
      if(Array.isArray(defs)) return defs.find(d => d && d.id === id) || null;
      if(defs && typeof defs === 'object') return defs[id] || null;
      return null;
    };
    const seen = new Set(), out = [];
    list.forEach(id => {
      if(typeof id !== 'string' || seen.has(id)) return;
      seen.add(id);
      const d = find(id);
      const title = d && (d.title || d.name);
      if(title) out.push({title: String(title), desc: d.desc || d.description || '', icon: d.icon});
    });
    return out;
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
     render pieces
     ------------------------------------------------------------------ */
  function topbar(s){
    return `<header class="hdr su-hdr">
      <button class="icon-btn" data-act="su:done" aria-label="Close">${ic('x')}</button>
      <div class="grow su-hdr-mid"><div class="hdr-title">${esc(sName(s))}</div></div>
      <div class="hdr-actions"><button class="icon-btn" data-act="su:more" aria-label="More options">${ic('more')}</button></div>
    </header>`;
  }

  function hero(s, prs, edited){
    const n = sessionNo(s);
    const gold = prs.length > 0;
    const icon = edited ? 'check' : (gold ? 'trophy' : 'check');
    const ordTxt = '<span>' + (n === 1 ? 'Your <b>first</b> workout' : `Your <b>${esc(ordinal(n))}</b> workout`) + '</span>';
    const ms = MILESTONES.has(n) && !edited ? `<span class="su-ms">${ic('sparkle')}Milestone</span>` : '';
    return `<section class="su-hero${gold && !edited ? ' gold' : ''}${edited ? ' edited' : ''}">
      <div class="su-glow" aria-hidden="true"></div>
      <div class="su-medal${gold && !edited ? ' gold' : ''}${edited ? ' edited' : ''}">
        <span class="su-ring" aria-hidden="true"></span><span class="su-ring r2" aria-hidden="true"></span>
        <span class="su-spark s1" aria-hidden="true">${ic('sparkle')}</span><span class="su-spark s2" aria-hidden="true">${ic('sparkle')}</span><span class="su-spark s3" aria-hidden="true">${ic('sparkle')}</span>
        ${ic(icon)}
      </div>
      <h1 class="su-title rise" style="--i:1">${edited ? 'Changes saved' : 'Workout complete'}</h1>
      <p class="su-ord rise" style="--i:2">${ordTxt}${ms}</p>
      <div class="su-chip rise" style="--i:3"><i style="background:${tplColor(s)}"></i><span class="ellipsis">${esc(sName(s))}</span>${s.bonus && norm(s.name) !== 'rest-day bonus' ? '<span class="tag info">Bonus</span>' : ''}</div>
      <div class="su-date rise" style="--i:3">${esc(D.full(s.date))}</div>
    </section>`;
  }

  /* F.vol split into its number and unit ("10,215" + "kg", "318" + "t") */
  function volParts(kg){
    const txt = F.vol(kg);
    const i = txt.lastIndexOf(' ');
    return i > 0 ? {num: txt.slice(0, i), unit: txt.slice(i + 1)} : {num: txt, unit: ''};
  }
  /* the 4th tile: PRs when there are any; on first-time exercises a positive
     "First time" count instead of a zero; otherwise the exercise count */
  function fourthStat(st, firsts, exN){
    if(st.prs > 0) return {icon:'star', label: st.prs === 1 ? 'PR' : 'PRs', n: st.prs, gold: true};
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
      const cu = vp.unit === U.u ? ` data-cu="${volDisp(vol)}" data-cuk="i"` : '';
      volCell = {icon:'weight', label:'Volume', html:`<span${cu}>${esc(vp.num)}</span><small>${esc(vp.unit)}</small>`};
    }
    else if(st.reps > 0) volCell = {icon:'repeat', label:'Reps', html:`<span data-cu="${st.reps}" data-cuk="i">${esc(F.int(st.reps))}</span>`};
    else volCell = {icon:'weight', label:'Volume', html:'—'};
    const f = fourthStat(st, firsts, s.ex.length);
    const cells = [
      {icon:'clock', label:'Duration', html: ds ? segsHtml(ds) : '—', sub: ds ? '' : 'Not timed'},
      volCell,
      {icon:'layers', label:'Sets', html:`<span data-cu="${st.sets}" data-cuk="i">${esc(F.int(st.sets))}</span>`},
      {icon: f.icon, label: f.label, html:`<span data-cu="${f.n}" data-cuk="i">${esc(F.int(f.n))}</span>${f.unit ? `<small>${esc(f.unit)}</small>` : ''}`, cls: f.gold ? ' gold' : f.first ? ' first' : ''},
    ];
    const fun = funFact(vol);
    return `<div class="su-stats rise" style="--i:4">${cells.map(c => `
      <div class="su-st${c.cls || ''}"><div class="su-sl">${ic(c.icon)}${esc(c.label)}</div><div class="su-sv num">${c.html}</div>${c.sub ? `<div class="su-ss">${esc(c.sub)}</div>` : ''}</div>`).join('')}
    </div>${fun ? `<div class="su-fun rise" style="--i:5"><span class="su-fun-e" aria-hidden="true">${fun.e}</span><span>You lifted about <b>${esc(fun.text)}</b></span></div>` : ''}`;
  }

  function prSection(s, prs){
    if(!prs.length) return '';
    const order = new Map(); s.ex.forEach((e, i) => { if(!order.has(e.exId)) order.set(e.exId, i); });
    const groups = new Map();
    prs.forEach(r => { if(!groups.has(r.exId)) groups.set(r.exId, []); groups.get(r.exId).push(r); });
    const rows = Array.from(groups.keys()).sort((a, b) => (order.has(a) ? order.get(a) : 999) - (order.has(b) ? order.get(b) : 999)).map((exId) => {
      const type = Ex.type(exId);
      const recs = groups.get(exId).slice().sort((a, b) => prRank(a.kind) - prRank(b.kind));
      return `<button class="su-pr" data-act="ex:open"${attrs({id: exId})}>
        <span class="su-pr-ic">${ic('star')}</span>
        <span class="su-pr-main"><span class="su-pr-name">${esc(Ex.name(exId))}</span>
          <span class="su-prks">${recs.map(r => `<span class="su-prk">${esc(PR_LABEL[r.kind] || 'Record')} <b class="num">${esc(prValue(r, type))}</b></span>`).join('')}</span></span>
      </button>`;
    }).join('');
    return `<div class="section rise" style="--i:6">
      <div class="su-prs">
        <div class="su-prs-hd"><span class="su-prs-t">${ic('trophy')}${groups.size === 1 ? 'New personal record' : 'New personal records'}</span><span class="su-count num">${groups.size}</span></div>
        ${rows}
      </div>
    </div>`;
  }

  function achSection(ids){
    const list = achDefs(ids);
    if(!list.length) return '';
    return `<div class="section rise" style="--i:7">
      ${UI.sectionHd(list.length === 1 ? 'Achievement unlocked' : 'Achievements unlocked')}
      <div class="su-achs${list.length === 1 ? ' one' : ''}">${list.map(d => `
        <div class="su-ach"><span class="su-ach-ic">${ic(typeof d.icon === 'string' && d.icon ? d.icon : 'medal')}</span>
          <span class="su-ach-txt"><span class="su-ach-t">${esc(d.title)}</span>${d.desc ? `<span class="su-ach-d">${esc(String(d.desc))}</span>` : ''}</span>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function feelSection(s){
    const r = ratingOf(s);
    const have = improvedList(s);
    const haveN = new Set(have.map(norm));
    const known = new Set(IMPROVED.map(o => norm(o.v)));
    const extras = [];
    have.forEach(x => { if(!known.has(norm(x)) && !extras.some(y => norm(y) === norm(x))) extras.push(x); });
    const chip = (v, icon, on) => `<button class="chip su-chip-b${on ? ' on' : ''}" data-act="su:improve"${attrs({v})} aria-pressed="${on}">${icon ? ic(icon) : ''}${esc(v)}</button>`;
    const sel = FEELS.find(f => f.v === r);
    return `<div class="section">
      <div class="card su-reflect">
        <div class="su-reflect-hd"><h2>How did it feel?</h2><span class="su-auto">${ic('check')}Saves automatically</span></div>
        <div class="su-feels${r ? ' has' : ''}" role="radiogroup" aria-label="How did it feel?">${FEELS.map(f => `
          <button class="su-feel${f.v === r ? ' on' : ''}" data-act="su:feel"${attrs({v: f.v})} role="radio" aria-checked="${f.v === r}" aria-label="${esc(f.l)}"><span class="su-emo">${f.e}</span><span class="su-fl">${esc(f.l)}</span></button>`).join('')}
        </div>
        <p class="su-feel-cap" id="su-feel-cap">${sel ? 'Rated <b>' + esc(sel.l) + '</b> · tap again to clear' : 'Tap one — it helps spot good and bad days'}</p>
        <div class="su-sub-hd">What improved?</div>
        <div class="chips wrap-chips su-chips">
          ${IMPROVED.map(o => chip(o.v, o.icon, haveN.has(norm(o.v)))).join('')}
          ${extras.map(x => chip(x, 'check', true)).join('')}
        </div>
        <label class="su-sub-hd" for="su-notes">Notes</label>
        <textarea id="su-notes" class="input su-notes" data-input="su:notes" data-change="su:notesDone" maxlength="2000" rows="3" placeholder="Energy, sleep, anything to remember next time…">${esc(s.notes || '')}</textarea>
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
        /* a PR row celebrates what improved — never a decline arrow next to a record */
        const pd = prDelta(s, e.exId, recs);
        right = `<span class="su-ex-r"><span class="su-delta pr">${ic('star')}${esc(pd.label)}</span><span class="su-vs">${esc(pd.sub)}</span></span>`;
      } else if(cmps[i]){
        const cmp = cmps[i];
        const cls = cmp.dir === 'new' ? 'new' : cmp.dir > 0 ? 'up' : cmp.dir < 0 ? 'down' : 'flat';
        const arrow = cmp.dir === 'new' ? ic('sparkle') : cmp.dir > 0 ? ic('arrow-up') : cmp.dir < 0 ? ic('arrow-down') : '';
        right = `<span class="su-ex-r"><span class="su-delta ${cls}">${arrow}${esc(cmp.label)}</span>${cmp.vs ? `<span class="su-vs num">${esc(cmp.vs)}</span>` : ''}</span>`;
      }
      return `<button class="lrow su-ex" data-act="ex:open"${attrs({id: e.exId})}>
        <span class="su-idx${recs ? ' pr' : ''}">${recs ? ic('star') : i + 1}</span>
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
      if(c.k === 'add') return `<li><span class="ci add">${ic('plus')}</span><span class="grow">Add <b>${esc(Ex.name(c.exId))}</b> · ${esc(plural(c.n || 3, 'set'))}</span></li>`;
      if(c.k === 'swap') return `<li><span class="ci sw">${ic('swap')}</span><span class="grow">Swap <b>${esc(Ex.name(c.from))}</b> for <b>${esc(Ex.name(c.to))}</b></span></li>`;
      return `<li><span class="ci st">${ic('layers')}</span><span class="grow"><b>${esc(Ex.name(c.exId))}</b>: ${c.from} → ${esc(plural(c.to, 'set'))}</span></li>`;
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

  function nextSection(){
    const st = Calc.streak();
    const wg = Calc.weekGoal ? Calc.weekGoal() : {goal: st.target, n: st.thisWeek, hit: st.thisWeek >= st.target};
    const target = Math.max(1, wg.goal || 1);
    const done = wg.n || 0;
    const met = !!wg.hit;
    let un = null;
    try{ un = Plan.upNext(); }catch(e){ un = null; }
    let nextLine = '';
    if(un && un.tpl){
      let when = '';
      if(un.reason === 'rotation') when = 'next in rotation';
      else if(un.reason === 'start') when = 'Day 1 of your plan';
      else if(un.day && un.day.key){
        const dd = D.diff(un.day.key, D.today());
        const wd = D.fmt(un.day.key, {weekday:'long'});
        when = un.reason === 'missed' ? 'missed ' + wd : dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : wd;
      }
      nextLine = `<div class="su-next-up">${ic('arrow-r')}<span>Up next: <b>${esc(un.tpl.name)}</b>${when ? ' <span class="nowrap">· ' + esc(when) + '</span>' : ''}</span></div>`;
    } else if(un && un.reason === 'weekDone'){
      nextLine = `<div class="su-next-up">${ic('calendar-check')}<span>Every planned workout is done this week</span></div>`;
    }
    const streak = st.current >= 2 ? `<span class="su-streak">${ic('flame')}${st.current}-week streak</span>` : '';
    const ring = UI.ring(Math.min(1, done / target), {size:56, stroke:6, label: met ? `<span class="su-ring-ok">${ic('check')}</span>` : `<span class="su-ring-n num"><b>${done}</b><small>/${target}</small></span>`, color: met ? 'var(--success)' : null});
    return `<div class="section"><div class="card su-next">
      ${ring}
      <div class="grow" style="min-width:0">
        <div class="su-next-t">${met ? 'Weekly goal reached' : esc(done + ' of ' + plural(target, 'workout')) + ' this week'}${streak}</div>
        <div class="su-next-s">${met ? (done > target ? 'Extra credit — ' + plural(done, 'workout') + ' so far.' : 'Nice consistency. Rest up and recover.') : esc(plural(target - done, 'more workout')) + ' to hit your weekly goal.'}</div>
        ${nextLine}
      </div>
    </div></div>`;
  }

  function notFound(){
    return UI.hdr({title:'Summary', back:true}) + UI.empty({icon:'history', title:'Workout not found', text:'It may have been deleted. Your other workouts are safe in History.', cta:{label:'Go to Home', act:'nav:tab', data:{tab:'home'}}});
  }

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
    /* the "this week" card is about now — skip it after editing a workout from an earlier week */
    const showWeek = !edited || (s.date || '') >= D.weekStart(D.today());
    return `<div class="su${celebrated.has(s.id) ? ' su-seen' : ''}">
      ${topbar(s)}
      ${hero(s, prs, edited)}
      ${statsBlock(s, st, firsts)}
      ${prSection(s, prs)}
      ${edited ? '' : achSection(p.ach)}
      ${feelSection(s)}
      ${exSection(s, prs, cmps)}
      <div id="su-tpl">${tplInner(s)}</div>
      ${showWeek ? nextSection() : ''}
      <div class="su-spacer"></div>
    </div>`;
  }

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

  function countUp(root){
    if(reduced() || typeof requestAnimationFrame !== 'function') return;
    $$('[data-cu]', root).forEach((el, i) => {
      const target = parseFloat(el.dataset.cu);
      if(!isNum(target) || target <= 0) return;
      const final = el.textContent;
      const fmt = (v) => F.int(v);
      const t0 = performance.now() + 220 + i * 60, dur = 900;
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
    const first = !celebrated.has(s.id);
    celebrated.add(s.id);
    if(first && !p.edited){
      if(prsOf(s).length) requestAnimationFrame(() => UI.confetti());
      countUp(root);
    }
    onScroll = () => { const h = root.querySelector('.su-hdr'); if(h) h.classList.toggle('su-solid', window.scrollY > 150); };
    window.addEventListener('scroll', onScroll, {passive:true});
    onScroll();
    /* pre-render the share image so the Share tap can share synchronously */
    clearTimeout(preTimer);
    preTimer = setTimeout(() => { preTimer = null; if(cur && cur.id === s.id) ShareCard.prerender(s.id); }, 900);
  }

  function unmount(){
    if(notesDirty) notesCommit.flush();
    clearTimeout(preTimer); preTimer = null;
    if(onScroll){ window.removeEventListener('scroll', onScroll); onScroll = null; }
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
    const sel = FEELS.find(f => f.v === r);
    if(cap) cap.innerHTML = sel ? 'Rated <b>' + esc(sel.l) + '</b> · tap again to clear' : 'Tap one — it helps spot good and bad days';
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
       (the session in History, or Home when edited from this summary) */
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
      opts.push({value:'text', label:'Share as text', sub:'Sets and stats as plain text', icon:'note'});
      const v = await UI.choose({title: sName(s), options: opts});
      if(v === 'edit'){ if(notesDirty) notesCommit.flush(); Workout.edit(s.id); }
      else if(v === 'image') saveImage(s.id);
      else if(v === 'text') Files.shareText(textSummary(s), shareTitle(s));
    },
    /* share preview sheet */
    /* share preview sheet: every action that completes closes the sheet (its toast confirms it) */
    'su:cardShare': (el) => {
      const s = getSession(el.dataset.id); if(!s) return;
      const c = cacheGet(s);
      const p = c ? shareNow(c, s) : ShareCard.prerender(s.id).then(e => shareNow(e, s));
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
     SHARE CARD — 1080×1350 PNG (4:5), always on a deep graphite canvas
     ===================================================================== */
  const CW = 1080, CH = 1350, CM = 84;
  const CFONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const cf = (w, px) => `${w} ${Math.round(px)}px ${CFONT}`;
  const cache = new Map();          /* sid → {sid, sig, name, blob, file, promise} (max 3) */
  let busy = false;

  const rgba = (c, a) => `rgba(${c.r},${c.g},${c.b},${a})`;
  const mix = (c, d, t) => ({r: Math.round(c.r + (d.r - c.r) * t), g: Math.round(c.g + (d.g - c.g) * t), b: Math.round(c.b + (d.b - c.b) * t)});
  function parseColor(ctx, str){
    str = String(str || '').trim();
    if(!str) return null;
    ctx.fillStyle = '#010203';
    ctx.fillStyle = str;
    const v = String(ctx.fillStyle);
    if(v === '#010203' && !/^#010203$/i.test(str)) return null;
    let m = /^#([0-9a-f]{6})$/i.exec(v);
    if(m){ const n = parseInt(m[1], 16); return {r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255}; }
    m = /rgba?\(([^)]+)\)/i.exec(v);
    if(m){ const p = m[1].split(',').map(x => parseFloat(x)); if(p.length >= 3 && p.slice(0, 3).every(isNum)) return {r: p[0], g: p[1], b: p[2]}; }
    return null;
  }
  /* accent from CSS; when the light theme is active use the (brighter) dark-theme accent — the card is always dark */
  function cardColors(ctx){
    let a = '', a2 = '';
    try{ const cs = getComputedStyle(document.documentElement); a = cs.getPropertyValue('--accent'); a2 = cs.getPropertyValue('--accent-2'); }catch(e){}
    if(document.documentElement.getAttribute('data-theme') === 'light' && typeof ACCENTS !== 'undefined'){
      const x = ACCENTS.find(z => z.id === (S.settings && S.settings.accent));
      if(x){ a = x.c; a2 = ''; }
    }
    const acc = parseColor(ctx, a) || {r:255, g:90, b:54};
    const acc2 = parseColor(ctx, a2) || mix(acc, {r:255, g:200, b:120}, 0.35);
    return {a: acc, a2: acc2, ink: mix(acc, {r:255, g:255, b:255}, 0.22)};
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
  /* rich value: [[text, isUnit]] — numbers big, units small; shrinks to fit */
  function drawSegs(ctx, segs, x, y, maxW, color, size){
    const measure = (sz) => { let w = 0; segs.forEach(([t, u]) => { ctx.font = cf(u ? 700 : 800, u ? sz * 0.46 : sz); w += ctx.measureText(t).width; }); return w; };
    let sz = size;
    while(sz > 30 && measure(sz) > maxW) sz -= 4;
    let cx = x;
    segs.forEach(([t, u]) => {
      ctx.font = cf(u ? 700 : 800, u ? sz * 0.46 : sz);
      ctx.fillStyle = u ? 'rgba(255,255,255,0.55)' : color;
      ctx.fillText(t, cx, y);
      cx += ctx.measureText(t).width;
    });
  }
  function radial(ctx, x, y, r, c, a){
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a)); g.addColorStop(0.45, rgba(c, a * 0.38)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  }
  function hline(ctx, x1, x2, y, color){ ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); }

  function cardCells(st, firsts, exN){
    const ds = durSegs(st.dur);
    const vol = isNum(st.vol) ? st.vol : 0;
    let v;
    if(vol > 0){ const vp = volParts(vol); v = {icon:'weight', label:'Volume', segs:[[vp.num], [' ' + vp.unit, 1]]}; }
    else if(st.reps > 0) v = {icon:'repeat', label:'Reps', segs:[[F.int(st.reps)]]};
    else v = {icon:'weight', label:'Volume', segs:[['—']]};
    const exCell = {icon:'list', label: exN === 1 ? 'Exercise' : 'Exercises', segs:[[String(exN)]]};
    let f = fourthStat(st, firsts, exN);
    /* no duration → the first tile already shows the exercise count */
    if(!ds && !f.gold && !f.first) f = (vol > 0 && st.reps > 0) ? {icon:'repeat', label:'Reps', n: st.reps} : {icon:'star', label:'PRs', n: 0};
    return [
      ds ? {icon:'clock', label:'Duration', segs: ds} : exCell,
      v,
      {icon:'layers', label:'Sets', segs:[[F.int(st.sets)]]},
      {icon: f.icon, label: f.label, segs: f.unit ? [[F.int(f.n)], [' ' + f.unit, 1]] : [[F.int(f.n)]], gold: !!f.gold},
    ];
  }

  function drawCard(s){
    if(typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    cv.width = CW; cv.height = CH;
    const ctx = cv.getContext && cv.getContext('2d');
    if(!ctx) return null;
    const col = cardColors(ctx);
    const st = Calc.sstats(s);
    const prs = prsOf(s);
    const prEx = new Set(prs.map(r => r.exId));
    const firsts = firstCount(s);
    const W = CW, H = CH, M = CM, IW = W - 2 * M;
    const hasLS = 'letterSpacing' in ctx;

    /* background: deep graphite + accent glow */
    const bg = ctx.createLinearGradient(0, 0, W * 0.35, H);
    bg.addColorStop(0, '#1b1f27'); bg.addColorStop(0.5, '#111419'); bg.addColorStop(1, '#090b0e');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    radial(ctx, W * 0.92, -H * 0.04, 980, col.a, 0.5);
    radial(ctx, -W * 0.08, H * 1.02, 760, col.a2, 0.14);
    ctx.save(); ctx.globalAlpha = 0.035; ctx.translate(W - 210, 300); ctx.rotate(-0.42); drawIcon(ctx, 'logo', -300, -300, 600, '#ffffff', 1.4); ctx.restore();

    /* header: logo tile + wordmark · date */
    const hy = 84, LS = 72;
    const lg = ctx.createLinearGradient(M, hy, M + LS, hy + LS);
    lg.addColorStop(0, rgba(col.a2, 1)); lg.addColorStop(1, rgba(col.a, 1));
    rr(ctx, M, hy, LS, LS, 22); ctx.fillStyle = lg; ctx.fill();
    drawIcon(ctx, 'logo', M + 12, hy + 12, LS - 24, '#ffffff', 2.6);
    ctx.textBaseline = 'middle';
    ctx.font = cf(800, 33); ctx.fillStyle = '#ffffff';
    const wm = tracked(ctx, String(APP_NAME || 'Gym Log').toUpperCase(), M + LS + 22, hy + LS / 2 + 1, 5);
    ctx.font = cf(600, 26); ctx.fillStyle = 'rgba(255,255,255,0.6)';
    tracked(ctx, fit(ctx, D.full(s.date).toUpperCase(), IW - LS - 22 - wm - 48, 2), W - M, hy + LS / 2 + 1, 2, 'right');

    /* layout first, so short workouts sit balanced between header and footer */
    const name = sName(s);
    if(hasLS) ctx.letterSpacing = '-2px';
    let size = 88;
    ctx.font = cf(800, size);
    let lines = [name];
    if(ctx.measureText(name).width > IW){
      size = 74; ctx.font = cf(800, size);
      if(ctx.measureText(name).width > IW) lines = wrap(ctx, name, IW, 2);
    }
    if(hasLS) ctx.letterSpacing = '0px';
    const list = s.ex.map(e => { const t = Ex.type(e.exId); const best = Calc.best(workSets(e), t); return best ? {name: Ex.name(e.exId), best: F.set(best, t), pr: prEx.has(e.exId)} : null; }).filter(Boolean);
    const footY = H - 128, RH = 64, PH = 272, Y0 = 266;
    const titleH = Math.round(size * 1.02) + (lines.length - 1) * Math.round(size * 1.06);
    const rowsTop0 = Y0 + titleH + 52 + PH + 70 + 18;
    const maxRows = clamp(Math.floor((footY - 22 - rowsTop0) / RH), 1, 6);
    const rowsN = Math.max(1, Math.min(list.length, maxRows));
    const spare = footY - 22 - (rowsTop0 + rowsN * RH);
    const dy = spare > 40 ? Math.min(110, Math.round(spare * 0.42)) : 0;

    /* eyebrow + title */
    ctx.textBaseline = 'alphabetic';
    let y = Y0 + dy;
    ctx.font = cf(800, 28); ctx.fillStyle = rgba(col.ink, 1);
    tracked(ctx, s.bonus ? 'REST-DAY BONUS' : 'WORKOUT #' + sessionNo(s), M, y, 4);
    if(hasLS) ctx.letterSpacing = '-2px';
    ctx.font = cf(800, size); ctx.fillStyle = '#ffffff';
    lines.forEach((ln, i) => { y += i ? Math.round(size * 1.06) : Math.round(size * 1.02); ctx.fillText(ln, M, y); });
    if(hasLS) ctx.letterSpacing = '0px';

    /* stats panel 2×2 */
    const py = y + 52, cw = IW / 2, ch = PH / 2;
    rr(ctx, M, py, IW, PH, 34);
    ctx.fillStyle = 'rgba(255,255,255,0.055)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.moveTo(M + cw, py + 26); ctx.lineTo(M + cw, py + PH - 26); ctx.moveTo(M + 30, py + ch); ctx.lineTo(M + IW - 30, py + ch); ctx.stroke();
    cardCells(st, firsts, list.length).forEach((c, i) => {
      const x = M + (i % 2) * cw + 38, top = py + Math.floor(i / 2) * ch;
      drawIcon(ctx, c.icon, x, top + 25, 28, c.gold ? GOLD : rgba(col.ink, 1), 2.3);
      ctx.textBaseline = 'middle'; ctx.font = cf(700, 22); ctx.fillStyle = 'rgba(255,255,255,0.55)';
      tracked(ctx, c.label.toUpperCase(), x + 40, top + 40, 3);
      ctx.textBaseline = 'alphabetic';
      drawSegs(ctx, c.segs, x, top + 114, cw - 76, c.gold ? GOLD : '#ffffff', 64);
    });

    /* exercises */
    y = py + PH + 70;
    ctx.font = cf(800, 23); ctx.fillStyle = 'rgba(255,255,255,0.5)';
    tracked(ctx, 'EXERCISES', M, y, 4);
    let ry = y + 18;
    const shown = list.length > maxRows ? list.slice(0, maxRows - 1) : list;
    const more = list.length - shown.length;
    ctx.textBaseline = 'middle';
    if(!list.length){
      ctx.font = cf(600, 32); ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText('No completed sets', M, ry + RH / 2);
    }
    shown.forEach((x, i) => {
      const mid = ry + RH / 2;
      if(i) hline(ctx, M, W - M, ry, 'rgba(255,255,255,0.07)');
      ctx.font = cf(700, 32);
      const rt = fit(ctx, x.best, IW * 0.46);
      const rw = ctx.measureText(rt).width;
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.textAlign = 'right';
      ctx.fillText(rt, W - M, mid + 1);
      ctx.textAlign = 'left';
      let starW = 0;
      if(x.pr){ drawIcon(ctx, 'star', W - M - rw - 42, mid - 15, 30, GOLD, 2); starW = 50; }
      ctx.font = cf(600, 35); ctx.fillStyle = '#eef1f5';
      ctx.fillText(fit(ctx, x.name, IW - rw - starW - 34), M, mid + 1);
      ry += RH;
    });
    if(more > 0){
      hline(ctx, M, W - M, ry, 'rgba(255,255,255,0.07)');
      ctx.font = cf(600, 29); ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText('+ ' + plural(more, 'more exercise'), M, ry + RH / 2 + 1);
    }

    /* footer */
    hline(ctx, M, W - M, footY, 'rgba(255,255,255,0.10)');
    const fy = footY + 64;
    drawIcon(ctx, 'logo', M, fy - 17, 34, rgba(col.ink, 1), 2.4);
    ctx.font = cf(600, 26); ctx.fillStyle = 'rgba(255,255,255,0.58)';
    const left = 'Logged with ' + (APP_NAME || 'Gym Log');
    ctx.fillText(left, M + 48, fy + 1);
    const fun = funFact(isNum(st.vol) ? st.vol : 0);
    if(fun){
      const lw = ctx.measureText(left).width + 48 + 40;
      ctx.textAlign = 'right'; ctx.font = cf(700, 26); ctx.fillStyle = rgba(col.ink, 0.95);
      ctx.fillText(fit(ctx, 'Lifted ≈ ' + fun.text, IW - lw), W - M, fy + 1);
      ctx.textAlign = 'left';
    }
    return cv;
  }

  function safeDraw(s){ try{ return drawCard(s); }catch(e){ logError(e, 'su.card'); return null; } }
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
  function sigOf(s){
    let acc = '';
    try{ acc = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); }catch(e){}
    return JSON.stringify([s.name, s.date, s.start, s.end, s.dur, !!s.bonus, s.ex, U.u, acc, S.settings && S.settings.accent]);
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
    entry.promise = (async () => {
      const cv = safeDraw(s);
      if(!cv) return null;
      const blob = await toBlob(cv);
      if(!blob) return null;
      entry.blob = blob;
      try{ entry.file = new File([blob], entry.name, {type:'image/png'}); }catch(e){ entry.file = null; }
      return entry;
    })().catch(e => { logError(e, 'su.prerender'); return null; });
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

  /* Preview sheet — used when the card was not pre-rendered (e.g. from History):
     the Share button inside is a fresh tap, so the user gesture is kept. */
  let prevSheet = null;
  function closePreview(){ const sh = prevSheet; prevSheet = null; if(sh && !sh.closed) sh.close(); }
  function closeIfDone(r){ if(r === 'shared' || r === 'downloaded' || r === 'copied') closePreview(); return r; }
  function openPreview(s){
    const cv = safeDraw(s);
    if(!cv) return Files.shareText(textSummary(s), shareTitle(s));
    const canShare = !!(navigator.share && navigator.canShare);
    const id = attrs({id: s.id});
    const footer = canShare
      ? `<button class="btn" data-act="su:cardSave"${id}>${ic('download')}Save</button><button class="btn primary" data-act="su:cardShare"${id}>${ic('share')}Share</button>`
      : `<button class="btn" data-act="su:cardCopy"${id}>${ic('copy')}Copy text</button><button class="btn primary" data-act="su:cardSave"${id}>${ic('download')}Save image</button>`;
    const sh = prevSheet = UI.sheet({title:'Share workout', cls:'su-sheet', footer,
      onClose: () => { if(prevSheet === sh) prevSheet = null; },
      body:`<div class="su-prev"></div>${canShare ? `<div class="center"><button class="link-btn su-prev-txt" data-act="su:cardText"${id}>Share as text instead</button></div>` : ''}`,
      onOpen: (el) => { cv.className = 'su-prev-cv'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Workout summary image'); const box = el.querySelector('.su-prev'); if(box) box.appendChild(cv); }});
    /* encode in the background so the Share button is instant */
    const sig = sigOf(s);
    const entry = {sid: s.id, sig, name: fileName(s), blob: null, file: null, promise: null};
    entry.promise = toBlob(cv).then(blob => {
      if(!blob) return null;
      entry.blob = blob;
      try{ entry.file = new File([blob], entry.name, {type:'image/png'}); }catch(e){ entry.file = null; }
      return entry;
    });
    cache.delete(s.id); cache.set(s.id, entry);
    while(cache.size > 3) cache.delete(cache.keys().next().value);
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
    if(st.prs) bits.push(plural(st.prs, 'PR'));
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
    if(fun) out.push('', 'That’s about ' + fun.text + ' lifted.');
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
    /* → HTMLCanvasElement (1080×1350) or null */
    draw(sessionId){ const s = getSession(sessionId); return s ? safeDraw(s) : null; },
    /* → Promise<Blob|null> */
    blob(sessionId){ return prerender(sessionId).then(e => (e && e.blob) || null); },
    /* → plain-text summary */
    text(sessionId){ const s = getSession(sessionId); return s ? textSummary(s) : ''; },
    preview(sessionId){ const s = getSession(sessionId); return s ? openPreview(s) : Promise.resolve(false); },
    save: saveImage,
  });
})();
