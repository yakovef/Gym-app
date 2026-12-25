#!/bin/bash
# The reproductions of the second storage review (safety copies, first write, hand-over), one after the other.
# One line per run in testlogs/st2.txt (the script's own last line, then its FAIL lines); logs in testlogs/st2/.
#   bash tools/run-st2.sh            (QA_PREVIEW / QA_LIVE point the scripts at other builds)
cd "$(dirname "$0")/.."
L=testlogs/st2; mkdir -p $L; OUT=testlogs/st2.txt; : > $OUT
r(){ local name=$1; shift
  ( timeout 420 node "$@" > $L/$name.log 2>&1; echo "exit $?" >> $L/$name.log )
  echo "$name: $(grep -v '^exit' $L/$name.log | tail -1 | cut -c1-120) | $(tail -1 $L/$name.log)" >> $OUT
  grep -a "FAIL" $L/$name.log | grep -v "passed, " | cut -c1-240 | head -6 >> $OUT; }
for a in "" "--live"; do
  r copies-01-stress$a tools/qa-st2-copies-01-stress.mjs --n=500 $a
  r copies-02-fullphone$a tools/qa-st2-copies-02-fullphone.mjs $a
  r copies-03-oldcopies$a tools/qa-st2-copies-03-oldcopies.mjs $a
  r copies-04-rubbish$a tools/qa-st2-copies-04-rubbish.mjs $a
done
for f in tools/qa-st2-copies-0[5-9]*.mjs; do [ -f "$f" ] && r "$(basename $f .mjs | sed 's/qa-st2-//')" $f; done
# copies-05-twotabs keeps its one FAIL line: two tabs that each make a copy within about 10 ms of each other still
# write over one another (accepted and documented, docs/DESIGN.md section 8); from 20 ms apart nothing is lost
echo "  (copies-05-twotabs: 1 failed is the accepted limit, see docs/DESIGN.md section 8)" >> $OUT
for c in undo noprior full rubbish drop; do r handover-01-$c tools/qa-st2-handover-01-switch.mjs $c; done
for c in use restore stale newphone; do r handover-02-$c tools/qa-st2-handover-02-firstuse.mjs $c; done
for c in use restore; do r handover-02-preview-$c tools/qa-st2-handover-02-firstuse.mjs --preview $c; done
for c in trip others counts pristine; do r handover-03-$c tools/qa-st2-handover-03-import.mjs $c; done
for c in tabs full finishfull corrupt reset copy recopy; do r handover-04-$c tools/qa-st2-handover-04-normal.mjs $c; done
r handover-05-public tools/qa-st2-handover-05-public.mjs
# the third check: one verifier on the code written after the second review (docs/DESIGN.md section 8)
for a in "" "--live"; do
  r st3-01-restore-bare$a tools/qa-st3-01-restore-bare.mjs $a
  r st3-02-replace-room$a tools/qa-st3-02-replace-room.mjs $a
  r st3-04-copies-write$a tools/qa-st3-04-copies-write.mjs $a
  r st3-05-replace-oldformat$a tools/qa-st3-05-replace-oldformat.mjs $a
done
r st3-03-handover-record tools/qa-st3-03-handover-record.mjs
# the fourth check: one verifier on the code written after the third (docs/DESIGN.md section 8)
r st4-01-handover-seq tools/qa-st4-01-handover-seq.mjs
r st4-02-held-draft tools/qa-st4-02-held-draft.mjs
r st4-02-held-draft--preview tools/qa-st4-02-held-draft.mjs --preview
r st4-03-recopy-room tools/qa-st4-03-recopy-room.mjs
r st4-04-aside-legacy-recover tools/qa-st4-04-aside-legacy-recover.mjs
r st4-04-aside-legacy-recover--live tools/qa-st4-04-aside-legacy-recover.mjs --live
# the last check: one verifier on the fourth check's fixes; st5-04 is random hand-over sequences against an oracle
r st5-01-generations tools/qa-st5-01-generations.mjs
r st5-02-held tools/qa-st5-02-held.mjs
r st5-02-held--preview tools/qa-st5-02-held.mjs --preview
r st5-03-recover-sheet tools/qa-st5-03-recover-sheet.mjs
r st5-03-recover-sheet--preview tools/qa-st5-03-recover-sheet.mjs --preview
r st5-04-fuzz-handover tools/qa-st5-04-fuzz-handover.mjs --seeds 1,2,3,4 --steps 220
r st5-05-recopy-between tools/qa-st5-05-recopy-between.mjs
echo "ST2 DONE" >> $OUT
