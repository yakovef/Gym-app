/* =====================================================================
   TRAIN (tr) — the hub (build a workout · this week · my routines),
   routines (detail · editor), the plan (fixed days / rotation), preset
   programs, the exercise library, and ExUI (exercise picker +
   custom-exercise editor) used app-wide.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     constants
     ------------------------------------------------------------------ */
  const REST_OPTS = [30, 45, 60, 90, 120, 150, 180, 240, 300];
  const LEVEL = {beginner:'Beginner', intermediate:'Intermediate', advanced:'Advanced'};
  const WHERE = {gym:'Full gym', basic:'Basic gym', home:'Home', bodyweight:'No equipment'};
  const GOAL = {strength:'Strength', muscle:'Build muscle', fatloss:'Fat loss', general:'General fitness'};
  const TYPES = [
    {v:'wr', l:'Weight & reps', s:'Barbell, dumbbell, machine', icon:'dumbbell'},
    {v:'bw', l:'Bodyweight', s:'Reps, optional extra weight', icon:'body'},
    {v:'t',  l:'Time', s:'Holds like a plank', icon:'timer'},
    {v:'cd', l:'Cardio', s:'Distance and time', icon:'pulse'},
  ];
  const EQ_ICON = {barbell:'logo', ezbar:'logo', trapbar:'logo', smith:'logo', dumbbell:'dumbbell', kettlebell:'kettlebell', machine:'grid',
    cable:'weight', bodyweight:'body', band:'repeat', cardio:'pulse', other:'dumbbell'};
  /* TPL_COLORS keys are storage names; these are what a screen reader says */
  const COLOR_NAME = {ember:'Orange', blue:'Blue', teal:'Teal', violet:'Violet', rose:'Red', lime:'Green', gold:'Gold', slate:'Grey', cyan:'Cyan', pink:'Pink'};
  const REFRESH = new Set(['train', 'routine', 'plan', 'programs', 'program']);
  const FIRST_CHUNK = 70, CHUNK = 90;
  const DRAFT_KEY = STORE_KEY + '.trdraft';   /* unsaved routine-editor drafts (survive reloads / the OS killing the app) */
  const DRAFT_MAX = 3;

  let rendRev = -1;              /* Store.rev at our last render (skip redundant refreshes) */

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const muscleKeys = () => (typeof MUSCLES !== 'undefined' ? Object.keys(MUSCLES) : []);
  const equipKeys = () => (typeof EQUIP !== 'undefined' ? Object.keys(EQUIP) : []);
  const isMuscle = (k) => !!k && muscleKeys().includes(k);
  const isEquip = (k) => !!k && equipKeys().includes(k);
  const programs = () => (typeof PROGRAMS !== 'undefined' && Array.isArray(PROGRAMS) ? PROGRAMS : []);
  const cvar = (t) => `--tr-c:${esc(Tpl.color(t))}`;
  const weekStartDow = () => (isNum(S.settings.weekStart) ? S.settings.weekStart : 1);
  const weekOrder = () => { const ws = weekStartDow(); return [0, 1, 2, 3, 4, 5, 6].map(i => (ws + i) % 7); };
  const relLower = (key) => { const r = D.rel(key); return /^(Today|Yesterday|Tomorrow)$/.test(r) ? r.toLowerCase() : r; };
  function relDay(key){
    const n = D.diff(key, D.today());
    if(n === 0) return 'Today';
    if(n === 1) return 'Tomorrow';
    if(n > 1 && n < 7) return D.fmt(key, {weekday:'long'});
    return D.rel(key);
  }
  /* shorten a (user) name for dialog / sheet titles and option labels */
  function short(s, n){
    s = String(s == null ? '' : s).trim();
    n = n || 40;
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  }
  /* one date rule for lists: "Today", "Yesterday", otherwise "Mon, Sep 28" (+ year when not this year) */
  function listDate(key){
    const dd = D.diff(D.today(), key);
    if(dd === 0) return 'Today';
    if(dd === 1) return 'Yesterday';
    const o = {weekday:'short', month:'short', day:'numeric'};
    if(key.slice(0, 4) !== D.today().slice(0, 4)) o.year = 'numeric';
    return D.fmt(key, o);
  }
  /* stored kg → <input> value at display precision (lb: 1 decimal, so 61.23 kg shows "135", not "134.99") */
  function wInput(kg){
    const v = U.toDisp(kg);
    if(v == null) return '';
    return String(U.isLb() ? Math.round(v * 10) / 10 : v);
  }
  /* "3 × 8–12", "5 × 5", "3 sets", "2 timed sets" */
  function target(row){
    const n = clamp(Math.round(row.sets || 3), 1, 99);
    const t = Ex.type(row.exId);
    if(t === 't') return plural(n, 'timed set');
    if(t === 'cd') return plural(n, 'cardio set');
    const lo = isNum(row.lo) && row.lo > 0 ? row.lo : null;
    const hi = isNum(row.hi) && row.hi > 0 ? row.hi : lo;
    if(!lo && !hi) return plural(n, 'set');
    if(!lo || lo === hi) return n + ' × ' + (hi || lo);
    return n + ' × ' + lo + '–' + hi;
  }
  /* last performance as "60×8, 60×8" (working sets only) */
  function lastText(exId){
    const l = Calc.last(exId);
    if(!l) return null;
    const t = Ex.type(exId);
    const work = l.sets.filter(s => Calc.isWork(s) && Calc.valid(s, t));
    if(!work.length) return null;
    const shown = work.slice(0, 4);
    return {date: l.date, text: F.setsShort(shown, t) + (work.length > shown.length ? ' +' + (work.length - shown.length) : '')};
  }
  function exTile(e){
    const icon = e.t === 't' ? 'timer' : e.t === 'cd' ? 'pulse' : (EQ_ICON[e.eq] || 'dumbbell');
    return `<span class="tr-tile">${ic(icon)}</span>`;
  }
  /* best record for the library row: "82.3 kg Est. 1RM", "15 reps", "1:30", "5 km" (same precision as Progress: U.fmt) */
  function recordHtml(e){
    const used = Calc.useCounts()[e.id];
    if(!used) return '';
    const pm = Calc.prMap();
    const b = (pm && pm.running && pm.running[e.id]) || Calc.bests(e.id);
    if(!b || !b.has) return '';
    const t = e.t || 'wr';
    const out = (v, l) => `<b>${esc(v)}</b><small>${esc(l)}</small>`;
    if(t === 'wr'){
      if(b.e1rm > 0) return out(U.fmt(b.e1rm, 1), 'Est. 1RM');
      if(b.r > 0) return out(String(b.r), 'Best reps');
    }
    if(t === 'bw' && b.r > 0) return out(String(b.r), 'Best reps');
    if(t === 't' && b.t > 0) return out(F.clock(b.t), 'Longest');
    if(t === 'cd' && b.d > 0) return out(F.n(U.distDisp(b.d), 2) + ' ' + U.distLabel(), 'Farthest');
    return '';
  }
  /* top muscles of a routine, ignoring removed exercises */
  function tplMuscles(t, n){
    const m = {};
    (t.ex || []).forEach(r => { const x = Ex.get(r.exId); if(x.missing || !x.m || x.m === 'other') return; m[x.m] = (m[x.m] || 0) + (r.sets || 3); });
    return Object.keys(m).sort((a, b) => m[b] - m[a]).slice(0, n || 3).map(k => Ex.muscleName(k));
  }
  /* the in-progress workout was started from this routine */
  const isLive = (id) => !!(S.active && !S.active.editingId && id && S.active.tplId === id);
  function sessionCount(tplId){ let n = 0; for(const s of Calc.sessions()) if(s.tplId === tplId) n++; return n; }
  function recentSessions(tplId, n){
    const out = [], ss = Calc.sessions();
    for(let i = ss.length - 1; i >= 0 && out.length < n; i--) if(ss[i].tplId === tplId) out.push(ss[i]);
    return out;
  }
  /* rotation order with dead ids removed */
  const rotation = () => S.plan.order.map(id => Tpl.get(id)).filter(Boolean);
  function schedDays(id){ return weekOrder().filter(d => S.plan.week[String(d)] === id); }
  /* short schedule text for a routine card, or null */
  function schedText(t){
    if(Plan.mode() === 'rotation'){
      const ord = rotation();
      const idx = ord.findIndex(x => x.id === t.id);
      return idx < 0 ? null : 'Rotation · ' + (idx + 1) + ' of ' + ord.length;
    }
    const days = schedDays(t.id);
    if(!days.length) return null;
    if(days.length === 7) return 'Every day';
    return days.map(d => D.dayName(d, 'short')).join(' · ');
  }
  /* long schedule sentence for the routine detail */
  function schedLong(t){
    if(Plan.mode() === 'rotation'){
      const ord = rotation();
      const idx = ord.findIndex(x => x.id === t.id);
      return idx < 0 ? null : 'Workout ' + (idx + 1) + ' of ' + ord.length + ' in your rotation';
    }
    const days = schedDays(t.id);
    if(!days.length) return null;
    if(days.length === 7) return 'Every day';
    const names = days.map(d => D.dayName(d, 'long'));
    return 'Every ' + (names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]);
  }
  function planCounts(){
    const ids = Object.values(S.plan.week).map(id => Tpl.get(id)).filter(Boolean);
    return {main: ids.filter(t => !t.light).length, light: ids.filter(t => t.light).length};
  }
  function hasPlan(){ return Plan.mode() === 'rotation' ? rotation().length > 0 : Object.values(S.plan.week).some(id => Tpl.get(id)); }
  function planTitle(){ return String(S.plan.name || '').trim() || (Plan.mode() === 'rotation' ? 'Rotation' : 'Weekly schedule'); }
  function planDesc(){
    if(Plan.mode() === 'rotation'){
      const n = rotation().length;
      return n ? plural(n, 'routine') + ' in order · ' + (S.profile.weeklyTarget || 3) + ' a week' : 'No routines in your rotation yet';
    }
    const c = planCounts();
    if(!c.main && !c.light) return 'No days scheduled yet';
    return plural(c.main, 'workout') + (c.light ? ' + ' + plural(c.light, 'light day') : '') + ' a week';
  }
  function notFound(title){
    return UI.hdr({title: '', back: true}) + UI.empty({icon:'warn', title: title || 'Not found', text:'It may have been deleted. Your workout history is safe.', cta:{label:'Back to Train', act:'nav:tab', data:{tab:'train'}, cls:'tinted'}});
  }
  /* fill a container with html pieces: the first chunk now, the rest over animation frames */
  function chunked(el, pieces, first){
    if(!el) return;
    const tok = {};
    el._trTok = tok;
    const n0 = Math.max(first || FIRST_CHUNK, 1);
    el.innerHTML = pieces.slice(0, n0).join('');
    let i = n0;
    const step = () => {
      if(el._trTok !== tok || !el.isConnected || i >= pieces.length) return;
      el.insertAdjacentHTML('beforeend', pieces.slice(i, i + CHUNK).join(''));
      i += CHUNK;
      if(i < pieces.length) requestAnimationFrame(step);
    };
    if(i < pieces.length) requestAnimationFrame(step);
  }
  function muscleChips(act, cur){
    const opts = [{v:'', l:'All'}].concat(muscleKeys().filter(k => k !== 'other').map(k => ({v:k, l:Ex.muscleName(k)})));
    return opts.map(o => `<button class="chip${String(o.v) === String(cur || '') ? ' on' : ''}" data-act="${act}"${attrs({v:o.v})}>${esc(o.l)}</button>`).join('');
  }
  /* where an exercise is used. Goals don't block a delete (they're removed with it), history/routines/the live workout do. */
  function usage(id){
    let sessions = 0, routines = 0;
    for(const s of S.sessions) if(s.ex.some(e => e.exId === id)) sessions++;
    for(const t of S.templates) if((t.ex || []).some(r => r.exId === id)) routines++;
    const active = !!(S.active && Array.isArray(S.active.ex) && S.active.ex.some(e => e.exId === id));
    const goals = (S.goals || []).filter(g => g && g.exId === id).length;
    return {sessions, routines, active, goals, any: sessions + routines > 0 || active};
  }

  /* ==================================================================
     TRAIN (tab root): build a workout · this week · my routines · links
     ================================================================== */
  const dot = (t) => `<i class="tr-dot" style="${cvar(t)}"></i>`;
  const homeTag = (t) => (t && t.place === 'home' ? `<span class="tag tr-home">${ic('home')}Home</span>` : '');
  /* "done today", "last Monday", "last Dec 15"; null when the routine was never done */
  function lastShort(id){
    const s = Tpl.lastDone(id);
    if(!s) return null;
    const dd = D.diff(D.today(), s.date);
    return dd === 0 ? 'done today' : dd === 1 ? 'done yesterday' : 'last ' + D.rel(s.date);
  }
  /* the one clear entry, and under it the two small ways to start without a routine */
  function buildEntry(){
    const alt = `<div class="tr-alt"><button class="link-btn" data-act="tr:empty">Empty workout</button><i></i><button class="link-btn" data-act="tr:past">Log a past workout</button></div>`;
    if(Builder.open.isStub) return alt;
    return `<button class="tr-build" data-act="tr:build">
      <span class="tr-build-ic">${ic('wand')}</span>
      <span class="grow"><span class="tr-build-t">Build a workout</span><span class="tr-build-s">Place, time and focus</span></span>
      ${ic('chev-r', 20, 'tr-build-chev')}
    </button>` + alt;
  }
  /* " · 2 of 4" for a routine in the rotation */
  function rotPos(t){
    const ord = rotation(), i = ord.findIndex(x => x.id === t.id);
    return i < 0 || ord.length < 2 ? '' : ' · ' + (i + 1) + ' of ' + ord.length;
  }
  /* what the plan says is next, with a start button (first line of the week card) */
  function nextLine(up){
    const a = S.active && !S.active.editingId ? S.active : null;
    if(a && !(up && up.tpl && up.tpl.id === a.tplId)){
      /* another workout is open: that is what is next, whatever the plan says */
      const at = a.tplId ? Tpl.get(a.tplId) : null;
      return `<div class="tr-nx" data-act="app:resume" role="button" tabindex="0">
        <div class="grow">
          <div class="tr-eyebrow">In progress</div>
          <div class="tr-nx-name">${at ? dot(at) : ''}<span class="tr-clamp">${esc(a.name || 'Workout')}</span></div>
          <div class="tr-nx-sub">${esc(up && up.tpl ? 'Planned next: ' + up.tpl.name : plural((a.ex || []).length, 'exercise'))}</div>
        </div>
        <button class="btn tinted tr-nx-go" data-act="app:resume">${ic('play')}Resume</button>
      </div>`;
    }
    if(!up) return '';
    const rot = Plan.mode() === 'rotation';
    const day = up.day && up.day.key;
    let t = up.tpl, lab = '';
    if(t){
      const back = day ? D.diff(D.today(), day) : 0;
      lab = up.reason === 'today' ? 'Today' : up.reason === 'start' ? 'First on your plan'
        : up.reason === 'missed' && day ? 'Planned ' + (back === 1 ? 'yesterday' : D.dayName(D.dow(day), 'long'))
        : up.reason === 'next' && day ? 'Next · ' + relDay(day) : up.reason === 'rotation' ? 'Next in rotation' + rotPos(t) : 'Next';
    } else if(up.light && !Calc.onDate(D.today()).some(s => s.tplId === up.light.id)){
      t = up.light; lab = 'Today · optional';
    }
    if(t){
      const empty = !t.ex.length, live = isLive(t.id);
      return `<div class="tr-nx" data-act="tr:open"${attrs({id: t.id})} role="button" tabindex="0">
        <div class="grow">
          <div class="tr-eyebrow">${esc(live ? 'In progress' : lab)}</div>
          <div class="tr-nx-name">${dot(t)}<span class="tr-clamp">${esc(t.name)}</span>${homeTag(t)}</div>
          <div class="tr-nx-sub">${esc(empty ? 'No exercises yet' : Tpl.summary(t))}</div>
        </div>
        ${live ? `<button class="btn tinted tr-nx-go" data-act="app:resume">${ic('play')}Resume</button>`
          : empty ? `<button class="btn tinted tr-nx-go" data-act="tr:edit"${attrs({id: t.id})}>${ic('plus')}Add</button>`
                : `<button class="btn tinted tr-nx-go" data-act="tr:start"${attrs({id: t.id})} aria-label="${esc('Start ' + t.name)}">${ic('play')}Start</button>`}
      </div>`;
    }
    if(up.reason === 'weekDone'){
      const wg = Calc.weekGoal();
      return `<div class="tr-nx plain">
        <span class="tr-nx-ic ok">${ic('check')}</span>
        <div class="grow"><div class="tr-nx-t">Planned workouts done</div><div class="tr-nx-sub">${esc(wg.n + ' of ' + wg.goal + ' this week')}</div></div>
      </div>`;
    }
    if(rot) return `<div class="tr-nx plain" data-act="nav:go" data-to="plan" role="button" tabindex="0">
        <span class="tr-nx-ic">${ic('repeat')}</span>
        <div class="grow"><div class="tr-nx-t">Your rotation is empty</div><div class="tr-nx-sub">Add routines in the order you do them.</div></div>
        ${ic('chev-r', 18, 'tr-chev')}
      </div>`;
    return `<div class="tr-nx plain">
      <span class="tr-nx-ic">${ic('calendar')}</span>
      <div class="grow"><div class="tr-nx-t">No days planned</div><div class="tr-nx-sub">Tap a day to give it a routine.</div></div>
    </div>`;
  }
  /* seven days: date (a check once trained) and a dot in the colour of the planned routine. Week mode: tap a day to change it. */
  function weekStrip(){
    const rot = Plan.mode() === 'rotation';
    return `<div class="tr-wk">${Plan.week().map(d => {
      const t = d.tpl;
      const did = d.sessions.length > 0, counted = d.sessions.some(s => !s.bonus);
      const cls = (d.isToday ? ' today' : '') + (did ? (counted ? ' did' : ' did soft') : '') + (t ? (t.light ? ' light' : ' has') : '') + (d.isPast && !did ? ' past' : '');
      const label = D.dayName(d.dow, 'long') + (rot ? '' : ' · ' + (t ? t.name : 'Rest')) + (did ? ' · done' : '');
      const inner = `<b>${esc(D.dayName(d.dow, 'narrow'))}</b><span class="tr-wd-c num">${did ? ic('check') : D.parse(d.key).getDate()}</span><i class="tr-wd-dot"${t ? ` style="${cvar(t)}"` : ''}></i>`;
      return rot ? `<span class="tr-wd${cls}" title="${esc(label)}">${inner}</span>`
        : `<button class="tr-wd${cls}" data-act="tr:planDay"${attrs({dow: d.dow})} aria-label="${esc(label)}">${inner}</button>`;
    }).join('')}</div>`;
  }
  function weekCard(){
    return `<div class="section">${UI.sectionHd('This week', 'Edit plan', 'nav:go', {to: 'plan'})}
      <div class="card tr-week">${nextLine(Plan.upNext())}${weekStrip()}</div>
    </div>`;
  }
  /* compact row: colour dot, name, "6 exercises · ~40 min · last Monday"; tap opens, the round button starts */
  function routineRow(t){
    const empty = !t.ex.length, live = isLive(t.id);
    const last = lastShort(t.id);
    const sub = empty ? 'No exercises yet' : Tpl.summary(t) + (last ? ' · ' + last : '');
    return `<div class="lrow tr-rr" data-act="tr:open"${attrs({id: t.id})} role="button" tabindex="0">
      ${dot(t)}
      <span class="lr-main">
        <span class="tr-rr-t"><span class="lr-title">${esc(t.name)}</span>${homeTag(t)}${live ? '<span class="tag accent">In progress</span>' : ''}</span>
        <span class="lr-sub">${esc(sub)}</span>
      </span>
      ${live ? `<button class="tr-play on" data-act="app:resume" aria-label="Resume workout">${ic('play')}</button>`
        : empty ? `<button class="tr-play" data-act="tr:edit"${attrs({id: t.id})} aria-label="${esc('Add exercises to ' + t.name)}">${ic('plus')}</button>`
              : `<button class="tr-play" data-act="tr:start"${attrs({id: t.id})} aria-label="${esc('Start ' + t.name)}">${ic('play')}</button>`}
    </div>`;
  }
  function emptyRoutines(){
    return `<div class="card tr-none">
      <h3>No routines yet</h3>
      <p>A routine is a workout you save and repeat. Add a ready-made program, or put your own together.</p>
      <div class="btn-row">
        <button class="btn tinted" data-act="nav:go" data-to="programs">${ic('layers')}Programs</button>
        <button class="btn outline" data-act="tr:new">${ic('plus')}New routine</button>
      </div>
    </div>`;
  }
  function hubLinks(hasRoutines){
    const np = programs().length, nx = Ex.all().length;
    return `<div class="section"><div class="list tr-links">
      ${np && hasRoutines ? UI.row({icon:'layers', title:'Programs', sub: plural(np, 'ready-made plan'), chev:true, act:'nav:go', data:{to:'programs'}}) : ''}
      ${UI.row({icon:'book', title:'Exercise library', sub: nx + ' exercises with how-tos', chev:true, act:'nav:go', data:{to:'library'}})}
    </div></div>`;
  }
  function renderTrain(){
    rendRev = Store.rev;
    const all = Tpl.all();
    const main = all.filter(t => !t.light), light = all.filter(t => t.light);
    const st = S.sessions.length ? Calc.streak() : null;
    let h = `<div class="tr-root tr-train">`;
    h += UI.largeTitle('Train', st ? st.thisWeek + ' of ' + st.target + ' workouts this week' : '');
    h += buildEntry();
    h += draftCards();
    if(!all.length){
      h += emptyRoutines();
    } else {
      h += weekCard();
      h += `<div class="section"><div class="section-hd"><h2>My routines</h2><button class="link-btn tr-new" data-act="tr:new">${ic('plus', 16)}New</button></div>`;
      h += main.length ? `<div class="list">${main.map(routineRow).join('')}</div>`
        : `<div class="tr-hint">${ic('info')}<span>Only rest-day routines so far. Add a routine for your training days.</span></div>`;
      if(light.length) h += `<div class="list-hd">Rest-day routines</div><div class="list">${light.map(routineRow).join('')}</div>`;
      h += `</div>`;
    }
    h += hubLinks(all.length > 0);
    h += `</div>`;
    return h;
  }

  /* ==================================================================
     ROUTINE DETAIL
     ================================================================== */
  function supersetFlags(ex){
    /* position of each row in a superset: '', 'start', 'mid', 'end' */
    const out = ex.map(() => '');
    for(let i = 0; i < ex.length; i++){
      const linkedPrev = i > 0 && ex[i - 1].link;
      const linkedNext = i < ex.length - 1 && ex[i].link;
      out[i] = linkedPrev && linkedNext ? 'mid' : linkedNext ? 'start' : linkedPrev ? 'end' : '';
    }
    return out;
  }
  function lastSub(s){
    const st = Calc.sstats(s);
    /* the row title is relative ("Last done Monday"), so the sub carries the calendar date */
    const bits = [s.date.slice(0, 4) === D.today().slice(0, 4) ? D.short(s.date) : D.full(s.date)];
    if(st.dur) bits.push(F.dur(st.dur));
    if(st.vol > 0) bits.push(F.vol(st.vol));
    else if(st.sets) bits.push(plural(st.sets, 'set'));
    return bits.join(' · ');
  }
  /* the same routine rebuilt for the home kit (builder module), or null */
  function homeVersion(t){
    if(!t || t.place === 'home' || !t.ex.length || Builder.open.isStub) return null;
    try{ const b = Builder.homeVersion(t.id); return b && Array.isArray(b.ex) && b.ex.length ? b : null; }
    catch(e){ logError(e, 'tr.homeVersion'); return null; }
  }
  function renderRoutine(p){
    rendRev = Store.rev;
    const t = Tpl.get(p.id);
    if(!t) return notFound('Routine not found');
    const prog = t.prog ? programs().find(x => x.id === t.prog) : null;
    const muscles = tplMuscles(t, 4);
    const times = sessionCount(t.id);
    const last = Tpl.lastDone(t.id);
    const sched = schedLong(t);
    const ss = supersetFlags(t.ex);
    const sets = Tpl.setCount(t);
    const empty = !t.ex.length;
    const hv = homeVersion(t);
    const fact = (v, l) => `<div><b class="num">${esc(v)}</b><span>${esc(l)}</span></div>`;
    let h = `<div class="tr-root tr-detail">`;
    h += UI.hdr({title: t.name, back: true, actions: `<button class="icon-btn" data-act="tr:more"${attrs({id:t.id, from:'detail'})} aria-label="More options">${ic('more')}</button>`});
    h += `<section class="tr-hero">
      <div class="tr-eyebrow">${dot(t)}<span class="ellipsis">${esc(t.light ? 'Rest-day routine' : prog ? prog.name : 'Routine')}</span>${homeTag(t)}</div>
      <h1 class="tr-hero-name tr-clamp" title="${esc(t.name)}">${esc(t.name)}</h1>
      ${muscles.length ? `<p class="tr-hero-m">${esc(muscles.join(' · '))}</p>` : ''}
      ${t.note ? `<p class="tr-hero-note">${esc(t.note)}</p>` : ''}
      <div class="tr-facts">
        ${fact(t.ex.length, t.ex.length === 1 ? 'exercise' : 'exercises')}
        ${fact(sets, sets === 1 ? 'set' : 'sets')}
        ${fact(empty ? '–' : '~' + Tpl.estMin(t), 'minutes')}
        ${fact(times, times === 1 ? 'time done' : 'times done')}
      </div>
      ${isLive(t.id) ? `<button class="btn primary lg block" data-act="app:resume">${ic('play')}Resume workout</button>`
        : empty ? `<button class="btn primary lg block" data-act="tr:edit"${attrs({id:t.id})}>${ic('plus')}Add exercises</button>`
              : `<button class="btn primary lg block" data-act="tr:start"${attrs({id:t.id})}>${ic('play')}Start workout</button>`}
    </section>`;
    /* plan, last time, home version */
    h += `<div class="list tr-info">
      ${UI.row({icon: Plan.mode() === 'rotation' ? 'repeat' : 'calendar', title: sched || 'Not on your plan', sub: sched ? planTitle() : 'Give it a day or a place in your rotation', chev: true, act:'nav:go', data:{to:'plan'}})}
      ${UI.row({icon:'history', title: last ? 'Last done ' + relLower(last.date) : 'Not done yet', sub: last ? lastSub(last) : 'The first session sets your starting point'})}
      ${hv ? UI.row({icon:'home', title:'Home version', sub: plural(hv.ex.length, 'exercise') + ' · ~' + (hv.est || hv.minutes) + ' min with your kit', chev: true, act:'tr:homeVer', data:{id: t.id}}) : ''}
    </div>`;
    /* exercises */
    h += `<div class="section"><div class="section-hd"><h2>Exercises</h2>${empty ? '' : `<button class="link-btn" data-act="tr:edit"${attrs({id:t.id})}>Edit</button>`}</div>`;
    if(empty){
      h += `<div class="tr-hint">${ic('info')}<span>This routine has no exercises yet.</span></div>`;
    } else {
      h += `<div class="tr-exl">${t.ex.map((row, i) => {
        const ex = Ex.get(row.exId);
        const lt = ex.missing ? null : lastText(row.exId);
        const rest = isNum(row.rest) ? row.rest : Ex.restFor(row.exId);
        const tgt = target(row) + (rest > 0 ? ' · rest ' + F.rest(rest) : '') + (isNum(row.w) && row.w !== 0 && (ex.t === 'wr' || ex.t === 'bw') ? ' · start ' + (ex.t === 'bw' && row.w > 0 ? '+' : '') + U.fmt(row.w) : '');
        const tag = ex.missing ? 'div' : 'button';
        return `${ss[i] === 'start' ? `<div class="tr-ss-label">${ic('link')}Superset</div>` : ''}
        <${tag} class="tr-exr${ss[i] ? ' ss ss-' + ss[i] : ''}"${ex.missing ? '' : ` data-act="tr:exOpen"${attrs({id:row.exId})}`}>
          <span class="tr-num num">${i + 1}</span>
          <span class="tr-exr-main">
            <span class="tr-exr-name">${esc(ex.name)}</span>
            <span class="tr-exr-tgt num">${esc(ex.missing ? 'This exercise was removed. Swap it in Edit.' : tgt)}</span>
            ${row.note ? `<span class="tr-exr-note">${esc(row.note)}</span>` : ''}
            ${ex.missing ? '' : lt ? `<span class="tr-exr-last"><span>${esc(D.rel(lt.date))}</span> · <span class="num">${esc(lt.text)}</span></span>` : `<span class="tr-exr-last">Not logged yet</span>`}
          </span>
          ${ex.missing ? '' : ic('chev-r', 18, 'tr-chev')}
        </${tag}>`;
      }).join('')}</div>`;
    }
    h += `</div>`;
    /* recent sessions */
    const recent = recentSessions(t.id, 3);
    if(recent.length){
      h += `<div class="section"><div class="section-hd"><h2>Recent</h2></div><div class="list">${recent.map(s => {
        const st = Calc.sstats(s);
        const bits = [];
        if(st.dur) bits.push(F.dur(st.dur));
        bits.push(st.vol > 0 ? F.vol(st.vol) : plural(st.sets, 'set'));
        if(st.prs) bits.push(plural(st.prs, 'record'));
        return UI.row({icon:'calendar-check', title: listDate(s.date), sub: bits.join(' · '), chev:true, act:'nav:go', data:{to:'session', id:s.id}});
      }).join('')}</div></div>`;
    }
    h += `</div>`;
    return h;
  }

  /* ==================================================================
     ROUTINE ACTIONS (shared by list + detail)
     ================================================================== */
  function newRoutine(){
    const t = Tpl.create('New routine', [], {trNew: true});
    Router.go('routine-edit', {id: t.id, isNew: true});
  }
  async function confirmDelete(t){
    const ok = await UI.confirm({danger:true, title:'Delete “' + short(t.name) + '”?', msg:'Your past workouts stay in your history.', ok:'Delete routine', cancel:'Keep it'});
    if(!ok || !Tpl.get(t.id)) return false;
    Tpl.remove(t.id);
    draftDrop(t.id);
    UI.toast('Routine deleted', {type:'ok'});
    return true;
  }
  function moveTpl(id, d){
    const list = S.templates;
    const t = Tpl.get(id); if(!t) return;
    const grp = list.filter(x => !x.archived && !!x.light === !!t.light);
    const gi = grp.indexOf(t), gj = gi + d;
    if(gj < 0 || gj >= grp.length) return;
    const other = grp[gj];
    const i = list.indexOf(t), j = list.indexOf(other);
    list[i] = other; list[j] = t;
    Store.commit();
  }
  async function moreMenu(el){
    const t = Tpl.get(el.dataset.id); if(!t) return;
    const fromList = el.dataset.from === 'list';
    const grp = Tpl.all().filter(x => !!x.light === !!t.light);
    const gi = grp.indexOf(t);
    const opts = [
      {value:'edit', label:'Edit routine', icon:'edit'},
      {value:'dup', label:'Duplicate', icon:'copy'},
      {value:'plan', label: schedText(t) ? 'Change its day' : 'Add to plan', icon:'calendar'},
    ];
    if(gi > 0) opts.push({value:'up', label:'Move up in my routines', icon:'arrow-up'});
    if(gi >= 0 && gi < grp.length - 1) opts.push({value:'down', label:'Move down in my routines', icon:'arrow-down'});
    opts.push({value:'del', label:'Delete routine', icon:'trash', danger:true});
    const v = await UI.choose({title: short(t.name, 48), options: opts});
    if(v === undefined || !Tpl.get(t.id)) return;
    if(v === 'edit') Router.go('routine-edit', {id: t.id});
    else if(v === 'plan') Router.go('plan');
    else if(v === 'dup'){
      const c = Tpl.duplicate(t.id);
      if(!c) return;
      if(fromList) Router.refresh(); else Router.replace('routine', {id: c.id});
      UI.toast('Routine duplicated', {type:'ok', action:{label:'Edit', fn: () => { if(Tpl.get(c.id)) Router.go('routine-edit', {id: c.id}); }}});
    }
    else if(v === 'up' || v === 'down'){
      moveTpl(t.id, v === 'up' ? -1 : 1);
      Router.refresh();
      if(!fromList){ const g2 = Tpl.all().filter(x => !!x.light === !!t.light); UI.toast('Now ' + (g2.indexOf(t) + 1) + ' of ' + g2.length + ' in your list', {type:'ok'}); }
    }
    else if(v === 'del'){
      if(await confirmDelete(t)){ if(fromList) Router.refresh(); else Router.back(); }
    }
  }
  async function logPast(){
    const y = D.add(D.today(), -1);
    const v = await UI.prompt({title:'Log a past workout', msg:'Which day did you train?', type:'date', value: y, ok:'Continue'});
    if(v == null) return;
    const date = String(v).trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(D.parse(date).getTime())){ UI.toast('Pick a valid date', {type:'err'}); return; }
    if(date > D.today()){ UI.toast('That day hasn’t happened yet', {type:'err'}); return; }
    const all = Tpl.all().filter(t => t.ex.length);
    let tplId = null;
    if(all.length){
      const pick = await UI.choose({title: D.long(date), options: [{value:'', label:'Empty workout', sub:'Add exercises as you go', icon:'plus'}]
        .concat(all.map(t => ({value: t.id, label: short(t.name, 60), sub: t.light ? 'Rest-day routine' : Tpl.summary(t), icon: t.light ? 'zzz' : 'dumbbell'})))});
      if(pick === undefined) return;
      tplId = pick || null;
    }
    Workout.start(tplId ? {date, tplId} : {date});
  }

  /* ==================================================================
     ROUTINE EDITOR (full screen; edits a deep copy)
     ================================================================== */
  let ed = null;          /* {params, id, isNew, orig(json), draft, saved, cancelled} */
  let edLast = null;      /* last discarded editor (for Undo) */
  function normRow(r){
    const t = Ex.type(r.exId);
    const reps = t === 'wr' || t === 'bw';
    const toInt = (v) => { const n = parseNum(v); return n != null && n > 0 ? Math.min(999, Math.round(n)) : null; };
    return {exId: r.exId, sets: clamp(parseInt(r.sets, 10) || 3, 1, 20), lo: reps ? toInt(r.lo) : null, hi: reps ? toInt(r.hi) : null,
      rest: isNum(r.rest) && r.rest > 0 ? r.rest : null, note: r.note ? String(r.note) : '', link: !!r.link, w: isNum(r.w) ? r.w : null};
  }
  /* the editor's view of a saved routine */
  function baseDraft(t, isNew){
    const draft = {name: t.name || '', color: t.color && TPL_COLORS[t.color] ? t.color : 'slate', note: t.note || '', light: !!t.light, ex: (t.ex || []).map(normRow)};
    if(isNew && t.trNew && draft.name === 'New routine') draft.name = '';
    return draft;
  }
  /* a draft read back from storage: never trust its shape */
  function cleanDraft(d){
    d = d && typeof d === 'object' ? d : {};
    return {name: String(d.name == null ? '' : d.name).slice(0, 80), color: TPL_COLORS[d.color] ? d.color : 'slate', note: String(d.note == null ? '' : d.note).slice(0, 300), light: !!d.light,
      ex: (Array.isArray(d.ex) ? d.ex : []).filter(r => r && typeof r === 'object' && typeof r.exId === 'string' && r.exId).slice(0, 60).map(normRow)};
  }
  function edInit(p){
    if(p.restore && edLast && edLast.id === p.id){
      const e = edLast; edLast = null;
      return Object.assign(e, {params: p, saved: false, cancelled: false});
    }
    const t = Tpl.get(p.id);
    if(!t) return null;
    let isNew = !!p.isNew;
    const stored = draftGet(t.id);
    if(stored && stored.isNew && t.trNew) isNew = true;
    const base = baseDraft(t, isNew);
    /* unsaved work from before a reload / app kill: pick up where the user left off */
    const draft = stored ? cleanDraft(stored.draft) : deepClone(base);
    return {params: p, id: t.id, isNew, orig: JSON.stringify(base), draft, saved: false, cancelled: false, restored: !!stored && JSON.stringify(draft) !== JSON.stringify(base)};
  }
  const edDirty = () => !!ed && JSON.stringify(ed.draft) !== ed.orig;
  const edHome = () => { const t = ed && Tpl.get(ed.id); return !!(t && t.place === 'home'); };

  /* ---- draft persistence (localStorage STORE_KEY + '.trdraft' → {v, items:[{id, isNew, draft, at}]}, newest first) ---- */
  function draftsAll(){
    try{
      const raw = localStorage.getItem(DRAFT_KEY);
      if(!raw) return [];
      const o = JSON.parse(raw);
      const items = o && Array.isArray(o.items) ? o.items : [];
      return items.filter(d => d && typeof d === 'object' && typeof d.id === 'string' && d.id && d.draft && typeof d.draft === 'object');
    }catch(e){ return []; }
  }
  function draftsSet(items){
    try{
      if(items.length) localStorage.setItem(DRAFT_KEY, JSON.stringify({v: 1, items: items.slice(0, DRAFT_MAX)}));
      else localStorage.removeItem(DRAFT_KEY);
      return true;
    }catch(e){ return false; }   /* storage full / blocked: the in-memory editor still works; core shows its own storage banner */
  }
  function draftGet(id){ return draftsAll().find(d => d.id === id) || null; }
  function draftDrop(id){
    const all = draftsAll();
    const rest = all.filter(d => d.id !== id);
    if(rest.length !== all.length) draftsSet(rest);
  }
  /* worth keeping? a new routine with a name or exercises, or real edits to an existing one */
  function draftUseful(d){
    const t = Tpl.get(d.id);
    const dr = cleanDraft(d.draft);
    if(d.isNew) return !!(dr.name.trim() || dr.ex.length);
    return !!t && JSON.stringify(dr) !== JSON.stringify(baseDraft(t, false));
  }
  function draftWrite(){
    const e = ed;
    if(!e || e.saved || e.cancelled) return;
    const all = draftsAll(), rest = all.filter(d => d.id !== e.id);
    const useful = e.isNew ? !!(String(e.draft.name || '').trim() || e.draft.ex.length) : JSON.stringify(e.draft) !== e.orig;
    if(useful) draftsSet([{id: e.id, isNew: e.isNew, draft: e.draft, at: Date.now()}].concat(rest));
    else if(rest.length !== all.length) draftsSet(rest);
  }
  const draftSaveSoon = debounce(draftWrite, 300);
  /* the OS may kill a backgrounded PWA without warning: write the pending draft now */
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden' && ed) draftSaveSoon.flush(); });
  window.addEventListener('pagehide', () => { if(ed) draftSaveSoon.flush(); });
  const DRAFT_TOAST = /^Unsaved (routine|changes): /;
  /* the boot "Unsaved …: Continue" toast is moot once the draft is open in the editor */
  function hideDraftToast(){
    $$('#toast-wrap .toast').forEach(el => {
      const sp = el.querySelector('span');
      if(!sp || !DRAFT_TOAST.test(sp.textContent) || el.classList.contains('out')) return;
      el.classList.add('out');
      setTimeout(() => el.remove(), 260);
    });
  }
  /* open the editor on a stored draft (re-creating a new routine's placeholder when needed) */
  function draftResume(id){
    const d = draftGet(id);
    if(!d) return;
    if(!Tpl.get(d.id)){
      if(!d.isNew){ draftDrop(d.id); UI.toast('That routine no longer exists', {type:'err'}); if(Router.cur().name === 'train') Router.refresh(); return; }
      const dr = cleanDraft(d.draft);
      S.templates.push({id: d.id, name: 'New routine', color: dr.color, note: '', ex: [], created: Date.now(), trNew: true});
      Store.commit();
    }
    Router.go('routine-edit', {id: d.id, isNew: !!d.isNew});
  }
  function draftLabel(d){
    const dr = cleanDraft(d.draft);
    const t = Tpl.get(d.id);
    const name = dr.name.trim() || (!d.isNew && t ? t.name : 'New routine');
    return {name, n: dr.ex.length};
  }
  /* Train hub: an unsaved routine gets one row with Continue / Discard */
  function draftCards(){
    const items = draftsAll().filter(d => (!ed || ed.id !== d.id) && draftUseful(d));
    return items.map(d => {
      const l = draftLabel(d);
      return `<div class="tr-draft">
        <div class="grow">
          <div class="tr-eyebrow">${d.isNew ? 'Unsaved routine' : 'Unsaved changes'}</div>
          <div class="tr-draft-s"><span class="tr-draft-n">${esc(l.name)}</span><span> · ${esc(plural(l.n, 'exercise'))}</span></div>
        </div>
        <button class="btn ghost sm" data-act="tr:draftDiscard"${attrs({id: d.id})}>Discard</button>
        <button class="btn tinted sm" data-act="tr:draftResume"${attrs({id: d.id})}>Continue</button>
      </div>`;
    }).join('');
  }
  function restSelect(row, i){
    const def = Ex.restFor(row.exId);
    const vals = REST_OPTS.slice();
    if(isNum(row.rest) && !vals.includes(row.rest)){ vals.push(row.rest); vals.sort((a, b) => a - b); }
    return `<select class="input" data-change="tr:edRest"${attrs({i})} aria-label="Rest time">
      <option value=""${isNum(row.rest) ? '' : ' selected'}>Default ${esc(F.rest(def))}</option>
      ${vals.map(v => `<option value="${v}"${row.rest === v ? ' selected' : ''}>${esc(F.rest(v))}</option>`).join('')}
    </select>`;
  }
  function edRowHtml(row, i, n){
    const ex = Ex.get(row.exId), type = ex.t || 'wr';
    const reps = type === 'wr' || type === 'bw';
    const linked = row.link && i < n - 1;
    return `<div class="tr-er${linked ? ' linked' : ''}${ex.missing ? ' missing' : ''}" id="tr-er-${i}">
      <div class="tr-er-hd">
        <span class="tr-num num">${i + 1}</span>
        <div class="grow">
          <div class="tr-er-name">${esc(ex.name)}</div>
          <div class="tr-er-sub">${esc(ex.missing ? 'Not in your library. Swap or remove it.' : Ex.muscleName(ex.m) + ' · ' + Ex.equipName(ex.eq))}</div>
        </div>
      </div>
      <div class="tr-er-grid">
        <div class="tr-mf"><label>Sets</label>
          <div class="tr-step">
            <button data-act="tr:edSets"${attrs({i, d:-1})} aria-label="Fewer sets"${row.sets <= 1 ? ' disabled' : ''}>${ic('minus')}</button>
            <span class="num" id="tr-er-sets-${i}">${row.sets}</span>
            <button data-act="tr:edSets"${attrs({i, d:1})} aria-label="More sets"${row.sets >= 20 ? ' disabled' : ''}>${ic('plus')}</button>
          </div>
        </div>
        ${reps ? `<div class="tr-mf"><label>Rep range</label>
          <div class="tr-range">
            <input class="input num" type="text" inputmode="numeric" maxlength="3" placeholder="8" aria-label="Minimum reps" value="${esc(row.lo == null ? '' : row.lo)}" data-input="tr:edRep" data-change="tr:edRepFix"${attrs({i, k:'lo'})}>
            <span>–</span>
            <input class="input num" type="text" inputmode="numeric" maxlength="3" placeholder="12" aria-label="Maximum reps" value="${esc(row.hi == null ? '' : row.hi)}" data-input="tr:edRep" data-change="tr:edRepFix"${attrs({i, k:'hi'})}>
          </div></div>`
          : `<div class="tr-mf"><label>Target</label><div class="tr-mf-static">${ic(type === 't' ? 'timer' : 'pulse')}${type === 't' ? 'Timed hold' : 'Distance & time'}</div></div>`}
        <div class="tr-mf"><label>Rest</label>${restSelect(row, i)}</div>
        ${reps ? `<div class="tr-mf"><label>${type === 'bw' ? 'Added weight' : 'Start weight'}</label>
          <div class="input-suffix"><input class="input num" type="text" inputmode="decimal" placeholder="Optional" aria-label="${type === 'bw' ? 'Added weight' : 'Start weight'}" value="${esc(wInput(row.w))}" data-input="tr:edW"${attrs({i})}><span>${esc(U.u)}</span></div></div>` : ''}
      </div>
      <input class="input tr-er-note${row.note || row._noteOpen ? '' : ' hidden'}" type="text" maxlength="120" placeholder="Note, e.g. seat on notch 4" aria-label="Exercise note" value="${esc(row.note || '')}" data-input="tr:edExNote"${attrs({i})} autocomplete="off" enterkeyhint="done">
      ${i < n - 1 ? `<div class="tr-er-link"><span>${ic('link')}Superset with next</span>${UI.switch('tr:edLink', !!row.link, {i})}</div>` : ''}
      <div class="tr-er-tools">
        <button class="tr-tool" data-act="tr:edMove"${attrs({i, d:-1})} aria-label="Move up"${i === 0 ? ' disabled' : ''}>${ic('arrow-up')}</button>
        <button class="tr-tool" data-act="tr:edMove"${attrs({i, d:1})} aria-label="Move down"${i === n - 1 ? ' disabled' : ''}>${ic('arrow-down')}</button>
        <button class="tr-tool${row.note || row._noteOpen ? ' on' : ''}" data-act="tr:edNoteShow"${attrs({i})} aria-label="Add a note">${ic('note')}</button>
        <span class="grow"></span>
        <button class="tr-tool txt" data-act="tr:edSwap"${attrs({i})}>${ic('swap')}Swap</button>
        <button class="tr-tool txt danger" data-act="tr:edRemove"${attrs({i})}>${ic('trash')}Remove</button>
      </div>
    </div>`;
  }
  function edCountText(){
    const ex = ed.draft.ex;
    if(!ex.length) return '';
    return plural(ex.length, 'exercise') + ' · ' + plural(sum(ex, r => r.sets), 'set');
  }
  function edListHtml(){
    const ex = ed.draft.ex;
    if(!ex.length) return `<div class="tr-ed-empty">${ic('dumbbell')}<div><b>No exercises yet</b><span>Add the ones you want in this routine.</span></div></div>`;
    return ex.map((r, i) => edRowHtml(r, i, ex.length)).join('');
  }
  function edRenderList(focusIdx){
    const list = $('#tr-ed-list'); if(!list || !ed) return;
    list.innerHTML = edListHtml();
    const c = $('#tr-ed-count'); if(c) c.textContent = edCountText();
    if(focusIdx != null){
      const card = $('#tr-er-' + focusIdx);
      if(card){
        card.classList.add('tr-flash');
        const r = card.getBoundingClientRect();
        if(r.top < 70 || r.bottom > innerHeight - 20) card.scrollIntoView({block:'center', behavior:'smooth'});
      }
    }
  }
  function renderEditor(p){
    rendRev = Store.rev;
    if(!ed || ed.params !== p) ed = edInit(p);
    if(!ed) return notFound('Routine not found');
    const d = ed.draft;
    const swatches = Object.keys(TPL_COLORS).map(k => `<button class="tr-sw${d.color === k ? ' on' : ''}" data-act="tr:edColor"${attrs({v:k})} style="--tr-c:${esc(TPL_COLORS[k])}" role="radio" aria-checked="${d.color === k}" aria-label="${esc(COLOR_NAME[k] || k)}"><i></i></button>`).join('');
    return `<div class="tr-root tr-ed">
      <header class="hdr tr-ed-hdr">
        <button class="btn ghost sm tr-hbtn" data-act="tr:edCancel">Cancel</button>
        <div class="grow hdr-title tr-ed-title">${ed.isNew ? 'New routine' : 'Edit routine'}</div>
        <button class="btn primary sm tr-hbtn" data-act="tr:edSave">Save</button>
      </header>
      ${ed.restored ? `<div class="tr-ed-restored">${ic('refresh')}<span class="grow">Unsaved changes restored</span><button class="link-btn" data-act="tr:edDiscardDraft">Discard</button></div>` : ''}
      <div class="tr-ed-id">
        <input class="tr-ed-name" id="tr-ed-name" type="text" maxlength="60" placeholder="Routine name" aria-label="Routine name" value="${esc(d.name)}" data-input="tr:edName" autocomplete="off" enterkeyhint="done">
        <div class="tr-ed-lab">Colour</div>
        <div class="tr-sws" role="radiogroup" aria-label="Colour">${swatches}</div>
        <textarea class="input tr-ed-note" rows="2" maxlength="300" placeholder="Note: focus, cues, how to warm up (optional)" aria-label="Routine note" data-input="tr:edNote">${esc(d.note)}</textarea>
      </div>
      <div class="tr-ed-opt">
        <span class="tr-ed-opt-ic">${ic('zzz')}</span>
        <div class="grow"><div class="tr-ed-opt-t">Rest-day routine</div><div class="tr-ed-opt-s">A light session for off days. ${S.settings.bonusCounts ? 'Counts toward your weekly target.' : 'Does not count toward your weekly target.'}</div></div>
        ${UI.switch('tr:edLight', d.light)}
      </div>
      <div class="section-hd tr-ed-sec"><h2>Exercises</h2><span class="muted small num" id="tr-ed-count">${esc(edCountText())}</span></div>
      <div id="tr-ed-list">${edListHtml()}</div>
      <button class="btn tinted lg block tr-ed-add" data-act="tr:edAdd">${ic('plus')}Add exercises</button>
      ${ed.isNew ? '' : `<button class="btn ghost block tr-ed-del" data-act="tr:edDelete">${ic('trash')}Delete routine</button>`}
    </div>`;
  }
  function edMount(){
    if(!ed) return;
    draftSaveSoon();   /* (re)store this editor's draft — e.g. after Undo of a discard */
    if(ed.restored) hideDraftToast();
    if(ed.isNew && !ed.draft.name && !ed.draft.ex.length){
      const inp = $('#tr-ed-name');
      if(inp) setTimeout(() => { try{ if(document.activeElement === document.body) inp.focus({preventScroll: true}); }catch(e){} }, 380);
    }
  }
  function edUnmount(){
    if(!ed) return;
    const c = Router.cur();
    if(c && c.params === ed.params) return;   /* same screen re-rendering */
    const e = ed; ed = null;
    draftSaveSoon.cancel();
    if(e.saved || e.cancelled) return;
    /* left by the system back gesture / button: discard, but offer Undo */
    const dirty = JSON.stringify(e.draft) !== e.orig;
    draftDrop(e.id);
    let removed = null;
    if(e.isNew){
      const t = Tpl.get(e.id);
      if(t){ removed = deepClone(t); Tpl.remove(e.id); }
    }
    if(dirty){
      edLast = e;
      UI.toast(e.isNew ? 'New routine discarded' : 'Changes discarded', {ms: 6000, action:{label:'Undo', fn: () => {
        if(removed && !Tpl.get(removed.id)){ S.templates.push(removed); Store.commit(); }
        if(Tpl.get(e.id)) Router.go('routine-edit', {id: e.id, isNew: e.isNew, restore: true});
      }}});
    }
  }
  function edRow(el){ if(!ed) return null; const i = +el.dataset.i; return ed.draft.ex[i] ? {i, row: ed.draft.ex[i]} : null; }
  function autoName(draft){
    const m = draft.ex.length ? tplMuscles({ex: draft.ex}, 2) : [];
    return m.length ? m.join(' + ') : 'New routine';
  }
  function edSave(){
    if(!ed) return;
    const d = ed.draft;
    if(!d.ex.length){
      UI.toast('Add at least one exercise', {type:'err'});
      const b = $('.tr-ed-add'); if(b){ b.scrollIntoView({block:'center', behavior:'smooth'}); b.classList.add('tr-flash'); setTimeout(() => b.classList.remove('tr-flash'), 900); }
      return;
    }
    const rows = d.ex.map(normRow).map((r, i, a) => {
      if(r.lo && r.hi && r.lo > r.hi){ const x = r.lo; r.lo = r.hi; r.hi = x; }
      if(r.lo && !r.hi) r.hi = r.lo;
      if(!r.lo && r.hi) r.lo = r.hi;
      if(i === a.length - 1) r.link = false;
      r.note = r.note.trim();
      if(isNum(r.w)) r.w = clamp(r.w, -500, 2000);   /* full precision: rounding kg made 135 lb come back as 134.99 */
      return r;
    });
    const name = String(d.name || '').trim().replace(/\s+/g, ' ') || autoName(d);
    let t = Tpl.get(ed.id);
    if(!t){ t = {id: ed.id, created: Date.now()}; S.templates.push(t); }
    Object.assign(t, {name, color: d.color, note: String(d.note || '').trim(), light: !!d.light, ex: rows});
    delete t.trNew;
    ed.saved = true;
    draftSaveSoon.cancel();
    draftDrop(ed.id);
    Store.commit();
    UI.toast(ed.isNew ? 'Routine created' : 'Routine saved', {type:'ok'});
    Router.back();
  }
  async function edCancel(){
    if(!ed) return;
    const e = ed;
    if(edDirty()){
      const ok = await UI.confirm({icon:'warn', danger:true, title:'Discard changes?', msg: e.isNew ? 'This routine won’t be saved.' : 'Your edits to this routine will be lost.', ok:'Discard', cancel:'Keep editing'});
      if(!ok || ed !== e) return;
    }
    e.cancelled = true;
    draftSaveSoon.cancel();
    draftDrop(e.id);
    if(e.isNew && Tpl.get(e.id)) Tpl.remove(e.id);
    Router.back();
  }
  async function edSwap(i){
    if(!ed || !ed.draft.ex[i]) return;
    const e = ed, row = e.draft.ex[i];
    const cur = Ex.get(row.exId);
    const sims = cur.missing ? [] : Ex.similar(row.exId).slice(0, 6);
    const opts = sims.map(x => {
      const l = Calc.last(x.id);
      return {value: x.id, label: x.name, sub: Ex.equipName(x.eq) + ' · ' + (l ? 'Last ' + relLower(l.date) : 'No history yet'), icon: x.t === 't' ? 'timer' : (EQ_ICON[x.eq] || 'dumbbell')};
    });
    opts.push({value:'__search', label:'Search all exercises…', icon:'search'});
    const v = await UI.choose({title:'Swap ' + cur.name, options: opts});
    if(v === undefined || ed !== e || e.draft.ex[i] !== row) return;
    let id = v;
    if(v === '__search'){
      const ids = await pickEx({multi:false, title:'Swap exercise', exclude:[row.exId]}, edHome());
      if(!ids || !ids.length || ed !== e || e.draft.ex[i] !== row) return;
      id = ids[0];
    }
    const t = Ex.type(id), reps = t === 'wr' || t === 'bw';
    e.draft.ex[i] = Object.assign({}, row, {exId: id, w: null, lo: reps ? row.lo : null, hi: reps ? row.hi : null});
    if(reps && t === 'wr' && row.lo == null && Ex.type(row.exId) !== 'wr'){ e.draft.ex[i].lo = 8; e.draft.ex[i].hi = 12; }
    edRenderList(i);
    UI.toast('Swapped to ' + Ex.name(id), {type:'ok'});
  }
  async function edAdd(){
    if(!ed) return;
    const e = ed;
    const ids = await pickEx({multi:true, title:'Add exercises', exclude: e.draft.ex.map(r => r.exId)}, edHome());
    if(ed !== e || !ids || !ids.length) return;
    const start = e.draft.ex.length;
    ids.forEach(id => {
      const t = Ex.type(id);
      e.draft.ex.push({exId: id, sets: 3, lo: t === 'wr' ? 8 : null, hi: t === 'wr' ? 12 : null, rest: null, note:'', link:false, w: null});
    });
    edRenderList(start);
  }

  /* ==================================================================
     PLAN
     ================================================================== */
  function renderPlan(){
    rendRev = Store.rev;
    const rot = Plan.mode() === 'rotation';
    const all = Tpl.all();
    let h = `<div class="tr-root tr-planpg">` + UI.hdr({title:'Plan', back:true});
    h += `<div class="list tr-pn">${UI.row({title: planTitle(), sub:'Plan name', right: ic('edit', 18, 'tr-chev'), act:'tr:planName'})}</div>`;
    h += `<div class="tr-mode">${UI.seg('tr:planMode', [{v:'week', l:'Fixed days'}, {v:'rotation', l:'Rotation'}], rot ? 'rotation' : 'week')}
      <p class="tr-mode-x">${rot ? 'Do your routines in order, whenever you train. After a break you carry on where you stopped.' : 'Each routine has its own day of the week.'}</p></div>`;
    if(!all.length){
      h += `<div class="card">${UI.empty({icon:'calendar', title:'No routines yet', text:'Add a program or make a routine, then plan it here.', cta:{label:'Programs', act:'nav:go', data:{to:'programs'}, icon:'layers', cls:'tinted'}})}</div>`;
    } else if(!rot){
      const today = D.dow(D.today());
      const done = new Set(Plan.week().filter(d => d.sessions.length).map(d => d.dow));
      h += `<div class="list tr-days">${weekOrder().map(dow => {
        const t = Plan.tplForDow(dow);
        return `<button class="lrow tr-day${t ? '' : ' rest'}" data-act="tr:planDay"${attrs({dow})}>
          <span class="tr-day-n"><b>${esc(D.dayName(dow, 'long'))}</b>${dow === today ? '<span class="tag accent">Today</span>' : ''}${done.has(dow) ? `<span class="tr-day-ok" title="Done this week">${ic('check')}</span>` : ''}</span>
          <span class="tr-day-r">${t ? `${dot(t)}<span class="ellipsis">${esc(t.name)}</span>` : `<span>Rest</span>`}</span>
          ${ic('chev-r', 18, 'lr-chev')}
        </button>`;
      }).join('')}</div>`;
      const c = planCounts();
      h += `<p class="tr-foot">${esc(c.main || c.light ? plural(c.main, 'training day') + (c.light ? ' · ' + plural(c.light, 'rest-day routine') : '') : 'Tap a day to give it a routine.')}</p>`;
    } else {
      const ord = S.plan.order.map((id, idx) => ({t: Tpl.get(id), idx})).filter(x => x.t);
      const up = Plan.upNext();
      const firstIdx = {};
      ord.forEach((x, k) => { if(firstIdx[x.t.id] == null) firstIdx[x.t.id] = k; });
      h += ord.length ? `<div class="list tr-rotl">${ord.map((x, k) => `
        <div class="lrow tr-rotr${up.tpl && up.tpl.id === x.t.id && k === firstIdx[x.t.id] ? ' next' : ''}">
          <span class="tr-num num">${k + 1}</span>
          <span class="lr-main"><span class="tr-rr-t">${dot(x.t)}<span class="lr-title">${esc(x.t.name)}</span></span><span class="lr-sub">${esc(up.tpl && up.tpl.id === x.t.id && k === firstIdx[x.t.id] ? 'Next' : x.t.ex.length ? '~' + Tpl.estMin(x.t) + ' min' : 'No exercises yet')}</span></span>
          <span class="tr-rotr-acts">
            <button class="icon-btn sm" data-act="tr:rotMove"${attrs({i:x.idx, d:-1})} aria-label="Move up"${k === 0 ? ' disabled' : ''}>${ic('arrow-up')}</button>
            <button class="icon-btn sm" data-act="tr:rotMove"${attrs({i:x.idx, d:1})} aria-label="Move down"${k === ord.length - 1 ? ' disabled' : ''}>${ic('arrow-down')}</button>
            <button class="icon-btn sm" data-act="tr:rotRemove"${attrs({i:x.idx})} aria-label="Remove from rotation">${ic('x')}</button>
          </span>
        </div>`).join('')}</div>`
        : `<div class="tr-hint">${ic('info')}<span>Your rotation is empty. Add routines in the order you do them.</span></div>`;
      h += `<button class="btn tinted block mt-3" data-act="tr:rotAdd">${ic('plus')}Add routine</button>`;
    }
    /* weekly target */
    const wt = clamp(S.profile.weeklyTarget || 3, 1, 7);
    const c = planCounts();
    const hint = !rot && c.main && c.main !== wt ? 'Your plan has ' + plural(c.main, 'training day') + ' a week.' : 'How many workouts you aim for in a week.';
    h += `<div class="section"><div class="section-hd"><h2>Weekly target</h2></div>
      <div class="card tr-goal">
        <div class="tr-goal-row">
          <button class="tr-goal-b" data-act="tr:target" data-d="-1" aria-label="Fewer workouts"${wt <= 1 ? ' disabled' : ''}>${ic('minus')}</button>
          <div class="tr-goal-v"><b class="num">${wt}</b><span>${wt === 1 ? 'workout' : 'workouts'} a week</span></div>
          <button class="tr-goal-b" data-act="tr:target" data-d="1" aria-label="More workouts"${wt >= 7 ? ' disabled' : ''}>${ic('plus')}</button>
        </div>
        <p class="tr-goal-hint">${esc(hint)}</p>
      </div></div>`;
    h += `</div>`;
    return h;
  }
  async function planDay(dow){
    const cur = S.plan.week[String(dow)];
    const opts = Tpl.all().map(t => ({value: t.id, label: short(t.name, 60), sub: (t.place === 'home' ? 'Home · ' : '') + (t.light ? 'Rest-day routine' : (t.ex.length ? Tpl.summary(t) : 'No exercises yet')), icon: t.light ? 'zzz' : 'dumbbell'}));
    opts.push({value:'', label:'Rest', sub:'Nothing planned', icon:'moon'});
    const v = await UI.choose({title: D.dayName(dow, 'long'), options: opts, value: cur && Tpl.get(cur) ? cur : '', footnote: 'Applies to every ' + D.dayName(dow, 'long') + '.'});
    if(v === undefined) return;
    if(v) S.plan.week[String(dow)] = v; else delete S.plan.week[String(dow)];
    Store.commit(); Router.refresh();
  }

  /* ==================================================================
     PROGRAMS
     ================================================================== */
  function legacyId(name){ const k = Legacy.rename(name).toLowerCase(); return Legacy.ALIAS[k] || Ex.findByName(Legacy.rename(name)) || null; }
  /* program days in one shape: [{name, color, note, light, dow, ex:[{exId, sets, lo, hi, rest, note}]}] */
  function progDays(p){
    if(p.id === 'classic4' && (!p.days || !p.days.length)){
      const out = [];
      Object.keys(Legacy.DAYS).forEach(k => {
        const d = Legacy.DAYS[k];
        out.push({name: d.name, color: d.color, note:'', light:false, dow: d.dow, ex: d.ex.map(([base, tgt]) => {
          const tg = Legacy.parseTarget(tgt);
          return {exId: legacyId(base), sets: tg.sets, lo: tg.lo, hi: tg.hi, rest: null, note:''};
        }).filter(r => r.exId && Ex.exists(r.exId))});
      });
      Object.keys(Legacy.BONUS).forEach(dow => {
        const b = Legacy.BONUS[dow];
        out.push({name: b.name, color:'teal', note:'', light:true, dow: +dow, ex: b.ex.map(([n, sets]) => ({exId: legacyId(n), sets, lo:null, hi:null, rest:60, note:''})).filter(r => r.exId && Ex.exists(r.exId))});
      });
      return out;
    }
    return (p.days || []).map((d, i) => ({name: d.name, color: d.color || Object.keys(TPL_COLORS)[i % 8], note: d.note || '', light: !!d.light,
      dow: p.mode === 'week' && Array.isArray(p.schedule) ? p.schedule[i] : null,
      ex: (d.ex || []).map(r => ({exId: r[0], sets: r[1] || 3, lo: r[2] == null ? null : r[2], hi: r[3] == null ? (r[2] == null ? null : r[2]) : r[3], rest: r[4] == null ? null : r[4], note: r[5] || ''})).filter(r => Ex.exists(r.exId))}));
  }
  function progScore(p){
    const pr = S.profile || {};
    const lv = ['beginner', 'intermediate', 'advanced'];
    let s = 0;
    const dl = Math.abs(lv.indexOf(p.level) - lv.indexOf(pr.level || 'intermediate'));
    s += dl === 0 ? 3 : dl === 1 ? 1 : 0;
    const w = pr.where || 'gym';
    const atHome = w === 'home' || w === 'bodyweight';
    if(w === 'bodyweight') s += p.where === 'bodyweight' ? 6 : p.where === 'home' ? -2 : -8;
    else if(w === 'home') s += p.where === 'home' ? 6 : p.where === 'bodyweight' ? 3 : -6;
    else if(p.where === 'home' || p.where === 'bodyweight') s += 0;
    else if(p.where === w) s += 3;
    else if(p.where === 'basic' && w === 'gym') s += 2;
    else if(p.where === 'gym' && w === 'basic') s -= 2;
    const g = pr.goal || 'muscle';
    if(p.goal === g) s += 2; else if(g === 'fatloss' && p.goal === 'general') s += 1;
    s += Math.max(0, 2 - Math.abs((p.perWeek || 3) - (pr.weeklyTarget || 3)));
    if(p.id === 'classic4') s -= 1.5;
    return s;
  }
  function recommendedId(){
    let best = null, bs = -Infinity;
    programs().forEach(p => { const s = progScore(p); if(s > bs){ bs = s; best = p.id; } });
    return best;
  }
  const isAdded = (p) => S.templates.some(t => t.prog === p.id);
  /* "Intermediate · 4 a week · Full gym" */
  function progMeta(p, goal){
    const bits = [];
    if(LEVEL[p.level]) bits.push(LEVEL[p.level]);
    if(p.perWeek) bits.push(p.perWeek + ' a week');
    if(WHERE[p.where]) bits.push(WHERE[p.where]);
    if(goal && GOAL[p.goal]) bits.push(GOAL[p.goal]);
    return bits.join(' · ');
  }
  function progTags(p, rec){
    return (rec ? UI.tag('Suggested for you', 'accent') : '') + (isAdded(p) ? UI.tag('Added', '', 'check') : '');
  }
  const dayDot = (d) => `<i class="tr-dot" style="--tr-c:${esc(TPL_COLORS[d.color] || TPL_COLORS.slate)}"></i>`;
  function renderPrograms(){
    rendRev = Store.rev;
    const rec = recommendedId();
    const list = programs().slice().sort((a, b) => (a.id === rec ? -1 : b.id === rec ? 1 : 0));
    let h = `<div class="tr-root tr-progs">` + UI.hdr({title:'Programs', back:true});
    h += `<p class="tr-intro">Ready-made routines with sets, rep ranges and rest times. You can change everything after adding one.</p>`;
    if(!list.length) h += UI.empty({icon:'layers', title:'No programs here', text:'Make your own routine instead.', cta:{label:'New routine', act:'tr:new', icon:'plus'}});
    else h += `<div class="list tr-pgl">${list.map(p => {
      const tags = progTags(p, p.id === rec);
      return `<button class="lrow tr-pg" data-act="nav:go" data-to="program"${attrs({id:p.id})}>
        <span class="lr-main">
          <span class="tr-pg-name">${esc(p.name)}</span>
          <span class="tr-pg-short">${esc(p.short || '')}</span>
          <span class="tr-pg-meta">${esc(progMeta(p))}</span>
          ${tags ? `<span class="tr-pg-tags">${tags}</span>` : ''}
        </span>
        ${ic('chev-r', 18, 'lr-chev')}
      </button>`;
    }).join('')}</div>`;
    h += `<div class="list tr-pg-own">${UI.row({icon:'plus', title:'Make your own routine', sub:'Add exercises one by one', chev:true, act:'tr:new'})}</div>`;
    h += `</div>`;
    return h;
  }
  function renderProgram(p){
    rendRev = Store.rev;
    const pg = programs().find(x => x.id === p.id);
    if(!pg) return notFound('Program not found');
    const days = progDays(pg);
    const main = days.filter(d => !d.light), light = days.filter(d => d.light);
    const rec = recommendedId() === pg.id;
    const added = isAdded(pg);
    let how;
    if((pg.mode || 'week') === 'week'){
      const dows = main.map(d => d.dow).filter(isNum);
      const order = weekOrder().filter(d => dows.includes(d));
      how = `<div class="tr-how-wk">${weekOrder().map(dow => { const d = days.find(x => x.dow === dow); return `<span class="tr-hd${d ? (d.light ? ' light' : ' has') : ''}"><b>${esc(D.dayName(dow, 'narrow'))}</b>${d ? dayDot(d) : '<i class="tr-dot none"></i>'}</span>`; }).join('')}</div>
        <p>Fixed days: <b>${esc(order.map(d => D.dayName(d, 'short')).join(', ') || '–')}</b>. ${light.length ? 'Optional light routines for ' + plural(light.length, 'rest day') + '.' : 'Rest on the other days.'}</p>`;
    } else {
      how = `<div class="tr-rot">${main.map((d, i) => `${i ? `<span class="tr-rot-arrow">${ic('chev-r')}</span>` : ''}<span class="tr-rot-p">${dayDot(d)}<span class="ellipsis">${esc(d.name)}</span></span>`).join('')}<span class="tr-rot-arrow">${ic('repeat')}</span></div>
        <p>Do the workouts in order (${esc(main.map(d => d.name).join(', '))}), then start again, whenever you train. About <b>${pg.perWeek || 3} a week</b>.</p>`;
    }
    const addedNote = !added ? '' : pg.id === 'classic4'
      ? 'These routines are already in your list. Adding again only sets up the plan.'
      : 'You added this program before. Adding it again makes a fresh copy of its routines.';
    const addLabel = added && pg.id === 'classic4' ? 'Use as my plan' : 'Add program';
    const tags = rec ? UI.tag('Suggested for you', 'accent') : '';
    let h = `<div class="tr-root tr-prog tr-detail">` + UI.hdr({title: pg.name, back: true});
    h += `<section class="tr-hero">
      <div class="tr-eyebrow"><span>Program</span>${tags}</div>
      <h1 class="tr-hero-name">${esc(pg.name)}</h1>
      <p class="tr-hero-m">${esc(progMeta(pg, true))}</p>
      <p class="tr-hero-note">${esc(pg.desc || '')}</p>
      ${added ? `<div class="tr-added">${ic('check')}<span>${esc(addedNote)}</span></div>` : ''}
      <button class="btn primary lg block" data-act="tr:addProg"${attrs({id:pg.id})}>${ic('plus')}${addLabel}</button>
    </section>`;
    h += `<div class="section"><div class="section-hd"><h2>How it works</h2></div><div class="card tr-how">${how}</div></div>`;
    const dayCard = (d) => `<div class="tr-pday">
      <div class="tr-pday-hd">
        ${dayDot(d)}
        <div class="grow"><div class="tr-pday-name">${esc(d.name)}</div><div class="tr-pday-sub">${esc((isNum(d.dow) && (pg.mode || 'week') === 'week' ? D.dayName(d.dow, 'long') + ' · ' : '') + plural(d.ex.length, 'exercise') + ' · ~' + Tpl.estMin({ex: d.ex}) + ' min')}</div></div>
      </div>
      ${d.note ? `<p class="tr-pday-note">${esc(d.note)}</p>` : ''}
      <div class="tr-pday-list">${d.ex.map(r => `<div class="tr-pday-ex"><span class="tr-pday-exn">${esc(Ex.name(r.exId))}${r.note ? `<small>${esc(r.note)}</small>` : ''}</span><span class="num">${esc(target(r))}</span></div>`).join('')}</div>
    </div>`;
    h += `<div class="section"><div class="section-hd"><h2>${main.length === 1 ? 'The workout' : plural(main.length, 'workout')}</h2></div>${main.map(dayCard).join('')}</div>`;
    if(light.length) h += `<div class="section"><div class="section-hd"><h2>Rest-day routines</h2></div>${light.map(dayCard).join('')}</div>`;
    h += `<button class="btn tinted lg block mt-6" data-act="tr:addProg"${attrs({id:pg.id})}>${ic('plus')}${addLabel}</button>`;
    h += `</div>`;
    return h;
  }
  async function addProgram(id){
    const pg = programs().find(x => x.id === id); if(!pg) return;
    const had = hasPlan();
    const classicHad = pg.id === 'classic4' && isAdded(pg);
    const v = await UI.choose({title:'Add ' + pg.name, options: [
      {value:'plan', label:'Make it my plan', sub: had ? 'Adds the routines and replaces your current schedule' : 'Adds the routines and sets up your schedule', icon:'calendar-check'},
      {value:'routines', label: classicHad ? 'Keep my current plan' : 'Just add the routines', sub: classicHad ? 'Your Classic 4-Day routines are already in your list' : 'Your current plan stays as it is', icon:'list'},
    ]});
    if(v === undefined) return;
    if(classicHad && v === 'routines'){ UI.toast('Already in your routines'); return; }
    const ids = Tpl.addProgram(pg.id, v === 'plan');
    if(!ids || !ids.length){ UI.toast('Could not add this program', {type:'err'}); return; }
    UI.toast(v === 'plan' ? pg.name + ' is now your plan' : plural(ids.length, 'routine') + ' added', {type:'ok'});
    Router.tab('train');
  }

  /* ==================================================================
     EXERCISE LIBRARY
     ================================================================== */
  const lib = {q:'', m:'', eq:'', home:false};
  const fitsHome = (e) => { try{ return Kit.canDo(e.id, 'home'); }catch(err){ return false; } };
  const homeChip = (act, on) => `<button class="chip tr-homechip${on ? ' on' : ''}" data-act="${act}" aria-pressed="${on ? 'true' : 'false'}">${ic('home')}Works at home</button>`;
  function libGroups(){
    const q = lib.q.trim();
    if(lib.home){
      const res = Ex.search(q, {m: lib.m || undefined, eq: lib.eq || undefined}).filter(fitsHome);
      return res.length ? [{hd: plural(res.length, q ? 'result' : 'exercise') + ' at home', items: res}] : [];
    }
    if(!q && !lib.m && !lib.eq){
      const used = Calc.useCounts();
      const all = Ex.all();
      const mine = all.filter(e => used[e.id]).sort((a, b) => (used[b.id] - used[a.id]) || a.name.localeCompare(b.name));
      const az = all.slice().sort((a, b) => a.name.localeCompare(b.name));
      return [{hd:'Your exercises', items: mine}, {hd:'All exercises', items: az}].filter(g => g.items.length);
    }
    const res = Ex.search(q, {m: lib.m || undefined, eq: lib.eq || undefined});
    return res.length ? [{hd: plural(res.length, 'result'), items: res}] : [];
  }
  function libRow(e){
    const rec = recordHtml(e);
    return `<div class="lrow tr-xrow" data-act="tr:libOpen"${attrs({id:e.id})} role="button" tabindex="0">
      ${exTile(e)}
      <span class="lr-main"><span class="lr-title">${esc(e.name)}</span><span class="lr-sub">${esc(Ex.muscleName(e.m) + ' · ' + Ex.equipName(e.eq))}${e.custom ? ' · <span class="tr-custom">Custom</span>' : ''}</span></span>
      ${rec ? `<span class="tr-rec num">${rec}</span>` : ''}
      ${e.custom ? `<button class="icon-btn sm tr-xedit" data-act="tr:libEdit"${attrs({id:e.id})} aria-label="${esc('Edit ' + e.name)}">${ic('edit')}</button>` : ic('chev-r', 18, 'lr-chev')}
    </div>`;
  }
  function libRenderResults(initial){
    const box = $('#tr-lib-res'); if(!box) return;
    const groups = libGroups();
    const q = lib.q.trim();
    if(!groups.length){
      box._trTok = null;
      const elsewhere = q && (lib.m || lib.eq || lib.home) ? Ex.search(q).length : 0;
      /* matches exist outside the filters → showing them is the main action; creating a near-duplicate is secondary */
      const cta = elsewhere ? {label:'Show ' + plural(elsewhere, 'match', 'matches'), act:'tr:libClearF', icon:'search'}
        : q ? {label:'Create “' + short(q, 24) + '”', act:'tr:libNewQ', icon:'plus'} : {label:'Clear filters', act:'tr:libClear', cls:'tinted'};
      box.innerHTML = `<div class="tr-noresults">${UI.empty({icon:'search', title: q ? 'No match for “' + short(q, 30) + '”' : 'Nothing here yet',
        text: elsewhere ? plural(elsewhere, 'match', 'matches') + ' without your filters.' : q ? 'Check the spelling, or add it as your own exercise.' : lib.home ? 'Nothing for this filter fits your home kit.' : 'Try another muscle or equipment.', cta})}${elsewhere ? `<button class="link-btn tr-noresults-alt" data-act="tr:libNewQ">${ic('plus', 16)}Create “${esc(short(q, 24))}” instead</button>` : ''}</div>`;
      return;
    }
    /* shells first, rows streamed in */
    box.innerHTML = (lib.home ? kitLine() : '') + groups.map((g, gi) => `<div class="list-hd tr-lhd">${esc(g.hd)}</div><div class="list tr-xlist" data-g="${gi}"></div>`).join('')
      + `<div class="tr-lib-foot">${hiddenRow()}<div class="list">${UI.row({icon:'plus', title:'Add your own exercise', sub:'For anything the library does not have', chev:true, act:'tr:libNewQ'})}</div></div>`;
    const lists = $$('.tr-xlist', box);
    let want = FIRST_CHUNK;
    if(initial){ const c = Router.cur(); if(c && c.scroll) want = Math.max(want, Math.ceil(c.scroll / 60) + 30); }
    groups.forEach((g, gi) => {
      const pieces = g.items.map(libRow);
      chunked(lists[gi], pieces, want);
      want = Math.max(10, want - g.items.length);
    });
  }
  /* what "home" means here: the kit from Me */
  function kitLine(){
    return `<div class="tr-kit">${ic('home')}<span class="grow">${esc(Kit.label())}</span>${Router.defs.profile ? `<button class="link-btn" data-act="tr:kit">Edit kit</button>` : ''}</div>`;
  }
  function hiddenRow(){
    if(lib.q || lib.m || lib.eq || lib.home) return '';
    const hidden = Object.values(S.customEx || {}).filter(e => e && e.archived);
    if(!hidden.length) return '';
    return `<button class="tr-hidden" data-act="tr:libHidden">${ic('eye')}<span class="grow">${esc(plural(hidden.length, 'hidden exercise'))}</span>${ic('chev-r', 18, 'tr-chev')}</button>`;
  }
  function libTools(){
    const n = Ex.all().length;
    return `<div class="tr-lib-tools">
      <div class="search tr-search">${ic('search')}<input class="input" id="tr-lib-q" type="search" placeholder="${esc('Search ' + n + ' exercises')}" aria-label="Search exercises" value="${esc(lib.q)}" data-input="tr:libQ" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
        <button class="tr-clear${lib.q ? '' : ' hidden'}" data-act="tr:libClearQ" aria-label="Clear search">${ic('x')}</button></div>
      <div class="chips tr-lib-chips">
        <button class="chip tr-eqchip${lib.eq ? ' on' : ''}" data-act="tr:libEq">${ic('filter')}${esc(lib.eq ? Ex.equipName(lib.eq) : 'Equipment')}${ic('chev-d')}</button>
        ${homeChip('tr:libHome', lib.home)}
        <span class="tr-chip-sep"></span>
        ${muscleChips('tr:libM', lib.m)}
      </div>
    </div>`;
  }
  function renderLibrary(){
    rendRev = Store.rev;
    return `<div class="tr-root tr-lib">` + UI.hdr({title:'Exercises', back:true, actions:`<button class="icon-btn accent" data-act="tr:libNew" aria-label="New custom exercise">${ic('plus')}</button>`})
      + libTools() + `<div id="tr-lib-res"></div></div>`;
  }
  function libSyncTools(){
    const chips = $('.tr-lib-chips'); if(!chips) return;
    $$('[data-act="tr:libM"]', chips).forEach(b => b.classList.toggle('on', (b.dataset.v || '') === (lib.m || '')));
    const eq = $('.tr-eqchip', chips);
    if(eq){ eq.classList.toggle('on', !!lib.eq); eq.innerHTML = ic('filter') + esc(lib.eq ? Ex.equipName(lib.eq) : 'Equipment') + ic('chev-d'); }
    const hc = $('.tr-homechip', chips);
    if(hc){ hc.classList.toggle('on', lib.home); hc.setAttribute('aria-pressed', lib.home ? 'true' : 'false'); }
    const cl = $('.tr-lib .tr-clear'); if(cl) cl.classList.toggle('hidden', !lib.q);
  }
  const libSearchSoon = debounce(() => { libRenderResults(); }, 110);
  /* new custom exercise. withQuery: prefill the name from the search box (unless it's already an exercise's exact name) */
  async function libCreate(withQuery){
    const q = lib.q.trim();
    const name = withQuery && q && !Ex.findByName(q) ? q : '';
    const id = await ExUI.editCustom(null, {name, m: lib.m || undefined, eq: lib.eq || undefined});
    if(!id || Router.cur().name !== 'library') return;
    /* show the new exercise: search for it, filters off */
    lib.q = Ex.name(id); lib.m = ''; lib.eq = ''; lib.home = false;
    const i = $('#tr-lib-q'); if(i) i.value = lib.q;
    libSyncTools(); libRenderResults();
  }

  /* ==================================================================
     ExUI.pick — exercise picker sheet
     ================================================================== */
  const pickStates = new WeakMap();
  const pst = (el) => { const sh = el.closest('.sheet'); return sh ? pickStates.get(sh) : null; };
  function recentIds(n){
    const out = [], seen = new Set(), ss = Calc.sessions();
    for(let i = ss.length - 1, k = 0; i >= 0 && k < 14; i--, k++){
      for(const e of ss[i].ex){
        if(seen.has(e.exId)) continue;
        seen.add(e.exId);
        const d = Ex.get(e.exId);
        if(!d.missing && !d.archived) out.push(e.exId);
      }
    }
    const used = Calc.useCounts();
    return out.sort((a, b) => (used[b] || 0) - (used[a] || 0)).slice(0, n);
  }
  function pkRow(st, e){
    const ex = st.exclude.has(e.id);
    const si = st.sel.indexOf(e.id);
    const on = si >= 0;
    const right = ex ? `<span class="tag">${st.multi ? 'Added' : 'Current'}</span>`
      : st.multi ? `<span class="tr-check">${on ? `<b class="num">${si + 1}</b>` : ''}</span>` : ic('chev-r', 18, 'lr-chev');
    return `<button class="lrow tr-xrow tr-pk-row${on ? ' on' : ''}${ex ? ' off' : ''}" data-act="tr:pkTap"${attrs({id:e.id})}${ex ? ' disabled' : ''}>
      ${exTile(e)}
      <span class="lr-main"><span class="lr-title">${esc(e.name)}</span><span class="lr-sub">${esc(Ex.muscleName(e.m) + ' · ' + Ex.equipName(e.eq))}${e.custom ? ' · <span class="tr-custom">Custom</span>' : ''}</span></span>
      ${right}
    </button>`;
  }
  function pkGroups(st){
    const q = st.q.trim();
    if(st.home){
      const res = Ex.search(q, {m: st.m || undefined}).filter(fitsHome);
      return res.length ? [{hd: plural(res.length, q ? 'result' : 'exercise') + ' at home', items: res}] : [];
    }
    if(!q && !st.m){
      const rec = recentIds(8).map(id => Ex.get(id));
      const az = Ex.all().slice().sort((a, b) => a.name.localeCompare(b.name));
      return [{hd:'Recent', items: rec}, {hd:'All exercises', items: az}].filter(g => g.items.length);
    }
    const res = Ex.search(q, {m: st.m || undefined});
    return res.length ? [{hd: q ? plural(res.length, 'result') : Ex.muscleName(st.m), items: res}] : [];
  }
  function pkRender(st){
    const box = $('.tr-pk-res', st.sheet.el); if(!box) return;
    const groups = pkGroups(st);
    const q = st.q.trim();
    if(!groups.length){
      box._trTok = null;
      const elsewhere = q && (st.m || st.home) ? Ex.search(q).length : 0;
      const cta = elsewhere ? {label:'Show ' + plural(elsewhere, 'match', 'matches'), act:'tr:pkClearF', icon:'search'}
        : q ? {label:'Create “' + short(q, 24) + '”', act:'tr:pkNew', icon:'plus'} : null;
      box.innerHTML = `<div class="tr-noresults">${UI.empty({icon:'search', title: q ? 'No match for “' + short(q, 30) + '”' : 'No exercises',
        text: elsewhere ? plural(elsewhere, 'match', 'matches') + ' without your filters.' : q ? 'You can add it as your own exercise.' : st.home ? 'Nothing for this muscle fits your home kit.' : 'Try another muscle.', cta})}${elsewhere ? `<button class="link-btn tr-noresults-alt" data-act="tr:pkNew">${ic('plus', 16)}Create “${esc(short(q, 24))}” instead</button>` : ''}</div>`;
      return;
    }
    box.innerHTML = groups.map((g, gi) => `<div class="list-hd tr-lhd">${esc(g.hd)}</div><div class="list tr-xlist" data-g="${gi}"></div>`).join('')
      + `<div class="list tr-pk-create">${UI.row({icon:'plus', title: q && !Ex.findByName(q) ? 'Add “' + short(q, 30) + '”' : 'Add your own exercise', sub:'For anything the library does not have', chev:true, act:'tr:pkNew'})}</div>`;
    const lists = $$('.tr-xlist', box);
    let want = FIRST_CHUNK;
    groups.forEach((g, gi) => { chunked(lists[gi], g.items.map(e => pkRow(st, e)), want); want = Math.max(10, want - g.items.length); });
  }
  function pkFooter(st){
    const n = st.sel.length;
    return `<button class="btn primary lg tr-pk-add" data-act="tr:pkDone"${n ? '' : ' disabled'}>${n ? esc('Add ' + plural(n, 'exercise')) : 'Select exercises'}</button>`;
  }
  function pkSync(st){
    $$('.tr-pk-row', st.sheet.el).forEach(r => {
      const id = r.dataset.id;
      const si = st.sel.indexOf(id);
      r.classList.toggle('on', si >= 0);
      const c = $('.tr-check', r);
      if(c) c.innerHTML = si >= 0 ? `<b class="num">${si + 1}</b>` : '';
    });
    st.sheet.setFooter(pkFooter(st));
  }
  /* home: start with the "Works at home" filter on (our own editor asks for it when the routine is a home routine) */
  function pickEx(o, home){
    o = o || {};
    return new Promise((resolve) => {
      const st = {q:'', m: isMuscle(o.m) ? o.m : '', home: !!home, multi: !!o.multi, sel: [], exclude: new Set((o.exclude || []).filter(Boolean)), result: null, sheet: null};
      const body = `<div class="tr-pk-top">
          <div class="search tr-search">${ic('search')}<input class="input tr-pk-q" type="search" placeholder="Search exercises" aria-label="Search exercises" data-input="tr:pkQ" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">
            <button class="tr-clear hidden" data-act="tr:pkClearQ" aria-label="Clear search">${ic('x')}</button></div>
          <div class="chips tr-pk-chips">${homeChip('tr:pkHome', st.home)}<span class="tr-chip-sep"></span>${muscleChips('tr:pkM', st.m)}</div>
        </div>
        <div class="tr-pk-res"></div>`;
      const sheet = UI.sheet({title: o.title || (st.multi ? 'Add exercises' : 'Choose exercise'), full: true, cls: 'tr-pick', body,
        footer: st.multi ? pkFooter(st) : '',
        onOpen(el){ pickStates.set(el, st); },
        onClose(){ resolve(st.result || []); }});
      st.sheet = sheet;
      pkRender(st);
    });
  }
  const pick = (o) => pickEx(o, false);
  const pkSearchSoon = debounce((st) => { if(st && !st.sheet.closed) pkRender(st); }, 110);

  /* ==================================================================
     ExUI.editCustom — create / edit a custom exercise
     ================================================================== */
  const cxStates = new WeakMap();
  const cst = (el) => { const sh = el.closest('.sheet'); return sh ? cxStates.get(sh) : null; };
  /* light-touch guesses from the name while the user hasn't chosen themselves */
  function guess(name){
    const n = ' ' + String(name || '').toLowerCase() + ' ';
    const has = (re) => re.test(n);
    let m = null, eq = null, t = null;
    if(has(/bench|chest|fly|flye|pec|push-?up|dip/)) m = 'chest';
    if(has(/row|pull-?down|pull-?up|chin|lat\b|lats/)) m = 'back';
    if(has(/shrug|trap/)) m = 'traps';
    if(has(/overhead press|shoulder|lateral|delt|military|arnold|upright|raise/)) m = 'shoulders';
    if(has(/curl/) && !has(/leg curl|ham/)) m = 'biceps';
    if(has(/tricep|pushdown|push-down|skull|extension/) && !has(/leg ext|back ext|hip ext/)) m = 'triceps';
    if(has(/squat|leg press|lunge|leg ext|quad|step-?up/)) m = 'quads';
    if(has(/deadlift|rdl|romanian|ham|leg curl|good morning|nordic/)) m = 'hamstrings';
    if(has(/glute|hip thrust|bridge|kickback|abduct/)) m = 'glutes';
    if(has(/calf|calves/)) m = 'calves';
    if(has(/crunch|plank|\bab\b|abs|core|sit-?up|leg raise|russian|hollow/)) m = 'abs';
    if(has(/back ext|hyperext/)) m = 'lowerback';
    if(has(/wrist|forearm|grip|farmer/)) m = 'forearms';
    if(has(/\brun|jog|bike|cycl|row(ing)? machine|erg|elliptical|stair|swim|walk|treadmill|sprint|cardio/)){ m = 'cardio'; t = 'cd'; eq = 'cardio'; }
    if(has(/\bdb\b|dumbbell/)) eq = 'dumbbell';
    else if(has(/\bbb\b|barbell/)) eq = 'barbell';
    else if(has(/smith/)) eq = 'smith';
    else if(has(/cable|rope/)) eq = 'cable';
    else if(has(/machine|hammer strength|pec deck|leg press/)) eq = 'machine';
    else if(has(/kettlebell|\bkb\b/)) eq = 'kettlebell';
    else if(has(/band/)) eq = 'band';
    else if(has(/ez/)) eq = 'ezbar';
    else if(has(/push-?up|pull-?up|chin-?up|\bdip|plank|sit-?up|bodyweight|burpee|hollow/)) eq = 'bodyweight';
    if(!t){
      if(has(/plank|hold|hang|wall sit|l-sit/)) t = 't';
      else if(eq === 'bodyweight') t = 'bw';
    }
    if(!isMuscle(m)) m = null;
    if(!isEquip(eq)) eq = null;
    return {m, eq, t};
  }
  function cxSecondaryChips(st){
    return muscleKeys().filter(k => k !== st.f.m && k !== 'other' && k !== 'cardio' && k !== 'fullbody')
      .map(k => `<button class="chip${st.f.m2.includes(k) ? ' on' : ''}" data-act="tr:cxM2"${attrs({v:k})}>${esc(Ex.muscleName(k))}</button>`).join('');
  }
  function cxTypeGrid(st){
    const locked = st.used && st.used.sessions > 0;
    return TYPES.map(tp => `<button class="tr-type${st.f.t === tp.v ? ' on' : ''}" data-act="tr:cxType"${attrs({v:tp.v})}${locked && st.f.t !== tp.v ? ' disabled' : ''}>
      <span class="tr-type-ic">${ic(tp.icon)}</span><span class="tr-type-l">${esc(tp.l)}</span><span class="tr-type-s">${esc(tp.s)}</span></button>`).join('');
  }
  function cxBody(st){
    const f = st.f;
    const locked = st.used && st.used.sessions > 0;
    return `<div class="tr-cx-form">
      <div class="field"><label for="tr-cx-name">Name</label>
        <input class="input" id="tr-cx-name" type="text" maxlength="60" placeholder="e.g. Cable Y-Raise" value="${esc(f.name)}" data-input="tr:cxName" autocomplete="off" enterkeyhint="done">
        <div class="tr-cx-err hidden" id="tr-cx-err"></div></div>
      <div class="tr-cx-2">
        <div class="field"><label for="tr-cx-m">Main muscle</label>
          <select class="input" id="tr-cx-m" data-change="tr:cxM">${muscleKeys().map(k => `<option value="${esc(k)}"${f.m === k ? ' selected' : ''}>${esc(Ex.muscleName(k))}</option>`).join('')}</select></div>
        <div class="field"><label for="tr-cx-eq">Equipment</label>
          <select class="input" id="tr-cx-eq" data-change="tr:cxEq">${equipKeys().map(k => `<option value="${esc(k)}"${f.eq === k ? ' selected' : ''}>${esc(Ex.equipName(k))}</option>`).join('')}</select></div>
      </div>
      <div class="field"><label>How you log it</label>
        <div class="tr-types">${cxTypeGrid(st)}</div>
        ${locked ? '<div class="hint">The type can’t change once you’ve logged this exercise.</div>' : ''}</div>
      <div class="field"><label>Also works <span class="tr-opt">optional</span></label>
        <div class="chips wrap-chips tr-cx-m2">${cxSecondaryChips(st)}</div></div>
      <div class="field"><label for="tr-cx-cue">Form cue or note <span class="tr-opt">optional</span></label>
        <textarea class="input" id="tr-cx-cue" rows="3" maxlength="400" placeholder="e.g. Seat on notch 4. Pause at the top." data-input="tr:cxCue">${esc(f.cue)}</textarea></div>
      ${st.id ? `<button class="btn ghost block tr-cx-del" data-act="tr:cxDelete">${ic(st.used && st.used.any ? 'eye' : 'trash')}${st.used && st.used.any ? 'Hide from library' : 'Delete exercise'}</button>` : ''}
    </div>`;
  }
  function editCustom(id, preset){
    return new Promise((resolve) => {
      const cur = id ? (S.customEx || {})[id] : null;
      if(id && !cur){ UI.toast('Built-in exercises can’t be edited'); resolve(null); return; }
      preset = preset || {};
      const pName = preset.name ? String(preset.name).trim().slice(0, 60) : '';
      const g = guess(pName);
      const st = {id: id || null, result: null, sheet: null, touched: {m: !!(cur || preset.m), eq: !!(cur || preset.eq), t: !!(cur || preset.t)},
        used: id ? usage(id) : null,
        f: cur ? {name: cur.name || '', m: cur.m || 'other', m2: (cur.m2 || []).slice(), eq: cur.eq || 'other', t: cur.t || 'wr', cue: cur.cue || ''}
               : {name: pName, m: isMuscle(preset.m) ? preset.m : (g.m || 'chest'), m2: [], eq: isEquip(preset.eq) ? preset.eq : (g.eq || 'barbell'), t: preset.t || g.t || 'wr', cue: ''}};
      if(cur && !isMuscle(st.f.m)) st.f.m = 'other';
      if(cur && !isEquip(st.f.eq)) st.f.eq = 'other';
      const sheet = UI.sheet({title: id ? 'Edit exercise' : 'New exercise', cls:'tr-cx', body: cxBody(st),
        footer: `<button class="btn ghost" data-act="ui:close">Cancel</button><button class="btn primary" data-act="tr:cxSave">${id ? 'Save' : 'Create'}</button>`,
        onOpen(el){ cxStates.set(el, st); },
        onClose(){ resolve(st.result); }});
      st.sheet = sheet;
      if(!id && !pName) setTimeout(() => { const i = $('#tr-cx-name', sheet.el); if(i && !sheet.closed) try{ i.focus({preventScroll: true}); }catch(e){} }, 380);
    });
  }
  function cxError(st, msg){
    const e = $('#tr-cx-err', st.sheet.el); if(!e) return;
    e.textContent = msg || '';
    e.classList.toggle('hidden', !msg);
    const inp = $('#tr-cx-name', st.sheet.el); if(inp) inp.classList.toggle('tr-bad', !!msg);
  }
  function cxSave(st){
    const f = st.f;
    const name = String(f.name || '').trim().replace(/\s+/g, ' ');
    if(!name){ cxError(st, 'Give your exercise a name.'); const i = $('#tr-cx-name', st.sheet.el); if(i) i.focus(); return; }
    const dup = Ex.findByName(name);
    if(dup && dup !== st.id){
      const d = Ex.get(dup);
      cxError(st, d.archived ? 'A hidden exercise has this name. Bring it back from the library.' : 'You already have an exercise called “' + d.name + '”.');
      return;
    }
    const def = {name, m: f.m, m2: f.m2.filter(x => x !== f.m), eq: f.eq, t: f.t, cue: String(f.cue || '').trim()};
    if(st.id){
      const cur = S.customEx[st.id];
      if(!cur){ st.sheet.close(); return; }
      if(st.used && st.used.sessions > 0) def.t = cur.t || 'wr';
      Object.assign(cur, def);
      Store.commit();
      st.result = st.id;
      UI.toast('Exercise updated', {type:'ok'});
    } else {
      st.result = Ex.addCustom(def);
      UI.toast('Added “' + name + '”', {type:'ok'});
    }
    st.sheet.close();
  }
  async function cxDelete(st){
    const id = st.id, cur = S.customEx[id];
    if(!cur) return;
    const u = usage(id);
    if(!u.any){
      /* goals for it go with it (otherwise Goals shows "Unknown exercise"); Undo brings everything back */
      const msg = 'It isn’t used in any workout or routine.' + (u.goals ? (u.goals === 1 ? ' Your goal for it will be removed too.' : ' Your ' + u.goals + ' goals for it will be removed too.') : '');
      const ok = await UI.confirm({danger:true, title:'Delete “' + short(cur.name) + '”?', msg, ok:'Delete exercise'});
      if(!ok || !S.customEx[id] || usage(id).any) return;
      const undo = {def: S.customEx[id], prefs: S.exPrefs ? S.exPrefs[id] : undefined, pinned: Array.isArray(S.pinned) && S.pinned.includes(id),
        goals: (S.goals || []).map((g, i) => ({g, i})).filter(x => x.g && x.g.exId === id)};
      delete S.customEx[id];
      if(S.exPrefs) delete S.exPrefs[id];
      if(Array.isArray(S.pinned)) S.pinned = S.pinned.filter(x => x !== id);
      if(undo.goals.length) S.goals = S.goals.filter(g => !(g && g.exId === id));
      Store.commit();
      st.result = null;
      st.sheet.close();
      UI.toast(undo.goals.length ? 'Exercise and its ' + (undo.goals.length === 1 ? 'goal' : 'goals') + ' deleted' : 'Exercise deleted', {action:{label:'Undo', fn: () => {
        if(S.customEx[id]) return;
        S.customEx[id] = undo.def;
        if(undo.prefs && S.exPrefs) S.exPrefs[id] = undo.prefs;
        if(undo.pinned && Array.isArray(S.pinned) && !S.pinned.includes(id)) S.pinned.push(id);
        undo.goals.forEach(x => { if(!S.goals.some(g => g && g.id === x.g.id)) S.goals.splice(Math.min(x.i, S.goals.length), 0, x.g); });
        Store.commit();
        if(Router.cur().name === 'library') libRenderResults();
      }}});
      return;
    }
    const where = [];
    if(u.sessions) where.push(plural(u.sessions, 'workout'));
    if(u.routines) where.push(plural(u.routines, 'routine'));
    if(u.active) where.push('your current workout');
    const ok = await UI.confirm({icon:'eye', title:'Hide from library?', msg:'It’s used in ' + (where.length > 1 ? where.slice(0, -1).join(', ') + ' and ' + where[where.length - 1] : where[0]) + ', so it can’t be deleted. Hiding takes it out of the library and pickers. Your history' + (u.goals ? ' and goals stay.' : ' stays.'), ok:'Hide exercise'});
    if(!ok || !S.customEx[id]) return;
    S.customEx[id].archived = true;
    Store.commit();
    st.result = null;
    st.sheet.close();
    UI.toast('Hidden from library', {action:{label:'Undo', fn: () => { if(S.customEx[id]){ S.customEx[id].archived = false; Store.commit(); if(Router.cur().name === 'library') libRenderResults(); } }}});
  }

  /* ==================================================================
     ROUTES
     ================================================================== */
  Router.register('train', {tab:'train', render: renderTrain, mount(){ if($('.tr-draft')) hideDraftToast(); }});
  Router.register('routine', {tab:'train', render: renderRoutine});
  Router.register('routine-edit', {tab:'train', full:true, render: renderEditor, mount: edMount, unmount: edUnmount});
  Router.register('plan', {tab:'train', render: renderPlan});
  Router.register('programs', {tab:'train', render: renderPrograms});
  Router.register('program', {tab:'train', render: renderProgram});
  Router.register('library', {tab:'train', render: renderLibrary, mount(){ libRenderResults(true); }, unmount(){ libSearchSoon.cancel(); const b = $('#tr-lib-res'); if(b) b._trTok = null; }});

  /* ==================================================================
     ACTIONS
     ================================================================== */
  const ACTIONS = {
    /* train + routine */
    'tr:build': () => Builder.open(),
    'tr:homeVer': (el) => { if(Tpl.get(el.dataset.id)) Builder.open({fromTpl: el.dataset.id, place: 'home'}); },
    'tr:empty': () => Workout.start({empty: true}),
    'tr:past': () => logPast(),
    'tr:new': () => newRoutine(),
    'tr:open': (el) => { if(Tpl.get(el.dataset.id)) Router.go('routine', {id: el.dataset.id}); },
    'tr:start': (el) => { if(Tpl.get(el.dataset.id)) Workout.start({tplId: el.dataset.id}); else UI.toast('That routine no longer exists', {type:'err'}); },
    'tr:edit': (el) => { if(Tpl.get(el.dataset.id)) Router.go('routine-edit', {id: el.dataset.id}); },
    'tr:more': (el) => moreMenu(el),
    'tr:exOpen': (el) => ExUI.open(el.dataset.id),

    /* editor */
    'tr:edName': (el) => { if(ed) ed.draft.name = el.value; },
    'tr:edNote': (el) => { if(ed) ed.draft.note = el.value; },
    'tr:edColor': (el) => {
      if(!ed || !TPL_COLORS[el.dataset.v]) return;
      ed.draft.color = el.dataset.v;
      $$('.tr-sw').forEach(b => { const on = b.dataset.v === ed.draft.color; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
      haptic(8);
    },
    'tr:edLight': (el) => { if(ed) ed.draft.light = !!el.checked; },
    'tr:edSets': (el) => {
      const r = edRow(el); if(!r) return;
      r.row.sets = clamp(r.row.sets + (+el.dataset.d || 0), 1, 20);
      const n = $('#tr-er-sets-' + r.i); if(n) n.textContent = r.row.sets;
      const card = $('#tr-er-' + r.i);
      if(card){ const bs = $$('[data-act="tr:edSets"]', card); if(bs[0]) bs[0].disabled = r.row.sets <= 1; if(bs[1]) bs[1].disabled = r.row.sets >= 20; }
      const c = $('#tr-ed-count'); if(c) c.textContent = edCountText();
      haptic(6);
    },
    'tr:edRep': (el) => {
      const r = edRow(el); if(!r) return;
      const n = parseNum(el.value);
      r.row[el.dataset.k === 'hi' ? 'hi' : 'lo'] = n != null && n > 0 ? Math.min(999, Math.round(n)) : null;
    },
    'tr:edRepFix': (el) => {
      const r = edRow(el); if(!r) return;
      const row = r.row;
      if(row.lo && row.hi && row.lo > row.hi){ const x = row.lo; row.lo = row.hi; row.hi = x; }
      const card = $('#tr-er-' + r.i); if(!card) return;
      $$('[data-input="tr:edRep"]', card).forEach(inp => {
        if(inp === document.activeElement) return;
        const v = row[inp.dataset.k === 'hi' ? 'hi' : 'lo'];
        inp.value = v == null ? '' : String(v);
      });
      if(el !== document.activeElement){ const v = row[el.dataset.k === 'hi' ? 'hi' : 'lo']; el.value = v == null ? '' : String(v); }
    },
    'tr:edRest': (el) => { const r = edRow(el); if(r) r.row.rest = el.value === '' ? null : (parseInt(el.value, 10) || null); },
    'tr:edW': (el) => { const r = edRow(el); if(r){ const kg = U.toKg(el.value); r.row.w = isNum(kg) ? kg : null; } },
    'tr:edExNote': (el) => { const r = edRow(el); if(r) r.row.note = el.value; },
    'tr:edNoteShow': (el) => {
      const r = edRow(el); if(!r) return;
      const inp = $('#tr-er-' + r.i + ' .tr-er-note'); if(!inp) return;
      Object.defineProperty(r.row, '_noteOpen', {value: true, enumerable: false, configurable: true, writable: true});
      inp.classList.remove('hidden'); el.classList.add('on');
      try{ inp.focus(); }catch(e){}
    },
    'tr:edLink': (el) => { const r = edRow(el); if(!r) return; r.row.link = !!el.checked; const card = $('#tr-er-' + r.i); if(card) card.classList.toggle('linked', r.row.link); },
    'tr:edMove': (el) => {
      const r = edRow(el); if(!r) return;
      const j = r.i + (+el.dataset.d || 0), ex = ed.draft.ex;
      if(j < 0 || j >= ex.length) return;
      ex[r.i] = ex[j]; ex[j] = r.row;
      edRenderList(j);
    },
    'tr:edSwap': (el) => { const r = edRow(el); if(r) return edSwap(r.i); },
    'tr:edRemove': (el) => {
      const r = edRow(el); if(!r) return;
      const e = ed;
      e.draft.ex.splice(r.i, 1);
      edRenderList();
      UI.toast('Removed ' + Ex.name(r.row.exId), {action:{label:'Undo', fn: () => { if(ed !== e) return; e.draft.ex.splice(Math.min(r.i, e.draft.ex.length), 0, r.row); edRenderList(Math.min(r.i, e.draft.ex.length - 1)); draftSaveSoon(); }}});
    },
    'tr:edAdd': () => edAdd(),
    'tr:edDiscardDraft': () => {
      if(!ed) return;
      draftSaveSoon.cancel();
      draftDrop(ed.id);
      ed.draft = JSON.parse(ed.orig);
      ed.restored = false;
      Router.refresh();
      UI.toast(ed.isNew ? 'Draft cleared' : 'Back to the saved routine');
    },
    'tr:draftResume': (el) => draftResume(el.dataset.id),
    'tr:draftDiscard': (el) => {
      const d = draftGet(el.dataset.id); if(!d) return;
      draftDrop(d.id);
      Router.refresh();
      UI.toast(d.isNew ? 'Unsaved routine discarded' : 'Unsaved changes discarded', {action:{label:'Undo', fn: () => {
        draftsSet([d].concat(draftsAll().filter(x => x.id !== d.id)));
        if(Router.cur().name === 'train') Router.refresh();
      }}});
    },
    'tr:edSave': () => edSave(),
    'tr:edCancel': () => edCancel(),
    'tr:edDelete': async () => {
      if(!ed) return;
      const e = ed, t = Tpl.get(e.id);
      if(!t){ e.cancelled = true; Router.back(); return; }
      const ok = await UI.confirm({danger:true, title:'Delete “' + (short(t.name) || 'this routine') + '”?', msg:'Your past workouts stay in your history.', ok:'Delete routine', cancel:'Keep it'});
      if(!ok || ed !== e) return;
      e.cancelled = true;
      draftSaveSoon.cancel();
      draftDrop(e.id);
      Tpl.remove(e.id);
      UI.toast('Routine deleted', {type:'ok'});
      /* the routine detail we came from no longer exists: go back to Train */
      const prev = Router.routes()[Router.routes().length - 2];
      if(prev && prev.name === 'routine') Router.tab('train'); else Router.back();
    },

    /* plan */
    'tr:planMode': (el) => {
      const v = el.dataset.v === 'rotation' ? 'rotation' : 'week';
      if(S.plan.mode === v) return;
      S.plan.mode = v;
      if(v === 'rotation' && !rotation().length){
        const seen = new Set();
        S.plan.order = weekOrder().map(d => S.plan.week[String(d)]).filter(id => { const t = id && Tpl.get(id); if(!t || t.light || seen.has(id)) return false; seen.add(id); return true; });
      }
      Store.commit(); Router.refresh();
    },
    'tr:planDay': (el) => planDay(+el.dataset.dow),
    'tr:planName': async () => {
      const v = await UI.prompt({title:'Plan name', value: S.plan.name || '', placeholder: Plan.mode() === 'rotation' ? 'e.g. My PPL rotation' : 'e.g. Summer strength', maxlength: 40});
      if(v == null) return;
      S.plan.name = String(v).trim().slice(0, 40);
      Store.commit(); Router.refresh();
    },
    'tr:rotMove': (el) => {
      const i = +el.dataset.i, d = +el.dataset.d;
      const ord = S.plan.order;
      /* move past dead ids to the next live neighbour */
      let j = i + d;
      while(j >= 0 && j < ord.length && !Tpl.get(ord[j])) j += d;
      if(j < 0 || j >= ord.length || !ord[i]) return;
      const x = ord[i]; ord[i] = ord[j]; ord[j] = x;
      Store.commit(); Router.refresh();
    },
    'tr:rotRemove': (el) => {
      const i = +el.dataset.i, id = S.plan.order[i];
      if(id == null) return;
      S.plan.order.splice(i, 1);
      Store.commit(); Router.refresh();
      const t = Tpl.get(id);
      UI.toast('Removed ' + (t ? short(t.name, 30) : 'routine') + ' from rotation', {action:{label:'Undo', fn: () => { S.plan.order.splice(Math.min(i, S.plan.order.length), 0, id); Store.commit(); if(Router.cur().name === 'plan') Router.refresh(); }}});
    },
    'tr:rotAdd': async () => {
      const all = Tpl.all();
      if(!all.length){ UI.toast('Create a routine first'); return; }
      const v = await UI.choose({title:'Add to rotation', options: all.map(t => ({value: t.id, label: short(t.name, 60), sub: (S.plan.order.includes(t.id) ? 'Already in rotation · ' : '') + (t.light ? 'Rest-day routine' : (t.ex.length ? Tpl.summary(t) : 'No exercises yet')), icon: t.light ? 'zzz' : 'dumbbell'}))});
      if(v === undefined || !Tpl.get(v)) return;
      S.plan.order.push(v);
      Store.commit(); Router.refresh();
    },
    'tr:target': (el) => {
      S.profile.weeklyTarget = clamp((S.profile.weeklyTarget || 3) + (+el.dataset.d || 0), 1, 7);
      Store.commit(); Router.refresh();
      haptic(6);
    },

    /* programs */
    'tr:addProg': (el) => addProgram(el.dataset.id),

    /* library */
    'tr:libQ': (el) => { lib.q = el.value; const cl = $('.tr-lib .tr-clear'); if(cl) cl.classList.toggle('hidden', !lib.q); libSearchSoon(); },
    'tr:libClearQ': () => { lib.q = ''; const i = $('#tr-lib-q'); if(i){ i.value = ''; } libSyncTools(); libRenderResults(); },
    'tr:libM': (el) => { const v = el.dataset.v || ''; lib.m = lib.m === v ? '' : v; libSyncTools(); libRenderResults(); window.scrollTo(0, 0); },
    'tr:libEq': async () => {
      const opts = [{value:'', label:'Any equipment', icon:'grid'}].concat(equipKeys().map(k => ({value:k, label:Ex.equipName(k), icon: EQ_ICON[k] || 'dumbbell'})));
      const v = await UI.choose({title:'Equipment', options: opts, value: lib.eq});
      if(v === undefined) return;
      lib.eq = v || '';
      if(Router.cur().name !== 'library') return;
      libSyncTools(); libRenderResults(); window.scrollTo(0, 0);
    },
    'tr:libHome': () => { lib.home = !lib.home; haptic(6); libSyncTools(); libRenderResults(); window.scrollTo(0, 0); },
    'tr:kit': () => Router.go('profile', {sec: 'kit'}),
    'tr:libClearF': () => { lib.m = ''; lib.eq = ''; lib.home = false; libSyncTools(); libRenderResults(); },
    'tr:libClear': () => { lib.q = ''; lib.m = ''; lib.eq = ''; lib.home = false; const i = $('#tr-lib-q'); if(i) i.value = ''; libSyncTools(); libRenderResults(); },
    'tr:libOpen': (el) => ExUI.open(el.dataset.id),
    'tr:libEdit': async (el) => { await ExUI.editCustom(el.dataset.id); if(Router.cur().name === 'library') libRenderResults(); },
    'tr:libNew': () => libCreate(false),
    'tr:libNewQ': () => libCreate(true),
    'tr:libHidden': async () => {
      const hidden = Object.values(S.customEx || {}).filter(e => e && e.archived).sort((a, b) => a.name.localeCompare(b.name));
      if(!hidden.length) return;
      const v = await UI.choose({title:'Hidden exercises', options: hidden.map(e => ({value: e.id, label: e.name, sub: 'Tap to show it again', icon:'eye'})), footnote:'Hidden exercises keep their history but don’t appear in the library or pickers.'});
      if(v === undefined || !S.customEx[v]) return;
      S.customEx[v].archived = false;
      Store.commit();
      UI.toast(S.customEx[v].name + ' is back in your library', {type:'ok'});
      if(Router.cur().name === 'library') libRenderResults();
    },

    /* picker */
    'tr:pkQ': (el) => { const st = pst(el); if(!st) return; st.q = el.value; const cl = $('.tr-clear', st.sheet.el); if(cl) cl.classList.toggle('hidden', !st.q); pkSearchSoon(st); },
    'tr:pkClearQ': (el) => { const st = pst(el); if(!st) return; st.q = ''; const i = $('.tr-pk-q', st.sheet.el); if(i) i.value = ''; el.classList.add('hidden'); pkRender(st); },
    'tr:pkM': (el) => {
      const st = pst(el); if(!st) return;
      const v = el.dataset.v || '';
      st.m = st.m === v ? '' : v;
      $$('[data-act="tr:pkM"]', st.sheet.el).forEach(b => b.classList.toggle('on', (b.dataset.v || '') === st.m));
      pkRender(st);
      const body = st.sheet.body; if(body) body.scrollTop = 0;
    },
    'tr:pkHome': (el) => {
      const st = pst(el); if(!st) return;
      st.home = !st.home;
      el.classList.toggle('on', st.home); el.setAttribute('aria-pressed', st.home ? 'true' : 'false');
      haptic(6);
      pkRender(st);
      const body = st.sheet.body; if(body) body.scrollTop = 0;
    },
    'tr:pkClearF': (el) => {
      const st = pst(el); if(!st) return;
      st.m = ''; st.home = false;
      $$('[data-act="tr:pkM"]', st.sheet.el).forEach(b => b.classList.toggle('on', !(b.dataset.v || '')));
      const hc = $('.tr-homechip', st.sheet.el); if(hc){ hc.classList.remove('on'); hc.setAttribute('aria-pressed', 'false'); }
      pkRender(st);
    },
    'tr:pkTap': (el) => {
      const st = pst(el); if(!st) return;
      const id = el.dataset.id;
      if(st.exclude.has(id)) return;
      if(!st.multi){ st.result = [id]; st.sheet.close(); return; }
      const k = st.sel.indexOf(id);
      if(k >= 0) st.sel.splice(k, 1); else st.sel.push(id);
      haptic(6);
      pkSync(st);
    },
    'tr:pkDone': (el) => { const st = pst(el); if(!st || !st.sel.length) return; st.result = st.sel.slice(); st.sheet.close(); },
    'tr:pkNew': async (el) => {
      const st = pst(el); if(!st) return;
      const q = st.q.trim();
      const id = await ExUI.editCustom(null, {name: q && !Ex.findByName(q) ? q : '', m: st.m || undefined});
      if(!id || st.sheet.closed) return;
      if(!st.multi){ st.result = [id]; st.sheet.close(); return; }
      if(!st.sel.includes(id)) st.sel.push(id);
      st.q = Ex.name(id); st.m = ''; st.home = false;
      const hc = $('.tr-homechip', st.sheet.el); if(hc){ hc.classList.remove('on'); hc.setAttribute('aria-pressed', 'false'); }
      const i = $('.tr-pk-q', st.sheet.el); if(i) i.value = st.q;
      const cl = $('.tr-clear', st.sheet.el); if(cl) cl.classList.remove('hidden');
      $$('[data-act="tr:pkM"]', st.sheet.el).forEach(b => b.classList.toggle('on', !(b.dataset.v || '')));
      pkRender(st);
      st.sheet.setFooter(pkFooter(st));
    },

    /* custom exercise editor */
    'tr:cxName': (el) => {
      const st = cst(el); if(!st) return;
      st.f.name = el.value;
      cxError(st, '');
      if(st.id) return;
      const g = guess(el.value);
      const sh = st.sheet.el;
      if(g.m && !st.touched.m && g.m !== st.f.m){ st.f.m = g.m; const s = $('#tr-cx-m', sh); if(s) s.value = g.m; st.f.m2 = st.f.m2.filter(x => x !== g.m); const c = $('.tr-cx-m2', sh); if(c) c.innerHTML = cxSecondaryChips(st); }
      if(g.eq && !st.touched.eq && g.eq !== st.f.eq){ st.f.eq = g.eq; const s = $('#tr-cx-eq', sh); if(s) s.value = g.eq; }
      if(g.t && !st.touched.t && g.t !== st.f.t){ st.f.t = g.t; const tg = $('.tr-types', sh); if(tg) tg.innerHTML = cxTypeGrid(st); }
    },
    'tr:cxM': (el) => {
      const st = cst(el); if(!st) return;
      st.f.m = el.value; st.touched.m = true;
      st.f.m2 = st.f.m2.filter(x => x !== st.f.m);
      if(st.f.m === 'cardio' && !st.touched.t && (!st.used || !st.used.sessions)){ st.f.t = 'cd'; const tg = $('.tr-types', st.sheet.el); if(tg) tg.innerHTML = cxTypeGrid(st); }
      const c = $('.tr-cx-m2', st.sheet.el); if(c) c.innerHTML = cxSecondaryChips(st);
    },
    'tr:cxEq': (el) => {
      const st = cst(el); if(!st) return;
      st.f.eq = el.value; st.touched.eq = true;
      if(!st.touched.t && (!st.used || !st.used.sessions)){
        const t = el.value === 'bodyweight' ? 'bw' : el.value === 'cardio' ? 'cd' : (st.f.t === 'bw' || st.f.t === 'cd') ? 'wr' : st.f.t;
        if(t !== st.f.t){ st.f.t = t; const tg = $('.tr-types', st.sheet.el); if(tg) tg.innerHTML = cxTypeGrid(st); }
      }
    },
    'tr:cxType': (el) => {
      const st = cst(el); if(!st) return;
      if(st.used && st.used.sessions > 0) return;
      st.f.t = el.dataset.v; st.touched.t = true;
      $$('.tr-type', st.sheet.el).forEach(b => b.classList.toggle('on', b.dataset.v === st.f.t));
    },
    'tr:cxM2': (el) => {
      const st = cst(el); if(!st) return;
      const v = el.dataset.v;
      const k = st.f.m2.indexOf(v);
      if(k >= 0) st.f.m2.splice(k, 1); else st.f.m2.push(v);
      el.classList.toggle('on', k < 0);
    },
    'tr:cxCue': (el) => { const st = cst(el); if(st) st.f.cue = el.value; },
    'tr:cxSave': (el) => { const st = cst(el); if(st) cxSave(st); },
    'tr:cxDelete': (el) => { const st = cst(el); if(st) return cxDelete(st); },
  };
  /* every editor action that changes the draft also persists it (debounced) so a reload never loses work */
  ['tr:edName', 'tr:edNote', 'tr:edColor', 'tr:edLight', 'tr:edSets', 'tr:edRep', 'tr:edRepFix', 'tr:edRest', 'tr:edW', 'tr:edExNote',
    'tr:edLink', 'tr:edMove', 'tr:edSwap', 'tr:edRemove', 'tr:edAdd'].forEach(k => {
    const fn = ACTIONS[k];
    ACTIONS[k] = (el, ev) => {
      const r = fn(el, ev);
      if(r && typeof r.then === 'function') return r.then((v) => { draftSaveSoon(); return v; });
      draftSaveSoon();
      return r;
    };
  });
  Act.on(ACTIONS);

  /* ==================================================================
     INTERFACES
     ================================================================== */
  Object.assign(ExUI, {pick, editCustom});

  /* keep tab roots fresh when data changes elsewhere (never while typing) */
  Store.on(() => {
    setTimeout(() => {
      const c = Router.cur();
      if(!c || Store.rev === rendRev || Router.overlays().length) return;
      const ae = document.activeElement;
      if(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && $('#view').contains(ae)) return;
      if(c.name === 'library'){ rendRev = Store.rev; libRenderResults(); return; }
      if(REFRESH.has(c.name)) Router.refresh();
    }, 0);
  });

  /* after a reload / app kill: drop "+ New" placeholders (a stored draft re-creates its own on Continue),
     forget drafts that no longer apply, and offer to continue the newest one */
  App._afterBoot.push(() => {
    S.templates.filter(t => t && t.trNew).forEach(t => Tpl.remove(t.id));
    const all = draftsAll();
    const keep = all.filter(draftUseful);
    if(keep.length !== all.length) draftsSet(keep);
    if(!keep.length || Store.loadFailed || !S.profile.onboarded) return;
    const d = keep[0], l = draftLabel(d);
    setTimeout(() => {
      if(!draftGet(d.id) || (ed && ed.id === d.id) || $('.tr-draft')) return;
      UI.toast((d.isNew ? 'Unsaved routine: ' : 'Unsaved changes: ') + short(l.name, 28), {ms: 7000, action:{label:'Continue', fn: () => draftResume(d.id)}});
    }, 900);
  });
})();
