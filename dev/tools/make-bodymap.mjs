// Builds parts/35-bodymap-data.js: the muscle figure (front + back) as compact SVG path data.
// Source shapes: react-native-body-highlighter 3.2.0 (MIT, Copyright (c) 2022 ELABBASSI Hicham), kept in
// assets/bodymap-source.json (already split into view / region / side). This tool:
//   • keeps the body outline and the regions the app has muscles for (plus a few neutral ones),
//   • crops each view to its own box, scales it to 500 units high,
//   • rounds every coordinate to a whole unit (absolute error ≤ 0.5 unit, no drift) and writes relative commands,
//   • merges all shapes of one muscle in one view into a single path.
// No dependencies.   Usage: node tools/make-bodymap.mjs [--check]
import fs from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const src = JSON.parse(fs.readFileSync(ROOT + 'assets/bodymap-source.json', 'utf8'));
const HU = 500;
/* source region → app muscle id (MUSCLES in parts/31-data.js); '-' = neutral shape, never coloured */
const MAP = { chest:'chest', 'upper-back':'back', trapezius:'traps', 'lower-back':'lowerback', deltoids:'shoulders', biceps:'biceps', triceps:'triceps',
  forearm:'forearms', abs:'abs', obliques:'abs', gluteal:'glutes', quadriceps:'quads', hamstring:'hamstrings', calves:'calves',
  adductors:'-', tibialis:'-', neck:'-' };
const NARGS = { M:2, L:2, H:1, V:1, C:6, S:4, Q:4, T:2, A:7 };

function parse(d){
  const out = []; let i = 0, cmd = null; const n = d.length;
  const ws = (c) => c === ' ' || c === ',' || c === '\n' || c === '\t' || c === '\r';
  const skip = () => { while(i < n && ws(d[i])) i++; };
  const num = () => { skip(); const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i, i + 48)); if(!m) throw new Error('number expected at ' + i + ': "' + d.slice(i, i + 16) + '"'); i += m[0].length; return parseFloat(m[0]); };
  const flag = () => { skip(); const c = d[i]; if(c !== '0' && c !== '1') throw new Error('arc flag expected at ' + i); i++; return +c; };
  for(;;){
    skip(); if(i >= n) break;
    if(/[a-zA-Z]/.test(d[i])){ cmd = d[i++]; if(cmd === 'z' || cmd === 'Z'){ out.push(['Z']); continue; } }
    else if(!cmd || cmd === 'z' || cmd === 'Z') throw new Error('unexpected data at ' + i);
    const up = cmd.toUpperCase(), k = NARGS[up];
    if(!k) throw new Error('unknown command ' + cmd);
    const a = up === 'A' ? [num(), num(), num(), flag(), flag(), num(), num()] : Array.from({length: k}, num);
    out.push([cmd, ...a]);
    if(cmd === 'M') cmd = 'L'; else if(cmd === 'm') cmd = 'l';
  }
  return out;
}
/* → absolute segments [['M',x,y] | ['L',x,y] | ['C',x1,y1,x2,y2,x,y] | ['S',x2,y2,x,y] | ['Q',x1,y1,x,y] | ['T',x,y] | ['A',rx,ry,rot,large,sweep,x,y] | ['Z']] */
function toAbs(segs){
  const out = []; let x = 0, y = 0, sx = 0, sy = 0;
  for(const s of segs){
    const c = s[0], up = c.toUpperCase(), rel = c !== up, a = s.slice(1);
    if(up === 'Z'){ out.push(['Z']); x = sx; y = sy; continue; }
    if(up === 'H'){ x = rel ? x + a[0] : a[0]; out.push(['L', x, y]); continue; }
    if(up === 'V'){ y = rel ? y + a[0] : a[0]; out.push(['L', x, y]); continue; }
    if(up === 'A'){ const nx = rel ? x + a[5] : a[5], ny = rel ? y + a[6] : a[6]; out.push(['A', a[0], a[1], a[2], a[3], a[4], nx, ny]); x = nx; y = ny; continue; }
    const b = a.map((v, i) => rel ? v + (i % 2 ? y : x) : v);
    out.push([up, ...b]); x = b[b.length - 2]; y = b[b.length - 1];
    if(up === 'M'){ sx = x; sy = y; }
  }
  return out;
}
function box(list){
  const b = [1e9, 1e9, -1e9, -1e9];
  for(const segs of list) for(const s of segs){
    const a = s.slice(1), from = s[0] === 'A' ? 5 : 0;
    for(let i = from; i + 1 < a.length; i += 2){ b[0] = Math.min(b[0], a[i]); b[1] = Math.min(b[1], a[i + 1]); b[2] = Math.max(b[2], a[i]); b[3] = Math.max(b[3], a[i + 1]); }
  }
  return b;
}
function emit(segs, tx, ty, k){
  let out = '', ex = 0, ey = 0, sx = 0, sy = 0, last = '';
  const R = Math.round;
  const put = (c, nums) => {
    let str = c === last && c !== 'm' ? '' : c;
    nums.forEach((v, i) => { const t = String(v); str += ((i > 0 || (str === '' )) && t[0] !== '-') ? ' ' + t : t; });
    out += str; last = c;
  };
  for(const s of segs){
    const c = s[0];
    if(c === 'Z'){ out += 'z'; last = 'z'; ex = sx; ey = sy; continue; }
    const a = s.slice(1);
    if(c === 'A'){
      const X = R((a[5] - tx) * k), Y = R((a[6] - ty) * k);
      put('a', [Math.max(1, R(a[0] * k * 10) / 10), Math.max(1, R(a[1] * k * 10) / 10), R(a[2]), a[3], a[4], X - ex, Y - ey]); ex = X; ey = Y; continue;
    }
    const p = a.map((v, i) => R((v - (i % 2 ? ty : tx)) * k));
    const X = p[p.length - 2], Y = p[p.length - 1];
    if(c === 'M'){
      /* the first move of a shape is absolute, so shapes of one muscle can simply be concatenated */
      if(out === ''){ out = 'M' + X + (Y < 0 ? '' : ' ') + Y; last = 'M'; } else put('m', [X - ex, Y - ey]);
      ex = X; ey = Y; sx = X; sy = Y; continue;
    }
    if(c === 'L'){
      if(X === ex && Y === ey) continue;
      if(Y === ey) put('h', [X - ex]); else if(X === ex) put('v', [Y - ey]); else put('l', [X - ex, Y - ey]);
      ex = X; ey = Y; continue;
    }
    put(c.toLowerCase(), p.map((v, i) => v - (i % 2 ? ey : ex))); ex = X; ey = Y;
  }
  return out;
}

