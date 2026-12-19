// Katalog für das Assessment. Quelle: 05_ASSESSMENT_METHODE_v1.0 §6 und
// 75_ASSESSMENT_ONBOARDING_DESIGN_v2.0 §3, §4.3, §7. Fundstellen [Dxxxx] aus Sheet 76.
// Enthält keine Pilotdaten. Später ersetzt durch katalog.json aus der KDB (KDB-C01, KDB-C18).

export const KATALOG_VERSION = "arcava-assessment-2026-12-19.1";

export type AreaKey = "rhythm" | "body" | "mind" | "finance" | "admin" | "home" | "relationships" | "work" | "spirit";

export type AreaDef = { key: AreaKey; label: string; gruppe: "Fundament" | "Struktur" | "Sinn"; icon: string; impulse: { id: string; frage: string }[] };

// Reihenfolge nach R-A3 [D0684]: Fundament, Struktur, Sinn.
export const AREAS: AreaDef[] = [
  { key: "rhythm", label: "Rhythmus", gruppe: "Fundament", icon: "◐", impulse: [
    { id: "zeiten", frage: "Wann stehst du auf, wann gehst du schlafen, wann ist Bildschirmende?" },
    { id: "energiekurve", frage: "Wann am Tag hast du die meiste Energie, wann die wenigste?" },
    { id: "abendstoerer", frage: "Was stört deinen Abend am häufigsten?" },
    { id: "tragende_routinen", frage: "Welche Routinen tragen schon?" },
  ] },
  { key: "body", label: "Körper", gruppe: "Fundament", icon: "♥", impulse: [
    { id: "baseline", frage: "Wie fit bist du gerade, und welches Trainingsziel hast du?" },
    { id: "verdauung", frage: "Wie fühlst du dich nach dem Essen?" },
    { id: "ernaehrung", frage: "Wie isst du gerade, fastest du, welche Cravings hast du?" },
    { id: "vorsorge", frage: "Welche Vorsorge ist offen (z. B. Zahnarzt)?" },
  ] },
  { key: "mind", label: "Kopf", gruppe: "Fundament", icon: "✦", impulse: [
    { id: "ballast", frage: "Was beschäftigt deinen Kopf gerade am meisten?" },
    { id: "aufschieben", frage: "Wobei schiebst du auf, weil es zu viel wirkt?" },
    { id: "freude", frage: "Wobei vergisst du die Zeit?" },
    { id: "lernen", frage: "Was willst du lernen?" },
  ] },
  { key: "finance", label: "Finanzen", gruppe: "Struktur", icon: "€", impulse: [
    { id: "lage", frage: "Grob: eher stabil oder akuter Druck?" },
    { id: "reserve", frage: "Wie viele Monate reichen deine Rücklagen ungefähr?" },
    { id: "einnahmen", frage: "Woher kommt dein Einkommen gerade?" },
  ] },
  { key: "admin", label: "Alltag und Pflichten", gruppe: "Struktur", icon: "✉", impulse: [
    { id: "faelle", frage: "Welche offenen Fälle hast du, mit nächstem Schritt und Frist?" },
    { id: "last", frage: "Wie sehr belasten dich offene Briefe, Verträge, Behörden?" },
  ] },
  { key: "home", label: "Zuhause", gruppe: "Struktur", icon: "⌂", impulse: [
    { id: "umfeld", frage: "Wie wohl fühlst du dich in deiner Wohnung?" },
    { id: "schlafumgebung", frage: "Wie ist deine Schlafumgebung?" },
    { id: "kueche", frage: "Was hast du an Vorräten und Küche?" },
  ] },
  { key: "relationships", label: "Beziehungen", gruppe: "Sinn", icon: "∞", impulse: [
    { id: "bereiche", frage: "Wie geht es dir mit Familie, Partnerschaft, Freundschaft, Gemeinschaft?" },
    { id: "energie", frage: "Welche Kontakte geben dir Energie, welche kosten sie?" },
    { id: "grenzen", frage: "Wo fällt dir Nein-Sagen schwer?" },
  ] },
  { key: "work", label: "Arbeit", gruppe: "Sinn", icon: "▲", impulse: [
    { id: "richtung", frage: "Wohin soll es beruflich gehen?" },
    { id: "alltag", frage: "Wie sieht dein Arbeitsalltag aus, wie viele Stunden pro Woche?" },
  ] },
  { key: "spirit", label: "Sinn und Spiritualität", gruppe: "Sinn", icon: "☼", impulse: [
    { id: "ziel", frage: "Was ist dein spirituelles Ziel?" },
    { id: "praxis", frage: "Welche Praxis hast du schon, und wie fühlst du dich danach?" },
  ] },
];

