// qa-phone 03: names and numbers the owner may really type. Hebrew routine and exercise names, a 60-character name, an emoji name,
// a 500-character note, pounds with a 4-digit weight, 3-digit reps, a volume in millions.
// Usage: node tools/qa-phone-03-names.mjs [--w 360 --h 740] [--look day] [--shots]   → prints layout problems; exit 1 when any is found
import { open, audit, look, closeOverlays, go, scrollSteps, SHOTS } from './qa-phone-lib.mjs';
import fs from 'fs';
import path from 'path';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 360), H = +arg('h', 740), LOOK = arg('look', 'day'), DOSHOTS = process.argv.includes('--shots');
const HE = 'חזה + יד אחורית', LONG = 'Upper body push day with extra triceps and shoulder work 60ch', EMO = '🦵🔥 Leg day 💪🏽';
const HEX = 'לחיצת חזה בשיפוע עם משקולות', LONGX = 'Single-Arm Half-Kneeling Landmine Press With Rotation (Barbell)';
const NOTE = ('Felt strong today, slept eight hours. Left shoulder a little tight on the first two sets, eased off after warming up. ' + 'כתף שמאל קצת תפוסה. ').repeat(4).slice(0, 500);
export function seed() {
  const d = JSON.parse(fs.readFileSync(new URL('./seeds/demo.json', import.meta.url), 'utf8'));
  const v = typeof d['gymlog.v2'] === 'string' ? JSON.parse(d['gymlog.v2']) : d['gymlog.v2'];
  const nm = { tpl_monday: HE, tpl_tuesday: LONG, tpl_thursday: EMO };
  v.customEx = { cx_he: { id: 'cx_he', name: HEX, m: 'chest', m2: ['triceps'], eq: 'dumbbell', t: 'wr', custom: true }, cx_long: { id: 'cx_long', name: LONGX, m: 'shoulders', m2: [], eq: 'barbell', t: 'wr', custom: true } };
  const swap = { pushdown_rope: 'cx_he', incline_db: 'cx_long' };
  for (const t of v.templates) { if (nm[t.id]) t.name = nm[t.id]; if (t.id === 'tpl_monday') { t.note = NOTE; t.ex.forEach(e => { if (swap[e.exId]) e.exId = swap[e.exId]; }); t.ex[0].note = NOTE.slice(0, 200); } }
  let big = null;
  for (const s of v.sessions) { if (nm[s.tplId]) s.name = nm[s.tplId]; if (s.tplId === 'tpl_monday') { s.ex.forEach(e => { if (swap[e.exId]) e.exId = swap[e.exId]; }); big = s; } }
  big.notes = NOTE; big.ex[0].note = NOTE.slice(0, 200);
  big.ex[0].sets.forEach(st => { st.w = 465; st.r = 120; }); big.ex[1].sets.forEach(st => { st.w = 455.5; st.r = 100; });
  v.plan.week['3'] = 'tpl_monday';
  v.settings.units = 'lb'; v.profile.name = 'אלכסנדר הגדול';
  return { 'gymlog.v2': JSON.stringify(v) };
}
if (process.argv[1] && process.argv[1].endsWith('qa-phone-03-names.mjs')) {
  const tag = `names-${W}-${LOOK}`; const dir = path.join(SHOTS, tag); if (DOSHOTS) fs.mkdirSync(dir, { recursive: true });
  const t = await open({ seed: seed(), file: arg('file', 'dist/next.html'), tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: (LOOK === 'day' || LOOK === 'golden') ? 'light' : 'dark' });
  await t.page.waitForTimeout(700); await look(t, LOOK);
  let n = 0; const probs = [];
  const shot = async (name) => { if (!DOSHOTS) return; n++; await t.page.screenshot({ path: path.join(dir, String(n).padStart(2, '0') + '-' + name + '.png') }); };
  const chk = async (label, root) => { const a = await audit(t, { root, contrast: false }); if (a.over > 0) probs.push(`${label}: page scrolls sideways by ${a.over}px`); for (const x of a.wide) probs.push(`${label}: past the edge: ${x}`); for (const x of a.clip) if (x.how !== 'ellipsis') probs.push(`${label}: ${x.how}: ${x.el} "${x.text}" ${JSON.stringify({ sw: x.sw, cw: x.cw, sh: x.sh, ch: x.ch, L: x.L, R: x.R })}`); };
  const screen = async (label) => { await scrollSteps(t, async (i, y, last) => { await chk(label); if (i < 3) await shot(label + (i ? '-s' + i : '')); }); await t.eval(() => window.scrollTo(0, 0)); };
  const ids = await t.eval(() => { const s = Calc.sessionsDesc().find(x => x.tplId === 'tpl_monday'); return { sid: s.id }; });
  for (const [name, p] of [['home'], ['train'], ['routine', { id: 'tpl_monday' }], ['routine', { id: 'tpl_tuesday' }], ['routine-edit', { id: 'tpl_monday' }], ['plan'], ['history'], ['session', { id: ids.sid }], ['exercise', { id: 'cx_he' }], ['exercise', { id: 'cx_long' }], ['exercise', { id: 'bench_bb' }], ['records'], ['progress'], ['profile'], ['library']]) {
    await go(t, name, p); await screen(name + (p ? '-' + (p.id || '').replace(/[^a-z0-9_]/gi, '').slice(0, 12) : ''));
  }
  await go(t, 'progress'); await t.eval(() => { const b = [...document.querySelectorAll('[data-act="pg:seg"]')].find(x => /Lifts/.test(x.textContent)); if (b) b.click(); }); await t.page.waitForTimeout(500); await screen('progress-lifts');
  /* recap sheet */
  await go(t, 'history'); await t.eval(() => HistoryUI.recap()); await t.page.waitForTimeout(800); await chk('recap', '#overlay-root'); await shot('recap'); await closeOverlays(t);
  /* workout */
  await go(t, 'home'); await shot('home-again');
  await t.eval(() => Workout.start({ tplId: 'tpl_monday' })); await t.page.waitForTimeout(900); await closeOverlays(t);
  await screen('workout-focus');
  await t.eval(() => { const b = document.querySelector('[data-act="wk:all"]'); if (b) b.click(); }); await t.page.waitForTimeout(600); await chk('workout-all-sheet', '#overlay-root'); await shot('workout-all'); await closeOverlays(t);
  /* next exercise in focus (the Hebrew one), then rest */
  await t.eval(() => { const a = S.active; a.ex[0].sets.forEach(s => { s.w = 465; s.r = 120; s.done = true; s.at = Date.now(); }); Store.saveActiveSoon(); Router.refresh(); }); await t.page.waitForTimeout(600); await screen('workout-focus-ex2');
  await t.eval(() => { const b = document.querySelector('[data-act="wk:fDone"]'); if (b) b.click(); }); await t.page.waitForTimeout(900); await screen('workout-focus-rest');
  await t.eval(() => { S.settings.logMode = 'list'; Router.refresh(); }); await t.page.waitForTimeout(600); await screen('workout-list');
  await t.eval(() => { const a = S.active; a.notes = document.title && ''; a.ex.forEach((e, i) => e.sets.forEach(s => { if (i < 4) { s.w = i === 0 ? 465 : 455.5; s.r = i === 0 ? 120 : 100; s.done = true; s.at = Date.now(); } })); Store.saveActiveSoon(); Router.refresh(); }); await t.page.waitForTimeout(500);
  await t.eval((NOTE) => { S.active.notes = NOTE; Store.saveActiveSoon(); }, NOTE);
  await t.eval(() => document.querySelector('[data-act="wk:finish"]').click()); await t.page.waitForTimeout(700); await chk('finish-dialog', '#overlay-root'); await shot('finish-dialog');
  await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"]'); if (b) b.click(); }); await t.page.waitForTimeout(3500);
  await closeOverlays(t);
  await screen('summary');
  await t.eval(() => { const b = document.querySelector('[data-act="su:share"]'); if (b) b.click(); }); await t.page.waitForTimeout(2500); await chk('share-sheet', '#overlay-root'); await shot('share-sheet');
  /* the share card itself, as a picture */
  const card = await t.eval(async () => { const c = document.querySelector('#overlay-root canvas'); if (!c) return null; return c.toDataURL('image/png'); });
  if (card && DOSHOTS) fs.writeFileSync(path.join(dir, '99-share-card.png'), Buffer.from(card.split(',')[1], 'base64'));
  console.log(tag, 'share card canvas:', card ? 'yes' : 'none', 'errors:', JSON.stringify(t.errors).slice(0, 400));
  console.log(probs.length ? 'FAIL\n' + [...new Set(probs)].join('\n') : 'PASS');
  await t.close();
  process.exit(probs.length ? 1 : 0);
}
