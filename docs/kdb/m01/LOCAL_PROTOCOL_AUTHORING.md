# Local protocol authoring (TEST_ONLY)

Packet: `KDB-LOCAL-PROTOCOL-AUTHORING-01` plus Knowledge Studio
`KDB-LOCAL-KNOWLEDGE-STUDIO-01`. R2 path boundary remains closed.

This increment is a local editorial journey: capture a repo-local source file,
create a versioned protocol draft, attach change-request feedback, edit a new
revision, and render a static HTML workbench. It is `LOCAL_DRAFT`,
`TEST_ONLY`, `SNAPSHOT_UNTRUSTED`, `NOT_ASSIGNED`, `NOT_ADMITTED`,
`NOT_PUBLISHED`, and `NON_EXECUTABLE`. Local source and draft revision IDs
are not `SourceVersion` or `ProtocolVersion`. Rights are asserted, not
verified. Unknown taxonomy or module must be explicit. A draft with unknown or
unverified module, taxonomy, or rights stays editable and is labelled
`LOCAL_DRAFT_UNRESOLVED_REQUIRED`, never `LOCAL_DRAFT_STRUCTURALLY_COMPLETE`.
Review preview is
always `BLOCKED_REVIEW_PREVIEW`. Nothing here is P70 validation, P80
feedback admission, P90 promotion, C04/C05, PIAC, O1, or publication.

`docs/kdb/m01/KDB_CURRENT_POINTER.md` is not rewritten. Live PIAC remains
OFF. E08 HOLD stays on authority-dependent operations only.

## Run

Workspace names must be a single new directory directly under
`tests/kdb/demo-artifacts`. Containment is checked lexically and after
resolve, including the repo-to-demo path, before any mkdir, read, or write.
`--init` with an absolute path outside that directory is denied and does not
create the outside path. The CLI creates that folder only with `--init`.
Outputs stay in the same workspace. Do not reuse a foreign workspace.
Draft `meta.json`, `revisions/`, and `feedback/` must be real directories or
regular files inside the draft folder. A symlink there is `SYMLINK_DENIED`
and does not write, advance head, or emit a report.

## Knowledge Studio (loopback)

Same core. Native forms on `127.0.0.1` only. No scripts. Workspace names are
`local-authoring-studio-<token>`. Capture uses only the pinned fixture.
Search filters already validated local records. Compare uses Python `difflib`
on exact immutable revisions. Publication stays unavailable.

```sh
python3 services/kdb/offline_authoring_workbench.py \
  --workspace local-authoring-studio-demo \
  --port 0
```

Stop with Ctrl-C. Reopen the same workspace name; state comes from the file
core, not the browser. Discard only that exact directory:

```sh
rm -rf tests/kdb/demo-artifacts/local-authoring-studio-demo
```

Desktop shell: Ink header, mint sidebar (Suche / Quellen / Protokolle /
Review / Versionen / Evidenz / Taxonomie), source/evidence/editor,
status/provenance SVG. At 390px and 360px the columns stack with
`minmax(0,1fr)`, wrapping hashes, full-width controls, and stacked feedback
cards. An unknown `draft` query is `DRAFT_NOT_FOUND` and does not open
another draft. Saved PA05 module and taxonomy options stay selected on
reopen. Capture checks the pinned fixture SHA-256
`00943cc77a4e273b03ec210ad0ffe49889ab20dc7aae9fc4b8b3e2e018eeee78`.
Host and Origin must match this loopback host and port. Empty, denied,
filter-miss, and unresolved states are visible. Slides `csbp02_kdb_web` /
`csbp02_kdb_mobile` and `csbp_kdb_edit` / `csbp_kdb_review` are visual
traces, not data.

Capability map: CAP-KDB-PIPE via `capture_source` / `_span_records`;
CAP-KDB-CANON via create/edit/load/feedback; CAP-KDB-TAX via explicit unknown
or PA05 unverified refs. CAP-KDB-SYN and CAP-KDB-LC are not covered.

```sh
python3 services/kdb/offline_protocol_authoring_cli.py capture \
  --workspace local-authoring-01-demo \
  --source tests/kdb/fixtures/local_authoring_01_source.txt \
  --source-id LOCAL_AUTHORING_01 \
  --attribution synthetic-operator \
  --init
```

Draft JSON (repo-local file; extra keys and missing required keys fail closed):

