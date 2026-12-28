-- PD01 synthetic fixture only; never apply to a hosted or persistent database.
CREATE SCHEMA pd01_test;
CREATE TABLE pd01_test.area (area_id uuid PRIMARY KEY);
CREATE TABLE pd01_test.domain (domain_id uuid PRIMARY KEY, area_id uuid NOT NULL REFERENCES pd01_test.area);
CREATE TABLE pd01_test.module (module_id uuid PRIMARY KEY, domain_id uuid NOT NULL REFERENCES pd01_test.domain);
CREATE TABLE pd01_test.taxonomy (
  taxonomy_version_id uuid PRIMARY KEY,
  area_id uuid NOT NULL REFERENCES pd01_test.area,
  domain_id uuid NOT NULL REFERENCES pd01_test.domain,
  module_id uuid NOT NULL REFERENCES pd01_test.module,
  revision integer NOT NULL CHECK (revision > 0),
  fixture_namespace text NOT NULL CHECK (fixture_namespace = 'TEST_ONLY')
);
CREATE TABLE pd01_test.source_bytes (source_version_id uuid PRIMARY KEY REFERENCES kdb_governance.source_version, contents bytea NOT NULL);
CREATE TABLE pd01_test.read_context (
  tenant text NOT NULL,
  subject text NOT NULL,
  purpose text NOT NULL,
  observed_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  PRIMARY KEY (tenant, subject, purpose)
);
-- Producer re-observation is a new row, never an UPDATE of read_context timestamps.
CREATE TABLE pd01_test.producer_observation (
  observation_id uuid PRIMARY KEY,
  protocol_version_id uuid NOT NULL,
  source_version_id uuid NOT NULL,
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  tenant text NOT NULL,
  subject text NOT NULL,
  purpose text NOT NULL,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 128),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  observed_at timestamptz NOT NULL,
  valid_until timestamptz NOT NULL,
  original_observed_at timestamptz NOT NULL,
  original_valid_until timestamptz NOT NULL,
  UNIQUE (correlation_id),
  CHECK (valid_until <= original_valid_until),
  CHECK (observed_at <= valid_until)
);
REVOKE ALL ON TABLE pd01_test.producer_observation FROM PUBLIC;

