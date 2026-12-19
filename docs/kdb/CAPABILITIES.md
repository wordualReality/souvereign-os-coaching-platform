# KDB CAPABILITIES

Stand 19.12.2026. Kanonische Fähigkeitsliste der Knowledge and Protocol Database.
Quellen (Drive): 64_BAUPLAN_KDB_v1.0 (KDB-C01 bis C26), 73B_BAUPLAN_NACHTRAG_ABDECKUNG_v1.0 (KDB-C27 bis C30, Einzelzuordnung im Sheet 73B_ABDECKUNG, Prüflauf KDB), 75_ASSESSMENT_ONBOARDING_DESIGN_v2.0 §9, 71_VERFASSUNG_ARBEIT_MIT_AYDIN_v1.0.
Hinweis: Diese Datei liegt auf dem Zweig claude/arcava-studio, weil Arcava die KDB-Felder liest. Der KDB-Bau-Thread übernimmt sie in seinen Zweig; Änderungen nur dort.
Bei Widerspruch gilt die jüngere Fassung; nichts wird gestrichen (Doc 71 D1).

## 1 Wissensmodell

| ID | Fähigkeit | Quelle | Release | Ist (laut 64) |
|---|---|---|---|---|
| KDB-C01 | Taxonomie 9 Areas, 27 Domains, 69 Module als katalog.json, versioniert | Ökosystem-Modell | K1 | TEIL |
| KDB-C02 | Tiefe Subdomains: Anatomie, Organe, Hormone, Nervensystem; Karriere und Berufe; Finanzen | DB Architect 5 | K1 Gerüst, K2 Tiefe | OFFEN |
| KDB-C03 | Lebenslagen und Berufsprofile als Filter | DB Architect 5 | K2 | OFFEN |
| KDB-C04 | Protokoll mit Schritten, Dauer, Häufigkeit, Voraussetzung, Gegenanzeige, Zielmodul, Evidenzklasse, Quelle, Version | SQL001, c08 Schemas | K1 | TEIL |
| KDB-C05 | Programm als Folge von Protokollen über Wochen, Vorlage für Journeys | Aydin | K1 | OFFEN |
| KDB-C06 | Wissensartikel je Modul | Aydin „Wikis“ | K1 | OFFEN |
| KDB-C07 | Ressourcen: Bücher, Rezepte, Videos, Kurse | Kompass 19, 20 | K1, Kurse K2 | OFFEN |
| KDB-C08 | Akut-Protokolle mit Kennung für Arcava ARC-C22 und SOV | Arcava Akut | K1 | TEIL |
| KDB-C09 | Morgen-Check-in als erstes vollständiges Protokoll | PD01 | K1 | TEIL |
| KDB-C10 | Traditionelle Methoden mit Kennzeichnung „Tradition, nicht Forschung“ | c08 Verträge | K1 Kennzeichnung, K2 Inhalte | TEIL |

## 2 Werkstatt

| ID | Fähigkeit | Quelle | Release | Ist |
|---|---|---|---|---|
| KDB-C11 | Knowledge Studio: Quelle, Entwurf, Feedback, Revision, Vergleich, Suche | LOCAL_PROTOCOL_AUTHORING | K1 | TEIL |
| KDB-C12 | Werkstatt bedienbar für Aydin: Formular, Symbole, deutsch, mobil | Aydin | K1 | OFFEN |
| KDB-C13 | Prüfung und Freigabe mit Status und Verantwortlichem | P08, P09, P13 | K1 | TEIL |
| KDB-C14 | Herkunft und Rechte je Quelle | P08, O1 | K1 | GEBAUT offline |
| KDB-C15 | Import aus YouTube-Transkripten, Kursen, archive.org, PDFs mit KI-Entwurf | Delivery Architect | K2 | OFFEN |
| KDB-C16 | Import vorhandener Area-GPT-Stände und Notion-Protokolle (nicht privat) | Inventur | K1 | OFFEN |
| KDB-C17 | Lebenszyklus: neu prüfen, zurückziehen, ersetzen | P09, LC01 bis LC03 | K2 | GEBAUT offline |

## 3 Ausgabe an die Apps

