# KDB A1 pgcrypto namespace delta

Live hosted A0 on `ujdzahwlximlmndexgmx` keeps pgcrypto in `extensions`.
Owner-QS `KDB-M01-A1-FINAL-CODE-OWNER-QS-20261121-01` confirmed
`extensions.digest(bytea,text)` PUBLIC EXECUTE=true, including effective
EXECUTE for `anon`, `authenticated`, and `service_role`, plus schema USAGE.

This delta seeds that live ACL. It does not REVOKE PUBLIC on the shared
digest and does not apply A04 P3/P4: those derivatives raise
`A04_EXTENSION_PRIVILEGE_PRECONDITION` when PUBLIC EXECUTE is true.
The KDB fail-closed path is a disposable local P3 analog
`tests/kdb/fixtures/a1_p3_hosted_pgcrypto_public_execute_true.sql` that
hashes through `kdb_ops.a1_hosted_digest` and revokes runtime EXECUTE on
O1/O2/O3. Frozen P3 still fails because it calls qualified `public.digest`.
The A04 export fixture `digest_public_execute=false` is stale versus live
hosted and is not used as the seed. Hosted SQL002/003 remain not executed.
