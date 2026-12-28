#!/usr/bin/env python3
"""Isolated PG17 A1 roles, creator/default ACL, and O1/O2/O3 path.

Local replica of hosted A0 SQL001 only. Never reconnects to ujdzahwlximlmndexgmx.
Never rewrites frozen SQL001/002/003/P3/P4/P25/A04 sources.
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
NAME = "kdb-a1-" + uuid.uuid4().hex[:12]
SQL = ROOT / "database" / "migrations" / "kdb"
FROZEN = [
    SQL / "20261023140000__kdb_m01_001__core_foundation.sql",
    SQL / "20261023140100__kdb_m01_002__security_boundary.sql",
    SQL / "20261023140200__kdb_m01_003__api_boundary.sql",
    SQL / "20261024190000__kdb_m01_p3__fail_closed_security.sql",
    SQL / "20261024220000__kdb_m01_p4__digest_oracle_integrity.sql",
    ROOT / "tests/kdb/fixtures/p25_creator_default_acl_candidate.sql",
    ROOT / "database/migrations/kdb/candidates/202611070001__a04_disposable_recovery_candidate.sql",
]
ADDITIVE = ROOT / "tests/kdb/fixtures/a1_creator_default_acl_additive.sql"
BOOT = ROOT / "tests/kdb/pg17_disposable_bootstrap.sql"
INGEST = (
    "kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,"
    "jsonb,text,text,text,text,uuid,timestamptz)"
)
PROPOSE = (
    "kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,"
    "jsonb,jsonb,text,text,uuid)"
)
HANDOFF = "kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid)"
HELPER = "kdb_ops.a1_no_runtime_default_grant()"
UNTRUSTED = ("anon", "authenticated", "service_role")


def sh(*args: str, check: bool = True, input: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(args, check=check, text=True, capture_output=True, input=input)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def git_blob(rev_path: str) -> str:
    return sh("git", "-C", str(ROOT), "rev-parse", rev_path).stdout.strip()


def pin_frozen() -> dict[str, str]:
    head = sh("git", "-C", str(ROOT), "rev-parse", "HEAD").stdout.strip()
    if head != PINNED_HEAD:
        raise SystemExit(f"HEAD {head} != pinned {PINNED_HEAD}")
    pins = {}
    for path in FROZEN:
        rel = path.relative_to(ROOT).as_posix()
        work = sh("git", "-C", str(ROOT), "hash-object", rel).stdout.strip()
        committed = git_blob(f"HEAD:{rel}")
        if work != committed:
            raise SystemExit(f"frozen source drifted {rel}: {work} != {committed}")
        pins[rel] = {"git_blob": committed, "sha256": sha256_file(path)}
        print(f"FROZEN_PIN {rel} blob={committed} sha256={pins[rel]['sha256']}")
    return pins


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
            "postgres",
        ],
        input=text,
        text=True,
        capture_output=True,
    )
    if check and proc.returncode:
        raise RuntimeError(f"psql {user} rc={proc.returncode}: {proc.stderr or proc.stdout}")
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


def q(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def ingest_sql(
    command_id: str,
    submission_id: str,
    tenant: str,
    rights: dict,
    *,
    request_sha: str | None = None,
    purpose: str = "kdb_knowledge_intake",
    locator: str | None = None,
) -> str:
    rights_json = json.dumps(rights, separators=(",", ":"), sort_keys=True)
    rights_sha = hashlib.sha256(rights_json.encode()).hexdigest()
    content_sha = hashlib.sha256(b"a1-synthetic-bytes").hexdigest()
    req = request_sha or hashlib.sha256(command_id.encode()).hexdigest()
    loc = locator or f"synthetic://kdb/a1/{command_id}"
    return f"""
SELECT kdb_ops.ingest_source(
  '{command_id}'::uuid, '{submission_id}'::uuid, {q(tenant)}, 'KDB',
  {q('idem-' + command_id[:8])}, {q(req)}, 'LICENSED_DOCUMENT', {q(loc)},
  {q(content_sha)}, {q(rights_json)}::jsonb, {q(rights_sha)},
  'PRINCIPAL_REF_A1', 'ACCESS_REF_A1', {q(purpose)}, '{command_id}'::uuid,
  TIMESTAMPTZ '2026-11-21T00:00:00Z');
