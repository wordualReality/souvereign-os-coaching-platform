# KDB Katalog und Protokolle

Geprüfte Dateien, die SOV, Arcava und Kompass gleich lesen:

| Datei in `ausgabe/` | Inhalt |
|---|---|
| `katalog.json` | Areas, Domains, Module. Seit Version 1.1.0 je Domain das Feld `heikel`, seit 1.2.0 freiwillig `subdomains` |
| `protokolle.json` | Protokolle in der Form `protokolle.v1`, unverändert seit PR 25 |
| `protokolle.v1_1.json` | Dieselben Protokolle mit Evidenz, Quellen, Fundstellen und Freigaben |
| `baeume.json` | Fähigkeitsbäume je Ziel mit Meilensteinen und Cross-Referenzen, Form `baeume.v1` |
| `belege.json` | Sperren je Protokoll aus geprüften Gegenanzeigen, Form `belege.v1` |
| `ressourcen.json` | Videos, Bücher, Kurse und Seiten als Verweis, Form `ressourcen.v1` (KDB-C07) |
| `anliegen.json` | Anfragen in eigenen Worten: Erklärung, Wege und Auswirkungen auf alle neun Areas, Form `anliegen.v1` (KDB-C29) |
| `wege.json` | Dieselben Wege für Notion, Form `wege.v1`: je Weg neun Antworten und jeder Tag einzeln |
| `skills.json` | Skills mit Methoden zum Vergleichen und je Wahl ein fertiger Weg, dazu Abläufe für Ideen, Form `skills.v1` |
| `stufen.json` | Stufe je Protokoll, Weg und Methode, Grundpfeiler je Lebensbereich, Form `stufen.v1` |
| `programme.json` | Programme über Wochen aus vorhandenen Protokollen und Wegen, Vorlage für eine Journey, Form `programme.v1` (KDB-C05) |
| `artikel.json` | Wissensartikel je Modul, mit Quelle je Aussage, Form `artikel.v1` (KDB-C06) |
| `pflanzen.json` | Pflanzen mit Saison je Region, Verwechslung, Fundort und Zubereitung, dazu Lehren aus Ayurveda und TCM, Form `pflanzen.v1` (KDB-C30) |
| `manifest.json` | Version und SHA-256 je Datei |

Wer schon `protokolle.json` oder `protokolle.v1_1.json` liest, muss nichts ändern. `baeume.json` und `belege.json` sind zusätzliche Dateien. Die letzte Stelle der Version steigt mit jeder Freigabe und jedem Rückzug.

Bedient wird das im Browser: [KDB-Werkstatt](../../apps/kdb-werkstatt/README.md). Entwürfe schreibt Claude nach der [Recherche-Anleitung](../../docs/kdb/RECHERCHE.md).

## Start

Python 3.12, vom Hauptordner des Repositories:

```bash
python3 -m pip install -r requirements-dev.txt
python3 kdb/katalog/export.py
python3 -m unittest discover -s kdb/katalog/tests
```

`export.py --nur-pruefen` prüft, ohne zu schreiben.

Geändert wird nur in `quelle/`. `ausgabe/` entsteht immer durch `export.py`. Schlägt eine Prüfung fehl, bleibt die alte Ausgabe stehen.

Entwürfe fehlen in der Ausgabe. Zum Testen: `python3 kdb/katalog/export.py --mit-entwuerfen --ausgabe /tmp/kdb-test`. Zurückgezogene Protokolle bleiben mit ihrem Status in der Ausgabe, damit SOV und Arcava sie ausblenden können. Ihre Version bleibt gleich, nur die Version der Datei steigt. Leser müssen deshalb auf `status` achten.

## Aufbau von `quelle/`

| Ort | Wofür |
|---|---|
| `katalog.json` | Taxonomie |
| `protokolle.json` | Einträge im Schema v1, nur Entwürfe. Freigegeben wird im Schema v1.1 mit Quellen und Fundstellen |
| `themen.json`, `quellen.json` | Themenliste und Quellensammlung der Werkstatt |
| `entwuerfe/ID.json` | Der eine offene Entwurf je Protokoll, Schema v1.1. Hier schreibt auch der Recherche-Lauf |
| `revisionen/ID/0001.json` | Feste Stände, werden nie geändert. Der letzte freigegebene geht in den Export |
| `baeume/entwuerfe/ID.json` | Offener Entwurf eines Fähigkeitsbaums, ein Baum je Datei, ohne Freigaben |
| `baeume/revisionen/`, `baeume/fachfreigaben/` | Feste Stände und Fachfreigaben, schreibt nur die Werkstatt |
| `sperren/ID/0001.json` | Prüfungen der Gegenanzeigen, werden nie geändert, schreibt nur die Werkstatt |
| `ressourcen.json` | Videos, Bücher, Kurse und Seiten |
| `anliegen.json` | Anliegen mit Wegen, dazu Notfallworte |
| `stichproben/` | Welche Einträge bei einer Sammelfreigabe gelesen wurden |

