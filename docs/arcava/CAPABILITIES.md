# Arcava CAPABILITIES

Stand 19.12.2026. Kanonische Fähigkeitsliste für den Bau von Arcava in diesem Repo.
Quellen (Drive): 63_BAUPLAN_ARCAVA_v1.0 (ARC-C01 bis C52), 73B_BAUPLAN_NACHTRAG_ABDECKUNG_v1.0 (ARC-C53 bis C69,
Einzelzuordnung im Sheet 73B_ABDECKUNG), 75_ASSESSMENT_ONBOARDING_DESIGN_v2.0, 71_VERFASSUNG_ARBEIT_MIT_AYDIN_v1.0.
Bei Widerspruch gilt die jüngere Fassung; nichts wird gestrichen, abgelöste Einträge bleiben mit Verweis stehen (Doc 71 D1).

Release: K1 jetzt (Aydin und erste eigene Klienten), K2 danach, K3 White-Label und Vertrieb.
Ist (Code apps/studio, Commit 46de6ca): GEBAUT, TEIL, ABWEICHEND, OFFEN. VERIFIED heißt durch den E2E-Durchlauf apps/studio/e2e/flow.mjs belegt.
Gültigkeit: GILT, GILT_MIT_ÄNDERUNG (Abschnitt 8), ABGELÖST (Abschnitt 8).

## 1 Aufnahme und Assessment

| ID | Fähigkeit | Quelle | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C01 (B-008) | Onboarding: Willkommen, Einwilligung und Datenschutz, dann Assessment; überspringbar und fortsetzbar | Matrix B-008, CL-001 bis CL-003; 75 v2.0 Etappe 0 | K1 | GEBAUT 19.12. (Willkommen, Einwilligung Pflicht, Gesundheitsangaben freiwillig, Rolle, Teilen-Standard; jede Seite gespeichert, fortsetzbar; E2E) | GILT_MIT_ÄNDERUNG |
| ARC-C02 | Assessment nach Methode 05: je Area vier Grundfragen wörtlich (Wunsch 3 Jahre, Problem, Ressourcen, Grenzen) plus Area-Impuls, höchstens 10 Minuten je Area | Methode 05 §6; 75 v2.0 Etappe 3 | K1 | GEBAUT 19.12. (Etappen 0 bis 4, eine Area je Bildschirm, G1 bis G6 wörtlich, Impulse optional, Last 0 bis 10 je Area; Etappen 5 und 6 OFFEN) | GILT_MIT_ÄNDERUNG |
| ARC-C03 | Coach setzt Phase S/O/W je Area mit einem Satz Begründung und Vision 3 Jahre | Methode 05 §4, §5B | K1 | GEBAUT 19.12. (Coach setzt S/O/W, Begründung, Vision 3J; Vorschlag aus Selbstbild und Last) | GILT |
| ARC-C04 | Ziel-Kandidaten je Area: Ziel, Warum, Horizont, Domain, Module, Cross-Area muss/hilft/stört, Zeit pro Woche, Entscheidung aktiv/später/verworfen; höchstens 3 aktiv je Area; Phasenregel | Methode 05 §5 | K1 | GEBAUT 19.12. (alle Felder, Cross-Area als Text; max. 3 aktiv und W-Minimalziel serverseitig geprüft) | GILT |
| ARC-C05 | Kapazitätsrechnung: Wochenzeit aller aktiven Ziele unter freier Zeit minus 20 Prozent | Methode 05 §5F | K1 | GEBAUT 19.12. (Wochenzeit minus 20 Prozent, Freigabe blockiert bei Überbuchung) | GILT |
| ARC-C06 | Coach-Freigabe des Assessments; Ergebnis wird erste JourneyVersion | Methode 05 §8, ONBOARDING_SPEC | K1 | GEBAUT 19.12. (Freigabe erzeugt Journey v1, S vor O vor W, und weist sie zu) | GILT |
| ARC-C07 | Assessment und Fortschritt aus SOV übernehmen, wenn der Klient SOV nutzt und zustimmt | SOV-C06, SOV-C29 | K2, durch ARC-C65 Import auf K1 vorgezogen | OFFEN | GILT_MIT_ÄNDERUNG |
| ARC-C08 | Fragebögen und Formulare, die der Coach selbst baut (Intake, Zwischencheck, Abschluss) | ADM-006; Muster Practice Better | K2 | OFFEN | GILT |

## 2 Coach Studio

