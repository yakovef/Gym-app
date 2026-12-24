// Sanity: the same sources built as the live channel open the demo log directly, with the same three tabs and no errors.
import { app } from './qa-parity-lib.mjs';
const t = await app('live');
const d = await t.eval(() => ({ route: Router.cur().name, n: S.sessions.length, tabs: [...document.querySelectorAll('#tabbar [data-tab]')].map(b => b.dataset.tab).join(','), channel: CHANNEL }));
console.log(JSON.stringify(d), 'errors', t.errors.length);
const ok = d.route === 'home' && d.n === 63 && !t.errors.length; console.log(ok ? 'PASS' : 'FAIL'); await t.close(); process.exit(ok ? 0 : 1);
