import { app } from './qa-parity-lib.mjs';
const one = (s, n = 800) => s.replace(/\n/g, ' | ').slice(0, n);
for (const which of ['old', 'new']) {
  const t = await app(which);
  await t.tap('[data-act="hm:light"]', { wait: 1200 });
  let d = await t.snap(which + '-light');
  console.log('=====', which, 'after "Log it": route', d.route, 'layer', d.layer, '\n', one(d.layer ? d.topText : d.text), '\n  acts:', [...new Set((d.layer ? d.topActs : d.acts).map(a => a.slice(0, 45)))].join(' ;; ').slice(0, 900));
  console.log('  active:', await t.eval(() => S.active ? JSON.stringify({ name: S.active.name, light: S.active.light, bonus: S.active.bonus, ex: S.active.ex.map(e => e.exId + ':' + e.sets.map(s => [s.w, s.r, s.t, s.done ? 'd' : ''].join('/')).join(',')) }) : 'none'), '| sessions', await t.eval(() => S.sessions.length));
  await t.close();
}
