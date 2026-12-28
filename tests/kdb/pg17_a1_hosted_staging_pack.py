#!/usr/bin/env python3
"""Isolated PG17 Hosted-A1 role-parity harness.

Two arms on a hosted-shaped disposable replica. postgres is NOSUPERUSER with
CREATEROLE/CREATEDB; allow_system_table_mods=off; createrole_self_grant starts
empty (no ALTER ROLE SET). Arm A reproduces the live SQL002 SET ROLE failure.
Arm B uses a session-level SET only, then one persistent psql session for the
five admitted units and existing rollback.

Does not reconnect to ujdzahwlximlmndexgmx. Does not rewrite frozen SQL.
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PINNED_HEAD = "e58f25ca609b4c5d56f6e0a11499ded904638e34"
STAGE = "KDB-M01-HOSTED-A1-STAGE-PACK-20261121-01"
NAME = "kdb-a1-stage-" + uuid.uuid4().hex[:12]
DB = "kdb_a1_stage"
SQL = ROOT / "database" / "migrations" / "kdb"
PACK = SQL / "candidates" / "hosted_a1"
SQL001 = SQL / "20261023140000__kdb_m01_001__core_foundation.sql"
SQL002 = SQL / "20261023140100__kdb_m01_002__security_boundary.sql"
SQL003 = SQL / "20261023140200__kdb_m01_003__api_boundary.sql"
FROZEN_P3 = SQL / "20261024190000__kdb_m01_p3__fail_closed_security.sql"
FROZEN_P4 = SQL / "20261024220000__kdb_m01_p4__digest_oracle_integrity.sql"
ACL = PACK / "20261121180000__hosted_a1_creator_default_acl.sql"
P3 = PACK / "20261121180010__hosted_a1_p3_extensions_digest_wrapper.sql"
ATOMIC = PACK / "20261121180015__hosted_a1_sql003_p3_one_txn.sql"
P4 = PACK / "20261121180020__hosted_a1_p4_extensions_digest_wrapper.sql"
HOLD = PACK / "20261121180030__hosted_a1_runtime_activation_hold.sql"
ROLLBACK = PACK / "20261121180090__hosted_a1_rollback.sql"
FROZEN_SQL003_SHA256 = "dfd0496a0a6c56bda3d98dbf2a8ae164327e19640c8366ffa7f49c7bd978067c"
HOSTED_P3_SHA256 = "a22a4bcbf0ccbb0aa4b3566e781f78cf509a4116de52d753101cb27087d4d372"
INGEST = (
    "kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,"
    "jsonb,text,text,text,text,uuid,timestamptz)"
)
PROPOSE = (
    "kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,"
    "jsonb,jsonb,text,text,uuid)"
)
HANDOFF = "kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid)"
WRAPPER = "kdb_ops.kdb_digest(bytea,text)"
DIGEST = "extensions.digest(bytea,text)"
HELPER = "kdb_ops.a1_stage_pack_helper()"
PROTOCOL = "ad71f2ad-4939-4fc0-897c-0375baaa7a81"
LEDGER = (
    ("20261022205952", "kdb_m01_core_foundation"),
    ("20261022210203", "kdb_m01_security_boundary"),
    ("20261022210217", "kdb_m01_api_boundary"),
    ("20261022210310", "kdb_m01_idempotency_repair"),
    ("20261022210536", "kdb_m01_publication_fk_index"),
    ("20261022211240", "kdb_m01_rollback_objects_test_v2"),
    ("20261121111106", "kdb_m01_001_core_foundation_a0"),
)
HOSTED_PGCRYPTO = {
    "extension": "pgcrypto",
    "namespace": "extensions",
    "signature": "digest(bytea,text)",
    "owner_execute": True,
    "public_execute": True,
}
ADMITTED_HEADER = (
    "-- KDB-M01 HOSTED A1 ADMITTED SQL003+P3 UNIT. HOLD_HOSTED.\n"
    "-- Mechanical concatenation of frozen SQL003 then hosted P3. Sources are not rewritten.\n"
    "-- One BEGIN/COMMIT. GRANT then REVOKE are not separately committable.\n"
    f"-- FROZEN_SQL003_SHA256={FROZEN_SQL003_SHA256}\n"
    f"-- HOSTED_P3_SHA256={HOSTED_P3_SHA256}\n"
    "-- THIS FILE DOES NOT AUTHORIZE APPLY.\n"
)


def sh(*args: str, check: bool = True, input: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(args, check=check, text=True, capture_output=True, input=input)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def txn_interior(text: str) -> str:
    lines = text.splitlines(keepends=True)
    begins = [i for i, line in enumerate(lines) if line.strip() == "BEGIN;"]
    commits = [i for i, line in enumerate(lines) if line.strip() == "COMMIT;"]
    if len(begins) != 1 or len(commits) != 1:
        raise SystemExit(f"expected one BEGIN/COMMIT, got {len(begins)}/{len(commits)}")
    return "".join(lines[begins[0] + 1 : commits[0]])


def admitted_unit_text() -> str:
    sql003 = SQL003.read_text()
    p3 = P3.read_text()
    if sha256_file(SQL003) != FROZEN_SQL003_SHA256:
        raise SystemExit("frozen SQL003 sha drift")
    if sha256_file(P3) != HOSTED_P3_SHA256:
        raise SystemExit("hosted P3 sha drift")
    return (
        ADMITTED_HEADER
        + "BEGIN;\nSET LOCAL lock_timeout = '5s';\nSET LOCAL statement_timeout = '60s';\n"
        + txn_interior(sql003)
        + txn_interior(p3)
        + "COMMIT;\n"
    )


def write_admitted_unit() -> None:
    ATOMIC.write_text(admitted_unit_text())
    print(f"WROTE {ATOMIC} sha256={sha256_file(ATOMIC)} bytes={ATOMIC.stat().st_size}")


def sql(text: str, user: str = "postgres", check: bool = True) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            NAME,
            "psql",
            "-X",
            "-qAt",
            "-v",
            "ON_ERROR_STOP=1",
            "-U",
            user,
            "-d",
            DB,
        ],
        input=text,
        text=True,
        capture_output=True,
    )
    if check and proc.returncode:
        raise RuntimeError(f"psql {user} rc={proc.returncode}: {proc.stderr or proc.stdout}")
    return proc


def sql_admin(text: str, db: str = "postgres", check: bool = True) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-i",
            NAME,
            "psql",
            "-X",
            "-qAt",
            "-v",
            "ON_ERROR_STOP=1",
            "-U",
            "supabase_admin",
            "-d",
            db,
        ],
        input=text,
        text=True,
        capture_output=True,
    )
    if check and proc.returncode:
        raise RuntimeError(f"psql supabase_admin rc={proc.returncode}: {proc.stderr or proc.stdout}")
    return proc


def must(text: str, user: str = "postgres") -> str:
    return sql(text, user=user).stdout.strip()


def must_fail(text: str, *tokens: str, user: str = "postgres") -> str:
    proc = sql(text, user=user, check=False)
    blob = (proc.stdout or "") + (proc.stderr or "")
    if proc.returncode == 0:
        raise SystemExit(f"expected failure {tokens}, succeeded: {blob}")
    if not any(token in blob for token in tokens):
        raise SystemExit(f"expected {tokens} in error, got: {blob}")
    return blob


def apply_file(path: Path, label: str, prefix: str = "") -> None:
    print(f"APPLY {label} {path.name}")
    sql(prefix + path.read_text())


def pin_sources() -> dict[str, object]:
    head = sh("git", "-C", str(ROOT), "rev-parse", "HEAD").stdout.strip()
    if head != PINNED_HEAD:
        raise SystemExit(f"HEAD {head} != pinned {PINNED_HEAD}")
    frozen = {}
    for path in (SQL001, SQL002, SQL003, FROZEN_P3, FROZEN_P4):
        rel = path.relative_to(ROOT).as_posix()
        work = sh("git", "-C", str(ROOT), "hash-object", rel).stdout.strip()
        committed = sh("git", "-C", str(ROOT), "rev-parse", f"HEAD:{rel}").stdout.strip()
        if work != committed:
            raise SystemExit(f"frozen source drifted {rel}: {work} != {committed}")
        frozen[rel] = {"git_blob": committed, "sha256": sha256_file(path)}
        print(f"FROZEN_PIN {rel} blob={committed} sha256={frozen[rel]['sha256']}")
    pack = {}
    for path in (ACL, P3, ATOMIC, P4, HOLD, ROLLBACK, PACK / "APPLY_ORDER.txt"):
        rel = path.relative_to(ROOT).as_posix()
        pack[rel] = sha256_file(path)
        print(f"PACK_SOURCE {rel} sha256={pack[rel]}")
    gate = ROOT / "docs/kdb/m01/HOSTED_A1_STAGE_GATE.txt"
    pack[gate.relative_to(ROOT).as_posix()] = sha256_file(gate)
    print(f"PACK_SOURCE {gate.relative_to(ROOT).as_posix()} sha256={pack[gate.relative_to(ROOT).as_posix()]}")
    harness = Path(__file__)
    pack[harness.relative_to(ROOT).as_posix()] = sha256_file(harness)
    print(
        f"HARNESS_SOURCE {harness.relative_to(ROOT).as_posix()} "
        f"bytes={harness.stat().st_size} sha256={pack[harness.relative_to(ROOT).as_posix()]}"
    )
    return {"frozen": frozen, "pack": pack}


def assert_admitted_unit() -> None:
    expected = admitted_unit_text()
    actual = ATOMIC.read_text()
    if actual != expected:
        raise SystemExit("ATOMIC file is not the mechanical concat of frozen SQL003 + hosted P3")
    if actual.count("COMMIT;") != 1:
        raise SystemExit("admitted unit must have exactly one COMMIT")
    grant = actual.find("GRANT EXECUTE ON FUNCTION kdb_ops.ingest_source")
    revoke = actual.find("REVOKE ALL ON FUNCTION kdb_ops.ingest_source")
    if grant < 0 or revoke < 0 or grant >= revoke:
        raise SystemExit("admitted unit must GRANT then REVOKE ingest_source in one file")
    acl_sql = "\n".join(
        line for line in ACL.read_text().splitlines() if not line.lstrip().startswith("--")
    )
    rollback_sql = "\n".join(
        line for line in ROLLBACK.read_text().splitlines() if not line.lstrip().startswith("--")
    )
    if "FOR ROLE postgres IN SCHEMA kdb_ops" in acl_sql:
        raise SystemExit("hosted ACL must not bind postgres in kdb_ops")
    if "GRANT EXECUTE ON FUNCTIONS TO PUBLIC" in rollback_sql:
        raise SystemExit("rollback must not GRANT future EXECUTE TO PUBLIC")
    if "DELETE FROM pg_catalog.pg_default_acl" in rollback_sql:
        raise SystemExit("rollback must not DML pg_catalog.pg_default_acl")
    if "pg_catalog.pg_default_acl" in rollback_sql and "DELETE FROM" in rollback_sql:
        raise SystemExit("rollback must not DML pg_catalog.pg_default_acl")
    print("ADMITTED_SQL003_P3_ONE_TXN PASS")


def start_container() -> None:
    sh(
        "docker",
        "run",
        "-d",
        "--network",
        "none",
        "--name",
        NAME,
        "-e",
        "POSTGRES_HOST_AUTH_METHOD=trust",
        "-e",
        "POSTGRES_USER=supabase_admin",
        "postgres:17",
    )
    for _ in range(60):
        logs = subprocess.run(["docker", "logs", NAME], text=True, capture_output=True)
        blob = (logs.stdout or "") + (logs.stderr or "")
        ready = sql_admin("SELECT 1", check=False)
        if (
            "database system is ready to accept connections" in blob
            and "PostgreSQL init process complete" in blob
            and ready.returncode == 0
        ):
            mode = sh("docker", "inspect", "-f", "{{.HostConfig.NetworkMode}}", NAME).stdout.strip()
            if mode != "none":
                raise SystemExit(f"network isolation failed: {mode}")
            return
        time.sleep(0.5)
    raise SystemExit("postgres not ready")


def hosted_pgcrypto_row() -> dict:
    raw = must(
        """
