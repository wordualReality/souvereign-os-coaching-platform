#!/usr/bin/env python3
import hashlib
import os
import pathlib
import subprocess

root = pathlib.Path("/Users/aydin/Documents/GitHub/CoachingStudios/KDB")
os.chdir(root)


def sh(*a: str) -> str:
    return subprocess.check_output(a, text=True).strip()


print("toplevel", sh("git", "rev-parse", "--show-toplevel"))
print("origin", sh("git", "remote", "get-url", "origin"))
print("branch", sh("git", "branch", "--show-current"))
print("head", sh("git", "rev-parse", "HEAD"))
expected = {
    "services/kdb/offline_authoring_workbench.py": (
        65309,
        "54e5c0dc380c7ddeface45319c8a37f2132493dd05c8cbf7d5066ddd51338f80",
    ),
    "tests/kdb/test_offline_authoring_workbench.py": (
        33509,
        "34b914b4323951abf4cb5da26a5bda1a5a1176524c101756c02a88f138726a8e",
    ),
    "docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md": (
        16143,
        "e073978af0f2c3276dc83f8596b76939c051245d090ad08e7207847167f0c582",
    ),
}
for rel, pin in expected.items():
    data = (root / rel).read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    status = "MATCH_PRE" if (len(data), digest) == pin else "CHANGED"
    print(rel, len(data), digest, status)
print("TMPDIR", os.environ.get("TMPDIR"))
