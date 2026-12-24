# Runs the app in WebKitGTK, the Linux build of the engine iOS Safari uses, through WebKitWebDriver.
# It is the closest thing to an iPhone this machine can run. It is NOT an iPhone: no touch, no safe areas,
# no Home Screen mode, no iOS audio rules. It does catch what Chromium cannot: WebKit's CSS, SVG and JS behaviour.
#
# One-time setup (Ubuntu):  apt-get install -y webkit2gtk-driver xvfb  &&  pip install selenium
# Run:   WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1 \
#        xvfb-run -a -s "-screen 0 1280x1400x24" python3 tools/test-webkit.py dist/next.html shots/webkit [demo|legacy|fresh]
# Writes screenshots and result.json into the output folder and prints one line per step; "errs" must stay empty.
# (The sandbox switch is only needed when running as root inside a container.)
import sys, os, json, time, pathlib
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service

SRC, OUT = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
SEED = sys.argv[3] if len(sys.argv) > 3 else 'demo'
os.makedirs(OUT, exist_ok=True)
html = open(SRC, encoding='utf-8').read()
probe = ("<script>window.__errs=[];addEventListener('error',function(e){__errs.push(String(e.message)+' @'+(e.filename||'').slice(-24)+':'+e.lineno+':'+e.colno)});"
         "addEventListener('unhandledrejection',function(e){__errs.push('rejection: '+String(e.reason&&(e.reason.stack||e.reason.message)||e.reason).slice(0,300))});"
         "(function(){var ce=console.error;console.error=function(){try{__errs.push('console.error: '+Array.prototype.slice.call(arguments).map(String).join(' ').slice(0,300))}catch(x){};return ce.apply(console,arguments)}})();</script>")
assert '<head>' in html
seed = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seeds', SEED + '.json'), encoding='utf-8'))
seeder = ("<script>(function(){ if(sessionStorage.getItem('__seeded')) return; var s=" + json.dumps(seed).replace('</', '<\\/') + "; localStorage.clear();"
          "for(var k in s) localStorage.setItem(k, typeof s[k]==='string'?s[k]:JSON.stringify(s[k])); sessionStorage.setItem('__seeded','1'); })();</script>")
test_file = os.path.join(OUT, 'page.html')
open(test_file, 'w', encoding='utf-8').write(html.replace('<head>', '<head>' + probe + seeder, 1))
url = pathlib.Path(test_file).as_uri()

