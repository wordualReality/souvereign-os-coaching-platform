# Arcava owner guard / role and RLS binding contract

Decision: `ARC36P25-ARCAVA-RLS-BINDING-CONTRACT-DRAFT-01`

State: `PROPOSED_NOT_ADMITTED`. SQL authority: NONE. This draft implements the
ARC-07 owner-domain foundation only; ARC10-T110 remains incomplete.

Sources:

- [ARC-07 role/service matrix, RLS controls and privacy gates](https://docs.google.com/document/d/1i9NEnvB3Kk9WK4zBNdDzo5eV7xYroW1qJ95ZEQmpZsM/edit)
- [ATC-07 authorization decision matrix and separate controls](https://docs.google.com/document/d/1oNv0gaHdh0skkzana9KmuagggbOXdjwwdsoDW8c_3Ns/edit)
- [ARC09-U11](https://docs.google.com/document/d/1UkD8wxgmH18wa0JNwfY_Iopnsq22idvm72PexrKeoj4/edit)
- [ARC10-T110](https://docs.google.com/document/d/1bwZrdGHeQXZcU2V5kSQeGypNnMVUAp6I3aAgVY8fHKQ/edit)

## First implemented domain scope

`CoachClientAccessService.authorizeSensitiveClientRead` returns a typed decision
and permitted decision references, without resource payload. It supports a coach
assigned to the exact client/resource and a client accessing its own resource.
The same request must bind principal, tenant, subject, resource, operation,
purpose and revision to backend evidence. Session, tenant membership, access,
assignment (coach only), consent, share and entitlement are independent gates.
Every gate requires current state, exact binding, policy/decision reference,
effective time, expiry and applicable revocation. UNKNOWN, missing, stale,
denied, expired, revoked or mismatched evidence denies access.

The domain requires consent/share/entitlement for this sensitive-read operation
also on the client path. This conservative operation scope makes no general
claim about every client self-service contract.

Production `OwnerGuard(Clock)` has no live PIAC adapter and always denies valid
requests with `PIAC_NOT_CONNECTED`. Context constructors and the context-source
injection constructor are package-private. The only positive factory exists in
test sources and is labeled `SYNTHETIC_TEST_ONLY`. No Spring bean, HTTP route,
JWT parser, trusted header, mutable GUC or public trust-registration API is added.
Package access is a code-organization boundary, not a cryptographic attestation;
a future adapter requires separate source/identity review. Current PIAC/KDB NONE
implementations and JAR lifecycle are unchanged.

## Local T020 enrollment read integration

`ArcavaAccessService.readEnrollment` applies the unchanged OwnerGuard before any
repository lookup. `ClientRelationshipRepository` reads only the existing
`com.projectb.api.domain.JourneyJournal` enrollment, associated projection and
actual internal assignment snapshot.
`ClientRelationshipModel` validates all five existing EnrollmentLink identifiers
as canonical, non-nil UUIDs: tenant, client, version, assignment and enrollment.
Unsupported historical string IDs fail closed; no backfill or SQL schema is added.
After authorization the service independently compares stored tenant/client/
enrollment with request tenant/subject/resource. Missing and mismatched entries
both return NOT_FOUND without payload. Invalid stored values and storage faults
return safe typed statuses with no raw values or exceptions. Successful reads
expose only enrollment and journey-version identifiers in an immutable view.

The storage seam grants no authority. Coach assignment evidence is independently
bound to the exact requested tenant/client/enrollment by OwnerGuard; the existing
context has no separate assignment-ID attestation. This slice neither asserts
that a PIAC decision attests the stored assignmentId nor adds such a claim. The
stored assignment/version IDs are validated and independently linked to the
actual local assignment, not promoted to verified external authority.
EnrollmentLink has no lifecycle/revocation/revision state; associated
publication state is checked below. This is not the full CT-ARC-001/003 or
enrollment lifecycle implementation.

The integration suite actually creates, updates, publishes and assigns through
the existing journal APIs with SYNTHETIC_TEST_ONLY canonical pins and consent.
Principal/tenant/client IDs and trust clock are fixed. The journal generates its
own draft/assignment IDs and publication timestamp; tests preserve those exact
persisted values across reopen instead of inventing an unsupported clock/ID API.
Positive and negative reads are checked after journal replay, including unchanged
bytes and denied-before-lookup counters. Malformed stored links use a storage
fault-injection seam; unsupported client IDs are also persisted/replayed through
the actual source APIs. No caller body, header or bearer is trusted.

Trace: ARC10-T020 TENANT_CLIENT_ACCESS; ARC09-U02/U11; ARC-07 and ATC-07
independent owner guards. T020 and T110 full acceptance remain NOT_ADMITTED;
original A09-T07/T08/T09/T44 remain NOT_EXECUTED. Q1–Q4 below remain OPEN and
PROPOSED_NOT_ADMITTED. No live route, production bean, PIAC/KDB adapter or SQL
has been added by this local developer-integration slice.

### Publication withdrawal fence

After OwnerGuard allows the request, the repository captures the EnrollmentLink
and the Projection selected by its stored version ID, plus the local AssignmentView
selected by its stored assignment ID, inside one `synchronized(journal)` block.
The journal accessors, assign and withdraw use this same monitor. The snapshot
contains immutable source records, not a caller-provided trust boolean. All three
records describe one local
read point; there is no independently cached PUBLISHED result. A concurrent read
may linearize before a withdrawal, but a read beginning after that withdrawal
completes must see the withdrawn state. This is a single-JourneyJournal-instance
consistency boundary, not multi-process file coordination or SQL isolation.

Only exact PUBLISHED allows a view. Missing projection, WITHDRAWN, null/unknown/
lowercase state, projection tenant/version mismatch and malformed projection
identifiers return NOT_FOUND without payload. Projection tenant and version must
exactly match the already validated enrollment UUIDs; journey ID must also be a
canonical non-nil UUID. Raw phases, hashes, timestamps and errors are never
returned. A malformed enrollment still fails closed and storage faults return
READ_UNAVAILABLE. The existing service additionally checks request tenant,
subject and enrollment identity before returning its minimized view.

Regression tests keep the existing 13 integration cases and add four cases:
real journal withdrawal denies coach and client before/after replay, repeated
withdrawal is idempotent and keeps the enrollment, invalid publication snapshots
are denied, revoked/stale/unknown auth and missing live PIAC deny before lookup
even after withdrawal, and a bounded monitor/latch test orders withdrawal before
the blocked reader without sleeps. Reads preserve journal bytes. Projection
fault fixtures are synthetic storage observations, not PIAC/KDB attestations.
The withdrawal implementation did not change Journal/Kernel/OwnerGuard behavior.
The assignment follow-up below adds only read accessors to Journal/Kernel; no
HTTP readiness, production authority or SQL changes are needed.

### Local assignment-link consistency

`JourneyKernel.assignmentSnapshot(UUID)` returns the existing immutable map
entry or null. `JourneyJournal.assignmentSnapshot(UUID)` delegates under its
monitor. These are internal storage APIs, with no HTTP exposure and no new
authority registration or mutation. The repository reads them together with
enrollment and projection under the same journal monitor. No new cache is added.

The referenced record must exist, with assignment ID, tenant, client and journey
version exactly matching the validated EnrollmentLink UUIDs. Only the existing
source status `active` is accepted (lowercase, unlike projection `PUBLISHED`).
Missing, malformed, foreign, swapped, null or unknown assignment fields/status
return NOT_FOUND with null payload, just like an absent record. Storage faults
still fail closed without exception text. No new revoke operation is invented:
withdrawal leaves an assignment locally active, but the separate publication
fence still denies access. The local record does not attest coach identity,
consent, entitlement or a trusted PIAC assignment-ID binding; all existing guard
evidence remains separately required before any storage access.

Three additional integration cases exercise actual assignment creation/readback
and exact replay for coach and client, 26 synthetic missing/mismatched/invalid
assignment snapshots plus a changed enrollment reference for both roles before
and after reopen, and active-assignment/withdrawal/guard/fault interactions.
Unsupported corruptions and inactive/revoked statuses exist only in labeled
SYNTHETIC_TEST_ONLY storage fault fixtures, never as newly supported source
lifecycle operations. Existing denial-before-lookup, no-live-PIAC, revoked/stale
guard, no-byte-mutation and monitor-ordering withdrawal tests are retained.
The original 48 Maven regressions remain alongside these three cases.

## T020 typed tenant/client identity snapshots

`TenantModel.java` represents the bounded ATC-04 AG-ARC-001 BusinessTenant,
AG-ARC-003 ClientProfile and EN-ARC-002 TenantMembership identity fields.
Source: [ATC-04 identity/object and state registry](https://docs.google.com/document/d/1DEwzYlvC5etngjUnmAl5MCXQDWFQNgeaogxM1j8egQY/edit),
ARC09-U02, ARC10-T020 and ARC-07 privacy. Distinct TenantId, ClientId,
MembershipId and PiacPrincipalRef value types preserve object/owner namespaces.
They use the existing local canonical non-nil UUID representation; no new
namespace-prefixed wire ID format is admitted. UUID bytes alone cannot establish
issuer, external provenance or identity equivalence, even if two namespaces use
the same UUID. PIAC references are optional on ClientProfile and never import
PrincipalIdentity or AuthSession ownership into Arcava.

BusinessTenant supports only the four actual SM-ARC-01 labels: PROVISIONING,
ACTIVE, SUSPENDED, CLOSED. A missing label is an explicit unresolved UNKNOWN;
even a supplied ACTIVE label remains NOT_VERIFIED. No transitions or activation
operations are implemented. ClientProfile profile_status values and membership
lifecycle values are not concretely enumerated in the inspected source. They
remain explicit UnresolvedLifecycle UNKNOWN/NOT_VERIFIED knowledge metadata,
not invented domain enums. Their future actual state registries are unresolved
implementation seams; no active client/membership state is inferred here.

Membership retains a typed parent tenant and external principal reference, an
explicit supplied created_at and optional exact uint64 revision. No timestamps,
initial revisions, role labels, effective validity/revocation, current PIAC
decision, policy or activation evidence are manufactured. Missing required
identity/provenance fields are rejected; absent optional revision remains absent.
ARC10's full membership role/validity/revocation and unique(tenant,principal,role)
constraints require their complete admitted lifecycle/role contract and are not
claimed by this minimal EN-ARC-002 identity snapshot.

Records and their values are immutable. Scope checks compare tenant/client or
membership-parent identity only, never authorize a sensitive read. Diagnostic
strings redact principal/private refs and tenant labels/legal-scope refs; raw
malformed identity inputs are not included in thrown errors. The model stores
only an opaque optional SensitiveProfileRef, no private profile body. The actual
PIAC authority and the existing OwnerGuard remain independent and closed.
Full tenant/client snapshots are not wired into the repository or access service:
the ClientProfile-to-principal equivalence/adapter contract is unresolved. The
identity-only model projection described below reuses the distinct ID types.

Nine SYNTHETIC_TEST_ONLY contract tests cover distinct namespaces and optional
refs, immutable values, malformed/nil/foreign-format identifiers, cross-tenant/
wrong-client scope, required status/provenance, uint64 boundaries, redaction and
default-closed sensitive-read decisions for every source TenantState label.
The prior 51 Maven cases, including tenant-admin/service denial, assignment and
withdrawal/replay regressions, are retained. No model grants tenant-admin blanket
client access. This is a source-scoped developer model, not an admitted stored
aggregate lifecycle, PIAC decision, T020/T110 completion or Security Acceptance.

## Typed CoachAssignment and Enrollment snapshots

`CoachEnrollmentModel` adds immutable source-local ATC-04 AG-ARC-004/005
snapshots, reusing TenantModel TenantId, ClientId and PiacPrincipalRef. Distinct
AssignmentId, EnrollmentId and JourneyVersionRef wrap canonical non-nil UUIDs
with ARCAVA namespace metadata. JourneyVersionRef is an exact local identity
reference, not verified publication, rights or KDB evidence. Equal UUID bytes in
different object/owner types do not imply identity equivalence or issuer proof.

SM-ARC-02 defines exactly PENDING, ACTIVE, ENDED, REVOKED for assignments;
SM-ARC-03 defines PENDING, ACTIVE, COMPLETED, CANCELLED, REVOKED for enrollments.
These are snapshot labels only. No transition, activation, revoke command or
assignment grant is implemented. The source does not enumerate assignment roles:
RoleKnowledge UNKNOWN/NOT_VERIFIED is unresolved metadata, not a guessed role.

CoachAssignment holds its ID, tenant/client, external coach principal reference,
unresolved role, exact source state, required validFrom and optional validUntil.
A declared end must be strictly after the start; zero/reversed windows reject.
The explicit requireCurrentWindow(at) check uses start-inclusive/end-exclusive
bounds and rejects a missing clock instant, future start and expiry. An absent
end is a declared open interval, not a trusted validity assertion. Historical
expired snapshots remain representable without silently using the host clock;
their current-window check fails. Passing it never grants access or activates a
PENDING state. Enrollment carries ID, tenant/client scope, exact JourneyVersion
reference, source state and required effectiveAt; no timestamp is manufactured.

Both snapshots verify local ClientProfile tenant/client links when explicitly
requested, without equating the profile ID with a PIAC principal. They always
remain NOT_VERIFIED, including ACTIVE labels and current windows. No trusted
evidence field or caller-supplied trusted boolean is introduced. Missing, expired,
revoked or ambiguous authority remains rejected by the unchanged OwnerGuard;
the model cannot issue or register PIAC/session/consent/share/entitlement proof.
Diagnostics omit client and coach identifiers and validation does not echo raw
malformed inputs. Required null identities/states/times/role metadata reject.

Eight SYNTHETIC_TEST_ONLY tests cover canonical identity and scope, exact source
enums, malformed/nil/foreign-format IDs, wrong tenant/client, null required fields,
temporal boundaries, non-authorizing ACTIVE/expired snapshots and immutable,
redacted diagnostics. Prior 60 Maven tests are retained, including independent
stale/revoked/unbound evidence denial and persisted withdrawal/assignment replay.
JourneyJournal AssignmentView and EnrollmentLink are not replaced or converted;
there is no second mutable store, live adapter, controller, bean or SQL change.
Residual seams: exact assignment role, authenticated producer decisions,
assignment/enrollment activation/transition provenance, and any future reviewed
full-aggregate mapping to existing persisted records beyond the identity-only
bridge below. Full T020/T110 remains NOT_ADMITTED.

## Pure typed journal identity bridge

`ClientRelationshipModel.typedIdentity()` maps only its five already validated
UUID fields to JournalIdentity, in their existing source order: TenantId,
ClientId, JourneyVersionRef, AssignmentId, EnrollmentId. This is an immutable
read-only identity projection with local requireScope and requireSameIdentity
comparisons. It performs no I/O or storage lookup and does not assert that a
snapshot is current, internally consistent or authorized. Its diagnostic string
redacts identity values; mismatch errors contain no raw values.

The journal does not supply an admitted assignment role, trusted validity,
PIAC principal/decision, effectiveAt or activation provenance. The bridge
therefore constructs neither full CoachAssignment nor full Enrollment and does
not map local `active` to admitted AssignmentState.ACTIVE. It supplies no role,
time, lifecycle status, issuer or trust boolean. A previously obtained typed ID
can still name a withdrawn resource; the identity alone never authorizes a read.

OwnerGuard, ArcavaAccessService, ClientRelationshipRepository and Journal/Kernel
are unchanged. Guard-before-storage, the order of the atomic journal reads,
PUBLISHED-only fence, exact local active assignment linkage and legacy UUID
EnrollmentView remain unchanged. The mapping is a method on the existing model;
it does not expose a new route, adapter registration or alternate read path.

Five pure contract tests verify exact mapping, distinct object/PIAC namespaces
even with equal UUID bytes, malformed/nil/missing inputs, mismatch in each of the
five IDs and redacted diagnostics. Two additional integration cases use actual
Journal create/update/publish/assign and reopen: exact mapping after a synthetic
guarded read, no model payload for inconsistent local assignment or actual
withdrawal, and no-live-PIAC denial before lookup even with a prior typed identity.
Reads preserve journal bytes. Unsupported assignment corruption uses only the
existing SYNTHETIC_TEST_ONLY storage seam. The prior 68 Maven tests are retained.
No original A09 admission or production trust is inferred. Full T020/T110,
Q1-Q4, trusted producer/PIAC binding and the previously listed seams remain open.

## Local T020 BusinessTenant lifecycle (command journal)

`ARCAVA-T020-BUSINESS-TENANT-LIFECYCLE-LOCAL-20261207-01` adds a **separate**
operation-specific guard and disposable journal. It does not extend
`TrustedRequestContext.Operation` beyond `SENSITIVE_CLIENT_READ` and does not
teach OwnerGuard a tenant-admin bypass.

`TenantLifecycleGuard` requires exact trusted actor, command, purpose
`PLATFORM_TENANT_LIFECYCLE`, slug or TenantId, expected revision, policy and
decision refs, current state and an unexpired/unrevoked window. Public
`TenantLifecycleGuard(Clock)` denies with `PRODUCTION_DENY` before any journal
lookup. The context-source constructor is package-private SYNTHETIC_TEST_ONLY.
Caller-asserted admin/creator flags do not exist.

`TenantLifecycleService` creates only `PROVISIONING` with a service-generated
typed TenantId and unique slug, then separately activates, suspends/resumes and
terminally closes. Replay is bound to a length-prefixed digest of operation,
authorized actor, typed tenant or create slug, name, expected revision and key.
A separately authorized tenant cannot obtain another tenant's receipt by reusing
the command key. Invalid transitions, duplicate slugs, stale CAS revisions and
divergent command-key replay fail closed. Persistence is a dedicated JSONL
journal, not `JourneyJournal` and not SQL; reopen validates the same invariants
and discards an incomplete trailing line. No HTTP, bean or production operation
is registered.

`TenantModel` snapshots remain NOT_VERIFIED, including ACTIVE labels.
OwnerGuard production remains `PIAC_NOT_CONNECTED`. Q1–Q4 below are unchanged.
Full T020/T110/A09 stay NOT_ADMITTED. E08 remains HOLD.

See `docs/arcava/tenant-lifecycle.md` for actor/outcome/flow/denial detail and
the tested A1–A6 scope.

## Role contract

| Domain role | Grounded scope | This sensitive-read service |
| --- | --- | --- |
| CLIENT | Own admitted resources | Own subject + all applicable gates |
| COACH | Assigned client/resource | Exact assignment + all gates |
| TENANT_ADMIN | Tenant management | Denied; no sensitive-client bypass |
| ARCAVA_APPLICATION_SERVICE | Owner-local operations | Denied; no operation contract here |
| PROVIDER_ADAPTER | Bounded provider operation | Denied |
| COMPOSITION_SERVICE | Arcava draft/review write | Denied |
| AUDIT_READER | Minimized read-only audit | Denied |
| MIGRATION_OWNER | Migration-only | Denied |

These are domain roles, not PostgreSQL identities or grants. Arcava consumes
PIAC CT-SHC-001..005 evidence, KDB verified publication/rights/version and SOV
runtime outcomes through future reviewed contracts. No Arcava role transfers
foreign authority. Provider operations additionally need ProviderPermission;
they are outside the implemented sensitive-read operation.

## Proposed database controls

RLS defaults DENY. PUBLIC/anon privileged mutation is forbidden. Prefer SECURITY
INVOKER. Any justified later SECURITY DEFINER requires a dedicated least-privilege
NOLOGIN/NOSUPERUSER/NOBYPASSRLS owner, fixed minimal search_path, qualified
references and exact tests. No direct cross-owner SQL or FK cascade. The shared
`project_b` baseline and historical RLS seed do not establish Arcava table
ownership or admitted production policy.

## Unresolved decisions

Q1 — Which exact schema/table/migration allocations are Arcava-owned? Proposal:
owner-approve a source-pinned table-by-table manifest before new RLS SQL. No
physical ownership is inferred from existing `project_b` names.

Q2 — Which trusted CT-SHC identity/session/tenant/decision envelope, audience,
expiry and revocation mechanism feeds the backend-only context? Proposal:
reviewed adapter evidence binding. No JWT claim names, caller headers or
caller-set PostgreSQL context are selected by this draft.

Q3 — Which login/scoped-role/invoker/ACL and non-spoofable session boundary is
admitted? Proposal: least-privilege owner-approved runtime identity and independent
authentication-source review, with actual PG17 catalog proof. Exact names and
privileges remain unspecified.

Q4 — Which new policy source and real SQL tests are authorized? Proposal: separate
migration-owner source pin and private disposable PG17 role tests: valid tenant,
assigned coach and client self-read; wrong tenant/subject, unassigned coach,
missing consent/share/entitlement, admin overreach, PUBLIC/default ACL,
self-elevation and foreign-schema denial, with sanitized audit. Resolve Q1–Q3
before generating or executing a new RLS migration.

## Evidence and admission

Tests use fixed UTC time and immutable synthetic identifiers. Denials contain
only typed reasons; no sensitive payload or raw trust-source error is returned.
Allowed synthetic domain decisions expose decision references for audit use;
no durable audit writer or full A09-T44 security acceptance is claimed.
T150 PARTIAL; original T01 PARTIAL_NOT_ADMITTED; T04/T44/T48 NOT_EXECUTED;
T48 admitted evidence 0/86. Hosted, production, Security Acceptance and merge
remain outside this packet.
