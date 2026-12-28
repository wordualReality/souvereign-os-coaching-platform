#!/bin/bash
unset TMPDIR
export TMPDIR=/tmp
export PYTHONDONTWRITEBYTECODE=1
export ART_TMP=/Users/aydin/Documents/GitHub/CoachingStudios/KDB/.wa-artifacts/kdb-source-binding-20261211/tmp
mkdir -p "$ART_TMP"
cd /Users/aydin/Documents/GitHub/CoachingStudios/KDB
# Use ART_TMP only for the test suite TMPDIR inside the runner
export TMPDIR="$ART_TMP"
START=$(date +%s)
/opt/homebrew/bin/python3 -B .wa-artifacts/kdb-source-binding-20261211/run_focused_tests.py
EC=$?
END=$(date +%s)
echo "EXIT_CODE=$EC" | tee "$ART_TMP/exit_code.txt"
echo "ELAPSED_SEC=$((END-START))" | tee -a "$ART_TMP/exit_code.txt"
exit "$EC"
