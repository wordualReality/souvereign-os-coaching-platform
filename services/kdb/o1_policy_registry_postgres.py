"""Transactional private PostgreSQL adapter for the local TEST_ONLY registry.

Uses existing libpq/psql only. Loopback hosts only. No new dependencies.
Does not connect to Hosted/Supabase. Does not enable O1.
"""
from __future__ import annotations

import json
import secrets
import subprocess
import uuid

from o1_effective_policy_registry import (
    CANDIDATE_HASH,
    CANDIDATE_ID,
    OPERATION,
    PURPOSE,
    PURPOSE_CLASS,
    SOURCE_HASH,
    StoreUnavailable,
    canonical_bytes,
    sha256_bytes,
)

ALLOWED_HOSTS = {"127.0.0.1", "localhost"}


def _dollar(value):
    tag = "kdb" + secrets.token_hex(8)
    text = value if isinstance(value, str) else value.decode("utf-8")
    while tag in text:
        tag = "kdb" + secrets.token_hex(8)
    return "$" + tag + "$" + text + "$" + tag + "$"


def _hex_literal(data):
    return "decode(" + _dollar(data.hex()) + ", 'hex')"


class PostgresCommandError(Exception):
    def __init__(self, blob):
        super().__init__(blob)
        self.blob = blob


class PostgresRunner:
    def __init__(self, user, database, host="127.0.0.1", port="55433", mode="libpq", container=None):
        if host not in ALLOWED_HOSTS:
            raise StoreUnavailable("NON_LOOPBACK")
        self.user = user
        self.database = database
        self.host = host
        self.port = str(port)
        self.mode = mode
        self.container = container

    def run(self, sql, user=None):
        role = user or self.user
        if self.mode == "docker":
            if not self.container:
                raise StoreUnavailable("CONTAINER_REQUIRED")
            cmd = [
                "docker", "exec", "-i", self.container,
                "psql", "-U", role, "-d", self.database,
                "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A",
            ]
        else:
            cmd = [
                "psql", "-h", self.host, "-p", self.port, "-U", role, "-d", self.database,
                "-v", "ON_ERROR_STOP=1", "-X", "-q", "-t", "-A",
            ]
        try:
            proc = subprocess.run(cmd, input=sql, text=True, capture_output=True, timeout=20)
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise StoreUnavailable("STORE_UNAVAILABLE") from exc
        if proc.returncode != 0:
            blob = (proc.stdout or "") + (proc.stderr or "")
            markers = (
                "could not connect", "Connection refused", "the database system is starting",
                "server closed", "remaining connection slots", "the database system is shutting down",
            )
            if any(token in blob for token in markers):
                raise StoreUnavailable("STORE_UNAVAILABLE") from None
            raise PostgresCommandError(blob)
        return (proc.stdout or "").strip()


