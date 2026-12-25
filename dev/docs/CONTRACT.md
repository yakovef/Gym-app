# Gym Log v3 "forest" — Build Contract (READ FULLY BEFORE WRITING CODE)

Gym Log is ONE self-contained HTML file that its owner opens on a phone (GitHub Pages link, added to the home screen).
v3 rebuilds the look and the structure around a living forest. Read `docs/DESIGN.md` next: it holds the design language,
the screen map and your work package. Bar: it should look and feel like a top App Store app, with zero console errors,
and it must never lose data.

Who it is for: one person, the owner. An intermediate lifter on a 4-day split who trains at a gym and sometimes at home
with a pull-up bar and 8 / 12 / 16 kg dumbbells. English only. Phone only (360–430 px wide).

Working directory (DEV): `/home/user/Gym-app/dev`
- `parts/` — source fragments; `python3 build.py --channel preview --out dist/next.html` joins them into one file.
  - shared core (read-only for module agents): `00-head.html`, `05-font.css`, `09-tokens.css`, `10-core.css`, `20-shell.html`,
    `30-core.js`, `31-data.js`, `32-pwa.js`, `33-sun.js`, `34-forest.*`, `35-bodymap*`, `36-grove.js`, `99-boot.js`
  - `4N-<module>.js` + `4N-<module>.css` — one feature module each, owned by one agent each
- `tools/harness.mjs` — Playwright helper; `tools/seeds/{demo,legacy,fresh}.json` — test data
- `dist/`, `shots/` — generated, git-ignored
- The LIVE app is `/home/user/Gym-app/index.html`. NEVER touch it. v3 ships as a separate preview file.

## Product decisions (v3)
- Three tabs: Forest (home) · Train · Progress. "Me" (profile, settings, backup) opens from the forest's corner.
  History is the "Log" face of Progress. Fewer screens: prefer a section or a sheet over a new route.
- The forest is the first screen: the scene on top, today's workout and ONE start button under it.
- The look follows the sun (four phases). Every screen must look right in all four.
- Rewards are light: an oak that grows with every workout (10 levels), one tree per training week, blossoms for records,
  ten animals as badges. No pressure, no streak anxiety, nothing dies when the owner rests.
- Forest language lives on Home, the finish summary and Me. Screens where numbers are entered stay plain, clean and fast.
- Kept from v2: rest-day "bonus" routines (`light:true`; sessions `bonus:true`), finish flow (the session is SAVED FIRST, then
  one summary screen whose edits patch the saved session), data safety (backup nudges, export, import with preview and
  Merge/Replace, automatic snapshot before import/reset), plate / 1RM / warm-up tools, 8 program presets.
- Every existing feature and every stored field keeps working. Old route names keep working.

## HARD RULES (violations break the app)
1. Your JS file is one IIFE: `(() => { 'use strict'; ... })();` — no top-level declarations.
2. Export only via `Router.register(...)`, `Act.on({...})`, `Object.assign(<Interface>, {...})` for interfaces you own,
   `App._afterBoot.push(fn)`, `Store.on(fn)`, `Theme.on(fn)`.
3. Prefix every action name, CSS class, element id with your module prefix (home `hm`, workout `wk`, summary `su`, train `tr`,
   builder `bd`, history `hi`, progress `pg`, insights `ins`, profile/me `pf`). Never restyle core classes globally; scope
   overrides under your own class.
4. Do NOT edit shared core files or another agent's files. If core has a bug or lacks something, work around it inside
   your module and REPORT it (exact function + problem).
5. Never use `alert()/confirm()/prompt()` — use `UI.confirm/UI.prompt/UI.choose/UI.sheet/UI.toast`.
6. No external requests (no CDN, fonts, images). Inline SVG only. The only allowed outbound link: a YouTube *search* URL on
   the exercise how-to (user-initiated, new tab).
7. Escape every user/data string put into HTML with `esc()`. Use `attrs({...})` for data-* attributes.
8. Dates: local `'YYYY-MM-DD'` keys via `D.*` — never `toISOString().slice(0,10)`.
9. Weights are stored in **kg** always. Display with `U.fmt(kg)` / `U.num(kg)`; put values into `<input>` with `U.input(kg)` and
   read them back with `U.toKg(el.value)`. Distances in km, lengths in cm. Parse numbers with `parseNum()` (accepts "62,5").
   Number inputs: `type="text" inputmode="decimal"` (weights) or `inputmode="numeric"` (reps), font-size ≥ 16px.
10. Never re-render a whole screen while the user is typing in it. Update state on `data-input`, patch only the affected DOM.
11. After changing `S` call `Store.commit()`. For the active workout (`S.active`) call `Store.saveActiveSoon()` instead.
12. Every destructive action: `UI.confirm({danger:true})` OR an undo toast.
13. Touch targets ≥ 44px. Layout works at 360px and 390px widths with no horizontal scroll. Respect safe areas.
14. COLOURS COME FROM TOKENS ONLY (`var(--…)`, see DESIGN.md). No hex/rgb literals in module CSS or inline styles, except
    `#fff`/`#000` inside an `rgba()` scrim over the forest scene. Routine colours come from `Tpl.color(t)`.
15. Storage keys: build them from `STORE_KEY` (`STORE_KEY + '.mykey'`). Never write `gymlog.v2…` literally: the preview build must
    not touch the live app's data.
16. No `console.log` in shipped code. Zero console errors/warnings during your tests.
17. Copy: short, calm, plain English, sentence case. Never show "NaN", "undefined", "Infinity", "-0", or an empty chart with
    axes — show a friendly empty state. No guilt, no exclamation-mark hype.
18. Keep every feature your module had. If you remove or move something, say where it went in your report.

## CORE API (all globals; see parts/30-core.js for exact code)
Utilities: `$(sel,root)`, `$$(sel,root)`, `esc(s)`, `attrs(obj)`, `uid(prefix)`, `clamp`, `isNum`, `roundTo(n,step)`,
`round2`, `sum(arr,fn)`, `debounce(fn,ms)` (has `.flush/.cancel`), `deepClone`, `plural(n,'set')`, `slug`,
`parseNum(v)`, `parseDuration('1:30')→90`, `haptic(ms)`, `logError(err, where)`, `ic(name,size,cls)` → `<svg>`.
Icon names: home history dumbbell chart user plus minus check x chev-r chev-l chev-d chev-u back more more-v trash
edit copy play pause stop skip timer flame trophy star star-o calendar calendar-check settings download upload share
search filter scale ruler target medal bolt heart pulse note swap grip info warn sun moon plate calc list layers clock
refresh link body lock bell sparkle book repeat arrow-up arrow-down arrow-r trend-up trend-down trend-flat sound mute
phone database palette shield kettlebell grid external clipboard eye pin rocket smile folder logo crown zzz weight
trees tree pine leaf sprout acorn mountain sunrise sunset paw wand.

