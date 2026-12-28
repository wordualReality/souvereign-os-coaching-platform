-- KDB-M01 HOSTED A1 ACTIVATION HOLD. HOLD_HOSTED.
-- Assert-only. Does not GRANT runtime EXECUTE. Does not open PIAC.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $stage$
BEGIN
  IF current_setting('kdb.hosted_a1_stage', true)
     IS DISTINCT FROM 'KDB-M01-HOSTED-A1-STAGE-PACK-20261121-01' THEN
    RAISE EXCEPTION 'HOSTED_A1_STAGE_NOT_AUTHORIZED';
  END IF;
  IF to_regprocedure('kdb_ops.security_context_ready()') IS NULL
     OR kdb_ops.security_context_ready() IS NOT FALSE THEN
    RAISE EXCEPTION 'A1_SECURITY_CONTEXT_MUST_STAY_FALSE';
  END IF;
  IF has_function_privilege(
       'kdb_ingest_runtime',
       'kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz)',
       'EXECUTE')
     OR has_function_privilege(
       'kdb_ingest_runtime',
       'kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid)',
       'EXECUTE')
     OR has_function_privilege(
       'kdb_ingest_runtime',
       'kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid)',
       'EXECUTE')
     OR has_function_privilege(
       'kdb_ingest_runtime',
       'kdb_ops.kdb_digest(bytea,text)',
       'EXECUTE') THEN
    RAISE EXCEPTION 'A1_RUNTIME_EXECUTE_MUST_STAY_REVOKED';
  END IF;
  IF NOT has_function_privilege('public', 'extensions.digest(bytea,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A1_HOSTED_PUBLIC_EXECUTE_REQUIRED';
  END IF;
END
$stage$;
COMMIT;
