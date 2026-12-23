// Renders the app icon to PNG data URIs (180 apple-touch, 192/512 manifest, 64 favicon) → parts/01-icons.html, parts/icons.json
// and the three manifest icons inside parts/32-pwa.js
import { chromium } from 'playwright';
import fs from 'fs';
const browser = await chromium.launch();
const page = await browser.newPage();
let out = await page.evaluate(async () => {
  function draw(size, opts = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); const s = size / 512;
    if (opts.round) { x.beginPath(); x.roundRect(0, 0, size, size, 112 * s); x.save(); x.clip(); }
    x.scale(s, s);
    // forest at first light: full-bleed (iOS and Android apply their own mask)
    x.fillStyle = '#17603f'; x.fillRect(0, 0, 512, 512);   // flat colours only: a gradient makes the PNGs five times heavier
    const k = opts.maskable ? 0.76 : 1; // keep the mark inside the maskable safe zone
    x.translate(256, 256); x.scale(k, k); x.translate(-256, -256);
    const disc = (X, Y, R, fill) => { x.beginPath(); x.arc(X, Y, R, 0, Math.PI * 2); x.fillStyle = fill; x.fill(); };
    disc(366, 168, 64, '#f3cf74');                                   // the sun, low behind the tree
    x.beginPath(); x.ellipse(256, 500, 400, 118, 0, 0, Math.PI * 2); x.fillStyle = '#08301f'; x.fill();   // the hill
    // the oak: trunk with two branches, then the canopy as overlapping lobes in two tones
    x.fillStyle = '#eef4e2';
    x.beginPath(); x.moveTo(232, 402); x.quadraticCurveTo(246, 340, 242, 268); x.lineTo(270, 268); x.quadraticCurveTo(266, 340, 280, 402); x.closePath(); x.fill();
    x.lineCap = 'round'; x.strokeStyle = '#eef4e2'; x.lineWidth = 17;
    x.beginPath(); x.moveTo(252, 316); x.quadraticCurveTo(222, 296, 204, 262); x.stroke();
    x.beginPath(); x.moveTo(260, 300); x.quadraticCurveTo(292, 284, 308, 254); x.stroke();
    disc(178, 226, 66, '#cfe7c0'); disc(334, 230, 62, '#cfe7c0'); disc(256, 248, 60, '#cfe7c0');
    disc(214, 166, 66, '#eef4e2'); disc(296, 160, 64, '#eef4e2'); disc(256, 202, 70, '#eef4e2'); disc(170, 212, 40, '#eef4e2');
    if (opts.round) x.restore();
    return c.toDataURL('image/png');
  }
  return { a180: draw(180), m192: draw(192), m512: draw(512), mk512: draw(512, { maskable: true }), fav: draw(64, { round: true }) };
});
await browser.close();
// flat artwork → a small palette is enough (tools/shrink-icons.py, needs Pillow); skipped quietly when Python or Pillow is missing
try {
  const { execFileSync } = await import('node:child_process');
  const small = JSON.parse(execFileSync('python3', [new URL('./shrink-icons.py', import.meta.url).pathname], { input: JSON.stringify(out), maxBuffer: 1 << 26 }).toString());
  for (const k of Object.keys(out)) if (typeof small[k] === 'string' && small[k].startsWith('data:image/png;base64,')) out[k] = small[k];
} catch (e) { console.log('icons not shrunk:', String(e.message || e).split('\n')[0]); }
fs.writeFileSync(new URL('../parts/icons.json', import.meta.url), JSON.stringify(out));
const head = `<link rel="icon" type="image/png" href="${out.fav}">\n<link rel="apple-touch-icon" href="${out.a180}">\n`;
fs.writeFileSync(new URL('../parts/01-icons.html', import.meta.url), head);
// keep the manifest icons embedded in parts/32-pwa.js in step
const pwa = new URL('../parts/32-pwa.js', import.meta.url);
let src = fs.readFileSync(pwa, 'utf8');
for (const [name, key] of [['ICON192', 'm192'], ['ICON512', 'm512'], ['MASK512', 'mk512']]) {
  const re = new RegExp("const " + name + " = 'data:image/png;base64,[A-Za-z0-9+/=]+';");
  if (!re.test(src)) throw new Error('32-pwa.js: ' + name + ' not found');
  src = src.replace(re, "const " + name + " = '" + out[key] + "';");
}
fs.writeFileSync(pwa, src);
console.log('sizes', Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v.length / 1024) + 'KB'])));
