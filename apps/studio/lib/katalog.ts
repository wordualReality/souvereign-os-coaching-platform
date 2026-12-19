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