Die Regeln stehen in `regeln.py`. Heikel sind 14 von 27 Domains. Dort und bei `heilkunde_bezug` braucht `geprueft` eine Fachfreigabe durch eine zweite Person, und der Hinweis enthält den Beratungssatz. Ohne Modul gilt ein Eintrag als heikel, sobald seine Area eine heikle Domain hat.

## Wege für Notion

`wege.json` rechnet die Wege aus, weil Notion keine Regeln wie „dreimal pro Woche“ auflöst. Richtung ist nur KDB nach Notion. Die Rechnung steht in `tagesplan.py` und ergibt dieselben Tage wie SOV und Arcava, das prüft ein Test.

| Teil | Inhalt |
|---|---|
| `minuten_pro_woche`, `minuten_einmalig` | Zeit für die Protokolle je Woche und für nötige Aufgaben, ohne freiwillige Zugaben |
| `mittel` | Was der Weg braucht, jede Sache einmal: `id`, `titel`, `art` (16 Arten, Vorschlag, siehe Schema), `domains` (aus den 27, wofür der Weg sie braucht, nicht alles, wozu sie sonst noch taugt), `areas` (daraus abgeleitet), `pflicht`, `ersatz` |
| `gewohnheiten` | Zum Abhaken: `titel`, `rhythmus` (`täglich`, `mehrmals pro Woche`, `wöchentlich`), `mal_pro_woche`, `zaehlt_wenn` (zählt als erledigt, wenn) und die `aenderung`, zu der sie gehört. Jedes Protokoll des Wegs hat mindestens eine |
| `protokolle` | Die Anleitung zu jedem Protokoll des Wegs, jedes einmal: `schritte` in Reihenfolge (`nr`, `text`), `dauer_min`, `voraussetzung` und die `aenderungen`, zu denen es gehört. `gegenanzeige` und `hinweis` gehören sichtbar zu den Schritten. `protokoll` in `eintraege` nennt dieselbe `id` |
| `sprache` | Sprachkarten, Rollen zur Auswahl: `rolle`, `satz`, fünf Wörter in `benutzen`, drei in `weglassen`, auf Wunsch `mantra` und `klang` mit `herkunft`. Die erste ist der Vorschlag, leer heißt keine |
| `schonen` | Was in dieser Zeit ruhen soll: `id` (zum Beispiel `knie`), `titel` und ein `satz` für Menschen |
| `bereiche` | Genau neun Zeilen: `area`, `antwort` (`betroffen`, `nicht_betroffen`, `ungeprueft`), stärkste `art`, `folge` (ein Satz, auch wenn der Weg dort nur etwas Nötiges braucht) und die Kennungen der `aenderungen` |
| `aenderungen` | Jede einzelne Änderung: `area`, `modul`, `art` (`braucht`, `hilft`, `stoert`), `grund`, Quelle mit Fundstelle. `vorbelegt` heißt: startet auf Übernehmen. `aendert: false` ist nur ein Hinweis |
| `eintraege` | Ein Eintrag je Termin, Mahlzeit oder Aufgabe mit `tag` (1 ist der Montag, an dem der Weg beginnt), `uhrzeit`, `mahlzeit` (`fruehstueck`, `mittag`, `abend`, `snack`), `zutaten` und der `aenderung`, zu der er gehört |

Ein vollständiges Muster mit erfundenen Daten steht in `tests/wege-beispiel.json`.

`modul` ist ein Schlüssel aus `katalog.json` oder leer. Was ein Eintrag ersetzt, weiß nur der Plan des Menschen, deshalb fehlt ein Feld `vorher`. Mengen gibt es noch nicht. Wege mit `heilkunde_bezug` zeigt SOV nicht.

## Fähigkeitsbäume

