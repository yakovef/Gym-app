// Is "Start workout" on the first screen without scrolling? Old app vs build under test, at phone sizes as a browser tab
// shows them (the address bar and toolbar take 150-180 px of the screen).
import { app } from './qa-parity-lib.mjs';
const sizes = [[390, 844, 'iPhone 14, added to Home Screen'], [390, 664, 'iPhone 14 in Safari'], [375, 667, 'iPhone SE, Home Screen'], [375, 548, 'iPhone SE in Safari'], [360, 640, 'small Android in Chrome']];
let fail = 0;
for (const [w, h, label] of sizes) {
  const row = {};
  for (const which of ['old', 'new']) {
    const t = await app(which, { width: w, height: h });
    row[which] = await t.eval(() => { const b = document.querySelector('[data-act="hm:start"]'); const tb = document.getElementById('tabbar'); const r = b.getBoundingClientRect(); const lim = tb ? tb.getBoundingClientRect().top : innerHeight; return { top: Math.round(r.top), bottom: Math.round(r.bottom), limit: Math.round(lim), visible: r.bottom <= lim && r.top >= 0 }; });
    await t.page.screenshot({ path: `shots/qa-parity/fold-${which}-${w}x${h}.png` });
    await t.close();
  }
  const bad = row.old.visible && !row.new.visible; if (bad) fail++;
  console.log(`${bad ? 'FAIL' : 'PASS'}  ${w}x${h} (${label}): old Start button ${row.old.top}-${row.old.bottom} of ${row.old.limit} visible=${row.old.visible} | new ${row.new.top}-${row.new.bottom} of ${row.new.limit} visible=${row.new.visible}`);
}
process.exit(fail ? 1 : 0);