| ID | Fähigkeit | Quelle | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C09 (B-003) | Coach-Dashboard: Tagesübersicht, wer braucht mich heute, neue Nachrichten, Risiken | CS-001 | K1 | TEIL (Liste mit Fortschritt, Hinweise) | GILT |
| ARC-C10 (B-024) | Klientenliste mit Filter nach Status, Phase, Risiko; Klient-Detail mit Reitern Überblick, Assessment (alle Antworten je Area), Ziele, Journey, Aktivität, Nachrichten, Notizen, Zeitleiste | CS-005, CS-006 | K1 | TEIL (Reiter Überblick, Assessment, Ziele, Journey, Nachrichten, Notizen gebaut 19.12.; Aktivität als Zeitleiste mit Filter gebaut 30.12.; Listenfilter „braucht dich“, Assessment und Stabilisierung im Dashboard gebaut) | GILT |
| ARC-C11 | Aktivitätsdaten des Klienten im Coach-Dashboard (erledigt, wann, Bewertung, Akut, Reflexionen), daraus einen Ablauf starten; nur im Umfang der Freigabe aus ARC-C54 | Aydin „coach auf die aktivitätsdaten zugreifen“ | K1 | TEIL (Fortschritt je Schritt; Reiter Aktivität mit Schritten, Bewertung, Akut, geteilten Reflexionen und Nachrichten gebaut 30.12.; daraus einen Ablauf starten OFFEN) | GILT |
| ARC-C12 | Coach-Notizen und Sitzungsprotokolle je Klient, privat für den Coach | Practice Better, CoachAccountable | K1 | TEIL (private Notizen 19.12.; Sitzungsprotokolle OFFEN) | GILT |
| ARC-C13 (B-010) | Journey-Bibliothek und Builder: Phasen, Schritte, Kadenz, Entwurf, Veröffentlicht, Version, Vorlage klonen, Prüfung vor Veröffentlichen (inkl. ARC-C55) | CS-007 bis CS-009, JH-US-005 | K1 | TEIL (Phasen, Kadenz, Entwurf, Version, Klonen, Prüfung gebaut 21.12.; Entwurf speichert sich selbst, Merkzettel im Browser 22.12.; Zeitbudget pro Woche mit Warnung gebaut 30.12.; ARC-C55 OFFEN) | GILT |
| ARC-C14 | Verzweigte Journeys | JH-US-008 bis 010 | K2 | OFFEN | GILT |
| ARC-C15 | KI stellt Journey-Entwürfe aus Katalog und KDB zusammen, Coach gibt frei | DB Architekt; E5 | K2 | OFFEN | GILT |
| ARC-C16 (B-012) | Zuweisung 1:1 und an Kohorten mit Startdatum; Belegungsmonitor | CS-012, CS-013, JH-US-006/007 | K1 1:1, K2 Kohorten | TEIL (1:1 GEBAUT, VERIFIED) | GILT |
| ARC-C17 (B-011) | Inhalte: Bibliothek mit Sammlungen; Video, Audio, PDF, Text, Kurs | CS-010, CS-011 | K1 Video und PDF, K2 Kurse | TEIL (YouTube je Schritt) | GILT |
| ARC-C18 (B-015) | Nachrichten: Postfach, Chat je Klient, strukturierte Intervention | CS-014, CS-015, CL-010 | K1 Chat, K2 Postfach | TEIL (Chat GEBAUT, VERIFIED) | GILT |
| ARC-C19 | Sprach- und Videonachricht im Chat | Aydin 18.12. | K2 | OFFEN | GILT |
| ARC-C20 | Telefon, FaceTime, WhatsApp aus dem Klient-Detail starten (Link) | Projekt B (5) | K2 | OFFEN | GILT |
| ARC-C21 (B-028) | Risikosignal: Abbruch erkennen (keine Aktivität, viel „zu viel“, häufig Akut) | CS-018; 75 v2.0 NEU-A6 [D0354] | K1 einfach, K2 Muster | GEBAUT (Abschnitte 23 und 24) | GILT_MIT_ÄNDERUNG (übernimmt Rolle aus ARC-C67) |
| ARC-C22 | Akut-Bereich: Akut-Protokolle, Stärke vorher und nachher, Notiz, Krisennummern | Coordinator-Auftrag 18.12. | K1 | GEBAUT (VERIFIED, KDB nur Kennung) | GILT |
| ARC-C23 (B-018) | Coach mobil | B-018 | K2 | OFFEN | GILT |

## 3 Klienten-App

| ID | Fähigkeit | Quelle | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C24 (B-009) | Mitgliederbereich: nächste Aktion oben, aktive Journey, Ressourcen, Profil | CL-004, CL-005, CL-009, CL-015 | K1 | TEIL (nächste Aktion, aktive Journey nach Phasen gebaut 21.12.; bestätigte Ziele und Seite „Zum Mitbringen“ gebaut 30.12.; Ressourcen, Profil OFFEN) | GILT |
| ARC-C25 (B-013) | Schritt ausführen: Inhalt, Aufgabe, Bewertung leicht/passend/zu viel, Reflexion mit Sichtbarkeit (Standard privat, ARC-C54) | CL-006 bis CL-008 | K1 | TEIL (abhaken, Bewertung VERIFIED; Kadenz als Anzeige 21.12.; tägliche und wöchentliche Schritte je Zeitraum neu abhaken 22.12., E2E alltag.mjs; Reflexion je Schritt, Standard privat, gebaut 30.12.) | GILT |
| ARC-C26 | Fortschrittsansicht: Meilensteine, erledigte Schritte, Verlauf je Area | CL-012 | K1 | TEIL (Meilensteine, erledigte Schritte, Stand je Phase gebaut 21.12.; Verlauf je Area OFFEN) | GILT |
| ARC-C27 | Tracking-Module aus dem Katalog (Fitness, Gewohnheiten, Spiritual Practice, Self-Inquiry, Stimmung) | Projekt B (5) | K2 | OFFEN | GILT |
| ARC-C28 | KI-Begleiter für den Klienten, nie entscheidend | Aydin 18.12. | K2 | OFFEN | GILT |
| ARC-C29 (B-014) | Benachrichtigungen und Push | ADM-007 | K2 | OFFEN | GILT |
| ARC-C30 (B-026, B-021) | Kalender: buchen, Sitzungen, Abgleich mit eigenem Kalender, Videolink | CS-004, CL-013, PUB-003 | K2 | OFFEN | GILT |
| ARC-C31 (B-016) | Community mit Moderation | ADM-008, CS-016, CL-011 | K2 | OFFEN | GILT |
| ARC-C32 (B-004) | Gebrandete Klienten-App als installierbare Web-App | B-004 | K2 | OFFEN | GILT |

## 4 Vertrieb und Geschäft

| ID | Fähigkeit | Quelle | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C33 (B-017) | Angebote, Pläne, Pakete, Stufen; Free-Version ohne Mitgliederbereich | CS-017, ADM-009 | K2 | OFFEN | GILT |
| ARC-C34 (B-022) | Bezahlung über Zahlungsanbieter (Checkout-Übergabe) | PUB-004 | K2 | OFFEN | GILT |
| ARC-C35 (B-023) | Vereinbarung und Vertragsstatus | PUB-005 | K2 | OFFEN | GILT |
| ARC-C36 | Shop und Affiliate | Aydin „mit affilate und shop“ | K3 | OFFEN | GILT |
| ARC-C37 (B-019) | Interessenten erfassen | PUB-001, PUB-002, CS-002 | K2 | OFFEN | GILT |
| ARC-C38 (B-020) | Vertriebs-Pipeline | CS-003 | K3 | OFFEN | GILT |
| ARC-C39 (B-021) | Erstgespräch buchen | PUB-003, CS-004 | K2 | OFFEN | GILT |
| ARC-C40 (B-025) | Verlängerung und Upsell-Hinweis | CL-014, CS-017 | K3 | OFFEN | GILT |
| ARC-C41 (B-027) | Geschäftszahlen | CS-018 | K2 | OFFEN | GILT |
| ARC-C42 (B-029) | Umsatzbericht | CS-019 | K3 | OFFEN | GILT |