// Kernfragen je Area, Etappe 3 [D0016].
export const KERNFRAGEN = [
  { id: "g1", kurz: "Wunsch", frage: "Wo willst du in diesem Bereich in drei Jahren stehen, und was soll in 60 Tagen anders sein?" },
  { id: "g2", kurz: "Problem", frage: "Was hakt gerade am meisten?" },
  { id: "g3", kurz: "Ressourcen", frage: "Was hast du schon, das hilft?" },
  { id: "g4", kurz: "Grenzen", frage: "Was geht gerade nicht, zeitlich, körperlich, finanziell?" },
  { id: "g5", kurz: "Intention", frage: "Wie willst du dich in diesem Bereich innerlich fühlen?" },
] as const;

export const SELBSTPHASE = [
  { v: "alarm", l: "Alarm" }, { v: "stabil", l: "Stabil" }, { v: "wachstum", l: "Wachstum" },
] as const;

// Etappe 2, Zustand in Alltagssprache [D0669] [D0216] (75 v2.0 §4.3).
export const ZUSTAND = [
  { id: "erregung", frage: "Wie aufgedreht bist du gerade?", stufen: ["ruhig", "wach", "hibbelig", "getrieben"] },
  { id: "valenz", frage: "Wie fühlt sich der Tag an?", stufen: ["schwer", "neutral", "gut", "klar"] },
  { id: "kohaerenz", frage: "Wie sortiert ist dein Kopf?", stufen: ["Nebel", "durcheinander", "geht", "klar"] },
  { id: "kontrolle", frage: "Machst du, was du dir vorgenommen hast, oder ziehen dich Schleifen?", stufen: ["Schleifen", "eher Schleifen", "eher nach Plan", "nach Plan"] },
  { id: "sozial", frage: "Fühlst du dich mit Menschen sicher oder eher allein?", stufen: ["allein", "eher allein", "eher sicher", "sicher"] },
  { id: "sinn", frage: "Weißt du heute, wofür?", stufen: ["nein", "vage", "ja"] },
] as const;

export const UEBERLEBEN = ["Aufbau", "gemischt", "Feuerlöschen"] as const; // E2.3 [D0413]
export const STRESSOREN = ["emotional", "Geld", "rechtlich", "Gesundheit", "Familie", "Arbeit"] as const; // E2.4 [D0140]

export const ETAPPEN = [
  { n: 0, titel: "Willkommen und Einwilligung" },
  { n: 1, titel: "Ort und Konstitution" },
  { n: 2, titel: "Zustand heute" },
  { n: 3, titel: "Erstgespräch je Bereich" },
  { n: 4, titel: "Zeit und Präferenzen" },
] as const;

export const KAPAZITAET_PUFFER = 0.2; // Methode 05 §5F [D0373]
export const MAX_AKTIVE_ZIELE_JE_AREA = 3; // [D0251]
export const W_MINIMALZIEL_MIN_PRO_TAG = 15; // Methode 05 §4

// ---------------------------------------------------------------------------
// Einstieg nach Doc 75A v1.1: Ausgangslage, vier Zweige, nur Antippen.
// ---------------------------------------------------------------------------
export type Ausgangslage = "ziel" | "baseline" | "alarm" | "halten";
export const AUSGANGSLAGEN: { v: Ausgangslage; buchstabe: string; titel: string; beispiel: string; icon: string }[] = [
  { v: "ziel", buchstabe: "A", titel: "Ziele erreichen", beispiel: "z. B. 100 Klimmzüge in drei Monaten", icon: "◎" },
  { v: "baseline", buchstabe: "B", titel: "Zurück auf meine Baseline", beispiel: "Ich war schon mal stabiler", icon: "↺" },
  { v: "alarm", buchstabe: "C", titel: "Raus aus dem Alarm", beispiel: "Gerade brennt es", icon: "!" },
  { v: "halten", buchstabe: "D", titel: "Meinen Stand halten", beispiel: "Läuft gut, soll so bleiben", icon: "=" },
];
export const ALARM_SCHWELLE = 7; // 75A §2 [ERG], im Pilot kalibrieren

