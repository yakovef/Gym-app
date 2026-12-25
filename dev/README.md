# Gym Log: development folder

The app is ONE file. Nothing in this folder is needed to use it.

## Where things stand

| File | What it is | Built from |
|---|---|---|
| `../index.html` | the app in use (v2) | the `parts/` of commit `dc3d701` |
| `../next.html` | the preview of v3, the forest redesign | `parts/` as they are now, `--channel preview` |

While the preview is running, `parts/` holds the NEW version. Do not rebuild `../index.html`
from it until the switch is decided: `git show dc3d701:dev/parts/<file>` is the source of the
app in use, and `split.py --check` no longer matches `../index.html`.

The preview keeps its data under its own storage keys (`gymlog.next*`) and starts from a copy
of the live app's log, which it only reads. `tools/test-preview.mjs` proves both.

## Build

    python3 build.py --channel preview --out ../next.html   # publish the preview
    python3 build.py --channel preview --out dist/next.html # the same, for tests (not committed)
    python3 build.py --only 41-workout --out dist/w.html    # core + one module
    python3 build.py --out ../index.html                    # the switch: v3 becomes the app

`build.py` joins `parts/` in name order (head, one `<style>` with every `.css`, the shell,
then every `.js` as its own `<script>`) and runs `node --check` on every JS part. Files whose
names start with 0, 1, 2, 3 or 99 are shared core and are always included.

## Layout

    parts/
      00-head.html  01-icons.html           <head>, app icon
      05-font.css                           typeface National Park, subset and embedded
      09-tokens.css                         colours for the four phases of the day (generated)
      10-core.css                           design system
      20-shell.html                         app shell markup
      30-core.js                            store, router, UI kit, charts, maths, theme, home kit
      31-data.js                            exercise library and programs
      32-pwa.js                             web-app manifest
      33-sun.js                             sun and moon positions
      34-forest.js/.css                     the forest scene engine
      35-bodymap*.js/.css                   muscle figure (generated data + renderer)
      36-grove.js                           training read as a forest: level, week trees, animals
      40-home 41-workout 42-train 43-history 44-progress 45-profile 46-summary 47-builder
                                            feature modules, one .js and one .css each
      48-insights.js                        plateaus, balance, monthly recap numbers
      99-boot.js                            boot
    assets/                                 sources of generated parts, with their licences
    docs/CONTRACT.md  docs/DESIGN.md        rules and API for modules; the design and screen map
    tools/                                  generators, Playwright harness, tests

Every feature module is one IIFE that registers routes with `Router.register(...)` and actions
with `Act.on(...)`. A syntax error in one module cannot stop the others.

## Generators

    node tools/make-tokens.mjs     # colour tables (OKLCH, contrast-checked) -> parts/09-tokens.css
    python3 tools/make-font.py     # subset the typeface -> parts/05-font.css
    node tools/make-bodymap.mjs    # assets/bodymap-source.json -> parts/35-bodymap-data.js
    node tools/make-icons.mjs      # app icon -> parts/01-icons.html and parts/32-pwa.js

## Test

Playwright with Chromium must be importable as `playwright` (in a Claude Code cloud session:
`mkdir -p node_modules && ln -s /opt/node-tools/node_modules/playwright node_modules/playwright`).

    node tools/make-seeds.mjs && node tools/make-demo.mjs   # test data
    node tools/test-preview.mjs    # the preview never writes the live app's keys; theme switching
    node tools/test-sun.mjs        # sun times and phases against known values
    node tools/smoke-core.mjs      # migration of v1 data, no console errors
    node tools/test-switch.mjs     # the later switch: workouts logged only in the preview are brought over
    node tools/test-all.mjs --file dist/next.html   # every route x data sets x widths
    node tools/test-v2-backup.mjs --file dist/next.html   # a backup made by today's app restores on the preview's first screen
    node tools/test-safety-copies.mjs [--live]      # chains of imports, resets and restores never drop a workout; full phone; workout in progress
    node tools/test-copies-rules.mjs [--live]       # the rules of the safety copies (newest five kept, no twins, refusals change nothing, old keys, unreadable text)
    node tools/test-handover-rules.mjs              # the switch asks only about what was changed in the preview (the common-content record)
    node tools/test-drop-preview.mjs                # "Delete the preview's data" deletes only the preview's keys and says what is still only there
    node tools/test-import-full.mjs [--live]        # an import on a phone with no room: a refused Replace changes nothing, a Merge says "not saved yet"
    node tools/test-recover-full.mjs [--live]       # the sheet for a stored log that cannot be read, on a phone with no room
    for f in tools/qa-data-[0-9F]*.mjs; do node $f; done   # the data-safety audit's 16 attack scripts (09 takes --strict)
    node tools/test-lead-seams.mjs                  # the places where two screens meet (22 checks)
    node tools/test-routes.mjs                      # every screen name that is navigated to exists and opens