Ein Baum beschreibt ein Ziel vom Ende her: Fähigkeiten mit Test und Stufen, Meilensteine, Bausteine der Woche und Cross-Referenzen (`muss`, `hilft`, `stoert`) in die anderen Areas. Die letzte Fähigkeit ist das Ziel, jede andere führt über `braucht` dorthin. Die Regeln stehen in `baeume.py`:

- Eine Cross-Referenz mit Klasse `FORSCHUNG` nennt in `quelle` die Kennung einer Quelle aus `quellen` des Baums und braucht zur Freigabe eine `fundstelle`. Alle anderen Klassen nennen ihre `herkunft` und haben keine Quelle. Ob ihr Text trotzdem eine Wirkung behauptet, erkennt nur der Mensch bei der Prüfung.
- Freigeben geht erst, wenn jedes genannte Protokoll freigegeben ist. Wird später eines zurückgezogen, ruht der Baum und fehlt im Export, bis es wieder da ist.
- Berührt der Baum eine Area mit heikler Domain oder ein heikles Protokoll, braucht er Fachfreigabe, zweite Person und den Beratungssatz. Ändert sich der Entwurf, gilt die Fachfreigabe nicht mehr.

Noten stehen nur am Protokoll, von A bis D. Sperre, Alternative und Art je Protokoll stehen in `belege.json`.

## Leichtere Stufen

Ein Protokoll kann bis zu zwei leichtere Stufen haben, `leichter` und `kleinste` (KDB-C22). Das Feld `leichtere_stufen` in `protokolle.v1_1.json` ist freiwillig, wer es nicht liest, muss nichts ändern.

- `schritte` nennt Nummern aus dem vollen Ablauf, die erste ist 1. Eine Stufe lässt nur weg, sie ergänzt nichts und wird mit jeder Stufe kürzer.
- `pflicht` nennt Schritte, die nie wegfallen. Ein Pflichtschritt gilt in allen Stufen.
- **Ohne Quelle und Fundstelle bleibt die Stufe offen.** Sie steht in der Werkstatt, aber nie im Export, auch nicht im Testexport.

## Anliegen: von der Anfrage zum Weg

Ein Anliegen verbindet eine Frage in eigenen Worten mit Erklärung, Belegen und höchstens drei Wegen. Jeder Weg nennt Protokolle, einen Zeitrahmen als Startwert und seine Auswirkungen in den anderen Areas.

```bash
python3 kdb/katalog/anliegen.py "Ich kann abends nicht abschalten" --mit-entwuerfen
```

- **Die Suche rät nicht.** Passt mehreres, ist die Liste eine Rückfrage. Yin-Mangel und Yang-Mangel klingen diktiert fast gleich und meinen das Gegenteil.
- **Notfallworte gehen vor.** Dann gibt es nur Hilfe und keine Vorschläge. Sie stehen auch im Export, wenn sonst nichts freigegeben ist.
- **Notfall auch gebeugt und umgestellt.** Neben `stichworte` gibt es `muster`: Wortgruppen, die innerhalb von zehn Wörtern in beliebiger Reihenfolge vorkommen. `|` trennt gleichwertige Wörter, `*` steht für jede Endung. `~4` am Ende einer Gruppe verkleinert die Spanne auf vier Wörter, `~4>` verlangt dazu die Reihenfolge. `ausnahmen` sind feste Redewendungen ohne Not wie „tot müde“, sie werden vorher ausgeblendet. In den Apps zählen nur die Ausnahmen, die in der App selbst liegen. Lieber einmal zu oft Hilfe zeigen. Jeder gemeldete Satz kommt in `kdb/leser/notfall-faelle.json`, dort stehen auch harmlose Gegenbeispiele. Keine Liste ist vollständig, darum zeigen die Apps die Nummern auch ohne Treffer.
- **Jede der neun Areas braucht eine Antwort**, sonst lässt sich ein Weg nicht freigeben. Ein Weg trifft immer `RHYTHM`, eine Mahlzeit über die Einkaufsliste immer `HOME`.
- `muss`, `hilft` und `stoert` bedeuten dasselbe wie in den Fähigkeitsbäumen. `stoert` ändert nichts, es warnt.
- `mittel` steht am besten am Protokoll, dann gilt es für jeden Weg und jedes Ziel damit. Gleiche Sache heißt gleiche `id`. Kosten in Euro gibt es noch nicht, unbekannt heißt nicht kostenlos.
- `sprache` trägt bis zu drei Sprachkarten. Nur allgemeine Rollen, keine echten Personen. Eine Wirkung auf den Körper lehnt die Prüfung dort ab, sie gehört mit Quelle in `aussagen`.
- `schonen` darf nichts nennen, was ein Protokoll des Wegs selbst belastet. Das prüft der Export.
- Eine Wirkung von Lebensmitteln steht nie an der Mahlzeit. Sie gehört mit Claim-Kennung in `aussagen`.
- Nicht Freigegebenes geht nur mit Titel und Stichworten in `ungeprueft` hinaus. So kann die App ehrlich sagen, dass es den Begriff gibt.

