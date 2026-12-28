-- KDB-E08-SC01 local effective policy registry adapter.
-- Isolated PostgreSQL 17 only. NOT_AUTHORIZED_FOR_HOSTED_APPLY.
-- Does not enable O1, operative registration, activation, PIAC, or hosted grants.
-- Private schema kdb_policy is non-exposed. Role names are identities, not grants.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE SCHEMA kdb_policy;
REVOKE ALL ON SCHEMA kdb_policy FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA kdb_policy FROM anon';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA kdb_policy FROM authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA kdb_policy FROM service_role';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime') THEN
    EXECUTE 'REVOKE ALL ON SCHEMA kdb_policy FROM kdb_ingest_runtime';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_policy_registry_writer') THEN
    CREATE ROLE kdb_policy_registry_writer NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_policy_registry_resolver') THEN
    CREATE ROLE kdb_policy_registry_resolver NOLOGIN NOINHERIT NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA kdb_policy TO kdb_policy_registry_writer, kdb_policy_registry_resolver;

CREATE TABLE kdb_policy.policy_version (
  policy_version_id uuid PRIMARY KEY,
  tenant_ref text NOT NULL CHECK (tenant_ref ~ '^TENANT_[A-Z0-9_]+$' AND length(tenant_ref) BETWEEN 8 AND 128),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  operation text NOT NULL CHECK (operation = 'SOURCE_INTAKE'),
  purpose text NOT NULL CHECK (purpose = 'kdb_knowledge_intake'),
  policy_version integer NOT NULL CHECK (policy_version > 0),
  candidate_id text NOT NULL CHECK (candidate_id = 'SC01-O1-INTAKE-REGISTRY-CANDIDATE-v1'),
  candidate_version integer NOT NULL CHECK (candidate_version = 1),
  candidate_sha256 text NOT NULL CHECK (candidate_sha256 = '695891dcbf512a6ecafb95b89dc5434ee37ac6221b747abf86a60a465ad8c87c'),
  candidate_sha256_computed text NOT NULL CHECK (candidate_sha256_computed = candidate_sha256),
  manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  manifest_bytes bytea NOT NULL CHECK (octet_length(manifest_bytes) BETWEEN 1 AND 65536),
  state text NOT NULL CHECK (state IN (
    'DRAFT_POLICY','APPROVED_FOR_REGISTRATION','REGISTERED_INACTIVE','EFFECTIVE_POLICY',
    'REVOKED','SUPERSEDED','WITHDRAWN_INACTIVE'
  )),
  purpose_class text NOT NULL CHECK (purpose_class = 'TEST_ONLY_NOT_ADMITTED'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (tenant_ref, source_sha256, operation, purpose, policy_version),
  UNIQUE (policy_version_id, tenant_ref, source_sha256, operation, purpose)
);

CREATE TABLE kdb_policy.approval_event (
  event_id uuid PRIMARY KEY,
  policy_version_id uuid NOT NULL REFERENCES kdb_policy.policy_version(policy_version_id) ON DELETE RESTRICT,
  approval_operation text NOT NULL CHECK (approval_operation IN (
    'KDB_REGISTRY_POLICY_APPROVE','KDB_REGISTRY_POLICY_REGISTER','KDB_REGISTRY_POLICY_ACTIVATE',
    'KDB_REGISTRY_POLICY_REVOKE','KDB_REGISTRY_POLICY_WITHDRAW'
  )),
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$'),
  receipt_bytes bytea NOT NULL CHECK (octet_length(receipt_bytes) BETWEEN 1 AND 65536),
  nonce text NOT NULL CHECK (length(nonce) BETWEEN 8 AND 128),
  issued_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (nonce),
  UNIQUE (receipt_sha256)
);

CREATE INDEX approval_event_policy_version_id_idx
  ON kdb_policy.approval_event (policy_version_id);

CREATE TABLE kdb_policy.policy_head (
  tenant_ref text NOT NULL CHECK (tenant_ref ~ '^TENANT_[A-Z0-9_]+$'),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  operation text NOT NULL CHECK (operation = 'SOURCE_INTAKE'),
  purpose text NOT NULL CHECK (purpose = 'kdb_knowledge_intake'),
  policy_version_id uuid NOT NULL REFERENCES kdb_policy.policy_version(policy_version_id) ON DELETE RESTRICT,
  head_revision bigint NOT NULL CHECK (head_revision > 0),
  policy_active boolean NOT NULL DEFAULT false,
  state text NOT NULL CHECK (state IN (
    'APPROVED_FOR_REGISTRATION','REGISTERED_INACTIVE','EFFECTIVE_POLICY',
    'REVOKED','SUPERSEDED','WITHDRAWN_INACTIVE'
  )),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_ref, source_sha256, operation, purpose),
  FOREIGN KEY (policy_version_id, tenant_ref, source_sha256, operation, purpose)
    REFERENCES kdb_policy.policy_version (policy_version_id, tenant_ref, source_sha256, operation, purpose)
    ON DELETE RESTRICT
);

