// qa-phone: shared helpers for the phone review. In-page audit (layout, contrast, touch, reachability) and a tour of every screen.
import { open } from './harness.mjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SHOTS = path.join(HERE, '..', 'shots', 'qa-phone');
export { open };

/* ---- in-page audit -------------------------------------------------------------------------------------------------- */
export function pageAudit(opt) {
  opt = opt || {};
  window.__qaEls = [];
  const out = { over: 0, wide: [], clip: [], contrast: [], complex: [], touch: [], covered: [], close: [], small: [] };
  const vw = innerWidth, vh = innerHeight;
  const root = opt.root ? document.querySelector(opt.root) : document.body;
  if (!root) return out;
  const sel = (el) => {
    const parts = [];
    for (let e = el, i = 0; e && e !== document.body && i < 4; e = e.parentElement, i++) {
      const c = (e.className && e.className.baseVal === undefined ? String(e.className) : (e.className && e.className.baseVal) || '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.');
      parts.unshift(e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (c ? '.' + c : ''));
    }
    return parts.join(' > ');
  };
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) { const m2 = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(c); if (m2) return [m2[1] * 255, m2[2] * 255, m2[3] * 255, m2[4] == null ? 1 : +m2[4]]; return null; } const p = m[1].split(/[ ,/]+/).map(Number); return [p[0], p[1], p[2], p[3] == null || isNaN(p[3]) ? 1 : p[3]]; };
  const over = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const hex = (c) => '#' + [0, 1, 2].map(i => Math.round(c[i]).toString(16).padStart(2, '0')).join('');
  const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; } return true; };
  /* effective background behind an element: composite ancestors' background colours; anything with an image, a filter behind it,
     or a positioned sibling under it is "complex" and is measured from pixels by the caller */
  const bgOf = (el) => {
    const layers = []; let complex = false;
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') complex = true;
      if ((cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none')) complex = true;
      const c = parse(cs.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.999 && !complex) break; if (c[3] >= 0.999) break; }
      if (cs.position === 'absolute' || cs.position === 'fixed' || cs.position === 'sticky') { if (!(c && c[3] >= 0.999)) complex = true; }
      if (e.matches && e.matches('.fo-scene, .hm-scene, .su-scene, svg')) complex = true;
    }
    let bg = [255, 255, 255, 1];
    const base = parse(getComputedStyle(document.documentElement).backgroundColor); if (base && base[3] > 0) bg = base;
    for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
    return { bg, complex };
  };
  const opacityOf = (el) => { let o = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) o *= +getComputedStyle(e).opacity; return o; };
  const inScrollX = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const clippedBy = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if ((cs.overflowX !== 'visible' || (cs.contain || '').includes('paint')) && p.getBoundingClientRect().right <= vw + 1 && p.getBoundingClientRect().left >= -1) return true; } return false; };

  const ellAnc = (el) => { for (let p = el, i = 0; p && p !== document.body && i < 4; p = p.parentElement, i++) { const cs = getComputedStyle(p); if (cs.textOverflow === 'ellipsis' && cs.overflowX !== 'visible') return true; if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none') return true; } return false; };
  out.over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  const all = [...root.querySelectorAll('*')].filter(el => !el.closest('.toast-wrap') && !el.closest('.su-shot'));
  /* 1. things past the edges */
  for (const el of all) {
    if (el.closest('svg') && el.tagName !== 'svg') continue;
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue;
    if ((r.right > vw + 1 || r.left < -1) && !inScrollX(el) && !clippedBy(el) && visible(el)) { if (out.wide.length < 6) out.wide.push(sel(el) + ' L' + Math.round(r.left) + ' R' + Math.round(r.right)); }
  }
  /* 2. clipped text: an element with its own text whose content is wider/taller than its box and is cut */
  const seenC = new Set();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textEls = new Map();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue; const p = n.parentElement; if (!p || p.closest('script,style,.sr-only,.toast-wrap,.su-shot') ) continue;
    if (!textEls.has(p)) textEls.set(p, []); textEls.get(p).push(n);
  }
  for (const [el, nodes] of textEls) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    /* cut horizontally */
    let box = el; let bcs = cs;
    if (cs.display === 'inline') { box = el.parentElement; bcs = getComputedStyle(box); }
    const cutX = box.scrollWidth > box.clientWidth + 1 && (bcs.overflowX === 'hidden' || bcs.overflowX === 'clip');
    const ell = bcs.textOverflow === 'ellipsis' || (bcs.webkitLineClamp && bcs.webkitLineClamp !== 'none');
    const cutY = box.scrollHeight > box.clientHeight + 3 && (bcs.overflowY === 'hidden' || bcs.overflowY === 'clip') && !(bcs.webkitLineClamp && bcs.webkitLineClamp !== 'none');
    const txt = nodes.map(n => n.nodeValue.trim()).join(' ').slice(0, 50);
    if (cutX && !ell) { const k = 'x' + sel(box); if (!seenC.has(k)) { seenC.add(k); out.clip.push({ how: 'cut-x no ellipsis', el: sel(box), text: txt, sw: box.scrollWidth, cw: box.clientWidth }); } }
    if (cutX && ell) { const k = 'e' + sel(box); if (!seenC.has(k)) { seenC.add(k); out.clip.push({ how: 'ellipsis', el: sel(box), text: txt, sw: box.scrollWidth, cw: box.clientWidth }); } }
    if (cutY) { const k = 'y' + sel(box); if (!seenC.has(k)) { seenC.add(k); out.clip.push({ how: 'cut-y', el: sel(box), text: txt, sh: box.scrollHeight, ch: box.clientHeight }); } }
    /* text rect leaves the nearest clipping ancestor or the screen */
    for (const n of nodes) { const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width < 1) continue; if ((q.right > vw + 1 || q.left < -1) && !inScrollX(el) && !ellAnc(el)) { const k = 'v' + sel(el); if (!seenC.has(k)) { seenC.add(k); out.clip.push({ how: clippedBy(el) ? 'text past screen edge (clipped)' : 'text past screen edge', el: sel(el), text: txt, L: Math.round(q.left), R: Math.round(q.right) }); } } } }
    /* 3. contrast */
    if (opt.contrast !== false) {
      const fg0 = parse(cs.color); if (!fg0) continue;
      const tf = cs.webkitTextFillColor && parse(cs.webkitTextFillColor); const fgc = tf && tf[3] > 0 ? tf : fg0;
      if (fgc[3] === 0) continue;
      const fs = parseFloat(cs.fontSize), fw = parseInt(cs.fontWeight, 10) || 400;
      const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
      const { bg, complex } = bgOf(el);
      const op = opacityOf(el);
      const dis = !!el.closest(':disabled,[aria-disabled="true"],.disabled');
      const fg = over([fgc[0], fgc[1], fgc[2], fgc[3] * op], bg);
      const rt = ratio(fg, bg);
      const need = large ? 3 : 4.5;
      const rec = { el: sel(el), text: txt, fg: hex(fg), bg: hex(bg), ratio: +rt.toFixed(2), need, fs, fw, op: +op.toFixed(2), dis, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] };
      if (complex || el.closest('svg')) { if (el.closest('svg')) { const fl = parse(cs.fill); if (fl && fl[3] > 0) { fgc[0] = fl[0]; fgc[1] = fl[1]; fgc[2] = fl[2]; fgc[3] = fl[3] * (+cs.fillOpacity || 1); } } rec.rawFg = [fgc[0], fgc[1], fgc[2], +(fgc[3] * op).toFixed(3)]; rec.idx = window.__qaEls.push(el) - 1; const hx = r.left + r.width / 2, hy = r.top + r.height / 2; const hh = (hx >= 0 && hy >= 0 && hx < vw && hy < vh) ? document.elementFromPoint(hx, hy) : null; const pe = (() => { for (let e = el; e; e = e.parentElement) if (getComputedStyle(e).pointerEvents === 'none') return true; return false; })(); if (hh && (el.contains(hh) || hh.contains(el) || pe)) out.complex.push(rec); }
      else if (rt < need) out.contrast.push(rec);
    }
  }
  /* placeholders */
  if (opt.contrast !== false) for (const el of root.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (!visible(el) || el.value) continue; const pc = parse(getComputedStyle(el, '::placeholder').color); if (!pc) continue;
    const { bg } = bgOf(el); const op = opacityOf(el) * (+getComputedStyle(el, '::placeholder').opacity || 1); const fg = over([pc[0], pc[1], pc[2], pc[3] * op], bg); const rt = ratio(fg, bg);
    if (rt < 4.5) out.contrast.push({ el: sel(el) + '::placeholder', text: el.placeholder.slice(0, 40), fg: hex(fg), bg: hex(bg), ratio: +rt.toFixed(2), need: 4.5, fs: parseFloat(getComputedStyle(el).fontSize) });
  }
  /* 4. touch: measured hit area (probe with elementFromPoint, so pseudo-element padding counts) */
  const inter = [...root.querySelectorAll('button, a[href], [data-act], input, select, textarea, [role="button"], [data-ci], [data-dv], label')].filter(el => visible(el) && !el.closest('.toast-wrap'));
  const hits = (el, x, y) => { if (x < 0 || y < 0 || x >= vw || y >= vh) return false; const h = document.elementFromPoint(x, y); return !!h && (h === el || el.contains(h) || (h.closest && h.closest('label') && h.closest('label').contains(el))); };
  const rects = [];
  for (const el of inter) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) continue;   // off screen now: the caller scrolls
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cy < 0 || cy >= vh || cx < 0 || cx >= vw) continue;
    if (!hits(el, cx, cy)) {
      const h = document.elementFromPoint(cx, cy);
      const fixedAnc = (x) => { for (let e = x; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return e; } return null; };
      const fa = h && fixedAnc(h);
      if (opt.end && h && fa && !fa.contains(el) && !el.contains(fa) && !h.closest('.toast-wrap') && cy > vh * 0.45 && !(h.closest('[data-act],button,a,input,label') && el.contains(h.closest('[data-act],button,a,input,label')))) out.covered.push({ el: sel(el), text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30), by: sel(h), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] });
      continue;
    }
    let l = cx, rr = cx, tp = cy, bt = cy;
    while (cx - l < 40 && hits(el, l - 2, cy)) l -= 2; while (rr - cx < 40 && hits(el, rr + 2, cy)) rr += 2;
    while (cy - tp < 40 && hits(el, cx, tp - 2)) tp -= 2; while (bt - cy < 40 && hits(el, cx, bt + 2)) bt += 2;
    const w = Math.round(rr - l + 2), h = Math.round(bt - tp + 2);
    rects.push({ el, r, w, h });
    if ((w < 44 || h < 44) && !el.matches('label') ) out.touch.push({ el: sel(el), act: el.dataset.act || '', text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 30), w, h, box: [Math.round(r.width), Math.round(r.height)] });
  }
  /* 5. inputs under 16 px */
  for (const el of root.querySelectorAll('input, select, textarea')) { const ty = (el.getAttribute('type') || '').toLowerCase(); if (['checkbox', 'radio', 'range', 'file', 'hidden', 'color', 'button', 'submit'].includes(ty)) continue; if (!visible(el)) continue; const px = parseFloat(getComputedStyle(el).fontSize); if (px < 16) out.small.push(sel(el) + ' ' + px + 'px' + (el.readOnly ? ' readonly' : '') + (el.getAttribute('inputmode') === 'none' ? ' inputmode=none' : '')); }
  return out;
}

