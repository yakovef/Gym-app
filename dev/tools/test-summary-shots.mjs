// Screenshots of every summary state. Usage: node tools/test-summary-shots.mjs [outDir under shots/summary, default "round"]
//   SU_FILE=dist/summary-full.html node tools/test-summary-shots.mjs full
import { start, addSession, keepFirst, go, wait, phase, saveBlob } from './test-summary-lib.mjs';
const OUT = 'summary/' + (process.argv[2] || 'round') + '/';
const errors = [];
const TODAY = '2026-12-23';
const settle = 3600;       // the growth moment is over

async function done(t, label) { if (t.errors.length) errors.push(label + ': ' + JSON.stringify(t.errors)); await t.close(); }

/* 1 · a normal workout: the week's tree grows one stage (sprout → sapling), records. All four phases. */
for (const ph of ['day', 'night', 'golden', 'twilight']) {
  const t = await start({ phase: ph });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t, { id, ach: [] });
  if (ph === 'day') { await wait(t, 450); await t.shot(OUT + '01-grow-day-a-before'); await wait(t, 750); await t.shot(OUT + '01-grow-day-b-growing'); }
  await wait(t, settle);
  await t.shot(OUT + '01-grow-' + ph + '-c-top');
  if (ph === 'day' || ph === 'night') {
    await t.shot(OUT + '02-grow-' + ph + '-full', true);
    await t.eval(() => window.scrollTo(0, 560)); await wait(t, 150); await t.shot(OUT + '03-grow-' + ph + '-records');
    await t.eval(() => window.scrollTo(0, 1250)); await wait(t, 150); await t.shot(OUT + '04-grow-' + ph + '-muscles-feel');
    await t.eval(() => window.scrollTo(0, 99999)); await wait(t, 150); await t.shot(OUT + '05-grow-' + ph + '-end');
  }
  await done(t, 'grow-' + ph);
}

/* 2 · the workout that completes the week: the tree is full-grown */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph });
  await addSession(t, { date: '2026-12-20', time: '09:00' });
  await addSession(t, { date: '2026-12-22', time: '18:00' });
  const id = await addSession(t, { date: TODAY, time: '10:30' });
  await go(t, { id, ach: ['perfect_week'] });
  await wait(t, settle);
  await t.shot(OUT + '06-full-' + ph);
  await done(t, 'full-' + ph);
}

/* 3 · a level-up and a new animal (plus an id that is no animal: ignored) */
for (const ph of ['day', 'night', 'golden', 'twilight']) {
  const t = await start({ phase: ph });
  let n = 30;
  while (n > 5 && (await t.eval((n) => { const ss = Calc.sessions().slice(0, n); let p = 0; ss.forEach(s => { p += Calc.counts(s) ? 1 : 0.5; }); return p; }, n)) >= 25) n--;
  await keepFirst(t, n);
  await t.eval(() => { S.achievements = { first_workout: 1, workouts_10: 2, prs_25: Date.now(), workouts_25: Date.now() }; Store.commit(); });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  const g = await t.eval((id) => { const g = Grove.growth(id); return [g.levelBefore.name, g.levelAfter.name, g.levelUp, g.fromStage, g.toStage]; }, id);
  if (ph === 'day') console.log('level-up case:', JSON.stringify(g));
  await go(t, { id, ach: ['workouts_25', 'prs_25'] });
  if (ph === 'day') { await wait(t, 500); await t.shot(OUT + '07-levelup-day-a-before'); await wait(t, settle - 500); } else await wait(t, settle);
  await t.shot(OUT + '07-levelup-' + ph);
  await done(t, 'levelup-' + ph);
}

/* 4 · a light rest-day session: no tree grows, one kind line */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph });
  const id = await addSession(t, { date: TODAY, time: '08:00', bonus: true, place: 'home' });
  await go(t, { id, ach: [] });
  await wait(t, 2000);
  await t.shot(OUT + '08-light-' + ph);
  if (ph === 'day') await t.shot(OUT + '08-light-day-full', true);
  await done(t, 'light-' + ph);
}

/* 5 · a 5th workout in a full week: the tree does not grow, the oak does */
{
  const t = await start({ phase: 'day' });
  for (const d of ['2026-12-20', '2026-12-22']) await addSession(t, { date: d, time: '09:00' });
  await addSession(t, { date: TODAY, time: '07:00' });
  const id = await addSession(t, { date: TODAY, time: '11:00' });
  await go(t, { id, ach: [] });
  await wait(t, 2000);
  await t.shot(OUT + '09-extra-day');
  await done(t, 'extra');
}

