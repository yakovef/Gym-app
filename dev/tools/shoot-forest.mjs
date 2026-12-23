// Forest scene engine: screenshots and checks (parts/34-forest.js + parts/34-forest.css, loaded on a bare demo page).
// Usage (from dev/):  node tools/shoot-forest.mjs [--out forest] [--times night,dawn,noon,golden,dusk,evening]
//                       [--states new,3wk,owner,2yr | 26wk | lv0..lv9] [--size 390x490] [--sizes] [--only-sizes]
//                       [--no-checks] [--no-sheets] [--no-shots] [--dpr 2] [--seed 7] [--season autumn] [--motion off]
//                       [--src shots/forest-wip/34-forest.js] [--css shots/forest-wip/34-forest.css]   render a working copy
//                       [--lineup levels,stages,hours,seasons]   extra study rows under <out>/lineup/ (implies no main shots):
//                          levels  the hero oak at level 0..9 (noon; --hour 17.67 for another light)
//                          stages  twelve weeks all at stage 1, 2, 3, 4
//                          hours   the owner at the in-between hours 5.4 6.05 6.35 6.7 17.3 17.95 18.5 18.7 (or --hours a,b,c)
//                          seasons the owner at noon in spring, summer, autumn, winter
//                          growth  3, 17, 40, 60, 80 and 104 weeks of training (states 3w ... 104w)
// Writes, under shots/<out>/ (git-ignored):
//   <n>-<time>_<n>-<state>.png      6 times of day x 4 data states at 390x490 (one contact-sheet row per time)
//   sizes/*.png                     the owner at golden hour and a three-week forest at dawn at 360x440 and 390x844,
//                                   then the corners of the supported range (320x300, 600x620, 320x620, 600x300)
//   sheets/, sizes/sheets/          contact sheets (tools/sheet.py --cols 4)
//   export/share.png, default.png   what c.toPNG() returned;  export/grow-mid.png  a frame in the middle of c.grow();
//   export/animal-icons.png         Forest.animal() on light and dark, Forest.animalSvg() in colour
//   report.json                     the checks: same seed same forest, time updates without a rebuild, grow, toPNG,
//                                   motion modes (full, reduced, off, hidden document), taps, element counts and build
//                                   times (also at 4x CPU throttling), rough handling, console errors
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
const [SW, SH] = arg('size', '390x490').split('x').map(Number);   // size of the main shots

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
  const nw = /^(\d+)w$/.exec(name);         // NNw: NN weeks of training at about four workouts a week (for looking at how the forest fills in)
  if (nw) {
    const n = +nw[1], k = weekKeys(n), r = rnd(3 + n), pts = n * 3.6, level = [0, 1, 4, 10, 25, 50, 90, 150, 250, 400].filter((v) => pts >= v).length - 1;
    return { level, wildlife: ALL_ANIMALS.slice(0, Math.min(10, 1 + Math.floor(n / 8))), weeks: k.map((key, i) => { const v = r(); const stage = i === n - 1 ? 2 : v < 0.07 ? 0 : v < 0.13 ? 2 : v < 0.3 ? 3 : 4; return { key, stage, full: stage === 4 && r() > 0.25, bloom: r() > 0.62 ? 1 + Math.floor(r() * 3) : 0, current: i === n - 1 }; }) };
  }
  const lv = /^lv(\d)$/.exec(name);          // lvN: the hero oak at level N with a handful of weeks (for looking at every growth stage)
  if (lv) {
    const n = +lv[1], k = weekKeys(4 + n);
    return { level: n, wildlife: n > 4 ? ['robin', 'squirrel'] : ['robin'], weeks: k.map((key, i) => ({ key, stage: 1 + (i * 3 + n) % 4, full: i % 2 === 0, bloom: i % 3 === 0 ? 1 : 0, current: i === k.length - 1 })) };
  }
  throw new Error('unknown state ' + name);
}
const STATES = ['new', '3wk', 'owner', '2yr'];

