// The old home ends with a Bodyweight card: current weight, change in 30 days, a small chart, goal progress, and a Log button.
// Is any of it on the Forest, and how many taps does logging today's weight take from launch?
import { app } from './qa-parity-lib.mjs';
const res = {};
for (const which of ['old', 'new']) {
  const t = await app(which);
  const home = await t.eval(() => ({
    card: !!document.querySelector('[data-act="hm:body"]'), log: !!document.querySelector('[data-act="hm:bw"]'),
    showsWeight: /\b81\s*kg\b/.test(document.body.innerText.replace(/\n/g, ' ')), showsGoal: /Goal 80 kg/.test(document.body.innerText),
  }));
  let taps = 0, path = [];
  const tap = async (sel, name) => { const l = t.page.locator(sel).filter({ visible: true }).first(); await l.scrollIntoViewIfNeeded(); await l.click(); await t.page.waitForTimeout(800); taps++; path.push(name); };
  if (home.log) await tap('[data-act="hm:bw"]', 'Log (home card)');
  else { await tap('[data-act="nav:tab"][data-tab="progress"]', 'Progress'); await tap('[data-act="pg:seg"][data-v="body"]', 'Body'); await tap('[data-act="pg:logW"]', 'Log weight'); }
  const open = await t.eval(() => { const s = [...document.querySelectorAll('.sheet.show')].pop(); return !!s && /Log weight/.test(s.innerText); });
  res[which] = { home, taps, path, open }; await t.close();
}
const o = res.old, n = res.new;
console.log('old home:', JSON.stringify(o.home), '| log weight:', o.taps, 'tap(s) [' + o.path.join(' > ') + '] sheet open=' + o.open);
console.log('new home:', JSON.stringify(n.home), '| log weight:', n.taps, 'tap(s) [' + n.path.join(' > ') + '] sheet open=' + n.open);
const bad = (o.home.card && !n.home.card) || n.taps > o.taps;
console.log(bad ? 'FAIL: the bodyweight card (weight, 30-day change, goal, Log) is gone from the home screen (it was the last card of the old home); logging weight takes ' + n.taps + ' taps instead of ' + o.taps : 'PASS');
process.exit(bad ? 1 : 0);
