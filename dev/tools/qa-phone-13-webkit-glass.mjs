// qa-phone 13: the glass header in WebKitGTK WITH compositing (run without WEBKIT_DISABLE_COMPOSITING_MODE): is the text behind it blurred?
//   WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 1280x1400x24" node tools/qa-phone-13-webkit-glass.mjs
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { HERE } from './qa-phone-lib.mjs';
const OUT = path.join(HERE, '..', 'shots', 'qa-phone', 'webkit'); fs.mkdirSync(OUT, { recursive: true });
const PORT = 4900 + Math.floor(Math.random() * 90);
const drv = spawn('/usr/bin/WebKitWebDriver', ['--port=' + PORT], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms)); await sleep(1500);
const base = 'http://127.0.0.1:' + PORT;
const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
const page = path.join(OUT, 'page.html');
let S = null;
try {
  const sess = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
  S = '/session/' + sess.sessionId;
  const js = (script, ...args) => call('POST', S + '/execute/sync', { script, args });
  await call('POST', S + '/window/rect', { width: 390, height: 900 });
  await call('POST', S + '/url', { url: pathToFileURL(page).href }); await sleep(3000);
  await js("S.settings.theme='night'; Theme.apply({force:true}); Router.tab('home'); Router.go('profile');"); await sleep(1500);
  const p = await js("var h=[].slice.call(document.querySelectorAll('#view h2, #view h3')).filter(function(x){return /Goals/.test(x.textContent)})[0]; window.scrollTo(0,0); var y=h.getBoundingClientRect().top; window.scrollTo(0, y-22); var r=h.getBoundingClientRect(); return {rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)], anims: document.getElementById('view').className, blur: getComputedStyle(document.querySelector('#view .hdr')).webkitBackdropFilter || getComputedStyle(document.querySelector('#view .hdr')).backdropFilter}");
  await sleep(600);
  const shot = async (name) => { const b64 = await call('GET', S + '/screenshot'); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(b64, 'base64')); };
  await shot('glass-wk-asis');
  await js("var v=document.getElementById('view'); v.classList.remove('screen-enter','screen-back','screen-fade'); v.style.animation='none';"); await sleep(600); await shot('glass-wk-noanim');
  console.log('placed', JSON.stringify(p));
} catch (e) { console.log('EXCEPTION', e.message); }
finally { try { if (S) await call('DELETE', S); } catch (e) {} drv.kill(); }
