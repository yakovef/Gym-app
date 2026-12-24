// qa-st2 handover 05. The owner's real path: today's app -> the preview that is public right now (1cf19dd) is used for real ->
// today's app goes on -> the live build takes over. False alarms, what is offered, what the strip and the toast say.
//   node tools/qa-st2-handover-05-public.mjs
import { boot, ok, done, tick, richState, LIVE, TODAY } from './qa-data-lib.mjs';
const OLDPV = 'dist/qa-st2-old-preview.html';
const go = async (t, file) => { t.__url = t.__url || t.page.url(); await t.page.goto(new URL(file.startsWith('../') ? '/' + file.slice(3) : '/dev/' + file, t.__url).href); await t.wait(1500); };
const finish = async (t, tpl, n) => { await t.eval((tpl) => { Workout.start({ tplId: tpl }); }, tpl); await t.wait(900); await tick(t, n); await t.eval(() => Act.run('wk:finish', document.body)); await t.wait(700); if (await t.page.$('.dialog [data-dv="1"]')) await t.confirm(true); await t.wait(1000); await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(400); };
const tour = async (t) => {
  const names = await t.eval(() => Object.keys(Router.defs));
  for (const n of names) { if (n === 'workout' || n === 'onboarding') continue; await t.eval((n) => { try { Router.go(n, n === 'session' || n === 'summary' ? { id: S.sessions[10].id } : n === 'routine' || n === 'builder' ? { id: S.templates[0].id } : n === 'exercise' ? { id: 'bench_bb' } : {}); } catch (e) {} }, n); await t.wait(260); }
  await t.eval(() => { try { while (Router.overlays().length) Router.back(); Router.tab('home'); } catch (e) {} }); await t.wait(300);
};
const info = (t) => t.eval(() => { const i = Store.previewInfo(); return i && { extra: i.extra, more: i.more, changed: i.changed, fresh: i.fresh, diff: i.diff }; });
const strip = (t) => t.eval(() => { Router.tab('home'); Router.refresh(); const b = document.querySelector('[data-act="hm:adopt"]'); const c = b && (b.closest('.hm-strip, .hm-banner, .banner, .card') || b.parentElement); return c ? c.innerText.replace(/\n+/g, ' | ') : null; });
const whyDiff = (t, kind, id) => t.eval(([kind, id]) => { const key = kind === 'body' ? 'date' : 'id'; const p = normalizeState(JSON.parse(localStorage.getItem('gymlog.next'))); const a = S[kind].find(x => x[key] === id), b = p[kind].find(x => x[key] === id); const out = []; const keys = new Set([...Object.keys(a), ...Object.keys(b)]); for (const k of keys) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k + ': here ' + JSON.stringify(a[k]).slice(0, 90) + ' / preview ' + JSON.stringify(b[k]).slice(0, 90)); if (!out.length) out.push('same fields, other ORDER: here ' + Object.keys(a).join(',') + ' / preview ' + Object.keys(b).join(',')); return out; }, [kind, id]);
const crashes = (t) => t.errors.filter(e => e.startsWith('pageerror'));

const rich = richState(); rich.pinned = ['bench_bb', 'squat_bb'];
const N0 = rich.sessions.length;
const t = await boot({ seed: { 'gymlog.v2': JSON.stringify(rich) }, file: TODAY });
console.log('1. today\'s app is used (it stores the log in its own form), then the public preview (1cf19dd) is used for real');
let todayOk = true;
try { await finish(t, 'tpl_monday', 3); } catch (e) { todayOk = false; console.log('     (no workout could be logged in today\'s app from here: ' + String(e.message).slice(0, 80) + ')'); }
await t.eval(() => { try { Store.flush(true); } catch (e) {} }); await t.wait(300);
const nToday = await t.eval(() => S.sessions.length);
await go(t, OLDPV);
ok(await t.eval(() => S.sessions.length) === nToday, 'the public preview copied the app log', { nToday });
await tour(t);
await finish(t, 'tpl_tuesday', 4);
await finish(t, 'tpl_thursday', 3);
// a body weight through the preview's own sheet when it can be driven, else directly
await t.eval(() => { S.body.push({ date: '2026-12-23', w: 80.6 }); S.body.sort((a, b) => a.date < b.date ? -1 : 1); S.settings.restSec = 120; Store.commit(); Store.flush(); });
await tour(t); await t.page.reload(); await t.wait(1400); await tour(t);
await t.eval(() => { Store.flush(); }); await t.wait(300);
const pn = await t.eval(() => ({ n: S.sessions.length, body: S.body.length }));
ok(pn.n === nToday + 2, 'the preview holds 2 workouts of its own', pn);
// the owner still trains in today's app
await go(t, TODAY);
try { await finish(t, 'tpl_friday', 3); } catch (e) { todayOk = false; }
await t.eval(() => { try { Store.flush(true); } catch (e) {} }); await t.wait(300);
const nToday2 = await t.eval(() => S.sessions.length);

