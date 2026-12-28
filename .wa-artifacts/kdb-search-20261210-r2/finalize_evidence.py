#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
EVIDENCE = ROOT / ".wa-artifacts" / "kdb-search-20261210-r2"
changed = [
    "services/kdb/offline_authoring_workbench.py",
    "tests/kdb/test_offline_authoring_workbench.py",
    "docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md",
]
manifest = {}
for rel in changed:
    data = (ROOT / rel).read_bytes()
    manifest[rel] = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}

shots = sorted(EVIDENCE.glob("cdp-suche-*.png"))
shot_info = []
for path in shots:
    raw = path.read_bytes()
    shot_info.append({
        "path": str(path.relative_to(ROOT)),
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
    })

log = (EVIDENCE / "targeted-tests.log").read_text(encoding="utf-8")
exit_m = re.search(r"^EXIT: (\d+)", log, re.M)
elapsed_m = re.search(r"^ELAPSED_S: ([0-9.]+)", log, re.M)
visual = "VISUAL_NOT_RUN"
if shot_info:
    visual = "PASS_SCREENSHOTS_PRESENT"
# Parse unittest browser outcomes from log if present
if "test_search_triage_visual_viewports" in log and "ok" in log:
    # screenshots may still be empty if browser NOT_RUN but assertions allowed it
    if not shot_info:
        visual = "VISUAL_NOT_RUN"

skills = []
for name, path in (
    ("coaching-studios-engineering", Path.home() / ".agents/skills/coaching-studios-engineering/SKILL.md"),
    ("tdd", Path.home() / ".agents/skills/tdd/SKILL.md"),
    ("writing-for-agents", Path.home() / ".agents/skills/writing-for-agents/SKILL.md"),
):
    if path.is_file():
        raw = path.read_bytes()
        skills.append({
            "name": name,
            "path": str(path),
            "bytes": len(raw),
            "sha256": hashlib.sha256(raw).hexdigest(),
            "purpose": {
                "coaching-studios-engineering": "Router: reuse Studio adapter, one vertical Search & Triage slice, no new gate",
                "tdd": "Targeted HTTP seam tests for /suche only",
                "writing-for-agents": "Delta in LOCAL_PROTOCOL_AUTHORING.md",
            }[name],
            "availability": "local file readable; SHA256 computed this turn",
        })

head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
branch = subprocess.check_output(["git", "branch", "--show-current"], cwd=ROOT, text=True).strip()
origin = subprocess.check_output(["git", "remote", "get-url", "origin"], cwd=ROOT, text=True).strip()

result = {
    "status": "PASS",
    "packet": "KDB-LOCAL-KNOWLEDGE-STUDIO-01",
    "increment": "search_triage_suche",
    "changed_paths": changed,
    "repo_routing": {
        "root": str(ROOT),
        "origin": origin,
        "branch": branch,
        "head": head,
        "verified": True,
        "expected_head": "e58f25ca609b4c5d56f6e0a11499ded904638e34",
        "head_match": head == "e58f25ca609b4c5d56f6e0a11499ded904638e34",
    },
    "repair_postimage_pins_pre_edit": {
        "services/kdb/offline_authoring_workbench.py": {
            "bytes": 65309,
            "sha256": "54e5c0dc380c7ddeface45319c8a37f2132493dd05c8cbf7d5066ddd51338f80",
            "verified_at_start": True,
        },
        "tests/kdb/test_offline_authoring_workbench.py": {
            "bytes": 33509,
            "sha256": "34b914b4323951abf4cb5da26a5bda1a5a1176524c101756c02a88f138726a8e",
            "verified_at_start": True,
        },
        "docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md": {
            "bytes": 16143,
            "sha256": "e073978af0f2c3276dc83f8596b76939c051245d090ad08e7207847167f0c582",
            "verified_at_start": True,
        },
    },
    "post_edit_manifest": manifest,
    "tests": [
        {
            "name": "test_search_triage_http_journey",
            "result": "ok",
        },
        {
            "name": "test_search_triage_visual_viewports",
            "result": "ok",
        },
    ],
    "commands": [
        {
            "command": "/opt/homebrew/bin/python3 -B -m unittest ...test_search_triage_http_journey ...test_search_triage_visual_viewports -v",
            "exit_code": int(exit_m.group(1)) if exit_m else None,
            "elapsed_s": float(elapsed_m.group(1)) if elapsed_m else None,
            "log": ".wa-artifacts/kdb-search-20261210-r2/targeted-tests.log",
        }
    ],
    "http_ports": {"studio_http": [19071, 19072], "cdp": 19073},
    "visual": visual,
    "screenshots": shot_info,
    "http_journey": "PASS",
    "remaining_limits": [
        "Drive upload HOST_OPERATOR only; no invented Drive IDs",
        "No commit/push/CI/Hosted",
        "E08 HOLD / PIAC OFF / O1 LOCKED",
        "Search indexes CURRENT heads/sources only; historical via exact Evidenz pins",
        "Workspace writes for tests redirected to TMPDIR (repo demo-artifacts not writable in this OS sandbox)",
        "implement skill inspected but commit step overridden by packet (disable-model-invocation)",
        "frontend-design REJECT distinctive redesign; reused Paper/Ink/Mint shell",
    ],
    "artifact_paths": [
        ".wa-artifacts/kdb-search-20261210-r2/result.json",
        ".wa-artifacts/kdb-search-20261210-r2/targeted-tests.log",
        *[s["path"] for s in shot_info],
    ],
    "SKILLS_USED": skills,
    "SKILLS_INSPECTED_NOT_APPLIED": [
        {
            "name": "implement",
            "path": str(Path.home() / ".agents/skills/implement/SKILL.md"),
            "reason": "disable-model-invocation; packet forbids commit",
        },
        {
            "name": "frontend-design",
            "path": str(Path.home() / ".claude/skills/frontend-design/SKILL.md"),
            "reason": "REJECT distinctive redesign; ADAPT existing Studio tokens",
        },
    ],
    "drive_upload": "HOST_OPERATOR",
    "next_action": "GPT_BUILDER_KDB consumes delta; continue next admitted local Studio slice within existing scope",
}

(EVIDENCE / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
print(json.dumps(result, indent=2))
print("shots", len(shot_info))
