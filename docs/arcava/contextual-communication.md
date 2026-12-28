# Contextual member–coach communication (local P25)

Packet: `ARCAVA-P25-CONTEXTUAL-MEMBER-COACH-COMMUNICATION-LOCAL-20261210-01`  
Owner-QS predecessor: Versioned Delivery `OWNER_QS_PASS_SCOPED_LOCAL` / `PRODUCT_SUCCESSOR_READY`.  
Trace: CAP-ARC-CHAT / CAP-ARC-ACT / CAP-ARC-PROGRESS; spec A4 booking unavailable; R10/R12 B02/B03/B05/B12; Engineering Reference v1.0 ch. 2–4.  
Status: **IMPLEMENTED_LOCAL**. Successor: `ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-R1-20261211-01`. Prior increments remain ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL. E08 HOLD.

## Actor and outcome

A member starts on Plan. A sessionStorage title is a local hint only. Activity becomes current only after a validated open of the exact PA-05 step. Member and coach share the existing assigned-step conversation and permitted media through the guarded UI01 bridge. Complete/share/withdraw stay explicit. Calendar and booking stay unavailable. No new messaging, assignment, or appointment authority.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Plan first | Land on Plan; hint never ready | `data-member-active=plan`; `data-step-hint`; `data-activity-status` idle/empty until validated open |
| Validated open | Exact version/step/source | Bound only after `sameSource` + PA-05 step; failed/denied/timeout distinct |
| Conversation | Ordered send/reply/read | Existing `/api/arcava-ui01` coach/client messages; `data-conversation` |
| Material | Attach/open/withdraw, no external fetch | Allowlisted href only; withdraw clears clickable link |
| Progress | Private complete, share, withdraw; CAP-BL-013 currentness | Withdraw remains available during in-flight own/released reads; epoch ignores stale RELEASED after withdraw/reopen; coach late 200 cannot restore shared copy |
| Receipt vs binding | Historical receipt ≠ current | `data-assignment-receipt` vs `data-assignment-status`; 404 progress does not clear receipt as absence proof |
| Booking/calendar | Unavailable | `data-client360-calendar` / `data-client360-booking` |
| http_new | NONE | Existing UI01/C19 only |

## Reuse

- ADOPT: `Ui01Fixture`, bridge blob `2165b93f`, JourneyKernel, JourneyJournal
- ADAPT: Plan-first parent, hint vs validated open, assignment receipt/binding, independent stale flags, one TEST_ONLY banner
- REJECT: unread counts, roster, calendar, new store/API/auth/dependency

## Limits

Synthetic/local only. No live identity. E08 HOLD. Q1–Q4 OPEN. Visual not a final design approval.

## Local entry

`node apps/web/scripts/arcava-contextual-communication.mjs`
