# Local product experience finish (P25)

Packet: `ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-20261210-01`  
Owner-QS predecessor: Contextual Communication `OWNER_QS_PASS_SCOPED_LOCAL` / `PRODUCT_FINISH_READY`.  
Trace: CAP-ARC-CHAT / CAP-ARC-ACT / CAP-ARC-PROGRESS; E08 HOLD.  
Status: **IMPLEMENTED_LOCAL**. Prior increments remain ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL.

## Actor and outcome

A member starts on Plan, opens the exact assigned step, then a focused conversation pane. Coach workspace keeps the existing assign command and reads the same assigned thread and shared completion. One primary action is visible per state. Messaging, media, and progress stay fail-closed until a validated open. Denied or mismatched open purges the session cache. Late held responses cannot restore a protected payload.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Focused conversation | Own pane, not a card dump | `data-member-nav=conversation`; fixture host `data-member-fixture`; unrelated cards hidden |
| One primary | One visible primary per state | Plan Continue; Activity Open step or Open conversation; Conversation View messages; Coach Assign then thread |
| Fail-closed | No messaging/media/progress until validated | `data-controls-locked`; buttons disabled; no clickable media |
| Cache purge | Denied/mismatch clears step + hint | `storeStep(null)`; `data-step-hint=""`; sessionStorage removed |
| Timeout vs network | Distinct open outcomes | `AbortSignal.timeout` + `OpenOutcome` timeout vs unavailable; aborted reads ignored |
| Held invalidation | Newer command wins | Generation abort; late list fulfill cannot paint `POISON_STALE_LIST` |
| Ready visuals | Plan/activity/chat desktop and 360/390 | Contextual CDP shots before deny; coach desktop after assign |
| Booking/calendar | Unavailable | Unchanged `data-client360-booking` / `data-client360-calendar` |
| http_new | NONE | Existing UI01/C19 only |

## Reuse

- ADOPT: `Ui01Fixture`, bridge blob `2165b93f`, JourneyKernel, JourneyJournal, CoachWorkspace, ClientMemberHome, ActivityCard
- ADAPT: conversation pane, fail-closed controls, cache purge, timeout class, product chrome
- REJECT: unread counts, roster, calendar, timer, new store/API/auth/dependency

## Limits

Synthetic/local only. No live identity. E08 HOLD. Q1–Q4 OPEN. Visual end-approval remains owner-side. C19 stays unpublished. PA-05 assignment command unchanged.

## Local entry

`node apps/web/scripts/arcava-contextual-communication.mjs`
