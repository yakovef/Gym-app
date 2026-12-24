// qa-phone 11: is the content behind the glass header blurred? Scroll Me until the "Goals" heading sits under the header and
// measure how sharp the pixels inside the header are (sum of horizontal contrast). Then repeat with possible causes removed.
import { open, look } from './qa-phone-lib.mjs';
const LOOK = process.argv[2] || 'night';
const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: LOOK === 'night' ? 'dark' : 'light' });
await t.page.waitForTimeout(700); await look(t, LOOK);
await t.eval(() => { Router.tab('home'); Router.go('profile'); }); await t.page.waitForTimeout(1200);
const place = () => t.eval(() => { const h = [...document.querySelectorAll('#view h2, #view .section-hd h2, #view .pf-sec-h, #view h3')].find(x => /Goals/.test(x.textContent)); if (!h) return null; const hdr = document.querySelector('#view .hdr'); window.scrollTo(0, 0); const y = h.getBoundingClientRect().top; window.scrollTo(0, y - 22); const r = h.getBoundingClientRect(), hr = hdr.getBoundingClientRect(); const cs = getComputedStyle(hdr); const view = document.getElementById('view'); const vcs = getComputedStyle(view); return { heading: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], hdr: [Math.round(hr.top), Math.round(hr.bottom)], blur: cs.backdropFilter, bg: cs.backgroundColor, viewClass: view.className, viewAnim: vcs.animationName, viewOpacity: vcs.opacity, viewTransform: vcs.transform, anims: view.getAnimations().map(a => a.animationName + ':' + a.playState) }; });
const sharp = async (rect) => { const buf = await t.page.screenshot({ clip: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] }, scale: 'css' }); return t.eval(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0, mx = 0; for (let y = 0; y < c.height; y++) for (let x = 1; x < c.width; x++) { const i = (y * c.width + x) * 4; const dv = Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]) + Math.abs(d[i + 2] - d[i - 2]); s += dv; if (dv > mx) mx = dv; } return { edgeSum: s, maxStep: mx }; }, buf.toString('base64')); };
const p = await place(); console.log('placed', JSON.stringify(p));
if (!p) { console.log('heading not found'); await t.close(); process.exit(2); }
await t.page.waitForTimeout(400);
const a = await sharp(p.heading); await t.page.screenshot({ path: `shots/qa-phone/glass-${LOOK}-asis.png`, clip: { x: 0, y: 0, width: 390, height: 120 } });
await t.eval(() => { const v = document.getElementById('view'); v.classList.remove('screen-enter', 'screen-back', 'screen-fade'); v.style.animation = 'none'; }); await t.page.waitForTimeout(400);
const b = await sharp(p.heading); await t.page.screenshot({ path: `shots/qa-phone/glass-${LOOK}-noanim.png`, clip: { x: 0, y: 0, width: 390, height: 120 } });
await t.eval(() => { const h = [...document.querySelectorAll('#view h2, #view h3')].find(x => /Goals/.test(x.textContent)); h.style.visibility = 'hidden'; }); await t.page.waitForTimeout(300);
const c = await sharp(p.heading);
console.log('sharpness of the header area over the heading — as shipped:', JSON.stringify(a), ' without the page-enter animation on #view:', JSON.stringify(b), ' with the heading hidden (nothing behind):', JSON.stringify(c));
const bad = a.edgeSum > 1.3 * c.edgeSum && b.edgeSum <= 1.1 * c.edgeSum;
const badAlways = a.edgeSum > 1.3 * c.edgeSum && !bad;
console.log(bad ? 'FAIL: text behind the glass header is sharp (not blurred) while #view keeps its enter animation; removing the animation restores the blur' : badAlways ? 'FAIL?: text behind the header is sharp with and without the animation (blur not rendered here at all)' : 'PASS: the header blurs what is behind it');
await t.close(); process.exit(bad || badAlways ? 1 : 0);
