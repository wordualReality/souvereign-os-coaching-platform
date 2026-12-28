#!/usr/bin/env python3
"""Run only the new Search & Triage tests and capture a raw log."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
EVIDENCE = ROOT / ".wa-artifacts" / "kdb-search-20261210-r2"
EVIDENCE.mkdir(parents=True, exist_ok=True)
os.environ["WA_EVIDENCE_DIR"] = str(EVIDENCE)
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
os.chdir(ROOT)

for cache in ROOT.joinpath("services", "kdb").rglob("__pycache__"):
    shutil.rmtree(cache, ignore_errors=True)
for cache in ROOT.joinpath("tests", "kdb").rglob("__pycache__"):
    shutil.rmtree(cache, ignore_errors=True)

cmd = [
    "/opt/homebrew/bin/python3",
    "-B",
    "-m",
    "unittest",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_http_journey",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_visual_viewports",
    "-v",
]
started = time.time()
proc = subprocess.run(cmd, text=True, capture_output=True, check=False, env=os.environ.copy())
elapsed = time.time() - started
log = EVIDENCE / "targeted-tests.log"
log.write_text(
    f"CMD: {' '.join(cmd)}\nEXIT: {proc.returncode}\nELAPSED_S: {elapsed:.3f}\n\n"
    f"=== STDOUT ===\n{proc.stdout}\n=== STDERR ===\n{proc.stderr}\n",
    encoding="utf-8",
)
sys.stdout.write(log.read_text(encoding="utf-8"))
raise SystemExit(proc.returncode)
