const L = { id: 'l_2026-12-21T17:20:00.000Z' }, R = { id: 'tpl_monday' }, E = { id: 'bench_press_barbell' };
const go = (r, p) => 'go:' + r + (p ? ':' + JSON.stringify(p) : '');
export default [
  ['session page', [go('session', L)], []],
  ['session menu', [go('session', L)], ['[data-act="hi:more"]']],
  ['routine page', [go('routine', R)], []],
  ['routine menu', [go('routine', R)], ['[data-act="tr:more"]']],
  ['exercise page', [go('exercise', E)], []],
  ['exercise menu', [go('exercise', E)], ['[data-act="pg:exMore"]']],
  ['body page', [go('body')], []],
  ['body log weight', [go('body')], ['[data-act="pg:logW"]']],
  ['body log measure', [go('body')], ['[data-act="pg:logM"]']],
  ['body goal', [go('body')], ['[data-act="pg:goal"]']],
  ['body all entries', [go('body')], ['[data-act="pg:bodyAll"]']],
  ['plan day', [go('plan')], ['[data-act="tr:planDay"]']],
  ['history calendar', [go('history')], ['[data-act="hi:view"] >> nth=1']],
  ['library exercise', [go('library')], ['[data-act="tr:libOpen"]']],
  ['library new custom', [go('library')], ['[data-act="tr:libNew"]']],
  ['programs first', [go('programs')], ['[data-act="tr:progOpen"], [data-act="nav:go"][data-to="program"], .list [data-act]']],
];
