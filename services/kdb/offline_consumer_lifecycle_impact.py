"""Offline consumer lifecycle impact projection. TEST_ONLY / NOT_ADMITTED.

Shows which bound ProtocolVersion pins in SOV or Arcava must be reviewed or
blocked after rights withdrawal, retraction, revalidation, or a version
change. KDB does not mutate consumer records, issue a replacement, or rebind.
A local positive row is UNCHANGED_TEST_ONLY, never ALLOW.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from copy import deepcopy
from pathlib import Path
from typing import Any, Mapping

from lifecycle_eligibility import EVENT_KEYS, LifecycleError, evaluate_lifecycle_read_eligibility
from tenant_scope import TenantScopeError, require_tenant_scope

PACKET = "KDB-LC01-OFFLINE-CONSUMER-LIFECYCLE-IMPACT-20261126-01"
CONTRACT = "kdb.lc01.consumer-impact.v1"
SCHEMA_ID = "kdb-internal://m01/offline_consumer_lifecycle_impact.schema.json"
KIND = "KDB_CONSUMER_LIFECYCLE_IMPACT_PREVIEW"
REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_ROOT = REPO_ROOT / "tests" / "kdb" / "fixtures"
SCRATCH_ROOT = Path("/Users/aydin/.agents/scratch/kdb-lc01-offline-consumer-lifecycle-impact-20261126")
FIXTURE_TENANT = "TENANT_SYNTH_A"

MAX_CHARS = 65536
MAX_NESTING = 16
MAX_INT_DIGITS = 18
MAX_BINDINGS = 32
MAX_CHAINS = 32

SHA256_HEX = r"^[0-9a-f]{64}$"
UUID_RE = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
TOKEN_RE = r"^[A-Za-z0-9._-]{1,64}$"
LANES = frozenset({"SOV", "ARCAVA"})
ALLOWED_PURPOSES = frozenset({"personal-plan-preview"})
ENVELOPE_KEYS = frozenset(
    {"contract", "expected_tenant_scope", "baseline", "current", "bindings"}
)
SNAPSHOT_KEYS = frozenset({"role", "chains"})
BINDING_KEYS = frozenset(
    {
        "binding_id",
        "owner_lane",
        "protocol_id",
        "protocol_version_id",
        "content_sha256",
        "owning_module_ref",
        "taxonomy_version_ref",
        "purpose",
        "tenant_scope",
        "chain_id",
    }
)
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
        "replacement_protocol_version_id",
        "auto_rebind",
    }
)
FORBIDDEN_REPORT_KEYS = frozenset(
    {
        "canonical_snapshot",
        "canonical_payload",
        "external_locator",
        "rights_basis",
        "rights_snapshot",
        "proposal_payload",
        "source_bytes",
        "locator",
        "evidence_span_refs",
    }
)
FORBIDDEN_SUBSTRINGS = ("synthetic://", "owner-authored-fixture", "KNOWLEDGE_INTAKE")
RIGHTS_REASON_RANK = ("REVOKED_SOURCE", "SOURCE_RIGHTS_NOT_ADMITTED")
BANNER = "TEST_ONLY / SNAPSHOT_UNTRUSTED / NON_EXECUTABLE / NOT_ADMITTED"
EXIT_OK = 0
EXIT_INTERNAL = 1
EXIT_INPUT = 2


class ImpactParseError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _deny_parse(code: str) -> None:
    raise ImpactParseError(code)


def _reject_constant(value: str) -> None:
    _deny_parse("NONCANONICAL_JSON")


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


def parse_impact_json(text: str) -> dict[str, Any]:
    if not isinstance(text, str) or text == "":
        _deny_parse("EMPTY_INPUT")
    if len(text) > MAX_CHARS:
        _deny_parse("INPUT_TOO_LARGE")
    try:
        payload = json.loads(
            text,
            object_pairs_hook=_no_duplicate_object,
            parse_int=_bounded_int,
            parse_constant=_reject_constant,
            strict=True,
        )
    except ImpactParseError:
        raise
    except json.JSONDecodeError as exc:
        raise ImpactParseError("MALFORMED_JSON") from exc
    except ValueError as exc:
        raise ImpactParseError("MALFORMED_JSON") from exc
    if not isinstance(payload, dict):
        _deny_parse("INVALID_INPUT")
    _nesting(payload)
    return payload


def _need_dict(value: Any) -> dict[str, Any] | None:
    if not isinstance(value, dict):
        return None
    return value


def _need_str(value: Any) -> str | None:
    if not isinstance(value, str) or value.strip() == "":
        return None
    return value


def _need_uuid(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(UUID_RE, text) is None:
        return None
    return text.lower()


def _need_sha(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(SHA256_HEX, text) is None:
        return None
    return text


def _need_token(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(TOKEN_RE, text) is None:
        return None
    return text


def _canonical_blob(report: Mapping[str, Any]) -> str:
    body = {key: value for key, value in report.items() if key != "report_sha256"}
    return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def _base_report() -> dict[str, Any]:
    return {
        "packet": PACKET,
        "contract": CONTRACT,
        "schema_id": SCHEMA_ID,
        "kind": KIND,
        "internal_only": True,
        "test_only": True,
        "final_authority": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "snapshot_authority": "SNAPSHOT_UNTRUSTED",
        "snapshot_order": "SNAPSHOT_ORDER_NOT_ATTESTED",
        "event_watermark": "EVENT_WATERMARK_UNKNOWN",
        "publication": "NOT_PUBLISHED",
        "db_write": "NOT_ADMITTED",
        "c04_human_decision": "NOT_WRITTEN",
        "c05_canonical_admission": "NOT_WRITTEN",
        "outbox": "NOT_EMITTED",
        "replacement_issued": False,
        "auto_rebind": False,
        "consumer_write": "NOT_ADMITTED",
        "hosted_verified": False,
        "deny_code": None,
        "row_count": 0,
        "unchanged_count": 0,
        "review_required_count": 0,
        "stale_review_required_count": 0,
        "blocked_count": 0,
        "abstain_count": 0,
        "rows": [],
    }


def _contains_forbidden_keys(value: Any) -> bool:
    if isinstance(value, dict):
        if FORBIDDEN_REPORT_KEYS & set(value):
            return True
        return any(_contains_forbidden_keys(item) for item in value.values())
    if isinstance(value, list):
        return any(_contains_forbidden_keys(item) for item in value)
    return False


def _seal(report: dict[str, Any]) -> dict[str, Any]:
    if _contains_forbidden_keys(report):
        _deny_parse("REDACTION_FAILED")
    blob = _canonical_blob(report)
    for needle in FORBIDDEN_SUBSTRINGS:
        if needle in blob:
            _deny_parse("REDACTION_FAILED")
    report["report_sha256"] = hashlib.sha256(blob.encode("utf-8")).hexdigest()
    return report


def _denial(code: str) -> dict[str, Any]:
    report = _base_report()
    report["deny_code"] = code
    return _seal(report)


def _canonical_json(value: Any) -> str | None:
    try:
        return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    except (TypeError, ValueError):
        return None


def _event_record(event: Any) -> dict[str, Any] | None:
    if not isinstance(event, dict) or (set(event) - EVENT_KEYS) or not EVENT_KEYS <= set(event):
        return None
    event_id = _need_uuid(event.get("lifecycle_event_id"))
    version_id = _need_uuid(event.get("protocol_version_id"))
    kind = event.get("kind")
    reason = _need_str(event.get("reason_code"))
    decision = _need_str(event.get("decision_ref"))
    occurred = _need_str(event.get("occurred_at"))
    recorded = _need_str(event.get("recorded_at"))
    prior = event.get("prior_event_id")
    if prior is not None:
        prior = _need_uuid(prior)
        if prior is None:
            return None
    if None in (event_id, version_id, reason, decision, occurred, recorded) or not isinstance(kind, str):
        return None
    return {
        "lifecycle_event_id": event_id,
        "protocol_version_id": version_id,
        "kind": kind,
        "reason_code": reason,
        "prior_event_id": prior,
        "occurred_at": occurred,
        "recorded_at": recorded,
        "decision_ref": decision,
    }


def _event_map(events: Any) -> dict[str, dict[str, Any]] | str:
    if not isinstance(events, list) or len(events) < 1:
        return "MALFORMED_HISTORY"
    mapped: dict[str, dict[str, Any]] = {}
    for item in events:
        record = _event_record(item)
        if record is None:
            return "MALFORMED_HISTORY"
        event_id = record["lifecycle_event_id"]
        if event_id in mapped:
            return "MALFORMED_HISTORY"
        mapped[event_id] = record
    return mapped


def _history_reason(baseline_events: Any, current_events: Any) -> str | None:
    baseline_map = _event_map(baseline_events)
    if isinstance(baseline_map, str):
        return baseline_map
    if not isinstance(current_events, list):
        return "MALFORMED_HISTORY"
    if len(current_events) < 1:
        return "TRUNCATED_HISTORY"
    current_map = _event_map(current_events)
    if isinstance(current_map, str):
        return current_map
    for event_id, record in baseline_map.items():
        if event_id not in current_map:
            return "TRUNCATED_HISTORY"
        if current_map[event_id] != record:
            return "STALE_PRIOR_EVENT"
    return None


def _pins(chain: Mapping[str, Any] | None) -> dict[str, Any] | None:
    if not isinstance(chain, dict):
        return None
    protocol = chain.get("protocol")
    version = chain.get("protocol_version")
    if not isinstance(protocol, dict) or not isinstance(version, dict):
        return None
    protocol_id = _need_uuid(protocol.get("protocol_id"))
    version_id = _need_uuid(version.get("protocol_version_id"))
    version_protocol = _need_uuid(version.get("protocol_id"))
    digest = _need_sha(version.get("content_sha256"))
    module = _need_str(protocol.get("owning_module_ref"))
    taxonomy = _need_str(protocol.get("taxonomy_version_ref"))
    version_taxonomy = _need_str(version.get("taxonomy_version_ref"))
    candidate = _need_uuid(version.get("source_candidate_revision_id"))
    version_no = version.get("version_no")
    if None in (protocol_id, version_id, version_protocol, digest, module, taxonomy, version_taxonomy, candidate):
        return None
    if protocol_id != version_protocol or taxonomy != version_taxonomy:
        return None
    return {
        "protocol_id": protocol_id,
        "protocol_version_id": version_id,
        "content_sha256": digest,
        "owning_module_ref": module,
        "taxonomy_version_ref": taxonomy,
        "source_candidate_revision_id": candidate,
        "version_no": version_no,
    }


def _lineage(chain: Mapping[str, Any] | None) -> dict[str, Any] | None:
    pins = _pins(chain)
    if pins is None or not isinstance(chain, dict):
        return None
    source = chain.get("source")
    source_version = chain.get("source_version")
    candidate = chain.get("candidate_revision")
    version = chain.get("protocol_version")
    if not all(isinstance(item, dict) for item in (source, source_version, candidate, version)):
        return None
    source_id = _need_uuid(source.get("source_id"))
    source_version_id = _need_uuid(source_version.get("source_version_id"))
    source_parent = _need_uuid(source_version.get("source_id"))
    candidate_id = _need_uuid(candidate.get("candidate_revision_id"))
    candidate_source_version = _need_uuid(candidate.get("source_version_id"))
    source_hash = _need_sha(source_version.get("content_sha256"))
    rights_hash = _need_sha(source_version.get("rights_snapshot_sha256"))
    rights_blob = _canonical_json(source_version.get("rights_snapshot"))
    snapshot_blob = _canonical_json(version.get("canonical_snapshot"))
    decision = _need_uuid(version.get("human_decision_id"))
    if None in (
        source_id,
        source_version_id,
        source_parent,
        candidate_id,
        candidate_source_version,
        source_hash,
        rights_hash,
        rights_blob,
        snapshot_blob,
        decision,
    ):
        return None
    if source_parent != source_id or candidate_source_version != source_version_id:
        return None
    if candidate_id != pins["source_candidate_revision_id"]:
        return None
    return {
        **pins,
        "source_id": source_id,
        "source_version_id": source_version_id,
        "candidate_revision_id": candidate_id,
        "source_content_sha256": source_hash,
        "rights_snapshot_sha256": rights_hash,
        "rights_snapshot_canonical": rights_blob,
        "canonical_snapshot_canonical": snapshot_blob,
        "human_decision_id": decision,
    }


def _rights_reason(chain: Mapping[str, Any] | None) -> str | None:
    if not isinstance(chain, dict):
        return None
    source = chain.get("source")
    if not isinstance(source, dict):
        return None
    status = source.get("rights_status")
    if status == "REVOKED":
        return "REVOKED_SOURCE"
    if status != "ADMITTED":
        return "SOURCE_RIGHTS_NOT_ADMITTED"
    snapshot = chain.get("source_version")
    if not isinstance(snapshot, dict):
        return "SOURCE_RIGHTS_NOT_ADMITTED"
    declared = snapshot.get("rights_snapshot")
    if not isinstance(declared, dict) or declared.get("rights_status") not in {"ADMITTED", "REVOKED"}:
        return "SOURCE_RIGHTS_NOT_ADMITTED"
    if declared.get("rights_status") == "REVOKED":
        return "REVOKED_SOURCE"
    return None


def _evaluate_chain(chain: Mapping[str, Any]) -> tuple[str, str | None]:
    try:
        result = evaluate_lifecycle_read_eligibility(deepcopy(chain))
        return result.decision, None
    except LifecycleError as exc:
        return "DENIED", exc.code
    except TenantScopeError as exc:
        return "DENIED", exc.code


def _other_version_present(
    chains: Mapping[str, Any], protocol_id: str, protocol_version_id: str
) -> bool:
    for chain in chains.values():
        if not isinstance(chain, dict):
            continue
        version = chain.get("protocol_version")
        if not isinstance(version, dict):
            continue
        other_protocol = _need_uuid(version.get("protocol_id"))
        other_version = _need_uuid(version.get("protocol_version_id"))
        if other_protocol == protocol_id and other_version and other_version != protocol_version_id:
            return True
    return False


def _lookup_unique_chain(
    chains: Mapping[str, Any], catalog: Mapping[str, str], protocol_version_id: str
) -> dict[str, Any] | None:
    chain_id = catalog.get(protocol_version_id)
    if chain_id is None:
        return None
    chain = chains.get(chain_id)
    return chain if isinstance(chain, dict) else None


def _row(
    *,
    binding: Mapping[str, Any],
    disposition: str,
    reason_code: str,
    change_class: str,
    eligibility_current: str,
    redact_pins: bool = False,
) -> dict[str, Any]:
    pins_ok = not redact_pins
    return {
        "binding_id": binding["binding_id"],
        "owner_lane": binding["owner_lane"],
        "protocol_id": binding["protocol_id"] if pins_ok else None,
        "protocol_version_id": binding["protocol_version_id"] if pins_ok else None,
        "declared_content_sha256": binding["content_sha256"] if pins_ok else None,
        "owning_module_ref": binding["owning_module_ref"] if pins_ok else None,
        "taxonomy_version_ref": binding["taxonomy_version_ref"] if pins_ok else None,
        "purpose": binding["purpose"] if pins_ok else None,
        "disposition": disposition,
        "reason_code": reason_code,
        "change_class": change_class,
        "replacement_protocol_version_id": None,
        "auto_rebind": False,
        "stale_content_projected": False,
        "eligibility_current": eligibility_current,
    }


def _map_lifecycle(code: str | None) -> tuple[str, str, str] | None:
    if code is None:
        return "UNCHANGED_TEST_ONLY", "PUBLISHED_UNCHANGED", "NONE"
    if code == "REVALIDATION_REQUIRED":
        return "REVIEW_REQUIRED", "REVALIDATION_REQUIRED", "REVALIDATION_REQUIRED"
    if code == "SUPERSEDED":
        return "STALE_REVIEW_REQUIRED", "SUPERSEDED", "SUPERSEDED"
    if code == "WITHDRAWN":
        return "BLOCKED", "WITHDRAWN", "WITHDRAWN"
    if code in RIGHTS_REASON_RANK:
        return "BLOCKED", code, code
    if code == "FORKED_EVENT_HISTORY":
        return "BLOCKED", "FORKED_HISTORY", "FORKED_HISTORY"
    if code in {
        "INDETERMINATE_EVENT_ORDER",
        "MISSING_PRIOR_EVENT",
        "MISSING_LIFECYCLE_EVENT",
        "DUPLICATE_EVENT",
        "INVALID_LIFECYCLE_KIND",
        "MALFORMED_EVENT",
        "CONFLICTING_PUBLISHED",
        "INVALID_CHAIN",
        "INVALID_REASON_CODE",
        "INVALID_DECISION_REF",
        "INVALID_LIFECYCLE_EVENT_ID",
    }:
        return "BLOCKED", "MALFORMED_HISTORY", "MALFORMED_HISTORY"
    if code in {"WRONG_PROTOCOL_VERSION", "INVALID_CONTENT_DIGEST", "INDETERMINATE_TAXONOMY_PIN"}:
        return "BLOCKED", "IMMUTABLE_PIN_MISMATCH", "IMMUTABLE_PIN_MISMATCH"
    if code in {"CROSS_TENANT", "TENANT_SCOPE_DENIED", "TENANT_SCOPE_MISMATCH"}:
        return "BLOCKED", "TENANT_PURPOSE_MISMATCH", "TENANT_PURPOSE_MISMATCH"
    if code == "UNTRUSTED_CLAIM":
        return "ABSTAIN", "EVALUATOR_ERROR", "EVALUATOR_ERROR"
    return "ABSTAIN", "EVALUATOR_ERROR", "EVALUATOR_ERROR"


def _project_binding(
    binding: Mapping[str, Any],
    baseline_chains: Mapping[str, Any],
    current_chains: Mapping[str, Any],
    current_catalog: Mapping[str, str],
    expected_tenant: str,
) -> dict[str, Any]:
    if binding.get("tenant_scope") != expected_tenant or binding.get("purpose") not in ALLOWED_PURPOSES:
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code="TENANT_PURPOSE_MISMATCH",
            change_class="TENANT_PURPOSE_MISMATCH",
            eligibility_current="DENIED",
            redact_pins=True,
        )

    chain_id = binding["chain_id"]
    baseline = baseline_chains.get(chain_id)
    baseline_lineage = _lineage(baseline) if isinstance(baseline, dict) else None
    if baseline_lineage is None:
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code="MALFORMED_HISTORY",
            change_class="MALFORMED_HISTORY",
            eligibility_current="DENIED",
        )
    binding_pins = {
        "protocol_id": binding["protocol_id"],
        "protocol_version_id": binding["protocol_version_id"],
        "content_sha256": binding["content_sha256"],
        "owning_module_ref": binding["owning_module_ref"],
        "taxonomy_version_ref": binding["taxonomy_version_ref"],
    }
    if any(baseline_lineage[key] != binding_pins[key] for key in binding_pins):
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code="IMMUTABLE_PIN_MISMATCH",
            change_class="IMMUTABLE_PIN_MISMATCH",
            eligibility_current="DENIED",
        )

    current = _lookup_unique_chain(current_chains, current_catalog, binding["protocol_version_id"])
    current_lineage = _lineage(current) if isinstance(current, dict) else None
    if current_lineage is None or current_lineage["protocol_version_id"] != binding["protocol_version_id"]:
        _other_version_present(
            current_chains, binding["protocol_id"], binding["protocol_version_id"]
        )
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code="MISSING_CURRENT_VERSION",
            change_class="MISSING_CURRENT_VERSION",
            eligibility_current="DENIED",
        )

    rights = _rights_reason(current)
    pin_mismatch = current_lineage != baseline_lineage
    history_reason = _history_reason(
        baseline.get("lifecycle_events") if isinstance(baseline, dict) else None,
        current.get("lifecycle_events") if isinstance(current, dict) else None,
    )
    baseline_eligibility, baseline_code = _evaluate_chain(baseline) if isinstance(baseline, dict) else ("DENIED", "INVALID_CHAIN")
    eligibility, eval_code = _evaluate_chain(current)

    if rights is not None:
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code=rights,
            change_class=rights,
            eligibility_current="DENIED",
        )
    if pin_mismatch:
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code="IMMUTABLE_PIN_MISMATCH",
            change_class="IMMUTABLE_PIN_MISMATCH",
            eligibility_current="DENIED",
        )
    if history_reason is not None:
        return _row(
            binding=binding,
            disposition="BLOCKED",
            reason_code=history_reason,
            change_class=history_reason,
            eligibility_current="DENIED",
        )

    mapped = _map_lifecycle(eval_code)
    disposition, reason_code, change_class = mapped
    if disposition == "UNCHANGED_TEST_ONLY":
        if (
            eligibility != "READ_ELIGIBLE_OFFLINE_ONLY"
            or baseline_eligibility != "READ_ELIGIBLE_OFFLINE_ONLY"
            or baseline_code is not None
        ):
            if baseline_code is not None:
                mapped_baseline = _map_lifecycle(baseline_code)
                disposition, reason_code, change_class = mapped_baseline
                eligibility_out = "DENIED" if disposition != "ABSTAIN" else "ABSTAIN"
            else:
                disposition, reason_code, change_class = "ABSTAIN", "EVALUATOR_ERROR", "EVALUATOR_ERROR"
                eligibility_out = "ABSTAIN"
        else:
            eligibility_out = "READ_ELIGIBLE_OFFLINE_ONLY"
    elif disposition == "ABSTAIN":
        eligibility_out = "ABSTAIN"
    else:
        eligibility_out = "DENIED"
    return _row(
        binding=binding,
        disposition=disposition,
        reason_code=reason_code,
        change_class=change_class,
        eligibility_current=eligibility_out,
    )


def _validate_snapshot(raw: Any, expected_role: str) -> tuple[dict[str, Any], dict[str, str]] | str:
    snapshot = _need_dict(raw)
    if snapshot is None:
        return "INVALID_ENVELOPE"
    extra = set(snapshot) - SNAPSHOT_KEYS
    if extra & UNTRUSTED_CLAIM_KEYS or extra:
        return "UNEXPECTED_INPUT_KEY"
    if snapshot.get("role") != expected_role:
        return "INVALID_ENVELOPE"
    chains = snapshot.get("chains")
    if not isinstance(chains, dict):
        return "INVALID_ENVELOPE"
    if len(chains) > MAX_CHAINS:
        return "TOO_MANY_CHAINS"
    catalog: dict[str, str] = {}
    for chain_id, chain in chains.items():
        if _need_token(chain_id) is None:
            return "INVALID_ENVELOPE"
        if not isinstance(chain, dict):
            return "INVALID_ENVELOPE"
        if "human_review_decision" in chain or "outbox_event" in chain or "protocol_version_write" in chain:
            return "UNTRUSTED_CLAIM"
        version = chain.get("protocol_version")
        version_id = _need_uuid(version.get("protocol_version_id")) if isinstance(version, dict) else None
        if version_id is None:
            return "INVALID_ENVELOPE"
        if version_id in catalog:
            return "DUPLICATE_PROTOCOL_VERSION"
        catalog[version_id] = chain_id
    return snapshot, catalog


def _validate_binding(raw: Any) -> dict[str, Any] | str:
    item = _need_dict(raw)
    if item is None:
        return "INVALID_BINDING"
    extra = set(item) - BINDING_KEYS
    if extra & UNTRUSTED_CLAIM_KEYS:
        return "UNTRUSTED_CLAIM"
    if extra:
        return "UNEXPECTED_INPUT_KEY"
    binding_id = _need_token(item.get("binding_id"))
    lane = item.get("owner_lane")
    protocol_id = _need_uuid(item.get("protocol_id"))
    version_id = _need_uuid(item.get("protocol_version_id"))
    digest = _need_sha(item.get("content_sha256"))
    module = _need_str(item.get("owning_module_ref"))
    taxonomy = _need_str(item.get("taxonomy_version_ref"))
    purpose = _need_str(item.get("purpose"))
    tenant = _need_str(item.get("tenant_scope"))
    chain_id = _need_token(item.get("chain_id"))
    if None in (
        binding_id,
        protocol_id,
        version_id,
        digest,
        module,
        taxonomy,
        purpose,
        tenant,
        chain_id,
    ) or lane not in LANES:
        return "INVALID_BINDING"
    if module is not None and len(module) > 128:
        return "INVALID_BINDING"
    if taxonomy is not None and len(taxonomy) > 128:
        return "INVALID_BINDING"
    return {
        "binding_id": binding_id,
        "owner_lane": lane,
        "protocol_id": protocol_id,
        "protocol_version_id": version_id,
        "content_sha256": digest,
        "owning_module_ref": module,
        "taxonomy_version_ref": taxonomy,
        "purpose": purpose,
        "tenant_scope": tenant,
        "chain_id": chain_id,
    }


def _chain_tenants(chain: Mapping[str, Any], expected: str) -> str | None:
    for key in ("source", "source_version", "candidate_revision"):
        record = chain.get(key)
        if not isinstance(record, dict):
            return "CROSS_TENANT"
        try:
            tenant = require_tenant_scope(record.get("tenant_scope"), expected)
        except TenantScopeError as exc:
            return exc.code
        if tenant != expected:
            return "CROSS_TENANT"
    return None


def _snapshot_tenants(snapshot: Mapping[str, Any], expected: str) -> str | None:
    for chain in snapshot["chains"].values():
        if not isinstance(chain, dict):
            return "CROSS_TENANT"
        code = _chain_tenants(chain, expected)
        if code is not None:
            return code
    return None


def evaluate_impact(payload: Mapping[str, Any]) -> dict[str, Any]:
    raw = _need_dict(payload)
    if raw is None:
        return _denial("INVALID_ENVELOPE")
    extra = set(raw) - ENVELOPE_KEYS
    if extra & UNTRUSTED_CLAIM_KEYS:
        return _denial("UNTRUSTED_CLAIM")
    if extra:
        return _denial("UNEXPECTED_INPUT_KEY")
    if raw.get("contract") != CONTRACT:
        return _denial("INVALID_CONTRACT")
    try:
        expected = require_tenant_scope(raw.get("expected_tenant_scope"))
    except TenantScopeError as exc:
        return _denial(exc.code)
    if expected != FIXTURE_TENANT:
        return _denial("TENANT_SCOPE_MISMATCH")

    baseline_parsed = _validate_snapshot(raw.get("baseline"), "baseline")
    if isinstance(baseline_parsed, str):
        return _denial(baseline_parsed)
    current_parsed = _validate_snapshot(raw.get("current"), "current")
    if isinstance(current_parsed, str):
        return _denial(current_parsed)
    baseline, _baseline_catalog = baseline_parsed
    current, current_catalog = current_parsed
    for snapshot in (baseline, current):
        tenant_code = _snapshot_tenants(snapshot, expected)
        if tenant_code is not None:
            return _denial(tenant_code)

    bindings_raw = raw.get("bindings")
    if not isinstance(bindings_raw, list):
        return _denial("INVALID_ENVELOPE")
    if len(bindings_raw) > MAX_BINDINGS:
        return _denial("TOO_MANY_BINDINGS")
    bindings: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for item in bindings_raw:
        parsed = _validate_binding(item)
        if isinstance(parsed, str):
            return _denial(parsed)
        if parsed["binding_id"] in seen_ids:
            return _denial("DUPLICATE_BINDING")
        seen_ids.add(parsed["binding_id"])
        if parsed["chain_id"] not in baseline["chains"]:
            return _denial("INVALID_BINDING")
        bindings.append(parsed)

    rows = [
        _project_binding(item, baseline["chains"], current["chains"], current_catalog, expected)
        for item in bindings
    ]
    rows.sort(key=lambda row: row["binding_id"])
    report = _base_report()
    report["rows"] = rows
    report["row_count"] = len(rows)
    report["unchanged_count"] = sum(1 for row in rows if row["disposition"] == "UNCHANGED_TEST_ONLY")
    report["review_required_count"] = sum(1 for row in rows if row["disposition"] == "REVIEW_REQUIRED")
    report["stale_review_required_count"] = sum(
        1 for row in rows if row["disposition"] == "STALE_REVIEW_REQUIRED"
    )
    report["blocked_count"] = sum(1 for row in rows if row["disposition"] == "BLOCKED")
    report["abstain_count"] = sum(1 for row in rows if row["disposition"] == "ABSTAIN")
    return _seal(report)


def render_impact_html(report: Mapping[str, Any]) -> str:
    def esc(value: Any) -> str:
        if value is None:
            return ""
        return html.escape(str(value), quote=True)

    rows_html = []
    for row in report.get("rows") or []:
        rows_html.append(
            "<tr>"
            f"<td>{esc(row.get('binding_id'))}</td>"
            f"<td>{esc(row.get('owner_lane'))}</td>"
            f"<td>{esc(row.get('protocol_version_id'))}</td>"
            f"<td>{esc(row.get('disposition'))}</td>"
            f"<td>{esc(row.get('reason_code'))}</td>"
            f"<td>{esc(row.get('change_class'))}</td>"
            f"<td>{esc(row.get('owning_module_ref'))}</td>"
            "</tr>"
        )
    body_rows = "".join(rows_html) or '<tr><td colspan="7">NO_ROWS</td></tr>'
    deny = report.get("deny_code")
    deny_line = f"<p>deny_code {esc(deny)}</p>" if deny else "<p>deny_code none</p>"
    return (
        "<!DOCTYPE html>\n"
        '<html lang="en">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        "<title>KDB LC01 Consumer Lifecycle Impact TEST_ONLY</title>\n"
        "</head>\n"
        "<body>\n"
        f"<p>{BANNER}</p>\n"
        "<p>KDB consumer lifecycle impact preview. Not a rebind, assignment, or publication.</p>\n"
        f"<p>packet {esc(report.get('packet'))}</p>\n"
        f"{deny_line}\n"
        f"<p>row_count {esc(report.get('row_count'))}</p>\n"
        f"<p>unchanged_count {esc(report.get('unchanged_count'))}</p>\n"
        f"<p>review_required_count {esc(report.get('review_required_count'))}</p>\n"
        f"<p>stale_review_required_count {esc(report.get('stale_review_required_count'))}</p>\n"
        f"<p>blocked_count {esc(report.get('blocked_count'))}</p>\n"
        f"<p>abstain_count {esc(report.get('abstain_count'))}</p>\n"
        "<table>\n"
        "<thead><tr>"
        "<th>binding_id</th><th>owner_lane</th><th>protocol_version_id</th>"
        "<th>disposition</th><th>reason_code</th><th>change_class</th>"
        "<th>owning_module_ref</th>"
        "</tr></thead>\n"
        f"<tbody>{body_rows}</tbody>\n"
        "</table>\n"
        f"<p>report_sha256 {esc(report.get('report_sha256'))}</p>\n"
        f"<p>replacement_issued {esc(report.get('replacement_issued'))}</p>\n"
        f"<p>auto_rebind {esc(report.get('auto_rebind'))}</p>\n"
        f"<p>consumer_write {esc(report.get('consumer_write'))}</p>\n"
        "</body>\n"
        "</html>\n"
    )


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


def evaluate_impact_file(path: str | Path) -> dict[str, Any]:
    location = _safe_input_file(path)
    try:
        text = location.read_text(encoding="utf-8")
    except UnicodeDecodeError as exc:
        raise ImpactParseError("INVALID_UNICODE") from exc
    return evaluate_impact(parse_impact_json(text))


def write_impact_outputs(report: Mapping[str, Any], json_out: str | Path, html_out: str | Path) -> dict[str, str]:
    json_path = _safe_output_file(json_out, expected_suffix=".json")
    html_path = _safe_output_file(html_out, expected_suffix=".html")
    if json_path == html_path:
        _deny_parse("OUTPUT_PATH_CONFLICT")
    payload = json.dumps(report, indent=2, sort_keys=True) + "\n"
    _exclusive_write(json_path, payload)
    try:
        _exclusive_write(html_path, render_impact_html(report))
    except Exception:
        json_path.unlink(missing_ok=True)
        raise
    return {"json_out": str(json_path), "html_out": str(html_path)}


def _browser() -> str:
    candidates = (
        shutil.which("google-chrome"),
        shutil.which("google-chrome-stable"),
        shutil.which("chromium"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    )
    for item in candidates:
        if item and Path(item).is_file():
            return item
    _deny_parse("BROWSER_UNAVAILABLE")
    raise AssertionError("unreachable")


def browser_smoke_html(path: str | Path) -> dict[str, Any]:
    location = Path(path)
    if location.is_symlink() or not location.is_file():
        _deny_parse("BROWSER_SMOKE_NOT_VERIFIED")
    browser = _browser()
    with tempfile.TemporaryDirectory(prefix="kdb-lc01-smoke-") as raw:
        profile = Path(raw) / "profile"
        proc = subprocess.run(
            [
                browser,
                "--headless=new",
                "--disable-gpu",
                "--disable-background-networking",
                "--disable-sync",
                "--metrics-recording-only",
                f"--user-data-dir={profile}",
                "--dump-dom",
                location.resolve().as_uri(),
            ],
            text=True,
            capture_output=True,
            timeout=30,
            check=False,
        )
    if proc.returncode != 0 or not proc.stdout:
        _deny_parse("BROWSER_SMOKE_NOT_VERIFIED")
    dom = proc.stdout
    if BANNER not in dom or "NOT_ADMITTED" not in dom or "NON_EXECUTABLE" not in dom:
        _deny_parse("BROWSER_SMOKE_NOT_VERIFIED")
    return {
        "packet": PACKET,
        "browser_smoke": "PASS",
        "network_dependency": "NONE",
        "final_authority": "NOT_ADMITTED",
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Offline KDB consumer lifecycle impact. Never rebinds or admits a write."
    )
    parser.add_argument("input_json", help="Repo-local LC01 fixture under tests/kdb/fixtures.")
    parser.add_argument("--json-out", required=True, help="Scratch JSON path outside the worktree.")
    parser.add_argument("--html-out", required=True, help="Scratch HTML path outside the worktree.")
    args = parser.parse_args(argv)
    try:
        report = evaluate_impact_file(args.input_json)
        paths = write_impact_outputs(report, args.json_out, args.html_out)
    except ImpactParseError as exc:
        error = {
            "final_authority": "NOT_ADMITTED",
            "execution": "NON_EXECUTABLE",
            "db_write": "NOT_ADMITTED",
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
            "db_write": "NOT_ADMITTED",
            "consumer_write": "NOT_ADMITTED",
            "parse_error": "INTERNAL_FAIL_CLOSED",
        }
        json.dump(error, sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INTERNAL
    json.dump({**report, "outputs": paths}, sys.stdout, indent=2, sort_keys=True)
    sys.stdout.write("\n")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