/* 6 · after editing a saved workout: no growth moment */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph });
  const id = await t.eval(() => Calc.sessionsDesc()[0].id);
  await go(t, { id, ach: [], edited: true });
  await wait(t, 900);
  await t.shot(OUT + '10-edited-' + ph);
  await done(t, 'edited-' + ph);
}

/* 7 · the very first workout on a fresh install */
for (const ph of ['day', 'night']) {
  const t = await start({ seed: 'fresh', phase: ph });
  const id = await t.eval(() => {
    const ids = EXERCISES.filter(e => e.t === 'wr').slice(0, 3).map(e => e.id);
    const st = +new Date('2026-12-23T10:00:00');
    const s = { id: 't_first', tplId: null, name: 'First workout', date: '2026-12-23', start: st, end: st + 41 * 60000, dur: 41 * 60, notes: '', rating: 0, improved: [],
      ex: ids.map((exId, i) => ({ exId, sets: [{ w: 40 - i * 10, r: 8, k: 'n' }, { w: 40 - i * 10, r: 8, k: 'n' }, { w: 40 - i * 10, r: 7, k: 'n' }] })) };
    S.sessions.push(s); S.achievements = { first_workout: Date.now() }; Store.commit();
    return s.id;
  });
  await go(t, { id, ach: ['first_workout'] });
  await wait(t, settle);
  await t.shot(OUT + '11-first-' + ph);
  if (ph === 'day') await t.shot(OUT + '11-first-day-full', true);
  await done(t, 'first-' + ph);
}

/* 8 · no forest engine: the plain summary */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph });
  await t.eval(() => { Forest.mount = null; });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t, { id, ach: [] });
  await wait(t, 1200);
  await t.shot(OUT + '12-noforest-' + ph);
  await done(t, 'noforest-' + ph);
}

/* 9 · reduced motion: the end state at once */
{
  const t = await start({ phase: 'day', reduced: true });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  await go(t, { id, ach: [] });
  await wait(t, 300);
  await t.shot(OUT + '13-reduced-day');
  await done(t, 'reduced');
}

/* 10 · 360 px wide, a long routine name, lb units */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph, width: 360, height: 740 });
  if (ph === 'night') await t.eval(() => { S.settings.units = 'lb'; Store.commit(); });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5, name: 'Upper body pull and posterior chain accessories', place: 'home' });
  await go(t, { id, ach: ['perfect_week'] });
  await wait(t, settle);
  await t.shot(OUT + '14-w360-' + ph);
  await t.shot(OUT + '14-w360-' + ph + '-full', true);
  await done(t, 'w360-' + ph);
}

/* 11 · sheets: more options, share preview; routine update card */
for (const ph of ['day', 'night']) {
  const t = await start({ phase: ph });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5, extraSet: true });
  await go(t, { id, ach: [] });
  await wait(t, 1200);
  await t.page.click('[data-act="su:more"]'); await wait(t, 500);
  await t.shot(OUT + '15-more-' + ph);
  await t.page.keyboard.press('Escape'); await t.eval(() => { const b = document.querySelector('#overlay-root [data-act="ui:close"]'); if (b) b.click(); else history.back(); }); await wait(t, 500);
  await t.page.click('[data-act="su:share"]'); await wait(t, 1800);
  await t.shot(OUT + '16-share-sheet-' + ph);
  await t.eval(() => history.back()); await wait(t, 500);
  const has = await t.eval(() => { const el = document.querySelector('.su-tpl'); if (el) el.scrollIntoView({ block: 'center' }); return !!el; });
  if (has) { await wait(t, 200); await t.shot(OUT + '17-routine-' + ph); }
  else console.log('note: no routine-update card in this case');
  await done(t, 'sheets-' + ph);
}

/* 12 · the share card itself, as PNG files */
for (const ph of ['day', 'night', 'golden', 'twilight']) {
  const t = await start({ phase: ph });
  const id = await addSession(t, { date: TODAY, time: '10:30', bump: 2.5 });
  const r = await saveBlob(t, `ShareCard.blob(${JSON.stringify(id)})`, 'shots/' + OUT + 'card-' + ph + '.png');
  console.log('card', ph, JSON.stringify(r));
  if (ph === 'day') {
    await t.eval(() => { Forest.mount = null; });
    await t.eval(() => { S.settings.units = 'lb'; Store.commit(); });       // another signature → drawn again, now without the forest
    const r2 = await saveBlob(t, `ShareCard.blob(${JSON.stringify(id)})`, 'shots/' + OUT + 'card-day-noforest.png');
    console.log('card without forest', JSON.stringify(r2));
  }
  await done(t, 'card-' + ph);
}

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors');