class PostgresPolicyStore:
    def __init__(self, runner, writer_user, resolver_user=None):
        self.runner = runner
        self.writer_user = writer_user
        self.resolver_user = resolver_user or writer_user

    def read_head(self, tenant_ref, source_sha256, operation, purpose):
        sql = (
            "SELECT COALESCE((SELECT row_to_json(h)::text FROM ("
            "SELECT h.tenant_ref, h.source_sha256, h.operation, h.purpose,"
            " h.policy_version_id::text AS policy_version_id, h.head_revision, h.policy_active, h.state,"
            " v.policy_version, v.manifest_sha256, encode(v.manifest_bytes, 'hex') AS manifest_hex,"
            " v.state AS version_state"
            " FROM kdb_policy.policy_head h"
            " JOIN kdb_policy.policy_version v ON v.policy_version_id = h.policy_version_id"
            " WHERE h.tenant_ref = " + _dollar(tenant_ref)
            + " AND h.source_sha256 = " + _dollar(source_sha256)
            + " AND h.operation = " + _dollar(operation)
            + " AND h.purpose = " + _dollar(purpose)
            + " ) h), 'null');"
        )
        try:
            raw = self.runner.run(sql, user=self.resolver_user)
        except PostgresCommandError as exc:
            raise StoreUnavailable("STORE_UNAVAILABLE") from exc
        return json.loads(raw or "null")

    def read_command(self, idempotency_key):
        sql = (
            "SELECT COALESCE((SELECT json_build_object("
            "'idempotency_key', r.idempotency_key,"
            "'intent_digest', r.intent_digest,"
            "'result_hex', encode(r.result_bytes, 'hex')"
            ")::text FROM kdb_policy.command_receipt r"
            " WHERE r.idempotency_key = " + _dollar(idempotency_key)
            + " LIMIT 1), 'null');"
        )
        try:
            raw = self.runner.run(sql, user=self.writer_user)
        except PostgresCommandError as exc:
            raise StoreUnavailable("STORE_UNAVAILABLE") from exc
        row = json.loads(raw or "null")
        if row is None:
            return None
        return {
            "idempotency_key": row["idempotency_key"],
            "intent_digest": row["intent_digest"],
            "result_bytes": bytes.fromhex(row["result_hex"]),
        }

    def commit(self, record):
        expected = record["expected_revision"]
        if expected is not None and (type(expected) is not int or expected < 1):
            return {"status": "VALIDATION_FAILED", "reason": "EXPECTED_REVISION"}
        policy_version_id = str(uuid.uuid4())
        event_id = str(uuid.uuid4())
        command_id = str(uuid.uuid4())
        public = {
            "status": record["target_state"],
            "decision": "DENY" if record["target_state"] in ("REVOKED", "SUPERSEDED", "WITHDRAWN_INACTIVE") else "HOLD",
            "runtime_authorizing": False,
            "access_decision": "NOT_AN_ACCESS_DECISION",
        }
        result_bytes = canonical_bytes(public)
        sql = self._transaction_sql(record, policy_version_id, event_id, command_id, result_bytes)
        try:
            raw = self.runner.run(sql, user=self.writer_user)
        except PostgresCommandError as exc:
            return self._map_error(exc.blob, record)
        payload = json.loads(raw.splitlines()[-1])
        if payload.get("ok") is not True:
            return {"status": payload.get("status", "CAS_CONFLICT"), "reason": payload.get("reason")}
        public["head_revision"] = payload.get("head_revision")
        return public

    def rollback_probe(self, record):
        policy_version_id = str(uuid.uuid4())
        sql = (
            "BEGIN;\n"
            "INSERT INTO kdb_policy.policy_version ("
            "policy_version_id, tenant_ref, source_sha256, operation, purpose, policy_version,"
            " candidate_id, candidate_version, candidate_sha256, candidate_sha256_computed,"
            " manifest_sha256, manifest_bytes, state, purpose_class) VALUES ("
            + _dollar(policy_version_id) + "::uuid,"
            + _dollar(record["tenant_ref"]) + ","
            + _dollar(SOURCE_HASH) + ","
            + _dollar(OPERATION) + ","
            + _dollar(PURPOSE) + ", 99,"
            + _dollar(CANDIDATE_ID) + ", 1,"
            + _dollar(CANDIDATE_HASH) + ","
            + _dollar(CANDIDATE_HASH) + ","
            + _dollar(sha256_bytes(record["manifest_bytes"])) + ","
            + _hex_literal(record["manifest_bytes"]) + ","
            + _dollar("DRAFT_POLICY") + ","
            + _dollar(PURPOSE_CLASS) + ");\n"
            "ROLLBACK;\n"
            "SELECT count(*)::text FROM kdb_policy.policy_version"
            " WHERE policy_version_id = " + _dollar(policy_version_id) + "::uuid;"
        )
        return self.runner.run(sql, user=self.writer_user)

    def _replay_from_store(self, record):
        prior = self.read_command(record["idempotency_key"])
        if prior is None or prior["intent_digest"] != record["intent_digest"]:
            return {"status": "DENY_CONFLICT", "reason": "DIVERGENT_IDEMPOTENCY"}
        replay = json.loads(prior["result_bytes"])
        replay["status"] = "EXACT_REPLAY"
        replay["decision"] = replay.get("decision", "HOLD")
        replay["runtime_authorizing"] = False
        replay["access_decision"] = "NOT_AN_ACCESS_DECISION"
        replay.pop("head_state", None)
        replay.pop("head_revision", None)
        replay.pop("missing", None)
        return {
            "status": "EXACT_REPLAY",
            "decision": replay.get("decision", "HOLD"),
            "runtime_authorizing": False,
            "access_decision": "NOT_AN_ACCESS_DECISION",
            **({"reason": replay["reason"]} if replay.get("reason") is not None else {}),
        }

    def _map_error(self, blob, record):
        if "EXACT_REPLAY" in blob:
            return self._replay_from_store(record)
        if "PHASE_SKIP" in blob:
            return {"status": "PHASE_SKIP"}
        if "CAS_CONFLICT" in blob or "KDB_POLICY_HEAD_CAS_REVISION" in blob:
            return {"status": "CAS_CONFLICT"}
        if "DIVERGENT_IDEMPOTENCY" in blob:
            return {"status": "DENY_CONFLICT", "reason": "DIVERGENT_IDEMPOTENCY"}
        if "POLICY_VERSION_MISMATCH" in blob:
            return {"status": "VALIDATION_FAILED", "reason": "POLICY_VERSION_MISMATCH"}
        if "MANIFEST_BINDING_MISMATCH" in blob:
            return {"status": "VALIDATION_FAILED", "reason": "MANIFEST_BINDING_MISMATCH"}
        if "POLICY_BINDING_MISMATCH" in blob:
            return {"status": "VALIDATION_FAILED", "reason": "POLICY_BINDING_MISMATCH"}
        if "POLICY_VERSION_IMMUTABLE" in blob:
            return {"status": "DENY_CONFLICT", "reason": "POLICY_VERSION_IMMUTABLE"}
        if "REVOKED" in blob:
            return {"status": "REVOKED"}
        if "SUPERSEDED" in blob:
            return {"status": "SUPERSEDED"}
        if "WITHDRAWN_INACTIVE" in blob:
            return {"status": "WITHDRAWN_INACTIVE"}
        if "duplicate key" in blob or "unique constraint" in blob.lower():
            if "nonce" in blob or "receipt_sha256" in blob:
                return {"status": "DENY_CONFLICT", "reason": "NONCE_REPLAY"}
            if "idempotency_key" in blob:
                return self._replay_from_store(record)
            if "policy_version" in blob:
                return {"status": "DENY_CONFLICT", "reason": "VERSION_EXISTS"}
            return {"status": "DENY_CONFLICT", "reason": "UNIQUE_CONFLICT"}
        raise StoreUnavailable("STORE_UNAVAILABLE")

    def _transaction_sql(self, record, policy_version_id, event_id, command_id, result_bytes):
        expected = record["expected_revision"]
        active = "true" if record["target_state"] == "EFFECTIVE_POLICY" else "false"
        lock_key = record["tenant_ref"] + "|" + SOURCE_HASH + "|" + OPERATION + "|" + PURPOSE
        expected_sql = "NULL" if expected is None else str(int(expected))
        expected_cmp = "NULL" if expected is None else str(int(expected))
        next_rev = 1 if expected is None else int(expected) + 1
        insert_version = bool(record.get("insert_version"))
        op = record["receipt"]["approval_operation"]
        expected_rev_sql = "NULL" if expected is None else str(int(expected))
        version_stmt = (
            "INSERT INTO kdb_policy.policy_version ("
            "policy_version_id, tenant_ref, source_sha256, operation, purpose, policy_version,"
            " candidate_id, candidate_version, candidate_sha256, candidate_sha256_computed,"
            " manifest_sha256, manifest_bytes, state, purpose_class)"
            " SELECT "
            + _dollar(policy_version_id) + "::uuid, " + _dollar(record["tenant_ref"]) + ","
            + _dollar(SOURCE_HASH) + "," + _dollar(OPERATION) + "," + _dollar(PURPOSE) + ","
            + str(int(record["policy_version"])) + "," + _dollar(CANDIDATE_ID) + ", 1,"
            + _dollar(CANDIDATE_HASH) + "," + _dollar(CANDIDATE_HASH) + ","
            + _dollar(sha256_bytes(record["manifest_bytes"])) + ","
            + _hex_literal(record["manifest_bytes"]) + ","
            + _dollar("APPROVED_FOR_REGISTRATION") + "," + _dollar(PURPOSE_CLASS)
            + " WHERE " + ("true" if insert_version else "false") + ";"
        )
        event_policy_id = (
            _dollar(policy_version_id) + "::uuid"
            if insert_version else
            "(SELECT policy_version_id FROM kdb_policy.policy_head WHERE tenant_ref = "
            + _dollar(record["tenant_ref"])
            + " AND source_sha256 = " + _dollar(SOURCE_HASH)
            + " AND operation = " + _dollar(OPERATION)
            + " AND purpose = " + _dollar(PURPOSE) + ")"
        )
        if insert_version:
            head_stmt = (
                "INSERT INTO kdb_policy.policy_head ("
                "tenant_ref, source_sha256, operation, purpose, policy_version_id, head_revision, policy_active, state) VALUES ("
                + _dollar(record["tenant_ref"]) + "," + _dollar(SOURCE_HASH) + "," + _dollar(OPERATION) + ","
                + _dollar(PURPOSE) + "," + _dollar(policy_version_id) + "::uuid, 1, false,"
                + _dollar("APPROVED_FOR_REGISTRATION") + ");"
            )
        elif expected is None:
            head_stmt = "SELECT 1;"
        else:
            head_stmt = (
                "UPDATE kdb_policy.policy_head SET"
                " head_revision = head_revision + 1, policy_active = " + active + ","
                " state = " + _dollar(record["target_state"]) + ", updated_at = clock_timestamp()"
                " WHERE tenant_ref = " + _dollar(record["tenant_ref"])
                + " AND source_sha256 = " + _dollar(SOURCE_HASH)
                + " AND operation = " + _dollar(OPERATION)
                + " AND purpose = " + _dollar(PURPOSE)
                + " AND head_revision = " + expected_rev_sql + ";"
            )
        presented_digest = sha256_bytes(record["manifest_bytes"])
        presented_version = int(record["policy_version"])
        bind_sql = f"""
  SELECT v.policy_version, v.manifest_sha256, v.manifest_bytes, v.state,
         v.tenant_ref, v.source_sha256, v.operation, v.purpose
    INTO v_pver, v_msha, v_mbytes, v_vstate, v_vtenant, v_vsrc, v_vop, v_vpur
    FROM kdb_policy.policy_head h
    JOIN kdb_policy.policy_version v ON v.policy_version_id = h.policy_version_id
   WHERE h.tenant_ref = {_dollar(record['tenant_ref'])}
     AND h.source_sha256 = {_dollar(SOURCE_HASH)}
     AND h.operation = {_dollar(OPERATION)}
     AND h.purpose = {_dollar(PURPOSE)};
  IF FOUND THEN
    IF v_pver IS DISTINCT FROM {presented_version} THEN
      RAISE EXCEPTION 'POLICY_VERSION_MISMATCH';
    END IF;
    IF v_msha IS DISTINCT FROM {_dollar(presented_digest)} OR v_mbytes IS DISTINCT FROM {_hex_literal(record['manifest_bytes'])} THEN
      RAISE EXCEPTION 'MANIFEST_BINDING_MISMATCH';
    END IF;
    IF v_vstate IS DISTINCT FROM 'APPROVED_FOR_REGISTRATION'
       OR v_vtenant IS DISTINCT FROM {_dollar(record['tenant_ref'])}
       OR v_vsrc IS DISTINCT FROM {_dollar(SOURCE_HASH)}
       OR v_vop IS DISTINCT FROM {_dollar(OPERATION)}
       OR v_vpur IS DISTINCT FROM {_dollar(PURPOSE)} THEN
      RAISE EXCEPTION 'POLICY_BINDING_MISMATCH';
    END IF;
  END IF;
"""
        return f"""
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended({_dollar(lock_key)}, 0));
DO $body$
DECLARE
  v_n int := 0;
  v_rev bigint;
  v_state text;
  v_intent text;
  v_op text := {_dollar(op)};
  v_pver int;
  v_msha text;
  v_mbytes bytea;
  v_vstate text;
  v_vtenant text;
  v_vsrc text;
  v_vop text;
  v_vpur text;
BEGIN
  SELECT intent_digest INTO v_intent
    FROM kdb_policy.command_receipt
   WHERE idempotency_key = {_dollar(record['idempotency_key'])}
   LIMIT 1;
  IF FOUND THEN
    IF v_intent IS DISTINCT FROM {_dollar(record['intent_digest'])} THEN
      RAISE EXCEPTION 'DIVERGENT_IDEMPOTENCY';
    END IF;
{bind_sql}
    RAISE EXCEPTION 'EXACT_REPLAY';
  END IF;
  SELECT count(*), max(head_revision), max(state)
    INTO v_n, v_rev, v_state
    FROM kdb_policy.policy_head
   WHERE tenant_ref = {_dollar(record['tenant_ref'])}
     AND source_sha256 = {_dollar(SOURCE_HASH)}
     AND operation = {_dollar(OPERATION)}
     AND purpose = {_dollar(PURPOSE)};
  IF v_n = 0 THEN
    IF v_op <> 'KDB_REGISTRY_POLICY_APPROVE' THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
    IF {expected_sql} IS NOT NULL THEN
      RAISE EXCEPTION 'CAS_CONFLICT';
    END IF;
  ELSE
    IF v_n <> 1 OR v_rev IS DISTINCT FROM {expected_cmp} THEN
      RAISE EXCEPTION 'CAS_CONFLICT';
    END IF;
    IF v_state IN ('REVOKED','SUPERSEDED','WITHDRAWN_INACTIVE') THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    ELSIF v_state = 'APPROVED_FOR_REGISTRATION' THEN
      IF v_op NOT IN ('KDB_REGISTRY_POLICY_REGISTER','KDB_REGISTRY_POLICY_WITHDRAW','KDB_REGISTRY_POLICY_REVOKE') THEN
        RAISE EXCEPTION 'PHASE_SKIP';
      END IF;
    ELSIF v_state = 'REGISTERED_INACTIVE' THEN
      IF v_op NOT IN ('KDB_REGISTRY_POLICY_ACTIVATE','KDB_REGISTRY_POLICY_REVOKE','KDB_REGISTRY_POLICY_WITHDRAW') THEN
        RAISE EXCEPTION 'PHASE_SKIP';
      END IF;
    ELSIF v_state = 'EFFECTIVE_POLICY' THEN
      IF v_op <> 'KDB_REGISTRY_POLICY_REVOKE' THEN
        RAISE EXCEPTION 'PHASE_SKIP';
      END IF;
    ELSE
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
{bind_sql}
  END IF;
END
$body$;
INSERT INTO kdb_policy.command_receipt (command_id, idempotency_key, intent_digest, result_bytes)
VALUES ({_dollar(command_id)}::uuid, {_dollar(record['idempotency_key'])}, {_dollar(record['intent_digest'])}, {_hex_literal(result_bytes)});
{version_stmt}
INSERT INTO kdb_policy.approval_event (
  event_id, policy_version_id, approval_operation, receipt_sha256, receipt_bytes, nonce, issued_at)
VALUES (
  {_dollar(event_id)}::uuid, {event_policy_id},
  {_dollar(op)}, {_dollar(sha256_bytes(record['receipt_bytes']))},
  {_hex_literal(record['receipt_bytes'])}, {_dollar(record['nonce'])}, {_dollar(record['issued_at'])}::timestamptz);
{head_stmt}
SELECT json_build_object('ok', true, 'head_revision', {next_rev})::text;
COMMIT;
"""
