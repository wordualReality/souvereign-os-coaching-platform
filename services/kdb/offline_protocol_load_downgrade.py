"""Local TEST_ONLY protocol load-downgrade definitions. No personal values."""
from __future__ import annotations

import hashlib
import json
import re
import sys
import uuid
from pathlib import Path
from typing import Any

SCHEMA_VERSION = "kdb.protocol-load-downgrade.v1.1"
FLAGS = {
    "scope": "SYNTHETIC_TEST_ONLY",
    "execution": "NON_EXECUTABLE",
    "admission": "NOT_ADMITTED",
    "personal_values": "ABSENT",
    "validity": "NOT_VERIFIED",
    "currentness": "NOT_VERIFIED",
}
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
HASH_RE = re.compile(r"^[0-9a-f]{64}$")
REPO = Path(__file__).resolve().parents[2]
PD01_CONTRACT = REPO / "tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json"
PA05_CONTRACT = REPO / "tests/kdb/fixtures/pa05_catalog_contract.v1.json"

# Independent trusted pins. Loaded JSON cannot reseal these values.
PIN_PD01: dict[str, Any] = {
    "protocol_id": "0d010000-0000-4000-8000-000000000009",
    "protocol_version_id": "0d010000-0000-4000-8000-000000000010",
    "source_version_id": "0d010000-0000-4000-8000-000000000002",
    "owning_module_id": "0d010000-0000-4000-8000-000000000013",
    "taxonomy_version_id": "0d010000-0000-4000-8000-000000000014",
    "candidate_revision_id": "0d010000-0000-4000-8000-000000000005",
    "version_no": "1",
    "content_hash": "5393b2bdb7e8af010b795f740cd79d2adc419ab734d745d03a09db066c23eae8",
    "rule_version": "PD01_DETAIL_TEST_ONLY_V1",
    "fixture_sha256": "51c76015447ba0ebc04b09f08f94325b8a9967820c785986d93050fbd0c9ff52",
    "lifecycle": "PUBLISHED",
    "rights": "ALLOW",
    "purpose": "personal-plan-preview",
    "source_status": "DATABASE_READ_SYNTHETIC_ONLY",
    "title": "Morgen-Check-in",
    "steps": ["Notiere eine Priorität für heute."],
    "snapshot": {
        "title": "Morgen-Check-in",
        "synthetic": True,
        "instructions": ["Notiere eine Priorität für heute."],
        "schemaVersion": "PD01_DETAIL_TEST_ONLY_V1",
    },
}
PIN_PA05: dict[str, Any] = {
    "protocol_id": "05000000-0000-4000-8000-000000000009",
    "protocol_version_id": "05000000-0000-4000-8000-000000000010",
    "source_version_id": "05000000-0000-4000-8000-000000000002",
    "owning_module_id": "05000000-0000-4000-8000-000000000013",
    "taxonomy_version_id": "05000000-0000-4000-8000-000000000014",
    "candidate_revision_id": "05000000-0000-4000-8000-000000000005",
    "version_no": "1",
    "content_hash": "f1a8594e8976c89f1e5c028870c3d3764a7a5423473cd8635448d7f6d8cc6574",
    "rule_version": "PA05_TEST_ONLY_V1",
    "fixture_sha256": "4f21c6e369ff09f84fd52062f6a1b1909d18dbb0d6c8c620f02e6dbb2e8c8698",
    "lifecycle": "PUBLISHED",
    "rights": "ALLOW",
    "purpose": "personal-plan-preview",
    "source_status": "DATABASE_READ_SYNTHETIC_ONLY",
    "title": None,
    "steps": [],
    "snapshot": {"synthetic": True},
}

OPEN_STANDARD = {
    "status": "PROTOCOL_OPEN",
    "reason": "NO_EXPLICIT_REDUCED_VARIANT",
    "duration": "UNKNOWN",
    "plan_time_only": True,
}
OPEN_MINIMAL = {
    "status": "PROTOCOL_OPEN",
    "reason": "NO_EXPLICIT_MINIMAL_VARIANT",
    "duration": "UNKNOWN",
    "plan_time_only": True,
}
OPEN_UNKNOWN = {
    "status": "PROTOCOL_OPEN",
    "reason": "PROTOCOL_NOT_IN_PINNED_CATALOG",
    "duration": "UNKNOWN",
    "plan_time_only": True,
}

