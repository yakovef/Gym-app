# Core changes made after QA (already in parts/30-core.js + 10-core.css — build on them, don't re-implement)
- Resume bar: fixed (centred, updates text in place, no flicker). Sticky headers now work (body overflow-x:clip). Remove module workarounds that only existed for those bugs if they now cause double effects.
- Router.tab(): non-home tab roots now live at [home, root] in history, so Back from History/Train/Progress/Profile returns to Home. `Router.routes()` therefore starts with 'home' on those tabs.
- Double-tap guard: clicks on [data-act] within 280 ms after a screen render (Router.go/replace/tab/back — not refresh) or after a sheet/dialog opens are ignored. In Playwright tests WAIT ≥ 350 ms after navigation / opening a sheet before clicking.
- UI.celebrate() is now a history-aware overlay (Back closes it).
- Store.flush() → true/false (false = NOT saved: storage full/blocked/unreadable). Store.flushActive() → bool; when S.active is null it only removes the draft key after the main data is saved. Store.snapshot(reason) → bool (false = no safety copy written). Store.applyImport(parsed, 'replace') THROWS (Error with friendly message) if no safety copy could be made. Flags: Store.storageOk, Store.quotaHit, Store.loadFailed. Core shows a system banner + recovery sheet itself.
- New helpers: Calc.prCount(sinceKey?) — THE PR number to display anywhere (distinct exercise-with-a-PR per session). Calc.sstats(s).prs and Calc.totals().prs now use the same rule. Calc.bodyChange(days) → {from, to, delta, fromDate, toDate}|null — use for every "N-day bodyweight change". F.rest(sec) → '1:30' / '0:45' / 'Off' — use for ALL rest-time labels. F.vol(kg) → '10,215 kg' below 100k, '318 t' / '701k lb' above — never hand-roll volume. U.num/U.fmt display rounding: lb → 1 decimal; kg → quarter values keep 2 decimals (62.25) else 1.
- Plan.upNext() can return reason 'start' (brand-new plan: day 1 of the program regardless of weekday) — label it e.g. 'Day 1 · Start your plan'.
- Ex.firstTimeHint(id, lo, hi) now takes the rep range. Ex.inc defaults: +2.5 kg (1 kg at ≤10 kg for dumbbell/cable/machine/other), kettlebell 4 kg, lb +5 (2.5 under 9 lb). Calc.suggest no longer snaps to the increment grid; caps reps at hi.
- Ex.search: word-start matching, typo aliases (dumbell, rdl, ohp…), tiered ranking (name > aka phrase > other), substring fallback only when nothing better.
- Tokens: NEW --gold-ink (use for gold TEXT; keep --gold for fills/badges). Light theme --text-3, --success, --warn and ember --accent-ink were darkened for WCAG contrast. Use var(--gold-ink) for PR values/labels shown as text.
- Touch targets: .seg button ≥38px, .chip 38px, .btn.sm 40px, .icon-btn.sm 36px with a 44px hit area, .link-btn is inline-flex min-height 44px with -6px side margins. Check your layouts still look right.
- .large-title has min-height 76px; core .lt-sub is now an UPPERCASE eyebrow (12.5px, text-3, letter-spaced). Remove module overrides of .lt-sub and give every tab root an eyebrow sub.
- Tab bar centre button: dumbbell icon + 'Train' label + active ring.
- Disabled .btn.primary now renders neutral.

# Cross-cutting rules for this fix round
- Never round a converted value before storing it: store U.toKg(input) as-is (no round2) — rounding caused 134.99 lb / 2.49 lb / 180.01 lb.
- One primary (accent-gradient) button per screen region; repeated actions (e.g. a Start on every routine card) use .tinted/.outline/.btn.sm.
- Labels: 'Est. 1RM' everywhere (not e1RM / EST. 1RM / est. 1RM) with the same precision as U.fmt. Rest times via F.rest. Volume via F.vol. Dates: D.rel for recent, D.short/D.full consistently within one list.
- Never show raw jargon without explanation; never show 0-state numbers as failures for brand-new users (weeks before profile.createdAt / first session must not count as missed or 0-weeks).
- Exercise swap "just this workout": the WORKOUT module marks such exercises with `oneOff:true` on the active exercise AND on the saved session exercise entry; the SUMMARY module must ignore oneOff exercises when proposing routine updates.
- New programs coming from DATA: 'bw3' (bodyweight only, no equipment) and 'fw3' (free-weight full body for basic gyms: barbell/dumbbell/bench/pull-up bar, no machines/cables). Use them if present (`PROGRAMS.find(p => p.id === ...)`), fall back gracefully if not.
