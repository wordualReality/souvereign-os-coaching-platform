// Profile nach Doc 75A v1.2 Abschnitt P. Feste, versionierte Zuordnungstabelle [D0321] [D0261].
// P1 Coach-Profil (Arcava) grenzt KDB-Familien, Module und Vertiefungsfragen ein [D0433] [D0419] [D0483].
// P2 Personenprofil wählt Problemkacheln und Vertiefungen [D0118] [D0080] [D0155] [D0607].
import type { AreaKey } from "./katalog";

export const PROFIL_VERSION = "profil-tabelle-2026-12-19.1";

export type Fachrichtung = "heilpraktiker" | "ernaehrung" | "personal_trainer" | "yoga" | "tcm" | "ayurveda" | "atemarbeit" | "psychologie" | "life_coach" | "spirituell" | "sonstiges";

export type FachFrage = { id: string; frage: string; art: "text" | "wahl" | "mehr"; optionen?: string[]; heilkunde?: boolean };
export type FachDef = {
  v: Fachrichtung; l: string; icon: string;
  heilkunde: boolean; // [ERG, rechtlich prüfen] Heilkundebezug nur für zugelassene Coaches
  areas: AreaKey[]; // Schwerpunkt-Areas, die übrigen bleiben sichtbar
  familien: string[]; // KDB-Protokollfamilien, die der Coach vergeben kann
  fragen: FachFrage[]; // Vertiefungsfragen an Klienten
};