## 5 Plattform und White-Label

| ID | Fähigkeit | Quelle | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C43 | Login und Rollen (Coach, Klient, Admin), Magic-Link; Zugriff zuweisungsgebunden nach ARC-C56 | Querschnitt | K1 | OFFEN (geheimer Link, Coach-Bereich offen) | GILT |
| ARC-C44 | Lade-, Leer-, Fehler-, Verboten-Zustände auf jedem Screen | Screen-Matrix | K1 | TEIL (Leerzustände) | GILT |
| ARC-C45 | Audit mit Export | OPS-006 | K2 | OFFEN | GILT |
| ARC-C46 (B-001) | First-party-Modus | Matrix | K1 | IMPLIZIT (ein Mandant) | GILT |
| ARC-C47 (B-002) | White-Label mit Mandantentrennung | Matrix, RLS-Vertrag ARC36P25 | K3 | OFFEN | GILT |
| ARC-C48 (B-005) | App-Vorlage je Mandant und Lösungspakete | ADM-001 bis 003, ADM-011 | K3 | OFFEN | GILT |
| ARC-C49 (B-006) | Feature-Katalog je Coach | ADM-004 | K3 | OFFEN | GILT |
| ARC-C50 (B-007) | Branding und Theme | ADM-005 | K3 | OFFEN | GILT |
| ARC-C51 | Betriebskonsolen OPS-001 bis OPS-013 | Screen-Matrix | K3 | OFFEN | GILT |
| ARC-C52 | Hilfe-Katalog und Hilfe-Chat | Muster SOV-C51 | K3 | OFFEN | GILT |

## 6 Neu aus 73B (ARC-C53 bis C69)

Register-IDs je Fähigkeit stehen in 73B Abschnitt 2 und im Sheet 73B_ABDECKUNG (Prüflauf ARC und GB6).

| ID | Fähigkeit | Quelle (Register) | Release | Ist | Gültigkeit |
|---|---|---|---|---|---|
| ARC-C53 | Zustands-Impuls: Klient, auch Free-Version ohne Konto, wählt Zustand per Knopf (z. B. Lost, Motivated, Overstimulated, Tired but Wired, In the Zone, Need Direction), dann Bedarf, bekommt höchstens drei passende Inhalte mit Dauer aus Bibliothek und KDB, Schnellreaktion, auf Wunsch kostenloser Tagesimpuls | A2854, GB2:G036@Z71, Z72, Z75 bis Z78, Z81, GB2:G041/U1@Z82 | K2 | OFFEN | GILT_MIT_ÄNDERUNG (Zustand nach 75 v2.0 §4.3 in Alltagssprache, Abschnitt 8) |
| ARC-C54 | Sichtbarkeit: Klient legt je Bereich fest, was der Coach sieht; Reflexionen standardmäßig privat mit sichtbarem Hinweis; jederzeit änderbar | GB1:G007@Z66, GB3:G084@Z95, GB3:G089@Z103; 75 v2.0 E0.2, E0.4 | K1 | TEIL (Teilen je Area im Assessment, nicht geteilte Area für Coach verborgen, 19.12.; Reflexionen privat in Schritten gebaut 30.12.; Schutz durch Anmeldung OFFEN) | GILT |
| ARC-C55 | Gegenanzeige-Prüfung beim Veröffentlichen gegen Grenzen und Gegenanzeigen des Klienten; Kennzeichen „KDB-Protokoll“ und „keine Gegenanzeige“ im Builder; Hinweis an Coach bei Treffer | GB3:G079@Z87, GB3:G089@Z98, Z100; 75 v2.0 J2, E2.10 bis E2.12 | K1 | OFFEN | GILT |
| ARC-C56 | Zuweisungsgebundener Zugriff: Coach sieht nur zugeordnete Klienten und Journeys; Vertretung je Klient; sensible Daten nur über diese Prüfung | GB3:G089@Z99, GB4:G194@Z112, GB5:G244@Z116 | K1 | OFFEN | GILT |
| ARC-C57 | Ernährungsbaustein: Rezepte und Essenspläne aus der KDB nach Saison, Region, Tradition, als Schritt zuweisbar, Rückmeldung über Mahlzeiten-Tagebuch | GB1:G007@Z68, GB5:G244@Z114 | K2 | OFFEN | GILT |
| ARC-C58 | Datenexport für den Klienten mit Status angefragt, bereit, abgeholt, abgelaufen; protokolliert; nie mandantenübergreifend | GB3:G079@Z92, GB3:G093@Z106 | K2 | OFFEN | GILT |
| ARC-C59 | Testphase für Angebote mit Umwandlung ohne Umgehung von Vereinbarung und Zahlung | GB3:G079@Z92 | K2 | OFFEN | GILT |
| ARC-C60 | Weiterempfehlung per persönlichem Link | GB3:G079@Z92 | K3 | OFFEN | GILT |
| ARC-C61 | Messenger-Begleitung: tägliche Kurznachricht über Telegram oder WhatsApp mit Link zum Schritt | GB3:G078@Z109 | K2 | OFFEN | GILT |
| ARC-C62 | Nachricht zum Schritt: Bezug zum Schritt, erscheint im Chat und am Schritt | GB4:G168@Z110 | K1 | GEBAUT 30.12. (Chat 19.12., Schrittbezug im Chat und am Schritt 30.12.; unabhängige Abnahme OFFEN) | GILT |
| ARC-C63 | Linsen im Assessment (Psychologie, Rhythmus und Saison, Ayurveda, TCM, Kontext und Ressourcen) mit Evidenzklasse; Fragen G5 Muster und G6 Freude | 73B nach 75 v1.1 NEU-A1 | K1 Fragen, K2 Auswertung | OFFEN | ABGELÖST durch 75 v2.0 NEU-B1, NEU-B2 (Abschnitt 8) |
| ARC-C64 | Korrektur-Modus: Vorbefüllung zeigen, fragen was nicht mehr stimmt und was fehlt, bei Widerspruch welche Angabe heute gilt, nur leere Felder neu; Wiederholungstakt täglich, wöchentlich, 14 Tage, 90 Tage | 75 NEU-A2 | K1 | OFFEN | GILT_MIT_ÄNDERUNG (Vorbefüllung aus Archiv, Takt nach 75 v2.0 §12) |
| ARC-C65 | Assessment-Import mit Teilen-Schaltern: ein Durchlauf ist SOV-Einrichtung und Arcava-Onboarding; Teilen je Area einzeln schaltbar; Selbstbild und Coach-Bild beide gespeichert; nur Zusammenfassung, nie Rohdaten; Widerruf sperrt sofort | 75 NEU-A3; 75 v2.0 §10 | K1 (zieht ARC-C07 vor) | TEIL (Doppelrolle wählbar, Teilen je Area, 19.12.; Import aus SOV und Widerruf OFFEN) | GILT_MIT_ÄNDERUNG (Schalter je Area, „je Linse“ entfällt) |
| ARC-C66 | Deterministische Journey-Auswahl mit Begründungssatz; Coach gibt frei; Grundlage der ersten JourneyVersion (ARC-C06) | 75 NEU-A4 | K1 | OFFEN | GILT_MIT_ÄNDERUNG (Regeln J1 bis J12 und Größen nach 75 v2.0 §8, Abschnitt 8) |
| ARC-C67 | Basis-Check und Screening: WHO-5, PHQ-4, Last je Area, Energie, Zustand, Schlaf, Chronotyp; nur Hinweis an Coach; Krisenpfad immer aktiv | 73B nach 75 v1.1 NEU-A6 | K1 | TEIL (Krisennummern im Akut-Bereich) | ABGELÖST in Teilen durch 75 v2.0 NEU-A6 (Abschnitt 8) |
| ARC-C68 | Coach-Assistent: Coach fragt, wie er mit einem Klienten umgehen soll; Antwort verweist auf Aktivität und Risikosignal und schlägt eine Nachricht vor; Coach entscheidet und sendet | GB6 G321/U1024, U1026 | K2 | OFFEN | GILT |
| ARC-C69 | Kursentwurf aus Lernziel und Quellen: bearbeitbar, speicherbar, an Revision gebunden bestätigt; Veröffentlichung erst nach Freigabe | GB6 G321/U1296, U1298, U1299, U1329, U1351 | K2 | OFFEN | GILT |

