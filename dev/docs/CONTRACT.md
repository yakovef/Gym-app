# Gym Log v2 — Build Contract (READ FULLY BEFORE WRITING CODE)

We are rebuilding a phone-first gym tracker as ONE self-contained HTML file (the owner opens it on
an iPhone/Android; it's also meant to be good enough for paying customers). Bar: looks and feels like a
top App Store fitness app (Strong / Hevy level polish), zero console errors, never loses data.

Build dir (BUILD): `/tmp/claude-0/-home-user-Gym-app/714e44ba-5d8a-563f-8e13-ecfd0f9681e4/scratchpad/build`
- `SPEC.md` — product spec (draft). Decisions below OVERRIDE it where they differ.
- `ORIGINAL.html` — the app being upgraded (all its behaviours must survive somewhere).
- `parts/` — source fragments. `python3 build.py` concatenates them into `dist/index.html`.
  - `00-head.html`, `10-core.css`, `20-shell.html`, `30-core.js`, `99-boot.js` — SHARED CORE (read-only for you)
  - `31-data.js` — exercise library + programs (owned by the DATA agent)
  - `4N-<module>.js` + `4N-<module>.css` — one feature module each (owned by one agent each)
- `tools/harness.mjs` — Playwright helper; `tools/seeds/{demo,legacy,fresh}.json` — test data.

## Decisions that override SPEC.md
- CUT: nutrition tracking, BMI/TDEE, interval/Tabata/stopwatch tools, muscle "recovery" body-map SVG.
- Tools kept: plate calculator (drawn plates), 1RM calculator + % table, warm-up calculator.
- Achievements: ~14 meaningful ones, revealed on the finish summary / profile — never modal chains mid-workout.
- Programs: 6 vetted presets (see DATA). Plan modes: `week` (fixed weekdays) and `rotation` (in order).
- "Up next" = `Plan.upNext()` (first routine not yet done this week, or next in rotation).
- Rest-day "bonus" routines are normal routines with `light:true`; their sessions have `bonus:true` and do not
  count toward the weekly target unless `S.settings.bonusCounts`.
- Finish flow: the session is SAVED FIRST, then ONE summary screen where rating / "what improved" chips /
  notes / share are optional edits that patch the saved session.
- Data safety: backup nudges, export via share sheet (Files.save), import with preview + Merge/Replace,
  auto snapshot before import/reset, `navigator.storage.persist()` after the first finished workout.

## HARD RULES (violations break the app for everyone)
1. Your JS file must be wrapped in an IIFE: `(() => { 'use strict'; ... })();` — no top-level declarations
   (the DATA file is the only exception: it declares `const MUSCLES, EQUIP, EXERCISES, PROGRAMS`).
2. Export only via: `Router.register(...)`, `Act.on({...})`, `Object.assign(<Interface>, {...})` for the
   interfaces you own, `App._afterBoot.push(fn)`, `Store.on(fn)`.
3. Prefix every action name, CSS class, element id and route-private thing with your module prefix
   (home `hm`, workout `wk`, summary `su`, train `tr`, history `hi`, progress `pg`, profile `pf`).
   Action names: `'wk:addSet'`. CSS: `.wk-set-row`. Never restyle core classes globally
   (scope overrides under your own class, e.g. `.wk-card .btn{}`).
4. Do NOT edit shared files (`00-head.html`, `10-core.css`, `20-shell.html`, `30-core.js`, `99-boot.js`) or any
   other agent's files. If core has a bug or missing piece, work around it inside your module and REPORT it.
5. Never use `alert()/confirm()/prompt()` — use `UI.confirm/UI.prompt/UI.choose/UI.sheet/UI.toast`.
6. No external requests (no CDN, fonts, images). Inline SVG only (use `ic(name)` icons; add your own
   inline SVG in your module if needed). The only allowed outbound link: a YouTube *search* URL on the
   exercise how-to (opens in a new tab, user-initiated).
7. Escape every user/data string inserted into HTML with `esc()`. Use `attrs({...})` for data-* attributes.
8. Dates: always local `'YYYY-MM-DD'` keys via `D.*` — never `toISOString().slice(0,10)`.
9. Weights are stored in **kg** always. Display with `U.fmt(kg)` / `U.num(kg)`; put values into `<input>`
   with `U.input(kg)` (no grouping separators!) and read them back with `U.toKg(el.value)`. Distances in km
   (`U.distDisp/U.distToKm`), lengths in cm (`U.lenDisp/U.lenToCm`). Parse numbers with `parseNum()`
   (accepts "62,5"). Number inputs: `type="text" inputmode="decimal"` (weights) or `inputmode="numeric"`
   (reps), font-size ≥ 16px (prevents iOS zoom).
10. Never re-render a whole screen while the user is typing in it (focus/keyboard would be lost). Update
    state on `data-input`, patch only the affected DOM. Re-render on blur/explicit actions.
11. After mutating `S` (persistent data) call `Store.commit()` (bumps cache revision + debounced save).
    For the active workout (`S.active`) call `Store.saveActiveSoon()` instead (separate storage key).
12. Every destructive action: `UI.confirm({danger:true})` OR an undo toast
    (`UI.toast('Deleted', {action:{label:'Undo', fn}})`).
13. Touch targets ≥ 44px. Layout must work at 360px and 390px widths with no horizontal scroll.
    Respect safe areas (core handles header/tabbar). Both dark and light themes must look right.
14. No `console.log` left in shipped code. Zero console errors/warnings during your tests.
15. Copy tone: short, friendly, confident, plain English ("Start workout", "Nice — new best!").
    Use sentence case for buttons and titles. Never show "NaN", "undefined", "Infinity", "-0" or empty charts
    with axes — show a friendly empty state instead.

## CORE API (all globals; see parts/30-core.js for exact code)
Utilities: `$(sel,root)`, `$$(sel,root)`, `esc(s)`, `attrs(obj)`, `uid(prefix)`, `clamp`, `isNum`, `roundTo(n,step)`,
`round2`, `sum(arr,fn)`, `debounce(fn,ms)` (has `.flush/.cancel`), `deepClone`, `plural(n,'set')`, `slug`,
`parseNum(v)`, `parseDuration('1:30')→90`, `haptic(ms)`, `logError(err, where)`, `ic(name,size,cls)` → `<svg>`.
Icon names: home history dumbbell chart user plus minus check x chev-r chev-l chev-d chev-u back more more-v trash
edit copy play pause stop skip timer flame trophy star star-o calendar calendar-check settings download upload share
search filter scale ruler target medal bolt heart pulse note swap grip info warn sun moon plate calc list layers clock
refresh link body lock bell sparkle book repeat arrow-up arrow-down arrow-r trend-up trend-down trend-flat sound mute
phone database palette shield kettlebell grid external clipboard eye pin rocket smile folder logo crown zzz weight.

Constants: `APP_NAME`, `APP_VERSION`, `LB` (kg per lb), `IS_IOS`, `IS_ANDROID`, `TPL_COLORS` {ember,blue,teal,violet,rose,lime,gold,slate,cyan,pink → hex}, `ACCENTS`.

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
            where:'gym'|'basic'|'home'|'bodyweight', weeklyTarget, onboarded, createdAt, heightCm, sex, birthYear}
