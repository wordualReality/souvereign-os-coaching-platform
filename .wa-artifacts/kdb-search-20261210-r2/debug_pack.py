#!/usr/bin/env python3
import os
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
import offline_protocol_authoring as opa
from offline_authoring_workbench import search_local, start_studio, stop_studio

sys.path.insert(0, str(ROOT))
from tests.kdb.test_offline_authoring_workbench import StudioClient

base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
demo = Path(tempfile.mkdtemp(prefix="kdb-debug-demo-", dir=str(base)))
opa.DEMO_ROOT = demo
ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
studio = start_studio(ws, port=19071)
client = StudioClient(studio)
try:
    nonce = client.nonce()
    client.request("POST", "/capture", {"nonce": nonce})
    nonce = client.nonce()
    client.request("POST", "/create", {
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
    # monkeypatch page_suche mid-flight by duplicating call
    pack = search_local(studio.workspace, "AlphaTitle", "entwurf")
    print("keys", sorted(pack.keys()))
    print("repr scanned", pack.get("scanned"))
finally:
    stop_studio(studio)
