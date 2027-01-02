# KDB-Werkstatt

Protokolle für die KDB im Browser anlegen, prüfen, freigeben und exportieren. Läuft nur auf diesem Rechner, ohne Konto und ohne Netz.

## Start

Im Hauptordner des Repositorys, mit Python ab 3.10. Die ersten beiden Befehle braucht es nur einmal:

```bash
python3 -m venv apps/kdb-werkstatt/.venv
apps/kdb-werkstatt/.venv/bin/pip install -r requirements-dev.txt
apps/kdb-werkstatt/.venv/bin/python apps/kdb-werkstatt/werkstatt.py
```

Der Browser öffnet `http://127.0.0.1:8787/`. Beenden mit Strg+C.

## Weg eines Eintrags

1. **Themen**: Thema anlegen, Auftrag kopieren, in Claude Code einfügen. Claude legt einen Entwurf mit Quellen ab.
   Mit `--arcava PFAD/store.json` beim Start zeigt die Seite auch die Fragen, zu denen Arcava in der KDB nichts fand. Gelesen wird nur diese Liste, keine Angaben zu Klienten. Ist daraus ein Thema geworden, verschwindet die Frage.
2. **Prüfen**: Entwurf links, Quellen und Fundstellen rechts. Freigeben mit Name und Datum. Vorher beantwortest du, ob die Luft angehalten oder schnell geatmet wird.
   Unter Bearbeiten lassen sich leichtere Stufen für Tage mit wenig Kraft anlegen. Ohne Quelle und Fundstelle bleibt eine Stufe offen und fehlt im Export.
   Unter „Als Alternative und für Coaches“ steht, wann ein Eintrag statt eines Reizes passt und wie ein Coach ihn begleitet.
   Unter Bearbeiten, „Weitere Angaben“, steht alles Freiwillige: Beschreibung, Zeitpunkt, Lebenslage, Tradition, Zusammenhänge. Steht dort eine Streitfrage, lässt sich der Eintrag nicht freigeben.
   Hat ein Eintrag eine Frist zum Neulesen, erscheint er nach deren Ablauf oben unter „Neu zu lesen“. Die Apps zeigen ihn weiter.
   Jeder Eintrag braucht vor der Freigabe eine Stufe. Unter „Stufen und Lücken“ auf der Übersicht steht je Bereich, was fehlt, und dort gibst du die Grundpfeiler frei.
3. **Ziele**: Fähigkeitsbäume mit ihren Verbindungen in andere Bereiche ansehen und freigeben. Entwürfe kommen als Datei nach `kdb/katalog/quelle/baeume/entwuerfe/`, bearbeiten kann die Oberfläche sie nicht.
4. **Gegenanzeigen**: Auf der Seite des Eintrags festhalten, bei welchen Beschwerden die App sperrt. Ohne diese Prüfung bleibt der Eintrag in SOV gesperrt, auch wenn er freigegeben ist.
5. **Export**: schreibt `kdb/katalog/ausgabe/`. Der Testexport mit Entwürfen geht nach `apps/kdb-werkstatt/testausgabe/`.

6. **Fragen**: eine Anfrage in eigenen Worten eingeben und sehen, was SOV und Arcava antworten würden, mit Auswirkungen auf alle neun Bereiche. Hier wird ein Anliegen auch freigegeben oder zurückgezogen. Entwürfe stehen in `kdb/katalog/quelle/anliegen.json`.
7. **Videos**: Minuten eingeben, dazu Bereich, Niveau und "Ohne Geräte". Gezeigt werden auch Entwürfe. Darunter stehen Bücher, Kurse und Seiten mit den Protokollen, zu denen sie passen. Die Einträge stehen in `kdb/katalog/quelle/ressourcen.json`, private in `ressourcen.privat.json` daneben. Die private Datei bleibt auf diesem Rechner.

8. **Suche**: findet Wörter in Protokollen, Entwürfen, offenen Themen und Quellen, mit Filter nach Bereich und Status (KDB-C11). Fehlt die Prüfung der Gegenanzeigen, steht das am Treffer.
9. **Programme**: zeigt je Lebensbereich, was über mehrere Wochen geplant ist, mit Etappen und Minuten. Hier wird ein Programm freigegeben oder zurückgezogen. Entwürfe stehen in `kdb/katalog/quelle/programme.json`.
10. **Artikel** (Knopf auf der Übersicht): kurze Erklärungen mit Quelle je Aussage. Hier wird ein Artikel freigegeben oder zurückgezogen, unten stehen die Module ohne Artikel. Entwürfe stehen in `kdb/katalog/quelle/artikel.json`.
11. **Pflanzen** (Knopf auf der Übersicht): Monat und Region wählen und sehen, was Saison hat. Darunter Wildpflanzen mit giftigen Doppelgängern, Gemüse, Obst und Lehren aus Ayurveda und TCM. Hier wird auch freigegeben oder zurückgezogen. Entwürfe stehen in `kdb/katalog/quelle/pflanzen.json`.

Heikle Bereiche bleiben Entwurf, bis eine Fachperson und danach eine zweite Person freigibt. Alle anderen Entwürfe gehen auch gesammelt, wenn vorher jeder fünfte gelesen ist. Ändert sich danach ein Eintrag, verwirfst du die Stichprobe und ziehst neu. Freigaben landen als Dateien in `kdb/katalog/quelle/` und werden wie Code committet. Vorher exportieren, sonst meldet die CI eine veraltete Ausgabe.

## Grenze

Die Werkstatt glaubt dem eingetippten Namen. Bekannte KI-Namen lehnt sie ab, eine Anmeldung hat sie nicht. Wer Dateien von Hand ändert, umgeht die Oberfläche. Der Schutz dagegen ist die Durchsicht im Pull Request.

## Tests

```bash
python3 -m unittest discover -s apps/kdb-werkstatt/tests
node apps/kdb-werkstatt/tests/durchlauf.cjs /tmp/bilder
```

Der zweite Befehl braucht ein installiertes Playwright und arbeitet auf einer Kopie der Daten.
