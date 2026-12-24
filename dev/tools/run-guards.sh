#!/bin/bash
# Navigation, "nothing lost in the move" and phone-size guards (from the parity and phone audits),
# and "Delete the preview's data".
# One line per script in testlogs/guards.txt. Known, accepted leftovers are listed in dev/README.md.
#   bash tools/run-guards.sh      (QA_PREVIEW=... QA_LIVE=... point them at other builds)
cd "$(dirname "$0")/.."
OUT=testlogs/guards.txt; : > $OUT; mkdir -p testlogs/guards
run() { local name="$1"; shift; timeout 400 node "$@" > "testlogs/guards/$name.log" 2>&1; echo "$name: exit $? | $(grep -c 'FAIL\|FOUND' testlogs/guards/$name.log) flagged | $(tail -1 testlogs/guards/$name.log | cut -c1-100)" >> $OUT; }
run routes tools/test-routes.mjs
run parity-taps tools/qa-parity-taps.mjs
run parity-logface tools/qa-parity-logface.mjs
run parity-bodyweight tools/qa-parity-bodyweight.mjs
run parity-theme tools/qa-parity-theme.mjs
run parity-moved tools/qa-parity-moved.mjs
run phone-bidi tools/qa-phone-09-bidi.mjs --w 360
run phone-glass tools/qa-phone-11-glass.mjs
run phone-contrast tools/qa-phone-08-contrast.mjs
run phone-touch tools/qa-phone-12-touch.mjs
run drop-preview tools/test-drop-preview.mjs
echo "GUARDS DONE" >> $OUT
