// Builder screenshots. Usage: node tools/test-builder-shots.mjs <outdir under shots/builder> [--file dist/builder.html] [--phases day,night] [--only name,name]
import { open } from './harness.mjs';
const OUT = 'builder/' + (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'r1');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = arg('--file', 'dist/builder.html');
const PHASES = arg('--phases', 'day,night').split(',');
const ONLY = arg('--only', '').split(',').filter(Boolean);
const NOW = '2026-12-23T12:00:00+02:00', TZ = 'Asia/Jerusalem';
const errors = [];
const want = (n) => !ONLY.length || ONLY.includes(n);

async function session(phase, width, height, seed){
  const t = await open({seed: seed || 'demo', file: FILE, tz: TZ, now: NOW, width: width || 390, height: height || 844});
  await t.eval((ph) => { S.settings.theme = ph; Theme.apply({force: true}); }, phase);
  const tag = phase + (width && width !== 390 ? '-' + width : '') + (seed && seed !== 'demo' ? '-' + seed : '');
  const shot = async (name) => { await t.page.waitForTimeout(420); await t.shot(OUT + '/' + name + '_' + tag); };
  const closeAll = async () => { await t.eval(() => { Router.overlays().slice().reverse().forEach(o => o.close()); document.querySelectorAll('.toast').forEach(x => x.remove()); }); await t.page.waitForTimeout(450); };
  const tap = async (sel) => { await t.page.waitForTimeout(320); await t.page.click(sel); await t.page.waitForTimeout(120); };
  return {t, shot, closeAll, tap, tag};
}

for(const phase of PHASES){
  const {t, shot, closeAll, tap} = await session(phase);
  if(want('01-inputs')){ await t.eval(() => Builder.open()); await shot('01-inputs'); await closeAll(); }
  if(want('02-inputs-home')){ await t.eval(() => Builder.open({place: 'home', focus: 'pull'})); await shot('02-inputs-home'); await closeAll(); }
  if(want('03-inputs-pick')){ await t.eval(() => Builder.open({focus: ['chest', 'biceps']})); await shot('03-inputs-pick'); await closeAll(); }
  if(want('04-inputs-short')){ await t.eval(() => Builder.open({days: 2})); await shot('04-inputs-short'); await closeAll(); }
  if(want('05-inputs-short4')){ await t.eval(() => Builder.open({days: 4})); await shot('05-inputs-short4'); await closeAll(); }
  if(want('06-preview-gym')){ await t.eval(() => Builder.open({focus: 'push'})); await tap('[data-act="bd:build"]'); await shot('06-preview-gym');
    if(want('07-preview-scrolled')){ await t.eval(() => { const b = document.querySelectorAll('.bd-sheet .sheet-body'); b[b.length - 1].scrollTop = 9999; }); await shot('07-preview-scrolled'); }
    await closeAll(); }
  if(want('08-preview-auto-home')){ await t.eval(() => Builder.open({place: 'home'})); await tap('[data-act="bd:build"]'); await shot('08-preview-auto-home');
    if(want('09-preview-cue')){ await tap('.bd-row:nth-of-type(2) [data-act="bd:info"]'); await shot('09-preview-cue'); }
    if(want('10-swap')){ await tap('.bd-row [data-act="bd:swap"]'); await shot('10-swap'); }
    await closeAll(); }
  if(want('11-home-version')){ await t.eval(() => Builder.open({fromTpl: 'tpl_friday', place: 'home'})); await shot('11-home-version'); await closeAll(); }
  if(want('12-home-version-legs')){ await t.eval(() => { S.profile.homeKit = {pullup: false, db: [8, 12, 16], kb: [], bench: false, bands: false}; Store.commit(); Builder.open({fromTpl: 'tpl_thursday', place: 'home'}); });
    await t.eval(() => { const b = document.querySelectorAll('.bd-sheet .sheet-body'); b[b.length - 1].scrollTop = 9999; }); await shot('12-home-version-legs'); await closeAll();
    await t.eval(() => { S.profile.homeKit = {pullup: true, db: [8, 12, 16], kb: [], bench: false, bands: false}; Store.commit(); }); }
  if(want('13-week')){ await t.eval(() => Builder.open({days: 2})); await tap('[data-act="bd:build"]'); await shot('13-week');
    if(want('14-week-2')){ await tap('[data-act="bd:tab"][data-i="1"]'); await t.eval(() => { const b = document.querySelectorAll('.bd-sheet .sheet-body'); b[b.length - 1].scrollTop = 9999; }); await shot('14-week-2'); }
    if(want('15-week-confirm')){ await tap('[data-act="bd:week"]'); await shot('15-week-confirm');
      await t.page.click('.dialog [data-dv="1"]'); await shot('16-week-added'); await t.page.waitForTimeout(300);
      await t.eval(() => Builder.open()); await shot('17-inputs-restore'); }
    await closeAll(); }
  if(want('18-week3')){ await t.eval(() => Builder.open({days: 3, place: 'home', minutes: 30})); await tap('[data-act="bd:build"]'); await shot('18-week3'); await closeAll(); }
  if(want('19-saved')){ await t.eval(() => Builder.open({focus: 'legs', minutes: 60})); await tap('[data-act="bd:build"]'); await tap('[data-act="bd:save"]'); await shot('19-saved'); await closeAll(); }
  t.errors.forEach(e => errors.push('[' + phase + '] ' + e));
  await t.close();
}
if(want('20-fresh') || want('21-small')){
  for(const phase of PHASES.slice(0, 2)){
    if(want('20-fresh')){ const {t, shot, closeAll, tap} = await session(phase, 390, 844, 'fresh');
      await t.eval(() => Builder.open()); await shot('20-fresh-inputs'); await tap('[data-act="bd:build"]'); await shot('20-fresh-preview'); await closeAll();
      t.errors.forEach(e => errors.push('[fresh ' + phase + '] ' + e)); await t.close(); }
    if(want('21-small')){ const {t, shot, closeAll, tap} = await session(phase, 360, 740);
      await t.eval(() => Builder.open({place: 'home', focus: ['shoulders', 'triceps']})); await shot('21-small-inputs'); await tap('[data-act="bd:build"]'); await shot('21-small-preview'); await closeAll();
      await t.eval(() => Builder.open({days: 3})); await tap('[data-act="bd:build"]'); await shot('21-small-week'); await closeAll();
      await t.eval(() => Builder.open({fromTpl: 'tpl_monday', place: 'home'})); await shot('21-small-home-version'); await closeAll();
      t.errors.forEach(e => errors.push('[360 ' + phase + '] ' + e)); await t.close(); }
  }
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'shots ok → shots/' + OUT);
