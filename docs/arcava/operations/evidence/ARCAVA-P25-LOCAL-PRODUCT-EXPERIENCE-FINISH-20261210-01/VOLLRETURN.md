# ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-20261210-01

STATUS: DELIVERY_PASS / OWNER_QS_PENDING  
PLAN_POSITION: ARC-36/P25 · 8/10  
SOURCE: `d19fa8581b6577ff9973c6b07ef23907af7bf524` parent `713d3900bc4af667ed27ed3c7e4bba826664b683` MATCH  
DRIVE: https://drive.google.com/drive/folders/17Ldyr3QUFdLxVFgRrV9cgFaDGxMoxmXt

## Outcome

Member Home lands on Plan, opens the exact assigned step, then a focused conversation pane. One primary action is visible per state. Messaging, media, and progress stay fail-closed until a validated open. Denied or mismatched open purges the session cache and hint. Timeout, abort, and network failures stay distinct. A held list RESPONSE cannot restore a protected payload after a newer open. Coach keeps the existing assign command. Calendar and booking stay unavailable. No new API, assignment, or appointment authority.

## Proof

| ID | Result |
| --- | --- |
| PX-D1 | Plan first; Conversation tab disabled until validated; one `TEST_ONLY` banner |
| PX-D2 | Focused conversation pane; unrelated cards hidden; return to activity and Plan |
| PX-D3 | Fail-closed controls until validated; denied open locks View step messages |
| PX-D4 | Denied open purges sessionStorage and `data-step-hint`; no stale-as-current |
| PX-D5 | Held list poison fulfill after newer open does not paint `POISON_STALE_LIST` |
| PX-D6 | Ready Plan/activity/conversation/coach desktop; ready 360/390 activity and conversation; dirty Escape; keyboard pane move; contrast 13.23 |

Tests: contextual CDP PASS, member-activity CDP PASS, C19 smoke PASS, UI01 smoke PASS, renderer 4× HTTP 200 size 1342 MATCH Drive. T020 not rerun. Prior slices not re-QS. E08 HOLD. Q1–Q4 OPEN. No push.

Bridge blob `2165b93fbc1c44312f392cbe7d2534c7cdf17503` MATCH local HEAD:apps/web/app/api/arcava-ui01/bridge.ts (unchanged).

Git blobs 11/11 MATCH source tree `4cde72e9acf62096828982ab00f4c9f9b9d5154b`. Independent `git hash-object -t commit` MATCH SOURCE.

## SKILLS_USED

- implement `/Users/aydin/.agents/skills/implement/SKILL.md` sha256 `483bdc4ccf4ac31d86ac7beeaa0d0db80313e71e120bb8c59b3196ae5decd53d`
- tdd `/Users/aydin/.claude/skills/tdd/SKILL.md` sha256 `5505d25bbaa8fc14a79e4d20163936958992a2995b7f1dd1d6197edc9ed722e0`
- coaching-studios-engineering `/Users/aydin/.agents/skills/coaching-studios-engineering/SKILL.md` sha256 `744656bfbf7ad218a3e021c2a33573d7d5dd710ef06bb9e56e5dd7f8a3135156`
- frontend-design `/Users/aydin/.agents/skills/frontend-design/SKILL.md` sha256 `d91970639e9f5c37682ac7ab60094d35f1c7c1f38d731bd56396563aee10c1d3`
- vercel-composition-patterns `/Users/aydin/.agents/skills/vercel-composition-patterns/SKILL.md` sha256 `e38e0eaa609316b10423a9a138ed95e35099accd3f735585295c8a8f165c28a3`
- loading-states `/Users/aydin/.claude/skills/loading-states/SKILL.md` sha256 `96d49bdb804a010f27390699fe16a5f3546fbc7103219fca068425500581b09d`

## Recursive NEXT_PROMPT

Setze den aktuellen Arcava-Auftrag gemäß Drive10 einschließlich der rekursiven Kurzreturn-Regel fort:

https://docs.google.com/document/d/1LurEipJtRk8gYZGUAYAbYScZRNLreG-d9iGxFDmzeL0/edit

Owner-QS von ARCAVA-P25-LOCAL-PRODUCT-EXPERIENCE-FINISH-20261210-01. Build First. Reuse First. Eigene zulässige Nachfolger direkt ausführen.
