// qa-phone 01: every screen, sheet and dialog, at one size in one look. Audits layout, contrast, touch, reachability.
// Usage: node tools/qa-phone-01-tour.mjs --w 390 --h 844 --look night [--accent evergreen] [--seed demo] [--shots] [--nocrawl] [--out /abs/result.json]
import { open, audit, measureComplex, look, closeOverlays, params, go, scrollSteps, SHOTS } from './qa-phone-lib.mjs';
import fs from 'fs';
import path from 'path';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const W = +arg('w', 390), H = +arg('h', 844), LOOK = arg('look', 'night'), ACCENT = arg('accent', ''), SEED = arg('seed', 'demo');
const DOSHOTS = process.argv.includes('--shots'), NOCRAWL = process.argv.includes('--nocrawl');
const tag = `${SEED}-${W}-${LOOK}${ACCENT ? '-' + ACCENT : ''}`;
const OUT = arg('out', '');
const dir = path.join(SHOTS, tag); if (DOSHOTS) fs.mkdirSync(dir, { recursive: true });
const res = { tag, screens: {} };
let n = 0;
const t = await open({ seed: SEED, file: arg('file', 'dist/next.html'), tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: W, height: H, dpr: 1, theme: (LOOK === 'day' || LOOK === 'golden') ? 'light' : 'dark' });
await t.page.waitForTimeout(600);
const shot = async (name) => { if (!DOSHOTS) return; n++; await t.page.screenshot({ path: path.join(dir, String(n).padStart(3, '0') + '-' + name.replace(/[^a-z0-9_-]+/gi, '_') + '.png') }); };
const merge = (into, a) => { for (const k of ['wide', 'clip', 'contrast', 'touch', 'covered', 'small']) { for (const x of a[k]) { const key = JSON.stringify(typeof x === 'string' ? x : [x.el, x.how || '', x.act || '', x.fg || '', x.bg || '']); if (!into._seen.has(k + key)) { into._seen.add(k + key); into[k].push(x); } } } into.over = Math.max(into.over, a.over); };
const blank = () => ({ over: 0, wide: [], clip: [], contrast: [], touch: [], covered: [], small: [], complexFail: [], _seen: new Set() });