export const FACHRICHTUNGEN: FachDef[] = [
  { v: "heilpraktiker", l: "Heilpraktiker", icon: "✚", heilkunde: true, areas: ["body", "rhythm", "mind"], familien: ["Phytotherapie", "Ausleitung und Verdauung", "Schlaf", "Atem"], fragen: [
    { id: "hp_beschwerden", frage: "Welche Beschwerden hast du, seit wann?", art: "text", heilkunde: true },
    { id: "hp_medikamente", frage: "Welche Medikamente oder Nahrungsergänzung nimmst du?", art: "text", heilkunde: true },
    { id: "hp_befunde", frage: "Gibt es ärztliche Befunde oder Diagnosen, die wir kennen sollten?", art: "text", heilkunde: true },
  ] },
  { v: "ernaehrung", l: "Ernährungsberatung", icon: "◒", heilkunde: false, areas: ["body", "home", "rhythm"], familien: ["Ernährung", "Mahlzeitenrhythmus", "Verdauung"], fragen: [
    { id: "er_form", frage: "Wie isst du?", art: "wahl", optionen: ["alles", "vegetarisch", "vegan", "Low Carb", "Fasten", "unregelmäßig"] },
    { id: "er_mahlzeiten", frage: "Wie viele Mahlzeiten am Tag?", art: "wahl", optionen: ["1", "2", "3", "mehr als 3"] },
    { id: "er_unvertraeglich", frage: "Unverträglichkeiten oder Allergien?", art: "text" },
    { id: "er_cravings", frage: "Wann hast du Heißhunger, und worauf?", art: "text" },
  ] },
  { v: "personal_trainer", l: "Personal Trainer", icon: "▲", heilkunde: false, areas: ["body", "rhythm"], familien: ["Kraft", "Ausdauer", "Mobilität", "Regeneration"], fragen: [
    { id: "pt_erfahrung", frage: "Wie viel Trainingserfahrung hast du?", art: "wahl", optionen: ["keine", "unter 1 Jahr", "1 bis 3 Jahre", "mehr als 3 Jahre"] },
    { id: "pt_frequenz", frage: "Wie oft trainierst du gerade pro Woche?", art: "wahl", optionen: ["0", "1", "2 bis 3", "4 oder mehr"] },
    { id: "pt_verletzung", frage: "Verletzungen oder Einschränkungen?", art: "text" },
    { id: "pt_equipment", frage: "Was hast du zur Verfügung?", art: "mehr", optionen: ["Studio", "Klimmzugstange", "Hanteln", "Matte", "draußen", "nichts"] },
  ] },
  { v: "yoga", l: "Yoga", icon: "☯", heilkunde: false, areas: ["body", "mind", "spirit"], familien: ["Asana", "Pranayama", "Meditation", "Entspannung"], fragen: [
    { id: "yo_praxis", frage: "Deine Yoga-Erfahrung", art: "wahl", optionen: ["keine", "gelegentlich", "regelmäßig", "unterrichte selbst"] },
    { id: "yo_stil", frage: "Was suchst du?", art: "mehr", optionen: ["Kraft", "Beweglichkeit", "Ruhe", "Atem", "Spiritualität"] },
    { id: "yo_grenzen", frage: "Was darfst du körperlich nicht?", art: "text" },
  ] },
  { v: "tcm", l: "TCM", icon: "☵", heilkunde: true, areas: ["body", "rhythm", "mind"], familien: ["Akupressur", "Qigong", "Ernährung nach TCM", "Organuhr"], fragen: [
    { id: "tcm_temp", frage: "Ist dir eher warm oder eher kalt?", art: "wahl", optionen: ["eher kalt", "wechselnd", "eher warm"] },
    { id: "tcm_aufwachen", frage: "Wachst du nachts zu einer bestimmten Uhrzeit auf?", art: "wahl", optionen: ["nein", "23 bis 1 Uhr", "1 bis 3 Uhr", "3 bis 5 Uhr"] },
    { id: "tcm_selbstbericht", frage: "Was fällt dir an Zunge, Puls oder Verdauung auf? (Selbstbericht, keine Diagnose)", art: "text", heilkunde: true },
  ] },
  { v: "ayurveda", l: "Ayurveda", icon: "✺", heilkunde: false, areas: ["body", "rhythm", "home"], familien: ["Dinacharya", "Ernährung nach Dosha", "Kräuter", "Abhyanga"], fragen: [
    { id: "ay_routine", frage: "Was machst du morgens als Erstes?", art: "text" },
    { id: "ay_jahreszeit", frage: "In welcher Jahreszeit geht es dir am schlechtesten?", art: "wahl", optionen: ["Frühling", "Sommer", "Herbst", "Winter"] },
  ] },
  { v: "atemarbeit", l: "Atemarbeit", icon: "≈", heilkunde: false, areas: ["mind", "body", "rhythm"], familien: ["Atem beruhigend", "Atem aktivierend", "Kälte"], fragen: [
    { id: "at_erfahrung", frage: "Welche Atemarbeit kennst du?", art: "mehr", optionen: ["keine", "Box-Atmung", "Wim Hof", "Pranayama", "Buteyko"] },
    { id: "at_warnzeichen", frage: "Gab es bei intensiver Atmung oder Kälte schon Warnzeichen (Schwindel, Kribbeln, Ohnmacht)?", art: "text" },
    { id: "at_anhalten", frage: "Wie lange kannst du nach dem Ausatmen die Luft anhalten (Sekunden)?", art: "text" },
  ] },
  { v: "psychologie", l: "Psychologie oder Psychotherapie", icon: "✦", heilkunde: true, areas: ["mind", "relationships", "rhythm"], familien: ["Regulation", "Gedankenarbeit", "Ressourcen", "Beziehungsmuster"], fragen: [
    { id: "ps_haeufigkeit_schlaf", frage: "An wie vielen der letzten 14 Tage hast du schlecht geschlafen?", art: "wahl", optionen: ["0 bis 2", "3 bis 6", "7 bis 11", "fast jeden"] },
    { id: "ps_haeufigkeit_freude", frage: "An wie vielen der letzten 14 Tage hattest du an nichts Freude?", art: "wahl", optionen: ["0 bis 2", "3 bis 6", "7 bis 11", "fast jeden"] },
    { id: "ps_vorbehandlung", frage: "Warst du schon in Therapie oder bist es gerade?", art: "text", heilkunde: true },
  ] },
  { v: "life_coach", l: "Life Coach", icon: "◎", heilkunde: false, areas: ["work", "relationships", "finance", "admin"], familien: ["Zielarbeit", "Wochenplanung", "Gewohnheiten", "Entscheidungen"], fragen: [
    { id: "lc_entscheidung", frage: "Welche Entscheidung schiebst du gerade vor dir her?", art: "text" },
    { id: "lc_werte", frage: "Was ist dir am wichtigsten?", art: "mehr", optionen: ["Freiheit", "Sicherheit", "Familie", "Erfolg", "Gesundheit", "Sinn"] },
  ] },
  { v: "spirituell", l: "Spirituelle Begleitung", icon: "☼", heilkunde: false, areas: ["spirit", "mind"], familien: ["Meditation", "Kontemplation", "Rituale", "Natur"], fragen: [
    { id: "sp_praxis", frage: "Welche Praxis hast du, und wie fühlst du dich danach?", art: "text" },
    { id: "sp_erfahrung", frage: "Gibt es Erfahrungen, die du noch nicht einordnen konntest?", art: "text" },
  ] },
  { v: "sonstiges", l: "Sonstiges", icon: "…", heilkunde: false, areas: [], familien: ["Akut", "Grundrhythmus"], fragen: [] },
];