SELECT jsonb_build_object(
  'extension', e.extname,
  'namespace', n.nspname,
  'signature', 'digest(bytea,text)',
  'owner_execute', has_function_privilege(pg_get_userbyid(e.extowner), 'extensions.digest(bytea,text)', 'EXECUTE'),
  'public_execute', has_function_privilege('public', 'extensions.digest(bytea,text)', 'EXECUTE')
)
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pgcrypto';
"""
    )
    return json.loads(raw)


def seed_hosted_shaped() -> None:
    sql_admin("CREATE ROLE postgres LOGIN NOSUPERUSER CREATEDB CREATEROLE BYPASSRLS;")
    sql_admin(f"CREATE DATABASE {DB} OWNER postgres;")
    ledger_sql = ",\n  ".join(f"('{version}','{name}')" for version, name in LEDGER)
    sql(
        f"""
CREATE ROLE anon NOLOGIN NOBYPASSRLS;
CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
CREATE ROLE service_role NOLOGIN NOBYPASSRLS;
CREATE ROLE kdb_runtime NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER;
CREATE ROLE kdb_ingest_writer NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER;
CREATE ROLE kdb_reviewer NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER;
CREATE SCHEMA extensions;
CREATE SCHEMA canonical;
CREATE TABLE canonical.protocol(protocol_id uuid PRIMARY KEY);
INSERT INTO canonical.protocol VALUES ('{PROTOCOL}');
ALTER TABLE canonical.protocol ENABLE ROW LEVEL SECURITY;
CREATE SCHEMA supabase_migrations;
CREATE TABLE supabase_migrations.schema_migrations(
  version text PRIMARY KEY,
  name text NOT NULL
);
INSERT INTO supabase_migrations.schema_migrations(version, name) VALUES
  {ledger_sql};