const relook = () => t.eval(({ LOOK, ACCENT }) => { if (S.settings.theme !== LOOK || (ACCENT && S.settings.accent !== ACCENT)) { S.settings.theme = LOOK; if (ACCENT) S.settings.accent = ACCENT; Theme.apply({ force: true }); return true; } return false; }, { LOOK, ACCENT });
async function auditHere(label, root, end) {
  const r = res.screens[label] || (res.screens[label] = blank());
  if (await relook()) await t.page.waitForTimeout(300);
  const a = await audit(t, { root, end: !!end });
  merge(r, a);
  const cf = await measureComplex(t, a.complex, 30);
  for (const x of cf) { const key = 'cf' + x.el + x.fg; if (!r._seen.has(key)) { r._seen.add(key); r.complexFail.push(x); } }
  return a;
}
async function auditScreen(label) {
  await scrollSteps(t, async (i, y, last) => { await auditHere(label, undefined, last); if (i < 4) await shot(label + (i ? '-s' + i : '')); else if (last) await shot(label + '-end'); });
  /* at the very end of the page: is the last control clear of the bars? (covered[] is filled by the audit at this scroll position) */
  await t.eval(() => window.scrollTo(0, 0));
}
async function auditOverlay(label) {
  const has = await t.eval(() => document.querySelectorAll('#overlay-root .sheet, #overlay-root .dialog').length);
  if (!has) return false;
  await t.page.waitForTimeout(450);
  const r = res.screens[label] || (res.screens[label] = blank());
  const geo = await t.eval(() => { const els = [...document.querySelectorAll('#overlay-root .sheet, #overlay-root .dialog')]; const el = els[els.length - 1]; const q = el.getBoundingClientRect(); return { top: Math.round(q.top), bottom: Math.round(q.bottom), h: Math.round(q.height), vh: innerHeight, cls: el.className }; });
  if (geo.top < 0 || geo.bottom > geo.vh + 1) r.wide.push('overlay leaves the screen: top ' + geo.top + ' bottom ' + geo.bottom + ' of ' + geo.vh);
  await t.eval(() => { document.querySelectorAll('#overlay-root > [data-qa-top]').forEach(e => e.removeAttribute('data-qa-top')); const els = [...document.querySelectorAll('#overlay-root .sheet, #overlay-root .dialog')]; els[els.length - 1].setAttribute('data-qa-top', '1'); });
  await auditHere(label, '[data-qa-top]', true); await shot(label);
  /* scroll the sheet body to its end and audit again (buttons at the bottom of a long sheet) */
  const scrolled = await t.eval(() => { let did = 0; document.querySelectorAll('#overlay-root .sheet *, #overlay-root .sheet').forEach(el => { if (el.scrollHeight > el.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) { el.scrollTop = el.scrollHeight; did++; } }); return did; });
  if (scrolled) { await t.page.waitForTimeout(250); await auditHere(label, '[data-qa-top]', true); await shot(label + '-end'); }
  return true;
}
const SKIP = /^(nav:|pf:theme|pf:accent|pf:resetGo|pf:recopy|hm:start|hm:resume|hm:quick|tr:start|tr:empty|hi:repeat|bd:start|app:resume|su:done|wk:finish|wk:discard|wk:staleFinish|wk:staleDiscard|pf:obFinish|pf:obSkip|pf:obClose|tr:edSave|tr:edCancel|tr:past|hi:logDay|hi:edit|hm:first|pf:impApply|pf:pasteGo|su:cardSave|su:cardShare|pf:backup|app:backup|hm:fileBackup|pf:install|tr:draftResume|wk:loadTpl|wk:min)/;
async function crawl(label, backTo) {
  if (NOCRAWL) return;
  const acts = await t.eval(() => [...new Set([...document.querySelectorAll('#view [data-act], #resume-slot [data-act]')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.dataset.act))]);
  for (const act of acts) {
    if (SKIP.test(act)) continue;
    const before = await t.eval(() => ({ r: Router.cur().name, p: JSON.stringify(Router.cur().params || {}), y: scrollY, active: !!S.active }));
    const ok = await t.eval((act) => { const el = [...document.querySelectorAll('#view [data-act="' + act + '"], #resume-slot [data-act="' + act + '"]')].find(el => el.getBoundingClientRect().width > 0 && !el.disabled); if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; }, act).catch(() => false);
    if (!ok) continue;
    await t.page.waitForTimeout(550);
    const opened = await auditOverlay(label + '~' + act);
    if (opened) {
      /* one level deeper: each distinct action inside the sheet that opens another overlay */
      const inner = await t.eval(() => [...new Set([...document.querySelectorAll('#overlay-root [data-act]')].filter(el => el.getBoundingClientRect().width > 0).map(el => el.dataset.act))]);
      for (const ia of inner) {
        if (SKIP.test(ia) || ia === 'ui:close' || /^(bd:close)/.test(ia)) continue;
        const cnt0 = await t.eval(() => Router.overlays().length);
        const ok2 = await t.eval((ia) => { const el = [...document.querySelectorAll('#overlay-root [data-act="' + ia + '"]')].find(el => el.getBoundingClientRect().width > 0 && !el.disabled); if (!el) return false; el.click(); return true; }, ia).catch(() => false);
        if (!ok2) continue; await t.page.waitForTimeout(500);
        const st = await t.eval(() => ({ n: Router.overlays().length, r: Router.cur().name }));
        if (st.r !== before.r) break;
        if (st.n > cnt0) { await auditOverlay(label + '~' + act + '~' + ia); await t.eval(() => history.back()); await t.page.waitForTimeout(450); }
        else if (st.n === cnt0 && st.n > 0) { await auditHere(label + '~' + act + '~' + ia + '(same sheet)', '#overlay-root .sheet:last-of-type, #overlay-root .dialog:last-of-type'); await shot(label + '~' + act + '~' + ia); }
        if (st.n === 0) break;
      }
    }
    await closeOverlays(t);
    const after = await t.eval(() => ({ r: Router.cur().name, p: JSON.stringify(Router.cur().params || {}), active: !!S.active }));
    if (after.active && !before.active && !/^workout|^summary/.test(label)) { (res.started = res.started || []).push(label + '~' + act); await t.eval(() => { S.active = null; try { Store.saveActiveSoon(); } catch (e) {} Router.tab('home'); }); await t.page.waitForTimeout(400); await backTo(); continue; }
    if (after.r !== before.r || after.p !== before.p) await backTo();
    else await t.eval((y) => window.scrollTo(0, y), 0);
  }
}

