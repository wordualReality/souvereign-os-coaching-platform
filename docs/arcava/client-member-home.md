# Client member daily flow (local P25)

Packet: `ARCAVA-P25-CLIENT-MEMBER-DAILY-FLOW-LOCAL-20261209-01`  
Trace: ARC-C08 / ARC-C11; capabilities C3/C4/C8/C11.  
Status: **IMPLEMENTED_LOCAL**. Coach workspace remains ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL, not reopened. E08 HOLD.

## Expected work scope (this increment)

| In | Out |
| --- | --- |
| `/client/member-home` product chrome around existing `Ui01Fixture action="open"` | New API, store, auth, roster, live Client360 |
| Coach assign → client open/complete/private/share → coach read → client withdraw → coach denied, including same-page reread | Fabricated recommendations, program, timer, consent UI |
| Loading / empty / private / released / withdrawn / denied copy | Private reflection payload |
| Bounded residuals: attention refresh after C19 review; denied list clears rows; overlapping list generation; renderer log hashed from the actual captured file | Full workspace or T020 re-QS |
| Desktop/mobile/keyboard/contrast on the member surface | Hosted, SQL, PIAC, push |

## Result format

One source commit plus one evidence commit. Immutable `EXECUTOR_RETURN.json` in the packet evidence folder and Drive child. Terminal Kurzreturn ≤6 lines to GPT_BUILDER_ARCAVA. Acceptance M-D1–M-D5 below. Original stdout, exits, DOM screenshots, SHA256 of uploaded bytes.

## Actor and outcome

A test client opens the assigned PA-05 step, completes it privately, shares explicitly, and can withdraw. The coach only sees progress after share and not after withdraw. No live identity is inferred.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Next assigned step | Clear title and TEST_ONLY source pin | `Ui01Fixture` article + member chrome on `/client/member-home` |
| Completion | Private by default | Complete → `data-member-progress=private` |
| Share / withdraw | Explicit; coach view follows | Share → `released`; withdraw → `withdrawn`; coach released 404 and no `pre` |
| Messages / media | Existing guarded routes | Unchanged UI01 send/list/view-media labels |
| Diagnostics | Secondary | JSON and raw IDs inside `Test diagnostics` |

## Flow (observed)

1. `/client/member-home` — loading, then empty until a step is opened.
2. Coach `/coach/journeys` Assigned step — assign published test journey.
3. Client — open Breathing, complete (private), share (released).
4. Coach — view released step progress (payload present).
5. Client — withdraw. Coach reread twice — 404, no leftover JSON.

Follow-on residual closed in `ARCAVA-P25-COACH-CLIENT-FEEDBACK-CONTINUITY-LOCAL-20261209-01`: current `own` after open restores completion; unknown is distinct from incomplete; a denied progress read no longer keeps a released copy.

## Reuse

- ADOPT: `apps/web/app/ui01-fixture.tsx`, `/api/arcava-ui01`, existing C19 list/review
- ADAPT: UI01 loading/error, folded diagnostics, progress copy; C19 review updates listed `review_state` then silent list; workspace tokens on member home
- ADOPT skill: `implement`
- ADAPT skill: Vercel react-best-practices / composition-patterns; `frontend-design` (same paper/ink/celadon, single-column member measure)
- REJECT: new API, demo store, live KDB/PIAC
- NOT_PRESENT: `web-design-guidelines` (does not block)

## Limits

Synthetic/local only. Not a live member identity, roster, or reflection journal. E08 HOLD. Q1–Q4 OPEN.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Member flow: `node apps/web/scripts/arcava-client-member.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs`
- Existing C19 smoke: `node apps/web/scripts/arcava-c19-smoke.mjs`
- Renderer: `apps/web/scripts/renderer-smoke.sh` (heading `Member Home`)
