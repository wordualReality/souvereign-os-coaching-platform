# Arcava Studio

Bedienbare Coach- und Klienten-App. Erstes Ziel erfüllt: Coach legt Klient an,
baut ein Programm mit YouTube-Video, weist es zu, Klient sieht es über seinen
persönlichen Link, hakt Schritte ab und schreibt dem Coach.

Betriebshandbuch: [docs/arcava/BETRIEBSHANDBUCH.md](../../docs/arcava/BETRIEBSHANDBUCH.md) ·
Bedienung: [BEDIENUNG.md](../../docs/arcava/BEDIENUNG.md) ·
Architektur: [ARCHITEKTUR.md](../../docs/arcava/ARCHITEKTUR.md)

## Starten (Mac)

    cd apps/studio
    npm install
    npm run build && npm start      # http://localhost:3100, nur auf diesem Rechner
    npm run start:wlan              # im WLAN, für den Test am Handy, nur mit Testdaten

Beim ersten Start legst du unter `/anmelden` das erste Konto an. Daten liegen in `apps/studio/data/store.json`, Konten und Anmeldungen in `data/store.zugang.json` (beide nicht im Git).

## Bildschirme

- `/anmelden` Konto einrichten und anmelden, `/coach/team` Konten, Haupt-Coach, mögliche doppelte Klienten, `/k/[token]/geraete` angemeldete Geräte des Klienten
- `/k/[token]/profil` Material aus der Journey, Coach und eigene Angaben
- `/coach` Klienten, Fortschritt, neue Nachrichten, Klient anlegen
- `/coach/programs` Journeys: Bibliothek mit Version und Entwurf, neue Journey anlegen
- `/coach/programs/[id]` Journey-Builder: Phasen, Schritte mit Kadenz, Prüfung, Veröffentlichen als Version, Klonen, Klienten auf neue Version umstellen, Zeitbudget pro Woche mit Warnung. Änderungen speichern sich selbst. Was noch nicht auf dem Server ist, bleibt im Browser liegen und steht nach Neuladen, Absturz oder ohne Netz wieder da
- `/coach/clients/[id]` Programm zuweisen, Fortschritt je Schritt mit geteilten Reflexionen und Fragen, Reiter Aktivität mit Filter, übergebene Gesprächsseite, Chat, Klientenlink
- `/coach/material` alle Links, zurückziehen und wieder zeigen
- `/coach/lernen` Methoden je Skill anbieten, eigene ergänzen; `/k/[token]/lernen` vergleichen und wählen
- `/k/[token]/fragen` kurze Fragen morgens und abends einstellen, Antworten ansehen und löschen
- `/coach/akut` Akut-Protokolle pflegen (Schritte, Video, KDB-Kennung)
- `/k/[token]/akut` Akut-Knopf: Protokoll wählen, Stärke vorher/nachher, Notiz an Coach, Krisennummern
- `/k/[token]` Klientenansicht (mobil): beim ersten Öffnen Assessment und Onboarding, jederzeit überspringbar und fortsetzbar, vorher Umsehen ohne Einwilligung (9 Lebensbereiche, Zufriedenheit, Last, Fokus max. 3, Zeitbudget), danach nächste Aktion (tägliche und wöchentliche Schritte kommen von selbst wieder), Journey nach Phasen mit Kadenz, Videos, abhaken mit Bewertung leicht/passend/zu viel, Reflexion und Frage je Schritt, bestätigte Ziele, Chat
- `/coach/clients/[id]?tab=anfragen` Anfrage prüfen, Vorschlag aus der KDB mit Auswirkungen auf neun Bereiche, streichen, freigeben
- `/k/[token]/anfragen` anfragen, auswählen, laufende Wege, Kalenderdatei, beenden
- `/k/[token]/essen` Essensplan je Tag und Mahlzeit, Einkaufsliste
- `/k/[token]/fortschritt` Meilensteine, Stand je Phase, erledigte Schritte
- `/k/[token]/reflexionen` alle eigenen Reflexionen, teilen, wieder privat machen, löschen
- `/k/[token]/teilen` was der Coach sieht: Antworten je Bereich, Stand aus SOV laden und freigeben, Fortschritt je Schritt
- `/k/[token]/gespraech` Seite „Zum Mitbringen“ für das nächste Gespräch, privat bis zur Übergabe