"""
    )
    sql_admin(
        f"""
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
GRANT kdb_runtime, kdb_ingest_writer, kdb_reviewer TO postgres WITH ADMIN OPTION;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;
ALTER DATABASE {DB} SET search_path = public, extensions;
""",
        db=DB,
    )


def truthy(value: str) -> bool:
    return value in {"t", "true"}


def exec_priv(role: str, signature: str) -> bool:
    return truthy(must(f"SELECT has_function_privilege('{role}', '{signature}', 'EXECUTE');"))


def default_acl_snapshot() -> str:
    return must(
        """
SELECT coalesce((
  SELECT jsonb_agg(x ORDER BY x->>'role', x->>'nsp', x->>'objtype')
  FROM (
    SELECT jsonb_build_object(
      'role', r.rolname,
      'nsp', coalesce(n.nspname, ''),
      'objtype', d.defaclobjtype,
      'acl', d.defaclacl::text
    ) x
    FROM pg_default_acl d
    JOIN pg_roles r ON r.oid = d.defaclrole
    LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
  ) s
), '[]'::jsonb)::text;
"""
    )


def runtime_execute_names() -> str:
    if not truthy(must("SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime');")):
        return ""
    return must(
        """
SELECT coalesce(string_agg(n.nspname || '.' || p.proname, ',' ORDER BY 1), '')
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
  AND has_function_privilege('kdb_ingest_runtime', p.oid, 'EXECUTE');
