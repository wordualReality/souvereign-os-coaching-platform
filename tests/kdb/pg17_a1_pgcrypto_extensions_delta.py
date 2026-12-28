#!/usr/bin/env python3
"""A1 delta: hosted-shaped pgcrypto in schema extensions with PUBLIC EXECUTE.

Live hosted A0 on ujdzahwlximlmndexgmx keeps pgcrypto in extensions and
extensions.digest(bytea,text) PUBLIC EXECUTE=true (anon, authenticated,
service_role EXECUTE true; schema USAGE true). This delta seeds that ACL.
It does not REVOKE PUBLIC on the shared digest, does not apply A04 P3/P4
(those require public_execute=false), and does not reconnect to hosted.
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
NAME = "kdb-a1-ext-" + uuid.uuid4().hex[:12]
DB = "kdb_a04_disposable"
SQL = ROOT / "database" / "migrations" / "kdb"
SQL001 = SQL / "20261023140000__kdb_m01_001__core_foundation.sql"
SQL002 = SQL / "20261023140100__kdb_m01_002__security_boundary.sql"
SQL003 = SQL / "20261023140200__kdb_m01_003__api_boundary.sql"
P3 = SQL / "20261024190000__kdb_m01_p3__fail_closed_security.sql"
P4 = SQL / "20261024220000__kdb_m01_p4__digest_oracle_integrity.sql"
P3_EXT = SQL / "candidates/202611070002__a04_p3_extensions_disposable.sql"
P4_EXT = SQL / "candidates/202611070003__a04_p4_extensions_disposable.sql"
ADDITIVE = ROOT / "tests/kdb/fixtures/a1_creator_default_acl_additive.sql"
LOCAL_P3 = ROOT / "tests/kdb/fixtures/a1_p3_hosted_pgcrypto_public_execute_true.sql"
EXPORT_EXPECTED = ROOT / "tests/kdb/fixtures/a04_catalog_export_expected.v1.json"
INGEST = (
    "kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,"
    "jsonb,text,text,text,text,uuid,timestamptz)"
)
WRAPPER = "kdb_ops.a1_hosted_digest(bytea,text)"
DIGEST = "extensions.digest(bytea,text)"
REPAIRED_SOURCES = (
    ADDITIVE,
    ROOT / "tests/kdb/pg17_a1_roles_acl_commands.py",
    ROOT / "docs/kdb/m01/A1_LOCAL_ROLES_ACL_COMMANDS.md",
    ROOT / ".github/workflows/kdb-m01-pg17.yml",
    Path(__file__),
    LOCAL_P3,
)
HOSTED_PGCRYPTO = {
    "extension": "pgcrypto",
    "namespace": "extensions",
    "signature": "digest(bytea,text)",
    "owner_execute": True,
    "public_execute": True,
}


def sh(*args: str, check: bool = True, input: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(args, check=check, text=True, capture_output=True, input=input)


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def report_repaired_sources() -> dict[str, str]:
    head = sh("git", "-C", str(ROOT), "rev-parse", "HEAD").stdout.strip()
    if head != PINNED_HEAD:
        raise SystemExit(f"HEAD {head} != pinned {PINNED_HEAD}")
    hashes = {}
    for path in REPAIRED_SOURCES:
        rel = path.relative_to(ROOT).as_posix()
        hashes[rel] = sha256_file(path)
        print(f"REPAIRED_SOURCE {rel} sha256={hashes[rel]}")
    return hashes


def pin_frozen() -> dict[str, str]:
    pins = {}
    for path in (SQL001, SQL002, SQL003, P3, P4, P3_EXT, P4_EXT):
        rel = path.relative_to(ROOT).as_posix()
        work = sh("git", "-C", str(ROOT), "hash-object", rel).stdout.strip()
        committed = sh("git", "-C", str(ROOT), "rev-parse", f"HEAD:{rel}").stdout.strip()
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
            DB,
        ],
        input=text,
        text=True,
        capture_output=True,
    )
    if check and proc.returncode:
        raise RuntimeError(f"psql {user} rc={proc.returncode}: {proc.stderr or proc.stdout}")
    return proc


def sql_postgres(text: str, check: bool = True) -> subprocess.CompletedProcess:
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
            "postgres",
            "-d",
            "postgres",
        ],
        input=text,
        text=True,
        capture_output=True,
    )
    if check and proc.returncode:
        raise RuntimeError(f"psql postgres rc={proc.returncode}: {proc.stderr or proc.stdout}")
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
        logs = subprocess.run(["docker", "logs", NAME], text=True, capture_output=True)
        blob = (logs.stdout or "") + (logs.stderr or "")
        ready = sql_postgres("SELECT 1", check=False)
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
    sql_postgres(f"CREATE DATABASE {DB};")
    sql(
        """