CREATE INDEX policy_head_policy_version_id_idx
  ON kdb_policy.policy_head (policy_version_id);

CREATE TABLE kdb_policy.command_receipt (
  command_id uuid PRIMARY KEY,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 256),
  intent_digest text NOT NULL CHECK (intent_digest ~ '^[0-9a-f]{64}$'),
  result_bytes bytea NOT NULL CHECK (octet_length(result_bytes) BETWEEN 1 AND 65536),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (idempotency_key)
);

CREATE FUNCTION kdb_policy.reject_append_only() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
  RAISE EXCEPTION 'KDB_POLICY_APPEND_ONLY';
END;
$fn$;

CREATE TRIGGER policy_version_append_only
  BEFORE UPDATE OR DELETE ON kdb_policy.policy_version
  FOR EACH ROW EXECUTE FUNCTION kdb_policy.reject_append_only();
CREATE TRIGGER approval_event_append_only
  BEFORE UPDATE OR DELETE ON kdb_policy.approval_event
  FOR EACH ROW EXECUTE FUNCTION kdb_policy.reject_append_only();
CREATE TRIGGER command_receipt_append_only
  BEFORE UPDATE OR DELETE ON kdb_policy.command_receipt
  FOR EACH ROW EXECUTE FUNCTION kdb_policy.reject_append_only();

CREATE FUNCTION kdb_policy.policy_head_cas_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'KDB_POLICY_HEAD_NO_DELETE';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state IS DISTINCT FROM 'APPROVED_FOR_REGISTRATION' OR NEW.policy_active IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM kdb_policy.policy_version v
       WHERE v.policy_version_id = NEW.policy_version_id
         AND v.tenant_ref = NEW.tenant_ref
         AND v.source_sha256 = NEW.source_sha256
         AND v.operation = NEW.operation
         AND v.purpose = NEW.purpose
         AND v.state = 'APPROVED_FOR_REGISTRATION'
    ) THEN
      RAISE EXCEPTION 'POLICY_BINDING_MISMATCH';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.tenant_ref IS DISTINCT FROM OLD.tenant_ref
     OR NEW.source_sha256 IS DISTINCT FROM OLD.source_sha256
     OR NEW.operation IS DISTINCT FROM OLD.operation
     OR NEW.purpose IS DISTINCT FROM OLD.purpose THEN
    RAISE EXCEPTION 'KDB_POLICY_HEAD_KEY_IMMUTABLE';
  END IF;
  IF NEW.policy_version_id IS DISTINCT FROM OLD.policy_version_id THEN
    RAISE EXCEPTION 'POLICY_VERSION_IMMUTABLE';
  END IF;
  IF NEW.head_revision <> OLD.head_revision + 1 THEN
    RAISE EXCEPTION 'KDB_POLICY_HEAD_CAS_REVISION';
  END IF;
  IF OLD.state = 'APPROVED_FOR_REGISTRATION' THEN
    IF NEW.state NOT IN ('REGISTERED_INACTIVE','WITHDRAWN_INACTIVE','REVOKED') THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
  ELSIF OLD.state = 'REGISTERED_INACTIVE' THEN
    IF NEW.state NOT IN ('EFFECTIVE_POLICY','REVOKED','WITHDRAWN_INACTIVE') THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
  ELSIF OLD.state = 'EFFECTIVE_POLICY' THEN
    IF NEW.state IS DISTINCT FROM 'REVOKED' THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
  ELSE
    RAISE EXCEPTION 'PHASE_SKIP';
  END IF;
  IF NEW.state = 'EFFECTIVE_POLICY' THEN
    IF NEW.policy_active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
  ELSE
    IF NEW.policy_active IS DISTINCT FROM false THEN
      RAISE EXCEPTION 'PHASE_SKIP';
    END IF;
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER policy_head_cas_guard
  BEFORE INSERT OR UPDATE OR DELETE ON kdb_policy.policy_head
  FOR EACH ROW EXECUTE FUNCTION kdb_policy.policy_head_cas_guard();

