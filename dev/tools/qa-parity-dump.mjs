// Dump, for both apps with the demo seed, each route's visible text and its tappable actions.
import { open } from './harness.mjs';
import fs from 'fs';
const which = process.argv[2] || 'new';
const file = which === 'old' ? '../index.html' : 'dist/next.html';
const t = await open({ seed: 'demo', file, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, wait: 1500 });
const out = {};
const info = await t.eval(() => {
  const w = (S.sessions || []).slice().sort((a,b)=>(a.start||a.date||0)>(b.start||b.date||0)?1:-1); const last = w[w.length - 1]; const first = w[0];
  const ids = w.map(x => x.id);
  const tpl = (S.templates || [])[0];
  // most used exercise
  const cnt = {}; w.forEach(x => (x.exercises || x.ex || []).forEach(e => { const id = e.exId || e.id; cnt[id] = (cnt[id] || 0) + 1; }));
  const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  return { n: w.length, lastId: last && last.id, tplId: tpl && tpl.id, top, keys: Object.keys(S), wkeys: last ? Object.keys(last) : [], exkeys: last ? Object.keys((last.exercises||last.ex||[{}])[0]) : [], lastDate: last && (last.date||last.start), progId: (S.program && S.program.id) || null };
});
console.log(JSON.stringify(info));
const routes = [['home'], ['train'], ['progress'], ['history'], ['profile'], ['settings'], ['data'], ['tools'], ['goals'], ['achievements'], ['about'], ['body'], ['records'], ['muscles'], ['library'], ['plan'], ['programs'],
  ['routine', { id: info.tplId }], ['routine-edit', { id: info.tplId }], ['exercise', { id: info.top }], ['session', { id: info.lastId }]];
for (const [name, params] of routes) {
  try {
    await t.eval(([n, p]) => Router.go(n, p || {}), [name, params]);
    await t.page.waitForTimeout(900);
    const d = await t.eval(() => {
      const root = document.querySelector('#app') || document.body;
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const acts = [...document.querySelectorAll('[data-act]')].filter(vis).map(el => el.getAttribute('data-act') + ' | ' + (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60));
      return { cur: (Router.cur && Router.cur().name) || '', text: document.body.innerText.replace(/\n{2,}/g, '\n'), acts };
    });
    out[name] = d;
    await t.page.screenshot({ path: `shots/qa-parity/${which}-${name}.png`, fullPage: false });
  } catch (e) { out[name] = { err: String(e).slice(0, 300) }; }
}
fs.mkdirSync('shots/qa-parity', { recursive: true });
fs.writeFileSync(`shots/qa-parity/dump-${which}.json`, JSON.stringify(out, null, 1));
console.log('errors', t.errors.slice(0, 10));
await t.close();
