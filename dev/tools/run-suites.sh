#!/bin/bash
# Every screen suite against builds made from the current parts (33 runs, three groups side by side).
# Logs in testlogs/lead-suites/, one line per suite in summary.txt.
#   PG=1 HI=1 FULL=dist/next.html bash tools/run-suites.sh
cd "$(dirname "$0")/.."
L=testlogs/lead-suites; rm -rf $L && mkdir -p $L
F=${FULL:-dist/interim.html}   # the full build under test
export GL_SMALL_LOG=$PWD/testlogs/small-inputs.log; rm -f $GL_SMALL_LOG
b(){ python3 build.py --channel preview --only "$1" --out "dist/$2" > /dev/null; }
b 41-workout lead-wk.html; b 41-workout,48-insights lead-wk-ins.html; b 47-builder lead-bd.html; b 45-profile lead-me.html
python3 build.py --only 45-profile --out dist/lead-me-live.html > /dev/null
b 42-train,47-builder lead-tr.html; b 46-summary lead-su.html
b 44-progress,48-insights lead-pg.html; b 43-history,48-insights lead-hi.html
r(){ local name=$1; shift; ( "$@" > $L/$name.log 2>&1; echo "exit $?" >> $L/$name.log ); }
( export WK_FILE=dist/lead-wk.html; r wk1 node tools/test-workout.mjs; r wk2 node tools/test-workout-2.mjs; r wk3 node tools/test-workout-3.mjs
  WK_FILE=dist/lead-wk-ins.html r wk4 node tools/test-workout-4.mjs; WK_FILE=$F r wk5 node tools/test-workout-5.mjs
  r tr node tools/test-train.mjs --file dist/lead-tr.html
  [ -n "$PG" ] && { r pg node tools/test-progress.mjs --file dist/lead-pg.html; r pg-full node tools/test-progress.mjs --file $F; } ) &
( r bd-engine node tools/test-builder-engine.mjs --file dist/lead-bd.html; r bd-ui node tools/test-builder-ui.mjs --file dist/lead-bd.html
  r bd-ui-full node tools/test-builder-ui.mjs --file $F; r bd-full node tools/test-builder-full.mjs --file $F
  SU_FILE=dist/lead-su.html r su node tools/test-summary.mjs; SU_FILE=$F r su-full node tools/test-summary.mjs
  SU_FILE=$F r su-flow node tools/test-summary-full.mjs
  r tr-full node tools/test-train.mjs --file $F
  [ -n "$HI" ] && { r hi node tools/test-history.mjs dist/lead-hi.html; r hi-full node tools/test-history.mjs $F; r hi-flow node tools/test-history-full.mjs $F; } ) &
( r me node tools/test-me.mjs --file dist/lead-me.html; r me-data node tools/test-me-data.mjs --file dist/lead-me.html --live dist/lead-me-live.html
  r me-ob node tools/test-me-onboarding.mjs --file dist/lead-me.html; r me-full node tools/test-me.mjs --file $F
  r me-data-full node tools/test-me-data.mjs --file $F --live dist/index.html; r me-ob-full node tools/test-me-onboarding.mjs --file $F
  r preview node tools/test-preview.mjs --file $F --live dist/index.html; r sun node tools/test-sun.mjs; r smoke node tools/smoke-core.mjs
  r corefix node tools/test-corefix.mjs; r switch node tools/test-switch.mjs; r seams node tools/test-lead-seams.mjs --file $F
  r backup node tools/test-v2-backup.mjs --file $F; r all node tools/test-all.mjs --file $F ) &
wait
for f in $L/*.log; do printf "%-14s %s | %s\n" "$(basename $f .log)" "$(tail -1 $f)" "$(grep -v '^exit' $f | tail -1 | cut -c1-110)"; done > $L/summary.txt
echo "small inputs: $( [ -f $GL_SMALL_LOG ] && sort -u $GL_SMALL_LOG | wc -l || echo 0 )" >> $L/summary.txt
echo ALL DONE >> $L/summary.txt