REVOKE ALL ON FUNCTION kdb_policy.reject_append_only() FROM PUBLIC;
REVOKE ALL ON FUNCTION kdb_policy.policy_head_cas_guard() FROM PUBLIC;

ALTER TABLE kdb_policy.policy_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.policy_version FORCE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.approval_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.approval_event FORCE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.policy_head ENABLE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.policy_head FORCE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.command_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE kdb_policy.command_receipt FORCE ROW LEVEL SECURITY;

CREATE POLICY policy_version_writer_insert ON kdb_policy.policy_version
  FOR INSERT TO kdb_policy_registry_writer WITH CHECK (true);
CREATE POLICY policy_version_writer_select ON kdb_policy.policy_version
  FOR SELECT TO kdb_policy_registry_writer USING (true);
CREATE POLICY policy_version_resolver_select ON kdb_policy.policy_version
  FOR SELECT TO kdb_policy_registry_resolver USING (true);

CREATE POLICY approval_event_writer_insert ON kdb_policy.approval_event
  FOR INSERT TO kdb_policy_registry_writer WITH CHECK (true);
CREATE POLICY approval_event_writer_select ON kdb_policy.approval_event
  FOR SELECT TO kdb_policy_registry_writer USING (true);
CREATE POLICY approval_event_resolver_select ON kdb_policy.approval_event
  FOR SELECT TO kdb_policy_registry_resolver USING (true);

CREATE POLICY policy_head_writer_insert ON kdb_policy.policy_head
  FOR INSERT TO kdb_policy_registry_writer WITH CHECK (true);
CREATE POLICY policy_head_writer_update ON kdb_policy.policy_head
  FOR UPDATE TO kdb_policy_registry_writer USING (true) WITH CHECK (true);
CREATE POLICY policy_head_writer_select ON kdb_policy.policy_head
  FOR SELECT TO kdb_policy_registry_writer USING (true);
CREATE POLICY policy_head_resolver_select ON kdb_policy.policy_head
  FOR SELECT TO kdb_policy_registry_resolver USING (true);

CREATE POLICY command_receipt_writer_insert ON kdb_policy.command_receipt
  FOR INSERT TO kdb_policy_registry_writer WITH CHECK (true);
CREATE POLICY command_receipt_writer_select ON kdb_policy.command_receipt
  FOR SELECT TO kdb_policy_registry_writer USING (true);
CREATE POLICY command_receipt_resolver_select ON kdb_policy.command_receipt
  FOR SELECT TO kdb_policy_registry_resolver USING (true);

GRANT INSERT, SELECT ON kdb_policy.policy_version, kdb_policy.approval_event, kdb_policy.command_receipt
  TO kdb_policy_registry_writer;
GRANT INSERT, SELECT, UPDATE ON kdb_policy.policy_head TO kdb_policy_registry_writer;
GRANT SELECT ON kdb_policy.policy_version, kdb_policy.approval_event, kdb_policy.policy_head, kdb_policy.command_receipt
  TO kdb_policy_registry_resolver;

REVOKE ALL ON TABLE kdb_policy.policy_version, kdb_policy.approval_event, kdb_policy.policy_head, kdb_policy.command_receipt
  FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA kdb_policy FROM anon, authenticated';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA kdb_policy FROM service_role';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kdb_ingest_runtime') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA kdb_policy FROM kdb_ingest_runtime';
  END IF;
END $$;

COMMIT;
