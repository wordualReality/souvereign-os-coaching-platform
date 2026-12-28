"""Offline CT-KDB-006 change query over the LC02 TEST_ONLY snapshot.

Local producer read projection. Not a runtime endpoint, table access, outbox,
consumer ledger, or live PIAC. Caller source_refs are filters, not grants.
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

from tenant_scope import TenantScopeError, require_tenant_scope

from offline_lifecycle_signal_pack import (
    EVENT_FAMILY,
    evaluate_signal_pack,
    evaluate_signal_pack_file,
    replay_pack,
)

PACKET = "KDB-LC03-LOCAL-CT-KDB-006-CHANGE-QUERY-20261127-01"
CONTRACT = "kdb.lc03.lifecycle-change-query.v1"
SCHEMA_ID = "kdb-internal://m01/offline_lifecycle_change_query.schema.json"
SCHEMA_VERSION = "1.0"
SCHEMA_MAJOR = 1
KIND_QUERY = "KDB_LIFECYCLE_CHANGE_QUERY_PREVIEW"
KIND_SEQUENCE = "KDB_LIFECYCLE_CHANGE_QUERY_SEQUENCE_PREVIEW"
PROJECTION_ID = "kdb.lc03.ct-kdb-006.change-query"
PURPOSE = "TEST_ONLY_LIFECYCLE_QUERY"
MAPPING_GAP = "ATC05_EXACT_WIRE_FIELDS_NOT_USED_LC02_CANONICAL_EXACT_PROFILE"
REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_ROOT = REPO_ROOT / "tests" / "kdb" / "fixtures"
DEFAULT_FIXTURE = FIXTURE_ROOT / "lc02_synthetic_lifecycle_signals.json"
SCRATCH_ROOT = Path("/Users/aydin/.agents/scratch/kdb-lc03-change-query-20261127")
FIXTURE_TENANT = "TENANT_SYNTH_A"
FIXTURE_CLOCK = "2026-11-27T12:00:00Z"
VALID_UNTIL = "2026-11-27T13:00:00Z"
TOKEN_TTL = 3600
DEFAULT_PAGE_SIZE = 2
MAX_PAGE_SIZE = 8
MAX_CHARS = 65536
MAX_NESTING = 16
MAX_INT_DIGITS = 18
MAX_SOURCE_REFS = 32
MAX_PAGES = 8
UUID_RE = r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
SHA256_HEX = r"^[0-9a-f]{64}$"
INSTANT_RE = r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$"
FIXTURE_PRINCIPAL = {
    "namespace": "KDB",
    "object_type": "PrincipalIdentity",
    "id": "cccccccc-dddd-4eee-8fff-aaaaaaaaaa10",
}
QUERY_KEYS = frozenset(
    {
        "contract_id",
        "schema_version",
        "query_id",
        "principal_context_ref",
        "purpose",
        "correlation_id",
        "requested_at",
        "tenant_scope",
        "projection_or_resource",
    }
)
SELECTOR_KEYS = frozenset({"source_refs", "change_token", "page"})
PAGE_KEYS = frozenset({"cursor", "page_size"})
EXACT_KEYS = frozenset({"namespace", "object_type", "id", "version_id"})
PRINCIPAL_KEYS = frozenset({"namespace", "object_type", "id"})
UNTRUSTED_CLAIM_KEYS = frozenset(
    {
        "role",
        "is_admin",
        "auto_approve",
        "approved",
        "decision",
        "bypass",
        "canonical",
        "access_grant",
        "latest",
    }
)
FORBIDDEN = (
    "synthetic://",
    "owner-authored-fixture",
    "KNOWLEDGE_INTAKE",
    "canonical_snapshot",
    "external_locator",
    "synthetic-protocol",
    "synthetic-candidate",
)
KIND_CURSOR = "PAGE_CURSOR"
KIND_CHECKPOINT = "CHANGE_CHECKPOINT"
EXIT_OK = 0
EXIT_INTERNAL = 1
EXIT_INPUT = 2

_TOKEN_STORE: dict[str, dict[str, Any]] = {}
_CLOCK_OFFSET = 0


class QueryParseError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _deny_parse(code: str) -> None:
    raise QueryParseError(code)


def reset_query_session() -> None:
    _TOKEN_STORE.clear()
    global _CLOCK_OFFSET
    _CLOCK_OFFSET = 0


def advance_query_clock(seconds: int) -> None:
    if type(seconds) is not int or seconds < 0 or seconds > 86_400:
        raise QueryParseError("VALIDATION_FAILED")
    global _CLOCK_OFFSET
    _CLOCK_OFFSET += seconds


def _need_dict(value: Any) -> dict[str, Any] | None:
    return value if type(value) is dict else None


def _need_str(value: Any) -> str | None:
    if not isinstance(value, str) or value.strip() == "":
        return None
    return value


def _need_uuid(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(UUID_RE, text) is None:
        return None
    return text


def _need_instant(value: Any) -> str | None:
    text = _need_str(value)
    if text is None or re.fullmatch(INSTANT_RE, text) is None:
        return None
    return text


def _need_int(value: Any, *, minimum: int, maximum: int) -> int | None:
    if type(value) is not int:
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


def parse_query_json(text: str) -> dict[str, Any]:
    if not isinstance(text, str) or text == "":
        _deny_parse("EMPTY_INPUT")
    if len(text) > MAX_CHARS:
        _deny_parse("INPUT_TOO_LARGE")
    try:
        payload = json.loads(
            text,
            parse_int=_bounded_int,
            parse_constant=_deny_parse,
            object_pairs_hook=_no_duplicate_object,
        )
    except QueryParseError:
        raise
    except json.JSONDecodeError as exc:
        raise QueryParseError("INVALID_JSON") from exc
    if type(payload) is not dict:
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


def _assert_clean(blob: str) -> str | None:
    for needle in FORBIDDEN:
        if needle in blob:
            return "SENSITIVE_LEAK"
    return None


def _event_key(event: Mapping[str, Any]) -> tuple[str, int, str]:
    return (event["resource_ref"]["id"], event["aggregate_revision"], event["event_id"])


def _key_list(key: tuple[str, int, str] | None) -> list[str | int] | None:
    if key is None:
        return None
    return [key[0], key[1], key[2]]


def _parse_key(raw: Any) -> tuple[str, int, str] | None:
    if raw is None:
        return None
    if type(raw) is not list or len(raw) != 3:
        return None
    resource, revision, event_id = raw
    if not isinstance(resource, str) or type(revision) is not int or not isinstance(event_id, str):
        return None
    if re.fullmatch(UUID_RE, resource) is None or re.fullmatch(UUID_RE, event_id) is None:
        return None
    return (resource, revision, event_id)


def _mint(kind: str, body: Mapping[str, Any]) -> str:
    record = {
        "kind": kind,
        "schema_major": SCHEMA_MAJOR,
        "contract": CONTRACT,
        "tenant_scope": FIXTURE_TENANT,
        "purpose": PURPOSE,
        **dict(body),
    }
    token = hashlib.sha256(_canonical(record).encode("utf-8")).hexdigest()
    stored = dict(record)
    stored["expires_at"] = TOKEN_TTL
    _TOKEN_STORE[token] = stored
    return token


def _lookup(token: str, *, expected_kind: str, snapshot_id: str, filter_hash: str) -> dict[str, Any] | str:
    if not isinstance(token, str) or re.fullmatch(SHA256_HEX, token) is None:
        return "VALIDATION_FAILED"
    record = _TOKEN_STORE.get(token)
    if record is None:
        return "STALE"
    if record.get("kind") != expected_kind:
        return "VALIDATION_FAILED"
    if int(record.get("expires_at", 0)) <= _CLOCK_OFFSET:
        return "STALE"
    if record.get("schema_major") != SCHEMA_MAJOR or record.get("contract") != CONTRACT:
        return "STALE"
    if record.get("tenant_scope") != FIXTURE_TENANT or record.get("purpose") != PURPOSE:
        return "STALE"
    if record.get("snapshot_id") != snapshot_id:
        return "STALE"
    if record.get("filter_hash") != filter_hash:
        return "STALE"
    return record


def _base_result() -> dict[str, Any]:
    return {
        "packet": PACKET,
        "contract": CONTRACT,
        "schema_id": SCHEMA_ID,
        "kind": KIND_QUERY,
        "contract_id": CONTRACT,
        "schema_version": SCHEMA_VERSION,
        "producer": "KDB",
        "producer_namespace": "KDB",
        "projection_id": PROJECTION_ID,
        "source_refs": [],
        "as_of": FIXTURE_CLOCK,
        "freshness_state": "CURRENT",
        "projection_version": SCHEMA_VERSION,
        "valid_until": VALID_UNTIL,
        "completeness": "EMPTY",
        "limitations": [MAPPING_GAP],
        "payload": {"events": [], "next_change_token": ""},
        "outcome": "OK",
        "deny_code": None,
        "reconciliation_required": False,
        "retry_disposition": "TERMINAL",
        "internal_only": True,
        "test_only": True,
        "final_authority": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "snapshot_authority": "SNAPSHOT_UNTRUSTED",
        "outbox": "NOT_EMITTED",
        "publication": "NOT_PUBLISHED",
        "db_write": "NOT_ADMITTED",
        "consumer_write": "NOT_ADMITTED",
        "auto_rebind": False,
        "hosted_verified": False,
        "source_high_watermark": "",
        "mapping_gap": MAPPING_GAP,
        "event_count": 0,
    }


def _seal(result: dict[str, Any]) -> dict[str, Any]:
    leak = _assert_clean(_canonical(result))
    if leak:
        denied = _base_result()
        denied["deny_code"] = leak
        denied["outcome"] = "VALIDATION_FAILED"
        denied["freshness_state"] = "STALE"
        denied["receipt_sha256"] = _sha(denied, "receipt_sha256")
        return denied
    result["receipt_sha256"] = _sha(result, "receipt_sha256")
    return result


def _denied(code: str, *, stale: bool = False) -> dict[str, Any]:
    result = _base_result()
    result["deny_code"] = code
    result["outcome"] = "STALE" if stale else "VALIDATION_FAILED"
    result["freshness_state"] = "STALE"
    result["reconciliation_required"] = stale
    result["retry_disposition"] = "RECONCILE" if stale else "TERMINAL"
    if stale:
        result["limitations"] = [MAPPING_GAP, "AUTHORIZED_SOURCE_RECONCILIATION_REQUIRED"]
    return _seal(result)


def _load_snapshot(fixture: Mapping[str, Any] | None) -> dict[str, Any] | str:
    if fixture is None:
        pack = evaluate_signal_pack_file(DEFAULT_FIXTURE)
    else:
        raw = _need_dict(fixture)
        if raw is None:
            return "SNAPSHOT_UNTRUSTED"
        pack = evaluate_signal_pack(raw)
    if pack.get("deny_code") is not None:
        return "SNAPSHOT_UNTRUSTED"
    receipt = replay_pack(pack)
    if receipt.get("deny_code") is not None:
        return "SNAPSHOT_UNTRUSTED"
    return pack


def _parse_exact(raw: Any) -> dict[str, str] | str:
    item = _need_dict(raw)
    if item is None or set(item) != EXACT_KEYS:
        return "VALIDATION_FAILED"
    if item.get("namespace") != "KDB" or item.get("object_type") != "CanonicalKnowledgeItem":
        return "VALIDATION_FAILED"
    ident = _need_uuid(item.get("id"))
    version_id = _need_uuid(item.get("version_id"))
    if ident is None or version_id is None:
        return "VALIDATION_FAILED"
    return {"namespace": "KDB", "object_type": "CanonicalKnowledgeItem", "id": ident, "version_id": version_id}


def _authorized_versions(pack: Mapping[str, Any]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for event in pack["events"]:
        canonical = event["payload"]["canonical_ref"]
        mapping[canonical["version_id"]] = canonical["id"]
    for omitted in pack["omitted"]:
        canonical = omitted["canonical_ref"]
        mapping[canonical["version_id"]] = canonical["id"]
    return mapping


def _parse_source_refs(selector: Mapping[str, Any], pack: Mapping[str, Any]) -> list[dict[str, str]] | str | None:
    if "source_refs" not in selector:
        return None
    raw = selector.get("source_refs")
    if type(raw) is not list or len(raw) > MAX_SOURCE_REFS:
        return "VALIDATION_FAILED"
    if len(raw) == 0:
        return []
    authorized = _authorized_versions(pack)
    parsed: list[dict[str, str]] = []
    seen: set[str] = set()
    for item in raw:
        exact = _parse_exact(item)
        if isinstance(exact, str):
            return exact
        version_id = exact["version_id"]
        if version_id in seen:
            return "VALIDATION_FAILED"
        expected_id = authorized.get(version_id)
        if expected_id is None or expected_id != exact["id"]:
            return "VALIDATION_FAILED"
        seen.add(version_id)
        parsed.append(exact)
    parsed.sort(key=lambda item: (item["namespace"], item["object_type"], item["id"], item["version_id"]))
    return parsed


def _parse_page(selector: Mapping[str, Any]) -> tuple[str | None, int] | str:
    if "page" not in selector:
        return (None, DEFAULT_PAGE_SIZE)
    page = selector.get("page")
    item = _need_dict(page)
    if item is None:
        return "VALIDATION_FAILED"
    extra = _forbid_extra(item, PAGE_KEYS, "VALIDATION_FAILED")
    if extra:
        return extra
    page_size = DEFAULT_PAGE_SIZE
    if "page_size" in item:
        parsed_size = _need_int(item.get("page_size"), minimum=1, maximum=MAX_PAGE_SIZE)
        if parsed_size is None:
            return "VALIDATION_FAILED"
        page_size = parsed_size
    if "cursor" not in item:
        return (None, page_size)
    cursor = item.get("cursor")
    if not isinstance(cursor, str) or re.fullmatch(SHA256_HEX, cursor) is None:
        return "VALIDATION_FAILED"
    return (cursor, page_size)


def _parse_principal(raw: Any) -> dict[str, str] | str:
    item = _need_dict(raw)
    if item is None or set(item) != PRINCIPAL_KEYS:
        return "VALIDATION_FAILED"
    if item.get("namespace") != "KDB" or item.get("object_type") != "PrincipalIdentity":
        return "VALIDATION_FAILED"
    ident = _need_uuid(item.get("id"))
    if ident is None:
        return "VALIDATION_FAILED"
    return {"namespace": "KDB", "object_type": "PrincipalIdentity", "id": ident}


def _filter_events(events: list[dict[str, Any]], refs: list[dict[str, str]] | None) -> list[dict[str, Any]]:
    if refs is None:
        return list(events)
    allowed = {(item["id"], item["version_id"]) for item in refs}
    selected: list[dict[str, Any]] = []
    for event in events:
        canonical = event["payload"]["canonical_ref"]
        if (canonical["id"], canonical["version_id"]) in allowed:
            selected.append(event)
    return selected


def _filter_hash(refs: list[dict[str, str]] | None) -> str:
    body = {"mode": "ALL_FIXTURE_SCOPE" if refs is None else "EXACT", "refs": refs or []}
    return hashlib.sha256(_canonical(body).encode("utf-8")).hexdigest()


def evaluate_change_query(
    query: Mapping[str, Any],
    fixture: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    raw = _need_dict(query)
    if raw is None:
        return _denied("VALIDATION_FAILED")
    extra = _forbid_extra(raw, QUERY_KEYS, "VALIDATION_FAILED")
    if extra:
        return _denied(extra)
    if raw.get("contract_id") != CONTRACT or raw.get("schema_version") != SCHEMA_VERSION:
        return _denied("VALIDATION_FAILED")
    if _need_uuid(raw.get("query_id")) is None or _need_uuid(raw.get("correlation_id")) is None:
        return _denied("VALIDATION_FAILED")
    if _need_instant(raw.get("requested_at")) is None:
        return _denied("VALIDATION_FAILED")
    if raw.get("purpose") != PURPOSE:
        return _denied("VALIDATION_FAILED")
    try:
        tenant = require_tenant_scope(raw.get("tenant_scope"), FIXTURE_TENANT)
    except TenantScopeError as exc:
        return _denied(exc.code)
    principal = _parse_principal(raw.get("principal_context_ref"))
    if isinstance(principal, str) or principal != FIXTURE_PRINCIPAL:
        return _denied("VALIDATION_FAILED")
    selector = _need_dict(raw.get("projection_or_resource"))
    if selector is None:
        return _denied("VALIDATION_FAILED")
    extra_sel = _forbid_extra(selector, SELECTOR_KEYS, "VALIDATION_FAILED")
    if extra_sel:
        return _denied(extra_sel)
    if "change_token" in selector and "page" in selector and isinstance(selector.get("page"), dict):
        if "cursor" in selector["page"]:
            return _denied("VALIDATION_FAILED")
    page_spec = _parse_page(selector)
    if isinstance(page_spec, str):
        return _denied(page_spec)
    cursor, page_size = page_spec
    if "change_token" in selector:
        change_token = selector.get("change_token")
        if not isinstance(change_token, str) or re.fullmatch(SHA256_HEX, change_token) is None:
            return _denied("VALIDATION_FAILED")
    else:
        change_token = None

    pack = _load_snapshot(fixture)
    if isinstance(pack, str):
        return _denied(pack, stale=True)

    refs = _parse_source_refs(selector, pack)
    if isinstance(refs, str):
        return _denied(refs)

    snapshot_id = pack["pack_sha256"]
    digest = _filter_hash(refs)
    start_after: tuple[str, int, str] | None = None
    if cursor is not None:
        looked = _lookup(cursor, expected_kind=KIND_CURSOR, snapshot_id=snapshot_id, filter_hash=digest)
        if isinstance(looked, str):
            return _denied(looked, stale=looked == "STALE")
        start_after = _parse_key(looked.get("start_after"))
        bound_size = looked.get("page_size")
        if type(bound_size) is int and bound_size != page_size:
            return _denied("STALE", stale=True)
    if change_token is not None:
        looked = _lookup(
            change_token,
            expected_kind=KIND_CHECKPOINT,
            snapshot_id=snapshot_id,
            filter_hash=digest,
        )
        if isinstance(looked, str):
            return _denied(looked, stale=looked == "STALE")
        start_after = _parse_key(looked.get("last_delivered"))

    filtered = _filter_events(list(pack["events"]), refs)
    high = _event_key(filtered[-1]) if filtered else None
    remaining_stream = (
        [event for event in filtered if _event_key(event) > start_after] if start_after is not None else filtered
    )
    page_events = [deepcopy(event) for event in remaining_stream[:page_size]]
    remaining = remaining_stream[page_size:]
    last_delivered = _event_key(page_events[-1]) if page_events else start_after
    if refs is None:
        emitted_refs = [
            deepcopy(event["payload"]["canonical_ref"]) for event in pack["events"]
        ]
    else:
        emitted_refs = deepcopy(refs)

    result = _base_result()
    result["query_id"] = raw["query_id"]
    result["correlation_id"] = raw["correlation_id"]
    result["tenant_scope"] = tenant
    result["source_refs"] = emitted_refs
    result["payload"]["events"] = page_events
    result["event_count"] = len(page_events)
    result["source_high_watermark"] = (
        hashlib.sha256(_canonical(_key_list(high) or []).encode("utf-8")).hexdigest() if high else ""
    )
    if refs == []:
        result["completeness"] = "EMPTY"
        result["payload"]["next_change_token"] = _mint(
            KIND_CHECKPOINT,
            {
                "snapshot_id": snapshot_id,
                "filter_hash": digest,
                "last_delivered": None,
                "page_size": page_size,
            },
        )
        return _seal(result)
    if remaining:
        result["completeness"] = "PARTIAL"
        result["next_cursor"] = _mint(
            KIND_CURSOR,
            {
                "snapshot_id": snapshot_id,
                "filter_hash": digest,
                "start_after": _key_list(last_delivered),
                "page_size": page_size,
            },
        )
        result["outcome"] = "PARTIAL"
    else:
        result["completeness"] = "EMPTY" if not page_events and start_after is None else "COMPLETE"
        result["outcome"] = "OK"
    result["payload"]["next_change_token"] = _mint(
        KIND_CHECKPOINT,
        {
            "snapshot_id": snapshot_id,
            "filter_hash": digest,
            "last_delivered": _key_list(last_delivered),
            "page_size": page_size,
        },
    )
    if result["completeness"] == "COMPLETE" and remaining:
        return _denied("VALIDATION_FAILED")
    return _seal(result)


def default_query(
    *,
    query_id: str,
    correlation_id: str,
    page_size: int = DEFAULT_PAGE_SIZE,
    cursor: str | None = None,
    change_token: str | None = None,
    source_refs: list[dict[str, str]] | None = None,
    include_source_refs: bool = False,
) -> dict[str, Any]:
    selector: dict[str, Any] = {}
    if include_source_refs or source_refs is not None:
        selector["source_refs"] = [] if source_refs is None else source_refs
    if change_token is not None:
        selector["change_token"] = change_token
    page: dict[str, Any] = {"page_size": page_size}
    if cursor is not None:
        page["cursor"] = cursor
    selector["page"] = page
    return {
        "contract_id": CONTRACT,
        "schema_version": SCHEMA_VERSION,
        "query_id": query_id,
        "principal_context_ref": deepcopy(FIXTURE_PRINCIPAL),
        "purpose": PURPOSE,
        "correlation_id": correlation_id,
        "requested_at": FIXTURE_CLOCK,
        "tenant_scope": FIXTURE_TENANT,
        "projection_or_resource": selector,
    }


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


def _safe_output_file(path: str | Path) -> Path:
    text_path = str(path)
    if _networkish(text_path) or "\x00" in text_path:
        _deny_parse("NETWORK_PATH_DENIED" if _networkish(text_path) else "PATH_ESCAPE_DENIED")
    location = Path(text_path)
    if location.suffix != ".json" or ".." in location.parts:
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


def page_sequence(fixture: Mapping[str, Any], *, page_size: int = DEFAULT_PAGE_SIZE) -> dict[str, Any]:
    reset_query_session()
    pages: list[dict[str, Any]] = []
    cursor: str | None = None
    union: list[str] = []
    denied: str | None = None
    for index in range(MAX_PAGES):
        query = default_query(
            query_id=f"cccccccc-dddd-4eee-8fff-aaaaaaaaab{index+1:02x}",
            correlation_id=f"cccccccc-dddd-4eee-8fff-aaaaaaaaac{index+1:02x}",
            page_size=page_size,
            cursor=cursor,
        )
        page = evaluate_change_query(query, fixture)
        pages.append(page)
        if page.get("deny_code") is not None:
            denied = page["deny_code"]
            union = []
            break
        for event in page["payload"]["events"]:
            ident = event["event_id"]
            if ident in union:
                _deny_parse("DUPLICATE_PAGE_EVENT")
            union.append(ident)
        cursor = page.get("next_cursor")
        if not cursor:
            break
    else:
        _deny_parse("PAGE_LIMIT")
    omitted: list[str] = []
    if denied is None:
        pack = evaluate_signal_pack(fixture)
        omitted = [item["protocol_version_id"] for item in pack.get("omitted", [])]
    report = {
        "packet": PACKET,
        "contract": CONTRACT,
        "schema_id": SCHEMA_ID,
        "kind": KIND_SEQUENCE,
        "internal_only": True,
        "test_only": True,
        "final_authority": "NOT_ADMITTED",
        "execution": "NON_EXECUTABLE",
        "snapshot_authority": "SNAPSHOT_UNTRUSTED",
        "outbox": "NOT_EMITTED",
        "consumer_write": "NOT_ADMITTED",
        "auto_rebind": False,
        "page_size": page_size,
        "page_count": len(pages),
        "union_event_ids": union,
        "omitted_unchanged_version_ids": omitted,
        "pages": pages,
        "mapping_gap": MAPPING_GAP,
        "deny_code": denied,
    }
    leak = _assert_clean(_canonical(report))
    if leak:
        report["deny_code"] = leak
        report["pages"] = []
        report["union_event_ids"] = []
    report["sequence_sha256"] = _sha(report, "sequence_sha256")
    return report


def write_sequence(fixture_path: str | Path, receipt_out: str | Path) -> dict[str, str]:
    location = _safe_input_file(fixture_path)
    text = location.read_text(encoding="utf-8")
    fixture = parse_query_json(text)
    report = page_sequence(fixture)
    output = _safe_output_file(receipt_out)
    _exclusive_write(output, json.dumps(report, indent=2, sort_keys=True) + "\n")
    paths = {"receipt_out": str(output), "sequence_sha256": report["sequence_sha256"]}
    if report.get("deny_code"):
        paths["deny_code"] = report["deny_code"]
    return paths


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Offline KDB CT-KDB-006 change query. TEST_ONLY. Never writes consumers."
    )
    parser.add_argument("input_json", help="Repo-local LC02 fixture under tests/kdb/fixtures.")
    parser.add_argument("--receipt-out", required=True, help="Scratch JSON page-sequence receipt.")
    args = parser.parse_args(argv)
    try:
        paths = write_sequence(args.input_json, args.receipt_out)
    except QueryParseError as exc:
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
    if paths.get("deny_code"):
        error = {
            "final_authority": "NOT_ADMITTED",
            "execution": "NON_EXECUTABLE",
            "outbox": "NOT_EMITTED",
            "consumer_write": "NOT_ADMITTED",
            "parse_error": paths["deny_code"],
            "outputs": {"receipt_out": paths["receipt_out"]},
        }
        json.dump(error, sys.stdout, indent=2, sort_keys=True)
        sys.stdout.write("\n")
        return EXIT_INPUT
    json.dump(paths, sys.stdout, indent=2, sort_keys=True)
    sys.stdout.write("\n")
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
