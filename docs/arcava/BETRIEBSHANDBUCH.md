# Arcava Studio: Betriebshandbuch

Stand 30.12.2026. Für die Person, die Arcava Studio auf einem Rechner startet, sichert und wieder in Gang bringt.
Bedienung für Coach und Klient: [BEDIENUNG.md](BEDIENUNG.md). Aufbau des Codes: [ARCHITEKTUR.md](ARCHITEKTUR.md).

## 1. Was läuft hier

Arcava Studio ist ein einzelnes Programm auf einem Rechner. Es braucht keine Datenbank, kein Konto und keinen Schlüssel.
Alle Daten stehen in einer Datei. Eine Internetverbindung braucht nur, wer YouTube-Videos in der App ansieht.

**Nur Testdaten.** Die App hat noch keine Anmeldung. Für echte Klienten ist sie nicht freigegeben, die Gründe stehen in Abschnitt 8.

## 2. Voraussetzungen

- Node.js ab Version 22.6 (`node -v`)
- Dieses Repository, Ordner `apps/studio`

## 3. Starten und stoppen

Beim ersten Mal und nach jedem Update:

    cd apps/studio
    npm install
    npm run build

Starten:

    npm start            # http://localhost:3100/coach, nur auf diesem Rechner erreichbar

Stoppen: im selben Fenster `Strg` und `C`.

Beim ersten Start legst du das erste Konto an, das geht nur am Rechner mit `npm start`. Danach öffnet die App "Mein Profil". Das ist richtig so.

### Test auf dem Handy

    npm run start:wlan   # im ganzen WLAN erreichbar

1. Die WLAN-Adresse des Rechners nachsehen (Mac: Systemeinstellungen, WLAN, Details).
2. Rechner und Handy ins selbe WLAN.
3. Am Rechner `http://ADRESSE:3100/coach` öffnen, nicht `localhost`, und anmelden. Der Anmeldelink übernimmt die Adresse aus der Browserzeile. Mit `localhost` geht er auf dem Handy nicht.
4. Beim Klienten einen Anmeldelink erstellen und auf dem Handy öffnen.

Solange `start:wlan` läuft, ist die Anmeldeseite für jeden in diesem WLAN erreichbar, und die Verbindung ist nicht verschlüsselt. Nur im eigenen Netz, nur mit Testdaten, danach beenden.

## 4. Wo die Daten liegen

| Was | Ort |
|---|---|
| Daten | `apps/studio/data/store.json` |
| Konten und Anmeldungen | `apps/studio/data/store.zugang.json`, immer neben der Datendatei |
| Anderer Ort | `ARCAVA_STUDIO_DATA=/pfad/store.json npm start` |
| Fertig gebaute App | `apps/studio/.next`, jederzeit neu baubar |

`data/` ist vom Git ausgeschlossen. Ein Klon des Repositorys enthält also keine Daten, und eine Löschung des Ordners holt niemand aus dem Git zurück.

**Nur ein Server je Datei.** Schreibzugriffe werden innerhalb eines Servers nacheinander ausgeführt. Zwei Server auf derselben Datei überschreiben sich gegenseitig.

### Die Wissensdatenbank (KDB)

Arcava liest den Export aus `kdb/katalog/ausgabe` im selben Repository. Liegt er woanders, zeigt `ARCAVA_KDB` auf den Ordner mit `manifest.json`. Ohne KDB läuft die App weiter, der Coach sieht dann einen Hinweis und keine Vorschläge. Notfallworte gelten immer. Sperrt die KDB ein Protokoll nach der Freigabe, lässt sich der Vorschlag nicht mehr übernehmen, und in einem laufenden Weg pausiert die Übung. Der Coach sieht den Grund. Ist die KDB nicht lesbar, bleibt es beim bisherigen Stand.
Zum Ausprobieren mit erfundenen Inhalten:

    node e2e/kdb-testdaten.mjs /tmp/kdb-test
    ARCAVA_KDB=/tmp/kdb-test npm start

