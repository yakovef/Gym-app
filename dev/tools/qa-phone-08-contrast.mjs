// qa-phone 08: text contrast from real colours, every look x every season, on the screens that matter most.
// Flat backgrounds: computed colours. Text over the scene, glass or gradients: pixels behind the text (p20 = a fifth of the box is worse).
// Usage: node tools/qa-phone-08-contrast.mjs [look ...]   prints one line per distinct failing pair; exit 1 when any body text is under 4.5:1 or large text under 3:1
import { open, audit, measureComplex, look, closeOverlays, go, LOOKS } from './qa-phone-lib.mjs';
const looks = process.argv.slice(2).filter(a => LOOKS.includes(a)); const SEASONS = process.argv.includes('--evergreen') ? ['evergreen'] : ['evergreen', 'spring', 'autumn', 'winter'];
const seen = new Map();
const add = (lk, ac, screen, x, kind) => { const key = [lk, ac, x.el.split(' > ').slice(-2).join(' > '), x.fg, kind === 'px' ? x.bgP20 : x.bg].join('|'); if (!seen.has(key)) seen.set(key, { lk, ac, screen, x, kind }); };
for (const LOOK of (looks.length ? looks : LOOKS)) {
  const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: (LOOK === 'day' || LOOK === 'golden') ? 'light' : 'dark' });
  await t.page.emulateMedia({ reducedMotion: 'reduce' });   // entrance animations would give mid-fade colours
  await t.page.waitForTimeout(700);
  for (const AC of SEASONS) {
    await look(t, LOOK, AC);
    const here = async (screen, root) => { const a = await audit(t, { root }); for (const x of a.contrast) if (!x.dis) add(LOOK, AC, screen, x, 'css'); const cf = await measureComplex(t, a.complex, 60); for (const x of cf) add(LOOK, AC, screen, x, 'px'); };
    const P = await t.eval(() => ({ sid: Calc.sessionsDesc()[0].id, tpl: S.templates[0].id }));
    for (const [name, p] of [['home'], ['train'], ['progress'], ['history'], ['profile'], ['routine', { id: P.tpl }], ['session', { id: P.sid }], ['exercise', { id: 'bench_bb' }], ['summary', { id: P.sid, ach: [] }]]) {
      await go(t, name, p); await t.page.waitForTimeout(500); await here(name);
      if (name === 'home' || name === 'profile' || name === 'progress') { await t.eval(() => window.scrollTo(0, innerHeight * 0.8)); await t.page.waitForTimeout(250); await here(name + ' (scrolled)'); await t.eval(() => window.scrollTo(0, 0)); }
    }
    await go(t, 'home'); await t.eval(() => document.querySelector('[data-act="hm:level"]').click()); await t.page.waitForTimeout(700); await here('level sheet', '#overlay-root'); await closeOverlays(t);
    await go(t, 'train'); await t.eval(() => Builder.open()); await t.page.waitForTimeout(700); await here('builder', '#overlay-root'); await t.eval(() => document.querySelector('[data-act="bd:build"]').click()); await t.page.waitForTimeout(800); await here('builder preview', '#overlay-root'); await closeOverlays(t);
    await t.eval(() => { S.settings.logMode = 'focus'; Workout.start({ tplId: S.templates[0].id }); }); await t.page.waitForTimeout(900); await closeOverlays(t); await here('workout focus');
    await t.eval(() => document.querySelector('[data-act="wk:fDone"]').click()); await t.page.waitForTimeout(800); await here('workout focus rest');
    await t.eval(() => { S.settings.logMode = 'list'; Router.refresh(); }); await t.page.waitForTimeout(600); await here('workout list');
    await t.eval(() => { S.active = null; try { Store.saveActiveSoon(); } catch (e) {} document.body.classList.remove('wk-resting'); Router.tab('home'); }); await t.page.waitForTimeout(500);
  }
  await t.close();
}
const rows = [...seen.values()];
const byPair = new Map();
for (const r of rows) { const k = r.x.el.split(' > ').slice(-2).join(' > ') + '|' + r.lk; if (!byPair.has(k)) byPair.set(k, { ...r, acs: new Set() }); byPair.get(k).acs.add(r.ac); }
for (const r of byPair.values()) { const x = r.x; console.log(r.kind === 'px' ? `[${r.lk}/${[...r.acs].join(',')}] ${r.screen}: p20 ${x.p20}:1 (median ${x.p50}) text ${x.fg} on ${x.bgP20} need ${x.need} ${x.fs}px/${x.fw} "${x.text}" ${x.el.split(' > ').slice(-2).join(' > ')}` : `[${r.lk}/${[...r.acs].join(',')}] ${r.screen}: ${x.ratio}:1 text ${x.fg} on ${x.bg} need ${x.need} ${x.fs}px/${x.fw || ''}${x.op < 1 ? ' opacity ' + x.op : ''} "${x.text}" ${x.el.split(' > ').slice(-2).join(' > ')}`); }
console.log(rows.length ? 'FAIL ' + byPair.size + ' distinct' : 'PASS'); process.exit(rows.length ? 1 : 0);