CREATE ROLE anon NOLOGIN NOBYPASSRLS;
CREATE ROLE authenticated NOLOGIN NOBYPASSRLS;
CREATE ROLE service_role NOLOGIN NOBYPASSRLS;
CREATE SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;
ALTER DATABASE kdb_a04_disposable SET search_path = public, extensions;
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


def a04_guard_prefix() -> str:
    return "CREATE TEMP TABLE kdb_a04_disposable_guard(marker int);\n"


def apply_file(path: Path, label: str, prefix: str = "") -> None:
    print(f"APPLY {label} {path.name}")
    sql(prefix + path.read_text())


def ingest_probe() -> str:
    return f"""
SELECT kdb_ops.ingest_source(
  '{uuid.uuid4()}'::uuid, '{uuid.uuid4()}'::uuid, 'TENANT_A', 'KDB',
  'idem-ext', '{hashlib.sha256(b'ext').hexdigest()}', 'LICENSED_DOCUMENT',
  'synthetic://kdb/a1/ext', '{hashlib.sha256(b'a1-synthetic-bytes').hexdigest()}',
  '{{"rights_status":"ADMITTED"}}'::jsonb, '{hashlib.sha256(b'r').hexdigest()}',
  'PRINCIPAL_REF_A1', 'ACCESS_REF_A1', 'kdb_knowledge_intake',
  '{uuid.uuid4()}'::uuid, TIMESTAMPTZ '2026-11-21T00:00:00Z');
"""


