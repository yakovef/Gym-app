// Screenshots of every Me screen and state. Usage: node tools/test-me-shots.mjs [round-dir] [--file dist/me.html]
import { open } from './harness.mjs';
const args = process.argv.slice(2);
const fi = args.indexOf('--file'); const FILE = fi >= 0 ? args[fi + 1] : 'dist/me.html';
const DIR = 'me/' + ((args[0] && !args[0].startsWith('--')) ? args[0] : 'r1');
const base = { file: FILE, tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00' };
const lock = (t, phase) => t.eval((p) => { S.settings.theme = p; Theme.apply({ force: true }); Store.commit(); }, phase);
const settle = (t, ms) => t.page.waitForTimeout(ms || 350);
let errs = [];
async function run(name, opts, fn) {
  const t = await open({ ...base, ...opts });
  try { await fn(t); } catch (e) { errs.push(name + ': EXC ' + e.message.split('\n')[0]); }
  if (t.errors.length) errs.push(name + ': ' + JSON.stringify(t.errors).slice(0, 500));
  await t.close();
}
const phases = ['day', 'night', 'golden', 'twilight'];
// 1. the page, demo data, four phases: full-page + the top viewport
for (const ph of phases) {
  await run('me-' + ph, { seed: 'demo' }, async (t) => {
    await lock(t, ph);
    await t.eval(() => Router.go('profile')); await settle(t);
    await t.shot(`${DIR}/me-top-${ph}`);
    await t.shot(`${DIR}/me-full-${ph}`, true);
    if (ph === 'day' || ph === 'night') {
      for (const sec of ['goals', 'kit', 'settings', 'data', 'tools', 'about']) {
        await t.eval((sec) => { const el = document.getElementById('pf-sec-' + sec); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 64); }, sec);
        await settle(t, 150);
        await t.shot(`${DIR}/me-${sec}-${ph}`);
      }
      // fixed look: the four phase chips
      await t.eval(() => { const el = document.getElementById('pf-sec-settings'); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - 64); });
      await t.shot(`${DIR}/me-look-fixed-${ph}`);
    }
  });
}
// 1b. the default look: follow the sun (noon = day), settings section; and pounds
await run('me-sun', { seed: 'demo' }, async (t) => {
  await t.eval(() => Router.go('settings')); await settle(t, 500);
  await t.shot(`${DIR}/me-look-sun-day`);
  await t.page.click('[data-act="pf:units"][data-v="lb"]'); await settle(t, 400);
  await t.eval(() => { Router.tab('home'); Router.go('profile', { sec: 'kit' }); }); await settle(t, 500);
  await t.shot(`${DIR}/me-kit-lb-day`);
});
// 1c. run setup again (real forest on step 1, "Keep my routines" on step 3)
await run('ob-rerun', { seed: 'demo' }, async (t) => {
  await lock(t, 'golden');
  await t.eval(() => { Router.go('about'); }); await settle(t, 400);
  await t.page.click('[data-act="pf:rerun"]'); await settle(t, 700);
  await t.shot(`${DIR}/ob-rerun-1-golden`);
  await t.page.click('[data-act="pf:obNext"]'); await settle(t, 500);
  await t.page.click('[data-act="pf:obPick"][data-v="home"]'); await settle(t, 200);
  await t.shot(`${DIR}/ob-rerun-2-golden`);
  await t.page.click('[data-act="pf:obNext"]'); await settle(t, 500);
  await t.shot(`${DIR}/ob-rerun-3-golden`);
});
// 2. fresh install: the page, 360 wide
await run('me-fresh', { seed: 'fresh', width: 360, height: 740 }, async (t) => {
  await t.eval(() => { S.profile.onboarded = true; Store.commit(); });
  await lock(t, 'day');
  await t.eval(() => Router.tab('profile')); await settle(t);
  await t.shot(`${DIR}/me-fresh-360-day`);
  await t.shot(`${DIR}/me-fresh-360-full-day`, true);
  await lock(t, 'night'); await t.eval(() => Router.refresh()); await settle(t);
  await t.shot(`${DIR}/me-fresh-360-night`);
});
await run('me-demo-360', { seed: 'demo', width: 360, height: 740 }, async (t) => {
  await lock(t, 'day');
  await t.eval(() => Router.go('profile')); await settle(t);
  await t.shot(`${DIR}/me-demo-360-day`);
  await t.shot(`${DIR}/me-demo-360-full-day`, true);
});
// 3. animals: all earned
await run('animals-all', { seed: 'demo' }, async (t) => {
  for (const ph of ['day', 'night']) {
    await lock(t, ph);
    await t.eval(() => { for (const a of Grove.ANIMALS) S.achievements[a.badge] = S.achievements[a.badge] || Date.now() - 864e5 * 3; Store.commit(); Router.go('profile'); });
    await settle(t);
    await t.shot(`${DIR}/animals-all-${ph}`);
  }
});
// 4. sheets
for (const ph of ['day', 'night']) {
  await run('sheets-' + ph, { seed: 'demo' }, async (t) => {
    await lock(t, ph);
    await t.eval(() => Router.go('profile')); await settle(t);
    const sheet = async (name, fn) => { await fn(); await settle(t, 450); await t.shot(`${DIR}/sheet-${name}-${ph}`); await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); }); await settle(t, 450); };
    await sheet('plates', () => t.eval(() => Tools.plates(82.5)));
    await sheet('1rm', () => t.eval(() => Tools.oneRM(80, 6)));
    await sheet('warmup', async () => { await t.eval(() => Act.run('pf:toolWarmup')); await settle(t, 400); await t.page.fill('#pf-wu-w', '100'); });
    await sheet('bw', () => t.eval(() => Act.run('pf:bwOpen')));
    await sheet('import', async () => { const txt = await t.eval(() => JSON.stringify(Store.exportObject())); await t.eval(() => Act.run('pf:importPaste')); await settle(t, 400); await t.page.fill('#pf-paste', txt); await t.page.click('[data-act="pf:pasteGo"]'); await settle(t, 500); });
    await sheet('reset', async () => { await t.eval(() => Act.run('pf:reset')); await settle(t, 450); await t.page.click('.dialog [data-dv="1"]'); });
    await sheet('rest', () => t.eval(() => Act.run('pf:rest')));
  });
}
// 5. onboarding, start to finish, 360 wide (day) and 390 (night)
for (const [ph, w, h] of [['day', 360, 740], ['night', 390, 844], ['golden', 390, 844], ['twilight', 390, 844]]) {
  await run('ob-' + ph, { seed: 'fresh', width: w, height: h }, async (t) => {
    await lock(t, ph); await t.eval(() => Router.refresh()); await settle(t, 500);
    await t.shot(`${DIR}/ob-1-${ph}-${w}`);
    if (ph === 'golden' || ph === 'twilight') return;
    await t.page.fill('#pf-ob-name', 'Dana');
    await t.page.click('[data-act="pf:obDays"][data-d="1"]');
    await t.page.click('[data-act="pf:obNext"]'); await settle(t, 500);
    await t.shot(`${DIR}/ob-2-${ph}-${w}`); await t.shot(`${DIR}/ob-2-full-${ph}-${w}`, true);
    await t.page.click('[data-act="pf:obNext"]'); await settle(t, 500);
    await t.shot(`${DIR}/ob-3-${ph}-${w}`); await t.shot(`${DIR}/ob-3-full-${ph}-${w}`, true);
  });
}
console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'shots ok, no console errors');
