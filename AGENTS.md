# Worktree Identity — KDB

- Lane: `KDB`
- Checkout name: `KDB`
- Expected physical Git root: `/Users/aydin/Documents/GitHub/CoachingStudios/KDB`
- Expected origin: `github.com/wordualReality/souvereign-os-coaching-platform`
- Expected branch: `kdb/m01-p06-local-worktree-recovery`
- Observed installation baseline HEAD: `8f4dc63b30fde4a149a249d0dab479e0af66a017`

Before any write task, verify the physical Git root, normalized origin, branch, and any start SHA pinned by that task. If any required value is missing or differs, report `REPO_ROUTING_BLOCKED` and do not write.

This checkout is for KDB assignments. Reject SOV or Arcava assignments as `REPO_ROUTING_BLOCKED`. This identity file guides repository routing only; product authorization and release decisions remain with the Cross-Lane Controller.

## Pflichtlektüre vor Bauarbeit

1. Doc 71 Verfassung: https://docs.google.com/document/d/134cVs6TfG85_UFbIe48eqozsz51v1f_oVcdmGom7Qm8/edit
2. Bauplan-Index 60: https://docs.google.com/document/d/1W-UJR7dNPi8dNfFQt_guVpN6TRLFDRrIBXT6aTb_v6g/edit
3. Bauplan 64 KDB: https://docs.google.com/document/d/1rxqQl9IoAWzP9JvD0WUVioVStfjZ7NLLyY4nzzER6k8/edit
4. Doc 73 Inventur: https://docs.google.com/document/d/1tZqDIlMM-huJHf-cW8a1jSDYYfUq9PlrDO9WOyvuNZI/edit
5. Nächste Schritte in diesem Worktree: `NAECHSTE_SCHRITTE.md`

Keine privaten Angaben, keine Schlüssel in diesem Repo.

## Zweige und Schreiber

- Dieses Worktree: `kdb/m01-p06-local-worktree-recovery`. Ein Schreiber. Vor Schreiben `git status`.
- Werkstatt (`apps/kdb-werkstatt/`) liegt auf GitHub `main` (PRs 29–35), nicht in diesem Worktree. Nicht hierher mergen.
- Dirty unpublished Pfade (Studio, PD01, Hosted-A1, Registry, Lifecycle) erhalten. `KDB_CURRENT_POINTER.md` nicht umschreiben.
- Kein Commit, Push oder Merge ohne ausdrücklichen Auftrag. Kein `--no-verify`.

## Bau- und Testbefehle (lokal, synthetisch)

```bash
python3 -m unittest tests.kdb.test_offline_authoring_workbench
python3 -m unittest tests.kdb.test_offline_protocol_load_downgrade
python3 -m unittest tests.kdb.test_offline_protocol_authoring
python3 -m unittest tests.kdb.test_offline_consumer_lifecycle_impact
```

Live-PIAC OFF. E08 HOLD. O1 LOCKED. Keine echten Mandanten- oder Personendaten in Tests.

## Produktgrenzen

K1 Inhalt und Werkstatt zuerst; Sicherheitskern eingefroren. Wiki-Befüllung läuft in der Drive-Tabelle [Mein Wiki](https://docs.google.com/spreadsheets/d/1InQMxL416ReqjBiUAk4_ipdCNbnz6KFzRKQTq85DNeE/edit), nicht in diesem Git-Baum. Katalog-Feldpflicht wartet auf PB-KDB-20261225-02 §8.