### Das Wetter
Sagt ein Klient ja, fragt der Server Bright Sky (https://brightsky.dev) nach dem Wetter. Der Dienst gibt Daten des Deutschen Wetterdienstes weiter, kostet nichts und braucht keinen Schlüssel. Übertragen werden nur Koordinaten, gerundet auf etwa zehn Kilometer. `ARCAVA_WETTER_URL=aus` schaltet ihn ab, eine andere Adresse ersetzt ihn durch einen Dienst mit derselben Antwortform. Antwortet er nicht, läuft alles ohne Wetter weiter.

## 5. Sichern und zurückspielen

Sichern, auch bei laufender App möglich:

    cd apps/studio
    mkdir -p data/sicherung
    Z=$(date +%Y%m%d-%H%M)
    cp data/store.json "data/sicherung/store-$Z.json"
    cp data/store.zugang.json "data/sicherung/store-$Z.zugang.json"

Zurückspielen:

    cp data/store.json data/store-vor-ruecksicherung.json   # jetzigen Stand behalten
    cp data/sicherung/store-JJJJMMTT-HHMM.json data/store.json

Die Konten nur mit zurückspielen, wenn sie verloren sind: `cp data/sicherung/store-JJJJMMTT-HHMM.zugang.json data/store.zugang.json`. Damit gelten auch alte Anmeldungen wieder.

Danach die Seite neu laden. Ein Neustart ist nicht nötig. Während des Zurückspielens darf niemand in der App speichern.

Wann sichern: vor jedem Update und vor jedem Durchklick-Test auf eigenen Daten. Eine automatische Sicherung gibt es nicht. Für den Fall, dass der Rechner ausfällt, gehört eine Kopie an einen zweiten Ort.
Die Sicherung ist lesbarer Klartext, auch private Reflexionen stehen darin. Sie gehört an keinen öffentlichen Ort.

## 6. Update

1. App stoppen.
2. Sichern (Abschnitt 5).
3. Neuen Stand holen, dann `npm install` und `npm run build`.
4. `npm test`, dann `npm start`.
5. Prüfen: `/coach` öffnet, ein Klient öffnet, sein Klientenlink öffnet.

Ältere Datenablagen liest die App ohne Umstellung. Fehlende Felder ergänzt sie beim nächsten Speichern.

**Zurück auf den alten Stand:** App stoppen, alten Commit holen, `npm install` und `npm run build`, dazu die Sicherung von vor dem Update zurückspielen. Ältere Fassungen kennen neue Felder nicht.

## 7. Störungen

| Was du siehst | Ursache | Was hilft |
|---|---|---|
| `EADDRINUSE` beim Start | Port 3100 ist belegt, meist läuft Arcava schon | Das andere Fenster suchen und dort stoppen. Mac: `lsof -i :3100` zeigt das Programm |
| `Could not find a production build` | App noch nicht gebaut | `npm run build` |
| Jede Seite zeigt "Das hat nicht geklappt" | `store.json` ist beschädigt, meist nach Bearbeitung von Hand | Beschädigte Datei beiseitelegen, letzte Sicherung zurückspielen |
| App ist plötzlich leer und öffnet "Mein Profil" | `store.json` fehlt, oder die App startete mit anderem `ARCAVA_STUDIO_DATA` | **Nichts speichern.** Pfad prüfen, Sicherung zurückspielen |
| Klient landet auf der Anmeldeseite | Link schon benutzt, älter als sieben Tage oder Gerät abgemeldet | Im Überblick einen neuen Anmeldelink erstellen |
| App will das Studio neu einrichten, obwohl es Konten gab | `store.zugang.json` fehlt | **Kein Konto anlegen.** Datei aus der Sicherung zurückspielen |
| Klientenlink öffnet auf dem Handy nicht | Start mit `npm start`, oder Link enthält `localhost` | Abschnitt "Test auf dem Handy" |
| Video bleibt leer | Kein Internet, YouTube gesperrt oder Einbetten vom Anbieter verboten | Video direkt bei YouTube öffnen, sonst anderes Video wählen |
| Änderungen verschwinden | Zwei Server auf derselben Datei | Einen stoppen |
| `npx tsc` meldet fehlende Stil-Module | Noch nie gebaut | Einmal `npm run build` |

Erprobt am 30.12.2026 auf Linux: Start ohne Daten, Start mit Daten, beschädigte Datei, Zurückspielen ohne Neustart, fehlende Datei, falscher Link, Erreichbarkeit mit `npm start` und mit `start:wlan`.
Nicht erprobt: Mac und echtes Handy, Rückkehr auf eine ältere Fassung, YouTube-Wiedergabe.

## 8. Sicherheit und Grenzen

- **Anmeldung** für Coach und Klient. Jeder Coach sieht nur eigene und vertretene Klienten. Geprüft nur lokal, nicht von außen auf Sicherheit getestet.
- **Keine verschlüsselte Verbindung.** `npm start` und `start:wlan` laufen ohne HTTPS.
- **Der Anmeldelink** gilt einmal. Wer ihn zuerst öffnet, ist als dieser Klient angemeldet. Der Klient sieht jedes Gerät und kann es abmelden.
- **"Privat" gilt in der App.** Der Coach-Bereich zeigt private Reflexionen und Entwürfe nicht. In `store.json` stehen sie unverschlüsselt. Wer die Datei öffnen kann, liest sie.
- **Klienten löschen** geht in der App noch nicht.
- **Atemanhalten** erkennt `lib/akut.ts` am Text der Schritte. Ungewöhnliche Formulierungen kann es übersehen, deshalb eigene Akut-Protokolle vor dem Einsatz lesen.
- **Akut ist kein Notdienst.** Eine Akut-Nutzung erscheint im Coach-Bereich, sobald ihn jemand öffnet. Es geht keine Mail und kein Alarm raus. Die Klientenseite nennt den Notruf 112 und die TelefonSeelsorge 0800 111 0 111.
- **Gegenanzeigen** gleicht die App nur bei Schritten aus der KDB ab, über Stichwörter. Sie kann Treffer übersehen. Die Entscheidung bleibt beim Coach.

Vor dem ersten echten Klienten müssen mindestens stehen: eine unabhängige Prüfung der Anmeldung, HTTPS, verschlüsselte Ablage mit automatischer Sicherung, Löschen auf Wunsch, feste Adresse und eine Datenschutzprüfung.