"""
    )


def assert_runtime_execute_never(label: str) -> None:
    names = runtime_execute_names()
    if names:
        raise SystemExit(f"{label} runtime EXECUTE visible: {names}")
    print(f"NEG_RUNTIME_EXECUTE_NEVER_AFTER_COMMIT {label} PASS")


def ingest_probe() -> str:
    return f"""
SELECT kdb_ops.ingest_source(
  '{uuid.uuid4()}'::uuid, '{uuid.uuid4()}'::uuid, 'TENANT_A', 'KDB',
  'idem-stage', '{hashlib.sha256(b'stage').hexdigest()}', 'LICENSED_DOCUMENT',
  'synthetic://kdb/a1/stage', '{hashlib.sha256(b'a1-stage-bytes').hexdigest()}',
  '{{"rights_status":"ADMITTED"}}'::jsonb, '{hashlib.sha256(b'r').hexdigest()}',
  'PRINCIPAL_REF_A1', 'ACCESS_REF_A1', 'kdb_knowledge_intake',
  '{uuid.uuid4()}'::uuid, TIMESTAMPTZ '2026-11-21T00:00:00Z');
"""


def assert_a0_restored(defacl0: str, crypto0: dict) -> None:
    if default_acl_snapshot() != defacl0:
        raise SystemExit(f"pg_default_acl drifted from A0: {default_acl_snapshot()}")
    leftover = must(
        """
SELECT coalesce(string_agg(rolname, ',' ORDER BY rolname), '')
FROM pg_roles
WHERE rolname IN ('kdb_schema_owner','kdb_command_owner','kdb_ingest_runtime','kdb_migrator');
"""
    )
    if leftover:
        raise SystemExit(f"rollback left A1 roles {leftover}")
    if must(
        """
SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops');
"""
    ) != "0":
        raise SystemExit("rollback left KDB functions")
    kept = must(
        """
