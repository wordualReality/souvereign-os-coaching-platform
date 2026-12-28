#!/usr/bin/env python3
import re
import sys
import uuid
from pathlib import Path

ROOT = Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
sys.path.insert(0, str(ROOT / "services" / "kdb"))
from offline_authoring_workbench import start_studio, stop_studio

sys.path.insert(0, str(ROOT))
from tests.kdb.test_offline_authoring_workbench import StudioClient, NONCE_RE

ws = "local-authoring-studio-" + uuid.uuid4().hex[:10]
studio = start_studio(ws, port=19071)
client = StudioClient(studio)
try:
    status, empty, _ = client.request("GET", "/quellen")
    nonce = NONCE_RE.search(empty).group(1)
    st, body, loc = client.request("POST", "/capture", {"nonce": nonce})
    alert = re.findall(r'role="alert">([^<]+)', body)
    print("CAPTURE", st, loc, alert)
    print("BANNER_OK", "Nicht autorisiert" in body)
    # also try default port 0
finally:
    stop_studio(studio)

studio = start_studio(ws + "b", port=0)
client = StudioClient(studio)
try:
    status, empty, _ = client.request("GET", "/quellen")
    nonce = NONCE_RE.search(empty).group(1)
    st, body, loc = client.request("POST", "/capture", {"nonce": nonce})
    alert = re.findall(r'role="alert">([^<]+)', body)
    print("CAPTURE_PORT0", st, loc, alert)
finally:
    stop_studio(studio)
