// Shared helpers for the workout tests (imported by tools/test-workout*.mjs; not a test by itself).
import { open } from './harness.mjs';
export const FILE = process.env.WK_FILE || 'dist/workout.html';
export const NOW = '2026-12-23T12:00:00+02:00';
export const TZ = 'Asia/Jerusalem';
let fails = 0, passes = 0;
export function ok(cond, name, extra) {
  if (cond) { passes++; if (process.env.WK_VERBOSE) console.log('  ok   ' + name); }
  else { fails++; console.log('  FAIL ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
export function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name, { got: a, want: b }); }
export function summary(label) { console.log(`${label}: ${passes} passed, ${fails} failed`); if (fails) process.exitCode = 1; }
export async function boot(opts = {}) {
  const t = await open({ seed: 'demo', file: FILE, tz: TZ, now: NOW, ...opts });
  t.wait = (ms) => t.page.waitForTimeout(ms);
  t.tap = async (sel, o) => { await t.page.click(sel, o); await t.wait(60); };
  t.active = () => t.eval(() => JSON.parse(JSON.stringify(S.active)));
  t.phase = (p) => t.eval((p) => { S.settings.theme = p; Theme.apply({ force: true }); }, p);
  t.start = async (o) => { await t.eval((o) => { Workout.start(o); }, o); await t.wait(420); };
  t.confirm = async (yes = true) => { await t.wait(340); await t.page.click(`.dialog [data-dv="${yes ? 1 : 0}"]`); await t.wait(380); };
  t.choose = async (text) => { await t.wait(340); await t.page.click(`.sheet .choice:has-text("${text}")`); await t.wait(420); };
  t.closeSheet = async () => { await t.wait(320); await t.page.click('.sheet.show [data-act="ui:close"]'); await t.wait(420); };
  t.skipRest = async () => { await t.wait(380); if (await t.page.$('#wk-f-act [data-act="wk:restSkip"]')) { await t.page.click('#wk-f-act [data-act="wk:restSkip"]'); await t.wait(380); } };
  t.noErrors = (label) => { ok(t.errors.length === 0, label + ': no console errors', t.errors.slice(0, 3)); };
  // every localStorage key the preview may write starts with gymlog.next; the live key must stay byte-identical
  t.liveKey = () => t.eval(() => localStorage.getItem('gymlog.v2'));
  t.strayKeys = () => t.eval(() => Object.keys(localStorage).filter(k => !k.startsWith('gymlog.next') && k !== '__seeded' && !['gymlog.v2', 'gymlog', 'gymlog_draft', 'gymlog_bonus', 'gymlog_variants', 'gymlog_named_v1', 'gymlog_theme'].includes(k)));
  return t;
}
