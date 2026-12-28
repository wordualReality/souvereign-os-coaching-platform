-- KDB-M01 HOSTED A1 ADMITTED SQL003+P3 UNIT. HOLD_HOSTED.
-- Mechanical concatenation of frozen SQL003 then hosted P3. Sources are not rewritten.
-- One BEGIN/COMMIT. GRANT then REVOKE are not separately committable.
-- FROZEN_SQL003_SHA256=dfd0496a0a6c56bda3d98dbf2a8ae164327e19640c8366ffa7f49c7bd978067c
-- HOSTED_P3_SHA256=a22a4bcbf0ccbb0aa4b3566e781f78cf509a4116de52d753101cb27087d4d372
-- THIS FILE DOES NOT AUTHORIZE APPLY.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';


CREATE FUNCTION kdb_ops.ingest_source(
  p_command_id uuid, p_submission_id uuid, p_tenant_scope text,
  p_origin_owner text, p_idempotency_key text, p_request_sha256 text,
  p_source_class text, p_external_locator text, p_content_sha256 text,
  p_rights_snapshot jsonb, p_rights_snapshot_sha256 text,
  p_principal_context_ref text, p_access_decision_ref text,
  p_purpose text, p_correlation_id uuid, p_acquired_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE v_source_id uuid; v_version_id uuid; v_outcome jsonb; v_prior record; v_version_no bigint;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF p_tenant_scope IS NULL OR length(p_tenant_scope)<1 OR length(p_principal_context_ref)<1
    OR length(p_access_decision_ref)<1 OR length(p_purpose)<1 THEN RAISE EXCEPTION 'KDB_CONTEXT_REQUIRED'; END IF;
 IF p_request_sha256 !~ '^[0-9a-f]{64}$' OR p_content_sha256 !~ '^[0-9a-f]{64}$'
    OR p_rights_snapshot_sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'KDB_HASH_INVALID'; END IF;
 IF COALESCE(p_rights_snapshot->>'rights_status','') <> 'ADMITTED' OR
    COALESCE(p_rights_snapshot->>'rights_basis','')='' OR
    COALESCE(p_rights_snapshot->'allowed_purposes' ? p_purpose, false) IS NOT TRUE
    THEN RAISE EXCEPTION 'KDB_RIGHTS_NOT_ADMITTED'; END IF;
 SELECT request_sha256, outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND THEN
    IF v_prior.request_sha256 <> p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
    RETURN v_prior.outcome;
 END IF;
 -- Conflict on source locator is benign only if tenant + source kind match; rights changes
 -- create a new immutable SourceVersion with independent rights digest.
 INSERT INTO kdb_governance.source(tenant_scope,source_class,external_locator,rights_status,owner_namespace)
 VALUES(p_tenant_scope,p_source_class,p_external_locator,'ADMITTED','KDB')
 ON CONFLICT (tenant_scope,source_class,external_locator) DO NOTHING;
 SELECT source_id INTO v_source_id FROM kdb_governance.source
 WHERE tenant_scope=p_tenant_scope AND source_class=p_source_class AND external_locator=p_external_locator
   AND rights_status='ADMITTED';
 IF v_source_id IS NULL THEN RAISE EXCEPTION 'KDB_SOURCE_RIGHTS_CHANGED'; END IF;
 SELECT source_version_id INTO v_version_id FROM kdb_governance.source_version
 WHERE source_id=v_source_id AND content_sha256=p_content_sha256 AND rights_snapshot_sha256=p_rights_snapshot_sha256;
 IF v_version_id IS NULL THEN
   -- Serialize version number assignment per Source; duplicates resolve to one row.
   PERFORM pg_advisory_xact_lock(hashtextextended(v_source_id::text, 0));
   SELECT source_version_id INTO v_version_id FROM kdb_governance.source_version
   WHERE source_id=v_source_id AND content_sha256=p_content_sha256 AND rights_snapshot_sha256=p_rights_snapshot_sha256;
   IF v_version_id IS NULL THEN
     SELECT COALESCE(max(source_version_no),0)+1 INTO v_version_no FROM kdb_governance.source_version WHERE source_id=v_source_id;
     INSERT INTO kdb_governance.source_version(source_id,tenant_scope,content_sha256,rights_snapshot,
       rights_snapshot_sha256,media_type,source_version_no,acquired_at)
     VALUES(v_source_id,p_tenant_scope,p_content_sha256,p_rights_snapshot,p_rights_snapshot_sha256,
       COALESCE(p_rights_snapshot->>'media_type','application/octet-stream'),v_version_no,p_acquired_at)
     RETURNING source_version_id INTO v_version_id;
   END IF;
 END IF;
 INSERT INTO kdb_staging.submission(submission_id,tenant_scope,origin_owner,idempotency_key,request_sha256,
   principal_context_ref,access_decision_ref,purpose,source_version_id)
 VALUES(p_submission_id,p_tenant_scope,p_origin_owner,p_idempotency_key,p_request_sha256,
   p_principal_context_ref,p_access_decision_ref,p_purpose,v_version_id)
 ON CONFLICT DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM kdb_staging.submission WHERE submission_id=p_submission_id
      AND tenant_scope=p_tenant_scope AND request_sha256=p_request_sha256 AND source_version_id=v_version_id
      AND idempotency_key=p_idempotency_key AND origin_owner=p_origin_owner) THEN
   RAISE EXCEPTION 'KDB_SUBMISSION_CONFLICT';
 END IF;
 v_outcome := jsonb_build_object('status','RECORDED','submission_id',p_submission_id,'source_version_id',v_version_id);
 INSERT INTO kdb_ops.command_receipt(command_id,tenant_scope,command_kind,request_sha256,outcome)
 VALUES(p_command_id,p_tenant_scope,'SOURCE_INTAKE',p_request_sha256,v_outcome)
 ON CONFLICT(command_id) DO NOTHING;
 SELECT request_sha256,outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'KDB_COMMAND_RECEIPT_CONFLICT'; END IF;
 IF v_prior.request_sha256 <> p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
 INSERT INTO kdb_ops.audit_event(action,actor_ref,tenant_scope,object_type,object_id,request_sha256,correlation_id,occurred_at)
 VALUES('SOURCE_INGESTED',p_principal_context_ref,p_tenant_scope,'SourceVersion',v_version_id,p_request_sha256,p_correlation_id,clock_timestamp());
 RETURN v_prior.outcome;
