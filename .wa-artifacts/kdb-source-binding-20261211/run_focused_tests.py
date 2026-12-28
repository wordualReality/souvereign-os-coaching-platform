#!/usr/bin/env python3
"""Focused F1/F2 source-binding correction + Search regression runner."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
ART = ROOT / ".wa-artifacts" / "kdb-source-binding-20261211"
LOG = ART / "targeted-tests.log"
MANIFEST = ART / "source_manifest.json"
RESULT = ART / "result.json"
PY = "/opt/homebrew/bin/python3"

TESTS = [
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_source_binding_correction_f1_f2",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_source_without_draft_stays_source",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_http_journey",
    "tests.kdb.test_offline_authoring_workbench.KnowledgeStudioTest.test_search_triage_scan_budget_and_truncation",
]

TRACKED = [
    "services/kdb/offline_authoring_workbench.py",
    "tests/kdb/test_offline_authoring_workbench.py",
    "docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md",
]


def sha256_file(path: Path) -> dict:
    data = path.read_bytes()
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def main() -> int:
    ART.mkdir(parents=True, exist_ok=True)
    cmd = [PY, "-B", "-m", "unittest", *TESTS, "-v"]
    started = time.perf_counter()
    proc = subprocess.run(
        cmd,
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        env={
            **dict(**{k: v for k, v in __import__("os").environ.items()}),
            "PYTHONDONTWRITEBYTECODE": "1",
            "TMPDIR": str(ART / "tmp"),
        },
    )
    elapsed = time.perf_counter() - started
    (ART / "tmp").mkdir(parents=True, exist_ok=True)
    log_text = (proc.stdout or "") + (proc.stderr or "")
    LOG.write_text(log_text, encoding="utf-8")
    manifest = {rel: sha256_file(ROOT / rel) for rel in TRACKED}
    MANIFEST.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    names = []
    for line in log_text.splitlines():
        if " ... ok" in line:
            names.append({"name": line.split(" ", 1)[0], "result": "ok"})
        elif " ... FAIL" in line or " ... ERROR" in line:
            part = "FAIL" if " ... FAIL" in line else "ERROR"
            names.append({"name": line.split(" ", 1)[0], "result": part})
    payload = {
        "status": "PASS" if proc.returncode == 0 else "FAIL",
        "return_id": "KDB-LOCAL-STUDIO-SEARCH-TRIAGE-01-OWNER-QS-20261211-01",
        "increment": "source_binding_f1_f2_correction",
        "exit_code": proc.returncode,
        "elapsed_s": round(elapsed, 3),
        "command": " ".join(cmd),
        "tests": names,
        "post_edit_manifest": manifest,
        "log": str(LOG.relative_to(ROOT)),
        "visual": "VISUAL_NOT_RUN",
        "screenshots": [],
    }
    RESULT.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    sys.stdout.write(log_text)
    sys.stdout.write(f"\nEXIT={proc.returncode} ELAPSED={elapsed:.3f}s\n")
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