S.settings {units, theme:'system'|'dark'|'light', accent, restSec, autoRest, sound, vibrate, keepAwake, barKg,
            platesKg[], platesLb[], weekStart(0=Sun|1=Mon), showRPE, bonusCounts, progression:'top'|'all'}
S.customEx {id: exerciseDef}        S.exPrefs {exId: {note, rest(sec), inc(kg)}}
S.templates [{id, name, color, note, ex:[{exId, sets, lo, hi, rest, note, link, w}], light, prog, created, lastUsed}]
S.plan     {mode:'week'|'rotation', week:{'0'..'6': tplId}, order:[tplId], name}
S.sessions [{id, tplId, name, date, start(ms), end(ms|null), dur(sec|null), bonus?, legacyDay?,
            ex:[{exId, note?, link?, sets:[{w(kg), r, t(sec), d(km), k:'n'|'w'|'d'|'f', rpe?}]}],
            notes, rating(0-5), improved:[strings], bw?(kg)}]   — only completed sets are stored
S.body     [{date, w(kg), bf(%), m:{waist,chest,arms,thighs,hips,neck,shoulders,calves (cm)}}]
S.goals    [{id, type:'lift'|'bw'|'freq', exId, target(kg|count), reps, created, doneAt}]
S.pinned   [exId]   S.achievements {id: ts}
S.active   (in-progress workout, persisted separately) {id, tplId, name, start(ms), date, editingId, notes, touched(ms),
            restEnd(ms|null), restTotal(sec), restKey, ex:[{key, exId, note, rest, lo, hi, link,
            sets:[{id, w, r, t, d, k, rpe, done, at(ms when checked), edited?}]}]}
