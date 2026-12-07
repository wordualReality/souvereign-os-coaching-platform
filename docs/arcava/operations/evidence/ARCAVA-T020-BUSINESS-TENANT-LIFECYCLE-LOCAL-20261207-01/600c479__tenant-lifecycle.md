# BusinessTenant lifecycle (local T020 slice)

Packet: `ARCAVA-T020-BUSINESS-TENANT-LIFECYCLE-LOCAL-20261207-01`  
Trace: R02-FR-ARC-001; ARC10-T020; ATC-04 AG-ARC-001 / SM-ARC-01.  
Status: local developer implementation, **not** full T020/T110/A09 admission. E08 remains HOLD. Q1–Q4 unchanged.

## Actor and outcome

An authorized platform operator, represented only by a trusted synthetic actor plus
operation-specific evidence, can:

1. create a BusinessTenant in `PROVISIONING` with a service-generated typed `TenantId` and unique slug
2. separately activate it to `ACTIVE`
3. suspend and resume (`ACTIVE` ↔ `SUSPENDED`)
4. close it from `ACTIVE` or `SUSPENDED` to terminal `CLOSED`

The tenant cannot be created `ACTIVE`, cannot self-authorize, and cannot infer
creator or admin authority from a caller flag. `TenantModel` snapshots stay
`NOT_VERIFIED` even when the label is `ACTIVE`. OwnerGuard production remains
`PIAC_NOT_CONNECTED` for `SENSITIVE_CLIENT_READ`.

## Flow

Commands run only through `TenantLifecycleService`:

1. `TenantLifecycleGuard.authorize` with exact actor, operation, purpose
   `PLATFORM_TENANT_LIFECYCLE`, target slug or `TenantId`, expected revision,
   policy/decision refs, currentness and revocation window
2. on allow, the disposable local journal persists lifecycle, revision, actor,
   decision/policy refs, audit receipt and command digest atomically
3. same command key returns the original receipt; a different payload on that
   key is a replay conflict
4. expected revision must match the stored revision for new transitions

Production `new TenantLifecycleGuard(Clock)` has no context source and denies
**before** journal lookup. The positive source constructor is package-private
`SYNTHETIC_TEST_ONLY`. No HTTP route, Spring bean or registered production
operation is added (`Application` still scans only `com.projectb.api.active`).

Storage is a dedicated JSONL journal in a disposable directory. It is not the
client `JourneyJournal`, not SQL, and not an admitted PG17 migration.

## Lifecycle

| Command | From | To |
| --- | --- | --- |
| CREATE | (none) | PROVISIONING, revision 1, generated TenantId |
| ACTIVATE | PROVISIONING | ACTIVE |
| SUSPEND | ACTIVE | SUSPENDED |
| RESUME | SUSPENDED | ACTIVE |
| CLOSE | ACTIVE or SUSPENDED | CLOSED (terminal) |

Invalid: create-as-ACTIVE; suspend/close from PROVISIONING; activate from
SUSPENDED (resume is required); any command from CLOSED; duplicate slug;
stale expected revision; foreign/mismatched slug.

## Denial

Denied before lookup: missing, null, production, wrong operation, foreign tenant,
stale/revoked/unknown evidence, unbound policy/decision refs, time/revocation
window, malformed slug/actor/purpose. Wrong purpose is request-invalid.
Lookups are not performed on the production path.

After allow: duplicate slug, stale revision, invalid transition, divergent
replay, missing tenant, unavailable journal, corrupt interior record.

Errors are typed codes without foreign tenant records, slugs or raw journal text.

## Tested scope (A1–A6)

Focused `TenantLifecycleIntegrationTest` plus retained OwnerGuard/TenantModel
contracts:

- unique slug, typed non-nil `TenantId`, PROVISIONING-only create
- valid transition path and rejected illegal/terminal transitions, durable reopen
- missing/stale/revoked/foreign/wrong-operation/null-purpose and production deny
  with no additional journal observation
- CAS stale revision, concurrent duplicate slug, exact same-key replay after
  reopen, divergent key conflict
- durable actor/audit/receipt, injected commit failure, complete malformed
  interior line fail-closed, no mutation of a second journal
- `TenantModel` remains NOT_VERIFIED for every SM-ARC-01 label; OwnerGuard
  public path still `PIAC_NOT_CONNECTED`

## Residual gaps

- no live PIAC/KDB issuer, workload identity, tenant grant or Access-Decision
- no hosted `project_b.tenants` row, slug query, SQL/RLS or migration allocation
- no production HTTP/API, Founder-as-operator authentication, or A09 PASS
- E08 SC01 editorial target remains NOT_ESTABLISHED
- Q1–Q4 in the owner-guard contract stay OPEN / PROPOSED_NOT_ADMITTED