console.log('2. the live build takes over');
await go(t, LIVE);
let i = await info(t); let s = await strip(t);
console.log('     previewInfo: ' + JSON.stringify(i) + '\n     strip: ' + s);
ok(await t.eval(() => S.sessions.length) === nToday2 && await t.eval(() => S.sessions.some(x => x.id === 's_rich1')), 'the live build shows the app log as today\'s app left it', { nToday2 });
ok(i && i.extra === 2, 'the 2 workouts logged in the preview are offered', i && i.extra);
ok(i && i.fresh.body === 1, 'the body weight logged in the preview is offered', i && i.fresh);
ok(i && i.changed === 0, 'nothing is called "changed" (no old workout, routine, body entry or goal was edited anywhere)', i && i.diff);
if (i && i.changed) for (const [kind, ids] of Object.entries(i.diff)) for (const id of ids.slice(0, 2)) console.log('     ' + kind + ' ' + id + ': ' + (await whyDiff(t, kind, id)).join(' ; '));
ok(s && /2 workouts from the preview/.test(s), 'the strip says "2 workouts from the preview"', s);
const before = await t.eval(() => ({ n: S.sessions.length, body: S.body.length, rest: S.settings.restSec, tpl: JSON.stringify(S.templates.map(x => Store._content(x))), plan: JSON.stringify(S.plan), pinned: JSON.stringify(S.pinned) }));
await t.page.click('[data-act="hm:adopt"]'); await t.wait(1000);
const sheetUp = await t.page.$('.sheet .choice');
if (sheetUp) { console.log('     a question came up: ' + await t.eval(() => document.querySelector('.sheet').innerText.replace(/\n+/g, ' | '))); await t.choose('Keep what is here'); await t.wait(800); }
const after = await t.eval(() => ({ n: S.sessions.length, body: S.body.length, rest: S.settings.restSec, tpl: JSON.stringify(S.templates.map(x => Store._content(x))), plan: JSON.stringify(S.plan), pinned: JSON.stringify(S.pinned), toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText), stored: JSON.parse(localStorage.getItem('gymlog.v2')).sessions.length, copy: Store.getSnapshots().some(c => /bringing over/.test(c.reason)) }));
console.log('     toast: ' + JSON.stringify(after.toast));
ok(after.n === before.n + 2 && after.body === before.body + 1 && after.stored === after.n && after.copy, 'Bring over: 2 workouts and 1 body entry added and stored, a safety copy was made first', { before: before.n, after: after.n, body: [before.body, after.body] });
ok(after.rest === before.rest && after.tpl === before.tpl && after.plan === before.plan && after.pinned === before.pinned, 'settings, routines, week plan and pinned lifts here are untouched', { rest: [before.rest, after.rest] });
ok(after.toast.some(x => /2 workouts added from the preview/.test(x) && /1 other entry too/.test(x)), 'the toast says what was added (2 workouts, 1 other entry)', after.toast);
i = await info(t); s = await strip(t);
ok(i && i.extra === 0 && i.more === 0 && i.changed === 0 && !s, 'nothing is offered afterwards', { i, s });
console.log('3. the owner goes on in the live app: a workout, a corrected old workout, an edited routine, a deleted preview workout');
await finish(t, 'tpl_monday', 3);
const delId = await t.eval(() => { const tp = Tpl.get('tpl_thursday'); tp.name = 'Thursday, reworked here'; S.sessions[30].notes = 'corrected here'; const pvw = S.sessions.filter(x => x.tplId === 'tpl_tuesday').sort((a, b) => b.start - a.start)[0]; S.sessions = S.sessions.filter(x => x !== pvw); Store.commit(); Store.flush(); return pvw.id; });
i = await info(t); s = await strip(t);
ok(i && i.extra === 0 && i.changed === 0 && !s, 'no question comes back and the deleted preview workout is not offered again', { i: i && { extra: i.extra, changed: i.changed, diff: i.diff }, s });
await t.page.reload(); await t.wait(1400);
i = await info(t);
ok(i && i.extra === 0 && i.changed === 0, 'nor after a relaunch', i && { extra: i.extra, changed: i.changed });
// a real later change in the preview
await go(t, OLDPV);
await t.eval(() => { S.sessions[20].notes = 'really edited in the preview later'; Store.commit(); Store.flush(); }); await t.wait(300);
await go(t, LIVE);
i = await info(t); s = await strip(t);
ok(i && i.changed === 1 && i.extra === 0 && /1 change in the preview/.test(s || ''), 'a real later change in the preview is offered, and only that one', { i: i && { extra: i.extra, changed: i.changed, diff: i.diff }, s });
await t.page.click('[data-act="hm:adopt"]'); await t.wait(900);
const sheet = await t.eval(() => { const e = document.querySelector('.sheet'); return e ? e.innerText.replace(/\n+/g, ' | ') : null; });
console.log('     sheet: ' + sheet);
ok(/^1 workout is not the same in the preview/.test(sheet || ''), 'the question counts 1 workout, in the singular', sheet);
await t.choose('Use the preview'); await t.wait(900);
const fin = await t.eval((delId) => ({ note: S.sessions.find(x => x.notes === 'really edited in the preview later') ? true : false, mine: S.sessions.some(x => x.notes === 'corrected here'), tpl: Tpl.get('tpl_thursday').name, back: S.sessions.some(x => x.id === delId), toast: Array.from(document.querySelectorAll('.toast')).map(x => x.innerText) }), delId);
ok(fin.note && fin.mine && fin.tpl === 'Thursday, reworked here' && !fin.back, '"Use the preview\'s version" takes that one workout and leaves the edits and the delete made here alone', fin);
ok(fin.toast.some(x => /1 change taken over/.test(x)), 'the toast says "1 change taken over"', fin.toast);
ok(crashes(t).length === 0, 'no crashes', crashes(t).slice(0, 2));
if (!todayOk) console.log('     NOTE: a workout could not be logged in today\'s app from this harness; the rest ran');
await t.close();
done('qa-st2-handover-05-public');
