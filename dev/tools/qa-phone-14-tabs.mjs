// qa-phone 14: inactive tab labels and other --text-3 small text on their plain backgrounds, per look (no content behind the glass).
import { open, look } from './qa-phone-lib.mjs';
const t = await open({ seed: 'demo', file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: 'light' });
await t.page.waitForTimeout(700); let bad = 0;
for (const L of ['day', 'golden', 'twilight', 'night']) {
  await look(t, L); await t.eval(() => { Router.tab('train'); window.scrollTo(0, 0); }); await t.page.waitForTimeout(700);
  const r = await t.eval(() => {
    const px = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
    const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const hex = (c) => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    const page = px(getComputedStyle(document.body).backgroundColor);
    const bar = document.querySelector('.tabbar'); const lab = [...document.querySelectorAll('.tabbar .tab:not(.on):not(.fab) span')].find(s => s.textContent.trim());
    const barBg = over(px(getComputedStyle(bar).backgroundColor), page); const fg = over(px(getComputedStyle(lab).color), barBg);
    return { label: lab.textContent.trim(), size: getComputedStyle(lab).fontSize, fg: hex(fg), bg: hex(barBg), ratio: +cr(fg, barBg).toFixed(2) }; });
  console.log(L, JSON.stringify(r)); if (r.ratio < 4.5) bad++;
}
console.log(bad ? 'FAIL: inactive tab label under 4.5:1 in ' + bad + ' look(s) even with nothing behind the bar' : 'PASS'); await t.close(); process.exit(bad ? 1 : 0);
