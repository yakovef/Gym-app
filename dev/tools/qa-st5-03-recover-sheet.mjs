// qa-st5-03: the change 820b475..2c478c7, piece 5: the sheet for a stored log that cannot be read (App.recover).
// "Restore safety copy" and "Import a backup file" now ask first when the unreadable text could not be kept aside.
// Real launches (the damaged log and the limit are in place before the app starts) and real taps.
//  F   the phone was full at launch (nothing kept aside): Restore -> Cancel; Restore -> confirm -> refused for lack
//      of room; a file that cannot be parsed; Import -> Cancel; Import (too large) -> confirm -> refused; Import
//      (small) -> confirm -> goes through. After every step: every key, the block on writing, the sheet.
//  A   there was room at launch (the text was kept aside): neither button asks, the text aside is untouched
//   node tools/qa-st5-03-recover-sheet.mjs [--preview] [F|A]
import { boot, ok, done, seedOf, PREVIEW, LIVE } from './qa-data-lib.mjs';
import { urlFor } from './harness.mjs';
const pv = process.argv.includes('--preview');
const FILE = pv ? PREVIEW : LIVE, OWN = pv ? 'gymlog.next' : 'gymlog.v2';
const only = process.argv.slice(2).filter(a => !a.startsWith('--'));
const want = (n) => !only.length || only.includes(n);
const demo = JSON.parse(seedOf('demo')['gymlog.v2']);
const DAMAGED = JSON.stringify(demo).slice(0, 30000);
const SMALL = JSON.stringify({ app: 'gymlog', format: 2, v: 2, sessions: demo.sessions.slice(0, 5), templates: demo.templates });
const BIG = JSON.stringify(Object.assign({ app: 'gymlog', format: 2 }, demo));
const copyOf = (n) => JSON.stringify({ at: Date.now() - 86400000, reason: 'before import', state: Object.assign({}, demo, { sessions: demo.sessions.slice(0, n) }) });
const t = await boot({ seed: {}, file: FILE, now: undefined, wait: 600 });
await t.page.goto('about:blank');
console.log('build: ' + FILE);

const launch = async (room, copyN) => {
  const p = await t.ctx.newPage(); const perr = []; p.on('pageerror', e => perr.push(String(e)));
  await p.addInitScript(([OWN, DAMAGED, copyKey, appLog, room]) => {
    if (location.protocol === 'about:' || window.name === 'st5-launched') return;
    window.name = 'st5-launched';
    const orig = Storage.prototype.setItem;
    localStorage.clear(); if (OWN !== 'gymlog.v2') orig.call(localStorage, 'gymlog.v2', appLog);
    orig.call(localStorage, OWN, DAMAGED); orig.call(localStorage, OWN + '.snapshot', copyKey);
    const total = () => { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } return n; };
    if (room == null) return;
    const cap = total() + room;
    Storage.prototype.setItem = function (k, v) {
      if (this !== localStorage) return orig.call(this, k, v);
      const old = this.getItem(k), after = total() - (old === null ? 0 : k.length + old.length) + k.length + String(v).length;
      if (after > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
      return orig.call(this, k, v);
    };
  }, [OWN, DAMAGED, copyOf(copyN), JSON.stringify(demo), room]);
  await p.goto(await urlFor(FILE)); await p.waitForTimeout(1500);
  p.__perr = perr;
  return p;
};
const look = (p) => p.evaluate(([DAMAGED]) => { const d = {}; for (let i = 0; i < localStorage.length; i++) d[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  return { failed: !!Store.loadFailed, aside: (Store.loadFailed && Store.loadFailed.key) || null, damagedIn: Object.keys(d).filter(k => d[k] === DAMAGED), n: S.sessions.length, keys: d,
    sheet: Array.from(document.querySelectorAll('.sheet')).filter(x => /couldn.t read your saved data/i.test(x.innerText)).length, sheetText: (Array.from(document.querySelectorAll('.sheet')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).pop() || '').slice(0, 200),
    dialog: Array.from(document.querySelectorAll('.dialog')).map(x => x.innerText.replace(/\s+/g, ' ').trim()).join(' | '), toasts: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText.replace(/\s+/g, ' ').trim()),
    banner: ((document.getElementById('sys-banner') || {}).innerText || '').replace(/\s+/g, ' ').trim(), route: Router.cur() && Router.cur().name }; }, [DAMAGED]);
const same = (a, b) => { const ks = new Set([...Object.keys(a.keys), ...Object.keys(b.keys)]); return [...ks].filter(k => a.keys[k] !== b.keys[k]); };
const tap = async (p, act) => { await p.click('.sheet [data-act="' + act + '"]'); await p.waitForTimeout(900); };
const answer = async (p, yes) => { await p.waitForSelector('.dialog [data-dv]', { timeout: 5000 }); await p.waitForTimeout(450); await p.click('.dialog [data-dv="' + (yes ? 1 : 0) + '"]'); await p.waitForTimeout(900); };
const closeAlert = async (p) => { const b = await p.$('.dialog [data-dv]'); if (b) { await p.waitForTimeout(400); await b.click(); await p.waitForTimeout(600); } };
const file = (p, text) => p.evaluate((text) => { Files.pickText = async () => text; }, text);
const brief = (s) => JSON.stringify({ failed: s.failed, aside: s.aside, damagedIn: s.damagedIn, n: s.n, sheet: s.sheet, dialog: s.dialog.slice(0, 260), toasts: s.toasts, banner: s.banner });

