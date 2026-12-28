#!/usr/bin/env python3
import sys
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
from offline_authoring_workbench import start_studio, stop_studio
from offline_authoring_workbench import _shell  # noqa: F401

sys.path.insert(0, str(ROOT / "tests" / "kdb"))
# reuse client from test module
sys.path.insert(0, str(ROOT))
from tests.kdb.test_offline_authoring_workbench import StudioClient, NONCE_RE

ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
studio = start_studio(ws, port=19071)
client = StudioClient(studio)
try:
    status, empty, _ = client.request("GET", "/quellen")
    print("GET", status, "nonce", bool(NONCE_RE.search(empty)), empty[:200])
    nonce = NONCE_RE.search(empty).group(1)
    st, body, loc = client.request("POST", "/capture", {"nonce": nonce})
    print("CAPTURE", st, loc, body[:300])
    nonce = client.nonce()
    st, body, loc = client.request("POST", "/create", {
        "nonce": nonce,
        "source_id": "LOCAL_AUTHORING_01",
        "title": "Quiet breath draft AlphaTitle",
        "intended_use": "Local editorial preparation only",
        "goal": "Offer three quiet breaths without medical claim",
        "steps": "Drop the shoulders\nInhale for four seconds\nExhale for six seconds",
        "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
        "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
        "safety": "Not medical advice. Rights unverified.",
        "loc1": "bytes:66-84",
        "lab1": "goal-span",
        "loc2": "bytes:104-109",
        "lab2": "step-one",
    })
    print("CREATE", st, loc)
    print(body[:800])
finally:
    stop_studio(studio)
