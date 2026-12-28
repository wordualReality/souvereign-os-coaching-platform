# Scope-Freigabereferenz — CAP-BL-013 / KDB-006

Packet: `ARCAVA-CAP-BL-013-KDB-006-WITHDRAW-CURRENTNESS-20261216-01`

## In scope (local synthetic only)

- Matrix gid=20 row 12: CAP-BL-013 · KDB-006 · Arcava · Planposition **E08 gehalten**
- Prüfbarer Schritt: Widerruf auch nach Wiederöffnung und bei verspäteter Antwort durchsetzen
- B-013 Progress / Next Step (privacy visibility honored)
- Existing UI01 fixture currentness: withdraw during in-flight own/released reads; ignore stale RELEASED bodies
- Owner residual from R1 handler/currentness, not a new design loop

## Explicitly out of scope (not this checkout, not this delta)

- Area-Load / Load-Tracker UI / Load-Neubau
- Matrix gid=20 row 13: CAP-BL-014, 025 · INTAKF-001/002 · SOV-001 (Product Hub)
- E08 live / hosted
- T110 / A09
- Hosted / SQL / PIAC
- Rebuild or re-QS of A1–A4 (remain CLOSED_SCOPED_LOCAL)
- New API, store, auth, or commit

## Authority

- Backend journal remains authority. Coach projection only `released`. Progress 404 does not clear assignment binding.
- Writer identity: `WRITER_IDENTITY.json`. Drive target: `14PHM8iIa-Iww60eqZKoQkiDxtcgjYqLt`.
- Owner disposition: https://docs.google.com/document/d/1LurEipJtRk8gYZGUAYAbYScZRNLreG-d9iGxFDmzeL0/edit?disco=doco.am0IZYrK0Xs8e7Ep9mrzxA
