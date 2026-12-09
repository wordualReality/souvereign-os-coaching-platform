# Coach workspace daily flow (local P25)

Packet: `ARCAVA-P25-COACH-WORKSPACE-DAILY-FLOW-LOCAL-20261209-01`  
Trace: ARC-C10 / ARC-C11 / ARC-C19 / ARC-C08; K1/K2/K3/K7.  
Status: **IMPLEMENTED_LOCAL**. E08 remains HOLD. Not a live Client360, roster, or full T020.

## Actor and outcome

A coach on the existing `/coach/journeys` route orients, sees review need from the
**current owned draft list**, opens/edits/saves/reviews/previews/reuses those
drafts, then uses the existing PA05 assigned-step fixture for step messages and
explicitly released progress. Returning to the overview does not leave the route.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Journey Studio C19 | One owned-draft working surface | `C19GoalDraftFixture` unchanged: list/filter/edit/save/review/preview/reuse |
| Attention ARC-C10 | Review need from actual listed draft states | Header counts current-list rows whose `review_state` is not `ACCEPTED` |
| Client360 ARC-C10/C11 | Compact authorized PA05 context | `Ui01Fixture action="assign"` on the same page; no inferred roster |
| Communication ARC-C08 | Step messages from the workspace | Existing UI01 send/list on the assigned-step pane |
| Progress sharing | Released/withdrawn visibility | Existing UI01 `View released step progress` |

## Flow

1. Open `/coach/journeys`
2. Read attention from the current draft list
3. Filter/open a review-needed draft, save, local review, client preview, reuse
4. Switch to Assigned step (dirty drafts stay; confirm before leaving visual focus)
5. Use authorized PA05 messages, media and released progress
6. Return via Drafts

## Reuse

- ADOPT: `apps/web/app/c19-fixture.tsx`, `apps/web/app/ui01-fixture.tsx`, `/api/arcava-c19`, `/api/arcava-ui01`
- ADAPT: optional `onListedDrafts` / `onDirtyChange` on C19; workspace chrome in `CoachWorkspace.tsx`
- ADOPT skill: `implement` (`~/.agents/skills/implement/SKILL.md`)
- ADAPT skill: Vercel `vercel-react-best-practices` (conditional render, no barrel) and `vercel-composition-patterns` (children/slots, no boolean fixture rewrite)
- ADAPT skill: `frontend-design` for tokens in `workspace.css` (paper/ink/celadon, not a new component kit)
- REJECT: new API, demo store, auth, publication semantics, tenant-wide totals
- NOT_PRESENT: Vercel `web-design-guidelines` (packet: missing skill does not block)

Existing test-only origin/host/role fences stay. No new dependencies.

## States

Loading, empty list, adapter error and revoked/unavailable step copy remain inside
the reused fixtures. Workspace dirty switch is an `alertdialog` that does not
discard the draft. Denied/failed UI01 results still clear protected media/step
payloads in the fixture.

## Limits

- Synthetic/local fixtures only. Not live KDB, PIAC, SQL, Hosted or a client roster.
- Attention is the current page/filter, not tenant-wide overdue/clinical signals.
- Full T020/T110/A09 remain NOT_ADMITTED. E08 HOLD.

## Local entry

Same C19/UI01 loopback as previous packets: Java `JourneyUiFixture` plus
`next start apps/web` on 127.0.0.1. Route `/coach/journeys`. Renderer smoke still
requires the heading `Journey Builder`.