```json
{
  "title": "Quiet breath before desk work",
  "intended_use": "Local editorial preparation only",
  "goal": "Offer three quiet breaths without medical claim",
  "steps": [
    "Drop the shoulders",
    "Inhale for four seconds",
    "Exhale for six seconds"
  ],
  "owning_module_ref": "UNKNOWN_MODULE_NOT_ADMITTED",
  "taxonomy_version_ref": "UNKNOWN_TAXONOMY_NOT_ADMITTED",
  "safety_uncertainty_note": "Not medical advice. Rights unverified.",
  "claims": [
    {"locator": "bytes:66-84", "label": "goal-span"},
    {"locator": "bytes:104-109", "label": "step-one"}
  ]
}
```

`owning_module_ref` / `taxonomy_version_ref` accept only
`UNKNOWN_MODULE_NOT_ADMITTED` / `UNKNOWN_TAXONOMY_NOT_ADMITTED` or the PA05
fixture UUIDs `05000000-0000-4000-8000-000000000013` /
`05000000-0000-4000-8000-000000000014` as `LOCAL_FIXTURE_REF_UNVERIFIED`.
Any other value is `UNKNOWN_REQUIRED_FIELD`.

```sh
python3 services/kdb/offline_protocol_authoring_cli.py create \
  --workspace local-authoring-01-demo \
  --source-id LOCAL_AUTHORING_01 \
  --draft-json <repo-local-draft.json>
python3 services/kdb/offline_protocol_authoring_cli.py feedback \
  --workspace local-authoring-01-demo \
  --draft-id LOCAL-DRAFT-<16-hex> \
  --revision 1 \
  --request "Clarify that this is not a medical protocol."
python3 services/kdb/offline_protocol_authoring_cli.py edit \
  --workspace local-authoring-01-demo \
  --draft-id LOCAL-DRAFT-<16-hex> \
  --expected-parent 1 \
  --draft-json <repo-local-draft-v2.json>
python3 services/kdb/offline_protocol_authoring_cli.py render \
  --workspace local-authoring-01-demo \
  --draft-id LOCAL-DRAFT-<16-hex> \
  --revision 1 \
  --output authoring-r1.html
python3 services/kdb/offline_protocol_authoring_cli.py show \
  --workspace local-authoring-01-demo \
  --draft-id LOCAL-DRAFT-<16-hex> \
  --revision 1
```

CLI exit codes match the other KDB offline CLIs: `0` success, `2` typed
authoring denial, `1` unexpected fail-closed. JSON stdout only.

## Flow

1. Capture UTF-8 source bytes from a declared synthetic root only:
   `tests/kdb/fixtures/` or the current workspace under
   `tests/kdb/demo-artifacts/<workspace>/`. Other repo paths are
   `UNDECLARED_SYNTHETIC_INPUT`. `source_id` is validated as `LOCAL_*` before
   any path join. Symlinks, including ancestor directories and workspace
   aliases, are `SYMLINK_DENIED`. SHA-256 is stored with the payload. Recapture
   of the same `source_id` with the same digest, attribution, and relative
   path returns the original persisted receipt as `EXACT_REPLAY`. A different
   digest is `SOURCE_CONFLICT`. Changed attribution or path is
   `PROVENANCE_CONFLICT`. Missing or altered payload is
   `SOURCE_HASH_MISMATCH` or `SOURCE_PAYLOAD_MISSING`. Foreign IDs (not
   `LOCAL_[A-Z0-9_]{3,48}`), including absolute or traversing strings, are
   `FOREIGN_SOURCE_IDENTITY`. Edit, load, and render re-check the captured
   source identity, local revision, digest, and stored content digest; a
   mismatch denies without advancing head or writing a report.
2. Create revision 1 (`parent_revision` is null). Draft IDs are
   `LOCAL-DRAFT-` plus 16 uppercase hex characters.
3. Record a local change request bound to an exact existing revision
   (`LOCAL-FB-…`). A missing or mismatched revision is
   `FEEDBACK_REVISION_MISMATCH`.
4. Edit only when `expected_parent` is an integer equal to the current head.
   Boolean or other types are `STALE_PARENT`. Head CAS is exclusive under a
   workspace lock. Prior revision files are immutable.
5. Render static HTML into `reports/` inside the workspace. Re-render to the
   same filename fails because writes are `O_EXCL`. Open the HTML as a local
   file. CSP forbids scripts, forms, images, and network. Banner:
   `Nicht autorisiert, nur synthetische lokale Vorschau.`

Claim locators are `bytes:first-last` inclusive, mapped to start /
end-exclusive. Overlap, duplicate, out-of-range, wrong `source_id`, and
malformed locators fail closed. Span hashes prove only the local slice, not
semantic correctness.