## 7 Neu aus 75 v2.0 ohne eigene ARC-Nummer

75 v2.0 Abschnitt 13 nennt NEU-B1 bis NEU-B4. 73B vergibt dafür keine ARC-Nummer. Sie werden hier als Bestandteil bestehender Fähigkeiten geführt, bis CEO_CONTROL eine Nummer vergibt. Keine neue Fähigkeit wird hier selbst nummeriert.

| Herkunft | Inhalt für Arcava | Trägt bei zu | Release |
|---|---|---|---|
| 75 v2.0 NEU-B1 | Konstitution und Ort: Prakriti etwa 30 Fragen (Kurzform 10), Vikriti 5 Fragen wöchentlich, Wohnort, Wetterzugang, Zeitzone, Kälte- und Hitzetoleranz als Etappe 1 des Onboardings; Scoring liegt in der KDB | ARC-C01, ARC-C02, ARC-C64 | K1 Erhebung, Scoring nach KDB-Lieferung |
| 75 v2.0 NEU-B2 | Zustand in Alltagssprache (acht Fragen aus §4.3), Guna-Vorschlag mit Bestätigung oder Korrektur, Abweichung als Lernsignal gespeichert, Regel versioniert | ARC-C53, ARC-C02 (Etappe 2), ARC-C21 | K1 Erhebung, K2 Routing |
| 75 v2.0 NEU-B3 | Präferenz getrennt von Konstitution je Methode, Brückenregel bei Kollision, sichtbar für Coach | ARC-C55, ARC-C66 | K2 |
| 75 v2.0 NEU-B4 | Wetter- und Saison-Routing | liegt bei SOV und KDB; Arcava zeigt nur das Ergebnis im Schritt | K2 |
| 75 v2.0 §3 | Etappen 0 bis 6 als Onboarding-Ablauf, Area-Reihenfolge Fundament (Rhythm, Body, Mind), Struktur (Finance, Admin, Home), Sinn (Relationships, Work, Spirit); Ausnahme akuter Finanzdruck | ARC-C01, ARC-C02 | K1 |
| 75 v2.0 §7 Etappe 3 | Kernfragen G1 Wunsch (3 Jahre und 60 Tage), G2 Problem, G3 Ressourcen, G4 Grenzen, G5 Intention, G6 Phase (Selbstbild) plus Impulse je Area | ARC-C02, ARC-C03 | K1 |

## 8 Widersprüche und Auflösung

