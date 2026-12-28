# Local product experience finish (P25)

Packet: `ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-R1-20261211-01`  
Predecessor: `ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-20261210-01` Owner-QS `OWNER_QS_PASS_SCOPED_LOCAL` / `FINAL_DELTA_REQUIRED`.  
Trace: CAP-ARC-CHAT / CAP-ARC-ACT / CAP-ARC-PROGRESS; E08 HOLD.  
Status: **IMPLEMENTED_LOCAL**. Prior increments remain ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL.

## Actor and outcome

A member starts on Plan, opens the exact assigned step, then a focused conversation pane. Coach workspace keeps the existing assign command and reads the same assigned thread and shared completion. One primary action is visible per state. Messaging, media, and progress stay fail-closed until a validated open. Denied or mismatched open purges the session cache. Late held responses cannot restore a protected payload.

## Local slice A1–A4 CLOSED_SCOPED_LOCAL

| Slice | Soll | Ist |
| --- | --- | --- |
| A1 focused conversation | Own pane; send/list only when that pane is visible | `data-member-nav=conversation`; fixture host `data-member-fixture`; unrelated cards hidden |
| A2 one primary / eligibility | Complete unless released; share only when private; withdraw only when released | Action-level buttons; released Withdraw is primary |
| A3 fail-closed currentness | Pending re-open hides protected state; deny purges; timeout ≠ network; withdraw survives reopen and late bodies | `data-pending-open`; `data-open-outcome`; context 401/403 purge; 404 progress does not; withdraw stays available during in-flight own/released reads; progress epoch ignores stale RELEASED |
| A4 held invalidation | Newer command wins without aborting the prior body | Generation seq ignore; late list fulfill cannot paint `POISON_STALE_LIST` |

Remaining nonlocal: E08 HOLD, Q1–Q4 OPEN, T110/A09 not admitted, Hosted/SQL/PIAC none, visual owner approval of this R1.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Focused conversation | Own pane, not a card dump | Conversation pane; send/list on visible conversation controls |
| One primary | One visible primary per state | Plan Continue; Activity Open step or Open conversation; Conversation View messages; Coach Assign then thread |
| Fail-closed | No messaging/media/progress until validated | `data-controls-locked`; ineligible progress actions omitted |
| Cache purge | Denied/mismatch clears step + hint | `storeStep(null)`; `data-step-hint=""`; sessionStorage removed |
| Timeout vs network | Distinct open outcomes | `AbortSignal.timeout` + `OpenOutcome` timeout vs unavailable; aborted reads ignored |
| Held invalidation | Newer command wins | Seq ignore; late list fulfill cannot paint `POISON_STALE_LIST` |
| Malformed open | 200 mismatch exposes no payload | `exposeDiagnostic(..., false)` then purge |
| Ready visuals | Plan/activity/chat desktop and 360/390 | Contextual CDP full-top shots before deny; coach desktop after assign |
| Booking/calendar | Unavailable | Unchanged `data-client360-booking` / `data-client360-calendar` |
| http_new | NONE | Existing UI01/C19 only |

## Reuse

- ADOPT: `Ui01Fixture`, bridge blob `2165b93f`, JourneyKernel, JourneyJournal, CoachWorkspace, ClientMemberHome, ActivityCard
- ADAPT: conversation pane, fail-closed controls, cache purge, timeout class, product chrome, action-level eligibility
- REJECT: unread counts, roster, calendar, timer, new store/API/auth/dependency

## Limits

Synthetic/local only. No live identity. E08 HOLD. Q1–Q4 OPEN. C19 stays unpublished. PA-05 assignment command unchanged. No further general design loop.

## Local entry

`node apps/web/scripts/arcava-contextual-communication.mjs`