## Schema (revision record)

| Field | Meaning |
| --- | --- |
| `draft_id` | `LOCAL-DRAFT-[A-F0-9]{16}` |
| `revision` | Integer ≥ 1, local only |
| `parent_revision` | Null on v1, else previous head |
| `source_id` | Captured `LOCAL_*` identity |
| `source_sha256` | SHA-256 of captured payload |
| `content_digest` | SHA-256 of canonical content JSON |
| `validation_status` | Always `LOCAL_DRAFT_UNRESOLVED_REQUIRED` while module, taxonomy, or rights are unknown/unverified |
| `module_status` | `UNKNOWN_EXPLICIT` or `LOCAL_FIXTURE_REF_UNVERIFIED` |
| `taxonomy_status` | `UNKNOWN_EXPLICIT` or `LOCAL_FIXTURE_REF_UNVERIFIED` |
| `review_preview` | Always `BLOCKED_REVIEW_PREVIEW` |
| `promotion` | Always `NOT_ADMITTED` |
| `canonical_protocol_version` | Always `NOT_A_PROTOCOL_VERSION` |
| `canonical_source_version` | Always `NOT_A_SOURCE_VERSION` |
| `rights_verification` | Always `NOT_VERIFIED` |

## Resume and cleanup

The workspace is durable under `tests/kdb/demo-artifacts/` (gitignored).
`show` in a new process reopens the same draft and digest. Discard only the
exact workspace directory you created. Do not use a wildcard. Do not delete
other operator trees under `demo-artifacts`.

```sh
rm -rf tests/kdb/demo-artifacts/local-authoring-01-demo
```

## Tests

Seam: public Python API plus CLI `show` subprocess, static HTML, and the
Knowledge Studio HTTP adapter. No registry, Hosted, V1/R1/R2 replay, and no
re-run of A1–A4 for this increment.

```sh
python3 -m unittest tests.kdb.test_offline_protocol_authoring
python3 -m unittest tests.kdb.test_offline_authoring_workbench
```

A1–A4 and R1/R2 remain the closed authoring/path-boundary cases. Knowledge
Studio B1 is the HTTP journey empty → capture pinned fixture → draft →
feedback → edit v2 → compare/reopen in a new Studio. B2 is typed denials
(`STALE_PARENT`, `OUT_OF_RANGE_EVIDENCE_SPAN`, `HOST_DENIED`, GET mutation
`ROUTE_DENIED`, `INPUT_TOO_LARGE`, `NONCE_DENIED`, `DRAFT_NOT_FOUND`,
`DUPLICATE_FIELD`, `SOURCE_IDENTITY_MISMATCH`, foreign loopback Origin/port)
with head unchanged. R1 also checks PA05 option `selected` on reopen and
preservation of loaded claims. B3 is Chrome `--headless=new --dump-dom`
plus screenshots at 1280, 390, and 360 px, or `NOT_RUN` when no browser is
present, including wrap CSS (`min-width:0`, `overflow-wrap:anywhere`).

## Revision Evidence Explorer

GET `/evidenz` inspects one already stored revision. It does not capture,
edit, admit, or publish.

1. Open Review or Versions and follow `Evidenz` for an exact draft, revision,
   and claim ordinal or `bytes:first-last` locator.
2. The page reloads that revision through `load_revision`, re-runs
   `_span_records` on `_source_record` bytes, and matches the selected claim
   only when locator and `local_slice_proof_sha256` agree.
3. The excerpt is the actual bound byte slice. Valid UTF-8 round-trips as
   text. A non-UTF-8 slice is `BYTE_SLICE_NOT_UTF8` hex, never claimed as
   decoded text.
4. Feedback is the set bound to that revision. Historical revisions show
   `HISTORICAL_IMMUTABLE` and have no editor. Head links back to Review.
5. Missing, duplicate, unknown, or cross-revision selectors deny. Empty
   `/evidenz` stays empty. No other draft is substituted. GET does not
   mutate.
6. `/evidenz` keeps blank query values. A second `draft`, `rev`, or `claim`
   including an empty one is `DUPLICATE_FIELD`. An unknown key including a
   blank is `EVIDENCE_SELECTOR_DENIED`. Revision and claim ordinals must be
   ASCII canonical positive integers of bounded length before conversion.
   Unicode digits, oversize locators, and oversize queries deny without
   disconnect. Payload or stored-proof mismatch is `SOURCE_HASH_MISMATCH`
   from a static denial shell that does not reread source or draft and does
   not fall back to another route. Rights stay `NOT_VERIFIED`; review stays
   `BLOCKED_REVIEW_PREVIEW`. Claim links are block-level hit targets.

