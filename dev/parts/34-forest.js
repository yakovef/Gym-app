/* ===== Forest scene engine ========================================================================
   "A layered cut-paper forest in real light": the living world on the first screen.
   One global: Forest.

     const c = Forest.mount(hostElement, opts)    renders into hostElement, returns a controller
     c.update(partialOpts)     time or season: one stylesheet rewrite, no geometry rebuild.
                               seed, level, weeks, wildlife or a resize: geometry rebuild.
     c.grow(weekKey, from, to) about 1.2 s growth animation for one week-tree (Promise)
     c.palette                 { skyTop, skyBottom, horizon, ambient, ground, ink } current colours
     c.toPNG(width, height)    Promise of a PNG Blob (a still picture, works offline)
     c.destroy()
   Extras: opts.headroom (0.04..0.4, default 0.19: the share of the height the sun and moon never
   enter, for a header laid over the sky), opts.totalWeeks (all weeks ever trained, when opts.weeks
   holds only the latest ones: the forest edge thickens with it), c.stats(), c.hitAt(x, y), c.el,
   Forest.animal(name, px)
   (inline <svg> in currentColor), Forest.animalSvg(name, px) (in colour), Forest.animals,
   Forest.oakStages, Forest.skyFromHour(h).

   How it is drawn: a stack of absolutely positioned <svg> layers (the still picture) plus a few
   small sprite elements whose CSS animations only touch transform and opacity. Every colour sits
   in one generated <style> per instance. Same seed, same forest (mulberry32). No network, no SVG
   filters, no requestAnimationFrame loop.

   Light: every tree is one silhouette path around its foot. Its cast shadow and its rim are <use>
   copies of that path, its lit masses are clipped to it; a time update rewrites only the transforms
   of those copies (applyLight), so shadows lengthen and the lit side turns without a rebuild. */
const Forest = (() => {
'use strict';

const VERSION = '2.0.0';
const SPECIES = ['pine', 'cypress', 'oak', 'olive'];
const ANIMALS = ['robin', 'squirrel', 'hedgehog', 'fox', 'deer', 'owl', 'hare', 'woodpecker', 'badger', 'eagle'];
const OAK_STAGES = ['seed mound', 'sprout', 'seedling', 'sapling', 'young oak', 'oak', 'tall oak', 'great oak', 'old oak', 'ancient oak'];
const MAX_GROVE = 26;                 // week-trees drawn one by one; older weeks melt into the forest edge

/* ---------- maths ---------- */
const PI = Math.PI, TAU = PI * 2;
const min = Math.min, max = Math.max, sin = Math.sin, cos = Math.cos, pow = Math.pow, hypot = Math.hypot, floor = Math.floor, abs = Math.abs;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const n1 = (v) => Math.round(v * 10) / 10;
const P = (x, y) => n1(x) + ' ' + n1(y);

/* ---------- deterministic randomness ---------- */
function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
    return h >>> 0;
}
function mulberry32(a) {
    return function () {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/* every object gets its own generator from (seed, kind, index): adding a week never reshapes another tree */
function rngFor() { return mulberry32(hashStr(Array.prototype.join.call(arguments, '|'))); }
/* smooth 1-D value noise, 0..1 */
function fbm(seed, oct) {
    const hs = (i, s) => { let t = Math.imul(i ^ s, 0x45d9f3b); t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d); t ^= t >>> 13; t = Math.imul(t, 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
    return function (x) {
        let v = 0, amp = 0.5, f = 1, tot = 0;
        for (let o = 0; o < oct; o++) {
            const xx = x * f, i = floor(xx), u = xx - i, w = u * u * (3 - 2 * u), s = seed + o * 7919;
            v += (hs(i, s) * (1 - w) + hs(i + 1, s) * w) * amp; tot += amp; amp *= 0.5; f *= 2.03;
        }
        return v / tot;
    };
}

/* ---------- colour: everything is mixed in OKLab so in-between light never turns muddy ---------- */
const s2l = (c) => c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
const l2s = (c) => c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055;
function hexLab(hex) {
    const v = parseInt(hex.slice(1), 16);
    const r = s2l((v >> 16 & 255) / 255), g = s2l((v >> 8 & 255) / 255), b = s2l((v & 255) / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
function labHex(c) {
    const l = pow(c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2], 3);
    const m = pow(c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2], 3);
    const s = pow(c[0] - 0.0894841775 * c[1] - 1.2914855480 * c[2], 3);
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    let o = '#';
    for (let i = 0; i < 3; i++) { const v = Math.round(clamp(l2s(clamp(rgb[i], 0, 1)), 0, 1) * 255); o += (v < 16 ? '0' : '') + v.toString(16); }
    return o;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/* OKLCH nudge: lightness add, chroma multiply, hue turn (degrees) */
function lch(c, dl, cm, dh) {
    const C = hypot(c[1], c[2]) * (cm == null ? 1 : cm), h = Math.atan2(c[2], c[1]) + (dh || 0) * PI / 180;
    return [clamp(c[0] + (dl || 0), 0, 1), C * cos(h), C * sin(h)];
}
/* OKLCH pull: move the hue a share k of the way to hue ht (degrees), chroma multiply, lightness add */
function lchTo(c, dl, cm, ht, k) {
    const C = hypot(c[1], c[2]) * cm, h0 = Math.atan2(c[2], c[1]);
    let d = ht * PI / 180 - h0; while (d > PI) d -= TAU; while (d < -PI) d += TAU;
    const h = h0 + d * k;
    return [clamp(c[0] + dl, 0, 1), C * cos(h), C * sin(h)];
}
/* ---------- key palettes ----------
   Hand-picked anchors for five kinds of light (two more are derived for the blue hour and for the low
   morning sun). Everything between them is interpolated, and the in-between depth layers, species
   tints and haze are derived, so the picture stays in one key.
   s0..s2 sky top/middle/horizon   gl glow round the sun   hg glow along the horizon   su sun disc
   mi mist   li light colour   r1 farthest ridge   rz the dark end the nearer ridges mix towards
   m1/m2 far/near forest wall   g1/g2 clearing far/near   pa path   fd/fl/fa oak foliage shade/lit/accent
   tk bark   f1 foreground   rm rim light   bl blossom   bk flower   an/aw/ar/al animal dark/warm/rust/light
   A: opacities (mist, glow, hz horizon glow, cloud, rim, shade = cast shadows, pool), haze strength,
   and gm: how much of the horizon colour the far end of the clearing takes */
const KEYS = {
    night: { s0: '#0d1d33', s1: '#17334a', s2: '#2c5263', gl: '#bfe6e0', hg: '#3d5a6e', su: '#fff0c8', mi: '#2e5e66', li: '#b8e6e0',
        r1: '#12303d', rz: '#061a21', m1: '#10303a', m2: '#0b2630', g1: '#17403f', g2: '#0c2b2f', pa: '#28525c', fd: '#05171c', fl: '#123a3d', fa: '#1b4a4c',
        tk: '#040e11', f1: '#020c0d', rm: '#86bcbc', bl: '#a9c6d2', bk: '#5f8c9c',
        an: '#020a0c', aw: '#0c1c20', ar: '#1c2224', al: '#8fb8bc',
        A: { mist: 0.45, glow: 0, hz: 0.9, cloud: 0.07, rim: 0.3, shade: 0.22, pool: 0.32, haze: 0.5, gm: 0.05 } },
    dawn: { s0: '#8a8ec6', s1: '#e8bac7', s2: '#ffd5ab', gl: '#ffe6cc', hg: '#ffc9a2', su: '#ffdcae', mi: '#e6dbe9', li: '#ffe2c6',
        r1: '#bbb5d4', rz: '#294c59', m1: '#5d7f8c', m2: '#3f6474', g1: '#6a9486', g2: '#3f6b5c', pa: '#c9b9b4', fd: '#1c4141', fl: '#417667', fa: '#5c9077',
        tk: '#40332a', f1: '#112b30', rm: '#ffc45e', bl: '#ffe9ec', bk: '#ec9fb4',
        an: '#111f24', aw: '#3a3f42', ar: '#7a4a40', al: '#f0d8d0',
        A: { mist: 0.95, glow: 0.75, hz: 0.8, cloud: 0.3, rim: 0.35, shade: 0.34, pool: 0.6, haze: 0.9, gm: 0.15 } },
    day: { s0: '#7fbdd0', s1: '#b3dcd8', s2: '#e6f1dc', gl: '#fff7d6', hg: '#fff7d6', su: '#fffbe8', mi: '#e6f2e4', li: '#fff6d0',
        r1: '#a5ccc9', rz: '#4b8a70', m1: '#84a897', m2: '#587e66', g1: '#a9c074', g2: '#6d9646', pa: '#cfc793', fd: '#3f6f3a', fl: '#6f9c45', fa: '#9cba55',
        tk: '#4b3d30', f1: '#163d2b', rm: '#ffc45e', bl: '#ffe9ec', bk: '#ef9cb6',
        an: '#2e2a26', aw: '#8a6a48', ar: '#c8703c', al: '#f4ecd8',
        A: { mist: 0.5, glow: 0.55, hz: 0.25, cloud: 0.28, rim: 0, shade: 0.22, pool: 0.85, haze: 0.75, gm: 0 } },
    gold: { s0: '#8a9cc2', s1: '#e6c3a8', s2: '#e9b877', gl: '#fff6d8', hg: '#ffd28a', su: '#ffe9a8', mi: '#f8d79c', li: '#ffdf9a',
        r1: '#d4b58c', rz: '#3b4f2e', m1: '#6e6a44', m2: '#4d4a2c', g1: '#c8ab5e', g2: '#807b38', pa: '#e2c88a', fd: '#434c27', fl: '#9fa044', fa: '#cfc05c',
        tk: '#43301f', f1: '#1f2d1b', rm: '#ffc45e', bl: '#ffeeda', bk: '#f3a487',
        an: '#2a211a', aw: '#8a5f38', ar: '#d9712f', al: '#ffe6b8',
        A: { mist: 0.65, glow: 1, hz: 0.7, cloud: 0.3, rim: 0.7, shade: 0.34, pool: 0.85, haze: 0.8, gm: 0.05 } },
    dusk: { s0: '#383b6e', s1: '#9c6c97', s2: '#f4a189', gl: '#ffb48c', hg: '#ff9d7a', su: '#ffb86b', mi: '#c996a8', li: '#ffb9a0',
        r1: '#94799f', rz: '#173742', m1: '#3a5a6a', m2: '#24424f', g1: '#3f686c', g2: '#26484f', pa: '#6f7190', fd: '#112a32', fl: '#234b4b', fa: '#30615d',
        tk: '#2a2426', f1: '#0b1f25', rm: '#ffc45e', bl: '#e3b3c6', bk: '#b97a9c',
        an: '#0b181d', aw: '#2a3038', ar: '#5a3a3c', al: '#b9a0b0',
        A: { mist: 0.55, glow: 0.7, hz: 0.85, cloud: 0.16, rim: 0.35, shade: 0.25, pool: 0.4, haze: 0.7, gm: 0.15 } }
};
const BASE = ['s0', 's1', 's2', 'gl', 'hg', 'su', 'mi', 'li', 'r1', 'rz', 'm1', 'm2', 'g1', 'g2', 'pa', 'fd', 'fl', 'fa', 'tk', 'f1', 'rm', 'bl', 'bk', 'an', 'aw', 'ar', 'al'];
const SCAL = ['mist', 'glow', 'hz', 'cloud', 'rim', 'shade', 'pool', 'haze', 'gm'];
const KEYLAB = {};
Object.keys(KEYS).forEach((k) => { const o = { A: KEYS[k].A }; BASE.forEach((s) => { o[s] = hexLab(KEYS[k][s]); }); KEYLAB[k] = o; });
/* derived keys: a mix of two anchors with a few slots set by hand */
function deriveKey(a, b, t, over, overA) {
    const o = { A: {} }, x = KEYLAB[a], y = KEYLAB[b];
    BASE.forEach((s) => { o[s] = mix(x[s], y[s], t); });
    SCAL.forEach((s) => { o.A[s] = lerp(x.A[s], y.A[s], t); });
    Object.keys(over || {}).forEach((s) => { o[s] = hexLab(over[s]); });
    Object.keys(overA || {}).forEach((s) => { o.A[s] = overA[s]; });
    return o;
}
/* the low morning sun: half-way between gold and day with a breath of dawn */
KEYLAB.gd = deriveKey('gold', 'day', 0.55);
KEYLAB.morn = deriveKey('gd', 'dawn', 0.2, { s1: '#f0d9c0' });
/* the blue hour, evening and morning: so that night never meets the warm keys in a grey */
KEYLAB.blue = deriveKey('night', 'dusk', 0.5, { s0: '#1c2550', s1: '#4a4580', s2: '#7d6189', hg: '#c98092', gl: '#c98092' }, { hz: 0.85, glow: 0.15, rim: 0.12, cloud: 0.1 });
KEYLAB.blueM = deriveKey('night', 'dawn', 0.45, { s0: '#1e2a56', s1: '#4b4b85', s2: '#86718f', hg: '#d89a9c', gl: '#d89a9c' }, { hz: 0.85, glow: 0.15, rim: 0.12, cloud: 0.12 });
/* sun altitude (degrees) -> key, for the evening and for the morning */
const EVENING = [[-13, 'night'], [-8, 'blue'], [-4, 'dusk'], [4.5, 'gold'], [16, 'day']];
const MORNING = [[-13, 'night'], [-8, 'blueM'], [-3.5, 'dawn'], [5, 'morn'], [15, 'day']];
const MOON = hexLab('#f6f1d6'), STAR = hexLab('#f1f8ff'), FIREFLY = hexLab('#eaff9c');

/* ---------- the sky state ----------
   opts.sky comes from the app's sun maths: { alt, night, warm, sunX, sunY, moonX, moonY, moonLit, moonWaxing }
   (all optional). Without it a plausible sky is derived from opts.hour (or the clock): sunrise at 6, sunset at
   18, with a demo moon. */
function skyOf(o) {
    let h = o.hour;
    if ((h == null || isNaN(h)) && o.sky && o.sky.hour != null) h = +o.sky.hour;
    if (h == null || isNaN(h)) { const d = new Date(); h = d.getHours() + d.getMinutes() / 60; }
    h = ((h % 24) + 24) % 24;
    const alt = 62 * sin((h - 6) / 24 * TAU);
    const mx = (((h - 17.5) % 24) + 24) % 24 / 12;
    const m = { alt, am: h < 12, sunX: (h - 6) / 12, sunY: alt / 80, moonX: mx, moonY: mx <= 1 ? 0.62 * sin(PI * mx) : -0.4, moonLit: 0.72, moonWaxing: true };
    const k = o.sky;
    if (k) {
        if (k.alt != null) m.alt = +k.alt;
        else if (k.night != null) { const nn = clamp(+k.night, 0, 1); m.alt = 4 - 16 * (0.5 - sin(Math.asin(1 - 2 * nn) / 3)); }
        m.sunY = k.sunY != null ? +k.sunY : m.alt / 80;
        if (k.sunX != null) { m.sunX = +k.sunX; m.am = m.sunX < 0.5; }
        else if (k.alt != null || k.night != null) m.sunX = m.am ? 0.5 - 0.5 * (1 - clamp(m.sunY, 0, 1)) : 0.5 + 0.5 * (1 - clamp(m.sunY, 0, 1));
        if (k.rising != null) m.am = !!k.rising;
        if (k.moonX != null) m.moonX = +k.moonX;
        if (k.moonY != null) m.moonY = +k.moonY;
        if (k.moonLit != null) m.moonLit = clamp(+k.moonLit, 0, 1);
        if (k.moonWaxing != null) m.moonWaxing = !!k.moonWaxing;
    }
    return m;
}
/* which part of the day the wildlife sees */
function dayPart(sky) { return sky.alt <= -9 ? 'night' : sky.alt > 9 ? 'day' : sky.am ? 'dawn' : 'dusk'; }
/* where the light comes from: the sun while it is up, then the moon. x -1 (left) .. 1 (right), alt in degrees,
   k 0..1 how strongly it casts shadows */
function lightOf(sky) {
    const sunK = sstep(-1, 3, sky.alt), moonAlt = sky.moonY * 75, moonK = sstep(-9, -13, sky.alt) * sstep(4, 16, moonAlt) * (0.35 + 0.65 * sky.moonLit);
    if (sunK >= moonK * 0.5 || sky.alt > -6) return { x: clamp((sky.sunX - 0.5) * 2, -1, 1), alt: max(sky.alt, 2), k: sunK, moon: false };
    return { x: clamp((sky.moonX - 0.5) * 2, -1, 1), alt: max(moonAlt, 8), k: moonK * 0.6, moon: true };
}

/* everything in the picture that turns with the light, as transform strings:
   sh    cast shadow: the tree's own silhouette laid on the ground (a skew about its foot), longer as the light sinks
   lit   the lit mass of a crown: it slides and leans towards the light (cw crown width, cx cy crown centre)
   rim   the warm edge on the sun side (an offset copy behind the crown; a gradient cuts it to the sun-facing third) */
function lightFx(sky, U) {
    const L = lightOf(sky), k = U / 490, az = L.x * 1.1, len = min(2.2, 1 / Math.tan(L.alt * PI / 180));
    const low = 1 - sstep(8, 38, L.alt), sd = L.x >= 0 ? 1 : -1, r3 = (v) => Math.round(v * 1000) / 1000;
    return { L, sd, low,
        sh: 'matrix(1 0 ' + r3(len * sin(az)) + ' ' + r3(-len * cos(az) * 0.3) + ' 0 0)',
        rim: 'translate(' + r3(sd * (0.5 + 0.7 * abs(L.x)) * 1.2 * k) + ' ' + r3(-0.45 * k) + ')',
        lit: (cw, cx, cy) => cw < 0 ? 'translate(' + r3(-L.x * (0.05 + 0.05 * low) * cw) + ' 0)'      // a spire is lit down one flank, never across
            : 'translate(' + r3(L.x * 0.06 * cw) + ' ' + r3(low * 0.02 * cw) + ') rotate(' + n1(L.x * low * 26) + ' ' + P(cx, cy) + ')' };
}

/* ---------- palette for one moment ---------- */
function capC(c, m) { const C = hypot(c[1], c[2]); return C > m ? [c[0], c[1] * m / C, c[2] * m / C] : c; }
function paletteAt(sky, season) {
    const st = sky.am ? MORNING : EVENING, alt = sky.alt;
    let a = st[0], b = st[0], t = 0;
    if (alt >= st[st.length - 1][0]) a = b = st[st.length - 1];
    else if (alt > st[0][0]) for (let i = 0; i < st.length - 1; i++) if (alt <= st[i + 1][0]) { a = st[i]; b = st[i + 1]; t = sstep(a[0], b[0], alt); break; }
    const A = KEYLAB[a[1]], B = KEYLAB[b[1]], q = {}, sc = {};
    BASE.forEach((k) => { q[k] = mix(A[k], B[k], t); });
    SCAL.forEach((k) => { sc[k] = lerp(A.A[k], B.A[k], t); });
    const dayn = sstep(0.36, 0.6, q.fl[0]);                // 0 in the dark keys, 1 in daylight

    /* seasons shift the ground, the flowers and the light; the oak stays green all year */
    if (season === 'spring') {
        q.fl = lch(q.fl, 0.02, 1.1, -6); q.g1 = lch(q.g1, 0.02, 1.1, -4); q.g2 = lch(q.g2, 0.015, 1.1, -4); q.bk = lch(q.bk, 0, 1.3, 0);
    } else if (season === 'summer') {
        q.g1 = lch(q.g1, 0.02, 0.95, -22); q.g2 = lch(q.g2, 0.01, 0.95, -16); q.s0 = lch(q.s0, -0.01, 1.12, 0); q.pa = lch(q.pa, 0.01, 1.1, 0);
    } else if (season === 'autumn') {
        q.g1 = lch(q.g1, 0.02, 0.72, -24); q.g2 = lch(q.g2, 0, 0.78, -20); q.mi = lch(q.mi, 0, 1, -8); sc.mist = min(1, sc.mist + 0.08);
    } else if (season === 'winter') {
        q.s0 = lch(q.s0, 0.015, 0.75, 0); q.s1 = lch(q.s1, 0.015, 0.75, 0); q.s2 = lch(q.s2, 0.012, 0.8, 0); q.li = lch(q.li, 0, 0.6, 0);
        q.g1 = lch(q.g1, -0.075 * dayn, 1.05, 13); q.g2 = lch(q.g2, -0.01 * dayn, 1.05, 9);
        q.bk = lchTo(q.bk, -0.13 * dayn, 1.55, 27, 1); sc.mist = min(1, sc.mist + 0.15);
    }

    /* derived slots */
    const c = {};
    BASE.forEach((k) => { c[k] = q[k]; });
    const hz = sc.haze;
    c.r2 = mix(q.r1, q.rz, 0.30); c.r3 = mix(q.r1, q.rz, 0.56);
    c.h1 = mix(c.r1, q.mi, 0.85 * hz); c.h2 = mix(c.r2, q.mi, 0.9 * hz); c.h3 = mix(c.r3, q.mi, 0.9 * hz);
    c.h4 = mix(q.m1, q.mi, 0.7 * hz); c.h5 = mix(q.m2, q.mi, 0.55 * hz);
    c.ed = mix(q.m2, q.fd, 0.45);                          // the owner's old weeks at the forest edge: one step nearer than the wall
    c.mo = MOON; c.st = STAR; c.ff = FIREFLY; c.c1 = q.li; c.po = q.li;
    /* the upper middle of the sky: where a blue top meets a warm middle the plain mix is grey, so it is led through rose */
    const sm = mix(q.s0, q.s1, 0.5), c0 = hypot(q.s0[1], q.s0[2]), c1 = hypot(q.s1[1], q.s1[2]), want = min(c0, c1) * 0.8;
    if (hypot(sm[1], sm[2]) < want) {
        const h0 = Math.atan2(q.s0[2], q.s0[1]), h1 = Math.atan2(q.s1[2], q.s1[1]), hm = h0 + ((h1 - h0) % TAU + TAU) % TAU / 2;
        c.sm = [sm[0], want * cos(hm), want * sin(hm)];
    } else c.sm = sm;
    c.g1 = mix(q.g1, q.s2, sc.gm); c.mc = mix(q.mi, q.s2, sc.gm);
    c.ts = lch(c.g1, -0.1, 1, 0); c.w1 = lch(mix(c.g1, q.g2, 0.25), -0.045, 1, 0); c.w2 = lch(mix(c.g1, q.g2, 0.62), -0.045, 1, 0);
    c.h6 = mix(mix(q.m2, q.fd, 0.45), c.mc, 0.5 * hz); c.ew = mix(q.m2, q.fd, 0.72);
    c.gb = mix(c.g1, q.g2, 0.5); c.g3 = mix(q.g2, q.f1, 0.5); c.gs = q.f1; c.gt = mix(q.g2, q.fd, 0.6);
    c.pb = mix(q.pa, c.g1, 0.5); c.pn = mix(q.pa, q.g2, 0.55); c.fw = mix(q.bl, q.li, 0.3);
    c.rk = lch(mix(q.mi, q.m2, 0.5), 0, 0.5, 0); c.rl = mix(c.rk, q.li, 0.45);
    c.sh = lch(mix(q.g2, q.s0, 0.4), -0.2 - 0.06 * dayn, 0.9, 0);
    c.tl = mix(q.tk, q.li, 0.28); c.so = lch(q.tk, 0.03, 1.1, 0); c.sl = mix(c.so, q.li, 0.32); c.ho = lch(q.tk, -0.07, 1, 0);
    c.f2 = mix(q.f1, q.fd, 0.6); c.bi = mix(q.f1, q.s0, 0.4); c.eg = lch(mix(q.s0, q.s1, 0.5), -0.22, 0.6, 0);
    c.oa = lchTo(q.fl, 0.02, 0.8, 104, 0.8);              // the few oak lobes that turn in autumn
    c.lb = mix(q.al, q.li, 0.4);
    const gh = mix(q.mi, c.g1, 0.5);                       // ground haze: receding rows and the animals drift towards it
    ['an', 'aw', 'ar', 'al'].forEach((k) => { c[k] = capC(mix(q[k], gh, 0.35), 0.11); });
    const sp = {
        od: q.fd, om: q.fl, ol: q.fa,
        pd: lch(q.fd, -0.075, 0.8, 4), pl: lch(q.fl, -0.08, 0.85, 4),
        cd: lch(q.fd, -0.085, 0.85, 22), cl: lch(mix(q.fd, q.fl, 0.5), -0.05, 0.85, 18),
        vd: lchTo(mix(q.fd, q.fl, 0.5), 0.03 * dayn, 0.55, 160, 0.22), vl: lchTo(q.fl, 0.03 * dayn, 0.52, 160, 0.22),
        sp: lch(q.fl, 0.07, 1.2, -16), tk: q.tk
    };
    Object.keys(sp).forEach((k) => { for (let d = 0; d < 4; d++) c[k + d] = d ? mix(sp[k], gh, d * 0.07) : sp[k]; });

    const hex = {};
    Object.keys(c).forEach((k) => { hex[k] = labHex(c[k]); });
    return { hex, lab: c, a: sc };
}
/* the colour of the sky gradient at a height (0 top .. 1 where it ends), for the disc that hides the stars behind the moon */
function skyAt(lab, t) { return t < 0.26 ? mix(lab.s0, lab.sm, t / 0.26) : t < 0.52 ? mix(lab.sm, lab.s1, (t - 0.26) / 0.26) : mix(lab.s1, lab.s2, clamp((t - 0.52) / 0.48, 0, 1)); }
/* ---------- shape vocabulary: every function returns SVG path data ----------
   Every closed shape runs clockwise on screen, so shapes put into one path add up (non-zero fill)
   and a hole is a shape drawn the other way round. */
function ell(cx, cy, rx, ry) {
    const a = n1(rx) + ' ' + n1(ry) + ' 0 1 1 ';
    return 'M' + P(cx - rx, cy) + 'a' + a + n1(rx * 2) + ' 0a' + a + n1(-rx * 2) + ' 0Z';
}
/* the same ellipse drawn the other way round and turned by rot degrees: a hole */
function hole(cx, cy, rx, ry, rot) {
    const a = (rot || 0) * PI / 180, dx = cos(a) * rx, dy = sin(a) * rx, s = 'A' + n1(rx) + ' ' + n1(ry) + ' ' + n1(rot || 0) + ' 1 0 ';
    return 'M' + P(cx - dx, cy - dy) + s + P(cx + dx, cy + dy) + s + P(cx - dx, cy - dy) + 'Z';
}
/* tapered, gently bent limb from (x0,y0) to (x1,y1) */
function limb(x0, y0, x1, y1, w0, w1, bend) {
    const dx = x1 - x0, dy = y1 - y0, l = hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const cx = (x0 + x1) / 2 + nx * (bend || 0), cy = (y0 + y1) / 2 + ny * (bend || 0), wm = (w0 + w1) / 4;
    return 'M' + P(x0 - nx * w0 / 2, y0 - ny * w0 / 2) + 'Q' + P(cx - nx * wm, cy - ny * wm) + ' ' + P(x1 - nx * w1 / 2, y1 - ny * w1 / 2)
        + 'L' + P(x1 + nx * w1 / 2, y1 + ny * w1 / 2) + 'Q' + P(cx + nx * wm, cy + ny * wm) + ' ' + P(x0 + nx * w0 / 2, y0 + ny * w0 / 2) + 'Z';
}
/* pointed lens between two points (a leaf, a blade of grass) */
function leaf(x0, y0, x1, y1, w) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
    w = abs(w);
    return 'M' + P(x0, y0) + 'Q' + P(mx - nx * w, my - ny * w) + ' ' + P(x1, y1) + 'Q' + P(mx + nx * w * 0.85, my + ny * w * 0.85) + ' ' + P(x0, y0) + 'Z';
}
/* one side of that lens only (side 1 or -1): the lit face of a leaf */
function halfLeaf(x0, y0, x1, y1, w, side) {
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * side, ny = (x1 - x0) / l * side;
    return 'M' + P(x0, y0) + 'Q' + P(mx + nx * w, my + ny * w) + ' ' + P(x1, y1) + 'Q' + P(mx + nx * w * 0.2, my + ny * w * 0.2) + ' ' + P(x0, y0) + 'Z';
}
/* one scallop from p to q, bulging away from (cx,cy) */
function lobe(p, q, cx, cy, k) {
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    let nx = q[1] - p[1], ny = p[0] - q[0];
    if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
    return 'Q' + P(mx + nx * k, my + ny * k) + ' ' + P(q[0], q[1]);
}
/* scalloped foliage mass around an ellipse */
function cloud(cx, cy, rx, ry, n, r, bulge) {
    const a0 = r() * TAU, pts = [];
    for (let i = 0; i < n; i++) { const a = a0 + (i + (r() - 0.5) * 0.45) * TAU / n, k = 0.84 + r() * 0.18; pts.push([cx + cos(a) * rx * k, cy + sin(a) * ry * k]); }
    let d = 'M' + P(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) d += lobe(pts[i], pts[(i + 1) % n], cx, cy, (bulge || 0.42) * (0.85 + r() * 0.3));
    return d + 'Z';
}
/* scalloped dome over a base line at y = by; sag > 0 hollows the underside, sag < 0 rounds it */
function dome(cx, by, w, h, n, r, sag) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
        const u = i === 0 ? 0 : i === n ? 1 : (i + (r() - 0.5) * 0.5) / n, a = PI * (1 - u), k = i === 0 || i === n ? 1 : 0.8 + r() * 0.16;
        pts.push([cx + cos(a) * w / 2, by - sin(a) * h * 0.8 * k]);
    }
    let d = 'M' + P(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) d += lobe(pts[i], pts[i + 1], cx, by, 0.4 * (0.85 + r() * 0.3));
    return d + 'Q' + P(cx, by - sag * 2) + ' ' + P(pts[0][0], pts[0][1]) + 'Z';
}
/* half ellipse with a soft belly (a rock, a mound, a lit pad) */
function cap(cx, cy, rx, ry, sag) {
    return 'M' + P(cx - rx, cy) + 'A' + n1(rx) + ' ' + n1(ry) + ' 0 0 1 ' + P(cx + rx, cy) + 'Q' + P(cx, cy + sag * 2) + ' ' + P(cx - rx, cy) + 'Z';
}
/* closed smooth curve through points */
function smooth(p, k) {
    const n = p.length; k = k || 0.18;
    let d = 'M' + P(p[0][0], p[0][1]);
    for (let i = 0; i < n; i++) {
        const a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], e = p[(i + 2) % n];
        d += 'C' + P(b[0] + (c[0] - a[0]) * k, b[1] + (c[1] - a[1]) * k) + ' ' + P(c[0] - (e[0] - b[0]) * k, c[1] - (e[1] - b[1]) * k) + ' ' + P(c[0], c[1]);
    }
    return d + 'Z';
}
/* a circular arc on to q; b = how far it bulges, as a share of the chord (0.5 is a half circle); sweep 0 cuts inwards */
function arcTo(p, q, b, sweep) {
    const c = hypot(q[0] - p[0], q[1] - p[1]) || 1, rad = c * (1 / (8 * b) + b / 2);
    return 'A' + n1(rad) + ' ' + n1(rad) + ' 0 0 ' + (sweep === 0 ? 0 : 1) + ' ' + P(q[0], q[1]);
}
/* closed outline of round lobes through points that run clockwise; a negative bulge is a hollow */
function lobes(pts, bs) {
    const n = pts.length;
    let d = 'M' + P(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) { const b = bs[i % bs.length]; d += arcTo(pts[i], pts[(i + 1) % n], abs(b), b < 0 ? 0 : 1); }
    return d + 'Z';
}
/* a lit cap: everything above a scalloped edge that runs right to left through pts; x0, x1 and yTop lie safely outside
   the crown, which clips it */
function capAbove(pts, bs, x0, x1, yTop) {
    const n = pts.length;
    let d = 'M' + P(x0, pts[n - 1][1]) + 'L' + P(x0, yTop) + 'L' + P(x1, yTop) + 'L' + P(x1, pts[0][1]) + 'L' + P(pts[0][0], pts[0][1]);
    for (let i = 0; i < n - 1; i++) d += arcTo(pts[i], pts[i + 1], bs[i % bs.length], 1);
    return d + 'Z';
}
/* cypress flame: narrow spindle, widest a third of the way up */
function flame(x, yb, h, w, tip, r) {
    const N = 5, L = [], R = [];
    for (let i = 0; i < N; i++) {
        const v = i / N, f = pow(sin(PI * pow(v * 0.94 + 0.03, 0.58)), 0.75) * (0.92 + r() * 0.16), xc = x + tip * v * v, yy = yb - h * v;
        L.push([xc - w / 2 * f, yy]); R.push([xc + w / 2 * f, yy]);
    }
    return smooth(L.concat([[x + tip, yb - h]], R.reverse()), 0.17);
}
/* fern frond: a bent rachis with paired leaflets */
function frond(x0, y0, len, ang, curl) {
    const x1 = x0 + sin(ang) * len, y1 = y0 - cos(ang) * len;
    const cx = (x0 + x1) / 2 - cos(ang) * curl, cy = (y0 + y1) / 2 - sin(ang) * curl - len * 0.14;
    let d = '';
    const n = 9;
    for (let i = 1; i <= n; i++) {
        const t = i / (n + 0.7), mt = 1 - t;
        const px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1, py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
        let tx = mt * (cx - x0) + t * (x1 - cx), ty = mt * (cy - y0) + t * (y1 - cy);
        const tl = hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const ll = len * (0.05 + 0.27 * sin(PI * pow(t, 0.75)));
        for (let sd = -1; sd <= 1; sd += 2) {
            const a = sd * 1.02, dx = tx * cos(a) - ty * sin(a), dy = tx * sin(a) + ty * cos(a);
            d += leaf(px, py, px + dx * ll + tx * ll * 0.25, py + dy * ll + ty * ll * 0.25, ll * 0.2 * sd);
        }
    }
    const w = max(0.9, len * 0.022);
    return d + 'M' + P(x0 - w, y0) + 'Q' + P(cx - w * 0.6, cy) + ' ' + P(x1, y1) + 'Q' + P(cx + w * 0.6, cy) + ' ' + P(x0 + w, y0) + 'Z';
}
function blade(x0, y0, len, ang, w, curl) {
    const x1 = x0 + sin(ang) * len, y1 = y0 - cos(ang) * len, mx = (x0 + x1) / 2 - cos(ang) * curl, my = (y0 + y1) / 2 - sin(ang) * curl;
    return 'M' + P(x0 - w / 2, y0) + 'Q' + P(mx - w * 0.3, my) + ' ' + P(x1, y1) + 'Q' + P(mx + w * 0.3, my) + ' ' + P(x0 + w / 2, y0) + 'Z';
}
/* a tuft of grass: three to five blades fanning from one root */
function tuft(x, y, s, r) {
    const n = 3 + floor(r() * 3);
    let d = '';
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 1.5 + (r() - 0.5) * 0.3; d += blade(x + (i - n / 2) * 0.8 * s, y, (5 + r() * 5) * s, a, 1.9 * s, -a * 1.8 * s); }
    return d;
}