Constants: `APP_NAME`, `APP_VERSION`, `LB` (kg per lb), `IS_IOS`, `IS_ANDROID`, `TPL_COLORS` {ember,blue,teal,violet,rose,lime,gold,slate,cyan,pink → hex},
`CHANNEL` ('live'|'preview'), `STORE_KEY` (never write a literal `gymlog.v2…` key: build keys from `STORE_KEY`), `PHASES`, `THEME_MODES`, `SEASONS`.

Dates `D`: `today()`, `key(date)`, `parse(key)→Date`, `fromTs(ms)`, `add(key,n)`, `diff(a,b)` (a−b days), `dow(key)`,
`weekStart(key)` (honours settings.weekStart), `monthStart`, `addMonths`, `daysInMonth`, `isToday`, `fmt(key,opts)`,
`long`, `full`, `short`, `monthName(key,long)`, `dayName(dow,'short'|'long'|'narrow')`, `rel(key)` ("Today", "Yesterday",
"Monday", "Mar 3"), `time(ms)`, `ago(ms)`, `greeting()`.

Units `U`: `u` ('kg'|'lb'), `isLb()`, `toDisp(kg)`, `toKg(v)`, `num(kg)` ("62.5"), `input(kg)` (for input values),
`fmt(kg)` ("62.5 kg"), `label()`, `distLabel/distDisp/distToKm`, `lenLabel/lenDisp/lenToCm`, `plates()`, `barDisp()`.
Format `F`: `n(x,dec)`, `int`, `compact` (12.3k), `vol(kg)` ("12.3k kg"), `dur(sec)` ("1h 05m"), `clock(sec)` ("1:05"),
`pct`, `signed(x)` ("+2.5"), `set(set,type)` ("60 kg × 8"), `sets(sets,type)`, `setsShort(sets,type)` ("60×8, 60×8").

State `S` (alias of `Store.s`) — shape:
```
S.profile  {name, goal:'strength'|'muscle'|'fatloss'|'general', level:'beginner'|'intermediate'|'advanced',
            where:'gym'|'basic'|'home'|'bodyweight', weeklyTarget, onboarded, createdAt, heightCm, sex, birthYear,
            homeKit:{pullup:bool, db:[kg…], kb:[kg…], bench:bool, bands:bool}}      ← what exists at home (see Kit)
S.settings {units, theme:'sun'|'system'|'day'|'golden'|'twilight'|'night', accent:'evergreen'|'spring'|'autumn'|'winter',
            restSec, autoRest, sound, vibrate, keepAwake, barKg,
            platesKg[], platesLb[], weekStart(0=Sun|1=Mon), showRPE, bonusCounts, progression:'top'|'all'}
S.customEx {id: exerciseDef}        S.exPrefs {exId: {note, rest(sec), inc(kg)}}
S.templates [{id, name, color, note, ex:[{exId, sets, lo, hi, rest, note, link, w}], light, place?('home'), prog, created, lastUsed}]
S.plan     {mode:'week'|'rotation', week:{'0'..'6': tplId}, order:[tplId], name}
S.sessions [{id, tplId, name, date, start(ms), end(ms|null), dur(sec|null), bonus?, place?('home'; absent = gym), legacyDay?,
            ex:[{exId, note?, link?, sets:[{w(kg), r, t(sec), d(km), k:'n'|'w'|'d'|'f', rpe?}]}],
            notes, rating(0-5), improved:[strings], bw?(kg)}]   — only completed sets are stored
S.body     [{date, w(kg), bf(%), m:{waist,chest,arms,thighs,hips,neck,shoulders,calves (cm)}}]
S.goals    [{id, type:'lift'|'bw'|'freq', exId, target(kg|count), reps, created, doneAt}]
S.pinned   [exId]   S.achievements {id: ts}
S.active   (in-progress workout, persisted separately) {id, tplId, name, start(ms), date, editingId, notes, touched(ms), place?('home'),
            restEnd(ms|null), restTotal(sec), restKey, ex:[{key, exId, note, rest, lo, hi, link,
            sets:[{id, w, r, t, d, k, rpe, done, at(ms when checked), edited?}]}]}
S.meta     {created, lastBackup, migrated, dismissed:{}, tips:{}, errors[], lastOpen, installDismissed, schema:3, forestSeed,
            preview:{copiedAt, sessions}|null}
```
Set kinds `k`: 'n' normal, 'w' warm-up (excluded from PRs/volume stats/progression), 'd' drop set, 'f' failure.
Exercise types `t`: 'wr' weight×reps, 'bw' bodyweight reps (w = added kg, negative = assisted), 't' timed hold (t sec),
'cd' cardio (d km + t sec).

Store: `Store.commit()`, `Store.saveActiveSoon()`, `Store.flush()`, `Store.flushActive()`, `Store.on(fn)`,
`Store.snapshot(reason)` → bool (**check it** before anything that replaces or deletes: false = change nothing and say so),
`Store.getSnapshots()` → `[{key, at, reason, sessions, older, state}]` newest first (`key` is the copy's id, not a storage
key; find a copy by `reason`), `Store.getSnapshot(key?)`, `Store.restoreSnapshot(key?)` → bool (false = nothing changed),
`Store.snapshotBytes()`, `Store.dropSnapshots()`, `Store.copiesUnreadable()` → bool, `Store.replace(state)` → bool (false: in
memory but not stored), `Store.usageBytes()`, `Store.rev` (a number that grows with every
`commit()`; use it as a cache key), `Store.persist()`, `Store.recopyLive()` → bool (makes its own safety copy; false = nothing changed, `Store.recopyWhy` = `'nolog'|'nocopy'|'noroom'`), `Store.liveInfo()` → `{sessions, newer}|null`
and `Store.liveState()` → `'ok'|'missing'|'unreadable'` (preview channel only),
`Store.previewInfo()` → `{sessions, extra, more, last, changed, both, unsure, fresh, diff, changedSessions:[id],
changedTemplates:[id], changedBody:[date], changedGoals:[id]}|null` (`both` = of the changed ones, edited here too;
`unsure` = no record of where it was edited), `Store.previewCopiesInfo()` → `{copies, only, unreadable, damaged}|null` and
`Store.adoptPreview({takeChanged})` →
`{added, routines, body, goals, own, prefs, taken, left, stored, remembered}|null` (live channel only: what was made in the preview and is not
here yet is merged in; what is in both logs with different content stays as it is here unless `takeChanged`, which needs a
safety copy and throws without one), `Store.previewBytes()`, `Store.dropPreview()` (live channel only; see "Data safety
rules"), `Store.exportObject()`, `Store.parseImport(text)` → `{kind, summary:{sessions,from,to,templates}}` (throws Error with
friendly message), `Store.applyImport(parsed, 'merge'|'replace')` → `{added, routines, body, goals, own, prefs, stored}` for a Merge,
`Store.storageOk`, `defaultState()`.

