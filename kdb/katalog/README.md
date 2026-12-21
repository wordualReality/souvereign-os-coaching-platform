# KDB Katalog und Protokolle

Zwei geprüfte Dateien, die SOV und Arcava gleich lesen: `ausgabe/katalog.json` und `ausgabe/protokolle.json`. `ausgabe/manifest.json` nennt Version und SHA-256 je Datei.

## Start

Python 3.12, vom Hauptordner des Repositories:

```bash
python3 -m pip install -r requirements-dev.txt
python3 kdb/katalog/export.py
python3 -m unittest discover -s kdb/katalog/tests
```

Geändert wird nur in `quelle/`. `ausgabe/` entsteht immer durch `export.py`. Schlägt eine Prüfung fehl, bleibt die alte Ausgabe stehen.

Entwürfe fehlen in der Ausgabe. Zum Testen: `python3 kdb/katalog/export.py --mit-entwuerfen --ausgabe /tmp/kdb-test`. Zurückgezogene Protokolle bleiben mit ihrem Status in der Ausgabe, damit SOV und Arcava sie ausblenden können.

## Stand

Der Katalog enthält 9 Areas, 27 Domains und 69 Module. Die Namen stammen aus der Notion-Datenbank Tags, Stand 21.12.2026. Die Schlüssel sind daraus abgeleitet, `MovementOS` wird zu `MOVEMENT_OS`. `vollstaendig: true` wird nur angenommen, wenn die Zahlen im Feld `soll` stimmen.

Die beiden Protokolle in `quelle/` sind erfundene Beispiele.