S.meta     {created, lastBackup, migrated, dismissed:{}, tips:{}, errors[], lastOpen, installDismissed}
```
Set kinds `k`: 'n' normal, 'w' warm-up (excluded from PRs/volume stats/progression), 'd' drop set, 'f' failure.
Exercise types `t`: 'wr' weight×reps, 'bw' bodyweight reps (w = added kg, negative = assisted), 't' timed hold (t sec),
'cd' cardio (d km + t sec).

Store: `Store.commit()`, `Store.saveActiveSoon()`, `Store.flush()`, `Store.flushActive()`, `Store.on(fn)`,
`Store.snapshot(reason)`, `Store.getSnapshot()`, `Store.restoreSnapshot()`, `Store.replace(state)`, `Store.usageBytes()`,
`Store.persist()`, `Store.exportObject()`, `Store.parseImport(text)` → `{kind, summary:{sessions,from,to,templates}}` (throws
Error with friendly message), `Store.applyImport(parsed, 'merge'|'replace')` → `{added}`, `Store.storageOk`, `defaultState()`.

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
`counts(session)` (counts toward target?), `weekCounts()`, `streak()` → `{current, best, thisWeek, target}` (weeks hitting target),
`weekSeries(n)` → `[{start,end,count,vol,sets,dur,label}]`, `muscleSets(fromKey,toKey)` → `{muscle: sets}`, `totals()`, `onDate(key)`.

Routines `Tpl`: `get(id)`, `all()`, `color(t)` → hex, `create(name, ex, extra)`, `remove(id)`, `duplicate(id)`, `setCount(t)`,
`estMin(t)`, `muscles(t, n)` → names, `summary(t)` ("6 exercises · ~55 min"), `lastDone(id)` → session|null,
`addProgram(progId, makePlan)` → ids.  Plan: `Plan.mode()`, `Plan.tplForDow(dow)`, `Plan.week()` → 7 ×
`{key, dow, tpl, sessions, isToday, isPast}`, `Plan.doneThisWeek()` → Set(tplIds), `Plan.upNext()` →
`{tpl, reason:'today'|'next'|'missed'|'rotation'|'weekDone'|'none', light, doneToday, day}`.

Router: `Router.register(name, {tab:'home'|'history'|'train'|'progress'|'profile'|null, full:bool, render(params)→html,
mount(rootEl, params)?, unmount()?})`, `Router.go(name, params)`, `Router.replace(name, params)`, `Router.back()`,
`Router.tab(t)`, `Router.refresh()` (re-render current, keeps scroll), `Router.cur()` → `{name, params}`.
`full:true` hides the tab bar (use for the active workout, editors, onboarding, summary). `hideResume:true` hides the
core "workout in progress" bar on that route (home uses it because it shows its own Continue card).
Data freshness: a tab root that shows data changed by sheets/other flows may subscribe
`Store.on(() => { if(Router.cur().name === 'home' && !Router.overlays().length) Router.refresh(); })` — never refresh while
the user is typing in that screen.
Generic actions: `nav:back`, `nav:tab` (data-tab), `nav:go` (data-to, data-id, data-p='{"json":1}'), `ui:close`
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
`Wake.on()/off()`, `Theme.apply()`, `Kbd.open`, `Files.save(name, mime, content)`, `Files.download`, `Files.copy(text)`,
`Files.shareText(text)`, `Files.pickText(accept)` → text|null, `Backup.run()`, `Backup.copy()`, `Backup.daysSince()`, `Backup.due()`,
`Install.standalone()`, `Install.isFile()`, `Install.canPrompt()`, `Install.guide()`.

Cross-module interfaces (stubs in core; owner fills them with `Object.assign`):
- `Workout` (owner: workout) — `isActive()`, `start(opts)` opts `{tplId}` | `{empty:true}` | `{fromSession:id}` | `{date:'YYYY-MM-DD'}`
  (log a past workout; may combine with tplId), `resume()`, `discard()`, `edit(sessionId)`, `elapsed()`.
- `ExUI` (owner: train) — `pick({title, multi, exclude, m})` → Promise<[exIds]>, `open(exId)` (default: go to 'exercise'),
  `editCustom(id|null, preset)` → Promise<id|null>.
- `Tools` (owner: profile) — `plates(kg)` opens plate-calculator sheet, `warmup(exId, kg)` → `[{w, r, k:'w'}]`, `oneRM()`.
- `Ach` (owner: profile) — `defs`, `check()` → newly unlocked `[{id, title, desc, icon}]` (records them in S.achievements),
  `list()` → `[{...def, unlocked:ts|null, progress:0..1}]`.
- `BodyUI` (owner: progress) — `logWeight()` opens the log sheet.
- `HistoryUI` (owner: history) — `day(dateKey)` opens a sheet with that day's sessions.
- `ShareCard` (owner: summary) — `session(sessionId)` → shares a rendered summary image (canvas → PNG) or text fallback.
- `App._afterBoot.push(fn)` — run once after first render.
- Workout → Summary handoff: when a workout is finished the WORKOUT module saves the session (`S.sessions`), sets
  `S.active = null`, runs `const newAch = editing ? [] : Ach.check()` and calls
  `Router.replace('summary', {id: sessionId, ach: newAch.map(a => a.id), edited: !!editing})`. The SUMMARY module renders
  everything from the saved session (`Calc.getSession(id)`), PRs from `Calc.prMap().bySession[id]`, achievements from
  `Ach.defs` by id. Summary edits patch the saved session + `Store.commit()`.

## DESIGN SYSTEM (use these classes; read parts/10-core.css)
Screens: tab roots start with `UI.largeTitle(...)`; sub-pages with `UI.hdr({title, back:true, actions})`. Content is
already inside `#view` (max-width 640, 16px gutters). Sections: `<div class="section">` + `UI.sectionHd(...)`.
Surfaces: `.card` (`.card.tap` pressable, `.card-title`), `.hero-card` (accent-glow hero), `.list` + `UI.row()` rows,
`.list-hd` (group header), `.stat-grid`/`.stat-grid.three` + `UI.stat`, `.mini-stats`, `.chips`, `.seg`, `.tag(.accent|.success|.warn|.danger|.info)`.
Buttons: `.btn` + `.primary|.tinted|.ghost|.outline|.danger|.success` + `.block|.lg|.sm|.xs`; `.btn-row`; `.icon-btn(.sm|.filled|.accent)`; `.link-btn`.
Inputs: `.field` > `label` + `.input` (+ `.hint`), `.input-suffix` (`<span>kg</span>`), `.search`, `.stepper`, `.switch` via UI.switch.
Text helpers: `.muted .faint .accent .success .danger .warn .small .xsmall .large .bold .semibold .heavy .num .mono .ellipsis .center`.
Layout helpers: `.row-flex .between .stack .stack-sm .wrap .grow .mt-1..6 .mb-1..4 .divider`. Animations: `.rise` (+ `style="--i:N"` stagger).
Tokens: `--bg --surface --surface-2 --surface-3 --border --border-2 --text --text-2 --text-3 --accent --accent-2 --accent-ink
--accent-soft --accent-grad --success --warn --danger --info --gold --c1..--c6 --r-sm..--r-xl --shadow-1..3`.
Use `var(--accent-ink)` for accent-colored TEXT (contrast-safe), `var(--accent)` for fills. Numbers: add `.num`.
Visual language: calm dark graphite surfaces, one vivid accent, generous spacing, 18px card radius, bold numerals,
subtle motion. Prefer fewer, better elements over clutter. Every screen needs a polished empty state.