-- Fixture-only role and function. No hosted identity or PIAC claim is made.
CREATE ROLE pd01_fixture_reader LOGIN NOINHERIT NOBYPASSRLS;
REVOKE ALL ON SCHEMA pd01_test FROM PUBLIC;
GRANT USAGE ON SCHEMA pd01_test TO pd01_fixture_reader;
CREATE FUNCTION pd01_test.read_detail(p_version uuid, p_tenant text, p_subject text, p_purpose text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog AS $function$
SELECT jsonb_build_object(
  'protocolId', p.protocol_id, 'protocolVersionId', v.protocol_version_id,
  'owningModuleId', t.module_id, 'taxonomyVersionId', t.taxonomy_version_id,
  'relationIds', '[]'::jsonb, 'versionNo', v.version_no,
  'sourceVersionId', sv.source_version_id, 'candidateRevisionId', c.candidate_revision_id,
  'title', v.canonical_snapshot->>'title',
  'instruction', v.canonical_snapshot#>>'{instructions,0}',
  'instructions', v.canonical_snapshot->'instructions',
  'provenance', jsonb_build_object('sourceId',src.source_id,'submissionId',s.submission_id,
      'reviewWorkItemId',w.review_work_item_id,'testDecisionId',d.decision_id,
      'sourceHash',sv.content_sha256,'rightsHash',sv.rights_snapshot_sha256,
      'rightsStatus',src.rights_status,'rightsBasis','TEST_ONLY',
      'reviewDecision', d.decision, 'reviewerPrincipalRef', d.reviewer_principal_ref),
  'contentHash', v.content_sha256, 'canonicalSnapshot', v.canonical_snapshot,
  'taxonomyPath', jsonb_build_object('area', t.area_id, 'domain', t.domain_id,
      'module', t.module_id, 'revision', t.revision, 'namespace', t.fixture_namespace),
  'lifecycle', 'PUBLISHED', 'rights', 'ALLOW', 'safety', 'SAFE_FOR_PREVIEW',
  'purpose', x.purpose, 'observedAt', x.observed_at, 'validUntil', x.valid_until,
  'ruleVersion', 'PD01_DETAIL_TEST_ONLY_V1', 'sourceStatus', 'DATABASE_READ_SYNTHETIC_ONLY',
  'trust', 'TEST_ONLY / PREVIEW_ONLY / NON_EXECUTABLE / NOT_ADMITTED / D06_AUTHORITY_NOT_VERIFIED')
FROM kdb_canonical.protocol_version v
JOIN kdb_canonical.protocol p ON p.protocol_id = v.protocol_id
JOIN kdb_staging.candidate_revision c ON c.candidate_revision_id = v.source_candidate_revision_id
JOIN kdb_staging.submission s ON s.submission_id = c.submission_id AND s.source_version_id = c.source_version_id AND s.tenant_scope = c.tenant_scope
JOIN kdb_staging.review_work_item w ON w.candidate_revision_id = c.candidate_revision_id AND w.tenant_scope = c.tenant_scope
JOIN kdb_governance.source_version sv ON sv.source_version_id = c.source_version_id AND sv.tenant_scope = c.tenant_scope
JOIN kdb_governance.source src ON src.source_id = sv.source_id AND src.tenant_scope = sv.tenant_scope
JOIN kdb_governance.human_review_decision d ON d.decision_id = v.human_decision_id AND d.candidate_revision_id = c.candidate_revision_id
JOIN pd01_test.taxonomy t ON t.taxonomy_version_id::text = p.taxonomy_version_ref
    AND t.taxonomy_version_id::text = v.taxonomy_version_ref AND t.module_id::text = p.owning_module_ref
JOIN pd01_test.module m ON m.module_id = t.module_id AND m.domain_id = t.domain_id
JOIN pd01_test.domain td ON td.domain_id = t.domain_id AND td.area_id = t.area_id
JOIN pd01_test.area a ON a.area_id = t.area_id
JOIN pd01_test.source_bytes sb ON sb.source_version_id = sv.source_version_id
JOIN pd01_test.read_context x ON x.tenant = src.tenant_scope AND x.subject = p_subject AND x.purpose = p_purpose
WHERE v.protocol_version_id = p_version AND p_tenant = x.tenant
  AND p_purpose = 'personal-plan-preview' AND x.subject = 'TEST_ONLY_SUBJECT'
  AND x.observed_at <= statement_timestamp() AND x.observed_at >= statement_timestamp() - interval '5 minutes'
  AND x.valid_until > statement_timestamp()
  AND src.owner_namespace = 'KDB' AND src.rights_status = 'ADMITTED'
  AND sv.rights_snapshot->>'rights_status' = 'ADMITTED'
  AND sv.rights_snapshot->'allowed_purposes' ? p_purpose
  AND sv.rights_snapshot->'allowed_purposes' ? s.purpose
  AND sv.content_sha256 = encode(public.digest(sb.contents, 'sha256'), 'hex')
  AND sv.rights_snapshot_sha256 = encode(public.digest(convert_to(sv.rights_snapshot::text, 'UTF8'), 'sha256'), 'hex')
  AND c.evidence_span_refs = jsonb_build_array(jsonb_build_object('source_version_id',sv.source_version_id::text,'start',0,'end',octet_length(sb.contents)))
  AND s.status = 'RECORDED' AND s.origin_owner = 'KDB' AND s.purpose = 'KNOWLEDGE_INTAKE'
  AND c.validation_state = 'STRUCTURE_VALIDATED' AND c.review_state = 'PENDING_REVIEW'
  AND w.state = 'REQUESTED' AND w.owner_queue = 'KDB_HUMAN_REVIEW'
  AND d.decision = 'APPROVED_FOR_PROMOTION' AND d.reviewer_principal_ref LIKE 'TEST_ONLY:%'
  AND d.access_decision_ref LIKE 'TEST_ONLY:%' AND d.signed_decision_ref LIKE 'TEST_ONLY:%'
  AND d.source_rights_digest = sv.rights_snapshot_sha256 AND d.candidate_content_sha256 = c.content_sha256
  AND v.content_sha256 = c.content_sha256
  AND v.content_sha256 = encode(public.digest(convert_to(v.canonical_snapshot::text, 'UTF8'), 'sha256'), 'hex')
  AND jsonb_typeof(v.canonical_snapshot) = 'object'
  AND (SELECT count(*) FROM jsonb_object_keys(v.canonical_snapshot)) = 4
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_object_keys(v.canonical_snapshot) k
    WHERE k NOT IN ('schemaVersion', 'synthetic', 'title', 'instructions'))
  AND jsonb_typeof(v.canonical_snapshot->'schemaVersion') = 'string'
  AND v.canonical_snapshot->>'schemaVersion' = 'PD01_DETAIL_TEST_ONLY_V1'
  AND jsonb_typeof(v.canonical_snapshot->'synthetic') = 'boolean'
  AND v.canonical_snapshot->'synthetic' = 'true'::jsonb
  AND jsonb_typeof(v.canonical_snapshot->'title') = 'string'
  AND char_length(v.canonical_snapshot->>'title') BETWEEN 1 AND 128
  AND jsonb_typeof(v.canonical_snapshot->'instructions') = 'array'
  AND jsonb_array_length(v.canonical_snapshot->'instructions') BETWEEN 1 AND 8
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v.canonical_snapshot->'instructions') elem
    WHERE jsonb_typeof(elem) <> 'string'
       OR char_length(elem #>> '{}') NOT BETWEEN 1 AND 256)
  AND NOT EXISTS (SELECT 1 FROM kdb_governance.source_version newer WHERE newer.source_id = sv.source_id AND newer.source_version_no > sv.source_version_no)
  AND NOT EXISTS (SELECT 1 FROM kdb_staging.candidate_revision newer WHERE newer.candidate_id = c.candidate_id AND newer.revision_no > c.revision_no)
  AND (SELECT count(*) FROM kdb_canonical.lifecycle_event e WHERE e.protocol_version_id = v.protocol_version_id) = 1
  AND EXISTS (SELECT 1 FROM kdb_canonical.lifecycle_event e WHERE e.protocol_version_id = v.protocol_version_id AND e.kind = 'PUBLISHED' AND e.decision_ref = d.decision_id::text);
$function$;
REVOKE ALL ON FUNCTION pd01_test.read_detail(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pd01_test.read_detail(uuid,text,text,text) TO pd01_fixture_reader;

-- Re-runs eligibility now, then INSERTs a bounded observation. Never updates read_context.
CREATE FUNCTION pd01_test.reobserve(p_version uuid, p_tenant text, p_subject text, p_purpose text, p_correlation text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog AS $function$
DECLARE
  verified jsonb;
  existing pd01_test.producer_observation%ROWTYPE;
  fp text;
  now_ts timestamptz;
  orig_obs timestamptz;
  orig_until timestamptz;
  new_until timestamptz;
  new_id uuid;
  src_version uuid;
BEGIN
  IF p_correlation IS NULL OR char_length(p_correlation) NOT BETWEEN 1 AND 128 THEN
    RETURN NULL;
  END IF;
  IF p_purpose IS DISTINCT FROM 'personal-plan-preview' OR p_subject IS DISTINCT FROM 'TEST_ONLY_SUBJECT' THEN
    RETURN NULL;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_tenant || ':' || p_version::text));
  verified := pd01_test.read_detail(p_version, p_tenant, p_subject, p_purpose);
  IF verified IS NULL THEN
    RETURN NULL;
  END IF;
  IF (verified->>'protocolVersionId') IS DISTINCT FROM p_version::text THEN
    RETURN NULL;
  END IF;
  IF (verified->>'sourceStatus') IS DISTINCT FROM 'DATABASE_READ_SYNTHETIC_ONLY' THEN
    RETURN NULL;
  END IF;
  IF (verified->'canonicalSnapshot'->>'synthetic') IS DISTINCT FROM 'true' THEN
    RETURN NULL;
  END IF;
  IF (verified->>'lifecycle') IS DISTINCT FROM 'PUBLISHED' THEN
    RETURN NULL;
  END IF;
  IF (verified->'provenance'->>'rightsStatus') IS DISTINCT FROM 'ADMITTED' THEN
    RETURN NULL;
  END IF;
  IF (verified->'provenance'->>'reviewDecision') IS DISTINCT FROM 'APPROVED_FOR_PROMOTION' THEN
    RETURN NULL;
  END IF;
  IF coalesce(verified->>'contentHash','') !~ '^[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;
  orig_obs := (verified->>'observedAt')::timestamptz;
  orig_until := (verified->>'validUntil')::timestamptz;
  IF orig_obs IS NULL OR orig_until IS NULL OR orig_until <= orig_obs THEN
    RETURN NULL;
  END IF;
  src_version := (verified->>'sourceVersionId')::uuid;
  fp := encode(public.digest(convert_to(
    p_version::text || chr(31) || p_tenant || chr(31) || p_subject || chr(31) || p_purpose || chr(31) || (verified->>'contentHash'),
    'UTF8'), 'sha256'), 'hex');
  SELECT * INTO existing FROM pd01_test.producer_observation WHERE correlation_id = p_correlation;
  IF FOUND THEN
    IF existing.fingerprint IS DISTINCT FROM fp
       OR existing.protocol_version_id IS DISTINCT FROM p_version
       OR existing.content_sha256 IS DISTINCT FROM (verified->>'contentHash') THEN
      RETURN NULL;
    END IF;
    RETURN verified || jsonb_build_object(
      'status', 'SYNTHETIC_REPLAYED',
      'observationId', existing.observation_id,
      'correlationId', existing.correlation_id,
      'observedAt', existing.observed_at,
      'validUntil', existing.valid_until,
      'originalObservedAt', existing.original_observed_at,
      'originalValidUntil', existing.original_valid_until);
  END IF;
  now_ts := statement_timestamp();
  new_until := LEAST(now_ts + interval '4 minutes', orig_until);
  IF new_until <= now_ts THEN
    RETURN NULL;
  END IF;
  new_id := gen_random_uuid();
  INSERT INTO pd01_test.producer_observation(
    observation_id, protocol_version_id, source_version_id, content_sha256,
    tenant, subject, purpose, correlation_id, fingerprint,
    observed_at, valid_until, original_observed_at, original_valid_until)
  VALUES (
    new_id, p_version, src_version, verified->>'contentHash',
    p_tenant, p_subject, p_purpose, p_correlation, fp,
    now_ts, new_until, orig_obs, orig_until);
  RETURN verified || jsonb_build_object(
    'status', 'SYNTHETIC_REOBSERVED',
    'observationId', new_id,
    'correlationId', p_correlation,
    'observedAt', now_ts,
    'validUntil', new_until,
    'originalObservedAt', orig_obs,
    'originalValidUntil', orig_until);
END;
$function$;
REVOKE ALL ON FUNCTION pd01_test.reobserve(uuid,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pd01_test.reobserve(uuid,text,text,text,text) TO pd01_fixture_reader;