IDENTITY_KEYS = (
    "protocol_id",
    "protocol_version_id",
    "source_version_id",
    "owning_module_id",
    "taxonomy_version_id",
    "candidate_revision_id",
    "version_no",
    "content_hash",
    "rule_version",
)
CONTRACT_FIELDS = {
    "protocol_id": "protocolId",
    "protocol_version_id": "protocolVersionId",
    "source_version_id": "sourceVersionId",
    "owning_module_id": "owningModuleId",
    "taxonomy_version_id": "taxonomyVersionId",
    "candidate_revision_id": "candidateRevisionId",
    "content_hash": "contentHash",
    "rule_version": "contractVersion",
}


class Denied(Exception):
    pass


MappingLike = dict[str, Any]


def _uuid(value: Any, reason: str) -> str:
    if not isinstance(value, str) or UUID_RE.fullmatch(value) is None:
        raise Denied(reason)
    return str(uuid.UUID(value))


def _hash(value: Any, reason: str) -> str:
    if not isinstance(value, str) or HASH_RE.fullmatch(value) is None:
        raise Denied(reason)
    return value


def _load_json(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise Denied("INVALID_CONTRACT")
    return data


def _fixture_digest(path: Path) -> str:
    if not path.is_file() or path.is_symlink():
        raise Denied("FIXTURE_DIGEST_MISMATCH")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _public_identity(pin: dict[str, Any]) -> dict[str, str]:
    out = {key: str(pin[key]) for key in IDENTITY_KEYS}
    out["source_hash"] = "UNKNOWN"
    return out


def _require_pin(path: Path, contract: MappingLike, pin: dict[str, Any], prefix: str) -> None:
    if _fixture_digest(path) != pin["fixture_sha256"]:
        raise Denied("FIXTURE_DIGEST_MISMATCH")
    for key in (
        "protocol_id",
        "protocol_version_id",
        "owning_module_id",
        "taxonomy_version_id",
        "candidate_revision_id",
        "rule_version",
    ):
        field = CONTRACT_FIELDS[key]
        if contract.get(field) != pin[key]:
            raise Denied(f"{prefix}_PIN_MISMATCH")
    if str(contract.get("versionNo")) != pin["version_no"]:
        raise Denied(f"{prefix}_VERSION_NO")
    if contract.get("sourceVersionId") != pin["source_version_id"]:
        raise Denied("SOURCE_VERSION_MISMATCH")
    if contract.get("contentHash") != pin["content_hash"]:
        raise Denied("DIGEST_MISMATCH")
    if contract.get("rights") != pin["rights"] or contract.get("lifecycle") != pin["lifecycle"]:
        raise Denied("SOURCE_REVOKED")
    if contract.get("purpose") != pin["purpose"] or contract.get("sourceStatus") != pin["source_status"]:
        raise Denied(f"{prefix}_SCOPE_MISMATCH")
    if contract.get("canonicalSnapshot") != pin["snapshot"]:
        raise Denied(f"{prefix}_SNAPSHOT")


def _envelope(
    decision: str,
    reason: str,
    identity: dict[str, str] | None,
    stages: dict[str, Any] | None,
) -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        **FLAGS,
        "decision": decision,
        "reason": reason,
        "catalog_completeness": "UNKNOWN",
        "duration_basis": "ABSENT",
        "identity": identity or {},
        "stages": stages
        or {
            "IDEAL": dict(OPEN_UNKNOWN),
            "STANDARD": dict(OPEN_UNKNOWN),
            "MINIMAL": dict(OPEN_UNKNOWN),
        },
    }


def _pd01() -> tuple[dict[str, str], dict[str, Any]]:
    contract = _load_json(PD01_CONTRACT)
    _require_pin(PD01_CONTRACT, contract, PIN_PD01, "PD01")
    if contract.get("title") != PIN_PD01["title"]:
        raise Denied("PD01_TITLE")
    if contract.get("instructions") != PIN_PD01["steps"]:
        raise Denied("PD01_STEPS")
    identity = _public_identity(PIN_PD01)
    stages = {
        "IDEAL": {
            "status": "DEFINED",
            "title": PIN_PD01["title"],
            "steps": list(PIN_PD01["steps"]),
            "required": list(PIN_PD01["steps"]),
            "duration": "UNKNOWN",
            "plan_time_only": False,
        },
        "STANDARD": dict(OPEN_STANDARD),
        "MINIMAL": dict(OPEN_MINIMAL),
    }
    return identity, stages