/* ---------- trees of the grove ----------
   Each is drawn around its foot at (0,0), y up negative, and returns
   { sil silhouette (crown and stem) in the shade tone, tr bark drawn over it, lit the lit mass (clipped to the
     silhouette and shifted towards the light), acc a small accent, cx cy rx ry the crown, top, cw the crown width } */
function gPine(h, r, full) {                                // stone pine: a tall bare stem with a slight S, a thick round-topped umbrella, flat underneath
    const cw = h * (0.78 + r() * 0.14) * (full ? 1.06 : 1), ch = h * (0.36 + r() * 0.04), dir = r() < 0.5 ? -1 : 1, lean = dir * (0.02 + r() * 0.06) * h;
    const by = -(h - ch), tw = max(1.6, h * 0.058), fy = by * 0.92, fx = lean * 0.94, mx = lean * 0.5 + dir * h * 0.02, my = by * 0.48;
    const stem = limb(0, 0.5, mx, my, tw * 1.4, tw * 1.05, dir * h * 0.02) + limb(mx, my, fx, fy, tw * 1.05, tw * 0.85, -dir * h * 0.02);
    const tr = stem + limb(fx, fy, lean - cw * 0.12, by - ch * 0.1, tw * 0.75, tw * 0.35, -h * 0.008) + limb(fx, fy, lean + cw * 0.12, by - ch * 0.1, tw * 0.75, tw * 0.35, h * 0.008);
    const n = 4 + floor(r() * 3), sp = [], pts = [];
    let tot = 0, u = -1, odd = r() < 0.5 ? 1 : 0;
    for (let i = 0; i < n; i++) { const w = ((i + odd) % 2 ? 1.4 : 0.78) * (0.85 + r() * 0.3); sp.push(w); tot += w; }
    for (let i = 0; i <= n; i++) {
        const q = i === 0 || i === n ? 1 : 0.92 + r() * 0.08, pr = pow(max(0, 1 - pow(min(1, abs(u)), 2.2)), 0.5);
        pts.push([lean + u * cw / 2, by - ch * (0.2 + 0.7 * pr * q)]);
        if (i < n) u += 2 * sp[i] / tot;
    }
    let crown = 'M' + P(pts[0][0], pts[0][1]);
    for (let i = 0; i < n; i++) crown += arcTo(pts[i], pts[i + 1], 0.2 + r() * 0.12, 1);
    crown += 'Q' + P(lean + cw * 0.5, by + ch * 0.02) + ' ' + P(lean + cw * 0.32, by) + 'Q' + P(lean, by - ch * 0.07) + ' ' + P(lean - cw * 0.32, by)
        + 'Q' + P(lean - cw * 0.5, by + ch * 0.02) + ' ' + P(pts[0][0], pts[0][1]) + 'Z';
    const lit = capAbove([[lean + cw * 0.7, by - ch * 0.42], [lean + cw * (0.14 + r() * 0.1), by - ch * 0.46], [lean - cw * (0.1 + r() * 0.1), by - ch * 0.54], [lean - cw * 0.7, by - ch * 0.42]],
        [0.2 + r() * 0.08, 0.22 + r() * 0.08, 0.2 + r() * 0.08], lean - cw * 1.6, lean + cw * 1.6, by - ch * 3);
    return { sil: crown + stem, tr, lit, cx: lean, cy: by - ch * 0.5, rx: cw / 2, ry: ch * 0.55, top: -h * 1.02, cw, foot: true };
}
function gAleppo(h, r, full) {                              // Aleppo pine: a leaning stem under an open crown of three rounded masses
    const dir = r() < 0.5 ? -1 : 1, lean = dir * h * (0.08 + r() * 0.06), tw = max(1.6, h * 0.056), k = full ? 1.06 : 1;
    const ax = lean * 1.15, ay = -h * 0.66, jx = lean * 0.5, jy = -h * 0.36;
    const stem = limb(0, 0.5, jx, jy, tw * 1.4, tw, -dir * h * 0.03) + limb(jx, jy, ax, ay, tw, tw * 0.5, dir * h * 0.02);
    const F = [[ax + dir * h * 0.02, -h * 0.73, h * 0.29 * k, h * 0.25, 7], [lean * 0.5 - dir * h * 0.21, -h * 0.56, h * 0.2 * k, h * 0.14, 5], [lean + dir * h * 0.25, -h * 0.6, h * 0.17 * k, h * 0.13, 5]];
    let crown = '', lit = '';
    F.forEach((f) => { crown += cloud(f[0], f[1], f[2], f[3], f[4], r, 0.4); });
    F.forEach((f) => { lit += cloud(f[0], f[1] - f[3] * 0.3, f[2] * 0.86, f[3] * 0.72, f[4], r, 0.4); });
    const tr = stem + limb(jx, jy, F[1][0] + dir * h * 0.05, F[1][1] + h * 0.04, tw * 0.6, tw * 0.3, dir * h * 0.02);
    return { sil: crown + stem, tr, lit, cx: ax, cy: -h * 0.7, rx: h * 0.36 * k, ry: h * 0.3, top: -h * 1.0, cw: h * 0.66, foot: true };
}
function gPineYoung(h, r) {                                 // a young pine: an egg of a crown on a short stem
    const ch = h * 0.76, cw = ch * 0.56, lean = (r() - 0.5) * 0.1 * h, tw = max(1.3, h * 0.07), yb = -(h - ch);
    const E = [[-0.3, 0.02], [-0.5, 0.3], [-0.43, 0.62], [-0.22, 0.89], [0.02, 1], [0.25, 0.87], [0.44, 0.6], [0.5, 0.28], [0.28, 0.02]]
        .map((p) => [lean * (0.4 + 0.6 * p[1]) + p[0] * cw * (0.93 + r() * 0.14), yb - p[1] * ch]);
    const stem = limb(0, 0.5, lean * 0.45, yb - ch * 0.15, tw * 1.35, tw * 0.7, 0);
    const lit = capAbove([[lean + cw * 0.6, yb - ch * 0.5], [lean + cw * 0.06, yb - ch * 0.46], [lean - cw * 0.6, yb - ch * 0.58]], [0.24, 0.26], lean - cw, lean + cw, yb - ch * 1.3);
    return { sil: smooth(E, 0.2) + stem, tr: limb(0, 0.5, lean * 0.42, yb, tw * 1.35, tw * 0.8, 0), lit, cx: lean, cy: yb - ch * 0.5, rx: cw / 2, ry: ch / 2, top: -h, cw: cw * 1.6, foot: true };
}
function gCypress(h, r, full) {                             // Mediterranean cypress: a narrow flame
    const w = h * (0.2 + r() * 0.05) * (full ? 1.1 : 1), tip = (r() - 0.5) * w * 0.6, yb = -h * 0.05, fh = h * 0.95, tw = max(1.2, h * 0.034);
    const crown = flame(0, yb, fh, w, tip, r);
    return { sil: crown + limb(0, 0.5, 0, yb - fh * 0.08, tw * 1.3, tw, 0), tr: limb(0, 0.5, 0, yb - 1, tw * 1.3, tw, 0),
        lit: flame(0, yb - fh * 0.05, fh * 0.86, w * 0.52, tip * 0.8, r), cx: 0, cy: yb - fh * 0.42, rx: w / 2, ry: fh * 0.42, top: -h, cw: -w * 3, foot: true };
}
function gCypressYoung(h, r) {                              // a young cypress: a short spindle
    const hh = h * 0.8, w = hh * (0.27 + r() * 0.05), tip = (r() - 0.5) * w * 0.4, yb = -hh * 0.07, fh = hh * 0.93, tw = max(1.1, hh * 0.045);
    return { sil: flame(0, yb, fh, w, tip, r) + limb(0, 0.5, 0, yb - fh * 0.08, tw * 1.3, tw, 0), tr: limb(0, 0.5, 0, yb - 1, tw * 1.3, tw, 0),
        lit: flame(0, yb - fh * 0.05, fh * 0.84, w * 0.52, tip * 0.8, r), cx: 0, cy: yb - fh * 0.42, rx: w / 2, ry: fh * 0.42, top: -hh, cw: -w * 3, foot: true };
}
function gOak(h, r, full) {                                 // young oak: three rounded masses, a little lopsided
    const lean = (r() - 0.5) * 0.12 * h, cw = h * (0.8 + r() * 0.14) * (full ? 1.07 : 1), ch = h * (0.64 + r() * 0.05);
    const cx = lean, cy = -h + ch * 0.5, tw = max(1.5, h * 0.07), fx = lean * 0.5, fy = -(h - ch) * 0.85;
    const stem = limb(0, 0.5, cx, cy + ch * 0.12, tw * 1.5, tw * 0.7, lean * 0.3);
    const tr = stem + limb(fx, fy, cx - cw * 0.2, cy + ch * 0.24, tw * 0.7, tw * 0.3, -h * 0.02) + limb(fx, fy, cx + cw * 0.21, cy + ch * 0.2, tw * 0.7, tw * 0.3, h * 0.02);
    const A = [[0, -0.04, 0.4, 0.44, 7], [-0.27, 0.16, 0.24, 0.24, 5], [0.28, 0.12, 0.23, 0.25, 5]];
    let crown = '', lit = '';
    A.forEach((a) => { crown += cloud(cx + cw * a[0], cy + ch * a[1], cw * a[2], ch * a[3], a[4], r, 0.42); });
    A.forEach((a) => { lit += cloud(cx + cw * a[0], cy + ch * (a[1] - 0.11), cw * a[2] * 0.9, ch * a[3] * 0.8, a[4], r, 0.42); });
    const acc = cloud(cx - cw * 0.04, cy - ch * 0.26, cw * 0.2, ch * 0.14, 5, r, 0.42) + cloud(cx + cw * 0.25, cy - ch * 0.03, cw * 0.1, ch * 0.08, 4, r, 0.42);
    return { sil: crown + stem, tr, lit, acc, cx, cy, rx: cw / 2, ry: ch / 2, top: -h, cw };
}
function gOakYoung(h, r) {                                  // a young oak: one ball of three lobes
    const cw = h * (0.62 + r() * 0.08), ch = h * 0.6, lean = (r() - 0.5) * 0.1 * h, cx = lean, cy = -h + ch * 0.5, tw = max(1.3, h * 0.062), j = () => 0.94 + r() * 0.12;
    const pts = [[cx - cw * 0.5, cy + ch * 0.12], [cx - cw * 0.2 * j(), cy - ch * 0.4 * j()], [cx + cw * 0.24 * j(), cy - ch * 0.36 * j()], [cx + cw * 0.5, cy + ch * 0.1], [cx + cw * 0.04, cy + ch * 0.46]];
    const stem = limb(0, 0.5, cx, cy + ch * 0.2, tw * 1.4, tw * 0.7, lean * 0.3);
    const lit = capAbove([[cx + cw * 0.56, cy - ch * 0.02], [cx + cw * 0.08, cy + ch * 0.04], [cx - cw * 0.56, cy - ch * 0.06]], [0.24, 0.28], cx - cw, cx + cw, cy - ch);
    return { sil: lobes(pts, [0.3, 0.36, 0.3, 0.2, 0.22]) + stem, tr: limb(0, 0.5, cx * 0.8, cy + ch * 0.4, tw * 1.4, tw * 0.8, lean * 0.3), lit, cx, cy, rx: cw / 2, ry: ch / 2, top: -h * 1.03, cw };
}
function gOlive(h, r, full) {                               // olive: low, wide, forked, silvery
    const hh = h * 0.82, cw = hh * (1 + r() * 0.2) * (full ? 1.07 : 1), tw = max(1.5, hh * 0.085);
    const fx = (r() - 0.5) * hh * 0.08, fy = -hh * 0.3, ax = -cw * 0.24, ay = -hh * 0.62, bx = cw * 0.22, by = -hh * 0.7;
    const stem = limb(0, 0.5, fx, fy, tw * 1.7, tw * 1.1, hh * 0.04);
    const tr = stem + limb(fx, fy, ax + cw * 0.05, ay + hh * 0.14, tw * 0.9, tw * 0.45, -hh * 0.04) + limb(fx, fy, bx - cw * 0.04, by + hh * 0.16, tw * 0.9, tw * 0.45, hh * 0.04);
    const A = [[ax, ay, 0.3, 0.24, 6], [bx, by, 0.31, 0.25, 6], [0, -hh * 0.82, 0.25, 0.18, 5]];
    let crown = '', lit = '';
    A.forEach((a) => { crown += cloud(a[0], a[1], cw * a[2], hh * a[3], a[4], r, 0.4); });
    A.forEach((a) => { lit += cloud(a[0], a[1] - hh * 0.06, cw * a[2] * 0.86, hh * a[3] * 0.76, a[4], r, 0.4); });
    return { sil: crown + stem + limb(fx, fy, ax, ay, tw * 0.9, tw * 0.4, -hh * 0.05) + limb(fx, fy, bx, by, tw * 0.9, tw * 0.4, hh * 0.05), tr, lit, cx: 0, cy: -hh * 0.68, rx: cw / 2, ry: hh * 0.34, top: -hh * 1.02, cw };
}
function gOliveYoung(h, r) {                                // a young olive: two small puffs on a forked stem
    const hh = h * 0.86, cw = hh * 0.8, tw = max(1.3, hh * 0.075), fx = (r() - 0.5) * hh * 0.06, fy = -hh * 0.36, ax = -cw * 0.26, ay = -hh * 0.66, bx = cw * 0.24, by = -hh * 0.78;
    const stem = limb(0, 0.5, fx, fy, tw * 1.5, tw, 0), l1 = limb(fx, fy, ax, ay, tw * 0.85, tw * 0.4, -hh * 0.04), l2 = limb(fx, fy, bx, by, tw * 0.85, tw * 0.4, hh * 0.04);
    const crown = cloud(ax, ay, cw * 0.3, hh * 0.2, 5, r, 0.4) + cloud(bx, by, cw * 0.3, hh * 0.21, 5, r, 0.4);
    const lit = cloud(ax, ay - hh * 0.06, cw * 0.26, hh * 0.15, 5, r, 0.4) + cloud(bx, by - hh * 0.06, cw * 0.26, hh * 0.16, 5, r, 0.4);
    return { sil: crown + stem + l1 + l2, tr: stem + limb(fx, fy, ax + cw * 0.06, ay + hh * 0.12, tw * 0.85, tw * 0.45, -hh * 0.03) + limb(fx, fy, bx - cw * 0.05, by + hh * 0.13, tw * 0.85, tw * 0.45, hh * 0.03),
        lit, cx: 0, cy: -hh * 0.72, rx: cw * 0.56, ry: hh * 0.27, top: -hh * 1.0, cw };
}
function gSapling(h, r) {                                   // a whip of a tree: a bent stem and five or six leaves
    const lean = (r() - 0.5) * 0.22 * h, tw = max(1.1, h * 0.05), tx = lean, ty = -h * 0.84, bend = (r() - 0.5) * h * 0.1;
    const l = hypot(tx, ty) || 1, qx = tx / 2 - ty / l * bend, qy = ty / 2 + tx / l * bend;
    const at = (t) => [2 * t * (1 - t) * qx + t * t * tx, 2 * t * (1 - t) * qy + t * t * ty];
    let dark = '', lit = '', sd = r() < 0.5 ? -1 : 1;
    [0.3, 0.44, 0.58, 0.71, 0.84].forEach((t, i) => {
        const p = at(t), ll = h * (0.31 - i * 0.028) * (0.88 + r() * 0.24), d = leaf(p[0], p[1], p[0] + sd * ll, p[1] - ll * (0.4 + r() * 0.28), ll * 0.27);
        if (i < 4) dark += d; else lit += d;
        sd = -sd;
    });
    lit += leaf(tx, ty + h * 0.02, tx + lean * 0.25, -h, h * 0.085);
    const stem = limb(0, 0.5, tx, ty, tw * 1.3, tw * 0.6, bend);
    return { sil: stem + dark + lit, tr: stem, lit, cx: tx * 0.7, cy: -h * 0.6, rx: h * 0.3, ry: h * 0.38, top: -h, cw: h * 0.6 };
}
function gSprout(h, r) {                                    // two seed leaves: light above, dark underneath
    const tw = max(1, h * 0.1), b = (r() - 0.5) * h * 0.16, ty = -h * 0.48;
    const a = [b - h * (0.56 + r() * 0.1), -h * (0.9 + r() * 0.1)], c = [b + h * (0.56 + r() * 0.1), -h * (0.88 + r() * 0.12)];
    return { tr: limb(0, 0.5, b, ty, tw, tw * 0.7, b * 0.5), dark: leaf(b, ty, a[0], a[1], h * 0.2) + leaf(b, ty, c[0], c[1], h * 0.2),
        lit: halfLeaf(b, ty, a[0], a[1], h * 0.2, 1) + halfLeaf(b, ty, c[0], c[1], h * 0.2, -1), cx: b, cy: -h * 0.7, rx: h * 0.62, ry: h * 0.35, top: -h };
}
const GROW = { pine: gPine, aleppo: gAleppo, cypress: gCypress, oak: gOak, olive: gOlive };
const YOUNG = { pine: gPineYoung, aleppo: gPineYoung, cypress: gCypressYoung, oak: gOakYoung, olive: gOliveYoung };
const TONE = { pine: ['pd', 'pl'], cypress: ['cd', 'cl'], oak: ['od', 'om', 'ol'], olive: ['vd', 'vl'] };
const STAGE_H = [0, 0.16, 0.36, 0.72, 1];
function speciesOf(seed, key) { const v = rngFor(seed, 'sp', key)(); return v < 0.32 ? 'pine' : v < 0.54 ? 'cypress' : v < 0.82 ? 'oak' : 'olive'; }
const dotAt = (x, y, q) => { q = Math.round(q * 100) / 100; const a = q + ' ' + q + ' 0 1 1 '; return 'M' + P(x - q, y) + 'a' + a + q * 2 + ' 0a' + a + (-q * 2) + ' 0Z'; };

