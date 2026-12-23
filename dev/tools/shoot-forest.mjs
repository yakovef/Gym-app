// Forest scene engine: screenshots and checks (parts/34-forest.js + parts/34-forest.css, loaded on a bare demo page).
// Usage (from dev/):  node tools/shoot-forest.mjs [--out forest] [--times night,dawn,...] [--states new,3wk,owner,2yr]
//                       [--no-checks] [--no-sheets] [--no-shots] [--dpr 2] [--seed 7] [--season autumn] [--motion off]
// Writes shots/<out>/<n>-<time>_<n>-<state>.png (390x490), shots/<out>/sizes/*.png (360x440 and 390x844),
// contact sheets in shots/<out>/sheets and shots/<out>/sizes/sheets (tools/sheet.py), shots/<out>/export/share.png (toPNG)
// and shots/<out>/report.json (determinism, update cost, grow, export, motion modes, element counts, build times).
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes('--' + k);
const OUT = path.join(ROOT, 'shots', arg('out', 'forest'));
const DPR = +arg('dpr', 2);
const SEED = +arg('seed', 7);
const SEASON = arg('season', 'evergreen');
const MOTION = arg('motion', 'off');

export const TIMES = [['night', 1], ['dawn', 5.75], ['noon', 12], ['golden', 17.67], ['dusk', 18.25], ['evening', 21.5]];
const ALL_ANIMALS = ['robin', 'squirrel', 'hedgehog', 'fox', 'deer', 'owl', 'hare', 'woodpecker', 'badger', 'eagle'];

// week keys: Sundays, newest = 2026-12-20, oldest first in the array
function weekKeys(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = new Date(2026, 11, 20 - i * 7); out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')); }
  return out;
}
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function dataState(name) {
  if (name === 'new') return { level: 0, weeks: [], wildlife: [] };
  if (name === '3wk') {
    const k = weekKeys(3);
    return { level: 1, wildlife: ['robin'], weeks: [{ key: k[0], stage: 3, full: false, bloom: 1 }, { key: k[1], stage: 4, full: true, bloom: 0 }, { key: k[2], stage: 2, full: false, bloom: 0, current: true }] };
  }
  if (name === 'owner') {      // the owner today: level 5, 17 weeks, most of them full, 9 blossoming weeks
    const k = weekKeys(17), r = rnd(11);
    const stages = [4, 4, 3, 4, 4, 0, 4, 4, 4, 2, 4, 4, 3, 4, 4, 4, 3];
    const blooms = [1, 0, 2, 0, 1, 0, 3, 0, 1, 0, 2, 1, 0, 0, 1, 2, 0];
    return { level: 5, wildlife: ['robin', 'squirrel', 'hedgehog', 'fox', 'deer', 'owl'], weeks: k.map((key, i) => ({ key, stage: stages[i], full: stages[i] === 4 && r() > 0.2, bloom: blooms[i], current: i === 16 })) };
  }
  if (name === '26wk') {
    const k = weekKeys(26), r = rnd(5);
    return { level: 6, wildlife: ALL_ANIMALS, weeks: k.map((key, i) => ({ key, stage: 4, full: r() > 0.3, bloom: r() > 0.5 ? 1 + Math.floor(r() * 3) : 0, current: i === 25 })) };
  }
  if (name === '2yr') {
    const k = weekKeys(104), r = rnd(3);
    return { level: 8, wildlife: ALL_ANIMALS, weeks: k.map((key, i) => { const v = r(); const stage = v < 0.07 ? 0 : v < 0.13 ? 2 : v < 0.3 ? 3 : 4; return { key, stage, full: stage === 4 && r() > 0.25, bloom: r() > 0.62 ? 1 + Math.floor(r() * 3) : 0, current: i === 103 }; }) };
  }
  throw new Error('unknown state ' + name);
}
const STATES = ['new', '3wk', 'owner', '2yr'];

