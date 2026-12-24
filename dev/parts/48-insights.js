/* =====================================================================
   INSIGHTS — plain-language findings about the log (owner: lead).
   Pure reads of the log through Calc; cached until the data, the day or the
   units change. Every function is safe on an empty log.
   The wording never pushes: a finding says what is going on and offers one
   thing to try.

   Insights.plateau(exId) → {weeks, sessions, kind:'low'|'top'|'kit'|'flat', msg, tip, target:{w, r}|null} | null
   Insights.list(n)       → up to n cards [{id, kind, icon, tone, title, text, act, data}], most useful first
   Insights.month(key)    → recap of the month that holds the date key | null (nothing logged in it)
   Insights.months()      → ['YYYY-MM-01', …] every month with a workout, newest first
   ===================================================================== */
(() => {
  'use strict';

  /* ---------- cache: thrown away when anything the answers depend on changes ---------- */
  let stamp = '', store = {};
  function memo(key, fn){
    const now = [Store.rev, D.today(), S.settings.units, S.settings.weekStart, S.settings.bonusCounts, S.profile.weeklyTarget].join('|');
    if(now !== stamp){ stamp = now; store = {}; }
    if(!(key in store)) store[key] = fn();
    return store[key];
  }
  function safe(fallback, fn){ try{ return fn(); }catch(e){ logError(e, 'insights'); return fallback; } }

  /* the rep range the owner works in for a lift: from the routine that holds it (the one used last), else 8–12 */
  function rangeOf(exId){
    let row = null, at = -1;
    for(const t of (S.templates || [])){
      const r = (t.ex || []).find(x => x.exId === exId);
      if(!r) continue;
      const used = t.lastUsed || t.created || 0;
      if(used > at){ at = used; row = r; }
    }
    const lo = row && isNum(row.lo) && row.lo > 0 ? row.lo : 8;
    const hi = row && isNum(row.hi) && row.hi >= lo ? row.hi : Math.max(lo, 12);
    return {lo, hi};
  }

  /* ---------------------------------------------------------------------
     PLATEAU — "no new best for a while" on one lift.
     A new best = a session whose best set beats every earlier session by more than half a percent
     (estimated 1RM for weighted lifts, reps for bodyweight ones). Flagged when the last four sessions
     or more brought none, that stretch is three weeks or longer, the lift has six sessions or more and
     was trained in the last four weeks. A stretch well under the best is a break or a deload, not a plateau.
     Light (bonus) sessions are left out.
     --------------------------------------------------------------------- */
  const NEW_BEST = 1.005;
  function plateau(exId){
    return safe(null, () => memo('pl:' + exId, () => {
      if(!exId || !Ex.exists(exId)) return null;
      const type = Ex.type(exId);
      if(type !== 'wr' && type !== 'bw') return null;
      /* light rest-day sessions are easy on purpose: they neither count as progress nor as a stall */
      const pts = Calc.series(exId).filter(p => { const x = Calc.getSession(p.sid); return !(x && x.bonus); });
      if(pts.length < 6) return null;
      const score = (p) => Calc.score(p.best, type);
      const last = pts[pts.length - 1];
      if(D.diff(D.today(), last.date) > 28) return null;
      let top = score(pts[0]), topAt = 0;
      for(let i = 1; i < pts.length; i++){ const v = score(pts[i]); if(v > top * NEW_BEST){ top = v; topAt = i; } }
      const since = pts.length - 1 - topAt;
      if(since < 4) return null;
      const days = D.diff(last.date, pts[topAt].date);
      if(days < 21) return null;
      if(Math.max(...pts.slice(-4).map(score)) < top * 0.9) return null;

      const weeks = Math.max(3, Math.round(days / 7));
      const {lo, hi} = rangeOf(exId);
      const b = last.best || {}, w = isNum(b.w) ? b.w : 0, r = b.r || 0;
      const sess = Calc.getSession(last.sid);
      const place = sess && sess.place === 'home' ? 'home' : null;
      const kit = place ? Kit.weights(exId, 'home') : null;
      let kind = 'flat', tip = '', target = null;
      if(kit && kit.length && w >= kit[kit.length - 1] - 1e-6){
        kind = 'kit';
        tip = 'That is your heaviest pair at home. Lower each rep for 3 seconds, or add a set.';
        target = {w, r};
      } else if(!(w > 0)){
        /* bodyweight work without added load: reps are the only dial */
        if(r >= hi){ kind = 'top'; tip = 'Slow the lowering to 3 seconds, or add a little weight.'; }
        else { tip = 'Aim for one more rep on the first set.'; target = {w: 0, r: r + 1}; }
      } else if(r >= hi){
        kind = 'top';
        const nw = Kit.step(exId, w, 1, place);
        if(nw > w + 1e-6){ tip = `You are at the top of the range. Add weight (${U.fmt(nw)}) and start again from ${lo} reps.`; target = {w: nw, r: lo}; }
        else { tip = 'You are at the top of the range. Lower each rep for 3 seconds, or add a set.'; target = {w, r}; }
      } else if(r <= lo){
        kind = 'low';
        const inc = Ex.inc(exId, w) || 2.5;
        let nw = place ? Kit.fit(exId, w * 0.9, place) : roundTo(w * 0.9, inc);
        if(!(nw < w - 1e-6)) nw = Kit.step(exId, w, -1, place);
        if(nw < w - 1e-6 && nw > 0){ tip = `Take about 10% off (${U.fmt(nw)}) and build the reps back up.`; target = {w: nw, r: Math.min(hi, lo + 2)}; }
        else { tip = 'Stay at this weight and aim for one more rep on the first set.'; target = {w, r: r + 1}; kind = 'flat'; }
      } else {
        tip = `Aim for one more rep on the first set (${U.fmt(w)} × ${r + 1}).`;
        target = {w, r: r + 1};
      }
      return {weeks, sessions: since, kind, msg: `No new best for ${weeks} weeks`, tip, target};
    }));
  }

  /* ---------------------------------------------------------------------
     CARDS
     --------------------------------------------------------------------- */
  /* a lift whose heaviest set sits just under a round number */
  function nearCard(lifts){
    const lb = U.isLb();
    let hit = null;
    for(const id of lifts.slice(0, 24)){
      if(Ex.type(id) !== 'wr') continue;
      const rec = Calc.records(id);
      if(!rec.weight || !rec.last || D.diff(D.today(), rec.last) > 42) continue;
      const w = U.toDisp(rec.weight.v);
      if(!(w >= (lb ? 40 : 15))) continue;
      const inc = U.toDisp(Ex.inc(id, rec.weight.v)) || (lb ? 5 : 2.5);
      const tiers = lb ? [100, 50].concat(w < 200 ? [25] : [], w < 60 ? [10] : [])
                       : [100, 50, 20].concat(w < 80 ? [10] : [], w < 30 ? [5] : []);
      for(let i = 0; i < tiers.length; i++){
        const next = Math.ceil((w + 1e-6) / tiers[i]) * tiers[i];
        const gap = round2(next - w);
        if(gap > 0 && gap <= inc * 2 + 1e-6){
          const rank = i * 10 + gap / inc;                       /* rounder numbers first, then the closer one */
          if(!hit || rank < hit.rank) hit = {rank, id, next, gap, steps: Math.max(1, Math.round(gap / inc)), rec: rec.weight};
          break;
        }
      }
    }
    if(!hit) return null;
    const u = U.u, set = hit.rec.set || {};
    return {
      id: 'near:' + hit.id, kind: 'near', icon: 'target', tone: 'sun',
      title: `${Ex.name(hit.id)}: ${F.n(hit.gap, hit.gap % 1 ? 1 : 0)} ${u} from ${hit.next} ${u}`,
      text: `Heaviest set so far: ${U.fmt(hit.rec.v)} × ${set.r || 1}. ${hit.steps === 1 ? 'One step up gets you there.' : 'Two steps up get you there.'}`,
      act: 'ex:open', data: {id: hit.id},
    };
  }

  const BIG = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'glutes', 'biceps', 'triceps'];
  const ONE = {shoulders: 'shoulder', quads: 'quad', hamstrings: 'hamstring', glutes: 'glute', calves: 'calf'};   /* "one more glute exercise" */
  const PUSH = {press_h: 1, press_incline: 1, press_decline: 1, press_v: 1, press_close: 1, dip: 1};
  const PULL = {row: 1, pull_v: 1};
  /* muscle balance over the last four weeks (or over the life of a younger log) */
  function balanceCards(){
    const today = D.today(), from = D.add(today, -27);
    const all = Calc.sessions();
    const recent = all.filter(s => s.date >= from && s.date <= today);
    if(recent.length < 6) return {};
    const span = clamp(D.diff(today, all[0].date) + 1, 7, 28) / 7;       /* weeks the numbers are spread over */
    const sets = Calc.muscleSets(from, today);
    const out = {};
    let low = null, high = null;
    for(const m of BIG){ const v = (sets[m] || 0) / span; if(v < 6 && (!low || v < low.v)) low = {m, v}; }
    for(const m of Object.keys(sets)){ if(!MUSCLES[m] || m === 'cardio' || m === 'fullbody' || m === 'other') continue; const v = sets[m] / span; if(v > 22 && (!high || v > high.v)) high = {m, v}; }
    const about = (v) => v < 1 ? 'under 1 set a week' : `about ${plural(Math.round(v), 'set')} a week`;
    if(low){
      const name = Ex.muscleName(low.m);
      out.low = {id: 'balance:low:' + low.m, kind: 'balance', icon: 'body', tone: 'info',
        title: `${name}: ${about(low.v)}`,
        text: `Most people grow best on 8 to 20 hard sets a week. One more ${ONE[low.m] || name.toLowerCase()} exercise would do it.`,
        act: 'nav:go', data: {to: 'muscles'}};
    }
    if(high){
      const name = Ex.muscleName(high.m);
      out.high = {id: 'balance:high:' + high.m, kind: 'balance', icon: 'body', tone: 'warn',
        title: `${name}: ${about(high.v)}`,
        text: 'That is a lot for one muscle. If progress stalls or a joint complains, drop a set or two.',
        act: 'nav:go', data: {to: 'muscles'}};
    }
    let push = 0, pull = 0;
    for(const s of recent){
      for(const e of s.ex){
        const def = Ex.get(e.exId), t = def.t || 'wr';
        const n = e.sets.filter(x => Calc.isWork(x) && Calc.valid(x, t)).length;
        if(PUSH[def.g]) push += n; else if(PULL[def.g]) pull += n;
      }
    }
    if(push + pull >= 16){
      const ratio = pull ? push / pull : Infinity;
      const nums = `${plural(push, 'pressing set')} and ${plural(pull, 'pulling set')} in the last 4 weeks.`;
      if(ratio > 1.4) out.ratio = {id: 'ratio:push', kind: 'ratio', icon: 'swap', tone: 'info',
        title: 'More pressing than pulling', text: `${nums} A row or a pull-up a week evens it out.`, act: 'nav:go', data: {to: 'muscles'}};
      else if(ratio < 0.7) out.ratio = {id: 'ratio:pull', kind: 'ratio', icon: 'swap', tone: 'info',
        title: 'More pulling than pressing', text: `${nums} If that is not on purpose, add a press.`, act: 'nav:go', data: {to: 'muscles'}};
    }
    return out;
  }

  /* when and how the owner trains, and how the weekly target has been going */
  function rhythmCard(){
    const counted = Calc.sessions().filter(s => Calc.counts(s));
    if(counted.length < 8) return null;
    const today = D.today(), from = D.add(today, -83);
    const recent = counted.filter(s => s.date >= from);
    if(recent.length < 6) return null;
    const byDow = [0, 0, 0, 0, 0, 0, 0], hours = [];
    let dur = 0, durN = 0;
    for(const s of recent){
      byDow[D.dow(s.date)]++;
      if(isNum(s.start)){ const d = new Date(s.start); hours.push(d.getHours() + d.getMinutes() / 60); }
      const sec = Calc.sessionDur(s);
      if(sec){ dur += sec; durN++; }
    }
    const order = [0, 1, 2, 3, 4, 5, 6].sort((a, b) => byDow[b] - byDow[a]);
    const days = [order[0]];
    if(byDow[order[1]] >= byDow[order[0]] * 0.6 && byDow[order[1]] >= 2) days.push(order[1]);
    const dayText = days.map(d => D.dayName(d, 'long') + 's').join(' and ');
    hours.sort((a, b) => a - b);
    const h = hours.length ? hours[Math.floor(hours.length / 2)] : null;
    const when = h == null ? '' : h < 5 ? 'late at night' : h < 11 ? 'in the morning' : h < 15 ? 'around midday' : h < 18 ? 'in the afternoon' : h < 22 ? 'in the evening' : 'late at night';
    const avg = durN ? Math.round(dur / durN / 60) : 0;
    const target = Math.max(1, Math.round(Number(S.profile.weeklyTarget)) || 1);
    const thisWeek = D.weekStart(today);
    const full = Math.min(8, Math.round(D.diff(thisWeek, D.weekStart(counted[0].date)) / 7));   /* finished weeks on record */
    let hitN = 0;
    if(full >= 3){ const wc = Calc.weekCounts(); for(let i = 1; i <= full; i++) if((wc[D.add(thisWeek, -7 * i)] || 0) >= target) hitN++; }
    const habit = `You train most on ${dayText}${when ? ', usually ' + when : ''}.`;
    const length = avg ? ` Sessions average ${avg} min.` : '';
    if(full >= 3 && hitN * 2 >= full){
      return {id: 'rhythm', kind: 'rhythm', icon: 'calendar-check', tone: 'accent',
        title: `On target ${hitN} of the last ${full} weeks`, text: habit + length, act: '', data: {}};
    }
    return {id: 'rhythm', kind: 'rhythm', icon: 'calendar-check', tone: 'accent',
      title: `You train most on ${dayText}`,
      text: `${when ? 'Usually ' + when + (avg ? ', about ' + avg + ' min a session.' : '.') : (avg ? 'About ' + avg + ' min a session.' : '')}${full >= 3 ? ` If ${target} a week is more than fits right now, change the target. The log should fit your life.` : ''}`.trim(),
      act: full >= 3 ? 'nav:go' : '', data: full >= 3 ? {to: 'goals'} : {}};
  }

  function targetCard(){
    const st = Calc.streak();
    if(!st || !(st.thisWeek >= st.target)) return null;
    return {id: 'target', kind: 'target', icon: 'check', tone: 'accent',
      title: st.current >= 2 ? `${st.current} weeks in a row on target` : 'This week is on target',
      text: `${st.thisWeek} of ${st.target} workouts done this week. Rest is part of training.`, act: '', data: {}};
  }

  function buildList(){
    if(Calc.sessions().length < 3) return [];                     /* too little to say anything true */
    const use = Calc.useCounts();
    const lifts = Object.keys(use).filter(id => Ex.exists(id)).sort((a, b) => use[b] - use[a]);
    const flat = [];
    for(const id of lifts){
      if(flat.length >= 2) break;
      const p = plateau(id);
      if(p) flat.push({id: 'plateau:' + id, kind: 'plateau', icon: 'trend-flat', tone: 'warn',
        title: `${Ex.name(id)}: ${p.msg.charAt(0).toLowerCase() + p.msg.slice(1)}`, text: p.tip, act: 'ex:open', data: {id}});
    }
    const bal = safe({}, balanceCards);
    /* one of each kind before a second of any */
    return [flat[0], safe(null, () => nearCard(lifts)), bal.low, bal.ratio, flat[1], safe(null, rhythmCard), bal.high, safe(null, targetCard)].filter(Boolean);
  }
  function list(n){
    const max = n == null ? 3 : Math.max(0, Math.floor(n) || 0);
    return safe([], () => memo('list', buildList).slice(0, max));
  }

  /* ---------------------------------------------------------------------
     MONTH — the numbers of one calendar month
     --------------------------------------------------------------------- */
  function headline(ss){
    const h = {workouts: 0, light: 0, home: 0, days: 0, dur: 0, vol: 0, sets: 0, reps: 0};
    const days = new Set();
    for(const s of ss){
      const st = Calc.sstats(s);
      h.dur += st.dur || 0; h.vol += st.vol || 0; h.sets += st.sets || 0; h.reps += st.reps || 0;
      if(Calc.counts(s)) h.workouts++;
      if(s.bonus) h.light++;
      if(s.place === 'home') h.home++;
      days.add(s.date);
    }
    h.days = days.size;
    return h;
  }
  const recordsIn = (a, b) => Calc.prMap().feed.filter(r => r.date >= a && r.date <= b);
  const recordCount = (recs) => new Set(recs.map(r => r.sid + '|' + r.exId)).size;   /* the same count the rest of the app shows */

  function month(key){
    return safe(null, () => {
      const k0 = D.monthStart(key || D.today());
      return memo('mo:' + k0, () => {
        const k1 = D.add(D.addMonths(k0, 1), -1);
        const all = Calc.sessions();
        const ss = all.filter(s => s.date >= k0 && s.date <= k1);
        if(!ss.length) return null;
        const today = D.today();
        const partial = k0 === D.monthStart(today);
        const cur = headline(ss);
        const prs = recordsIn(k0, k1);

        const muscles = Calc.muscleSets(k0, k1);
        const top = Object.keys(muscles).filter(m => MUSCLES[m] && m !== 'cardio' && m !== 'fullbody' && m !== 'other')
          .map(m => ({m, sets: muscles[m]})).sort((a, b) => b.sets - a.sets).slice(0, 5);

        /* lifts trained twice or more: where they stood coming into the month → the best of the month */
        const ids = new Set();
        ss.forEach(s => s.ex.forEach(e => ids.add(e.exId)));
        let lifts = [];
        ids.forEach(id => {
          const type = Ex.type(id);
          if(type !== 'wr' && type !== 'bw') return;
          const val = type === 'wr' ? (p => p.e1rm) : (p => p.reps);
          const pts = Calc.series(id);
          const inM = pts.filter(p => p.date >= k0 && p.date <= k1);
          if(inM.length < 2) return;
          const before = pts.filter(p => p.date < k0);
          const from = before.length ? val(before[before.length - 1]) : val(inM[0]);
          const to = Math.max(...inM.map(val));
          if(!(from > 0) || !(to > 0)) return;
          const pct = (to - from) / from;
          if(pct > 0.005) lifts.push({exId: id, sessions: inM.length, from, to, pct, unit: type === 'wr' ? 'kg' : 'reps'});
        });
        lifts = lifts.sort((a, b) => b.pct - a.pct).slice(0, 5);

        const weeks = [];
        if(typeof Grove !== 'undefined' && Grove.week){
          let w = D.weekStart(k0);
          if(w < k0) w = D.add(w, 7);
          const tk = D.today();
          for(; w <= k1 && w <= tk; w = D.add(w, 7)){ try{ weeks.push(Grove.week(w)); }catch(e){ logError(e, 'insights.weeks'); } }   /* no weeks that have not begun */
        }

        const p0 = D.addMonths(k0, -1), p1 = D.add(k0, -1);
        const ps = all.filter(s => s.date >= p0 && s.date <= p1);
        let prev = null, delta = null;
        if(ps.length){
          const h = headline(ps);
          prev = {key: p0, label: D.monthName(p0, true), workouts: h.workouts, dur: h.dur, vol: h.vol, sets: h.sets, prs: recordCount(recordsIn(p0, p1)), same: null};
          let ref = h;
          if(partial){
            /* a month still running is compared with the month before up to the same day */
            const cut = D.add(p0, Math.min(Number(today.slice(8)), D.daysInMonth(p0)) - 1);
            const hs = headline(ps.filter(s => s.date <= cut));
            prev.same = {to: cut, workouts: hs.workouts, dur: hs.dur, vol: hs.vol, sets: hs.sets, prs: recordCount(recordsIn(p0, cut))};
            ref = hs;
          }
          delta = {workouts: cur.workouts - ref.workouts, vol: cur.vol - ref.vol, dur: cur.dur - ref.dur};
        }
        return Object.assign({key: k0, label: D.monthName(k0, true), partial}, cur,
          {prs, prCount: recordCount(prs), muscles, top, lifts, best: lifts[0] || null, weeks, prev, delta});
      });
    });
  }

  function months(){
    return safe([], () => memo('months', () => {
      const set = new Set();
      for(const s of Calc.sessions()) set.add(D.monthStart(s.date));
      return Array.from(set).sort().reverse();
    }));
  }

  Object.assign(Insights, {plateau, list, month, months});
})();
