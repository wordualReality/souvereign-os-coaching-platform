# Protocol load-downgrade definitions V1.1 (TEST_ONLY)

Packet: KDB-LOAD-DOWNGRADE-V11-PIN-REPAIR-01. Owner `GPT_BUILDER_KDB`.
Local definition only. No personal load values, no live admission, no
duration invention, no Search/Explorer/PD01/PA05 replay.

Kompass may propose Ideal → tragbar only from these pinned variants. If a
stage is `PROTOCOL_OPEN`, shorten the suggested plan window only. Do not
change the protocol. Confirmation still happens in Kompass, not here.
Positive DEFINED is not a consumer admission.

## Pins

Reuse existing fixtures. Do not rewrite PD01 or PA05 producer files. The
module holds an independent identity tuple (protocol, version,
sourceVersion, module, taxonomy, candidate, versionNo, contentHash, rule,
snapshot, synthetic scope flags) plus the known fixture SHA-256. A mutable
JSON copy cannot reseal the pin. Optional query `content_hash` never
bypasses that pin.

| Pin | ProtocolVersion | Ideal | Standard / Minimal |
| --- | --- | --- | --- |
| PIN_PD01 | `0d010000-0000-4000-8000-000000000010` | Morgen-Check-in, one required step | `PROTOCOL_OPEN` (the only step cannot be dropped) |
| PA05_EXACT_PIN | `05000000-0000-4000-8000-000000000010` | Version pin only, instructions unknown | `PROTOCOL_OPEN` |

Hashes stay `5393b2bd…eae8` (PD01) and `f1a8594e…6574` (PA05). Fixture
digests stay `51c76015…ff52` (PD01) and `4f21c6e3…8698` (PA05). Catalog
completeness is `UNKNOWN`. Validity and currentness are `NOT_VERIFIED`.
Source payload hash is `UNKNOWN`. Unknown protocol IDs are
`PROTOCOL_OPEN`, not a substitute latest. Mixed PD01/PA05 identity is
denied. Swapped `sourceVersionId`, revoked/withdrawn rights/lifecycle, or
a changed content hash without a caller hash are `ABSTAIN` with no DEFINED
stage. Duration stays `UNKNOWN` because neither pin has a KDB
DurationSpecification.

## Run

```
python3 services/kdb/offline_protocol_load_downgrade.py tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json
```

That path is a contract file and is rejected as a query (no latest fill).
Pass a query JSON with `protocol_id`, `protocol_version_id`, optional
`content_hash`, and `personal_values` omitted or `ABSENT`.

```
python3 -m unittest tests.kdb.test_offline_protocol_load_downgrade -v
```

## Reuse

| Decision | Source | Reason |
| --- | --- | --- |
| ADAPT | `tests/kdb/fixtures/pd01_morning_checkin_detail_contract.v1.json` | Existing PD01 pin; read-only; digest pinned. |
| ADAPT | `tests/kdb/fixtures/pa05_catalog_contract.v1.json` | Existing PA05 pin; do not fill from PD01. |
| REJECT | Personal load values, Docker/SQL, latest substitution, invented duration | Outside definition contract. |
| REJECT | Self-resealing mutable contract fields as identity | Owner-QS: swapped source, revoked source, omitted hash. |