SOV und Arcava nutzen dieselbe Logik aus [`kdb/leser`](../leser/README.md).

## Skills: eine Fähigkeit, mehrere Methoden

Ein Skill hat einen Lebensbereich, Stufen mit Test und mehrere Methoden. Eine Methode nennt ihren Unterschied, für wen sie passt und für wen nicht, Belege mit Quelle und ihre Techniken. Jede Technik ist ein Protokoll.

```bash
python3 kdb/katalog/skills.py "Handstand" --mit-entwuerfen
python3 kdb/katalog/skills.py "Handstand" --mit-entwuerfen --methode wand-zuerst --minuten 60
```

- **Die Stufen gehören zum Skill, nicht zur Methode.** Wer die Methode wechselt, behält seinen Stand.
- **Unter zwei Methoden braucht es einen Satz** in `keine_zweite`. Ohne Lebensbereich oder ohne Quelle lehnt die Prüfung ab.
- `wege` enthält je Methode, Startniveau und Zahl der Einheiten einen Weg in derselben Form wie `wege.json`. Die App wählt nur aus, sie rechnet nicht.
- Ist eine Technik nicht freigegeben, fehlt die ganze Methode und steht mit Namen in `methoden_offen`.
- Eigene Methoden eines Coaches liegen in Arcava und heißen dort `von: "coach"`. Hier lehnt die Prüfung sie ab.
- Fremde Kurstexte werden nicht übernommen, nur mit eigenen Worten und Quelle zusammengefasst.

## Abläufe: von der Idee zum kleinen Versuch

Ein Skill wird geübt, ein Ablauf führt einmal von der Idee bis zu etwas Fertigem. Es gibt vier: gestalten, bauen, Geschäftsidee prüfen, Inhalt veröffentlichen. Sie stehen in `quelle/skills.json` unter `ablaeufe`, mit denselben Mitteln und Quellen wie ein Skill. Das Feld ist freiwillig, ältere Dateien bleiben gültig.

```bash
python3 kdb/katalog/ablaeufe.py "Ich möchte malen" --mit-entwuerfen
```

- **Zuerst der Versuch**, höchstens 60 Minuten. `versuch.mittel` nennt nur, was dafür nötig ist. Die Etappen kommen erst danach und nur, wenn der Mensch weitermachen will.
- `fruehzeichen` sagt, woran man merkt, ob die Idee trägt oder ruhen darf.
- **Unbekanntes wird nicht geraten.** Passt nichts, ist alles leer und `zur_wahl` nennt gestalten und bauen, sofern sie freigegeben sind.
- Kein Text verspricht Einnahmen oder Heilung. Grobe Fälle lehnt die Prüfung ab, den Rest liest ein Mensch. Heikle Bereiche sind für Abläufe zu.
- Abläufe haben keine Stufe. Sonst würde die App sie von sich aus als nächsten Schritt vorschlagen.
- Die Reihenfolge der Etappen ist ein Startvorschlag. Belegt sind nur die Sätze in `belege`.

## Videos nach verfügbarer Zeit

`quelle/ressourcen.json` hält Videos zum Mitmachen: Adresse, Anbieter, Startsekunde, Dauer, Niveau, Ausrüstung, Modul. Dazu kommen Bücher, Kurse und Seiten (`art`) mit Kosten, Sprache und `zu`, den Protokollen, die sie vertiefen. `gelesen` sagt, was für den Entwurf wirklich angesehen wurde. Gespeichert wird nur der Verweis, nie der Inhalt. Alle Einträge sind Entwürfe. Regeln und Suche stehen in `ressourcen.py`:

```bash
python3 kdb/katalog/ressourcen.py 15 --ohne-geraete
```