"""


def has_exec(role: str, signature: str) -> bool:
    return must(f"SELECT has_function_privilege({q(role)}, {q(signature)}, 'EXECUTE');") in {
        "t",
        "true",
    }


def ext_fingerprint() -> str:
    return must(
        """
SELECT extname||'|'||n.nspname||'|'||COALESCE(p.proacl::text,'NULL')
FROM pg_extension e
JOIN pg_namespace n ON n.oid=e.extnamespace
LEFT JOIN pg_proc p ON p.proname='digest' AND p.pronamespace=n.oid
  AND pg_get_function_identity_arguments(p.oid)='bytea, text'
WHERE extname='pgcrypto';
"""
    )


def legacy_fingerprint() -> str:
    return must(
        """
SELECT concat_ws('|',
  (SELECT count(*) FROM canonical.protocol),
  (SELECT count(*) FROM synthetic_migration_registry.ledger),
  (SELECT nspacl::text FROM pg_namespace WHERE nspname='canonical'),
  (SELECT relacl::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='canonical' AND c.relname='protocol'));
"""
    )


def public_schema_acl() -> str:
    return must("SELECT nspacl::text FROM pg_namespace WHERE nspname='public';")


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
        "postgres:17",
    )
    for _ in range(60):
        logs = subprocess.run(
            ["docker", "logs", NAME], text=True, capture_output=True
        )
        blob = (logs.stdout or "") + (logs.stderr or "")
        if (
            "database system is ready to accept connections" in blob
            and "PostgreSQL init process complete" in blob
            and sql("SELECT 1", check=False).returncode == 0
        ):
            mode = sh(
                "docker", "inspect", "-f", "{{.HostConfig.NetworkMode}}", NAME
            ).stdout.strip()
            if mode != "none":
                raise SystemExit(f"network isolation failed: {mode}")
            return
        time.sleep(0.5)
    raise SystemExit("postgres not ready")


def seed_legacy() -> None:
    sql(BOOT.read_text())
    sql(
        """
CREATE SCHEMA canonical;
CREATE TABLE canonical.protocol(id integer PRIMARY KEY);
INSERT INTO canonical.protocol VALUES (1);
ALTER TABLE canonical.protocol ENABLE ROW LEVEL SECURITY;
CREATE SCHEMA synthetic_migration_registry;
CREATE TABLE synthetic_migration_registry.ledger(version text PRIMARY KEY);
INSERT INTO synthetic_migration_registry.ledger(version) VALUES
  ('20261012105203'),('20261022210310'),('20261022210536'),
  ('20261022211240'),('hist5'),('hist6');
"""
    )


def apply_file(path: Path, label: str, prefix: str = "") -> None:
    print(f"APPLY {label} {path.name}")
    sql(prefix + path.read_text())


def main() -> None:
    pins = pin_frozen()
    additive_sha = sha256_file(ADDITIVE)
    print("ADDITIVE_SHA256", additive_sha)
    start_container()
    try:
        ver = must("SHOW server_version;")
        print("server_version", ver)
        if not ver.startswith("17."):
            raise SystemExit("not PostgreSQL 17")
        seed_legacy()
        ext0 = ext_fingerprint()
        pub0 = public_schema_acl()
        leg0 = legacy_fingerprint()
        print("EXT_PRE", ext0)
        print("PUBLIC_PRE", pub0)
        print("LEGACY_PRE", leg0)

        apply_file(FROZEN[0], "A0_SQL001_LOCAL_REPLICA")
        a0_tables = must(
            """
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
  AND c.relkind='r';