Exercises `Ex`: `get(id)` (never null; `.missing` if unknown), `exists(id)`, `name(id)`, `type(id)`, `all()`,
`findByName`, `muscleName(m)`, `equipName(eq)`, `muscles(id)`, `search(q, {m, eq})` (ranked, most-used first),
`similar(id)` (same movement group first), `addCustom(def)` → id, `inc(id, w)` (kg increment), `loadHint(id)`
("per dumbbell"…), `firstTimeHint(id)`, `prefs(id)`, `setPref(id, patch)`, `restFor(id)`.
Exercise def: `{id, name, m, m2[], eq, t, g, cue, steps[], tips[], aka, custom}`. Globals `MUSCLES`, `EQUIP`,
`EXERCISES`, `PROGRAMS` come from 31-data.js.

Calc: `e1rm(w,r)`, `weightFor(e1rm,reps)`, `isWork(set)`, `valid(set,type)`, `score(set,type)`, `best(sets,type)`,
`setVol(set,type)`, `exVol(exEntry)`, `sessionDur(s)`, `sstats(s)` → `{vol,sets,reps,exCount,dur,prs}`,
`sessions()` (oldest→newest, cached), `sessionsDesc()`, `exHistory(exId)` → `[{s,e}]`, `useCounts()`, `usedExIds()`,
`getSession(id)`, `last(exId, beforeMs, excludeSid)` → `{s,e,sets,date}|null`, `lastN(...)`, `bests(exId, beforeMs, excludeSid)`,
`setPRs(set, type, bests)` → kinds[], `prMap()` → `{bySession:{sid:[rec]}, byEx:{exId:[rec]}, feed:[rec newest first]}`
(rec = `{sid, exId, kind:'e1rm'|'weight'|'reps'|'time'|'distance', v, set, date, start}`), `records(exId)` → `{e1rm, weight,
reps1, setVol, time, distance, repMax:{reps:{v,date,sid}}, sessions, sets, reps, vol, first, last}` (each record `{v, date, sid, set}`),
`series(exId)` → `[{x, date, sid, e1rm, maxW, vol, reps, totalReps, t, d, best, sets}]`, `suggest(exId, lo, hi, beforeMs, excludeSid)`
→ `{w, r, t, d, kind:'up'|'reps'|'hold'|'deload'|'back', msg}|null`, `trend(exId, before, exclude)` → `{dir, pct}|null`,
`counts(session)` (counts toward target?), `weekCounts()`, `goalFor(weekKey, target)` (the weekly goal for that week: pro-rated in the
week the owner started), `streak()` → `{current, best, thisWeek, target}` (weeks hitting target),
`weekSeries(n)` → `[{start,end,count,vol,sets,dur,label}]`, `muscleSets(fromKey,toKey)` → `{muscle: sets}`, `totals()`, `onDate(key)`.

Routines `Tpl`: `get(id)`, `all()`, `color(t)` → hex, `create(name, ex, extra)`, `remove(id)`, `duplicate(id)`, `setCount(t)`,
`estSec(rows, place)` → seconds for rows `[{exId, sets, rest?}]` (the one time formula: `estMin` and the builder both use it),
`estMin(t)` (the same, rounded to 5 minutes), `muscles(t, n)` → names, `summary(t)` ("6 exercises · ~55 min"), `lastDone(id)` → session|null,
`addProgram(progId, makePlan)` → ids.  Plan: `Plan.mode()`, `Plan.tplForDow(dow)`, `Plan.week()` → 7 ×
`{key, dow, tpl, sessions, isToday, isPast}`, `Plan.doneThisWeek()` → Set(tplIds), `Plan.upNext()` →
`{tpl, reason:'today'|'next'|'missed'|'rotation'|'weekDone'|'none', light, doneToday, day}`.

Router: `Router.register(name, {tab:'home'|'history'|'train'|'progress'|'profile'|null, full:bool, render(params)→html,
mount(rootEl, params)?, unmount()?})`, `Router.go(name, params)`, `Router.replace(name, params)`, `Router.back()`,
`Router.tab(t, params?)` (t = a key of TAB_ROOTS: home, train, progress, history, profile), `Router.refresh()` (re-render
current, keeps scroll), `Router.cur()` → `{name, params}`, `Router.overlays()`.
THREE TABS are visible: Forest (`home`), Train (`train`), Progress (`progress`). `history` is a face of Progress ("Log") and
`profile` ("Me") is opened from the forest; both stay tab roots. `TAB_SHOWN` decides which tab lights up.
Me is ONE page: `Router.go('profile', {sec:'animals'|'goals'|'kit'|'settings'|'data'|'tools'|'about'})` opens it scrolled to that
section (the old routes achievements, goals, settings, data, tools, about do the same). A module that scrolls in `mount` must do it
after the frame the router uses to restore scroll (requestAnimationFrame).
`UI.hub('progress', key, localAct?)` renders the one strip "Overview · Lifts · Body · Log" (`HUBS.progress`); every face shows it
under its large title inside `<div class="pg-segbar">…</div>`.
`full:true` hides the tab bar (use for the active workout, editors, onboarding, summary). `hideResume:true` hides the
core "workout in progress" bar on that route (home uses it because it shows its own Continue card).
Data freshness: a tab root that shows data changed by sheets/other flows may subscribe
`Store.on(() => { if(Router.cur().name === 'home' && !Router.overlays().length) Router.refresh(); })` — never refresh while
the user is typing in that screen.
Generic actions: `nav:back`, `nav:tab` (data-tab), `nav:hub` (data-area, data-k), `nav:go` (data-to, data-id, data-p='{"json":1}'), `ui:close`
(closes the overlay containing the element), `ex:open` (data-id → exercise detail), `app:resume`.

