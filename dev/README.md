# Gym Log: development folder

The app is ONE file: `../index.html`. It is generated from the fragments in `parts/`
by `build.py`. Never edit `../index.html` by hand: edit the parts and rebuild.

Nothing in this folder is needed to use the app.

## Build

    python3 build.py                        # -> dist/index.html (not committed)
    python3 build.py --out ../index.html    # publish the app
    python3 build.py --only 41-workout --out dist/workout.html   # core + one module

`build.py` also runs `node --check` on every JS part.

`split.py` is the exact inverse (one built HTML file -> `parts/`), so the sources can
always be regenerated from the shipped file:

    python3 split.py --check                # prove index.html <-> parts round-trips

## Layout

    parts/
      00-head.html  01-icons.html           <head>, icons
      10-core.css                           design system
      20-shell.html                         app shell markup
      30-core.js                            store, router, UI kit, charts, maths
      31-data.js                            exercise library and programs
      32-pwa.js                             web-app manifest
      40-home 41-workout 42-train 43-history 44-progress 45-profile 46-summary
                                            feature modules, one .js and one .css each
      99-boot.js                            boot
    docs/                                   module contract and specs
    tools/                                  Playwright test harness and scripts
    scratchtest/                            fixture module for tools/test-router.mjs

Each JS part becomes its own `<script>`, so a syntax error in one module cannot stop
the others. Every feature module is an IIFE that registers routes with
`Router.register(...)` and actions with `Act.on(...)`; see `docs/CONTRACT.md`.

## Test

Playwright with Chromium must be importable as `playwright` (in a Claude Code cloud
session: `mkdir -p node_modules && ln -s /opt/node-tools/node_modules/playwright node_modules/playwright`).

    node tools/make-seeds.mjs && node tools/make-demo.mjs   # test data, dates relative to today
    node tools/smoke-core.mjs                               # migration of v1 data, no console errors
    node tools/test-all.mjs                                 # every route x seeds x themes x widths

`dist/`, `shots/`, `tools/seeds/` and `node_modules` are generated and ignored by git.