- **Unbekannt heißt nicht passend.** Ohne Dauer wird ein Video nie vorgeschlagen. `ausruestung: []` heißt "nichts nötig", `null` heißt "unbekannt".
- Das längste Video, das in die Zeit passt, steht oben. Niveau ist eine Obergrenze.
- `vorschlagen: false` ist für Einträge, die nur warnen. Der Grund steht in `vorsicht`.
- Heikle Bereiche brauchen den Beratungssatz und zur Freigabe zwei Menschen, wie bei Protokollen. Hier zählen auch die weiteren Module. Freigegeben wird bisher nur in der Datei, die Werkstatt zeigt die Videos an.
- Der Export enthält nur freigegebene und zurückgezogene Videos. Leser zeigen nur `status: geprueft` und nur bei `vorschlagen: true`, und sie wenden dieselbe Suche an wie `vorschlaege()`.
- **Dieses Repository ist öffentlich.** Private Sammlungen kommen nach `quelle/ressourcen.privat.json`. Git ignoriert die Datei, der Export liest sie nicht, die Werkstatt zeigt sie auf dem eigenen Rechner.

## Akut-Protokolle

Drei Entwürfe für den Moment selbst (KDB-C08). Arcava trägt die Kennung im Feld „KDB-Protokoll“ ein:

| Kennung | Wann |
| --- | --- |
| `akut-zu-viel` | Druck, Unruhe, Gedankenkreisen |
| `akut-abends-wach` | spät noch wach, Grübeln |
| `akut-streit-pause` | ein Streit wird laut |

## Gegenanzeigen als Sperren

`gegenanzeige` im Protokoll ist Text für Menschen. Damit eine App selbst sperren kann, hält ein Mensch zusätzlich fest, bei welchen Beschwerden sie sperrt: `knie`, `handgelenk`, `schulter`, `huefte`, `laufen`, `ueberkopf`. Das sind genau die Sperren, nach denen SOV fragt. Alles andere, zum Beispiel eine Herzkrankheit, bekommt einen Schlüssel aus den Gesundheitsfragen (siehe unten). Die Regeln stehen in `sperren.py`:

- **Nicht geprüft heißt nicht „keine Gegenanzeige“.** Ein Protokoll ohne gültige Prüfung fehlt in `belege` und steht mit Grund in `ungeprueft`. Leser müssen es gesperrt lassen.
- `sperre: []` steht nur dort, wo ein Mensch das ausdrücklich so entschieden und in `begruendung` begründet hat.
- Eine Prüfung gilt für genau einen Inhalt. Ändert sich das Protokoll, zählt sie nicht mehr.
- Nennen `gegenanzeige`, `hinweis` oder `voraussetzung` eine der sechs Stellen, muss die Sperre dabei sein. Der Abgleich sucht nur nach Wörtern. Was er nicht kennt, muss der prüfende Mensch erkennen.
- In heiklen Bereichen prüft dieselbe Fachperson, die fachlich freigegeben hat.
- `alternative` ist leer, solange das andere Protokoll selbst keinen Beleg hat oder dieselbe Sperre trägt.

### Gesundheitsfragen

`gesundheitsfragen.json` ist eine unveränderte Kopie von `shared/gesundheitsfragen.json` aus SOV-kern (Fassung 2026-12-22.6, Stand 962cecf). Sie wird nur dort geändert und danach hierher kopiert. `fragen_version` in `belege.json` nennt die benutzte Fassung.