Actions: `Act.on({'xx:name': (el, ev) => {}})`; markup `data-act` (click), `data-input` (input event),
`data-change` (change event), `data-enter` (Enter key). Read params from `el.dataset`.

UI (overlays integrate with the back button automatically):
- `UI.sheet({title, body, footer, full, cls, headerRight, onOpen(el, sheet), onClose, dismissible, hideClose})` →
  `{el, body, set(html), setTitle, setFooter, close()}`
- `await UI.confirm({title, msg, ok, cancel, danger, icon})` → bool; `await UI.alert({title, msg})`;
  `await UI.prompt({title, msg, value, placeholder, inputmode, type, ok})` → string|null;
  `await UI.choose({title, options:[{value, label, sub, icon, danger}], value, footnote})` → value|undefined
- `UI.toast(msg, {type:'ok'|'err', action:{label, fn}, ms})`, `await UI.celebrate({title, msg, icon, btn, confetti})`, `UI.confetti()`
- Builders (return HTML strings): `UI.hdr({title, sub, back, actions, center})` (sticky header for sub-pages),
  `UI.largeTitle(title, sub, rightHtml)` (tab roots), `UI.row({icon, iconCls:'accent', iconStyle, title, titleHtml, sub, subHtml,
  right, chev, act, data, cls})`, `UI.empty({icon, title, text, cta:{label, act, data, icon, cls}})`, `UI.seg(act, [{v,l}], value, data)`,
  `UI.switch(act, checked, data)` (data-change → `el.checked`), `UI.chips(act, [{v,l,icon}], value, data)`,
  `UI.ring(0..1, {size, stroke, label, color})`, `UI.bar(0..1, cls)`, `UI.stat({label, value, valueHtml, unit, sub, icon})`,
  `UI.tag(text, cls, icon)`, `UI.prBadge(label, stamp)`, `UI.trend(Calc.trend(...))`, `UI.field(label, innerHtml, hint)`,
  `UI.sectionHd(title, linkLabel, act, data)`.
Charts (SVG strings, tooltips automatic): `Chart.line(pts[{x,y,tip}], {h, yFmt, xFmt, goal:{y,label}, color, area, dots, zero, empty, extraPath})`,
`Chart.bars(items[{l,v,on,tip,color}], {h, fmt, avg, target, allOn, maxLabels, empty})`, `Chart.hbars(rows[{l,v,right,rightHtml,cls}], {max})`,
`Chart.donut(segs[{v,color}], {size, stroke, center})`, `Chart.spark(values, {w,h,color})`,
`Chart.heat(counts{date:n}, {weeks, act, bonus:Set})` (cells get data-act/data-date when tappable).
Misc: `Fx.beep('tick'|'done'|'success'|'tap')`, `Fx.vibe(pattern)`, `Fx.flash()`, `Fx.canVibrate()`, `Tick.on(fn)/off(fn)` (1 s),
`Wake.on()/off()`, `Kbd.open`, `Files.save(name, mime, content)`, `Files.download`, `Files.copy(text)`,
`Files.shareText(text)`, `Files.pickText(accept)` → text|null, `Backup.run()`, `Backup.copy()`, `Backup.daysSince()`, `Backup.due()`,
`Install.standalone()`, `Install.isFile()`, `Install.canPrompt()`, `Install.guide()`.

