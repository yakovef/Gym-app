// Screenshot every screen (viewport only) for visual review.
// Usage: node tools/shoot-all.mjs [--file dist/next.html] [--theme night|twilight|golden|day] [--out v3] [--dpr 1] [--full]
// (--theme dark|light still works for builds of the old design). Writes shots/<out>/<theme>/<nn>-<name>.png
import { open } from './harness.mjs';
import fs from 'fs';
import path from 'path';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = arg('file', 'dist/index.html');
const THEME = arg('theme', 'dark');
const OUT = arg('out', 'baseline');
const DPR = +arg('dpr', 1);
const FULL = process.argv.includes('--full');
const W = +arg('w', 390), H = +arg('h', 844);
let n = 0;
const LOCK = async (t) => t.eval((th) => {
  if (typeof PHASES !== 'undefined') { S.settings.theme = (th === 'light' ? 'day' : th === 'dark' ? 'night' : th); Theme.apply(); }   // new design: lock one sun phase
  else if (th === 'light') { S.settings.theme = 'light'; Theme.apply(); }
}, THEME);
async function setTheme(t) { await LOCK(t); }
async function snap(t, name) {
  n++;
  const rel = path.join(OUT, THEME, String(n).padStart(2, '0') + '-' + name);
  fs.mkdirSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'shots', OUT, THEME), { recursive: true });
  await t.page.waitForTimeout(350);
  await t.shot(rel, FULL);
}
const SCHEME = (THEME === 'light' || THEME === 'day' || THEME === 'golden') ? 'light' : 'dark';
const t = await open({ seed: 'demo', file: FILE, theme: SCHEME, width: W, height: H, dpr: DPR });
await t.page.waitForTimeout(500);
await setTheme(t);
const routes = await t.eval(() => Object.keys(Router.defs));
const tabs = ['home', 'train', 'history', 'progress', 'profile'].filter(r => routes.includes(r));
for (const r of tabs) { await t.eval((r) => Router.tab(r), r); await snap(t, r); }
// second fold of the tab roots
for (const r of tabs) { await t.eval((r) => Router.tab(r), r); await t.page.waitForTimeout(200); await t.page.evaluate((h) => window.scrollTo(0, h - 140), H); await snap(t, r + '-2'); }
const P = await t.eval(() => {
  const s = Calc.sessionsDesc()[0], tpl = S.templates[0];
  return { session: s && { id: s.id }, exercise: { id: (s && s.ex[0] && s.ex[0].exId) || 'bench_bb' }, routine: tpl && { id: tpl.id }, 'routine-edit': tpl && { id: tpl.id }, program: { id: PROGRAMS[1].id }, summary: s && { id: s.id, ach: [] } };
});
const subs = ['routine', 'routine-edit', 'plan', 'programs', 'program', 'library', 'session', 'exercise', 'records', 'body', 'muscles', 'goals', 'achievements', 'tools', 'settings', 'data', 'about', 'summary'].filter(r => routes.includes(r));
for (const r of subs) {
  await t.eval(({ r, p }) => { Router.tab('home'); Router.go(r, p || {}); }, { r, p: P[r] });
  await snap(t, r);
}
// live workout
await t.eval(() => { Router.tab('home'); const up = Plan.upNext(); Workout.start({ tplId: (up.tpl || S.templates[0]).id }); });
await t.page.waitForTimeout(700); await snap(t, 'workout');
const checks = await t.page.$$('[data-act="wk:check"]');
for (let i = 0; i < Math.min(3, checks.length); i++) { await checks[i].click(); await t.page.waitForTimeout(350); }
await t.eval(() => { if (S.active && S.active.restEnd) S.active.restEnd = Date.now() + 47000; });
await t.page.waitForTimeout(1100); await snap(t, 'workout-logged');
const inp = t.page.locator('input[inputmode="decimal"]:visible').first();
if (await inp.count()) { await inp.click(); await snap(t, 'workout-keypad'); await t.eval(() => document.activeElement && document.activeElement.blur()); }
await t.eval(() => Router.tab('home')); await snap(t, 'home-in-progress');
console.log('shots', n, 'errors', JSON.stringify(t.errors).slice(0, 400));
await t.close();
// first run
const f = await open({ seed: 'fresh', file: FILE, theme: SCHEME, width: W, height: H, dpr: DPR });
await f.page.waitForTimeout(600);
await LOCK(f);
await snap(f, 'onboarding');
console.log('fresh errors', JSON.stringify(f.errors).slice(0, 300));
await f.close();
