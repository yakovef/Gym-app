// Renders the app icon to PNG data URIs (180 apple-touch, 192/512 manifest, 32 favicon) → parts/01-icons.html + parts/icons.json
import { chromium } from 'playwright';
import fs from 'fs';
const browser = await chromium.launch();
const page = await browser.newPage();
const out = await page.evaluate(async () => {
  function draw(size, opts = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); const s = size / 512;
    // full-bleed background (iOS applies its own mask)
    const bg = '#121519';
    if (opts.round) { x.beginPath(); x.roundRect(0, 0, size, size, 112 * s); x.fillStyle = bg; x.fill(); x.save(); x.clip(); } else { x.fillStyle = bg; x.fillRect(0, 0, size, size); }
    const k = opts.maskable ? 0.78 : 1; // keep inside the maskable safe zone
    x.translate(size / 2, size / 2); x.scale(k * s, k * s); x.translate(-256, -256);
    x.fillStyle = '#ff5a36';
    const rr = (X, Y, W, H, R) => { x.beginPath(); x.roundRect(X, Y, W, H, R); x.fill(); };
    rr(150, 238, 212, 36, 18);      // bar
    rr(150, 150, 46, 212, 23);      // inner plates
    rr(316, 150, 46, 212, 23);
    rr(98, 192, 40, 128, 20);       // outer plates
    rr(374, 192, 40, 128, 20);
    if (opts.round) x.restore();
    return c.toDataURL('image/png');
  }
  return { a180: draw(180), m192: draw(192), m512: draw(512), mk512: draw(512, { maskable: true }), fav: draw(64, { round: true }) };
});
await browser.close();
fs.writeFileSync(new URL('../parts/icons.json', import.meta.url), JSON.stringify(out));
const head = `<link rel="icon" type="image/png" href="${out.fav}">\n<link rel="apple-touch-icon" href="${out.a180}">\n`;
fs.writeFileSync(new URL('../parts/01-icons.html', import.meta.url), head);
console.log('sizes', Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v.length / 1024) + 'KB'])));