export async function audit(t, opt) { return t.page.evaluate(pageAudit, opt || {}); }

/* measured background behind a text element: hide the text, screenshot its box, return darkest / lightest / mean pixel */
export async function pixelBg(t, rect) {
  const [x, y, w, h] = rect; const vp = t.page.viewportSize();
  const clip = { x: Math.max(0, x), y: Math.max(0, y), width: Math.max(2, Math.min(w, vp.width - Math.max(0, x))), height: Math.max(2, Math.min(h, vp.height - Math.max(0, y))) };
  if (clip.y >= vp.height || clip.x >= vp.width) return null;
  const buf = await t.page.screenshot({ clip, scale: 'css' });
  return t.page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let mn = null, mx = null, s = [0, 0, 0], n = 0;
    const L = (r, gg, b) => 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    for (let i = 0; i < d.length; i += 4) { const l = L(d[i], d[i + 1], d[i + 2]); if (!mn || l < mn.l) mn = { l, c: [d[i], d[i + 1], d[i + 2]] }; if (!mx || l > mx.l) mx = { l, c: [d[i], d[i + 1], d[i + 2]] }; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
    return { dark: mn.c, light: mx.c, mean: s.map(v => v / n) };
  }, buf.toString('base64'));
}
export const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
export const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
export const hex = (c) => '#' + [0, 1, 2].map(i => Math.round(c[i]).toString(16).padStart(2, '0')).join('');
export const mix = (fg, bg) => { const a = fg[3] == null ? 1 : fg[3]; return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)); };

