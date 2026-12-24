#!/bin/bash
# Everything, against the builds in dev/dist (dist/next.html and dist/index.html, or QA_PREVIEW / QA_LIVE):
# the 33 screen suites, the data audit's scripts, the storage re-audit's scripts, safety copies on both builds,
# the safety-copy and hand-over rules, the backup path from today's app, the seams, and the navigation / parity /
# phone guards.
# Result: testlogs/all-checks.txt, last line "ALL CHECKS DONE". Takes 30 to 45 minutes. Never rebuild dist/ while it runs.
#   bash tools/run-all.sh
#   FROM=datafix bash tools/run-all.sh     # carry on after an interruption (steps: suites data datafix safety backup guards)
cd "$(dirname "$0")/.."
P=${QA_PREVIEW:-dist/next.html}
OUT=testlogs/all-checks.txt; mkdir -p testlogs
STEPS="suites data datafix safety backup guards"; FROM=${FROM:-suites}
[ "$FROM" = suites ] && : > $OUT
go=0
for step in $STEPS; do
  [ "$step" = "$FROM" ] && go=1
  [ $go = 1 ] || continue
  case $step in
  suites)
    PG=1 HI=1 FULL=$P bash tools/run-suites.sh > testlogs/all-suites.out 2>&1
    echo "== suites: $(grep -c 'exit 0' testlogs/lead-suites/summary.txt) passed, $(grep -c 'exit [1-9]' testlogs/lead-suites/summary.txt) failed; $(grep 'small inputs' testlogs/lead-suites/summary.txt)" >> $OUT
    grep 'exit [1-9]' testlogs/lead-suites/summary.txt | cut -c1-200 >> $OUT ;;
  data)
    bash tools/run-data.sh > /dev/null 2>&1
    echo "== data audit scripts: $(grep -c 'FAIL 0 ' testlogs/qa-data-rerun/summary.txt) of 16 clean" >> $OUT
    grep -v 'FAIL 0 ' testlogs/qa-data-rerun/summary.txt | cut -c1-200 >> $OUT ;;
  datafix)
    bash tools/run-datafix.sh > /dev/null 2>&1
    echo "== storage re-audit scripts: $(grep -c ' 0 FAIL' testlogs/datafix.txt) of 8 runs clean" >> $OUT
    grep -v ' 0 FAIL\|DATAFIX DONE' testlogs/datafix.txt | cut -c1-200 >> $OUT ;;
  safety)
    for a in "" "--live"; do
      node tools/test-safety-copies.mjs $a > testlogs/safety$a.log 2>&1; echo "== safety copies $a: $(tail -1 testlogs/safety$a.log)" >> $OUT; grep FAIL testlogs/safety$a.log | cut -c1-260 >> $OUT
      node tools/test-copies-rules.mjs $a > testlogs/copies-rules$a.log 2>&1; echo "== safety-copy rules $a: $(tail -1 testlogs/copies-rules$a.log)" >> $OUT; grep FAIL testlogs/copies-rules$a.log | cut -c1-260 >> $OUT
    done
    node tools/test-handover-rules.mjs > testlogs/handover-rules.log 2>&1; echo "== hand-over rules: $(tail -1 testlogs/handover-rules.log)" >> $OUT; grep FAIL testlogs/handover-rules.log | cut -c1-260 >> $OUT
    for a in "" "--live"; do
      node tools/test-import-full.mjs $a > testlogs/import-full$a.log 2>&1; echo "== import on a full phone $a: $(tail -1 testlogs/import-full$a.log)" >> $OUT; grep FAIL testlogs/import-full$a.log | cut -c1-260 >> $OUT
      node tools/test-recover-full.mjs $a > testlogs/recover-full$a.log 2>&1; echo "== damaged log on a full phone $a: $(tail -1 testlogs/recover-full$a.log)" >> $OUT; grep FAIL testlogs/recover-full$a.log | cut -c1-260 >> $OUT
    done ;;
  backup)
    node tools/test-v2-backup.mjs --file $P > testlogs/v2-backup.log 2>&1; echo "== backup from today's app: exit $? $(tail -1 testlogs/v2-backup.log | cut -c1-120)" >> $OUT
    node tools/test-lead-seams.mjs > testlogs/seams.log 2>&1; echo "== seams: exit $? $(tail -1 testlogs/seams.log | cut -c1-120)" >> $OUT ;;
  guards)
    bash tools/run-guards.sh > /dev/null 2>&1
    echo "== guards:" >> $OUT; grep -v 'GUARDS DONE' testlogs/guards.txt | cut -c1-200 >> $OUT ;;
  esac
done
echo "ALL CHECKS DONE" >> $OUT
