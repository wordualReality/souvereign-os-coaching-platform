#!/usr/bin/env python3
import os
import sys
import tempfile
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
import offline_protocol_authoring as opa
from offline_authoring_workbench import (
    AuthoringError as WBErr,
    list_sources,
    search_local,
    start_studio,
    stop_studio,
)
from offline_protocol_authoring import AuthoringError as OPAErr, _workspace_dir

print("same", WBErr is OPAErr is opa.AuthoringError)

base = Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
demo = Path(tempfile.mkdtemp(prefix="kdb-debug-demo-", dir=str(base)))
opa.DEMO_ROOT = demo
ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
studio = start_studio(ws, port=19071)
sys.path.insert(0, str(ROOT))
from tests.kdb.test_offline_authoring_workbench import StudioClient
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
    payload = _workspace_dir(ws) / "sources" / "LOCAL_AUTHORING_01" / "payload.bin"
    payload.write_bytes(payload.read_bytes() + b"X")
    try:
        list_sources(ws)
    except Exception as exc:
        print("list_sources exc", type(exc), type(exc) is WBErr, isinstance(exc, WBErr), exc)
    print("search", search_local(ws, "test-only-marker", "claim"))
    print("aside")
    print(studio._status_aside()[:200])
    st, body, _ = client.request("GET", "/suche?q=test-only-marker&art=claim")
    print("HTTP", st, "no-match" in body or "suche-no-match" in body, body[body.find("role"):body.find("role")+80] if "role" in body else body[:200])
finally:
    stop_studio(studio)
