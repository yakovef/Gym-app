import { open } from './harness.mjs';
const t = await open({ seed: 'demo', file: 'dist/zz.html' });
const p = t.page;
const st = async (label) => console.log(label, JSON.stringify(await t.eval(() => ({routes: Router.routes().map(r=>r.name), ovs: Router.overlays().length, bdepth: Router.bdepth, hist: history.length, state: history.state, dom: document.querySelectorAll('.sheet,.dialog').length}))));
await st('start');
await p.click('#go-a'); await p.waitForTimeout(150); await st('after go a');
await p.click('#go-b'); await p.waitForTimeout(150); await st('after go b');
await p.goBack(); await p.waitForTimeout(200); await st('after back');
// open sheet, close via back
await t.eval(() => { window.__sh = UI.sheet({title:'Sheet', body:'<p>hi</p><button id="inner" class="btn" data-act="ui:close">Close</button>'}); });
await p.waitForTimeout(150); await st('sheet open'); await t.shot('zz-sheet');
await p.goBack(); await p.waitForTimeout(400); await st('after back (sheet should close)');
// open sheet, close via button, then immediately open choose
await t.eval(() => { UI.sheet({title:'S2', body:'<button id="inner2" class="btn" data-act="ui:close">Close</button>'}); });
await p.waitForTimeout(100);
await p.click('#inner2'); await t.eval(() => { window.__c = UI.choose({title:'Pick', options:[{value:'x', label:'X', icon:'dumbbell'},{value:'y', label:'Y', sub:'why'}]}); });
await p.waitForTimeout(400); await st('choose open after close'); await t.shot('zz-choose');
await p.click('[data-ci="1"]'); await p.waitForTimeout(400);
console.log('choose result', await t.eval(() => window.__c));
await st('after choose');
// confirm then back
await t.eval(() => { window.__cf = UI.confirm({title:'Delete workout?', msg:'This cannot be undone.', ok:'Delete', danger:true}); });
await p.waitForTimeout(200); await t.shot('zz-confirm');
await p.goBack(); await p.waitForTimeout(400);
console.log('confirm result (back)', await t.eval(() => window.__cf));
await st('after confirm back');
// navigate from within a sheet
await t.eval(() => { UI.sheet({title:'S3', body:'<button id="gob" class="btn" data-act="nav:go" data-to="b">to B</button>'}); });
await p.waitForTimeout(150); await p.click('#gob'); await p.waitForTimeout(500); await st('nav from sheet');
await p.goBack(); await p.waitForTimeout(400); await st('back from B (should be A, no sheet)');
// tab switch with depth
await p.click('[data-tab="history"]'); await p.waitForTimeout(500); await st('tab history');
await t.shot('zz-history');
await p.goBack(); await p.waitForTimeout(400); await st('back at root (browser leaves page or stays)');
await t.eval(() => UI.toast('Workout deleted', {action:{label:'Undo', fn(){}}}));
await p.waitForTimeout(100); await t.shot('zz-toast');
console.log('ERRORS', t.errors);
await t.close();