- Der Text wird in Teile zerlegt, genau wie im Leser von SOV. Aus `hinweis` und `voraussetzung` kommt jeder Satz dazu, in dem der Wortabgleich eine Warnung erkennt. Die Werkstatt sucht dabei breiter als SOV (`BREITER` in `sperren.py`), damit zum Beispiel „Nicht bei Herzschwäche.“ nicht still wegfällt. Warnwörter wie Krise oder Sucht haben keine Frage, SOV sperrt sie immer.
- Die prüfende Person setzt je Teil die Schlüssel. Der Wortabgleich schlägt nur vor und setzt nie einen.
- Ein Schlüssel passt nur, wenn ein Nein auf die Frage den Teil wirklich ausschließt. „Operation“ fragt in SOV zum Beispiel nur nach Knie und Hüfte.
- SOV hat ein zweites Netz aus breiten Wörtern (`netz`: Herz, Operation, OP, Anfall, schwanger). Es sperrt nur. Ein Treffer ist erst abgedeckt, wenn genau dort ein Muster einer Frage steht, deren Schlüssel gesetzt ist. „Krampfanfall“ und „epileptischer Anfall“ gehen also, „Anfall“ allein und „Asthmaanfall“ nicht. „Kooperation“ und „kooperativ“ nehmen SOV und der breitere Wortabgleich der Werkstatt aus (`netz_ausnahmen`), aber nur am Wortanfang. „Kooperation nach Operation“, „Schulteroperation“ und „Risikooperation“ erkennt er weiter.
- Hält SOV einen Teil auch mit Schlüssel zu, sagt das Formular es vor und nach der Prüfung (`sov_sperrt`, `sov_gruende`). Bei Heilkunde-Bezug steht dort, dass SOV den Eintrag bis zur Rechtsprüfung nie zeigt. Am Export ändert das nichts, die Sperre setzt SOV selbst.
- Ein Teil ohne Schlüssel ist unbekannt. Der ganze Eintrag steht dann in `ungeprueft`, mit allen Teilen unter `gegenanzeigen`, und bleibt gesperrt.
- SOV fragt nach jedem gesetzten Schlüssel, egal ob die Warnung in `gegenanzeige`, `hinweis` oder `voraussetzung` steht. Ohne Antwort und bei Ja bleibt der Eintrag zu, erst ein Nein auf jede Frage öffnet ihn. Ein Leser, der die Schlüssel nicht so auswertet, darf `belege.json` nicht benutzen.
- Ändert sich der Wortlaut einer benutzten Frage, zählt die Prüfung nicht mehr.
- Ein Nein in SOV ersetzt keine Fachfreigabe. Die Regeln für heikle Bereiche gelten unverändert.

`aussagen` und `quellen` sind in `belege.json` immer leer. Sie stehen in `protokolle.v1_1.json`.

## Stand

Der Katalog enthält 9 Areas, 27 Domains und 69 Module. Die Namen stammen aus der Notion-Datenbank Tags, Stand 21.12.2026. Die Schlüssel sind daraus abgeleitet, `MovementOS` wird zu `MOVEMENT_OS`. `vollstaendig: true` wird nur angenommen, wenn die Zahlen im Feld `soll` stimmen.

Die beiden Protokolle in `quelle/protokolle.json` sind erfundene Beispiele. `beispiel-tagesfokus` ist ein Beispiel mit echter, frei lizenzierter Quelle. Alle drei sind Entwürfe und fehlen in der Ausgabe.

## Alternativen: etwas Passendes statt des Reizes

Jedes Protokoll kann im Feld `einsatz` sagen, wann es statt eines Reizes passt: Bedürfnis, nötige Energie, Wirkung, im Moment nutzbar, mit wem, wo, und ein Betreuungshinweis für Coaches. Das Feld ist freiwillig, ältere Exporte laden weiter. Wer kein Bedürfnis oder keine Wirkung trägt, wird nie vorgeschlagen.

```bash
python3 kdb/katalog/alternativen.py ausruhen --energie 1 --minuten 10 --mit-entwuerfen
```

Heraus kommen höchstens drei Treffer oder „Nichts Passendes“. Gesperrte Einträge, Heilkunde und Gegenanzeigen fallen immer weg. Bei Energie 1 oder 2 kommt nichts Aktivierendes. Schnelles Atmen mit Luftanhalten erscheint nur im gewählten Weg, bei Anregung und nach den Sicherheitsfragen. `--mit-entwuerfen` ist eine Testansicht ohne geprüfte Gegenanzeigen.

`wirkung` sagt, was die Übung sein soll, und ist kein Beleg. Was belegt ist, steht in `aussagen`. Ein Weg bekommt seine Bedürfnisse aus seinen Protokollen, `wege.v1` bleibt unverändert.

## Eine Auskunft für alles

```bash
python3 kdb/katalog/auskunft.py "Ich möchte abends malen statt Handy" --mit-entwuerfen
```

Ein Satz bringt höchstens drei Vorschläge aus Wegen, Skills, Alternativen, Abläufen und Programmen. Aus jeder Suche kommt zuerst das Beste, damit ein Anliegen mit drei Wegen den passenden Skill nicht verdrängt. Ohne Freigabe schlägt sie nichts vor. Ein Bedürfnis erkennt sie nur an klaren Worten wie „müde“ oder „einsam“. Das Format für die Apps steht in `kdb/leser/README.md`.

