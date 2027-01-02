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
node --experimental-strip-types --test kdb/leser/*.test.ts
```

## Skills

`skills.ts` liest `ausgabe/skills.json`: Skill suchen, Weg nach Methode, Startniveau und freien Minuten wählen, Angebot des Coaches mit seinen eigenen Methoden zusammenführen. `skills-faelle.json` enthält erfundene Testdaten, dieselben Fälle prüft `kdb/katalog/tests/test_skills.py`. Kopien in SOV und Arcava gibt es noch nicht. Beide Dateien gehören dort neben `anliegen.ts`.

`sucheIdee` nimmt einen Satz und nennt Ablauf, Skill oder beides. Sind alle Listen leer, sagt die App „kenne ich nicht“ und bietet `zur_wahl` an. Notfallworte prüft die App vorher mit `anliegen.ts`.

## Alternativen

`alternativen.ts` liest `einsatz` aus `protokolle.v1_1.json` und gibt zu Bedürfnis, Energie und Minuten höchstens drei Kennungen zurück. Eine leere Liste heißt: nichts Passendes, die App sagt das und merkt die Lücke vor. In `gesperrt` gehört alles, was die App für diesen Menschen sperrt. `betreuung` ist nur für Coaches. `alternativen-faelle.json` enthält erfundene Testdaten, dieselben Fälle prüft `kdb/katalog/tests/test_alternativen.py`.

## Eine Auskunft für alles

`auskunft.ts` ist der Einstieg für Apps: ein Satz hinein, höchstens drei Vorschläge heraus. Sie nutzt die Suchen von oben zusammen: Wege, Skills, Alternativen, Abläufe für Ideen und Programme. Eine App braucht keine eigene Vorschlagslogik.

```ts
auskunft({ anliegen, skills, protokolle, stufen, programme, artikel }, satz, { gesperrt: { 'laufen-locker': 'Passt nicht bei: schwindel' } })
```

`protokolle` ist die Liste aus `protokolle.v1_1.json`, `stufen` die Liste `eintraege` aus `stufen.json`, `programme` die ganze Datei `programme.json`. `artikel` ist die ganze Datei `artikel.json`. Ohne `programme` oder `artikel` kommt davon nichts, sonst ändert sich nichts. Je Vorschlag kommen Protokolle mit Gegenanzeige, Querbezüge (`muss`, `hilft`, `stoert`, `braucht`), Stufe, Zeit und Grund.

| `stand` | Was die App tut |
|---|---|
| `notfall` | Nur die Texte aus `notfall` zeigen, sofort |
| `treffer` | Vorschläge zeigen. `weitere` zählt, was nicht mehr passte |
| `gesperrt` | `text` und den Grund je Eintrag zeigen |
| `nicht_freigegeben` | `text` zeigen, mehr gibt es nicht |
| `unbekannt` | `text` zeigen. `zur_wahl` nur anbieten, wenn der Satz eine Idee ist |

Die App sorgt selbst für:

- **Sperren:** `gesperrt` ist Pflicht. Je Protokoll der Grund, auch für ungeprüfte aus `belege.json`. Die Auskunft prüft Gegenanzeigen nicht selbst, nur Heilkunde hält sie immer zu. Was `nur_im_weg` trägt (Luftanhalten, schnelles Atmen), kommt nie einzeln und in einem Weg, Skill oder Programm erst, wenn seine Kennung in `sicher` steht.
- **Warnungen:** `warnungen` und der `hinweis` je Protokoll gehören immer auf den Bildschirm: wann erst abklären, für wen nicht, welche späteren Übungen gesperrt sind. Steht an einem Querbezug `gesperrt`, biete ihn nicht an. Übungen aus einem gesperrten Weg, Skill oder Programm schlägt die Auskunft auch einzeln nicht vor. Ausnahme: Nennt der Satz nur ein Bedürfnis, etwa „Mir ist langweilig“, kann eine Übung daraus als Alternative kommen, wenn sie selbst nicht gesperrt ist.
- **Eigene Stichworte:** Protokolle mit `einsatz.stichworte`, etwa für einen Streit, findet die Auskunft direkt. Im Titel zählen häufige Worte nicht.
- **Art des Satzes:** Einkauf, Aufgabe, Begegnung und Tagebuch sortiert die App vorher aus. Die Auskunft hält jeden Satz für ein Anliegen oder eine Idee.
- **Kalender:** Überschneidungen, laufende Ziele und das Einfügen in eine Journey rechnet die App.

Bei Skills ist `auf` ein Startvorschlag nach Stufe und Zeit, keine beste Methode. Die anderen stehen in `methoden`. Den passenden Weg holt `waehleWeg`. `auskunft-faelle.json` enthält erfundene Testdaten, dieselben Fälle prüft `kdb/katalog/tests/test_auskunft.py`.

## Stufen

`stufen.ts` liest `ausgabe/stufen.json`. `naechster` nimmt die Lage eines Menschen (Bereiche in seiner Reihenfolge, Stand, Phase, was trägt, läuft, geschafft, abgelehnt und gesperrt ist) und gibt höchstens einen Vorschlag mit Grund zurück oder den Satz, dass nichts Passendes da ist. `empfohlenWenn` sagt, was vorher tragen sollte. Das ist ein Hinweis mit „Trotzdem starten“, nie eine Sperre.

| Die App muss selbst dafür sorgen | Grund |
|---|---|
| Höchstens ein Vorschlag je Woche, über alle Bereiche, im Wochenrückblick | Die Auskunft kennt keine Zeit |
| Phase `stabilisieren` setzen, wenn der Bereich im Alarm ist | Dann kommt nur ein offener Grundpfeiler, nichts Höheres |
| Alles Gesperrte in `gesperrt` übergeben | Die Auskunft prüft keine Gegenanzeigen |
| Den Stand eines Bereichs speichern und nie senken, Mensch und Coach dürfen ihn setzen | Erreichtes bleibt |

Wer Wege nur aus `wege.json`, `skills.json` oder `anliegen.json` liest, merkt von alldem nichts. `stufen-faelle.json` enthält erfundene Testdaten, dieselben Fälle prüft `kdb/katalog/tests/test_stufen.py`.

## Programme über Wochen

`programme.ts` beschreibt `programme.json`. Die Suche nach einem Satz läuft über `auskunft.ts`, `auf` ist dann `programm:<id>`. `nachProfil` ist der Einstieg über Sätze, in denen sich jemand wiedererkennt.

So wird daraus eine Journey: je Etappe eine Phase, je Eintrag in `protokolle` ein Schritt mit `mal_pro_woche`. `einmal: true` heißt einmal in der Etappe, nicht jede Woche. Wege sind dort schon aufgelöst. Die Journey speichert die Version des Programms. `weiter_wenn` zeigt die App als Vorschlag, sie sperrt nichts. Ist ein Protokoll für den Menschen gesperrt, gilt das für das ganze Programm.

## Wissensartikel

`artikel.ts` beschreibt `artikel.json`. Die Auskunft nennt höchstens zwei Artikel in `lesen`, neben den Vorschlägen und nie an ihrer Stelle. Passt nur ein Artikel, ist `stand` `treffer` und `vorschlaege` leer. `artikelZu` findet, was zu einem Protokoll, Weg, Programm oder Modul zu lesen ist.

Die App zeigt zu jeder Aussage die Quelle, kennzeichnet Tradition und Erfahrung und zeigt `offen` und `hinweis` immer mit. Ob etwas unter `ausprobieren` für diesen Menschen gesperrt ist, prüft sie wie bei jedem Protokoll.

## Pflanzen und Saison

`pflanzen.ts` beschreibt `pflanzen.json`. `saisonal(pflanzen, monat, region, gesperrt)` nennt, was Saison hat, was aus dem Lager kommt und was wild wächst. Die Auskunft sucht darin nicht.

- Wildes steht in `sammeln`. Zeige es nie als Einkauf und immer mit `verwechslung`, `vorsicht` und `hinweis`.
- Zeige zu jeder Angabe die Quelle. `tradition` steht nie ohne das Wort Tradition und die `grenze` der Lehre da.
- Allergien und Unverträglichkeiten kennt nur die App. Was dieser Mensch nicht essen darf, gehört in `gesperrt`.
- Eine leere Liste heißt: nichts eingetragen. Sie heißt nicht, dass dort nichts wächst.

## App-Zeit

Die KDB fragt nie selbst und verschickt nichts. Diese Zeilen sagen den Apps, woher eine Angabe kommt und wie viel Zeit sie kosten darf. Die Sekunden sind Schätzungen, gemessen wird in den Apps.

| Funktion | Woher die Angabe kommt | Fenster | Kostet | Bei Lücken |
|---|---|---|---|---|
| Skills | Haken im Plan, der Test nur am Ende einer Stufe | abends, statt einer anderen Frage | 20 Sekunden je Stufe | Stand bleibt, keine Erinnerung |
| Abläufe | Mensch spricht oder tippt eine Idee, Mittel hakt er einmal ab | abends, höchstens eine Idee je Abend | 30 Sekunden nach dem Ja | Idee ruht, keine Erinnerung |
| Auskunft | ein Satz, gesprochen oder getippt | im Moment oder abends mit dem Eingang | 10 Sekunden für den Satz | der Satz bleibt im Eingang |
| Alternativen | ein Tipp im Moment, wenn der Mensch selbst will | keins, höchstens eine Bewertung abends | 10 Sekunden | keine Nachfrage, Energie unbekannt zählt als niedrig |
| Stufen | Haken und Kalender. Die Testfrage eines Grundpfeilers nur, wenn es keine Haken gibt | ein Vorschlag im Wochenrückblick | 10 Sekunden je Woche | „trägt noch nicht“ heißt dann „keine Daten“, kein Vorwurf |
| Vorbereitung | steht am Protokoll, niemand gibt sie ein | abends, auf einer gemeinsamen Karte | 5 Sekunden zum Abhaken, das Vorbereiten selbst zählt nicht | ohne Vorhaben oder ohne Angabe keine Karte |
| Programme | Haken im Plan, `weiter_wenn` einmal am Ende einer Etappe | im Wochenrückblick, statt einer anderen Frage | 10 Sekunden je Etappe | Etappe läuft weiter, keine Erinnerung |
| Pflanzen | Monat vom Gerät, Region einmal aus dem Profil | nur wenn der Mensch nachsieht | 0 Sekunden | ohne Region gilt Deutschland |
| Artikel | keine Angabe nötig | nur wenn der Mensch lesen will | etwa 1 Minute Lesen | keine Nachfrage |
