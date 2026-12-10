# ARCAVA-P25-VERSIONED-LOCAL-DELIVERY-MEMBER-ACTIVITY-20261210-01

STATUS: DELIVERY_PASS / OWNER_QS_PENDING  
PLAN_POSITION: ARC-36/P25 · 7/10  
SOURCE: `158a3b25def6d87dfc0dd6b40491b84d509d65a5` parent `c48119c0fc1a5522cc163ff8e3fed554deaeabff` MATCH  
DRIVE: https://drive.google.com/drive/folders/13FOG4TPvOhGHlH684wIjxM4FsLUCRrXK

## Outcome

Coach delivery shows a reviewed C19 revision that is not eligible for assignment, a separate prepublished PA-05 test version from fixture GET (version/client, not assignment status), and an assignment receipt only after the existing assign command. After reload, assignment status is unknown. Member Home holds Plan/Activity navigation; Activity uses reusable ActivityCards around existing UI01 open/complete/share/withdraw. No new API. JourneyKernel/JourneyJournal remain the domain authority.

## Proof

| ID | Result |
| --- | --- |
| VA-D1 | Reviewed C19 `data-c19-assignable=false`; frozen review copy unchanged; not a published assignment |
| VA-D2 | GET `/api/arcava-ui01` is version/client only; duplicate assign same receipt; reload assignment `unknown` |
| VA-D3 | Member Plan/Activity parent navigation; Continue/Return; idle pane hidden; typed `data-activity-status` |
| VA-D4 | Open Breathing; private complete; share; coach released; withdraw; coach 404 no payload |
| VA-D5 | Different listed draft Discard and switch; actual goal/time/step edit; origin deny 403; preview mismatch refused |
| VA-D6 | v0.2 cards; 360/390/desktop activity shots; contrast 13.23; IDs in details; `docs/arcava/member-activity.md`; control-manifest 1.15 |

Tests: member-activity CDP PASS, C19 smoke PASS, UI01 smoke PASS, renderer 4× HTTP 200. T020 not rerun. Journey Studio not re-QS. E08 HOLD. Q1–Q4 OPEN. No push.

Bridge blob `2165b93fbc1c44312f392cbe7d2534c7cdf17503` MATCH local HEAD:apps/web/app/api/arcava-ui01/bridge.ts (unchanged).
