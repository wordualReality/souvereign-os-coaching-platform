# Nächste Schritte

Stand 28.12.2026. Diese Datei gilt in der Fassung von `main`. Vorher `AGENTS.md` lesen, dort stehen Regeln, Befehle und Zweige.

## Stand in fünf Sätzen

1. Auf `main` liegt die KDB: Katalog, Regeln, Sperren und Export in `kdb/katalog/`, dazu die KDB-Werkstatt in `apps/kdb-werkstatt/`, mit 115 und 36 grünen Tests und CI.
2. Die KDB enthält sechs Entwürfe und keinen freigegebenen Eintrag, der Export in `kdb/katalog/ausgabe/` ist deshalb inhaltlich leer.
3. Befüllt wird das Wissen zurzeit außerhalb dieses Repositorys als privates Wiki; die Prüfschicht der Werkstatt wird erst wieder ausgebaut, wenn Programme für Kunden entstehen.
4. Arcava Studio (Coach legt Klient und Journey an, Klient arbeitet über seinen Link) liegt nur auf dem Zweig `claude/arcava-studio` in `apps/studio/`, läuft lokal und hat Durchklick-Tests, aber fast keine Logiktests.
5. Offen ist ein Entwurfs-Pull-Request für Arcava (Nummer 32, tägliche Schritte wieder abhaken), der auf Aydins Entscheidung wartet und nicht angefasst wird.

## Zehn kleine Aufgaben

Jede Aufgabe: höchstens eine Stunde, eigener Zweig, ein Pull Request, keine echten Daten. Reihenfolge von oben nach unten. Wer abnimmt, setzt das Kästchen.

### Bereich KDB, Basis-Zweig `main`

- [ ] **1. Tests für die Hilfsfunktionen in `bestand.py`**
  - Dateien: neu `kdb/katalog/tests/test_bestand.py`. `kdb/katalog/bestand.py` nur lesen.
  - Test: `lade` lehnt eine JSON-Datei mit doppeltem Feldnamen mit `Pruefung` ab und ebenso eine fehlende Datei; `pruefsumme` ist für gleiche Daten in anderer Feldreihenfolge gleich; `doppelte` nennt jeden doppelten Wert genau einmal; `ort_fehler` meldet unbekannte Area, unbekanntes Modul und Modul in falscher Area, und gibt bei richtigem Paar eine leere Liste; `pruefe_katalog` meldet einen doppelten Schlüssel. Als Katalog `kdb/katalog/quelle/katalog.json` laden und für Fehlerfälle eine Kopie im Speicher verändern.
  - Fertig, wenn: `python3 -m unittest discover -s kdb/katalog/tests` grün ist und mindestens acht neue Tests zählt, ohne Änderung an `bestand.py`.

- [ ] **2. Tests für die Hilfsfunktionen in `regeln.py`**
  - Dateien: `kdb/katalog/tests/test_regeln.py` ergänzen. `kdb/katalog/regeln.py` nur lesen.
  - Test: `kennung_gueltig`, `ist_ki_name`, `anzahl_saetze`, `ohne_abkuerzungspunkte` und `sichtbar` haben heute keinen eigenen Test. Je Funktion mindestens zwei Fälle, die gelten, und zwei, die nicht gelten. Die Erwartung kommt aus dem Code und seinen Kommentaren.
  - Fertig, wenn: die Tests grün sind, mindestens zehn neue Tests dazukommen und kein bestehender Test verändert wurde.

- [ ] **3. Haupt-README auf den heutigen Stand bringen**
  - Dateien: `README.md` im Hauptordner.
  - Inhalt: Oben einen Abschnitt "Was heute hier läuft" ergänzen, mit je einem Satz und Link zu `AGENTS.md`, `NAECHSTE_SCHRITTE.md`, `kdb/katalog/README.md`, `apps/kdb-werkstatt/README.md` und dem Hinweis, dass Arcava Studio auf dem Zweig `claude/arcava-studio` liegt. Der alte Text bleibt darunter stehen, mit der Überschrift "Ursprung (Juni 2026)". Nichts löschen.
  - Test: `python3 scripts/validate_repo.py` bleibt grün.
  - Fertig, wenn: alle Links im neuen Abschnitt auf vorhandene Dateien zeigen.

- [ ] **4. Python-Version in den Anleitungen einheitlich machen**
  - Dateien: `apps/kdb-werkstatt/README.md` (sagt "ab 3.10"), `kdb/katalog/README.md` (sagt "3.12").
  - Inhalt: Die CI nutzt 3.12 (`.github/workflows/ci.yml`). Beide Anleitungen nennen danach "Python 3.12, getestet in der CI". Die CI-Datei nicht ändern.
  - Test: beide Testbefehle aus `AGENTS.md` grün.
  - Fertig, wenn: `grep -rn "3\.10" apps/kdb-werkstatt kdb/katalog` nichts mehr findet.