/** Basis für alle Coaches: Akut-Protokolle und Grundrhythmus sind immer freigeschaltet (Safety vor Fachrichtung) [D0337]. */
export const BASIS_FAMILIEN = ["Akut", "Grundrhythmus"];

export function fachDefs(f: Fachrichtung[]) { return FACHRICHTUNGEN.filter(x => f.includes(x.v)); }
export function darfHeilkunde(f: Fachrichtung[]) { return fachDefs(f).some(x => x.heilkunde); }
export function familienFuer(f: Fachrichtung[]) { return [...new Set([...BASIS_FAMILIEN, ...fachDefs(f).flatMap(x => x.familien)])]; }
/** Vertiefungsfragen für Klienten. Ohne Heilkunde-Zulassung entfallen Fragen mit Heilkundebezug. */
export function fachFragenFuer(f: Fachrichtung[]) {
  const h = darfHeilkunde(f);
  return fachDefs(f).flatMap(x => x.fragen.map(q => ({ ...q, fach: x.l }))).filter(q => !q.heilkunde || h);
}

// P2 Personenprofil
export const LEBENSPHASEN = [
  { v: "schule", l: "Schule", icon: "✎" }, { v: "ausbildung", l: "Ausbildung oder Studium", icon: "⌂" },
  { v: "buero", l: "Büro, 9 bis 17 Uhr", icon: "▭" }, { v: "schicht", l: "Schicht oder körperliche Arbeit", icon: "⚒" },
  { v: "selbststaendig", l: "selbstständig", icon: "◆" }, { v: "uebergang", l: "im Übergang oder ohne Arbeit", icon: "↝" },
  { v: "eltern", l: "Eltern, Familie im Vordergrund", icon: "∞" }, { v: "rente", l: "Rente", icon: "☀" },
] as const;
export type Lebensphase = (typeof LEBENSPHASEN)[number]["v"];
export const ARBEITSMODELL = ["feste Zeiten", "Gleitzeit", "Schicht", "Homeoffice", "frei eingeteilt", "keine Arbeit"] as const;
export const ALTER = ["unter 18", "18 bis 29", "30 bis 44", "45 bis 59", "60 plus"] as const;
export const LEBENSLAGE = ["Trennung", "Burnout", "Neuanfang", "Umzug", "Krankheit", "Verlust", "Kind neu da", "Prüfungen"] as const;