| Nr | Widerspruch | Quellen | Auflösung hier |
|---|---|---|---|
| X1 | Linsen als Gliederung des Assessments (ARC-C63) gegen Archiv | 73B ARC-C63 (stützt sich auf 75 v1.1 NEU-A1); 75 v2.0 §11 A3 und §13 „NEU-A1 Linsen-Modul entfällt“ | 75 v2.0 gilt (jüngere Fassung, Regel R36 und R37 aus Doc 71). ARC-C63 bleibt als ABGELÖST stehen, Inhalt geht in NEU-B1 und NEU-B2 (Abschnitt 7). Aussagetypen Forschung, Tradition, Selbstbericht bleiben über KDB (R-A13). |
| X2 | WHO-5 und PHQ-4 als Screening (ARC-C67) | 73B ARC-C67; 75 v2.0 §11 A2 und §13 „NEU-A6 WHO-5 und PHQ-4 entfällt“ | Fragebögen WHO-5 und PHQ-4 entfallen. Es bleiben Last je Area (E2.5), Schlafzeiten (E2.7), Überlebensmodus (E2.3), Krisenpfad immer aktiv und ein assistives Risikosignal ohne Diagnose [D0354], getragen von ARC-C21. |
| X3 | Journey-Regel J12 | 73B ARC-C66 „Freude-Block je Woche wird nie gestrichen (J12)“; 75 v2.0 §8.2 J12 = Programmbeispiele und Reihenfolge im Coaching | Beides wird umgesetzt: Auswahlregeln J1 bis J12 nach 75 v2.0; der Freude-Block bleibt als eigene Regel (Kompass KOM-C58, SOV-C63). Die Nummer klärt CEO_CONTROL. |
| X4 | Felder D1 bis D14 für die Journey-Auswahl | 73B ARC-C66 nennt D1 bis D14; 75 v2.0 enthält keine D1 bis D14, sondern die Größen State, Kontext, Absicht, Zeithorizont, Persona, Risiko, Konstitution, Präferenz (§8.1) | Bau nach 75 v2.0 §8.1; die Zuordnung zu D1 bis D14 liefert CEO_CONTROL nach. |
| X5 | Teilen „je Area und je Linse“ | 73B ARC-C65; 75 v2.0 §10 | Teilen je Area; „je Linse“ entfällt mit X1. |
| X6 | Gebautes Assessment (Skalen) gegen Methode 05 | Code 46de6ca; 63 W1 | Methode 05 und 75 v2.0 gelten; Umbau ist Bauschritt 1. |
| X7 | Sitzungsreihenfolge Finance zuerst (Projektanweisung) gegen Körper zuerst (Archiv) | 75 v2.0 §3, §11 W12 | Körper zuerst, außer akuter Finanzdruck. |

## 9 Bauschritt 1 nach diesem Stand

ARC-C01, C02, C03, C04, C05, C06 mit den Inhalten aus Abschnitt 7 (Etappen 0 bis 3 und 6, Kernfragen G1 bis G6), dazu ARC-C54 (Sichtbarkeit, Standard privat) und ARC-C65 (Teilen je Area). Abnahme: Playwright-Durchlauf auf 390 Pixel und Desktop mit Screenshot je Schritt, unabhängige QS, eine Zeile Return-Log.

## 10 Stand Bauschritt 1 (19.12.2026)

Zweig claude/arcava-studio, apps/studio. E2E apps/studio/e2e/flow.mjs: 32 von 32 Prüfungen grün (Klient 390 px, Coach 1280 px).
Noch nicht gebaut aus 75 v2.0: Prakriti-Fragebogen (NEU-B1, wartet auf KDB-Scoring; erhoben werden Wohnort, Zeitzone, Kälte, Hitze),
Zustandsfragen 7 und 8 aus §4.3 (6 von 8 gebaut), Guna-Vorschlag mit Bestätigung, Etappe 5 Muster, Etappe 6 Sprint und Kalender.
Vorversion Kurz-Onboarding (Onboarding.tsx, onboarding_sessions) bleibt im Code und wird beim Coach als Vorversion angezeigt.

## 11 Stand Profil und Einstieg (19.12.2026, Doc 75A v1.2)

Gebaut und im E2E geprüft (apps/studio/e2e/flow.mjs, 56 von 56 grün):
- P1 Coach-Profil (/coach/profil, Pflicht vor der Klientenliste): Fachrichtung (11 Kacheln, Mehrfachwahl), Zielgruppe, eigene Methoden.
  Feste versionierte Tabelle apps/studio/lib/profile.ts (profil-tabelle-2026-12-19.1): Fachrichtung bestimmt KDB-Protokollfamilien,
  Schwerpunkt-Areas und Vertiefungsfragen. Heilkunde-Grenze [ERG, rechtlich prüfen]: Heilkundefragen und Beschwerden nur bei Heilpraktiker, TCM, Psychologie.
- P2 Personenprofil des Klienten: ein Satz, regelbasierter Vorschlag (Rückfall ohne LLM), Kacheln Lebensphase, Arbeitszeiten, Alter, Lebenslage.
  Profil wählt zusätzliche Problemkacheln (z. B. Schicht, Büro, Schule, Eltern).
- Ausgangslage A Ziel, B Baseline, C Alarm, D Halten; Belastung 0 bis 10, ab 7 Alarm-Angebot ohne Zwang; Feld Energie mal angenehm,
  Körpersignal und Körperkarte; Guna-Vorschlag nach Regel guna-v0 (für den Coach, Bestätigung durch Klient OFFEN).
- Ort mit Wetterfreigabe, Kälte und Hitze in 4 Stufen; Dosha-Kurzform 10 Fragen; komplette 30 Fragen plus Vikriti 5 in der ausführlichen Fassung.
  KDB-Wissen apps/studio/lib/kdb/konstitution.ts (kdb-prakriti-2026-12-19.1, kdb-vikriti-2026-12-19.1), Übernahme in die KDB offen.
- Zweig C: Problemliste nach Areas, drei wichtigste mit Rang, Erleichterung je Problem; Journey Woche 1 in Rangfolge des Klienten.
- Zweig A, B, D erzeugen vorbefüllte Ziel-Kandidaten; Modul-Vorschlag aus den KDB-Familien des Coach-Profils (deterministisch).
- Ausführliche Fassung (Doc 75 v2.0 Etappen 2 bis 5) nur auf Wunsch und nie im Alarm.
OFFEN: LLM-Vorschlag für das Personenprofil (braucht API-Schlüssel), Inhalte der KDB-Familien, Admin-Dashboard, Notion-Anbindung,
Klienten-Web-Dashboard, tägliche Kurzabfrage und 7-Tage-Mustervorschlag (75A §3), Bestätigung des Guna-Vorschlags durch den Klienten.

