# ARCAVA-CAP-BL-013-KDB-006-WITHDRAW-CURRENTNESS-20261216-01

STATUS: DELIVERY_PASS_SCOPED_LOCAL / OWNER_QS_PENDING  
PLAN_POSITION: CL-DELIVERY-MATRIX gid=20 row 12 · E08 HOLD  
SOURCE_HEAD: `957167d831951dfd93017eaf7f3b2e81a2d6d076` MATCH identity  
WORKING_TREE: uncommitted CAP-BL-013 delta on that HEAD (no commit this turn)

## Matrix mapping (sheet write 403 / drive.file)

| Matrix | ID | Lane | Plan | Prüfbarer Schritt | Dieser Stand |
| --- | --- | --- | --- | --- | --- |
| gid=20 row 12 | CAP-BL-013 · KDB-006 | Arcava | E08 gehalten | Widerruf auch nach Wiederöffnung und bei verspäteter Antwort durchsetzen | Local build + CDP proof; Nachweisstatus was 03 Buildbeleg fehlt |
| gid=20 row 13 | CAP-BL-014, 025 · INTAKF-001/002 · SOV-001 | Product Hub | P1 nach PH06 | not Arcava-owned | OUT_OF_SCOPE this checkout |
| B-013 | Progress / Next Step | privacy visibility honored | — | Coach projection only `released`; withdraw currentness | COVERED_SCOPED_LOCAL |

Requirement chain: Anforderung CAP-BL-013 / KDB-006 / B-013 → Capability Progress visibility → Story member withdraws sharing → Flow withdraw while own/released in flight, reopen, late body → UX existing tokens, no JSON UI → Backend journal authority unchanged → Data model journal events COMPLETE/SHARE/REVOKE → Permissions coach 404 after revoke, assignment binding kept → Learning stale RELEASED ignored → Tests contextual CDP + UI01 smoke → Visual 360/390/desktop → Docs local-product-experience + contextual-communication + control-manifest 1.20.

## Outcome

Withdraw stays available during an in-flight own or released read. After withdraw and reopen, a late held own body with `visibility: RELEASED` does not restore sharing or paint `poison-released`. After withdraw, coach reread is 404 and a late held coach 200 does not restore shared completion. Assignment binding is not cleared by progress 404.

## Changed files

- `apps/web/app/ui01-fixture.tsx` — progressEpoch; withdraw/share/complete not blocked by own/released reads; stale RELEASED ignored
- `apps/web/scripts/arcava-contextual-communication.mjs` — hold own / hold coach released / poison fulfill assertions
- `docs/arcava/local-product-experience.md`
- `docs/arcava/contextual-communication.md`
- `docs/arcava/security/control-manifest.json` — 1.20

Unchanged: `apps/web/app/api/arcava-ui01/bridge.ts` blob still `2165b93f`. Backend remains authority. No new API, store, or auth.

## Tests

- contextual CDP PASS · `held_progress_withdraw_currentness: true` · contrast 13.23
- UI01 smoke PASS · `old_share_retry_stayed_revoked: true` · `withdrawal_denied_before_after_replay: true` · coach projection only after share · `withdrawn_http: 422` · cross-origin denied
- web:build PASS Next 16.4.6 TypeScript OK
- Ready shots: desktop plan/activity/conversation/coach; mobile 360/390 activity and conversation

## Gaps

- E08 HOLD. Q1–Q4 OPEN. T110/A09 NOT_ADMITTED. Hosted/SQL/PIAC none.
- Matrix sheet cell not written (403 drive.file). Mapping in this return.
- No git commit this turn (user commit rule). Working tree is the source of the proof.
- Handler residuals outside CAP-BL-013 remain documented: run() pre-dispatch clientUnlocked, silentClientResume 401/403 global purge, coach context-deny invalidating all projections.
- Area-Load / CAP-BL-014 row 13 not Arcava-owned.

## Local start

Node 26 at `/Users/aydin/.local/bin/node`. Synthetic only. No `DATABASE_URL` / Supabase keys.

```
bash -lc 'source apps/web/scripts/lib/refuse-build-env.sh && refuse_secret && clean_build npm run web:build'
/Users/aydin/.local/bin/node apps/web/scripts/arcava-contextual-communication.mjs
/Users/aydin/.local/bin/node apps/web/scripts/arcava-ui01-smoke.mjs
```

## SKILLS_USED

- coaching-studios-engineering `/Users/aydin/.agents/skills/coaching-studios-engineering/SKILL.md` sha256 `744656bfbf7ad218a3e021c2a33573d7d5dd710ef06bb9e56e5dd7f8a3135156`
- implement `/Users/aydin/.claude/skills/implement/SKILL.md` sha256 `483bdc4ccf4ac31d86ac7beeaa0d0db80313e71e120bb8c59b3196ae5decd53d`
- tdd `/Users/aydin/.claude/skills/tdd/SKILL.md` sha256 `5505d25bbaa8fc14a79e4d20163936958992a2995b7f1dd1d6197edc9ed722e0` seam `data-member-progress` / `data-coach-progress`
- frontend-design `/Users/aydin/.claude/skills/frontend-design/SKILL.md` sha256 `d91970639e9f5c37682ac7ab60094d35f1c7c1f38d731bd56396563aee10c1d3` UX_SKILL ADAPT existing v0.2 tokens only, no redesign

## Recursive NEXT_PROMPT

Owner-QS von ARCAVA-CAP-BL-013-KDB-006-WITHDRAW-CURRENTNESS-20261216-01. A1–A4 CLOSED_SCOPED_LOCAL erhalten. E08 HOLD. T110/A09 NOT_ADMITTED. CAP-BL-014/row 13 nicht in diesem Checkout. Build First. Reuse First. Rekursive Kurzreturn-Regel anwenden.

https://docs.google.com/document/d/1LurEipJtRk8gYZGUAYAbYScZRNLreG-d9iGxFDmzeL0/edit
