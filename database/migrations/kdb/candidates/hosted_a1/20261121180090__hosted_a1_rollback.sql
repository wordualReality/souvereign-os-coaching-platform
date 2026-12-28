-- KDB-M01 HOSTED A1 ROLLBACK CANDIDATE. HOLD_HOSTED.
-- Reverses SQL002/003 plus hosted additive/P3/P4. Leaves A0 in place.
-- Does not DELETE ledger or canonical.protocol.
-- Does not DROP kdb_runtime / kdb_ingest_writer / kdb_reviewer.
-- Does not mutate extensions.digest.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $stage$
BEGIN
  IF current_setting('kdb.hosted_a1_stage', true)
     IS DISTINCT FROM 'KDB-M01-HOSTED-A1-STAGE-PACK-20261121-01' THEN
    RAISE EXCEPTION 'HOSTED_A1_STAGE_NOT_AUTHORIZED';
  END IF;
  IF to_regclass('canonical.protocol') IS NULL THEN
    RAISE EXCEPTION 'A1_ROLLBACK_CANONICAL_PROTOCOL_REQUIRED';
  END IF;
  IF (SELECT count(*) FROM canonical.protocol) IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'A1_ROLLBACK_CANONICAL_PROTOCOL_COUNT';
  END IF;
END
$stage$;

DROP FUNCTION IF EXISTS kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz);
DROP FUNCTION IF EXISTS kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid);
DROP FUNCTION IF EXISTS kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid);
DROP FUNCTION IF EXISTS kdb_ops.canonical_digest_v2(jsonb);
DROP FUNCTION IF EXISTS kdb_ops.canonical_command_digest(text,uuid,text,text,text,text,text,text,text,text,text,text,uuid);
DROP FUNCTION IF EXISTS kdb_ops.jsonb_sha256(jsonb);
DROP FUNCTION IF EXISTS kdb_ops.security_context_ready();
DROP FUNCTION IF EXISTS kdb_ops.kdb_digest(bytea,text);

DROP POLICY IF EXISTS command_owner_select ON kdb_governance.source;
DROP POLICY IF EXISTS command_owner_insert ON kdb_governance.source;
DROP POLICY IF EXISTS command_owner_select ON kdb_governance.source_version;
DROP POLICY IF EXISTS command_owner_insert ON kdb_governance.source_version;
DROP POLICY IF EXISTS command_owner_select ON kdb_staging.submission;
DROP POLICY IF EXISTS command_owner_insert ON kdb_staging.submission;
DROP POLICY IF EXISTS command_owner_select ON kdb_staging.candidate_revision;
DROP POLICY IF EXISTS command_owner_insert ON kdb_staging.candidate_revision;
DROP POLICY IF EXISTS command_owner_select ON kdb_staging.review_work_item;
DROP POLICY IF EXISTS command_owner_insert ON kdb_staging.review_work_item;
DROP POLICY IF EXISTS command_owner_select ON kdb_ops.command_receipt;
DROP POLICY IF EXISTS command_owner_insert ON kdb_ops.command_receipt;
DROP POLICY IF EXISTS command_owner_select ON kdb_ops.audit_event;
DROP POLICY IF EXISTS command_owner_insert ON kdb_ops.audit_event;
DROP POLICY IF EXISTS command_owner_select ON kdb_ops.outbox_event;
DROP POLICY IF EXISTS command_owner_insert ON kdb_ops.outbox_event;

DO $ext$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_command_owner') THEN
    REVOKE USAGE ON SCHEMA extensions FROM kdb_command_owner;
  END IF;
END
$ext$;

-- Frozen SQL002's IN SCHEMA REVOKE does not create a default-privilege
-- row and cannot negate the global PUBLIC EXECUTE default. Do not GRANT
-- EXECUTE ON FUNCTIONS TO PUBLIC: that would insert an explicit stored
-- grant A0 never had. Hosted postgres is not superuser and
-- allow_system_table_mods is off, so this file uses only supported DDL.
-- Creator-role default privileges (hosted ACL / P3 kdb_migrator) are
-- removed by DROP OWNED BY below. Shared nsp=0 platform defaults stay
-- untouched. No catalog-table DML.

DO $own$
DECLARE rec record;
BEGIN
  FOR rec IN
    SELECT n.nspname, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')
      AND c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I OWNER TO postgres', rec.nspname, rec.relname);
  END LOOP;
END
$own$;

ALTER SCHEMA kdb_canonical OWNER TO postgres;
ALTER SCHEMA kdb_staging OWNER TO postgres;
ALTER SCHEMA kdb_governance OWNER TO postgres;
ALTER SCHEMA kdb_ops OWNER TO postgres;

DO $rev$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['kdb_schema_owner','kdb_command_owner','kdb_ingest_runtime','kdb_migrator']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format(
        'REVOKE ALL ON SCHEMA kdb_canonical, kdb_staging, kdb_governance, kdb_ops FROM %I',
        r);
      EXECUTE format(
        'REVOKE ALL ON ALL TABLES IN SCHEMA kdb_canonical, kdb_staging, kdb_governance, kdb_ops FROM %I',
        r);
      EXECUTE format('DROP OWNED BY %I', r);
    END IF;
  END LOOP;
END
$rev$;

DROP ROLE IF EXISTS kdb_migrator;
DROP ROLE IF EXISTS kdb_ingest_runtime;
DROP ROLE IF EXISTS kdb_command_owner;
DROP ROLE IF EXISTS kdb_schema_owner;

DO $defacl$
BEGIN
  IF EXISTS (
       SELECT 1
       FROM pg_default_acl d
       JOIN pg_namespace n ON n.oid = d.defaclnamespace
       WHERE n.nspname = 'kdb_ops'
     ) THEN
    RAISE EXCEPTION 'A1_ROLLBACK_KDB_OPS_DEFAULT_ACL_REMAINS';
  END IF;
END
$defacl$;

DO $keep$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_runtime')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_writer')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_reviewer') THEN
    RAISE EXCEPTION 'A1_ROLLBACK_PREEXISTING_KDB_ROLES_MISSING';
  END IF;
  IF EXISTS (
       SELECT 1 FROM pg_roles
       WHERE rolname IN ('kdb_schema_owner','kdb_command_owner','kdb_ingest_runtime','kdb_migrator')
     ) THEN
    RAISE EXCEPTION 'A1_ROLLBACK_A1_ROLES_REMAIN';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname IN ('kdb_canonical','kdb_staging','kdb_governance','kdb_ops')) <> 0 THEN
    RAISE EXCEPTION 'A1_ROLLBACK_KDB_FUNCS_REMAIN';
  END IF;
  IF NOT has_function_privilege('public', 'extensions.digest(bytea,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A1_ROLLBACK_DIGEST_PUBLIC_EXECUTE_LOST';
  END IF;
END
$keep$;
COMMIT;
