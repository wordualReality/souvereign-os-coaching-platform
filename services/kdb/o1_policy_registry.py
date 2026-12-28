"""Isolated SC-01 inactive registration; never runtime authority."""
from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path

CANDIDATE_ID = "SC01-O1-INTAKE-REGISTRY-CANDIDATE-v1"
CANDIDATE_HASH = "695891dcbf512a6ecafb95b89dc5434ee37ac6221b747abf86a60a465ad8c87c"
GRANT = "CL-E08-SC01-O1-REGISTRY-IMPLEMENTATION-FOUNDER-GRANT-20261202-01"
RECEIPT = "CL-E08-SC01-O1-REGISTRY-LOCAL-IMPLEMENTATION-V1-20261202-01"
SCHEMA = "kdb.o1-policy-registry.record.v1"


class RegistryError(ValueError):
    pass


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise RegistryError("DUPLICATE_KEY")
        out[key] = value
    return out


def _load(data):
    try:
        return json.loads(data, object_pairs_hook=_pairs)
    except (ValueError, UnicodeDecodeError, TypeError) as exc:
        raise RegistryError("MALFORMED_OR_DUPLICATE") from exc


def _candidate(data):
    doc = _load(data)
    if hashlib.sha256(data).hexdigest() != CANDIDATE_HASH:
        raise RegistryError("CANDIDATE_HASH_MISMATCH")
    if (doc.get("candidate_id") != CANDIDATE_ID or type(doc.get("candidate_version")) is not int
        or doc["candidate_version"] != 1 or doc.get("state") != "INACTIVE_NOT_REGISTERED"
        or doc.get("effective") is not False or doc.get("runtime_authorizing") is not False
        or doc.get("decision") != "HOLD"):
        raise RegistryError("CANDIDATE_DENIED")
    return doc


class FileStore:
    """Create-only records: fsync temporary file, atomically link, no replacement."""
    def __init__(self, directory):
        self.directory = Path(directory)
        if not self.directory.is_dir() or self.directory.is_symlink():
            raise RegistryError("INVALID_STORE")

    def read(self, name):
        if name not in ("registration.json", "withdrawal.json"):
            raise RegistryError("INVALID_NAME")
        path = self.directory / name
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        except FileNotFoundError:
            return None
        with os.fdopen(fd, "rb") as f:
            return f.read()

    def create(self, name, data):
        import tempfile
        if name not in ("registration.json", "withdrawal.json"):
            raise RegistryError("INVALID_NAME")
        fd, tmp = tempfile.mkstemp(prefix=".registry-", dir=self.directory)
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            try:
                os.link(tmp, self.directory / name, follow_symlinks=False)
            except FileExistsError:
                return False
            dfd = os.open(self.directory, os.O_RDONLY)
            try:
                os.fsync(dfd)
            finally:
                os.close(dfd)
            return True
        finally:
            os.unlink(tmp)


class Registry:
    def __init__(self, store):
        self.store = store

    def register(self, candidate_bytes):
        try:
            _candidate(candidate_bytes)
        except RegistryError as exc:
            if self.store.read("registration.json") is not None:
                try:
                    supplied = _load(candidate_bytes)
                    if (isinstance(supplied, dict) and supplied.get("candidate_id") == CANDIDATE_ID
                        and type(supplied.get("candidate_version")) is int and supplied["candidate_version"] == 1):
                        raise RegistryError("REGISTRATION_CONFLICT") from exc
                except RegistryError as nested:
                    if str(nested) == "REGISTRATION_CONFLICT":
                        raise
            raise
        record = {"schema_version": SCHEMA, "candidate_id": CANDIDATE_ID, "candidate_version": 1,
                  "candidate_sha256": CANDIDATE_HASH, "candidate_base64": base64.b64encode(candidate_bytes).decode("ascii"),
                  "state": "REGISTERED_INACTIVE", "grant_ref": GRANT, "executor_receipt": RECEIPT}
        data = (json.dumps(record, sort_keys=True, separators=(",", ":")) + "\n").encode()
        if self.store.read("withdrawal.json") is not None:
            raise RegistryError("WITHDRAWN")
        created = self.store.create("registration.json", data)
        if self.store.read("registration.json") != data:
            raise RegistryError("REGISTRATION_CONFLICT")
        return {"status": "REGISTERED_INACTIVE" if created else "EXACT_REPLAY", "decision": "HOLD"}

    def verify(self):
        try:
            data = self.store.read("registration.json")
            if data is None:
                return {"status": "NOT_FOUND", "decision": "DENY"}
            obj = _load(data)
            if set(obj) != {"schema_version", "candidate_id", "candidate_version", "candidate_sha256",
                            "candidate_base64", "state", "grant_ref", "executor_receipt"}:
                raise RegistryError("BAD_RECORD")
            raw = base64.b64decode(obj["candidate_base64"], validate=True)
            _candidate(raw)
            expected = {"schema_version": SCHEMA, "candidate_id": CANDIDATE_ID, "candidate_version": 1,
                        "candidate_sha256": CANDIDATE_HASH, "candidate_base64": base64.b64encode(raw).decode("ascii"),
                        "state": "REGISTERED_INACTIVE", "grant_ref": GRANT, "executor_receipt": RECEIPT}
            if obj != expected or type(obj["candidate_version"]) is not int:
                raise RegistryError("BAD_RECORD")
            withdrawn = self.store.read("withdrawal.json")
            if withdrawn is not None:
                expected_w = {"candidate_sha256": CANDIDATE_HASH, "state": "WITHDRAWN_INACTIVE", "schema_version": "kdb.o1-policy-registry.withdrawal.v1"}
                if _load(withdrawn) != expected_w:
                    raise RegistryError("BAD_WITHDRAWAL")
                return {"status": "WITHDRAWN_INACTIVE", "decision": "DENY"}
            return {"status": "REGISTERED_INACTIVE", "decision": "HOLD", "missing": ["OPERATIVE_AUTHORITY", "TENANT", "EFFECTIVE_POLICY", "PIAC"]}
        except OSError:
            return {"status": "STORE_UNAVAILABLE", "decision": "DENY"}
        except (ValueError, TypeError, KeyError):
            return {"status": "CORRUPT", "decision": "DENY"}

    def withdraw(self):
        if self.verify()["status"] != "REGISTERED_INACTIVE":
            raise RegistryError("NOT_REGISTERED_OR_WITHDRAWN")
        event = {"candidate_sha256": CANDIDATE_HASH, "state": "WITHDRAWN_INACTIVE", "schema_version": "kdb.o1-policy-registry.withdrawal.v1"}
        if not self.store.create("withdrawal.json", (json.dumps(event, sort_keys=True, separators=(",", ":")) + "\n").encode()):
            raise RegistryError("WITHDRAWN")
        return self.verify()

    def activate(self, *_args, **_kwargs):
        return {"status": "ACTIVATION_NOT_AVAILABLE", "decision": "DENY"}