// Zustand als Feld Energie mal angenehm, 5 mal 5 [D0216].
export const FELD_STUFEN = 5;
// Was meldet der Körper (75 v2.0 §4.3 Somatik) und Körperkarte (75A §2) [D0226] [D0631].
export const KOERPER_SIGNAL = ["Schmerz", "Kälte", "Schwere", "nichts", "frisch"] as const;
export const KOERPER_KARTE = ["Kopf", "Nacken", "Schultern", "Brust", "Bauch", "Rücken", "Hüfte", "Beine"] as const;

export const GUNA_REGEL_VERSION = "guna-v0-2026-12-19"; // 75 v2.0 §4.4 [ERG], versioniert [D0261]
/** Ableitung v0 aus dem Feld und dem Körpersignal. Ohne eindeutige Lage kein Guna, sondern Rückfrage [D0260]. */
export function gunaVorschlag(feld: { energie: number; angenehm: number } | null, koerper: string[]): "Sattva" | "Rajas" | "Tamas" | "" {
  if (!feld) return "";
  const { energie: e, angenehm: a } = feld;
  if (e >= 3 && a <= 1) return "Rajas";
  if (e <= 1 && (a <= 2 || koerper.includes("Schwere"))) return "Tamas";
  if (e >= 1 && e <= 3 && a >= 3 && !koerper.includes("Schmerz")) return "Sattva";
  return "";
}

// Zweig A Ziel [D0070] [D0038] [D0100] [D0505] [D0078]
export const ZIEL_BEISPIELE = [
  { area: "body" as AreaKey, text: "Klimmzüge schaffen", einheit: "Wiederholungen" },
  { area: "body" as AreaKey, text: "Laufen", einheit: "km am Stück" },
  { area: "body" as AreaKey, text: "Gewicht", einheit: "kg" },
  { area: "rhythm" as AreaKey, text: "Früher schlafen", einheit: "Uhr" },
  { area: "finance" as AreaKey, text: "Rücklage aufbauen", einheit: "Euro" },
  { area: "work" as AreaKey, text: "Projekt fertigstellen", einheit: "Prozent" },
  { area: "mind" as AreaKey, text: "Etwas lernen", einheit: "Stunden pro Woche" },
  { area: "spirit" as AreaKey, text: "Tägliche Praxis", einheit: "Minuten am Tag" },
];
export const ZEITRAUM_WOCHEN = [4, 8, 12, 26] as const;

// Zweig B Baseline [D0191] [D0587] [D0570]
export const BASELINE_KACHELN = [
  { v: "schlaf", l: "Schlaf", icon: "☾", area: "rhythm" as AreaKey },
  { v: "energie", l: "Energie", icon: "⚡", area: "body" as AreaKey },
  { v: "form", l: "Form", icon: "♥", area: "body" as AreaKey },
  { v: "ruhe", l: "Ruhe", icon: "≈", area: "mind" as AreaKey },
  { v: "struktur", l: "Struktur", icon: "▦", area: "rhythm" as AreaKey },
];
export const BASELINE_WANN = ["vor ein paar Monaten", "vor etwa einem Jahr", "vor mehreren Jahren"] as const;
export const BASELINE_GETRAGEN = ["feste Schlafzeit", "Sport", "Morgenroutine", "gesund kochen", "Meditation", "Natur", "Wochenplanung", "weniger Handy"] as const;