SELECT count(*) FROM pg_roles
WHERE rolname IN ('kdb_runtime','kdb_ingest_writer','kdb_reviewer');
"""
    )
    if kept != "3":
        raise SystemExit("rollback dropped pre-existing kdb roles")
    if must("SELECT count(*) FROM canonical.protocol;") != "1":
        raise SystemExit("rollback disturbed canonical.protocol")
    if must("SELECT protocol_id::text FROM canonical.protocol;") != PROTOCOL:
        raise SystemExit("canonical.protocol id drifted")
    if must("SELECT count(*) FROM supabase_migrations.schema_migrations;") != "7":
        raise SystemExit("rollback disturbed schema_migrations ledger")
    if must(
        """
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
  AND c.relkind='r';
"""
    ) != "12":
        raise SystemExit("rollback dropped A0 tables")
    if hosted_pgcrypto_row() != crypto0:
        raise SystemExit("rollback mutated pgcrypto")


def membership_inventory() -> list:
    raw = must(
        """
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'role', r.rolname, 'member', m.rolname,
  'admin', am.admin_option, 'inherit', am.inherit_option, 'set', am.set_option
) ORDER BY r.rolname, m.rolname, am.admin_option, am.inherit_option, am.set_option), '[]'::jsonb)::text
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.roleid
JOIN pg_roles m ON m.oid = am.member
WHERE r.rolname IN ('kdb_schema_owner','kdb_command_owner','kdb_ingest_runtime','kdb_migrator');
"""
    )
    return json.loads(raw)


def after_commit_guard(label: str) -> str:
    return f"""
DO $after_{label}$
BEGIN
  IF EXISTS (
       SELECT 1 FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
         AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime')
         AND has_function_privilege('kdb_ingest_runtime', p.oid, 'EXECUTE')
     ) THEN
    RAISE EXCEPTION 'A1_RUNTIME_EXECUTE_LEAK_{label}';
  END IF;
END
$after_{label}$;
SELECT '{label}' AS after_commit_label, pg_backend_pid() AS session_pid;
"""


def assert_owner_set_inherit(role: str) -> None:
    rows = [row for row in membership_inventory() if row["role"] == role and row["member"] == "postgres"]
    if not any(row["set"] and row["inherit"] for row in rows):
        raise SystemExit(f"{role} missing INHERIT TRUE + SET TRUE for postgres: {rows}")


def main() -> None:
    assert_admitted_unit()
    pins = pin_sources()
    start_container()
    try:
        ver = sql_admin("SHOW server_version;").stdout.strip()
        print("server_version", ver)
        if not ver.startswith("17."):
            raise SystemExit("not PostgreSQL 17")
        seed_hosted_shaped()
        identity = json.loads(
            must(
                """
SELECT jsonb_build_object(
  'user', current_user,
  'session', session_user,
  'super', (SELECT rolsuper FROM pg_roles WHERE rolname = current_user),
  'createrole', (SELECT rolcreaterole FROM pg_roles WHERE rolname = current_user),
  'createdb', (SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user),
  'allow_system_table_mods', current_setting('allow_system_table_mods'),
  'createrole_self_grant', current_setting('createrole_self_grant', true)
);
"""
            )
        )
        print("HOSTED_LIKE_APPLY_IDENTITY", json.dumps(identity, sort_keys=True))
        if identity["user"] != "postgres" or identity["session"] != "postgres":
            raise SystemExit("apply identity is not postgres")
        if identity["super"] is not False:
            raise SystemExit("hosted-like postgres must not be superuser")
        if identity["allow_system_table_mods"] != "off":
            raise SystemExit("allow_system_table_mods must be off")
        if identity["createrole"] is not True or identity["createdb"] is not True:
            raise SystemExit("hosted-like postgres needs CREATEROLE and CREATEDB")
        if identity["createrole_self_grant"] not in ("", None):
            raise SystemExit(
                f"hosted-like createrole_self_grant must start empty, got {identity['createrole_self_grant']!r}"
            )
        print("HOSTED_LIKE_POSTGRES_NOSUPERUSER PASS")
        print("ALLOW_SYSTEM_TABLE_MODS_OFF PASS")
        print("HOSTED_LIKE_CREATEROLE_SELF_GRANT_EMPTY PASS")
        session_set = sql("SET createrole_self_grant = 'set'; SHOW createrole_self_grant;")
        if session_set.stdout.strip() != "set":
            raise SystemExit(f"hosted-like postgres cannot SET createrole_self_grant: {session_set.stdout!r}")
        sql("RESET createrole_self_grant;")
        if must("SHOW createrole_self_grant;") != "":
            raise SystemExit("RESET createrole_self_grant did not return empty")
        print("SESSION_SET_CREATEROLE_SELF_GRANT_AS_POSTGRES PASS")
        must_fail(
            """