def _pa05() -> tuple[dict[str, str], dict[str, Any]]:
    contract = _load_json(PA05_CONTRACT)
    _require_pin(PA05_CONTRACT, contract, PIN_PA05, "PA05")
    if "instructions" in contract or "title" in contract:
        raise Denied("PA05_MUST_NOT_INHERIT_PD01")
    identity = _public_identity(PIN_PA05)
    stages = {
        "IDEAL": {
            "status": "DEFINED",
            "title": None,
            "steps": [],
            "steps_status": "UNKNOWN",
            "required": [],
            "duration": "UNKNOWN",
            "plan_time_only": False,
            "note": "VERSION_PIN_ONLY",
        },
        "STANDARD": dict(OPEN_STANDARD),
        "MINIMAL": dict(OPEN_MINIMAL),
    }
    return identity, stages


def protocol_load_stages(query: MappingLike) -> dict[str, Any]:
    """Return Ideal/Standard/Minimal definitions for one pinned protocol version.

    Never substitutes latest. Never reads personal load values. Missing explicit
    reduced variants stay PROTOCOL_OPEN; duration is not invented. Optional
    caller hash cannot bypass the trusted pin.
    """
    try:
        if not isinstance(query, dict):
            raise Denied("INVALID_QUERY")
        extra = set(query) - {
            "protocol_id",
            "protocol_version_id",
            "content_hash",
            "personal_values",
        }
        if extra:
            raise Denied("INVALID_QUERY")
        if query.get("personal_values") not in (None, "ABSENT"):
            raise Denied("PERSONAL_VALUES_FORBIDDEN")
        protocol_id = _uuid(query.get("protocol_id"), "INVALID_PROTOCOL_ID")
        version_id = _uuid(query.get("protocol_version_id"), "INVALID_VERSION_ID")
        expect_hash = query.get("content_hash")
        if expect_hash is not None:
            expect_hash = _hash(expect_hash, "INVALID_HASH")

        pd01_id, pd01_stages = _pd01()
        pa05_id, pa05_stages = _pa05()
        if pd01_id["protocol_id"] == pa05_id["protocol_id"]:
            raise Denied("PIN_COLLISION")

        chosen: tuple[dict[str, str], dict[str, Any]] | None = None
        if (
            protocol_id == PIN_PD01["protocol_id"]
            and version_id == PIN_PD01["protocol_version_id"]
        ):
            chosen = (pd01_id, pd01_stages)
            pin_hash = PIN_PD01["content_hash"]
        elif (
            protocol_id == PIN_PA05["protocol_id"]
            and version_id == PIN_PA05["protocol_version_id"]
        ):
            chosen = (pa05_id, pa05_stages)
            pin_hash = PIN_PA05["content_hash"]
        elif protocol_id in (PIN_PD01["protocol_id"], PIN_PA05["protocol_id"]):
            raise Denied("VERSION_MISMATCH_NO_SUBSTITUTION")
        else:
            return _envelope(
                "PROTOCOL_OPEN",
                "PROTOCOL_NOT_IN_PINNED_CATALOG",
                {
                    "protocol_id": protocol_id,
                    "protocol_version_id": version_id,
                    "source_hash": "UNKNOWN",
                },
                {
                    "IDEAL": dict(OPEN_UNKNOWN),
                    "STANDARD": dict(OPEN_UNKNOWN),
                    "MINIMAL": dict(OPEN_UNKNOWN),
                },
            )

        identity, stages = chosen
        if expect_hash is not None and expect_hash != pin_hash:
            raise Denied("DIGEST_MISMATCH")
        if identity["content_hash"] != pin_hash:
            raise Denied("DIGEST_MISMATCH")
        return _envelope("DEFINED", "PINNED_TEST_ONLY_DEFINITION", identity, stages)
    except (Denied, OSError, UnicodeError, ValueError, TypeError, KeyError) as exc:
        reason = str(exc) if isinstance(exc, Denied) else "INVALID_QUERY"
        return _envelope("ABSTAIN", reason, None, None)


def main() -> None:
    if len(sys.argv) != 2:
        print(json.dumps(_envelope("ABSTAIN", "INVALID_INPUT_ENVELOPE", None, None), sort_keys=True))
        return
    query = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    print(json.dumps(protocol_load_stages(query), sort_keys=True))


if __name__ == "__main__":
    main()
