const E = { id: 'bench_bb' };
const go = (r, p) => 'go:' + r + (p ? ':' + JSON.stringify(p) : '');
export default [
  ['exercise page', [go('exercise', E)], []],
  ['exercise menu', [go('exercise', E)], ['[data-act="pg:exMore"]']],
  ['exercise records tab', [go('exercise', E)], ['[data-act="pg:exTab"] >> nth=1']],
  ['exercise history tab', [go('exercise', E)], ['[data-act="pg:exTab"] >> nth=2']],
  ['exercise how-to tab', [go('exercise', E)], ['[data-act="pg:exTab"] >> nth=3']],
  ['exercise volume metric', [go('exercise', E)], ['[data-act="pg:exMetric"] >> nth=2']],
  ['pins sheet', [go('progress'), 'js:document.querySelector(\'[data-act="pg:seg"][data-v="records"]\').click()'], ['[data-act="pg:pins"]']],
  ['session with notes', [go('session', { id: 'l_2026-12-18T18:27:00.000Z' })], []],
];
