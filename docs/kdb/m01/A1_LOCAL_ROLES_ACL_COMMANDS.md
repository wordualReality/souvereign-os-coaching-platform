# KDB A1 local roles, creator/default ACL, O1/O2/O3

Packet: local isolated PostgreSQL 17 proof after hosted A0
`20261121111106` / `kdb_m01_001_core_foundation_a0` on `ujdzahwlximlmndexgmx`.

This packet does **not** re-run hosted SQL001 and does **not** mutate hosted
schemas. Frozen originals stay byte-identical:

- `database/migrations/kdb/20261023140000__kdb_m01_001__core_foundation.sql` (A0)
- `database/migrations/kdb/20261023140100__kdb_m01_002__security_boundary.sql`
- `database/migrations/kdb/20261023140200__kdb_m01_003__api_boundary.sql`
- P3 fail-closed, P4 digest, P25/P26/A04 sources

Additive correction only: `tests/kdb/fixtures/a1_creator_default_acl_additive.sql`
closes the global PUBLIC EXECUTE default that SQL002's schema-scoped REVOKE
cannot close (P25). It does **not** GRANT future `kdb_ops` functions to
`kdb_ingest_runtime`. Explicit O1/O2/O3 EXECUTE remains in frozen SQL003.
Harness `tests/kdb/pg17_a1_roles_acl_commands.py` creates synthetic
`kdb_ops.a1_no_runtime_default_grant()` as `kdb_command_owner` and asserts
runtime/PUBLIC/anon/authenticated/service_role EXECUTE stay false.

Local order: bootstrap + synthetic legacy → SQL001 (A0 replica) → SQL002 →
A1 additive ACL → SQL003 → helper negative → P3 → P4. SQL001 is not applied
a second time. O1/O2/O3 remain fail-closed until trust/PIAC; no public
runtime rights; SECURITY DEFINER search_path is `pg_catalog`;
extensions/public ACLs are fingerprinted and must not change.

Gates still open: hosted SQL002/003, merge, production, signed PIAC allow path.