### Bereich Arcava, Basis-Zweig `claude/arcava-studio`

Muster für alle Logiktests: `apps/studio/tests/youtube.test.ts` und das Skript `npm test` in `apps/studio/package.json`. Fehlen beide auf `claude/arcava-studio` noch, liegen sie im Zweig `claude/project-thread-amhmor-arcava`; dann zuerst dessen Pull Request abwarten oder von diesem Zweig starten. Getestet wird nur, was zur Laufzeit nichts ohne Dateiendung importiert. `lib/journey.ts` und `lib/store.ts` gehören deshalb nicht dazu.

- [ ] **5. Logiktests für das Coach-Dashboard, Teil 1**
  - Dateien: neu `apps/studio/tests/risiko.test.ts`. `apps/studio/lib/risiko.ts` nur lesen.
  - Test: `leseFilter` (erlaubter Wert, unbekannter Wert, Liste, leer), `ganzeTageSeit` (heute, vor genau sieben Tagen, Datum in der Zukunft gibt 0, kaputtes Datum gibt 0), `letzteAktivitaetIso` (jüngste Aktivität gewinnt; ohne Aktivität das früheste Zuweisungsdatum; ohne Zuweisung `null`). Feste Daten als `new Date("2026-12-01T10:00:00Z")`, nie die echte Uhr.
  - Fertig, wenn: `cd apps/studio && npm test` grün ist und mindestens neun neue Tests zählt.

- [ ] **6. Logiktests für das Coach-Dashboard, Teil 2**
  - Dateien: `apps/studio/tests/risiko.test.ts` ergänzen (oder neu `risiko-gruende.test.ts`).
  - Test: `hatOffeneSchritte` (zählt die Version der Zuweisung, nicht die neueste), `letzteBewerteteSchritte` (nur die letzten drei mit Bewertung), `akutImFenster` (Grenze sieben Tage), `brauchtDichHeute` und `passtFilter` je mit einem Klienten, der passt, und einem, der nicht passt. Die Schwellen stehen als Konstanten oben in `lib/risiko.ts`; im Test die Konstanten benutzen, nicht die Zahlen abschreiben.
  - Fertig, wenn: `npm test` grün ist und mindestens acht neue Tests zählt.

- [ ] **7. Logiktests für den Fortschritt der Klienten**
  - Dateien: neu `apps/studio/tests/fortschritt.test.ts`. `apps/studio/lib/fortschritt.ts` nur lesen.
  - Test: `anteilErledigt` (0 Schritte gibt 0, gerundet), `meilensteineFuer` (24, 25, 100), `hatGliederung` (altes Programm mit einer Phase "Phase 1" ohne Ziel gibt `false`), `phasenFuer` (genau eine Phase steht auf "jetzt"), `naechsteAktion` (erster offener Schritt; alles erledigt gibt `null`).
  - Fertig, wenn: `npm test` grün ist und mindestens acht neue Tests zählt.

- [ ] **8. Logiktests für Konstitution und Guna-Vorschlag**
  - Dateien: neu `apps/studio/tests/konstitution.test.ts`. `apps/studio/lib/kdb/konstitution.ts` und `apps/studio/lib/katalog.ts` nur lesen.
  - Test: `prakritiAuswerten` mit weniger als zehn Antworten gibt `typ ""` und `sicher false`; mit zehn gleichen Antworten den einen Typ; mit zwei starken Doshas den Doppelnamen. `vikritiAuswerten`: erhöht ab Mittelwert 2. `gunaVorschlag`: je ein Fall für Rajas, Tamas, Sattva und "kein Vorschlag", dazu `null` als Feld.
  - Nicht prüfen: den Fall "alle drei Doshas ab 30 Prozent". Dort steht ein Verdacht unter "Wartet auf Claude".
  - Fertig, wenn: `npm test` grün ist und mindestens acht neue Tests zählt.

- [ ] **9. Logiktests für Coach-Profil und Profil-Vorschlag**
  - Dateien: neu `apps/studio/tests/profile.test.ts`. `apps/studio/lib/profile.ts` nur lesen.
  - Test: `familienFuer([])` enthält "Akut" und "Grundrhythmus"; `darfHeilkunde` ist nur mit einer Fachrichtung wahr, die in `FACHRICHTUNGEN` `heilkunde` trägt; `fachFragenFuer` lässt ohne diese Zulassung jede Frage mit `heilkunde` weg; `zielgruppenFuer` hängt gespeicherte Werte ohne Doppelte an; `profilVorschlag` erkennt aus erfundenen Sätzen Schicht, Kinder, Bildschirm und Trennung.
  - Fertig, wenn: `npm test` grün ist und mindestens acht neue Tests zählt.

