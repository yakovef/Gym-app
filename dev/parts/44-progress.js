/* =====================================================================
   PROGRESS (pg) — the Overview, Lifts and Body faces of the Progress tab, the pushed pages Records, Body and
   Muscles, and the exercise page. Logbook voice. Everything is derived from S on render.
   Routes: progress {seg}, exercise {id, tab}, records, body, muscles
   Interface: BodyUI.logWeight(), BodyUI.logMeasurements()
   ===================================================================== */
(() => {
  'use strict';

  const MINE = new Set(['progress', 'exercise', 'records', 'body', 'muscles']);
  const PR_LABEL = {e1rm:'Est. 1RM', weight:'Heaviest', reps:'Most reps', time:'Longest', distance:'Farthest'};
  /* muscles that also get plenty of work from bigger lifts: a low number is common for them */
  const SMALL_M = new Set(['calves', 'forearms', 'abs', 'traps', 'lowerback']);
  const TYPE_LABEL = {wr:'Weight × reps', bw:'Bodyweight reps', t:'Timed hold', cd:'Distance & time'};
  const TYPE_ICON = {wr:'layers', bw:'body', t:'timer', cd:'pulse'};
  const MEAS = [['waist', 'Waist'], ['chest', 'Chest'], ['arms', 'Arms'], ['thighs', 'Thighs'], ['hips', 'Hips'], ['neck', 'Neck'], ['shoulders', 'Shoulders'], ['calves', 'Calves']];
  const MAX_PINS = 8;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const RANGE_DAYS = {'1m':30, '3m':91, '1y':365, all:0};

  /* ------------------------------------------------------------------
     module state (survives tab switches; not persisted)
     ------------------------------------------------------------------ */
  const st = {seg:'overview', mb:'week', wk:'count', musc:'week', recQ:'', recSort:'recent', feedAll:false, bodyRange:'3m', bodyAll:false};
  const exv = {id:null, tab:null, metric:null, range:'1y', histN:30};
  let lastRev = -1;          /* Store.rev of the last render of one of our routes */
  let lastEntry = null;      /* route entry we last rendered (animate only on a new entry) */
  let animOn = false;
  let refreshTimer = null;
  let bs = null;             /* the open body sheet {mode, sheet, entry} */
  let scrollFn = null;

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const today = () => D.today();
  const validKey = (k) => typeof k === 'string' && DATE_RE.test(k);
  function maxIn(arr, fn){ let m = null; for(const x of arr){ const v = fn ? fn(x) : x; if(isNum(v) && (m == null || v > m)) m = v; } return m; }
  function pctChange(cur, prev){ return (isNum(cur) && isNum(prev) && prev > 0) ? (cur - prev) / prev : null; }
  function blk(i, html, cls){ return `<div class="pg-blk${cls ? ' ' + cls : ''}${animOn ? ' rise' : ''}" style="--i:${i}">${html}</div>`; }
  /* deltas: ▲ in the accent (more), ▼ neutral (less is information, not a failure) */
  const UP = '▲', DOWN = '▼';
  function deltaPct(p){
    if(p == null || !isFinite(p)) return '';
    if(Math.abs(p) < 0.005) return `<span class="pg-d flat">Same</span>`;
    const up = p > 0, v = Math.min(999, Math.round(Math.abs(p) * 100));
    return `<span class="pg-d ${up ? 'up' : 'down'}">${up ? UP : DOWN} ${v}%</span>`;
  }
  /* F.vol ("10,215 kg", "318 t", "701k lb") split into number + unit for big-number tiles */
  function volParts(kg){
    const s = F.vol(isNum(kg) && kg > 0 ? kg : 0);
    const i = s.lastIndexOf(' ');
    return i > 0 ? {n: s.slice(0, i), u: s.slice(i + 1)} : {n: s, u: ''};
  }
  const volDisp = (kg) => U.isLb() ? kg / LB : kg;
  const wFmt = (kg) => U.fmt(kg);
  const distFmt = (km) => F.n(U.distDisp(km), 2) + ' ' + U.distLabel();
  /* date labels are memoised: toLocaleDateString builds a new formatter on every call (slow on phones) */
  const dMemo = new Map();
  function dm(kind, key, fn){
    const k = kind + key;
    let v = dMemo.get(k);
    if(v === undefined){ if(dMemo.size > 5000) dMemo.clear(); v = fn(key); dMemo.set(k, v); }
    return v;
  }
  const dShort = (k) => dm('s', k, D.short);
  const dFull = (k) => dm('f', k, D.full);
  const dRel = (k) => dm('r' + today(), k, D.rel);
  function weekRange(startKey){
    const end = D.add(startKey, 6);
    return dShort(startKey) + ' – ' + (startKey.slice(5, 7) === end.slice(5, 7) ? String(+end.slice(8, 10)) : dShort(end));
  }
  /* week start of a date key, memoised per weekStart setting */
  const wsMemo = new Map();
  function wsOf(key){
    const k = (S.settings.weekStart | 0) + key;
    let v = wsMemo.get(k);
    if(v === undefined){ if(wsMemo.size > 8000) wsMemo.clear(); v = D.weekStart(key); wsMemo.set(k, v); }
    return v;
  }
  /* the day the owner started (first workout or profile creation, whichever is earlier): the same rule as Home.
     Weeks before it are never counted as missed or as zero weeks in averages. */
  const startKey = () => Calc.startKey();
  /* per-render cache of the heavier aggregates, keyed by data revision + everything they depend on */
  let agg = {key: null, v: {}};
  function cached(name, fn){
    const key = Store.rev + '|' + today() + '|' + S.settings.weekStart + '|' + !!S.settings.bonusCounts + '|' + S.profile.weeklyTarget + '|' + U.u;
    if(agg.key !== key) agg = {key, v: {}};
    if(!(name in agg.v)) agg.v[name] = fn();
    return agg.v[name];
  }
  const streakC = () => cached('streak', () => Calc.streak());
  /* last n weeks (oldest → newest) without a weekStart() call per session */
  function weeks(n){
    return cached('weeks' + n, () => {
      const ws0 = wsOf(today()), from = D.add(ws0, -7 * (n - 1));
      const out = [], map = {};
      for(let i = n - 1; i >= 0; i--){ const st0 = D.add(ws0, -7 * i); map[st0] = {start: st0, end: D.add(st0, 6), count:0, vol:0, sets:0, dur:0}; out.push(map[st0]); }
      for(const s of Calc.sessions()){
        if(!s || !(s.date >= from)) continue;
        const w = map[wsOf(s.date)]; if(!w) continue;
        const x = Calc.sstats(s);
        if(Calc.counts(s)) w.count++;
        w.vol += x.vol; w.sets += x.sets; w.dur += x.dur || 0;
      }
      return out;
    });
  }
  function typing(){ const ae = document.activeElement; return !!(ae && ae.closest && ae.closest('#view') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)); }
  function sessLink(sid){ return attrs({to:'session', id: sid}); }

  /* the tab a sub-page belongs to = the tab of the screen it was opened from */
  let tabGuard = false;
  function parentDef(){
    const r = Router.routes();
    for(let i = r.length - 2; i >= 0; i--){ if(MINE.has(r[i].name) && r[i].name !== 'progress') continue; return Router.defs[r[i].name] || null; }
    return null;
  }
  function inheritTab(){
    if(tabGuard) return 'progress';
    tabGuard = true;
    try{ const d = parentDef(); return (d && d.tab) || (d && d.full ? null : 'progress'); }
    catch(e){ return 'progress'; }
    finally{ tabGuard = false; }
  }
  function inheritFull(){
    if(tabGuard) return false;
    tabGuard = true;
    try{ const d = parentDef(); return !!(d && d.full); }
    catch(e){ return false; }
    finally{ tabGuard = false; }
  }

  /* ------------------------------------------------------------------
     values by exercise type
     ------------------------------------------------------------------ */
  /* the metric a "key lift" is tracked by */
  function liftMetric(id){
    const t = Ex.type(id);
    if(t === 'bw') return 'reps';
    if(t === 't') return 't';
    if(t === 'cd'){ const ser = Calc.series(id); return ser.some(p => p.d > 0) ? 'd' : 't'; }
    return 'e1rm';
  }
  function fmtMetric(metric, v, type){
    if(!isNum(v)) return '—';
    if(metric === 'e1rm' || metric === 'maxW') return (type === 'bw' && v > 0 ? '+' : '') + wFmt(v);
    if(metric === 'vol') return F.vol(v);
    if(metric === 'reps' || metric === 'totalReps') return plural(Math.round(v), 'rep');
    if(metric === 't') return F.clock(v);
    if(metric === 'd') return distFmt(v);
    return F.n(v, 1);
  }
  /* numeric value in display units (for charts) */
  function dispMetric(metric, v){
    if(!isNum(v)) return null;
    if(metric === 'e1rm' || metric === 'maxW') return U.toDisp(v);
    if(metric === 'vol') return round2(volDisp(v));
    if(metric === 'd') return U.distDisp(v);
    return v;
  }
  function yFmtFor(metric){
    if(metric === 't') return (v) => F.clock(v);
    if(metric === 'd') return (v) => F.n(v, 1);
    if(metric === 'vol') return (v) => F.compact(v);
    return (v) => (Math.abs(v) >= 1000 ? F.compact(v) : F.n(v, 1));
  }
  /* headline record of an exercise from Calc.records */
  function headline(r){
    const t = r.type;
    if(t === 'wr' && r.e1rm && r.e1rm.v > 0){
      return {v: wFmt(r.e1rm.v), l:'Est. 1RM', date: r.e1rm.date, sid: r.e1rm.sid, sub: 'Best set ' + F.set(r.e1rm.set, 'wr')};
    }
    if((t === 'wr' || t === 'bw') && r.reps1){
      const weighted = r.weight && r.weight.v > 0;
      return {v: plural(r.reps1.v, 'rep'), l:'Most reps', date: r.reps1.date, sid: r.reps1.sid,
        sub: t === 'bw' && weighted ? 'Heaviest ' + F.set(r.weight.set, 'bw') : (t === 'wr' ? 'Best set ' + F.set(r.reps1.set, 'wr') : '')};
    }
    if(t === 't' && r.time) return {v: F.clock(r.time.v), l:'Longest', date: r.time.date, sid: r.time.sid, sub:''};
    if(t === 'cd'){
      if(r.distance && r.distance.v > 0) return {v: distFmt(r.distance.v), l:'Farthest', date: r.distance.date, sid: r.distance.sid, sub: r.distance.set && r.distance.set.t ? 'in ' + F.clock(r.distance.set.t) : ''};
      const lt = longestTime(r);
      if(lt) return {v: F.clock(lt.v), l:'Longest', date: lt.date, sid: lt.sid, sub:''};
    }
    return null;
  }
  function longestTime(r){
    let best = null;
    for(const {s, e} of Calc.exHistory(r.id || '')){ for(const x of e.sets){ if(Calc.isWork(x) && isNum(x.t) && x.t > 0 && (!best || x.t > best.v)) best = {v: x.t, date: s.date, sid: s.id, set: x}; } }
    return best;
  }
  function recordsOf(id){ const r = Calc.records(id); r.id = id; return r; }
  function prValue(rec){
    const t = Ex.type(rec.exId);
    if(rec.kind === 'e1rm') return wFmt(rec.v);
    if(rec.kind === 'weight') return (t === 'bw' && rec.v > 0 ? '+' : '') + wFmt(rec.v);
    if(rec.kind === 'reps') return plural(rec.v || 0, 'rep');
    if(rec.kind === 'time') return F.clock(rec.v);
    if(rec.kind === 'distance') return distFmt(rec.v);
    return F.n(rec.v, 1);
  }

  /* ------------------------------------------------------------------
     pins (key lifts)
     ------------------------------------------------------------------ */
  function defaultPins(){
    const used = Calc.useCounts();
    return Object.keys(used).filter(id => Ex.type(id) === 'wr' && !Ex.get(id).missing).sort((a, b) => used[b] - used[a] || Ex.name(a).localeCompare(Ex.name(b))).slice(0, 4);
  }
  function pins(){
    const p = (Array.isArray(S.pinned) ? S.pinned : []).filter((id, i, a) => typeof id === 'string' && a.indexOf(id) === i && (Ex.exists(id) || Calc.exHistory(id).length));
    return p.length ? p : defaultPins();
  }
  const isPinned = (id) => pins().includes(id);
  function setPinned(id, on){
    let p = pins().slice();
    if(on){
      if(p.includes(id)) return true;
      if(p.length >= MAX_PINS){ UI.toast('You can pin up to ' + MAX_PINS + ' lifts', {type:'err'}); return false; }
      p.push(id);
    } else p = p.filter(x => x !== id);
    S.pinned = p;
    Store.commit();
    return true;
  }

  /* ------------------------------------------------------------------
     week stats
     ------------------------------------------------------------------ */
  function statsBetween(fromKey, toKey){
    const out = {count:0, all:0, vol:0, sets:0, prs:0, dur:0};
    for(const s of Calc.sessions()){
      if(!(s.date >= fromKey && s.date <= toKey)) continue;
      const x = Calc.sstats(s);
      out.all++;
      if(Calc.counts(s)) out.count++;
      out.vol += x.vol; out.sets += x.sets; out.dur += x.dur || 0;
    }
    /* the records number (exercises with a record per session): the same rule as everywhere else */
    out.prs = Math.max(0, Calc.prCount(fromKey) - Calc.prCount(D.add(toKey, 1)));
    return out;
  }
  /* how many full weeks (before this one) fall on or after the user's start */
  function weeksSinceStart(){ return Math.max(0, Math.round(D.diff(wsOf(today()), wsOf(startKey())) / 7)); }

  /* ==================================================================
     OVERVIEW — this week · muscles · insights · month · week by week · training days
     ================================================================== */
  function weekCard(){
    const t = today(), ws = wsOf(t), idx = D.diff(t, ws);
    const cur = statsBetween(ws, t);
    const lws = D.add(ws, -7);
    const sk = startKey();
    const prev = sk <= D.add(lws, idx) ? statsBetween(lws, D.add(lws, idx)) : {all:0};
    const g = Calc.weekGoal();   /* the same goal Home shows (pro-rated in the week the owner started) */
    const target = Math.max(1, g.goal), done = g.n;
    const hasPrev = prev.all > 0 && cur.all > 0;   /* an empty week gets no row of "▼ 100%" */
    const pips = target <= 7
      ? `<div class="pg-pips" aria-hidden="true">${Array.from({length: target}, (_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('')}</div>`
      : UI.bar(done / target, 'pg-pipbar');
    const line = done >= target ? 'Weekly target reached'
      : g.first && target < g.target ? 'Started mid-week, so the target is ' + target + ' this week' : '';
    const v = volParts(cur.vol);
    const cell = (label, valueHtml, deltaHtml) => `<div class="pg-wk-cell"><div class="pg-lbl">${esc(label)}</div><div class="pg-wk-v num">${valueHtml}</div><div class="pg-wk-dl">${deltaHtml || ''}</div></div>`;
    const foot = hasPrev ? 'Change is against the same point last week' : !cur.all ? 'Nothing logged this week yet' : g.first ? 'Comparisons with last week start next week' : 'Nothing logged at this point last week';
    return `<section class="card pg-week" aria-label="This week">
      <div class="pg-week-top">
        <div class="pg-eyebrow">This week · ${esc(weekRange(ws))}</div>
        ${cur.prs ? `<span class="pg-sunchip">${ic('star', 13)}${esc(plural(cur.prs, 'record'))}</span>` : ''}
      </div>
      <div class="pg-week-h"><b class="num">${done}</b><span>of ${target} ${target === 1 ? 'workout' : 'workouts'}</span></div>
      ${pips}
      ${line ? `<div class="pg-week-line">${done >= target ? ic('check', 15) : ''}${esc(line)}</div>` : ''}
      <div class="pg-wk-grid">
        ${cell('Volume', `${esc(v.n)}<small>${esc(v.u)}</small>`, hasPrev ? deltaPct(pctChange(cur.vol, prev.vol)) : '')}
        ${cell('Sets', esc(F.int(cur.sets)), hasPrev ? deltaPct(pctChange(cur.sets, prev.sets)) : '')}
        ${cell('Time', cur.dur ? esc(F.dur(cur.dur)) : '<span class="faint">—</span>', hasPrev && prev.dur && cur.dur ? deltaPct(pctChange(cur.dur, prev.dur)) : '')}
      </div>
      ${foot ? `<div class="pg-foot">${esc(foot)}</div>` : ''}
    </section>`;
  }

  /* ---- muscles: hard sets per muscle on the figure ----
     A hard set = a working set (warm-ups left out); the main muscle counts 1, helping muscles 0.5 (Calc.muscleSets).
     The range to aim for is 8 to 20 hard sets per muscle a week. */
  const MB_LO = 8, MB_HI = 20;
  const V_LABEL = {high:'High', ok:'On target', low:'Low', none:'Not trained'};
  const verdictOf = (v) => (v > MB_HI ? 'high' : v >= MB_LO ? 'ok' : v > 0 ? 'low' : 'none');
  const setsN = (v) => F.n(v, Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1);
  /* the muscle ids of the data (MUSCLES) and of the figure (BodyMap.muscles) are the same 13; cardio, fullbody and other
     (and any id a custom exercise might carry) have no shape and are listed under the figure instead */
  const onFigure = (m) => BodyMap.has(m);
  const figMuscles = () => BodyMap.muscles.slice().sort((a, b) => Ex.muscleName(a).localeCompare(Ex.muscleName(b)));
  /* finished weeks on record that an average can be taken over (up to 4) */
  const avgWeeks = () => clamp(weeksSinceStart(), 0, 4);
  function muscleRange(range){
    const t = today(), ws = wsOf(t);
    if(range === 'last') return {from: D.add(ws, -7), to: D.add(ws, -1), div: 1, full: true, note: 'Last week · ' + weekRange(D.add(ws, -7))};
    if(range === 'avg4'){
      const n = avgWeeks();
      if(!n) return {from: ws, to: D.add(ws, -1), div: 1, full: true, none: true, note: 'The average appears after your first full week'};
      return {from: D.add(ws, -7 * n), to: D.add(ws, -1), div: n, full: true, note: n === 4 ? 'Sets a week, average of the last 4 full weeks' : n === 1 ? 'Last week, your only full week so far' : 'Sets a week, average of your ' + n + ' full weeks so far'};
    }
    return {from: ws, to: t, div: 1, full: false, note: 'This week so far · ' + weekRange(ws)};
  }
  function muscleData(range){
    return cached('md:' + range, () => {
      const r = muscleRange(range);
      const m = r.none ? {} : Calc.muscleSets(r.from, r.to);
      const by = {}, extra = [];
      Object.keys(m).forEach(k => {
        const v = m[k] / r.div;
        if(!(v > 0)) return;
        if(onFigure(k)) by[k] = v; else extra.push({k, v});
      });
      const rows = figMuscles().map(k => ({k, v: by[k] || 0})).sort((a, b) => b.v - a.v || Ex.muscleName(a.k).localeCompare(Ex.muscleName(b.k)));
      const vals = {};
      rows.forEach(x => { if(x.v > 0) vals[x.k] = clamp(x.v / MB_HI, 0.02, 1); });
      return {r, rows, extra, vals, any: rows.some(x => x.v > 0)};
    });
  }
  /* "Traps 5.6 · Abs 2.5": the dot rides at the end of an item, so a wrapped line never starts with one */
  function inlineList(rows){
    return rows.map((x, i) => '<span class="nowrap">' + esc(Ex.muscleName(x.k)) + ' <b class="num">' + esc(setsN(x.v)) + '</b>' + (i < rows.length - 1 ? ' <span class="pg-sep">·</span>' : '') + '</span>').join(' ');
  }
  function extraLine(d){
    if(!d.extra.length) return '';
    return `<div class="pg-mb-extra">Not on the figure: ${inlineList(d.extra)}</div>`;
  }
  function figureHtml(d, h){
    return `<div class="pg-fig">${BodyMap.svg(d.vals, {h, act:'pg:muscle', label:'Hard sets per muscle. Tap a muscle for details.'})}
      ${BodyMap.legend('0', MB_HI + '+ sets')}</div>`;
  }
  const MB_SEG = [{v:'week', l:'This week'}, {v:'avg4', l:'4-week average'}];
  function muscleCardInner(){
    const d = muscleData(st.mb);
    const on = d.rows.filter(x => x.v > 0), off = d.rows.filter(x => !(x.v > 0));
    /* the six most trained as cells; the rest in words (every muscle is on the "All muscles" page) */
    const chips = on.slice(0, 6).map(x => `<button class="pg-mchip" data-act="pg:muscle"${attrs({m: x.k})}><span>${esc(Ex.muscleName(x.k))}</span><b class="num">${esc(setsN(x.v))}</b></button>`).join('');
    let rest = '';
    if(d.r.none) rest = '';
    else if(!d.any) rest = `<div class="pg-mb-rest">${esc(st.mb === 'week' ? 'No sets logged this week yet.' : 'No sets logged in these weeks.')}</div>`;
    else {
      if(on.length > 6) rest += `<div class="pg-mb-rest">Also: ${inlineList(on.slice(6))}</div>`;
      if(off.length) rest += `<div class="pg-mb-rest">${esc((d.r.full ? 'Not trained: ' : 'Not yet this week: ') + off.map(x => Ex.muscleName(x.k)).join(', '))}</div>`;
    }
    return `${UI.seg('pg:mb', MB_SEG, st.mb)}
      <div class="pg-mb-note">${esc(d.r.note)}</div>
      ${figureHtml(d, 232)}
      ${chips ? `<div class="pg-mchips">${chips}</div>` : ''}
      ${rest}${extraLine(d)}`;
  }
  function muscleCard(){
    return `${UI.sectionHd('Muscles', 'All muscles', 'nav:go', {to:'muscles'})}
      <section class="card pg-mb" aria-label="Hard sets per muscle">
        <div id="pg-mb-in">${muscleCardInner()}</div>
        <div class="pg-mb-guide">Hard sets per muscle. ${MB_LO} to ${MB_HI} a week suits most people; helping muscles count as half a set. Tap a muscle for details.</div>
      </section>`;
  }

  /* everything the muscle sheet says about one muscle */
  function muscleInfo(m){
    const t = today(), ws = wsOf(t), n = avgWeeks();
    const week = Calc.muscleSets(ws, t)[m] || 0;
    const avg = n ? (Calc.muscleSets(D.add(ws, -7 * n), D.add(ws, -1))[m] || 0) / n : null;
    const from = D.add(ws, -28);
    const ex = {};
    let last = null;
    const ss = Calc.sessions();
    for(let i = ss.length - 1; i >= 0; i--){
      const s = ss[i];
      if(!s || !Array.isArray(s.ex) || s.date > t) continue;
      const inWin = s.date >= from;
      if(!inWin && last) break;
      for(const e of s.ex){
        const def = Ex.get(e.exId), ty = def.t || 'wr';
        const w = def.m === m ? 1 : (def.m2 || []).includes(m) ? 0.5 : 0;
        if(!w) continue;
        const c = e.sets.filter(x => Calc.isWork(x) && Calc.valid(x, ty)).length;
        if(!c) continue;
        if(!last || s.date > last.date) last = {date: s.date, exId: e.exId};
        if(inWin){ const r = ex[e.exId] || (ex[e.exId] = {id: e.exId, n: 0, main: w === 1, last: s.date}); r.n += c * w; if(s.date > r.last) r.last = s.date; }
      }
    }
    return {m, week, avg, n, last, ex: Object.keys(ex).map(k => ex[k]).sort((a, b) => b.n - a.n || Ex.name(a.id).localeCompare(Ex.name(b.id)))};
  }
  function verdictText(info){
    const name = Ex.muscleName(info.m);
    const range = MB_LO + ' to ' + MB_HI;
    if(info.avg == null){
      /* no finished week yet: say what is there, without a verdict on a week still running */
      if(info.week >= MB_LO) return {k: verdictOf(info.week), text: plural(Math.round(info.week), 'hard set') + ' so far this week. ' + (info.week > MB_HI ? 'That is above the ' + range + ' range.' : 'That is inside the ' + range + ' range that suits most people.')};
      return {k: '', text: (info.week > 0 ? setsN(info.week) + ' hard ' + (Math.abs(info.week - 1) < 0.05 ? 'set' : 'sets') + ' so far this week. ' : 'Nothing logged for it this week yet. ') + 'The range to aim for is ' + range + ' hard sets a week.'};
    }
    const k = verdictOf(info.avg);
    const span = info.n === 4 ? 'over the last 4 weeks' : info.n === 1 ? 'last week' : 'over the last ' + info.n + ' weeks';
    const about = 'About ' + setsN(info.avg) + ' hard ' + (Math.abs(info.avg - 1) < 0.05 ? 'set' : 'sets') + ' a week ' + span + '.';
    if(k === 'high') return {k, text: about + ' That is above the ' + range + ' range. It can work if you recover well; if progress stalls or a joint complains, drop a set or two.'};
    if(k === 'ok') return {k, text: about + ' That is inside the ' + range + ' range that suits most people.'};
    if(k === 'low') return {k, text: about + ' That is under the ' + range + ' range. One more exercise for it each week would get you there.' + (SMALL_M.has(info.m) ? ' ' + name + ' also get' + (/s$/.test(name) ? '' : 's') + ' work from bigger lifts, so low is common here.' : '')};
    return {k, text: 'Not trained ' + span + '. The range to aim for is ' + range + ' hard sets a week.'};
  }
  function muscleSheet(m){
    if(!m) return null;
    const info = muscleInfo(m);
    const v = verdictText(info);
    const basis = info.avg != null ? info.avg : info.week;
    const max = Math.max(24, Math.ceil(Math.max(info.week, basis) / 4) * 4);
    const pc = (x) => (clamp(x / max, 0, 1) * 100).toFixed(1) + '%';
    const lastTxt = info.last ? dRel(info.last.date) + ' · ' + Ex.name(info.last.exId) : 'Not logged yet';
    const rows = info.ex.map(x => `<button class="lrow pg-ms-ex" data-act="pg:mEx"${attrs({id: x.id})}>
        <span class="lr-main"><span class="lr-title">${esc(Ex.name(x.id))}</span><span class="lr-sub">${esc((x.main ? 'Main muscle' : 'Helping muscle, counts half') + ' · ' + dRel(x.last))}</span></span>
        <span class="pg-ms-n"><b class="num">${esc(setsN(x.n))}</b><small>${Math.abs(x.n - 1) < 0.05 ? 'set' : 'sets'}</small></span>
        ${ic('chev-r', 16, 'pg-chev')}
      </button>`).join('');
    const body = `<div class="pg-ms-nums">
        <div><div class="pg-lbl">This week</div><div class="pg-ms-v num">${esc(setsN(info.week))}<small>${Math.abs(info.week - 1) < 0.05 ? 'set' : 'sets'}</small></div></div>
        <div><div class="pg-lbl">4-week average</div><div class="pg-ms-v num">${info.avg == null ? '<span class="faint">—</span>' : esc(setsN(info.avg)) + '<small>a week</small>'}</div></div>
      </div>
      <div class="pg-ms-range" aria-hidden="true">
        <div class="pg-ms-track"><i class="pg-ms-band" style="left:${pc(MB_LO)};width:${pc(MB_HI - MB_LO)}"></i>${basis > 0 ? `<i class="pg-ms-dot" style="left:${pc(basis)}"></i>` : ''}</div>
        <div class="pg-ms-scale"><span style="left:0">0</span><span style="left:${pc(MB_LO)}">${MB_LO}</span><span style="left:${pc(MB_HI)}">${MB_HI}</span></div>
      </div>
      <div class="pg-ms-verdict">${v.k ? `<span class="pg-ms-tag ${v.k}">${esc(V_LABEL[v.k])}</span>` : ''}<p>${esc(v.text)}</p></div>
      <div class="pg-ms-last"><span class="pg-lbl">Last trained</span><span>${esc(lastTxt)}</span></div>
      <div class="list-hd">Exercises in the last 4 weeks</div>
      ${rows ? `<div class="list">${rows}</div>` : `<div class="pg-ms-none">${esc(info.last ? 'Nothing for it in the last 4 weeks.' : 'No exercise for it in your log yet.')}</div>`}
      <p class="pg-fine">A hard set is a working set; warm-ups are left out. The main muscle of an exercise counts 1, helping muscles 0.5.</p>`;
    return UI.sheet({title: Ex.muscleName(m), body, cls:'pg-sheet pg-msheet'});
  }

  /* ---- insights (Insights.list): what is going on, one thing to try ---- */
  function insightsBlock(){
    let cards = [];
    try{ cards = Insights.list(3) || []; }catch(e){ logError(e, 'pg.insights'); }
    if(!cards.length) return '';
    const rows = cards.map(c => {
      const tag = c.act ? 'button' : 'div';
      return `<${tag} class="pg-ins${c.tone === 'sun' ? ' sun' : ''}"${c.act ? attrs(Object.assign({act: c.act}, c.data || {})) : ''}>
        <span class="pg-ins-ic">${ic(c.icon || 'info')}</span>
        <span class="pg-ins-main"><b>${esc(c.title || '')}</b>${c.text ? `<span>${esc(c.text)}</span>` : ''}</span>
        ${c.act ? ic('chev-r', 16, 'pg-chev') : ''}
      </${tag}>`;
    }).join('');
    return `${UI.sectionHd('Insights')}<div class="list pg-ins-list">${rows}</div>`;
  }

  /* ---- month: the running month (or the last one with a workout) → the recap sheet ---- */
  /* a month or an all-time total: whole hours from 10 h up ("56 h"), else "9h 40m" */
  function durBrief(sec){ return sec >= 36000 ? esc(F.int(Math.round(sec / 3600))) + '<small>h</small>' : esc(F.dur(sec)); }
  function monthCard(){
    let m = null;
    try{
      m = Insights.month(today());
      if(!m && typeof Insights.months === 'function'){ const ms = Insights.months(); if(ms && ms.length) m = Insights.month(ms[0]); }
    }catch(e){ logError(e, 'pg.month'); m = null; }
    if(!m) return '';
    const v = volParts(m.vol);
    const cells = [`<div><div class="pg-mo-v num">${esc(F.int(m.workouts))}</div><div class="pg-lbl">${m.workouts === 1 ? 'Workout' : 'Workouts'}</div></div>`];
    if(m.dur > 0) cells.push(`<div><div class="pg-mo-v num">${durBrief(m.dur)}</div><div class="pg-lbl">Time</div></div>`);
    cells.push(`<div><div class="pg-mo-v num">${esc(v.n)}<small>${esc(v.u)}</small></div><div class="pg-lbl">Volume</div></div>`);
    cells.push(`<div><div class="pg-mo-v num${m.prCount ? ' pg-sun' : ''}">${esc(F.int(m.prCount || 0))}</div><div class="pg-lbl">${m.prCount === 1 ? 'Record' : 'Records'}</div></div>`);
    let vs = '';
    if(m.prev && m.delta && isNum(m.delta.workouts)){
      const d = m.delta.workouts, pn = D.monthName(m.prev.key, true).split(' ')[0];
      const at = m.partial ? ' at this point' : '';
      vs = d === 0 ? 'As many workouts as ' + pn + at : (d > 0 ? plural(d, 'more workout') : Math.abs(d) + (d === -1 ? ' workout fewer' : ' workouts fewer')) + ' than ' + pn + at;
    }
    return `<button class="card tap pg-month" data-act="pg:recap"${attrs({key: m.key})} aria-label="${esc('Month recap, ' + m.label)}">
      <span class="pg-month-top"><span class="pg-eyebrow">${esc(m.label + (m.partial ? ' · so far' : ''))}</span><span class="pg-month-go">Recap${ic('chev-r', 16)}</span></span>
      <span class="pg-mo-grid n${cells.length}">${cells.join('')}</span>
      ${vs ? `<span class="pg-foot">${esc(vs)}</span>` : ''}
    </button>`;
  }

  /* ---- week by week: workouts or volume, one card ---- */
  /* weeks shown: the last 12, trimmed to the weeks since the owner started (min 4) */
  function chartWeeks(){ return clamp(weeksSinceStart() + 1, 4, 12); }
  /* full weeks (not this one) since the start, each with its goal (the first week is pro-rated) */
  function fullWeeks(ws, target){
    const sk = startKey();
    return ws.slice(0, ws.length - 1).filter(w => w.end >= sk).map(w => Object.assign({goal: Calc.goalFor(w.start, target)}, w));
  }
  function weeksCount(){
    const n = chartWeeks(), ws = weeks(n), target = streakC().target, last = ws.length - 1;
    const full = fullWeeks(ws, target);
    const goalOf = {}; full.forEach(w => { goalOf[w.start] = w.goal; });
    const items = ws.map((w, i) => ({l: dShort(w.start), v: w.count, on: i === last, color: i !== last && goalOf[w.start] && w.count >= goalOf[w.start] ? 'var(--pg-bar-hit)' : null,
      tip: (i === last ? 'This week' : 'Week of ' + dShort(w.start)) + ' · ' + plural(w.count, 'workout')}));
    const avg = full.length ? sum(full, w => w.count) / full.length : null;
    const hits = full.filter(w => w.count >= w.goal).length;
    const trimmed = full.length < n - 1;
    let note;
    if(!full.length) note = 'The average appears after your first full week';
    else if(full.length === 1) note = 'Last week: ' + full[0].count + ' of ' + full[0].goal + (full[0].goal === 1 ? ' workout' : ' workouts');
    else note = 'On target in ' + hits + ' of ' + (trimmed ? 'your ' : 'the last ') + full.length + ' full weeks';
    return {kpi: avg != null ? `<b class="num">${esc(F.n(avg, 1))}</b><span>a week</span>` : '',
      chart: Chart.bars(items, {h:150, w:320, min: target, target, maxLabels:6, fmt: (v) => F.int(v)}),
      legend: `<span><i class="pg-lg-now"></i>This week</span><span><i class="pg-lg-hit"></i>On target</span><span class="pg-lg-line"><b class="pg-dash"></b>Target ${target}</span>`, note: esc(note)};
  }
  function weeksVol(){
    const n = chartWeeks(), ws = weeks(n), last = ws.length - 1;
    if(sum(ws, w => w.vol) <= 0) return {kpi:'', chart:`<div class="chart-empty">Volume shows up once you log weighted sets</div>`, legend:'', note:''};
    const items = ws.map((w, i) => ({l: dShort(w.start), v: volDisp(w.vol), on: i === last, color: i === last ? null : 'var(--pg-bar-hit)',
      tip: (i === last ? 'This week' : 'Week of ' + dShort(w.start)) + ' · ' + F.vol(w.vol)}));
    const full = fullWeeks(ws, 1);
    const avg = full.length ? sum(full, w => w.vol) / full.length : null;
    /* 4 against 4 weeks only when all 8 are weeks since the owner started */
    const p = full.length >= 8 ? pctChange(sum(full.slice(-4), w => w.vol), sum(full.slice(-8, -4), w => w.vol)) : null;
    const v = avg != null ? volParts(avg) : null;
    const note = p != null ? `${deltaPct(p)} <span>last 4 weeks against the 4 before</span>`
      : esc(full.length ? 'Weight × reps of working sets' : 'The average appears after your first full week');
    return {kpi: v ? `<b class="num">${esc(v.n)}<small>${esc(v.u)}</small></b><span>a week</span>` : '',
      chart: Chart.bars(items, {h:150, w:320, target: avg ? volDisp(avg) : 0, maxLabels:6, fmt: (x) => F.compact(x)}),
      legend: `<span><i class="pg-lg-now"></i>This week</span>${avg ? '<span class="pg-lg-line"><b class="pg-dash"></b>Average</span>' : ''}`, note};
  }
  const WK_SEG = [{v:'count', l:'Workouts'}, {v:'vol', l:'Volume'}];
  function weeksCardInner(){
    const c = st.wk === 'vol' ? weeksVol() : weeksCount();
    return `<div class="pg-ch-hd">${UI.seg('pg:wk', WK_SEG, st.wk)}${c.kpi ? `<div class="pg-ch-kpi">${c.kpi}</div>` : ''}</div>
      ${c.chart}
      ${c.legend ? `<div class="legend pg-legend">${c.legend}</div>` : ''}
      ${c.note ? `<div class="pg-ch-note">${c.note}</div>` : ''}`;
  }
  function weeksCard(){
    return `${UI.sectionHd('Week by week')}<section class="card pg-chart-card" aria-label="Week by week" id="pg-wk-in">${weeksCardInner()}</section>`;
  }

  /* ---- training days (heat map) with the all-time totals under it ---- */
  let heatMemo = {key: null, html: ''}, heatH = 0, heatPending = false;
  function heatData(){
    const from = D.add(wsOf(today()), -7 * 25);
    const counts = {}, bonus = new Set();
    let n = 0, b = 0;
    for(const s of Calc.sessions()){
      if(!s || !(s.date >= from)) continue;
      if(Calc.counts(s)){ counts[s.date] = (counts[s.date] || 0) + 1; n++; }
      else { bonus.add(s.date); b++; }
    }
    const weeksN = clamp(weeksSinceStart() + 1, 16, 26);   /* no half-year of empty grid for a new log */
    const key = today() + '|' + S.settings.weekStart + '|' + weeksN + '|' + JSON.stringify(counts) + '|' + Array.from(bonus).sort().join(',');
    return {from, counts, bonus, n, b, weeksN, key, hasBonus: Array.from(bonus).some(k => !counts[k])};
  }
  function heatHtml(h){
    if(heatMemo.key !== h.key) heatMemo = {key: h.key, html: Chart.heat(h.counts, {weeks: h.weeksN, act:'pg:day', bonus: h.bonus})};
    return heatMemo.html;
  }
  /* Chart.heat formats a date label for every cell (slow on phones). It sits below the fold, so when it is not
     memoised yet the grid is filled in right after the first paint instead of blocking the screen. */
  function fillHeat(){
    heatPending = false;
    const slot = document.getElementById('pg-heat-slot');
    if(!slot) return;
    slot.outerHTML = heatHtml(heatData());
    $$('.pg-heat .hm-scroll').forEach(el => { el.scrollLeft = el.scrollWidth; heatH = el.offsetHeight || heatH; });
  }
  /* the habits the old all-time card listed, as one quiet line: usual weekday, usual hour, most used routine */
  function isSyntheticStart(x){
    if(isNum(x.end) || isNum(x.dur)) return false;
    const d = new Date(x.start);
    return d.getHours() === 12 && d.getMinutes() === 0 && d.getSeconds() === 0;
  }
  function hourLabel(h){ try{ return new Date(2020, 0, 1, h).toLocaleTimeString(undefined, {hour:'numeric'}); }catch(e){ return h + ':00'; } }
  function habitLine(){
    return cached('habits', () => {
      const ss = Calc.sessions();
      if(ss.length < 4) return '';
      const cnt = new Map(), hours = new Array(24).fill(0), dows = new Array(7).fill(0);
      for(const x of ss){
        if(validKey(x.date)) dows[D.dow(x.date)]++;
        if(isNum(x.start) && !isSyntheticStart(x)) hours[new Date(x.start).getHours()]++;
        if(x.bonus) continue;
        const key = x.tplId ? 't:' + x.tplId : 'n:' + (x.name || 'Workout');
        const c = cnt.get(key) || {n:0, tplId: x.tplId || null, name: x.name || 'Workout'};
        c.n++; cnt.set(key, c);
      }
      let ph = -1; hours.forEach((c, h) => { if(c > 0 && (ph < 0 || c > hours[ph])) ph = h; });
      let pd = -1; dows.forEach((c, d) => { if(c > 0 && (pd < 0 || c > dows[pd])) pd = d; });
      let fav = null; cnt.forEach(c => { if(!fav || c.n > fav.n) fav = c; });
      const parts = [];
      if(pd >= 0) parts.push(D.dayName(pd, 'long') + 's');
      if(ph >= 0) parts.push('around ' + hourLabel(ph));
      if(fav && fav.n > 1){ const tpl = fav.tplId ? Tpl.get(fav.tplId) : null; parts.push((tpl ? tpl.name : fav.name) + '\u00a0' + fav.n + '×'); }
      return parts.length ? 'Most often: ' + parts.join(' · ') : '';
    });
  }
  function heatCard(){
    const h = heatData();
    let grid;
    if(heatMemo.key === h.key) grid = heatMemo.html;
    else {
      grid = `<div class="pg-heat-slot" id="pg-heat-slot" style="height:${heatH || 150}px" aria-busy="true"></div>`;
      if(!heatPending){ heatPending = true; requestAnimationFrame(() => setTimeout(fillHeat, 0)); }
    }
    const tot = Calc.totals(), sk = startKey();
    const light = Calc.sessions().filter(s => !Calc.counts(s)).length;
    const v = volParts(tot.vol);
    const prs = Calc.prCount();
    return `${UI.sectionHd('Training days')}
      <section class="card pg-heat" aria-label="Training days">
        ${grid}
        <div class="pg-heat-lg"><span class="pg-heat-scale">Fewer<i class="hm-c"></i><i class="hm-c l2"></i><i class="hm-c l3"></i><i class="hm-c l4"></i>More</span>${h.hasBonus ? '<span class="pg-heat-scale"><i class="hm-c bonus"></i>Light session</span>' : ''}</div>
        <div class="pg-tot">
          <div class="pg-tot-hd"><span class="pg-eyebrow">All time</span><span class="pg-tot-since">${esc('Since ' + D.monthName(sk, true) + (light ? ' · ' + plural(light, 'light session') + ' included' : ''))}</span></div>
          <div class="pg-mo-grid n4">
            <div><div class="pg-mo-v num">${esc(F.int(tot.sessions))}</div><div class="pg-lbl">${tot.sessions === 1 ? 'Workout' : 'Workouts'}</div></div>
            <div><div class="pg-mo-v num">${tot.dur ? durBrief(tot.dur) : '<span class="faint">—</span>'}</div><div class="pg-lbl">Time</div></div>
            <div><div class="pg-mo-v num">${esc(v.n)}<small>${esc(v.u)}</small></div><div class="pg-lbl">Volume</div></div>
            <div><div class="pg-mo-v num${prs ? ' pg-sun' : ''}">${esc(F.int(prs))}</div><div class="pg-lbl">${prs === 1 ? 'Record' : 'Records'}</div></div>
          </div>
          ${habitLine() ? `<div class="pg-foot">${esc(habitLine())}</div>` : ''}
        </div>
      </section>`;
  }

  function overviewEmpty(){
    return `<div class="card pg-empty-card">${UI.empty({icon:'chart', title:'Nothing logged yet', text:'After your first workout this page shows your week, the muscles you trained and your records.', cta:{label:'Go to Train', act:'nav:tab', data:{tab:'train'}, icon:'dumbbell'}})}</div>
      <button class="card tap pg-bw-teaser" data-act="pg:seg" data-v="body">
        <span class="pg-tile">${ic('scale')}</span><span class="grow"><b>Bodyweight and measurements</b><span>These can be logged any time, with or without a workout.</span></span>${ic('chev-r', 18)}
      </button>`;
  }
  function overview(){
    if(!Calc.sessions().length) return blk(0, overviewEmpty());
    let i = 0;
    const ins = insightsBlock(), mo = monthCard();
    return blk(i++, weekCard()) + blk(i++, muscleCard(), 'pg-sec') + (ins ? blk(i++, ins, 'pg-sec') : '') + (mo ? blk(i++, mo, 'pg-sec') : '')
      + blk(i++, weeksCard(), 'pg-sec') + blk(i++, heatCard(), 'pg-sec');
  }

  /* ==================================================================
     LIFTS — key lifts, every lift (best, trend, plateau flag), recent records
     ================================================================== */
  /* trend of one lift: its best in the last 4 weeks against the 4 weeks before */
  function keyLift(id){
    return cached('kl:' + id, () => {
      const t = Ex.type(id), metric = liftMetric(id);
      const ser = Calc.series(id);
      const name = Ex.name(id);
      if(!ser.length) return {id, name, none:true, t, metric};
      const t0 = today(), k28 = D.add(t0, -28), k56 = D.add(t0, -56);
      const recent8 = maxIn(ser.filter(p => p.date > k56), p => p[metric]);
      const allBest = maxIn(ser, p => p[metric]);
      const cur4 = maxIn(ser.filter(p => p.date > k28), p => p[metric]);
      let base = maxIn(ser.filter(p => p.date > k56 && p.date <= k28), p => p[metric]);
      if(base == null){ const before = ser.filter(p => p.date <= k28); if(before.length) base = before[before.length - 1][metric]; }
      return {id, name, t, metric, best: recent8 != null && recent8 > 0 ? recent8 : allBest, allTime: !(recent8 != null && recent8 > 0),
        change: cur4 != null ? pctChange(cur4, base) : null, idle: cur4 == null,
        spark: ser.slice(-10).map(p => dispMetric(metric, p[metric])), last: ser[ser.length - 1].date};
    });
  }
  function plateauOf(id){ try{ return Insights.plateau(id) || null; }catch(e){ logError(e, 'pg.plateau'); return null; } }
  function flatTag(p){ return p ? `<span class="pg-flat">${ic('trend-flat', 13)}${esc(p.msg || 'No new best lately')}</span>` : ''; }
  /* the trend arrow of a lift row */
  function trendHtml(k){
    if(!k || k.none || k.idle) return '';
    if(k.change == null) return '<span class="pg-d flat">New</span>';
    if(Math.abs(k.change) < 0.005) return '<span class="pg-d flat">Steady</span>';
    return deltaPct(k.change);
  }
  function liftValueParts(k){
    if(k.metric === 'e1rm') return {v: U.num(k.best), u: U.u, l:'Est. 1RM'};
    if(k.metric === 'reps') return {v: F.int(k.best), u:'', l: k.best === 1 ? 'rep' : 'reps'};
    if(k.metric === 't') return {v: F.clock(k.best), u:'', l:'hold'};
    if(k.metric === 'd') return {v: F.n(U.distDisp(k.best), 2), u: U.distLabel(), l:'farthest'};
    return {v: F.n(k.best, 1), u:'', l:''};
  }
  function keyLiftsSection(){
    const ids = pins();
    if(!ids.length) return '';
    let anyOld = false;
    const rows = ids.map(id => {
      const k = keyLift(id);
      if(k.none){
        return `<button class="pg-kl" data-act="ex:open"${attrs({id})}><span class="pg-kl-main"><span class="pg-kl-n">${esc(k.name)}</span><span class="pg-kl-s">No sessions yet</span></span><span class="pg-kl-r faint">—</span></button>`;
      }
      const vp = liftValueParts(k);
      const pl = plateauOf(id);
      const sub = pl ? flatTag(pl) : k.idle ? '<span class="faint">Not trained in the last 4 weeks</span>' : trendHtml(k) + '<span class="pg-sep">·</span><span>' + esc(dRel(k.last)) + '</span>';
      if(k.allTime) anyOld = true;
      return `<button class="pg-kl" data-act="ex:open"${attrs({id})}>
        <span class="pg-kl-main"><span class="pg-kl-n">${esc(k.name)}</span><span class="pg-kl-s">${sub}</span></span>
        <span class="pg-kl-spark">${Chart.spark(k.spark, {w:62, h:28, color: k.idle ? 'var(--text-3)' : 'var(--accent)'})}</span>
        <span class="pg-kl-r"><span class="pg-kl-v num">${esc(vp.v)}${vp.u ? `<small>${esc(vp.u)}</small>` : ''}</span><span class="pg-kl-l">${esc(vp.l)}${k.allTime ? '<sup class="pg-kl-ast">*</sup>' : ''}</span></span>
      </button>`;
    }).join('');
    return `${UI.sectionHd('Key lifts', 'Edit', 'pg:pins')}<div class="list pg-kl-list">${rows}</div>
      <p class="pg-fine">Best of the last 8 weeks${anyOld ? ' (* all-time best, not trained lately)' : ''}.</p>`;
  }

  let recCache = {key:'', rows:[]};
  function recRows(){
    const key = Store.rev + '|' + U.u + '|' + today();
    if(recCache.key === key) return recCache.rows;
    const rows = Calc.usedExIds().map(id => {
      const r = recordsOf(id);
      if(!r.sessions) return null;
      const e = Ex.get(id);
      return {id, name: e.name, hay: (e.name + ' ' + Ex.muscleName(e.m) + ' ' + (e.aka || '')).toLowerCase(), r, h: headline(r), last: r.last || '', k: keyLift(id), pl: plateauOf(id)};
    }).filter(Boolean);
    recCache = {key, rows};
    return rows;
  }
  const REC_SORT = [{v:'recent', l:'Recent'}, {v:'az', l:'A–Z'}];
  function recListHtml(){
    let rows = recRows();
    const q = st.recQ.trim().toLowerCase();
    if(q){ const terms = q.split(/\s+/); rows = rows.filter(x => terms.every(t => x.hay.includes(t))); }
    const byRecent = (a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.name.localeCompare(b.name));
    rows = rows.slice().sort(st.recSort === 'az' ? ((a, b) => a.name.localeCompare(b.name)) : byRecent);
    if(!rows.length){
      return q ? `<div class="pg-noresults">${ic('search', 22)}<b>No matches</b><span>${esc('Nothing matches “' + st.recQ.trim() + '”')}</span></div>` : '';
    }
    const flats = rows.filter(x => x.pl).length;
    return `<div class="list pg-rec-list">${rows.map(x => {
      const h = x.h;
      const tr = x.pl ? '' : trendHtml(x.k);   /* a flagged lift shows its flag, not an arrow that says the opposite */
      const sub = [h && h.sub, h && h.date ? dRel(h.date) : (x.last ? dRel(x.last) : '')].filter(Boolean).join(' · ');
      return `<button class="lrow pg-rec" data-act="ex:open"${attrs({id: x.id})}>
        <span class="lr-main"><span class="lr-title">${esc(x.name)}</span><span class="lr-sub">${tr ? tr + '<span class="pg-sep">·</span>' : ''}${esc(sub)}</span>${x.pl ? flatTag(x.pl) : ''}</span>
        <span class="pg-rec-r">${h ? `<b class="num">${esc(h.v)}</b><small>${esc(h.l)}</small>` : '<small>—</small>'}</span>
        ${ic('chev-r', 16, 'pg-chev')}
      </button>`;
    }).join('')}</div><div class="pg-count">${esc(plural(rows.length, 'lift') + (flats ? ' · ' + flats + ' without a new best lately' : ''))}</div>`;
  }
  /* the headline kind of a record row: the most telling record first */
  const PR_PRI = {e1rm:0, weight:1, reps:2, time:3, distance:4};
  const pri = (k) => (k in PR_PRI ? PR_PRI[k] : 9);
  /* one row per exercise per session (= one record in Calc.prCount) */
  function prGroups(){
    return cached('prGroups', () => {
      const feed = Calc.prMap().feed;
      const map = new Map(), out = [];
      for(const r of feed){
        const k = r.sid + '|' + r.exId;
        let g = map.get(k);
        if(!g){ g = {top: r, recs: [r]}; map.set(k, g); out.push(g); continue; }
        g.recs.push(r);
        if(pri(r.kind) < pri(g.top.kind)) g.top = r;
      }
      return out;
    });
  }
  function prFeedHtml(first){
    const groups = prGroups();
    if(!groups.length) return '';
    const base = first ? 10 : 5;
    const n = st.feedAll ? Math.min(groups.length, 60) : base;
    const items = groups.slice(0, n).map(g => {
      const r = g.top, t = Ex.type(r.exId);
      /* the big number always matches its own label; other records from the same session are small tags */
      const also = g.recs.filter(x => x !== r && x.kind !== r.kind).sort((a, b) => pri(a.kind) - pri(b.kind))
        .filter((x, i, arr) => arr.findIndex(y => y.kind === x.kind) === i)
        .map(x => `<span class="pg-pr-tag">${esc((PR_LABEL[x.kind] || 'Record') + ' ' + prValue(x))}</span>`).join('');
      return `<button class="lrow pg-pr" data-act="ex:open"${attrs({id: r.exId})}>
        <span class="lr-icon pg-pr-ic">${ic('star')}</span>
        <span class="lr-main"><span class="lr-title">${esc(Ex.name(r.exId))}</span><span class="lr-sub">${esc(dRel(r.date) + (r.set ? ' · ' + F.set(r.set, t) : ''))}</span>${also ? `<span class="pg-pr-tags">${also}</span>` : ''}</span>
        <span class="pg-rec-r"><b class="num">${esc(prValue(r))}</b><small>${esc(PR_LABEL[r.kind] || 'Record')}</small></span>
      </button>`;
    }).join('');
    const more = groups.length > base ? `<button class="btn ghost block pg-more" data-act="pg:feedAll">${st.feedAll ? ic('chev-u') + 'Show fewer' : ic('chev-d') + 'Show more'}</button>` : '';
    return `<div class="section-hd"><h2>Recent records</h2><span class="pg-hd-meta">${esc(F.int(Calc.prCount()) + ' in all')}</span></div><div class="list pg-feed">${items}</div>${more}`;
  }
  function liftsList(){
    return `<div class="section-hd"><h2>All lifts</h2></div>
      <div class="pg-rec-tools">
        <div class="search">${ic('search')}<input class="input" id="pg-rec-q" type="search" placeholder="Search lifts" aria-label="Search lifts" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" value="${esc(st.recQ)}" data-input="pg:recQ"></div>
        ${UI.seg('pg:recSort', REC_SORT, st.recSort)}
      </div>
      <div id="pg-rec-list">${recListHtml()}</div>
      <p class="pg-fine">▲ ▼ compare the best of the last 4 weeks with the 4 weeks before.</p>`;
  }
  /* recordsFirst: the pushed "Records" page leads with the records, the Lifts face with the lifts */
  function recordsView(recordsFirst){
    if(!recRows().length){
      return blk(0, `<div class="card pg-empty-card">${UI.empty({icon:'trend-up', title:'No lifts yet', text:'After your first workout every lift shows up here with its best, its trend and its records.', cta:{label:'Go to Train', act:'nav:tab', data:{tab:'train'}, icon:'dumbbell'}})}</div>`);
    }
    const feedIn = prFeedHtml(recordsFirst);
    const feed = feedIn ? `<div id="pg-feed"${attrs({first: recordsFirst ? 1 : 0})}>${feedIn}</div>` : '';
    const kl = recordsFirst ? '' : keyLiftsSection();
    const parts = recordsFirst ? [feed, liftsList()] : [kl, liftsList(), feed];
    let i = 0;
    return parts.filter(Boolean).map(h => blk(i, h, i++ ? 'pg-sec' : '')).join('');
  }

  /* ==================================================================
     BODY
     ================================================================== */
  function bodyEntries(){
    return (Array.isArray(S.body) ? S.body : []).filter(b => b && typeof b === 'object' && validKey(b.date)).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  const weighIns = () => bodyEntries().filter(b => isNum(b.w) && b.w > 0);
  function bwGoal(){
    const gs = (Array.isArray(S.goals) ? S.goals : []).filter(g => g && g.type === 'bw' && isNum(g.target) && g.target > 0);
    if(!gs.length) return null;
    const open = gs.filter(g => !g.doneAt);
    const pool = open.length ? open : gs;
    return pool.slice().sort((a, b) => (b.created || 0) - (a.created || 0))[0];
  }
  function goalStart(g, ws){
    if(!ws.length) return null;
    const ck = isNum(g.created) ? D.fromTs(g.created) : ws[0].date;
    let ref = null;
    for(const e of ws){ if(e.date <= ck) ref = e; }
    return (ref || ws[0]).w;
  }
  function goalInfo(ws){
    const g = bwGoal();
    if(!g || !ws.length) return g ? {g, cur:null} : null;
    const cur = ws[ws.length - 1].w;
    let start = goalStart(g, ws);
    if(!isNum(start)) start = cur;
    const dir = start > g.target ? 'down' : 'up';
    const reached = dir === 'down' ? cur <= g.target + 0.05 : cur >= g.target - 0.05;
    const span = Math.abs(start - g.target);
    const prog = reached ? 1 : span > 0 ? clamp((dir === 'down' ? start - cur : cur - start) / span, 0, 1) : 0;
    return {g, cur, start, dir, reached, prog, left: Math.abs(cur - g.target)};
  }
  /* bodyweight change over N days — Calc.bodyChange(N), the exact number Home shows */
  function changeOver(days){
    let ch = null;
    try{ ch = Calc.bodyChange(days); }catch(e){ ch = null; }
    if(!ch || !isNum(ch.delta) || !validKey(ch.fromDate) || !validKey(ch.toDate)) return null;
    const span = D.diff(ch.toDate, ch.fromDate);
    return {d: ch.delta, from: ch.fromDate, label: Math.abs(span - days) <= Math.max(7, days * 0.12) ? days + ' days' : 'Since ' + dShort(ch.fromDate)};
  }
  /* ▲/▼ like Home: green when it moves toward the goal, neutral otherwise */
  function changeChip(ch, gi){
    if(!ch) return '';
    const d = ch.d, abs = Math.abs(d);
    const shown = U.isLb() ? abs / LB : abs;
    const flat = shown < 0.05;
    const good = !flat && gi && gi.g && !gi.g.doneAt && (gi.dir === 'down') === (d < 0);
    return `<div class="pg-bw-chip ${flat ? 'flat' : good ? 'good' : 'neu'}"><span class="pg-bw-chip-l">${esc(ch.label)}</span><span class="pg-bw-chip-v num">${flat ? 'No change' : `${d < 0 ? DOWN : UP} ${esc(F.n(shown, 1) + ' ' + U.u)}`}</span></div>`;
  }
  function movingAvg(ws, n){
    const out = {};
    let acc = 0;
    for(let i = 0; i < ws.length; i++){
      acc += ws[i].w;
      if(i >= n) acc -= ws[i - n].w;
      out[ws[i].date] = acc / Math.min(n, i + 1);
    }
    return out;
  }
  /* move core's goal label from the right edge (where the latest weigh-ins are) to the left end of the line */
  function goalLabelLeft(html, pts, goalY){
    const m = /<text class="goal-label" x="[\d.]+" y="(-?[\d.]+)" text-anchor="end">/.exec(html);
    if(!m) return html;
    const ys = pts.map(p => p.y).concat([goalY]);
    const span = (Math.max(...ys) - Math.min(...ys)) || 1;
    const x0 = pts[0].x, x1 = pts[pts.length - 1].x, xs = (x1 - x0) || 1;
    /* weigh-ins sitting just above the goal line on the left → put the label under the line */
    const crowded = pts.some(p => (p.x - x0) / xs < 0.2 && p.y >= goalY && (p.y - goalY) / span < 0.16);
    const y = (+m[1] + (crowded ? 15 : 0)).toFixed(1);
    return html.replace(m[0], `<text class="goal-label" x="44" y="${y}" text-anchor="start">`);
  }
  function bwChart(ws, gi){
    const days = RANGE_DAYS[st.bodyRange] || 0;
    const cut = days ? D.add(today(), -days) : '';
    const inR = ws.filter(e => !cut || e.date >= cut);
    if(!inR.length) return `<div class="chart-empty">No weigh-ins in this range</div>`;
    const ma = movingAvg(ws, 7);
    const span = D.diff(inR[inR.length - 1].date, inR[0].date);
    const xFmt = span > 300 ? (x) => D.fmt(D.fromTs(x), {month:'short', year:'numeric'}) : (x) => dShort(D.fromTs(x));
    const pts = inR.map(e => ({x: D.parse(e.date).getTime(), y: U.toDisp(e.w), tip: dShort(e.date) + ' · ' + wFmt(e.w)}));
    const maPts = inR.map(e => [D.parse(e.date).getTime(), U.toDisp(ma[e.date])]);
    const goal = gi && gi.g && !gi.g.doneAt ? {y: U.toDisp(gi.g.target), label: 'Goal ' + U.num(gi.g.target)} : null;
    let html = Chart.line(pts, {h:170, w:320, goal, dots: inR.length <= 40, area: false, xFmt, yFmt: (v) => F.n(v, 1),
      extraPath: inR.length > 2 ? (sx, sy) => maPts.map((p, i) => (i ? 'L' : 'M') + sx(p[0]).toFixed(1) + ' ' + sy(p[1]).toFixed(1)).join('') : null});
    if(goal) html = goalLabelLeft(html, pts, goal.y);
    return inR.length > 60 ? `<div class="pg-bw-dense">${html}</div>` : html;
  }
  function bwCard(){
    const ws = weighIns();
    if(!ws.length){
      return `<section class="card pg-bw-empty">
        <div class="pg-bw-empty-ic">${ic('scale')}</div>
        <h3>Track your bodyweight</h3>
        <p>Weigh in once or twice a week. The trend line smooths out daily swings.</p>
        <button class="btn primary block" data-act="pg:logW">${ic('plus')}Log weight</button>
      </section>`;
    }
    const last = ws[ws.length - 1];
    const gi = goalInfo(ws);
    const ma = movingAvg(ws, 7);
    const c30 = changeOver(30), c90 = changeOver(90);
    let chips = changeChip(c30, gi) + (c90 && (!c30 || c90.from !== c30.from) ? changeChip(c90, gi) : '');
    if(!chips && ws.length > 1) chips = changeChip({d: last.w - ws[0].w, from: ws[0].date, label: 'Since ' + dShort(ws[0].date)}, gi);
    const goalHtml = (() => {
      if(!gi || !gi.g) return `<button class="pg-goal-set" data-act="pg:goal">${ic('target', 16)}<span>Set a goal weight</span>${ic('chev-r', 16)}</button>`;
      const g = gi.g;
      if(gi.reached || g.doneAt){
        return `<button class="pg-goal done" data-act="pg:goal"><div class="between"><span class="pg-goal-t">${ic('check', 15)}Goal ${esc(U.fmt(g.target))} reached</span><span class="pg-goal-x">Set a new goal</span></div></button>`;
      }
      return `<button class="pg-goal" data-act="pg:goal">
        <div class="between"><span class="pg-goal-t">${ic('target', 15)}Goal ${esc(U.fmt(g.target))}</span><span class="pg-goal-x num">${esc(F.n(Math.abs((U.toDisp(gi.cur) || 0) - (U.toDisp(g.target) || 0)), 1) + ' ' + U.u + ' to go')}</span></div>
        ${UI.bar(gi.prog, 'pg-goal-bar')}
        <div class="pg-goal-s"><span>Start ${esc(U.fmt(gi.start))}</span><span>${esc(F.n(gi.prog * 100, 0))}%</span></div>
      </button>`;
    })();
    const trend = ws.length > 2 ? `<span class="pg-sep">·</span><span class="nowrap">Trend ${esc(U.fmt(ma[last.date], 1))}</span>` : '';
    return `<section class="card pg-bw">
      <div class="pg-bw-top">
        <div class="grow">
          <div class="pg-eyebrow">Bodyweight</div>
          <div class="pg-bw-v num">${esc(U.num(last.w))}<small>${esc(U.u)}</small></div>
          <div class="pg-bw-d"><span class="nowrap">${esc(dRel(last.date))}</span>${trend}</div>
        </div>
        <button class="btn primary sm pg-logw" data-act="pg:logW">${ic('plus')}Log weight</button>
      </div>
      ${chips ? `<div class="pg-bw-chips">${chips}</div>` : ''}
      <div class="pg-bw-chart">
        ${UI.seg('pg:bodyRange', [{v:'1m', l:'1M'}, {v:'3m', l:'3M'}, {v:'1y', l:'1Y'}, {v:'all', l:'All'}], st.bodyRange)}
        <div id="pg-bw-ch" class="mt-3">${bwChart(ws, gi)}</div>
        <div class="legend pg-legend">${ws.length > 2 ? '<span class="pg-lg-line"><b class="pg-dash trend"></b>7-entry trend</span>' : ''}<span class="pg-lg-line"><b class="pg-dash raw"></b>Weigh-ins</span>${gi && gi.g && !gi.g.doneAt ? '<span class="pg-lg-line"><b class="pg-dash ok"></b>Goal</span>' : ''}</div>
      </div>
      ${goalHtml}
    </section>`;
  }
  function bfCard(){
    const es = bodyEntries().filter(b => isNum(b.bf) && b.bf > 0);
    if(es.length < 2) return '';
    const last = es[es.length - 1], first = es[0];
    const d = last.bf - first.bf;
    const pts = es.map(e => ({x: D.parse(e.date).getTime(), y: e.bf, tip: dShort(e.date) + ' · ' + F.n(e.bf, 1) + '%'}));
    return `<section class="card pg-chart-card pg-bf">
      <div class="pg-ch-hd"><div><h3>Body fat</h3><div class="pg-ch-sub">${esc(plural(es.length, 'entry', 'entries') + ' since ' + dShort(first.date))}</div></div>
        <div class="pg-ch-kpi"><b class="num">${esc(F.n(last.bf, 1))}<small>%</small></b><span>${Math.abs(d) < 0.05 ? 'No change' : `<span class="pg-d neu">${d > 0 ? UP : DOWN} ${esc(F.n(Math.abs(d), 1))} pts</span>`}</span></div></div>
      ${Chart.line(pts, {h:130, w:320, yFmt: (v) => F.n(v, 1) + '%'})}
    </section>`;
  }
  function measCard(){
    const es = bodyEntries();
    const firstBy = {}, lastBy = {};
    es.forEach(e => { if(!e.m || typeof e.m !== 'object') return; MEAS.forEach(([k]) => { const v = e.m[k]; if(isNum(v) && v > 0){ if(!firstBy[k]) firstBy[k] = {v, date: e.date}; lastBy[k] = {v, date: e.date}; } }); });
    const keys = MEAS.filter(([k]) => lastBy[k]);
    if(!keys.length){
      return `<section class="card pg-meas-empty">
        <div class="row-flex"><span class="pg-tile">${ic('ruler')}</span><div class="grow"><b>Measurements</b><p>Waist, chest, arms and more. They show changes the scale misses.</p></div></div>
        <button class="btn tinted block mt-3" data-act="pg:logM">${ic('plus')}Log measurements</button>
      </section>`;
    }
    const latestDate = keys.reduce((m, [k]) => (lastBy[k].date > m ? lastBy[k].date : m), '');
    const tiles = keys.map(([k, label]) => {
      const a = firstBy[k], b = lastBy[k];
      const dv = U.lenDisp(b.v) - U.lenDisp(a.v);
      const ch = a.date === b.date ? '<span class="faint">First entry</span>' : Math.abs(dv) < 0.05 ? '<span class="faint">No change</span>'
        : `<span class="pg-mt-d">${dv > 0 ? UP : DOWN} ${esc(F.n(Math.abs(dv), 1) + ' ' + U.lenLabel())}</span><span class="faint"> since ${esc(dShort(a.date))}</span>`;
      return `<div class="pg-mt"><div class="pg-mt-l">${esc(label)}</div><div class="pg-mt-v num">${esc(F.n(U.lenDisp(b.v), 1))}<small>${esc(U.lenLabel())}</small></div><div class="pg-mt-s">${ch}</div></div>`;
    }).join('');
    return `<section class="card pg-meas">
      <div class="pg-ch-hd"><div><h3>Measurements</h3><div class="pg-ch-sub">Latest · ${esc(dRel(latestDate))}</div></div>
        <button class="btn tinted sm" data-act="pg:logM">${ic('plus')}Log</button></div>
      <div class="pg-mt-grid">${tiles}</div>
    </section>`;
  }
  function entriesCard(){
    const es = bodyEntries().slice().reverse();
    if(!es.length) return '';
    const n = st.bodyAll ? Math.min(es.length, 400) : 8;
    const rows = es.slice(0, n).map((e, i) => {
      let delta = '';
      const nextW = es.slice(i + 1).find(x => isNum(x.w) && x.w > 0);
      if(isNum(e.w) && e.w > 0 && nextW){ const d = U.toDisp(e.w) - U.toDisp(nextW.w); delta = Math.abs(d) < 0.05 ? '' : `<span class="pg-en-d">${d > 0 ? UP : DOWN} ${esc(F.n(Math.abs(d), 1))}</span>`; }
      const mCount = e.m && typeof e.m === 'object' ? MEAS.filter(([k]) => isNum(e.m[k]) && e.m[k] > 0).length : 0;
      const bits = [];
      if(isNum(e.bf) && e.bf > 0) bits.push(F.n(e.bf, 1) + '% body fat');
      if(mCount) bits.push(plural(mCount, 'measurement'));
      return `<button class="lrow pg-en" data-act="pg:bodyEdit"${attrs({date: e.date})}>
        <span class="lr-main"><span class="lr-title">${esc(dFull(e.date))}</span>${bits.length ? `<span class="lr-sub">${esc(bits.join(' · '))}</span>` : ''}</span>
        <span class="pg-en-r">${isNum(e.w) && e.w > 0 ? `<b class="num">${esc(wFmt(e.w))}</b>${delta}` : `<span class="faint">${ic('ruler', 16)}</span>`}</span>
        ${ic('chev-r', 16, 'pg-chev')}
      </button>`;
    }).join('');
    const more = es.length > 8 ? `<button class="btn ghost block pg-more" data-act="pg:bodyAll">${st.bodyAll ? ic('chev-u') + 'Show less' : ic('chev-d') + 'Show all ' + es.length}</button>` : '';
    return `${UI.sectionHd('Entries')}<div class="list pg-en-list">${rows}</div>${more}`;
  }
  function bodyView(){
    const has = bodyEntries().length > 0;
    let i = 0;
    return blk(i++, bwCard()) + blk(i++, bfCard(), 'pg-gap') + blk(i++, measCard(), 'pg-gap') + (has ? blk(i++, entriesCard(), 'pg-sec') : '');
  }

  /* ---- body sheets (log weight / measurements / edit) ---- */
  /* a typical bodyweight to start the ± stepper from when there's no earlier weigh-in */
  const typicalW = () => (U.isLb() ? 165 : 75);
  function fieldW(kg){
    return `<div class="stepper pg-step">
      <button class="icon-btn" type="button" data-act="pg:wStep" data-d="-1" aria-label="Decrease">${ic('minus')}</button>
      <input class="input num" id="pg-f-w" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${esc('e.g. ' + typicalW())}" value="${esc(kg == null ? '' : U.input(kg))}" data-enter="pg:bodySave" aria-label="Weight in ${esc(U.u)}">
      <button class="icon-btn" type="button" data-act="pg:wStep" data-d="1" aria-label="Increase">${ic('plus')}</button>
    </div>`;
  }
  function fieldBf(v){
    return `<div class="input-suffix"><input class="input" id="pg-f-bf" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="Optional" value="${esc(isNum(v) ? String(round2(v)) : '')}" data-enter="pg:bodySave" aria-label="Body fat in percent"><span>%</span></div>`;
  }
  function fieldDate(key){
    return `<input class="input" id="pg-f-date" type="date" value="${esc(key)}" max="${esc(today())}" data-change="pg:fDate" aria-label="Date">`;
  }
  function measFields(m, ph){
    m = m || {}; ph = ph || {};
    return `<div class="pg-mf-grid">${MEAS.map(([k, label]) => `<label class="pg-mf"><span>${esc(label)}</span><div class="input-suffix"><input class="input" data-mk="${k}" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="${esc(isNum(ph[k]) ? F.n(U.lenDisp(ph[k]), 1) : '—')}" value="${esc(isNum(m[k]) ? String(U.lenDisp(m[k])) : '')}"><span>${esc(U.lenLabel())}</span></div></label>`).join('')}</div>`;
  }
  function latestMeas(){
    const out = {};
    bodyEntries().forEach(e => { if(e.m && typeof e.m === 'object') MEAS.forEach(([k]) => { if(isNum(e.m[k]) && e.m[k] > 0) out[k] = e.m[k]; }); });
    return out;
  }
  function entryOn(key){ return (S.body || []).find(b => b && b.date === key) || null; }
  function dateHint(key){
    const e = entryOn(key);
    if(!bs || bs.mode === 'edit') return '';
    if(e && bs.mode === 'w' && isNum(e.w)) return 'You already logged ' + wFmt(e.w) + ' on this day. Saving replaces it.';
    if(e && bs.mode === 'm' && e.m && Object.keys(e.m).length) return 'Adds to the measurements already logged on this day.';
    return '';
  }
  function openBodySheet(mode, entry){
    const t = today();
    const ws = weighIns();
    const lastW = ws.length ? ws[ws.length - 1].w : null;
    const key = entry ? entry.date : t;
    let body = '', title = '', foot = '';
    if(mode === 'w'){
      const ex = entryOn(key);
      title = 'Log weight';
      body = `${UI.field('Date', fieldDate(key))}
        ${UI.field('Weight (' + U.u + ')', fieldW(ex && isNum(ex.w) ? ex.w : lastW), lastW != null ? 'Last: ' + wFmt(lastW) + ' · ' + dRel(ws[ws.length - 1].date) : 'Weigh in at the same time of day for the cleanest trend.')}
        ${UI.field('Body fat', fieldBf(ex && isNum(ex.bf) ? ex.bf : null))}
        <div class="pg-f-hint" id="pg-f-hint"></div>`;
      foot = `<button class="btn primary lg" data-act="pg:bodySave">${ic('check')}Save</button>`;
    } else if(mode === 'm'){
      title = 'Log measurements';
      body = `${UI.field('Date', fieldDate(key))}
        <p class="pg-f-p">Fill in only what you measured. Placeholders show your last values.</p>
        ${measFields(null, latestMeas())}
        <div class="pg-f-hint" id="pg-f-hint"></div>`;
      foot = `<button class="btn primary lg" data-act="pg:bodySave">${ic('check')}Save</button>`;
    } else {
      title = 'Edit entry';
      body = `${UI.field('Date', fieldDate(key))}
        ${UI.field('Weight (' + U.u + ')', fieldW(isNum(entry.w) && entry.w > 0 ? entry.w : null))}
        ${UI.field('Body fat', fieldBf(isNum(entry.bf) ? entry.bf : null))}
        <div class="label pg-f-lbl">Measurements</div>
        ${measFields(entry.m, {})}`;
      foot = `<button class="btn danger" data-act="pg:bodyDel">${ic('trash')}Delete</button><button class="btn primary" data-act="pg:bodySave">${ic('check')}Save</button>`;
    }
    const sheet = UI.sheet({title, body, footer: foot, cls:'pg-sheet', onClose: () => { if(bs && bs.sheet === sheet) bs = null; }});
    bs = {mode, sheet, entry: entry || null};
    const h = $('#pg-f-hint', sheet.el); if(h) h.textContent = dateHint(key);
    if(mode === 'w'){ setTimeout(() => { const i = $('#pg-f-w', sheet.el); if(i && !IS_IOS){ try{ i.focus(); i.select(); }catch(e){} } }, 380); }
    return sheet;
  }
  function readMeas(el){
    const out = {}; let bad = null;
    $$('[data-mk]', el).forEach(inp => {
      const raw = inp.value.trim(); if(!raw) return;
      const cm = U.lenToCm(raw);
      if(cm == null || cm < 5 || cm > 300){ bad = bad || inp; return; }
      out[inp.dataset.mk] = cm;   /* stored as entered (converted, never rounded) */
    });
    return {m: out, bad};
  }
  function sortBody(){ S.body.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); }
  function goalCheck(){
    const ws = weighIns();
    const gi = goalInfo(ws);
    if(!gi || !gi.g || gi.g.doneAt || !gi.reached || gi.cur == null) return;
    gi.g.doneAt = Date.now();
    Store.commit();
    UI.celebrate({title:'Goal weight reached', msg:'You are at ' + U.fmt(gi.cur) + '. The goal was ' + U.fmt(gi.g.target) + '.', icon:'target', btn:'Done', confetti:false});
  }
  async function bodySave(){
    if(!bs || bs.sheet.closed) return;
    const el = bs.sheet.el, mode = bs.mode;
    const date = ($('#pg-f-date', el) || {}).value || today();
    if(!validKey(date)){ UI.toast('Pick a valid date', {type:'err'}); return; }
    if(date > today()){ UI.toast('Pick today or an earlier date', {type:'err'}); return; }
    let w = null, bf = null;
    if(mode !== 'm'){
      const wi = $('#pg-f-w', el), raw = wi ? wi.value.trim() : '';
      if(raw){ w = U.toKg(raw); if(w == null || w < 20 || w > 400){ UI.toast('Enter a weight between ' + U.fmt(20, 0) + ' and ' + U.fmt(400, 0), {type:'err'}); wi.focus(); return; } }
      else if(mode === 'w'){ UI.toast('Enter your weight', {type:'err'}); if(wi) wi.focus(); return; }
      const bi = $('#pg-f-bf', el), braw = bi ? bi.value.trim() : '';
      if(braw){ bf = parseNum(braw); if(bf == null || bf < 2 || bf > 75){ UI.toast('Body fat should be between 2 and 75%', {type:'err'}); bi.focus(); return; } }
    }
    let m = {};
    if(mode !== 'w'){
      const r = readMeas(el);
      if(r.bad){ UI.toast('Check that measurement, it looks off', {type:'err'}); r.bad.focus(); return; }
      m = r.m;
      if(mode === 'm' && !Object.keys(m).length){ UI.toast('Enter at least one measurement', {type:'err'}); return; }
    }
    if(!Array.isArray(S.body)) S.body = [];
    if(mode === 'edit'){
      const orig = bs.entry;
      if(w == null && bf == null && !Object.keys(m).length){ UI.toast('This entry is empty. Delete it instead.', {type:'err'}); return; }
      const clash = date !== orig.date ? entryOn(date) : null;
      if(clash){
        const ok = await UI.confirm({title:'Replace that day?', msg:'There’s already an entry on ' + D.full(date) + '. Saving replaces it.', ok:'Replace', danger:true, icon:'calendar'});
        if(!ok) return;
        S.body = S.body.filter(b => b !== clash);
      }
      orig.date = date;
      if(w != null) orig.w = w; else delete orig.w;
      if(bf != null) orig.bf = bf; else delete orig.bf;
      if(Object.keys(m).length) orig.m = m; else delete orig.m;
      sortBody();
      bs.sheet.close();
      Store.commit();
      UI.toast('Entry updated', {type:'ok'});
      goalCheck();
      return;
    }
    let e = entryOn(date);
    if(!e){ e = {date}; S.body.push(e); }
    if(mode === 'w'){ e.w = w; if(bf != null) e.bf = bf; }
    else e.m = Object.assign({}, (e.m && typeof e.m === 'object') ? e.m : {}, m);
    sortBody();
    bs.sheet.close();
    Store.commit();
    haptic(12);
    UI.toast(mode === 'w' ? 'Logged ' + wFmt(w) : 'Measurements saved', {type:'ok'});
    if(mode === 'w') goalCheck();
  }
  function logWeight(){ return openBodySheet('w'); }
  function logMeasurements(){ return openBodySheet('m'); }

  /* goal sheet */
  function goalSheet(){
    const g = bwGoal();
    const open = g && !g.doneAt ? g : null;
    const ws = weighIns();
    const cur = ws.length ? ws[ws.length - 1].w : null;
    const sh = UI.sheet({title: open ? 'Goal weight' : 'Set a goal weight', cls:'pg-sheet', body: `
      <p class="pg-f-p">${cur != null ? 'You’re at ' + esc(wFmt(cur)) + ' now. ' : ''}About 0.5 to 1% of your bodyweight a week is a steady pace.</p>
      ${UI.field('Target (' + U.u + ')', `<div class="input-suffix"><input class="input num" id="pg-g-t" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(open ? U.input(open.target) : '')}" placeholder="${esc(cur != null ? U.num(cur) : 'e.g. ' + (U.isLb() ? 155 : 70))}" data-enter="pg:goalSave" aria-label="Goal weight in ${esc(U.u)}"><span>${esc(U.u)}</span></div>`)}`,
      footer: (open ? `<button class="btn danger" data-act="pg:goalDel">${ic('trash')}Remove</button>` : '') + `<button class="btn primary" data-act="pg:goalSave">${ic('check')}Save goal</button>`});
    setTimeout(() => { const i = $('#pg-g-t', sh.el); if(i && !IS_IOS){ try{ i.focus(); }catch(e){} } }, 380);
    return sh;
  }

  /* ==================================================================
     MUSCLES (pushed page): the figure and every muscle, for this week, last week or the 4-week average
     ================================================================== */
  const MUSC_SEG = [{v:'week', l:'This week'}, {v:'last', l:'Last week'}, {v:'avg4', l:'4-week avg'}];
  function musclesView(){
    if(!Calc.sessions().length){
      return blk(0, `<div class="card pg-empty-card">${UI.empty({icon:'body', title:'Nothing logged yet', text:'After your first workout this page shows the hard sets per muscle, week by week.', cta:{label:'Go to Train', act:'nav:tab', data:{tab:'train'}, icon:'dumbbell'}})}</div>`);
    }
    const d = muscleData(st.musc);
    const max = Math.max(24, Math.ceil((maxIn(d.rows, x => x.v) || 0) / 4) * 4);
    const a = (MB_LO / max * 100).toFixed(2), b = (MB_HI / max * 100).toFixed(2);
    const rows = d.rows.map(x => {
      /* a week still running is a running total: no verdict on it */
      const k = d.r.full && !d.r.none ? verdictOf(x.v) : '';
      return `<button class="pg-mrow" data-act="pg:muscle"${attrs({m: x.k})}>
        <span class="pg-mrow-top"><span class="pg-mrow-n">${esc(Ex.muscleName(x.k))}</span>${k && k !== 'none' ? `<span class="pg-ms-tag ${k}">${esc(V_LABEL[k])}</span>` : ''}<b class="num${x.v > 0 ? '' : ' faint'}">${esc(setsN(x.v))}</b>${ic('chev-r', 16, 'pg-chev')}</span>
        <span class="pg-mrow-bar"><i style="width:${(clamp(x.v / max, 0, 1) * 100).toFixed(1)}%"></i></span>
      </button>`;
    }).join('');
    const counts = {low:0, ok:0, high:0, none:0};
    d.rows.forEach(x => { counts[verdictOf(x.v)]++; });
    const sum1 = d.r.none ? '' : !d.r.full ? 'A running total: muscles fill up as the week goes on.'
      : counts.ok + ' of ' + d.rows.length + ' muscles on target' + (counts.low ? ' · ' + counts.low + ' low' : '') + (counts.high ? ' · ' + counts.high + ' high' : '') + (counts.none ? ' · ' + counts.none + ' not trained' : '');
    return blk(0, `${UI.seg('pg:musc', MUSC_SEG, st.musc)}
        <div class="pg-mb-note">${esc(d.r.note)}</div>`)
      + blk(1, `<section class="card pg-mb">${figureHtml(d, 250)}${sum1 ? `<div class="pg-mb-sum">${esc(sum1)}</div>` : ''}</section>`, 'pg-gap')
      + blk(2, `<section class="list pg-mrows" style="--pg-a:${a}%;--pg-b:${b}%" aria-label="Hard sets per muscle">
          <div class="pg-mrow-scale" aria-hidden="true"><span style="left:${a}%">${MB_LO}</span><span style="left:${b}%">${MB_HI}</span></div>
          ${rows}</section>${extraLine(d)}`, 'pg-gap')
      + blk(3, `<section class="card pg-guide">
        <h3>How to read this</h3>
        <ul>
          <li><span class="pg-ms-tag ok">On target</span><span>${MB_LO} to ${MB_HI} hard sets per muscle a week. This range suits most people.</span></li>
          <li><span class="pg-ms-tag low">Low</span><span>Under ${MB_LO} in a full week. Fine for a muscle you only want to keep; add a set or an exercise where you want more.</span></li>
          <li><span class="pg-ms-tag high">High</span><span>Over ${MB_HI}. It can work if you recover well; if a joint complains, drop a set or two.</span></li>
        </ul>
        <p>A hard set is a working set; warm-ups are left out. The main muscle of an exercise counts 1, helping muscles 0.5. The shaded band on each bar is the ${MB_LO} to ${MB_HI} range.</p>
      </section>`, 'pg-gap');
  }

  /* ==================================================================
     EXERCISE DETAIL
     ================================================================== */
  function exMetrics(id, ser){
    const t = Ex.type(id);
    if(t === 'wr') return [{v:'e1rm', l:'Est. 1RM'}, {v:'maxW', l:'Heaviest'}, {v:'vol', l:'Volume'}, {v:'reps', l:'Best reps'}];
    if(t === 'bw'){ const m = [{v:'reps', l:'Reps'}]; if(ser.some(p => p.maxW > 0)) m.push({v:'maxW', l:'Added weight'}); return m; }
    if(t === 't') return [{v:'t', l:'Time'}];
    const m = [];
    if(ser.some(p => p.d > 0)) m.push({v:'d', l:'Distance'});
    if(ser.some(p => p.t > 0)) m.push({v:'t', l:'Time'});
    return m.length ? m : [{v:'d', l:'Distance'}];
  }
  function exHero(id, e, r){
    const t = e.t || 'wr';
    const tags = [UI.tag(Ex.muscleName(e.m), 'accent')].concat((e.m2 || []).map(m => UI.tag(Ex.muscleName(m)))).join('');
    const h = headline(r);
    const cells = [];
    if(h) cells.push({l: h.l, v: h.v});
    else cells.push({l:'Best', v:'—'});
    if(t === 'wr'){ cells.push({l:'Heaviest', v: r.weight && r.weight.v > 0 ? wFmt(r.weight.v) : '—'}); }
    else if(t === 'bw'){ cells.push(r.weight && r.weight.v > 0 ? {l:'Heaviest', v: '+' + wFmt(r.weight.v)} : {l:'Total reps', v: F.int(r.reps)}); }
    else if(t === 'cd'){ const lt = longestTime(r); cells.push({l:'Longest', v: lt ? F.clock(lt.v) : '—'}); }
    else cells.push({l:'Total time', v: F.clock(sum(Calc.exHistory(id), ({e: en}) => sum(en.sets, x => Calc.isWork(x) ? (x.t || 0) : 0)))});
    cells.push({l:'Sessions', v: F.int(r.sessions)});
    const eqIcon = e.eq === 'cardio' ? 'pulse' : e.eq === 'bodyweight' ? 'body' : e.eq === 'kettlebell' ? 'kettlebell' : 'dumbbell';
    return `<section class="pg-exh">
      <h1 class="pg-exh-name">${esc(e.name)}</h1>
      <div class="pg-exh-tags">${tags}</div>
      <div class="pg-exh-meta"><span>${ic(eqIcon, 14)}${esc(Ex.equipName(e.eq))}</span>${(t === 'bw' && e.eq === 'bodyweight') ? '' : `<span>${ic(TYPE_ICON[t] || 'dumbbell', 14)}${esc(TYPE_LABEL[t] || 'Exercise')}</span>`}${isPinned(id) ? `<span class="pg-pinned">${ic('pin', 13)}Pinned</span>` : ''}${e.custom ? '<span>' + ic('edit', 13) + 'Custom</span>' : ''}</div>
      ${r.sessions ? `<div class="pg-exh-stats">${cells.map(c => `<div><div class="pg-exh-v num">${esc(c.v)}</div><div class="pg-exh-l">${esc(c.l)}</div></div>`).join('')}</div>` : ''}
    </section>`;
  }
  function exProgress(id){
    const ser = Calc.series(id);
    if(!ser.length) return noHistory(id);
    const t = Ex.type(id);
    const ms = exMetrics(id, ser);
    if(!ms.some(m => m.v === exv.metric)) exv.metric = ms[0].v;
    const metric = exv.metric;
    const days = RANGE_DAYS[exv.range] || 0;
    const cut = days ? D.add(today(), -days) : '';
    const inR = ser.filter(p => !cut || p.date >= cut).filter(p => isNum(p[metric]) && (p[metric] > 0 || metric === 'maxW'));
    let chart;
    if(!inR.length){
      chart = `<div class="chart-empty pg-ch-empty"><span>No sessions in this range</span><button class="btn tinted sm" data-act="pg:exRange" data-v="all">Show all time</button></div>`;
    } else {
      const span = D.diff(inR[inR.length - 1].date, inR[0].date);
      const xFmt = span > 300 ? (x) => D.fmt(D.fromTs(x), {month:'short', year:'numeric'}) : (x) => dShort(D.fromTs(x));
      const pts = inR.map(p => ({x: p.x, y: dispMetric(metric, p[metric]), tip: dShort(p.date) + ' · ' + fmtMetric(metric, p[metric], t)}));
      chart = Chart.line(pts, {h:180, w:320, xFmt, yFmt: yFmtFor(metric), zero: metric === 'vol'});
    }
    let summary = '';
    if(inR.length){
      const first = inR[0], lastP = inR[inR.length - 1];
      let best = inR[0]; inR.forEach(p => { if(p[metric] > best[metric]) best = p; });
      const d = lastP[metric] - first[metric];
      const p = pctChange(lastP[metric], first[metric]);
      const flat = Math.abs(d) < 1e-6;
      const dTxt = inR.length < 2 ? '—' : (flat ? 'No change' : (d > 0 ? UP : DOWN) + ' ' + fmtMetric(metric, Math.abs(d), 'wr'));
      /* one date style for all three tiles (the same session never reads two ways) */
      summary = `<div class="pg-exs">
        <div><div class="pg-exs-l">First</div><div class="pg-exs-v num">${esc(fmtMetric(metric, first[metric], t))}</div><div class="pg-exs-s">${esc(dRel(first.date))}</div></div>
        <div><div class="pg-exs-l">Latest</div><div class="pg-exs-v num">${esc(fmtMetric(metric, lastP[metric], t))}</div><div class="pg-exs-s">${esc(dRel(lastP.date))}</div></div>
        <div><div class="pg-exs-l">Best</div><div class="pg-exs-v num pg-sun">${esc(fmtMetric(metric, best[metric], t))}</div><div class="pg-exs-s">${esc(dRel(best.date))}</div></div>
      </div>
      <div class="pg-exs-change"><span>Change ${esc(exv.range === 'all' ? 'all time' : 'in range')}</span><span class="num"><b class="pg-d ${inR.length < 2 || flat ? 'flat' : d > 0 ? 'up' : 'down'}">${esc(dTxt)}</b>${inR.length > 1 && p != null && !flat ? ` <span class="faint">(${d > 0 ? '+' : '−'}${esc(F.n(Math.abs(p) * 100, 0))}%)</span>` : ''}</span></div>
      ${inR.length === 1 ? '<div class="pg-ch-note"><span>Log this exercise again to see a trend line.</span></div>' : ''}`;
    }
    const metricSeg = ms.length > 1 ? `<div class="pg-ex-metric">${UI.seg('pg:exMetric', ms, metric)}</div>` : '';
    return `${plateauNote(id)}<section class="card pg-ex-prog">
      ${metricSeg}
      <div class="pg-ex-ch">${chart}</div>
      <div class="pg-ex-range">${UI.seg('pg:exRange', [{v:'3m', l:'3M'}, {v:'1y', l:'1Y'}, {v:'all', l:'All'}], exv.range)}</div>
      ${summary}
      ${metric === 'e1rm' ? '<div class="pg-ch-note"><span>Estimated 1-rep max from your best set each session (Epley formula).</span></div>' : ''}
    </section>`;
  }
  /* a lift that Insights flags: what is going on, one thing to try, the set to aim for next time */
  function plateauNote(id){
    const p = plateauOf(id);
    if(!p) return '';
    const t = Ex.type(id);
    let next = '';
    if(p.target && isNum(p.target.r) && p.target.r > 0) next = p.target.w > 0 ? F.set({w: p.target.w, r: p.target.r}, t) : plural(p.target.r, 'rep');
    /* the tip often names the set already: do not say it twice */
    if(next && String(p.tip || '').includes(next)) next = '';
    return `<section class="card pg-plat" aria-label="No new best lately">
      <span class="pg-tile">${ic('trend-flat')}</span>
      <div class="grow"><b>${esc(p.msg || 'No new best lately')}</b>${p.tip ? `<p>${esc(p.tip)}</p>` : ''}${next ? `<div class="pg-plat-next"><span class="pg-lbl">Next time</span><b class="num">${esc(next)}</b></div>` : ''}</div>
    </section>`;
  }
  function recTile(label, rec, valueTxt, sub, cls){
    if(!rec) return '';
    return `<button class="pg-rt${cls ? ' ' + cls : ''}" data-act="nav:go"${sessLink(rec.sid)}>
      <span class="pg-rt-l">${esc(label)}</span>
      <span class="pg-rt-v num">${esc(valueTxt)}</span>
      <span class="pg-rt-s">${esc([sub, dRel(rec.date)].filter(Boolean).join(' · '))}</span>
    </button>`;
  }
  function exRecords(id){
    const r = recordsOf(id);
    if(!r.sessions) return noHistory(id);
    const t = r.type;
    let tiles = '';
    if(t === 'wr'){
      tiles += recTile('Est. 1RM', r.e1rm, r.e1rm ? wFmt(r.e1rm.v) : '', r.e1rm ? F.set(r.e1rm.set, t) : '', 'hero');
      tiles += recTile('Heaviest weight', r.weight, r.weight ? wFmt(r.weight.v) : '', r.weight ? F.set(r.weight.set, t) : '');
      tiles += recTile('Best set volume', r.setVol, r.setVol ? F.vol(r.setVol.v) : '', r.setVol ? F.set(r.setVol.set, t) : '');
      tiles += recTile('Most reps', r.reps1, r.reps1 ? plural(r.reps1.v, 'rep') : '', r.reps1 ? F.set(r.reps1.set, t) : '');
      let bs = null;
      Calc.series(id).forEach(p => { if(p.vol > 0 && (!bs || p.vol > bs.vol)) bs = p; });
      if(bs) tiles += recTile('Best session', {sid: bs.sid, date: bs.date}, F.vol(bs.vol), plural(bs.sets, 'set'));
    } else if(t === 'bw'){
      tiles += recTile('Most reps', r.reps1, r.reps1 ? plural(r.reps1.v, 'rep') : '', r.reps1 ? F.set(r.reps1.set, t) : '', 'hero');
      if(r.weight && r.weight.v > 0) tiles += recTile('Heaviest added', r.weight, '+' + wFmt(r.weight.v), F.set(r.weight.set, t));
      if(r.e1rm && r.weight && r.weight.v > 0) tiles += recTile('Best set volume', r.setVol, r.setVol ? F.vol(r.setVol.v) : '', r.setVol ? F.set(r.setVol.set, t) : '');
    } else if(t === 't'){
      tiles += recTile('Longest hold', r.time, r.time ? F.clock(r.time.v) : '', '', 'hero');
    } else {
      if(r.distance && r.distance.v > 0) tiles += recTile('Farthest', r.distance, distFmt(r.distance.v), r.distance.set && r.distance.set.t ? 'in ' + F.clock(r.distance.set.t) : '', 'hero');
      const lt = longestTime(r);
      if(lt) tiles += recTile('Longest', lt, F.clock(lt.v), lt.set && lt.set.d ? distFmt(lt.set.d) : '');
      /* best pace over sets with both distance and time (at least 0.5 km to skip sprints/typos) */
      let pace = null;
      for(const {s: ss, e: en} of Calc.exHistory(id)){ for(const x of en.sets){ if(!Calc.isWork(x) || !(x.d >= 0.5) || !(x.t > 0)) continue; const p = x.t / U.distDisp(x.d); if(!pace || p < pace.v) pace = {v: p, sid: ss.id, date: ss.date, set: x}; } }
      if(pace) tiles += recTile('Best pace', pace, F.clock(pace.v) + ' /' + U.distLabel(), distFmt(pace.set.d) + ' in ' + F.clock(pace.set.t));
    }
    let table = '';
    if(t === 'wr' && r.e1rm){
      const rows = [];
      for(let n = 1; n <= 12; n++){
        const a = r.repMax[n];
        const est = Calc.weightFor(r.e1rm.v, n);
        rows.push(`<${a ? 'button' : 'div'} class="pg-rm-row${a ? ' has' : ''}"${a ? ` data-act="nav:go"${sessLink(a.sid)}` : ''}>
          <span class="pg-rm-n num">${n}</span>
          <span class="pg-rm-a num">${a ? esc(wFmt(a.v)) : '<span class="faint">—</span>'}</span>
          <span class="pg-rm-d">${a ? esc(dRel(a.date)) : ''}</span>
          <span class="pg-rm-e num">${esc(F.n(U.toDisp(est), 1))}</span>
        </${a ? 'button' : 'div'}>`);
      }
      table = `${UI.sectionHd('Rep maxes')}
        <section class="card flush pg-rm">
          <div class="pg-rm-row pg-rm-hd"><span>Reps</span><span>Best</span><span>Date</span><span>Est.</span></div>
          ${rows.join('')}
        </section>
        <p class="pg-fine">Best = heaviest weight you’ve lifted for that many reps. Est. = what your Est. 1RM of ${esc(wFmt(r.e1rm.v))} predicts for that many reps, in ${esc(U.u)}.</p>`;
    }
    const life = `${UI.sectionHd('Lifetime')}
      <div class="stat-grid pg-life">
        ${UI.stat({label:'Sessions', value: F.int(r.sessions)})}
        ${UI.stat({label:'Working sets', value: F.int(r.sets)})}
        ${t === 'wr' || t === 'bw' ? UI.stat({label:'Total reps', value: F.int(r.reps)}) : ''}
        ${t === 'wr' || (t === 'bw' && r.vol > 0) ? UI.stat({label:'Volume', valueHtml: (() => { const v = volParts(r.vol); return esc(v.n) + '<small>' + esc(v.u) + '</small>'; })()}) : ''}
        ${UI.stat({label:'First trained', value: r.first ? dShort(r.first) : '—', sub: r.first ? r.first.slice(0, 4) : ''})}
        ${UI.stat({label:'Last trained', value: r.last ? dShort(r.last) : '—', sub: r.last ? (D.diff(today(), r.last) > 1 ? plural(D.diff(today(), r.last), 'day') + ' ago' : dRel(r.last)) : ''})}
      </div>`;
    return `<div class="pg-rt-grid">${tiles}</div>${table ? `<div class="pg-sec">${table}</div>` : ''}<div class="pg-sec">${life}</div>`;
  }
  function exHistory(id){
    const h = Calc.exHistory(id);
    if(!h.length) return noHistory(id);
    const t = Ex.type(id);
    const prBy = {};
    (Calc.prMap().byEx[id] || []).forEach(rec => { (prBy[rec.sid] = prBy[rec.sid] || []).push(rec.kind); });
    const list = h.slice().reverse();
    const n = Math.min(list.length, exv.histN);
    const rows = list.slice(0, n).map(({s, e}) => {
      const work = e.sets.filter(x => Calc.isWork(x));
      const warm = e.sets.length - work.length;
      const kinds = prBy[s.id] || [];
      /* one exercise in one session = one PR (Calc.prCount rule), however many record kinds it set */
      const badges = kinds.length ? `<span class="pg-sunchip" title="${esc(kinds.map(k => PR_LABEL[k] || k).join(' · '))}">${ic('star', 13)}Record</span>` : '';
      const best = Calc.best(work, t);
      return `<button class="pg-h" data-act="nav:go"${sessLink(s.id)}>
        <span class="pg-h-top"><span class="pg-h-date">${esc(dFull(s.date))}</span>${badges}</span>
        <span class="pg-h-name">${esc(s.name || 'Workout')}${best && t === 'wr' && Calc.e1rm(best.w, best.r) ? ' · Est. 1RM ' + esc(wFmt(Calc.e1rm(best.w, best.r))) : ''}</span>
        <span class="pg-h-sets num">${esc(F.setsShort(work, t) || '—')}${warm ? `<span class="faint"> · +${warm} warm-up</span>` : ''}</span>
        ${e.note ? `<span class="pg-h-note">${ic('note', 13)}${esc(e.note)}</span>` : ''}
      </button>`;
    }).join('');
    const more = list.length > n ? `<button class="btn ghost block pg-more" data-act="pg:exMoreHist">${ic('chev-d')}Show ${Math.min(30, list.length - n)} more</button>` : '';
    return `<div class="pg-h-count">${esc(plural(list.length, 'session'))}</div><div class="list pg-h-list">${rows}</div>${more}`;
  }
  function splitTip(tip){
    const i = String(tip).indexOf('→');
    if(i < 0) return {bad: String(tip), fix:''};
    return {bad: tip.slice(0, i).trim(), fix: tip.slice(i + 1).trim()};
  }
  function exHowTo(id){
    const e = Ex.get(id);
    const pr = Ex.prefs(id);
    const steps = Array.isArray(e.steps) ? e.steps.filter(Boolean) : [];
    const tips = Array.isArray(e.tips) ? e.tips.filter(Boolean) : [];
    const q = encodeURIComponent(e.name + ' exercise proper form');
    let html = '';
    if(e.cue) html += `<section class="card pg-cue"><div class="pg-cue-ic">${ic('bolt', 18)}</div><p>${esc(e.cue)}</p></section>`;
    if(steps.length) html += `<div class="pg-sec">${UI.sectionHd('Step by step')}<ol class="card pg-steps">${steps.map((s, i) => `<li><span class="pg-step-n num">${i + 1}</span><span>${esc(s)}</span></li>`).join('')}</ol></div>`;
    if(tips.length) html += `<div class="pg-sec">${UI.sectionHd('Common mistakes')}<div class="card pg-tips">${tips.map(tp => { const x = splitTip(tp); return `<div class="pg-tip"><div class="pg-tip-bad">${ic('x', 14)}<span>${esc(x.bad)}</span></div>${x.fix ? `<div class="pg-tip-fix">${ic('check', 14)}<span>${esc(x.fix.charAt(0).toUpperCase() + x.fix.slice(1))}</span></div>` : ''}</div>`; }).join('')}</div></div>`;
    const m2 = (e.m2 || []);
    html += `<div class="pg-sec">${UI.sectionHd('Muscles & equipment')}<div class="card pg-mus">
      <div class="pg-mus-row"><span class="pg-mus-l">Primary</span><span class="wrap">${UI.tag(Ex.muscleName(e.m), 'accent')}</span></div>
      ${m2.length ? `<div class="pg-mus-row"><span class="pg-mus-l">Secondary</span><span class="wrap">${m2.map(m => UI.tag(Ex.muscleName(m))).join('')}</span></div>` : ''}
      <div class="pg-mus-row"><span class="pg-mus-l">Equipment</span><span>${esc(Ex.equipName(e.eq))}</span></div>
      ${Ex.loadHint(id) ? `<div class="pg-mus-row"><span class="pg-mus-l">Weight</span><span class="muted">${esc(Ex.loadHint(id))}</span></div>` : ''}
    </div></div>`;
    html += `<div class="pg-sec">${UI.sectionHd('Your note', pr.note ? 'Edit' : 'Add', 'pg:exNote')}${pr.note
      ? `<button class="card tap pg-note" data-act="pg:exNote">${ic('note', 18)}<span>${esc(pr.note)}</span></button>`
      : `<button class="card tap pg-note empty" data-act="pg:exNote">${ic('note', 18)}<span>Seat height, grip width, cues that work for you…</span></button>`}</div>`;
    if(!e.cue && !steps.length && !tips.length && e.custom){
      html = `<section class="card pg-cue pg-cue-custom"><div class="pg-cue-ic">${ic('edit', 18)}</div><p>This is your own exercise. Add a form cue by editing it, or keep notes below.</p><button class="btn tinted sm mt-3" data-act="pg:exEdit">${ic('edit')}Edit exercise</button></section>` + html;
    }
    html += `<a class="btn outline block pg-yt" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">${ic('play')}Watch a video${ic('external', 15, 'pg-ext')}</a><p class="pg-fine center">Opens a YouTube search in a new tab</p>`;
    return html;
  }
  function noHistory(id){
    const t = Ex.type(id);
    return `<div class="card pg-empty-card">${UI.empty({icon: TYPE_ICON[t] || 'dumbbell', title:'No history yet', text:'Log this exercise in a workout and your progress, records and history show up here.', cta:{label:'How to do it', act:'pg:exTab', data:{v:'howto'}, icon:'book', cls:'tinted'}})}</div>`;
  }
  const EX_TABS = [{v:'progress', l:'Progress'}, {v:'records', l:'Records'}, {v:'history', l:'History'}, {v:'howto', l:'How to'}];
  function exBody(id){
    if(exv.tab === 'records') return exRecords(id);
    if(exv.tab === 'history') return exHistory(id);
    if(exv.tab === 'howto') return exHowTo(id);
    return exProgress(id);
  }
  function renderExercise(p){
    const id = p && p.id;
    const e = id ? Ex.get(id) : null;
    const hasHist = id ? Calc.exHistory(id).length > 0 : false;
    if(!id || (e.missing && !hasHist)){
      return UI.hdr({title:'Exercise', back:true}) + UI.empty({icon:'warn', title:'Exercise not found', text:'It may have been deleted or merged into another exercise.', cta:{label:'Back', act:'nav:back', cls:'tinted'}});
    }
    if(exv.id !== id){ exv.id = id; exv.tab = hasHist ? 'progress' : 'howto'; exv.metric = null; exv.histN = 30; }
    if(p.tab && EX_TABS.some(x => x.v === p.tab) && animOn) exv.tab = p.tab;
    const r = recordsOf(id);
    return UI.hdr({title: e.name, back:true, actions: `<button class="icon-btn" data-act="pg:exMore" aria-label="More options">${ic('more')}</button>`})
      + blk(0, exHero(id, e, r))
      + blk(1, `<div class="pg-ex-tabs">${UI.seg('pg:exTab', EX_TABS, exv.tab)}</div><div id="pg-ex-body">${exBody(id)}</div>`);
  }

  /* ==================================================================
     ROUTE RENDERERS
     ================================================================== */
  function beginRender(){
    const cur = Router.cur();
    animOn = cur !== lastEntry;
    lastEntry = cur;
    lastRev = Store.rev;
  }
  const SEGS = [{v:'overview', l:'Overview'}, {v:'records', l:'Lifts'}, {v:'body', l:'Body'}];
  /* tab-root eyebrow: "Week 14 of training" (weeks since the user started) */
  function eyebrow(){
    if(!Calc.sessions().length) return 'Training, lifts and body';
    const n = weeksSinceStart() + 1;
    return n <= 1 ? 'Your first week of training' : 'Week ' + n + ' of training';
  }
  function segBody(){ return st.seg === 'records' ? recordsView(false) : st.seg === 'body' ? bodyView() : overview(); }
  function renderProgress(p){
    beginRender();
    if(p && SEGS.some(x => x.v === p.seg)) st.seg = p.seg;
    return `<div class="pg-root">${UI.largeTitle('Progress', eyebrow())}
      <div class="pg-segbar">${UI.hub('progress', st.seg, 'pg:seg')}</div>
      <div id="pg-body" data-seg="${esc(st.seg)}">${segBody()}</div></div>`;
  }
  function renderRecords(){
    beginRender();
    return `<div class="pg-root">${UI.hdr({title:'Records', back:true})}<div class="pg-sub-pad">${recordsView(true)}</div></div>`;
  }
  function renderBody(){
    beginRender();
    const has = bodyEntries().length > 0;
    return `<div class="pg-root">${UI.hdr({title:'Body', back:true, actions: has ? `<button class="icon-btn accent" data-act="pg:logW" aria-label="Log weight">${ic('plus')}</button>` : ''})}<div class="pg-sub-pad">${bodyView()}</div></div>`;
  }
  function renderMuscles(){
    beginRender();
    return `<div class="pg-root">${UI.hdr({title:'Muscles', back:true})}<div class="pg-sub-pad">${musclesView()}</div></div>`;
  }
  function renderEx(p){ beginRender(); return `<div class="pg-root pg-exp">${renderExercise(p)}</div>`; }

  function mountCommon(root){
    $$('.pg-heat .hm-scroll', root).forEach(el => { el.scrollLeft = el.scrollWidth; heatH = el.offsetHeight || heatH; });
  }
  function mountEx(root){
    mountCommon(root);
    const hdr = $('.hdr', root);
    const name = $('.pg-exh-name', root);
    if(!hdr || !name) return;
    hdr.classList.add('pg-ttl');
    scrollFn = () => { hdr.classList.toggle('pg-ttl-on', name.getBoundingClientRect().bottom < hdr.getBoundingClientRect().bottom); };
    window.addEventListener('scroll', scrollFn, {passive:true});
    scrollFn();
  }
  function unmountEx(){ if(scrollFn){ window.removeEventListener('scroll', scrollFn); scrollFn = null; } }

  let stuckFn = null;
  function mountProgress(root){
    mountCommon(root);
    const bar = $('.pg-segbar', root);
    if(!bar) return;
    stuckFn = () => { const top = parseFloat(getComputedStyle(bar).top) || 0; bar.classList.toggle('pg-stuck', bar.getBoundingClientRect().top <= top + 0.5 && window.scrollY > 4); };
    window.addEventListener('scroll', stuckFn, {passive:true});
    stuckFn();
  }
  function unmountProgress(){ if(stuckFn){ window.removeEventListener('scroll', stuckFn); stuckFn = null; } }
  Router.register('progress', {tab:'progress', render: renderProgress, mount: mountProgress, unmount: unmountProgress});
  Router.register('records', {get tab(){ return inheritTab(); }, get full(){ return inheritFull(); }, render: renderRecords});
  Router.register('body', {get tab(){ return inheritTab(); }, get full(){ return inheritFull(); }, render: renderBody});
  Router.register('muscles', {get tab(){ return inheritTab(); }, get full(){ return inheritFull(); }, render: renderMuscles});
  Router.register('exercise', {get tab(){ return inheritTab(); }, get full(){ return inheritFull(); }, render: renderEx, mount: mountEx, unmount: unmountEx});

  /* keep our screens fresh when data changes elsewhere (sheets, other flows) */
  function scheduleRefresh(){
    if(refreshTimer) return;
    const tick = () => {
      refreshTimer = null;
      const c = Router.cur();
      if(!c || !MINE.has(c.name) || lastRev === Store.rev) return;
      if(Router.overlays().length || typing()){ refreshTimer = setTimeout(tick, 400); return; }
      Router.refresh();
    };
    refreshTimer = setTimeout(tick, 30);
  }
  Store.on(() => { const c = Router.cur(); if(c && MINE.has(c.name)) scheduleRefresh(); });

  /* patch helpers (no full re-render) */
  function patch(id, html){ const el = document.getElementById(id); if(el) el.innerHTML = html; return el; }
  function patchSeg(btn){ const seg = btn && btn.closest('.seg'); if(seg) $$('button', seg).forEach(b => b.classList.toggle('on', b === btn)); }

  /* ==================================================================
     ACTIONS
     ================================================================== */
  Act.on({
    'pg:seg': (el) => {
      const v = el.dataset.v;
      if(!SEGS.some(x => x.v === v)) return;
      if(Router.cur().name !== 'progress'){ st.seg = v; Router.go('progress', {seg: v}); return; }
      if(v === st.seg && !el.closest('.pg-bw-teaser')) return;
      st.seg = v;
      const cur = Router.cur(); if(cur && cur.params) cur.params.seg = v;
      haptic(6);
      $$('.pg-segbar .seg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
      animOn = true;
      const body = patch('pg-body', segBody());
      animOn = false;
      if(body){ body.dataset.seg = v; mountCommon(body); }
      lastRev = Store.rev;   /* the whole data area was rebuilt from current state */
      const bar = $('.pg-segbar');
      if(bar && window.scrollY > 0) window.scrollTo(0, 0);
    },
    'pg:mb': (el) => { st.mb = el.dataset.v === 'avg4' ? 'avg4' : 'week'; haptic(6); patch('pg-mb-in', muscleCardInner()); },
    'pg:wk': (el) => { st.wk = el.dataset.v === 'vol' ? 'vol' : 'count'; haptic(6); patch('pg-wk-in', weeksCardInner()); },
    'pg:muscle': (el) => { const m = el.dataset.m; if(m){ haptic(6); muscleSheet(m); } },
    'pg:mEx': (el) => { if(el.dataset.id) ExUI.open(el.dataset.id); },
    'pg:recap': (el) => { HistoryUI.recap(el.dataset.key || today()); },
    'pg:musc': (el) => { st.musc = MUSC_SEG.some(x => x.v === el.dataset.v) ? el.dataset.v : 'week'; haptic(6); Router.refresh(); },
    'pg:day': (el) => { if(el.dataset.date) HistoryUI.day(el.dataset.date); },
    'pg:pins': () => pinSheet(),
    'pg:pinRm': (el) => {
      const id = el.dataset.id;
      const before = pins().slice();
      S.pinned = before.filter(x => x !== id);
      Store.commit();
      const sh = pinOv; if(sh && !sh.closed) sh.set(pinBody());
      UI.toast('Unpinned ' + Ex.name(id), {action:{label:'Undo', fn: () => { S.pinned = before; Store.commit(); const s2 = pinOv; if(s2 && !s2.closed) s2.set(pinBody()); }}});
    },
    'pg:pinUp': (el) => {
      const id = el.dataset.id;
      const p = pins().slice(); const i = p.indexOf(id);
      if(i > 0){ p.splice(i, 1); p.splice(i - 1, 0, id); S.pinned = p; Store.commit(); if(pinOv && !pinOv.closed) pinOv.set(pinBody()); }
    },
    'pg:pinAdd': async () => {
      const cur = pins();
      if(cur.length >= MAX_PINS){ UI.toast('You can pin up to ' + MAX_PINS + ' lifts', {type:'err'}); return; }
      if(pinOv && !pinOv.closed) pinOv.close();
      const ids = await ExUI.pick({title:'Pin lifts', multi:true, exclude: cur});
      if(!ids || !ids.length) return;
      const next = cur.concat(ids.filter(x => !cur.includes(x)));
      const added = next.length - cur.length;
      S.pinned = next.slice(0, MAX_PINS);
      Store.commit();
      UI.toast(next.length > MAX_PINS ? 'Pinned the first ' + (MAX_PINS - cur.length) + ' (' + MAX_PINS + ' at most)' : 'Pinned ' + plural(added, 'lift'), {type:'ok'});
    },
    'pg:pinReset': () => {
      const before = (S.pinned || []).slice();
      S.pinned = [];
      Store.commit();
      if(pinOv && !pinOv.closed) pinOv.set(pinBody());
      UI.toast('Showing your most-used lifts', {action:{label:'Undo', fn: () => { S.pinned = before; Store.commit(); if(pinOv && !pinOv.closed) pinOv.set(pinBody()); }}});
    },

    /* records */
    'pg:recQ': (el) => { st.recQ = el.value; patch('pg-rec-list', recListHtml()); },
    'pg:recSort': (el) => { st.recSort = el.dataset.v === 'az' ? 'az' : 'recent'; patchSeg(el); patch('pg-rec-list', recListHtml()); },
    'pg:feedAll': () => { st.feedAll = !st.feedAll; const el = document.getElementById('pg-feed'); if(el) el.innerHTML = prFeedHtml(el.dataset.first === '1'); else Router.refresh(); },

    /* body */
    'pg:logW': () => logWeight(),
    'pg:logM': () => logMeasurements(),
    'pg:bodyRange': (el) => {
      st.bodyRange = RANGE_DAYS[el.dataset.v] != null ? el.dataset.v : '3m';
      patchSeg(el);
      const ws = weighIns();
      patch('pg-bw-ch', bwChart(ws, goalInfo(ws)));
    },
    'pg:bodyAll': () => { st.bodyAll = !st.bodyAll; Router.refresh(); },
    'pg:bodyEdit': (el) => { const e = entryOn(el.dataset.date); if(e) openBodySheet('edit', e); },
    'pg:bodySave': () => bodySave(),
    'pg:bodyDel': () => {
      if(!bs || !bs.entry) return;
      const e = bs.entry;
      S.body = (S.body || []).filter(b => b !== e);
      bs.sheet.close();
      Store.commit();
      UI.toast('Entry deleted', {action:{label:'Undo', fn: () => { if(!S.body.includes(e) && !entryOn(e.date)){ S.body.push(e); sortBody(); Store.commit(); } }}});
    },
    'pg:wStep': (el) => {
      const inp = bs && $('#pg-f-w', bs.sheet.el); if(!inp) return;
      const step = U.isLb() ? 0.2 : 0.1;
      const cur = parseNum(inp.value);
      const lastW = U.toDisp((weighIns().slice(-1)[0] || {}).w);
      haptic(4);
      /* empty field and no earlier weigh-in: start from a typical weight instead of 0 */
      if(cur == null && !isNum(lastW)){ inp.value = String(typicalW()); return; }
      const base = cur == null ? lastW : cur;
      const v = Math.max(0, round2(base + step * (+el.dataset.d || 0)));
      inp.value = String(+v.toFixed(1));
    },
    'pg:fDate': (el) => {
      if(!bs) return;
      const key = el.value;
      const h = $('#pg-f-hint', bs.sheet.el);
      if(h) h.textContent = validKey(key) ? dateHint(key) : '';
      if(bs.mode === 'w' && validKey(key)){
        const e = entryOn(key);
        const wi = $('#pg-f-w', bs.sheet.el), bi = $('#pg-f-bf', bs.sheet.el);
        if(e && isNum(e.w) && wi) wi.value = U.input(e.w);
        if(bi) bi.value = e && isNum(e.bf) ? String(round2(e.bf)) : '';
      }
    },
    'pg:goal': () => goalSheet(),
    'pg:goalSave': (el) => {
      const sh = UI._ovFor(el);
      const inp = sh && $('#pg-g-t', sh.el);
      const kg = inp ? U.toKg(inp.value) : null;
      if(kg == null || kg < 20 || kg > 400){ UI.toast('Enter a goal between ' + U.fmt(20, 0) + ' and ' + U.fmt(400, 0), {type:'err'}); if(inp) inp.focus(); return; }
      if(!Array.isArray(S.goals)) S.goals = [];
      const g = bwGoal();
      if(g && !g.doneAt){ g.target = kg; g.created = Date.now(); }
      else S.goals.push({id: uid('g_'), type:'bw', target: kg, created: Date.now()});
      if(sh) sh.close();
      Store.commit();
      UI.toast('Goal set: ' + U.fmt(kg), {type:'ok'});
    },
    'pg:goalDel': (el) => {
      const sh = UI._ovFor(el);
      const g = bwGoal(); if(!g) return;
      const before = S.goals.slice();
      S.goals = S.goals.filter(x => x !== g);
      if(sh) sh.close();
      Store.commit();
      UI.toast('Goal removed', {action:{label:'Undo', fn: () => { S.goals = before; Store.commit(); }}});
    },

    /* exercise page */
    'pg:exTab': (el) => {
      const v = el.dataset.v;
      if(!EX_TABS.some(x => x.v === v)) return;
      exv.tab = v;
      $$('.pg-ex-tabs .seg button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
      patch('pg-ex-body', exBody(exv.id));
      const tabs = $('.pg-ex-tabs'), hdr = $('#view .hdr');
      if(tabs && hdr){ const top = tabs.getBoundingClientRect().top - hdr.getBoundingClientRect().height - 8; if(top < 0) window.scrollTo(0, window.scrollY + top); }
    },
    'pg:exMetric': (el) => { exv.metric = el.dataset.v; patch('pg-ex-body', exBody(exv.id)); },
    'pg:exRange': (el) => { exv.range = RANGE_DAYS[el.dataset.v] != null ? el.dataset.v : '1y'; patch('pg-ex-body', exBody(exv.id)); },
    'pg:exMoreHist': () => { exv.histN += 30; patch('pg-ex-body', exBody(exv.id)); },
    'pg:exNote': async () => {
      const id = exv.id; if(!id) return;
      const cur = Ex.prefs(id).note || '';
      const v = await UI.prompt({title: cur ? 'Edit note' : 'Add a note', msg:'Shown on this exercise during workouts.', value: cur, placeholder:'Seat 4, narrow grip, pause at the bottom…', maxlength: 200, ok:'Save'});
      if(v == null) return;
      const note = String(v).trim().slice(0, 200);
      if(note === cur) return;
      Ex.setPref(id, {note});
      UI.toast(note ? 'Note saved' : 'Note removed', {type:'ok'});
    },
    'pg:exEdit': async () => { const id = exv.id; if(!id) return; await ExUI.editCustom(id); if(Router.cur().name === 'exercise') Router.refresh(); },
    'pg:exMore': () => exMore(),
  });

  /* ---- pins sheet ---- */
  let pinOv = null;
  function pinBody(){
    const p = pins();
    const custom = (S.pinned || []).filter(id => typeof id === 'string').length > 0;
    const rows = p.map((id, i) => `<div class="pg-pin-row">
        <span class="pg-pin-n num">${i + 1}</span>
        <span class="grow ellipsis pg-pin-name">${esc(Ex.name(id))}</span>
        ${i > 0 ? `<button class="icon-btn sm" data-act="pg:pinUp"${attrs({id})} aria-label="Move up">${ic('arrow-up')}</button>` : '<span class="pg-pin-sp"></span>'}
        <button class="icon-btn sm" data-act="pg:pinRm"${attrs({id})} aria-label="Unpin">${ic('x')}</button>
      </div>`).join('');
    return `<p class="pg-f-p">${custom ? 'These lifts show on your Progress overview.' : 'Showing your most-used lifts. Pin the ones you care about most.'}</p>
      ${p.length ? `<div class="card flush pg-pin-list">${rows}</div>` : `<div class="chart-empty">No lifts pinned</div>`}
      <button class="btn tinted block mt-4" data-act="pg:pinAdd"${p.length >= MAX_PINS ? ' disabled' : ''}>${ic('plus')}Add lifts</button>
      ${custom ? `<button class="btn ghost block mt-2" data-act="pg:pinReset">${ic('refresh')}Use my most-used lifts</button>` : ''}`;
  }
  function pinSheet(){
    pinOv = UI.sheet({title:'Key lifts', body: pinBody(), cls:'pg-sheet', onClose: () => { pinOv = null; }});
  }

  /* ---- exercise "more" menu ---- */
  async function exMore(){
    const id = exv.id; if(!id) return;
    const e = Ex.get(id), t = e.t || 'wr';
    const pinned = isPinned(id);
    const pr = Ex.prefs(id);
    const hist = Calc.exHistory(id);
    const incKg = Ex.inc(id);
    const opts = [
      {value:'pin', label: pinned ? 'Unpin from Progress' : 'Pin to Progress', sub: pinned ? 'Remove it from Key lifts' : 'Track it under Key lifts', icon:'pin'},
      {value:'rest', label:'Default rest time', sub: F.rest(Ex.restFor(id)) + (isNum(pr.rest) ? '' : ' · app default'), icon:'timer'},
    ];
    if(t === 'wr' || t === 'bw') opts.push({value:'inc', label:'Weight increment', sub: U.fmt(incKg) + (isNum(pr.inc) && pr.inc > 0 ? '' : ' · automatic'), icon:'plus'});
    opts.push({value:'note', label: pr.note ? 'Edit note' : 'Add a note', sub: pr.note ? String(pr.note).slice(0, 60) : 'Seat height, grip, cues…', icon:'note'});
    if(e.custom) opts.push({value:'edit', label:'Edit exercise', sub:'Name, muscles, equipment, type', icon:'edit'});
    if(hist.length) opts.push({value:'merge', label:'Merge history into…', sub:'Combine with another exercise', icon:'swap'});
    const v = await UI.choose({title: e.name, options: opts});
    if(v === undefined) return;
    if(v === 'pin'){
      if(setPinned(id, !pinned)) UI.toast(pinned ? 'Unpinned from Progress' : 'Pinned to Progress', {type:'ok'});
    } else if(v === 'rest'){
      const secs = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
      const r = await UI.choose({title:'Default rest time', value: isNum(pr.rest) ? pr.rest : 'def',
        options: [{value:'def', label:'App default', sub: F.rest(S.settings.restSec)}].concat(secs.map(s => ({value: s, label: F.rest(s)}))),
        footnote:'Used for this exercise when the rest timer starts.'});
      if(r === undefined) return;
      Ex.setPref(id, {rest: r === 'def' ? null : r});
      UI.toast('Rest time: ' + F.rest(r === 'def' ? S.settings.restSec : r), {type:'ok'});
    } else if(v === 'inc'){
      const steps = U.isLb() ? [1, 2.5, 5, 10, 20] : [0.5, 1, 1.25, 2, 2.5, 4, 5, 10];
      /* mark the current choice even when the stored kg value converts to 2.4999… lb */
      const curU = isNum(pr.inc) && pr.inc > 0 ? (U.isLb() ? pr.inc / LB : pr.inc) : null;
      const match = curU == null ? null : steps.find(x => Math.abs(x - curU) < 0.02);
      const custom = curU != null && match == null ? +curU.toFixed(2) : null;
      const opts2 = [{value:'auto', label:'Automatic', sub:'Based on the equipment · ' + U.fmt(autoInc(id))}]
        .concat(custom != null ? [{value: custom, label: F.n(custom, 2) + ' ' + U.u, sub:'Your current setting'}] : [])
        .concat(steps.map(x => ({value: x, label: F.n(x, 2) + ' ' + U.u})));
      const r = await UI.choose({title:'Weight increment', value: curU == null ? 'auto' : (match != null ? match : custom), options: opts2,
        footnote:'How much weight to add when it’s time to go up.'});
      if(r === undefined || r === custom) return;
      /* store exactly what was picked, converted but never rounded (2.5 lb stays 2.5 lb) */
      Ex.setPref(id, {inc: r === 'auto' ? null : U.toKg(r)});
      UI.toast(r === 'auto' ? 'Increment: automatic' : 'Increment: ' + F.n(r, 2) + ' ' + U.u, {type:'ok'});
    } else if(v === 'note'){
      Act.run('pg:exNote', document.body);
    } else if(v === 'edit'){
      await ExUI.editCustom(id);
      if(Router.cur().name === 'exercise') Router.refresh();
    } else if(v === 'merge'){
      await mergeInto(id);
    }
  }
  /* the equipment default increment, ignoring this exercise's own setting */
  function autoInc(id){
    const p = S.exPrefs && S.exPrefs[id];
    if(!p || !(isNum(p.inc) && p.inc > 0)) return Ex.inc(id, null);
    const saved = p.inc;
    try{ p.inc = null; return Ex.inc(id, null); } finally { p.inc = saved; }
  }

  /* ---- merge history ----
     Only exercises logged the same way can be merged (reps can't become holds). In sessions that already
     contain the target, the moved sets are folded into that entry instead of adding a duplicate. */
  async function mergeInto(id){
    const picks = await ExUI.pick({title:'Merge history into…', exclude:[id]});
    const target = picks && picks[0];
    if(!target || target === id) return;
    const tA = Ex.type(id), tB = Ex.type(target);
    if(tA !== tB){
      const how = {wr:'weight × reps', bw:'bodyweight reps', t:'a timed hold', cd:'distance & time'};
      await UI.alert({title:'Can’t merge these', msg: Ex.name(id) + ' is logged as ' + (how[tA] || 'something else') + ', but ' + Ex.name(target) + ' is logged as ' + (how[tB] || 'something else') + '. Pick an exercise that’s logged the same way. Your history stays as it is.'});
      return;
    }
    const touched = (S.sessions || []).filter(s => s && Array.isArray(s.ex) && s.ex.some(en => en && en.exId === id));
    if(!touched.length){ UI.toast('Nothing to merge'); return; }
    const both = touched.filter(s => s.ex.some(en => en && en.exId === target)).length;
    const eA = Ex.get(id).eq, eB = Ex.get(target).eq;
    const lines = [(touched.length === 1 ? 'Your one session of ' + Ex.name(id) + ' moves to ' : 'All ' + touched.length + ' sessions of ' + Ex.name(id) + ' move to ') + Ex.name(target) + '.'];
    if(both) lines.push('Where you did both (' + both + '), the sets join one entry.');
    if(eA && eB && eA !== eB) lines.push('Note: ' + Ex.equipName(eA).toLowerCase() + ' and ' + Ex.equipName(eB).toLowerCase() + ' weights will share one chart.');
    const ok = await UI.confirm({title:'Merge history?', msg: lines.join(' '), ok:'Merge', danger:true, icon:'swap'});
    if(!ok) return;
    /* no safety snapshot here: it would replace the import/reset safety copy — the Undo toast below covers merges */
    /* undo restores each touched session's exercise list exactly */
    const undo = touched.map(s => ({s, ex: s.ex.slice(), recs: s.ex.map(en => (en ? {en, exId: en.exId, sets: Array.isArray(en.sets) ? en.sets.slice() : en.sets, has: 'note' in en, note: en.note} : null)).filter(Boolean)}));
    const pinsBefore = (S.pinned || []).slice();
    for(const s of touched){
      let into = s.ex.find(en => en && en.exId === target) || null;
      const next = [];
      for(const en of s.ex){
        if(!en || en.exId !== id){ next.push(en); continue; }
        if(!into){ en.exId = target; into = en; next.push(en); continue; }
        into.sets = (Array.isArray(into.sets) ? into.sets : []).concat(Array.isArray(en.sets) ? en.sets : []);
        if(en.note && en.note !== into.note) into.note = into.note ? into.note + ' · ' + en.note : en.note;
      }
      s.ex = next;
    }
    if(Array.isArray(S.pinned) && S.pinned.includes(id)){ S.pinned = S.pinned.map(x => (x === id ? target : x)).filter((x, i, a) => a.indexOf(x) === i); }
    Store.commit();
    Router.replace('exercise', {id: target});
    UI.toast('Moved ' + plural(touched.length, 'session'), {type:'ok', ms:6000, action:{label:'Undo', fn: () => {
      for(const u of undo){
        u.s.ex = u.ex;
        u.recs.forEach(r => { r.en.exId = r.exId; r.en.sets = r.sets; if(r.has) r.en.note = r.note; else delete r.en.note; });
      }
      S.pinned = pinsBefore;
      Store.commit();
      const c = Router.cur();
      if(c && c.name === 'exercise' && c.params && c.params.id === target) Router.replace('exercise', {id});
    }}});
  }

  /* data written by the old increment menu in lb mode was rounded in kg (2.5 lb → 1.13 kg = 2.49 lb): restore the exact value */
  App._afterBoot.push(() => {
    try{
      const prefs = S.exPrefs || {};
      let fixed = 0;
      Object.keys(prefs).forEach(id => {
        const p = prefs[id];
        if(!p || !isNum(p.inc) || p.inc <= 0) return;
        const lb = [1, 2.5, 5, 10, 20].find(x => Math.abs(round2(x * LB) - p.inc) < 1e-9 && Math.abs(x * LB - p.inc) > 1e-9);
        if(lb != null){ p.inc = lb * LB; fixed++; }
      });
      if(fixed) Store.commit();
    }catch(e){ logError(e, 'pg.incFix'); }
  });

  Object.assign(BodyUI, {logWeight, logMeasurements});
})();
