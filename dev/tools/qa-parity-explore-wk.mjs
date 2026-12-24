import { app, show } from './qa-parity-lib.mjs';
const which = process.argv[2] || 'new';
const t = await app(which);
await t.tap('[data-act="hm:start"]', { wait: 1500 });
show('workout start', await t.snap('wk-start'));
console.log('errors', t.errors);
await t.close();