Desktop uses the existing Paper/Ink/Mint tokens in a three-pane split
(claims, excerpt, feedback). Below 720 px the panes stack. Browser evidence
is dump-dom plus viewport overflow at 1280, 390, and 360 px.

Explorer tests seed two drafts with distinct revisions and locators. They
check exact slice/hash/feedback binding, GET immutability, and typed denials
(`DRAFT_NOT_FOUND`, `REVISION_DENIED`, `CLAIM_NOT_FOUND`,
`CLAIM_SELECTOR_DENIED`, `DUPLICATE_FIELD`, `EVIDENCE_SELECTOR_DENIED`). Do
not replay B1 as a new purpose.

## Shared local Search & Triage

GET `/suche` is the Knowledge Studio Search & Triage surface over already
validated local workspace projections. It reuses lazy bounded `os.scandir`
enumeration plus `_source_record` / `load_revision` /
`revision_bound_evidence` after search-only payload and history guards. It
does **not** call unbounded `list_sources` / `list_drafts` on the search
path (those helpers remain for unrelated Studio pages). It does not
capture, edit, admit, publish, rank semantically, or open a second store.

1. Enter a bounded `q` and optional `art` filter
   (`alle` / `quelle` / `entwurf` / `claim`). Empty `q` is `Leere Suche`.
   A completed scan with zero hits is `NO_MATCH`. A scan stopped by budget
   before all directory entries are seen is `INCOMPLETE` (never an
   unqualified complete no-match). Neither substitutes another object.
2. Matching is deterministic casefold token containment (DE/EN letters and
   digits). Fields are title, goal, steps, intended use, attribution, IDs,
   hashes, and claim label/locator only. Raw source payload bytes are not
   searched.
3. Scope is current sources and current draft heads, labelled
   `CURRENT_SOURCE` / `CURRENT_HEAD`. Historical revisions stay reachable
   only through exact Versionen/Evidenz pins; search does not silently
   resolve to latest.
4. Directory id enumeration is genuinely lazy: at most `budget+1` scandir
   entries (every name counts, including ineligible files/symlinks); eligible
   ids are sorted only after the bound. Zero budget inspects at most one
   sentinel entry. Draft search also bounded-enumerates `revisions/` and
   `feedback/` (cap+sentinel), rejects nonnumeric revision `*.json`, and
   preflights JSON size/containment before `load_revision`. For every draft
   (including `art=entwurf`), search reads bounded `meta.json` plus the head
   revision JSON for the actual `source_id`, then guards source payload and
   source meta size/containment before calling `load_revision` /
   `revision_bound_evidence`. Claim hits still require the real proof helper
   afterward. Corrupt, oversized, or history-budget objects yield no
   successful hit and may appear only as typed skipped/partial/incomplete
   notices.
5. Results show source id/hash, exact revision, rights `NOT_VERIFIED`, and
   review `BLOCKED_REVIEW_PREVIEW` separately. Source hits keep the source
   visible and label draft association as `Entwurfszuordnung nicht geprüft`
   (`draft_association=NOT_CHECKED`). Search never asserts bound, unbound,
   or complete absence from unchecked meta, meta-only drafts, or partial /
   corrupt draft scans. There is no cheap draft-association index on the
   source search path.
6. Claim and draft links open exact `/evidenz` pins and may carry typed
   `from=suche` plus `q`/`art` for a backlink. Free return URLs are denied.
   Source result cards keep exact source id / hash / local revision /
   attribution inline and do **not** offer a fuzzy `/quellen?q=...`
   navigation link (no first/latest substitution). GET `/suche` does not
   write workspace manifests. Unknown filters and oversize selectors are
   `SEARCH_FILTER_DENIED` / `SEARCH_SELECTOR_DENIED`. POST `/suche` is
   `ROUTE_DENIED`.
7. HTTP always reports a consistent `gescannt` / `scanned` count. Result
   truncation (`limited` / `suche-result-truncated`) is distinct from scan
   exhaustion (`scan_exhausted` / `suche-scan-exhausted`). `/suche` uses a
   search-only status aside (no eager source/draft counts).
8. Desktop and mobile share the native Paper/Ink/Teal/Mint shell. Compact
   result cards keep keyboard/focus targets. Browser evidence is CDP
   overflow at 1280/390/360 when Chrome answers; otherwise `NOT_RUN`.