## 11a Stand Einstieg (01.01.2027)

Auftrag Doc 100, P7. Geprüft mit `e2e/einstieg.mjs` (20 Prüfungen, ein Durchlauf von Coach und Klient) und `tests/einstieg.test.ts`.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-C01 | Umsehen ohne Einwilligung, jede Seite überspringbar, Pause führt zur Tagesansicht, Weitermachen an derselben Stelle | GEBAUT |
| ARC-C01 | Erster Tag aus den eigenen Antworten, auch ohne Journey | GEBAUT |
| ARC-C01 | Erste Schritte für den Coach, Profil aufschiebbar | GEBAUT |

## 12 Stand Anfrage bis Kalender (01.01.2027)

Gebaut in `apps/studio`, geprüft mit erfundener KDB (`e2e/anfrage.mjs`, 77 Prüfungen). Die Zeilen oben bleiben unverändert, hier steht der Zuwachs.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-C15 | Aus einer Anfrage in eigenen Worten wird ein Vorschlag aus der KDB, der Coach gibt frei. Regelsuche ohne KI | TEIL |
| ARC-C30 | Übernommene Protokolle mit Zeitrahmen, Wochentagen, Uhrzeit, Abhaken und Kalenderdatei | TEIL (Abgleich mit dem eigenen Kalender OFFEN) |
| ARC-C55 | Gegenanzeigen und ihr Prüfstand stehen vor der Freigabe beim Coach, gesperrte Einträge sind nicht wählbar | TEIL (Abgleich mit den Angaben im Assessment bleibt beim Coach) |
| ARC-C57, ARC-C68 | Auswirkungen auf alle neun Bereiche mit vorher, nachher, Grund und Quelle. Der Coach streicht, der Klient wählt | TEIL |
| neu | Essensplan je Tag und Mahlzeit, Einkaufsliste folgt dem Plan. Beenden holt das frühere Essen zurück | GEBAUT |
| neu | Liste "Fehlt in der KDB" ohne Person | GEBAUT (Anzeige in der KDB-Werkstatt OFFEN) |
| CAP-BL-025 | Ressourcen: Je Weg stehen Minuten pro Woche und nötige Dinge beim Coach, passende Wege zuerst. Der Klient sagt freiwillig, was er hat, gefragt wird nur nach Nötigem aus dem Vorschlag | TEIL (Kosten in Euro und eine eigene Liste des Klienten OFFEN) |
| ARC-C04, CAP-BL-025 | Bestätigte Ziele stehen neben dem Vorschlag. Der Klient kann sie für die Dauer des Wegs auf später stellen, Beenden holt sie zurück, die Entscheidung des Coaches geht vor | GEBAUT (Journey-Schritte pausieren OFFEN) |
| CAP-BL-025 | Die 27 Domains stehen als Auswahl am Ziel, drei je Bereich. Frühere freie Einträge bleiben erhalten | GEBAUT |
| CAP-BL-026 | Sprachkarte je Weg: Der Coach streicht Rollen, der Klient wählt, wechselt oder schaltet ab, die Startseite zeigt Satz und Wort des Tages | GEBAUT (Form ist ein Vorschlag, in der echten KDB gibt es noch keine Karte) |

## 14 Stand Zurückgeholtes und Teilen je Schritt (01.01.2027)

Kennungen nach der Liste aller Capabilities vom 01.01.2027. Geprüft mit erfundenen Daten.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-NEU-01 | Pull Request 32 vom 22.12.2026 übernommen: tägliche und wöchentliche Schritte kommen wieder, der Entwurf speichert sich selbst, zwei Fenster überschreiben sich nicht. Neu dabei: Auch das Zeitbudget ist so gesichert | GEBAUT (`e2e/alltag.mjs`, `e2e/rhythmus.mjs`) |
| ARC-NEU-02, ARC-C54 | Klient widerruft den Fortschritt je Schritt, rückwirkend und auch für frühere Schritte. Der Coach sieht danach weder Zeitpunkt noch Bewertung noch Reflexion, in keiner Ansicht und in keinem Hinweis | TEIL (`e2e/teilen.mjs`; Schutz durch Anmeldung OFFEN) |
| ARC-NEU-02 | Der Coach zieht Material zurück, mit Grund und wieder aufhebbar. Der Klient bekommt den Link sofort nicht mehr, auch in alten Versionen und im Akut-Protokoll | GEBAUT (`e2e/material.mjs`) |

## 15 Stand Zugang und Übernahme aus SOV (02.01.2027)

Etappe 2 aus PB-ARCAVA-20270101-02. Geprüft lokal mit erfundenen Daten, `e2e/zugang.mjs` (37 Prüfungen), `e2e/bereiche.mjs` (55) und `npm test`. Die Abschnitte oben bleiben unverändert, hier steht der Zuwachs. Die unabhängige Abnahme steht aus.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-C43, ARC-C54 | Anmeldung für Coach, Verwaltung und Klient mit Einmallink, Geräte abmeldbar | GEBAUT (Mailversand OFFEN) |
| ARC-C56, ARC-NEU-15 | Coach sieht nur eigene Klienten und Journeys, Haupt-Coach, Vertretung mit Enddatum, mögliche doppelte Klienten | GEBAUT |
| ARC-C07, ARC-C65, SOV-C29, PK-8 | Klient lädt seinen Stand aus SOV, Vorschau, Auswahl je Bereich, nur Zusammenfassung. Widerruf je Bereich und für alle Antworten wirkt sofort | TEIL (Import per Datei, der Fragebogen in Arcava bleibt daneben; Coach-Bild zurück nach SOV OFFEN) |
| ARC-C13, ARC-C55 | Schritt aus der KDB mit Kennzeichen, Abgleich mit Assessment und SOV, Halt vor Veröffentlichen, Zuweisen und Umstellen | GEBAUT (nur KDB-Schritte, Abgleich über Stichwörter) |
| ARC-C24 | Material und Profil beim Klienten, eigene Angaben änderbar | GEBAUT |
| ARC-C25 | Anleitung als Liste und eigene Aufgabe je Schritt | GEBAUT |
| ARC-C26 | Verlauf je Bereich über acht Wochen für Klient und Coach | GEBAUT |
| ARC-C44 | Fehlerseite, unbekannte Adresse, Ladehinweis, kein Zugriff | GEBAUT |
| ARC-NEU-11 | Zurückgezogene KDB-Quelle: Hinweis am Schritt, am laufenden Weg und beim Coach | GEBAUT |
| ARC-NEU-21 | Coach wählt Vertiefungsfragen an und ab und ergänzt eigene | GEBAUT |
| ARC-NEU-23 | Geführte Aufnahme: Vereinbarung, Einladung, erste Anmeldung, jederzeit unterbrechbar | GEBAUT (Vereinbarung ist eine Angabe des Coaches, kein Vertrag in der App) |
| ARC-NEU-31, ARC-NEU-38 | Schritt mit Gegenanzeige oder zurückgezogener Quelle mit einem Klick ersetzen. Eine zurückgezogene Quelle sperrt die Veröffentlichung | GEBAUT (Ersatz kommt aus demselben Bereich, die KDB nennt noch keinen festen Ersatz je Protokoll) |
| ARC-NEU-37 | Einwilligung widerrufen: nichts Neues wird gespeichert, auch nicht aus alten Fenstern, der Coach sieht weder Antworten noch Fortschritt | GEBAUT |

