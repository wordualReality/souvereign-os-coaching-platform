# Arcava Studio: Architektur

Stand 30.12.2026. Beschreibt `apps/studio`. Der ältere Kern unter `apps/web`, `packages` und `database` ist ein eigener Strang.
Was gebaut sein soll, steht in [CAPABILITIES.md](CAPABILITIES.md).

## Schichten

    Browser
      app/coach/...      Coach-Bereich, Server-Komponenten
      app/k/[token]/...  Klientenansicht, Zugang nur über den Link
          |  Formulare
      app/actions.ts     alle Schreibvorgänge (Server Actions)
          |
      lib/*.ts           Regeln ohne Datenzugriff, dadurch einzeln testbar
          |
      lib/store.ts       Typen, Lesen, Schreiben, Übernahme alter Ablagen
          |
      data/store.json

- Seiten lesen über `read()`, geschrieben wird nur in `actions.ts` über `write()`.
- `write()` reiht Schreibvorgänge ein und ersetzt die Datei in einem Zug. Das gilt je Prozess, deshalb nur ein Server je Datei.
- Fast alles funktioniert als gewöhnliches Formular.

## Regeldateien

| Datei | Wofür |
|---|---|
| `einstieg.ts` | Reihenfolge der Assessment-Seiten, erster Tag aus den eigenen Antworten |
| `journey.ts` | Entwurf, Prüfung, Phasen und Schritte |
| `fortschritt.ts` | Nächste Aktion, Stand je Phase, Meilensteine |
| `zeitbudget.ts` | Minuten je Phase und Woche gegen das Budget |
| `material.ts` | Material zurückziehen, Übersicht aller Links |
| `teilen.ts` | Was der Coach vom Fortschritt sieht |
| `reflexion.ts` | Wer welche Reflexion sieht, Nachrichten zum Schritt |
| `gespraech.ts` | Seite "Zum Mitbringen" samt Schutz vor alten Fenstern, bestätigte Ziele |
| `eingabe.ts` | Zweimal getippt wird einmal gespeichert |
| `aktivitaet.ts` | Zeitleiste für den Coach |
| `risiko.ts` | Wer den Coach heute braucht |
| `katalog.ts`, `profile.ts`, `kdb/` | Fragen, Lebensbereiche, Fachrichtungen, Konstitution |
| `anliegen.ts` | Suche, Auswirkungen, Übernahme, Einkauf, Kalenderdatei. Bytegleiche Kopie aus `kdb/leser`, dort ändern und neu kopieren |
| `anfrage.ts` | Weg einer Anfrage: freigeben, streichen, auswählen, abhaken, beenden |
| `kdb/lesen.ts` | Liest den KDB-Export, prüft Prüfsumme und Freigabe |
| `youtube.ts` | Video-Kennung aus einem Link |

## Datenmodell

Die Namen folgen `database/migrations/001`, damit ein späterer Umzug auf Postgres eine Zuordnung und kein Neuentwurf ist.

- `clients` mit `access_token` (Klientenlink), `coach_profile`, `coach_notes`
- `programs` ist die neueste veröffentlichte Fassung, `journey_versions` jede veröffentlichte Fassung (wird nie geändert), `journey_drafts` höchstens ein Entwurf je Journey
- `assignments` bindet einen Klienten an eine feste Version
- `steps_nicht_geteilt` hält je Klient und Schritt den Widerruf fest (`lib/teilen.ts`). Ohne Eintrag ist der Fortschritt geteilt
- `material_zurueckgezogen` hält zurückgezogene Links fest (`lib/material.ts`). Versionen bleiben unverändert
- `step_completions` mit einem Eintrag je Zeitraum (Tag oder Woche, `lib/rhythmus.ts`), `step_reflections`, `messages` (mit `step`, wenn sie sich auf einen Schritt bezieht)
- `session_preps` mit den Zuständen `entwurf`, `geteilt`, `abgeschlossen`
- `assessments`, `onboarding_sessions` (Vorversion), `acute_protocols`, `acute_uses`
- `kdb_anfragen` mit `neu`, `freigegeben`, `uebernommen`, `beendet`, `abgelehnt`, `zurueckgezogen`. Der freigegebene Vorschlag liegt als Kopie dabei, spätere Änderungen in der KDB ändern keinen laufenden Weg
- `essen` je Klient: Gerichte je Wochentag und Mahlzeit mit Herkunft, eigene Einkäufe, Haken. `kdb_luecken` ohne Person

Kennungen von Phasen und Schritten bleiben über Versionen gleich, daran hängt der Fortschritt. Reflexion und Nachricht speichern zusätzlich den Titel des Schritts und bleiben lesbar, wenn er später entfällt.
Neue Felder sind immer optional oder bekommen in `read()` einen Standard. So bleiben alte Ablagen lesbar.

## Sichtbarkeit

| Inhalt | Standard | Coach sieht ihn |
|---|---|---|
| Reflexion | privat | nur bei `visibility = "coach"`, über `geteilteReflexionen` |
| Gesprächsseite | Entwurf | erst nach dem Übergeben, über `uebergebeneSeiten` |
| Fortschritt je Schritt (Abschluss, Bewertung) | geteilt, je Schritt widerrufbar | nur wenn geteilt, über `coachSicht`. Sonst steht dort „nicht geteilt“ |
| Zurückgezogenes Material | | der Klient bekommt weder Link noch Video, nur den Hinweis und den Grund. Klientenseiten zeigen Material nur über `Material.tsx` |
| Bereich im Assessment | geteilt, je Bereich abschaltbar | nur wenn geteilt |
| Anfrage mit Notfallworten | wird nicht gespeichert | nie, der Klient sieht sofort die Hilfe |
| Essensplan und Einkauf | privat | nie. Der Coach sieht nur Gerichte, die er selbst vorgeschlagen hat |
| Vom Coach Gestrichenes | verborgen | der Klient bekommt es nicht geschickt |
| Ziele beim Klienten | verborgen | Klient sieht sie nach Freigabe, ohne interne Felder und ohne Stufe |

**Regel für neue Coach-Seiten:** `step_reflections` und `session_preps` nie direkt lesen, immer über diese beiden Funktionen. Die Ablage selbst lädt eine Coach-Seite mit `coachSicht(await read())`, dann fehlen Abschlüsse aus nicht geteilten Schritten überall. Anteile rechnet sie mit `nurGeteilte`, sonst sähe ein nicht geteilter Schritt wie ein offener aus. `e2e/teilen.mjs` prüft das auf allen Reitern. `e2e/begleitung.mjs` prüft, dass ein privater Text in keiner Antwort an den Coach steht.
Jede Aktion des Klienten sucht den Datensatz zusätzlich über seinen Link. Eine fremde Kennung ändert nichts.
**Alte Fenster:** Das Formular "Zum Mitbringen" schickt Kennung und Stand (`updated_at`) der gezeigten Seite mit. Passt beides nicht zur gespeicherten Seite, schreibt `wendeGespraechAn` keinen Text und gibt ihn dem Klienten zurück. Nur Zurücknehmen gilt trotzdem, weil der Coach danach weniger sieht. Felder, die das Formular nicht zeigte, bleiben unverändert.

Das ist Trennung in der Anzeige, kein Zugriffsschutz. Den gibt es erst mit Anmeldung.

## Festlegungen ohne Vorgabe

Diese Punkte standen in keiner Quelle. Sie sind Lesarten von PRODUKTBAU und leicht zu ändern.

- "Mehrmals pro Woche" zählt im Zeitbudget dreimal, ein einmaliger Schritt einmal. Verglichen wird jede Phase, nicht die ganze Journey. Die Warnung sperrt nicht.
- "Mehrmals pro Woche" erinnert den Klienten, bis zwei verschiedene Tage geschafft sind. Das Zeitbudget rechnet vorsichtiger mit drei.
- Der Fortschritt je Schritt ist ohne Zutun geteilt, wie vorher auch. Ein Widerruf gilt rückwirkend und macht geteilte Reflexionen zu diesem Schritt privat. Nachrichten an den Coach bleiben.
- Der Coach erfährt, dass ein Schritt nicht geteilt ist. Sonst hielte er ihn für offen.
- "Material zurückziehen" meint den Coach, der einen Link zurückzieht. Das gilt je Link für alle Klienten und alle Versionen. Schritt und Anleitung bleiben.
- Der Coach erfährt nicht, dass es private Reflexionen gibt.
- Das Stichwort "Darüber möchte ich noch nicht sprechen" geht mit der Gesprächsseite an den Coach. Ein Hinweis am Feld sagt das.
- Der Klient sieht seine Stufe (Alarm, Stabil, Wachstum) an den Zielen nicht.
- Die Phasen der ersten Journey heißen weiter Stabilisieren, Ordnen, Wachsen.
- Die Dauer eines Wegs setzt der Coach. Start, Wochentage und Uhrzeit legt der Klient, aber nicht mehr Tage als vorgesehen.
- Was der Weg braucht, ist beim Klienten vorausgewählt. Was nur hilft, nicht.
- Heilkunde-Einträge sieht nur ein Coach mit Heilkunde-Fachrichtung.
- Gewählte Gerichte gelten sofort, weil der Essensplan keine Kalenderwochen kennt.

- Ohne Einwilligung speichert Arcava nichts. Umsehen geht trotzdem.
- Nach der Einwilligung ist keine Frage Pflicht. Der erste Tag zeigt nur, was der Klient selbst gewählt hat.

## Tests

| Was | Befehl | Braucht |
|---|---|---|
| Regeln | `npm test` | Node ab 22.6 |
| Typen und Bau | `npm run build` | |
| Durchklick | `e2e/*.mjs`, Aufruf im [README](../../apps/studio/README.md) | Chrome, je Test einen Server |

Die Durchklick-Tests überschreiben ihre Datenablage. Nie auf eigene Daten richten. Beide Testarten laufen noch nicht in der CI, dort laufen nur Vertragsprüfungen.
`npm test` lädt TypeScript direkt. Dateien, die zur Laufzeit andere Dateien ohne Endung importieren (`journey.ts`, `store.ts`), gehen dort nicht.

## Bekannte Lücken

- Widerruft ein Klient die Einwilligung, sieht der Coach frühere Antworten weiter. Nachrichten und andere Aktionen prüfen die Einwilligung nicht selbst, nur die Seiten tun es
- Anmeldung, Rechte, Hosting, Löschen von Klienten
- Gegenanzeigen-Prüfung (ARC-C55): bei Anfragen sichtbar, Schritte einer Journey haben weiter keine Verbindung zur KDB. In der echten KDB ist bisher nur ein Protokoll und kein Anliegen freigegeben
- Termine aus dem eigenen Kalender des Klienten kennt Arcava nicht
- Hinweis auf eine übergebene Gesprächsseite in der Klientenliste, Formular für den Wochenrückblick
