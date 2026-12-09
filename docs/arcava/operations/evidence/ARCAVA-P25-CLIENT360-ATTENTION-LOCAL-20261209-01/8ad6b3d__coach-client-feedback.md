# Coach-client feedback continuity (local P25)

Packet: `ARCAVA-P25-COACH-CLIENT-FEEDBACK-CONTINUITY-LOCAL-20261209-01`  
Trace: ARC-C08 / ARC-C10 / ARC-C11; capabilities C8/C11/K2/K7.  
Status: **IMPLEMENTED_LOCAL**. Client Member Home remains ACCEPTED_LOCAL. Coach workspace remains ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL, not reopened. E08 HOLD.

## Affected product surfaces

| Surface | Route | What this increment changes |
| --- | --- | --- |
| Client Member Home | `/client/member-home` | Assigned-step thread, current own progress after open/reload, denied/unavailable copy |
| Coach workspace · Assigned step | `/coach/journeys` | Readable shared-completion copy; thread list; denied/revoked requery clears payload |
| Shared fixture | `Ui01Fixture` | Progress and messages still use existing `/api/arcava-ui01` client/coach routes |

No new route, API, store, or auth. Media remain the existing allowlisted link.

## Persistence bound (concrete)

| Stored | Authority for progress/messages? |
| --- | --- |
| Java `JourneyJournal` via existing UI01 loopback | Yes. Complete/share/revoke/list/own/released are current guarded reads/writes |
| Assignment cookie `arcava_ui01_assignment` (httpOnly, already present) | Session binding only, not a progress cache |
| In-memory idempotency keys in the fixture | Retry of the same send/complete/share/revoke only |
| `sessionStorage` step title pin | Title hint only after a prior successful `open`. **Never** used to infer completion or share. Current `open`/`own` remain authoritative |
| Browser `lastProgress` / thread React state | Session display only. Reload must open/list/own again |
| localStorage, new IndexedDB, new API | **None** |

Unknown is distinct from incomplete: until the current `own` read returns, the client does not say “Not completed yet.” After revoke in this page, copy is withdrawn; after reload, current `own` is private completion, not a fabricated history. Coach copy never includes tenant, client, completion, or release identifiers.

## Expected work scope

| In | Out |
| --- | --- |
| Readable step thread for coach and client, existing order and sender roles | New message store, timestamps, consent UI, live identity |
| Restore own progress from current `own` after open/reload | Infer share/complete from cached step or old receipt |
| Coach readable released completion; 404/403 clears copy and diagnostic payload | Private reflection fields on the coach surface |
| Denied/failed refresh after a prior success | T020 or workspace ground QS |

## Result format

One source commit plus one evidence commit. Immutable `EXECUTOR_RETURN.json` in the packet evidence folder and Drive child. Terminal Kurzreturn ≤6 lines to GPT_BUILDER_ARCAVA. Acceptance F-D1–F-D5. Original stdout, exits, DOM screenshots, SHA256 of uploaded bytes.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Thread | Readable bodies and roles | `data-step-thread` list from current list/send; JSON remains diagnostics |
| Resume | Current own after open | Silent `own`+`list` after successful open; unknown until that read |
| Coach release | Shared completion only | `data-coach-progress=released` copy; 404/403 → unavailable/denied, no `pre` |
| Withdraw | Coach cannot reread payload | Same-page 404 twice; client reload then private, not unset |

## Reuse

- ADOPT: `Ui01Fixture`, `/api/arcava-ui01` messages and progress, PA05 binding, existing retry keys
- ADAPT: progress kinds (`unknown`/`unavailable`), thread rendering, silent current reads after open, coach copy
- ADOPT skill: `implement`
- ADAPT skill: Vercel react-best-practices / composition-patterns; `frontend-design` (existing tokens); `loading-states` (unknown vs incomplete)
- REJECT: new API, demo store, live KDB/PIAC
- NOT_PRESENT: `web-design-guidelines` (does not block)

## Limits

Synthetic/local only. Withdrawn vs private is distinguishable only for the current page session; reload uses the journal’s PRIVATE completed state. E08 HOLD. Q1–Q4 OPEN.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Feedback loop: `node apps/web/scripts/arcava-coach-client-feedback.mjs`
- Member flow: `node apps/web/scripts/arcava-client-member.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs`
- Existing C19 smoke: `node apps/web/scripts/arcava-c19-smoke.mjs`
- Renderer: `apps/web/scripts/renderer-smoke.sh`

Follow-on residual closed in `ARCAVA-P25-CLIENT360-ATTENTION-LOCAL-20261209-01`: generation/abort across silent resume and manual reads; failed/denied open clears progress and thread; a held previous `own` cannot restore released copy after withdraw.