- [ ] **10. Browserpfad der Durchklick-Tests einstellbar machen**
  - Dateien: `apps/studio/e2e/flow.mjs`, `apps/studio/e2e/dashboard.mjs`, `apps/studio/e2e/fortschritt.mjs`, dazu ein Satz in `apps/studio/README.md`.
  - Inhalt: Alle drei haben einen festen Pfad zu Chrome. `apps/studio/e2e/journey.mjs` liest schon `process.env.CHROME_PATH` mit Rückfall auf den festen Pfad. Genau dieses Muster in die drei Dateien übernehmen, den jeweiligen heutigen Pfad als Rückfall behalten.
  - Test: `node --check` für jede der drei Dateien. Wo Chrome vorhanden ist, zusätzlich `CHROME_PATH=... node e2e/flow.mjs /tmp/screens` gegen den laufenden Server auf Port 3100.
  - Fertig, wenn: `grep -n "executablePath" apps/studio/e2e/*.mjs` in jeder Zeile `process.env.CHROME_PATH` zeigt.

## Wartet auf Claude

Diese Aufgaben sind zu groß, berühren Sicherheit oder brauchen eine Entscheidung. Kleine Modelle fassen sie nicht an.

- **Arcava Studio nach `main` bringen.** `claude/arcava-studio` zweigt von einem alten Stand ab (226 Dateien Unterschied). Der Probelauf am 28.12.2026 zeigt einen Konflikt in `.github/workflows/ci.yml`. Danach Logiktests und Build von `apps/studio` in die CI aufnehmen. Braucht Aydins Ja.
- **Pull Request 32** (tägliche Schritte wieder abhaken, Entwurf speichert sich selbst): abgenommen, Aydin wählte am 22.12.2026 "Noch warten". Nicht zusammenführen und nicht nachfragen, bis er sich meldet.
- **Verdacht in `prakritiAuswerten`** (`apps/studio/lib/kdb/konstitution.ts`): Der Typ "Tridosha" für drei Doshas ab 30 Prozent kann nie entstehen, weil die Liste vorher auf zwei Einträge gekürzt wird. Fachliche Entscheidung, dann Korrektur mit Test.
- **`lib/journey.ts` und `lib/store.ts` testbar machen** (Importe ohne Dateiendung, Dateizugriff), danach Tests für `pruefeJourney`, `linkArt`, `normalisiereJourneys`, `schritteFuer`.
- **Anmeldung für Arcava.** Der Coach-Bereich ist offen, der Klient kommt über einen geheimen Link. Vor jedem Betrieb außerhalb des eigenen Rechners: Anmeldung, Rechte, Umstellung von der Datei `store.json` auf Postgres nach `database/migrations/`.
- **Arcava, noch ohne Auftrag:** Gegenanzeigen-Prüfung (ARC-C55), Reflexion (ARC-C25), Tracking-Module (ARC-C27), Assessment in kleineren Schritten, Anbindung echter KDB-Protokolle statt der Kennung `kdb_ref`.
- **KDB: Weg vom privaten Wiki in den Export.** Felder und Struktur des Wikis sind breiter als das Schema hier. Die Ressourcen-Datei für Videos (KDB-C07) gibt es als `ressourcen.v1`, die Liste ist noch leer. Es fehlen die Abbildung in `protokolle.v1_1`, die Freigabe von Videos in der Werkstatt und die Pflichtfelder Phase, Tageszeit, Ort, Ausstattung (KDB-C28). Schemaänderung, also Claude.
- **KDB: neue Entwürfe nach `docs/kdb/RECHERCHE.md`** (zuerst Wochenrückblick und Postfach-Routine). Braucht verlässliches Lesen von Quellen mit wörtlicher Fundstelle. Kleine Modelle erfinden hier Zitate, deshalb nicht freigegeben.
- **KDB: Freigaben.** Kein Eintrag ist freigegeben. Heikle Bereiche brauchen eine Fachperson und eine zweite Person. Im Fokusblock sind drei Angaben noch von einem Menschen gegen die Quelle zu lesen.
- **Sperren und Gesundheitsfragen** (`kdb/katalog/sperren.py`, `gesundheitsfragen.json`): Änderungen nur zusammen mit der SOV-App und mit Abnahme.

## Altbestand, nicht anfassen

Offene Entwurfs-Pull-Requests 3, 5, 6, 7, 9, 12, 13, 15, 17, 20, 21, 22 stammen aus früheren Läufen (Juli bis November 2026) und bauen teils aufeinander auf. Sie gehören nicht zur heutigen Linie. Pull Request 24 trägt den Pflichteinstieg in `AGENTS.md` und `CLAUDE.md` nach; der Teil für `AGENTS.md` ist seit dieser Fassung auf `main` enthalten. Auf dem Entwicklungsrechner liegt zu zwei dieser alten Zweige noch Arbeit, die nicht hochgeladen ist. Ob sie gesichert oder verworfen wird, entscheidet Aydin.