END $fn$;


CREATE FUNCTION kdb_ops.propose_candidate(
 p_command_id uuid, p_tenant_scope text, p_submission_id uuid, p_source_version_id uuid,
 p_candidate_id uuid, p_revision_no bigint, p_request_sha256 text, p_content_sha256 text,
 p_evidence_spans jsonb, p_payload jsonb, p_actor_ref text, p_access_decision_ref text,
 p_correlation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_id uuid; v_outcome jsonb; v_prev record;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF COALESCE(length(p_actor_ref),0)=0 OR COALESCE(length(p_access_decision_ref),0)=0 THEN RAISE EXCEPTION 'KDB_CONTEXT_REQUIRED'; END IF;
 IF p_request_sha256 !~ '^[0-9a-f]{64}$' OR p_content_sha256 !~ '^[0-9a-f]{64}$'
 OR jsonb_typeof(p_evidence_spans)<>'array' OR jsonb_array_length(p_evidence_spans)=0
 OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'KDB_CANDIDATE_INVALID'; END IF;
 SELECT request_sha256,outcome INTO v_prev FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND THEN
  IF v_prev.request_sha256<>p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
  RETURN v_prev.outcome;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM kdb_staging.submission WHERE submission_id=p_submission_id
 AND tenant_scope=p_tenant_scope AND source_version_id=p_source_version_id AND status='RECORDED')
 OR NOT EXISTS (SELECT 1 FROM kdb_governance.source_version v JOIN kdb_governance.source s ON s.source_id=v.source_id
 WHERE v.source_version_id=p_source_version_id AND v.tenant_scope=p_tenant_scope AND s.rights_status='ADMITTED')
 THEN RAISE EXCEPTION 'KDB_SOURCE_RIGHTS_OR_SCOPE_DENIED'; END IF;
 INSERT INTO kdb_staging.candidate_revision(candidate_id,revision_no,tenant_scope,source_version_id,
 submission_id,proposal_command_id,content_sha256,evidence_span_refs,proposal_payload,validation_state)
 VALUES(p_candidate_id,p_revision_no,p_tenant_scope,p_source_version_id,p_submission_id,
 p_command_id,p_content_sha256,p_evidence_spans,p_payload,'STRUCTURE_VALIDATED')
 ON CONFLICT DO NOTHING;
 SELECT candidate_revision_id INTO v_id FROM kdb_staging.candidate_revision
 WHERE proposal_command_id=p_command_id AND tenant_scope=p_tenant_scope AND content_sha256=p_content_sha256
 AND source_version_id=p_source_version_id AND submission_id=p_submission_id AND candidate_id=p_candidate_id
 AND revision_no=p_revision_no;
 IF v_id IS NULL THEN RAISE EXCEPTION 'KDB_CANDIDATE_CONFLICT'; END IF;
 v_outcome:=jsonb_build_object('status','STRUCTURE_VALIDATED_NOT_REVIEWED','candidate_revision_id',v_id);
 INSERT INTO kdb_ops.command_receipt(command_id,tenant_scope,command_kind,request_sha256,outcome)
 VALUES(p_command_id,p_tenant_scope,'CANDIDATE_PROPOSAL',p_request_sha256,v_outcome)
 ON CONFLICT(command_id) DO NOTHING;
 SELECT request_sha256,outcome INTO v_prev FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'KDB_COMMAND_RECEIPT_CONFLICT'; END IF;
 IF v_prev.request_sha256<>p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
 INSERT INTO kdb_ops.audit_event(action,actor_ref,tenant_scope,object_type,object_id,request_sha256,correlation_id,occurred_at)
 VALUES('CANDIDATE_PROPOSED',p_actor_ref,p_tenant_scope,'CandidateRevision',v_id,p_request_sha256,p_correlation_id,clock_timestamp());
 RETURN v_prev.outcome;
