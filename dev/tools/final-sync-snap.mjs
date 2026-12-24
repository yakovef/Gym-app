import { chromium } from 'playwright';
import fs from 'fs';
const URL = 'file://' + process.cwd() + '/dist/index.html';
const demo = JSON.parse(fs.readFileSync('tools/seeds/demo.json', 'utf8'));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const errs = [];
const mk = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); return p; };
const seedPage = await ctx.newPage();
await seedPage.addInitScript((d) => { if (!localStorage.getItem('__seeded')) { localStorage.clear(); for (const k in d) localStorage.setItem(k, d[k]); localStorage.setItem('__seeded', '1'); } }, demo);
await seedPage.goto(URL); await seedPage.waitForTimeout(300); await seedPage.close();
const A = await mk(); await A.goto(URL); await A.waitForTimeout(700);
console.log('A sessions', await A.evaluate(() => S.sessions.length));
// --- #20b: draft sync between instances
await A.evaluate(() => Workout.start({ tplId: 'tpl_monday' })); await A.waitForTimeout(600);
await A.evaluate(() => { const s = S.active.ex[0].sets[0]; s.w = 60; s.r = 8; s.done = true; s.at = Date.now(); Store.flushActive(); });
const B = await mk(); await B.goto(URL); await B.waitForTimeout(800);
console.log('B sees draft:', await B.evaluate(() => !!S.active));
// B logs a set → A should adopt it
await B.evaluate(() => { const s = S.active.ex[0].sets[1]; s.w = 60; s.r = 7; s.done = true; s.at = Date.now(); Store.flushActive(); });
await A.waitForTimeout(500);
console.log('A adopted B set:', await A.evaluate(() => S.active.ex[0].sets[1].done && S.active.ex[0].sets[1].r === 7), '| A still has its set:', await A.evaluate(() => S.active.ex[0].sets[0].done));
// A finishes → B must drop the draft
const n0 = await A.evaluate(() => S.sessions.length);
await A.evaluate(() => { const a = S.active; S.sessions.push({ id: 's_final', tplId: a.tplId, name: a.name, date: D.today(), start: a.start, end: Date.now(), dur: 600, ex: [{ exId: a.ex[0].exId, sets: [{ w: 60, r: 8, k: 'n' }, { w: 60, r: 7, k: 'n' }] }], notes: '', rating: 0, improved: [] }); S.active = null; Store.commit(); Store.flush(); Store.flushActive(); });
await B.waitForTimeout(600);
console.log('B dropped draft after A finished:', await B.evaluate(() => !S.active), '| B has new session:', await B.evaluate(() => S.sessions.some(s => s.id === 's_final')));
await B.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('pagehide')); });
await B.close(); await A.close();
const C = await mk(); await C.goto(URL); await C.waitForTimeout(700);
console.log('fresh open: active resurrected?', await C.evaluate(() => !!S.active), '| sessions', await C.evaluate(() => S.sessions.length) - n0);
// --- #12b: reset snapshot survives a later import
await C.evaluate(() => { Store.snapshot('before reset'); Store.replace(defaultState()); S.profile.onboarded = true; Tpl.addProgram('fb3', true); Store.flush(); });
const legacy = JSON.parse(fs.readFileSync('tools/seeds/legacy.json', 'utf8')).gymlog;
await C.evaluate((txt) => { const p = Store.parseImport(txt); Store.applyImport(p, 'merge'); }, legacy);
console.log('snapshots:', JSON.stringify(await C.evaluate(() => Store.getSnapshots().map(s => [s.reason, s.sessions]))));
// copies are found by what they were made for (they no longer have a storage key each)
await C.evaluate(() => Store.restoreSnapshot(Store.getSnapshots().find(c => c.reason === 'before reset').key));
console.log('after restoring reset copy: sessions', await C.evaluate(() => S.sessions.length), 'name', await C.evaluate(() => S.profile.name));
console.log('errors', errs);
await browser.close();