Everything at once (about 45 minutes; never rebuild `dist/` while it runs):

    python3 build.py --channel preview --out dist/next.html && python3 build.py --out dist/index.html
    bash tools/run-all.sh          # result: testlogs/all-checks.txt, last line "ALL CHECKS DONE"

It runs, in this order: `run-suites.sh` (the 33 screen suites), `run-data.sh` (the first data audit's 16
scripts), `run-datafix.sh` (the storage re-audit's six scripts, eight runs), the safety copies and their rules on
both builds, the hand-over rules, imports and the recovery sheet on a full phone, the backup path, the seams, and
`run-guards.sh` (navigation, parity and phone guards). Each of them can be run alone. `bash tools/run-st2.sh` (not
part of run-all, about 25 minutes) runs the reproductions of the second storage review, of the third check
(`qa-st3-*`) and of the fourth (`qa-st4-*`) one after the other; result in `testlogs/st2.txt`. One of them keeps a
FAIL line by design: `copies-05-twotabs` (two tabs making a safety copy within about 10 ms of each other, an
accepted limit). `QA_PREVIEW=dist/wip.html QA_LIVE=dist/wip-live.html` in front of any of them (or of a single script)
points everything that names the two standard builds at other builds, so a work in progress can be tested
without touching `dist/next.html` and `dist/index.html`.

The independent audits left their scripts here: `qa-data-*` (data safety), `qa-datafix-*` (the re-audit of
the storage fixes), `qa-st2-*` (the second storage review: safety copies under stress and on a full phone, copies
of earlier builds, rubbish in storage, the hand-over, the first write), `qa-st3-*` (the third check, on the code the
second review's fixes added: roll-back at every room value, the hand-over record across undo and two tabs, writing
copies, a first-version backup), `qa-st4-*` (the fourth: long hand-over sequences with undos, two workouts in
progress with no room, "Copy my log again" at every room value, the recovery sheet on a full phone), `qa-st5-*` (the
last: decisions kept across bring-overs, the held workout with two tabs, the recovery sheet with real taps, and
`qa-st5-04-fuzz-handover.mjs`, random hand-over sequences judged by an independent oracle; `--old` runs a script
against the builds named in its first lines), `qa-parity-*` (nothing lost against
today's app), `qa-phone-*` (phone sizes, Hebrew names, touch targets, contrast). Their notes are in each script's first lines. Known, accepted leftovers the
guards still print: `qa-phone-12-touch` 2 lines (the Reps number field, whose tap target is its full-width
label), `qa-phone-08-contrast` 4 lines (the "A" chip and emoji), `qa-phone-10-short` "only N px left for the
name" on 553 px and 568 px tall screens (the rows no longer overlap), `qa-phone-07-motion` the text-size half
(there is no text-size setting yet, see `docs/DESIGN.md` section 8).

Each rebuilt screen has its own suite (`test-workout*`, `test-builder-*`, `test-me*`, `test-train*`, `test-summary*`,
`test-history*`, `test-progress*`). Set `GL_SMALL_LOG=<file>` to list every visible input under 16 px (iPhone would zoom).
    node tools/shoot-forest.mjs    # the scene at six times of day x four amounts of training
    python3 tools/sheet.py shots/<dir> --cols 4     # contact sheet of screenshots

### WebKit (the engine of iOS Safari)

Playwright here has only Chromium. `tools/test-webkit.py` drives the app in WebKitGTK instead, the Linux
build of the engine Safari uses: boot, the four phases of the day, the scene exported as a picture, every
route, a workout from start to finish, a reload. Every step must report an empty `errs` list.

    apt-get install -y webkit2gtk-driver xvfb && pip install selenium        # once
    WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1 \
      xvfb-run -a -s "-screen 0 1280x1400x24" python3 tools/test-webkit.py dist/next.html shots/webkit demo

It is not an iPhone: no touch, no safe areas, no Home Screen mode, no iOS audio rules, and the window is
447 px wide. A recent WebKit also says nothing about old iOS versions (the styles need iOS 16.2 or later).
`dist/`, `shots/`, `testlogs/`, `tools/seeds/` and `node_modules` are generated and ignored by git.

## Third-party material

- Typeface: National Park, SIL Open Font License 1.1.
- Muscle figure shapes: react-native-body-highlighter 3.2.0, MIT (`assets/bodymap-LICENSE.txt`).
