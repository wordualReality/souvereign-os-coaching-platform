# KDB Katalog und Protokolle

Geprüfte Dateien, die SOV, Arcava und Kompass gleich lesen:

| Datei in `ausgabe/` | Inhalt |
|---|---|
| `katalog.json` | Areas, Domains, Module. Seit Version 1.1.0 je Domain das Feld `heikel` |
| `protokolle.json` | Protokolle in der Form `protokolle.v1`, unverändert seit PR 25 |
| `protokolle.v1_1.json` | Dieselben Protokolle mit Evidenz, Quellen, Fundstellen und Freigaben |
| `manifest.json` | Version und SHA-256 je Datei |

Wer schon `protokolle.json` liest, muss nichts ändern. Die letzte Stelle der Version steigt mit jeder Freigabe und jedem Rückzug.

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
| `stichproben/` | Welche Einträge bei einer Sammelfreigabe gelesen wurden |

Die Regeln stehen in `regeln.py`. Heikel sind 14 von 27 Domains. Dort und bei `heilkunde_bezug` braucht `geprueft` eine Fachfreigabe durch eine zweite Person, und der Hinweis enthält den Beratungssatz. Ohne Modul gilt ein Eintrag als heikel, sobald seine Area eine heikle Domain hat.

## Stand

Der Katalog enthält 9 Areas, 27 Domains und 69 Module. Die Namen stammen aus der Notion-Datenbank Tags, Stand 21.12.2026. Die Schlüssel sind daraus abgeleitet, `MovementOS` wird zu `MOVEMENT_OS`. `vollstaendig: true` wird nur angenommen, wenn die Zahlen im Feld `soll` stimmen.

Die beiden Protokolle in `quelle/protokolle.json` sind erfundene Beispiele. `beispiel-tagesfokus` ist ein Beispiel mit echter, frei lizenzierter Quelle. Alle drei sind Entwürfe und fehlen in der Ausgabe.