## 16 Stand Bild je Journey (02.01.2027)

Auftrag P22 aus Doc 106, Punkte 1 bis 4 und 6, dazu das gemeinsame Bild aus P23. Geprüft lokal mit erfundenen Daten, `tests/wochen.test.ts` und `e2e/bild.mjs` (23 Prüfungen). Die unabhängige Abnahme steht aus.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-C26 | Geplant und gemacht je Woche, nach der Version und Phase, die damals galt. Umstellen speichert den Tag | GEBAUT |
| ARC-C26 | „Jeden Schritt einmal gemacht“ und „diese Woche 5 von 7“ stehen getrennt | GEBAUT |
| ARC-C26, ARC-C10 | Seite Fortschritt als Bild: Satz, Weg, Getanes je Woche (7 Tage, 4 Wochen, ganze Journey), nächster Schritt. Dasselbe Bild beim Coach im Überblick | TEIL (Befinden, Messwerte und was hilft folgen mit P14 und P20) |
| ARC-C13 | Coach setzt bei „mehrmals pro Woche“, an wie vielen Tagen | GEBAUT |

## 17 Stand Stufen (02.01.2027)

Auftrag P26 aus Doc 107, Punkte 1 bis 3. Geprüft lokal mit erfundenen Daten, `tests/stand.test.ts`, `tests/stufen.test.ts` und `e2e/stufen.mjs` (23 Prüfungen). Die unabhängige Abnahme steht aus.

| ID | Zuwachs | Ist |
|---|---|---|
| ARC-NEU-06 | Stufe je Journey mit Filter. Ältere Journeys stehen unter „Noch nicht eingeordnet“ | GEBAUT |
| ARC-NEU-06 | Coach setzt den Stand je Bereich mit einem Tipp, auf Wunsch mit Grund. Datum und Name stehen im Verlauf | GEBAUT |
| ARC-NEU-06 | Startwert aus dem Assessment: „Was läuft schon von selbst?“, höchstens drei Bereiche, im Alarm keine Frage | GEBAUT |
| ARC-NEU-06 | Hinweis beim Zuweisen, wenn Grundpfeiler offen sind. Der Knopf bleibt derselbe | GEBAUT |
| ARC-NEU-06 | Vorschlag aus der KDB, Stand für den Klienten, „Das sehe ich anders“, Stand im Dashboard | FOLGT mit P20 und P23 |

App-Zeit: Der Klient beantwortet einmal im Assessment bis zu drei Fragen mit je einem Tipp, geschätzt 20 Sekunden. Im Alltag fragt die App nicht danach. Fehlt die Antwort, steht beim Coach „offen“.

## 18 Stand Messwerte, Rückblick, Wetter (02.01.2027)

Auftrag P14 aus Doc 103. Geprüft lokal mit erfundenen Daten, `tests/messwerte.test.ts` und `e2e/messwerte.mjs` (31 Prüfungen, Wetter aus einem Ersatzdienst). Der echte Wetterdienst war aus der Bauumgebung nicht erreichbar und ist ungeprüft. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Messwerte je Ziel oder Journey, vom Klienten, je Messgröße freizugeben | GEBAUT | Aus eigenem Antrieb, geschätzt 10 Sekunden je Wert. Keine Erinnerung, Lücken bleiben Lücken |
| Bestwert mit Datum und dem davor, aus den Werten berechnet | GEBAUT | Keine, nur Anzeige |
| Wochenrückblick und Rückblick am Meilenstein für Klient und Coach | GEBAUT | Keine, nur Anzeige |
| Wetter am Ort, Tageslicht, Mond, nur nach einem Ja | GEBAUT | Keine, die Erlaubnis steht im Einstieg |
| Schritt für draußen oder drinnen, freie Zeit von Hand | GEBAUT | Ein Tipp, wenn der Klient will, geschätzt 3 Sekunden |

## 19 Stand Methodenangebot (02.01.2027)

Auftrag P17 aus Doc 104 und P29 Punkt 2. Geprüft lokal mit erfundenen Daten, `tests/lernen.test.ts`, `tests/skills.test.ts` und `e2e/lernen.mjs` (37 Prüfungen). In der echten KDB ist noch kein Skill freigegeben. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Coach schaltet Methoden je Skill an und ergänzt eigene | GEBAUT | Keine für Klienten |
| Klient sieht nur Angebotenes, eine ist festgelegt, mehrere zur Wahl | GEBAUT | Einmal je Skill, geschätzt 60 Sekunden, nicht im Tagesfenster. Ohne Wahl passiert nichts, keine Mahnung |
| Entwurf aus der Wahl, vor dem Zuweisen änderbar | GEBAUT | Keine für Klienten |
| Methoden gegen Hürden, sobald die KDB den Skill dazu freigibt | GEBAUT, INHALT FEHLT | Wie oben |

