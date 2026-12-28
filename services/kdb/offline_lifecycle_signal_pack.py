"""Offline EV-KDB-001 CanonicalLifecycleChanged pack + replay oracle. TEST_ONLY.

Local wrapper only. Not outbox, Hosted delivery, a consumer write, or a rebind.
No in-repo producer schema existed for EV-KDB-001; LC01 ProtocolVersion pins are
mapped as CanonicalKnowledgeItem Exact refs.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from copy import deepcopy
from pathlib import Path
from typing import Any, Mapping

from lifecycle_eligibility import LifecycleError, evaluate_lifecycle_read_eligibility
from tenant_scope import TenantScopeError, require_tenant_scope

PACKET = "KDB-LC02-LOCAL-LIFECYCLE-SIGNAL-CONTRACT-20261126-01"
CONTRACT = "kdb.lc02.lifecycle-signal-pack.v1"
SCHEMA_ID = "kdb-internal://m01/offline_lifecycle_signal_pack.schema.json"
KIND_PACK = "KDB_LIFECYCLE_SIGNAL_PACK_PREVIEW"
KIND_ORACLE = "KDB_LIFECYCLE_REPLAY_ORACLE_PREVIEW"
EVENT_FAMILY = "EV-KDB-001"
EVENT_FAMILY_NAME = "CanonicalLifecycleChanged"
CONTRACT_FAMILY = "CT-KDB-006"
REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_ROOT = REPO_ROOT / "tests" / "kdb" / "fixtures"
SCRATCH_ROOT = Path("/Users/aydin/.agents/scratch/kdb-lc02-offline-lifecycle-signal-20261126")
FIXTURE_TENANT = "TENANT_SYNTH_A"
SCHEMA_MAJOR = 1
MAPPING_GAP = "NO_IN_REPO_EV_KDB_001_PRODUCER_SCHEMA_WRAPPER_ONLY"

MAX_CHARS = 65536
MAX_NESTING = 16
MAX_INT_DIGITS = 18
MAX_RESOURCES = 32
MAX_EVENTS = 32
MAX_RECORDS = 64

UUID_RE = r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
SHA256_HEX = r"^[0-9a-f]{64}$"
TOKEN_RE = r"^[A-Za-z0-9._-]{1,64}$"
INSTANT_RE = r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$"
SCHEMA_RE = r"^([0-9]+)\.([0-9]+)$"
LANES = frozenset({"SOV", "ARCAVA"})
DISPOSITIONS = frozenset({"REVIEW_REQUIRED", "STALE_REVIEW_REQUIRED", "BLOCKED"})
STATES = frozenset({"PUBLISHED", "REVALIDATION_REQUIRED", "SUPERSEDED", "WITHDRAWN"})
RIGHTS = frozenset({"ADMITTED", "REVOKED", "RIGHTS_RESTRICTED"})
DENIED_RIGHTS = frozenset({"REVOKED", "RIGHTS_RESTRICTED"})
SENSITIVITY = frozenset({"PUBLIC", "INTERNAL", "PERSONAL", "RESTRICTED"})
REGISTERED_TRANSITIONS = frozenset(
    {
        ("PUBLISHED", "REVALIDATION_REQUIRED"),
        ("PUBLISHED", "SUPERSEDED"),
        ("PUBLISHED", "WITHDRAWN"),
    }
)
PACK_WRAPPER_REQUIRED = frozenset(
    {
        "packet",
        "contract",
        "schema_id",
        "kind",
        "event_family",
        "event_family_name",
        "contract_family",
        "internal_only",
        "test_only",
        "final_authority",
        "execution",
        "snapshot_authority",
        "outbox",
        "publication",
        "db_write",
        "consumer_write",
        "replacement_issued",
        "auto_rebind",
        "hosted_verified",
        "deny_code",
        "event_count",
        "omitted_count",
        "events",
        "omitted",
        "resource_watermarks",
        "consumer_effects",
        "mapping_gap",
        "pack_sha256",
    }
)
PACK_WRAPPER_VARIABLE = frozenset(
    {
        "deny_code",
        "event_count",
        "omitted_count",
        "events",
        "omitted",
        "resource_watermarks",
        "consumer_effects",
        "pack_sha256",
    }
)
OMITTED_KEYS = frozenset(
    {"canonical_ref", "protocol_version_id", "previous_state", "new_state", "omit_reason"}
)
EFFECT_KEYS = frozenset(
    {
        "event_id",
        "owner_lane",
        "protocol_id",
        "protocol_version_id",
        "disposition",
        "reason_code",
        "replacement_ref",
        "auto_rebind",
        "consumer_write",
    }
)
ENVELOPE_KEYS = frozenset({"contract", "expected_tenant_scope", "resources"})
RESOURCE_KEYS = frozenset(
    {
        "resource_id",
        "owner_lane",
        "tenant_scope",
        "protocol_id",
        "protocol_version_id",
        "baseline_revision",
        "previous_state",
        "new_state",
        "previous_rights_state",
        "rights_state",
        "safety_state",
        "policy_version",
        "reason_codes",
        "occurred_at",
        "emitted_at",
        "effective_at",
        "event_id",
        "correlation_id",
        "sensitivity_class",
        "replacement_ref",
        "evidence_refs",
        "lc01_binding_id",
        "chain",
    }
)
EVENT_KEYS = frozenset(
    {
        "event_id",
        "event_type",
        "schema_version",
        "producer",
        "producer_namespace",
        "occurred_at",
        "emitted_at",
        "correlation_id",
        "sensitivity_class",
        "tenant_scope",
        "resource_ref",
        "aggregate_revision",
        "payload",
    }
)
PAYLOAD_KEYS = frozenset(
    {
        "canonical_ref",
        "previous_state",
        "new_state",
        "effective_at",
        "lifecycle_revision",
        "reason_codes",
        "rights_state",
        "safety_state",
        "policy_version",
        "replacement_ref",
        "evidence_refs",
    }
)
EXACT_KEYS = frozenset({"namespace", "object_type", "id", "version_id"})
REF_KEYS = frozenset({"namespace", "object_type", "id"})
UNTRUSTED_CLAIM_KEYS = frozenset(
    {
        "role",
        "is_admin",
        "auto_approve",
        "auto_approved",
        "approved",
        "decision",
        "human_signed",
        "publisher",
        "auto_publish",
        "kdb.tenant_scope",
        "tenant_id",
        "bypass",
        "canonical",
        "digest_verified",
        "independently_verified",
        "expires_at",
        "auto_rebind",
        "replacement_issued",
        "outbox",
    }
)
FORBIDDEN_SUBSTRINGS = ("synthetic://", "owner-authored-fixture", "KNOWLEDGE_INTAKE")
EXIT_OK = 0
EXIT_INTERNAL = 1
EXIT_INPUT = 2


class SignalParseError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _deny_parse(code: str) -> None:
    raise SignalParseError(code)


def _need_dict(value: Any) -> dict[str, Any] | None:
    return value if isinstance(value, dict) else None


def _need_str(value: Any) -> str | None:
    if not isinstance(value, str) or value.strip() == "":
        return None
    return value


def _need_uuid(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(UUID_RE, text) is None:
        return None
    return text


def _need_token(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(TOKEN_RE, text) is None:
        return None
    return text


def _need_instant(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(INSTANT_RE, text) is None:
        return None
    return text


def _need_int(value: Any, *, minimum: int = 1, maximum: int = 1_000_000) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    if value < minimum or value > maximum:
        return None
    return value


def _bounded_int(value: str) -> int:
    digits = value[1:] if value[:1] in "+-" else value
    if len(digits) > MAX_INT_DIGITS:
        _deny_parse("HUGE_INTEGER")
    return int(value)


def _no_duplicate_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    seen: dict[str, Any] = {}
    for key, value in pairs:
        if key in seen:
            _deny_parse("DUPLICATE_JSON_KEY")
        seen[key] = value
    return seen


def _nesting(value: Any, depth: int = 1) -> None:
    if depth > MAX_NESTING:
        _deny_parse("INPUT_TOO_DEEP")
    if isinstance(value, dict):
        for item in value.values():
            _nesting(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            _nesting(item, depth + 1)


def parse_signal_json(text: str) -> dict[str, Any]:
    if not isinstance(text, str) or text == "":
        _deny_parse("EMPTY_INPUT")
    if len(text) > MAX_CHARS:
        _deny_parse("INPUT_TOO_LARGE")
    try:
        payload = json.loads(text, parse_int=_bounded_int, parse_constant=_deny_parse, object_pairs_hook=_no_duplicate_object)
    except SignalParseError:
        raise
    except json.JSONDecodeError as exc:
        raise SignalParseError("INVALID_JSON") from exc
    if not isinstance(payload, dict):
        _deny_parse("INVALID_ENVELOPE")
    _nesting(payload)
    return payload


def _forbid_extra(record: Mapping[str, Any], allowed: frozenset[str], unexpected: str) -> str | None:
    extra = set(record) - allowed
    if extra & UNTRUSTED_CLAIM_KEYS:
        return "UNTRUSTED_CLAIM"
    if extra:
        return unexpected
    return None


def _canonical(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _sha(value: Mapping[str, Any], omit: str) -> str:
    body = {key: item for key, item in value.items() if key != omit}
    return hashlib.sha256(_canonical(body).encode("utf-8")).hexdigest()


def _exact_canonical(value: Any) -> dict[str, str] | None:
    item = _need_dict(value)
    if item is None or set(item) != EXACT_KEYS:
        return None
    if item.get("namespace") != "KDB" or item.get("object_type") != "CanonicalKnowledgeItem":
        return None
    object_id = _need_uuid(item.get("id"))
    version_id = _need_uuid(item.get("version_id"))
    if object_id is None or version_id is None:
        return None
    return {
        "namespace": "KDB",
        "object_type": "CanonicalKnowledgeItem",
        "id": object_id,
        "version_id": version_id,
    }


def _resource_ref(version_id: str) -> dict[str, str]:
    return {"namespace": "KDB", "object_type": "CanonicalKnowledgeVersion", "id": version_id}


def _audit_ref(value: Any) -> dict[str, str] | None:
    item = _need_dict(value)
    if item is None or set(item) != REF_KEYS:
        return None
    if item.get("namespace") != "KDB" or item.get("object_type") != "ProducerAuditRecord":
        return None
    ref_id = _need_uuid(item.get("id"))
    if ref_id is None:
        return None
    return {"namespace": "KDB", "object_type": "ProducerAuditRecord", "id": ref_id}


def _resource_key(resource_ref: Mapping[str, Any]) -> str:
    return "|".join(
        [
            str(resource_ref.get("namespace")),
            str(resource_ref.get("object_type")),
            str(resource_ref.get("id")),
        ]
    )


def _rights_only(previous: str, new: str, previous_rights: str, rights: str) -> bool:
    return previous == new == "PUBLISHED" and previous_rights == "ADMITTED" and rights in DENIED_RIGHTS


def _unchanged(previous: str, new: str, previous_rights: str, rights: str) -> bool:
    return previous == new and previous_rights == rights


def _rights_restoration(previous_rights: str, rights: str) -> bool:
    return previous_rights in DENIED_RIGHTS and rights not in DENIED_RIGHTS


def _transition_ok(previous: str, new: str, previous_rights: str, rights: str) -> bool:
    if previous == "WITHDRAWN" and new != "WITHDRAWN":
        return False
    if _rights_restoration(previous_rights, rights):
        return False
    if _rights_only(previous, new, previous_rights, rights):
        return True
    if previous_rights in DENIED_RIGHTS and rights in DENIED_RIGHTS:
        return previous == new or (previous, new) in REGISTERED_TRANSITIONS
    return (previous, new) in REGISTERED_TRANSITIONS


def _replacement_guard(
    new_state: str,
    replacement: Mapping[str, str] | None,
    canonical_id: str,
    version_id: str,
) -> str | None:
    if new_state == "SUPERSEDED":
        if replacement is None:
            return "MISSING_REPLACEMENT_REF"
        if replacement["id"] != canonical_id:
            return "REPLACEMENT_OBJECT_MISMATCH"
        if replacement["version_id"] == version_id:
            return "REPLACEMENT_SAME_VERSION"
        return None
    if replacement is not None:
        return "UNEXPECTED_REPLACEMENT_REF"
    return None


def _disposition(new_state: str, rights_state: str) -> tuple[str, str]:
    if rights_state in {"REVOKED", "RIGHTS_RESTRICTED"}:
        return "BLOCKED", "RIGHTS_RESTRICTED" if rights_state == "RIGHTS_RESTRICTED" else "REVOKED_SOURCE"
    if new_state == "REVALIDATION_REQUIRED":
        return "REVIEW_REQUIRED", "REVALIDATION_REQUIRED"
    if new_state == "SUPERSEDED":
        return "STALE_REVIEW_REQUIRED", "SUPERSEDED"
    if new_state == "WITHDRAWN":
        return "BLOCKED", "WITHDRAWN"
    return "BLOCKED", "UNREGISTERED_TRANSITION"


def _eligibility_code(chain: Mapping[str, Any] | None) -> str | None:
    if chain is None:
        return None
    try:
        evaluate_lifecycle_read_eligibility(chain)
    except LifecycleError as exc:
        return exc.code
    return "READ_ELIGIBLE_OFFLINE_ONLY"


def _expected_eligibility(new_state: str, rights_state: str, unchanged: bool) -> str:
    if unchanged and rights_state == "ADMITTED" and new_state == "PUBLISHED":
        return "READ_ELIGIBLE_OFFLINE_ONLY"
    if rights_state == "REVOKED":
        return "REVOKED_SOURCE"
    if rights_state == "RIGHTS_RESTRICTED":
        return "SOURCE_RIGHTS_NOT_ADMITTED"
    if new_state in {"REVALIDATION_REQUIRED", "SUPERSEDED", "WITHDRAWN"}:
        return new_state
    return "UNREGISTERED_TRANSITION"


def _base_pack() -> dict[str, Any]:
    return {
        "packet": PACKET,
        "contract": CONTRACT,
        "schema_id": SCHEMA_ID,
        "kind": KIND_PACK,
        "event_family": EVENT_FAMILY,
        "event_family_name": EVENT_FAMILY_NAME,
        "contract_family": CONTRACT_FAMILY,
        "internal_only": True,
        "test_only": True,
        "final_authority": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "snapshot_authority": "SNAPSHOT_UNTRUSTED",
        "outbox": "NOT_EMITTED",
        "publication": "NOT_PUBLISHED",
        "db_write": "NOT_ADMITTED",
        "consumer_write": "NOT_ADMITTED",
        "replacement_issued": False,
        "auto_rebind": False,
        "hosted_verified": False,
        "deny_code": None,
        "event_count": 0,
        "omitted_count": 0,
        "events": [],
        "omitted": [],
        "resource_watermarks": [],
        "consumer_effects": [],
        "mapping_gap": MAPPING_GAP,
    }


def _base_receipt() -> dict[str, Any]:
    return {
        "packet": PACKET,
        "contract": CONTRACT,
        "schema_id": SCHEMA_ID,
        "kind": KIND_ORACLE,
        "internal_only": True,
        "test_only": True,
        "final_authority": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "snapshot_authority": "SNAPSHOT_UNTRUSTED",
        "outbox": "NOT_EMITTED",
        "consumer_write": "NOT_ADMITTED",
        "auto_rebind": False,
        "hosted_verified": False,
        "deny_code": None,
        "record_count": 0,
        "records": [],
    }


def _seal_pack(report: dict[str, Any]) -> dict[str, Any]:
    report["pack_sha256"] = _sha(report, "pack_sha256")
    return report


def _seal_receipt(report: dict[str, Any]) -> dict[str, Any]:
    report["receipt_sha256"] = _sha(report, "receipt_sha256")
    return report


def _denial_pack(code: str) -> dict[str, Any]:
    report = _base_pack()
    report["deny_code"] = code
    return _seal_pack(report)


def _denial_receipt(code: str) -> dict[str, Any]:
    report = _base_receipt()
    report["deny_code"] = code
    return _seal_receipt(report)


def _assert_clean(blob: str) -> str | None:
    for needle in FORBIDDEN_SUBSTRINGS:
        if needle in blob:
            return "PAYLOAD_LEAK"
    if "canonical_snapshot" in blob or "external_locator" in blob or "rights_basis" in blob:
        return "PAYLOAD_LEAK"
    return None


def _parse_replacement(value: Any) -> dict[str, str] | None | str:
    if value is None:
        return None
    parsed = _exact_canonical(value)
    if parsed is None:
        return "INVALID_REPLACEMENT_REF"
    return parsed


def _parse_evidence(value: Any) -> list[dict[str, str]] | str:
    if not isinstance(value, list) or len(value) > 4:
        return "INVALID_EVIDENCE_REFS"
    refs: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in value:
        parsed = _audit_ref(item)
        if parsed is None:
            return "INVALID_EVIDENCE_REFS"
        if parsed["id"] in seen:
            return "DUPLICATE_EVIDENCE_REF"
        seen.add(parsed["id"])
        refs.append(parsed)
    return refs


def _parse_reason_codes(value: Any) -> list[str] | str:
    if not isinstance(value, list) or len(value) > 8:
        return "INVALID_REASON_CODES"
    codes: list[str] = []
    for item in value:
        text = _need_token(item)
        if text is None:
            return "INVALID_REASON_CODES"
        codes.append(text)
    return codes


def _parse_resource(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None:
        return "INVALID_RESOURCE"
    extra = _forbid_extra(item, RESOURCE_KEYS, "UNEXPECTED_INPUT_KEY")
    if extra:
        return extra
    resource_id = _need_token(item.get("resource_id"))
    lane = item.get("owner_lane")
    try:
        tenant = require_tenant_scope(item.get("tenant_scope"), FIXTURE_TENANT)
    except TenantScopeError as exc:
        return exc.code
    protocol_id = _need_uuid(item.get("protocol_id"))
    version_id = _need_uuid(item.get("protocol_version_id"))
    baseline = _need_int(item.get("baseline_revision"))
    previous = item.get("previous_state")
    new_state = item.get("new_state")
    previous_rights = item.get("previous_rights_state")
    rights = item.get("rights_state")
    safety = item.get("safety_state")
    policy = _need_token(item.get("policy_version"))
    reasons = _parse_reason_codes(item.get("reason_codes"))
    occurred = _need_instant(item.get("occurred_at"))
    emitted = _need_instant(item.get("emitted_at"))
    effective = _need_instant(item.get("effective_at"))
    correlation = _need_uuid(item.get("correlation_id"))
    sensitivity = item.get("sensitivity_class")
    event_id = item.get("event_id")
    binding = item.get("lc01_binding_id")
    chain = item.get("chain")
    if isinstance(reasons, str):
        return reasons
    if None in (
        resource_id,
        protocol_id,
        version_id,
        baseline,
        policy,
        occurred,
        emitted,
        effective,
        correlation,
    ):
        return "INVALID_RESOURCE"
    if lane not in LANES or previous not in STATES or new_state not in STATES:
        return "INVALID_RESOURCE"
    if previous_rights not in RIGHTS or rights not in RIGHTS or safety != "CLEAR":
        return "INVALID_RESOURCE"
    if sensitivity not in SENSITIVITY:
        return "INVALID_RESOURCE"
    if event_id is not None and _need_uuid(event_id) is None:
        return "INVALID_EVENT_ID"
    if binding is not None and _need_token(binding) is None:
        return "INVALID_RESOURCE"
    if not isinstance(chain, dict):
        return "MISSING_CHAIN"
    replacement = _parse_replacement(item.get("replacement_ref"))
    if isinstance(replacement, str):
        return replacement
    evidence = _parse_evidence(item.get("evidence_refs"))
    if isinstance(evidence, str):
        return evidence
    return {
        "resource_id": resource_id,
        "owner_lane": lane,
        "tenant_scope": tenant,
        "protocol_id": protocol_id,
        "protocol_version_id": version_id,
        "baseline_revision": baseline,
        "previous_state": previous,
        "new_state": new_state,
        "previous_rights_state": previous_rights,
        "rights_state": rights,
        "safety_state": safety,
        "policy_version": policy,
        "reason_codes": reasons,
        "occurred_at": occurred,
        "emitted_at": emitted,
        "effective_at": effective,
        "event_id": event_id,
        "correlation_id": correlation,
        "sensitivity_class": sensitivity,
        "replacement_ref": replacement,
        "evidence_refs": evidence,
        "lc01_binding_id": binding,
        "chain": chain,
    }


def _build_event(resource: Mapping[str, Any]) -> dict[str, Any]:
    version_id = resource["protocol_version_id"]
    payload: dict[str, Any] = {
        "canonical_ref": {
            "namespace": "KDB",
            "object_type": "CanonicalKnowledgeItem",
            "id": resource["protocol_id"],
            "version_id": version_id,
        },
        "previous_state": resource["previous_state"],
        "new_state": resource["new_state"],
        "effective_at": resource["effective_at"],
        "lifecycle_revision": resource["baseline_revision"] + 1,
        "reason_codes": list(resource["reason_codes"]),
        "rights_state": resource["rights_state"],
        "safety_state": resource["safety_state"],
        "policy_version": resource["policy_version"],
        "evidence_refs": deepcopy(resource["evidence_refs"]),
    }
    if resource["replacement_ref"] is not None:
        payload["replacement_ref"] = deepcopy(resource["replacement_ref"])
    return {
        "event_id": resource["event_id"],
        "event_type": EVENT_FAMILY,
        "schema_version": "1.0",
        "producer": "KDB",
        "producer_namespace": "KDB",
        "occurred_at": resource["occurred_at"],
        "emitted_at": resource["emitted_at"],
        "correlation_id": resource["correlation_id"],
        "sensitivity_class": resource["sensitivity_class"],
        "tenant_scope": resource["tenant_scope"],
        "resource_ref": _resource_ref(version_id),
        "aggregate_revision": resource["baseline_revision"] + 1,
        "payload": payload,
    }


def _bind_chain(resource: Mapping[str, Any]) -> str | None:
    chain = resource.get("chain")
    if not isinstance(chain, dict):
        return "MISSING_CHAIN"
    protocol = chain.get("protocol")
    version = chain.get("protocol_version")
    if not isinstance(protocol, dict) or not isinstance(version, dict):
        return "MISSING_CHAIN"
    if protocol.get("protocol_id") != resource["protocol_id"]:
        return "CHAIN_PROTOCOL_MISMATCH"
    if version.get("protocol_id") != resource["protocol_id"]:
        return "CHAIN_PROTOCOL_MISMATCH"
    if version.get("protocol_version_id") != resource["protocol_version_id"]:
        return "CHAIN_VERSION_MISMATCH"
    for key in ("source", "source_version", "candidate_revision"):
        record = chain.get(key)
        if not isinstance(record, dict):
            return "MISSING_CHAIN"
        try:
            require_tenant_scope(record.get("tenant_scope"), FIXTURE_TENANT)
        except TenantScopeError as exc:
            return exc.code
    unchanged = _unchanged(
        resource["previous_state"],
        resource["new_state"],
        resource["previous_rights_state"],
        resource["rights_state"],
    )
    eligibility = _eligibility_code(chain)
    expected = _expected_eligibility(resource["new_state"], resource["rights_state"], unchanged)
    if eligibility != expected:
        return "INCOHERENT_CHAIN"
    return None


def evaluate_signal_pack(payload: Mapping[str, Any]) -> dict[str, Any]:
    raw = _need_dict(payload)
    if raw is None:
        return _denial_pack("INVALID_ENVELOPE")
    extra = _forbid_extra(raw, ENVELOPE_KEYS, "UNEXPECTED_INPUT_KEY")
    if extra:
        return _denial_pack(extra)
    if raw.get("contract") != CONTRACT:
        return _denial_pack("INVALID_CONTRACT")
    try:
        expected = require_tenant_scope(raw.get("expected_tenant_scope"))
    except TenantScopeError as exc:
        return _denial_pack(exc.code)
    if expected != FIXTURE_TENANT:
        return _denial_pack("TENANT_SCOPE_MISMATCH")
    resources_raw = raw.get("resources")
    if not isinstance(resources_raw, list):
        return _denial_pack("INVALID_ENVELOPE")
    if len(resources_raw) > MAX_RESOURCES:
        return _denial_pack("TOO_MANY_RESOURCES")

    resources: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    seen_versions: set[str] = set()
    seen_events: set[str] = set()
    for item in resources_raw:
        parsed = _parse_resource(item)
        if isinstance(parsed, str):
            return _denial_pack(parsed)
        if parsed["resource_id"] in seen_ids or parsed["protocol_version_id"] in seen_versions:
            return _denial_pack("DUPLICATE_RESOURCE")
        seen_ids.add(parsed["resource_id"])
        seen_versions.add(parsed["protocol_version_id"])
        if parsed["event_id"] is not None:
            if parsed["event_id"] in seen_events:
                return _denial_pack("DUPLICATE_EVENT_ID")
            seen_events.add(parsed["event_id"])
        resources.append(parsed)

    events: list[dict[str, Any]] = []
    omitted: list[dict[str, Any]] = []
    watermarks: list[dict[str, Any]] = []
    effects: list[dict[str, Any]] = []
    for resource in resources:
        canonical_ref = {
            "namespace": "KDB",
            "object_type": "CanonicalKnowledgeItem",
            "id": resource["protocol_id"],
            "version_id": resource["protocol_version_id"],
        }
        watermarks.append(
            {
                "resource_ref": _resource_ref(resource["protocol_version_id"]),
                "canonical_ref": canonical_ref,
                "baseline_revision": resource["baseline_revision"],
                "previous_state": resource["previous_state"],
                "rights_state": resource["previous_rights_state"],
            }
        )
        bind = _bind_chain(resource)
        if bind is not None:
            return _denial_pack(bind)
        unchanged = _unchanged(
            resource["previous_state"],
            resource["new_state"],
            resource["previous_rights_state"],
            resource["rights_state"],
        )
        if _rights_restoration(resource["previous_rights_state"], resource["rights_state"]):
            return _denial_pack("RIGHTS_RESTORATION_DENIED")
        if unchanged:
            if resource["event_id"] is not None or resource["replacement_ref"] is not None:
                return _denial_pack("UNCHANGED_EVENT_FORBIDDEN")
            omitted.append(
                {
                    "canonical_ref": canonical_ref,
                    "protocol_version_id": resource["protocol_version_id"],
                    "previous_state": resource["previous_state"],
                    "new_state": resource["new_state"],
                    "omit_reason": "UNCHANGED_NO_EVENT",
                }
            )
            continue
        if not _transition_ok(
            resource["previous_state"],
            resource["new_state"],
            resource["previous_rights_state"],
            resource["rights_state"],
        ):
            return _denial_pack("UNREGISTERED_TRANSITION")
        if resource["event_id"] is None:
            return _denial_pack("MISSING_EVENT_ID")
        replacement_code = _replacement_guard(
            resource["new_state"],
            resource["replacement_ref"],
            resource["protocol_id"],
            resource["protocol_version_id"],
        )
        if replacement_code is not None:
            return _denial_pack(replacement_code)
        event = _build_event(resource)
        events.append(event)
        disposition, reason = _disposition(resource["new_state"], resource["rights_state"])
        effects.append(
            {
                "event_id": event["event_id"],
                "owner_lane": resource["owner_lane"],
                "protocol_id": resource["protocol_id"],
                "protocol_version_id": resource["protocol_version_id"],
                "disposition": disposition,
                "reason_code": reason,
                "replacement_ref": deepcopy(resource["replacement_ref"]),
                "auto_rebind": False,
                "consumer_write": "NOT_ADMITTED",
            }
        )

    events.sort(key=lambda item: (item["resource_ref"]["id"], item["aggregate_revision"], item["event_id"]))
    omitted.sort(key=lambda item: item["protocol_version_id"])
    watermarks.sort(key=lambda item: item["resource_ref"]["id"])
    effects.sort(key=lambda item: item["event_id"])
    report = _base_pack()
    report["events"] = events
    report["omitted"] = omitted
    report["resource_watermarks"] = watermarks
    report["consumer_effects"] = effects
    report["event_count"] = len(events)
    report["omitted_count"] = len(omitted)
    leak = _assert_clean(_canonical(report))
    if leak:
        return _denial_pack(leak)
    return _seal_pack(report)


def _schema_major(value: Any) -> int | None:
    text = _need_str(value)
    if text is None:
        return None
    match = re.fullmatch(SCHEMA_RE, text)
    if match is None:
        return None
    return int(match.group(1))


def _fact(event: Mapping[str, Any]) -> str:
    return _canonical(
        {
            "event_type": event.get("event_type"),
            "producer": event.get("producer"),
            "producer_namespace": event.get("producer_namespace"),
            "occurred_at": event.get("occurred_at"),
            "correlation_id": event.get("correlation_id"),
            "sensitivity_class": event.get("sensitivity_class"),
            "tenant_scope": event.get("tenant_scope"),
            "resource_ref": event.get("resource_ref"),
            "aggregate_revision": event.get("aggregate_revision"),
            "payload": event.get("payload"),
        }
    )


def _oracle_record(
    *,
    event_id: str | None,
    outcome: str,
    reason_code: str,
    resource_id: str | None,
    aggregate_revision: int | None,
    consumer_disposition: str | None,
) -> dict[str, Any]:
    return {
        "producer_namespace": "KDB",
        "event_id": event_id,
        "outcome": outcome,
        "reason_code": reason_code,
        "resource_id": resource_id,
        "aggregate_revision": aggregate_revision,
        "consumer_disposition": consumer_disposition,
        "auto_rebind": False,
        "consumer_write": "NOT_ADMITTED",
        "payload_included": False,
    }


def _validate_event(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None:
        return "MALFORMED_EVENT"
    extra = _forbid_extra(item, EVENT_KEYS, "MALFORMED_EVENT")
    if extra:
        return extra
    event_id = _need_uuid(item.get("event_id"))
    event_type = item.get("event_type")
    major = _schema_major(item.get("schema_version"))
    producer = item.get("producer")
    namespace = item.get("producer_namespace")
    occurred = _need_instant(item.get("occurred_at"))
    emitted = _need_instant(item.get("emitted_at"))
    correlation = _need_uuid(item.get("correlation_id"))
    sensitivity = item.get("sensitivity_class")
    try:
        tenant = require_tenant_scope(item.get("tenant_scope"), FIXTURE_TENANT)
    except TenantScopeError as exc:
        return exc.code
    resource = _need_dict(item.get("resource_ref"))
    revision = _need_int(item.get("aggregate_revision"))
    payload = _need_dict(item.get("payload"))
    if None in (event_id, occurred, emitted, correlation, resource, revision, payload, major):
        return "MALFORMED_EVENT"
    if extra_res := _forbid_extra(resource, REF_KEYS, "MALFORMED_EVENT"):
        return extra_res
    if resource.get("namespace") != "KDB" or resource.get("object_type") != "CanonicalKnowledgeVersion":
        return "MALFORMED_EVENT"
    version_id = _need_uuid(resource.get("id"))
    if version_id is None:
        return "MALFORMED_EVENT"
    if extra_pay := _forbid_extra(payload, PAYLOAD_KEYS, "MALFORMED_EVENT"):
        return extra_pay
    canonical = _exact_canonical(payload.get("canonical_ref"))
    previous = payload.get("previous_state")
    new_state = payload.get("new_state")
    effective = _need_instant(payload.get("effective_at"))
    life_rev = _need_int(payload.get("lifecycle_revision"))
    reasons = _parse_reason_codes(payload.get("reason_codes"))
    rights = payload.get("rights_state")
    safety = payload.get("safety_state")
    policy = _need_token(payload.get("policy_version"))
    if isinstance(reasons, str):
        return reasons
    if None in (canonical, effective, life_rev, policy):
        return "MALFORMED_EVENT"
    if previous not in STATES or new_state not in STATES or rights not in RIGHTS or safety != "CLEAR":
        return "MALFORMED_EVENT"
    replacement = payload.get("replacement_ref")
    parsed_replacement: dict[str, str] | None
    if replacement is None:
        parsed_replacement = None
    else:
        parsed_replacement = _exact_canonical(replacement)
        if parsed_replacement is None:
            return "MALFORMED_EVENT"
    evidence = _parse_evidence(payload.get("evidence_refs"))
    if isinstance(evidence, str):
        return evidence
    if event_type != EVENT_FAMILY:
        return "UNKNOWN_EVENT_TYPE"
    if producer != "KDB" or namespace != "KDB":
        return "UNKNOWN_PRODUCER"
    if sensitivity not in SENSITIVITY:
        return "MALFORMED_EVENT"
    if tenant != FIXTURE_TENANT:
        return "CROSS_TENANT"
    return {
        "event_id": event_id,
        "event_type": event_type,
        "schema_version": item.get("schema_version"),
        "schema_major": major,
        "producer": producer,
        "producer_namespace": namespace,
        "occurred_at": occurred,
        "emitted_at": emitted,
        "correlation_id": correlation,
        "sensitivity_class": sensitivity,
        "tenant_scope": tenant,
        "resource_ref": {"namespace": "KDB", "object_type": "CanonicalKnowledgeVersion", "id": version_id},
        "aggregate_revision": revision,
        "payload": {
            "canonical_ref": canonical,
            "previous_state": previous,
            "new_state": new_state,
            "effective_at": effective,
            "lifecycle_revision": life_rev,
            "reason_codes": reasons,
            "rights_state": rights,
            "safety_state": safety,
            "policy_version": policy,
            **({"replacement_ref": parsed_replacement} if parsed_replacement is not None else {}),
            "evidence_refs": evidence,
        },
    }


def _validate_watermark(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None:
        return "INVALID_WATERMARK"
    extra = _forbid_extra(
        item,
        frozenset({"resource_ref", "canonical_ref", "baseline_revision", "previous_state", "rights_state"}),
        "INVALID_WATERMARK",
    )
    if extra:
        return extra
    resource = _need_dict(item.get("resource_ref"))
    canonical = _exact_canonical(item.get("canonical_ref"))
    baseline = _need_int(item.get("baseline_revision"))
    previous = item.get("previous_state")
    rights = item.get("rights_state")
    if resource is None or canonical is None or baseline is None:
        return "INVALID_WATERMARK"
    if extra_res := _forbid_extra(resource, REF_KEYS, "INVALID_WATERMARK"):
        return extra_res
    version_id = _need_uuid(resource.get("id"))
    if version_id is None or resource.get("namespace") != "KDB":
        return "INVALID_WATERMARK"
    if resource.get("object_type") != "CanonicalKnowledgeVersion":
        return "INVALID_WATERMARK"
    if previous not in STATES or rights not in RIGHTS:
        return "INVALID_WATERMARK"
    if canonical["version_id"] != version_id:
        return "VERSION_MISMATCH"
    return {
        "resource_ref": {"namespace": "KDB", "object_type": "CanonicalKnowledgeVersion", "id": version_id},
        "canonical_ref": canonical,
        "baseline_revision": baseline,
        "previous_state": previous,
        "rights_state": rights,
    }


def _validate_reconciliation(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None:
        return "INVALID_RECONCILIATION"
    allowed = frozenset(
        {
            "kind",
            "producer_namespace",
            "resource_ref",
            "canonical_ref",
            "from_revision",
            "to_revision",
            "previous_state",
            "rights_state",
            "reason_codes",
        }
    )
    extra = _forbid_extra(item, allowed, "INVALID_RECONCILIATION")
    if extra:
        return extra
    if item.get("kind") != "SYNTHETIC_RECONCILIATION_RECEIPT":
        return "INVALID_RECONCILIATION"
    if item.get("producer_namespace") != "KDB":
        return "UNKNOWN_PRODUCER"
    resource = _need_dict(item.get("resource_ref"))
    if resource is None:
        return "INVALID_RECONCILIATION"
    if extra_res := _forbid_extra(resource, REF_KEYS, "INVALID_RECONCILIATION"):
        return extra_res
    if resource.get("namespace") != "KDB":
        return "FOREIGN_NAMESPACE"
    version_id = _need_uuid(resource.get("id"))
    if version_id is None or resource.get("object_type") != "CanonicalKnowledgeVersion":
        return "INVALID_RECONCILIATION"
    canonical = _exact_canonical(item.get("canonical_ref"))
    previous = item.get("previous_state")
    rights = item.get("rights_state")
    from_rev = _need_int(item.get("from_revision"))
    to_rev = _need_int(item.get("to_revision"))
    reasons = _parse_reason_codes(item.get("reason_codes"))
    if (
        canonical is None
        or isinstance(reasons, str)
        or from_rev is None
        or to_rev is None
        or to_rev <= from_rev
        or previous not in STATES
        or rights not in RIGHTS
    ):
        return "INVALID_RECONCILIATION"
    if canonical["version_id"] != version_id:
        return "RECONCILIATION_PIN_MISMATCH"
    return {
        "kind": "SYNTHETIC_RECONCILIATION_RECEIPT",
        "producer_namespace": "KDB",
        "resource_ref": {"namespace": "KDB", "object_type": "CanonicalKnowledgeVersion", "id": version_id},
        "canonical_ref": canonical,
        "from_revision": from_rev,
        "to_revision": to_rev,
        "previous_state": previous,
        "rights_state": rights,
        "reason_codes": reasons,
    }


def replay_oracle(
    events: list[Any],
    *,
    watermarks: list[Any] | None = None,
    reconciliation_receipts: list[Any] | None = None,
) -> dict[str, Any]:
    if not isinstance(events, list) or len(events) > MAX_EVENTS:
        return _denial_receipt("TOO_MANY_EVENTS" if isinstance(events, list) else "INVALID_EVENTS")
    if watermarks is not None and (not isinstance(watermarks, list) or len(watermarks) > MAX_RESOURCES):
        return _denial_receipt("INVALID_WATERMARK")
    if reconciliation_receipts is not None and (
        not isinstance(reconciliation_receipts, list) or len(reconciliation_receipts) > MAX_RECORDS
    ):
        return _denial_receipt("INVALID_RECONCILIATION")

    state: dict[str, dict[str, Any]] = {}
    for raw in watermarks or []:
        parsed = _validate_watermark(raw)
        if isinstance(parsed, str):
            return _denial_receipt(parsed)
        key = _resource_key(parsed["resource_ref"])
        if key in state:
            return _denial_receipt("DUPLICATE_WATERMARK")
        state[key] = {
            "revision": parsed["baseline_revision"],
            "lifecycle": parsed["previous_state"],
            "rights": parsed["rights_state"],
            "fact": None,
            "version_id": parsed["resource_ref"]["id"],
            "canonical_id": parsed["canonical_ref"]["id"],
        }

    records: list[dict[str, Any]] = []
    seen: dict[tuple[str, str], str] = {}
    applied: set[tuple[str, str]] = set()
    quarantined: set[tuple[str, str]] = set()
    unsupported: set[tuple[str, str]] = set()

    for raw in reconciliation_receipts or []:
        parsed = _validate_reconciliation(raw)
        if isinstance(parsed, str):
            return _denial_receipt(parsed)
        key = _resource_key(parsed["resource_ref"])
        current = state.get(key)
        resource_id = parsed["resource_ref"]["id"]
        if current is None or current["revision"] != parsed["from_revision"]:
            records.append(
                _oracle_record(
                    event_id=None,
                    outcome="REJECTED",
                    reason_code="RECONCILIATION_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["to_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if (
            parsed["canonical_ref"]["id"] != current["canonical_id"]
            or parsed["canonical_ref"]["version_id"] != current["version_id"]
        ):
            records.append(
                _oracle_record(
                    event_id=None,
                    outcome="REJECTED",
                    reason_code="RECONCILIATION_PIN_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["to_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if parsed["previous_state"] != current["lifecycle"] or parsed["rights_state"] != current["rights"]:
            records.append(
                _oracle_record(
                    event_id=None,
                    outcome="REJECTED",
                    reason_code="RECONCILIATION_STATE_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["to_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if _rights_restoration(current["rights"], parsed["rights_state"]):
            records.append(
                _oracle_record(
                    event_id=None,
                    outcome="REJECTED",
                    reason_code="RIGHTS_RESTORATION_DENIED",
                    resource_id=resource_id,
                    aggregate_revision=parsed["to_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        current["revision"] = parsed["to_revision"] - 1
        records.append(
            _oracle_record(
                event_id=None,
                outcome="RECONCILED",
                reason_code="SYNTHETIC_RECONCILIATION_RECEIPT",
                resource_id=resource_id,
                aggregate_revision=parsed["to_revision"] - 1,
                consumer_disposition=None,
            )
        )

    for raw in events:
        parsed = _validate_event(raw)
        if isinstance(parsed, str):
            records.append(
                _oracle_record(
                    event_id=_need_uuid(raw.get("event_id")) if isinstance(raw, dict) else None,
                    outcome="REJECTED",
                    reason_code=parsed,
                    resource_id=None,
                    aggregate_revision=_need_int(raw.get("aggregate_revision")) if isinstance(raw, dict) else None,
                    consumer_disposition=None,
                )
            )
            continue
        identity = (parsed["producer_namespace"], parsed["event_id"])
        resource_id = parsed["resource_ref"]["id"]
        key = _resource_key(parsed["resource_ref"])
        fact = _fact(parsed)
        if identity in quarantined:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="QUARANTINE",
                    reason_code="QUARANTINED_IDENTITY",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if identity in unsupported or parsed["schema_major"] != SCHEMA_MAJOR:
            unsupported.add(identity)
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="UNSUPPORTED",
                    reason_code="UNSUPPORTED_SCHEMA_MAJOR",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if identity in seen:
            if seen[identity] != fact:
                quarantined.add(identity)
                records.append(
                    _oracle_record(
                        event_id=parsed["event_id"],
                        outcome="QUARANTINE",
                        reason_code="CONFLICTING_SOURCE_FACT",
                        resource_id=resource_id,
                        aggregate_revision=parsed["aggregate_revision"],
                        consumer_disposition=None,
                    )
                )
                continue
            if identity in applied:
                records.append(
                    _oracle_record(
                        event_id=parsed["event_id"],
                        outcome="DUPLICATE_NO_EFFECT",
                        reason_code="DUPLICATE_NO_EFFECT",
                        resource_id=resource_id,
                        aggregate_revision=parsed["aggregate_revision"],
                        consumer_disposition=None,
                    )
                )
                continue
        else:
            seen[identity] = fact
        payload = parsed["payload"]
        if payload["canonical_ref"]["version_id"] != resource_id:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="VERSION_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if payload["lifecycle_revision"] != parsed["aggregate_revision"]:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="REVISION_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        replacement_code = _replacement_guard(
            payload["new_state"],
            payload.get("replacement_ref"),
            payload["canonical_ref"]["id"],
            resource_id,
        )
        if replacement_code is not None:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code=replacement_code,
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        current = state.get(key)
        if current is None:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="RECONCILIATION_REQUIRED",
                    reason_code="MISSING_WATERMARK",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        if payload["canonical_ref"]["id"] != current["canonical_id"]:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="VERSION_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=parsed["aggregate_revision"],
                    consumer_disposition=None,
                )
            )
            continue
        expected = current["revision"] + 1
        revision = parsed["aggregate_revision"]
        if revision == current["revision"] and current["fact"] is not None:
            if current["fact"] == fact:
                records.append(
                    _oracle_record(
                        event_id=parsed["event_id"],
                        outcome="DUPLICATE_NO_EFFECT",
                        reason_code="EQUAL_REVISION_SAME_FACT",
                        resource_id=resource_id,
                        aggregate_revision=revision,
                        consumer_disposition=None,
                    )
                )
            else:
                records.append(
                    _oracle_record(
                        event_id=parsed["event_id"],
                        outcome="QUARANTINE",
                        reason_code="EQUAL_REVISION_CONFLICTING_FACT",
                        resource_id=resource_id,
                        aggregate_revision=revision,
                        consumer_disposition=None,
                    )
                )
            continue
        if revision < expected:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="STALE_NO_ROLLBACK",
                    reason_code="STALE_NO_ROLLBACK",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        if revision > expected:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="RECONCILIATION_REQUIRED",
                    reason_code="REVISION_GAP",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        if payload["previous_state"] != current["lifecycle"]:
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="PRIOR_STATE_MISMATCH",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        if _rights_restoration(current["rights"], payload["rights_state"]):
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="RIGHTS_RESTORATION_DENIED",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        if current["lifecycle"] == "WITHDRAWN" and payload["new_state"] != "WITHDRAWN":
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="WITHDRAWN_TERMINAL",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        if not _transition_ok(
            payload["previous_state"],
            payload["new_state"],
            current["rights"],
            payload["rights_state"],
        ):
            records.append(
                _oracle_record(
                    event_id=parsed["event_id"],
                    outcome="REJECTED",
                    reason_code="UNREGISTERED_TRANSITION",
                    resource_id=resource_id,
                    aggregate_revision=revision,
                    consumer_disposition=None,
                )
            )
            continue
        disposition, reason = _disposition(payload["new_state"], payload["rights_state"])
        current["revision"] = revision
        current["lifecycle"] = payload["new_state"]
        current["rights"] = payload["rights_state"]
        current["fact"] = fact
        applied.add(identity)
        records.append(
            _oracle_record(
                event_id=parsed["event_id"],
                outcome="APPLIED",
                reason_code=reason,
                resource_id=resource_id,
                aggregate_revision=revision,
                consumer_disposition=disposition,
            )
        )

    receipt = _base_receipt()
    receipt["records"] = records
    receipt["record_count"] = len(records)
    leak = _assert_clean(_canonical(receipt))
    if leak:
        return _denial_receipt(leak)
    return _seal_receipt(receipt)


def _validate_omitted_item(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None or set(item) != OMITTED_KEYS:
        return "INVALID_PACK"
    canonical = _exact_canonical(item.get("canonical_ref"))
    version_id = _need_uuid(item.get("protocol_version_id"))
    previous = item.get("previous_state")
    new_state = item.get("new_state")
    if canonical is None or version_id is None:
        return "INVALID_PACK"
    if previous not in STATES or new_state not in STATES:
        return "INVALID_PACK"
    if previous != new_state or item.get("omit_reason") != "UNCHANGED_NO_EVENT":
        return "INVALID_PACK"
    if canonical["version_id"] != version_id:
        return "INVALID_PACK"
    return {
        "canonical_ref": canonical,
        "protocol_version_id": version_id,
        "previous_state": previous,
        "new_state": new_state,
        "omit_reason": "UNCHANGED_NO_EVENT",
    }


def _validate_effect_item(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None or set(item) != EFFECT_KEYS:
        return "INVALID_PACK"
    event_id = _need_uuid(item.get("event_id"))
    protocol_id = _need_uuid(item.get("protocol_id"))
    protocol_version_id = _need_uuid(item.get("protocol_version_id"))
    reason = _need_token(item.get("reason_code"))
    if None in (event_id, protocol_id, protocol_version_id, reason):
        return "INVALID_PACK"
    if item.get("owner_lane") not in LANES or item.get("disposition") not in DISPOSITIONS:
        return "INVALID_PACK"
    if item.get("auto_rebind") is not False or item.get("consumer_write") != "NOT_ADMITTED":
        return "INVALID_PACK"
    replacement = item.get("replacement_ref")
    parsed_replacement: dict[str, str] | None
    if replacement is None:
        parsed_replacement = None
    else:
        parsed_replacement = _exact_canonical(replacement)
        if parsed_replacement is None:
            return "INVALID_PACK"
    return {
        "event_id": event_id,
        "owner_lane": item.get("owner_lane"),
        "protocol_id": protocol_id,
        "protocol_version_id": protocol_version_id,
        "disposition": item.get("disposition"),
        "reason_code": reason,
        "replacement_ref": parsed_replacement,
        "auto_rebind": False,
        "consumer_write": "NOT_ADMITTED",
    }


def replay_pack(pack: Mapping[str, Any]) -> dict[str, Any]:
    raw = _need_dict(pack)
    if raw is None:
        return _denial_receipt("INVALID_PACK")
    if set(raw) != PACK_WRAPPER_REQUIRED:
        return _denial_receipt("INVALID_PACK")
    baseline = _base_pack()
    for key, expected in baseline.items():
        if key in PACK_WRAPPER_VARIABLE:
            continue
        actual = raw.get(key)
        if type(expected) is bool:
            if actual is not expected:
                return _denial_receipt("INVALID_PACK")
        elif actual != expected:
            return _denial_receipt("INVALID_PACK")
    if raw.get("deny_code") is not None:
        return _denial_receipt("INVALID_PACK")
    events = raw.get("events")
    omitted = raw.get("omitted")
    watermarks = raw.get("resource_watermarks")
    effects = raw.get("consumer_effects")
    lists = (events, omitted, watermarks, effects)
    if any(type(item) is not list for item in lists):
        return _denial_receipt("INVALID_PACK")
    if any(len(item) > MAX_EVENTS for item in lists):
        return _denial_receipt("INVALID_PACK")
    event_count = raw.get("event_count")
    omitted_count = raw.get("omitted_count")
    if type(event_count) is not int or event_count != len(events):
        return _denial_receipt("INVALID_PACK")
    if type(omitted_count) is not int or omitted_count != len(omitted):
        return _denial_receipt("INVALID_PACK")
    if not 0 <= event_count <= MAX_EVENTS or not 0 <= omitted_count <= MAX_EVENTS:
        return _denial_receipt("INVALID_PACK")
    declared = raw.get("pack_sha256")
    if not isinstance(declared, str) or re.fullmatch(SHA256_HEX, declared) is None:
        return _denial_receipt("INVALID_PACK")
    if _sha(raw, "pack_sha256") != declared:
        return _denial_receipt("PACK_HASH_MISMATCH")
    parsed_events: list[dict[str, Any]] = []
    event_ids: list[str] = []
    event_resources: list[str] = []
    for item in events:
        parsed = _validate_event(item)
        if isinstance(parsed, str):
            return _denial_receipt("INVALID_PACK")
        if parsed["event_id"] in event_ids or parsed["resource_ref"]["id"] in event_resources:
            return _denial_receipt("INVALID_PACK")
        event_ids.append(parsed["event_id"])
        event_resources.append(parsed["resource_ref"]["id"])
        parsed_events.append(parsed)
    omitted_ids: list[str] = []
    for item in omitted:
        parsed = _validate_omitted_item(item)
        if isinstance(parsed, str):
            return _denial_receipt("INVALID_PACK")
        version_id = parsed["protocol_version_id"]
        if version_id in omitted_ids or version_id in event_resources:
            return _denial_receipt("INVALID_PACK")
        omitted_ids.append(version_id)
    mark_ids: list[str] = []
    for item in watermarks:
        parsed = _validate_watermark(item)
        if isinstance(parsed, str):
            return _denial_receipt("INVALID_PACK")
        resource_id = parsed["resource_ref"]["id"]
        if resource_id in mark_ids:
            return _denial_receipt("INVALID_PACK")
        mark_ids.append(resource_id)
    if set(mark_ids) != set(event_resources) | set(omitted_ids):
        return _denial_receipt("INVALID_PACK")
    effect_ids: list[str] = []
    for item in effects:
        parsed = _validate_effect_item(item)
        if isinstance(parsed, str):
            return _denial_receipt("INVALID_PACK")
        if parsed["event_id"] in effect_ids or parsed["event_id"] not in event_ids:
            return _denial_receipt("INVALID_PACK")
        event = parsed_events[event_ids.index(parsed["event_id"])]
        if parsed["protocol_version_id"] != event["resource_ref"]["id"]:
            return _denial_receipt("INVALID_PACK")
        if parsed["protocol_id"] != event["payload"]["canonical_ref"]["id"]:
            return _denial_receipt("INVALID_PACK")
        effect_ids.append(parsed["event_id"])
    if set(effect_ids) != set(event_ids):
        return _denial_receipt("INVALID_PACK")
    return replay_oracle(events, watermarks=watermarks)


def _networkish(path: str) -> bool:
    lowered = path.lower()
    return lowered.startswith(("http://", "https://", "file:"))


def _safe_input_file(path: str | Path) -> Path:
    text_path = str(path)
    if _networkish(text_path) or "\x00" in text_path:
        _deny_parse("NETWORK_PATH_DENIED" if _networkish(text_path) else "PATH_ESCAPE_DENIED")
    location = Path(text_path)
    if location.is_symlink():
        _deny_parse("SYMLINK_DENIED")
    if not location.is_file():
        _deny_parse("MISSING_INPUT_FILE")
    resolved = location.resolve()
    try:
        resolved.relative_to(REPO_ROOT)
    except ValueError:
        _deny_parse("PATH_ESCAPE_DENIED")
    try:
        resolved.relative_to(FIXTURE_ROOT)
    except ValueError:
        _deny_parse("PATH_ESCAPE_DENIED")
    if resolved.is_symlink() or resolved.suffix != ".json" or ".." in Path(text_path).parts:
        _deny_parse("PATH_ESCAPE_DENIED")
    if resolved.stat().st_size > MAX_CHARS:
        _deny_parse("INPUT_TOO_LARGE")
    return resolved


def _reject_symlink_chain(path: Path) -> None:
    current = path
    while True:
        if current.is_symlink():
            _deny_parse("SYMLINK_DENIED")
        parent = current.parent
        if parent == current:
            return
        current = parent


def _safe_output_file(path: str | Path, *, expected_suffix: str) -> Path:
    text_path = str(path)
    if _networkish(text_path) or "\x00" in text_path:
        _deny_parse("NETWORK_PATH_DENIED" if _networkish(text_path) else "PATH_ESCAPE_DENIED")
    location = Path(text_path)
    if location.suffix != expected_suffix or ".." in location.parts:
        _deny_parse("PATH_ESCAPE_DENIED")
    _reject_symlink_chain(location)
    if location.exists() or location.is_symlink():
        _deny_parse("OUTPUT_EXISTS" if location.exists() and not location.is_symlink() else "SYMLINK_DENIED")
    resolved = location.resolve()
    scratch = SCRATCH_ROOT.resolve()
    try:
        resolved.relative_to(scratch)
    except ValueError:
        _deny_parse("PATH_ESCAPE_DENIED")
    if resolved == scratch:
        _deny_parse("PATH_ESCAPE_DENIED")
    _reject_symlink_chain(resolved)
    if not resolved.parent.is_dir() or resolved.parent.is_symlink():
        _deny_parse("PATH_ESCAPE_DENIED")
    if resolved.exists():
        _deny_parse("OUTPUT_EXISTS")
    return resolved


def _exclusive_write(path: Path, data: str) -> None:
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    fd = os.open(str(path), flags, 0o644)
    try:
        os.write(fd, data.encode("utf-8"))
    finally:
        os.close(fd)


def evaluate_signal_pack_file(path: str | Path) -> dict[str, Any]:
    location = _safe_input_file(path)
    try:
        text = location.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise SignalParseError("INVALID_UNICODE") from exc
    return evaluate_signal_pack(parse_signal_json(text))


def write_signal_outputs(pack: Mapping[str, Any], pack_out: str | Path, receipt_out: str | Path) -> dict[str, str]:
    pack_path = _safe_output_file(pack_out, expected_suffix=".json")
    receipt_path = _safe_output_file(receipt_out, expected_suffix=".json")
    if pack_path == receipt_path:
        _deny_parse("OUTPUT_PATH_CONFLICT")
    receipt = replay_pack(pack) if pack.get("deny_code") is None else _denial_receipt("INVALID_PACK")
    _exclusive_write(pack_path, json.dumps(pack, indent=2, sort_keys=True) + "\n")
    try:
        _exclusive_write(receipt_path, json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    except Exception:
        pack_path.unlink(missing_ok=True)
        raise
    return {"pack_out": str(pack_path), "receipt_out": str(receipt_path), "receipt_sha256": receipt["receipt_sha256"]}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Offline KDB EV-KDB-001 lifecycle signal pack. Never emits outbox or rebinds."
    )
    parser.add_argument("input_json", help="Repo-local LC02 fixture under tests/kdb/fixtures.")
    parser.add_argument("--pack-out", required=True, help="Scratch JSON pack path outside the worktree.")
    parser.add_argument("--receipt-out", required=True, help="Scratch JSON oracle receipt path.")
    args = parser.parse_args(argv)
    try:
        pack = evaluate_signal_pack_file(args.input_json)
        paths = write_signal_outputs(pack, args.pack_out, args.receipt_out)
    except SignalParseError as exc:
        error = {
            "final_authority": "NOT_ADMITTED",
            "execution": "NON_EXECUTABLE",
            "outbox": "NOT_EMITTED",
            "consumer_write": "NOT_ADMITTED",
            "parse_error": exc.code,
        }
        json.dump(error, sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INPUT
    except Exception:
        error = {
            "final_authority": "NOT_ADMITTED",
            "execution": "NON_EXECUTABLE",
            "outbox": "NOT_EMITTED",
            "consumer_write": "NOT_ADMITTED",
            "parse_error": "INTERNAL_FAIL_CLOSED",
        }
        json.dump(error, sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INTERNAL
    json.dump({**pack, "outputs": paths}, sys.stdout, indent=2, sort_keys=True)
    sys.stdout.write("\n")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
