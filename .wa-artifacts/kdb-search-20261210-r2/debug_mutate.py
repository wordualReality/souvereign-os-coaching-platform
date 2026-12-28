#!/usr/bin/env python3
import sys
import traceback
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
from offline_authoring_workbench import start_studio, stop_studio

ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
studio = start_studio(ws, port=19071)
try:
    fields = {"nonce": [studio.nonce]}
    try:
        print(studio.mutate("/capture", fields))
    except Exception:
        traceback.print_exc()
finally:
    stop_studio(studio)