DELETE FROM pg_catalog.pg_default_acl d
USING pg_namespace n
WHERE d.defaclnamespace = n.oid AND n.nspname = 'kdb_ops';
""",
            "permission denied",
        )
        print("NEG_PG_DEFAULT_ACL_CATALOG_DML_DENIED PASS")
        if "extensions" not in must("SHOW search_path;"):
            raise SystemExit("hosted-like search_path missing extensions")
        crypto0 = hosted_pgcrypto_row()
        print("PGCRYPTO_PRE", json.dumps(crypto0, sort_keys=True))
        if crypto0 != HOSTED_PGCRYPTO:
            raise SystemExit(f"hosted metadata mismatch {crypto0} != {HOSTED_PGCRYPTO}")
        if truthy(must("SELECT has_schema_privilege('public', 'extensions', 'USAGE');")):
            raise SystemExit("PUBLIC USAGE on extensions must stay false")
        apply_file(SQL001, "FIXTURE_SEED_SQL001_DISPOSABLE_ONLY")
        if must(
            """
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
  AND c.relkind='r';
"""
        ) != "12":
            raise SystemExit("A0 table count")
        defacl0 = default_acl_snapshot()
        print("A0_DEFAULT_ACL", defacl0)
        print("FIXTURE_A0_SEEDED")

        print("=== ARM_A_BASELINE empty createrole_self_grant ===")
        arm_a = sql(SQL002.read_text(), check=False)
        arm_a_blob = (arm_a.stdout or "") + (arm_a.stderr or "")
        if arm_a.returncode == 0:
            raise SystemExit("ARM_A expected SQL002 to fail under empty createrole_self_grant")
        if 'must be able to SET ROLE "kdb_schema_owner"' not in arm_a_blob:
            raise SystemExit(f"ARM_A wrong error: {arm_a_blob}")
        leftover = must(
            """
SELECT coalesce(string_agg(rolname, ',' ORDER BY rolname), '')
FROM pg_roles
WHERE rolname IN ('kdb_schema_owner','kdb_command_owner','kdb_ingest_runtime','kdb_migrator');
"""
        )
        if leftover:
            raise SystemExit(f"ARM_A left A1 roles {leftover}")
        if membership_inventory():
            raise SystemExit(f"ARM_A left A1 memberships {membership_inventory()}")
        assert_a0_restored(defacl0, crypto0)
        print("ARM_A_SQL002_SET_ROLE_FAIL_AND_A0_ROLLBACK PASS")

        guc = f"SELECT set_config('kdb.hosted_a1_stage','{STAGE}', false);\n"
        print("=== ARM_B_CANDIDATE session inherit,set + one persistent session ===")
        arm_b = sql(
            "\n".join(
                [
                    "SELECT pg_backend_pid() AS arm_b_open_pid;",
                    "SET createrole_self_grant = 'inherit, set';",
                    "SHOW createrole_self_grant;",
                    guc,
                    SQL002.read_text(),
                    after_commit_guard("SQL002"),
                    ACL.read_text(),
                    after_commit_guard("ACL"),
                    ATOMIC.read_text(),
                    after_commit_guard("ATOMIC"),
                    "RESET createrole_self_grant;",
                    P4.read_text(),
                    after_commit_guard("P4"),
                    HOLD.read_text(),
                    after_commit_guard("HOLD"),
                    "SELECT pg_backend_pid() AS arm_b_close_pid;",
                    "SHOW createrole_self_grant;",
                ]
            )
        )
        pids = [line.strip() for line in arm_b.stdout.splitlines() if line.strip().isdigit()]
        if len(set(pids)) != 1:
            raise SystemExit(f"ARM_B not one persistent backend pid: {pids}")
        print("ARM_B_ONE_PERSISTENT_SESSION", pids[0])
        print("ARM_B_MEMBERSHIPS", json.dumps(membership_inventory(), sort_keys=True))
        assert_owner_set_inherit("kdb_schema_owner")
        assert_owner_set_inherit("kdb_command_owner")
        assert_owner_set_inherit("kdb_ingest_runtime")
        assert_owner_set_inherit("kdb_migrator")
        print("ARM_B_MEMBERSHIP_ALLOWLIST PASS")
        print("NOTE_INGEST_RUNTIME_AND_MIGRATOR_INHERIT_REQUIRED_FOR_FROZEN_DROP_OWNED")
        assert_runtime_execute_never("AFTER_HOLD")
        if truthy(must("SELECT kdb_ops.security_context_ready();")):
            raise SystemExit("security_context_ready not false")
        for signature in (INGEST, PROPOSE, HANDOFF, WRAPPER):
            if exec_priv("kdb_ingest_runtime", signature):
                raise SystemExit(f"runtime EXECUTE remained on {signature}")
            for role in ("anon", "authenticated", "service_role", "public"):
                if exec_priv(role, signature):
                    raise SystemExit(f"{role} EXECUTE on {signature}")
        print("NEG_O1_O2_O3_RUNTIME_AFTER_P3 PASS")

        sql(
            """