await look(t, LOOK, ACCENT || undefined);
const P = await params(t);
if (SEED === 'fresh') {
  /* onboarding: three steps */
  for (let i = 0; i < 4; i++) {
    const cur = await t.eval(() => Router.cur().name); if (cur !== 'onboarding') break;
    await auditScreen('onboarding-' + i);
    const nx = await t.eval(() => { const b = document.querySelector('[data-act="pf:obNext"]') || document.querySelector('[data-act="pf:obFinish"]') || document.querySelector('[data-act="pf:obSkip"]'); if (b) { b.click(); return b.dataset.act; } return null; });
    await t.page.waitForTimeout(700); if (!nx) break;
  }
  await closeOverlays(t);
  if (await t.eval(() => Router.cur().name === 'onboarding')) { await t.eval(() => { S.profile.onboarded = true; Store.save && Store.save(); Router.tab('home'); }); await t.page.waitForTimeout(500); }
  await look(t, LOOK, ACCENT || undefined);
}
const list = [['home'], ['train'], ['progress'], ['history'], ['profile'], ['routine', P.routine], ['routine-edit', P['routine-edit']], ['plan'], ['programs'], ['program', P.program], ['library'],
  ['session', P.session], ['exercise', P.exercise], ['records'], ['body'], ['muscles'], ['goals'], ['achievements'], ['tools'], ['settings'], ['data'], ['about'], ['summary', P.summary]];