## Durchklick-Test

    npm i -D playwright-core   # einmalig, nutzt installiertes Chrome
    node e2e/flow.mjs ./screens
    ARCAVA_STUDIO_DATA=/tmp/journey.json node e2e/journey.mjs ./screens   # Server auf Port 3113 mit derselben Datei, sie wird überschrieben
    ARCAVA_STUDIO_DATA=/tmp/begleitung.json node e2e/begleitung.mjs ./screens   # ebenso, Port 3115
    node e2e/einstieg.mjs ./screens /tmp/einstieg.json   # Server auf Port 3117 mit leerer Ablage ARCAVA_STUDIO_DATA=/tmp/einstieg.json: erster Start von Coach und Klient
    node e2e/kdb-testdaten.mjs /tmp/kdb-test   # erfundene KDB, den Server dann mit ARCAVA_KDB=/tmp/kdb-test starten
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/anfrage.json node e2e/anfrage.mjs ./screens   # ebenso, Port 3116, ARCAVA_KDB wie beim Server
    ARCAVA_STUDIO_DATA=/tmp/alltag.json node e2e/alltag.mjs ./screens     # ebenso, Port 3114
    ARCAVA_STUDIO_DATA=/tmp/teilen.json node e2e/teilen.mjs ./screens     # ebenso, Port 3118
    ARCAVA_STUDIO_DATA=/tmp/material.json node e2e/material.mjs ./screens   # ebenso, Port 3119
    ARCAVA_STUDIO_DATA=/tmp/zugang.json node e2e/zugang.mjs ./screens     # ebenso, Port 3120
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/bereiche.json node e2e/bereiche.mjs ./screens   # ebenso, Port 3121, Server mit ARCAVA_KDB. Die erfundene KDB wird dabei verändert
    ARCAVA_STUDIO_DATA=/tmp/bild.json node e2e/bild.mjs ./screens   # ebenso, Port 3122
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/stufen.json node e2e/stufen.mjs ./screens   # ebenso, Port 3123, Server mit ARCAVA_KDB
    ARCAVA_STUDIO_DATA=/tmp/messwerte.json node e2e/messwerte.mjs ./screens   # ebenso, Port 3124, Server mit ARCAVA_WETTER_URL=http://127.0.0.1:3924
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/lernen.json node e2e/lernen.mjs ./screens   # ebenso, Port 3125, Server mit ARCAVA_KDB
    ARCAVA_STUDIO_DATA=/tmp/fenster.json node e2e/fenster.mjs ./screens   # ebenso, Port 3126
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/reize.json node e2e/reize.mjs ./screens   # ebenso, Port 3127, Server mit ARCAVA_KDB
    ARCAVA_STUDIO_DATA=/tmp/ueberblick.json node e2e/ueberblick.mjs ./screens   # ebenso, Port 3128
    ARCAVA_KDB=/tmp/kdb-test ARCAVA_STUDIO_DATA=/tmp/vorbereitung.json node e2e/vorbereitung.mjs ./screens   # ebenso, Port 3129, Server mit ARCAVA_KDB
    ARCAVA_STUDIO_DATA=/tmp/woche.json node e2e/woche.mjs ./screens   # ebenso, Port 3130
    node --experimental-strip-types e2e/rhythmus.mjs                      # Regeln für Tag und Woche, ohne Server

Die Durchläufe melden sich über `e2e/anmelden.mjs` an. Auch `flow.mjs` braucht dafür `ARCAVA_STUDIO_DATA`. Auf anderen Systemen als dem Mac zeigt `CHROME_PATH` auf Chrome.

## Wiederkehrende Schritte

Regeln in `lib/rhythmus.ts`. Jeder Abschluss bleibt in `step_completions` stehen, höchstens einer je Zeitraum.
Täglich und mehrmals pro Woche: Zeitraum ist der Kalendertag. Einmal pro Woche: Montag bis Sonntag. Es gilt die
Zeitzone aus dem Assessment, sonst Berlin. „Mehrmals pro Woche“ erinnert, bis zwei verschiedene Tage geschafft sind.
Der Fortschritt in der Journey zählt einen Schritt, sobald er einmal gemacht ist, damit die nächste Phase aufgeht.

## Bewusst noch nicht drin

Hosting, verschlüsselte Ablage, Mailversand (Links gibt der Coach selbst weiter).
Datenmodell-Namen folgen `database/migrations/001` (client_profiles, assignments,
step_completions, messages), damit später auf Postgres umgestellt werden kann.

## Logiktests

    npm test        # Node ab 22.6, ohne Browser und ohne Server

Die Tests liegen in `tests/`, ein Test je Datei aus `lib/`. Muster: `tests/youtube.test.ts`.