END $fn$;


CREATE FUNCTION kdb_ops.request_review_handoff(
 p_command_id uuid, p_tenant_scope text, p_candidate_revision_id uuid, p_request_sha256 text,
 p_actor_ref text, p_access_decision_ref text, p_correlation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_work_item_id uuid; v_outcome jsonb; v_prior record;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF COALESCE(length(p_actor_ref),0)=0 OR COALESCE(length(p_access_decision_ref),0)=0
 OR p_request_sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'KDB_CONTEXT_REQUIRED'; END IF;
 SELECT request_sha256,outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND THEN
   IF v_prior.request_sha256<>p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
   RETURN v_prior.outcome;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM kdb_staging.candidate_revision
 WHERE candidate_revision_id=p_candidate_revision_id AND tenant_scope=p_tenant_scope
 AND validation_state='STRUCTURE_VALIDATED' AND review_state='PENDING_REVIEW') THEN
    RAISE EXCEPTION 'KDB_REVIEW_HANDOFF_NOT_ELIGIBLE'; END IF;
 INSERT INTO kdb_staging.review_work_item(candidate_revision_id,tenant_scope,correlation_id)
 VALUES(p_candidate_revision_id,p_tenant_scope,p_correlation_id)
 ON CONFLICT(candidate_revision_id) DO NOTHING;
 SELECT review_work_item_id INTO v_work_item_id FROM kdb_staging.review_work_item
 WHERE candidate_revision_id=p_candidate_revision_id AND tenant_scope=p_tenant_scope;
 IF v_work_item_id IS NULL THEN RAISE EXCEPTION 'KDB_REVIEW_HANDOFF_CONFLICT'; END IF;
 v_outcome:=jsonb_build_object('status','REVIEW_HANDOFF_REQUESTED_NOT_DECIDED','review_work_item_id',v_work_item_id);
 INSERT INTO kdb_ops.command_receipt(command_id,tenant_scope,command_kind,request_sha256,outcome)
 VALUES(p_command_id,p_tenant_scope,'REVIEW_HANDOFF',p_request_sha256,v_outcome)
 ON CONFLICT(command_id) DO NOTHING;
 SELECT request_sha256,outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'KDB_COMMAND_RECEIPT_CONFLICT'; END IF;
 IF v_prior.request_sha256<>p_request_sha256 THEN RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT'; END IF;
 INSERT INTO kdb_ops.outbox_event(event_type,tenant_scope,event_schema_version,aggregate_id,aggregate_version,
 correlation_id,causation_id,payload,occurred_at)
 VALUES('kdb.review_work_item_requested',p_tenant_scope,'1.0',p_candidate_revision_id,1,p_correlation_id,p_command_id,
 jsonb_build_object('review_work_item_id',v_work_item_id,'candidate_revision_id',p_candidate_revision_id),clock_timestamp())
 ON CONFLICT(event_type,aggregate_id,aggregate_version) DO NOTHING;
 INSERT INTO kdb_ops.audit_event(action,actor_ref,tenant_scope,object_type,object_id,request_sha256,correlation_id,occurred_at)
 VALUES('REVIEW_HANDOFF_REQUESTED',p_actor_ref,p_tenant_scope,'ReviewWorkItem',v_work_item_id,p_request_sha256,p_correlation_id,clock_timestamp());
 RETURN v_prior.outcome;
