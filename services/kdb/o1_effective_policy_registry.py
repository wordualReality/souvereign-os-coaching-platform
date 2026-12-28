"""Local TEST_ONLY effective policy registry core. Never runtime / O1 authority."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone

GRANT = "CL-E08-SC01-EFFECTIVE-REGISTRY-ADAPTER-LOCAL-FOUNDER-GRANT-20261203-01"
RECEIPT = "CL-E08-SC01-EFFECTIVE-REGISTRY-ADAPTER-LOCAL-V1-20261203-01"
MANIFEST_SCHEMA = "kdb.o1-effective-policy-registry.manifest.v1"
RECEIPT_SCHEMA = "kdb.o1-effective-policy-registry.receipt.v1-r1"
CANDIDATE_ID = "SC01-O1-INTAKE-REGISTRY-CANDIDATE-v1"
CANDIDATE_HASH = "695891dcbf512a6ecafb95b89dc5434ee37ac6221b747abf86a60a465ad8c87c"
SOURCE_HASH = "49ac55c68caf6095b516dd3ac133772859cff044f0760c0f3325e55e8bb1fbe1"
OPERATION = "SOURCE_INTAKE"
PURPOSE = "kdb_knowledge_intake"
PURPOSE_CLASS = "TEST_ONLY_NOT_ADMITTED"
AUDIENCE = "kdb.policy-registry.local-test"
SHA_RE = re.compile(r"^[0-9a-f]{64}$")
TENANT_RE = re.compile(r"^TENANT_[A-Z0-9_]{1,119}$")
INSTANT_RE = re.compile(r"^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$")
OPS = {
    "KDB_REGISTRY_POLICY_APPROVE": "APPROVED_FOR_REGISTRATION",
    "KDB_REGISTRY_POLICY_REGISTER": "REGISTERED_INACTIVE",
    "KDB_REGISTRY_POLICY_ACTIVATE": "EFFECTIVE_POLICY",
    "KDB_REGISTRY_POLICY_REVOKE": "REVOKED",
    "KDB_REGISTRY_POLICY_WITHDRAW": "WITHDRAWN_INACTIVE",
}
PLACEHOLDER = "TEST_ONLY_NOT_ADMITTED"
RECEIPT_KEYS = (
    "receipt_schema_version", "receipt_id", "approval_operation", "approved_decision",
    "candidate_id", "candidate_version", "candidate_sha256", "policy_manifest_sha256",
    "policy_version", "effective_at", "valid_until", "source_sha256", "tenant_ref",
    "principal_ref", "actor_ref", "session_evidence_ref", "role_assignment_ref",
    "access_decision_ref", "authz_policy_version", "verified_issuer", "verified_audience",
    "issued_at", "nonce", "idempotency_key", "verification_evidence_ref", "purpose_class",
    "nomination_ref", "target_ref", "resource_ref", "assigning_authority_ref",
    "session_revision", "session_current", "role_assignment_revision", "role_current",
    "tenant_membership_ref", "tenant_membership_valid", "entitlement_ref", "entitlement_valid",
    "workload_ref", "correlation_ref", "verifier_profile", "integrity_profile",
)
HOLD_MISSING = [
    "OPERATIVE_AUTHORITY", "TENANT", "AUTHENTICATED_APPROVER_BINDING",
    "EFFECTIVE_POLICY", "PIAC", "O1_INVOCATION",
]
TERMINAL = ("REVOKED", "SUPERSEDED", "WITHDRAWN_INACTIVE")
PRED = {
    None: frozenset({"KDB_REGISTRY_POLICY_APPROVE"}),
    "APPROVED_FOR_REGISTRATION": frozenset({
        "KDB_REGISTRY_POLICY_REGISTER", "KDB_REGISTRY_POLICY_WITHDRAW", "KDB_REGISTRY_POLICY_REVOKE",
    }),
    "REGISTERED_INACTIVE": frozenset({
        "KDB_REGISTRY_POLICY_ACTIVATE", "KDB_REGISTRY_POLICY_REVOKE", "KDB_REGISTRY_POLICY_WITHDRAW",
    }),
    "EFFECTIVE_POLICY": frozenset({"KDB_REGISTRY_POLICY_REVOKE"}),
}


class RegistryError(ValueError):
    pass


class StoreUnavailable(Exception):
    pass


def _pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise RegistryError("DUPLICATE_KEY")
        out[key] = value
    return out


def canonical_bytes(obj):
    return (json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n").encode("utf-8")


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def _load(data):
    try:
        if isinstance(data, dict):
            raw = canonical_bytes(data)
            obj = json.loads(raw, object_pairs_hook=_pairs)
        elif isinstance(data, (bytes, bytearray)):
            obj = json.loads(data, object_pairs_hook=_pairs)
        else:
            obj = json.loads(data, object_pairs_hook=_pairs)
    except (ValueError, UnicodeDecodeError, TypeError) as exc:
        raise RegistryError("MALFORMED_OR_DUPLICATE") from exc
    if not isinstance(obj, dict):
        raise RegistryError("MALFORMED_OR_DUPLICATE")
    return obj


def _instant(value):
    if not isinstance(value, str) or INSTANT_RE.match(value) is None:
        raise RegistryError("INVALID_INSTANT")
    try:
        return datetime.strptime(value, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError as exc:
        raise RegistryError("INVALID_INSTANT") from exc


def _hex(value):
    if not isinstance(value, str) or SHA_RE.match(value) is None:
        raise RegistryError("INVALID_HASH")
    return value


def candidate_binding(candidate_bytes):
    if not isinstance(candidate_bytes, (bytes, bytearray)) or len(candidate_bytes) == 0:
        raise RegistryError("CANDIDATE_DENIED")
    digest = sha256_bytes(candidate_bytes)
    if digest != CANDIDATE_HASH:
        raise RegistryError("CANDIDATE_HASH_MISMATCH")
    doc = _load(candidate_bytes)
    if (doc.get("candidate_id") != CANDIDATE_ID or type(doc.get("candidate_version")) is not int
            or doc["candidate_version"] != 1 or doc.get("state") != "INACTIVE_NOT_REGISTERED"
            or doc.get("effective") is not False or doc.get("runtime_authorizing") is not False
            or doc.get("decision") != "HOLD"):
        raise RegistryError("CANDIDATE_DENIED")
    source = doc.get("source") if isinstance(doc.get("source"), dict) else {}
    operation = doc.get("operation") if isinstance(doc.get("operation"), dict) else {}
    if source.get("sha256") != SOURCE_HASH:
        raise RegistryError("SOURCE_HASH_MISMATCH")
    if operation.get("command") != OPERATION or operation.get("proposed_wire_purpose") != PURPOSE:
        raise RegistryError("OPERATION_DENIED")
    return doc


def manifest_for(tenant_ref, policy_version, state):
    if not isinstance(tenant_ref, str) or TENANT_RE.match(tenant_ref) is None:
        raise RegistryError("TENANT_DENIED")
    if type(policy_version) is not int or policy_version < 1:
        raise RegistryError("POLICY_VERSION_DENIED")
    if state not in OPS.values() and state != "DRAFT_POLICY":
        raise RegistryError("STATE_DENIED")
    return {
        "schema_version": MANIFEST_SCHEMA,
        "policy_version": policy_version,
        "candidate_id": CANDIDATE_ID,
        "candidate_version": 1,
        "candidate_sha256": CANDIDATE_HASH,
        "source_sha256": SOURCE_HASH,
        "operation": OPERATION,
        "purpose": PURPOSE,
        "tenant_ref": tenant_ref,
        "state": state,
        "effective": False,
        "runtime_authorizing": False,
        "decision": "HOLD" if state not in ("REVOKED", "SUPERSEDED", "WITHDRAWN_INACTIVE") else "DENY",
        "purpose_class": PURPOSE_CLASS,
        "grant_ref": GRANT,
        "executor_receipt": RECEIPT,
    }


def _text_bound(value, lo, hi):
    return type(value) is str and lo <= len(value) <= hi


def _receipt_field_types(receipt):
    bounds = (
        ("receipt_id", 8, 128),
        ("principal_ref", 1, 128),
        ("actor_ref", 1, 128),
        ("session_evidence_ref", 1, 128),
        ("role_assignment_ref", 1, 128),
        ("access_decision_ref", 1, 128),
        ("authz_policy_version", 1, 64),
        ("verified_issuer", 1, 128),
        ("nonce", 8, 128),
        ("verification_evidence_ref", 1, 128),
        ("idempotency_key", 8, 256),
    )
    if any(not _text_bound(receipt.get(key), lo, hi) for key, lo, hi in bounds):
        return "RECEIPT_FIELDS"
    if not isinstance(receipt.get("tenant_ref"), str) or TENANT_RE.match(receipt["tenant_ref"]) is None:
        return "SCOPE_MISMATCH"
    if not isinstance(receipt.get("policy_manifest_sha256"), str) or SHA_RE.match(receipt["policy_manifest_sha256"]) is None:
        return "MANIFEST_MISMATCH"
    return None


def closed_result(body):
    out = {
        "status": body.get("status"),
        "decision": body.get("decision", "DENY"),
        "runtime_authorizing": False,
        "access_decision": "NOT_AN_ACCESS_DECISION",
    }
    if body.get("missing") is not None:
        out["missing"] = list(body["missing"])
    if body.get("reason") is not None:
        out["reason"] = body["reason"]
    return out


def deny(status, reason):
    return closed_result({
        "status": status,
        "decision": "DENY",
        "reason": reason,
    })


def hold(status, missing=None):
    body = {
        "status": status,
        "decision": "HOLD",
        "runtime_authorizing": False,
        "access_decision": "NOT_AN_ACCESS_DECISION",
    }
    if missing:
        body["missing"] = list(missing)
    return body


class ScriptedVerifier:
    """TEST_ONLY verifier. Ignores caller claims. Not an admitted SOV channel."""

    def __init__(self, now=None, revoked_nonces=None, stale=False, expire=False, mismatch=None, unavailable=False):
        self.now = now or datetime.now(timezone.utc)
        self.revoked_nonces = set(revoked_nonces or ())
        self.stale = stale
        self.expire = expire
        self.mismatch = mismatch or {}
        self.unavailable = unavailable

    def verify(self, presented, operation, manifest):
        if self.unavailable:
            return deny("VALIDATION_FAILED", "VERIFIER_UNAVAILABLE")
        try:
            receipt = _load(presented)
        except RegistryError:
            return deny("VALIDATION_FAILED", "RECEIPT_MALFORMED")
        if set(receipt) != set(RECEIPT_KEYS):
            return deny("VALIDATION_FAILED", "RECEIPT_FIELDS")
        for key in RECEIPT_KEYS:
            if receipt.get(key) is None:
                return deny("VALIDATION_FAILED", "RECEIPT_FIELDS")
        if receipt.get("receipt_schema_version") != RECEIPT_SCHEMA:
            return deny("VALIDATION_FAILED", "RECEIPT_SCHEMA")
        if receipt.get("approval_operation") != operation:
            return deny("VALIDATION_FAILED", "OPERATION_MISMATCH")
        if receipt.get("approved_decision") != "APPROVE":
            return deny("VALIDATION_FAILED", "NOT_APPROVED")
        if receipt.get("purpose_class") != PURPOSE_CLASS or receipt.get("verified_audience") != AUDIENCE:
            return deny("VALIDATION_FAILED", "PURPOSE_CLASS")
        typed = _receipt_field_types(receipt)
        if typed is not None:
            return deny("VALIDATION_FAILED", typed)
        placeholders = (
            "nomination_ref", "target_ref", "resource_ref", "assigning_authority_ref",
            "session_revision", "role_assignment_revision", "tenant_membership_ref",
            "entitlement_ref", "workload_ref", "correlation_ref",
        )
        if any(receipt.get(key) != PLACEHOLDER for key in placeholders):
            return deny("VALIDATION_FAILED", "PLACEHOLDER_REQUIRED")
        if receipt.get("verifier_profile") != "TEST_ONLY_UNWIRED" or receipt.get("integrity_profile") != "TEST_ONLY_CANONICAL_JSON":
            return deny("VALIDATION_FAILED", "VERIFIER_PROFILE")
        if receipt.get("session_current") is not False or receipt.get("role_current") is not False:
            return deny("VALIDATION_FAILED", "CURRENTNESS_NOT_ADMITTED")
        if receipt.get("tenant_membership_valid") is not False or receipt.get("entitlement_valid") is not False:
            return deny("VALIDATION_FAILED", "AUTHORITY_NOT_ADMITTED")
        if receipt.get("candidate_id") != CANDIDATE_ID or type(receipt.get("candidate_version")) is not int or receipt.get("candidate_version") != 1:
            return deny("VALIDATION_FAILED", "CANDIDATE_DENIED")
        if receipt.get("candidate_sha256") != CANDIDATE_HASH or receipt.get("source_sha256") != SOURCE_HASH:
            return deny("VALIDATION_FAILED", "HASH_MISMATCH")
        if type(receipt.get("policy_version")) is not int or receipt.get("policy_version") != manifest["policy_version"]:
            return deny("VALIDATION_FAILED", "SCOPE_MISMATCH")
        if receipt.get("policy_manifest_sha256") != sha256_bytes(canonical_bytes(manifest)):
            return deny("VALIDATION_FAILED", "MANIFEST_MISMATCH")
        if receipt.get("tenant_ref") != manifest["tenant_ref"] or not isinstance(receipt.get("tenant_ref"), str):
            return deny("VALIDATION_FAILED", "SCOPE_MISMATCH")
        if receipt.get("actor_ref") != receipt.get("principal_ref"):
            return deny("VALIDATION_FAILED", "ACTOR_NOT_SUBJECT")
        if self.mismatch.get("role"):
            return deny("VALIDATION_FAILED", "ROLE_MISMATCH")
        if self.mismatch.get("tenant"):
            return deny("VALIDATION_FAILED", "TENANT_MISMATCH")
        if self.mismatch.get("receipt"):
            return deny("VALIDATION_FAILED", "RECEIPT_MISMATCH")
        try:
            issued = _instant(receipt["issued_at"])
            effective_at = _instant(receipt["effective_at"])
            valid_until = _instant(receipt["valid_until"])
        except RegistryError:
            return deny("VALIDATION_FAILED", "INVALID_INSTANT")
        if issued > self.now:
            return deny("VALIDATION_FAILED", "FUTURE_ISSUED")
        if valid_until <= issued or valid_until <= effective_at:
            return deny("VALIDATION_FAILED", "VALIDITY_WINDOW")
        if operation == "KDB_REGISTRY_POLICY_ACTIVATE" and effective_at > self.now:
            return deny("VALIDATION_FAILED", "NOT_YET_EFFECTIVE")
        if self.expire or valid_until <= self.now:
            return deny("VALIDATION_FAILED", "EXPIRED_APPROVAL")
        if self.stale or (self.now - issued).total_seconds() > 3600:
            return deny("VALIDATION_FAILED", "STALE_APPROVAL")
        if receipt["nonce"] in self.revoked_nonces:
            return deny("VALIDATION_FAILED", "REVOKED_APPROVAL")
        return {"status": "VERIFIED", "receipt": receipt}


class EffectivePolicyRegistry:
    def __init__(self, store, verifier):
        self.store = store
        self.verifier = verifier

    def activate_o1(self, *_args, **_kwargs):
        return deny("ACTIVATION_NOT_AVAILABLE", "O1_LOCKED")

    def verify(self, tenant_ref, source_sha256=SOURCE_HASH, operation=OPERATION, purpose=PURPOSE):
        try:
            _hex(source_sha256)
            if (not isinstance(tenant_ref, str) or TENANT_RE.match(tenant_ref) is None
                    or operation != OPERATION or purpose != PURPOSE):
                return deny("VALIDATION_FAILED", "SCOPE_DENIED")
            head = self.store.read_head(tenant_ref, source_sha256, operation, purpose)
            if head is None:
                return deny("NOT_FOUND", "NOT_FOUND")
            if head["state"] in TERMINAL:
                return deny(head["state"], head["state"])
            missing = list(HOLD_MISSING)
            if head["state"] == "EFFECTIVE_POLICY":
                missing = ["OPERATIVE_AUTHORITY", "AUTHENTICATED_APPROVER_BINDING", "PIAC", "O1_INVOCATION"]
            elif head["state"] == "REGISTERED_INACTIVE":
                missing = [
                    "OPERATIVE_AUTHORITY", "AUTHENTICATED_APPROVER_BINDING",
                    "EFFECTIVE_POLICY", "PIAC", "O1_INVOCATION",
                ]
            return hold(head["state"], missing)
        except StoreUnavailable:
            return deny("STORE_UNAVAILABLE", "STORE_UNAVAILABLE")
        except (ValueError, TypeError, KeyError):
            return deny("VALIDATION_FAILED", "CORRUPT")

    def apply(self, operation, candidate_bytes, presented_receipt, caller_claims, idempotency_key, expected_revision=None):
        try:
            return self._apply(operation, candidate_bytes, presented_receipt, caller_claims, idempotency_key, expected_revision)
        except StoreUnavailable:
            return deny("STORE_UNAVAILABLE", "STORE_UNAVAILABLE")
        except RegistryError as exc:
            return deny("VALIDATION_FAILED", str(exc))
        except (TypeError, ValueError, KeyError):
            return deny("VALIDATION_FAILED", "MALFORMED_INPUT")

    def _eligibility(self, tenant_ref, replay_result=None):
        head = self.store.read_head(tenant_ref, SOURCE_HASH, OPERATION, PURPOSE)
        if head is not None and head["state"] in TERMINAL:
            return deny(head["state"], head["state"])
        if replay_result is not None:
            replay_result["status"] = "EXACT_REPLAY"
            replay_result["decision"] = replay_result.get("decision", "HOLD")
            return closed_result(replay_result)
        return None

    def _binding_mismatch(self, tenant_ref, policy_version, manifest_bytes):
        head = self.store.read_head(tenant_ref, SOURCE_HASH, OPERATION, PURPOSE)
        if head is None:
            return None
        if head.get("policy_version") != policy_version:
            return deny("VALIDATION_FAILED", "POLICY_VERSION_MISMATCH")
        digest = sha256_bytes(manifest_bytes)
        if head.get("manifest_sha256") != digest:
            return deny("VALIDATION_FAILED", "MANIFEST_BINDING_MISMATCH")
        stored_bytes = bytes.fromhex(head["manifest_hex"]) if head.get("manifest_hex") else b""
        if stored_bytes != manifest_bytes:
            return deny("VALIDATION_FAILED", "MANIFEST_BINDING_MISMATCH")
        if head.get("version_state") != "APPROVED_FOR_REGISTRATION":
            return deny("VALIDATION_FAILED", "POLICY_BINDING_MISMATCH")
        if (head.get("tenant_ref") != tenant_ref or head.get("source_sha256") != SOURCE_HASH
                or head.get("operation") != OPERATION or head.get("purpose") != PURPOSE):
            return deny("VALIDATION_FAILED", "POLICY_BINDING_MISMATCH")
        return None

    def _apply(self, operation, candidate_bytes, presented_receipt, caller_claims, idempotency_key, expected_revision):
        if self.verifier is None:
            return deny("VALIDATION_FAILED", "VERIFIER_UNAVAILABLE")
        if operation not in OPS:
            return deny("VALIDATION_FAILED", "UNKNOWN_OPERATION")
        if not isinstance(idempotency_key, str) or not (8 <= len(idempotency_key) <= 256):
            return deny("VALIDATION_FAILED", "IDEMPOTENCY_KEY")
        if expected_revision is not None and (type(expected_revision) is not int or expected_revision < 1):
            return deny("VALIDATION_FAILED", "EXPECTED_REVISION")
        candidate_binding(candidate_bytes)
        claims = caller_claims if isinstance(caller_claims, dict) else {}
        presented = _load(presented_receipt)
        typed = _receipt_field_types(presented) if isinstance(presented, dict) else "RECEIPT_FIELDS"
        if typed is not None:
            return deny("VALIDATION_FAILED", typed)
        tenant_ref = presented.get("tenant_ref")
        policy_version = presented.get("policy_version")
        if not isinstance(tenant_ref, str) or TENANT_RE.match(tenant_ref) is None:
            return deny("VALIDATION_FAILED", "TENANT_DENIED")
        if type(policy_version) is not int or policy_version < 1:
            return deny("VALIDATION_FAILED", "POLICY_VERSION_DENIED")
        if claims.get("tenant_ref") not in (None, tenant_ref):
            return deny("VALIDATION_FAILED", "FORGED_TENANT_CLAIM")
        if claims.get("actor_ref") not in (None, presented.get("actor_ref"), presented.get("principal_ref")):
            return deny("VALIDATION_FAILED", "FORGED_ACTOR_CLAIM")
        if claims.get("role_assignment_ref") not in (None, presented.get("role_assignment_ref")):
            return deny("VALIDATION_FAILED", "FORGED_ROLE_CLAIM")
        target_state = OPS[operation]
        approved_manifest = manifest_for(tenant_ref, policy_version, "APPROVED_FOR_REGISTRATION")
        verified = self.verifier.verify(presented, operation, approved_manifest)
        if verified.get("status") != "VERIFIED":
            return deny("VALIDATION_FAILED", verified.get("reason", "VALIDATION_FAILED"))
        receipt = verified["receipt"]
        if receipt.get("idempotency_key") != idempotency_key:
            return deny("VALIDATION_FAILED", "IDEMPOTENCY_MISMATCH")
        manifest_bytes = canonical_bytes(approved_manifest)
        bound = self._binding_mismatch(tenant_ref, policy_version, manifest_bytes)
        if bound is not None and operation != "KDB_REGISTRY_POLICY_APPROVE":
            return bound
        intent = {
            "operation": operation,
            "idempotency_key": idempotency_key,
            "receipt_sha256": sha256_bytes(canonical_bytes(receipt)),
            "manifest_sha256": sha256_bytes(manifest_bytes),
            "tenant_ref": tenant_ref,
            "policy_version": policy_version,
            "expected_revision": expected_revision,
        }
        intent_digest = sha256_bytes(canonical_bytes(intent))
        prior = self.store.read_command(idempotency_key)
        if prior is not None:
            if prior["intent_digest"] == intent_digest:
                if bound is not None:
                    return bound
                replay = _load(prior["result_bytes"])
                replay["status"] = "EXACT_REPLAY"
                replay["decision"] = replay.get("decision", "HOLD")
                return self._eligibility(tenant_ref, replay)
            return deny("DENY_CONFLICT", "DIVERGENT_IDEMPOTENCY")
        record = {
            "tenant_ref": tenant_ref,
            "source_sha256": SOURCE_HASH,
            "operation": OPERATION,
            "purpose": PURPOSE,
            "policy_version": policy_version,
            "candidate_sha256": CANDIDATE_HASH,
            "manifest": approved_manifest,
            "manifest_bytes": manifest_bytes,
            "receipt": receipt,
            "receipt_bytes": canonical_bytes(receipt),
            "nonce": receipt["nonce"],
            "issued_at": receipt["issued_at"],
            "idempotency_key": idempotency_key,
            "intent_digest": intent_digest,
            "expected_revision": expected_revision,
            "target_state": target_state,
            "approval_operation": operation,
            "insert_version": operation == "KDB_REGISTRY_POLICY_APPROVE",
            "policy_active": operation == "KDB_REGISTRY_POLICY_ACTIVATE",
        }
        stored = self.store.commit(record)
        if stored.get("status") == "EXACT_REPLAY":
            if bound is not None:
                return bound
            return self._eligibility(tenant_ref, stored)
        if stored.get("status") == "CAS_CONFLICT":
            return deny("CAS_CONFLICT", "CAS_CONFLICT")
        if stored.get("status") == "PHASE_SKIP":
            return deny("VALIDATION_FAILED", "PHASE_SKIP")
        if stored.get("status") == "VALIDATION_FAILED":
            return deny("VALIDATION_FAILED", stored.get("reason", "VALIDATION_FAILED"))
        if stored.get("status") == "DENY_CONFLICT":
            return deny("DENY_CONFLICT", stored.get("reason", "DENY_CONFLICT"))
        if stored.get("status") in TERMINAL:
            return deny(stored["status"], stored["status"])
        missing = list(HOLD_MISSING)
        if target_state == "EFFECTIVE_POLICY":
            missing = ["OPERATIVE_AUTHORITY", "AUTHENTICATED_APPROVER_BINDING", "PIAC", "O1_INVOCATION"]
        elif target_state == "REGISTERED_INACTIVE":
            missing = [
                "OPERATIVE_AUTHORITY", "AUTHENTICATED_APPROVER_BINDING",
                "EFFECTIVE_POLICY", "PIAC", "O1_INVOCATION",
            ]
        if target_state in TERMINAL:
            return deny(target_state, target_state)
        return hold(target_state, missing)
