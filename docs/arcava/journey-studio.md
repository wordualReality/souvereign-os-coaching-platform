# Journey Studio (local P25)

Packet: `ARCAVA-P25-JOURNEY-STUDIO-REVIEW-TO-PREVIEW-LOCAL-20261209-01`  
Owner-QS predecessor: Client360 `OWNER_QS_PASS_SCOPED_LOCAL` / `PRODUCT_SUCCESSOR_READY`.  
Trace: ARC-C19 / ARC-C10 / spec §5 A1/A2/A4, §11 R10/R12, §12 B02/B05/B08/B12.  
Status: **IMPLEMENTED_LOCAL**. Client360, Feedback, Member Home, and Coach workspace remain ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL, not reopened. E08 HOLD.

## Actor and outcome

A coach on `/coach/journeys` starts from an open review task, opens that exact owned draft, and works the full local editor: goal and time, steps/sources/materials, save, immutable client preview of the stored revision, local review, then reuse as a new draft or return to the list. Existing C19 and JourneyKernel rules are unchanged. A reviewed draft is not a separately published PA-05 assignment.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Attention → exact draft | Open the listed review row, keep dirty switch | Header `Open review draft` calls current list + `openDraft`; dirty shows Discard/Stay; Escape stays |
| Compact list + active editor | One working surface | `data-journey-studio-layout` list beside `data-journey-studio-editor` cards |
| Goal and time | Native labeled fields, one primary cluster | `data-journey-studio-card="goal"` with Propose / Save |
| Steps, sources, materials | Edit without a new store | `data-journey-studio-card="steps"` reuses C19 step/source/material editors |
| Exact preview | Immutable stored revision | Existing `preview` + `expected_revision`; Escape returns to editor |
| Local review | Frozen test copy | `LOCAL TEST REVIEW, NOT PUBLISHING`; `Review NONE` / `Review ACCEPTED` |
| Reuse | Idempotent new draft | Existing reuse dialog; new `draft_id`; not an assignment |
| v0.2 surface | Paper/Ink/Teal/Mint, less density | Tokens + cards; hashes/IDs in `fixture-quiet` / diagnostics `<details>` |

## Flow (observed in the browser harness)

1. Open `/coach/journeys` — Journey Studio chrome, first `h3` remains `Meine Kursentwürfe`, `[data-c19-goal]` present.
2. Propose sourced outline, save — attention `review`, **Open review draft** appears.
3. Unsaved title — Open review draft asks to switch; Escape and Stay keep the editor.
4. Save, **Klientensicht prüfen** — preview revision matches the stored revision. Escape returns to the editor.
5. Confirm local review — `Review ACCEPTED`. Frozen review label unchanged.
6. Als neuen Entwurf verwenden → Confirm reuse — a new draft id, `Review NONE`.
7. Origin deny 403 and mismatched `expected_revision` do not publish or assign.
8. Desktop / 390 / 360 shots of the active editor; idle workspace pane stays hidden.

## Residual Client360 currentness (this increment, not a re-QS)

| Proof | Ist |
| --- | --- |
| Delayed own RESPONSE | Fetch pause at `requestStage: "Response"`; `responseStatusCode` 200 already generated; revoke then continue; member progress stays withdrawn |
| Mounted coach after revoke | Second Chrome target on `/client/member-home`; coach Assigned-step pane stays mounted; reread 404 and no `pre` payload |
| Stale pending projection | `data-progress-stale` / `data-thread-stale` while own/list/open/resume in flight; successful client open clears thread/media immediately |

## Reuse

- ADOPT: `C19GoalDraftFixture`, `CoachWorkspace`, `/api/arcava-c19`, JourneyKernel / JourneyJournal
- ADAPT: StudioHandle `openFirstReview`; compact list/editor cards; UI01 stale flags + silent-resume generation
- ADOPT skill: `implement`
- ADAPT skill: Vercel composition-patterns (layout around existing fixture); `frontend-design` v0.2 tokens
- REJECT: new API, demo store, publication/assignment, T020 replay, editor semantic migration (B08)
- B02: journal is authority; preview is exact stored revision
- B05: actual local wire, no new dependency
- B12: expectedRevision / review invalidation / private material boundary unchanged

Frozen C19 labels remain: Propose sourced outline, Save draft, Reload saved draft, Confirm local review, Klientensicht prüfen, Simulate adapter failure, Simulate fetch timeout, New draft, Apply filters, Discard and switch, Stay on this draft, Confirm reuse, Cancel, Schritt hinzufügen.

## Limits

Synthetic/local only. Not live KDB, PIAC, SQL, Hosted, or a client roster. Reviewed ≠ published assignment. E08 HOLD. Q1–Q4 OPEN. T020/T110/A09 not admitted. No full re-QS of Client360.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Journey Studio: `node apps/web/scripts/arcava-journey-studio.mjs`
- Existing C19 smoke: `node apps/web/scripts/arcava-c19-smoke.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs`
- Renderer: `apps/web/scripts/renderer-smoke.sh` (heading `Journey Builder`)