// Zweig C Alarm: Problemliste nach Areas [D0171] [D0010] [D0014] [D0040] [D0152] [D0125] [D0105] [D0044] [D0168] [D0051] [D0106] [D0148]
export type Problem = { id: string; area: AreaKey; l: string; icon: string; erleichterung: string[] };
export const PROBLEME: Problem[] = [
  { id: "rhythmus_fehlt", area: "rhythm", l: "kein Tagesrhythmus", icon: "◐", erleichterung: ["feste Aufstehzeit an 3 Tagen", "ein fester Block am Vormittag", "Abend ohne Termin"] },
  { id: "schlaf_schlecht", area: "rhythm", l: "schlafe schlecht", icon: "☾", erleichterung: ["Bildschirm aus 30 Min vor dem Schlafen", "feste Bettzeit an 4 Abenden", "Abend-Atmung 5 Min"] },
  { id: "abend_scrollen", area: "rhythm", l: "Scrollen oder Spiele am Abend", icon: "▢", erleichterung: ["Handy ab 22 Uhr außer Reichweite", "Ersatz: 10 Min lesen", "App-Limit setzen"] },
  { id: "schmerzen", area: "body", l: "Schmerzen", icon: "✚", erleichterung: ["Arzttermin machen", "täglich 10 Min sanfte Bewegung", "Wärme am Abend"] },
  { id: "heisshunger", area: "body", l: "Heißhunger", icon: "◒", erleichterung: ["warmes Frühstück", "regelmäßige Mahlzeiten", "Süßes nicht im Haus"] },
  { id: "erschoepft", area: "body", l: "erschöpft", icon: "▽", erleichterung: ["20 Min draußen am Tag", "ein Mittagstief-Nickerchen", "eine Sache weniger pro Tag"] },
  { id: "unruhe", area: "mind", l: "innere Unruhe", icon: "≋", erleichterung: ["Akut-Atmung bei Bedarf", "Spaziergang ohne Handy", "2 Min Atmen vor jeder Aufgabe"] },
  { id: "kopf_voll", area: "mind", l: "Kopf voll", icon: "✦", erleichterung: ["abends alles auf einen Zettel", "eine Hauptsache pro Tag", "Brain Dump am Morgen"] },
  { id: "geld_knapp", area: "finance", l: "Geld wird knapp", icon: "€", erleichterung: ["Kontostand und Fixkosten aufschreiben", "eine offene Rechnung klären", "Beratungstermin machen"] },
  { id: "post_fristen", area: "admin", l: "Post und Fristen liegen", icon: "✉", erleichterung: ["alle Briefe auf einen Stapel", "die eine dringendste Frist erledigen", "15 Min Post am Montag"] },
  { id: "wohnung", area: "home", l: "Wohnung im Chaos", icon: "⌂", erleichterung: ["eine Fläche frei räumen", "10 Min Aufräumen am Abend", "Schlafzimmer zuerst"] },
  { id: "allein", area: "relationships", l: "allein", icon: "○", erleichterung: ["eine Person anrufen", "ein Treffen verabreden", "unter Menschen arbeiten"] },
  { id: "kind_umgang", area: "relationships", l: "Kind und Umgang", icon: "∞", erleichterung: ["nächsten Termin klären", "eine ruhige Zeit mit dem Kind", "Beratung anfragen"] },
  { id: "konflikt", area: "relationships", l: "Streit oder Konflikt", icon: "⚡", erleichterung: ["eine Pause vereinbaren", "einen Satz aufschreiben, was ich brauche", "Gespräch mit Unterstützung"] },
  { id: "arbeit_zuviel", area: "work", l: "zu viel Arbeit", icon: "▲", erleichterung: ["eine Aufgabe abgeben oder streichen", "feste Feierabendzeit", "Prioritäten mit Vorgesetzten klären"] },
  { id: "einkommen", area: "work", l: "kein Einkommen", icon: "△", erleichterung: ["eine Bewerbung oder Anfrage pro Tag", "Amt oder Beratung kontaktieren", "Wochenziel festlegen"] },
  // Ergänzt 19.12. aus SOV docs/contracts/problem_tiles_v1.md (SOV-kern 1881e40), Labels verbindlich von SOV, damit jede Area mindestens 3 Kacheln hat
  { id: "konzentration", area: "mind", l: "Kann mich nicht konzentrieren", icon: "◌", erleichterung: ["25 Min Fokus, 5 Min Pause", "Handy in anderen Raum", "eine Aufgabe zur Zeit"] },
  { id: "aufschieben", area: "mind", l: "Schiebe alles auf", icon: "↷", erleichterung: ["2-Minuten-Start", "kleinsten Schritt aufschreiben", "fester Startzeitpunkt"] },
  { id: "schulden", area: "finance", l: "Schulden drücken", icon: "€", erleichterung: ["alle Forderungen auflisten", "Schuldnerberatung anfragen", "eine Rate klären"] },
  { id: "kein_ueberblick", area: "finance", l: "Kein Überblick", icon: "€", erleichterung: ["Kontoauszüge eines Monats ansehen", "Fixkosten aufschreiben", "eine Budgetzahl festlegen"] },
  { id: "behoerde", area: "admin", l: "Behörde offen", icon: "✉", erleichterung: ["Termin oder Rückruf vereinbaren", "fehlende Unterlage besorgen", "Frist im Kalender eintragen"] },
  { id: "vertraege", area: "admin", l: "Verträge unklar", icon: "✉", erleichterung: ["Abos auflisten", "einen Vertrag kündigen", "Unterlagen in einen Ordner"] },
  { id: "kaputt", area: "home", l: "Etwas ist kaputt", icon: "⚒", erleichterung: ["Reparatur anfragen", "Ersatzlösung für diese Woche", "Vermieter informieren"] },
  { id: "wohnen_unsicher", area: "home", l: "Wohnen unsicher", icon: "⌂", erleichterung: ["Beratung anfragen", "Unterlagen sammeln", "einen sicheren Plan B aufschreiben"] },
  { id: "keine_praxis", area: "spirit", l: "Keine Praxis mehr", icon: "☼", erleichterung: ["3 Min Stille am Morgen", "eine alte Praxis einmal wiederholen", "Natur 10 Min ohne Handy"] },
  { id: "leere", area: "spirit", l: "Innere Leere", icon: "○", erleichterung: ["aufschreiben, was früher Sinn gab", "einen Menschen treffen, der gut tut", "eine kleine Sache für andere tun"] },
  { id: "richtung_fehlt", area: "work", l: "Keine Richtung im Job", icon: "△", erleichterung: ["aufschreiben, was mir an der Arbeit Energie gibt", "ein Gespräch mit jemandem aus einem anderen Beruf", "eine Stellenanzeige lesen, die mich reizt"] }, // SOV fc31433
  { id: "kein_wofuer", area: "spirit", l: "kein Wofür", icon: "☼", erleichterung: ["5 Min Stille am Morgen", "aufschreiben, was heute gut war", "eine Sache für jemand anderen tun"] },
];

