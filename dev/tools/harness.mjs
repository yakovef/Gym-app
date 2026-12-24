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
import http from 'http';
export const URL = 'file://' + path.join(ROOT, 'dist', 'index.html');
// The app is served from http://127.0.0.1 (one tiny server per test process), like the phone gets it from a web address.
// Not file://: there, with a Playwright init script, about 1 reload in 12 comes up with EMPTY localStorage in this Chromium
// (measured without the app; 0 in 60 over http). That looked like lost data and made "after a reload" checks flaky.
// GL_FILE_URL=1 or open({ proto: 'file' }) brings file:// back, for the "Opened as a file" case.
const REPO = path.resolve(ROOT, '..');
let server = null, port = 0;
const serve = () => new Promise((resolve) => {
  if (server) return resolve(port);
  server = http.createServer((q, r) => {
    const rel = decodeURIComponent((q.url || '/').split('?')[0]).replace(/^\/+/, '');
    const abs = path.resolve(REPO, rel);
    if (abs !== REPO && !abs.startsWith(REPO + path.sep)) { r.writeHead(403); return r.end(); }
    fs.readFile(abs, (e, buf) => {
      if (e) { r.writeHead(404); return r.end(); }
      const ext = path.extname(abs).toLowerCase();
      r.writeHead(200, { 'content-type': ext === '.html' ? 'text/html; charset=utf-8' : ext === '.json' ? 'application/json' : ext === '.png' ? 'image/png' : 'application/octet-stream', 'cache-control': 'no-store' });
      r.end(buf);
    });
  });
  server.listen(0, '127.0.0.1', () => { port = server.address().port; server.unref(); resolve(port); });
});
export const fileUrl = (f) => 'file://' + path.join(ROOT, f || 'dist/index.html');
/* the address a test page should open: http://127.0.0.1:<port>/<path from the repository root> */
export async function urlFor(f, proto) {
  // QA_PREVIEW / QA_LIVE point every script that names the two standard builds at another build (a work in progress),
  // without editing the scripts: QA_PREVIEW=dist/wip.html node tools/<any>.mjs
  if (process.env.QA_PREVIEW && f === 'dist/next.html') f = process.env.QA_PREVIEW;
  if (process.env.QA_LIVE && f === 'dist/index.html') f = process.env.QA_LIVE;
  if (proto === 'file' || process.env.GL_FILE_URL) return fileUrl(f);
  const p = await serve();
  const rel = path.relative(REPO, path.join(ROOT, f || 'dist/index.html')).split(path.sep).map(encodeURIComponent).join('/');
  return `http://127.0.0.1:${p}/${rel}`;
}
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
      // "already seeded" also lives in window.name: it survives a reload even when the storage view comes up empty
      // for a moment (seen under heavy load). Never wipe a seeded tab again; say so instead, so a flaky run explains itself.
      const before = /\bgl-seeded\b/.test(window.name || '');
      if (before || sessionStorage.getItem('__seeded') || localStorage.getItem('__seeded')) {
        if (before && !localStorage.getItem('__seeded')) console.error('HARNESS: this tab was seeded before, but its storage came up empty on this load');
        return;
      }
      window.name = (window.name ? window.name + ' ' : '') + 'gl-seeded';
      localStorage.clear();
      if (s) for (const k of Object.keys(s)) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k]));
      localStorage.setItem('__seeded', '1');
      sessionStorage.setItem('__seeded', '1');
    }, seedObj);
  }
  if (opts.now) await page.clock.setFixedTime(new Date(opts.now));   // freeze the clock at an instant (ISO string or ms)
  // iPhone check (only when GL_SMALL_LOG is set): Safari zooms the page when an input with text under 16 px gets focus.
  // Every such visible input, on any screen or sheet a test opens, is appended once to that log.
  if (process.env.GL_SMALL_LOG) {
    const tag = path.basename(process.argv[1] || '');
    await page.exposeFunction('__glSmall', (line) => { try { fs.appendFileSync(process.env.GL_SMALL_LOG, line + '  [' + tag + ']\n'); } catch (e) {} });
    await page.addInitScript(() => {
      const seen = new Set();
      const scan = () => { try {
        document.querySelectorAll('input, select, textarea').forEach((el) => {
          const ty = (el.getAttribute('type') || '').toLowerCase();
          if (['checkbox', 'radio', 'range', 'file', 'hidden', 'color', 'button', 'submit'].includes(ty)) return;
          const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
          const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') return;
          const px = parseFloat(cs.fontSize); if (!(px < 16)) return;
          const key = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).trim().split(/\s+/).join('.') : '') + ' ' + px + 'px';
          if (seen.has(key)) return; seen.add(key);
          let route = ''; try { route = Router.cur().name; } catch (e) {}
          if (window.__glSmall) window.__glSmall(key + '  route=' + route);
        }); } catch (e) {} };
      let timer = 0; const kick = () => { if (!timer) timer = setTimeout(() => { timer = 0; scan(); }, 150); };
      const start = () => { new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] }); kick(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    });
  }
  await page.goto(await urlFor(opts.file || process.env.GL_FILE, opts.proto));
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