def main() -> None:
    repaired = report_repaired_sources()
    pins = pin_frozen()
    expected_export = json.loads(EXPORT_EXPECTED.read_text())["pgcrypto"]
    start_container()
    try:
        ver = sql_postgres("SHOW server_version;").stdout.strip()
        print("server_version", ver)
        if not ver.startswith("17."):
            raise SystemExit("not PostgreSQL 17")
        seed_hosted_shaped()
        search_path = must("SHOW search_path;")
        print("SEARCH_PATH", search_path)
        if "extensions" not in search_path:
            raise SystemExit(f"hosted-like search_path missing extensions: {search_path}")
        public_digest = must("SELECT to_regprocedure('public.digest(bytea,text)') IS NULL;")
        if public_digest not in {"t", "true"}:
            raise SystemExit("public.digest must not exist in hosted-shaped seed")
        crypto0 = hosted_pgcrypto_row()
        print("PGCRYPTO_PRE", json.dumps(crypto0, sort_keys=True))
        if crypto0 != HOSTED_PGCRYPTO:
            raise SystemExit(f"hosted metadata mismatch {crypto0} != {HOSTED_PGCRYPTO}")
        for role in ("anon", "authenticated", "service_role"):
            if must(
                f"SELECT has_function_privilege('{role}', '{DIGEST}', 'EXECUTE');"
            ) not in {"t", "true"}:
                raise SystemExit(f"{role} missing EXECUTE on {DIGEST}")
            if must(f"SELECT has_schema_privilege('{role}', 'extensions', 'USAGE');") not in {
                "t",
                "true",
            }:
                raise SystemExit(f"{role} missing USAGE on schema extensions")
        if expected_export["namespace"] != "extensions":
            raise SystemExit("read-only export namespace is not extensions")
        if expected_export["digest_signature"] != DIGEST:
            raise SystemExit("read-only export digest signature mismatch")
        if expected_export.get("digest_public_execute") is not False:
            raise SystemExit("stale A04 export fixture unexpectedly matches live PUBLIC EXECUTE")
        print("NOTE_A04_EXPORT_FIXTURE_STALE_PUBLIC_EXECUTE_FALSE")
        print("HOSTED_LIVE_ACL_SEEDED_PUBLIC_EXECUTE_TRUE PASS")

        apply_file(SQL001, "A0_SQL001_LOCAL_REPLICA")
        a0_tables = must(
            """
SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
  AND c.relkind='r';
"""
        )
        if a0_tables != "12":
            raise SystemExit(f"A0 tables {a0_tables}")
        print("A0_SQL001_ON_EXTENSIONS_PGCRYPTO PASS")

        apply_file(SQL002, "A1_SQL002")
        apply_file(
            ADDITIVE,
            "A1_ADDITIVE_DEFAULT_ACL",
            prefix="SELECT set_config('kdb.a1_disposable','1',false);\n",
        )
        apply_file(SQL003, "A1_SQL003")
        print("A1_PREREQ_STACK_APPLIED")

        frozen_p3_err = must_fail(
            P3.read_text(),
            "function public.digest(",
            "public.digest",
            'schema "public" does not exist',
            "does not exist",
        )
        if "public.digest" not in frozen_p3_err and "digest" not in frozen_p3_err.lower():
            raise SystemExit(f"frozen P3 failed for unexpected reason: {frozen_p3_err}")
        print("FROZEN_P3_PUBLIC_DIGEST_REJECTED PASS")

        a04_err = must_fail(
            a04_guard_prefix() + P3_EXT.read_text(),
            "A04_EXTENSION_PRIVILEGE_PRECONDITION",
        )
        if "A04_EXTENSION_PRIVILEGE_PRECONDITION" not in a04_err:
            raise SystemExit(f"A04 P3 failed for unexpected reason: {a04_err}")
        print("TRACK_B_A04_P3_REJECTED_PUBLIC_EXECUTE_TRUE PASS")
        a04_p4_err = must_fail(
            a04_guard_prefix() + P4_EXT.read_text(),
            "A04_EXTENSION_PRIVILEGE_PRECONDITION",
            "A04_DISPOSABLE_GUARD_REQUIRED",
            "does not exist",
        )
        print("TRACK_B_A04_P4_NOT_APPLIED", a04_p4_err.splitlines()[-1][:200])

        apply_file(
            LOCAL_P3,
            "A1_LOCAL_P3_PUBLIC_EXECUTE_TRUE",
            prefix="SELECT set_config('kdb.a1_disposable','1',false);\n",
        )
        if must("SELECT kdb_ops.security_context_ready();") not in {"f", "false"}:
            raise SystemExit("security_context_ready not false")
        runtime_exec = must(
            "SELECT has_function_privilege('kdb_ingest_runtime', "
            f"'{INGEST}', 'EXECUTE');"
        )
        if runtime_exec in {"t", "true"}:
            raise SystemExit("runtime still has EXECUTE after local P3")
        wrapper_runtime = must(
            "SELECT has_function_privilege('kdb_ingest_runtime', "
            f"'{WRAPPER}', 'EXECUTE');"
        )
        if wrapper_runtime in {"t", "true"}:
            raise SystemExit("runtime EXECUTE on KDB digest wrapper")
        must_fail(
            ingest_probe(),
            "permission denied",
            "denied",
            "KDB_SECURITY_CONTEXT_NOT_CONFIGURED",
            user="kdb_ingest_runtime",
        )
        print("P3_FAIL_CLOSED_ON_KDB_WRAPPER PASS")

        crypto1 = hosted_pgcrypto_row()
        if crypto1 != crypto0:
            raise SystemExit(f"pgcrypto ACL changed {crypto0} -> {crypto1}")
        if must("SELECT to_regprocedure('public.digest(bytea,text)') IS NULL;") not in {"t", "true"}:
            raise SystemExit("public.digest appeared")
        if must(
            f"SELECT has_function_privilege('public','{DIGEST}','EXECUTE');"
        ) not in {"t", "true"}:
            raise SystemExit("extensions.digest PUBLIC EXECUTE was mutated away from hosted true")
        for role in ("anon", "authenticated", "service_role"):
            if must(
                f"SELECT has_function_privilege('{role}', '{DIGEST}', 'EXECUTE');"
            ) not in {"t", "true"}:
                raise SystemExit(f"{role} lost EXECUTE on {DIGEST}")
        print("PGCRYPTO_EXTENSIONS_UNCHANGED_PUBLIC_EXECUTE_TRUE PASS")
        print("HOSTED_A0_PIN 20261121111106 kdb_m01_001_core_foundation_a0 ujdzahwlximlmndexgmx NOT_REPLAYED")
        print(
            json.dumps(
                {"frozen": pins, "pgcrypto": crypto1, "repaired": repaired},
                indent=2,
            )
        )
        print("PASS_PG17_A1_PGCRYPTO_EXTENSIONS_DELTA")
        print("NOTE_HOSTED_SQL002_003_NOT_EXECUTED")
        print("NOTE_COMPLETED_A1_PUBLIC_SUITE_NOT_RERUN")
        print("NOTE_A04_DERIVATIVES_NOT_APPLIED")
    finally:
        sh("docker", "rm", "-f", NAME, check=False)


if __name__ == "__main__":
    main()
