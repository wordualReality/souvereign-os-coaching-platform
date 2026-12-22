# Claude / Codex Context

## PFLICHTEINSTIEG (CEO_CONTROL, gilt ab 19.12.2026)

Vor jeder Arbeit in dieser Lane lesen, in dieser Reihenfolge:

1. 71_VERFASSUNG_ARBEIT_MIT_AYDIN (Regeln für jede KI, inkl. R36: Aydin prüft keine Zwischenstände, jede Rolle prüft selbst gegen das Archiv)
2. 60_BAUPLAENE_INDEX (welcher Bauplan für welches Produkt)
3. Der eigene Bauplan aus 61 bis 68, dazu 73 Nachtrag Inventur und 73B Nachtrag Abdeckung (122 neue Fähigkeiten)
4. Für SOV, Arcava, KDB, Kompass: 75_ASSESSMENT_ONBOARDING_DESIGN v2.0 und 76_ASSESSMENT_ARCHIV (Entstehung, Datenbedarf, Zitate, Register Produkt)
5. 72_STRATEGIE_UMSETZUNG (Ablauf, Entscheidungen)

Alle Dokumente liegen in Google Drive in den Ordnern 60_BAUPLAENE und 00_ZIELREGISTER; Zugang über CEO_CONTROL.

Was dort steht, wird nie bei Aydin nachgefragt. Jedes Ergebnis wird gegen diese Quellen geprüft und mit Beleg geliefert. Jeder Return eine Zeile ins Return-Log.

---


Project B is Coach Studio + Tenant Journey Platform + Governed Commerce + Branded Client App. v1.1 supersedes v1.0 for implementation.

Critical v1.1 additions:
- Manual Client Provisioning Wizard
- Coach Assignment / Client Ownership
- Journey Templates
- Cohorts / Group Programs
- Conditional Branching Rules
- Journey Builder UX
- Client App Journey States

Use v1.1 overlay endpoints and database migration `002_project_b_journey_provisioning_hardening.sql` before implementing these flows.

---

## Pflicht-Kontext für jede Bauarbeit (ab 18.12.2026)

Gilt für jede KI, die in diesem Repo plant, baut oder schreibt (Claude, Codex, Cursor, GPT, Gemini). Vor dem ersten Schritt lesen, in dieser Reihenfolge:

1. **Doc 71 Verfassung: Arbeit mit Aydin v1.0** (Pflicht-Kontextquelle Nr. 1):
   https://docs.google.com/document/d/134cVs6TfG85_UFbIe48eqozsz51v1f_oVcdmGom7Qm8/edit
2. **Bauplan-Index 60_BAUPLAENE** (Baupläne 61 bis 68):
   https://docs.google.com/document/d/1W-UJR7dNPi8dNfFQt_guVpN6TRLFDRrIBXT6aTb_v6g/edit
3. **Doc 73 Bauplan-Nachtrag Inventur v1.0**: verbindlicher Teil der Spezifikation der Baupläne 61 bis 68. Jede Zeile mit "fehlt", "anders" oder "teilweise" ist eine Capability. Bei Widerspruch zum älteren Archiv gilt der Bauplan vom 18.12.2026.
   https://docs.google.com/document/d/1tZqDIlMM-huJHf-cW8a1jSDYYfUq9PlrDO9WOyvuNZI/edit

Kernregeln aus Doc 71 (Kurzfassung, maßgeblich ist das Doc):

- Erst lesen, dann handeln: Register, Zielregister, Bauplan, Return-Log. Was dort steht, wird nie gefragt.
- Umkehrbare Schritte entscheidet die KI selbst, nennt ihre Lesart und macht weiter. Gefragt wird nur bei Geld ausgeben, Veröffentlichen, Löschen, Nachrichten an Dritte, neuen Hosted- oder Cloud-Umgebungen, Rechtevergabe.
- Bauen vor Papier. Ein Auftrag endet in etwas Bedienbarem mit Startanleitung.
- Reuse first: bestehende Skills, Open Source, bewährte Muster nutzen.
- Erledigtes nicht wiederholen. In der eigenen Lane bleiben, fremde Bereiche und fremde Änderungen nicht anfassen.
- Nichts kürzen: Vorgaben werden erweitert, nie gekürzt. Neue Fassung statt Löschung.
- "Fertig" nur mit physischem Nachweis (Pull Request, Screenshot, Readback). Wer baut, nimmt nicht selbst ab.
- Enterprise-Tiefe und echte Architektur, kein Vibe-Coding. Jede Struktur hat ein Wofür.
- Chat kurz, Volltext einmal kanonisch in Drive oder als Pull Request. Jede Ausgabe nennt genau eine Aktion für Aydin oder "keine".
- Private Angaben gehören nie in dieses Repo, in Baupläne oder Lane-Prompts. Hier stehen nur Arbeitsregeln und Produktspezifikation.

Arbeitsweise im Repo: Zweige `claude/*` (bzw. eigener Werkzeug-Präfix), ein Schreiber je Worktree, vor Änderungen `git status` prüfen. Ergebnis jeder Bauarbeit als eine Zeile ins Return-Log.
