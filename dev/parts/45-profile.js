/* =====================================================================
   PROFILE (pf) — profile, goals, achievements, tools, settings,
   backup & data, onboarding and about. Owns the Tools and Ach interfaces.
   Routes: profile (tab root), goals, achievements, tools, settings, data,
           onboarding (full), about
   ===================================================================== */
(() => {
  'use strict';

  /* routes that re-render when data changes elsewhere (never while typing) */
  const MINE = new Set(['profile', 'achievements', 'goals', 'data', 'settings', 'tools', 'about']);
  let lastRev = -1;
  let refreshTimer = null;

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const safe = (fn, fb) => { try{ const v = fn(); return v == null ? fb : v; }catch(e){ logError(e, 'pf'); return fb; } };
  const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#view')); };
  /* in-place change: save, and don't let the change listener re-render this screen */
  function commit(){ Store.commit(); lastRev = Store.rev; }
  const nameOf = () => String((S.profile && S.profile.name) || '').trim();
  function initials(name){
    const w = String(name || '').trim().split(/\s+/).filter(Boolean);
    if(!w.length) return '';
    const f = (s) => Array.from(s)[0] || '';
    return (f(w[0]) + (w.length > 1 ? f(w[w.length - 1]) : '')).toUpperCase();
  }
  const pad2 = (n) => String(n).padStart(2, '0');
  const validKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  const hhmm = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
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
  /* colored settings-style icon tile */
  function tile(icon, color){ return `<span class="lr-icon pf-ic" style="background:${color}">${ic(icon)}</span>`; }
  /* the same tile as UI.row options */
  const ti = (icon, color) => ({icon, iconCls:'pf-ic', iconStyle:'background:' + color});

  const COL = {rose:'#f43f5e', gold:'#e0a800', blue:'#3b82f6', violet:'#8b5cf6', slate:'#64748b', teal:'#14b8a6', green:'#22a55a', orange:'#f97316', pink:'#ec4899', indigo:'#6366f1', sky:'#0ea5e9', red:'#ef4444', cyan:'#06b6d4', purple:'#a855f7', amber:'#f59e0b'};

  const GOALS = [
    {v:'muscle', l:'Build muscle', sub:'Get bigger and more defined', icon:'dumbbell'},
    {v:'strength', l:'Get stronger', sub:'Lift heavier on the big lifts', icon:'bolt'},
    {v:'fatloss', l:'Lose fat', sub:'Lean out and keep your muscle', icon:'flame'},
    {v:'general', l:'General fitness', sub:'Feel fit, healthy and capable', icon:'heart'},
  ];
  const LEVELS = [
    {v:'beginner', l:'New to lifting', sub:'Less than 6 months of regular training', icon:'sparkle'},
    {v:'intermediate', l:'Some experience', sub:'Comfortable with the main lifts', icon:'trend-up'},
    {v:'advanced', l:'Experienced', sub:'Years of consistent, structured training', icon:'crown'},
  ];
  const WHERE = [
    {v:'gym', l:'Full gym', sub:'Barbells, machines and cables', icon:'dumbbell'},
    {v:'basic', l:'Basic gym', sub:'Barbell, rack, bench and dumbbells', icon:'weight'},
    {v:'home', l:'Home with dumbbells', sub:'Dumbbells and a bench or chair', icon:'home'},
    {v:'bodyweight', l:'Bodyweight only', sub:'No equipment needed', icon:'body'},
  ];
  const labelOf = (arr, v) => { const o = arr.find(x => x.v === v); return o ? o.l : ''; };

  /* ==================================================================
     ACHIEVEMENTS
     ================================================================== */
  const TON_LB = 907.18474; /* kg per US ton */
  const bigVol = (kg) => U.isLb() ? F.int(kg / TON_LB) + ' tons' : F.int(kg / 1000) + ' tonnes';
  /* k = which counter drives it; max = threshold (perfect week uses the weekly target) */
  const DEFS = [
    {id:'first_workout', cat:'Workouts', icon:'play', title:'First rep', desc:'Finish your first workout', k:'n', max:1},
    {id:'workouts_10', cat:'Workouts', icon:'dumbbell', title:'Getting into it', desc:'Finish 10 workouts', k:'n', max:10},
    {id:'workouts_25', cat:'Workouts', icon:'flame', title:'Regular', desc:'Finish 25 workouts', k:'n', max:25},
    {id:'workouts_50', cat:'Workouts', icon:'medal', title:'Half century', desc:'Finish 50 workouts', k:'n', max:50},
    {id:'workouts_100', cat:'Workouts', icon:'crown', title:'Century club', desc:'Finish 100 workouts', k:'n', max:100},
    {id:'workouts_250', cat:'Workouts', icon:'trophy', title:'Iron veteran', desc:'Finish 250 workouts', k:'n', max:250},
    {id:'perfect_week', cat:'Consistency', icon:'target', title:'Perfect week', desc:'Hit your weekly workout target', k:'pw', max:0},
    {id:'streak_4', cat:'Consistency', icon:'calendar-check', title:'On a roll', desc:'Hit your weekly target 4 weeks in a row', k:'st', max:4},
    {id:'streak_12', cat:'Consistency', icon:'bolt', title:'Unbreakable', desc:'Hit your weekly target 12 weeks in a row', k:'st', max:12},
    {id:'streak_26', cat:'Consistency', icon:'shield', title:'Half-year habit', desc:'Hit your weekly target 26 weeks in a row', k:'st', max:26},
    {id:'first_pr', cat:'Records', icon:'star', title:'Personal best', desc:'Set your first personal record', k:'pr', max:1},
    {id:'prs_25', cat:'Records', icon:'trend-up', title:'Record breaker', desc:'Set 25 personal records', k:'pr', max:25},
    {id:'prs_100', cat:'Records', icon:'rocket', title:'Unstoppable', desc:'Set 100 personal records', k:'pr', max:100},
    {id:'volume_10t', cat:'Volume', icon:'weight', title:'Lifted a school bus', get desc(){ return 'Lift ' + bigVol(1e4) + ' in total — about a school bus'; }, k:'vol', max:1e4},
    {id:'volume_100t', cat:'Volume', icon:'layers', title:'Lifted a blue whale', get desc(){ return 'Lift ' + bigVol(1e5) + ' in total — about a blue whale'; }, k:'vol', max:1e5},
    {id:'volume_1000t', cat:'Volume', icon:'sparkle', title:'Lifted two jumbo jets', get desc(){ return 'Lift ' + bigVol(1e6) + ' in total — more than two loaded jumbo jets'; }, k:'vol', max:1e6},
    {id:'early_bird', cat:'Habits', icon:'sun', title:'Early bird', desc:'Start 5 workouts before 8 am', k:'early', max:5},
    {id:'night_owl', cat:'Habits', icon:'moon', title:'Night owl', desc:'Start 5 workouts after 9 pm', k:'night', max:5},
  ];
  const CATS = ['Workouts', 'Consistency', 'Records', 'Volume', 'Habits'];
  const tgt = () => { const n = Math.round(Number(S.profile.weeklyTarget)); return isNum(n) ? clamp(n, 1, 14) : 3; };
  const maxOf = (d, target) => d.k === 'pw' ? target : d.max;
  const earned = (id) => !!(S.achievements && isNum(S.achievements[id]));

  /* One chronological pass over history: current counters + when each badge was first earned. */
  let scanCache = null;
  function scan(){
    const target = tgt();
    const key = Store.rev + '|' + target + '|' + (S.settings.bonusCounts ? 1 : 0) + '|' + S.settings.weekStart + '|' + D.today() + '|' + S.sessions.length;
    if(scanCache && scanCache.key === key) return scanCache;
    const v = {n:0, vol:0, early:0, night:0, pw:0, st:0, pr:0};
    const at = {};
    const reach = (k, val, ts) => { for(const d of DEFS) if(d.k === k && !at[d.id] && val >= maxOf(d, target)) at[d.id] = ts; };
    const ss = safe(() => Calc.sessions(), []);
    const weekCount = {}, hit = new Set();
    let bestRun = 0;
    for(const s of ss){
      const ts = isNum(s.start) ? s.start : D.parse(s.date).getTime();
      v.n++; reach('n', v.n, ts);
      const vol = safe(() => Calc.sstats(s).vol, 0);
      if(isNum(vol) && vol > 0){ v.vol += vol; reach('vol', v.vol, ts); }
      const h = new Date(ts).getHours();
      if(h >= 4 && h < 8){ v.early++; reach('early', v.early, ts); }
      if(h >= 21 || h < 4){ v.night++; reach('night', v.night, ts); }
      if(safe(() => Calc.counts(s), true) && s.date){
        const wk = D.weekStart(s.date);
        const c = weekCount[wk] = (weekCount[wk] || 0) + 1;
        if(c > v.pw) v.pw = Math.min(c, target);
        if(c === target){
          hit.add(wk);
          reach('pw', target, ts);
          let run = 1, k = D.add(wk, -7);
          while(hit.has(k)){ run++; k = D.add(k, -7); }
          bestRun = Math.max(bestRun, run);
          reach('st', run, ts);
        }
      }
    }
    /* unlocking uses the best run ever; progress shows the run that can still grow (the current one) */
    const sk = safe(() => Calc.streak(), {current:0, best:0});
    v.st = Math.max(bestRun, sk.best || 0);
    v.stNow = sk.current || 0;
    /* PRs: one per exercise per session — the same rule as Calc.prCount() everywhere else */
    const feed = safe(() => Calc.prMap().feed, []);
    const seen = new Set();
    for(let i = feed.length - 1; i >= 0; i--){
      const r = feed[i], k = r.sid + '|' + r.exId;
      if(seen.has(k)) continue;
      seen.add(k);
      if(seen.size <= 100) reach('pr', seen.size, r.start || Date.now());
    }
    v.pr = safe(() => Calc.prCount(), seen.size);
    scanCache = {key, v, at, target};
    return scanCache;
  }
  function progLabel(d, val, max, sc){
    if(d.k === 'vol') return F.vol(val) + ' / ' + F.vol(max);
    /* "in a row" badges need a NEW run of `max` weeks: progress is the current run (the best run is shown separately) */
    if(d.k === 'st') return 'Streak ' + val + ' / ' + max + ' weeks';
    if(d.k === 'pw') return 'Best week: ' + val + ' / ' + max;
    return F.int(val) + ' / ' + F.int(max);
  }
  function achList(){
    const sc = scan();
    const ach = S.achievements || {};
    return DEFS.map(d => {
      const max = maxOf(d, sc.target);
      const val = Math.min((d.k === 'st' ? sc.v.stNow : sc.v[d.k]) || 0, max);
      const ts = isNum(ach[d.id]) ? ach[d.id] : null;
      const best = d.k === 'st' ? Math.min(sc.v.st || 0, max) : 0;
      return {id: d.id, cat: d.cat, icon: d.icon, title: d.title, desc: d.desc, unlocked: ts, progress: ts ? 1 : clamp(max ? val / max : 0, 0, 1), label: progLabel(d, val, max, sc), value: val, max, best: best > val ? best : null};
    });
  }
  /* mark every already-earned badge with the date it was first earned — no celebration */
  function markEarnedSilently(){
    const sc = scan();
    if(!S.achievements || typeof S.achievements !== 'object') S.achievements = {};
    let n = 0;
    for(const d of DEFS){
      if(earned(d.id)) continue;
      if((sc.v[d.k] || 0) >= maxOf(d, sc.target)){ S.achievements[d.id] = sc.at[d.id] || Date.now(); n++; }
    }
    if(n) Store.commit();
    return n;
  }
  Object.assign(Ach, {
    defs: DEFS,
    /* evaluate; records + returns newly unlocked [{id, title, desc, icon}] */
    check(){
      const sc = scan();
      if(!S.achievements || typeof S.achievements !== 'object') S.achievements = {};
      const out = [];
      for(const d of DEFS){
        if(earned(d.id)) continue;
        if((sc.v[d.k] || 0) >= maxOf(d, sc.target)){ S.achievements[d.id] = Date.now(); out.push({id: d.id, title: d.title, desc: d.desc, icon: d.icon}); }
      }
      if(out.length) Store.commit();
      return out;
    },
    list(){ return achList(); },
  });
  function revealNew(){
    const fresh = safe(() => Ach.check(), []);
    if(fresh.length) UI.toast(fresh.length === 1 ? 'Achievement unlocked: ' + fresh[0].title : plural(fresh.length, 'new achievement') + ' unlocked', {type:'ok', ms:3200});
  }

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
  function goalsSummary(){
    const parts = [plural(tgt(), 'workout') + ' a week'];
    const open = liftGoals().filter(g => !g.doneAt).length;
    if(open) parts.push(plural(open, 'lift goal'));
    else if(bwGoal()) parts.push('weight goal');
    return parts.join(' · ');
  }

  /* ==================================================================
     ROUTE: profile (tab root)
     ================================================================== */
  function renderProfile(){
    lastRev = Store.rev;
    const name = nameOf();
    const ini = initials(name);
    const total = S.sessions.length;
    const prs = safe(() => Calc.prCount(), 0);
    const sk = safe(() => Calc.streak(), {best:0, thisWeek:0, target: tgt()});
    const since = D.fmt(sinceKey(), {month:'long', year:'numeric'});
    const tags = (S.meta.pfAsked || S.meta.migrated) ? [labelOf(GOALS, S.profile.goal), labelOf(LEVELS, S.profile.level)].filter(Boolean) : [];
    const list = achList();
    const got = list.filter(a => a.unlocked).sort((a, b) => b.unlocked - a.unlocked);
    const latest = got.slice(0, 3).map(a => `<span class="pf-mini-medal">${ic(a.icon)}</span>`).join('');
    const bw = latestBw();
    const days = Backup.daysSince();
    const due = safe(() => Backup.due(), false);
    const backupSub = days == null && !total ? 'Export or restore a backup' : 'Last backup: ' + (days == null ? 'never' : relDays(days));
    /* third stat: best streak once there is one — before that, this week's progress (never a "0 wks" for someone just starting) */
    const third = sk.best > 0
      ? `<div><b class="num">${F.int(sk.best)}<small>${sk.best === 1 ? 'wk' : 'wks'}</small></b><span>Best streak</span></div>`
      : `<div><b class="num">${F.int(Math.min(sk.thisWeek || 0, 99))}<small>/ ${F.int(safe(() => Calc.weekGoal().goal, sk.target || tgt()))}</small></b><span>This week</span></div>`;
    let h = UI.largeTitle('Profile', 'Goals, badges & settings', `<button class="icon-btn filled" data-act="nav:go" data-to="settings" aria-label="Settings">${ic('settings')}</button>`);
    h += `<section class="hero-card pf-hero rise">
      <button class="pf-id" data-act="pf:editName" aria-label="Edit your name">
        <span class="pf-avatar${ini ? '' : ' empty'}">${ini ? esc(ini) : ic('user')}</span>
        <span class="pf-id-main">
          <span class="pf-name">${name ? `<span class="ellipsis">${esc(name)}</span>` : '<span class="pf-name-add">Add your name</span>'}${ic('edit', 15, 'pf-edit-ic')}</span>
          <span class="pf-since">${total ? 'Training since ' : 'Joined '}${esc(since)}</span>
          ${tags.length ? `<span class="pf-tags">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</span>` : ''}
        </span>
      </button>
      ${total ? `<div class="pf-stats">
        <div><b class="num">${F.int(total)}</b><span>${total === 1 ? 'Workout' : 'Workouts'}</span></div>
        <div><b class="num">${F.int(prs)}</b><span>${prs === 1 ? 'PR' : 'PRs'}</span></div>
        ${third}
      </div>` : `<div class="pf-stats-empty">${ic('sparkle', 16)}<span>Your workouts, PRs and streaks show up here after your first session.</span></div>`}
    </section>`;
    h += `<div class="list-hd">Training</div><div class="list rise" style="--i:1">
      ${UI.row({...ti('target', COL.rose), title:'Goals', sub: goalsSummary(), chev:true, act:'nav:go', data:{to:'goals'}})}
      ${UI.row({...ti('trophy', COL.gold), title:'Achievements', sub: got.length + ' of ' + list.length + ' unlocked', right: latest ? `<span class="pf-mini-medals">${latest}</span>` : '', chev:true, act:'nav:go', data:{to:'achievements'}})}
      ${UI.row({...ti('scale', COL.blue), title:'Body & measurements', sub: bw ? U.fmt(bw.w) + ' · ' + D.rel(bw.date) : 'Weight, body fat and measurements', chev:true, act:'pf:body'})}
    </div>`;
    h += `<div class="list-hd">App</div><div class="list rise" style="--i:2">
      ${UI.row({...ti('calc', COL.violet), title:'Tools', sub:'Plates, 1RM and warm-up', chev:true, act:'nav:go', data:{to:'tools'}})}
      ${UI.row({...ti('settings', COL.slate), title:'Settings', sub:'Units, light and season, rest timer', chev:true, act:'nav:go', data:{to:'settings'}})}
      ${UI.row({...ti('shield', COL.teal), title:'Backup & data', subHtml: `<span class="${due ? 'warn' : ''}">${esc(backupSub)}</span>`, right: due ? `<span class="pf-dot-warn" aria-label="Backup due"></span>` : '', chev:true, act:'nav:go', data:{to:'data'}})}
      ${safe(() => Install.standalone(), true) ? '' : UI.row({...ti('phone', COL.indigo), title:'Install app', sub:'Open full-screen from your Home Screen', chev:true, act:'pf:install'})}
      ${UI.row({...ti('info', COL.cyan), title:'About', sub:'Version ' + APP_VERSION + ' · privacy', chev:true, act:'nav:go', data:{to:'about'}})}
    </div>`;
    h += `<p class="pf-foot">${ic('lock', 13)}<span>Your data stays on this device</span></p>`;
    return h;
  }

  /* ==================================================================
     ROUTE: goals
     ================================================================== */
  function bwBlock(){
    const g = bwGoal();
    const cur = latestBw();
    let status;
    if(!g) status = cur ? 'Optional — set a target weight to track your progress.' : 'Optional — set a target and log your weight to track it.';
    else if(!cur) status = 'Log your weight to see how far you have to go.';
    else {
      const dd = Math.abs((U.toDisp(cur.w) || 0) - (U.toDisp(g.target) || 0));
      if(dd < 0.25) status = `<span class="success semibold">${ic('check', 14)} You're at your goal — nice work!</span>`;
      else status = (cur.w > g.target ? 'Lose' : 'Gain') + ` <b class="num">${esc(F.n(dd, 1) + ' ' + U.u)}</b> to reach your goal`;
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
    return {status, bar};
  }
  function liftCard(g){
    const st = liftState(g);
    const kindLbl = st.kind === 'e1rm' ? 'Est. 1RM' : 'Heaviest';
    const done = !!g.doneAt;
    const goal = U.fmt(g.target) + (isNum(g.reps) && g.reps > 1 ? ' × ' + g.reps : '');
    const left = st.cur > 0 ? Math.max(0, g.target - st.cur) : null;
    let foot;
    if(done) foot = `<span class="tag success">${ic('check')}Achieved ${esc(D.short(D.fromTs(g.doneAt)))}</span>
        <button class="btn sm tinted" data-act="pf:liftNew"${attrs({id: g.id})}>${ic('target')}New target</button>`;
    else foot = `<span class="small muted num">${left == null ? 'Log a set to start tracking' : esc(U.fmt(left)) + ' to go'}</span>
        <span class="small semibold num accent">${esc(F.pct(st.pct))}</span>`;
    return `<div class="card pf-lg${done ? ' done' : ''}">
      <div class="pf-lg-top">
        <button class="pf-lg-main" data-act="pf:liftEdit"${attrs({id: g.id})} aria-label="${esc('Edit goal for ' + Ex.name(g.exId))}">
          <span class="pf-lg-name ellipsis">${esc(Ex.name(g.exId))}</span>
          <span class="pf-lg-sub"><span class="pf-lg-goal num">Goal ${esc(goal)}</span>${st.cur > 0 ? ' · ' + esc(kindLbl) + ' <span class="num">' + esc(U.fmt(st.cur)) + '</span>' : ''}</span>
        </button>
        <button class="icon-btn sm" data-act="pf:liftDel"${attrs({id: g.id})} aria-label="Remove goal">${ic('trash')}</button>
      </div>
      ${UI.bar(st.pct, done ? 'success' : '')}
      <div class="between pf-lg-ft">${foot}</div>
    </div>`;
  }
  function renderGoals(){
    lastRev = Store.rev;
    if(syncGoals()) setTimeout(() => commit(), 0);
    const t = tgt();
    const sk = safe(() => Calc.streak(), {current:0, thisWeek:0});
    const wg = safe(() => Calc.weekGoal(), null);
    const wgGoal = Math.max(1, (wg && wg.goal) || t), wgFirst = !!(wg && wg.first);
    const g = bwGoal();
    const cur = latestBw();
    const bw = bwBlock();
    const lifts = liftGoals().slice().sort((a, b) => (!!a.doneAt - !!b.doneAt) || ((a.created || 0) - (b.created || 0)));
    let h = UI.hdr({title:'Goals', back:true});
    h += `<section class="card pf-gcard rise">
      <div class="pf-gc-hd">${tile('calendar-check', COL.rose)}<div class="grow"><h3>Weekly workouts</h3><p>How many times you plan to train each week</p></div></div>
      <div class="pf-target">
        <button class="pf-step" data-act="pf:target" data-d="-1" aria-label="Fewer"${t <= 1 ? ' disabled' : ''}>${ic('minus')}</button>
        <div class="pf-target-v"><b class="num">${t}</b><span>${t === 1 ? 'workout' : 'workouts'} a week</span></div>
        <button class="pf-step" data-act="pf:target" data-d="1" aria-label="More"${t >= 7 ? ' disabled' : ''}>${ic('plus')}</button>
      </div>
      ${S.sessions.length ? `<div class="pf-week">
        <div class="between small"><span class="muted">${wgFirst ? 'Your first week' : 'This week'}</span><span class="semibold num">${Math.min(sk.thisWeek || 0, 99)} of ${wgGoal}</span></div>
        ${UI.bar((sk.thisWeek || 0) / wgGoal, (sk.thisWeek || 0) >= wgGoal ? 'success' : '')}
        <div class="xsmall faint mt-2">${sk.current ? `${ic('flame', 12, 'pf-inline-ic')} ${plural(sk.current, 'week')} in a row on target` : 'Hit your target this week to start a streak'}</div>
      </div>` : `<div class="pf-week pf-week-new small muted">${ic('flame', 15, 'pf-inline-ic')}<span>Your first workout starts the count. Hit ${plural(t, 'workout')} in a week to start a streak.</span></div>`}
    </section>`;
    h += `<section class="card pf-gcard rise" style="--i:1">
      <div class="pf-gc-hd">${tile('scale', COL.blue)}<div class="grow"><h3>Bodyweight goal</h3><p>${cur ? 'Now <span class="num">' + esc(U.fmt(cur.w)) + '</span> · ' + esc(D.rel(cur.date)) : 'No weigh-ins yet'}</p></div>${cur ? '' : `<button class="btn sm tinted" data-act="pf:logBw">${ic('plus')}Log</button>`}</div>
      <div class="field pf-bw-field"><label for="pf-bw">Target weight</label>
        <div class="input-suffix"><input class="input num" id="pf-bw" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done" placeholder="${cur ? esc(U.num(cur.w)) : 'e.g. ' + (U.isLb() ? '175' : '78')}" value="${g ? esc(U.input(g.target)) : ''}" data-change="pf:bwGoal" data-enter="pf:blur"><span>${esc(U.u)}</span></div>
      </div>
      <div class="pf-bw-st small" id="pf-bw-st">${bw.status}</div>
      <div id="pf-bw-bar">${bw.bar}</div>
    </section>`;
    h += `<div class="section">${UI.sectionHd('Lift goals', lifts.length ? 'Add' : '', 'pf:liftAdd')}`;
    if(!lifts.length){
      h += `<div class="card pf-lg-empty">
        <span class="pf-lg-empty-ic">${ic('trophy')}</span>
        <div class="grow"><b>Set a lift target</b><p>Pick a lift and a one-rep max to chase, like a ${esc(U.fmt(U.isLb() ? 225 * LB : 100, 0))} squat. We'll track it from your logged sets.</p></div>
      </div>
      <button class="btn tinted block mt-3" data-act="pf:liftAdd">${ic('plus')}Add lift goal</button>`;
    } else {
      h += lifts.map(liftCard).join('');
    }
    h += `</div>`;
    return h;
  }

  /* ==================================================================
     ROUTE: achievements
     ================================================================== */
  function achTile(a, i){
    const isNew = a.unlocked && (Date.now() - a.unlocked) < 3 * 864e5;
    return `<div class="pf-ach ${a.unlocked ? 'on' : 'off'} rise" style="--i:${Math.min(i, 5)}">
      <div class="pf-ach-top"><span class="pf-medal">${ic(a.icon)}</span>${isNew ? '<span class="tag accent">New</span>' : (a.unlocked ? '' : `<span class="pf-lock">${ic('lock', 14)}</span>`)}</div>
      <div class="pf-ach-t">${esc(a.title)}</div>
      <div class="pf-ach-d">${esc(a.desc)}</div>
      <div class="pf-ach-ft">${a.unlocked
        ? `<span class="pf-ach-when">${ic('check', 13)}${esc(D.fmt(D.fromTs(a.unlocked), {month:'short', day:'numeric', year:'numeric'}))}</span>`
        : `${UI.bar(a.progress)}<span class="pf-ach-lbl num">${esc(a.label)}${a.best ? `<small>Best run: ${esc(plural(a.best, 'week'))}</small>` : ''}</span>`}</div>
    </div>`;
  }
  function renderAchievements(){
    lastRev = Store.rev;
    const list = achList();
    const got = list.filter(a => a.unlocked).length;
    const next = list.filter(a => !a.unlocked).sort((a, b) => b.progress - a.progress)[0];
    let h = UI.hdr({title:'Achievements', back:true});
    h += `<section class="hero-card pf-ach-hero rise">
      ${UI.ring(list.length ? got / list.length : 0, {size:76, stroke:8, label:`<b class="num">${got}</b><small>of ${list.length}</small>`, color:'var(--gold)'})}
      <div class="grow">
        <div class="pf-ach-hero-t">${got === list.length ? 'Every badge unlocked' : got ? got + ' of ' + list.length + ' unlocked' : 'Your first badge awaits'}</div>
        <div class="small muted">${next ? 'Next up: <b>' + esc(next.title) + '</b> · ' + esc(next.label + (next.best ? ' · best ' + next.best : '')) : 'You did it all. Legendary.'}</div>
      </div>
    </section>`;
    let i = 0;
    for(const cat of CATS){
      const items = list.filter(a => a.cat === cat);
      if(!items.length) continue;
      h += `<div class="list-hd">${esc(cat)}</div><div class="pf-ach-grid">${items.map(a => achTile(a, i++)).join('')}</div>`;
    }
    return h;
  }

  /* ==================================================================
     TOOLS — plate math, plate calculator, 1RM, warm-up
     ================================================================== */
  const PLATE_KG = {25:['#e5484d', 1, 15], 20:['#3e7bfa', .95, 13], 15:['#f2c230', .86, 12], 10:['#2fa462', .74, 10], 5:['#eef0f3', .58, 8], 2.5:['#30343c', .47, 7], 2:['#3e7bfa', .44, 6], 1.25:['#c4cad3', .4, 6], 1:['#2fa462', .37, 5], 0.5:['#c4cad3', .32, 5]};
  const PLATE_LB = {45:['#3e7bfa', 1, 15], 35:['#f2c230', .9, 13], 25:['#2fa462', .8, 11], 15:['#e5484d', .7, 10], 10:['#eef0f3', .62, 8], 5:['#30343c', .52, 7], 2.5:['#c4cad3', .44, 6], 1.25:['#c4cad3', .38, 5]};
  const plateInfo = (p) => (U.isLb() ? PLATE_LB : PLATE_KG)[p] || ['#8b95a3', clamp(0.3 + p / 60, .3, 1), 7];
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
    const gid = uid('pfb');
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
      plates += `<rect x="${(xr + th * .2).toFixed(1)}" y="${(y + 3).toFixed(1)}" width="${(th * .22).toFixed(1)}" height="${(it.h - 6).toFixed(1)}" rx="1" fill="#fff" opacity=".22"/>`;
      plates += `<rect x="${(xl - th * .8).toFixed(1)}" y="${(y + 3).toFixed(1)}" width="${(th * .22).toFixed(1)}" height="${(it.h - 6).toFixed(1)}" rx="1" fill="#fff" opacity=".22"/>`;
      xr += th + gap; xl -= th + gap;
    });
    return `<svg class="pf-barbell" viewBox="0 0 ${W} ${H}" role="img" aria-label="Barbell loading">
      <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e9edf2"/><stop offset=".5" stop-color="#9aa3ae"/><stop offset="1" stop-color="#5d6672"/></linearGradient></defs>
      <rect x="120" y="${cy - 3.5}" width="100" height="7" rx="2" fill="url(#${gid})"/>
      <rect x="4" y="${cy - 7}" width="108" height="14" rx="3" fill="url(#${gid})"/>
      <rect x="228" y="${cy - 7}" width="108" height="14" rx="3" fill="url(#${gid})"/>
      <rect x="111" y="${cy - 15}" width="9" height="30" rx="2.5" fill="url(#${gid})"/>
      <rect x="220" y="${cy - 15}" width="9" height="30" rx="2.5" fill="url(#${gid})"/>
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
      return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">Enter a total weight</div><div class="small muted">We'll show the plates for each side of a ${esc(F.n(bar, 2) + ' ' + u)} bar.</div></div>`;
    }
    const r = plateMath(total, bar, U.plates());
    if(r.below) return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">Less than the bar</div><div class="small muted">The empty bar weighs ${esc(F.n(bar, 2) + ' ' + u)}.</div></div>`;
    if(r.tooMany) return `${barbellSvg([])}<div class="pf-pl-res"><div class="pf-pl-big">That's a lot of plates</div><div class="small muted">Try a smaller total.</div></div>`;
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
      h += `<div class="pf-warn" id="pf-pl-rem">${ic('warn', 16)}<span><b class="num">${esc(F.n(r.rem, 2) + ' ' + u)}</b> can't be loaded with your plates. Closest: <span class="num">${esc(F.n(r.loaded, 2))}</span> or <span class="num">${esc(F.n(up, 2) + ' ' + u)}</span>.</span></div>`;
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
      return `<div class="pf-rm-ph">${ic('calc', 22)}<span>Enter a weight and the reps you did to estimate your one-rep max.</span></div>`;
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
    if(!isNum(wDisp) || wDisp <= 0) return `<div class="pf-rm-ph">${ic('flame', 22)}<span>Enter your working weight to get a quick warm-up ramp.</span></div>`;
    const kg = fromDisp(wDisp);
    const sets = warmup(wuEx, kg);
    const ex = Ex.get(wuEx);
    if(!sets.length) return `<div class="pf-rm-ph">${ic('check', 22)}<span>${kg < 20 ? 'Light enough to skip a warm-up — do a few easy reps first.' : 'No warm-up sets needed.'}</span></div>`;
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
    return `<div class="pf-wu-list">${rows}</div><p class="xsmall faint mt-3">Rest about a minute between warm-up sets. Warm-ups don't count toward records.</p>`;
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

  function renderTools(){
    lastRev = Store.rev;
    const tool = (act, icon, color, title, sub, i) => `<button class="card tap pf-tool rise" style="--i:${i}" data-act="${act}">
      <span class="pf-tool-ic" style="background:${color}">${ic(icon)}</span>
      <span class="grow"><span class="pf-tool-t">${esc(title)}</span><span class="pf-tool-s">${esc(sub)}</span></span>
      ${ic('chev-r', 18, 'lr-chev')}
    </button>`;
    return UI.hdr({title:'Tools', back:true}) + `<div class="pf-tools">
      ${tool('pf:toolPlates', 'plate', COL.red, 'Plate calculator', 'Which plates to load on each side of the bar', 0)}
      ${tool('pf:toolRM', 'calc', COL.violet, '1RM calculator', 'Estimate your max and see training percentages', 1)}
      ${tool('pf:toolWarmup', 'flame', COL.orange, 'Warm-up calculator', 'A quick ramp of sets up to your working weight', 2)}
    </div>
    <p class="xsmall faint center mt-4">Tip: tap the plate icon above the keyboard during a workout to open the plate calculator.</p>`;
  }

  /* ==================================================================
     ROUTE: settings
     ================================================================== */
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
  /* settings row: {icon, color, title, sub, right, below, act, data, chev, id} */
  function srow(o){
    const tag = o.act ? 'button' : 'div';
    return `<${tag} class="lrow pf-srow${o.below ? ' pf-col' : ''}"${o.act ? ` data-act="${esc(o.act)}"` : ''}${attrs(o.data)}${o.id ? ` id="${o.id}"` : ''}>
      <span class="pf-srow-top">
        ${tile(o.icon, o.color)}
        <span class="lr-main"><span class="lr-title" style="display:block">${esc(o.title)}</span>${o.sub ? `<span class="lr-sub pf-wrap" style="display:block">${esc(o.sub)}</span>` : ''}</span>
        ${o.right != null || o.chev ? `<span class="lr-right">${o.right || ''}${o.chev ? ic('chev-r', 18, 'lr-chev') : ''}</span>` : ''}
      </span>
      ${o.below ? `<span class="pf-below${o.full ? ' full' : ''}">${o.below}</span>` : ''}
    </${tag}>`;
  }
  const sw = (key, on) => UI.switch('pf:set', !!on, {k: key});
  function renderSettings(){
    lastRev = Store.rev;
    const st = S.settings;
    const plates = U.isLb() ? PLATES_LB : PLATES_KG;
    const have = new Set((U.plates() || []).map(Number));
    /* Look: follow the sun (default), follow the phone, or one fixed moment of the day. Season = the accent colour. */
    const season = SEASONS.some(a => a.id === st.accent) ? st.accent : 'evergreen';
    const look = st.theme === 'sun' || st.theme === 'system' ? st.theme : 'fixed';
    const PH = [{v:'day', l:'Day', c:'#f5f3e7', k:'#155b3a'}, {v:'golden', l:'Golden hour', c:'#faefda', k:'#b8642a'}, {v:'twilight', l:'Twilight', c:'#0f181f', k:'#e89a7a'}, {v:'night', l:'Night', c:'#081613', k:'#76d69a'}];
    const phases = PH.map(x => `<button class="pf-phase${st.theme === x.v ? ' on' : ''}" data-act="pf:theme" data-v="${x.v}" style="--pc:${x.c};--pk:${x.k}" aria-pressed="${st.theme === x.v}"><i></i><span>${esc(x.l)}</span></button>`).join('');
    const seasons = SEASONS.map(a => `<button class="pf-season${a.id === season ? ' on' : ''}" data-act="pf:accent" data-v="${esc(a.id)}" style="--sw:${a.c}" aria-pressed="${a.id === season}"><i>${a.id === season ? ic('check', 14) : ''}</i><span>${esc(a.name)}</span></button>`).join('');
    const place = safe(() => Theme.place(), null);
    const next = safe(() => Theme.nextSun(), null);
    const lookSub = look === 'sun'
      ? 'Light by day, dark at night, warm around sunrise and sunset' + (next ? ` · ${next.name === 'sunrise' ? 'sunrise' : 'sunset'} ${D.time(+next.at)}` : '') + (place && place.label ? ` (${place.label})` : '')
      : look === 'system' ? 'Uses your phone’s light or dark setting' : 'Always the same, whatever the time';
    let h = UI.hdr({title:'Settings', back:true});
    h += `<div class="list-hd">Units</div><div class="list">
      ${srow({icon:'scale', color:COL.blue, title:'Weight units', sub:'Data is stored in kg either way', right: UI.seg('pf:units', [{v:'kg', l:'kg'}, {v:'lb', l:'lb'}], st.units === 'lb' ? 'lb' : 'kg')})}
    </div>`;
    h += `<div class="list-hd">Appearance</div><div class="list">
      ${srow({icon:'sun', color:'var(--sun-ink)', title:'Light', sub: lookSub, below: UI.seg('pf:look', [{v:'sun', l:'Follow the sun'}, {v:'system', l:'My phone'}, {v:'fixed', l:'Fixed'}], look) + (look === 'fixed' ? `<span class="pf-phases">${phases}</span>` : ''), full:true})}
      ${srow({icon:'leaf', color:'var(--accent)', title:'Season', sub:'The colour of buttons and highlights', below: `<span class="pf-seasons">${seasons}</span>`, full:true})}
    </div>`;
    const vib = safe(() => Fx.canVibrate(), false);
    const wake = safe(() => Wake.supported(), false);
    h += `<div class="list-hd">Workout</div><div class="list">
      ${srow({icon:'timer', color:COL.orange, title:'Default rest', sub:'Between sets, unless an exercise has its own', right: `<span class="num">${esc(F.rest(isNum(st.restSec) ? st.restSec : 90))}</span>`, chev:true, act:'pf:rest'})}
      ${srow({icon:'play', color:COL.green, title:'Auto-start rest timer', sub:'When you tick off a set', right: sw('autoRest', st.autoRest)})}
      ${srow({icon:'sound', color:COL.pink, title:'Sounds', sub:'Rest timer beeps', right: sw('sound', st.sound)})}
      ${vib ? srow({icon:'phone', color:COL.purple, title:'Vibration', sub:'When rest is over', right: sw('vibrate', st.vibrate)}) : ''}
      ${wake ? srow({icon:'sun', color:COL.amber, title:'Keep screen awake', sub:'While a workout is running', right: sw('keepAwake', st.keepAwake)}) : ''}
      ${srow({icon:'pulse', color:COL.red, title:'Show RPE column', sub:'Rate how hard each set felt (1–\u206010)', right: sw('showRPE', st.showRPE)})}
      ${srow({icon:'trend-up', color:COL.teal, title:'Progression rule', sub: st.progression === 'all' ? 'Add weight once every working set reaches the top of the rep range' : 'Add weight once your best set reaches the top of the rep range', below: UI.seg('pf:prog', [{v:'top', l:'Top set'}, {v:'all', l:'All sets'}], st.progression === 'all' ? 'all' : 'top')})}
      ${srow({icon:'zzz', color:COL.cyan, title:'Count rest-day workouts', sub:'Light rest-day routines count toward your weekly goal', right: sw('bonusCounts', st.bonusCounts)})}
    </div>`;
    h += `<div class="list-hd">Calendar</div><div class="list">
      ${srow({icon:'calendar', color:COL.rose, title:'Week starts on', right: UI.seg('pf:week', [{v:'0', l:'Sun'}, {v:'1', l:'Mon'}], String(st.weekStart === 0 ? 0 : 1))})}
    </div>`;
    h += `<div class="list-hd">Plates & bar</div><div class="list">
      ${srow({icon:'weight', color:COL.slate, title:'Bar weight', sub:'Used by the plate and warm-up calculators', right: `<span class="num">${esc(F.n(U.barDisp(), 2) + ' ' + U.u)}</span>`, chev:true, act:'pf:bar'})}
      ${srow({icon:'plate', color:COL.sky, title:'Available plates', sub:'Tap to turn plates on or off (' + U.u + ')', full:true, below: `<span class="chips wrap-chips pf-plates">${plates.map(p => `<button class="chip${have.has(p) ? ' on' : ''}" data-act="pf:plate" data-v="${p}" aria-pressed="${have.has(p)}">${have.has(p) ? ic('check') : ''}${esc(F.n(p, 2))}</button>`).join('')}</span>`})}
    </div>`;
    h += `<div class="list-hd">Profile</div><div class="list">
      ${srow({icon:'user', color:COL.slate, title:'Name', right: `<span class="pf-maxw ellipsis">${esc(nameOf() || 'Add')}</span>`, chev:true, act:'pf:editName'})}
      ${srow({icon:'refresh', color:COL.purple, title:'Re-run setup', sub:'Update your goal and get a plan suggestion', chev:true, act:'pf:rerun'})}
    </div>`;
    h += `<div class="list mt-6">
      ${srow({icon:'shield', color:COL.teal, title:'Backup & data', chev:true, act:'nav:go', data:{to:'data'}})}
      ${srow({icon:'info', color:COL.cyan, title:'About', chev:true, act:'nav:go', data:{to:'about'}})}
    </div>
    <p class="pf-foot">${esc(APP_NAME)} ${esc(APP_VERSION)}</p>`;
    return h;
  }

  /* ==================================================================
     ROUTE: data (backup, import, export, storage, reset)
     ================================================================== */
  function renderData(){
    lastRev = Store.rev;
    const days = Backup.daysSince();
    const due = safe(() => Backup.due(), false);
    const n = S.sessions.length;
    const bytes = Store.usageBytes();
    const snap = Store.getSnapshot();
    const hasWeek = S.plan && S.plan.mode !== 'rotation' && Object.keys(S.plan.week || {}).some(k => Tpl.get(S.plan.week[k]));
    let h = UI.hdr({title:'Backup & data', back:true});
    h += `<section class="card pf-bk${due ? ' due' : ''} rise">
      <div class="pf-bk-top">
        <span class="pf-bk-ic">${ic('shield')}</span>
        <div class="grow"><div class="pf-bk-k">Last backup</div><div class="pf-bk-v${due ? ' warn' : ''}">${days == null ? 'Never' : esc(relDays(days).replace(/^./, c => c.toUpperCase()))}</div></div>
        ${n ? `<span class="tag${due ? ' warn' : ' success'}">${due ? ic('warn') + 'Due' : ic('check') + 'Safe'}</span>` : ''}
      </div>
      <p class="small muted">Your log lives only on this phone. Save a backup to Files, Drive or email every couple of weeks — it's one small file with everything in it.</p>
      <button class="btn primary block mt-4" data-act="pf:backup">${ic('download')}Export backup</button>
      <button class="btn ghost block sm mt-2" data-act="pf:copy">${ic('copy')}Copy backup as text</button>
    </section>`;
    h += `<div class="list-hd">Import</div><div class="list">
      ${UI.row({...ti('folder', COL.blue), title:'From a file', sub:'A Gym Log backup (.json), old or new', chev:true, act:'pf:importFile'})}
      ${UI.row({...ti('clipboard', COL.violet), title:'Paste backup text', sub:'From “Copy backup as text”', chev:true, act:'pf:importPaste'})}
    </div>
    <div class="card pf-note mt-3">
      <div class="pf-note-hd">${ic('phone', 18)}<b>Moving to a new phone?</b></div>
      <p>Phones don't sync automatically. Export a backup here, send the file to yourself (AirDrop, email or Drive), then on the new phone open Gym Log › Profile › Backup &amp; data › Import.</p>
    </div>`;
    h += `<div class="list-hd">Export</div><div class="list">
      ${UI.row({...ti('list', COL.green), title:'Export sets as CSV', sub: n ? 'Every set, ready for Excel or Sheets' : 'Log a workout first', chev:true, act:'pf:csv'})}
      ${UI.row({...ti('calendar', COL.rose), title:'Add schedule to calendar', sub: hasWeek ? 'Weekly events for your scheduled days' : 'Needs a weekly schedule in your plan', chev:true, act:'pf:ics'})}
    </div>`;
    const warn = bytes > 3.5 * 1048576;
    h += `<div class="list-hd">Storage</div><div class="list">
      <div class="lrow pf-store">
        ${tile('database', COL.slate)}
        <span class="lr-main"><span class="lr-title" style="display:block">Storage used</span><span class="lr-sub pf-wrap${warn ? ' warn' : ''}" style="display:block">${warn ? 'Getting full — export a backup and keep it safe' : plural(n, 'workout') + ' on this device'}</span>${UI.bar(bytes / (5 * 1048576), warn ? 'pf-bar-warn' : '')}</span>
        <span class="lr-right num">${esc(bytesLabel(bytes))}</span>
      </div>
      ${snap && snap.state ? UI.row({...ti('refresh', COL.amber), title:'Undo last import or reset', sub: 'Saved ' + D.short(D.fromTs(snap.at || Date.now())) + ', ' + D.time(snap.at || Date.now()) + (snap.reason ? ' · ' + snap.reason : ''), chev:true, act:'pf:restoreSnap'}) : ''}
    </div>`;
    h += `<div class="list-hd">Danger zone</div><div class="list">
      ${UI.row({...ti('trash', COL.red), title:'Reset all data', sub:'Delete everything on this device', cls:'danger', act:'pf:reset'})}
    </div>`;
    if(!Store.storageOk) h += `<div class="pf-warn mt-3">${ic('warn', 16)}<span>This browser is blocking storage (private mode?). Nothing you log will be kept — export a backup before closing.</span></div>`;
    return h;
  }

  /* --- import pipeline --- */
  let pending = null;
  async function importText(text){
    if(text == null) return;
    if(!String(text).trim()){ UI.toast('That backup is empty', {type:'err'}); return; }
    let parsed;
    try{ parsed = Store.parseImport(text); }
    catch(e){ await UI.alert({title:'Can\'t import this', msg: (e && e.message) || 'This does not look like a Gym Log backup.', icon:'warn'}); return; }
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
        ${sm.future ? `<div class="pf-imp-safe" style="color:var(--warn)">${ic('warn', 15)}<span>${esc(plural(sm.future, 'workout'))} in this backup ${sm.future === 1 ? 'is' : 'are'} dated in the future — check your phone’s date, or delete ${sm.future === 1 ? 'it' : 'them'} from History after importing.</span></div>` : ''}
        <button class="btn primary block lg" data-act="pf:impApply" data-mode="merge">${ic('layers')}Merge (recommended)</button>
        <p class="pf-imp-note">Adds workouts you don't have yet. Nothing on this phone is deleted.</p>
        <button class="btn danger block" data-act="pf:impApply" data-mode="replace">Replace everything</button>
        <p class="pf-imp-note">Deletes what's on this phone and uses the backup instead.</p>
        <div class="pf-imp-safe">${ic('shield', 15)}<span>A safety copy of your current data is saved first, so you can undo this from Backup &amp; data.</span></div>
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
      await UI.alert({title: mode === 'replace' ? 'Nothing was replaced' : 'Couldn\u2019t import this backup', msg: (e && e.message) || 'Your data was not changed.', icon:'warn'});
      return;
    }
    pending = null;
    try{ Theme.apply(); }catch(e){}
    if(S.sessions.length){ S.profile.onboarded = true; delete S.meta.onb; }
    safe(() => markEarnedSilently(), 0);
    safe(() => syncGoals(), false);
    Store.commit(); Store.flush();
    const added = (res && res.added) || 0;
    const msg = mode === 'replace' ? 'Restored ' + plural(S.sessions.length, 'workout') : added ? 'Added ' + plural(added, 'workout') : 'Already up to date — nothing new to add';
    Router.tab('home');
    UI.toast(msg, {type:'ok', ms:3500});
  }
  function pasteSheet(){
    const sh = UI.sheet({title:'Paste backup text', cls:'pf-sheet', body: `
      <p class="small muted mb-3">Paste the text you copied with “Copy backup as text”, or the contents of a backup file.</p>
      <textarea class="input mono pf-paste" id="pf-paste" placeholder="{&quot;app&quot;:&quot;gymlog&quot;, …}" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>`,
      footer: `<button class="btn ghost" data-act="ui:close">Cancel</button><button class="btn primary" data-act="pf:pasteGo">Continue</button>`});
    return sh;
  }
  async function pickFile(){
    const text = await Files.pickText();
    if(text == null) return;
    await importText(text);
  }
  function importMenu(){
    return UI.choose({title:'Restore a backup', options:[
      {value:'file', label:'From a file', sub:'Choose a .json backup', icon:'folder'},
      {value:'paste', label:'Paste backup text', sub:'From “Copy backup as text”', icon:'clipboard'},
    ]}).then(v => { if(v === 'file') pickFile(); else if(v === 'paste') pasteSheet(); });
  }

  /* --- reset --- */
  /* everything the original Gym Log (v1) kept in this browser */
  const V1_KEYS = ['gymlog', 'gymlog_bonus', 'gymlog_variants', 'gymlog_draft', 'gymlog_theme', 'gymlog_named_v1', 'gymlog_v1_snapshot'];
  function v1Info(){
    const keys = [];
    let workouts = 0;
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
        <div class="pf-rs-hd"><span class="pf-rs-ic">${ic('trash')}</span><p>Every workout, routine, body log entry and setting on this device will be deleted.</p></div>
        ${v1.keys.length ? `<div class="pf-rs-v1" id="pf-rs-v1">
          <span class="grow"><b>Also delete original Gym Log data</b><small>${esc(v1.workouts ? plural(v1.workouts, 'workout') + ' from the first version of the app are still stored here.' : 'Data from the first version of the app is still stored here.')}</small></span>
          ${UI.switch('pf:resetV1', true)}
        </div>` : ''}
        <div class="field mt-4"><label for="pf-rs-in">Type DELETE to confirm</label>
          <input class="input" id="pf-rs-in" type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="DELETE" data-input="pf:resetType" data-enter="pf:resetGo">
        </div>
        <div class="pf-imp-safe">${ic('shield', 15)}<span>A safety copy is saved first, so you can undo this from Backup &amp; data.</span></div>`,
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
     ROUTE: onboarding (full screen)
     Every step is its own history entry — Router.go('onboarding', {step}) —
     so the phone's Back button walks back through the steps, like the
     on-screen ‹ button. First-run answers and the step live in S.meta.onb,
     so a reload (or the OS killing the tab) resumes at the same step.
     A re-run from Settings keeps its answers in memory (keyed by a flow id).
     ================================================================== */
  const OB_LAST = 6;
  const OB_DAYS = [2, 3, 4, 5, 6];
  let ob = null;          /* answers of the flow on screen */
  let obStep = 0;         /* step on screen */
  let obParams = {};      /* route params on screen */
  let obRerun = null;     /* re-run answers {flow, goal, …} */
  let obBooted = false;   /* the resume-after-reload check has run */
  let obLast = -1;        /* last rendered step → slide direction */
  const unitsNow = () => S.settings.units === 'lb' ? 'lb' : 'kg';
  const isRerun = (params) => !!(params && params.rerun);
  function obClean(o){
    o = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    const ok = (arr, v) => arr.some(x => x.v === v) ? v : null;
    return {
      goal: ok(GOALS, o.goal), level: ok(LEVELS, o.level), where: ok(WHERE, o.where),
      days: OB_DAYS.includes(Number(o.days)) ? Number(o.days) : null,
      units: o.units === 'lb' || o.units === 'kg' ? o.units : unitsNow(),
      name: typeof o.name === 'string' ? o.name.slice(0, 40) : '',
      step: clamp(Math.round(Number(o.step)) || 0, 0, OB_LAST),
    };
  }
  function obFromProfile(flow){
    const p = S.profile || {};
    const o = obClean({goal: p.goal, level: p.level, where: p.where, days: isNum(p.weeklyTarget) ? clamp(Math.round(p.weeklyTarget), 2, 6) : null, units: unitsNow(), name: nameOf(), step: 1});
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
  const obFirstMissing = (o) => !o.goal ? 1 : !o.level ? 2 : !o.where ? 3 : !o.days ? 4 : OB_LAST;
  function obStepFor(params, o){
    const rr = isRerun(params);
    let s = params && params.step != null ? Math.round(Number(params.step)) : (rr ? 1 : 0);
    if(!isNum(s)) s = rr ? 1 : 0;
    return clamp(Math.min(s, obFirstMissing(o)), rr ? 1 : 0, OB_LAST);
  }
  /* persist first-run answers (debounced save; flushed on pagehide) */
  function obSave(){ if(!isRerun(obParams)) Store.commit(); }

  /* ---- plan recommendation ---- */
  const progs = () => (typeof PROGRAMS !== 'undefined' && Array.isArray(PROGRAMS)) ? PROGRAMS : [];
  const progById = (id) => progs().find(p => p && p.id === id && Array.isArray(p.days) && p.days.length) || null;
  /* equipment each answer allows (null = everything) */
  const EQ_OK = {
    gym: null,
    basic: ['barbell', 'dumbbell', 'bodyweight', 'ezbar', 'kettlebell', 'band'],
    home: ['dumbbell', 'bodyweight', 'kettlebell', 'band'],
    bodyweight: ['bodyweight'],
  };
  const EQ_NAME = {barbell:'a barbell', dumbbell:'dumbbells', machine:'machines', cable:'cables', smith:'a Smith machine', kettlebell:'kettlebells', band:'bands', ezbar:'an EZ bar', trapbar:'a trap bar', cardio:'cardio machines', other:'extra equipment'};
  function recommend(){
    const days = ob.days || 3;
    const first = (...ids) => ids.find(id => progById(id)) || null;
    let id = null;
    switch(ob.where){
      case 'bodyweight': id = first('bw3', 'home3'); break;
      case 'home': id = first('home3', 'bw3'); break;
      /* basic gym: strength goals get the barbell 5×5 at any frequency (extra days = lighter technique work) */
      case 'basic': id = ob.goal === 'strength' ? first('str5', 'fw3', 'fb3') : first('fw3', 'fb3', 'str5'); break;
      default:
        if(ob.goal === 'strength') id = days <= 3 || (days === 4 && ob.level === 'beginner') ? first('str5', 'fb3') : first('ul4', 'str5');
        else if(ob.level === 'beginner') id = days >= 4 ? first('ul4', 'fb3') : first('fb3');
        else if(days >= 5 && ob.goal === 'muscle') id = first('ppl', 'ul4');
        else if(days >= 4) id = first('ul4', 'ppl');
        else if(ob.goal === 'muscle') id = first('ppl', 'fb3');
        else id = first('fb3');
    }
    return id || (progs().find(p => p && Array.isArray(p.days) && p.days.length) || {}).id || null;
  }
  /* fixed weekdays a week-mode program schedules (null for rotation) */
  const schedDays = (p) => (p.mode || 'week') === 'week' && Array.isArray(p.schedule) && p.schedule.length ? p.schedule.length : null;
  /* weekly target: never more than a week-mode plan schedules; rotation plans take the days picked */
  function obTarget(p){
    const days = ob.days || (p && p.perWeek) || tgt();
    const sd = p ? schedDays(p) : null;
    return sd ? Math.min(days, sd) : days;
  }
  /* equipment the program uses that the user said they don't have */
  function missingEquip(p){
    const ok = EQ_OK[ob.where];
    if(!ok) return [];
    const out = [];
    for(const d of p.days || []) for(const r of d.ex || []){
      if(!Array.isArray(r) || !Ex.exists(r[0])) continue;
      const eq = Ex.get(r[0]).eq || 'other';
      if(!ok.includes(eq) && !out.includes(eq)) out.push(eq);
    }
    return out;
  }
  const andList = (a) => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  function obValid(){
    switch(obStep){
      case 1: return !!ob.goal;
      case 2: return !!ob.level;
      case 3: return !!ob.where;
      case 4: return !!ob.days;
      default: return true;
    }
  }
  function choiceCard(field, o){
    const on = ob[field] === o.v;
    return `<button class="pf-ob-card${on ? ' on' : ''}" data-act="pf:obPick" data-f="${field}" data-v="${esc(o.v)}" aria-pressed="${on}">
      <span class="pf-ob-ic">${ic(o.icon)}</span>
      <span class="pf-ob-ct"><b>${esc(o.l)}</b><span>${esc(o.sub)}</span></span>
      <span class="pf-ob-ck">${ic('check', 16)}</span>
    </button>`;
  }
  const DAY_HINT = {2:'Short on time? Two solid sessions still move you forward.', 3:'The sweet spot for most people.', 4:'Great for building muscle — each muscle twice a week.', 5:'Lots of training. Sleep and food matter even more.', 6:'High volume. Keep some sessions lighter.'};
  function obHead(title, sub){ return `<div class="pf-ob-k">Step ${obStep} of ${OB_LAST}</div><h2 class="pf-ob-h">${esc(title)}</h2>${sub ? `<p class="pf-ob-p">${esc(sub)}</p>` : ''}`; }
  function obStepHtml(){
    switch(obStep){
      case 0: return `<div class="pf-ob-welcome">
          <div class="pf-ob-logo">${ic('logo')}</div>
          <h1 class="pf-ob-title">${esc(APP_NAME)}</h1>
          <p class="pf-ob-lead">Your training log — offline and private</p>
          <ul class="pf-ob-feats">
            <li><span>${ic('calendar-check')}</span><div><b>A plan that fits you</b><small>Pick a proven program or build your own</small></div></li>
            <li><span>${ic('timer')}</span><div><b>Log sets in seconds</b><small>Smart targets, rest timer and live PRs</small></div></li>
            <li><span>${ic('chart')}</span><div><b>Watch yourself progress</b><small>Charts, records, streaks and badges</small></div></li>
            <li><span>${ic('lock')}</span><div><b>Private by design</b><small>No account — your data stays on this phone</small></div></li>
          </ul>
        </div>`;
      case 1: return obHead('What\'s your main goal?', 'We\'ll suggest a plan that fits.') + `<div class="pf-ob-cards">${GOALS.map(o => choiceCard('goal', o)).join('')}</div>`;
      case 2: return obHead('How experienced are you?', 'Be honest — it helps us pick the right starting point.') + `<div class="pf-ob-cards">${LEVELS.map(o => choiceCard('level', o)).join('')}</div>`;
      case 3: return obHead('Where do you train?', 'So your plan only uses equipment you have.') + `<div class="pf-ob-cards">${WHERE.map(o => choiceCard('where', o)).join('')}</div>`;
      case 4: return obHead('How many days a week?', 'Pick what you can keep up — consistency beats intensity.') + `
          <div class="pf-ob-days">${OB_DAYS.map(d => `<button class="pf-ob-day${ob.days === d ? ' on' : ''}" data-act="pf:obPick" data-f="days" data-v="${d}" aria-pressed="${ob.days === d}"><b class="num">${d}</b><span>days</span></button>`).join('')}</div>
          <p class="pf-ob-hint" id="pf-ob-hint">${ob.days ? esc(DAY_HINT[ob.days]) : 'You can change this any time in Goals.'}</p>`;
      case 5: return obHead('A few last details', null) + `
          <div class="pf-lbl">Weight units</div>
          <div class="pf-ob-units">
            ${[['kg', 'Kilograms', 'kg'], ['lb', 'Pounds', 'lb']].map(([v, l, s]) => `<button class="pf-ob-unit${ob.units === v ? ' on' : ''}" data-act="pf:obPick" data-f="units" data-v="${v}" aria-pressed="${ob.units === v}"><b>${s}</b><span>${l}</span></button>`).join('')}
          </div>
          <div class="field mt-6"><label for="pf-ob-name">Your name <span class="pf-opt">optional</span></label>
            <input class="input" id="pf-ob-name" type="text" maxlength="40" autocomplete="given-name" autocapitalize="words" enterkeyhint="done" placeholder="What should we call you?" value="${esc(ob.name)}" data-input="pf:obName" data-enter="pf:blur">
          </div>`;
      case 6: return obRecHtml();
    }
    return '';
  }
  function obRecHtml(){
    const p = progById(recommend());
    const why = [labelOf(GOALS, ob.goal), labelOf(LEVELS, ob.level), labelOf(WHERE, ob.where), ob.days ? ob.days + ' days a week' : ''].filter(Boolean);
    let h = `<div class="pf-ob-k">Your plan</div><h2 class="pf-ob-h">${p ? 'We recommend' : 'Build your own'}</h2>`;
    if(!p) return h + `<p class="pf-ob-p">Create routines from the exercise library and schedule them on your week.</p>`;
    const sd = schedDays(p);
    const target = obTarget(p);
    const sched = sd ? p.schedule.map(d => D.dayName(d, 'short')).join(' · ') : 'Runs in order — do the next one whenever you train';
    /* how the plan fits the days picked: week plans cap the goal at their training days; rotations take the days picked */
    const per = isNum(p.perWeek) && p.perWeek > 0 ? p.perWeek : null;
    const range = /(\d+)\s*[–-]\s*(\d+)\s*days?/i.exec(p.short || '');   /* e.g. "3–6 days · push, pull, legs" */
    const lo = range ? +range[1] : per, hi = range ? +range[2] : per;
    let goalLine = 'Weekly goal: ' + plural(target, 'workout');
    if(sd && target < (ob.days || target)) goalLine = `Weekly goal set to ${target} to match the plan's training days`;
    else if(!sd && hi && target > hi) goalLine += ` — built for ${hi}, so keep the extra sessions lighter`;
    else if(!sd && lo && target < lo) goalLine += ' — it simply picks up where you left off';
    const need = missingEquip(p).map(eq => EQ_NAME[eq] || eq);
    const have = S.templates.some(t => t.prog === p.id);
    h += `<section class="hero-card pf-ob-prog">
      <span class="tag accent">${ic('sparkle')}Best match</span>
      <h3>${esc(p.name)}</h3>
      <div class="pf-ob-short">${esc(p.short || '')}</div>
      <p>${esc(p.desc || '')}</p>
      <div class="pf-ob-plan">
        ${(p.days || []).map(d => { const n = (d.ex || []).filter(r => Array.isArray(r) && Ex.exists(r[0])).length; return `<div class="pf-ob-pd"><i style="background:${TPL_COLORS[d.color] || TPL_COLORS.slate}"></i><span class="grow ellipsis">${esc(d.name)}</span><span class="muted small num">${plural(n, 'exercise')}</span></div>`; }).join('')}
      </div>
      <div class="pf-ob-facts">
        <div class="pf-ob-sched">${ic('calendar', 14)}<span>${esc(sched)}</span></div>
        <div class="pf-ob-sched" id="pf-ob-goal">${ic('target', 14)}<span>${esc(goalLine)}</span></div>
        ${need.length ? `<div class="pf-ob-sched warn" id="pf-ob-equip">${ic('warn', 14)}<span>${esc('Some exercises use ' + andList(need) + ' — swap them in the routine editor if you don’t have them.')}</span></div>` : ''}
        ${have ? `<div class="pf-ob-sched">${ic('check', 14)}<span>Already in your routines — we won't add it twice.</span></div>` : ''}
      </div>
    </section>
    <div class="pf-ob-why">${why.map(w => `<span class="tag">${esc(w)}</span>`).join('')}</div>
    <p class="pf-ob-safe">${ic('heart', 13)}<span>Train within your limits; consult a professional if you have health concerns.</span></p>`;
    return h;
  }
  function obTopHtml(){
    const rr = isRerun(obParams);
    const left = rr ? `<button class="icon-btn" data-act="pf:obClose" aria-label="Close setup">${ic('x')}</button>` : '<span class="pf-ob-sp"></span>';
    const dots = obStep > 0 ? `<div class="pf-dots" role="img" aria-label="Step ${obStep} of ${OB_LAST}">${Array.from({length: OB_LAST}, (_, i) => `<i class="${i + 1 === obStep ? 'on' : i + 1 < obStep ? 'done' : ''}"></i>`).join('')}</div>` : '';
    const right = (!rr && obStep >= 1 && obStep < OB_LAST) ? `<button class="link-btn pf-ob-skip" data-act="pf:obSkip">Skip</button>` : '<span class="pf-ob-sp"></span>';
    return left + dots + right;
  }
  function obFooterHtml(){
    const rr = isRerun(obParams);
    if(obStep === 0){
      const tip = (IS_IOS && !safe(() => Install.standalone(), true)) ? `<button class="link-btn pf-ob-tip" data-act="pf:install">${ic('phone', 14)}Tip: install to your Home Screen first</button>` : '';
      return `<button class="btn primary lg block" data-act="pf:obNext">Get started${ic('arrow-r')}</button>
        <button class="btn ghost block" data-act="pf:obRestore">${ic('upload')}Restore a backup</button>${tip}`;
    }
    if(obStep === OB_LAST){
      const p = progById(recommend());
      const own = rr && S.templates.length ? 'Keep my routines' : 'I\'ll build my own';
      return `<div class="pf-ob-row">
          <button class="btn outline lg pf-ob-back" data-act="pf:obBack" aria-label="Back">${ic('back')}</button>
          ${p ? `<button class="btn primary lg grow" data-act="pf:obFinish" data-m="plan">${ic('check')}Start with this plan</button>` : `<button class="btn primary lg grow" data-act="pf:obFinish" data-m="own">Finish</button>`}
        </div>
        <div class="pf-ob-row">
          <button class="btn ghost sm grow" data-act="pf:obFinish" data-m="programs">${ic('layers')}See all programs</button>
          ${p ? `<button class="btn ghost sm grow" data-act="pf:obFinish" data-m="own">${ic('edit')}${esc(own)}</button>` : ''}
        </div>`;
    }
    return `<div class="pf-ob-row">
      <button class="btn outline lg pf-ob-back" data-act="pf:obBack" aria-label="Back">${ic('back')}</button>
      <button class="btn primary lg grow" data-act="pf:obNext" id="pf-ob-next"${obValid() ? '' : ' disabled'}>Continue</button>
    </div>`;
  }
  function renderOnboarding(params){
    obParams = params || {};
    ob = obData(obParams);
    obStep = obStepFor(obParams, ob);
    const dir = obLast < 0 || obLast === obStep ? 0 : obStep < obLast ? -1 : 1;
    obLast = obStep;
    return `<div class="pf-ob s${obStep}" id="pf-ob">
      <div class="pf-ob-top" id="pf-ob-top">${obTopHtml()}</div>
      <div class="pf-ob-body" id="pf-ob-body"><div class="pf-ob-step${dir < 0 ? ' back' : dir === 0 ? ' still' : ''}">${obStepHtml()}</div></div>
      <div class="pf-ob-ft"><div class="pf-ob-ft-in" id="pf-ob-ft">${obFooterHtml()}</div></div>
    </div>`;
  }
  /* remember the step on screen (also when the system Back button changed it) */
  function mountOnboarding(){
    if(!isRerun(obParams) && obBooted && ob && ob.step !== obStep){ ob.step = obStep; Store.commit(); }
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
  function obFinish(mode){
    const rr = isRerun(obParams);
    const p = S.profile;
    if(ob.goal) p.goal = ob.goal;
    if(ob.level) p.level = ob.level;
    if(ob.where) p.where = ob.where;
    const nm = String(ob.name || '').trim().slice(0, 40);
    if(nm) p.name = nm;
    if(ob.units && ob.units !== S.settings.units){ S.settings.barKg = convertBar(ob.units); S.settings.units = ob.units; }
    let added = 0, planName = '', target = ob.days || null;
    if(mode === 'plan'){
      const id = recommend();
      const prog = progById(id);
      if(prog){
        planName = prog.name;
        const existing = S.templates.filter(t => t.prog === id && !t.archived).sort((a, b) => (a.created || 0) - (b.created || 0));
        if(existing.length){
          /* never add a program twice — make the routines you already have the plan */
          const ids = existing.slice(0, Math.max(1, (prog.days || []).length)).map(t => t.id);
          S.plan = {mode: prog.mode || 'week', name: prog.name, week: {}, order: []};
          if((prog.mode || 'week') === 'week' && Array.isArray(prog.schedule)) prog.schedule.forEach((dow, i) => { if(ids[i]) S.plan.week[String(dow)] = ids[i]; });
          else S.plan.order = ids;
        } else {
          added = safe(() => Tpl.addProgram(id, true), []).length;
        }
        target = obTarget(prog);
      }
    }
    if(target) p.weeklyTarget = target;
    if(ob.goal && ob.level) S.meta.pfAsked = Date.now();
    p.onboarded = true;
    delete S.meta.onb;
    Store.commit();
    obRerun = null; obLast = -1;
    Router.tab('home');
    if(mode === 'programs') Router.go('programs');
    const cut = mode === 'plan' && planName && ob.days && target < ob.days;
    if(mode === 'plan' && planName) UI.toast((added ? planName + ' added' : 'Plan updated: ' + planName) + (cut ? ' · weekly goal ' + target : added ? ' — you\'re all set' : ''), {type:'ok', ms:3200});
    else if(mode !== 'skip' && !rr) UI.toast('You\'re all set' + (nm ? ', ' + nm : ''), {type:'ok'});
    else if(rr) UI.toast('Profile updated', {type:'ok'});
  }

  /* ==================================================================
     ROUTE: about
     ================================================================== */
  function renderAbout(){
    lastRev = Store.rev;
    const item = (icon, color, title, text) => `<div class="pf-about-it">${tile(icon, color)}<div class="grow"><b>${esc(title)}</b><p>${text}</p></div></div>`;
    return UI.hdr({title:'About', back:true}) + `
      <div class="pf-about-hero rise">
        <div class="pf-app-icon">${ic('logo')}</div>
        <h2>${esc(APP_NAME)}</h2>
        <div class="muted small">Version ${esc(APP_VERSION)}</div>
      </div>
      <div class="card pf-about rise" style="--i:1">
        ${item('shield', COL.teal, 'Private by design', 'All your data stays on this device. Nothing is uploaded — no accounts, no ads, no tracking.')}
        ${item('download', COL.blue, 'How backups work', 'Gym Log saves as you go. A backup is one file with everything in it — export it now and then and keep it in Files, Drive or email. Import it on any phone to pick up where you left off.')}
        ${item('phone', COL.indigo, 'Where your data lives', 'In this browser\'s storage on this phone. A different browser, a private tab or the Home Screen app each keep their own separate log. Clearing website data deletes it — so keep a backup.')}
        ${item('heart', COL.rose, 'Built on the original Gym Log', 'Version 2 keeps everything the original did — your split, history, PRs and progression — and adds plans, charts, tools and more. Old backups import automatically.')}
      </div>
      <button class="btn tinted block mt-4" data-act="nav:go" data-to="data">${ic('shield')}Back up now</button>
      <p class="pf-foot">${ic('lock', 13)}<span>Works offline · no sign-up needed</span></p>`;
  }

  /* ==================================================================
     REGISTRATION
     ================================================================== */
  const revealSoon = (route, ms) => setTimeout(() => { const c = Router.cur(); if(c && c.name === route && !Router.overlays().length) revealNew(); }, ms);
  Router.register('profile', {tab:'profile', render: renderProfile, mount(){ revealSoon('profile', 350); }});
  Router.register('goals', {tab:'profile', render: renderGoals});
  Router.register('achievements', {tab:'profile', render: renderAchievements, mount(){ revealSoon('achievements', 200); }});
  Router.register('tools', {tab:'profile', render: renderTools});
  Router.register('settings', {tab:'profile', render: renderSettings});
  Router.register('data', {tab:'profile', render: renderData});
  Router.register('about', {tab:'profile', render: renderAbout});
  Router.register('onboarding', {tab:null, full:true, hideResume:true, render: renderOnboarding, mount: mountOnboarding});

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

  /* reloaded mid-onboarding: rebuild the step history so the user lands on the same step and Back still works */
  App._afterBoot.push(() => {
    const c = Router.cur();
    const resume = c && c.name === 'onboarding' && !isRerun(c.params) && Router.routes().length === 1 && !S.profile.onboarded && S.meta.onb;
    const o = resume ? obClean(S.meta.onb) : null;
    const to = o ? Math.min(o.step, obFirstMissing(o)) : 0;
    obBooted = true;
    for(let s = 1; s <= to; s++) Router.go('onboarding', {step: s}, {anim: s === to ? 'fade' : 'none'});
  });
  App._afterBoot.push(() => {
    let changed = false;
    if(S.sessions.length && !DEFS.some(d => earned(d.id))) changed = safe(() => markEarnedSilently(), 0) > 0 || changed;
    if(safe(() => syncGoals(), false)) changed = true;
    if(changed) Store.commit();
  });

  /* ==================================================================
     ACTIONS
     ================================================================== */
  Act.on({
    'pf:blur': (el) => el.blur(),
    'pf:body': () => Router.go('body'),
    'pf:install': () => Install.guide(),
    'pf:editName': async () => {
      const v = await UI.prompt({title:'Your name', msg:'Shown on your profile and home screen.', value: nameOf(), placeholder:'First name', maxlength:40, ok:'Save'});
      if(v == null) return;
      S.profile.name = String(v).trim().slice(0, 40);
      Store.commit();
      Router.refresh();
    },

    /* goals */
    'pf:target': (el) => {
      const v = clamp(tgt() + (+el.dataset.d || 0), 1, 7);
      if(v === S.profile.weeklyTarget) return;
      S.profile.weeklyTarget = v;
      Store.commit();
      haptic(8);
      Router.refresh();
    },
    'pf:bwGoal': (el) => {
      const raw = String(el.value || '').trim();
      if(!Array.isArray(S.goals)) S.goals = [];
      const g = bwGoal();
      if(!raw){
        if(!g) return;
        const before = S.goals.slice();
        S.goals = S.goals.filter(x => x !== g);
        commit();
        patchBw();
        UI.toast('Weight goal removed', {action:{label:'Undo', fn: () => { S.goals = before; Store.commit(); }}});
        return;
      }
      const kg = U.toKg(raw);
      if(kg == null || kg < 20 || kg > 400){
        UI.toast('Enter a weight between ' + U.fmt(20, 0) + ' and ' + U.fmt(400, 0), {type:'err'});
        el.value = g ? U.input(g.target) : '';
        return;
      }
      /* stored exactly as converted — rounding the kg value made 180 lb come back as 180.01 */
      if(g && !g.doneAt){ if(Math.abs(g.target - kg) < 1e-9) return; g.target = kg; }
      else S.goals.push({id: uid('g_'), type:'bw', target: kg, created: Date.now()});
      commit();
      patchBw();
      UI.toast('Weight goal set: ' + U.fmt(kg), {type:'ok'});
    },
    'pf:logBw': () => BodyUI.logWeight(),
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
    /* an achieved goal stays as a record; "New target" adds the next one for the same lift */
    'pf:liftNew': (el) => { const g = liftGoals().find(x => x.id === el.dataset.id); if(g) addLift(g.exId); },
    'pf:liftEdit': (el) => { const g = liftGoals().find(x => x.id === el.dataset.id); if(g) editLift(g); },
    'pf:liftDel': (el) => {
      const g = (S.goals || []).find(x => x && x.id === el.dataset.id);
      if(!g) return;
      const before = S.goals.slice();
      S.goals = S.goals.filter(x => x !== g);
      Store.commit();
      Router.refresh();
      UI.toast('Goal removed', {action:{label:'Undo', fn: () => { S.goals = before; Store.commit(); if(Router.cur().name === 'goals') Router.refresh(); }}});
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
      commit();
      if(k === 'sound' && el.checked) Fx.beep('tick');
      if(k === 'vibrate' && el.checked) Fx.vibe(30);
      if(k === 'keepAwake'){ try{ if(el.checked && S.active) Wake.on(); else if(!el.checked) Wake.off(); }catch(e){} }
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
      Store.commit();
      Router.refresh();
    },
    'pf:theme': (el) => {
      const v = THEME_MODES.includes(el.dataset.v) ? el.dataset.v : 'sun';
      if(v === S.settings.theme) return;
      S.settings.theme = v;
      Theme.apply({fade: true, force: true});
      Store.commit();
      Router.refresh();
    },
    'pf:accent': (el) => {
      const v = el.dataset.v;
      if(!SEASONS.some(a => a.id === v) || v === S.settings.accent) return;
      S.settings.accent = v;
      Theme.apply({force: true});
      Store.commit();
      Router.refresh();
    },
    'pf:prog': (el) => { const v = el.dataset.v === 'all' ? 'all' : 'top'; if(v === S.settings.progression) return; S.settings.progression = v; Store.commit(); Router.refresh(); },
    'pf:week': (el) => { const v = el.dataset.v === '0' ? 0 : 1; if(v === S.settings.weekStart) return; S.settings.weekStart = v; Store.commit(); Router.refresh(); },
    'pf:rest': async () => {
      const cur = isNum(S.settings.restSec) ? S.settings.restSec : 90;
      const opts = REST_OPTS.slice();
      if(!opts.includes(cur)) opts.push(cur), opts.sort((a, b) => a - b);
      const v = await UI.choose({title:'Default rest', value: cur, options: opts.map(s => ({value: s, label: F.rest(s), sub: s === 90 ? 'A good default for most lifts' : s === 180 ? 'Heavy compound lifts' : s === 60 ? 'Isolation and light work' : ''}))});
      if(!isNum(v) || v === cur) return;
      S.settings.restSec = v;
      Store.commit();
      Router.refresh();
    },
    'pf:bar': async () => {
      const lb = U.isLb();
      const cur = U.barDisp();
      const names = lb ? {45:'Standard barbell', 35:'Women\'s bar', 25:'Technique bar'} : {20:'Olympic bar', 15:'Women\'s Olympic bar', 10:'Technique or EZ bar'};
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
      Store.commit();
      Router.refresh();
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
        const go = await UI.confirm({title:'No weekly schedule yet', msg: S.plan && S.plan.mode === 'rotation' ? 'Your plan runs in order rather than on fixed days. Switch it to a weekly schedule to add it to your calendar.' : 'Schedule your routines on weekdays first, then add them to your calendar.', ok:'Open my plan', icon:'calendar'});
        if(go) Router.go('plan');
        return;
      }
      const prev = (S.meta && typeof S.meta.pfIcsTime === 'string') ? S.meta.pfIcsTime : '18:00';
      const v = await UI.prompt({title:'What time do you train?', msg:'Adds a weekly 1-hour event for each scheduled day.', type:'time', value: prev, ok:'Create calendar file'});
      if(v == null) return;
      const m = String(v).trim().match(/^(\d{1,2})[:.](\d{2})/);
      if(!m || +m[1] > 23 || +m[2] > 59){ UI.toast('Enter a time like 18:00', {type:'err'}); return; }
      S.meta.pfIcsTime = pad2(+m[1]) + ':' + m[2];
      commit();
      const {text, events} = buildICS(+m[1], +m[2]);
      const res = await Files.save('gymlog-schedule.ics', 'text/calendar', text);
      if(res === 'shared' || res === 'downloaded') UI.toast(plural(events, 'weekly event') + ' ready — open the file to add them', {type:'ok', ms:3500});
      else if(res === 'failed') UI.toast('Could not create the file', {type:'err'});
    },
    'pf:restoreSnap': async () => {
      const all = (Store.getSnapshots ? Store.getSnapshots() : [Store.getSnapshot()]).filter(x => x && x.state);
      if(!all.length){ UI.toast('Nothing to restore'); return; }
      let snap = all[0];
      if(all.length > 1){
        const key = await UI.choose({title:'Restore a safety copy', options: all.map(x => ({value: x.key, icon:'refresh',
          label: x.reason ? x.reason.charAt(0).toUpperCase() + x.reason.slice(1) : 'Safety copy',
          sub: D.short(D.fromTs(x.at || Date.now())) + ' · ' + D.time(x.at || Date.now()) + ' · ' + plural(x.sessions || 0, 'workout')}))});
        if(!key) return;
        snap = all.find(x => x.key === key) || all[0];
      }
      const ok = await UI.confirm({title:'Undo last import or reset?', msg:'Brings back your data as it was ' + D.short(D.fromTs(snap.at || Date.now())) + ' at ' + D.time(snap.at || Date.now()) + (snap.reason ? ' (' + snap.reason + ')' : '') + '. Anything logged since then will be replaced.', ok:'Restore', icon:'refresh'});
      if(!ok) return;
      if(!Store.restoreSnapshot(snap.key)){ UI.toast('Could not restore', {type:'err'}); return; }
      try{ Theme.apply(); }catch(e){}
      Router.tab('home');
      UI.toast('Data restored', {type:'ok'});
    },
    'pf:reset': async () => {
      const ok = await UI.confirm({title:'Delete everything?', msg:'All workouts, routines, body log and settings on this device will be deleted. Export a backup first if you might want them back.', ok:'Continue', danger:true});
      if(!ok) return;
      const r = await resetSheet();
      if(!r) return;
      /* never delete without a safety copy to undo from */
      if(!Store.snapshot('before reset')){
        await UI.alert({title:'Nothing was deleted', msg:'We couldn\u2019t save a safety copy first \u2014 storage may be full or blocked. Export a backup, then try again.', icon:'warn'});
        return;
      }
      if(r.v1) for(const k of V1_KEYS){ try{ localStorage.removeItem(k); }catch(e){} }
      try{ Wake.off(); }catch(e){}
      Store.replace(defaultState());
      try{ Theme.apply(); }catch(e){}
      scanCache = null; obRerun = null; obLast = -1;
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

    /* onboarding */
    'pf:obPick': (el) => {
      const f = el.dataset.f;
      if(!ob || !['goal', 'level', 'where', 'days', 'units'].includes(f)) return;
      ob[f] = f === 'days' ? +el.dataset.v : el.dataset.v;
      obSave();
      const group = el.parentElement;
      if(group) $$('[data-act="pf:obPick"]', group).forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      if(f === 'days'){ const hEl = $('#pf-ob-hint'); if(hEl) hEl.textContent = DAY_HINT[ob.days] || ''; }
      const nx = $('#pf-ob-next'); if(nx) nx.disabled = !obValid();
      haptic(6);
    },
    'pf:obName': (el) => { if(!ob) return; ob.name = String(el.value || '').slice(0, 40); obSave(); },
    'pf:obNext': () => {
      if(!ob || !obValid() || obStep >= OB_LAST) return;
      blurActive();
      obGo(obStep + 1);
    },
    'pf:obBack': () => {
      blurActive();
      /* the entry below is the previous step (or, for a re-run, the screen it was opened from) */
      if(Router.routes().length > 1) Router.back();
      else if(obStep > (isRerun(obParams) ? 1 : 0)) Router.replace('onboarding', Object.assign({}, obParams, {step: obStep - 1}));
    },
    'pf:obClose': () => obExit(),
    'pf:obSkip': () => obFinish('skip'),
    'pf:obFinish': (el) => obFinish(el.dataset.m || 'own'),
    'pf:obRestore': () => importMenu(),
  });

  function patchBw(){
    const st = $('#pf-bw-st'), bar = $('#pf-bw-bar');
    const b = bwBlock();
    if(st) st.innerHTML = b.status;
    if(bar) bar.innerHTML = b.bar;
  }
  /* one-rep max target prompt → kg (unrounded) or null */
  async function askLift(exId, g){
    const st = liftState(g || {exId, target: 1});
    let value = '';
    if(g) value = U.input(g.target);
    else if(st.cur > 0){
      /* suggest the next loadable step ~5–10 % above the current Est. 1RM */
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
    Store.commit();
    if(Router.cur().name === 'goals') Router.refresh();
    UI.toast('Goal added', {type:'ok'});
  }
  async function editLift(g){
    const kg = await askLift(g.exId, g);
    if(kg == null) return;
    g.target = kg;
    syncGoals();
    Store.commit();
    if(Router.cur().name === 'goals') Router.refresh();
  }
})();
