#!/bin/bash
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1
export TMPDIR=/Users/aydin/Documents/GitHub/CoachingStudios/KDB/.wa-artifacts/kdb-source-binding-20261211/tmp
cd /Users/aydin/Documents/GitHub/CoachingStudios/KDB
/opt/homebrew/bin/python3 -B /Users/aydin/Documents/GitHub/CoachingStudios/KDB/.wa-artifacts/kdb-source-binding-20261211/run_focused_tests.py > /Users/aydin/Documents/GitHub/CoachingStudios/KDB/.wa-artifacts/kdb-source-binding-20261211/launchd-out.txt 2>&1
echo $? > /Users/aydin/Documents/GitHub/CoachingStudios/KDB/.wa-artifacts/kdb-source-binding-20261211/tmp/exit_code.txt