const css = fs.readFileSync(path.join(ROOT, 'parts', '34-forest.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'parts', '34-forest.js'), 'utf8');
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#777}#host{position:absolute;left:0;top:0;height:490px;max-height:none;min-height:0}${css}</style></head>
<body><div id="host"></div><script>${js}</script></body></html>`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 620, height: 900 }, deviceScaleFactor: DPR });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
await page.setContent(PAGE);

async function mountScene(w, h, opts) {
  await page.evaluate(({ w, h, opts }) => {
    if (window.__c) window.__c.destroy();
    const host = document.getElementById('host');
    host.style.width = w + 'px'; host.style.height = h + 'px';
    window.__taps = [];
    window.__c = Forest.mount(host, Object.assign({ onTap: (e) => window.__taps.push(e) }, opts));
  }, { w, h, opts });
}
async function shot(file, w, h) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.waitForTimeout(60);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: h } });
}
function sheets(folder) {
  try { return execFileSync('python3', [path.join(HERE, 'sheet.py'), folder, '--cols', '4'], { encoding: 'utf8' }).trim().split('\n'); }
  catch (e) { return ['sheet.py failed: ' + e.message]; }
}

const times = (arg('times', '') ? arg('times', '').split(',') : TIMES.map((t) => t[0]));
const states = (arg('states', '') ? arg('states', '').split(',') : STATES);
const report = { out: OUT, seed: SEED, shots: [], sheets: [] };

if (!has('no-shots')) {
  for (const [ti, [tname, hour]] of TIMES.entries()) {
    if (!times.includes(tname)) continue;
    for (const sname of states) {
      const si = STATES.indexOf(sname) + 1 || 9;
      const f = path.join(OUT, `${ti + 1}-${tname}_${si}-${sname}.png`);
      await mountScene(390, 490, Object.assign({ seed: SEED, hour, season: SEASON, motion: MOTION }, dataState(sname)));
      await shot(f, 390, 490);
      report.shots.push(f);
    }
  }
  // other sizes for two of them: the owner at golden hour, a three-week forest at dawn
  if (!arg('times', '') && !arg('states', '')) {
    const variants = [['owner', 'golden', 17.67], ['3wk', 'dawn', 5.75]];
    for (const [sname, tname, hour] of variants) {
      for (const [w, h] of [[360, 440], [390, 844]]) {
        const f = path.join(OUT, 'sizes', `${sname}-${tname}-${w}x${h}.png`);
        await mountScene(w, h, Object.assign({ seed: SEED, hour, season: SEASON, motion: MOTION }, dataState(sname)));
        await shot(f, w, h);
        report.shots.push(f);
      }
    }
  }
  if (!has('no-sheets')) {
    report.sheets = sheets(OUT);
    if (fs.existsSync(path.join(OUT, 'sizes'))) report.sheets = report.sheets.concat(sheets(path.join(OUT, 'sizes')));
  }
}

if (!has('no-checks')) {
  const checks = {};
  const owner = Object.assign({ seed: SEED, hour: 12, motion: 'off' }, dataState('owner'));
  // 1. same seed, same forest; another seed, another forest
  checks.determinism = await page.evaluate(({ owner }) => {
    const mk = (seed) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;left:0;top:0;width:390px;height:490px'; document.body.appendChild(d); const c = Forest.mount(d, Object.assign({}, owner, { seed })); const h = d.querySelector('.fo-stage').innerHTML.replace(/fo\d+/g, 'fo'); c.destroy(); d.remove(); return h; };
    const a = mk(7), b = mk(7), c = mk(8);
    return { sameSeedIdentical: a === b, otherSeedDiffers: a !== c, markupBytes: a.length };
  }, { owner });
  // 2. time passing does not rebuild geometry
  await mountScene(390, 490, owner);
  checks.update = await page.evaluate(() => {
    const c = window.__c, s0 = c.stats(), p0 = JSON.stringify(c.palette), first = document.querySelector('#host .fo-front path');
    const t0 = performance.now();
    for (let h = 0; h < 24; h += 0.25) c.update({ hour: h });
    const ms = (performance.now() - t0) / 96;
    c.update({ sky: { alt: -3, night: 0.5, warm: 1, sunX: 1.02, sunY: -0.04, moonX: 0.3, moonY: 0.4, moonLit: 0.35, moonWaxing: false } });
    const s1 = c.stats();
    c.update({ season: 'autumn' }); const s2 = c.stats();
    c.update({ level: 6 }); const s3 = c.stats();
    return { buildsBefore: s0.builds, buildsAfter97TimeUpdates: s1.builds, buildsAfterSeason: s2.builds, buildsAfterLevelChange: s3.builds, msPerTimeUpdate: +ms.toFixed(3),
      sameDomNode: first === document.querySelector('#host .fo-front path') || s3.builds > s0.builds, paletteChanged: p0 !== JSON.stringify(c.palette), palette: c.palette };
  });
  // 3. grow()
  await mountScene(390, 490, Object.assign({}, owner, { motion: 'full' }));
  checks.grow = await page.evaluate(async () => {
    const c = window.__c, key = '2026-12-20', t0 = performance.now();
    const p = c.grow(key, 1, 4);
    await new Promise((r) => setTimeout(r, 300));
    const during = !!document.querySelector('#host .fo-grow'), hidden = document.querySelectorAll('#host [data-fo-hid]').length;
    const ok = await p;
    return { resolved: ok, ms: Math.round(performance.now() - t0), overlayDuring: during, staticHiddenDuring: hidden, overlayAfter: !!document.querySelector('#host .fo-grow'), hiddenAfter: document.querySelectorAll('#host [data-fo-hid]').length,
      unknownKey: await c.grow('nope', 1, 2) };
  });
  await mountScene(390, 490, Object.assign({}, owner, { motion: 'full' }));
  await page.evaluate(() => { window.__c.grow('2026-12-20', 1, 4); });
  await page.waitForTimeout(420);
  await shot(path.join(OUT, 'export', 'grow-mid.png'), 390, 490);
  await page.waitForTimeout(1100);
  // 4. toPNG()
  await mountScene(390, 490, Object.assign({}, owner, { hour: 17.67 }));
  checks.toPNG = await page.evaluate(async () => {
    const out = {};
    for (const [w, h] of [[1080, 1350], [0, 0]]) {
      const t0 = performance.now(), b = await (w ? window.__c.toPNG(w, h) : window.__c.toPNG());
      const bmp = await createImageBitmap(b), buf = new Uint8Array(await b.arrayBuffer());
      let bin = ''; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      out[w ? 'share' : 'default'] = { type: b.type, bytes: b.size, width: bmp.width, height: bmp.height, ms: Math.round(performance.now() - t0), pngSignature: buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71, b64: btoa(bin) };
    }
    return out;
  });
  for (const k of Object.keys(checks.toPNG)) {
    fs.mkdirSync(path.join(OUT, 'export'), { recursive: true });
    fs.writeFileSync(path.join(OUT, 'export', k + '.png'), Buffer.from(checks.toPNG[k].b64, 'base64'));
    delete checks.toPNG[k].b64; checks.toPNG[k].file = path.join(OUT, 'export', k + '.png');
  }
  // 5. motion modes
  checks.motion = {};
  for (const m of ['full', 'reduced', 'off']) {
    await mountScene(390, 490, Object.assign({}, owner, { hour: 1, motion: m, season: 'autumn' }));
    await page.waitForTimeout(80);
    checks.motion[m] = await page.evaluate(() => {
      const an = document.getAnimations(), names = {}, props = {};
      an.forEach((a) => { names[a.animationName] = (names[a.animationName] || 0) + 1; (a.effect.getKeyframes ? a.effect.getKeyframes() : []).forEach((k) => Object.keys(k).forEach((p) => { if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) props[p] = 1; })); });
      return { running: an.filter((a) => a.playState === 'running').length, names, animatedProperties: Object.keys(props) };
    });
  }
  await mountScene(390, 490, Object.assign({}, owner, { hour: 1, motion: 'full' }));
  checks.motion.hiddenDocument = await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    const an = document.getAnimations(), r = { total: an.length, running: an.filter((a) => a.playState === 'running').length, paused: an.filter((a) => a.playState === 'paused').length };
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    r.runningAfterVisible = document.getAnimations().filter((a) => a.playState === 'running').length;
    return r;
  });
  // 6. taps
  await mountScene(390, 490, Object.assign({}, owner, { hour: 12 }));
  const pts = await page.evaluate(() => {
    const c = window.__c, found = {};
    for (let y = 4; y < 490; y += 6) for (let x = 4; x < 390; x += 6) { const h = c.hitAt(x, y); if (h && !found[h.type]) found[h.type] = { x, y, key: h.key }; }
    found.sky = { x: 200, y: 40, key: null };
    return found;
  });
  for (const k of Object.keys(pts)) await page.mouse.click(pts[k].x, pts[k].y);
  checks.taps = { probed: pts, received: await page.evaluate(() => window.__taps) };
  // 7. element counts and build times (Chromium, 4x CPU throttling)
  const cdp = await ctx.newCDPSession(page);
  checks.budget = {};
  for (const rate of [1, 4]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    for (const sname of ['new', 'owner', '26wk', '2yr']) {
      const r = await page.evaluate(({ opts }) => {
        const host = document.getElementById('host');
        if (window.__c) window.__c.destroy();
        host.style.width = '390px'; host.style.height = '490px';
        const g = [], b = []; let el = 0;
        for (let i = 0; i < 9; i++) { const c = Forest.mount(host, opts); const s = c.stats(); g.push(s.geomMs); b.push(s.buildMs); el = s.elements; c.destroy(); }
        window.__c = null;
        const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
        return { elements: el, geometryMs: +med(g).toFixed(2), buildMs: +med(b).toFixed(2), worstBuildMs: +Math.max.apply(null, b).toFixed(2) };
      }, { opts: Object.assign({ seed: SEED, hour: 12, motion: 'off' }, dataState(sname)) });
      checks.budget[sname + '@' + rate + 'x'] = r;
    }
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  checks.consoleErrors = errors.slice();
  report.checks = checks;
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ shots: report.shots.length, sheets: report.sheets, checks: report.checks, errors }, null, 1));
await browser.close();
