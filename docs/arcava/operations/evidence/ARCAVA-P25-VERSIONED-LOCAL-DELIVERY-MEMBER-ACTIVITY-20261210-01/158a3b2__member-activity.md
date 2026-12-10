# Versioned local delivery / Member Activity (local P25)

Packet: `ARCAVA-P25-VERSIONED-LOCAL-DELIVERY-MEMBER-ACTIVITY-20261210-01`  
Owner-QS predecessor: Journey Studio `OWNER_QS_PASS_SCOPED_LOCAL` / `PRODUCT_SUCCESSOR_READY`.  
Trace: spec A4; CL-FULLSTACK-PRODUCT-REUSE R10/R12 B02/B03/B05/B12; Engineering Reference v1.0 ch. 2–4.  
Status: **IMPLEMENTED_LOCAL**. Journey Studio, Client360, Feedback, Member Home, and Coach workspace remain ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL, not reopened. E08 HOLD.

## Actor and outcome

A coach on `/coach/journeys` can see a reviewed C19 draft revision that is not eligible for assignment, a separate prepublished PA-05 test version from fixture GET (version/client, not assignment status), and an assignment receipt only after the existing assign command. After reload, assignment status is unknown until a current guarded read. A member opens the assigned step from Member Home, works a dedicated Activity pane with reusable ActivityCards, completes privately, shares or withdraws, and returns to Plan. JourneyKernel and JourneyJournal remain the only domain authority.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Reviewed draft ≠ assignment | Exact revision, not assignable | `[data-delivery="reviewed-draft"]` + `[data-c19-assignable=false]`; frozen C19 review copy unchanged |
| Prepublished test version | GET config version/client | `[data-delivery-config-version]`; GET `/api/arcava-ui01` still `{ journey_version_id, client_id }` |
| Assignment receipt | After existing POST assign | `[data-assignment-status=assigned]` + id in details; duplicate assign same receipt |
| Reload | No invented status | Status `unknown` until assign or guarded `released`/`open`/`own`; never taken from GET |
| Member navigation | Parent-held Plan / Activity | `[data-member-nav]`, idle pane `display:none`, Return to plan, Continue to activity |
| Activity cards | Reusable composition | `ActivityCard` kinds context/messages/material/progress/delivery on existing UI01 |
| Typed fetch | idle/loading/ready/empty/error | `[data-activity-status]`; error copy is not a completed activity |
| Frozen UI01 labels | Unchanged | Assign published test Journey / Open assigned step / Complete / Share / Withdraw |
| http_new | NONE | Existing `/api/arcava-ui01` + `/api/arcava-c19` only |

## Flow (observed in the browser harness)

1. `/coach/journeys` — review a C19 draft; copy stays `LOCAL TEST REVIEW, NOT PUBLISHING`; not eligible for assignment.
2. Assigned step — GET config version shown separately from assignment status `unknown`.
3. Assign published test Journey — 201 receipt; duplicate assign returns the same assignment id.
4. Reload workspace — assignment `unknown`, config version unchanged, assignment id empty.
5. `/client/member-home` — Activity is the one active task; Plan is return-to-home.
6. Open assigned step — title/source from PA-05; complete private; share; coach released read; withdraw; coach 404.
7. Different listed draft — dirty editor, Discard and switch, then actual goal/time/step edit and save.
8. Origin-denied assign 403; reviewed draft is not a publishable assignment.
9. Desktop / 390 / 360 shots of the member Activity pane; idle Plan pane stays hidden.

## Reuse

- ADOPT: `Ui01Fixture`, `/api/arcava-ui01` bridge blob `2165b93fbc1c44312f392cbe7d2534c7cdf17503`, C19 list/review, JourneyKernel, JourneyJournal
- ADAPT: Member Home parent navigation; ActivityCard composition; coach delivery facts; typed fetch copy
- REJECT: new assignment/publication/booking authority, new store, new API, live KDB/PIAC
- REFERENCE_ONLY: Engineering Reference v1.0 ch. 2–4 (controlled nav, typed states, no second progress truth)

## Limits

Synthetic/local only. Reviewed C19 is never published or assignable. GET fixture config is not assignment status. Cookie is binding, not a progress cache. E08 HOLD. Q1–Q4 OPEN. No T020 / Journey Studio full re-QS.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Member activity: `node apps/web/scripts/arcava-member-activity.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs`
- Existing C19 smoke: `node apps/web/scripts/arcava-c19-smoke.mjs`
- Renderer: `apps/web/scripts/renderer-smoke.sh` (heading `Member Home`)