## MODULE OWNERSHIP
| Module | Files | Routes | Interfaces |
|---|---|---|---|
| DATA | 31-data.js | — | MUSCLES, EQUIP, EXERCISES, PROGRAMS |
| HOME (hm) | 40-home.js/.css | home | — |
| WORKOUT (wk) | 41-workout.js/.css | workout (full) | Workout |
| SUMMARY (su) | 46-summary.js/.css | summary (full) | ShareCard |
| TRAIN (tr) | 42-train.js/.css | train, routine, routine-edit (full), plan, programs, program, library | ExUI |
| HISTORY (hi) | 43-history.js/.css | history (params: {date?}), session | HistoryUI |
| PROGRESS (pg) | 44-progress.js/.css | progress (params {seg}), exercise, records, body, muscles | BodyUI |
| PROFILE (pf) | 45-profile.js/.css | profile, settings, data, tools, achievements, goals, onboarding (full), about | Tools, Ach |

## TESTING (mandatory before you finish)
- Build only core + your module to your own file:
  `cd BUILD && python3 build.py --only 4N-yourmodule --out dist/yourmodule.html`
  (the build also runs `node --check` on every JS part — fix any syntax error in yours).
- Write your test script(s) in `BUILD/tools/test-<module>.mjs` using `tools/harness.mjs`:
  `const t = await open({seed:'demo', file:'dist/yourmodule.html'}); ... await t.shot('<module>-<name>'); console.log(t.errors);`
  Seeds: `demo` (≈3 months of migrated history, body log, goals; profile "Alex"), `legacy` (raw ORIGINAL-app
  localStorage → exercises the migration), `fresh` (brand-new user, empty states).
  Drive your screens with `await t.eval(() => Router.go('...'))` and real clicks (`t.page.click('[data-act="..."]')`).
- Screenshot every screen/state you own at 390×844 (dark) AND light theme (`{theme:'light'}` + set `S.settings.theme='light'; Theme.apply()`),
  plus one at 360×740. LOOK at the PNGs with the Read tool and fix anything ugly, cramped, overflowing or misaligned.
- `t.errors` must be empty for every scenario.
- Interfaces owned by other modules are stubs in your isolated build; that's expected.

## WHAT TO RETURN
A short report: files written, routes/actions/interfaces implemented, test scripts + screenshots produced,
known limitations, and any CORE issues/requests (exact function + problem) — do not fix core yourself.
