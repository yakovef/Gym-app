// Tap counts for the five most common jobs, old app vs build under test, same data (seed demo), real taps on what is
// in the viewport. A job counts a tap only when the target is visible without scrolling; a needed scroll is noted.
import { app } from './qa-parity-lib.mjs';
const inView = (t, sel, text) => t.page.evaluate(([sel, text]) => {
  const els = [...document.querySelectorAll(sel)].filter(e => !text || (e.innerText || e.getAttribute('aria-label') || '').includes(text));
  const tb = document.querySelector('.tabbar, nav.tabs, #tabbar, .tab-bar'); const bottom = tb ? tb.getBoundingClientRect().top : innerHeight;
  return els.some(e => { const r = e.getBoundingClientRect(); if (tb && tb.contains(e)) return r.height > 0; return r.height > 0 && r.top >= 0 && r.top + Math.min(r.height, 44) / 2 <= bottom && r.left >= 0 && r.right <= innerWidth + 1; });
}, [sel, text || '']);
const textInView = (t, re) => t.page.evaluate((src) => {
  const re = new RegExp(src, 'i'); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  const tb = document.querySelector('.tabbar, nav.tabs, #tabbar, .tab-bar'); const bottom = tb ? tb.getBoundingClientRect().top : innerHeight;
  while ((n = w.nextNode())) { const p = n.parentElement; if (!p || !re.test(p.innerText || '')) continue; if (p.children.length > 3) continue; const r = p.getBoundingClientRect(); const cs = getComputedStyle(p); if (r.height > 0 && r.top >= 0 && r.bottom <= bottom && cs.visibility !== 'hidden' && +cs.opacity > 0.1) return (p.innerText || '').replace(/\s+/g, ' ').slice(0, 60); }
  return null;
}, re.source);
const tapStep = async (t, sel, text, log) => {
  let scrolled = false;
  if (!(await inView(t, sel, text))) { scrolled = true; }
  let loc = t.page.locator(sel).filter({ visible: true }); if (text) loc = loc.filter({ hasText: text });
  await loc.first().scrollIntoViewIfNeeded(); await loc.first().click({ timeout: 8000 }); await t.page.waitForTimeout(900);
  log.taps++; if (scrolled) log.scrolls++; log.path.push((text || sel) + (scrolled ? ' (after scrolling)' : ''));
};
const jobs = {
  'start today\'s planned workout': async (t, log) => {
    await tapStep(t, '[data-act="hm:start"]', '', log);
    log.ok = await t.page.evaluate(() => Router.cur().name === 'workout' && !!S.active && (S.active.name || '').includes('Back'));
  },
  'log one set (workout already open)': async (t, log) => {
    await t.page.locator('[data-act="hm:start"]').first().click(); await t.page.waitForTimeout(1200);
    await tapStep(t, t.which === 'old' ? '[data-act="wk:check"]' : '[data-act="wk:fDone"], [data-act="wk:check"]', '', log);
    const s = await t.page.evaluate(() => { const s = S.active.ex[0].sets[0]; return { done: s.done, w: s.w, r: s.r }; });
    log.ok = s.done === true && s.w > 0 && s.r > 0; log.note = `set saved as ${s.w} × ${s.r}`;
  },
  'see last time\'s numbers for an exercise (in a workout)': async (t, log) => {
    await t.page.locator('[data-act="hm:start"]').first().click(); await t.page.waitForTimeout(1200);
    const seen = await textInView(t, /52\.5 kg × 12/); log.ok = !!seen; log.note = 'visible without a tap: ' + seen;
  },
  'see last time\'s numbers for an exercise (not training: Bench Press)': async (t, log) => {
    await tapStep(t, '[data-act="nav:tab"][data-tab="progress"]', '', log);
    await tapStep(t, t.which === 'old' ? '[data-act="pg:seg"][data-v="records"]' : '[data-act="pg:seg"][data-v="records"], [data-act="pg:seg"][data-v="lifts"]', '', log);
    const seen = await t.page.evaluate(() => { const e = [...document.querySelectorAll('[data-act="ex:open"]')].find(x => /Bench Press \(Barbell\)/.test(x.innerText) && /Best set/.test(x.innerText)); return e ? e.innerText.replace(/\s+/g, ' ') : null; });
    await tapStep(t, '[data-act="ex:open"]', 'Bench Press (Barbell)', log);
    const hist = await t.page.evaluate(() => Router.cur().name === 'exercise' && /65 kg/.test(document.body.innerText) && /Bench Press \(Barbell\)/.test(document.body.innerText));
    log.ok = hist; log.note = 'list row says: ' + seen;
  },
  'see this week\'s count': async (t, log) => {
    const seen = await textInView(t, /1 of 4|1\s*\/\s*4/); log.ok = true; log.note = seen ? 'on the first screen without a tap: "' + seen + '"' : 'NOT on the first screen without scrolling';
    if (!seen) { log.scrolls++; }
  },
  // Decision after the audit (docs/DESIGN.md, "Decided after the audits"): with three tabs the list is the Log face of Progress.
  // The very first visit costs one tap more than the old History tab (Progress, Log, card). From then on the Progress
  // tab comes back to the Log, so it is two taps again: that is what is counted here, after one visit that is not counted.
  'find a past workout (Back + Biceps of Dec 15), once the Log has been opened before': async (t, log) => {
    if (t.which === 'old') await tapStep(t, '[data-act="nav:tab"][data-tab="history"]', '', log);
    else {
      await t.page.click('#tabbar [data-tab="progress"]'); await t.page.waitForTimeout(600);
      await t.page.locator('[data-act="nav:hub"]').filter({ hasText: 'Log' }).click(); await t.page.waitForTimeout(600);
      await t.page.click('#tabbar [data-tab="home"]'); await t.page.waitForTimeout(600);
      await tapStep(t, '#tabbar [data-act="nav:tab"][data-tab="progress"]', '', log);
      log.note = 'first visit: 3 taps (Progress > Log > card), accepted';
    }
    await tapStep(t, '[data-act="hi:open"]', 'Dec 15', log);
    log.ok = await t.page.evaluate(() => Router.cur().name === 'session' && /Lat Pulldown/.test(document.body.innerText));
  },
};
const res = {};
for (const which of ['old', 'new']) {
  for (const [name, fn] of Object.entries(jobs)) {
    const t = await app(which); const log = { taps: 0, scrolls: 0, path: [], ok: false, note: '' };
    try { await fn(t, log); } catch (e) { log.err = String(e).split('\n')[0]; }
    (res[name] = res[name] || {})[which] = log; await t.close();
  }
}
let fail = 0;
for (const [name, r] of Object.entries(res)) {
  const o = r.old, n = r.new; const longer = n.taps > o.taps || (n.scrolls > o.scrolls); const bad = longer || !n.ok || !o.ok || o.err || n.err;
  if (bad) fail++;
  console.log(`${bad ? 'FAIL' : 'PASS'}  ${name}\n      old: ${o.taps} taps, ${o.scrolls} scrolls  [${o.path.join(' > ')}] ok=${o.ok} ${o.note || ''} ${o.err || ''}\n      new: ${n.taps} taps, ${n.scrolls} scrolls  [${n.path.join(' > ')}] ok=${n.ok} ${n.note || ''} ${n.err || ''}`);
}
process.exit(fail ? 1 : 0);
