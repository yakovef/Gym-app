/* =====================================================================
   BODYMAP — the muscle figure (front + back), one hue in five steps.
   Shared by Progress (weekly sets per muscle), the workout summary and the
   builder preview. Data: 35-bodymap-data.js (generated, MIT-licensed shapes).

     BodyMap.svg(values, opts) → html
        values  {muscleId: 0..1}   0 or missing = not trained (resting colour)
        opts    {view:'both'|'front'|'back', h: figure height in px (default 220),
                 act: action name → every muscle becomes a button (data-m = muscle id),
                 sel: muscleId to outline, label: aria-label, cls: extra class}
     BodyMap.level(v) → 0..5       the step a value falls in
     BodyMap.legend(lo, hi) → html a small "less … more" key
     BodyMap.muscles               the muscle ids that have a shape
     BodyMap.has(muscleId)
   ===================================================================== */
const BodyMap = (() => {
  'use strict';
  const DATA = (typeof BODYMAP_DATA === 'object' && BODYMAP_DATA) || null;
  const muscles = DATA ? Array.from(new Set(Object.keys(DATA.f.m).concat(Object.keys(DATA.b.m)))) : [];
  const level = (v) => (!isNum(v) || v <= 0) ? 0 : clamp(Math.ceil(v * 5 - 1e-9), 1, 5);
  function figure(side, values, o){
    const d = DATA[side];
    let h = `<svg class="bm-fig" viewBox="0 0 ${d.w} ${d.h}" aria-hidden="true" focusable="false"><path class="bm-body" d="${d.o}"/>`;
    if(d.x) h += `<path class="bm-m bm-x" d="${d.x}"/>`;
    for(const m in d.m){
      const lv = level(values[m]);
      h += `<path class="bm-m l${lv}${o.sel === m ? ' sel' : ''}" d="${d.m[m]}"${o.act ? ` data-act="${esc(o.act)}" data-m="${m}"` : ''}/>`;
    }
    return h + '</svg>';
  }
  function svg(values, opts){
    if(!DATA) return '';
    const o = opts || {}, v = values || {};
    const sides = o.view === 'front' ? ['f'] : o.view === 'back' ? ['b'] : ['f', 'b'];
    const label = o.label || 'Muscle map';
    return `<div class="bm${o.act ? ' bm-tap' : ''}${o.cls ? ' ' + esc(o.cls) : ''}" style="--bm-h:${Math.round(o.h || 220)}px" role="img" aria-label="${esc(label)}">${sides.map(s => figure(s, v, o)).join('')}</div>`;
  }
  function legend(lo, hi){
    return `<div class="bm-legend" aria-hidden="true"><span>${esc(lo || 'Less')}</span>${[1, 2, 3, 4, 5].map(i => `<i class="l${i}"></i>`).join('')}<span>${esc(hi || 'More')}</span></div>`;
  }
  return { svg, level, legend, muscles, has: (m) => muscles.includes(m), credit: 'Muscle figure: react-native-body-highlighter © 2022 Elabbassi Hicham (MIT)' };
})();