## Stufen und Grundpfeiler

`quelle/stufen.json` ordnet jeden Weg, jede Methode und jedes Protokoll einer Stufe zu: `einstieg` (Grundlage), `mittel` (Vertiefung), `fortgeschritten`. Es ist eine eigene Datei mit Verweisen, damit freigegebene Protokolle und die Form der Wege unverändert bleiben. Ein Weg, eine Methode oder ein freigegebenes Protokoll ohne Stufe wird abgelehnt.

- **Grundpfeiler:** höchstens drei je Bereich, ein Verweis auf einen vorhandenen Eintrag mit Test und Maßstab. Die Zahlen sind Startwerte, keine belegten Grenzen. Sie gehen erst nach der Freigabe je Bereich in den Export.
- **`baut_auf`:** `hilft` ist der Normalfall. `muss` nur, wenn es ohne das andere nicht geht oder nicht sicher ist. Kreise werden abgelehnt.
- **Stufe ist nicht „leichter“:** `leichtere_stufen` im Protokoll heißt für Menschen „Leichter“ und meint einen schweren Tag, nicht das Können.

```bash
python3 kdb/katalog/stufen.py
```

Der Befehl zeigt je Bereich und Stufe, was da ist und was fehlt.

## Vorbereitung und was danach schwerfällt

Zwei freiwillige Felder am Protokoll, im Export in `protokolle.v1_1.json`:

- `vorbereitung`: höchstens drei Schritte, `dauer_min` und `vorlauf` (`vorabend`, `gleicher_tag` oder `tage_vorher` mit Zahl der Tage). Dinge, die man braucht, stehen nur in `mittel`. Was Vorlauf braucht, ist nicht `akut_tauglich`.
- `danach_schwer`: Stichworte wie `kochen` oder `denken`. Das ist Erfahrung und kein Beleg. Die App fragt damit beim Planen nach und sperrt nichts.

Fehlen die Felder, ändert sich für die Apps nichts. Dauert die Vorbereitung länger, etwa Einkaufen vor dem Vorkochen, gehört sie als eigener Block in den Plan und nicht auf die Karte am Vorabend.

## Freiwillige Angaben

`angaben` am Protokoll sammelt, was die Apps nutzen können, aber nicht brauchen (KDB-C28 und Lücken aus dem Archiv). Jedes Feld lässt sich einzeln weglassen. Fehlt eines, weiß die KDB es nicht, und die App zeigt nichts.

| Felder | Wofür |
|---|---|
| `beschreibung`, `warum_enthalten`, `grenzen`, `zielzustand`, `kpi` | Erklärung in der App. Gefahren stehen weiter in `gegenanzeige`, denn nur die sperrt |
| `phasen`, `intensitaet`, `kosten`, `zeitpunkt`, `monate`, `regionen`, `lebenslagen`, `berufe` | Auswahl und Planung. `zeitpunkt` ist ein Vorschlag. Ein Abstand ohne Quelle ist ein Startwert aus Erfahrung |
| `subdomains`, `zusammenhang` | Ebene unter den Modulen und Verbindungen zu anderen Protokollen oder Modulen |
| `gruppen` | Was für Kinder, Ältere, Schwangere oder Einsteiger anders ist, nur mit Quelle |
| `tradition` | Überlieferte Lehre, immer zusammen mit dem, was daran nicht belegt ist. Nie eine Diagnose |
| `punkte` | Akupressurpunkte, nur mit `heilkunde_bezug` |
| `pruefen_nach_monaten`, `strittig` | Erinnerung auf der Seite Prüfen. Strittiges lässt sich nicht freigeben. Wird ein freigegebener Eintrag strittig, musst du ihn zurückziehen |

Dazu kommen `interessenkonflikt` an der Quelle und `gegenbeleg: true` an einer Aussage, die gegen den Eintrag spricht oder ihn einschränkt.

`katalog.json` kennt ab 1.2.0 freiwillig `subdomains` aus amtlichen Verzeichnissen: MeSH für Körper, KldB 2010 für Arbeit, ESVG 2010 für Finanzen, COICOP 2018 für Kleidung. Alle 34 stehen auf `vorschlag` und damit nur im Testexport. `frueher` hält alte Namen nach einer Umbenennung, der Schlüssel bleibt.

