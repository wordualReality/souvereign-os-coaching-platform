# LC03 offline CT-KDB-006 change query

Packet: `KDB-LC03-LOCAL-CT-KDB-006-CHANGE-QUERY-20261127-01`
Contract: `kdb.lc03.lifecycle-change-query.v1`
Family: `EV-KDB-001` over `CT-KDB-006` query `Q source_refs?:Exact[]; change_token?:Text; page?:PageIn | events:Event[]; next_change_token:Text`

LC02 already seals a TEST_ONLY event pack and replay oracle. LC03 is the matching producer read projection: one local callable that pages that server-owned snapshot. It is not a runtime endpoint, consumer ledger, outbox, table access, or live PIAC. LC02 remains closed.

The snapshot is built only by `evaluate_signal_pack` and checked by `replay_pack`. Caller event or watermark lists are not authority. Pagination uses `page.cursor` on the same pinned snapshot. `next_change_token` is a distinct durable checkpoint of last delivered events and is not advanced past unread rows. Completeness is never `COMPLETE` while a page remains. Repeat of the same cursor returns the same page. Offset pagination is not used.

Source refs are a local named test profile: LC02 `CanonicalKnowledgeItem` Exact `{namespace,object_type,id,version_id}` mapped through the fixture/P09 chain already bound in LC02. ATC-05 wire Exact `{producer_namespace,stable_id,immutable_version_id}` is not implemented. That gap is `ATC05_EXACT_WIRE_FIELDS_NOT_USED_LC02_CANONICAL_EXACT_PROFILE`. Omitted `source_refs` means the fixture-authorized scope. An explicit empty list returns an empty page and does not widen. Unknown, duplicate, mixed-type, or foreign-tenant inputs fail closed without leaking protected content. Caller refs are filters, not grants.

Opaque tokens are server-owned in-memory handles bound to contract, schema major, tenant, purpose, filter hash, snapshot identity, and sort boundary under a fixed fixture clock. Hash is integrity of the handle identity, not authenticity or a signature. Expired, forged, unknown, filter/schema/snapshot mismatch, or cursor/checkpoint misuse returns `STALE` or `VALIDATION_FAILED` with zero events and no implicit reset. Expired/stale tokens require authorized-source reconciliation and never table access.

Wrapper authority remains `NOT_ADMITTED` / `NON_EXECUTABLE` / `SNAPSHOT_UNTRUSTED` / `OUTBOX_NOT_EMITTED`. `as_of` and `source_high_watermark` are synthetic untrusted identity.

```
python3 services/kdb/offline_lifecycle_change_query.py \
  tests/kdb/fixtures/lc02_synthetic_lifecycle_signals.json \
  --receipt-out /Users/aydin/.agents/scratch/kdb-lc03-change-query-20261127/page_sequence.json
python3 -m unittest tests.kdb.test_offline_lifecycle_change_query
```

`docs/kdb/m01/KDB_CURRENT_POINTER.md` is not rewritten. Live PIAC remains OFF.