o = Options(); o.binary_location = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation')
d = webdriver.WebKitGTK(options=o, service=Service('/usr/bin/WebKitWebDriver'))
res = {'steps': []}
def js(code, *a): return d.execute_script(code, *a)
def step(name, **kw): res['steps'].append(dict(name=name, **kw)); print(name, json.dumps(kw)[:600], flush=True)
try:
    d.set_window_size(390, 900)
    d.get(url); time.sleep(1.8)
    step('env', ua=js("return navigator.userAgent"), inner=js("return [innerWidth, innerHeight, devicePixelRatio]"),
         supports=js("""var t={svh:'height:1svh', colorMix:'color:color-mix(in srgb, red 50%, blue)', has:'selector(:has(a))', backdrop:'-webkit-backdrop-filter:blur(2px)', oklch:'color:oklch(0.5 0.1 150)', nesting:'selector(&)', inset:'inset:0', aspect:'aspect-ratio:1', gap:'gap:1px', overscroll:'overscroll-behavior:contain', textWrap:'text-wrap:balance', scrollSnap:'scroll-snap-type:x mandatory', dvh:'height:1dvh', accent:'accent-color:red', touchAction:'touch-action:manipulation'}; var r={};
           for(var k in t){ r[k] = t[k].indexOf('selector(')===0 ? CSS.supports(t[k]) : CSS.supports(t[k].split(':')[0], t[k].slice(t[k].indexOf(':')+1)); } r.viewTransition = !!document.startViewTransition; r.wakeLock = 'wakeLock' in navigator; r.vibrate = 'vibrate' in navigator; r.share = 'share' in navigator; r.audio = !!(window.AudioContext||window.webkitAudioContext); return r;"""))
    step('boot', errs=js("return __errs"), route=js("return (typeof Router!=='undefined') ? Router.cur().name : null"),
         channel=js("return typeof CHANNEL!=='undefined' ? CHANNEL : null"), sessions=js("return typeof S!=='undefined' && S.sessions ? S.sessions.length : null"),
         scene=js("var h=document.querySelector('#hm-scene'); var s=h&&h.querySelector('svg'); return s ? {nodes:s.querySelectorAll('*').length, box:[Math.round(s.getBoundingClientRect().width), Math.round(s.getBoundingClientRect().height)], uses:s.querySelectorAll('use').length, clips:s.querySelectorAll('clipPath').length} : null"),
         theme=js("var r=document.documentElement; return [r.dataset.phase, r.dataset.theme, r.dataset.accent, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).fontFamily.slice(0,40)]"),
         font=js("return document.fonts ? [document.fonts.size, document.fonts.check('16px \"National Park\"')] : null"))
    d.save_screenshot(os.path.join(OUT, '01-home.png'))
    for ph in ['day', 'golden', 'twilight', 'night']:
        js("S.settings.theme=arguments[0]; Theme.apply({force:true}); if(typeof Router!=='undefined') Router.refresh();", ph); time.sleep(1.2)
        d.save_screenshot(os.path.join(OUT, f'02-home-{ph}.png'))
        step('phase ' + ph, theme=js("var r=document.documentElement; return [r.dataset.phase, r.dataset.theme]"),
             palette=js("try{ var c=document.querySelector('#hm-scene'); return c ? getComputedStyle(c).color : null }catch(e){ return String(e) }"), errs=js("return __errs.slice()"))
    js("S.settings.theme='day'; Theme.apply({force:true});"); time.sleep(0.5)
    # the scene as a picture: SVG drawn into a canvas is the risky part on WebKit
    png = d.execute_async_script("""var done=arguments[arguments.length-1]; try{ var host=document.createElement('div'); host.style.cssText='position:fixed;left:-2000px;top:0;width:390px;height:490px'; document.body.appendChild(host);
        var c=Forest.mount(host, Grove.opts({})); Promise.resolve(c.toPNG(780,980)).then(function(b){ var out={type: b && (b.type || typeof b), size: b && (b.size || b.length) || 0};
          if(b && b.arrayBuffer){ b.arrayBuffer().then(function(ab){ var u=new Uint8Array(ab); out.sig=[u[0],u[1],u[2],u[3]]; var s=''; for(var i=0;i<u.length;i++) s+=String.fromCharCode(u[i]); out.b64=btoa(s); c.destroy(); host.remove(); done(out); }); }
          else { out.str = String(b).slice(0,60); c.destroy(); host.remove(); done(out); } }, function(e){ done({error:String(e && e.message || e)}); }); }catch(e){ done({error:String(e && e.stack || e)}); }""")
    if png and png.get('b64'):
        import base64; open(os.path.join(OUT, '03-scene-toPNG.png'), 'wb').write(base64.b64decode(png['b64'])); png['b64'] = '(saved)'
    step('toPNG', result=png, errs=js("return __errs.slice()"))
    # every main route
    # (the screens of v3; a name that is not a screen only shows "Coming soon", which counts as a problem below)
    for i, r in enumerate(['train', 'progress', 'history', 'profile', 'library', 'records', 'muscles', 'body', 'plan', 'programs', 'goals', 'settings', 'data', 'tools', 'achievements', 'about']):
        try:
            ok = js("try{ var n=arguments[0]; if(['home','train','progress','history'].indexOf(n)>=0 && Router.tab) Router.tab(n); else Router.go(n); return true }catch(e){ return String(e) }", r); time.sleep(0.9)
            info = js("var sc=document.scrollingElement; return {route: Router.cur().name, overflowX: sc.scrollWidth - innerWidth, h: sc.scrollHeight, text: document.body.innerText.replace(/\\s+/g,' ').slice(0,70)}")
            d.save_screenshot(os.path.join(OUT, f'04-{i:02d}-{r}.png'))
            errs = js("var e=__errs.slice(); __errs.length=0; return e")
            if info.get('route') != r: errs = list(errs) + ['asked for screen ' + r + ', got ' + str(info.get('route'))]
            if js("return Array.prototype.some.call(document.querySelectorAll('.toast'), function(x){ return /coming soon/i.test(x.innerText) })"): errs = list(errs) + ['"Coming soon" shown for ' + r]
            step('route ' + r, ok=ok, **info, errs=errs)
        except Exception as e:
            step('route ' + r, fail=str(e)[:200])
    # start a workout, tick sets, finish
    js("Router.tab('home')"); time.sleep(0.8)
    try:
        d.execute_script("document.querySelector('[data-act=\"hm:start\"]').click()"); time.sleep(1.2)
        d.save_screenshot(os.path.join(OUT, '05-workout.png'))
        step('workout', route=js("return Router.cur().name"), active=js("return !!S.active"), errs=js("var e=__errs.slice(); __errs.length=0; return e"),
             overflowX=js("return document.scrollingElement.scrollWidth - innerWidth"))
        # the one-tap path of the focus screen, if this build has it: Done logs the set and starts the rest
        tapped = js("var b=document.querySelector('[data-act=\"wk:fDone\"]'); if(!b) return null; var n0=S.active.ex.reduce(function(a,e){return a+e.sets.filter(function(s){return s.done}).length},0); b.click(); return n0;")
        if tapped is not None:
            time.sleep(0.9)
            step('focus Done', before=tapped, after=js("return S.active.ex.reduce(function(a,e){return a+e.sets.filter(function(s){return s.done}).length},0)"),
                 rest=js("return !!S.active.restEnd"), errs=js("var e=__errs.slice(); __errs.length=0; return e"))
            d.save_screenshot(os.path.join(OUT, '05b-focus-rest.png'))
        js("var a=S.active; a.ex.forEach(function(e,i){ e.sets.forEach(function(s){ if(i<3){ if(Ex.type(e.exId)!=='bw') s.w=s.w||40; s.r=s.r||8; s.done=true; s.at=Date.now(); } }); }); Store.saveActiveSoon(); Router.refresh();"); time.sleep(0.6)
        js("document.querySelector('[data-act=\"wk:finish\"]').click()"); time.sleep(0.9)
        d.save_screenshot(os.path.join(OUT, '06-finish-sheet.png'))
        js("var b=document.querySelector('.dialog [data-dv=\"1\"]') || [].slice.call(document.querySelectorAll('button')).filter(function(x){return /Finish/.test(x.textContent) && !x.matches('[data-act=\"wk:finish\"]')})[0]; if(b) b.click();"); time.sleep(2.2)
        d.save_screenshot(os.path.join(OUT, '07-summary.png'))
        step('summary', route=js("return Router.cur().name"), sessions=js("return S.sessions.length"), active=js("return !!S.active"), errs=js("var e=__errs.slice(); __errs.length=0; return e"))
        js("Router.tab('home')"); time.sleep(1.0)
        js("var c=document.querySelector('.hm-chip'); if(c) c.click();"); time.sleep(0.9)
        d.save_screenshot(os.path.join(OUT, '08-level-sheet.png'))
        step('level sheet', sheet=js("var s=document.querySelector('.sheet'); return s ? s.innerText.replace(/\\s+/g,' ').slice(0,90) : null"), animalSvgs=js("var s=document.querySelector('.sheet'); return s ? s.querySelectorAll('svg').length : 0"), errs=js("return __errs.slice()"))
        js("var o=Router.overlays(); for(var i=0;i<o.length;i++) history.back();"); time.sleep(0.6)
        # the workout builder (a sheet): inputs, then a built workout
        if js("return typeof Builder!=='undefined' && !Builder.open.isStub"):
            js("Router.tab('home'); Builder.open();"); time.sleep(0.9)
            d.save_screenshot(os.path.join(OUT, '09-builder-inputs.png'))
            js("var b=document.querySelector('[data-act=\"bd:build\"]'); if(b) b.click();"); time.sleep(1.0)
            d.save_screenshot(os.path.join(OUT, '10-builder-preview.png'))
            step('builder', sheet=js("var s=document.querySelector('.sheet.show')||document.querySelector('.sheet'); return s ? s.innerText.replace(/\\s+/g,' ').slice(0,90) : null"),
                 rows=js("return document.querySelectorAll('[data-act=\"bd:swap\"]').length"), figure=js("var s=document.querySelector('.sheet.show')||document.querySelector('.sheet'); return s ? s.querySelectorAll('svg path').length : 0"),
                 errs=js("var e=__errs.slice(); __errs.length=0; return e"))
            js("var o=Router.overlays(); for(var i=0;i<o.length;i++) history.back();"); time.sleep(0.6)
        # the monthly recap (a sheet of the Log), if this build has it
        if js("return typeof HistoryUI!=='undefined' && !!HistoryUI.recap"):
            js("Router.tab('history'); HistoryUI.recap();"); time.sleep(1.2)
            d.save_screenshot(os.path.join(OUT, '11-recap.png'))
            step('recap', sheet=js("var s=[].slice.call(document.querySelectorAll('.sheet')).pop(); return s ? s.innerText.replace(/\\s+/g,' ').slice(0,110) : null"),
                 figure=js("var s=[].slice.call(document.querySelectorAll('.sheet')).pop(); return s ? s.querySelectorAll('svg path').length : 0"),
                 errs=js("var e=__errs.slice(); __errs.length=0; return e"))
            js("var o=Router.overlays(); for(var i=0;i<o.length;i++) history.back();"); time.sleep(0.6)
        js("localStorage.setItem('__probe','1'); return 1"); d.get(url); time.sleep(1.6)
        step('reload', sessions=js("return S.sessions.length"), route=js("return Router.cur().name"), errs=js("return __errs.slice()"))
    except Exception as e:
        step('workout', fail=str(e)[:300])
finally:
    json.dump(res, open(os.path.join(OUT, 'result.json'), 'w'), indent=1)
    d.quit()
