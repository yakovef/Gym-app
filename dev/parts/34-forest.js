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
   enter, for a header laid over the sky), c.stats(), c.hitAt(x, y), c.el, Forest.animal(name, px)
   (inline <svg> in currentColor), Forest.animalSvg(name, px) (in colour), Forest.animals,
   Forest.oakStages, Forest.skyFromHour(h).

   How it is drawn: a stack of absolutely positioned <svg> layers (the still picture) plus a few
   small sprite elements whose CSS animations only touch transform and opacity. Every colour sits
   in one generated <style> per instance. Same seed, same forest (mulberry32). No network, no SVG
   filters, no requestAnimationFrame loop. */
const Forest = (() => {
'use strict';

const VERSION = '1.0.0';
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
   Hand-picked anchors for five kinds of light. Everything between them is interpolated, and the
   in-between depth layers, species tints and haze are derived, so the picture stays in one key.
   s0..s2 sky top/middle/horizon   gl sun glow   su sun disc   mi mist   li light colour
   r1 farthest ridge   m2 nearest forest wall   g1/g2 meadow far/near   pa path
   fd/fl foliage dark/light   tk bark   f1 foreground   rm rim light   c1/c2 cloud body/lit edge
   bl/bk blossom light/pink   an/aw/ar/al animal dark/warm/rust/light
   A: opacities (mist, glow, hz horizon glow, cloud, rim, shade, pool) and haze strength */
const KEYS = {
    night: { s0: '#06131c', s1: '#0c2631', s2: '#1a434f', gl: '#bfe6e0', su: '#fff0c8', mi: '#2e5e66', li: '#b8e6e0',
        r1: '#163b47', m2: '#061a21', g1: '#17403f', g2: '#0c2b2f', pa: '#28525c', fd: '#05171c', fl: '#0f3236',
        tk: '#040e11', f1: '#020c0d', rm: '#86bcbc', c1: '#1b414d', c2: '#2a5762', bl: '#9fc6cc', bk: '#5f8c9c',
        an: '#020a0c', aw: '#0c1c20', ar: '#1c2224', al: '#8fb8bc',
        A: { mist: 0.45, glow: 0, hz: 0, cloud: 0.45, rim: 0.2, shade: 0.3, pool: 0.32, haze: 0.5 } },
    dawn: { s0: '#8a8ec6', s1: '#e8bac7', s2: '#ffd5ab', gl: '#ffc9a2', su: '#fff3d6', mi: '#e6dbe9', li: '#ffe2c6',
        r1: '#bbb5d4', m2: '#294c59', g1: '#6a9486', g2: '#3f6b5c', pa: '#b5b4bd', fd: '#1c4141', fl: '#417667',
        tk: '#243037', f1: '#112b30', rm: '#ffcaa2', c1: '#ffdcc6', c2: '#ffc2a6', bl: '#ffe3e6', bk: '#ec9fb4',
        an: '#111f24', aw: '#3a3f42', ar: '#7a4a40', al: '#f0d8d0',
        A: { mist: 0.95, glow: 0.75, hz: 0.8, cloud: 0.85, rim: 0.4, shade: 0.2, pool: 0.45, haze: 0.9 } },
    day: { s0: '#7fbdd0', s1: '#b3dcd8', s2: '#e6f1dc', gl: '#fff7d6', su: '#fffbe8', mi: '#e6f2e4', li: '#fff6d0',
        r1: '#a5ccc9', m2: '#2b6950', g1: '#b9cf80', g2: '#84ac58', pa: '#e4dba8', fd: '#2a6644', fl: '#6ea550',
        tk: '#4b3d30', f1: '#163d2b', rm: '#f2f7a8', c1: '#ffffff', c2: '#f4fbf4', bl: '#ffe4ea', bk: '#ef9cb6',
        an: '#2e2a26', aw: '#8a6a48', ar: '#c8703c', al: '#f4ecd8',
        A: { mist: 0.5, glow: 0.55, hz: 0.25, cloud: 0.5, rim: 0.22, shade: 0.22, pool: 0.5, haze: 0.75 } },
    gold: { s0: '#7ea4ba', s1: '#eed9ae', s2: '#f9bd74', gl: '#ffd27a', su: '#fff1c4', mi: '#f8d79c', li: '#ffdf9a',
        r1: '#d4b58c', m2: '#3b4f2e', g1: '#cbbd60', g2: '#84943e', pa: '#f0d8a2', fd: '#34502a', fl: '#8e9c3c',
        tk: '#43301f', f1: '#1f2d1b', rm: '#ffd070', c1: '#ffe6b4', c2: '#ffc98a', bl: '#ffe9d2', bk: '#f3a487',
        an: '#2a211a', aw: '#8a5f38', ar: '#d9712f', al: '#ffe6b8',
        A: { mist: 0.65, glow: 0.85, hz: 0.8, cloud: 0.8, rim: 0.95, shade: 0.3, pool: 0.55, haze: 0.8 } },
    dusk: { s0: '#383b6e', s1: '#9c6c97', s2: '#f4a189', gl: '#ff9d7a', su: '#ffd0a8', mi: '#c996a8', li: '#ffb9a0',
        r1: '#94799f', m2: '#173742', g1: '#3f686c', g2: '#26484f', pa: '#6f7190', fd: '#112a32', fl: '#234b4b',
        tk: '#16242a', f1: '#0b1f25', rm: '#f2a690', c1: '#f6a48e', c2: '#ffc4a0', bl: '#e3b3c6', bk: '#b97a9c',
        an: '#0b181d', aw: '#2a3038', ar: '#5a3a3c', al: '#b9a0b0',
        A: { mist: 0.55, glow: 0.7, hz: 0.85, cloud: 0.8, rim: 0.42, shade: 0.25, pool: 0.35, haze: 0.7 } }
};
const BASE = ['s0', 's1', 's2', 'gl', 'su', 'mi', 'li', 'r1', 'm2', 'g1', 'g2', 'pa', 'fd', 'fl', 'tk', 'f1', 'rm', 'c1', 'c2', 'bl', 'bk', 'an', 'aw', 'ar', 'al'];
const SCAL = ['mist', 'glow', 'hz', 'cloud', 'rim', 'shade', 'pool', 'haze'];
const KEYLAB = {};
Object.keys(KEYS).forEach((k) => { const o = { A: KEYS[k].A }; BASE.forEach((s) => { o[s] = hexLab(KEYS[k][s]); }); KEYLAB[k] = o; });
/* the low morning sun: half-way between gold and day with a breath of dawn */
(() => {
    const o = { A: {} }, g = KEYLAB.gold, d = KEYLAB.day, w = KEYLAB.dawn;
    BASE.forEach((s) => { o[s] = mix(mix(g[s], d[s], 0.55), w[s], 0.2); });
    SCAL.forEach((s) => { o.A[s] = lerp(lerp(g.A[s], d.A[s], 0.55), w.A[s], 0.2); });
    KEYLAB.morn = o;
})();
/* sun altitude (degrees) -> key, for the evening and for the morning */
const EVENING = [[-13, 'night'], [-4, 'dusk'], [4.5, 'gold'], [16, 'day']];
const MORNING = [[-13, 'night'], [-3.5, 'dawn'], [5, 'morn'], [15, 'day']];
const MOON = hexLab('#f6f1d6'), STAR = hexLab('#f1f8ff'), FIREFLY = hexLab('#eaff9c');

/* ---------- the sky state ----------
   opts.sky comes from the app's sun maths: { alt, night, warm, sunX, sunY, moonX, moonY, moonLit, moonWaxing }
   (all optional). Without it a plausible sky is derived from opts.hour (or the clock). */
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

/* ---------- palette for one moment ---------- */
function paletteAt(sky, season) {
    const st = sky.am ? MORNING : EVENING, alt = sky.alt;
    let a = st[0], b = st[0], t = 0;
    if (alt >= st[st.length - 1][0]) a = b = st[st.length - 1];
    else if (alt > st[0][0]) for (let i = 0; i < st.length - 1; i++) if (alt <= st[i + 1][0]) { a = st[i]; b = st[i + 1]; t = sstep(a[0], b[0], alt); break; }
    const A = KEYLAB[a[1]], B = KEYLAB[b[1]], q = {}, sc = {};
    BASE.forEach((k) => { q[k] = mix(A[k], B[k], t); });
    SCAL.forEach((k) => { sc[k] = lerp(A.A[k], B.A[k], t); });

    /* seasons shift foliage and light only */
    let oakTo = null;
    if (season === 'spring') {
        q.fl = lch(q.fl, 0.03, 1.12, -8); q.g1 = lch(q.g1, 0.02, 1.1, -4); q.g2 = lch(q.g2, 0.015, 1.1, -4); q.bk = lch(q.bk, 0, 1.3, 0);
    } else if (season === 'summer') {
        q.g1 = lch(q.g1, 0.02, 0.95, -22); q.g2 = lch(q.g2, 0.01, 0.95, -16); q.fd = lch(q.fd, -0.012, 1.05, 0); q.s0 = lch(q.s0, -0.01, 1.12, 0); q.pa = lch(q.pa, 0.01, 1.1, 0);
    } else if (season === 'autumn') {
        q.g1 = lch(q.g1, 0, 0.9, -34); q.g2 = lch(q.g2, -0.01, 0.9, -28); q.mi = lch(q.mi, 0, 1, -8); sc.mist = min(1, sc.mist + 0.08); oakTo = [0.02, 1.12, 64, 0.86];
    } else if (season === 'winter') {
        q.s0 = lch(q.s0, 0.015, 0.7, 0); q.s1 = lch(q.s1, 0.015, 0.7, 0); q.s2 = lch(q.s2, 0.015, 0.75, 0);
        q.g1 = lch(q.g1, 0.07, 0.4, 20); q.g2 = lch(q.g2, 0.06, 0.45, 20); q.fl = lch(q.fl, 0.01, 0.72, 10); q.fd = lch(q.fd, 0, 0.8, 10);
        q.pa = lch(q.pa, 0.04, 0.5, 0); q.r1 = lch(q.r1, 0.02, 0.7, 0); sc.mist = min(1, sc.mist + 0.15); oakTo = [0.02, 0.5, 70, 0.8];
    }

    /* derived slots */
    const c = {};
    BASE.forEach((k) => { c[k] = q[k]; });
    const hz = sc.haze;
    c.r2 = mix(q.r1, q.m2, 0.30); c.r3 = mix(q.r1, q.m2, 0.56); c.m1 = mix(q.r1, q.m2, 0.80);
    c.h1 = mix(c.r1, q.mi, 0.85 * hz); c.h2 = mix(c.r2, q.mi, 0.9 * hz); c.h3 = mix(c.r3, q.mi, 0.9 * hz);
    c.h4 = mix(c.m1, q.mi, 0.7 * hz); c.h5 = mix(q.m2, q.mi, 0.4 * hz);
    c.mh = mix(q.m2, q.fl, 0.42);
    c.hg = q.gl; c.mo = MOON; c.md = mix(q.s0, MOON, 0.14); c.st = STAR; c.ff = FIREFLY;
    c.g3 = mix(q.g2, q.f1, 0.5); c.ga = mix(q.g1, q.g2, 0.2); c.gb = mix(q.g1, q.g2, 0.5); c.gc = mix(q.g1, q.g2, 0.8); c.pa = mix(q.pa, q.g2, 0.2); c.pb = mix(mix(q.pa, q.mi, 0.45), q.g1, 0.3); c.gt = mix(q.g2, q.fd, 0.5); c.fw = mix(q.bl, q.li, 0.3);
    c.rk = lch(mix(q.mi, q.m2, 0.5), 0, 0.5, 0); c.rl = mix(c.rk, q.li, 0.45);
    c.sh = mix(q.f1, q.g2, 0.25); c.po = q.li;
    c.tl = mix(q.tk, q.li, 0.28); c.so = lch(q.tk, 0.03, 1.1, 0);
    c.f2 = mix(q.f1, q.fd, 0.6); c.bi = mix(q.m2, q.s0, 0.3);
    c.ed = mix(mix(q.fd, q.fl, 0.25), q.m2, 0.45); c.el = mix(q.fl, q.m2, 0.4);
    let od = mix(q.fd, q.fl, 0.36), om = lch(q.fl, 0.0, 1.0, -5), ol = lch(q.fl, 0.062, 1.08, -11);
    if (oakTo) { od = lchTo(od, oakTo[0] * 0.3, oakTo[1], oakTo[2] - 22, oakTo[3]); om = lchTo(om, oakTo[0], oakTo[1], oakTo[2], oakTo[3]); ol = lchTo(ol, oakTo[0], oakTo[1], oakTo[2] + 14, oakTo[3]); }
    const sp = {
        pd: q.fd, pl: q.fl,
        cd: lch(q.fd, -0.015, 1, 10), cl: lch(mix(q.fd, q.fl, 0.5), 0, 1, 8),
        od, om, ol,
        vd: lch(mix(q.fd, q.fl, 0.4), 0.03, 0.78, 6), vl: lch(q.fl, 0.07, 0.72, 10),
        sp: lch(q.fl, 0.09, 1.25, -18), tk: q.tk
    };
    const gh = mix(q.mi, q.g1, 0.5);                       // ground haze: receding rows drift towards it
    Object.keys(sp).forEach((k) => { for (let d = 0; d < 4; d++) c[k + d] = d ? mix(sp[k], gh, d * 0.09) : sp[k]; });

    const hex = {};
    Object.keys(c).forEach((k) => { hex[k] = labHex(c[k]); });
    return { hex, lab: c, a: sc };
}
/* ---------- shape vocabulary: every function returns SVG path data ---------- */
function ell(cx, cy, rx, ry) {
    const a = n1(rx) + ' ' + n1(ry) + ' 0 1 1 ';
    return 'M' + P(cx - rx, cy) + 'a' + a + n1(rx * 2) + ' 0a' + a + n1(-rx * 2) + ' 0Z';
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

/* ---------- trees of the grove: { tr trunk, cb crown, cl lit pads, cx, cy, rx, ry, top } ---------- */
function gPine(x, y, h, r, full) {                          // stone pine: bare stem, dense umbrella crown
    const lean = (r() - 0.5) * 0.22 * h, cw = h * (0.78 + r() * 0.18) * (full ? 1.1 : 1), ch = h * (0.36 + r() * 0.06);
    const by = y - h + ch, cx = x + lean, tw = max(1.5, h * 0.072), fx = x + lean * 0.6, fy = y - (h - ch) * 0.68;
    const tr = limb(x, y, fx, fy, tw * 1.4, tw * 0.9, lean * 0.2)
        + limb(fx, fy, cx - cw * 0.26, by - ch * 0.2, tw * 0.8, tw * 0.35, -h * 0.015)
        + limb(fx, fy, cx + cw * 0.24, by - ch * 0.2, tw * 0.8, tw * 0.35, h * 0.015)
        + limb(fx, fy, cx + cw * 0.02, by - ch * 0.35, tw * 0.75, tw * 0.3, 0);
    const cb = dome(cx, by, cw, ch, 5 + floor(r() * 2), r, ch * 0.13);
    const cl = dome(cx - cw * 0.03, by - ch * 0.33, cw * 0.84, ch * 0.62, 4, r, -ch * 0.09)
        + (full ? dome(cx - cw * 0.3, by - ch * 0.12, cw * 0.3, ch * 0.3, 2, r, -ch * 0.05) : '');
    return { tr, cb, cl, cx, cy: by - ch * 0.48, rx: cw / 2, ry: ch * 0.5, top: y - h };
}
function gCypress(x, y, h, r, full) {                       // Mediterranean cypress: a narrow flame
    const w = h * (0.2 + r() * 0.05) * (full ? 1.12 : 1), tip = (r() - 0.5) * w * 0.6, yb = y - h * 0.06, fh = h * 0.94, tw = max(1.2, h * 0.035);
    return { tr: limb(x, y, x, yb - fh * 0.1, tw * 1.3, tw, 0), cb: flame(x, yb, fh, w, tip, r),
        cl: flame(x - w * 0.13, yb - fh * 0.07, fh * 0.8, w * 0.42, tip * 0.8, r), cx: x, cy: yb - fh * 0.42, rx: w / 2, ry: fh * 0.42, top: y - h };
}
function gOak(x, y, h, r, full) {                           // young oak: rounded, a little lopsided, lit from above
    const lean = (r() - 0.5) * 0.14 * h, cw = h * (0.8 + r() * 0.14) * (full ? 1.08 : 1), ch = h * (0.64 + r() * 0.05);
    const cx = x + lean, cy = y - h + ch * 0.5, tw = max(1.5, h * 0.07), fx = x + lean * 0.5, fy = y - (h - ch) * 0.85;
    const tr = limb(x, y, cx, cy + ch * 0.1, tw * 1.5, tw * 0.7, lean * 0.3)
        + limb(fx, fy, cx - cw * 0.27, cy + ch * 0.1, tw * 0.7, tw * 0.3, -h * 0.02) + limb(fx, fy, cx + cw * 0.29, cy + ch * 0.05, tw * 0.7, tw * 0.3, h * 0.02);
    const A = [[0, -0.04, 0.4, 0.44, 7], [-0.27, 0.16, 0.24, 0.24, 5], [0.28, 0.12, 0.23, 0.25, 5]];
    let cb = '', cl = '';
    A.forEach((a) => { cb += cloud(cx + cw * a[0], cy + ch * a[1], cw * a[2], ch * a[3], a[4], r, 0.42); });
    A.forEach((a) => { cl += cloud(cx + cw * (a[0] - 0.045), cy + ch * (a[1] - 0.1), cw * a[2] * 0.86, ch * a[3] * 0.8, a[4], r, 0.42); });
    const hi = cloud(cx - cw * 0.12, cy - ch * 0.22, cw * 0.21, ch * 0.17, 5, r, 0.42) + cloud(cx + cw * 0.2, cy - ch * 0.03, cw * 0.11, ch * 0.09, 4, r, 0.42);
    return { tr, cb, cl, hi, cx, cy, rx: cw / 2, ry: ch / 2, top: y - h };
}
function gOlive(x, y, h, r, full) {                         // olive: low, wide, forked, silvery
    const hh = h * 0.8, cw = hh * (1 + r() * 0.2) * (full ? 1.08 : 1), tw = max(1.5, hh * 0.085);
    const fx = x + (r() - 0.5) * hh * 0.08, fy = y - hh * 0.32, ax = x - cw * 0.24, ay = y - hh * 0.62, bx = x + cw * 0.22, by = y - hh * 0.7;
    const tr = limb(x, y, fx, fy, tw * 1.7, tw * 1.1, hh * 0.04) + limb(fx, fy, ax, ay, tw * 0.9, tw * 0.4, -hh * 0.05) + limb(fx, fy, bx, by, tw * 0.9, tw * 0.4, hh * 0.05);
    const A = [[ax, ay, 0.3, 0.24, 6], [bx, by, 0.31, 0.25, 6], [x, y - hh * 0.82, 0.25, 0.18, 5]];
    let cb = '', cl = '';
    A.forEach((a) => { cb += cloud(a[0], a[1], cw * a[2], hh * a[3], a[4], r, 0.4); });
    A.forEach((a) => { cl += cloud(a[0] - cw * 0.03, a[1] - hh * 0.05, cw * a[2] * 0.82, hh * a[3] * 0.74, a[4], r, 0.4); });
    return { tr, cb, cl, cx: x, cy: y - hh * 0.68, rx: cw / 2, ry: hh * 0.34, top: y - hh * 1.02 };
}
function gSapling(x, y, h, r) {                              // a whip of a tree: a bent stem and a few sprays of leaves
    const lean = (r() - 0.5) * 0.26 * h, tw = max(1, h * 0.045), tx = x + lean, ty = y - h * 0.8, bend = (r() - 0.5) * h * 0.12;
    const l = hypot(tx - x, ty - y) || 1, qx = (x + tx) / 2 - (ty - y) / l * bend, qy = (y + ty) / 2 + (tx - x) / l * bend;
    const at = (t) => [(1 - t) * (1 - t) * x + 2 * t * (1 - t) * qx + t * t * tx, (1 - t) * (1 - t) * y + 2 * t * (1 - t) * qy + t * t * ty];
    let cb = '', cl = '', sd = r() < 0.5 ? -1 : 1;
    [0.4, 0.56, 0.72, 0.87].forEach((t, i) => {
        const p = at(t), ll = h * (0.3 - i * 0.03) * (0.85 + r() * 0.3), d = leaf(p[0], p[1], p[0] + sd * ll, p[1] - ll * (0.42 + r() * 0.3), ll * 0.27);
        if (i < 2) cb += d; else cl += d;
        sd = -sd;
    });
    cl += leaf(tx, ty + h * 0.02, tx + lean * 0.25, y - h, h * 0.085);
    return { tr: limb(x, y, tx, ty, tw * 1.3, tw * 0.6, bend), cb, cl, cx: tx, cy: y - h * 0.62, rx: h * 0.3, ry: h * 0.36, top: y - h };
}
function gSprout(x, y, h, r) {
    const tw = max(0.9, h * 0.11), b = (r() - 0.5) * h * 0.2;
    return { tr: limb(x, y, x + b, y - h * 0.55, tw, tw * 0.7, b * 0.5),
        cb: leaf(x + b, y - h * 0.5, x + b - h * 0.6, y - h * (0.9 + r() * 0.12), h * 0.2) + leaf(x + b, y - h * 0.5, x + b + h * 0.6, y - h * (0.9 + r() * 0.12), -h * 0.2),
        cl: '', cx: x + b, cy: y - h * 0.7, rx: h * 0.6, ry: h * 0.35, top: y - h };
}
const GROW = { pine: gPine, cypress: gCypress, oak: gOak, olive: gOlive };
const TONE = { pine: ['pd', 'pl'], cypress: ['cd', 'cl'], oak: ['od', 'om', 'ol'], olive: ['vd', 'vl'] };
const STAGE_H = [0, 0.16, 0.38, 0.68, 1];
function speciesOf(seed, key) { const v = rngFor(seed, 'sp', key)(); return v < 0.32 ? 'pine' : v < 0.54 ? 'cypress' : v < 0.82 ? 'oak' : 'olive'; }

/* one week-tree at a slot { x, y, s, band }: markup, tap box, shadow and marker geometry */
function weekTree(wk, sl, U, seed) {
    const r = rngFor(seed, 'wk', wk.key), kind = speciesOf(seed, wk.key), st = wk.stage, b = sl.band;
    const hF = 0.17 * U * sl.s * (0.92 + r() * 0.16) * (kind === 'cypress' ? 1.18 : kind === 'olive' ? 0.92 : 1);
    const x = sl.x, y = sl.y;
    if (!st) {                                               // a rest week leaves a small fern
        const g = max(5, 0.02 * U * sl.s + 3);
        const d = blade(x, y, g, -0.7, g * 0.3, g * 0.2) + blade(x, y, g * 1.15, -0.1, g * 0.3, -g * 0.1) + blade(x, y, g, 0.75, g * 0.3, -g * 0.2) + blade(x, y, g * 0.7, 1.25, g * 0.25, -g * 0.15);
        return { key: wk.key, kind: 'fern', html: '<g><path class="fo-c-gt" d="' + d + '"/></g>', x, y, top: y - g, rx: g * 0.8, s: sl.s, stage: 0, h: g };
    }
    const h = max(st === 1 ? 7 : st === 2 ? 13 : 0, hF * STAGE_H[st] * (st >= 3 && wk.full ? 1.08 : st >= 3 ? 0.96 : 1));
    const t = st === 1 ? gSprout(x, y, h, r) : st === 2 ? gSapling(x, y, h, r) : GROW[kind](x, y, h, r, st === 4 && !!wk.full);
    const tn = TONE[kind];
    let html = '<g><path class="fo-c-tk' + b + '" d="' + t.tr + '"/>';
    if (st === 1) html += '<path class="fo-c-sp' + b + '" d="' + t.cb + '"/>';
    else {
        html += '<path class="fo-rim fo-c-rm" d="' + t.cb + '"/><path class="fo-c-' + (st === 2 ? tn[1] : tn[0]) + b + '" d="' + t.cb + '"/>';
        if (t.cl) html += '<path class="fo-c-' + (st === 2 ? 'sp' : tn[1]) + b + '" d="' + t.cl + '"/>';
        if (t.hi) html += '<path class="fo-c-' + tn[2] + b + '" d="' + t.hi + '"/>';
    }
    const bloom = wk.bloom | 0;
    if (bloom > 0) {                                         // blossoms: a pink disc with a pale one on top
        const nb = st >= 3 ? min(9, 1 + bloom * 2) : st === 2 ? min(2, bloom) : 1, br = max(1.05, 0.0027 * U * sl.s + 0.6);
        let dl = '', dk = '';
        for (let i = 0; i < nb; i++) {
            const a = r() * TAU, q = Math.sqrt(r()) * 0.8, rad = br * (0.8 + r() * 0.5);
            const px = st === 1 ? t.cx : t.cx + cos(a) * t.rx * q, py = st === 1 ? t.top : t.cy + sin(a) * t.ry * q - t.ry * 0.12;
            dk += ell(px, py, rad * 1.2, rad * 1.2); dl += ell(px - rad * 0.2, py - rad * 0.22, rad * 0.62, rad * 0.62);
        }
        html += '<path class="fo-c-bk" d="' + dk + '"/><path class="fo-c-bl" d="' + dl + '"/>';
    }
    return { key: wk.key, kind, html: html + '</g>', x, y, top: t.top, cx: t.cx, rx: t.rx, s: sl.s, stage: st, h };
}

/* ---------- the hero oak: ten growth stages ---------- */
const OAKP = [null, null, null,                              // h, crown width, crown height, trunk width (x U), foliage clumps
    [0.125, 0.09, 0.07, 0.009, 3], [0.205, 0.19, 0.135, 0.017, 7], [0.3, 0.31, 0.215, 0.031, 10], [0.365, 0.37, 0.25, 0.038, 11],
    [0.425, 0.44, 0.295, 0.047, 12], [0.465, 0.51, 0.325, 0.058, 14], [0.5, 0.58, 0.35, 0.07, 17]];
function heroOak(x, y, U, level, seed) {
    const pa = (cls, d) => '<path class="' + cls + '" d="' + d + '"/>';
    const perch = {};
    let html = '';
    if (level <= 2) {
        const mw = U * (level === 0 ? 0.05 : 0.042), mh = U * 0.017, r = rngFor(seed, 'oak', level);
        html += pa('fo-c-so', cap(x, y + mh * 0.2, mw, mh, mh * 0.25)) + pa('fo-c-tl fo-o4', cap(x - mw * 0.16, y - mh * 0.3, mw * 0.5, mh * 0.48, mh * 0.1));
        let top = y - mh;
        if (level === 0) {                                   // freshly planted: a label stake and two pebbles
            const sx = x + mw * 0.62, sy = y - U * 0.004;
            html += pa('fo-c-tl', limb(sx, sy, sx + U * 0.002, sy - U * 0.034, 1.7, 1.4, 0)) + pa('fo-c-rl', 'M' + P(sx - U * 0.008, sy - U * 0.036) + 'l' + P(U * 0.02, -U * 0.004) + 'l' + P(U * 0.002, U * 0.011) + 'l' + P(-U * 0.02, U * 0.004) + 'Z')
                + pa('fo-c-rk', cap(x - mw * 1.25, y + mh * 0.3, U * 0.008, U * 0.006, 1) + cap(x - mw * 0.95, y + mh * 0.45, U * 0.005, U * 0.004, 0.6));
            top = sy - U * 0.04; perch.robin = [sx + U * 0.002, sy - U * 0.04];
        } else if (level === 1) {
            const hh = U * 0.036, t = gSprout(x, y - mh * 0.75, hh, r);
            html += pa('fo-c-om0', t.tr) + pa('fo-c-sp0', t.cb); top = t.top;
        } else {
            const hh = U * 0.078, by = y - mh * 0.75, bend = U * 0.006;
            let lv = '', lo = '';
            for (let i = 0; i < 5; i++) {
                const t = 0.3 + i * 0.15, sd = i % 2 ? 1 : -1, px = x + bend * sin(t * PI), py = by - hh * t, ll = U * (0.03 - i * 0.002);
                const d = leaf(px, py, px + sd * ll, py - ll * (0.45 + i * 0.08), -sd * ll * 0.26);
                if (i < 2) lo += d; else lv += d;
            }
            lv += leaf(x, by - hh * 0.92, x + U * 0.004, by - hh * 1.3, U * 0.008);
            html += pa('fo-c-om0', limb(x, by, x, by - hh, 2, 1.1, bend) + lo) + pa('fo-c-sp0', lv); top = by - hh * 1.3;
        }
        perch.ground = [x + mw + U * 0.03, y + mh * 0.2];
        return { html, shadow: ell(x, y + mh * 0.5, mw * 1.25, mh * 0.5), x, y, top, rx: mw, perch, level };
    }
    const p = OAKP[level], h = p[0] * U, cw = p[1] * U, ch = p[2] * U, tw = p[3] * U, n = p[4];
    const rr = rngFor(seed, 'oak');
    const lean = (rr() - 0.5) * 0.05 * U * (level / 9), clear = h - ch, yb = y - clear, cx = x + lean, cyc = yb - ch * 0.5;
    const bw = tw * (level >= 6 ? 1.05 : 0.8), xf = x + lean * 0.4, yf = yb + clear * 0.2;
    if (level >= 4) html += pa('fo-c-od0', cloud(cx, cyc + ch * 0.04, cw * (level >= 7 ? 0.31 : 0.28), ch * 0.27, 8, rr, 0.4));   // the shadowed heart of the crown
    /* trunk with a flared foot, three boughs into the canopy */
    let tr = 'M' + P(x - bw, y + 1) + 'Q' + P(x - tw * 0.56, y - clear * 0.1) + ' ' + P(x - tw * 0.5 + lean * 0.15, y - clear * 0.45)
        + 'L' + P(xf - tw * 0.46, yf) + 'L' + P(xf + tw * 0.46, yf) + 'L' + P(x + tw * 0.5 + lean * 0.15, y - clear * 0.45)
        + 'Q' + P(x + tw * 0.56, y - clear * 0.1) + ' ' + P(x + bw, y + 1) + 'Z'
        + limb(xf - tw * 0.15, yf + tw * 0.25, cx - cw * 0.31, yb - ch * 0.24, tw * 0.62, tw * 0.2, -ch * 0.07)
        + limb(xf + tw * 0.15, yf + tw * 0.25, cx + cw * 0.31, yb - ch * 0.26, tw * 0.6, tw * 0.2, ch * 0.07)
        + limb(xf, yf + tw * 0.25, cx + cw * 0.02, yb - ch * 0.6, tw * 0.7, tw * 0.22, 0);
    if (level >= 7) tr += limb(xf - tw * 0.1, yf + tw * 0.2, cx - cw * 0.16, yb - ch * 0.42, tw * 0.5, tw * 0.18, -ch * 0.03) + limb(xf + tw * 0.1, yf + tw * 0.2, cx + cw * 0.17, yb - ch * 0.45, tw * 0.5, tw * 0.18, ch * 0.03);
    if (level >= 6) {                                        // roots
        tr += 'M' + P(x - bw * 1.75, y + 1) + 'Q' + P(x - bw * 0.95, y - clear * 0.02) + ' ' + P(x - tw * 0.48, y - clear * 0.17) + 'L' + P(x - tw * 0.1, y + 1) + 'Z'
            + 'M' + P(x + tw * 0.1, y + 1) + 'L' + P(x + tw * 0.48, y - clear * 0.14) + 'Q' + P(x + bw * 0.9, y - clear * 0.02) + ' ' + P(x + bw * 1.6, y + 1) + 'Z';
    }
    /* canopy: tiers of foliage cushions stacked from the crown down, every tier overlapping the one
       above it. A cushion is a lit dome over a shadowed belly: depth comes from overlaps and bellies,
       never from an outline. Tiers drift sideways a little so the crown is not symmetrical. */
    const T = level <= 3 ? 2 : level <= 6 ? 3 : 4, TW = T === 2 ? [0.6, 1] : T === 3 ? [0.52, 0.9, 1] : [0.42, 0.76, 0.97, 1];
    const sumW = TW.reduce((a, b) => a + b, 0), sp = ch * 0.62 / (T - 1), heavy = rr() < 0.5 ? -1 : 1;
    let rim = '', tiers = '', mi = 0;
    for (let j = 0; j < T; j++) {
        const cnt = max(j === 0 ? 1 : 2, Math.round(n * TW[j] / sumW)), ty = cyc - ch * 0.28 + j * sp, last = j === T - 1 && T > 2;
        const drift = (j === 0 ? -heavy * 0.05 : j === T - 1 ? heavy * 0.035 : (rr() - 0.5) * 0.05) * cw, tilt = (T === 2 ? heavy * 0.3 : (rr() - 0.5) * 0.3) * sp;
        let bd = '', ld = '', hd = '';
        for (let i = 0; i < cnt; i++, mi++) {
            const rj = rngFor(seed, 'oakc', mi), u = cnt === 1 ? 0 : (i / (cnt - 1)) * 2 - 1;
            if (last && abs(u) < 0.2) continue;              // the lowest tier parts over the trunk: the boughs show
            const big = 0.84 + rj() * 0.36, rx = max(cw * 0.1, TW[j] * cw / cnt * 0.68) * big, ry = max(rx * 0.56, sp * 0.9) * (0.92 + rj() * 0.2);
            const px = cx + drift + u * (TW[j] * cw / 2 - rx * 0.8) + (rj() - 0.5) * cw * 0.05, py = ty + (rj() - 0.5) * ch * 0.08 + abs(u) * sp * 0.3 + u * tilt;
            const by = py + ry * 0.34;
            bd += leaf(px - rx * 0.9, by - ry * 0.04, px + rx * 0.9, by - ry * 0.04, ry * 0.7);
            ld += dome(px, by, rx * 2, ry * 1.32, 4 + (rj() < 0.5 ? 1 : 0), rj, ry * 0.04);
            if (!last || rj() < 0.5) hd += dome(px - rx * 0.2, by - ry * 0.5, rx * 1.02, ry * 0.62, 3, rj, -ry * 0.1);
        }
        rim += ld; tiers += pa('fo-c-od0', bd) + pa('fo-c-om0', ld) + pa('fo-c-ol0', hd);
    }
    if (level >= 5) {                                        // one low bare bough: character, and a perch
        const sx = x + tw * 0.38, sy = y - clear * 0.7, ex = x + cw * 0.36, ey = yb + clear * 0.04, bend = clear * 0.08;
        tr += limb(sx, sy, ex, ey, tw * 0.36, tw * 0.13, bend);
        const tb = dome(ex + cw * 0.02, ey + ch * 0.01, cw * 0.15, ch * 0.13, 3, rr, ch * 0.004);
        rim += tb; tiers += pa('fo-c-om0', tb);
        const l = hypot(ex - sx, ey - sy) || 1, nx = -(ey - sy) / l, ny = (ex - sx) / l;
        perch.branch = [(sx + ex) / 2 + nx * bend * 0.5 - cw * 0.02, (sy + ey) / 2 + ny * bend * 0.5 - tw * 0.13];
    }
    html += pa('fo-c-tk0', tr) + pa('fo-c-tl fo-o4', limb(x - tw * 0.26 + lean * 0.1, y - clear * 0.03, xf - tw * 0.25, yf, tw * 0.3, tw * 0.2, 0));
    if (level >= 8) html += pa('fo-c-an', ell(x + tw * 0.06, y - clear * 0.4, tw * 0.15, tw * 0.25));
    if (level === 3) html += pa('fo-c-tl', limb(x + tw * 2.4, y, x + tw * 2.4, y - h * 0.52, 1.6, 1.3, 0) + limb(x, y - h * 0.4, x + tw * 2.4, y - h * 0.44, 0.9, 0.9, 0));
    html += pa('fo-rim fo-rim2 fo-c-rm', rim) + tiers;
    perch.trunk = [x - tw * 0.5 + lean * 0.1, y - clear * 0.5, tw];
    perch.ground = [x + bw + U * 0.022, y + 1];
    return { html, shadow: ell(x + cw * 0.03, y + 1.5, cw * 0.44, max(2, cw * 0.06)), x, y, top: y - h, cx, rx: cw / 2, perch, level, tw };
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
            d: E(-4, -54, 30, 13.5, -3) + E(-25, -55, 14, 14) + E(17, -56, 13, 15) + L(17, -60, 31, -86, 15, 8, 3) + E(35, -90, 8.5, 5.5, 15) + L(36, -90, 48, -85, 7.5, 4, 0)
                + L(30, -93, 22, -101, 4.5, 1.2, 1.5) + L(33, -94, 31, -114, 2.2, 1, -3) + L(31.6, -104, 39, -111, 1.7, 0.8, 1) + L(31.2, -109, 25, -117, 1.5, 0.7, -1)
                + L(35, -94, 37, -112, 1.8, 0.9, 2) + L(36.4, -104, 43, -108, 1.4, 0.7, 1)
                + L(20, -48, 21, 0, 6.5, 2.8, -1) + L(12, -48, 9.5, 0, 6.5, 2.8, 1) + L(-24, -50, -20, 0, 9, 2.8, -4) + L(-31, -50, -33, 0, 9, 2.8, -3) + E(-38, -60, 4, 6.5, 25),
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
            d: E(-1, -9, 11, 9.5) + E(2, -21, 8.5, 13, -12) + E(8, -37, 7.5, 6.5, -8) + 'M3 -41L4 -51L9 -43Z' + L(5, -25, 13, -23, 4.5, 2.8, 1) + E(6, -1.8, 8, 2.4)
                + L(-9, -5, -23, -28, 9, 14, 9) + L(-23, -28, -13, -52, 14, 9, 9) + E(-12, -53, 7.5, 6.5),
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
        eagle: { h: 104, tone: 'an', size: 0.086,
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
const ABOX = { robin: [-23, -28, 46, 30], squirrel: [-31, -61, 49, 64], hedgehog: [-41, -39, 83, 43], fox: [-57, -80, 89, 82], deer: [-45, -119, 96, 121],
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
    let h = animalHead(nm, size) + '<path fill="' + t[f.tone] + '" d="' + f.d + '"/>';
    f.acc.forEach((a) => { h += '<path fill="' + t[a[0]] + '" d="' + a[1] + '"/>'; });
    return h + '</svg>';
}

/* ---------- composition (fractions of the scene) ----------
   The grove stands in staggered rows on the ground plane, which runs to a vanishing point where the
   path enters the forest: the newest week is nearest, older weeks recede and shrink row by row. */
const XV = 0.6, YV = 0.625, YF = 0.85;       // vanishing point, and the y of the front row
const OAK_X = 0.38, OAK_S = 0.64;            // the hero oak: left of centre, in the middle distance
const GY = 0.655;                            // back edge of the clearing
/* Grove slots, newest week first: rows on the ground plane (scale s, y = YV + (YF - YV) * s) and the
   x of each tree in the row. Rows are staggered so a tree shows between the two in front of it; the
   oak's foot, the path and three clear spots for animals stay free. */
const ROWS = [[1, [0.8, 0.15]], [0.83, [0.945, 0.045, 0.275]], [0.69, [0.715, 0.215, 0.875]], [0.575, [0.79, 0.095, 0.525, 0.955]],
    [0.48, [0.69, 0.29, 0.835, 0.155, 0.47]], [0.4, [0.735, 0.225, 0.565, 0.895, 0.045]], [0.335, [0.785, 0.1, 0.515, 0.95]],
    /* from here on: weeks that have merged into the edge of the forest */
    [0.28, [0.68, 0.83, 0.18, 0.56, 0.92, 0.27, 0.46, 0.74]], [0.235, [0.66, 0.71, 0.87, 0.14, 0.23, 0.53, 0.97, 0.06, 0.78, 0.47]],
    [0.2, [0.69, 0.75, 0.82, 0.9, 0.1, 0.19, 0.3, 0.5, 0.57, 0.96]]];
function groveSlots(seed) {
    const r = rngFor(seed, 'slots'), out = [];
    ROWS.forEach((row) => { row[1].forEach((x) => { const sj = row[0] * (1 + (r() - 0.5) * 0.04); out.push({ fx: x + (r() - 0.5) * 0.022 * sj, fy: YV + (YF - YV) * sj, s: sj }); }); });
    return out;
}
/* the path: centre and half width (fractions of the width) at depth t: 0 where it enters the forest, 1 at the bottom edge */
const pathC = (t) => 0.6 - 0.1 * t + 0.05 * sin(TAU * t);
const pathW = (t) => 0.006 + 0.082 * pow(t, 1.6);
function moonD(R, lit) {
    const rx = n1(R * abs(1 - 2 * lit));
    return 'M0 ' + n1(-R) + 'A' + n1(R) + ' ' + n1(R) + ' 0 0 1 0 ' + n1(R) + 'A' + rx + ' ' + n1(R) + ' 0 0 ' + (lit > 0.5 ? 1 : 0) + ' 0 ' + n1(-R) + 'Z';
}
const escAttr = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

/* small one-tone trees for the forest walls and for the weeks that have merged into them */
function sPine(x, y, h, r) {
    const lean = (r() - 0.5) * 0.3 * h, cw = h * (0.7 + r() * 0.3), ch = h * (0.3 + r() * 0.08), by = y - h + ch, cx = x + lean, tw = max(0.9, h * 0.05), fx = x + lean * 0.55, fy = y - (h - ch) * 0.7;
    return { d: limb(x, y, cx, by - ch * 0.2, tw * 1.3, tw * 0.7, lean * 0.25) + limb(fx, fy, cx - cw * 0.25, by - ch * 0.1, tw * 0.7, tw * 0.3, 0) + limb(fx, fy, cx + cw * 0.25, by - ch * 0.1, tw * 0.7, tw * 0.3, 0) + dome(cx, by, cw, ch, 4, r, ch * 0.15),
        l: dome(cx - cw * 0.12, by - ch * 0.42, cw * 0.55, ch * 0.48, 3, r, -ch * 0.07) + dome(cx + cw * 0.24, by - ch * 0.4, cw * 0.34, ch * 0.36, 2, r, -ch * 0.05) };
}
function sCypress(x, y, h, r) {
    const w = h * (0.2 + r() * 0.07);
    return { d: flame(x, y, h, w, (r() - 0.5) * w * 0.6, r), l: flame(x - w * 0.14, y - h * 0.08, h * 0.78, w * 0.4, 0, r) };
}
function sRound(x, y, h, r) {
    const cw = h * (0.75 + r() * 0.3), ch = h * (0.6 + r() * 0.12), cy = y - h + ch * 0.5, tw = max(0.9, h * 0.06);
    return { d: limb(x, y, x, cy, tw * 1.3, tw * 0.8, 0) + cloud(x, cy, cw * 0.46, ch * 0.46, 6, r, 0.42), l: dome(x - cw * 0.08, cy - ch * 0.02, cw * 0.55, ch * 0.4, 3, r, -ch * 0.08) };
}

/* ---------- the scene: all geometry for one size and one set of data ----------
   Returns a display list (back to front). A node is one <svg> layer { cls, box, html, style, attr }
   or a group { cls, box, kids }. All coordinates are scene pixels, so the same list serialises
   into the live layer stack and into the single SVG used for the PNG export. */
function buildScene(W, H, o, uid, sky) {
    const U = min(H, W * 1.3), k = U / 490, seed = o.seed;
    const nodes = [], hits = [];
    const id = (n) => 'fo' + uid + n;
    const stops = (st) => st.map((s) => '<stop offset="' + s[0] + '" class="fo-s-' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>').join('');
    const lg = (n, y1, y2, st) => '<linearGradient id="' + id(n) + '" gradientUnits="userSpaceOnUse" x1="0" y1="' + n1(y1) + '" x2="0" y2="' + n1(y2) + '">' + stops(st) + '</linearGradient>';
    const rg = (n, st) => '<radialGradient id="' + id(n) + '">' + stops(st) + '</radialGradient>';
    const url = (n) => 'fill="url(#' + id(n) + ')"';
    const pa = (cls, d, extra) => d ? '<path class="' + cls + '" d="' + d + '"' + (extra || '') + '/>' : '';
    const dot = (x, y, r) => { const q = Math.round(r * 100) / 100, a = q + ' ' + q + ' 0 1 1 '; return 'M' + P(x - q, y) + 'a' + a + q * 2 + ' 0a' + a + (-q * 2) + ' 0Z'; };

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
    const place = (bx, by) => {
        const x = W * (0.1 + 0.8 * clamp(bx, -0.15, 1.15)), yh = skyline(clamp(x, 0, W));
        return [x, yh - (by >= 0 ? pow(by, 0.75) : by * 1.6) * max(H * 0.1, yh - H * o.headroom)];
    };
    function skyAttrs(sk) {
        const sun = place(sk.sunX, sk.sunY), moon = place(sk.moonX, sk.moonY);
        return { sx: n1(sun[0]), sy: n1(sun[1]), sr: n1(U * (0.026 + 0.017 * (1 - sstep(0, 0.35, sk.sunY)))),
            hy: n1(skyline(clamp(sun[0], 0, W)) + H * 0.012),
            mt: 'translate(' + P(moon[0], moon[1]) + ')', md: moonD(U * 0.027, sk.moonLit),
            mr: 'rotate(' + n1(lerp(-32, 32, clamp(sk.moonX, 0, 1))) + ')' + (sk.moonWaxing ? '' : ' scale(-1 1)') };
    }

    /* --- sky layer --- */
    (() => {
        const a = skyAttrs(sky), rs = rngFor(seed, 'stars'), rc = rngFor(seed, 'clouds'), tw = [];
        let s = '<defs>' + lg('sky', 0, H * 0.6, [[0, 's0'], [0.52, 's1'], [1, 's2']])
            + rg('sg', [[0, 'gl', 1], [0.16, 'gl', 0.6], [0.45, 'gl', 0.18], [1, 'gl', 0]])
            + rg('hg', [[0, 'hg', 0.95], [0.5, 'hg', 0.35], [1, 'hg', 0]])
            + rg('mg', [[0, 'mo', 0.5], [0.3, 'mo', 0.15], [1, 'mo', 0]]) + '</defs>'
            + '<rect x="0" y="0" width="' + W + '" height="' + n1(H * 0.66) + '" ' + url('sky') + '/>'
            + '<ellipse class="fo-hglow" cx="' + a.sx + '" cy="' + a.hy + '" rx="' + n1(W * 0.8) + '" ry="' + n1(H * 0.2) + '" ' + url('hg') + '/>'
            + '<circle class="fo-sglow" cx="' + a.sx + '" cy="' + a.sy + '" r="' + n1(U * 0.44) + '" ' + url('sg') + '/>';
        let sd = '', cd = '', ce = '';
        const ns = Math.round(72 * W / 390);
        for (let i = 0; i < ns; i++) {
            const x = rs() * W, y = pow(rs(), 1.3) * H * 0.5, big = rs() < 0.14, rad = (big ? 1.05 : 0.45 + rs() * 0.4) * max(0.85, Math.sqrt(k));
            if (y > skyline(x) - 6) continue;
            if (big && tw.length < 6) tw.push([x, y, rad]); else sd += dot(x, y, rad);
        }
        for (let i = 0; i < 3; i++) {                        // a few stacked streaks of cloud that catch the low light
            const cx = W * ([0.74, 0.2, 0.5][i] + (rc() - 0.5) * 0.12), cy = H * ([0.21, 0.3, 0.1][i] + rc() * 0.035), w = W * ([0.34, 0.26, 0.2][i] + rc() * 0.1), hh = H * (0.0075 + rc() * 0.004);
            cd += leaf(cx - w / 2, cy, cx + w / 2, cy, hh) + leaf(cx - w * 0.3, cy - hh * 0.95, cx + w * 0.28, cy - hh * 0.95, hh * 0.9) + leaf(cx - w * 0.04, cy + hh * 1.15, cx + w * 0.44, cy + hh * 1.15, hh * 0.6);
            ce += leaf(cx - w * 0.4, cy + hh * 0.55, cx + w * 0.34, cy + hh * 0.55, hh * 0.4);
        }
        s += '<g class="fo-cloud">' + pa('fo-c-c1', cd) + pa('fo-c-c2', ce) + '</g>' + pa('fo-stars fo-c-st', sd)
            + '<g class="fo-moon" transform="' + a.mt + '"><circle r="' + n1(U * 0.13) + '" ' + url('mg') + '/><circle class="fo-c-mo" opacity=".07" r="' + n1(U * 0.027) + '"/><path class="fo-moonlit fo-c-mo" transform="' + a.mr + '" d="' + a.md + '"/></g>'
            + '<circle class="fo-sun fo-c-su" cx="' + a.sx + '" cy="' + a.sy + '" r="' + a.sr + '"/>';
        nodes.push({ cls: 'fo-l fo-sky', box: [0, 0, W, H * 0.66], html: s });
        nodes.push({ cls: 'fo-tws', kids: tw.map((t, i) => ({ cls: 'fo-tw', box: [t[0] - 3, t[1] - 3, 6, 6], style: 'animation-duration:' + (3.2 + i * 0.9) + 's;animation-delay:-' + (i * 1.7) + 's', html: '<path class="fo-c-st" d="' + dot(t[0], t[1], t[2]) + '"/>' })) });
    })();

    /* --- far ridges: a tree-line texture on top, each fading into mist at its foot --- */
    (() => {
        const r = rngFor(seed, 'ridges');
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
        const s = '<defs>' + lg('r1', tops[0], H * 0.55, [[0, 'r1'], [1, 'h1']]) + lg('r2', tops[1], H * 0.59, [[0, 'r2'], [1, 'h2']]) + lg('r3', tops[2], H * 0.625, [[0, 'r3'], [1, 'h3']]) + '</defs>'
            + '<path ' + url('r1') + ' d="' + line(ridge[0], 7 * k, 0.9 * k, yb) + '"/>'
            + '<path ' + url('r2') + ' d="' + line(ridge[1], 3.6 * k, 2.6 * k, yb) + '"/>'
            + '<path ' + url('r3') + ' d="' + line(ridge[2], 4.4 * k, 5 * k, yb) + '"/>';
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
        let s = '<defs>' + rg(tag, [[0, 'mi', 1], [0.5, 'mi', 0.5], [1, 'mi', 0]]) + '</defs>';
        for (let i = 0; i < n; i++) s += '<ellipse cx="' + n1(W * (-0.2 + (i + r() * 0.8) * 1.4 / n)) + '" cy="' + n1(yc + (r() - 0.5) * hh * 0.3) + '" rx="' + n1(W * (0.26 + r() * 0.22)) + '" ry="' + n1(hh * (0.28 + r() * 0.2)) + '" ' + url(tag) + '/>';
        nodes.push({ cls: 'fo-mist ' + cls, box: [-0.25 * W, yc - hh / 2, 1.5 * W, hh], html: s });
    };
    mist('fo-mist-a', 'ma', H * 0.578, H * 0.12, 4);

    /* --- the forest walls: two dense rows of silhouettes; the near one opens where the path goes in --- */
    const nWeeks = o.weeks.length, slots = groveSlots(seed);
    (() => {
        const row = (tag, yBase, hMin, hMax, gap, mass, notch, yb) => {
            const r = rngFor(seed, tag);
            let d = 'M' + P(-8, yb) + 'L' + P(-8, yBase(-8) - mass), l = '', yp = yBase(-8) - mass;
            for (let x = -8; x < W + 8;) {
                const st = (6 + r() * 8) * k, nt = notch ? notch((x + st / 2) / W) : 0, y0 = yBase(x + st) - mass * (1 - nt * 0.9);
                d += 'Q' + P(x + st / 2, min(yp, y0) - (1.5 + r() * 3.5) * k * (1 - nt)) + ' ' + P(x + st, y0);
                x += st; yp = y0;
            }
            d += 'L' + P(W + 8, yb) + 'Z';
            for (let x = -10 * k + r() * gap; x < W + 10 * k; x += gap * (0.55 + r() * 0.9)) {
                const nt = notch ? notch(x / W) : 0, h = lerp(hMin, hMax, pow(r(), 1.4)) * (1 - nt * 0.6), v = r(), y = yBase(x) + 1;
                if (nt > 0.55) continue;
                const t = v < 0.42 ? sPine(x, y, h * 1.12, r) : v < 0.66 ? sCypress(x, y, h * 1.2, r) : sRound(x, y, h * 0.85, r);
                d += t.d; l += t.l;
            }
            return { d, l };
        };
        const dens = clamp((nWeeks - slots.length) / 60, 0, 1);    // years of training thicken the wall
        const m1 = row('m1', (x) => gy(x) - H * 0.036, 0.04 * U, 0.068 * U, 9 * k, 0.02 * U, null, H * 0.69);
        const m2 = row('m2', (x) => gy(x) - H * 0.004, 0.06 * U, 0.105 * U, (21 - 6 * dens) * k, 0.016 * U, (xf) => Math.exp(-pow((xf - XV) / 0.04, 2)), H * 0.69);
        const s = '<defs>' + lg('m1', H * 0.55, H * 0.64, [[0, 'm1'], [1, 'h4']]) + lg('m2', H * 0.55, H * 0.67, [[0, 'm2'], [0.55, 'm2'], [1, 'h5']]) + '</defs>'
            + '<path ' + url('m1') + ' d="' + m1.d + '"/>' + pa('fo-rim fo-c-rm', m2.d) + '<path ' + url('m2') + ' d="' + m2.d + '"/>' + pa('fo-c-mh fo-o6', m2.l);
        nodes.push({ cls: 'fo-l fo-mid', box: [0, H * 0.49, W, H * 0.2], html: s });
    })();
    mist('fo-mist-b', 'mb', H * 0.648, H * 0.075, 3);

    /* --- the clearing --- */
    const wk = o.weeks.slice().reverse();                    // newest first
    const slotPx = (sl) => ({ x: sl.fx * W, y: sl.fy * H, s: sl.s, band: sl.s >= 0.9 ? 0 : sl.s >= 0.64 ? 1 : sl.s >= 0.45 ? 2 : 3 });
    const oak = heroOak(W * OAK_X, H * (YV + (YF - YV) * OAK_S), U, o.level, seed);
    const trees = {}, items = [];
    let shade = oak.shadow, pool = null;
    wk.slice(0, MAX_GROVE).forEach((w, i) => {
        if (!slots[i]) return;
        const t = weekTree(w, slotPx(slots[i]), U, seed);
        t.slot = slots[i]; t.sway = i < 5 && t.stage >= 2; t.week = w;
        trees[w.key] = t; items.push(t);
        if (t.stage >= 2) shade += ell(t.x + t.rx * 0.08, t.y + 0.8, max(3, t.rx * 0.86), max(1.2, t.rx * 0.2));
        if (w.current && !pool) pool = [t.x, t.y + 1, max(0.062 * U * t.s, t.rx * 1.35)];
        const hw = max(t.rx, 19 * k) + 2;
        hits.push({ type: 'week', key: w.key, x0: (t.cx || t.x) - hw, x1: (t.cx || t.x) + hw, y0: min(t.top - 5, t.y - 36 * k), y1: t.y + 9 * k, z: t.y });
    });
    if (!pool && o.level <= 2 && !items.length) pool = [oak.x, oak.y + 1, 0.075 * U];
    const rock = (() => { const fy = YV + (YF - YV) * 0.7, td = (fy - GY) / (1 - GY); return [W * (pathC(td) + pathW(td) + 0.04), H * fy, 0.021 * U]; })();
    (() => {
        const r = rngFor(seed, 'meadow');
        let s = '<defs>' + lg('gg', H * GY, H * 0.74, [[0, 'g1'], [1, 'gb']]) + lg('g2', H * 0.715, H * 0.84, [[0, 'ga'], [1, 'gc']]) + lg('g3', H * 0.8, H, [[0, 'gb'], [0.75, 'g2'], [1, 'g3']])
            + lg('pg', H * GY, H, [[0, 'pb'], [1, 'pa']]) + rg('po', [[0, 'po', 0.9], [0.5, 'po', 0.35], [1, 'po', 0]]) + '</defs>';
        const roll = (f) => { let d = 'M' + P(-6, H + 2) + 'L' + P(-6, H * f(0)); for (let i = 1; i <= 6; i++) d += 'Q' + P(W * (i - 0.5) / 6, H * f((i - 0.5) / 6) * 2 - H * (f((i - 1) / 6) + f(i / 6)) / 2) + ' ' + P(W * i / 6 + (i === 6 ? 6 : 0), H * f(i / 6)); return d + 'L' + P(W + 6, H + 2) + 'Z'; };
        const ph = (hashStr(String(seed)) % 628) / 100;
        s += '<path ' + url('gg') + ' d="' + roll((u) => GY + 0.006 * sin(u * 5 + hashStr(String(seed)) % 7)) + '"/>'
            + '<path ' + url('g2') + ' d="' + roll((u) => 0.733 + 0.011 * sin(u * 4.1 + ph) - 0.012 * u) + '"/>'
            + '<path ' + url('g3') + ' d="' + roll((u) => 0.818 - 0.014 * sin(u * PI) + 0.006 * sin(u * 7 + ph)) + '"/>'
            + '<ellipse class="fo-glade" cx="' + n1(W * 0.56) + '" cy="' + n1(H * 0.76) + '" rx="' + n1(W * 0.5) + '" ry="' + n1(H * 0.085) + '" ' + url('po') + '/>';
        const edge = (wide) => {
            const lp = [], rp = [];
            for (let i = 0; i <= 8; i++) { const td = pow(i / 8, 1.3) * 1.03, c = pathC(min(td, 1)), hw = pathW(td) * wide + (wide > 1 ? 0.004 : 0), y = H * (GY + (1 - GY) * td) - 1; lp.push([W * (c - hw), y]); rp.push([W * (c + hw), y]); }
            return smooth(lp.concat(rp.reverse()), 0.16);
        };
        s += pa('fo-c-pa fo-o3', edge(1.45)) + '<path ' + url('pg') + ' d="' + edge(1) + '"/>';
        let tuft = '', flo = '';
        for (let i = 0; i < 40; i++) {                       // grass tufts and small flowers, larger towards the viewer
            const td = pow(r(), 0.8), x = r() * W, y = H * (GY + (1 - GY) * td) + 2, sc = lerp(0.35, 1.2, td) * k, a = r();
            if (abs(x - pathC(td) * W) < pathW(td) * W + 5 * k || td > 0.86) continue;
            if (i % 3 === 0) continue;
            tuft += blade(x, y, (5 + a * 4) * sc, -0.5, 1.8 * sc, 1.2 * sc) + blade(x + sc, y, (6.5 + a * 4) * sc, 0.05, 1.8 * sc, -0.6 * sc) + blade(x + 2 * sc, y, (4.5 + a * 3) * sc, 0.6, 1.8 * sc, -1.2 * sc);
        }
        let fl2 = '';
        [[0.1, 0.3], [0.88, 0.4], [0.27, 0.6], [0.76, 0.68], [0.93, 0.14], [0.47, 0.2]].forEach((dv, j) => {   // wild flowers grow in drifts
            const td = dv[1] + (r() - 0.5) * 0.08, cx = (dv[0] + (r() - 0.5) * 0.06) * W, cy = H * (GY + (1 - GY) * td), sc = lerp(0.4, 1.15, td) * k, n = 6 + floor(r() * 4);
            for (let i = 0; i < n; i++) {
                const x = cx + (r() - 0.5) * 50 * sc, y = cy + (r() - 0.5) * 13 * sc, rad = (0.7 + r() * 0.5) * max(0.8, sc);
                if (abs(x - pathC(td) * W) < pathW(td) * W + 4 * k) continue;
                if ((i + j) % 3 === 0) fl2 += dot(x, y, rad); else flo += dot(x, y, rad);
            }
        });
        s += pa('fo-c-gt fo-o6', tuft) + pa('fo-c-fw', flo) + pa('fo-c-bk', fl2)
            + pa('fo-c-rk', cap(rock[0], rock[1], rock[2], rock[2] * 0.82, rock[2] * 0.16) + cap(rock[0] + rock[2] * 1.25, rock[1] + rock[2] * 0.15, rock[2] * 0.5, rock[2] * 0.4, rock[2] * 0.1))
            + pa('fo-c-rl fo-o6', cap(rock[0] - rock[2] * 0.2, rock[1] - rock[2] * 0.32, rock[2] * 0.62, rock[2] * 0.46, rock[2] * 0.14));
        /* weeks beyond the grove: small trees at the edge of the forest */
        let ed = '', el = '';
        const older = wk.slice(MAX_GROVE);
        for (let i = 0; i < older.length && MAX_GROVE + i < slots.length; i++) {
            if (!older[i].stage) continue;
            const sl = slots[MAX_GROVE + i], rr = rngFor(seed, 'wk', older[i].key), kind = speciesOf(seed, older[i].key), h = 0.165 * U * sl.s * STAGE_H[older[i].stage] * (0.9 + rr() * 0.2);
            if (h < 4) continue;
            const t = kind === 'pine' ? sPine(sl.fx * W, sl.fy * H, h, rr) : kind === 'cypress' ? sCypress(sl.fx * W, sl.fy * H, h * 1.15, rr) : sRound(sl.fx * W, sl.fy * H, h * 0.9, rr);
            ed += t.d; el += t.l;
        }
        s += pa('fo-shade fo-c-sh', shade);
        if (pool) s += '<ellipse class="fo-pool" cx="' + n1(pool[0]) + '" cy="' + n1(pool[1]) + '" rx="' + n1(pool[2]) + '" ry="' + n1(pool[2] * 0.3) + '" ' + url('po') + '/>';
        s += pa('fo-c-ed', ed) + pa('fo-c-el', el);
        /* the grove, far to near; the nearest few become their own layers so they can sway */
        const order = items.filter((t) => !t.sway).concat([oak]).sort((a, b) => a.y - b.y);
        let top = H * 0.6;
        order.forEach((t) => { s += t === oak ? '<g class="fo-oak">' + oak.html + '</g>' : t.html.replace('<g>', '<g data-k="' + escAttr(t.key) + '">'); top = min(top, t.top - 10 * k); });
        /* dark banks in the bottom corners */
        s += pa('fo-c-g3', 'M' + P(-4, H + 2) + 'L' + P(-4, H * 0.872) + 'Q' + P(W * 0.12, H * 0.864) + ' ' + P(W * 0.22, H * 0.928) + 'Q' + P(W * 0.29, H * 0.978) + ' ' + P(W * 0.345, H + 2) + 'Z'
            + 'M' + P(W * 0.655, H + 2) + 'Q' + P(W * 0.72, H * 0.972) + ' ' + P(W * 0.8, H * 0.918) + 'Q' + P(W * 0.9, H * 0.852) + ' ' + P(W + 4, H * 0.862) + 'L' + P(W + 4, H + 2) + 'Z');
        top = max(0, top);
        nodes.push({ cls: 'fo-l fo-front', box: [0, top, W, H - top], html: s });
    })();
    nodes.push({ cls: 'fo-fauna', fauna: true, kids: [] });
    items.filter((t) => t.sway).sort((a, b) => a.y - b.y).forEach((t, i) => {
        const padX = t.rx * 0.3 + 8 * k, bx = min(t.cx - t.rx, t.x) - padX, bw = max(t.cx + t.rx, t.x) + padX - bx, by = t.top - t.h * 0.12 - 6 * k, bh = t.y + 5 * k - by;
        nodes.push({ cls: 'fo-sway', box: [bx, by, bw, bh], attr: 'data-k="' + escAttr(t.key) + '"', html: t.html,
            style: 'transform-origin:' + n1((t.x - bx) / bw * 100) + '% ' + n1((t.y - by) / bh * 100) + '%;animation-duration:' + (6.5 + i * 1.3) + 's;animation-delay:-' + (i * 2.3) + 's' });
    });
    mist('fo-mist-c', 'mc', H * 0.68, H * 0.06, 3);

    /* --- foreground: dark ferns and grasses frame the bottom corners --- */
    (() => {
        const corner = (tag, sx, flip) => {
            const r = rngFor(seed, tag), m = flip ? -1 : 1, X = (f) => W * (flip ? 1 - f : f);
            const stem = (f, len, ang) => {                  // an umbel on its rays
                const x0 = X(f), y0 = H * 1.0, x1 = x0 + m * sin(ang) * len, y1 = y0 - cos(ang) * len, jx = lerp(x0, x1, 0.8), jy = lerp(y0, y1, 0.8);
                return limb(x0, y0, x1, y1, 2 * k, 1.1 * k, m * len * 0.05) + cap(x1, y1 + 1 * k, 4.6 * k, 2.4 * k, 0.5 * k)
                    + limb(jx, jy, x1 - 7 * k, y1 + 2.6 * k, 1.1 * k, 0.8 * k, 0) + cap(x1 - 7 * k, y1 + 3 * k, 3.2 * k, 1.7 * k, 0.4 * k)
                    + limb(jx, jy, x1 + 7.4 * k, y1 + 2 * k, 1.1 * k, 0.8 * k, 0) + cap(x1 + 7.4 * k, y1 + 2.4 * k, 3.4 * k, 1.8 * k, 0.4 * k);
            };
            const ear = (f, len, ang) => {                   // a grass stalk bowing under its seed head
                const x0 = X(f), y0 = H * 1.0, a = m * ang, x1 = x0 + sin(a) * len, y1 = y0 - cos(a) * len, hl = 11 * k;
                return blade(x0, y0, len, a, 2.2 * k, m * 5 * k) + leaf(x1 - sin(a) * 1.5 * k, y1 + cos(a) * 1.5 * k, x1 + sin(a + m * 0.75) * hl, y1 - cos(a + m * 0.75) * hl, 2.3 * k);
            };
            let back = cloud(X(0.03), H * 0.985, W * 0.115, H * 0.05, 7, r, 0.4) + cloud(X(0.18), H * 1.005, W * 0.09, H * 0.036, 6, r, 0.4);
            for (let i = 0; i < 6; i++) back += blade(X(0.0 + i * 0.045 + r() * 0.02), H * 0.99, U * (0.07 + r() * 0.06), m * (-0.35 + r() * 1.1), 3.4 * k, m * (r() - 0.25) * 7 * k);
            let front = cloud(X(-0.01), H * 1.005, W * 0.09, H * 0.042, 6, r, 0.4) + cloud(X(0.11), H * 1.012, W * 0.07, H * 0.028, 5, r, 0.4) + stem(0.06, U * (0.115 + r() * 0.03), -0.04 + r() * 0.14) + ear(0.19, U * (0.1 + r() * 0.03), 0.25 + r() * 0.2) + ear(0.125, U * (0.13 + r() * 0.03), 0.08 + r() * 0.15) + ear(0.25, U * (0.07 + r() * 0.02), 0.5 + r() * 0.2);
            for (let i = 0; i < 8; i++) front += blade(X(-0.01 + i * 0.036 + r() * 0.02), H * 1.004, U * (0.045 + r() * 0.06), m * (-0.55 + r() * 1.25), 3 * k, m * (r() - 0.3) * 6 * k);
            nodes.push({ cls: 'fo-fern ' + (flip ? 'fo-fern-r' : 'fo-fern-l'), box: [flip ? W * 0.58 : -W * 0.03, H * 0.74, W * 0.45, H * 0.27], html: pa('fo-c-f2', back) + pa('fo-c-f1', front) });
        };
        corner('fernL', 0, false); corner('fernR', 1, true);
    })();

    /* --- sprites: fireflies, a falling leaf, the eagle --- */
    (() => {
        const r = rngFor(seed, 'fire'), kids = [];
        for (let i = 0; i < 10; i++) {
            const x = W * (0.07 + r() * 0.86), y = H * (0.63 + r() * 0.27), q = 8 * k, v = () => n1((r() - 0.5) * 34 * k) + 'px';
            kids.push({ cls: 'fo-ff', box: [x - q, y - q, q * 2, q * 2], style: '--ax:' + v() + ';--ay:' + v() + ';--bx:' + v() + ';--by:' + v() + ';--cx:' + v() + ';--cy:' + v() + ';animation-duration:' + n1(11 + r() * 9) + 's;animation-delay:-' + n1(r() * 12) + 's',
                kids: [{ cls: 'fo-ffi', box: [x - q, y - q, q * 2, q * 2], style: 'animation-duration:' + n1(3.4 + r() * 3.2) + 's;animation-delay:-' + n1(r() * 5) + 's',
                    html: '<circle class="fo-c-ff" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(5.2 * k) + '" opacity=".13"/><circle class="fo-c-ff" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(2.7 * k) + '" opacity=".3"/><circle class="fo-c-ff" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(1.15 * k) + '"/>' }] });
        }
        nodes.push({ cls: 'fo-ffs', kids });
        const lv = [];
        for (let i = 0; i < 2; i++) {
            const x = (oak.cx || oak.x) + (i ? 0.3 : -0.2) * (oak.rx || U * 0.1) + W * 0.02, y = oak.level >= 3 ? oak.top + (oak.y - oak.top) * 0.45 : H * 0.5, q = 5 * k;
            lv.push({ cls: 'fo-leaf', box: [x - q, y - q, q * 2, q * 2], style: '--lx:' + n1((i ? 46 : -38) * k) + 'px;--ly:' + n1(oak.y - y + 6 * k) + 'px;animation-duration:' + (13 + i * 5) + 's;animation-delay:-' + (i * 7) + 's',
                html: '<path class="fo-c-ol0" d="' + leaf(x - 3.4 * k, y + 1 * k, x + 3.4 * k, y - 1 * k, 1.9 * k) + '"/>' });
        }
        nodes.push({ cls: 'fo-leaves', kids: lv });
        if (o.wildlife.indexOf('eagle') >= 0) {
            const ex = W * 0.7, ey = H * 0.2, m = animalMarkup('eagle', ex, ey, U, false, 1);
            nodes.push({ cls: 'fo-eagle', box: [ex - m.w * 0.6, ey - m.w * 0.3, m.w * 1.2, m.w * 0.6], style: '--ex:' + n1(-W * 0.16) + 'px;--ey:' + n1(H * 0.035) + 'px', kids: [{ cls: 'fo-eagle-i', box: [ex - m.w * 0.6, ey - m.w * 0.3, m.w * 1.2, m.w * 0.6], html: m.html }] });
            hits.push({ type: 'animal', key: 'eagle', x0: ex - 26 * k, x1: ex + 26 * k, y0: ey - 22 * k, y1: ey + 22 * k, z: 3000, only: 'eagle' });
        }
    })();

    /* --- tap targets for the oak --- */
    if (oak.level >= 3) {
        hits.push({ type: 'oak', key: 'oak', x0: oak.cx - oak.rx, x1: oak.cx + oak.rx, y0: oak.top, y1: oak.y - (oak.y - oak.top) * 0.3, z: oak.y });
        hits.push({ type: 'oak', key: 'oak', x0: oak.x - max(22 * k, oak.tw * 1.6), x1: oak.x + max(22 * k, oak.tw * 1.6), y0: oak.top, y1: oak.y + 9 * k, z: oak.y });
    } else hits.push({ type: 'oak', key: 'oak', x0: oak.x - 26 * k, x1: oak.x + 26 * k, y0: oak.y - 44 * k, y1: oak.y + 12 * k, z: oak.y });

    /* --- wildlife: where each animal lives; the layer is refilled when the time of day changes the cast --- */
    function fauna(shown) {
        const SPOT = { A: [0.345, 0.805], B: [0.685, 0.818], C: [0.488, 0.768] }, WANT = { deer: 'CA', fox: 'CBA', hare: 'ABC', hedgehog: 'BA', badger: 'ABC' };
        const used = {}, fh = [];
        let s = '', x0 = W, y0 = H, x1 = 0, y1 = 0, branchUsed = false;
        shown.forEach((nm) => {
            let x, y, flip = false, sc = 1;
            if (nm === 'eagle') return;
            if (WANT[nm]) {
                const sp = WANT[nm].split('').filter((c) => !used[c])[0];
                if (!sp) return;
                used[sp] = 1; x = SPOT[sp][0] * W; y = SPOT[sp][1] * H; sc = sp === 'C' ? 0.9 : 1;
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
    /* one week-tree redrawn at another stage (the "before" picture of a growth animation) */
    function treeAt(key, stage) {
        const t = trees[key];
        return t ? weekTree(Object.assign({}, t.week, { stage }), slotPx(t.slot), U, seed) : null;
    }
    return { W, H, U, nodes, hits, trees, oak, fauna, treeAt, skyAttrs, skyY: H * 0.5 };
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
function paletteCss(sc, pal, sky, U, season, shown) {
    const hx = pal.hex, a = pal.a, k = U / 490, r3 = (v) => Math.round(v * 1000) / 1000;
    let s = '';
    Object.keys(hx).forEach((n) => { s += sc + ' .fo-c-' + n + '{fill:' + hx[n] + '}' + sc + ' .fo-s-' + n + '{stop-color:' + hx[n] + '}'; });
    const night = sstep(2, -11, sky.alt), star = sstep(-3.5, -11, sky.alt), fire = sstep(-3, -9, sky.alt), bird = sstep(-1, 5, sky.alt);
    const lx = (clamp(night > 0.6 ? sky.moonX : sky.sunX, 0, 1) - 0.5) * 2;   // the rim light leans to the sun, or to the moon
    const rx = r3(lx * 1.7 * k), ry = r3(-(0.55 + 0.75 * (1 - abs(lx))) * k);
    const op = (cls, v) => { s += sc + ' ' + cls + '{opacity:' + r3(clamp(v, 0, 1)) + '}'; };
    const show = (cls, v, on) => { s += sc + ' ' + cls + (v > 0.03 && on !== false ? '{opacity:' + r3(min(1, v)) + '}' : '{display:none}'); };
    op('.fo-o3', 0.3); op('.fo-o4', 0.4); op('.fo-o6', 0.6);
    op('.fo-mist', a.mist); op('.fo-mist-c', a.mist * 0.4);
    op('.fo-sglow', a.glow); op('.fo-hglow', a.hz); op('.fo-cloud', a.cloud);
    op('.fo-shade', a.shade); op('.fo-pool', a.pool); op('.fo-glade', a.pool * 0.5);
    op('.fo-stars', star); op('.fo-sun', sstep(-7, -2.5, sky.alt));
    op('.fo-moon', sky.moonY > -0.06 ? 0.12 + 0.88 * sstep(0.1, 0.8, night) : 0);
    s += sc + ' .fo-rim{opacity:' + r3(a.rim) + ';transform:translate(' + rx + 'px,' + ry + 'px)}' + sc + ' .fo-rim2{transform:translate(' + r3(rx * 1.9) + 'px,' + r3(ry * 1.9) + 'px)}';
    show('.fo-tws', star, star > 0.45); show('.fo-ffs', fire * 0.95); show('.fo-flock', bird * 0.85);
    show('.fo-leaves', 1, season === 'autumn'); show('.fo-eagle', 1, shown.indexOf('eagle') >= 0);
    return { css: s, rim: [rx, ry] };
}

/* ---------- mount ---------- */
const SEASONS = ['evergreen', 'spring', 'summer', 'autumn', 'winter'];
let UID = 0;
function normalise(p, prev) {
    const o = prev || { seed: 1, level: 0, weeks: [], wildlife: [], season: 'evergreen', motion: null, sky: null, hour: null, onTap: null, headroom: 0.19 };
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
    let elSun, elGlow, elHz, elMoon, elLit, elFauna;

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
    const signature = () => o.seed + '|' + o.level + '|' + (o.wildlife.indexOf('eagle') >= 0 ? 1 : 0) + '|' + W + 'x' + H + '|' + o.weeks.map((w) => w.key + ':' + w.stage + (w.full ? 'f' : '') + w.bloom + (w.current ? 'c' : '')).join(',');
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
        styleEl.textContent = paletteCss(scope, pal, sky, scene.U, o.season, shown).css;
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
        if (elMoon) elMoon.setAttribute('transform', a.mt);
        if (elLit) { elLit.setAttribute('d', a.md); elLit.setAttribute('transform', a.mr); }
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
        elSun = stage.querySelector('.fo-sun'); elGlow = stage.querySelector('.fo-sglow'); elHz = stage.querySelector('.fo-hglow');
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
        paint(); moveSky(); applyMotion();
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
        const old = scene.treeAt(key, from), k = scene.U / 490;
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
            + liveNode({ cls: 'fo-grow-new', box, style: org + ';--g0:' + n1(g0 * 100) / 100, html: t.html }, W, H);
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
        const sc = Math.abs(lh - H) < 2 ? scene : buildScene(lw, lh, o, uid + 'x', sky);
        const css = paletteCss(scope, pal, sky, sc.U, o.season, shown), fn = sc.fauna(shown).node;
        let body = '';
        for (let i = 0; i < sc.nodes.length; i++) body += stillNode(sc.nodes[i], fn);
        /* the rim offset is also written as an attribute: not every engine applies CSS transforms inside an SVG image */
        body = body.replace(/class="fo-rim fo-rim2 /g, 'transform="translate(' + n1(css.rim[0] * 1.9) + ' ' + n1(css.rim[1] * 1.9) + ')" class="fo-rim fo-rim2 ')
            .replace(/class="fo-rim fo-c/g, 'transform="translate(' + css.rim[0] + ' ' + css.rim[1] + ')" class="fo-rim fo-c');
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
