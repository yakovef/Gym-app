// Helpers for the qa-data-*.mjs data-safety scripts (not a test by itself).
import { open } from './harness.mjs';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NOW = '2026-12-23T12:00:00+02:00';
export const TZ = 'Asia/Jerusalem';
export const PREVIEW = process.env.QA_PREVIEW || 'dist/next.html', LIVE = process.env.QA_LIVE || 'dist/index.html', TODAY = '../index.html';
export const seedOf = (name) => { const o = JSON.parse(fs.readFileSync(path.join(HERE, 'seeds', name + '.json'), 'utf8')); for (const k of Object.keys(o)) if (typeof o[k] !== 'string') o[k] = JSON.stringify(o[k]); return o; };
let fails = 0, passes = 0;
export function ok(cond, name, extra) {
  if (cond) { passes++; console.log('  ok   ' + name + (extra !== undefined && process.env.QA_V ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fails++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  return !!cond;
}
export function done(label) { console.log(`${label}: ${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0); }
export async function boot(opts = {}) {
  const t = await open({ seed: 'demo', file: PREVIEW, tz: TZ, now: NOW, wait: 900, ...opts });
  t.wait = (ms) => t.page.waitForTimeout(ms);
  t.dump = (page) => (page || t.page).evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
  t.confirm = async (yes = true, page) => { const p = page || t.page; await p.waitForSelector('.dialog [data-dv]', { timeout: 8000 }); await p.waitForTimeout(450); await p.click(`.dialog [data-dv="${yes ? 1 : 0}"]`); await p.waitForTimeout(500); };
  t.choose = async (text, page) => { const p = page || t.page; await p.waitForSelector('.sheet .choice', { timeout: 8000 }); await p.waitForTimeout(450); await p.click(`.sheet .choice:has-text("${text}")`); await p.waitForTimeout(500); };
  t.dialogText = (page) => (page || t.page).evaluate(() => { const d = document.querySelector('.dialog.show, .dialog'); return d ? d.innerText : null; });
  t.toasts = (page) => (page || t.page).evaluate(() => Array.from(document.querySelectorAll('.toast')).map(x => x.innerText));
  return t;
}
// tick the first n unchecked sets of the active workout through the app's own handler (values come from history "ghosts" or are typed here)
export async function tick(t, n = 1, page) {
  const p = page || t.page;
  for (let i = 0; i < n; i++) {
    await p.evaluate(() => {
      const a = S.active; let hit = null;
      for (const e of a.ex) { for (const s of e.sets) { if (!s.done) { hit = { e, s }; break; } } if (hit) break; }
      if (!hit) return false;
      const ty = Ex.type(hit.e.exId);
      if (ty === 't') { if (!(hit.s.t > 0)) hit.s.t = 45; } else if (ty === 'cd') { hit.s.d = 2; hit.s.t = 600; } else { if (!(hit.s.r > 0)) hit.s.r = 8; if (ty === 'wr' && typeof hit.s.w !== 'number') hit.s.w = 40; }
      Act.run('wk:check', { dataset: { key: hit.e.key, sid: hit.s.id }, closest: () => null });
      return true;
    });
    await p.waitForTimeout(150);
    // an "odd value" confirm may appear: accept
    if (await p.$('.dialog [data-dv="1"]')) { await p.waitForTimeout(400); await p.click('.dialog [data-dv="1"]'); await p.waitForTimeout(400); }
  }
}
export const diffKeys = (a, b, filter) => { const keys = new Set([...Object.keys(a), ...Object.keys(b)]); const out = []; for (const k of keys) { if (filter && !filter(k)) continue; if (a[k] !== b[k]) out.push(k + (a[k] === undefined ? ' (added)' : b[k] === undefined ? ' (removed)' : ' (changed)')); } return out; };
// the demo log plus one workout that uses every set/exercise field of the data model
export function richState() {
  const rich = JSON.parse(seedOf('demo')['gymlog.v2']);
  rich.customEx = { c_my_lift: { id: 'c_my_lift', name: 'My Lift', m: 'back', m2: ['biceps'], eq: 'barbell', t: 'wr', custom: true }, c_run: { id: 'c_run', name: 'Trail run', m: 'cardio', m2: [], eq: 'other', t: 'cd', custom: true } };
  rich.sessions.push({ id: 's_rich1', tplId: 'tpl_monday', name: 'Rich one', date: '2026-12-20', start: Date.parse('2026-12-20T23:10:00+02:00'), end: Date.parse('2026-12-21T00:25:00+02:00'), dur: 4500,
    ex: [{ exId: 'c_my_lift', note: 'felt strong', link: true, sets: [{ w: 40, r: 10, k: 'w' }, { w: 102.5, r: 5, k: 'n', rpe: 8.5 }, { w: 102.55, r: 4, k: 'f', rpe: 10 }, { w: 80.125, r: 9, k: 'd' }] },
      { exId: 'pullup', sets: [{ w: -20, r: 6, k: 'n' }, { w: 7.5, r: 3, k: 'n', rpe: 9 }, { w: 0, r: 12, k: 'n' }] },
      { exId: 'plank', sets: [{ t: 75, k: 'n' }, { t: 61, k: 'n', rpe: 7 }] },
      { exId: 'c_run', oneOff: true, sets: [{ d: 5.25, t: 1563, k: 'n' }, { t: 600, k: 'n' }, { d: 1.2, k: 'n' }] },
      { exId: 'deleted_exercise_id', sets: [{ w: 33.3, r: 3, k: 'n' }] }],
    notes: 'Line 1\nLine 2', rating: 4, improved: ['+1 rep'], bw: 81.35, place: 'home', legacyDay: null });
  return rich;
}
