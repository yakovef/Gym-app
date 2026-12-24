/* =====================================================================
   HISTORY (hi) — the training log.
   Routes:  'history' (tab root · params {date?}) — List (by month, lazy) | Calendar
            'session' {id} — one finished workout in full detail
   Interface: HistoryUI.day(dateKey) — bottom sheet with that day's sessions.
              HistoryUI.recap(key)   — the monthly recap sheet (data: Insights.month).
   Everything renders from S.sessions through a small per-revision index so
   the list stays instant with 1,000+ workouts (cards are appended on scroll).
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     constants
     ------------------------------------------------------------------ */
  const PAGE = 25;                 /* cards per lazy-load chunk */
  const EX_PREVIEW = 3;            /* exercise lines per list card */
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
  const E1RM = 'Est. 1RM';         /* the one label for estimated one-rep max, everywhere */
  const PR_LABEL = {e1rm: E1RM, weight:'Heaviest', reps:'Most reps', time:'Longest', distance:'Farthest'};
  const PR_ORDER = {weight:0, e1rm:1, reps:2, time:3, distance:4};
  const KIND_BADGE = {w:'W', d:'D', f:'F'};
  const KIND_NAME = {w:'Warm-up set', d:'Drop set', f:'Failure set'};
  const C_BONUS = 'var(--c6)';     /* rest-day sessions: the same hue the heat map uses */
  const C_NONE = 'var(--text-3)';  /* a workout without a routine */
  const RECAP_RECS = 5;            /* record rows the recap shows before "Show all" */

  /* ------------------------------------------------------------------
     module state (survives re-renders; the view choice is remembered)
     ------------------------------------------------------------------ */
  let view = 'list';               /* 'list' | 'cal' */
  let filter = 'all';              /* 'all' | 'bonus' | 't:<tplId>' | 'n:<name>' */
  let shown = PAGE;                /* list cards currently rendered */
  let calMonth = null;             /* 'YYYY-MM-01' */
  let calSel = null;               /* selected 'YYYY-MM-DD' */
  let io = null, onScrollFallback = null, swipe = null;
  let cache = null;                /* per-revision index */
  let rendRev = -1;                /* Store.rev the current screen was rendered from */
  let refreshTimer = null;
  let suppressRefresh = false;
  let feel = null;                 /* {sid, dirty} while the "How it felt" sheet is open */
  let daySheet = null;             /* the open HistoryUI.day sheet */
  let recap = null;                /* {key, sheet, all} while the monthly recap is open */
  const notesCommit = debounce(() => { if(feel && feel.dirty){ feel.dirty = false; Store.commit(); } }, 600);

  /* ------------------------------------------------------------------
     helpers
     ------------------------------------------------------------------ */
  const norm = (x) => String(x == null ? '' : x).trim().toLowerCase();
  const sName = (s) => String((s && s.name) || '').trim() || 'Workout';
  const isKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(D.parse(k).getTime());
  const today = () => D.today();
  function prettyId(id){
    const s = String(id || '').replace(/^c_/, '').replace(/_[a-z0-9]{3}$/i, '').replace(/[_-]+/g, ' ').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Unknown exercise';
  }
  function exName(id){ const e = Ex.get(id); return e.missing ? prettyId(id) : e.name; }
  function tplOf(s){ return s && s.tplId ? Tpl.get(s.tplId) : null; }
  function colorOf(s){ if(s.bonus) return C_BONUS; const t = tplOf(s); return t ? Tpl.color(t) : C_NONE; }
  function workSets(e, type){ return (e.sets || []).filter(x => Calc.isWork(x) && Calc.valid(x, type)); }
  function improvedList(s){
    if(Array.isArray(s.improved)) return s.improved.filter(x => typeof x === 'string' && x.trim());
    if(typeof s.improved === 'string' && s.improved.trim()) return [s.improved.trim()];
    return [];
  }
  const isHome = (s) => !!s && s.place === 'home';
  const homeTag = () => `<span class="tag hi-tag-home">${ic('home')}Home</span>`;
  function ratingOf(s){ return clamp(Math.round(Number(s.rating) || 0), 0, 5); }
  /* a real clock time is known for live-logged sessions and for migrated v1 sessions (their id was the save time) */
  function hasTime(s){ return isNum(s.start) && ((isNum(s.end) && s.end >= s.start) || (!!s.legacyDay && !s.bonus)); }
  function timeRange(s){
    if(!hasTime(s)) return '';
    if(isNum(s.end) && s.end > s.start + 60e3) return D.time(s.start) + ' – ' + D.time(s.end);
    return D.time(s.start);
  }
  /* "Today", "Yesterday", "Monday", else "Mon, Oct 5" (year added when not this year and asked) */
  function dayLabel(k, withYear){
    const dd = D.diff(today(), k);
    if(dd >= 0 && dd < 7) return D.rel(k);
    const o = {weekday:'short', month:'short', day:'numeric'};
    if(withYear && k.slice(0, 4) !== today().slice(0, 4)) o.year = 'numeric';
    return D.fmt(k, o);
  }
  /* F.vol split into number + unit for big-number stat cells: "10,215 kg" → {v:'10,215', u:'kg'}, "318 t", "701k lb" */
  function volParts(kg){ const s = F.vol(kg); const i = s.lastIndexOf(' '); return i > 0 ? {v: s.slice(0, i), u: s.slice(i + 1)} : {v: s, u: ''}; }
  /* "Thursday, October 8" — the year is added for other years */
  function longDate(k){ return k.slice(0, 4) === today().slice(0, 4) ? D.long(k) : D.fmt(k, {weekday:'long', month:'long', day:'numeric', year:'numeric'}); }
  function shortSet(x, type){
    if(!x) return '';
    if(type === 'bw' && !x.w) return plural(x.r || 0, 'rep');
    return F.set(x, type);
  }
  /* compact: "72.5×8", "+10×8", "11 reps", "1:30" */
  function compactSet(x, type){
    if(!x) return '';
    if(type === 'bw' && !x.w) return plural(x.r || 0, 'rep');
    if(type === 'wr' || type === 'bw') return F.setsShort([x], type);
    return F.set(x, type);
  }
  function secShort(sec){ sec = Math.round(Math.abs(sec)); return sec < 60 ? sec + ' s' : F.clock(sec); }
  const nWorkouts = (n) => F.int(n) + ' ' + (n === 1 ? 'workout' : 'workouts');
  function groupKey(s){
    if(s.bonus) return 'bonus';
    const t = tplOf(s);
    if(t) return 't:' + t.id;
    return 'n:' + norm(sName(s));
  }

  /* ------------------------------------------------------------------
     index — rebuilt only when the data revision changes
     ------------------------------------------------------------------ */
  function index(){
    if(cache && cache.rev === Store.rev && cache.len === S.sessions.length) return cache;
    const list = S.sessions.filter(s => s && s.id && isKey(s.date) && Array.isArray(s.ex)).slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.start || 0) - (a.start || 0)));
    const st = new Map(), gk = new Map(), groups = new Map();
    for(const s of list){
      let x;
      try{ x = Calc.sstats(s); }catch(e){ logError(e, 'hi.sstats'); x = {vol:0, sets:0, reps:0, exCount: s.ex.length, dur:null, prs:0}; }
      st.set(s.id, x);
      const k = groupKey(s); gk.set(s.id, k);
      let g = groups.get(k);
      if(!g){
        const t = tplOf(s);
        g = {v:k, l: k === 'bonus' ? 'Rest-day' : (t ? t.name : sName(s)), color: colorOf(s), n:0, last: s.start || 0};
        groups.set(k, g);
      }
      g.n++;
    }
    cache = {rev: Store.rev, len: S.sessions.length, list, st, gk, groups, byFilter: {}, first: list.length ? list[list.length - 1].date : null};
    return cache;
  }
  /* the day this person started logging: first workout (or profile creation, if earlier).
     Days/months before it are "before you started", never rest days or zero-months. */
  function startKey(){
    const first = index().first;
    const c = S.profile && isNum(S.profile.createdAt) && S.profile.createdAt > 0 ? D.fromTs(S.profile.createdAt) : null;
    if(!first) return c;
    return c && c < first ? c : first;
  }
  /* the filtered view: {list, months:{'YYYY-MM': {n, vol, days:Set}}, byDate:{key:[s]}} */
  function view_(){
    const I = index();
    if(filter !== 'all' && !I.groups.has(filter)) filter = 'all';
    let f = I.byFilter[filter];
    if(f) return f;
    const list = filter === 'all' ? I.list : I.list.filter(s => I.gk.get(s.id) === filter);
    const months = {}, byDate = {};
    for(const s of list){
      const m = s.date.slice(0, 7);
      const ms = months[m] || (months[m] = {n:0, vol:0, sets:0, dur:0, days: new Set()});
      const x = I.st.get(s.id);
      ms.n++; ms.vol += x.vol || 0; ms.sets += x.sets || 0; ms.dur += x.dur || 0; ms.days.add(s.date);
      (byDate[s.date] = byDate[s.date] || []).push(s);
    }
    /* oldest first within a day */
    Object.keys(byDate).forEach(k => byDate[k].reverse());
    f = {list, months, byDate};
    I.byFilter[filter] = f;
    return f;
  }
  function allOnDate(k){ return index().list.filter(s => s.date === k).reverse(); }

  /* ------------------------------------------------------------------
     list cards
     ------------------------------------------------------------------ */
  function miniStats(s, x){
    const out = [];
    if(x.dur) out.push(`<span class="hi-ms">${ic('clock')}${esc(F.dur(x.dur))}</span>`);
    if(x.vol > 0) out.push(`<span class="hi-ms">${ic('weight')}${esc(F.vol(x.vol))}</span>`);
    else if(x.reps > 0) out.push(`<span class="hi-ms">${ic('repeat')}${esc(plural(x.reps, 'rep'))}</span>`);
    out.push(`<span class="hi-ms">${ic('layers')}${esc(plural(x.sets, 'set'))}</span>`);
    return out.join('');
  }
  function exLine(e){
    const type = Ex.type(e.exId);
    const work = workSets(e, type);
    const best = Calc.best(work, type);
    const n = work.length || (e.sets || []).length;
    const right = best ? shortSet(best, type) : ((e.sets || []).length ? 'Warm-up' : '—');
    return `<span class="hi-c-ex"><span class="hi-c-exn"><span class="hi-c-exc num">${n}×</span><span class="ellipsis">${esc(exName(e.exId))}</span></span><span class="hi-c-exb num">${esc(right)}</span></span>`;
  }
  function badges(s, x){
    let h = '';
    if(x.prs > 0) h += UI.prBadge(x.prs === 1 ? 'PR' : x.prs + ' PRs');
    if(s.bonus) h += `<span class="tag hi-tag-rest">${ic('zzz')}Rest-day</span>`;
    if(isHome(s)) h += homeTag();
    return h;
  }
  /* o.time: show time only (calendar / day contexts) */
  function card(s, o){
    o = o || {};
    const I = index();
    const x = I.st.get(s.id) || Calc.sstats(s);
    const t = hasTime(s) ? D.time(s.start) : '';
    const when = o.timeOnly ? (t || (s.bonus ? 'Rest-day session' : 'Logged later')) : dayLabel(s.date) + (t ? ' · ' + t : '');
    const lines = s.ex.slice(0, EX_PREVIEW).map(exLine).join('');
    const more = s.ex.length - EX_PREVIEW;
    return `<button class="hi-card" data-act="hi:open"${attrs({id: s.id})} style="--rc:${colorOf(s)}">
      <span class="hi-c-top">
        <span class="hi-c-tt"><span class="hi-c-name"><i class="hi-dot"></i><span class="ellipsis">${esc(sName(s))}</span></span><span class="hi-c-when">${esc(when)}</span></span>
        <span class="hi-c-badges">${badges(s, x)}</span>
      </span>
      <span class="hi-c-stats">${miniStats(s, x)}</span>
      ${lines ? `<span class="hi-c-exs">${lines}${more > 0 ? `<span class="hi-c-more">+${more} more</span>` : ''}</span>` : '<span class="hi-c-exs"><span class="hi-c-more">No exercises logged</span></span>'}
    </button>`;
  }
  function monthHd(m, F_){
    const ms = F_.months[m] || {n:0, vol:0};
    const bits = [plural(ms.n, 'workout')];
    if(ms.vol > 0) bits.push(F.vol(ms.vol));
    return `<div class="hi-mhd"><div class="hi-mhd-t"><h2>${esc(D.monthName(m + '-01', true))}</h2><span class="num">${esc(bits.join(' · '))}</span></div>
      <button class="hi-mrecap" data-act="hi:recap"${attrs({key: m + '-01'})} aria-label="${esc('Recap of ' + D.monthName(m + '-01', true))}">Recap${ic('chev-r', 14)}</button></div>`;
  }
  function groupSlice(list, from, to){
    const out = [];
    for(let i = from; i < to && i < list.length; i++){
      const s = list[i], m = s.date.slice(0, 7);
      let g = out[out.length - 1];
      if(!g || g.m !== m){ g = {m, items: []}; out.push(g); }
      g.items.push(s);
    }
    return out;
  }
  function sectionHtml(g, F_){
    return `<section class="hi-month"${attrs({m: g.m})}>${monthHd(g.m, F_)}<div class="hi-mbody">${g.items.map(s => card(s)).join('')}</div></section>`;
  }
  function endCap(F_){
    const first = F_.list[F_.list.length - 1];
    if(!first) return '';
    return `<div class="hi-end">${ic('calendar-check')}<span>${esc(nWorkouts(F_.list.length))} since ${esc(D.fmt(first.date, {month:'short', day:'numeric', year:'numeric'}))}</span></div>`;
  }
  function sentinelHtml(F_){
    return shown < F_.list.length
      ? `<div class="hi-sentinel" id="hi-sentinel"><span class="hi-spin"></span>Loading more…</div>`
      : endCap(F_);
  }
  function listHtml(){
    const F_ = view_();
    if(!F_.list.length) return filterEmpty();
    shown = clamp(shown, PAGE, Math.max(PAGE, F_.list.length));
    const groups = groupSlice(F_.list, 0, Math.min(shown, F_.list.length));
    return `<div class="hi-list" id="hi-list">${groups.map(g => sectionHtml(g, F_)).join('')}</div>${sentinelHtml(F_)}`;
  }
  function appendMore(){
    const F_ = view_();
    const root = $('#hi-list');
    if(!root || shown >= F_.list.length) return false;
    const next = Math.min(F_.list.length, shown + PAGE);
    const groups = groupSlice(F_.list, shown, next);
    const secs = root.querySelectorAll('.hi-month');
    const last = secs[secs.length - 1];
    if(last && groups.length && last.dataset.m === groups[0].m){
      last.querySelector('.hi-mbody').insertAdjacentHTML('beforeend', groups[0].items.map(s => card(s)).join(''));
      groups.shift();
    }
    if(groups.length) root.insertAdjacentHTML('beforeend', groups.map(g => sectionHtml(g, F_)).join(''));
    shown = next;
    if(shown >= F_.list.length){
      const sen = $('#hi-sentinel');
      if(sen) sen.outerHTML = endCap(F_);
      stopLazy();
    }
    return true;
  }
  /* keep appending while the sentinel is within reach (fast flings / tall screens) */
  function fillViewport(){
    let guard = 0;
    const step = () => {
      const sen = $('#hi-sentinel');
      if(!sen || guard++ > 40) return;
      if(sen.getBoundingClientRect().top < window.innerHeight + 900){ if(appendMore()) requestAnimationFrame(step); }
    };
    requestAnimationFrame(step);
  }
  function startLazy(){
    stopLazy();
    const sen = $('#hi-sentinel');
    if(!sen) return;
    if('IntersectionObserver' in window){
      io = new IntersectionObserver((entries) => { if(entries.some(e => e.isIntersecting)){ appendMore(); fillViewport(); } }, {rootMargin: '0px 0px 900px 0px'});
      io.observe(sen);
    } else {
      onScrollFallback = () => fillViewport();
      window.addEventListener('scroll', onScrollFallback, {passive: true});
    }
    fillViewport();
  }
  function stopLazy(){
    if(io){ try{ io.disconnect(); }catch(e){} io = null; }
    if(onScrollFallback){ window.removeEventListener('scroll', onScrollFallback); onScrollFallback = null; }
  }

  /* ------------------------------------------------------------------
     filters
     ------------------------------------------------------------------ */
  function filterChips(){
    const I = index();
    const gs = Array.from(I.groups.values());
    if(gs.length < 2) return '';
    gs.sort((a, b) => (a.v === 'bonus') - (b.v === 'bonus') || b.n - a.n || a.l.localeCompare(b.l));
    const chip = (v, l, color, n) => `<button class="chip hi-fchip${filter === v ? ' on' : ''}" data-act="hi:filter"${attrs({v})} aria-pressed="${filter === v}">${color ? `<i style="background:${color}"></i>` : ''}<span>${esc(l)}</span>${n != null ? `<span class="hi-fn num">${esc(F.int(n))}</span>` : ''}</button>`;
    return `<div class="chips hi-chips" id="hi-chips" role="toolbar" aria-label="Filter workouts">${chip('all', 'All', null, null)}${gs.map(g => chip(g.v, g.l, g.color, g.n)).join('')}</div>`;
  }
  function filterLabel(){ const g = index().groups.get(filter); return g ? g.l : 'All'; }
  function filterEmpty(){
    return `<div class="card hi-emptycard">${UI.empty({icon:'filter', title:'Nothing here', text:'No workouts match this filter.', cta:{label:'Show all workouts', act:'hi:filter', data:{v:'all'}, cls:'tinted'}})}</div>`;
  }

  /* ------------------------------------------------------------------
     calendar
     ------------------------------------------------------------------ */
  function defaultSel(m){
    const t = today();
    if(t.slice(0, 7) === m.slice(0, 7)) return t;
    const F_ = view_();
    const days = Object.keys(F_.byDate).filter(k => k.slice(0, 7) === m.slice(0, 7)).sort();
    return days.length ? days[days.length - 1] : null;
  }
  function weekdays(){
    const ws = clamp(parseInt(S.settings.weekStart, 10) || 0, 0, 6);
    const out = [];
    for(let i = 0; i < 7; i++) out.push((ws + i) % 7);
    return out;
  }
  function calGrid(){
    const F_ = view_();
    const m0 = calMonth, t = today(), curMonth = D.monthStart(t);
    const ws = weekdays();
    const lead = (D.dow(m0) - ws[0] + 7) % 7;
    const start = D.add(m0, -lead);
    const mk = m0.slice(0, 7);
    let cells = '';
    for(let i = 0; i < 42; i++){
      const k = D.add(start, i);
      const ss = F_.byDate[k] || [];
      const out = k.slice(0, 7) !== mk;
      const fut = k > t;
      const cls = ['hi-day'];
      if(out) cls.push('out');
      if(fut) cls.push('fut');
      if(k === t) cls.push('today');
      if(k === calSel) cls.push('sel');
      if(ss.length) cls.push('has');
      if(ss.length && ss.every(s => s.bonus)) cls.push('bonus');
      const dots = ss.slice(0, 3).map(s => `<i style="background:${colorOf(s)}"></i>`).join('');
      const label = D.long(k) + (ss.length ? ', ' + plural(ss.length, 'workout') : '');
      cells += `<button class="${cls.join(' ')}" data-act="hi:day"${attrs({date: k})} aria-label="${esc(label)}" aria-pressed="${k === calSel}"${ss.length ? ` style="--dc:${colorOf(ss[0])}"` : ''}><span class="hi-dn num">${+k.slice(8)}</span><span class="hi-dots">${dots}</span></button>`;
    }
    const canNext = m0 < curMonth;
    return `<div class="hi-cal card">
      <div class="hi-cal-hd">
        <button class="icon-btn sm hi-cal-nav" data-act="hi:calNav" data-d="-1" aria-label="Previous month">${ic('chev-l')}</button>
        <div class="hi-cal-title"><h2>${esc(D.monthName(m0, true))}</h2>${m0 !== curMonth ? `<button class="hi-today" data-act="hi:calToday">Today</button>` : ''}</div>
        <button class="icon-btn sm hi-cal-nav" data-act="hi:calNav" data-d="1" aria-label="Next month"${canNext ? '' : ' disabled'}>${ic('chev-r')}</button>
      </div>
      <div class="hi-wd" aria-hidden="true">${ws.map(d => `<span>${esc(D.dayName(d, 'narrow'))}</span>`).join('')}</div>
      <div class="hi-grid" role="grid">${cells}</div>
    </div>`;
  }
  function monthSummary(){
    const F_ = view_();
    const mk = calMonth.slice(0, 7);
    const ms = F_.months[mk] || {n:0, vol:0, sets:0, days: new Set(), dur:0};
    const sk = startKey();
    const endK = D.add(D.addMonths(calMonth, 1), -1);
    /* a month that ended before the first logged workout: no zero-stats, just say so */
    if(sk && endK < sk && !ms.n){
      const skTxt = sk.slice(0, 4) === today().slice(0, 4) ? D.short(sk) : D.fmt(sk, {month:'short', day:'numeric', year:'numeric'});
      return `<div class="hi-msum-pre">${ic('calendar')}<span>Before your first workout on <b>${esc(skTxt)}</b>. Trained earlier? Tap a day to log it.</span></div>`;
    }
    const prevK = D.addMonths(calMonth, -1).slice(0, 7);
    const pv = F_.months[prevK] || {n:0};
    const prevName = D.fmt(D.addMonths(calMonth, -1), {month:'short'});
    const firstMonth = !!sk && sk.slice(0, 7) === mk;
    const vsTxt = (d) => d > 0 ? `<b class="hi-up">${d} more</b> than ${esc(prevName)}` : `${-d} fewer than ${esc(prevName)}`;
    let deltaHtml;
    if(firstMonth) deltaHtml = 'First month';
    else if(mk === today().slice(0, 7)){
      /* month in progress: compare with the same stretch of last month */
      const dom = +today().slice(8);
      const pace = F_.list.filter(s => s.date.slice(0, 7) === prevK && +s.date.slice(8) <= dom).length;
      const d = ms.n - pace;
      deltaHtml = d ? vsTxt(d) : (ms.n ? `Same as ${esc(prevName)}` : 'Month just started');
    } else {
      const dn = ms.n - pv.n;
      deltaHtml = (ms.n || pv.n) ? (dn ? vsTxt(dn) : `Same as ${esc(prevName)}`) : 'Nothing logged';
    }
    const any = filter === 'all' ? ms.n : index().list.some(s => s.date.slice(0, 7) === mk);
    const recapBtn = any ? `<button class="hi-calrecap" data-act="hi:recap"${attrs({key: calMonth})}>${ic('chart', 16)}<span>${esc(mName(calMonth))} recap</span>${ic('chev-r', 16)}</button>` : '';
    const vp = volParts(ms.vol);
    const daysIn = mk === today().slice(0, 7) ? +today().slice(8) : D.daysInMonth(calMonth);
    return `<div class="hi-msum">
      <div class="hi-msc"><div class="hi-msv num">${ms.n}</div><div class="hi-msl">${ms.n === 1 ? 'Workout' : 'Workouts'}</div><div class="hi-mss">${deltaHtml}</div></div>
      <div class="hi-msc"><div class="hi-msv num">${ms.days.size}</div><div class="hi-msl">${ms.days.size === 1 ? 'Active day' : 'Active days'}</div><div class="hi-mss">${ms.dur > 0 ? ic('clock', 12) + esc(F.dur(ms.dur)) : 'of ' + daysIn + ' days'}</div></div>
      <div class="hi-msc"><div class="hi-msv num${vp.v.length > 5 ? ' long' : ''}">${ms.vol > 0 ? esc(vp.v) + `<small>${esc(vp.u)}</small>` : '—'}</div><div class="hi-msl">Volume</div><div class="hi-mss">${ms.sets ? esc(plural(ms.sets, 'set')) : 'No sets yet'}</div></div>
    </div>${recapBtn}`;
  }
  function restState(k){
    const t = today();
    const sched = (Plan.mode() === 'week') ? Plan.tplForDow(D.dow(k)) : null;
    const others = filter !== 'all' ? allOnDate(k).length : 0;
    const hidden = others ? `<button class="link-btn hi-showall" data-act="hi:filter" data-v="all">${esc(plural(others, 'other workout'))} on this day · Show all</button>` : '';
    if(k > t){
      return `<div class="hi-rest">
        <div class="hi-rest-ic plan">${ic('calendar')}</div>
        <div class="hi-rest-t">${sched ? 'Planned: ' + esc(sched.name) : 'Nothing planned'}</div>
        <div class="hi-rest-s">${sched ? 'It will show up here once you log it.' : 'Workouts you log will show up here.'}</div>${hidden}
      </div>`;
    }
    if(k === t){
      return `<div class="hi-rest">
        <div class="hi-rest-ic">${ic('dumbbell')}</div>
        <div class="hi-rest-t">No workout yet today</div>
        <div class="hi-rest-s">${sched && !sched.light ? 'On the plan: <b>' + esc(sched.name) + '</b>' : 'Ready when you are.'}</div>
        <button class="btn primary sm" data-act="nav:tab" data-tab="train">${ic('play')}Start a workout</button>${hidden}
      </div>`;
    }
    const sk = startKey();
    if(sk && k < sk){
      return `<div class="hi-rest">
        <div class="hi-rest-ic plan">${ic('calendar')}</div>
        <div class="hi-rest-t">Nothing logged</div>
        <div class="hi-rest-s">This was before your first logged workout. Trained that day? Add it to the log.</div>
        <button class="btn tinted sm" data-act="hi:logDay"${attrs({date: k})}>${ic('plus')}Log a workout for this day</button>${hidden}
      </div>`;
    }
    return `<div class="hi-rest">
      <div class="hi-rest-ic zz">${ic('zzz')}</div>
      <div class="hi-rest-t">Rest day</div>
      <div class="hi-rest-s">Nothing logged. Trained that day? Add it to the log.</div>
      <button class="btn tinted sm" data-act="hi:logDay"${attrs({date: k})}>${ic('plus')}Log a workout for this day</button>${hidden}
    </div>`;
  }
  function dayPanel(){
    if(!calSel) return `<div class="hi-dayp"><div class="hi-hint">${ic('info')}Tap a day to see its workouts</div></div>`;
    const ss = view_().byDate[calSel] || [];
    const head = `<div class="hi-dayhd"><h3>${esc(D.long(calSel))}</h3>${ss.length > 1 ? `<span class="hi-dayn num">${ss.length}</span>` : ''}</div>`;
    return `<div class="hi-dayp">${head}${ss.length ? `<div class="hi-daylist">${ss.map(s => card(s, {timeOnly: true})).join('')}</div>${calSel <= today() ? `<button class="link-btn hi-logmore" data-act="hi:logDay"${attrs({date: calSel})}>${ic('plus', 16)}Log another workout this day</button>` : ''}` : `<div class="card hi-restcard">${restState(calSel)}</div>`}</div>`;
  }
  function calInner(){ return calGrid() + monthSummary() + dayPanel(); }
  function heatCard(){
    const F_ = view_();
    if(!F_.list.length) return '';
    /* a brand-new logger would see a wall of empty weeks — show the map once there are two weeks to fill */
    const sk = startKey();
    if(sk && D.diff(today(), sk) < 14) return '';
    const counts = {}, bonus = new Set();
    let anyBonus = false;
    for(const s of F_.list){ if(s.bonus){ bonus.add(s.date); anyBonus = true; } else counts[s.date] = (counts[s.date] || 0) + 1; }
    const first = F_.list[F_.list.length - 1].date;
    const weeks = clamp(Math.ceil(D.diff(today(), first) / 7) + 2, 18, 53);
    const sw = (cls) => `<i class="hm-c ${cls}"></i>`;
    return `<div class="section">
      ${UI.sectionHd('Every week')}
      <div class="card hi-heat">
        ${Chart.heat(counts, {weeks, act:'hi:heat', bonus})}
        <div class="hi-heat-lg"><span>Less</span>${sw('l0')}${sw('l2')}${sw('l3')}${sw('l4')}<span>More</span>${anyBonus ? `<span class="hi-heat-b">${sw('bonus')}Rest-day</span>` : ''}</div>
      </div>
    </div>`;
  }
  function calHtml(){
    if(!calMonth) calMonth = D.monthStart(today());
    return `<div id="hi-calwrap">${calInner()}</div>${heatCard()}`;
  }
  function paintCal(anim){
    const w = $('#hi-calwrap');
    if(!w) return;
    w.innerHTML = calInner();
    rendRev = Store.rev;
    if(anim){
      const g = $('.hi-grid', w);
      if(g){ g.classList.remove('hi-anim-l', 'hi-anim-r'); void g.offsetWidth; g.classList.add(anim > 0 ? 'hi-anim-l' : 'hi-anim-r'); }
    }
  }
  function calGo(n){
    const cur = D.monthStart(today());
    const next = D.addMonths(calMonth, n);
    if(next > cur) return;
    calMonth = next;
    calSel = defaultSel(calMonth);
    haptic(6);
    paintCal(n);
  }
  function bindSwipe(){
    unbindSwipe();
    const w = $('#hi-calwrap');
    if(!w) return;
    let x0 = null, y0 = 0, t0 = 0;
    const start = (e) => { if(!e.target.closest('.hi-cal')) return; const p = e.touches[0]; x0 = p.clientX; y0 = p.clientY; t0 = Date.now(); };
    const end = (e) => {
      if(x0 == null) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - x0, dy = p.clientY - y0;
      x0 = null;
      if(Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - t0 < 700) calGo(dx < 0 ? 1 : -1);
    };
    w.addEventListener('touchstart', start, {passive: true});
    w.addEventListener('touchend', end, {passive: true});
    swipe = {w, start, end};
  }
  function unbindSwipe(){
    if(swipe){ swipe.w.removeEventListener('touchstart', swipe.start); swipe.w.removeEventListener('touchend', swipe.end); swipe = null; }
  }

  /* ------------------------------------------------------------------
     'history' route
     ------------------------------------------------------------------ */
  function bodyHtml(){ return view === 'cal' ? calHtml() : listHtml(); }
  function freshEmpty(){
    return `<div class="hi-fresh">
      <div class="hi-fresh-ic" aria-hidden="true">${ic('book')}</div>
      <h3>No workouts yet</h3>
      <p>Every workout you finish is kept here with its sets, records and notes.</p>
      <button class="btn primary" data-act="nav:tab" data-tab="train">${ic('play')}Start a workout</button>
      <button class="btn ghost hi-fresh-past" data-act="hi:add">${ic('calendar')}Log a past workout</button>
    </div>`;
  }
  function viewToggle(){
    const b = (v, icon, l) => `<button class="${view === v ? 'on' : ''}" data-act="hi:view"${attrs({v})} role="tab" aria-selected="${view === v}" aria-label="${l}">${ic(icon, 18)}</button>`;
    return `<div class="hi-vt" role="tablist" aria-label="Show the log as">${b('list', 'list', 'List')}${b('cal', 'calendar', 'Calendar')}</div>`;
  }
  function renderHistory(p){
    p = p || {};
    const prev = Router.mounted ? Router.mounted.name : null;   /* the route being left (render runs before mounted is updated) */
    if(prev !== 'session' && prev !== 'history') shown = PAGE;
    if(isKey(p.date)){
      view = 'cal';
      const k = p.date > today() ? today() : p.date;
      calMonth = D.monthStart(k); calSel = k;
    }
    const I = index();
    rendRev = Store.rev;
    const n = I.list.length;
    const add = `<button class="icon-btn filled hi-add" data-act="hi:add" aria-label="Log a past workout">${ic('plus')}</button>`;
    const head = UI.largeTitle('Progress', n ? nWorkouts(n) : 'Your training log', add) + `<div class="pg-segbar">${UI.hub('progress', 'history')}</div>`;
    if(!n) return `<div class="hi-root">${head}${freshEmpty()}</div>`;
    if(!calMonth) calMonth = D.monthStart(today());
    if(!calSel && view === 'cal') calSel = today();
    return `<div class="hi-root">${head}
      <div class="hi-top">
        ${viewToggle()}
        ${filterChips() || '<span class="hi-top-n">All workouts</span>'}
      </div>
      <div id="hi-body" class="hi-body">${bodyHtml()}</div></div>`;
  }
  /* month headings stick under the Progress strip when that strip is sticky (it is in the full app) */
  function setStick(){
    const root = $('#view .hi-root'), bar = $('#view .pg-segbar');
    if(!root) return;
    let px = 0;
    if(bar){ const cs = getComputedStyle(bar); if(cs.position === 'sticky') px = (parseFloat(cs.top) || 0) + bar.offsetHeight; }
    if(px > 0) root.style.setProperty('--hi-stick', Math.round(px - 1) + 'px'); else root.style.removeProperty('--hi-stick');
  }
  function mountHistory(root){
    setStick();
    if(view === 'list') startLazy();
    else {
      bindSwipe();
      const hs = $('.hi-heat .hm-scroll', root);
      if(hs) hs.scrollLeft = hs.scrollWidth;
    }
  }
  function unmountHistory(){ stopLazy(); unbindSwipe(); }
  function paintBody(){
    const b = $('#hi-body');
    if(!b){ Router.refresh(); return; }
    stopLazy(); unbindSwipe();
    b.innerHTML = bodyHtml();
    rendRev = Store.rev;
    b.classList.remove('hi-fade'); void b.offsetWidth; b.classList.add('hi-fade');
    mountHistory($('#view'));
  }

  Router.register('history', {tab:'history', render: renderHistory, mount: mountHistory, unmount: unmountHistory});

  /* ------------------------------------------------------------------
     'session' route — one workout in detail
     ------------------------------------------------------------------ */
  /* PR records of one session, each assigned to the exercise entry that holds its record set.
     ONE "PR" badge per exercise with a record — so the badges on this screen add up to
     Calc.sstats(s).prs, the number on the list card, the day sheet and the hero. */
  function prSetMap(s){
    const recs = (Calc.prMap().bySession[s.id] || []).filter(r => r && r.exId);
    const bySet = new Map(), byEntry = new Map(), badge = new Set(), exIds = new Set();
    recs.forEach(r => {
      if(r.set){ if(!bySet.has(r.set)) bySet.set(r.set, []); bySet.get(r.set).push(r.kind); }
      let i = r.set ? s.ex.findIndex(e => e.exId === r.exId && (e.sets || []).includes(r.set)) : -1;
      if(i < 0) i = s.ex.findIndex(e => e.exId === r.exId);
      if(i < 0) return;
      if(!byEntry.has(i)) byEntry.set(i, []);
      byEntry.get(i).push(r);
    });
    Array.from(byEntry.keys()).sort((a, b) => a - b).forEach(i => { const id = s.ex[i].exId; if(!exIds.has(id)){ exIds.add(id); badge.add(i); } });
    return {recs, bySet, byEntry, badge, n: exIds.size};
  }
  /* best working set of a weight × reps entry → {set, v (Est. 1RM kg)} | null */
  function e1Best(e){
    if(Ex.type(e.exId) !== 'wr') return null;
    const best = Calc.best(workSets(e, 'wr').filter(x => isNum(x.w) && x.w > 0), 'wr');
    const v = best ? Calc.e1rm(best.w, best.r) : 0;
    return v > 0 ? {set: best, v} : null;
  }
  /* "vs last time" → {dir: 1|0|-1, label, then, now, date} | {first:true} | null */
  function compare(s, e){
    const type = Ex.type(e.exId);
    const best = Calc.best(workSets(e, type), type);
    if(!best) return null;
    const last = Calc.last(e.exId, s.start, s.id);
    const lb = last ? Calc.best(last.sets.filter(x => Calc.valid(x, type)), type) : null;
    if(!lb) return {first: true};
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
        else label = sgn(pct) + F.n(Math.abs(pct * 100), 0) + '% ' + E1RM;
      } else {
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
      else { const dt = (best.t || 0) - (lb.t || 0); dir = dt === 0 ? 0 : (dt < 0 ? 1 : -1); label = dt === 0 ? 'Same' : (dt > 0 ? '+' : '−') + secShort(dt); }
    }
    return {dir, label, then: compactSet(lb, type), now: compactSet(best, type), date: last.date};
  }
  function prValue(r, type){
    switch(r.kind){
      case 'e1rm': return U.fmt(r.v);
      case 'weight': return r.set ? shortSet(r.set, type) : U.fmt(r.v);
      case 'reps': return (r.set && r.set.w) ? shortSet(r.set, type) : plural(r.v || 0, 'rep');
      case 'time': return F.clock(r.v || 0);
      case 'distance': return F.n(U.distDisp(r.v), 2) + ' ' + U.distLabel();
      default: return '';
    }
  }
  /* footer strip under an exercise: [Est. 1RM — tap explains it] | [vs last time] */
  function exFoot(s, e, i, e1, e1Pr){
    const c = compare(s, e);
    const cells = [];
    if(e1){
      cells.push(`<button class="hi-xf-c hi-xf-e1${e1Pr ? ' pr' : ''}" data-act="hi:e1rm"${attrs({sid: s.id, i})} aria-label="${esc(E1RM + ' ' + U.fmt(e1.v) + (e1Pr ? ', a new record' : '') + '. What is this?')}">
        <span class="hi-xf-l">${esc(E1RM)}${ic('info', 14, 'hi-xf-i')}</span>
        <span class="hi-xf-v num">${esc(U.fmt(e1.v))}${e1Pr ? ic('trophy', 14, 'hi-xf-tr') : ''}</span>
      </button>`);
    }
    if(c && c.first){
      cells.push(`<div class="hi-xf-c hi-xf-vs first"><span class="hi-xf-l">vs last time</span><span class="hi-xf-v">${ic('sparkle', 14)}<span>First time</span></span></div>`);
    } else if(c){
      const cls = c.dir > 0 ? 'up' : c.dir < 0 ? 'down' : 'flat';
      const arrow = c.dir > 0 ? ic('arrow-up') : c.dir < 0 ? ic('arrow-down') : ic('trend-flat');
      const when = c.date.slice(0, 4) === today().slice(0, 4) ? D.short(c.date) : D.fmt(c.date, {month:'short', day:'numeric', year:'numeric'});
      cells.push(`<div class="hi-xf-c hi-xf-vs"><span class="hi-xf-l"><span class="hi-xf-when">vs ${esc(when)}</span><span class="hi-delta ${cls}">${arrow}${esc(c.label)}</span></span><span class="hi-xf-v num"><span class="hi-xf-then">${esc(c.then)}</span>${ic('arrow-r', 12, 'hi-xf-arr')}<span>${esc(c.now)}</span></span></div>`);
    }
    return cells.length ? `<div class="hi-xf${cells.length > 1 ? ' two' : ''}">${cells.join('')}</div>` : '';
  }
  function setLabel(k, n){
    return k === 'n' ? `<span class="hi-sn num">${n}</span>` : `<span class="hi-sn k-${k}" title="${esc(KIND_NAME[k])}" aria-label="${esc(KIND_NAME[k])}">${KIND_BADGE[k]}</span>`;
  }
  function setRows(e, prm){
    const type = Ex.type(e.exId);
    let n = 0;
    const rows = (e.sets || []).map(x => {
      const k = ['w', 'd', 'f'].includes(x.k) ? x.k : 'n';
      if(k === 'n') n++;
      const kinds = prm.bySet.get(x) || [];
      const rpe = isNum(x.rpe) && x.rpe > 0 ? `<span class="hi-rpe num">@${esc(F.n(x.rpe, 1))}</span>` : '';
      const recTxt = kinds.length ? 'Record set: ' + kinds.map(q => PR_LABEL[q] || 'Record').join(', ') : '';
      const pr = kinds.length ? `<span class="hi-setpr" title="${esc(recTxt)}" role="img" aria-label="${esc(recTxt)}">${ic('trophy', 15)}</span>` : '';
      const valid = Calc.valid(x, type);
      return `<div class="hi-set${k !== 'n' ? ' k-' + k : ''}${kinds.length ? ' pr' : ''}">${setLabel(k, n)}<span class="hi-sv num${valid ? '' : ' faint'}">${esc(F.set(x, type))}${rpe}</span>${pr}</div>`;
    }).join('');
    return rows || '<div class="hi-set none"><span class="faint small">No sets</span></div>';
  }
  function exCard(s, e, i, prm){
    const def = Ex.get(e.exId);
    const missing = !!def.missing;
    const type = def.t || 'wr';
    const work = workSets(e, type);
    const vol = sum(work, x => Calc.setVol(x, type));
    const warmN = (e.sets || []).filter(x => !Calc.isWork(x)).length;
    const sub = [work.length ? plural(work.length, 'working set') : (warmN ? 'Warm-up only' : 'No sets logged')];
    if(vol > 0) sub.push(F.vol(vol));
    const prev = i > 0 ? s.ex[i - 1] : null;
    const linked = !!(e.link || (prev && prev.link));
    const recs = (prm.byEntry.get(i) || []).slice().sort((a, b) => (PR_ORDER[a.kind] == null ? 9 : PR_ORDER[a.kind]) - (PR_ORDER[b.kind] == null ? 9 : PR_ORDER[b.kind]));
    const e1 = missing ? null : e1Best(e);
    const e1Pr = !!e1 && recs.some(r => r.kind === 'e1rm');
    /* an Est. 1RM record is shown (gold) in the footer cell — the trophy line lists the others */
    const lineRecs = e1 ? recs.filter(r => r.kind !== 'e1rm') : recs;
    const prLine = lineRecs.length ? `<div class="hi-exprs">${ic('trophy')}<span>${lineRecs.map(r => `<span class="hi-nw">${esc(PR_LABEL[r.kind] || 'Record')} <b class="num">${esc(prValue(r, type))}</b></span>`).join('<i>·</i>')}</span></div>` : '';
    const tags = (missing ? `<span class="tag warn">Not in library</span>` : `<span class="tag">${esc(Ex.muscleName(def.m))}</span>`) + (linked ? `<span class="tag info">${ic('link')}Superset</span>` : '');
    const badge = prm.badge.has(i) ? UI.prBadge('PR') : '';
    const title = `<span class="hi-exn-row"><span class="hi-exn">${esc(exName(e.exId))}</span>${badge}</span>`;
    const head = missing
      ? `<div class="hi-exhd">${title}<span class="hi-exsub">${tags}<span class="mono xsmall faint ellipsis">${esc(e.exId)}</span></span></div>`
      : `<button class="hi-exhd" data-act="ex:open"${attrs({id: e.exId})}>${title}<span class="hi-exsub">${tags}<span class="num">${esc(sub.join(' · '))}</span></span>${ic('chev-r', 18, 'hi-exchev')}</button>`;
    return `<div class="card hi-exc${recs.length ? ' has-pr' : ''}">
      ${head}
      ${e.note ? `<div class="hi-exnote">${ic('note')}<span>${esc(e.note)}</span></div>` : ''}
      <div class="hi-sets">${setRows(e, prm)}</div>
      ${prLine}
      ${exFoot(s, e, i, e1, e1Pr)}
    </div>`;
  }
  function feelCard(s){
    const r = ratingOf(s);
    const imp = improvedList(s);
    const notes = String(s.notes || '').trim();
    if(!r && !imp.length && !notes){
      return `<button class="hi-feel empty" id="hi-feel" data-act="hi:feel">
        <span class="hi-feel-ic">${ic('smile')}</span>
        <span class="grow"><span class="hi-feel-t">How did it feel?</span><span class="hi-feel-s">Rating, what improved, notes</span></span>
        ${ic('plus', 20, 'hi-feel-go')}
      </button>`;
    }
    const f = FEELS.find(x => x.v === r);
    return `<button class="card hi-feel" id="hi-feel" data-act="hi:feel" aria-label="Edit rating, improvements and notes">
      <span class="hi-feel-top">
        <span class="hi-feel-emo${f ? '' : ' none'}">${f ? f.e : ic('smile')}</span>
        <span class="grow"><span class="hi-feel-t">${f ? 'Felt ' + esc(f.l.toLowerCase()) : 'Not rated'}</span><span class="hi-feel-s">${f ? esc(r + ' of 5') : 'Tap to rate how it felt'}</span></span>
        ${ic('edit', 18, 'hi-feel-go')}
      </span>
      ${imp.length ? `<span class="hi-imp"><span class="hi-imp-l">Improved</span>${imp.map(x => `<span class="tag success">${ic('check')}${esc(x)}</span>`).join('')}</span>` : ''}
      ${notes ? `<span class="hi-notes">${esc(notes)}</span>` : ''}
    </button>`;
  }
  function hero(s, x){
    const tr = timeRange(s);
    const t = tplOf(s);
    const cells = [];
    if(x.dur) cells.push({l:'Duration', v: F.dur(x.dur)});
    if(x.vol > 0){ const vp = volParts(x.vol); cells.push({l:'Volume', v: vp.v, u: vp.u}); }
    cells.push({l:'Sets', v: F.int(x.sets)});
    cells.push({l:'Reps', v: F.int(x.reps)});
    if(cells.length < 4) cells.push({l: x.exCount === 1 ? 'Exercise' : 'Exercises', v: F.int(x.exCount)});
    /* the date appears once on this screen — here (the header carries only the name) */
    const meta = [];
    meta.push(`<span class="hi-hm"><i class="hi-dot"></i>${esc(longDate(s.date))}</span>`);
    if(tr) meta.push(`<span class="hi-hm hi-hm2 num">${ic('clock', 14)}${esc(tr)}</span>`);
    else if(!s.legacyDay && !s.bonus && !isNum(s.end)) meta.push(`<span class="hi-hm hi-hm2">${ic('edit', 14)}Logged afterwards</span>`);
    const chips = [];
    /* x.prs = exercises with a record = the PR badges below = the list card's badge */
    if(x.prs > 0) chips.push(`<span class="hi-prpill">${ic('trophy')}${esc(x.prs === 1 ? '1 new PR' : x.prs + ' new PRs')}</span>`);
    if(isHome(s)) chips.push(homeTag());
    if(s.bonus) chips.push(`<span class="tag hi-tag-rest">${ic('zzz')}Rest-day${S.settings.bonusCounts ? '' : ' · not counted in the weekly target'}</span>`);
    if(t && norm(t.name) !== norm(sName(s))) chips.push(`<span class="tag">${ic('list')}${esc(t.name)}</span>`);
    if(isNum(s.bw) && s.bw > 0) chips.push(`<span class="tag">${ic('scale')}Body ${esc(U.fmt(s.bw))}</span>`);
    return `<section class="hi-hero" style="--rc:${colorOf(s)}">
      <div class="hi-hero-meta">${meta.join('')}</div>
      <div class="hi-hstats c${cells.length}">${cells.map(c => `<div class="hi-hs"><div class="hi-hsv num">${esc(c.v)}${c.u ? `<small>${esc(c.u)}</small>` : ''}</div><div class="hi-hsl">${esc(c.l)}</div></div>`).join('')}</div>
      ${chips.length ? `<div class="hi-hero-tags">${chips.join('')}</div>` : ''}
    </section>`;
  }
  function renderSession(p){
    p = p || {};
    const s = p.id ? Calc.getSession(p.id) : null;
    rendRev = Store.rev;
    if(!s){
      return UI.hdr({title:'Workout', back:true}) + UI.empty({icon:'history', title:'Workout not found', text:'It may have been deleted. Your other workouts are in the log.', cta:{label:'Open the log', act:'nav:tab', data:{tab:'history'}}});
    }
    let x;
    try{ x = Calc.sstats(s); }catch(e){ logError(e, 'hi.sstats'); x = {vol:0, sets:0, reps:0, exCount: s.ex.length, dur:null, prs:0}; }
    const prm = prSetMap(s);
    const editing = !!(S.active && S.active.editingId === s.id);
    const actions = `<button class="icon-btn" data-act="hi:more"${attrs({id: s.id})} aria-label="More options">${ic('more')}</button>`;
    return `${UI.hdr({title: sName(s), back: true, actions})}
      <div class="hi-sess">
        ${editing ? `<button class="hi-editing" data-act="app:resume">${ic('edit')}<span class="grow">You’re editing this workout</span><span class="link-btn">Resume</span></button>` : ''}
        ${hero(s, x)}
        ${feelCard(s)}
        <div class="section">
          ${UI.sectionHd(s.ex.length === 1 ? '1 exercise' : s.ex.length + ' exercises')}
          ${s.ex.length ? `<div class="hi-exlist">${s.ex.map((e, i) => exCard(s, e, i, prm)).join('')}</div>` : `<div class="card">${UI.empty({icon:'dumbbell', title:'No exercises logged', text:'Edit this workout to add what you did.'})}</div>`}
        </div>
        <div class="btn-row hi-sess-ft">
          <button class="btn" data-act="hi:edit"${attrs({id: s.id})}>${ic('edit')}Edit</button>
          <button class="btn tinted" data-act="hi:repeat"${attrs({id: s.id})}>${ic('repeat')}Repeat</button>
        </div>
      </div>`;
  }
  Router.register('session', {tab:'history', render: renderSession});

  /* ------------------------------------------------------------------
     Est. 1RM explainer — tapped from an exercise footer. Explains the term once,
     in plain words, and lists the estimate for every working set (for the curious).
     ------------------------------------------------------------------ */
  function openE1(sid, i){
    const s = Calc.getSession(sid); if(!s) return;
    const e = s.ex[i]; if(!e) return;
    const b = e1Best(e); if(!b) return;
    let n = 0, many = false;
    const rows = (e.sets || []).map(x => {
      const k = ['w', 'd', 'f'].includes(x.k) ? x.k : 'n';
      if(k === 'n') n++;
      if(!Calc.isWork(x) || !Calc.valid(x, 'wr') || !(isNum(x.w) && x.w > 0)) return '';
      if(x.r > 12) many = true;
      const best = x === b.set;
      return `<div class="hi-e1r${best ? ' best' : ''}">${setLabel(k, n)}<span class="hi-e1r-s num">${esc(F.set(x, 'wr'))}</span>${best ? `<span class="hi-e1r-b">Best</span>` : ''}<span class="hi-e1r-v num">${esc(U.fmt(Calc.e1rm(x.w, x.r)))}</span></div>`;
    }).join('');
    const vp = U.fmt(b.v), sp = vp.lastIndexOf(' ');
    const body = `<div class="hi-e1h">
        <div class="hi-e1h-v num">${esc(vp.slice(0, sp))}<small>${esc(vp.slice(sp + 1))}</small></div>
        <div class="hi-e1h-s">${esc(exName(e.exId))} · from ${esc(F.set(b.set, 'wr'))}</div>
      </div>
      <p class="hi-e1p"><b>${esc(E1RM)}</b> is your estimated one-rep max: the most you could likely lift for a single rep, worked out from a set you did. It makes sets with different weights and reps easy to compare, without testing a real max.</p>
      ${rows ? `<div class="hi-fsub">Each working set</div><div class="hi-e1list">${rows}</div>` : ''}
      <p class="hi-e1note">${ic('info', 14)}<span>Epley formula: weight × (1 + reps ÷ 30).${many ? ' Less accurate above 12 reps. Sets of 3–10 give the best estimate.' : ' Most accurate for sets of 12 reps or fewer.'}</span></p>`;
    UI.sheet({title: E1RM, cls:'hi-e1sheet', body, footer:`<button class="btn primary block" data-act="ui:close">Got it</button>`});
  }

  /* ------------------------------------------------------------------
     "How it felt" sheet (rating · improved · notes) — patches the saved session
     ------------------------------------------------------------------ */
  function feelBody(s){
    const r = ratingOf(s);
    const have = improvedList(s);
    const haveN = new Set(have.map(norm));
    const known = new Set(IMPROVED.map(o => norm(o.v)));
    const extras = [];
    have.forEach(v => { if(!known.has(norm(v)) && !extras.some(y => norm(y) === norm(v))) extras.push(v); });
    const chip = (v, icon, on) => `<button class="chip hi-ichip${on ? ' on' : ''}" data-act="hi:fImp"${attrs({v})} aria-pressed="${on}">${icon ? ic(icon) : ''}${esc(v)}</button>`;
    return `<div class="hi-feels" role="radiogroup" aria-label="How did it feel?">${FEELS.map(f => `
        <button class="hi-fb${f.v === r ? ' on' : ''}" data-act="hi:fRate"${attrs({v: f.v})} role="radio" aria-checked="${f.v === r}" aria-label="${esc(f.l)}"><span class="hi-fe">${f.e}</span><span class="hi-fl">${esc(f.l)}</span></button>`).join('')}
      </div>
      <p class="hi-fcap" id="hi-fcap">${capText(r)}</p>
      <div class="hi-fsub">What improved?</div>
      <div class="chips wrap-chips hi-ichips">${IMPROVED.map(o => chip(o.v, o.icon, haveN.has(norm(o.v)))).join('')}${extras.map(v => chip(v, 'check', true)).join('')}</div>
      <label class="hi-fsub" for="hi-notes">Notes</label>
      <textarea id="hi-notes" class="input hi-ntxt" data-input="hi:fNotes" maxlength="2000" rows="4" placeholder="Energy, sleep, anything to remember next time…">${esc(s.notes || '')}</textarea>
      <div class="hi-fsaved">${ic('check')}Changes save automatically</div>`;
  }
  function capText(r){ const f = FEELS.find(x => x.v === r); return f ? 'Rated <b>' + esc(f.l) + '</b> · tap again to clear' : 'Optional. It helps to spot good and bad days.'; }
  function openFeel(id){
    const s = Calc.getSession(id); if(!s) return;
    feel = {sid: id, dirty: false};
    UI.sheet({title:'How it felt', cls:'hi-fsheet', body: feelBody(s),
      footer:`<button class="btn primary block" data-act="ui:close">Done</button>`,
      onClose: () => {
        if(feel && feel.dirty) notesCommit.flush();
        feel = null;
        const ss = Calc.getSession(id);
        const el = $('#hi-feel');
        if(ss && el && Router.cur().name === 'session'){ el.outerHTML = feelCard(ss); rendRev = Store.rev; }
      }});
  }
  const feelSession = () => (feel ? Calc.getSession(feel.sid) : null);

  /* ------------------------------------------------------------------
     log a past workout (date → routine → Workout.start)
     ------------------------------------------------------------------ */
  async function logPast(date){
    if(!date){
      const v = await UI.prompt({title:'Log a past workout', msg:'Which day did you train?', type:'date', value: D.add(today(), -1), ok:'Continue'});
      if(v == null) return;
      date = String(v).trim();
    }
    if(!isKey(date)){ UI.toast('Pick a valid date', {type:'err'}); return; }
    if(date > today()){ UI.toast('That day hasn’t happened yet', {type:'err'}); return; }
    const all = Tpl.all().filter(t => Array.isArray(t.ex) && t.ex.length);
    let tplId = null;
    if(all.length){
      const sched = Plan.mode() === 'week' ? Plan.tplForDow(D.dow(date)) : null;
      const ordered = sched && all.includes(sched) ? [sched].concat(all.filter(t => t !== sched)) : all;
      const pick = await UI.choose({title: D.long(date), options: ordered.map(t => ({value: t.id, label: t.name, sub: t === sched ? 'Planned for that day' : (t.light ? 'Rest-day routine' : Tpl.summary(t)), icon: t === sched ? 'calendar-check' : (t.light ? 'zzz' : 'dumbbell')}))
        .concat([{value:'', label:'Empty workout', sub:'Add exercises as you go', icon:'plus'}]), value: sched ? sched.id : undefined});
      if(pick === undefined) return;
      tplId = pick || null;
    }
    Workout.start(tplId ? {date, tplId} : {date});
  }

  /* ------------------------------------------------------------------
     session actions
     ------------------------------------------------------------------ */
  function shareText(s){
    const x = Calc.sstats(s);
    const lines = [sName(s) + ' — ' + D.full(s.date)];
    const bits = [];
    if(x.dur) bits.push(F.dur(x.dur));
    if(x.vol > 0) bits.push(F.vol(x.vol));
    bits.push(plural(x.sets, 'set'));
    if(x.prs) bits.push(plural(x.prs, 'PR'));
    lines.push(bits.join(' · '), '');
    s.ex.forEach(e => {
      const type = Ex.type(e.exId);
      const sets = workSets(e, type);
      if(sets.length) lines.push(exName(e.exId) + ': ' + F.setsShort(sets, type));
    });
    const imp = improvedList(s);
    if(imp.length) lines.push('', 'Improved: ' + imp.join(', '));
    if(String(s.notes || '').trim()) lines.push('', 'Notes: ' + String(s.notes).trim());
    lines.push('', 'Logged with ' + APP_NAME);
    return lines.join('\n');
  }
  async function share(id){
    const s = Calc.getSession(id); if(!s) return;
    let r = false;
    try{ r = await ShareCard.session(id); }catch(e){ logError(e, 'hi.share'); r = false; }
    if(r === false) await Files.shareText(shareText(s), sName(s));
  }
  async function saveAsRoutine(id){
    const s = Calc.getSession(id); if(!s) return;
    const rows = s.ex.filter(e => Ex.exists(e.exId)).map(e => {
      const type = Ex.type(e.exId);
      const work = (e.sets || []).filter(x => Calc.isWork(x));
      const reps = work.map(x => x.r).filter(r => isNum(r) && r > 0);
      const repType = type === 'wr' || type === 'bw';
      return {exId: e.exId, sets: clamp(work.length || (e.sets || []).length || 3, 1, 20),
        lo: repType && reps.length ? Math.min(...reps) : null, hi: repType && reps.length ? Math.max(...reps) : null,
        rest: null, note: '', link: false};
    });
    if(!rows.length){ UI.toast('No exercises to save', {type:'err'}); return; }
    const exists = Tpl.all().some(t => norm(t.name) === norm(sName(s)));
    const v = await UI.prompt({title:'Save as routine', msg:'Creates a routine with ' + plural(rows.length, 'exercise') + ' and today’s set counts and rep ranges.', value: exists ? sName(s) + ' (copy)' : sName(s), placeholder:'Routine name', ok:'Save routine', maxlength: 60});
    if(v == null) return;
    const name = String(v).trim().slice(0, 60) || sName(s);
    const t = Tpl.create(name, rows);
    haptic(10);
    UI.toast('Routine saved', {type:'ok', action:{label:'View', fn: () => { if(Tpl.get(t.id)) Router.go('routine', {id: t.id}); }}});
  }
  async function del(id){
    const s = Calc.getSession(id); if(!s) return;
    if(S.active && S.active.editingId === id){ UI.toast('Finish or discard the edit in progress first', {type:'err'}); return; }
    const ok = await UI.confirm({danger:true, title:'Delete this workout?', msg: sName(s) + ' on ' + D.full(s.date) + ' will be removed from your history, records and stats.', ok:'Delete workout', cancel:'Keep it'});
    if(!ok) return;
    const i = S.sessions.findIndex(x => x.id === id);
    if(i < 0) return;
    const removed = S.sessions.splice(i, 1)[0];
    suppressRefresh = true;
    try{ Store.commit(); } finally { suppressRefresh = false; }
    if(Router.cur() && Router.cur().name === 'session') Router.back();
    haptic(12);
    UI.toast('Workout deleted', {action:{label:'Undo', fn: () => {
      if(Calc.getSession(removed.id)) return;
      S.sessions.splice(Math.min(i, S.sessions.length), 0, removed);
      Store.commit();
      UI.toast('Workout restored', {type:'ok'});
    }}});
  }
  async function more(id){
    const s = Calc.getSession(id); if(!s) return;
    const v = await UI.choose({title: sName(s), options: [
      {value:'edit', label:'Edit workout', sub:'Change sets, exercises or notes', icon:'edit'},
      {value:'repeat', label:'Repeat this workout', sub:'Start a new one with the same exercises', icon:'repeat'},
      {value:'routine', label:'Save as routine', sub:'Reuse this exact workout later', icon:'layers'},
      {value:'share', label:'Share', sub:'Summary image or text', icon:'share'},
      {value:'delete', label:'Delete workout', icon:'trash', danger:true},
    ]});
    if(v === 'edit') Workout.edit(id);
    else if(v === 'repeat') Workout.start({fromSession: id});
    else if(v === 'routine') await saveAsRoutine(id);
    else if(v === 'share') await share(id);
    else if(v === 'delete') await del(id);
  }

  /* ------------------------------------------------------------------
     HistoryUI.day — sheet with one day's sessions
     ------------------------------------------------------------------ */
  function dayRow(s){
    const x = index().st.get(s.id) || Calc.sstats(s);
    const bits = [];
    if(hasTime(s)) bits.push(D.time(s.start));
    if(x.dur) bits.push(F.dur(x.dur));
    if(x.vol > 0) bits.push(F.vol(x.vol));
    bits.push(plural(x.sets, 'set'));
    return `<button class="hi-drow" data-act="hi:open"${attrs({id: s.id})} style="--rc:${colorOf(s)}">
      <span class="hi-drow-ic">${ic(s.bonus ? 'zzz' : 'dumbbell')}</span>
      <span class="hi-drow-m"><span class="hi-drow-tl"><span class="hi-drow-t">${esc(sName(s))}</span>${x.prs || isHome(s) ? `<span class="hi-drow-tags">${x.prs ? UI.prBadge(x.prs === 1 ? 'PR' : x.prs + ' PRs') : ''}${isHome(s) ? homeTag() : ''}</span>` : ''}</span><span class="hi-drow-s num"><span class="hi-bits">${bits.map(b => `<span>${esc(b)}</span>`).join('')}</span></span></span>
      ${ic('chev-r', 18, 'hi-drow-chev')}
    </button>`;
  }

  /* ------------------------------------------------------------------
     monthly recap — HistoryUI.recap(key). One sheet, built from big stat
     tiles out of Insights.month(key); arrows step month by month between
     the first month with a workout and the running month.
     ------------------------------------------------------------------ */
  const monthOf = (k) => D.monthStart(isKey(k) ? k : today());
  function recapRange(){
    const ms = Insights.months() || [];
    const cur = D.monthStart(today());
    return {first: ms.length ? ms[ms.length - 1] : cur, last: ms.length && ms[0] > cur ? ms[0] : cur};
  }
  const mName = (k) => D.fmt(k, {month:'long'});
  /* units in a duration / volume string get the small unit style: "21h 05m" → 21<small>h</small> 05<small>m</small> */
  const bigNum = (txt) => esc(txt).replace(/([0-9])\s?([a-zA-Z]+)/g, '$1<small>$2</small>');
  /* a difference in words a person would use; "more" gets the accent, "fewer / less" stays neutral */
  function versus(d, amount, ref, less){
    const r = `<span class="hi-nw">${esc(ref)}</span>`;
    if(d > 0) return `<span class="hi-rc-up">${ic('arrow-up', 12)}${esc(amount)} more</span> than ${r}`;
    if(d < 0) return `${esc(amount)} ${less} than ${r}`;
    return `Same as ${r}`;
  }
  function recapTiles(m){
    const p = m.prev, ps = p ? (m.partial && p.same ? p.same : p) : null;
    /* a month still running is compared with the same days of the month before: "Nov 1–23" */
    const ref = p ? (m.partial && p.same ? D.fmt(p.key, {month:'short'}) + ' 1–' + (+p.same.to.slice(8)) : mName(p.key)) : '';
    const firstMonth = m.key === recapRange().first;
    const sub = (d, amount, less) => ps ? versus(d, amount, ref, less) : '';
    const tiles = [];
    const dW = ps ? m.workouts - ps.workouts : 0;
    tiles.push({l: m.workouts === 1 ? 'Workout' : 'Workouts', v: esc(F.int(m.workouts)), s: ps ? sub(dW, F.int(Math.abs(dW)), 'fewer') : (firstMonth ? 'First month in the log' : '')});
    if(m.dur > 0){
      const dD = ps && ps.dur > 0 ? Math.round((m.dur - ps.dur) / 60) * 60 : 0;
      tiles.push({l:'Time', v: bigNum(F.dur(m.dur)), s: ps && ps.dur > 0 ? sub(dD, F.dur(Math.abs(dD)), 'less') : ''});
    } else {
      const dS = ps ? m.sets - ps.sets : 0;
      tiles.push({l: m.sets === 1 ? 'Set' : 'Sets', v: esc(F.int(m.sets)), s: sub(dS, F.int(Math.abs(dS)), 'fewer')});
    }
    const vp = volParts(m.vol);
    const dV = ps ? m.vol - ps.vol : 0;
    const same = ps ? F.vol(Math.abs(dV)) === F.vol(0) || Math.abs(dV) < 0.5 : true;
    tiles.push({l:'Volume', v: m.vol > 0 ? esc(vp.v) + (vp.u ? `<small>${esc(vp.u)}</small>` : '') : esc(F.int(m.reps)) + '<small>reps</small>',
      s: m.vol > 0 && ps && ps.vol > 0 ? sub(same ? 0 : dV, F.vol(Math.abs(dV)), 'less') : ''});
    const dR = ps ? m.prCount - ps.prs : 0;
    tiles.push({l: m.prCount === 1 ? 'Record' : 'Records', v: esc(F.int(m.prCount)), cls: m.prCount > 0 ? ' sun' : '', s: ps && (m.prCount || ps.prs) ? sub(dR, F.int(Math.abs(dR)), 'fewer') : ''});
    return `<div class="hi-rc-tiles">${tiles.map(t => `<div class="hi-rc-tile${t.cls || ''}"><div class="hi-rc-l">${esc(t.l)}</div><div class="hi-rc-v num">${t.v}</div>${t.s ? `<div class="hi-rc-s">${t.s}</div>` : ''}</div>`).join('')}</div>`;
  }
  function recapFacts(m){
    const bits = [plural(m.days, 'day') + ' trained'];
    if(m.dur > 0) bits.push(plural(m.sets, 'set'));
    if(m.light > 0) bits.push(plural(m.light, 'rest-day session'));
    if(m.home > 0) bits.push(m.home + ' at home');
    return `<div class="hi-rc-facts num">${bits.map(b => `<span class="tag">${esc(b)}</span>`).join('')}</div>`;
  }
  function recapMuscles(m){
    const ids = Object.keys(m.muscles || {}).filter(k => BodyMap.has(k) && m.muscles[k] > 0);
    if(!ids.length || !m.top.length) return '';
    const max = Math.max(...ids.map(k => m.muscles[k]));
    const vals = {};
    ids.forEach(k => { vals[k] = m.muscles[k] / max; });
    const topMax = m.top[0].sets || 1;
    const sets = (x) => F.n(x, x % 1 ? 1 : 0);
    return `<section class="hi-rc-sec">
      <h4 class="hi-rc-h">Muscles<span>hard sets</span></h4>
      <div class="hi-rc-card hi-rc-mus">
        <div class="hi-rc-fig">${BodyMap.svg(vals, {h: 172, label: 'Muscles trained in ' + m.label})}${BodyMap.legend('Fewer sets', 'More')}</div>
        <div class="hi-rc-top">${m.top.map(t => `<div class="hi-rc-m"><span class="hi-rc-mn">${esc(Ex.muscleName(t.m))}</span><span class="hi-rc-mv num">${esc(sets(t.sets))}</span><span class="hi-rc-mb"><i style="width:${clamp(Math.round(t.sets / topMax * 100), 4, 100)}%"></i></span></div>`).join('')}</div>
      </div>
    </section>`;
  }
  /* records of the month, one row per lift: its newest record of each kind */
  function recapRecords(m, all){
    const by = new Map();
    (m.prs || []).forEach(r => {
      if(!r || !r.exId) return;
      let g = by.get(r.exId);
      if(!g){ g = {exId: r.exId, date: r.date, sid: r.sid, kinds: {}}; by.set(r.exId, g); }
      if(!g.kinds[r.kind]) g.kinds[r.kind] = r;
    });
    const rows = Array.from(by.values());
    if(!rows.length) return '';
    const row = (g) => {
      const type = Ex.type(g.exId);
      const recs = Object.keys(g.kinds).map(k => g.kinds[k]).sort((a, b) => (PR_ORDER[a.kind] == null ? 9 : PR_ORDER[a.kind]) - (PR_ORDER[b.kind] == null ? 9 : PR_ORDER[b.kind])).slice(0, 2);
      return `<button class="hi-rc-rec" data-act="hi:open"${attrs({id: g.sid})}>
        <span class="hi-rc-rec-ic">${ic('trophy', 16)}</span>
        <span class="hi-rc-rec-m"><span class="hi-rc-rec-n">${esc(exName(g.exId))}</span><span class="hi-rc-rec-s num">${recs.map(r => `<span class="hi-nw">${esc(PR_LABEL[r.kind] || 'Record')} <b>${esc(prValue(r, type))}</b></span>`).join('')}</span></span>
        <span class="hi-rc-rec-d num">${esc(D.short(g.date))}</span>
      </button>`;
    };
    const shownRows = all ? rows : rows.slice(0, RECAP_RECS);
    const rest = rows.length - shownRows.length;
    return `<section class="hi-rc-sec">
      <h4 class="hi-rc-h">Records<span>${esc(plural(rows.length, 'lift'))}</span></h4>
      <div class="hi-rc-card hi-rc-recs">${shownRows.map(row).join('')}${rest > 0 ? `<button class="hi-rc-all" data-act="hi:rcAll">Show all ${rows.length}${ic('chev-d', 16)}</button>` : ''}</div>
    </section>`;
  }
  function liftGain(l){
    return l.unit === 'kg'
      ? {from: U.fmt(l.from), to: U.fmt(l.to), what: E1RM}
      : {from: F.int(Math.round(l.from)), to: plural(Math.round(l.to), 'rep'), what: 'Best set'};
  }
  const pctTxt = (l) => '+' + F.n(l.pct * 100, l.pct < 0.1 ? 1 : 0).replace(/\.0$/, '') + '%';
  function recapBest(m){
    const b = m.best;
    if(!b) return '';
    const g = liftGain(b);
    const others = (m.lifts || []).slice(1, 4);
    return `<section class="hi-rc-sec">
      <h4 class="hi-rc-h">Biggest improvement</h4>
      <div class="hi-rc-card hi-rc-best">
        <div class="hi-rc-best-n">${esc(exName(b.exId))}</div>
        <div class="hi-rc-best-v num"><span class="hi-rc-from">${esc(g.from)}</span>${ic('arrow-r', 18)}<span class="hi-rc-to">${esc(g.to)}</span><span class="hi-rc-pct">${esc(pctTxt(b))}</span></div>
        <div class="hi-rc-best-s">${esc(g.what)} · ${esc(plural(b.sessions, 'session'))} this month</div>
        ${others.length ? `<div class="hi-rc-also">${others.map(l => `<div class="hi-rc-al"><span class="ellipsis">${esc(exName(l.exId))}</span><span class="num">${esc(pctTxt(l))}</span></div>`).join('')}</div>` : ''}
      </div>
    </section>`;
  }
  /* the one forest element of the Log: the trees that grew in the month's weeks */
  function recapWeeks(m){
    const ws = (m.weeks || []).filter(w => w && isKey(w.key) && w.key <= today());   /* weeks that have begun */
    if(!ws.length) return '';
    const size = [0, 15, 21, 28, 36];
    const col = (w) => {
      const st = clamp(parseInt(w.stage, 10) || 0, 0, 4);
      const name = st ? (w.stageName || Grove.STAGE_NAMES[st]) : (w.current ? 'Not yet' : Grove.STAGE_NAMES[0]);
      const range = D.fmt(w.key, {month:'short', day:'numeric'});
      const label = (w.current ? 'This week' : 'Week of ' + range) + ': ' + name + ', ' + plural(w.count || 0, 'workout');
      return `<div class="hi-rc-wk s${st}${w.current ? ' cur' : ''}" role="img" aria-label="${esc(label)}">
        <span class="hi-rc-tree">${st ? ic(st === 1 ? 'sprout' : 'tree', size[st]) : '<i></i>'}</span>
        <span class="hi-rc-wn">${esc(name)}</span>
        <span class="hi-rc-wd num">${esc(w.current ? 'This week' : range)}</span>
      </div>`;
    };
    return `<section class="hi-rc-sec">
      <h4 class="hi-rc-h">Weeks<span>one tree for each</span></h4>
      <div class="hi-rc-card hi-rc-weeks n${ws.length}">${ws.map(col).join('')}</div>
    </section>`;
  }
  function recapLead(m){
    const days = plural(m.days, 'day');
    if(m.partial){
      const left = D.daysInMonth(m.key) - (+today().slice(8));
      return `<div class="hi-rc-lead"><span class="hi-rc-run">${ic('clock', 13)}Still running${left > 0 ? ' · ' + esc(plural(left, 'day')) + ' left' : ''}</span><p>${esc(mName(m.key))} so far: you trained on ${esc(days)}.</p></div>`;
    }
    return `<div class="hi-rc-lead"><p>You trained on ${esc(days)} in ${esc(mName(m.key))}.</p></div>`;
  }
  function recapBody(key, all){
    const m = Insights.month(key);
    if(!m){
      const cur = key === D.monthStart(today());
      return UI.empty({icon:'calendar', title: cur ? 'Nothing logged yet this month' : 'Nothing logged in ' + D.monthName(key, true), text: cur ? 'The recap fills in with your first workout of the month.' : 'Months with a workout get a recap here.'});
    }
    return `<div class="hi-rc">${recapLead(m)}${recapTiles(m)}${recapFacts(m)}${recapMuscles(m)}${recapRecords(m, all)}${recapBest(m)}${recapWeeks(m)}</div>`;
  }
  function recapText(m){
    const head = [nWorkouts(m.workouts)];
    if(m.dur > 0) head.push(F.dur(m.dur));
    if(m.vol > 0) head.push(F.vol(m.vol));
    if(m.prCount > 0) head.push(plural(m.prCount, 'record'));
    const lines = [m.label + (m.partial ? ' so far' : ''), head.join(' · ')];
    if(m.top && m.top.length) lines.push('Most trained: ' + m.top.slice(0, 3).map(t => Ex.muscleName(t.m)).join(', '));
    if(m.best){ const g = liftGain(m.best); lines.push('Biggest improvement: ' + exName(m.best.exId) + ', ' + g.from + ' → ' + g.to + ' (' + pctTxt(m.best) + ')'); }
    lines.push('', 'Logged with ' + APP_NAME);
    return lines.join('\n');
  }
  function recapPaint(){
    if(!recap) return;
    const sh = recap.sheet, r = recapRange();
    const has = !!Insights.month(recap.key);
    sh.setTitle(D.monthName(recap.key, true));
    sh.set(recapBody(recap.key, recap.all));
    sh.setFooter(has ? `<button class="btn tinted block" data-act="hi:rcShare">${ic('share')}Share as text</button>` : '');
    const prev = $('[data-act="hi:rcNav"][data-d="-1"]', sh.el), next = $('[data-act="hi:rcNav"][data-d="1"]', sh.el);
    if(prev) prev.disabled = recap.key <= r.first;
    if(next) next.disabled = recap.key >= r.last;
  }
  function openRecap(key){
    const k = monthOf(key);
    if(recap){ recap.key = k; recap.all = false; recapPaint(); recap.sheet.body.scrollTop = 0; return; }
    const nav = `<div class="hi-rc-nav"><button class="icon-btn sm" data-act="hi:rcNav" data-d="-1" aria-label="Previous month">${ic('chev-l')}</button><button class="icon-btn sm" data-act="hi:rcNav" data-d="1" aria-label="Next month">${ic('chev-r')}</button></div>`;
    recap = {key: k, all: false, sheet: null};
    recap.sheet = UI.sheet({title: D.monthName(k, true), cls:'hi-rc-sheet', full: true, headerRight: nav, body: '', footer: ' ', onClose: () => { recap = null; }});
    recapPaint();
  }
  Object.assign(HistoryUI, {
    recap(key){ try{ openRecap(key); }catch(e){ logError(e, 'hi.recap'); recap = null; } },
    day(dateKey){
      if(!isKey(dateKey)) return;
      const ss = allOnDate(dateKey);
      const past = dateKey <= today();
      let body;
      if(ss.length){
        body = `<div class="hi-dlist">${ss.map(dayRow).join('')}</div>
          ${past ? `<button class="btn ghost block hi-dmore" data-act="hi:logDay"${attrs({date: dateKey})}>${ic('plus')}Log another workout</button>` : ''}`;
      } else if(past){
        body = `<div class="hi-dempty">${restState(dateKey)}</div>`;
      } else {
        body = `<div class="hi-dempty">${restState(dateKey)}</div>`;
      }
      daySheet = UI.sheet({title: D.full(dateKey), cls:'hi-daysheet', body, onClose: () => { daySheet = null; }});
    },
  });

  /* ------------------------------------------------------------------
     keep screens fresh when data changes elsewhere (never while typing)
     ------------------------------------------------------------------ */
  function scheduleRefresh(){
    if(refreshTimer) return;
    const check = () => {
      refreshTimer = null;
      const c = Router.cur();
      if(!c || (c.name !== 'history' && c.name !== 'session')) return;
      if(Store.rev === rendRev) return;
      if(Router.overlays().length || document.querySelector('.celebrate')){ refreshTimer = setTimeout(check, 350); return; }
      const ae = document.activeElement;
      if(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && $('#view').contains(ae)){ refreshTimer = setTimeout(check, 600); return; }
      Router.refresh();
    };
    refreshTimer = setTimeout(check, 30);
  }
  Store.on(() => { if(!suppressRefresh) scheduleRefresh(); });

  /* ------------------------------------------------------------------
     actions
     ------------------------------------------------------------------ */
  Act.on({
    'hi:view': (el) => {
      const v = el.dataset.v === 'cal' ? 'cal' : 'list';
      if(v === view) return;
      view = v;
      if(view === 'cal'){ if(!calMonth) calMonth = D.monthStart(today()); if(!calSel) calSel = today(); }
      $$('#view .hi-vt button').forEach(b => { const on = b.dataset.v === view; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
      haptic(6);
      paintBody();
    },
    'hi:filter': (el) => {
      const v = el.dataset.v || 'all';
      filter = (v === filter && v !== 'all') ? 'all' : v;
      shown = PAGE;
      $$('#hi-chips .hi-fchip').forEach(b => { const on = b.dataset.v === filter; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      const row = $('#hi-chips'), onChip = $('#hi-chips .hi-fchip.on');
      if(row && onChip){ const left = onChip.offsetLeft - (row.clientWidth - onChip.offsetWidth) / 2; try{ row.scrollTo({left: Math.max(0, left), behavior: 'smooth'}); }catch(e){ row.scrollLeft = Math.max(0, left); } }
      if(view === 'cal' && calMonth && !calSel) calSel = defaultSel(calMonth);
      haptic(6);
      paintBody();
      const top = $('#view .hi-top');
      if(top && top.getBoundingClientRect().top < 0) window.scrollTo({top: Math.max(0, window.scrollY + top.getBoundingClientRect().top - 60), behavior: 'smooth'});
    },
    'hi:open': (el) => { if(el.dataset.id) Router.go('session', {id: el.dataset.id}); },
    'hi:add': () => logPast(null),
    'hi:logDay': (el) => { const d = el.dataset.date; if(daySheet && el.closest('.hi-daysheet')) daySheet.close(); logPast(d); },
    'hi:calNav': (el) => calGo(parseInt(el.dataset.d, 10) || 0),
    'hi:calToday': () => { const t = today(); const dir = D.monthStart(t) > calMonth ? 1 : -1; calMonth = D.monthStart(t); calSel = t; paintCal(dir); },
    'hi:day': (el) => {
      const k = el.dataset.date; if(!isKey(k)) return;
      const m = D.monthStart(k);
      const dir = m > calMonth ? 1 : m < calMonth ? -1 : 0;
      if(m > D.monthStart(today())) return;
      calMonth = m; calSel = k;
      haptic(5);
      paintCal(dir);
    },
    'hi:heat': (el) => HistoryUI.day(el.dataset.date),
    'hi:recap': (el) => HistoryUI.recap(el.dataset.key),
    'hi:rcNav': (el) => {
      if(!recap) return;
      const r = recapRange(), next = D.addMonths(recap.key, parseInt(el.dataset.d, 10) || 0);
      if(next < r.first || next > r.last || next === recap.key) return;
      recap.key = next; recap.all = false;
      haptic(6);
      recapPaint();
      recap.sheet.body.scrollTop = 0;
      const b = $('.hi-rc', recap.sheet.body);
      if(b) b.classList.add('hi-fade');
    },
    'hi:rcAll': () => {
      if(!recap) return;
      const m = Insights.month(recap.key); if(!m) return;
      recap.all = true;
      const sec = $('.hi-rc-recs', recap.sheet.body);
      if(sec){ const tmp = document.createElement('div'); tmp.innerHTML = recapRecords(m, true); sec.parentNode.replaceWith(tmp.firstElementChild); }
    },
    'hi:rcShare': async () => {
      if(!recap) return;
      const m = Insights.month(recap.key); if(!m) return;
      await Files.shareText(recapText(m), m.label);
    },
    'hi:more': (el) => more(el.dataset.id),
    'hi:edit': (el) => Workout.edit(el.dataset.id),
    'hi:repeat': (el) => Workout.start({fromSession: el.dataset.id}),
    'hi:e1rm': (el) => openE1(el.dataset.sid, parseInt(el.dataset.i, 10) || 0),
    'hi:feel': () => { const c = Router.cur(); if(c && c.params && c.params.id) openFeel(c.params.id); },
    'hi:fRate': (el) => {
      const s = feelSession(); if(!s) return;
      const v = clamp(parseInt(el.dataset.v, 10) || 0, 0, 5);
      s.rating = ratingOf(s) === v ? 0 : v;
      Store.commit();
      const r = ratingOf(s);
      const wrap = el.closest('.hi-feels');
      if(wrap) $$('.hi-fb', wrap).forEach(b => { const on = +b.dataset.v === r; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      const cap = $('#hi-fcap'); if(cap) cap.innerHTML = capText(r);
      haptic(8);
    },
    'hi:fImp': (el) => {
      const s = feelSession(); if(!s) return;
      const v = String(el.dataset.v || ''); if(!v) return;
      const list = improvedList(s);
      const i = list.findIndex(x => norm(x) === norm(v));
      if(i >= 0) list.splice(i, 1); else list.push(v);
      s.improved = list;
      Store.commit();
      const on = i < 0;
      el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
      haptic(6);
    },
    'hi:fNotes': (el) => {
      const s = feelSession(); if(!s) return;
      s.notes = String(el.value || '').slice(0, 2000);
      feel.dirty = true;
      notesCommit();
    },
  });
})();
