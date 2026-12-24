// qa-phone 02: summarise the JSON results of qa-phone-01-tour (dedupe across screens).
import fs from 'fs';
const files = process.argv.slice(2).filter(a => !a.startsWith('--'));
const kind = (process.argv.find(a => a.startsWith('--kind=')) || '--kind=all').slice(7);
for (const f of files) {
  const res = JSON.parse(fs.readFileSync(f, 'utf8'));
  console.log('=====', res.tag, 'errors', JSON.stringify(res.errors || []).slice(0, 300), 'afterFinish', JSON.stringify(res.afterFinish));
  const agg = {};
  const add = (k, key, line, screen) => { agg[k] = agg[k] || new Map(); const m = agg[k]; if (!m.has(key)) m.set(key, { line, screens: [] }); m.get(key).screens.push(screen); };
  for (const [sc, v] of Object.entries(res.screens)) {
    if (v.over > 0) add('over', sc, 'doc overflow ' + v.over, sc);
    for (const x of v.wide) add('wide', x, x, sc);
    for (const x of v.clip) { if (x.how === 'ellipsis') add('ellipsis', x.el, `${x.el} "${x.text}" ${x.sw}>${x.cw}`, sc); else add('clip', x.how + x.el, `${x.how} | ${x.el} | "${x.text}" ${JSON.stringify({ sw: x.sw, cw: x.cw, sh: x.sh, ch: x.ch, L: x.L, R: x.R })}`, sc); }
    for (const x of v.contrast) add(x.dis ? 'contrastDisabled' : 'contrast', x.el + x.fg + x.bg, `${x.ratio} (need ${x.need}) fg ${x.fg} bg ${x.bg} ${x.fs}px/${x.fw || ''} op${x.op ?? ''} | ${x.el} | "${x.text}"`, sc);
    for (const x of v.complexFail) add('complex', x.el + x.fg, `p20 ${x.p20} p50 ${x.p50} mean ${x.mean} (need ${x.need}) fg ${x.fg} bgP20 ${x.bgP20} bgMean ${x.bgMean} ${x.fs}px/${x.fw} | ${x.el} | "${x.text}"`, sc);
    for (const x of v.touch) add('touch', x.el + x.act, `${x.w}x${x.h} (box ${x.box}) | ${x.act} | ${x.el} | "${x.text}"`, sc);
    for (const x of v.covered) add('covered', x.el + x.by, `${x.el} "${x.text}" rect ${x.rect} BY ${x.by}`, sc);
    for (const x of v.small) add('small', x, x, sc);
  }
  for (const k of Object.keys(agg)) { if (kind !== 'all' && !kind.split(',').includes(k)) continue; console.log('--', k, agg[k].size); for (const [, v] of agg[k]) console.log('  ', v.line, '  @', [...new Set(v.screens)].slice(0, 3).join(', ') + (v.screens.length > 3 ? ' +' + (v.screens.length - 3) : '')); }
}
