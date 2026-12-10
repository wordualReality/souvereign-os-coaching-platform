# ARCAVA-P25-CONTEXTUAL-MEMBER-COACH-COMMUNICATION-LOCAL-20261210-01

STATUS: DELIVERY_PASS / OWNER_QS_PENDING  
PLAN_POSITION: ARC-36/P25 · 8/10  
SOURCE: `56e51daa5a4277a53986e5a90ad725d5fd47e0b8` parent `e5a772d96b347a0fad1eb14a0755aacd8fe1eadf` MATCH  
DRIVE: https://drive.google.com/drive/folders/1Toi2pXj90Zi9JOEpQAzN8XCIVWXRHazG

## Outcome

Member Home lands on Plan. A sessionStorage title is a local hint only and is never treated as ready. Activity becomes current only after a validated open of the exact PA-05 step. Member and coach share the existing assigned-step conversation and permitted media. Complete/share/withdraw stay explicit. Historical assignment receipts stay distinct from current binding. Calendar and booking stay unavailable. No new API, messaging authority, or appointment authority. JourneyKernel/JourneyJournal remain the domain authority.

## Proof

| ID | Result |
| --- | --- |
| CC-D1 | Plan first; `data-activity-status` not ready on hint; one `TEST_ONLY` banner |
| CC-D2 | Validated open then ordered send/reply/read on two CDP pages; delayed list kept messages |
| CC-D3 | Coach attach/open/withdraw; member clickable allowlisted href; withdrawn hidden; denied reread no payload |
| CC-D4 | Complete/share/withdraw; coach progress 404 does not clear current binding |
| CC-D5 | Reload hint not ready; denied open stays denied; booking/calendar unavailable |
| CC-D6 | v0.2 cards; 360/390/desktop shots; contrast 13.23; IDs in details; `docs/arcava/contextual-communication.md`; control-manifest 1.16 |

Tests: contextual CDP PASS, member-activity CDP PASS, C19 smoke PASS, UI01 smoke PASS, renderer 4× HTTP 200 size 1342 MATCH Drive. T020 not rerun. Prior slices not re-QS. E08 HOLD. Q1–Q4 OPEN. No push.

Bridge blob `2165b93fbc1c44312f392cbe7d2534c7cdf17503` MATCH local HEAD:apps/web/app/api/arcava-ui01/bridge.ts (unchanged).

Prior missing add-only: `158a3b2__workspace.css` (8267 B), `e5a772d__evidence-commit-raw.txt` (483 B).

## Recursive NEXT_PROMPT

Setze den aktuellen Arcava-Auftrag gemäß Drive10 einschließlich der rekursiven Kurzreturn-Regel fort:

https://docs.google.com/document/d/1LurEipJtRk8gYZGUAYAbYScZRNLreG-d9iGxFDmzeL0/edit

Owner-QS von ARCAVA-P25-CONTEXTUAL-MEMBER-COACH-COMMUNICATION-LOCAL-20261210-01. Build First. Reuse First. Eigene zulässige Nachfolger direkt ausführen.
