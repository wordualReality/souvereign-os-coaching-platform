# Arcava Studio

Bedienbare Coach- und Klienten-App. Erstes Ziel erfüllt: Coach legt Klient an,
baut ein Programm mit YouTube-Video, weist es zu, Klient sieht es über seinen
persönlichen Link, hakt Schritte ab und schreibt dem Coach.

## Starten (Mac)

    cd apps/studio
    npm install
    npm run build && npm start      # http://localhost:3100

Daten liegen in `apps/studio/data/store.json` (nicht im Git).

## Bildschirme

- `/coach` Klienten, Fortschritt, neue Nachrichten, Klient anlegen
- `/coach/programs` Programme anlegen
- `/coach/programs/[id]` Schritte mit Anleitung, YouTube-Link, Minuten
- `/coach/clients/[id]` Programm zuweisen, Fortschritt je Schritt, Chat, Klientenlink
- `/coach/akut` Akut-Protokolle pflegen (Schritte, Video, KDB-Kennung)
- `/k/[token]/akut` Akut-Knopf: Protokoll wählen, Stärke vorher/nachher, Notiz an Coach, Krisennummern
- `/k/[token]` Klientenansicht (mobil): beim ersten Öffnen Assessment und Onboarding (9 Lebensbereiche, Zufriedenheit, Last, Fokus max. 3, Zeitbudget), danach Programm, Videos, abhaken mit Bewertung leicht/passend/zu viel, Chat

## Durchklick-Test

    npm i -D playwright-core   # einmalig, nutzt installiertes Chrome
    node e2e/flow.mjs ./screens

## Bewusst noch nicht drin

Login (Klient kommt über geheimen Link, Coach-Bereich ist offen, also nur lokal
betreiben), Anbindung echter KDB-Protokolle (bisher nur Kennung kdb_ref), Hosting.
Datenmodell-Namen folgen `database/migrations/001` (client_profiles, assignments,
step_completions, messages), damit später auf Postgres umgestellt werden kann.
