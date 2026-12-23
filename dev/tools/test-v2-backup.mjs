// First launch on an iPhone whose Gym Log lives on the Home Screen: that app and the preview page do not share
// storage, so the preview starts empty. This drives the real path end to end: make a backup in the app that is
// live today (../index.html), then "Restore a backup" on the preview's first screen, from a file and as pasted text.
// Usage: node tools/test-v2-backup.mjs [--file ../next.html]
import { open } from './harness.mjs';
const fi = process.argv.indexOf('--file'); const FILE = fi > 0 ? process.argv[fi + 1] : '../next.html';
const TZ = 'Asia/Jerusalem', NOW = '2026-12-23T12:00:00+02:00';
let fails = 0; const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : '  -> ' + JSON.stringify(x))); if (!c) fails++; };
const count = () => ({ n: S.sessions.length, tpl: S.templates.length, name: S.profile && S.profile.name,
  sets: S.sessions.reduce((a, s) => a + (s.ex || []).reduce((b, e) => b + (e.sets || []).length, 0), 0),
  first: S.sessions.map(s => s.date).sort()[0], last: S.sessions.map(s => s.date).sort().pop() });

// 1. the app that is live today, with a training history
const a = await open({ seed: 'demo', file: '../index.html', tz: TZ, now: NOW });
await a.page.waitForTimeout(900);
const live = await a.eval(count);
const text = await a.eval(() => JSON.stringify(Store.exportObject(), null, 2));
ok(live.n > 50 && text.length > 20000, 'today\'s app makes a backup', { n: live.n, bytes: text.length });
ok(a.errors.length === 0, 'today\'s app runs without errors', a.errors.slice(0, 2));
await a.close();

async function restore(how) {
  const b = await open({ seed: 'fresh', file: FILE, tz: TZ, now: NOW });
  const p = b.page; await p.waitForTimeout(900);
  const first = await b.eval(() => ({ route: Router.cur().name, n: S.sessions.length, channel: CHANNEL, txt: document.querySelector('#view').innerText.replace(/\s+/g, ' ') }));
  ok(first.route === 'onboarding' && first.n === 0 && first.channel === 'preview' && /Restore a backup/.test(first.txt), how + ': the preview starts empty and offers "Restore a backup"', first.txt.slice(0, 120));
  await p.click('[data-act="pf:obRestore"]'); await p.waitForTimeout(500);
  if (how === 'file') {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser', { timeout: 8000 }), p.getByText('From a file').first().click()]);
    await chooser.setFiles({ name: 'gymlog-backup-2026-12-23.json', mimeType: 'application/json', buffer: Buffer.from(text, 'utf8') });
  } else {
    await p.getByText('Paste backup text').first().click(); await p.waitForTimeout(500);
    // set the text the way a paste does (typing 150 KB through the test driver takes minutes)
    await b.eval((tx) => { const ta = document.querySelector('#pf-paste'); ta.value = tx; ta.dispatchEvent(new Event('input', { bubbles: true })); }, text);
    await p.click('[data-act="pf:pasteGo"]');
  }
  await p.waitForTimeout(1000);
  const sheet = await b.eval(() => { const s = [...document.querySelectorAll('.sheet')].pop(); return s ? s.innerText.replace(/\s+/g, ' ').slice(0, 260) : ''; });
  ok(new RegExp('\\b' + live.n + '\\b').test(sheet) && /Merge/.test(sheet), how + ': the backup is recognised: "' + sheet.slice(0, 120) + '"');
  await p.click('[data-act="pf:impApply"][data-mode="merge"]'); await p.waitForTimeout(1800);
  const st = await b.eval(count);
  const env = await b.eval(() => ({ route: Router.cur().name, theme: S.settings.theme, liveKey: localStorage.getItem('gymlog.v2'), keys: Object.keys(localStorage).filter(k => /^gymlog/.test(k)).sort(),
    view: document.querySelector('#view').innerText.replace(/\s+/g, ' ').slice(0, 160) }));
  ok(st.n === live.n && st.sets === live.sets && st.tpl === live.tpl && st.first === live.first && st.last === live.last, how + ': every workout, set and routine arrived', { live, st });
  ok(st.name === live.name, how + ': the name came along', [live.name, st.name]);
  ok(env.route !== 'onboarding', how + ': setup is over, the app opens on "' + env.route + '": ' + env.view.slice(0, 70), env);
  ok(env.theme === 'sun', how + ': the look follows the sun (not locked by the old light/dark choice)', env.theme);
  ok(env.liveKey === null && env.keys.length > 0 && env.keys.every(k => k.startsWith('gymlog.next')), how + ': the preview wrote only its own storage', env.keys);
  await p.reload(); await p.waitForTimeout(1200);
  const again = await b.eval(() => ({ n: S.sessions.length, route: Router.cur().name }));
  ok(again.n === live.n && again.route === 'home', how + ': after a reload the history is there and the forest opens', again);
  ok(b.errors.length === 0, how + ': no console errors', b.errors.slice(0, 3));
  await b.close();
}
await restore('file');
await restore('paste');
console.log(fails ? fails + ' FAILED' : 'all backup checks passed'); if (fails) process.exitCode = 1;
