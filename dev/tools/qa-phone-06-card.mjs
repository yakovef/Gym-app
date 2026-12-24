// qa-phone 06: the share card (1080x1350 PNG) with awkward names and numbers: Hebrew, 60 characters, emoji, 4-digit pounds.
// Saves shots/qa-phone/card-<look>-<which>.png for looking at.
import { open, look } from './qa-phone-lib.mjs';
import { seed } from './qa-phone-03-names.mjs';
import fs from 'fs';
for (const LOOK of (process.argv[2] ? [process.argv[2]] : ['day', 'night'])) {
  const t = await open({ seed: seed(), file: 'dist/next.html', tz: 'Asia/Jerusalem', now: '2026-12-23T12:00:00+02:00', width: 390, height: 844, dpr: 1, theme: LOOK === 'day' ? 'light' : 'dark' });
  await t.page.waitForTimeout(700); await look(t, LOOK);
  const ids = await t.eval(() => ({ he: Calc.sessionsDesc().find(x => x.tplId === 'tpl_monday').id, long: Calc.sessionsDesc().find(x => x.tplId === 'tpl_tuesday').id, emoji: Calc.sessionsDesc().find(x => x.tplId === 'tpl_thursday').id }));
  for (const [k, id] of Object.entries(ids)) {
    const b64 = await t.eval(async (id) => { const b = await ShareCard.blob(id); if (!b) return null; const ab = await b.arrayBuffer(); let s = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }, id);
    if (b64) fs.writeFileSync(`shots/qa-phone/card-${LOOK}-${k}.png`, Buffer.from(b64, 'base64')); console.log(LOOK, k, b64 ? 'saved' : 'NO CARD');
  }
  console.log('errors', JSON.stringify(t.errors).slice(0, 300));
  await t.close();
}
