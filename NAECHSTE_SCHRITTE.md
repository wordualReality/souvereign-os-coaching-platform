# Nächste Schritte — KDB Worktree

Stand: 28.12.2026. Lane-Checkout `KDB`, Zweig `kdb/m01-p06-local-worktree-recovery`, HEAD `e58f25ca609b4c5d56f6e0a11499ded904638e34`.

Dieses Worktree trägt unveröffentlichte lokale Studio-, PIN-, Lifecycle- und Hosted-A1-Arbeit (rund 97 dirty/untracked Pfade). Es ist nicht der Claude-ProduktBau-Zweig. Die Werkstatt liegt auf GitHub `main` (PRs 29–35, Inhalt ab `201074e`). Tabelle [Mein Wiki](https://docs.google.com/spreadsheets/d/1InQMxL416ReqjBiUAk4_ipdCNbnz6KFzRKQTq85DNeE/edit) hat 102 Wiki-Einträge, 9 Areas, 27 Domains und Katalogzeilen; Eingang ist leer. Auftrag CEO-20261228-01 §11: Übergabefähigkeit bis 08.01.2027. Kein Merge nach `main`. Kein Live-PIAC. E08 HOLD. O1 LOCKED.

## Zehn kleine Aufgaben

Jede Aufgabe höchstens eine Stunde, synthetische Daten, vorhandener oder zu schreibender Test, kein Hosted-Write.

1. **Handover-Dateien auf GitHub legen** — Dateien: `AGENTS.md`, `NAECHSTE_SCHRITTE.md`. Test: Dateien existieren, keine Secrets. Fertig: Commit auf diesem Zweig, kein Merge. Nur nach ausdrücklichem Commit-Auftrag.

2. **Studio-Postimages unverändert lassen und Test einmal laufen lassen** — Dateien: `services/kdb/offline_authoring_workbench.py`, `tests/kdb/test_offline_authoring_workbench.py`, `docs/kdb/m01/LOCAL_PROTOCOL_AUTHORING.md`. Test: `python3 -m unittest tests.kdb.test_offline_authoring_workbench`. Fertig: 3/3 OK. Kein Rewrite der Workbench.

3. **Load-Downgrade-Pins prüfen** — Dateien: `services/kdb/offline_protocol_load_downgrade.py`, `tests/kdb/test_offline_protocol_load_downgrade.py`, `contracts/kdb/protocol_load_downgrade.v1.schema.json`, `docs/kdb/m01/PROTOCOL_LOAD_DOWNGRADE_V11.md`. Test: `python3 -m unittest tests.kdb.test_offline_protocol_load_downgrade` plus SHA256 gegen die vier geschlossenen Postimages. Fertig: SHA unverändert.

4. **Unveröffentlichte Pfade inventarisieren** — Dateien: `git status --porcelain` in eine lokale Liste unter `docs/kdb/m01/` schreiben. Test: Zeilenzahl = `git status --porcelain | wc -l`. Fertig: Inventar ohne Codeänderung, PD01/Hosted-A1-Pfade bleiben erhalten.

5. **FINAL-DELTA-Originale im Return-Log verlinken** — Dateien: vorhandene Drive-IDs in `docs/kdb/m01/KDB-LOCAL-STUDIO-VARIANT-PREVIEW-01-REPAIR-FINAL-DELTA-20261216-01.EXECUTOR_RETURN.json` und Ordner `1IR-I1Gh-qXtXBig55Jz55NApg4QWFhGy`. Test: SHA256 der drei Postimages und des TEST_LOG gegen das lokale Manifest. Fertig: eine Zeile im [00_RETURN_LOG](https://docs.google.com/spreadsheets/d/1kioM7UQRfZDgOAhsHjseUe04zIp5V_iiNdNUkfxVTJg/edit). Kein Re-Upload.

6. **Nächste fünf Wiki-Einträge aus Vorrat nur mit Quelle** — Datei: Tabelle Mein Wiki, Tabs `Vorrat Content (Kopie Entwurf)` → `Wiki`. Test: jede neue Zeile hat Titel, Kurzfassung, Handlung, Quelle, Einordnung. Fertig: fünf Zeilen, keine erfundenen Studien.

7. **Werkstatt vs. dieses Worktree, nur lesen** — Dateien: `apps/kdb-werkstatt/` existiert hier nicht; Vergleich gegen Clone mit `main`. Test: `test ! -d apps/kdb-werkstatt`. Fertig: fünf Sätze Differenz, kein Copy-Merge.

8. **Protocol-Authoring-Tests lokal** — Dateien: `services/kdb/offline_protocol_authoring.py`, `tests/kdb/test_offline_protocol_authoring.py`. Test: `python3 -m unittest tests.kdb.test_offline_protocol_authoring`. Fertig: OK, keine Schemaänderung.

9. **Lifecycle-Verträge unangetastet lassen und Tests einmal bestätigen** — Dateien: `services/kdb/offline_consumer_lifecycle_impact.py`, `tests/kdb/test_offline_consumer_lifecycle_impact.py`. Test: `python3 -m unittest tests.kdb.test_offline_consumer_lifecycle_impact`. Fertig: OK.

10. **Katalog §8 nicht vorentscheiden** — Datei: PB-KDB-20261225-02. Test: keine neuen Pflichtfelder in Mein Wiki/Katalog ohne Aydins drei Punkte. Fertig: Statuszeile „GATE §8 offen“.

## Wartet auf Claude

- Feldpflicht Wiki vs. Katalog (PB-KDB-20261225-02 §8: Pflichtfelder, Subdomain-Tiefe, Wissensgebiet als zweite Achse).
- Zusammenführung unveröffentlichtes Studio-Worktree mit Werkstatt auf `main`.
- Hosted A1, E08, Live-PIAC, Sicherheits-Unfreeze.
- Eigenständiger GitHub-Zweig für das alte unpublished Studio, ohne Merge, ohne Löschen (Bauplan 64).
- Schwere Datenmodell- und Abgleichsarbeit über mehrere Repos.