/* complex backgrounds: measure from pixels with the text hidden. For every pixel of the text box the contrast with the text colour
   is computed; p20 = one fifth of the box is worse than this. */
export async function measureComplex(t, recs, limit = 40) {
  const fails = []; const seen = new Set();
  if (!recs.length) return fails;
  await t.page.evaluate(() => { if (document.getElementById('qa-nt')) return; const st = document.createElement('style'); st.id = 'qa-nt'; st.textContent = '.qa-notext, .qa-notext *{color:transparent !important;-webkit-text-fill-color:transparent !important;text-shadow:none !important;fill:transparent !important;stroke:transparent !important;} .qa-notext::placeholder{color:transparent !important;}'; document.head.appendChild(st); });
  const vp = t.page.viewportSize();
  for (const r of recs) {
    const key = r.el + '|' + r.rawFg.join(','); if (seen.has(key)) continue; seen.add(key); if (seen.size > limit) break;
    let [x, y, w, h] = r.rect; if (y < 0 || y + h > vp.height || x < 0 || x + w > vp.width || w < 2 || h < 2) continue;
    const withText = await t.page.screenshot({ clip: { x, y, width: w, height: h }, scale: 'css' });
    const ok = await t.page.evaluate((i) => { const el = window.__qaEls && window.__qaEls[i]; if (!el || !el.isConnected) return false; el.classList.add('qa-notext'); return true; }, r.idx);
    if (!ok) continue;
    const buf = await t.page.screenshot({ clip: { x, y, width: w, height: h }, scale: 'css' });
    if (buf.equals(withText)) { await t.page.evaluate((i) => { const el = window.__qaEls[i]; if (el) el.classList.remove('qa-notext'); }, r.idx); continue; }   /* the text is not what is on screen there (covered) */
    await t.page.evaluate((i) => { const el = window.__qaEls[i]; if (el) el.classList.remove('qa-notext'); }, r.idx);
    const st = await t.page.evaluate(async ({ b64, fg }) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; const L = (c) => 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
      const a = fg[3]; const arr = []; let s = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) { const bg = [d[i], d[i + 1], d[i + 2]]; const m = [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a)]; const l1 = L(m), l2 = L(bg); arr.push({ rt: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), bg, m }); s[0] += bg[0]; s[1] += bg[1]; s[2] += bg[2]; }
      arr.sort((p, q) => p.rt - q.rt); const n = arr.length; const at = (q) => arr[Math.min(n - 1, Math.floor(n * q))];
      const mean = s.map(v => v / n); const mm = [fg[0] * a + mean[0] * (1 - a), fg[1] * a + mean[1] * (1 - a), fg[2] * a + mean[2] * (1 - a)]; const l1 = L(mm), l2 = L(mean);
      return { worst: at(0), p20: at(0.2), p50: at(0.5), mean, meanRt: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05), meanFg: mm };
    }, { b64: buf.toString('base64'), fg: r.rawFg });
    if (st.p20.rt < r.need) fails.push({ el: r.el, text: r.text, fs: r.fs, fw: r.fw, need: r.need, fg: hex(st.p20.m), bgP20: hex(st.p20.bg), p20: +st.p20.rt.toFixed(2), p50: +st.p50.rt.toFixed(2), worst: +st.worst.rt.toFixed(2), bgMean: hex(st.mean), mean: +st.meanRt.toFixed(2) });
  }
  return fails;
}

