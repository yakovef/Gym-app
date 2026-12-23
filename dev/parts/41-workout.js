/* =====================================================================
   WORKOUT (wk) — the active workout screen. Route 'workout' (full screen).
   Implements the Workout interface: start / resume / discard / edit / elapsed.

   Principles
   - Never lose input: every keystroke updates S.active and is persisted
     with Store.saveActiveSoon(); the screen is never re-rendered while typing.
   - Patch, don't re-render: checking a set touches only that row, the card
     header and the progress bar. Structural changes (add/remove/move/swap)
     re-render one card or the exercise list — never mid-typing.
   - Rest timer is timestamp based (S.active.restEnd) and runs app-wide,
     so it survives minimising, locking the phone and reloads.
   ===================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------
     constants & module state
     ------------------------------------------------------------------ */
  const PLATE_EQ = ['barbell', 'smith', 'ezbar', 'trapbar'];
  const REST_OPTS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];   /* labels via F.rest */
  const REST_PRESETS = [60, 90, 120, 180, 300];
  const TYPE_FIELDS = {wr: ['w', 'r'], bw: ['w', 'r'], t: ['t'], cd: ['d', 't']};
  const RING_S = 2 * Math.PI * 18;   /* pill ring circumference */
  const RING_L = 2 * Math.PI * 100;  /* sheet ring circumference */
  const STALE_MS = 3 * 3600e3, EMPTY_STALE_MS = 12 * 3600e3;
  const PAUSE_GAP_MS = 3 * 3600e3, PAUSE_KEEP_MS = 5 * 60e3;   /* a >3 h gap between sets is a pause, not training */
  /* short unit hint under the weight column (the full wording is in the exercise quick view) */
  const LOAD_SHORT = {barbell: 'incl. bar', ezbar: 'incl. bar', trapbar: 'incl. bar', smith: 'plates only', dumbbell: 'per dumbbell',
    kettlebell: 'per bell', machine: 'stack/plates', cable: 'stack'};
  /* equipment → icon (same mapping as the exercise picker) */
  const EQ_ICON = {barbell: 'logo', ezbar: 'logo', trapbar: 'logo', smith: 'logo', dumbbell: 'dumbbell', kettlebell: 'kettlebell', machine: 'grid',
    cable: 'weight', bodyweight: 'body', band: 'repeat', cardio: 'pulse', other: 'dumbbell'};
  const TONE = {chest: '--c1', back: '--c2', traps: '--c2', lowerback: '--c6', shoulders: '--c5', biceps: '--c3', triceps: '--c3', forearms: '--c3',
    abs: '--c6', glutes: '--c4', quads: '--c4', hamstrings: '--c4', calves: '--c4', cardio: '--accent', fullbody: '--accent'};

  let mounted = false;
  let metaCache = new Map();          /* ex.key → computed history context */
  const expanded = new Set();         /* keys of all-done cards the user re-opened */
  const prState = new Map();          /* set.id → is PR (for transition detection) */
  const collapseTimers = new Map();
  let focusInp = null;                /* the set input that currently has focus */
  let vvBound = false;

  /* ------------------------------------------------------------------
     small helpers
     ------------------------------------------------------------------ */
  const A = () => (S ? S.active : null);
  const isLive = () => { const a = A(); return !!(a && !a.editingId && !a.past); };
  const typeOf = (ex) => Ex.type(ex.exId);
  const fieldsFor = (type) => {
    const f = (TYPE_FIELDS[type] || TYPE_FIELDS.wr).slice();
    if(S.settings.showRPE && (type === 'wr' || type === 'bw')) f.push('rpe');
    return f;
  };
  const blankSet = (k) => ({id: uid('s'), w: null, r: null, t: null, d: null, k: k || 'n', rpe: null, done: false, at: null});
  const findEx = (key) => { const a = A(); return a ? (a.ex.find(e => e.key === key) || null) : null; };
  const findSet = (ex, sid) => (ex ? (ex.sets.find(s => s.id === sid) || null) : null);
  const restSecFor = (ex) => (isNum(ex.rest) ? ex.rest : Ex.restFor(ex.exId));
  const setText = (el, txt) => { if(el && el.textContent !== txt) el.textContent = txt; };
  const lcRel = (key) => { const r = D.rel(key); return (r === 'Today' || r === 'Yesterday') ? r.toLowerCase() : r; };
  function save(){ const a = A(); if(!a) return; a.touched = Date.now(); Store.saveActiveSoon(); }
  function blurActive(){ const ae = document.activeElement; if(ae && ae !== document.body && typeof ae.blur === 'function') ae.blur(); }
  function doneCount(a){ return sum(a.ex, e => e.sets.filter(s => s.done).length); }
  function lastSetAt(a){ let m = 0; a.ex.forEach(e => e.sets.forEach(s => { if(s.done && isNum(s.at) && s.at > m) m = s.at; })); return m || null; }
  /* same day-part boundaries as D.greeting() so Home and the workout name always agree */
  function timeName(){
    const h = new Date().getHours();
    return h < 5 ? 'Late-night workout' : h < 12 ? 'Morning workout' : h < 18 ? 'Afternoon workout' : 'Evening workout';
  }
  const isAssisted = (def) => def.t === 'bw' && /assist/i.test(def.id + ' ' + def.name);

  /* Repair whatever is in S.active (legacy drafts, older shapes) so the UI never crashes. */
  function normalizeActive(){
    const a = A(); if(!a) return;
    if(!Array.isArray(a.ex)) a.ex = [];
    if(!a.id) a.id = uid('w_');
    if(!isNum(a.start)) a.start = Date.now();
    if(!a.date) a.date = D.fromTs(a.start);
    if(typeof a.name !== 'string' || !a.name.trim()) a.name = 'Workout';
    if(typeof a.notes !== 'string') a.notes = '';
    a.ex = a.ex.filter(e => e && typeof e === 'object' && e.exId);
    a.ex.forEach(e => {
      if(!e.key) e.key = uid('e');
      if(!Array.isArray(e.sets)) e.sets = [];
      e.sets = e.sets.filter(s => s && typeof s === 'object');
      e.sets.forEach(s => {
        if(!s.id) s.id = uid('s');
        if(!['n', 'w', 'd', 'f'].includes(s.k)) s.k = 'n';
        ['w', 'r', 't', 'd', 'rpe'].forEach(f => { if(s[f] === undefined || s[f] === '') s[f] = null; else if(s[f] !== null && !isNum(s[f])) s[f] = parseNum(s[f]); });
        s.done = !!s.done;
      });
    });
  }

  /* ------------------------------------------------------------------
     history context per exercise (cached until data changes)
     ------------------------------------------------------------------ */
  function meta(ex){
    const a = A();
    let m = metaCache.get(ex.key);
    if(m && m.exId === ex.exId && m.rev === Store.rev && m.lo === ex.lo && m.hi === ex.hi) return m;
    const before = a.start, excl = a.editingId || null;
    const last = Calc.last(ex.exId, before, excl);
    let sug = null;
    if(!a.editingId){ try{ sug = Calc.suggest(ex.exId, ex.lo, ex.hi, before, excl); }catch(e){ logError(e, 'wk.suggest'); } }
    m = {exId: ex.exId, rev: Store.rev, lo: ex.lo, hi: ex.hi, type: Ex.type(ex.exId), last, sug,
      bests: Calc.bests(ex.exId, before, excl), trend: last ? Calc.trend(ex.exId, before, excl) : null};
    metaCache.set(ex.key, m);
    return m;
  }
  /* the matching set from last time (warm-ups match warm-ups, working sets match working sets) */
  function prevFor(ex, idx){
    const m = meta(ex); if(!m.last) return null;
    const set = ex.sets[idx]; if(!set) return null;
    const warm = set.k === 'w';
    const pool = m.last.sets.filter(s => (s.k === 'w') === warm);
    let n = 0; for(let i = 0; i < idx; i++) if((ex.sets[i].k === 'w') === warm) n++;
    return pool[n] || null;
  }
  /* ghost (placeholder) values: explicit (set.g, e.g. an added set repeating the one before) merged over
     suggestion → previous → earlier set today → routine start weight */
  function ghostFor(ex, idx){
    const set = ex.sets[idx]; if(!set) return {};
    const base = ghostChain(ex, idx, set);
    if(!set.g) return base;
    const out = Object.assign({}, base);
    ['w', 'r', 't', 'd'].forEach(f => { if(isNum(set.g[f])) out[f] = set.g[f]; });
    return out;
  }
  function ghostChain(ex, idx, set){
    const warm = set.k === 'w';
    const m = meta(ex);
    if(!warm && set.k !== 'd' && m.sug) return {w: m.sug.w, r: m.sug.r, t: m.sug.t, d: m.sug.d};
    const p = prevFor(ex, idx);
    if(p) return {w: p.w, r: p.r, t: p.t, d: p.d};
    for(let i = idx - 1; i >= 0; i--){
      const o = ex.sets[i];
      if((o.k === 'w') !== warm) continue;
      const v = {w: isNum(o.w) ? o.w : (o.g && o.g.w), r: o.r, t: o.t, d: o.d};
      if(isNum(v.w) || isNum(v.r) || isNum(v.t) || isNum(v.d)) return v;
    }
    if(!warm && isNum(ex.w0)) return {w: ex.w0};
    return {};
  }
  function prKinds(ex, set){
    if(!set.done) return [];
    try{ return Calc.setPRs(set, typeOf(ex), meta(ex).bests); }catch(e){ return []; }
  }
  /* is something typed into the set's primary metric? (cascaded weights alone don't count) */
  function filled(set, type){
    if(type === 't') return isNum(set.t) && set.t > 0;
    if(type === 'cd') return (isNum(set.d) && set.d > 0) || (isNum(set.t) && set.t > 0);
    return isNum(set.r) && set.r > 0;
  }

  /* ------------------------------------------------------------------
     formatting
     ------------------------------------------------------------------ */
  /* read-only weight text (U.num: lb → 1 decimal, kg → quarter values keep 2) */
  const wNum = (kg) => U.num(kg);
  const wFmt = (kg) => wNum(kg) + ' ' + U.u;
  function fieldDisp(f, v, type){
    if(!isNum(v)) return '';
    if(f === 'w' && type === 'bw' && v === 0) return '';   /* no added load: leave the optional box empty */
    if(f === 'w') return U.input(v);
    if(f === 't') return F.clock(v);
    if(f === 'd'){ const d = U.distDisp(v); return d == null ? '' : String(d); }
    return String(v);
  }
  function ghostDisp(f, gh, type){
    const v = gh ? gh[f] : null;
    /* bodyweight moves: the weight box is optional added load — a dash means "none" */
    if(f === 'w' && type === 'bw' && (!isNum(v) || v === 0)) return '–';
    if(!isNum(v)) return '';
    if(f === 'w' && U.isLb()) return String(Math.round(U.toDisp(v) * 10) / 10);
    if((f === 't' || f === 'd' || f === 'r') && v <= 0) return '';
    return fieldDisp(f, v);
  }
  /* "1:30" / "1.30" (m.ss) / plain number (seconds for holds, minutes for cardio) */
  function parseTime(s, type){
    s = String(s).trim();
    if(!s) return null;
    if(s.includes(':')) return parseDuration(s);
    if(/[.,]/.test(s)){
      const parts = s.split(/[.,]/);
      const mm = parseInt(parts[0] || '0', 10), ss = parseInt(((parts[1] || '') + '00').slice(0, 2), 10);
      if(isNaN(mm) || isNaN(ss)) return null;
      return mm * 60 + Math.min(59, ss);
    }
    if(!/^\d+$/.test(s)) return null;
    return type === 'cd' ? (+s) * 60 : +s;
  }
  function parseField(f, raw, type){
    const s = String(raw == null ? '' : raw).trim();
    if(!s) return null;
    if(f === 'w'){ const kg = U.toKg(s); if(kg == null) return null; return type === 'bw' ? kg : Math.max(0, kg); }
    if(f === 'r'){ const n = parseNum(s); return n == null ? null : Math.max(0, Math.round(n)); }
    if(f === 't'){ const t = parseTime(s, type); return t == null ? null : Math.max(0, t); }
    if(f === 'd'){ const km = U.distToKm(s); return km == null ? null : Math.max(0, km); }
    if(f === 'rpe'){ const n = parseNum(s); return n == null ? null : clamp(Math.round(n * 2) / 2, 1, 10); }
    return null;
  }
  /* previous set as [load, "×reps"] — the two parts may wrap onto two lines in a narrow column */
  function prevParts(p, type){
    if(!p) return ['—'];
    if(type === 't') return [F.clock(p.t || 0)];
    if(type === 'cd') return [(isNum(p.d) && p.d > 0) ? F.n(U.distDisp(p.d), 2) + ' ' + U.distLabel() : F.clock(p.t || 0)];
    if(type === 'bw') return p.w ? [(p.w > 0 ? '+' : '−') + wNum(Math.abs(p.w)), '×' + (p.r || 0)] : [(p.r || 0) + ' reps'];
    return [wNum(p.w || 0), '×' + (p.r || 0)];
  }
  function prevText(p, type){ return prevParts(p, type).join(''); }
  /* small chip comparing a completed set with the matching set from last time */
  function deltaChip(prev, s, type){
    if(!prev) return '';
    const chip = (cls, txt) => `<span class="wk-delta ${cls}">${esc(txt)}</span>`;
    const dir = (x) => (x > 0 ? 'up' : 'down');
    if(type === 't'){ const d = (s.t || 0) - (prev.t || 0); return d ? chip(dir(d), (d > 0 ? '+' : '−') + Math.abs(d) + ' s') : chip('same', 'Same'); }
    if(type === 'cd'){
      const dd = (s.d || 0) - (prev.d || 0);
      if(Math.abs(dd) > 1e-6) return chip(dir(dd), (dd > 0 ? '+' : '−') + F.n(U.distDisp(Math.abs(dd)), 2) + ' ' + U.distLabel());
      const dt = (s.t || 0) - (prev.t || 0);
      return dt ? chip(dt < 0 ? 'up' : 'down', (dt > 0 ? '+' : '−') + F.clock(Math.abs(dt))) : chip('same', 'Same');
    }
    const dw = (U.toDisp(s.w || 0) || 0) - (U.toDisp(prev.w || 0) || 0);
    if(Math.abs(dw) >= 0.05) return chip(dir(dw), (dw > 0 ? '+' : '−') + F.n(Math.abs(dw), Math.abs(dw) < 1 ? 2 : 1) + ' ' + U.u);
    const dr = (s.r || 0) - (prev.r || 0);
    if(dr) return chip(dir(dr), (dr > 0 ? '+' : '−') + plural(Math.abs(dr), 'rep'));
    return chip('same', 'Same');
  }
  /* "65 kg × 8, 8, 7" when every set used the same load, else "60×8, 62.5×6" */
  function compactSets(sets, type){
    sets = sets || [];
    if(!sets.length) return '—';
    const short = () => (type === 'bw' ? F.setsShort(sets, type) : sets.map(s => prevText(s, type)).join(', '));
    if(type !== 'wr' && type !== 'bw') return F.setsShort(sets, type);
    if(sets.length < 2) return short();
    const w0 = sets[0].w || 0;
    if(!sets.every(s => Math.abs((s.w || 0) - w0) < 1e-6)) return short();
    const reps = sets.map(s => s.r || 0).join(', ');
    if(type === 'bw' && !w0) return reps + ' reps';
    return (type === 'bw' ? (w0 > 0 ? '+' : '−') + wNum(Math.abs(w0)) : wNum(w0)) + ' ' + U.u + ' × ' + reps;
  }
  function badgeLabel(ex, idx){
    const s = ex.sets[idx];
    if(s.k === 'w') return 'W';
    if(s.k === 'd') return 'D';
    if(s.k === 'f') return 'F';
    let n = 0; for(let i = 0; i <= idx; i++) if(ex.sets[i].k === 'n') n++;
    return String(n);
  }
  function setLabelLong(ex, idx){
    const s = ex.sets[idx];
    if(s.k === 'w') return 'Warm-up';
    if(s.k === 'd') return 'Drop set';
    if(s.k === 'f') return 'Failure set';
    return 'Set ' + badgeLabel(ex, idx);
  }
  /* "62.5 kg × 8" for the next set (values or ghosts) */
  function setValueText(ex, idx){
    const s = ex.sets[idx], gh = ghostFor(ex, idx), type = typeOf(ex);
    const v = (f) => (isNum(s[f]) ? s[f] : (gh && isNum(gh[f]) ? gh[f] : null));
    const w = v('w'), r = v('r'), t = v('t'), d = v('d');
    if(type === 't') return t ? F.clock(t) : '';
    if(type === 'cd') return F.set({d, t}, 'cd').replace('—', '');
    if(type === 'bw') return r ? (w ? (w > 0 ? '+' : '−') + wFmt(Math.abs(w)) + ' × ' + r : plural(r, 'rep')) : '';
    if(w != null && r) return wFmt(w) + ' × ' + r;
    if(w != null) return wFmt(w);
    return r ? plural(r, 'rep') : '';
  }
  function sugText(sg, type){
    if(type === 't') return 'Try ' + F.clock(sg.t || 0);
    if(type === 'cd') return 'Match ' + F.set(sg, 'cd');
    if(type === 'bw') return 'Try ' + (sg.w ? (sg.w > 0 ? '+' : '−') + wFmt(Math.abs(sg.w)) + ' × ' + sg.r : plural(sg.r || 0, 'rep'));
    return 'Try ' + wFmt(sg.w) + ' × ' + sg.r;
  }
  /* core trend chip, but a change that rounds to 0% reads as "flat" (never "−0%") */
  function trendHtml(tr){
    if(!tr) return '';
    if(!isNum(tr.pct) || Math.round(Math.abs(tr.pct) * 100) === 0) tr = {dir: 'flat', pct: 0};
    return UI.trend(tr);
  }
  /* column widths come from CSS variables so narrow phones (≤370px) can give PREVIOUS more room */
  function colsFor(type, fields){
    const rpe = fields.includes('rpe');
    if(type === 't') return 'var(--wk-c-set) minmax(0,1fr) 104px var(--wk-c-ck)';
    if(type === 'cd') return 'var(--wk-c-set) minmax(0,1fr) 68px 78px var(--wk-c-ck)';
    return rpe ? '28px minmax(0,1fr) 60px 48px 44px 44px' : 'var(--wk-c-set) minmax(0,1fr) var(--wk-c-w) var(--wk-c-r) var(--wk-c-ck)';
  }
  /* supersets: consecutive exercises joined by `link` */
  function groupsOf(list){
    const out = []; let letter = 0;
    for(let i = 0; i < list.length; i++){
      const inPrev = i > 0 && !!list[i - 1].link;
      const linksNext = !!list[i].link && i < list.length - 1;
      if(!inPrev && !linksNext){ out.push(null); continue; }
      if(!inPrev) letter++;
      out.push({L: String.fromCharCode(64 + Math.min(26, letter)), pos: !inPrev ? 'first' : linksNext ? 'mid' : 'last'});
    }
    return out;
  }
  function groupMembers(i){
    const list = A().ex;
    let s = i, e = i;
    while(s > 0 && list[s - 1].link) s--;
    while(e < list.length - 1 && list[e].link) e++;
    const out = []; for(let k = s; k <= e; k++) out.push(k);
    return out;
  }

  /* ------------------------------------------------------------------
     rendering
     ------------------------------------------------------------------ */
  function headerHtml(){
    const a = A();
    const live = isLive();
    const sub = live
      ? `<span class="wk-dot"></span><span id="wk-clock" class="num">${F.clock(Workout.elapsed())}</span>`
      : `<span>${esc((a.editingId ? 'Editing · ' : 'Logging · ') + D.full(a.date))}</span>`;
    return `<header class="hdr wk-hdr">
      <button class="icon-btn" data-act="wk:min" aria-label="Minimize workout">${ic('chev-d')}</button>
      <button class="wk-ttl" data-act="wk:rename" aria-label="Rename workout">
        <span class="hdr-title" id="wk-name">${esc(a.name)}</span>
        <span class="hdr-sub wk-sub">${sub}<span class="wk-sep">·</span><span id="wk-count" class="num"></span></span>
      </button>
      ${live ? `<button class="icon-btn wk-timer-btn" data-act="wk:restSheet" aria-label="Rest timer">${ic('timer')}</button>` : ''}
      <button class="btn ${sum(a.ex, e => e.sets.length) ? 'primary' : 'tinted'} sm wk-finish" data-act="wk:finish">${live ? 'Finish' : 'Save'}</button>
      <div class="wk-progress" aria-hidden="true"><i id="wk-prog"></i></div>
    </header>`;
  }
  function bannerHtml(){
    const a = A();
    if(a.editingId) return `<div class="wk-banner">${ic('edit')}<span>Editing a saved workout. Tap <b>Save</b> to keep your changes.</span></div>`;
    if(a.past) return `<div class="wk-banner">${ic('calendar')}<span>Logging a past workout for <b>${esc(D.long(a.date))}</b>. Check off the sets you did.</span></div>`;
    return '';
  }
  function listHtml(){
    const a = A();
    if(!a.ex.length) return emptyHtml();
    const groups = groupsOf(a.ex);
    return a.ex.map((ex, i) => cardHtml(ex, i, groups[i])).join('');
  }
  function emptyArt(){
    return `<svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">
      <circle cx="60" cy="60" r="56" fill="var(--accent-soft)"/>
      <circle cx="60" cy="60" r="40" fill="var(--accent-soft)"/>
      <g stroke="var(--accent-ink)" stroke-width="6" stroke-linecap="round" fill="none">
        <path d="M44 42v36M76 42v36M34 50v20M86 50v20M44 60h32"/>
      </g>
      <circle cx="92" cy="30" r="10" fill="var(--accent)"/>
      <path d="M92 25.5v9M87.5 30h9" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`;
  }
  function emptyHtml(){
    const tpls = Tpl.all().filter(t => t.ex && t.ex.length).sort((x, y) => (y.lastUsed || 0) - (x.lastUsed || 0)).slice(0, 4);
    return `<div class="wk-empty rise">
      <div class="wk-empty-art">${emptyArt()}</div>
      <h3>Let’s build this workout</h3>
      <p>Add the exercises you’re doing today. Sets, rest and records are tracked as you go.</p>
      <button class="btn primary lg block" data-act="wk:addEx">${ic('plus')}Add exercises</button>
      ${tpls.length ? `<div class="wk-empty-or"><span>or load a routine</span></div>
      <div class="wk-tpls">${tpls.map(t => `<button class="wk-tpl" data-act="wk:loadTpl"${attrs({id: t.id})}>
        <span class="wk-tpl-dot" style="background:${Tpl.color(t)}"></span>
        <span class="wk-tpl-main"><span class="wk-tpl-n">${esc(t.name)}</span><span class="wk-tpl-s">${esc(Tpl.summary(t))}</span></span>
        ${ic('chev-r', 18, 'wk-tpl-chev')}</button>`).join('')}</div>` : ''}
    </div>`;
  }
  function cardHtml(ex, i, grp){
    const type = typeOf(ex), def = Ex.get(ex.exId), m = meta(ex);
    const total = ex.sets.length, done = ex.sets.filter(s => s.done).length;
    const allDone = total > 0 && done === total;
    const collapsed = allDone && !expanded.has(ex.key) && !A().editingId;
    const fields = fieldsFor(type);
    const cls = ['wk-card'];
    if(allDone) cls.push('all-done');
    if(collapsed) cls.push('collapsed');
    if(grp) cls.push('ss', 'ss-' + grp.pos);
    const k = esc(ex.key);
    return `<section class="${cls.join(' ')}" id="wk-c-${k}" data-key="${k}">
      <div class="wk-card-hd">
        <button class="wk-name" data-act="wk:quick" data-key="${k}" aria-label="${esc(def.name)} — details">
          <span class="wk-name-t">${esc(def.name)}</span>
          <span class="wk-name-s">${grp ? `<span class="tag wk-ss-tag">${ic('link')}Superset ${grp.L}</span>` : ''}<span class="tag">${esc(Ex.muscleName(def.m))}</span>${def.eq && def.eq !== 'other' ? `<span class="wk-eq">${esc(Ex.equipName(def.eq))}</span>` : ''}</span>
        </button>
        <span class="wk-donechk" aria-label="All sets done">${ic('check')}</span>
        <button class="icon-btn wk-more" data-act="wk:exMenu" data-key="${k}" aria-label="Exercise options">${ic('more')}</button>
      </div>
      <button class="wk-sum" data-act="wk:expand" data-key="${k}" aria-label="Show sets">${sumHtml(ex)}</button>
      <div class="wk-body">
        ${metaHtml(ex, type, m)}
        <div class="wk-tbl${fields.includes('rpe') ? ' rpe' : ''}" style="--wk-cols:${colsFor(type, fields)}">
          ${thHtml(ex, type, fields)}
          <div class="wk-rows">${ex.sets.length ? ex.sets.map((s, idx) => rowHtml(ex, idx, type, fields)).join('') : `<div class="wk-nosets">No sets yet</div>`}</div>
        </div>
        <button class="wk-addset" data-act="wk:addSet" data-key="${k}">${ic('plus')}Add set</button>
      </div>
    </section>`;
  }
  function sumHtml(ex){
    const type = typeOf(ex);
    const doneSets = ex.sets.filter(s => s.done);
    const work = doneSets.filter(s => s.k !== 'w');
    const show = work.length ? work : doneSets;
    const pr = doneSets.some(s => prState.get(s.id));
    return `<span class="wk-sum-t"><b>${esc(plural(show.length, 'set'))}</b> · ${esc(compactSets(show, type))}</span>${pr ? UI.prBadge('PR') : ''}${ic('chev-d', 18, 'wk-sum-chev')}`;
  }
  function metaHtml(ex, type, m){
    const a = A();
    const k = esc(ex.key);
    const lines = [];
    const work = ex.sets.filter(s => s.k !== 'w').length;
    const parts = [plural(work, 'set')];
    if(isNum(ex.lo) && (type === 'wr' || type === 'bw')) parts.push((isNum(ex.hi) && ex.hi !== ex.lo ? ex.lo + '–' + ex.hi : ex.lo) + ' reps');
    const rest = restSecFor(ex);
    const restChip = (!a.editingId && !a.past) ? `<button class="wk-restchip" data-act="wk:restMenu" data-key="${k}" aria-label="Rest timer for this exercise: ${esc(F.rest(rest))}">${ic('timer')}<span>${esc(F.rest(rest))}</span></button>` : '';
    lines.push(`<div class="wk-line wk-target">${ic('target')}<span class="grow">${esc(parts.join(' · '))}</span>${restChip}</div>`);
    if(m.last){
      const ws = m.last.sets.filter(s => Calc.isWork(s));
      lines.push(`<div class="wk-line wk-last">${ic('history')}<span class="grow">Last: <span class="num">${esc(compactSets(ws, type))}</span> <span class="faint">· ${esc(D.rel(m.last.date))}</span> ${trendHtml(m.trend)}</span></div>`);
    }
    if(m.sug){
      const sg = m.sug;
      const cls = sg.kind === 'up' ? 'up' : (sg.kind === 'back' || sg.kind === 'deload') ? 'warn' : 'neutral';
      const icon = sg.kind === 'up' ? 'trend-up' : sg.kind === 'back' ? 'refresh' : sg.kind === 'deload' ? 'trend-down' : 'target';
      lines.push(`<div class="wk-sug ${cls}"><span class="wk-sug-i">${ic(icon)}</span><span class="wk-sug-b"><span class="wk-sug-t num">${esc(sugText(sg, type))}</span><span class="wk-sug-m">${esc(sg.msg || '')}</span></span></div>`);
    } else if(!m.last){
      lines.push(`<div class="wk-line wk-first">${ic('sparkle')}<span class="grow">${esc(Ex.firstTimeHint(ex.exId, ex.lo, ex.hi))}</span></div>`);
    }
    /* bodyweight moves, first time: the weight box is only for extra load (beginners type their bodyweight there) */
    if(type === 'bw' && !m.last){
      const def = Ex.get(ex.exId);
      const txt = isAssisted(def) ? 'Log the machine’s help as a minus weight, e.g. −20. Less help over time is progress.'
        : 'Weight is optional — only fill it in for extra load like a vest or belt.';
      lines.push(`<div class="wk-line wk-bwhint">${ic('info')}<span class="grow">${esc(txt)}</span></div>`);
    }
    if(ex.note) lines.push(`<button class="wk-line wk-note" data-act="wk:note" data-key="${k}">${ic('note')}<span class="grow">${esc(ex.note)}</span></button>`);
    return `<div class="wk-meta">${lines.join('')}</div>`;
  }
  function thHtml(ex, type, fields){
    const def = Ex.get(ex.exId);
    const unit = U.label().toUpperCase();
    let wl = unit, hint = '';
    if(type === 'wr') hint = def.eq === 'band' ? '' : (LOAD_SHORT[def.eq] || '');
    else if(type === 'bw'){ const as = isAssisted(def); wl = (as ? 'Assist ' : 'Added ') + unit; hint = as ? 'as − number' : 'optional'; }
    const lbl = {w: wl, r: 'Reps', t: 'Time', d: U.distLabel().toUpperCase(), rpe: 'RPE'};
    return `<div class="wk-th" aria-hidden="true"><span>Set</span><span class="wk-th-prev">${fields.includes('rpe') ? 'Prev' : 'Previous'}</span>${fields.map(f => `<span class="wk-th-f">${esc(lbl[f])}${f === 'w' && hint ? `<small>${esc(hint).replace(/\//g, '/<wbr>')}</small>` : ''}</span>`).join('')}<span class="wk-th-ck">${ic('check')}</span></div>`;
  }
  function rowHtml(ex, idx, type, fields){
    const s = ex.sets[idx];
    const k = esc(ex.key), sid = esc(s.id);
    const prev = prevFor(ex, idx), gh = ghostFor(ex, idx);
    const pr = s.done && prKinds(ex, s).length > 0;
    if(s.done) prState.set(s.id, pr);
    const label = badgeLabel(ex, idx);
    const inputs = fields.map(f => {
      const mode = (f === 'r') ? 'numeric' : 'decimal';
      const aria = {w: type === 'bw' ? 'Added weight (optional)' : 'Weight', r: 'Reps', t: 'Time', d: 'Distance', rpe: 'RPE'}[f] + ', ' + setLabelLong(ex, idx);
      return `<div class="wk-cell"><input class="wk-in${f === 'w' && type === 'bw' ? ' opt' : ''}" type="text" inputmode="${mode}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" data-f="${f}" data-key="${k}" data-sid="${sid}" data-input="wk:in" data-enter="wk:enter" data-change="wk:fmt" value="${esc(fieldDisp(f, s[f], type))}" placeholder="${esc(ghostDisp(f, gh, type))}" aria-label="${esc(aria)}"></div>`;
    }).join('');
    return `<div class="wk-row k-${s.k}${s.done ? ' done' : ''}${pr ? ' pr' : ''}" id="wk-r-${sid}">
      <button class="wk-badge" data-act="wk:setMenu" data-key="${k}" data-sid="${sid}" aria-label="${esc(setLabelLong(ex, idx))} options"><span class="wk-bdg k-${s.k}">${label}</span></button>
      <button class="wk-prev" data-act="wk:copyPrev" data-key="${k}" data-sid="${sid}" aria-label="Previous: ${esc(prevText(prev, type))}"${prev ? '' : ' tabindex="-1"'}>${prevCellHtml(prev, s, type, pr, false)}</button>
      ${inputs}
      <button class="wk-check" data-act="wk:check" data-key="${k}" data-sid="${sid}" aria-pressed="${s.done ? 'true' : 'false'}" aria-label="Complete ${esc(setLabelLong(ex, idx))}">${ic('check')}</button>
    </div>`;
  }
  function prevCellHtml(prev, s, type, pr, stamp){
    const v = prevParts(prev, type).map(x => `<span>${esc(x)}</span>`).join('');
    if(!s.done) return `<span class="wk-prev-v">${v}</span>`;
    return `<span class="wk-prev-v sm">${v}</span>${pr ? UI.prBadge('PR', stamp) : deltaChip(prev, s, type)}`;
  }
  function footHtml(){
    const a = A();
    return `<div class="wk-foot">
      <button class="btn tinted block lg wk-addex${a.ex.length ? '' : ' hidden'}" id="wk-addex" data-act="wk:addEx">${ic('plus')}Add exercises</button>
      <div class="wk-notes">
        <label class="wk-notes-l" for="wk-notes">${ic('note')}Workout notes</label>
        <textarea class="input wk-notes-t" id="wk-notes" rows="2" data-input="wk:notes" placeholder="How did it feel? Anything to remember next time?">${esc(a.notes || '')}</textarea>
      </div>
      <button class="wk-discard" data-act="wk:discard">${ic('trash')}${a.editingId ? 'Discard changes' : 'Discard workout'}</button>
    </div><div class="wk-spacer"></div>`;
  }
  function render(){
    const a = A();
    if(!a){
      return UI.hdr({title: 'Workout', back: true}) + UI.empty({icon: 'dumbbell', title: 'No workout in progress',
        text: 'Start a routine from Train, or jump in with an empty workout and add exercises as you go.',
        cta: {label: 'Start empty workout', act: 'wk:startEmpty', icon: 'play'}});
    }
    normalizeActive();
    return headerHtml() + `<div class="wk-wrap">${bannerHtml()}<div id="wk-list">${listHtml()}</div>${footHtml()}</div>`;
  }

  /* ------------------------------------------------------------------
     patching (no full re-render)
     ------------------------------------------------------------------ */
  function rowEl(sid){ return document.getElementById('wk-r-' + sid); }
  function inputFor(sid, f){ const r = rowEl(sid); return r ? r.querySelector(`.wk-in[data-f="${f}"]`) : null; }
  function patchRow(ex, set, o){
    o = o || {};
    const row = rowEl(set.id); if(!row) return;
    const idx = ex.sets.indexOf(set), type = typeOf(ex);
    const pr = set.done && prKinds(ex, set).length > 0;
    row.classList.toggle('done', !!set.done);
    row.classList.toggle('pr', pr);
    if(o.values !== false){
      row.querySelectorAll('.wk-in').forEach(inp => {
        if(document.activeElement === inp && !o.force) return;
        const v = fieldDisp(inp.dataset.f, set[inp.dataset.f], type);
        if(inp.value !== v) inp.value = v;
      });
    }
    const pc = row.querySelector('.wk-prev');
    if(pc) pc.innerHTML = prevCellHtml(prevFor(ex, idx), set, type, pr, !!o.stamp);
    const ck = row.querySelector('.wk-check');
    if(ck) ck.setAttribute('aria-pressed', set.done ? 'true' : 'false');
  }
  /* placeholders of every row in the card (ghosts depend on earlier sets) */
  function refreshGhosts(ex){
    const type = typeOf(ex);
    ex.sets.forEach((s, idx) => {
      const row = rowEl(s.id); if(!row) return;
      const gh = ghostFor(ex, idx);
      row.querySelectorAll('.wk-in').forEach(inp => { const ph = ghostDisp(inp.dataset.f, gh, type); if(inp.placeholder !== ph) inp.placeholder = ph; });
    });
  }
  function patchProgress(){
    const a = A(); if(!a) return;
    let done = 0, total = 0;
    a.ex.forEach(e => e.sets.forEach(s => { total++; if(s.done) done++; }));
    const bar = document.getElementById('wk-prog');
    if(bar) bar.style.width = (total ? done / total * 100 : 0).toFixed(1) + '%';
    setText(document.getElementById('wk-count'), total ? done + '/' + total + ' sets' : 'No sets yet');
    /* an empty workout has one main action (Add exercises) — Finish steps back until there is something to finish */
    const fin = document.querySelector('.wk-hdr .wk-finish');
    if(fin){ fin.classList.toggle('primary', total > 0); fin.classList.toggle('tinted', !total); }
  }
  function patchCardState(ex, justChecked){
    const card = document.getElementById('wk-c-' + ex.key); if(!card) return;
    const total = ex.sets.length, done = ex.sets.filter(s => s.done).length;
    const allDone = total > 0 && done === total;
    card.classList.toggle('all-done', allDone);
    const sm = card.querySelector('.wk-sum'); if(sm) sm.innerHTML = sumHtml(ex);
    clearTimeout(collapseTimers.get(ex.key));
    if(!allDone){ card.classList.remove('collapsed'); expanded.delete(ex.key); return; }
    if(justChecked && !expanded.has(ex.key) && !A().editingId){
      collapseTimers.set(ex.key, setTimeout(() => {
        if(!card.isConnected || !ex.sets.length || !ex.sets.every(s => s.done) || expanded.has(ex.key)) return;
        const ae = document.activeElement;
        if(ae && card.contains(ae) && ae.classList.contains('wk-in')) return;
        const r0 = card.getBoundingClientRect();
        card.classList.add('collapsed');
        const r1 = card.getBoundingClientRect();
        /* keep what the user is looking at in place when the card above it shrinks */
        if(r0.bottom < window.innerHeight * 0.45) window.scrollBy(0, -(r0.height - r1.height));
      }, 750));
    }
  }
  function rerenderCard(ex){
    const card = document.getElementById('wk-c-' + ex.key);
    const a = A();
    if(!card || !a){ renderList(); return; }
    const i = a.ex.indexOf(ex);
    if(i < 0){ renderList(); return; }
    const groups = groupsOf(a.ex);
    card.outerHTML = cardHtml(ex, i, groups[i]);
    patchProgress();
    dropStaleFocus();
  }
  function dropStaleFocus(){ if(focusInp && !focusInp.isConnected){ focusInp = null; hideKb(); } }
  function renderList(){
    const a = A(); const host = document.getElementById('wk-list');
    if(!a || !host) return;
    host.innerHTML = listHtml();
    const add = document.getElementById('wk-addex'); if(add) add.classList.toggle('hidden', !a.ex.length);
    patchProgress();
    dropStaleFocus();
  }
  function scrollToEl(el, smooth){
    if(!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 84;
    try{ window.scrollTo({top: Math.max(0, top), behavior: smooth === false ? 'auto' : 'smooth'}); }catch(e){ window.scrollTo(0, Math.max(0, top)); }
  }
  function pop(el){ if(!el) return; el.classList.remove('wk-pop'); void el.offsetWidth; el.classList.add('wk-pop'); }
  function shake(set, f, focus){
    const inp = inputFor(set.id, f); if(!inp) return;
    const cell = inp.parentElement;
    cell.classList.remove('wk-shake'); void cell.offsetWidth; cell.classList.add('wk-shake');
    setTimeout(() => cell.classList.remove('wk-shake'), 600);
    if(focus) inp.focus();
    haptic([12, 50, 12]);
  }
  function expandCard(ex){
    expanded.add(ex.key);
    const card = document.getElementById('wk-c-' + ex.key);
    if(card) card.classList.remove('collapsed');
  }
  function focusField(sid, f){
    const inp = inputFor(sid, f); if(!inp) return false;
    const card = inp.closest('.wk-card');
    if(card && card.classList.contains('collapsed')){ const ex = findEx(card.dataset.key); if(ex) expandCard(ex); }
    try{ inp.focus({preventScroll: true}); }catch(e){ inp.focus(); }
    const r = inp.getBoundingClientRect();
    const vv = window.visualViewport;
    const bottom = (vv ? vv.height : window.innerHeight) - 70;
    if(r.top < 76 || r.bottom > bottom) inp.scrollIntoView({block: 'center', behavior: 'smooth'});
    return true;
  }

  /* ------------------------------------------------------------------
     set editing
     ------------------------------------------------------------------ */
  function cascadeWeight(ex, set, v){
    if(set.k === 'w') return; /* warm-ups ramp up — each keeps its own weight */
    const idx = ex.sets.indexOf(set);
    for(let j = idx + 1; j < ex.sets.length; j++){
      const o = ex.sets[j];
      if(o.done || o.edited || o.k !== set.k) continue;
      o.w = v;
      const inp = inputFor(o.id, 'w');
      if(inp && document.activeElement !== inp) inp.value = fieldDisp('w', v, typeOf(ex));
    }
  }
  function applyValue(ex, set, f, v, o){
    o = o || {};
    set[f] = v;
    set.edited = true;
    if(f === 'w' && !set.done) cascadeWeight(ex, set, v);
    if(set.done) patchRow(ex, set, {values: !!o.fromStep, force: !!o.fromStep});
    refreshGhosts(ex);
    save();
  }
  function onInput(el){
    const ex = findEx(el.dataset.key), set = findSet(ex, el.dataset.sid);
    if(!ex || !set) return;
    applyValue(ex, set, el.dataset.f, parseField(el.dataset.f, el.value, typeOf(ex)));
  }
  /* on blur: show the canonical value ("62," → "62", "90" → "1:30") */
  function onFmt(el){
    const ex = findEx(el.dataset.key), set = findSet(ex, el.dataset.sid);
    if(!ex || !set) return;
    const v = fieldDisp(el.dataset.f, set[el.dataset.f], typeOf(ex));
    if(el.value !== v) el.value = v;
  }
  function copyPrev(key, sid){
    const ex = findEx(key), set = findSet(ex, sid);
    if(!ex || !set || set.done) return;
    const p = prevFor(ex, ex.sets.indexOf(set));
    if(!p) return;
    TYPE_FIELDS[typeOf(ex)].forEach(f => { if(isNum(p[f])) set[f] = p[f]; });
    set.edited = true;
    if(isNum(set.w)) cascadeWeight(ex, set, set.w);
    patchRow(ex, set, {force: true});
    refreshGhosts(ex);
    save();
    haptic(8);
  }

  /* check / uncheck a set. Returns true when the set ends up done. */
  function toggleCheck(key, sid, o){
    o = o || {};
    const a = A();
    const ex = findEx(key), set = findSet(ex, sid);
    if(!a || !ex || !set) return false;
    const btn = rowEl(set.id) && rowEl(set.id).querySelector('.wk-check');
    if(set.done){
      set.done = false; set.at = null;
      prState.delete(set.id);
      if(a.restKey === set.id && isNum(a.restEnd) && a.restEnd > Date.now()) clearRest();
      patchRow(ex, set, {values: false});
      afterSetChange(ex, false);
      save();
      haptic(8);
      return false;
    }
    const idx = ex.sets.indexOf(set), type = typeOf(ex), gh = ghostFor(ex, idx);
    const pick = (f) => (isNum(set[f]) ? set[f] : (gh && isNum(gh[f]) ? gh[f] : null));
    const vals = {};
    if(type === 'wr' || type === 'bw'){
      vals.w = pick('w'); vals.r = pick('r');
      if(type === 'bw' && vals.w == null) vals.w = 0;
      if(type === 'wr' && vals.w == null){ shake(set, 'w', o.focus); UI.toast('Enter a weight'); return false; }
      if(!(vals.r > 0)){ shake(set, 'r', o.focus); UI.toast('Enter reps'); return false; }
    } else if(type === 't'){
      vals.t = pick('t');
      if(!(vals.t > 0)){ shake(set, 't', o.focus); UI.toast('Enter a time'); return false; }
    } else {
      vals.d = pick('d'); vals.t = pick('t');
      if(!(vals.d > 0) && !(vals.t > 0)){ shake(set, 'd', o.focus); UI.toast('Enter a distance or time'); return false; }
    }
    /* fat-finger guard: a typed value far outside this lifter's history asks before it becomes a "record" */
    const odd = oddValue(ex, set, vals, type);
    if(odd){ confirmOdd(ex, set, vals, odd); return false; }
    Object.assign(set, vals);
    set.done = true; set.at = Date.now();
    const pr = prKinds(ex, set).length > 0;
    const was = !!prState.get(set.id);
    prState.set(set.id, pr);
    patchRow(ex, set, {force: true, stamp: pr && !was});
    pop(btn);
    haptic(15);
    if(pr && !was) Fx.beep('success');
    afterSetChange(ex, true);
    save();
    if(o.rest !== false) maybeRest(ex, set);
    return true;
  }
  /* Typed values that are almost certainly typos: weight > 400 kg, > 2.5× (and 20 kg over) the best so far,
     > 100 reps, a hold over 30 min — or, on a bodyweight move, "added" weight of half your bodyweight or more
     (people type their own bodyweight there). Values from ghosts come from history and are trusted.
     Returns {fields, kind, best} or null. Confirmed values are remembered on the exercise (ex.ok). */
  function oddValue(ex, set, vals, type){
    const ok = ex.ok || {};
    const typed = (f) => isNum(set[f]) && !(isNum(ok[f]) && Math.abs(vals[f]) <= Math.abs(ok[f]) + 1e-9);
    const fields = [];
    let kind = null, best = null;
    const b = meta(ex).bests || {};
    if(type === 'wr' && typed('w') && vals.w > 0){
      best = b.has && isNum(b.w) && b.w > 0 ? b.w : null;
      /* absolute cap only without history: a lifter with a 450 kg leg press may log 455 */
      if((!best && vals.w > 400) || (best && vals.w > best * 2.5 && vals.w - best >= 20)){ fields.push('w'); kind = 'weight'; }
    }
    if(type === 'bw' && typed('w') && vals.w > 0){
      best = b.has && isNum(b.w) && b.w > 0 ? b.w : null;
      const body = latestBodyweight(D.today());
      const thr = isNum(body) && body > 0 ? body * 0.5 : 40;
      if(vals.w > 400 || (vals.w >= thr && !(best && vals.w <= best * 2.5))){ fields.push('w'); kind = 'added'; }
    }
    if((type === 'wr' || type === 'bw') && typed('r') && vals.r > 100){ fields.push('r'); kind = kind || 'reps'; }
    if(type === 't' && typed('t') && vals.t > 1800){ fields.push('t'); kind = 'time'; }
    return fields.length ? {fields, kind, best} : null;
  }
  async function confirmOdd(ex, set, vals, odd){
    blurActive();
    const type = typeOf(ex), key = ex.key, sid = set.id;
    const txt = F.set(vals, type);
    const still = () => { const e2 = findEx(key); return e2 && findSet(e2, sid) && !set.done ? e2 : null; };
    const accept = () => { ex.ok = Object.assign({}, ex.ok); odd.fields.forEach(f => { ex.ok[f] = vals[f]; }); save(); toggleCheck(key, sid, {}); };
    const fix = () => { setTimeout(() => focusField(sid, odd.fields[0]), 30); };
    if(odd.kind === 'added'){
      const reps = plural(vals.r || 0, 'rep');
      const v = await UI.choose({title: 'Is ' + U.fmt(vals.w) + ' extra weight?', options: [
        {value: 'clear', label: 'No — log ' + reps + ' at bodyweight', sub: 'Clears the weight box', icon: 'body'},
        {value: 'keep', label: 'Yes, ' + U.fmt(vals.w) + ' added', sub: 'A vest, belt or plate on top of your bodyweight', icon: 'weight'},
        {value: 'edit', label: 'Edit this set', icon: 'edit'},
      ], footnote: 'The weight box on bodyweight exercises is only for extra load.'});
      if(!still()) return;
      if(v === 'clear'){
        set.w = null; set.edited = true;
        cascadeWeight(ex, set, null);
        const inp = inputFor(sid, 'w'); if(inp) inp.value = '';
        refreshGhosts(ex);
        save();
        toggleCheck(key, sid, {});
      } else if(v === 'keep') accept();
      else if(v === 'edit') fix();
      return;
    }
    const msg = odd.kind === 'weight'
      ? (odd.best && vals.w > odd.best * 2.5 ? txt + ' is far above your heaviest so far (' + U.fmt(odd.best) + '). Is that right?' : U.fmt(vals.w) + ' is a very heavy weight. Is ' + txt + ' right?')
      : odd.kind === 'reps' ? vals.r + ' reps in one set is a lot. Is ' + txt + ' right?'
      : 'That’s a ' + F.clock(vals.t) + ' hold. Is that right?';
    const yes = await UI.confirm({icon: 'warn', title: 'Double-check this set', msg, ok: 'Yes, log it', cancel: 'Fix it'});
    if(!still()) return;
    if(yes) accept(); else fix();
  }
  function afterSetChange(ex, justChecked){
    patchProgress();
    patchCardState(ex, justChecked);
    refreshGhosts(ex);
    if(A() && A().restEnd) Rest.tick();
  }
  function maybeRest(ex, set){
    const a = A();
    if(!isLive() || !S.settings.autoRest) { if(a && a.restEnd && a.restEnd < Date.now()) clearRest(); return; }
    const i = a.ex.indexOf(ex);
    if(ex.link && i < a.ex.length - 1){ return; }          /* superset: rest after the last exercise of the group */
    if(a.ex.every(e => e.sets.every(s => s.done))){ clearRest(); return; } /* nothing left to rest for */
    let sec = restSecFor(ex);
    if(set.k === 'w') sec = Math.min(sec, 60);
    if(sec > 0) startRest(sec, set.id); else if(a.restEnd && a.restEnd < Date.now()) clearRest();
  }
  /* next set to do after `set` of `ex` (supersets alternate between their exercises) */
  function nextTarget(ex, set){
    const a = A(); const list = a.ex;
    const i = list.indexOf(ex), n = ex.sets.indexOf(set);
    const grp = i >= 0 ? groupMembers(i) : [i];
    if(grp.length > 1){
      const pos = grp.indexOf(i);
      const order = grp.slice(pos + 1).concat(grp.slice(0, pos + 1));
      let best = null;
      for(const j of order){
        const e = list[j]; const k = e.sets.findIndex(s => !s.done);
        if(k >= 0 && (!best || k < best.k)) best = {ex: e, set: e.sets[k], k};
      }
      if(best) return best;
    } else if(i >= 0){
      let k = ex.sets.findIndex((s, idx) => !s.done && idx > n);
      if(k < 0) k = ex.sets.findIndex(s => !s.done);
      if(k >= 0) return {ex, set: ex.sets[k]};
    }
    const after = grp.length ? grp[grp.length - 1] : i;
    for(let d = 1; d <= list.length; d++){
      const e = list[(after + d) % list.length];
      const k = e.sets.findIndex(s => !s.done);
      if(k >= 0) return {ex: e, set: e.sets[k]};
    }
    return null;
  }
  function firstUnchecked(){
    for(const e of A().ex){ const k = e.sets.findIndex(s => !s.done); if(k >= 0) return {ex: e, set: e.sets[k]}; }
    return null;
  }
  /* Enter / "Next": weight → reps (→ RPE) → log the set → first field of the next set */
  function advance(inp){
    const ex = findEx(inp.dataset.key), set = findSet(ex, inp.dataset.sid);
    if(!ex || !set) return;
    const fields = fieldsFor(typeOf(ex));
    const fi = fields.indexOf(inp.dataset.f);
    if(fi >= 0 && fi < fields.length - 1){ focusField(set.id, fields[fi + 1]); return; }
    if(!set.done && !toggleCheck(ex.key, set.id, {focus: true})) return;
    const nx = nextTarget(ex, set);
    if(nx && !nx.set.done){ if(focusField(nx.set.id, fieldsFor(typeOf(nx.ex))[0])) return; }
    inp.blur();
  }

  /* ------------------------------------------------------------------
     keypad accessory bar (docked above the on-screen keyboard)
     ------------------------------------------------------------------ */
  function stepInfo(ex, set, f){
    const type = typeOf(ex);
    if(f === 'w'){
      const idx = ex.sets.indexOf(set);
      const cur = isNum(set.w) ? set.w : ghostFor(ex, idx).w;
      const inc = Ex.inc(ex.exId, isNum(cur) ? cur : null) || (U.isLb() ? 5 * LB : 2.5);
      const step = round2(U.isLb() ? inc / LB : inc);
      return {step, label: F.n(step, 2)};
    }
    if(f === 'r') return {step: 1, label: '1'};
    if(f === 't') return type === 'cd' ? {step: 60, label: '1:00'} : {step: 5, label: '5s'};
    if(f === 'd') return {step: 0.1, label: '0.1'};
    return {step: 0.5, label: '0.5'};
  }
  function kbInner(inp){
    const ex = findEx(inp.dataset.key), set = findSet(ex, inp.dataset.sid);
    if(!ex || !set) return '';
    const f = inp.dataset.f, type = typeOf(ex);
    const st = stepInfo(ex, set, f);
    const fields = fieldsFor(type);
    const willLog = fields.indexOf(f) === fields.length - 1 && !set.done;
    const plates = f === 'w' && type === 'wr' && PLATE_EQ.includes(Ex.get(ex.exId).eq);
    return `<div class="wk-kb-in">
      <button class="wk-kb-b num" data-act="wk:kb" data-op="dec" aria-label="Decrease by ${esc(st.label)}">−${esc(st.label)}</button>
      <button class="wk-kb-b num" data-act="wk:kb" data-op="inc" aria-label="Increase by ${esc(st.label)}">+${esc(st.label)}</button>
      ${plates ? `<button class="wk-kb-b wk-kb-pl" data-act="wk:kb" data-op="plates" aria-label="Plate calculator">${ic('plate')}<span>Plates</span></button>` : ''}
      <span class="grow"></span>
      <span class="wk-kb-rest" id="wk-kb-rest">${ic('timer')}<span class="num"></span></span>
      <button class="wk-kb-b wk-kb-next" data-act="wk:kb" data-op="next">${willLog ? ic('check') + '<span>Log set</span>' : '<span>Next</span>' + ic('arrow-r')}</button>
    </div>`;
  }
  function showKb(inp){
    const bar = document.getElementById('wk-kb'); if(!bar) return;
    bar.innerHTML = kbInner(inp);
    bar.classList.add('show');
    document.body.classList.add('wk-kb-on');
    placeKb();
    Rest.paintKb();
  }
  function hideKb(){
    const bar = document.getElementById('wk-kb');
    if(bar) bar.classList.remove('show');
    document.body.classList.remove('wk-kb-on');
  }
  function placeKb(){
    const bar = document.getElementById('wk-kb');
    if(!bar || !bar.classList.contains('show')) return;
    const vv = window.visualViewport;
    const h = bar.offsetHeight || 56;
    const top = vv ? vv.offsetTop + vv.height - h : window.innerHeight - h;
    bar.style.transform = 'translate3d(0,' + Math.round(top) + 'px,0)';
  }
  let placeRaf = 0;
  const placeKbSoon = () => { cancelAnimationFrame(placeRaf); placeRaf = requestAnimationFrame(placeKb); };
  function kbOp(op){
    /* tolerate a tap that briefly blurred the input (the bar keeps a reference to it) */
    const inp = focusInp && focusInp.isConnected ? focusInp : null;
    if(!inp) return;
    if(op !== 'plates' && document.activeElement !== inp){ try{ inp.focus({preventScroll: true}); }catch(e){ inp.focus(); } }
    const ex = findEx(inp.dataset.key), set = findSet(ex, inp.dataset.sid);
    if(!ex || !set) return;
    if(op === 'next'){ advance(inp); return; }
    const f = inp.dataset.f, type = typeOf(ex), idx = ex.sets.indexOf(set);
    if(op === 'plates'){
      const kg = isNum(set.w) ? set.w : ghostFor(ex, idx).w;
      inp.blur();
      try{ Tools.plates(isNum(kg) ? kg : null); }catch(e){ logError(e, 'wk.plates'); }
      return;
    }
    const dir = op === 'inc' ? 1 : -1;
    const st = stepInfo(ex, set, f);
    const gh = ghostFor(ex, idx);
    let cur = isNum(set[f]) ? set[f] : (isNum(gh[f]) ? gh[f] : null);
    let v;
    if(f === 'w'){
      /* step from the value as displayed (lb shows 1 decimal: 132.3, never 132.28) */
      const d = cur == null ? 0 : (U.isLb() ? Math.round(U.toDisp(cur) * 10) / 10 : U.toDisp(cur));
      let nd = round2((cur == null && dir > 0) ? st.step : d + dir * st.step);
      if(type !== 'bw') nd = Math.max(0, nd);
      v = U.toKg(nd);
    } else if(f === 'd'){
      const d = cur == null ? 0 : U.distDisp(cur);
      v = U.distToKm(Math.max(0, round2(d + dir * st.step)));
    } else if(f === 'rpe'){
      v = clamp((cur == null ? 7 : cur) + (cur == null ? 0 : dir * st.step), 1, 10);
    } else {
      v = Math.max(0, (cur == null ? 0 : cur) + dir * st.step);
    }
    inp.value = fieldDisp(f, v);
    applyValue(ex, set, f, v, {fromStep: true});
    try{ inp.setSelectionRange(inp.value.length, inp.value.length); }catch(e){}
    haptic(6);
    if(f === 'w'){ const b = document.querySelector('#wk-kb [data-op="dec"]'); if(b){ const s2 = stepInfo(ex, set, f); if(b.textContent !== '−' + s2.label){ showKb(inp); } } }
  }
  /* focus tracking for the accessory bar + row highlight */
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if(!mounted || !el || !el.classList || !el.classList.contains('wk-in')) return;
    if(focusInp && focusInp !== el){ const r = focusInp.closest('.wk-row'); if(r) r.classList.remove('focus'); }
    focusInp = el;
    const row = el.closest('.wk-row'); if(row) row.classList.add('focus');
    try{ el.select(); }catch(_){}
    /* re-select after the tap's mouseup (iOS) — but never once the user has started typing */
    const v0 = el.value;
    setTimeout(() => { try{ if(document.activeElement === el && el.value === v0) el.setSelectionRange(0, el.value.length); }catch(_){} }, 0);
    showKb(el);
  });
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if(!el || !el.classList || !el.classList.contains('wk-in')) return;
    const row = el.closest('.wk-row'); if(row) row.classList.remove('focus');
    setTimeout(() => {
      const ae = document.activeElement;
      if(!(ae && ae.classList && ae.classList.contains('wk-in'))){ focusInp = null; hideKb(); }
    }, 80);
  });
  /* buttons on floating bars must not steal focus from the input */
  function keepFocus(el){
    const stop = (ev) => { if(ev.target.closest && ev.target.closest('button')) ev.preventDefault(); };
    el.addEventListener('pointerdown', stop);
    el.addEventListener('mousedown', stop);
  }

  /* ------------------------------------------------------------------
     rest timer (app-wide, timestamp based)
     ------------------------------------------------------------------ */
  function startRest(sec, key){
    const a = A(); if(!a) return;
    a.restEnd = Date.now() + sec * 1000; a.restTotal = sec; a.restKey = key || null;
    Rest.firedFor = null; Rest.lastBeep = null;
    save();
    Rest.ensure();
  }
  function clearRest(){
    const a = A();
    if(a){ a.restEnd = null; a.restKey = null; Store.saveActiveSoon(); }
    Rest.stop();
    App.updateChrome();
  }
  function adjustRest(delta){
    const a = A(); if(!a || !a.restEnd) return;
    const left = (a.restEnd - Date.now()) / 1000;
    if(left <= 0) return;
    if(left + delta <= 0){ clearRest(); return; }
    a.restEnd += delta * 1000;
    a.restTotal = Math.max(5, Math.round(Math.max((a.restTotal || 0) + delta, left + delta)));
    Rest.lastBeep = null;
    Store.saveActiveSoon();
    Rest.tick();
    haptic(6);
  }
  function nextUpLabel(){
    const a = A(); if(!a) return '';
    let ref = null;
    if(a.restKey){ for(const e of a.ex){ const s = e.sets.find(x => x.id === a.restKey); if(s){ ref = {ex: e, set: s}; break; } } }
    const nx = ref ? nextTarget(ref.ex, ref.set) : firstUnchecked();
    if(!nx || nx.set.done) return 'All sets done — finish when ready';
    const idx = nx.ex.sets.indexOf(nx.set);
    const val = setValueText(nx.ex, idx);
    if(ref && nx.ex === ref.ex) return 'Next: ' + setLabelLong(nx.ex, idx) + (val ? ' · ' + val : '');
    return 'Next: ' + Ex.name(nx.ex.exId) + (val ? ' · ' + val : '');
  }
  const Rest = {
    h: null, firedFor: null, lastBeep: null, sheet: null, state: null,
    ensure(){
      const a = A();
      if(a && isNum(a.restEnd)){
        if(this.firedFor == null && a.restEnd < Date.now() - 1500) this.firedFor = a.restEnd; /* ended while we were away: no late alarm */
        if(!this.h) this.h = setInterval(() => this.tick(), 250);
        this.tick();
      } else this.stop();
    },
    stop(){
      if(this.h){ clearInterval(this.h); this.h = null; }
      if(document.title !== APP_NAME) document.title = APP_NAME;
      this.paint(null);
    },
    tick(){
      const a = A();
      if(!a || !isNum(a.restEnd)){ this.stop(); return; }
      const ms = a.restEnd - Date.now();
      if(ms > 0){
        const sec = Math.ceil(ms / 1000);
        if(sec <= 3 && this.lastBeep !== sec && this.firedFor !== a.restEnd){ this.lastBeep = sec; Fx.beep('tick'); }
        const title = F.clock(sec) + ' · Rest';
        if(document.title !== title) document.title = title;
        this.paint({left: ms / 1000, sec, total: Math.max(1, a.restTotal || sec), over: false});
      } else {
        if(this.firedFor !== a.restEnd){
          this.firedFor = a.restEnd;
          if(-ms < 15000){ Fx.beep('done'); Fx.vibe([200, 100, 200]); Fx.flash(); }
        }
        const over = -ms / 1000;
        if(over > 120){ a.restEnd = null; a.restKey = null; Store.saveActiveSoon(); this.stop(); App.updateChrome(); return; }
        if(document.title !== APP_NAME) document.title = APP_NAME;
        this.paint({over: true, overSec: Math.floor(over)});
      }
    },
    paint(st){
      this.state = st;
      document.body.classList.toggle('wk-resting', !!st && mounted);
      const pill = document.getElementById('wk-rest');
      if(pill){
        pill.classList.toggle('show', !!st);
        if(st){
          pill.classList.toggle('over', !!st.over);
          const val = pill.querySelector('.wk-rest-val');
          if(st.over){
            setText(pill.querySelector('.wk-rest-time'), 'Rest over');
            setText(pill.querySelector('.wk-rest-of'), '+' + F.clock(st.overSec));
            setText(pill.querySelector('.wk-rest-sub'), nextUpLabel());
            setText(pill.querySelector('.wk-rest-skip'), 'Dismiss');
            if(val) val.style.strokeDashoffset = '0';
          } else {
            setText(pill.querySelector('.wk-rest-time'), F.clock(st.sec));
            setText(pill.querySelector('.wk-rest-of'), 'of ' + F.rest(st.total));
            setText(pill.querySelector('.wk-rest-sub'), nextUpLabel());
            setText(pill.querySelector('.wk-rest-skip'), 'Skip');
            if(val) val.style.strokeDashoffset = (RING_S * (1 - clamp(st.left / st.total, 0, 1))).toFixed(2);
          }
        }
      }
      this.paintKb();
      this.paintSheet();
    },
    paintKb(){
      const chip = document.getElementById('wk-kb-rest'); if(!chip) return;
      const st = this.state;
      const on = !!(st && !st.over);
      chip.classList.toggle('show', on);
      if(on) setText(chip.querySelector('span'), F.clock(st.sec));
    },
    paintSheet(){
      if(!this.sheet || this.sheet.closed) return;
      const el = this.sheet.el;
      const st = this.state;
      const time = el.querySelector('#wk-rs-time'), sub = el.querySelector('#wk-rs-sub'), val = el.querySelector('#wk-rs-val');
      const wrap = el.querySelector('.wk-rs');
      if(wrap){ wrap.classList.toggle('idle', !st); wrap.classList.toggle('over', !!(st && st.over)); }
      el.querySelectorAll('[data-rs-live]').forEach(b => { b.disabled = !(st && !st.over); });
      const skip = el.querySelector('#wk-rs-skip'); if(skip){ skip.disabled = !st; setText(skip, st && st.over ? 'Dismiss' : 'Skip'); }
      if(!st){ setText(time, F.clock(S.settings.restSec || 90)); setText(sub, 'Pick a time to start'); if(val) val.style.strokeDashoffset = RING_L.toFixed(2); return; }
      if(st.over){ setText(time, '+' + F.clock(st.overSec)); setText(sub, 'Rest over — go!'); if(val) val.style.strokeDashoffset = '0'; return; }
      setText(time, F.clock(st.sec));
      setText(sub, 'of ' + F.rest(st.total));
      if(val) val.style.strokeDashoffset = (RING_L * (1 - clamp(st.left / st.total, 0, 1))).toFixed(2);
    },
  };
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible' && A() && A().restEnd) Rest.ensure(); });

  function pillHtml(){
    return `<div class="wk-rest-top">
        <button class="wk-rest-main" data-act="wk:restSheet" aria-label="Open rest timer">
          <span class="wk-rest-ring"><svg viewBox="0 0 44 44" width="44" height="44"><circle class="wk-rest-trk" cx="22" cy="22" r="18" fill="none" stroke-width="4"/><circle class="wk-rest-val" cx="22" cy="22" r="18" fill="none" stroke-width="4" stroke-linecap="round" stroke-dasharray="${RING_S.toFixed(2)}" stroke-dashoffset="0"/></svg>${ic('timer')}</span>
          <span class="wk-rest-txt"><span class="wk-rest-time num">0:00</span><span class="wk-rest-of num"></span></span>
        </button>
        <button class="wk-rest-b wk-rest-adj num" data-act="wk:restAdj" data-v="-15" aria-label="15 seconds less">−15</button>
        <button class="wk-rest-b wk-rest-adj num" data-act="wk:restAdj" data-v="15" aria-label="15 seconds more">+15</button>
        <button class="wk-rest-b wk-rest-skip" data-act="wk:restSkip">Skip</button>
      </div>
      <button class="wk-rest-next" data-act="wk:restSheet">${ic('arrow-r')}<span class="wk-rest-sub"></span></button>`;
  }
  function openRestSheet(){
    blurActive();
    if(!A()) return;
    const body = `<div class="wk-rs idle">
        <div class="wk-rs-ring">
          <svg viewBox="0 0 220 220" width="220" height="220" aria-hidden="true"><circle class="wk-rs-trk" cx="110" cy="110" r="100" fill="none" stroke-width="12"/><circle class="wk-rs-val" id="wk-rs-val" cx="110" cy="110" r="100" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="${RING_L.toFixed(2)}" stroke-dashoffset="${RING_L.toFixed(2)}"/></svg>
          <div class="wk-rs-c"><div class="wk-rs-time num" id="wk-rs-time"></div><div class="wk-rs-sub" id="wk-rs-sub"></div></div>
        </div>
        <div class="wk-rs-btns">
          <button class="btn" data-act="wk:restAdj" data-v="-15" data-rs-live="1">−15 s</button>
          <button class="btn" data-act="wk:restAdj" data-v="15" data-rs-live="1">+15 s</button>
          <button class="btn tinted" data-act="wk:restSkip" id="wk-rs-skip">Skip</button>
        </div>
        <div class="wk-rs-lbl">Start a new timer</div>
        <div class="wk-rs-presets">${REST_PRESETS.map(p => `<button class="wk-rs-p num" data-act="wk:restPreset" data-v="${p}">${F.rest(p)}</button>`).join('')}</div>
        <div class="list wk-rs-auto"><div class="lrow"><span class="lr-icon accent">${ic('repeat')}</span><span class="lr-main"><span class="lr-title" style="display:block">Auto-start after each set</span><span class="lr-sub" style="display:block">Uses each exercise’s rest time</span></span><span class="lr-right">${UI.switch('wk:autoRest', S.settings.autoRest)}</span></div></div>
      </div>`;
    Rest.sheet = UI.sheet({title: 'Rest timer', body, cls: 'wk-rs-sheet', onClose: () => { Rest.sheet = null; }});
    if(A().restEnd) Rest.tick(); else Rest.paintSheet();
  }

  /* ------------------------------------------------------------------
     floating UI (rest pill + keypad bar) lives on <body> while mounted
     ------------------------------------------------------------------ */
  function ensureFloating(){
    if(!document.getElementById('wk-rest')){
      const p = document.createElement('div');
      p.id = 'wk-rest'; p.className = 'wk-rest'; p.setAttribute('role', 'timer');
      p.innerHTML = pillHtml();
      keepFocus(p);
      document.body.appendChild(p);
    }
    if(!document.getElementById('wk-kb')){
      const b = document.createElement('div');
      b.id = 'wk-kb'; b.className = 'wk-kb'; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Set input tools');
      keepFocus(b);
      document.body.appendChild(b);
    }
    if(!vvBound && window.visualViewport){
      window.visualViewport.addEventListener('resize', placeKbSoon);
      window.visualViewport.addEventListener('scroll', placeKbSoon);
      vvBound = true;
    }
  }
  function removeFloating(){
    ['wk-rest', 'wk-kb'].forEach(id => { const el = document.getElementById(id); if(el) el.remove(); });
    document.body.classList.remove('wk-kb-on', 'wk-resting');
  }

  /* ------------------------------------------------------------------
     route
     ------------------------------------------------------------------ */
  function onTick(){
    if(!mounted || !A()) return;
    const c = document.getElementById('wk-clock');
    if(c) setText(c, F.clock(Workout.elapsed()));
  }
  function autosize(t){ if(!t) return; t.style.height = 'auto'; t.style.height = Math.min(320, Math.max(72, t.scrollHeight + 2)) + 'px'; }
  function mount(){
    const a = A();
    mounted = true;
    if(!a) return;
    a.open = true; Store.saveActiveSoon();
    try{ document.documentElement.style.overflowAnchor = 'none'; }catch(e){}
    Wake.on();
    ensureFloating();
    Tick.on(onTick);
    patchProgress();
    autosize(document.getElementById('wk-notes'));
    Rest.ensure();
  }
  function unmount(){
    mounted = false;
    Tick.off(onTick);
    collapseTimers.forEach(h => clearTimeout(h)); collapseTimers.clear();
    focusInp = null;
    removeFloating();
    try{ document.documentElement.style.overflowAnchor = ''; }catch(e){}
    if(Rest.sheet && !Rest.sheet.closed) Rest.sheet = null;
    const a = A();
    if(a){ a.open = false; Store.saveActiveSoon(); }
  }
  Router.register('workout', {tab: null, full: true, render, mount, unmount});

  /* ------------------------------------------------------------------
     exercise-level actions
     ------------------------------------------------------------------ */
  function exFromRow(row){
    const t = Ex.type(row.exId);
    const n = clamp(parseInt(row.sets, 10) || 3, 1, 20);
    const pref = Ex.prefs(row.exId);
    const lo = isNum(row.lo) ? row.lo : null;
    const hi = isNum(row.hi) ? row.hi : lo;
    return {key: uid('e'), exId: row.exId, note: row.note || pref.note || '', rest: isNum(row.rest) ? row.rest : null,
      lo: (t === 'wr' || t === 'bw') ? lo : null, hi: (t === 'wr' || t === 'bw') ? hi : null, link: !!row.link,
      w0: isNum(row.w) ? row.w : null, sets: Array.from({length: n}, () => blankSet('n'))};
  }
  function quickView(key){
    blurActive();
    const ex = findEx(key); if(!ex) return;
    const a = A();
    const def = Ex.get(ex.exId), type = typeOf(ex);
    const hist = Calc.lastN(ex.exId, 3, a.start, a.editingId);
    const rec = Calc.records(ex.exId);
    const tags = [UI.tag(Ex.muscleName(def.m), 'accent')].concat((def.m2 || []).slice(0, 3).map(mm => UI.tag(Ex.muscleName(mm)))).concat(def.eq ? [UI.tag(Ex.equipName(def.eq))] : []).join('');
    const stats = [];
    if(type === 'wr' || type === 'bw'){
      if(rec.e1rm && type === 'wr') stats.push(UI.stat({label: 'Est. 1RM', value: U.fmt(rec.e1rm.v), sub: D.rel(rec.e1rm.date)}));
      if(rec.weight && rec.weight.v > 0) stats.push(UI.stat({label: type === 'bw' ? 'Most added' : 'Heaviest', value: U.fmt(rec.weight.v), sub: D.rel(rec.weight.date)}));
      if(rec.reps1) stats.push(UI.stat({label: 'Most reps', value: String(rec.reps1.v), sub: D.rel(rec.reps1.date)}));
      if(rec.setVol && type === 'wr') stats.push(UI.stat({label: 'Best set volume', value: F.vol(rec.setVol.v), sub: F.set(rec.setVol.set, type)}));
    } else if(type === 't' && rec.time){
      stats.push(UI.stat({label: 'Longest hold', value: F.clock(rec.time.v), sub: D.rel(rec.time.date)}));
    } else if(type === 'cd' && rec.distance){
      stats.push(UI.stat({label: 'Longest', value: F.n(U.distDisp(rec.distance.v), 2) + ' ' + U.distLabel(), sub: D.rel(rec.distance.date)}));
    }
    if(rec.sessions) stats.push(UI.stat({label: 'Workouts', value: String(rec.sessions), sub: 'since ' + D.short(rec.first)}));
    const steps = Array.isArray(def.steps) ? def.steps : [];
    const body = `<div class="wk-qv">
      <div class="wrap wk-qv-tags">${tags}</div>
      ${def.cue ? `<div class="wk-qv-cue">${ic('bolt')}<span>${esc(def.cue)}</span></div>` : ''}
      ${steps.length ? `<ol class="wk-qv-steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
      <div class="wk-qv-hd">Recent</div>
      ${hist.length ? `<div class="list">${hist.map(h => {
        const ws = h.sets.filter(s => Calc.isWork(s));
        return `<div class="lrow"><span class="lr-main"><span class="lr-title" style="display:block">${esc(D.rel(h.date))}</span><span class="lr-sub num" style="display:block;white-space:normal">${esc(compactSets(ws, type))}</span></span><span class="lr-right xsmall">${esc(F.set(Calc.best(ws, type), type))}</span></div>`;
      }).join('')}</div>` : `<div class="wk-qv-none">${ic('sparkle')}<span>No history yet — your first sets will show up here.</span></div>`}
      ${stats.length ? `<div class="wk-qv-hd">Records</div><div class="stat-grid">${stats.slice(0, 4).join('')}</div>` : ''}
      <button class="btn tinted block mt-4" data-act="wk:fullEx"${attrs({id: ex.exId})}>${ic('chart')}Full details</button>
    </div>`;
    UI.sheet({title: def.name, body, cls: 'wk-qv-sheet'});
  }
  async function swapEx(ex){
    const a = A();
    const sims = Ex.similar(ex.exId).slice(0, 8);
    const opts = sims.map(e => {
      const l = Calc.last(e.id, a.start, a.editingId);
      const t = e.t || 'wr';
      const b = l ? Calc.best(l.sets, t) : null;
      const eq = e.eq && e.eq !== 'other' ? Ex.equipName(e.eq) + ' · ' : '';
      return {value: e.id, label: e.name, sub: eq + (b ? 'Last ' + F.set(b, t) + ' · ' + lcRel(l.date) : 'No history yet'), iconHtml: exTileHtml(e)};
    });
    opts.push({value: '__search', label: 'Search all exercises…', icon: 'search'});
    let v = await UI.choose({title: 'Swap ' + Ex.name(ex.exId), options: opts});
    if(v === undefined || !A()) return;
    if(v === '__search'){
      let ids = [];
      try{ ids = await ExUI.pick({multi: false, title: 'Swap exercise', exclude: [ex.exId]}) || []; }catch(e){ logError(e, 'wk.pick'); }
      if(!ids.length || !A()) return;
      v = ids[0];
    }
    if(!v || v === ex.exId) return;
    const tpl = a.tplId ? Tpl.get(a.tplId) : null;
    let updateTpl = false, oneOff = !!ex.oneOff;
    if(tpl && !a.editingId && tpl.ex.some(r => r.exId === ex.exId)){
      const u = await UI.choose({title: 'Also update the routine?', options: [
        {value: 'no', label: 'Just this workout', sub: '“' + tpl.name + '” stays the same', icon: 'check'},
        {value: 'yes', label: 'Also update routine', sub: 'Use ' + Ex.name(v) + ' in “' + tpl.name + '” from now on', icon: 'refresh'},
      ]});
      if(!A() || !findEx(ex.key)) return;
      updateTpl = u === 'yes';
      /* a one-off swap is remembered so the summary never offers to put it into the routine */
      oneOff = !updateTpl;
    }
    const old = ex.exId, t = Ex.type(v);
    ex.exId = v;
    if(oneOff) ex.oneOff = true; else delete ex.oneOff;
    ex.note = Ex.prefs(v).note || '';
    ex.w0 = null;
    if(t !== 'wr' && t !== 'bw'){ ex.lo = null; ex.hi = null; }
    else if(!isNum(ex.lo) && t === 'wr'){ ex.lo = 8; ex.hi = 12; }
    ex.sets.forEach(s => { prState.delete(s.id); delete s.g; });
    metaCache.delete(ex.key);
    if(updateTpl){ const row = tpl.ex.find(r => r.exId === old); if(row){ row.exId = v; Store.commit(); } }
    rerenderCard(ex);
    save();
    UI.toast(updateTpl ? 'Swapped — routine updated' : 'Swapped to ' + Ex.name(v), {type: 'ok'});
  }
  /* tinted icon tile for exercise rows in choose sheets (matches the exercise picker) */
  function exTileHtml(e){
    const icon = e.t === 't' ? 'timer' : e.t === 'cd' ? 'pulse' : (EQ_ICON[e.eq] || 'dumbbell');
    return `<span class="wk-tile" style="--wk-t:var(${TONE[e.m] || '--text-3'})">${ic(icon)}</span>`;
  }
  function addWarmup(ex){
    const firstWork = ex.sets.findIndex(s => s.k !== 'w');
    let kg = null;
    if(firstWork >= 0){ const s = ex.sets[firstWork]; kg = isNum(s.w) ? s.w : ghostFor(ex, firstWork).w; }
    if(!isNum(kg) || kg <= 0){ UI.toast('Enter your working weight first'); return; }
    let ws = [];
    try{ ws = Tools.warmup(ex.exId, kg) || []; }catch(e){ logError(e, 'wk.warmup'); }
    ws = ws.filter(w => w && isNum(w.w));
    if(!ws.length){ UI.toast('No warm-up needed'); return; }
    ex.sets = ex.sets.filter(s => !(s.k === 'w' && !s.done && !s.edited));
    const sets = ws.map(w => Object.assign(blankSet('w'), {g: {w: w.w, r: isNum(w.r) ? w.r : null}}));
    ex.sets = sets.concat(ex.sets);
    expanded.add(ex.key);
    rerenderCard(ex);
    save();
    UI.toast('Added ' + plural(sets.length, 'warm-up set'), {type: 'ok'});
  }
  async function restMenu(ex){
    blurActive();
    const cur = restSecFor(ex);
    const def = S.settings.restSec;
    /* the current and default values are always listed, even when they're not one of the presets */
    const vals = [...new Set(REST_OPTS.concat([cur, def].filter(x => isNum(x) && x >= 0)))].sort((x, y) => x - y);
    const v = await UI.choose({title: 'Rest after each set', value: cur,
      options: vals.map(sec => ({value: sec, label: F.rest(sec), sub: sec === def ? 'Your default' : ''})),
      footnote: 'Saved for ' + Ex.name(ex.exId) + ' in future workouts too.'});
    if(v === undefined || !A() || !findEx(ex.key)) return;
    ex.rest = v;
    Ex.setPref(ex.exId, {rest: v});
    rerenderCard(ex);
    save();
    UI.toast(v ? 'Rest set to ' + F.rest(v) : 'Rest timer off for this exercise', {type: 'ok'});
  }
  async function editNote(ex){
    blurActive();
    const v = await UI.prompt({title: 'Exercise note', msg: 'Shown every time you do ' + Ex.name(ex.exId) + '.', value: ex.note || '', placeholder: 'e.g. Seat on 4, wide grip', ok: 'Save note', maxlength: 160});
    if(v == null || !A() || !findEx(ex.key)) return;
    ex.note = v.trim();
    Ex.setPref(ex.exId, {note: ex.note});
    rerenderCard(ex);
    save();
  }
  /* reorder: links survive only between exercises that stay adjacent */
  function moveEx(ex, dir){
    const a = A(); const i = a.ex.indexOf(ex), j = i + dir;
    if(i < 0 || j < 0 || j >= a.ex.length) return;
    const pairs = new Set();
    for(let k = 0; k < a.ex.length - 1; k++) if(a.ex[k].link && a.ex[k] !== ex && a.ex[k + 1] !== ex) pairs.add(a.ex[k].key + '>' + a.ex[k + 1].key);
    a.ex[i] = a.ex[j]; a.ex[j] = ex;
    a.ex.forEach((e, k) => { e.link = k < a.ex.length - 1 && pairs.has(e.key + '>' + a.ex[k + 1].key); });
    renderList();
    save();
    const card = document.getElementById('wk-c-' + ex.key);
    if(card){ card.scrollIntoView({block: 'center', behavior: 'smooth'}); card.classList.add('wk-flash'); setTimeout(() => card.classList.remove('wk-flash'), 900); }
  }
  function removeEx(ex){
    const a = A(); const i = a.ex.indexOf(ex);
    if(i < 0) return;
    const prevLink = i > 0 ? a.ex[i - 1].link : false;
    a.ex.splice(i, 1);
    if(i > 0 && !ex.link) a.ex[i - 1].link = false;
    renderList();
    save();
    UI.toast('Removed ' + Ex.name(ex.exId), {action: {label: 'Undo', fn: () => {
      const b = A(); if(!b || b.ex.includes(ex)) return;
      const at = Math.min(i, b.ex.length);
      b.ex.splice(at, 0, ex);
      if(at > 0 && b.ex[at - 1]) b.ex[at - 1].link = prevLink;
      renderList();
      save();
    }}});
  }
  function toggleLink(ex, on){
    const a = A(); const i = a.ex.indexOf(ex);
    if(on){ ex.link = true; }
    else { ex.link = false; if(i > 0) a.ex[i - 1].link = false; }
    renderList();
    save();
    UI.toast(on ? 'Superset created — rest starts after the last exercise' : 'Removed from superset');
  }
  async function exMenu(key){
    blurActive();
    const a = A(); const ex = findEx(key); if(!ex) return;
    const i = a.ex.indexOf(ex), last = i === a.ex.length - 1, type = typeOf(ex);
    const inGroup = (ex.link && !last) || (i > 0 && a.ex[i - 1].link);
    const rest = restSecFor(ex);
    const live = isLive();
    const opts = [
      {value: 'swap', label: 'Swap exercise', sub: 'Keeps the sets you entered', icon: 'swap'},
      type === 'wr' ? {value: 'warm', label: 'Add warm-up sets', sub: 'Ramp up to your working weight', icon: 'flame'} : null,
      live ? {value: 'rest', label: 'Rest timer for this exercise', sub: rest ? F.rest(rest) + ' after each set' : 'Off', icon: 'timer'} : null,
      {value: 'note', label: ex.note ? 'Edit exercise note' : 'Add exercise note', sub: ex.note || 'Seat height, grip, cues…', icon: 'note'},
      !last && !ex.link ? {value: 'link', label: 'Link with next exercise', sub: 'Superset with ' + Ex.name(a.ex[i + 1].exId), icon: 'link'} : null,
      inGroup ? {value: 'unlink', label: 'Unlink', sub: 'Remove from superset', icon: 'link'} : null,
      i > 0 ? {value: 'up', label: 'Move up', icon: 'arrow-up'} : null,
      !last ? {value: 'down', label: 'Move down', icon: 'arrow-down'} : null,
      {value: 'remove', label: 'Remove exercise', icon: 'trash', danger: true},
    ].filter(Boolean);
    const v = await UI.choose({title: Ex.name(ex.exId), options: opts});
    if(v === undefined || !A() || !findEx(key)) return;
    if(v === 'swap') return swapEx(ex);
    if(v === 'warm') return addWarmup(ex);
    if(v === 'rest') return restMenu(ex);
    if(v === 'note') return editNote(ex);
    if(v === 'link') return toggleLink(ex, true);
    if(v === 'unlink') return toggleLink(ex, false);
    if(v === 'up') return moveEx(ex, -1);
    if(v === 'down') return moveEx(ex, 1);
    if(v === 'remove') return removeEx(ex);
  }
  async function setMenu(key, sid){
    blurActive();
    const ex = findEx(key), set = findSet(ex, sid);
    if(!ex || !set) return;
    const idx = ex.sets.indexOf(set);
    const v = await UI.choose({title: setLabelLong(ex, idx), value: set.k, options: [
      {value: 'w', label: 'Warm-up', sub: 'Not counted in records or volume', icon: 'flame'},
      {value: 'n', label: 'Normal', sub: 'A regular working set', icon: 'dumbbell'},
      {value: 'd', label: 'Drop set', sub: 'Lighter weight straight after a set', icon: 'arrow-down'},
      {value: 'f', label: 'Failure', sub: 'Taken to failure', icon: 'bolt'},
      {value: 'del', label: 'Delete set', icon: 'trash', danger: true},
    ]});
    if(v === undefined || v === set.k || !findSet(findEx(key), sid)) return;
    if(v === 'del'){ deleteSet(ex, set); return; }
    set.k = v;
    delete set.g;
    prState.delete(set.id);
    rerenderCard(ex);
    save();
  }
  function deleteSet(ex, set){
    const i = ex.sets.indexOf(set); if(i < 0) return;
    ex.sets.splice(i, 1);
    prState.delete(set.id);
    if(A() && A().restKey === set.id) clearRest();
    rerenderCard(ex);
    save();
    UI.toast('Set deleted', {action: {label: 'Undo', fn: () => {
      const e2 = findEx(ex.key); if(!e2 || e2.sets.includes(set)) return;
      e2.sets.splice(Math.min(i, e2.sets.length), 0, set);
      rerenderCard(e2);
      save();
    }}});
  }
  function addSet(key){
    const ex = findEx(key); if(!ex) return;
    const type = typeOf(ex);
    const ns = blankSet('n');
    /* an extra set repeats the last working set (what was typed, else its ghost) so one tap logs it */
    let src = -1;
    for(let i = ex.sets.length - 1; i >= 0; i--) if(ex.sets[i].k === 'n' || ex.sets[i].k === 'f'){ src = i; break; }
    if(src >= 0){
      const l = ex.sets[src], gh = ghostFor(ex, src);
      const g = {};
      ['w', 'r', 't', 'd'].forEach(f => { const v = isNum(l[f]) ? l[f] : gh[f]; if(isNum(v)) g[f] = v; });
      if(Object.keys(g).length) ns.g = g;
    }
    ex.sets.push(ns);
    const rows = document.querySelector('#wk-c-' + ex.key + ' .wk-rows');
    if(rows && rows.querySelector('.wk-row')){
      rows.insertAdjacentHTML('beforeend', rowHtml(ex, ex.sets.length - 1, type, fieldsFor(type)));
      const r = rowEl(ns.id); if(r) r.classList.add('wk-new');
      patchCardState(ex, false);
      const meta = document.querySelector('#wk-c-' + ex.key + ' .wk-target .grow');
      if(meta){ const parts = meta.textContent.split(' · '); parts[0] = plural(ex.sets.filter(s => s.k !== 'w').length, 'set'); meta.textContent = parts.join(' · '); }
      patchProgress();
    } else rerenderCard(ex);
    save();
    haptic(8);
  }
  async function addExercises(){
    blurActive();
    const a = A(); if(!a) return;
    let ids = [];
    try{ ids = await ExUI.pick({multi: true, title: 'Add exercises', exclude: a.ex.map(e => e.exId)}) || []; }catch(e){ logError(e, 'wk.pick'); }
    const b = A();
    if(!b || !ids.length) return;
    const tpl = b.tplId ? Tpl.get(b.tplId) : null;
    const added = ids.filter(id => id && Ex.exists(id)).map(id => {
      const row = tpl ? tpl.ex.find(r => r.exId === id) : null;
      const t = Ex.type(id);
      const base = row ? row : {exId: id, sets: 3, lo: t === 'wr' ? 8 : null, hi: t === 'wr' ? 12 : null, rest: null, note: ''};
      const e = exFromRow(Object.assign({}, base, {link: false}));
      return e;
    });
    if(!added.length) return;
    b.ex.push(...added);
    renderList();
    save();
    const card = document.getElementById('wk-c-' + added[0].key);
    if(card) setTimeout(() => scrollToEl(card), 60);
    UI.toast('Added ' + (added.length === 1 ? Ex.name(added[0].exId) : plural(added.length, 'exercise')), {type: 'ok'});
  }
  function loadTpl(id){
    const a = A(); const tpl = Tpl.get(id);
    if(!a || !tpl) return;
    a.tplId = tpl.id;
    a.name = tpl.name;
    if(tpl.light) a.bonus = true;
    a.ex = a.ex.concat(tpl.ex.filter(r => r && Ex.exists(r.exId)).map(exFromRow));
    tpl.lastUsed = Date.now(); Store.commit();
    save();
    Router.refresh();
  }
  async function renameWorkout(){
    blurActive();
    const a = A(); if(!a) return;
    const v = await UI.prompt({title: 'Workout name', value: a.name, placeholder: 'e.g. Push day', ok: 'Save', maxlength: 60});
    if(v == null || !A()) return;
    const name = v.trim().slice(0, 60);
    if(!name) return;
    A().name = name;
    save();
    setText(document.getElementById('wk-name'), name);
  }

  /* ------------------------------------------------------------------
     finish / discard
     ------------------------------------------------------------------ */
  function stripSet(s, type){
    const o = {};
    if(type === 'wr' || type === 'bw'){ o.w = isNum(s.w) ? s.w : 0; o.r = isNum(s.r) ? s.r : 0; }
    else if(type === 't'){ o.t = s.t; }
    else { if(isNum(s.d) && s.d > 0) o.d = s.d; if(isNum(s.t) && s.t > 0) o.t = s.t; }
    o.k = s.k || 'n';
    if(isNum(s.rpe)) o.rpe = s.rpe;
    return o;
  }
  /* values an unchecked-but-filled set would be saved with (typed values, ghosts for the rest) */
  function uncheckedVals(ex, set){
    const idx = ex.sets.indexOf(set), type = typeOf(ex), gh = ghostFor(ex, idx);
    const pick = (f) => (isNum(set[f]) ? set[f] : (gh && isNum(gh[f]) ? gh[f] : null));
    if(type === 'wr'){ const w = pick('w'); return (w == null || !(set.r > 0)) ? null : {w, r: set.r}; }
    if(type === 'bw'){ const w = pick('w'); return set.r > 0 ? {w: w == null ? 0 : w, r: set.r} : null; }
    if(type === 't') return set.t > 0 ? {t: set.t} : null;
    return {d: set.d, t: set.t};
  }
  /* fill an unchecked-but-filled set from its ghosts; true when it is now valid */
  function acceptUnchecked(ex, set){
    const v = uncheckedVals(ex, set);
    if(!v) return false;
    if('w' in v) set.w = v.w;
    set.done = true; set.at = set.at || Date.now();
    return true;
  }
  function latestBodyweight(date){
    let best = null;
    (S.body || []).forEach(b => { if(b && isNum(b.w) && b.date <= date && (!best || b.date > best.date)) best = b; });
    return best && D.diff(date, best.date) <= 60 ? best.w : null;
  }
  /* Long gaps between sets (phone left on the bench overnight, a draft resumed hours later) are pauses,
     not training: each gap over 3 h counts as 5 min, so a session never claims 26 hours. */
  function activeStart(b, end){
    const ats = [];
    b.ex.forEach(e => e.sets.forEach(s => { if(s.done && isNum(s.at) && s.at > b.start && s.at < end) ats.push(s.at); }));
    ats.sort((x, y) => x - y);
    let prev = b.start, skip = 0;
    ats.concat([end]).forEach(t => { const gap = t - prev; if(gap > PAUSE_GAP_MS) skip += gap - PAUSE_KEEP_MS; prev = t; });
    return b.start + skip;
  }
  function storageProblem(){
    if(Store.loadFailed) return 'Your saved data couldn’t be read, so nothing new can be saved yet. Your workout is still open — fix the data problem from Home, then tap Finish again.';
    if(!Store.storageOk) return 'This browser is blocking storage (private browsing?), so the workout can’t be saved here. It’s still open — nothing is lost while this screen stays open. Export a backup in Profile › Backup & data.';
    return 'Your phone has run out of storage for ' + APP_NAME + ', so this workout wasn’t saved. It’s still open — nothing is lost. Export a backup in Profile › Backup & data, free up some space, then tap Finish again.';
  }
  async function finish(o){
    o = o || {};
    if(finish.busy) return;
    finish.busy = true;
    try{ await finishFlow(o); }
    finally{ finish.busy = false; }
  }
  async function finishFlow(o){
    blurActive();
    const a = A(); if(!a) return;
    const unchecked = [];
    a.ex.forEach(e => { const t = typeOf(e); e.sets.forEach(s => { if(!s.done && filled(s, t)) unchecked.push({e, s}); }); });
    const done = doneCount(a);
    if(!o.auto){
      if(!done && !unchecked.length){
        if(a.editingId){
          const ok = await UI.confirm({title: 'No sets left', msg: 'Discard your changes? The saved workout stays as it was.', ok: 'Discard changes', cancel: 'Keep editing', danger: true});
          if(ok && A()) discardNow();
          return;
        }
        const ok = await UI.confirm({title: 'Nothing logged yet — discard this workout?', msg: 'Check off sets as you go, then tap Finish to save them.', ok: 'Discard workout', cancel: 'Keep training', danger: true});
        if(ok && A()) discardNow();
        return;
      }
      if(unchecked.length){
        const n = unchecked.length;
        const opts = [{value: 'all', label: 'Log ' + plural(n, 'unchecked set') + ' too', sub: 'They have values filled in', icon: 'check'}];
        if(done) opts.push({value: 'done', label: 'Only completed sets', sub: plural(done, 'set') + ' will be saved', icon: 'list'});
        opts.push({value: 'keep', label: 'Keep training', icon: 'play'});
        const v = await UI.choose({title: 'You have ' + plural(n, 'unchecked set'), options: opts});
        if(!A()) return;
        if(v === 'all'){
          /* the same typo guard as ticking a set by hand */
          const bad = unchecked.map(({e, s}) => { const vals = uncheckedVals(e, s); const odd = vals && oddValue(e, s, vals, typeOf(e)); return odd ? {e, s, vals, odd} : null; }).find(Boolean);
          if(bad){
            const yes = await UI.confirm({icon: 'warn', title: 'Double-check before saving', msg: Ex.name(bad.e.exId) + ': ' + F.set(bad.vals, typeOf(bad.e)) + ' looks far off for you. Save it anyway?', ok: 'Save anyway', cancel: 'Fix it'});
            if(!A()) return;
            if(!yes){ setTimeout(() => focusField(bad.s.id, bad.odd.fields[0]), 30); return; }
          }
          unchecked.forEach(({e, s}) => acceptUnchecked(e, s));
        }
        else if(v !== 'done') return;
      } else if(!a.editingId){
        /* sets left untouched: one tap on Finish (top corner, easy to hit) must not end the workout */
        const left = sum(a.ex, e => e.sets.filter(s => !s.done).length);
        if(left > 0){
          const notStarted = a.ex.filter(e => e.sets.length && !e.sets.some(s => s.done)).length;
          const bits = [];
          if(notStarted) bits.push(plural(notStarted, 'exercise') + ' not started');
          bits.push(done + ' of ' + plural(done + left, 'set') + ' done');
          const ok = await UI.confirm({icon: 'check', title: a.past ? 'Save this workout?' : 'Finish workout?',
            msg: bits.join(' · ') + '. Sets you didn’t check won’t be saved.',
            ok: a.past ? 'Save workout' : 'Finish & save', cancel: a.past ? 'Keep logging' : 'Keep training'});
          if(!ok || !A()) return;
        }
      }
    }
    const b = A(); if(!b) return;
    const editing = b.editingId ? Calc.getSession(b.editingId) : null;
    const exs = [];
    b.ex.forEach(e => {
      const t = typeOf(e);
      const sets = e.sets.filter(s => s.done).map(s => stripSet(s, t)).filter(s => Calc.valid(s, t));
      if(!sets.length) return;
      const out = {exId: e.exId};
      if(e.note) out.note = e.note;
      if(e.link) out.link = true;
      if(e.oneOff) out.oneOff = true;
      out.sets = sets;
      exs.push(out);
    });
    /* links must point at an exercise that was saved */
    for(let i = 0; i < exs.length; i++) if(exs[i].link && i === exs.length - 1) delete exs[i].link;
    if(!exs.length){
      discardNow({msg: b.editingId ? 'No sets left — changes discarded' : 'No completed sets — nothing saved'});
      return;
    }
    const nowMs = Date.now();
    const tpl = !editing && b.tplId ? Tpl.get(b.tplId) : null;
    const undo = {idx: -1, prev: null, tplUsed: tpl ? tpl.lastUsed : undefined, persisted: S.meta.wkPersisted};
    let session, id;
    if(editing){
      id = editing.id;
      session = Object.assign({}, editing, {name: b.name, notes: (b.notes || '').trim(), ex: exs});
      const idx = S.sessions.findIndex(x => x.id === id);
      undo.idx = idx; undo.prev = idx >= 0 ? S.sessions[idx] : null;
      if(idx >= 0) S.sessions[idx] = session; else S.sessions.push(session);
    } else {
      id = uid('s_');
      let start = b.start, end = null, dur = null, date = b.date || D.fromTs(b.start);
      if(!b.past){
        const lastAt = lastSetAt(b);
        end = (o.forceEnd && lastAt) ? lastAt + 60e3 : (lastAt && nowMs - lastAt > 20 * 60e3) ? lastAt + 60e3 : nowMs;
        if(end < b.start) end = b.start;
        start = activeStart(b, end);
        if(start !== b.start) date = D.fromTs(start);
        dur = Math.round((end - start) / 1000);
      }
      session = {id, tplId: b.tplId || null, name: b.name || 'Workout', date, start, end, dur, ex: exs, notes: (b.notes || '').trim(), rating: 0, improved: []};
      if(b.bonus) session.bonus = true;
      if(b.place === 'home') session.place = 'home';
      const bw = latestBodyweight(session.date);
      if(isNum(bw)) session.bw = bw;
      S.sessions.push(session);
      if(tpl && !b.past) tpl.lastUsed = nowMs;
    }
    const firstEver = !editing && (S.sessions.length === 1 || !S.meta.wkPersisted);
    if(firstEver) S.meta.wkPersisted = Date.now();
    S.active = null;
    Store.commit();
    Store.saveSoon.cancel();
    const savedMain = Store.flush();
    Store.saveActiveSoon.cancel();
    const savedDraft = savedMain && Store.flushActive();
    if(!savedMain || !savedDraft){
      /* NOT stored: put everything back exactly as it was and keep the workout open — never show a summary for it */
      if(editing){ if(undo.idx >= 0) S.sessions[undo.idx] = undo.prev; else S.sessions = S.sessions.filter(x => x !== session); }
      else { const i = S.sessions.indexOf(session); if(i >= 0) S.sessions.splice(i, 1); }
      if(tpl) tpl.lastUsed = undo.tplUsed;
      if(undo.persisted === undefined) delete S.meta.wkPersisted; else S.meta.wkPersisted = undo.persisted;
      S.active = b;
      Store.commit();
      if(savedMain){ Store.saveSoon.cancel(); Store.flush(); }   /* the session did reach storage: take it out again */
      Store.saveActiveSoon.cancel(); Store.flushActive();
      App.updateChrome();
      await UI.alert({icon: 'warn', title: editing ? 'Changes not saved' : 'Workout not saved', msg: storageProblem()});
      return;
    }
    Rest.stop();
    Wake.off();
    document.title = APP_NAME;
    resetUiState();
    if(firstEver){ try{ Store.persist(); }catch(e){} }
    let newAch = [];
    if(!editing){ try{ newAch = Ach.check() || []; }catch(e){ logError(e, 'wk.ach'); } if(newAch.length) Store.commit(); }
    haptic([20, 40, 30]);
    const params = {id, ach: newAch.map(x => x.id), edited: !!editing};
    const rs = Router.routes();
    const below = rs.length > 1 ? rs[rs.length - 2] : null;
    const onWk = Router.cur() && Router.cur().name === 'workout';
    if(!Router.defs.summary){ Router.tab('home'); UI.toast(editing ? 'Workout updated' : 'Workout saved', {type: 'ok'}); }
    else if(onWk && below && below.name === 'summary' && below.params && below.params.id === id){
      /* edited from that workout's summary: return to it instead of stacking a second one */
      Router.back();
      Router.replace('summary', params);
    }
    else if(onWk) Router.replace('summary', params);
    else {
      /* finished from outside the workout screen (stale draft on Home): Home stays underneath so Back returns there */
      Router.tab('home');
      Router.go('summary', params);
    }
  }
  function resetUiState(){
    metaCache = new Map();
    expanded.clear();
    prState.clear();
    collapseTimers.forEach(h => clearTimeout(h)); collapseTimers.clear();
  }
  /* drop the active workout right away (undo toast restores it) */
  function discardNow(o){
    o = o || {};
    const a = A(); if(!a) return;
    const backup = deepClone(a);
    const editing = !!a.editingId;
    const onScreen = Router.cur() && Router.cur().name === 'workout';
    S.active = null;
    Rest.stop();
    Store.saveActiveSoon.cancel(); Store.flushActive();
    Wake.off();
    document.title = APP_NAME;
    resetUiState();
    if(onScreen){ if(editing && Router.entries.length > 1) Router.back(); else Router.tab('home'); }
    Store.commit();
    App.updateChrome();
    UI.toast(o.msg || (editing ? 'Changes discarded' : 'Workout discarded'), {ms: 6000, action: {label: 'Undo', fn: () => {
      if(S.active){ UI.toast('Finish your current workout first'); return; }
      S.active = backup;
      backup.touched = Date.now();
      Store.flushActive();
      Store.commit();
      Wake.on();
      Rest.ensure();
      Router.go('workout');
    }}});
  }

  /* ------------------------------------------------------------------
     building S.active
     ------------------------------------------------------------------ */
  function buildActive(opts){
    const t0 = Date.now(), today = D.today();
    let date = today, past = false, start = t0;
    if(opts.date && /^\d{4}-\d{2}-\d{2}$/.test(String(opts.date))){
      date = opts.date > today ? today : opts.date;
      past = true;
      start = D.parse(date).getTime() + 18 * 3600e3;
      if(start > t0) start = t0 - 60e3;
    }
    const a = {id: uid('w_'), tplId: null, name: '', start, date, past, editingId: null, notes: '', touched: t0,
      restEnd: null, restTotal: 0, restKey: null, open: false, ex: []};
    if(opts.tplId){
      const tpl = Tpl.get(opts.tplId);
      if(tpl){
        a.tplId = tpl.id; a.name = tpl.name;
        a.ex = (tpl.ex || []).filter(r => r && Ex.exists(r.exId)).map(exFromRow);
        if(tpl.light) a.bonus = true;
        if(tpl.place === 'home') a.place = 'home';
        tpl.lastUsed = t0; Store.commit();
      } else UI.toast('That routine no longer exists — started an empty workout');
    } else if(opts.custom && Array.isArray(opts.custom.ex)){
      /* a one-off workout put together elsewhere (the builder): rows shaped like a routine's, nothing is saved as a routine */
      const c = opts.custom;
      a.name = String(c.name || '').trim().slice(0, 60);
      a.ex = c.ex.filter(r => r && Ex.exists(r.exId)).map(exFromRow);
      if(c.light) a.bonus = true;
      if(c.place === 'home') a.place = 'home';
    } else if(opts.fromSession){
      const s = Calc.getSession(opts.fromSession);
      if(s){
        if(s.place === 'home') a.place = 'home';
        const tpl = s.tplId ? Tpl.get(s.tplId) : null;
        a.tplId = tpl ? tpl.id : null;
        a.name = s.name || 'Workout';
        if(s.bonus) a.bonus = true;
        a.ex = s.ex.filter(e => e && e.exId && Ex.exists(e.exId)).map(e => {
          const row = tpl ? tpl.ex.find(r => r.exId === e.exId) : null;
          const x = exFromRow({exId: e.exId, sets: e.sets.length || 3, lo: row ? row.lo : null, hi: row ? row.hi : null, rest: row ? row.rest : null, note: e.note || (row && row.note) || '', link: !!e.link});
          x.sets = (e.sets.length ? e.sets : [{k: 'n'}, {k: 'n'}, {k: 'n'}]).map(st => blankSet(['w', 'd', 'f'].includes(st.k) ? st.k : 'n'));
          if(e.oneOff && !row) x.oneOff = true;
          return x;
        });
      }
    }
    if(opts.place === 'home' || opts.place === 'gym'){ if(opts.place === 'home') a.place = 'home'; else delete a.place; }
    if(!a.name) a.name = past ? 'Workout' : timeName();
    return a;
  }
  async function askReplace(kind){
    const a = A();
    const n = doneCount(a);
    const v = await UI.choose({title: 'You have a workout in progress', options: [
      {value: 'resume', label: 'Resume it', sub: (a.editingId ? 'Editing · ' : '') + a.name + ' · ' + plural(n, 'set') + ' done', icon: 'play'},
      {value: 'new', label: kind === 'edit' ? 'Discard it and edit this one' : 'Discard it and start new', sub: n ? plural(n, 'completed set') + ' will be lost' : 'Nothing logged yet', icon: 'trash', danger: true},
      {value: 'cancel', label: 'Cancel', icon: 'x'},
    ]});
    return v;
  }
  function openActive(){
    Store.flushActive();
    Wake.on();
    Rest.ensure();
    if(Router.cur() && Router.cur().name === 'workout') Router.replace('workout');
    else Router.go('workout');
  }

  /* ------------------------------------------------------------------
     Workout interface
     ------------------------------------------------------------------ */
  Object.assign(Workout, {
    isActive(){ return !!(S && S.active); },
    elapsed(){
      const a = S && S.active;
      if(!a || a.editingId || a.past || !isNum(a.start)) return 0;
      /* active time only: long pauses (an abandoned draft resumed hours later) don't count */
      const now = Date.now();
      let st = a.start; try{ st = activeStart(a, now); }catch(e){}
      return Math.max(0, Math.floor((now - st) / 1000));
    },
    async start(opts){
      opts = opts || {};
      if(S.active){
        const v = await askReplace('start');
        if(v === 'resume'){ Workout.resume(); return; }
        if(v !== 'new') return;
        S.active = null; Rest.stop(); resetUiState();
      }
      S.active = buildActive(opts);
      resetUiState();
      openActive();
    },
    resume(){
      if(!S.active) return;
      if(Router.cur() && Router.cur().name === 'workout') return;
      Router.go('workout');
    },
    async discard(){
      const a = A(); if(!a) return;
      const n = doneCount(a);
      const ok = await UI.confirm({danger: true,
        title: a.editingId ? 'Discard changes?' : 'Discard workout?',
        msg: a.editingId ? 'Your saved workout stays as it was.' : (n ? plural(n, 'completed set') + ' will be lost. You can undo right after.' : 'Nothing has been logged yet.'),
        ok: a.editingId ? 'Discard changes' : 'Discard workout', cancel: a.editingId ? 'Keep editing' : 'Keep training'});
      if(ok && A()) discardNow();
    },
    async edit(sessionId){
      const s = Calc.getSession(sessionId);
      if(!s){ UI.toast('That workout no longer exists', {type: 'err'}); return; }
      if(S.active){
        if(S.active.editingId === sessionId){ Workout.resume(); return; }
        const v = await askReplace('edit');
        if(v === 'resume'){ Workout.resume(); return; }
        if(v !== 'new') return;
        S.active = null; Rest.stop();
      }
      const tpl = s.tplId ? Tpl.get(s.tplId) : null;
      const at = isNum(s.start) ? s.start : D.parse(s.date).getTime() + 12 * 3600e3;
      S.active = {id: uid('w_'), tplId: s.tplId || null, name: s.name || 'Workout', start: at, date: s.date, past: false, editingId: s.id,
        notes: s.notes || '', touched: Date.now(), restEnd: null, restTotal: 0, restKey: null, open: false,
        ex: s.ex.filter(e => e && e.exId).map(e => {
          const row = tpl ? tpl.ex.find(r => r.exId === e.exId) : null;
          const t = Ex.type(e.exId);
          return {key: uid('e'), exId: e.exId, note: e.note || '', rest: null,
            lo: row && (t === 'wr' || t === 'bw') && isNum(row.lo) ? row.lo : null, hi: row && (t === 'wr' || t === 'bw') && isNum(row.hi) ? row.hi : null,
            link: !!e.link, w0: null, oneOff: !!e.oneOff,
            sets: (e.sets || []).map(st => ({id: uid('s'), w: isNum(st.w) ? st.w : null, r: isNum(st.r) ? st.r : null, t: isNum(st.t) ? st.t : null, d: isNum(st.d) ? st.d : null,
              k: ['w', 'd', 'f'].includes(st.k) ? st.k : 'n', rpe: isNum(st.rpe) ? st.rpe : null, done: true, at, edited: true}))};
        })};
      resetUiState();
      openActive();
    },
  });

  /* ------------------------------------------------------------------
     stale draft check + auto-resume after a reload
     ------------------------------------------------------------------ */
  /* Resuming after a long break is a pause: shift the timeline so the clock (and the saved duration) only
     counts time actually spent; a draft from an earlier day becomes today's workout. null = nothing to shift. */
  function resumePlan(a){
    if(!a || a.past || a.editingId) return null;
    const last = Math.max(a.start, lastSetAt(a) || 0);
    const delta = Date.now() - last - 60e3;
    if(delta < 20 * 60e3) return null;
    const start = a.start + delta;
    return {delta, start, date: D.fromTs(start)};
  }
  function rebase(a){
    const p = resumePlan(a); if(!p) return;
    a.start = p.start; a.date = p.date;
    a.ex.forEach(e => e.sets.forEach(s => { if(isNum(s.at)) s.at += p.delta; }));
    a.restEnd = null; a.restKey = null; a.touched = Date.now();
    metaCache = new Map();
    Rest.stop();
    Store.saveActiveSoon.cancel(); Store.flushActive();
  }
  function staleSheet(){
    const a = A(); if(!a) return;
    const n = doneCount(a);
    const relTxt = lcRel(a.date);
    const plan = resumePlan(a);
    const today = !!(plan && plan.date !== a.date);
    const MAX = 5;
    const exLines = a.ex.slice(0, MAX).map(e => {
      const d = e.sets.filter(s => s.done).length;
      return `<div class="lrow"><span class="lr-main"><span class="lr-title" style="display:block">${esc(Ex.name(e.exId))}</span></span><span class="lr-right num${d ? ' success' : ''}">${d}/${e.sets.length}</span></div>`;
    }).join('') + (a.ex.length > MAX ? `<div class="lrow wk-stale-more"><span class="lr-main"><span class="lr-sub" style="display:block">+ ${esc(plural(a.ex.length - MAX, 'more exercise'))}</span></span><span class="lr-right num">${sum(a.ex.slice(MAX), e => e.sets.filter(s => s.done).length)}/${sum(a.ex.slice(MAX), e => e.sets.length)}</span></div>` : '');
    const when = relTxt === 'today' ? 'earlier today' : relTxt === 'yesterday' ? 'yesterday' : 'on ' + relTxt;
    const intro = (n ? 'You logged ' + plural(n, 'set') + ' ' + when + ' but never tapped Finish.' : 'Nothing was logged in this workout yet.')
      + (n && today ? ' Save it as ' + relTxt + '’s workout, or continue it today.' : '');
    const sh = UI.sheet({title: 'Unfinished workout', cls: 'wk-stale', onClose: () => { if(staleSheet.cur === sh) staleSheet.cur = null; }, body: `
      <div class="wk-stale-hd">
        <div class="wk-stale-ic">${ic('clock')}</div>
        <div class="grow"><div class="wk-stale-n">${esc(a.name)}</div><div class="muted small">${esc((a.editingId ? 'Editing · ' : '') + D.long(a.date) + (a.past || a.editingId ? '' : ' · started ' + D.time(a.start)))}</div></div>
      </div>
      <div class="muted small mb-3">${esc(intro)}</div>
      ${exLines ? `<div class="list mb-4">${exLines}</div>` : ''}
      <div class="stack-sm">
        ${n ? `<button class="btn primary block lg" data-act="wk:staleFinish">${ic('check')}Finish &amp; save</button>` : ''}
        <button class="btn tinted block" data-act="wk:staleResume">${ic('play')}${today ? 'Continue today' : 'Resume'}</button>
        <button class="btn ghost block wk-danger-txt" data-act="wk:staleDiscard">${ic('trash')}Discard</button>
      </div>`});
    staleSheet.cur = sh;
  }
  function closeStale(){ const sh = staleSheet.cur; staleSheet.cur = null; if(sh && !sh.closed) sh.close(); }
  /* 'sheet' when the draft has gone stale (ask what to do), true when it was cleared quietly, false otherwise */
  function staleCheck(){
    const a = A(); if(!a) return false;
    const idle = Date.now() - (a.touched || a.start);
    const oldDate = !a.past && !a.editingId && a.date < D.today() && idle > 45 * 60e3;
    if(!(idle > STALE_MS || oldDate)) return false;
    if(!doneCount(a) && idle > EMPTY_STALE_MS){ discardNow({msg: 'Cleared an empty workout from ' + lcRel(a.date)}); return true; }
    return 'sheet';
  }
  App._afterBoot.push(() => {
    try{
      normalizeActive();
      const a = A(); if(!a) return;
      Rest.ensure();
      const st = staleCheck();
      if(st === 'sheet'){ setTimeout(staleSheet, 350); return; }
      if(st) return;
      if(a.open && Router.cur() && Router.cur().name !== 'workout' && Router.cur().name !== 'onboarding') Workout.resume();
    }catch(e){ logError(e, 'wk.afterBoot'); }
  });
  /* the app was left open in the background for hours (no reload): same question when it comes back */
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState !== 'visible' || !A() || staleSheet.cur || Router.overlays().length) return;
    try{ if(staleCheck() === 'sheet') staleSheet(); }catch(e){ logError(e, 'wk.stale'); }
  });

  /* ------------------------------------------------------------------
     actions
     ------------------------------------------------------------------ */
  const exOf = (el) => findEx(el.dataset.key);
  Act.on({
    'wk:min': () => { blurActive(); Router.back(); },
    'wk:rename': () => renameWorkout(),
    'wk:finish': () => finish(),
    'wk:discard': () => Workout.discard(),
    'wk:startEmpty': () => Workout.start({empty: true}),
    'wk:quick': (el) => quickView(el.dataset.key),
    'wk:fullEx': (el) => ExUI.open(el.dataset.id),
    'wk:exMenu': (el) => exMenu(el.dataset.key),
    'wk:restMenu': (el) => { const ex = exOf(el); if(ex) restMenu(ex); },
    'wk:note': (el) => { const ex = exOf(el); if(ex) editNote(ex); },
    'wk:expand': (el) => { const ex = exOf(el); if(ex){ expandCard(ex); haptic(6); } },
    'wk:setMenu': (el) => setMenu(el.dataset.key, el.dataset.sid),
    'wk:copyPrev': (el) => copyPrev(el.dataset.key, el.dataset.sid),
    'wk:in': (el) => onInput(el),
    'wk:fmt': (el) => onFmt(el),
    'wk:enter': (el) => advance(el),
    'wk:check': (el) => {
      const ex = findEx(el.dataset.key), set = findSet(ex, el.dataset.sid);
      if(!ex || !set) return;
      const ok = toggleCheck(el.dataset.key, el.dataset.sid, {});
      /* superset: point at the partner's set without popping the keyboard */
      if(ok && ex.link){
        const nx = nextTarget(ex, set);
        if(nx && nx.ex !== ex){ const r = rowEl(nx.set.id); if(r){ r.classList.add('wk-next'); setTimeout(() => r.classList.remove('wk-next'), 1600); } }
      }
    },
    'wk:addSet': (el) => addSet(el.dataset.key),
    'wk:addEx': () => addExercises(),
    'wk:loadTpl': (el) => loadTpl(el.dataset.id),
    'wk:notes': (el) => { const a = A(); if(!a) return; a.notes = el.value; save(); autosize(el); },
    'wk:kb': (el) => kbOp(el.dataset.op),
    'wk:restSheet': () => openRestSheet(),
    'wk:restAdj': (el) => adjustRest(parseInt(el.dataset.v, 10) || 0),
    'wk:restSkip': () => { clearRest(); haptic(8); },
    'wk:restPreset': (el) => { const v = parseInt(el.dataset.v, 10); if(v > 0){ startRest(v, 'manual'); haptic(10); } },
    'wk:autoRest': (el) => { S.settings.autoRest = !!el.checked; Store.commit(); },
    'wk:staleFinish': () => { closeStale(); finish({auto: true, forceEnd: true}); },
    'wk:staleResume': () => {
      closeStale(); rebase(A());
      if(Router.cur() && Router.cur().name === 'workout') Router.refresh(); else Workout.resume();
    },
    'wk:staleDiscard': () => { closeStale(); discardNow(); },
  });
})();