const views = {};
for(const view of ['front', 'back']){
  const outline = (src.outline[view] || []).map((d) => toAbs(parse(d)));
  const regs = src.regions.filter((r) => r.view === view && MAP[r.region]).map((r) => ({m: MAP[r.region], segs: toAbs(parse(r.d))}));
  const b = box([...outline, ...regs.map((r) => r.segs)]);
  const pad = (b[3] - b[1]) * 0.006;
  const tx = b[0] - pad, ty = b[1] - pad, k = HU / (b[3] - b[1] + 2 * pad);
  const by = {};
  for(const r of regs) by[r.m] = (by[r.m] || '') + emit(r.segs, tx, ty, k);
  const neutral = by['-'] || ''; delete by['-'];
  views[view] = { w: Math.ceil((b[2] - b[0] + 2 * pad) * k), h: HU, o: outline.map((s) => emit(s, tx, ty, k)).join(''), x: neutral, m: by };
}
const muscles = [...new Set([...Object.keys(views.front.m), ...Object.keys(views.back.m)])];
const data = { f: views.front, b: views.back };
const js = `/* GENERATED by tools/make-bodymap.mjs — do not edit by hand.
   Muscle figure shapes adapted (cropped, scaled, simplified, merged per muscle) from
   react-native-body-highlighter 3.2.0 — MIT License — Copyright (c) 2022 ELABBASSI Hicham.
   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
   to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
   copyright notice and this permission notice shall be included in all copies or substantial portions of the
   Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
   LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT
   SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
   OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
   DEALINGS IN THE SOFTWARE.
   f = front, b = back: {w, h (viewBox), o (body outline), x (neutral muscles), m {muscleId: path}} */
const BODYMAP_DATA = ${JSON.stringify(data)};
`;
const target = ROOT + 'parts/35-bodymap-data.js';
if(process.argv.includes('--check')){
  const cur = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  console.log(cur === js ? 'bodymap data is up to date' : 'bodymap data DIFFERS from the generator output'); process.exit(cur === js ? 0 : 1);
}
fs.writeFileSync(target, js);
console.log('wrote parts/35-bodymap-data.js', js.length, 'bytes;', 'front', views.front.w + 'x' + HU, 'back', views.back.w + 'x' + HU, 'muscles:', muscles.join(' '));
