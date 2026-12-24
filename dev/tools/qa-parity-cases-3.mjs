const L = { id: 'l_2026-12-21T17:20:00.000Z' };
const go = (r, p) => 'go:' + r + (p ? ':' + JSON.stringify(p) : '');
export default [
  ['edit saved workout', [go('session', L)], ['[data-act="hi:edit"]']],
  ['repeat workout', [go('session', L)], ['[data-act="hi:repeat"]']],
  ['log a past workout', [go('history')], ['[data-act="hi:add"]']],
  ['programs list page', [go('programs')], []],
  ['install sheet', [go('profile')], ['[data-act="pf:install"]']],
  ['backup banner', [go('home')], ['[data-act="hm:backup"] >> nth=0']],
  ['add exercises picker', [go('routine-edit', { id: 'tpl_monday' })], ['[data-act="tr:edAdd"]']],
  ['routine edit swap', [go('routine-edit', { id: 'tpl_monday' })], ['[data-act="tr:edSwap"]']],
];
