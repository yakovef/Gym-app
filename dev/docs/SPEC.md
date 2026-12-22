# IRON — Gym Log v2 — Product & Technical Spec (DRAFT)

Hard constraint: the whole app ships as ONE self-contained `index.html` (inline CSS + JS, no external
requests required to work, works offline once loaded, opened on a phone browser / "Add to Home Screen").
Data lives in the browser (localStorage). No backend, no accounts.

Origin: upgrade of a personal single-file "Gym Log" (see ORIGINAL.html). The original has:
fixed 4-day split (Mon Chest+Tri, Tue Back+Bi, Thu Legs+Abs, Fri Shoulders+Arms) with per-exercise
variants, set logging (kg × reps + done check), live PR stamp (Epley e1RM), double-progression
"Try: X kg × Y" suggestion, "last time" + trend %, unfinished-workout draft, rest-day bonus bodyweight
routines (Sun/Wed), calendar heatmap + 8 stat tiles + streaks, PR list + per-exercise progression modal,
JSON backup/restore, dark/light theme, screen wake-lock, blob PWA manifest.
EVERYTHING it does must still be possible in v2, and existing user data must migrate losslessly.

## Audience
The owner (intermediate lifter, Israel, phone-first) AND future customers (beginners → advanced) — so
nothing may be hardcoded to the owner's split; the owner's split becomes a preloaded template/program.

## Navigation (bottom tab bar, 5 tabs)
1. Home — dashboard
2. History — log list + month calendar
3. Train (center, prominent) — start workouts, routines, programs, exercise library
4. Progress — stats/charts, records, body
5. Profile — profile, goals, achievements, tools, settings, data

Full-screen flows (tab bar hidden): Active workout, onboarding, editors.
Android hardware back / browser back must close sheets & pop screens (History API).

## Features
### Onboarding (first run, skippable, re-runnable from settings)
name, units (kg/lb), main goal (strength / muscle / fat loss / general fitness), experience level,
weekly workout target (2–6), pick a starting program (incl. "My current split" when migrated data exists,
or "build my own"), optional bodyweight.

### Train tab
- Today's scheduled routine card (from weekly schedule) with Start.
- Quick start: empty workout.
- My Routines (templates): list, start, edit, duplicate, delete, reorder; schedule each to weekdays.
- Routine editor: name, color, exercises (add from library, reorder, remove, swap), per-exercise target
  sets, rep range (lo–hi), rest time, notes; superset grouping.
- Programs library (preset multi-day programs to add in one tap): Owner's 4-Day Split (from original),
  Push/Pull/Legs (6d or 3d), Upper/Lower 4d, Full Body 3d (beginner), 5×5 Strength (A/B), Bro Split 5d,
  Home/Bodyweight 3d, Rest-day mobility/bonus.
- Exercise library: ~120+ exercises with primary/secondary muscles, equipment, type, short form cues;
  search, filter by muscle & equipment; create/edit custom exercises; exercise detail page.

### Active workout (the core screen — must be fast & thumb-friendly)
- Header: routine name, elapsed timer, minimize, finish.
- Per exercise card: name (tap → exercise detail sheet), muscle tag, notes, target (sets × rep range),
  "Try: 62.5 kg × 8" progression suggestion, last-time summary with trend, menu (swap exercise
  incl. variants, reorder, rest time, add warm-up sets, remove, superset).
- Set table: [set#/type] [previous] [kg] [reps] [✓]. Set type cycle: Warm-up / Normal / Drop / Failure.
  Optional RPE. Tapping ✓ with empty inputs auto-fills from previous/suggestion. Swipe or button delete.
  Live PR badge when a set beats prior best e1RM/weight.
- Bodyweight / timed / cardio exercise types get appropriate inputs (reps only, duration mm:ss,
  distance + time).
- Rest timer auto-starts on set check (per-exercise default, global default), floating timer pill with
  −15/+15/skip, vibration + beep at the end, works if the phone screen was locked (timestamp-based).
- Plate calculator from any weight input; warm-up set generator.
- Add exercise mid-workout, reorder, remove; workout notes; discard workout.
- Draft auto-saved continuously; survives reload; "Workout in progress" resume bar on every tab.
- Screen wake lock while training (setting).
- Finish: if unchecked-but-filled sets → ask. Summary screen: duration, volume, sets, PRs (celebration),
  per-exercise best vs last time, rating (how it felt 1–5 / emoji), "What improved" chips (from original:
  +1 rep, +weight, better form, shorter rest — multi-select), notes. Option to update the routine with
  new weights/sets. Shareable summary image (canvas → share/download).

### History
- List grouped by month, each card: name, date, duration, volume, sets, PR count, exercises preview.
- Month calendar with workout dots + year heatmap (from original).
- Session detail: full sets, notes, rating; edit (re-open in workout editor), delete (with undo toast),
  repeat ("start again"), share image, save as routine.
- Log a past workout manually (pick date).

### Progress
- Overview: this week vs last week, workouts/week bar chart (12 weeks), volume/week chart,
  total workouts, total volume, total time, sets, streak (current/best, in weeks meeting target),
  favorite routine, peak training hour (from original), training-days heatmap.
- Muscle groups: sets per muscle in last 7/30 days vs recommended 10–20/week, muscle "recovery" map
  (stylized front/back body SVG colored by recent load).
- Records: per exercise best e1RM, heaviest weight, best set volume, most reps; recent PRs feed.
- Exercise detail: e1RM / max weight / volume line chart over time (range 1m/3m/1y/all), rep-max table
  (best weight for 1..12 reps), history list, all-time stats, cues.
- Body: bodyweight log + chart + moving average + goal line; measurements (waist, chest, arms, thighs,
  hips, neck, body fat %); progress tracking deltas.

### Profile
- Header (name, member since, total workouts, badges).
- Goals: weekly frequency target, bodyweight goal, lift goals (exercise + target weight) with progress.
- Achievements: ~25 badges (first workout, 10/50/100/250 workouts, streak weeks, volume milestones
  ("lifted a car", "a blue whale"), PR counts, early bird / night owl, etc.) — unlock celebration.
- Nutrition-lite (daily): water glasses, protein g, calories, with targets (computed suggestion from
  bodyweight & goal) — on Home as quick-add.
- Tools: 1RM calculator + % table, plate calculator, warm-up calculator, interval/Tabata/EMOM timer,
  standalone rest stopwatch, BMI/TDEE calculator.
- Settings: units, theme (system/dark/light), accent color, default rest, auto-start rest, sound,
  vibration, keep screen awake, weight increment, bar weight, available plates, week start day,
  show RPE, re-run onboarding.
- Data: export JSON backup, import JSON (v2 or ORIGINAL format), export CSV of all sets,
  storage usage, reset all data (double confirm).

### Polish
- Professional visual design: dark-first, crisp typography, consistent spacing (4/8 grid), tabular nums,
  smooth transitions, skeleton-free instant renders, empty states with illustration + CTA, haptics.
- Accessibility: 44px targets, labels, contrast, prefers-reduced-motion respected.
- PWA: generated PNG icons (canvas → data URL) for apple-touch-icon, manifest, theme-color,
  safe-area insets, no zoom-on-focus (16px+ inputs), standalone mode.
- Robust: all storage access try/catch, never crashes on corrupt data, quota-exceeded warning.