if (want('F')) {
  console.log('F. the phone was full at launch (100 characters of room): the damaged text could not be kept aside');
  const p = await launch(100, 63);
  const s0 = await look(p);
  console.log('     at launch: ' + brief(s0)); console.log('     the sheet: ' + s0.sheetText);
  ok(s0.failed && s0.aside === null && s0.damagedIn.join() === OWN && s0.sheet === 1 && !/kept aside/.test(s0.sheetText), 'the app waits for a choice; the text is only in the log\'s own key; the sheet does not say "kept aside"', brief(s0));
  // Restore -> Cancel
  await tap(p, 'app:recoverSnap');
  const s1 = await look(p);
  ok(/Restore over the unreadable data\?/.test(s1.dialog) && /will erase it/.test(s1.dialog), '"Restore safety copy" asks first and says that it erases the unreadable data', s1.dialog);
  await answer(p, false);
  const s2 = await look(p);
  ok(same(s0, s2).length === 0 && s2.failed && s2.sheet === 1 && s2.dialog === '' && s2.n === 0, 'Cancel: every key byte for byte, still blocked, the sheet still there', brief(s2));
  // Restore -> confirm -> no room (the copy holds 63 workouts, the damaged text is 30000 characters)
  await tap(p, 'app:recoverSnap'); await answer(p, true);
  const s3 = await look(p);
  console.log('     Restore, confirmed, no room: ' + brief(s3));
  ok(/Nothing was changed/.test(s3.dialog) && same(s0, s3).length === 0 && s3.failed && s3.damagedIn.join() === OWN && s3.n === 0, 'confirmed but no room: "Nothing was changed", every key byte for byte, the damaged text still there, still blocked', brief(s3));
  await closeAlert(p);
  const s3b = await look(p);
  ok(s3b.sheet === 1 && s3b.dialog === '', 'the sheet is still there and usable');
  // a file that cannot be parsed
  await file(p, '{"app":"gymlog","sessions":[{"id":1,'); await tap(p, 'app:recoverImport');
  const s4 = await look(p);
  ok(/Can.t import this/.test(s4.dialog) && !/erase/.test(s4.dialog) && same(s0, s4).length === 0 && s4.failed, 'a file that cannot be parsed: "Can\'t import this", no question about erasing, nothing changed', brief(s4));
  await closeAlert(p);
  await file(p, 'hello'); await tap(p, 'app:recoverImport');
  const s4b = await look(p);
  ok(/Can.t import this/.test(s4b.dialog) && same(s0, s4b).length === 0, 'a text file that is no backup: the same', s4b.dialog);
  await closeAlert(p);
  // Import -> Cancel
  await file(p, BIG); await tap(p, 'app:recoverImport');
  const s5 = await look(p);
  ok(/Import over the unreadable data\?/.test(s5.dialog) && /will erase it/.test(s5.dialog), '"Import a backup file" asks first too', s5.dialog);
  await answer(p, false);
  const s6 = await look(p);
  ok(same(s0, s6).length === 0 && s6.failed && s6.sheet === 1 && s6.n === 0 && s6.dialog === '', 'Cancel: every key byte for byte, still blocked, the sheet still there', brief(s6));
  // Import (the whole log: too large) -> confirm -> refused
  await tap(p, 'app:recoverImport'); await answer(p, true);
  const s7 = await look(p);
  console.log('     Import (too large), confirmed: ' + brief(s7));
  ok(/Nothing was imported/.test(s7.dialog) && same(s0, s7).length === 0 && s7.failed && s7.damagedIn.join() === OWN && s7.n === 0, 'confirmed but no room: "Nothing was imported", every key byte for byte, still blocked', brief(s7));
  await closeAlert(p);
  // Import (5 workouts: fits in the place of the damaged text) -> confirm -> goes through
  await file(p, SMALL); await tap(p, 'app:recoverImport'); await answer(p, true);
  const s8 = await look(p);
  console.log('     Import (small), confirmed: ' + brief(s8));
  ok(!s8.failed && s8.n === 5 && s8.sheet === 0 && JSON.parse(s8.keys[OWN]).sessions.length === 5, 'confirmed and it fits: imported and stored (5 workouts), the sheet closes', brief(s8));
  ok(s8.damagedIn.length === 0, '(the damaged text is gone, as the question said)');
  ok(s8.keys[OWN + '.snapshot'] === s0.keys[OWN + '.snapshot'] || Object.keys(s8.keys).some(k => /snapshots$/.test(k)), 'the safety copy is still on the phone');
  ok(p.__perr.length === 0, 'no page errors', p.__perr.slice(0, 2));
  await p.close();
}

if (want('A')) {
  for (const [what, act] of [['Restore safety copy', 'app:recoverSnap'], ['Import a backup file', 'app:recoverImport']]) {
    console.log('A. room at launch (the text is kept aside): ' + what);
    const p = await launch(null, 8);
    const s0 = await look(p);
    ok(s0.failed && !!s0.aside && s0.damagedIn.length === 2 && /kept aside/.test(s0.sheetText), 'kept aside at launch, and the sheet says so', brief(s0));
    await file(p, SMALL); await tap(p, act);
    const s1 = await look(p);
    console.log('     after the tap: ' + brief(s1));
    ok(!/erase/.test(s1.dialog) && !s1.failed && s1.sheet === 0 && s1.n === (act === 'app:recoverSnap' ? 8 : 5), 'no question; done at once (' + (act === 'app:recoverSnap' ? '8 workouts restored' : '5 workouts imported') + ')', brief(s1));
    ok(s1.damagedIn.join() === s0.aside, 'the damaged text is still aside, untouched', s1.damagedIn);
    ok(p.__perr.length === 0, 'no page errors', p.__perr.slice(0, 2));
    await p.close();
  }
}
await t.close();
done('qa-st5-03-recover-sheet' + (pv ? ' (preview)' : ''));
