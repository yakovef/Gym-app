// Shared Playwright harness for testing dist/index.html on a phone-sized viewport.
// Usage (from build/):  node tools/yourtest.mjs
//   import { open } from './harness.mjs';
//   const t = await open({ seed: 'demo' | 'legacy' | 'fresh' | object, file: 'dist/mymodule.html', theme: 'dark'|'light', width: 390, height: 844,
//                          tz: 'Asia/Jerusalem', now: '2026-12-23T10:00:00Z' });
//   (file defaults to $GL_FILE or dist/index.html)
//   await t.page.click('...'); await t.shot('name'); console.log(t.errors); await t.close();
import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
export const URL = 'file://' + path.join(ROOT, 'dist', 'index.html');
const fileUrl = (f) => 'file://' + path.join(ROOT, f || 'dist/index.html');
export async function open(opts = {}) {
  const browser = await chromium.launch({ executablePath: fs.existsSync('/opt/pw-browsers/chromium') ? undefined : undefined });
  const ctx = await browser.newContext({
    viewport: { width: opts.width || 390, height: opts.height || 844 },
    deviceScaleFactor: opts.dpr || 2, isMobile: true, hasTouch: true,
    colorScheme: opts.theme === 'light' ? 'light' : 'dark',
    ...(opts.tz ? { timezoneId: opts.tz } : {}),          // e.g. 'Asia/Jerusalem' (the look follows the sun of the time zone)
    userAgent: opts.ua || 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  // seed localStorage before the app boots
  if (opts.seed !== undefined) {
    let seedObj = opts.seed;
    if (typeof seedObj === 'string') seedObj = JSON.parse(fs.readFileSync(path.join(HERE, 'seeds', seedObj + '.json'), 'utf8'));
    await page.addInitScript((s) => {
      if (sessionStorage.getItem('__seeded') || localStorage.getItem('__seeded')) return;
      localStorage.clear();
      if (s) for (const k of Object.keys(s)) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k]));
      localStorage.setItem('__seeded', '1');
      sessionStorage.setItem('__seeded', '1');
    }, seedObj);
  }
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));   // freeze the clock at an instant (ISO string or ms)
  await page.goto(fileUrl(opts.file || process.env.GL_FILE));
  await page.waitForTimeout(opts.wait || 400);
  const shotsDir = path.join(ROOT, 'shots');
  fs.mkdirSync(shotsDir, { recursive: true });
  return {
    browser, ctx, page, errors,
    async shot(name, full) { const p = path.join(shotsDir, name + '.png'); await page.screenshot({ path: p, fullPage: !!full }); return p; },
    async eval(fn, arg) { return page.evaluate(fn, arg); },
    async close() { await browser.close(); },
  };
}
