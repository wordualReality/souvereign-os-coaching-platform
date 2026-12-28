#!/usr/bin/env python3
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
EVIDENCE = ROOT / ".wa-artifacts" / "kdb-search-20261210-r4"
EVIDENCE.mkdir(parents=True, exist_ok=True)
LOG = EVIDENCE / "targeted-tests.log"

py = "/opt/homebrew/bin/python3"
if not Path(py).is_file():
    py = "python3"

base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
run_tmp = Path(tempfile.mkdtemp(prefix="kdb-search-r4-run-", dir=str(base)))
env = os.environ.copy()
env["TMPDIR"] = str(run_tmp)
env["WA_EVIDENCE_DIR"] = str(EVIDENCE)
env["PYTHONDONTWRITEBYTECODE"] = "1"

cmd = [
    py,
    "-B",
    "-m",
    "unittest",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_http_journey",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_scan_budget_and_truncation",
    "-v",
]
started = time.time()
proc = subprocess.run(
    cmd,
    cwd=str(ROOT),
    env=env,
    capture_output=True,
    text=True,
)
elapsed = time.time() - started
body = (proc.stdout or "") + (proc.stderr or "")
LOG.write_text(
    body + f"\nEXIT:{proc.returncode}\nELAPSED_S:{elapsed:.3f}\nTMPDIR:{run_tmp}\n",
    encoding="utf-8",
)
print(body[-5000:])
print(f"EXIT:{proc.returncode} ELAPSED_S:{elapsed:.3f}")
sys.exit(proc.returncode)