/* one week-tree at a slot { x, y, s, band }: markup, cast shadow, tap box and marker geometry.
   id names its silhouette; lt holds the transforms that follow the light (see lightFx) */
const TREE_H = 0.185;                                        // height of a full week-tree in the front row (x U)
function weekTree(wk, sl, U, seed, id, lt) {
    const r = rngFor(seed, 'wk', wk.key), kind = speciesOf(seed, wk.key), st = wk.stage, b = sl.band, x = sl.x, y = sl.y;
    const hF = TREE_H * U * sl.s * (0.93 + r() * 0.14) * (kind === 'cypress' ? 1.16 : kind === 'olive' ? 0.9 : 1);
    const g0 = '<g transform="translate(' + P(x, y) + ')"', bloom = wk.bloom | 0, br = max(1.1, 0.006 * U * sl.s);
    const tri = (px, py) => dotAt(px, py - br * 0.62, br) + dotAt(px - br * 0.95, py + br * 0.6, br) + dotAt(px + br * 0.95, py + br * 0.6, br);
    if (!st) {                                               // a rest week leaves a small fern
        const g = max(5, 0.02 * U * sl.s + 3);
        const d = blade(0, 0, g, -0.7, g * 0.3, g * 0.2) + blade(0, 0, g * 1.15, -0.1, g * 0.3, -g * 0.1) + blade(0, 0, g, 0.75, g * 0.3, -g * 0.2) + blade(0, 0, g * 0.7, 1.25, g * 0.25, -g * 0.15);
        return { key: wk.key, kind: 'fern', html: g0 + '><path class="fo-c-gt" d="' + d + '"/></g>', sh: '', x, y, top: y - g, cx: x, rx: g * 0.8, s: sl.s, stage: 0, h: g };
    }
    const tn = TONE[kind];
    if (st === 1) {                                          // a sprout in a patch of turned soil
        const h = max(7, hF * STAGE_H[1]), t = gSprout(h, r), sw = max(5, 0.022 * U * sl.s);
        let html = g0 + '><path class="fo-c-so" d="' + ell(0, 0.5, sw, max(1.6, sw * 0.32)) + '"/><path class="fo-c-' + tn[0] + b + '" d="' + t.tr + t.dark + '"/><path class="fo-c-sp' + b + '" d="' + t.lit + '"/>';
        if (bloom > 0) html += '<path class="fo-c-bl" d="' + dotAt(sw * 0.7, -br * 0.3, br) + (bloom > 1 ? dotAt(-sw * 0.75, br * 0.2, br * 0.85) : '') + '"/>';
        return { key: wk.key, kind, html: html + '</g>', sh: '', x, y, top: y + t.top, cx: x + t.cx, rx: max(t.rx, sw), s: sl.s, stage: 1, h };
    }
    const full = st === 4 && !!wk.full, vr = kind === 'pine' && rngFor(seed, 'ale', wk.key)() < 0.3 ? 'aleppo' : kind;
    const h = st === 2 ? max(12, hF * STAGE_H[2]) : hF * (st === 3 ? (kind === 'cypress' ? 0.72 : STAGE_H[3]) : full ? 1.05 : 0.96);
    const t = st === 2 ? gSapling(h, r) : st === 3 ? YOUNG[vr](h, r) : GROW[vr](h, r, full);
    let html = g0 + ' class="fo-c-' + tn[0] + b + '">';
    if (st >= 3) html += '<use class="fo-rim" href="#' + id + '" fill="url(#' + lt.rimId + ')" transform="' + lt.rim + '"/>';
    html += '<path id="' + id + '" d="' + t.sil + '"/><path class="fo-c-tk' + b + '" d="' + t.tr + '"/>';
    if (st === 2) html += '<path class="fo-c-sp' + b + '" d="' + t.lit + '"/>';
    else {
        const dl = n1(t.cw) + ' ' + P(t.cx, t.cy), tf = '" data-l="' + dl + '" transform="' + lt.lit(t.cw, t.cx, t.cy) + '" d="';
        html += '<clipPath id="' + id + 'c"><use href="#' + id + '"/></clipPath><g clip-path="url(#' + id + 'c)"><path class="fo-lt fo-c-' + tn[1] + b + tf + t.lit + '"/>'
            + (t.acc ? '<path class="fo-lt fo-c-' + tn[2] + b + tf + t.acc + '"/>' : '') + '</g>';
    }
    if (bloom > 0) {                                         // blossoms: flat pale dots in threes, on the rim of a round crown or as a ring of flowers at the foot
        const nc = min(3, bloom);
        let d = '';
        if (st === 2) d = tri(t.cx + (r() - 0.5) * t.rx, t.top + br * 1.5);
        else if (t.foot) {
            const fr = max(t.rx * 0.6, h * 0.13), n = nc * 3;
            for (let i = 0; i < n; i++) { const a = (i + 0.2 + r() * 0.6) / n * TAU; d += dotAt(cos(a) * fr * (0.8 + r() * 0.3), 1 + sin(a) * fr * 0.26, br * (0.8 + r() * 0.3)); }
        } else {
            const a0 = r();
            for (let i = 0; i < nc; i++) { const a = (200 - (i + 0.25 + (a0 + r()) * 0.25) / nc * 220) * PI / 180, q = 0.86 + r() * 0.12; d += tri(t.cx + cos(a) * t.rx * q, t.cy - sin(a) * t.ry * q); }
        }
        html += '<path class="fo-c-bl" d="' + d + '"/>';
    }
    return { key: wk.key, kind, html: html + '</g>', sh: g0 + '><use class="fo-sh" href="#' + id + '" transform="' + lt.sh + '"/></g>',
        x, y, top: y + t.top, cx: x + t.cx, rx: t.rx, s: sl.s, stage: st, h, cs: [x + t.cx * 0.3, y + 0.8, max(3, t.rx * (t.foot ? 0.5 : 0.8))] };
}

