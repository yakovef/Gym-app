/* =====================================================================
   HOME (hm) — "My forest": the first screen.
   The living forest fills the top (Forest engine + Grove data: the oak is
   the level, one tree per training week, blossoms for records, animals for
   badges; the sky follows the real sun). Directly under it: what to train
   today and ONE start button. Everything else is below the fold.
   Everything is derived from S on every render.
   ===================================================================== */
(() => {
  'use strict';

  const SNOOZE_MS = 7 * 864e5;
  const K = { file:'hm.file', install:'hm.install', backup:'hm.backup', start:'hm.start', preview:'hm.preview', old:'hm.old' };
  /* the colours are mixed by the browser (color-mix): iOS 16.2 / Chrome 111 or later. Older ones still run but look off. */
  const OLD_BROWSER = (() => { try{ return !(window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, red 50%, blue)')); }catch(e){ return false; } })();
  /* S.meta.tips keys for the install step: guide opened / user confirmed it's on the Home Screen */
  const TIP = { installSeen:'hm.install', installed:'hm.installed' };
  const PR_KIND = { e1rm:'Est. 1RM', weight:'Heaviest', reps:'Most reps', time:'Longest', distance:'Farthest' };
  const PR_PRIORITY = { weight:0, e1rm:1, reps:2, time:3, distance:4 };

  let animated = false;        /* staggered entrance only on the first render of the session */
  let tickFn = null;           /* live clock for the in-progress card */
  let refreshTimer = null;
  let lastDay = null, lastGreeting = null;
  let scene = null, sceneEl = null, sceneTicks = 0;   /* forest controller + its persistent host node (survives re-renders) */

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const today = () => D.today();
  const weekday = (key) => D.fmt(key, {weekday:'long'});
  const meta = () => { if(!S.meta.dismissed || typeof S.meta.dismissed !== 'object') S.meta.dismissed = {}; if(!S.meta.tips || typeof S.meta.tips !== 'object') S.meta.tips = {}; return S.meta; };
  /* dismissed? snooze=true → only for 7 days */
  function isDismissed(key, snooze){
    const t = S.meta.dismissed && S.meta.dismissed[key];
    if(!t) return false;
    return snooze ? (Date.now() - t) < SNOOZE_MS : true;
  }
  /* "yesterday", "Monday", "Mar 3" — for use mid-sentence */
  function relLower(key){ const r = D.rel(key); return /^(Today|Yesterday|Tomorrow)$/.test(r) ? r.toLowerCase() : r; }
  function firstName(){ return String(S.profile.name || '').trim().split(/\s+/)[0] || ''; }
  function initials(){
    const w = String(S.profile.name || '').trim().split(/\s+/).filter(Boolean);
    if(!w.length) return '';
    const f = (s) => Array.from(s)[0] || '';
    return (f(w[0]) + (w.length > 1 ? f(w[w.length - 1]) : '')).toUpperCase();
  }
  /* "4 × 6–8", "3 × 10", "3 sets" */
  function target(e){
    const n = e.sets || 3;
    const type = Ex.type(e.exId);
    if(type === 't' || type === 'cd' || !isNum(e.lo)) return plural(n, 'set');
    const hi = isNum(e.hi) ? e.hi : e.lo;
    return n + ' × ' + (hi !== e.lo ? e.lo + '–' + hi : e.lo);
  }
  function mainSessionsOn(key){ return Calc.onDate(key).filter(s => !s.bonus); }
  function latest(arr){ let b = null; for(const s of arr) if(!b || (s.start || 0) > (b.start || 0)) b = s; return b; }
  /* percent change, or null when there is nothing to compare against */
  const num0 = (x) => isNum(x) ? x : 0;   /* corrupt/legacy numbers never leak NaN into the UI */
  function pctChange(cur, prev){ return (isNum(prev) && prev > 0 && isNum(cur)) ? (cur - prev) / prev : null; }
  /* deltas share one visual language with Progress: ▲ green (more), ▼ neutral (less — information, not failure) */
  function deltaHtml(p){
    if(p == null) return '';
    if(Math.abs(p) < 0.005) return '<span class="hm-dl hm-dl-flat">Same as last wk</span>';
    const up = p > 0;
    const v = Math.min(999, Math.round(Math.abs(p) * 100));
    return `<span class="hm-dl ${up ? 'hm-dl-up' : 'hm-dl-down'}">${up ? '▲' : '▼'} ${v}%</span> <span class="hm-vs">vs last wk</span>`;
  }
  /* F.vol ("10,215 kg", "318 t", "701k lb") split into number + unit for big-number tiles */
  function volParts(kg){
    const s = F.vol(isNum(kg) && kg > 0 ? kg : 0);
    const i = s.lastIndexOf(' ');
    return i > 0 ? {n: s.slice(0, i), u: s.slice(i + 1)} : {n: s, u: ''};
  }

  /* ------------------------------------------------------------------
     the user's start + this week's goal
     Days/weeks before the user started (first session or profile.createdAt,
     whichever is earlier) are never "missed"; the signup week is pro-rated.
     ------------------------------------------------------------------ */
  let skMemo = {rev: null, day: '', v: ''};
  function startKey(){
    const t = today();
    if(skMemo.rev === Store.rev && skMemo.day === t) return skMemo.v;
    let k = null;
    for(const s of Calc.sessions()) if(s && typeof s.date === 'string' && s.date.length >= 10 && (!k || s.date < k)) k = s.date;
    const c = [S.profile && S.profile.createdAt, S.meta && S.meta.created].find(x => isNum(x) && x > 0);
    if(c){ const ck = D.fromTs(c); if(!k || ck < k) k = ck; }
    const v = !k || k > t ? t : k;
    skMemo = {rev: Store.rev, day: t, v};
    return v;
  }
  function weekGoal(){
    const st = Calc.streak();
    const ws = D.weekStart(today()), we = D.add(ws, 6);
    const sk = startKey();
    const first = sk > ws;                  /* started part-way through this week */
    let goal = st.target;
    if(first){
      const planned = Plan.mode() === 'week' ? Plan.week().filter(d => d.key >= sk && d.tpl && !d.tpl.light).length : 0;
      const prorated = Math.max(1, Math.round(st.target * (D.diff(we, sk) + 1) / 7));
      goal = clamp(planned || prorated, 1, st.target);
    }
    const n = st.thisWeek;
    return {st, target: st.target, goal, first, n, left: Math.max(0, goal - n), hit: n >= goal, start: sk, nextWeek: D.add(ws, 7)};
  }
  /* Plan.upNext(), minus "missed" days from before the user started */
  function upNext(){
    const up = Object.assign({}, Plan.upNext());
    const sk = startKey();
    if(up.reason === 'missed' && up.day && up.day.key < sk){
      const done = Plan.doneThisWeek();
      const first = Plan.week().find(d => d.key >= sk && d.tpl && !d.tpl.light && !done.has(d.tpl.id));
      if(first) Object.assign(up, {tpl: first.tpl, day: first, reason: first.isToday ? 'today' : first.isPast ? 'missed' : 'next'});
      else Object.assign(up, {tpl: null, day: null, reason: 'weekDone'});
    }
    return up;
  }
  /* rotation plan that hasn't been started yet → "Day 1" */
  function planUnstarted(){
    const ids = new Set((S.plan.order || []).filter(id => Tpl.get(id)));
    return ids.size > 0 && !Calc.sessions().some(s => ids.has(s.tplId));
  }
  /* a routine for "one more to hit your goal" once every planned one is done */
  function extraPick(){
    const all = Tpl.all().filter(t => !t.light && t.ex.length);
    if(!all.length) return null;
    const done = Plan.doneThisWeek();
    const lastAt = (t) => { const s = Tpl.lastDone(t.id); return s ? (s.start || 0) : 0; };
    const fresh = all.filter(t => !done.has(t.id));
    if(fresh.length){
      const used = fresh.filter(t => lastAt(t) > 0).sort((a, b) => lastAt(b) - lastAt(a));
      return used[0] || fresh[0];
    }
    return all.slice().sort((a, b) => lastAt(a) - lastAt(b))[0];   /* everything done this week → the most rested one */
  }
  function stars(n){
    n = clamp(Math.round(n || 0), 0, 5);
    if(!n) return '';
    let h = '';
    for(let i = 1; i <= 5; i++) h += ic(i <= n ? 'star' : 'star-o', 13, i <= n ? 'hm-on' : '');
    return `<span class="hm-stars" aria-label="Rated ${n} of 5">${h}</span>`;
  }

  /* ------------------------------------------------------------------
     1 · title
     ------------------------------------------------------------------ */
  /* The forest with a quiet overlay: date + next sunrise/sunset on the left, level and "Me" on the right. */
  function sunLine(){
    const n = Theme.nextSun();
    if(!n) return '';
    return `${ic(n.name === 'sunrise' ? 'sunrise' : 'sunset', 15)}<span>${n.name === 'sunrise' ? 'Sunrise' : 'Sunset'} ${esc(D.time(+n.at))}</span>`;
  }
  function sceneBlock(){
    const lv = Grove.level();
    const ini = initials();
    const due = !!(Backup.due() || (Install.isFile() && S.sessions.length));
    const wg = weekGoal();
    const cap = S.sessions.length
      ? (wg.hit ? 'This week’s tree is full-grown' : `${wg.n} of ${wg.goal} this week`)
      : 'Your first workout plants the first tree';
    return `<section class="hm-scene" id="hm-scene" aria-label="Your forest">
      <div class="hm-art" id="hm-art"></div>
      <div class="hm-scene-top">
        <button class="hm-when" data-act="hm:sky" aria-label="Sun times">
          <span class="hm-date">${esc(D.fmt(today(), {weekday:'long', day:'numeric', month:'short'}))}</span>
          <span class="hm-sunline" id="hm-sunline">${sunLine()}</span>
        </button>
        <button class="hm-chip" data-act="hm:level" aria-label="${esc('Level: ' + lv.name)}">${ic(lv.n <= 2 ? 'sprout' : 'tree', 16)}<span>${esc(lv.name)}</span></button>
        <button class="hm-chip hm-me${ini ? '' : ' hm-noname'}" data-act="nav:go" data-to="profile" aria-label="Me: goals, settings and backup">${ini ? esc(ini) : ic('user', 18)}${due ? '<i class="hm-me-dot"></i>' : ''}</button>
      </div>
      <div class="hm-scene-cap"><span>${esc(cap)}</span></div>
    </section>`;
  }
  /* the date sits on the open sky: dark ink on a bright sky, light ink on a dark one (WCAG crossover ≈ 0.18) */
  function skyLum(hex){
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if(!m) return null;
    const n = parseInt(m[1], 16);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255);
  }
  function paintInk(){
    const host = document.getElementById('hm-scene');
    if(!host) return;
    let top = '';
    try{ top = scene && scene.palette ? scene.palette.skyTop : ''; }catch(e){ top = ''; }
    const L = skyLum(top);
    host.classList.toggle('hm-sky-bright', L != null && L > 0.18);
  }
  function mountScene(root){
    const slot = (root || document).querySelector('#hm-art');
    if(!slot) return;
    if(typeof Forest === 'undefined' || !Forest || typeof Forest.mount !== 'function'){ slot.classList.add('hm-art-none'); return; }
    try{
      if(!sceneEl){ sceneEl = document.createElement('div'); sceneEl.className = 'hm-art-in'; }
      slot.appendChild(sceneEl);
      const o = Grove.opts({onTap: onSceneTap});
      if(!scene) scene = Forest.mount(sceneEl, o); else scene.update(o);
      paintInk();
    }catch(e){ logError(e, 'home.forest'); slot.classList.add('hm-art-none'); }
  }
  function updateSky(){
    const sl = document.getElementById('hm-sunline');
    if(sl) sl.innerHTML = sunLine();
    if(!scene) return;
    try{ scene.update({sky: Theme.sky(), season: S.settings.accent || 'evergreen'}); paintInk(); }catch(e){ logError(e, 'home.sky'); }
  }
  function onSceneTap(hit){
    if(!hit) return;
    haptic(8);
    if(hit.type === 'week' && hit.key) weekSheet(hit.key);
    else if(hit.type === 'oak' || hit.type === 'animal') levelSheet(hit.type === 'animal' ? hit.key : null);
    else if(hit.type === 'sky') skySheet();
  }
  /* one week of the forest: its tree, its workouts, its records */
  function weekSheet(key){
    const w = Grove.week(key);
    const range = D.fmt(w.key, {month:'short', day:'numeric'}) + ' – ' + D.fmt(w.end, {month:'short', day:'numeric'});
    const facts = [];
    facts.push(w.count >= w.target ? `${w.count} of ${w.target} workouts — full-grown` : `${w.count} of ${plural(w.target, 'workout')}`);
    if(w.light) facts.push(plural(w.light, 'light session'));
    if(w.prs) facts.push(plural(w.prs, 'record'));
    const rows = w.sessions.map(x => { const st = Calc.sstats(x); return UI.row({icon: x.bonus ? 'heart' : 'dumbbell', iconCls:'accent', title: x.name || 'Workout',
      sub: D.fmt(x.date, {weekday:'long'}) + (st.dur ? ' · ' + F.dur(st.dur) : '') + (st.prs ? ' · ' + plural(st.prs, 'record') : ''), chev:true, act:'hm:session', data:{id: x.id}}); }).join('');
    UI.sheet({title: w.current ? 'This week' : 'Week of ' + range, body: `
      <div class="hm-wk">
        <div class="hm-wk-stage">${[1, 2, 3, 4].map(i => `<i class="${i <= w.stage ? 'on' : ''}"></i>`).join('')}</div>
        <div class="grow"><div class="hm-wk-t">${esc(w.stageName)}</div><div class="hm-wk-s">${esc(facts.join(' · '))}</div></div>
      </div>
      ${rows ? `<div class="list mt-3">${rows}</div>` : `<p class="hm-wk-none">${w.current ? 'No workouts yet this week. The first one plants a tree here.' : 'A quiet week. Nothing is lost: the forest keeps what you grew.'}</p>`}
      ${w.current && !S.active ? `<button class="btn primary block mt-4" data-act="hm:first">${ic('play')}Train now</button>` : ''}`});
  }
  /* the oak = the level; the animals = the badges */
  function levelSheet(animalId){
    const lv = Grove.level();
    const steps = Grove.LEVELS.map(l => `<div class="hm-lv-step${l.n < lv.n ? ' done' : l.n === lv.n ? ' cur' : ''}"><i></i><span>${esc(l.name)}</span><b class="num">${l.at}</b></div>`).join('');
    const animals = Grove.animals().map(a => `<div class="hm-an${a.unlocked ? ' on' : ''}${a.id === animalId ? ' hm-an-hit' : ''}">
        <span class="hm-an-ic">${Grove.icon(a.id, 22)}</span>
        <span class="grow"><b>${esc(a.name)}</b><small>${esc(a.unlocked ? a.title + ' · ' + D.rel(D.fromTs(a.unlocked)) : a.desc)}</small></span>
      </div>`).join('');
    UI.sheet({title:'Your oak', body: `
      <div class="hm-lv">
        <div class="hm-lv-name">${esc(lv.name)}</div>
        <div class="hm-lv-sub">${esc(plural(lv.workouts, 'workout'))} so far${lv.next ? ` · ${esc(String(lv.toNext))} to ${esc(lv.next.name.toLowerCase())}` : ' · fully grown'}</div>
        ${UI.bar(lv.progress, 'hm-lv-bar')}
      </div>
      <p class="hm-lv-p">The oak grows with every workout you finish and never shrinks. Each training week also plants its own tree: reach your weekly target and it is full-grown. Records make it blossom.</p>
      <div class="hm-lv-steps">${steps}</div>
      <div class="list-hd">Wildlife · ${Grove.wildlife().length} of ${Grove.ANIMALS.length}</div>
      <div class="hm-ans">${animals}</div>`});
  }
  /* why the colours are what they are right now */
  function skySheet(){
    const p = Theme.place();
    let rows = '';
    try{
      const st = Sun.sunTimes(new Date(), p.lat, p.lng), m = Sun.moonPhase(new Date());
      const t = (d) => d ? D.time(+d) : '—';
      rows = UI.row({icon:'sunrise', iconCls:'accent', title:'Sunrise', right: `<b class="num">${esc(t(st.sunrise))}</b>`})
        + UI.row({icon:'sunset', iconCls:'accent', title:'Sunset', right: `<b class="num">${esc(t(st.sunset))}</b>`})
        + UI.row({icon:'moon', iconCls:'accent', title:'Moon', right: `<b>${esc(m.name)}</b>`});
    }catch(e){ rows = ''; }
    const mode = S.settings.theme;
    const how = mode === 'sun' ? 'The app follows the sun' + (p.label ? ' in ' + p.label : '') + ': light by day, dark at night, warm colours around sunrise and sunset.'
      : mode === 'system' ? 'The app follows your phone’s light or dark setting. The forest still shows the real sky.'
      : 'The look is locked. The forest shows a typical moment of it.';
    UI.sheet({title:'Sun and sky', body: `<p class="hm-lv-p">${esc(how)}${p.source === 'zone' ? ' The place comes from your phone’s time zone — no location access.' : ''}</p>
      ${rows ? `<div class="list mt-3">${rows}</div>` : ''}
      <button class="btn tinted block mt-4" data-act="nav:go" data-to="settings">${ic('palette')}Change the look</button>`});
  }

  /* ------------------------------------------------------------------
     2 · one safety banner (file → iOS install → backup)
     ------------------------------------------------------------------ */
  /* compact strips (≈56px) so the Start button stays above the fold on small phones;
     tapping the text opens the details, the link does the fix, × snoozes for a week */
  function installConfirmed(){ return Install.standalone() || !!(S.meta.tips && S.meta.tips[TIP.installed]); }
  /* what was made in the preview besides workouts, in a few words */
  function pvNew(pv){
    const f = pv.fresh || {};
    const kinds = [f.templates ? plural(f.templates, 'routine') : '', f.body ? plural(f.body, 'body entry', 'body entries') : '', f.goals ? plural(f.goals, 'goal') : '',
      f.customEx ? plural(f.customEx, 'own exercise') : '', f.exPrefs ? plural(f.exPrefs, 'exercise setting') : ''].filter(Boolean);
    return kinds.length <= 2 ? kinds.join(' and ') + ' made there' : plural(pv.more, 'entry', 'entries') + ' made there';
  }
  function pickBanner(){
    /* after the switch from the preview: what was made there and is missing here comes first */
    const pv = Store.previewInfo();          /* null in the preview itself and whenever there is nothing to read */
    if(pv && (pv.extra > 0 || pv.more > 0 || pv.changed > 0) && !isDismissed(K.preview, true)){
      const plus = pv.changed ? `, plus ${plural(pv.changed, 'change')}` : '';
      /* workouts logged there come first, then other new things (a routine, a body entry, a goal), then what is
         not the same in the two logs */
      if(pv.extra > 0) return {key:K.preview, tone:'accent', icon:'download', title:`${plural(pv.extra, 'workout')} from the preview`, text: pv.changed ? `Logged there${plus}` : 'Logged there, not here yet', more:'hm:adopt', cta:{label:'Bring over', act:'hm:adopt'}};
      if(pv.more > 0) return {key:K.preview, tone:'accent', icon:'download', title:'New in the preview', text: pvNew(pv) + plus, more:'hm:adopt', cta:{label:'Bring over', act:'hm:adopt'}};
      return {key:K.preview, tone:'accent', icon:'download', title:`${plural(pv.changed, 'change')} in the preview`, text:'Not the same there as here', more:'hm:adopt', cta:{label:'Review', act:'hm:adopt'}};
    }
    if(Install.isFile() && !isDismissed(K.file, true)){
      return {key:K.file, tone:'warn', icon:'warn', title:'Opened as a file', text:'Saved in this file only', more:'hm:fileInfo',
        cta: S.sessions.length ? {label:'Back up', act:'hm:backup'} : {label:'Details', act:'hm:fileInfo'}};
    }
    if(IS_IOS && !installConfirmed() && !isDismissed(K.install, true)){
      return {key:K.install, tone:'accent', icon:'phone', title:'Install Gym Log', text:'Keeps your log safe on iPhone', more:'hm:install',
        cta:{label:'How', act:'hm:install'}};
    }
    if(Backup.due() && !isDismissed(K.backup, true)){
      const d = Backup.daysSince();
      return {key:K.backup, tone:'info', icon:'shield', title:'Back up your log', more:'hm:backup',
        text: d == null ? `${plural(S.sessions.length, 'workout')} on this device only` : `Last backup ${plural(d, 'day')} ago`,
        cta:{label:'Back up', act:'hm:backup'}};
    }
    if(OLD_BROWSER && !isDismissed(K.old, true)){
      return {key:K.old, tone:'info', icon:'info', title:'Older browser', text:'Some colours may look off', more:'hm:oldInfo', cta:{label:'Why', act:'hm:oldInfo'}};
    }
    return null;
  }
  function bannerBlock(){
    const b = pickBanner();
    if(!b) return '';
    return `<div class="hm-banner hm-tone-${b.tone}" role="note">
      <button class="hm-banner-main" data-act="${b.more}" aria-label="${esc(b.title + ' — ' + b.text)}">
        <span class="hm-banner-ic">${ic(b.icon)}</span>
        <span class="hm-banner-txt"><span class="hm-banner-t">${esc(b.title)}</span><span class="hm-banner-x">${esc(b.text)}</span></span>
      </button>
      ${b.cta ? `<button class="link-btn hm-banner-cta" data-act="${b.cta.act}">${esc(b.cta.label)}</button>` : ''}
      <button class="hm-x" data-act="hm:dismiss"${attrs({key: b.key})} aria-label="Hide for a week">${ic('x')}</button>
    </div>`;
  }
  let fileOv = null;
  function closeFileInfo(){ if(fileOv){ const o = fileOv; fileOv = null; o.close(); } }
  function fileInfoSheet(){
    const has = S.sessions.length > 0;
    const sh = fileOv = UI.sheet({title:'Opened as a file', onClose: () => { if(fileOv === sh) fileOv = null; }, body: `
      <div class="hm-fi">
        <span class="hm-fi-ic">${ic('warn')}</span>
        <p>Your log is saved inside this browser, tied to this exact file. If the file is moved, renamed or opened in another app, Gym Log starts empty.</p>
      </div>
      <div class="list mt-3">
        ${UI.row({icon:'download', iconCls:'accent', title:'Back up regularly', sub:'Save a copy to Files or Drive'})}
        ${UI.row({icon:'link', iconCls:'accent', title:'Use the web link', sub:'Open it from its web address'})}
      </div>`,
      footer: `<button class="btn ${has ? 'outline' : 'tinted'}" data-act="hm:fileHide">Hide for a week</button>
        ${has ? `<button class="btn primary" data-act="hm:fileBackup">${ic('download')}Back up now</button>` : ''}`});
    return sh;
  }

  /* ------------------------------------------------------------------
     3 · workout in progress
     ------------------------------------------------------------------ */
  function liveNumbers(){
    const a = S.active;
    const ex = Array.isArray(a.ex) ? a.ex : [];
    const done = sum(ex, e => (e.sets || []).filter(s => s && s.done).length);
    const total = sum(ex, e => (e.sets || []).length);
    const restLeft = isNum(a.restEnd) ? Math.round((a.restEnd - Date.now()) / 1000) : null;
    return {done, total, exN: ex.length, restLeft};
  }
  function liveBlock(){
    const a = S.active;
    const editing = !!a.editingId;
    const n = liveNumbers();
    const clock = editing ? esc(D.short(a.date || today())) : F.clock(Workout.elapsed());
    return `<section class="hero-card hm-live" aria-label="Workout in progress">
      <div class="hm-live-top">
        <span class="hm-live-dot"></span>
        <span class="hm-eyebrow">${editing ? 'Editing a workout' : 'Workout in progress'}</span>
        <span class="hm-live-rest${n.restLeft > 0 ? '' : ' hidden'}" id="hm-rest">${ic('timer', 14)}<span class="num">${n.restLeft > 0 ? F.clock(n.restLeft) : ''}</span></span>
      </div>
      <h2 class="hm-live-name">${esc(a.name || 'Workout')}</h2>
      <div class="hm-live-grid">
        <div><div class="hm-live-v num" id="hm-clock"${editing ? ' data-static="1"' : ''}>${clock}</div><div class="hm-live-l">${editing ? 'Workout date' : 'Elapsed'}</div></div>
        <div><div class="hm-live-v num">${n.done}<small>/${n.total}</small></div><div class="hm-live-l">Sets done</div></div>
        <div><div class="hm-live-v num">${n.exN}</div><div class="hm-live-l">${n.exN === 1 ? 'Exercise' : 'Exercises'}</div></div>
      </div>
      ${UI.bar(n.total ? n.done / n.total : 0, 'hm-live-bar')}
      <button class="btn primary lg block hm-go" data-act="hm:resume">${ic('play')}Continue</button>
    </section>`;
  }
  function tickLive(){
    if(!S.active){ scheduleRefresh(); return; }
    const c = document.getElementById('hm-clock');
    if(!c) return;
    if(!c.dataset.static) c.textContent = F.clock(Workout.elapsed());
    const r = document.getElementById('hm-rest');
    if(r){
      const n = liveNumbers();
      const show = n.restLeft > 0;
      r.classList.toggle('hidden', !show);
      if(show){ const sp = r.querySelector('span'); if(sp) sp.textContent = F.clock(n.restLeft); }
    }
  }

  /* ------------------------------------------------------------------
     4 · what's next (hero) + done today + week complete + no plan
     ------------------------------------------------------------------ */
  function nextLabel(up){
    if(up.reason === 'start' || (up.reason === 'rotation' && planUnstarted())) return 'Day 1 · Start your plan';
    if(up.reason === 'today') return up.doneToday ? 'Up next · planned today' : 'Today’s workout';
    if(up.reason === 'next' && up.day){ const dd = D.diff(up.day.key, today()); return 'Up next · ' + (dd === 1 ? 'Tomorrow' : weekday(up.day.key)); }
    if(up.reason === 'missed' && up.day) return 'Catch up · planned ' + weekday(up.day.key);
    if(up.reason === 'extra') return (up.left === 1 ? 'One more' : up.left + ' more') + ' to hit your goal';
    return 'Up next';
  }
  function doneTodayBlock(){
    const s = latest(mainSessionsOn(today()));
    if(!s) return '';
    const st = Calc.sstats(s);
    const bits = [esc(s.name || 'Workout')];
    if(st.prs) bits.push(`<span class="hm-gold">${ic('star', 12)}${esc(plural(st.prs, 'PR'))}</span>`);
    else if(st.dur) bits.push(esc(F.dur(st.dur)));
    else if(st.sets) bits.push(esc(plural(st.sets, 'set')));
    return `<button class="hm-done" data-act="nav:go" data-to="session"${attrs({id: s.id})}>
      <span class="hm-done-ic">${ic('check')}</span>
      <span class="grow"><span class="hm-done-t">Done today — nice work</span><span class="hm-done-s">${bits.join(' · ')}</span></span>
      <span class="hm-done-v">View${ic('chev-r', 16)}</span>
    </button>`;
  }
  function nextHero(up, compact){
    const t = up.tpl;
    const color = Tpl.color(t);
    const last = Tpl.lastDone(t.id);
    let pos = '';
    if(up.reason === 'rotation'){
      const order = S.plan.order.map(id => Tpl.get(id)).filter(Boolean);
      const i = order.findIndex(x => x.id === t.id);
      if(i >= 0 && order.length > 1) pos = `<span class="hm-next-pos num">${i + 1} of ${order.length}</span>`;
    }
    const meta = t.ex.length
      ? `${esc(Tpl.summary(t))}${last ? ' · last ' + esc(relLower(last.date)) : ''}`
      : 'No exercises yet — add some as you go';
    return `<section class="hm-today${compact ? ' hm-compact' : ''}" style="--hm-c:${esc(color)}">
      <div class="hm-next-top"><span class="hm-eyebrow"><i class="hm-cdot"></i>${esc(nextLabel(up))}</span>${pos}</div>
      <button class="hm-today-main" data-act="nav:go" data-to="routine"${attrs({id: t.id})} aria-label="${esc('Open ' + t.name)}">
        <h2 class="hm-next-name">${esc(t.name)}</h2>
        <span class="hm-next-meta">${meta}${ic('chev-r', 15)}</span>
      </button>
      <button class="btn ${compact ? 'tinted' : 'primary'} lg block hm-go" data-act="hm:start"${attrs({id: t.id})}>${ic('play')}Start workout</button>
      <button class="hm-alt" data-act="hm:other"${attrs({id: t.id})}>Something else</button>
    </section>`;
  }
  /* every planned routine is done this week. wg.hit → celebrate; otherwise (and no routine to suggest) nudge to the goal */
  function weekDoneHero(up, wg){
    const st = wg.st;
    const lights = Tpl.all().filter(t => t.light);
    const light = up.light || lights[0] || null;
    /* first scheduled routine next week */
    let nextUp = null;
    if(Plan.mode() === 'week'){
      const nw = Plan.week(wg.nextWeek);
      const d = nw.find(x => x.tpl && !x.tpl.light);
      if(d) nextUp = d;
    }
    const count = Math.max(wg.n, 0);
    if(!wg.hit){
      return `<section class="hero-card hm-wd hm-wd-open">
        <div class="hm-next-top"><span class="hm-eyebrow">${esc((wg.left === 1 ? 'One more' : wg.left + ' more') + ' to hit your goal')}</span></div>
        <h2 class="hm-wd-t">Planned workouts done</h2>
        <p class="hm-wd-p">${count} of ${wg.goal} this week — any workout counts toward your goal.</p>
        <button class="btn primary block hm-go" data-act="hm:other">${ic('plus')}Extra workout</button>
      </section>`;
    }
    return `<section class="hero-card hm-wd">
      <div class="hm-wd-row">
        <span class="hm-wd-badge" aria-hidden="true">${ic('trophy')}</span>
        <div class="grow">
          <div class="hm-eyebrow hm-ok">${wg.first ? 'First week complete' : 'Week complete'}</div>
          <h2 class="hm-wd-t">Every planned workout done</h2>
          <div class="hm-wd-s">${count} of ${wg.goal} this week${st.current > 0 ? ` · ${st.current}-week streak` : ''}</div>
        </div>
      </div>
      <p class="hm-wd-p">Recovery is where you grow. ${nextUp ? `Next up: <b>${esc(nextUp.tpl.name)}</b> on ${esc(weekday(nextUp.key))}.` : 'Enjoy the rest.'}</p>
      ${light
        ? `<button class="btn tinted block hm-go" data-act="hm:light"${attrs({id: light.id})}>${ic('heart')}Keep it light · ${esc(light.name.replace(/^Rest day\s*·\s*/i, '') || light.name)}</button>`
        : `<button class="btn outline block hm-go" data-act="hm:other">${ic('plus')}Extra workout</button>`}
    </section>`;
  }
  function noPlanHero(){
    const own = Tpl.all().filter(t => !t.light);
    if(!own.length){
      const fresh = !S.sessions.length;
      return `<section class="hero-card hm-hello">
        <div class="hm-hello-art" aria-hidden="true">${ic('dumbbell')}<i class="hm-spark a">${ic('sparkle')}</i></div>
        <h2 class="hm-hello-t">${fresh ? 'Let’s get you lifting' : 'Plan your training'}</h2>
        <p class="hm-hello-p">Pick a proven program and Gym Log plans your week, suggests your next weights and celebrates every PR.</p>
        <div class="hm-feats">
          <span>${ic('calendar-check')}Weekly plan</span>
          <span>${ic('trend-up')}Smart weights</span>
          <span>${ic('trophy')}PR tracking</span>
        </div>
        <button class="btn primary lg block hm-go" data-act="hm:programs">${ic('layers')}Pick a program</button>
        <button class="btn outline block mt-2" data-act="hm:quick">${ic('bolt')}Quick start</button>
        <p class="hm-hello-ft">Quick start opens an empty workout — add exercises as you go.</p>
      </section>`;
    }
    return `<section class="hero-card hm-hello hm-compact">
      <div class="hm-next-top"><span class="hm-eyebrow">No plan yet</span></div>
      <h2 class="hm-hello-t">Ready when you are</h2>
      <p class="hm-hello-p">Start one of your routines, or set up a weekly plan so Gym Log always knows what’s next.</p>
      <button class="btn primary lg block hm-go" data-act="hm:other">${ic('play')}Start a routine</button>
      <div class="btn-row mt-2">
        <button class="btn outline" data-act="hm:plan">${ic('calendar')}Plan week</button>
        <button class="btn outline" data-act="hm:quick">${ic('bolt')}Quick start</button>
      </div>
    </section>`;
  }

  /* ------------------------------------------------------------------
     5 · rest day — keep it light
     ------------------------------------------------------------------ */
  function restBlock(up){
    const L = up.light;
    if(!L || up.reason === 'today' || up.reason === 'weekDone' || up.doneToday) return '';
    const logged = latest(Calc.onDate(today()).filter(s => s.bonus || s.tplId === L.id));
    const counts = !!S.settings.bonusCounts;
    const pills = L.ex.map(e => `<span class="hm-pill">${esc(Ex.name(e.exId))}<b class="num">${esc(String(e.sets || 1))}×</b></span>`).join('');
    return `<section class="card hm-rest${logged ? ' hm-is-logged' : ''}">
      <div class="hm-rest-hd">
        <span class="hm-rest-ic">${ic(logged ? 'check' : 'zzz')}</span>
        <div class="grow">
          <div class="hm-rest-t">${logged ? 'Rest-day session logged' : 'Rest day · keep it light'}</div>
          <div class="hm-rest-s">${logged ? 'Nice — movement helps recovery.' : esc(counts ? 'Optional · counts toward your week' : 'Optional · doesn’t count toward your target')}</div>
        </div>
      </div>
      ${pills ? `<div class="hm-pills">${pills}</div>` : ''}
      <div class="hm-rest-ft">
        ${logged
          ? `<button class="btn sm ghost" data-act="nav:go" data-to="session"${attrs({id: logged.id})}>View</button>`
          : `<span class="hm-rest-est">${ic('clock', 14)}~${Tpl.estMin(L)} min</span><button class="btn sm tinted" data-act="hm:light"${attrs({id: L.id})}>${ic('plus')}Log it</button>`}
      </div>
    </section>`;
  }

  /* ------------------------------------------------------------------
     6 · week strip + target ring + streak
     ------------------------------------------------------------------ */
  function weekBlock(){
    const wg = weekGoal();
    const st = wg.st;
    const days = Plan.week();
    const doneIds = Plan.doneThisWeek();
    const n = wg.n, goal = wg.goal, hit = wg.hit;
    const ringLabel = hit
      ? `<span class="hm-ring-ok">${ic('check', 22)}</span>`
      : `<span class="hm-ring-n num">${n}<small>/${goal}</small></span>`;
    const lastDay = days[days.length - 1].key;
    const daysLeft = Math.max(0, D.diff(lastDay, today()) + 1);
    const nextWeekDay = weekday(wg.nextWeek);
    let title, sub;
    if(wg.first){
      /* signup week: pro-rated, never framed as a failure */
      title = hit ? 'First week done' : 'Your first week';
      sub = hit ? (n > goal ? `${n} workouts — great start` : 'Great start') : (daysLeft ? `${wg.left} to go · ${plural(daysLeft, 'day')} left` : `${wg.left} to go`);
    } else {
      title = hit ? 'Weekly target hit' : `${n} of ${plural(goal, 'workout')}`;
      if(hit) sub = n > goal ? `${n} workouts — above target` : 'Nice work this week';
      else sub = daysLeft ? `${wg.left} to go · ${plural(daysLeft, 'day')} left` : `${wg.left} to go`;
    }
    let streak;
    if(st.current > 0) streak = `<span class="hm-flame">${ic('flame', 14)}</span><b>${st.current}-week streak</b><span class="hm-dotsep">·</span>Best ${st.best}`;
    else if(st.best > 0) streak = `Best streak: ${plural(st.best, 'week')} — hit your target to start a new one`;
    else if(wg.first) streak = `Full plan starts ${nextWeekDay}`;
    else streak = `Hit ${st.target} a week to start a streak`;

    const cols = days.map(d => {
      const main = d.sessions.filter(s => !s.bonus);
      const bonus = d.sessions.filter(s => s.bonus);
      const sched = d.tpl && !d.tpl.light ? d.tpl : null;
      const pre = d.key < wg.start;      /* before the user started → never "missed" */
      let state = 'rest';
      if(main.length) state = 'done';
      else if(bonus.length) state = 'bonus';
      else if(pre) state = 'pre';
      else if(sched && doneIds.has(sched.id)) state = 'moved';
      else if(sched) state = d.isPast ? 'missed' : 'plan';
      const dateN = D.parse(d.key).getDate();
      const cls = `hm-day hm-d-${state}${d.isToday ? ' hm-d-today' : ''}`;
      const color = sched ? Tpl.color(sched) : '';
      const dot = (state === 'plan' || state === 'missed' || state === 'moved') ? `<i class="hm-day-dot" style="background:${esc(color)}"></i>` : '<i class="hm-day-dot"></i>';
      const what = state === 'done' ? main.map(s => s.name).join(', ') : state === 'bonus' ? 'Rest-day session' : state === 'pre' ? 'Before you started' : sched ? sched.name + (state === 'missed' ? ' (missed)' : state === 'moved' ? ' (done another day)' : '') : 'Rest';
      const label = `${D.fmt(d.key, {weekday:'long', month:'short', day:'numeric'})}: ${what}`;
      const inner = `<span class="hm-day-n">${esc(D.dayName(d.dow, 'narrow'))}</span><span class="hm-day-c num">${state === 'done' || state === 'bonus' ? ic('check', 16) : dateN}</span>${dot}`;
      if(state === 'done' || state === 'bonus') return `<button class="${cls}" data-act="hm:day"${attrs({date: d.key})} aria-label="${esc(label)}">${inner}</button>`;
      if(state === 'missed') return `<button class="${cls}" data-act="hm:missed"${attrs({date: d.key, id: sched.id})} aria-label="${esc(label + ' — tap to log it')}">${inner}</button>`;
      return `<div class="${cls}" aria-label="${esc(label)}" role="img">${inner}</div>`;
    }).join('');

    return `<section class="card hm-week">
      <div class="hm-week-hd">
        ${UI.ring(Math.min(1, n / goal), {size:58, stroke:6, color: hit ? 'var(--success)' : null, label: ringLabel})}
        <div class="grow">
          <div class="hm-week-t">${esc(title)}</div>
          <div class="hm-week-s">${esc(sub)}</div>
          <div class="hm-week-k">${streak}</div>
        </div>
        <button class="hm-plan-btn" data-act="hm:plan" aria-label="Edit weekly plan">${ic('calendar', 18)}</button>
      </div>
      <div class="hm-strip">${cols}</div>
    </section>`;
  }

  /* ------------------------------------------------------------------
     7 · getting started checklist
     ------------------------------------------------------------------ */
  function checklistItems(){
    const m = S.meta;
    /* installing only counts when it really happened (running from the Home Screen) or the user says so —
       opening the how-to guide is not enough */
    const seen = !!(m.tips && m.tips[TIP.installSeen]);
    return [
      {id:'prog', done: Tpl.all().some(t => !t.light), title:'Pick a program', sub:'Proven plans for every level', icon:'layers', act:'hm:programs'},
      (() => { const done = installConfirmed();
        return {id:'install', done, title:'Install to Home Screen', sub: seen && !done ? 'Done it? Tap to tick it off' : 'Opens full-screen, keeps data safe', icon:'phone', act:'hm:ckInstall'}; })(),
      {id:'first', done: S.sessions.length > 0, title:'Finish your first workout', sub:'Log sets, beat them next time', icon:'dumbbell', act:'hm:first'},
      {id:'bw', done: (S.body || []).some(b => b && isNum(b.w)), title:'Log your bodyweight', sub:'See trends over time', icon:'scale', act:'hm:bw'},
      {id:'backup', done: !!m.lastBackup, title:'Back up your data', sub:'Save a copy to Files or Drive', icon:'shield', act:'hm:backup'},
    ].filter(Boolean);
  }
  function checklistVisible(){
    if(S.sessions.length >= 3 || isDismissed(K.start)) return false;
    const items = checklistItems();
    return items.some(i => !i.done);
  }
  function checklistBlock(){
    if(!checklistVisible()) return '';
    const items = checklistItems();
    const n = items.filter(i => i.done).length;
    const rows = items.map(i => {
      const inner = `<span class="hm-ck-box">${i.done ? ic('check', 15) : ''}</span>
        <span class="hm-ck-main"><span class="hm-ck-t">${esc(i.title)}</span><span class="hm-ck-s">${esc(i.sub)}</span></span>
        ${i.done ? '' : ic('chev-r', 18, 'hm-ck-chev')}`;
      return i.done
        ? `<div class="hm-ck hm-ck-done">${inner}</div>`
        : `<button class="hm-ck" data-act="${i.act}">${inner}</button>`;
    }).join('');
    return `${UI.sectionHd('Getting started')}
      <section class="card flush hm-check">
        <div class="hm-check-hd">
          ${UI.ring(n / items.length, {size:44, stroke:5, label:`<span class="hm-ck-ring num">${n}/${items.length}</span>`})}
          <div class="grow"><div class="hm-check-t">Set up Gym Log</div><div class="hm-check-s">${n ? `${n} of ${items.length} done — keep going` : `${items.length} quick steps to get going`}</div></div>
          <button class="hm-x" data-act="hm:hideStart" aria-label="Hide checklist">${ic('x')}</button>
        </div>
        ${rows}
      </section>`;
  }

  /* ------------------------------------------------------------------
     8 · this week's numbers
     ------------------------------------------------------------------ */
  function statsBlock(){
    if(!S.sessions.length) return '';
    const wg = weekGoal();
    const ws = Calc.weekSeries(2);
    /* this week (counts from Calc.weekSeries) vs the same point of last week (fair early in the week);
       sums are re-done here so one corrupt set can never turn the totals into NaN */
    const cur = {start: ws[1].start, end: ws[1].end, count: num0(ws[1].count), vol:0, sets:0, dur:0, reps:0};
    const prevStart = ws[0].start, prevCut = D.add(today(), -7);
    const prev = {vol:0, sets:0, dur:0, reps:0, n:0};
    let anyTimed = false;
    for(const s of Calc.sessions()){
      if(s.date < prevStart || s.date > cur.end) continue;
      const inCur = s.date >= cur.start;
      if(!inCur && s.date > prevCut) continue;
      const x = Calc.sstats(s), into = inCur ? cur : prev;
      into.vol += num0(x.vol); into.sets += num0(x.sets); into.dur += num0(x.dur); into.reps += num0(x.reps);
      if(inCur){ if(x.dur) anyTimed = true; } else prev.n++;
    }
    const curReps = cur.reps;
    const v = volParts(cur.vol);
    const workouts = UI.stat({label:'Workouts', icon:'calendar-check', valueHtml: `${wg.n}<small>/ ${wg.goal}</small>`,
      subHtml: wg.left ? `${wg.left} to go${wg.first ? ' · first week' : ''}` : `<span class="success">${wg.first ? 'First week done' : 'Target hit'}</span>`});
    /* delta vs the same point last week — only when both sides have data */
    const cmp = (c, p, fallback) => (c > 0 && p > 0) ? deltaHtml(pctChange(c, p)) : fallback;
    const volume = UI.stat({label:'Volume', icon:'weight', valueHtml: `${esc(v.n)}<small>${esc(v.u)}</small>`,
      subHtml: cmp(cur.vol, prev.vol, cur.vol ? 'Lifted this week' : 'Nothing yet')});
    const sets = UI.stat({label:'Sets', icon:'layers', valueHtml: esc(F.int(cur.sets)),
      subHtml: cmp(cur.sets, prev.sets, 'Working sets')});
    /* time — or total reps when this week has no timed workouts (e.g. imported history) */
    let time;
    if(anyTimed || !cur.count) time = UI.stat({label:'Time', icon:'clock', valueHtml: cur.dur > 0 ? esc(F.dur(cur.dur)) : '0<small>min</small>',
      subHtml: cmp(cur.dur, prev.dur, 'Training time')});
    else time = UI.stat({label:'Reps', icon:'repeat', valueHtml: esc(F.int(curReps)),
      subHtml: cmp(curReps, prev.reps, 'Total reps')});
    return `${UI.sectionHd('This week', 'Progress', 'nav:tab', {tab:'progress'})}
      <div class="stat-grid hm-stats">${workouts}${volume}${sets}${time}</div>`;
  }

  /* ------------------------------------------------------------------
     9 · recent PRs (last 21 days)
     ------------------------------------------------------------------ */
  function prValue(r){
    const type = Ex.type(r.exId);
    if(r.kind === 'e1rm') return U.fmt(r.v);
    if(r.kind === 'weight') return (type === 'bw' && r.v > 0 ? '+' : '') + U.fmt(r.v);
    if(r.kind === 'reps') return plural(r.v || 0, 'rep');
    if(r.kind === 'time') return F.clock(r.v || 0);
    if(r.kind === 'distance') return F.n(U.distDisp(r.v), 2) + ' ' + U.distLabel();
    return F.n(r.v, 1);
  }
  function recentPRs(){
    const cutoff = D.add(today(), -21);
    const best = new Map();
    const order = [];
    for(const r of Calc.prMap().feed){
      if(r.date < cutoff) break;
      if(r.date > today()) continue;
      const k = r.sid + '|' + r.exId;
      const cur = best.get(k);
      if(!cur){ best.set(k, r); order.push(k); if(order.length > 12) break; }
      else if((PR_PRIORITY[r.kind] || 9) < (PR_PRIORITY[cur.kind] || 9)) best.set(k, r);
    }
    return order.slice(0, 3).map(k => best.get(k));
  }
  function prBlock(){
    const recs = recentPRs();
    if(!recs.length) return '';
    const rows = recs.map(r => {
      const type = Ex.type(r.exId);
      const detail = r.set && (r.kind === 'e1rm' || r.kind === 'weight') ? F.set(r.set, type) : '';
      return `<button class="lrow hm-pr" data-act="ex:open"${attrs({id: r.exId})}>
        <span class="lr-icon hm-medal">${ic('medal')}</span>
        <span class="lr-main"><span class="lr-title" style="display:block">${esc(Ex.name(r.exId))}</span><span class="lr-sub" style="display:block">${esc(D.rel(r.date))}${detail ? ' · ' + esc(detail) : ''}</span></span>
        <span class="hm-pr-r"><span class="hm-pr-v num">${esc(prValue(r))}</span><span class="hm-pr-k">${esc(PR_KIND[r.kind] || 'Record')}</span></span>
      </button>`;
    }).join('');
    return `${UI.sectionHd('Recent PRs', 'See all', 'hm:records')}<div class="list hm-prs">${rows}</div>`;
  }

  /* ------------------------------------------------------------------
     10 · last workout
     ------------------------------------------------------------------ */
  function lastBlock(){
    const s = Calc.sessionsDesc()[0];
    if(!s) return '';
    const st = Calc.sstats(s);
    const prs = Calc.prMap().bySession[s.id] || [];
    const prEx = new Set(prs.map(p => p.exId));
    const hasTime = isNum(s.end) || !!s.legacyDay;
    const when = D.rel(s.date) + (hasTime && isNum(s.start) ? ' · ' + D.time(s.start) : '');
    const ms = [];
    if(st.dur) ms.push(['Duration', esc(F.dur(st.dur))]);
    if(st.vol > 0){ const v = volParts(st.vol); ms.push(['Volume', `${esc(v.n)}<small>${esc(v.u)}</small>`]); }
    else if(st.reps > 0) ms.push(['Reps', F.int(st.reps)]);
    ms.push(['Sets', F.int(st.sets)]);
    if(st.prs) ms.push(['PRs', String(st.prs), 'hm-ms-gold']);
    const exRows = s.ex.map(e => {
      const type = Ex.type(e.exId);
      const b = Calc.best((e.sets || []).filter(x => Calc.valid(x, type)), type);
      return b ? {e, type, b} : null;
    }).filter(Boolean);
    const top = exRows.slice(0, 3);
    const more = s.ex.length - top.length;
    return `${UI.sectionHd('Last workout', 'History', 'nav:tab', {tab:'history'})}
      <section class="card tap hm-last" data-act="nav:go" data-to="session"${attrs({id: s.id})} role="button" aria-label="${esc('Open ' + (s.name || 'workout'))}">
        <div class="hm-last-hd">
          <div class="grow" style="min-width:0">
            <div class="hm-last-t ellipsis">${esc(s.name || 'Workout')}${s.bonus ? ' <span class="tag info">Rest day</span>' : ''}</div>
            <div class="hm-last-s">${esc(when)}</div>
          </div>
          ${stars(s.rating)}
          ${ic('chev-r', 18, 'hm-last-chev')}
        </div>
        <div class="hm-last-ms">${ms.map(x => `<div class="hm-ms${x[2] ? ' ' + x[2] : ''}"><div class="hm-ms-v num">${x[1]}</div><div class="hm-ms-l">${esc(x[0])}</div></div>`).join('')}</div>
        ${top.length ? `<div class="hm-last-ex">${top.map(x => `<div class="hm-last-row">
            <span class="hm-last-n ellipsis">${esc(Ex.name(x.e.exId))}${prEx.has(x.e.exId) ? ` <span class="hm-pr-star" aria-label="PR">${ic('star', 12)}</span>` : ''}</span>
            <span class="hm-last-b num">${esc(F.set(x.b, x.type))}</span>
          </div>`).join('')}${more > 0 ? `<div class="hm-last-more">+ ${esc(plural(more, 'more exercise'))}</div>` : ''}</div>` : ''}
      </section>`;
  }

  /* ------------------------------------------------------------------
     RENDER
     ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
     bodyweight: one quiet row, only for an owner who tracks it. The picture (chart, goal, measurements) is
     Progress › Body; this keeps "log today's weight" one tap from the first screen, as it was before the forest.
     ------------------------------------------------------------------ */
  function bodyRow(){
    const ents = (S.body || []).filter(b => b && isNum(b.w) && b.w > 0 && typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date))
      .slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    if(!ents.length) return '';
    const last = ents[ents.length - 1];
    const bits = [];
    let ch = null; try{ ch = Calc.bodyChange(30); }catch(e){ ch = null; }
    if(ch && isNum(ch.delta) && ch.toDate === last.date && typeof ch.fromDate === 'string'){
      const span = Math.abs(D.diff(ch.toDate, ch.fromDate) - 30) <= 7 ? 'in 30 days' : 'since ' + D.short(ch.fromDate);
      const shown = Math.abs(U.isLb() ? ch.delta / LB : ch.delta);
      bits.push(shown < 0.05 ? 'No change ' + span : (ch.delta < 0 ? '▼ ' : '▲ ') + F.n(shown, 1) + ' ' + U.u + ' ' + span);
    }
    const goal = (Array.isArray(S.goals) ? S.goals : []).filter(g => g && g.type === 'bw' && !g.doneAt && isNum(g.target) && g.target > 0)
      .sort((a, b) => (b.created || 0) - (a.created || 0))[0] || null;
    if(goal) bits.push('Goal ' + U.fmt(goal.target, 1));
    return `<section class="card hm-bwrow">
        <button class="hm-bwrow-main" data-act="hm:body" aria-label="${esc('Bodyweight ' + U.fmt(last.w, 1) + ', open Body')}">
          <span class="hm-bw-ic">${ic('scale')}</span>
          <span class="hm-bwrow-tx">
            <span class="hm-bwrow-t"><b class="num">${esc(U.fmt(last.w, 1))}</b><span class="hm-bwrow-w">${esc(D.rel(last.date))}</span></span>
            <span class="hm-bwrow-s">${bits.length ? bits.map(x => `<span class="nowrap">${esc(x)}</span>`).join(' · ') : 'Bodyweight'}</span>
          </span>
        </button>
        <button class="btn sm tinted hm-log" data-act="hm:bw" aria-label="Log today's weight">${ic('plus')}Log</button>
      </section>`;
  }

  function render(){
    const anim = !animated;
    animated = true;
    lastDay = today(); lastGreeting = Theme.phase;
    const blocks = [];   /* [html, isSection] */
    const add = (html, sec) => { if(html) blocks.push([html, !!sec]); };

    if(S.active){
      add(liveBlock());
    } else {
      const up = upNext();
      const wg = weekGoal();
      /* every planned routine done but the weekly goal isn't met → nudge with one more routine (never "week complete") */
      if(up.reason === 'weekDone' && !wg.hit){
        const x = extraPick();
        if(x) Object.assign(up, {tpl: x, reason: 'extra', left: wg.left, day: null});
      }
      const rest = restBlock(up);
      /* on a planned rest day the light session is today's thing; the next workout (another day) steps back */
      const restFirst = !!rest && up.reason === 'next';
      if(up.doneToday) add(doneTodayBlock());
      if(restFirst) add(rest);
      if(up.reason === 'weekDone') add(weekDoneHero(up, wg));
      else if(up.tpl) add(nextHero(up, !!up.doneToday || restFirst));
      else add(noPlanHero());
      if(!restFirst) add(rest);
    }
    add(bannerBlock());
    const fresh = !S.sessions.length && !Tpl.all().some(t => !t.light);
    if(!fresh) add(weekBlock());
    add(checklistBlock(), true);
    add(statsBlock(), true);
    add(prBlock(), true);
    add(lastBlock(), true);
    add(bodyRow());

    const body = blocks.map(([html, sec], i) =>
      `<div class="hm-b${sec ? ' hm-sec' : ''}${anim ? ' rise' : ''}"${anim ? ` style="--i:${Math.min(i + 1, 9)}"` : ''}>${html}</div>`).join('');
    return `<div class="hm-root hm-forest">${sceneBlock()}<div class="hm-sheet"><i class="hm-grab" aria-hidden="true"></i>${body}<div class="hm-foot">${ic('lock', 13)}Saved on this device · works offline</div></div></div>`;
  }

  function onTick(){
    if(S.active) tickLive();
    if(++sceneTicks >= 60){ sceneTicks = 0; updateSky(); }
  }
  function mount(root){
    mountScene(root);
    tickFn = onTick; Tick.on(tickFn);
  }
  function unmount(){
    if(tickFn){ Tick.off(tickFn); tickFn = null; }
    if(sceneEl && sceneEl.parentNode) sceneEl.parentNode.removeChild(sceneEl);   /* keep the forest alive for the next visit */
  }
  Theme.on(() => { const c = Router.cur(); if(c && c.name === 'home') updateSky(); });

  /* refresh when data changes (never while a sheet/dialog is open; retry after it closes) */
  function scheduleRefresh(){
    if(refreshTimer) return;
    const check = () => {
      refreshTimer = null;
      const c = Router.cur();
      if(!c || c.name !== 'home') return;
      if(Router.overlays().length || document.querySelector('.celebrate')){ refreshTimer = setTimeout(check, 350); return; }
      Router.refresh();
    };
    refreshTimer = setTimeout(check, 40);
  }
  Store.on(() => scheduleRefresh());
  /* coming back to the app on a new day / later in the day → fresh greeting + plan */
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState !== 'visible' || !lastDay) return;
    if(lastDay !== today() || lastGreeting !== Theme.phase) scheduleRefresh(); else { const c = Router.cur(); if(c && c.name === 'home') updateSky(); }
  });

  Router.register('home', {tab:'home', hideResume:true, render, mount, unmount});

  /* ------------------------------------------------------------------
     ACTIONS
     ------------------------------------------------------------------ */
  function startWorkout(opts){
    if(S.active){ Workout.resume(); return; }
    Workout.start(opts);
  }
  async function chooseWorkout(excludeId, dateKey, preferId){
    const tpls = Tpl.all().filter(t => t.id !== excludeId)
      .sort((a, b) => (b.id === preferId) - (a.id === preferId) || (a.light ? 1 : 0) - (b.light ? 1 : 0));
    const options = tpls.map(t => {
      const last = Tpl.lastDone(t.id);
      return {value: t.id, label: t.name, icon: t.light ? 'heart' : (t.id === preferId ? 'calendar-check' : 'dumbbell'),
        sub: (t.id === preferId ? 'Planned for this day · ' : '') + (t.ex.length ? Tpl.summary(t) : 'No exercises yet') + (last && t.id !== preferId ? ' · last ' + relLower(last.date) : '')};
    });
    options.push({value:'__empty', label:'Empty workout', sub:'Add exercises as you go', icon:'plus'});
    if(!dateKey){
      /* today, somewhere else or something new: the builder makes it from the place, the time and what was trained least */
      let home = null;
      try{ home = excludeId ? Builder.homeVersion(excludeId) : null; }catch(e){ logError(e, 'home.homeVersion'); }
      const top = Builder.open.isStub ? [] : [{value:'__build', label:'Build a workout', sub:'Pick the place, the time and a focus', icon:'wand'}];
      if(home && home.ex && home.ex.length){
        const t = Tpl.get(excludeId);
        top.push({value:'__home', label:(t ? t.name : 'This workout') + ' at home', sub: plural(home.ex.length, 'exercise') + ' with ' + Kit.label().toLowerCase(), icon:'home'});
      }
      options.unshift(...top);
    }
    const title = dateKey ? 'Log ' + D.fmt(dateKey, {weekday:'long', month:'short', day:'numeric'}) : (excludeId ? 'Do a different one' : 'Start a workout');
    const v = await UI.choose({title, options, footnote: dateKey ? 'Forgot to log it? Add it now and it counts for that day.' : null});
    if(v === undefined) return;
    const extra = dateKey ? {date: dateKey} : {};
    if(v === '__build'){ Builder.open(); return; }
    if(v === '__home'){ Builder.open({fromTpl: excludeId, place: 'home'}); return; }
    if(v === '__empty') startWorkout(Object.assign({empty:true}, extra));
    else startWorkout(Object.assign({tplId: v}, extra));
  }
  function snooze(el, key, msg){
    const blk = el.closest('.hm-b');
    const apply = () => { meta().dismissed[key] = Date.now(); Store.commit(); if(msg) UI.toast(msg); };
    if(blk){ blk.classList.add('hm-out'); setTimeout(apply, 200); } else apply();
  }
  function markInstalled(){
    meta().tips[TIP.installed] = Date.now(); Store.commit();
    UI.toast('Nice — Gym Log is installed', {type:'ok'});
  }
  async function openInstall(){
    meta().tips[TIP.installSeen] = Date.now(); Store.commit();
    if(Install.canPrompt()){
      let ok = false;
      try{ ok = await Install.prompt(); }catch(e){ ok = false; }
      if(ok) markInstalled();
      return;
    }
    Install.guide();
  }
  let streakOv = null;
  function streakSheet(){
    const wg = weekGoal(), st = wg.st;
    const hit = st.thisWeek >= st.target;
    const thisWeek = hit ? 'This week is already in the bag.'
      : wg.first ? `Your first full week starts ${esc(D.fmt(wg.nextWeek, {weekday:'long', month:'short', day:'numeric'}))}.`
      : `This week: ${st.thisWeek} of ${st.target} — ${esc(plural(st.target - st.thisWeek, 'more workout'))} to keep it going.`;
    const sh = streakOv = UI.sheet({title:'Weekly streak', onClose: () => { if(streakOv === sh) streakOv = null; }, body: `
      <div class="hm-ss">
        <div class="hm-ss-flame">${ic('flame')}</div>
        <div class="hm-ss-n num">${st.current}</div>
        <div class="hm-ss-l">${st.current === 1 ? 'week' : 'weeks'} in a row</div>
      </div>
      <p class="hm-ss-p">A week counts when you finish ${esc(plural(st.target, 'workout'))}. ${thisWeek}</p>
      <div class="stat-grid mt-4">${UI.stat({label:'Current', icon:'flame', valueHtml: `${st.current}<small>${st.current === 1 ? 'week' : 'weeks'}</small>`})}${UI.stat({label:'Best', icon:'trophy', valueHtml: `${st.best}<small>${st.best === 1 ? 'week' : 'weeks'}</small>`})}</div>
      <button class="btn tinted block mt-4" data-act="hm:target">${ic('target')}Change weekly target</button>`});
    return sh;
  }

  Act.on({
    'hm:dismiss': (el) => snooze(el, el.dataset.key, 'Hidden for a week'),
    'hm:hideStart': (el) => {
      const blk = el.closest('.hm-b');
      const apply = () => {
        meta().dismissed[K.start] = Date.now(); Store.commit();
        UI.toast('Checklist hidden', {action:{label:'Undo', fn: () => { delete meta().dismissed[K.start]; Store.commit(); }}});
      };
      if(blk){ blk.classList.add('hm-out'); setTimeout(apply, 200); } else apply();
    },
    /* banner: show how to install (Android: the real prompt). Opening the guide is NOT "installed". */
    'hm:install': () => openInstall(),
    /* checklist row: first tap → guide; once seen → ask whether it's done */
    'hm:ckInstall': async () => {
      if(installConfirmed()) return;
      if(!(S.meta.tips && S.meta.tips[TIP.installSeen])){ openInstall(); return; }
      const v = await UI.choose({title:'Installed Gym Log?', value: null, options: [
        {value:'yes', label:'Yes, it’s on my Home Screen', sub:'Tick it off the list', icon:'check'},
        {value:'how', label:'Show me how', sub:'Step-by-step for this phone', icon:'info'},
      ], footnote:'From now on, open Gym Log from its Home Screen icon.'});
      if(v === 'yes') markInstalled();
      else if(v === 'how') openInstall();
    },
    'hm:fileInfo': () => fileInfoSheet(),
    'hm:fileBackup': () => { closeFileInfo(); Backup.run(); },
    'hm:fileHide': () => { closeFileInfo(); meta().dismissed[K.file] = Date.now(); Store.commit(); UI.toast('Hidden for a week'); },
    'hm:backup': () => Backup.run(),
    'hm:oldInfo': () => UI.sheet({title:'Older browser', body: `<p class="hm-lv-p">This phone’s browser is older than the new look expects, so some colours and soft backgrounds may be missing. Your log and everything you record are not affected.</p>
      <p class="hm-lv-p">${IS_IOS ? 'Updating the iPhone to iOS 16.2 or later fixes it (Settings → General → Software Update).' : 'Updating your browser fixes it.'}</p>`}),
    'hm:adopt': async () => {
      /* something that is in both logs but not the same: the owner decides which one stays (it cannot be known which
         was edited last). Closing the sheet without choosing changes nothing. */
      let pv = null, take = false;
      try{ pv = Store.previewInfo(); }catch(e){ logError(e, 'home.previewInfo'); }
      if(pv && pv.changed){
        const d = pv.diff, nS = d.sessions.length, nT = d.templates.length, nB = d.body.length, nG = d.goals.length, total = nS + nT + nB + nG;
        const and = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || '');
        const what = and([nS ? plural(nS, 'workout') : '', nT ? plural(nT, 'routine') : '', nB ? plural(nB, 'body entry', 'body entries') : '', nG ? plural(nG, 'goal') : ''].filter(Boolean));
        const names = d.templates.map(id => { const t = S.templates.find(x => x.id === id); return t ? t.name : ''; })
          .concat(d.sessions.map(id => { const x = S.sessions.find(y => y.id === id); return x ? D.short(x.date) + (x.name ? ' ' + x.name : '') : ''; }))
          .concat(d.body.map(date => 'Body ' + D.short(date)))
          .concat(d.goals.length ? [plural(d.goals.length, 'goal')] : []).filter(Boolean);
        const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ' and ' + (names.length - 3) + ' more' : '');
        const pick = await UI.choose({title: `${what} ${total === 1 ? 'is' : 'are'} not the same in the preview`, options:[
          {value:'take', icon:'download', label:'Use the preview’s version', sub: list || 'What you changed there replaces what is here'},
          {value:'keep', icon:'shield', label:'Keep what is here', sub: (pv.extra || pv.more) ? 'What is new in the preview is still added' : 'Nothing is changed'}],
          footnote:(pv.unsure ? 'Edited in one of the two since the preview copied your log; which one was not recorded.'
              : pv.both ? (pv.both === total ? 'Edited in the preview, and here too' : 'Edited in the preview; ' + pv.both + ' of them here too') + ', so the preview’s version would replace an edit made here.'
              : 'Edited in the preview since it copied your log.')
            + ' Before anything here is replaced, a safety copy of this log is saved, so it can be undone under Backup and data.'});
        if(!pick) return;
        take = pick === 'take';
      }
      let res = null;
      try{ res = Store.adoptPreview({takeChanged: take}); }catch(e){ logError(e, 'home.adopt'); UI.toast(e && e.message ? e.message : 'Could not bring them over', {type:'err', ms: 6000}); return; }
      if(!res){ UI.toast('Nothing to bring over'); return; }
      if(res.stored === false){
        /* in the app for now, but not stored: say so instead of a success line (it is offered again after a relaunch) */
        UI.toast('Storage is full, so this could not be saved. Free some space under Backup and data; the preview will offer it again.', {type:'err', ms: 7000});
        Router.refresh();
        return;
      }
      const parts = [], others = (res.routines || 0) + (res.body || 0) + (res.goals || 0) + (res.own || 0) + (res.prefs || 0);
      if(res.added) parts.push(`${plural(res.added, 'workout')} added from the preview`);
      if(others) parts.push(res.added ? `${plural(others, 'other entry', 'other entries')} too` : `${plural(others, 'entry', 'entries')} added from the preview`);
      if(res.taken) parts.push(`${plural(res.taken, 'change')} taken over`);
      if(res.left) parts.push(`${plural(res.left, 'change')} left as ${res.left === 1 ? 'it is' : 'they are'} here`);
      /* stored, but the choices just made could not be remembered (the phone is nearly full): say so, because
         the same things will be asked about again */
      if(res.stored && res.remembered === false) UI.toast((parts.length ? parts.join(' · ') + '. ' : '') + 'Storage is nearly full, so these choices could not be remembered: you may be asked about them again. Free some space under Backup and data.', {ms: 9000});
      else UI.toast(parts.length ? parts.join(' · ') : 'Everything from the preview is already here', {type:'ok', ms: 3600});
      Router.refresh();
    },
    'hm:resume': () => Workout.resume(),
    'hm:start': (el) => { haptic(12); startWorkout({tplId: el.dataset.id}); },
    'hm:light': (el) => { haptic(12); startWorkout({tplId: el.dataset.id}); },
    'hm:quick': () => { haptic(12); startWorkout({empty:true}); },
    'hm:other': (el) => chooseWorkout(el.dataset.id || null),
    'hm:first': () => {
      if(S.active){ Workout.resume(); return; }
      const up = upNext();
      if(up.tpl) startWorkout({tplId: up.tpl.id});
      else if(Tpl.all().length) chooseWorkout(null);
      else startWorkout({empty:true});
    },
    'hm:programs': () => Router.go('programs'),
    'hm:plan': () => Router.go('plan'),
    'hm:records': () => Router.go('records'),
    'hm:body': () => Router.go('body'),
    'hm:bw': () => BodyUI.logWeight(),
    'hm:day': (el) => HistoryUI.day(el.dataset.date),
    'hm:missed': (el) => chooseWorkout(null, el.dataset.date, el.dataset.id),
    'hm:streak': () => streakSheet(),
    'hm:level': () => levelSheet(null),
    'hm:sky': () => skySheet(),
    'hm:session': (el) => { const ov = UI._ovFor ? UI._ovFor(el) : null; if(ov) ov.close(); setTimeout(() => Router.go('session', {id: el.dataset.id}), ov ? 60 : 0); },
    'hm:target': async (el) => {
      if(streakOv){ streakOv.close(); streakOv = null; }
      const cur = S.profile.weeklyTarget || 3;
      const opts = [1, 2, 3, 4, 5, 6, 7].map(n => ({value: n, label: plural(n, 'workout') + ' a week', sub: n <= 2 ? 'Maintenance' : n <= 4 ? 'Steady progress' : 'High frequency'}));
      const v = await UI.choose({title:'Weekly target', options: opts, value: cur, footnote:'Your streak counts weeks that hit this target.'});
      if(v === undefined || v === cur) return;
      S.profile.weeklyTarget = v; Store.commit();
      UI.toast('Weekly target: ' + plural(v, 'workout'), {type:'ok'});
    },
  });
})();
