// node tools/qa-parity-explore.mjs old|new "<step>" "<step>" ...   step = CSS selector to tap, or go:route[:json], or snap:label, or js:<expr>, or all (print full screen)
import { app, show, showTop } from './qa-parity-lib.mjs';
const [which, ...steps] = process.argv.slice(2);
const t = await app(which);
for (const st of steps) {
  try {
    if (st.startsWith('go:')) { const [, r, ...j] = st.split(':'); await t.go(r, j.length ? JSON.parse(j.join(':')) : {}); }
    else if (st.startsWith('js:')) { console.log('js ->', JSON.stringify(await t.page.evaluate(st.slice(3)))); await t.page.waitForTimeout(600); }
    else if (st === 'close') { for (let i = 0; i < 4; i++) { const n = await t.page.evaluate(() => { try { if (typeof Sheet !== 'undefined' && Sheet.closeAll) { Sheet.closeAll(); } } catch (e) {} const b = [...document.querySelectorAll('.sheet.show [data-act="ui:close"], .sheet.show')]; return b.length; }); if (!n) break; if (await t.has('.sheet.show [data-act="ui:close"]')) await t.page.locator('.sheet.show [data-act="ui:close"]').last().click(); else await t.page.keyboard.press('Escape'); await t.page.waitForTimeout(600); } continue; }
    else if (st === 'all') { show('full', await t.snap()); continue; }
    else if (st.startsWith('snap:')) { await t.snap(st.slice(5)); continue; }
    else if (st.startsWith('text:')) { await t.page.getByText(st.slice(5), { exact: false }).filter({ visible: true }).first().click(); await t.page.waitForTimeout(700); }
    else await t.tap(st);
    showTop('after ' + st, await t.snap());
  } catch (e) { console.log('STEP FAILED ' + st + ': ' + String(e).split('\n')[0]); }
}
if (t.errors.length) console.log('errors', t.errors.slice(0, 5));
await t.close();
