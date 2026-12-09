# Coach workspace daily flow (local P25)

Packet: `ARCAVA-P25-COACH-WORKSPACE-DAILY-FLOW-LOCAL-20261209-01-R1`  
Follow-on residual in `ARCAVA-P25-CLIENT-MEMBER-DAILY-FLOW-LOCAL-20261209-01`: attention refreshes on successful local review.  
Trace: ARC-C10 / ARC-C11 / ARC-C19 / ARC-C08; K1/K2/K3/K7.  
Status: **IMPLEMENTED_LOCAL**. T020 lifecycle remains CLOSED_SCOPED_LOCAL (not re-opened). E08 remains HOLD. Not a live Client360, roster, or full T020.

## Actor and outcome

A coach on `/coach/journeys` orients from source-backed attention, works owned drafts
(create/edit/save/review/preview/reuse), then switches into the assigned-step pane
with actual focus. That pane is the only interactive surface until Drafts is selected
again. Assigned-step messages and explicitly released progress use the existing PA05
fixture. Returning to Drafts does not leave the route.

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Journey Studio C19 | One owned-draft working surface | `C19GoalDraftFixture` list/filter/edit/save/review/preview/reuse on the Drafts pane. Review-to-preview product flow: `docs/arcava/journey-studio.md` |
| Attention ARC-C10 | Distinct loading / empty / review / error | Header `data-workspace-attention` from C19 `DraftListState` (`loading`, `empty`, `review`, `accepted`, `error`, `denied`, `unknown`) |
| Navigation | Actual focus, not only highlight | Tabs move focus into the target pane, idle pane is `inert`/`aria-hidden`; mobile hides the idle pane |
| Client360 ARC-C10/C11 | Compact authorized PA05 context | `data-client360` around `Ui01Fixture action="assign"`; attention from the current owned-draft list; calendar/roster unavailable. See `docs/arcava/client360-attention.md` |
| Communication ARC-C08 | Step messages from the workspace | Existing UI01 send/list after switching to Assigned step |
| Progress sharing | Released/withdrawn visibility | Existing UI01 released view; revoke clears the payload (`pre` absent on 4xx) |

## Flow (observed in the R1 browser harness)

1. Open `/coach/journeys` — attention is `loading` until the list returns, then `empty` when no owned drafts exist.
2. Propose, save — attention becomes `review`. Confirm local review, open client preview, reuse a copy, return to the list.
3. Filter with a non-matching query — attention `empty`. Restore the filter.
4. Failed list fetch — attention `error`, then recover.
5. Unsaved title — Assigned step asks to switch; Escape keeps Drafts and restores tab focus.
6. Switch anyway — focus lands on `#workspace-client`; Drafts is inert.
7. Assign, send a step message, view messages. Released progress is 404 until the test client shares.
8. Test client home: open, complete, share. Workspace released view shows the payload. Client withdraws. Workspace released is 404 with no leftover JSON.
9. Keyboard: ArrowRight from Drafts selects Assigned step and focuses that pane.
10. Mobile 390px: only the active pane is displayed; Assigned step is in view after the switch.

## Reuse

- ADOPT: `apps/web/app/c19-fixture.tsx`, `apps/web/app/ui01-fixture.tsx`, `/api/arcava-c19`, `/api/arcava-ui01`
- ADAPT: C19 `onListState` / list generation / deny-clears rows+cursor; UI01 omits `data` on failed responses; workspace chrome in `CoachWorkspace.tsx`; ui01 smoke activates the Assigned-step pane
- ADOPT skill: `implement` (`~/.agents/skills/implement/SKILL.md`)
- ADAPT skill: Vercel `vercel-react-best-practices` (no barrel, keep both fixtures mounted) and `vercel-composition-patterns` (tabs/panes instead of boolean fixture rewrite)
- ADAPT skill: `frontend-design` tokens already in `workspace.css`; `loading-states` copy for attention kinds
- REJECT: new API, demo store, auth, publication semantics, tenant-wide totals, T020 replay
- NOT_PRESENT: Vercel `web-design-guidelines` (packet: missing skill does not block)

Existing test-only origin/host/role fences stay. No new dependencies.

## States

| Kind | When | Copy |
| --- | --- | --- |
| loading | First list in flight, or empty list being refreshed | Owned drafts are still loading. |
| empty | Successful list with 0 rows | No owned drafts in the current list. |
| review | Listed rows include a non-`ACCEPTED` review_state | N owned drafts … still need local review. |
| accepted | Every listed row is `ACCEPTED` | Every draft on this list already has a local review. |
| error | List fetch failed | Draft list could not be loaded. |
| denied | 401/403/`ORIGIN_DENIED` | Draft list is not authorized for this session. Rows and cursor are cleared. |
| unknown | A row has a missing or unrecognized review_state | Draft list state is not recognized. |

Out-of-order list responses are ignored via a generation counter. Dirty switch is an `alertdialog` with Escape and does not discard the draft. Denied/failed UI01 results do not keep a protected JSON payload.

## Limits

- Synthetic/local fixtures only. Not live KDB, PIAC, SQL, Hosted or a client roster.
- Attention is the current page/filter, not tenant-wide overdue/clinical signals.
- Full T020/T110/A09 remain NOT_ADMITTED. E08 HOLD. T020 local lifecycle is not re-tested in this packet.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Workspace flow: `node apps/web/scripts/arcava-coach-workspace.mjs`
- Journey Studio: `node apps/web/scripts/arcava-journey-studio.mjs`
- Existing C19 smoke: `node apps/web/scripts/arcava-c19-smoke.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs` (activates Assigned step on `/coach/journeys`)
- Renderer: `apps/web/scripts/renderer-smoke.sh` (heading `Journey Builder`)
