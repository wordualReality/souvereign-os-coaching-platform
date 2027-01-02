# Arcava Studio: Architektur

Stand 02.01.2027. Beschreibt `apps/studio`. Der ältere Kern unter `apps/web`, `packages` und `database` ist ein eigener Strang.
Was gebaut sein soll, steht in [CAPABILITIES.md](CAPABILITIES.md).

## Schichten

    Browser
      app/coach/...      Coach-Bereich, Server-Komponenten
      app/k/[token]/...  Klientenansicht, Zugang nur mit angemeldetem Gerät
          |  Formulare
      app/actions.ts     alle Schreibvorgänge (Server Actions)
          |
      lib/zugriff.ts     prüft die Anmeldung, gibt nur den erlaubten Ausschnitt heraus
          |
      lib/*.ts           Regeln ohne Datenzugriff, dadurch einzeln testbar
          |
      lib/store.ts       Typen, Lesen, Schreiben, Übernahme alter Ablagen
          |
      data/store.json

- Seiten lesen über `coachLies()` oder `klientLies(token)`, Aktionen schreiben über `coachSchreibt()` oder `klientSchreibt()`. `read()` und `write()` nutzt in `app/` niemand, `tests/zugriff.test.ts` prüft das.
- Die Zugriffsschicht schneidet vor dem Lesen alles Fremde heraus und mischt beim Schreiben nur den erlaubten Ausschnitt zurück, wie Zeilenrechte in einer Datenbank. Eine neue Liste mit `client_id` gehört in `JE_KLIENT` (`lib/sicht.ts`), sonst schlägt der Test an.
- `write()` reiht Schreibvorgänge ein und ersetzt die Datei in einem Zug. Das gilt je Prozess, deshalb nur ein Server je Datei.
- Fast alles funktioniert als gewöhnliches Formular.

## Regeldateien

| Datei | Wofür |
|---|---|
| `zugang.ts` | Konten, Kennwörter (scrypt), Sitzungen, Einmallinks, Sperre nach fünf Fehlversuchen |
| `sicht.ts`, `zugriff.ts` | Wer welchen Ausschnitt sieht und ändert, Haupt-Coach und Vertretung |
| `doppelt.ts` | Mögliche doppelte Klienten |
| `sovimport.ts` | Liest den Stand aus SOV, übernimmt nur aufgezählte Felder aus freigegebenen Bereichen |
| `gegenanzeige.ts` | Gleicht Gegenanzeigen von KDB-Schritten mit den Angaben des Klienten ab |
| `kdb/rueckzug.ts` | Findet Schritte und Wege, deren Quelle die KDB zurückgezogen hat |
| `verlauf.ts` | Tage je Woche und Lebensbereich |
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
| `skills.ts` | Skills und Methoden aus der KDB. Bytegleiche Kopie aus `kdb/leser`, dort ändern und neu kopieren |
| `fenster.ts`, `fensterlage.ts` | Einzige Stelle, die entscheidet, welche höchstens drei Fragen morgens und abends kommen |
| `lernen.ts` | Angebot des Coaches, Wahl des Klienten, Entwurf daraus |
| `kdb/lesen.ts` | Liest den KDB-Export, prüft Prüfsumme und Freigabe |
| `youtube.ts` | Video-Kennung aus einem Link |

## Datenmodell

Die Namen folgen `database/migrations/001`, damit ein späterer Umzug auf Postgres eine Zuordnung und kein Neuentwurf ist.

- `clients` mit `access_token` (Klientenlink), `coach_profile`, `coach_notes`
- `programs` ist die neueste veröffentlichte Fassung, `journey_versions` jede veröffentlichte Fassung (wird nie geändert), `journey_drafts` höchstens ein Entwurf je Journey
- Konten, Sitzungen und Einmallinks liegen getrennt in `<ablage ohne .json>.zugang.json`
- `betreuung` hält je Klient Haupt-Coach und Vertretung, `journey_besitzer` den Coach je Journey, `coach_profile_weitere` die Profile weiterer Coaches
- `sov_importe` je Klient höchstens ein Stand aus SOV mit Auswahl, was geteilt ist
- Ein Schritt kann `aufgabe`, `area` und `kdb` tragen. `kdb` ist eine Kopie von Kennung, Gegenanzeige, Hinweis und Prüfstand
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
| Bereich im Assessment | geteilt, je Bereich abschaltbar | nur wenn geteilt, jederzeit widerrufbar, auch alle Antworten auf einmal |
| Stand aus SOV | nicht da | nur Bereiche, die in SOV freigegeben und in Arcava angehakt sind. Alles andere wird nicht gespeichert. Widerruf wirkt beim nächsten Laden der Seite |
| Anfrage mit Notfallworten | wird nicht gespeichert | nie, der Klient sieht sofort die Hilfe |
| Essensplan und Einkauf | privat | nie. Der Coach sieht nur Gerichte, die er selbst vorgeschlagen hat |
| Vom Coach Gestrichenes | verborgen | der Klient bekommt es nicht geschickt |
| Ziele beim Klienten | verborgen | Klient sieht sie nach Freigabe, ohne interne Felder und ohne Stufe |

**Regel für neue Coach-Seiten:** `step_reflections` und `session_preps` nie direkt lesen, immer über diese beiden Funktionen. Die Ablage selbst lädt eine Coach-Seite mit `coachLies()`, das enthält `coachSicht`, dann fehlen Abschlüsse aus nicht geteilten Schritten überall. Anteile rechnet sie mit `nurGeteilte`, sonst sähe ein nicht geteilter Schritt wie ein offener aus. `e2e/teilen.mjs` prüft das auf allen Reitern. `e2e/begleitung.mjs` prüft, dass ein privater Text in keiner Antwort an den Coach steht.
Jede Aktion des Klienten sucht den Datensatz zusätzlich über seinen Link. Eine fremde Kennung ändert nichts.
**Alte Fenster:** Das Formular "Zum Mitbringen" schickt Kennung und Stand (`updated_at`) der gezeigten Seite mit. Passt beides nicht zur gespeicherten Seite, schreibt `wendeGespraechAn` keinen Text und gibt ihn dem Klienten zurück. Nur Zurücknehmen gilt trotzdem, weil der Coach danach weniger sieht. Felder, die das Formular nicht zeigte, bleiben unverändert.

Die Trennung gilt auf dem Server. Die Ablage selbst ist unverschlüsselt, wer die Datei öffnen kann, liest alles.

## Festlegungen ohne Vorgabe

Diese Punkte standen in keiner Quelle. Sie sind Lesarten von PRODUKTBAU und leicht zu ändern.

- "Mehrmals pro Woche" zählt im Zeitbudget dreimal, ein einmaliger Schritt einmal. Verglichen wird jede Phase, nicht die ganze Journey. Die Warnung sperrt nicht.
- "Mehrmals pro Woche" erinnert den Klienten, bis zwei verschiedene Tage geschafft sind. Das Zeitbudget rechnet vorsichtiger mit drei.
- Der Fortschritt je Schritt ist ohne Zutun geteilt, wie vorher auch. Ein Widerruf gilt rückwirkend und macht geteilte Reflexionen zu diesem Schritt privat. Nachrichten an den Coach bleiben.
- Der Coach erfährt, dass ein Schritt nicht geteilt ist. Sonst hielte er ihn für offen.
- "Material zurückziehen" meint den Coach, der einen Link zurückzieht. Das gilt je Link für alle Klienten und alle Versionen. Schritt und Anleitung bleiben.
- Den Anmeldelink eines Klienten könnte technisch auch der Coach öffnen. Der Klient sieht jedes angemeldete Gerät und kann es abmelden.
- Ziele, die Coach und Klient schon vereinbart haben, bleiben nach einem Widerruf der Antworten sichtbar.
- Der Import aus SOV ersetzt den Fragebogen in Arcava nicht, er steht daneben.
- Passt eine Gegenanzeige zu einer Angabe, halten Veröffentlichen, Zuweisen und Umstellen an, bis der Coach "Geprüft" bestätigt. Die App sperrt nicht und gibt nie Entwarnung: Fehlen Angaben, steht dort "nachfragen".
- Ohne Heilkunde-Fachrichtung nennt ein Treffer die Beschwerde nicht.
- Zieht die KDB eine Quelle zurück, bleibt der Schritt mit Hinweis stehen. Ist die KDB nicht erreichbar, sagt die App dazu nichts.
- Nach einem Widerruf der Einwilligung bleiben bisherige Nachrichten, vereinbarte Ziele und Journeys beim Coach sichtbar. Gelöscht wird nichts. `klientSchreibt()` lehnt jede Speicherung ab, außer sie gibt die Einwilligung oder nimmt dem Coach etwas weg. Akut zeigt die Hilfe weiter, ohne zu speichern.
- Ein Ersatz für einen KDB-Schritt kommt aus demselben Lebensbereich und bekommt eine neue Kennung, der Fortschritt des alten zählt nicht mit.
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

- Hosting, Verschlüsselung, Löschen von Klienten
- Gegenanzeigen prüft die App nur bei Schritten aus der KDB. Selbst geschriebene Schritte kennt sie nicht. In der echten KDB ist bisher nur ein Protokoll und kein Anliegen freigegeben
- Termine aus dem eigenen Kalender des Klienten kennt Arcava nicht
- Hinweis auf eine übergebene Gesprächsseite in der Klientenliste, Formular für den Wochenrückblick

## Geplant und gemacht je Woche (P22)

`lib/wochen.ts` rechnet, `lib/bild.ts` formuliert, `app/JourneyBild.tsx` zeigt. Klient und Coach benutzen dieselben Funktionen.

- `assignments[].wechsel` hält fest, welche Version ab wann galt. Ältere Ablagen bekommen den Eintrag beim Lesen: Gab es die Version beim Zuweisen schon, gilt der Zuweisungstag. Sonst ist der Tag der Umstellung unbekannt, und der Plan beginnt heute. Davor steht nur, was gemacht wurde.
- Die erreichte Phase ergibt sich aus den gespeicherten Abschlüssen und wird nicht extra abgelegt.
- Lesarten ohne Vorgabe: Der Tag der Zuweisung und der erste Tag einer Phase zählen nur als geplant, wenn der Schritt an dem Tag gemacht wurde. Ein einmaliger Schritt steht jede Woche an, bis er gemacht ist. Mehr als geplant füllt keine Lücke bei einem anderen Schritt. Ohne Zahl des Coaches gilt „mehrmals pro Woche“ als zwei Tage, wie bei der Erinnerung. Das Zeitbudget rechnet ohne Zahl weiter mit drei.
- Teilt der Klient einen Schritt nicht, rechnet der Coach nur mit den geteilten, und das Bild sagt „unvollständig“. Hängt eine Phase an einem nicht geteilten Schritt, kann auch die Zahl der geplanten Schritte abweichen. Das ist Absicht: Sonst verriete die Zahl, wann der verborgene Schritt gemacht wurde.
- Unter drei Wochen stehen Sätze statt Säulen.

## Stufen (P26)

`lib/stufen.ts` ist eine bytegleiche Kopie aus `kdb/leser`, geändert wird nur dort. `lib/stand.ts` enthält die Regeln für Arcava.

- Die Stufe steht an der Journey und nicht an einer Version. Einordnen ändert keine Schritte und braucht deshalb keine neue Version.
- `einstufungen[]` wächst nur. Der neueste Eintrag des Coaches gilt, sonst die Antwort im Assessment (`assessments[].stand`), sonst ist der Stand offen.
- Der Klient bekommt `einstufungen` nur beim Lesen und ohne `grund` und `von`. Er sieht dazu freundliche Worte aus `KLIENT_WORTE` in `lib/stand.ts`. Teilt er einen Bereich nicht, fehlt dem Coach die Antwort dazu.
- Offene Grundpfeiler kommen aus `stufen.json`, nur freigegebene. Ein Grundpfeiler trägt, wenn der Klient es sagt, wenn er an genug Tagen gemacht wurde oder wenn der Stand schon bei Vertiefung liegt. Ohne Grundpfeiler in der KDB vergleicht der Hinweis nur die Stufen.
- Der Lebensbereich einer Journey ergibt sich aus ihren Schritten.
- Fehlt `stufen.json` im Export, läuft alles ohne diese Angaben weiter.

## Messwerte, Rückblick und Wetter (P14)

- `messgroessen[]` und `messwerte[]` trägt nur der Klient ein. `lib/sicht.ts` gibt dem Coach eine Messgröße samt Werten erst nach der Freigabe. Dass es weitere gibt, erfährt er nicht.
- Ein Bestwert steht nie in der Ablage. `bestwerte()` rechnet ihn aus den Werten, deshalb stimmt er nach jeder Korrektur. Der erste Wert ist noch kein Bestwert.
- Atem anhalten bekommt keine Wertung, auch wenn der Klient „mehr ist besser“ wählt.
- `lib/rueckblick.ts` rechnet für Klient und Coach gleich. Die Anpassung kommt aus „zu viel“ oder aus einem Schritt, der in einer vollen Woche unter der Hälfte blieb. Es gibt höchstens eine.
- Erreicht ist ein Meilenstein an dem Tag, an dem genug Schritte der heutigen Version einmal gemacht waren.
- `lib/draussen.ts` tauscht nur zwischen Schritten, die in derselben Journey gerade dran sind. Alarm und Gegenanzeigen gehen vor, dann die freie Zeit, dann das Wetter. Gutes Wetter holt einen Schritt nur nach vorn, wenn der Klient Zeit angibt.
- Der Coach gibt am Schritt an, ob er draußen oder drinnen stattfindet. Ohne Angabe tauscht das Wetter nichts.
- `lib/himmel.ts` kennt rund 100 Städte mit gerundeten Koordinaten und rechnet Sonne und Mond selbst. Ein unbekannter Ort bleibt ohne Wetter.
- `freie_zeit[]` sieht nur der Klient.

## Methodenangebot (P17)

- Das Angebot liegt in `coach_profile.lernen`: angeschaltete KDB-Methoden je Skill, eigene Methoden, eigene Themen. Das freie Textfeld `methoden` bleibt daneben bestehen. Entwürfe und Ideen gehören nicht dorthin, weil das Profil in der Klientensicht liegt.
- `lernwahlen[]` hält je Klient eine Kopie der angebotenen Karten. Ändert der Coach sein Angebot, bleibt eine offene Wahl, wie sie war.
- Eine angehakte Methode ist festgelegt, mehrere stehen zur Wahl. Wechseln geht, bis der Entwurf angelegt ist. Die Startstufe gehört zum Skill und bleibt beim Wechsel.
- `kdb/lesen.ts` nimmt eine Methode nur auf, wenn der Skill und alle Protokolle ihrer Techniken frei sind. Beim Anlegen des Entwurfs wird das noch einmal geprüft.
- Der Entwurf hat eine Phase je Stufe ab der Startstufe, der Test der Stufe ist ihr Ziel. Eine eigene Methode ergibt eine Phase mit einem Schritt. Zugewiesen wird nur vom Coach, mit der üblichen Prüfung der Gegenanzeigen.
- `sucheLernen` ist der einzige Weg zur Skillsuche. Sie prüft zuerst die Notfallworte aus `anliegen.ts`, ein Test sperrt direkte Aufrufe von `sucheSkill` und `sucheIdee`.
- Eigene Methoden prüft die App nicht fachlich. Sie erkennt nur angehaltenen Atem und zeigt dann einen Hinweis.

## Kurze Fenster (P32 Punkt 1)

- Jede Funktion meldet ihre Frage in `QUELLEN` (`lib/fenster.ts`) mit Rang, Fenster und Sichtbarkeit an. Keine Seite fragt selbst. Krisenhilfe, Gegenanzeigen und Sicherheitsfragen laufen nicht hier durch.
- Rang, wenn es eng wird: Vorbereitung, was heute getan wurde, Zustand, Fragen vom Coach, Gründe und Bewertungen. Vorbereitung meldet sich mit P29 an, das Bedürfnis mit P20.
- Beantwortetes und Übergangenes zählt ins Budget. Deshalb rückt nie eine vierte Frage nach.
- Was heute dran war, ist eine einzige Frage, auch bei drei Journeys. Sie hakt dieselben Schritte und Termine ab wie die Startseite.
- `fenster_antworten[]`: Der Coach bekommt nur Antworten auf seine eigenen Fragen. Übergangenes und `fenster_wahl[]` bekommt er nicht, sonst ließe sich ablesen, wann jemand die App öffnet.
- Freie Antworten laufen zuerst durch die Notfallworte. Trifft eines, steht Hilfe da und nichts wird gespeichert. Bei „Gar nicht gut“ stehen Akut, Telefonseelsorge und 112 sofort da. Der Coach erfährt es nicht, das sagt die Seite dazu.
- Die eigene Frage zu einem festen Moment steht bisher nur in der App. Als Meldung kommt sie mit Punkt 2.

## Reize und Gewohnheiten (P20, mit P26 Punkt 4)

- `lib/reize.ts` hält den Ablauf, `lib/reizbild.ts` die Auswertung, `lib/reizlage.ts` holt die Angaben dazu. Die Rangfolge der Alternativen kommt unverändert aus `kdb/leser/alternativen.ts`.
- Der Körpercheck bestimmt die Auswahl, das gewählte Bedürfnis bleibt am Eintrag. „Müde“ zählt als wenig Energie. Übungen mit Luftanhalten erscheinen in diesem Ablauf nie.
- Beim Klienten sperrt auch eine nicht belegte Gegenanzeige. Der Coach sieht den Vorschlag mit dem Hinweis, dass der Beleg fehlt.
- Alkohol, Medikamente und Drogen: kein Vorschlag, sondern Hilfe-Nummern. Beim Coach wird daraus eine Abgabe. Die Nummern wurden am 02.01.2027 auf bioeg.de geprüft.
- `reize[]` ist privat, bis `geteilt` gesetzt ist. Notizen brauchen `notiz_geteilt`. Ein Widerruf der Einwilligung nimmt alles aus der Coachsicht. `reiz_wahl[]` sieht nur der Klient, `betreuung_entscheidungen[]` nur der Coach.
- Ein Muster gilt ab drei Fällen und nennt immer die Anzahl. Tageszeiten: ab 4, 11, 17 und 22 Uhr in der Zone des Klienten. Flussbild ab 20 Einträgen und ab Tablettbreite, sonst Balken.
- Höchstens drei Vorschläge, einer davon aus den Stufen, dieser höchstens einmal je Woche. „Außerhalb deines Angebots“ heißt: weder in einer eigenen Journey noch in einer angebotenen Methode.
- Fehlt der KDB etwas, merkt es nur der Coach vor, ohne Bezug zum Klienten.
- Denkschleifen trägt man nur im Rückblick ein. Die App unterbricht dabei nicht.

## Notfallworte vor freiem Text

- `notfallIn` in `lib/kdb/erst.ts` steht vor jedem Speichern von freiem Text, auf den die App antwortet. Es nutzt die Liste aus `anliegen.ts` und geht auch ohne erreichbare KDB.
- Nachricht, Reflexion und Gesprächsseite werden trotzdem gespeichert, denn sie richten sich an den Coach oder sind eigene Notizen. Die Hilfe steht zusätzlich sofort da, und `krise` am Eintrag löst beim Coach den Krisenhinweis aus, sobald er den Text sehen darf. Aus privaten Texten erfährt er nichts.
- `tests/notfall.test.ts` schickt alle Sätze aus `notfall-faelle.json` durch diesen Weg und durch die Skillsuche. Liste und Regeln kommen unverändert aus Pull Request 43.

## Überblick für Coaches und Stand in Worten (P23, P26 Punkt 5 und 6)

- `lib/lage.ts` rechnet, `lib/ueberblick.ts` holt die Angaben dazu, `app/Lage.tsx` zeigt. Überblick und Druckseite nutzen dieselben Funktionen. Gezählt wird nur Geteiltes, und das steht dabei.
- Lesarten ohne Vorgabe: Das letzte Gespräch ist die letzte abgeschlossene Gesprächsseite vor heute, sonst gelten 14 Tage. Verglichen wird mit einer gleich langen Zeit davor, und nur, wenn die Begleitung da schon lief. „Was hilft“ beginnt bei drei Bewertungen und behauptet keine Ursache. Zahlen über mehrere Klienten stehen erst ab drei aktiven Klienten da, in der Reihenfolge des Alphabets.
- Wie es dem Klienten ging, sieht nur er selbst.
- `stand_einwaende[]` hält „Das sehe ich anders“. Der Einwand ist erledigt, wenn der Coach ihn gesehen hat oder neu einstuft. Er zählt nicht als dringend.

## Vorbereitung, Wenn-dann-Satz und Muster (P29 Punkte 1, 3 und 4)

- `lib/vorbereitung.ts`: `vorbereitung` und `wenn_dann` stehen am Schritt und damit in der Journey-Version. Das Format ist das der KDB. Die Frage am Vorabend ist in `QUELLEN` von `lib/fenster.ts` angemeldet und hat dort den ersten Rang.
- `schritt_anpassungen[]` und `vorbereitet[]` sieht nur der Klient. Die Fassung des Coaches bleibt unverändert.
- Lesarten ohne Vorgabe: Nur tägliche Schritte haben einen festen Tag. Andere stehen am Vorabend da, solange sie diese Woche offen sind. Vorbereitetes gilt, bis der Schritt an einem späteren Tag gemacht ist. Ein Schritt mit treffender Gegenanzeige wird nicht vorbereitet.
- `lib/muster.ts` rechnet über acht Wochen, nur mit den Daten des Klienten. Ausfallen kann nur, was einen festen Tag hatte: tägliche Schritte und übernommene Termine.
- Ein Muster braucht drei Ausfälle mit dem anderen Vorhaben, mindestens jedes zweite Mal und 40 Prozentpunkte Abstand zu mindestens drei anderen Tagen. Tage ohne jede Spur zählen nicht. Dass nur eines der beiden Vorhaben eingetragen ist, belegt einen Vergleichstag nicht, sonst entstünden Scheinmuster.
- `muster[]` hält die Antwort des Klienten mit den Zahlen von damals. Der Coach bekommt die Zeile nur mit `geteilt`, nie nach einem Widerruf, und nicht, wenn einer der beiden Schritte nicht geteilt ist.

## Ruhige Meldungen und Wochenübersicht (P32 Punkte 2 bis 5)

- `lib/meldung.ts` entscheidet als einzige Stelle, ob, wann und mit welchen Worten sich die App meldet. `tests/meldung.test.ts` spielt 30 Tage mit vollen und leeren Daten durch: höchstens eine gesammelte Meldung und die eigene Erinnerung, nachts keine, keine erwähnt Fehlendes.
- Der Versand ist offen. Heute steht die Meldung auf der Startseite des Klienten. Vorschlag: zuerst E-Mail, weil sie auf jedem Gerät ankommt, ohne dass der Klient die App auf den Startbildschirm legt. Beides braucht einen Dienst und damit eine Freigabe. Ein Versand ruft `meldungFuer` auf und trägt danach den Vermerk `meldung` in `fenster_antworten` ein.
- Die Wahl steht in `fenster_wahl[].meldung`. Ohne eigene Wahl gelten Ton und Tageszeit aus dem Einstieg, soweit sie vorliegen, sonst sanft und 18 Uhr.
- Lesarten ohne Vorgabe: Nachts heißt 22 bis 7 Uhr, auch für die eigene Erinnerung. „Lieber selbst“ meldet nur eine Nachricht vom Coach. Ist das Fenster erledigt, entfällt die Meldung auch dann, wenn der Coach geschrieben hat, denn der Klient war gerade da. Eine Pause sind sieben Tage ohne Eintrag.
- `gruendeHeute` in `lib/risiko.ts` nennt nur Dringendes: Krisenhinweis, ungesehene oder gehäufte Akut-Nutzung, Gespräch am selben Tag. Ein Krisenhinweis bleibt, bis der Coach „Ich habe mich gemeldet“ tippt. Eine Antwort allein nimmt ihn nicht weg.
- `lib/auffaellig.ts` füllt „Diese Woche“: je Klient ein Satz und ein Vorschlag, der wichtigste Punkt zuerst. Alle anderen stehen gesammelt unter „Läuft“, „Keine Daten“ oder „Erledigt“. `woche_erledigt[]` gehört nur dem Coach.
- Lesarten ohne Vorgabe: Ein erledigter Punkt kommt wieder, wenn etwas Neues dazukommt, bei ausbleibenden Daten nach sieben Tagen. Ein Abbruch fällt früh auf, wenn in der letzten vollen Woche anteilig höchstens halb so viel eingetragen ist wie in der davor und dort mindestens drei Mal.
- Gesprochen wird über das Mikrofon der Handytastatur. Ein Test sperrt Spracherkennung und Mikrofonzugriff im Code.
