-- KDB A1 DISPOSABLE additive default-ACL correction. NEVER hosted.
-- Does not rewrite SQL002. P25 proved a schema-scoped REVOKE cannot close
-- PostgreSQL's global PUBLIC EXECUTE default on new functions.
-- Requires kdb.a1_disposable=1 set by the isolated harness.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $a1$
BEGIN
  IF current_setting('kdb.a1_disposable', true) IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'A1_DISPOSABLE_GUARD_REQUIRED';
  END IF;
END
$a1$;

-- Bind the applying session (disposable postgres) globally before SQL003.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Bind admitted KDB creators. Superuser FOR ROLE does not grant them LOGIN.
-- Explicit O1/O2/O3 EXECUTE remains in frozen SQL003 only. Do not GRANT
-- future kdb_ops functions to kdb_ingest_runtime by default.
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_schema_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_command_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_ingest_runtime REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_command_owner IN SCHEMA kdb_ops
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