SET ROLE kdb_command_owner;
CREATE FUNCTION kdb_ops.a1_stage_pack_helper()
RETURNS integer
LANGUAGE sql
AS $fn$ SELECT 1 $fn$;
RESET ROLE;
"""
        )
        if exec_priv("kdb_ingest_runtime", HELPER) or exec_priv("public", HELPER):
            raise SystemExit("future helper inherited EXECUTE")
        for role in ("anon", "authenticated", "service_role"):
            if exec_priv(role, HELPER):
                raise SystemExit(f"{role} EXECUTE on future helper")
        print("NEG_FUTURE_HELPER_CREATE_EXECUTE_DENIED PASS")
        sql("DROP FUNCTION kdb_ops.a1_stage_pack_helper();")

        digest_hex = must(
            "SET ROLE kdb_migrator; "
            "SELECT encode(kdb_ops.kdb_digest(convert_to('kdb','UTF8'),'sha256'),'hex'); "
            "RESET ROLE;"
        )
        if len(digest_hex) != 64:
            raise SystemExit(f"wrapper digest failed: {digest_hex}")
        print("WRAPPER_MIGRATOR_EXECUTE PASS")

        must_fail(
            ingest_probe(),
            "permission denied",
            "denied",
            "KDB_SECURITY_CONTEXT_NOT_CONFIGURED",
            user="kdb_ingest_runtime",
        )
        print("NEG_RUNTIME_INGEST_FAIL_CLOSED PASS")

        crypto1 = hosted_pgcrypto_row()
        if crypto1 != crypto0:
            raise SystemExit(f"pgcrypto ACL changed {crypto0} -> {crypto1}")
        if not truthy(must(f"SELECT has_function_privilege('public','{DIGEST}','EXECUTE');")):
            raise SystemExit("extensions.digest PUBLIC EXECUTE mutated")
        for role in ("anon", "authenticated", "service_role"):
            if not exec_priv(role, DIGEST):
                raise SystemExit(f"{role} lost EXECUTE on digest")
            if not truthy(must(f"SELECT has_schema_privilege('{role}', 'extensions', 'USAGE');")):
                raise SystemExit(f"{role} lost USAGE on extensions")
        if truthy(must("SELECT has_schema_privilege('public', 'extensions', 'USAGE');")):
            raise SystemExit("PUBLIC USAGE on extensions appeared")
        print("NEG_PUBLIC_EXECUTE_TRUE_UNCHANGED PASS")

        apply_file(ROLLBACK, "A1_ROLLBACK", prefix=guc)
        assert_a0_restored(defacl0, crypto0)
        print("ROLLBACK_RESTORES_A0_DEFAULT_ACL_EQUALITY PASS")
        print("ROLLBACK_RESTORES_A0_KEEPING_LEDGER_PROTOCOL_SHARED_ACL PASS")
        print(json.dumps(pins, indent=2))
        print("PASS_PG17_A1_HOSTED_ROLE_PARITY_LOCAL_01")
        print("NOTE_HOSTED_UJDX_NOT_MUTATED")
        print("NOTE_SQL001_HOSTED_NOT_REPLAYED")
        print("NOTE_NO_ALTER_ROLE_SET_CREATEROLE_SELF_GRANT")
        print("NOTE_FOUNDER_HOSTED_A1_STAGE_GRANT_CONSUMED")
    finally:
        sh("docker", "rm", "-f", NAME, check=False)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--write-admitted-unit":
        write_admitted_unit()
    else:
        main()