Cross-module interfaces (stubs in core; owner fills them with `Object.assign`):
- `Workout` (owner: workout) — `isActive()`, `start(opts)` opts `{tplId}` | `{empty:true}` | `{fromSession:id}` |
  `{custom:{name, ex:[{exId, sets, lo, hi, rest, note}], light?, place?, tplId?}}` (a one-off workout; nothing is saved as a routine.
  `tplId` = the routine it stands in for, e.g. its home version: the saved session carries that `tplId`, so the routine's day counts as done), plus
  optional `{date:'YYYY-MM-DD'}` (log a past day) and `{place:'home'|'gym'}`; `resume()`, `discard()`, `edit(sessionId)`, `elapsed()`.
- `Builder` (owner: builder, `47-builder.js`; `Builder.open.isStub` is true while only the core stub is loaded: hide entry points then):
  - `open(preset?)` shows the workout builder. `preset` = `{place:'home'|'gym', minutes:20|30|45|60,
    focus:'auto'|'push'|'pull'|'legs'|'upper'|'lower'|'full'|[muscleIds], days:1..4, fromTpl:tplId}` (all optional).
    `Builder.open({fromTpl: id, place:'home'})` opens straight on the preview of that routine's home version.
  - `build(opts)` (pure, no UI; same fields as the preset plus `seed`) → `{name, place:'home'|'gym', minutes, est (min), focus,
    ex:[{exId, sets, lo, hi, rest, w, r, note}], muscles:{muscleId: 0..1}}` or `null` when nothing can be built.
  - `homeVersion(tplId)` (pure) → the same shape for a saved routine rebuilt for the home kit, plus `{from: tplId, dropped:[exId]}`;
    `null` when nothing of it can be done at home. Other modules show it with `Builder.open({fromTpl, place:'home'})`.
- `Insights` (owner: lead, `48-insights.js`; pure reads, cached per data change, safe on an empty log):
  - `plateau(exId)` → `{weeks, sessions, kind:'low'|'top'|'kit'|'flat', msg, tip, target:{w, r}|null}` or `null`.
    `msg` = what is going on ("No new best for 5 weeks"), `tip` = one thing to try, `target` = the set to aim for next time.
  - `list(n)` → up to `n` cards, most useful first: `[{id, kind:'plateau'|'balance'|'ratio'|'near'|'rhythm'|'target', icon,
    tone:'accent'|'sun'|'warn'|'info', title, text, act, data}]`. `act` + `data` are a ready-made tap action for the card
    (`attrs({act, …data})` style: e.g. `act:'ex:open', data:{id}`), or `act: ''` when the card is only information.
  - `month(key)` → recap of the month that holds the date key, or `null` when nothing was logged in it:
    `{key:'YYYY-MM-01', label:'December 2026', partial (month still running), workouts (counted ones), light (bonus sessions),
    home, days, dur (sec; 0 when the sessions carry no duration, so hide it then), vol (kg), sets, reps,
    prs:[rec…] (as in Calc.prMap, newest first), prCount (the number to show: same counting as the rest of the app),
    muscles:{muscleId: hard sets}, top:[{m, sets}] (≤ 5, largest first),
    lifts:[{exId, sessions, from, to, pct, unit:'kg'|'reps'}] (only lifts that improved, trained twice or more in the month:
    est. 1RM coming into the month → best in it, bodyweight lifts by reps; best gain first, ≤ 5), best: lifts[0]|null,
    weeks:[Grove.week(key)…] (weeks that start in the month),
    prev:{key, label, workouts, dur, vol, sets, prs (count), same:{to, workouts, dur, vol, sets, prs}|null}|null
    (`same` = the month before up to the same day; only for a month still running),
    delta:{workouts, vol, dur}|null (this month − the month before; against `prev.same` while the month is running)}`.
  - `months()` → `['YYYY-MM-01', …]` every month that has a workout, newest first.
- `ExUI` (owner: train) — `pick({title, multi, exclude, m})` → Promise<[exIds]>, `open(exId)` (default: go to 'exercise'),
  `editCustom(id|null, preset)` → Promise<id|null>.
- `Tools` (owner: profile) — `plates(kg)` opens plate-calculator sheet, `warmup(exId, kg)` → `[{w, r, k:'w'}]`, `oneRM()`.
- `Ach` (owner: profile) — `defs`, `check()` → newly unlocked `[{id, title, desc, icon}]` (records them in S.achievements),
  `list()` → `[{...def, unlocked:ts|null, progress:0..1}]`.
- `BodyUI` (owner: progress) — `logWeight()` opens the log sheet.
- `HistoryUI` (owner: history) — `day(dateKey)` opens a sheet with that day's sessions; `recap(key)` opens the monthly recap
  sheet for the month that holds that date key (built from `Insights.month(key)`).
- `ShareCard` (owner: summary) — `session(sessionId)` → shares a rendered summary image (canvas → PNG) or text fallback.
- `App._afterBoot.push(fn)` — run once after first render.
- Workout → Summary handoff: when a workout is finished the WORKOUT module saves the session (`S.sessions`), sets
  `S.active = null`, runs `const newAch = editing ? [] : Ach.check()` and calls
  `Router.replace('summary', {id: sessionId, ach: newAch.map(a => a.id), edited: !!editing})`. The SUMMARY module renders
  everything from the saved session (`Calc.getSession(id)`), PRs from `Calc.prMap().bySession[id]`, achievements from
  `Ach.defs` by id. Summary edits patch the saved session + `Store.commit()`.

### Data safety rules (from the data-safety audits; `tools/qa-data-*.mjs`, `tools/qa-datafix-*.mjs` and `tools/test-safety-copies.mjs` hold them)
- **Nothing is replaced or deleted without a safety copy.** Import (Replace), reset, "Copy my log again", restoring a safety
  copy and "Use the preview's version" all call `Store.snapshot()` first and stop when it returns false. A Merge deletes
  nothing, so it goes on without one.
- **Safety copies are exact and are never merged or written over.** They live in one key (`<STORE_KEY>.snapshots`):
  `{v, pool, gens}`. Every distinct workout, routine, body entry, goal and settings block is stored once in `pool`; a copy
  (`gens[i]`: `{id, at, reason, lists, one, meta}`) is a list of references into it, so ten copies of a log take little more
  room than one (600 workouts: six copies 1.3 MB; it was 3.6 MB for four; every further copy costs its list of
  references, about 28,000 characters at 600 workouts, plus what is new in it). **A copy goes only when a newer one
  stands for exactly the same log, and never one of the newest five** (`_copiesPrune`), or when the owner deletes the
  copies; so every import, reset, restore and bring-over stays undoable, also after many more of them. A log that is
  the same as the newest copy is not copied again (that copy takes the new date and reason). So no version of anything
  that was once protected can fall out, whatever the order of imports, resets and restores, and what the chooser calls
  "your data as it was" is always a state that existed. A log with nothing in it but a workout in progress is copied
  too. The copies only grow by the owner's own imports, resets, restores and bring-overs; when storage gets full the
  Data screen offers to delete them and says what only they hold.
  Known limit: two tabs of the app that each make a copy within a few milliseconds of each other can write over one
  another (`_copiesWrite` looks again just before it writes and builds anew on what is there, which narrows the moment
  but cannot close it; nothing makes a copy without a tap, so it takes two taps in two tabs at the same instant). `Store.getSnapshots()` → newest first
  `[{key (the copy's id), at, reason, sessions, older, state (built when first read)}]`; `getSnapshot(key?)`,
  `restoreSnapshot(key?)`, `snapshotBytes()`, `dropSnapshots()`. Copies written by earlier builds (one key per copy:
  `.snapshot`, `.snapshot.reset`, each with `.prev`) are read as they are and move into the shared key with the next copy
  that is written (an old key that holds another copy under the same date is kept as a copy of its own; a copy
  without a readable date says "date unknown"). Text in the shared key that cannot be read is put aside
  (`.snapshots.unreadable`), not written over; `Store.copiesUnreadable()` is then true and the Data screen offers
  "Delete safety copies" whatever the room left, because text that cannot even be put aside blocks every new copy.
- **A restore never loses the copy it restores.** The present log is saved as a copy first. With no room for both, the copy
  being put back gives up its place only once its content is safely stored as the log; if the log cannot be stored, the
  restore is refused and everything is put back (`restoreSnapshot` → false: the log in memory, the stored log and every
  copy key are byte for byte what they were; the Data screen says "Nothing was changed"). A copy that holds a workout
  in progress never gives up its place (that workout would have no other home until it is stored). A copy write that
  fails leaves nothing behind either (`_copiesWrite` takes back the text it had put aside).
- **A Replace that cannot be stored changes nothing.** `applyImport` in replace mode (and a backup taken whole on a new
  phone) holds on to what is in memory and in storage first (`Store._hold`); when the phone has no room for the new
  log, everything is put back, safety copies and half-written forms included, and it throws "not enough room …
  nothing was changed". `Store.replace()` returns whether the log was stored. A Merge on a full phone keeps what it
  added in memory like any other change made there, returns `stored:false`, and the Data screen says "not saved yet"
  instead of a success line. (With storage blocked altogether the app works in memory only, as before.)
- **The workout in progress on this phone always wins** over a draft inside a backup or a safety copy.
- **Restore into an empty app = the whole backup** (`applyImport` treats Merge as Replace while nothing is on the phone and
  setup has not been done), so pinned lifts and the forest's shape come back too. The file's envelope
  (`app, format, exportedAt, version`) is not part of the log.
- **The preview only reads the app's keys.** It converts first-version data only when today's log (`gymlog.v2`) is absent, and
  then without writing `gymlog_v1_snapshot`. When the log is absent or unreadable the first screen says so (`.pf-ob-note`).
- **Bring over (the switch, live build only):** `Store.previewInfo()` → `{extra, more, changed, fresh:{list:n}, diff:{list:[key]}, …}`.
  `extra` = workouts made in the preview, `more` = routines, body entries, goals, own exercises and exercise settings made
  there, `changed` = in both logs with different content (sessions, routines, body entries, goals; bookkeeping such as
  `lastUsed` and a goal's `doneAt` is ignored). The Forest strip shows when any of the three is above zero. The owner chooses
  "Use the preview's version" or "Keep what is here"; `adoptPreview({takeChanged})` then remembers the fingerprint of everything
  the preview holds (`gymlog.v2.pvseen`, beside the log, not in it). After that an edit made in the live app is never taken
  for a change in the preview, a workout deleted here is not offered again, and only a real later change in the preview is.
  Taking the preview's versions needs a safety copy and throws without one (nothing changed).
  **On which side was it edited?** The preview records, item by item, a fingerprint of the content both logs last had in
  common (`gymlog.next.base`, written by `Store._baseSync()` at the first copy, when the preview starts and after "Copy
  my log again"; an entry is only set while both logs hold the same content, and only from a log that is stored). An
  item whose preview side still has that fingerprint was edited HERE: it is not a "change in the preview" and nothing
  is asked. Preview data of an earlier build has no record: then everything that differs is asked about. Something
  that is only in the preview is always offered (also a workout deleted here after the copy: offering once is the safe
  side).
  **The record is tied to the bring-over the app's log carries.** An entry made after a bring-over is written as
  `fingerprint@stamp` (the app's `meta.previewAdopted` at that moment; plain `fingerprint` before the first one). An
  entry counts only while the app's log carries EXACTLY the bring-over it was recorded under (plain = none yet).
  After a later bring-over the app's content may have come from the preview, and after an undone one (a safety
  copy put back, an older backup) the log is another one: either way what was "in common" then says nothing about
  this log, and an item that differs is asked about as "which one was not recorded" unless a remembered decision
  settles it. The preview drops an entry of an undone bring-over at its next start. A new stamp always differs
  from the one before (`adoptPreview`), whatever the phone's clock or a hand-edited log says.
  **A decision comes before the record.** When the owner decided on an item before (brought it over, or kept what was
  here) and the preview's version is no longer the one decided on, the preview has changed it since: it is asked
  about whatever the record says (the record is only brought up to date when the preview starts).
  **Decisions belong to the log they were made on.** The remembered fingerprints carry a stamp (`'@'`) that must equal
  `S.meta.previewAdopted` in the log. When the log is taken back (a safety copy restored, an older backup put in its
  place, a reset) the stamp no longer fits, the decisions do not count, and what the preview holds is offered again.
  They are stored only after the log itself is (`adoptPreview` → `stored:false` when it could not be: the Forest says so
  and everything is offered again after a relaunch).
  **The decisions of the bring-over before the last one are kept beside the new ones** (`prev` in the same key; one
  level). When the last bring-over is undone the log carries the earlier one again, its decisions count again
  (`Store._pvSeen()`), and exactly what the undone bring-over brought is offered again. When the log is stored but
  the decisions cannot be (no room, first tried with `prev`, then without): `adoptPreview` → `remembered:false`, and
  the Forest says that the choices could not be remembered and may be asked again. Nothing is decided silently then.
  Known limits, all on the asking side: after two or more bring-overs undone in a row, and after an undone
  bring-over whose `prev` did not fit, the app asks about more than that bring-over brought (also the app's own
  edits, as "which one was not recorded") and offers again a workout that was deleted here.
  `Store.previewBytes()` / `Store.dropPreview()`: the Data screen of the live build offers to delete the preview's own
  data whenever there is any (`pf:dropPreview`; the row and the confirm say what is still only there). That includes
  what only the preview's SAFETY COPIES hold: `Store.previewCopiesInfo()` → `{copies, only, unreadable, damaged}`,
  `only` = workouts that are in those copies and in neither log (set aside there by "Copy my log again", a reset or an
  import), `damaged` = earlier logs of the preview that could not be read and were kept aside. The confirm names them
  and says how to get the workouts back first.
- **"Copy my log again" is all or nothing** (`Store.recopyLive()`, preview only): the safety copy of the preview's log,
  the fresh copy, the workout in progress, half-written forms and the record of what both logs have in common either
  all change or are all put back (`Store._hold`). The record is written from scratch and is part of it: when it
  cannot be stored (`Store._baseErr`) the copy is refused like one that does not fit. With no room the screen says
  "Nothing was changed". Not while a stored workout in progress is still waiting for its safety copy (below).
- A damaged log is kept aside once (`<key>.unreadable.<time>`), not once per launch.
- **An instance that started without a stored log looks before every write until its first one has gone through**
  (`Store._unread`, in `flush` and `flushActive`). A log that is in storage by then was never read here, so it is taken in
  (`absorbStored(text, adopt, unread)`) instead of being written over: adopted whole when nothing was logged here yet,
  otherwise the stored log wins wherever both have something and what was logged here is added (a starter program picked on
  that first screen only when it was trained with). The workout in progress stored with it is taken in too
  (`Store._adoptDraft`), the app leaves the first screen (`Store._foundLog`; a workout screen that shows another
  workout than the one now in memory is drawn again), and finishing setup then adds nothing (`obFinish`). When a
  workout with ticked sets is on screen AND another one with ticked sets is in storage, the one on screen stays and
  the stored one goes into a safety copy ("a workout in progress found in storage") instead of being written over
  (`Store._keepStoredDraft` → `'kept'`). With no room for that copy the stored one stays where it is (`'held'`,
  `Store._draftHeld`): `flushActive` does not store the workout on screen until the copy can be made, the warning at
  the top says that new data is not being saved, and a toast says why. The warning follows `Store.heldNow()` (a
  workout ON SCREEN that is not being stored): it goes when that workout is finished or discarded. `_draftHeld`
  itself stays set until the stored one has a safety copy, is taken in or is gone, so the NEXT workout started here
  is not written over it either. Another tab that ends or changes the stored workout neither ends nor replaces the
  one held on screen (`storage` listener); once the stored one is gone, the one on screen is stored. Known limit:
  a reset or a restore made while `_draftHeld` is set and no workout is on screen leaves that stored workout in
  its key (in no safety copy); it is the workout in progress again after a relaunch. An import
  looks first too (`applyImport`): a Merge then adds to the log that was found, and a Replace that was chosen on the
  empty-looking screen is stopped with "nothing was replaced" (the owner chooses again with the log in front of them). When storage cannot be read at all (it throws), nothing is written. A first screen nobody has used yet is
  **not stored at all** until setup is finished or something is logged or imported. Reason: a phone can hand over empty
  storage for a moment at launch; closing and opening the app again must then find everything where it was. Consequence:
  setup does not resume at its step after a relaunch. Known limit: storage that still reads as EMPTY (no error) at the
  moment of the first save cannot be told from a new phone.
- The owner can delete the safety copies on the Data screen once storage is getting full (`Store.dropSnapshots()`); nothing else
  ever removes them.
- **A Replace with a backup in the first version's format is all or nothing too** (the new log is built from copies of
  the profile, the settings and the bookkeeping, so the log of before can be put back exactly). `Store.replace()` only
  touches the stored workout in progress once the new log is stored.
- **A safety copy that cannot be written does not switch on "Storage is full — new data isn't being saved".** That
  state is for the log and the workout in progress (`_write(key, value, quiet, soft)`: copy writes are soft). Whoever
  asked for the copy says that nothing was changed.
- **Unreadable text in the copies key has three places aside** (`.snapshots.unreadable`, `.unreadable.2`,
  `.unreadable.3`; `Store._asideKeys()`): a second and a third different text do not write over the first, a fourth
  goes behind the third.
- **Undoing a reset on a full phone:** when the log of now is empty, the copy being put back still gives up its place
  (`snapshot(reason, {without})`), so there is room for its log.
- **The sheet for a stored log that cannot be read** (`App.recover`): "Import a backup" that cannot be stored says
  "Nothing was imported" and changes nothing (it used to fall back to a Merge and lift the block on writing);
  "Restore safety copy" that cannot be stored says "Nothing was changed … not enough room". When the unreadable
  text could NOT be kept aside at launch (no room: `Store.loadFailed.key` is null) both ask first, as "Start fresh"
  does, because going on writes over the only place that holds it.

### New in v3 (core, read the code for details)
`Calc.startKey()` → the day the user started (first workout or profile creation). `Calc.prCount(sinceKey?)` → THE number of
records shown anywhere (exercises that set at least one record in a session). `HistoryUI.recap(monthKey?)` opens the monthly
recap sheet (data: `Insights.month(key)`). The strip "Overview · Lifts · Body · Log" is `UI.hub('progress', key)` inside
`.pg-segbar`; core owns its sticky position and the stuck state (`.pg-stuck`, set by `App.scrollHeader()`). Core also paints the
band behind the iPhone status bar in Home Screen mode (`body::before`, by route and theme): do not put content there.
`GL_SMALL_LOG=<file>` makes the test harness list every visible input under 16 px (iPhone zooms the page on those).
`QA_PREVIEW=<file>` / `QA_LIVE=<file>` point every script that names `dist/next.html` / `dist/index.html` at another build.
`Bidi` (core): every element that can cut its text short gets `dir="auto"` at run time, so a Hebrew name loses its end and
not its beginning; a module that adds its own ellipsis rule needs nothing more (`Bidi` reads the places from the style sheet).
`hubLast` (core): the Progress tab comes back to the face that was left open (Overview, Lifts, Body or Log).
The harness serves the app from `http://127.0.0.1:<port>/` (`urlFor(file)`), not `file://`: with `file://` and a Playwright init
script about 1 reload in 12 comes up with empty localStorage in this Chromium (measured without the app), which made every
"after a reload" check flaky. `open({proto:'file'})` or `GL_FILE_URL=1` brings `file://` back for the "Opened as a file" case.
Theme (`parts/30-core.js`): the look follows the real sun. `Theme.phase` ('night'|'twilight'|'golden'|'day'; day and golden are
light, twilight and night are dark), `Theme.on(fn(phase))`, `Theme.apply({fade, force})`, `Theme.sky(now?)` →
`{alt, night, warm, stars, sunX, sunY, moonX, moonY, moonLit, moonWaxing, …}`, `Theme.nextSun()` → `{name:'sunrise'|'sunset', at:Date}`,
`Theme.place()` → `{lat, lng, source, label}` (from the time zone; no location permission). `<html>` carries `data-phase`,
`data-theme` (light|dark) and `data-accent` (the season). `PHASE_BAR[phase]` = the browser-bar colour used when `--bg` cannot be
read. `Sun` (`33-sun.js`) holds the astronomy.

Forest (`34-forest.js`, the scene engine): `const c = Forest.mount(hostEl, opts)`; `c.update(partial)`, `c.grow(weekKey, from, to)`
(Promise, ~1.2 s), `c.palette`, `c.toPNG(w, h)` (Promise<Blob>), `c.destroy()`. Get `opts` from `Grove.opts({onTap})`.

Grove (`36-grove.js`, training read as a forest; pure reads): `Grove.level()` → `{n:0..9, name, at, points, workouts, progress:0..1,
next:{n, name, at}|null, toNext}`, `Grove.weeks(max)`, `Grove.week(weekStartKey)` → `{key, end, count, light, target, prs, stage:0..4,
stageName, current, sessions[]}`, `Grove.animals()` → 10 × `{id, badge, name, title, desc, unlocked:ts|null}`, `Grove.wildlife()`,
`Grove.growth(sessionId)` → what that workout changed: `{weekKey, fromStage, toStage, grew, full, levelBefore, levelAfter, levelUp}`
(levels shaped like `Grove.level()`),
`Grove.opts(extra)`, `Grove.icon(animalId, size)` → inline `<svg>` of that animal in `currentColor` (use it wherever an animal
is shown outside the scene), `Grove.LEVELS`, `Grove.ANIMALS`, `Grove.STAGE_NAMES`. Rules: nothing ever shrinks or dies; a week without
training simply has no tree. Animals are the badges: `S.achievements[badgeId] = ts` (ids: first_workout, workouts_10,
perfect_week, streak_4, prs_25, home_5, workouts_50, workouts_100, streak_12, workouts_250).

Kit (`30-core.js`, what can be done and loaded where): `Kit.home()`, `Kit.label()` ("Pull-up bar · dumbbells 8, 12, 16 kg"),
`Kit.canDo(exId, place)`, `Kit.weights(exId, place)` → kg list | null (null = any weight), `Kit.step(exId, w, ±1, place)`,
`Kit.fit(exId, w, place)`, `Kit.suggest(exId, lo, hi, place, before, exclude)` (Calc.suggest that only uses weights that exist
there; `null` at home when the kit cannot do the lift). `Kit.step` without a weight list steps in the display unit and lands on
round numbers (2.5 kg / 5 lb); bodyweight lifts may go below zero (assisted). `place` is `'home'` or anything else (= gym).

BodyMap (`35-bodymap.js`): `BodyMap.svg(values{muscleId: 0..1}, {view:'both'|'front'|'back', h, act, sel, label, cls})` → html,
`BodyMap.legend(lo, hi)`, `BodyMap.level(v)`, `BodyMap.muscles` (13 ids), `BodyMap.has(id)`.

## DESIGN SYSTEM
See `docs/DESIGN.md` for the language (tokens, type, shape, motion, copy). Classes (read `parts/10-core.css`):
Screens: tab roots start with `UI.largeTitle(...)`; sub-pages with `UI.hdr({title, back:true, actions})`. Content is already
inside `#view` (max-width 640, 16px gutters). Sections: `<div class="section">` + `UI.sectionHd(...)`.
Surfaces: `.card` (`.card.tap`, `.card-title`), `.hero-card`, `.list` + `UI.row()`, `.list-hd`, `.stat-grid`/`.stat-grid.three` +
`UI.stat`, `.mini-stats`, `.chips`, `.seg`, `.tag(.accent|.success|.warn|.danger|.info)`.
Buttons (pills): `.btn` + `.primary|.tinted|.ghost|.outline|.danger|.success` + `.block|.lg|.sm|.xs`; `.btn-row`;
`.icon-btn(.sm|.filled|.accent)`; `.link-btn`.
Inputs: `.field` > `label` + `.input` (+ `.hint`), `.input-suffix`, `.search`, `.stepper`, `.switch` via UI.switch.
Text helpers: `.muted .faint .accent .success .danger .warn .small .xsmall .large .bold .semibold .heavy .num .mono .ellipsis .center`.
Layout helpers: `.row-flex .between .stack .stack-sm .wrap .grow .mt-1..6 .mb-1..4 .divider`. Animations: `.rise` (+ `style="--i:N"`).

## MODULE OWNERSHIP
| Module | Files | Routes | Interfaces |
|---|---|---|---|
| core (lead) | 00–36, 99 | — | everything in CORE API |
| HOME (hm) (lead) | 40-home.js/.css | home | — |
| WORKOUT (wk) | 41-workout.js/.css | workout (full) | Workout |
| TRAIN (tr) | 42-train.js/.css | train, routine, routine-edit (full), plan, programs, program, library | ExUI |
| BUILDER (bd) | 47-builder.js/.css | — (a sheet / full sheet) | Builder |
| HISTORY (hi) | 43-history.js/.css | history (params {date?}), session; the monthly recap sheet | HistoryUI |
| PROGRESS (pg) | 44-progress.js/.css | progress (params {seg}), exercise, records, body, muscles | BodyUI |
| INSIGHTS (ins) (lead) | 48-insights.js | — | Insights |
| ME (pf) | 45-profile.js/.css | profile, settings, data, tools, achievements, goals, onboarding (full), about | Tools, Ach |
| SUMMARY (su) | 46-summary.js/.css | summary (full) | ShareCard |

## TESTING (mandatory before you finish)
- Build core + your module(s) to your own file:
  `cd /home/user/Gym-app/dev && python3 build.py --channel preview --only 4N-yourmodule --out dist/yourmodule.html`
  (`--only` takes a comma-separated list; the build runs `node --check` on every JS part). The FULL app is
  `python3 build.py --channel preview --out dist/<yourname>-full.html` — use your own output name, never `dist/next.html`
  or `dist/index.html` (other agents build at the same time).
- Write your test script(s) as `tools/test-<module>.mjs` using `tools/harness.mjs`:
  `const t = await open({seed:'demo', file:'dist/yourmodule.html', tz:'Asia/Jerusalem', now:'2026-12-23T12:00:00+02:00'});`
  `await t.eval(() => Router.go('…')); await t.page.click('[data-act="…"]'); await t.shot('<module>/<name>'); console.log(t.errors);`
  Seeds: `demo` (≈3 months of history, body log, goals; profile "Alex"), `legacy` (the v1 app's raw storage → migration),
  `fresh` (brand-new user). Always pass `tz` and `now` so results do not depend on the clock.
- Lock a phase for screenshots: `await t.eval(() => { S.settings.theme = 'night'; Theme.apply({force:true}); })`
  (`'day' | 'golden' | 'twilight' | 'night'`). Screenshot every screen/state you own in `day` AND `night` at 390×844, your main
  screens also in `golden` and `twilight`, and one at 360×740. LOOK at the PNGs with the Read tool (make a contact sheet with
  `python3 tools/sheet.py shots/<dir> --cols 4`) and fix anything ugly, cramped, overflowing, low-contrast or misaligned.
- `t.errors` must be empty for every scenario. Interfaces owned by other modules are stubs in an `--only` build.
- Other agents are rebuilding other modules in this same folder right now. If a build fails on a file you do not own
  (someone is in the middle of an edit), wait a minute and try again, or use an `--only` build; never touch that file.
- Never run git commands that change anything (no commit, add, checkout, restore, stash, reset, clean). Reading is fine:
  `git show HEAD:dev/parts/<file>` gives you your module as it was before you started, `git diff` what you changed.
- Save your work to disk continuously (small, complete edits; the build must pass after each step). If you are interrupted,
  whatever is on disk must still build.

## WHAT TO RETURN
A short report: files written, what changed for the user, routes/actions/interfaces, test scripts and screenshot folders,
known limitations, and any CORE issues/requests (exact function + problem). Do not fix core yourself.
