// Integration sweep: every registered route × seeds × widths × themes.
// Checks: no console/page errors, no horizontal overflow, no "NaN|undefined|Infinity|[object Object]" text.
// Usage: node tools/test-all.mjs [--shots] [--file dist/index.html]
import { open } from './harness.mjs';
const SHOTS = process.argv.includes('--shots');
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/index.html';
const problems = [];
const combos = [
  { seed: 'demo', width: 390, height: 844, theme: 'dark' },
  { seed: 'demo', width: 360, height: 740, theme: 'light' },
  { seed: 'legacy', width: 390, height: 844, theme: 'dark' },
  { seed: 'fresh', width: 390, height: 844, theme: 'dark' },
];
for (const c of combos) {
  const t = await open({ seed: c.seed, file: FILE, width: c.width, height: c.height, theme: c.theme });
  await t.eval((th) => { S.settings.theme = th === 'light' ? 'day' : 'night'; Theme.apply({force: true}); }, c.theme);   /* v3: lock a phase so the sweep does not depend on the clock */
  const routes = await t.eval(() => Object.keys(Router.defs));
  for (const name of routes) {
    if (name === 'onboarding' && c.seed !== 'fresh') continue;
    const params = await t.eval((name) => {
      const s = Calc.sessionsDesc()[0], tpl = S.templates[0];
      const map = { session: s && { id: s.id }, summary: s && { id: s.id, ach: [] }, exercise: { id: (s && s.ex[0] && s.ex[0].exId) || 'bench_bb' },
        routine: tpl && { id: tpl.id }, 'routine-edit': tpl && { id: tpl.id }, program: { id: (typeof PROGRAMS !== 'undefined' && PROGRAMS[1]) ? PROGRAMS[1].id : 'fb3' } };
      return map[name] === undefined ? {} : map[name];
    }, name);
    if (params === null) continue;
    const before = t.errors.length;
    try {
      await t.eval(({ name, params }) => { Router.tab('home'); Router.go(name, params); }, { name, params });
      await t.page.waitForTimeout(350);
      const info = await t.eval(() => {
        const txt = document.getElementById('view').innerText;
        const bad = (txt.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b/g) || []).slice(0, 3);
        const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
        /* an element past the right edge is only a problem when nothing clips it: shapes of the forest scene, a glow inside
           a rounded card and the like are cut off by an ancestor that itself ends inside the screen */
        const clipped = (el) => { for(let p = el.parentElement; p && p !== document.body; p = p.parentElement){ const cs = getComputedStyle(p); if((cs.overflowX !== 'visible' || (cs.contain || '').includes('paint')) && p.getBoundingClientRect().right <= innerWidth + 1) return true; } return false; };
        const wide = [...document.querySelectorAll('#view *')].filter(el => { const r = el.getBoundingClientRect(); return r.right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.chips,.hm-scroll,[data-scroll-x]') && !clipped(el); }).slice(0, 3).map(el => el.tagName + '.' + (el.className && el.className.baseVal === undefined ? el.className : '') + ' w=' + Math.round(el.getBoundingClientRect().right));
        return { bad, over, wide, route: Router.cur().name };
      });
      if (info.bad.length) problems.push(`[${c.seed}/${c.width}/${c.theme}] ${name}: bad text ${JSON.stringify(info.bad)}`);
      if (info.over > 0 || info.wide.length) problems.push(`[${c.seed}/${c.width}/${c.theme}] ${name}: horizontal overflow ${info.over}px ${JSON.stringify(info.wide)}`);
      if (SHOTS) await t.shot(`all-${c.seed}-${c.width}-${c.theme}-${name}`, true);
    } catch (e) { problems.push(`[${c.seed}] ${name}: EXCEPTION ${e.message.split('\n')[0]}`); }
    if (t.errors.length > before) problems.push(`[${c.seed}/${c.width}/${c.theme}] ${name}: console ${JSON.stringify(t.errors.slice(before)).slice(0, 600)}`);
  }
  /* the workout builder is a sheet, not a route: open it plain and as the home version of the first routine */
  if (await t.eval(() => typeof Builder !== 'undefined' && !Builder.open.isStub)) {
    for (const how of ['plain', 'home version']) {
      const before = t.errors.length;
      try {
        const opened = await t.eval((how) => { Router.tab('home'); const tpl = S.templates.find(x => !x.light); if (how !== 'plain' && !tpl) return 'skip'; Builder.open(how === 'plain' ? undefined : { fromTpl: tpl.id, place: 'home' }); return 'ok'; }, how);
        if (opened === 'skip') continue;
        await t.page.waitForTimeout(500);
        const info = await t.eval(() => { const sh = document.querySelector('.sheet.show, .sheet'); if (!sh) return { none: true };
          const txt = sh.innerText; const bad = (txt.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object Object\]|\bnull\b/g) || []).slice(0, 3);
          const wide = [...sh.querySelectorAll('*')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).length; return { bad, wide, len: txt.length }; });
        if (info.none || info.len < 20) problems.push(`[${c.seed}/${c.width}/${c.theme}] builder (${how}): no sheet`);
        else { if (info.bad.length) problems.push(`[${c.seed}/${c.width}/${c.theme}] builder (${how}): bad text ${JSON.stringify(info.bad)}`); if (info.wide) problems.push(`[${c.seed}/${c.width}/${c.theme}] builder (${how}): ${info.wide} elements past the right edge`); }
        await t.eval(() => { const o = Router.overlays ? Router.overlays() : []; for (let i = 0; i < o.length; i++) history.back(); });
        await t.page.waitForTimeout(450);
      } catch (e) { problems.push(`[${c.seed}] builder (${how}): EXCEPTION ${e.message.split('\n')[0]}`); }
      if (t.errors.length > before) problems.push(`[${c.seed}/${c.width}/${c.theme}] builder (${how}): console ${JSON.stringify(t.errors.slice(before)).slice(0, 600)}`);
    }
  }
  await t.close();
}
console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'ALL CLEAN');