/** Regelbasierter Vorschlag aus einem Satz (Rückfall ohne LLM, [D0358]). Das LLM würde nur dieselben Felder vorbefüllen. */
export function profilVorschlag(satz: string): { lebensphase: Lebensphase | ""; arbeitsmodell: string; lage: string[] } {
  const s = satz.toLowerCase();
  const hat = (...w: string[]) => w.some(x => s.includes(x));
  let lebensphase: Lebensphase | "" = "";
  if (hat("schüler", "schule", "klasse", "abitur")) lebensphase = "schule";
  else if (hat("studium", "studier", "ausbildung", "azubi", "uni")) lebensphase = "ausbildung";
  else if (hat("rente", "rentner", "pension")) lebensphase = "rente";
  else if (hat("schicht", "handwerk", "baustelle", "pflege", "lager", "elektriker", "tischler", "maler")) lebensphase = "schicht";
  else if (hat("selbstständig", "selbststaendig", "freelance", "freiberuf", "eigene firma", "gründer")) lebensphase = "selbststaendig";
  else if (hat("arbeitslos", "jobsuche", "ohne job", "weiterbildung", "übergang", "elternzeit")) lebensphase = "uebergang";
  else if (hat("büro", "buero", "office", "angestellt", "manager", "it ", "entwickler", "berater")) lebensphase = "buero";
  else if (hat("mutter", "vater", "kinder", "familie")) lebensphase = "eltern";
  const arbeitsmodell = hat("schicht") ? "Schicht" : hat("homeoffice", "remote") ? "Homeoffice" : hat("selbstständig", "freelance") ? "frei eingeteilt" : hat("9 bis 5", "9-5", "neun bis") ? "feste Zeiten" : "";
  const lage = LEBENSLAGE.filter(l => s.includes(l.toLowerCase().split(" ")[0]));
  return { lebensphase, arbeitsmodell, lage };
}

/** Problemkacheln je Lebensphase, zusätzlich zur allgemeinen Liste (Doc 75A v1.2 P2 Wirkung). */
export const PROFIL_PROBLEME: { id: string; area: AreaKey; l: string; icon: string; fuer: Lebensphase[]; erleichterung: string[] }[] = [
  { id: "pruefungsstress", area: "mind", l: "Prüfungsstress", icon: "✎", fuer: ["schule", "ausbildung"], erleichterung: ["Lernplan für eine Woche", "nach 45 Min Pause", "Handy beim Lernen weg"] },
  { id: "sitzen_ruecken", area: "body", l: "sitze zu viel, Rücken", icon: "▭", fuer: ["buero", "selbststaendig"], erleichterung: ["jede Stunde aufstehen", "10 Min Mobilität am Morgen", "Gehen in der Mittagspause"] },
  { id: "schichtwechsel", area: "rhythm", l: "Schichtwechsel bringt Schlaf durcheinander", icon: "⚒", fuer: ["schicht"], erleichterung: ["Schlafzeit je Schicht festlegen", "Abdunkeln nach Nachtschicht", "kein Kaffee 6 Std vor Schlaf"] },
  { id: "koerper_verschleiss", area: "body", l: "Körper ist nach der Arbeit kaputt", icon: "⚒", fuer: ["schicht"], erleichterung: ["5 Min Dehnen nach der Arbeit", "warmes Bad oder Dusche", "Pausen bewusst nehmen"] },
  { id: "kein_feierabend", area: "work", l: "kein Feierabend", icon: "◆", fuer: ["selbststaendig", "buero"], erleichterung: ["feste Endzeit an 3 Tagen", "Laptop abends zu", "Wochenplanung am Montag"] },
  { id: "keine_zeit_fuer_mich", area: "rhythm", l: "keine Zeit für mich", icon: "∞", fuer: ["eltern"], erleichterung: ["15 Min am Tag nur für mich", "Betreuung für einen Abend", "früher schlafen statt Handy"] },
  { id: "tag_ohne_struktur", area: "rhythm", l: "Tag ohne Struktur", icon: "↝", fuer: ["uebergang", "rente"], erleichterung: ["feste Aufstehzeit", "ein Termin am Vormittag", "Wochenplan an der Wand"] },
];