/* ---------- the hero oak: ten growth stages ----------
   From level 3 the crown is ONE irregular dome: a closed outline of unequal round lobes with three hanging lobes
   underneath, the boughs showing in the hollows between them and through a few sky holes. Two foliage tones
   and one accent: the shade tone fills the silhouette, a lit cap and a small accent on the topmost lobes are
   clipped to it and lean towards the light. */
const OAKP = [null, null, null,                              // height, crown width, crown height, trunk width (x U), lobes over the top
    [0.125, 0.088, 0.078, 0.0085, 3], [0.205, 0.185, 0.132, 0.0165, 4], [0.305, 0.31, 0.214, 0.034, 5], [0.365, 0.385, 0.255, 0.048, 5],
    [0.42, 0.455, 0.29, 0.064, 6], [0.46, 0.52, 0.318, 0.08, 6], [0.49, 0.585, 0.343, 0.098, 7]];
function heroOak(x, y, U, level, seed, id, lt) {
    const pa = (cls, d, extra) => d ? '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/>' : '';
    const perch = {}, g0 = '<g class="fo-oak fo-c-od0" transform="translate(' + P(x, y) + ')">', k = U / 490;
    let html = '';
    if (level <= 2) {                                        // a mound of freshly turned soil, lit on the sun side
        const mw = U * (level === 0 ? 0.075 : 0.05), mh = U * (level === 0 ? 0.02 : 0.016), r = rngFor(seed, 'oak', level);
        let clod = '', top = -mh;
        for (let i = 0; i < 5; i++) { const q = U * (0.004 + r() * 0.004); clod += cap((i / 4 * 2 - 1) * mw * 1.1 + (r() - 0.5) * mw * 0.2, mh * (0.5 + r() * 0.25), q * 1.5, q, q * 0.3); }
        html += pa('fo-c-so', cap(0, mh * 0.25, mw, mh, mh * 0.3) + clod)
            + pa('fo-c-sl fo-o6 fo-sunl', cap(-mw * 0.3, mh * 0.23, mw * 0.62, mh * 0.78, mh * 0.3)) + pa('fo-c-sl fo-o6 fo-sunr', cap(mw * 0.3, mh * 0.23, mw * 0.62, mh * 0.78, mh * 0.3));
        if (level === 0) {                                   // freshly planted: a label on a stake, two pebbles, a first drift of flowers and a fern
            const sx = mw * 0.48, sy = -mh * 0.3;
            let fw = '', fp = '';
            for (let i = 0; i < 7; i++) {
                const sd = i < 4 ? -1 : 1, fx = sd * (mw * 1.12 + r() * U * 0.036), fy = mh * (0.35 + r() * 1.5) - (sd > 0 ? mh * 0.5 : 0), d = dotAt(fx, fy, (1.15 + r() * 0.55) * k);
                if (i % 3 === 1) fp += d; else fw += d;
            }
            const gx = mw * 1.22, gy = mh * 0.75, g = 9 * k;
            html += pa('fo-c-gt', blade(gx, gy, g, -0.75, g * 0.3, g * 0.2) + blade(gx, gy, g * 1.2, -0.15, g * 0.3, -g * 0.1) + blade(gx, gy, g * 1.05, 0.6, g * 0.3, -g * 0.2) + blade(gx, gy, g * 0.7, 1.2, g * 0.26, -g * 0.15))
                + pa('fo-c-fw', fw) + pa('fo-c-bk', fp)
                + pa('fo-c-rk', cap(-mw * 1.28, mh * 0.55, U * 0.009, U * 0.0065, 1) + cap(-mw * 1.03, mh * 0.78, U * 0.0055, U * 0.004, 0.6))
                + pa('fo-c-tl', limb(sx, sy, sx + U * 0.003, sy - U * 0.05, 2.2 * k, 1.7 * k, 0))
                + pa('fo-c-lb', 'M' + P(sx - U * 0.012, sy - U * 0.054) + 'l' + P(U * 0.03, -U * 0.006) + 'l' + P(U * 0.003, U * 0.0165) + 'l' + P(-U * 0.03, U * 0.006) + 'Z');
            top = sy - U * 0.062; perch.robin = [x + sx + U * 0.004, y + sy - U * 0.058];
        } else if (level === 1) {
            const t = gSprout(U * 0.044, r);
            html += '<g transform="translate(0 ' + n1(-mh * 0.68) + ')">' + pa('fo-c-om0', t.tr + t.dark) + pa('fo-c-sp0', t.lit) + '</g>'; top = t.top - mh * 0.68;
        } else {
            const hh = U * 0.08, by = -mh * 0.68, bend = U * 0.006;
            let lv = '', lo = '';
            for (let i = 0; i < 5; i++) {
                const t = 0.3 + i * 0.15, sd = i % 2 ? 1 : -1, px = bend * sin(t * PI), py = by - hh * t, ll = U * (0.031 - i * 0.002);
                const d = leaf(px, py, px + sd * ll, py - ll * (0.45 + i * 0.08), ll * 0.26);
                if (i < 2) lo += d; else lv += d;
            }
            lv += leaf(0, by - hh * 0.92, U * 0.004, by - hh * 1.3, U * 0.008);
            html += pa('fo-c-om0', limb(0, by, 0, by - hh, 2 * k, 1.1 * k, bend) + lo) + pa('fo-c-sp0', lv); top = by - hh * 1.3;
        }
        perch.ground = [x + mw + U * 0.03, y + mh * 0.3];
        return { html: g0 + html + '</g>', sh: '', x, y, top: y + top, cx: x, rx: mw, perch, level, tw: mw, cs: [x, y + mh * 0.6, mw * 1.2], h: -top };
    }
    const p = OAKP[level], h = p[0] * U, cw = p[1] * U, ch = p[2] * U, tw = p[3] * U, n = p[4];
    const rr = rngFor(seed, 'oak'), heavy = rr() < 0.5 ? -1 : 1;     // the side that carries the heavier foliage
    const lean = heavy * (0.01 + rr() * 0.02) * cw, clear = h - ch, hw = cw / 2;
    const X = (u) => lean + u * hw, Y = (v) => -h + v * ch;
    /* over the top: n lobes of unequal span from the left shoulder to the right one */
    const flat = level >= 9 ? 0.6 : level === 8 ? 0.82 : 1, sv = 0.57, svL = sv - heavy * 0.035, svR = sv + heavy * 0.035, odd = rr() < 0.5 ? 1 : 0;
    const span = [], pts = [], bs = [];
    let tot = 0, a = PI;
    for (let i = 0; i < n; i++) { const w = ((i + odd) % 2 ? 1.28 : 0.8) * (0.88 + rr() * 0.24) * (i === 0 || i === n - 1 ? 0.92 : 1); span.push(w); tot += w; }
    for (let i = 0; i <= n; i++) {
        const e = i === 0 || i === n, q = e ? 1 : 0.87 + rr() * 0.09, s = pow(max(0, sin(a)), flat), svi = lerp(svL, svR, i / n);
        pts.push([X(cos(a) * q), Y(svi - svi * s * q)]);
        if (i < n) { a -= PI * span[i] / tot; bs.push(0.25 + rr() * 0.09); }
    }
    /* underneath: three hanging lobes and the two hollows the boughs come up through */
    const gR = 0.4 + (rr() - 0.5) * 0.08, gL = -0.37 + (rr() - 0.5) * 0.08, gw = level >= 7 ? 0.085 : 0.1;
    if (level >= 5) { pts.push([X(gR + gw), Y(0.79)], [X(gR - gw), Y(0.85)], [X(gL + gw), Y(0.84)], [X(gL - gw), Y(0.78)]); bs.push(0.3, -0.34, 0.3, -0.34, 0.3); }
    else if (level === 4) { pts.push([X(0.14), Y(0.86)], [X(-0.14), Y(0.86)]); bs.push(0.27, -0.3, 0.27); }
    else bs.push(0.24);
    let crown = lobes(pts, bs);
    /* trunk: a flared foot, the first fork half-way up the clear stem, heavy limbs into the crown */
    const fx = lean * 0.3, fy = -clear * (level >= 5 ? 0.58 : 0.7), bw = tw * 0.8;
    let bark = 'M' + P(-bw, 1) + 'Q' + P(-tw * 0.53, -clear * 0.1) + ' ' + P(-tw * 0.5 + lean * 0.1, -clear * 0.3) + 'L' + P(fx - tw * 0.5, fy) + 'L' + P(fx - tw * 0.36, fy - tw * 0.4)
        + 'L' + P(fx + tw * 0.36, fy - tw * 0.4) + 'L' + P(fx + tw * 0.5, fy) + 'L' + P(tw * 0.5 + lean * 0.1, -clear * 0.3) + 'Q' + P(tw * 0.53, -clear * 0.1) + ' ' + P(bw, 1) + 'Z';
    const via = (x0, y0, x1, y1, gx, gy, w0, w1) => {        // a limb from 0 to 1 that passes through g
        const dx = x1 - x0, dy = y1 - y0, l = hypot(dx, dy) || 1;
        return limb(x0, y0, x1, y1, w0, w1, 2 * ((gx - (x0 + x1) / 2) * -dy / l + (gy - (y0 + y1) / 2) * dx / l));
    };
    let holes = '', lit, acc = '', tuft = '', tuftLit = '';
    if (level >= 5) {
        const eR = [X(gR + 0.1), Y(0.42)], eL = [X(gL - 0.12), Y(0.4)], f0 = [fx + tw * 0.12, fy + tw * 0.2];
        bark += via(f0[0], f0[1], eR[0], eR[1], X(gR), Y(0.83), tw * 0.64, tw * 0.2) + via(fx - tw * 0.12, fy + tw * 0.2, eL[0], eL[1], X(gL), Y(0.82), tw * 0.6, tw * 0.2)
            + limb(fx, fy + tw * 0.1, X(heavy * 0.1), Y(0.5), tw * 0.46, tw * 0.2, heavy * tw * 0.1);
        /* sky holes at unequal heights where the limbs pass behind (never a pair of eyes) */
        const hr = cw * 0.034, HO = [[-0.66, 0.5, 1.1, 24], [0.64, 0.44, 0.9, -32], [0.3, 0.74, 0.7, -14]];
        for (let i = 0; i < (level >= 7 ? 3 : 2); i++) {
            const q = HO[i], hx = X(q[0] * (heavy > 0 ? 1 : -1) + (rr() - 0.5) * 0.06), hy = Y(q[1]), a = q[3] * PI / 180;
            const hp = [];                                   // an irregular gap, drawn anticlockwise so it cuts the crown
            for (let j = 0; j < 5; j++) { const b = -(j + rr() * 0.5) / 5 * TAU + a, e = 0.7 + rr() * 0.5; hp.push([hx + cos(b) * hr * q[2] * e, hy + sin(b) * hr * q[2] * 0.62 * e]); }
            holes += smooth(hp, 0.2);
        }
        /* one low bough reaching out to the right from the right-hand limb: character, and a perch. Its foliage is a
           lower branch of the crown, not a pad on a stick */
        const sx = lerp(f0[0], X(gR), 0.34), sy = lerp(f0[1], Y(0.83), 0.34), ex = X(0.94), ey = Y(1.0) + clear * 0.1, bend = clear * 0.1;
        bark += limb(sx, sy, ex, ey, tw * 0.34, tw * 0.12, bend);
        const tx = ex + cw * 0.01, ty = ey - ch * 0.02;
        tuft = lobes([[tx - cw * 0.1, ty + ch * 0.03], [tx - cw * 0.085, ty - ch * 0.07], [tx - cw * 0.01, ty - ch * 0.13], [tx + cw * 0.075, ty - ch * 0.075], [tx + cw * 0.11, ty + ch * 0.02], [tx + cw * 0.02, ty + ch * 0.045]], [0.3, 0.3, 0.32, 0.3, 0.16, 0.14]);
        tuftLit = cloud(tx - cw * 0.005, ty - ch * 0.085, cw * 0.085, ch * 0.055, 5, rr, 0.4);
        const l = hypot(ex - sx, ey - sy) || 1, nx = -(ey - sy) / l, ny = (ex - sx) / l;
        perch.branch = [x + lerp(sx, ex, 0.52) + nx * bend * 0.5, y + lerp(sy, ey, 0.52) + ny * bend * 0.5 - tw * 0.12];
        if (level >= 7) { const bx = lerp(fx - tw * 0.12, X(gL), 0.5), by = lerp(fy, Y(0.82), 0.5); bark += limb(bx, by, X(gL - 0.5), Y(0.72), tw * 0.34, tw * 0.14, -clear * 0.06); }   // a second low limb, off the left-hand limb into the crown
        if (level >= 6) {                                    // roots
            const rs = level >= 8 ? 1.25 : 0.8;
            bark += 'M' + P(-bw * (1 + rs * 0.75), 1) + 'Q' + P(-bw * 0.95, -clear * 0.02) + ' ' + P(-tw * 0.48, -clear * 0.16 * rs) + 'L' + P(-tw * 0.1, 1) + 'Z'
                + 'M' + P(tw * 0.1, 1) + 'L' + P(tw * 0.48, -clear * 0.13 * rs) + 'Q' + P(bw * 0.9, -clear * 0.02) + ' ' + P(bw * (1 + rs * 0.6), 1) + 'Z';
            if (level >= 8) bark += 'M' + P(-tw * 0.2, 1.5) + 'Q' + P(tw * 0.05, -clear * 0.07) + ' ' + P(tw * 0.34, 1.5) + 'L' + P(tw * 0.2, clear * 0.03) + 'L' + P(-tw * 0.08, clear * 0.03) + 'Z';
        }
        if (level >= 9) bark += limb(-tw * 0.4, -clear * 0.42, -tw * 0.92, -clear * 0.66, tw * 0.24, tw * 0.17, -tw * 0.05);   // the stub of a limb lost long ago
    } else if (level === 4) bark += limb(fx, fy + tw * 0.2, X(0.02), Y(0.6), tw * 0.9, tw * 0.4, 0);
    else bark += limb(fx, fy + tw * 0.2, X(0), Y(0.55), tw * 0.9, tw * 0.5, 0);
    /* light. One lit mass over the top whose lower edge hangs in unequal scallops; under it the lit tops of the
       hanging lobes; an accent on the few topmost lobes. All clipped to the crown, all turning with the light. */
    const nl = level <= 4 ? 3 : level <= 6 ? 4 : 5, lp = [], lb = [];
    for (let i = 0; i <= nl; i++) {
        const e = i === 0 || i === nl, deep = (i + odd) % 2;
        lp.push([X(1.3 - 2.6 * (i + (e ? 0 : (rr() - 0.5) * 0.3)) / nl), Y(e ? 0.5 : deep ? 0.5 + rr() * 0.07 : 0.35 + rr() * 0.07)]);
        lb.push(0.2 + rr() * 0.1);
    }
    lit = capAbove(lp, lb, X(-3), X(3), Y(-2.5));
    if (level >= 5) lit += cloud(X(gR + 0.33), Y(0.685), cw * 0.1, ch * 0.07, 5, rr, 0.4) + cloud(X((gL + gR) / 2), Y(0.8), cw * 0.115, ch * 0.07, 5, rr, 0.4) + cloud(X(gL - 0.33), Y(0.67), cw * 0.095, ch * 0.07, 5, rr, 0.4);
    const a0 = max(0, floor(n / 2) - 1), a1 = min(n - 1, a0 + (level >= 5 ? 2 : 1));
    for (let i = a0; i <= a1; i++) {
        const p0 = pts[i], p1 = pts[i + 1], c = hypot(p1[0] - p0[0], p1[1] - p0[1]);
        acc += cloud((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + c * 0.03, c * 0.36, c * 0.2, 5, rr, 0.4);
    }
    /* autumn turns two or three lobes, no more */
    const aut = level >= 4 ? cloud(X(-0.5), Y(0.36), cw * 0.1, ch * 0.13, 5, rr, 0.4) + cloud(X(0.46), Y(0.3), cw * 0.085, ch * 0.11, 5, rr, 0.4) + (level >= 6 ? cloud(X(0.02), Y(0.5), cw * 0.07, ch * 0.09, 5, rr, 0.4) : '') : '';
    const tf = '" data-l="' + n1(cw) + ' ' + P(lean, Y(0.5)) + '" transform="' + lt.lit(cw, lean, Y(0.5)) + '" d="', wedge = (s) => 'M' + P(s * bw * 0.92, 1) + 'Q' + P(s * tw * 0.53, -clear * 0.1) + ' ' + P(s * tw * 0.5 + lean * 0.1, -clear * 0.3) + 'L' + P(fx + s * tw * 0.5, fy)
        + 'L' + P(fx + s * tw * 0.38, fy) + 'Q' + P(s * tw * 0.3 + lean * 0.1, -clear * 0.2) + ' ' + P(s * bw * 0.6, 1) + 'Z';
    html += '<use class="fo-rim" href="#' + id + '" fill="url(#' + lt.rimId + ')" transform="' + lt.rim + '"/>'
        + '<path id="' + id + 'b" class="fo-c-tk0" d="' + bark + '"/>' + pa('fo-c-po fo-o25 fo-sunl', wedge(-1)) + pa('fo-c-po fo-o25 fo-sunr', wedge(1));
    if (level >= 8) html += pa('fo-c-ho', ell(tw * 0.04, -clear * 0.22, tw * 0.15, tw * 0.25));
    html += '<path id="' + id + '" d="' + crown + holes + tuft + '"/><clipPath id="' + id + 'c"><use href="#' + id + '"/></clipPath><g clip-path="url(#' + id + 'c)">'
        + '<path class="fo-lt fo-c-om0' + tf + lit + tuftLit + '"/>' + pa('fo-aut fo-c-oa', aut)
        + '<path class="fo-lt fo-c-ol0' + tf + acc + '"/></g>';
    perch.trunk = [x - tw * 0.5 + lean * 0.05, y - clear * 0.3, tw];
    perch.ground = [x + bw + U * 0.022, y + 1];
    return { html: g0 + html + '</g>', sh: '<g transform="translate(' + P(x, y) + ')"><use class="fo-sh" href="#' + id + 'b" transform="' + lt.sh + '"/><use class="fo-sh" href="#' + id + '" transform="' + lt.sh + '"/></g>',
        x, y, top: y - h * 1.03, cx: x + lean, rx: hw, perch, level, tw, cs: [x + lean * 0.4, y + 1.5, max(cw * 0.36, bw * 1.6)], h };
}

/* ---------- wildlife: small flat silhouettes, drawn in a 100-unit box, feet at (0,0), facing right ---------- */
const FAUNA = (() => {
    const E = (cx, cy, rx, ry, rot) => {
        const a = (rot || 0) * PI / 180, dx = cos(a) * rx, dy = sin(a) * rx, s = 'A' + rx + ' ' + ry + ' ' + (rot || 0) + ' 1 1 ';
        return 'M' + P(cx - dx, cy - dy) + s + P(cx + dx, cy + dy) + s + P(cx - dx, cy - dy) + 'Z';
    };
    const L = limb;
    let spikes = '';
    for (let i = 0; i < 10; i++) {
        const a = (172 - i * 14.5) * PI / 180, c = cos(a), s = sin(a), a1 = a + 0.13, a2 = a - 0.13;
        spikes += 'M' + P(-4 + cos(a1) * 27, -8 - sin(a1) * 22) + 'L' + P(-4 + c * 35, -8 - s * 29.5) + 'L' + P(-4 + cos(a2) * 27, -8 - sin(a2) * 22) + 'Z';
    }
    return {
        deer: { h: 118, tone: 'aw', size: 0.068,
            d: E(-4, -54, 30, 13.5, -3) + E(-25, -55, 14, 14) + E(17, -56, 13, 15) + L(18, -60, 31, -86, 11.5, 6.5, 3) + E(35, -90, 8.5, 5.5, 15) + L(36, -90, 48, -85, 7.5, 4, 0)
                + L(30, -93, 22, -101, 4.5, 1.2, 1.5) + L(33, -94, 31, -114, 2.2, 1, -3) + L(31.6, -104, 39, -111, 1.7, 0.8, 1) + L(31.2, -109, 25, -117, 1.5, 0.7, -1)
                + L(35, -94, 37, -112, 1.8, 0.9, 2) + L(36.4, -104, 43, -108, 1.4, 0.7, 1)
                + L(20, -48, 21, 0, 7.5, 3.5, -1) + L(12, -48, 9.5, 0, 7.5, 3.5, 1) + L(-24, -50, -20, 0, 10, 3.6, -4) + L(-31, -50, -33, 0, 10, 3.6, -3) + E(-38, -60, 4, 6.5, 25),
            acc: [['al', E(-38.6, -58.5, 2.8, 5, 25)]] },
        fox: { h: 78, tone: 'ar', size: 0.052,
            d: E(-6, -16, 16, 16) + E(2, -32, 12, 20, -14) + E(10, -56, 10, 8.5) + 'M12 -61L30 -52.5L13 -49Z' + 'M2 -60L3 -76L11 -64Z' + 'M10 -63L14 -78L19 -62Z'
                + L(9, -28, 11, 0, 7, 4, 0) + L(3, -26, 4, 0, 7, 4, 0) + L(-14, -8, -42, -11, 11, 14, 7) + E(-46, -12, 9, 7, -10),
            acc: [['al', E(-49, -12.5, 6, 5, -10) + E(8.5, -40, 4.2, 9, -12)]] },
        hare: { h: 82, tone: 'aw', size: 0.043,
            d: E(-5, -14, 15, 14) + E(3, -28, 10, 16, -15) + E(9, -47, 8.5, 7, -10) + L(6, -52, 0, -80, 5.5, 2.5, -2) + L(10, -53, 9, -82, 5.5, 2.5, 1.5)
                + L(9, -24, 11, 0, 5, 3.2, 0) + E(0, -3, 13, 3.5),
            acc: [['al', E(-20, -9, 5, 5)]] },
        hedgehog: { h: 38, tone: 'aw', size: 0.024,
            d: 'M-30 0Q-36 -27 -8 -31Q14 -32 25 -15L39 -5Q38 0 30 0Z' + spikes + E(-17, -1.5, 4.5, 3) + E(13, -1.5, 4.5, 3),
            acc: [['al', 'M22 -14L39 -5Q38 0 30 0L19 0Q26 -6 22 -14Z'], ['an', E(38.4, -4.6, 1.9, 1.9) + E(28, -9.5, 1.3, 1.3)]] },
        squirrel: { h: 60, tone: 'ar', size: 0.031,
            d: E(-1, -9, 11, 9.5) + E(2, -21, 8.5, 13, -12) + E(8, -37, 7.5, 6.5, -8) + 'M2.5 -41L1 -55L8.5 -43.5Z' + 'M7 -42L8.5 -51L11.5 -42Z' + L(5, -25, 13, -23, 4.5, 2.8, 1) + E(6, -1.8, 8, 2.4)
                + 'M-5 -3C-22 -2 -34 -14 -31 -30C-29 -42 -34 -52 -28 -60C-21 -66 -11 -60 -12 -47C-13 -37 -17 -30 -15 -22C-14 -15 -10 -11 -5 -10Z',
            acc: [['al', E(4.5, -19, 3.6, 8, -12)]] },
        robin: { h: 27, tone: 'aw', size: 0.024,
            d: E(0, -11, 10, 8.5, -18) + E(8, -20, 6, 5.6) + 'M13 -21.5L20 -19.5L13 -17.8Z' + L(-7, -9, -21, -4, 6.5, 3, 0) + L(1, -4, 1, 0, 1.3, 1.1, 0) + L(4.5, -4, 5, 0, 1.3, 1.1, 0),
            acc: [['ar', E(6, -13.5, 6, 6.5, -25)]] },
        owl: { h: 48, tone: 'aw', size: 0.04,
            d: E(0, -17, 11, 17) + E(0, -34, 12, 9.5) + 'M-11 -37L-12 -48L-4 -42Z' + 'M11 -37L4 -42L12 -48Z' + E(-4, -1, 3.5, 2) + E(4, -1, 3.5, 2),
            acc: [['al', E(-4.8, -34, 3.5, 3.5) + E(4.8, -34, 3.5, 3.5)], ['an', E(-4.8, -34, 1.6, 1.6) + E(4.8, -34, 1.6, 1.6) + 'M-1.6 -31.5L1.6 -31.5L0 -28Z']] },
        woodpecker: { h: 50, tone: 'an', size: 0.038,
            d: E(0, -22, 7.5, 14, 10) + E(3.5, -40, 6, 5.5) + 'M8 -42.5L21 -40L8 -37.5Z' + L(-3, -11, -7, 5, 6, 2.5, 0) + L(4, -18, 10, -16, 2.2, 1.4, 0) + L(3, -12, 9, -11, 2.2, 1.4, 0),
            acc: [['ar', E(2, -44.6, 5, 2.6, -10)], ['al', E(4.4, -38.4, 3.2, 1.6) + E(-1.5, -24, 2.2, 7, 10)]] },
        badger: { h: 33, tone: 'an', size: 0.03,
            d: E(-5, -18, 27, 13, -2) + E(-23, -16, 12, 13) + E(12, -18, 12, 12) + L(16, -19, 41, -10, 16, 5, -2) + E(17, -27.5, 3.2, 3.2)
                + L(-21, -8, -22, 0, 8, 6, 0) + L(-10, -7, -9, 0, 8, 6, 0) + L(8, -8, 9, 0, 8, 6, 0) + L(16, -8, 18, 0, 7.5, 6, 0) + L(-31, -18, -42, -12, 7, 3, 1),
            acc: [['al', L(20, -22.5, 40, -12, 4.5, 2.2, -1.5) + L(19, -14.5, 38, -8.5, 3.5, 1.8, 1)]] },
        eagle: { h: 104, tone: 'eg', size: 0.086,
            d: 'M0 -9.5Q3 -9 2.5 -4Q16 -11 40 -9L52 -4L45 -3.5L50 0L42 -0.5L45 3Q28 0 12 3L5 6L4 13L0 11L-4 13L-5 6L-12 3Q-28 0 -45 3L-42 -0.5L-50 0L-45 -3.5L-52 -4L-40 -9Q-16 -11 -2.5 -4Q-3 -9 0 -9.5Z',
            acc: [] }
    };
})();
/* how much each animal likes each part of the day: night, dawn, day, dusk */
const SUIT = { robin: [0, 1, 0.9, 0.4], squirrel: [0, 0.5, 1, 0.3], woodpecker: [0, 0.5, 1, 0.2], eagle: [0, 0.3, 1, 0.45], deer: [0.3, 1, 0.25, 1],
    hare: [0.5, 0.9, 0.4, 0.9], fox: [0.8, 0.7, 0.15, 1], hedgehog: [1, 0.3, 0, 0.7], owl: [1, 0.2, 0, 0.6], badger: [1, 0.2, 0, 0.6] };
const PARTS = ['night', 'dawn', 'day', 'dusk'];
function pickAnimals(list, part, seed, turn, level) {
    const pi = PARTS.indexOf(part), out = [];
    (list || []).forEach((nm) => {
        if (!SUIT[nm] || out.some((o) => o.nm === nm)) return;
        const s = SUIT[nm][pi];
        if (s < 0.25 || (nm === 'woodpecker' && level < 4)) return;
        out.push({ nm, s: s + rngFor(seed, 'fauna', nm, turn)() * 0.3 });
    });
    out.sort((a, b) => b.s - a.s);
    return out.slice(0, 3).map((o) => o.nm);
}
function animalMarkup(nm, x, y, U, flip, scale) {
    const f = FAUNA[nm], s = f.size * U / f.h * (scale || 1);
    let h = '<g class="fo-an" transform="translate(' + P(x, y) + ') scale(' + (flip ? -1 : 1) * Math.round(s * 1000) / 1000 + ' ' + Math.round(s * 1000) / 1000 + ')"><path class="fo-c-' + f.tone + '" d="' + f.d + '"/>';
    f.acc.forEach((a) => { h += '<path class="fo-c-' + a[0] + '" d="' + a[1] + '"/>'; });
    return { html: h + '</g>', w: 100 * s, h: f.h * s };
}

/* one animal as a standalone inline <svg> for badges and lists outside the scene.
   animalIcon: a silhouette in currentColor, its light markings cut out. animalSvg: in the day colours. */
const ABOX = { robin: [-23, -28, 46, 30], squirrel: [-37, -67, 56, 70], hedgehog: [-41, -39, 83, 43], fox: [-57, -80, 89, 82], deer: [-45, -119, 96, 121],
    owl: [-14, -50, 28, 53], hare: [-27, -84, 47, 87], woodpecker: [-10, -49, 33, 57], badger: [-45, -33, 89, 36], eagle: [-54, -11, 108, 27] };
let ICON_ID = 0;
function animalHead(nm, size) {
    const b = ABOX[nm] || [-56, -FAUNA[nm].h - 6, 112, FAUNA[nm].h + 22], px = Math.round(+size) || 24;
    return '<svg xmlns="http://www.w3.org/2000/svg" class="fo-animal" viewBox="' + b.join(' ') + '" width="' + px + '" height="' + px + '" aria-hidden="true" focusable="false">';
}
function animalIcon(nm, size) {
    const f = FAUNA[nm];
    if (!f) return '';
    const b = ABOX[nm], id = 'fo-ic' + (++ICON_ID);
    let cut = '', ink = '';
    f.acc.forEach((a) => { if (a[0] === 'an') ink += a[1]; else cut += '<path fill="' + (a[0] === 'al' && nm !== 'hedgehog' ? '#000' : '#6a6a6a') + '" d="' + a[1] + '"/>'; });
    if (!cut) return animalHead(nm, size) + '<path fill="currentColor" d="' + f.d + '"/></svg>';
    return animalHead(nm, size) + '<mask id="' + id + '" maskUnits="userSpaceOnUse" x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '"><rect x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + b[3] + '" fill="#fff"/>' + cut + '</mask>'
        + '<path fill="currentColor" mask="url(#' + id + ')" d="' + f.d + '"/>' + (ink ? '<path fill="currentColor" d="' + ink + '"/>' : '') + '</svg>';
}
function animalSvg(nm, size, tones) {
    const f = FAUNA[nm];
    if (!f) return '';
    const d = KEYS.day, t = Object.assign({ an: d.an, aw: d.aw, ar: d.ar, al: d.al }, tones || {});
    let h = animalHead(nm, size) + '<path fill="' + (t[f.tone] || t.an) + '" d="' + f.d + '"/>';
    f.acc.forEach((a) => { h += '<path fill="' + t[a[0]] + '" d="' + a[1] + '"/>'; });
    return h + '</svg>';
}
/* ---------- composition (fractions of the scene) ----------
   The grove stands in staggered rows on the ground plane, which runs to a vanishing point where the
   path enters the forest: the newest week is nearest, older weeks recede and shrink row by row, and
   weeks older than the grove holds become the edge of the forest itself. */
const XV = 0.6, YV = 0.625, YF = 0.80;       // vanishing point, and the y of the front row
const OAK_X = 0.38, OAK_S = 0.64;            // the hero oak: left of centre, in the middle distance
const GY = 0.655;                            // back edge of the clearing
/* Grove slots, newest week first: rows on the ground plane (scale s, y = YV + (YF - YV) * s) and the
   x of each tree in the row. Nothing stands in front of the oak's trunk or on the path; neighbours in
   a row keep at least 9 % of the width between their stems. */
const ROWS = [[1, [0.79, 0.14]], [0.84, [0.945, 0.665]], [0.7, [0.87, 0.035, 0.735]], [0.58, [0.7, 0.2, 0.905, 0.52]],
    [0.48, [0.8, 0.1, 0.68, 0.27, 0.92, 0.5]], [0.4, [0.74, 0.17, 0.87, 0.56]], [0.335, [0.67, 0.24, 0.9, 0.46, 0.81]]];
function groveSlots(seed) {
    const r = rngFor(seed, 'slots'), out = [];
    ROWS.forEach((row) => { row[1].forEach((x) => { const sj = row[0] * (1 + (r() - 0.5) * 0.04); out.push({ fx: x + (r() - 0.5) * 0.02 * sj, fy: YV + (YF - YV) * sj, s: sj }); }); });
    return out;
}
/* the path: centre and half width (fractions of the width) at depth t: 0 where it enters the forest, 1 at the bottom edge */
const pathC = (t) => 0.6 - 0.1 * t + 0.05 * sin(TAU * t);
const pathW = (t) => 0.006 + 0.07 * pow(t, 1.8);
function moonD(R, lit) {
    const rx = n1(R * abs(1 - 2 * lit));
    return 'M0 ' + n1(-R) + 'A' + n1(R) + ' ' + n1(R) + ' 0 0 1 0 ' + n1(R) + 'A' + rx + ' ' + n1(R) + ' 0 0 ' + (lit > 0.5 ? 1 : 0) + ' 0 ' + n1(-R) + 'Z';
}
const escAttr = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
/* a week key as a week number, so that an old week keeps its place in the forest edge while the list slides */
function weekNo(key, fallback) { const t = Date.parse(key); return isNaN(t) ? fallback : Math.round(t / 6048e5); }

/* ---------- the scene: all geometry for one size and one set of data ----------
   Returns a display list (back to front). A node is one <svg> layer { cls, box, html, style, attr }
   or a group { cls, box, kids }. All coordinates are scene pixels, so the same list serialises
   into the live layer stack and into the single SVG used for the PNG export. */
function buildScene(W, H, o, uid, sky) {
    const wide = W / H > 1.4, U = wide ? min(1.3 * H, 0.75 * W) : min(H, W * 1.3), k = U / 490, seed = o.seed;
    const nodes = [], hits = [];
    const id = (n) => 'fo' + uid + n;
    const stops = (st) => st.map((s) => '<stop offset="' + s[0] + '" class="fo-s-' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>').join('');
    const lg = (n, y1, y2, st) => '<linearGradient id="' + id(n) + '" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(y1) + '" x2="0" y2="' + n1(y2) + '">' + stops(st) + '</linearGradient>';
    const rg = (n, st) => '<radialGradient id="' + id(n) + '">' + stops(st) + '</radialGradient>';
    const url = (n) => 'fill="url(#' + id(n) + ')"';
    const pa = (cls, d, extra) => d ? '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/>' : '';
    const lt = lightFx(sky, U);
    lt.rimId = id('rim');
    const FX = (f) => W * (wide ? 0.5 + (f - 0.5) * 0.8 : f);          // a very wide scene keeps the grove in its middle

    /* --- far ridges: three profiles; the valley opens where the path leads the eye --- */
    const nz = [fbm(hashStr(seed + '|r1'), 3), fbm(hashStr(seed + '|r2'), 3), fbm(hashStr(seed + '|r3'), 3)];
    const valley = (x) => 1 - 0.5 * Math.exp(-pow((x / W - 0.62) / 0.19, 2));
    const peak = (v) => sstep(0.22, 0.8, v);
    const ridge = [
        (x) => H * (0.52 - 0.13 * peak(nz[0](x / W * 2.1 + 3.3)) * valley(x)),
        (x) => H * (0.545 - 0.09 * peak(nz[1](x / W * 3.2 + 7.1)) * (0.55 + 0.45 * valley(x))),
        (x) => H * (0.575 - 0.06 * nz[2](x / W * 4.6 + 1.7) * (0.75 + 0.25 * valley(x)))
    ];
    const skyline = (x) => min(ridge[0](x), ridge[1](x), ridge[2](x));
    const gy = (x) => H * (GY + 0.006 * sin(x / W * 5 + hashStr(String(seed)) % 7));

    /* --- sky bodies: where the sun and the moon stand for a given sky state --- */
    const MR = U * 0.027;
    const place = (bx, by) => {
        const x = W * (0.1 + 0.8 * clamp(bx, -0.15, 1.15)), yh = skyline(clamp(x, 0, W));
        return [x, yh - (by >= 0 ? pow(by, 0.75) : by * 1.6) * max(H * 0.1, yh - H * o.headroom)];
    };
    function skyAttrs(sk) {
        const sun = place(sk.sunX, sk.sunY), moon = place(sk.moonX, sk.moonY);
        return { sx: n1(sun[0]), sy: n1(sun[1]), sr: n1(U * (0.026 + 0.017 * (1 - sstep(0, 0.35, sk.sunY)))),
            hy: n1(skyline(clamp(sun[0], 0, W)) + H * 0.012), my: moon[1] / (H * 0.6),
            mt: 'translate(' + P(moon[0], moon[1]) + ')', md: moonD(MR, sk.moonLit),
            mr: 'rotate(' + n1(lerp(-32, 32, clamp(sk.moonX, 0, 1))) + ')' + (sk.moonWaxing ? '' : ' scale(-1 1)') };
    }

    /* --- sky layer --- */
    (() => {
        const a = skyAttrs(sky), rs = rngFor(seed, 'stars'), rc = rngFor(seed, 'clouds'), tw = [];
        let s = '<defs>' + lg('sky', 0, H * 0.6, [[0, 's0'], [0.26, 'sm'], [0.52, 's1'], [1, 's2']])
            + rg('sg', [[0, 'gl', 1], [0.12, 'gl', 0.94], [0.4, 'gl', 0.48], [0.72, 'gl', 0.13], [1, 'gl', 0]])
            + rg('hg', [[0, 'hg', 0.95], [0.5, 'hg', 0.35], [1, 'hg', 0]])
            + rg('mg', [[0, 'mo', 0.5], [0.3, 'mo', 0.15], [1, 'mo', 0]]) + '</defs>'
            + '<rect x="0" y="0" width="' + W + '" height="' + n1(H * 0.66) + '" ' + url('sky') + '/>'
            + '<ellipse class="fo-hglow" cx="' + a.sx + '" cy="' + a.hy + '" rx="' + n1(W * 0.8) + '" ry="' + n1(H * 0.2) + '" ' + url('hg') + '/>'
            + '<circle class="fo-sglow" cx="' + a.sx + '" cy="' + a.sy + '" r="' + n1(W * 0.38) + '" ' + url('sg') + '/>';
        /* stars: three sizes, thick overhead and gone well above the ridges, a few loose clusters */
        const sd = ['', '', ''], ns = Math.round(120 * W / 390), kr = max(0.85, Math.sqrt(k)), cl = [];
        for (let i = 0; i < 5; i++) cl.push([rs() * W, rs() * H * 0.2]);
        for (let i = 0; i < ns; i++) {
            const c = cl[i % 5], inC = i % 3 === 0, x = inC ? c[0] + (rs() - 0.5) * W * 0.2 : rs() * W, y = inC ? c[1] + (rs() - 0.5) * H * 0.09 : pow(rs(), 1.6) * H * 0.42, q = rs();
            if (y < 2 || x < 0 || x > W || y > skyline(x) - H * 0.12) continue;
            if (q > 0.95 && tw.length < 6 && y < H * o.headroom * 0.85) tw.push([x, y, 0.95 * kr]);
            else { const z = q < 0.7 ? 0 : q < 0.94 ? 1 : 2; sd[z] += dotAt(x, y, [0.4, 0.62, 0.9][z] * kr); }
        }
        /* a few thin streaks of cloud, each a couple of offset slivers; one runs out of the frame */
        let cd = '';
        for (let i = 0; i < 3; i++) {
            const w = W * ([0.2, 0.17, 0.22][i] + rc() * 0.02), cx = W * ([0.74, 0.2, 1.0][i] + (rc() - 0.5) * 0.08), cy = H * ([0.225, 0.3, 0.125][i] + rc() * 0.03), hh = H * (0.0058 + rc() * 0.0026), sh = w * (0.16 + rc() * 0.14) * (i % 2 ? -1 : 1);
            cd += leaf(cx - w / 2, cy, cx + w / 2, cy, hh) + leaf(cx - w * 0.34 + sh, cy - hh * 0.95, cx + w * 0.2 + sh, cy - hh * 0.95, hh * 0.8) + (i === 1 ? '' : leaf(cx - w * 0.12 - sh * 0.8, cy + hh * 1.05, cx + w * 0.3 - sh * 0.8, cy + hh * 1.05, hh * 0.55));
        }
        s += pa('fo-cloud fo-c-c1', cd) + '<g class="fo-stars fo-c-st">' + pa('fo-o6', sd[0]) + pa('fo-o8', sd[1]) + pa('', sd[2]) + '</g>'
            + '<g class="fo-moon" transform="' + a.mt + '"><circle class="fo-c-mk" r="' + n1(MR * 1.6) + '"/><circle r="' + n1(U * 0.13) + '" ' + url('mg') + '/><circle class="fo-c-mo" opacity=".07" r="' + n1(MR) + '"/><path class="fo-moonlit fo-c-mo" transform="' + a.mr + '" d="' + a.md + '"/></g>'
            + '<circle class="fo-sun fo-c-su" cx="' + a.sx + '" cy="' + a.sy + '" r="' + a.sr + '"/>';
        nodes.push({ cls: 'fo-l fo-sky', box: [0, 0, W, H * 0.66], html: s });
        nodes.push({ cls: 'fo-tws', kids: tw.map((t, i) => ({ cls: 'fo-tw', box: [t[0] - 3, t[1] - 3, 6, 6], style: 'animation-duration:' + (3.2 + i * 0.9) + 's;animation-delay:-' + (i * 1.7) + 's', html: '<path class="fo-c-st" d="' + dotAt(t[0], t[1], t[2]) + '"/>' })) });
    })();

    /* --- far ridges: a tree-line texture on top, each fading into mist at its foot; they bleach near the low sun --- */
    (() => {
        const r = rngFor(seed, 'ridges'), a = skyAttrs(sky);
        const tops = ridge.map((f) => { let m = H; for (let x = 0; x <= W; x += W / 24) m = min(m, f(x)); return m; });
        const line = (f, step, th, yb) => {
            let d = 'M' + P(-6, yb) + 'L' + P(-6, f(-6));
            for (let x = -6; x < W + 6;) {
                const st = step * (0.7 + r() * 0.7), y0 = f(x), y1 = f(x + st);
                if (th > 0) d += 'L' + P(x + st * (0.35 + r() * 0.3), min(y0, y1) - th * (0.3 + r() * 0.9));
                x += st; d += 'L' + P(x, y1);
            }
            return d + 'L' + P(W + 6, yb) + 'Z';
        };
        const yb = H * 0.67;
        const s = '<defs>' + lg('r1', tops[0], H * 0.55, [[0, 'r1'], [1, 'h1']]) + lg('r2', tops[1], H * 0.59, [[0, 'r2'], [1, 'h2']]) + lg('r3', tops[2], H * 0.625, [[0, 'r3'], [1, 'h3']])
            + rg('rgl', [[0, 'gl', 0.62], [0.5, 'gl', 0.26], [1, 'gl', 0]]) + '</defs>'
            + '<path ' + url('r1') + ' d="' + line(ridge[0], 7 * k, 0.9 * k, yb) + '"/>'
            + '<path ' + url('r2') + ' d="' + line(ridge[1], 3.6 * k, 2.6 * k, yb) + '"/>'
            + '<path ' + url('r3') + ' d="' + line(ridge[2], 4.4 * k, 5 * k, yb) + '"/>'
            + '<ellipse class="fo-rglow" cx="' + a.sx + '" cy="' + a.hy + '" rx="' + n1(W * 0.24) + '" ry="' + n1(H * 0.085) + '" ' + url('rgl') + '/>';
        nodes.push({ cls: 'fo-l fo-ridges', box: [0, tops[0] - 8 * k, W, yb - tops[0] + 8 * k], html: s });
    })();

    /* --- birds: a small flock that crosses now and then (rest pose: mid sky) --- */
    (() => {
        const r = rngFor(seed, 'birds'), bx = W * 0.5, by = H * 0.17, kids = [];
        for (let i = 0; i < 4; i++) {
            const x = bx + (i * 15 + r() * 8) * k, y = by + (r() - 0.5) * 22 * k - i * 3 * k, s = (0.75 + r() * 0.45) * k;
            const d = 'M' + P(x - 5 * s, y - 1 * s) + 'Q' + P(x - 2.4 * s, y - 3.6 * s) + ' ' + P(x, y) + 'Q' + P(x + 2.4 * s, y - 3.6 * s) + ' ' + P(x + 5 * s, y - 1 * s) + 'Q' + P(x + 2.4 * s, y - 2 * s) + ' ' + P(x, y + 1.3 * s) + 'Q' + P(x - 2.4 * s, y - 2 * s) + ' ' + P(x - 5 * s, y - 1 * s) + 'Z';
            kids.push({ cls: 'fo-bird', box: [x - 6 * s, y - 5 * s, 12 * s, 8 * s], style: 'animation-delay:-' + n1(r() * 0.6) + 's', html: '<path class="fo-c-bi" d="' + d + '"/>' });
        }
        nodes.push({ cls: 'fo-flock', box: [bx - 8 * k, by - 22 * k, 76 * k, 40 * k], style: '--x0:' + n1(-bx - 80 * k) + 'px;--x1:' + n1(W - bx + 30 * k) + 'px;--y1:' + n1(-H * 0.05) + 'px', kids });
    })();

    /* --- mist bands: a few soft ellipses on a strip wider than the scene, so it can drift --- */
    const mist = (cls, tag, yc, hh, n) => {
        const r = rngFor(seed, tag);
        let s = '<defs>' + rg(tag, [[0, 'mc', 1], [0.5, 'mc', 0.5], [1, 'mc', 0]]) + '</defs>';
        for (let i = 0; i < n; i++) s += '<ellipse cx="' + n1(W * (-0.2 + (i + r() * 0.8) * 1.4 / n)) + '" cy="' + n1(yc + (r() - 0.5) * hh * 0.3) + '" rx="' + n1(W * (0.26 + r() * 0.22)) + '" ry="' + n1(hh * (0.28 + r() * 0.2)) + '" ' + url(tag) + '/>';
        nodes.push({ cls: 'fo-mist ' + cls, box: [-0.25 * W, yc - hh / 2, 1.5 * W, hh], html: s });
    };
    mist('fo-mist-a', 'ma', H * 0.578, H * 0.12, 4);

    /* --- the forest: two walls of fused canopy, then the owner's own edge of it ---
       A wall is one silhouette: a continuous canopy mass with tree tops rising out of it (round oak crowns,
       flat pine parasols, a few cypress spires), one flat fill that fades into the mist at its foot. No stems. */
    const wk = o.weeks.slice().reverse();                    // newest first
    const total = max(o.weeks.length, o.totalWeeks || 0), slots = groveSlots(seed);
    const dens = clamp((total - MAX_GROVE) / 78, 0, 1);      // years of training close the forest in
    const notch = (xf) => Math.exp(-pow((xf - XV) / 0.05, 2));
    /* one tree top: foot at (x, yb), height h, standing in a canopy mass m high. kind 0 round, 1 parasol, 2 spire */
    const crest = (r, x, yb, h, kind, m) => {
        if (kind === 2) { const w = h * (0.15 + r() * 0.05); return flame(x, yb - m * 0.5, h - m * 0.5, w, (r() - 0.5) * w * 0.5, r); }
        if (kind === 1) { const cw = h * (1 + r() * 0.4), ch = max(h * 0.34, h - m + 1.5 * k); return dome(x + (r() - 0.5) * cw * 0.1, yb - h + ch, cw, ch * 1.12, 4 + floor(r() * 2), r, 0); }
        const ry = max(h * 0.3, (h - m) * 0.62), rx = ry * (1.05 + r() * 0.4);
        return cloud(x, yb - h + ry, rx, ry, 6 + floor(r() * 2), r, 0.42) + (r() < 0.5 ? cloud(x + rx * (r() < 0.5 ? -0.8 : 0.8), yb - h + ry * 1.55, rx * 0.62, ry * 0.62, 5, r, 0.42) : '');
    };
    (() => {
        const wall = (tag, yBase, mass, hMin, hMax, gap, nt, yb) => {
            const r = rngFor(seed, tag), und = fbm(hashStr(seed + '|' + tag), 2);
            const cut = (x) => 1 - (nt ? notch(x / W) : 0) * 0.18, mAt = (x) => mass * (0.7 + 0.6 * und(x / W * 3.1)) * cut(x);
            let yp = yBase(-8) - mAt(-8), d = 'M' + P(-8, yb) + 'L' + P(-8, yp), spire = false;
            for (let x = -8; x < W + 8;) {
                const st = (7 + r() * 9) * k, y0 = yBase(x + st) - mAt(x + st);
                d += 'Q' + P(x + st / 2, min(yp, y0) - (1.5 + r() * 3) * k) + ' ' + P(x + st, y0);
                x += st; yp = y0;
            }
            d += 'L' + P(W + 8, yb) + 'Z';
            for (let x = -6 * k + r() * gap; x < W + 6 * k; x += gap * (0.5 + r())) {
                const v = r(), u = 0.75 + 0.5 * und(x / W * 3.1), m = mAt(x), c = cut(x);
                let h = lerp(hMin, hMax, pow(r(), 1.5)) * u, kind = v < 0.45 ? 0 : v < 0.8 ? 1 : 2;
                if (spire && r() < 0.4) kind = 2;                                   // spires like company
                spire = kind === 2;
                if (kind === 2) h = m / c + H * (0.03 + r() * 0.02);
                if (c < 0.62) continue;
                d += crest(r, x, yBase(x), h, kind, m);
            }
            return d;
        };
        const m1 = wall('m1', (x) => gy(x) - H * 0.042, 0.04 * U, 0.05 * U, (0.08 + 0.016 * dens) * U, 13 * k, false, H * 0.69);
        const m2 = wall('m2', (x) => gy(x) - H * 0.003, (0.043 + 0.012 * dens) * U, 0.056 * U, (0.1 + 0.03 * dens) * U, (11 - 4 * dens) * k, true, H * 0.69);
        /* weeks that have left the grove: every three of them stand as one full-size tree in the edge of the forest,
           filling outward from behind the oak; then a second, taller rank between them */
        const G = floor(max(0, total - MAX_GROVE) / 3), known = o.weeks.length, base = weekNo(o.weeks.length ? o.weeks[0].key : '', 0);
        const XS = [0.38, 0.49, 0.27, 0.7, 0.165, 0.81, 0.06, 0.915, 0.985, 0.435, 0.325, 0.755, 0.215, 0.86, 0.11, 0.545, 0.95, 0.01];
        let ed = '';
        for (let g = 0; g < G; g++) {
            /* the three weeks of group g, counted from the first week ever: absolute week numbers 3g .. 3g+2 */
            let st = 0, kind = '';
            for (let j = 0; j < 3; j++) {
                const ai = 3 * g + j - (total - known), w = ai >= 0 ? o.weeks[ai] : null;      // weeks before the list starts are taken as grown
                if (!w) { if (st < 4) { st = 4; kind = speciesOf(seed, 'old' + g); } }
                else if (w.stage > st) { st = w.stage; kind = speciesOf(seed, w.key); }
            }
            if (st < 2) continue;
            const r = rngFor(seed, 'edge', g), rank = g < 9 ? 0 : g < 18 ? 1 : 2;
            const x = W * ((g < XS.length ? XS[g] : r()) + (r() - 0.5) * 0.03), c = 1 - notch(x / W) * 0.5;
            const h = U * (0.098 + r() * 0.034 + rank * 0.015) * (st === 4 ? 1 : st === 3 ? 0.84 : 0.66) * c, yb = gy(x) + (2 + rank * 2.5) * k, m = h * 0.56;
            if (c < 0.5) continue;
            ed += dome(x, yb - m * 0.25, h * 1.7, m * 1.2, 5, r, -m * 0.25) + crest(r, x, yb, h, kind === 'cypress' ? 2 : kind === 'pine' ? 1 : 0, m);
        }
        const s = '<defs>' + lg('m1', H * 0.55, H * 0.64, [[0, 'm1'], [0.3, 'm1'], [1, 'h4']]) + lg('m2', H * 0.555, H * 0.672, [[0, 'm2'], [0.45, 'm2'], [1, 'h5']])
            + lg('ed', H * 0.55, H * 0.675, [[0, 'ed'], [0.5, 'ed'], [1, 'h6']]) + '</defs>'
            + '<path ' + url('m1') + ' d="' + m1 + '"/><path ' + url('m2') + ' d="' + m2 + '"/>' + (ed ? '<path ' + url('ed') + ' d="' + ed + '"/>' : '');
        nodes.push({ cls: 'fo-l fo-mid', box: [0, H * 0.46, W, H * 0.23], html: s });
    })();
    mist('fo-mist-b', 'mb', H * 0.652, H * 0.07, 3);

    /* --- the clearing --- */
    const slotPx = (sl) => ({ x: FX(sl.fx), y: sl.fy * H, s: sl.s, band: sl.s >= 0.9 ? 0 : sl.s >= 0.64 ? 1 : sl.s >= 0.45 ? 2 : 3 });
    const oak = heroOak(FX(OAK_X), H * (YV + (YF - YV) * OAK_S), U, o.level, seed, id('ok'), lt);
    const trees = {}, items = [];
    let shade = oak.sh, contact = oak.cs ? ell(oak.cs[0], oak.cs[1], oak.cs[2], max(1.6, oak.cs[2] * 0.2)) : '', pool = null;
    wk.slice(0, MAX_GROVE).forEach((w, i) => {
        if (!slots[i]) return;
        const t = weekTree(w, slotPx(slots[i]), U, seed, id('t' + i), lt);
        t.slot = slots[i]; t.sway = i < 5 && t.stage >= 2; t.week = w; t.n = i;
        trees[w.key] = t; items.push(t);
        shade += t.sh;
        if (t.cs) contact += ell(t.cs[0], t.cs[1], t.cs[2], max(1.2, t.cs[2] * 0.22));
        if (w.current && !pool) pool = [t.x, t.y + 1, max(0.07 * U * t.s, t.rx * 2.4, 16 * k)];
        const hw = max(t.rx, 19 * k) + 2;
        hits.push({ type: 'week', key: w.key, x0: t.cx - hw, x1: t.cx + hw, y0: min(t.top - 5, t.y - 36 * k), y1: t.y + 9 * k, z: t.y });
    });
    if (!pool && o.level <= 2 && !items.length) pool = [oak.x, oak.y + 2, oak.rx * 3];
    const rock = (() => { const fy = YV + (YF - YV) * 0.86, td = (fy - GY) / (1 - GY); return [W * (pathC(td) + pathW(td) + 0.035), H * fy, 0.019 * U]; })();
    const seat = (x, y) => x > W * 0.25 && x < W * 0.75 && y > H * 0.84;                 // kept calm for the button
    const onPath = (x, y, pad) => { const td = (y / H - GY) / (1 - GY); return td > 0 && abs(x - pathC(min(td, 1)) * W) < pathW(td) * W + pad; };
    (() => {
        const r = rngFor(seed, 'meadow'), ph = (hashStr(String(seed)) % 628) / 100;
        let s = '<defs>' + lg('gg', H * GY, H, [[0, 'g1'], [0.72, 'g2'], [1, 'g3']])
            + lg('ts', H * GY, H * (GY + 0.034), [[0, 'ts', 1], [1, 'ts', 0]])
            + lg('w1', H * 0.708, H * 0.775, [[0, 'w1', 1], [0.25, 'w1', 0.8], [1, 'w1', 0]]) + lg('w2', H * 0.806, H * 0.875, [[0, 'w2', 1], [0.25, 'w2', 0.8], [1, 'w2', 0]])
            + lg('pg', H * GY, H, [[0, 'pb'], [0.4, 'pa'], [0.9, 'pn']]) + lg('st', H * 0.8, H, [[0, 'gs', 0], [1, 'gs', 0.45]])
            + rg('po', [[0, 'po', 0.9], [0.5, 'po', 0.4], [1, 'po', 0]])
            + '<linearGradient id="' + id('rim') + '" x1="' + (lt.sd > 0 ? 1 : 0) + '" y1="0" x2="' + (lt.sd > 0 ? 0.62 : 0.38) + '" y2="0"><stop offset="0" class="fo-s-rm"/><stop offset="1" class="fo-s-rm" stop-opacity="0"/></linearGradient></defs>';
        const roll = (f) => { let d = 'M' + P(-6, H + 2) + 'L' + P(-6, H * f(0)); for (let i = 1; i <= 6; i++) d += 'Q' + P(W * (i - 0.5) / 6, H * f((i - 0.5) / 6) * 2 - H * (f((i - 1) / 6) + f(i / 6)) / 2) + ' ' + P(W * i / 6 + (i === 6 ? 6 : 0), H * f(i / 6)); return d + 'L' + P(W + 6, H + 2) + 'Z'; };
        const sw1 = (u) => 0.722 + 0.009 * sin(u * 4.1 + ph) - 0.012 * u, sw2 = (u) => 0.822 - 0.012 * sin(u * PI) + 0.006 * sin(u * 7 + ph);
        s += '<path ' + url('gg') + ' d="' + roll((u) => GY + 0.006 * sin(u * 5 + hashStr(String(seed)) % 7)) + '"/>'
            + '<rect x="0" y="' + n1(H * GY - 2) + '" width="' + W + '" height="' + n1(H * 0.04) + '" ' + url('ts') + '/>'
            + '<path ' + url('w1') + ' d="' + roll(sw1) + '"/><path ' + url('w2') + ' d="' + roll(sw2) + '"/>'
            + '<ellipse class="fo-glade" cx="' + n1(W * 0.55) + '" cy="' + n1(H * 0.765) + '" rx="' + n1(W * 0.46) + '" ry="' + n1(H * 0.07) + '" ' + url('po') + '/>';
        /* the path: a worn track, each edge wandering on its own */
        const lp = [], rp = [];
        for (let i = 0; i <= 9; i++) {
            const td = pow(i / 9, 1.25) * 1.04, c = pathC(min(td, 1)), hw = pathW(td), wob = min(1, td * 4) * 0.012, y = H * (GY + (1 - GY) * td) - 1;
            lp.push([W * (c - hw + (r() - 0.5) * wob), y]); rp.push([W * (c + hw + (r() - 0.5) * wob), y]);
        }
        const thru = (q) => { let d = ''; for (let i = 0; i < q.length - 1; i++) { const a = q[max(0, i - 1)], b = q[i], c = q[i + 1], e = q[min(q.length - 1, i + 2)]; d += 'C' + P(b[0] + (c[0] - a[0]) * 0.16, b[1] + (c[1] - a[1]) * 0.16) + ' ' + P(c[0] - (e[0] - b[0]) * 0.16, c[1] - (e[1] - b[1]) * 0.16) + ' ' + P(c[0], c[1]); } return d; };
        rp.reverse();
        s += '<path ' + url('pg') + ' d="M' + P(lp[0][0], lp[0][1]) + thru(lp) + 'L' + P(rp[0][0], rp[0][1]) + thru(rp) + 'Z"/>';
        /* grass: clumps on the crests of the swells and along the path, never an even sprinkle */
        let tf = '', flo = '', fl2 = '';
        const clump = (cx, cy, n, sx, sy) => {
            for (let i = 0; i < n; i++) {
                const x = cx + (r() - 0.5) * sx, y = cy + (r() - 0.5) * sy, sc = lerp(0.4, 1.25, clamp((y / H - GY) / (1 - GY), 0, 1)) * k;
                if (!seat(x, y) && !onPath(x, y, -2 * k)) tf += tuft(x, y, sc, r);
            }
        };
        [[0.2, sw1(0.2) + 0.004], [0.86, sw1(0.86) + 0.006], [0.07, sw2(0.07) + 0.008], [0.9, sw2(0.9) + 0.012]].forEach((c) => clump(W * c[0], H * c[1], 5 + floor(r() * 4), W * 0.2, H * 0.014));
        for (let i = 0; i < 7; i++) {                        // tufts that lean over the edges of the path
            const td = 0.1 + 0.68 * (i + r() * 0.6) / 7, sd = i % 2 ? 1 : -1, x = W * (pathC(td) + sd * (pathW(td) + 0.004)), y = H * (GY + (1 - GY) * td), sc = lerp(0.4, 1.2, td) * k;
            if (!seat(x, y)) tf += tuft(x, y, sc, r);
        }
        [[0.14, 0.2], [0.9, 0.3], [0.33, 0.5]].forEach((dv, j) => {                      // wild flowers grow in drifts
            const td = dv[1] + (r() - 0.5) * 0.06, cx = (dv[0] + (r() - 0.5) * 0.05) * W, cy = H * (GY + (1 - GY) * td), sc = lerp(0.45, 1.15, td) * k, n = 8 + floor(r() * 5);
            for (let i = 0; i < n; i++) {
                const x = cx + (r() - 0.5) * 58 * sc, y = cy + (r() - 0.5) * 13 * sc, rad = (0.7 + r() * 0.5) * max(0.8, sc);
                if (onPath(x, y, 3 * k) || seat(x, y)) continue;
                if ((i + j) % 3 === 0) fl2 += dotAt(x, y, rad); else flo += dotAt(x, y, rad);
            }
        });
        s += pa('fo-c-gt fo-o8', tf) + pa('fo-c-fw', flo) + pa('fo-c-bk', fl2)
            + pa('fo-c-rk', cap(rock[0], rock[1], rock[2], rock[2] * 0.82, rock[2] * 0.16) + cap(rock[0] + rock[2] * 1.25, rock[1] + rock[2] * 0.15, rock[2] * 0.5, rock[2] * 0.4, rock[2] * 0.1))
            + pa('fo-c-rl fo-o6 fo-sunl', cap(rock[0] - rock[2] * 0.22, rock[1] - rock[2] * 0.3, rock[2] * 0.6, rock[2] * 0.46, rock[2] * 0.14)) + pa('fo-c-rl fo-o6 fo-sunr', cap(rock[0] + rock[2] * 0.22, rock[1] - rock[2] * 0.3, rock[2] * 0.6, rock[2] * 0.46, rock[2] * 0.14));
        if (pool) s += '<ellipse class="fo-pool" cx="' + n1(pool[0]) + '" cy="' + n1(pool[1]) + '" rx="' + n1(pool[2]) + '" ry="' + n1(pool[2] * 0.27) + '" ' + url('po') + '/>';
        s += pa('fo-cs fo-c-sh', contact) + '<g class="fo-shade fo-c-sh">' + shade + '</g>';
        /* from a year and a half on, the forest comes forward down both sides of the clearing */
        const order = items.filter((t) => !t.sway).concat([oak]);
        if (total >= 78) {
            [[-0.012, 0.735, 78], [0.075, 0.716, 88], [1.012, 0.733, 82], [0.93, 0.713, 94], [0.15, 0.694, 100], [0.865, 0.692, 100]].forEach((wg, i) => {
                if (total < wg[2]) return;
                const rw = rngFor(seed, 'wing', i), x = W * wg[0], y = H * wg[1], h = TREE_H * U * (wg[1] - YV) / (YF - YV) * (1.12 + rw() * 0.2), v = rw(), m = h * 0.6;
                const d = dome(x, y - m * 0.3, h * 1.5, m * 1.15, 5, rw, -m * 0.3) + crest(rw, x, y, h, v < 0.5 ? 0 : v < 0.8 ? 1 : 2, m);
                order.push({ y: y - 1, top: y - h, html: '<defs>' + lg('wg' + i, y - h, y + 2 * k, [[0, 'ew'], [0.55, 'ew'], [1, 'ew', 0]]) + '</defs><path ' + url('wg' + i) + ' d="' + d + '"/>' });
            });
        }
        /* the grove, far to near; the nearest few become their own layers so they can sway */
        order.sort((a, b) => a.y - b.y);
        let top = H * 0.6;
        order.forEach((t) => { s += t === oak || !t.key ? t.html : t.html.replace('<g ', '<g data-k="' + escAttr(t.key) + '" '); top = min(top, t.top - 10 * k); });
        /* the seat: the near ground sinks into shade, then the two dark banks (they do not mirror each other) */
        s += '<rect x="0" y="' + n1(H * 0.8) + '" width="' + W + '" height="' + n1(H * 0.2 + 2) + '" ' + url('st') + '/>'
            + pa('fo-c-f2', 'M' + P(-4, H + 2) + 'L' + P(-4, H * 0.808) + 'Q' + P(W * 0.07, H * 0.796) + ' ' + P(W * 0.125, H * 0.87) + 'Q' + P(W * 0.165, H * 0.94) + ' ' + P(W * 0.215, H + 2) + 'Z'
            + 'M' + P(W * 0.755, H + 2) + 'Q' + P(W * 0.8, H * 0.94) + ' ' + P(W * 0.875, H * 0.898) + 'Q' + P(W * 0.945, H * 0.868) + ' ' + P(W + 4, H * 0.884) + 'L' + P(W + 4, H + 2) + 'Z');
        top = max(0, top);
        nodes.push({ cls: 'fo-l fo-front', box: [0, top, W, H - top], html: s });
    })();
    nodes.push({ cls: 'fo-fauna', fauna: true, kids: [] });
    items.filter((t) => t.sway).sort((a, b) => a.y - b.y).forEach((t, i) => {
        const padX = t.rx * 0.3 + 8 * k, bx = min(t.cx - t.rx, t.x) - padX, bw = max(t.cx + t.rx, t.x) + padX - bx, by = t.top - t.h * 0.12 - 6 * k, bh = t.y + 6 * k - by;
        nodes.push({ cls: 'fo-sway', box: [bx, by, bw, bh], attr: 'data-k="' + escAttr(t.key) + '"', html: t.html,
            style: 'transform-origin:' + n1((t.x - bx) / bw * 100) + '% ' + n1((t.y - by) / bh * 100) + '%;animation-duration:' + (6.5 + i * 1.3) + 's;animation-delay:-' + (i * 2.3) + 's' });
    });
    mist('fo-mist-c', 'mc', H * 0.674, H * 0.05, 3);

    /* --- foreground: tall grasses and umbels on the left bank, ferns and a rock on the right --- */
    (() => {
        const r = rngFor(seed, 'front');
        const umbel = (x0, len, ang, m) => {                 // an umbel on its rays
            const y0 = H * 1.0, x1 = x0 + sin(ang) * len, y1 = y0 - cos(ang) * len, jx = lerp(x0, x1, 0.82), jy = lerp(y0, y1, 0.82);
            return limb(x0, y0, x1, y1, 2 * k, 1.1 * k, m * len * 0.05) + cap(x1, y1 + 1 * k, 4.6 * k, 2.4 * k, 0.5 * k)
                + limb(jx, jy, x1 - 7 * k, y1 + 2.6 * k, 1.1 * k, 0.8 * k, 0) + cap(x1 - 7 * k, y1 + 3 * k, 3.2 * k, 1.7 * k, 0.4 * k)
                + limb(jx, jy, x1 + 7.4 * k, y1 + 2 * k, 1.1 * k, 0.8 * k, 0) + cap(x1 + 7.4 * k, y1 + 2.4 * k, 3.4 * k, 1.8 * k, 0.4 * k);
        };
        const ear = (x0, len, a, m) => {                     // a grass stalk bowing under its seed head
            const y0 = H * 1.0, x1 = x0 + sin(a) * len, y1 = y0 - cos(a) * len, hl = 11 * k;
            return blade(x0, y0, len, a, 2.2 * k, m * 5 * k) + leaf(x1 - sin(a) * 1.5 * k, y1 + cos(a) * 1.5 * k, x1 + sin(a + m * 0.75) * hl, y1 - cos(a + m * 0.75) * hl, 2.3 * k);
        };
        /* left: five or six tall blades at three heights, two umbels standing high */
        let lb = cloud(W * 0.015, H * 0.975, W * 0.085, H * 0.05, 7, r, 0.4) + cloud(W * 0.13, H * 1.0, W * 0.065, H * 0.032, 6, r, 0.4), lf = '';
        [[0.008, 0.3, -0.12], [0.04, 0.2, 0.16], [0.07, 0.25, 0.02], [0.11, 0.14, 0.5], [0.14, 0.18, 0.34], [0.18, 0.1, 0.62]].forEach((b, i) => {
            const d = blade(W * b[0], H * 0.995, U * b[1] * (0.92 + r() * 0.16), b[2] + (r() - 0.5) * 0.12, 3.6 * k, (r() - 0.2) * 8 * k);
            if (i % 2) lb += d; else lf += d;
        });
        lf += umbel(W * 0.03, H * 0.31 * (0.96 + r() * 0.05), 0.0 + r() * 0.04, 1) + umbel(W * 0.085, H * 0.215 * (0.95 + r() * 0.08), -0.1 + r() * 0.05, 1)
            + ear(W * 0.165, U * 0.105, 0.46, 1) + cloud(W * -0.01, H * 1.0, W * 0.07, H * 0.04, 6, r, 0.4) + cloud(W * 0.09, H * 1.012, W * 0.06, H * 0.026, 5, r, 0.4);
        nodes.push({ cls: 'fo-fern fo-fern-l', box: [-W * 0.03, H * 0.64, W * 0.36, H * 0.37], html: pa('fo-c-f2', lb) + pa('fo-c-f1', lf) });
        /* right: three fern fronds, one umbel, a rock */
        const rx = W * 0.91, ry = H * 0.965;
        let rb = cloud(W * 0.97, H * 0.992, W * 0.085, H * 0.036, 6, r, 0.4) + frond(W * 0.9, H * 1.0, U * 0.15, -0.72, U * 0.03), rf = '';
        rf += frond(W * 0.955, H * 1.0, U * 0.175, -0.28, U * 0.025) + frond(W * 0.99, H * 1.0, U * 0.13, 0.12, -U * 0.02) + umbel(W * 0.855, U * 0.15 * (0.95 + r() * 0.1), -0.2 - r() * 0.06, -1)
            + ear(W * 0.8, U * 0.085, -0.5, -1) + cloud(W * 1.0, H * 1.008, W * 0.06, H * 0.03, 5, r, 0.4);
        nodes.push({ cls: 'fo-l fo-rockf', box: [W * 0.8, H * 0.9, W * 0.2, H * 0.1], html: pa('fo-c-f2', cap(rx, ry + 6 * k, 15 * k, 12 * k, 2 * k) + cap(rx + 17 * k, ry + 8 * k, 8 * k, 6 * k, 1 * k)) + pa('fo-c-rk fo-o25', cap(rx - 3 * k, ry + 1 * k, 9 * k, 6.5 * k, 2 * k)) });
        nodes.push({ cls: 'fo-fern fo-fern-r', box: [W * 0.68, H * 0.74, W * 0.35, H * 0.27], html: pa('fo-c-f2', rb) + pa('fo-c-f1', rf) });
    })();

    /* --- sprites: fireflies, motes over the newest tree, a falling leaf, the eagle --- */
    (() => {
        const r = rngFor(seed, 'fire'), kids = [], home = pool ? [pool[0], pool[1]] : [oak.x + oak.rx, oak.y];
        const oy = oak.level >= 3 ? oak.y - (oak.y - oak.top) * 0.3 : oak.y - 14 * k;
        let defs = '<defs>' + rg('ffg', [[0, 'ff', 0.25], [1, 'ff', 0]]) + '</defs>';
        for (let i = 0; i < 7; i++) {                        // fireflies keep to the oak and to the newest tree
            const near = i < 4, cx = near ? oak.x : home[0], cy = near ? oy : home[1] - 26 * k, sp = near ? max(oak.rx * 1.5, 46 * k) : 44 * k;
            let x = clamp(cx + (r() - 0.5) * 2 * sp, W * 0.04, W * 0.96), y = clamp(cy + (r() - 0.5) * 70 * k, H * 0.6, H * 0.83);
            const q = 7 * k, v = () => n1((r() - 0.5) * 30 * k) + 'px';
            kids.push({ cls: 'fo-ff', box: [x - q, y - q, q * 2, q * 2], style: '--ax:' + v() + ';--ay:' + v() + ';--bx:' + v() + ';--by:' + v() + ';--cx:' + v() + ';--cy:' + v() + ';animation-duration:' + n1(11 + r() * 9) + 's;animation-delay:-' + n1(r() * 12) + 's',
                kids: [{ cls: 'fo-ffi', box: [x - q, y - q, q * 2, q * 2], style: 'animation-duration:' + n1(3.4 + r() * 3.2) + 's;animation-delay:-' + n1(r() * 5) + 's',
                    html: (i ? '' : defs) + '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(6 * k) + '" ' + url('ffg') + '/><circle class="fo-c-ff" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(1.2 * k) + '"/>' }] });
        }
        nodes.push({ cls: 'fo-ffs', kids });
        if (pool) {                                          // three pale motes rise over the newest tree (full motion only)
            const mk = [];
            for (let i = 0; i < 3; i++) {
                const x = pool[0] + (i - 1) * pool[2] * 0.42 + (r() - 0.5) * 6 * k, y = pool[1] - (6 + r() * 8) * k, q = 4 * k;
                mk.push({ cls: 'fo-mote', box: [x - q, y - q, q * 2, q * 2], style: '--my:' + n1(-(34 + r() * 16) * k) + 'px;--mx:' + n1((r() - 0.5) * 12 * k) + 'px;animation-delay:-' + n1(i * 2 + r()) + 's', html: '<circle class="fo-c-po" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(1.25 * k) + '"/>' });
            }
            nodes.push({ cls: 'fo-motes', kids: mk });
        }
        const lv = [];
        for (let i = 0; i < 2; i++) {
            const x = oak.cx + (i ? 0.3 : -0.2) * oak.rx + W * 0.02, y = oak.level >= 3 ? oak.top + (oak.y - oak.top) * 0.45 : H * 0.5, q = 5 * k;
            lv.push({ cls: 'fo-leaf', box: [x - q, y - q, q * 2, q * 2], style: '--lx:' + n1((i ? 46 : -38) * k) + 'px;--ly:' + n1(oak.y - y + 6 * k) + 'px;animation-duration:' + (13 + i * 5) + 's;animation-delay:-' + (i * 7) + 's',
                html: '<path class="fo-c-oa" d="' + leaf(x - 3.4 * k, y + 1 * k, x + 3.4 * k, y - 1 * k, 1.9 * k) + '"/>' });
        }
        nodes.push({ cls: 'fo-leaves', kids: lv });
        if (o.wildlife.indexOf('eagle') >= 0) {
            const ex = W * 0.7, ey = H * 0.2, m = animalMarkup('eagle', ex, ey, U, false, 0.6);
            nodes.push({ cls: 'fo-eagle', box: [ex - m.w * 0.6, ey - m.w * 0.3, m.w * 1.2, m.w * 0.6], style: '--ex:' + n1(-W * 0.16) + 'px;--ey:' + n1(H * 0.035) + 'px', kids: [{ cls: 'fo-eagle-i', box: [ex - m.w * 0.6, ey - m.w * 0.3, m.w * 1.2, m.w * 0.6], html: m.html }] });
            hits.push({ type: 'animal', key: 'eagle', x0: ex - 26 * k, x1: ex + 26 * k, y0: ey - 22 * k, y1: ey + 22 * k, z: 3000, only: 'eagle' });
        }
    })();

    /* --- tap targets for the oak --- */
    if (oak.level >= 3) {
        hits.push({ type: 'oak', key: 'oak', x0: oak.cx - oak.rx, x1: oak.cx + oak.rx, y0: oak.top, y1: oak.y - (oak.y - oak.top) * 0.3, z: oak.y });
        hits.push({ type: 'oak', key: 'oak', x0: oak.x - max(22 * k, oak.tw * 1.6), x1: oak.x + max(22 * k, oak.tw * 1.6), y0: oak.top, y1: oak.y + 9 * k, z: oak.y });
    } else hits.push({ type: 'oak', key: 'oak', x0: oak.x - 30 * k, x1: oak.x + 30 * k, y0: oak.y - 44 * k, y1: oak.y + 12 * k, z: oak.y });

    /* --- wildlife: where each animal lives; the layer is refilled when the time of day changes the cast --- */
    function fauna(shown) {
        const SPOT = { A: [0.275, 0.803], B: [0.66, 0.822], C: [0.487, 0.766] }, WANT = { deer: 'CA', fox: 'CBA', hare: 'ABC', hedgehog: 'BA', badger: 'ABC' };
        const used = {}, fh = [];
        let s = '', x0 = W, y0 = H, x1 = 0, y1 = 0, branchUsed = false;
        shown.forEach((nm) => {
            let x, y, flip = false, sc = 1;
            if (nm === 'eagle') return;
            if (WANT[nm]) {
                const sp = WANT[nm].split('').filter((c) => !used[c])[0];
                if (!sp) return;
                used[sp] = 1; x = FX(SPOT[sp][0]); y = SPOT[sp][1] * H; sc = sp === 'C' ? 0.9 : 1;
                flip = sp === 'B' || (nm === 'deer' && sp === 'C');
            } else if (nm === 'squirrel') { x = oak.perch.ground[0]; y = oak.perch.ground[1]; }
            else if (nm === 'woodpecker') { x = oak.perch.trunk[0] - FAUNA.woodpecker.size * U * 0.42; y = oak.perch.trunk[1]; }
            else {                                           // robin and owl like a perch
                const br = oak.perch.branch;
                if (br && !branchUsed) { branchUsed = true; x = br[0]; y = br[1]; flip = nm === 'robin'; }
                else if (br && nm === 'robin') { x = br[0] + oak.rx * 0.22; y = br[1] - (oak.y - br[1]) * 0.08; }
                else if (nm === 'robin' && oak.perch.robin) { x = oak.perch.robin[0]; y = oak.perch.robin[1]; flip = true; }
                else { x = rock[0] - rock[2] * 0.1; y = rock[1] - rock[2] * 0.8; }
            }
            const m = animalMarkup(nm, x, y, U, flip, sc);
            s += m.html;
            const hw = max(m.w * 0.6, 20 * k), hh = max(m.h, 34 * k);
            fh.push({ type: 'animal', key: nm, x0: x - hw, x1: x + hw, y0: y - hh - 4 * k, y1: y + 8 * k, z: 2000 + y });
            x0 = min(x0, x - m.w * 0.8 - 4); x1 = max(x1, x + m.w * 0.8 + 4); y0 = min(y0, y - m.h - 6); y1 = max(y1, y + m.h * 0.3 + 6);
        });
        return { node: s ? { cls: 'fo-l fo-fauna-l', box: [x0, y0, x1 - x0, y1 - y0], html: s } : null, hits: fh };
    }
    /* one week-tree redrawn at another stage (the two pictures of a growth animation); sfx keeps its ids apart */
    function treeAt(key, stage, sfx) {
        const t = trees[key];
        return t ? weekTree(Object.assign({}, t.week, { stage }), slotPx(t.slot), U, seed, id('t' + t.n + sfx), lt) : null;
    }
    return { W, H, U, nodes, hits, trees, oak, fauna, treeAt, skyAttrs, lt, skyY: H * 0.5 };
}

/* ---------- display list -> markup ---------- */
const pct = (v) => Math.round(v * 100000) / 1000 + '%';
function liveNode(nd, W, H, pb) {
    const b = nd.box || [0, 0, W, H], q = pb || [0, 0, W, H];
    const pos = 'left:' + pct((b[0] - q[0]) / q[2]) + ';top:' + pct((b[1] - q[1]) / q[3]) + ';width:' + pct(b[2] / q[2]) + ';height:' + pct(b[3] / q[3]) + (nd.style ? ';' + nd.style : '');
    if (nd.kids) return '<div class="fo-g ' + nd.cls + '" style="' + pos + '">' + nd.kids.map((kd) => liveNode(kd, W, H, b)).join('') + '</div>';
    return '<svg class="' + nd.cls + '" ' + (nd.attr ? nd.attr + ' ' : '') + 'viewBox="' + n1(b[0]) + ' ' + n1(b[1]) + ' ' + n1(b[2]) + ' ' + n1(b[3]) + '" preserveAspectRatio="none" focusable="false" aria-hidden="true" style="' + pos + '">' + nd.html + '</svg>';
}
function stillNode(nd, faunaNode) {
    if (nd.fauna) return faunaNode ? '<g class="fo-fauna-l">' + faunaNode.html + '</g>' : '';
    return '<g class="' + nd.cls + '">' + (nd.kids ? nd.kids.map((kd) => stillNode(kd)).join('') : nd.html) + '</g>';
}

/* ---------- every colour and every time-dependent opacity, as one stylesheet ---------- */
function paletteCss(sc, pal, sky, U, season, shown, moonY) {
    const hx = pal.hex, a = pal.a, r3 = (v) => Math.round(v * 1000) / 1000, L = lightOf(sky);
    let s = sc + ' .fo-c-mk{fill:' + labHex(skyAt(pal.lab, clamp(moonY || 0, 0, 1))) + '}';
    Object.keys(hx).forEach((n) => { s += sc + ' .fo-c-' + n + '{fill:' + hx[n] + '}' + sc + ' .fo-s-' + n + '{stop-color:' + hx[n] + '}'; });
    const night = sstep(2, -11, sky.alt), star = sstep(-3.5, -11, sky.alt), fire = sstep(-3, -9, sky.alt), bird = sstep(-1, 5, sky.alt);
    const op = (cls, v) => { s += sc + ' ' + cls + '{opacity:' + r3(clamp(v, 0, 1)) + '}'; };
    const show = (cls, v, on) => { s += sc + ' ' + cls + (v > 0.03 && on !== false ? '{opacity:' + r3(min(1, v)) + '}' : '{display:none}'); };
    op('.fo-o25', 0.25); op('.fo-o3', 0.3); op('.fo-o4', 0.4); op('.fo-o6', 0.6); op('.fo-o8', 0.8);
    op('.fo-mist', a.mist); op('.fo-mist-c', a.mist * 0.22);
    op('.fo-sglow', a.glow); op('.fo-hglow', a.hz * (1 - sstep(-14, -27, sky.alt))); op('.fo-cloud', a.cloud);
    op('.fo-rglow', a.glow * (1 - sstep(6, 24, sky.alt)) * sstep(-10, -1, sky.alt));
    op('.fo-shade', a.shade * L.k); op('.fo-cs', a.shade * (0.75 - 0.3 * L.k)); op('.fo-pool', a.pool); op('.fo-glade', a.pool * 0.3); op('.fo-rim', a.rim);
    s += sc + (L.x >= 0 ? ' .fo-sunl' : ' .fo-sunr') + '{display:none}';
    op('.fo-stars', star); op('.fo-sun', sstep(-7, -2.5, sky.alt));
    op('.fo-moon', sky.moonY > -0.06 ? 0.12 + 0.88 * sstep(0.1, 0.8, night) : 0);
    show('.fo-tws', star, star > 0.45); show('.fo-ffs', fire * 0.95); show('.fo-flock', bird * 0.85);
    show('.fo-leaves', 1, season === 'autumn'); show('.fo-aut', 0.42, season === 'autumn'); show('.fo-eagle', 1, shown.indexOf('eagle') >= 0);
    return { css: s };
}

/* ---------- mount ---------- */
const SEASONS = ['evergreen', 'spring', 'summer', 'autumn', 'winter'];
let UID = 0;
function normalise(p, prev) {
    const o = prev || { seed: 1, level: 0, weeks: [], wildlife: [], season: 'evergreen', motion: null, sky: null, hour: null, onTap: null, headroom: 0.19, totalWeeks: 0 };
    if (!p) return o;
    if ('seed' in p) o.seed = p.seed == null ? 1 : p.seed;
    if ('level' in p) o.level = clamp(Math.round(+p.level || 0), 0, 9);
    if ('weeks' in p) o.weeks = (p.weeks || []).filter(Boolean).map((w, i) => ({ key: String(w.key != null ? w.key : i), stage: clamp(Math.round(+w.stage || 0), 0, 4), full: !!w.full, bloom: max(0, w.bloom | 0), current: !!w.current }));
    if ('wildlife' in p) o.wildlife = (p.wildlife || []).filter((n) => !!FAUNA[n]);
    if ('season' in p) o.season = SEASONS.indexOf(p.season) >= 0 ? p.season : 'evergreen';
    if ('motion' in p) o.motion = p.motion;
    if ('sky' in p) o.sky = p.sky || null;
    if ('hour' in p) o.hour = p.hour;
    if ('onTap' in p) o.onTap = typeof p.onTap === 'function' ? p.onTap : null;
    if ('totalWeeks' in p) o.totalWeeks = max(0, Math.round(+p.totalWeeks || 0));
    if ('headroom' in p) o.headroom = p.headroom == null || isNaN(p.headroom) ? 0.19 : clamp(+p.headroom, 0.04, 0.4);
    return o;
}
function mount(host, opts) {
    if (!host || host.nodeType !== 1) throw new Error('Forest.mount needs a host element');
    const uid = ++UID, scopeCls = 'fo-i' + uid, scope = '.' + scopeCls;
    const o = normalise(opts || {}, null);
    const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    let scene = null, sky = null, pal = null, part = '', shown = [], faunaHits = [], alive = true;
    let W = 0, H = 0, sig = '', builds = 0, geomMs = 0, buildMs = 0, resizeT = 0, growT = 0, growEl = null, growDone = null, seen = true;
    let elSun, elGlow, elHz, elRg, elMoon, elLit, elFauna;

    host.classList.add('fo-scene', scopeCls);
    let sized = false;
    if (!host.getAttribute('role')) host.setAttribute('role', 'img');
    if (!host.getAttribute('aria-label')) host.setAttribute('aria-label', 'Your forest');
    host.textContent = '';
    const styleEl = document.createElement('style'), stage = document.createElement('div');
    stage.className = 'fo-stage';
    host.appendChild(styleEl); host.appendChild(stage);

    const motion = () => (o.motion === 'off' || o.motion === 'reduced' || o.motion === 'full') ? o.motion : (mq && mq.matches ? 'reduced' : 'full');
    const turn = () => (o.weeks.length ? o.weeks[o.weeks.length - 1].key : '') + '|' + part;
    const signature = () => o.seed + '|' + o.level + '|' + (o.wildlife.indexOf('eagle') >= 0 ? 1 : 0) + '|' + W + 'x' + H + '|' + o.totalWeeks + '|' + o.weeks.map((w) => w.key + ':' + w.stage + (w.full ? 'f' : '') + w.bloom + (w.current ? 'c' : '')).join(',');
    function measure() {
        if (!sized && host.getClientRects().length) {        // first time on screen: a host the page has not sized gets the default height
            sized = true;
            if (host.clientHeight < 2) host.classList.add('fo-auto');
        }
        W = Math.round(host.clientWidth) || W || 390; H = Math.round(host.clientHeight) || H || 490;   // hidden or detached: keep the last size
    }
    function applyMotion() {
        const m = motion();
        host.classList.toggle('fo-m-full', m === 'full'); host.classList.toggle('fo-m-reduced', m === 'reduced'); host.classList.toggle('fo-m-off', m === 'off');
        host.classList.toggle('fo-paused', document.hidden || !seen);
    }
    function paint() {
        pal = paletteAt(sky, o.season);
        styleEl.textContent = paletteCss(scope, pal, sky, scene.U, o.season, shown, scene.skyAttrs(sky).my).css;
        const hx = pal.hex, dark = pal.lab.g3[0] < 0.62;
        ctl.palette = { skyTop: hx.s0, skyBottom: hx.s2, horizon: labHex(mix(pal.lab.s2, pal.lab.mi, 0.5)), ambient: hx.li, ground: hx.g3,
            ink: labHex(dark ? mix(hexLab('#ffffff'), pal.lab.li, 0.18) : lch(pal.lab.f1, -0.06, 0.8, 0)) };
    }
    function castFauna() {
        const f = scene.fauna(shown);
        faunaHits = f.hits;
        if (elFauna) elFauna.innerHTML = f.node ? liveNode(f.node, W, H) : '';
    }
    function moveSky() {
        const a = scene.skyAttrs(sky);
        if (elSun) { elSun.setAttribute('cx', a.sx); elSun.setAttribute('cy', a.sy); elSun.setAttribute('r', a.sr); }
        if (elGlow) { elGlow.setAttribute('cx', a.sx); elGlow.setAttribute('cy', a.sy); }
        if (elHz) { elHz.setAttribute('cx', a.sx); elHz.setAttribute('cy', a.hy); }
        if (elRg) { elRg.setAttribute('cx', a.sx); elRg.setAttribute('cy', a.hy); }
        if (elMoon) elMoon.setAttribute('transform', a.mt);
        if (elLit) { elLit.setAttribute('d', a.md); elLit.setAttribute('transform', a.mr); }
    }
    /* the light has moved: turn the cast shadows, the lit masses and the rims (attributes only, no new geometry) */
    function applyLight() {
        const lt = Object.assign(scene.lt, lightFx(sky, scene.U));
        let el = stage.querySelectorAll('.fo-sh'), i;
        for (i = 0; i < el.length; i++) el[i].setAttribute('transform', lt.sh);
        el = stage.querySelectorAll('.fo-rim');
        for (i = 0; i < el.length; i++) el[i].setAttribute('transform', lt.rim);
        el = stage.querySelectorAll('.fo-lt');
        for (i = 0; i < el.length; i++) { const d = el[i].getAttribute('data-l').split(' '); el[i].setAttribute('transform', lt.lit(+d[0], +d[1], +d[2])); }
        const g = document.getElementById(lt.rimId);
        if (g) { g.setAttribute('x1', lt.sd > 0 ? 1 : 0); g.setAttribute('x2', lt.sd > 0 ? 0.62 : 0.38); }
    }
    function build() {
        const t0 = performance.now();
        sky = skyOf(o); part = dayPart(sky);
        shown = pickAnimals(o.wildlife, part, o.seed, turn(), o.level);
        scene = buildScene(W, H, o, uid, sky);
        let html = '';
        for (let i = 0; i < scene.nodes.length; i++) html += liveNode(scene.nodes[i], W, H);
        geomMs = performance.now() - t0;
        stage.innerHTML = html;
        elSun = stage.querySelector('.fo-sun'); elGlow = stage.querySelector('.fo-sglow'); elHz = stage.querySelector('.fo-hglow'); elRg = stage.querySelector('.fo-rglow');
        elMoon = stage.querySelector('.fo-moon'); elLit = stage.querySelector('.fo-moonlit'); elFauna = stage.querySelector('.fo-fauna');
        castFauna(); paint(); applyMotion();
        sig = signature(); builds++;
        buildMs = performance.now() - t0;
    }
    /* time passing, season, wildlife: no geometry work */
    function refresh() {
        sky = skyOf(o);
        const np = dayPart(sky), cast = pickAnimals(o.wildlife, np, o.seed, (o.weeks.length ? o.weeks[o.weeks.length - 1].key : '') + '|' + np, o.level);
        const changed = np !== part || cast.join() !== shown.join();
        part = np; shown = cast;
        if (changed) castFauna();
        paint(); moveSky(); applyLight(); applyMotion();
    }
    function update(p) {
        if (!alive) return ctl;
        normalise(p, o);
        measure();
        if (!scene || signature() !== sig) build(); else refresh();
        return ctl;
    }

    function endGrow() {
        if (growT) { clearTimeout(growT); growT = 0; }
        if (growEl && growEl.parentNode) growEl.parentNode.removeChild(growEl);
        growEl = null;
        const hid = stage.querySelectorAll('[data-fo-hid]');
        for (let i = 0; i < hid.length; i++) { hid[i].style.visibility = ''; hid[i].removeAttribute('data-fo-hid'); }
        if (growDone) { const f = growDone; growDone = null; f(true); }
    }
    function grow(key, from, to) {
        if (!alive) return Promise.resolve(false);
        key = String(key); endGrow();
        const i = o.weeks.findIndex((w) => w.key === key);
        if (i < 0) return Promise.resolve(false);
        from = clamp(Math.round(+from || 0), 0, 4); to = clamp(Math.round(+to || 0), 0, 4);
        if (o.weeks[i].stage !== to) o.weeks[i] = Object.assign({}, o.weeks[i], { stage: to });
        measure();
        if (!scene || signature() !== sig) build();
        const t = scene.trees[key];
        if (!t || motion() !== 'full' || document.hidden) return Promise.resolve(!!t);
        const old = scene.treeAt(key, from, 'o'), neu = scene.treeAt(key, to, 'n') || t, k = scene.U / 490;
        const els = stage.querySelectorAll('[data-k]');
        for (let j = 0; j < els.length; j++) if (els[j].getAttribute('data-k') === key) { els[j].style.visibility = 'hidden'; els[j].setAttribute('data-fo-hid', '1'); }
        const half = max(t.rx, old ? old.rx : 0, 24 * k) * 1.5 + 12 * k, top = min(t.top, old ? old.top : t.y) - t.h * 0.2 - 12 * k;
        const box = [t.x - half, top, half * 2, t.y + 16 * k - top];
        const org = 'transform-origin:50% ' + n1((t.y - box[1]) / box[3] * 100) + '%';
        const ring = '<ellipse class="fo-c-po" cx="' + n1(t.x) + '" cy="' + n1(t.y + 1) + '" rx="' + n1(half * 0.8) + '" ry="' + n1(half * 0.22) + '"/>';
        const g0 = clamp((old ? old.h : 0) / (t.h || 1), 0.08, 0.95);
        growEl = document.createElement('div');
        growEl.className = 'fo-g fo-grow';
        growEl.style.cssText = 'left:0;top:0;width:100%;height:100%';
        growEl.innerHTML = liveNode({ cls: 'fo-grow-ring', box, style: org, html: ring }, W, H)
            + (old ? liveNode({ cls: 'fo-grow-old', box, style: org, html: old.html }, W, H) : '')
            + liveNode({ cls: 'fo-grow-new', box, style: org + ';--g0:' + n1(g0 * 100) / 100, html: neu.html }, W, H);
        const before = stage.querySelector('.fo-mist-c');
        stage.insertBefore(growEl, before);
        return new Promise((res) => { growDone = res; growT = setTimeout(endGrow, 1260); });
    }

    function toPNG(pw, ph) {
        if (!alive) return Promise.reject(new Error('Forest: destroyed'));
        measure();
        if (!scene || signature() !== sig) build();
        pw = Math.round(pw || W * 2); ph = Math.round(ph || pw * H / W);
        const lw = W, lh = Math.max(120, Math.round(W * ph / pw));
        const sc = buildScene(lw, lh, o, uid + 'x', sky);                // always drawn afresh, so every light-dependent attribute is current
        const css = paletteCss(scope, pal, sky, sc.U, o.season, shown, sc.skyAttrs(sky).my), fn = sc.fauna(shown).node;
        let body = '';
        for (let i = 0; i < sc.nodes.length; i++) body += stillNode(sc.nodes[i], fn);
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" class="' + scopeCls + '" width="' + pw + '" height="' + ph + '" viewBox="0 0 ' + sc.W + ' ' + sc.H + '"><style>' + css.css + '</style>' + body + '</svg>';
        return new Promise((res, rej) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = pw; cv.height = ph;
                    cv.getContext('2d').drawImage(img, 0, 0, pw, ph);
                    if (cv.toBlob) cv.toBlob((b) => (b ? res(b) : rej(new Error('Forest: empty picture'))), 'image/png');
                    else { const u = cv.toDataURL('image/png'), bin = atob(u.split(',')[1]), arr = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); res(new Blob([arr], { type: 'image/png' })); }
                } catch (e) { rej(e); }
            };
            img.onerror = () => rej(new Error('Forest: could not draw the picture'));
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        });
    }

    function onClick(ev) {
        if (!o.onTap || !scene) return;
        const rc = host.getBoundingClientRect();
        if (!rc.width || !rc.height) return;
        const x = (ev.clientX - rc.left) * W / rc.width, y = (ev.clientY - rc.top) * H / rc.height, all = scene.hits.concat(faunaHits);
        let best = null;
        for (let i = 0; i < all.length; i++) {
            const h = all[i];
            if (h.only && shown.indexOf(h.only) < 0) continue;
            if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1 && (!best || h.z > best.z)) best = h;
        }
        if (best) o.onTap({ type: best.type, key: best.key });
        else if (y < scene.skyY) o.onTap({ type: 'sky', key: null });
    }
    function onVis() { applyMotion(); }
    function onResize() {
        clearTimeout(resizeT);
        resizeT = setTimeout(() => { if (!alive) return; if (!sized) measure(); if (host.clientWidth && host.clientHeight) update(); }, 140);
    }
    host.addEventListener('click', onClick);
    document.addEventListener('visibilitychange', onVis);
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', onVis); else if (mq.addListener) mq.addListener(onVis); }
    const ro = window.ResizeObserver ? new ResizeObserver(onResize) : null;
    if (ro) ro.observe(host); else window.addEventListener('resize', onResize);
    const io = window.IntersectionObserver ? new IntersectionObserver((en) => { seen = en[en.length - 1].isIntersecting; applyMotion(); }) : null;
    if (io) io.observe(host);

    const ctl = {
        el: host, palette: null, update, grow, toPNG,
        /* numbers for tests and tuning */
        stats: () => ({ elements: host.getElementsByTagName('*').length, builds, geomMs, buildMs, width: W, height: H, part, shown: shown.slice(), motion: motion() }),
        hitAt: (x, y) => { let b = null; scene.hits.concat(faunaHits).forEach((h) => { if (!(h.only && shown.indexOf(h.only) < 0) && x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1 && (!b || h.z > b.z)) b = h; }); return b ? { type: b.type, key: b.key } : null; },
        destroy() {
            if (!alive) return;
            alive = false; endGrow(); clearTimeout(resizeT);
            host.removeEventListener('click', onClick);
            document.removeEventListener('visibilitychange', onVis);
            if (mq) { if (mq.removeEventListener) mq.removeEventListener('change', onVis); else if (mq.removeListener) mq.removeListener(onVis); }
            if (ro) ro.disconnect(); else window.removeEventListener('resize', onResize);
            if (io) io.disconnect();
            host.textContent = '';
            host.classList.remove('fo-scene', 'fo-auto', scopeCls, 'fo-m-full', 'fo-m-reduced', 'fo-m-off', 'fo-paused');
        }
    };
    measure(); build();
    return ctl;
}

return { mount, version: VERSION, species: SPECIES, animals: ANIMALS, oakStages: OAK_STAGES, skyFromHour: (h) => skyOf({ hour: h }), animal: animalIcon, animalSvg };
})();
