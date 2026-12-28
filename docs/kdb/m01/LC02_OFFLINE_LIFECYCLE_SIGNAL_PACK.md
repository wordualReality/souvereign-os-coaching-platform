# LC02 offline lifecycle signal pack

Packet: `KDB-LC02-LOCAL-LIFECYCLE-SIGNAL-CONTRACT-20261126-01`
Contract: `kdb.lc02.lifecycle-signal-pack.v1`
Family: `EV-KDB-001` CanonicalLifecycleChanged over `CT-KDB-006`

KDB owns publication, revalidation, supersession, and withdrawal signals. This increment wraps those facts as a closed TEST_ONLY event pack plus an in-memory replay/reconciliation oracle. It is not outbox dispatch, Hosted delivery, a consumer write, or a replacement/rebind.

Inner envelopes follow ATC-05 B4/P2. Payload follows ATC-05 P4 EV-KDB-001: exact canonical object/version, prior/new SM-KDB-03 state, `effective_at`, `lifecycle_revision`, reason codes, rights/safety/policy, optional fixture-linked `replacement_ref`, and minimized evidence refs. Unchanged versions emit no change event. Rights revocation blocks further use without a new lifecycle kind. A replacement ref never auto-rebinds.

No in-repo EV-KDB-001 producer schema existed. LC02 is a local wrapper only. LC01 ProtocolVersion pins are mapped as `CanonicalKnowledgeItem` Exact refs (`id` = protocol_id, `version_id` = protocol_version_id). The Arcava revalidation example stays coherent with the LC01 affected pin. Snapshot order is unattested. Wrapper authority remains `NOT_ADMITTED` / `NON_EXECUTABLE` / `SNAPSHOT_UNTRUSTED` / `OUTBOX_NOT_EMITTED`.

Replay uses ATC-05 P6: one effect per `(producer_namespace, event_id)`; same fact `DUPLICATE_NO_EFFECT`; conflicting fact `QUARANTINE`; unsupported schema major `UNSUPPORTED`; per-resource revision monotone independent of arrival time; gap `RECONCILIATION_REQUIRED` unless an explicit synthetic reconciliation receipt is supplied; older signal `STALE_NO_ROLLBACK`. Malformed, unknown, cross-scope, and unregistered transitions fail closed without leaking payload.

The pack reuses `evaluate_lifecycle_read_eligibility` and `require_tenant_scope`. It does not splice PA05 into P10, write C04/C05, emit outbox, or talk to Hosted or live PIAC.

```
python3 services/kdb/offline_lifecycle_signal_pack.py \
  tests/kdb/fixtures/lc02_synthetic_lifecycle_signals.json \
  --pack-out /Users/aydin/.agents/scratch/kdb-lc02-offline-lifecycle-signal-20261126/pack.json \
  --receipt-out /Users/aydin/.agents/scratch/kdb-lc02-offline-lifecycle-signal-20261126/oracle_receipt.json
python3 -m unittest tests.kdb.test_offline_lifecycle_signal_pack
```

`docs/kdb/m01/KDB_CURRENT_POINTER.md` is not rewritten. Live PIAC remains OFF.
