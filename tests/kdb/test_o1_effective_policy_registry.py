"""Isolated PostgreSQL tests for the local TEST_ONLY effective registry adapter.

No hosted apply, no operative registration, no O1 activation.
R1 delta: D1 lifecycle/version binding, D2 typed validation, D3 terminal/replay.
"""
from __future__ import annotations

import json
import subprocess
import sys
import threading
import time
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/kdb"))
from o1_effective_policy_registry import (  # noqa: E402
    AUDIENCE,
    CANDIDATE_HASH,
    CANDIDATE_ID,
    PLACEHOLDER,
    PURPOSE_CLASS,
    RECEIPT_SCHEMA,
    SOURCE_HASH,
    EffectivePolicyRegistry,
    ScriptedVerifier,
    canonical_bytes,
    manifest_for,
    sha256_bytes,
)
from o1_policy_registry_postgres import PostgresPolicyStore, PostgresRunner  # noqa: E402

DATA = (ROOT / "docs/kdb/sc01_o1_intake_registry_candidate_v1.json").read_bytes()
MIGRATION = ROOT / "database/migrations/kdb/20261203220000__kdb_e08_sc01__effective_policy_registry.sql"
CONTAINER = "kdb-e08-sc01-erlv1-r2-20261204"
DB = "kdb_e08_sc01_disposable"
SUPER = "kdb_local_super"
WRITER = "kdb_e08_local_writer"
RESOLVER = "kdb_e08_local_resolver"
HOST = "127.0.0.1"
PORT = "55435"
SCRATCH = Path.home() / ".agents/scratch/kdb-e08-sc01-effective-registry-local-r2-20261204"
PLACEHOLDER_KEYS = (
    "nomination_ref", "target_ref", "resource_ref", "assigning_authority_ref",
    "session_revision", "role_assignment_revision", "tenant_membership_ref",
    "entitlement_ref", "workload_ref", "correlation_ref",
)