| ID | Fähigkeit | Quelle | Release | Ist |
|---|---|---|---|---|
| KDB-C18 | Export katalog.json und protokolle.json mit Version und Prüfsumme | E2 | K1 | OFFEN |
| KDB-C19 | Lese-Schnittstelle mit Mandantengrenze (gehostet) | P07, PA05 | K2 | TEIL |
| KDB-C20 | Empfehlung passender Protokolle und Programme mit Begründung | Kompass 03 | K2 | OFFEN |
| KDB-C21 | KDB-Chat nur mit Quelle | Aydin | K2 | OFFEN |
| KDB-C22 | Belastungsregel: leichter bei „zu viel“ | PROTOCOL_LOAD_DOWNGRADE_V11 | K1 | TEIL |
| KDB-C23 | Lokales Sprachmodell für den KDB-Chat | Aydin | K3 | OFFEN |

## 4 Öffnung

| ID | Fähigkeit | Quelle | Release | Ist |
|---|---|---|---|---|
| KDB-C24 | Coach-eigene Protokolle getrennt vom geprüften Katalog | Arcava W6 | K2 | OFFEN |
| KDB-C25 | Partner und Affiliate je Ressource | Arcava C36 | K3 | OFFEN |
| KDB-C26 | Automatische Abläufe (n8n) für Import und Prüfung | n8n/kdb-dev | K3 | TEIL (inaktiv) |

## 5 Neu aus 73B (KDB-C27 bis C30)

| ID | Fähigkeit | Quelle (Register) | Release | Gültigkeit |
|---|---|---|---|---|
| KDB-C27 | Linsen-Tags je Protokoll und Artikel (Psychologie, Rhythmus und Saison, Ayurveda, TCM, Kontext und Ressourcen) plus Evidenzklasse FORSCHUNG, TRADITION, SELBSTBERICHT, COACH | 73B nach 75 v1.1 NEU-A1 | K1 | GILT_MIT_ÄNDERUNG: Linsen als Gliederung entfallen (75 v2.0 §13); es bleiben Aussagetyp und Evidenzklasse [D0298] [D0323] sowie dosha_tag, tcm_tag, guna_tag aus KDB-C28 |
| KDB-C28 | Pflichtfelder je Protokoll und Programm: passt_zu_phase, zielzustand, guna_tag, dosha_tag, tcm_tag, tageszeit, saison, ort, ausstattung, kosten, intensitaet, bereitschaft_min, akut_tauglich, kpi, beschreibung, medien; erste 9 Journey-Vorlagen, je Area eine für Phase S | 75 NEU-A5 | K1 | GILT_MIT_ÄNDERUNG: ergänzt um 75 v2.0 §9 (Abschnitt 6) |
| KDB-C29 | Programmtyp problemlösend oder wissensbezogen, Kette Area, Modul, Subdomain, Programm, Protokoll; Problemprofil als Einstieg | A2888, A2892, A2894 | K1 Typ und Kette, K2 Problemprofile | GILT |
| KDB-C30 | Ernährungswissen: saisonal, regional, Pflanzenprofile, TCM und Ayurveda als versionierte Inhalte mit Evidenzklasse, ohne persönliche Empfehlung, ohne Diagnose | A2921, GB5:G242@Z80, Z81, Z82 | K2 | GILT |

## 6 Ergänzung KDB-C28 nach 75 v2.0 §9

Zusätzliche Pflichtfelder je Protokoll: doshaAffinity und doshaContraindicated; Guna benötigt und Guna-Wirkung; Zustand vorher und nachher; Mondzyklus und Zeitrahmen; Wetteranpassung; Yang-Seite und Yin-Seite; equipmentRequired; estimatedDurationSeconds je Schritt; evidenceLevel und Aussagetyp (Evidenz, Tradition, Selbstbericht); Relationen REQUIRES, ADAPTS, CONTRAINDICATED_WITH, ENHANCES; erwartete Effekte; Wofür stabilisiert, öffnet, skaliert; Modul-Tag; Varianten IDEAL, STANDARD, MINIMAL; Quelle, Version, Inhalts-Hash, Rechte; Sicherheitsstufe mit Progression erst nach Abklärung.
Dazu aus 75 v2.0 NEU-B1: deterministisches, versioniertes Prakriti-Scoring (etwa 30 Fragen, Kurzform 10) und Vikriti-Kurzcheck (5 Fragen) [D0469].
Regel: Die KDB hält Wissen, keine persönlichen Assessmentdaten [D0318]; SOV und Arcava lesen dieselbe veröffentlichte Protokollquelle [D0531].
