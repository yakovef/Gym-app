// Navigation integrity: every screen name the code navigates to must be a registered screen (an unknown name only
// shows "Coming soon"), and every registered screen must open without an error on the demo log.
//   node tools/test-routes.mjs [--file dist/next.html]
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { open } from './harness.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : 'dist/next.html';
let fails = 0; const ok = (c, name, extra) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c || extra === undefined ? '' : '  -> ' + JSON.stringify(extra))); if (!c) fails++; };
const t = await open({ seed: 'demo', file: FILE, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00' });
const reg = await t.eval(() => Object.keys(Router.defs).sort());
console.log('     screens:', reg.join(' '));
// 1. literal targets in the sources
const used = new Map();
for (const f of fs.readdirSync(path.join(HERE, '..', 'parts')).filter(x => x.endsWith('.js'))) {
  const s = fs.readFileSync(path.join(HERE, '..', 'parts', f), 'utf8');
  for (const re of [/Router\.(?:go|tab|replace)\(\s*'([a-z0-9_-]+)'/g, /data-go="([a-z0-9_-]+)"/g, /\bgo:\s*'([a-z0-9_-]+)'/g]) for (const m of s.matchAll(re)) { if (!used.has(m[1])) used.set(m[1], new Set()); used.get(m[1]).add(f); }
}
const unknown = [...used].filter(([k]) => !reg.includes(k)).map(([k, v]) => k + ' (' + [...v].join(', ') + ')');
ok(unknown.length === 0, used.size + ' screen names are used in the code and every one is registered', unknown);
// 2. every screen opens (with the id it needs) and shows no "Coming soon"
const ids = await t.eval(() => ({ tpl: S.templates[0].id, ses: S.sessions[S.sessions.length - 1].id, ex: S.sessions[S.sessions.length - 1].ex[0].exId, prog: (typeof PROGRAMS !== 'undefined' && PROGRAMS[0] && PROGRAMS[0].id) || null }));
const params = { routine: { id: ids.tpl }, 'routine-edit': { id: ids.tpl }, session: { id: ids.ses }, exercise: { id: ids.ex }, program: { id: ids.prog }, summary: { id: ids.ses } };
const bad = [];
for (const name of reg) {
  if (name === 'workout' || name === 'onboarding') continue;      // need a workout in progress / a first launch: covered by their own suites
  const before = t.errors.length;
  await t.eval(([n, p]) => { while (Router.overlays().length) Router.back(); Router.go(n, p || {}); }, [name, params[name]]); await t.page.waitForTimeout(450);
  const a = await t.eval(() => ({ cur: Router.cur().name, text: document.querySelector('#view').innerText.trim().length, toast: [...document.querySelectorAll('.toast')].map(x => x.innerText).join(' | ') }));
  if (a.cur !== name || a.text < 20 || /coming soon/i.test(a.toast) || t.errors.length > before) bad.push({ name, ...a, errs: t.errors.slice(before, before + 2) });
}
ok(bad.length === 0, 'every screen opens on the demo log, with content and without "Coming soon" or errors', bad);
await t.close();
console.log(fails ? fails + ' FAILED' : 'all route checks passed'); process.exit(fails ? 1 : 0);
