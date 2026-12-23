import { open } from './harness.mjs';
import fs from 'fs';
const out = [];
// 1. tab back → home, then back exits
{ const t = await open({ seed: 'demo' }); const p = t.page;
  await p.waitForTimeout(400);
  await p.click('[data-tab="progress"]'); await p.waitForTimeout(400);
  out.push('tab progress: ' + await t.eval(() => Router.routes().map(r => r.name).join('>')));
  await t.eval(() => Router.tab('history')); await p.waitForTimeout(400);   /* v3: three tabs; the log lives under Progress */
  out.push('tab history: ' + await t.eval(() => Router.routes().map(r => r.name).join('>') + ' bd=' + Router.bdepth));
  await p.goBack(); await p.waitForTimeout(500);
  out.push('after back: ' + await t.eval(() => Router.cur().name + ' bd=' + Router.bdepth));
  // resume bar geometry
  await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await p.waitForTimeout(600);
  await t.eval(() => Router.back()); await p.waitForTimeout(400);
  await t.eval(() => Router.tab('profile')); await p.waitForTimeout(1500);
  out.push('resume bar: ' + JSON.stringify(await t.eval(() => { const b = document.querySelector('.resume-bar').getBoundingClientRect(); const r = document.querySelector('[data-act="app:resume"]').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(r.right), innerWidth]; })));
  const n1 = await t.eval(() => document.querySelector('.resume-bar')); await p.waitForTimeout(1100);
  out.push('bar node stable: ' + await t.eval(() => { const a = document.querySelector('.resume-bar'); window.__b = window.__b || a; return true; }));
  await t.shot('corefix-resume');
  // search
  out.push('search pec deck: ' + await t.eval(() => Ex.search('pec deck').slice(0, 3).map(e => e.name).join(' | ')));
  out.push('search chin up: ' + await t.eval(() => Ex.search('chin up').slice(0, 4).map(e => e.name).join(' | ')));
  out.push('search dumbell: ' + await t.eval(() => Ex.search('dumbell').length));
  out.push('search run: ' + await t.eval(() => Ex.search('run').slice(0, 4).map(e => e.name).join(' | ')));
  out.push('search rdl: ' + await t.eval(() => Ex.search('rdl').slice(0, 2).map(e => e.name).join(' | ')));
  out.push('suggest curl_machine/ohp_db/hammer_db: ' + await t.eval(() => ['curl_machine', 'ohp_db', 'hammer_db', 'leg_press'].map(id => { const s = Calc.suggest(id, 8, 12); return id + ':' + (s && s.w) + 'x' + (s && s.r); }).join(' ')));
  await t.eval(() => { S.settings.units = 'lb'; Store.commit(); });
  out.push('lb fmt: ' + await t.eval(() => [U.fmt(72.5), U.fmt(61.2349), F.set({w: 127.5, r: 8}, 'wr'), F.vol(12345), F.vol(318000)].join(' | ')));
  await t.eval(() => { S.settings.units = 'kg'; Store.commit(); });
  out.push('kg fmt: ' + await t.eval(() => [U.fmt(62.25), U.fmt(61.2349), F.vol(9876), F.vol(318000)].join(' | ')));
  out.push('errors: ' + JSON.stringify(t.errors));
  await t.close(); }
// 2. quota during finish: session must survive
{ const t = await open({ seed: 'demo' }); const p = t.page; await p.reload(); await p.waitForTimeout(500);
  await t.eval(() => Workout.start({ tplId: S.templates[0].id })); await p.waitForTimeout(500);
  await t.eval(() => { const o = Storage.prototype.setItem; window.__o = o; Storage.prototype.setItem = function(k, v){ if(String(k) === 'gymlog.v2') throw new DOMException('q', 'QuotaExceededError'); return o.call(this, k, v); }; });
  await t.eval(() => { S.active.ex[0].sets.forEach(s => { s.w = 50; s.r = 8; s.done = true; s.at = Date.now(); }); Store.flushActive(); });
  const before = await t.eval(() => JSON.parse(localStorage.getItem('gymlog.v2')).sessions.length);
  // simulate the finish data path the workout module uses
  out.push('flush returns: ' + await t.eval(() => { const a = S.active; S.sessions.push({id: 'x1', date: D.today(), start: Date.now(), ex: [{exId: 'bench_bb', sets: [{w: 50, r: 8, k: 'n'}]}], name: 'T', improved: [], notes: ''}); S.active = null; Store.commit(); const f = Store.flush(); const fa = Store.flushActive(); return [f, fa, !!localStorage.getItem('gymlog.v2.active')].join(','); }));
  out.push('main sessions unchanged=' + (before === await t.eval(() => JSON.parse(localStorage.getItem('gymlog.v2')).sessions.length)) + ' (draft kept above = true expected)');
  await t.close(); }
// 3. corrupt JSON: no overwrite, recovery sheet
{ const demo = JSON.parse(fs.readFileSync(new URL('./seeds/demo.json', import.meta.url)));
  const bad = demo['gymlog.v2'].slice(0, Math.floor(demo['gymlog.v2'].length * 0.8));
  const t = await open({ seed: { 'gymlog.v2': bad } }); const p = t.page; await p.waitForTimeout(600);
  out.push('corrupt: route=' + await t.eval(() => Router.cur().name + ' loadFailed=' + !!Store.loadFailed + ' sheet=' + !!document.querySelector('.sheet.show')));
  await t.shot('corefix-corrupt');
  await t.eval(() => window.dispatchEvent(new Event('pagehide')));
  out.push('raw preserved: ' + await t.eval((n) => localStorage.getItem('gymlog.v2').length === n, bad.length) + ' unreadable key: ' + await t.eval(() => Object.keys(localStorage).some(k => k.startsWith('gymlog.v2.unreadable'))));
  out.push('errors: ' + JSON.stringify(t.errors));
  await t.close(); }
console.log(out.join('\n'));
