#!/usr/bin/env python3
import sys
import traceback
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
from offline_protocol_authoring import capture_source, AuthoringError

ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
try:
    result = capture_source(
        ws,
        "tests/kdb/fixtures/local_authoring_01_source.txt",
        "LOCAL_AUTHORING_01",
        "synthetic-operator",
        create_workspace=True,
    )
    print("OK", result)
except AuthoringError as exc:
    print("AUTHORING", exc.code, exc)
except Exception:
    traceback.print_exc()

# check demo root writability
demo = ROOT / "tests" / "kdb" / "demo-artifacts"
print("demo exists", demo.exists(), "writable probe")
try:
    demo.mkdir(parents=True, exist_ok=True)
    probe = demo / f".probe-{ws}"
    probe.write_text("x", encoding="utf-8")
    print("wrote", probe)
    probe.unlink()
except Exception:
    traceback.print_exc()