END $fn$;


-- Explicit, fully-qualified privileges and immutable controlled command owner.
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA kdb_ops FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz) OWNER TO kdb_command_owner;
ALTER FUNCTION kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid) OWNER TO kdb_command_owner;
ALTER FUNCTION kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid) OWNER TO kdb_command_owner;
GRANT EXECUTE ON FUNCTION kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz) TO kdb_ingest_runtime;
GRANT EXECUTE ON FUNCTION kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid) TO kdb_ingest_runtime;
GRANT EXECUTE ON FUNCTION kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid) TO kdb_ingest_runtime;
REVOKE EXECUTE ON FUNCTION kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid) FROM PUBLIC, anon, authenticated, service_role;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $stage$
BEGIN
  IF current_setting('kdb.hosted_a1_stage', true)
     IS DISTINCT FROM 'KDB-M01-HOSTED-A1-STAGE-PACK-20261121-01' THEN
    RAISE EXCEPTION 'HOSTED_A1_STAGE_NOT_AUTHORIZED';
  END IF;
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'A1_PG17_REQUIRED';
  END IF;
  IF NOT EXISTS (
       SELECT 1 FROM pg_extension e
       JOIN pg_namespace n ON n.oid = e.extnamespace
       WHERE e.extname = 'pgcrypto' AND n.nspname = 'extensions'
     )
     OR to_regprocedure('extensions.digest(bytea,text)') IS NULL THEN
    RAISE EXCEPTION 'A1_EXTENSIONS_PGCRYPTO_REQUIRED';
  END IF;
  IF NOT has_function_privilege('public', 'extensions.digest(bytea,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'A1_HOSTED_PUBLIC_EXECUTE_REQUIRED';
  END IF;
  IF has_schema_privilege('public', 'extensions', 'USAGE') THEN
    RAISE EXCEPTION 'A1_EXTENSIONS_PUBLIC_USAGE_UNEXPECTED';
  END IF;
END
$stage$;

DO $a1_roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_migrator') THEN
    RAISE EXCEPTION 'A1_EXISTING_ROLE_RECONCILIATION_REQUIRED: kdb_migrator';
  END IF;
  CREATE ROLE kdb_migrator NOLOGIN NOBYPASSRLS NOSUPERUSER NOINHERIT;
END
$a1_roles$;
GRANT USAGE, CREATE ON SCHEMA kdb_ops TO kdb_migrator;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE kdb_migrator IN SCHEMA kdb_ops
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
GRANT USAGE ON SCHEMA extensions TO kdb_command_owner;

CREATE FUNCTION kdb_ops.kdb_digest(p_data bytea, p_algo text)
RETURNS bytea
LANGUAGE sql
IMMUTABLE
STRICT
SECURITY DEFINER
SET search_path = pg_catalog
AS $fn$ SELECT extensions.digest(p_data, p_algo) $fn$;
ALTER FUNCTION kdb_ops.kdb_digest(bytea, text) OWNER TO kdb_command_owner;
REVOKE ALL ON FUNCTION kdb_ops.kdb_digest(bytea, text)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
GRANT EXECUTE ON FUNCTION kdb_ops.kdb_digest(bytea, text) TO kdb_migrator;

CREATE FUNCTION kdb_ops.security_context_ready()
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $fn$ SELECT false $fn$;
ALTER FUNCTION kdb_ops.security_context_ready() OWNER TO kdb_command_owner;
REVOKE ALL ON FUNCTION kdb_ops.security_context_ready()
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;

CREATE FUNCTION kdb_ops.jsonb_sha256(p_doc jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $fn$
SELECT CASE WHEN p_doc IS NULL THEN NULL
ELSE encode(kdb_ops.kdb_digest(convert_to(p_doc::text, 'UTF8'), 'sha256'), 'hex') END
$fn$;
ALTER FUNCTION kdb_ops.jsonb_sha256(jsonb) OWNER TO kdb_command_owner;
REVOKE ALL ON FUNCTION kdb_ops.jsonb_sha256(jsonb)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
GRANT EXECUTE ON FUNCTION kdb_ops.jsonb_sha256(jsonb) TO kdb_migrator;

CREATE FUNCTION kdb_ops.canonical_command_digest(
  p_kind text, p_command_id uuid, p_tenant_scope text, p_origin_owner text,
  p_purpose text, p_source_class text, p_external_locator text,
  p_content_sha256 text, p_rights_digest text, p_principal_context_ref text,
  p_access_decision_ref text, p_idempotency_key text, p_submission_id uuid
) RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $fn$
SELECT encode(kdb_ops.kdb_digest(convert_to(
  concat_ws(chr(10),
    'v1', p_kind, p_command_id::text, p_tenant_scope, p_origin_owner, p_purpose,
    p_source_class, p_external_locator, p_content_sha256, p_rights_digest,
    p_principal_context_ref, p_access_decision_ref, p_idempotency_key,
    p_submission_id::text
  ), 'UTF8'), 'sha256'), 'hex')
$fn$;
ALTER FUNCTION kdb_ops.canonical_command_digest(text,uuid,text,text,text,text,text,text,text,text,text,text,uuid)
  OWNER TO kdb_command_owner;
REVOKE ALL ON FUNCTION kdb_ops.canonical_command_digest(text,uuid,text,text,text,text,text,text,text,text,text,text,uuid)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
GRANT EXECUTE ON FUNCTION kdb_ops.canonical_command_digest(text,uuid,text,text,text,text,text,text,text,text,text,text,uuid)
  TO kdb_migrator;

CREATE OR REPLACE FUNCTION kdb_ops.ingest_source(
  p_command_id uuid, p_submission_id uuid, p_tenant_scope text,
  p_origin_owner text, p_idempotency_key text, p_request_sha256 text,
  p_source_class text, p_external_locator text, p_content_sha256 text,
  p_rights_snapshot jsonb, p_rights_snapshot_sha256 text,
  p_principal_context_ref text, p_access_decision_ref text,
  p_purpose text, p_correlation_id uuid, p_acquired_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE v_prior record; v_rights_digest text; v_computed text;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF p_request_sha256 IS NULL OR p_content_sha256 IS NULL OR p_rights_snapshot_sha256 IS NULL
    OR p_request_sha256 !~ '^[0-9a-f]{64}$' OR p_content_sha256 !~ '^[0-9a-f]{64}$'
    OR p_rights_snapshot_sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'KDB_HASH_INVALID'; END IF;
 v_rights_digest := kdb_ops.jsonb_sha256(p_rights_snapshot);
 IF p_rights_snapshot_sha256 IS DISTINCT FROM v_rights_digest THEN RAISE EXCEPTION 'KDB_HASH_MISMATCH'; END IF;
 v_computed := kdb_ops.canonical_command_digest(
   'SOURCE_INTAKE', p_command_id, p_tenant_scope, p_origin_owner, p_purpose,
   p_source_class, p_external_locator, p_content_sha256, v_rights_digest,
   p_principal_context_ref, p_access_decision_ref, p_idempotency_key, p_submission_id);
 IF p_request_sha256 IS DISTINCT FROM v_computed THEN RAISE EXCEPTION 'KDB_HASH_MISMATCH'; END IF;
 SELECT request_sha256, outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND AND v_prior.request_sha256 IS DISTINCT FROM v_computed THEN
   RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT';
 END IF;
 RAISE EXCEPTION 'KDB_SECURITY_CONTEXT_NOT_CONFIGURED';
END $fn$;

CREATE OR REPLACE FUNCTION kdb_ops.propose_candidate(
 p_command_id uuid, p_tenant_scope text, p_submission_id uuid, p_source_version_id uuid,
 p_candidate_id uuid, p_revision_no bigint, p_request_sha256 text, p_content_sha256 text,
 p_evidence_spans jsonb, p_payload jsonb, p_actor_ref text, p_access_decision_ref text,
 p_correlation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_prev record; v_computed text; v_payload_digest text;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF p_request_sha256 IS NULL OR p_content_sha256 IS NULL
    OR p_request_sha256 !~ '^[0-9a-f]{64}$' OR p_content_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'KDB_HASH_INVALID'; END IF;
 v_payload_digest := kdb_ops.jsonb_sha256(COALESCE(p_payload, '{}'::jsonb));
 v_computed := encode(kdb_ops.kdb_digest(convert_to(concat_ws(chr(10),
   'v1','CANDIDATE_PROPOSAL', p_command_id::text, p_tenant_scope, p_submission_id::text,
   p_source_version_id::text, p_candidate_id::text, p_revision_no::text, p_content_sha256,
   v_payload_digest, p_actor_ref, p_access_decision_ref), 'UTF8'), 'sha256'), 'hex');
 IF p_request_sha256 IS DISTINCT FROM v_computed THEN RAISE EXCEPTION 'KDB_HASH_MISMATCH'; END IF;
 SELECT request_sha256,outcome INTO v_prev FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND AND v_prev.request_sha256 IS DISTINCT FROM v_computed THEN
   RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT';
 END IF;
 RAISE EXCEPTION 'KDB_SECURITY_CONTEXT_NOT_CONFIGURED';
END $fn$;

CREATE OR REPLACE FUNCTION kdb_ops.request_review_handoff(
 p_command_id uuid, p_tenant_scope text, p_candidate_revision_id uuid, p_request_sha256 text,
 p_actor_ref text, p_access_decision_ref text, p_correlation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE v_prior record; v_computed text;
BEGIN
 IF session_user <> 'kdb_ingest_runtime' THEN RAISE EXCEPTION 'KDB_PRINCIPAL_DENIED'; END IF;
 PERFORM set_config('kdb.tenant_scope', COALESCE(p_tenant_scope, ''), true);
 IF p_request_sha256 IS NULL OR p_request_sha256 !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'KDB_HASH_INVALID'; END IF;
 v_computed := encode(kdb_ops.kdb_digest(convert_to(concat_ws(chr(10),
   'v1','REVIEW_HANDOFF', p_command_id::text, p_tenant_scope, p_candidate_revision_id::text,
   p_actor_ref, p_access_decision_ref), 'UTF8'), 'sha256'), 'hex');
 IF p_request_sha256 IS DISTINCT FROM v_computed THEN RAISE EXCEPTION 'KDB_HASH_MISMATCH'; END IF;
 SELECT request_sha256,outcome INTO v_prior FROM kdb_ops.command_receipt WHERE command_id=p_command_id;
 IF FOUND AND v_prior.request_sha256 IS DISTINCT FROM v_computed THEN
   RAISE EXCEPTION 'KDB_IDEMPOTENCY_CONFLICT';
 END IF;
 RAISE EXCEPTION 'KDB_SECURITY_CONTEXT_NOT_CONFIGURED';
END $fn$;

ALTER FUNCTION kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz)
  OWNER TO kdb_command_owner;
ALTER FUNCTION kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid)
  OWNER TO kdb_command_owner;
ALTER FUNCTION kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid)
  OWNER TO kdb_command_owner;

REVOKE ALL ON FUNCTION kdb_ops.ingest_source(uuid,uuid,text,text,text,text,text,text,text,jsonb,text,text,text,text,uuid,timestamptz)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
REVOKE ALL ON FUNCTION kdb_ops.propose_candidate(uuid,text,uuid,uuid,uuid,bigint,text,text,jsonb,jsonb,text,text,uuid)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
REVOKE ALL ON FUNCTION kdb_ops.request_review_handoff(uuid,text,uuid,text,text,text,uuid)
  FROM PUBLIC, anon, authenticated, service_role, kdb_ingest_runtime;
COMMIT;
