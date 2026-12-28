-- KDB-M01 HOSTED A1 CANDIDATE. HOLD_HOSTED. Not a rewrite of frozen SQL002.
-- Apply only after Founder grant FOUNDER_HOSTED_A1_STAGE and SQL002.
-- Does not GRANT future EXECUTE to kdb_ingest_runtime.
-- Does not bind postgres globally or FOR ROLE postgres IN SCHEMA kdb_ops.
-- Shared platform default ACLs stay. Does not touch extensions.digest.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $stage$
BEGIN
  IF current_setting('kdb.hosted_a1_stage', true)
     IS DISTINCT FROM 'KDB-M01-HOSTED-A1-STAGE-PACK-20261121-01' THEN
    RAISE EXCEPTION 'HOSTED_A1_STAGE_NOT_AUTHORIZED';
  END IF;
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'A1_PG17_REQUIRED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_schema_owner')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_command_owner')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime') THEN
    RAISE EXCEPTION 'A1_SQL002_ROLES_REQUIRED';
  END IF;
END
$stage$;

ALTER DEFAULT PRIVILEGES FOR ROLE kdb_schema_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_command_owner
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_ingest_runtime
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_command_owner IN SCHEMA kdb_ops
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