"""
        )
        if a0_tables != "12":
            raise SystemExit(f"A0 tables {a0_tables}")
        print("A0_FOUNDATION_LOCAL 12_TABLES")
        must_fail(FROZEN[0].read_text(), "already exists")
        print("A0_NO_RERUN PASS")

        apply_file(FROZEN[1], "A1_SQL002")
        must_fail(ADDITIVE.read_text(), "A1_DISPOSABLE_GUARD_REQUIRED")
        print("A1_ADDITIVE_GUARD PASS")
        apply_file(
            ADDITIVE,
            "A1_ADDITIVE_DEFAULT_ACL",
            prefix="SELECT set_config('kdb.a1_disposable','1',false);\n",
        )
        apply_file(FROZEN[2], "A1_SQL003")

        for role, login, inherit in (
            ("kdb_schema_owner", False, True),
            ("kdb_command_owner", False, True),
            ("kdb_ingest_runtime", True, False),
        ):
            row = must(
                f"SELECT rolcanlogin||'|'||rolinherit||'|'||rolbypassrls||'|'||rolsuper "
                f"FROM pg_roles WHERE rolname={q(role)};"
            )
            expected = (
                f"{str(login).lower()}|{str(inherit).lower()}|false|false"
            )
            if row != expected:
                raise SystemExit(f"role graph {role}={row} expected {expected}")
        print("A1_ROLE_GRAPH PASS")

        for signature in (INGEST, PROPOSE, HANDOFF):
            meta = must(
                f"""
SELECT p.prosecdef||'|'||pg_get_userbyid(p.proowner)||'|'||array_to_string(p.proconfig,',')
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='kdb_ops' AND p.oid = {q(signature)}::regprocedure;
"""
            )
            if not meta.startswith("true|kdb_command_owner|search_path=pg_catalog"):
                raise SystemExit(f"definer {signature} {meta}")
            if has_exec("public", signature) or any(has_exec(r, signature) for r in UNTRUSTED):
                raise SystemExit(f"public/runtime-adjacent EXECUTE on {signature}")
            if not has_exec("kdb_ingest_runtime", signature):
                raise SystemExit(f"runtime missing EXECUTE before P3 {signature}")
        print("A1_SQL003_DEFINER_AND_EXECUTE PASS")

        sql(
            """
SET ROLE kdb_command_owner;
CREATE FUNCTION kdb_ops.a1_no_runtime_default_grant()
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$ SELECT 1 $$;
RESET ROLE;
"""
        )
        if has_exec("kdb_ingest_runtime", HELPER):
            raise SystemExit("runtime EXECUTE on helper without explicit GRANT")
        if has_exec("public", HELPER) or any(has_exec(role, HELPER) for role in UNTRUSTED):
            raise SystemExit("PUBLIC/untrusted EXECUTE on helper")
        default_acl = must(
            """
SELECT COALESCE((
  SELECT string_agg(defaclacl::text, ',')
  FROM pg_default_acl
  WHERE defaclrole = 'kdb_command_owner'::regrole
), '');
"""
        )
        if "kdb_ingest_runtime" in default_acl:
            raise SystemExit(f"command_owner default ACL still grants runtime: {default_acl}")
        runtime_grantee = must(
            """
SELECT count(*)::text
FROM pg_default_acl d
CROSS JOIN LATERAL aclexplode(d.defaclacl) a
WHERE a.grantee = 'kdb_ingest_runtime'::regrole
  AND d.defaclrole <> 'kdb_ingest_runtime'::regrole
  AND a.privilege_type = 'EXECUTE';
"""
        )
        if runtime_grantee != "0":
            raise SystemExit(
                f"pg_default_acl still grants EXECUTE to kdb_ingest_runtime: {runtime_grantee}"
            )
        print("NEG_FUTURE_DEFAULT_GRANT PASS")

        admitted = {
            "rights_status": "ADMITTED",
            "rights_basis": "synthetic-test-license",
            "allowed_purposes": ["kdb_knowledge_intake"],
            "media_type": "application/octet-stream",
        }
        blocked = dict(admitted, rights_status="BLOCKED")
        cmd_id = str(uuid.uuid4())
        sub_id = str(uuid.uuid4())
        print("NEG_SUPERUSER_PRINCIPAL")
        must_fail(ingest_sql(cmd_id, sub_id, "TENANT_A", admitted), "KDB_PRINCIPAL_DENIED")
        print("NEG_SET_ROLE_NOT_SESSION")
        must_fail(
            "SET ROLE kdb_ingest_runtime;\n"
            + ingest_sql(str(uuid.uuid4()), str(uuid.uuid4()), "TENANT_A", admitted),
            "KDB_PRINCIPAL_DENIED",
            "permission denied",
        )
        print("NEG_RIGHTS")
        must_fail(
            ingest_sql(str(uuid.uuid4()), str(uuid.uuid4()), "TENANT_A", blocked),
            "KDB_RIGHTS_NOT_ADMITTED",
            user="kdb_ingest_runtime",
        )
        print("NEG_TENANT")
        must_fail(
            ingest_sql(str(uuid.uuid4()), str(uuid.uuid4()), "", admitted),
            "KDB_CONTEXT_REQUIRED",
            user="kdb_ingest_runtime",
        )
        print("NEG_PURPOSE")
        must_fail(
            ingest_sql(
                str(uuid.uuid4()),
                str(uuid.uuid4()),
                "TENANT_A",
                admitted,
                purpose="other_purpose",
            ),
            "KDB_RIGHTS_NOT_ADMITTED",
            user="kdb_ingest_runtime",
        )
        first = str(uuid.uuid4())
        first_sub = str(uuid.uuid4())
        req = hashlib.sha256(b"a1-replay-a").hexdigest()
        other = hashlib.sha256(b"a1-replay-b").hexdigest()
        must(ingest_sql(first, first_sub, "TENANT_A", admitted, request_sha=req), "kdb_ingest_runtime")
        print("NEG_REPLAY")
        must_fail(
            ingest_sql(first, str(uuid.uuid4()), "TENANT_A", admitted, request_sha=other),
            "KDB_IDEMPOTENCY_CONFLICT",
            user="kdb_ingest_runtime",
        )
        print("A1_SQL003_NEGATIVES PASS")

        unknown = "kdb_a1_unknown_creator"
        sql(
            f"""
