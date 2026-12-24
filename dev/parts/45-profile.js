/* =====================================================================
   ME (pf) — one page: who, the oak and the animals, goals, home kit,
   settings, backup and data, tools, about. Also the first-run setup.
   Owns the Tools and Ach interfaces.
   Routes: profile (the page; params {sec} opens it at a section);
           achievements, goals, settings, data, tools, about (the same
           page, opened at that section); onboarding (full)
   ===================================================================== */
(() => {
  'use strict';

  /* old route name → the section of the page it opens at */
  const PAGE = {profile: null, achievements: 'animals', goals: 'goals', settings: 'settings', data: 'data', tools: 'tools', about: 'about'};
  /* routes that re-render when data changes elsewhere (never while typing) */
  const MINE = new Set(Object.keys(PAGE));
  let lastRev = -1;
  let refreshTimer = null;

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const safe = (fn, fb) => { try{ const v = fn(); return v == null ? fb : v; }catch(e){ logError(e, 'pf'); return fb; } };
  const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.closest('#view')); };
  /* in-place change: save, and don't let the change listener re-render this screen */
  function commit(){ Store.commit(); lastRev = Store.rev; }
  const nameOf = () => String((S.profile && S.profile.name) || '').trim();
  const pad2 = (n) => String(n).padStart(2, '0');
  const validKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  const hhmm = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const dayLabel = (ts) => D.fmt(D.fromTs(ts), {month:'short', day:'numeric', year:'numeric'});
  /* display number (kg or lb) → kg */
  const fromDisp = (v) => U.isLb() ? v * LB : v;
  /* smallest loadable jump on a barbell, in display units (2 × smallest plate) */
  function plateStep(){
    const p = (U.plates() || []).filter(x => isNum(x) && x > 0);
    return (p.length ? Math.min(...p) : (U.isLb() ? 2.5 : 1.25)) * 2;
  }
  function latestBw(){
    let best = null;
    for(const b of (Array.isArray(S.body) ? S.body : [])){
      if(!b || !isNum(b.w) || b.w <= 0 || !validKey(b.date)) continue;
      if(!best || b.date >= best.date) best = b;
    }
    return best;
  }
  /* earliest of first workout and profile creation */
  function sinceKey(){
    const ss = safe(() => Calc.sessions(), []);
    const keys = [];
    if(ss.length && ss[0].date) keys.push(ss[0].date);
    if(isNum(S.profile.createdAt)) keys.push(D.fromTs(S.profile.createdAt));
    keys.sort();
    return keys[0] || D.today();
  }
  function relDays(d){ d = Math.max(0, d || 0); return d === 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; }
  function bytesLabel(b){ return b >= 1024 * 1024 ? F.n(b / 1048576, 1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; }
  function blurActive(){ const a = document.activeElement; if(a && a.blur) a.blur(); }
  const tgt = () => { const n = Math.round(Number(S.profile.weeklyTarget)); return isNum(n) ? clamp(n, 1, 7) : 3; };

  /* list row with a quiet icon tile: {icon, title, sub, subHtml, right, below, full, act, data, chev, cls, id} */
  function row(o){
    const tag = o.act ? 'button' : 'div';
    return `<${tag} class="lrow pf-row${o.below ? ' pf-col' : ''}${o.cls ? ' ' + o.cls : ''}"${o.act ? ` data-act="${esc(o.act)}"` : ''}${attrs(o.data)}${o.id ? ` id="${esc(o.id)}"` : ''}>
      <span class="pf-row-top">
        ${o.icon ? `<span class="lr-icon">${ic(o.icon)}</span>` : ''}
        <span class="lr-main"><span class="lr-title">${esc(o.title)}</span>${o.sub || o.subHtml ? `<span class="lr-sub">${o.subHtml || esc(o.sub)}</span>` : ''}</span>
        ${o.right != null || o.chev ? `<span class="lr-right">${o.right || ''}${o.chev ? ic('chev-r', 18, 'lr-chev') : ''}</span>` : ''}
      </span>
      ${o.below ? `<span class="pf-below${o.full ? ' full' : ''}">${o.below}</span>` : ''}
    </${tag}>`;
  }
  const sec = (id, title, inner) => `<section class="pf-sec" id="pf-sec-${id}"><div class="section-hd"><h2>${esc(title)}</h2></div>${inner}</section>`;

  /* ==================================================================
     ANIMALS — the ten badges (names and wording come from Grove.ANIMALS)
     k = the counter that earns it, max = how many
     ================================================================== */
  const RULE = {first_workout:['n', 1], workouts_10:['n', 10], workouts_50:['n', 50], workouts_100:['n', 100], workouts_250:['n', 250],
                perfect_week:['pw', 1], streak_4:['st', 4], streak_12:['st', 12], prs_25:['pr', 25], home_5:['home', 5]};
  const movedIn = (name) => (/^[aeiou]/i.test(name) ? 'An ' : 'A ') + String(name).toLowerCase() + ' moved in';
  const DEFS = ((typeof Grove !== 'undefined' && Grove && Array.isArray(Grove.ANIMALS)) ? Grove.ANIMALS : []).filter(a => a && RULE[a.badge]).map(a => ({
    id: a.badge, animal: a.id, name: a.name, nick: a.title, title: movedIn(a.name), desc: a.desc, icon: 'paw', k: RULE[a.badge][0], max: RULE[a.badge][1],
  }));
  const earned = (id) => !!(S.achievements && isNum(S.achievements[id]));
  const sat = (d, v) => (v[d.k] || 0) >= d.max;
  const ensureAch = () => { if(!S.achievements || typeof S.achievements !== 'object' || Array.isArray(S.achievements)) S.achievements = {}; };

  /* One chronological pass over the log: the counters and the moment each badge was first earned.
     skipId leaves one workout out (to see what the log looked like before it). */
  let scanCache = null;
  function scan(skipId){
    const target = tgt();
    const key = Store.rev + '|' + target + '|' + (S.settings.bonusCounts ? 1 : 0) + '|' + S.settings.weekStart + '|' + D.today() + '|' + S.sessions.length;
    if(!skipId && scanCache && scanCache.key === key) return scanCache;
    const v = {n:0, home:0, pw:0, st:0, stNow:0, pr:0, week:0};
    const at = {};
    const reach = (k, val, ts) => { for(const d of DEFS) if(d.k === k && !at[d.id] && val >= d.max) at[d.id] = ts; };
    const ss = safe(() => Calc.sessions(), []).filter(s => s && s.id !== skipId);
    const weekCount = {}, hit = new Set();
    let bestRun = 0;
    for(const s of ss){
      const ts = isNum(s.start) ? s.start : D.parse(s.date).getTime();
      const counted = !!safe(() => Calc.counts(s), true);
      if(counted){ v.n++; reach('n', v.n, ts); }
      if(s.place === 'home' || s.bonus){ v.home++; reach('home', v.home, ts); }
      if(counted && s.date){
        const wk = D.weekStart(s.date);
        const c = weekCount[wk] = (weekCount[wk] || 0) + 1;
        const goal = Math.max(1, safe(() => Calc.goalFor(wk, target), target));
        if(c === goal){
          hit.add(wk);
          let run = 1, k = D.add(wk, -7);
          while(hit.has(k)){ run++; k = D.add(k, -7); }
          bestRun = Math.max(bestRun, run);
          reach('pw', 1, ts);
          reach('st', run, ts);
        }
      }
    }
    const sk = safe(() => Calc.streak(), {current:0, best:0, thisWeek:0});
    v.st = skipId ? bestRun : Math.max(bestRun, sk.best || 0);
    v.stNow = sk.current || 0;
    v.pw = (hit.size || v.st >= 1) ? 1 : 0;
    v.week = sk.thisWeek || 0;
    /* records, oldest first */
    const feed = safe(() => Calc.prMap().feed, []).filter(r => r && r.sid !== skipId);
    v.pr = feed.length;
    for(let i = feed.length - 1, n = 0; i >= 0; i--){ n++; const r = feed[i]; reach('pr', n, isNum(r.start) ? r.start : (validKey(r.date) ? D.parse(r.date).getTime() : Date.now())); }
    const out = {key, v, at, target};
    if(!skipId) scanCache = out;
    return out;
  }
  /* progress toward a badge that is not here yet: {value, max, label} */
  function towards(d, sc){
    const v = sc.v;
    if(d.k === 'pw'){
      /* this week's own goal (a first week that started late asks for less), the same number Home shows */
      const wg = safe(() => Calc.weekGoal(), null);
      const max = Math.max(1, (wg && wg.goal) || sc.target), value = Math.min(wg ? (wg.n || 0) : v.week, max);
      return {value, max, label: value + ' of ' + max + ' this week'};
    }
    if(d.k === 'st'){ const value = Math.min(v.stNow, d.max); return {value, max: d.max, label: value + ' of ' + d.max + ' weeks'}; }
    const value = Math.min(v[d.k] || 0, d.max);
    const what = d.k === 'pr' ? 'records' : d.k === 'home' ? 'sessions' : 'workouts';
    return {value, max: d.max, label: F.int(value) + ' of ' + F.int(d.max) + ' ' + what};
  }
  function achList(){
    const sc = scan();
    return DEFS.map(d => {
      const ts = earned(d.id) ? S.achievements[d.id] : null;
      const t = towards(d, sc);
      return Object.assign({}, d, {unlocked: ts, progress: ts ? 1 : clamp(t.max ? t.value / t.max : 0, 0, 1), value: ts ? t.max : t.value, label: t.label});
    });
  }
  /* Everything the log has already earned is marked with the day it was earned: no toast, no queue.
     Returns how many were marked; the caller saves. */
  function markQuietly(){
    if(!S.sessions.length) return 0;
    const sc = scan();
    ensureAch();
    let n = 0;
    for(const d of DEFS){
      if(earned(d.id) || !sat(d, sc.v)) continue;
      S.achievements[d.id] = sc.at[d.id] || Date.now();
      n++;
    }
    return n;
  }
  Object.assign(Ach, {
    defs: DEFS,
    /* Called right after a workout is saved. Records every badge the log has earned and returns only the ones
       that this workout earned: [{id, title, desc, icon, animal, name}]. Anything the log had already earned
       before it (copied history, a changed weekly target) is marked without being announced. */
    check(){
      const sc = scan();
      const open = DEFS.filter(d => !earned(d.id) && sat(d, sc.v));
      if(!open.length) return [];
      ensureAch();
      const last = S.sessions.length ? S.sessions[S.sessions.length - 1] : null;
      const before = last ? safe(() => scan(last.id), null) : null;
      const out = [];
      for(const d of open){
        if(before && sat(d, before.v)) S.achievements[d.id] = before.at[d.id] || sc.at[d.id] || Date.now();
        else { S.achievements[d.id] = Date.now(); out.push({id: d.id, title: d.title, desc: d.desc, icon: d.icon, animal: d.animal, name: d.name}); }
      }
      Store.commit();
      return out;
    },
    list(){ return achList(); },
  });

  /* ==================================================================
     GOALS (lift goals are kept in sync with records)
     ================================================================== */
  function liftState(g){
    const rec = safe(() => Calc.records(g.exId), {});
    const kind = rec.e1rm ? 'e1rm' : 'weight';
    const cur = rec.e1rm ? rec.e1rm.v : (rec.weight ? rec.weight.v : 0);
    const reached = isNum(cur) && cur > 0 && isNum(g.target) && cur >= g.target - 1e-6;
    let reachedAt = null;
    if(reached){
      for(const p of safe(() => Calc.series(g.exId), [])){ const val = kind === 'e1rm' ? p.e1rm : p.maxW; if(val >= g.target - 1e-6){ reachedAt = p.x; break; } }
    }
    return {cur: isNum(cur) ? cur : 0, kind, reached, reachedAt, pct: (isNum(g.target) && g.target > 0) ? clamp((cur || 0) / g.target, 0, 1) : 0};
  }
  const liftGoals = () => (Array.isArray(S.goals) ? S.goals : []).filter(g => g && g.type === 'lift' && g.exId && isNum(g.target) && g.target > 0);
  function syncGoals(){
    let changed = false;
    for(const g of liftGoals()){
      const st = liftState(g);
      if(st.reached && !g.doneAt){ g.doneAt = st.reachedAt || Date.now(); changed = true; }
      else if(!st.reached && g.doneAt){ delete g.doneAt; changed = true; }
    }
    return changed;
  }
  function bwGoal(){
    const gs = (Array.isArray(S.goals) ? S.goals : []).filter(g => g && g.type === 'bw' && isNum(g.target) && g.target > 0);
    if(!gs.length) return null;
    const open = gs.filter(g => !g.doneAt);
    return (open.length ? open : gs).slice().sort((a, b) => (b.created || 0) - (a.created || 0))[0];
  }
  /* where the bodyweight goal stands: {line (plain text), bar (html)} */
  function bwBlock(){
    const g = bwGoal();
    const cur = latestBw();
    let line;
    if(!g) line = cur ? 'Now ' + U.fmt(cur.w) + '. No target set.' : 'No target set.';
    else if(!cur) line = 'Log your weight to see how far there is to go.';
    else {
      const dd = Math.abs((U.toDisp(cur.w) || 0) - (U.toDisp(g.target) || 0));
      line = dd < 0.25 ? 'Now ' + U.fmt(cur.w) + '. You are at your target.' : 'Now ' + U.fmt(cur.w) + ' · ' + F.n(dd, 1) + ' ' + U.u + ' to go';
    }
    let bar = '';
    if(g && cur){
      const ents = (S.body || []).filter(b => b && isNum(b.w) && b.w > 0 && validKey(b.date)).sort((a, b) => a.date < b.date ? -1 : 1);
      const ck = isNum(g.created) ? D.fromTs(g.created) : ents[0].date;
      let start = ents[0];
      for(const e of ents){ if(e.date <= ck) start = e; else break; }
      const span = start.w - g.target;
      if(Math.abs(span) > 0.05){
        const p = clamp((start.w - cur.w) / span, 0, 1);
        bar = `<div class="pf-bw-bar">${UI.bar(p, p >= 1 ? 'success' : '')}<div class="between xsmall faint mt-1"><span class="num">Start ${esc(U.fmt(start.w))}</span><span class="num">${esc(F.pct(p))}</span></div></div>`;
      }
    }
    return {line, bar};
  }

  /* ==================================================================
     THE PAGE — sections, top to bottom
     ================================================================== */
  let selAnimal = null;   /* the animal whose note is shown under the grid */

  /* --- who, the oak, the animals (forest voice) --- */
  function levelHtml(){
    const lv = safe(() => Grove.level(), null);
    if(!lv) return '';
    const n = lv.workouts || 0;
    const steps = (Grove.LEVELS || []).length || 10;
    const to = lv.next ? F.int(lv.toNext) + (lv.toNext === 1 ? ' workout to ' : ' workouts to ') + String(lv.next.name).toLowerCase() : 'Fully grown';
    return `<div class="pf-lv">
      <div class="pf-lv-row">
        <span class="pf-lv-ic">${ic(lv.n === 0 ? 'acorn' : lv.n < 3 ? 'sprout' : 'tree')}</span>
        <div class="grow"><div class="pf-eyebrow">Your oak</div><div class="pf-lv-name">${esc(lv.name)}</div></div>
        <span class="pf-lv-step num"><small>Stage </small>${lv.n + 1}<small> of ${steps}</small></span>
      </div>
      ${UI.bar(lv.progress, 'pf-lv-bar')}
      <div class="pf-lv-ft num"><span>${n ? esc(plural(n, 'workout')) + ' so far' : 'It grows with every workout'}</span><span>${esc(to)}</span></div>
    </div>`;
  }
  function animalRows(){
    const prog = {};
    for(const a of safe(() => achList(), [])) prog[a.id] = a;
    return safe(() => Grove.animals(), []).map(a => Object.assign({}, a, {p: prog[a.badge] || null}));
  }
  /* the note under the grid starts on the animal that is closest to moving in */
  function pickAnimal(list){
    if(selAnimal && list.some(a => a.id === selAnimal)) return selAnimal;
    const open = list.filter(a => !a.unlocked);
    if(open.length) return open.slice().sort((a, b) => ((b.p && b.p.progress) || 0) - ((a.p && a.p.progress) || 0))[0].id;
    const got = list.slice().sort((a, b) => (b.unlocked || 0) - (a.unlocked || 0));
    return got.length ? got[0].id : null;
  }
  function animalNote(a){
    if(!a) return '';
    if(a.unlocked) return `<b>${esc(a.name)} · ${esc(a.title)}</b><span>${esc(a.desc)}. Moved in ${esc(dayLabel(a.unlocked))}.</span>`;
    return `<b>${esc(a.name)}</b><span>${esc(a.desc)}${a.p && a.p.value > 0 ? ' · ' + esc(a.p.label) : ''}</span>`;
  }
  function animalsHtml(){
    const list = animalRows();
    if(!list.length) return '';
    const got = list.filter(a => a.unlocked).length;
    const sel = pickAnimal(list);
    return `<div class="pf-an-hd"><span class="pf-eyebrow">Wildlife</span><span class="pf-an-count num">${got} of ${list.length}</span></div>
      <div class="pf-ans">${list.map(a => `<button class="pf-an${a.unlocked ? ' on' : ''}${a.id === sel ? ' sel' : ''}" data-act="pf:animal" data-id="${esc(a.id)}" aria-pressed="${a.id === sel}" aria-label="${esc(a.name + (a.unlocked ? ', lives here' : ', not here yet'))}"><i>${safe(() => Grove.icon(a.id, 30), '')}</i><span>${esc(a.name)}</span></button>`).join('')}</div>
      <div class="pf-an-note" id="pf-an-note" aria-live="polite">${animalNote(list.find(a => a.id === sel))}</div>`;
  }
  function topHtml(){
    const name = nameOf();
    const since = D.fmt(sinceKey(), {month:'long', year:'numeric'});
    return `<section class="pf-sec pf-top" id="pf-sec-top">
      <button class="pf-id" data-act="pf:editName" aria-label="Edit your name">
        <span class="pf-name">${name ? `<span class="ellipsis">${esc(name)}</span>` : '<span class="pf-name-add">Add your name</span>'}${ic('edit', 16, 'pf-edit-ic')}</span>
        <span class="pf-since">${S.sessions.length ? 'Training since ' : 'Here since '}${esc(since)}</span>
      </button>
      <div class="card pf-grove">${levelHtml()}<div class="pf-an-wrap" id="pf-sec-animals">${animalsHtml()}</div></div>
    </section>`;
  }

  /* --- goals --- */
  function liftRow(g){
    const st = liftState(g);
    const done = !!g.doneAt;
    const goal = U.fmt(g.target) + (isNum(g.reps) && g.reps > 1 ? ' × ' + g.reps : '');
    const kind = st.kind === 'e1rm' ? 'Est. 1RM' : 'Heaviest';
    const sub = done ? 'Reached ' + D.short(D.fromTs(g.doneAt)) + ' · ' + goal + ' · tap for the next target'
      : st.cur > 0 ? kind + ' ' + U.fmt(st.cur) + ' of ' + goal : 'Target ' + goal + ' · log a set to start';
    return `<div class="lrow pf-row pf-lift${done ? ' done' : ''}">
      <button class="pf-lift-main" data-act="${done ? 'pf:liftNew' : 'pf:liftEdit'}"${attrs({id: g.id})} aria-label="${esc((done ? 'Next target for ' : 'Edit goal for ') + Ex.name(g.exId))}">
        <span class="lr-icon${done ? ' pf-ic-sun' : ''}">${ic(done ? 'check' : 'trophy')}</span>
        <span class="lr-main"><span class="lr-title">${esc(Ex.name(g.exId))}</span><span class="lr-sub num">${esc(sub)}</span>${UI.bar(st.pct, done ? 'success' : '')}</span>
      </button>
      <button class="icon-btn" data-act="pf:liftDel"${attrs({id: g.id})} aria-label="Remove goal">${ic('trash')}</button>
    </div>`;
  }
  function goalsHtml(){
    const t = tgt();
    const wg = safe(() => Calc.weekGoal(), null);
    const n = wg ? Math.min(wg.n || 0, 99) : 0, goal = Math.max(1, (wg && wg.goal) || t);
    const g = bwGoal();
    const bw = bwBlock();
    const lifts = liftGoals().slice().sort((a, b) => (!!a.doneAt - !!b.doneAt) || ((a.created || 0) - (b.created || 0)));
    const stepper = `<span class="pf-stp">
        <button class="pf-stp-b" data-act="pf:target" data-d="-1" aria-label="One fewer"${t <= 1 ? ' disabled' : ''}>${ic('minus')}</button>
        <b class="num" id="pf-target-v">${t}</b>
        <button class="pf-stp-b" data-act="pf:target" data-d="1" aria-label="One more"${t >= 7 ? ' disabled' : ''}>${ic('plus')}</button>
      </span>`;
    return sec('goals', 'Goals', `<div class="list">
      ${row({icon:'calendar-check', title:'Workouts a week', sub: S.sessions.length ? 'This week: ' + n + ' of ' + goal : 'How often you plan to train', right: stepper})}
      ${row({icon:'scale', title:'Bodyweight', sub: bw.line, right: g ? `<span class="num">${esc(U.fmt(g.target))}</span>` : '', chev:true, act:'pf:bwOpen'})}
      ${lifts.map(liftRow).join('')}
      ${row({icon:'plus', title:'Add a lift goal', sub: lifts.length ? '' : 'A one-rep max to work towards', act:'pf:liftAdd', cls:'pf-add'})}
    </div>`);
  }

  /* --- home kit (S.profile.homeKit; weights in kg) --- */
  function kitHtml(){
    const k = Kit.home();
    const chips = (key, arr, what) => `<span class="pf-chips">${arr.map(w => `<button class="chip pf-kchip" data-act="pf:kitDel" data-k="${key}" data-w="${w}" aria-label="${esc('Remove the ' + U.fmt(w) + ' ' + what)}"><span class="num">${esc(U.fmt(w))}</span>${ic('x')}</button>`).join('')}<button class="chip pf-kadd" data-act="pf:kitAdd" data-k="${key}">${ic('plus')}Add</button></span>`;
    return `<div class="pf-kit" id="pf-kit">
      <p class="pf-note" id="pf-kit-label">${esc(Kit.label())}</p>
      <div class="list">
        ${row({title:'Pull-up bar', right: UI.switch('pf:kitSw', k.pullup, {k:'pullup'})})}
        ${row({title:'Dumbbells', sub: k.db.length ? 'The weight of one dumbbell. Tap one to remove it.' : 'None', below: chips('db', k.db, 'dumbbell'), full:true})}
        ${row({title:'Kettlebells', sub: k.kb.length ? 'Tap one to remove it.' : 'None', below: chips('kb', k.kb, 'kettlebell'), full:true})}
        ${row({title:'Bench', right: UI.switch('pf:kitSw', k.bench, {k:'bench'})})}
        ${row({title:'Bands', right: UI.switch('pf:kitSw', k.bands, {k:'bands'})})}
      </div>
    </div>`;
  }
  const kitSec = () => sec('kit', 'Home kit', kitHtml());
  function patchKit(){ const el = $('#pf-kit'); if(el) el.outerHTML = kitHtml(); }

  /* --- settings --- */
  const REST_OPTS = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
  const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5];
  const PLATES_LB = [45, 35, 25, 15, 10, 5, 2.5, 1.25];
  const BAR_MAP = [[20, 45], [15, 35], [10, 25]];
  function convertBar(toUnit){
    const kg = S.settings.barKg;
    for(const [k, l] of BAR_MAP){
      if(toUnit === 'lb' && Math.abs(kg - k) < 0.01) return l * LB;
      if(toUnit === 'kg' && Math.abs(kg - l * LB) < 0.01) return k;
    }
    return kg;
  }
  const sw = (key, on) => UI.switch('pf:set', !!on, {k: key});
  const PHASE_UI = [{v:'day', l:'Day', icon:'sun'}, {v:'golden', l:'Golden', icon:'sunrise'}, {v:'twilight', l:'Twilight', icon:'sunset'}, {v:'night', l:'Night', icon:'moon'}];
  /* the ground colour of a phase other than the one on screen: only the core knows it (PHASE_BAR) */
  const phaseBg = (p) => (typeof PHASE_BAR !== 'undefined' && PHASE_BAR && PHASE_BAR[p]) || 'var(--surface-3)';
  /* Look: follow the sun (default), follow the phone, or one fixed moment of the day. Season = the accent colour. */
  function lookHtml(){
    const st = S.settings;
    const season = SEASONS.some(a => a.id === st.accent) ? st.accent : 'evergreen';
    const look = st.theme === 'sun' || st.theme === 'system' ? st.theme : 'fixed';
    const phases = PHASE_UI.map(x => { const dark = x.v === 'twilight' || x.v === 'night'; return `<button class="pf-phase${st.theme === x.v ? ' on' : ''}" data-act="pf:theme" data-v="${x.v}" style="--pc:${phaseBg(x.v)};--pk:${phaseBg(dark ? 'day' : 'night')}" aria-pressed="${st.theme === x.v}"><i>${ic(x.icon, 18)}</i><span>${esc(x.l)}</span></button>`; }).join('');
    const seasons = SEASONS.map(a => `<button class="pf-season${a.id === season ? ' on' : ''}" data-act="pf:accent" data-v="${esc(a.id)}" style="--sw:${a.c}" aria-pressed="${a.id === season}"><i></i><span>${esc(a.name)}</span></button>`).join('');
    const place = safe(() => Theme.place(), null);
    const next = safe(() => Theme.nextSun(), null);
    const lookSub = look === 'sun'
      ? 'Light by day, dark at night, warm around sunrise and sunset' + (next ? ` · ${next.name === 'sunrise' ? 'sunrise' : 'sunset'} ${D.time(+next.at)}` : '') + (place && place.label ? ` (${place.label})` : '')
      : look === 'system' ? 'Uses your phone’s light or dark setting' : 'Always the same, whatever the time';
    return `<div class="list-hd">Light and season</div><div class="list">
      ${row({icon:'sun', title:'Light', sub: lookSub, below: UI.seg('pf:look', [{v:'sun', l:'Follow the sun'}, {v:'system', l:'My phone'}, {v:'fixed', l:'Fixed'}], look) + (look === 'fixed' ? `<span class="pf-phases">${phases}</span>` : ''), full:true})}
      ${row({icon:'leaf', title:'Season', sub:'The colour of buttons and highlights', below: `<span class="pf-seasons">${seasons}</span>`, full:true})}
    </div>`;
  }
  function settingsHtml(){
    const st = S.settings;
    const plates = U.isLb() ? PLATES_LB : PLATES_KG;
    const have = new Set((U.plates() || []).map(Number));
    const vib = safe(() => Fx.canVibrate(), false);
    const wake = safe(() => Wake.supported(), false);
    let h = lookHtml();
    h += `<div class="list-hd">Units and week</div><div class="list">
      ${row({icon:'scale', title:'Weight units', sub:'Stored in kg either way', right: UI.seg('pf:units', [{v:'kg', l:'kg'}, {v:'lb', l:'lb'}], st.units === 'lb' ? 'lb' : 'kg')})}
      ${row({icon:'calendar', title:'Week starts on', right: UI.seg('pf:week', [{v:'0', l:'Sun'}, {v:'1', l:'Mon'}], String(st.weekStart === 0 ? 0 : 1))})}
    </div>`;
    h += `<div class="list-hd">Rest timer</div><div class="list">
      ${row({icon:'timer', title:'Default rest', sub:'Between sets, unless an exercise has its own', right: `<span class="num">${esc(F.rest(isNum(st.restSec) ? st.restSec : 90))}</span>`, chev:true, act:'pf:rest'})}
      ${row({icon:'play', title:'Start the timer by itself', sub:'When a set is ticked off', right: sw('autoRest', st.autoRest)})}
      ${row({icon:'sound', title:'Sounds', sub:'A beep when rest is over', right: sw('sound', st.sound)})}
      ${vib ? row({icon:'phone', title:'Vibration', sub:'When rest is over', right: sw('vibrate', st.vibrate)}) : ''}
      ${wake ? row({icon:'eye', title:'Keep the screen awake', sub:'While a workout is running', right: sw('keepAwake', st.keepAwake)}) : ''}
    </div>`;
    h += `<div class="list-hd">Logging</div><div class="list">
      ${row({icon:'pulse', title:'RPE column', sub:'Rate how hard each set felt, 1–\u206010', right: sw('showRPE', st.showRPE)})}
      ${row({icon:'trend-up', title:'Progression', sub: st.progression === 'all' ? 'Add weight once every working set reaches the top of the rep range' : 'Add weight once the best set reaches the top of the rep range', below: UI.seg('pf:prog', [{v:'top', l:'Top set'}, {v:'all', l:'All sets'}], st.progression === 'all' ? 'all' : 'top')})}
      ${row({icon:'zzz', title:'Count rest-day sessions', sub:'Light rest-day routines count toward the weekly target', right: sw('bonusCounts', st.bonusCounts)})}
    </div>`;
    h += `<div class="list-hd">Bar and plates</div><div class="list">
      ${row({icon:'weight', title:'Bar weight', sub:'For the plate and warm-up calculators', right: `<span class="num">${esc(F.n(U.barDisp(), 2) + ' ' + U.u)}</span>`, chev:true, act:'pf:bar'})}
      ${row({icon:'plate', title:'Plates', sub:'The plates you can load, in ' + U.u, full:true, below: `<span class="pf-chips pf-plates">${plates.map(p => `<button class="chip${have.has(p) ? ' on' : ''}" data-act="pf:plate" data-v="${p}" aria-pressed="${have.has(p)}">${have.has(p) ? ic('check') : ''}${esc(F.n(p, 2))}</button>`).join('')}</span>`})}
    </div>`;
    return sec('settings', 'Settings', h);
  }

  /* --- backup and data --- */
  function previewHtml(){
    if(CHANNEL !== 'preview') return '';
    const pv = S.meta && S.meta.preview;
    const info = safe(() => Store.liveInfo(), null);
    /* started from first-version data (today's app was never opened in this browser): the app converts the same data when it is updated */
    const fromV1 = !(pv && isNum(pv.copiedAt)) && !!(S.meta && S.meta.migrated && S.meta.migrated.from === 'gymlog-v1');
    const lead = pv && isNum(pv.copiedAt)
      ? 'This is a preview. It works on a copy of your log from ' + dayLabel(pv.copiedAt) + ' (' + plural(pv.sessions || 0, 'workout').replace(' ', '\u00a0') + ').'
      : fromV1 ? 'This is a preview. It works on a copy of the log from your first Gym Log (' + plural(S.meta.migrated.sessions || 0, 'workout').replace(' ', '\u00a0') + ').'
      : 'This is a preview. It keeps its own log, apart from your real one.';
    /* no log to read from here (iPhone: the app is a Home Screen icon and this is Safari, or another browser):
       "Bring over" at the switch cannot see this preview either, so say how workouts logged here get across */
    const live = fromV1 && !info ? 'The app will start from the same log when it is updated.'
      : !info ? (safe(() => Store.liveState(), 'missing') === 'missing' ? 'Your real log was not found in this browser.' : 'Your real log could not be read from here.')
        + ' Workouts you log here do not move to the app by themselves: export a backup here and import it there.'
      : info.newer ? 'Your real log has ' + plural(info.newer, 'workout') + ' that this copy does not.'
      : 'Your real log has ' + plural(info.sessions, 'workout') + ', nothing newer than this copy.';
    return `<div class="card pf-pv" id="pf-preview">
      <div class="pf-pv-hd">${UI.tag('Preview', 'info', 'eye')}</div>
      <p class="pf-pv-lead">${esc(lead)}</p>
      <p class="pf-pv-sub">Nothing you do here changes your real log. ${esc(live)}</p>
      <button class="btn outline block" data-act="pf:recopy"${info ? '' : ' disabled'}>${ic('refresh')}Copy my log again</button>
    </div>`;
  }
  /* when a safety copy was made; one whose date cannot be read says so */
  function snapWhen(x, sep){ return x && x.at ? D.short(D.fromTs(x.at)) + sep + D.time(x.at) : 'date unknown'; }
  function dataHtml(){
    const days = Backup.daysSince();
    const due = safe(() => Backup.due(), false);
    const n = S.sessions.length;
    const bytes = Store.usageBytes();
    const snaps = safe(() => Store.getSnapshots(), []);
    const snap = snaps[0] || null;
    const hasWeek = S.plan && S.plan.mode !== 'rotation' && Object.keys(S.plan.week || {}).some(k => Tpl.get(S.plan.week[k]));
    const full = bytes > 3.5 * 1048576;
    const snapBytes = safe(() => Store.snapshotBytes(), 0), badCopies = safe(() => Store.copiesUnreadable(), false);
    /* the live app after the switch: the preview's own copy of the log is still on this phone */
    const pvBytes = CHANNEL === 'live' ? safe(() => Store.previewBytes(), 0) : 0;
    const pvInfo = pvBytes ? safe(() => Store.previewInfo(), null) : null;
    const pvOpen = pvInfo ? (pvInfo.extra || 0) + (pvInfo.more || 0) + (pvInfo.changed || 0) : 0;
    const pvKept = pvBytes ? safe(() => (Store.previewCopiesInfo() || {}).only || 0, 0) : 0;      /* workouts only its safety copies hold */
    let h = previewHtml();
    h += `<div class="card pf-bk${due ? ' due' : ''}">
      <div class="pf-bk-top">
        <span class="pf-tile">${ic('shield')}</span>
        <div class="grow"><div class="pf-bk-v">${days == null ? 'No backup yet' : 'Last backup ' + esc(relDays(days))}</div>
        <div class="pf-bk-s">Your log is stored only on this phone. A backup is one small file with everything in it.</div></div>
      </div>
      <div class="pf-bk-btns">
        <button class="btn ${due ? 'primary' : 'tinted'} grow" data-act="pf:backup">${ic('download')}Export backup</button>
        <button class="btn outline" data-act="pf:copy" aria-label="Copy the backup as text">${ic('copy')}Copy</button>
      </div>
    </div>`;
    h += `<div class="list-hd">Import</div><div class="list">
      ${row({icon:'folder', title:'From a file', sub:'A Gym Log backup (.json), old or new', chev:true, act:'pf:importFile'})}
      ${row({icon:'clipboard', title:'Paste backup text', sub:'The text that Copy gives you', chev:true, act:'pf:importPaste'})}
      ${snap && snap.state ? row({icon:'refresh', title:'Undo last import or reset', sub: 'Saved ' + snapWhen(snap, ', ') + (snap.reason ? ' · ' + snap.reason : '') + (snaps.length > 1 ? ' · ' + snaps.length + ' copies kept' : ''), chev:true, act:'pf:restoreSnap'}) : ''}
    </div>
    <p class="pf-hint">New phone: export a backup here, send the file to yourself, then import it there. Phones do not sync by themselves.</p>`;
    h += `<div class="list-hd">Export</div><div class="list">
      ${row({icon:'list', title:'Sets as CSV', sub: n ? 'Every set, for Excel or Sheets' : 'Nothing to export yet', chev:true, act:'pf:csv'})}
      ${row({icon:'calendar', title:'Schedule to calendar', sub: hasWeek ? 'A weekly event for each planned day' : 'Needs a weekly schedule in your plan', chev:true, act:'pf:ics'})}
    </div>`;
    h += `<div class="list-hd">Storage</div><div class="list">
      <div class="lrow pf-row pf-store"><span class="pf-row-top">
        <span class="lr-icon">${ic('database')}</span>
        <span class="lr-main"><span class="lr-title">Storage used</span><span class="lr-sub${full ? ' warn' : ''}">${full ? 'Getting full. Export a backup and keep it safe.' : esc(plural(n, 'workout')) + ' on this phone'}</span>${UI.bar(bytes / (5 * 1048576), full ? 'pf-bar-warn' : '')}</span>
        <span class="lr-right num">${esc(bytesLabel(bytes))}</span>
      </span></div>
      ${(full && snapBytes) || badCopies ? row({icon:'trash', title:'Delete safety copies', sub:'Frees ' + bytesLabel(snapBytes) + (badCopies ? ' · some cannot be read' : ''), chev:true, act:'pf:dropSnaps'}) : ''}
      ${pvBytes ? row({icon:'trash', title:'Delete the preview’s data', sub:'Frees ' + bytesLabel(pvBytes) + (pvOpen ? ' · ' + pvOpen + ' not brought over yet' : pvKept ? ' · ' + plural(pvKept, 'workout') + ' only in its safety copies' : ' · its own copy of your log'), chev:true, act:'pf:dropPreview'}) : ''}
      ${row({icon:'trash', title:'Reset all data', sub:'Delete everything on this phone', cls:'danger', act:'pf:reset'})}
    </div>`;
    if(!Store.storageOk) h += `<div class="pf-warn">${ic('warn', 16)}<span>This browser is blocking storage (private mode?). Nothing you log will be kept. Export a backup before closing.</span></div>`;
    return sec('data', 'Backup and data', h);
  }

  /* --- tools --- */
  function toolsHtml(){
    return sec('tools', 'Tools', `<div class="list">
      ${row({icon:'plate', title:'Plate calculator', sub:'Which plates go on each side of the bar', chev:true, act:'pf:toolPlates'})}
      ${row({icon:'calc', title:'1RM calculator', sub:'Estimate a max and its percentages', chev:true, act:'pf:toolRM'})}
      ${row({icon:'flame', title:'Warm-up calculator', sub:'A short ramp up to your working weight', chev:true, act:'pf:toolWarmup'})}
    </div>`);
  }

  /* --- about --- */
  function aboutHtml(){
    const credit = (typeof BodyMap !== 'undefined' && BodyMap && BodyMap.credit) || '';
    return sec('about', 'About', `<div class="card pf-about">
      <div class="pf-about-hd"><b>${esc(APP_NAME)}</b><span class="num">Version ${esc(APP_VERSION)}${CHANNEL === 'preview' ? ' · preview' : ''}</span></div>
      <p>Works offline. Your data stays on this phone: no account, nothing uploaded.</p>
      <p>It is kept in this browser’s storage. Another browser, a private tab and the Home Screen app each keep their own log, and clearing website data deletes it. Keep a backup.</p>
    </div>
    <div class="list mt-3">
      ${safe(() => Install.standalone(), true) ? '' : row({icon:'phone', title:'Install the app', sub:'Open it full screen from your Home Screen', chev:true, act:'pf:install'})}
      ${row({icon:'repeat', title:'Run setup again', sub:'Name, weekly target, home kit and a program', chev:true, act:'pf:rerun'})}
    </div>
    <div class="pf-credits">
      <div class="list-hd">Credits</div>
      <p>Typeface: National Park. SIL Open Font License 1.1, The National Park Project Authors.</p>
      ${credit ? `<p>${esc(credit)}</p>` : ''}
      <p>Sun and moon maths after NOAA and Jean Meeus, Astronomical Algorithms.</p>
    </div>`);
  }

  const SECS = {top: topHtml, goals: goalsHtml, kit: kitSec, settings: settingsHtml, data: dataHtml, tools: toolsHtml, about: aboutHtml};
  /* re-draw one section in place (the page keeps its scroll; nothing else moves) */
  function refreshSec(name){
    const el = $('#pf-sec-' + name);
    if(el && SECS[name]) el.outerHTML = SECS[name]();
    else if(MINE.has((Router.cur() || {}).name)) Router.refresh();
  }
  function renderMe(){
    lastRev = Store.rev;
    /* a log that already earned animals (copied history, an import) gets them marked without any fuss */
    if(safe(() => markQuietly(), 0) || safe(() => syncGoals(), false)) setTimeout(() => commit(), 0);
    return UI.hdr({title:'Me', back:true}) + `<div class="pf-me">
      ${topHtml()}${goalsHtml()}${kitSec()}${settingsHtml()}${dataHtml()}${toolsHtml()}${aboutHtml()}
      <p class="pf-foot">${ic('lock', 13)}<span>Everything stays on this phone</span></p>
    </div>`;
  }
  /* open at a section: once per visit, so coming back or a refresh keeps the scroll where it was */
  const opened = new WeakSet();
  function mountMe(section){
    const e = Router.cur();
    if(!section || !e || opened.has(e)) return;
    opened.add(e);
    requestAnimationFrame(() => {
      const el = $('#pf-sec-' + section);
      if(!el || Router.cur() !== e) return;
      const hdr = $('#view .hdr');
      window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - (hdr ? hdr.offsetHeight : 56) - 10));
    });
  }

  /* ==================================================================
     TOOLS — plate math, plate calculator, 1RM, warm-up
     ================================================================== */
  /* plate → [colour token, height share, thickness] (the usual colour code, in the data-series tokens) */
  const PLATE_KG = {25:['var(--c3)', 1, 15], 20:['var(--c1)', .95, 13], 15:['var(--c4)', .86, 12], 10:['var(--c2)', .74, 10], 5:['var(--text-2)', .58, 8], 2.5:['var(--text-3)', .47, 7], 2:['var(--c1)', .44, 6], 1.25:['var(--text-3)', .4, 6], 1:['var(--c2)', .37, 5], 0.5:['var(--text-3)', .32, 5]};
  const PLATE_LB = {45:['var(--c1)', 1, 15], 35:['var(--c4)', .9, 13], 25:['var(--c2)', .8, 11], 15:['var(--c3)', .7, 10], 10:['var(--text-2)', .62, 8], 5:['var(--text-3)', .52, 7], 2.5:['var(--text-3)', .44, 6], 1.25:['var(--text-3)', .38, 5]};
  const plateInfo = (p) => (U.isLb() ? PLATE_LB : PLATE_KG)[p] || ['var(--text-3)', clamp(0.3 + p / 60, .3, 1), 7];
  /* greedy plates per side for a total (display units) on a bar (display units) */
  function plateMath(total, bar, plates){
    if(!isNum(total)) return null;
    const res = {perSide: [], rem: 0, below: false, tooMany: false, loaded: bar};
    if(total < bar - 1e-9){ res.below = true; return res; }
    const ps = (plates || []).filter(p => isNum(p) && p > 0).sort((a, b) => b - a).map(p => Math.round(p * 1000));
    let side = Math.round(((total - bar) / 2) * 1000);
    for(const p of ps){
      while(side >= p){ res.perSide.push(p / 1000); side -= p; if(res.perSide.length > 40){ res.tooMany = true; return res; } }
    }
    res.rem = round2(Math.max(0, side) * 2 / 1000);
    res.loaded = round2(bar + sum(res.perSide) * 2);
    return res;
  }
  function barbellSvg(perSide){
    const W = 340, H = 140, cy = 70, maxH = 124;
    const sleeveL = 104; /* usable sleeve length per side */
    const items = perSide.map(p => { const [c, hf, th] = plateInfo(p); return {p, c, h: Math.max(26, maxH * hf), th}; });
    const need = sum(items, x => x.th + 2);
    const k = need > sleeveL ? sleeveL / need : 1;
    let plates = '';
    let xr = 229, xl = 111;
    items.forEach(it => {
      const th = Math.max(2.5, it.th * k), gap = 2 * k;
      const y = cy - it.h / 2, rx = Math.min(3, th / 2);
      plates += `<rect class="pf-plate" x="${xr.toFixed(1)}" y="${y.toFixed(1)}" width="${th.toFixed(1)}" height="${it.h.toFixed(1)}" rx="${rx}" style="fill:${it.c}"/>`;
      plates += `<rect class="pf-plate" x="${(xl - th).toFixed(1)}" y="${y.toFixed(1)}" width="${th.toFixed(1)}" height="${it.h.toFixed(1)}" rx="${rx}" style="fill:${it.c}"/>`;
      xr += th + gap; xl -= th + gap;
    });
    return `<svg class="pf-barbell" viewBox="0 0 ${W} ${H}" role="img" aria-label="Barbell loading">
      <rect class="pf-steel" x="120" y="${cy - 3.5}" width="100" height="7" rx="2"/>
      <rect class="pf-steel" x="4" y="${cy - 7}" width="108" height="14" rx="3"/>
      <rect class="pf-steel" x="228" y="${cy - 7}" width="108" height="14" rx="3"/>
      <rect class="pf-collar" x="111" y="${cy - 15}" width="9" height="30" rx="2.5"/>
      <rect class="pf-collar" x="220" y="${cy - 15}" width="9" height="30" rx="2.5"/>
      ${plates}
    </svg>`;
  }
  function barOptions(){ return U.isLb() ? [45, 35, 25] : [20, 15, 10]; }
  function barSeg(act){
    const cur = U.barDisp();
    const opts = barOptions().map(v => ({v, l: v + ' ' + U.u}));
    if(!opts.some(o => Math.abs(o.v - cur) < 0.01)) opts.push({v: cur, l: F.n(cur, 2) + ' ' + U.u});
    const on = (opts.find(o => Math.abs(o.v - cur) < 0.01) || {}).v;
    return UI.seg(act, opts, on);
  }
  function platesOut(total){
    const bar = U.barDisp();
    const u = U.u;
    if(!isNum(total) || total <= 0){
      return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">Enter a total weight</div><div class="small muted">You get the plates for each side of a ${esc(F.n(bar, 2) + ' ' + u)} bar.</div></div>`;
    }
    const r = plateMath(total, bar, U.plates());
    if(r.below) return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">Less than the bar</div><div class="small muted">The empty bar weighs ${esc(F.n(bar, 2) + ' ' + u)}.</div></div>`;
    if(r.tooMany) return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">That is a lot of plates</div><div class="small muted">Try a smaller total.</div></div>`;
    const counts = {};
    r.perSide.forEach(p => { counts[p] = (counts[p] || 0) + 1; });
    const chips = Object.keys(counts).map(Number).sort((a, b) => b - a).map(p => `<span class="pf-pchip"><i style="background:${plateInfo(p)[0]}"></i><b class="num">${esc(F.n(p, 2))}</b>${counts[p] > 1 ? `<small>× ${counts[p]}</small>` : ''}</span>`).join('');
    let h = barbellSvg(r.perSide);
    h += `<div class="pf-pl-res">`;
    if(!r.perSide.length) h += `<div class="pf-pl-big">Just the bar</div><div class="small muted">No plates needed.</div>`;
    else h += `<div class="pf-pl-big num" id="pf-pl-side">Each side: ${esc(r.perSide.map(p => F.n(p, 2)).join(' + '))} ${esc(u)}</div><div class="pf-pchips">${chips}</div>`;
    h += `<div class="xsmall faint mt-2 num">Bar ${esc(F.n(bar, 2))} + 2 × ${esc(F.n(round2(sum(r.perSide)), 2))} = ${esc(F.n(r.loaded, 2) + ' ' + u)}</div>`;
    if(r.rem > 0.001){
      const up = round2(r.loaded + plateStep());
      h += `<div class="pf-warn" id="pf-pl-rem">${ic('warn', 16)}<span><b class="num">${esc(F.n(r.rem, 2) + ' ' + u)}</b> cannot be loaded with your plates. Closest: <span class="num">${esc(F.n(r.loaded, 2))}</span> or <span class="num">${esc(F.n(up, 2) + ' ' + u)}</span>.</span></div>`;
    }
    h += `</div>`;
    return h;
  }
  let plSheet = null;
  function openPlates(kg){
    const val = isNum(kg) && kg > 0 ? U.input(kg) : '';
    plSheet = UI.sheet({title:'Plate calculator', cls:'pf-sheet', onClose: () => { plSheet = null; }, body: `
      <div class="stepper pf-stepper">
        <button class="icon-btn" data-act="pf:plStep" data-d="-1" aria-label="Less">${ic('minus')}</button>
        <div class="input-suffix grow"><input class="input num" id="pf-pl-w" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${esc(F.n(U.barDisp(), 2))}" value="${esc(val)}" data-input="pf:plCalc" data-enter="pf:blur" aria-label="Total weight"><span>${esc(U.u)}</span></div>
        <button class="icon-btn" data-act="pf:plStep" data-d="1" aria-label="More">${ic('plus')}</button>
      </div>
      <div class="pf-lbl">Bar weight</div>
      <div id="pf-pl-bar">${barSeg('pf:plBar')}</div>
      <div id="pf-pl-out" class="pf-pl-out">${platesOut(parseNum(val))}</div>`});
  }
  function plRecalc(){
    if(!plSheet) return;
    const inp = $('#pf-pl-w', plSheet.el), out = $('#pf-pl-out', plSheet.el);
    if(inp && out) out.innerHTML = platesOut(parseNum(inp.value));
  }

  /* --- 1RM --- */
  let rmTab = 'pct';
  let rmSheet = null;
  const roundDisp = (v) => U.isLb() ? Math.round(v) : Math.round(v * 2) / 2;
  function rmOut(wDisp, reps){
    if(!isNum(wDisp) || wDisp <= 0 || !isNum(reps) || reps < 1){
      return `<div class="pf-ph">${ic('calc', 22)}<span>Enter a weight and the reps you did with it to estimate a one-rep max.</span></div>`;
    }
    reps = Math.round(reps);
    const e = Calc.e1rm(wDisp, Math.min(reps, 30));
    let h = `<div class="pf-rm-hero"><div class="pf-rm-k">Est. 1RM</div><div class="pf-rm-v num">${esc(F.n(roundDisp(e), 1))}<small>${esc(U.u)}</small></div>${reps > 12 ? '<div class="xsmall warn">Estimates are less accurate above 12 reps.</div>' : '<div class="xsmall faint">Epley formula · rounded for loading</div>'}</div>`;
    h += `<div id="pf-rm-tabs">${UI.seg('pf:rmTab', [{v:'pct', l:'Percentages'}, {v:'reps', l:'Rep targets'}], rmTab)}</div>`;
    let rows = '';
    if(rmTab === 'pct'){
      for(let p = 100; p >= 50; p -= 5) rows += `<div class="pf-tr${p === 100 ? ' hl' : ''}"><span>${p}%</span><b class="num">${esc(F.n(roundDisp(e * p / 100), 1) + ' ' + U.u)}</b></div>`;
    } else {
      for(let r = 1; r <= 12; r++) rows += `<div class="pf-tr${r === reps ? ' hl' : ''}"><span>${plural(r, 'rep')}</span><b class="num">${esc(F.n(roundDisp(Calc.weightFor(e, r)), 1) + ' ' + U.u)}</b></div>`;
    }
    h += `<div class="pf-table">${rows}</div>`;
    return h;
  }
  function openOneRM(kg, reps){
    rmSheet = UI.sheet({title:'1RM calculator', cls:'pf-sheet', onClose: () => { rmSheet = null; }, body: `
      <div class="pf-2col">
        ${UI.field('Weight', `<div class="input-suffix"><input class="input num" id="pf-rm-w" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="next" placeholder="0" value="${isNum(kg) && kg > 0 ? esc(U.input(kg)) : ''}" data-input="pf:rmCalc"><span>${esc(U.u)}</span></div>`)}
        ${UI.field('Reps', `<input class="input num" id="pf-rm-r" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="0" value="${isNum(reps) && reps > 0 ? esc(reps) : ''}" data-input="pf:rmCalc" data-enter="pf:blur">`)}
      </div>
      <div id="pf-rm-out">${rmOut(isNum(kg) ? U.toDisp(kg) : null, reps)}</div>`});
  }
  function rmRecalc(){
    if(!rmSheet) return;
    const w = parseNum(($('#pf-rm-w', rmSheet.el) || {}).value), r = parseNum(($('#pf-rm-r', rmSheet.el) || {}).value);
    const out = $('#pf-rm-out', rmSheet.el);
    if(out) out.innerHTML = rmOut(w, r);
  }

  /* --- warm-up --- */
  const BAR_EQ = {barbell:1, smith:1, ezbar:1, trapbar:1};
  const LOAD_EQ = {dumbbell:1, machine:1, cable:1, kettlebell:1, other:1, bodyweight:1};
  function barKgFor(eq){
    if(eq === 'smith') return 0;
    if(eq === 'ezbar') return U.isLb() ? 25 * LB : 10;
    if(eq === 'trapbar') return U.isLb() ? 55 * LB : 25;
    return isNum(S.settings.barKg) && S.settings.barKg > 0 ? S.settings.barKg : 20;
  }
  function warmup(exId, kg){
    if(!isNum(kg) || kg < 20) return [];
    const ex = Ex.get(exId);
    const t = ex.t || 'wr';
    if(t === 'bw' || t === 't' || t === 'cd') return [];
    const out = [], seen = new Set();
    const push = (wKg, r) => { const key = Math.round(wKg * 100); if(seen.has(key)) return; seen.add(key); out.push({w: Math.round(wKg * 1e6) / 1e6, r, k:'w'}); };
    if(BAR_EQ[ex.eq]){
      const barKg = barKgFor(ex.eq);
      const bar = U.toDisp(barKg) || 0;
      const work = U.toDisp(kg);
      const step = plateStep();
      if(barKg > 0 && kg > barKg + 1e-6) push(barKg, 10);
      [[0.4, 5], [0.6, 3], [0.8, 2]].forEach(([p, r]) => {
        const v = round2(bar + roundTo(work * p - bar, step));
        if(v <= bar + 1e-6 || v >= work - 1e-6) return;
        push(fromDisp(v), r);
      });
      return out;
    }
    if(LOAD_EQ[ex.eq]){
      const inc = Ex.inc(exId, kg) || 2.5;
      const incU = U.isLb() ? inc / LB : inc;
      const work = U.toDisp(kg);
      [[0.5, 10], [0.75, 5]].forEach(([p, r]) => {
        const v = round2(roundTo(work * p, incU > 0 ? incU : 1));
        if(v <= 0 || v >= work - 1e-6) return;
        push(fromDisp(v), r);
      });
      return out;
    }
    return [];
  }
  const WU_EQ = [{v:'squat_bb', l:'Barbell'}, {v:'bench_db', l:'Dumbbell'}, {v:'leg_press', l:'Machine'}, {v:'row_cable', l:'Cable'}];
  let wuEx = 'squat_bb';
  let wuSheet = null;
  function wuOut(wDisp){
    if(!isNum(wDisp) || wDisp <= 0) return `<div class="pf-ph">${ic('flame', 22)}<span>Enter your working weight to get a short warm-up ramp.</span></div>`;
    const kg = fromDisp(wDisp);
    const sets = warmup(wuEx, kg);
    const ex = Ex.get(wuEx);
    if(!sets.length) return `<div class="pf-ph">${ic('check', 22)}<span>${kg < 20 ? 'Light enough to skip a warm-up. A few easy reps first is plenty.' : 'No warm-up sets needed.'}</span></div>`;
    const isBar = !!BAR_EQ[ex.eq];
    const bar = U.toDisp(barKgFor(ex.eq)) || 0;
    let rows = sets.map((s, i) => {
      const d = U.toDisp(s.w);
      let sub;
      if(isBar){
        if(Math.abs(d - bar) < 0.01) sub = 'Empty bar';
        else { const r = plateMath(d, bar, U.plates()); sub = r && r.perSide.length ? 'Each side: ' + r.perSide.map(p => F.n(p, 2)).join(' + ') + ' ' + U.u : ''; }
      } else sub = Math.round(d / wDisp * 100) + '% of working weight';
      return `<div class="pf-wu-row"><span class="pf-wu-n">W${i + 1}</span><span class="grow"><b class="num">${esc(F.n(d, 2) + ' ' + U.u)} × ${s.r}</b><small>${esc(sub)}</small></span><span class="pf-wu-pct num">${Math.round(d / wDisp * 100)}%</span></div>`;
    }).join('');
    rows += `<div class="pf-wu-row work"><span class="pf-wu-n">${ic('dumbbell', 16)}</span><span class="grow"><b class="num">${esc(F.n(wDisp, 2) + ' ' + U.u)}</b><small>Your working sets</small></span><span class="pf-wu-pct num">100%</span></div>`;
    return `<div class="pf-wu-list">${rows}</div><p class="xsmall faint mt-3">Rest about a minute between warm-up sets. Warm-ups do not count toward records.</p>`;
  }
  function openWarmup(){
    wuSheet = UI.sheet({title:'Warm-up calculator', cls:'pf-sheet', onClose: () => { wuSheet = null; }, body: `
      ${UI.field('Working weight', `<div class="input-suffix"><input class="input num" id="pf-wu-w" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${U.isLb() ? '225' : '100'}" data-input="pf:wuCalc" data-enter="pf:blur"><span>${esc(U.u)}</span></div>`)}
      <div class="pf-lbl">Equipment</div>
      <div id="pf-wu-eq">${UI.seg('pf:wuEq', WU_EQ, wuEx)}</div>
      <div id="pf-wu-out" class="mt-4">${wuOut(null)}</div>`});
  }
  function wuRecalc(){
    if(!wuSheet) return;
    const out = $('#pf-wu-out', wuSheet.el);
    if(out) out.innerHTML = wuOut(parseNum(($('#pf-wu-w', wuSheet.el) || {}).value));
  }

  Object.assign(Tools, {
    plates(kg){ openPlates(kg); },
    warmup(exId, kg){ return safe(() => warmup(exId, kg), []); },
    oneRM(kg, reps){ openOneRM(kg, reps); },
  });

  /* ==================================================================
     DATA — import, reset, CSV, calendar file
     ================================================================== */
  let pending = null;
  async function importText(text){
    if(text == null) return;
    if(!String(text).trim()){ UI.toast('That backup is empty', {type:'err'}); return; }
    let parsed;
    try{ parsed = Store.parseImport(text); }
    catch(e){ await UI.alert({title:'This cannot be imported', msg: (e && e.message) || 'This does not look like a Gym Log backup.', icon:'warn'}); return; }
    if(parsed.kind === 'legacy' && !parsed.summary.sessions){ await UI.alert({title:'Nothing to import', msg:'This backup has no workouts in it.', icon:'info'}); return; }
    pending = parsed;
    const sm = parsed.summary || {};
    const range = sm.from ? (sm.from === sm.to ? D.full(sm.from) : D.fmt(sm.from, {month:'short', day:'numeric', year:'numeric'}) + ' – ' + D.fmt(sm.to, {month:'short', day:'numeric', year:'numeric'})) : 'No workouts';
    const kind = parsed.kind === 'legacy' ? 'Original Gym Log backup' : 'Gym Log backup';
    const stats = [[F.int(sm.sessions || 0), sm.sessions === 1 ? 'workout' : 'workouts']];
    if(parsed.kind === 'v2') stats.push([F.int(sm.templates || 0), sm.templates === 1 ? 'routine' : 'routines']);
    else stats.push(['4', 'day split']);
    UI.sheet({title:'Import backup', cls:'pf-sheet', onClose: () => { pending = null; }, body: `
      <div class="pf-imp">
        <div class="pf-imp-hd"><span class="pf-imp-ic">${ic(parsed.kind === 'legacy' ? 'history' : 'database')}</span><div class="grow"><b>${esc(kind)}</b><span class="num">${esc(range)}</span></div></div>
        <div class="pf-imp-stats">${stats.map(s => `<div><b class="num">${esc(s[0])}</b><span>${esc(s[1])}</span></div>`).join('')}</div>
        ${sm.future ? `<div class="pf-imp-safe pf-imp-warn">${ic('warn', 15)}<span>${esc(plural(sm.future, 'workout'))} in this backup ${sm.future === 1 ? 'is' : 'are'} dated in the future. Check your phone’s date, or delete ${sm.future === 1 ? 'it' : 'them'} from the log after importing.</span></div>` : ''}
        <button class="btn primary block lg" data-act="pf:impApply" data-mode="merge">${ic('layers')}Merge</button>
        <p class="pf-imp-note">Adds the workouts you do not have yet. Nothing on this phone is deleted.</p>
        <button class="btn danger block" data-act="pf:impApply" data-mode="replace">Replace everything</button>
        <p class="pf-imp-note">Deletes what is on this phone and uses the backup instead.</p>
        <div class="pf-imp-safe">${ic('shield', 15)}<span>A safety copy of your current data is saved first, so you can undo this under Backup and data.</span></div>
      </div>`});
  }
  async function applyImport(el, mode){
    const parsed = pending;
    if(!parsed) return;
    if(mode === 'replace'){
      const ok = await UI.confirm({title:'Replace everything?', msg:'All workouts, routines and settings on this phone will be replaced by the backup. A safety copy is kept so you can undo.', ok:'Replace', danger:true, icon:'warn'});
      if(!ok) return;
    }
    let res;
    try{ res = Store.applyImport(parsed, mode); }
    catch(e){
      /* expected failure (e.g. no safety copy could be written before Replace): say why, change nothing */
      await UI.alert({title: mode === 'replace' ? 'Nothing was replaced' : 'This backup could not be imported', msg: (e && e.message) || 'Your data was not changed.', icon:'warn'});
      return;
    }
    pending = null;
    try{ Theme.apply(); }catch(e){}
    if(S.sessions.length){ S.profile.onboarded = true; delete S.meta.onb; }
    scanCache = null;
    safe(() => markQuietly(), 0);
    safe(() => syncGoals(), false);
    Store.commit();
    const stored = Store.flush();
    const added = (res && res.added) || 0;
    const others = res ? (res.routines || 0) + (res.body || 0) + (res.goals || 0) + (res.own || 0) + (res.prefs || 0) : 0;
    const msg = mode === 'replace' ? 'Restored ' + plural(S.sessions.length, 'workout')
      : added ? 'Added ' + plural(added, 'workout') + (others ? ' and ' + plural(others, 'other entry', 'other entries') : '')
      : others ? 'Added ' + plural(others, 'entry', 'entries') + ' (routines, body log, goals or exercises); no new workouts'
      : 'Already up to date, nothing new to add';
    Router.tab('home');
    /* on a phone that is full the log is in the app but not stored: say that, not a success line */
    if(stored === false && Store.quotaHit) UI.toast('Storage is full, so this is not saved yet. Free some space under Backup and data.', {type:'err', ms:7000});
    else UI.toast(msg, {type:'ok', ms:3500});
  }
  function pasteSheet(){
    return UI.sheet({title:'Paste backup text', cls:'pf-sheet', body: `
      <p class="small muted mb-3">Paste the text you copied from a backup, or the contents of a backup file.</p>
      <textarea class="input mono pf-paste" id="pf-paste" placeholder="{&quot;app&quot;:&quot;gymlog&quot;, …}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>`,
      footer: `<button class="btn ghost" data-act="ui:close">Cancel</button><button class="btn primary" data-act="pf:pasteGo">Continue</button>`});
  }
  async function pickFile(){
    const text = await Files.pickText();
    if(text == null) return;
    await importText(text);
  }
  function importMenu(){
    return UI.choose({title:'Restore a backup', options:[
      {value:'file', label:'From a file', sub:'Choose a .json backup', icon:'folder'},
      {value:'paste', label:'Paste backup text', sub:'The text that Copy gives you', icon:'clipboard'},
    ]}).then(v => { if(v === 'file') pickFile(); else if(v === 'paste') pasteSheet(); });
  }

  /* --- reset --- */
  /* What the first version of the app kept in this browser. It belongs to the LIVE app: the preview build
     never looks at it and never offers to delete it (the preview only ever touches STORE_KEY-based keys). */
  const V1_KEYS = ['gymlog', 'gymlog_bonus', 'gymlog_variants', 'gymlog_draft', 'gymlog_theme', 'gymlog_named_v1', 'gymlog_v1_snapshot'];
  function v1Info(){
    const keys = [];
    let workouts = 0;
    if(CHANNEL !== 'live') return {keys, workouts};
    try{
      for(const k of V1_KEYS) if(localStorage.getItem(k) != null) keys.push(k);
      const raw = localStorage.getItem('gymlog');
      const o = raw ? JSON.parse(raw) : null;
      if(o && Array.isArray(o.sessions)) workouts = o.sessions.length;
    }catch(e){}
    return {keys, workouts};
  }
  let rsCtx = null;
  /* typed confirmation (+ the option to remove the original app's data) → {v1} | null */
  function resetSheet(){
    const v1 = v1Info();
    return new Promise((resolve) => {
      let result = null;
      const sh = UI.sheet({title:'Reset all data', cls:'pf-sheet pf-rs', onClose: () => { rsCtx = null; resolve(result); }, body: `
        <div class="pf-rs-hd"><span class="pf-rs-ic">${ic('trash')}</span><p>Every workout, routine, body log entry and setting on this phone will be deleted.</p></div>
        ${v1.keys.length ? `<div class="pf-rs-v1" id="pf-rs-v1">
          <span class="grow"><b>Also delete the original Gym Log data</b><small>${esc(v1.workouts ? plural(v1.workouts, 'workout') + ' from the first version of the app are still stored here.' : 'Data from the first version of the app is still stored here.')}</small></span>
          ${UI.switch('pf:resetV1', true)}
        </div>` : ''}
        <div class="field mt-4"><label for="pf-rs-in">Type DELETE to confirm</label>
          <input class="input" id="pf-rs-in" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="DELETE" data-input="pf:resetType" data-enter="pf:resetGo">
        </div>
        <div class="pf-imp-safe">${ic('shield', 15)}<span>A safety copy is saved first, so you can undo this under Backup and data.</span></div>`,
        footer: `<button class="btn ghost" data-act="ui:close">Cancel</button><button class="btn danger" data-act="pf:resetGo" id="pf-rs-go" disabled>${ic('trash')}Delete everything</button>`});
      rsCtx = {sh, done: (r) => { result = r; sh.close(); }};
    });
  }

  /* --- CSV --- */
  const KIND = {n:'Normal', w:'Warm-up', d:'Drop', f:'Failure'};
  function csvCell(v, text){
    if(v == null) return '';
    let s = String(v);
    if(text && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if(/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }
  function buildCSV(){
    const head = ['Date', 'Time', 'Workout', 'Exercise', 'Set', 'Type', 'Weight (' + U.u + ')', 'Reps', 'Time (s)', 'Distance (' + U.distLabel() + ')', 'RPE'];
    const rows = [head.map(x => csvCell(x)).join(',')];
    let n = 0;
    for(const s of Calc.sessions()){
      const time = isNum(s.start) ? hhmm(s.start) : '';
      for(const e of (s.ex || [])){
        const t = Ex.type(e.exId);
        const lifts = t === 'wr' || t === 'bw';
        (e.sets || []).forEach((st, i) => {
          n++;
          rows.push([
            csvCell(s.date), csvCell(time), csvCell(s.name || 'Workout', true), csvCell(Ex.name(e.exId), true), i + 1, KIND[st.k] || 'Normal',
            lifts && isNum(st.w) ? U.toDisp(st.w) : '',
            lifts && isNum(st.r) ? st.r : '',
            isNum(st.t) && st.t > 0 ? Math.round(st.t) : '',
            isNum(st.d) && st.d > 0 ? U.distDisp(st.d) : '',
            isNum(st.rpe) ? st.rpe : '',
          ].join(','));
        });
      }
    }
    return {text: '\ufeff' + rows.join('\r\n') + '\r\n', sets: n};
  }

  /* --- ICS --- */
  const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const icsEsc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  function icsFold(line){
    const enc = (typeof TextEncoder !== 'undefined') ? new TextEncoder() : null;
    const out = []; let cur = '', bytes = 0;
    for(const ch of line){
      const b = enc ? enc.encode(ch).length : 1;
      if(bytes + b > 74){ out.push(cur); cur = ' ' + ch; bytes = 1 + b; }
      else { cur += ch; bytes += b; }
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function buildICS(hh, mm){
    const now = new Date();
    const stamp = now.getUTCFullYear() + pad2(now.getUTCMonth() + 1) + pad2(now.getUTCDate()) + 'T' + pad2(now.getUTCHours()) + pad2(now.getUTCMinutes()) + pad2(now.getUTCSeconds()) + 'Z';
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gym Log//Workout schedule//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc(APP_NAME)];
    const today = D.today();
    let n = 0;
    for(let i = 0; i < 7; i++){
      const dow = ((S.settings.weekStart === 0 ? 0 : 1) + i) % 7;
      const t = Tpl.get((S.plan.week || {})[String(dow)]);
      if(!t) continue;
      let first = today;
      while(D.dow(first) !== dow) first = D.add(first, 1);
      const desc = (t.light ? 'Optional light session · ' : '') + safe(() => Tpl.summary(t), '') + ' · ' + APP_NAME;
      lines.push('BEGIN:VEVENT', 'UID:gymlog-' + slug(t.id) + '-' + dow + '@gymlog.local', 'DTSTAMP:' + stamp,
        'DTSTART:' + first.replace(/-/g, '') + 'T' + pad2(hh) + pad2(mm) + '00', 'DURATION:PT60M',
        'RRULE:FREQ=WEEKLY;BYDAY=' + BYDAY[dow], 'SUMMARY:' + icsEsc(t.name || 'Workout'), 'DESCRIPTION:' + icsEsc(desc), 'TRANSP:OPAQUE', 'END:VEVENT');
      n++;
    }
    lines.push('END:VCALENDAR');
    return {text: lines.map(icsFold).join('\r\n') + '\r\n', events: n};
  }

  /* ==================================================================
     ROUTE: onboarding (full screen) — three short steps
       1  the forest idea, your name, workouts a week
       2  where you train, units, what you have at home
       3  a program, or start empty
     Every step is its own history entry (Router.go('onboarding', {step})) so
     the phone's Back button walks back through the steps. First-run answers
     and the step live in S.meta.onb, so a reload resumes at the same step.
     A re-run from Me keeps its answers in memory (keyed by a flow id).
     Units and the home kit are saved as they are changed, like on Me.
     ================================================================== */
  const OB_LAST = 3;
  let ob = null;          /* answers of the flow on screen: {name, days, where:'gym'|'home', prog: id|'none'|null, step} */
  let obStep = 1;         /* step on screen */
  let obParams = {};      /* route params on screen */
  let obRerun = null;     /* re-run answers {flow, …} */
  let obBooted = false;   /* the resume-after-reload check has run */
  let obLast = -1;        /* last rendered step → slide direction */
  let obScene = null;     /* the small forest on step 1 */
  const isRerun = (params) => !!(params && params.rerun);
  const homeish = (w) => w === 'home' || w === 'bodyweight';
  /* A new log starts with a home kit in round kilos. Someone who counts in pounds gets round pounds instead:
     first run only, and only while the list is still the untouched default. */
  const KIT_KG = [8, 12, 16], KIT_LB = [15, 25, 35];
  function obKitUnits(){
    if(isRerun(obParams) || S.sessions.length) return false;
    const k = Kit.home();
    const same = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 0.02);
    const lbKg = KIT_LB.map(x => x * LB);
    if(!same(k.db, U.isLb() ? KIT_KG : lbKg)) return false;
    k.db = (U.isLb() ? lbKg : KIT_KG).slice();
    S.profile.homeKit = k;
    return true;
  }
  function obClean(o){
    o = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    const days = Math.round(Number(o.days));
    return {
      name: typeof o.name === 'string' ? o.name.slice(0, 40) : '',
      days: isNum(days) && days >= 1 && days <= 7 ? days : tgt(),
      where: homeish(o.where) ? 'home' : 'gym',
      prog: typeof o.prog === 'string' ? o.prog : null,
      step: clamp(Math.round(Number(o.step)) || 1, 1, OB_LAST),
    };
  }
  function obFromProfile(flow){
    const p = S.profile || {};
    const o = obClean({name: nameOf(), days: p.weeklyTarget, where: p.where, step: 1});
    o.flow = flow;
    return o;
  }
  /* the answers object for a route's params */
  function obData(params){
    if(isRerun(params)){
      if(!obRerun || obRerun.flow !== params.flow) obRerun = obFromProfile(params.flow);
      return obRerun;
    }
    S.meta.onb = obClean(S.meta.onb);
    return S.meta.onb;
  }
  function obStepFor(params){
    const s = params && params.step != null ? Math.round(Number(params.step)) : 1;
    return clamp(isNum(s) ? s : 1, 1, OB_LAST);
  }
  /* persist first-run answers (debounced save; flushed on pagehide) */
  function obSave(){ if(!isRerun(obParams)) Store.commit(); }

  /* ---- programs ---- */
  const progs = () => (typeof PROGRAMS !== 'undefined' && Array.isArray(PROGRAMS)) ? PROGRAMS.filter(p => p && p.id && Array.isArray(p.days)) : [];
  const progById = (id) => progs().find(p => p.id === id) || null;
  /* the programs that fit the place, the suggested one first */
  function obProgs(){
    const home = ob.where === 'home';
    const list = progs().filter(p => homeish(p.where) === home);
    const rec = obRecommend(list);
    return list.slice().sort((a, b) => (b.id === rec) - (a.id === rec));
  }
  function obRecommend(list){
    const has = (id) => (list || progs()).some(p => p.id === id);
    const first = (...ids) => ids.find(has) || null;
    if(ob.where === 'home'){ const k = Kit.home(); return (k.db.length || k.kb.length) ? first('home3', 'bw3') : first('bw3', 'home3'); }
    const d = ob.days || 3;
    return d >= 5 ? first('ppl', 'ul4', 'fb3') : d === 4 ? first('ul4', 'ppl', 'fb3') : first('fb3', 'fw3', 'str5');
  }
  /* what is picked on step 3: a program id or 'none' */
  function obPick(){
    if(ob.prog === 'none' || (ob.prog && obProgs().some(p => p.id === ob.prog))) return ob.prog;
    if(isRerun(obParams) && S.templates.length) return 'none';
    return obRecommend(obProgs()) || 'none';
  }
  /* fixed weekdays a week-mode program schedules (null for a rotation) */
  const schedDays = (p) => (p.mode || 'week') === 'week' && Array.isArray(p.schedule) && p.schedule.length ? p.schedule.length : null;
  /* weekly target: never more than a week-mode plan schedules; rotations take the days picked */
  function obTarget(p){
    const days = ob.days || (p && p.perWeek) || tgt();
    const sd = p ? schedDays(p) : null;
    return sd ? Math.min(days, sd) : days;
  }

  function obHead(title, sub){ return `<div class="pf-ob-k">Step ${obStep} of ${OB_LAST}</div><h2 class="pf-ob-h">${esc(title)}</h2>${sub ? `<p class="pf-ob-p">${esc(sub)}</p>` : ''}`; }
  function obStepHtml(){
    const rr = isRerun(obParams);
    if(obStep === 1){
      const d = ob.days;
      /* preview, first launch, and the real log could not be copied: say so here instead of opening empty without a word */
      const lost = (!rr && CHANNEL === 'preview' && !(S.meta && S.meta.preview) && !S.sessions.length) ? safe(() => Store.liveState(), 'ok') : 'ok';
      const note = lost === 'ok' ? '' : `<p class="pf-ob-note" role="note">${ic('info', 17)}<span><b>${lost === 'missing' ? 'Your log was not found in this browser' : 'Your log could not be read from here'}</b>, so this preview starts empty. To try it with your own workouts, export a backup in the app (Profile, then Backup &amp; data) and tap <b>Restore a backup</b> below.${IS_IOS ? ' On an iPhone, a Home Screen app and Safari each keep their own log.' : ''}</span></p>`;
      return `<div class="pf-ob-art${note ? ' pf-ob-art-sm' : ''}" id="pf-ob-art" aria-hidden="true"></div>
        <h1 class="pf-ob-title">${rr ? 'Your forest so far' : 'Every workout grows a forest'}</h1>
        <p class="pf-ob-lead">${rr ? 'Change what you like. Nothing you have logged is touched.' : 'An oak that grows as you train, a tree for each week, and a log that stays on this phone.'}</p>${note}
        <div class="field"><label for="pf-ob-name">Your name <span class="pf-opt">optional</span></label>
          <input class="input" id="pf-ob-name" type="text" maxlength="40" autocomplete="given-name" autocapitalize="words" enterkeyhint="done" placeholder="First name" value="${esc(ob.name)}" data-input="pf:obName" data-enter="pf:blur">
        </div>
        <div class="pf-ob-days">
          <div class="grow"><div class="pf-ob-days-t">Workouts a week</div><div class="pf-ob-days-s">A week on target grows a full tree</div></div>
          <span class="pf-stp">
            <button class="pf-stp-b" data-act="pf:obDays" data-d="-1" aria-label="One fewer"${d <= 1 ? ' disabled' : ''}>${ic('minus')}</button>
            <b class="num" id="pf-ob-days-v">${d}</b>
            <button class="pf-stp-b" data-act="pf:obDays" data-d="1" aria-label="One more"${d >= 7 ? ' disabled' : ''}>${ic('plus')}</button>
          </span>
        </div>`;
    }
    if(obStep === 2){
      const opt = (v, l, s, icon) => `<button class="pf-ob-where${ob.where === v ? ' on' : ''}" data-act="pf:obPick" data-f="where" data-v="${v}" aria-pressed="${ob.where === v}"><span class="pf-ob-ic">${ic(icon)}</span><b>${l}</b><small>${s}</small></button>`;
      return obHead('Where do you train?', 'Pick the place you train most.') + `
        <div class="pf-ob-wheres">${opt('gym', 'At a gym', 'Bars, machines, cables', 'dumbbell')}${opt('home', 'At home', 'With what you have', 'home')}</div>
        <div class="pf-ob-sub">
          <div class="grow"><div class="pf-ob-sub-t">At home I have</div><div class="pf-ob-sub-s">For the days you train at home</div></div>
          <span id="pf-ob-units">${UI.seg('pf:obUnits', [{v:'kg', l:'kg'}, {v:'lb', l:'lb'}], U.u)}</span>
        </div>
        ${kitHtml()}`;
    }
    const pick = obPick();
    const rec = obRecommend(obProgs());
    const card = (v, title, sub, desc, tag) => `<button class="pf-ob-opt${pick === v ? ' on' : ''}" data-act="pf:obPick" data-f="prog" data-v="${esc(v)}" aria-pressed="${pick === v}">
        <span class="pf-ob-ck">${ic('check', 14)}</span>
        <span class="pf-ob-ct"><b>${esc(title)}${tag ? ` <span class="tag accent">${esc(tag)}</span>` : ''}</b><span>${esc(sub)}</span>${desc ? `<span class="pf-ob-desc">${esc(desc)}</span>` : ''}</span>
      </button>`;
    const keep = rr && S.templates.length;
    return obHead('Pick a program', ob.where === 'home' ? 'These work at home. You can change or rebuild everything later in Train.' : 'You can change or rebuild everything later in Train.') + `
      <div class="pf-ob-opts">
        ${obProgs().map(p => card(p.id, p.name, p.short || '', (S.templates.some(t => t.prog === p.id) ? 'Already in your routines: it will not be added twice. ' : '') + (p.desc || ''), p.id === rec ? 'Suggested' : '')).join('')}
        ${card('none', keep ? 'Keep my routines' : 'Start empty', keep ? 'Change nothing in Train' : 'Build your own routines in Train', '', '')}
      </div>`;
  }
  function obTopHtml(){
    const rr = isRerun(obParams);
    const left = rr ? `<button class="icon-btn" data-act="pf:obClose" aria-label="Close setup">${ic('x')}</button>` : '<span class="pf-ob-sp"></span>';
    const dots = `<div class="pf-dots" role="img" aria-label="Step ${obStep} of ${OB_LAST}">${Array.from({length: OB_LAST}, (_, i) => `<i class="${i + 1 === obStep ? 'on' : i + 1 < obStep ? 'done' : ''}"></i>`).join('')}</div>`;
    const right = !rr ? `<button class="link-btn pf-ob-skip" data-act="pf:obSkip">Skip</button>` : '<span class="pf-ob-sp"></span>';
    return left + dots + right;
  }
  function obFooterHtml(){
    const rr = isRerun(obParams);
    if(obStep === 1){
      const tip = (!rr && IS_IOS && !safe(() => Install.standalone(), true)) ? `<button class="link-btn pf-ob-tip" data-act="pf:install">${ic('phone', 14)}Tip: add it to your Home Screen first</button>` : '';
      return `<button class="btn primary lg block" data-act="pf:obNext">Continue${ic('arrow-r')}</button>
        ${rr ? '' : `<button class="btn ghost block" data-act="pf:obRestore">${ic('upload')}Restore a backup</button>`}${tip}`;
    }
    return `<div class="pf-ob-row">
      <button class="btn outline lg pf-ob-back" data-act="pf:obBack" aria-label="Back">${ic('back')}</button>
      ${obStep === OB_LAST ? `<button class="btn primary lg grow" data-act="pf:obFinish">${ic('check')}Finish</button>` : `<button class="btn primary lg grow" data-act="pf:obNext">Continue</button>`}
    </div>`;
  }
  function renderOnboarding(params){
    obParams = params || {};
    ob = obData(obParams);
    obStep = obStepFor(obParams);
    if(obStep === 2 && obKitUnits()) setTimeout(() => Store.commit(), 0);
    const dir = obLast < 0 || obLast === obStep ? 0 : obStep < obLast ? -1 : 1;
    obLast = obStep;
    return `<div class="pf-ob s${obStep}" id="pf-ob">
      <div class="pf-ob-top" id="pf-ob-top">${obTopHtml()}</div>
      <div class="pf-ob-body" id="pf-ob-body"><div class="pf-ob-step${dir < 0 ? ' back' : dir === 0 ? ' still' : ''}">${obStepHtml()}</div></div>
      <div class="pf-ob-ft"><div class="pf-ob-ft-in" id="pf-ob-ft">${obFooterHtml()}</div></div>
    </div>`;
  }
  /* a picture of the idea on step 1: a few months of training (the owner's own forest when setup is run again) */
  function obSceneOpts(){
    if(isRerun(obParams) && S.sessions.length) return Grove.opts({});
    const cur = D.weekStart(D.today());
    const wk = (i, stage, bloom) => ({key: D.add(cur, -7 * i), stage, full: stage === 4, bloom: bloom || 0, current: i === 0});
    return Grove.opts({level: 5, weeks: [wk(5, 4, 2), wk(4, 3), wk(3, 4), wk(2, 4, 1), wk(1, 2), wk(0, 3)], wildlife: ['robin', 'squirrel', 'hare', 'fox']});
  }
  function mountOnboarding(){
    /* remember the step on screen (also when the system Back button changed it) */
    if(!isRerun(obParams) && obBooted && ob && ob.step !== obStep){ ob.step = obStep; Store.commit(); }
    const host = $('#pf-ob-art');
    if(!host) return;
    try{
      if(typeof Forest === 'undefined' || !Forest || typeof Forest.mount !== 'function') throw new Error('no forest');
      obScene = Forest.mount(host, obSceneOpts());
    }catch(e){ obScene = null; host.classList.add('pf-ob-art-none'); host.innerHTML = ic('trees', 44); }
  }
  function unmountOnboarding(){
    if(obScene){ try{ obScene.destroy(); }catch(e){} obScene = null; }
  }
  function obGo(step){
    if(isRerun(obParams)) Router.go('onboarding', {rerun: true, flow: obParams.flow, step});
    else { ob.step = step; Store.commit(); Router.go('onboarding', {step}); }
  }
  /* leave a re-run: back to wherever it was opened from */
  function obExit(){
    const rs = Router.routes();
    let k = 0;
    for(let i = rs.length - 1; i >= 1 && rs[i].name === 'onboarding'; i--) k++;
    if(!k || k >= rs.length) Router.tab('profile');
    else for(let i = 0; i < k; i++) Router.back();
    obRerun = null; obLast = -1;
  }
  /* skip = leave setup now: keep what was answered, add no program */
  function obFinish(skip){
    const rr = isRerun(obParams);
    /* A first screen that should not have been there (the phone handed over nothing at launch): look once more
       before anything is added. When the log turns up it is taken as it is, and setup adds nothing to it. */
    if(!rr){
      if(Store._unread){ try{ Store.flush(); }catch(e){ logError(e, 'profile.obFinish.look'); } }
      if(S.profile.onboarded){         /* the log is here (found just now, or a moment ago while this screen was still up) */
        obRerun = null; obLast = -1;
        try{ if(Router.cur() && Router.cur().name === 'onboarding') Router.tab('home'); }catch(e){}
        return;
      }
    }
    const p = S.profile;
    const nm = String(ob.name || '').trim().slice(0, 40);
    if(nm) p.name = nm;
    if(ob.where === 'home'){ const k = Kit.home(); p.where = (k.db.length || k.kb.length || k.bands || k.pullup) ? 'home' : 'bodyweight'; }
    else if(p.where !== 'basic') p.where = 'gym';
    let added = 0, planName = '', target = ob.days || null;
    const pick = skip ? 'none' : obPick();
    const prog = pick !== 'none' ? progById(pick) : null;
    if(prog){
      planName = prog.name;
      const existing = S.templates.filter(t => t.prog === prog.id && !t.archived).sort((a, b) => (a.created || 0) - (b.created || 0));
      if(existing.length){
        /* never add a program twice: the routines that are already here become the plan */
        const ids = existing.slice(0, Math.max(1, (prog.days || []).length || existing.length)).map(t => t.id);
        S.plan = {mode: prog.mode || 'week', name: prog.name, week: {}, order: []};
        if((prog.mode || 'week') === 'week' && Array.isArray(prog.schedule)) prog.schedule.forEach((dow, i) => { if(ids[i]) S.plan.week[String(dow)] = ids[i]; });
        else S.plan.order = ids;
      } else {
        added = safe(() => Tpl.addProgram(prog.id, true), []).length;
      }
      target = obTarget(prog);
    }
    if(target) p.weeklyTarget = clamp(target, 1, 7);
    p.onboarded = true;
    delete S.meta.onb;
    Store.commit();
    obRerun = null; obLast = -1;
    Router.tab('home');
    const cut = !!(prog && ob.days && target < ob.days);
    if(prog) UI.toast((added ? planName + ' added' : 'Plan set: ' + planName) + (cut ? ' · weekly target ' + target : ''), {type:'ok', ms:3200});
    else if(rr) UI.toast('Setup updated', {type:'ok'});
    else if(!skip) UI.toast('All set' + (nm ? ', ' + nm : ''), {type:'ok'});
  }

  /* ==================================================================
     REGISTRATION
     ================================================================== */
  Object.keys(PAGE).forEach(name => Router.register(name, {tab:'profile', render: renderMe, mount(root, params){ mountMe(PAGE[name] || (params && params.sec) || null); }}));
  Router.register('onboarding', {tab:null, full:true, hideResume:true, render: renderOnboarding, mount: mountOnboarding, unmount: unmountOnboarding});

  function scheduleRefresh(){
    if(refreshTimer) return;
    const tick = () => {
      refreshTimer = null;
      const c = Router.cur();
      if(!c || !MINE.has(c.name) || lastRev === Store.rev) return;
      if(Router.overlays().length || typing() || document.querySelector('.celebrate')){ refreshTimer = setTimeout(tick, 400); return; }
      Router.refresh();
    };
    refreshTimer = setTimeout(tick, 40);
  }
  Store.on(() => { const c = Router.cur(); if(c && MINE.has(c.name)) scheduleRefresh(); });
  Theme.on(() => { if(obScene){ try{ obScene.update(obSceneOpts()); }catch(e){} } });

  /* reloaded mid-setup: rebuild the step history so the user lands on the same step and Back still works */
  App._afterBoot.push(() => {
    const c = Router.cur();
    const resume = c && c.name === 'onboarding' && !isRerun(c.params) && Router.routes().length === 1 && !S.profile.onboarded && S.meta.onb;
    const to = resume ? obClean(S.meta.onb).step : 1;
    obBooted = true;
    for(let s = 2; s <= to; s++) Router.go('onboarding', {step: s}, {anim: s === to ? 'fade' : 'none'});
  });
  /* first run on a log that already earned animals (the owner's copied history, the demo data): mark them, say nothing */
  App._afterBoot.push(() => {
    let changed = safe(() => markQuietly(), 0) > 0;
    if(safe(() => syncGoals(), false)) changed = true;
    if(changed) Store.commit();
  });

  /* ==================================================================
     ACTIONS
     ================================================================== */
  /* after a change that moves the weekly counts (target, week start, rest-day rule): animals the log has now
     earned are marked, never announced */
  function settle(){ scanCache = null; safe(() => markQuietly(), 0); }

  Act.on({
    'pf:blur': (el) => el.blur(),
    'pf:install': () => Install.guide(),
    'pf:editName': async () => {
      const v = await UI.prompt({title:'Your name', msg:'Shown here and on the forest screen.', value: nameOf(), placeholder:'First name', maxlength:40, ok:'Save'});
      if(v == null) return;
      S.profile.name = String(v).trim().slice(0, 40);
      commit();
      refreshSec('top');
    },
    'pf:animal': (el) => {
      selAnimal = el.dataset.id;
      const list = animalRows();
      $$('.pf-an').forEach(b => { const on = b.dataset.id === selAnimal; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', String(on)); });
      const note = $('#pf-an-note');
      if(note) note.innerHTML = animalNote(list.find(a => a.id === selAnimal));
      haptic(6);
    },

    /* goals */
    'pf:target': (el) => {
      const v = clamp(tgt() + (+el.dataset.d || 0), 1, 7);
      if(v === S.profile.weeklyTarget) return;
      S.profile.weeklyTarget = v;
      settle();
      commit();
      haptic(8);
      refreshSec('goals');
      refreshSec('top');
    },
    'pf:bwOpen': () => {
      const g = bwGoal(), cur = latestBw(), b = bwBlock();
      UI.sheet({title:'Bodyweight goal', cls:'pf-sheet', body: `
        <div class="field"><label for="pf-bw">Target weight</label>
          <div class="input-suffix"><input class="input num" id="pf-bw" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${cur ? esc(U.num(cur.w)) : (U.isLb() ? '175' : '78')}" value="${g ? esc(U.input(g.target)) : ''}" data-enter="pf:bwSave"><span>${esc(U.u)}</span></div>
        </div>
        <p class="pf-bw-st">${esc(b.line)}</p>
        ${b.bar}
        <button class="btn tinted block mt-4" data-act="pf:logBw">${ic('plus')}Log today’s weight</button>`,
        footer: `${g ? `<button class="btn ghost" data-act="pf:bwClear">Remove goal</button>` : `<button class="btn ghost" data-act="ui:close">Cancel</button>`}<button class="btn primary" data-act="pf:bwSave">Save</button>`});
    },
    'pf:bwSave': (el) => {
      const sh = UI._ovFor(el);
      const inp = sh && $('#pf-bw', sh.el);
      const raw = String((inp && inp.value) || '').trim();
      const g = bwGoal();
      if(!raw){ if(inp) inp.focus(); UI.toast('Enter a target weight', {type:'err'}); return; }
      const kg = U.toKg(raw);
      if(kg == null || kg < 20 || kg > 400){ UI.toast('Enter a weight between ' + U.fmt(20, 0) + ' and ' + U.fmt(400, 0), {type:'err'}); return; }
      if(!Array.isArray(S.goals)) S.goals = [];
      /* stored exactly as converted (rounding the kg value made 180 lb come back as 180.01) */
      if(g && !g.doneAt) g.target = kg;
      else S.goals.push({id: uid('g_'), type:'bw', target: kg, created: Date.now()});
      commit();
      blurActive();
      if(sh) sh.close();
      refreshSec('goals');
      UI.toast('Weight goal set: ' + U.fmt(kg), {type:'ok'});
    },
    'pf:bwClear': (el) => {
      const g = bwGoal();
      const sh = UI._ovFor(el);
      if(sh) sh.close();
      if(!g) return;
      const before = S.goals.slice();
      S.goals = S.goals.filter(x => x !== g);
      commit();
      refreshSec('goals');
      UI.toast('Weight goal removed', {action:{label:'Undo', fn: () => { S.goals = before; commit(); refreshSec('goals'); }}});
    },
    'pf:logBw': (el) => { const sh = UI._ovFor(el); if(sh) sh.close(); setTimeout(() => BodyUI.logWeight(), 140); },
    'pf:liftAdd': async () => {
      let ids = [];
      try{ ids = await ExUI.pick({title:'Choose a lift', multi:false}) || []; }catch(e){ logError(e, 'pf.pick'); }
      const exId = ids && ids[0];
      if(!exId) return;
      if(Ex.type(exId) !== 'wr'){ UI.toast('Pick a weighted exercise for a lift goal', {type:'err'}); return; }
      const existing = liftGoals().find(g => g.exId === exId && !g.doneAt);
      if(existing){ editLift(existing); return; }
      addLift(exId);
    },
    /* a goal that was reached stays as a record; its row adds the next one for the same lift */
    'pf:liftNew': (el) => { const g = liftGoals().find(x => x.id === el.dataset.id); if(g) addLift(g.exId); },
    'pf:liftEdit': (el) => { const g = liftGoals().find(x => x.id === el.dataset.id); if(g) editLift(g); },
    'pf:liftDel': (el) => {
      const g = (S.goals || []).find(x => x && x.id === el.dataset.id);
      if(!g) return;
      const before = S.goals.slice();
      S.goals = S.goals.filter(x => x !== g);
      commit();
      refreshSec('goals');
      UI.toast('Goal removed', {action:{label:'Undo', fn: () => { S.goals = before; commit(); refreshSec('goals'); }}});
    },

    /* home kit */
    'pf:kitSw': (el) => {
      const k = el.dataset.k;
      if(!['pullup', 'bench', 'bands'].includes(k)) return;
      S.profile.homeKit = Object.assign(Kit.home(), {[k]: !!el.checked});
      commit();
      const lab = $('#pf-kit-label'); if(lab) lab.textContent = Kit.label();
      haptic(6);
    },
    'pf:kitAdd': async (el) => {
      const key = el.dataset.k === 'kb' ? 'kb' : 'db';
      const what = key === 'kb' ? 'kettlebell' : 'dumbbell';
      const v = await UI.prompt({title:'Add a ' + what, msg:'The weight of one ' + what + ', in ' + U.u + '.', inputmode:'decimal', placeholder: U.isLb() ? '25' : '10', ok:'Add'});
      if(v == null) return;
      const kg = U.toKg(v);
      if(kg == null || kg <= 0 || kg > 200){ UI.toast('Enter a weight up to ' + U.fmt(200, 0), {type:'err'}); return; }
      const kit = Kit.home();
      if(kit[key].some(x => Math.abs(x - kg) < 0.05)){ UI.toast('That one is already on the list'); return; }
      kit[key] = kit[key].concat([Math.round(kg * 1e4) / 1e4]).sort((a, b) => a - b);
      S.profile.homeKit = kit;
      commit();
      patchKit();
    },
    'pf:kitDel': (el) => {
      const key = el.dataset.k === 'kb' ? 'kb' : 'db';
      const w = Number(el.dataset.w);
      const before = Kit.home(), kit = Kit.home();
      kit[key] = kit[key].filter(x => Math.abs(x - w) > 1e-6);
      if(kit[key].length === before[key].length) return;
      S.profile.homeKit = kit;
      commit();
      patchKit();
      UI.toast('Removed ' + U.fmt(w), {action:{label:'Undo', fn: () => { S.profile.homeKit = before; commit(); patchKit(); }}});
    },

    /* tools */
    'pf:toolPlates': () => openPlates(null),
    'pf:toolRM': () => openOneRM(),
    'pf:toolWarmup': () => openWarmup(),
    'pf:plCalc': () => plRecalc(),
    'pf:plStep': (el) => {
      if(!plSheet) return;
      const inp = $('#pf-pl-w', plSheet.el); if(!inp) return;
      const step = plateStep(), bar = U.barDisp();
      const cur = parseNum(inp.value);
      let v = isNum(cur) ? cur + (+el.dataset.d || 0) * step : bar + ((+el.dataset.d || 0) > 0 ? step : 0);
      v = Math.max(bar, round2(v));
      inp.value = String(v);
      plRecalc();
    },
    'pf:plBar': (el) => {
      const v = parseNum(el.dataset.v);
      if(!isNum(v) || v < 0) return;
      S.settings.barKg = fromDisp(v);
      commit();
      if(plSheet){ const b = $('#pf-pl-bar', plSheet.el); if(b) b.innerHTML = barSeg('pf:plBar'); plRecalc(); }
      if(MINE.has((Router.cur() || {}).name)) refreshSec('settings');
    },
    'pf:rmCalc': () => rmRecalc(),
    'pf:rmTab': (el) => { rmTab = el.dataset.v === 'reps' ? 'reps' : 'pct'; rmRecalc(); },
    'pf:wuCalc': () => wuRecalc(),
    'pf:wuEq': (el) => {
      wuEx = el.dataset.v;
      if(wuSheet){ const s = $('#pf-wu-eq', wuSheet.el); if(s) s.innerHTML = UI.seg('pf:wuEq', WU_EQ, wuEx); wuRecalc(); }
    },

    /* settings */
    'pf:set': (el) => {
      const k = el.dataset.k;
      if(!['autoRest', 'sound', 'vibrate', 'keepAwake', 'showRPE', 'bonusCounts'].includes(k)) return;
      S.settings[k] = !!el.checked;
      if(k === 'bonusCounts') settle();
      commit();
      if(k === 'sound' && el.checked) Fx.beep('tick');
      if(k === 'vibrate' && el.checked) Fx.vibe(30);
      if(k === 'keepAwake'){ try{ if(el.checked && S.active) Wake.on(); else if(!el.checked) Wake.off(); }catch(e){} }
      if(k === 'bonusCounts'){ refreshSec('goals'); refreshSec('top'); }
    },
    'pf:units': (el) => {
      const v = el.dataset.v === 'lb' ? 'lb' : 'kg';
      if(v === S.settings.units) return;
      S.settings.barKg = convertBar(v);
      S.settings.units = v;
      Store.commit();
      Router.refresh();
      UI.toast('Showing weights in ' + v, {type:'ok'});
    },
    'pf:look': (el) => {
      const want = el.dataset.v;
      /* "Fixed" starts from what is on screen right now, so nothing jumps */
      const v = want === 'sun' || want === 'system' ? want : (PHASES.includes(S.settings.theme) ? S.settings.theme : Theme.phase);
      if(v === S.settings.theme) return;
      S.settings.theme = v;
      Theme.apply({fade: true, force: true});
      commit();
      refreshSec('settings');
    },
    'pf:theme': (el) => {
      const v = THEME_MODES.includes(el.dataset.v) ? el.dataset.v : 'sun';
      if(v === S.settings.theme) return;
      S.settings.theme = v;
      Theme.apply({fade: true, force: true});
      commit();
      refreshSec('settings');
    },
    'pf:accent': (el) => {
      const v = el.dataset.v;
      if(!SEASONS.some(a => a.id === v) || v === S.settings.accent) return;
      S.settings.accent = v;
      Theme.apply({force: true});
      commit();
      refreshSec('settings');
    },
    'pf:prog': (el) => { const v = el.dataset.v === 'all' ? 'all' : 'top'; if(v === S.settings.progression) return; S.settings.progression = v; commit(); refreshSec('settings'); },
    'pf:week': (el) => {
      const v = el.dataset.v === '0' ? 0 : 1;
      if(v === S.settings.weekStart) return;
      S.settings.weekStart = v;
      settle();
      commit();
      refreshSec('settings'); refreshSec('goals'); refreshSec('top');
    },
    'pf:rest': async () => {
      const cur = isNum(S.settings.restSec) ? S.settings.restSec : 90;
      const opts = REST_OPTS.slice();
      if(!opts.includes(cur)) opts.push(cur), opts.sort((a, b) => a - b);
      const v = await UI.choose({title:'Default rest', value: cur, options: opts.map(s => ({value: s, label: F.rest(s), sub: s === 90 ? 'A good default for most lifts' : s === 180 ? 'Heavy compound lifts' : s === 60 ? 'Isolation and light work' : ''}))});
      if(!isNum(v) || v === cur) return;
      S.settings.restSec = v;
      commit();
      refreshSec('settings');
    },
    'pf:bar': async () => {
      const lb = U.isLb();
      const cur = U.barDisp();
      const names = lb ? {45:'Standard barbell', 35:'Women’s bar', 25:'Technique bar'} : {20:'Olympic bar', 15:'Women’s Olympic bar', 10:'Technique or EZ bar'};
      const opts = barOptions().map(v => ({value: v, label: v + ' ' + U.u, sub: names[v]}));
      const known = opts.some(o => Math.abs(o.value - cur) < 0.01);
      if(!known) opts.push({value: cur, label: F.n(cur, 2) + ' ' + U.u, sub:'Custom'});
      opts.push({value:'custom', label:'Other weight…', icon:'edit'});
      const v = await UI.choose({title:'Bar weight', value: (opts.find(o => isNum(o.value) && Math.abs(o.value - cur) < 0.01) || {}).value, options: opts});
      if(v === undefined) return;
      let disp = v;
      if(v === 'custom'){
        const t = await UI.prompt({title:'Bar weight', msg:'In ' + U.u + '.', value: String(cur), inputmode:'decimal'});
        if(t == null) return;
        disp = parseNum(t);
        if(!isNum(disp) || disp < 0 || disp > (lb ? 130 : 60)){ UI.toast('Enter a weight between 0 and ' + (lb ? 130 : 60) + ' ' + U.u, {type:'err'}); return; }
      }
      S.settings.barKg = fromDisp(disp);
      commit();
      refreshSec('settings');
    },
    'pf:plate': (el) => {
      const p = parseNum(el.dataset.v);
      const key = U.isLb() ? 'platesLb' : 'platesKg';
      const arr = (Array.isArray(S.settings[key]) ? S.settings[key] : []).map(Number).filter(isNum);
      const has = arr.includes(p);
      if(has && arr.length <= 1){ UI.toast('Keep at least one plate', {type:'err'}); return; }
      S.settings[key] = (has ? arr.filter(x => x !== p) : arr.concat([p])).sort((a, b) => b - a);
      commit();
      el.classList.toggle('on', !has);
      el.setAttribute('aria-pressed', String(!has));
      el.innerHTML = (!has ? ic('check') : '') + esc(F.n(p, 2));
    },
    'pf:rerun': () => { obRerun = null; obLast = -1; Router.go('onboarding', {rerun: true, flow: uid('ob'), step: 1}, {anim: 'fade'}); },

    /* data */
    'pf:backup': async () => { await Backup.run(); },
    'pf:copy': async () => { await Backup.copy(); },
    'pf:importFile': () => pickFile(),
    'pf:importPaste': () => pasteSheet(),
    'pf:pasteGo': async (el) => {
      const sh = UI._ovFor(el);
      const ta = sh && $('#pf-paste', sh.el);
      const text = ta ? ta.value : '';
      if(!text.trim()){ UI.toast('Paste your backup text first', {type:'err'}); if(ta) ta.focus(); return; }
      if(sh) sh.close();
      await new Promise(r => setTimeout(r, 120));
      await importText(text);
    },
    'pf:impApply': (el) => applyImport(el, el.dataset.mode === 'replace' ? 'replace' : 'merge'),
    'pf:csv': async () => {
      if(!S.sessions.length){ UI.toast('No workouts to export yet'); return; }
      const {text, sets} = buildCSV();
      const res = await Files.save('gymlog-sets-' + D.today() + '.csv', 'text/csv', text);
      if(res === 'shared' || res === 'downloaded') UI.toast('Exported ' + plural(sets, 'set'), {type:'ok'});
      else if(res === 'failed') UI.toast('Could not export', {type:'err'});
    },
    'pf:ics': async () => {
      const hasWeek = S.plan && S.plan.mode !== 'rotation' && Object.keys(S.plan.week || {}).some(k => Tpl.get(S.plan.week[k]));
      if(!hasWeek){
        const go = await UI.confirm({title:'No weekly schedule yet', msg: S.plan && S.plan.mode === 'rotation' ? 'Your plan runs in order rather than on fixed days. Switch it to a weekly schedule to add it to your calendar.' : 'Put your routines on weekdays first, then add them to your calendar.', ok:'Open my plan', icon:'calendar'});
        if(go) Router.go('plan');
        return;
      }
      const prev = (S.meta && typeof S.meta.pfIcsTime === 'string') ? S.meta.pfIcsTime : '18:00';
      const v = await UI.prompt({title:'What time do you train?', msg:'Adds a weekly 1-hour event for each planned day.', type:'time', value: prev, ok:'Create calendar file'});
      if(v == null) return;
      const m = String(v).trim().match(/^(\d{1,2})[:.](\d{2})/);
      if(!m || +m[1] > 23 || +m[2] > 59){ UI.toast('Enter a time like 18:00', {type:'err'}); return; }
      S.meta.pfIcsTime = pad2(+m[1]) + ':' + m[2];
      commit();
      const {text, events} = buildICS(+m[1], +m[2]);
      const res = await Files.save('gymlog-schedule.ics', 'text/calendar', text);
      if(res === 'shared' || res === 'downloaded') UI.toast(plural(events, 'weekly event') + ' ready. Open the file to add them.', {type:'ok', ms:3500});
      else if(res === 'failed') UI.toast('Could not create the file', {type:'err'});
    },
    'pf:restoreSnap': async () => {
      const all = (Store.getSnapshots ? Store.getSnapshots() : [Store.getSnapshot()]).filter(x => x && x.state);
      if(!all.length){ UI.toast('Nothing to restore'); return; }
      let snap = all[0];
      if(all.length > 1){
        const key = await UI.choose({title:'Restore a safety copy', options: all.map(x => ({value: x.key, icon:'refresh',
          label: (t => t.charAt(0).toUpperCase() + t.slice(1))((x.older ? 'earlier: ' : '') + (x.reason || 'safety copy')),
          sub: snapWhen(x, ' · ') + ' · ' + plural(x.sessions || 0, 'workout') + (x.absorbed ? ', ' + x.absorbed + ' kept from an earlier copy' : '')}))});
        if(!key) return;
        snap = all.find(x => x.key === key) || all[0];
      }
      const ok = await UI.confirm({title:'Restore this safety copy?', msg:(snap.absorbed ? 'Brings back the safety copy saved ' : 'Brings back your data as it was ') + (snap.at ? snapWhen(snap, ' at ') : 'when this copy was made (its date cannot be read)') + (snap.reason ? ' (' + snap.reason + ')' : '') + ', with ' + plural(snap.sessions || 0, 'workout') + (snap.absorbed ? ', ' + snap.absorbed + ' of them kept from an earlier copy' : '') + '. How things are now is saved as a safety copy first, so you can come back to it.', ok:'Restore', icon:'refresh'});
      if(!ok) return;
      if(!Store.restoreSnapshot(snap.key)){ await UI.alert({title:'Nothing was changed', msg: !Store.storageOk ? 'This browser is blocking storage, so the copy cannot be brought back here. Your log is as it was.' : 'There is not enough room on this phone to bring this copy back safely' + (snap.state && snap.state.active ? ' (it holds a workout in progress, which must not be lost on the way)' : '') + '. Your log and every safety copy are as they were. Export a backup, free some space, then try again.', icon:'warn'}); return; }
      try{ Theme.apply(); }catch(e){}
      scanCache = null;
      Router.tab('home');
      UI.toast('Data restored', {type:'ok'});
    },
    /* offered only when storage is getting full: the copies are the one thing that can be given up without touching the log */
    'pf:dropSnaps': async () => {
      const all = safe(() => Store.getSnapshots(), []), bad = safe(() => Store.copiesUnreadable(), false);
      if(!all.length && !bad && !safe(() => Store.snapshotBytes(), 0)){ UI.toast('No safety copies'); return; }
      const have = new Set(S.sessions.map(x => x.id)), only = new Set();
      all.forEach(c => { const st = c.state; (st && Array.isArray(st.sessions) ? st.sessions : []).forEach(x => { if(x && x.id && !have.has(x.id)) only.add(x.id); }); });
      const ok = await UI.confirm({title: all.length ? 'Delete ' + plural(all.length, 'safety copy', 'safety copies') + '?' : 'Delete the safety copies?',
        msg: (bad ? 'Some of what is stored as safety copies cannot be read by this version of the app; what is in it cannot be shown. ' : '')
          + (only.size ? (all.length === 1 ? 'It holds ' : 'They hold ') + plural(only.size, 'workout') + ' that ' + (only.size === 1 ? 'is' : 'are') + ' not in your log. ' : all.length ? 'Every workout in ' + (all.length === 1 ? 'it' : 'them') + ' is also in your log. ' : '')
          + 'After this, an earlier import or reset can no longer be undone.', ok:'Delete', danger:true});
      if(!ok) return;
      Store.dropSnapshots();
      Router.refresh();
      UI.toast('Safety copies deleted', {type:'ok'});
    },
    /* the live app after the switch: the preview's own copy of the log (and its safety copies) can go */
    'pf:dropPreview': async () => {
      const info = safe(() => Store.previewInfo(), null);
      const open = info ? (info.extra || 0) + (info.more || 0) + (info.changed || 0) : 0;
      let draft = false; try{ draft = !!localStorage.getItem(PREVIEW_KEY + '.active'); }catch(e){}
      const what = info ? [info.extra ? plural(info.extra, 'workout') : '', info.more ? plural(info.more, 'other new entry', 'other new entries') : '', info.changed ? plural(info.changed, 'change') : ''].filter(Boolean).join(', ') : '';
      /* its safety copies go too: say what only they still hold (a workout set aside there by "Copy my log again", a reset or an import) */
      const kept = safe(() => Store.previewCopiesInfo(), null);
      const only = kept ? kept.only || 0 : 0;
      const ok = await UI.confirm({title:'Delete the preview’s data?',
        msg: (!info ? 'It cannot be read any more. ' : open ? 'It still holds ' + what + ' that ' + (open === 1 ? 'is' : 'are') + ' not in this log. Bring ' + (open === 1 ? 'it' : 'them') + ' over first on the Forest screen, or ' + (open === 1 ? 'it is' : 'they are') + ' deleted with it. ' : 'Nothing in its log is waiting to be brought over. ')
          + (only ? 'Its safety copies hold ' + plural(only, 'workout') + ' that ' + (only === 1 ? 'is' : 'are') + ' in neither log (set aside there by a reset, an import or “Copy my log again”). To keep ' + (only === 1 ? 'it' : 'them') + ', open the preview, restore that safety copy there, and bring ' + (only === 1 ? 'it' : 'them') + ' over; otherwise ' + (only === 1 ? 'it is' : 'they are') + ' deleted too. '
            : kept && kept.unreadable ? 'Some of its safety copies cannot be read; they are deleted too. ' : '')
          + (info && kept && kept.damaged ? 'An earlier log of the preview that could not be read was kept aside; it is deleted too. ' : '')
          + (draft ? 'A workout in progress there is deleted too. ' : '') + 'Your log here is not touched.', ok:'Delete', danger:true});
      if(!ok) return;
      Store.dropPreview();
      Router.refresh();
      UI.toast('Preview data deleted', {type:'ok'});
    },
    'pf:reset': async () => {
      const ok = await UI.confirm({title:'Delete everything?', msg:'All workouts, routines, body log and settings on this phone will be deleted. Export a backup first if you might want them back.', ok:'Continue', danger:true});
      if(!ok) return;
      const r = await resetSheet();
      if(!r) return;
      /* never delete without a safety copy to undo from */
      if(!Store.snapshot('before reset')){
        await UI.alert({title:'Nothing was deleted', msg:'A safety copy could not be saved first. Storage may be full or blocked. Export a backup, then try again.', icon:'warn'});
        return;
      }
      if(r.v1 && CHANNEL === 'live') for(const k of V1_KEYS){ try{ localStorage.removeItem(k); }catch(e){} }
      try{ Wake.off(); }catch(e){}
      Store.replace(defaultState());
      try{ Theme.apply(); }catch(e){}
      scanCache = null; obRerun = null; obLast = -1; selAnimal = null;
      Router.tab('home');
      Router.replace('onboarding');
      UI.toast('All data deleted', {type:'ok'});
    },
    'pf:resetType': (el) => {
      const go = rsCtx && $('#pf-rs-go', rsCtx.sh.el);
      if(go) go.disabled = String(el.value || '').trim().toUpperCase() !== 'DELETE';
    },
    'pf:resetV1': () => {},
    'pf:resetGo': (el) => {
      if(!rsCtx) return;
      const inp = $('#pf-rs-in', rsCtx.sh.el);
      if(!inp || String(inp.value || '').trim().toUpperCase() !== 'DELETE'){ UI.toast('Type DELETE to confirm', {type:'err'}); if(inp) inp.focus(); return; }
      const v1 = $('#pf-rs-v1 input[type="checkbox"]', rsCtx.sh.el);
      blurActive();
      rsCtx.done({v1: !!(v1 && v1.checked)});
    },
    /* preview build: throw the preview's data away and copy the live app's log again */
    'pf:recopy': async () => {
      if(CHANNEL !== 'preview') return;
      const info = safe(() => Store.liveInfo(), null);
      if(!info){ UI.toast('No log from the main app was found on this phone'); return; }
      const ok = await UI.confirm({title:'Copy my log again?', msg:'Everything in this preview is replaced by a fresh copy of your real log (' + plural(info.sessions, 'workout') + '). Your real log is not changed. A safety copy of the preview is kept so you can undo.', ok:'Copy again', danger:true, icon:'refresh'});
      if(!ok) return;
      /* all or nothing (Store.recopyLive): never without a safety copy to undo from, and never a fresh copy that is
         on screen but not on the phone */
      if(!Store.recopyLive()){
        const why = Store.recopyWhy;
        if(why === 'nocopy') await UI.alert({title:'Nothing was changed', msg:'A safety copy of the preview could not be saved first. Storage may be full. Export a backup, then try again.', icon:'warn'});
        else if(why === 'noroom') await UI.alert({title:'Nothing was changed', msg:'There is not enough room on this phone to store the fresh copy, so the preview is as it was. Free some space under Backup and data, then try again.', icon:'warn'});
        else UI.toast('The log could not be copied', {type:'err'});
        return;
      }
      try{ Theme.apply(); }catch(e){}
      scanCache = null; selAnimal = null;
      if(safe(() => markQuietly(), 0)) Store.commit();
      Router.refresh();
      UI.toast('Copied ' + plural(S.sessions.length, 'workout'), {type:'ok'});
    },

    /* onboarding */
    'pf:obPick': (el) => {
      const f = el.dataset.f;
      if(!ob || !['where', 'prog'].includes(f)) return;
      ob[f] = el.dataset.v;
      if(f === 'where') ob.prog = null;
      obSave();
      const group = el.parentElement;
      if(group) $$('[data-act="pf:obPick"]', group).forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      haptic(6);
    },
    'pf:obName': (el) => { if(!ob) return; ob.name = String(el.value || '').slice(0, 40); obSave(); },
    'pf:obDays': (el) => {
      if(!ob) return;
      const v = clamp((ob.days || 3) + (+el.dataset.d || 0), 1, 7);
      if(v === ob.days) return;
      ob.days = v; ob.prog = null;
      obSave();
      const out = $('#pf-ob-days-v'); if(out) out.textContent = String(v);
      $$('[data-act="pf:obDays"]').forEach(b => { b.disabled = (+b.dataset.d < 0) ? v <= 1 : v >= 7; });
      haptic(6);
    },
    'pf:obUnits': (el) => {
      const v = el.dataset.v === 'lb' ? 'lb' : 'kg';
      if(v === S.settings.units) return;
      S.settings.barKg = convertBar(v);
      S.settings.units = v;
      obKitUnits();
      Store.commit();
      const seg = $('#pf-ob-units'); if(seg) seg.innerHTML = UI.seg('pf:obUnits', [{v:'kg', l:'kg'}, {v:'lb', l:'lb'}], v);
      patchKit();
    },
    'pf:obNext': () => {
      if(!ob || obStep >= OB_LAST) return;
      blurActive();
      obGo(obStep + 1);
    },
    'pf:obBack': () => {
      blurActive();
      /* the entry below is the previous step (or, for a re-run, the screen it was opened from) */
      if(Router.routes().length > 1) Router.back();
      else if(obStep > 1) Router.replace('onboarding', Object.assign({}, obParams, {step: obStep - 1}));
    },
    'pf:obClose': () => obExit(),
    'pf:obSkip': () => obFinish(true),
    'pf:obFinish': () => obFinish(false),
    'pf:obRestore': () => importMenu(),
  });

  /* one-rep max target prompt → kg (unrounded) or null */
  async function askLift(exId, g){
    const st = liftState(g || {exId, target: 1});
    let value = '';
    if(g) value = U.input(g.target);
    else if(st.cur > 0){
      /* suggest the next loadable step about 5–10 % above the current est. 1RM */
      const step = U.isLb() ? 5 : 2.5, now = U.toDisp(st.cur);
      let v = roundTo(now * 1.075, step);
      if(v <= now) v += step;
      value = String(round2(v));
    }
    const v = await UI.prompt({title: Ex.name(exId), msg: 'Your one-rep max target in ' + U.u + '.' + (st.cur > 0 ? ' Est. 1RM now: ' + U.fmt(st.cur) + '.' : ''), value, inputmode:'decimal', placeholder: U.isLb() ? '225' : '100', ok: g ? 'Save' : 'Add goal'});
    if(v == null) return null;
    const kg = U.toKg(v);
    if(kg == null || kg <= 0 || kg > 1000){ UI.toast('Enter a target weight', {type:'err'}); return null; }
    return kg;
  }
  async function addLift(exId){
    const kg = await askLift(exId, null);
    if(kg == null) return;
    if(!Array.isArray(S.goals)) S.goals = [];
    S.goals.push({id: uid('g_'), type:'lift', exId, target: kg, reps: 1, created: Date.now()});
    syncGoals();
    commit();
    refreshSec('goals');
    UI.toast('Goal added', {type:'ok'});
  }
  async function editLift(g){
    const kg = await askLift(g.exId, g);
    if(kg == null) return;
    g.target = kg;
    syncGoals();
    commit();
    refreshSec('goals');
  }
})();