for (const [name, p] of list) {
  if (p === null || (p === undefined && ['routine', 'routine-edit', 'session', 'summary'].includes(name))) continue;
  const back = async () => { await go(t, name, p); };
  await back();
  const cur = await t.eval(() => Router.cur().name);
  await auditScreen(name);
  await crawl(name, back);
  if (name === 'progress') {
    for (const seg of ['lifts', 'body']) { const ok = await t.eval((seg) => { const b = document.querySelector('[data-act="pg:seg"][data-v="' + seg + '"], [data-act="pg:seg"][data-seg="' + seg + '"], [data-act="pg:seg"][data-k="' + seg + '"]'); if (b) { b.click(); return true; } return false; }, seg); await t.page.waitForTimeout(500); if (ok) { await auditScreen('progress-' + seg); await crawl('progress-' + seg, async () => { await back(); await t.eval((seg) => { const b = document.querySelector('[data-act="pg:seg"][data-v="' + seg + '"], [data-act="pg:seg"][data-seg="' + seg + '"], [data-act="pg:seg"][data-k="' + seg + '"]'); if (b) b.click(); }, seg); await t.page.waitForTimeout(400); }); } else res.screens['progress-' + seg + '-NOTFOUND'] = blank(); }
  }
  if (name === 'history') { const ok = await t.eval(() => { const b = [...document.querySelectorAll('[data-act="hi:view"]')].find(x => !x.classList.contains('on')); if (b) { b.click(); return true; } return false; }); await t.page.waitForTimeout(500); if (ok) { await auditScreen('history-cal'); await crawl('history-cal', back); await t.eval(() => { const b = [...document.querySelectorAll('[data-act="hi:view"]')].find(x => !x.classList.contains('on')); if (b) b.click(); }); } }
}
/* builder */
await go(t, 'train'); await t.eval(() => Builder.open()); await t.page.waitForTimeout(700); await auditOverlay('builder-inputs');
await t.eval(() => { const b = document.querySelector('[data-act="bd:build"]'); if (b) b.click(); }); await t.page.waitForTimeout(900); await auditOverlay('builder-preview');
for (const ia of ['bd:swap', 'bd:save', 'bd:info']) { const cnt0 = await t.eval(() => Router.overlays().length); const ok = await t.eval((ia) => { const el = document.querySelector('#overlay-root [data-act="' + ia + '"]'); if (!el) return false; el.click(); return true; }, ia); if (!ok) continue; await t.page.waitForTimeout(500); if (await t.eval(() => Router.overlays().length) > cnt0) { await auditOverlay('builder~' + ia); await t.eval(() => history.back()); await t.page.waitForTimeout(450); } }
await closeOverlays(t);
/* the live workout: focus mode, rest, list mode, keypad, its sheets, finish, summary */
await go(t, 'home');
await t.eval(() => { const up = Plan.upNext(); Workout.start({ tplId: ((up && up.tpl) || S.templates[0]).id }); }); await t.page.waitForTimeout(900);
await closeOverlays(t);
await auditScreen('workout-focus');
await crawl('workout-focus', async () => { await t.eval(() => Router.go('workout')); await t.page.waitForTimeout(500); });
await t.eval(() => { const b = document.querySelector('[data-act="wk:fDone"]'); if (b) b.click(); }); await t.page.waitForTimeout(900);
await t.eval(() => { if (S.active && S.active.restEnd) S.active.restEnd = Date.now() + 47000; }); await t.page.waitForTimeout(600);
await auditScreen('workout-focus-rest');
/* keypad in focus mode */
const kp = await t.eval(() => { const el = document.querySelector('.wk-m-focus input, .wk-m-focus [data-act="wk:kb"], .wk-f-val'); if (el) { el.click(); el.focus && el.focus(); return el.className; } return null; }); await t.page.waitForTimeout(500);
await auditHere('workout-focus-keypad'); await shot('workout-focus-keypad');
await t.eval(() => document.activeElement && document.activeElement.blur()); await closeOverlays(t);
await t.eval(() => { S.settings.logMode = 'list'; Router.refresh(); }); await t.page.waitForTimeout(600);
await auditScreen('workout-list');
await crawl('workout-list', async () => { await t.eval(() => Router.go('workout')); await t.page.waitForTimeout(500); });
const inp = t.page.locator('#view input[inputmode]:visible').first();
if (await inp.count()) { await inp.click().catch(() => {}); await t.page.waitForTimeout(500); await auditHere('workout-list-keypad'); await shot('workout-list-keypad'); await t.eval(() => document.activeElement && document.activeElement.blur()); }
await t.eval(() => { const a = S.active; if (!a) return; a.ex.forEach((e, i) => e.sets.forEach(s => { if (i < 3) { if (Ex.type(e.exId) !== 'bw') s.w = s.w || 40; s.r = s.r || 8; s.done = true; s.at = Date.now(); } })); Store.saveActiveSoon(); Router.refresh(); }); await t.page.waitForTimeout(500);
await t.eval(() => { const b = document.querySelector('[data-act="wk:finish"]'); if (b) b.click(); }); await t.page.waitForTimeout(700);
await auditOverlay('workout-finish-dialog');
await t.eval(() => { const b = document.querySelector('.dialog [data-dv="1"]') || [...document.querySelectorAll('#overlay-root button')].find(x => /Finish/.test(x.textContent)); if (b) b.click(); }); await t.page.waitForTimeout(3200);
res.afterFinish = await t.eval(() => ({ route: Router.cur().name, active: !!S.active, overlays: Router.overlays().length }));
if (res.afterFinish.overlays) { await auditOverlay('after-finish-overlay'); await closeOverlays(t); }
await auditScreen('summary-live');
await crawl('summary-live', async () => {});
res.errors = t.errors.slice(0, 20);
for (const k of Object.keys(res.screens)) delete res.screens[k]._seen;
if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
let tot = 0; for (const [k, v] of Object.entries(res.screens)) { const c = v.wide.length + v.clip.filter(x => x.how !== 'ellipsis').length + v.contrast.length + v.complexFail.length + v.covered.length + (v.over > 0 ? 1 : 0); tot += c; }
console.log(tag, 'screens', Object.keys(res.screens).length, 'raw issues', tot, 'errors', res.errors.length, 'shots', n);
await t.close();
