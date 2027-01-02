# KDB-Leser für die Apps

`anliegen.ts` führt von der Anfrage bis zum Kalender: Suche, Auswirkungen auf alle neun Areas, Übernahme nach Auswahl, Einkaufsliste, Kalenderdatei. Reine Funktionen ohne Netz und ohne Speicher.

**Das Original liegt hier.** SOV Web und Arcava haben eine bytegleiche Kopie, ihre Tests laufen gegen dieselben `faelle.json`. Geändert wird nur hier, danach beide Dateien kopieren.

| Kopie | Ort |
|---|---|
| Arcava | `apps/studio/lib/anliegen.ts`, `apps/studio/tests/anliegen-faelle.json` |
| SOV Web (Repository souvereign-os) | `apps/sov-web/lib/anliegen.ts`, `apps/sov-web/tests/anliegen-faelle.json` |
| SOV iPhone | eigene Fassung in Swift, prüft dieselben Fälle |

Die App bringt mit, was nur sie weiß: welche Protokolle gesperrt sind, den Essensplan, die Termine und die freie Zeit.

```bash
node --experimental-strip-types --test kdb/leser/anliegen.test.ts
```
