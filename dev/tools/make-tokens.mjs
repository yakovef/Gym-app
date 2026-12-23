// Generates parts/09-tokens.css: the colour tokens of the four sun phases and the four seasons.
// Colours are specified in OKLCH (lightness, chroma, hue) so the phases stay harmonious, converted to
// sRGB hex here, and every text/background pair is checked for WCAG contrast before the file is written.
//   node tools/make-tokens.mjs          writes the part and prints the contrast table
//   node tools/make-tokens.mjs --check  only checks (exit 1 on a failing pair)
import fs from 'fs';

const lin2srgb = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const srgb2lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
function rgbOf(L, C, h) {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
}
/** OKLCH -> hex; chroma is reduced until the colour fits sRGB (keeps lightness and hue). */
function hex(L, C, h) {
  let c = C, rgb = rgbOf(L, c, h);
  for (let i = 0; i < 40 && rgb.some(v => v < -0.0005 || v > 1.0005); i++) { c *= 0.94; rgb = rgbOf(L, c, h); }
  return '#' + rgb.map(v => Math.round(Math.min(1, Math.max(0, lin2srgb(Math.min(1, Math.max(0, v))))) * 255).toString(16).padStart(2, '0')).join('');
}
const lum = x => { const [r, g, b] = [1, 3, 5].map(i => srgb2lin(parseInt(x.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rgba = (x, a) => `rgba(${[1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16)).join(',')},${a})`;

/* ---- the four phases: night -> twilight -> golden -> day (each is used twice a day) ---- */
const PHASES = {
  night: { dark: true, note: 'deep forest at night: blue-green darkness, moonlit text',
    bg: [.185, .020, 180], bgElev: [.212, .022, 178], surface: [.232, .024, 176], surface2: [.268, .026, 174], surface3: [.308, .028, 172], press: [.345, .030, 170], input: [.160, .018, 182],
    text: [.945, .016, 120], text2: [.775, .028, 160], text3: [.655, .028, 165],
    accent: [.80, .125, 155], accent2: [.86, .120, 150], accentInk: [.83, .115, 155], onAccent: [.21, .045, 165],
    sun: [.84, .115, 88], sunInk: [.85, .110, 88], onSun: [.24, .040, 80], sky1: [.30, .060, 250], sky2: [.24, .040, 200], leaf: [.72, .14, 150], bark: [.48, .04, 60],
    success: [.80, .14, 150], warn: [.83, .13, 80], danger: [.72, .15, 25], info: [.77, .08, 232] },
  twilight: { dark: true, note: 'first light and afterglow: dusky blue-slate with a warm glow',
    bg: [.205, .020, 240], bgElev: [.232, .022, 238], surface: [.252, .024, 236], surface2: [.290, .026, 234], surface3: [.330, .028, 232], press: [.366, .030, 230], input: [.178, .018, 242],
    text: [.945, .020, 85], text2: [.785, .026, 215], text3: [.670, .028, 225],
    accent: [.80, .115, 152], accent2: [.86, .110, 145], accentInk: [.83, .105, 152], onAccent: [.21, .045, 165],
    sun: [.80, .125, 55], sunInk: [.82, .115, 58], onSun: [.25, .050, 50], sky1: [.42, .100, 310], sky2: [.62, .120, 40], leaf: [.70, .12, 152], bark: [.48, .04, 50],
    success: [.80, .14, 150], warn: [.83, .13, 80], danger: [.72, .15, 25], info: [.77, .08, 232] },
  golden: { dark: false, note: 'the hour after sunrise and before sunset: warm paper, amber light',
    bg: [.955, .030, 82], bgElev: [.978, .020, 84], surface: [.990, .012, 86], surface2: [.935, .034, 80], surface3: [.900, .038, 78], press: [.875, .040, 76], input: [.968, .020, 84],
    text: [.255, .035, 160], text2: [.44, .032, 140], text3: [.53, .030, 115],
    accent: [.43, .085, 155], accent2: [.54, .100, 148], accentInk: [.41, .088, 155], onAccent: [.985, .014, 86],
    sun: [.76, .150, 62], sunInk: [.51, .120, 55], onSun: [.25, .050, 60], sky1: [.86, .090, 75], sky2: [.88, .070, 40], leaf: [.55, .13, 140], bark: [.42, .05, 55],
    success: [.50, .12, 150], warn: [.52, .11, 68], danger: [.52, .17, 27], info: [.50, .09, 238] },
  day: { dark: false, note: 'full daylight: cream paper with a breath of green, deep fir ink',
    bg: [.962, .016, 100], bgElev: [.985, .010, 100], surface: [.992, .006, 100], surface2: [.944, .018, 105], surface3: [.910, .022, 110], press: [.885, .024, 112], input: [.975, .010, 100],
    text: [.245, .035, 160], text2: [.43, .032, 155], text3: [.52, .028, 152],
    accent: [.42, .088, 158], accent2: [.53, .105, 150], accentInk: [.40, .090, 158], onAccent: [.985, .012, 100],
    sun: [.78, .145, 80], sunInk: [.50, .105, 68], onSun: [.25, .050, 75], sky1: [.90, .045, 200], sky2: [.95, .030, 120], leaf: [.56, .14, 145], bark: [.42, .05, 60],
    success: [.50, .12, 150], warn: [.52, .11, 68], danger: [.52, .17, 27], info: [.50, .09, 238] },
};
/* ---- seasons: accent of the interface (the forest scene shifts its foliage to match) ---- */
const SEASONS = {
  spring: { light: { accent: [.47, .125, 138], accent2: [.58, .150, 130], accentInk: [.44, .120, 138] }, dark: { accent: [.84, .150, 132], accent2: [.89, .150, 125], accentInk: [.86, .140, 132], onAccent: [.22, .050, 135] } },
  autumn: { light: { accent: [.50, .125, 50], accent2: [.62, .140, 62], accentInk: [.47, .120, 48] }, dark: { accent: [.79, .120, 62], accent2: [.85, .120, 75], accentInk: [.82, .110, 62], onAccent: [.23, .050, 50] } },
  winter: { light: { accent: [.45, .075, 222], accent2: [.56, .085, 215], accentInk: [.43, .078, 222] }, dark: { accent: [.81, .075, 215], accent2: [.87, .070, 205], accentInk: [.84, .070, 215], onAccent: [.22, .040, 225] } },
};
/* chart / category colours: stream, fern, rosehip, sun, heather, lake (same order of roles as before) */
const CAT = { light: [[.50, .10, 240], [.52, .12, 148], [.55, .14, 5], [.62, .13, 75], [.52, .12, 300], [.56, .09, 205]], dark: [[.76, .09, 238], [.79, .13, 150], [.77, .11, 5], [.83, .12, 82], [.76, .10, 300], [.80, .08, 205]] };

const css = [], table = [], fails = [];
css.push(`/* GENERATED by dev/tools/make-tokens.mjs. Edit the OKLCH tables there, not this file.
   The look follows the sun: four phases, each used twice a day
     night -> twilight (first light) -> golden (after sunrise) -> day -> golden (before sunset) -> twilight (afterglow) -> night
   data-phase on <html> selects the phase; data-theme stays "light" (day, golden) or "dark" (twilight, night). */`);
for (const [name, p] of Object.entries(PHASES)) {
  const t = {}; for (const [k, v] of Object.entries(p)) if (Array.isArray(v)) t[k] = hex(...v);
  /* text tones must stay readable on the darkest/lightest surface they sit on: nudge lightness until they pass */
  const fix = (key, spec, bgs, min) => { let [L, C, h] = spec, x = hex(L, C, h); for (let i = 0; i < 60 && bgs.some(b => contrast(x, t[b]) < min); i++) { L += p.dark ? 0.005 : -0.005; x = hex(L, C, h); } t[key] = x; };
  fix('text3', p.text3, ['bg', 'surface', 'surface2'], 4.6);
  fix('text2', p.text2, ['bg', 'surface', 'surface2', 'surface3'], 6.2);
  fix('accentInk', p.accentInk, ['bg', 'surface', 'surface2'], 5.2);
  fix('sunInk', p.sunInk, ['bg', 'surface', 'surface2'], 4.6);
  for (const k of ['danger', 'info', 'success', 'warn']) fix(k, p[k], ['bg', 'surface', 'surface2'], 4.6);
  const pairs = [['text', 'bg', 12], ['text2', 'surface2', 6.2], ['text3', 'surface2', 4.5], ['onAccent', 'accent', 5.5], ['accentInk', 'surface2', 5], ['sunInk', 'surface2', 4.5], ['onSun', 'sun', 6], ['danger', 'surface2', 4.5], ['info', 'surface2', 4.5], ['success', 'surface2', 4.5], ['warn', 'surface2', 4.5], ['accent', 'bg', 3]];
  for (const [a, b, min] of pairs) { const r = contrast(t[a], t[b]); table.push(`${name.padEnd(9)} ${(a + ' on ' + b).padEnd(24)} ${r.toFixed(2)}${r < min ? '   << below ' + min : ''}`); if (r < min) fails.push(`${name}: ${a} on ${b} = ${r.toFixed(2)} (needs ${min})`); }
  const ink = t.text, cat = CAT[p.dark ? 'dark' : 'light'].map(v => hex(...v));
  const sel = name === 'night' ? ':root, :root[data-phase="night"]' : `:root[data-phase="${name}"]`;
  css.push(`/* ---- ${name}: ${p.note} ---- */
${sel}{
  --bg:${t.bg}; --bg-elev:${t.bgElev}; --surface:${t.surface}; --surface-2:${t.surface2}; --surface-3:${t.surface3}; --surface-press:${t.press}; --input:${t.input};
  --border:${p.dark ? rgba(ink, .08) : rgba(ink, .10)}; --border-2:${p.dark ? rgba(ink, .14) : rgba(ink, .17)};
  --text:${t.text}; --text-2:${t.text2}; --text-3:${t.text3};
  --accent:${t.accent}; --accent-2:${t.accent2}; --accent-ink:${t.accentInk}; --on-accent:${t.onAccent};
  --sun:${t.sun}; --sun-ink:${t.sunInk}; --on-sun:${t.onSun}; --sun-soft:${rgba(t.sun, p.dark ? .16 : .22)};
  --sky-1:${t.sky1}; --sky-2:${t.sky2}; --leaf:${t.leaf}; --bark:${t.bark};
  --overlay:${p.dark ? rgba(hex(.10, .015, p.bg[2]), .64) : rgba(hex(.22, .03, 160), .40)};
  --shadow-1:${p.dark ? '0 1px 2px rgba(0,0,0,.36)' : '0 1px 2px ' + rgba(ink, .06)};
  --shadow-2:${p.dark ? '0 8px 24px rgba(0,0,0,.40)' : '0 6px 22px ' + rgba(ink, .08)};
  --shadow-3:${p.dark ? '0 18px 50px rgba(0,0,0,.55)' : '0 18px 48px ' + rgba(ink, .16)};
  --success:${t.success}; --success-soft:${rgba(t.success, p.dark ? .15 : .12)};
  --warn:${t.warn}; --warn-soft:${rgba(t.warn, p.dark ? .15 : .13)};
  --danger:${t.danger}; --danger-soft:${rgba(t.danger, p.dark ? .15 : .10)};
  --info:${t.info}; --info-soft:${rgba(t.info, p.dark ? .15 : .10)};
  --gold:${t.sun}; --gold-ink:${t.sunInk};
  --heat-0:${t.surface2}; --glass:${rgba(t.bgElev, p.dark ? .80 : .84)};
  --c1:${cat[0]}; --c2:${cat[1]}; --c3:${cat[2]}; --c4:${cat[3]}; --c5:${cat[4]}; --c6:${cat[5]};
}`);
}
css.push('/* ---- seasons (settings.accent): evergreen is the default written into each phase above ---- */');
for (const [name, s] of Object.entries(SEASONS)) {
  for (const scheme of ['light', 'dark']) {
    const v = s[scheme], a = hex(...v.accent), a2 = hex(...v.accent2), on = scheme === 'dark' ? hex(...v.onAccent) : '#fdfbf3';
    const bgs = Object.values(PHASES).filter(p => p.dark === (scheme === 'dark')).flatMap(p => [hex(...p.bg), hex(...p.surface2)]);
    let [L, C, h] = v.accentInk, ink = hex(L, C, h);
    for (let i = 0; i < 60 && bgs.some(b => contrast(ink, b) < 5.2); i++) { L += scheme === 'dark' ? 0.005 : -0.005; ink = hex(L, C, h); }
    const r = contrast(on, a); table.push(`${(name + '/' + scheme).padEnd(9)} ${'onAccent on accent'.padEnd(24)} ${r.toFixed(2)}${r < 5 ? '   << below 5' : ''}`); if (r < 5) fails.push(`${name}/${scheme}: onAccent on accent = ${r.toFixed(2)}`);
    css.push(`:root[data-theme="${scheme}"][data-accent="${name}"]{ --accent:${a}; --accent-2:${a2}; --accent-ink:${ink}; --on-accent:${on}; }`);
  }
}
css.push(`/* ---- derived ---- */
:root{
  --accent-grad:linear-gradient(180deg, color-mix(in srgb, var(--accent) 88%, var(--accent-2)), var(--accent));
  --accent-soft:color-mix(in srgb, var(--accent) 14%, transparent);
  --accent-soft-2:color-mix(in srgb, var(--accent) 24%, transparent);
  --accent-glow:color-mix(in srgb, var(--accent) 26%, transparent);
}
@supports not (color: color-mix(in srgb, red 50%, blue)){
  :root{ --accent-grad:var(--accent); --accent-soft:rgba(60,140,95,.15); --accent-soft-2:rgba(60,140,95,.26); --accent-glow:rgba(60,140,95,.28); }
}
/* a change of phase while the app is open cross-fades (Theme.apply) */
:root.phase-fade::view-transition-old(root), :root.phase-fade::view-transition-new(root){ animation-duration:.9s; }
`);
console.log(table.join('\n'));
if (fails.length) { console.log('\nFAILING PAIRS:\n' + fails.join('\n')); process.exit(1); }
if (!process.argv.includes('--check')) {
  fs.writeFileSync(new URL('../parts/09-tokens.css', import.meta.url), css.join('\n') + '\n');
  console.log('\nwrote parts/09-tokens.css');
}