## Programme über Wochen

```bash
python3 kdb/katalog/programme.py vortrag-halten --mit-entwuerfen
```

Ein Programm ordnet vorhandene Protokolle und Wege in zwei bis sechs Etappen. Es ist die Vorlage für eine Journey in SOV und Arcava. Es verweist nur: Schritte, Belege und Gegenanzeigen bleiben am Protokoll, `wege.v1` bleibt unverändert.

- `typ` ist `problem` oder `wissen`, `phase` ist S, O oder W. `kette` nennt Area, Domain, Modul und Subdomain, das rechnet der Export.
- `profil` sind Sätze zum Wiedererkennen. Sie sind ein Einstieg, keine Diagnose und keine Punktzahl.
- `weiter_wenn` und `sonst` sind Empfehlungen. Keine Etappe wird gesperrt, weil die vorige nicht klappt.
- `reihenfolge` ist immer Erfahrung. Kein Programm ist als Ganzes untersucht.
- Ein freigegebenes Programm wartet, bis jedes Protokoll darin freigegeben ist. Wird eines zurückgezogen, wartet es wieder.

Geschrieben werden Programme in `quelle/programme.json`, gelesen und freigegeben in der Werkstatt unter „Programme“. Heikle brauchen Fachperson und zweite Person.

## Wissensartikel

```bash
python3 kdb/katalog/artikel.py gewohnheit-entsteht --mit-entwuerfen
python3 kdb/katalog/artikel.py --luecken
```

Ein Artikel erklärt ein Thema in etwa einer Minute. Anleitungen stehen an den Protokollen, der Artikel verweist nur darauf.

- **Dieses Repository ist öffentlich.** Persönliches aus dem privaten Wiki kommt nicht hinein. Jeder Text wird aus der Quelle neu geschrieben. Wiki und KDB nutzen zum Teil dieselben Quellen, deshalb stehen in beiden gleiche kurze Zitate und Titel. Sieben eigene Sätze waren bis zur Abnahme von PR 45 fast gleich wie im Wiki und sind seitdem neu geschrieben. Die Betreuungshinweise entstanden hier und stehen auch im Wiki.
- Jede Aussage nennt Herkunft, Quelle und Fundstelle. `gegenbeleg` kennzeichnet, was dagegen spricht.
- `offen` ist Pflicht und sagt, was nicht geklärt ist.
- Ein freigegebener Artikel wartet nicht auf seine Protokolle. Was in der Ausgabe fehlt, fehlt dann auch unter `ausprobieren`.
- Heikle Artikel brauchen Fachperson und zweite Person. Artikel mit `heilkunde_bezug` nennt die Auskunft nie.

Geschrieben werden Artikel in `quelle/artikel.json`, gelesen und freigegeben in der Werkstatt unter Übersicht, Knopf „Artikel“. `--luecken` nennt die Module ohne Artikel.

## Pflanzen und Saison

```bash
python3 kdb/katalog/pflanzen.py --monat 4 --region DE --mit-entwuerfen
python3 kdb/katalog/pflanzen.py baerlauch --mit-entwuerfen
```

`quelle/pflanzen.json` enthält Pflanzen und Lehren. Das Register beschreibt, es empfiehlt niemandem etwas.

- Jede Angabe nennt Evidenzklasse (`herkunft`), Quelle und Fundstelle, auch jeder Monat. `offen` ist Pflicht.
- `saison` heißt: wird geerntet, auch unter Folie. `lager` heißt: kommt aus dem Lager. Die Region ist ein Land oder Landesteil, zum Beispiel `DE` oder `DE-BY`. Ohne eigene Angabe gilt für den Landesteil das Land.
- Eine Wildpflanze braucht Verwechslung, Fundort, Vorsicht und den Giftnotruf im Hinweis.
- Ayurveda und TCM stehen immer als Tradition da und brauchen eine `grenze`. Ist die Lehre nicht freigegeben, fehlt ihre Zeile auch an der Pflanze.
- Wirkungen, Mengen zum Einnehmen und Rat an einzelne Menschen lehnt die Prüfung ab. Sie erkennt nur deutliche Worte, den Rest liest die Fachperson.
- Alles ist heikel: Freigabe nur mit Fachperson und zweiter Person, in der Werkstatt unter Übersicht, Knopf „Pflanzen“.
