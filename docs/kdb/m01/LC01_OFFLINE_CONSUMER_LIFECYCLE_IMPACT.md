# LC01 offline consumer lifecycle impact

Packet: `KDB-LC01-OFFLINE-CONSUMER-LIFECYCLE-IMPACT-20261126-01`
Contract: `kdb.lc01.consumer-impact.v1`

KDB projects which bound ProtocolVersion pins in SOV and Arcava must be reviewed or blocked after rights withdrawal, retraction, revalidation, or a version change. KDB owns publication, revalidation, supersession, and withdrawal signals. SOV and Arcava remain the consumer systems that would mark a pin stale, review-required, or blocked. This increment does not mutate those records, issue a replacement version, or auto-rebind.

A coherent published pin that is still `READ_ELIGIBLE_OFFLINE_ONLY` is `UNCHANGED_TEST_ONLY`. That is not `ALLOW`. Revalidation maps to `REVIEW_REQUIRED`. Supersession maps to `STALE_REVIEW_REQUIRED` with a null replacement id. Withdrawal, revoked source rights, pin mismatch, missing current version, tenant/purpose mismatch, and malformed or forked history map to `BLOCKED`. Unknown evaluator errors map to `ABSTAIN`. Rights revocation outranks other changes.

The projection reuses `evaluate_lifecycle_read_eligibility` and `require_tenant_scope`. It does not recompute opaque content hashes, claim a trusted event watermark, splice the PA05 catalog contract into the P10 lifecycle seed, write C04/C05, emit outbox, or talk to Hosted or live PIAC. Snapshot order is unattested.

Static HTML is the same decision set with a `TEST_ONLY / SNAPSHOT_UNTRUSTED / NON_EXECUTABLE / NOT_ADMITTED` banner. It has no scripts, forms, remote assets, or URLs. Headless browser smoke follows the existing P23 Chrome `--dump-dom` pattern when that binary still works; otherwise the smoke is `NOT_RUN` and does not block. Isolated REA runtime is not admitted.

```
python3 services/kdb/offline_consumer_lifecycle_impact.py \
  tests/kdb/fixtures/lc01_synthetic_bindings.json \
  --json-out /Users/aydin/.agents/scratch/kdb-lc01-offline-consumer-lifecycle-impact-20261126/impact.json \
  --html-out /Users/aydin/.agents/scratch/kdb-lc01-offline-consumer-lifecycle-impact-20261126/impact.html
python3 -m unittest tests.kdb.test_offline_consumer_lifecycle_impact
```

`docs/kdb/m01/KDB_CURRENT_POINTER.md` is not rewritten. Live PIAC remains OFF.
