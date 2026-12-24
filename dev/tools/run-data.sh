#!/bin/bash
# Every script of the first data-safety audit against the current builds, three at a time.
#   bash tools/run-data.sh        (QA_PREVIEW=... QA_LIVE=... point them at other builds)
cd "$(dirname "$0")/.."
mkdir -p testlogs/qa-data-rerun
run(){ n=$(basename "$1" .mjs); shift_args="${@:2}"; timeout 420 node "$1" $shift_args > "testlogs/qa-data-rerun/$n.log" 2>&1; echo "$n exit $? | pass $(grep -c '^ *\(ok\|PASS\)' testlogs/qa-data-rerun/$n.log) | FAIL $(grep -c 'FAIL' testlogs/qa-data-rerun/$n.log) | $(tail -1 testlogs/qa-data-rerun/$n.log | cut -c1-110)"; }
export -f run
ls tools/qa-data-[0-9F]*.mjs | grep -v "09-adopt" | xargs -P 3 -I{} bash -c 'run {}' > testlogs/qa-data-rerun/summary.txt 2>&1
run tools/qa-data-09-adopt.mjs --strict >> testlogs/qa-data-rerun/summary.txt 2>&1
sort testlogs/qa-data-rerun/summary.txt
