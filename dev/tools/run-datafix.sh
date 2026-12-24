#!/bin/bash
# The six scripts of the storage re-audit (safety copies, first write, import, the switch), one line per run in
# testlogs/datafix.txt. The "older preview build" one of them opens is made here when it is missing.
#   bash tools/run-datafix.sh     (QA_PREVIEW=... QA_LIVE=... point them at other builds)
cd "$(dirname "$0")/.."
[ -f dist/qa-datafix-old.html ] || git show 5195b4a:next.html > dist/qa-datafix-old.html
OUT=testlogs/datafix.txt; : > $OUT; mkdir -p testlogs/datafix
run() { local name="$1"; shift; timeout 560 node "$@" > "testlogs/datafix/$name.log" 2>&1; echo "$name: exit $? | $(grep -c 'FAIL' testlogs/datafix/$name.log) FAIL | $(tail -1 testlogs/datafix/$name.log | cut -c1-90)" >> $OUT; }
run 03-preview tools/qa-datafix-03-firstwrite.mjs
run 03-live tools/qa-datafix-03-firstwrite.mjs --live
run 04 tools/qa-datafix-04-import.mjs
run 05 tools/qa-datafix-05-switch.mjs
run 06 tools/qa-datafix-06-kept-cap.mjs
run 01-preview tools/qa-datafix-01-copies.mjs
run 01-live tools/qa-datafix-01-copies.mjs --live
run 02 tools/qa-datafix-02-size-corrupt.mjs
echo "DATAFIX DONE" >> $OUT