export const LOOKS = ['day', 'golden', 'twilight', 'night'];
export const SIZES = [[360, 740], [390, 844], [430, 932]];
export async function look(t, name, accent) {
  await t.eval(({ name, accent }) => { S.settings.theme = name; if (accent) S.settings.accent = accent; Theme.apply({ force: true }); try { Router.refresh(); } catch (e) {} }, { name, accent });
  await t.page.waitForTimeout(350);
}
export async function closeOverlays(t) {
  await t.eval(() => { const o = Router.overlays ? Router.overlays() : []; for (let i = 0; i < o.length; i++) history.back(); });
  await t.page.waitForTimeout(500);
}
export const params = (t) => t.eval(() => {
  const s = Calc.sessionsDesc()[0], tpl = S.templates[0];
  return { session: s && { id: s.id }, summary: s && { id: s.id, ach: [] }, exercise: { id: (s && s.ex[0] && s.ex[0].exId) || 'bench_bb' }, routine: tpl && { id: tpl.id }, 'routine-edit': tpl && { id: tpl.id }, program: { id: PROGRAMS[1].id } };
});
export async function go(t, name, p) {
  await t.eval(({ name, p }) => { Router.tab('home'); if (name !== 'home') { if (['train', 'progress', 'history'].includes(name)) Router.tab(name); else Router.go(name, p || {}); } }, { name, p });
  await t.page.waitForTimeout(600);
}
/* scroll the page in steps and call fn at each stop; returns at the bottom */
export async function scrollSteps(t, fn) {
  const total = await t.eval(() => document.documentElement.scrollHeight - innerHeight);
  const vh = t.page.viewportSize().height; const step = Math.round(vh * 0.7);
  let i = 0;
  for (let y = 0; ; y += step) { const yy = Math.min(y, Math.max(0, total)); await t.eval((yy) => window.scrollTo(0, yy), yy); await t.page.waitForTimeout(180); await fn(i++, yy, yy >= total); if (yy >= total) break; }
}
export function note(line) { fs.appendFileSync(path.join(HERE, '..', 'testlogs', 'qa-phone.md'), line + '\n'); }