## 20 Stand kurze Fenster (02.01.2027)

Auftrag P32 Punkt 1 aus Doc 109. Geprüft lokal mit erfundenen Daten, `tests/fenster.test.ts` und `e2e/fenster.mjs` (30 Prüfungen). Die Zeit ist geschätzt, nicht mit einer Person gestoppt. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Morgens und abends höchstens drei Fragen aus einer Stelle | GEBAUT | Geschätzt 30 bis 60 Sekunden je Fenster. Lücken bleiben Lücken |
| Fenster wählen, „Reicht für heute“, einzelne Fragen abstellen | GEBAUT | Einmalig |
| Coach schlägt Fragen vor, höchstens drei gleichzeitig | GEBAUT | Zählt ins Budget, 5 bis 20 Sekunden. Ohne Antwort „keine Daten“ |
| Eigene Frage zu einem festen Moment | GEBAUT in der App, Meldung fehlt | Ein Tipp |

## 21 Stand Reize und Gewohnheiten (02.01.2027)

Auftrag P20 aus Doc 105, dazu P26 Punkt 4. Geprüft lokal mit erfundenen Daten über vier Wochen, `tests/reize.test.ts`, `tests/alternativen.test.ts` und `e2e/reize.mjs` (46 Prüfungen). Der echte KDB-Export enthält noch keine Übung mit Bedürfnis-Angaben, deshalb bleiben Alternativen und Vorschläge bis dahin leer. Die Zeit ist geschätzt, nicht gestoppt. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Bedürfnis, Körpercheck, höchstens drei Alternativen, „Ich mache es trotzdem“ | GEBAUT, INHALT FEHLT | Geschätzt 15 Sekunden, nur wenn man es selbst öffnet |
| Abends eine Rückfrage zum letzten offenen Eintrag | GEBAUT | Zählt ins Budget, ein Tipp |
| Freigabe je Eintrag, Notizen getrennt | GEBAUT | Einmalig |
| Bild beim Coach: was, wann, wird es besser, was hilft | GEBAUT | Keine für Klienten |
| Vorschläge mit Betreuungshinweis, Übernahme in den Entwurf | GEBAUT, INHALT FEHLT | Keine für Klienten |
| Nächster Schritt aus den Stufen nur für den Coach | GEBAUT, INHALT FEHLT | Keine für Klienten |

## 22 Stand Überblick für Coaches (02.01.2027)

Aufträge P23 und P26 Punkt 5 und 6. Geprüft lokal mit erfundenen Daten, `tests/lage.test.ts`, `tests/stand.test.ts` und `e2e/ueberblick.mjs` (35 Prüfungen). Ob ein Coach die Lage in einer Minute erfasst, ist nicht mit einer Person geprüft. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Vier Antworten je Klient, nur aus Geteiltem | GEBAUT | Keine für Klienten |
| Tage einer Woche hinter jeder Säule, alle Messwerte aufklappbar | GEBAUT | Nur Anzeige |
| Was hilft und was zu viel war, ab drei Bewertungen | GEBAUT | Nur Anzeige |
| Druckseite für das Gespräch | GEBAUT | Keine für Klienten |
| Laufende Journeys auf der Startseite des Coaches | GEBAUT | Keine für Klienten |
| Stand in freundlichen Worten, „Das sehe ich anders“ | GEBAUT | Ein Satz, nur auf eigenen Wunsch |

## 23 Stand Vorbereitung und Muster (02.01.2027)

Auftrag P29 Punkte 1, 3 und 4 aus Doc 108. Geprüft lokal mit erfundenen Daten, `tests/vorbereitung.test.ts` und `e2e/vorbereitung.mjs` (30 Prüfungen). Die KDB hat noch keine freigegebene Vorbereitung, die Vorschläge dort sind Entwürfe. Die Zeit ist geschätzt. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Vorbereitung und Wenn-dann-Satz am Schritt, Vorschlag aus der KDB | GEBAUT, INHALT FEHLT | Keine für Klienten |
| Am Vorabend abhaken, höchstens drei Punkte | GEBAUT | Zählt ins Budget, geschätzt 10 Sekunden |
| Eigene Fassung des Klienten | GEBAUT | Nur auf eigenen Wunsch |
| Muster mit beiden Zahlen, Freigabe für den Coach | GEBAUT | Ein Tipp, nur auf eigenen Wunsch |
| „Was kam dir zuletzt dazwischen?“ in der Gesprächsvorbereitung | GEBAUT | Ein Satz vor dem Gespräch |

## 24 Stand ruhige Meldungen und Wochenübersicht (02.01.2027)

Auftrag P32 Punkte 2 bis 5 aus Doc 109. Geprüft lokal mit erfundenen Daten, `tests/meldung.test.ts`, `tests/auffaellig.test.ts` und `e2e/woche.mjs` (29 Prüfungen, zehn Testklienten mit drei Auffälligkeiten). Nicht geprüft ist, ob eine fremde Person dafür höchstens 20 Minuten braucht. Die unabhängige Abnahme steht aus.

| Zuwachs | Ist | App-Zeit |
|---|---|---|
| Höchstens eine gesammelte Meldung am Tag, Ton nach Wahl, abschaltbar | GEBAUT, VERSAND FEHLT | Ein Satz, ein Tipp |
| Coach-Wochenübersicht mit Satz, Vorschlag und „Erledigt“ | GEBAUT | Keine für Klienten |
| „Braucht dich heute“ nur mit Dringendem | GEBAUT | Keine für Klienten |
| Hilfe und Krisenhinweis bei Notfallworten in Nachricht, Reflexion und Gesprächsseite | GEBAUT | Nur im Notfall, zählt nicht ins Budget |
| Diktieren nur über die Handytastatur | GEBAUT | Verkürzt das Tippen |