const css = fs.readFileSync(path.resolve(ROOT, arg('css', 'parts/34-forest.css')), 'utf8');
const js = fs.readFileSync(path.resolve(ROOT, arg('src', 'parts/34-forest.js')), 'utf8');
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#777}#host{position:absolute;left:0;top:0;height:490px;max-height:none;min-height:0}${css}</style></head>
<body><div id="host"></div><script>${js}</script></body></html>`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Math.max(620, SW), height: 900 }, deviceScaleFactor: DPR });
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

const LINEUP = arg('lineup', '') ? arg('lineup', '').split(',') : [];
if (LINEUP.length) {
  const dir = path.join(OUT, 'lineup'), base = { seed: SEED, season: SEASON, motion: MOTION }, hour = +arg('hour', 12);
  const one = async (name, opts, w, h) => { const f = path.join(dir, name + '.png'); await mountScene(w || SW, h || SH, Object.assign({}, base, opts)); await shot(f, w || SW, h || SH); report.shots.push(f); };
  if (LINEUP.includes('levels')) for (let lv = 0; lv <= 9; lv++) await one('lv' + lv + (hour === 12 ? '' : '-h' + hour), { hour, level: lv, weeks: [], wildlife: [] });
  if (LINEUP.includes('stages')) { const k = weekKeys(12); for (let st = 1; st <= 4; st++) await one('st' + st, { hour, level: 0, wildlife: [], weeks: k.map((key, i) => ({ key, stage: st, full: i % 2 === 0, bloom: i % 3 === 0 ? 2 : 0, current: i === 11 })) }); }
  if (LINEUP.includes('hours')) for (const h of (arg('hours', '5.4,6.05,6.35,6.7,17.3,17.95,18.5,18.7').split(',').map(Number))) await one('h' + String(h).replace('.', '_'), Object.assign({ hour: h }, dataState(arg('state', 'owner'))));
  if (LINEUP.includes('growth')) for (const n of [3, 17, 40, 60, 80, 104]) await one('g' + String(n).padStart(3, '0') + 'w' + (hour === 12 ? '' : '-h' + hour), Object.assign({ hour }, dataState(n + 'w')));
  if (LINEUP.includes('seasons')) for (const se of ['spring', 'summer', 'autumn', 'winter']) await one('se-' + se, Object.assign({ hour }, dataState('owner'), { season: se }));
  if (!has('no-sheets')) report.sheets = sheets(dir);
}

if (!has('no-shots') && !LINEUP.length) {
  for (const [ti, [tname, hour]] of TIMES.entries()) {
    if (!times.includes(tname) || has('only-sizes')) continue;
    for (const sname of states) {
      const si = STATES.indexOf(sname) + 1 || 9;
      const f = path.join(OUT, `${ti + 1}-${tname}_${si}-${sname}.png`);
      await mountScene(SW, SH, Object.assign({ seed: SEED, hour, season: SEASON, motion: MOTION }, dataState(sname)));
      await shot(f, SW, SH);
      report.shots.push(f);
    }
  }
  // other sizes: the two asked for (owner at golden hour, a three-week forest at dawn, each at 360x440 and
  // 390x844), then the corners of the supported range (320..600 wide, 300..620 tall)
  if ((!arg('times', '') && !arg('states', '')) || has('sizes')) {
    const variants = [['1', 'owner', 'golden', 17.67, 360, 440], ['1', 'owner', 'golden', 17.67, 390, 844], ['2', '3wk', 'dawn', 5.75, 360, 440], ['2', '3wk', 'dawn', 5.75, 390, 844],
      ['3', '2yr', 'noon', 12, 320, 300], ['3', '2yr', 'noon', 12, 600, 620], ['4', 'new', 'night', 1, 320, 620], ['4', 'owner', 'dusk', 18.25, 600, 300]];
    for (const [n, sname, tname, hour, w, h] of variants) {
      const f = path.join(OUT, 'sizes', `${n}-${sname}-${tname}-${w}x${h}.png`);
      await mountScene(w, h, Object.assign({ seed: SEED, hour, season: SEASON, motion: MOTION }, dataState(sname)));
      await shot(f, w, h);
      report.shots.push(f);
    }
  }
  if (!has('no-sheets')) {
    report.sheets = sheets(OUT);
    if (fs.existsSync(path.join(OUT, 'sizes'))) report.sheets = report.sheets.concat(sheets(path.join(OUT, 'sizes')));
  }
}

if (!has('no-checks') && !LINEUP.length) {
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
    const gn = document.querySelector('#host .fo-grow-new'), gb = gn ? gn.getBoundingClientRect() : { width: 0, height: 0 };
    const ok = await p;
    return { resolved: ok, ms: Math.round(performance.now() - t0), overlayDuring: during, overlayPx: [Math.round(gb.width), Math.round(gb.height)], staticHiddenDuring: hidden, overlayAfter: !!document.querySelector('#host .fo-grow'), hiddenAfter: document.querySelectorAll('#host [data-fo-hid]').length,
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
  for (const m of ['full', 'fullDay', 'reduced', 'reducedDay', 'off', 'offDay']) {   // at night in autumn (stars, fireflies, leaves) and at noon (birds)
    const day = m.endsWith('Day');
    await mountScene(390, 490, Object.assign({}, owner, { hour: day ? 12 : 1, motion: m.replace('Day', ''), season: 'autumn' }));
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
  // 8. rough handling: odd data, hidden and unsized hosts, moving the host, two scenes, destroy
  checks.robust = await page.evaluate(async ({ owner }) => {
    const out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const mk = (css) => { const d = document.createElement('div'); d.style.cssText = css; document.body.appendChild(d); return d; };
    try {   // odd data
      const h = mk('position:absolute;left:0;top:0;width:390px;height:490px');
      const c = Forest.mount(h, { seed: 'abc', level: 99, hour: 30, season: 'nope', motion: 'sideways', wildlife: ['dragon', 'fox', null], weeks: [null, { stage: 9 }, { key: 5, stage: -2, bloom: -3 }, { key: 'x', stage: 3, bloom: 40, current: 1 }] });
      c.update({ weeks: null, wildlife: null, sky: { hour: 13 } }); c.update(); c.update({ sky: { night: 1 } }); c.update({ sky: null, hour: null, level: '4' });
      out.oddData = { ok: true, elements: c.stats().elements };
      c.destroy(); c.destroy(); c.update({ hour: 3 });
      out.afterDestroy = { children: h.children.length, classes: h.className, growFalse: (await c.grow('x', 1, 2)) === false, toPNGRejects: await c.toPNG(10, 10).then(() => false, () => true) };
      h.remove();
    } catch (e) { out.oddData = { ok: false, error: String(e && e.stack || e) }; }
    try {   // a host the page has not sized gets the default height; a sized one is left alone
      const a = mk(''), c = Forest.mount(a, owner);
      await wait(260);
      out.autoHeight = { viewport: innerHeight, height: a.clientHeight, width: a.clientWidth, auto: a.classList.contains('fo-auto'), sceneH: c.stats().height };
      c.destroy(); a.remove();
      const b = mk('position:absolute;left:0;top:0;width:390px;height:333px'), c2 = Forest.mount(b, owner);
      await wait(60);
      out.sizedHost = { height: b.clientHeight, auto: b.classList.contains('fo-auto'), sceneH: c2.stats().height };
      c2.destroy(); b.remove();
    } catch (e) { out.autoHeight = { error: String(e && e.stack || e) }; }
    try {   // mounted while hidden, shown later; then moved to another parent (the app re-uses the host element)
      const wrap = mk('display:none;position:absolute;left:0;top:0;width:360px;height:440px'), h = document.createElement('div');
      h.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0'; wrap.appendChild(h);
      const c = Forest.mount(h, owner), b0 = c.stats().builds;
      wrap.style.display = 'block'; await wait(320);
      const s1 = c.stats();
      const wrap2 = mk('position:absolute;left:0;top:0;width:320px;height:300px'); wrap2.appendChild(h); await wait(320);
      const s2 = c.stats();
      wrap2.style.display = 'none'; c.update({ hour: 3 }); c.update({ hour: 4 }); const s3 = c.stats(); wrap2.style.display = 'block'; await wait(320);
      out.hiddenAgain = { buildsAfterTwoTimeUpdatesWhileHidden: s3.builds, buildsAfterShownAgain: c.stats().builds };
      out.hiddenThenShown = { buildsWhileHidden: b0, shown: [s1.width, s1.height, s1.builds], moved: [s2.width, s2.height, s2.builds], auto: h.classList.contains('fo-auto') };
      c.destroy(); wrap.remove(); wrap2.remove();
    } catch (e) { out.hiddenThenShown = { error: String(e && e.stack || e) }; }
    try {   // two scenes at once keep their own colours
      const a = mk('position:absolute;left:0;top:0;width:200px;height:300px'), b = mk('position:absolute;left:200px;top:0;width:200px;height:300px');
      const c1 = Forest.mount(a, Object.assign({}, owner, { hour: 12 })), c2 = Forest.mount(b, Object.assign({}, owner, { hour: 1 }));
      out.twoScenes = { different: c1.palette.skyTop !== c2.palette.skyTop, a: c1.palette.skyTop, b: c2.palette.skyTop, styles: document.querySelectorAll('.fo-scene > style').length };
      c1.destroy(); c2.destroy(); a.remove(); b.remove();
    } catch (e) { out.twoScenes = { error: String(e && e.stack || e) }; }
    out.icons = Forest.animals.map((n) => [n, Forest.animal(n, 24).length, Forest.animalSvg(n, 24).length]);
    out.unknownIcon = Forest.animal('dragon', 24);
    return out;
  }, { owner });
  // the animals as list icons: currentColor on light and on dark, then in their day colours
  await page.evaluate(() => {
    if (window.__c) { window.__c.destroy(); window.__c = null; }
    const h = document.getElementById('host'); h.style.width = '620px'; h.style.height = '210px';
    const row = (bg, fg, fn) => '<div style="display:flex;gap:14px;align-items:center;height:70px;padding:0 14px;background:' + bg + ';color:' + fg + '">' + Forest.animals.map(fn).join('') + '</div>';
    h.innerHTML = row('#f3f1e7', '#234a35', (n) => Forest.animal(n, 44)) + row('#0f2620', '#cfe6d6', (n) => Forest.animal(n, 44)) + row('#dfe9cf', '#000', (n) => Forest.animalSvg(n, 44));
  });
  await shot(path.join(OUT, 'export', 'animal-icons.png'), 620, 210);
  await page.evaluate(() => { const h = document.getElementById('host'); h.innerHTML = ''; });
  checks.consoleErrors = errors.slice();
  report.checks = checks;
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify({ shots: report.shots.length, sheets: report.sheets, checks: report.checks, errors }, null, 1));
await browser.close();
