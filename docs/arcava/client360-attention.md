# Client360 and Attention (local P25)

Packet: `ARCAVA-P25-CLIENT360-ATTENTION-LOCAL-20261209-01`  
Fullstack v0.2 addendum consumed. Trace: ARC-C10 / ARC-C11 / ARC-C08 / ARC-C19.  
Status: **IMPLEMENTED_LOCAL**. Feedback continuity remains ACCEPTED_LOCAL. Member Home remains ACCEPTED_LOCAL. Coach workspace remains ACCEPTED_LOCAL. T020 CLOSED_SCOPED_LOCAL, not reopened. E08 HOLD.

## Affected product surfaces

| Surface | Route | What this increment changes |
| --- | --- | --- |
| Coach workspace · Assigned step | `/coach/journeys` | Client360 chrome around existing PA-05 assigned pane: compact context, source/version, attention from the current owned-draft list, permitted messages/progress/material, calendar and roster unavailable |
| Client Member Home | `/client/member-home` | v0.2 tokens, one-active-task kicker, compact cards, primary Open |
| Shared fixture | `Ui01Fixture` | Generation/abort across open and manual reads/writes; failed/denied open clears step, media, progress, and thread; unknown is distinct from a leftover released projection |

No new route, API, store, auth, or business rule. C19 list, UI01 messages/progress, and JourneyKernel/JourneyJournal stay the authority.

## Visual comparison (v0.2)

| Token / rule | Soll (deck/spec) | Ist |
| --- | --- | --- |
| Paper / Ink / Teal / Mint | `#f3f6f6` / `#142d37` / `#395b64` / `#e7f6f2` | `--surface` / `--ink` / `--action` / `--mint` in `workspace.css` |
| Accent / line | `#a5c9ca` / `#d7e8e4` | `--accent` / `--line` |
| Cards | 12–16px radius, compact | `--card-radius: 14px` on Client360 and member cards |
| Native controls | heading / list / fieldset / details / buttons | unchanged semantic fixture; diagnostics stay `<details>` |
| Slide 07 | compact client context, source/version, attention, permitted progress/messages, one primary per section | `data-client360` header + `data-client360-card` context/messages/material/progress |
| Calendar / roster | omitted or unavailable | `data-client360-calendar=unavailable`, `data-client360-roster=unavailable` |
| Mobile 360 / 390 | one active task, primary action, compact status | 360/390 viewport in `arcava-client360.mjs`; idle pane remains hidden |
| dashboard-01 / B04 booking | REFERENCE_ONLY | not implemented |

## Persistence and currentness (B02 / B12)

| Stored | Authority? |
| --- | --- |
| Java `JourneyJournal` via existing UI01 loopback | Yes. Current guarded reads/writes only |
| Assignment cookie `arcava_ui01_assignment` | Binding, not a progress cache |
| `sessionStorage` step title pin | Title hint only. Never completion or share |
| In-flight fetch generation + AbortController | Invalidates a held or late own/list/open when the user opens, denies, revokes, or unmounts |
| localStorage, new IndexedDB, new API | **None** |

A paused previous `own` released after withdraw does not restore released copy. A delayed `own` already generated at Fetch `Response` and continued after revoke also stays withdrawn. A coach Assigned-step pane that remains mounted while the client revokes on a second page rereads 404 with no leftover `pre`. A denied or failed open clears the protected projection (step, media, progress, thread). Pending own/list/open/resume mark `data-progress-stale` / `data-thread-stale`. Unknown remains distinct from unset and from leftover RELEASED visibility. Follow-on proof: `docs/arcava/journey-studio.md`.

## Reuse

- ADOPT: `CoachWorkspace`, `C19GoalDraftFixture`, `Ui01Fixture`, `/api/arcava-ui01`, `/api/arcava-c19`, Java JourneyKernel / JourneyJournal
- ADAPT: assigned-pane Client360 chrome; v0.2 tokens; generation/abort in the existing fixture; member one-task kicker
- ADOPT skill: `implement`
- ADAPT skill: Vercel react-best-practices / composition-patterns; `frontend-design` (v0.2 paper/ink/teal/mint); `loading-states` (unknown vs incomplete vs denied)
- REJECT: new API, demo store, live KDB/PIAC, tenant roster, invented history/clinical score, calendar/booking (B04 REFERENCE_ONLY)
- NOT_PRESENT: `web-design-guidelines` (does not block)
- B08: C19 revision/preview/review unchanged; no editor migration
- B03: existing journal, no broker
- B05: actual local wire, no new dependency

## Soll / Ist

| Capability | Soll | Ist |
| --- | --- | --- |
| Client360 | Compact authorized PA-05 context | `data-client360` on Assigned step; not a roster |
| Attention | Reasoned from current owned-draft list | Header + Client360 card; scoped copy `owned-draft-list` |
| Messages / progress / material | Existing open/view controls | Frozen UI01 labels; primary action per card |
| Recheck after withdraw | No old payload | Generation guard + coach 404 reread |
| Visual | Paper/Ink/Teal/Mint, 360 and desktop | Tokens + client360 CDP shots |

## Limits

Synthetic/local only. Calendar and roster stay unavailable. No fictional counts or weekly charts. E08 HOLD. Q1–Q4 OPEN. T020/T110/A09 not admitted.

## Local entry

Java `JourneyUiFixture` plus `next start apps/web` on 127.0.0.1.

- Client360: `node apps/web/scripts/arcava-client360.mjs`
- Feedback loop: `node apps/web/scripts/arcava-coach-client-feedback.mjs`
- Member flow: `node apps/web/scripts/arcava-client-member.mjs`
- Existing UI01 smoke: `node apps/web/scripts/arcava-ui01-smoke.mjs`
- Renderer: `apps/web/scripts/renderer-smoke.sh`
