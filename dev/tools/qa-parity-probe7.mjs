import { app } from './qa-parity-lib.mjs';
const one = (s) => s.replace(/\n/g, ' | ').slice(0, 700);
{ const t = await app('old');
  await t.tap('[data-act="hm:streak"]'); console.log('OLD streak sheet:', one((await t.snap()).topText));
  await t.tap('.sheet.show [data-act="ui:close"]');
  await t.go('train'); await t.tap('[data-act="tr:more"]'); console.log('OLD hub row menu:', one((await t.snap()).topText));
  await t.tap('.sheet.show [data-act="ui:close"]');
  await t.go('goals'); console.log('OLD goals page:', one((await t.snap()).text));
  await t.close(); }
{ const t = await app('new');
  await t.go('routine', { id: 'tpl_monday' }); await t.tap('[data-act="tr:more"]'); console.log('NEW routine menu:', one((await t.snap()).topText));
  await t.tap('.sheet.show [data-act="ui:close"]');
  await t.go('goals'); await t.tap('[data-act="pf:bwOpen"]'); const d = await t.snap(); console.log('NEW bodyweight goal sheet:', one(d.topText), '\n   acts:', d.topActs.map(a => a.slice(0, 40)).join(' ;; '));
  await t.tap('.sheet.show [data-act="ui:close"]');
  // focus mode: Done -> rest takes the place of Done
  await t.go('home'); await t.tap('[data-act="hm:start"]', { wait: 1200 }); await t.tap('[data-act="wk:fDone"]', { wait: 900 });
  const r = await t.snap('new-rest'); console.log('NEW after Done:', one(r.text), '\n   acts:', [...new Set(r.acts.map(a => a.slice(0, 40)))].join(' ;; '));
  // list mode
  await t.tap('[data-act="wk:restSkip"]'); await t.tap('[data-act="wk:mode"]', { wait: 900 });
  await t.tap('[data-act="wk:check"] >> nth=1', { wait: 900 });
  const l = await t.snap('new-list-rest'); console.log('NEW list mode after a tick, rest controls:', [...new Set(l.acts)].filter(a => /rest/i.test(a)).map(a => a.slice(0, 40)).join(' ;; '));
  await t.close(); }
