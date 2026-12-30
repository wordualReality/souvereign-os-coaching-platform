# AGENTS.md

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


Einstieg für alle Coding-Agenten (Codex, Cursor, Claude, GPT). Projektkontext steht in CLAUDE.md; der folgende Abschnitt ist dort identisch und hat Vorrang vor älteren Regelsammlungen.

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

---

## Übergabe: so arbeitest du hier weiter (Stand 28.12.2026)

Dieser Teil ist für jedes Werkzeug und jedes Modell geschrieben, auch für kleine Modelle (Hermes, OpenCode, Cursor). Er ersetzt nichts von oben.

Reihenfolge beim Start:

1. Diese Datei ganz lesen.
2. `NAECHSTE_SCHRITTE.md` auf dem Zweig `main` lesen. Dort stehen der Stand und die Aufgaben. Die Datei gilt immer in der Fassung von `main`, auch wenn du auf einem anderen Zweig arbeitest.
3. `git status` und `git log -5` ansehen. Liegen dort Änderungen, die nicht von dir sind: nicht anfassen, nicht committen, nicht verwerfen. Dann in einem frischen Klon oder Worktree arbeiten.

### Wo was liegt

| Produkt | Ordner | Basis-Zweig für deine Arbeit | Einstieg |
|---|---|---|---|
| KDB, Katalog und Regeln | `kdb/katalog/` | `main` | `kdb/katalog/README.md` |
| KDB-Werkstatt (Browser, läuft nur lokal) | `apps/kdb-werkstatt/` | `main` | `apps/kdb-werkstatt/README.md` |
| Arcava Studio (Coach und Klient, Next.js) | `apps/studio/` | `claude/arcava-studio` | `apps/studio/README.md` auf diesem Zweig |
| Verträge, Schema, alte Skelette | `contracts/`, `database/`, `apps/web/`, `services/` | `main` | `README.md` |

Achtung: `apps/studio/` gibt es auf `main` nicht. Arcava-Arbeit beginnt immer von `claude/arcava-studio`, der Pull Request geht auch dorthin.

Zweige mit `kdb/m01-`, `feat/arc36`, `chore/fps` und `control/` sind Altbestand früherer Läufe. Nicht darauf aufbauen und ihre Pull Requests nicht zusammenführen.

### Befehle für Bau und Test

Alle Befehle laufen im Hauptordner des Repositorys, wenn nichts anderes dasteht. Sie brauchen kein Netz und keine Zugangsdaten.

KDB und Werkstatt (Zweig `main`, Python 3.12):

```bash
python3 -m pip install -r requirements-dev.txt        # einmal
python3 kdb/katalog/export.py --nur-pruefen           # Inhalte und Regeln prüfen, schreibt nichts
python3 -m unittest discover -s kdb/katalog/tests     # 115 Tests
python3 -m unittest discover -s apps/kdb-werkstatt/tests   # 36 Tests
python3 scripts/validate_repo.py                      # dazu die anderen scripts/validate_*.py, siehe .github/workflows/ci.yml
```

Wer etwas in `kdb/katalog/quelle/` ändert, führt danach `python3 kdb/katalog/export.py` aus und committet `kdb/katalog/ausgabe/` mit. Sonst meldet die CI eine veraltete Ausgabe. `ausgabe/` nie von Hand ändern.

Arcava Studio (Zweig `claude/arcava-studio`, Node ab 22.6):

```bash
cd apps/studio
npm ci                                  # einmal
npm test                                # Logiktests in tests/, ohne Browser (falls das Skript fehlt: siehe NAECHSTE_SCHRITTE.md)
npm run build && npx tsc --noEmit       # tsc ist erst nach dem Build fehlerfrei
npm start                               # http://localhost:3100, Daten in apps/studio/data/store.json (nicht im Git)
node e2e/flow.mjs ./screens             # Durchklick-Test, braucht playwright-core und ein installiertes Chrome
```

Die Durchklick-Tests in `apps/studio/e2e/` laufen nicht in der CI und haben feste Browserpfade. Ohne Chrome: weglassen und im Pull Request dazuschreiben, dass sie nicht gelaufen sind.

### Zweige und Pull Requests

- Eigener Zweig je Aufgabe mit dem Präfix deines Werkzeugs: `hermes/kurzname`, `cursor/kurzname`, `opencode/kurzname`, `claude/kurzname`.
- Nie direkt auf `main` oder `claude/arcava-studio` pushen. Immer ein Pull Request gegen den Basis-Zweig aus der Tabelle.
- `main` nimmt keine Merge-Commits an. Zusammengeführt wird per Squash.
- Du führst nie selbst zusammen. Zusammengeführt wird erst nach Durchsicht und Aydins Ja.
- Ein Schreiber je Arbeitsordner. Eine Aufgabe je Pull Request.
- Das Repository ist öffentlich. Keine privaten Angaben, keine echten Personen- oder Kundendaten, keine Schlüssel, keine Inhalte aus dem privaten Wiki. Tests benutzen erfundene Daten.

### Regeln für Aufgaben aus NAECHSTE_SCHRITTE.md

- Nimm die oberste Aufgabe, die nicht als erledigt markiert ist und für die noch kein offener Pull Request existiert.
- Ändere nur die Dateien, die in der Aufgabe stehen. Braucht es mehr, höre auf und schreibe den Grund in den Pull Request.
- Bei Aufgaben der Art "Tests ergänzen" änderst du nie den geprüften Code. Zeigt dein Test ein Verhalten, das falsch aussieht: Test so lassen, dass er das heutige Verhalten festhält, und den Verdacht im Pull Request nennen. Die Entscheidung trifft ein Mensch oder Claude.
- Keinen Test löschen, überspringen oder abschwächen, damit etwas grün wird.
- Keine neuen Pakete, keine Änderung an `package-lock.json`, an Schemas in `kdb/katalog/schema/`, an `kdb/katalog/sperren.py`, an `kdb/katalog/gesundheitsfragen.json` oder an `.github/workflows/`, wenn die Aufgabe das nicht ausdrücklich verlangt.
- Vor dem Pull Request laufen alle Befehle aus "Befehle für Bau und Test" für den betroffenen Bereich. Die Ausgabe der letzten Zeilen kommt in den Pull Request.
- Du meldest nie selbst "fertig". Fertig ist, was grüne Tests hat, als Pull Request vorliegt und abgenommen wurde.
- Im selben Pull Request hakst du die Aufgabe in `NAECHSTE_SCHRITTE.md` nicht ab. Das macht, wer abnimmt.
- Nach dem Pull Request: eine Zeile ins Return-Log, so wie es dein Betriebsauftrag vorgibt (Bereich KDB oder ARCAVA, Link zum Pull Request).

### Was hier nicht gemacht wird

Nichts veröffentlichen, kein Hosting, keine Cloud-Datenbank anlegen, kein Geld ausgeben, nichts löschen außerhalb der eigenen Änderung, keine Nachrichten an Dritte. Alles unter "Wartet auf Claude" in `NAECHSTE_SCHRITTE.md` bleibt liegen.