// Zweig D Halten [D0174] [D0191] [D0618]
export const HALTEN_GUT = ["Schlaf", "Sport", "Ernährung", "Arbeit", "Beziehungen", "Finanzen", "Praxis", "Ordnung"] as const;
export const FRUEHWARN = ["schlafe schlechter", "lasse Sport ausfallen", "mehr Handy", "mehr Kaffee", "gereizt", "Post bleibt liegen", "ziehe mich zurück", "esse unregelmäßig"] as const;

// Etappe 5 Muster (schonend, freiwillig) 75 v2.0 E5.1 bis E5.10
export const MUSTER = [
  { id: "fallen", frage: "Welche inneren Fallen kennst du? Etwa Selbstabwertung, Perfektionismus, Ausweichen ins Spirituelle." },
  { id: "ausweichen", frage: "Wohin weichst du aus, wenn es zu viel wird (Spiele, Grübeln, Einkaufen)? Was vermutest du dahinter?" },
  { id: "beduerfnis", frage: "Welches Bedürfnis steckt hinter einer Gewohnheit, die du loswerden willst? Was belohnt dich wirklich?" },
  { id: "schleifen", frage: "Welche Schleifen hast du abends?" },
  { id: "trigger", frage: "Was bringt dich schnell aus dem Gleichgewicht?" },
  { id: "glaubenssaetze", frage: "Welche Sätze über dich selbst hörst du oft, auch über deine Energie?" },
  { id: "aengste", frage: "Wovor hast du im Kern Angst, und wie siehst du dich selbst?" },
  { id: "staerken", frage: "Was sind deine Stärken, wie sieht ein idealer Tag aus?" },
  { id: "anker", frage: "Worauf freust du dich morgen, und in zwei bis drei Wochen?" },
  { id: "beduerfnisse", frage: "Was brauchst du selbst, unabhängig von anderen?" },
] as const;
