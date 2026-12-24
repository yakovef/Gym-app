// The owner's stored choice in today's app: Settings > Theme > Dark (the demo log has settings.theme = 'dark').
// What does the build under test do with it at midday?
import { app } from './qa-parity-lib.mjs';
import fs from 'fs';
const seed = JSON.parse(fs.readFileSync('tools/seeds/demo.json', 'utf8'));
const st = typeof seed['gymlog.v2'] === 'string' ? JSON.parse(seed['gymlog.v2']) : seed['gymlog.v2'];
console.log('stored in the log the old app wrote: settings.theme =', JSON.stringify(st.settings.theme), ', accent =', JSON.stringify(st.settings.accent));
const o = await app('old'); const od = await o.eval(() => ({ theme: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.body).backgroundColor })); await o.close();
const n = await app('new'); const nd = await n.eval(() => ({ theme: document.documentElement.getAttribute('data-theme'), phase: document.documentElement.getAttribute('data-phase'), bg: getComputedStyle(document.body).backgroundColor, setting: S.settings.theme }));
await n.go('settings'); const sel = await n.eval(() => [...document.querySelectorAll('[data-act="pf:look"]')].map(b => b.innerText.trim() + (b.classList.contains('on') || b.getAttribute('aria-selected') === 'true' || b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(' | '));
await n.close();
console.log('old app at 12:00:', JSON.stringify(od)); console.log('new app at 12:00:', JSON.stringify(nd), '| Me > Light and season:', sel);
// Decision after the audit (docs/DESIGN.md, "Decided after the audits"): the owner asked for a look that follows the sun,
// "automatic, lockable in Settings". So a log that comes from the old app starts on Follow the sun whatever it had stored,
// and a fixed look stays one choice away. What must hold: the new app is on 'sun', and Fixed is offered on Me.
console.log('NOTE: the old app was set to', od.theme, '- the new one starts on Follow the sun on purpose (the owner chose that look for the redesign)');
const bad = nd.setting !== 'sun' || !/Follow the sun\*/.test(sel) || !/Fixed/.test(sel);
console.log(bad ? 'FAIL: a log from the old app should start on Follow the sun, with Fixed offered under Me > Light and season' : 'PASS');
process.exit(bad ? 1 : 0);
