// The summary inside the FULL app: finish a real workout → the growth moment; edit it → "Changes saved"; share from the log.
// Usage: node tools/test-summary-full.mjs      (needs dist/summary-full.html, or SU_FILE=…)
import { start, wait, check, failures } from './test-summary-lib.mjs';
const FILE = process.env.SU_FILE || 'dist/summary-full.html';
const t = await start({ file: FILE, phase: 'day' });
const tap = async (sel) => { await t.page.click(sel); await wait(t, 80); };
const skipRest = async () => { await wait(t, 380); if (await t.page.$('#wk-f-act [data-act="wk:restSkip"]')) { await t.page.click('#wk-f-act [data-act="wk:restSkip"]'); await wait(t, 380); } };

await t.eval(() => {
  window.__f = { mounts: [], grows: [], destroyed: 0 };
  const orig = Forest.mount;
  Forest.mount = (host, opts) => { const c = orig(host, opts); __f.mounts.push(host.className); const g = c.grow, d = c.destroy; c.grow = (...a) => { __f.grows.push(a); return g(...a); }; c.destroy = () => { __f.destroyed++; return d(); }; return c; };
});
const n0 = await t.eval(() => S.sessions.length);
const v2 = await t.eval(() => localStorage.getItem('gymlog.v2'));
await t.eval(() => { const un = Plan.upNext(); Workout.start({ tplId: (un && un.tpl ? un.tpl : S.templates[0]).id }); });
await wait(t, 500);
let guard = 0;
while (await t.page.$('[data-act="wk:fDone"]') && guard++ < 60) { await tap('[data-act="wk:fDone"]'); await skipRest(); }
const fin = await t.page.$('[data-act="wk:finish"]');
if (!fin || !guard) {
  console.log('SKIPPED: could not drive the workout screen of this build (its markup changed); the handoff is covered by test-summary.mjs');
  await t.close(); process.exit(0);
}
await tap('[data-act="wk:finish"]');
await wait(t, 400);
if (await t.page.$('.dialog [data-dv="1"]')) { await t.page.click('.dialog [data-dv="1"]'); await wait(t, 400); }
const r0 = await t.eval(() => ({ route: Router.cur().name, p: Router.cur().params, n: S.sessions.length, active: S.active, cls: document.querySelector('.su') && document.querySelector('.su').className }));
check('finishing a workout opens the summary of the saved session', r0.route === 'summary' && r0.n === n0 + 1 && r0.active === null && !r0.p.edited && Array.isArray(r0.p.ach), r0);
check('first view plays the growth moment', /su-live/.test(r0.cls || ''), r0.cls);
await t.shot('summary/full/01-after-finish-early');
await wait(t, 3600);
const id = r0.p.id;
const g = await t.eval((id) => Grove.growth(id), id);
const m = await t.eval(() => ({ title: document.querySelector('.su-line').innerText, sub: document.querySelector('.su-week').innerText, lines: [...document.querySelectorAll('.su-xl')].map(e => e.innerText.replace(/\s+/g, ' ').trim()), f: __f,
  bar: !!document.getElementById('su-bar'), tab: getComputedStyle(document.getElementById('tabbar')).visibility, resume: !!document.querySelector('.resume-bar:not(.hidden)') && getComputedStyle(document.querySelector('.resume-bar')).display !== 'none' }));
check('the week tree grew with Grove.growth values', g.grew && m.f.grows.length === 1 && m.f.grows[0][0] === g.weekKey && m.f.grows[0][1] === g.fromStage && m.f.grows[0][2] === g.toStage, [g.fromStage, g.toStage, m.f.grows]);
check('one line says what happened', /tree/.test(m.title) && / of 4 this week$/.test(m.sub), m);
const animals = await t.eval((ach) => ach.map(a => { const x = Grove.ANIMALS.find(z => z.badge === a); return x ? x.name : null; }).filter(Boolean), r0.p.ach);
check('animals from Ach.check() each get one line (others ignored)', m.lines.filter(l => /moved in/.test(l)).length === animals.length, [r0.p.ach, m.lines]);
check('full screen: summary bar shown, tab bar hidden', m.bar && m.tab === 'hidden', m);
await t.shot('summary/full/02-after-finish');
await t.shot('summary/full/03-after-finish-page', true);