def _now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def _fmt(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def receipt(operation, tenant, policy_version, manifest, nonce=None, key=None, actor="PRINCIPAL_SYNTH_A", issued=None, effective_at=None):
    issued = issued or _now()
    effective = effective_at or issued
    until = (effective if effective > issued else issued) + timedelta(hours=1)
    body = {
        "receipt_schema_version": RECEIPT_SCHEMA,
        "receipt_id": "RCPT-" + uuid.uuid4().hex[:16],
        "approval_operation": operation,
        "approved_decision": "APPROVE",
        "candidate_id": CANDIDATE_ID,
        "candidate_version": 1,
        "candidate_sha256": CANDIDATE_HASH,
        "policy_manifest_sha256": sha256_bytes(canonical_bytes(manifest)),
        "policy_version": policy_version,
        "effective_at": _fmt(effective),
        "valid_until": _fmt(until),
        "source_sha256": SOURCE_HASH,
        "tenant_ref": tenant,
        "principal_ref": actor,
        "actor_ref": actor,
        "session_evidence_ref": "SESSION_SYNTH_A",
        "role_assignment_ref": "ROLE_SYNTH_APPROVER",
        "access_decision_ref": "ACCESS_SYNTH_HOLD",
        "authz_policy_version": "test-only-not-admitted",
        "verified_issuer": "sov.local-test.unadmitted",
        "verified_audience": AUDIENCE,
        "issued_at": _fmt(issued),
        "nonce": nonce or ("NONCE-" + uuid.uuid4().hex),
        "idempotency_key": key or ("IDEM-" + uuid.uuid4().hex),
        "verification_evidence_ref": "EVIDENCE_SYNTH_A",
        "purpose_class": PURPOSE_CLASS,
        "session_current": False,
        "role_current": False,
        "tenant_membership_valid": False,
        "entitlement_valid": False,
        "verifier_profile": "TEST_ONLY_UNWIRED",
        "integrity_profile": "TEST_ONLY_CANONICAL_JSON",
    }
    for key_name in PLACEHOLDER_KEYS:
        body[key_name] = PLACEHOLDER
    return body


def psql_super(sql):
    cmd = [
        "psql", "-h", HOST, "-p", PORT, "-U", SUPER, "-d", DB,
        "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A",
    ]
    proc = subprocess.run(cmd, input=sql, text=True, capture_output=True)
    if proc.returncode != 0:
        raise RuntimeError(proc.stdout + proc.stderr)
    return proc.stdout.strip()


class IsolatedEffectiveRegistryTest(unittest.TestCase):
    created_container = False

    @classmethod
    def setUpClass(cls):
        SCRATCH.mkdir(parents=True, exist_ok=True)
        existing = subprocess.check_output(["docker", "ps", "-a", "--format", "{{.Names}}"], text=True)
        if CONTAINER in existing.splitlines():
            raise RuntimeError("container name collision: " + CONTAINER + "; stop, do not reuse or rm")
        subprocess.check_call([
            "docker", "run", "-d", "--name", CONTAINER,
            "-e", "POSTGRES_USER=" + SUPER,
            "-e", "POSTGRES_DB=" + DB,
            "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
            "-p", HOST + ":" + PORT + ":5432",
            "postgres:17",
        ], stdout=subprocess.DEVNULL)
        cls.created_container = True
        for _ in range(40):
            ready = subprocess.run(
                ["docker", "exec", CONTAINER, "pg_isready", "-U", SUPER, "-d", DB],
                capture_output=True, text=True,
            )
            if ready.returncode == 0:
                break
            time.sleep(0.25)
        else:
            raise RuntimeError("isolated postgres not ready")
        applied = False
        last = ""
        for _ in range(20):
            proc = subprocess.run(
                ["docker", "exec", "-i", CONTAINER, "psql", "-U", SUPER, "-d", DB, "-v", "ON_ERROR_STOP=1", "-X", "-q"],
                input=MIGRATION.read_text(),
                text=True,
                capture_output=True,
            )
            if proc.returncode == 0:
                applied = True
                break
            last = (proc.stdout or "") + (proc.stderr or "")
            time.sleep(0.25)
        if not applied:
            raise RuntimeError("migration apply failed: " + last)
        for _ in range(20):
            probe = subprocess.run(
                ["psql", "-h", HOST, "-p", PORT, "-U", SUPER, "-d", DB, "-c", "SELECT 1"],
                capture_output=True, text=True,
            )
            if probe.returncode == 0:
                break
            time.sleep(0.25)
        else:
            raise RuntimeError("host loopback psql not ready")
        psql_super(
            "DO $$ BEGIN "
            "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; "
            "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; "
            "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime') THEN CREATE ROLE kdb_ingest_runtime NOLOGIN; END IF; "
            "END $$;"
            f"DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{WRITER}') THEN CREATE ROLE {WRITER} LOGIN INHERIT; END IF; END $$;"
            f"DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '{RESOLVER}') THEN CREATE ROLE {RESOLVER} LOGIN INHERIT; END IF; END $$;"
            f"GRANT kdb_policy_registry_writer TO {WRITER};"
            f"GRANT kdb_policy_registry_resolver TO {RESOLVER};"
        )
        cls.runner = PostgresRunner(WRITER, DB, host=HOST, port=PORT, mode="libpq")
        cls.store = PostgresPolicyStore(cls.runner, WRITER, RESOLVER)

    @classmethod
    def tearDownClass(cls):
        if cls.created_container:
            subprocess.run(["docker", "rm", "-f", CONTAINER], capture_output=True)

    def setUp(self):
        self.tenant = "TENANT_" + uuid.uuid4().hex[:12].upper()
        self.registry = EffectivePolicyRegistry(self.store, ScriptedVerifier())

    def _approve(self, tenant=None, key=None, verifier=None, claims=None, candidate=None, operation="KDB_REGISTRY_POLICY_APPROVE", version=1, expected=None, issued=None, effective_at=None):
        tenant = tenant or self.tenant
        registry = EffectivePolicyRegistry(self.store, verifier or ScriptedVerifier())
        manifest = manifest_for(tenant, version, "APPROVED_FOR_REGISTRATION")
        rec = receipt(operation, tenant, version, manifest, key=key, issued=issued, effective_at=effective_at)
        return registry.apply(operation, candidate if candidate is not None else DATA, rec, claims or {}, rec["idempotency_key"], expected), rec

    def _head(self):
        return self.store.read_head(self.tenant, SOURCE_HASH, "SOURCE_INTAKE", "kdb_knowledge_intake")

    def test_candidate_hash_mismatch_denies(self):
        out, _ = self._approve(candidate=DATA + b" ")
        self.assertEqual(out["decision"], "DENY")
        self.assertEqual(out["reason"], "CANDIDATE_HASH_MISMATCH")
        self.assertEqual(out["runtime_authorizing"], False)
        self.assertEqual(self.registry.activate_o1()["reason"], "O1_LOCKED")

    def test_role_tenant_receipt_mismatch_and_forged_claims_deny(self):
        out, _ = self._approve(verifier=ScriptedVerifier(mismatch={"tenant": True}))
        self.assertEqual(out["reason"], "TENANT_MISMATCH")
        out, _ = self._approve(verifier=ScriptedVerifier(mismatch={"role": True}))
        self.assertEqual(out["reason"], "ROLE_MISMATCH")
        out, _ = self._approve(verifier=ScriptedVerifier(mismatch={"receipt": True}))
        self.assertEqual(out["reason"], "RECEIPT_MISMATCH")
        out, rec = self._approve(claims={"tenant_ref": "TENANT_FORGED", "actor_ref": "ROOT", "role_assignment_ref": "ADMIN"})
        self.assertEqual(out["reason"], "FORGED_TENANT_CLAIM")
        self.assertEqual(self.registry.verify(self.tenant)["status"], "NOT_FOUND")

    def test_stale_expired_revoked_approval_deny(self):
        out, _ = self._approve(verifier=ScriptedVerifier(stale=True))
        self.assertEqual(out["reason"], "STALE_APPROVAL")
        out, _ = self._approve(verifier=ScriptedVerifier(expire=True))
        self.assertEqual(out["reason"], "EXPIRED_APPROVAL")
        manifest = manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION")
        rec = receipt("KDB_REGISTRY_POLICY_APPROVE", self.tenant, 1, manifest, nonce="NONCE-REVOKED-1")
        registry = EffectivePolicyRegistry(self.store, ScriptedVerifier(revoked_nonces={"NONCE-REVOKED-1"}))
        out = registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, rec, {}, rec["idempotency_key"])
        self.assertEqual(out["reason"], "REVOKED_APPROVAL")

    def test_approve_register_replay_divergent_and_no_activation(self):
        approved, rec = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        self.assertEqual(approved["decision"], "HOLD")
        self.assertEqual(approved["access_decision"], "NOT_AN_ACCESS_DECISION")
        replay = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, rec, {}, rec["idempotency_key"])
        self.assertEqual(replay["status"], "EXACT_REPLAY")
        other = dict(rec)
        other["nonce"] = "NONCE-" + uuid.uuid4().hex
        other["receipt_id"] = "RCPT-" + uuid.uuid4().hex[:16]
        out = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, other, {}, rec["idempotency_key"])
        self.assertEqual(out["status"], "DENY_CONFLICT")
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        seen = self.registry.verify(self.tenant)
        self.assertEqual(seen["status"], "REGISTERED_INACTIVE")
        self.assertEqual(seen["decision"], "HOLD")
        self.assertIn("EFFECTIVE_POLICY", seen["missing"])
        self.assertNotEqual(self.registry.activate_o1()["decision"], "HOLD")
        self.assertEqual(self.registry.activate_o1()["decision"], "DENY")
        activated, _ = self._approve(operation="KDB_REGISTRY_POLICY_ACTIVATE", version=1, expected=2)
        self.assertEqual(activated["status"], "EFFECTIVE_POLICY")
        self.assertEqual(activated["decision"], "HOLD")
        self.assertEqual(self.registry.verify(self.tenant)["access_decision"], "NOT_AN_ACCESS_DECISION")
        self.assertEqual(self.registry.activate_o1({"decision": "ALLOW"})["decision"], "DENY")

    def test_cas_concurrent_revoke(self):
        approved, _ = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        results = []

        def worker(op, key):
            out, _ = self._approve(operation=op, version=1, expected=2, key=key)
            results.append((op, out))

        t1 = threading.Thread(target=worker, args=("KDB_REGISTRY_POLICY_ACTIVATE", "IDEM-ACT-" + self.tenant))
        t2 = threading.Thread(target=worker, args=("KDB_REGISTRY_POLICY_REVOKE", "IDEM-REV-" + self.tenant))
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        statuses = sorted(item[1]["status"] for item in results)
        self.assertEqual(len(results), 2)
        self.assertIn("CAS_CONFLICT", statuses)
        winner = [item[1]["status"] for item in results if item[1]["status"] != "CAS_CONFLICT"]
        self.assertEqual(len(winner), 1)
        self.assertIn(winner[0], ("EFFECTIVE_POLICY", "REVOKED"))
        head = self._head()
        self.assertEqual(head["head_revision"], 3)
        versions = int(psql_super(
            "SELECT count(*) FROM kdb_policy.policy_version WHERE tenant_ref = '" + self.tenant + "';"
        ))
        self.assertEqual(versions, 1)

    def test_rollback_crash_recovery_and_unavailable_deny(self):
        manifest = manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION")
        left = self.store.rollback_probe({
            "tenant_ref": self.tenant,
            "manifest_bytes": canonical_bytes(manifest),
        })
        self.assertEqual(left, "0")
        approved, rec = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        after = psql_super(
            "SELECT count(*) FROM kdb_policy.policy_version WHERE tenant_ref = '" + self.tenant + "';"
        )
        self.assertEqual(after, "1")
        replay = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, rec, {}, rec["idempotency_key"])
        self.assertEqual(replay["status"], "EXACT_REPLAY")
        dead = PostgresRunner(WRITER, DB, host=HOST, port="1", mode="libpq")
        broken = EffectivePolicyRegistry(PostgresPolicyStore(dead, WRITER, RESOLVER), ScriptedVerifier())
        out = broken.verify(self.tenant)
        self.assertEqual(out, {
            "status": "STORE_UNAVAILABLE",
            "decision": "DENY",
            "runtime_authorizing": False,
            "access_decision": "NOT_AN_ACCESS_DECISION",
            "reason": "STORE_UNAVAILABLE",
        })
        dead_rec = receipt(
            "KDB_REGISTRY_POLICY_APPROVE",
            self.tenant,
            1,
            manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION"),
            key="IDEM-DEAD-" + self.tenant,
        )
        denied = broken.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, dead_rec, {}, dead_rec["idempotency_key"])
        self.assertEqual(denied["status"], "STORE_UNAVAILABLE")
        ingest = psql_super(
            "SELECT has_schema_privilege('kdb_ingest_runtime', 'kdb_policy', 'USAGE');"
        )
        self.assertIn(ingest, ("f", "false"))
        public_write = psql_super(
            "SELECT has_table_privilege('anon', 'kdb_policy.policy_version', 'INSERT');"
        )
        self.assertIn(public_write, ("f", "false"))

    def test_schema_closed_fields_and_existing_local_registry_untouched(self):
        import jsonschema
        import hashlib
        schema = json.loads((ROOT / "contracts/kdb/o1_effective_policy_registry.schema.json").read_text())
        jsonschema.Draft202012Validator.check_schema(schema)
        approved, rec = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        manifest = manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION")
        jsonschema.validate(manifest, schema["$defs"]["manifest"])
        jsonschema.validate(rec, schema["$defs"]["approval_receipt"])
        jsonschema.validate(approved, schema["$defs"]["read_result"])
        rec["unknown"] = True
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate(rec, schema["$defs"]["approval_receipt"])
        pins = {
            "contracts/kdb/o1_policy_registry.schema.json": "57070bbd1cfe3b11f86d8d4cf519292d06a47f55086180460bf34a66eed64bb8",
            "services/kdb/o1_policy_registry.py": "edc8adca4005bfac5fea4a869099c45fd59022427a662149d8dd68af566ffcc3",
            "tests/kdb/test_o1_policy_registry.py": "e7ab1805b280488dac1e09bb13152a2c899ac758593f90198b42bf89978cc181",
        }
        for rel, expect in pins.items():
            digest = hashlib.sha256((ROOT / rel).read_bytes()).hexdigest()
            self.assertEqual(digest, expect)

    def test_phase_skip_empty_and_approved(self):
        empty, _ = self._approve(operation="KDB_REGISTRY_POLICY_ACTIVATE", version=1)
        self.assertEqual(empty["status"], "VALIDATION_FAILED")
        self.assertEqual(empty["reason"], "PHASE_SKIP")
        self.assertIsNone(self._head())
        approved, _ = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        skipped, _ = self._approve(operation="KDB_REGISTRY_POLICY_ACTIVATE", version=1, expected=1)
        self.assertEqual(skipped["reason"], "PHASE_SKIP")
        head = self._head()
        self.assertEqual(head["state"], "APPROVED_FOR_REGISTRATION")
        self.assertEqual(head["head_revision"], 1)
        self.assertEqual(head["policy_active"], False)

    def test_immutable_version_binding(self):
        approved, rec = self._approve(version=1)
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        activated, _ = self._approve(operation="KDB_REGISTRY_POLICY_ACTIVATE", version=1, expected=2)
        self.assertEqual(activated["status"], "EFFECTIVE_POLICY")
        revoked, _ = self._approve(operation="KDB_REGISTRY_POLICY_REVOKE", version=1, expected=3)
        self.assertEqual(revoked["status"], "REVOKED")
        rows = psql_super(
            "SELECT count(*)::text || ',' || min(policy_version)::text || ',' || max(policy_version)::text"
            " || ',' || min(encode(manifest_bytes,'hex')) || ',' || max(encode(manifest_bytes,'hex'))"
            " || ',' || bool_and(state = 'APPROVED_FOR_REGISTRATION')::text"
            " FROM kdb_policy.policy_version WHERE tenant_ref = '" + self.tenant + "';"
        )
        count, vmin, vmax, hex_min, hex_max, approved_state = rows.split(",", 5)
        self.assertEqual(count, "1")
        self.assertEqual(vmin, "1")
        self.assertEqual(vmax, "1")
        self.assertEqual(hex_min, hex_max)
        self.assertIn(approved_state, ("t", "true"))
        expect = canonical_bytes(manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION")).hex()
        self.assertEqual(hex_min, expect)
        ids = psql_super(
            "SELECT count(DISTINCT e.policy_version_id) FROM kdb_policy.approval_event e"
            " JOIN kdb_policy.policy_head h ON h.policy_version_id = e.policy_version_id"
            " WHERE h.tenant_ref = '" + self.tenant + "';"
        )
        self.assertEqual(ids, "1")
        events = int(psql_super(
            "SELECT count(*) FROM kdb_policy.approval_event e"
            " JOIN kdb_policy.policy_head h ON h.policy_version_id = e.policy_version_id"
            " WHERE h.tenant_ref = '" + self.tenant + "';"
        ))
        self.assertEqual(events, 4)

    def test_terminal_replay_and_resurrection(self):
        approved, rec = self._approve()
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        revoked, _ = self._approve(operation="KDB_REGISTRY_POLICY_REVOKE", version=1, expected=2)
        self.assertEqual(revoked["status"], "REVOKED")
        replay = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, rec, {}, rec["idempotency_key"])
        self.assertEqual(replay["decision"], "DENY")
        self.assertEqual(replay["status"], "REVOKED")
        self.assertNotEqual(replay["status"], "EXACT_REPLAY")
        resurrect, _ = self._approve(operation="KDB_REGISTRY_POLICY_ACTIVATE", version=1, expected=3)
        self.assertEqual(resurrect["reason"], "PHASE_SKIP")
        head = self._head()
        self.assertEqual(head["state"], "REVOKED")
        self.assertEqual(head["policy_active"], False)

    def test_concurrent_exact_replay_vs_divergence(self):
        approved, _ = self._approve()
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        same_key = "IDEM-SAME-" + self.tenant
        rec = receipt(
            "KDB_REGISTRY_POLICY_ACTIVATE",
            self.tenant,
            1,
            manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION"),
            key=same_key,
        )
        results = []

        def worker():
            registry = EffectivePolicyRegistry(self.store, ScriptedVerifier())
            out = registry.apply("KDB_REGISTRY_POLICY_ACTIVATE", DATA, rec, {}, same_key, 2)
            results.append(out)

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        statuses = sorted(item["status"] for item in results)
        self.assertEqual(len(results), 2)
        self.assertIn("EFFECTIVE_POLICY", statuses)
        self.assertIn("EXACT_REPLAY", statuses)
        self.assertNotIn("CAS_CONFLICT", statuses)
        head = self._head()
        self.assertEqual(head["state"], "EFFECTIVE_POLICY")
        self.assertEqual(head["head_revision"], 3)
        other_key = "IDEM-DIV-" + self.tenant
        first, rec = self._approve(operation="KDB_REGISTRY_POLICY_REVOKE", version=1, expected=3, key=other_key)
        self.assertEqual(first["status"], "REVOKED")
        other = dict(rec)
        other["nonce"] = "NONCE-" + uuid.uuid4().hex
        other["receipt_id"] = "RCPT-" + uuid.uuid4().hex[:16]
        diverged = self.registry.apply("KDB_REGISTRY_POLICY_REVOKE", DATA, other, {}, other_key, 3)
        self.assertEqual(diverged["status"], "DENY_CONFLICT")
        self.assertEqual(diverged["reason"], "DIVERGENT_IDEMPOTENCY")

    def test_malformed_future_dates_typed_deny(self):
        none_tenant = self.registry.verify(None)
        self.assertEqual(none_tenant["status"], "VALIDATION_FAILED")
        self.assertEqual(none_tenant["reason"], "SCOPE_DENIED")
        bad = receipt("KDB_REGISTRY_POLICY_APPROVE", self.tenant, 1, manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION"))
        bad["issued_at"] = "2026-02-30T00:00:00Z"
        out = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, bad, {}, bad["idempotency_key"])
        self.assertEqual(out["status"], "VALIDATION_FAILED")
        self.assertEqual(out["reason"], "INVALID_INSTANT")
        future = _now() + timedelta(hours=2)
        fut, _ = self._approve(issued=future)
        self.assertEqual(fut["reason"], "FUTURE_ISSUED")
        approved, _ = self._approve()
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        registered, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(registered["status"], "REGISTERED_INACTIVE")
        later = _now() + timedelta(hours=1)
        pending, _ = self._approve(
            operation="KDB_REGISTRY_POLICY_ACTIVATE",
            version=1,
            expected=2,
            issued=_now(),
            effective_at=later,
        )
        self.assertEqual(pending["reason"], "NOT_YET_EFFECTIVE")
        missing = EffectivePolicyRegistry(self.store, None)
        denied = missing.apply(
            "KDB_REGISTRY_POLICY_APPROVE",
            DATA,
            receipt("KDB_REGISTRY_POLICY_APPROVE", self.tenant, 1, manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION")),
            {},
            "IDEM-UNAV-" + self.tenant,
        )
        self.assertEqual(denied["reason"], "VERIFIER_UNAVAILABLE")

    def test_schema_activation_not_available(self):
        import jsonschema
        schema = json.loads((ROOT / "contracts/kdb/o1_effective_policy_registry.schema.json").read_text())
        locked = self.registry.activate_o1()
        self.assertEqual(locked["status"], "ACTIVATION_NOT_AVAILABLE")
        self.assertEqual(locked["reason"], "O1_LOCKED")
        self.assertEqual(locked["decision"], "DENY")
        jsonschema.validate(locked, schema["$defs"]["read_result"])
        self.assertIn("ACTIVATION_NOT_AVAILABLE", schema["$defs"]["read_result"]["properties"]["status"]["enum"])

    def test_r2_residual_binding_validation_replay(self):
        import jsonschema
        schema = json.loads((ROOT / "contracts/kdb/o1_effective_policy_registry.schema.json").read_text())
        approved, rec = self._approve(version=1)
        self.assertEqual(approved["status"], "APPROVED_FOR_REGISTRATION")
        before_events = int(psql_super(
            "SELECT count(*) FROM kdb_policy.approval_event e"
            " JOIN kdb_policy.policy_head h ON h.policy_version_id = e.policy_version_id"
            " WHERE h.tenant_ref = '" + self.tenant + "';"
        ))
        wrong_version, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=2, expected=1)
        self.assertEqual(wrong_version["status"], "VALIDATION_FAILED")
        self.assertEqual(wrong_version["reason"], "POLICY_VERSION_MISMATCH")
        jsonschema.validate(wrong_version, schema["$defs"]["read_result"])
        dig_rec = receipt(
            "KDB_REGISTRY_POLICY_REGISTER",
            self.tenant,
            1,
            manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION"),
        )
        forged = {
            "tenant_ref": self.tenant,
            "policy_version": 1,
            "manifest_bytes": b'{"not":"approved-manifest"}',
            "receipt": dig_rec,
            "receipt_bytes": canonical_bytes(dig_rec),
            "nonce": "NONCE-DIG-" + uuid.uuid4().hex[:12],
            "issued_at": dig_rec["issued_at"],
            "idempotency_key": "IDEM-DIG-" + uuid.uuid4().hex,
            "intent_digest": "a" * 64,
            "expected_revision": 1,
            "target_state": "REGISTERED_INACTIVE",
            "insert_version": False,
            "policy_active": False,
        }
        digest_denied = self.store.commit(forged)
        self.assertEqual(digest_denied.get("status"), "VALIDATION_FAILED")
        self.assertEqual(digest_denied.get("reason"), "MANIFEST_BINDING_MISMATCH")
        head = self._head()
        self.assertEqual(head["state"], "APPROVED_FOR_REGISTRATION")
        self.assertEqual(head["head_revision"], 1)
        self.assertEqual(head["policy_version"], 1)
        versions = int(psql_super(
            "SELECT count(*) FROM kdb_policy.policy_version WHERE tenant_ref = '" + self.tenant + "';"
        ))
        self.assertEqual(versions, 1)
        after_events = int(psql_super(
            "SELECT count(*) FROM kdb_policy.approval_event e"
            " JOIN kdb_policy.policy_head h ON h.policy_version_id = e.policy_version_id"
            " WHERE h.tenant_ref = '" + self.tenant + "';"
        ))
        self.assertEqual(after_events, before_events)
        same, _ = self._approve(operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(same["status"], "REGISTERED_INACTIVE")
        self.assertEqual(self._head()["head_revision"], 2)
        self.assertEqual(self._head()["policy_version"], 1)
        other = "TENANT_" + uuid.uuid4().hex[:12].upper()
        other_approved, _ = self._approve(tenant=other)
        self.assertEqual(other_approved["status"], "APPROVED_FOR_REGISTRATION")
        stolen = psql_super(
            "SELECT policy_version_id::text FROM kdb_policy.policy_head WHERE tenant_ref = '" + self.tenant + "';"
        )
        stray = "TENANT_" + uuid.uuid4().hex[:12].upper()
        crossed = subprocess.run(
            ["psql", "-h", HOST, "-p", PORT, "-U", SUPER, "-d", DB, "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A"],
            input=(
                "INSERT INTO kdb_policy.policy_head ("
                "tenant_ref, source_sha256, operation, purpose, policy_version_id, head_revision, policy_active, state) VALUES ("
                "'" + stray + "','" + SOURCE_HASH + "','SOURCE_INTAKE','kdb_knowledge_intake','"
                + stolen + "',1,false,'APPROVED_FOR_REGISTRATION');"
            ),
            text=True,
            capture_output=True,
        )
        self.assertNotEqual(crossed.returncode, 0)
        self.assertTrue(
            "POLICY_BINDING_MISMATCH" in (crossed.stdout + crossed.stderr)
            or "foreign key" in (crossed.stdout + crossed.stderr).lower()
        )
        stray_n = psql_super(
            "SELECT count(*) FROM kdb_policy.policy_head WHERE tenant_ref = '" + stray + "';"
        )
        self.assertEqual(stray_n, "0")
        short = receipt("KDB_REGISTRY_POLICY_APPROVE", self.tenant, 1, manifest_for(self.tenant, 1, "APPROVED_FOR_REGISTRATION"))
        short["receipt_id"] = "x"
        short_out = self.registry.apply("KDB_REGISTRY_POLICY_APPROVE", DATA, short, {}, short["idempotency_key"])
        self.assertEqual(short_out["reason"], "RECEIPT_FIELDS")
        tenant_n = "TENANT_" + uuid.uuid4().hex[:12].upper()
        numeric = receipt("KDB_REGISTRY_POLICY_APPROVE", tenant_n, 1, manifest_for(tenant_n, 1, "APPROVED_FOR_REGISTRATION"))
        numeric["actor_ref"] = 1
        numeric["principal_ref"] = 1
        num_out = EffectivePolicyRegistry(self.store, ScriptedVerifier()).apply(
            "KDB_REGISTRY_POLICY_APPROVE", DATA, numeric, {}, numeric["idempotency_key"]
        )
        self.assertEqual(num_out["reason"], "RECEIPT_FIELDS")
        tiny = receipt("KDB_REGISTRY_POLICY_APPROVE", tenant_n, 1, manifest_for(tenant_n, 1, "APPROVED_FOR_REGISTRATION"))
        tiny["nonce"] = "short"
        tiny_out = EffectivePolicyRegistry(self.store, ScriptedVerifier()).apply(
            "KDB_REGISTRY_POLICY_APPROVE", DATA, tiny, {}, tiny["idempotency_key"]
        )
        self.assertEqual(tiny_out["reason"], "RECEIPT_FIELDS")
        bool_rev, _ = self._approve(tenant=tenant_n, expected=True)
        self.assertEqual(bool_rev["reason"], "EXPECTED_REVISION")
        frac_rev, _ = self._approve(tenant="TENANT_" + uuid.uuid4().hex[:12].upper(), expected=1.5)
        self.assertEqual(frac_rev["reason"], "EXPECTED_REVISION")
        self.assertEqual(self.store.read_head(tenant_n, SOURCE_HASH, "SOURCE_INTAKE", "kdb_knowledge_intake"), None)
        act_tenant = "TENANT_" + uuid.uuid4().hex[:12].upper()
        a1, _ = self._approve(tenant=act_tenant)
        self.assertEqual(a1["status"], "APPROVED_FOR_REGISTRATION")
        r1, _ = self._approve(tenant=act_tenant, operation="KDB_REGISTRY_POLICY_REGISTER", version=1, expected=1)
        self.assertEqual(r1["status"], "REGISTERED_INACTIVE")
        same_key = "IDEM-R2-" + act_tenant
        act_rec = receipt(
            "KDB_REGISTRY_POLICY_ACTIVATE",
            act_tenant,
            1,
            manifest_for(act_tenant, 1, "APPROVED_FOR_REGISTRATION"),
            key=same_key,
        )
        results = []

        def worker():
            registry = EffectivePolicyRegistry(self.store, ScriptedVerifier())
            results.append(registry.apply("KDB_REGISTRY_POLICY_ACTIVATE", DATA, act_rec, {}, same_key, 2))

        t1 = threading.Thread(target=worker)
        t2 = threading.Thread(target=worker)
        t1.start()
        t2.start()
        t1.join()
        t2.join()
        statuses = sorted(item["status"] for item in results)
        self.assertEqual(len(results), 2)
        self.assertIn("EFFECTIVE_POLICY", statuses)
        self.assertIn("EXACT_REPLAY", statuses)
        replay = [item for item in results if item["status"] == "EXACT_REPLAY"][0]
        self.assertNotIn("head_state", replay)
        self.assertNotIn("head_revision", replay)
        jsonschema.validate(replay, schema["$defs"]["read_result"])
        jsonschema.validate(wrong_version, schema["$defs"]["read_result"])


if __name__ == "__main__":
    unittest.main()