Limitations: scan and history bounds are finite local guards only; they are
not a search index, ranking, or admission. Exhausted enumeration stays
truthful (`INCOMPLETE` / skipped) and never invents a complete `NO_MATCH`
or a substitute row. Source↔draft association is not proven on `/suche`
source cards in this increment.

Search tests seed two drafts with distinct titles and claim labels, plus
source-only visibility, type filters, casefold, empty/no-match, stable
limit/sort, pinned historical evidenz after a new head, GET immutability,
corrective regressions for lazy scandir consumption (cap+one, zero budget,
ineligible names), oversized source payload rejection before draft
`load_revision`, junk/nonnumeric revision or excessive feedback dirs under
the history cap, and source-binding correction cases (standalone source,
meta-only/corrupt draft, partial association, overlapping source ids with
exact inline details and no fuzzy source link, plus `art=alle` /
`art=entwurf` skip of unvalidated drafts). Source-result UI is captured at
1280/390 with `draft_association=NOT_CHECKED`; overflow is recorded when
Chrome answers, otherwise `NOT_RUN`. Do not replay Explorer F1–F3, Studio
R1, or R2 for this purpose.

## Revision-bound variant preview (Rückbauvorschau)

GET-only on existing `/review`. `/review` is head-only: omitted `rev` or
`rev` equal to the current head previews that head. A non-head or malformed
`rev` is typed `REVISION_DENIED` with no fallback and no mixed historical
preview on the head form page. Historical reads stay on `/evidenz`. No
`/varianten` route. No workspace write on GET. Search source-binding stays
`draft_association=NOT_CHECKED` and is not replayed.

Three labelled slots:

| Slot | Meaning |
| --- | --- |
| IDEAL | Exact steps of the head revision. |
| STANDARD / MINIMAL | `PROTOCOL_OPEN`; a neutral mapping does not establish a distinct source-backed reduction. |

Default without that pin is `PROTOCOL_OPEN` (plan time only; protocol
unchanged). Duration is `UNKNOWN`. Personal load values are absent. A
workspace sidecar cannot reseal itself: `definition_digest` is required and
must equal the independently pinned mapping digest. Missing digest,
reclassified Pflichtschritte, reordered or duplicated steps, or non-integer
revision fields are typed `DENIED`. The neutral synthetic mapping keeps all three steps and yields `PROTOCOL_OPEN`
with `NO_DISTINCT_SOURCE_BACKED_VARIANT`. Its mutable definition revision and
digest are not displayed as verified.

Sidecar (demo workspace only, written by tests, never by GET):
`variant-definitions/{draft_id}-r{rev}.json`. Identity pins must match the
loaded head. Immutable protocol pins PD01 and PA05 still expose
STANDARD/MINIMAL as `PROTOCOL_OPEN`.

Visual QS: actual `/review` variant preview at 1280, 390, and 360, open and
neutral-OPEN states. Overflow recorded when Chrome answers, otherwise `NOT_RUN`.
Matrix FINAL-DELTA `R02-FR-KDB-002` / `KDB-LOCAL-STUDIO-VARIANT-PREVIEW-01-REPAIR-FINAL-DELTA`
keeps exact IDEAL, unbelegte lower `PROTOCOL_OPEN`, invalid pins `DENIED`,
head-only `/review` without POST on historical or malformed `rev`, GET
immutability, and the canonical lifecycle OPEN. No F1/F2 or PIN-Repair replay.

## Reuse decisions