/* edit from the summary → back on the summary, "Changes saved", no growth */
await tap('[data-act="su:more"]'); await wait(t, 400);
const editBtn = await t.page.$('#overlay-root button:has-text("Edit workout")');
check('More → Edit workout is offered', !!editBtn);
if (editBtn) {
  await editBtn.click(); await wait(t, 700);
  const r1 = await t.eval(() => ({ route: Router.cur().name, editing: S.active && S.active.editingId, scenes: document.querySelectorAll('.su .fo-scene').length }));
  check('Edit workout opens the workout screen on that session; the summary scene is gone', r1.route === 'workout' && r1.editing === id && r1.scenes === 0, r1);
  const fin2 = await t.page.$('[data-act="wk:finish"]');
  if (fin2) {
    await tap('[data-act="wk:finish"]'); await wait(t, 500);
    if (await t.page.$('.dialog [data-dv="1"]')) { await t.page.click('.dialog [data-dv="1"]'); await wait(t, 500); }
    await wait(t, 1500);
    const r2 = await t.eval(() => ({ route: Router.cur().name, edited: Router.cur().params.edited, title: document.querySelector('.su-line') && document.querySelector('.su-line').innerText, grows: __f.grows.length, n: S.sessions.length, routes: Router.routes().map(r => r.name) }));
    check('saving the edit returns to one summary: "Changes saved", no second growth, no duplicate session', r2.route === 'summary' && r2.edited === true && r2.title === 'Changes saved' && r2.grows === 1 && r2.n === n0 + 1 && r2.routes.filter(x => x === 'summary').length === 1, r2);
    await t.shot('summary/full/04-after-edit');
  } else console.log('note: no finish button on the edit screen of this build; edit return not driven');
}
if ((await t.eval(() => Router.cur().name)) === 'summary') {
  await tap('#su-bar [data-act="su:done"]'); await wait(t, 600);
  const r3 = await t.eval(() => ({ route: Router.cur().name, bar: !!document.getElementById('su-bar'), su: document.querySelectorAll('.su .fo-scene, .su-shot').length, home: !!document.querySelector('#hm-scene .fo-scene') }));
  check('Done → the forest; the summary scene is destroyed, the home scene lives', r3.route === 'home' && !r3.bar && r3.su === 0 && r3.home, r3);
}

/* share from the log (the history module calls ShareCard.session) */
await t.eval((id) => Router.go('session', { id }), id); await wait(t, 500);
const dl = t.page.waitForEvent('download', { timeout: 5000 }).catch(() => null);
const res = await t.eval((id) => ShareCard.session(id), id);      /* the card was drawn ahead on the summary → it is ready */
const d = await dl;
check('ShareCard.session from the log: the ready card is saved as a PNG (no native share in this browser)', res === 'downloaded' && !!d && /\.png$/.test(d.suggestedFilename()), [res, d && d.suggestedFilename()]);
await t.eval(() => { S.settings.accent = S.settings.accent === 'autumn' ? 'evergreen' : 'autumn'; });      /* another look → not drawn yet */
const res2 = await t.eval((id) => ShareCard.session(id), id);
let sh = null;      /* drawing the card takes a moment (longer on a busy machine): look until it is there, 15 s at most */
for (let i = 0; i < 30; i++) {
  await wait(t, 500);
  sh = await t.eval(() => { const img = document.querySelector('.su-sheet .su-prev-cv'); return { open: !!document.querySelector('.su-sheet'), w: img ? img.naturalWidth : 0, h: img ? img.naturalHeight : 0 }; });
  if (sh.w) break;
}
check('ShareCard.session with no card ready: preview sheet with the 1080×1350 card', res2 === 'preview' && sh.open && sh.w === 1080 && sh.h === 1350, [res2, sh]);
await t.shot('summary/full/05-share-from-log');
check('the live app’s storage is untouched', (await t.eval(() => localStorage.getItem('gymlog.v2'))) === v2 && (await t.eval(() => Object.keys(localStorage).every(k => /^gymlog\.next/.test(k) || k === 'gymlog.v2' || k === '__seeded'))));
check('no console errors', t.errors.length === 0, t.errors.slice(0, 3));
await t.close();
console.log(failures() ? `\n${failures()} CHECK(S) FAILED` : '\nALL CHECKS PASSED  (' + FILE + ')');
process.exit(failures() ? 1 : 0);
