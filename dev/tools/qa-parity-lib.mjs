// Helpers for the parity audit: open either app with the same data, snapshot what is visible and tappable.
import { open } from './harness.mjs';
import fs from 'fs';
export const NOW = '2026-12-23T12:00:00+02:00';
export async function app(which, extra = {}) {
  const file = which === 'old' ? '../index.html' : (which === 'live' ? 'dist/index.html' : 'dist/next.html');
  const t = await open({ seed: 'demo', file, tz: 'Asia/Jerusalem', now: NOW, width: 390, height: 844, wait: 1500, ...extra });
  t.which = which;
  t.taps = 0;
  t.snap = async (label) => {
    const d = await t.page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const pick = (sel) => [...document.querySelectorAll(sel)].filter(vis);
      const acts = pick('[data-act]').map(el => el.getAttribute('data-act') + ' | ' + (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70));
      const chg = pick('[data-change],[data-input]').map(el => (el.getAttribute('data-change') || el.getAttribute('data-input')) + ' | ' + (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.value || '').slice(0, 50));
      let route = ''; try { route = Router.cur().name; } catch (e) {}
      // the top layer: the last open sheet / dialog / menu if any
      const layers = [...document.querySelectorAll('.sheet, .dialog, .menu, .modal, .popover, .action-sheet')].filter(vis);
      const top = layers[layers.length - 1];
      const topText = top ? top.innerText.replace(/\n{2,}/g, '\n') : '';
      const topActs = top ? [...top.querySelectorAll('[data-act]')].filter(vis).map(el => el.getAttribute('data-act') + ' | ' + (el.getAttribute('aria-label') || el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70)) : [];
      return { route, text: document.body.innerText.replace(/\n{2,}/g, '\n'), acts, chg, topText, topActs, layer: top ? top.className : '' };
    });
    if (label) { fs.mkdirSync('shots/qa-parity', { recursive: true }); await t.page.screenshot({ path: `shots/qa-parity/${which}-${label}.png` }); }
    return d;
  };
  // tap the first visible element matching a selector (a real tap, counted)
  t.tap = async (sel, opts = {}) => {
    const loc = t.page.locator(sel).filter({ visible: true });
    const n = await loc.count();
    if (!n) throw new Error(`[${which}] nothing visible for ${sel}`);
    await loc.nth(opts.nth || 0).click({ timeout: 8000 });
    t.taps++;
    await t.page.waitForTimeout(opts.wait || 700);
  };
  t.has = async (sel) => (await t.page.locator(sel).filter({ visible: true }).count()) > 0;
  t.go = async (name, params) => { await t.page.evaluate(([n, p]) => Router.go(n, p || {}), [name, params]); await t.page.waitForTimeout(900); };
  return t;
}
export const showTop = (label, d) => { console.log('\n##### ' + label + '  [route ' + d.route + '] layer=' + d.layer); const N = +(process.env.N || 900); console.log((d.layer ? d.topText : d.text).replace(/\n/g, ' | ').slice(0, N)); console.log('-- acts: ' + [...new Set((d.layer ? d.topActs : d.acts))].join(' ;; ').slice(0, N)); };
export const show = (label, d) => { console.log('\n##### ' + label + '  [route ' + d.route + ']'); console.log(d.text); console.log('-- acts'); console.log(d.acts.join('\n')); if (d.chg.length) { console.log('-- inputs'); console.log(d.chg.join('\n')); } };