| Decision | Source | Reason |
| --- | --- | --- |
| ADAPT | `services/kdb/offline_review_workbench.py` (P16 HTML/CSP/banner, no script/form) | Same static preview contract; do not import P16 (P14 coupling). |
| ADAPT | `services/kdb/offline_evidence_bound_review.py` (P21 `bytes:first-last` math) | Same inclusive locator; local slice proof only. |
| ADAPT | `services/kdb/offline_demo_acceptance_kit.py` (P23 Chrome dump-dom) | Browser smoke, `NOT_RUN` if Chrome missing. |
| ADAPT | exclusive `O_EXCL` write + `fcntl` lock from local lifecycle helpers | Single-writer workspace. |
| REFERENCE_ONLY | PA05 module/taxonomy UUIDs | `LOCAL_FIXTURE_REF_UNVERIFIED`; not catalog admission. |
| REJECT | Import of P16/P21 modules | Would pull P14 and mix review admission with authoring. |
| ADAPT | `services/kdb/offline_protocol_authoring.py` capture/create/edit/feedback/load/write_report | Knowledge Studio is a loopback adapter; R2 path guards stay in the core. |
| ADAPT | `load_revision` + `_span_records` + `_source_record` | Revision Evidence Explorer is a GET projection; proofs stay in the core. |
| ADAPT | lazy `os.scandir` enumerate + search-only history/source guards + `_source_record` / `load_revision` / `revision_bound_evidence` | Shared `/suche` Search & Triage; cap+sentinel before load; head `source_id` preflight; no unbounded list_* on search path. |
| ADAPT | `load_revision` + `_source_record` + `_suche_read_bounded_json` | Revision-bound Rückbauvorschau on `/review`; sidecar read-only; fail-closed OPEN/DENY. |
| REJECT | Self-computed sidecar digest / reduced breathing steps as source authority | PV1: independent mapping digest only; no invented real reduction. |
| ADAPT | Head-only `/review` + existing `/evidenz` for history | PV2: typed REVISION_DENIED for non-head/malformed rev; no mixed head forms. |
| ADAPT | stdlib `ThreadingHTTPServer` + native HTML forms | B12 typed local adapter; loopback 127.0.0.1; POST + nonce; no new dependency. |
| ADAPT | Python `difflib.SequenceMatcher` | B08 exact immutable revision compare. |
| REFERENCE_ONLY | W3C PROV / slide `csbp02_kdb_web` `csbp02_kdb_mobile` | Visual provenance SVG from actual capture/load_revision; slides are traces, not data. |
| REJECT | Distinctive visual redesign (`frontend-design`) | Packet reuses specified tokens and P16-like native forms. |
| REJECT | Registry/lifecycle/SQL/authority adapters, live PIAC, O1, publication | Out of increment; E08 HOLD unchanged. |
| REJECT | Implement-skill commit | Packet forbids commit/push/merge. |

## Skill pins (inspected, not reinstalled)

| Skill | Path | Use |
| --- | --- | --- |
| coaching-studios-engineering | `~/.agents/skills/coaching-studios-engineering/SKILL.md` | Router: reuse workbench, one increment, no extra gates. |
| implement | `~/.agents/skills/implement/SKILL.md` | Implementation; commit step overridden by packet. |
| tdd | `~/.claude/skills/tdd/SKILL.md` | Public CLI/API seam named by the packet. |
| frontend-design | `~/.claude/skills/frontend-design/SKILL.md` | REJECT distinctive redesign; ADAPT P16. |
| writing-for-agents | `~/.claude/skills/writing-for-agents/SKILL.md` | This product document. |

## Limitations

- File-backed workspace only. No database and no non-loopback network. The
  Knowledge Studio binds `127.0.0.1` and the chosen port only. Host and
  Origin must match that endpoint. Native forms, no scripts. Mutations are
  POST with an ephemeral nonce. Unknown form fields, duplicate keys, and
  unknown draft IDs are typed denials.
- Capture accepts only UTF-8 files in `tests/kdb/fixtures/` or the current
  workspace, ≤ 65536 bytes, not a symlink, not a URL, not an undeclared
  repo path. Studio capture is pinned to
  `tests/kdb/fixtures/local_authoring_01_source.txt`. Rights remain
  `NOT_VERIFIED`. Unknown taxonomy is explicit and never treated as
  structural completion.
- Workspace init never creates a directory outside `tests/kdb/demo-artifacts`.
  Nested draft path aliases are denied before mutation. This is local
  containment only, not a hostile-admin sandbox.
- HTML is a local preview. It does not authorize review, promotion, or
  runtime use.
- Browser smoke is evidence of dump-dom text when Chrome is present. It is
  not a security pass. Explorer visual checks add CDP viewport overflow
  (`innerWidth` vs `scrollWidth`) at 1280/390/360 when Chrome answers;
  otherwise `NOT_RUN`.
- `/evidenz` is GET-only. It does not infer review state, apply feedback, or
  treat a local slice proof as semantic evidence.
- `/suche` is GET-only Search & Triage over current heads. It is not a
  canonical capability acceptance, not semantic search, and not a new
  authority path.
- `/review` Rückbauvorschau is GET-only. It does not mutate immutable
  protocol versions, invent duration, infer optional vs mandatory from load
  or percentage, or write sidecar files. Positive lower-tier fixtures live
  only in gitignored demo workspaces or test code.
- Existing dirty Registry / Lifecycle / SQL / evidence paths are untouched.
