// Shared helpers for the summary tests: open the app, build workouts for the cases, save PNG blobs.
import { open } from './harness.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const FILE = process.env.SU_FILE || 'dist/summary.html';
export const NOW = '2026-12-23T12:00:00+02:00';
export const TZ = 'Asia/Jerusalem';

export async function start(opts = {}) {
  const t = await open({ seed: opts.seed || 'demo', file: opts.file || FILE, tz: TZ, now: opts.now || NOW, width: opts.width || 390, height: opts.height || 844 });
  if (opts.reduced) await t.page.emulateMedia({ reducedMotion: 'reduce' });
  if (opts.phase) await phase(t, opts.phase);
  return t;
}
export const phase = (t, ph) => t.eval((ph) => { S.settings.theme = ph; Theme.apply({ force: true }); }, ph);

/* add one finished workout (a copy of an earlier one) and return its id.
   o: {date:'YYYY-MM-DD', time:'18:10', bump: kg added to every set (→ records), bonus, place, name, from: sessionId, extraSet: bool} */
export const addSession = (t, o) => t.eval((o) => {
  const base = o.from ? Calc.getSession(o.from) : Calc.sessionsDesc().find(s => !!s.bonus === !!o.bonus) || Calc.sessionsDesc()[0];
  const s = JSON.parse(JSON.stringify(base));
  s.id = 't_' + o.date + '_' + Math.random().toString(36).slice(2, 8);
  s.date = o.date;
  s.start = +new Date(o.date + 'T' + (o.time || '18:10') + ':00');
  s.dur = 58 * 60; s.end = s.start + s.dur * 1000;
  s.rating = 0; s.improved = []; s.notes = '';
  if (o.name) s.name = o.name;
  if (o.bonus) s.bonus = true; else delete s.bonus;
  if (o.place) s.place = o.place;
  if (o.bump) s.ex.forEach(e => e.sets.forEach(x => { if (typeof x.w === 'number' && x.w > 0) x.w += o.bump; else if (typeof x.r === 'number') x.r += 1; }));
  if (o.extraSet && s.ex[0]) s.ex[0].sets.push(JSON.parse(JSON.stringify(s.ex[0].sets[s.ex[0].sets.length - 1])));
  S.sessions.push(s);
  Store.commit();
  return s.id;
}, o);

/* keep only the first n workouts of the log (to land just under a level) */
export const keepFirst = (t, n) => t.eval((n) => { S.sessions = Calc.sessions().slice(0, n); S.achievements = {}; Store.commit(); return S.sessions.length; }, n);

export const go = (t, params) => t.eval((p) => { Router.go('summary', p); }, params);
export const wait = (t, ms) => t.page.waitForTimeout(ms);

/* a Blob made in the page → a file on disk; returns {type, size, w, h} */
export async function saveBlob(t, expr, rel) {
  const r = await t.page.evaluate(async (expr) => {
    const blob = await (0, eval)(expr);
    if (!blob) return null;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    const bmp = await createImageBitmap(blob);
    return { type: blob.type, size: blob.size, w: bmp.width, h: bmp.height, sig: Array.from(buf.slice(0, 8)), b64: btoa(bin) };
  }, expr);
  if (!r) return null;
  const p = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from(r.b64, 'base64'));
  delete r.b64;
  return r;
}

let failed = 0;
export function check(name, ok, extra) {
  if (!ok) failed++;
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined && (!ok || process.env.SU_VERBOSE) ? '  → ' + JSON.stringify(extra) : ''));
}
export const failures = () => failed;
