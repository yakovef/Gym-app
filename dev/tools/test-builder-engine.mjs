// Builder engine: Builder.build / week / homeVersion checked with numbers against the building rules in DESIGN.md.
// Usage: node tools/test-builder-engine.mjs [--file dist/builder.html] [--print]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/builder.html';
const PRINT = process.argv.includes('--print');
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';
const fails = [];
const ok = (c, msg) => { if(!c) fails.push(msg); };

async function run(seed, mutate, tiny){
  const t = await open({seed, file: FILE, tz: TZ, now: NOW});
  if(mutate) await t.eval(mutate);
  const res = await t.eval((tiny) => {
    const COUNTS = {20: [3, 4], 30: [4, 5], 45: [5, 6], 60: [6, 7]};
    const COMPOUND = ['press_h', 'press_incline', 'press_decline', 'press_v', 'press_close', 'dip', 'pull_v', 'row', 'squat', 'leg_press', 'lunge', 'hinge', 'hip_thrust', 'fullbody'];
    const SMALL = ['biceps', 'triceps', 'calves', 'abs', 'forearms', 'traps', 'lowerback'];
    const out = {fails: [], table: [], prints: [], info: {sessions: S.sessions.length, kit: Kit.label(), key: STORE_KEY, upNext: (Plan.upNext().tpl || {}).name || null}};
    const bad = (m) => out.fails.push(m);
    const line = (b) => b.ex.map(r => { const e = Ex.get(r.exId); return '    ' + String(r.sets) + ' x ' + (r.lo ? r.lo + '-' + r.hi : e.t === 't' ? (r.t || '?') + ' s' : 'reps') + ' ' + e.name + ' [' + e.g + '/' + e.m + '] rest ' + r.rest + (r.w != null ? ' · ' + r.w + ' kg' : '') + (r.r != null ? ' x ' + r.r : '') + (r.note ? ' · "' + r.note + '"' : '') + (r.from ? ' (for ' + r.from + ')' : ''); }).join('\n');
    const check = (b, tag, o) => {
      o = o || {};
      if(!b){ bad(tag + ': null'); return; }
      const n = b.ex.length, c = COUNTS[b.minutes] || [1, 99];
      const ids = b.ex.map(r => r.exId);
      if(new Set(ids).size !== n) bad(tag + ': duplicate exercise');
      /* a tiny kit or a narrow pick may give fewer lines; never more */
      if(n > c[1] || (!o.loose && !tiny && n < c[0])) bad(tag + ': ' + n + ' exercises, want ' + c.join('–'));
      if(!o.loose && b.est > b.minutes + 5) bad(tag + ': est ' + b.est + ' for ' + b.minutes + ' min');
      /* shorter than asked is fine only when the session is full (nothing left to add) */
      if(!o.loose && !tiny && b.est < b.minutes - 5 && b.ex.some(r => r.sets < 3)) bad(tag + ': est ' + b.est + ' for ' + b.minutes + ' min with room left');
      let seenAcc = false;
      b.ex.forEach((r, i) => {
        const e = Ex.get(r.exId);
        if(e.missing) bad(tag + ': unknown exercise ' + r.exId);
        if(!Kit.canDo(r.exId, b.place)) bad(tag + ': cannot do ' + r.exId + ' at ' + b.place);
        if(e.t === 'cd') bad(tag + ': cardio ' + r.exId);
        if(!(r.sets >= 2 && r.sets <= 4)) bad(tag + ': ' + r.sets + ' sets for ' + r.exId);
        if(e.t === 'wr' || e.t === 'bw'){
          if(!(r.lo >= 5 && r.hi <= 20 && r.lo < r.hi)) bad(tag + ': rep range ' + r.lo + '–' + r.hi + ' for ' + r.exId);
        } else if(r.lo != null || r.hi != null) bad(tag + ': range on a timed exercise ' + r.exId);
        if(!(r.rest >= 30 && r.rest <= 300)) bad(tag + ': rest ' + r.rest + ' for ' + r.exId);
        if(i && (Ex.get(ids[i - 1]).g || ids[i - 1]) === (e.g || e.id)) bad(tag + ': ' + ids[i - 1] + ' and ' + r.exId + ' back to back (' + e.g + ')');
        const comp = COMPOUND.includes(e.g) && e.t !== 't';
        /* with a tiny kit two holds may need a lift between them */
        if(comp && seenAcc && !tiny) bad(tag + ': compound ' + r.exId + ' after an accessory');
        if(!comp) seenAcc = true;
        if(r.w != null){
          if(!(r.w >= 0) && e.t !== 'bw') bad(tag + ': weight ' + r.w + ' for ' + r.exId);
          const list = Kit.weights(r.exId, b.place);
          if(list && !list.some(x => Math.abs(x - r.w) < 0.01)) bad(tag + ': ' + r.w + ' kg is not in the kit for ' + r.exId);
        }
        if(r.r != null && !(r.r >= 1 && r.r <= 40)) bad(tag + ': reps ' + r.r + ' for ' + r.exId);
        if(typeof r.note !== 'string') bad(tag + ': note is not a string');
      });
      const perM = {}; b.ex.forEach(r => { const m = Ex.get(r.exId).m; perM[m] = (perM[m] || 0) + 1; });
      SMALL.forEach(m => { if(perM[m] > 2) bad(tag + ': ' + perM[m] + ' exercises for ' + m); });
      const mv = Object.values(b.muscles);
      if(!mv.length || Math.max(...mv) !== 1 || mv.some(v => !(v > 0 && v <= 1))) bad(tag + ': muscles map ' + JSON.stringify(b.muscles));
      if(/undefined|NaN|null/.test(b.name)) bad(tag + ': name ' + b.name);
      if(JSON.stringify(b).match(/NaN|Infinity/)) bad(tag + ': NaN in result');
    };
    const FOCI = ['auto', 'push', 'pull', 'legs', 'upper', 'lower', 'full', ['chest', 'biceps'], ['shoulders', 'triceps', 'abs'], ['back', 'hamstrings', 'glutes', 'calves']];
    for(const place of ['gym', 'home']) for(const minutes of [20, 30, 45, 60]) for(const focus of FOCI){
      const tag = place + '/' + minutes + '/' + (Array.isArray(focus) ? focus.join('+') : focus);
      const o = {place, minutes, focus};
      const b = Builder.build(o);
      check(b, tag);
      if(!b) continue;
      const again = Builder.build(o);
      if(JSON.stringify(again) !== JSON.stringify(b)) bad(tag + ': not the same result twice');
      /* Shuffle: one of the next few seeds must give another list */
      let diff = false;
      for(let s = 1; s <= 6 && !diff; s++){ const c = Builder.build(Object.assign({seed: s}, o)); check(c, tag + '/seed' + s); if(c && c.ex.map(r => r.exId).join() !== b.ex.map(r => r.exId).join()) diff = true; }
      if(!diff && !tiny) bad(tag + ': Shuffle never changes the list');
      out.table.push([tag, b.name, b.ex.length, b.ex.reduce((a, r) => a + r.sets, 0), b.est].join(' | '));
      if((minutes === 45 || (minutes === 20 && !Array.isArray(focus))) ) out.prints.push('== ' + tag + ' → ' + b.name + ' · ' + b.ex.length + ' ex · ' + b.ex.reduce((a, r) => a + r.sets, 0) + ' sets · ~' + b.est + ' min' + (b.why ? ' · ' + b.why : '') + '\n' + line(b));
    }
    /* narrow picks: fewer lines is fine, the rules still hold */
    for(const focus of [['biceps'], ['calves'], ['traps'], ['abs', 'forearms'], ['lowerback']]) for(const place of ['gym', 'home']){
      const b = Builder.build({place, minutes: 45, focus});
      if(b){ check(b, place + '/narrow/' + focus.join('+'), {loose: true}); out.table.push([place + '/narrow/' + focus.join('+'), b.name, b.ex.length, b.ex.reduce((a, r) => a + r.sets, 0), b.est].join(' | ')); }
    }
    /* short weeks */
    const PUSHG = ['press_h', 'press_incline', 'press_v', 'press_close', 'dip', 'fly', 'pushdown', 'oh_ext', 'skullcrusher', 'lateral'], PULLG = ['pull_v', 'row', 'curl', 'hammer', 'preacher', 'rear_delt', 'shrug'];
    const BIG = ['chest', 'back', 'shoulders', 'quads', 'hamstrings', 'biceps', 'triceps'];
    for(const place of ['gym', 'home']) for(const minutes of [30, 45, 60]) for(let n = 1; n <= 4; n++){
      const w = Builder.week({place, minutes, days: n});
      const tag = place + '/' + minutes + '/week' + n;
      if(w.length !== n){ bad(tag + ': ' + w.length + ' sessions'); continue; }
      const all = [];
      w.forEach((b, i) => { check(b, tag + '#' + i); b.ex.forEach(r => all.push(r)); if(b.days !== n || b.day !== i) bad(tag + ': days/day fields'); });
      if(new Set(w.map(b => b.name)).size !== n) bad(tag + ': two sessions share a name');
      const cover = {}; all.forEach(r => { const e = Ex.get(r.exId); cover[e.m] = 1; (e.m2 || []).forEach(m => { cover[m] = cover[m] || 0.5; }); });
      if(!tiny) BIG.forEach(m => { if(!cover[m]) bad(tag + ': nothing for ' + m); });
      const push = all.filter(r => PUSHG.includes(Ex.get(r.exId).g)).reduce((a, r) => a + r.sets, 0), pull = all.filter(r => PULLG.includes(Ex.get(r.exId).g)).reduce((a, r) => a + r.sets, 0);
      /* one session for the whole body has two presses and one pull in five lines: a wider band for N = 1 */
      const band = n === 1 ? [0.5, 2] : [0.6, 1.6];
      if(!tiny && !(push / pull >= band[0] && push / pull <= band[1])) bad(tag + ': push ' + push + ' vs pull ' + pull + ' sets');
      if(n < 4 && !tiny && new Set(all.map(r => r.exId)).size !== all.length) bad(tag + ': an exercise twice in the week');
      const one = Builder.build({place, minutes, days: n, day: n - 1});
      if(!one || one.name !== w[n - 1].name) bad(tag + ': build({days, day}) does not match week()');
      out.table.push([tag, w.map(b => b.name + ' ' + b.ex.length + 'ex/' + b.est + 'min').join(' + '), 'push:pull ' + push + ':' + pull].join(' | '));
      if(minutes === 45 && n === 2 || (minutes === 60 && n === 3 && place === 'gym')) w.forEach(b => out.prints.push('== ' + tag + ' → ' + b.name + ' · ' + b.ex.length + ' ex · ~' + b.est + ' min\n' + line(b)));
    }
    /* home versions of every routine */
    Tpl.all().forEach(t => {
      const h = Builder.homeVersion(t.id);
      const tag = 'home version of ' + t.name;
      if(!h){ bad(tag + ': null'); return; }
      if(h.from !== t.id || !Array.isArray(h.dropped) || h.place !== 'home') bad(tag + ': from/dropped/place');
      h.ex.forEach(r => { if(!Kit.canDo(r.exId, 'home')) bad(tag + ': cannot do ' + r.exId); const list = Kit.weights(r.exId, 'home'); if(r.w != null && list && !list.includes(r.w)) bad(tag + ': weight ' + r.w); });
      if(new Set(h.ex.map(r => r.exId)).size !== h.ex.length) bad(tag + ': duplicate');
      if(h.ex.length + h.dropped.length !== t.ex.length) bad(tag + ': ' + h.ex.length + ' + ' + h.dropped.length + ' dropped ≠ ' + t.ex.length);
      if(JSON.stringify(Builder.homeVersion(t.id)) !== JSON.stringify(h)) bad(tag + ': not the same twice');
      /* kept lines keep at least the routine's rep range */
      h.ex.forEach(r => { const src = t.ex.find(x => x.exId === r.exId); if(src && src.lo != null && r.lo != null && r.lo < src.lo) bad(tag + ': range lowered for ' + r.exId); });
      out.prints.push('== ' + tag + ' → ' + h.name + ' · ~' + h.est + ' min · dropped ' + JSON.stringify(h.dropped) + '\n' + line(h));
    });
    if(Builder.homeVersion('nope') !== null) bad('homeVersion of an unknown routine is not null');
    if(Builder.build({focus: 'nonsense', minutes: 37, place: 'moon'}) == null) bad('odd inputs give null');
    out.state = JSON.stringify(S).length;
    return out;
  }, !!tiny);
  res.fails.forEach(f => fails.push('[' + seed + '] ' + f));
  t.errors.forEach(e => fails.push('[' + seed + '] console: ' + e));
  console.log('--- seed ' + seed + ': ' + JSON.stringify(res.info) + ' · ' + res.table.length + ' builds');
  if(PRINT){ console.log(res.table.join('\n')); console.log(res.prints.join('\n')); }
  await t.close();
  return res;
}

await run('demo');
await run('fresh');
await run('legacy');
/* other kits: bodyweight only (no bar, no dumbbells) · a full home gym · pounds */
await run('demo', () => { S.profile.homeKit = {pullup: false, db: [], kb: [], bench: false, bands: false}; Store.commit(); }, true);
await run('demo', () => { S.profile.homeKit = {pullup: true, db: [5, 10, 15, 20, 25], kb: [16], bench: true, bands: true}; S.settings.units = 'lb'; S.profile.level = 'beginner'; Store.commit(); });
console.log(fails.length ? 'FAILS (' + fails.length + '):\n' + fails.slice(0, 80).join('\n') : 'ENGINE OK');
process.exit(fails.length ? 1 : 0);