CREATE ROLE {unknown} LOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA kdb_ops TO {unknown};
"""
        )
        must_fail(
            "CREATE FUNCTION kdb_ops.a1_unknown() RETURNS integer LANGUAGE sql "
            "SET search_path = pg_catalog AS $$ SELECT 1 $$;",
            "permission denied",
            "must be owner",
            user=unknown,
        )
        print("NEG_CREATOR PASS")

        apply_file(FROZEN[3], "A1_P3_FAIL_CLOSED")
        apply_file(FROZEN[4], "A1_P4_DIGEST")
        for signature in (INGEST, PROPOSE, HANDOFF, HELPER):
            if has_exec("kdb_ingest_runtime", signature):
                raise SystemExit(f"runtime still has EXECUTE after P3 {signature}")
        if must("SELECT kdb_ops.security_context_ready();") not in {"f", "false"}:
            raise SystemExit("security_context_ready not false")
        must_fail(
            ingest_sql(str(uuid.uuid4()), str(uuid.uuid4()), "TENANT_A", admitted),
            "permission denied",
            "denied",
            "KDB_SECURITY_CONTEXT_NOT_CONFIGURED",
            user="kdb_ingest_runtime",
        )
        print("A1_P3_FAIL_CLOSED PASS")

        if ext_fingerprint() != ext0:
            raise SystemExit(f"extension ACL changed {ext0} -> {ext_fingerprint()}")
        if public_schema_acl() != pub0:
            raise SystemExit("public schema ACL changed")
        if legacy_fingerprint() != leg0:
            raise SystemExit("legacy objects changed")
        print("LEGACY_AND_EXTENSION_UNCHANGED PASS")

        piac = sh(
            sys.executable,
            str(ROOT / "tests/kdb/test_piac_fail_closed.py"),
            check=False,
        )
        if piac.returncode != 0:
            sys.stderr.write(piac.stdout)
            sys.stderr.write(piac.stderr)
            raise SystemExit("PIAC fail-closed unit tests failed")
        print("NEG_PIAC PASS")

        print("MIGRATION_ORDER bootstrap+legacy -> SQL001 -> SQL002 -> A1_ACL -> SQL003 -> P3 -> P4")
        print("HOSTED_A0_PIN 20261121111106 kdb_m01_001_core_foundation_a0 ujdzahwlximlmndexgmx NOT_REPLAYED")
        print("ADDITIVE_SHA256", additive_sha)
        print(json.dumps({"frozen": pins, "additive_sha256": additive_sha}, indent=2))
        print("PASS_PG17_A1_ROLES_ACL_COMMANDS")
        print("NOTE_HOSTED_SQL002_003_NOT_EXECUTED")
        print("NOTE_NO_MERGE_NO_PRODUCTION")
    finally:
        sh("docker", "rm", "-f", NAME, check=False)


if __name__ == "__main__":
    main()
