// qa-phone 05: the screens where WebKit and Chromium may differ, in WebKitGTK (the engine family of iOS Safari), driven over WebDriver.
// Run (from dev/):
//   WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1 \
//     xvfb-run -a -s "-screen 0 1280x1400x24" node tools/qa-phone-05-webkit.mjs [day|night|golden|twilight ...]
// Screenshots: shots/qa-phone/webkit/. Prints one line per step; FAIL lines are differences from what the CSS asks for.
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { pageAudit, HERE } from './qa-phone-lib.mjs';
const OUT = path.join(HERE, '..', 'shots', 'qa-phone', 'webkit'); fs.mkdirSync(OUT, { recursive: true });
const LOOKS = process.argv.slice(2).length ? process.argv.slice(2) : ['day', 'night'];
const PORT = 4700 + Math.floor(Math.random() * 200);
const drv = spawn('/usr/bin/WebKitWebDriver', ['--port=' + PORT], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
await sleep(1500);
const base = 'http://127.0.0.1:' + PORT;
const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json(); if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message); return j.value; };
const html = fs.readFileSync(path.join(HERE, '..', 'dist', 'next.html'), 'utf8');
const seed = JSON.parse(fs.readFileSync(path.join(HERE, 'seeds', 'demo.json'), 'utf8'));
const probe = "<script>window.__errs=[];addEventListener('error',function(e){__errs.push(String(e.message)+':'+e.lineno)});addEventListener('unhandledrejection',function(e){__errs.push('rejection: '+String(e.reason&&(e.reason.message)||e.reason).slice(0,200))});</script>";
const seeder = "<script>(function(){ if(sessionStorage.getItem('__seeded')) return; var s=" + JSON.stringify(seed).replace(/<\//g, '<\\/') + "; localStorage.clear(); for(var k in s) localStorage.setItem(k, typeof s[k]==='string'?s[k]:JSON.stringify(s[k])); sessionStorage.setItem('__seeded','1'); })();</script>";
const page = path.join(OUT, 'page.html'); fs.writeFileSync(page, html.replace('<head>', '<head>' + probe + seeder));
let fails = 0;
const sess = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
const sid = sess.sessionId; const S = '/session/' + sid;
const js = (script, ...args) => call('POST', S + '/execute/sync', { script, args });
const jsAsync = (script, ...args) => call('POST', S + '/execute/async', { script, args });
const shot = async (name) => { const b64 = await call('GET', S + '/screenshot'); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(b64, 'base64')); };
const say = (name, o) => console.log(name, JSON.stringify(o).slice(0, 900));
try {
  await call('POST', S + '/window/rect', { width: 390, height: 900 });
  await call('POST', S + '/url', { url: pathToFileURL(page).href }); await sleep(2500);
  say('env', await js("return {ua: navigator.userAgent.slice(-60), inner: [innerWidth, innerHeight], route: Router.cur().name, sessions: S.sessions.length, errs: __errs}"));
  for (const LOOK of LOOKS) {
    const go = async (name, p) => { await js("Router.tab('home'); var n=arguments[0]; if(n!=='home'){ if(['train','progress','history'].indexOf(n)>=0) Router.tab(n); else Router.go(n, arguments[1]||{}); }", name, p || null); await sleep(1100); };
    await js("S.settings.theme=arguments[0]; Theme.apply({force:true}); Router.refresh();", LOOK); await sleep(1200);
    /* 1. the forest scene on Home */
    await go('home'); await shot(LOOK + '-01-home');
    say(LOOK + ' home', await js("var h=document.querySelector('#hm-scene'), s=h&&h.querySelector('svg'); var top=document.querySelector('.hm-scene-top'); var chip=document.querySelector('.hm-chip'); var cs=getComputedStyle(chip); return {svgBox: s?[Math.round(s.getBoundingClientRect().width), Math.round(s.getBoundingClientRect().height)]:null, sceneH: Math.round(h.getBoundingClientRect().height), bright: h.classList.contains('hm-sky-bright'), chipBlur: cs.webkitBackdropFilter||cs.backdropFilter, overX: document.documentElement.scrollWidth-innerWidth, errs: __errs.slice()}"));
    /* sticky scene: after scrolling the sheet must cover the scene and the scene must stay pinned */
    await js("window.scrollTo(0, 500)"); await sleep(500); await shot(LOOK + '-02-home-scrolled');
    say(LOOK + ' home scrolled', await js("var h=document.querySelector('#hm-scene').getBoundingClientRect(); var sh=document.querySelector('.hm-sheet').getBoundingClientRect(); return {sceneTop: Math.round(h.top), sheetTop: Math.round(sh.top)}"));
    /* 2. sticky headers and glass */
    for (const [name, p, y] of [['progress', null, 600], ['history', null, 900], ['profile', null, 700], ['library', null, 800], ['routine-edit', 'TPL', 500]]) {
      const pp = p === 'TPL' ? await js("return {id: S.templates[0].id}") : p;
      await go(name, pp); await js("window.scrollTo(0, arguments[0])", y); await sleep(700); await shot(LOOK + '-03-' + name + '-scrolled');
      const st = await js("var out=[]; ['.hdr','.pg-segbar','.hi-mhd','.tr-lib-top','.tr-libbar','.hi-month > *:first-child'].forEach(function(q){ var el=document.querySelector('#view '+q); if(!el) return; var cs=getComputedStyle(el); var r=el.getBoundingClientRect(); out.push({q:q, pos:cs.position, top:Math.round(r.top), h:Math.round(r.height), blur:(cs.webkitBackdropFilter||cs.backdropFilter||'none').slice(0,30), bg:cs.backgroundColor}); }); var tb=document.querySelector('.tabbar'); var tcs=getComputedStyle(tb); out.push({q:'.tabbar', bottomGap: Math.round(innerHeight-tb.getBoundingClientRect().bottom), blur:(tcs.webkitBackdropFilter||tcs.backdropFilter||'none').slice(0,30)}); return {scrollY: Math.round(scrollY), els: out, overX: document.documentElement.scrollWidth-innerWidth, errs: __errs.slice()}");
      for (const e of st.els) { if (e.pos === 'sticky' && st.scrollY > 200 && (e.top < -1 || e.top > 140)) { fails++; console.log('FAIL', LOOK, name, 'sticky element is not pinned:', JSON.stringify(e)); } }
      if (st.overX > 0) { fails++; console.log('FAIL', LOOK, name, 'page scrolls sideways by', st.overX); }
      say(LOOK + ' ' + name, st);
    }
    /* 3. layout audit of the main screens in this engine (no contrast) */
    for (const name of ['home', 'train', 'progress', 'history', 'profile']) {
      await go(name); const a = await js('return (' + pageAudit.toString() + ')({contrast:false})');
      const bad = a.wide.concat(a.clip.filter(x => x.how !== 'ellipsis').map(x => x.how + ' ' + x.el + ' "' + x.text + '"'));
      if (a.over > 0 || bad.length) { console.log('NOTE', LOOK, name, 'over', a.over, JSON.stringify(bad).slice(0, 700)); }
    }
    /* 4. a workout, finished: the summary with its scene and bottom bar */
    await go('home');
    await js("S.settings.logMode='focus'; var up=Plan.upNext(); Workout.start({tplId: ((up&&up.tpl)||S.templates[0]).id});"); await sleep(1500); await shot(LOOK + '-04-workout-focus');
    say(LOOK + ' focus', await js("var d=document.querySelector('.wk-f-dock'), b=document.querySelector('[data-act=\"wk:fDone\"]'); var r=b.getBoundingClientRect(); return {route: Router.cur().name, dock: getComputedStyle(d).position, doneBottomGap: Math.round(innerHeight-r.bottom), doneH: Math.round(r.height), docH: document.documentElement.scrollHeight, inner: innerHeight, errs: __errs.slice()}"));
    await js("document.querySelector('[data-act=\"wk:fDone\"]').click()"); await sleep(1200); await shot(LOOK + '-05-workout-rest');
    await js("S.settings.logMode='list'; Router.refresh();"); await sleep(900); await shot(LOOK + '-06-workout-list');
    await js("var a=S.active; a.ex.forEach(function(e,i){ e.sets.forEach(function(s){ if(i<3){ if(Ex.type(e.exId)!=='bw') s.w=s.w||40; s.r=s.r||8; s.done=true; s.at=Date.now(); } }); }); Store.saveActiveSoon(); Router.refresh();"); await sleep(600);
    await js("document.querySelector('[data-act=\"wk:finish\"]').click()"); await sleep(900);
    await js("var b=document.querySelector('.dialog [data-dv=\"1\"]'); if(b) b.click();"); await sleep(3500); await shot(LOOK + '-07-summary');
    say(LOOK + ' summary', await js("var sc=document.querySelector('.su-scene'), svg=sc&&sc.querySelector('svg'), bar=document.querySelector('.su-bar'); var r=bar&&bar.getBoundingClientRect(); return {route: Router.cur().name, scene: sc?[Math.round(sc.getBoundingClientRect().width), Math.round(sc.getBoundingClientRect().height)]:null, svg: !!svg, line: (document.querySelector('.su-line')||{}).textContent, barBottomGap: r?Math.round(innerHeight-r.bottom):null, errs: __errs.slice()}"));
    await js("window.scrollTo(0, document.documentElement.scrollHeight)"); await sleep(600); await shot(LOOK + '-08-summary-end');
    /* 5. the share card drawn by this engine */
    const card = await jsAsync("var done=arguments[arguments.length-1]; try{ var id=Router.cur().params.id; ShareCard.blob(id).then(function(b){ if(!b) return done({none:true}); var fr=new FileReader(); fr.onload=function(){ done({size:b.size, type:b.type, url:fr.result}); }; fr.readAsDataURL(b); }, function(e){ done({error:String(e)}); }); }catch(e){ done({error:String(e)}); }");
    if (card && card.url) { fs.writeFileSync(path.join(OUT, LOOK + '-09-share-card.png'), Buffer.from(card.url.split(',')[1], 'base64')); card.url = '(saved)'; } else { fails++; console.log('FAIL', LOOK, 'share card was not drawn'); }
    say(LOOK + ' share card', card);
    /* does the card contain the forest (many colours in the top half) or only the plain fallback sky? */
    const cardStat = await jsAsync("var done=arguments[arguments.length-1]; var id=Router.cur().params.id; ShareCard.blob(id).then(function(b){ var img=new Image(); img.onload=function(){ var c=document.createElement('canvas'); c.width=108; c.height=135; var g=c.getContext('2d'); g.drawImage(img,0,0,108,135); var d=g.getImageData(0,0,108,60).data; var set={}; for(var i=0;i<d.length;i+=4){ set[(d[i]>>4)+','+(d[i+1]>>4)+','+(d[i+2]>>4)]=1; } done({w:img.naturalWidth,h:img.naturalHeight,coloursTopHalf:Object.keys(set).length}); }; img.onerror=function(){ done({imgError:true}); }; img.src=URL.createObjectURL(b); });");
    say(LOOK + ' share card pixels', cardStat);
    if (cardStat && cardStat.coloursTopHalf < 25) { fails++; console.log('FAIL', LOOK, 'share card has no forest in WebKit (only', cardStat.coloursTopHalf, 'colours in the top half)'); }
    await js("var b=document.querySelector('[data-act=\"su:done\"]'); if(b) b.click();"); await sleep(1200);
    /* 6. sheets with blur behind: level sheet, builder */
    await go('home'); await js("var c=document.querySelector('[data-act=\"hm:level\"]'); if(c) c.click();"); await sleep(1100); await shot(LOOK + '-10-level-sheet');
    await js("var o=Router.overlays(); for(var i=0;i<o.length;i++) history.back();"); await sleep(700);
    await go('train'); await js("Builder.open()"); await sleep(1000); await shot(LOOK + '-11-builder');
    await js("var b=document.querySelector('[data-act=\"bd:build\"]'); if(b) b.click();"); await sleep(1200); await shot(LOOK + '-12-builder-preview');
    await js("var o=Router.overlays(); for(var i=0;i<o.length;i++) history.back();"); await sleep(700);
    say(LOOK + ' end', await js("var e=__errs.slice(); return {errs:e}"));
  }
} catch (e) { console.log('EXCEPTION', e.message); fails++; }
finally { try { await call('DELETE', S); } catch (e) {} drv.kill(); }
console.log(fails ? 'FAIL ' + fails : 'PASS');
process.exit(fails ? 1 : 0);
